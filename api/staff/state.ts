import { getSupabaseAdmin, apiNotConfiguredResponse } from '../_lib/supabaseAdmin.js';
import {
  buildClearSessionCookieHeader,
  refreshSessionCookieHeader,
  verifySessionFromRequest,
} from '../_lib/session.js';
import {
  mapCounselorFromRow,
  mapCoupleFromRow,
  mapFormFromRow,
  mapMunicipalityFromRow,
  mapSessionFromRow,
  mapUserFromRow,
  normalizeBannerNoticesConfig,
  normalizeCalendarNotesConfig,
  normalizeDelegationConfig,
  normalizeSandboxConfig,
  sanitizeUserForClient,
} from '../_lib/mappers.js';
import { emitMetric } from '../_lib/metrics.js';
import {
  isValidEncoderAssistantVault,
  isValidStaffCredentialVault,
  type EncoderAssistantVault,
} from '../../src/utils/credentialVaultUtils.js';
import { getUserVisibleMunicipalities } from '../../src/utils/staffScopeUtils.js';

export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  const verification = verifySessionFromRequest(request);
  if (!verification.valid || !verification.payload) {
    return Response.json(
      {
        success: false,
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

  try {
    const [muniRes, userRes, counsRes, coupleRes, sessRes, formRes] = await Promise.all([
      admin.from('municipalities').select('*').order('name'),
      admin.from('users').select('*').order('created_at'),
      admin.from('counselors').select('*').order('name'),
      admin.from('couples').select('*').order('created_at', { ascending: false }),
      admin.from('sessions').select('*').order('date', { ascending: false }),
      admin.from('questionnaire_configs').select('*'),
    ]);

    if (muniRes.error) throw new Error(muniRes.error.message);
    if (userRes.error) throw new Error(userRes.error.message);
    if (counsRes.error) throw new Error(counsRes.error.message);
    if (coupleRes.error) throw new Error(coupleRes.error.message);
    if (sessRes.error) throw new Error(sessRes.error.message);
    if (formRes.error) throw new Error(formRes.error.message);

    const allUsers = (userRes.data || []).map(mapUserFromRow);
    const activeUser = allUsers.find((u) => u.id === verification.payload!.uid);
    if (!activeUser || activeUser.status !== 'Active') {
      return Response.json(
        { success: false, error: 'Account is inactive or removed.', code: 'UNAUTHORIZED' },
        {
          status: 401,
          headers: {
            'Set-Cookie': buildClearSessionCookieHeader(request),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    const municipalities = (muniRes.data || []).map(mapMunicipalityFromRow);
    const configs = formRes.data || [];

    const brandingRow = configs.find(
      (r: any) => r.id === 'app_branding' || r.categories?.isAppBranding
    );
    const superAdminIconUrl =
      typeof brandingRow?.categories?.superAdminIconUrl === 'string' &&
      brandingRow.categories.superAdminIconUrl.trim()
        ? brandingRow.categories.superAdminIconUrl
        : undefined;

    const almanacRow = configs.find(
      (r: any) => r.id === 'app_almanac_facts' || r.categories?.isAlmanacRepository
    );

    const vaultRow = configs.find(
      (r: any) => r.id === 'app_staff_credential_vault' || r.categories?.isStaffCredentialVault
    );
    const rawStaffVault = isValidStaffCredentialVault(vaultRow?.categories)
      ? vaultRow.categories
      : undefined;

    const encVaultRow = configs.find(
      (r: any) => r.id === 'app_encoder_assistant_vaults' || r.categories?.isEncoderAssistantVaults
    );
    const mergedEncoderVaults: Record<string, EncoderAssistantVault> = {};
    if (rawStaffVault?.encoderVaults) {
      for (const [encId, sub] of Object.entries(rawStaffVault.encoderVaults)) {
        if (isValidEncoderAssistantVault(sub)) mergedEncoderVaults[encId] = sub;
      }
    }
    if (encVaultRow?.categories?.vaults && typeof encVaultRow.categories.vaults === 'object') {
      for (const [encId, sub] of Object.entries(encVaultRow.categories.vaults)) {
        if (isValidEncoderAssistantVault(sub)) mergedEncoderVaults[encId] = sub;
      }
    }

    const sandboxRow = configs.find(
      (r: any) => r.id === 'app_sandbox_config' || r.categories?.isSandboxConfig
    );
    const sandboxConfig = normalizeSandboxConfig(sandboxRow?.categories, sandboxRow?.updated_at);

    const delegationRow = configs.find(
      (r: any) => r.id === 'app_delegation_config' || r.categories?.isStaffDelegationConfig
    );
    const delegationConfig = normalizeDelegationConfig(
      delegationRow?.categories,
      delegationRow?.updated_at
    );

    const bannerNoticesRow = configs.find(
      (r: any) => r.id === 'app_banner_notices' || r.categories?.isBannerNoticesConfig
    );
    const bannerNoticesConfig = normalizeBannerNoticesConfig(
      bannerNoticesRow?.categories,
      bannerNoticesRow?.updated_at
    );

    const calendarNotesRow = configs.find(
      (r: any) => r.id === 'app_calendar_notes' || r.categories?.isCalendarNotesConfig
    );
    const calendarNotesConfig = normalizeCalendarNotesConfig(
      calendarNotesRow?.categories,
      calendarNotesRow?.updated_at
    );

    // Server-side scope filtering for couples & sessions (defense-in-depth per LGU/District)
    const isProvincialFullScope =
      activeUser.role === 'super_admin' ||
      (activeUser.role === 'province_manager' &&
        (activeUser.municipalityId === 'all' || !activeUser.municipalityId));

    const allowedMuniIds = new Set<string>();
    if (!isProvincialFullScope) {
      for (const m of getUserVisibleMunicipalities(activeUser, municipalities)) {
        allowedMuniIds.add(m.id);
      }
      // Include temporarily delegated municipalities & districts for this user
      for (const ta of delegationConfig.temporaryAssignments) {
        if (ta.userId !== activeUser.id) continue;
        if (ta.kind === 'encoder_temp_muni') {
          allowedMuniIds.add(ta.targetScope);
        } else if (ta.kind === 'temp_district_supervisor' || ta.kind === 'supervisor_temp_scope') {
          for (const m of municipalities) {
            if (m.district === ta.targetScope || m.id === ta.targetScope) {
              allowedMuniIds.add(m.id);
            }
          }
        }
      }
    }

    const allCouples = (coupleRes.data || []).map(mapCoupleFromRow);
    const allSessions = (sessRes.data || []).map(mapSessionFromRow);
    const scopedCouples = isProvincialFullScope
      ? allCouples
      : allCouples.filter((c) => allowedMuniIds.has(c.municipalityId));
    const scopedSessions = isProvincialFullScope
      ? allSessions
      : allSessions.filter((s) => allowedMuniIds.has(s.municipalityId));

    // Only expose encrypted vault payloads to roles that legitimately use them (Super Admin & Municipal Encoders)
    const staffCredentialVaultForClient =
      activeUser.role === 'super_admin'
        ? rawStaffVault
        : rawStaffVault
        ? {
            ...rawStaffVault,
            // Non-super-admin only needs publicKeyJwk to encrypt newly created assistant passwords
            wrappedPrivateKey: { salt: '', iv: '', ciphertext: '', iterations: 120000 },
            entries: {},
            encoderVaults: undefined,
          }
        : undefined;

    const encoderVaultsForClient: Record<string, EncoderAssistantVault> =
      activeUser.role === 'super_admin'
        ? mergedEncoderVaults
        : activeUser.role === 'municipal_encoder' && mergedEncoderVaults[activeUser.id]
        ? { [activeUser.id]: mergedEncoderVaults[activeUser.id] }
        : {};

    emitMetric('iupod.staff_state.requests', 1, { role: activeUser.role, outcome: 'success' });
    return Response.json(
      {
        success: true,
        currentUser: sanitizeUserForClient(activeUser),
        data: {
          municipalities,
          users: allUsers.map(sanitizeUserForClient),
          counselors: (counsRes.data || []).map(mapCounselorFromRow),
          couples: scopedCouples,
          sessions: scopedSessions,
          forms: configs
            .map(mapFormFromRow)
            .filter((f): f is NonNullable<typeof f> => f !== null),
          superAdminIconUrl,
          almanac: almanacRow?.categories || null,
          almanacSyncedAt: almanacRow?.updated_at || almanacRow?.categories?.updatedAt || undefined,
          staffCredentialVault: staffCredentialVaultForClient,
          encoderAssistantVaults: encoderVaultsForClient,
          sandboxConfig,
          delegationConfig,
          bannerNoticesConfig,
          calendarNotesConfig,
        },
      },
      {
        headers: {
          'Set-Cookie': refreshSessionCookieHeader(request, verification.payload),
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err: any) {
    console.error('[api/staff/state] error:', err);
    emitMetric('iupod.staff_state.requests', 1, { outcome: 'error' });
    return Response.json(
      { success: false, error: err?.message || 'Failed to load staff workspace state.' },
      { status: 500 }
    );
  } finally {
    emitMetric('iupod.staff_state.duration_ms', performance.now() - startedAt);
  }
}
