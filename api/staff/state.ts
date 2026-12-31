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
  normalizeReportTemplateFromRow,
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
import {
  computeCrossLguResidentReferrals,
  normalizeCrossLguDecisionsConfig,
} from '../../src/utils/crossLguReferralUtils.js';
import type { CoupleRecord, FormTemplate, PMOCSession } from '../../src/types';

function collectNonPiiFieldIds(forms: FormTemplate[]): Set<string> {
  const allowed = new Set<string>();
  for (const tmpl of forms) {
    for (const f of tmpl.fields || []) {
      const lower = (f.label || '').toLowerCase();
      if (f.type === 'text' || f.type === 'textarea') {
        if (
          /name|contact|mobile|phone|email|remarks|notes|specify|other|signature|id number/i.test(
            lower
          )
        ) {
          continue;
        }
        if (!f.reportGrouping?.enabled) continue;
      }
      allowed.add(f.id);
    }
  }
  return allowed;
}

function sanitizeAnswerBagForBenchmark(
  bag: Record<string, any> | undefined,
  allowedFieldIds: Set<string>
): Record<string, any> {
  if (!bag || typeof bag !== 'object') return {};
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(bag)) {
    if (k === '__occupationMeta' || k === '__religionMeta') {
      clean[k] = v;
      continue;
    }
    if (k === '__addressMeta' && v && typeof v === 'object') {
      // Strip barangay/street/purok details; keep only municipality/province/country scope
      const strippedAddr: Record<string, any> = {};
      for (const [fid, meta] of Object.entries(v as Record<string, any>)) {
        if (meta && typeof meta === 'object') {
          strippedAddr[fid] = {
            residency: meta.residency,
            locationKind: meta.locationKind,
            municipality: meta.municipality,
            province: meta.province,
            country: meta.country,
          };
        }
      }
      clean[k] = strippedAddr;
      continue;
    }
    if (k.startsWith('__')) continue;
    if (allowedFieldIds.has(k)) {
      clean[k] = v;
    }
  }
  return clean;
}

function anonymizeCoupleForBenchmark(
  c: CoupleRecord,
  allowedFieldIds: Set<string>,
  idx: number
): CoupleRecord {
  const hasCert = Boolean(
    c.certificate || c.orientationCertificate || c.counselingCertificate
  );
  return {
    id: `bench_cp_${idx}`,
    registrationNo: '',
    municipalityId: c.municipalityId,
    groomLabel: '',
    brideLabel: '',
    groomAge: c.groomAge,
    brideAge: c.brideAge,
    scheduledSessionId: c.scheduledSessionId ? 'scheduled' : undefined,
    status: c.status,
    isSandbox: c.isSandbox,
    certificate: hasCert
      ? {
          controlNumber: 'REDACTED',
          issuedAt: c.certificate?.issuedAt || c.updatedAt,
          issuedBy: '',
          verificationHash: '',
        }
      : undefined,
    intake: {
      groomName: '',
      brideName: '',
      groomSubmittedAt: c.intake.groomSubmittedAt ? '1' : undefined,
      brideSubmittedAt: c.intake.brideSubmittedAt ? '1' : undefined,
      part2GroomSubmittedAt: c.intake.part2GroomSubmittedAt ? '1' : undefined,
      part2BrideSubmittedAt: c.intake.part2BrideSubmittedAt ? '1' : undefined,
      groomAnswers: sanitizeAnswerBagForBenchmark(c.intake.groomAnswers, allowedFieldIds),
      brideAnswers: sanitizeAnswerBagForBenchmark(c.intake.brideAnswers, allowedFieldIds),
      part2GroomAnswers: sanitizeAnswerBagForBenchmark(
        c.intake.part2GroomAnswers,
        allowedFieldIds
      ),
      part2BrideAnswers: sanitizeAnswerBagForBenchmark(
        c.intake.part2BrideAnswers,
        allowedFieldIds
      ),
      resolutions: {},
    },
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

function anonymizeSessionForBenchmark(s: PMOCSession, idx: number): PMOCSession {
  return {
    id: `bench_sess_${idx}`,
    sessionCode: '',
    municipalityId: s.municipalityId,
    date: s.date,
    startTime: s.startTime,
    endTime: s.endTime,
    venue: '',
    track: s.track,
    leadCounselorId: '',
    coCounselorIds: [],
    maxCapacity: s.maxCapacity,
    enrolledCoupleIds: s.enrolledCoupleIds.map((_, i) => `c_${i}`),
    status: s.status,
    isSandbox: s.isSandbox,
  };
}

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

    const reportTemplateRow = configs.find(
      (r: any) => r.id === 'app_report_template_config' || r.categories?.isReportTemplateConfig
    );
    const reportTemplate = normalizeReportTemplateFromRow(
      reportTemplateRow?.categories,
      reportTemplateRow?.updated_at
    );

    const customReportsRow = configs.find(
      (r: any) => r.id === 'app_custom_reports_library' || r.categories?.isCustomReportsLibrary
    );
    const customReportLibrary =
      customReportsRow?.categories?.customReportLibrary &&
      Array.isArray(customReportsRow.categories.customReportLibrary.reports)
        ? customReportsRow.categories.customReportLibrary
        : null;

    const crossLguRow = configs.find(
      (r: any) =>
        r.id === 'app_cross_lgu_residency_decisions' ||
        r.categories?.isCrossLguResidencyDecisions
    );
    const crossLguResidencyDecisions = normalizeCrossLguDecisionsConfig(
      crossLguRow?.categories,
      crossLguRow?.updated_at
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
    const mappedForms = configs
      .map(mapFormFromRow)
      .filter((f): f is NonNullable<typeof f> => f !== null);

    const scopedCouples = isProvincialFullScope
      ? allCouples
      : allCouples.filter((c) => allowedMuniIds.has(c.municipalityId));

    // Calendar schedule visibility:
    // - Super Admin & Province Managers see ALL provincial schedules (peer LGUs outside direct scope get couple IDs stripped).
    // - Municipal Encoders & District Supervisors see their own schedules PLUS approved schedules of other LGUs
    //   within their same Congressional District(s), with peer couple IDs & private notes stripped.
    // - Municipal Assistants remain strictly locked to their assigned municipality.
    const sanitizePeerSessionForCalendar = (s: PMOCSession): PMOCSession => ({
      ...s,
      enrolledCoupleIds: [],
      notes: undefined,
      pendingTransfer: undefined,
    });

    const isManagerFullCalendar =
      isProvincialFullScope || activeUser.role === 'province_manager';

    let scopedSessions: PMOCSession[];
    if (isProvincialFullScope) {
      scopedSessions = allSessions;
    } else if (isManagerFullCalendar) {
      scopedSessions = allSessions
        .filter((s) => allowedMuniIds.has(s.municipalityId) || !s.pendingApproval)
        .map((s) =>
          allowedMuniIds.has(s.municipalityId) ? s : sanitizePeerSessionForCalendar(s)
        );
    } else if (
      activeUser.role === 'municipal_encoder' ||
      activeUser.role === 'district_supervisor'
    ) {
      const allowedDistrictNames = new Set<string>();
      for (const m of municipalities) {
        if (allowedMuniIds.has(m.id) && m.district) {
          allowedDistrictNames.add(m.district);
        }
      }
      const districtPeerMuniIds = new Set<string>(allowedMuniIds);
      for (const m of municipalities) {
        if (m.district && allowedDistrictNames.has(m.district)) {
          districtPeerMuniIds.add(m.id);
        }
      }
      scopedSessions = allSessions
        .filter((s) => {
          if (allowedMuniIds.has(s.municipalityId)) return true;
          return districtPeerMuniIds.has(s.municipalityId) && !s.pendingApproval;
        })
        .map((s) =>
          allowedMuniIds.has(s.municipalityId) ? s : sanitizePeerSessionForCalendar(s)
        );
    } else {
      scopedSessions = allSessions.filter((s) => allowedMuniIds.has(s.municipalityId));
    }

    // Provide PII-stripped province-wide statistical records to District Supervisors & scoped Province Managers
    // so they can run accurate Cross-Municipality, Inter-District, and Whole-Province comparisons
    // without exposing any individual couple PII outside their assigned scope.
    const hasTempDistrictSupervision = delegationConfig.temporaryAssignments.some(
      (ta) =>
        ta.userId === activeUser.id &&
        (ta.kind === 'temp_district_supervisor' || ta.kind === 'supervisor_temp_scope')
    );
    const canBenchmarkProvinceWide =
      isProvincialFullScope ||
      activeUser.role === 'province_manager' ||
      activeUser.role === 'district_supervisor' ||
      hasTempDistrictSupervision;

    const allowedBenchmarkFieldIds =
      canBenchmarkProvinceWide && !isProvincialFullScope
        ? collectNonPiiFieldIds(mappedForms)
        : null;

    const benchmarkCouples =
      canBenchmarkProvinceWide && !isProvincialFullScope && allowedBenchmarkFieldIds
        ? allCouples.map((c, idx) =>
            allowedMuniIds.has(c.municipalityId)
              ? c
              : anonymizeCoupleForBenchmark(c, allowedBenchmarkFieldIds, idx)
          )
        : undefined;

    const benchmarkSessions =
      canBenchmarkProvinceWide && !isProvincialFullScope
        ? allSessions.map((s, idx) =>
            allowedMuniIds.has(s.municipalityId) ? s : anonymizeSessionForBenchmark(s, idx)
          )
        : undefined;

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

    // Compute privacy-safe Cross-LGU Resident Referrals across Iloilo municipalities
    // strictly scoped to the home municipalities visible to the signed-in user.
    const allCrossLguReferrals = computeCrossLguResidentReferrals({
      couples: allCouples,
      sessions: allSessions,
      municipalities,
      forms: mappedForms,
      decisionsConfig: crossLguResidencyDecisions,
    });
    const scopedCrossLguReferrals = isProvincialFullScope
      ? allCrossLguReferrals
      : allCrossLguReferrals.filter((ref) => allowedMuniIds.has(ref.homeMunicipalityId));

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
          benchmarkCouples,
          benchmarkSessions,
          forms: mappedForms,
          superAdminIconUrl,
          publicDashboardConfig,
          almanac: almanacRow?.categories || null,
          almanacSyncedAt: almanacRow?.updated_at || almanacRow?.categories?.updatedAt || undefined,
          staffCredentialVault: staffCredentialVaultForClient,
          encoderAssistantVaults: encoderVaultsForClient,
          sandboxConfig,
          delegationConfig,
          bannerNoticesConfig,
          calendarNotesConfig,
          reportTemplate,
          customReportLibrary,
          crossLguReferrals: scopedCrossLguReferrals,
          crossLguResidencyDecisions,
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
