import { getSupabaseAdmin, apiNotConfiguredResponse } from '../_lib/supabaseAdmin.js';
import {
  mapCounselorFromRow,
  mapMunicipalityFromRow,
  mapUserFromRow,
  normalizeDelegationConfig,
  normalizeSandboxConfig,
  toPublicStaffScopeMarker,
} from '../_lib/mappers.js';
import { emitMetric } from '../_lib/metrics.js';
import { getBirthdaysForDate } from '../../src/utils/birthdayUtils.js';

function getManilaTodayDate(): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(new Date())
    .split('-')
    .map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export async function GET(): Promise<Response> {
  const startedAt = performance.now();
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  try {
    let [muniRes, userRes, counsRes, configRes] = await Promise.all([
      admin.from('municipalities').select('*').order('name'),
      admin.from('users').select('id, name, role, municipality_id, designation, status, birthday'),
      admin.from('counselors').select('*').eq('status', 'Active'),
      admin
        .from('questionnaire_configs')
        .select('id, categories, updated_at')
        .in('id', ['app_branding', 'app_sandbox_config', 'app_almanac_facts', 'app_delegation_config']),
    ]);

    // Fallback if optional `birthday` column is not yet migrated in Supabase
    if (userRes.error && String(userRes.error.message || '').toLowerCase().includes('birthday')) {
      userRes = (await admin
        .from('users')
        .select('id, name, role, municipality_id, designation, status')) as any;
    }

    if (muniRes.error) throw new Error(muniRes.error.message);
    if (userRes.error) throw new Error(userRes.error.message);
    if (counsRes.error) throw new Error(counsRes.error.message);
    if (configRes.error) throw new Error(configRes.error.message);

    const municipalities = (muniRes.data || []).map((row) => {
      const m = mapMunicipalityFromRow(row);
      const { pmoLayout: _pmo, pmcLayout: _pmc, ...lightDesign } = (m.certificateDesign || {}) as any;
      return { ...m, certificateDesign: lightDesign };
    });

    const mappedUsers = (userRes.data || []).map((row) =>
      mapUserFromRow({
        ...row,
        email: '',
        username: '',
        password: '',
      })
    );
    const mappedCounselors = (counsRes.data || []).map(mapCounselorFromRow);

    const configs = configRes.data || [];
    const delegationRow = configs.find((r: any) => r.id === 'app_delegation_config');
    const delegationConfig = normalizeDelegationConfig(
      delegationRow?.categories,
      delegationRow?.updated_at
    );

    const activeUserIdSet = new Set(
      mappedUsers.filter((u) => u.status === 'Active').map((u) => u.id)
    );
    const syntheticTempMarkers = delegationConfig.temporaryAssignments
      .filter((ta) => activeUserIdSet.has(ta.userId))
      .map((ta) => ({
        id: `scope_ta_${ta.id}`,
        name: '',
        email: '',
        username: '',
        role:
          ta.kind === 'temp_district_supervisor'
            ? ('district_supervisor' as const)
            : ('municipal_encoder' as const),
        municipalityId: ta.targetScope,
        designation: '',
        passwordHash: '',
        status: 'Active' as const,
        createdAt: '',
      }));

    const staffScopeMarkers = [
      ...mappedUsers.map(toPublicStaffScopeMarker),
      ...syntheticTempMarkers,
    ];
    const hasSuperAdmin = staffScopeMarkers.some((u) => u.role === 'super_admin');
    const brandingRow = configs.find((r: any) => r.id === 'app_branding');
    const superAdminIconUrl =
      typeof brandingRow?.categories?.superAdminIconUrl === 'string' &&
      brandingRow.categories.superAdminIconUrl.trim()
        ? brandingRow.categories.superAdminIconUrl
        : undefined;
    const publicDashboardConfig = {
      enabled: Boolean(brandingRow?.categories?.publicDashboard?.enabled),
      showLoginButton: brandingRow?.categories?.publicDashboard?.showLoginButton !== false,
      updatedAt:
        typeof brandingRow?.categories?.publicDashboard?.updatedAt === 'string'
          ? brandingRow.categories.publicDashboard.updatedAt
          : undefined,
      updatedBy:
        typeof brandingRow?.categories?.publicDashboard?.updatedBy === 'string'
          ? brandingRow.categories.publicDashboard.updatedBy
          : undefined,
    };

    const sandboxRow = configs.find((r: any) => r.id === 'app_sandbox_config');
    const sandboxConfig = normalizeSandboxConfig(sandboxRow?.categories, sandboxRow?.updated_at);

    // Public birthday highlights for TODAY only (name, role, municipality/district — no birth year or PII)
    const todayBirthdays = getBirthdaysForDate(
      getManilaTodayDate(),
      mappedUsers,
      mappedCounselors,
      municipalities
    ).map(({ id, name, roleLabel, scopeLabel, mmdd, personType }) => ({
      id,
      name,
      roleLabel,
      scopeLabel,
      mmdd,
      personType,
    }));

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
          publicDashboardConfig,
          todayBirthdays,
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
