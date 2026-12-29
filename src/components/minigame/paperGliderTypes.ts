export type DailyThrowPhase = 'practice_1' | 'practice_2' | 'final_official' | 'completed';

export type PaperMaterialTier = 0 | 1 | 2 | 3; // 0 = Free Fold, 1 = Glossy Magazine, 2 = Origami Cardstock, 3 = Carbon-Fiber Foil

export type PlaneDamageCondition =
  | 'intact'
  | 'minor_crumple'
  | 'waterlogged'
  | 'torn_wing'
  | 'shredded';

export type GliderSabotageDebuffType =
  | 'soggy_paper'
  | 'crumpled_nose'
  | 'gale_headwind'
  | 'dense_fog';

export type GliderUpgradeId =
  | 'paper_material'
  | 'wider_wingspan'
  | 'stronger_arm'
  | 'tail_fin'
  | 'thermal_detector'
  | 'protective_coating';

export interface GliderSeasonTheme {
  month: number; // 1..12
  seasonName: string;
  tagline: string;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  valleyGrass: string;
  valleyPath: string;
  waterColor: string;
  accentPrimary: string;
  accentSecondary: string;
  badgeBg: string;
  badgeText: string;
  ambientKind: 'snow' | 'fireworks' | 'petals' | 'sun' | 'confetti' | 'rain' | 'leaves' | 'bats' | 'lanterns';
  particleColor: string;
  ambientHazardLabel: string;
}

export interface ValleyWaterZone {
  id: string;
  kind: 'river' | 'pond' | 'puddle';
  x: number; // lateral meters (-90..+90)
  z: number; // downrange meters (40..1250)
  width: number;
  length: number;
}

export interface ValleySharpHazard {
  id: string;
  kind: 'barbed_fence' | 'weathervane' | 'thorny_tree' | 'jagged_rock';
  x: number;
  z: number;
  width: number;
  height: number;
  causes: 'shredded' | 'torn_wing' | 'minor_crumple';
}

export interface ValleyMovingHazard {
  id: string;
  kind: 'bird_flock' | 'balloon' | 'turbulence';
  baseX: number;
  y: number; // altitude meters
  z: number;
  radius: number;
  travelRangeX: number;
  speed: number;
  phase: number;
}

export interface ValleyThermalUpdraft {
  id: string;
  x: number;
  z: number;
  radius: number;
  height: number;
  liftStrength: number; // m/s^2 upward boost
}

export interface ValleyOrigamiStar {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  value: number;
}

export interface ValleySabotageOrb {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  riskTag: string;
}

export interface DailyValleyCourse {
  seedDateMmDdYyyy: string;
  month: number;
  valleyHalfWidth: number; // 110m wide corridor each side
  maxCourseMeters: number; // 1400m
  cliffHeight: number; // 36m launch cliff altitude
  windLayers: {
    lowX: number; // crosswind m/s^2
    lowZ: number; // + = tailwind, - = headwind
    highX: number;
    highZ: number;
  };
  waterZones: ValleyWaterZone[];
  sharpHazards: ValleySharpHazard[];
  movingHazards: ValleyMovingHazard[];
  thermals: ValleyThermalUpdraft[];
  stars: ValleyOrigamiStar[];
  sabotageOrbs: ValleySabotageOrb[];
}

export interface GliderUpgradesState {
  seasonKey: string;
  materialTier: PaperMaterialTier;
  widerWingspan: boolean;
  strongerArm: boolean;
  tailFin: boolean;
  thermalDetector: boolean;
  protectiveCoatingCount: number;
  spentPoints: number;
}

export interface PlaneStatusState {
  activePlaneMode: 'custom' | 'free_fold';
  condition: PlaneDamageCondition;
  lastDamageCause: string;
  updatedAt: string;
}

export interface GliderSabotageRecord {
  id: string;
  attackerUserId: string;
  attackerName: string;
  targetUserId: string;
  targetName: string;
  debuffType: GliderSabotageDebuffType;
  targetDateMmDdYyyy: string;
  blockedByShield: boolean;
  createdAt: string;
}

export interface GliderDailyScoreRecord {
  id: string;
  userId: string;
  playerName: string;
  groupTag: string;
  dateMmDdYyyy: string;
  seasonKey: string;
  distanceMeters: number;
  starsCollected: number;
  distancePoints: number;
  starPoints: number;
  totalScore: number;
  endingCondition: PlaneDamageCondition;
  damageCause: string;
  sabotageOrbHit: boolean;
  debuffApplied?: GliderSabotageDebuffType | null;
  createdAt: string;
}

export interface GliderLeaderboardEntry {
  userId: string;
  playerName: string;
  groupTag: string;
  monthlyPoints: number;
  bestDistanceMeters: number;
  todayDistanceMeters: number | null;
  todayScore: number | null;
  daysPlayed: number;
  rank: number;
  hasSabotageTomorrow: boolean;
  hasShield?: boolean;
}

export interface GliderGroupLeaderboardEntry {
  groupTag: string;
  totalPoints: number;
  avgPoints: number;
  bestDistanceMeters: number;
  playerCount: number;
  rank: number;
}

export interface GliderHallOfFameEntry {
  id: string;
  seasonKey: string;
  seasonLabel: string;
  seasonEndDateMmDdYyyy: string;
  topPlayerUserId: string;
  topPlayerName: string;
  topPlayerGroup: string;
  topPlayerPoints: number;
  topPlayerBestMeters: number;
  topGroupTag: string;
  topGroupPoints: number;
  archivedAt: string;
}

export interface FlightOutcome {
  isPractice: boolean;
  distanceMeters: number;
  maxAltitudeMeters: number;
  starsCollected: number;
  distancePoints: number;
  starPoints: number;
  totalScore: number;
  sabotageOrbsHit: number;
  endingCondition: PlaneDamageCondition;
  damageCause: string;
  coatingSavedWaterlog: boolean;
  stalled: boolean;
}

export interface PaperGliderSnapshot {
  source: 'supabase' | 'local_mock';
  seasonKey: string;
  todayMmDdYyyy: string;
  tomorrowMmDdYyyy: string;
  todayScoreRecord: GliderDailyScoreRecord | null;
  upgrades: GliderUpgradesState;
  planeStatus: PlaneStatusState;
  incomingSabotageToday: GliderSabotageRecord | null;
  blockedSabotageToday: GliderSabotageRecord | null;
  activeSabotagesForTomorrow: GliderSabotageRecord[];
  leaderboard: GliderLeaderboardEntry[];
  groupLeaderboard: GliderGroupLeaderboardEntry[];
  hallOfFame: GliderHallOfFameEntry[];
  spendablePoints: number;
  monthlyPoints: number;
}
