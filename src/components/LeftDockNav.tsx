import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AppThemePreset } from '../data/themes';
import type { AppTab } from './TopNav';
import {
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  FileText,
  UserCheck,
  UserCog,
  Users,
} from 'lucide-react';

export interface DockNavItem {
  id: AppTab;
  label: string;
}

const TAB_ICONS: Record<
  AppTab,
  React.ComponentType<{ className?: string; style?: React.CSSProperties }>
> = {
  statistics: BarChart3,
  form_builder: FileText,
  couples: Users,
  schedules: Calendar,
  counselors: UserCheck,
  certificates: Award,
  assistant_access: UserCog,
  facts_almanac: BookOpen,
  admin_setup: Building2,
};

interface LeftDockNavProps {
  items: DockNavItem[];
  activeId: AppTab;
  onSelect: (id: AppTab) => void;
  theme: AppThemePreset;
}

const BASE_SIZE = 44;
const PEAK_HEIGHT_EXTRA = 14; // 44px -> 51px at neighbor (half), 58px at cursor peak
const NEIGHBOR_WIDTH_EXTRA = 36; // 44px -> 62px at neighbor (half), peak expands to full [Icon + Name]
const GAP_PX = 6;
const PADDING_PX = 6;
const HILL_RADIUS = (BASE_SIZE + GAP_PX) * 2; // 100px => exact 0.50 cosine at 1 slot away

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

  const [pointerRelY, setPointerRelY] = useState<number | null>(null);
  const [hoveredId, setHoveredId] = useState<AppTab | null>(null);
  const [isVacuumPull, setIsVacuumPull] = useState(false);

  const [capsuleBounds, setCapsuleBounds] = useState<{
    top: number;
    bottom: number;
    left: number;
    width: number;
    direction: 'up' | 'down' | 'none';
  } | null>(null);

  const measureActive = () => {
    const track = trackRef.current;
    const btn = btnRefs.current[activeId];
    if (!track || !btn) return;

    const top = btn.offsetTop;
    const bottom = Math.max(0, track.scrollHeight - (btn.offsetTop + btn.offsetHeight));
    const left = btn.offsetLeft;
    const width = btn.offsetWidth;

    const prevTop = prevTopRef.current;
    const direction: 'up' | 'down' | 'none' =
      prevTop === null || Math.abs(top - prevTop) < 1
        ? 'none'
        : top > prevTop
        ? 'down'
        : 'up';
    prevTopRef.current = top;
    setCapsuleBounds({ top, bottom, left, width, direction });
  };

  useLayoutEffect(() => {
    if (prevActiveIdRef.current !== activeId) {
      prevActiveIdRef.current = activeId;
      setIsVacuumPull(true);
      const timer = window.setTimeout(() => setIsVacuumPull(false), 480);
      measureActive();
      return () => window.clearTimeout(timer);
    }
    measureActive();
  }, [activeId, items.length, pointerRelY, hoveredId]);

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
    if (prefersReduced || pointerRelY === null) return 0;
    const restingCenter = PADDING_PX + idx * (BASE_SIZE + GAP_PX) + BASE_SIZE / 2;
    const dist = Math.abs(pointerRelY - restingCenter);
    if (dist >= HILL_RADIUS) return 0;
    return 0.5 * (1 + Math.cos((Math.PI * dist) / HILL_RADIUS));
  };

  // Asymmetric spring physics when switching tabs: vertical vacuum suction inside the capsule
  const leadTransition = prefersReduced
    ? { duration: 0.08 }
    : { type: 'spring' as const, stiffness: 560, damping: 32, mass: 0.62 };
  const trailTransition = prefersReduced
    ? { duration: 0.08 }
    : { type: 'spring' as const, stiffness: 235, damping: 22, mass: 0.95 };
  const wakeTransition = prefersReduced
    ? { duration: 0.08 }
    : { type: 'spring' as const, stiffness: 175, damping: 20, mass: 1.1 };
  const hoverFollowTransition = prefersReduced
    ? { duration: 0.05 }
    : { duration: 0.14, ease: [0.22, 1, 0.36, 1] as const };

  const topSpring = !isVacuumPull
    ? hoverFollowTransition
    : capsuleBounds?.direction === 'up'
    ? leadTransition
    : trailTransition;
  const bottomSpring = !isVacuumPull
    ? hoverFollowTransition
    : capsuleBounds?.direction === 'down'
    ? leadTransition
    : trailTransition;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const relY = e.clientY - rect.top;
    setPointerRelY(relY);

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
    setPointerRelY(null);
    setHoveredId(null);
  };

  return (
    /* Fixed 76px width reserved rail so hovering tabs NEVER pushes or moves the page */
    <aside
      aria-label="Workspace Navigation"
      className="no-print hidden md:flex items-center sticky top-16 h-[calc(100vh-4rem)] w-[76px] shrink-0 z-40 pl-3 overflow-visible select-none"
    >
      <div
        ref={trackRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="relative flex flex-col items-start p-1.5 w-[58px] overflow-visible"
        style={{ gap: `${GAP_PX}px` }}
      >
        {/* Fixed-width vertical capsule rail backdrop (stays clean & stationary on the left) */}
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-[30px] border shadow-sm pointer-events-none transition-colors duration-300"
          style={{
            backgroundColor: theme.trackBg,
            borderColor: theme.borderStrong,
          }}
        />

        {/* Trailing vacuum wake droplet inside the capsule */}
        {capsuleBounds && !prefersReduced && isVacuumPull && (
          <motion.div
            aria-hidden="true"
            initial={false}
            animate={{
              top: capsuleBounds.top,
              bottom: capsuleBounds.bottom,
              left: capsuleBounds.left,
              width: capsuleBounds.width,
            }}
            transition={{
              top: capsuleBounds.direction === 'up' ? trailTransition : wakeTransition,
              bottom: capsuleBounds.direction === 'down' ? trailTransition : wakeTransition,
              left: hoverFollowTransition,
              width: hoverFollowTransition,
            }}
            className="absolute rounded-full pointer-events-none z-10"
            style={{
              background: `linear-gradient(135deg, ${theme.fluidFrom}, ${theme.fluidTo})`,
              opacity: 0.34,
              filter: 'blur(2.5px)',
            }}
          />
        )}

        {/* Primary vacuum-animated fluid capsule (expands seamlessly into the full active tab pill on hover) */}
        {capsuleBounds && (
          <motion.div
            aria-hidden="true"
            initial={false}
            animate={{
              top: capsuleBounds.top,
              bottom: capsuleBounds.bottom,
              left: capsuleBounds.left,
              width: capsuleBounds.width,
            }}
            transition={{
              top: topSpring,
              bottom: bottomSpring,
              left: hoverFollowTransition,
              width: hoverFollowTransition,
            }}
            className="absolute rounded-full pointer-events-none z-10"
          >
            <motion.div
              key={activeId}
              initial={prefersReduced ? false : { scaleX: 0.78, scaleY: 1.08 }}
              animate={{ scaleX: [0.78, 1.08, 0.97, 1], scaleY: [1.08, 0.94, 1.02, 1] }}
              transition={{
                duration: prefersReduced ? 0.05 : 0.42,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="w-full h-full rounded-full relative overflow-hidden"
              style={{
                background: `linear-gradient(135deg, ${theme.fluidFrom} 0%, ${theme.fluidTo} 100%)`,
                boxShadow: `0 6px 18px -2px ${theme.fluidGlow}, inset 0 1px 0 rgba(255,255,255,0.34)`,
              }}
            >
              <div
                className="absolute inset-x-2 top-1 h-1/2 rounded-full pointer-events-none"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 100%)',
                }}
              />
            </motion.div>
          </motion.div>
        )}

        {items.map((item, idx) => {
          const active = activeId === item.id;
          const isPeakHovered = hoveredId === item.id && pointerRelY !== null;
          const influence = computeInfluence(idx);
          const btnHeight = Math.round(BASE_SIZE + PEAK_HEIGHT_EXTRA * influence);
          const neighborWidth = Math.round(BASE_SIZE + NEIGHBOR_WIDTH_EXTRA * influence);
          const iconPx = Math.round(18 + 8 * influence);
          const IconComponent = TAB_ICONS[item.id] || BarChart3;
          const isHillLifted = !active && (isPeakHovered || influence > 0.14);

          return (
            <button
              key={item.id}
              ref={(el) => {
                btnRefs.current[item.id] = el;
              }}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={`relative z-20 rounded-full inline-flex items-center shrink-0 cursor-pointer focus:outline-none transition-[height,min-width,background-color,border-color,box-shadow,color] duration-150 ease-out ${
                active
                  ? 'text-white font-semibold'
                  : 'text-slate-600 hover:text-slate-900 font-semibold'
              }`}
              style={{
                height: `${btnHeight}px`,
                minWidth: isPeakHovered ? `${Math.max(neighborWidth, 58)}px` : `${neighborWidth}px`,
                backgroundColor: isHillLifted ? theme.surfaceBg : 'transparent',
                border: isHillLifted ? `1px solid ${theme.borderStrong}` : '1px solid transparent',
                boxShadow: isHillLifted
                  ? `0 8px 20px -4px ${theme.fluidGlow}`
                  : 'none',
              }}
            >
              {/* Centered icon slot anchored at left */}
              <span
                className="inline-flex items-center justify-center shrink-0 transition-[width,height] duration-150 ease-out"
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
              </span>

              {/* Whole tab name expands directly inside the tab pill itself when hovered */}
              <span
                className="overflow-hidden whitespace-nowrap text-xs font-bold tracking-tight transition-[max-width,opacity,padding] duration-200 ease-out"
                style={{
                  maxWidth: isPeakHovered ? '200px' : '0px',
                  opacity: isPeakHovered ? 1 : 0,
                  paddingRight: isPeakHovered ? '16px' : '0px',
                }}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
};
