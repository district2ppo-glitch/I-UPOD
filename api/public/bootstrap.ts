import { getSupabaseAdmin, apiNotConfiguredResponse } from '../_lib/supabaseAdmin.js';
import {
  mapMunicipalityFromRow,
  mapUserFromRow,
  normalizeSandboxConfig,
  toPublicStaffScopeMarker,
} from '../_lib/mappers.js';
import { emitMetric } from '../_lib/metrics.js';

export async function GET(): Promise<Response> {
  const startedAt = performance.now();
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  try {
    const [muniRes, userRes, configRes] = await Promise.all([
      admin.from('municipalities').select('*').order('name'),
      admin.from('users').select('id, role, municipality_id, status'),
      admin
        .from('questionnaire_configs')
        .select('id, categories, updated_at')
        .in('id', ['app_branding', 'app_sandbox_config', 'app_almanac_facts']),
    ]);

    if (muniRes.error) throw new Error(muniRes.error.message);
    if (userRes.error) throw new Error(userRes.error.message);
    if (configRes.error) throw new Error(configRes.error.message);

    const municipalities = (muniRes.data || []).map((row) => {
      const m = mapMunicipalityFromRow(row);
      const { pmoLayout: _pmo, pmcLayout: _pmc, ...lightDesign } = (m.certificateDesign || {}) as any;
      return { ...m, certificateDesign: lightDesign };
    });
    const staffScopeMarkers = (userRes.data || [])
      .map((row) =>
        toPublicStaffScopeMarker(
          mapUserFromRow({
            ...row,
            name: '',
            email: '',
            username: '',
            password: '',
          })
        )
      );
    const hasSuperAdmin = staffScopeMarkers.some((u) => u.role === 'super_admin');

    const configs = configRes.data || [];
    const brandingRow = configs.find((r: any) => r.id === 'app_branding');
    const superAdminIconUrl =
      typeof brandingRow?.categories?.superAdminIconUrl === 'string' &&
      brandingRow.categories.superAdminIconUrl.trim()
        ? brandingRow.categories.superAdminIconUrl
        : undefined;

    const sandboxRow = configs.find((r: any) => r.id === 'app_sandbox_config');
    const sandboxConfig = normalizeSandboxConfig(sandboxRow?.categories, sandboxRow?.updated_at);

    const almanacRow = configs.find((r: any) => r.id === 'app_almanac_facts');

    emitMetric('iupod.public_bootstrap.requests', 1, { outcome: 'success' });
    return Response.json(
      {
        success: true,
        data: {
          municipalities,
          hasSuperAdmin,
          staffScopeMarkers,
          sandboxConfig,
          superAdminIconUrl,
          almanac: almanacRow?.categories || null,
          almanacSyncedAt: almanacRow?.updated_at || almanacRow?.categories?.updatedAt || undefined,
        },
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err: any) {
    console.error('[api/public/bootstrap] error:', err);
    emitMetric('iupod.public_bootstrap.requests', 1, { outcome: 'error' });
    return Response.json(
      { success: false, error: err?.message || 'Failed to load public portal metadata.' },
      { status: 500 }
    );
  } finally {
    emitMetric('iupod.public_bootstrap.duration_ms', performance.now() - startedAt);
  }
}
