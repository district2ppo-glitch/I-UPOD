import { getSupabaseAdmin, apiNotConfiguredResponse } from '../_lib/supabaseAdmin.js';
import {
  mapCoupleFromRow,
  mapFormFromRow,
  mapMunicipalityFromRow,
  mapSessionFromRow,
} from '../_lib/mappers.js';
import { emitMetric } from '../_lib/metrics.js';
import {
  buildPublicDashboardPayload,
  normalizePublicDashboardConfig,
} from '../../src/utils/dashboardPrivacyUtils.js';

/**
 * Strictly Zero-PII Public Dashboard API.
 * Returns ONLY aggregated anonymous counts & percentages for Live (non-Sandbox) couples
 * and ONLY for questions explicitly checked "Include in Dashboard" in Form Builder.
 * Part 2 breakdowns with < 5 respondents in the active filter are stripped server-side.
 */
export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  const url = new URL(request.url);
  const year = (url.searchParams.get('year') || 'all').trim();
  const month = (url.searchParams.get('month') || 'all').trim();
  const district = (url.searchParams.get('district') || 'all').trim();
  const municipalityId = (url.searchParams.get('municipalityId') || 'all').trim();

  try {
    const { data: brandingRow, error: brandErr } = await admin
      .from('questionnaire_configs')
      .select('categories')
      .eq('id', 'app_branding')
      .maybeSingle();

    if (brandErr) throw new Error(brandErr.message);

    const cfg = normalizePublicDashboardConfig(brandingRow?.categories?.publicDashboard);
    if (!cfg.enabled) {
      emitMetric('iupod.public_dashboard.get', 1, { outcome: 'disabled' });
      return Response.json(
        {
          success: true,
          data: buildPublicDashboardPayload({
            enabled: false,
            couples: [],
            sessions: [],
            municipalities: [],
            form: null,
            filters: { year, month, district, municipalityId },
          }),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const [muniRes, coupleRes, sessionRes, formRes] = await Promise.all([
      admin.from('municipalities').select('*').order('name', { ascending: true }),
      admin.from('couples').select('*'),
      admin.from('sessions').select('*'),
      admin.from('questionnaire_configs').select('*'),
    ]);

    if (muniRes.error) throw new Error(muniRes.error.message);
    if (coupleRes.error) throw new Error(coupleRes.error.message);
    if (sessionRes.error) throw new Error(sessionRes.error.message);
    if (formRes.error) throw new Error(formRes.error.message);

    const municipalities = (muniRes.data || []).map(mapMunicipalityFromRow);
    const couples = (coupleRes.data || [])
      .map(mapCoupleFromRow)
      .filter((c) => !c.isSandbox);
    const sessions = (sessionRes.data || [])
      .map(mapSessionFromRow)
      .filter((s) => !s.isSandbox);
    const forms = (formRes.data || [])
      .map(mapFormFromRow)
      .filter((f): f is NonNullable<typeof f> => f !== null);
    const activeForm =
      forms.find((f) => f.municipalityId === 'all') ||
      forms.find((f) => f.id === 'form_global') ||
      forms[0] ||
      null;

    const payload = buildPublicDashboardPayload({
      enabled: true,
      couples,
      sessions,
      municipalities,
      form: activeForm,
      filters: { year, month, district, municipalityId },
    });

    emitMetric('iupod.public_dashboard.get', 1, { outcome: 'success' });
    return Response.json(
      {
        success: true,
        data: payload,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
        },
      }
    );
  } catch (err: any) {
    console.error('[api/public/dashboard GET] error:', err);
    emitMetric('iupod.public_dashboard.get', 1, { outcome: 'error' });
    return Response.json(
      { success: false, error: err?.message || 'Failed to load public dashboard.' },
      { status: 500 }
    );
  } finally {
    emitMetric('iupod.public_dashboard.duration_ms', performance.now() - startedAt);
  }
}
