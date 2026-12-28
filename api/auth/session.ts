import { getSupabaseAdmin, apiNotConfiguredResponse } from '../_lib/supabaseAdmin.js';
import {
  buildClearSessionCookieHeader,
  refreshSessionCookieHeader,
  SESSION_IDLE_TIMEOUT_MS,
  verifySessionFromRequest,
} from '../_lib/session.js';
import { mapUserFromRow, sanitizeUserForClient } from '../_lib/mappers.js';
import { emitMetric } from '../_lib/metrics.js';

export async function GET(request: Request): Promise<Response> {
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  const verification = verifySessionFromRequest(request);
  if (!verification.valid || !verification.payload) {
    const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
    if (verification.expiredReason && verification.expiredReason !== 'missing') {
      headers['Set-Cookie'] = buildClearSessionCookieHeader(request);
    }
    return Response.json(
      {
        authenticated: false,
        reason: verification.expiredReason || 'missing',
        idleTimeoutMs: SESSION_IDLE_TIMEOUT_MS,
      },
      { headers }
    );
  }

  try {
    const { data: userRow, error } = await admin
      .from('users')
      .select('*')
      .eq('id', verification.payload.uid)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!userRow) {
      return Response.json(
        { authenticated: false, reason: 'not_found' },
        {
          headers: {
            'Set-Cookie': buildClearSessionCookieHeader(request),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    const user = mapUserFromRow(userRow);
    if (user.status !== 'Active') {
      return Response.json(
        { authenticated: false, reason: 'suspended' },
        {
          headers: {
            'Set-Cookie': buildClearSessionCookieHeader(request),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    emitMetric('iupod.auth.session_check', 1, { outcome: 'valid' });
    return Response.json(
      {
        authenticated: true,
        user: sanitizeUserForClient(user),
        expiresAt: verification.payload.exp,
        idleTimeoutMs: SESSION_IDLE_TIMEOUT_MS,
      },
      {
        headers: {
          'Set-Cookie': refreshSessionCookieHeader(request, verification.payload),
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err: any) {
    console.error('[api/auth/session GET] error:', err);
    return Response.json(
      { authenticated: false, error: err?.message || 'Failed to verify session.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  emitMetric('iupod.auth.logout', 1, { outcome: 'success' });
  return Response.json(
    { success: true },
    {
      headers: {
        'Set-Cookie': buildClearSessionCookieHeader(request),
        'Cache-Control': 'no-store',
      },
    }
  );
}
