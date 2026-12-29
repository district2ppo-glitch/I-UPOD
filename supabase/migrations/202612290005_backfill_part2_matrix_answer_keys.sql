-- ============================================================================
-- Migration 005: Backfill Historical Couple Answers for Migration 003 Typo Fixes
-- Project: i-UPOD (Iloilo Unified PMOC Online Database)
--
-- Why:
--   Migration 003 fixed grammar/spelling typos in `public.questionnaire_configs`
--   (`form_global`). Because `likert_matrix` answers inside
--   `public.couples.questionnaire_responses` are keyed by exact statement text,
--   records submitted before Migration 003 retained the old typo keys (causing
--   those two Part 2 statements to look blank when matched against the updated
--   statement labels).
--
-- Safe & Idempotent:
--   - Only updates rows containing the legacy typo strings.
--   - Re-running has zero effect once keys/values are migrated.
-- ============================================================================

BEGIN;

UPDATE public.couples
SET
  questionnaire_responses = (
    replace(
      replace(
        replace(
          replace(
            replace(
              questionnaire_responses::text,
              '"An assurance that someone will takes care of us when we get old"',
              '"An assurance that someone will take care of us when we get old"'
            ),
            '"A bond who will strengthens our relationship as spouses"',
            '"A bond that will strengthen our relationship as spouses"'
          ),
          '"we will live independently form our parents / relative"',
          '"we will live independently from our parents / relatives"'
        ),
        '"Put up my adoption / send to DSWD or similar facility"',
        '"Put up for adoption / send to DSWD or similar facility"'
      ),
      '"Im on my 1st trimester"',
      '"I''m in my 1st trimester"'
    )
  )::jsonb,
  updated_at = NOW()
WHERE
  questionnaire_responses::text LIKE '%will takes care of us when we get old%'
  OR questionnaire_responses::text LIKE '%who will strengthens our relationship as spouses%'
  OR questionnaire_responses::text LIKE '%independently form our parents / relative%'
  OR questionnaire_responses::text LIKE '%Put up my adoption / send to DSWD%'
  OR questionnaire_responses::text LIKE '%Im on my 1st trimester%';

COMMIT;
