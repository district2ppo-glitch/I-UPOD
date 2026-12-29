import React, { useEffect, useRef, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { APP_THEMES, AppThemePreset, ThemeCategory } from '../data/themes';
import { isSafeImageUrl } from '../utils/pmocUtils';
import { isCouplePart2Completed, isMandatoryCounselingCouple } from '../utils/certificateLayout';
import { Check, FlaskConical, Gamepad2, Globe2, LogOut, Palette, Radio, UserCircle2 } from 'lucide-react';
import { isStaffProfileRequiredRole } from '../utils/birthdayUtils';
import type { DockNavItem } from './LeftDockNav';
import { IupodOfficialLogo } from './IupodOfficialLogo';

export type AppTab =
  | 'statistics'
  | 'form_builder'
  | 'couples'
  | 'pmoc_hub'
  | 'certificates_released'
  | 'couple_qa'
  | 'consolidated_reports'
  | 'schedules'
  | 'counselors'
  | 'certificates'
  | 'assistant_access'
  | 'staff_assignments'
  | 'reminders'
  | 'facts_almanac'
  | 'monitoring'
  | 'admin_setup';

interface TopNavProps {
  currentTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  navItems: DockNavItem[];
  hideLogoForTransition?: boolean;
  onOpenProfileModal?: () => void;
  onOpenSeasonFling?: () => void;
}

const ROLE_SHORT_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  province_manager: 'Province Manager',
  district_supervisor: 'District Supervisor',
  municipal_encoder: 'Encoder',
  municipal_assistant: 'Assistant Encoder',
};

export function useVisibleNavItems(): DockNavItem[] {
  const {
    isSuperAdmin,
    isProvinceManager,
    isDistrictSupervisor,
    isEffectiveDistrictSupervisor,
    isMunicipalEncoder,
    isMunicipalAssistant,
    isViewOnly,
    canManageBannerNotices,
    schedulesNavAlertCount,
    missingUpcomingScheduleMunis,
    pendingScheduleApprovalCount,
    pendingScheduleTransferCount,
    couples,
    visibleMunicipalities,
    activeMunicipalityId,
    liveRequests,
  } = useIUPOD();

  const visibleMuniIdSet = new Set(visibleMunicipalities.map((m) => m.id));
  const scopedCouples =
    activeMunicipalityId === 'all'
      ? isSuperAdmin
        ? couples
        : couples.filter((c) => visibleMuniIdSet.has(c.municipalityId))
      : couples.filter((c) => c.municipalityId === activeMunicipalityId);

  const pendingCouplesCount = scopedCouples.filter((c) => !isCouplePart2Completed(c)).length;

  const pendingPmocHubCount = scopedCouples.filter((c) => {
    if (!isCouplePart2Completed(c)) return false;
    const pmoCert =
      c.orientationCertificate ||
      (c.certificate && c.certificate.certificateType !== 'counseling' ? c.certificate : undefined);
    const pmoPrinted = Boolean(pmoCert && !pmoCert.revokedAt && pmoCert.printedAt);
    if (!pmoPrinted) return true;
    if (isMandatoryCounselingCouple(c)) {
      const pmcCert =
        c.counselingCertificate ||
        (c.certificate?.certificateType === 'counseling' ? c.certificate : undefined);
      const pmcPrinted = Boolean(pmcCert && !pmcCert.revokedAt && pmcCert.printedAt);
      if (!pmcPrinted) return true;
    }
    return false;
  }).length;

  const pendingGoLiveRequestsCount = isSuperAdmin
    ? Object.keys(liveRequests || {}).length
    : 0;

  const scheduleAlertParts: string[] = [];
  if (missingUpcomingScheduleMunis.length > 0) {
    const names = missingUpcomingScheduleMunis
      .slice(0, 4)
      .map((m) => m.name)
      .join(', ');
    const more =
      missingUpcomingScheduleMunis.length > 4
        ? ` +${missingUpcomingScheduleMunis.length - 4} more`
        : '';
    scheduleAlertParts.push(
      `No pending schedule date — ${missingUpcomingScheduleMunis.length} ${
        missingUpcomingScheduleMunis.length === 1 ? 'municipality needs' : 'municipalities need'
      } an upcoming schedule (${names}${more})`
    );
  }
  if (pendingScheduleApprovalCount > 0) {
    scheduleAlertParts.push(
      `${pendingScheduleApprovalCount} pending schedule ${
        pendingScheduleApprovalCount === 1 ? 'proposal' : 'proposals'
      }`
    );
  }
  if (pendingScheduleTransferCount > 0) {
    scheduleAlertParts.push(
      `${pendingScheduleTransferCount} pending schedule ${
        pendingScheduleTransferCount === 1 ? 'transfer' : 'transfers'
      }`
    );
  }
  const missingSchedTitle =
    scheduleAlertParts.length > 0 ? scheduleAlertParts.join(' · ') : undefined;

  const items: Array<{
    id: AppTab;
    label: string;
    visible: boolean;
    badgeCount?: number;
    badgeTitle?: string;
    badgeNote?: string;
    badgeUrgent?: boolean;
  }> = [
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
      label: 'Couple Pending',
      visible: true,
      badgeCount: pendingCouplesCount > 0 ? pendingCouplesCount : undefined,
      badgeTitle:
        pendingCouplesCount > 0
          ? `${pendingCouplesCount} pending ${
              pendingCouplesCount === 1 ? 'couple awaiting' : 'couples awaiting'
            } Part 1 / Part 2 completion`
          : undefined,
    },
    {
      id: 'pmoc_hub',
      label: 'PMOC Hub',
      visible: true,
      badgeCount: pendingPmocHubCount > 0 ? pendingPmocHubCount : undefined,
      badgeTitle:
        pendingPmocHubCount > 0
          ? `${pendingPmocHubCount} ${
              pendingPmocHubCount === 1 ? 'couple awaiting' : 'couples awaiting'
            } scheduling, attendance, or certificate printing`
          : undefined,
    },
    {
      id: 'certificates_released',
      label: 'Certificates Released',
      visible: true,
    },
    {
      id: 'couple_qa',
      label: 'Couple Q&A',
      visible: true,
    },
    {
      id: 'consolidated_reports',
      label: 'Reports',
      visible: true,
    },
    {
      id: 'schedules',
      label: 'Schedules',
      visible: true,
      badgeCount: schedulesNavAlertCount > 0 ? schedulesNavAlertCount : undefined,
      badgeTitle: missingSchedTitle,
      badgeNote:
        missingUpcomingScheduleMunis.length > 0 ? 'No pending schedule date' : undefined,
      badgeUrgent: schedulesNavAlertCount > 0,
    },
    {
      id: 'counselors',
      label: 'Counselors',
      visible: !isMunicipalAssistant,
    },
    {
      id: 'certificates',
      label: 'Certificates',
      visible: !isViewOnly && !isMunicipalAssistant,
    },
    {
      id: 'assistant_access',
      label: 'Assistant Encoders',
      visible: isMunicipalEncoder,
    },
    {
      id: 'staff_assignments',
      label: 'Staff Assignments',
      visible: isSuperAdmin || isProvinceManager || isEffectiveDistrictSupervisor,
    },
    {
      id: 'reminders',
      label: 'Reminders',
      visible: canManageBannerNotices,
    },
    {
      id: 'facts_almanac',
      label: 'Facts & Almanac',
      visible: isSuperAdmin,
    },
    {
      id: 'monitoring',
      label: 'Monitoring',
      visible: isSuperAdmin,
    },
    {
      id: 'admin_setup',
      label: 'Municipalities & Staff',
      visible: isSuperAdmin,
      badgeCount: pendingGoLiveRequestsCount > 0 ? pendingGoLiveRequestsCount : undefined,
      badgeTitle:
        pendingGoLiveRequestsCount > 0
          ? `${pendingGoLiveRequestsCount} pending Go-Live ${
              pendingGoLiveRequestsCount === 1 ? 'request' : 'requests'
            }`
          : undefined,
      badgeUrgent: pendingGoLiveRequestsCount > 0,
    },
  ];

  return items
    .filter((item) => item.visible)
    .map(({ id, label, badgeCount, badgeTitle, badgeNote, badgeUrgent }) => ({
      id,
      label,
      badgeCount,
      badgeTitle,
      badgeNote,
      badgeUrgent,
    }));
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
  const venomGradient = `linear-gradient(135deg, ${theme.fluidFrom} 0%, ${theme.fluidTo} 72%, #090d16 100%)`;

  return (
    <div
      className="flex flex-wrap items-center gap-1 p-1.5 rounded-2xl border w-full"
      style={{
        backgroundColor: theme.trackBg,
        borderColor: theme.borderStrong,
      }}
    >
      {items.map((item) => {
        const active = activeId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            aria-current={active ? 'page' : undefined}
            title={item.badgeTitle || item.label}
            className={`font-friendly-display rounded-full px-3 py-1 text-xs whitespace-nowrap transition-colors duration-200 cursor-pointer inline-flex items-center gap-1.5 ${
              active
                ? 'text-white font-semibold'
                : 'text-slate-600 hover:text-slate-900 font-medium'
            }`}
            style={
              active
                ? {
                    background: venomGradient,
                    boxShadow: `0 4px 12px -2px ${theme.fluidGlow}`,
                  }
                : undefined
            }
          >
            <span>{item.label}</span>
            {item.badgeNote ? (
              <span className="relative px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold leading-none inline-flex items-center gap-1">
                {item.badgeUrgent && (
                  <span className="absolute inset-0 rounded-full bg-red-500 animate-ping opacity-45 pointer-events-none" />
                )}
                <span className="relative z-10">{item.badgeNote}</span>
                {typeof item.badgeCount === 'number' && item.badgeCount > 1 && (
                  <span className="relative z-10 px-1 rounded bg-white/20 font-mono-tabular">
                    {item.badgeCount > 99 ? '99+' : item.badgeCount}
                  </span>
                )}
              </span>
            ) : (
              typeof item.badgeCount === 'number' &&
              item.badgeCount > 0 && (
                <span className="relative min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono-tabular leading-none inline-flex items-center justify-center">
                  {item.badgeUrgent && (
                    <span className="absolute inset-0 rounded-full bg-red-500 animate-ping opacity-60 pointer-events-none" />
                  )}
                  <span className="relative z-10">
                    {item.badgeCount > 99 ? '99+' : item.badgeCount}
                  </span>
                </span>
              )
            )}
          </button>
        );
      })}
    </div>
  );
};

export const TopNav: React.FC<TopNavProps> = ({
  currentTab,
  onSelectTab,
  navItems,
  hideLogoForTransition = false,
  onOpenProfileModal,
  onOpenSeasonFling,
}) => {
  const {
    currentUser,
    isSuperAdmin,
    isProvinceManager,
    isDistrictSupervisor,
    isTempDistrictSupervisor,
    isEffectiveDistrictSupervisor,
    tempSupervisedDistricts,
    assignedDistrict,
    visibleMunicipalities,
    activeMunicipalityId,
    setActiveMunicipalityId,
    activeMunicipality,
    superAdminIconUrl,
    activeTheme,
    userThemeId,
    setUserThemeId,
    isMunicipalityInSandbox,
    liveRequests,
    setWorkspaceMode,
    isCurrentScopeLockedToSandbox,
    isEffectiveSandboxMode,
    isOwnProfileComplete,
    missingOwnProfileFields,
    openScreensaverPreview,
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

  const baseRoleLabel = currentUser
    ? ROLE_SHORT_LABELS[currentUser.role] || currentUser.role
    : 'User';
  const roleLabel = isTempDistrictSupervisor
    ? `${baseRoleLabel} · Temp. Sup (${tempSupervisedDistricts
        .map((d) => d.replace(' Congressional District', ''))
        .join(', ')})`
    : baseRoleLabel;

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
        {/* Official Brand Logo */}
        <button
          type="button"
          data-iupod-header-logo="dashboard"
          onClick={() => onSelectTab(navItems[0]?.id || 'couples')}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus:outline-none hover:opacity-90 transition-opacity"
          style={hideLogoForTransition ? { opacity: 0 } : undefined}
          aria-label="i-UPOD — Iloilo Unified PMOC Online Database"
        >
          {isSafeImageUrl(superAdminIconUrl) && (
            <img
              src={superAdminIconUrl}
              alt="I-UPOD"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
            />
          )}
          <IupodOfficialLogo
            variant="full"
            darkSurface={activeTheme.isDark}
            className="h-9 sm:h-10 w-auto"
          />
        </button>

        {/* Right Controls: Sandbox Switcher, Scope Filter, Personal Theme Switcher, User & Sign Out */}
        <div className="flex items-center gap-2 shrink-0">
          {isCurrentScopeLockedToSandbox ? (
            <span
              title={
                activeMunicipality && liveRequests[activeMunicipality.id]
                  ? 'Go-Live request submitted — awaiting Super Admin approval.'
                  : 'This municipality is currently in Sandbox / Training Mode until Super Admin approves Live.'
              }
              className="px-2.5 py-1.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FlaskConical className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span className="hidden sm:inline">
                {activeMunicipality && liveRequests[activeMunicipality.id]
                  ? 'SANDBOX · GO-LIVE PENDING'
                  : 'SANDBOX MODE'}
              </span>
              <span className="sm:hidden">SBX</span>
            </span>
          ) : (
            <div
              role="group"
              aria-label="Workspace environment mode"
              className="inline-flex items-center p-0.5 rounded-lg border border-slate-300 bg-slate-100 shrink-0"
            >
              <button
                type="button"
                onClick={() => setWorkspaceMode('live')}
                title="View and work with official Live records"
                className={`px-2 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
                  !isEffectiveSandboxMode
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Radio className="w-3 h-3 shrink-0" />
                <span>LIVE</span>
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceMode('sandbox')}
                title="Practice safely in Sandbox Mode without affecting Live couples or schedules"
                className={`px-2 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
                  isEffectiveSandboxMode
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FlaskConical className="w-3 h-3 shrink-0" />
                <span className="hidden sm:inline">SANDBOX</span>
                <span className="sm:hidden">SBX</span>
              </button>
            </div>
          )}

          {(isSuperAdmin ||
            isProvinceManager ||
            isEffectiveDistrictSupervisor ||
            visibleMunicipalities.length > 1) &&
          visibleMunicipalities.length > 0 ? (
            <select
              value={activeMunicipalityId}
              onChange={(e) => setActiveMunicipalityId(e.target.value)}
              className="text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800 max-w-[190px] truncate"
              aria-label="Switch Active Municipality"
            >
              {(isSuperAdmin || isProvinceManager || isEffectiveDistrictSupervisor) && (
                <option value="all">
                  {isEffectiveDistrictSupervisor && assignedDistrict
                    ? `All in ${assignedDistrict}`
                    : 'All Assigned LGUs'}
                </option>
              )}
              {visibleMunicipalities.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {isMunicipalityInSandbox(m.id) ? ' [Sandbox]' : ' [Live]'}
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

          {currentUser && onOpenSeasonFling && (
            <button
              type="button"
              onClick={onOpenSeasonFling}
              title="Play Season Fling — Daily 3D Slingshot Mini-Game & LGU Leaderboard"
              aria-label="Open Season Fling daily mini-game"
              className="px-2.5 py-1.5 text-xs font-semibold text-indigo-800 bg-indigo-50/90 border border-indigo-200 hover:bg-indigo-100 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <Gamepad2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="hidden lg:inline">Season Fling 3D</span>
            </button>
          )}

          {isSuperAdmin && (
            <button
              type="button"
              onClick={openScreensaverPreview}
              title="Preview Malthusian Population Idle Screensaver (Super Admin only)"
              aria-label="Preview Malthusian Idle Screensaver"
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <Globe2 className="w-3.5 h-3.5 text-teal-700 shrink-0" />
              <span className="hidden xl:inline">Screensaver</span>
            </button>
          )}

          {currentUser && onOpenProfileModal && isStaffProfileRequiredRole(currentUser.role) && (
            <button
              type="button"
              onClick={onOpenProfileModal}
              title={
                isOwnProfileComplete
                  ? 'View or update your official staff profile & birthday'
                  : `Profile incomplete (${missingOwnProfileFields.length} required fields missing — required after Sandbox)`
              }
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                isOwnProfileComplete
                  ? 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                  : 'text-amber-950 bg-amber-50 border-amber-400 hover:bg-amber-100'
              }`}
            >
              <UserCircle2
                className={`w-3.5 h-3.5 shrink-0 ${
                  isOwnProfileComplete ? 'text-slate-600' : 'text-amber-700'
                }`}
              />
              <span className="hidden lg:inline">
                {isOwnProfileComplete ? 'My Profile' : 'Complete Profile'}
              </span>
              {!isOwnProfileComplete && (
                <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0" />
              )}
            </button>
          )}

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

      {/* Mobile Tab Bar (wraps cleanly so Encoder tabs never clip) */}
      <div className="md:hidden border-t border-slate-200 px-3 py-2">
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
