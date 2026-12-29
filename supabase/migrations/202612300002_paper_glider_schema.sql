-- ============================================================================
-- PAPER GLIDER 3D — DAILY 3D GLIDER MINI-GAME SCHEMA & RLS POLICIES
-- Safely replaces any earlier minigame prototype tables with the clean
-- Paper Glider 3D schema:
--   1. daily_scores
--   2. player_upgrades
--   3. plane_status_repairs
--   4. active_sabotages
--   5. monthly_hall_of_fame
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Drop any leftover tables from the previous slingshot prototype so column
-- names, constraints, and indexes match Paper Glider 3D 100%.
DROP TABLE IF EXISTS public.active_sabotages CASCADE;
DROP TABLE IF EXISTS public.plane_status_repairs CASCADE;
DROP TABLE IF EXISTS public.player_upgrades CASCADE;
DROP TABLE IF EXISTS public.daily_scores CASCADE;
DROP TABLE IF EXISTS public.monthly_hall_of_fame CASCADE;

-- 1. Daily Official Flight Scores (1 Final Official Throw per user per MM/DD/YYYY)
CREATE TABLE public.daily_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  group_tag TEXT NOT NULL DEFAULT 'PPO Iloilo',
  date_mmddyyyy TEXT NOT NULL, -- e.g. '12/30/2026'
  season_key TEXT NOT NULL,    -- e.g. '2026-12'
  distance_meters INTEGER NOT NULL DEFAULT 0 CHECK (distance_meters >= 0),
  stars_collected INTEGER NOT NULL DEFAULT 0 CHECK (stars_collected >= 0),
  distance_points INTEGER NOT NULL DEFAULT 0 CHECK (distance_points >= 0),
  star_points INTEGER NOT NULL DEFAULT 0 CHECK (star_points >= 0),
  total_score INTEGER NOT NULL DEFAULT 0 CHECK (total_score >= 0),
  ending_condition TEXT NOT NULL DEFAULT 'intact' CHECK (
    ending_condition IN ('intact', 'minor_crumple', 'waterlogged', 'torn_wing', 'shredded')
  ),
  damage_cause TEXT NOT NULL DEFAULT 'Clean Grass Landing',
  sabotage_orb_hit BOOLEAN NOT NULL DEFAULT FALSE,
  debuff_applied TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, date_mmddyyyy)
);

CREATE INDEX IF NOT EXISTS idx_pg_daily_scores_season ON public.daily_scores (season_key, total_score DESC);
CREATE INDEX IF NOT EXISTS idx_pg_daily_scores_user_season ON public.daily_scores (user_id, season_key);

-- 2. Seasonal Paper & Flight Upgrades (resets each monthly season at 10:00 PM cutoff)
CREATE TABLE IF NOT EXISTS public.player_upgrades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  season_key TEXT NOT NULL, -- e.g. '2026-12'
  material_tier SMALLINT NOT NULL DEFAULT 0 CHECK (material_tier BETWEEN 0 AND 3),
  wider_wingspan BOOLEAN NOT NULL DEFAULT FALSE,
  stronger_arm BOOLEAN NOT NULL DEFAULT FALSE,
  tail_fin BOOLEAN NOT NULL DEFAULT FALSE,
  thermal_detector BOOLEAN NOT NULL DEFAULT FALSE,
  protective_coating_count INTEGER NOT NULL DEFAULT 0 CHECK (protective_coating_count >= 0),
  spent_points INTEGER NOT NULL DEFAULT 0 CHECK (spent_points >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, season_key)
);

-- 3. Plane Damage Status & Repair Log (tracks custom fold vs base Free Fold fallback)
CREATE TABLE IF NOT EXISTS public.plane_status_repairs (
  user_id TEXT PRIMARY KEY,
  active_plane_mode TEXT NOT NULL DEFAULT 'free_fold' CHECK (active_plane_mode IN ('custom', 'free_fold')),
  condition TEXT NOT NULL DEFAULT 'intact' CHECK (
    condition IN ('intact', 'minor_crumple', 'waterlogged', 'torn_wing', 'shredded')
  ),
  last_damage_cause TEXT NOT NULL DEFAULT 'Fresh Free Fold Notebook Plane',
  total_repairs_paid INTEGER NOT NULL DEFAULT 0 CHECK (total_repairs_paid >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Active Top-5 Sabotages (hard-capped at 1 active sabotage per target per day!)
CREATE TABLE IF NOT EXISTS public.active_sabotages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attacker_user_id TEXT NOT NULL,
  attacker_name TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  target_name TEXT NOT NULL,
  debuff_type TEXT NOT NULL CHECK (
    debuff_type IN ('soggy_paper', 'crumpled_nose', 'gale_headwind', 'dense_fog')
  ),
  target_date_mmddyyyy TEXT NOT NULL, -- tomorrow's MM/DD/YYYY
  blocked_by_shield BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (target_user_id, target_date_mmddyyyy)
);

CREATE INDEX IF NOT EXISTS idx_pg_sabotages_target_date
  ON public.active_sabotages (target_user_id, target_date_mmddyyyy);

-- 5. Permanent Monthly Hall of Fame (archived at 10:00 PM Asia/Manila on last day of month)
CREATE TABLE IF NOT EXISTS public.monthly_hall_of_fame (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_key TEXT NOT NULL UNIQUE,        -- e.g. '2026-12'
  season_label TEXT NOT NULL,             -- e.g. 'December 2026'
  season_end_date_mmddyyyy TEXT NOT NULL, -- e.g. '12/31/2026'
  top_player_user_id TEXT NOT NULL,
  top_player_name TEXT NOT NULL,
  top_player_group TEXT NOT NULL,
  top_player_points INTEGER NOT NULL DEFAULT 0,
  top_player_best_meters INTEGER NOT NULL DEFAULT 0,
  top_group_tag TEXT NOT NULL,
  top_group_points INTEGER NOT NULL DEFAULT 0,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE public.daily_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_upgrades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plane_status_repairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.active_sabotages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_hall_of_fame ENABLE ROW LEVEL SECURITY;

-- Public/Authenticated read policies for leaderboard, repairs & Hall of Fame
DROP POLICY IF EXISTS "pg_daily_scores_read_auth" ON public.daily_scores;
CREATE POLICY "pg_daily_scores_read_auth"
  ON public.daily_scores FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "pg_daily_scores_insert_own" ON public.daily_scores;
CREATE POLICY "pg_daily_scores_insert_own"
  ON public.daily_scores FOR INSERT TO authenticated
  WITH CHECK (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "pg_upgrades_read_own" ON public.player_upgrades;
CREATE POLICY "pg_upgrades_read_own"
  ON public.player_upgrades FOR SELECT TO authenticated
  USING (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "pg_upgrades_upsert_own" ON public.player_upgrades;
CREATE POLICY "pg_upgrades_upsert_own"
  ON public.player_upgrades FOR ALL TO authenticated
  USING (auth.uid()::text = user_id)
  WITH CHECK (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "pg_plane_status_own" ON public.plane_status_repairs;
CREATE POLICY "pg_plane_status_own"
  ON public.plane_status_repairs FOR ALL TO authenticated
  USING (auth.uid()::text = user_id)
  WITH CHECK (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "pg_sabotages_read_auth" ON public.active_sabotages;
CREATE POLICY "pg_sabotages_read_auth"
  ON public.active_sabotages FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "pg_sabotages_insert_attacker" ON public.active_sabotages;
CREATE POLICY "pg_sabotages_insert_attacker"
  ON public.active_sabotages FOR INSERT TO authenticated
  WITH CHECK (auth.uid()::text = attacker_user_id);

DROP POLICY IF EXISTS "pg_hof_read_all" ON public.monthly_hall_of_fame;
CREATE POLICY "pg_hof_read_all"
  ON public.monthly_hall_of_fame FOR SELECT TO authenticated USING (true);

COMMIT;
