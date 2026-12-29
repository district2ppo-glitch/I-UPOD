-- ============================================================================
-- Migration 004: Add `birthday` column to `counselors` & backfill any fallback
-- Project: i-UPOD (Iloilo Unified PMOC Online Database)
-- Safe to run multiple times (idempotent).
--
-- Note: `public.users` already has `birthday`, `sex`, `office_employed`,
-- `educational_attainment`, `course`, `employee_id`, `accreditation_number`,
-- and `contact_number`. This migration adds `birthday` to `public.counselors`.
-- ============================================================================

BEGIN;

ALTER TABLE public.counselors
  ADD COLUMN IF NOT EXISTS birthday TEXT;

-- Backfill any birthday saved in `bio` as `bday::YYYY-MM-DD` prior to running this migration
UPDATE public.counselors
SET
  birthday = COALESCE(
    NULLIF(BTRIM(birthday), ''),
    NULLIF(BTRIM(substring(bio FROM 7 FOR 10)), '')
  ),
  bio = NULL
WHERE bio LIKE 'bday::%';

COMMIT;
