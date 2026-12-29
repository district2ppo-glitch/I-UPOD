import type {
  DailyValleyCourse,
  ValleyMovingHazard,
  ValleyOrigamiStar,
  ValleySabotageOrb,
  ValleySharpHazard,
  ValleyThermalUpdraft,
  ValleyWaterZone,
} from './paperGliderTypes';

export const VALLEY_HALF_WIDTH = 110; // meters left/right
export const MAX_COURSE_METERS = 1400;
export const CLIFF_HEIGHT_METERS = 36;

export function hashSeedString(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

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
 * Deterministically generates the massive wide 3D valley course from MM/DD/YYYY.
 * Every player flies through the exact same rivers, fields, sharp fences, flocks, thermals, stars & Sabotage Orbs.
 */
export function generateDailyValleyCourse(
  dateMmDdYyyy: string,
  monthOverride?: number
): DailyValleyCourse {
  const parsedMonth = Number((dateMmDdYyyy || '').split('/')[0]) || 12;
  const month = monthOverride ? Math.min(12, Math.max(1, monthOverride)) : parsedMonth;
  const rng = createSeededRng(`paper_glider_3d_v1|${dateMmDdYyyy}|m${month}`);

  // 3D Wind Layers (low altitude vs high altitude)
  const windScale = month === 7 || month === 3 ? 1.35 : 1.0;
  const windLayers = {
    lowX: Number((rngRange(rng, -2.6, 2.6) * windScale).toFixed(2)),
    lowZ: Number((rngRange(rng, -1.8, 2.4) * windScale).toFixed(2)),
    highX: Number((rngRange(rng, -3.2, 3.2) * windScale).toFixed(2)),
    highZ: Number((rngRange(rng, -1.4, 3.2) * windScale).toFixed(2)),
  };

  // 1. Water Hazards: meandering rivers crossing the valley + scattered ponds/puddles
  const waterZones: ValleyWaterZone[] = [];
  const riverDepths = [195, 470, 820, 1140];
  riverDepths.forEach((baseZ, idx) => {
    const z = Math.round(baseZ + rngRange(rng, -28, 32));
    waterZones.push({
      id: `river_${idx}`,
      kind: 'river',
      x: 0,
      z,
      width: VALLEY_HALF_WIDTH * 2.1,
      length: Math.round(rngRange(rng, 24, 38)),
    });
  });

  for (let i = 0; i < 8; i++) {
    waterZones.push({
      id: `pond_${i}`,
      kind: i % 2 === 0 ? 'pond' : 'puddle',
      x: Math.round(rngRange(rng, -72, 72)),
      z: Math.round(115 + i * 135 + rngRange(rng, -25, 30)),
      width: Math.round(rngRange(rng, 22, 38)),
      length: Math.round(rngRange(rng, 18, 32)),
    });
  }

  // 2. Sharp & Destructive Ground/Low-Air Hazards
  const sharpHazards: ValleySharpHazard[] = [];
  const sharpKinds: Array<{
    kind: ValleySharpHazard['kind'];
    causes: ValleySharpHazard['causes'];
    w: [number, number];
    h: [number, number];
  }> = [
    { kind: 'barbed_fence', causes: 'shredded', w: [20, 32], h: [7, 10] },
    { kind: 'weathervane', causes: 'shredded', w: [6, 9], h: [18, 25] },
    { kind: 'thorny_tree', causes: 'torn_wing', w: [11, 15], h: [16, 22] },
    { kind: 'jagged_rock', causes: 'shredded', w: [10, 15], h: [9, 14] },
  ];

  for (let i = 0; i < 20; i++) {
    const spec = sharpKinds[Math.floor(rng() * sharpKinds.length)];
    sharpHazards.push({
      id: `sharp_${i}`,
      kind: spec.kind,
      x: Math.round(rngRange(rng, -78, 78)),
      z: Math.round(95 + i * 58 + rngRange(rng, -16, 18)),
      width: Math.round(rngRange(rng, spec.w[0], spec.w[1])),
      height: Math.round(rngRange(rng, spec.h[0], spec.h[1])),
      causes: spec.causes,
    });
  }

  // 3. Mid-Air Moving Hazards (Flocks of birds, floating balloons, gusty turbulence)
  const movingHazards: ValleyMovingHazard[] = [];
  const moveKinds: ValleyMovingHazard['kind'][] = ['bird_flock', 'balloon', 'turbulence'];
  for (let i = 0; i < 12; i++) {
    const kind = moveKinds[i % moveKinds.length];
    movingHazards.push({
      id: `moving_${i}`,
      kind,
      baseX: Math.round(rngRange(rng, -45, 45)),
      y: Math.round(rngRange(rng, 16, 46)),
      z: Math.round(135 + i * 95 + rngRange(rng, -22, 22)),
      radius: kind === 'turbulence' ? 9.5 : kind === 'bird_flock' ? 6.8 : 5.5,
      travelRangeX: Math.round(rngRange(rng, 24, 52)),
      speed: Number(rngRange(rng, 0.55, 1.25).toFixed(2)),
      phase: Number(rngRange(rng, 0, Math.PI * 2).toFixed(2)),
    });
  }

  // 4. Rising Warm-Air Thermal Updraft Rings (Lucky Boosts!)
  const thermals: ValleyThermalUpdraft[] = [];
  for (let i = 0; i < 10; i++) {
    thermals.push({
      id: `thermal_${i}`,
      x: Math.round(rngRange(rng, -62, 62)),
      z: Math.round(145 + i * 112 + rngRange(rng, -20, 22)),
      radius: Math.round(rngRange(rng, 12, 16)),
      height: Math.round(rngRange(rng, 52, 68)),
      liftStrength: Number(rngRange(rng, 14, 19).toFixed(1)),
    });
  }

  // 5. Floating Golden Origami Stars (+20 pts each!)
  const stars: ValleyOrigamiStar[] = [];
  for (let i = 0; i < 14; i++) {
    stars.push({
      id: `star_${i}`,
      x: Math.round(rngRange(rng, -58, 58)),
      y: Math.round(rngRange(rng, 14, 48)),
      z: Math.round(105 + i * 82 + rngRange(rng, -18, 18)),
      radius: 4.5,
      value: 20,
    });
  }

  // 6. 2–3 Glowing Mid-Air Sabotage Orbs in risky spots (right above rivers or near sharp fences!)
  const sabotageOrbs: ValleySabotageOrb[] = [];
  const orbCount = rng() < 0.55 ? 3 : 2;
  const riskyAnchors = [
    { x: Math.round(rngRange(rng, -34, 34)), y: 15, z: waterZones[0].z, riskTag: 'Low Over River' },
    { x: sharpHazards[4].x, y: sharpHazards[4].height + 7, z: sharpHazards[4].z, riskTag: 'Above Sharp Hazard' },
    { x: Math.round(rngRange(rng, -36, 36)), y: 17, z: waterZones[1].z, riskTag: 'Mid-Valley River Skim' },
  ];
  for (let i = 0; i < orbCount; i++) {
    const anchor = riskyAnchors[i];
    sabotageOrbs.push({
      id: `orb_${i}`,
      x: anchor.x,
      y: anchor.y,
      z: anchor.z,
      radius: 5.2,
      riskTag: anchor.riskTag,
    });
  }

  return {
    seedDateMmDdYyyy: dateMmDdYyyy,
    month,
    valleyHalfWidth: VALLEY_HALF_WIDTH,
    maxCourseMeters: MAX_COURSE_METERS,
    cliffHeight: CLIFF_HEIGHT_METERS,
    windLayers,
    waterZones,
    sharpHazards,
    movingHazards,
    thermals,
    stars,
    sabotageOrbs,
  };
}

/**
 * Scores a flight based on total distance flown in meters + golden origami stars collected.
 * Example: 420m flight + 3 stars = 210 distance pts + 60 star pts = 270 pts.
 */
export function calculateGliderFlightScore(
  distanceMeters: number,
  starsCollected: number
): {
  distancePoints: number;
  starPoints: number;
  totalScore: number;
} {
  const safeDist = Math.max(0, Math.round(distanceMeters));
  const distancePoints = Math.round(safeDist * 0.5); // 2m = 1 pt (500m -> 250 pts, 1000m -> 500 pts)
  const starPoints = Math.max(0, Math.round(starsCollected)) * 20;
  return {
    distancePoints,
    starPoints,
    totalScore: distancePoints + starPoints,
  };
}
