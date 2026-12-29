import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AppThemePreset } from '../data/themes';
import type { AppTab } from './TopNav';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  ClipboardCheck,
  FileBadge2,
  FileSpreadsheet,
  FileText,
  ListChecks,
  Megaphone,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
} from 'lucide-react';

export interface DockNavItem {
  id: AppTab;
  label: string;
  badgeCount?: number;
  badgeTitle?: string;
  badgeNote?: string;
  badgeUrgent?: boolean;
}

const TAB_ICONS: Record<
  AppTab,
  React.ComponentType<{ className?: string; style?: React.CSSProperties }>
> = {
  statistics: BarChart3,
  form_builder: FileText,
  couples: Users,
  pmoc_hub: ClipboardCheck,
  certificates_released: FileBadge2,
  couple_qa: ListChecks,
  consolidated_reports: FileSpreadsheet,
  schedules: Calendar,
  counselors: UserCheck,
  certificates: Award,
  assistant_access: UserCog,
  staff_assignments: UserPlus,
  reminders: Megaphone,
  facts_almanac: BookOpen,
  monitoring: Activity,
  admin_setup: Building2,
};

interface LeftDockNavProps {
  items: DockNavItem[];
  activeId: AppTab;
  onSelect: (id: AppTab) => void;
  theme: AppThemePreset;
}

const BASE_SIZE = 44;
const PEAK_HEIGHT_EXTRA = 14;
const NEIGHBOR_WIDTH_EXTRA = 36;
const GAP_PX = 6;
const PADDING_PX = 6;
const HILL_RADIUS = (BASE_SIZE + GAP_PX) * 2;
const VENOM_REACH_PX = 145;

export const LeftDockNav: React.FC<LeftDockNavProps> = ({
  items,
  activeId,
  onSelect,
  theme,
}) => {
  const prefersReduced = useReducedMotion();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Partial<Record<AppTab, HTMLButtonElement | null>>>({});
  const prevTopRef = useRef<number | null>(null);
  const prevActiveIdRef = useRef<AppTab>(activeId);

  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);
  const [hoveredId, setHoveredId] = useState<AppTab | null>(null);
  const [isVenomSurge, setIsVenomSurge] = useState(false);

  const [capsuleBounds, setCapsuleBounds] = useState<{
    top: number;
    bottom: number;
    left: number;
    width: number;
    height: number;
    centerX: number;
    centerY: number;
    direction: 'up' | 'down' | 'none';
  } | null>(null);

  const measureActive = () => {
    const track = trackRef.current;
    const btn = btnRefs.current[activeId];
    if (!track || !btn) return;

    const top = btn.offsetTop;
    const height = btn.offsetHeight;
    const bottom = Math.max(0, track.scrollHeight - (top + height));
    const left = btn.offsetLeft;
    const width = btn.offsetWidth;
    const centerX = left + width / 2;
    const centerY = top + height / 2;

    const prevTop = prevTopRef.current;
    const direction: 'up' | 'down' | 'none' =
      prevTop === null || Math.abs(top - prevTop) < 1
        ? 'none'
        : top > prevTop
        ? 'down'
        : 'up';
    prevTopRef.current = top;
    setCapsuleBounds({ top, bottom, left, width, height, centerX, centerY, direction });
  };

  useLayoutEffect(() => {
    if (prevActiveIdRef.current !== activeId) {
      prevActiveIdRef.current = activeId;
      setIsVenomSurge(true);
      const timer = window.setTimeout(() => setIsVenomSurge(false), 660);
      measureActive();
      return () => window.clearTimeout(timer);
    }
    measureActive();
  }, [activeId, items.length, hoveredId]);

  useEffect(() => {
    const track = trackRef.current;
    const activeBtn = btnRefs.current[activeId];
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureActive());
    ro.observe(track);
    if (activeBtn) ro.observe(activeBtn);
    return () => ro.disconnect();
  }, [activeId, items.length]);

  const computeInfluence = (idx: number): number => {
    if (prefersReduced || pointerPos === null) return 0;
    const restingCenter = PADDING_PX + idx * (BASE_SIZE + GAP_PX) + BASE_SIZE / 2;
    const dist = Math.abs(pointerPos.y - restingCenter);
    if (dist >= HILL_RADIUS) return 0;
    return 0.5 * (1 + Math.cos((Math.PI * dist) / HILL_RADIUS));
  };

  // Elastic symbiote liquid spring physics: leading edge surges fast, trailing mass stretches behind
  const leadTransition = prefersReduced
    ? { duration: 0.08 }
    : { type: 'spring' as const, stiffness: 520, damping: 26, mass: 0.54 };
  const trailTransition = prefersReduced
    ? { duration: 0.08 }
    : { type: 'spring' as const, stiffness: 155, damping: 17, mass: 1.08 };
  const tendrilLagTransition = prefersReduced
    ? { duration: 0.08 }
    : { type: 'spring' as const, stiffness: 112, damping: 15, mass: 1.4 };
  const collarMagnetSpring = prefersReduced
    ? { duration: 0.05 }
    : { type: 'spring' as const, stiffness: 210, damping: 19, mass: 0.65 };
  const bridgeMagnetSpring = prefersReduced
    ? { duration: 0.05 }
    : { type: 'spring' as const, stiffness: 290, damping: 20, mass: 0.5 };
  const cursorMagnetSpring = prefersReduced
    ? { duration: 0.05 }
    : { type: 'spring' as const, stiffness: 380, damping: 22, mass: 0.38 };
  const hoverFollowTransition = prefersReduced
    ? { duration: 0.05 }
    : { type: 'spring' as const, stiffness: 360, damping: 28, mass: 0.6 };

  const topSpring = !isVenomSurge
    ? hoverFollowTransition
    : capsuleBounds?.direction === 'up'
    ? leadTransition
    : trailTransition;
  const bottomSpring = !isVenomSurge
    ? hoverFollowTransition
    : capsuleBounds?.direction === 'down'
    ? leadTransition
    : trailTransition;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    setPointerPos({ x: relX, y: relY });

    let bestId: AppTab | null = null;
    let bestDist = Infinity;
    items.forEach((item, idx) => {
      const center = PADDING_PX + idx * (BASE_SIZE + GAP_PX) + BASE_SIZE / 2;
      const d = Math.abs(relY - center);
      if (d < bestDist) {
        bestDist = d;
        bestId = item.id;
      }
    });
    setHoveredId(bestId);
  };

  const handleMouseLeave = () => {
    setPointerPos(null);
    setHoveredId(null);
  };

  // Compute 3-node tapered cursor-magnetized symbiote tendril reaching from active pill toward cursor
  let magnetPull: {
    collarX: number;
    collarY: number;
    collarSize: number;
    bridgeX: number;
    bridgeY: number;
    bridgeSize: number;
    tipX: number;
    tipY: number;
    tipSize: number;
    coreShiftX: number;
    coreShiftY: number;
    strength: number;
  } | null = null;

  if (capsuleBounds && pointerPos && !prefersReduced) {
    const dx = pointerPos.x - capsuleBounds.centerX;
    const dy = pointerPos.y - capsuleBounds.centerY;
    const dist = Math.hypot(dx, dy);
    const proximity = Math.max(0, 1 - dist / VENOM_REACH_PX);

    const clampedDist = Math.min(dist, VENOM_REACH_PX);
    const ux = dist > 0.5 ? dx / dist : 0;
    const uy = dist > 0.5 ? dy / dist : 0;

    // 3-node organic liquid filament: thick collar -> elastic mid-neck -> responsive cursor droplet
    const tipPull = Math.min(clampedDist * 0.86, 102);
    const collarX = capsuleBounds.centerX + ux * (tipPull * 0.24);
    const collarY = capsuleBounds.centerY + uy * (tipPull * 0.24);
    const bridgeX = capsuleBounds.centerX + ux * (tipPull * 0.58);
    const bridgeY = capsuleBounds.centerY + uy * (tipPull * 0.58);
    const tipX = capsuleBounds.centerX + ux * tipPull;
    const tipY = capsuleBounds.centerY + uy * tipPull;

    const collarSize = Math.round(24 + 12 * proximity);
    const bridgeSize = Math.round(15 + 13 * proximity);
    const tipSize = Math.round(17 + 13 * proximity);

    // Subtle magnetic tug on the active core itself toward the cursor
    const coreShiftX = ux * Math.min(7, dist * 0.085);
    const coreShiftY = uy * Math.min(8.5, dist * 0.105);

    magnetPull = {
      collarX,
      collarY,
      collarSize,
      bridgeX,
      bridgeY,
      bridgeSize,
      tipX,
      tipY,
      tipSize,
      coreShiftX,
      coreShiftY,
      strength: Math.max(0.28, proximity),
    };
  }

  const venomGradient = `linear-gradient(145deg, ${theme.fluidFrom} 0%, ${theme.fluidTo} 68%, #090d16 100%)`;

  return (
    /* Fixed 76px width reserved rail so hovering tabs NEVER pushes or moves the page */
    <aside
      aria-label="Workspace Navigation"
      className="no-print hidden md:flex items-center sticky top-16 h-[calc(100vh-4rem)] w-[76px] shrink-0 z-40 pl-3 overflow-visible select-none"
    >
      {/* Hidden SVG Gooey Metaball Filter powering the liquid Venom symbiote fusion */}
      {!prefersReduced && (
        <svg aria-hidden="true" className="absolute w-0 h-0 pointer-events-none">
          <defs>
            <filter id="iupod-venom-goo" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="6.5" result="blur" />
              <feColorMatrix
                in="blur"
                mode="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -9"
                result="goo"
              />
              <feComposite in="SourceGraphic" in2="goo" operator="atop" />
            </filter>
          </defs>
        </svg>
      )}

      <div
        ref={trackRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="relative flex flex-col items-start p-1.5 w-[58px] overflow-visible"
        style={{ gap: `${GAP_PX}px` }}
      >
        {/* Fixed-width vertical capsule rail backdrop */}
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-[30px] border shadow-sm pointer-events-none transition-colors duration-300"
          style={{
            backgroundColor: theme.trackBg,
            borderColor: theme.borderStrong,
          }}
        />

        {/* Venom Symbiote Metaball Layer (strictly behind z-20 crisp text/icons) */}
        {capsuleBounds && (
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none z-10 overflow-visible"
            style={prefersReduced ? undefined : { filter: 'url(#iupod-venom-goo)' }}
          >
            {/* Trailing Symbiote Tendril Droplet 1 (stretches behind during tab transitions) */}
            {!prefersReduced && (
              <motion.div
                initial={false}
                animate={{
                  top: capsuleBounds.top + 4,
                  bottom: capsuleBounds.bottom + 4,
                  left: capsuleBounds.left + 4,
                  width: Math.max(28, capsuleBounds.width - 8),
                  opacity: isVenomSurge ? 0.92 : 0,
                }}
                transition={{
                  top: capsuleBounds.direction === 'up' ? trailTransition : tendrilLagTransition,
                  bottom: capsuleBounds.direction === 'down' ? trailTransition : tendrilLagTransition,
                  left: trailTransition,
                  width: trailTransition,
                  opacity: { duration: 0.2 },
                }}
                className="absolute rounded-full"
                style={{ background: venomGradient }}
              />
            )}

            {/* Trailing Symbiote Droplet 2 (pinch-off droplet merging into the destination tab) */}
            {!prefersReduced && (
              <motion.div
                initial={false}
                animate={{
                  x: capsuleBounds.centerX - 13,
                  y: capsuleBounds.centerY - 13,
                  scale: isVenomSurge ? 1.05 : 0.45,
                  opacity: isVenomSurge ? 0.95 : 0,
                }}
                transition={{
                  x: tendrilLagTransition,
                  y: tendrilLagTransition,
                  scale: { duration: 0.35 },
                  opacity: { duration: 0.24 },
                }}
                className="absolute left-0 top-0 w-[26px] h-[26px] rounded-full"
                style={{ background: venomGradient }}
              />
            )}

            {/* 3-Node Cursor-Magnetized Symbiote Tendril (collar -> elastic neck -> tip) */}
            {!prefersReduced && magnetPull && (
              <>
                <motion.div
                  initial={false}
                  animate={{
                    x: magnetPull.collarX - magnetPull.collarSize / 2,
                    y: magnetPull.collarY - magnetPull.collarSize / 2,
                    width: magnetPull.collarSize,
                    height: magnetPull.collarSize,
                    opacity: 0.94,
                  }}
                  transition={collarMagnetSpring}
                  className="absolute left-0 top-0 rounded-full"
                  style={{ background: venomGradient }}
                />
                <motion.div
                  initial={false}
                  animate={{
                    x: magnetPull.bridgeX - magnetPull.bridgeSize / 2,
                    y: magnetPull.bridgeY - magnetPull.bridgeSize / 2,
                    width: magnetPull.bridgeSize,
                    height: magnetPull.bridgeSize,
                    opacity: 0.94,
                  }}
                  transition={bridgeMagnetSpring}
                  className="absolute left-0 top-0 rounded-full"
                  style={{ background: venomGradient }}
                />
                <motion.div
                  initial={false}
                  animate={{
                    x: magnetPull.tipX - magnetPull.tipSize / 2,
                    y: magnetPull.tipY - magnetPull.tipSize / 2,
                    width: magnetPull.tipSize,
                    height: magnetPull.tipSize,
                    opacity: 0.97,
                  }}
                  transition={cursorMagnetSpring}
                  className="absolute left-0 top-0 rounded-full"
                  style={{ background: venomGradient }}
                />
              </>
            )}

            {/* Primary Venom Symbiote Capsule Core */}
            <motion.div
              initial={false}
              animate={{
                top: capsuleBounds.top,
                bottom: capsuleBounds.bottom,
                left: capsuleBounds.left,
                width: capsuleBounds.width,
                x: magnetPull ? magnetPull.coreShiftX : 0,
                y: magnetPull ? magnetPull.coreShiftY : 0,
              }}
              transition={{
                top: topSpring,
                bottom: bottomSpring,
                left: hoverFollowTransition,
                width: hoverFollowTransition,
                x: cursorMagnetSpring,
                y: cursorMagnetSpring,
              }}
              className="absolute rounded-full"
            >
              <motion.div
                key={activeId}
                initial={prefersReduced ? false : { scaleX: 0.72, scaleY: 1.16 }}
                animate={{
                  scaleX: [0.72, 1.12, 0.95, 1.03, 1],
                  scaleY: [1.16, 0.9, 1.05, 0.98, 1],
                }}
                transition={{
                  duration: prefersReduced ? 0.05 : 0.48,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="w-full h-full rounded-full"
                style={{
                  background: venomGradient,
                }}
              />
            </motion.div>
          </div>
        )}

        {/* Crisp glossy liquid sheen resting cleanly on top of the active capsule */}
        {capsuleBounds && (
          <motion.div
            aria-hidden="true"
            initial={false}
            animate={{
              top: capsuleBounds.top,
              bottom: capsuleBounds.bottom,
              left: capsuleBounds.left,
              width: capsuleBounds.width,
              x: magnetPull ? magnetPull.coreShiftX : 0,
              y: magnetPull ? magnetPull.coreShiftY : 0,
            }}
            transition={{
              top: topSpring,
              bottom: bottomSpring,
              left: hoverFollowTransition,
              width: hoverFollowTransition,
              x: cursorMagnetSpring,
              y: cursorMagnetSpring,
            }}
            className="absolute rounded-full pointer-events-none z-10 overflow-hidden"
            style={{
              boxShadow: `0 8px 20px -4px ${theme.fluidGlow}, inset 0 1px 1px rgba(255,255,255,0.36)`,
            }}
          >
            <div
              className="absolute inset-x-2 top-1 h-1/2 rounded-full"
              style={{
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0) 100%)',
              }}
            />
          </motion.div>
        )}

        {items.map((item, idx) => {
          const active = activeId === item.id;
          const isPeakHovered = hoveredId === item.id && pointerPos !== null;
          const influence = computeInfluence(idx);
          const btnHeight = Math.round(BASE_SIZE + PEAK_HEIGHT_EXTRA * influence);
          const neighborWidth = Math.round(BASE_SIZE + NEIGHBOR_WIDTH_EXTRA * influence);
          const iconPx = Math.round(18 + 8 * influence);
          const IconComponent = TAB_ICONS[item.id] || BarChart3;
          const isHillLifted = !active && (isPeakHovered || influence > 0.14);

          // Subtle magnetic pull of hovered tab item directly toward the cursor
          let itemMagnetX = 0;
          let itemMagnetY = 0;
          if (!prefersReduced && pointerPos && influence > 0.05) {
            const restingCenterY = PADDING_PX + idx * (BASE_SIZE + GAP_PX) + BASE_SIZE / 2;
            const deltaY = pointerPos.y - restingCenterY;
            const deltaX = pointerPos.x - (PADDING_PX + BASE_SIZE / 2);
            itemMagnetY = Math.max(-4.5, Math.min(4.5, deltaY * 0.1 * influence));
            itemMagnetX = Math.max(-2.5, Math.min(6, deltaX * 0.07 * influence));
          }

          return (
            <button
              key={item.id}
              ref={(el) => {
                btnRefs.current[item.id] = el;
              }}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-label={item.badgeTitle ? `${item.label} (${item.badgeTitle})` : item.label}
              title={item.badgeTitle || item.label}
              aria-current={active ? 'page' : undefined}
              className={`relative z-20 rounded-full inline-flex items-center shrink-0 cursor-pointer focus:outline-none transition-[height,min-width,background-color,border-color,box-shadow,color,transform] duration-150 ease-out ${
                active
                  ? 'text-white font-semibold'
                  : 'text-slate-600 hover:text-slate-900 font-semibold'
              }`}
              style={{
                height: `${btnHeight}px`,
                minWidth: isPeakHovered ? `${Math.max(neighborWidth, 58)}px` : `${neighborWidth}px`,
                transform: `translate3d(${itemMagnetX.toFixed(1)}px, ${itemMagnetY.toFixed(1)}px, 0px)`,
                backgroundColor: isHillLifted ? theme.surfaceBg : 'transparent',
                border: isHillLifted ? `1px solid ${theme.borderStrong}` : '1px solid transparent',
                boxShadow: isHillLifted
                  ? `0 8px 20px -4px ${theme.fluidGlow}`
                  : 'none',
              }}
            >
              {/* Centered icon slot anchored at left */}
              <span
                className="relative inline-flex items-center justify-center shrink-0 transition-[width,height] duration-150 ease-out"
                style={{
                  width: `${Math.max(BASE_SIZE, Math.round(BASE_SIZE + 8 * influence))}px`,
                  height: `${btnHeight}px`,
                }}
              >
                <IconComponent
                  style={{
                    width: `${iconPx}px`,
                    height: `${iconPx}px`,
                    transition: 'width 150ms ease-out, height 150ms ease-out',
                  }}
                />
                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span
                    className="absolute -top-0.5 right-0.5 z-30 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono-tabular leading-none flex items-center justify-center ring-2 ring-white shadow-sm"
                    aria-hidden="true"
                  >
                    {item.badgeUrgent && !prefersReduced && (
                      <span className="absolute inset-0 rounded-full bg-red-500 animate-ping opacity-60 pointer-events-none" />
                    )}
                    <span className="relative z-10">
                      {item.badgeCount > 99 ? '99+' : item.badgeCount}
                    </span>
                  </span>
                )}
              </span>

              {/* Whole tab name expands directly inside the tab pill itself when hovered */}
              <span
                className="font-friendly-display overflow-hidden whitespace-nowrap text-[13px] font-semibold tracking-tight transition-[max-width,opacity,padding] duration-200 ease-out inline-flex items-center gap-1.5"
                style={{
                  maxWidth: isPeakHovered ? '340px' : '0px',
                  opacity: isPeakHovered ? 1 : 0,
                  paddingRight: isPeakHovered ? '14px' : '0px',
                }}
              >
                <span>{item.label}</span>
                {item.badgeNote ? (
                  <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold leading-none inline-flex items-center gap-1 shrink-0">
                    <span>{item.badgeNote}</span>
                    {typeof item.badgeCount === 'number' && item.badgeCount > 1 && (
                      <span className="px-1 py-0.2 rounded bg-white/20 font-mono-tabular">
                        {item.badgeCount > 99 ? '99+' : item.badgeCount}
                      </span>
                    )}
                  </span>
                ) : (
                  typeof item.badgeCount === 'number' &&
                  item.badgeCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono-tabular leading-none inline-flex items-center justify-center shrink-0">
                      {item.badgeCount > 99 ? '99+' : item.badgeCount}
                    </span>
                  )
                )}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
};
