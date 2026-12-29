import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type {
  DailyMapLayout,
  DailyShotPhase,
  PlayerUpgradesState,
  SabotageDebuffType,
  SeasonTheme,
  ShotOutcome,
} from './seasonFlingTypes';
import { calculateShotScore } from './seasonFlingMapGen';

interface SeasonFlingCanvasProps {
  map: DailyMapLayout;
  theme: SeasonTheme;
  phase: DailyShotPhase;
  upgrades: PlayerUpgradesState;
  activeDebuff: SabotageDebuffType | null;
  locked: boolean;
  shotNonce: number; // increments when resetting projectile for next shot
  onShotStart?: () => void;
  onShotComplete: (outcome: ShotOutcome) => void;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

interface HudTelemetry {
  dragging: boolean;
  forcePct: number;
  yawDeg: number;
  pitchDeg: number;
  windSpeed: number;
  windDirLabel: string;
  ringsHit: number;
  orbsHit: number;
  floatingEvent: { id: number; text: string; color: string } | null;
}

// World scale: 1 Three.js unit = 10 map units
const WORLD_SCALE = 0.1;
const BALL_RADIUS = 1.15;
const SLING_Y = 5.4;
const FORK_HALF_W = 2.05;
const MAX_PULL_PX = 160;
const MAX_LAUNCH_SPEED = 45.5;
const GRAVITY = 38.0;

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

function mapToThree(map: DailyMapLayout, mx: number, my: number): { x: number; z: number } {
  return {
    x: (mx - map.width / 2) * WORLD_SCALE,
    z: -(map.launchPos.y - my) * WORLD_SCALE, // negative Z is downrange toward distant target
  };
}

function threeToMap(map: DailyMapLayout, tx: number, tz: number): { mx: number; my: number } {
  return {
    mx: tx / WORLD_SCALE + map.width / 2,
    my: map.launchPos.y + tz / WORLD_SCALE,
  };
}

function compassLabel(wx: number, wz: number): string {
  const mag = Math.hypot(wx, wz);
  if (mag < 0.4) return 'CALM';
  // -Z = Tailwind (blowing downrange), +Z = Headwind, +X = Right, -X = Left
  const deg = (Math.atan2(wx, -wz) * 180) / Math.PI;
  const norm = (deg + 360) % 360;
  const dirs = ['TAIL', 'TAIL-R', 'RIGHT', 'HEAD-R', 'HEAD', 'HEAD-L', 'LEFT', 'TAIL-L'];
  return dirs[Math.round(norm / 45) % 8];
}

/**
 * Pure deterministic 3D slingshot launch solver used by both Three.js WebGL & unit tests.
 * - Dragging backward (+dragDy) controls power / distance.
 * - Dragging left/right (dragDx) aims horizontal yaw (classic opposite-pull slingshot).
 * - Vertical loft angle responds to pull depth plus fine elevation offset (arcBiasDeg).
 */
export function computeSlingshot3DLaunch(
  dragDx: number,
  dragDy: number,
  arcBiasDeg: number,
  heavyIronDebuff: boolean
): {
  forceRatio: number;
  yawDeg: number;
  pitchDeg: number;
  vx: number;
  vy: number;
  vz: number;
  pouchX: number;
  pouchY: number;
  pouchZ: number;
} {
  const backPull = clamp(dragDy, 0, MAX_PULL_PX);
  const sidePull = clamp(dragDx, -MAX_PULL_PX * 0.9, MAX_PULL_PX * 0.9);
  const pullDist = Math.min(MAX_PULL_PX, Math.hypot(sidePull, backPull));
  const forceRatio = clamp(pullDist / MAX_PULL_PX, 0, 1);

  const maxYawRad = (34 * Math.PI) / 180;
  const yawRad = clamp((-sidePull / (MAX_PULL_PX * 0.85)) * maxYawRad, -maxYawRad, maxYawRad);

  // Base loft scales smoothly with pull depth (18° flat -> 34° high), modified by arcBiasDeg (-10..+16)
  const basePitch = lerp(18, 34, clamp(backPull / MAX_PULL_PX, 0, 1));
  const pitchDeg = clamp(basePitch + arcBiasDeg, 12, 48);
  const pitchRad = (pitchDeg * Math.PI) / 180;

  const heavyMult = heavyIronDebuff ? 0.82 : 1.0;
  const speed = forceRatio * MAX_LAUNCH_SPEED * heavyMult;

  const horiz = speed * Math.cos(pitchRad);
  const vx = Math.sin(yawRad) * horiz;
  const vz = -Math.cos(yawRad) * horiz; // negative Z shoots downrange
  const vy = Math.sin(pitchRad) * speed;

  // 3D world position of pulled leather pouch behind the fork (+Z is toward camera)
  const pouchX = clamp(sidePull * 0.028, -3.6, 3.6);
  const pouchZ = clamp(backPull * 0.036, 0, 5.2);
  const pouchY = SLING_Y - clamp(backPull * 0.011, 0, 1.5);

  return {
    forceRatio,
    yawDeg: (yawRad * 180) / Math.PI,
    pitchDeg,
    vx,
    vy,
    vz,
    pouchX,
    pouchY,
    pouchZ,
  };
}

/**
 * Generates a vibrant procedural CanvasTexture sky dome matching the month's season theme.
 */
function createSkyTexture(theme: SeasonTheme): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, theme.bgGradient[0]);
    grad.addColorStop(0.55, theme.bgGradient[1]);
    grad.addColorStop(0.86, theme.arenaSurface);
    grad.addColorStop(1, '#020617');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle stars on dark night/twilight seasons (Jan, Jul, Sep, Oct, Nov, Dec)
    if ([1, 7, 9, 10, 11, 12].includes(theme.month)) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 0; i < 95; i++) {
        const sx = (i * 73) % 512;
        const sy = ((i * 41) % 130) + 6;
        const r = i % 5 === 0 ? 1.5 : 0.8;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Horizon sun/moon glow directly downrange
    const glow = ctx.createRadialGradient(256, 138, 8, 256, 138, 120);
    glow.addColorStop(0, `${theme.accentSecondary}88`);
    glow.addColorStop(0.45, `${theme.accentPrimary}28`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 512, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a crisp procedural turf/snow/grid ground texture for the 3D valley course.
 */
function createGroundTexture(theme: SeasonTheme): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    const baseHex =
      theme.month === 12
        ? '#cbd5e1'
        : theme.month === 4
        ? '#b45309'
        : theme.month === 2
        ? '#4c0519'
        : theme.month === 10
        ? '#1e1b4b'
        : theme.arenaSurface;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle distance stripes & grid lines for crystal-clear 3D depth perception
    ctx.fillStyle = theme.month === 12 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.035)';
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(0, y, 512, 32);
    }
    ctx.strokeStyle = theme.month === 12 ? 'rgba(14,165,233,0.2)' : 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Aligns a vertical Three.js cylinder mesh so its endpoints span exactly from point A to point B.
 */
function positionBandCylinder(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(0.05, dir.length());
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
}

export const SeasonFlingCanvas: React.FC<SeasonFlingCanvasProps> = ({
  map,
  theme,
  phase,
  upgrades,
  activeDebuff,
  locked,
  shotNonce,
  onShotStart,
  onShotComplete,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [arcBiasDeg, setArcBiasDeg] = useState<number>(0);
  const arcBiasRef = useRef<number>(0);
  arcBiasRef.current = arcBiasDeg;

  const propsRef = useRef({
    map,
    theme,
    phase,
    upgrades,
    activeDebuff,
    locked,
    onShotStart,
    onShotComplete,
  });
  propsRef.current = {
    map,
    theme,
    phase,
    upgrades,
    activeDebuff,
    locked,
    onShotStart,
    onShotComplete,
  };

  const windMultInit = activeDebuff === 'reverse_wind' ? -1.45 : 1.0;
  const windAxInit = map.windVector.x * WORLD_SCALE * 0.42 * windMultInit;
  const windAzInit = map.windVector.y * WORLD_SCALE * 0.42 * windMultInit;

  const [hud, setHud] = useState<HudTelemetry>({
    dragging: false,
    forcePct: 0,
    yawDeg: 0,
    pitchDeg: 24,
    windSpeed: Math.round(Math.hypot(windAxInit, windAzInit) * 5.2),
    windDirLabel: compassLabel(windAxInit, windAzInit),
    ringsHit: 0,
    orbsHit: 0,
    floatingEvent: null,
  });

  // Reset elevation bias gently on new map/day
  useEffect(() => {
    setArcBiasDeg(0);
  }, [map.seedDateMmDdYyyy, map.month]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const m = map;
    const th = theme;
    const effectiveTargetRadius =
      (activeDebuff === 'shrunk_target' ? m.targetRadius * 0.68 : m.targetRadius) * WORLD_SCALE;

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
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const fogColorHex =
      activeDebuff === 'foggy_screen'
        ? '#cbd5e1'
        : th.month === 12
        ? '#1e3a5f'
        : th.bgGradient[1];
    scene.background = new THREE.Color(th.bgGradient[0]);
    scene.fog = new THREE.FogExp2(
      fogColorHex,
      activeDebuff === 'foggy_screen' ? 0.038 : 0.0068
    );

    const camera = new THREE.PerspectiveCamera(54, 720 / 500, 0.4, 340);
    const camPos = new THREE.Vector3(0, 9.4, 12.6);
    const camLook = new THREE.Vector3(0, 3.6, -28);
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    // Resize observer for razor-sharp responsive WebGL canvas
    const updateSize = () => {
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    // Seasonal Sky Dome
    const skyTex = createSkyTexture(th);
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(210, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    scene.add(skyDome);

    // Lights
    const hemi = new THREE.HemisphereLight(
      th.month === 12 ? 0xe0f2fe : th.month === 2 ? 0xfecdd3 : 0xe2e8f0,
      th.bgGradient[0],
      0.85
    );
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(
      th.month === 10 ? 0xc084fc : th.month === 1 ? 0xfef08a : 0xffffff,
      1.35
    );
    sun.position.set(22, 42, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 140;
    sun.shadow.camera.left = -45;
    sun.shadow.camera.right = 45;
    sun.shadow.camera.top = 55;
    sun.shadow.camera.bottom = -65;
    scene.add(sun);

    const accentLight = new THREE.PointLight(th.accentPrimary, 28, 70, 1.4);
    accentLight.position.set(0, 11, -6);
    scene.add(accentLight);

    // ----------------------------------------------------------------------
    // 2. 3D VALLEY TERRAIN, BARRIER RAILS & MONTHLY SCENERY
    // ----------------------------------------------------------------------
    const halfW = (m.width / 2 - 10) * WORLD_SCALE; // ~27
    const farZ = -(m.launchPos.y - 10) * WORLD_SCALE; // ~ -59.4
    const nearZ = (m.height - m.launchPos.y - 10) * WORLD_SCALE; // ~ +6.6
    const courseLen = nearZ - farZ;

    // Outer valley floor
    const valleyFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(340, 340),
      new THREE.MeshStandardMaterial({
        color: th.month === 12 ? 0xdbeafe : th.bgGradient[0],
        roughness: th.month === 12 ? 0.35 : 0.92,
      })
    );
    valleyFloor.rotation.x = -Math.PI / 2;
    valleyFloor.position.set(0, -0.35, -35);
    valleyFloor.receiveShadow = true;
    scene.add(valleyFloor);

    // Main 3D Course Surface
    const groundTex = createGroundTexture(th);
    const courseMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(halfW * 2, courseLen),
      new THREE.MeshStandardMaterial({
        map: groundTex,
        roughness: th.month === 12 ? 0.22 : 0.72,
        metalness: th.month === 12 ? 0.12 : 0.08,
      })
    );
    courseMesh.rotation.x = -Math.PI / 2;
    courseMesh.position.set(0, 0, (nearZ + farZ) / 2);
    courseMesh.receiveShadow = true;
    scene.add(courseMesh);

    // Glowing 3D side & back barrier rails
    const railMat = new THREE.MeshStandardMaterial({
      color: th.arenaBorder,
      emissive: th.accentPrimary,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.65,
      roughness: 0.3,
    });
    const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.6, courseLen), railMat);
    leftRail.position.set(-halfW - 0.3, 1.3, (nearZ + farZ) / 2);
    scene.add(leftRail);

    const rightRail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.6, courseLen), railMat);
    rightRail.position.set(halfW + 0.3, 1.3, (nearZ + farZ) / 2);
    scene.add(rightRail);

    const backRail = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 1.2, 3.2, 0.8), railMat);
    backRail.position.set(0, 1.6, farZ - 0.4);
    scene.add(backRail);

    // Surrounding 3D Seasonal Scenery along both flanks of the course!
    const sceneryGroup = new THREE.Group();
    const pineMat = new THREE.MeshStandardMaterial({
      color: th.month === 12 ? 0x0f766e : th.month === 2 ? 0xbe185d : 0x15803d,
      roughness: 0.85,
    });
    const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92 });

    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const sx = side * (halfW + 5.5 + ((i * 7) % 16));
      const sz = 4 - i * 3.6;

      if (th.month === 10) {
        // October: Spooky twilight headstones & dead gnarled posts
        const stone = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.2, 0.6), stoneMat);
        stone.position.set(sx, 1.5, sz);
        stone.rotation.z = side * 0.14;
        stone.castShadow = true;
        sceneryGroup.add(stone);
      } else if (th.month === 1) {
        // January: Glowing festive gold light pylons
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.25, 0.35, 6.5, 8),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.3 })
        );
        pole.position.set(sx, 3.25, sz);
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.85, 12, 10),
          new THREE.MeshStandardMaterial({
            color: 0xfbbf24,
            emissive: 0xf59e0b,
            emissiveIntensity: 1.4,
          })
        );
        orb.position.set(sx, 6.8, sz);
        sceneryGroup.add(pole, orb);
      } else {
        // Pine / seasonal valley trees (snow-capped in December!)
        const hScale = 0.85 + ((i * 13) % 7) * 0.12;
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.35 * hScale, 0.5 * hScale, 2.2 * hScale, 7),
          trunkMat
        );
        trunk.position.set(sx, 1.1 * hScale, sz);
        trunk.castShadow = true;
        const cone1 = new THREE.Mesh(
          new THREE.ConeGeometry(2.5 * hScale, 5.2 * hScale, 7),
          pineMat
        );
        cone1.position.set(sx, 4.2 * hScale, sz);
        cone1.castShadow = true;
        sceneryGroup.add(trunk, cone1);

        if (th.month === 12) {
          const cap = new THREE.Mesh(
            new THREE.ConeGeometry(1.55 * hScale, 2.6 * hScale, 7),
            snowCapMat
          );
          cap.position.set(sx, 5.9 * hScale, sz);
          sceneryGroup.add(cap);
        }
      }
    }
    scene.add(sceneryGroup);

    // Distant mountain range silhouette ring
    const mtnMat = new THREE.MeshStandardMaterial({
      color: th.month === 12 ? 0x334155 : th.bgGradient[1],
      roughness: 0.95,
    });
    for (let i = 0; i < 11; i++) {
      const mtn = new THREE.Mesh(
        new THREE.ConeGeometry(22 + (i % 3) * 8, 26 + (i % 4) * 9, 6),
        mtnMat
      );
      mtn.position.set(-105 + i * 21, 10, farZ - 42 - (i % 2) * 18);
      scene.add(mtn);
    }

    // ----------------------------------------------------------------------
    // 3. DISTANT 3D BULLSEYE TARGET PLATFORM
    // ----------------------------------------------------------------------
    const targetPos = mapToThree(m, m.targetPos.x, m.targetPos.y);
    const targetGroup = new THREE.Group();
    targetGroup.position.set(targetPos.x, 0, targetPos.z);

    // Raised metallic target dais
    const dais = new THREE.Mesh(
      new THREE.CylinderGeometry(effectiveTargetRadius * 1.06, effectiveTargetRadius * 1.15, 0.7, 36),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.45, roughness: 0.35 })
    );
    dais.position.y = 0.35;
    dais.receiveShadow = true;
    targetGroup.add(dais);

    const addTargetRing = (r: number, y: number, color: number, emissiveIntensity = 0.35) => {
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, 0.14, 36),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity,
          roughness: 0.25,
        })
      );
      disc.position.y = y;
      disc.receiveShadow = true;
      targetGroup.add(disc);
    };
    addTargetRing(effectiveTargetRadius, 0.74, 0xef4444, 0.32);
    addTargetRing(effectiveTargetRadius * 0.64, 0.79, 0xffffff, 0.22);
    addTargetRing(effectiveTargetRadius * 0.3, 0.84, 0xfacc15, 0.65);

    // Rising vertical bullseye beacon beam so distant target is crystal clear
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, effectiveTargetRadius * 0.32, 16, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beacon.position.y = 8.6;
    targetGroup.add(beacon);

    // Target Magnet glowing cyan ring when upgrade owned
    if (upgrades.magnetRim) {
      const magRing = new THREE.Mesh(
        new THREE.TorusGeometry(effectiveTargetRadius * 1.48, 0.18, 10, 40),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.7 })
      );
      magRing.rotation.x = Math.PI / 2;
      magRing.position.y = 0.45;
      targetGroup.add(magRing);
    }
    scene.add(targetGroup);

    // ----------------------------------------------------------------------
    // 4. 3D COURSE OBSTACLES (PATCHES, PILLARS, MOVING WALLS, BOUNCE PADS, PORTALS, RINGS, SABOTAGE ORBS)
    // ----------------------------------------------------------------------
    // 4a. Surface patches (Ice / Sand / Puddles)
    for (const patch of m.patches) {
      const p = mapToThree(m, patch.x, patch.y);
      const patchMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(1, 1, 0.1, 24),
        new THREE.MeshStandardMaterial({
          color: patch.kind === 'ice' ? 0xbae6fd : patch.kind === 'sand' ? 0xfbbf24 : 0x38bdf8,
          emissive: patch.kind === 'ice' ? 0x38bdf8 : 0x000000,
          emissiveIntensity: patch.kind === 'ice' ? 0.25 : 0,
          roughness: patch.kind === 'ice' ? 0.08 : 0.85,
          transparent: true,
          opacity: 0.75,
        })
      );
      patchMesh.scale.set(patch.rx * WORLD_SCALE, 1, patch.ry * WORLD_SCALE);
      patchMesh.position.set(p.x, 0.06, p.z);
      patchMesh.receiveShadow = true;
      scene.add(patchMesh);
    }

    // 4b. Speed Boosters
    for (const boost of m.boosters) {
      const bp = mapToThree(m, boost.x, boost.y);
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(boost.width * WORLD_SCALE, 0.18, boost.height * WORLD_SCALE),
        new THREE.MeshStandardMaterial({
          color: th.accentPrimary,
          emissive: th.accentPrimary,
          emissiveIntensity: 0.75,
        })
      );
      pad.position.set(bp.x, 0.1, bp.z);
      pad.rotation.y = boost.angle - Math.PI / 2;
      scene.add(pad);
    }

    // 4c. 3D Pillars / Heart Pillars
    const bumperMeshes = new Map<string, THREE.Group>();
    for (const bmp of m.bumpers) {
      const bp = mapToThree(m, bmp.x, bmp.y);
      const r = bmp.radius * WORLD_SCALE;
      const g = new THREE.Group();
      g.position.set(bp.x, 0, bp.z);

      const bodyColor =
        bmp.style === 'heart'
          ? 0xbe123c
          : bmp.style === 'hay'
          ? 0xa16207
          : bmp.style === 'pinwheel'
          ? 0xbe185d
          : 0x334155;
      const capColor =
        bmp.style === 'heart'
          ? 0xfb7185
          : bmp.style === 'hay'
          ? 0xfacc15
          : bmp.style === 'pinwheel'
          ? 0xf472b6
          : th.accentPrimary;

      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.92, r * 1.04, 7.2, 18),
        new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.45, metalness: 0.2 })
      );
      pillar.position.y = 3.6;
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      g.add(pillar);

      const cap = new THREE.Mesh(
        new THREE.TorusGeometry(r * 0.95, 0.26, 10, 22),
        new THREE.MeshStandardMaterial({
          color: capColor,
          emissive: capColor,
          emissiveIntensity: 0.65,
        })
      );
      cap.rotation.x = Math.PI / 2;
      cap.position.y = 7.2;
      g.add(cap);

      scene.add(g);
      bumperMeshes.set(bmp.id, g);
    }

    // 4d. 3D Moving Walls (oscillating across lanes on metallic rails)
    const movingWallEntries = m.movingWalls.map((mw) => {
      const mp = mapToThree(m, mw.x, mw.y);
      const w = mw.width * WORLD_SCALE;
      const h = mw.height * WORLD_SCALE;
      const d = mw.depth * WORLD_SCALE;

      // Track line on floor
      const track = new THREE.Mesh(
        new THREE.BoxGeometry(mw.travelRangeX * 2 * WORLD_SCALE + w, 0.12, 0.45),
        new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.4 })
      );
      track.position.set(mp.x, 0.06, mp.z);
      scene.add(track);

      const wallMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          emissive: th.accentSecondary,
          emissiveIntensity: 0.35,
          metalness: 0.4,
          roughness: 0.35,
        })
      );
      wallMesh.position.set(mp.x, h / 2, mp.z);
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      scene.add(wallMesh);

      return {
        data: mw,
        baseX: mp.x,
        z: mp.z,
        w,
        h,
        d,
        rangeX: mw.travelRangeX * WORLD_SCALE,
        curX: mp.x,
        mesh: wallMesh,
      };
    });

    // 4e. 3D Spring Bounce Pads
    const bouncePadMeshes = m.bouncePads.map((bp) => {
      const p = mapToThree(m, bp.x, bp.y);
      const r = bp.radius * WORLD_SCALE;
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z);

      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r * 1.12, 0.45, 22),
        new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x34d399,
          emissiveIntensity: 0.55,
          roughness: 0.25,
        })
      );
      base.position.y = 0.24;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r * 0.72, 0.16, 8, 22),
        new THREE.MeshBasicMaterial({ color: 0xecfdf5 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.52;
      g.add(base, ring);
      scene.add(g);
      return { data: bp, x: p.x, z: p.z, r, group: g, pulse: 0 };
    });

    // 4f. 3D Gravity Wells
    const gravityWellMeshes = m.gravityWells.map((gw) => {
      const p = mapToThree(m, gw.x, gw.y);
      const r = gw.radius * WORLD_SCALE;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r * 0.55, 0.22, 10, 28),
        new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.65 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(p.x, 0.4, p.z);
      scene.add(ring);
      return { data: gw, x: p.x, z: p.z, r, ring };
    });

    // 4g. 3D Warp Portals
    const portalEntries = m.portals.map((pt) => {
      const p = mapToThree(m, pt.x, pt.y);
      const r = pt.radius * WORLD_SCALE * 1.1;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.32, 12, 28),
        new THREE.MeshStandardMaterial({
          color: pt.color,
          emissive: pt.color,
          emissiveIntensity: 1.15,
        })
      );
      ring.position.set(p.x, r + 1.2, p.z);
      scene.add(ring);
      return { data: pt, x: p.x, y: r + 1.2, z: p.z, r, mesh: ring };
    });

    // 4h. 3D Mid-Air Floating Bonus Rings (+25 pts when flown through!)
    const ringEntries = m.coins.map((c) => {
      const p = mapToThree(m, c.x, c.y);
      const y = (c.elevationY || 46) * WORLD_SCALE;
      const r = c.radius * WORLD_SCALE;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.24, 12, 28),
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.9,
          metalness: 0.65,
          roughness: 0.2,
        })
      );
      ring.position.set(p.x, y, p.z);
      scene.add(ring);
      return { data: c, x: p.x, y, z: p.z, r, mesh: ring, collected: false };
    });

    // 4i. 2–3 Glowing Rotating 3D Sabotage Orbs
    const isPracticeNow = phase === 'practice_1' || phase === 'practice_2';
    const orbEntries = m.sabotageOrbs.map((o) => {
      const p = mapToThree(m, o.x, o.y);
      const y = (o.elevationY || 56) * WORLD_SCALE;
      const r = o.radius * WORLD_SCALE;
      const group = new THREE.Group();
      group.position.set(p.x, y, p.z);

      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(r * 0.78, 1),
        new THREE.MeshStandardMaterial({
          color: isPracticeNow ? 0x64748b : 0xd946ef,
          emissive: isPracticeNow ? 0x334155 : 0xe879f9,
          emissiveIntensity: isPracticeNow ? 0.3 : 1.25,
          roughness: 0.15,
          metalness: 0.35,
        })
      );
      const orbitRing = new THREE.Mesh(
        new THREE.TorusGeometry(r * 1.15, 0.14, 8, 24),
        new THREE.MeshBasicMaterial({
          color: isPracticeNow ? 0x94a3b8 : 0xf5d0fe,
          transparent: true,
          opacity: 0.85,
        })
      );
      group.add(core, orbitRing);
      scene.add(group);
      return { data: o, x: p.x, y, z: p.z, r, group, orbitRing, hit: false };
    });

    // ----------------------------------------------------------------------
    // 5. 3D WOODEN/METALLIC SLINGSHOT RIG AT LAUNCH PAD + ANIMATED 3D WINDSOCK
    // ----------------------------------------------------------------------
    const padMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(3.8, 4.4, 0.55, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.4 })
    );
    padMesh.position.set(0, 0.27, 0);
    padMesh.receiveShadow = true;
    scene.add(padMesh);

    const slingGroup = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.78 });
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.8,
      roughness: 0.24,
    });
    const tipMat = new THREE.MeshStandardMaterial({
      color: th.accentPrimary,
      emissive: th.accentPrimary,
      emissiveIntensity: 0.5,
      metalness: 0.5,
    });

    // Stem handle
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.62, 3.1, 12), woodMat);
    handle.position.set(0, 1.8, 0);
    handle.castShadow = true;
    slingGroup.add(handle);

    // Metallic collar
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.58, 0.55, 12), metalMat);
    collar.position.set(0, 3.15, 0);
    slingGroup.add(collar);

    // Left & Right Y-Fork arms
    const forkArmGeo = new THREE.CylinderGeometry(0.32, 0.4, 3.2, 10);
    const leftArm = new THREE.Mesh(forkArmGeo, woodMat);
    leftArm.position.set(-1.12, 4.35, 0);
    leftArm.rotation.z = 0.64;
    leftArm.castShadow = true;
    const rightArm = new THREE.Mesh(forkArmGeo, woodMat);
    rightArm.position.set(1.12, 4.35, 0);
    rightArm.rotation.z = -0.64;
    rightArm.castShadow = true;
    slingGroup.add(leftArm, rightArm);

    const leftTip = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 10), tipMat);
    leftTip.position.set(-FORK_HALF_W, SLING_Y, 0);
    const rightTip = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 10), tipMat);
    rightTip.position.set(FORK_HALF_W, SLING_Y, 0);
    slingGroup.add(leftTip, rightTip);
    scene.add(slingGroup);

    // Dynamic 3D Elastic Bands & Leather Pouch
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const bandGeo = new THREE.CylinderGeometry(0.16, 0.16, 1, 8);
    const leftBand = new THREE.Mesh(bandGeo, bandMat);
    const rightBand = new THREE.Mesh(bandGeo, bandMat);
    scene.add(leftBand, rightBand);

    const pouchMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 1.15, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 })
    );
    scene.add(pouchMesh);

    // 3D Animated Windsock / Flag next to the slingshot launch pad!
    const windsockBase = new THREE.Group();
    windsockBase.position.set(6.8, 0, -4.2);
    const wsPole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 7.6, 8), metalMat);
    wsPole.position.y = 3.8;
    wsPole.castShadow = true;
    windsockBase.add(wsPole);

    const windsockPivot = new THREE.Group();
    windsockPivot.position.set(0, 7.3, 0);
    const sockSegments: THREE.Mesh[] = [];
    for (let sIdx = 0; sIdx < 5; sIdx++) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.56 - sIdx * 0.08, 0.64 - sIdx * 0.08, 0.82, 10, 1, true),
        new THREE.MeshStandardMaterial({
          color: sIdx % 2 === 0 ? 0xf97316 : 0xf8fafc,
          emissive: sIdx % 2 === 0 ? 0xea580c : 0x000000,
          emissiveIntensity: 0.25,
          side: THREE.DoubleSide,
        })
      );
      seg.rotation.z = -Math.PI / 2;
      seg.position.x = 0.5 + sIdx * 0.78;
      windsockPivot.add(seg);
      sockSegments.push(seg);
    }
    windsockBase.add(windsockPivot);
    scene.add(windsockBase);

    // ----------------------------------------------------------------------
    // 6. 3D PROJECTILE, TRAJECTORY DOTS, LANDING RETICLE & WIND STREAKS
    // ----------------------------------------------------------------------
    const isHeavyIron = activeDebuff === 'heavy_puck';
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 24, 18),
      new THREE.MeshStandardMaterial({
        color: isHeavyIron ? 0x334155 : upgrades.heavyCore ? 0x818cf8 : th.accentPrimary,
        emissive: isHeavyIron ? 0x0f172a : th.accentPrimary,
        emissiveIntensity: isHeavyIron ? 0.1 : 0.35,
        metalness: isHeavyIron ? 0.88 : 0.35,
        roughness: isHeavyIron ? 0.38 : 0.18,
      })
    );
    ballMesh.castShadow = true;
    ballMesh.position.set(0, SLING_Y, 0);
    scene.add(ballMesh);

    // Pooled 3D mid-air trajectory dots (up to 56 dots)
    const MAX_TRAJ_DOTS = 56;
    const trajDots: THREE.Mesh[] = [];
    const trajMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.92 });
    const trajGeo = new THREE.SphereGeometry(0.28, 10, 8);
    for (let i = 0; i < MAX_TRAJ_DOTS; i++) {
      const dot = new THREE.Mesh(trajGeo, trajMat);
      dot.visible = false;
      scene.add(dot);
      trajDots.push(dot);
    }

    // 3D Predicted Landing Ring on ground
    const landingReticle = new THREE.Mesh(
      new THREE.TorusGeometry(1.8, 0.14, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.8 })
    );
    landingReticle.rotation.x = Math.PI / 2;
    landingReticle.visible = false;
    scene.add(landingReticle);

    // 3D Flight Trail Ribbon Dots
    const TRAIL_MAX = 38;
    const trailDots: THREE.Mesh[] = [];
    const trailGeo = new THREE.SphereGeometry(0.36, 8, 6);
    for (let i = 0; i < TRAIL_MAX; i++) {
      const td = new THREE.Mesh(
        trailGeo,
        new THREE.MeshBasicMaterial({
          color: th.accentPrimary,
          transparent: true,
          opacity: ((i + 1) / TRAIL_MAX) * 0.55,
        })
      );
      td.visible = false;
      scene.add(td);
      trailDots.push(td);
    }

    // Floating 3D Wind Streaks across the valley
    const windStreaks: Array<{ mesh: THREE.Mesh; speed: number }> = [];
    const windStreakMat = new THREE.MeshBasicMaterial({
      color: activeDebuff === 'reverse_wind' ? 0xfb7185 : 0xe0f2fe,
      transparent: true,
      opacity: activeDebuff === 'reverse_wind' ? 0.55 : 0.3,
    });
    const windStreakGeo = new THREE.BoxGeometry(0.12, 0.12, 4.6);
    for (let i = 0; i < 24; i++) {
      const ws = new THREE.Mesh(windStreakGeo, windStreakMat);
      ws.position.set(
        (Math.random() - 0.5) * halfW * 1.9,
        2.4 + Math.random() * 11,
        nearZ - Math.random() * courseLen
      );
      scene.add(ws);
      windStreaks.push({ mesh: ws, speed: 0.75 + Math.random() * 0.6 });
    }

    // Seasonal 3D Ambient Particles (Snow / Fireworks Sparks / Petals / Wisps)
    const PARTICLE_COUNT = 160;
    const pPositions = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      pPositions[i * 3] = (Math.random() - 0.5) * 85;
      pPositions[i * 3 + 1] = 1 + Math.random() * 34;
      pPositions[i * 3 + 2] = 12 - Math.random() * 88;
    }
    const ambientGeo = new THREE.BufferGeometry();
    ambientGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const ambientPoints = new THREE.Points(
      ambientGeo,
      new THREE.PointsMaterial({
        color: th.particleColor,
        size: th.month === 12 ? 0.55 : 0.45,
        transparent: true,
        opacity: 0.78,
      })
    );
    scene.add(ambientPoints);

    // ----------------------------------------------------------------------
    // 7. SIMULATION STATE & POINTER / TOUCH / WHEEL INPUTS
    // ----------------------------------------------------------------------
    const sim = {
      state: (phase === 'completed' || locked ? 'settled' : 'ready') as
        | 'ready'
        | 'dragging'
        | 'flying'
        | 'settled',
      dragStartX: 0,
      dragStartY: 0,
      dragDx: 0,
      dragDy: 0,
      puckX: 0,
      puckY: SLING_Y,
      puckZ: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      bandSnapAmp: 0,
      bandSnapPhase: 0,
      portalCooldown: 0,
      flightTime: 0,
      time: 0,
      ringsCollected: 0,
      orbsHit: 0,
      trailHistory: [] as Array<{ x: number; y: number; z: number }>,
      bursts: [] as BurstParticle[],
      hudTick: 0,
      eventCounter: 0,
      lastEvent: null as { id: number; text: string; color: string } | null,
    };

    const burstGeo = new THREE.SphereGeometry(0.28, 8, 6);
    const spawnBurst = (x: number, y: number, z: number, colorHex: string, count = 12, label?: string) => {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
      for (let i = 0; i < count; i++) {
        const mesh = new THREE.Mesh(burstGeo, mat.clone());
        mesh.position.set(x, y, z);
        scene.add(mesh);
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 4 + Math.random() * 11;
        sim.bursts.push({
          mesh,
          vx: Math.cos(ang) * spd,
          vy: 5 + Math.random() * 10,
          vz: Math.sin(ang) * spd,
          age: 0,
          maxAge: 0.55 + Math.random() * 0.35,
        });
      }
      if (label) {
        sim.eventCounter += 1;
        sim.lastEvent = { id: sim.eventCounter, text: label, color: colorHex };
      }
    };

    // Effective 3D Wind acceleration (Aerodynamic Core reduces drift by 75%!)
    const windSign = activeDebuff === 'reverse_wind' ? -1.45 : 1.0;
    const rawWindAx = m.windVector.x * WORLD_SCALE * 0.42 * windSign;
    const rawWindAz = m.windVector.y * WORLD_SCALE * 0.42 * windSign; // +mapY = +Z headwind
    const aeroFactor = upgrades.heavyCore ? 0.25 : 1.0;
    const windAx = rawWindAx * aeroFactor;
    const windAz = rawWindAz * aeroFactor;

    // Aim windsock pole toward the wind vector
    const windYaw = Math.atan2(-rawWindAz, rawWindAx);
    windsockPivot.rotation.y = windYaw;

    // Orient wind streaks along wind vector
    const streakAngle = Math.atan2(rawWindAx, rawWindAz);
    for (const ws of windStreaks) {
      ws.mesh.rotation.y = streakAngle;
    }

    const domEl = renderer.domElement;

    const handlePointerDown = (e: PointerEvent) => {
      const { phase: curPhase, locked: isLocked } = propsRef.current;
      if (isLocked || curPhase === 'completed' || sim.state !== 'ready') return;
      domEl.setPointerCapture(e.pointerId);
      sim.state = 'dragging';
      sim.dragStartX = e.clientX;
      sim.dragStartY = e.clientY;
      sim.dragDx = 0;
      sim.dragDy = 14;
    };

    const handlePointerMove = (e: PointerEvent) => {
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
      if (sim.state !== 'dragging') return;
      if (domEl.hasPointerCapture(e.pointerId)) {
        domEl.releasePointerCapture(e.pointerId);
      }
      const launch = computeSlingshot3DLaunch(
        sim.dragDx,
        sim.dragDy,
        arcBiasRef.current,
        propsRef.current.activeDebuff === 'heavy_puck'
      );
      if (launch.forceRatio < 0.1) {
        sim.state = 'ready';
        sim.dragDx = 0;
        sim.dragDy = 0;
        return;
      }

      sim.puckX = launch.pouchX;
      sim.puckY = launch.pouchY;
      sim.puckZ = launch.pouchZ;
      sim.vx = launch.vx;
      sim.vy = launch.vy;
      sim.vz = launch.vz;
      sim.state = 'flying';
      sim.flightTime = 0;
      sim.bandSnapAmp = 2.6 * launch.forceRatio;
      sim.bandSnapPhase = 0;
      sim.trailHistory = [{ x: sim.puckX, y: sim.puckY, z: sim.puckZ }];
      for (const td of trajDots) td.visible = false;
      landingReticle.visible = false;
      spawnBurst(0, SLING_Y, 0, th.accentPrimary, 8);
      propsRef.current.onShotStart?.();
    };

    const handleWheel = (e: WheelEvent) => {
      if (sim.state !== 'ready' && sim.state !== 'dragging') return;
      e.preventDefault();
      setArcBiasDeg((prev) => clamp(prev + (e.deltaY < 0 ? 2 : -2), -10, 16));
    };

    domEl.addEventListener('pointerdown', handlePointerDown);
    domEl.addEventListener('pointermove', handlePointerMove);
    domEl.addEventListener('pointerup', handlePointerUp);
    domEl.addEventListener('pointercancel', handlePointerUp);
    domEl.addEventListener('wheel', handleWheel, { passive: false });

    // ----------------------------------------------------------------------
    // 8. 60 FPS ANIMATION & 3D PHYSICS LOOP
    // ----------------------------------------------------------------------
    let rafId = 0;
    let lastTs = performance.now();
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();

    const stepAndRender = (now: number) => {
      const dt = Math.min(0.035, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;
      sim.time += dt;
      if (sim.portalCooldown > 0) sim.portalCooldown = Math.max(0, sim.portalCooldown - dt);

      const { phase: curPhase, upgrades: upg, activeDebuff: debuff } = propsRef.current;
      const isPractice = curPhase === 'practice_1' || curPhase === 'practice_2';

      // Animate 3D Moving Walls
      for (const mw of movingWallEntries) {
        mw.curX = mw.baseX + Math.sin(sim.time * mw.data.speed + mw.data.phase) * mw.rangeX;
        mw.mesh.position.x = mw.curX;
      }

      // Animate 3D Floating Bonus Rings, Sabotage Orbs, Portals & Gravity Wells
      for (const re of ringEntries) {
        if (!re.collected) {
          re.mesh.rotation.y = sim.time * 1.6 + re.x;
          re.mesh.position.y = re.y + Math.sin(sim.time * 2.5 + re.z) * 0.45;
        }
      }
      for (const oe of orbEntries) {
        if (!oe.hit) {
          oe.group.rotation.y = sim.time * 1.8;
          oe.orbitRing.rotation.x = sim.time * 2.4;
          oe.group.position.y = oe.y + Math.sin(sim.time * 2.8 + oe.x) * 0.55;
        }
      }
      for (const pe of portalEntries) {
        pe.mesh.rotation.z = sim.time * 2.2;
      }
      for (const gwe of gravityWellMeshes) {
        const s = 0.75 + 0.35 * Math.sin(sim.time * 3);
        gwe.ring.scale.set(s, s, 1);
      }
      for (const bp of bouncePadMeshes) {
        if (bp.pulse > 0) {
          bp.pulse = Math.max(0, bp.pulse - dt * 4);
          bp.group.scale.set(1 + bp.pulse * 0.25, 1 + bp.pulse * 0.5, 1 + bp.pulse * 0.25);
        }
      }

      // Animate 3D Windsock fluttering dynamically with wind speed
      const windMag = Math.hypot(rawWindAx, rawWindAz);
      const flutterFreq = 5 + windMag * 2.2;
      const liftRatio = clamp(windMag / 4.2, 0.25, 1.0);
      sockSegments.forEach((seg, idx) => {
        const wave = Math.sin(sim.time * flutterFreq - idx * 0.9) * (0.12 + idx * 0.04);
        seg.position.y = -(1 - liftRatio) * idx * 0.28 + wave;
        seg.position.z = Math.cos(sim.time * (flutterFreq * 0.7) - idx * 0.7) * (0.08 + idx * 0.03);
      });

      // Animate floating 3D Wind Streaks
      const wxVel = rawWindAx * 3.6;
      const wzVel = rawWindAz * 3.6;
      for (const ws of windStreaks) {
        ws.mesh.position.x += wxVel * ws.speed * dt;
        ws.mesh.position.z += wzVel * ws.speed * dt;
        if (ws.mesh.position.x < -halfW * 1.1) ws.mesh.position.x = halfW * 1.1;
        if (ws.mesh.position.x > halfW * 1.1) ws.mesh.position.x = -halfW * 1.1;
        if (ws.mesh.position.z < farZ - 4) ws.mesh.position.z = nearZ + 4;
        if (ws.mesh.position.z > nearZ + 4) ws.mesh.position.z = farZ - 4;
      }

      // Animate seasonal 3D ambient particles
      const posAttr = ambientGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        let px = posAttr.getX(i) + rawWindAx * 0.55 * dt;
        let py = posAttr.getY(i) - (th.month === 1 ? -1.4 : 2.2) * dt;
        let pz = posAttr.getZ(i) + rawWindAz * 0.55 * dt;
        if (py < 0.5) py = 32;
        if (py > 35) py = 1.5;
        if (px < -45) px = 45;
        if (px > 45) px = -45;
        posAttr.setXYZ(i, px, py, pz);
      }
      posAttr.needsUpdate = true;

      // Update burst particles
      for (let i = sim.bursts.length - 1; i >= 0; i--) {
        const b = sim.bursts[i];
        b.age += dt;
        b.vy -= 26 * dt;
        b.mesh.position.x += b.vx * dt;
        b.mesh.position.y = Math.max(0.2, b.mesh.position.y + b.vy * dt);
        b.mesh.position.z += b.vz * dt;
        const mat = b.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, 1 - b.age / b.maxAge);
        if (b.age >= b.maxAge) {
          scene.remove(b.mesh);
          mat.dispose();
          sim.bursts.splice(i, 1);
        }
      }

      // Slingshot band elastic snap decay
      if (sim.bandSnapAmp > 0.04) {
        sim.bandSnapPhase += dt * 34;
        sim.bandSnapAmp *= Math.exp(-7 * dt);
      } else {
        sim.bandSnapAmp = 0;
      }

      // Slingshot & Real-time 3D Parabolic Trajectory Arc Preview
      const activeLaunch =
        sim.state === 'dragging'
          ? computeSlingshot3DLaunch(sim.dragDx, sim.dragDy, arcBiasRef.current, debuff === 'heavy_puck')
          : null;

      if (activeLaunch) {
        const yawTilt = -(activeLaunch.yawDeg * Math.PI) / 180 * 0.45;
        slingGroup.rotation.y = yawTilt;
        pouchMesh.position.set(activeLaunch.pouchX, activeLaunch.pouchY, activeLaunch.pouchZ);
        ballMesh.position.set(activeLaunch.pouchX, activeLaunch.pouchY, activeLaunch.pouchZ - 0.55);

        const colHex = powerColorHex(activeLaunch.forceRatio);
        bandMat.color.set(colHex);
        bandMat.emissive.set(colHex);
        trajMat.color.set(colHex);

        // Update 3D parabolic dotted trajectory arc
        const dotCount = upg.extendedAim ? MAX_TRAJ_DOTS : 24;
        let sx = activeLaunch.pouchX;
        let sy = activeLaunch.pouchY;
        let sz = activeLaunch.pouchZ;
        let svx = activeLaunch.vx;
        let svy = activeLaunch.vy;
        let svz = activeLaunch.vz;
        const grav = debuff === 'heavy_puck' ? GRAVITY * 1.24 : GRAVITY;
        const stepDt = 0.055;
        let firstLanding: { x: number; z: number } | null = null;

        for (let i = 0; i < MAX_TRAJ_DOTS; i++) {
          const dot = trajDots[i];
          if (i >= dotCount || activeLaunch.forceRatio < 0.08) {
            dot.visible = false;
            continue;
          }
          const grounded = sy <= BALL_RADIUS + 0.15;
          svx += windAx * (grounded ? 0.35 : 1.0) * stepDt;
          svz += windAz * (grounded ? 0.35 : 1.0) * stepDt;
          svy -= grav * stepDt;
          const damp = Math.exp(-(grounded ? 1.55 : 0.14) * stepDt);
          svx *= damp;
          svz *= damp;
          sx += svx * stepDt;
          sy += svy * stepDt;
          sz += svz * stepDt;

          if (sy < BALL_RADIUS) {
            sy = BALL_RADIUS;
            if (!firstLanding) firstLanding = { x: sx, z: sz };
            svy = Math.abs(svy) > 3.2 ? -svy * 0.48 : 0;
          }
          if (upg.extendedAim) {
            if (sx - BALL_RADIUS < -halfW) {
              sx = -halfW + BALL_RADIUS;
              svx = Math.abs(svx) * 0.8;
            } else if (sx + BALL_RADIUS > halfW) {
              sx = halfW - BALL_RADIUS;
              svx = -Math.abs(svx) * 0.8;
            }
            if (sz - BALL_RADIUS < farZ) {
              sz = farZ + BALL_RADIUS;
              svz = Math.abs(svz) * 0.8;
            }
          }

          dot.position.set(sx, sy, sz);
          const sc = lerp(1.1, 0.45, i / dotCount);
          dot.scale.setScalar(sc);
          dot.visible = true;
        }

        if (firstLanding) {
          landingReticle.position.set(firstLanding.x, 0.2, firstLanding.z);
          landingReticle.visible = true;
        } else {
          landingReticle.visible = false;
        }
      } else {
        slingGroup.rotation.y = lerp(slingGroup.rotation.y, 0, Math.min(1, dt * 8));
        const snapZ = Math.sin(sim.bandSnapPhase) * sim.bandSnapAmp;
        pouchMesh.position.set(0, SLING_Y - 0.15, snapZ);
        if (sim.state === 'ready') {
          ballMesh.position.set(0, SLING_Y + Math.sin(sim.time * 3) * 0.12, -0.3);
        }
        bandMat.color.set('#f59e0b');
        bandMat.emissive.set('#d97706');
      }

      // Position dynamic 3D elastic bands between rotated fork tips and pouch
      leftTip.getWorldPosition(tmpA);
      tmpB.copy(pouchMesh.position);
      positionBandCylinder(leftBand, tmpA, tmpB);
      rightTip.getWorldPosition(tmpA);
      positionBandCylinder(rightBand, tmpA, tmpB);

      // 3D Projectile Physics Integration while flying
      if (sim.state === 'flying') {
        const subSteps = 3;
        const subDt = dt / subSteps;
        sim.flightTime += dt;

        for (let step = 0; step < subSteps; step++) {
          const grounded = sim.puckY <= BALL_RADIUS + 0.18;

          // 3D Wind Drift
          const wf = grounded ? 0.35 : 1.0;
          sim.vx += windAx * wf * subDt;
          sim.vz += windAz * wf * subDt;

          // Gravity Wells
          for (const gw of gravityWellMeshes) {
            const dx = gw.x - sim.puckX;
            const dz = gw.z - sim.puckZ;
            const dist = Math.hypot(dx, dz);
            if (dist < gw.r && dist > 0.6) {
              const pull = gw.data.strength * WORLD_SCALE * (1 - dist / gw.r);
              sim.vx += (dx / dist) * pull * subDt;
              sim.vz += (dz / dist) * pull * subDt;
            }
          }

          // Target Magnet Upgrade
          if (upg.magnetRim) {
            const dx = targetPos.x - sim.puckX;
            const dz = targetPos.z - sim.puckZ;
            const dist = Math.hypot(dx, dz);
            const hSpd = Math.hypot(sim.vx, sim.vz);
            if (dist < effectiveTargetRadius * 1.55 && dist > 0.25 && hSpd < 24) {
              const pull = 20 * (1 - dist / (effectiveTargetRadius * 1.55));
              sim.vx += (dx / dist) * pull * subDt;
              sim.vz += (dz / dist) * pull * subDt;
            }
          }

          // Floor Patches (Ice / Sand / Puddle) & Speed Boosters
          let dragMult = debuff === 'heavy_puck' ? 1.35 : 1.0;
          const mapPos = threeToMap(m, sim.puckX, sim.puckZ);
          if (sim.puckY <= BALL_RADIUS + 0.6) {
            for (const patch of m.patches) {
              const nx = (mapPos.mx - patch.x) / patch.rx;
              const ny = (mapPos.my - patch.y) / patch.ry;
              if (nx * nx + ny * ny <= 1) {
                dragMult *= patch.dragMultiplier;
                break;
              }
            }
            for (const boost of m.boosters) {
              if (
                Math.abs(mapPos.mx - boost.x) <= boost.width * 0.72 &&
                Math.abs(mapPos.my - boost.y) <= boost.height * 0.92
              ) {
                sim.vx += Math.cos(boost.angle) * boost.boostStrength * WORLD_SCALE * subDt * 2.6;
                sim.vz += Math.sin(boost.angle) * boost.boostStrength * WORLD_SCALE * subDt * 2.6;
              }
            }
          }

          // Gravity + Air Drag / Rolling Friction
          const grav = debuff === 'heavy_puck' ? GRAVITY * 1.24 : GRAVITY;
          sim.vy -= grav * subDt;
          const hDrag = grounded ? 1.55 * dragMult : 0.14 * (debuff === 'heavy_puck' ? 1.15 : 1);
          const damp = Math.exp(-hDrag * subDt);
          sim.vx *= damp;
          sim.vz *= damp;

          sim.puckX += sim.vx * subDt;
          sim.puckY += sim.vy * subDt;
          sim.puckZ += sim.vz * subDt;

          // Floor Bounce (icy December surface bounces livelier!)
          const floorRest = th.month === 12 ? 0.56 : 0.46;
          if (sim.puckY < BALL_RADIUS) {
            sim.puckY = BALL_RADIUS;
            if (Math.abs(sim.vy) > 3.2) {
              sim.vy = -sim.vy * floorRest;
              spawnBurst(sim.puckX, 0.3, sim.puckZ, th.accentSecondary, 6);
            } else {
              sim.vy = 0;
            }
          }

          // 3D Spring Bounce Pads
          if (sim.puckY <= BALL_RADIUS + 1.0) {
            for (const bp of bouncePadMeshes) {
              const d = Math.hypot(sim.puckX - bp.x, sim.puckZ - bp.z);
              if (d < bp.r + BALL_RADIUS * 0.6 && sim.vy <= 8) {
                sim.vy = bp.data.upwardImpulse * WORLD_SCALE;
                sim.vz -= bp.data.forwardBoost * WORLD_SCALE * 0.65;
                bp.pulse = 1;
                spawnBurst(bp.x, 0.8, bp.z, '#34d399', 12, 'BOUNCE!');
              }
            }
          }

          // Outer 3D Barrier Rails Ricochets
          const wallRest = 0.8;
          if (sim.puckX - BALL_RADIUS < -halfW) {
            sim.puckX = -halfW + BALL_RADIUS;
            sim.vx = Math.abs(sim.vx) * wallRest;
            spawnBurst(sim.puckX, sim.puckY, sim.puckZ, th.accentPrimary, 6);
          } else if (sim.puckX + BALL_RADIUS > halfW) {
            sim.puckX = halfW - BALL_RADIUS;
            sim.vx = -Math.abs(sim.vx) * wallRest;
            spawnBurst(sim.puckX, sim.puckY, sim.puckZ, th.accentPrimary, 6);
          }
          if (sim.puckZ - BALL_RADIUS < farZ) {
            sim.puckZ = farZ + BALL_RADIUS;
            sim.vz = Math.abs(sim.vz) * wallRest;
            spawnBurst(sim.puckX, sim.puckY, sim.puckZ, th.accentPrimary, 6);
          } else if (sim.puckZ + BALL_RADIUS > nearZ) {
            sim.puckZ = nearZ - BALL_RADIUS;
            sim.vz = -Math.abs(sim.vz) * wallRest;
            spawnBurst(sim.puckX, sim.puckY, sim.puckZ, th.accentPrimary, 6);
          }

          // 3D Pillars / Bumpers Collision (height = 7.4; high arcs fly cleanly over!)
          if (sim.puckY <= 7.6 + BALL_RADIUS * 0.4) {
            for (const bmp of m.bumpers) {
              const bp = mapToThree(m, bmp.x, bmp.y);
              const r = bmp.radius * WORLD_SCALE;
              const dx = sim.puckX - bp.x;
              const dz = sim.puckZ - bp.z;
              const dist = Math.hypot(dx, dz);
              const minDist = BALL_RADIUS + r;
              if (dist < minDist && dist > 0.001) {
                const nx = dx / dist;
                const nz = dz / dist;
                sim.puckX = bp.x + nx * (minDist + 0.06);
                sim.puckZ = bp.z + nz * (minDist + 0.06);
                const dot = sim.vx * nx + sim.vz * nz;
                if (dot < 0) {
                  sim.vx = (sim.vx - 2 * dot * nx) * bmp.restitution;
                  sim.vz = (sim.vz - 2 * dot * nz) * bmp.restitution;
                  sim.vy = Math.max(sim.vy, 9);
                  spawnBurst(sim.puckX, sim.puckY, sim.puckZ, bmp.style === 'heart' ? '#fb7185' : th.accentSecondary, 10);
                }
              }
            }
          }

          // 3D Moving Walls Collision
          for (const mw of movingWallEntries) {
            if (sim.puckY <= mw.h + BALL_RADIUS * 0.4) {
              const halfWallW = mw.w / 2 + BALL_RADIUS;
              const halfWallD = mw.d / 2 + BALL_RADIUS;
              const dx = sim.puckX - mw.curX;
              const dz = sim.puckZ - mw.z;
              if (Math.abs(dx) < halfWallW && Math.abs(dz) < halfWallD) {
                if (halfWallD - Math.abs(dz) < halfWallW - Math.abs(dx)) {
                  sim.puckZ = mw.z + (dz >= 0 ? halfWallD : -halfWallD);
                  sim.vz = -sim.vz * 0.78;
                } else {
                  sim.puckX = mw.curX + (dx >= 0 ? halfWallW : -halfWallW);
                  sim.vx = -sim.vx * 0.78;
                }
                spawnBurst(sim.puckX, sim.puckY, sim.puckZ, th.accentSecondary, 9, 'WALL HIT');
              }
            }
          }

          // 3D Warp Portals
          if (sim.portalCooldown <= 0 && portalEntries.length >= 2) {
            for (const pe of portalEntries) {
              const d = Math.hypot(sim.puckX - pe.x, sim.puckY - pe.y, sim.puckZ - pe.z);
              if (d < pe.r + BALL_RADIUS * 0.7) {
                const exit = portalEntries.find((e) => e.data.id === pe.data.pairId);
                if (exit) {
                  spawnBurst(pe.x, pe.y, pe.z, pe.data.color, 14, 'WARP!');
                  sim.puckX = exit.x;
                  sim.puckY = Math.max(exit.y, 3.6);
                  sim.puckZ = exit.z;
                  sim.vy = Math.max(sim.vy, 9);
                  sim.portalCooldown = 0.65;
                  spawnBurst(exit.x, exit.y, exit.z, exit.data.color, 14);
                  break;
                }
              }
            }
          }

          // 3D Mid-Air Floating Bonus Rings (+25 pts!)
          for (const re of ringEntries) {
            if (re.collected) continue;
            const d = Math.hypot(
              sim.puckX - re.x,
              sim.puckY - re.mesh.position.y,
              sim.puckZ - re.z
            );
            if (d < re.r + BALL_RADIUS * 1.05) {
              re.collected = true;
              re.mesh.visible = false;
              sim.ringsCollected += 1;
              spawnBurst(re.x, re.mesh.position.y, re.z, '#facc15', 14, isPractice ? 'RING!' : '+25 RING!');
            }
          }

          // 3D Floating Glowing Sabotage Orbs
          for (const oe of orbEntries) {
            if (oe.hit) continue;
            const d = Math.hypot(
              sim.puckX - oe.x,
              sim.puckY - oe.group.position.y,
              sim.puckZ - oe.z
            );
            if (d < oe.r + BALL_RADIUS * 1.15) {
              oe.hit = true;
              oe.group.visible = false;
              sim.orbsHit += 1;
              spawnBurst(
                oe.x,
                oe.group.position.y,
                oe.z,
                isPractice ? '#94a3b8' : '#e879f9',
                18,
                isPractice ? 'ORB (Practice)' : 'SABOTAGE ORB!'
              );
            }
          }
        }

        // Update 3D ball transform & trail
        ballMesh.position.set(sim.puckX, sim.puckY, sim.puckZ);
        ballMesh.rotation.x -= sim.vz * dt * 0.45;
        ballMesh.rotation.z -= sim.vx * dt * 0.45;

        sim.trailHistory.push({ x: sim.puckX, y: sim.puckY, z: sim.puckZ });
        if (sim.trailHistory.length > TRAIL_MAX) sim.trailHistory.shift();
        for (let i = 0; i < TRAIL_MAX; i++) {
          const td = trailDots[i];
          const pt = sim.trailHistory[i];
          if (pt) {
            td.position.set(pt.x, pt.y, pt.z);
            td.scale.setScalar(0.35 + (i / TRAIL_MAX) * 0.75);
            td.visible = true;
          } else {
            td.visible = false;
          }
        }

        // Settle detection
        const hSpd = Math.hypot(sim.vx, sim.vz);
        const isSettled =
          (sim.puckY <= BALL_RADIUS + 0.16 && Math.abs(sim.vy) < 1.8 && hSpd < 1.1 && sim.flightTime > 0.45) ||
          sim.flightTime > 9.0;

        if (isSettled) {
          sim.vx = 0;
          sim.vy = 0;
          sim.vz = 0;
          sim.puckY = BALL_RADIUS;
          ballMesh.position.y = BALL_RADIUS;
          sim.state = 'settled';

          const distMapPx = Math.round(
            Math.hypot(sim.puckX - targetPos.x, sim.puckZ - targetPos.z) / WORLD_SCALE
          );
          const scored = calculateShotScore(
            distMapPx,
            effectiveTargetRadius / WORLD_SCALE,
            sim.ringsCollected
          );

          spawnBurst(
            sim.puckX,
            1.6,
            sim.puckZ,
            scored.bullseyeScore >= 180 ? '#facc15' : th.accentPrimary,
            20,
            scored.landedRing
          );

          propsRef.current.onShotComplete({
            isPractice,
            distancePx: distMapPx,
            bullseyeScore: isPractice ? 0 : scored.bullseyeScore,
            coinsCollected: sim.ringsCollected,
            coinBonus: isPractice ? 0 : scored.coinBonus,
            totalScore: isPractice ? 0 : scored.totalScore,
            sabotageOrbsHit: isPractice ? 0 : sim.orbsHit,
            landedRing: scored.landedRing,
          });
        }
      }

      // --------------------------------------------------------------------
      // SMOOTH 3RD-PERSON OVER-THE-SHOULDER & CHASE CAMERA
      // --------------------------------------------------------------------
      const desiredCam = new THREE.Vector3(0, 9.4, 12.6);
      const desiredLook = new THREE.Vector3(0, 3.6, -28);

      if (activeLaunch) {
        desiredCam.set(
          activeLaunch.pouchX * 0.65,
          9.0 - activeLaunch.forceRatio * 0.7,
          12.8 + activeLaunch.forceRatio * 2.2
        );
        desiredLook.set(-activeLaunch.pouchX * 5.2, 4.2 + (activeLaunch.pitchDeg - 22) * 0.25, -34);
      } else if (sim.state === 'flying') {
        desiredCam.set(
          clamp(sim.puckX * 0.78, -22, 22),
          clamp(sim.puckY + 6.4, 6.2, 24),
          clamp(sim.puckZ + 14.5, farZ + 10, 14)
        );
        desiredLook.set(sim.puckX * 0.85, Math.max(1.2, sim.puckY * 0.65), sim.puckZ - 9);
      } else if (sim.state === 'settled' && sim.flightTime > 0.1) {
        desiredCam.set(
          clamp((sim.puckX + targetPos.x) * 0.5, -20, 20),
          11.2,
          clamp(Math.max(sim.puckZ, targetPos.z) + 15.5, farZ + 12, 12)
        );
        desiredLook.set(
          (sim.puckX + targetPos.x) * 0.5,
          1.2,
          (sim.puckZ + targetPos.z) * 0.5
        );
      }

      const camSmooth = 1 - Math.exp(-5.4 * dt);
      camPos.lerp(desiredCam, camSmooth);
      camLook.lerp(desiredLook, camSmooth);
      camera.position.copy(camPos);
      camera.lookAt(camLook);

      renderer.render(scene, camera);

      // Throttled HUD updates (~15 Hz) so React never slows down WebGL 60 FPS
      sim.hudTick += dt;
      if (sim.hudTick >= 0.065) {
        sim.hudTick = 0;
        setHud({
          dragging: Boolean(activeLaunch),
          forcePct: activeLaunch ? Math.round(activeLaunch.forceRatio * 100) : 0,
          yawDeg: activeLaunch ? Math.round(activeLaunch.yawDeg) : 0,
          pitchDeg: activeLaunch ? Math.round(activeLaunch.pitchDeg) : Math.round(24 + arcBiasRef.current),
          windSpeed: Math.round(windMag * 5.2),
          windDirLabel: compassLabel(rawWindAx, rawWindAz),
          ringsHit: sim.ringsCollected,
          orbsHit: sim.orbsHit,
          floatingEvent: sim.lastEvent,
        });
      }

      rafId = requestAnimationFrame(stepAndRender);
    };

    rafId = requestAnimationFrame(stepAndRender);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      domEl.removeEventListener('pointerdown', handlePointerDown);
      domEl.removeEventListener('pointermove', handlePointerMove);
      domEl.removeEventListener('pointerup', handlePointerUp);
      domEl.removeEventListener('pointercancel', handlePointerUp);
      domEl.removeEventListener('wheel', handleWheel);
      skyTex.dispose();
      groundTex.dispose();
      renderer.dispose();
    };
  }, [map, theme, shotNonce, phase, locked, activeDebuff, upgrades.extendedAim, upgrades.heavyCore, upgrades.magnetRim]);

  const forceRatio = hud.forcePct / 100;
  const barColor = powerColorHex(forceRatio);

  return (
    <div className="relative w-full max-w-[680px] mx-auto select-none">
      {/* Three.js WebGL 3D Viewport */}
      <div
        ref={mountRef}
        className="w-full aspect-[720/500] rounded-2xl overflow-hidden shadow-2xl border border-white/15 bg-slate-950 cursor-grab active:cursor-grabbing"
      />

      {/* TOP-LEFT HUD: Tension Meter, Yaw & Launch Elevation Readout */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1.5">
        <div
          className="px-3 py-2 rounded-xl bg-slate-950/75 backdrop-blur-sm border text-white shadow-lg min-w-[195px]"
          style={{ borderColor: hud.dragging ? `${barColor}aa` : 'rgba(255,255,255,0.14)' }}
        >
          <div className="flex items-center justify-between text-[10px] font-extrabold tracking-wide uppercase">
            <span className="text-slate-300">Slingshot Tension</span>
            <span style={{ color: hud.dragging ? barColor : '#94a3b8' }}>{hud.forcePct}%</span>
          </div>
          <div className="mt-1 h-2 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-75"
              style={{
                width: `${Math.max(hud.dragging ? 4 : 0, hud.forcePct)}%`,
                background: 'linear-gradient(90deg, #22c55e, #facc15, #f97316, #ef4444)',
              }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10.5px] font-mono text-slate-200">
            <span>
              AIM {Math.abs(hud.yawDeg)}°{hud.yawDeg > 0 ? 'R' : hud.yawDeg < 0 ? 'L' : 'C'}
            </span>
            <span>ARC {hud.pitchDeg}°</span>
          </div>
        </div>

        {(hud.ringsHit > 0 || hud.orbsHit > 0) && (
          <div className="flex items-center gap-1.5">
            {hud.ringsHit > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                Rings ×{hud.ringsHit}
              </span>
            )}
            {hud.orbsHit > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-fuchsia-500/25 border border-fuchsia-400/50 text-fuchsia-200 text-[10px] font-bold">
                Sabotage Orb Hit!
              </span>
            )}
          </div>
        )}
      </div>

      {/* TOP-RIGHT HUD: 3D Wind Speed & Direction Readout */}
      <div className="pointer-events-none absolute top-3 right-3 px-3 py-2 rounded-xl bg-slate-950/75 backdrop-blur-sm border border-white/15 text-right shadow-lg">
        <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
          {upgrades.heavyCore ? 'Aero Core (-75% Wind)' : '3D Valley Wind'}
        </div>
        <div
          className={`text-xs font-extrabold ${
            activeDebuff === 'reverse_wind' ? 'text-rose-300' : 'text-sky-300'
          }`}
        >
          {hud.windSpeed} kt · {hud.windDirLabel}
        </div>
      </div>

      {/* RIGHT-EDGE QUICK ARC / ELEVATION ADJUSTER (Mouse Wheel or Touch Buttons) */}
      {phase !== 'completed' && !locked && (
        <div className="absolute right-3 bottom-12 flex flex-col items-center gap-1 bg-slate-950/75 backdrop-blur-sm border border-white/15 rounded-xl p-1.5 shadow-lg">
          <button
            type="button"
            onClick={() => setArcBiasDeg((v) => clamp(v + 3, -10, 16))}
            title="Raise launch arc elevation (or scroll up)"
            className="w-7 h-6 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
          >
            +
          </button>
          <span className="text-[9px] font-extrabold text-amber-300 uppercase tracking-tight">
            Arc
          </span>
          <span className="text-[10px] font-mono text-white font-bold">
            {arcBiasDeg >= 0 ? `+${arcBiasDeg}°` : `${arcBiasDeg}°`}
          </span>
          <button
            type="button"
            onClick={() => setArcBiasDeg((v) => clamp(v - 3, -10, 16))}
            title="Lower launch arc elevation (or scroll down)"
            className="w-7 h-6 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
          >
            −
          </button>
        </div>
      )}

      {/* FLOATING IN-FLIGHT EVENT POPUP */}
      {hud.floatingEvent && (
        <div
          key={hud.floatingEvent.id}
          className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-950/85 border border-white/20 text-xs font-extrabold tracking-wide shadow-xl animate-bounce"
          style={{ color: hud.floatingEvent.color }}
        >
          {hud.floatingEvent.text}
        </div>
      )}

      {/* BOTTOM CONTROLS HINT */}
      {phase !== 'completed' && !locked && !hud.dragging && (
        <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-full bg-slate-950/75 border border-white/15 text-[10.5px] font-semibold text-slate-100 whitespace-nowrap shadow">
          Drag back to draw · Drag L/R to aim yaw · Scroll or ± for Arc · Release to launch
        </div>
      )}
    </div>
  );
};
