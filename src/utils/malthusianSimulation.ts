export type PersonSex = 'male' | 'female';
export type PersonStage = 'child' | 'adult' | 'elder';
export type DeathCause = 'age' | 'sickness' | 'accident';

export type BuildingKind = 'hut' | 'house' | 'apartment' | 'factory' | 'skyscraper';
export type AircraftKind = 'plane' | 'helicopter';
export type SimEraId =
  | 'early_settlement'
  | 'growing_towns'
  | 'industrial_metropolis'
  | 'malthusian_crisis'
  | 'malthusian_catastrophe';

export interface SimPerson {
  id: number;
  sex: PersonSex;
  age: number; // simulated years (0..88)
  maxAge: number;
  stage: PersonStage;
  x: number; // 0..width
  y: number; // 0..height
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
  alive: boolean;
  deathCause?: DeathCause;
}

export interface SimBuilding {
  id: number;
  kind: BuildingKind;
  x: number;
  y: number;
  width: number;
  height: number;
  floors: number;
  variant: number; // 0..3 visual variation
  builtAt: number;
  smokeTimer: number;
  scaleProgress: number; // 0..1 smooth pop-in animation
}

export interface SimVegetation {
  id: number;
  x: number;
  y: number;
  size: number;
  kind: 'tree' | 'pine' | 'bush';
  vitality: number; // 0..1 (1=rich lush green, 0=gone/empty)
  threshold: number; // disappears when vegetationLevel drops below this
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
  kind: 'heart' | 'smoke' | 'contrail' | 'memorial' | 'crisis_alert' | 'sparkle';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
  text?: string;
}

export interface SimRiverPoint {
  xFrac: number;
  yFrac: number;
}

export interface MalthusianSimStats {
  elapsedSec: number;
  durationSec: number;
  eraId: SimEraId;
  eraLabel: string;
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
  buildingsCount: number;
  waterLevel: number; // 0..100
  vegetationLevel: number; // 0..100
  airQuality: number; // 0..100
}

export interface MalthusianWorldState {
  width: number;
  height: number;
  elapsedSec: number;
  durationSec: number;
  crisisStartSec: number; // 240s = minute 4:00
  nextEntityId: number;
  nextFamilyId: number;
  people: SimPerson[];
  buildings: SimBuilding[];
  vegetation: SimVegetation[];
  aircraft: SimAircraft[];
  windRibbons: SimWindRibbon[];
  particles: SimParticle[];
  riverPoints: SimRiverPoint[];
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
  buildingSpawnCooldown: number;
  aircraftSpawnCooldown: number;
  accidentCooldown: number;
  sicknessCooldown: number;
  crisisJitterOffset: number; // subtle +/- random organic variance
}

export const TOTAL_SCREENSAVER_SEC = 300; // 5 minutes
export const CRISIS_ONSET_SEC = 240; // Minute 4:00 -> problems begin, escalating to catastrophe
const MAX_ACTIVE_PEOPLE = 270;
const MAX_BUILDINGS = 68;
const MAX_AIRCRAFT = 9;
const MAX_PARTICLES = 110;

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

function getPlayBounds(width: number, height: number) {
  return {
    minX: Math.max(24, width * 0.03),
    maxX: Math.max(120, width * 0.97),
    minY: Math.max(92, height * 0.16), // leave room for sleek top HUD
    maxY: Math.max(180, height * 0.94),
  };
}

function pickRandomPoint(width: number, height: number): { x: number; y: number } {
  const b = getPlayBounds(width, height);
  return {
    x: rand(b.minX, b.maxX),
    y: rand(b.minY, b.maxY),
  };
}

export function createMalthusianWorld(
  width: number,
  height: number
): MalthusianWorldState {
  const safeW = Math.max(360, width);
  const safeH = Math.max(320, height);

  let nextEntityId = 1;
  let nextFamilyId = 1;

  // Randomized gentle river curve running across lower-mid screen
  const riverStartY = rand(0.66, 0.82);
  const riverPoints: SimRiverPoint[] = [];
  const segs = 9;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const wave = Math.sin(t * Math.PI * rand(1.4, 2.2) + rand(0, 1.5)) * 0.07;
    riverPoints.push({
      xFrac: t,
      yFrac: clamp(riverStartY + wave + (t - 0.5) * rand(-0.08, 0.08), 0.52, 0.9),
    });
  }

  // Abundant initial lush vegetation scattered organically across the screen
  const vegetation: SimVegetation[] = [];
  const vegCount = 86;
  const vegKinds: SimVegetation['kind'][] = ['tree', 'pine', 'bush'];
  for (let i = 0; i < vegCount; i++) {
    const pt = pickRandomPoint(safeW, safeH);
    vegetation.push({
      id: nextEntityId++,
      x: pt.x,
      y: pt.y,
      size: rand(7, 14),
      kind: vegKinds[randInt(0, vegKinds.length - 1)],
      vitality: 1,
      // Spread thresholds across 6..96 so vegetation gradually thins as resources decline
      threshold: clamp((i / vegCount) * 92 + rand(-3, 4), 4, 96),
    });
  }

  // Crisp wind ribbons flowing across the screen
  const windRibbons: SimWindRibbon[] = [];
  for (let i = 0; i < 28; i++) {
    windRibbons.push({
      id: nextEntityId++,
      x: rand(0, safeW),
      y: rand(safeH * 0.1, safeH * 0.85),
      length: rand(42, 115),
      speed: rand(22, 58),
      amp: rand(3, 10),
      phase: rand(0, Math.PI * 2),
    });
  }

  // Small pioneer band (7–10 font-sized people, balanced male & female)
  const startCount = randInt(7, 10);
  const clusterX = rand(safeW * 0.28, safeW * 0.72);
  const clusterY = rand(safeH * 0.36, safeH * 0.68);
  const people: SimPerson[] = [];

  for (let i = 0; i < startCount; i++) {
    const sex: PersonSex = i % 2 === 0 ? 'male' : 'female';
    const age = rand(19, 30);
    const fam = nextFamilyId++;
    const x = clamp(clusterX + rand(-85, 85), 32, safeW - 32);
    const y = clamp(clusterY + rand(-55, 55), 100, safeH - 36);
    const target = pickRandomPoint(safeW, safeH);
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
      waitTimer: rand(0, 1.5),
      walkPhase: rand(0, Math.PI * 2),
      familyId: fam,
      birthFamilyId: fam,
      spouseId: null,
      homeId: null,
      childrenCount: 0,
      reproCooldown: rand(4, 10),
      roamIndependenceTimer: 0,
      sickTimer: 0,
      alive: true,
    });
  }

  // One humble pioneer campfire/hut to anchor early civilization
  const buildings: SimBuilding[] = [
    {
      id: nextEntityId++,
      kind: 'hut',
      x: clamp(clusterX + rand(-30, 30), 48, safeW - 48),
      y: clamp(clusterY + rand(-20, 20), 110, safeH - 48),
      width: 16,
      height: 14,
      floors: 1,
      variant: 0,
      builtAt: 0,
      smokeTimer: 0,
      scaleProgress: 1,
    },
  ];

  return {
    width: safeW,
    height: safeH,
    elapsedSec: 0,
    durationSec: TOTAL_SCREENSAVER_SEC,
    crisisStartSec: CRISIS_ONSET_SEC,
    nextEntityId,
    nextFamilyId,
    people,
    buildings,
    vegetation,
    aircraft: [],
    windRibbons,
    particles: [],
    riverPoints,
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
    buildingSpawnCooldown: rand(5, 9),
    aircraftSpawnCooldown: rand(118, 138),
    accidentCooldown: rand(18, 35),
    sicknessCooldown: rand(14, 26),
    crisisJitterOffset: rand(-3, 3),
  };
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
  for (const p of world.people) {
    p.x = clamp(p.x * sx, 20, newW - 20);
    p.y = clamp(p.y * sy, 92, newH - 24);
    p.targetX = clamp(p.targetX * sx, 20, newW - 20);
    p.targetY = clamp(p.targetY * sy, 92, newH - 24);
  }
  for (const b of world.buildings) {
    b.x = clamp(b.x * sx, 28, newW - 28);
    b.y = clamp(b.y * sy, 98, newH - 28);
  }
  for (const v of world.vegetation) {
    v.x = clamp(v.x * sx, 16, newW - 16);
    v.y = clamp(v.y * sy, 92, newH - 20);
  }
}

function pushParticle(
  world: MalthusianWorldState,
  p: Omit<SimParticle, 'id'>
): void {
  if (world.particles.length >= MAX_PARTICLES) {
    world.particles.shift();
  }
  world.particles.push({ ...p, id: world.nextEntityId++ });
}

function chooseBuildingKindForTime(t: number, pop: number): BuildingKind {
  if (t < 55) return 'hut';
  if (t < 115) return Math.random() < 0.7 ? 'house' : 'hut';
  if (t < 175) {
    const r = Math.random();
    if (r < 0.35) return 'house';
    if (r < 0.75) return 'apartment';
    return 'factory';
  }
  if (t < 245) {
    const r = Math.random();
    if (r < 0.25) return 'apartment';
    if (r < 0.58) return 'factory';
    if (r < 0.92 || pop > 80) return 'skyscraper';
    return 'house';
  }
  const r = Math.random();
  if (r < 0.45) return 'factory';
  if (r < 0.85) return 'skyscraper';
  return 'apartment';
}

function spawnBuildingNear(
  world: MalthusianWorldState,
  kind: BuildingKind,
  hintX?: number,
  hintY?: number
): SimBuilding | null {
  if (world.buildings.length >= MAX_BUILDINGS) return null;
  const bounds = getPlayBounds(world.width, world.height);
  let x = hintX ?? rand(bounds.minX + 24, bounds.maxX - 24);
  let y = hintY ?? rand(bounds.minY + 18, bounds.maxY - 22);

  // Try a few times to avoid direct overlap with existing structures
  for (let attempt = 0; attempt < 8; attempt++) {
    const cx = clamp(x + rand(-55, 55), bounds.minX + 20, bounds.maxX - 20);
    const cy = clamp(y + rand(-45, 45), bounds.minY + 18, bounds.maxY - 22);
    const tooClose = world.buildings.some((b) => Math.hypot(b.x - cx, b.y - cy) < 34);
    if (!tooClose) {
      x = cx;
      y = cy;
      break;
    }
  }

  let width = 16;
  let height = 14;
  let floors = 1;
  if (kind === 'house') {
    width = rand(20, 25);
    height = rand(18, 22);
    floors = 1;
  } else if (kind === 'apartment') {
    width = rand(24, 30);
    height = rand(30, 42);
    floors = randInt(3, 5);
  } else if (kind === 'factory') {
    width = rand(32, 40);
    height = rand(24, 30);
    floors = 2;
  } else if (kind === 'skyscraper') {
    width = rand(22, 30);
    height = rand(48, 72);
    floors = randInt(6, 10);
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
  };
  world.buildings.push(building);
  return building;
}

function killPerson(world: MalthusianWorldState, p: SimPerson, cause: DeathCause): void {
  if (!p.alive) return;
  p.alive = false;
  p.deathCause = cause;
  world.deathsTotal += 1;
  if (cause === 'age') world.deathsByAge += 1;
  else if (cause === 'sickness') world.deathsBySickness += 1;
  else world.deathsByAccident += 1;

  // Release spouse back to widow/er status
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
    vy: -14,
    age: 0,
    maxAge: 2.1,
    size: 9,
    text: cause === 'accident' ? '!' : cause === 'sickness' ? '+' : '†',
  });
}

export function getSimEra(elapsedSec: number): { id: SimEraId; label: string } {
  if (elapsedSec < 55) return { id: 'early_settlement', label: 'Era I · Early Settlement' };
  if (elapsedSec < 145) return { id: 'growing_towns', label: 'Era II · Growing Communities' };
  if (elapsedSec < CRISIS_ONSET_SEC) {
    return { id: 'industrial_metropolis', label: 'Era III · Industrial Metropolis' };
  }
  if (elapsedSec < 278) {
    return { id: 'malthusian_crisis', label: 'Era IV · Resource Depletion & Crisis' };
  }
  return { id: 'malthusian_catastrophe', label: 'Era V · Malthusian Catastrophe' };
}

export function stepMalthusianWorld(world: MalthusianWorldState, rawDt: number): void {
  const dt = clamp(rawDt, 0.001, 0.12);
  world.elapsedSec = Math.min(world.durationSec, world.elapsedSec + dt);
  const t = world.elapsedSec;
  const inCrisis = t >= world.crisisStartSec;
  const crisisProgress = inCrisis
    ? clamp((t - world.crisisStartSec) / (world.durationSec - world.crisisStartSec), 0, 1)
    : 0;

  // Map 300 real seconds to ~135 simulated years (~0.45 years/sec) -> ~5 rich overlapping generations!
  const yearsPerSec = 0.45;
  const alivePeople = world.people.filter((p) => p.alive);
  const pop = alivePeople.length;
  if (pop > world.peakPopulation) world.peakPopulation = pop;

  // Guard against accidental early extinction in small pioneer band (rare wandering newcomers)
  if (!inCrisis && pop < 6 && t < 160 && Math.random() < 0.35 * dt) {
    const pt = pickRandomPoint(world.width, world.height);
    const fam = world.nextFamilyId++;
    const sex: PersonSex =
      alivePeople.filter((x) => x.sex === 'male').length <=
      alivePeople.filter((x) => x.sex === 'female').length
        ? 'male'
        : 'female';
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
      targetX: rand(world.width * 0.2, world.width * 0.8),
      targetY: rand(world.height * 0.25, world.height * 0.8),
      waitTimer: 0.2,
      walkPhase: rand(0, Math.PI * 2),
      familyId: fam,
      birthFamilyId: fam,
      spouseId: null,
      homeId: null,
      childrenCount: 0,
      reproCooldown: rand(1.5, 3.5),
      roamIndependenceTimer: 0,
      sickTimer: 0,
      alive: true,
    });
  }

  // 1. Update environmental resources (Water, Vegetation, Air Quality)
  // Smooth organic decline tied to population + factories + skyscrapers, with sharp Malthusian collapse starting at 4:00 (240s)!
  const factories = world.buildings.filter((b) => b.kind === 'factory').length;
  const urbanCount = world.buildings.filter(
    (b) => b.kind === 'apartment' || b.kind === 'skyscraper'
  ).length;

  const preCrisisFrac = clamp(t / world.crisisStartSec, 0, 1);
  const popPressure = clamp(pop / 180, 0, 1.2);
  const indPressure = clamp((factories * 2.2 + urbanCount * 0.8) / 36, 0, 1.2);

  let targetWater = 100 - preCrisisFrac * 44 - popPressure * 14;
  let targetVeg = 100 - preCrisisFrac * 46 - indPressure * 16;
  let targetAir = 100 - preCrisisFrac * 36 - indPressure * 24;

  if (inCrisis) {
    // At minute 4:00 (240s), resources rapidly plummet toward scarcity & dirty air
    targetWater = Math.min(targetWater, 42 * (1 - crisisProgress * 0.88) + 4);
    targetVeg = Math.min(targetVeg, 38 * (1 - crisisProgress * 0.91) + 3);
    targetAir = Math.min(targetAir, 46 * (1 - crisisProgress * 0.86) + 5);
  }

  world.waterLevel += (clamp(targetWater, 4, 100) - world.waterLevel) * Math.min(1, dt * 1.4);
  world.vegetationLevel +=
    (clamp(targetVeg, 3, 100) - world.vegetationLevel) * Math.min(1, dt * 1.4);
  world.airQuality += (clamp(targetAir, 5, 100) - world.airQuality) * Math.min(1, dt * 1.4);

  // Update vegetation vitality based on vegetationLevel
  for (const v of world.vegetation) {
    const targetVit =
      world.vegetationLevel >= v.threshold
        ? clamp((world.vegetationLevel - v.threshold + 14) / 28, 0.25, 1)
        : 0;
    v.vitality += (targetVit - v.vitality) * Math.min(1, dt * 2.2);
  }

  // 2. Wind ribbons drift continuously (faster & more turbulent during catastrophe)
  const windBoost = inCrisis ? 1 + crisisProgress * 0.75 : 1;
  for (const w of world.windRibbons) {
    w.x += w.speed * windBoost * dt;
    w.phase += dt * (1.8 + crisisProgress);
    if (w.x - w.length > world.width + 20) {
      w.x = -w.length - rand(10, 80);
      w.y = rand(world.height * 0.08, world.height * 0.86);
    }
  }

  // 3. Buildings animation & factory smoke
  for (const b of world.buildings) {
    if (b.scaleProgress < 1) {
      b.scaleProgress = Math.min(1, b.scaleProgress + dt * 2.6);
    }
    if (b.kind === 'factory') {
      b.smokeTimer -= dt;
      if (b.smokeTimer <= 0) {
        b.smokeTimer = inCrisis ? rand(0.28, 0.55) : rand(0.55, 1.1);
        pushParticle(world, {
          kind: 'smoke',
          x: b.x + b.width * 0.28,
          y: b.y - b.height * 0.95,
          vx: rand(12, 26),
          vy: rand(-22, -11),
          age: 0,
          maxAge: inCrisis ? 3.2 : 2.2,
          size: rand(3.5, 6.5),
        });
      }
    }
  }

  // Periodic urbanization spawning as population grows
  world.buildingSpawnCooldown -= dt;
  const desiredBuildings = Math.min(
    MAX_BUILDINGS,
    Math.max(2, Math.floor(pop * 0.34) + Math.floor(t / 14))
  );
  if (world.buildingSpawnCooldown <= 0 && world.buildings.length < desiredBuildings) {
    const kind = chooseBuildingKindForTime(t, pop);
    spawnBuildingNear(world, kind);
    world.buildingSpawnCooldown = t < 90 ? rand(6, 11) : t < 180 ? rand(3.2, 6.2) : rand(2.2, 4.5);
  }

  // 4. Aircraft (planes & helicopters appear from mid-civilization onward)
  if (t >= 115) {
    world.aircraftSpawnCooldown -= dt;
    if (world.aircraftSpawnCooldown <= 0 && world.aircraft.length < MAX_AIRCRAFT) {
      const kind: AircraftKind = Math.random() < 0.58 ? 'plane' : 'helicopter';
      const fromLeft = Math.random() < 0.5;
      const speed = kind === 'plane' ? rand(72, 118) : rand(38, 62);
      world.aircraft.push({
        id: world.nextEntityId++,
        kind,
        x: fromLeft ? -36 : world.width + 36,
        y: rand(world.height * 0.13, world.height * 0.44),
        vx: fromLeft ? speed : -speed,
        vy: rand(-4, 4),
        rotorPhase: rand(0, Math.PI * 2),
        scale: rand(0.85, 1.15),
        trailTimer: 0,
      });
      world.aircraftSpawnCooldown = t > 200 ? rand(4.5, 9) : rand(9, 16);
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
    if (a.x < -70 || a.x > world.width + 70) {
      world.aircraft.splice(i, 1);
    }
  }

  // 5. People: Aging, Movement, Meeting & Marriage, Childbearing, Sickness & Mortality
  const personById = new Map<number, SimPerson>();
  for (const p of alivePeople) personById.set(p.id, p);

  // Pair up eligible single adults wandering close to unrelated opposite-sex singles
  const eligibleSingles = alivePeople.filter(
    (p) => p.stage === 'adult' && p.spouseId === null && p.sickTimer <= 0
  );

  for (const p of alivePeople) {
    if (!p.alive) continue;

    // Age & stage transitions (child -> adult -> elder with cane!)
    const prevStage = p.stage;
    p.age += yearsPerSec * dt;
    p.stage = stageFromAge(p.age);

    // When a child grows into an adult, give them wanderlust to leave home and meet other families!
    if (prevStage === 'child' && p.stage === 'adult') {
      p.roamIndependenceTimer = rand(6, 14);
      const farPt = pickRandomPoint(world.width, world.height);
      p.targetX = farPt.x;
      p.targetY = farPt.y;
    }

    // Old age mortality
    if (p.age >= p.maxAge) {
      killPerson(world, p, 'age');
      continue;
    }

    // Sickness recovery or mortality
    if (p.sickTimer > 0) {
      p.sickTimer -= dt;
      const sickDeathChancePerSec = inCrisis ? 0.14 + crisisProgress * 0.25 : 0.03;
      if (Math.random() < sickDeathChancePerSec * dt) {
        killPerson(world, p, 'sickness');
        continue;
      }
    }

    if (p.reproCooldown > 0) p.reproCooldown -= dt;
    if (p.roamIndependenceTimer > 0) p.roamIndependenceTimer -= dt;

    // Seek opposite-sex unrelated partner if single adult (roams across screen to meet other families!)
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
      // Fallback: if all remaining singles share birth family in early generation, allow distant cousin pairing after age 24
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
          // Married! Start a new family together
          const newFam = world.nextFamilyId++;
          p.spouseId = bestMatch.id;
          bestMatch.spouseId = p.id;
          p.familyId = newFam;
          bestMatch.familyId = newFam;
          p.reproCooldown = rand(1.2, 3.2);
          bestMatch.reproCooldown = rand(1.2, 3.2);
          world.marriagesTotal += 1;

          pushParticle(world, {
            kind: 'heart',
            x: (p.x + bestMatch.x) / 2,
            y: Math.min(p.y, bestMatch.y) - 10,
            vx: rand(-5, 5),
            vy: -18,
            age: 0,
            maxAge: 1.6,
            size: 10,
            text: '♥',
          });

          // Newlyweds sometimes build a home nearby
          if (Math.random() < (t < 150 ? 0.55 : 0.35)) {
            const bKind = chooseBuildingKindForTime(t, pop);
            const built = spawnBuildingNear(world, bKind, p.x, p.y);
            if (built) {
              p.homeId = built.id;
              bestMatch.homeId = built.id;
            }
          }
        } else if (bestDist < 520) {
          // Walk gently toward prospective partner
          p.targetX = bestMatch.x;
          p.targetY = bestMatch.y;
          p.waitTimer = 0;
        }
      }
    }

    // Married couples have children (exponential boom before minute 4:00, slowing sharply under Malthusian crisis!)
    if (
      p.sex === 'female' &&
      p.stage === 'adult' &&
      p.age < 48 &&
      p.spouseId !== null &&
      p.reproCooldown <= 0 &&
      world.people.filter((x) => x.alive).length < MAX_ACTIVE_PEOPLE
    ) {
      const maxKids = inCrisis ? 2 : 6;
      const fertilityFactor = inCrisis ? Math.max(0.08, 1 - crisisProgress * 0.9) : 1;
      if (p.childrenCount < maxKids && Math.random() < 1.15 * fertilityFactor * dt) {
        p.childrenCount += 1;
        p.reproCooldown = inCrisis ? rand(9, 16) : rand(2.2, 4.8);
        const childSex: PersonSex = Math.random() < 0.5 ? 'male' : 'female';
        const childTarget = pickRandomPoint(world.width, world.height);
        world.people.push({
          id: world.nextEntityId++,
          sex: childSex,
          age: 0.5,
          maxAge: rand(64, 86),
          stage: 'child',
          x: clamp(p.x + rand(-10, 10), 22, world.width - 22),
          y: clamp(p.y + rand(-8, 8), 96, world.height - 24),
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
          reproCooldown: rand(1.5, 3.5),
          roamIndependenceTimer: 0,
          sickTimer: 0,
          alive: true,
        });
        world.birthsTotal += 1;
      }
    }

    // Organic random walking movement
    if (p.waitTimer > 0) {
      p.waitTimer -= dt;
      p.vx *= 0.82;
      p.vy *= 0.82;
    } else {
      // Married partners occasionally gravitate near each other
      if (p.spouseId !== null && Math.random() < 0.015) {
        const sp = personById.get(p.spouseId);
        if (sp && sp.alive) {
          p.targetX = clamp(sp.x + rand(-28, 28), 24, world.width - 24);
          p.targetY = clamp(sp.y + rand(-22, 22), 96, world.height - 24);
        }
      }

      const dx = p.targetX - p.x;
      const dy = p.targetY - p.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 10) {
        const nextPt = pickRandomPoint(world.width, world.height);
        p.targetX = nextPt.x;
        p.targetY = nextPt.y;
        p.waitTimer = rand(0.3, 1.9);
      } else {
        const baseSpeed =
          p.stage === 'child'
            ? 34
            : p.stage === 'elder'
            ? 14 // Elders walk slower with their cane
            : 25;
        const speed = p.sickTimer > 0 ? baseSpeed * 0.52 : baseSpeed;
        p.vx = (dx / dist) * speed;
        p.vy = (dy / dist) * speed;
        p.x = clamp(p.x + p.vx * dt, 20, world.width - 20);
        p.y = clamp(p.y + p.vy * dt, 94, world.height - 22);
        p.walkPhase += dt * (p.stage === 'elder' ? 5 : p.stage === 'child' ? 11 : 8.5);
      }
    }
  }

  // 6. Random sickness & accidents (rare pre-4:00; escalating Malthusian collapse at 4:00+!)
  world.sicknessCooldown -= dt;
  if (world.sicknessCooldown <= 0 && alivePeople.length > 4) {
    const victims = inCrisis ? randInt(2, Math.max(3, Math.floor(4 + crisisProgress * 10))) : 1;
    for (let i = 0; i < victims; i++) {
      const target = alivePeople[randInt(0, alivePeople.length - 1)];
      if (target && target.alive && target.sickTimer <= 0) {
        target.sickTimer = inCrisis ? rand(4, 9) : rand(5, 11);
        if (inCrisis && Math.random() < 0.45) {
          pushParticle(world, {
            kind: 'crisis_alert',
            x: target.x,
            y: target.y - 12,
            vx: 0,
            vy: -10,
            age: 0,
            maxAge: 1.5,
            size: 9,
            text: Math.random() < 0.5 ? '💧' : '☁',
          });
        }
      }
    }
    world.sicknessCooldown = inCrisis
      ? clamp(2.6 - crisisProgress * 2.1, 0.35, 2.6)
      : rand(12, 22);
  }

  world.accidentCooldown -= dt;
  if (world.accidentCooldown <= 0 && alivePeople.length > 8) {
    const target = alivePeople[randInt(0, alivePeople.length - 1)];
    if (target && target.alive) {
      killPerson(world, target, 'accident');
    }
    world.accidentCooldown = inCrisis
      ? clamp(3.4 - crisisProgress * 2.6, 0.45, 3.4)
      : rand(22, 38);
  }

  // 7. Prune long-dead records from array so memory stays lean
  if (world.people.length > MAX_ACTIVE_PEOPLE + 40) {
    world.people = world.people.filter((p) => p.alive);
  }

  // 8. Update particles
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const pt = world.particles[i];
    pt.age += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    if (pt.kind === 'smoke') {
      pt.size += dt * 3.5;
    }
    if (pt.age >= pt.maxAge) {
      world.particles.splice(i, 1);
    }
  }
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
  const era = getSimEra(world.elapsedSec);
  return {
    elapsedSec: world.elapsedSec,
    durationSec: world.durationSec,
    eraId: era.id,
    eraLabel: era.label,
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
    buildingsCount: world.buildings.length,
    waterLevel: Math.round(world.waterLevel),
    vegetationLevel: Math.round(world.vegetationLevel),
    airQuality: Math.round(world.airQuality),
  };
}
