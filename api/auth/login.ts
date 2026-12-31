import { getSupabaseAdmin, apiNotConfiguredResponse } from '../_lib/supabaseAdmin.js';
import {
  buildSessionCookieHeader,
  createNewSessionPayload,
  hashPasswordServer,
  verifyPasswordServer,
  verifySameOriginRequest,
  verifySessionFromRequest,
} from '../_lib/session.js';
import {
  mapMunicipalityFromRow,
  mapUserFromRow,
  normalizeDelegationConfig,
  sanitizeUserForClient,
} from '../_lib/mappers.js';
import { emitMetric } from '../_lib/metrics.js';
import {
  listAvailableLoginScopesForUser,
  resolveScopedSessionForUser,
  userCanSignInAtDistrict,
  userCanSignInAtMunicipality,
  userCanSignInAtProvince,
  userDirectlyAssignedToMunicipality,
} from '../../src/utils/staffScopeUtils.js';
import type { User } from '../../src/types';

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  if (!verifySameOriginRequest(request)) {
    emitMetric('iupod.auth.login', 1, { mode: 'csrf', outcome: 'blocked' });
    return Response.json(
      { success: false, error: 'Cross-origin login request blocked.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return Response.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const mode = String(body?.mode || '');

  try {
    // 1) Verify current authenticated user's password (used to unlock client-side RSA vault without exposing passwordHash)
    if (mode === 'verify_password') {
      const sess = verifySessionFromRequest(request);
      if (!sess.valid || !sess.payload) {
        return Response.json(
          { success: false, error: 'Session expired. Please sign in again.' },
          { status: 401 }
        );
      }
      const password = String(body?.password || '');
      if (!password.trim()) {
        return Response.json({ success: false, error: 'Password is required.' }, { status: 400 });
      }
      const { data: userRow, error } = await admin
        .from('users')
        .select('*')
        .eq('id', sess.payload.uid)
        .maybeSingle();
      if (error || !userRow) {
        return Response.json({ success: false, error: 'Account not found.' }, { status: 404 });
      }
      const user = mapUserFromRow(userRow);
      const valid = verifyPasswordServer(password, user.passwordHash);
      emitMetric('iupod.auth.verify_password', 1, { outcome: valid ? 'valid' : 'invalid' });
      return Response.json({ success: valid, error: valid ? undefined : 'Incorrect password.' });
    }

    // 2) First-run Super Admin registration (only permitted when zero super_admin rows exist)
    if (mode === 'register_super_admin') {
      const name = String(body?.name || '').trim();
      const email = String(body?.email || '').trim().toLowerCase();
      const designation =
        String(body?.designation || '').trim() || 'Super Admin · Provincial PMOC Coordinator';
      const password = String(body?.password || '');

      if (!name || !email || password.trim().length < 6) {
        return Response.json(
          {
            success: false,
            error: 'Provide full name, valid email, and a password of at least 6 characters.',
          },
          { status: 400 }
        );
      }

      const { count, error: countErr } = await admin
        .from('users')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'super_admin');
      if (countErr) throw new Error(countErr.message);
      if ((count ?? 0) > 0) {
        return Response.json(
          { success: false, error: 'A Super Admin account already exists.' },
          { status: 409 }
        );
      }

      const now = new Date().toISOString();
      const passwordHash = hashPasswordServer(password);
      const adminUser: User = {
        id: `user_sa_${Date.now()}`,
        name,
        email,
        username: email,
        role: 'super_admin',
        municipalityId: 'all',
        designation,
        contactNumber: '',
        passwordHash,
        status: 'Active',
        createdAt: now,
      };

      const { error: insertErr } = await admin.from('users').upsert(
        {
          id: adminUser.id,
          name: adminUser.name,
          email: adminUser.email,
          username: adminUser.username,
          role: adminUser.role,
          municipality_id: adminUser.municipalityId,
          designation: adminUser.designation,
          contact_number: null,
          password: adminUser.passwordHash,
          status: adminUser.status,
          updated_at: now,
        },
        { onConflict: 'id' }
      );
      if (insertErr) throw new Error(insertErr.message);

      const sessionPayload = createNewSessionPayload(adminUser);
      emitMetric('iupod.auth.login', 1, { mode, outcome: 'success' });
      return Response.json(
        { success: true, user: sanitizeUserForClient(adminUser) },
        {
          headers: {
            'Set-Cookie': buildSessionCookieHeader(request, sessionPayload),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    // 3) Identifier (email/username) + password login
    if (mode === 'identifier') {
      const cleanId = String(body?.identifier || '').trim().toLowerCase();
      const password = String(body?.password || '');
      if (!cleanId || !password.trim()) {
        return Response.json(
          { success: false, error: 'Please enter your email/username and password.' },
          { status: 400 }
        );
      }

      // Direct indexed lookup by email or username instead of loading every staff user row
      const [byEmail, byUsername] = await Promise.all([
        admin.from('users').select('*').ilike('email', cleanId).limit(1),
        admin.from('users').select('*').ilike('username', cleanId).limit(1),
      ]);
      if (byEmail.error) throw new Error(byEmail.error.message);
      if (byUsername.error) throw new Error(byUsername.error.message);

      const matchedRow = byEmail.data?.[0] || byUsername.data?.[0] || null;
      const target = matchedRow ? mapUserFromRow(matchedRow) : null;
      if (!target) {
        emitMetric('iupod.auth.login', 1, { mode, outcome: 'not_found' });
        return Response.json(
          { success: false, error: 'No account found with that email or username.' },
          { status: 401 }
        );
      }
      if (target.status === 'Suspended') {
        emitMetric('iupod.auth.login', 1, { mode, outcome: 'suspended' });
        return Response.json(
          { success: false, error: 'This account is currently set to Inactive.' },
          { status: 403 }
        );
      }
      if (!verifyPasswordServer(password, target.passwordHash)) {
        emitMetric('iupod.auth.login', 1, { mode, outcome: 'invalid_password' });
        return Response.json({ success: false, error: 'Incorrect password.' }, { status: 401 });
      }

      // Single-scope enforcement: resolve all valid individual scopes for this account
      const [muniListRes, delRes] = await Promise.all([
        admin.from('municipalities').select('*').order('name'),
        admin
          .from('questionnaire_configs')
          .select('categories, updated_at')
          .eq('id', 'app_delegation_config')
          .maybeSingle(),
      ]);
      const allMunis = (muniListRes.data || []).map(mapMunicipalityFromRow);
      const delegation = normalizeDelegationConfig(delRes.data?.categories, delRes.data?.updated_at);
      const availableScopes = listAvailableLoginScopesForUser(
        target,
        allMunis,
        delegation.temporaryAssignments
      );

      if (availableScopes.length === 0) {
        return Response.json(
          {
            success: false,
            error:
              'Your account is currently unassigned. Ask your Super Admin or Supervisor to assign you to a Municipality or District.',
          },
          { status: 403 }
        );
      }

      const requestedScopeType = body?.selectedScopeType as
        | 'super_admin'
        | 'province'
        | 'district'
        | 'municipality'
        | undefined;
      const requestedScopeId =
        typeof body?.selectedScopeId === 'string' ? body.selectedScopeId.trim() : '';

      let chosenScope = availableScopes.length === 1 ? availableScopes[0] : undefined;
      if (requestedScopeType && requestedScopeId) {
        chosenScope = availableScopes.find(
          (s) => s.scopeType === requestedScopeType && s.scopeId === requestedScopeId
        );
        if (!chosenScope) {
          return Response.json(
            { success: false, error: 'You are not assigned to the selected Municipality or District.' },
            { status: 403 }
          );
        }
      }

      if (!chosenScope) {
        // Multi-assigned account must pick ONE specific Municipality or District to enter
        return Response.json(
          {
            success: false,
            requiresScopeSelection: true,
            availableScopes,
            staffName: target.name,
          },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const resolved = resolveScopedSessionForUser(
        target,
        chosenScope.scopeType,
        chosenScope.scopeId,
        delegation.temporaryAssignments
      );
      const scopedUser: User = {
        ...target,
        role: resolved.role,
        municipalityId: resolved.municipalityId,
        isActingSession: resolved.isActingSession,
        actingRoleLabel: resolved.actingRoleLabel,
        baseRole: resolved.baseRole,
      };

      const sessionPayload = createNewSessionPayload(scopedUser);
      emitMetric('iupod.auth.login', 1, { mode, role: scopedUser.role, outcome: 'success' });
      return Response.json(
        { success: true, user: sanitizeUserForClient(scopedUser) },
        {
          headers: {
            'Set-Cookie': buildSessionCookieHeader(request, sessionPayload),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    // 4) Scope-driven map login (super_admin | province | district | municipality | any_staff)
    if (mode === 'scope') {
      const scopeType = body?.scopeType as
        | 'super_admin'
        | 'province'
        | 'district'
        | 'municipality'
        | 'any_staff';
      const scopeId = String(body?.scopeId || '');
      const password = String(body?.password || '');

      // Disable province-wide blind password sweep across all staff accounts
      if (scopeType === 'any_staff') {
        emitMetric('iupod.auth.login', 1, { mode, scope: 'any_staff', outcome: 'blocked' });
        return Response.json(
          {
            success: false,
            error:
              'Please select your specific municipality, district, or province on the map — or sign in with your Email/Username and password.',
          },
          { status: 400 }
        );
      }

      if (!password.trim()) {
        return Response.json({ success: false, error: 'Please enter a password.' }, { status: 400 });
      }

      const [usersRes, munisRes, delRes] = await Promise.all([
        admin.from('users').select('*'),
        scopeType === 'municipality'
          ? admin.from('municipalities').select('*').eq('id', scopeId).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        admin
          .from('questionnaire_configs')
          .select('categories, updated_at')
          .eq('id', 'app_delegation_config')
          .maybeSingle(),
      ]);
      if (usersRes.error) throw new Error(usersRes.error.message);

      const allUsers = (usersRes.data || []).map(mapUserFromRow);
      const targetMuni = munisRes.data ? mapMunicipalityFromRow(munisRes.data) : scopeId;
      const delegation = normalizeDelegationConfig(delRes.data?.categories, delRes.data?.updated_at);
      const tempAssignments = delegation.temporaryAssignments;

      const candidates = allUsers
        .filter((u) => {
          if (scopeType === 'super_admin') return u.role === 'super_admin';
          if (scopeType === 'province') return userCanSignInAtProvince(u);
          if (scopeType === 'district') return userCanSignInAtDistrict(u, scopeId, tempAssignments);
          if (scopeType === 'municipality') {
            return userCanSignInAtMunicipality(u, targetMuni, tempAssignments);
          }
          return false;
        })
        .sort((a, b) => {
          if (scopeType === 'municipality') {
            const aDirect = userDirectlyAssignedToMunicipality(a, scopeId) ? 0 : 1;
            const bDirect = userDirectlyAssignedToMunicipality(b, scopeId) ? 0 : 1;
            return aDirect - bDirect;
          }
          return 0;
        });

      if (candidates.length === 0) {
        emitMetric('iupod.auth.login', 1, { mode, scope: scopeType, outcome: 'no_candidates' });
        return Response.json(
          {
            success: false,
            error:
              scopeType === 'super_admin'
                ? 'No Super Admin account has been registered yet.'
                : scopeType === 'province'
                ? 'No Province-Wide Manager account has been assigned yet.'
                : scopeType === 'district'
                ? `No staff account has been assigned to ${scopeId} yet.`
                : 'No staff account has been assigned to this municipality yet.',
          },
          { status: 401 }
        );
      }

      for (const candidate of candidates) {
        if (candidate.status !== 'Active') continue;
        if (verifyPasswordServer(password, candidate.passwordHash)) {
          const resolved = resolveScopedSessionForUser(
            candidate,
            scopeType,
            scopeId,
            tempAssignments
          );
          const scopedUser: User = {
            ...candidate,
            role: resolved.role,
            municipalityId: resolved.municipalityId,
            isActingSession: resolved.isActingSession,
            actingRoleLabel: resolved.actingRoleLabel,
            baseRole: resolved.baseRole,
          };
          const sessionPayload = createNewSessionPayload(scopedUser);
          emitMetric('iupod.auth.login', 1, {
            mode,
            role: scopedUser.role,
            outcome: 'success',
          });
          return Response.json(
            { success: true, user: sanitizeUserForClient(scopedUser) },
            {
              headers: {
                'Set-Cookie': buildSessionCookieHeader(request, sessionPayload),
                'Cache-Control': 'no-store',
              },
            }
          );
        }
      }

      for (const candidate of candidates) {
        if (candidate.status === 'Suspended' && verifyPasswordServer(password, candidate.passwordHash)) {
          emitMetric('iupod.auth.login', 1, { mode, outcome: 'suspended' });
          return Response.json(
            { success: false, error: 'This account is currently set to Inactive.' },
            { status: 403 }
          );
        }
      }

      emitMetric('iupod.auth.login', 1, { mode, scope: scopeType, outcome: 'invalid_password' });
      return Response.json(
        {
          success: false,
          error:
            scopeType === 'super_admin'
              ? 'Incorrect Super Admin password.'
              : 'Incorrect password for this scope.',
        },
        { status: 401 }
      );
    }

    return Response.json({ success: false, error: 'Unsupported auth mode.' }, { status: 400 });
  } catch (err: any) {
    console.error(`[api/auth/login ${mode}] error:`, err);
    emitMetric('iupod.auth.login', 1, { mode: mode || 'unknown', outcome: 'error' });
    return Response.json(
      { success: false, error: err?.message || 'Authentication failed.' },
      { status: 500 }
    );
  } finally {
    emitMetric('iupod.auth.login.duration_ms', performance.now() - startedAt);
  }
}
