import type {
  SabotageDebuffType,
  SeasonTheme,
  UpgradeId,
} from './seasonFlingTypes';

export const SEASON_THEMES: Record<number, SeasonTheme> = {
  1: {
    month: 1,
    seasonName: 'January · Golden Fireworks',
    tagline: 'Midnight gold sparks & turbo speed boosters',
    mechanicKind: 'speed_booster',
    mechanicLabel: 'Speed Boosters',
    bgGradient: ['#0b132b', '#1c2541'],
    arenaSurface: '#111a33',
    arenaBorder: '#f59e0b',
    gridColor: 'rgba(251, 191, 36, 0.08)',
    accentPrimary: '#fbbf24',
    accentSecondary: '#38bdf8',
    badgeBg: 'rgba(245, 158, 11, 0.18)',
    badgeText: '#fde68a',
    particleKind: 'firework',
    particleColor: '#fbbf24',
  },
  2: {
    month: 2,
    seasonName: 'February · Heartstring Bounce',
    tagline: 'Vibrant rose tones & high-bounce heart bumpers',
    mechanicKind: 'heart_bumper',
    mechanicLabel: 'High-Bounce Heart Bumpers',
    bgGradient: ['#4c0519', '#881337'],
    arenaSurface: '#3b071e',
    arenaBorder: '#fb7185',
    gridColor: 'rgba(251, 113, 133, 0.1)',
    accentPrimary: '#fb7185',
    accentSecondary: '#fda4af',
    badgeBg: 'rgba(244, 63, 94, 0.22)',
    badgeText: '#fecdd3',
    particleKind: 'heart',
    particleColor: '#fb7185',
  },
  3: {
    month: 3,
    seasonName: 'March · Spring Zephyr',
    tagline: 'Crisp emerald gusts & playful wind currents',
    mechanicKind: 'wind_gust',
    mechanicLabel: 'Swirling Spring Breezes',
    bgGradient: ['#064e3b', '#065f46'],
    arenaSurface: '#053b2d',
    arenaBorder: '#34d399',
    gridColor: 'rgba(52, 211, 153, 0.09)',
    accentPrimary: '#34d399',
    accentSecondary: '#a7f3d0',
    badgeBg: 'rgba(16, 185, 129, 0.2)',
    badgeText: '#a7f3d0',
    particleKind: 'petal',
    particleColor: '#6ee7b7',
  },
  4: {
    month: 4,
    seasonName: 'April · Sunlit Dunes',
    tagline: 'Coastal sunshine & high-drag sand traps',
    mechanicKind: 'sand_trap',
    mechanicLabel: 'High-Drag Sand Traps',
    bgGradient: ['#78350f', '#0e7490'],
    arenaSurface: '#292524',
    arenaBorder: '#f59e0b',
    gridColor: 'rgba(251, 191, 36, 0.09)',
    accentPrimary: '#fbbf24',
    accentSecondary: '#22d3ee',
    badgeBg: 'rgba(245, 158, 11, 0.2)',
    badgeText: '#fef08a',
    particleKind: 'sun',
    particleColor: '#fde047',
  },
  5: {
    month: 5,
    seasonName: 'May · Flores Fiesta',
    tagline: 'Festive banderitas & lively pinwheel bumpers',
    mechanicKind: 'pinwheel_bumper',
    mechanicLabel: 'Fiesta Pinwheel Bumpers',
    bgGradient: ['#4a044e', '#9a3412'],
    arenaSurface: '#2e1036',
    arenaBorder: '#f472b6',
    gridColor: 'rgba(244, 114, 182, 0.1)',
    accentPrimary: '#f472b6',
    accentSecondary: '#facc15',
    badgeBg: 'rgba(236, 72, 153, 0.22)',
    badgeText: '#fbcfe8',
    particleKind: 'confetti',
    particleColor: '#facc15',
  },
  6: {
    month: 6,
    seasonName: 'June · First Rain',
    tagline: 'Cool teal skies & slick rain puddles',
    mechanicKind: 'rain_puddle',
    mechanicLabel: 'Slick Rain Puddles',
    bgGradient: ['#0f172a', '#155e75'],
    arenaSurface: '#0f2937',
    arenaBorder: '#22d3ee',
    gridColor: 'rgba(34, 211, 238, 0.09)',
    accentPrimary: '#22d3ee',
    accentSecondary: '#38bdf8',
    badgeBg: 'rgba(6, 182, 212, 0.2)',
    badgeText: '#cffafe',
    particleKind: 'rain',
    particleColor: '#67e8f9',
  },
  7: {
    month: 7,
    seasonName: 'July · Habagat Surge',
    tagline: 'Deep storm blues, crosswinds & surge pads',
    mechanicKind: 'speed_booster',
    mechanicLabel: 'Monsoon Boosters & Crosswinds',
    bgGradient: ['#0c4a6e', '#1e1b4b'],
    arenaSurface: '#0b223d',
    arenaBorder: '#38bdf8',
    gridColor: 'rgba(56, 189, 248, 0.09)',
    accentPrimary: '#38bdf8',
    accentSecondary: '#818cf8',
    badgeBg: 'rgba(14, 165, 233, 0.2)',
    badgeText: '#bae6fd',
    particleKind: 'wind',
    particleColor: '#7dd3fc',
  },
  8: {
    month: 8,
    seasonName: 'August · Golden Harvest',
    tagline: 'Warm marigold fields & bouncy hay-bale bumpers',
    mechanicKind: 'hay_bumper',
    mechanicLabel: 'Hay-Bale Bumpers',
    bgGradient: ['#713f12', '#365314'],
    arenaSurface: '#272315',
    arenaBorder: '#eab308',
    gridColor: 'rgba(234, 179, 8, 0.09)',
    accentPrimary: '#facc15',
    accentSecondary: '#84cc16',
    badgeBg: 'rgba(234, 179, 8, 0.2)',
    badgeText: '#fef08a',
    particleKind: 'chaff',
    particleColor: '#fde047',
  },
  9: {
    month: 9,
    seasonName: 'September · Starlight Orbit',
    tagline: 'Twilight indigo skies & twin gravity wells',
    mechanicKind: 'gravity_duo',
    mechanicLabel: 'Twin Gravity Wells',
    bgGradient: ['#1e1b4b', '#312e81'],
    arenaSurface: '#17153b',
    arenaBorder: '#818cf8',
    gridColor: 'rgba(129, 140, 248, 0.1)',
    accentPrimary: '#a5b4fc',
    accentSecondary: '#c084fc',
    badgeBg: 'rgba(99, 102, 241, 0.22)',
    badgeText: '#e0e7ff',
    particleKind: 'star',
    particleColor: '#c7d2fe',
  },
  10: {
    month: 10,
    seasonName: 'October · Midnight Portals',
    tagline: 'Spooky purples/oranges & linked warp portals',
    mechanicKind: 'warp_portal',
    mechanicLabel: 'Linked Warp Portals',
    bgGradient: ['#2e1065', '#7c2d12'],
    arenaSurface: '#1f0c3d',
    arenaBorder: '#fb923c',
    gridColor: 'rgba(251, 146, 60, 0.09)',
    accentPrimary: '#fb923c',
    accentSecondary: '#c084fc',
    badgeBg: 'rgba(249, 115, 22, 0.22)',
    badgeText: '#fed7aa',
    particleKind: 'wisp',
    particleColor: '#fdba74',
  },
  11: {
    month: 11,
    seasonName: 'November · Lantern Drift',
    tagline: 'Warm crimson lanterns & glowing warp gates',
    mechanicKind: 'lantern_portal',
    mechanicLabel: 'Lantern Warp Gates',
    bgGradient: ['#450a0a', '#78350f'],
    arenaSurface: '#2b0f12',
    arenaBorder: '#f59e0b',
    gridColor: 'rgba(245, 158, 11, 0.09)',
    accentPrimary: '#fbbf24',
    accentSecondary: '#f87171',
    badgeBg: 'rgba(239, 68, 68, 0.2)',
    badgeText: '#fecaca',
    particleKind: 'lantern',
    particleColor: '#fbbf24',
  },
  12: {
    month: 12,
    seasonName: 'December · Frost & Ice',
    tagline: 'Icy blues, drifting snow & low-friction ice patches',
    mechanicKind: 'ice_patch',
    mechanicLabel: 'Low-Friction Ice Patches',
    bgGradient: ['#0c4a6e', '#1e3a5f'],
    arenaSurface: '#0b2a42',
    arenaBorder: '#7dd3fc',
    gridColor: 'rgba(186, 230, 253, 0.1)',
    accentPrimary: '#7dd3fc',
    accentSecondary: '#e0f2fe',
    badgeBg: 'rgba(56, 189, 248, 0.22)',
    badgeText: '#e0f2fe',
    particleKind: 'snow',
    particleColor: '#f0f9ff',
  },
};

export function getSeasonTheme(month: number): SeasonTheme {
  const m = Math.min(12, Math.max(1, Math.round(month)));
  return SEASON_THEMES[m] || SEASON_THEMES[12];
}

export interface UpgradeCatalogItem {
  id: UpgradeId;
  name: string;
  cost: number;
  kind: 'seasonal' | 'consumable';
  description: string;
  badge: string;
}

export const UPGRADE_CATALOG: UpgradeCatalogItem[] = [
  {
    id: 'extended_aim',
    name: 'Extended 3D Trajectory Line',
    cost: 180,
    kind: 'seasonal',
    description: 'Doubles the 3D mid-air parabolic trajectory arc and previews ground bounces & ricochets all season.',
    badge: 'Season Perk',
  },
  {
    id: 'heavy_core',
    name: 'Aerodynamic Core',
    cost: 240,
    kind: 'seasonal',
    description: 'Streamlined core slices cleanly through 3D wind currents, cutting crosswind & headwind drift by 75%.',
    badge: 'Season Perk',
  },
  {
    id: 'magnet_rim',
    name: 'Target Magnet',
    cost: 300,
    kind: 'seasonal',
    description: 'Gently draws your landing projectile toward the center of the distant bullseye target platform.',
    badge: 'Season Perk',
  },
  {
    id: 'sabotage_shield',
    name: 'Sabotage Shield',
    cost: 150,
    kind: 'consumable',
    description: 'Auto-blocks the next incoming Top 5 sabotage debuff aimed at you for tomorrow’s run.',
    badge: '1-Use Shield',
  },
];

export interface SabotageDebuffMeta {
  id: SabotageDebuffType;
  name: string;
  shortDesc: string;
  color: string;
}

export const SABOTAGE_DEBUFFS: SabotageDebuffMeta[] = [
  {
    id: 'foggy_screen',
    name: 'Heavy Fog Weather',
    shortDesc: 'Dense 3D volumetric fog blankets the course, obscuring distant pillars and the target platform.',
    color: '#94a3b8',
  },
  {
    id: 'heavy_puck',
    name: 'Heavy Iron Ball',
    shortDesc: 'Replaces your projectile with a heavy iron ball that drops faster under gravity and rolls shorter.',
    color: '#f59e0b',
  },
  {
    id: 'reverse_wind',
    name: 'Gale Crosswind',
    shortDesc: 'Flips and amplifies 3D crosswinds across the valley, whipping the windsock and pushing shots off-line.',
    color: '#38bdf8',
  },
  {
    id: 'shrunk_target',
    name: 'Shrunk Target Platform',
    shortDesc: 'Shrinks tomorrow’s 3D target platform and bullseye rings by 32%, demanding pinpoint elevation & aim.',
    color: '#f43f5e',
  },
];

export function getDebuffMeta(type: SabotageDebuffType): SabotageDebuffMeta {
  return SABOTAGE_DEBUFFS.find((d) => d.id === type) || SABOTAGE_DEBUFFS[0];
}

// ============================================================================
// ASIA/MANILA (UTC+8) DATE FORMATTING (MM/DD/YYYY) & 10:00 PM CUTOFF CLOCK
// ============================================================================

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

export interface ManilaDateParts {
  year: number;
  month: number; // 1..12
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateMmDdYyyy: string;
  tomorrowMmDdYyyy: string;
  seasonKey: string; // YYYY-MM
  seasonLabel: string; // e.g. "December 2026"
  lastDayOfMonth: number;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function formatMmDdYyyyFromParts(year: number, month: number, day: number): string {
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

  const tomorrowShifted = new Date(Date.UTC(year, month - 1, day + 1));
  const tYear = tomorrowShifted.getUTCFullYear();
  const tMonth = tomorrowShifted.getUTCMonth() + 1;
  const tDay = tomorrowShifted.getUTCDate();

  const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateMmDdYyyy: formatMmDdYyyyFromParts(year, month, day),
    tomorrowMmDdYyyy: formatMmDdYyyyFromParts(tYear, tMonth, tDay),
    seasonKey: `${year}-${String(month).padStart(2, '0')}`,
    seasonLabel: `${MONTH_NAMES[month - 1]} ${year}`,
    lastDayOfMonth,
  };
}

export interface MonthlyCutoffState {
  seasonKey: string;
  seasonLabel: string;
  cutoffDateMmDdYyyy: string;
  cutoffTimeLabel: string;
  msRemaining: number;
  isScoringLocked: boolean;
  formattedCountdown: string;
}

/**
 * Computes the strict 10:00 PM (22:00 Asia/Manila UTC+8) cutoff on the last day of the current month.
 * Between 22:00 and 23:59:59 on the last day of the month, official scoring is LOCKED while
 * Hall of Fame archives the season champions before midnight resets into the next month.
 */
export function getMonthlyCutoffState(now: Date = new Date()): MonthlyCutoffState {
  const parts = getManilaDateParts(now);
  const cutoffUtcMs =
    Date.UTC(parts.year, parts.month - 1, parts.lastDayOfMonth, 22, 0, 0) - MANILA_OFFSET_MS;
  const msRemaining = Math.max(0, cutoffUtcMs - now.getTime());
  const isScoringLocked = now.getTime() >= cutoffUtcMs;

  const totalSec = Math.floor(msRemaining / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const formattedCountdown = isScoringLocked
    ? 'LOCKED · ARCHIVING SEASON'
    : days > 0
    ? `${days}d ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`
    : `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return {
    seasonKey: parts.seasonKey,
    seasonLabel: parts.seasonLabel,
    cutoffDateMmDdYyyy: formatMmDdYyyyFromParts(parts.year, parts.month, parts.lastDayOfMonth),
    cutoffTimeLabel: '10:00 PM (PHT / UTC+8)',
    msRemaining,
    isScoringLocked,
    formattedCountdown,
  };
}
