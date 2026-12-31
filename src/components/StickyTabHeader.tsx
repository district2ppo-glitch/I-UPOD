import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';

export interface StickyTabHeaderProps {
  /** Short title shown in the 1-row compact bar on mobile while scrolled down */
  mobileTitle: string;
  /** Optional compact badge/counter shown beside mobileTitle when scrolled */
  mobileBadge?: React.ReactNode;
  /** Optional compact icon/action buttons kept visible in the 1-row mobile bar */
  mobileQuickActions?: React.ReactNode;
  /** Toggle button label on mobile when collapsed (default: 'Controls') */
  expandLabel?: string;
  /** Show an active indicator dot on the mobile toggle button */
  hasActiveFilters?: boolean;
  /** Optional z-index class override (default: 'z-30') */
  zIndexClass?: string;
  /** Optional extra classes on the outer sticky container */
  className?: string;
  /** Main header & control content (always visible on md+, auto-collapsible on mobile while scrolled) */
  children: React.ReactNode;
}

/**
 * Reusable frozen (sticky) tab header bar:
 * - Freezes cleanly right below TopNav (`top-[56px] md:top-[64px]`) across desktop & mobile.
 * - On desktop (`md+`), stays fully visible with frosted glass elevation while scrolling.
 * - On mobile (`< md`), auto-shrinks into a sleek 1-row bar while scrolled down, with a
 *   tap-to-expand Controls button so it stays easy to reach without blocking the phone screen.
 */
export const StickyTabHeader: React.FC<StickyTabHeaderProps> = ({
  mobileTitle,
  mobileBadge,
  mobileQuickActions,
  expandLabel = 'Controls',
  hasActiveFilters = false,
  zIndexClass = 'z-30',
  className = '',
  children,
}) => {
  const barRef = useRef<HTMLDivElement | null>(null);
  const [isStuck, setIsStuck] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);

  useEffect(() => {
    let rafId: number | null = null;
    let lastToggleMs = 0;

    const evaluate = () => {
      rafId = null;
      const el = barRef.current;
      if (!el) return;
      const now = performance.now();
      const isDesktop = window.innerWidth >= 768;
      const stickyTopPx = isDesktop ? 64 : 56;
      const rect = el.getBoundingClientRect();
      const scrollY = window.scrollY;
      const scrollableHeadroom =
        document.documentElement.scrollHeight - window.innerHeight;

      setIsStuck((prev) => {
        // Hysteresis + short cooldown prevents a collapse-induced scroll clamp
        // on short pages from oscillating stuck <-> unstuck (vertical shaking).
        if (!prev) {
          if (now - lastToggleMs < 220) return prev;
          const minHeadroom = isDesktop ? 60 : 180;
          const enterScrollY = isDesktop ? 28 : 72;
          if (
            scrollY > enterScrollY &&
            scrollableHeadroom > minHeadroom &&
            rect.top <= stickyTopPx + 3
          ) {
            lastToggleMs = now;
            return true;
          }
          return prev;
        }

        if (scrollY < 16 || rect.top > stickyTopPx + 14) {
          if (now - lastToggleMs < 220 && scrollY > 4) return prev;
          lastToggleMs = now;
          setMobileExpanded(false);
          return false;
        }
        return prev;
      });
    };

    const onScrollOrResize = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(evaluate);
    };

    evaluate();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      ref={barRef}
      data-sticky-stuck={isStuck ? 'true' : 'false'}
      className={`no-print sticky top-[56px] md:top-[64px] ${zIndexClass} rounded-xl sm:rounded-2xl border transition-colors duration-150 ${
        isStuck
          ? 'bg-white/95 backdrop-blur-md border-slate-300/90 shadow-md'
          : 'bg-white border-slate-200 shadow-2xs'
      } ${className}`}
    >
      {/* Compact 1-Row Mobile Frozen Strip (ONLY visible on <md when scrolled down) */}
      {isStuck && (
        <div className="md:hidden px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-bold text-slate-900 truncate">{mobileTitle}</span>
            {mobileBadge && <span className="shrink-0">{mobileBadge}</span>}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {mobileQuickActions}
            <button
              type="button"
              onClick={() => setMobileExpanded((v) => !v)}
              aria-expanded={mobileExpanded}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                mobileExpanded
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-slate-50 border-slate-300 text-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{expandLabel}</span>
              {hasActiveFilters && <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />}
              {mobileExpanded ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Full Header / Controls Content */}
      <div
        className={`${isStuck && !mobileExpanded ? 'hidden md:block' : 'block'} ${
          isStuck ? 'border-t border-slate-200/80 md:border-t-0 max-h-[70vh] md:max-h-none overflow-y-auto md:overflow-visible' : ''
        }`}
      >
        {children}
      </div>
    </div>
  );
};
