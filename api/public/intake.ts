import { getSupabaseAdmin, apiNotConfiguredResponse } from '../_lib/supabaseAdmin.js';
import {
  buildCoupleRowPayload,
  isMunicipalityInSandboxConfig,
  mapCoupleFromRow,
  mapFormFromRow,
  mapMunicipalityFromRow,
  mapSessionFromRow,
  normalizeSandboxConfig,
  redactCoupleForPublicIntake,
} from '../_lib/mappers.js';
import { emitMetric } from '../_lib/metrics.js';
import { updateCoupleAtomically } from '../_lib/coupleConcurrency.js';
import { doAnswersMatch, evaluatePartnerDiscrepancies } from '../../src/utils/pmocUtils.js';
import { evaluatePart1ResidencyPolicy } from '../../src/utils/residencyPolicy.js';
import type { CoupleRecord, FormQuestionField } from '../../src/types';

const MAX_PART2_PIN_ATTEMPTS = 5;

function maskRegistrationCode(code: string): string {
  const clean = String(code || '').trim().toUpperCase();
  const parts = clean.split('-');
  if (parts.length >= 3) {
    return `${parts.slice(0, -1).join('-')}-****`;
  }
  if (clean.length > 4) {
    return `${clean.slice(0, clean.length - 4)}****`;
  }
  return '****';
}

function getPinFailCount(rawRow: any, party: 'groom' | 'bride'): number {
  const fails = rawRow?.questionnaire_responses?.__part2PinFails;
  if (!fails || typeof fails !== 'object') return 0;
  const val = Number(fails[party] || 0);
  return Number.isFinite(val) && val > 0 ? val : 0;
}

async function setPinFailCount(
  admin: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  rawRow: any,
  party: 'groom' | 'bride',
  nextCount: number
): Promise<void> {
  const existingQr =
    rawRow?.questionnaire_responses && typeof rawRow.questionnaire_responses === 'object'
      ? rawRow.questionnaire_responses
      : {};
  const existingFails =
    existingQr.__part2PinFails && typeof existingQr.__part2PinFails === 'object'
      ? existingQr.__part2PinFails
      : {};
  await admin
    .from('couples')
    .update({
      questionnaire_responses: {
        ...existingQr,
        __part2PinFails: {
          ...existingFails,
          [party]: nextCount,
        },
      },
      updated_at: new Date().toISOString(),
    })
    .eq('id', rawRow.id);
}

function normalizePersonName(val?: string): string {
  return (val || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function namesLikelyMatch(a: string, b: string): boolean {
  const na = normalizePersonName(a);
  const nb = normalizePersonName(b);
  if (!na || !nb || na.length < 3 || nb.length < 3) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  const tokensA = na.split(' ').filter((t) => t.length >= 2);
  const tokensB = nb.split(' ').filter((t) => t.length >= 2);
  if (tokensA.length >= 2 && tokensB.length >= 2) {
    const overlap = tokensA.filter((t) => tokensB.includes(t));
    if (overlap.length >= 2) return true;
  }
  return false;
}

export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  const url = new URL(request.url);
  const code = (url.searchParams.get('code') || '').trim().toUpperCase();
  const municipalityId = (url.searchParams.get('municipalityId') || '').trim();
  const listMunicipalities = url.searchParams.get('listMunicipalities') === '1';

  try {
    const stripPublicMuniLayouts = (m: ReturnType<typeof mapMunicipalityFromRow>) => {
      const { pmoLayout: _pmo, pmcLayout: _pmc, ...lightDesign } = (m.certificateDesign || {}) as any;
      return { ...m, certificateDesign: lightDesign };
    };

    if (listMunicipalities) {
      const { data, error } = await admin
        .from('municipalities')
        .select('*')
        .order('name', { ascending: true });
      if (error) throw new Error(error.message);
      emitMetric('iupod.public_intake.get', 1, { action: 'list_municipalities', outcome: 'success' });
      return Response.json(
        { municipalities: (data || []).map(mapMunicipalityFromRow).map(stripPublicMuniLayouts) },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (municipalityId && !code) {
      const { data, error } = await admin
        .from('municipalities')
        .select('*')
        .eq('id', municipalityId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) {
        return Response.json({ municipality: null, error: 'Municipality not found.' }, { status: 404 });
      }
      emitMetric('iupod.public_intake.get', 1, { action: 'municipality', outcome: 'success' });
      return Response.json(
        { municipality: stripPublicMuniLayouts(mapMunicipalityFromRow(data)) },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (!code) {
      return Response.json({ error: 'Missing couple access code.' }, { status: 400 });
    }

    const { data: coupleRow, error: cErr } = await admin
      .from('couples')
      .select('*')
      .eq('registration_no', code)
      .maybeSingle();

    if (cErr) throw new Error(cErr.message);
    if (!coupleRow) {
      return Response.json({
        couple: null,
        municipality: null,
        form: null,
        session: null,
        error: `No couple record found for access code "${code}".`,
      });
    }

    const couple = redactCoupleForPublicIntake(mapCoupleFromRow(coupleRow));

    const [muniRes, formsRes, sessionsRes] = await Promise.all([
      admin.from('municipalities').select('*').eq('id', couple.municipalityId).maybeSingle(),
      admin.from('questionnaire_configs').select('*'),
      admin.from('sessions').select('*').eq('municipality_id', couple.municipalityId),
    ]);

    const municipality = muniRes.data ? stripPublicMuniLayouts(mapMunicipalityFromRow(muniRes.data)) : null;
    const allForms = (formsRes.data || [])
      .map(mapFormFromRow)
      .filter((f): f is NonNullable<typeof f> => f !== null);
    const muniForm = allForms.find((f) => f.municipalityId === couple.municipalityId);
    const globalForm = allForms.find((f) => f.municipalityId === 'all') || allForms[0] || null;
    const selectedForm = muniForm || globalForm;

    // Protect supervised Part 2 exam integrity: do not send Part 2 questions to the browser
    // while Part 2 is still locked (keep a single stub so the UI still displays the Locked card).
    const sanitizedForm = selectedForm
      ? couple.intake.part2Unlocked
        ? selectedForm
        : (() => {
            const part1Only = selectedForm.fields.filter((f) => f.stage !== 'part2_office_exam');
            const hasPart2 = selectedForm.fields.some((f) => f.stage === 'part2_office_exam');
            return {
              ...selectedForm,
              fields: hasPart2
                ? [
                    ...part1Only,
                    {
                      id: '__part2_locked_stub',
                      label: '',
                      type: 'text' as const,
                      stage: 'part2_office_exam' as const,
                      audience: 'both' as const,
                      category: 'In-Office Assessment',
                      required: false,
                      mustMatchPartner: false,
                    },
                  ]
                : part1Only,
            };
          })()
      : null;

    const mappedSessions = (sessionsRes.data || [])
      .map(mapSessionFromRow)
      .filter((s) => Boolean(s.isSandbox) === Boolean(couple.isSandbox));
    const matchedSession =
      mappedSessions.find((s) => s.id === couple.scheduledSessionId) ||
      mappedSessions.find((s) => s.enrolledCoupleIds.includes(couple.id)) ||
      null;

    // Strip other couples' IDs from the session returned to public phones
    const sanitizedSession = matchedSession
      ? {
          ...matchedSession,
          enrolledCoupleIds: matchedSession.enrolledCoupleIds.includes(couple.id)
            ? [couple.id]
            : [],
          notes: undefined,
        }
      : null;

    let leadCounselorName: string | undefined;
    let coCounselorNames: string[] = [];
    const counselorIdsToFetch = Array.from(
      new Set(
        [
          matchedSession?.leadCounselorId,
          ...(Array.isArray(matchedSession?.coCounselorIds) ? matchedSession.coCounselorIds : []),
        ].filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      )
    );
    if (counselorIdsToFetch.length > 0) {
      const { data: counsRows } = await admin
        .from('counselors')
        .select('id, name, title')
        .in('id', counselorIdsToFetch);
      const byId = new Map<string, string>();
      (counsRows || []).forEach((row: any) => {
        if (row?.id && row?.name) {
          byId.set(row.id, row.title ? `${row.name} (${row.title})` : row.name);
        }
      });
      if (matchedSession?.leadCounselorId) {
        leadCounselorName = byId.get(matchedSession.leadCounselorId);
      }
      if (Array.isArray(matchedSession?.coCounselorIds)) {
        coCounselorNames = matchedSession.coCounselorIds
          .map((id) => byId.get(id))
          .filter((name): name is string => Boolean(name));
      }
    }

    emitMetric('iupod.public_intake.get', 1, { action: 'bundle', outcome: 'success' });
    return Response.json(
      {
        couple,
        municipality,
        form: sanitizedForm,
        session: sanitizedSession,
        leadCounselorName,
        coCounselorNames,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('[api/public/intake GET] error:', err);
    emitMetric('iupod.public_intake.get', 1, { outcome: 'error' });
    return Response.json(
      { error: err?.message || 'Failed to load intake form.' },
      { status: 500 }
    );
  } finally {
    emitMetric('iupod.public_intake.duration_ms', performance.now() - startedAt);
  }
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  let body: any;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const action = typeof body?.action === 'string' ? body.action : '';

  try {
    if (action === 'findDuplicates') {
      const municipalityId = String(body.municipalityId || '').trim();
      if (!municipalityId) return Response.json({ matches: [] });

      const { data, error } = await admin
        .from('couples')
        .select(
          'id, registration_no, groom, bride, target_wedding_date, status, questionnaire_responses, certificate'
        )
        .eq('municipality_id', municipalityId)
        .order('created_at', { ascending: false })
        .limit(200);

      if (error || !data) return Response.json({ matches: [] });

      const inputGroom = String(body.groomName || '').trim();
      const inputBride = String(body.brideName || '').trim();
      const inputDate = String(body.targetWeddingDate || '').trim();
      const targetSandbox = Boolean(body.isSandbox);

      const matches: Array<{
        id: string;
        registrationNo: string;
        groomLabel: string;
        brideLabel: string;
        targetWeddingDate?: string;
        status: string;
      }> = [];

      for (const row of data) {
        const regUpper =
          typeof row.registration_no === 'string' ? row.registration_no.trim().toUpperCase() : '';
        const rowIsSandbox = Boolean(
          row.questionnaire_responses?._isSandbox ||
            regUpper.startsWith('SBX-') ||
            row.certificate?.isSandbox
        );
        if (rowIsSandbox !== targetSandbox) continue;

        const groomLabel = row.groom?.fullName || row.questionnaire_responses?.groomName || '';
        const brideLabel = row.bride?.fullName || row.questionnaire_responses?.brideName || '';

        const directMatch =
          namesLikelyMatch(inputGroom, groomLabel) && namesLikelyMatch(inputBride, brideLabel);
        const swappedMatch =
          namesLikelyMatch(inputGroom, brideLabel) && namesLikelyMatch(inputBride, groomLabel);
        const dateAndPartnerMatch =
          Boolean(inputDate && row.target_wedding_date === inputDate) &&
          (namesLikelyMatch(inputGroom, groomLabel) ||
            namesLikelyMatch(inputBride, brideLabel) ||
            namesLikelyMatch(inputGroom, brideLabel) ||
            namesLikelyMatch(inputBride, groomLabel));

        if (directMatch || swappedMatch || dateAndPartnerMatch) {
          matches.push({
            id: row.id,
            // Mask the live access code to prevent unauthenticated PII enumeration
            registrationNo: maskRegistrationCode(row.registration_no),
            groomLabel: groomLabel || 'Groom',
            brideLabel: brideLabel || 'Bride',
            targetWeddingDate: row.target_wedding_date || undefined,
            status: row.status || 'Pending Partner Input',
          });
        }
      }

      emitMetric('iupod.public_intake.post', 1, { action, outcome: 'success' });
      return Response.json({ matches: matches.slice(0, 3) });
    }

    if (action === 'registerWalkIn') {
      const municipalityId = String(body.municipalityId || '').trim();
      const { data: muniRow, error: muniErr } = await admin
        .from('municipalities')
        .select('*')
        .eq('id', municipalityId)
        .maybeSingle();

      if (muniErr || !muniRow) {
        return Response.json({ error: muniErr?.message || 'Invalid municipality.' }, { status: 400 });
      }
      const municipality = mapMunicipalityFromRow(muniRow);

      let effectiveSandbox = Boolean(body.isSandbox);
      if (!effectiveSandbox) {
        const { data: sbRow } = await admin
          .from('questionnaire_configs')
          .select('categories, updated_at')
          .eq('id', 'app_sandbox_config')
          .maybeSingle();
        const sbCfg = normalizeSandboxConfig(sbRow?.categories, sbRow?.updated_at);
        if (isMunicipalityInSandboxConfig(sbCfg, municipality)) {
          effectiveSandbox = true;
        }
      }

      const prefix = municipality.name.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'ILO';
      const randSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
      const regNo = effectiveSandbox ? `SBX-${prefix}-${randSuffix}` : `UPOD-${prefix}-${randSuffix}`;
      const now = new Date().toISOString();

      const initialGroomAnswers: Record<string, any> = {};
      if (body.groomBirthDate) initialGroomAnswers.__birthDate = body.groomBirthDate;
      if (body.groomNameParts) initialGroomAnswers.__nameParts = body.groomNameParts;

      const initialBrideAnswers: Record<string, any> = {};
      if (body.brideBirthDate) initialBrideAnswers.__birthDate = body.brideBirthDate;
      if (body.brideNameParts) initialBrideAnswers.__nameParts = body.brideNameParts;

      const newCouple: CoupleRecord = {
        id: `cpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        registrationNo: regNo,
        municipalityId: municipality.id,
        groomLabel: String(body.groomName || '').trim() || 'Groom (Walk-In)',
        brideLabel: String(body.brideName || '').trim() || 'Bride (Walk-In)',
        groomAge: typeof body.groomAge === 'number' ? body.groomAge : undefined,
        brideAge: typeof body.brideAge === 'number' ? body.brideAge : undefined,
        targetWeddingDate: body.targetWeddingDate || undefined,
        status: 'Pending Partner Input',
        intake: {
          groomName: String(body.groomName || '').trim(),
          brideName: String(body.brideName || '').trim(),
          groomAnswers: initialGroomAnswers,
          brideAnswers: initialBrideAnswers,
          resolutions: {},
        },
        isSandbox: effectiveSandbox,
        createdAt: now,
        updatedAt: now,
      };

      const { error } = await admin
        .from('couples')
        .upsert(buildCoupleRowPayload(newCouple), { onConflict: 'id' });
      if (error) throw new Error(error.message);

      emitMetric('iupod.public_intake.post', 1, { action, outcome: 'success' });
      return Response.json({ couple: redactCoupleForPublicIntake(newCouple) });
    }

    if (action === 'submitPartnerAnswers') {
      const coupleId = String(body.coupleId || '').trim();
      const party = body.party === 'groom' ? 'groom' : body.party === 'bride' ? 'bride' : null;
      if (!coupleId || !party) {
        return Response.json({ error: 'Invalid couple submission payload.' }, { status: 400 });
      }

      const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
      const partnerName = String(body.partnerName || '').trim();
      const partnerAge = typeof body.partnerAge === 'number' ? body.partnerAge : undefined;
      const fields: FormQuestionField[] = Array.isArray(body.fields) ? body.fields : [];

      let cachedMuni: ReturnType<typeof mapMunicipalityFromRow> | null | undefined = undefined;
      const atomicRes = await updateCoupleAtomically(admin, coupleId, async (latestCouple) => {
        const nowIso = new Date().toISOString();
        const nextGroomAnswers =
          party === 'groom'
            ? { ...latestCouple.intake.groomAnswers, ...answers }
            : latestCouple.intake.groomAnswers;
        const nextBrideAnswers =
          party === 'bride'
            ? { ...latestCouple.intake.brideAnswers, ...answers }
            : latestCouple.intake.brideAnswers;

        // Server-side enforcement of per-municipality "at least 1 resident" policy
        if (latestCouple.municipalityId) {
          if (cachedMuni === undefined) {
            const { data: muniRow } = await admin
              .from('municipalities')
              .select('*')
              .eq('id', latestCouple.municipalityId)
              .maybeSingle();
            cachedMuni = muniRow ? mapMunicipalityFromRow(muniRow) : null;
          }
          if (cachedMuni) {
            const otherSubmitted =
              party === 'groom'
                ? Boolean(latestCouple.intake.brideSubmittedAt)
                : Boolean(latestCouple.intake.groomSubmittedAt);
            const residencyEval = evaluatePart1ResidencyPolicy({
              municipality: cachedMuni,
              fields,
              incomingAnswers: party === 'groom' ? nextGroomAnswers : nextBrideAnswers,
              otherPartnerAnswers: party === 'groom' ? nextBrideAnswers : nextGroomAnswers,
              otherPartnerSubmitted: otherSubmitted,
            });
            if (!residencyEval.allowed && residencyEval.error) {
              emitMetric('iupod.public_intake.post', 1, { action, outcome: 'residency_blocked' });
              return {
                ok: false,
                status: 400,
                body: { error: residencyEval.error, code: 'RESIDENCY_REQUIRED' },
              };
            }
          }
        }

        const nextResolutions = { ...(latestCouple.intake.resolutions || {}) };
        for (const key of Object.keys(answers)) {
          if (nextResolutions[key] && !doAnswersMatch(nextGroomAnswers[key], nextBrideAnswers[key])) {
            delete nextResolutions[key];
          }
        }

        const mergedIntake = {
          ...latestCouple.intake,
          groomName:
            party === 'groom'
              ? partnerName || latestCouple.intake.groomName
              : latestCouple.intake.groomName,
          brideName:
            party === 'bride'
              ? partnerName || latestCouple.intake.brideName
              : latestCouple.intake.brideName,
          groomSubmittedAt: party === 'groom' ? nowIso : latestCouple.intake.groomSubmittedAt,
          brideSubmittedAt: party === 'bride' ? nowIso : latestCouple.intake.brideSubmittedAt,
          groomAnswers: nextGroomAnswers,
          brideAnswers: nextBrideAnswers,
          resolutions: nextResolutions,
        };

        const { unresolvedCount } = evaluatePartnerDiscrepancies(fields, mergedIntake);
        const bothSubmitted = Boolean(mergedIntake.groomSubmittedAt && mergedIntake.brideSubmittedAt);

        let nextStatus = latestCouple.status;
        if (
          nextStatus === 'Pending Partner Input' ||
          nextStatus === 'Conflict Detected' ||
          nextStatus === 'Verified & Ready'
        ) {
          if (unresolvedCount > 0) {
            nextStatus = 'Conflict Detected';
          } else if (bothSubmitted) {
            nextStatus = 'Verified & Ready';
          } else {
            nextStatus = 'Pending Partner Input';
          }
        }

        return {
          ok: true,
          updatedCouple: {
            ...latestCouple,
            groomLabel: party === 'groom' && partnerName ? partnerName : latestCouple.groomLabel,
            brideLabel: party === 'bride' && partnerName ? partnerName : latestCouple.brideLabel,
            groomAge: party === 'groom' && partnerAge !== undefined ? partnerAge : latestCouple.groomAge,
            brideAge: party === 'bride' && partnerAge !== undefined ? partnerAge : latestCouple.brideAge,
            status: nextStatus,
            intake: mergedIntake,
            updatedAt: nowIso,
          },
        };
      });

      if (!atomicRes.ok) {
        return Response.json(atomicRes.body, { status: atomicRes.status });
      }

      emitMetric('iupod.public_intake.post', 1, { action, outcome: 'success' });
      return Response.json({ couple: redactCoupleForPublicIntake(atomicRes.couple) });
    }

    if (action === 'verifyPart2Pin') {
      const coupleId = String(body.coupleId || '').trim();
      const party = body.party === 'groom' ? 'groom' : body.party === 'bride' ? 'bride' : null;
      const cleanPin = String(body.pin || '').trim();
      if (!coupleId || !party || !cleanPin) {
        return Response.json({ valid: false, error: 'Enter your 4-digit office PIN.' });
      }

      const { data: row, error } = await admin
        .from('couples')
        .select('*')
        .eq('id', coupleId)
        .single();
      if (error || !row) {
        return Response.json({ valid: false, error: error?.message || 'Couple record not found.' });
      }

      const couple = mapCoupleFromRow(row);
      if (!couple.intake.part2Unlocked) {
        return Response.json({
          valid: false,
          error: 'Part 2 is not unlocked yet. Please check in at the municipal PMOC desk.',
        });
      }
      const alreadySubmitted =
        party === 'groom'
          ? Boolean(couple.intake.part2GroomSubmittedAt)
          : Boolean(couple.intake.part2BrideSubmittedAt);
      if (alreadySubmitted) {
        return Response.json({
          valid: false,
          error: 'Your Part 2 responses are already sealed and cannot be reopened.',
        });
      }

      const failCount = getPinFailCount(row, party);
      if (failCount >= MAX_PART2_PIN_ATTEMPTS) {
        emitMetric('iupod.public_intake.part2_pin', 1, { outcome: 'locked' });
        return Response.json(
          {
            valid: false,
            error: `Too many incorrect PIN attempts (${MAX_PART2_PIN_ATTEMPTS}/${MAX_PART2_PIN_ATTEMPTS}). For exam security, this PIN is locked — please ask the municipal encoder to generate a new PIN.`,
          },
          { status: 429 }
        );
      }

      const expectedPin =
        party === 'groom' ? couple.intake.part2GroomPin : couple.intake.part2BridePin;
      if (!expectedPin || expectedPin !== cleanPin) {
        const nextFails = failCount + 1;
        await setPinFailCount(admin, row, party, nextFails);
        const remaining = Math.max(0, MAX_PART2_PIN_ATTEMPTS - nextFails);
        emitMetric('iupod.public_intake.part2_pin', 1, { outcome: 'invalid' });
        return Response.json({
          valid: false,
          error:
            remaining === 0
              ? `Incorrect PIN. Maximum attempts reached (${MAX_PART2_PIN_ATTEMPTS}/${MAX_PART2_PIN_ATTEMPTS}) — please ask the municipal encoder to generate a new PIN.`
              : `Incorrect PIN (${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining). Please check your personal PIN with the municipal encoder.`,
        });
      }

      if (failCount > 0) {
        await setPinFailCount(admin, row, party, 0);
      }

      emitMetric('iupod.public_intake.part2_pin', 1, { outcome: 'valid' });
      return Response.json({ valid: true });
    }

    if (action === 'submitPart2Answers') {
      const coupleId = String(body.coupleId || '').trim();
      const party = body.party === 'groom' ? 'groom' : body.party === 'bride' ? 'bride' : null;
      const pin = String(body.pin || '').trim();
      const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
      const via = body.via === 'kiosk' ? 'kiosk' : 'phone';

      if (!coupleId || !party) {
        return Response.json({ error: 'Invalid Part 2 submission payload.' }, { status: 400 });
      }

      const atomicRes = await updateCoupleAtomically(
        admin,
        coupleId,
        async (latestCouple, latestRow) => {
          if (!latestCouple.intake.part2Unlocked) {
            return {
              ok: false,
              status: 403,
              body: { error: 'Part 2 has not been unlocked by the office yet.' },
            };
          }
          const alreadySubmitted =
            party === 'groom'
              ? Boolean(latestCouple.intake.part2GroomSubmittedAt)
              : Boolean(latestCouple.intake.part2BrideSubmittedAt);
          if (alreadySubmitted) {
            return {
              ok: false,
              status: 409,
              body: { error: 'Part 2 has already been sealed for this partner.' },
            };
          }
          const failCount = getPinFailCount(latestRow, party);
          if (failCount >= MAX_PART2_PIN_ATTEMPTS) {
            emitMetric('iupod.public_intake.part2_pin', 1, { outcome: 'locked' });
            return {
              ok: false,
              status: 429,
              body: {
                error: `Too many incorrect PIN attempts (${MAX_PART2_PIN_ATTEMPTS}/${MAX_PART2_PIN_ATTEMPTS}). Please ask the municipal encoder to generate a new PIN.`,
              },
            };
          }

          const expectedPin =
            party === 'groom'
              ? latestCouple.intake.part2GroomPin
              : latestCouple.intake.part2BridePin;
          if (!expectedPin || expectedPin !== pin) {
            await setPinFailCount(admin, latestRow, party, failCount + 1);
            return {
              ok: false,
              status: 403,
              body: { error: 'Invalid or expired office PIN.' },
            };
          }

          const nowIso = new Date().toISOString();
          return {
            ok: true,
            updatedCouple: {
              ...latestCouple,
              intake: {
                ...latestCouple.intake,
                part2GroomSubmittedAt:
                  party === 'groom' ? nowIso : latestCouple.intake.part2GroomSubmittedAt,
                part2BrideSubmittedAt:
                  party === 'bride' ? nowIso : latestCouple.intake.part2BrideSubmittedAt,
                part2GroomVia: party === 'groom' ? via : latestCouple.intake.part2GroomVia,
                part2BrideVia: party === 'bride' ? via : latestCouple.intake.part2BrideVia,
                part2GroomAnswers:
                  party === 'groom'
                    ? { ...(latestCouple.intake.part2GroomAnswers || {}), ...answers }
                    : latestCouple.intake.part2GroomAnswers || {},
                part2BrideAnswers:
                  party === 'bride'
                    ? { ...(latestCouple.intake.part2BrideAnswers || {}), ...answers }
                    : latestCouple.intake.part2BrideAnswers || {},
                part2GroomPin: party === 'groom' ? undefined : latestCouple.intake.part2GroomPin,
                part2BridePin: party === 'bride' ? undefined : latestCouple.intake.part2BridePin,
              },
              updatedAt: nowIso,
            },
          };
        }
      );

      if (!atomicRes.ok) {
        return Response.json(atomicRes.body, { status: atomicRes.status });
      }

      emitMetric('iupod.public_intake.post', 1, { action, outcome: 'success' });
      return Response.json({ couple: redactCoupleForPublicIntake(atomicRes.couple) });
    }

    return Response.json({ error: `Unsupported public intake action: "${action}"` }, { status: 400 });
  } catch (err: any) {
    console.error(`[api/public/intake POST ${action}] error:`, err);
    emitMetric('iupod.public_intake.post', 1, { action: action || 'unknown', outcome: 'error' });
    return Response.json(
      { error: err?.message || 'Intake submission failed.' },
      { status: 500 }
    );
  } finally {
    emitMetric('iupod.public_intake.duration_ms', performance.now() - startedAt);
  }
}
