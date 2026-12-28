import { createClient } from '@supabase/supabase-js';
import { ApiNotConfiguredError, checkSupabaseHealthApi } from './apiClient';

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://rhlyuybyvskxrbaturgt.supabase.co';
export const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_5fQ2vGRdqXDU9SIDySvFnQ_fwbgyU-t';

export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      !SUPABASE_URL.includes('your-project')
  );
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export interface SupabaseHealthResult {
  connected: boolean;
  latencyMs: number;
  message: string;
  tableCounts?: Record<string, number>;
}

export async function checkSupabaseHealth(): Promise<SupabaseHealthResult> {
  try {
    return await checkSupabaseHealthApi();
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return {
        connected: false,
        latencyMs: 0,
        message: err?.message || 'Secured API health check failed.',
      };
    }
  }

  const start = performance.now();
  try {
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
      tables.map((t) => supabase.from(t).select('id', { count: 'exact', head: true }))
    );

    const latencyMs = Math.round(performance.now() - start);

    for (let i = 0; i < tables.length; i++) {
      const err = results[i].error;
      if (err) {
        return {
          connected: false,
          latencyMs,
          message: `Table "${tables[i]}" error: ${err.message}`,
        };
      }
      counts[tables[i]] = results[i].count ?? 0;
    }

    return {
      connected: true,
      latencyMs,
      message: `Connected to Supabase (${latencyMs} ms — legacy direct mode; add SUPABASE_SERVICE_ROLE_KEY to lock down)`,
      tableCounts: counts,
    };
  } catch (err: any) {
    return {
      connected: false,
      latencyMs: Math.round(performance.now() - start),
      message: err?.message || 'Unable to reach Supabase host.',
    };
  }
}
