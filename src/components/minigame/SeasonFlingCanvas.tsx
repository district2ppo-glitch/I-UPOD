import React, { useEffect, useRef } from 'react';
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
  shotNonce: number; // increments when resetting puck for next shot
  onShotStart?: () => void;
  onShotComplete: (outcome: ShotOutcome) => void;
}

interface CanvasParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
  color: string;
  text?: string;
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
}

const PUCK_RADIUS = 13;
const MAX_PULL_PX = 128;
const MAX_LAUNCH_SPEED = 930;

function powerColor(ratio: number): string {
  const r = Math.max(0, Math.min(1, ratio));
  if (r < 0.35) return '#22c55e';
  if (r < 0.65) return '#facc15';
  if (r < 0.85) return '#f97316';
  return '#ef4444';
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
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

  // Mutable simulation state held in ref for buttery 60 FPS without React re-renders
  const simRef = useRef({
    puckX: map.launchPos.x,
    puckY: map.launchPos.y,
    vx: 0,
    vy: 0,
    state: 'ready' as 'ready' | 'dragging' | 'flying' | 'settled',
    dragX: map.launchPos.x,
    dragY: map.launchPos.y,
    portalCooldown: 0,
    flightTime: 0,
    collectedCoinIds: new Set<string>(),
    hitOrbIds: new Set<string>(),
    bumperPulse: new Map<string, number>(),
    trail: [] as Array<{ x: number; y: number }>,
    particles: [] as CanvasParticle[],
    ambient: [] as AmbientMote[],
    windLines: [] as Array<{ x: number; y: number; len: number; speed: number }>,
    time: 0,
  });

  // Reset puck & pickups whenever map or shotNonce changes
  useEffect(() => {
    const s = simRef.current;
    s.puckX = map.launchPos.x;
    s.puckY = map.launchPos.y;
    s.vx = 0;
    s.vy = 0;
    s.state = phase === 'completed' || locked ? 'settled' : 'ready';
    s.dragX = map.launchPos.x;
    s.dragY = map.launchPos.y;
    s.portalCooldown = 0;
    s.flightTime = 0;
    s.collectedCoinIds = new Set<string>();
    s.hitOrbIds = new Set<string>();
    s.bumperPulse = new Map<string, number>();
    s.trail = [];
    s.particles = [];

    // Seed ambient seasonal particles + wind streamlines
    s.ambient = Array.from({ length: 28 }, () => ({
      x: Math.random() * map.width,
      y: Math.random() * map.height,
      vx: (Math.random() - 0.5) * 18,
      vy: 14 + Math.random() * 24,
      size: 2 + Math.random() * 3,
      phase: Math.random() * Math.PI * 2,
    }));

    s.windLines = Array.from({ length: 18 }, () => ({
      x: Math.random() * map.width,
      y: Math.random() * map.height,
      len: 28 + Math.random() * 44,
      speed: 0.7 + Math.random() * 0.6,
    }));
  }, [map, shotNonce, phase, locked]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;
    let lastTs = performance.now();

    const toCanvasCoords = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / Math.max(1, rect.width)) * propsRef.current.map.width,
        y: ((clientY - rect.top) / Math.max(1, rect.height)) * propsRef.current.map.height,
      };
    };

    const spawnBurst = (x: number, y: number, color: string, count = 10, text?: string) => {
      const s = simRef.current;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 45 + Math.random() * 140;
        s.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          age: 0,
          maxAge: 0.45 + Math.random() * 0.3,
          size: 2.5 + Math.random() * 2.5,
          color,
        });
      }
      if (text) {
        s.particles.push({
          x,
          y: y - 10,
          vx: 0,
          vy: -38,
          age: 0,
          maxAge: 0.95,
          size: 12,
          color,
          text,
        });
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      const { phase: curPhase, locked: isLocked } = propsRef.current;
      const s = simRef.current;
      if (isLocked || curPhase === 'completed' || s.state !== 'ready') return;
      const pt = toCanvasCoords(e.clientX, e.clientY);
      const dist = Math.hypot(pt.x - s.puckX, pt.y - s.puckY);
      if (dist <= 95) {
        canvas.setPointerCapture(e.pointerId);
        s.state = 'dragging';
        s.dragX = pt.x;
        s.dragY = pt.y;
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const s = simRef.current;
      if (s.state !== 'dragging') return;
      const pt = toCanvasCoords(e.clientX, e.clientY);
      const dx = pt.x - s.puckX;
      const dy = pt.y - s.puckY;
      const d = Math.hypot(dx, dy);
      if (d > MAX_PULL_PX) {
        s.dragX = s.puckX + (dx / d) * MAX_PULL_PX;
        s.dragY = s.puckY + (dy / d) * MAX_PULL_PX;
      } else {
        s.dragX = pt.x;
        s.dragY = pt.y;
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const s = simRef.current;
      if (s.state !== 'dragging') return;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
      const pullX = s.puckX - s.dragX;
      const pullY = s.puckY - s.dragY;
      const pullDist = Math.hypot(pullX, pullY);
      if (pullDist < 12) {
        s.state = 'ready';
        return;
      }

      const ratio = Math.min(1, pullDist / MAX_PULL_PX);
      const heavyDebuffFactor = propsRef.current.activeDebuff === 'heavy_puck' ? 0.8 : 1;
      const launchSpeed = ratio * MAX_LAUNCH_SPEED * heavyDebuffFactor;
      s.vx = (pullX / pullDist) * launchSpeed;
      s.vy = (pullY / pullDist) * launchSpeed;
      s.state = 'flying';
      s.flightTime = 0;
      s.trail = [{ x: s.puckX, y: s.puckY }];
      propsRef.current.onShotStart?.();
    };

    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerup', handlePointerUp);
    canvas.addEventListener('pointercancel', handlePointerUp);

    const stepPhysics = (dt: number) => {
      const s = simRef.current;
      const { map: m, phase: curPhase, upgrades: upg, activeDebuff: debuff } = propsRef.current;
      const isPractice = curPhase === 'practice_1' || curPhase === 'practice_2';
      const effectiveTargetRadius =
        debuff === 'shrunk_target' ? Math.round(m.targetRadius * 0.68) : m.targetRadius;

      s.time += dt;
      if (s.portalCooldown > 0) s.portalCooldown = Math.max(0, s.portalCooldown - dt);

      // Decay bumper pulses
      for (const [k, v] of s.bumperPulse.entries()) {
        const next = v - dt * 4;
        if (next <= 0) s.bumperPulse.delete(k);
        else s.bumperPulse.set(k, next);
      }

      // Wind direction (flipped if Reverse Wind debuff active)
      const windSign = debuff === 'reverse_wind' ? -1 : 1;
      const windAx = m.windVector.x * windSign;
      const windAy = m.windVector.y * windSign;

      // Update wind streamlines
      for (const wl of s.windLines) {
        wl.x += windAx * 1.5 * wl.speed * dt;
        wl.y += windAy * 1.5 * wl.speed * dt;
        if (wl.x < -60) wl.x = m.width + 50;
        if (wl.x > m.width + 60) wl.x = -50;
        if (wl.y < -60) wl.y = m.height + 50;
        if (wl.y > m.height + 60) wl.y = -50;
      }

      // Update ambient seasonal particles
      for (const am of s.ambient) {
        am.phase += dt * 2.2;
        am.x += (am.vx + windAx * 0.14 + Math.sin(am.phase) * 8) * dt;
        am.y += am.vy * dt;
        if (am.y > m.height + 12) {
          am.y = -10;
          am.x = Math.random() * m.width;
        }
        if (am.x < -12) am.x = m.width + 10;
        if (am.x > m.width + 12) am.x = -10;
      }

      // Update burst particles
      for (let i = s.particles.length - 1; i >= 0; i--) {
        const p = s.particles[i];
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (!p.text) {
          p.vx *= 0.94;
          p.vy *= 0.94;
        }
        if (p.age >= p.maxAge) s.particles.splice(i, 1);
      }

      if (s.state !== 'flying') return;

      // Sub-step physics for super accurate ricochets & obstacle collisions
      const subSteps = 3;
      const subDt = dt / subSteps;
      s.flightTime += dt;

      for (let step = 0; step < subSteps; step++) {
        // 1. Directional Wind Force (ignored if player owns Heavy Core!)
        if (!upg.heavyCore) {
          s.vx += windAx * subDt;
          s.vy += windAy * subDt;
        }

        // 2. Gravity Wells
        for (const gw of m.gravityWells) {
          const dx = gw.x - s.puckX;
          const dy = gw.y - s.puckY;
          const dist = Math.hypot(dx, dy);
          if (dist < gw.radius && dist > 8) {
            const pull = gw.strength * (1 - dist / gw.radius);
            s.vx += (dx / dist) * pull * subDt;
            s.vy += (dy / dist) * pull * subDt;
          }
        }

        // 3. Magnet Rim Upgrade (gentle attraction toward bullseye when gliding nearby!)
        if (upg.magnetRim) {
          const dx = m.targetPos.x - s.puckX;
          const dy = m.targetPos.y - s.puckY;
          const dist = Math.hypot(dx, dy);
          const speed = Math.hypot(s.vx, s.vy);
          if (dist < effectiveTargetRadius * 1.48 && dist > 4 && speed < 340) {
            const pull = 220 * (1 - dist / (effectiveTargetRadius * 1.48));
            s.vx += (dx / dist) * pull * subDt;
            s.vy += (dy / dist) * pull * subDt;
          }
        }

        // 4. Surface Patch Drag Multiplier (Ice, Sand, Puddles) + Heavy Puck Debuff
        let dragMult = debuff === 'heavy_puck' ? 1.38 : 1.0;
        for (const patch of m.patches) {
          const nx = (s.puckX - patch.x) / patch.rx;
          const ny = (s.puckY - patch.y) / patch.ry;
          if (nx * nx + ny * ny <= 1) {
            dragMult *= patch.dragMultiplier;
            break;
          }
        }

        // 5. Speed Booster Pads
        for (const boost of m.boosters) {
          if (
            Math.abs(s.puckX - boost.x) <= boost.width * 0.65 &&
            Math.abs(s.puckY - boost.y) <= boost.height * 0.85
          ) {
            s.vx += Math.cos(boost.angle) * boost.boostStrength * subDt * 3.4;
            s.vy += Math.sin(boost.angle) * boost.boostStrength * subDt * 3.4;
          }
        }

        // Apply friction drag
        const baseDrag = 1.05 * dragMult;
        const damp = Math.exp(-baseDrag * subDt);
        s.vx *= damp;
        s.vy *= damp;

        // Integrate position
        s.puckX += s.vx * subDt;
        s.puckY += s.vy * subDt;

        // 6. Elastic Wall Ricochets
        const wallRestitution = 0.84;
        if (s.puckX - PUCK_RADIUS < 10) {
          s.puckX = 10 + PUCK_RADIUS;
          s.vx = Math.abs(s.vx) * wallRestitution;
          spawnBurst(s.puckX - PUCK_RADIUS, s.puckY, propsRef.current.theme.accentPrimary, 6);
        } else if (s.puckX + PUCK_RADIUS > m.width - 10) {
          s.puckX = m.width - 10 - PUCK_RADIUS;
          s.vx = -Math.abs(s.vx) * wallRestitution;
          spawnBurst(s.puckX + PUCK_RADIUS, s.puckY, propsRef.current.theme.accentPrimary, 6);
        }
        if (s.puckY - PUCK_RADIUS < 10) {
          s.puckY = 10 + PUCK_RADIUS;
          s.vy = Math.abs(s.vy) * wallRestitution;
          spawnBurst(s.puckX, s.puckY - PUCK_RADIUS, propsRef.current.theme.accentPrimary, 6);
        } else if (s.puckY + PUCK_RADIUS > m.height - 10) {
          s.puckY = m.height - 10 - PUCK_RADIUS;
          s.vy = -Math.abs(s.vy) * wallRestitution;
          spawnBurst(s.puckX, s.puckY + PUCK_RADIUS, propsRef.current.theme.accentPrimary, 6);
        }

        // 7. Radial Bumper Knockbacks
        for (const bmp of m.bumpers) {
          const dx = s.puckX - bmp.x;
          const dy = s.puckY - bmp.y;
          const dist = Math.hypot(dx, dy);
          const minDist = PUCK_RADIUS + bmp.radius;
          if (dist < minDist && dist > 0.001) {
            const nx = dx / dist;
            const ny = dy / dist;
            s.puckX = bmp.x + nx * (minDist + 0.5);
            s.puckY = bmp.y + ny * (minDist + 0.5);
            const dot = s.vx * nx + s.vy * ny;
            if (dot < 0) {
              s.vx = (s.vx - 2 * dot * nx) * bmp.restitution;
              s.vy = (s.vy - 2 * dot * ny) * bmp.restitution;
              // Minimum lively bounce impulse on high-bounce bumpers
              const spd = Math.hypot(s.vx, s.vy);
              const minKick = bmp.style === 'heart' ? 280 : 185;
              if (spd < minKick) {
                s.vx = nx * minKick;
                s.vy = ny * minKick;
              }
              s.bumperPulse.set(bmp.id, 1);
              spawnBurst(
                bmp.x + nx * bmp.radius,
                bmp.y + ny * bmp.radius,
                bmp.style === 'heart' ? '#fb7185' : propsRef.current.theme.accentPrimary,
                10,
                bmp.style === 'heart' ? 'BOING!' : undefined
              );
            }
          }
        }

        // 8. Linked Warp Portals (Oct / Nov)
        if (s.portalCooldown <= 0) {
          for (const portal of m.portals) {
            const dist = Math.hypot(s.puckX - portal.x, s.puckY - portal.y);
            if (dist < portal.radius + PUCK_RADIUS * 0.5) {
              spawnBurst(portal.x, portal.y, portal.color, 14, 'WARP!');
              s.puckX = portal.exitX;
              s.puckY = portal.exitY;
              s.portalCooldown = 0.42;
              spawnBurst(portal.exitX, portal.exitY, portal.color, 14);
              break;
            }
          }
        }

        // 9. Bonus Coins Pickup
        for (const coin of m.coins) {
          if (s.collectedCoinIds.has(coin.id)) continue;
          if (Math.hypot(s.puckX - coin.x, s.puckY - coin.y) <= PUCK_RADIUS + coin.radius) {
            s.collectedCoinIds.add(coin.id);
            spawnBurst(coin.x, coin.y, '#facc15', 10, isPractice ? 'COIN' : `+${coin.value}`);
          }
        }

        // 10. Sabotage Orbs (ONLY active on Final Official Shot!)
        for (const orb of m.sabotageOrbs) {
          if (s.hitOrbIds.has(orb.id)) continue;
          if (Math.hypot(s.puckX - orb.x, s.puckY - orb.y) <= PUCK_RADIUS + orb.radius) {
            s.hitOrbIds.add(orb.id);
            spawnBurst(
              orb.x,
              orb.y,
              isPractice ? '#94a3b8' : '#e879f9',
              14,
              isPractice ? 'PRACTICE ORB' : 'SABOTAGE!'
            );
          }
        }
      }

      // Record sleek flight trail
      s.trail.push({ x: s.puckX, y: s.puckY });
      if (s.trail.length > 26) s.trail.shift();

      // Check stopping condition
      const speed = Math.hypot(s.vx, s.vy);
      if ((speed < 14 && s.flightTime > 0.35) || s.flightTime > 9.5) {
        s.vx = 0;
        s.vy = 0;
        s.state = 'settled';

        const distToBullseye = Math.round(
          Math.hypot(s.puckX - m.targetPos.x, s.puckY - m.targetPos.y)
        );
        const scoreInfo = calculateShotScore(
          distToBullseye,
          effectiveTargetRadius,
          s.collectedCoinIds.size
        );

        spawnBurst(
          s.puckX,
          s.puckY,
          scoreInfo.landedRing === 'BULLSEYE!' ? '#22c55e' : propsRef.current.theme.accentPrimary,
          18,
          isPractice ? `${scoreInfo.landedRing} (Practice)` : `+${scoreInfo.totalScore} PTS!`
        );

        propsRef.current.onShotComplete({
          isPractice,
          distancePx: distToBullseye,
          bullseyeScore: isPractice ? 0 : scoreInfo.bullseyeScore,
          coinsCollected: s.collectedCoinIds.size,
          coinBonus: isPractice ? 0 : scoreInfo.coinBonus,
          totalScore: isPractice ? 0 : scoreInfo.totalScore,
          sabotageOrbsHit: isPractice ? 0 : s.hitOrbIds.size,
          landedRing: scoreInfo.landedRing,
        });
      }
    };

    const draw = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const s = simRef.current;
      const { map: m, theme: th, phase: curPhase, upgrades: upg, activeDebuff: debuff } =
        propsRef.current;
      const isPractice = curPhase === 'practice_1' || curPhase === 'practice_2';
      const effectiveTargetRadius =
        debuff === 'shrunk_target' ? Math.round(m.targetRadius * 0.68) : m.targetRadius;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.floor(m.width * dpr);
      const targetH = Math.floor(m.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Vibrant Seasonal Arena Backdrop
      const bgGrad = ctx.createLinearGradient(0, 0, 0, m.height);
      bgGrad.addColorStop(0, th.bgGradient[0]);
      bgGrad.addColorStop(1, th.bgGradient[1]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, m.width, m.height);

      // Subtle grid lines
      ctx.strokeStyle = th.gridColor;
      ctx.lineWidth = 1;
      for (let gx = 40; gx < m.width; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 10);
        ctx.lineTo(gx, m.height - 10);
        ctx.stroke();
      }
      for (let gy = 40; gy < m.height; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(10, gy);
        ctx.lineTo(m.width - 10, gy);
        ctx.stroke();
      }

      // Arena glowing border frame
      ctx.strokeStyle = th.arenaBorder;
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, m.width - 20, m.height - 20);

      // 2. Animated Wind Current Particle Lines
      const windSign = debuff === 'reverse_wind' ? -1 : 1;
      const windAng = Math.atan2(m.windVector.y * windSign, m.windVector.x * windSign);
      ctx.save();
      ctx.strokeStyle =
        debuff === 'reverse_wind' ? 'rgba(232, 121, 249, 0.32)' : 'rgba(224, 242, 254, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      for (const wl of s.windLines) {
        ctx.beginPath();
        ctx.moveTo(wl.x, wl.y);
        ctx.lineTo(wl.x + Math.cos(windAng) * wl.len, wl.y + Math.sin(windAng) * wl.len);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Surface Patches (Low-Friction Ice, Sand Traps, Rain Puddles)
      for (const patch of m.patches) {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
        if (patch.kind === 'ice') {
          ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
          ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
        } else if (patch.kind === 'sand') {
          ctx.fillStyle = 'rgba(217, 119, 6, 0.32)';
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
        } else {
          ctx.fillStyle = 'rgba(34, 211, 238, 0.26)';
          ctx.strokeStyle = 'rgba(103, 232, 249, 0.55)';
        }
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          patch.kind === 'ice' ? 'ICE' : patch.kind === 'sand' ? 'SAND' : 'SLICK',
          patch.x,
          patch.y + 3
        );
        ctx.restore();
      }

      // 4. Gravity Wells (animated orbital rings)
      for (const gw of m.gravityWells) {
        ctx.save();
        const gGrad = ctx.createRadialGradient(gw.x, gw.y, 4, gw.x, gw.y, gw.radius);
        gGrad.addColorStop(0, 'rgba(168, 85, 247, 0.45)');
        gGrad.addColorStop(0.6, 'rgba(99, 102, 241, 0.14)');
        gGrad.addColorStop(1, 'rgba(99, 102, 241, 0)');
        ctx.fillStyle = gGrad;
        ctx.beginPath();
        ctx.arc(gw.x, gw.y, gw.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(192, 132, 252, 0.5)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.arc(gw.x, gw.y, 28 + ((s.time * 18) % 52), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#c084fc';
        ctx.beginPath();
        ctx.arc(gw.x, gw.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 5. Speed Booster Pads
      for (const boost of m.boosters) {
        ctx.save();
        ctx.translate(boost.x, boost.y);
        ctx.rotate(boost.angle);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-boost.width / 2, -boost.height / 2, boost.width, boost.height, 6);
        ctx.fill();
        ctx.stroke();
        // Animated chevrons pointing in boost direction
        const shift = ((s.time * 28) % 12) - 6;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        for (let c = -10; c <= 10; c += 10) {
          ctx.beginPath();
          ctx.moveTo(c + shift - 4, -6);
          ctx.lineTo(c + shift + 3, 0);
          ctx.lineTo(c + shift - 4, 6);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 6. Linked Warp Portals
      if (m.portals.length === 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.22)';
        ctx.setLineDash([5, 7]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(m.portals[0].x, m.portals[0].y);
        ctx.lineTo(m.portals[1].x, m.portals[1].y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      for (const portal of m.portals) {
        ctx.save();
        ctx.translate(portal.x, portal.y);
        ctx.rotate(s.time * 2.4);
        ctx.strokeStyle = portal.color;
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, portal.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = `${portal.color}33`;
        ctx.beginPath();
        ctx.arc(0, 0, portal.radius - 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 7. Bullseye Target Rings (with Magnet Rim halo if upgraded, or Shrunk Target indicator!)
      ctx.save();
      if (upg.magnetRim) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.arc(m.targetPos.x, m.targetPos.y, effectiveTargetRadius * 1.48, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const rings: Array<{ r: number; fill: string }> = [
        { r: effectiveTargetRadius, fill: 'rgba(255, 255, 255, 0.16)' },
        { r: effectiveTargetRadius * 0.66, fill: 'rgba(56, 189, 248, 0.35)' },
        { r: effectiveTargetRadius * 0.32, fill: '#facc15' },
      ];
      for (const ring of rings) {
        ctx.beginPath();
        ctx.arc(m.targetPos.x, m.targetPos.y, ring.r, 0, Math.PI * 2);
        ctx.fillStyle = ring.fill;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('250', m.targetPos.x, m.targetPos.y + 3);
      ctx.restore();

      // 8. Radial Bumpers (Heart / Pinwheel / Hay / Standard)
      for (const bmp of m.bumpers) {
        const pulse = s.bumperPulse.get(bmp.id) || 0;
        const r = bmp.radius * (1 + pulse * 0.22);
        ctx.save();
        ctx.translate(bmp.x, bmp.y);
        if (bmp.style === 'heart') {
          ctx.fillStyle = '#f43f5e';
          ctx.strokeStyle = '#fecdd3';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = `bold ${Math.round(r * 0.9)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('♥', 0, 1);
        } else if (bmp.style === 'pinwheel') {
          ctx.rotate(s.time * 2.5);
          ctx.fillStyle = '#ec4899';
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          for (let a = 0; a < 4; a++) {
            const ang = (a * Math.PI) / 2;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(ang) * (r - 4), Math.sin(ang) * (r - 4));
            ctx.stroke();
          }
        } else {
          ctx.fillStyle = bmp.style === 'hay' ? '#ca8a04' : th.accentSecondary;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
          ctx.fill();
        }
        ctx.restore();
      }

      // 9. Bonus Coins
      for (const coin of m.coins) {
        if (s.collectedCoinIds.has(coin.id)) continue;
        const bob = Math.sin(s.time * 4 + coin.x) * 2;
        ctx.save();
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(coin.x, coin.y + bob, coin.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#854d0e';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('+', coin.x, coin.y + bob + 3);
        ctx.restore();
      }

      // 10. Glowing Sabotage Orbs
      for (const orb of m.sabotageOrbs) {
        if (s.hitOrbIds.has(orb.id)) continue;
        const glow = 0.65 + 0.35 * Math.sin(s.time * 5 + orb.y);
        ctx.save();
        const oGrad = ctx.createRadialGradient(orb.x, orb.y, 2, orb.x, orb.y, orb.radius * 2.1);
        oGrad.addColorStop(
          0,
          isPractice ? 'rgba(148, 163, 184, 0.6)' : `rgba(232, 121, 249, ${0.85 * glow})`
        );
        oGrad.addColorStop(1, 'rgba(232, 121, 249, 0)');
        ctx.fillStyle = oGrad;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, orb.radius * 2.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = isPractice ? '#64748b' : '#c026d3';
        ctx.strokeStyle = isPractice ? '#cbd5e1' : '#f5d0fe';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, orb.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('⚡', orb.x, orb.y + 0.5);
        ctx.restore();
      }

      // 11. Launch Tee Pad
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(m.launchPos.x, m.launchPos.y, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 12. Dynamic Slingshot Aim Line & Green-to-Red Power Meter when Dragging!
      if (s.state === 'dragging') {
        const pullX = s.puckX - s.dragX;
        const pullY = s.puckY - s.dragY;
        const pullDist = Math.hypot(pullX, pullY);
        const ratio = Math.min(1, pullDist / MAX_PULL_PX);
        const pCol = powerColor(ratio);

        // Elastic pullback band
        ctx.save();
        ctx.strokeStyle = pCol;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(s.puckX, s.puckY);
        ctx.lineTo(s.dragX, s.dragY);
        ctx.stroke();

        // Dynamic dotted forward aiming trajectory (with wall bounce if Extended Aim upgraded!)
        if (pullDist >= 10) {
          const dirX = pullX / pullDist;
          const dirY = pullY / pullDist;
          const totalLen = (upg.extendedAim ? 370 : 175) * (0.35 + ratio * 0.65);
          let curX = s.puckX;
          let curY = s.puckY;
          let vxDir = dirX;
          let vyDir = dirY;
          let traveled = 0;
          const stepPx = 11;

          while (traveled < totalLen) {
            curX += vxDir * stepPx;
            curY += vyDir * stepPx;
            traveled += stepPx;
            // Wall bounce preview for Extended Aim Line upgrade
            if (curX < 10 + PUCK_RADIUS) {
              curX = 10 + PUCK_RADIUS;
              vxDir = Math.abs(vxDir);
              if (!upg.extendedAim) break;
            } else if (curX > m.width - 10 - PUCK_RADIUS) {
              curX = m.width - 10 - PUCK_RADIUS;
              vxDir = -Math.abs(vxDir);
              if (!upg.extendedAim) break;
            }
            if (curY < 10 + PUCK_RADIUS) {
              curY = 10 + PUCK_RADIUS;
              vyDir = Math.abs(vyDir);
              if (!upg.extendedAim) break;
            }
            const alpha = Math.max(0.15, 1 - traveled / totalLen);
            ctx.fillStyle = pCol;
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(curX, curY, upg.extendedAim ? 3.2 : 2.8, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }

        // Crisp power meter pill next to puck
        const barW = 62;
        const barH = 7;
        const bx = s.puckX - barW / 2;
        const by = s.puckY + 26;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.beginPath();
        ctx.roundRect(bx - 2, by - 2, barW + 4, barH + 4, 4);
        ctx.fill();
        const meterGrad = ctx.createLinearGradient(bx, by, bx + barW, by);
        meterGrad.addColorStop(0, '#22c55e');
        meterGrad.addColorStop(0.5, '#facc15');
        meterGrad.addColorStop(0.8, '#f97316');
        meterGrad.addColorStop(1, '#ef4444');
        ctx.fillStyle = meterGrad;
        ctx.beginPath();
        ctx.roundRect(bx, by, barW * ratio, barH, 3);
        ctx.fill();
        ctx.restore();
      }

      // 13. Puck Motion Trail
      if (s.trail.length > 1) {
        ctx.save();
        for (let i = 1; i < s.trail.length; i++) {
          const frac = i / s.trail.length;
          ctx.strokeStyle =
            debuff === 'heavy_puck'
              ? `rgba(245, 158, 11, ${frac * 0.55})`
              : `rgba(255, 255, 255, ${frac * 0.55})`;
          ctx.lineWidth = PUCK_RADIUS * frac * 0.9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(s.trail[i - 1].x, s.trail[i - 1].y);
          ctx.lineTo(s.trail[i].x, s.trail[i].y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 14. The Puck!
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 10;
      ctx.fillStyle =
        debuff === 'heavy_puck'
          ? '#78716c'
          : upg.heavyCore
          ? '#38bdf8'
          : '#ffffff';
      ctx.strokeStyle = th.accentPrimary;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(s.puckX, s.puckY, PUCK_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = th.bgGradient[0];
      ctx.beginPath();
      ctx.arc(s.puckX, s.puckY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 15. Burst Particles & Floating Score Popups
      for (const p of s.particles) {
        const life = 1 - p.age / p.maxAge;
        if (life <= 0) continue;
        ctx.save();
        ctx.globalAlpha = life;
        if (p.text) {
          ctx.fillStyle = p.color;
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(p.text, p.x, p.y);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * life, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 16. Ambient Seasonal Weather Particles
      ctx.save();
      ctx.fillStyle = th.particleColor;
      for (const am of s.ambient) {
        ctx.globalAlpha = 0.45;
        if (th.particleKind === 'rain') {
          ctx.strokeStyle = th.particleColor;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(am.x, am.y);
          ctx.lineTo(am.x - 2, am.y + 8);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(am.x, am.y, am.size * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 17. Foggy Screen Debuff Cloud Overlay!
      if (debuff === 'foggy_screen') {
        ctx.save();
        for (let f = 0; f < 6; f++) {
          const fx = ((f * 130 + s.time * (18 + f * 4)) % (m.width + 200)) - 100;
          const fy = 190 + (f % 3) * 110;
          const fg = ctx.createRadialGradient(fx, fy, 15, fx, fy, 130);
          fg.addColorStop(0, 'rgba(226, 232, 240, 0.74)');
          fg.addColorStop(1, 'rgba(226, 232, 240, 0)');
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(fx, fy, 130, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 18. Wind Compass Badge (top-left inside arena)
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(18, 18, 118, 34, 8);
      ctx.fill();
      ctx.stroke();

      const windMag = Math.round(Math.hypot(m.windVector.x, m.windVector.y));
      ctx.translate(36, 35);
      ctx.rotate(windAng);
      ctx.strokeStyle = upg.heavyCore
        ? '#64748b'
        : debuff === 'reverse_wind'
        ? '#e879f9'
        : '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(8, 0);
      ctx.lineTo(3, -4);
      ctx.moveTo(8, 0);
      ctx.lineTo(3, 4);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(
        upg.heavyCore ? 'WIND IGNORED' : debuff === 'reverse_wind' ? 'REV WIND' : `WIND ${windMag}`,
        54,
        33
      );
      ctx.fillStyle = '#94a3b8';
      ctx.font = '9px monospace';
      ctx.fillText(m.seedDateMmDdYyyy, 54, 45);
      ctx.restore();

      // Pull hint when ready
      if (s.state === 'ready' && curPhase !== 'completed') {
        const pulse = 0.6 + 0.4 * Math.sin(s.time * 4);
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Click & pull back on puck to fling!', m.launchPos.x, m.launchPos.y + 44);
        ctx.restore();
      }
    };

    const loop = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      stepPhysics(dt);
      draw();
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="w-full max-w-[500px] aspect-[560/680] rounded-2xl shadow-2xl touch-none select-none cursor-grab active:cursor-grabbing mx-auto block"
    />
  );
};
