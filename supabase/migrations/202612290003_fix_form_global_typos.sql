-- ============================================================================
-- Migration 003: Fix Grammar & Spelling Typos in Live `form_global` Questions
-- Project: i-UPOD (Iloilo Unified PMOC Online Database)
--
-- Safe & Idempotent:
--   - Only updates human-readable question labels / statements / option typos
--     inside `public.questionnaire_configs` where `id = 'form_global'`.
--   - Preserves every question `id` and all existing couple answers untouched.
-- ============================================================================

BEGIN;

UPDATE public.questionnaire_configs
SET
  categories = (
    replace(
      replace(
        replace(
          replace(
            replace(
              replace(
                replace(
                  replace(
                    replace(
                      replace(
                        categories::text,
                        '"From who?"', '"From whom?"'
                      ),
                      '"Do you intent to use any of the family planning method?"',
                      '"Do you intend to use any family planning method?"'
                    ),
                    '"Im on my 1st trimester"',
                    '"I''m in my 1st trimester"'
                  ),
                  '"When we talk, I expect my partner to be sensitive / cautios to:"',
                  '"When we talk, I expect my partner to be sensitive / cautious to:"'
                ),
                '"we will live independently form our parents / relative"',
                '"we will live independently from our parents / relatives"'
              ),
              '"If i will have a child with special needs, I will"',
              '"If I have a child with special needs, I will"'
            ),
            '"Put up my adoption / send to DSWD or similar facility"',
            '"Put up for adoption / send to DSWD or similar facility"'
          ),
          '"An assurance that someone will takes care of us when we get old"',
          '"An assurance that someone will take care of us when we get old"'
        ),
        '"A bond who will strengthens our relationship as spouses"',
        '"A bond that will strengthen our relationship as spouses"'
      ),
      '"Are you currently using family planning method?"',
      '"Are you currently using a family planning method?"'
    )
  )::jsonb,
  updated_at = NOW()
WHERE id = 'form_global';

COMMIT;
