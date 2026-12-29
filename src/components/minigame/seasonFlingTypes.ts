export type DailyShotPhase = 'practice_1' | 'practice_2' | 'final_official' | 'completed';

export type SabotageDebuffType =
  | 'foggy_screen'
  | 'heavy_puck'
  | 'reverse_wind'
  | 'shrunk_target';

export type UpgradeId =
  | 'extended_aim'
  | 'heavy_core'
  | 'magnet_rim'
  | 'sabotage_shield';

export type SeasonalMechanicKind =
  | 'speed_booster'
  | 'heart_bumper'
  | 'wind_gust'
  | 'sand_trap'
  | 'pinwheel_bumper'
  | 'rain_puddle'
  | 'hay_bumper'
  | 'gravity_duo'
  | 'warp_portal'
  | 'lantern_portal'
  | 'ice_patch';

export interface SeasonTheme {
  month: number; // 1..12
  seasonName: string;
  tagline: string;
  mechanicKind: SeasonalMechanicKind;
  mechanicLabel: string;
  bgGradient: [string, string];
  arenaSurface: string;
  arenaBorder: string;
  gridColor: string;
  accentPrimary: string;
  accentSecondary: string;
  badgeBg: string;
  badgeText: string;
  particleKind: 'firework' | 'heart' | 'petal' | 'sun' | 'confetti' | 'rain' | 'wind' | 'chaff' | 'star' | 'wisp' | 'lantern' | 'snow';
  particleColor: string;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface MapBumper {
  id: string;
  x: number;
  y: number;
  radius: number;
  restitution: number; // 1.15 standard, 1.55 heart/high-bounce
  style: 'standard' | 'heart' | 'pinwheel' | 'hay';
}

export interface MapSurfacePatch {
  id: string;
  x: number;
  y: number;
  rx: number;
  ry: number;
  kind: 'ice' | 'sand' | 'puddle';
  dragMultiplier: number; // <1 slippery ice, >1 heavy sand
}

export interface MapSpeedBooster {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number; // radians direction of boost
  boostStrength: number;
}

export interface MapWarpPortal {
  id: string;
  pairId: string;
  x: number;
  y: number;
  exitX: number;
  exitY: number;
  radius: number;
  color: string;
  style: 'portal' | 'lantern';
}

export interface MapGravityWell {
  id: string;
  x: number;
  y: number;
  radius: number;
  strength: number;
}

export interface MapSabotageOrb {
  id: string;
  x: number;
  y: number;
  elevationY: number; // 3D mid-air height (risky / high-arc placement)
  radius: number;
}

export interface MapMovingWall {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  travelRangeX: number;
  speed: number;
  phase: number;
}

export interface MapBouncePad {
  id: string;
  x: number;
  y: number;
  radius: number;
  upwardImpulse: number;
  forwardBoost: number;
}

export interface MapCoin {
  id: string;
  x: number;
  y: number;
  elevationY: number; // mid-air floating 3D ring height
  radius: number;
  value: number;
}

export interface DailyMapLayout {
  seedDateMmDdYyyy: string;
  month: number;
  width: number;
  height: number;
  launchPos: Point2D;
  targetPos: Point2D;
  targetRadius: number;
  windVector: Point2D; // 3D horizontal acceleration (x = crosswind, y = head/tailwind)
  bumpers: MapBumper[];
  movingWalls: MapMovingWall[];
  bouncePads: MapBouncePad[];
  patches: MapSurfacePatch[];
  boosters: MapSpeedBooster[];
  portals: MapWarpPortal[];
  gravityWells: MapGravityWell[];
  sabotageOrbs: MapSabotageOrb[];
  coins: MapCoin[]; // Floating 3D mid-air bonus rings
}

export interface PlayerUpgradesState {
  seasonKey: string;
  extendedAim: boolean;
  heavyCore: boolean;
  magnetRim: boolean;
  sabotageShieldCount: number;
  spentPoints: number;
}

export interface ActiveSabotageRecord {
  id: string;
  attackerUserId: string;
  attackerName: string;
  targetUserId: string;
  targetName: string;
  debuffType: SabotageDebuffType;
  targetDateMmDdYyyy: string;
  blockedByShield: boolean;
  createdAt: string;
}

export interface DailyScoreRecord {
  id: string;
  userId: string;
  playerName: string;
  groupTag: string;
  dateMmDdYyyy: string;
  seasonKey: string;
  distancePx: number;
  bullseyeScore: number;
  coinBonus: number;
  totalScore: number;
  sabotageOrbHit: boolean;
  debuffApplied?: SabotageDebuffType | null;
  createdAt: string;
}

export interface PlayerLeaderboardEntry {
  userId: string;
  playerName: string;
  groupTag: string;
  monthlyPoints: number;
  todayScore: number | null;
  daysPlayed: number;
  bestDistancePx: number | null;
  rank: number;
  hasSabotageTomorrow: boolean;
  hasShield?: boolean;
}

export interface GroupLeaderboardEntry {
  groupTag: string;
  totalPoints: number;
  playerCount: number;
  avgPoints: number;
  rank: number;
}

export interface HallOfFameEntry {
  id: string;
  seasonKey: string; // YYYY-MM
  seasonLabel: string; // e.g. "November 2026"
  seasonEndDateMmDdYyyy: string; // e.g. "11/30/2026"
  topPlayerUserId: string;
  topPlayerName: string;
  topPlayerGroup: string;
  topPlayerPoints: number;
  topGroupTag: string;
  topGroupPoints: number;
  archivedAt: string;
}

export interface ShotOutcome {
  isPractice: boolean;
  distancePx: number;
  bullseyeScore: number;
  coinsCollected: number;
  coinBonus: number;
  totalScore: number;
  sabotageOrbsHit: number;
  landedRing: 'BULLSEYE!' | 'INNER RING' | 'OUTER RING' | 'NEAR TARGET' | 'OFF TARGET';
}

export interface SeasonFlingSnapshot {
  source: 'supabase' | 'local_mock';
  seasonKey: string;
  todayMmDdYyyy: string;
  tomorrowMmDdYyyy: string;
  todayShotRecord: DailyScoreRecord | null;
  upgrades: PlayerUpgradesState;
  incomingSabotageToday: ActiveSabotageRecord | null;
  blockedSabotageToday: ActiveSabotageRecord | null;
  activeSabotagesForTomorrow: ActiveSabotageRecord[];
  leaderboard: PlayerLeaderboardEntry[];
  groupLeaderboard: GroupLeaderboardEntry[];
  hallOfFame: HallOfFameEntry[];
  spendablePoints: number;
  monthlyPoints: number;
}
