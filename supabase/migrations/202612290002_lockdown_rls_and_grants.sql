-- ============================================================================
-- Migration 002: Lock Down Public Data API Access (RA 10173 Data Privacy)
-- Project: i-UPOD (Iloilo Unified PMOC Online Database)
--
-- IMPORTANT — APPLY ORDER:
--   1. First add SUPABASE_SERVICE_ROLE_KEY as a Secret environment variable
--      in Vercel (Production, Preview, Development) and redeploy so all
--      /api/* routes are live and authenticated via service_role.
--   2. Run Migration 001 (counselor backfill + indexes).
--   3. Run THIS migration (002) in Supabase SQL Editor to block all direct
--      browser/anon reads & writes to your 6 tables.
--
-- After running this migration, direct anon/authenticated PostgREST access
-- is completely revoked; only the server-side Vercel Functions (service_role)
-- can read or modify database rows.
-- ============================================================================

BEGIN;

-- 1. Enable Row-Level Security on every exposed public table
ALTER TABLE public.municipalities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.counselors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.couples ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questionnaire_configs ENABLE ROW LEVEL SECURITY;

-- 2. Drop any existing permissive policies on these 6 tables (idempotent)
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'municipalities',
        'users',
        'counselors',
        'couples',
        'sessions',
        'questionnaire_configs'
      )
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON %I.%I;',
      pol.policyname,
      pol.schemaname,
      pol.tablename
    );
  END LOOP;
END $$;

-- 3. Revoke direct table privileges from public Data API roles (anon & authenticated).
--    The server-side Vercel API routes use `service_role`, which retains full access.
REVOKE ALL ON TABLE
  public.municipalities,
  public.users,
  public.counselors,
  public.couples,
  public.sessions,
  public.questionnaire_configs
FROM anon, authenticated;

COMMIT;

-- Verification query (all 6 tables should show rowsecurity = true and zero public policies):
-- SELECT tablename, rowsecurity
-- FROM pg_tables
-- WHERE schemaname = 'public'
--   AND tablename IN ('municipalities','users','counselors','couples','sessions','questionnaire_configs')
-- ORDER BY tablename;
