import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AppThemePreset } from '../data/themes';
import type { AppTab } from './TopNav';
import type { DockNavItem } from './LeftDockNav';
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
  LayoutGrid,
  ListChecks,
  Megaphone,
  SlidersHorizontal,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

const TAB_ICONS: Record<
  AppTab,
  React.ComponentType<{ className?: string; style?: React.CSSProperties }>
> = {
  statistics: BarChart3,
  couples: Users,
  pmoc_hub: ClipboardCheck,
  certificates_released: FileBadge2,
  couple_qa: ListChecks,
  consolidated_reports: FileSpreadsheet,
  schedules: Calendar,
  counselors: UserCheck,
  certificates: Award,
  assistant_access: SlidersHorizontal,
  reminders: Megaphone,
  facts_almanac: BookOpen,
  monitoring: Activity,
  admin_setup: Building2,
};

const SHORT_LABELS: Partial<Record<AppTab, string>> = {
  statistics: 'Dashboard',
  couples: 'Pending',
  pmoc_hub: 'PMOC Hub',
  schedules: 'Schedules',
  certificates_released: 'Released',
  couple_qa: 'Q&A',
  consolidated_reports: 'Reports',
  counselors: 'Counselors',
  certificates: 'Cert Studio',
  assistant_access: 'Settings',
  reminders: 'Reminders',
  facts_almanac: 'Almanac',
  monitoring: 'Monitoring',
  admin_setup: 'Admin',
};

const PRIMARY_TAB_IDS: AppTab[] = ['statistics', 'couples', 'pmoc_hub', 'schedules'];

interface MobileBottomNavProps {
  items: DockNavItem[];
  activeId: AppTab;
  onSelect: (id: AppTab) => void;
  theme: AppThemePreset;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  items,
  activeId,
  onSelect,
  theme,
}) => {
  const prefersReduced = useReducedMotion();
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  const itemById = new Map(items.map((item) => [item.id, item]));
  const primaryItems: DockNavItem[] = PRIMARY_TAB_IDS.map((id) => itemById.get(id)).filter(
    (x): x is DockNavItem => Boolean(x)
  );
  const primaryIdSet = new Set(primaryItems.map((i) => i.id));
  const overflowItems = items.filter((item) => !primaryIdSet.has(item.id));

  const isOverflowActive = overflowItems.some((item) => item.id === activeId);
  const overflowBadgeTotal = overflowItems.reduce(
    (sum, item) => sum + (typeof item.badgeCount === 'number' ? item.badgeCount : 0),
    0
  );
  const overflowHasUrgent = overflowItems.some((item) => item.badgeUrgent);

  const venomGradient = `linear-gradient(135deg, ${theme.fluidFrom} 0%, ${theme.fluidTo} 72%, #090d16 100%)`;

  const handleTapTab = (id: AppTab) => {
    setMoreOpen(false);
    onSelect(id);
  };

  return (
    <>
      {/* Slide-Up "More" Navigation Sheet */}
      <AnimatePresence>
        {moreOpen && (
          <div className="no-print md:hidden fixed inset-0 z-50 flex flex-col justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: prefersReduced ? 0.08 : 0.18 }}
              onClick={() => setMoreOpen(false)}
              className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            />

            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="More workspace modules"
              initial={prefersReduced ? { opacity: 0 } : { y: '100%' }}
              animate={prefersReduced ? { opacity: 1 } : { y: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { y: '100%' }}
              transition={
                prefersReduced
                  ? { duration: 0.1 }
                  : { type: 'spring', stiffness: 420, damping: 36, mass: 0.85 }
              }
              className="relative z-10 rounded-t-3xl border-t shadow-2xl overflow-hidden pb-safe"
              style={{
                backgroundColor: theme.surfaceBg,
                borderTopColor: theme.borderStrong,
              }}
            >
              {/* Drag Handle */}
              <div className="flex justify-center pt-2.5 pb-1">
                <div className="w-10 h-1 rounded-full bg-slate-300" />
              </div>

              {/* Sheet Header */}
              <div className="px-5 py-2.5 flex items-center justify-between border-b border-slate-200/80">
                <div>
                  <h2 className="font-friendly-display text-sm font-bold text-slate-900">
                    More Modules
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Quick access to reports, certificates, Q&amp;A, and setup
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close more menu"
                  className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 2-Column Native Tile Grid */}
              <div className="p-4 grid grid-cols-2 gap-2.5 max-h-[62vh] overflow-y-auto">
                {overflowItems.map((item) => {
                  const active = activeId === item.id;
                  const Icon = TAB_ICONS[item.id] || LayoutGrid;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleTapTab(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`relative min-h-[64px] px-3.5 py-3 rounded-2xl border text-left flex items-center gap-3 transition active:scale-[0.98] cursor-pointer ${
                        active
                          ? 'text-white border-transparent'
                          : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                      }`}
                      style={
                        active
                          ? {
                              background: venomGradient,
                              boxShadow: `0 8px 18px -4px ${theme.fluidGlow}`,
                            }
                          : undefined
                      }
                    >
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          active ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <span className="block font-friendly-display text-xs font-bold leading-snug line-clamp-2">
                          {item.label}
                        </span>
                        {item.badgeNote && (
                          <span
                            className={`block text-[10px] font-semibold mt-0.5 truncate ${
                              active ? 'text-white/85' : 'text-rose-700'
                            }`}
                          >
                            {item.badgeNote}
                          </span>
                        )}
                      </div>
                      {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                        <span className="absolute top-2 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono-tabular flex items-center justify-center ring-2 ring-white">
                          {item.badgeCount > 99 ? '99+' : item.badgeCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Fixed Native Bottom Tab Bar (Mobile Only) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-40 border-t backdrop-blur-xl pb-safe"
        style={{
          backgroundColor: theme.isDark
            ? 'rgba(15, 23, 42, 0.92)'
            : 'rgba(255, 255, 255, 0.94)',
          borderTopColor: theme.borderStrong,
          boxShadow: '0 -6px 24px -8px rgba(15, 23, 42, 0.14)',
        }}
      >
        <div className="grid grid-cols-5 items-stretch px-1.5 pt-1.5 pb-1 gap-1 max-w-lg mx-auto">
          {primaryItems.map((item) => {
            const active = activeId === item.id && !moreOpen;
            const Icon = TAB_ICONS[item.id] || BarChart3;
            const shortLabel = SHORT_LABELS[item.id] || item.label;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTapTab(item.id)}
                aria-current={active ? 'page' : undefined}
                aria-label={item.badgeTitle ? `${item.label} (${item.badgeTitle})` : item.label}
                className={`relative min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-0.5 px-1 transition-colors active:scale-95 cursor-pointer ${
                  active ? 'text-white' : 'text-slate-600'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="iupod-mobile-active-pill"
                    transition={
                      prefersReduced
                        ? { duration: 0.08 }
                        : { type: 'spring', stiffness: 460, damping: 34 }
                    }
                    className="absolute inset-0.5 rounded-2xl z-0"
                    style={{
                      background: venomGradient,
                      boxShadow: `0 6px 14px -4px ${theme.fluidGlow}`,
                    }}
                  />
                )}

                <span className="relative z-10 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                  {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-red-600 text-white text-[9.5px] font-bold font-mono-tabular leading-none flex items-center justify-center ring-2 ring-white">
                      {item.badgeUrgent && !prefersReduced && (
                        <span className="absolute inset-0 rounded-full bg-red-500 animate-ping opacity-60 pointer-events-none" />
                      )}
                      <span className="relative z-10">
                        {item.badgeCount > 99 ? '99+' : item.badgeCount}
                      </span>
                    </span>
                  )}
                </span>

                <span className="relative z-10 font-friendly-display text-[10px] font-bold leading-none truncate max-w-full">
                  {shortLabel}
                </span>
              </button>
            );
          })}

          {overflowItems.length > 0 && (
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              aria-label="Open more modules"
              className={`relative min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-0.5 px-1 transition-colors active:scale-95 cursor-pointer ${
                moreOpen || isOverflowActive ? 'text-white' : 'text-slate-600'
              }`}
            >
              {(moreOpen || isOverflowActive) && (
                <motion.span
                  layoutId="iupod-mobile-active-pill"
                  transition={
                    prefersReduced
                      ? { duration: 0.08 }
                      : { type: 'spring', stiffness: 460, damping: 34 }
                  }
                  className="absolute inset-0.5 rounded-2xl z-0"
                  style={{
                    background: venomGradient,
                    boxShadow: `0 6px 14px -4px ${theme.fluidGlow}`,
                  }}
                />
              )}

              <span className="relative z-10 flex items-center justify-center">
                <LayoutGrid className="w-5 h-5" />
                {overflowBadgeTotal > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-red-600 text-white text-[9.5px] font-bold font-mono-tabular leading-none flex items-center justify-center ring-2 ring-white">
                    {overflowHasUrgent && !prefersReduced && (
                      <span className="absolute inset-0 rounded-full bg-red-500 animate-ping opacity-60 pointer-events-none" />
                    )}
                    <span className="relative z-10">
                      {overflowBadgeTotal > 99 ? '99+' : overflowBadgeTotal}
                    </span>
                  </span>
                )}
              </span>

              <span className="relative z-10 font-friendly-display text-[10px] font-bold leading-none truncate max-w-full">
                {isOverflowActive
                  ? SHORT_LABELS[activeId] || 'More'
                  : 'More'}
              </span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
};
