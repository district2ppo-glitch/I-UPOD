export type PersonSex = 'male' | 'female';
export type PersonStage = 'child' | 'adult' | 'elder';
export type DeathCause = 'age' | 'sickness' | 'accident';
export type CoastSide = 'bottom' | 'left' | 'right';

export type BuildingKind =
  | 'hut'
  | 'house'
  | 'apartment'
  | 'factory'
  | 'skyscraper'
  | 'resort'
  | 'port'
  | 'airport';

export type AircraftKind = 'plane' | 'helicopter';
export type ShipKind = 'sailboat' | 'cargo';
export type WildlifeKind = 'deer' | 'boar';

export type SimEraId =
  | 'hunter_gatherers'
  | 'agriculture_clearing'
  | 'coastal_towns'
  | 'industrial_airports'
  | 'megacity_boom'
  | 'malthusian_catastrophe';

export interface SimPerson {
  id: number;
  sex: PersonSex;
  age: number;
  maxAge: number;
  stage: PersonStage;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  waitTimer: number;
  walkPhase: number;
  familyId: number;
  birthFamilyId: number;
  spouseId: number | null;
  homeId: number | null;
  childrenCount: number;
  reproCooldown: number;
  roamIndependenceTimer: number;
  sickTimer: number;
  roleTag?: 'hunter' | 'farmer' | 'citizen';
  alive: boolean;
  deathCause?: DeathCause;
}

export interface SimWildlife {
  id: number;
  kind: WildlifeKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  walkPhase: number;
  alive: boolean;
}

export interface SimFarmPlot {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  cropTone: number; // 0=lush rice green, 1=golden wheat
  growthProgress: number; // 0..1
  abandoned: boolean; // overgrown by city or dried in catastrophe
}

export interface SimBuilding {
  id: number;
  kind: BuildingKind;
  x: number;
  y: number;
  width: number;
  height: number;
  floors: number;
  variant: number;
  builtAt: number;
  smokeTimer: number;
  scaleProgress: number;
  riverIndex?: number; // for factories built along a river
  coastSide?: CoastSide; // for coastal resorts & ports
}

export interface SimVegetation {
  id: number;
  x: number;
  y: number;
  size: number;
  kind: 'tree' | 'pine' | 'bush';
  vitality: number; // 0..1
  threshold: number;
  cleared: boolean; // actively felled for farms, buildings, or airports
}

export interface SimRiver {
  id: number;
  points: Array<{ xFrac: number; yFrac: number }>;
  pollution: number; // 0 (crystal blue) -> 1 (toxic industrial brown/grey)
  baseWidth: number;
}

export interface SimShip {
  id: number;
  kind: ShipKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bobPhase: number;
  scale: number;
}

export interface SimAircraft {
  id: number;
  kind: AircraftKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotorPhase: number;
  scale: number;
  trailTimer: number;
}

export interface SimWindRibbon {
  id: number;
  x: number;
  y: number;
  length: number;
  speed: number;
  amp: number;
  phase: number;
}

export interface SimParticle {
  id: number;
  kind: 'heart' | 'smoke' | 'contrail' | 'memorial' | 'crisis_alert' | 'hunt' | 'ripple';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
  text?: string;
}

export interface MalthusianSimStats {
  elapsedSec: number;
  durationSec: number;
  eraId: SimEraId;
  eraLabel: string;
  coastSide: CoastSide;
  population: number;
  peakPopulation: number;
  maleCount: number;
  femaleCount: number;
  childCount: number;
  adultCount: number;
  elderCount: number;
  marriagesTotal: number;
  birthsTotal: number;
  deathsTotal: number;
  deathsByAge: number;
  deathsBySickness: number;
  deathsByAccident: number;
  huntsTotal: number;
  farmsCount: number;
  buildingsCount: number;
  factoriesCount: number;
  resortsCount: number;
  portsCount: number;
  airportsCount: number;
  treesRemaining: number;
  waterLevel: number; // 0..100
  vegetationLevel: number; // 0..100
  airQuality: number; // 0..100
  riverPollutionPct: number; // 0..100
}

export interface MalthusianWorldState {
  width: number;
  height: number;
  elapsedSec: number;
  durationSec: number;
  crisisStartSec: number; // 540s = minute 9:00 -> final 1 minute catastrophe
  coastSide: CoastSide;
  seaDepthFrac: number; // 0.17..0.22 of the screen is open sea
  coastWaveOffsets: number[];
  rivers: SimRiver[];
  nextEntityId: number;
  nextFamilyId: number;
  people: SimPerson[];
  wildlife: SimWildlife[];
  farms: SimFarmPlot[];
  buildings: SimBuilding[];
  vegetation: SimVegetation[];
  ships: SimShip[];
  aircraft: SimAircraft[];
  windRibbons: SimWindRibbon[];
  particles: SimParticle[];
  waterLevel: number;
  vegetationLevel: number;
  airQuality: number;
  peakPopulation: number;
  marriagesTotal: number;
  birthsTotal: number;
  deathsTotal: number;
  deathsByAge: number;
  deathsBySickness: number;
  deathsByAccident: number;
  huntsTotal: number;
  farmSpawnCooldown: number;
  buildingSpawnCooldown: number;
  coastSpawnCooldown: number;
  factorySpawnCooldown: number;
  airportSpawnCooldown: number;
  shipSpawnCooldown: number;
  aircraftSpawnCooldown: number;
  wildlifeSpawnCooldown: number;
  accidentCooldown: number;
  sicknessCooldown: number;
}

export const TOTAL_SCREENSAVER_SEC = 600; // 10 minutes
export const CRISIS_ONSET_SEC = 540; // Minute 9:00 (final 1 minute -> catastrophe)

const MAX_ACTIVE_PEOPLE = 270;
const MAX_BUILDINGS = 84;
const MAX_FARMS = 18;
const MAX_SHIPS = 7;
const MAX_AIRCRAFT = 10;
const MAX_PARTICLES = 120;

export const ERA_JUMP_POINTS: Array<{ id: SimEraId; shortLabel: string; sec: number }> = [
  { id: 'hunter_gatherers', shortLabel: 'Hunt', sec: 8 },
  { id: 'agriculture_clearing', shortLabel: 'Farm', sec: 105 },
  { id: 'coastal_towns', shortLabel: 'Coast', sec: 210 },
  { id: 'industrial_airports', shortLabel: 'Industry', sec: 345 },
  { id: 'megacity_boom', shortLabel: 'City', sec: 475 },
  { id: 'malthusian_catastrophe', shortLabel: 'Crisis', sec: 555 },
];

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function randInt(min: number, max: number): number {
  return Math.floor(rand(min, max + 1));
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function stageFromAge(age: number): PersonStage {
  if (age < 17) return 'child';
  if (age < 56) return 'adult';
  return 'elder';
}

export function getLandBounds(world: Pick<MalthusianWorldState, 'width' | 'height' | 'coastSide' | 'seaDepthFrac'>) {
  const { width, height, coastSide, seaDepthFrac } = world;
  const topPad = Math.max(90, height * 0.14);
  if (coastSide === 'bottom') {
    return {
      minX: Math.max(24, width * 0.03),
      maxX: Math.max(120, width * 0.97),
      minY: topPad,
      maxY: Math.max(topPad + 90, height * (1 - seaDepthFrac) - 18),
    };
  }
  if (coastSide === 'left') {
    return {
      minX: Math.max(80, width * seaDepthFrac + 22),
      maxX: Math.max(160, width * 0.97),
      minY: topPad,
      maxY: Math.max(topPad + 90, height * 0.93),
    };
  }
  // coastSide === 'right'
  return {
    minX: Math.max(24, width * 0.03),
    maxX: Math.max(120, width * (1 - seaDepthFrac) - 22),
    minY: topPad,
    maxY: Math.max(topPad + 90, height * 0.93),
  };
}

function pickLandPoint(world: Pick<MalthusianWorldState, 'width' | 'height' | 'coastSide' | 'seaDepthFrac'>): {
  x: number;
  y: number;
} {
  const b = getLandBounds(world);
  return {
    x: rand(b.minX, b.maxX),
    y: rand(b.minY, b.maxY),
  };
}

function pickCoastPoint(world: MalthusianWorldState): { x: number; y: number } {
  const { width, height, coastSide, seaDepthFrac } = world;
  if (coastSide === 'bottom') {
    return {
      x: rand(width * 0.08, width * 0.92),
      y: height * (1 - seaDepthFrac) - rand(2, 12),
    };
  }
  if (coastSide === 'left') {
    return {
      x: width * seaDepthFrac + rand(6, 16),
      y: rand(height * 0.2, height * 0.88),
    };
  }
  return {
    x: width * (1 - seaDepthFrac) - rand(6, 16),
    y: rand(height * 0.2, height * 0.88),
  };
}

function pickRiverbankPoint(world: MalthusianWorldState): { x: number; y: number; riverIndex: number } {
  if (world.rivers.length === 0) {
    const pt = pickLandPoint(world);
    return { ...pt, riverIndex: 0 };
  }
  const riverIndex = randInt(0, world.rivers.length - 1);
  const river = world.rivers[riverIndex];
  const segIdx = randInt(1, Math.max(1, river.points.length - 2));
  const pt = river.points[segIdx];
  const b = getLandBounds(world);
  const offset = (Math.random() < 0.5 ? -1 : 1) * rand(18, 30);
  const isHorizontalCoast = world.coastSide === 'bottom';
  return {
    x: clamp(pt.xFrac * world.width + (isHorizontalCoast ? offset : rand(-14, 14)), b.minX + 16, b.maxX - 16),
    y: clamp(pt.yFrac * world.height + (isHorizontalCoast ? rand(-14, 14) : offset), b.minY + 16, b.maxY - 16),
    riverIndex,
  };
}

function clearTreesAround(world: MalthusianWorldState, x: number, y: number, radius: number): void {
  for (const v of world.vegetation) {
    if (!v.cleared && Math.hypot(v.x - x, v.y - y) <= radius) {
      v.cleared = true;
    }
  }
}

function generateRivers(coastSide: CoastSide, seaDepthFrac: number): SimRiver[] {
  const riverCount = Math.random() < 0.65 ? 2 : 1;
  const rivers: SimRiver[] = [];
  const segs = 8;

  for (let r = 0; r < riverCount; r++) {
    const points: Array<{ xFrac: number; yFrac: number }> = [];
    if (coastSide === 'bottom') {
      const startX = riverCount === 1 ? rand(0.28, 0.72) : r === 0 ? rand(0.18, 0.4) : rand(0.6, 0.84);
      const drift = rand(-0.1, 0.1);
      const freq = rand(1.4, 2.4);
      const phase = rand(0, Math.PI * 2);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const yFrac = 0.13 + t * (1 - seaDepthFrac - 0.11);
        const xFrac = clamp(startX + drift * t + Math.sin(t * Math.PI * freq + phase) * 0.055, 0.07, 0.93);
        points.push({ xFrac, yFrac });
      }
    } else if (coastSide === 'left') {
      const startY = riverCount === 1 ? rand(0.32, 0.72) : r === 0 ? rand(0.24, 0.46) : rand(0.58, 0.82);
      const drift = rand(-0.08, 0.08);
      const freq = rand(1.4, 2.3);
      const phase = rand(0, Math.PI * 2);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const xFrac = 0.97 - t * (0.97 - seaDepthFrac + 0.02);
        const yFrac = clamp(startY + drift * t + Math.sin(t * Math.PI * freq + phase) * 0.06, 0.17, 0.9);
        points.push({ xFrac, yFrac });
      }
    } else {
      // right coast
      const startY = riverCount === 1 ? rand(0.32, 0.72) : r === 0 ? rand(0.24, 0.46) : rand(0.58, 0.82);
      const drift = rand(-0.08, 0.08);
      const freq = rand(1.4, 2.3);
      const phase = rand(0, Math.PI * 2);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const xFrac = 0.03 + t * (1 - seaDepthFrac - 0.01);
        const yFrac = clamp(startY + drift * t + Math.sin(t * Math.PI * freq + phase) * 0.06, 0.17, 0.9);
        points.push({ xFrac, yFrac });
      }
    }
    rivers.push({
      id: r + 1,
      points,
      pollution: 0,
      baseWidth: rand(14, 22),
    });
  }
  return rivers;
}

export function createMalthusianWorld(width: number, height: number): MalthusianWorldState {
  const safeW = Math.max(360, width);
  const safeH = Math.max(320, height);
  const coastChoices: CoastSide[] = ['bottom', 'left', 'right'];
  const coastSide = coastChoices[randInt(0, coastChoices.length - 1)];
  const seaDepthFrac = rand(0.17, 0.21);
  const coastWaveOffsets = Array.from({ length: 11 }, () => rand(-12, 12));

  const rivers = generateRivers(coastSide, seaDepthFrac);
  let nextEntityId = 1;
  let nextFamilyId = 1;

  const tempGeo = { width: safeW, height: safeH, coastSide, seaDepthFrac };

  // Start with LOTS of rich forest trees & bushes across the land (~150 vegetation nodes!)
  const vegetation: SimVegetation[] = [];
  const vegCount = 152;
  const vegKinds: SimVegetation['kind'][] = ['tree', 'pine', 'bush'];
  for (let i = 0; i < vegCount; i++) {
    const pt = pickLandPoint(tempGeo);
    vegetation.push({
      id: nextEntityId++,
      x: pt.x,
      y: pt.y,
      size: rand(7.5, 14.5),
      kind: vegKinds[randInt(0, vegKinds.length - 1)],
      vitality: 1,
      threshold: clamp((i / vegCount) * 90 + rand(-4, 4), 2, 95),
      cleared: false,
    });
  }

  // Wild animals (deer & boar) roaming the dense forest for Era I hunter-gatherers
  const wildlife: SimWildlife[] = [];
  for (let i = 0; i < 12; i++) {
    const pt = pickLandPoint(tempGeo);
    const tgt = pickLandPoint(tempGeo);
    wildlife.push({
      id: nextEntityId++,
      kind: i % 3 === 0 ? 'boar' : 'deer',
      x: pt.x,
      y: pt.y,
      vx: 0,
      vy: 0,
      targetX: tgt.x,
      targetY: tgt.y,
      walkPhase: rand(0, Math.PI * 2),
      alive: true,
    });
  }

  // Crisp wind ribbons flowing across sky & sea
  const windRibbons: SimWindRibbon[] = [];
  for (let i = 0; i < 30; i++) {
    windRibbons.push({
      id: nextEntityId++,
      x: rand(0, safeW),
      y: rand(safeH * 0.1, safeH * 0.88),
      length: rand(44, 118),
      speed: rand(20, 52),
      amp: rand(3, 9.5),
      phase: rand(0, Math.PI * 2),
    });
  }

  // Small initial hunter-gatherer pioneer band (8–11 people)
  const startCount = randInt(8, 11);
  const b = getLandBounds(tempGeo);
  const campX = rand(b.minX + (b.maxX - b.minX) * 0.25, b.minX + (b.maxX - b.minX) * 0.75);
  const campY = rand(b.minY + (b.maxY - b.minY) * 0.25, b.minY + (b.maxY - b.minY) * 0.72);
  const people: SimPerson[] = [];

  for (let i = 0; i < startCount; i++) {
    const sex: PersonSex = i % 2 === 0 ? 'male' : 'female';
    const age = rand(18, 29);
    const fam = nextFamilyId++;
    const x = clamp(campX + rand(-70, 70), b.minX, b.maxX);
    const y = clamp(campY + rand(-50, 50), b.minY, b.maxY);
    const target = pickLandPoint(tempGeo);
    people.push({
      id: nextEntityId++,
      sex,
      age,
      maxAge: rand(68, 86),
      stage: stageFromAge(age),
      x,
      y,
      vx: 0,
      vy: 0,
      targetX: target.x,
      targetY: target.y,
      waitTimer: rand(0, 1.2),
      walkPhase: rand(0, Math.PI * 2),
      familyId: fam,
      birthFamilyId: fam,
      spouseId: null,
      homeId: null,
      childrenCount: 0,
      reproCooldown: rand(3, 7),
      roamIndependenceTimer: 0,
      sickTimer: 0,
      roleTag: 'hunter',
      alive: true,
    });
  }

  // First humble tribal hut near camp
  const buildings: SimBuilding[] = [
    {
      id: nextEntityId++,
      kind: 'hut',
      x: clamp(campX, b.minX + 20, b.maxX - 20),
      y: clamp(campY, b.minY + 20, b.maxY - 20),
      width: 16,
      height: 14,
      floors: 1,
      variant: 0,
      builtAt: 0,
      smokeTimer: 0,
      scaleProgress: 1,
    },
  ];

  const world: MalthusianWorldState = {
    width: safeW,
    height: safeH,
    elapsedSec: 0,
    durationSec: TOTAL_SCREENSAVER_SEC,
    crisisStartSec: CRISIS_ONSET_SEC,
    coastSide,
    seaDepthFrac,
    coastWaveOffsets,
    rivers,
    nextEntityId,
    nextFamilyId,
    people,
    wildlife,
    farms: [],
    buildings,
    vegetation,
    ships: [],
    aircraft: [],
    windRibbons,
    particles: [],
    waterLevel: 100,
    vegetationLevel: 100,
    airQuality: 100,
    peakPopulation: people.length,
    marriagesTotal: 0,
    birthsTotal: 0,
    deathsTotal: 0,
    deathsByAge: 0,
    deathsBySickness: 0,
    deathsByAccident: 0,
    huntsTotal: 0,
    farmSpawnCooldown: rand(1, 4),
    buildingSpawnCooldown: rand(12, 18),
    coastSpawnCooldown: rand(1, 4),
    factorySpawnCooldown: rand(1, 4),
    airportSpawnCooldown: rand(2, 6),
    shipSpawnCooldown: rand(1, 4),
    aircraftSpawnCooldown: rand(2, 6),
    wildlifeSpawnCooldown: rand(8, 14),
    accidentCooldown: rand(26, 44),
    sicknessCooldown: rand(20, 34),
  };

  clearTreesAround(world, buildings[0].x, buildings[0].y, 22);
  return world;
}

export function resizeMalthusianWorld(
  world: MalthusianWorldState,
  width: number,
  height: number
): void {
  const newW = Math.max(360, width);
  const newH = Math.max(320, height);
  const sx = newW / Math.max(1, world.width);
  const sy = newH / Math.max(1, world.height);
  world.width = newW;
  world.height = newH;
  const b = getLandBounds(world);
  for (const p of world.people) {
    p.x = clamp(p.x * sx, b.minX, b.maxX);
    p.y = clamp(p.y * sy, b.minY, b.maxY);
    p.targetX = clamp(p.targetX * sx, b.minX, b.maxX);
    p.targetY = clamp(p.targetY * sy, b.minY, b.maxY);
  }
  for (const w of world.wildlife) {
    w.x = clamp(w.x * sx, b.minX, b.maxX);
    w.y = clamp(w.y * sy, b.minY, b.maxY);
  }
  for (const f of world.farms) {
    f.x = clamp(f.x * sx, b.minX, b.maxX);
    f.y = clamp(f.y * sy, b.minY, b.maxY);
  }
  for (const bld of world.buildings) {
    bld.x = clamp(bld.x * sx, 24, newW - 24);
    bld.y = clamp(bld.y * sy, 92, newH - 24);
  }
  for (const v of world.vegetation) {
    v.x = clamp(v.x * sx, b.minX, b.maxX);
    v.y = clamp(v.y * sy, b.minY, b.maxY);
  }
}

function pushParticle(world: MalthusianWorldState, p: Omit<SimParticle, 'id'>): void {
  if (world.particles.length >= MAX_PARTICLES) {
    world.particles.shift();
  }
  world.particles.push({ ...p, id: world.nextEntityId++ });
}

function spawnFarmPlot(world: MalthusianWorldState): void {
  if (world.farms.length >= MAX_FARMS) return;
  const b = getLandBounds(world);
  let x = rand(b.minX + 34, b.maxX - 34);
  let y = rand(b.minY + 26, b.maxY - 26);

  for (let attempt = 0; attempt < 8; attempt++) {
    const cx = rand(b.minX + 34, b.maxX - 34);
    const cy = rand(b.minY + 26, b.maxY - 26);
    const overlap = world.farms.some((f) => Math.hypot(f.x - cx, f.y - cy) < 52);
    if (!overlap) {
      x = cx;
      y = cy;
      break;
    }
  }

  const width = rand(40, 58);
  const height = rand(26, 38);
  world.farms.push({
    id: world.nextEntityId++,
    x,
    y,
    width,
    height,
    cropTone: Math.random(),
    growthProgress: 0.1,
    abandoned: false,
  });
  // Clearing land for farming removes trees in that patch!
  clearTreesAround(world, x, y, Math.max(width, height) * 0.72);
}

function spawnBuilding(
  world: MalthusianWorldState,
  kind: BuildingKind,
  hint?: { x: number; y: number; riverIndex?: number }
): SimBuilding | null {
  if (world.buildings.length >= MAX_BUILDINGS) return null;
  const b = getLandBounds(world);
  let x = hint?.x ?? rand(b.minX + 24, b.maxX - 24);
  let y = hint?.y ?? rand(b.minY + 20, b.maxY - 20);
  let riverIndex = hint?.riverIndex;

  if (kind === 'resort' || kind === 'port') {
    const cp = pickCoastPoint(world);
    x = cp.x;
    y = cp.y;
    for (let attempt = 0; attempt < 7; attempt++) {
      const cand = pickCoastPoint(world);
      const tooClose = world.buildings.some(
        (o) => (o.kind === 'resort' || o.kind === 'port') && Math.hypot(o.x - cand.x, o.y - cand.y) < 54
      );
      if (!tooClose) {
        x = cand.x;
        y = cand.y;
        break;
      }
    }
  } else if (kind === 'factory') {
    const rp = pickRiverbankPoint(world);
    x = rp.x;
    y = rp.y;
    riverIndex = rp.riverIndex;
    for (let attempt = 0; attempt < 7; attempt++) {
      const cand = pickRiverbankPoint(world);
      const tooClose = world.buildings.some((o) => Math.hypot(o.x - cand.x, o.y - cand.y) < 38);
      if (!tooClose) {
        x = cand.x;
        y = cand.y;
        riverIndex = cand.riverIndex;
        break;
      }
    }
  } else {
    for (let attempt = 0; attempt < 8; attempt++) {
      const cx = clamp((hint?.x ?? rand(b.minX + 24, b.maxX - 24)) + rand(-55, 55), b.minX + 22, b.maxX - 22);
      const cy = clamp((hint?.y ?? rand(b.minY + 20, b.maxY - 20)) + rand(-45, 45), b.minY + 20, b.maxY - 20);
      const minGap = kind === 'airport' ? 76 : 32;
      const tooClose = world.buildings.some((o) => Math.hypot(o.x - cx, o.y - cy) < minGap);
      if (!tooClose) {
        x = cx;
        y = cy;
        break;
      }
    }
  }

  let width = 16;
  let height = 14;
  let floors = 1;
  if (kind === 'house') {
    width = rand(20, 25);
    height = rand(18, 22);
  } else if (kind === 'apartment') {
    width = rand(24, 30);
    height = rand(30, 42);
    floors = randInt(3, 5);
  } else if (kind === 'factory') {
    width = rand(34, 42);
    height = rand(24, 30);
    floors = 2;
  } else if (kind === 'skyscraper') {
    width = rand(22, 30);
    height = rand(50, 74);
    floors = randInt(6, 10);
  } else if (kind === 'resort') {
    width = 44;
    height = 24;
  } else if (kind === 'port') {
    width = 48;
    height = 26;
  } else if (kind === 'airport') {
    width = 82;
    height = 28;
  }

  const building: SimBuilding = {
    id: world.nextEntityId++,
    kind,
    x,
    y,
    width,
    height,
    floors,
    variant: randInt(0, 3),
    builtAt: world.elapsedSec,
    smokeTimer: rand(0, 0.8),
    scaleProgress: 0.05,
    riverIndex,
    coastSide: kind === 'resort' || kind === 'port' ? world.coastSide : undefined,
  };
  world.buildings.push(building);

  // Clear trees beneath newly constructed buildings, factories, and airports!
  clearTreesAround(world, x, y, Math.max(width, height) * 0.85);
  return building;
}

function chooseInlandBuildingKind(t: number, pop: number): BuildingKind {
  if (t < 90) return 'hut';
  if (t < 200) return Math.random() < 0.72 ? 'house' : 'hut';
  if (t < 320) {
    const r = Math.random();
    if (r < 0.45) return 'house';
    return 'apartment';
  }
  if (t < 430) {
    const r = Math.random();
    if (r < 0.38) return 'apartment';
    if (r < 0.68) return 'skyscraper';
    return 'house';
  }
  // Megacity boom!
  return Math.random() < (pop > 90 ? 0.66 : 0.5) ? 'skyscraper' : 'apartment';
}

function spawnSeaShip(world: MalthusianWorldState, t: number): void {
  if (world.ships.length >= MAX_SHIPS) return;
  const kind: ShipKind = t >= 260 && Math.random() < 0.55 ? 'cargo' : 'sailboat';
  const { width, height, coastSide, seaDepthFrac } = world;
  const speed = kind === 'cargo' ? rand(16, 28) : rand(14, 24);
  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;

  if (coastSide === 'bottom') {
    const fromLeft = Math.random() < 0.5;
    x = fromLeft ? -30 : width + 30;
    y = rand(height * (1 - seaDepthFrac) + 18, height - 16);
    vx = fromLeft ? speed : -speed;
    vy = rand(-1.5, 1.5);
  } else if (coastSide === 'left') {
    const fromTop = Math.random() < 0.5;
    x = rand(18, width * seaDepthFrac - 18);
    y = fromTop ? 80 : height + 30;
    vx = rand(-1.5, 1.5);
    vy = fromTop ? speed : -speed;
  } else {
    const fromTop = Math.random() < 0.5;
    x = rand(width * (1 - seaDepthFrac) + 18, width - 18);
    y = fromTop ? 80 : height + 30;
    vx = rand(-1.5, 1.5);
    vy = fromTop ? speed : -speed;
  }

  world.ships.push({
    id: world.nextEntityId++,
    kind,
    x,
    y,
    vx,
    vy,
    bobPhase: rand(0, Math.PI * 2),
    scale: rand(0.85, 1.15),
  });
}

function spawnAircraft(world: MalthusianWorldState): void {
  if (world.aircraft.length >= MAX_AIRCRAFT) return;
  const airports = world.buildings.filter((b) => b.kind === 'airport');
  const kind: AircraftKind =
    airports.length > 0 && Math.random() < 0.65 ? 'plane' : 'helicopter';

  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;

  if (kind === 'plane' && airports.length > 0 && Math.random() < 0.72) {
    // Launch directly from a built airport runway!
    const ap = airports[randInt(0, airports.length - 1)];
    const goRight = Math.random() < 0.5;
    x = ap.x;
    y = ap.y - 6;
    vx = (goRight ? 1 : -1) * rand(76, 112);
    vy = rand(-18, -8); // climbing out from airport!
  } else {
    const fromLeft = Math.random() < 0.5;
    const speed = kind === 'plane' ? rand(72, 114) : rand(38, 60);
    x = fromLeft ? -36 : world.width + 36;
    y = rand(world.height * 0.13, world.height * 0.45);
    vx = fromLeft ? speed : -speed;
    vy = rand(-4, 4);
  }

  world.aircraft.push({
    id: world.nextEntityId++,
    kind,
    x,
    y,
    vx,
    vy,
    rotorPhase: rand(0, Math.PI * 2),
    scale: rand(0.85, 1.15),
    trailTimer: 0,
  });
}

function killPerson(world: MalthusianWorldState, p: SimPerson, cause: DeathCause): void {
  if (!p.alive) return;
  p.alive = false;
  p.deathCause = cause;
  world.deathsTotal += 1;
  if (cause === 'age') world.deathsByAge += 1;
  else if (cause === 'sickness') world.deathsBySickness += 1;
  else world.deathsByAccident += 1;

  if (p.spouseId !== null) {
    const sp = world.people.find((o) => o.id === p.spouseId);
    if (sp) sp.spouseId = null;
    p.spouseId = null;
  }

  pushParticle(world, {
    kind: 'memorial',
    x: p.x,
    y: p.y - 6,
    vx: rand(-4, 4),
    vy: -13,
    age: 0,
    maxAge: 2.0,
    size: 9,
    text: cause === 'accident' ? '!' : cause === 'sickness' ? '+' : '†',
  });
}

export function getSimEra(elapsedSec: number): { id: SimEraId; label: string } {
  if (elapsedSec < 75) return { id: 'hunter_gatherers', label: 'Era I · Hunter-Gatherers' };
  if (elapsedSec < 165) return { id: 'agriculture_clearing', label: 'Era II · Farming & Land Clearing' };
  if (elapsedSec < 285) return { id: 'coastal_towns', label: 'Era III · Resorts, Ports & Towns' };
  if (elapsedSec < 420) return { id: 'industrial_airports', label: 'Era IV · Riverside Factories & Airports' };
  if (elapsedSec < CRISIS_ONSET_SEC) return { id: 'megacity_boom', label: 'Era V · Megacity & Overpopulation' };
  return { id: 'malthusian_catastrophe', label: 'Era VI · Malthusian Catastrophe' };
}

export function stepMalthusianWorld(world: MalthusianWorldState, rawDt: number): void {
  const dt = clamp(rawDt, 0.001, 0.12);
  world.elapsedSec = Math.min(world.durationSec, world.elapsedSec + dt);
  const t = world.elapsedSec;
  const inCrisis = t >= world.crisisStartSec;
  const crisisProgress = inCrisis
    ? clamp((t - world.crisisStartSec) / (world.durationSec - world.crisisStartSec), 0, 1)
    : 0;

  // 600s -> ~144 simulated years (0.24 yrs/s): 5-6 organic generations across 10 minutes
  const yearsPerSec = 0.24;
  const alivePeople = world.people.filter((p) => p.alive);
  const pop = alivePeople.length;
  if (pop > world.peakPopulation) world.peakPopulation = pop;

  // Guard against early pioneer extinction
  if (!inCrisis && pop < 7 && t < 240 && Math.random() < 0.3 * dt) {
    const pt = pickLandPoint(world);
    const fam = world.nextFamilyId++;
    const sex: PersonSex =
      alivePeople.filter((x) => x.sex === 'male').length <=
      alivePeople.filter((x) => x.sex === 'female').length
        ? 'male'
        : 'female';
    const tgt = pickLandPoint(world);
    world.people.push({
      id: world.nextEntityId++,
      sex,
      age: rand(19, 25),
      maxAge: rand(68, 86),
      stage: 'adult',
      x: pt.x,
      y: pt.y,
      vx: 0,
      vy: 0,
      targetX: tgt.x,
      targetY: tgt.y,
      waitTimer: 0.2,
      walkPhase: rand(0, Math.PI * 2),
      familyId: fam,
      birthFamilyId: fam,
      spouseId: null,
      homeId: null,
      childrenCount: 0,
      reproCooldown: rand(2, 4),
      roamIndependenceTimer: 0,
      sickTimer: 0,
      roleTag: t < 75 ? 'hunter' : t < 180 ? 'farmer' : 'citizen',
      alive: true,
    });
  }

  // 1. Era-driven Landscape & Infrastructure Development
  // Era II+: Clear forest for Farming
  if (t >= 75 && t < 440) {
    world.farmSpawnCooldown -= dt;
    if (world.farmSpawnCooldown <= 0 && world.farms.length < MAX_FARMS) {
      spawnFarmPlot(world);
      world.farmSpawnCooldown = t < 170 ? rand(7, 13) : rand(14, 24);
    }
  }
  for (const f of world.farms) {
    if (f.growthProgress < 1) f.growthProgress = Math.min(1, f.growthProgress + dt * 0.45);
    if (t > 440 && !f.abandoned && Math.random() < 0.012 * dt) {
      f.abandoned = true;
    }
  }

  // Era III+: Coastal Resorts & Seaports along the Sea edge!
  if (t >= 165 && !inCrisis) {
    world.coastSpawnCooldown -= dt;
    const coastalCount = world.buildings.filter(
      (b) => b.kind === 'resort' || b.kind === 'port'
    ).length;
    if (world.coastSpawnCooldown <= 0 && coastalCount < 10) {
      const kind: BuildingKind = Math.random() < 0.52 ? 'resort' : 'port';
      spawnBuilding(world, kind);
      world.coastSpawnCooldown = rand(22, 36);
    }
  }

  // Era III+: Sailboats & Cargo Ships sailing on the Sea!
  if (t >= 175) {
    world.shipSpawnCooldown -= dt;
    if (world.shipSpawnCooldown <= 0 && world.ships.length < MAX_SHIPS) {
      spawnSeaShip(world, t);
      world.shipSpawnCooldown = t > 340 ? rand(10, 18) : rand(18, 28);
    }
  }
  for (let i = world.ships.length - 1; i >= 0; i--) {
    const sh = world.ships[i];
    sh.x += sh.vx * dt;
    sh.y += sh.vy * dt;
    sh.bobPhase += dt * 3.2;
    if (sh.x < -60 || sh.x > world.width + 60 || sh.y < 40 || sh.y > world.height + 60) {
      world.ships.splice(i, 1);
    }
  }

  // Era IV+: Factories built right along the Riverbanks -> discoloring the rivers!
  if (t >= 285 && !inCrisis) {
    world.factorySpawnCooldown -= dt;
    const facCount = world.buildings.filter((b) => b.kind === 'factory').length;
    if (world.factorySpawnCooldown <= 0 && facCount < 14) {
      spawnBuilding(world, 'factory');
      world.factorySpawnCooldown = t > 420 ? rand(14, 24) : rand(18, 28);
    }
  }

  // Era IV+: Airports built on cleared flat land!
  if (t >= 295 && !inCrisis) {
    world.airportSpawnCooldown -= dt;
    const apCount = world.buildings.filter((b) => b.kind === 'airport').length;
    if (world.airportSpawnCooldown <= 0 && apCount < 2) {
      spawnBuilding(world, 'airport');
      world.airportSpawnCooldown = rand(95, 130);
    }
  }

  // Inland urbanization (huts -> houses -> apartments -> skyscrapers)
  world.buildingSpawnCooldown -= dt;
  const desiredInland = Math.min(
    MAX_BUILDINGS - 14,
    Math.max(2, Math.floor(pop * 0.28) + Math.floor(t / 18))
  );
  const inlandCount = world.buildings.filter(
    (b) => !['resort', 'port', 'factory', 'airport'].includes(b.kind)
  ).length;
  if (world.buildingSpawnCooldown <= 0 && inlandCount < desiredInland && !inCrisis) {
    const kind = chooseInlandBuildingKind(t, pop);
    spawnBuilding(world, kind);
    world.buildingSpawnCooldown = t < 165 ? rand(11, 18) : t < 360 ? rand(6, 11) : rand(3.5, 6.5);
  }

  // Animate buildings & factory smoke
  for (const b of world.buildings) {
    if (b.scaleProgress < 1) b.scaleProgress = Math.min(1, b.scaleProgress + dt * 2.4);
    if (b.kind === 'factory') {
      b.smokeTimer -= dt;
      if (b.smokeTimer <= 0) {
        b.smokeTimer = inCrisis ? rand(0.28, 0.55) : rand(0.6, 1.15);
        pushParticle(world, {
          kind: 'smoke',
          x: b.x + b.width * 0.28,
          y: b.y - b.height * 0.95,
          vx: rand(12, 24),
          vy: rand(-20, -10),
          age: 0,
          maxAge: inCrisis ? 3.2 : 2.2,
          size: rand(3.5, 6.5),
        });
      }
    }
  }

  // Era IV+: Planes & Helicopters!
  if (t >= 305) {
    world.aircraftSpawnCooldown -= dt;
    if (world.aircraftSpawnCooldown <= 0 && world.aircraft.length < MAX_AIRCRAFT) {
      spawnAircraft(world);
      world.aircraftSpawnCooldown = t > 440 ? rand(5.5, 10) : rand(10, 17);
    }
  }
  for (let i = world.aircraft.length - 1; i >= 0; i--) {
    const a = world.aircraft[i];
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    a.rotorPhase += dt * 24;
    if (a.kind === 'plane') {
      a.trailTimer -= dt;
      if (a.trailTimer <= 0) {
        a.trailTimer = 0.16;
        pushParticle(world, {
          kind: 'contrail',
          x: a.x - Math.sign(a.vx) * 10,
          y: a.y,
          vx: -a.vx * 0.04,
          vy: rand(-1, 1),
          age: 0,
          maxAge: 1.5,
          size: 2.2,
        });
      }
    }
    if (a.x < -75 || a.x > world.width + 75 || a.y < -50 || a.y > world.height + 50) {
      world.aircraft.splice(i, 1);
    }
  }

  // 2. River Pollution & Global Resource Gauges (Water, Vegetation, Air Quality)
  const factories = world.buildings.filter((b) => b.kind === 'factory');
  const skyscrapers = world.buildings.filter((b) => b.kind === 'skyscraper').length;

  for (let rIdx = 0; rIdx < world.rivers.length; rIdx++) {
    const river = world.rivers[rIdx];
    const riverFactories = factories.filter((f) => (f.riverIndex ?? 0) === rIdx).length;
    const totalFacFactor = factories.length * 0.04;
    const targetPoll = clamp(
      riverFactories * 0.16 + totalFacFactor + (inCrisis ? crisisProgress * 0.45 : 0),
      0,
      1
    );
    river.pollution += (targetPoll - river.pollution) * Math.min(1, dt * 0.9);
  }

  const avgRiverPoll =
    world.rivers.length > 0
      ? world.rivers.reduce((s, r) => s + r.pollution, 0) / world.rivers.length
      : 0;

  const preCrisisFrac = clamp(t / world.crisisStartSec, 0, 1);
  const popPressure = clamp(pop / 220, 0, 1.25);
  const indPressure = clamp((factories.length * 2.5 + skyscrapers * 0.9) / 42, 0, 1.25);

  // Also tie vegetation directly to remaining uncleared trees!
  const unclearedTrees = world.vegetation.filter((v) => !v.cleared).length;
  const clearedRatio = unclearedTrees / Math.max(1, world.vegetation.length);

  let targetWater = 100 - preCrisisFrac * 36 - avgRiverPoll * 24 - popPressure * 10;
  let targetVeg = Math.min(100 * clearedRatio + 12, 100 - preCrisisFrac * 56 - indPressure * 18);
  let targetAir = 100 - preCrisisFrac * 32 - indPressure * 28 - avgRiverPoll * 12;

  if (inCrisis) {
    // Minute 9:00 -> 10:00 (final minute): rapid Malthusian collapse!
    targetWater = Math.min(targetWater, 36 * (1 - crisisProgress * 0.88) + 4);
    targetVeg = Math.min(targetVeg, 22 * (1 - crisisProgress * 0.92) + 2);
    targetAir = Math.min(targetAir, 38 * (1 - crisisProgress * 0.87) + 4);
  }

  world.waterLevel += (clamp(targetWater, 4, 100) - world.waterLevel) * Math.min(1, dt * 1.4);
  world.vegetationLevel +=
    (clamp(targetVeg, 2, 100) - world.vegetationLevel) * Math.min(1, dt * 1.4);
  world.airQuality += (clamp(targetAir, 4, 100) - world.airQuality) * Math.min(1, dt * 1.4);

  for (const v of world.vegetation) {
    if (v.cleared) {
      v.vitality = Math.max(0, v.vitality - dt * 1.8);
      continue;
    }
    const targetVit =
      world.vegetationLevel >= v.threshold
        ? clamp((world.vegetationLevel - v.threshold + 14) / 28, 0.25, 1)
        : 0;
    v.vitality += (targetVit - v.vitality) * Math.min(1, dt * 2.0);
  }

  // 3. Wind ribbons drift (clean -> polluted brown smog)
  const windBoost = inCrisis ? 1 + crisisProgress * 0.75 : 1;
  for (const w of world.windRibbons) {
    w.x += w.speed * windBoost * dt;
    w.phase += dt * (1.8 + crisisProgress);
    if (w.x - w.length > world.width + 20) {
      w.x = -w.length - rand(10, 80);
      w.y = rand(world.height * 0.08, world.height * 0.88);
    }
  }

  // 4. Wildlife roaming & Era I hunting
  const landB = getLandBounds(world);
  if (t < 150) {
    world.wildlifeSpawnCooldown -= dt;
    const aliveWild = world.wildlife.filter((w) => w.alive).length;
    if (world.wildlifeSpawnCooldown <= 0 && aliveWild < 10) {
      const pt = pickLandPoint(world);
      const tgt = pickLandPoint(world);
      world.wildlife.push({
        id: world.nextEntityId++,
        kind: Math.random() < 0.35 ? 'boar' : 'deer',
        x: pt.x,
        y: pt.y,
        vx: 0,
        vy: 0,
        targetX: tgt.x,
        targetY: tgt.y,
        walkPhase: rand(0, Math.PI * 2),
        alive: true,
      });
      world.wildlifeSpawnCooldown = rand(10, 18);
    }
  }
  for (const w of world.wildlife) {
    if (!w.alive) continue;
    // Wildlife fades away once forest is heavily cleared in industrial era
    if (t > 260 && Math.random() < 0.05 * dt) {
      w.alive = false;
      continue;
    }
    const dx = w.targetX - w.x;
    const dy = w.targetY - w.y;
    const d = Math.hypot(dx, dy);
    if (d < 12) {
      const nxt = pickLandPoint(world);
      w.targetX = nxt.x;
      w.targetY = nxt.y;
    } else {
      const spd = w.kind === 'deer' ? 28 : 21;
      w.vx = (dx / d) * spd;
      w.vy = (dy / d) * spd;
      w.x = clamp(w.x + w.vx * dt, landB.minX, landB.maxX);
      w.y = clamp(w.y + w.vy * dt, landB.minY, landB.maxY);
      w.walkPhase += dt * 9;
    }
  }
  if (world.wildlife.length > 24) {
    world.wildlife = world.wildlife.filter((w) => w.alive);
  }

  // 5. People: Hunting -> Farming -> City Life, Marriages, Families, Aging with Canes & Mortality
  const personById = new Map<number, SimPerson>();
  for (const p of alivePeople) personById.set(p.id, p);

  const eligibleSingles = alivePeople.filter(
    (p) => p.stage === 'adult' && p.spouseId === null && p.sickTimer <= 0
  );
  const aliveWildlife = world.wildlife.filter((w) => w.alive);

  for (const p of alivePeople) {
    if (!p.alive) continue;

    const prevStage = p.stage;
    p.age += yearsPerSec * dt;
    p.stage = stageFromAge(p.age);
    p.roleTag = t < 75 ? 'hunter' : t < 185 ? 'farmer' : 'citizen';

    if (prevStage === 'child' && p.stage === 'adult') {
      p.roamIndependenceTimer = rand(6, 14);
      const farPt = pickLandPoint(world);
      p.targetX = farPt.x;
      p.targetY = farPt.y;
    }

    if (p.age >= p.maxAge) {
      killPerson(world, p, 'age');
      continue;
    }

    if (p.sickTimer > 0) {
      p.sickTimer -= dt;
      const sickDeathChance = inCrisis ? 0.14 + crisisProgress * 0.28 : 0.02;
      if (Math.random() < sickDeathChance * dt) {
        killPerson(world, p, 'sickness');
        continue;
      }
    }

    if (p.reproCooldown > 0) p.reproCooldown -= dt;
    if (p.roamIndependenceTimer > 0) p.roamIndependenceTimer -= dt;

    // Era I Hunting behavior!
    if (t < 95 && p.stage === 'adult' && aliveWildlife.length > 0 && Math.random() < 0.06) {
      let nearestPrey: SimWildlife | null = null;
      let bestPreyDist = 140;
      for (const w of aliveWildlife) {
        if (!w.alive) continue;
        const d = Math.hypot(w.x - p.x, w.y - p.y);
        if (d < bestPreyDist) {
          bestPreyDist = d;
          nearestPrey = w;
        }
      }
      if (nearestPrey) {
        if (bestPreyDist < 14) {
          nearestPrey.alive = false;
          world.huntsTotal += 1;
          pushParticle(world, {
            kind: 'hunt',
            x: nearestPrey.x,
            y: nearestPrey.y - 8,
            vx: rand(-3, 3),
            vy: -14,
            age: 0,
            maxAge: 1.4,
            size: 10,
            text: '🏹',
          });
        } else {
          p.targetX = nearestPrey.x;
          p.targetY = nearestPrey.y;
          p.waitTimer = 0;
        }
      }
    }

    // Marriage seeking across unrelated families
    if (p.stage === 'adult' && p.spouseId === null && p.roamIndependenceTimer <= 0) {
      let bestMatch: SimPerson | null = null;
      let bestDist = Infinity;
      for (const other of eligibleSingles) {
        if (
          !other.alive ||
          other.id === p.id ||
          other.spouseId !== null ||
          other.sex === p.sex ||
          other.birthFamilyId === p.birthFamilyId
        ) {
          continue;
        }
        const d = Math.hypot(other.x - p.x, other.y - p.y);
        if (d < bestDist) {
          bestDist = d;
          bestMatch = other;
        }
      }
      if (!bestMatch && p.age >= 24) {
        for (const other of eligibleSingles) {
          if (!other.alive || other.id === p.id || other.spouseId !== null || other.sex === p.sex) {
            continue;
          }
          const d = Math.hypot(other.x - p.x, other.y - p.y);
          if (d < bestDist) {
            bestDist = d;
            bestMatch = other;
          }
        }
      }
      if (bestMatch) {
        if (bestDist < 18) {
          const newFam = world.nextFamilyId++;
          p.spouseId = bestMatch.id;
          bestMatch.spouseId = p.id;
          p.familyId = newFam;
          bestMatch.familyId = newFam;
          p.reproCooldown = rand(2.5, 6);
          bestMatch.reproCooldown = rand(2.5, 6);
          world.marriagesTotal += 1;

          pushParticle(world, {
            kind: 'heart',
            x: (p.x + bestMatch.x) / 2,
            y: Math.min(p.y, bestMatch.y) - 10,
            vx: rand(-4, 4),
            vy: -16,
            age: 0,
            maxAge: 1.6,
            size: 10,
            text: '♥',
          });

          if (!inCrisis && Math.random() < (t < 240 ? 0.35 : 0.2)) {
            const bKind = chooseInlandBuildingKind(t, pop);
            const built = spawnBuilding(world, bKind, { x: p.x, y: p.y });
            if (built) {
              p.homeId = built.id;
              bestMatch.homeId = built.id;
            }
          }
        } else if (bestDist < 540) {
          p.targetX = bestMatch.x;
          p.targetY = bestMatch.y;
          p.waitTimer = 0;
        }
      }
    }

    // Childbearing across 10-minute growth curve (gentle early -> booming city -> collapses in final minute!)
    if (
      p.sex === 'female' &&
      p.stage === 'adult' &&
      p.age < 47 &&
      p.spouseId !== null &&
      p.reproCooldown <= 0 &&
      world.people.filter((x) => x.alive).length < MAX_ACTIVE_PEOPLE
    ) {
      const maxKids = inCrisis ? 2 : t < 180 ? 4 : 6;
      const fertilityFactor = inCrisis ? Math.max(0.06, 1 - crisisProgress * 0.92) : t < 120 ? 0.65 : 1.05;
      if (p.childrenCount < maxKids && Math.random() < 0.72 * fertilityFactor * dt) {
        p.childrenCount += 1;
        p.reproCooldown = inCrisis ? rand(12, 20) : t < 150 ? rand(6, 11) : rand(4, 8);
        const childSex: PersonSex = Math.random() < 0.5 ? 'male' : 'female';
        const childTarget = pickLandPoint(world);
        world.people.push({
          id: world.nextEntityId++,
          sex: childSex,
          age: 0.5,
          maxAge: rand(64, 86),
          stage: 'child',
          x: clamp(p.x + rand(-10, 10), landB.minX, landB.maxX),
          y: clamp(p.y + rand(-8, 8), landB.minY, landB.maxY),
          vx: 0,
          vy: 0,
          targetX: childTarget.x,
          targetY: childTarget.y,
          waitTimer: rand(0.2, 1),
          walkPhase: rand(0, Math.PI * 2),
          familyId: p.familyId,
          birthFamilyId: p.familyId,
          spouseId: null,
          homeId: p.homeId,
          childrenCount: 0,
          reproCooldown: rand(2.5, 5),
          roamIndependenceTimer: 0,
          sickTimer: 0,
          roleTag: t < 75 ? 'hunter' : t < 185 ? 'farmer' : 'citizen',
          alive: true,
        });
        world.birthsTotal += 1;
      }
    }

    // Organic walking movement on land
    if (p.waitTimer > 0) {
      p.waitTimer -= dt;
      p.vx *= 0.82;
      p.vy *= 0.82;
    } else {
      if (p.spouseId !== null && Math.random() < 0.014) {
        const sp = personById.get(p.spouseId);
        if (sp && sp.alive) {
          p.targetX = clamp(sp.x + rand(-28, 28), landB.minX, landB.maxX);
          p.targetY = clamp(sp.y + rand(-22, 22), landB.minY, landB.maxY);
        }
      } else if (t >= 75 && t < 240 && world.farms.length > 0 && Math.random() < 0.008) {
        // Farmers naturally walk to tend cleared farm plots!
        const f = world.farms[randInt(0, world.farms.length - 1)];
        p.targetX = clamp(f.x + rand(-f.width / 2, f.width / 2), landB.minX, landB.maxX);
        p.targetY = clamp(f.y + rand(-f.height / 2, f.height / 2), landB.minY, landB.maxY);
      }

      const dx = p.targetX - p.x;
      const dy = p.targetY - p.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 10) {
        const nextPt = pickLandPoint(world);
        p.targetX = nextPt.x;
        p.targetY = nextPt.y;
        p.waitTimer = rand(0.3, 1.8);
      } else {
        const baseSpeed = p.stage === 'child' ? 32 : p.stage === 'elder' ? 13.5 : 24;
        const speed = p.sickTimer > 0 ? baseSpeed * 0.5 : baseSpeed;
        p.vx = (dx / dist) * speed;
        p.vy = (dy / dist) * speed;
        p.x = clamp(p.x + p.vx * dt, landB.minX, landB.maxX);
        p.y = clamp(p.y + p.vy * dt, landB.minY, landB.maxY);
        p.walkPhase += dt * (p.stage === 'elder' ? 4.8 : p.stage === 'child' ? 10.5 : 8.2);
      }
    }
  }

  // 6. Sickness & Accidents (rare before 9:00; severe Malthusian crisis wave in final 1 minute!)
  world.sicknessCooldown -= dt;
  if (world.sicknessCooldown <= 0 && alivePeople.length > 5) {
    const victims = inCrisis ? randInt(3, Math.max(4, Math.floor(5 + crisisProgress * 12))) : 1;
    for (let i = 0; i < victims; i++) {
      const target = alivePeople[randInt(0, alivePeople.length - 1)];
      if (target && target.alive && target.sickTimer <= 0) {
        target.sickTimer = inCrisis ? rand(3.5, 8) : rand(5, 10);
        if (inCrisis && Math.random() < 0.45) {
          pushParticle(world, {
            kind: 'crisis_alert',
            x: target.x,
            y: target.y - 12,
            vx: 0,
            vy: -10,
            age: 0,
            maxAge: 1.4,
            size: 9,
            text: Math.random() < 0.5 ? '💧' : '☁',
          });
        }
      }
    }
    world.sicknessCooldown = inCrisis
      ? clamp(2.4 - crisisProgress * 2.0, 0.3, 2.4)
      : rand(16, 28);
  }

  world.accidentCooldown -= dt;
  if (world.accidentCooldown <= 0 && alivePeople.length > 8) {
    const target = alivePeople[randInt(0, alivePeople.length - 1)];
    if (target && target.alive) {
      killPerson(world, target, 'accident');
    }
    world.accidentCooldown = inCrisis
      ? clamp(3.0 - crisisProgress * 2.3, 0.4, 3.0)
      : rand(28, 46);
  }

  if (world.people.length > MAX_ACTIVE_PEOPLE + 40) {
    world.people = world.people.filter((p) => p.alive);
  }

  // 7. Particles update
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const pt = world.particles[i];
    pt.age += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    if (pt.kind === 'smoke') pt.size += dt * 3.4;
    if (pt.age >= pt.maxAge) world.particles.splice(i, 1);
  }
}

export function fastForwardWorldTo(
  width: number,
  height: number,
  targetSec: number
): MalthusianWorldState {
  const world = createMalthusianWorld(width, height);
  const clampedTarget = clamp(targetSec, 0, TOTAL_SCREENSAVER_SEC);
  const stepSize = 0.1;
  const steps = Math.floor(clampedTarget / stepSize);
  for (let i = 0; i < steps; i++) {
    stepMalthusianWorld(world, stepSize);
  }
  return world;
}

export function getMalthusianStats(world: MalthusianWorldState): MalthusianSimStats {
  let maleCount = 0;
  let femaleCount = 0;
  let childCount = 0;
  let adultCount = 0;
  let elderCount = 0;
  for (const p of world.people) {
    if (!p.alive) continue;
    if (p.sex === 'male') maleCount += 1;
    else femaleCount += 1;
    if (p.stage === 'child') childCount += 1;
    else if (p.stage === 'adult') adultCount += 1;
    else elderCount += 1;
  }

  let factoriesCount = 0;
  let resortsCount = 0;
  let portsCount = 0;
  let airportsCount = 0;
  for (const b of world.buildings) {
    if (b.kind === 'factory') factoriesCount += 1;
    else if (b.kind === 'resort') resortsCount += 1;
    else if (b.kind === 'port') portsCount += 1;
    else if (b.kind === 'airport') airportsCount += 1;
  }

  const treesRemaining = world.vegetation.filter((v) => !v.cleared && v.vitality > 0.12).length;
  const avgPoll =
    world.rivers.length > 0
      ? world.rivers.reduce((sum, r) => sum + r.pollution, 0) / world.rivers.length
      : 0;
  const era = getSimEra(world.elapsedSec);

  return {
    elapsedSec: world.elapsedSec,
    durationSec: world.durationSec,
    eraId: era.id,
    eraLabel: era.label,
    coastSide: world.coastSide,
    population: maleCount + femaleCount,
    peakPopulation: world.peakPopulation,
    maleCount,
    femaleCount,
    childCount,
    adultCount,
    elderCount,
    marriagesTotal: world.marriagesTotal,
    birthsTotal: world.birthsTotal,
    deathsTotal: world.deathsTotal,
    deathsByAge: world.deathsByAge,
    deathsBySickness: world.deathsBySickness,
    deathsByAccident: world.deathsByAccident,
    huntsTotal: world.huntsTotal,
    farmsCount: world.farms.filter((f) => !f.abandoned).length,
    buildingsCount: world.buildings.length,
    factoriesCount,
    resortsCount,
    portsCount,
    airportsCount,
    treesRemaining,
    waterLevel: Math.round(world.waterLevel),
    vegetationLevel: Math.round(world.vegetationLevel),
    airQuality: Math.round(world.airQuality),
    riverPollutionPct: Math.round(avgPoll * 100),
  };
}
