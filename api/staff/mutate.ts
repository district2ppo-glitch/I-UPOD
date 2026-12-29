import { getSupabaseAdmin, apiNotConfiguredResponse } from '../_lib/supabaseAdmin.js';
import {
  buildClearSessionCookieHeader,
  refreshSessionCookieHeader,
  verifySessionFromRequest,
} from '../_lib/session.js';
import {
  buildCoupleRowPayload,
  DEFAULT_RECOMMENDED_SANDBOX_DAYS,
  mapCoupleFromRow,
  mapUserFromRow,
} from '../_lib/mappers.js';
import { emitMetric } from '../_lib/metrics.js';
import {
  isValidEncoderAssistantVault,
  isValidStaffCredentialVault,
} from '../../src/utils/credentialVaultUtils.js';
import type { CoupleRecord, User } from '../../src/types';

function requireRoles(user: User, allowed: User['role'][]): string | null {
  if (!allowed.includes(user.role)) {
    return `Permission denied for role "${user.role}".`;
  }
  return null;
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  const verification = verifySessionFromRequest(request);
  if (!verification.valid || !verification.payload) {
    return Response.json(
      {
        error:
          verification.expiredReason === 'idle'
            ? 'Signed out automatically after 60 minutes of inactivity.'
            : 'Authentication required. Please sign in.',
        code: 'UNAUTHORIZED',
      },
      {
        status: 401,
        headers: {
          'Set-Cookie': buildClearSessionCookieHeader(request),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const action = String(body?.action || '');
  const payload = body?.payload;

  try {
    const { data: actorRow, error: actorErr } = await admin
      .from('users')
      .select('*')
      .eq('id', verification.payload.uid)
      .maybeSingle();

    if (actorErr || !actorRow) {
      return Response.json(
        { error: 'Active staff account not found.', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    const actor = mapUserFromRow(actorRow);
    if (actor.status !== 'Active') {
      return Response.json(
        { error: 'Account is inactive.', code: 'UNAUTHORIZED' },
        {
          status: 401,
          headers: { 'Set-Cookie': buildClearSessionCookieHeader(request) },
        }
      );
    }

    const okHeaders = {
      'Set-Cookie': refreshSessionCookieHeader(request, verification.payload),
      'Cache-Control': 'no-store',
    };

    const respond = (data: Record<string, any>, status = 200) =>
      Response.json(data, { status, headers: okHeaders });

    // --- Health check (used by Super Admin DB monitor) ---
    if (action === 'healthCheck') {
      const hStart = performance.now();
      const tables = [
        'municipalities',
        'users',
        'counselors',
        'couples',
        'sessions',
        'questionnaire_configs',
      ];
      const counts: Record<string, number> = {};
      const results = await Promise.all(
        tables.map((t) => admin.from(t).select('id', { count: 'exact', head: true }))
      );
      const latencyMs = Math.round(performance.now() - hStart);
      for (let i = 0; i < tables.length; i++) {
        if (results[i].error) {
          return respond({
            connected: false,
            latencyMs,
            message: `Table "${tables[i]}" error: ${results[i].error!.message}`,
          });
        }
        counts[tables[i]] = results[i].count ?? 0;
      }
      return respond({
        connected: true,
        latencyMs,
        message: `Connected to Supabase via secured API (${latencyMs} ms)`,
        tableCounts: counts,
      });
    }

    // --- Municipalities ---
    if (action === 'upsertMunicipality') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder']);
      if (deny) return respond({ error: deny }, 403);
      const m = payload;

      // Only Super Admin may change `requireAtLeastOneResident`; preserve existing DB value for encoders
      let effectiveApplicantGuide = m.applicantGuide;
      if (actor.role !== 'super_admin' && m.id) {
        const { data: existingMuniRow } = await admin
          .from('municipalities')
          .select('print_template')
          .eq('id', String(m.id))
          .maybeSingle();
        const existingGuide = (existingMuniRow?.print_template as any)?._applicantGuide;
        const preservedResidency =
          typeof existingGuide?.requireAtLeastOneResident === 'boolean'
            ? existingGuide.requireAtLeastOneResident
            : true;
        if (effectiveApplicantGuide && typeof effectiveApplicantGuide === 'object') {
          effectiveApplicantGuide = {
            ...effectiveApplicantGuide,
            requireAtLeastOneResident: preservedResidency,
          };
        }
      }

      const printTemplatePayload = effectiveApplicantGuide
        ? { ...m.certificateDesign, _applicantGuide: effectiveApplicantGuide }
        : m.certificateDesign;

      const { error } = await admin.from('municipalities').upsert(
        {
          id: m.id,
          name: m.name,
          province: m.province,
          region: 'Region VI (Western Visayas)',
          congressional_district: m.district,
          municipal_hall_address: m.hallAddress || null,
          contact_number: m.contactNumber || null,
          logo_url: m.logoUrl || null,
          print_template: printTemplatePayload,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'deleteMunicipality') {
      const deny = requireRoles(actor, ['super_admin']);
      if (deny) return respond({ error: deny }, 403);
      const { error } = await admin.from('municipalities').delete().eq('id', String(payload?.id || ''));
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    // --- Staff Users ---
    if (action === 'upsertUser') {
      const deny = requireRoles(actor, [
        'super_admin',
        'province_manager',
        'district_supervisor',
        'municipal_encoder',
      ]);
      if (deny) return respond({ error: deny }, 403);
      const u = payload as User;
      if (actor.role === 'municipal_encoder' && u.role !== 'municipal_assistant' && u.id !== actor.id) {
        return respond({ error: 'Municipal Encoders may only manage Assistant Encoder accounts.' }, 403);
      }

      // Preserve existing passwordHash in DB if client sent an empty passwordHash on profile/status update
      let effectivePassword = u.passwordHash;
      if (!effectivePassword) {
        const { data: existing } = await admin
          .from('users')
          .select('password')
          .eq('id', u.id)
          .maybeSingle();
        effectivePassword = existing?.password || '';
      }

      const { error } = await admin.from('users').upsert(
        {
          id: u.id,
          name: u.name,
          email: u.email,
          username: u.username,
          role: u.role,
          municipality_id: u.municipalityId,
          designation: u.designation,
          contact_number: u.contactNumber || null,
          birthday: u.birthday || null,
          sex: u.sex || null,
          office_employed: u.officeEmployed || null,
          educational_attainment: u.educationalAttainment || null,
          course: u.course || null,
          employee_id: u.employeeId || null,
          accreditation_number: u.accreditationNumber || null,
          password: effectivePassword,
          status: u.status,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    // --- Self-service profile completion/update (allowed for any authenticated active staff member) ---
    if (action === 'updateOwnProfile') {
      const p = payload || {};
      const cleanName = String(p.name || '').trim();
      const cleanEmail = String(p.email || '').trim().toLowerCase();
      const cleanContact = String(p.contactNumber || '').trim();
      const cleanBirthday = String(p.birthday || '').trim();
      const cleanSex = String(p.sex || '').trim();
      const cleanDesignation = String(p.designation || '').trim();
      const cleanOffice = String(p.officeEmployed || '').trim();
      const cleanEdu = String(p.educationalAttainment || '').trim();
      const cleanCourse = String(p.course || '').trim();
      const cleanEmpId = String(p.employeeId || '').trim();
      const cleanAccred = String(p.accreditationNumber || '').trim();

      if (!cleanName || !cleanBirthday || !cleanEmail) {
        return respond({ error: 'Name, birthday, and official email are required.' }, 400);
      }

      const { data: updatedRow, error } = await admin
        .from('users')
        .update({
          name: cleanName,
          email: cleanEmail,
          contact_number: cleanContact || null,
          birthday: cleanBirthday || null,
          sex: cleanSex || null,
          designation: cleanDesignation || actor.designation,
          office_employed: cleanOffice || null,
          educational_attainment: cleanEdu || null,
          course: cleanCourse || null,
          employee_id: cleanEmpId || null,
          accreditation_number: cleanAccred || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', actor.id)
        .select('*')
        .single();

      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      if (error || !updatedRow) {
        return respond({ error: error?.message || 'Failed to update profile.' }, 500);
      }
      const mapped = mapUserFromRow(updatedRow);
      return respond({ user: { ...mapped, passwordHash: '' } });
    }

    if (action === 'deleteUser') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder']);
      if (deny) return respond({ error: deny }, 403);
      const targetId = String(payload?.id || '');
      if (actor.role === 'municipal_encoder') {
        const { data: targetRow } = await admin
          .from('users')
          .select('role')
          .eq('id', targetId)
          .maybeSingle();
        if (targetRow && targetRow.role !== 'municipal_assistant') {
          return respond({ error: 'Municipal Encoders may only remove Assistant Encoder accounts.' }, 403);
        }
      }
      const { error } = await admin.from('users').delete().eq('id', targetId);
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    // --- Counselors (writes accreditation_date, accreditation_expiry, and birthday; falls back to bio if Migration 004 not yet run) ---
    if (action === 'upsertCounselor') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder', 'municipal_assistant']);
      if (deny) return respond({ error: deny }, 403);
      const c = payload;
      const cleanEmail =
        typeof c.email === 'string' && !c.email.startsWith('accred::') ? c.email.trim() : '';
      const cleanBirthday = typeof c.birthday === 'string' ? c.birthday.trim() : '';

      const baseCounselor = {
        id: c.id,
        municipality_id: c.municipalityId,
        name: c.name,
        title: c.title,
        department: c.department,
        accreditation_number: c.accreditationNumber,
        accreditation_level: c.accreditationLevel,
        accreditation_date: c.accreditationDateGranted || null,
        accreditation_expiry: c.accreditationValidUntil || null,
        contact: c.contact,
        email: cleanEmail,
        status: c.status,
      };

      const withBirthday = await admin
        .from('counselors')
        .upsert({ ...baseCounselor, birthday: cleanBirthday || null }, { onConflict: 'id' });

      if (!withBirthday.error) {
        emitMetric('iupod.staff_mutate', 1, { action, outcome: 'success' });
        return respond({});
      }

      const bMsg = withBirthday.error.message || '';
      if (
        bMsg.includes('birthday') ||
        withBirthday.error.code === '42703' ||
        withBirthday.error.code === 'PGRST204'
      ) {
        const fallback = await admin
          .from('counselors')
          .upsert(
            {
              ...baseCounselor,
              bio: cleanBirthday ? `bday::${cleanBirthday}` : null,
            },
            { onConflict: 'id' }
          );
        emitMetric('iupod.staff_mutate', 1, { action, outcome: fallback.error ? 'error' : 'success' });
        return respond(fallback.error ? { error: fallback.error.message } : {}, fallback.error ? 500 : 200);
      }

      emitMetric('iupod.staff_mutate', 1, { action, outcome: 'error' });
      return respond({ error: bMsg }, 500);
    }

    if (action === 'deleteCounselor') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder']);
      if (deny) return respond({ error: deny }, 403);
      const { error } = await admin.from('counselors').delete().eq('id', String(payload?.id || ''));
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    // --- Couples ---
    if (action === 'upsertCouple') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder', 'municipal_assistant']);
      if (deny) return respond({ error: deny }, 403);
      const cp = payload as CoupleRecord;
      const { error } = await admin
        .from('couples')
        .upsert(buildCoupleRowPayload(cp), { onConflict: 'id' });
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'submitPart2Staff') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder', 'municipal_assistant']);
      if (deny) return respond({ error: deny }, 403);
      const { coupleId, party, answers, via } = payload || {};
      const { data: latestRow, error: fetchErr } = await admin
        .from('couples')
        .select('*')
        .eq('id', coupleId)
        .single();
      if (fetchErr || !latestRow) {
        return respond({ error: fetchErr?.message || 'Couple record not found.' }, 404);
      }
      const latestCouple = mapCoupleFromRow(latestRow);
      const nowIso = new Date().toISOString();
      const updatedCouple: CoupleRecord = {
        ...latestCouple,
        intake: {
          ...latestCouple.intake,
          part2GroomSubmittedAt:
            party === 'groom' ? nowIso : latestCouple.intake.part2GroomSubmittedAt,
          part2BrideSubmittedAt:
            party === 'bride' ? nowIso : latestCouple.intake.part2BrideSubmittedAt,
          part2GroomVia: party === 'groom' ? via || 'paper_staff' : latestCouple.intake.part2GroomVia,
          part2BrideVia: party === 'bride' ? via || 'paper_staff' : latestCouple.intake.part2BrideVia,
          part2GroomAnswers:
            party === 'groom'
              ? { ...(latestCouple.intake.part2GroomAnswers || {}), ...(answers || {}) }
              : latestCouple.intake.part2GroomAnswers || {},
          part2BrideAnswers:
            party === 'bride'
              ? { ...(latestCouple.intake.part2BrideAnswers || {}), ...(answers || {}) }
              : latestCouple.intake.part2BrideAnswers || {},
        },
        updatedAt: nowIso,
      };
      const { error: saveErr } = await admin
        .from('couples')
        .upsert(buildCoupleRowPayload(updatedCouple), { onConflict: 'id' });
      emitMetric('iupod.staff_mutate', 1, { action, outcome: saveErr ? 'error' : 'success' });
      return respond(saveErr ? { error: saveErr.message } : { couple: updatedCouple }, saveErr ? 500 : 200);
    }

    if (action === 'deleteCouple') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder']);
      if (deny) return respond({ error: deny }, 403);
      const { error } = await admin.from('couples').delete().eq('id', String(payload?.id || ''));
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    // --- Sessions ---
    if (action === 'upsertSession') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder', 'municipal_assistant']);
      if (deny) return respond({ error: deny }, 403);
      const s = payload;
      const normalizedCode =
        s.isSandbox && !s.sessionCode.trim().toUpperCase().startsWith('SBX-')
          ? `SBX-${s.sessionCode.trim()}`
          : s.sessionCode.trim();
      const cleanOrient: string[] = Array.from(
        new Set((s.orientationCounselorIds || []).map((id: string) => id.trim()).filter(Boolean))
      );
      const cleanCounsel: string[] = Array.from(
        new Set((s.counselingCounselorIds || []).map((id: string) => id.trim()).filter(Boolean))
      );
      const primaryLead = s.leadCounselorId?.trim() || cleanOrient[0] || cleanCounsel[0] || '';
      const plainCo: string[] = Array.from(
        new Set(
          [...(s.coCounselorIds || []), ...cleanOrient, ...cleanCounsel]
            .map((id: string) => id.trim())
            .filter(
              (id: string) =>
                id &&
                id !== primaryLead &&
                !id.startsWith('pmo:') &&
                !id.startsWith('pmc:') &&
                !id.startsWith('xfer:') &&
                !id.startsWith('pend:')
            )
        )
      );
      const encodedTransfer =
        s.pendingTransfer && /^\d{4}-\d{2}-\d{2}$/.test(s.pendingTransfer.targetDate)
          ? [
              `xfer:${JSON.stringify({
                targetDate: s.pendingTransfer.targetDate,
                requestedBy: s.pendingTransfer.requestedBy,
                requestedById: s.pendingTransfer.requestedById,
                requestedAt: s.pendingTransfer.requestedAt,
              })}`,
            ]
          : [];
      const encodedApproval = s.pendingApproval
        ? [
            `pend:${JSON.stringify({
              requestedBy: s.pendingApproval.requestedBy,
              requestedById: s.pendingApproval.requestedById,
              requestedAt: s.pendingApproval.requestedAt,
            })}`,
          ]
        : [];

      const { error } = await admin.from('sessions').upsert(
        {
          id: s.id,
          session_code: normalizedCode,
          municipality_id: s.municipalityId,
          date: s.date,
          start_time: s.startTime,
          end_time: s.endTime,
          venue: s.venue,
          track: s.track,
          lead_counselor_id: primaryLead,
          co_counselor_ids: [
            ...plainCo,
            ...cleanOrient.map((id) => `pmo:${id}`),
            ...cleanCounsel.map((id) => `pmc:${id}`),
            ...encodedTransfer,
            ...encodedApproval,
          ],
          max_capacity: s.maxCapacity,
          enrolled_couple_ids: s.enrolledCoupleIds,
          status: s.status,
          notes: s.notes || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'deleteSession') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder']);
      if (deny) return respond({ error: deny }, 403);
      const { error } = await admin.from('sessions').delete().eq('id', String(payload?.id || ''));
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    // --- Forms & Operational Configs ---
    if (action === 'upsertFormTemplate') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder']);
      if (deny) return respond({ error: deny }, 403);
      const form = payload;
      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: form.id,
          categories: form,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'upsertAppBranding') {
      const deny = requireRoles(actor, ['super_admin']);
      if (deny) return respond({ error: deny }, 403);
      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_branding',
          categories: {
            isAppBranding: true,
            superAdminIconUrl: payload?.superAdminIconUrl || null,
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'upsertAlmanacRepository') {
      const deny = requireRoles(actor, ['super_admin']);
      if (deny) return respond({ error: deny }, 403);
      const updatedAt = new Date().toISOString();
      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_almanac_facts',
          categories: {
            isAlmanacRepository: true,
            version: payload?.version || 1,
            updatedAt,
            dailyFacts: payload?.dailyFacts,
            municipalFacts: payload?.municipalFacts,
          },
          updated_at: updatedAt,
        },
        { onConflict: 'id' }
      );
      return respond(error ? { error: error.message } : { updatedAt }, error ? 500 : 200);
    }

    if (action === 'upsertSandboxConfig') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder']);
      if (deny) return respond({ error: deny }, 403);
      const config = payload;
      const updatedAt = config.updatedAt || new Date().toISOString();
      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_sandbox_config',
          categories: {
            isSandboxConfig: true,
            sandboxDistricts: Array.from(new Set(config.sandboxDistricts || [])),
            liveMunicipalityIds: Array.from(new Set(config.liveMunicipalityIds || [])),
            municipalitySandboxSince: config.municipalitySandboxSince || {},
            liveRequests: config.liveRequests || {},
            liveDecisions: config.liveDecisions || {},
            recommendedSandboxDays:
              typeof config.recommendedSandboxDays === 'number'
                ? config.recommendedSandboxDays
                : DEFAULT_RECOMMENDED_SANDBOX_DAYS,
            updatedAt,
            updatedBy: config.updatedBy || actor.name,
          },
          updated_at: updatedAt,
        },
        { onConflict: 'id' }
      );
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'upsertDelegationConfig') {
      const deny = requireRoles(actor, [
        'super_admin',
        'province_manager',
        'district_supervisor',
        'municipal_encoder',
      ]);
      if (deny) return respond({ error: deny }, 403);
      const config = payload;
      const updatedAt = config.updatedAt || new Date().toISOString();
      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_delegation_config',
          categories: {
            isStaffDelegationConfig: true,
            temporaryAssignments: config.temporaryAssignments || [],
            counselorLendings: config.counselorLendings || [],
            updatedAt,
            updatedBy: config.updatedBy || actor.name,
          },
          updated_at: updatedAt,
        },
        { onConflict: 'id' }
      );
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'upsertBannerNoticesConfig') {
      const deny = requireRoles(actor, ['super_admin', 'province_manager', 'district_supervisor']);
      if (deny) return respond({ error: deny }, 403);
      const config = payload;
      const updatedAt = config.updatedAt || new Date().toISOString();
      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_banner_notices',
          categories: {
            isBannerNoticesConfig: true,
            notices: config.notices || [],
            updatedAt,
            updatedBy: config.updatedBy || actor.name,
          },
          updated_at: updatedAt,
        },
        { onConflict: 'id' }
      );
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'upsertCalendarNotesConfig') {
      const deny = requireRoles(actor, [
        'super_admin',
        'province_manager',
        'district_supervisor',
        'municipal_encoder',
      ]);
      if (deny) return respond({ error: deny }, 403);
      const config = payload;
      const updatedAt = config.updatedAt || new Date().toISOString();
      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_calendar_notes',
          categories: {
            isCalendarNotesConfig: true,
            notes: config.notes || [],
            updatedAt,
            updatedBy: config.updatedBy || actor.name,
          },
          updated_at: updatedAt,
        },
        { onConflict: 'id' }
      );
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'purgeSandboxRecords') {
      const deny = requireRoles(actor, ['super_admin']);
      if (deny) return respond({ error: deny }, 403);
      const coupleIds: string[] = Array.isArray(payload?.coupleIds) ? payload.coupleIds : [];
      const sessionIds: string[] = Array.isArray(payload?.sessionIds) ? payload.sessionIds : [];
      let deletedCouples = 0;
      let deletedSessions = 0;

      for (let i = 0; i < coupleIds.length; i += 50) {
        const batch = coupleIds.slice(i, i + 50);
        if (!batch.length) continue;
        const { error } = await admin.from('couples').delete().in('id', batch);
        if (error) return respond({ deletedCouples, deletedSessions, error: error.message }, 500);
        deletedCouples += batch.length;
      }
      for (let i = 0; i < sessionIds.length; i += 50) {
        const batch = sessionIds.slice(i, i + 50);
        if (!batch.length) continue;
        const { error } = await admin.from('sessions').delete().in('id', batch);
        if (error) return respond({ deletedCouples, deletedSessions, error: error.message }, 500);
        deletedSessions += batch.length;
      }
      return respond({ deletedCouples, deletedSessions });
    }

    // --- Encrypted Staff Credential Vaults ---
    if (action === 'fetchStaffCredentialVault') {
      const { data, error } = await admin
        .from('questionnaire_configs')
        .select('categories')
        .eq('id', 'app_staff_credential_vault')
        .maybeSingle();
      if (error || !data || !isValidStaffCredentialVault(data.categories)) {
        return respond({ vault: null });
      }
      const vault =
        actor.role === 'super_admin'
          ? data.categories
          : {
              ...data.categories,
              wrappedPrivateKey: { salt: '', iv: '', ciphertext: '', iterations: 120000 },
              entries: {},
              encoderVaults: undefined,
            };
      return respond({ vault });
    }

    if (action === 'upsertStaffCredentialVault') {
      const updatedAt = new Date().toISOString();
      if (actor.role === 'super_admin') {
        const { error } = await admin.from('questionnaire_configs').upsert(
          {
            id: 'app_staff_credential_vault',
            categories: {
              ...payload,
              isStaffCredentialVault: true,
              version: 1,
              updatedAt,
            },
            updated_at: updatedAt,
          },
          { onConflict: 'id' }
        );
        return respond(error ? { error: error.message } : {}, error ? 500 : 200);
      }

      // Non-super-admin (e.g., encoder adding an assistant entry) can only merge encrypted entries without overwriting wrappedPrivateKey
      const { data: existingRow } = await admin
        .from('questionnaire_configs')
        .select('categories')
        .eq('id', 'app_staff_credential_vault')
        .maybeSingle();
      if (!existingRow || !isValidStaffCredentialVault(existingRow.categories)) {
        return respond({});
      }
      const existing = existingRow.categories;
      const mergedEntries = {
        ...(existing.entries || {}),
        ...(payload?.entries && typeof payload.entries === 'object' ? payload.entries : {}),
      };
      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_staff_credential_vault',
          categories: {
            ...existing,
            entries: mergedEntries,
            updatedAt,
          },
          updated_at: updatedAt,
        },
        { onConflict: 'id' }
      );
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'fetchEncoderAssistantVaults') {
      const [encRes, masterRes] = await Promise.all([
        admin
          .from('questionnaire_configs')
          .select('categories')
          .eq('id', 'app_encoder_assistant_vaults')
          .maybeSingle(),
        admin
          .from('questionnaire_configs')
          .select('categories')
          .eq('id', 'app_staff_credential_vault')
          .maybeSingle(),
      ]);
      const merged: Record<string, any> = {};
      const masterVault = isValidStaffCredentialVault(masterRes.data?.categories)
        ? masterRes.data!.categories
        : null;
      if (masterVault?.encoderVaults) {
        for (const [encId, sub] of Object.entries(masterVault.encoderVaults)) {
          if (isValidEncoderAssistantVault(sub)) merged[encId] = sub;
        }
      }
      const rawVaults = encRes.data?.categories?.vaults;
      if (!encRes.error && rawVaults && typeof rawVaults === 'object') {
        for (const [encId, sub] of Object.entries(rawVaults)) {
          if (isValidEncoderAssistantVault(sub)) merged[encId] = sub;
        }
      }
      const scoped =
        actor.role === 'super_admin'
          ? merged
          : actor.role === 'municipal_encoder' && merged[actor.id]
          ? { [actor.id]: merged[actor.id] }
          : {};
      return respond({ vaults: scoped });
    }

    if (action === 'upsertEncoderAssistantVaults') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder']);
      if (deny) return respond({ error: deny }, 403);
      const updatedAt = new Date().toISOString();

      // Merge safely so an encoder updating their own vault never wipes other encoders' vaults
      const { data: existingRow } = await admin
        .from('questionnaire_configs')
        .select('categories')
        .eq('id', 'app_encoder_assistant_vaults')
        .maybeSingle();
      const existingVaults =
        existingRow?.categories?.vaults && typeof existingRow.categories.vaults === 'object'
          ? existingRow.categories.vaults
          : {};
      const nextVaults =
        actor.role === 'super_admin'
          ? payload || {}
          : {
              ...existingVaults,
              ...(payload?.[actor.id] ? { [actor.id]: payload[actor.id] } : {}),
            };

      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_encoder_assistant_vaults',
          categories: {
            isEncoderAssistantVaults: true,
            version: 1,
            vaults: nextVaults,
            updatedAt,
          },
          updated_at: updatedAt,
        },
        { onConflict: 'id' }
      );
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    return respond({ error: `Unsupported staff mutation action: "${action}"` }, 400);
  } catch (err: any) {
    console.error(`[api/staff/mutate ${action}] error:`, err);
    emitMetric('iupod.staff_mutate', 1, { action: action || 'unknown', outcome: 'error' });
    return Response.json(
      { error: err?.message || 'Staff operation failed.' },
      { status: 500 }
    );
  } finally {
    emitMetric('iupod.staff_mutate.duration_ms', performance.now() - startedAt);
  }
}
