-- ============================================================================
-- Season Fling Daily Mini-Game Schema + Row Level Security (RLS)
-- Tables: daily_scores, player_upgrades, active_sabotages, monthly_hall_of_fame
-- Compatible with i-UPOD secured service_role API AND standard Supabase Auth.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.daily_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  player_name text NOT NULL,
  group_tag text NOT NULL DEFAULT 'Province of Iloilo',
  play_date text NOT NULL,            -- MM/DD/YYYY (Asia/Manila)
  season_key text NOT NULL,           -- YYYY-MM (Asia/Manila)
  distance_px integer NOT NULL DEFAULT 999,
  bullseye_score integer NOT NULL DEFAULT 0,
  coin_bonus integer NOT NULL DEFAULT 0,
  total_score integer NOT NULL DEFAULT 0,
  sabotage_orb_hit boolean NOT NULL DEFAULT false,
  debuff_applied text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_scores_one_official_shot_per_day UNIQUE (user_id, play_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_scores_season ON public.daily_scores (season_key, total_score DESC);
CREATE INDEX IF NOT EXISTS idx_daily_scores_user_season ON public.daily_scores (user_id, season_key);
CREATE INDEX IF NOT EXISTS idx_daily_scores_play_date ON public.daily_scores (play_date);

CREATE TABLE IF NOT EXISTS public.player_upgrades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  season_key text NOT NULL,           -- YYYY-MM (seasonal upgrades reset on new month)
  extended_aim boolean NOT NULL DEFAULT false,
  heavy_core boolean NOT NULL DEFAULT false,
  magnet_rim boolean NOT NULL DEFAULT false,
  sabotage_shield_count integer NOT NULL DEFAULT 0 CHECK (sabotage_shield_count >= 0),
  spent_points integer NOT NULL DEFAULT 0 CHECK (spent_points >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT player_upgrades_user_season_unique UNIQUE (user_id, season_key)
);

CREATE INDEX IF NOT EXISTS idx_player_upgrades_season ON public.player_upgrades (season_key);

CREATE TABLE IF NOT EXISTS public.active_sabotages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attacker_user_id text NOT NULL,
  attacker_name text NOT NULL,
  target_user_id text NOT NULL,
  target_name text NOT NULL,
  debuff_type text NOT NULL CHECK (debuff_type IN ('foggy_screen', 'heavy_puck', 'reverse_wind', 'shrunk_target')),
  target_date text NOT NULL,          -- MM/DD/YYYY (applies to tomorrow's run)
  blocked_by_shield boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Strictly cap incoming sabotages at 1 per Top 5 target per day!
  CONSTRAINT active_sabotages_one_per_target_day UNIQUE (target_user_id, target_date)
);

CREATE INDEX IF NOT EXISTS idx_active_sabotages_target_date ON public.active_sabotages (target_date, target_user_id);

CREATE TABLE IF NOT EXISTS public.monthly_hall_of_fame (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_key text NOT NULL UNIQUE,          -- YYYY-MM
  season_label text NOT NULL,               -- e.g. "December 2026"
  season_end_date text NOT NULL,            -- MM/DD/YYYY (e.g. "12/31/2026")
  top_player_user_id text NOT NULL,
  top_player_name text NOT NULL,
  top_player_group text NOT NULL,
  top_player_points integer NOT NULL DEFAULT 0,
  top_group_tag text NOT NULL,
  top_group_points integer NOT NULL DEFAULT 0,
  archived_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- Row Level Security (RLS) Lockdown
-- All public anon access is denied. Server API (/api/minigame/season-fling)
-- uses service_role verified against iupod_session; authenticated policies are
-- also defined cleanly for standard Supabase Auth deployments.
-- ============================================================================

ALTER TABLE public.daily_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_upgrades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.active_sabotages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_hall_of_fame ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.daily_scores FROM anon;
REVOKE ALL ON TABLE public.player_upgrades FROM anon;
REVOKE ALL ON TABLE public.active_sabotages FROM anon;
REVOKE ALL ON TABLE public.monthly_hall_of_fame FROM anon;

DROP POLICY IF EXISTS "daily_scores_read_authenticated" ON public.daily_scores;
CREATE POLICY "daily_scores_read_authenticated"
  ON public.daily_scores FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "daily_scores_insert_own" ON public.daily_scores;
CREATE POLICY "daily_scores_insert_own"
  ON public.daily_scores FOR INSERT TO authenticated
  WITH CHECK (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "player_upgrades_read_own" ON public.player_upgrades;
CREATE POLICY "player_upgrades_read_own"
  ON public.player_upgrades FOR SELECT TO authenticated
  USING (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "player_upgrades_write_own" ON public.player_upgrades;
CREATE POLICY "player_upgrades_write_own"
  ON public.player_upgrades FOR ALL TO authenticated
  USING (auth.uid()::text = user_id)
  WITH CHECK (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "active_sabotages_read_authenticated" ON public.active_sabotages;
CREATE POLICY "active_sabotages_read_authenticated"
  ON public.active_sabotages FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "active_sabotages_insert_own_attack" ON public.active_sabotages;
CREATE POLICY "active_sabotages_insert_own_attack"
  ON public.active_sabotages FOR INSERT TO authenticated
  WITH CHECK (auth.uid()::text = attacker_user_id AND attacker_user_id <> target_user_id);

DROP POLICY IF EXISTS "monthly_hall_of_fame_read_authenticated" ON public.monthly_hall_of_fame;
CREATE POLICY "monthly_hall_of_fame_read_authenticated"
  ON public.monthly_hall_of_fame FOR SELECT TO authenticated USING (true);
