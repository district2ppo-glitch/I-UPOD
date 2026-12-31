import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { TemporaryStaffAssignment, User, UserRole } from '../../src/types';
import { isUserAuthorizedForSessionScope } from '../../src/utils/staffScopeUtils.js';
import { getSupabaseServiceKey } from './supabaseAdmin.js';

export const SESSION_COOKIE_NAME = 'iupod_session';
export const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60; // 12 hours absolute lifetime
export const SESSION_IDLE_TIMEOUT_MS = 25 * 60 * 1000; // 25 minutes rolling inactivity logout

export interface SessionPayload {
  uid: string;
  role: UserRole;
  muniId: string;
  isActing?: boolean;
  actingLabel?: string;
  baseRole?: UserRole;
  iat: number; // ms epoch
  lastActive: number; // ms epoch
  exp: number; // ms epoch
}

function getSigningSecret(): Buffer {
  const explicit = (process.env.SESSION_SECRET || '').trim();
  if (explicit.length >= 16) {
    return createHash('sha256').update(explicit).digest();
  }
  const serviceKey = getSupabaseServiceKey();
  if (!serviceKey) {
    throw new Error('Missing SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY for session signing.');
  }
  return createHmac('sha256', serviceKey).update('iupod-session-signing-key-v1').digest();
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str: string): Buffer {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(normalized, 'base64');
}

export function signSessionToken(payload: SessionPayload): string {
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = createHmac('sha256', getSigningSecret()).update(encoded).digest();
  return `${encoded}.${base64UrlEncode(sig)}`;
}

export function createNewSessionPayload(
  user: Pick<User, 'id' | 'role' | 'municipalityId' | 'isActingSession' | 'actingRoleLabel' | 'baseRole'>
): SessionPayload {
  const now = Date.now();
  return {
    uid: user.id,
    role: user.role,
    muniId: user.municipalityId,
    ...(user.isActingSession ? { isActing: true } : {}),
    ...(user.actingRoleLabel ? { actingLabel: user.actingRoleLabel } : {}),
    ...(user.baseRole && user.baseRole !== user.role ? { baseRole: user.baseRole } : {}),
    iat: now,
    lastActive: now,
    exp: now + SESSION_MAX_AGE_SECONDS * 1000,
  };
}

/**
 * Applies the single clicked scope + effective role stored in the signed session cookie
 * onto the live DB user row after re-verifying the user is still active and still
 * authorized for that scope (permanent or active temporary assignment).
 */
export function applySessionScopeToUser(
  dbUser: User,
  payload: SessionPayload,
  tempAssignments: TemporaryStaffAssignment[] = []
): User | null {
  if (!isUserAuthorizedForSessionScope(dbUser, payload.muniId, tempAssignments)) {
    return null;
  }
  return {
    ...dbUser,
    role: payload.role,
    municipalityId: payload.muniId,
    isActingSession: Boolean(payload.isActing),
    actingRoleLabel: payload.actingLabel,
    baseRole: payload.baseRole || dbUser.role,
  };
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function verifySessionFromRequest(request: Request): {
  valid: boolean;
  payload?: SessionPayload;
  expiredReason?: 'missing' | 'invalid' | 'expired' | 'idle';
} {
  const cookies = parseCookies(request.headers.get('cookie'));
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    return { valid: false, expiredReason: 'missing' };
  }

  const dotIdx = rawToken.indexOf('.');
  if (dotIdx <= 0) {
    return { valid: false, expiredReason: 'invalid' };
  }

  const encoded = rawToken.slice(0, dotIdx);
  const sigStr = rawToken.slice(dotIdx + 1);

  try {
    const expectedSig = createHmac('sha256', getSigningSecret()).update(encoded).digest();
    const actualSig = base64UrlDecode(sigStr);
    if (expectedSig.length !== actualSig.length || !timingSafeEqual(expectedSig, actualSig)) {
      return { valid: false, expiredReason: 'invalid' };
    }

    const parsed = JSON.parse(base64UrlDecode(encoded).toString('utf8')) as SessionPayload;
    if (
      !parsed ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.lastActive !== 'number'
    ) {
      return { valid: false, expiredReason: 'invalid' };
    }

    const now = Date.now();
    if (now >= parsed.exp) {
      return { valid: false, expiredReason: 'expired' };
    }
    if (now - parsed.lastActive >= SESSION_IDLE_TIMEOUT_MS) {
      return { valid: false, expiredReason: 'idle' };
    }

    return { valid: true, payload: parsed };
  } catch {
    return { valid: false, expiredReason: 'invalid' };
  }
}

function isSecureRequest(request: Request): boolean {
  if (process.env.VERCEL === '1' || process.env.NODE_ENV === 'production') {
    return true;
  }
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildSessionCookieHeader(request: Request, payload: SessionPayload): string {
  const token = signSessionToken(payload);
  const remainingSec = Math.max(1, Math.floor((payload.exp - Date.now()) / 1000));
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${remainingSec}`,
  ];
  if (isSecureRequest(request)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearSessionCookieHeader(request: Request): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isSecureRequest(request)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function refreshSessionCookieHeader(request: Request, payload: SessionPayload): string {
  const refreshed: SessionPayload = {
    ...payload,
    lastActive: Date.now(),
  };
  return buildSessionCookieHeader(request, refreshed);
}

/**
 * Constant-time verification matching src/utils/pmocUtils.ts hashPassword format:
 * `sha256$<24-hex-salt>$<64-hex-sha256>`
 */
export function verifyPasswordServer(attempt: string, storedHash: string): boolean {
  if (!storedHash || !attempt) return false;
  const trimmed = attempt.trim();
  if (storedHash.startsWith('sha256$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const salt = parts[1];
    const expectedHex = parts[2];
    const computedHex = createHash('sha256').update(`${salt}:${trimmed}`).digest('hex');
    const a = Buffer.from(computedHex, 'utf8');
    const b = Buffer.from(expectedHex, 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  }
  const a = Buffer.from(trimmed, 'utf8');
  const b = Buffer.from(storedHash, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hashPasswordServer(password: string): string {
  const salt = randomBytes(12).toString('hex');
  const hashHex = createHash('sha256').update(`${salt}:${password.trim()}`).digest('hex');
  return `sha256$${salt}$${hashHex}`;
}

/**
 * Defense-in-depth CSRF check for state-changing POST endpoints.
 * Ensures any browser-supplied `Origin` (or `Referer`) header matches the target host.
 */
export function verifySameOriginRequest(request: Request): boolean {
  const forwardedHost = (request.headers.get('x-forwarded-host') || '').split(',')[0].trim().toLowerCase();
  const hostHeader = (request.headers.get('host') || '').trim().toLowerCase();
  let expectedHost = forwardedHost || hostHeader;
  if (!expectedHost) {
    try {
      expectedHost = new URL(request.url).host.toLowerCase();
    } catch {
      return true;
    }
  }

  const origin = (request.headers.get('origin') || '').trim();
  if (origin && origin !== 'null') {
    try {
      return new URL(origin).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  const referer = (request.headers.get('referer') || '').trim();
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  // Allow non-browser / same-origin requests omitting both headers (cookie SameSite=Lax still protects)
  return true;
}
