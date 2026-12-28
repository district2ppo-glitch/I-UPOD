import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedAdminClient: SupabaseClient | null = null;
let cachedKeySignature = '';

export function getSupabaseServerUrl(): string {
  return (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    'https://rhlyuybyvskxrbaturgt.supabase.co'
  ).trim();
}

export function getSupabaseServiceKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
}

export function isServerApiConfigured(): boolean {
  const url = getSupabaseServerUrl();
  const key = getSupabaseServiceKey();
  return Boolean(url && key && !url.includes('your-project'));
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isServerApiConfigured()) return null;
  const url = getSupabaseServerUrl();
  const key = getSupabaseServiceKey();
  const sig = `${url}|${key.slice(0, 12)}|${key.length}`;
  if (cachedAdminClient && cachedKeySignature === sig) {
    return cachedAdminClient;
  }
  cachedAdminClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  cachedKeySignature = sig;
  return cachedAdminClient;
}

export function apiNotConfiguredResponse(): Response {
  return Response.json(
    {
      error:
        'Server API is not configured yet. Add SUPABASE_SERVICE_ROLE_KEY to Vercel Environment Variables (and local .env).',
      code: 'API_NOT_CONFIGURED',
    },
    { status: 503 }
  );
}
