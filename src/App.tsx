import React, { Suspense, lazy, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { IUPODProvider, useIUPOD } from './context/IUPODContext';
import { TopNav, AppTab, useVisibleNavItems } from './components/TopNav';
import { LeftDockNav } from './components/LeftDockNav';
import { MobileBottomNav } from './components/MobileBottomNav';
import { WorkspaceFactsNewsBanner } from './components/WorkspaceFactsNewsBanner';
import { StaffProfileCompletionModal } from './components/StaffProfileCompletionModal';
import { IupodOfficialLogo } from './components/IupodOfficialLogo';
import {
  LoginCardFlipTransition,
  LogoOriginRect,
} from './components/LoginCardFlipTransition';
import type { AdminSectionTab } from './components/SuperAdminConsole';

const CHUNK_RELOAD_GUARD_KEY = 'iupod_chunk_reload_at';

function isChunkLoadFailure(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? `${err.name}: ${err.message}`
      : typeof err === 'string'
      ? err
      : '';
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk .* failed|Unable to preload CSS/i.test(
    msg
  );
}

function tryGuardedChunkReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const last = Number(window.sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
    const now = Date.now();
    if (Number.isFinite(last) && now - last < 15000) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(now));
  } catch {
    // Ignore storage errors in private browsing
  }
  window.location.reload();
  return true;
}

// Resilient React.lazy wrapper: retries once on transient hiccups and auto-recovers
// cleanly when a newer deployment replaces older hashed chunk filenames.
function lazyWithRetry<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await loader();
    } catch (firstErr) {
      await new Promise((r) => window.setTimeout(r, 350));
      try {
        return await loader();
      } catch (secondErr) {
        if (isChunkLoadFailure(secondErr) && tryGuardedChunkReload()) {
          // Keep Suspense spinner visible while the browser reloads fresh assets
          return new Promise<{ default: T }>(() => {});
        }
        throw secondErr;
      }
    }
  });
}

// Route- & tab-level code splitting so public mobile Phone Intake & QR Certificate Verification
// load quickly without downloading admin consoles, charts, or unrelated modules upfront.
const AuthPortal = lazyWithRetry(() =>
  import('./components/AuthPortal').then((m) => ({ default: m.AuthPortal }))
);
const MobilePhoneIntake = lazyWithRetry(() =>
  import('./components/MobilePhoneIntake').then((m) => ({ default: m.MobilePhoneIntake }))
);
const CertificateVerificationPortal = lazyWithRetry(() =>
  import('./components/CertificateVerificationPortal').then((m) => ({
    default: m.CertificateVerificationPortal,
  }))
);
const PublicDashboardPortal = lazyWithRetry(() =>
  import('./components/PublicDashboardPortal').then((m) => ({
    default: m.PublicDashboardPortal,
  }))
);
const StatisticsDashboard = lazyWithRetry(() =>
  import('./components/StatisticsDashboard').then((m) => ({ default: m.StatisticsDashboard }))
);
const CouplesAndResolver = lazyWithRetry(() =>
  import('./components/CouplesAndResolver').then((m) => ({ default: m.CouplesAndResolver }))
);
const PMOCHub = lazyWithRetry(() =>
  import('./components/PMOCHub').then((m) => ({ default: m.PMOCHub }))
);
const CertificatesReleased = lazyWithRetry(() =>
  import('./components/CertificatesReleased').then((m) => ({ default: m.CertificatesReleased }))
);
const CoupleQARecords = lazyWithRetry(() =>
  import('./components/CoupleQARecords').then((m) => ({ default: m.CoupleQARecords }))
);
const ConsolidatedReportsTab = lazyWithRetry(() =>
  import('./components/ConsolidatedReportsTab').then((m) => ({
    default: m.ConsolidatedReportsTab,
  }))
);
const MunicipalScheduler = lazyWithRetry(() =>
  import('./components/MunicipalScheduler').then((m) => ({ default: m.MunicipalScheduler }))
);
const MunicipalCounselors = lazyWithRetry(() =>
  import('./components/MunicipalCounselors').then((m) => ({ default: m.MunicipalCounselors }))
);
const CertificateStudio = lazyWithRetry(() =>
  import('./components/CertificateStudio').then((m) => ({ default: m.CertificateStudio }))
);
const SuperAdminConsole = lazyWithRetry(() =>
  import('./components/SuperAdminConsole').then((m) => ({ default: m.SuperAdminConsole }))
);
const SuperAdminAlmanacTab = lazyWithRetry(() =>
  import('./components/SuperAdminAlmanacTab').then((m) => ({ default: m.SuperAdminAlmanacTab }))
);
const SuperAdminMonitoringTab = lazyWithRetry(() =>
  import('./components/SuperAdminMonitoringTab').then((m) => ({
    default: m.SuperAdminMonitoringTab,
  }))
);
const MunicipalAssistantManager = lazyWithRetry(() =>
  import('./components/MunicipalAssistantManager').then((m) => ({
    default: m.MunicipalAssistantManager,
  }))
);
const StaffAssignmentsConsole = lazyWithRetry(() =>
  import('./components/StaffAssignmentsConsole').then((m) => ({
    default: m.StaffAssignmentsConsole,
  }))
);
const StaffRemindersConsole = lazyWithRetry(() =>
  import('./components/StaffRemindersConsole').then((m) => ({
    default: m.StaffRemindersConsole,
  }))
);
const MalthusianScreensaverOverlay = lazyWithRetry(() =>
  import('./components/MalthusianScreensaverOverlay').then((m) => ({
    default: m.MalthusianScreensaverOverlay,
  }))
);
const PaperGlider3D = lazyWithRetry(() =>
  import('./components/minigame/PaperGlider3D').then((m) => ({
    default: m.PaperGlider3D,
  }))
);

const LazyViewFallback: React.FC<{ label?: string }> = ({ label = 'Loading module...' }) => (
  <div className="min-h-[40vh] flex flex-col items-center justify-center gap-3 p-8 text-slate-600">
    <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
    <span className="text-sm font-medium">{label}</span>
  </div>
);

interface TabErrorBoundaryProps {
  resetKey: string;
  onGoHome?: () => void;
  fullScreen?: boolean;
  children: React.ReactNode;
}

interface TabErrorBoundaryState {
  error: Error | null;
}

class TabErrorBoundary extends React.Component<TabErrorBoundaryProps, TabErrorBoundaryState> {
  constructor(props: TabErrorBoundaryProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): TabErrorBoundaryState {
    return { error };
  }

  componentDidUpdate(prevProps: TabErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error) {
    if (isChunkLoadFailure(error)) {
      tryGuardedChunkReload();
    }
  }

  render() {
    if (this.state.error) {
      const isChunkErr = isChunkLoadFailure(this.state.error);
      return (
        <div
          className={`${
            this.props.fullScreen ? 'min-h-screen' : 'min-h-[45vh]'
          } flex items-center justify-center p-6`}
        >
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl shadow-lg p-6 text-center space-y-4">
            <div className="w-11 h-11 mx-auto rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 font-bold text-lg">
              !
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-slate-900">
                {isChunkErr ? 'App Update Available' : 'Unable to Display This Section'}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isChunkErr
                  ? 'A newer version of i-UPOD was just published. Refresh once to load the updated screen cleanly.'
                  : 'Something went wrong while loading this tab. You can retry immediately or reload the app.'}
              </p>
              {!isChunkErr && this.state.error.message && (
                <p className="text-[11px] font-mono text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 break-words">
                  {this.state.error.message}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => this.setState({ error: null })}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 cursor-pointer"
              >
                Retry
              </button>
              {this.props.onGoHome && (
                <button
                  type="button"
                  onClick={() => {
                    this.setState({ error: null });
                    this.props.onGoHome?.();
                  }}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 cursor-pointer"
                >
                  Back to Dashboard
                </button>
              )}
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 hover:bg-teal-800 text-white cursor-pointer"
              >
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
import {
  formatAccreditationDate,
  getExpiringCounselorAlerts,
} from './utils/counselorAccreditation';
import { formatDateMmDdYyyy, formatDateTimeMmDdYyyy } from './utils/dateFormat';
import { AppThemePreset, getThemeById } from './data/themes';
import {
  ILOILO_WALLPAPER_PRESETS,
  useUserAppearance,
} from './data/wallpapers';
import { CertificateType, CoupleRecord } from './types';
import {
  Bell,
  CheckCircle2,
  Clock,
  FlaskConical,
  Loader2,
  Radio,
  ShieldCheck,
  X,
} from 'lucide-react';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length !== 6) return `rgba(255, 255, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function buildThemeVars(theme: AppThemePreset, hasWallpaper = false): React.CSSProperties {
  const isDark = Boolean(theme.isDark);
  // Liquid Civic Frost: crisp translucent surfaces automatically harmonized with every theme
  const glassSurface = isDark
    ? hexToRgba(theme.surfaceBg, hasWallpaper ? 0.64 : 0.72)
    : hexToRgba(theme.surfaceBg, hasWallpaper ? 0.70 : 0.76);
  const glassSurfaceStrong = isDark
    ? hexToRgba(theme.surfaceBg, hasWallpaper ? 0.84 : 0.88)
    : hexToRgba(theme.surfaceBg, hasWallpaper ? 0.88 : 0.90);
  const glassNestedSurface = isDark
    ? hexToRgba(theme.surfaceBg, hasWallpaper ? 0.56 : 0.66)
    : hexToRgba(theme.surfaceBg, hasWallpaper ? 0.68 : 0.74);
  const glassSurfaceAlt = isDark
    ? hexToRgba(theme.surfaceAltBg, hasWallpaper ? 0.56 : 0.64)
    : hexToRgba(theme.surfaceAltBg, hasWallpaper ? 0.62 : 0.68);
  const glassHeader = isDark
    ? hexToRgba(theme.headerBg, hasWallpaper ? 0.70 : 0.76)
    : hexToRgba(theme.headerBg, hasWallpaper ? 0.74 : 0.78);
  const glassFooter = isDark
    ? hexToRgba(theme.footerBg, hasWallpaper ? 0.68 : 0.74)
    : hexToRgba(theme.footerBg, hasWallpaper ? 0.70 : 0.74);
  const glassInput = isDark
    ? hexToRgba(theme.pageBg, hasWallpaper ? 0.72 : 0.78)
    : hexToRgba('#ffffff', hasWallpaper ? 0.84 : 0.82);

  return {
    '--theme-page-bg': theme.pageBg,
    '--theme-page-glow': theme.pageGlow,
    '--theme-header-bg': theme.headerBg,
    '--theme-footer-bg': theme.footerBg,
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
    '--theme-fluid-from': theme.fluidFrom,
    '--theme-fluid-to': theme.fluidTo,
    '--theme-fluid-glow': theme.fluidGlow,
    '--glass-surface': glassSurface,
    '--glass-surface-strong': glassSurfaceStrong,
    '--glass-nested-surface': glassNestedSurface,
    '--glass-surface-alt': glassSurfaceAlt,
    '--glass-header': glassHeader,
    '--glass-footer': glassFooter,
    '--glass-input': glassInput,
    '--glass-border': isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.62)',
    '--glass-border-strong': isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.76)',
    '--glass-shadow': isDark
      ? '0 12px 32px -12px rgba(2, 6, 23, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.12)'
      : '0 10px 30px -14px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.76)',
    '--glass-nav-shadow': isDark
      ? '0 8px 28px -10px rgba(2, 6, 23, 0.6), inset 0 -1px 0 rgba(255, 255, 255, 0.1)'
      : '0 6px 24px -10px rgba(15, 23, 42, 0.12), inset 0 -1px 0 rgba(255, 255, 255, 0.6)',
    '--glass-modal-shadow': isDark
      ? '0 24px 60px -14px rgba(2, 6, 23, 0.75), inset 0 1px 0 rgba(255, 255, 255, 0.15)'
      : '0 24px 56px -16px rgba(15, 23, 42, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
    '--glass-mesh-1': hexToRgba(theme.fluidFrom, isDark ? 0.22 : 0.24),
    '--glass-mesh-2': hexToRgba(theme.fluidTo, isDark ? 0.18 : 0.20),
    '--glass-mesh-3': theme.pageGlow,
  } as React.CSSProperties;
}

function useSystemPrefersDark(): boolean {
  const [prefersDark, setPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setPrefersDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return prefersDark;
}

const TAB_ORDER: AppTab[] = [
  'statistics',
  'couples',
  'pmoc_hub',
  'certificates_released',
  'couple_qa',
  'consolidated_reports',
  'schedules',
  'counselors',
  'certificates',
  'assistant_access',
  'reminders',
  'facts_almanac',
  'monitoring',
  'admin_setup',
];

function collectFlipCards(stageEl: HTMLElement): HTMLElement[] {
  const pageRoot = stageEl.firstElementChild as HTMLElement | null;
  if (!pageRoot) return [];

  const targets: HTMLElement[] = [];
  const pushUnique = (el: HTMLElement) => {
    if (!targets.includes(el)) targets.push(el);
  };

  for (const child of Array.from(pageRoot.children)) {
    if (!(child instanceof HTMLElement)) continue;
    if (child.dataset.noFlipChildren === 'true') {
      pushUnique(child);
      continue;
    }
    const isLayoutGrid =
      child.className.includes('grid') &&
      !child.className.includes('bg-white') &&
      !child.className.includes('border');

    if (isLayoutGrid) {
      for (const col of Array.from(child.children)) {
        if (!(col instanceof HTMLElement)) continue;
        const isWrapperColumn =
          col.dataset.noFlipChildren !== 'true' &&
          !col.className.includes('bg-white') &&
          !col.className.includes('border') &&
          col.children.length > 0;
        if (isWrapperColumn) {
          for (const nested of Array.from(col.children)) {
            if (nested instanceof HTMLElement) pushUnique(nested);
          }
        } else {
          pushUnique(col);
        }
      }
    } else {
      pushUnique(child);
    }
  }

  // Also include immediate tile grids inside collected cards (e.g. stat cards, KPI tiles)
  const expanded: HTMLElement[] = [];
  for (const card of targets) {
    expanded.push(card);
    if (card.dataset.noFlipChildren === 'true') continue;
    const tileGrids = card.querySelectorAll(':scope > .grid');
    tileGrids.forEach((grid) => {
      if (grid instanceof HTMLElement && grid.dataset.noFlipChildren === 'true') return;
      if (grid.children.length >= 2 && grid.children.length <= 8) {
        Array.from(grid.children).forEach((tile) => {
          if (
            tile instanceof HTMLElement &&
            tile.className.includes('rounded-') &&
            !expanded.includes(tile)
          ) {
            expanded.push(tile);
          }
        });
      }
    });
  }

  return expanded.slice(0, 10);
}

interface TransformerPageProps {
  direction: number;
  reducedMotion: boolean;
  skipMountEntrance?: boolean;
  children: React.ReactNode;
}

const TransformerPage: React.FC<TransformerPageProps> = ({
  direction,
  reducedMotion,
  skipMountEntrance = false,
  children,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const skipMountEntranceRef = useRef(skipMountEntrance);
  skipMountEntranceRef.current = skipMountEntrance;

  // Silky liquid-elastic cascade on tab mount (runs inside Suspense once the tab is mounted,
  // with a strict safety timeout so no card can ever remain hidden at opacity: 0).
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || skipMountEntranceRef.current || typeof stage.animate !== 'function') return;

    if (reducedMotion) {
      const anim = stage.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 110,
        easing: 'ease-out',
      });
      return () => anim.cancel();
    }

    const cards = collectFlipCards(stage);
    if (cards.length === 0) return;

    let cancelled = false;
    const anims: Animation[] = [];
    const flowY = direction >= 0 ? 18 : -18;

    const cleanupAll = () => {
      anims.forEach((a) => {
        try {
          a.cancel();
        } catch {
          // ignore
        }
      });
      cards.forEach((card) => {
        card.style.willChange = '';
      });
    };

    cards.forEach((card, idx) => {
      if (typeof card.animate !== 'function') return;
      card.style.willChange = 'transform, opacity';
      const delay = Math.min(idx * 18, 120);
      const driftX = idx % 2 === 0 ? 8 : 5;

      const anim = card.animate(
        [
          {
            opacity: 0,
            transform: `translate3d(${driftX}px, ${flowY}px, 0px) scale(0.98)`,
          },
          {
            opacity: 1,
            transform: 'translate3d(0px, 0px, 0px) scale(1.003)',
            offset: 0.74,
          },
          {
            opacity: 1,
            transform: 'translate3d(0px, 0px, 0px) scale(1)',
          },
        ],
        {
          duration: 280,
          delay,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards',
        }
      );

      anim.finished
        .then(() => {
          if (!cancelled) {
            anim.cancel();
            card.style.willChange = '';
          }
        })
        .catch(() => {
          // cancelled on unmount
        });

      anims.push(anim);
    });

    // Guarantee animations never stall cards invisible on throttled mobile/background tabs
    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) cleanupAll();
    }, 620);

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
      cleanupAll();
    };
  }, [direction, reducedMotion]);

  return <div ref={stageRef}>{children}</div>;
};

interface WelcomeMergeOverlayProps {
  userName: string;
  accentFrom: string;
  accentTo: string;
  reducedMotion: boolean;
  onDone: () => void;
}

const WelcomeMergeOverlay: React.FC<WelcomeMergeOverlayProps> = ({
  userName,
  accentFrom,
  accentTo,
  reducedMotion,
  onDone,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const chromeRef = useRef<HTMLDivElement | null>(null);
  const prefixRef = useRef<HTMLSpanElement | null>(null);
  const nameRef = useRef<HTMLSpanElement | null>(null);

  useLayoutEffect(() => {
    const headerNameEl = document.getElementById('iupod-header-user-name');
    if (headerNameEl) {
      headerNameEl.style.opacity = '0';
    }

    let cancelled = false;
    const anims: Animation[] = [];
    const timers: number[] = [];

    const finish = () => {
      if (cancelled) return;
      if (headerNameEl) {
        headerNameEl.style.opacity = '';
        if (!reducedMotion) {
          headerNameEl.animate(
            [
              { transform: 'scale(1.16)', color: accentFrom },
              { transform: 'scale(1)', color: '' },
            ],
            { duration: 320, easing: 'ease-out' }
          );
        }
      }
      onDone();
    };

    if (reducedMotion) {
      timers.push(window.setTimeout(finish, 600));
      return () => {
        cancelled = true;
        timers.forEach((t) => window.clearTimeout(t));
        if (headerNameEl) headerNameEl.style.opacity = '';
      };
    }

    const card = cardRef.current;
    const prefix = prefixRef.current;
    const nameEl = nameRef.current;

    if (!card || !nameEl) {
      timers.push(window.setTimeout(finish, 400));
      return () => {
        cancelled = true;
        timers.forEach((t) => window.clearTimeout(t));
        if (headerNameEl) headerNameEl.style.opacity = '';
      };
    }

    // Phase 1: Pop greeting into view centered
    const enterAnim = card.animate(
      [
        { opacity: 0, transform: 'translate3d(0, 14px, 0) scale(0.86)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      {
        duration: 420,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards',
      }
    );
    anims.push(enterAnim);

    // Phase 2: Hold briefly, then fade greeting chrome & glide user name to top-right header name
    const launchMergeTimer = window.setTimeout(() => {
      if (cancelled) return;

      const targetRect = headerNameEl?.getBoundingClientRect();
      const sourceRect = nameEl.getBoundingClientRect();

      if (prefix) {
        anims.push(
          prefix.animate(
            [
              { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
              { opacity: 0, transform: 'translate3d(-12px, -6px, 0) scale(0.84)' },
            ],
            { duration: 360, easing: 'ease-in', fill: 'forwards' }
          )
        );
      }

      const chrome = chromeRef.current;

      // Dissolve card backdrop layer via pure GPU opacity so only the name glides to the corner
      if (chrome) {
        anims.push(
          chrome.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 280,
            easing: 'ease-out',
            fill: 'forwards',
          })
        );
      }

      if (targetRect && targetRect.width > 0) {
        const dx =
          targetRect.left +
          targetRect.width / 2 -
          (sourceRect.left + sourceRect.width / 2);
        const dy =
          targetRect.top +
          targetRect.height / 2 -
          (sourceRect.top + sourceRect.height / 2);
        const targetScale = Math.max(
          0.42,
          Math.min(0.8, targetRect.height / Math.max(12, sourceRect.height))
        );

        const glideAnim = nameEl.animate(
          [
            {
              transform: 'translate3d(0px, 0px, 0px) scale(1)',
              opacity: 1,
            },
            {
              transform: `translate3d(${(dx * 0.45).toFixed(1)}px, ${(dy * 0.65).toFixed(1)}px, 0px) scale(${((1 + targetScale) / 2).toFixed(3)})`,
              opacity: 1,
              offset: 0.48,
            },
            {
              transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px) scale(${targetScale.toFixed(3)})`,
              opacity: 0.92,
            },
          ],
          {
            duration: 760,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'forwards',
          }
        );
        anims.push(glideAnim);

        glideAnim.finished
          .then(() => finish())
          .catch(() => finish());
      } else {
        const fallbackFade = card.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 360,
          fill: 'forwards',
        });
        anims.push(fallbackFade);
        fallbackFade.finished.then(() => finish()).catch(() => finish());
      }
    }, 1250);

    timers.push(launchMergeTimer);

    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
      anims.forEach((a) => a.cancel());
      if (headerNameEl) headerNameEl.style.opacity = '';
    };
  }, [accentFrom, onDone, reducedMotion, userName]);

  return (
    <div
      aria-live="polite"
      className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center p-4"
    >
      <div
        ref={cardRef}
        className="relative inline-flex items-baseline gap-2.5 px-6 py-3.5"
        style={{ willChange: 'transform, opacity' }}
      >
        <div
          ref={chromeRef}
          aria-hidden="true"
          className="absolute inset-0 rounded-2xl border border-slate-300 bg-white/95 shadow-xl"
          style={{ willChange: 'opacity' }}
        />
        <span
          ref={prefixRef}
          className="relative z-10 font-friendly-display text-lg sm:text-2xl font-medium text-slate-600 whitespace-nowrap"
          style={{ willChange: 'transform, opacity' }}
        >
          Welcome back,
        </span>
        <span
          ref={nameRef}
          className="relative z-10 font-friendly-display text-xl sm:text-2xl font-bold tracking-tight whitespace-nowrap inline-block"
          style={{
            willChange: 'transform, opacity',
            backgroundImage: `linear-gradient(135deg, ${accentFrom}, ${accentTo})`,
            WebkitBackgroundClip: 'text',
            color: accentFrom,
          }}
        >
          {userName}
        </span>
      </div>
    </div>
  );
};

function MainShell() {
  const {
    currentUser,
    welcomeCueId,
    clearWelcomeCue,
    isViewOnly,
    isProvinceManager,
    isEffectiveDistrictSupervisor,
    isMunicipalEncoder,
    isMunicipalAssistant,
    isSuperAdmin,
    assignedDistrict,
    superAdminIconUrl,
    activeTheme,
    counselors,
    municipalities,
    visibleMunicipalities,
    activeMunicipality,
    activeMunicipalityId,
    rawCouples,
    rawSessions,
    liveRequests,
    liveDecisions,
    recommendedSandboxDays,
    isMunicipalityInSandbox,
    getMunicipalitySandboxStartedAt,
    getMunicipalitySandboxDays,
    requestMunicipalityGoLive,
    cancelMunicipalityGoLiveRequest,
    isEffectiveSandboxMode,
    isCurrentScopeLockedToSandbox,
    needsMandatoryProfileCompletion,
    canManageBannerNotices,
    setWorkspaceMode,
    refreshAll,
    idleLogoutNotice,
    clearIdleLogoutNotice,
    idleScreensaverActive,
    idleSecondsRemaining,
    wakeFromIdleScreensaver,
    previewScreensaverActive,
    closeScreensaverPreview,
  } = useIUPOD();
  const prefersReduced = useReducedMotion();
  const systemPrefersDark = useSystemPrefersDark();
  const { glassEnabled, wallpaper, wallpaperUrl } = useUserAppearance(currentUser?.id);
  const navItems = useVisibleNavItems();
  const [currentTab, setCurrentTab] = useState<AppTab>('statistics');
  const [adminInitialTab, setAdminInitialTab] = useState<AdminSectionTab | undefined>(undefined);
  const [certReleasedSection, setCertReleasedSection] = useState<
    'certificates' | 'scheduled_done'
  >('certificates');
  const [flipDirection, setFlipDirection] = useState<number>(1);
  const [selectedCoupleForCert, setSelectedCoupleForCert] = useState<CoupleRecord | null>(null);
  const [selectedCertTypeForStudio, setSelectedCertTypeForStudio] =
    useState<CertificateType>('orientation');
  const [dismissedAccredAlertSig, setDismissedAccredAlertSig] = useState<string>('');
  const [dismissedLiveReqSig, setDismissedLiveReqSig] = useState<string>('');
  const [goLiveModalOpen, setGoLiveModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [paperGliderOpen, setPaperGliderOpen] = useState(false);
  useEffect(() => {
    setProfileModalOpen(false);
  }, [currentUser?.id]);
  const [goLiveNote, setGoLiveNote] = useState('');
  const [goLiveBusy, setGoLiveBusy] = useState(false);
  const [goLiveFeedback, setGoLiveFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [urlSandboxFlag] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    const sb = params.get('sandbox');
    return sb === '1' || sb === 'true';
  });
  const [loginTransition, setLoginTransition] = useState<{
    id: number;
    originRect: LogoOriginRect;
    resolveBackdropCovered: () => void;
  } | null>(null);
  const transitionIdRef = useRef(0);

  // Compute active partner counselor accreditation alerts (expired or expiring within 6 months) for encoders & admins only
  const encoderAccreditationAlerts = React.useMemo(() => {
    if (!currentUser || (!isMunicipalEncoder && !isSuperAdmin)) {
      return [];
    }
    const visibleMuniIds = new Set(visibleMunicipalities.map((m) => m.id));
    const scoped =
      activeMunicipalityId === 'all'
        ? isSuperAdmin
          ? counselors
          : counselors.filter((c) => visibleMuniIds.has(c.municipalityId))
        : counselors.filter((c) => c.municipalityId === activeMunicipalityId);

    return getExpiringCounselorAlerts(scoped);
  }, [
    currentUser,
    isMunicipalEncoder,
    isSuperAdmin,
    counselors,
    visibleMunicipalities,
    activeMunicipalityId,
  ]);

  const accredAlertSignature = React.useMemo(
    () =>
      encoderAccreditationAlerts
        .map((a) => `${a.counselor.id}:${a.counselor.accreditationValidUntil || ''}`)
        .join('|'),
    [encoderAccreditationAlerts]
  );

  // Active municipality Go-Live request & Sandbox duration info for Municipal Encoders
  const encoderTargetMuni =
    isMunicipalEncoder && activeMunicipality && isMunicipalityInSandbox(activeMunicipality.id)
      ? activeMunicipality
      : null;
  const encoderPendingLiveRequest = encoderTargetMuni
    ? liveRequests[encoderTargetMuni.id] || null
    : null;
  const encoderLastDecision = encoderTargetMuni
    ? liveDecisions[encoderTargetMuni.id] || null
    : null;
  const encoderSandboxDays = encoderTargetMuni
    ? getMunicipalitySandboxDays(encoderTargetMuni.id)
    : 0;
  const encoderSandboxStartedAt = encoderTargetMuni
    ? getMunicipalitySandboxStartedAt(encoderTargetMuni.id)
    : null;

  const encoderPracticeStats = React.useMemo(() => {
    if (!encoderTargetMuni) return { couples: 0, sessions: 0, certs: 0, counselors: 0 };
    const mCouples = rawCouples.filter(
      (c) => Boolean(c.isSandbox) && c.municipalityId === encoderTargetMuni.id
    );
    const mSessions = rawSessions.filter(
      (s) => Boolean(s.isSandbox) && s.municipalityId === encoderTargetMuni.id
    );
    const mCerts = mCouples.reduce((sum, c) => {
      let n = 0;
      if (c.orientationCertificate) n += 1;
      if (c.counselingCertificate) n += 1;
      if (n === 0 && c.certificate) n += 1;
      return sum + n;
    }, 0);
    const mCounselors = counselors.filter(
      (c) => c.municipalityId === encoderTargetMuni.id && c.status === 'Active'
    ).length;
    return {
      couples: mCouples.length,
      sessions: mSessions.length,
      certs: mCerts,
      counselors: mCounselors,
    };
  }, [encoderTargetMuni, rawCouples, rawSessions, counselors]);

  // Pending Go-Live requests across all municipalities for Super Admin alerts
  const pendingLiveRequestsForAdmin = React.useMemo(() => {
    if (!isSuperAdmin) return [];
    return Object.values(liveRequests)
      .filter((req) => isMunicipalityInSandbox(req.municipalityId))
      .map((req) => ({
        req,
        municipality: municipalities.find((m) => m.id === req.municipalityId) || null,
      }))
      .filter((item) => Boolean(item.municipality))
      .sort((a, b) => b.req.requestedAt.localeCompare(a.req.requestedAt));
  }, [isSuperAdmin, liveRequests, isMunicipalityInSandbox, municipalities]);

  const liveReqSignature = React.useMemo(
    () =>
      pendingLiveRequestsForAdmin
        .map((item) => `${item.req.municipalityId}:${item.req.requestedAt}`)
        .join('|'),
    [pendingLiveRequestsForAdmin]
  );

  const handleSubmitGoLiveRequest = async () => {
    if (!encoderTargetMuni) return;
    setGoLiveBusy(true);
    setGoLiveFeedback(null);
    const res = await requestMunicipalityGoLive(encoderTargetMuni.id, goLiveNote);
    setGoLiveBusy(false);
    if (res.success) {
      setGoLiveNote('');
      setGoLiveFeedback({
        type: 'ok',
        text: `Go-Live request submitted for Municipality of ${encoderTargetMuni.name}. Super Admin will review and approve when ready.`,
      });
    } else {
      setGoLiveFeedback({
        type: 'err',
        text: res.error || 'Unable to submit Go-Live request.',
      });
    }
  };

  const handleCancelGoLiveRequest = async () => {
    if (!encoderTargetMuni) return;
    setGoLiveBusy(true);
    setGoLiveFeedback(null);
    const res = await cancelMunicipalityGoLiveRequest(encoderTargetMuni.id);
    setGoLiveBusy(false);
    if (res.success) {
      setGoLiveFeedback({
        type: 'ok',
        text: `Go-Live request withdrawn. Municipality of ${encoderTargetMuni.name} remains in Sandbox so your team can continue practicing.`,
      });
    } else {
      setGoLiveFeedback({
        type: 'err',
        text: res.error || 'Unable to withdraw Go-Live request.',
      });
    }
  };

  const handleBeginLogoCardTransition = React.useCallback((originRect: LogoOriginRect) => {
    return new Promise<void>((resolve) => {
      let resolved = false;
      const safeResolve = () => {
        if (!resolved) {
          resolved = true;
          resolve();
        }
      };
      transitionIdRef.current += 1;
      setLoginTransition({
        id: transitionIdRef.current,
        originRect,
        resolveBackdropCovered: safeResolve,
      });
    });
  }, []);

  const handleSelectTab = (nextTab: AppTab) => {
    if (nextTab !== 'admin_setup') {
      setAdminInitialTab(undefined);
    }
    if (
      nextTab === 'couples' ||
      nextTab === 'pmoc_hub' ||
      nextTab === 'certificates_released' ||
      nextTab === 'couple_qa' ||
      nextTab === 'schedules' ||
      nextTab === 'statistics'
    ) {
      void refreshAll({ silent: true, minIntervalMs: 15000 });
    }
    if (nextTab === currentTab) return;
    const prevIdx = TAB_ORDER.indexOf(currentTab);
    const nextIdx = TAB_ORDER.indexOf(nextTab);
    setFlipDirection(nextIdx >= prevIdx ? 1 : -1);
    setCurrentTab(nextTab);
  };

  // Warm up frequently visited heavy tab chunks during browser idle time after sign-in
  // so first click on PMOC Hub, Archive, Schedules, or Q&A has zero download/parse stall
  useEffect(() => {
    if (!currentUser?.id) return;
    const preload = () => {
      import('./components/CouplesAndResolver').catch(() => {});
      import('./components/PMOCHub').catch(() => {});
      import('./components/CertificatesReleased').catch(() => {});
      import('./components/CoupleQARecords').catch(() => {});
      import('./components/MunicipalScheduler').catch(() => {});
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(preload, { timeout: 2500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(preload, 1800);
    return () => window.clearTimeout(timer);
  }, [currentUser?.id]);

  // Always start in Dashboard on sign in for every user role (keyed on user ID so background sync never resets the active tab)
  useEffect(() => {
    if (!currentUser?.id) return;
    setFlipDirection(-1);
    setCurrentTab('statistics');
  }, [currentUser?.id]);

  // Safety guard: if currentTab is not visible for the logged-in role, return to Dashboard
  useEffect(() => {
    if (!currentUser || navItems.length === 0) return;
    if (!navItems.some((item) => item.id === currentTab)) {
      setCurrentTab('statistics');
    }
  }, [currentUser, navItems, currentTab]);

  // Public Official Certificate Verification routing (?verify=<CONTROL_OR_HASH>&hash=<HASH>)
  const [verifySession, setVerifySession] = useState<{
    query: string;
    hash: string | null;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const verify = params.get('verify');
    if (verify !== null) {
      return {
        query: verify.trim().toUpperCase(),
        hash: params.get('hash')?.trim().toUpperCase() || null,
      };
    }
    return null;
  });

  // Independent Phone Intake, Walk-In Poster QR & Provincial Online Apply routing
  const [phoneSession, setPhoneSession] = useState<{
    code?: string;
    party?: 'groom' | 'bride' | null;
    walkInMunicipalityId?: string;
    openProvincialApply?: boolean;
    kioskMode?: boolean;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('intake');
    const party = params.get('party');
    const walkin = params.get('walkin');
    const apply = params.get('apply');
    if (apply === '1' || apply === 'true' || walkin?.trim().toLowerCase() === 'province') {
      return { openProvincialApply: true, party: null };
    }
    if (walkin) {
      return { walkInMunicipalityId: walkin.trim(), party: null };
    }
    if (code) {
      return {
        code: code.trim().toUpperCase(),
        party: party === 'groom' || party === 'bride' ? party : null,
      };
    }
    return null;
  });

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const verify = params.get('verify');
      if (verify !== null) {
        setVerifySession({
          query: verify.trim().toUpperCase(),
          hash: params.get('hash')?.trim().toUpperCase() || null,
        });
      } else {
        setVerifySession(null);
      }

      const code = params.get('intake');
      const party = params.get('party');
      const walkin = params.get('walkin');
      const apply = params.get('apply');
      if (apply === '1' || apply === 'true' || walkin?.trim().toLowerCase() === 'province') {
        setPhoneSession({ openProvincialApply: true, party: null });
      } else if (walkin) {
        setPhoneSession({ walkInMunicipalityId: walkin.trim(), party: null });
      } else if (code) {
        setPhoneSession({
          code: code.trim().toUpperCase(),
          party: party === 'groom' || party === 'bride' ? party : null,
        });
      } else {
        setPhoneSession(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openVerificationView = (query: string, hash?: string | null) => {
    const cleanQuery = query.trim().toUpperCase();
    const cleanHash = hash?.trim().toUpperCase() || null;
    setVerifySession({ query: cleanQuery, hash: cleanHash });
    const nextParams = new URLSearchParams();
    nextParams.set('verify', cleanQuery);
    if (cleanHash) nextParams.set('hash', cleanHash);
    window.history.replaceState({}, '', `${window.location.pathname}?${nextParams.toString()}`);
  };

  const standaloneDarkTheme =
    currentUser && activeTheme.isDark
      ? activeTheme
      : !currentUser && systemPrefersDark
      ? getThemeById('slate')
      : null;

  // Public Zero-PII Statistics Dashboard routing (?dashboard=public)
  const [publicDashboardOpen, setPublicDashboardOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return (params.get('dashboard') || '').trim().toLowerCase() === 'public';
  });

  useEffect(() => {
    const syncPublicDashboardFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      setPublicDashboardOpen((params.get('dashboard') || '').trim().toLowerCase() === 'public');
    };
    window.addEventListener('popstate', syncPublicDashboardFromUrl);
    return () => window.removeEventListener('popstate', syncPublicDashboardFromUrl);
  }, []);

  const openPublicDashboardView = () => {
    setPublicDashboardOpen(true);
    window.history.replaceState({}, '', `${window.location.pathname}?dashboard=public`);
  };

  if (publicDashboardOpen) {
    return (
      <div className="iupod-glass-portal min-h-screen">
        <Suspense fallback={<LazyViewFallback label="Loading Public PMOC Dashboard..." />}>
          <PublicDashboardPortal
            onExit={() => {
              setPublicDashboardOpen(false);
              if (window.location.search.includes('dashboard=')) {
                window.history.replaceState({}, '', window.location.pathname);
              }
            }}
          />
        </Suspense>
      </div>
    );
  }

  if (verifySession) {
    const portal = (
      <Suspense fallback={<LazyViewFallback label="Loading certificate verification..." />}>
        <CertificateVerificationPortal
          initialQuery={verifySession.query}
          initialHash={verifySession.hash}
          onQueryChange={(nextQuery, nextHash) => {
            setVerifySession({ query: nextQuery, hash: nextHash });
            const nextParams = new URLSearchParams();
            nextParams.set('verify', nextQuery);
            if (nextHash) nextParams.set('hash', nextHash);
            window.history.replaceState({}, '', `${window.location.pathname}?${nextParams.toString()}`);
          }}
          onExit={() => {
            setVerifySession(null);
            if (window.location.search.includes('verify=')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
        />
      </Suspense>
    );
    return standaloneDarkTheme ? (
      <div
        className="iupod-themed-shell min-h-screen"
        data-theme-dark="true"
        data-glass="true"
        style={buildThemeVars(standaloneDarkTheme)}
      >
        {portal}
      </div>
    ) : (
      <div className="iupod-glass-portal min-h-screen">{portal}</div>
    );
  }

  if (phoneSession) {
    const intake = (
      <Suspense fallback={<LazyViewFallback label="Loading PMOC phone intake..." />}>
        <MobilePhoneIntake
          coupleCode={phoneSession.code}
          initialParty={phoneSession.party ?? null}
          walkInMunicipalityId={phoneSession.walkInMunicipalityId}
          openProvincialApply={Boolean(phoneSession.openProvincialApply)}
          kioskMode={Boolean(phoneSession.kioskMode)}
          forceSandboxMode={urlSandboxFlag || Boolean(currentUser && isEffectiveSandboxMode)}
          onSubmittedCouple={() => {
            if (currentUser) refreshAll();
          }}
          onExit={() => {
            setPhoneSession(null);
            if (
              window.location.search.includes('intake=') ||
              window.location.search.includes('walkin=') ||
              window.location.search.includes('apply=')
            ) {
              window.history.replaceState({}, '', window.location.pathname);
            }
            if (currentUser) refreshAll();
          }}
        />
      </Suspense>
    );
    return standaloneDarkTheme ? (
      <div
        className="iupod-themed-shell min-h-screen"
        data-theme-dark="true"
        data-glass="true"
        style={buildThemeVars(standaloneDarkTheme)}
      >
        {intake}
      </div>
    ) : (
      <div className="iupod-glass-portal min-h-screen">{intake}</div>
    );
  }

  const activeWallpaperPreset =
    wallpaper.mode === 'preset' && wallpaper.presetId
      ? ILOILO_WALLPAPER_PRESETS.find((p) => p.id === wallpaper.presetId) || null
      : null;
  const hasActiveWallpaper = Boolean(currentUser && wallpaperUrl);
  const themeVars = buildThemeVars(activeTheme, hasActiveWallpaper);

  const mainView = !currentUser ? (
    <>
      {idleLogoutNotice && (
        <div className="no-print fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-md w-[calc(100%-2rem)] bg-amber-50 border border-amber-300 text-amber-950 rounded-xl shadow-lg px-4 py-3 flex items-start gap-3 text-xs">
          <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="flex-1 font-medium leading-relaxed">{idleLogoutNotice}</p>
          <button
            type="button"
            onClick={clearIdleLogoutNotice}
            aria-label="Dismiss inactivity notice"
            className="p-0.5 text-amber-700 hover:text-amber-950 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      <Suspense fallback={<LazyViewFallback label="Loading i-UPOD portal..." />}>
        <AuthPortal
          forceSandboxMode={urlSandboxFlag}
          onLaunchPhoneIntake={(code, party) => {
            setPhoneSession({ code, party: party ?? null });
          }}
          onLaunchProvincialApply={() => {
            setPhoneSession({ openProvincialApply: true, party: null });
          }}
          onVerifyCertificate={(query) => {
            openVerificationView(query, null);
          }}
          onOpenPublicDashboard={openPublicDashboardView}
          onBeginLogoCardTransition={handleBeginLogoCardTransition}
        />
      </Suspense>
    </>
  ) : (
    <div
      className="iupod-themed-shell min-h-screen flex flex-col"
      data-theme-dark={activeTheme.isDark ? 'true' : 'false'}
      data-glass={glassEnabled ? 'true' : 'false'}
      data-has-wallpaper={hasActiveWallpaper ? 'true' : 'false'}
      style={themeVars}
    >
      {hasActiveWallpaper && wallpaperUrl && (
        <div
          aria-hidden="true"
          className="iupod-wallpaper-layer no-print"
          style={
            activeWallpaperPreset
              ? { background: activeWallpaperPreset.fallbackGradient }
              : { backgroundColor: activeTheme.pageBg }
          }
        >
          <img
            src={wallpaperUrl}
            alt=""
            referrerPolicy="no-referrer"
            decoding="async"
          />
          {/* Subtle theme-harmonized luminosity veil so Liquid Civic Frost stays vivid and readable */}
          <div
            className="absolute inset-0"
            style={{
              background: activeTheme.isDark
                ? `linear-gradient(160deg, ${hexToRgba(activeTheme.pageBg, 0.56)} 0%, ${hexToRgba(activeTheme.pageBg, 0.42)} 55%, ${hexToRgba(activeTheme.pageBg, 0.62)} 100%)`
                : `linear-gradient(160deg, ${hexToRgba(activeTheme.pageBg, 0.28)} 0%, rgba(255,255,255,0.16) 55%, ${hexToRgba(activeTheme.fluidFrom, 0.14)} 100%)`,
            }}
          />
        </div>
      )}

      <TopNav
        currentTab={currentTab}
        onSelectTab={handleSelectTab}
        navItems={navItems}
        hideLogoForTransition={Boolean(loginTransition)}
        onOpenProfileModal={() => setProfileModalOpen(true)}
        onOpenPaperGlider={() => setPaperGliderOpen(true)}
      />

      {isEffectiveSandboxMode && (
        <div
          role="status"
          className="no-print bg-amber-500 text-slate-950 border-b border-amber-600/40 px-4 py-2 text-xs"
        >
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <FlaskConical className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
              <p className="font-semibold leading-snug">
                SANDBOX / TRAINING MODE ACTIVE
                {encoderTargetMuni && (
                  <span className="font-mono-tabular">
                    {' '}
                    · Day {encoderSandboxDays + 1}
                    {recommendedSandboxDays > 0 ? ` (Rec. ${recommendedSandboxDays}d)` : ''}
                  </span>
                )}{' '}
                —{' '}
                <span className="font-normal">
                  All entries here are isolated from Live, marked{' '}
                  <strong>NOT VALID FOR MARRIAGE LICENSE</strong>, and will be hard-deleted upon
                  Super Admin Go-Live approval. Staff accounts, counselors, questionnaires, and
                  certificate layouts carry over to Live.
                  {encoderPendingLiveRequest && (
                    <>
                      {' '}
                      <strong>
                        Go-Live request submitted on{' '}
                        {formatDateMmDdYyyy(encoderPendingLiveRequest.requestedAt)} —
                        awaiting Super Admin approval.
                      </strong>
                    </>
                  )}
                  {!encoderPendingLiveRequest && encoderLastDecision?.note && (
                    <>
                      {' '}
                      <strong>Super Admin note:</strong> {encoderLastDecision.note}
                    </>
                  )}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              {encoderTargetMuni && (
                <button
                  type="button"
                  onClick={() => {
                    setGoLiveFeedback(null);
                    setGoLiveModalOpen(true);
                  }}
                  className="px-2.5 py-1 bg-slate-950 hover:bg-slate-800 text-white text-[11px] font-bold rounded-md cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                >
                  {encoderPendingLiveRequest ? (
                    <>
                      <Clock className="w-3 h-3 text-amber-300" />
                      <span>Go-Live Pending · Manage</span>
                    </>
                  ) : (
                    <>
                      <Radio className="w-3 h-3 text-emerald-400" />
                      <span>Request Go-Live</span>
                    </>
                  )}
                </button>
              )}
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setAdminInitialTab('sandbox');
                    handleSelectTab('admin_setup');
                  }}
                  className="px-2.5 py-1 bg-slate-950 hover:bg-slate-800 text-white text-[11px] font-bold rounded-md cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                >
                  <Radio className="w-3 h-3 text-emerald-400" />
                  <span>
                    {pendingLiveRequestsForAdmin.length > 0
                      ? `Review Go-Live Requests (${pendingLiveRequestsForAdmin.length})`
                      : 'Manage Sandbox & Go-Live'}
                  </span>
                </button>
              )}
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setWorkspaceMode('live')}
                  className="px-2.5 py-1 bg-white/90 hover:bg-white text-slate-900 border border-amber-700/30 text-[11px] font-bold rounded-md cursor-pointer whitespace-nowrap"
                >
                  Return to Live
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <WorkspaceFactsNewsBanner onOpenRemindersTab={() => handleSelectTab('reminders')} />

      {welcomeCueId > 0 && !loginTransition && (
        <WelcomeMergeOverlay
          key={welcomeCueId}
          userName={currentUser.name}
          accentFrom={activeTheme.fluidFrom}
          accentTo={activeTheme.fluidTo}
          reducedMotion={Boolean(prefersReduced)}
          onDone={clearWelcomeCue}
        />
      )}

      <div className="flex-1 flex items-start w-full">
        <LeftDockNav
          items={navItems}
          activeId={currentTab}
          onSelect={handleSelectTab}
          theme={activeTheme}
        />

        <main className="flex-1 min-w-0 max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 pb-24 md:py-6 overflow-x-clip">
          {encoderAccreditationAlerts.length > 0 &&
            currentTab !== 'counselors' &&
            dismissedAccredAlertSig !== accredAlertSignature && (
              <div
                role="alert"
                className="no-print mb-5 bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Bell className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-bold text-amber-950">
                      Counselor Accreditation Renewal Reminder ({encoderAccreditationAlerts.length})
                    </p>
                    <p className="text-amber-900 mt-0.5">
                      {encoderAccreditationAlerts
                        .slice(0, 2)
                        .map(
                          (a) =>
                            `${a.counselor.name} (${formatAccreditationDate(
                              a.counselor.accreditationValidUntil
                            )} · ${a.status.detail})`
                        )
                        .join('; ')}
                      {encoderAccreditationAlerts.length > 2
                        ? ` + ${encoderAccreditationAlerts.length - 2} more`
                        : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => handleSelectTab('counselors')}
                    className="px-3 py-1.5 bg-amber-900 hover:bg-amber-800 text-white font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Review Counselors
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissedAccredAlertSig(accredAlertSignature)}
                    aria-label="Dismiss accreditation reminder"
                    className="p-1 text-amber-700 hover:text-amber-950 rounded cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

          {isSuperAdmin &&
            pendingLiveRequestsForAdmin.length > 0 &&
            currentTab !== 'admin_setup' &&
            dismissedLiveReqSig !== liveReqSignature && (
              <div
                role="alert"
                className="no-print mb-5 bg-emerald-50 border border-emerald-300 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Radio className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-bold text-emerald-950">
                      Municipality Go-Live Approval Requests ({pendingLiveRequestsForAdmin.length})
                    </p>
                    <p className="text-emerald-900 mt-0.5">
                      {pendingLiveRequestsForAdmin
                        .slice(0, 3)
                        .map(
                          (item) =>
                            `${item.municipality?.name} (requested by ${item.req.requestedBy})`
                        )
                        .join('; ')}
                      {pendingLiveRequestsForAdmin.length > 3
                        ? ` + ${pendingLiveRequestsForAdmin.length - 3} more`
                        : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => {
                      setAdminInitialTab('sandbox');
                      handleSelectTab('admin_setup');
                    }}
                    className="px-3 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Review &amp; Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissedLiveReqSig(liveReqSignature)}
                    aria-label="Dismiss Go-Live request alert"
                    className="p-1 text-emerald-700 hover:text-emerald-950 rounded cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

          <TabErrorBoundary
            resetKey={currentTab}
            onGoHome={currentTab !== 'statistics' ? () => handleSelectTab('statistics') : undefined}
          >
            <Suspense fallback={<LazyViewFallback />}>
              <TransformerPage
                key={currentTab}
                direction={flipDirection}
                reducedMotion={Boolean(prefersReduced)}
                skipMountEntrance={Boolean(loginTransition)}
              >
                {currentTab === 'statistics' && <StatisticsDashboard />}

                {currentTab === 'couples' && (
                  <CouplesAndResolver
                    onOpenPhoneSimulator={(code, party, kioskMode) =>
                      setPhoneSession({ code, party: party ?? null, kioskMode })
                    }
                    onOpenCertificate={(couple) => {
                      if (!isViewOnly && !isMunicipalAssistant) {
                        setSelectedCoupleForCert(couple);
                        setSelectedCertTypeForStudio('orientation');
                        handleSelectTab('certificates');
                      }
                    }}
                    onGoToPMOCHub={() => handleSelectTab('pmoc_hub')}
                  />
                )}

                {currentTab === 'pmoc_hub' && (
                  <PMOCHub
                    onOpenCertificateStudio={
                      !isViewOnly && !isMunicipalAssistant
                        ? (couple, certType) => {
                            setSelectedCoupleForCert(couple);
                            setSelectedCertTypeForStudio(certType);
                            handleSelectTab('certificates');
                          }
                        : undefined
                    }
                    onGoToSchedules={() => handleSelectTab('schedules')}
                    onGoToCertificatesReleased={() => {
                      setCertReleasedSection('certificates');
                      handleSelectTab('certificates_released');
                    }}
                    onGoToScheduledDone={() => {
                      setCertReleasedSection('scheduled_done');
                      handleSelectTab('certificates_released');
                    }}
                  />
                )}

                {currentTab === 'certificates_released' && (
                  <CertificatesReleased
                    initialSection={certReleasedSection}
                    onOpenVerifyCertificate={(controlNo, hash) =>
                      openVerificationView(controlNo, hash)
                    }
                  />
                )}

                {currentTab === 'couple_qa' && (
                  <CoupleQARecords
                    onOpenVerifyCertificate={(controlNo, hash) =>
                      openVerificationView(controlNo, hash)
                    }
                  />
                )}

                {currentTab === 'consolidated_reports' && (
                  <ConsolidatedReportsTab onGoToCouples={() => handleSelectTab('couples')} />
                )}

                {currentTab === 'schedules' && <MunicipalScheduler />}

                {currentTab === 'counselors' && !isMunicipalAssistant && <MunicipalCounselors />}

                {currentTab === 'certificates' && !isViewOnly && !isMunicipalAssistant && (
                  <CertificateStudio
                    selectedCoupleForCert={selectedCoupleForCert}
                    initialCertType={selectedCertTypeForStudio}
                    onClearCoupleForCert={() => setSelectedCoupleForCert(null)}
                    onOpenVerifyCertificate={(controlNo, hash) =>
                      openVerificationView(controlNo, hash)
                    }
                  />
                )}

                {currentTab === 'assistant_access' && isMunicipalEncoder && (
                  <MunicipalAssistantManager />
                )}

                {currentTab === 'reminders' && canManageBannerNotices && (
                  <StaffRemindersConsole />
                )}

                {currentTab === 'facts_almanac' && isSuperAdmin && (
                  <SuperAdminAlmanacTab />
                )}

                {currentTab === 'monitoring' && isSuperAdmin && (
                  <SuperAdminMonitoringTab />
                )}

                {currentTab === 'admin_setup' &&
                  (isSuperAdmin ? (
                    <SuperAdminConsole initialTab={adminInitialTab} />
                  ) : isProvinceManager || isEffectiveDistrictSupervisor ? (
                    <StaffAssignmentsConsole />
                  ) : null)}
              </TransformerPage>
            </Suspense>
          </TabErrorBoundary>
        </main>
      </div>

      <footer className="no-print hidden md:block border-t py-5 text-xs transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <IupodOfficialLogo
              variant="compact"
              darkSurface={activeTheme.isDark}
              className="h-5 w-auto shrink-0"
            />
            <span className="font-semibold text-slate-700">
              Iloilo Unified PMOC Online Database
            </span>
          </div>
          <span>Province of Iloilo · Multi-Municipality Platform</span>
        </div>
      </footer>

      <MobileBottomNav
        items={navItems}
        activeId={currentTab}
        onSelect={handleSelectTab}
        theme={activeTheme}
      />
    </div>
  );

  return (
    <>
      {mainView}
      {goLiveModalOpen && encoderTargetMuni && (
        <div
          onClick={() => !goLiveBusy && setGoLiveModalOpen(false)}
          className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {encoderPendingLiveRequest
                    ? 'Go-Live Request Pending Approval'
                    : `Request Live Production for ${encoderTargetMuni.name}`}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Municipality of {encoderTargetMuni.name} · {encoderTargetMuni.district}
                </p>
              </div>
              <button
                type="button"
                disabled={goLiveBusy}
                onClick={() => setGoLiveModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Close Go-Live modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {/* Sandbox Practice Time Summary */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">Sandbox Practice Duration</span>
                  <span className="font-mono-tabular font-bold text-slate-900">
                    {encoderSandboxDays} day{encoderSandboxDays === 1 ? '' : 's'}
                    {recommendedSandboxDays > 0 ? ` / ${recommendedSandboxDays}d recommended` : ''}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {encoderSandboxStartedAt
                    ? `Sandbox started ${formatDateMmDdYyyy(encoderSandboxStartedAt)}. `
                    : ''}
                  Your municipality is given ample time to practice intake, PMOC Hub attendance,
                  schedules, and certificate formatting in Sandbox before opting for Live. Super
                  Admin reviews and approves all Go-Live transitions.
                </p>
                {recommendedSandboxDays > 0 && encoderSandboxDays < recommendedSandboxDays && (
                  <p className="text-[11px] font-medium text-amber-800 pt-1 border-t border-slate-200">
                    Tip: Recommended Sandbox practice is at least {recommendedSandboxDays} days so
                    your team is fully comfortable. You may still submit a request if your office is
                    ready.
                  </p>
                )}
              </div>

              {/* Actual Practice Snapshot (tabular real counts) */}
              <div className="grid grid-cols-4 divide-x divide-slate-200 border border-slate-200 rounded-xl overflow-hidden text-center">
                <div className="py-2.5 px-2">
                  <p className="text-[10.5px] text-slate-500">Counselors</p>
                  <p className="text-sm font-bold text-slate-900 font-mono-tabular mt-0.5">
                    {encoderPracticeStats.counselors}
                  </p>
                </div>
                <div className="py-2.5 px-2">
                  <p className="text-[10.5px] text-slate-500">Test Couples</p>
                  <p className="text-sm font-bold text-slate-900 font-mono-tabular mt-0.5">
                    {encoderPracticeStats.couples}
                  </p>
                </div>
                <div className="py-2.5 px-2">
                  <p className="text-[10.5px] text-slate-500">Test Scheds</p>
                  <p className="text-sm font-bold text-slate-900 font-mono-tabular mt-0.5">
                    {encoderPracticeStats.sessions}
                  </p>
                </div>
                <div className="py-2.5 px-2">
                  <p className="text-[10.5px] text-slate-500">Test Certs</p>
                  <p className="text-sm font-bold text-slate-900 font-mono-tabular mt-0.5">
                    {encoderPracticeStats.certs}
                  </p>
                </div>
              </div>

              {/* Transition Policy Reminder */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 flex items-start gap-2 text-[11px] text-emerald-950">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Upon Super Admin approval, all Sandbox couples, schedules, and test certificates
                  for <strong>{encoderTargetMuni.name}</strong> will be permanently cleared for a
                  clean Live start—while your staff accounts, assistant encoders, counselors,
                  questionnaires, office guides, and certificate formats carry over intact.
                </p>
              </div>

              {goLiveFeedback && (
                <div
                  className={`rounded-xl border px-3 py-2.5 text-xs font-medium flex items-start gap-2 ${
                    goLiveFeedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-rose-50 border-rose-200 text-rose-950'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{goLiveFeedback.text}</span>
                </div>
              )}

              {encoderPendingLiveRequest ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5">
                  <p className="font-bold text-amber-950">
                    Awaiting Super Admin Approval
                  </p>
                  <p className="text-[11px] text-amber-900">
                    Submitted by <strong>{encoderPendingLiveRequest.requestedBy}</strong> on{' '}
                    <span className="font-mono-tabular">
                      {formatDateTimeMmDdYyyy(encoderPendingLiveRequest.requestedAt)}
                    </span>
                    .
                  </p>
                  {encoderPendingLiveRequest.note && (
                    <p className="text-[11px] text-amber-950 pt-1 border-t border-amber-200">
                      Readiness note: &ldquo;{encoderPendingLiveRequest.note}&rdquo;
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label
                    htmlFor="encoder-golive-note"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Readiness Note for Super Admin (Optional)
                  </label>
                  <textarea
                    id="encoder-golive-note"
                    rows={3}
                    value={goLiveNote}
                    onChange={(e) => setGoLiveNote(e.target.value)}
                    placeholder="e.g., Completed staff walkthrough, registered accredited counselors, and finalized our PMO/PMC certificate template."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                  />
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/60 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={goLiveBusy}
                onClick={() => setGoLiveModalOpen(false)}
                className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                {encoderPendingLiveRequest ? 'Close' : 'Continue in Sandbox'}
              </button>
              {encoderPendingLiveRequest ? (
                <button
                  type="button"
                  disabled={goLiveBusy}
                  onClick={handleCancelGoLiveRequest}
                  className="px-3.5 py-2 border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {goLiveBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Withdraw Request &amp; Stay in Sandbox</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={goLiveBusy}
                  onClick={handleSubmitGoLiveRequest}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {goLiveBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Radio className="w-3.5 h-3.5" />
                  )}
                  <span>Submit Go-Live Request</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {currentUser && (needsMandatoryProfileCompletion || profileModalOpen) && (
        <StaffProfileCompletionModal
          mandatory={needsMandatoryProfileCompletion}
          onClose={() => setProfileModalOpen(false)}
        />
      )}

      {currentUser && paperGliderOpen && (
        <Suspense fallback={null}>
          <PaperGlider3D
            userId={currentUser.id}
            playerName={currentUser.name}
            groupTag={
              activeMunicipality?.name ||
              (currentUser.municipalityId && currentUser.municipalityId !== 'all'
                ? municipalities.find((m) => m.id === currentUser.municipalityId)?.name
                : undefined) ||
              (assignedDistrict ? assignedDistrict.replace(' Congressional District', '') : undefined) ||
              'PPO Iloilo'
            }
            isSuperAdmin={isSuperAdmin}
            isSandboxMode={isEffectiveSandboxMode}
            asModal
            onClose={() => setPaperGliderOpen(false)}
          />
        </Suspense>
      )}

      {currentUser && (idleScreensaverActive || (isSuperAdmin && previewScreensaverActive)) && (
        <Suspense fallback={null}>
          <MalthusianScreensaverOverlay
            mode={isSuperAdmin && previewScreensaverActive ? 'preview' : 'idle'}
            secondsRemaining={idleSecondsRemaining}
            onDismiss={
              isSuperAdmin && previewScreensaverActive
                ? closeScreensaverPreview
                : wakeFromIdleScreensaver
            }
          />
        </Suspense>
      )}

      {loginTransition && (
        <LoginCardFlipTransition
          key={loginTransition.id}
          originRect={loginTransition.originRect}
          superAdminIconUrl={superAdminIconUrl}
          targetDarkSurface={Boolean(currentUser && activeTheme.isDark)}
          reducedMotion={Boolean(prefersReduced)}
          onBackdropCovered={loginTransition.resolveBackdropCovered}
          onComplete={() => {
            loginTransition.resolveBackdropCovered();
            setLoginTransition(null);
          }}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <TabErrorBoundary resetKey="root" fullScreen>
      <IUPODProvider>
        <MainShell />
      </IUPODProvider>
    </TabErrorBoundary>
  );
}
