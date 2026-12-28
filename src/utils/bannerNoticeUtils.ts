import {
  BannerNoticeTargetRole,
  Municipality,
  StaffBannerNotice,
  User,
} from '../types';
import {
  ALL_PROVINCE_SCOPE,
  getUserAssignedDistricts,
  getUserAssignedMunicipalityIds,
  parseStaffScopes,
} from './staffScopeUtils';

export const NOTICE_ROLE_LABELS: Record<BannerNoticeTargetRole, string> = {
  district_supervisor: 'District Supervisors',
  municipal_encoder: 'Municipal Encoders',
  municipal_assistant: 'Assistant Encoders',
};

export function isNoticeExpired(notice: StaffBannerNotice, nowMs: number = Date.now()): boolean {
  if (notice.manuallyExpiredAt) return true;
  const expMs = Date.parse(notice.expiresAt);
  if (Number.isNaN(expMs)) return true;
  return expMs <= nowMs;
}

export function isNoticeActive(notice: StaffBannerNotice, nowMs: number = Date.now()): boolean {
  return !isNoticeExpired(notice, nowMs);
}

/**
 * Resolves every registered Municipality ID covered by a notice,
 * strictly clamped by `authorDistrictScope` whenever authored by a District Supervisor.
 */
export function resolveNoticeCoveredMunicipalityIds(
  notice: StaffBannerNotice,
  allMunicipalities: Municipality[]
): Set<string> {
  const authorDistSet =
    notice.createdByRole === 'district_supervisor' &&
    notice.authorDistrictScope &&
    notice.authorDistrictScope.length > 0
      ? new Set(notice.authorDistrictScope)
      : null;

  const eligiblePool = authorDistSet
    ? allMunicipalities.filter((m) => authorDistSet.has(m.district))
    : allMunicipalities;

  if (notice.scopeMode === 'all_authorized') {
    return new Set(eligiblePool.map((m) => m.id));
  }

  const distSet = new Set(notice.targetDistricts || []);
  const muniSet = new Set(notice.targetMunicipalityIds || []);
  const matched = new Set<string>();

  for (const m of eligiblePool) {
    if (distSet.has(m.district) || muniSet.has(m.id)) {
      matched.add(m.id);
    }
  }
  return matched;
}

/**
 * Resolves every Congressional District name covered by a notice
 * (either explicitly selected, implied by a selected municipality, or all authorized).
 */
export function resolveNoticeCoveredDistricts(
  notice: StaffBannerNotice,
  allMunicipalities: Municipality[]
): Set<string> {
  const coveredMunis = resolveNoticeCoveredMunicipalityIds(notice, allMunicipalities);
  const districts = new Set<string>();

  if (notice.scopeMode === 'all_authorized') {
    if (
      notice.createdByRole === 'district_supervisor' &&
      notice.authorDistrictScope &&
      notice.authorDistrictScope.length > 0
    ) {
      for (const d of notice.authorDistrictScope) districts.add(d);
    } else {
      for (const m of allMunicipalities) {
        if (m.district) districts.add(m.district);
      }
    }
    return districts;
  }

  const authorDistSet =
    notice.createdByRole === 'district_supervisor' &&
    notice.authorDistrictScope &&
    notice.authorDistrictScope.length > 0
      ? new Set(notice.authorDistrictScope)
      : null;

  for (const d of notice.targetDistricts || []) {
    if (!authorDistSet || authorDistSet.has(d)) {
      districts.add(d);
    }
  }
  for (const m of allMunicipalities) {
    if (coveredMunis.has(m.id) && m.district) {
      districts.add(m.district);
    }
  }
  return districts;
}

/**
 * Strict visibility gate determining whether a signed-in user should see a given notice
 * in their live workspace Facts, News & Reminders marquee banner.
 */
export function doesNoticeMatchBannerViewer(params: {
  notice: StaffBannerNotice;
  viewer: User | null;
  allMunicipalities: Municipality[];
  viewerVisibleMunicipalities: Municipality[];
  viewerSupervisedDistricts: string[];
  activeMunicipalityId: string;
  nowMs?: number;
}): boolean {
  const {
    notice,
    viewer,
    allMunicipalities,
    viewerVisibleMunicipalities,
    viewerSupervisedDistricts,
    activeMunicipalityId,
    nowMs = Date.now(),
  } = params;

  if (!viewer) return false;
  if (!isNoticeActive(notice, nowMs)) return false;

  const coveredMuniIds = resolveNoticeCoveredMunicipalityIds(notice, allMunicipalities);
  const coveredDistricts = resolveNoticeCoveredDistricts(notice, allMunicipalities);

  // Assistant Encoder: strictly single assigned municipality AND must include 'municipal_assistant'
  if (viewer.role === 'municipal_assistant') {
    if (!notice.targetRoles.includes('municipal_assistant')) return false;
    const assignedMuniIds = getUserAssignedMunicipalityIds(viewer);
    return assignedMuniIds.some((mId) => coveredMuniIds.has(mId));
  }

  // Municipal Encoder (including dual-role Temporary District Supervisor)
  if (viewer.role === 'municipal_encoder') {
    const directMuniIds = getUserAssignedMunicipalityIds(viewer);
    const encoderMatch =
      notice.targetRoles.includes('municipal_encoder') &&
      directMuniIds.some((mId) => coveredMuniIds.has(mId));
    if (encoderMatch) return true;

    // Dual-role Temporary District Supervisor: also receives Manager/Admin notices aimed at Supervisors for their supervised district(s)
    if (viewerSupervisedDistricts.length > 0) {
      if (notice.createdByUserId === viewer.id) return true;
      if (
        notice.createdByRole !== 'district_supervisor' &&
        notice.targetRoles.includes('district_supervisor') &&
        viewerSupervisedDistricts.some((d) => coveredDistricts.has(d))
      ) {
        return true;
      }
    }
    return false;
  }

  // Permanent District Supervisor
  if (viewer.role === 'district_supervisor') {
    // Author always sees their own active district notice for live confirmation (strictly within their district)
    if (notice.createdByUserId === viewer.id) {
      if (activeMunicipalityId !== 'all') {
        return coveredMuniIds.has(activeMunicipalityId);
      }
      return true;
    }

    // Supervisor-authored notices NEVER leak across districts or to other Supervisors
    if (notice.createdByRole === 'district_supervisor') {
      return false;
    }

    // Manager / Super Admin notices targeting District Supervisors covering any of their supervised districts
    if (!notice.targetRoles.includes('district_supervisor')) return false;

    const myDistricts =
      viewerSupervisedDistricts.length > 0
        ? viewerSupervisedDistricts
        : getUserAssignedDistricts(viewer);
    const myDirectMunis = getUserAssignedMunicipalityIds(viewer);

    const inMyScope =
      myDistricts.some((d) => coveredDistricts.has(d)) ||
      myDirectMunis.some((mId) => coveredMuniIds.has(mId));
    if (!inMyScope) return false;

    if (activeMunicipalityId !== 'all') {
      const focusedMuni = allMunicipalities.find((m) => m.id === activeMunicipalityId);
      return (
        coveredMuniIds.has(activeMunicipalityId) ||
        Boolean(focusedMuni && coveredDistricts.has(focusedMuni.district))
      );
    }
    return true;
  }

  // Province Manager: sees Manager/Admin notices they posted or covering their focused scope
  if (viewer.role === 'province_manager') {
    const viewerScopes = parseStaffScopes(viewer.municipalityId);
    const isWholeProvince = viewerScopes.includes(ALL_PROVINCE_SCOPE);
    const visibleMuniIdSet = new Set(viewerVisibleMunicipalities.map((m) => m.id));

    if (notice.createdByUserId === viewer.id) {
      if (activeMunicipalityId !== 'all') return coveredMuniIds.has(activeMunicipalityId);
      return true;
    }

    // Dual-role Temp District Supervisor manager receives supervisor-targeted notices for their district
    const tempSupMatch =
      viewerSupervisedDistricts.length > 0 &&
      notice.createdByRole !== 'district_supervisor' &&
      notice.targetRoles.includes('district_supervisor') &&
      viewerSupervisedDistricts.some((d) => coveredDistricts.has(d));
    if (tempSupMatch) return true;

    // Otherwise show active Manager/SuperAdmin notices covering their authorized/focused view
    if (notice.createdByRole === 'district_supervisor') return false;
    if (activeMunicipalityId !== 'all') {
      return coveredMuniIds.has(activeMunicipalityId);
    }
    if (isWholeProvince) return true;
    return Array.from(coveredMuniIds).some((id) => visibleMuniIdSet.has(id));
  }

  // Super Admin: sees active notices matching currently focused municipality (or all when 'all')
  if (viewer.role === 'super_admin') {
    if (activeMunicipalityId !== 'all') {
      return coveredMuniIds.has(activeMunicipalityId);
    }
    return true;
  }

  return false;
}

/**
 * Determines whether a signed-in user can view a notice inside the Reminders management console
 * (Active & Expired Archive lists).
 */
export function canUserSeeNoticeInConsole(params: {
  notice: StaffBannerNotice;
  viewer: User | null;
  allMunicipalities: Municipality[];
  viewerVisibleMunicipalities: Municipality[];
  viewerSupervisedDistricts: string[];
}): boolean {
  const {
    notice,
    viewer,
    allMunicipalities,
    viewerVisibleMunicipalities,
    viewerSupervisedDistricts,
  } = params;

  if (!viewer) return false;
  if (viewer.role === 'super_admin') return true;
  if (notice.createdByUserId === viewer.id) return true;

  const coveredMuniIds = resolveNoticeCoveredMunicipalityIds(notice, allMunicipalities);
  const coveredDistricts = resolveNoticeCoveredDistricts(notice, allMunicipalities);

  if (viewer.role === 'province_manager') {
    const viewerScopes = parseStaffScopes(viewer.municipalityId);
    if (viewerScopes.includes(ALL_PROVINCE_SCOPE)) return true;
    const visSet = new Set(viewerVisibleMunicipalities.map((m) => m.id));
    return Array.from(coveredMuniIds).some((id) => visSet.has(id));
  }

  if (viewer.role === 'district_supervisor' || viewerSupervisedDistricts.length > 0) {
    // Supervisors see notices they authored (handled above) AND Manager/Admin notices aimed at Supervisors in their district
    if (
      notice.createdByRole !== 'district_supervisor' &&
      notice.targetRoles.includes('district_supervisor') &&
      viewerSupervisedDistricts.some((d) => coveredDistricts.has(d))
    ) {
      return true;
    }
    return false;
  }

  return false;
}

/**
 * Determines whether a signed-in user is authorized to edit, expire early, re-post, or delete a notice.
 */
export function canUserManageNotice(params: {
  notice: StaffBannerNotice;
  viewer: User | null;
  viewerSupervisedDistricts: string[];
}): boolean {
  const { notice, viewer, viewerSupervisedDistricts } = params;
  if (!viewer) return false;
  if (viewer.role === 'super_admin') return true;
  if (viewer.role === 'province_manager') {
    return (
      notice.createdByUserId === viewer.id ||
      notice.createdByRole === 'province_manager' ||
      notice.createdByRole === 'district_supervisor'
    );
  }
  if (viewer.role === 'district_supervisor' || viewerSupervisedDistricts.length > 0) {
    return notice.createdByUserId === viewer.id;
  }
  return false;
}

export function formatNoticeExpiryDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatNoticeCountdown(expiresAtIso: string, nowMs: number = Date.now()): string {
  const diffMs = Date.parse(expiresAtIso) - nowMs;
  if (Number.isNaN(diffMs) || diffMs <= 0) return 'Expired';

  const totalMinutes = Math.floor(diffMs / 60000);
  if (totalMinutes < 60) {
    return `${Math.max(1, totalMinutes)}m left`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) {
    const remMins = totalMinutes % 60;
    return remMins > 0 ? `${totalHours}h ${remMins}m left` : `${totalHours}h left`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days}d ${remHours}h left` : `${days}d left`;
}

export function formatNoticeTargetCoverage(
  notice: StaffBannerNotice,
  allMunicipalities: Municipality[]
): string {
  if (notice.scopeMode === 'all_authorized') {
    if (
      notice.createdByRole === 'district_supervisor' &&
      notice.authorDistrictScope &&
      notice.authorDistrictScope.length > 0
    ) {
      return notice.authorDistrictScope
        .map((d) => d.replace(' Congressional District', ' District'))
        .join(', ');
    }
    return 'Whole Province (All Districts)';
  }

  const parts: string[] = [];
  if (notice.targetDistricts.length > 0) {
    parts.push(
      notice.targetDistricts
        .map((d) => d.replace(' Congressional District', ' Dist.'))
        .join(', ')
    );
  }
  if (notice.targetMunicipalityIds.length > 0) {
    const names = notice.targetMunicipalityIds
      .map((id) => allMunicipalities.find((m) => m.id === id)?.name || id)
      .sort((a, b) => a.localeCompare(b));
    if (names.length <= 4) {
      parts.push(names.join(', '));
    } else {
      parts.push(`${names.slice(0, 3).join(', ')} +${names.length - 3} more`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : 'Selected Scope';
}

export function formatNoticeTargetRoles(roles: BannerNoticeTargetRole[]): string {
  return roles.map((r) => NOTICE_ROLE_LABELS[r] || r).join(', ');
}

export function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}
