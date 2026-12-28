-- ============================================================================
-- Migration 001: Counselor Accreditation Column Backfill & Performance Indexes
-- Project: i-UPOD (Iloilo Unified PMOC Online Database)
-- Safe to run multiple times (idempotent).
-- ============================================================================

BEGIN;

-- 1. Ensure accreditation_date and accreditation_expiry columns exist on counselors
ALTER TABLE public.counselors
  ADD COLUMN IF NOT EXISTS accreditation_date TEXT,
  ADD COLUMN IF NOT EXISTS accreditation_expiry TEXT;

-- 2. Backfill accreditation_date and accreditation_expiry from legacy `accred::<granted>|<expiry>`
--    values that were previously stored inside counselors.email, and clean up the email column.
UPDATE public.counselors
SET
  accreditation_date = COALESCE(
    NULLIF(BTRIM(accreditation_date), ''),
    NULLIF(BTRIM(split_part(substring(email FROM 9), '|', 1)), '')
  ),
  accreditation_expiry = COALESCE(
    NULLIF(BTRIM(accreditation_expiry), ''),
    NULLIF(BTRIM(split_part(substring(email FROM 9), '|', 2)), '')
  ),
  email = ''
WHERE email LIKE 'accred::%';

-- 3. Add indexes for hot query paths (District 2 pilot & full Iloilo Province scaling)
CREATE INDEX IF NOT EXISTS idx_couples_registration_no
  ON public.couples (registration_no);

CREATE INDEX IF NOT EXISTS idx_couples_municipality_created_at
  ON public.couples (municipality_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_couples_has_certificate
  ON public.couples (municipality_id)
  WHERE certificate IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_sessions_municipality_date
  ON public.sessions (municipality_id, date DESC);

CREATE INDEX IF NOT EXISTS idx_counselors_municipality_id
  ON public.counselors (municipality_id);

CREATE INDEX IF NOT EXISTS idx_users_role_status
  ON public.users (role, status);

CREATE INDEX IF NOT EXISTS idx_users_municipality_id
  ON public.users (municipality_id);

COMMIT;

-- Quick verification check:
-- SELECT id, name, email, accreditation_date, accreditation_expiry FROM public.counselors;
