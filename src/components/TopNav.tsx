import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useIUPOD } from '../context/IUPODContext';
import { APP_THEMES, AppThemePreset, ThemeCategory } from '../data/themes';
import { isSafeImageUrl } from '../utils/pmocUtils';
import { Check, LogOut, Palette } from 'lucide-react';
import type { DockNavItem } from './LeftDockNav';

export type AppTab =
  | 'statistics'
  | 'form_builder'
  | 'couples'
  | 'schedules'
  | 'counselors'
  | 'certificates'
  | 'assistant_access'
  | 'facts_almanac'
  | 'admin_setup';

interface TopNavProps {
  currentTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  navItems: DockNavItem[];
}

const ROLE_SHORT_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  province_manager: 'Province View-Only',
  district_supervisor: 'District View-Only',
  municipal_encoder: 'Encoder',
  municipal_assistant: 'Assistant Encoder',
};

export function useVisibleNavItems(): DockNavItem[] {
  const {
    isSuperAdmin,
    isProvinceManager,
    isDistrictSupervisor,
    isMunicipalEncoder,
    isMunicipalAssistant,
    isViewOnly,
  } = useIUPOD();

  const items: Array<{ id: AppTab; label: string; visible: boolean }> = [
    {
      id: 'statistics',
      label: isDistrictSupervisor
        ? 'District Dashboard'
        : isProvinceManager
        ? 'Province Dashboard'
        : 'Dashboard',
      visible: true,
    },
    {
      id: 'form_builder',
      label: 'Form Builder',
      visible: isSuperAdmin,
    },
    {
      id: 'couples',
      label: isViewOnly
        ? 'Couples (View-Only)'
        : isMunicipalAssistant
        ? 'Couples & Check-In'
        : 'Couples & Resolver',
      visible: true,
    },
    {
      id: 'schedules',
      label: 'Schedules',
      visible: true,
    },
    {
      id: 'counselors',
      label: 'Counselors',
      visible: true,
    },
    {
      id: 'certificates',
      label: 'Certificates',
      visible: !isViewOnly,
    },
    {
      id: 'assistant_access',
      label: 'Assistant Encoders',
      visible: isMunicipalEncoder,
    },
    {
      id: 'facts_almanac',
      label: 'Facts & Almanac',
      visible: isSuperAdmin,
    },
    {
      id: 'admin_setup',
      label: 'Municipalities & Staff',
      visible: isSuperAdmin,
    },
  ];

  return items
    .filter((item) => item.visible)
    .map(({ id, label }) => ({ id, label }));
}

interface MobileFluidTabBarProps {
  items: DockNavItem[];
  activeId: AppTab;
  onSelect: (id: AppTab) => void;
  theme: AppThemePreset;
}

const MobileFluidTabBar: React.FC<MobileFluidTabBarProps> = ({
  items,
  activeId,
  onSelect,
  theme,
}) => {
  const prefersReduced = useReducedMotion();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Partial<Record<AppTab, HTMLButtonElement | null>>>({});
  const prevLeftRef = useRef<number | null>(null);

  const [capsuleBounds, setCapsuleBounds] = useState<{
    left: number;
    right: number;
    direction: 'left' | 'right' | 'none';
  } | null>(null);

  const measureActive = () => {
    const track = trackRef.current;
    const btn = btnRefs.current[activeId];
    if (!track || !btn) return;
    const left = btn.offsetLeft;
    const right = Math.max(0, track.scrollWidth - (btn.offsetLeft + btn.offsetWidth));
    const prevLeft = prevLeftRef.current;
    const direction: 'left' | 'right' | 'none' =
      prevLeft === null || Math.abs(left - prevLeft) < 1
        ? 'none'
        : left > prevLeft
        ? 'right'
        : 'left';
    prevLeftRef.current = left;
    setCapsuleBounds({ left, right, direction });
  };

  useLayoutEffect(() => {
    measureActive();
    const btn = btnRefs.current[activeId];
    btn?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  }, [activeId, items.length]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureActive());
    ro.observe(track);
    return () => ro.disconnect();
  }, [activeId, items.length]);

  const leadTransition = prefersReduced
    ? { duration: 0.08 }
    : { type: 'spring' as const, stiffness: 560, damping: 32, mass: 0.62 };
  const trailTransition = prefersReduced
    ? { duration: 0.08 }
    : { type: 'spring' as const, stiffness: 235, damping: 22, mass: 0.95 };

  const leftSpring =
    capsuleBounds?.direction === 'left' ? leadTransition : trailTransition;
  const rightSpring =
    capsuleBounds?.direction === 'right' ? leadTransition : trailTransition;

  return (
    <div
      ref={trackRef}
      className="relative inline-flex items-center p-1 rounded-full border overflow-x-auto max-w-full"
      style={{
        backgroundColor: theme.trackBg,
        borderColor: theme.borderStrong,
      }}
    >
      {capsuleBounds && (
        <motion.div
          aria-hidden="true"
          initial={false}
          animate={{
            left: capsuleBounds.left,
            right: capsuleBounds.right,
          }}
          transition={{
            left: leftSpring,
            right: rightSpring,
          }}
          className="absolute top-1 bottom-1 rounded-full pointer-events-none"
          style={{
            background: `linear-gradient(135deg, ${theme.fluidFrom} 0%, ${theme.fluidTo} 100%)`,
            boxShadow: `0 4px 12px -2px ${theme.fluidGlow}`,
          }}
        />
      )}

      {items.map((item) => {
        const active = activeId === item.id;
        return (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[item.id] = el;
            }}
            type="button"
            onClick={() => onSelect(item.id)}
            className={`relative z-10 rounded-full px-3 py-1 text-xs whitespace-nowrap shrink-0 transition-colors duration-200 cursor-pointer ${
              active
                ? 'text-white font-semibold'
                : 'text-slate-600 hover:text-slate-900 font-medium'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
};

export const TopNav: React.FC<TopNavProps> = ({ currentTab, onSelectTab, navItems }) => {
  const {
    currentUser,
    isSuperAdmin,
    isProvinceManager,
    isDistrictSupervisor,
    assignedDistrict,
    visibleMunicipalities,
    activeMunicipalityId,
    setActiveMunicipalityId,
    activeMunicipality,
    superAdminIconUrl,
    activeTheme,
    userThemeId,
    setUserThemeId,
    logout,
  } = useIUPOD();

  const [themeOpen, setThemeOpen] = useState(false);
  const [themeCat, setThemeCat] = useState<'all' | ThemeCategory>('all');
  const themeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!themeOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [themeOpen]);

  const roleLabel = currentUser
    ? ROLE_SHORT_LABELS[currentUser.role] || currentUser.role
    : 'User';

  return (
    <header
      className="no-print border-b sticky top-0 z-40 transition-colors duration-300"
      style={{
        backgroundColor: activeTheme.headerBg,
        borderBottomColor: activeTheme.borderStrong,
      }}
    >
      {/* Top fluid gradient bar */}
      <div
        className="h-[3px] w-full transition-all duration-300"
        style={{
          background: `linear-gradient(90deg, ${activeTheme.fluidFrom}, ${activeTheme.fluidTo})`,
        }}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab(navItems[0]?.id || 'couples')}
          className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isSafeImageUrl(superAdminIconUrl) && (
            <img
              src={superAdminIconUrl}
              alt="I-UPOD"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-contain border border-slate-200 bg-white p-0.5"
            />
          )}
          <div className="text-left leading-tight">
            <span className="block text-base font-extrabold tracking-tight">i-UPOD</span>
            <span className="hidden sm:block text-[11px] font-medium text-slate-500">
              Iloilo Unified PMOC Online Database
            </span>
          </div>
        </button>

        {/* Right Controls: Scope Filter, Personal Theme Switcher (All Roles), User & Sign Out */}
        <div className="flex items-center gap-2.5 shrink-0">
          {(isSuperAdmin || isProvinceManager || isDistrictSupervisor) &&
          visibleMunicipalities.length > 0 ? (
            <select
              value={activeMunicipalityId}
              onChange={(e) => setActiveMunicipalityId(e.target.value)}
              className="text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800 max-w-[170px] truncate"
              aria-label="Filter by Municipality"
            >
              <option value="all">
                {isDistrictSupervisor && assignedDistrict
                  ? `All in ${assignedDistrict}`
                  : 'All Municipalities'}
              </option>
              {visibleMunicipalities.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          ) : activeMunicipality ? (
            <span className="text-xs font-semibold text-slate-700 hidden lg:inline truncate max-w-[160px]">
              Municipality of {activeMunicipality.name}
            </span>
          ) : null}

          {/* Personal Workspace Theme Picker for Every User (Encoder, Assistant, Supervisor, Manager, Super Admin) */}
          <div ref={themeMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setThemeOpen((o) => !o)}
              aria-expanded={themeOpen}
              aria-label="Choose personal workspace theme"
              title="Customize your personal workspace theme"
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span
                className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
                style={{
                  background: `linear-gradient(135deg, ${activeTheme.fluidFrom}, ${activeTheme.fluidTo})`,
                }}
              />
              <Palette className="w-3.5 h-3.5 text-slate-500 hidden sm:inline" />
              <span className="hidden sm:inline">{activeTheme.name}</span>
            </button>

            {themeOpen && (
              <div className="absolute right-0 mt-2 w-[350px] sm:w-[410px] bg-white border border-slate-300 rounded-2xl shadow-xl p-3.5 z-50 space-y-2.5">
                <div className="pb-2 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Personal Theme ({APP_THEMES.length} Palettes)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Applies only to <strong>{currentUser?.name}</strong> ({roleLabel})
                    </p>
                  </div>
                </div>

                {/* Category filter tabs */}
                <div className="flex flex-wrap gap-1 text-[11px]">
                  {(
                    [
                      { id: 'all' as const, label: 'All (30)' },
                      { id: 'contrast' as const, label: 'Contrast' },
                      { id: 'full' as const, label: 'Full Palette' },
                      { id: 'clean' as const, label: 'Clean Classic' },
                      { id: 'dark' as const, label: 'Dark' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setThemeCat(c.id)}
                      className={`px-2 py-1 rounded-lg border font-semibold cursor-pointer transition ${
                        themeCat === c.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1.5 max-h-[320px] overflow-y-auto pr-0.5">
                  {APP_THEMES.filter((t) => themeCat === 'all' || t.category === themeCat).map((t) => {
                    const selected = userThemeId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setUserThemeId(t.id);
                          setThemeOpen(false);
                        }}
                        className={`w-full px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-1.5 transition cursor-pointer border ${
                          selected
                            ? 'font-bold ring-1'
                            : 'text-slate-700 border-transparent hover:bg-slate-50 font-medium'
                        }`}
                        style={
                          selected
                            ? {
                                backgroundColor: t.pageBg,
                                color: t.textPrimary,
                                borderColor: t.fluidFrom,
                              }
                            : undefined
                        }
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center -space-x-1 shrink-0">
                            <span
                              className="w-4 h-4 rounded-full border border-black/15 z-20"
                              style={{
                                background: `linear-gradient(135deg, ${t.fluidFrom}, ${t.fluidTo})`,
                              }}
                            />
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-black/15 z-10"
                              style={{ backgroundColor: t.surfaceBg }}
                            />
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-black/15"
                              style={{ backgroundColor: t.pageBg }}
                            />
                          </span>
                          <span className="truncate">{t.name}</span>
                        </span>
                        {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col items-end leading-tight max-w-[100px] sm:max-w-[150px]">
            <span
              id="iupod-header-user-name"
              className="text-xs font-semibold text-slate-700 truncate max-w-full transition-opacity duration-200"
            >
              {currentUser?.name}
            </span>
            {currentUser && (
              <span className="text-[10px] text-slate-500 truncate max-w-full hidden sm:block">
                {roleLabel}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={logout}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>

      {/* Mobile Fluid Tab Bar */}
      <div className="md:hidden border-t border-slate-200 px-3 py-2 flex items-center overflow-x-auto">
        <MobileFluidTabBar
          items={navItems}
          activeId={currentTab}
          onSelect={onSelectTab}
          theme={activeTheme}
        />
      </div>
    </header>
  );
};
