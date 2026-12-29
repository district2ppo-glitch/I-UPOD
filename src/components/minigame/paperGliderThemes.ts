import type {
  GliderSabotageDebuffType,
  GliderSeasonTheme,
  GliderUpgradeId,
  PaperMaterialTier,
  PlaneDamageCondition,
} from './paperGliderTypes';

export const GLIDER_SEASON_THEMES: Record<number, GliderSeasonTheme> = {
  1: {
    month: 1,
    seasonName: 'January · Night Festival Sky',
    tagline: 'Starry midnight valley, fireworks bursts & glowing festival lanterns',
    skyTop: '#070d24',
    skyHorizon: '#1d2b53',
    fogColor: '#131d3d',
    valleyGrass: '#17253d',
    valleyPath: '#334155',
    waterColor: '#0c4a6e',
    accentPrimary: '#fbbf24',
    accentSecondary: '#38bdf8',
    badgeBg: 'rgba(245, 158, 11, 0.2)',
    badgeText: '#fde68a',
    ambientKind: 'fireworks',
    particleColor: '#fde047',
    ambientHazardLabel: 'Festival Lanterns & Night Birds',
  },
  2: {
    month: 2,
    seasonName: 'February · Cherry Blossom Sunset',
    tagline: 'Warm rose twilight, drifting petals & floating heart balloons',
    skyTop: '#4c0519',
    skyHorizon: '#be123c',
    fogColor: '#7f1d3a',
    valleyGrass: '#3f1d2e',
    valleyPath: '#6b3b4b',
    waterColor: '#1e3a5f',
    accentPrimary: '#fb7185',
    accentSecondary: '#fda4af',
    badgeBg: 'rgba(244, 63, 94, 0.22)',
    badgeText: '#fecdd3',
    ambientKind: 'petals',
    particleColor: '#fbcfe8',
    ambientHazardLabel: 'Floating Heart Balloons',
  },
  3: {
    month: 3,
    seasonName: 'March · Emerald Breeze Valley',
    tagline: 'Crisp sunlit spring meadows & playful thermal gusts',
    skyTop: '#0284c7',
    skyHorizon: '#7dd3fc',
    fogColor: '#bae6fd',
    valleyGrass: '#15803d',
    valleyPath: '#a16207',
    waterColor: '#0ea5e9',
    accentPrimary: '#34d399',
    accentSecondary: '#fde047',
    badgeBg: 'rgba(16, 185, 129, 0.2)',
    badgeText: '#a7f3d0',
    ambientKind: 'petals',
    particleColor: '#bbf7d0',
    ambientHazardLabel: 'Spring Swallows & Gusts',
  },
  4: {
    month: 4,
    seasonName: 'April · Sunlit Coastal Gorge',
    tagline: 'Golden summer skies, strong thermals & shimmering creeks',
    skyTop: '#0369a1',
    skyHorizon: '#fcd34d',
    fogColor: '#fde68a',
    valleyGrass: '#4d7c0f',
    valleyPath: '#d97706',
    waterColor: '#0284c7',
    accentPrimary: '#f59e0b',
    accentSecondary: '#22d3ee',
    badgeBg: 'rgba(245, 158, 11, 0.22)',
    badgeText: '#fef08a',
    ambientKind: 'sun',
    particleColor: '#fef08a',
    ambientHazardLabel: 'Coastal Seagulls & Thermals',
  },
  5: {
    month: 5,
    seasonName: 'May · Flores Fiesta Valley',
    tagline: 'Festive banderitas, colorful balloons & warm afternoon thermals',
    skyTop: '#581c87',
    skyHorizon: '#f472b6',
    fogColor: '#c084fc',
    valleyGrass: '#166534',
    valleyPath: '#b45309',
    waterColor: '#0284c7',
    accentPrimary: '#f472b6',
    accentSecondary: '#facc15',
    badgeBg: 'rgba(236, 72, 153, 0.22)',
    badgeText: '#fbcfe8',
    ambientKind: 'confetti',
    particleColor: '#facc15',
    ambientHazardLabel: 'Fiesta Balloons & Confetti',
  },
  6: {
    month: 6,
    seasonName: 'June · First Monsoon Mist',
    tagline: 'Cool teal clouds, swollen rivers & rain-slick meadows',
    skyTop: '#0f172a',
    skyHorizon: '#155e75',
    fogColor: '#1e3a4c',
    valleyGrass: '#14532d',
    valleyPath: '#57534e',
    waterColor: '#0e7490',
    accentPrimary: '#22d3ee',
    accentSecondary: '#38bdf8',
    badgeBg: 'rgba(6, 182, 212, 0.22)',
    badgeText: '#cffafe',
    ambientKind: 'rain',
    particleColor: '#67e8f9',
    ambientHazardLabel: 'Rain Squalls & Swollen Rivers',
  },
  7: {
    month: 7,
    seasonName: 'July · Habagat Ridge',
    tagline: 'Dramatic storm clouds, fierce crosswinds & sweeping tailwinds',
    skyTop: '#0c2340',
    skyHorizon: '#1e3a8a',
    fogColor: '#1e293b',
    valleyGrass: '#1e3a2f',
    valleyPath: '#475569',
    waterColor: '#0369a1',
    accentPrimary: '#38bdf8',
    accentSecondary: '#818cf8',
    badgeBg: 'rgba(14, 165, 233, 0.22)',
    badgeText: '#bae6fd',
    ambientKind: 'rain',
    particleColor: '#7dd3fc',
    ambientHazardLabel: 'Turbulent Crosswinds',
  },
  8: {
    month: 8,
    seasonName: 'August · Golden Harvest Plains',
    tagline: 'Amber rice fields, gentle valley breezes & sunset thermals',
    skyTop: '#78350f',
    skyHorizon: '#fbbf24',
    fogColor: '#d97706',
    valleyGrass: '#854d0e',
    valleyPath: '#a16207',
    waterColor: '#0284c7',
    accentPrimary: '#facc15',
    accentSecondary: '#fb923c',
    badgeBg: 'rgba(234, 179, 8, 0.22)',
    badgeText: '#fef08a',
    ambientKind: 'leaves',
    particleColor: '#fde047',
    ambientHazardLabel: 'Field Birds & Barbed Fences',
  },
  9: {
    month: 9,
    seasonName: 'September · Indigo Equinox',
    tagline: 'Twilight indigo sky, calm high-altitude glide layers & golden stars',
    skyTop: '#1e1b4b',
    skyHorizon: '#4338ca',
    fogColor: '#312e81',
    valleyGrass: '#1e3a2f',
    valleyPath: '#475569',
    waterColor: '#1d4ed8',
    accentPrimary: '#818cf8',
    accentSecondary: '#c084fc',
    badgeBg: 'rgba(99, 102, 241, 0.22)',
    badgeText: '#c7d2fe',
    ambientKind: 'lanterns',
    particleColor: '#a5b4fc',
    ambientHazardLabel: 'Dusk Flocks & High Gusts',
  },
  10: {
    month: 10,
    seasonName: 'October · Misty Autumn Twilight',
    tagline: 'Spooky violet dusk, crows, bats, pumpkin patches & haunted fences',
    skyTop: '#1f0937',
    skyHorizon: '#c2410c',
    fogColor: '#3b154a',
    valleyGrass: '#2e1d26',
    valleyPath: '#5c2d16',
    waterColor: '#1e1b4b',
    accentPrimary: '#fb923c',
    accentSecondary: '#c084fc',
    badgeBg: 'rgba(249, 115, 22, 0.22)',
    badgeText: '#fed7aa',
    ambientKind: 'bats',
    particleColor: '#fb923c',
    ambientHazardLabel: 'Crows, Bats & Thorn Trees',
  },
  11: {
    month: 11,
    seasonName: 'November · Lantern Glow Gorge',
    tagline: 'Crisp copper twilight, floating paper lanterns & steady tailwinds',
    skyTop: '#1c1917',
    skyHorizon: '#9a3412',
    fogColor: '#442619',
    valleyGrass: '#3f2e1e',
    valleyPath: '#78350f',
    waterColor: '#1e3a5f',
    accentPrimary: '#fbbf24',
    accentSecondary: '#f97316',
    badgeBg: 'rgba(245, 158, 11, 0.2)',
    badgeText: '#fde68a',
    ambientKind: 'lanterns',
    particleColor: '#fde68a',
    ambientHazardLabel: 'Sky Lanterns & Autumn Gusts',
  },
  12: {
    month: 12,
    seasonName: 'December · Snowy Pine Valley',
    tagline: 'Crisp frosted valley, icy ponds, snow-capped pines & falling snow',
    skyTop: '#0c2340',
    skyHorizon: '#38bdf8',
    fogColor: '#1e3a5f',
    valleyGrass: '#cbd5e1',
    valleyPath: '#94a3b8',
    waterColor: '#0284c7',
    accentPrimary: '#7dd3fc',
    accentSecondary: '#f8fafc',
    badgeBg: 'rgba(56, 189, 248, 0.22)',
    badgeText: '#e0f2fe',
    ambientKind: 'snow',
    particleColor: '#f8fafc',
    ambientHazardLabel: 'Icy Ponds & Pine Branches',
  },
};

export function getGliderSeasonTheme(month: number): GliderSeasonTheme {
  const m = Math.min(12, Math.max(1, Math.round(month)));
  return GLIDER_SEASON_THEMES[m] || GLIDER_SEASON_THEMES[12];
}

// ============================================================================
// PAPER MATERIALS, DAMAGE TIERS & REPAIR COSTS
// ============================================================================

export interface PaperMaterialMeta {
  tier: PaperMaterialTier;
  name: string;
  cost: number; // cost to upgrade TO this tier
  liftBonus: number; // multiplier over 1.0
  repairDiscount: number; // 0 .. 0.5
  bodyColor: string;
  accentStripe: string;
  roughness: number;
  metalness: number;
  description: string;
}

export const PAPER_MATERIALS: Record<PaperMaterialTier, PaperMaterialMeta> = {
  0: {
    tier: 0,
    name: 'Free Fold (Notebook Paper)',
    cost: 0,
    liftBonus: 1.0,
    repairDiscount: 1.0, // Always 0 pts to re-fold!
    bodyColor: '#f8fafc',
    accentStripe: '#38bdf8',
    roughness: 0.88,
    metalness: 0.02,
    description: 'Universal free base plane. Basic glide, standard durability, always 0 pts to re-fold.',
  },
  1: {
    tier: 1,
    name: 'Glossy Magazine Sheet',
    cost: 180,
    liftBonus: 1.1,
    repairDiscount: 0.2,
    bodyColor: '#fef08a',
    accentStripe: '#f97316',
    roughness: 0.32,
    metalness: 0.14,
    description: '+10% lift glide ratio, slick water-resistant coat, and 20% lower repair costs.',
  },
  2: {
    tier: 2,
    name: 'Origami Cardstock',
    cost: 320,
    liftBonus: 1.18,
    repairDiscount: 0.35,
    bodyColor: '#38bdf8',
    accentStripe: '#facc15',
    roughness: 0.45,
    metalness: 0.2,
    description: '+18% lift stability, shrugs off light crumples, and cuts repair costs by 35%.',
  },
  3: {
    tier: 3,
    name: 'Carbon-Fiber Foil',
    cost: 520,
    liftBonus: 1.28,
    repairDiscount: 0.5,
    bodyColor: '#1e293b',
    accentStripe: '#22d3ee',
    roughness: 0.2,
    metalness: 0.78,
    description: 'Elite +28% glide lift, metallic sheen, downgrades harsh tears & cuts repairs by 50%.',
  },
};

export interface DamageTierMeta {
  condition: PlaneDamageCondition;
  label: string;
  repairActionLabel: string;
  baseRepairCost: number;
  flightPenalty: string;
  badgeColor: string;
  blocksCustomLaunch: boolean;
}

export const DAMAGE_TIERS: Record<PlaneDamageCondition, DamageTierMeta> = {
  intact: {
    condition: 'intact',
    label: 'Intact (Clean Grass Landing)',
    repairActionLabel: 'Ready to Fly',
    baseRepairCost: 0,
    flightPenalty: 'Zero damage — ready for tomorrow’s throw!',
    badgeColor: '#10b981',
    blocksCustomLaunch: false,
  },
  minor_crumple: {
    condition: 'minor_crumple',
    label: 'Minor Crumple',
    repairActionLabel: 'Re-fold Nose',
    baseRepairCost: 15,
    flightPenalty: 'Flying un-repaired causes slight nose wobble in flight.',
    badgeColor: '#facc15',
    blocksCustomLaunch: false,
  },
  waterlogged: {
    condition: 'waterlogged',
    label: 'Waterlogged / Soaked',
    repairActionLabel: 'Dry & Press Paper',
    baseRepairCost: 35,
    flightPenalty: 'Flying soggy makes the plane heavy and sink rapidly.',
    badgeColor: '#38bdf8',
    blocksCustomLaunch: false,
  },
  torn_wing: {
    condition: 'torn_wing',
    label: 'Torn Wing',
    repairActionLabel: 'Tape & Patch Wing',
    baseRepairCost: 60,
    flightPenalty: 'Flying with a torn wing pulls the plane hard to one side.',
    badgeColor: '#f97316',
    blocksCustomLaunch: false,
  },
  shredded: {
    condition: 'shredded',
    label: 'Shredded / Cut to Pieces',
    repairActionLabel: 'Full Custom Rebuild',
    baseRepairCost: 100,
    flightPenalty: 'Cannot launch custom plane until rebuilt (or switch to Base Free Fold for 0 pts).',
    badgeColor: '#ef4444',
    blocksCustomLaunch: true,
  },
};

export function computeRepairCost(
  condition: PlaneDamageCondition,
  materialTier: PaperMaterialTier,
  activePlaneMode: 'custom' | 'free_fold'
): number {
  if (condition === 'intact' || activePlaneMode === 'free_fold' || materialTier === 0) {
    return 0;
  }
  const base = DAMAGE_TIERS[condition].baseRepairCost;
  const discount = PAPER_MATERIALS[materialTier].repairDiscount;
  return Math.max(5, Math.round(base * (1 - discount)));
}

// ============================================================================
// FLIGHT UPGRADES & TOP 5 SABOTAGE DEBUFFS
// ============================================================================

export interface GliderUpgradeCatalogItem {
  id: GliderUpgradeId;
  name: string;
  cost: number;
  kind: 'tiered' | 'seasonal' | 'consumable';
  description: string;
  badge: string;
}

export const GLIDER_UPGRADE_CATALOG: GliderUpgradeCatalogItem[] = [
  {
    id: 'paper_material',
    name: 'Paper Material Upgrade',
    cost: 180,
    kind: 'tiered',
    description: 'Upgrade Notebook → Glossy Magazine → Origami Cardstock → Carbon-Fiber Foil for superior glide & lower repair costs.',
    badge: 'Tiered Fold',
  },
  {
    id: 'wider_wingspan',
    name: 'Wider Wingspan',
    cost: 220,
    kind: 'seasonal',
    description: 'Visibly widens your 3D glider wings to boost aerodynamic lift and dramatically slow descent.',
    badge: 'Season Upgrade',
  },
  {
    id: 'stronger_arm',
    name: 'Stronger Throw Arm',
    cost: 240,
    kind: 'seasonal',
    description: 'Increases initial launch velocity off the cliff (+18%) for massive long-range distance runs.',
    badge: 'Season Upgrade',
  },
  {
    id: 'tail_fin',
    name: 'Aerodynamic Balance (Tail Fin)',
    cost: 200,
    kind: 'seasonal',
    description: 'Adds a dorsal 3D tail stabilizer that resists steep-pitch stalls and cuts crosswind drift by 55%.',
    badge: 'Season Upgrade',
  },
  {
    id: 'thermal_detector',
    name: 'Thermal Detector',
    cost: 180,
    kind: 'seasonal',
    description: 'Illuminates distant rising warm-air Thermal Updraft Rings with towering glowing sky beacons.',
    badge: 'Season Upgrade',
  },
  {
    id: 'protective_coating',
    name: 'Protective Coating (Shield)',
    cost: 150,
    kind: 'consumable',
    description: 'Blocks the next incoming Top 5 sabotage debuff AND shields your plane from waterlogging once!',
    badge: '1-Use Shield',
  },
];

export interface GliderSabotageDebuffMeta {
  id: GliderSabotageDebuffType;
  name: string;
  shortDesc: string;
  color: string;
}

export const GLIDER_SABOTAGE_DEBUFFS: GliderSabotageDebuffMeta[] = [
  {
    id: 'soggy_paper',
    name: 'Soggy Wet Paper',
    shortDesc: 'Dampens tomorrow’s glider so it feels heavier and loses altitude faster.',
    color: '#38bdf8',
  },
  {
    id: 'crumpled_nose',
    name: 'Crumpled Nose',
    shortDesc: 'Introduces unpredictable mid-air nose wobble and drift during flight.',
    color: '#f59e0b',
  },
  {
    id: 'gale_headwind',
    name: 'Gale Headwind',
    shortDesc: 'Blasts a strong opposing headwind down the valley, trimming glide range.',
    color: '#fb7185',
  },
  {
    id: 'dense_fog',
    name: 'Dense Fog',
    shortDesc: 'Blankets the valley in thick 3D fog, hiding distant hazards and rivers.',
    color: '#94a3b8',
  },
];

export function getGliderDebuffMeta(type: GliderSabotageDebuffType): GliderSabotageDebuffMeta {
  return GLIDER_SABOTAGE_DEBUFFS.find((d) => d.id === type) || GLIDER_SABOTAGE_DEBUFFS[0];
}

// ============================================================================
// ASIA/MANILA (UTC+8) MM/DD/YYYY DATES & STRICT 10:00 PM CUTOFF CLOCK
// ============================================================================

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

export interface ManilaDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateMmDdYyyy: string;
  tomorrowMmDdYyyy: string;
  seasonKey: string;
  seasonLabel: string;
  daysInMonth: number;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatMmDdYyyy(month: number, day: number, year: number): string {
  return `${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}/${year}`;
}

export function getManilaDateParts(now: Date = new Date()): ManilaDateParts {
  const shifted = new Date(now.getTime() + MANILA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const tomorrowShifted = new Date(Date.UTC(year, month - 1, day + 1));
  const tomorrowMmDdYyyy = formatMmDdYyyy(
    tomorrowShifted.getUTCMonth() + 1,
    tomorrowShifted.getUTCDate(),
    tomorrowShifted.getUTCFullYear()
  );

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateMmDdYyyy: formatMmDdYyyy(month, day, year),
    tomorrowMmDdYyyy,
    seasonKey: `${year}-${String(month).padStart(2, '0')}`,
    seasonLabel: `${MONTH_NAMES[month - 1]} ${year}`,
    daysInMonth,
  };
}

export interface MonthlyCutoffState {
  seasonKey: string;
  seasonLabel: string;
  cutoffDateMmDdYyyy: string;
  cutoffTimestampMs: number;
  isScoringLocked: boolean;
  msRemaining: number;
  formattedCountdown: string;
}

export function getMonthlyCutoffState(now: Date = new Date()): MonthlyCutoffState {
  const parts = getManilaDateParts(now);
  const cutoffUtcMs =
    Date.UTC(parts.year, parts.month - 1, parts.daysInMonth, 22, 0, 0) - MANILA_OFFSET_MS;
  const diff = cutoffUtcMs - now.getTime();
  const isScoringLocked = diff <= 0;
  const clamped = Math.max(0, diff);

  const totalSec = Math.floor(clamped / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  const formattedCountdown = isScoringLocked
    ? 'LOCKED · 10:00 PM Cutoff Reached'
    : `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;

  return {
    seasonKey: parts.seasonKey,
    seasonLabel: parts.seasonLabel,
    cutoffDateMmDdYyyy: formatMmDdYyyy(parts.month, parts.daysInMonth, parts.year),
    cutoffTimestampMs: cutoffUtcMs,
    isScoringLocked,
    msRemaining: clamped,
    formattedCountdown,
  };
}
