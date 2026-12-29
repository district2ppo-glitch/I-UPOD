import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  createMalthusianWorld,
  CRISIS_ONSET_SEC,
  ERA_JUMP_POINTS,
  fastForwardWorldTo,
  getMalthusianStats,
  resizeMalthusianWorld,
  stepMalthusianWorld,
  TOTAL_SCREENSAVER_SEC,
  type MalthusianSimStats,
  type MalthusianWorldState,
  type SimAircraft,
  type SimBuilding,
  type SimFarmPlot,
  type SimPerson,
  type SimRiver,
  type SimShip,
  type SimVegetation,
  type SimWildlife,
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

function drawSeaAndCoast(ctx: CanvasRenderingContext2D, world: MalthusianWorldState): void {
  const { width: w, height: h, coastSide, seaDepthFrac, coastWaveOffsets, elapsedSec } = world;
  const avgPoll =
    world.rivers.length > 0
      ? world.rivers.reduce((s, r) => s + r.pollution, 0) / world.rivers.length
      : 0;
  const waterRatio = world.waterLevel / 100;

  // Sea shifts from vibrant tropical azure -> murky grey-teal as factory runoff & crisis escalate
  const seaDeep = lerpRgb([12, 74, 110], [54, 65, 62], avgPoll * 0.75 + (1 - waterRatio) * 0.25, 0.72);
  const seaShallow = lerpRgb([14, 165, 233], [92, 108, 92], avgPoll * 0.75 + (1 - waterRatio) * 0.25, 0.56);
  const sandColor = lerpRgb([253, 230, 138], [168, 142, 112], 1 - waterRatio, 0.52);

  ctx.save();
  const segs = coastWaveOffsets.length - 1;

  const traceCoastPath = (extraMargin: number) => {
    ctx.beginPath();
    if (coastSide === 'bottom') {
      const baseY = h * (1 - seaDepthFrac) - extraMargin;
      ctx.moveTo(0, h);
      ctx.lineTo(0, baseY + coastWaveOffsets[0]);
      for (let i = 1; i <= segs; i++) {
        const px = (i / segs) * w;
        const py = baseY + coastWaveOffsets[i] + Math.sin(elapsedSec * 1.4 + i) * 2.2;
        const prevX = ((i - 1) / segs) * w;
        const prevY = baseY + coastWaveOffsets[i - 1] + Math.sin(elapsedSec * 1.4 + i - 1) * 2.2;
        ctx.quadraticCurveTo(prevX, prevY, (prevX + px) / 2, (prevY + py) / 2);
      }
      ctx.lineTo(w, baseY + coastWaveOffsets[segs]);
      ctx.lineTo(w, h);
      ctx.closePath();
    } else if (coastSide === 'left') {
      const baseX = w * seaDepthFrac + extraMargin;
      ctx.moveTo(0, 0);
      ctx.lineTo(baseX + coastWaveOffsets[0], 0);
      for (let i = 1; i <= segs; i++) {
        const py = (i / segs) * h;
        const px = baseX + coastWaveOffsets[i] + Math.sin(elapsedSec * 1.4 + i) * 2.2;
        const prevY = ((i - 1) / segs) * h;
        const prevX = baseX + coastWaveOffsets[i - 1] + Math.sin(elapsedSec * 1.4 + i - 1) * 2.2;
        ctx.quadraticCurveTo(prevX, prevY, (prevX + px) / 2, (prevY + py) / 2);
      }
      ctx.lineTo(baseX + coastWaveOffsets[segs], h);
      ctx.lineTo(0, h);
      ctx.closePath();
    } else {
      const baseX = w * (1 - seaDepthFrac) - extraMargin;
      ctx.moveTo(w, 0);
      ctx.lineTo(baseX + coastWaveOffsets[0], 0);
      for (let i = 1; i <= segs; i++) {
        const py = (i / segs) * h;
        const px = baseX + coastWaveOffsets[i] + Math.sin(elapsedSec * 1.4 + i) * 2.2;
        const prevY = ((i - 1) / segs) * h;
        const prevX = baseX + coastWaveOffsets[i - 1] + Math.sin(elapsedSec * 1.4 + i - 1) * 2.2;
        ctx.quadraticCurveTo(prevX, prevY, (prevX + px) / 2, (prevY + py) / 2);
      }
      ctx.lineTo(baseX + coastWaveOffsets[segs], h);
      ctx.lineTo(w, h);
      ctx.closePath();
    }
  };

  // Sandy beach strip along coastline
  traceCoastPath(11);
  ctx.fillStyle = sandColor;
  ctx.fill();

  // Open sea gradient fill
  traceCoastPath(0);
  const grad =
    coastSide === 'bottom'
      ? ctx.createLinearGradient(0, h * (1 - seaDepthFrac), 0, h)
      : coastSide === 'left'
      ? ctx.createLinearGradient(w * seaDepthFrac, 0, 0, 0)
      : ctx.createLinearGradient(w * (1 - seaDepthFrac), 0, w, 0);
  grad.addColorStop(0, seaShallow);
  grad.addColorStop(1, seaDeep);
  ctx.fillStyle = grad;
  ctx.fill();

  // Gentle white sea foam & animated wave ripples
  ctx.strokeStyle = `rgba(224, 242, 254, ${lerp(0.18, 0.45, 1 - avgPoll)})`;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([14, 22]);
  ctx.lineDashOffset = -(elapsedSec * 14);
  traceCoastPath(-3);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.restore();
}

function drawRiver(
  ctx: CanvasRenderingContext2D,
  river: SimRiver,
  world: MalthusianWorldState
): void {
  const pts = river.points;
  if (pts.length < 2) return;
  const waterRatio = world.waterLevel / 100;
  const poll = river.pollution;
  const w = world.width;
  const h = world.height;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const traceCurve = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].xFrac * w, pts[0].yFrac * h);
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const cx = ((prev.xFrac + cur.xFrac) / 2) * w;
      const cy = ((prev.yFrac + cur.yFrac) / 2) * h;
      ctx.quadraticCurveTo(prev.xFrac * w, prev.yFrac * h, cx, cy);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.xFrac * w, last.yFrac * h);
  };

  // Riverbank / dry bed outline (reveals cracked mud when water becomes scarce)
  traceCurve();
  ctx.strokeStyle = lerpRgb([186, 230, 253], [120, 92, 64], Math.max(1 - waterRatio, poll), 0.34);
  ctx.lineWidth = river.baseWidth + 12;
  ctx.stroke();

  if (waterRatio < 0.35) {
    traceCurve();
    ctx.setLineDash([4, 8]);
    ctx.strokeStyle = `rgba(92, 64, 42, ${(0.35 - waterRatio) * 1.4})`;
    ctx.lineWidth = river.baseWidth + 4;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Color shifts dramatically with riverside factory pollution:
  // poll 0.0 -> crystal sky blue (#0ea5e9)
  // poll 0.45 -> murky greenish-olive (#65a30d / #717c32)
  // poll 0.9+ -> toxic industrial brown/grey (#713f12 / #5c4632)
  const riverColor =
    poll < 0.45
      ? lerpRgb([14, 165, 233], [108, 128, 52], poll / 0.45, 0.78)
      : lerpRgb([108, 128, 52], [102, 68, 44], (poll - 0.45) / 0.55, 0.82);

  const channelWidth = Math.max(3, 3.5 + waterRatio * river.baseWidth);
  traceCurve();
  ctx.strokeStyle = riverColor;
  ctx.lineWidth = channelWidth;
  ctx.stroke();

  // Shimmer highlight (clean white-cyan when pure; dull scum froth when polluted)
  if (waterRatio > 0.16) {
    traceCurve();
    ctx.setLineDash([10, 18]);
    ctx.lineDashOffset = -(world.elapsedSec * 20);
    ctx.strokeStyle = lerpRgb([224, 242, 254], [190, 175, 130], poll, waterRatio * 0.52);
    ctx.lineWidth = Math.max(1.2, channelWidth * 0.24);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

function drawFarmPlot(
  ctx: CanvasRenderingContext2D,
  farm: SimFarmPlot,
  waterRatio: number,
  inCrisis: boolean
): void {
  const sc = farm.growthProgress;
  const fw = farm.width * sc;
  const fh = farm.height * sc;
  const left = farm.x - fw / 2;
  const top = farm.y - fh / 2;

  ctx.save();
  // Base tilled earth
  const healthyCrop: [number, number, number] =
    farm.cropTone > 0.5 ? [217, 178, 64] : [101, 163, 13];
  const parchedCrop: [number, number, number] = [138, 114, 84];
  const dryness = farm.abandoned ? 0.88 : inCrisis ? Math.max(0.55, 1 - waterRatio) : (1 - waterRatio) * 0.4;

  ctx.fillStyle = lerpRgb(healthyCrop, parchedCrop, dryness, 0.62);
  ctx.strokeStyle = 'rgba(120, 82, 42, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(left, top, fw, fh, 3);
  ctx.fill();
  ctx.stroke();

  // Neat plowed crop furrow lines
  ctx.strokeStyle = lerpRgb([163, 230, 53], [92, 72, 48], dryness, 0.55);
  ctx.lineWidth = 1.2;
  const rowStep = 5.2;
  for (let y = top + 4; y < top + fh - 3; y += rowStep) {
    ctx.beginPath();
    ctx.moveTo(left + 3, y);
    ctx.lineTo(left + fw - 3, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawWindRibbons(ctx: CanvasRenderingContext2D, world: MalthusianWorldState): void {
  const airRatio = world.airQuality / 100;
  const windColor = lerpRgb([138, 118, 96], [224, 247, 250], airRatio, lerp(0.52, 0.34, airRatio));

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
  const foliage = lerpRgb([132, 114, 72], [22, 163, 74], vegLevelRatio * veg.vitality, 0.88);
  const foliageHi = lerpRgb([161, 140, 88], [52, 211, 153], vegLevelRatio * veg.vitality, 0.8);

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

function drawWildlife(ctx: CanvasRenderingContext2D, w: SimWildlife): void {
  if (!w.alive) return;
  const dir = w.vx >= 0 ? 1 : -1;
  const step = Math.sin(w.walkPhase) * 1.6;
  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.scale(dir, 1);

  if (w.kind === 'deer') {
    // Legs
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-2.5, -2.5);
    ctx.lineTo(-2.5 + step, 0.5);
    ctx.moveTo(2.5, -2.5);
    ctx.lineTo(2.5 - step, 0.5);
    ctx.stroke();
    // Body + neck + head
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.ellipse(0, -3.5, 4.2, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(4.2, -6.2, 1.8, 0, Math.PI * 2);
    ctx.fill();
    // Tiny antlers
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(4.5, -7.8);
    ctx.lineTo(5.6, -10);
    ctx.moveTo(4.8, -8.8);
    ctx.lineTo(3.5, -10);
    ctx.stroke();
  } else {
    // Wild boar
    ctx.fillStyle = '#57534e';
    ctx.beginPath();
    ctx.ellipse(0, -2.6, 3.8, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d6d3d1';
    ctx.fillRect(3.2, -2.6, 1.4, 0.9);
  }
  ctx.restore();
}

function drawShip(ctx: CanvasRenderingContext2D, sh: SimShip): void {
  const dir = sh.vx >= 0 ? 1 : -1;
  const bob = Math.sin(sh.bobPhase) * 1.4;
  ctx.save();
  ctx.translate(sh.x, sh.y + bob);
  ctx.scale(dir * sh.scale, sh.scale);

  // Water wake
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.5)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-12, 2.5);
  ctx.lineTo(-22, 3.5);
  ctx.stroke();

  if (sh.kind === 'sailboat') {
    // Hull
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.lineTo(8, 0);
    ctx.lineTo(5, 3.5);
    ctx.lineTo(-5, 3.5);
    ctx.closePath();
    ctx.fill();
    // Mast & Sail
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(6, -1);
    ctx.lineTo(0, -1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.moveTo(-0.8, -9);
    ctx.lineTo(-5.5, -1);
    ctx.lineTo(-0.8, -1);
    ctx.closePath();
    ctx.fill();
  } else {
    // Cargo ship with stacked shipping containers
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(15, 0);
    ctx.lineTo(12, 4.5);
    ctx.lineTo(-12, 4.5);
    ctx.closePath();
    ctx.fill();
    // Bridge
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-11, -7, 5, 7);
    // Colorful containers
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(-4, -4, 5, 4);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(2, -4, 5, 4);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(7.5, -3.5, 4, 3.5);
  }
  ctx.restore();
}

function drawBuilding(
  ctx: CanvasRenderingContext2D,
  b: SimBuilding,
  inCrisis: boolean,
  elapsedSec: number
): void {
  const sc = b.scaleProgress;
  const bw = b.width * sc;
  const bh = b.height * sc;
  const left = b.x - bw / 2;
  const top = b.y - bh;

  ctx.save();
  if (b.kind !== 'airport') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.beginPath();
    ctx.ellipse(b.x, b.y + 1, bw * 0.56, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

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
  } else if (b.kind === 'resort') {
    // Coastal Beach Resort: Cabana villa + wooden pier + colorful beach umbrellas!
    ctx.fillStyle = '#fed7aa';
    ctx.fillRect(left + 4, top + bh * 0.35, bw * 0.46, bh * 0.65);
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.moveTo(left + 4 + bw * 0.23, top + 2);
    ctx.lineTo(left + 2, top + bh * 0.42);
    ctx.lineTo(left + 6 + bw * 0.46, top + bh * 0.42);
    ctx.closePath();
    ctx.fill();
    // Turquoise infinity pool
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(left + bw * 0.54, top + bh * 0.55, bw * 0.38, bh * 0.36);
    // Two beach umbrellas
    const umbColors = ['#f43f5e', '#facc15', '#14b8a6'];
    for (let u = 0; u < 2; u++) {
      const ux = left + bw * (0.62 + u * 0.22);
      const uy = top + bh * 0.42;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ux, uy);
      ctx.lineTo(ux, uy + 6);
      ctx.stroke();
      ctx.fillStyle = umbColors[(b.variant + u) % umbColors.length];
      ctx.beginPath();
      ctx.arc(ux, uy, 4.5, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
    }
  } else if (b.kind === 'port') {
    // Seaport: Concrete pier + Gantry crane + Colorful stacked shipping containers!
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(left, top + bh * 0.58, bw, bh * 0.42);
    // Containers
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(left + 4, top + bh * 0.34, 9, 6);
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(left + 14, top + bh * 0.34, 9, 6);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(left + 8, top + bh * 0.14, 9, 5.5);
    // Harbor Crane
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left + bw - 10, top + bh * 0.58);
    ctx.lineTo(left + bw - 10, top - 4);
    ctx.lineTo(left + bw + 4, top - 2);
    ctx.stroke();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(left + bw + 2, top - 2);
    ctx.lineTo(left + bw + 2, top + 8);
    ctx.stroke();
  } else if (b.kind === 'airport') {
    // Airport: Asphalt Runway + white centerline dashes + blinking lights + control tower!
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(left, top + bh * 0.36, bw, bh * 0.64, 3);
    ctx.fill();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(left + 6, top + bh * 0.68);
    ctx.lineTo(left + bw - 6, top + bh * 0.68);
    ctx.stroke();
    ctx.setLineDash([]);
    // Terminal + ATC Tower
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(left + 8, top + 2, 22, bh * 0.36);
    ctx.fillStyle = '#475569';
    ctx.fillRect(left + bw - 18, top - 6, 5, bh * 0.44 + 6);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(left + bw - 21, top - 10, 11, 5);
    // Blinking approach beacon
    const blink = Math.sin(elapsedSec * 5) > 0;
    ctx.fillStyle = blink ? '#f43f5e' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(left + bw - 15.5, top - 12, 1.8, 0, Math.PI * 2);
    ctx.fill();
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
    ctx.fillStyle = '#475569';
    ctx.fillRect(left + bw * 0.7, top - bh * 0.35, 5, bh * 0.75);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(left + bw * 0.7, top - bh * 0.25, 5, 2.5);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(left, top + bh * 0.28, bw * 0.85, bh * 0.72);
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
    ctx.fillStyle = inCrisis ? '#f97316' : '#fcd34d';
    ctx.fillRect(left + 4, top + bh * 0.52, 6, 4);
    ctx.fillRect(left + 13, top + bh * 0.52, 6, 4);
  } else {
    // Skyscraper
    const towerPalette = ['#0f172a', '#1e293b', '#1e3a5f', '#334155'];
    ctx.fillStyle = towerPalette[b.variant % towerPalette.length];
    ctx.fillRect(left, top, bw, bh);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(b.x - 0.8, top - 8, 1.6, 8);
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
  const headColor = isElder ? '#e2e8f0' : '#fde68a';

  ctx.save();
  ctx.translate(p.x, p.y);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 0.5, 3.2 * scale, 1.3 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  if (p.sickTimer > 0) {
    ctx.strokeStyle = 'rgba(163, 230, 53, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, -6.5 * scale, 5.5 * scale, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = legColor;
  ctx.lineWidth = 1.5 * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-1 * scale, -4.2 * scale);
  ctx.lineTo((-1.2 + stride) * scale, 0);
  ctx.moveTo(1 * scale, -4.2 * scale);
  ctx.lineTo((1.2 - stride) * scale, 0);
  ctx.stroke();

  const leanX = isElder ? dir * 1.1 : 0;
  ctx.fillStyle = bodyColor;
  if (p.sex === 'female') {
    ctx.beginPath();
    ctx.moveTo(leanX, -9.2 * scale);
    ctx.lineTo(leanX - 3.3 * scale, -3.5 * scale);
    ctx.lineTo(leanX + 3.3 * scale, -3.5 * scale);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillRect(leanX - 2.3 * scale, -9.2 * scale, 4.6 * scale, 5.4 * scale);
  }

  ctx.fillStyle = headColor;
  ctx.beginPath();
  ctx.arc(leanX, -11.2 * scale, 2.2 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Tiny hunting spear in Era I for adult hunters
  if (p.roleTag === 'hunter' && p.stage === 'adult') {
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(dir * 2.5, -5.5);
    ctx.lineTo(dir * 7.5, -10.5);
    ctx.stroke();
  }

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
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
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
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(-12, -5);
    ctx.lineTo(-9.5, -5);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(2, 0, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.arc(5, -0.5, 2.6, -Math.PI * 0.4, Math.PI * 0.4);
    ctx.fill();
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
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-2, 5.2);
    ctx.lineTo(7, 5.2);
    ctx.stroke();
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

  const resetWorld = (jumpToSec = 0) => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const h = typeof window !== 'undefined' ? window.innerHeight : 720;
    worldRef.current =
      jumpToSec > 0 ? fastForwardWorldTo(w, h, jumpToSec) : createMalthusianWorld(w, h);
    setStats(getMalthusianStats(worldRef.current));
  };

  useEffect(() => {
    resetWorld(0);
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
        const mult = speedMultiplierRef.current;
        const subSteps = Math.max(1, Math.min(18, Math.ceil(mult)));
        const stepDt = (rawDt * mult) / subSteps;
        for (let i = 0; i < subSteps; i++) {
          stepMalthusianWorld(world, stepDt);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = canvas.width / Math.max(1, world.width);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, world.width, world.height);

          const airRatio = world.airQuality / 100;
          const waterRatio = world.waterLevel / 100;
          const inCrisis = world.elapsedSec >= world.crisisStartSec;
          const crisisProgress = inCrisis
            ? Math.min(
                1,
                (world.elapsedSec - world.crisisStartSec) /
                  (world.durationSec - world.crisisStartSec)
              )
            : 0;

          // Subtle translucent atmospheric veil over live app
          const veil = inCrisis
            ? lerpRgb([15, 23, 42], [58, 36, 22], crisisProgress, 0.34 + crisisProgress * 0.28)
            : lerpRgb([30, 41, 59], [15, 23, 42], airRatio, 0.31);
          ctx.fillStyle = veil;
          ctx.fillRect(0, 0, world.width, world.height);

          // 1. Open Sea & Coastline
          drawSeaAndCoast(ctx, world);

          // 2. Winding Rivers flowing into the Sea (color shifts with factory pollution!)
          for (const river of world.rivers) {
            drawRiver(ctx, river, world);
          }

          // 3. Cleared Golden / Green Farm Plots on land
          for (const farm of world.farms) {
            drawFarmPlot(ctx, farm, waterRatio, inCrisis);
          }

          // 4. Wind ribbons (clean -> dirty smog)
          drawWindRibbons(ctx, world);

          // 5. Ships sailing on the Sea
          for (const sh of world.ships) {
            drawShip(ctx, sh);
          }

          // 6. Depth-sorted land entities (trees, wildlife, buildings, people)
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
          for (const w of world.wildlife) {
            if (w.alive) {
              drawQueue.push({
                y: w.y,
                draw: () => drawWildlife(ctx, w),
              });
            }
          }
          for (const b of world.buildings) {
            drawQueue.push({
              y: b.y,
              draw: () => drawBuilding(ctx, b, inCrisis, world.elapsedSec),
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

          // 7. Particles
          for (const pt of world.particles) {
            const life = 1 - pt.age / pt.maxAge;
            if (life <= 0) continue;
            ctx.save();
            if (pt.kind === 'smoke') {
              ctx.fillStyle = inCrisis
                ? `rgba(55, 48, 42, ${life * 0.56})`
                : `rgba(148, 163, 184, ${life * 0.44})`;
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
            } else if (pt.kind === 'hunt') {
              ctx.fillStyle = `rgba(251, 191, 36, ${life})`;
              ctx.font = '10px sans-serif';
              ctx.fillText(pt.text || '🏹', pt.x - 4, pt.y);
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

          // 8. Planes & Helicopters cruising overhead
          for (const a of world.aircraft) {
            drawAircraft(ctx, a);
          }

          // 9. Crimson vignette pulse during final Malthusian catastrophe
          if (crisisProgress > 0.55) {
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
              `rgba(153, 27, 27, ${(crisisProgress - 0.5) * 0.52 * (0.7 + pulse * 0.3)})`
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
  const isCrisis = (s?.elapsedSec || 0) >= CRISIS_ONSET_SEC;
  const isCatastropheClimax = (s?.elapsedSec || 0) >= 572;
  const previewRemaining = Math.max(0, TOTAL_SCREENSAVER_SEC - (s?.elapsedSec || 0));
  const displayCountdown = mode === 'idle' ? secondsRemaining : previewRemaining;

  const barColor = (pct: number) =>
    pct > 55 ? 'bg-emerald-400' : pct > 25 ? 'bg-amber-400' : 'bg-rose-500';

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[9999] overflow-hidden select-none"
      role="dialog"
      aria-label="Malthusian Civilization Screensaver"
    >
      <canvas ref={canvasRef} className="block w-full h-full pointer-events-none" />

      {/* Sleek Glassmorphic Top HUD */}
      <div className="fixed top-2.5 left-3 right-3 z-20 flex flex-col gap-1.5 px-3.5 py-2 rounded-2xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white shadow-2xl text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Era & Demographics */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  isCatastropheClimax
                    ? 'bg-rose-500 animate-ping'
                    : isCrisis
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-emerald-400'
                }`}
              />
              <span className="font-bold tracking-tight text-white">
                {s?.eraLabel || 'Era I · Hunter-Gatherers'}
              </span>
            </div>

            <div className="h-3.5 w-px bg-white/15 hidden sm:block" />

            <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[11px]">
              <span className="inline-flex items-center gap-1 font-bold text-white">
                <Users className="w-3.5 h-3.5 text-sky-300" />
                Pop: {s?.population ?? 0}
              </span>
              <span className="inline-flex items-center gap-1 text-sky-300">
                <span className="w-2 h-2 rounded-full bg-sky-400 inline-block" />
                M: {s?.maleCount ?? 0}
              </span>
              <span className="inline-flex items-center gap-1 text-rose-300">
                <span className="w-2 h-2 rounded-full bg-rose-400 inline-block" />
                F: {s?.femaleCount ?? 0}
              </span>
              <span className="text-slate-300">Youth: {s?.childCount ?? 0}</span>
              <span className="text-amber-300">Elders (Cane): {s?.elderCount ?? 0}</span>
            </div>
          </div>

          {/* Resource Gauges */}
          <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
            <div className="flex items-center gap-1.5" title={`River Pollution: ${s?.riverPollutionPct ?? 0}%`}>
              <Droplets className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="text-slate-300">Water</span>
              <div className="w-12 h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${barColor(s?.waterLevel ?? 100)}`}
                  style={{ width: `${s?.waterLevel ?? 100}%` }}
                />
              </div>
              <span className="font-mono-tabular font-bold w-8 text-right">
                {s?.waterLevel ?? 100}%
              </span>
            </div>

            <div className="flex items-center gap-1.5" title={`Trees remaining: ${s?.treesRemaining ?? 0}`}>
              <Trees className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-slate-300">Forest</span>
              <div className="w-12 h-2 rounded-full bg-white/15 overflow-hidden">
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
              <div className="w-12 h-2 rounded-full bg-white/15 overflow-hidden">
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

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {mode === 'preview' ? (
              <>
                <span className="px-2 py-0.5 rounded bg-amber-500/25 border border-amber-400/40 text-amber-200 font-semibold font-mono-tabular text-[10.5px]">
                  PREVIEW · {formatMmSs(s?.elapsedSec ?? 0)} / 10:00
                </span>
                <div className="inline-flex rounded-lg border border-white/20 bg-white/10 p-0.5 text-[10.5px]">
                  {[1, 5, 15].map((spd) => (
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
                  onClick={() => resetWorld(0)}
                  className="p-1.5 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  title="Restart with fresh randomized coastline & world"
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

        {/* Super Admin Preview Era Jump Bar (strictly preview-only!) */}
        {mode === 'preview' && (
          <div className="pt-1.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-400 font-semibold">Jump Era:</span>
              {ERA_JUMP_POINTS.map((ep) => (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => resetWorld(ep.sec)}
                  className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer border transition ${
                    s?.eraId === ep.id
                      ? 'bg-sky-500/30 border-sky-400 text-sky-200'
                      : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  {ep.shortLabel}
                </button>
              ))}
            </div>
            <span className="text-slate-400 font-mono-tabular">
              Coast: <strong className="text-sky-300 uppercase">{s?.coastSide || 'bottom'}</strong> ·
              Trees: <strong className="text-emerald-300">{s?.treesRemaining ?? 0}</strong> ·
              Farms: <strong className="text-amber-300">{s?.farmsCount ?? 0}</strong> ·
              Resorts: <strong>{s?.resortsCount ?? 0}</strong> ·
              Ports: <strong>{s?.portsCount ?? 0}</strong> ·
              Factories: <strong>{s?.factoriesCount ?? 0}</strong> ·
              Airports: <strong>{s?.airportsCount ?? 0}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Bottom Civilization Telemetry Strip */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-full bg-slate-950/68 backdrop-blur-md border border-white/15 text-[11px] text-slate-200 flex flex-wrap items-center justify-center gap-3 shadow-lg">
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
          Trees: <strong className="font-mono-tabular text-emerald-300">{s?.treesRemaining ?? 0}</strong>
        </span>
        {mode === 'idle' && (
          <span className="text-sky-300 font-medium">· Move mouse or press any key to wake app</span>
        )}
      </div>

      {/* Final Minute Malthusian Catastrophe Climax Banner */}
      {isCatastropheClimax && (
        <div className="fixed inset-x-4 top-1/2 -translate-y-1/2 z-30 max-w-lg mx-auto rounded-2xl bg-slate-950/85 backdrop-blur-md border-2 border-rose-500/70 p-5 text-center text-white shadow-2xl space-y-2 pointer-events-none">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/25 border border-rose-400/50 text-rose-200 text-xs font-bold uppercase tracking-wider">
            <AlertTriangle className="w-4 h-4" />
            <span>Malthusian Catastrophe · Carrying Capacity Exceeded</span>
          </div>
          <p className="text-sm font-semibold text-slate-100 leading-relaxed">
            From hunters &amp; lush forests to megacities (peak{' '}
            <span className="font-mono-tabular text-amber-300">{s?.peakPopulation ?? 0}</span>),
            unbounded growth depleted water ({s?.waterLevel ?? 0}%), cleared forests (
            {s?.treesRemaining ?? 0} trees left), and polluted rivers &amp; air ({s?.airQuality ?? 0}
            %).
          </p>
          <p className="text-xs text-slate-300">
            {mode === 'idle'
              ? `Signing out automatically in ${formatMmSs(displayCountdown)} — move mouse or press any key to resume your i-UPOD session.`
              : 'Preview climax reached — jump to any Era above, Restart, or Close Preview.'}
          </p>
        </div>
      )}
    </div>,
    document.body
  );
};
