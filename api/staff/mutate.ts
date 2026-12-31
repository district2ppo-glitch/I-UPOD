import { getSupabaseAdmin, apiNotConfiguredResponse } from '../_lib/supabaseAdmin.js';
import {
  buildClearSessionCookieHeader,
  refreshSessionCookieHeader,
  verifySameOriginRequest,
  verifySessionFromRequest,
} from '../_lib/session.js';
import {
  buildCoupleRowPayload,
  DEFAULT_RECOMMENDED_SANDBOX_DAYS,
  mapCoupleFromRow,
  mapMunicipalityFromRow,
  mapUserFromRow,
  normalizeDelegationConfig,
  normalizeSandboxConfig,
} from '../_lib/mappers.js';
import { emitMetric } from '../_lib/metrics.js';
import {
  generateServerOfficePin,
  updateCoupleAtomically,
} from '../_lib/coupleConcurrency.js';
import {
  isValidEncoderAssistantVault,
  isValidStaffCredentialVault,
} from '../../src/utils/credentialVaultUtils.js';
import { getUserVisibleMunicipalities } from '../../src/utils/staffScopeUtils.js';
import type { CoupleRecord, User } from '../../src/types';

function requireRoles(user: User, allowed: User['role'][]): string | null {
  if (!allowed.includes(user.role)) {
    return `Permission denied for role "${user.role}".`;
  }
  return null;
}

interface ActorWriteScope {
  isFullProvince: boolean;
  allowedMuniIds: Set<string>;
  allowedDistricts: Set<string>;
}

async function resolveActorWriteScope(
  admin: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  actor: User
): Promise<ActorWriteScope> {
  if (actor.role === 'super_admin') {
    return {
      isFullProvince: true,
      allowedMuniIds: new Set<string>(),
      allowedDistricts: new Set<string>(),
    };
  }

  const [muniRes, delRes] = await Promise.all([
    admin.from('municipalities').select('*'),
    admin
      .from('questionnaire_configs')
      .select('categories, updated_at')
      .eq('id', 'app_delegation_config')
      .maybeSingle(),
  ]);

  const municipalities = (muniRes.data || []).map(mapMunicipalityFromRow);
  const delegation = normalizeDelegationConfig(delRes.data?.categories, delRes.data?.updated_at);

  const isFullProvince =
    actor.role === 'province_manager' &&
    (!actor.municipalityId || actor.municipalityId === 'all');

  const allowedMuniIds = new Set<string>();
  const allowedDistricts = new Set<string>();

  if (isFullProvince) {
    for (const m of municipalities) {
      allowedMuniIds.add(m.id);
      if (m.district) allowedDistricts.add(m.district);
    }
    return { isFullProvince: true, allowedMuniIds, allowedDistricts };
  }

  for (const m of getUserVisibleMunicipalities(actor, municipalities)) {
    allowedMuniIds.add(m.id);
    if (m.district) allowedDistricts.add(m.district);
  }

  for (const ta of delegation.temporaryAssignments) {
    if (ta.userId !== actor.id) continue;
    if (ta.kind === 'encoder_temp_muni') {
      allowedMuniIds.add(ta.targetScope);
      const found = municipalities.find((m) => m.id === ta.targetScope);
      if (found?.district) allowedDistricts.add(found.district);
    } else if (ta.kind === 'temp_district_supervisor' || ta.kind === 'supervisor_temp_scope') {
      for (const m of municipalities) {
        if (m.district === ta.targetScope || m.id === ta.targetScope) {
          allowedMuniIds.add(m.id);
          if (m.district) allowedDistricts.add(m.district);
        }
      }
    }
  }

  return { isFullProvince: false, allowedMuniIds, allowedDistricts };
}

function isMunicipalityInScope(scope: ActorWriteScope, muniId?: string | null): boolean {
  if (scope.isFullProvince) return true;
  if (!muniId) return false;
  return scope.allowedMuniIds.has(String(muniId).trim());
}

function areUserScopesWithinActor(scope: ActorWriteScope, targetMuniField?: string | null): boolean {
  if (scope.isFullProvince) return true;
  const raw = String(targetMuniField || '').trim();
  if (!raw || raw === 'all') return false;
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return false;
  return parts.every(
    (part) => scope.allowedMuniIds.has(part) || scope.allowedDistricts.has(part)
  );
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  if (!verifySameOriginRequest(request)) {
    emitMetric('iupod.staff_mutate', 1, { action: 'csrf', outcome: 'blocked' });
    return Response.json(
      { error: 'Cross-origin mutation request blocked.', code: 'FORBIDDEN' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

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

    // Lazily resolved actor municipality/district write scope (zero extra DB cost for Super Admin)
    let cachedActorScope: ActorWriteScope | null = null;
    const getActorScope = async (): Promise<ActorWriteScope> => {
      if (!cachedActorScope) {
        cachedActorScope = await resolveActorWriteScope(admin, actor);
      }
      return cachedActorScope;
    };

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

      // Enforce municipality ownership & protect Super Admin-only fields for non-Super-Admin
      let effectiveApplicantGuide = m.applicantGuide;
      if (actor.role !== 'super_admin') {
        const scope = await getActorScope();
        if (!isMunicipalityInScope(scope, m?.id)) {
          return respond({ error: 'Permission denied: municipality is outside your assigned scope.' }, 403);
        }
        const { data: existingMuniRow } = await admin
          .from('municipalities')
          .select('id, print_template')
          .eq('id', String(m.id))
          .maybeSingle();
        if (!existingMuniRow) {
          return respond({ error: 'Only Super Admin can create new municipalities.' }, 403);
        }
        const existingGuide = (existingMuniRow.print_template as any)?._applicantGuide;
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

      // Load existing target row (if any) to prevent privilege escalation & cross-scope tampering
      const { data: existingTarget } = await admin
        .from('users')
        .select('id, role, municipality_id, password')
        .eq('id', u.id)
        .maybeSingle();

      if (actor.role !== 'super_admin') {
        const scope = await getActorScope();
        if (u.role === 'super_admin' || existingTarget?.role === 'super_admin') {
          return respond({ error: 'Only Super Admin may create or modify Super Admin accounts.' }, 403);
        }
        if (u.id === actor.id) {
          // Self-updates via upsertUser cannot escalate role or widen municipality scope
          if (u.role !== actor.role || u.municipalityId !== actor.municipalityId) {
            return respond({ error: 'You cannot change your own role or assigned scope.' }, 403);
          }
        } else if (actor.role === 'municipal_encoder') {
          if (u.role !== 'municipal_assistant' || (existingTarget && existingTarget.role !== 'municipal_assistant')) {
            return respond({ error: 'Municipal Encoders may only manage Assistant Encoder accounts.' }, 403);
          }
          if (
            !areUserScopesWithinActor(scope, u.municipalityId) ||
            (existingTarget && !areUserScopesWithinActor(scope, existingTarget.municipality_id))
          ) {
            return respond({ error: 'Permission denied: Assistant account is outside your assigned municipality.' }, 403);
          }
        } else if (actor.role === 'district_supervisor') {
          const allowedTargetRoles: User['role'][] = ['municipal_encoder', 'municipal_assistant'];
          if (
            !allowedTargetRoles.includes(u.role) ||
            (existingTarget && !allowedTargetRoles.includes(existingTarget.role as User['role']))
          ) {
            return respond({ error: 'District Supervisors may only manage Encoder and Assistant accounts in their district.' }, 403);
          }
          if (
            !areUserScopesWithinActor(scope, u.municipalityId) ||
            (existingTarget && !areUserScopesWithinActor(scope, existingTarget.municipality_id))
          ) {
            return respond({ error: 'Permission denied: staff account is outside your supervised district.' }, 403);
          }
        } else if (actor.role === 'province_manager') {
          if (
            !scope.isFullProvince &&
            (!areUserScopesWithinActor(scope, u.municipalityId) ||
              (existingTarget && !areUserScopesWithinActor(scope, existingTarget.municipality_id)))
          ) {
            return respond({ error: 'Permission denied: staff account is outside your assigned scope.' }, 403);
          }
        }
      }

      // Preserve existing passwordHash in DB if client sent an empty passwordHash on profile/status update
      const effectivePassword = u.passwordHash || existingTarget?.password || '';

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
      const hasEmail = typeof p.email === 'string' && p.email.trim().length > 0;
      const cleanEmail = hasEmail ? String(p.email).trim().toLowerCase() : undefined;
      const cleanContact = String(p.contactNumber || '').trim();
      const cleanBirthday = String(p.birthday || '').trim();
      const cleanSex = String(p.sex || '').trim();
      const cleanDesignation = String(p.designation || '').trim();
      const cleanOffice = String(p.officeEmployed || '').trim();
      const cleanEdu = String(p.educationalAttainment || '').trim();
      const cleanCourse = String(p.course || '').trim();
      const hasEmpId = p.employeeId !== undefined;
      const cleanEmpId = hasEmpId ? String(p.employeeId || '').trim() : undefined;
      const cleanAccred = String(p.accreditationNumber || '').trim();

      if (!cleanName || !cleanBirthday) {
        return respond({ error: 'Name and birthday are required.' }, 400);
      }

      const updateFields: Record<string, any> = {
        name: cleanName,
        contact_number: cleanContact || null,
        birthday: cleanBirthday || null,
        sex: cleanSex || null,
        designation: cleanDesignation || actor.designation,
        office_employed: cleanOffice || null,
        educational_attainment: cleanEdu || null,
        course: cleanCourse || null,
        accreditation_number: cleanAccred || null,
        updated_at: new Date().toISOString(),
      };
      if (cleanEmail) updateFields.email = cleanEmail;
      if (hasEmpId) updateFields.employee_id = cleanEmpId || null;

      const { data: updatedRow, error } = await admin
        .from('users')
        .update(updateFields)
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
        const scope = await getActorScope();
        const { data: targetRow } = await admin
          .from('users')
          .select('role, municipality_id')
          .eq('id', targetId)
          .maybeSingle();
        if (!targetRow || targetRow.role !== 'municipal_assistant') {
          return respond({ error: 'Municipal Encoders may only remove Assistant Encoder accounts.' }, 403);
        }
        if (!areUserScopesWithinActor(scope, targetRow.municipality_id)) {
          return respond({ error: 'Permission denied: Assistant account is outside your municipality.' }, 403);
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
      if (actor.role !== 'super_admin') {
        const scope = await getActorScope();
        if (!isMunicipalityInScope(scope, c?.municipalityId)) {
          return respond({ error: 'Permission denied: counselor municipality is outside your scope.' }, 403);
        }
        if (c?.id) {
          const { data: existingC } = await admin
            .from('counselors')
            .select('municipality_id')
            .eq('id', String(c.id))
            .maybeSingle();
          if (existingC && !isMunicipalityInScope(scope, existingC.municipality_id)) {
            return respond({ error: 'Permission denied: counselor belongs to another municipality.' }, 403);
          }
        }
      }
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
      const targetId = String(payload?.id || '');
      if (actor.role !== 'super_admin') {
        const scope = await getActorScope();
        const { data: existingC } = await admin
          .from('counselors')
          .select('municipality_id')
          .eq('id', targetId)
          .maybeSingle();
        if (!existingC || !isMunicipalityInScope(scope, existingC.municipality_id)) {
          return respond({ error: 'Permission denied: counselor is outside your municipality scope.' }, 403);
        }
      }
      const { error } = await admin.from('counselors').delete().eq('id', targetId);
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    // --- Couples ---
    if (action === 'upsertCouple') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder', 'municipal_assistant']);
      if (deny) return respond({ error: deny }, 403);
      const cp = payload as CoupleRecord;
      if (actor.role !== 'super_admin') {
        const scope = await getActorScope();
        if (!isMunicipalityInScope(scope, cp?.municipalityId)) {
          return respond({ error: 'Permission denied: couple municipality is outside your scope.' }, 403);
        }
        if (cp?.id) {
          const { data: existingCp } = await admin
            .from('couples')
            .select('municipality_id')
            .eq('id', String(cp.id))
            .maybeSingle();
          if (existingCp && !isMunicipalityInScope(scope, existingCp.municipality_id)) {
            return respond({ error: 'Permission denied: couple belongs to another municipality.' }, 403);
          }
        }
      }
      const { error } = await admin
        .from('couples')
        .upsert(buildCoupleRowPayload(cp), { onConflict: 'id' });
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'unlockPart2') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder', 'municipal_assistant']);
      if (deny) return respond({ error: deny }, 403);
      const coupleId = String(payload?.coupleId || '').trim();
      if (!coupleId) return respond({ error: 'Couple ID is required.' }, 400);

      const scope = actor.role !== 'super_admin' ? await getActorScope() : null;
      const atomicRes = await updateCoupleAtomically(admin, coupleId, (latestCouple) => {
        if (scope && !isMunicipalityInScope(scope, latestCouple.municipalityId)) {
          return {
            ok: false,
            status: 403,
            body: { error: 'Permission denied: couple belongs to another municipality.' },
          };
        }
        const nowIso = new Date().toISOString();
        const groomPin = latestCouple.intake.part2GroomSubmittedAt
          ? undefined
          : latestCouple.intake.part2GroomPin || generateServerOfficePin();
        const bridePin = latestCouple.intake.part2BrideSubmittedAt
          ? undefined
          : latestCouple.intake.part2BridePin || generateServerOfficePin(groomPin);

        return {
          ok: true,
          updatedCouple: {
            ...latestCouple,
            intake: {
              ...latestCouple.intake,
              part2Unlocked: true,
              part2UnlockedAt: latestCouple.intake.part2UnlockedAt || nowIso,
              part2UnlockedBy: actor.name || 'Municipal Staff',
              part2GroomPin: groomPin,
              part2BridePin: bridePin,
            },
            updatedAt: nowIso,
          },
        };
      });

      emitMetric('iupod.staff_mutate', 1, { action, outcome: atomicRes.ok ? 'success' : 'error' });
      if (!atomicRes.ok) return respond(atomicRes.body, atomicRes.status);
      return respond({ couple: atomicRes.couple }, 200);
    }

    if (action === 'regeneratePartnerPin') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder', 'municipal_assistant']);
      if (deny) return respond({ error: deny }, 403);
      const coupleId = String(payload?.coupleId || '').trim();
      const party =
        payload?.party === 'groom' ? 'groom' : payload?.party === 'bride' ? 'bride' : null;
      if (!coupleId || !party) {
        return respond({ error: 'Valid couple ID and partner side are required.' }, 400);
      }

      const scope = actor.role !== 'super_admin' ? await getActorScope() : null;
      const atomicRes = await updateCoupleAtomically(admin, coupleId, (latestCouple) => {
        if (scope && !isMunicipalityInScope(scope, latestCouple.municipalityId)) {
          return {
            ok: false,
            status: 403,
            body: { error: 'Permission denied: couple belongs to another municipality.' },
          };
        }
        const alreadySubmitted =
          party === 'groom'
            ? Boolean(latestCouple.intake.part2GroomSubmittedAt)
            : Boolean(latestCouple.intake.part2BrideSubmittedAt);
        if (alreadySubmitted) {
          return {
            ok: false,
            status: 409,
            body: {
              error: `The ${party === 'groom' ? 'Groom' : 'Bride'} has already sealed Part 2 — PIN is no longer needed.`,
            },
          };
        }

        const otherPin =
          party === 'groom'
            ? latestCouple.intake.part2BridePin
            : latestCouple.intake.part2GroomPin;
        const newPin = generateServerOfficePin(otherPin);
        const nowIso = new Date().toISOString();

        return {
          ok: true,
          updatedCouple: {
            ...latestCouple,
            intake: {
              ...latestCouple.intake,
              part2Unlocked: true,
              part2UnlockedAt: latestCouple.intake.part2UnlockedAt || nowIso,
              part2UnlockedBy: actor.name || 'Municipal Staff',
              part2GroomPin: party === 'groom' ? newPin : latestCouple.intake.part2GroomPin,
              part2BridePin: party === 'bride' ? newPin : latestCouple.intake.part2BridePin,
            },
            updatedAt: nowIso,
          },
        };
      });

      emitMetric('iupod.staff_mutate', 1, { action, outcome: atomicRes.ok ? 'success' : 'error' });
      if (!atomicRes.ok) return respond(atomicRes.body, atomicRes.status);
      return respond({ couple: atomicRes.couple }, 200);
    }

    if (action === 'submitPart2Staff') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder', 'municipal_assistant']);
      if (deny) return respond({ error: deny }, 403);
      const coupleId = String(payload?.coupleId || '').trim();
      const party =
        payload?.party === 'groom' ? 'groom' : payload?.party === 'bride' ? 'bride' : null;
      const { answers, via } = payload || {};
      if (!coupleId || !party) {
        return respond({ error: 'Invalid Part 2 submission payload.' }, 400);
      }

      const scope = actor.role !== 'super_admin' ? await getActorScope() : null;
      const atomicRes = await updateCoupleAtomically(admin, coupleId, (latestCouple) => {
        if (scope && !isMunicipalityInScope(scope, latestCouple.municipalityId)) {
          return {
            ok: false,
            status: 403,
            body: { error: 'Permission denied: couple belongs to another municipality.' },
          };
        }
        const nowIso = new Date().toISOString();
        return {
          ok: true,
          updatedCouple: {
            ...latestCouple,
            intake: {
              ...latestCouple.intake,
              part2GroomSubmittedAt:
                party === 'groom' ? nowIso : latestCouple.intake.part2GroomSubmittedAt,
              part2BrideSubmittedAt:
                party === 'bride' ? nowIso : latestCouple.intake.part2BrideSubmittedAt,
              part2GroomVia:
                party === 'groom' ? via || 'paper_staff' : latestCouple.intake.part2GroomVia,
              part2BrideVia:
                party === 'bride' ? via || 'paper_staff' : latestCouple.intake.part2BrideVia,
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
          },
        };
      });

      emitMetric('iupod.staff_mutate', 1, { action, outcome: atomicRes.ok ? 'success' : 'error' });
      if (!atomicRes.ok) return respond(atomicRes.body, atomicRes.status);
      return respond({ couple: atomicRes.couple }, 200);
    }

    if (action === 'deleteCouple') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder']);
      if (deny) return respond({ error: deny }, 403);
      const targetId = String(payload?.id || '');
      if (actor.role !== 'super_admin') {
        const scope = await getActorScope();
        const { data: existingCp } = await admin
          .from('couples')
          .select('municipality_id')
          .eq('id', targetId)
          .maybeSingle();
        if (!existingCp || !isMunicipalityInScope(scope, existingCp.municipality_id)) {
          return respond({ error: 'Permission denied: couple belongs to another municipality.' }, 403);
        }
      }
      const { error } = await admin.from('couples').delete().eq('id', targetId);
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    // --- Sessions ---
    if (action === 'upsertSession') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder', 'municipal_assistant']);
      if (deny) return respond({ error: deny }, 403);
      const s = payload;
      if (actor.role !== 'super_admin') {
        const scope = await getActorScope();
        if (!isMunicipalityInScope(scope, s?.municipalityId)) {
          return respond({ error: 'Permission denied: schedule municipality is outside your scope.' }, 403);
        }
        if (s?.id) {
          const { data: existingSess } = await admin
            .from('sessions')
            .select('municipality_id')
            .eq('id', String(s.id))
            .maybeSingle();
          if (existingSess && !isMunicipalityInScope(scope, existingSess.municipality_id)) {
            return respond({ error: 'Permission denied: schedule belongs to another municipality.' }, 403);
          }
        }
      }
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
                !id.startsWith('pmct:') &&
                !id.startsWith('xfer:') &&
                !id.startsWith('pend:')
            )
        )
      );
      const encodedPmcTime =
        typeof s.counselingStartTime === 'string' && s.counselingStartTime.trim()
          ? [`pmct:${s.counselingStartTime.trim()}`]
          : [];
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
            ...encodedPmcTime,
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
      const targetId = String(payload?.id || '');
      if (actor.role !== 'super_admin') {
        const scope = await getActorScope();
        const { data: existingSess } = await admin
          .from('sessions')
          .select('municipality_id')
          .eq('id', targetId)
          .maybeSingle();
        if (!existingSess || !isMunicipalityInScope(scope, existingSess.municipality_id)) {
          return respond({ error: 'Permission denied: schedule belongs to another municipality.' }, 403);
        }
      }
      const { error } = await admin.from('sessions').delete().eq('id', targetId);
      emitMetric('iupod.staff_mutate', 1, { action, outcome: error ? 'error' : 'success' });
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    // --- Forms & Operational Configs ---
    if (action === 'upsertFormTemplate') {
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder']);
      if (deny) return respond({ error: deny }, 403);
      const form = payload;
      if (actor.role !== 'super_admin') {
        const scope = await getActorScope();
        if (
          !form?.municipalityId ||
          form.municipalityId === 'all' ||
          form.id === 'form_global' ||
          !isMunicipalityInScope(scope, form.municipalityId)
        ) {
          return respond(
            { error: 'Only Super Admin can modify the provincial master questionnaire or other municipalities.' },
            403
          );
        }
      }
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
      const { data: existingRow } = await admin
        .from('questionnaire_configs')
        .select('categories')
        .eq('id', 'app_branding')
        .maybeSingle();
      const prevCategories =
        existingRow?.categories && typeof existingRow.categories === 'object'
          ? existingRow.categories
          : {};
      const nextIconUrl =
        payload && 'superAdminIconUrl' in payload
          ? payload.superAdminIconUrl || null
          : prevCategories.superAdminIconUrl ?? null;
      const nextPublicDashboard =
        payload && 'publicDashboard' in payload
          ? {
              enabled: Boolean(payload.publicDashboard?.enabled),
              showLoginButton: payload.publicDashboard?.showLoginButton !== false,
              updatedAt: new Date().toISOString(),
              updatedBy: actor.name || 'Super Admin',
            }
          : prevCategories.publicDashboard ?? { enabled: false, showLoginButton: true };

      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_branding',
          categories: {
            ...prevCategories,
            isAppBranding: true,
            superAdminIconUrl: nextIconUrl,
            publicDashboard: nextPublicDashboard,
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
      const config = payload || {};
      const updatedAt = config.updatedAt || new Date().toISOString();

      let nextCategories: Record<string, any>;
      if (actor.role === 'super_admin') {
        nextCategories = {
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
        };
      } else {
        // Municipal Encoders may ONLY submit/cancel a Go-Live request for their OWN municipality;
        // they cannot alter sandboxDistricts, liveMunicipalityIds, or other municipalities' requests.
        const scope = await getActorScope();
        const { data: existingSbRow } = await admin
          .from('questionnaire_configs')
          .select('categories, updated_at')
          .eq('id', 'app_sandbox_config')
          .maybeSingle();
        const existingSb = normalizeSandboxConfig(
          existingSbRow?.categories,
          existingSbRow?.updated_at
        );
        const mergedLiveRequests = { ...(existingSb.liveRequests || {}) };
        const incomingRequests =
          config.liveRequests && typeof config.liveRequests === 'object' ? config.liveRequests : {};
        for (const muniId of scope.allowedMuniIds) {
          if (incomingRequests[muniId]) {
            mergedLiveRequests[muniId] = incomingRequests[muniId];
          } else if (muniId in mergedLiveRequests && !(muniId in incomingRequests)) {
            delete mergedLiveRequests[muniId];
          }
        }
        nextCategories = {
          isSandboxConfig: true,
          sandboxDistricts: existingSb.sandboxDistricts,
          liveMunicipalityIds: existingSb.liveMunicipalityIds,
          municipalitySandboxSince: existingSb.municipalitySandboxSince,
          liveRequests: mergedLiveRequests,
          liveDecisions: existingSb.liveDecisions,
          recommendedSandboxDays: existingSb.recommendedSandboxDays,
          updatedAt,
          updatedBy: actor.name,
        };
      }

      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_sandbox_config',
          categories: nextCategories,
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
      const config = payload || {};
      const updatedAt = config.updatedAt || new Date().toISOString();

      let nextTempAssignments = config.temporaryAssignments || [];
      let nextCounselorLendings = config.counselorLendings || [];

      if (actor.role !== 'super_admin') {
        const scope = await getActorScope();
        const { data: existingDelRow } = await admin
          .from('questionnaire_configs')
          .select('categories, updated_at')
          .eq('id', 'app_delegation_config')
          .maybeSingle();
        const existingDel = normalizeDelegationConfig(
          existingDelRow?.categories,
          existingDelRow?.updated_at
        );

        if (actor.role === 'municipal_encoder') {
          // Municipal Encoders can NEVER create or alter temporaryAssignments (only counselor lendings in their scope)
          nextTempAssignments = existingDel.temporaryAssignments;
          const preservedOtherLendings = existingDel.counselorLendings.filter(
            (l) =>
              !isMunicipalityInScope(scope, l.fromMunicipalityId) &&
              !isMunicipalityInScope(scope, l.toMunicipalityId)
          );
          const incomingScopedLendings = (Array.isArray(config.counselorLendings)
            ? config.counselorLendings
            : []
          ).filter(
            (l: any) =>
              isMunicipalityInScope(scope, l?.fromMunicipalityId) ||
              isMunicipalityInScope(scope, l?.toMunicipalityId)
          );
          nextCounselorLendings = [...preservedOtherLendings, ...incomingScopedLendings];
        } else if (actor.role === 'district_supervisor') {
          // District Supervisors cannot grant temp_district_supervisor or touch assignments outside their districts
          const preservedOtherAssignments = existingDel.temporaryAssignments.filter(
            (ta) =>
              ta.kind === 'temp_district_supervisor' ||
              (!scope.allowedMuniIds.has(ta.targetScope) &&
                !scope.allowedDistricts.has(ta.targetScope))
          );
          const incomingScopedAssignments = (Array.isArray(config.temporaryAssignments)
            ? config.temporaryAssignments
            : []
          ).filter(
            (ta: any) =>
              ta?.kind !== 'temp_district_supervisor' &&
              (scope.allowedMuniIds.has(ta?.targetScope) ||
                scope.allowedDistricts.has(ta?.targetScope))
          );
          nextTempAssignments = [...preservedOtherAssignments, ...incomingScopedAssignments];
        }
      }

      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_delegation_config',
          categories: {
            isStaffDelegationConfig: true,
            temporaryAssignments: nextTempAssignments,
            counselorLendings: nextCounselorLendings,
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

    if (action === 'toggleCalendarNoteAttendance') {
      const deny = requireRoles(actor, [
        'super_admin',
        'province_manager',
        'district_supervisor',
        'municipal_encoder',
        'municipal_assistant',
      ]);
      if (deny) return respond({ error: deny }, 403);

      const noteId = typeof payload?.noteId === 'string' ? payload.noteId.trim() : '';
      const attending = Boolean(payload?.attending);
      if (!noteId) {
        return respond({ error: 'Missing calendar event ID.' }, 400);
      }

      const { data: existingRow } = await admin
        .from('questionnaire_configs')
        .select('categories, updated_at')
        .eq('id', 'app_calendar_notes')
        .maybeSingle();

      const existingNotes = Array.isArray(existingRow?.categories?.notes)
        ? existingRow.categories.notes
        : [];
      const targetNote = existingNotes.find((n: any) => n && n.id === noteId);
      if (!targetNote) {
        return respond({ error: 'Calendar event not found.' }, 404);
      }
      if (targetNote.kind === 'lgu_no_work') {
        return respond({ error: 'Attendance RSVP is only available for scheduled events and lectures.' }, 400);
      }

      const nowIso = new Date().toISOString();
      const muniName =
        typeof payload?.attendee?.municipalityName === 'string' &&
        payload.attendee.municipalityName.trim()
          ? payload.attendee.municipalityName.trim()
          : undefined;
      const distName =
        typeof payload?.attendee?.district === 'string' && payload.attendee.district.trim()
          ? payload.attendee.district.trim()
          : undefined;

      const nextNotes = existingNotes.map((n: any) => {
        if (!n || n.id !== noteId) return n;
        const prevList = Array.isArray(n.attendees) ? n.attendees : [];
        const filtered = prevList.filter((a: any) => a && a.userId !== actor.id);
        const nextAttendees = attending
          ? [
              ...filtered,
              {
                userId: actor.id,
                userName: actor.name,
                role: actor.role,
                municipalityName: muniName,
                district: distName,
                respondedAt: nowIso,
              },
            ]
          : filtered;
        return {
          ...n,
          attendees: nextAttendees.length > 0 ? nextAttendees : undefined,
        };
      });

      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_calendar_notes',
          categories: {
            isCalendarNotesConfig: true,
            notes: nextNotes,
            updatedAt: nowIso,
            updatedBy: actor.name,
          },
          updated_at: nowIso,
        },
        { onConflict: 'id' }
      );
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'upsertReportTemplate') {
      const deny = requireRoles(actor, ['super_admin']);
      if (deny) return respond({ error: deny }, 403);
      const template = payload;
      if (!template || typeof template !== 'object' || !Array.isArray(template.pages)) {
        return respond({ error: 'Invalid consolidated report template payload.' }, 400);
      }
      const updatedAt = template.updatedAt || new Date().toISOString();
      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_report_template_config',
          categories: {
            isReportTemplateConfig: true,
            reportTemplate: {
              ...template,
              updatedAt,
              updatedBy: actor.name,
            },
            updatedAt,
            updatedBy: actor.name,
          },
          updated_at: updatedAt,
        },
        { onConflict: 'id' }
      );
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'upsertCustomReportLibrary') {
      const deny = requireRoles(actor, ['super_admin']);
      if (deny) return respond({ error: deny }, 403);
      const lib = payload;
      if (!lib || typeof lib !== 'object' || !Array.isArray(lib.reports)) {
        return respond({ error: 'Invalid custom report library payload.' }, 400);
      }
      const updatedAt = lib.updatedAt || new Date().toISOString();
      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_custom_reports_library',
          categories: {
            isCustomReportsLibrary: true,
            customReportLibrary: {
              ...lib,
              updatedAt,
              updatedBy: actor.name,
            },
            updatedAt,
            updatedBy: actor.name,
          },
          updated_at: updatedAt,
        },
        { onConflict: 'id' }
      );
      return respond(error ? { error: error.message } : {}, error ? 500 : 200);
    }

    if (action === 'decideCrossLguResidency') {
      // Strictly Municipal Encoder (for their authorized home municipality) & Super Admin only
      const deny = requireRoles(actor, ['super_admin', 'municipal_encoder']);
      if (deny) return respond({ error: deny }, 403);

      const coupleId = String(payload?.coupleId || '').trim();
      const partnerRole = payload?.partnerRole === 'bride' ? 'bride' : payload?.partnerRole === 'groom' ? 'groom' : null;
      const homeMunicipalityId = String(payload?.homeMunicipalityId || '').trim();
      const status =
        payload?.status === 'approved' || payload?.status === 'declined' || payload?.status === 'pending'
          ? payload.status
          : null;
      const note = typeof payload?.note === 'string' ? payload.note.trim().slice(0, 400) : undefined;

      if (!coupleId || !partnerRole || !homeMunicipalityId || !status) {
        return respond({ error: 'Invalid Cross-LGU residency verification payload.' }, 400);
      }

      if (actor.role !== 'super_admin') {
        const scope = await getActorScope();
        if (!isMunicipalityInScope(scope, homeMunicipalityId)) {
          return respond(
            { error: 'Permission denied: you can only verify residents for your assigned municipality.' },
            403
          );
        }
      }

      const updatedAt = new Date().toISOString();
      const decisionId = `${coupleId}:${partnerRole}`;
      const { data: existingRow } = await admin
        .from('questionnaire_configs')
        .select('categories')
        .eq('id', 'app_cross_lgu_residency_decisions')
        .maybeSingle();

      const existingDecisions =
        existingRow?.categories?.decisions && typeof existingRow.categories.decisions === 'object'
          ? { ...existingRow.categories.decisions }
          : {};

      existingDecisions[decisionId] = {
        id: decisionId,
        coupleId,
        partnerRole,
        homeMunicipalityId,
        status,
        decidedBy: actor.name,
        decidedById: actor.id,
        decidedAt: updatedAt,
        ...(note ? { note } : {}),
      };

      const { error } = await admin.from('questionnaire_configs').upsert(
        {
          id: 'app_cross_lgu_residency_decisions',
          categories: {
            isCrossLguResidencyDecisions: true,
            decisions: existingDecisions,
            updatedAt,
            updatedBy: actor.name,
          },
          updated_at: updatedAt,
        },
        { onConflict: 'id' }
      );
      return respond(
        error ? { error: error.message } : { decision: existingDecisions[decisionId] },
        error ? 500 : 200
      );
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
