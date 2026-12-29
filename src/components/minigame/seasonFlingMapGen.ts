import type {
  DailyMapLayout,
  MapBouncePad,
  MapBumper,
  MapCoin,
  MapGravityWell,
  MapMovingWall,
  MapSabotageOrb,
  MapSpeedBooster,
  MapSurfacePatch,
  MapWarpPortal,
} from './seasonFlingTypes';
import { getSeasonTheme } from './seasonFlingThemes';

export const ARENA_WIDTH = 560;
export const ARENA_HEIGHT = 680;

/**
 * Deterministic 32-bit FNV-1a hash of the MM/DD/YYYY string (plus optional month override).
 */
export function hashSeedString(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Deterministic Mulberry32 PRNG so every player gets the exact same daily layout.
 */
export function createSeededRng(seedStr: string): () => number {
  let state = hashSeedString(seedStr) || 0x12345678;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

/**
 * Generates the daily Season Fling course deterministically from MM/DD/YYYY.
 * All 40+ players share the exact same wind, bumpers, seasonal obstacles, gravity wells, coins & sabotage orbs!
 */
export function generateDailyMap(
  dateMmDdYyyy: string,
  monthOverride?: number
): DailyMapLayout {
  const parsedMonth = Number((dateMmDdYyyy || '').split('/')[0]) || 12;
  const month = monthOverride ? Math.min(12, Math.max(1, monthOverride)) : parsedMonth;
  const theme = getSeasonTheme(month);
  const rng = createSeededRng(`season_fling_v1|${dateMmDdYyyy}|m${month}`);

  const width = ARENA_WIDTH;
  const height = ARENA_HEIGHT;

  const launchPos = {
    x: width / 2,
    y: height - 76,
  };

  const targetPos = {
    x: Math.round(rngRange(rng, width * 0.25, width * 0.75)),
    y: Math.round(rngRange(rng, 102, 162)),
  };
  const targetRadius = 56;

  // Directional Wind Current (stronger in March / July!)
  const windAngle = rngRange(rng, 0, Math.PI * 2);
  const windMagBase =
    theme.mechanicKind === 'wind_gust'
      ? rngRange(rng, 95, 145)
      : month === 7
      ? rngRange(rng, 90, 138)
      : rngRange(rng, 38, 86);
  const windVector = {
    x: Math.round(Math.cos(windAngle) * windMagBase),
    y: Math.round(Math.sin(windAngle) * windMagBase * 0.45),
  };

  const occupied: Array<{ x: number; y: number; r: number }> = [
    { x: launchPos.x, y: launchPos.y, r: 78 },
    { x: targetPos.x, y: targetPos.y, r: targetRadius + 46 },
  ];

  const tryPlace = (
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    r: number
  ): { x: number; y: number } | null => {
    for (let attempt = 0; attempt < 28; attempt++) {
      const x = Math.round(rngRange(rng, minX, maxX));
      const y = Math.round(rngRange(rng, minY, maxY));
      const collides = occupied.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 14);
      if (!collides) {
        occupied.push({ x, y, r });
        return { x, y };
      }
    }
    return null;
  };

  const bumpers: MapBumper[] = [];
  const movingWalls: MapMovingWall[] = [];
  const bouncePads: MapBouncePad[] = [];
  const patches: MapSurfacePatch[] = [];
  const boosters: MapSpeedBooster[] = [];
  const portals: MapWarpPortal[] = [];
  const gravityWells: MapGravityWell[] = [];
  const sabotageOrbs: MapSabotageOrb[] = [];
  const coins: MapCoin[] = [];

  // 1. Seasonal signature obstacles!
  if (theme.mechanicKind === 'ice_patch') {
    for (let i = 0; i < 3; i++) {
      const pos = tryPlace(100, width - 100, 210, height - 190, 48);
      if (pos) {
        patches.push({
          id: `ice_${i}`,
          x: pos.x,
          y: pos.y,
          rx: Math.round(rngRange(rng, 52, 74)),
          ry: Math.round(rngRange(rng, 32, 46)),
          kind: 'ice',
          dragMultiplier: 0.24,
        });
      }
    }
  } else if (theme.mechanicKind === 'sand_trap' || theme.mechanicKind === 'rain_puddle') {
    const isSand = theme.mechanicKind === 'sand_trap';
    for (let i = 0; i < 3; i++) {
      const pos = tryPlace(96, width - 96, 210, height - 195, 44);
      if (pos) {
        patches.push({
          id: `patch_${i}`,
          x: pos.x,
          y: pos.y,
          rx: Math.round(rngRange(rng, 46, 66)),
          ry: Math.round(rngRange(rng, 30, 44)),
          kind: isSand ? 'sand' : 'puddle',
          dragMultiplier: isSand ? 2.4 : 0.42,
        });
      }
    }
  } else if (theme.mechanicKind === 'speed_booster') {
    for (let i = 0; i < 2; i++) {
      const pos = tryPlace(96, width - 96, 240, height - 200, 36);
      if (pos) {
        // Angle generally upward toward the target half
        const angleToTarget = Math.atan2(targetPos.y - pos.y, targetPos.x - pos.x);
        boosters.push({
          id: `boost_${i}`,
          x: pos.x,
          y: pos.y,
          width: 44,
          height: 22,
          angle: angleToTarget + rngRange(rng, -0.45, 0.45),
          boostStrength: 560,
        });
      }
    }
  } else if (theme.mechanicKind === 'warp_portal' || theme.mechanicKind === 'lantern_portal') {
    const entry = tryPlace(88, width - 88, 360, height - 200, 32);
    const exit = tryPlace(88, width - 88, 175, 310, 32);
    if (entry && exit) {
      const style = theme.mechanicKind === 'lantern_portal' ? 'lantern' : 'portal';
      portals.push({
        id: 'portal_a',
        pairId: 'portal_b',
        x: entry.x,
        y: entry.y,
        exitX: exit.x,
        exitY: exit.y,
        radius: 22,
        color: theme.accentSecondary,
        style,
      });
      portals.push({
        id: 'portal_b',
        pairId: 'portal_a',
        x: exit.x,
        y: exit.y,
        exitX: entry.x,
        exitY: entry.y,
        radius: 22,
        color: theme.accentPrimary,
        style,
      });
    }
  }

  // 2. Gravity Wells (1 standard, or 2 in September!)
  const wellCount = theme.mechanicKind === 'gravity_duo' ? 2 : 1;
  for (let i = 0; i < wellCount; i++) {
    const pos = tryPlace(110, width - 110, 210, height - 220, 44);
    if (pos) {
      gravityWells.push({
        id: `grav_${i}`,
        x: pos.x,
        y: pos.y,
        radius: 92,
        strength: 245,
      });
    }
  }

  // 3. Radial Bumpers (high-bounce Hearts in Feb, Pinwheels in May, Hay in Aug, Standard otherwise)
  const bumperStyle: MapBumper['style'] =
    theme.mechanicKind === 'heart_bumper'
      ? 'heart'
      : theme.mechanicKind === 'pinwheel_bumper'
      ? 'pinwheel'
      : theme.mechanicKind === 'hay_bumper'
      ? 'hay'
      : 'standard';
  const bumperCount = bumperStyle === 'heart' || bumperStyle === 'pinwheel' ? 5 : 4;

  for (let i = 0; i < bumperCount; i++) {
    const rad = Math.round(rngRange(rng, 18, 26));
    const pos = tryPlace(66, width - 66, 200, height - 185, rad + 6);
    if (pos) {
      bumpers.push({
        id: `bump_${i}`,
        x: pos.x,
        y: pos.y,
        radius: rad,
        restitution: bumperStyle === 'heart' ? 1.52 : bumperStyle === 'pinwheel' ? 1.38 : 1.18,
        style: bumperStyle,
      });
    }
  }

  // 3b. 1–2 Deterministic 3D Moving Walls (oscillating across mid-course lanes!)
  const wallCount = rng() < 0.55 ? 2 : 1;
  for (let i = 0; i < wallCount; i++) {
    const wy = Math.round(rngRange(rng, 235 + i * 110, 315 + i * 100));
    movingWalls.push({
      id: `mwall_${i}`,
      x: Math.round(width * 0.5 + rngRange(rng, -55, 55)),
      y: wy,
      width: Math.round(rngRange(rng, 68, 92)),
      height: Math.round(rngRange(rng, 44, 62)),
      depth: 16,
      travelRangeX: Math.round(rngRange(rng, 72, 125)),
      speed: rngRange(rng, 0.85, 1.45),
      phase: rngRange(rng, 0, Math.PI * 2),
    });
  }

  // 3c. 2–3 Deterministic 3D Spring Bounce Pads on the course floor
  const padCount = rng() < 0.5 ? 3 : 2;
  for (let i = 0; i < padCount; i++) {
    const pos = tryPlace(96, width - 96, 200, height - 185, 32);
    if (pos) {
      bouncePads.push({
        id: `pad_${i}`,
        x: pos.x,
        y: pos.y,
        radius: 26,
        upwardImpulse: Math.round(rngRange(rng, 260, 340)),
        forwardBoost: Math.round(rngRange(rng, 70, 120)),
      });
    }
  }

  // Mid-air objects (Sabotage Orbs & Floating 3D Rings) use their own air-space occupancy list
  // so they can float thrillingly over floor patches, bounce pads, and pillars!
  const airOccupied: Array<{ x: number; y: number; r: number }> = [
    { x: launchPos.x, y: launchPos.y, r: 72 },
    { x: targetPos.x, y: targetPos.y, r: targetRadius + 24 },
  ];

  const tryPlaceAir = (
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    r: number
  ): { x: number; y: number } => {
    for (let attempt = 0; attempt < 36; attempt++) {
      const x = Math.round(rngRange(rng, minX, maxX));
      const y = Math.round(rngRange(rng, minY, maxY));
      const collides = airOccupied.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 18);
      if (!collides) {
        airOccupied.push({ x, y, r });
        return { x, y };
      }
    }
    const fallback = {
      x: Math.round(rngRange(rng, minX, maxX)),
      y: Math.round(rngRange(rng, minY, maxY)),
    };
    airOccupied.push({ x: fallback.x, y: fallback.y, r });
    return fallback;
  };

  // 4. 2–3 Glowing Rotating 3D Sabotage Orbs (placed on risky/high-arc flight paths!)
  const orbCount = rng() < 0.55 ? 3 : 2;
  for (let i = 0; i < orbCount; i++) {
    const pos = tryPlaceAir(72, width - 72, 180, height - 205, 24);
    sabotageOrbs.push({
      id: `orb_${i}`,
      x: pos.x,
      y: pos.y,
      elevationY: Math.round(rngRange(rng, 42, 86)),
      radius: 17,
    });
  }

  // 5. 5 Mid-Air Floating 3D Bonus Rings along flight paths (+25 pts each!)
  for (let i = 0; i < 5; i++) {
    const pos = tryPlaceAir(76, width - 76, 165, height - 175, 22);
    coins.push({
      id: `coin_${i}`,
      x: pos.x,
      y: pos.y,
      elevationY: Math.round(rngRange(rng, 32, 78)),
      radius: 21,
      value: 25,
    });
  }

  return {
    seedDateMmDdYyyy: dateMmDdYyyy,
    month,
    width,
    height,
    launchPos,
    targetPos,
    targetRadius,
    windVector,
    bumpers,
    movingWalls,
    bouncePads,
    patches,
    boosters,
    portals,
    gravityWells,
    sabotageOrbs,
    coins,
  };
}

/**
 * Calculates official points from final resting 3D proximity to target platform center + mid-air rings flown through.
 */
export function calculateShotScore(
  distancePx: number,
  targetRadius: number,
  coinsCollected: number
): {
  bullseyeScore: number;
  coinBonus: number;
  totalScore: number;
  landedRing: 'BULLSEYE!' | 'INNER RING' | 'OUTER RING' | 'NEAR TARGET' | 'OFF TARGET';
} {
  const coinBonus = coinsCollected * 25;
  let bullseyeScore = 0;
  let landedRing: 'BULLSEYE!' | 'INNER RING' | 'OUTER RING' | 'NEAR TARGET' | 'OFF TARGET' =
    'OFF TARGET';

  if (distancePx <= targetRadius * 0.28) {
    bullseyeScore = 250;
    landedRing = 'BULLSEYE!';
  } else if (distancePx <= targetRadius * 0.62) {
    bullseyeScore = Math.round(180 + (1 - distancePx / (targetRadius * 0.62)) * 55);
    landedRing = 'INNER RING';
  } else if (distancePx <= targetRadius) {
    bullseyeScore = Math.round(110 + (1 - distancePx / targetRadius) * 65);
    landedRing = 'OUTER RING';
  } else if (distancePx <= targetRadius * 2.2) {
    const ratio = 1 - (distancePx - targetRadius) / (targetRadius * 1.2);
    bullseyeScore = Math.max(20, Math.round(20 + ratio * 85));
    landedRing = 'NEAR TARGET';
  } else {
    bullseyeScore = 10;
    landedRing = 'OFF TARGET';
  }

  return {
    bullseyeScore,
    coinBonus,
    totalScore: bullseyeScore + coinBonus,
    landedRing,
  };
}
