import { getSupabaseAdmin, apiNotConfiguredResponse } from '../_lib/supabaseAdmin.js';
import {
  mapCounselorFromRow,
  mapCoupleFromRow,
  mapMunicipalityFromRow,
  mapSessionFromRow,
} from '../_lib/mappers.js';
import { emitMetric } from '../_lib/metrics.js';
import { verifyCertificateRecord } from '../../src/utils/certificateVerification.js';

export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  const url = new URL(request.url);
  const query = (url.searchParams.get('query') || '').trim().toUpperCase();
  const hash = (url.searchParams.get('hash') || '').trim().toUpperCase() || null;

  if (!query) {
    return Response.json(
      {
        status: 'not_found',
        query: '',
        providedHash: hash || undefined,
        couple: null,
        certificate: null,
        municipality: null,
        session: null,
        leadCounselor: null,
        signatories: [],
        validityDays: 120,
        expiresAt: null,
        daysRemaining: null,
        daysExpired: null,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    // Only fetch couples that have an issued certificate (never exposes uncertified couples or intake answers)
    const { data: certCouplesRows, error: cErr } = await admin
      .from('couples')
      .select(
        'id, registration_no, municipality_id, groom, bride, target_wedding_date, scheduled_session_id, status, certificate, created_at, updated_at'
      )
      .not('certificate', 'is', null);

    if (cErr) throw new Error(cErr.message);

    const mappedCouples = (certCouplesRows || []).map((row) =>
      mapCoupleFromRow({
        ...row,
        // Never hydrate private questionnaire responses for public certificate verification
        questionnaire_responses: {
          _isSandbox: Boolean(
            row.certificate?.isSandbox ||
              row.certificate?.orientationCertificate?.isSandbox ||
              row.certificate?.counselingCertificate?.isSandbox ||
              String(row.registration_no || '')
                .trim()
                .toUpperCase()
                .startsWith('SBX-')
          ),
        },
      })
    );

    // Quick pre-match before fetching municipality/session/counselor metadata
    const prelim = verifyCertificateRecord({
      query,
      providedHash: hash,
      couples: mappedCouples,
      municipalities: [],
      sessions: [],
      counselors: [],
    });

    if (!prelim.couple) {
      emitMetric('iupod.certificate_verify.requests', 1, { status: prelim.status });
      return Response.json(
        {
          ...prelim,
          couple: null,
          municipality: null,
          session: null,
          leadCounselor: null,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const muniId = prelim.couple.municipalityId;
    const [muniRes, sessRes, counsRes] = await Promise.all([
      admin.from('municipalities').select('*').eq('id', muniId).maybeSingle(),
      admin.from('sessions').select('*').eq('municipality_id', muniId),
      admin.from('counselors').select('*').eq('municipality_id', muniId),
    ]);

    const municipalities = muniRes.data ? [mapMunicipalityFromRow(muniRes.data)] : [];
    const sessions = (sessRes.data || []).map(mapSessionFromRow);
    const counselors = (counsRes.data || []).map(mapCounselorFromRow);

    const fullResult = verifyCertificateRecord({
      query,
      providedHash: hash,
      couples: [prelim.couple],
      municipalities,
      sessions,
      counselors,
    });

    // Never expose couple/staff details in raw JSON for rejected sandbox or hash-mismatch checks
    if (fullResult.status === 'sandbox' || fullResult.status === 'hash_mismatch') {
      emitMetric('iupod.certificate_verify.requests', 1, { status: fullResult.status });
      return Response.json(
        {
          ...fullResult,
          couple: null,
          municipality: null,
          session: null,
          leadCounselor: null,
          signatories: [],
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const lightMunicipality = fullResult.municipality
      ? (() => {
          const { pmoLayout: _pmo, pmcLayout: _pmc, ...lightDesign } = (fullResult.municipality
            .certificateDesign || {}) as any;
          return { ...fullResult.municipality, certificateDesign: lightDesign };
        })()
      : null;

    // Return only LCR-official certificate verification fields (strip sensitive intake fields & other couple IDs)
    const sanitizedResult = {
      ...fullResult,
      municipality: lightMunicipality,
      couple: fullResult.couple
        ? {
            id: fullResult.couple.id,
            registrationNo: fullResult.couple.registrationNo,
            municipalityId: fullResult.couple.municipalityId,
            groomLabel: fullResult.couple.groomLabel,
            brideLabel: fullResult.couple.brideLabel,
            groomAge: fullResult.couple.groomAge,
            brideAge: fullResult.couple.brideAge,
            targetWeddingDate: fullResult.couple.targetWeddingDate,
            scheduledSessionId: fullResult.couple.scheduledSessionId,
            status: fullResult.couple.status,
            intake: {
              groomName: fullResult.couple.groomLabel,
              brideName: fullResult.couple.brideLabel,
              groomAnswers: {},
              brideAnswers: {},
              resolutions: {},
            },
            certificate: fullResult.couple.certificate,
            orientationCertificate: fullResult.couple.orientationCertificate,
            counselingCertificate: fullResult.couple.counselingCertificate,
            isSandbox: fullResult.couple.isSandbox,
            createdAt: fullResult.couple.createdAt,
            updatedAt: fullResult.couple.updatedAt,
          }
        : null,
      session: fullResult.session
        ? {
            ...fullResult.session,
            enrolledCoupleIds: [],
            notes: undefined,
          }
        : null,
      leadCounselor: fullResult.leadCounselor
        ? {
            ...fullResult.leadCounselor,
            contact: '',
            email: '',
          }
        : null,
    };

    emitMetric('iupod.certificate_verify.requests', 1, { status: fullResult.status });
    return Response.json(sanitizedResult, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err: any) {
    console.error('[api/public/verify] error:', err);
    emitMetric('iupod.certificate_verify.requests', 1, { status: 'error' });
    return Response.json(
      {
        status: 'not_found',
        reason: err?.message || 'Certificate verification service encountered an error.',
        query,
        providedHash: hash,
      },
      { status: 500 }
    );
  } finally {
    emitMetric('iupod.certificate_verify.duration_ms', performance.now() - startedAt);
  }
}
