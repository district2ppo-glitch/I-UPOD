import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  createMalthusianWorld,
  getMalthusianStats,
  resizeMalthusianWorld,
  stepMalthusianWorld,
  TOTAL_SCREENSAVER_SEC,
  type MalthusianSimStats,
  type MalthusianWorldState,
  type SimAircraft,
  type SimBuilding,
  type SimPerson,
  type SimVegetation,
} from '../utils/malthusianSimulation';
import {
  AlertTriangle,
  Droplets,
  FastForward,
  RotateCcw,
  Trees,
  Users,
  Wind,
  X,
} from 'lucide-react';

interface MalthusianScreensaverOverlayProps {
  mode: 'idle' | 'preview';
  secondsRemaining: number;
  onDismiss: () => void;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function lerpRgb(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number,
  alpha = 1
): string {
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(lerp(c1[0], c2[0], k));
  const g = Math.round(lerp(c1[1], c2[1], k));
  const b = Math.round(lerp(c1[2], c2[2], k));
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

function formatMmSs(totalSec: number): string {
  const s = Math.max(0, Math.ceil(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function drawRiver(ctx: CanvasRenderingContext2D, world: MalthusianWorldState): void {
  const pts = world.riverPoints;
  if (pts.length < 2) return;
  const waterRatio = world.waterLevel / 100;
  const w = world.width;
  const h = world.height;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const traceCurve = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].xFrac * w - 20, pts[0].yFrac * h);
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const cx = ((prev.xFrac + cur.xFrac) / 2) * w;
      const cy = ((prev.yFrac + cur.yFrac) / 2) * h;
      ctx.quadraticCurveTo(prev.xFrac * w, prev.yFrac * h, cx, cy);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.xFrac * w + 20, last.yFrac * h);
  };

  // Dry riverbed / sandy bank outline (more visible as water recedes)
  traceCurve();
  ctx.strokeStyle = lerpRgb([186, 230, 253], [146, 117, 84], 1 - waterRatio, 0.32);
  ctx.lineWidth = 38;
  ctx.stroke();

  // Cracked dry mud lines when water becomes scarce
  if (waterRatio < 0.35) {
    traceCurve();
    ctx.setLineDash([5, 9]);
    ctx.strokeStyle = `rgba(92, 64, 42, ${(0.35 - waterRatio) * 1.4})`;
    ctx.lineWidth = 24;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Active flowing water channel (shrinks from lush 30px down to thin 3.5px trickle!)
  const channelWidth = Math.max(3.5, 4 + waterRatio * 27);
  traceCurve();
  ctx.strokeStyle = lerpRgb([120, 113, 86], [14, 165, 233], waterRatio, 0.72);
  ctx.lineWidth = channelWidth;
  ctx.stroke();

  // Sparkling highlight shimmer on healthy water
  if (waterRatio > 0.2) {
    traceCurve();
    ctx.setLineDash([12, 18]);
    ctx.lineDashOffset = -(world.elapsedSec * 22);
    ctx.strokeStyle = `rgba(224, 242, 254, ${waterRatio * 0.55})`;
    ctx.lineWidth = Math.max(1.5, channelWidth * 0.25);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

function drawWindRibbons(ctx: CanvasRenderingContext2D, world: MalthusianWorldState): void {
  const airRatio = world.airQuality / 100;
  // Clean wind = crisp icy cyan-white; Dirty air = brownish-grey smog
  const windColor = lerpRgb([138, 118, 96], [224, 247, 250], airRatio, lerp(0.5, 0.34, airRatio));

  ctx.save();
  ctx.lineCap = 'round';
  for (const r of world.windRibbons) {
    ctx.beginPath();
    ctx.moveTo(r.x - r.length, r.y);
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const px = r.x - r.length + r.length * f;
      const py = r.y + Math.sin(r.phase + f * Math.PI * 2) * r.amp;
      ctx.lineTo(px, py);
    }
    ctx.strokeStyle = windColor;
    ctx.lineWidth = lerp(2.8, 1.3, airRatio);
    ctx.stroke();
  }
  ctx.restore();
}

function drawVegetation(
  ctx: CanvasRenderingContext2D,
  veg: SimVegetation,
  vegLevelRatio: number
): void {
  if (veg.vitality <= 0.04) return;
  const s = veg.size * veg.vitality;
  // Lush emerald -> parched olive/brown as vegetation collapses
  const foliage = lerpRgb([132, 114, 72], [22, 163, 74], vegLevelRatio * veg.vitality, 0.85);
  const foliageHi = lerpRgb([161, 140, 88], [52, 211, 153], vegLevelRatio * veg.vitality, 0.78);

  ctx.save();
  ctx.translate(veg.x, veg.y);
  if (veg.kind === 'bush') {
    ctx.fillStyle = foliage;
    ctx.beginPath();
    ctx.arc(-s * 0.3, -s * 0.25, s * 0.45, 0, Math.PI * 2);
    ctx.arc(s * 0.25, -s * 0.22, s * 0.4, 0, Math.PI * 2);
    ctx.arc(0, -s * 0.45, s * 0.46, 0, Math.PI * 2);
    ctx.fill();
  } else if (veg.kind === 'pine') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-s * 0.12, -s * 0.4, s * 0.24, s * 0.42);
    ctx.fillStyle = foliage;
    ctx.beginPath();
    ctx.moveTo(0, -s * 1.45);
    ctx.lineTo(-s * 0.65, -s * 0.35);
    ctx.lineTo(s * 0.65, -s * 0.35);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-s * 0.13, -s * 0.55, s * 0.26, s * 0.55);
    ctx.fillStyle = foliage;
    ctx.beginPath();
    ctx.arc(0, -s * 0.88, s * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = foliageHi;
    ctx.beginPath();
    ctx.arc(-s * 0.18, -s * 1.0, s * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBuilding(
  ctx: CanvasRenderingContext2D,
  b: SimBuilding,
  inCrisis: boolean
): void {
  const sc = b.scaleProgress;
  const bw = b.width * sc;
  const bh = b.height * sc;
  const left = b.x - bw / 2;
  const top = b.y - bh;

  ctx.save();
  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + 1, bw * 0.58, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  if (b.kind === 'hut') {
    ctx.fillStyle = '#d6b88d';
    ctx.fillRect(left + bw * 0.15, top + bh * 0.45, bw * 0.7, bh * 0.55);
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.moveTo(b.x, top);
    ctx.lineTo(left - 2, top + bh * 0.5);
    ctx.lineTo(left + bw + 2, top + bh * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#451a03';
    ctx.fillRect(b.x - 1.8, b.y - 4.5, 3.6, 4.5);
  } else if (b.kind === 'house') {
    const wallPalette = ['#f8fafc', '#fef3c7', '#e0f2fe', '#fce7f3'];
    const roofPalette = ['#b91c1c', '#0f766e', '#1d4ed8', '#9a3412'];
    ctx.fillStyle = wallPalette[b.variant % wallPalette.length];
    ctx.fillRect(left + 1, top + bh * 0.38, bw - 2, bh * 0.62);
    ctx.fillStyle = roofPalette[b.variant % roofPalette.length];
    ctx.beginPath();
    ctx.moveTo(b.x, top);
    ctx.lineTo(left - 2, top + bh * 0.42);
    ctx.lineTo(left + bw + 2, top + bh * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.fillRect(left + 4, top + bh * 0.55, 3.5, 3.5);
    ctx.fillRect(left + bw - 7.5, top + bh * 0.55, 3.5, 3.5);
    ctx.fillStyle = '#475569';
    ctx.fillRect(b.x - 2, b.y - 5.5, 4, 5.5);
  } else if (b.kind === 'apartment') {
    ctx.fillStyle = b.variant % 2 === 0 ? '#cbd5e1' : '#e2e8f0';
    ctx.fillRect(left, top, bw, bh);
    ctx.fillStyle = '#475569';
    ctx.fillRect(left - 1, top, bw + 2, 3);
    const cols = 3;
    const rows = Math.max(3, b.floors);
    const padX = bw / (cols + 1);
    const padY = (bh - 6) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = (r + c + b.variant) % 3 !== 0;
        ctx.fillStyle = lit ? (inCrisis ? '#fb923c' : '#fef08a') : '#334155';
        ctx.fillRect(left + padX * (c + 0.55), top + 5 + r * padY, 3.5, 3.2);
      }
    }
  } else if (b.kind === 'factory') {
    // Smokestack
    ctx.fillStyle = '#475569';
    ctx.fillRect(left + bw * 0.7, top - bh * 0.35, 5, bh * 0.75);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(left + bw * 0.7, top - bh * 0.25, 5, 2.5);
    // Main plant body
    ctx.fillStyle = '#64748b';
    ctx.fillRect(left, top + bh * 0.28, bw * 0.85, bh * 0.72);
    // Sawtooth roof
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(left, top + bh * 0.3);
    ctx.lineTo(left + bw * 0.28, top + bh * 0.08);
    ctx.lineTo(left + bw * 0.28, top + bh * 0.3);
    ctx.lineTo(left + bw * 0.56, top + bh * 0.08);
    ctx.lineTo(left + bw * 0.56, top + bh * 0.3);
    ctx.lineTo(left + bw * 0.85, top + bh * 0.3);
    ctx.closePath();
    ctx.fill();
    // Industrial windows
    ctx.fillStyle = inCrisis ? '#f97316' : '#fcd34d';
    ctx.fillRect(left + 4, top + bh * 0.52, 6, 4);
    ctx.fillRect(left + 13, top + bh * 0.52, 6, 4);
  } else {
    // Skyscraper
    const towerPalette = ['#0f172a', '#1e293b', '#1e3a5f', '#334155'];
    ctx.fillStyle = towerPalette[b.variant % towerPalette.length];
    ctx.fillRect(left, top, bw, bh);
    // Roof spire
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(b.x - 0.8, top - 8, 1.6, 8);
    // Glass bands
    const rows = Math.max(5, b.floors);
    const stepY = (bh - 6) / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle =
        (r + b.variant) % 2 === 0
          ? inCrisis
            ? 'rgba(251, 146, 60, 0.72)'
            : 'rgba(125, 211, 252, 0.78)'
          : 'rgba(254, 240, 138, 0.65)';
      ctx.fillRect(left + 3, top + 4 + r * stepY, bw - 6, 2.4);
    }
  }
  ctx.restore();
}

function drawPerson(ctx: CanvasRenderingContext2D, p: SimPerson): void {
  if (!p.alive) return;
  const isChild = p.stage === 'child';
  const isElder = p.stage === 'elder';
  const dir = p.vx >= 0 ? 1 : -1;
  const stride = Math.sin(p.walkPhase) * (isChild ? 2.2 : isElder ? 1.4 : 2.6);

  // Font-sized height (~9px child, ~13px adult, ~12px elder)
  const scale = isChild ? 0.7 : isElder ? 0.94 : 1.0;

  // Distinct Male vs Female colors
  const bodyColor =
    p.sex === 'male'
      ? isChild
        ? '#7dd3fc'
        : isElder
        ? '#0284c7'
        : '#38bdf8'
      : isChild
      ? '#fda4af'
      : isElder
      ? '#be123c'
      : '#fb7185';
  const legColor = p.sex === 'male' ? '#0c4a6e' : '#881337';
  const headColor = isElder ? '#e2e8f0' : '#fde68a'; // silver/white hair tone for elders

  ctx.save();
  ctx.translate(p.x, p.y);

  // Subtle shadow dot
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 0.5, 3.2 * scale, 1.3 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sick aura indicator
  if (p.sickTimer > 0) {
    ctx.strokeStyle = 'rgba(163, 230, 53, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, -6.5 * scale, 5.5 * scale, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Animated walking legs
  ctx.strokeStyle = legColor;
  ctx.lineWidth = 1.5 * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-1 * scale, -4.2 * scale);
  ctx.lineTo((-1.2 + stride) * scale, 0);
  ctx.moveTo(1 * scale, -4.2 * scale);
  ctx.lineTo((1.2 - stride) * scale, 0);
  ctx.stroke();

  // Torso / dress (slight forward lean for elders!)
  const leanX = isElder ? dir * 1.1 : 0;
  ctx.fillStyle = bodyColor;
  if (p.sex === 'female') {
    // Distinct triangular dress silhouette for female
    ctx.beginPath();
    ctx.moveTo(leanX, -9.2 * scale);
    ctx.lineTo(leanX - 3.3 * scale, -3.5 * scale);
    ctx.lineTo(leanX + 3.3 * scale, -3.5 * scale);
    ctx.closePath();
    ctx.fill();
  } else {
    // Distinct rectangular tunic for male
    ctx.fillRect(leanX - 2.3 * scale, -9.2 * scale, 4.6 * scale, 5.4 * scale);
  }

  // Head
  ctx.fillStyle = headColor;
  ctx.beginPath();
  ctx.arc(leanX, -11.2 * scale, 2.2 * scale, 0, Math.PI * 2);
  ctx.fill();
  // Crisp dark outline so font-sized people stay super sharp over any app UI color
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Distinct Walking Cane for Elders!
  if (isElder) {
    const caneHandX = leanX + dir * 2.4 * scale;
    const caneHandY = -6.6 * scale;
    const caneTipX = leanX + dir * (4.8 + stride * 0.45) * scale;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(caneHandX, caneHandY);
    ctx.lineTo(caneTipX, 0.2);
    ctx.stroke();
    // Curved cane handle hook
    ctx.beginPath();
    ctx.arc(caneHandX - dir * 0.7, caneHandY, 1.1, Math.PI, 0, dir < 0);
    ctx.stroke();
  }

  ctx.restore();
}

function drawAircraft(ctx: CanvasRenderingContext2D, a: SimAircraft): void {
  const dir = a.vx >= 0 ? 1 : -1;
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.scale(dir * a.scale, a.scale);

  if (a.kind === 'plane') {
    // Fuselage
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Swept wings
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(-4, -9);
    ctx.lineTo(-6, -9);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-6, 8);
    ctx.lineTo(-4, 8);
    ctx.closePath();
    ctx.fill();
    // Tail fin
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(-12, -5);
    ctx.lineTo(-9.5, -5);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();
  } else {
    // Helicopter cabin + tail + spinning rotor
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(2, 0, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Cockpit glass
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.arc(5, -0.5, 2.6, -Math.PI * 0.4, Math.PI * 0.4);
    ctx.fill();
    // Tail boom & tail rotor
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(-13, -1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-13, -4);
    ctx.lineTo(-13, 2);
    ctx.stroke();
    // Skids
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-2, 5.2);
    ctx.lineTo(7, 5.2);
    ctx.stroke();
    // Animated spinning top rotor
    const rotorSpan = 3 + Math.abs(Math.cos(a.rotorPhase)) * 10;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(2, -4);
    ctx.lineTo(2, -6.5);
    ctx.moveTo(2 - rotorSpan, -6.5);
    ctx.lineTo(2 + rotorSpan, -6.5);
    ctx.stroke();
  }

  ctx.restore();
}

export const MalthusianScreensaverOverlay: React.FC<MalthusianScreensaverOverlayProps> = ({
  mode,
  secondsRemaining,
  onDismiss,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<MalthusianWorldState | null>(null);
  const speedMultiplierRef = useRef<number>(1);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [stats, setStats] = useState<MalthusianSimStats | null>(null);

  speedMultiplierRef.current = mode === 'preview' ? speedMultiplier : 1;

  const resetWorld = () => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const h = typeof window !== 'undefined' ? window.innerHeight : 720;
    worldRef.current = createMalthusianWorld(w, h);
    setStats(getMalthusianStats(worldRef.current));
  };

  useEffect(() => {
    resetWorld();
    let rafId = 0;
    let lastTs = performance.now();
    let hudTimer = 0;

    const handleResize = () => {
      const canvas = canvasRef.current;
      const world = worldRef.current;
      if (!canvas || !world) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      resizeMalthusianWorld(world, w, h);
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    const frame = (ts: number) => {
      const rawDt = Math.min(0.06, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const world = worldRef.current;
      const canvas = canvasRef.current;
      if (world && canvas) {
        // Step simulation (in preview mode, allow 4x or 8x sub-stepped cleanly!)
        const mult = speedMultiplierRef.current;
        const subSteps = Math.max(1, Math.ceil(mult));
        const stepDt = (rawDt * mult) / subSteps;
        for (let i = 0; i < subSteps; i++) {
          stepMalthusianWorld(world, stepDt);
        }

        // Render frame
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = canvas.width / Math.max(1, world.width);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, world.width, world.height);

          const airRatio = world.airQuality / 100;
          const inCrisis = world.elapsedSec >= world.crisisStartSec;
          const crisisProgress = inCrisis
            ? Math.min(
                1,
                (world.elapsedSec - world.crisisStartSec) /
                  (world.durationSec - world.crisisStartSec)
              )
            : 0;

          // Subtle translucent atmospheric veil over live app (shifts from cool clear glass to hazy smog in crisis!)
          const veil = inCrisis
            ? lerpRgb([15, 23, 42], [58, 36, 22], crisisProgress, 0.34 + crisisProgress * 0.28)
            : lerpRgb([30, 41, 59], [15, 23, 42], airRatio, 0.32);
          ctx.fillStyle = veil;
          ctx.fillRect(0, 0, world.width, world.height);

          // 1. River & Water source
          drawRiver(ctx, world);

          // 2. Wind ribbons (clean -> dirty smog)
          drawWindRibbons(ctx, world);

          // 3. Depth-sorted world drawables (vegetation, buildings, people) by Y so tiny people walk naturally around structures!
          const vegRatio = world.vegetationLevel / 100;
          type DrawItem = { y: number; draw: () => void };
          const drawQueue: DrawItem[] = [];

          for (const v of world.vegetation) {
            if (v.vitality > 0.04) {
              drawQueue.push({
                y: v.y,
                draw: () => drawVegetation(ctx, v, vegRatio),
              });
            }
          }
          for (const b of world.buildings) {
            drawQueue.push({
              y: b.y,
              draw: () => drawBuilding(ctx, b, inCrisis),
            });
          }
          for (const p of world.people) {
            if (p.alive) {
              drawQueue.push({
                y: p.y,
                draw: () => drawPerson(ctx, p),
              });
            }
          }
          drawQueue.sort((a, b) => a.y - b.y);
          for (const item of drawQueue) item.draw();

          // 4. Particles (hearts, factory smoke, contrails, memorials, crisis warnings)
          for (const pt of world.particles) {
            const life = 1 - pt.age / pt.maxAge;
            if (life <= 0) continue;
            ctx.save();
            if (pt.kind === 'smoke') {
              ctx.fillStyle = inCrisis
                ? `rgba(55, 48, 42, ${life * 0.55})`
                : `rgba(148, 163, 184, ${life * 0.42})`;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
              ctx.fill();
            } else if (pt.kind === 'contrail') {
              ctx.fillStyle = `rgba(241, 245, 249, ${life * 0.55})`;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
              ctx.fill();
            } else if (pt.kind === 'heart') {
              ctx.fillStyle = `rgba(251, 113, 133, ${life})`;
              ctx.font = 'bold 11px sans-serif';
              ctx.fillText('♥', pt.x - 4, pt.y);
            } else if (pt.kind === 'memorial') {
              ctx.fillStyle = `rgba(226, 232, 240, ${life * 0.85})`;
              ctx.font = 'bold 10px monospace';
              ctx.fillText(pt.text || '†', pt.x - 3, pt.y);
            } else if (pt.kind === 'crisis_alert') {
              ctx.fillStyle = `rgba(251, 191, 36, ${life})`;
              ctx.font = '10px sans-serif';
              ctx.fillText(pt.text || '!', pt.x - 4, pt.y);
            }
            ctx.restore();
          }

          // 5. Sky Traffic: Planes & Helicopters flying above civilization
          for (const a of world.aircraft) {
            drawAircraft(ctx, a);
          }

          // 6. Subtle crimson vignette pulse during Malthusian Catastrophe (4:38+)
          if (crisisProgress > 0.6) {
            const pulse = 0.5 + 0.5 * Math.sin(world.elapsedSec * 4.5);
            const grad = ctx.createRadialGradient(
              world.width / 2,
              world.height / 2,
              world.width * 0.25,
              world.width / 2,
              world.height / 2,
              world.width * 0.72
            );
            grad.addColorStop(0, 'rgba(0,0,0,0)');
            grad.addColorStop(
              1,
              `rgba(153, 27, 27, ${(crisisProgress - 0.55) * 0.52 * (0.7 + pulse * 0.3)})`
            );
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, world.width, world.height);
          }
        }

        hudTimer += rawDt;
        if (hudTimer >= 0.25) {
          hudTimer = 0;
          setStats(getMalthusianStats(world));
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  if (typeof document === 'undefined') return null;

  const s = stats;
  const isCrisis = (s?.elapsedSec || 0) >= 240;
  const isCatastrophe = (s?.elapsedSec || 0) >= 278;
  const previewRemaining = Math.max(0, TOTAL_SCREENSAVER_SEC - (s?.elapsedSec || 0));
  const displayCountdown = mode === 'idle' ? secondsRemaining : previewRemaining;

  const barColor = (pct: number) =>
    pct > 55 ? 'bg-emerald-400' : pct > 25 ? 'bg-amber-400' : 'bg-rose-500';

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[9999] overflow-hidden select-none"
      role="dialog"
      aria-label="Malthusian Population Simulation Screensaver"
    >
      {/* Full-screen 60 FPS transparent canvas directly over the app */}
      <canvas ref={canvasRef} className="block w-full h-full pointer-events-none" />

      {/* Sleek Compact Glassmorphic Top HUD */}
      <div className="fixed top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white shadow-2xl text-xs">
        {/* Era & Population Stats */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isCatastrophe
                  ? 'bg-rose-500 animate-ping'
                  : isCrisis
                  ? 'bg-amber-400 animate-pulse'
                  : 'bg-emerald-400'
              }`}
            />
            <span className="font-bold tracking-tight text-white">
              {s?.eraLabel || 'Era I · Early Settlement'}
            </span>
          </div>

          <div className="h-4 w-px bg-white/15 hidden sm:block" />

          <div className="flex flex-wrap items-center gap-2.5 font-mono-tabular text-[11px]">
            <span className="inline-flex items-center gap-1 font-bold text-white">
              <Users className="w-3.5 h-3.5 text-sky-300" />
              Pop: {s?.population ?? 0}
            </span>
            <span className="inline-flex items-center gap-1 text-sky-300" title="Male">
              <span className="w-2 h-2 rounded-full bg-sky-400 inline-block" />
              M: {s?.maleCount ?? 0}
            </span>
            <span className="inline-flex items-center gap-1 text-rose-300" title="Female">
              <span className="w-2 h-2 rounded-full bg-rose-400 inline-block" />
              F: {s?.femaleCount ?? 0}
            </span>
            <span className="text-slate-300" title="Children">
              Youth: {s?.childCount ?? 0}
            </span>
            <span className="text-amber-300" title="Elders walking with cane">
              Elders (Cane): {s?.elderCount ?? 0}
            </span>
          </div>
        </div>

        {/* Live Resource Gauges: Water, Vegetation, Air Quality */}
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <div className="flex items-center gap-1.5">
            <Droplets className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="text-slate-300">Water</span>
            <div className="w-14 h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${barColor(s?.waterLevel ?? 100)}`}
                style={{ width: `${s?.waterLevel ?? 100}%` }}
              />
            </div>
            <span className="font-mono-tabular font-bold w-8 text-right">
              {s?.waterLevel ?? 100}%
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Trees className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="text-slate-300">Green</span>
            <div className="w-14 h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${barColor(s?.vegetationLevel ?? 100)}`}
                style={{ width: `${s?.vegetationLevel ?? 100}%` }}
              />
            </div>
            <span className="font-mono-tabular font-bold w-8 text-right">
              {s?.vegetationLevel ?? 100}%
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Wind className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span className="text-slate-300">Air</span>
            <div className="w-14 h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${barColor(s?.airQuality ?? 100)}`}
                style={{ width: `${s?.airQuality ?? 100}%` }}
              />
            </div>
            <span className="font-mono-tabular font-bold w-8 text-right">
              {s?.airQuality ?? 100}%
            </span>
          </div>
        </div>

        {/* Countdown / Super Admin Preview Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {mode === 'preview' ? (
            <>
              <span className="px-2 py-0.5 rounded bg-amber-500/25 border border-amber-400/40 text-amber-200 font-semibold text-[10.5px]">
                SUPER ADMIN PREVIEW · {formatMmSs(s?.elapsedSec ?? 0)} / 05:00
              </span>
              <div className="inline-flex rounded-lg border border-white/20 bg-white/10 p-0.5 text-[10.5px]">
                {[1, 4, 8].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setSpeedMultiplier(spd)}
                    className={`px-2 py-0.5 rounded font-mono-tabular font-bold cursor-pointer inline-flex items-center gap-0.5 ${
                      speedMultiplier === spd
                        ? 'bg-sky-500 text-white'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {spd > 1 && <FastForward className="w-2.5 h-2.5" />}
                    {spd}×
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={resetWorld}
                className="p-1.5 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                title="Restart civilization with new random seed"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onDismiss}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </>
          ) : (
            <>
              <span
                className={`px-2.5 py-1 rounded-lg font-mono-tabular font-bold border ${
                  isCrisis
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                    : 'bg-white/10 border-white/20 text-white'
                }`}
              >
                Auto-logout in {formatMmSs(displayCountdown)}
              </span>
              <button
                type="button"
                onClick={onDismiss}
                className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer"
              >
                Resume Work
              </button>
            </>
          )}
        </div>
      </div>

      {/* Bottom Legend Pill */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-full bg-slate-950/65 backdrop-blur-md border border-white/15 text-[11px] text-slate-200 flex flex-wrap items-center justify-center gap-3 shadow-lg">
        <span>
          Marriages: <strong className="font-mono-tabular text-rose-300">{s?.marriagesTotal ?? 0}</strong>
        </span>
        <span>
          Births: <strong className="font-mono-tabular text-emerald-300">{s?.birthsTotal ?? 0}</strong>
        </span>
        <span>
          Deaths:{' '}
          <strong className="font-mono-tabular text-slate-300">{s?.deathsTotal ?? 0}</strong>{' '}
          <span className="text-[10px] text-slate-400">
            (Age {s?.deathsByAge ?? 0} · Sick {s?.deathsBySickness ?? 0} · Acc {s?.deathsByAccident ?? 0})
          </span>
        </span>
        <span>
          Structures: <strong className="font-mono-tabular text-sky-300">{s?.buildingsCount ?? 0}</strong>
        </span>
        {mode === 'idle' && (
          <span className="text-sky-300 font-medium">· Move mouse or press any key to wake app</span>
        )}
      </div>

      {/* Malthusian Catastrophe Climax Banner (Minute 4:38 – 5:00) */}
      {isCatastrophe && (
        <div className="fixed inset-x-4 top-1/2 -translate-y-1/2 z-30 max-w-lg mx-auto rounded-2xl bg-slate-950/85 backdrop-blur-md border-2 border-rose-500/70 p-5 text-center text-white shadow-2xl space-y-2 pointer-events-none">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/25 border border-rose-400/50 text-rose-200 text-xs font-bold uppercase tracking-wider">
            <AlertTriangle className="w-4 h-4" />
            <span>Malthusian Catastrophe · Carrying Capacity Exceeded</span>
          </div>
          <p className="text-sm font-semibold text-slate-100 leading-relaxed">
            Unchecked population growth (peak{' '}
            <span className="font-mono-tabular text-amber-300">{s?.peakPopulation ?? 0}</span>)
            outpaced water ({s?.waterLevel ?? 0}%), vegetation ({s?.vegetationLevel ?? 0}%), and
            clean air ({s?.airQuality ?? 0}%).
          </p>
          <p className="text-xs text-slate-300">
            {mode === 'idle'
              ? `Signing out automatically in ${formatMmSs(displayCountdown)} — move mouse or press any key to resume your i-UPOD session.`
              : 'Preview climax reached — click Restart to generate a new random civilization or Close to return.'}
          </p>
        </div>
      )}
    </div>,
    document.body
  );
};
