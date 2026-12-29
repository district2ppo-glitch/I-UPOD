import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type {
  DailyThrowPhase,
  DailyValleyCourse,
  FlightOutcome,
  GliderSabotageDebuffType,
  GliderSeasonTheme,
  GliderUpgradesState,
  PlaneDamageCondition,
  PlaneStatusState,
} from './paperGliderTypes';
import { PAPER_MATERIALS } from './paperGliderThemes';
import { calculateGliderFlightScore } from './paperGliderWorldGen';

interface PaperGliderCanvasProps {
  course: DailyValleyCourse;
  theme: GliderSeasonTheme;
  phase: DailyThrowPhase;
  upgrades: GliderUpgradesState;
  planeStatus: PlaneStatusState;
  activeDebuff: GliderSabotageDebuffType | null;
  locked: boolean;
  blockedByShredded: boolean;
  throwNonce: number;
  onThrowStart?: () => void;
  onThrowComplete: (outcome: FlightOutcome) => void;
}

interface BurstSpark {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

interface GliderHudState {
  phaseState: 'ready' | 'dragging' | 'flying' | 'landed';
  forcePct: number;
  yawDeg: number;
  pitchDeg: number;
  stallWarning: boolean;
  distanceMeters: number;
  altitudeMeters: number;
  airspeedMs: number;
  starsCollected: number;
  orbsHit: number;
  windSpeedKt: number;
  windDirLabel: string;
  eventBanner: { id: number; text: string; color: string } | null;
}

const MAX_PULL_PX = 165;
const BASE_LAUNCH_SPEED = 42; // m/s at 100% throw
const GRAVITY = 15.5; // arcade glide gravity (m/s^2)

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function powerColorHex(ratio: number): string {
  const r = clamp(ratio, 0, 1);
  if (r < 0.35) return '#22c55e';
  if (r < 0.65) return '#facc15';
  if (r < 0.85) return '#f97316';
  return '#ef4444';
}

function windCompassLabel(wx: number, wz: number): string {
  const mag = Math.hypot(wx, wz);
  if (mag < 0.35) return 'CALM';
  // +wz = tailwind (downrange), -wz = headwind
  const deg = (Math.atan2(wx, wz) * 180) / Math.PI;
  const norm = (deg + 360) % 360;
  const dirs = ['TAIL', 'TAIL-R', 'RIGHT', 'HEAD-R', 'HEAD', 'HEAD-L', 'LEFT', 'TAIL-L'];
  return dirs[Math.round(norm / 45) % 8];
}

/**
 * Pure deterministic launch solver for both Three.js WebGL & unit tests.
 * - dragDy > 0 pulls hand backward -> controls throw force (0..1)
 * - dragDx aims horizontal yaw (-30°..+30°)
 * - pitchBiasDeg + vertical pull controls launch pitch (-6° flat dive .. +46° stall climb!)
 */
export function computeGliderThrow(
  dragDx: number,
  dragDy: number,
  pitchBiasDeg: number,
  strongerArm: boolean
): {
  forceRatio: number;
  yawDeg: number;
  pitchDeg: number;
  stallRisk: boolean;
  speed: number;
  vx: number;
  vy: number;
  vz: number; // Three.js downrange is -Z
} {
  const backPull = clamp(dragDy, 0, MAX_PULL_PX);
  const sidePull = clamp(dragDx, -MAX_PULL_PX * 0.9, MAX_PULL_PX * 0.9);
  const dist = Math.min(MAX_PULL_PX, Math.hypot(sidePull, backPull));
  const forceRatio = clamp(dist / MAX_PULL_PX, 0, 1);

  const yawDeg = clamp((-sidePull / (MAX_PULL_PX * 0.82)) * 30, -30, 30);
  const yawRad = (yawDeg * Math.PI) / 180;

  // Pulling deeper raises pitch naturally from 6° -> 24°; user pitchBiasDeg lets them angle flat (-12°) or steep (+24°)
  const basePitch = lerp(6, 24, clamp(backPull / MAX_PULL_PX, 0, 1));
  const pitchDeg = clamp(basePitch + pitchBiasDeg, -8, 46);
  const pitchRad = (pitchDeg * Math.PI) / 180;

  const armMult = strongerArm ? 1.18 : 1.0;
  const speed = forceRatio * BASE_LAUNCH_SPEED * armMult;

  const horiz = speed * Math.cos(pitchRad);
  const vx = Math.sin(yawRad) * horiz;
  const vz = -Math.cos(yawRad) * horiz; // negative Z flies downrange across the valley
  const vy = Math.sin(pitchRad) * speed;

  return {
    forceRatio,
    yawDeg,
    pitchDeg,
    stallRisk: pitchDeg > 33,
    speed,
    vx,
    vy,
    vz,
  };
}

function createSkyTexture(theme: GliderSeasonTheme): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, theme.skyTop);
    grad.addColorStop(0.55, theme.skyHorizon);
    grad.addColorStop(0.88, theme.fogColor);
    grad.addColorStop(1, theme.valleyGrass);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    if ([1, 7, 9, 10, 11, 12].includes(theme.month)) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 0; i < 110; i++) {
        const sx = (i * 89) % 512;
        const sy = ((i * 37) % 128) + 6;
        ctx.beginPath();
        ctx.arc(sx, sy, i % 5 === 0 ? 1.5 : 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const sunGlow = ctx.createRadialGradient(256, 134, 10, 256, 134, 140);
    sunGlow.addColorStop(0, `${theme.accentSecondary}88`);
    sunGlow.addColorStop(0.45, `${theme.accentPrimary}28`);
    sunGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, 512, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createValleyGroundTexture(theme: GliderSeasonTheme): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = theme.valleyGrass;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle open meadow stripes & winding dirt landing path down center
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(0, y, 512, 32);
    }
    ctx.fillStyle = theme.valleyPath;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(230, 0, 52, 512);
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 18);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDistanceSignTexture(label: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(4, 4, 248, 88);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 248, 88);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 50);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a real 3D folded Paper Airplane mesh whose geometry, material & damage state
 * visually reflect Free Fold vs Upgraded Paper Material, Wider Wingspan, Tail Fin & Damage!
 */
function buildPaperAirplaneMesh(
  upgrades: GliderUpgradesState,
  planeStatus: PlaneStatusState,
  activeDebuff: GliderSabotageDebuffType | null
): THREE.Group {
  const group = new THREE.Group();
  const isCustom = planeStatus.activePlaneMode === 'custom' && upgrades.materialTier > 0;
  const matMeta = PAPER_MATERIALS[isCustom ? upgrades.materialTier : 0];
  const isSoggy =
    (isCustom && planeStatus.condition === 'waterlogged') || activeDebuff === 'soggy_paper';
  const isTorn = isCustom && planeStatus.condition === 'torn_wing';
  const isCrumpled =
    (isCustom && planeStatus.condition === 'minor_crumple') || activeDebuff === 'crumpled_nose';

  const wingSpan = upgrades.widerWingspan && isCustom ? 2.45 : 1.75;
  const length = 3.8;

  const mainColor = isSoggy ? '#94a3b8' : matMeta.bodyColor;
  const paperMat = new THREE.MeshStandardMaterial({
    color: mainColor,
    roughness: isSoggy ? 0.95 : matMeta.roughness,
    metalness: isSoggy ? 0.02 : matMeta.metalness,
    side: THREE.DoubleSide,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: matMeta.accentStripe,
    emissive: matMeta.accentStripe,
    emissiveIntensity: isCustom ? 0.35 : 0.1,
    side: THREE.DoubleSide,
  });

  // Left Wing triangle (nose at z = -length/2, tail at z = +length/2)
  const leftWingGeo = new THREE.BufferGeometry();
  const leftWingTipX = -wingSpan;
  leftWingGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        0, 0.06, -length * 0.55,
        -0.28, 0.02, length * 0.45,
        leftWingTipX, isSoggy ? -0.18 : 0.16, length * 0.38,
      ]),
      3
    )
  );
  leftWingGeo.computeVertexNormals();
  const leftWing = new THREE.Mesh(leftWingGeo, paperMat);
  leftWing.castShadow = true;
  group.add(leftWing);

  // Right Wing triangle (visibly notched/shorter if Torn Wing!)
  const rightWingGeo = new THREE.BufferGeometry();
  const rightSpan = isTorn ? wingSpan * 0.62 : wingSpan;
  rightWingGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        0, 0.06, -length * 0.55,
        rightSpan, isSoggy ? -0.18 : 0.16, length * (isTorn ? 0.2 : 0.38),
        0.28, 0.02, length * 0.45,
      ]),
      3
    )
  );
  rightWingGeo.computeVertexNormals();
  const rightWing = new THREE.Mesh(rightWingGeo, paperMat);
  rightWing.castShadow = true;
  group.add(rightWing);

  // Center V-Keel (underside grip fold!)
  const keelGeo = new THREE.BufferGeometry();
  keelGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        0, 0.06, -length * 0.55,
        -0.28, 0.02, length * 0.45,
        0, -0.58, length * 0.35,

        0, 0.06, -length * 0.55,
        0, -0.58, length * 0.35,
        0.28, 0.02, length * 0.45,
      ]),
      3
    )
  );
  keelGeo.computeVertexNormals();
  const keel = new THREE.Mesh(keelGeo, stripeMat);
  keel.castShadow = true;
  group.add(keel);

  // Optional Dorsal Tail Fin (Aerodynamic Balance upgrade!)
  if (upgrades.tailFin && isCustom) {
    const finGeo = new THREE.BufferGeometry();
    finGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          0, 0.06, length * 0.05,
          0, 0.85, length * 0.48,
          0, 0.04, length * 0.46,
        ]),
        3
      )
    );
    finGeo.computeVertexNormals();
    const fin = new THREE.Mesh(finGeo, stripeMat);
    group.add(fin);
  }

  // Crumpled nose visual indicator
  if (isCrumpled) {
    const crumple = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.9 })
    );
    crumple.position.set(0, 0.05, -length * 0.5);
    group.add(crumple);
  }

  // Subtle Protective Coating iridescent sheen ring
  if (upgrades.protectiveCoatingCount > 0) {
    const coat = new THREE.Mesh(
      new THREE.TorusGeometry(0.6, 0.05, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.65 })
    );
    coat.rotation.x = Math.PI / 2;
    coat.position.set(0, 0.14, 0.1);
    group.add(coat);
  }

  return group;
}

export const PaperGliderCanvas: React.FC<PaperGliderCanvasProps> = ({
  course,
  theme,
  phase,
  upgrades,
  planeStatus,
  activeDebuff,
  locked,
  blockedByShredded,
  throwNonce,
  onThrowStart,
  onThrowComplete,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [pitchBiasDeg, setPitchBiasDeg] = useState<number>(0);
  const pitchBiasRef = useRef<number>(0);
  pitchBiasRef.current = pitchBiasDeg;

  const propsRef = useRef({
    course,
    theme,
    phase,
    upgrades,
    planeStatus,
    activeDebuff,
    locked,
    blockedByShredded,
    onThrowStart,
    onThrowComplete,
  });
  propsRef.current = {
    course,
    theme,
    phase,
    upgrades,
    planeStatus,
    activeDebuff,
    locked,
    blockedByShredded,
    onThrowStart,
    onThrowComplete,
  };

  const windXInit = course.windLayers.lowX;
  const windZInit =
    activeDebuff === 'gale_headwind' ? course.windLayers.lowZ - 4.8 : course.windLayers.lowZ;

  const [hud, setHud] = useState<GliderHudState>({
    phaseState: 'ready',
    forcePct: 0,
    yawDeg: 0,
    pitchDeg: 14,
    stallWarning: false,
    distanceMeters: 0,
    altitudeMeters: course.cliffHeight,
    airspeedMs: 0,
    starsCollected: 0,
    orbsHit: 0,
    windSpeedKt: Math.round(Math.hypot(windXInit, windZInit) * 4.5),
    windDirLabel: windCompassLabel(windXInit, windZInit),
    eventBanner: null,
  });

  useEffect(() => {
    setPitchBiasDeg(0);
  }, [course.seedDateMmDdYyyy, course.month]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const c = course;
    const th = theme;
    const isCustomPlane = planeStatus.activePlaneMode === 'custom' && upgrades.materialTier > 0;
    const effectiveMatTier = isCustomPlane ? upgrades.materialTier : 0;
    const matMeta = PAPER_MATERIALS[effectiveMatTier];
    const isPracticeNow = phase === 'practice_1' || phase === 'practice_2';

    // ----------------------------------------------------------------------
    // 1. THREE.JS RENDERER, SCENE, CAMERA & LIGHTING
    // ----------------------------------------------------------------------
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(th.skyTop);
    scene.fog = new THREE.FogExp2(
      activeDebuff === 'dense_fog' ? '#cbd5e1' : th.fogColor,
      activeDebuff === 'dense_fog' ? 0.0145 : 0.0022
    );

    const camera = new THREE.PerspectiveCamera(58, 720 / 480, 0.4, 950);
    const launchAlt = c.cliffHeight + 2.4;
    const camPos = new THREE.Vector3(1.6, launchAlt + 2.8, 9.5);
    const camLook = new THREE.Vector3(0, launchAlt - 3.0, -85);
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    const updateSize = () => {
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(250, container.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    // Sky Dome
    const skyTex = createSkyTexture(th);
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(780, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    scene.add(skyDome);

    // Lighting
    const hemi = new THREE.HemisphereLight(
      th.month === 12 ? 0xe0f2fe : th.month === 2 ? 0xfecdd3 : 0xf8fafc,
      th.valleyGrass,
      0.92
    );
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(
      th.month === 10 ? 0xfdba74 : th.month === 1 ? 0xfef08a : 0xffffff,
      1.3
    );
    sun.position.set(45, 95, 40);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    scene.add(sun);

    // ----------------------------------------------------------------------
    // 2. SCENIC LAUNCH CLIFF, MASSIVE WIDE VALLEY, RIVERS & DISTANCE MARKERS
    // ----------------------------------------------------------------------
    // Launch Cliff plateau (extends from z = +24 to z = -12 at y = cliffHeight)
    const cliffMat = new THREE.MeshStandardMaterial({
      color: th.month === 12 ? 0x94a3b8 : 0x57534e,
      roughness: 0.92,
    });
    const cliffBody = new THREE.Mesh(new THREE.BoxGeometry(58, c.cliffHeight, 36), cliffMat);
    cliffBody.position.set(0, c.cliffHeight / 2, 10);
    cliffBody.receiveShadow = true;
    scene.add(cliffBody);

    const cliffTop = new THREE.Mesh(
      new THREE.BoxGeometry(60, 1.4, 38),
      new THREE.MeshStandardMaterial({ color: th.valleyGrass, roughness: 0.85 })
    );
    cliffTop.position.set(0, c.cliffHeight - 0.5, 10);
    cliffTop.receiveShadow = true;
    scene.add(cliffTop);

    // Wide Valley Terrain (0m -> 1500m downrange along -Z!)
    const valleyTex = createValleyGroundTexture(th);
    const valleyFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(520, 1650),
      new THREE.MeshStandardMaterial({
        map: valleyTex,
        roughness: th.month === 12 ? 0.45 : 0.88,
      })
    );
    valleyFloor.rotation.x = -Math.PI / 2;
    valleyFloor.position.set(0, 0, -780);
    valleyFloor.receiveShadow = true;
    scene.add(valleyFloor);

    // Flanking Valley Ridge Walls & Seasonal Landmarks
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: th.month === 12 ? 0x475569 : th.skyHorizon,
      roughness: 0.95,
    });
    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const peak = new THREE.Mesh(
        new THREE.ConeGeometry(46 + (i % 3) * 18, 65 + (i % 4) * 25, 6),
        ridgeMat
      );
      peak.position.set(side * (165 + (i % 3) * 22), 28, -80 - i * 62);
      scene.add(peak);
    }

    // Distance Marker Gates on terrain (100m, 250m, 500m, 750m, 1000m, 1250m)
    const signTextures: THREE.CanvasTexture[] = [];
    const markerDistances = [100, 250, 500, 750, 1000, 1250];
    for (const dm of markerDistances) {
      const line = new THREE.Mesh(
        new THREE.BoxGeometry(c.valleyHalfWidth * 2, 0.25, 1.4),
        new THREE.MeshBasicMaterial({
          color: th.accentPrimary,
          transparent: true,
          opacity: 0.5,
        })
      );
      line.position.set(0, 0.14, -dm);
      scene.add(line);

      const stex = createDistanceSignTexture(`${dm}m`, th.accentPrimary);
      signTextures.push(stex);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 6.8),
        new THREE.MeshBasicMaterial({ map: stex, side: THREE.DoubleSide })
      );
      sign.position.set(-c.valleyHalfWidth + 16, 6, -dm);
      scene.add(sign);
    }

    // ----------------------------------------------------------------------
    // 3. WATER HAZARDS, SHARP HAZARDS, MOVING FLOCKS, THERMALS, STARS & SABOTAGE ORBS
    // ----------------------------------------------------------------------
    // 3a. Rivers, Ponds & Puddles
    const waterMat = new THREE.MeshStandardMaterial({
      color: th.waterColor,
      emissive: th.month === 12 ? 0x38bdf8 : 0x0c4a6e,
      emissiveIntensity: th.month === 12 ? 0.35 : 0.2,
      roughness: 0.12,
      metalness: 0.35,
    });
    for (const wz of c.waterZones) {
      const geom =
        wz.kind === 'river'
          ? new THREE.PlaneGeometry(wz.width, wz.length)
          : new THREE.CircleGeometry(wz.width * 0.55, 22);
      const mesh = new THREE.Mesh(geom, waterMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(wz.x, 0.18, -wz.z);
      scene.add(mesh);
    }

    // 3b. Sharp & Destructive Hazards
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.35 });
    const hazardRedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.35,
    });
    const thornMat = new THREE.MeshStandardMaterial({
      color: th.month === 12 ? 0x0f766e : th.month === 10 ? 0x451a03 : 0x166534,
      roughness: 0.88,
    });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });

    for (const sh of c.sharpHazards) {
      const g = new THREE.Group();
      g.position.set(sh.x, 0, -sh.z);
      if (sh.kind === 'barbed_fence') {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(sh.width, 0.8, 0.8), fenceMat);
        bar.position.y = sh.height * 0.75;
        const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, sh.height, 6), fenceMat);
        postL.position.set(-sh.width / 2, sh.height / 2, 0);
        const postR = postL.clone();
        postR.position.x = sh.width / 2;
        const wire = new THREE.Mesh(new THREE.BoxGeometry(sh.width, 0.35, 0.35), hazardRedMat);
        wire.position.y = sh.height * 0.95;
        g.add(bar, postL, postR, wire);
      } else if (sh.kind === 'weathervane') {
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.7, sh.height, 8), fenceMat);
        spire.position.y = sh.height / 2;
        const arrow = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5.2, 4), hazardRedMat);
        arrow.rotation.z = Math.PI / 2;
        arrow.position.y = sh.height - 1;
        g.add(spire, arrow);
      } else if (sh.kind === 'thorny_tree') {
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.9, 1.3, sh.height * 0.45, 7),
          new THREE.MeshStandardMaterial({ color: 0x78350f })
        );
        trunk.position.y = sh.height * 0.22;
        const canopy = new THREE.Mesh(
          new THREE.ConeGeometry(sh.width * 0.55, sh.height * 0.72, 7),
          thornMat
        );
        canopy.position.y = sh.height * 0.65;
        g.add(trunk, canopy);
      } else {
        const rock = new THREE.Mesh(new THREE.ConeGeometry(sh.width * 0.55, sh.height, 5), rockMat);
        rock.position.y = sh.height / 2;
        g.add(rock);
      }
      scene.add(g);
    }

    // 3c. Mid-Air Moving Hazards (Flocks of birds / bats, balloons, turbulence pockets)
    const movingEntries = c.movingHazards.map((mh) => {
      const g = new THREE.Group();
      g.position.set(mh.baseX, mh.y, -mh.z);

      if (mh.kind === 'bird_flock') {
        const birdMat = new THREE.MeshStandardMaterial({
          color: th.month === 10 ? 0x1e1b4b : 0x0f172a,
          roughness: 0.7,
        });
        for (let b = 0; b < 5; b++) {
          const bird = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.8, 3), birdMat);
          bird.rotation.z = Math.PI / 2;
          bird.position.set((b - 2) * 2.2, Math.sin(b) * 1.1, (b % 2) * 1.6);
          g.add(bird);
        }
      } else if (mh.kind === 'balloon') {
        const bal = new THREE.Mesh(
          new THREE.SphereGeometry(mh.radius * 0.78, 16, 12),
          new THREE.MeshStandardMaterial({
            color: th.month === 2 ? 0xfb7185 : th.accentPrimary,
            emissive: th.accentPrimary,
            emissiveIntensity: 0.25,
            roughness: 0.25,
          })
        );
        const basket = new THREE.Mesh(
          new THREE.BoxGeometry(1.8, 1.5, 1.8),
          new THREE.MeshStandardMaterial({ color: 0x78350f })
        );
        basket.position.y = -mh.radius * 1.1;
        g.add(bal, basket);
      } else {
        const turb = new THREE.Mesh(
          new THREE.TorusGeometry(mh.radius * 0.75, 0.35, 8, 22),
          new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.45 })
        );
        g.add(turb);
      }
      scene.add(g);
      return { data: mh, curX: mh.baseX, group: g, hitCooldown: 0 };
    });

    // 3d. Rising Warm-Air Thermal Updraft Rings (bright tall beacons if Thermal Detector owned!)
    const thermalEntries = c.thermals.map((tm) => {
      const g = new THREE.Group();
      g.position.set(tm.x, 0, -tm.z);

      const ringMat = new THREE.MeshBasicMaterial({
        color: upgrades.thermalDetector ? 0x22d3ee : 0x38bdf8,
        transparent: true,
        opacity: upgrades.thermalDetector ? 0.85 : 0.45,
      });
      const rings: THREE.Mesh[] = [];
      for (let r = 0; r < 3; r++) {
        const torus = new THREE.Mesh(new THREE.TorusGeometry(tm.radius * 0.75, 0.36, 8, 24), ringMat);
        torus.rotation.x = Math.PI / 2;
        torus.position.y = 8 + r * (tm.height / 3);
        g.add(torus);
        rings.push(torus);
      }

      if (upgrades.thermalDetector) {
        const beacon = new THREE.Mesh(
          new THREE.CylinderGeometry(1.8, tm.radius * 0.5, tm.height * 1.55, 14, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0x22d3ee,
            transparent: true,
            opacity: 0.16,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        beacon.position.y = tm.height * 0.78;
        g.add(beacon);
      }
      scene.add(g);
      return { data: tm, rings };
    });

    // 3e. Floating Golden Origami Stars (+20 pts each!)
    const starEntries = c.stars.map((st) => {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(st.radius * 0.65, 0),
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.9,
          metalness: 0.6,
          roughness: 0.2,
        })
      );
      mesh.position.set(st.x, st.y, -st.z);
      scene.add(mesh);
      return { data: st, mesh, collected: false };
    });

    // 3f. 2–3 Glowing Mid-Air Sabotage Orbs
    const orbEntries = c.sabotageOrbs.map((orb) => {
      const g = new THREE.Group();
      g.position.set(orb.x, orb.y, -orb.z);
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(orb.radius * 0.65, 1),
        new THREE.MeshStandardMaterial({
          color: isPracticeNow ? 0x64748b : 0xd946ef,
          emissive: isPracticeNow ? 0x334155 : 0xe879f9,
          emissiveIntensity: isPracticeNow ? 0.3 : 1.3,
          roughness: 0.15,
        })
      );
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(orb.radius * 0.95, 0.24, 8, 22),
        new THREE.MeshBasicMaterial({
          color: isPracticeNow ? 0x94a3b8 : 0xf5d0fe,
          transparent: true,
          opacity: 0.85,
        })
      );
      g.add(core, halo);
      scene.add(g);
      return { data: orb, group: g, halo, hit: false };
    });

    // ----------------------------------------------------------------------
    // 4. CHARACTER THROWING HAND, 3D FOLDED PAPER AIRPLANE & CLIFF WINDSOCK
    // ----------------------------------------------------------------------
    const handGroup = new THREE.Group();
    handGroup.position.set(0.55, launchAlt - 0.85, 0.6);
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.75 });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.58, 3.8, 10), sleeveMat);
    forearm.rotation.x = Math.PI / 2.2;
    forearm.position.set(0.5, -1.1, 2.5);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 10), skinMat);
    palm.scale.set(1.0, 0.75, 1.2);
    palm.position.set(0, -0.35, 0.5);
    handGroup.add(forearm, palm);
    scene.add(handGroup);

    const planeMesh = buildPaperAirplaneMesh(upgrades, planeStatus, activeDebuff);
    planeMesh.position.set(0, launchAlt, 0);
    scene.add(planeMesh);

    // 3D Windsock at cliff edge
    const windsockBase = new THREE.Group();
    windsockBase.position.set(11.5, c.cliffHeight, -4.5);
    const wsPole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 9, 8), fenceMat);
    wsPole.position.y = 4.5;
    windsockBase.add(wsPole);
    const windsockPivot = new THREE.Group();
    windsockPivot.position.set(0, 8.6, 0);
    const sockSegs: THREE.Mesh[] = [];
    for (let s = 0; s < 5; s++) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65 - s * 0.09, 0.74 - s * 0.09, 1.0, 10, 1, true),
        new THREE.MeshStandardMaterial({
          color: s % 2 === 0 ? 0xf97316 : 0xf8fafc,
          side: THREE.DoubleSide,
        })
      );
      seg.rotation.z = -Math.PI / 2;
      seg.position.x = 0.6 + s * 0.92;
      windsockPivot.add(seg);
      sockSegs.push(seg);
    }
    windsockBase.add(windsockPivot);
    scene.add(windsockBase);

    // 3D Launch Arc Preview Dots
    const MAX_ARC_DOTS = 36;
    const arcDots: THREE.Mesh[] = [];
    const arcMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.92 });
    const arcGeo = new THREE.SphereGeometry(0.32, 8, 6);
    for (let i = 0; i < MAX_ARC_DOTS; i++) {
      const d = new THREE.Mesh(arcGeo, arcMat);
      d.visible = false;
      scene.add(d);
      arcDots.push(d);
    }

    // 3D Wind Ribbons across valley sky
    const effectiveLowWindZ =
      activeDebuff === 'gale_headwind' ? c.windLayers.lowZ - 4.8 : c.windLayers.lowZ;
    const effectiveHighWindZ =
      activeDebuff === 'gale_headwind' ? c.windLayers.highZ - 5.4 : c.windLayers.highZ;
    const windYawRad = Math.atan2(effectiveLowWindZ, c.windLayers.lowX);
    windsockPivot.rotation.y = windYawRad;

    const windRibbons: Array<{ mesh: THREE.Mesh; speed: number }> = [];
    const ribbonMat = new THREE.MeshBasicMaterial({
      color: activeDebuff === 'gale_headwind' ? 0xfb7185 : 0xe0f2fe,
      transparent: true,
      opacity: 0.35,
    });
    const ribbonGeo = new THREE.BoxGeometry(0.16, 0.16, 8.5);
    const ribbonYaw = Math.atan2(c.windLayers.lowX, -effectiveLowWindZ);
    for (let i = 0; i < 28; i++) {
      const r = new THREE.Mesh(ribbonGeo, ribbonMat);
      r.position.set(
        (Math.random() - 0.5) * 140,
        12 + Math.random() * 44,
        -20 - Math.random() * 520
      );
      r.rotation.y = ribbonYaw;
      scene.add(r);
      windRibbons.push({ mesh: r, speed: 0.8 + Math.random() * 0.6 });
    }

    // Seasonal 3D Ambient Particles (Snow / Petals / Lanterns / Sparks)
    const PCOUNT = 180;
    const pArr = new Float32Array(PCOUNT * 3);
    for (let i = 0; i < PCOUNT; i++) {
      pArr[i * 3] = (Math.random() - 0.5) * 170;
      pArr[i * 3 + 1] = 4 + Math.random() * 68;
      pArr[i * 3 + 2] = 15 - Math.random() * 340;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
    const pPoints = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: th.particleColor,
        size: th.month === 12 ? 0.85 : 0.65,
        transparent: true,
        opacity: 0.78,
      })
    );
    scene.add(pPoints);

    // ----------------------------------------------------------------------
    // 5. SIMULATION STATE, THROW CONTROLS & SUBTLE IN-FLIGHT BANKING
    // ----------------------------------------------------------------------
    const sim = {
      state: (phase === 'completed' || locked || blockedByShredded ? 'landed' : 'ready') as
        | 'ready'
        | 'dragging'
        | 'flying'
        | 'landed',
      dragStartX: 0,
      dragStartY: 0,
      dragDx: 0,
      dragDy: 0,
      steerInput: 0, // -1..+1 subtle banking during flight!
      keyLeft: false,
      keyRight: false,
      px: 0,
      py: launchAlt,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      roll: 0,
      pitch: 0,
      yaw: 0,
      stalled: false,
      maxAltitude: launchAlt,
      flightTime: 0,
      time: 0,
      starsCollected: 0,
      orbsHit: 0,
      damageState: 'intact' as PlaneDamageCondition,
      damageCause: 'Clean Grass Landing',
      coatingSavedWaterlog: false,
      bursts: [] as BurstSpark[],
      hudTick: 0,
      eventCounter: 0,
      lastEvent: null as { id: number; text: string; color: string } | null,
    };

    const sparkGeo = new THREE.SphereGeometry(0.35, 6, 6);
    const spawnSparks = (x: number, y: number, z: number, colorHex: string, count = 10, label?: string) => {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
      for (let i = 0; i < count; i++) {
        const msh = new THREE.Mesh(sparkGeo, mat.clone());
        msh.position.set(x, y, z);
        scene.add(msh);
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 4 + Math.random() * 12;
        sim.bursts.push({
          mesh: msh,
          vx: Math.cos(ang) * spd,
          vy: 4 + Math.random() * 10,
          vz: Math.sin(ang) * spd,
          age: 0,
          maxAge: 0.6 + Math.random() * 0.35,
        });
      }
      if (label) {
        sim.eventCounter += 1;
        sim.lastEvent = { id: sim.eventCounter, text: label, color: colorHex };
      }
    };

    const downgradeDamageForMaterial = (
      raw: PlaneDamageCondition
    ): PlaneDamageCondition => {
      if (effectiveMatTier === 3 && raw === 'shredded') return 'torn_wing';
      if (effectiveMatTier >= 2 && raw === 'torn_wing') return 'minor_crumple';
      if (effectiveMatTier >= 2 && raw === 'minor_crumple') return 'intact';
      return raw;
    };

    const domEl = renderer.domElement;

    const handlePointerDown = (e: PointerEvent) => {
      const { phase: curPhase, locked: isLocked, blockedByShredded: shredded } = propsRef.current;
      if (sim.state === 'flying') {
        domEl.setPointerCapture(e.pointerId);
        const rect = domEl.getBoundingClientRect();
        const normX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        sim.steerInput = clamp(normX, -1, 1);
        return;
      }
      if (isLocked || shredded || curPhase === 'completed' || sim.state !== 'ready') return;
      domEl.setPointerCapture(e.pointerId);
      sim.state = 'dragging';
      sim.dragStartX = e.clientX;
      sim.dragStartY = e.clientY;
      sim.dragDx = 0;
      sim.dragDy = 16;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (sim.state === 'flying') {
        const rect = domEl.getBoundingClientRect();
        const normX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        sim.steerInput = clamp(normX * 1.15, -1, 1);
        return;
      }
      if (sim.state !== 'dragging') return;
      const dx = e.clientX - sim.dragStartX;
      const dy = Math.max(0, e.clientY - sim.dragStartY);
      const d = Math.hypot(dx, dy);
      if (d > MAX_PULL_PX) {
        sim.dragDx = (dx / d) * MAX_PULL_PX;
        sim.dragDy = (dy / d) * MAX_PULL_PX;
      } else {
        sim.dragDx = dx;
        sim.dragDy = dy;
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (domEl.hasPointerCapture(e.pointerId)) {
        domEl.releasePointerCapture(e.pointerId);
      }
      if (sim.state === 'flying') {
        sim.steerInput = 0;
        return;
      }
      if (sim.state !== 'dragging') return;

      const launched = computeGliderThrow(
        sim.dragDx,
        sim.dragDy,
        pitchBiasRef.current,
        propsRef.current.upgrades.strongerArm && isCustomPlane
      );
      if (launched.forceRatio < 0.12) {
        sim.state = 'ready';
        sim.dragDx = 0;
        sim.dragDy = 0;
        return;
      }

      sim.px = 0;
      sim.py = launchAlt;
      sim.pz = -1.2;
      sim.vx = launched.vx;
      sim.vy = launched.vy;
      sim.vz = launched.vz;
      sim.yaw = (launched.yawDeg * Math.PI) / 180;
      sim.pitch = (launched.pitchDeg * Math.PI) / 180;
      sim.roll = 0;
      sim.stalled = false;
      sim.flightTime = 0;
      sim.state = 'flying';
      handGroup.visible = false;
      for (const dot of arcDots) dot.visible = false;
      spawnSparks(0, launchAlt, -1.5, th.accentPrimary, 8, launched.stallRisk ? 'STEEP LAUNCH!' : 'LAUNCHED!');
      propsRef.current.onThrowStart?.();
    };

    const handleWheel = (e: WheelEvent) => {
      if (sim.state !== 'ready' && sim.state !== 'dragging') return;
      e.preventDefault();
      setPitchBiasDeg((prev) => clamp(prev + (e.deltaY < 0 ? 2 : -2), -14, 24));
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') sim.keyLeft = true;
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') sim.keyRight = true;
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') sim.keyLeft = false;
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') sim.keyRight = false;
    };

    domEl.addEventListener('pointerdown', handlePointerDown);
    domEl.addEventListener('pointermove', handlePointerMove);
    domEl.addEventListener('pointerup', handlePointerUp);
    domEl.addEventListener('pointercancel', handlePointerUp);
    domEl.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    // ----------------------------------------------------------------------
    // 6. 60 FPS AERODYNAMIC FLIGHT & RENDER LOOP
    // ----------------------------------------------------------------------
    let rafId = 0;
    let lastTs = performance.now();

    const finishFlight = (
      endingCondition: PlaneDamageCondition,
      damageCause: string
    ) => {
      if (sim.state === 'landed') return;
      sim.state = 'landed';
      const distMeters = Math.max(0, Math.round(-sim.pz));
      const scored = calculateGliderFlightScore(distMeters, sim.starsCollected);
      const isPractice =
        propsRef.current.phase === 'practice_1' || propsRef.current.phase === 'practice_2';

      spawnSparks(
        sim.px,
        Math.max(1, sim.py),
        sim.pz,
        endingCondition === 'intact' ? '#10b981' : '#f97316',
        18,
        `${distMeters}m · ${endingCondition === 'intact' ? 'CLEAN LANDING' : damageCause}`
      );

      propsRef.current.onThrowComplete({
        isPractice,
        distanceMeters: distMeters,
        maxAltitudeMeters: Math.round(sim.maxAltitude),
        starsCollected: sim.starsCollected,
        distancePoints: isPractice ? 0 : scored.distancePoints,
        starPoints: isPractice ? 0 : scored.starPoints,
        totalScore: isPractice ? 0 : scored.totalScore,
        sabotageOrbsHit: isPractice ? 0 : sim.orbsHit,
        endingCondition,
        damageCause,
        coatingSavedWaterlog: sim.coatingSavedWaterlog,
        stalled: sim.stalled,
      });
    };

    const tick = (now: number) => {
      const dt = Math.min(0.035, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;
      sim.time += dt;

      const { upgrades: upg, planeStatus: pStatus, activeDebuff: debuff } = propsRef.current;

      // Animate moving hazards (birds/balloons/turbulence)
      for (const mh of movingEntries) {
        if (mh.hitCooldown > 0) mh.hitCooldown = Math.max(0, mh.hitCooldown - dt);
        mh.curX = mh.data.baseX + Math.sin(sim.time * mh.data.speed + mh.data.phase) * mh.data.travelRangeX;
        mh.group.position.x = mh.curX;
        mh.group.position.y = mh.data.y + Math.sin(sim.time * 2.2 + mh.data.phase) * 1.4;
      }

      // Animate thermals, stars, sabotage orbs & windsock
      for (const tm of thermalEntries) {
        tm.rings.forEach((r, idx) => {
          r.position.y = ((sim.time * 12 + idx * (tm.data.height / 3)) % tm.data.height) + 2;
          r.rotation.z = sim.time * 1.8;
        });
      }
      for (const st of starEntries) {
        if (!st.collected) {
          st.mesh.rotation.y = sim.time * 2.4;
          st.mesh.rotation.x = sim.time * 1.2;
        }
      }
      for (const oe of orbEntries) {
        if (!oe.hit) {
          oe.group.rotation.y = sim.time * 2.0;
          oe.halo.rotation.x = sim.time * 2.5;
        }
      }

      const windMag = Math.hypot(c.windLayers.lowX, effectiveLowWindZ);
      const sockWaveFreq = 5 + windMag * 1.6;
      sockSegs.forEach((seg, idx) => {
        seg.position.y = -(1 - clamp(windMag / 5, 0.3, 1)) * idx * 0.25 + Math.sin(sim.time * sockWaveFreq - idx) * 0.16;
      });

      // Keep ambient particles & wind ribbons flowing around camera
      const posAttr = pGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < PCOUNT; i++) {
        let px = posAttr.getX(i) + c.windLayers.lowX * 1.4 * dt;
        let py = posAttr.getY(i) - (th.month === 1 ? -2.2 : 3.4) * dt;
        let pz = posAttr.getZ(i) - effectiveLowWindZ * 1.4 * dt;
        if (py < 2) py = 65;
        if (py > 70) py = 4;
        if (pz > camPos.z + 30) pz = camPos.z - 280;
        if (pz < camPos.z - 310) pz = camPos.z + 15;
        if (px > camPos.x + 95) px = camPos.x - 95;
        if (px < camPos.x - 95) px = camPos.x + 95;
        posAttr.setXYZ(i, px, py, pz);
      }
      posAttr.needsUpdate = true;

      for (const wr of windRibbons) {
        wr.mesh.position.x += c.windLayers.lowX * 4.2 * wr.speed * dt;
        wr.mesh.position.z -= effectiveLowWindZ * 4.2 * wr.speed * dt;
        if (wr.mesh.position.z > camPos.z + 25) wr.mesh.position.z = camPos.z - 380;
        if (wr.mesh.position.z < camPos.z - 400) wr.mesh.position.z = camPos.z + 10;
        if (wr.mesh.position.x > camPos.x + 90) wr.mesh.position.x = camPos.x - 90;
        if (wr.mesh.position.x < camPos.x - 90) wr.mesh.position.x = camPos.x + 90;
      }

      // Burst sparks
      for (let i = sim.bursts.length - 1; i >= 0; i--) {
        const b = sim.bursts[i];
        b.age += dt;
        b.vy -= 18 * dt;
        b.mesh.position.x += b.vx * dt;
        b.mesh.position.y = Math.max(0.2, b.mesh.position.y + b.vy * dt);
        b.mesh.position.z += b.vz * dt;
        const m = b.mesh.material as THREE.MeshBasicMaterial;
        m.opacity = Math.max(0, 1 - b.age / b.maxAge);
        if (b.age >= b.maxAge) {
          scene.remove(b.mesh);
          m.dispose();
          sim.bursts.splice(i, 1);
        }
      }

      // Pre-launch dragging preview & 3D parabolic arc
      const activeThrow =
        sim.state === 'dragging'
          ? computeGliderThrow(
              sim.dragDx,
              sim.dragDy,
              pitchBiasRef.current,
              upg.strongerArm && isCustomPlane
            )
          : null;

      if (activeThrow) {
        const pullBackZ = activeThrow.forceRatio * 3.8;
        handGroup.position.set(0.55 - activeThrow.yawDeg * 0.04, launchAlt - 0.85, 0.6 + pullBackZ);
        planeMesh.position.set(-activeThrow.yawDeg * 0.04, launchAlt, pullBackZ);
        planeMesh.rotation.set(
          (activeThrow.pitchDeg * Math.PI) / 180,
          -(activeThrow.yawDeg * Math.PI) / 180,
          0
        );

        const colHex = activeThrow.stallRisk ? '#ef4444' : powerColorHex(activeThrow.forceRatio);
        arcMat.color.set(colHex);

        let ax = planeMesh.position.x;
        let ay = planeMesh.position.y;
        let az = planeMesh.position.z;
        let avx = activeThrow.vx;
        let avy = activeThrow.vy;
        let avz = activeThrow.vz;
        const stepDt = 0.085;
        const liftFactor = matMeta.liftBonus * (upg.widerWingspan && isCustomPlane ? 1.15 : 1.0);

        for (let i = 0; i < MAX_ARC_DOTS; i++) {
          const dot = arcDots[i];
          if (activeThrow.forceRatio < 0.1 || ay < 0.5) {
            dot.visible = false;
            continue;
          }
          const hSpd = Math.hypot(avx, avz);
          const lift = Math.min(GRAVITY * 0.86, hSpd * 0.31 * liftFactor);
          avy += (lift - GRAVITY) * stepDt;
          avx += c.windLayers.lowX * 0.4 * stepDt;
          avz -= effectiveLowWindZ * 0.4 * stepDt;
          avx *= Math.exp(-0.08 * stepDt);
          avz *= Math.exp(-0.08 * stepDt);
          ax += avx * stepDt;
          ay += avy * stepDt;
          az += avz * stepDt;
          dot.position.set(ax, Math.max(0.4, ay), az);
          dot.scale.setScalar(lerp(1.15, 0.45, i / MAX_ARC_DOTS));
          dot.visible = true;
        }
      } else if (sim.state === 'ready') {
        handGroup.visible = true;
        handGroup.position.set(0.55, launchAlt - 0.85 + Math.sin(sim.time * 2.4) * 0.12, 0.6);
        planeMesh.position.set(0, launchAlt + Math.sin(sim.time * 2.4) * 0.12, 0);
        planeMesh.rotation.set(
          ((12 + pitchBiasRef.current) * Math.PI) / 180,
          0,
          Math.sin(sim.time * 1.8) * 0.04
        );
      }

      // --------------------------------------------------------------------
      // AERODYNAMIC 3D GLIDE PHYSICS (WHILE FLYING)
      // --------------------------------------------------------------------
      if (sim.state === 'flying') {
        sim.flightTime += dt;
        const subSteps = 2;
        const subDt = dt / subSteps;

        const isSoggyActive =
          (isCustomPlane && pStatus.condition === 'waterlogged') || debuff === 'soggy_paper';
        const isCrumpledActive =
          (isCustomPlane && pStatus.condition === 'minor_crumple') || debuff === 'crumpled_nose';
        const isTornActive = isCustomPlane && pStatus.condition === 'torn_wing';
        const hasTailFin = upg.tailFin && isCustomPlane;
        const hasWideWing = upg.widerWingspan && isCustomPlane;

        const keySteer = (sim.keyRight ? 1 : 0) - (sim.keyLeft ? 1 : 0);
        const totalSteer = clamp(sim.steerInput + keySteer, -1, 1);

        for (let step = 0; step < subSteps; step++) {
          const speed = Math.hypot(sim.vx, sim.vy, sim.vz);
          const forwardSpd = Math.hypot(sim.vx, sim.vz);
          const curPitchRad = Math.atan2(sim.vy, Math.max(0.5, forwardSpd));

          // Stall detection: steep climb loses forward airspeed -> stalls & noses down!
          const stallPitchThreshold = hasTailFin ? 0.72 : 0.58; // ~41° vs ~33°
          if (curPitchRad > stallPitchThreshold && forwardSpd < 19) {
            if (!sim.stalled) {
              sim.stalled = true;
              spawnSparks(sim.px, sim.py, sim.pz, '#ef4444', 10, 'STALL! NOSE DIVE!');
            }
            sim.vy -= GRAVITY * 1.45 * subDt;
            sim.vz *= Math.exp(-0.65 * subDt);
          }

          // Aerodynamic Lift-to-Drag Glide Ratio
          const soggyPenalty = isSoggyActive ? 0.74 : 1.0;
          const liftMult = matMeta.liftBonus * (hasWideWing ? 1.18 : 1.0) * soggyPenalty;
          const stallPenalty = sim.stalled ? 0.45 : 1.0;
          const aeroLift = Math.min(GRAVITY * 0.93, forwardSpd * 0.365 * liftMult * stallPenalty);

          // Pitch-to-momentum glide conversion (diving slightly converts altitude to forward speed!)
          if (sim.vy < -2 && !sim.stalled) {
            const glideGain = Math.min(6.5, -sim.vy * 0.24 * liftMult);
            sim.vz -= glideGain * subDt;
          }

          // Subtle Banking / Steering + Damaged Plane Pull / Wobble
          const tornPull = isTornActive ? 5.6 : 0;
          const wobble = isCrumpledActive ? Math.sin(sim.time * 7.5) * 3.8 : 0;
          const bankAccel = totalSteer * 11.5 + tornPull + wobble;
          sim.vx += bankAccel * subDt;

          // 3D Wind Layers (low vs high altitude; Tail Fin cuts crosswind by 55%!)
          const altBlend = clamp(sim.py / 55, 0, 1);
          const windX = lerp(c.windLayers.lowX, c.windLayers.highX, altBlend) * (hasTailFin ? 0.45 : 1.0);
          const windZ = lerp(effectiveLowWindZ, effectiveHighWindZ, altBlend);
          sim.vx += windX * 0.75 * subDt;
          sim.vz -= windZ * 0.75 * subDt;

          // Gravity + Aerodynamic Drag
          const effGrav = GRAVITY * (isSoggyActive ? 1.26 : 1.0);
          sim.vy += (aeroLift - effGrav) * subDt;

          const dragRate = (isSoggyActive ? 0.14 : 0.082) * (hasWideWing ? 0.9 : 1.0);
          const damp = Math.exp(-dragRate * subDt);
          sim.vx *= damp;
          sim.vz *= damp;

          // Thermal Updraft Rings (warm rising air columns!)
          for (const tm of thermalEntries) {
            const hd = Math.hypot(sim.px - tm.data.x, -sim.pz - tm.data.z);
            if (hd < tm.data.radius && sim.py < tm.data.height + 16) {
              sim.vy += tm.data.liftStrength * subDt;
              sim.vz -= 4.2 * subDt; // warm tailwind surge
              sim.stalled = false;
              if (Math.random() < 0.12) {
                spawnSparks(sim.px, sim.py - 1, sim.pz, '#22d3ee', 4, 'THERMAL LIFT!');
              }
            }
          }

          // Integrate 3D flight position
          sim.px += sim.vx * subDt;
          sim.py += sim.vy * subDt;
          sim.pz += sim.vz * subDt;
          sim.px = clamp(sim.px, -c.valleyHalfWidth + 6, c.valleyHalfWidth - 6);
          sim.maxAltitude = Math.max(sim.maxAltitude, sim.py);

          // Collect Golden Origami Stars (+20 pts!)
          for (const st of starEntries) {
            if (st.collected) continue;
            const d = Math.hypot(sim.px - st.data.x, sim.py - st.data.y, -sim.pz - st.data.z);
            if (d < st.data.radius + 2.8) {
              st.collected = true;
              st.mesh.visible = false;
              sim.starsCollected += 1;
              spawnSparks(st.data.x, st.data.y, -st.data.z, '#facc15', 14, isPracticeNow ? 'STAR!' : '+20 STAR!');
            }
          }

          // Fly through Sabotage Orbs
          for (const oe of orbEntries) {
            if (oe.hit) continue;
            const d = Math.hypot(sim.px - oe.data.x, sim.py - oe.data.y, -sim.pz - oe.data.z);
            if (d < oe.data.radius + 3.0) {
              oe.hit = true;
              oe.group.visible = false;
              sim.orbsHit += 1;
              spawnSparks(
                oe.data.x,
                oe.data.y,
                -oe.data.z,
                isPracticeNow ? '#94a3b8' : '#e879f9',
                16,
                isPracticeNow ? 'ORB (Practice)' : 'SABOTAGE ORB!'
              );
            }
          }

          // Mid-Air Moving Hazards (Flocks of birds, balloons, turbulence)
          for (const mh of movingEntries) {
            if (mh.hitCooldown > 0) continue;
            const d = Math.hypot(sim.px - mh.curX, sim.py - mh.group.position.y, -sim.pz - mh.data.z);
            if (d < mh.data.radius + 2.0) {
              mh.hitCooldown = 1.2;
              if (mh.data.kind === 'bird_flock') {
                sim.vx += (Math.random() > 0.5 ? 1 : -1) * 9;
                sim.vy -= 5;
                sim.damageState = downgradeDamageForMaterial('torn_wing');
                sim.damageCause = 'Clipped Mid-Air Bird Flock';
                spawnSparks(sim.px, sim.py, sim.pz, '#f97316', 12, 'BIRD STRIKE!');
              } else if (mh.data.kind === 'balloon') {
                sim.vz *= 0.68;
                sim.vy += 4;
                if (sim.damageState === 'intact') {
                  sim.damageState = downgradeDamageForMaterial('minor_crumple');
                  sim.damageCause = 'Bumped Floating Balloon';
                }
                spawnSparks(sim.px, sim.py, sim.pz, '#fb7185', 12, 'BALLOON BUMP!');
              } else {
                sim.vx += (Math.random() - 0.5) * 14;
                sim.vy += (Math.random() - 0.5) * 9;
                spawnSparks(sim.px, sim.py, sim.pz, '#94a3b8', 8, 'TURBULENCE!');
              }
            }
          }

          // Sharp & Destructive Hazards
          for (const sh of c.sharpHazards) {
            if (
              Math.abs(sim.px - sh.x) < sh.width * 0.55 + 1.5 &&
              Math.abs(-sim.pz - sh.z) < 4.8 &&
              sim.py < sh.height + 1.5
            ) {
              const cond = downgradeDamageForMaterial(sh.causes);
              const labelMap: Record<typeof sh.kind, string> = {
                barbed_fence: 'Hit Barbed-Wire Fence',
                weathervane: 'Sliced by Metal Weathervane',
                thorny_tree: 'Clipped Thorny Tree Branches',
                jagged_rock: 'Crashed into Jagged Rocks',
              };
              finishFlight(cond, labelMap[sh.kind]);
              break;
            }
          }
          if (sim.state !== 'flying') break;

          // Ground / Water Touchdown (past launch cliff!)
          const overCliff = sim.pz > -10 && Math.abs(sim.px) < 28;
          const floorY = overCliff ? c.cliffHeight : 0.85;
          if (sim.py <= floorY || -sim.pz >= c.maxCourseMeters || (speed < 2.5 && sim.flightTime > 1.2)) {
            sim.py = floorY;
            const downrangeM = -sim.pz;

            // Check Water Hazards (River, Pond, Puddle)
            const landedInWater = c.waterZones.find((wz) =>
              wz.kind === 'river'
                ? Math.abs(downrangeM - wz.z) <= wz.length * 0.55
                : Math.hypot(sim.px - wz.x, downrangeM - wz.z) <= wz.width * 0.55
            );

            if (landedInWater) {
              if (upg.protectiveCoatingCount > 0 && !sim.coatingSavedWaterlog) {
                sim.coatingSavedWaterlog = true;
                spawnSparks(sim.px, 1.5, sim.pz, '#34d399', 14, 'COATING REPELLED WATER!');
                finishFlight(
                  sim.damageState,
                  sim.damageState === 'intact'
                    ? 'Protective Coating Saved Water Landing!'
                    : sim.damageCause
                );
              } else {
                finishFlight(
                  'waterlogged',
                  landedInWater.kind === 'river'
                    ? 'Splashed into Valley River'
                    : landedInWater.kind === 'pond'
                    ? 'Waterlogged in Valley Pond'
                    : 'Soaked in Muddy Puddle'
                );
              }
            } else if (sim.vy < -15.5 || sim.stalled) {
              const cond =
                sim.damageState !== 'intact'
                  ? sim.damageState
                  : downgradeDamageForMaterial('minor_crumple');
              finishFlight(cond, sim.stalled ? 'Hard Stall Nose-Dive' : 'Hard Nose Impact');
            } else {
              finishFlight(
                sim.damageState,
                sim.damageState === 'intact' ? 'Clean Grass Field Landing' : sim.damageCause
              );
            }
            break;
          }
        }

        // Update 3D Airplane orientation (smooth pitch, yaw & banking roll!)
        const hSpd = Math.max(0.5, Math.hypot(sim.vx, sim.vz));
        const targetPitch = clamp(Math.atan2(sim.vy, hSpd), -0.75, 0.72);
        const targetYaw = Math.atan2(-sim.vx, -sim.vz);
        const targetRoll = clamp(-totalSteer * 0.48 - (isTornActive ? 0.25 : 0), -0.65, 0.65);
        sim.pitch = lerp(sim.pitch, targetPitch, Math.min(1, dt * 7));
        sim.yaw = lerp(sim.yaw, targetYaw, Math.min(1, dt * 7));
        sim.roll = lerp(sim.roll, targetRoll, Math.min(1, dt * 8));

        planeMesh.position.set(sim.px, sim.py, sim.pz);
        planeMesh.rotation.order = 'YXZ';
        planeMesh.rotation.set(sim.pitch, sim.yaw, sim.roll);
      }

      // --------------------------------------------------------------------
      // SMOOTH 3RD-PERSON OVER-THE-SHOULDER & CHASE CAMERA
      // --------------------------------------------------------------------
      const desiredCam = new THREE.Vector3(1.6, launchAlt + 2.8, 9.5);
      const desiredLook = new THREE.Vector3(0, launchAlt - 3.0, -85);

      if (activeThrow) {
        desiredCam.set(
          1.4 - activeThrow.yawDeg * 0.08,
          launchAlt + 2.6 - activeThrow.forceRatio * 0.4,
          9.8 + activeThrow.forceRatio * 2.4
        );
        desiredLook.set(
          activeThrow.yawDeg * 2.5,
          launchAlt + (activeThrow.pitchDeg - 14) * 1.1,
          -95
        );
      } else if (sim.state === 'flying') {
        desiredCam.set(
          sim.px * 0.92,
          Math.max(4.5, sim.py + 4.8),
          sim.pz + 13.5
        );
        desiredLook.set(sim.px, Math.max(1.5, sim.py - 1.2), sim.pz - 36);
      } else if (sim.state === 'landed' && sim.flightTime > 0.1) {
        desiredCam.set(sim.px + 7, Math.max(7, sim.py + 8), sim.pz + 16);
        desiredLook.set(sim.px, Math.max(1, sim.py), sim.pz);
      }

      const camSmooth = 1 - Math.exp(-5.2 * dt);
      camPos.lerp(desiredCam, camSmooth);
      camLook.lerp(desiredLook, camSmooth);
      camera.position.copy(camPos);
      camera.lookAt(camLook);

      renderer.render(scene, camera);

      sim.hudTick += dt;
      if (sim.hudTick >= 0.065) {
        sim.hudTick = 0;
        const speedNow = Math.round(Math.hypot(sim.vx, sim.vy, sim.vz));
        setHud({
          phaseState: sim.state,
          forcePct: activeThrow ? Math.round(activeThrow.forceRatio * 100) : 0,
          yawDeg: activeThrow ? Math.round(activeThrow.yawDeg) : 0,
          pitchDeg: activeThrow
            ? Math.round(activeThrow.pitchDeg)
            : Math.round(12 + pitchBiasRef.current),
          stallWarning: Boolean(activeThrow?.stallRisk || sim.stalled),
          distanceMeters: Math.max(0, Math.round(-sim.pz)),
          altitudeMeters: Math.max(0, Math.round(sim.py)),
          airspeedMs: speedNow,
          starsCollected: sim.starsCollected,
          orbsHit: sim.orbsHit,
          windSpeedKt: Math.round(windMag * 4.5),
          windDirLabel: windCompassLabel(c.windLayers.lowX, effectiveLowWindZ),
          eventBanner: sim.lastEvent,
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      domEl.removeEventListener('pointerdown', handlePointerDown);
      domEl.removeEventListener('pointermove', handlePointerMove);
      domEl.removeEventListener('pointerup', handlePointerUp);
      domEl.removeEventListener('pointercancel', handlePointerUp);
      domEl.removeEventListener('wheel', handleWheel);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      skyTex.dispose();
      valleyTex.dispose();
      signTextures.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, [
    course,
    theme,
    throwNonce,
    phase,
    locked,
    blockedByShredded,
    activeDebuff,
    upgrades.materialTier,
    upgrades.widerWingspan,
    upgrades.strongerArm,
    upgrades.tailFin,
    upgrades.thermalDetector,
    upgrades.protectiveCoatingCount,
    planeStatus.activePlaneMode,
    planeStatus.condition,
  ]);

  const barColor = hud.stallWarning ? '#ef4444' : powerColorHex(hud.forcePct / 100);

  return (
    <div className="relative w-full max-w-[700px] mx-auto select-none">
      {/* Three.js 3D Valley Viewport */}
      <div
        ref={mountRef}
        className="w-full aspect-[720/480] rounded-2xl overflow-hidden shadow-2xl border border-white/15 bg-slate-950 cursor-grab active:cursor-grabbing"
      />

      {/* TOP-LEFT HUD: Throw Power / Pitch OR Live Flight Telemetry */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1.5">
        {hud.phaseState === 'flying' || hud.phaseState === 'landed' ? (
          <div className="px-3 py-2 rounded-xl bg-slate-950/80 backdrop-blur-sm border border-sky-400/35 text-white shadow-lg min-w-[205px]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] font-bold uppercase text-sky-300">Distance</span>
              <span className="text-lg font-black font-mono text-white">
                {hud.distanceMeters}m
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[10.5px] font-mono text-slate-300">
              <span>ALT {hud.altitudeMeters}m</span>
              <span>SPD {hud.airspeedMs} m/s</span>
              <span className="text-amber-300">★ {hud.starsCollected}</span>
            </div>
          </div>
        ) : (
          <div
            className="px-3 py-2 rounded-xl bg-slate-950/80 backdrop-blur-sm border text-white shadow-lg min-w-[210px]"
            style={{ borderColor: hud.phaseState === 'dragging' ? `${barColor}aa` : 'rgba(255,255,255,0.16)' }}
          >
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wide">
              <span className="text-slate-300">Throw Power</span>
              <span style={{ color: hud.phaseState === 'dragging' ? barColor : '#94a3b8' }}>
                {hud.forcePct}%
              </span>
            </div>
            <div className="mt-1 h-2 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-75"
                style={{
                  width: `${Math.max(hud.phaseState === 'dragging' ? 5 : 0, hud.forcePct)}%`,
                  background: 'linear-gradient(90deg, #22c55e, #facc15, #f97316, #ef4444)',
                }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10.5px] font-mono text-slate-200">
              <span>
                YAW {Math.abs(hud.yawDeg)}°{hud.yawDeg > 0 ? 'R' : hud.yawDeg < 0 ? 'L' : 'C'}
              </span>
              <span className={hud.stallWarning ? 'text-rose-400 font-bold' : 'text-emerald-300'}>
                PITCH {hud.pitchDeg}°{hud.stallWarning ? ' STALL!' : ''}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* TOP-RIGHT HUD: 3D Valley Wind Speed & Direction */}
      <div className="pointer-events-none absolute top-3 right-3 px-3 py-2 rounded-xl bg-slate-950/80 backdrop-blur-sm border border-white/15 text-right shadow-lg">
        <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
          {upgrades.tailFin && planeStatus.activePlaneMode === 'custom'
            ? 'Tail Fin (-55% Crosswind)'
            : 'Valley Wind'}
        </div>
        <div
          className={`text-xs font-extrabold ${
            activeDebuff === 'gale_headwind' ? 'text-rose-300' : 'text-sky-300'
          }`}
        >
          {hud.windSpeedKt} kt · {hud.windDirLabel}
        </div>
      </div>

      {/* RIGHT-EDGE PITCH ANGLE ADJUSTER (Before Throw) */}
      {(hud.phaseState === 'ready' || hud.phaseState === 'dragging') &&
        phase !== 'completed' &&
        !locked &&
        !blockedByShredded && (
          <div className="absolute right-3 bottom-12 flex flex-col items-center gap-1 bg-slate-950/80 backdrop-blur-sm border border-white/15 rounded-xl p-1.5 shadow-lg">
            <button
              type="button"
              onClick={() => setPitchBiasDeg((v) => clamp(v + 3, -14, 24))}
              title="Raise launch pitch (too steep stalls!)"
              className="w-7 h-6 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
            >
              +
            </button>
            <span className="text-[9px] font-extrabold text-amber-300 uppercase">Pitch</span>
            <span className="text-[10px] font-mono text-white font-bold">
              {pitchBiasDeg >= 0 ? `+${pitchBiasDeg}°` : `${pitchBiasDeg}°`}
            </span>
            <button
              type="button"
              onClick={() => setPitchBiasDeg((v) => clamp(v - 3, -14, 24))}
              title="Lower launch pitch"
              className="w-7 h-6 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
            >
              −
            </button>
          </div>
        )}

      {/* SHREDDED BLOCK OVERLAY */}
      {blockedByShredded && (
        <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs rounded-2xl flex flex-col items-center justify-center p-6 text-center">
          <p className="text-sm font-extrabold text-rose-300">
            Custom Plane Shredded — Cannot Launch!
          </p>
          <p className="text-xs text-slate-300 mt-1 max-w-sm">
            Rebuild your custom fold in the Shop / Hangar or switch back to the{' '}
            <strong>Base Free Fold (0 pts)</strong> to fly immediately.
          </p>
        </div>
      )}

      {/* FLOATING IN-FLIGHT EVENT POPUP */}
      {hud.eventBanner && (
        <div
          key={hud.eventBanner.id}
          className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-950/85 border border-white/20 text-xs font-extrabold tracking-wide shadow-xl animate-bounce"
          style={{ color: hud.eventBanner.color }}
        >
          {hud.eventBanner.text}
        </div>
      )}

      {/* BOTTOM CONTROLS HINT */}
      {!blockedByShredded && phase !== 'completed' && !locked && (
        <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-full bg-slate-950/80 border border-white/15 text-[10.5px] font-semibold text-slate-100 whitespace-nowrap shadow">
          {hud.phaseState === 'flying'
            ? 'Move / drag Left & Right (or A / D) to bank into thermals & dodge hazards!'
            : 'Pull back to throw · Drag L/R to aim · Scroll or ± for Pitch · Release to glide!'}
        </div>
      )}
    </div>
  );
};
