import type {
  LoginScopeOption,
  Municipality,
  TemporaryStaffAssignment,
  User,
  UserRole,
} from '../types';

export const UNASSIGNED_SCOPE = 'unassigned';
export const ALL_PROVINCE_SCOPE = 'all';

/**
 * Parses a user's persisted `municipalityId` string into normalized scope tokens.
 * Backward-compatible with existing single values ('all', '1st Congressional District', 'muni_xyz')
 * as well as unassigned ('', 'unassigned') and comma-separated multi-assignments.
 */
export function parseStaffScopes(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => Boolean(s) && s.toLowerCase() !== UNASSIGNED_SCOPE);

  const unique: string[] = [];
  for (const p of parts) {
    if (!unique.includes(p)) unique.push(p);
  }
  return unique;
}

/**
 * Serializes an array of scope tokens into the single `municipality_id` text column.
 */
export function serializeStaffScopes(scopes: string[]): string {
  const cleaned = scopes
    .map((s) => s.trim())
    .filter((s) => Boolean(s) && s.toLowerCase() !== UNASSIGNED_SCOPE);

  if (cleaned.length === 0) return UNASSIGNED_SCOPE;
  if (cleaned.includes(ALL_PROVINCE_SCOPE)) return ALL_PROVINCE_SCOPE;

  const unique: string[] = [];
  for (const s of cleaned) {
    if (!unique.includes(s)) unique.push(s);
  }
  return unique.join(',');
}

export function isDistrictScopeToken(token: string): boolean {
  return token.includes('District');
}

export function isUserUnassigned(user: User): boolean {
  if (user.role === 'super_admin') return false;
  return parseStaffScopes(user.municipalityId).length === 0;
}

export function userHasProvinceWideScope(user: User): boolean {
  if (user.role === 'super_admin') return true;
  return parseStaffScopes(user.municipalityId).includes(ALL_PROVINCE_SCOPE);
}

/**
 * Returns every registered Municipality a user is permitted to view/manage
 * based on their assigned municipalities, assigned Congressional Districts, or 'all'.
 */
export function getUserVisibleMunicipalities(
  user: User | null,
  municipalities: Municipality[]
): Municipality[] {
  if (!user) return [];
  if (user.role === 'super_admin') return municipalities;

  const scopes = parseStaffScopes(user.municipalityId);
  if (scopes.length === 0) return [];
  if (scopes.includes(ALL_PROVINCE_SCOPE)) return municipalities;

  const scopeSet = new Set(scopes);
  return municipalities.filter(
    (m) => scopeSet.has(m.id) || scopeSet.has(m.district)
  );
}

/**
 * Returns all Congressional District names explicitly assigned to a user.
 */
export function getUserAssignedDistricts(user: User | null): string[] {
  if (!user) return [];
  return parseStaffScopes(user.municipalityId).filter(isDistrictScopeToken);
}

/**
 * Returns all specific Municipality IDs directly assigned to a user.
 */
export function getUserAssignedMunicipalityIds(user: User | null): string[] {
  if (!user) return [];
  return parseStaffScopes(user.municipalityId).filter(
    (token) => token !== ALL_PROVINCE_SCOPE && !isDistrictScopeToken(token)
  );
}

/**
 * True if this user is directly assigned to a specific municipality ID
 * (applies to Encoders, Assistants, Supervisors, and Managers assigned to that LGU).
 */
export function userDirectlyAssignedToMunicipality(
  user: User,
  municipalityId: string
): boolean {
  if (!municipalityId || municipalityId === ALL_PROVINCE_SCOPE || municipalityId === UNASSIGNED_SCOPE) {
    return false;
  }
  return getUserAssignedMunicipalityIds(user).includes(municipalityId);
}

/**
 * True if this user covers a specific registered Municipality either directly
 * (assigned to its municipality ID), via one of their assigned Congressional Districts,
 * or via province-wide scope ('all' / super_admin).
 */
export function userCoversMunicipality(
  user: User | null,
  municipality: Pick<Municipality, 'id' | 'district'> | null | undefined
): boolean {
  if (!user || !municipality) return false;
  if (user.role === 'super_admin') return true;
  const scopes = parseStaffScopes(user.municipalityId);
  if (scopes.length === 0) return false;
  if (scopes.includes(ALL_PROVINCE_SCOPE)) return true;
  return scopes.includes(municipality.id) || scopes.includes(municipality.district);
}

/**
 * True if this user can sign in from a specific municipality's map login prompt.
 * Strictly requires a DIRECT assignment to that municipality ID (home Encoder/Assistant
 * OR explicit temporary assignment to that municipality — never automatic district-wide entry).
 */
export function userCanSignInAtMunicipality(
  user: User,
  municipality: Pick<Municipality, 'id' | 'district'> | string,
  tempAssignments: TemporaryStaffAssignment[] = []
): boolean {
  if (user.role === 'super_admin') return false;
  const muniId = typeof municipality === 'string' ? municipality : municipality.id;
  if (!muniId || muniId === ALL_PROVINCE_SCOPE || muniId === UNASSIGNED_SCOPE) return false;

  if (userDirectlyAssignedToMunicipality(user, muniId)) {
    return true;
  }
  return tempAssignments.some(
    (ta) =>
      ta.userId === user.id &&
      (ta.kind === 'encoder_temp_muni' || ta.kind === 'supervisor_temp_scope') &&
      ta.targetScope === muniId
  );
}

/**
 * True if this user can sign in from a specific Congressional District's map login prompt.
 * Covers permanent District Supervisors, Supervisors temporarily assigned to that District,
 * and Encoders/Managers appointed as Temporary District Supervisor of a vacant District.
 */
export function userCanSignInAtDistrict(
  user: User,
  districtName: string,
  tempAssignments: TemporaryStaffAssignment[] = []
): boolean {
  if (user.role === 'super_admin') return false;
  if (!districtName || districtName === 'All Districts') return false;
  if (getUserAssignedDistricts(user).includes(districtName)) {
    return true;
  }
  return tempAssignments.some(
    (ta) =>
      ta.userId === user.id &&
      (ta.kind === 'temp_district_supervisor' || ta.kind === 'supervisor_temp_scope') &&
      ta.targetScope === districtName
  );
}

/**
 * True if this user can sign in from the Province-Wide (outside map) login prompt.
 */
export function userCanSignInAtProvince(user: User): boolean {
  if (user.role !== 'province_manager') return false;
  return userHasProvinceWideScope(user);
}

export interface ResolvedScopedSession {
  role: UserRole;
  municipalityId: string;
  isActingSession: boolean;
  actingRoleLabel?: string;
  baseRole: UserRole;
}

/**
 * Resolves the single isolated scope + effective role for a user signing into a specific
 * map/scope target. Only identity (name, profile, password) carries across assignments;
 * data and permissions stay strictly isolated to the single clicked scope.
 */
export function resolveScopedSessionForUser(
  dbUser: User,
  scopeType: 'super_admin' | 'province' | 'district' | 'municipality',
  scopeId: string,
  tempAssignments: TemporaryStaffAssignment[] = []
): ResolvedScopedSession {
  if (scopeType === 'super_admin') {
    return {
      role: 'super_admin',
      municipalityId: ALL_PROVINCE_SCOPE,
      isActingSession: false,
      baseRole: dbUser.role,
    };
  }

  if (scopeType === 'province') {
    return {
      role: 'province_manager',
      municipalityId: ALL_PROVINCE_SCOPE,
      isActingSession: false,
      baseRole: dbUser.role,
    };
  }

  if (scopeType === 'district') {
    const isTemp =
      dbUser.role !== 'district_supervisor' ||
      tempAssignments.some(
        (ta) =>
          ta.userId === dbUser.id &&
          (ta.kind === 'temp_district_supervisor' || ta.kind === 'supervisor_temp_scope') &&
          ta.targetScope === scopeId
      );
    return {
      role: 'district_supervisor',
      municipalityId: scopeId,
      isActingSession: isTemp,
      actingRoleLabel: isTemp ? 'Acting District Supervisor' : undefined,
      baseRole: dbUser.role,
    };
  }

  // scopeType === 'municipality'
  if (dbUser.role === 'municipal_assistant') {
    return {
      role: 'municipal_assistant',
      municipalityId: scopeId,
      isActingSession: false,
      baseRole: dbUser.role,
    };
  }

  const isTempMuni =
    dbUser.role !== 'municipal_encoder' ||
    tempAssignments.some(
      (ta) =>
        ta.userId === dbUser.id &&
        (ta.kind === 'encoder_temp_muni' || ta.kind === 'supervisor_temp_scope') &&
        ta.targetScope === scopeId
    );
  return {
    role: 'municipal_encoder',
    municipalityId: scopeId,
    isActingSession: isTempMuni,
    actingRoleLabel: isTempMuni ? 'Acting Municipal Encoder' : undefined,
    baseRole: dbUser.role,
  };
}

/**
 * Re-validates on every authenticated request that `dbUser` STILL has authorization
 * for the single scope stored inside the signed session cookie.
 */
export function isUserAuthorizedForSessionScope(
  dbUser: User,
  sessionMuniId: string,
  tempAssignments: TemporaryStaffAssignment[] = []
): boolean {
  if (dbUser.status !== 'Active') return false;
  if (dbUser.role === 'super_admin') return true;
  const cleanScope = String(sessionMuniId || '').trim();
  if (!cleanScope || cleanScope === UNASSIGNED_SCOPE) return false;
  if (cleanScope === ALL_PROVINCE_SCOPE) {
    return userCanSignInAtProvince(dbUser);
  }
  if (isDistrictScopeToken(cleanScope)) {
    return userCanSignInAtDistrict(dbUser, cleanScope, tempAssignments);
  }
  return userCanSignInAtMunicipality(dbUser, cleanScope, tempAssignments);
}

/**
 * Lists every single isolated scope this user is authorized to enter (used when signing in
 * via Email/Username so multi-assigned staff pick ONE specific Municipality or District).
 */
export function listAvailableLoginScopesForUser(
  user: User,
  municipalities: Pick<Municipality, 'id' | 'name' | 'district'>[],
  tempAssignments: TemporaryStaffAssignment[] = []
): LoginScopeOption[] {
  if (user.role === 'super_admin') {
    return [
      {
        scopeType: 'super_admin',
        scopeId: ALL_PROVINCE_SCOPE,
        label: 'Provincial System Administration',
        roleLabel: 'Super Admin',
        isActing: false,
      },
    ];
  }

  const options: LoginScopeOption[] = [];
  const seen = new Set<string>();
  const muniById = new Map(municipalities.map((m) => [m.id, m]));

  // 1) Province-wide scope (Province Manager)
  if (userCanSignInAtProvince(user)) {
    seen.add('province:all');
    options.push({
      scopeType: 'province',
      scopeId: ALL_PROVINCE_SCOPE,
      label: 'Province of Iloilo (All Districts)',
      roleLabel: 'Province Manager',
      isActing: false,
    });
  }

  // 2) Permanent + Temporary District scopes
  const districtSet = new Set<string>(getUserAssignedDistricts(user));
  for (const ta of tempAssignments) {
    if (
      ta.userId === user.id &&
      (ta.kind === 'temp_district_supervisor' || ta.kind === 'supervisor_temp_scope') &&
      isDistrictScopeToken(ta.targetScope)
    ) {
      districtSet.add(ta.targetScope);
    }
  }
  for (const dist of Array.from(districtSet).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  )) {
    const key = `district:${dist}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const resolved = resolveScopedSessionForUser(user, 'district', dist, tempAssignments);
    options.push({
      scopeType: 'district',
      scopeId: dist,
      label: dist,
      roleLabel: resolved.isActingSession ? 'Acting District Supervisor' : 'District Supervisor',
      isActing: resolved.isActingSession,
    });
  }

  // 3) Direct Permanent + Temporary Municipality scopes
  const muniIdSet = new Set<string>(getUserAssignedMunicipalityIds(user));
  for (const ta of tempAssignments) {
    if (
      ta.userId === user.id &&
      (ta.kind === 'encoder_temp_muni' || ta.kind === 'supervisor_temp_scope') &&
      !isDistrictScopeToken(ta.targetScope)
    ) {
      muniIdSet.add(ta.targetScope);
    }
  }
  for (const mId of muniIdSet) {
    const muni = muniById.get(mId);
    if (!muni) continue;
    const key = `municipality:${mId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const resolved = resolveScopedSessionForUser(user, 'municipality', mId, tempAssignments);
    options.push({
      scopeType: 'municipality',
      scopeId: mId,
      label: `Municipality of ${muni.name}`,
      roleLabel:
        resolved.role === 'municipal_assistant'
          ? 'Assistant Encoder'
          : resolved.isActingSession
          ? 'Acting Municipal Encoder'
          : 'Municipal Encoder',
      isActing: resolved.isActingSession,
    });
  }

  return options;
}

/**
 * Checks whether two staff accounts share at least one login scope
 * (same municipality ID, same Congressional District, a District covering the other's Municipality,
 * or both Province-Wide 'all'), used to prevent ambiguous duplicate passwords at the same sign-in prompt.
 */
export function doStaffScopesOverlap(
  roleA: User['role'],
  scopesA: string[],
  roleB: User['role'],
  scopesB: string[],
  municipalities: Pick<Municipality, 'id' | 'district'>[] = []
): boolean {
  if (roleA === 'super_admin' || roleB === 'super_admin') return false;
  if (scopesA.length === 0 || scopesB.length === 0) return false;

  const setB = new Set(scopesB);
  const muniDistrictById = new Map<string, string>();
  for (const m of municipalities) {
    muniDistrictById.set(m.id, m.district);
  }

  for (const tokenA of scopesA) {
    if (tokenA === ALL_PROVINCE_SCOPE) {
      if (
        roleA === 'province_manager' &&
        roleB === 'province_manager' &&
        setB.has(ALL_PROVINCE_SCOPE)
      ) {
        return true;
      }
      continue;
    }
    if (setB.has(tokenA)) {
      return true;
    }
    // Check cross-level overlap: a District assignment overlaps any Municipality inside that District
    if (isDistrictScopeToken(tokenA)) {
      for (const tokenB of scopesB) {
        if (!isDistrictScopeToken(tokenB) && tokenB !== ALL_PROVINCE_SCOPE) {
          if (muniDistrictById.get(tokenB) === tokenA) {
            return true;
          }
        }
      }
    } else {
      const distOfA = muniDistrictById.get(tokenA);
      if (distOfA && setB.has(distOfA)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Formats a concise human-readable summary of a user's current assignments.
 */
export function formatStaffScopeSummary(
  user: User,
  municipalities: Municipality[]
): string {
  if (user.role === 'super_admin') return 'System-Wide (Super Admin)';
  const scopes = parseStaffScopes(user.municipalityId);
  if (scopes.length === 0) return 'Unassigned (Available Pool)';
  if (scopes.includes(ALL_PROVINCE_SCOPE)) return 'Whole Province (Districts I–V)';

  const labels = scopes.map((token) => {
    if (isDistrictScopeToken(token)) {
      return token.replace(' Congressional District', ' District');
    }
    const muni = municipalities.find((m) => m.id === token);
    return muni ? muni.name : token;
  });

  if (labels.length === 1) {
    const only = scopes[0];
    if (!isDistrictScopeToken(only)) {
      const muni = municipalities.find((m) => m.id === only);
      return muni ? `Municipality of ${muni.name}` : labels[0];
    }
    return labels[0];
  }
  return labels.join(', ');
}

