import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useIUPOD } from '../context/IUPODContext';
import { APP_THEMES, AppThemePreset, ThemeCategory } from '../data/themes';
import { isSafeImageUrl } from '../utils/pmocUtils';
import { isCouplePart2Completed, isMandatoryCounselingCouple } from '../utils/certificateLayout';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  Globe2,
  Image as ImageIcon,
  LogOut,
  Palette,
  Plane,
  Radio,
  Sparkles,
  Trash2,
  Upload,
  UserCircle2,
} from 'lucide-react';
import { isStaffProfileRequiredRole } from '../utils/birthdayUtils';
import {
  ILOILO_WALLPAPER_PRESETS,
  MIN_WALLPAPER_HEIGHT,
  MIN_WALLPAPER_WIDTH,
  processCustomWallpaperFile,
  useUserAppearance,
} from '../data/wallpapers';
import type { DockNavItem } from './LeftDockNav';
import { IupodOfficialLogo } from './IupodOfficialLogo';

export type AppTab =
  | 'statistics'
  | 'couples'
  | 'pmoc_hub'
  | 'certificates_released'
  | 'couple_qa'
  | 'consolidated_reports'
  | 'schedules'
  | 'counselors'
  | 'certificates'
  | 'assistant_access'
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
  onOpenPaperGlider?: () => void;
}

function hexToRgbaSafe(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return `rgba(255, 255, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function buildPortalThemeVars(theme: AppThemePreset): React.CSSProperties {
  const isDark = Boolean(theme.isDark);
  return {
    '--theme-page-bg': theme.pageBg,
    '--theme-surface': theme.surfaceBg,
    '--theme-surface-alt': theme.surfaceAltBg,
    '--theme-surface-hover': theme.surfaceHoverBg,
    '--theme-border': theme.borderColor,
    '--theme-border-strong': theme.borderStrong,
    '--theme-text-primary': theme.textPrimary,
    '--theme-text-secondary': theme.textSecondary,
    '--theme-text-muted': theme.textMuted,
    '--theme-accent': theme.accent,
    '--theme-accent-hover': theme.accentHover,
    '--theme-accent-soft': theme.accentSoft,
    '--theme-accent-border': theme.accentBorder,
    '--theme-accent-text': theme.accentText,
    '--glass-surface': hexToRgbaSafe(theme.surfaceBg, isDark ? 0.84 : 0.86),
    '--glass-surface-strong': hexToRgbaSafe(theme.surfaceBg, isDark ? 0.90 : 0.92),
    '--glass-nested-surface': hexToRgbaSafe(theme.surfaceBg, isDark ? 0.72 : 0.78),
    '--glass-surface-alt': hexToRgbaSafe(theme.surfaceAltBg, isDark ? 0.68 : 0.72),
    '--glass-border': isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.7)',
    '--glass-border-strong': isDark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(255, 255, 255, 0.84)',
    '--glass-modal-shadow': isDark
      ? '0 24px 60px -14px rgba(2, 6, 23, 0.78), inset 0 1px 0 rgba(255, 255, 255, 0.15)'
      : '0 24px 56px -14px rgba(15, 23, 42, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.88)',
  } as React.CSSProperties;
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
    pendingCrossLguReferralCount,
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
      label: 'PMOC Archive',
      visible: true,
      badgeCount: pendingCrossLguReferralCount > 0 ? pendingCrossLguReferralCount : undefined,
      badgeTitle:
        pendingCrossLguReferralCount > 0
          ? `${pendingCrossLguReferralCount} Cross-LGU ${
              pendingCrossLguReferralCount === 1 ? 'resident awaiting' : 'residents awaiting'
            } residency verification`
          : undefined,
      badgeUrgent: pendingCrossLguReferralCount > 0,
    },
    {
      id: 'couple_qa',
      label: 'Couple Q&A',
      visible: true,
    },
    {
      id: 'consolidated_reports',
      label: isSuperAdmin ? 'Reports & Forms' : 'Reports',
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
      label: 'Municipal Settings',
      visible: isMunicipalEncoder,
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
      label: isSuperAdmin ? 'Municipalities & Staff' : 'Staff Assignments',
      visible: isSuperAdmin || isProvinceManager || isEffectiveDistrictSupervisor,
      badgeCount:
        isSuperAdmin && pendingGoLiveRequestsCount > 0
          ? pendingGoLiveRequestsCount
          : undefined,
      badgeTitle:
        isSuperAdmin && pendingGoLiveRequestsCount > 0
          ? `${pendingGoLiveRequestsCount} pending Go-Live ${
              pendingGoLiveRequestsCount === 1 ? 'request' : 'requests'
            }`
          : undefined,
      badgeUrgent: isSuperAdmin && pendingGoLiveRequestsCount > 0,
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

export const TopNav: React.FC<TopNavProps> = ({
  currentTab: _currentTab,
  onSelectTab,
  navItems,
  hideLogoForTransition = false,
  onOpenProfileModal,
  onOpenPaperGlider,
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

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [themePanelExpanded, setThemePanelExpanded] = useState(false);
  const [wallpaperPanelExpanded, setWallpaperPanelExpanded] = useState(false);
  const [wallpaperBusy, setWallpaperBusy] = useState(false);
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const { glassEnabled, setGlassEnabled, wallpaper, setWallpaper } = useUserAppearance(
    currentUser?.id
  );

  const activeWallpaperLabel =
    wallpaper.mode === 'custom'
      ? wallpaper.customName || 'Custom Photo'
      : wallpaper.mode === 'preset'
      ? ILOILO_WALLPAPER_PRESETS.find((p) => p.id === wallpaper.presetId)?.name || 'Iloilo Scenic'
      : 'Theme Mesh';

  const handleUploadCustomWallpaper = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setWallpaperError(null);
    setWallpaperBusy(true);
    const processed = await processCustomWallpaperFile(file);
    setWallpaperBusy(false);
    if (!processed.success || !processed.dataUrl) {
      setWallpaperError(processed.error || 'Could not apply wallpaper.');
      return;
    }
    const saved = setWallpaper({
      mode: 'custom',
      customDataUrl: processed.dataUrl,
      customName: file.name.replace(/\.[^.]+$/, '').slice(0, 28) || 'Custom Photo',
      customWidth: processed.width,
      customHeight: processed.height,
    });
    if (!saved.success) {
      setWallpaperError(saved.error || 'Could not save custom background.');
      return;
    }
    if (!glassEnabled) setGlassEnabled(true);
  };
  const [themeCat, setThemeCat] = useState<'all' | ThemeCategory>('all');
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const portalMenuRef = useRef<HTMLDivElement | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<{
    top: number;
    right: number;
    maxHeight: number;
  }>({ top: 64, right: 16, maxHeight: 540 });

  const portalThemeVars = useMemo(() => buildPortalThemeVars(activeTheme), [activeTheme]);

  // Measure the top-right User Account button exact screen coordinates so the portaled menu
  // ALWAYS opens cleanly right below the button on both Desktop and Mobile, clamped inside viewport.
  useLayoutEffect(() => {
    if (!userMenuOpen) return;
    const updateAnchor = () => {
      const triggerEl = userMenuRef.current;
      if (!triggerEl) return;
      const rect = triggerEl.getBoundingClientRect();
      const top = Math.max(8, Math.round(rect.bottom + 8));
      const right = Math.max(12, Math.round(window.innerWidth - rect.right));
      const maxHeight = Math.max(240, Math.round(window.innerHeight - top - 16));
      setMenuAnchor({ top, right, maxHeight });
    };
    updateAnchor();
    window.addEventListener('resize', updateAnchor);
    window.addEventListener('scroll', updateAnchor, true);
    return () => {
      window.removeEventListener('resize', updateAnchor);
      window.removeEventListener('scroll', updateAnchor, true);
    };
  }, [userMenuOpen, themePanelExpanded, wallpaperPanelExpanded]);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const insideTrigger = userMenuRef.current?.contains(target) ?? false;
      const insidePortal = portalMenuRef.current?.contains(target) ?? false;
      if (!insideTrigger && !insidePortal) {
        setUserMenuOpen(false);
        setThemePanelExpanded(false);
        setWallpaperPanelExpanded(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUserMenuOpen(false);
        setThemePanelExpanded(false);
        setWallpaperPanelExpanded(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [userMenuOpen]);

  const userInitials = (currentUser?.name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || 'U';
  const hasSafeAvatar = Boolean(currentUser?.avatarUrl && isSafeImageUrl(currentUser.avatarUrl));

  const baseRoleLabel = currentUser
    ? ROLE_SHORT_LABELS[currentUser.role] || currentUser.role
    : 'User';
  const roleLabel = currentUser?.isActingSession
    ? currentUser.actingRoleLabel ||
      (isTempDistrictSupervisor
        ? `Acting District Supervisor (${tempSupervisedDistricts
            .map((d) => d.replace(' Congressional District', ''))
            .join(', ')})`
        : `Acting ${baseRoleLabel}`)
    : baseRoleLabel;

  return (
    <header
      className={`no-print border-b sticky top-0 transition-colors duration-300 pt-safe ${
        userMenuOpen ? 'z-[60]' : 'z-[45]'
      }`}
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

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Official Brand Logo */}
        <button
          type="button"
          data-iupod-header-logo="dashboard"
          onClick={() => onSelectTab(navItems[0]?.id || 'couples')}
          className="flex items-center gap-2 sm:gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus:outline-none hover:opacity-90 transition-opacity"
          style={hideLogoForTransition ? { opacity: 0 } : undefined}
          aria-label="i-UPOD — Iloilo Unified PMOC Online Database"
        >
          {isSafeImageUrl(superAdminIconUrl) && (
            <img
              src={superAdminIconUrl}
              alt="I-UPOD"
              referrerPolicy="no-referrer"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
            />
          )}
          <span className="sm:hidden">
            <IupodOfficialLogo
              variant="compact"
              darkSurface={activeTheme.isDark}
              className="h-7 w-auto"
            />
          </span>
          <span className="hidden sm:inline-flex">
            <IupodOfficialLogo
              variant="full"
              darkSurface={activeTheme.isDark}
              className="h-9 sm:h-10 w-auto"
            />
          </span>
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
          ) : !isSuperAdmin ? (
            <span
              title="Official Live Mode active — once Live, only Super Admin can switch back to Sandbox."
              className="px-2.5 py-1.5 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-950 text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Radio className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span className="hidden sm:inline">LIVE MODE</span>
              <span className="sm:hidden">LIVE</span>
            </span>
          ) : (
            <div
              role="group"
              aria-label="Workspace environment mode (Super Admin only)"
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

          {(isSuperAdmin || isProvinceManager || isEffectiveDistrictSupervisor) &&
          visibleMunicipalities.length > 0 ? (
            <select
              value={activeMunicipalityId}
              onChange={(e) => setActiveMunicipalityId(e.target.value)}
              className="hidden md:block text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800 max-w-[190px] truncate"
              aria-label="Filter Visible Municipality"
            >
              <option value="all">
                {isEffectiveDistrictSupervisor && assignedDistrict
                  ? `All in ${assignedDistrict}`
                  : 'All Assigned LGUs'}
              </option>
              {visibleMunicipalities.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {isMunicipalityInSandbox(m.id) ? ' [Sandbox]' : ' [Live]'}
                </option>
              ))}
            </select>
          ) : activeMunicipality ? (
            <span className="hidden lg:inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 truncate max-w-[230px]">
              <span className="truncate">Municipality of {activeMunicipality.name}</span>
              {currentUser?.isActingSession && (
                <span
                  title="Acting session — sign out and click another Municipality or District on the Login Map to switch accounts."
                  className="px-1.5 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold uppercase tracking-wide shrink-0"
                >
                  Acting
                </span>
              )}
            </span>
          ) : null}

          {/* Unified Upper-Right User Box (Avatar slot + Slingshot + Theme + Profile + Sign Out) */}
          <div ref={userMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen((o) => {
                  const next = !o;
                  if (!next) setThemePanelExpanded(false);
                  return next;
                });
              }}
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
              aria-label="Open user menu (profile, Paper Glider 3D, theme, and sign out)"
              className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-xl border border-slate-300/90 bg-white/95 hover:bg-slate-50 shadow-2xs transition cursor-pointer shrink-0"
            >
              {/* Staff Photo / Initials Avatar Slot (future encoder/assistant/supervisor/manager photo) */}
              <span className="relative w-8 h-8 rounded-full shrink-0 flex items-center justify-center overflow-hidden border border-black/10 shadow-inner">
                {hasSafeAvatar ? (
                  <img
                    src={currentUser!.avatarUrl}
                    alt={currentUser?.name || 'User'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span
                    className="w-full h-full flex items-center justify-center text-[11px] font-extrabold text-white tracking-tight"
                    style={{
                      background: `linear-gradient(135deg, ${activeTheme.fluidFrom}, ${activeTheme.fluidTo})`,
                    }}
                  >
                    {userInitials}
                  </span>
                )}
                {currentUser &&
                  isStaffProfileRequiredRole(currentUser.role) &&
                  !isOwnProfileComplete && (
                    <span
                      className="w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white absolute -bottom-0.5 -right-0.5"
                      title="Profile incomplete"
                    />
                  )}
              </span>

              <div className="flex flex-col items-start leading-tight max-w-[110px] sm:max-w-[155px] text-left">
                <span
                  id="iupod-header-user-name"
                  className="text-xs font-semibold text-slate-800 truncate max-w-full transition-opacity duration-200"
                >
                  {currentUser?.name}
                </span>
                {currentUser && (
                  <span className="text-[10px] text-slate-500 truncate max-w-full hidden sm:block">
                    {roleLabel}
                  </span>
                )}
              </div>

              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform duration-150 ${
                  userMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {userMenuOpen &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  className="iupod-themed-shell iupod-portal-shell no-print"
                  data-theme-dark={activeTheme.isDark ? 'true' : 'false'}
                  data-glass={glassEnabled ? 'true' : 'false'}
                  style={portalThemeVars}
                >
                  <div
                    ref={portalMenuRef}
                    role="menu"
                    style={{
                      position: 'fixed',
                      top: `${menuAnchor.top}px`,
                      right: `${menuAnchor.right}px`,
                      maxHeight: `${menuAnchor.maxHeight}px`,
                      zIndex: 9999,
                    }}
                    className={`w-[min(calc(100vw-24px),340px)] bg-white border border-slate-300 rounded-2xl shadow-2xl overflow-y-auto transition-[width] duration-150 ${
                      themePanelExpanded || wallpaperPanelExpanded ? 'sm:w-[410px]' : 'sm:w-[328px]'
                    }`}
                  >
                {/* Staff Identity Card with Future Photo Slot */}
                <div className="p-3.5 bg-slate-50/90 border-b border-slate-200 flex items-center gap-3">
                  <div className="relative w-11 h-11 rounded-full shrink-0 flex items-center justify-center overflow-hidden border-2 border-white shadow">
                    {hasSafeAvatar ? (
                      <img
                        src={currentUser!.avatarUrl}
                        alt={currentUser?.name || 'User'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span
                        className="w-full h-full flex items-center justify-center text-sm font-extrabold text-white"
                        style={{
                          background: `linear-gradient(135deg, ${activeTheme.fluidFrom}, ${activeTheme.fluidTo})`,
                        }}
                      >
                        {userInitials}
                      </span>
                    )}
                    <span
                      title="Staff photo upload coming soon"
                      className="absolute bottom-0 right-0 w-4 h-4 rounded-full bg-slate-900/80 text-white flex items-center justify-center border border-white"
                    >
                      <Camera className="w-2.5 h-2.5" />
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {currentUser?.name}
                      </p>
                      {currentUser?.isActingSession && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[9px] font-bold uppercase tracking-wide shrink-0">
                          Acting
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 truncate">{roleLabel}</p>
                    <p className="text-[10px] text-slate-400 truncate mt-0.5">
                      {activeMunicipality
                        ? `Municipality of ${activeMunicipality.name}`
                        : assignedDistrict || 'PPO Iloilo'}{' '}
                      · {currentUser?.isActingSession ? 'Sign out to switch scope' : 'Staff photo soon'}
                    </p>
                  </div>
                </div>

                {/* Menu Actions */}
                <div className="p-2 space-y-1">
                  {/* Paper Glider 3D Mini-Game */}
                  {currentUser && onOpenPaperGlider && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setThemePanelExpanded(false);
                        onOpenPaperGlider();
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition ${
                        isEffectiveSandboxMode
                          ? 'bg-amber-50/90 hover:bg-amber-100 border-amber-200 text-amber-950'
                          : 'bg-sky-50/85 hover:bg-sky-100 border-sky-200/80 text-sky-950'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isEffectiveSandboxMode
                              ? 'bg-amber-500 text-white'
                              : 'bg-sky-600 text-white'
                          }`}
                        >
                          <Plane className="w-4 h-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-bold leading-tight">
                            Paper Glider 3D
                          </span>
                          <span className="block text-[10px] opacity-75 truncate">
                            {isEffectiveSandboxMode
                              ? 'Sandbox Flight Lab · Unlimited Throws'
                              : 'Daily 3D Glider & LGU Leaderboard'}
                          </span>
                        </span>
                      </span>
                      {isEffectiveSandboxMode && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-900 text-[9.5px] font-extrabold shrink-0">
                          SANDBOX
                        </span>
                      )}
                    </button>
                  )}

                  {/* Personal Theme Switcher inside User Box */}
                  <div className="rounded-xl border border-slate-200/80 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setThemePanelExpanded((v) => !v)}
                      aria-expanded={themePanelExpanded}
                      className="w-full px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer transition"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-4 h-4 rounded-full shrink-0 border border-black/15"
                          style={{
                            background: `linear-gradient(135deg, ${activeTheme.fluidFrom}, ${activeTheme.fluidTo})`,
                          }}
                        />
                        <Palette className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="truncate">Theme: {activeTheme.name}</span>
                      </span>
                      <ChevronRight
                        className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                          themePanelExpanded ? 'rotate-90' : ''
                        }`}
                      />
                    </button>

                    {themePanelExpanded && (
                      <div className="p-2.5 bg-slate-50/70 border-t border-slate-200 space-y-2.5">
                        {/* Liquid Civic Frost vs Solid Mode Toggle */}
                        <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-white border border-slate-200/80">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                            <Sparkles className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                            <span>Glass Surface</span>
                          </span>
                          <div className="inline-flex rounded-md bg-slate-100 p-0.5 text-[10px] font-bold border border-slate-200">
                            <button
                              type="button"
                              onClick={() => setGlassEnabled(true)}
                              className={`px-2 py-0.5 rounded cursor-pointer transition ${
                                glassEnabled
                                  ? 'bg-slate-900 text-white shadow-2xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              Frosted
                            </button>
                            <button
                              type="button"
                              onClick={() => setGlassEnabled(false)}
                              className={`px-2 py-0.5 rounded cursor-pointer transition ${
                                !glassEnabled
                                  ? 'bg-slate-900 text-white shadow-2xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              Solid
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1 text-[10.5px]">
                          {(
                            [
                              { id: 'all' as const, label: `All (${APP_THEMES.length})` },
                              { id: 'contrast' as const, label: 'Contrast' },
                              { id: 'full' as const, label: 'Full' },
                              { id: 'clean' as const, label: 'Classic' },
                              { id: 'dark' as const, label: 'Dark' },
                            ] as const
                          ).map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setThemeCat(c.id)}
                              className={`px-2 py-0.5 rounded-md border font-semibold cursor-pointer transition ${
                                themeCat === c.id
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {c.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 max-h-[230px] overflow-y-auto pr-0.5">
                          {APP_THEMES.filter(
                            (t) => themeCat === 'all' || t.category === themeCat
                          ).map((t) => {
                            const selected = userThemeId === t.id;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => setUserThemeId(t.id)}
                                className={`w-full px-2 py-1.5 rounded-lg text-[11px] flex items-center justify-between gap-1 transition cursor-pointer border ${
                                  selected
                                    ? 'font-bold ring-1'
                                    : 'text-slate-700 bg-white border-slate-200/70 hover:bg-slate-100 font-medium'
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
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <span className="inline-flex items-center -space-x-1 shrink-0">
                                    <span
                                      className="w-3.5 h-3.5 rounded-full border border-black/15 z-20"
                                      style={{
                                        background: `linear-gradient(135deg, ${t.fluidFrom}, ${t.fluidTo})`,
                                      }}
                                    />
                                    <span
                                      className="w-3 h-3 rounded-full border border-black/15 z-10"
                                      style={{ backgroundColor: t.surfaceBg }}
                                    />
                                  </span>
                                  <span className="truncate">{t.name}</span>
                                </span>
                                {selected && <Check className="w-3 h-3 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Workspace Scenic Iloilo Background & Custom HD Upload */}
                  <div className="rounded-xl border border-slate-200/80 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => {
                        setWallpaperPanelExpanded((v) => !v);
                        setWallpaperError(null);
                      }}
                      aria-expanded={wallpaperPanelExpanded}
                      className="w-full px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer transition"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-4 h-4 text-sky-600 shrink-0" />
                        <span className="truncate">Background: {activeWallpaperLabel}</span>
                      </span>
                      <ChevronRight
                        className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                          wallpaperPanelExpanded ? 'rotate-90' : ''
                        }`}
                      />
                    </button>

                    {wallpaperPanelExpanded && (
                      <div className="p-2.5 bg-slate-50/70 border-t border-slate-200 space-y-2.5">
                        <input
                          ref={wallpaperInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handleUploadCustomWallpaper(e)}
                          className="hidden"
                        />

                        {/* 5 Iloilo Scenic Presets + Theme Mesh Default */}
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setWallpaperError(null);
                              setWallpaper({ mode: 'none' });
                            }}
                            className={`relative h-14 rounded-lg overflow-hidden border text-left p-1.5 flex flex-col justify-end cursor-pointer transition ${
                              wallpaper.mode === 'none'
                                ? 'border-slate-900 ring-2 ring-slate-900/25'
                                : 'border-slate-200 hover:border-slate-400'
                            }`}
                            style={{
                              background: `radial-gradient(circle at 20% 20%, ${activeTheme.fluidFrom}55, transparent 60%), radial-gradient(circle at 80% 80%, ${activeTheme.fluidTo}55, transparent 65%), ${activeTheme.pageBg}`,
                            }}
                          >
                            <span
                              className="text-[10px] font-bold leading-tight truncate drop-shadow-xs"
                              style={{ color: activeTheme.textPrimary }}
                            >
                              Theme Mesh
                            </span>
                            <span
                              className="text-[9px] opacity-80 truncate"
                              style={{ color: activeTheme.textSecondary }}
                            >
                              Ambient Aurora
                            </span>
                            {wallpaper.mode === 'none' && (
                              <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-slate-900 text-white flex items-center justify-center">
                                <Check className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </button>

                          {ILOILO_WALLPAPER_PRESETS.map((preset) => {
                            const selected =
                              wallpaper.mode === 'preset' && wallpaper.presetId === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => {
                                  setWallpaperError(null);
                                  setWallpaper({ mode: 'preset', presetId: preset.id });
                                  if (!glassEnabled) setGlassEnabled(true);
                                }}
                                className={`relative h-14 rounded-lg overflow-hidden border text-left p-1.5 flex flex-col justify-end cursor-pointer transition ${
                                  selected
                                    ? 'border-sky-600 ring-2 ring-sky-500/35'
                                    : 'border-slate-200 hover:border-slate-400'
                                }`}
                                style={{ background: preset.fallbackGradient }}
                              >
                                <img
                                  src={preset.imageUrl}
                                  alt={preset.name}
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  className="absolute inset-0 w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
                                <span className="relative z-10 text-[10px] font-bold text-white leading-tight truncate">
                                  {preset.name}
                                </span>
                                <span className="relative z-10 text-[8.5px] text-white/85 truncate">
                                  {preset.location}
                                </span>
                                {selected && (
                                  <span className="absolute top-1 right-1 z-10 w-4 h-4 rounded-full bg-sky-600 text-white flex items-center justify-center shadow-xs">
                                    <Check className="w-2.5 h-2.5" />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {/* Custom Upload (Min 1280x720 HD) */}
                        <div className="space-y-1.5 pt-1 border-t border-slate-200/80">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={wallpaperBusy}
                              onClick={() => wallpaperInputRef.current?.click()}
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
                            >
                              <Upload className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                              <span>
                                {wallpaperBusy ? 'Optimizing HD...' : 'Upload Custom Photo'}
                              </span>
                            </button>
                            {wallpaper.mode === 'custom' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setWallpaperError(null);
                                  setWallpaper({ mode: 'none' });
                                }}
                                title="Remove custom background"
                                className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-500 leading-snug">
                            Minimum resolution:{' '}
                            <strong className="font-mono-tabular text-slate-700">
                              {MIN_WALLPAPER_WIDTH}×{MIN_WALLPAPER_HEIGHT} (HD)
                            </strong>{' '}
                            to fill widescreen displays crisply under Liquid Civic Frost.
                            {wallpaper.mode === 'custom' && wallpaper.customWidth && (
                              <span className="block text-emerald-700 font-semibold mt-0.5">
                                Active: {wallpaper.customName} ({wallpaper.customWidth}×
                                {wallpaper.customHeight})
                              </span>
                            )}
                          </p>
                          {wallpaperError && (
                            <p className="text-[10.5px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1.5 leading-snug">
                              {wallpaperError}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* My Profile / Complete Profile */}
                  {currentUser && onOpenProfileModal && isStaffProfileRequiredRole(currentUser.role) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setThemePanelExpanded(false);
                        onOpenProfileModal();
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition ${
                        isOwnProfileComplete
                          ? 'text-slate-700 hover:bg-slate-100'
                          : 'text-amber-950 bg-amber-50 hover:bg-amber-100 border border-amber-300'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <UserCircle2
                          className={`w-4 h-4 shrink-0 ${
                            isOwnProfileComplete ? 'text-slate-500' : 'text-amber-700'
                          }`}
                        />
                        <span>{isOwnProfileComplete ? 'My Profile & Birthday' : 'Complete Staff Profile'}</span>
                      </span>
                      {!isOwnProfileComplete && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-600 text-white text-[9.5px] font-bold">
                          {missingOwnProfileFields.length} left
                        </span>
                      )}
                    </button>
                  )}

                  {/* Super Admin Screensaver Preview */}
                  {isSuperAdmin && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setThemePanelExpanded(false);
                        openScreensaverPreview();
                      }}
                      className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer transition"
                    >
                      <Globe2 className="w-4 h-4 text-teal-700 shrink-0" />
                      <span>Preview Idle Screensaver</span>
                    </button>
                  )}
                </div>

                {/* Sign Out Footer */}
                <div className="p-2 border-t border-slate-200 bg-slate-50/70">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setUserMenuOpen(false);
                      setThemePanelExpanded(false);
                      setWallpaperPanelExpanded(false);
                      logout();
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
                  </div>
                </div>,
                document.body
              )}
          </div>
        </div>
      </div>

      {/* Mobile Compact Scope Bar (only shown on < md for Province/District/Super Admin filtering) */}
      {(isSuperAdmin || isProvinceManager || isEffectiveDistrictSupervisor) &&
      visibleMunicipalities.length > 0 ? (
        <div className="md:hidden border-t border-slate-200/80 px-3 py-1.5 flex items-center gap-2">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide shrink-0">
            Scope
          </span>
          <select
            value={activeMunicipalityId}
            onChange={(e) => setActiveMunicipalityId(e.target.value)}
            className="flex-1 min-w-0 text-xs font-semibold border border-slate-300 rounded-xl px-2.5 py-1.5 bg-white text-slate-800 truncate"
            aria-label="Filter Visible Municipality (Mobile)"
          >
            <option value="all">
              {isEffectiveDistrictSupervisor && assignedDistrict
                ? `All in ${assignedDistrict}`
                : 'All Assigned LGUs'}
            </option>
            {visibleMunicipalities.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {isMunicipalityInSandbox(m.id) ? ' [Sandbox]' : ' [Live]'}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </header>
  );
};
