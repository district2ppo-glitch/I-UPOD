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
  | 'collapse'
  | 'nature_reclaims';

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
  assignedFarmId: number | null;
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
  maxWidth: number;
  maxHeight: number;
  cropTone: number; // 0=lush rice green, 1=golden harvest
  growthProgress: number; // 0..1
  replacedByCity: boolean;
  workPulse: number;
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
  decay: number; // 0 = intact, 0..1 = cracking, mossy, collapsing into ruins!
  decayRate: number;
  riverIndex?: number;
  coastSide?: CoastSide;
}

export interface SimVegetation {
  id: number;
  x: number;
  y: number;
  size: number;
  kind: 'tree' | 'pine' | 'bush';
  vitality: number; // 0..1
  threshold: number;
  cleared: boolean;
  reclaimDelay: number; // 0..1 stagger for nature reclaiming ruins in Era VII
}

export interface SimRiver {
  id: number;
  points: Array<{ xFrac: number; yFrac: number }>;
  pollution: number; // 0 (crystal blue) -> 1 (toxic industrial brown) -> clears again in reclaim!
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
  kind: 'heart' | 'smoke' | 'contrail' | 'memorial' | 'crisis_alert' | 'hunt' | 'farm_work' | 'leaf';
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
  farmsConvertedCount: number;
  buildingsCount: number;
  rottingBuildingsCount: number;
  factoriesCount: number;
  resortsCount: number;
  portsCount: number;
  airportsCount: number;
  treesRemaining: number;
  waterLevel: number;
  vegetationLevel: number;
  airQuality: number;
  riverPollutionPct: number;
}

export interface MalthusianWorldState {
  width: number;
  height: number;
  elapsedSec: number;
  durationSec: number;
  collapseStartSec: number; // 515s (8:35) -> people die rapidly
  reclaimStartSec: number; // 556s (9:16) -> buildings rot & dense forest reclaims the screen!
  coastSide: CoastSide;
  seaDepthFrac: number;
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
  farmsConvertedCount: number;
  farmSpawnCooldown: number;
  farmConvertCooldown: number;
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
export const COLLAPSE_START_SEC = 515; // 8:35 -> crisis & population collapse
export const RECLAIM_START_SEC = 556; // 9:16 -> ruins rot & forest reclaims screen!

const MAX_ACTIVE_PEOPLE = 290;
const MAX_BUILDINGS = 148; // Very dense city!
const MAX_FARMS = 24;
const MAX_SHIPS = 7;
const MAX_AIRCRAFT = 10;
const MAX_PARTICLES = 130;

export const ERA_JUMP_POINTS: Array<{ id: SimEraId; shortLabel: string; sec: number }> = [
  { id: 'hunter_gatherers', shortLabel: 'Forest', sec: 6 },
  { id: 'agriculture_clearing', shortLabel: 'Farm', sec: 115 },
  { id: 'coastal_towns', shortLabel: 'Coast', sec: 215 },
  { id: 'industrial_airports', shortLabel: 'Industry', sec: 330 },
  { id: 'megacity_boom', shortLabel: 'Megacity', sec: 465 },
  { id: 'collapse', shortLabel: 'Collapse', sec: 530 },
  { id: 'nature_reclaims', shortLabel: 'Reclaim', sec: 576 },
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

export function getLandBounds(
  world: Pick<MalthusianWorldState, 'width' | 'height' | 'coastSide' | 'seaDepthFrac'>
) {
  const { width, height, coastSide, seaDepthFrac } = world;
  const topPad = Math.max(88, height * 0.13);
  if (coastSide === 'bottom') {
    return {
      minX: Math.max(20, width * 0.025),
      maxX: Math.max(120, width * 0.975),
      minY: topPad,
      maxY: Math.max(topPad + 90, height * (1 - seaDepthFrac) - 16),
    };
  }
  if (coastSide === 'left') {
    return {
      minX: Math.max(80, width * seaDepthFrac + 20),
      maxX: Math.max(160, width * 0.975),
      minY: topPad,
      maxY: Math.max(topPad + 90, height * 0.94),
    };
  }
  return {
    minX: Math.max(20, width * 0.025),
    maxX: Math.max(120, width * (1 - seaDepthFrac) - 20),
    minY: topPad,
    maxY: Math.max(topPad + 90, height * 0.94),
  };
}

function pickLandPoint(
  world: Pick<MalthusianWorldState, 'width' | 'height' | 'coastSide' | 'seaDepthFrac'>
): { x: number; y: number } {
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
      x: rand(width * 0.06, width * 0.94),
      y: height * (1 - seaDepthFrac) - rand(2, 12),
    };
  }
  if (coastSide === 'left') {
    return {
      x: width * seaDepthFrac + rand(6, 16),
      y: rand(height * 0.18, height * 0.88),
    };
  }
  return {
    x: width * (1 - seaDepthFrac) - rand(6, 16),
    y: rand(height * 0.18, height * 0.88),
  };
}

function pickRiverbankPoint(world: MalthusianWorldState): {
  x: number;
  y: number;
  riverIndex: number;
} {
  if (world.rivers.length === 0) {
    const pt = pickLandPoint(world);
    return { ...pt, riverIndex: 0 };
  }
  const riverIndex = randInt(0, world.rivers.length - 1);
  const river = world.rivers[riverIndex];
  const segIdx = randInt(1, Math.max(1, river.points.length - 2));
  const pt = river.points[segIdx];
  const b = getLandBounds(world);
  const offset = (Math.random() < 0.5 ? -1 : 1) * rand(16, 28);
  const isHorizontalCoast = world.coastSide === 'bottom';
  return {
    x: clamp(
      pt.xFrac * world.width + (isHorizontalCoast ? offset : rand(-14, 14)),
      b.minX + 14,
      b.maxX - 14
    ),
    y: clamp(
      pt.yFrac * world.height + (isHorizontalCoast ? rand(-14, 14) : offset),
      b.minY + 14,
      b.maxY - 14
    ),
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
  const riverCount = Math.random() < 0.72 ? 2 : 1;
  const rivers: SimRiver[] = [];
  const segs = 8;

  for (let r = 0; r < riverCount; r++) {
    const points: Array<{ xFrac: number; yFrac: number }> = [];
    if (coastSide === 'bottom') {
      const startX =
        riverCount === 1 ? rand(0.28, 0.72) : r === 0 ? rand(0.18, 0.4) : rand(0.6, 0.84);
      const drift = rand(-0.1, 0.1);
      const freq = rand(1.4, 2.4);
      const phase = rand(0, Math.PI * 2);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const yFrac = 0.12 + t * (1 - seaDepthFrac - 0.1);
        const xFrac = clamp(
          startX + drift * t + Math.sin(t * Math.PI * freq + phase) * 0.055,
          0.07,
          0.93
        );
        points.push({ xFrac, yFrac });
      }
    } else if (coastSide === 'left') {
      const startY =
        riverCount === 1 ? rand(0.32, 0.72) : r === 0 ? rand(0.24, 0.46) : rand(0.58, 0.82);
      const drift = rand(-0.08, 0.08);
      const freq = rand(1.4, 2.3);
      const phase = rand(0, Math.PI * 2);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const xFrac = 0.97 - t * (0.97 - seaDepthFrac + 0.02);
        const yFrac = clamp(
          startY + drift * t + Math.sin(t * Math.PI * freq + phase) * 0.06,
          0.16,
          0.9
        );
        points.push({ xFrac, yFrac });
      }
    } else {
      const startY =
        riverCount === 1 ? rand(0.32, 0.72) : r === 0 ? rand(0.24, 0.46) : rand(0.58, 0.82);
      const drift = rand(-0.08, 0.08);
      const freq = rand(1.4, 2.3);
      const phase = rand(0, Math.PI * 2);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const xFrac = 0.03 + t * (1 - seaDepthFrac - 0.01);
        const yFrac = clamp(
          startY + drift * t + Math.sin(t * Math.PI * freq + phase) * 0.06,
          0.16,
          0.9
        );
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
  const seaDepthFrac = rand(0.17, 0.2);
  const coastWaveOffsets = Array.from({ length: 11 }, () => rand(-12, 12));

  const rivers = generateRivers(coastSide, seaDepthFrac);
  let nextEntityId = 1;
  let nextFamilyId = 1;

  const tempGeo = { width: safeW, height: safeH, coastSide, seaDepthFrac };
  const b = getLandBounds(tempGeo);

  // DENSE, lush forest blanketing the landmass (~250 stratified trees, pines & bushes!)
  const vegetation: SimVegetation[] = [];
  const cols = 20;
  const rows = 13;
  const cellW = (b.maxX - b.minX) / cols;
  const cellH = (b.maxY - b.minY) / rows;
  const vegKinds: SimVegetation['kind'][] = ['tree', 'pine', 'tree', 'bush'];
  let vIdx = 0;
  const totalGrid = cols * rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = clamp(b.minX + (c + 0.5) * cellW + rand(-cellW * 0.45, cellW * 0.45), b.minX, b.maxX);
      const y = clamp(b.minY + (r + 0.5) * cellH + rand(-cellH * 0.45, cellH * 0.45), b.minY, b.maxY);
      vegetation.push({
        id: nextEntityId++,
        x,
        y,
        size: rand(9, 16.5),
        kind: vegKinds[randInt(0, vegKinds.length - 1)],
        vitality: 1,
        threshold: clamp((vIdx / totalGrid) * 88 + rand(-4, 4), 2, 94),
        cleared: false,
        reclaimDelay: rand(0.02, 0.85),
      });
      vIdx++;
    }
  }

  // Wild animals roaming the dense forest
  const wildlife: SimWildlife[] = [];
  for (let i = 0; i < 14; i++) {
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

  // Crisp wind ribbons
  const windRibbons: SimWindRibbon[] = [];
  for (let i = 0; i < 30; i++) {
    windRibbons.push({
      id: nextEntityId++,
      x: rand(0, safeW),
      y: rand(safeH * 0.08, safeH * 0.88),
      length: rand(44, 118),
      speed: rand(20, 50),
      amp: rand(3, 9),
      phase: rand(0, Math.PI * 2),
    });
  }

  // Small pioneer hunter band (8–11 people)
  const startCount = randInt(8, 11);
  const campX = rand(b.minX + (b.maxX - b.minX) * 0.25, b.minX + (b.maxX - b.minX) * 0.75);
  const campY = rand(b.minY + (b.maxY - b.minY) * 0.25, b.minY + (b.maxY - b.minY) * 0.72);
  const people: SimPerson[] = [];

  for (let i = 0; i < startCount; i++) {
    const sex: PersonSex = i % 2 === 0 ? 'male' : 'female';
    const age = rand(18, 29);
    const fam = nextFamilyId++;
    const x = clamp(campX + rand(-65, 65), b.minX, b.maxX);
    const y = clamp(campY + rand(-48, 48), b.minY, b.maxY);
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
      assignedFarmId: null,
      childrenCount: 0,
      reproCooldown: rand(3, 7),
      roamIndependenceTimer: 0,
      sickTimer: 0,
      roleTag: 'hunter',
      alive: true,
    });
  }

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
      decay: 0,
      decayRate: rand(0.75, 1.25),
    },
  ];

  const world: MalthusianWorldState = {
    width: safeW,
    height: safeH,
    elapsedSec: 0,
    durationSec: TOTAL_SCREENSAVER_SEC,
    collapseStartSec: COLLAPSE_START_SEC,
    reclaimStartSec: RECLAIM_START_SEC,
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
    farmsConvertedCount: 0,
    farmSpawnCooldown: rand(1, 3),
    farmConvertCooldown: rand(2, 5),
    buildingSpawnCooldown: rand(10, 16),
    coastSpawnCooldown: rand(1, 4),
    factorySpawnCooldown: rand(1, 4),
    airportSpawnCooldown: rand(2, 6),
    shipSpawnCooldown: rand(1, 4),
    aircraftSpawnCooldown: rand(2, 6),
    wildlifeSpawnCooldown: rand(8, 14),
    accidentCooldown: rand(26, 44),
    sicknessCooldown: rand(20, 34),
  };

  clearTreesAround(world, buildings[0].x, buildings[0].y, 20);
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
    bld.x = clamp(bld.x * sx, 20, newW - 20);
    bld.y = clamp(bld.y * sy, 90, newH - 20);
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
  let x = rand(b.minX + 36, b.maxX - 36);
  let y = rand(b.minY + 28, b.maxY - 28);

  for (let attempt = 0; attempt < 8; attempt++) {
    const cx = rand(b.minX + 36, b.maxX - 36);
    const cy = rand(b.minY + 28, b.maxY - 28);
    const overlap = world.farms.some(
      (f) => !f.replacedByCity && Math.hypot(f.x - cx, f.y - cy) < 54
    );
    if (!overlap) {
      x = cx;
      y = cy;
      break;
    }
  }

  const startW = rand(36, 46);
  const startH = rand(24, 30);
  const maxWidth = rand(66, 94); // Farms visibly EXPAND outward!
  const maxHeight = rand(42, 58);

  world.farms.push({
    id: world.nextEntityId++,
    x,
    y,
    width: startW,
    height: startH,
    maxWidth,
    maxHeight,
    cropTone: Math.random(),
    growthProgress: 0.15,
    replacedByCity: false,
    workPulse: rand(0, Math.PI * 2),
  });
  clearTreesAround(world, x, y, Math.max(startW, startH) * 0.72);
}

function spawnBuilding(
  world: MalthusianWorldState,
  kind: BuildingKind,
  hint?: { x?: number; y?: number; riverIndex?: number; tightPack?: boolean }
): SimBuilding | null {
  if (world.buildings.length >= MAX_BUILDINGS) return null;
  const b = getLandBounds(world);
  let x = hint?.x ?? rand(b.minX + 20, b.maxX - 20);
  let y = hint?.y ?? rand(b.minY + 18, b.maxY - 18);
  let riverIndex = hint?.riverIndex;

  if (kind === 'resort' || kind === 'port') {
    const cp = pickCoastPoint(world);
    x = cp.x;
    y = cp.y;
    for (let attempt = 0; attempt < 7; attempt++) {
      const cand = pickCoastPoint(world);
      const tooClose = world.buildings.some(
        (o) => (o.kind === 'resort' || o.kind === 'port') && Math.hypot(o.x - cand.x, o.y - cand.y) < 48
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
      const tooClose = world.buildings.some((o) => Math.hypot(o.x - cand.x, o.y - cand.y) < 32);
      if (!tooClose) {
        x = cand.x;
        y = cand.y;
        riverIndex = cand.riverIndex;
        break;
      }
    }
  } else {
    const minGap = kind === 'airport' ? 76 : hint?.tightPack ? 18 : 24;
    for (let attempt = 0; attempt < 9; attempt++) {
      const cx = clamp(
        (hint?.x ?? rand(b.minX + 18, b.maxX - 18)) + rand(-48, 48),
        b.minX + 16,
        b.maxX - 16
      );
      const cy = clamp(
        (hint?.y ?? rand(b.minY + 18, b.maxY - 18)) + rand(-40, 40),
        b.minY + 16,
        b.maxY - 16
      );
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
    width = rand(19, 24);
    height = rand(17, 21);
  } else if (kind === 'apartment') {
    width = rand(23, 30);
    height = rand(30, 44);
    floors = randInt(3, 5);
  } else if (kind === 'factory') {
    width = rand(32, 40);
    height = rand(24, 30);
    floors = 2;
  } else if (kind === 'skyscraper') {
    width = rand(22, 30);
    height = rand(52, 82);
    floors = randInt(6, 11);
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
    decay: 0,
    decayRate: rand(0.75, 1.3),
    riverIndex,
    coastSide: kind === 'resort' || kind === 'port' ? world.coastSide : undefined,
  };
  world.buildings.push(building);
  clearTreesAround(world, x, y, Math.max(width, height) * 1.08);
  return building;
}

function chooseInlandBuildingKind(t: number, pop: number): BuildingKind {
  if (t < 90) return 'hut';
  if (t < 195) return Math.random() < 0.72 ? 'house' : 'hut';
  if (t < 305) return Math.random() < 0.45 ? 'house' : 'apartment';
  if (t < 405) {
    const r = Math.random();
    if (r < 0.42) return 'apartment';
    if (r < 0.78) return 'skyscraper';
    return 'house';
  }
  return Math.random() < (pop > 80 ? 0.68 : 0.55) ? 'skyscraper' : 'apartment';
}

function spawnSeaShip(world: MalthusianWorldState, t: number): void {
  if (world.ships.length >= MAX_SHIPS) return;
  const kind: ShipKind = t >= 250 && Math.random() < 0.58 ? 'cargo' : 'sailboat';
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
  const airports = world.buildings.filter((b) => b.kind === 'airport' && b.decay < 0.2);
  const kind: AircraftKind =
    airports.length > 0 && Math.random() < 0.65 ? 'plane' : 'helicopter';

  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;

  if (kind === 'plane' && airports.length > 0 && Math.random() < 0.72) {
    const ap = airports[randInt(0, airports.length - 1)];
    const goRight = Math.random() < 0.5;
    x = ap.x;
    y = ap.y - 6;
    vx = (goRight ? 1 : -1) * rand(76, 112);
    vy = rand(-18, -8);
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
    maxAge: 1.9,
    size: 9,
    text: cause === 'accident' ? '!' : cause === 'sickness' ? '+' : '†',
  });
}

export function getSimEra(elapsedSec: number): { id: SimEraId; label: string } {
  if (elapsedSec < 70) return { id: 'hunter_gatherers', label: 'Era I · Dense Forest & Hunters' };
  if (elapsedSec < 165) return { id: 'agriculture_clearing', label: 'Era II · Expanding Farmlands' };
  if (elapsedSec < 270) return { id: 'coastal_towns', label: 'Era III · Towns, Resorts & Ports' };
  if (elapsedSec < 390) return { id: 'industrial_airports', label: 'Era IV · Factories & Airports' };
  if (elapsedSec < COLLAPSE_START_SEC) return { id: 'megacity_boom', label: 'Era V · Dense Megacity' };
  if (elapsedSec < RECLAIM_START_SEC) return { id: 'collapse', label: 'Era VI · Collapse & Silence' };
  return { id: 'nature_reclaims', label: 'Era VII · Ruins & Nature Reclaims' };
}

export function stepMalthusianWorld(world: MalthusianWorldState, rawDt: number): void {
  const dt = clamp(rawDt, 0.001, 0.12);
  world.elapsedSec = Math.min(world.durationSec, world.elapsedSec + dt);
  const t = world.elapsedSec;

  const inCollapse = t >= world.collapseStartSec && t < world.reclaimStartSec;
  const inReclaim = t >= world.reclaimStartSec;
  const collapseProgress =
    t >= world.collapseStartSec
      ? clamp((t - world.collapseStartSec) / (world.reclaimStartSec - world.collapseStartSec), 0, 1)
      : 0;
  const reclaimProgress = inReclaim
    ? clamp((t - world.reclaimStartSec) / (world.durationSec - world.reclaimStartSec), 0, 1)
    : 0;

  const yearsPerSec = 0.24;
  const alivePeople = world.people.filter((p) => p.alive);
  const pop = alivePeople.length;
  if (pop > world.peakPopulation) world.peakPopulation = pop;

  // Guard against early pioneer extinction
  if (!inCollapse && !inReclaim && pop < 7 && t < 230 && Math.random() < 0.3 * dt) {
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
      assignedFarmId: null,
      childrenCount: 0,
      reproCooldown: rand(2, 4),
      roamIndependenceTimer: 0,
      sickTimer: 0,
      roleTag: t < 70 ? 'hunter' : t < 210 ? 'farmer' : 'citizen',
      alive: true,
    });
  }

  // 1. Era II: Clear forest for working Farmlands, and EXPAND those farmlands outward!
  if (t >= 70 && t < 275) {
    world.farmSpawnCooldown -= dt;
    if (world.farmSpawnCooldown <= 0 && world.farms.length < MAX_FARMS) {
      spawnFarmPlot(world);
      world.farmSpawnCooldown = t < 175 ? rand(5.5, 10) : rand(10, 16);
    }
  }
  for (const f of world.farms) {
    if (f.replacedByCity) continue;
    if (f.growthProgress < 1) {
      f.growthProgress = Math.min(1, f.growthProgress + dt * 0.45);
    }
    f.workPulse += dt * 2.5;
    // During Era II & early Era III, existing farmlands expand outward & clear neighboring trees!
    if (t >= 95 && t < 285 && (f.width < f.maxWidth || f.height < f.maxHeight)) {
      f.width = Math.min(f.maxWidth, f.width + dt * 0.42);
      f.height = Math.min(f.maxHeight, f.height + dt * 0.26);
      if (Math.random() < 0.08 * dt) {
        clearTreesAround(world, f.x, f.y, Math.max(f.width, f.height) * 0.65);
      }
    }
  }

  // Era III–V: Farmlands progressively REPLACED by urban buildings (houses, apartments, skyscrapers)!
  if (t >= 230 && !inCollapse && !inReclaim) {
    world.farmConvertCooldown -= dt;
    const activeFarms = world.farms.filter((f) => !f.replacedByCity);
    if (world.farmConvertCooldown <= 0 && activeFarms.length > 0) {
      const targetFarm = activeFarms[randInt(0, activeFarms.length - 1)];
      targetFarm.replacedByCity = true;
      world.farmsConvertedCount += 1;
      // Erect 2–3 dense urban buildings directly over the former farmland!
      const bCount = t > 360 ? 3 : 2;
      for (let k = 0; k < bCount; k++) {
        const bKind: BuildingKind =
          t > 380
            ? Math.random() < 0.65
              ? 'skyscraper'
              : 'apartment'
            : Math.random() < 0.55
            ? 'apartment'
            : 'house';
        spawnBuilding(world, bKind, {
          x: targetFarm.x + rand(-targetFarm.width * 0.35, targetFarm.width * 0.35),
          y: targetFarm.y + rand(-targetFarm.height * 0.3, targetFarm.height * 0.3),
          tightPack: true,
        });
      }
      world.farmConvertCooldown = t > 380 ? rand(6, 11) : rand(11, 18);
    }
  }

  // Era III+: Coastal Resorts & Ports
  if (t >= 165 && !inCollapse && !inReclaim) {
    world.coastSpawnCooldown -= dt;
    const coastalCount = world.buildings.filter(
      (b) => b.kind === 'resort' || b.kind === 'port'
    ).length;
    if (world.coastSpawnCooldown <= 0 && coastalCount < 12) {
      spawnBuilding(world, Math.random() < 0.52 ? 'resort' : 'port');
      world.coastSpawnCooldown = rand(18, 30);
    }
  }

  // Ships on Sea (stop spawning once society collapses)
  if (t >= 175 && !inCollapse && !inReclaim) {
    world.shipSpawnCooldown -= dt;
    if (world.shipSpawnCooldown <= 0 && world.ships.length < MAX_SHIPS) {
      spawnSeaShip(world, t);
      world.shipSpawnCooldown = t > 330 ? rand(9, 16) : rand(16, 26);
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

  // Era IV+: Riverside Factories -> visibly discolor rivers!
  if (t >= 270 && !inCollapse && !inReclaim) {
    world.factorySpawnCooldown -= dt;
    const facCount = world.buildings.filter((b) => b.kind === 'factory').length;
    if (world.factorySpawnCooldown <= 0 && facCount < 16) {
      spawnBuilding(world, 'factory');
      world.factorySpawnCooldown = t > 390 ? rand(11, 18) : rand(14, 22);
    }
  }

  // Era IV+: Airports
  if (t >= 285 && !inCollapse && !inReclaim) {
    world.airportSpawnCooldown -= dt;
    const apCount = world.buildings.filter((b) => b.kind === 'airport').length;
    if (world.airportSpawnCooldown <= 0 && apCount < 2) {
      spawnBuilding(world, 'airport');
      world.airportSpawnCooldown = rand(85, 115);
    }
  }

  // VERY DENSE MEGACITY urbanization (Era III -> Era V)
  if (!inCollapse && !inReclaim) {
    world.buildingSpawnCooldown -= dt;
    const desiredInland = Math.min(
      MAX_BUILDINGS - 18,
      Math.max(2, Math.floor(pop * 0.42) + Math.floor(t / 7))
    );
    const inlandCount = world.buildings.filter(
      (b) => !['resort', 'port', 'factory', 'airport'].includes(b.kind)
    ).length;
    if (world.buildingSpawnCooldown <= 0 && inlandCount < desiredInland) {
      const kind = chooseInlandBuildingKind(t, pop);
      spawnBuilding(world, kind, { tightPack: t >= 360 });
      world.buildingSpawnCooldown =
        t < 165 ? rand(10, 16) : t < 310 ? rand(4.5, 8) : t < 410 ? rand(2.2, 4.2) : rand(1.1, 2.3);
    }
  }

  // Building animation, smoke (stops during Reclaim!), and ROT / DECAY during Era VI–VII!
  for (const b of world.buildings) {
    if (b.scaleProgress < 1) b.scaleProgress = Math.min(1, b.scaleProgress + dt * 2.4);

    if (inReclaim) {
      // Buildings visibly rot, crack, grow moss, and sink into nature!
      b.decay = Math.min(1, b.decay + dt * 0.026 * b.decayRate);
    } else if (inCollapse && collapseProgress > 0.65) {
      b.decay = Math.min(0.28, b.decay + dt * 0.014 * b.decayRate);
    }

    if (b.kind === 'factory' && !inReclaim && b.decay < 0.25) {
      b.smokeTimer -= dt;
      if (b.smokeTimer <= 0) {
        b.smokeTimer = inCollapse ? rand(0.35, 0.65) : rand(0.55, 1.1);
        pushParticle(world, {
          kind: 'smoke',
          x: b.x + b.width * 0.28,
          y: b.y - b.height * 0.95,
          vx: rand(12, 24),
          vy: rand(-20, -10),
          age: 0,
          maxAge: inCollapse ? 3.2 : 2.2,
          size: rand(3.5, 6.5),
        });
      }
    }
  }

  // Planes & Helicopters (stop spawning during collapse/reclaim)
  if (t >= 295 && !inCollapse && !inReclaim) {
    world.aircraftSpawnCooldown -= dt;
    if (world.aircraftSpawnCooldown <= 0 && world.aircraft.length < MAX_AIRCRAFT) {
      spawnAircraft(world);
      world.aircraftSpawnCooldown = t > 410 ? rand(4.5, 9) : rand(9, 15);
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

  // 2. River Pollution, Environmental Collapse & NATURE RECLAMATION!
  const factories = world.buildings.filter((b) => b.kind === 'factory');
  const skyscrapers = world.buildings.filter((b) => b.kind === 'skyscraper').length;

  for (let rIdx = 0; rIdx < world.rivers.length; rIdx++) {
    const river = world.rivers[rIdx];
    if (inReclaim) {
      // As factories fall silent & rot, nature slowly cleanses the rivers back to pure blue!
      const targetClean = clamp(1 - reclaimProgress * 0.85, 0.08, 1);
      river.pollution += (targetClean - river.pollution) * Math.min(1, dt * 1.1);
    } else {
      const riverFactories = factories.filter((f) => (f.riverIndex ?? 0) === rIdx).length;
      const targetPoll = clamp(
        riverFactories * 0.17 + factories.length * 0.035 + (inCollapse ? collapseProgress * 0.45 : 0),
        0,
        1
      );
      river.pollution += (targetPoll - river.pollution) * Math.min(1, dt * 0.9);
    }
  }

  const avgRiverPoll =
    world.rivers.length > 0
      ? world.rivers.reduce((s, r) => s + r.pollution, 0) / world.rivers.length
      : 0;

  if (inReclaim) {
    // NATURE RECLAIMS THE SCREEN!! Forest surges back over rotting ruins, water & air recover!
    const targetWater = 8 + reclaimProgress * 76;
    const targetVeg = 4 + reclaimProgress * 92;
    const targetAir = 8 + reclaimProgress * 84;
    world.waterLevel += (targetWater - world.waterLevel) * Math.min(1, dt * 1.6);
    world.vegetationLevel += (targetVeg - world.vegetationLevel) * Math.min(1, dt * 1.8);
    world.airQuality += (targetAir - world.airQuality) * Math.min(1, dt * 1.7);

    // Every previously cleared forest tree sprouts right back across the crumbling city!
    for (const v of world.vegetation) {
      if (reclaimProgress >= v.reclaimDelay * 0.82) {
        v.cleared = false;
        const growTarget = clamp((reclaimProgress - v.reclaimDelay * 0.82) / 0.28, 0.15, 1);
        v.vitality += (growTarget - v.vitality) * Math.min(1, dt * 2.6);
      }
    }

    // Drifting fresh green leaves in the breeze as forest consumes ruins
    if (Math.random() < 1.8 * dt) {
      const pt = pickLandPoint(world);
      pushParticle(world, {
        kind: 'leaf',
        x: pt.x,
        y: pt.y,
        vx: rand(12, 28),
        vy: rand(-8, 8),
        age: 0,
        maxAge: 2.2,
        size: 3,
      });
    }
  } else {
    const preCollapseFrac = clamp(t / world.collapseStartSec, 0, 1);
    const popPressure = clamp(pop / 220, 0, 1.25);
    const indPressure = clamp((factories.length * 2.4 + skyscrapers * 0.7) / 48, 0, 1.3);
    const unclearedTrees = world.vegetation.filter((v) => !v.cleared).length;
    const clearedRatio = unclearedTrees / Math.max(1, world.vegetation.length);

    let targetWater = 100 - preCollapseFrac * 38 - avgRiverPoll * 24 - popPressure * 12;
    let targetVeg = Math.min(100 * clearedRatio + 8, 100 - preCollapseFrac * 62 - indPressure * 18);
    let targetAir = 100 - preCollapseFrac * 34 - indPressure * 28 - avgRiverPoll * 12;

    if (inCollapse) {
      targetWater = Math.min(targetWater, 32 * (1 - collapseProgress * 0.85) + 5);
      targetVeg = Math.min(targetVeg, 16 * (1 - collapseProgress * 0.85) + 2);
      targetAir = Math.min(targetAir, 32 * (1 - collapseProgress * 0.84) + 5);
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
  }

  // 3. Wind ribbons drift
  const windBoost = inCollapse ? 1 + collapseProgress * 0.7 : 1;
  for (const w of world.windRibbons) {
    w.x += w.speed * windBoost * dt;
    w.phase += dt * (1.8 + (inCollapse ? collapseProgress : 0));
    if (w.x - w.length > world.width + 20) {
      w.x = -w.length - rand(10, 80);
      w.y = rand(world.height * 0.08, world.height * 0.88);
    }
  }

  // 4. Wildlife (roams forest in Era I–II, AND returns gently when nature reclaims the ruins in Era VII!)
  const landB = getLandBounds(world);
  if (t < 150 || (inReclaim && reclaimProgress > 0.35)) {
    world.wildlifeSpawnCooldown -= dt;
    const aliveWild = world.wildlife.filter((w) => w.alive).length;
    if (world.wildlifeSpawnCooldown <= 0 && aliveWild < (inReclaim ? 8 : 11)) {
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
      world.wildlifeSpawnCooldown = inReclaim ? rand(3.5, 6.5) : rand(10, 18);
    }
  }
  for (const w of world.wildlife) {
    if (!w.alive) continue;
    if (t > 240 && !inReclaim && Math.random() < 0.06 * dt) {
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

  // 5. People: Hunting -> Active Farm Work -> Megacity Life -> Collapse Extinction!
  const personById = new Map<number, SimPerson>();
  for (const p of alivePeople) personById.set(p.id, p);

  const eligibleSingles = alivePeople.filter(
    (p) => p.stage === 'adult' && p.spouseId === null && p.sickTimer <= 0
  );
  const aliveWildlife = world.wildlife.filter((w) => w.alive);
  const activeFarms = world.farms.filter((f) => !f.replacedByCity);

  for (const p of alivePeople) {
    if (!p.alive) continue;

    const prevStage = p.stage;
    p.age += yearsPerSec * dt;
    p.stage = stageFromAge(p.age);
    p.roleTag = t < 70 ? 'hunter' : t < 245 && activeFarms.length > 0 ? 'farmer' : 'citizen';

    if (prevStage === 'child' && p.stage === 'adult') {
      p.roamIndependenceTimer = rand(6, 13);
      const farPt = pickLandPoint(world);
      p.targetX = farPt.x;
      p.targetY = farPt.y;
    }

    if (p.age >= p.maxAge) {
      killPerson(world, p, 'age');
      continue;
    }

    // Severe Collapse & Reclaim die-off so population empties out before nature consumes the ruins!
    if (inCollapse || inReclaim) {
      const dieOffRate = inReclaim
        ? 0.35 // remaining stragglers perish quickly as city empties
        : 0.04 + collapseProgress * 0.17;
      if (Math.random() < dieOffRate * dt) {
        killPerson(world, p, Math.random() < 0.78 ? 'sickness' : 'accident');
        continue;
      }
    }

    if (p.sickTimer > 0) {
      p.sickTimer -= dt;
      const sickDeath = inCollapse ? 0.18 + collapseProgress * 0.32 : 0.02;
      if (Math.random() < sickDeath * dt) {
        killPerson(world, p, 'sickness');
        continue;
      }
    }

    if (p.reproCooldown > 0) p.reproCooldown -= dt;
    if (p.roamIndependenceTimer > 0) p.roamIndependenceTimer -= dt;

    // Era I Hunting
    if (t < 85 && p.stage === 'adult' && aliveWildlife.length > 0 && Math.random() < 0.06) {
      let nearestPrey: SimWildlife | null = null;
      let bestPreyDist = 145;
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

    // Era II–III Active Farm Workers working back and forth inside farmland plots!
    if (p.roleTag === 'farmer' && p.stage === 'adult' && activeFarms.length > 0) {
      let myFarm =
        p.assignedFarmId !== null
          ? activeFarms.find((f) => f.id === p.assignedFarmId) || null
          : null;
      if (!myFarm && Math.random() < 0.04) {
        myFarm = activeFarms[randInt(0, activeFarms.length - 1)];
        p.assignedFarmId = myFarm.id;
      }
      if (myFarm) {
        const distToFarm = Math.hypot(p.x - myFarm.x, p.y - myFarm.y);
        if (distToFarm < Math.max(myFarm.width, myFarm.height) * 0.65 && Math.random() < 0.08 * dt) {
          pushParticle(world, {
            kind: 'farm_work',
            x: p.x,
            y: p.y - 10,
            vx: rand(-2, 2),
            vy: -10,
            age: 0,
            maxAge: 1.1,
            size: 9,
            text: '🌾',
          });
        }
      }
    } else {
      p.assignedFarmId = null;
    }

    // Marriage seeking across unrelated families (only before collapse)
    if (!inCollapse && !inReclaim && p.stage === 'adult' && p.spouseId === null && p.roamIndependenceTimer <= 0) {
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
          p.reproCooldown = rand(2.5, 5.5);
          bestMatch.reproCooldown = rand(2.5, 5.5);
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

          if (Math.random() < (t < 240 ? 0.34 : 0.24)) {
            const bKind = chooseInlandBuildingKind(t, pop);
            const built = spawnBuilding(world, bKind, { x: p.x, y: p.y, tightPack: t >= 360 });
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

    // Childbearing (halts during collapse/reclaim)
    if (
      !inCollapse &&
      !inReclaim &&
      p.sex === 'female' &&
      p.stage === 'adult' &&
      p.age < 47 &&
      p.spouseId !== null &&
      p.reproCooldown <= 0 &&
      world.people.filter((x) => x.alive).length < MAX_ACTIVE_PEOPLE
    ) {
      const maxKids = t < 180 ? 4 : 6;
      const fertilityFactor = t < 110 ? 0.7 : 1.1;
      if (p.childrenCount < maxKids && Math.random() < 0.78 * fertilityFactor * dt) {
        p.childrenCount += 1;
        p.reproCooldown = t < 150 ? rand(5.5, 10) : rand(3.5, 7.2);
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
          assignedFarmId: null,
          childrenCount: 0,
          reproCooldown: rand(2.5, 5),
          roamIndependenceTimer: 0,
          sickTimer: 0,
          roleTag: t < 70 ? 'hunter' : t < 245 ? 'farmer' : 'citizen',
          alive: true,
        });
        world.birthsTotal += 1;
      }
    }

    // Organic walking movement
    if (p.waitTimer > 0) {
      p.waitTimer -= dt;
      p.vx *= 0.82;
      p.vy *= 0.82;
    } else {
      if (p.spouseId !== null && Math.random() < 0.012) {
        const sp = personById.get(p.spouseId);
        if (sp && sp.alive) {
          p.targetX = clamp(sp.x + rand(-28, 28), landB.minX, landB.maxX);
          p.targetY = clamp(sp.y + rand(-22, 22), landB.minY, landB.maxY);
        }
      }

      const dx = p.targetX - p.x;
      const dy = p.targetY - p.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 10) {
        // Farmers pace back-and-forth across their assigned farm rows!
        if (p.assignedFarmId !== null) {
          const f = activeFarms.find((fm) => fm.id === p.assignedFarmId);
          if (f) {
            p.targetX = clamp(f.x + rand(-f.width * 0.44, f.width * 0.44), landB.minX, landB.maxX);
            p.targetY = clamp(f.y + rand(-f.height * 0.42, f.height * 0.42), landB.minY, landB.maxY);
            p.waitTimer = rand(0.15, 0.7);
          } else {
            p.assignedFarmId = null;
          }
        } else {
          const nextPt = pickLandPoint(world);
          p.targetX = nextPt.x;
          p.targetY = nextPt.y;
          p.waitTimer = rand(0.3, 1.7);
        }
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

  // 6. Sickness & Accidents
  if (!inReclaim) {
    world.sicknessCooldown -= dt;
    if (world.sicknessCooldown <= 0 && alivePeople.length > 5) {
      const victims = inCollapse ? randInt(4, Math.max(5, Math.floor(6 + collapseProgress * 14))) : 1;
      for (let i = 0; i < victims; i++) {
        const target = alivePeople[randInt(0, alivePeople.length - 1)];
        if (target && target.alive && target.sickTimer <= 0) {
          target.sickTimer = inCollapse ? rand(3, 7) : rand(5, 10);
          if (inCollapse && Math.random() < 0.4) {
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
      world.sicknessCooldown = inCollapse
        ? clamp(2.0 - collapseProgress * 1.6, 0.25, 2.0)
        : rand(16, 28);
    }

    world.accidentCooldown -= dt;
    if (world.accidentCooldown <= 0 && alivePeople.length > 8) {
      const target = alivePeople[randInt(0, alivePeople.length - 1)];
      if (target && target.alive) {
        killPerson(world, target, 'accident');
      }
      world.accidentCooldown = inCollapse
        ? clamp(2.5 - collapseProgress * 2.0, 0.35, 2.5)
        : rand(28, 46);
    }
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
  let rottingBuildingsCount = 0;
  for (const b of world.buildings) {
    if (b.kind === 'factory') factoriesCount += 1;
    else if (b.kind === 'resort') resortsCount += 1;
    else if (b.kind === 'port') portsCount += 1;
    else if (b.kind === 'airport') airportsCount += 1;
    if (b.decay >= 0.2) rottingBuildingsCount += 1;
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
    farmsCount: world.farms.filter((f) => !f.replacedByCity).length,
    farmsConvertedCount: world.farmsConvertedCount,
    buildingsCount: world.buildings.length,
    rottingBuildingsCount,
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
