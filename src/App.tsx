import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { AnimatePresence, usePresence, useReducedMotion } from 'motion/react';
import { IUPODProvider, useIUPOD } from './context/IUPODContext';
import { AuthPortal } from './components/AuthPortal';
import { TopNav, AppTab, useVisibleNavItems } from './components/TopNav';
import { LeftDockNav } from './components/LeftDockNav';
import { StatisticsDashboard } from './components/StatisticsDashboard';
import { FormBuilder } from './components/FormBuilder';
import { CouplesAndResolver } from './components/CouplesAndResolver';
import { MunicipalScheduler } from './components/MunicipalScheduler';
import { MunicipalCounselors } from './components/MunicipalCounselors';
import { CertificateStudio } from './components/CertificateStudio';
import { SuperAdminConsole } from './components/SuperAdminConsole';
import { SuperAdminAlmanacTab } from './components/SuperAdminAlmanacTab';
import { MunicipalAssistantManager } from './components/MunicipalAssistantManager';
import { MobilePhoneIntake } from './components/MobilePhoneIntake';
import { CoupleRecord } from './types';

const TAB_ORDER: AppTab[] = [
  'statistics',
  'form_builder',
  'couples',
  'schedules',
  'counselors',
  'certificates',
  'assistant_access',
  'facts_almanac',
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
    const isLayoutGrid =
      child.className.includes('grid') &&
      !child.className.includes('bg-white') &&
      !child.className.includes('border');

    if (isLayoutGrid) {
      for (const col of Array.from(child.children)) {
        if (!(col instanceof HTMLElement)) continue;
        const isWrapperColumn =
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
    const tileGrids = card.querySelectorAll(':scope > .grid');
    tileGrids.forEach((grid) => {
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

  return expanded.slice(0, 18);
}

function getTransformerHingeTransform(idx: number, dir: number, angleScale = 1): string {
  const aY = Math.round(84 * angleScale);
  const aX = Math.round(78 * angleScale);
  switch (idx % 4) {
    case 0:
      return `perspective(1150px) rotateY(${dir * -aY}deg) rotateX(12deg) translate3d(${dir * 22}px, 14px, -44px) scale(0.84)`;
    case 1:
      return `perspective(1150px) rotateX(${aX}deg) rotateY(${dir * 14}deg) translate3d(0px, 20px, -44px) scale(0.84)`;
    case 2:
      return `perspective(1150px) rotateY(${dir * aY}deg) rotateX(-10deg) translate3d(${dir * -22}px, 14px, -44px) scale(0.84)`;
    default:
      return `perspective(1150px) rotateX(${-aX}deg) rotateY(${dir * -14}deg) translate3d(0px, -16px, -44px) scale(0.84)`;
  }
}

interface TransformerPageProps {
  direction: number;
  reducedMotion: boolean;
  children: React.ReactNode;
}

const TransformerPage: React.FC<TransformerPageProps> = ({
  direction,
  reducedMotion,
  children,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const enterAnimsRef = useRef<Animation[]>([]);
  const [isPresent, safeToRemove] = usePresence();

  // Individual card Transformer flip-in on tab mount
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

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

    cards.forEach((card, idx) => {
      card.style.backfaceVisibility = 'visible';
      card.style.transformStyle = 'preserve-3d';
      const delay = Math.min(idx * 42, 340);
      const startTransform = getTransformerHingeTransform(idx, direction, 1);
      const overshootTransform =
        idx % 2 === 0
          ? `perspective(1150px) rotateY(${direction * 4}deg) rotateX(-2deg) scale(1.015)`
          : `perspective(1150px) rotateX(-4deg) rotateY(${direction * -2}deg) scale(1.015)`;

      const anim = card.animate(
        [
          {
            opacity: 0,
            transform: startTransform,
          },
          {
            opacity: 1,
            transform: overshootTransform,
            offset: 0.72,
          },
          {
            opacity: 1,
            transform: 'perspective(1150px) rotateY(0deg) rotateX(0deg) translate3d(0px, 0px, 0px) scale(1)',
          },
        ],
        {
          duration: 460,
          delay,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'both',
        }
      );

      anim.finished
        .then(() => {
          if (!cancelled) {
            anim.cancel();
            card.style.backfaceVisibility = '';
            card.style.transformStyle = '';
          }
        })
        .catch(() => {
          // cancelled on exit
        });

      anims.push(anim);
    });

    enterAnimsRef.current = anims;

    return () => {
      cancelled = true;
      anims.forEach((a) => a.cancel());
      enterAnimsRef.current = [];
    };
  }, [direction, reducedMotion]);

  // Individual card Transformer flip-out when leaving tab
  useEffect(() => {
    if (isPresent) return;

    const stage = stageRef.current;
    if (!stage) {
      safeToRemove();
      return;
    }

    enterAnimsRef.current.forEach((a) => a.cancel());
    enterAnimsRef.current = [];

    if (reducedMotion) {
      const anim = stage.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 80,
        fill: 'forwards',
      });
      const fallback = window.setTimeout(safeToRemove, 100);
      anim.finished.finally(() => {
        window.clearTimeout(fallback);
        safeToRemove();
      });
      return () => window.clearTimeout(fallback);
    }

    const cards = collectFlipCards(stage);
    if (cards.length === 0) {
      safeToRemove();
      return;
    }

    let removed = false;
    const finishExit = () => {
      if (!removed) {
        removed = true;
        safeToRemove();
      }
    };

    const anims: Animation[] = cards.map((card, idx) => {
      const endTransform = getTransformerHingeTransform(idx, -direction, 0.92);
      const delay = Math.min(idx * 24, 150);
      return card.animate(
        [
          {
            opacity: 1,
            transform: 'perspective(1150px) rotateY(0deg) rotateX(0deg) translate3d(0px, 0px, 0px) scale(1)',
          },
          {
            opacity: 0,
            transform: endTransform,
          },
        ],
        {
          duration: 210,
          delay,
          easing: 'cubic-bezier(0.55, 0, 0.85, 0.36)',
          fill: 'forwards',
        }
      );
    });

    const safetyTimeout = window.setTimeout(finishExit, 390);
    Promise.allSettled(anims.map((a) => a.finished)).then(() => {
      window.clearTimeout(safetyTimeout);
      finishExit();
    });

    return () => {
      window.clearTimeout(safetyTimeout);
      anims.forEach((a) => a.cancel());
    };
  }, [isPresent, safeToRemove, direction, reducedMotion]);

  return (
    <div ref={stageRef} style={{ perspective: '1400px' }}>
      {children}
    </div>
  );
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

      const computedCardBg = getComputedStyle(card).backgroundColor || 'rgba(255, 255, 255, 0.96)';
      const computedCardBorder = getComputedStyle(card).borderColor || 'rgba(203, 213, 225, 1)';

      // Dissolve card backdrop & border smoothly so only the name glides to the corner
      anims.push(
        card.animate(
          [
            {
              backgroundColor: computedCardBg,
              borderColor: computedCardBorder,
              boxShadow: '0 20px 25px -5px rgba(15, 23, 42, 0.14)',
            },
            {
              backgroundColor: 'rgba(0, 0, 0, 0)',
              borderColor: 'rgba(0, 0, 0, 0)',
              boxShadow: '0 0 0 0 rgba(0, 0, 0, 0)',
            },
          ],
          { duration: 320, fill: 'forwards' }
        )
      );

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
        className="inline-flex items-baseline gap-2.5 px-6 py-3.5 rounded-2xl border border-slate-300 bg-white/95 shadow-xl backdrop-blur-md"
      >
        <span
          ref={prefixRef}
          className="text-lg sm:text-2xl font-medium text-slate-600 whitespace-nowrap"
        >
          Welcome back,
        </span>
        <span
          ref={nameRef}
          className="text-xl sm:text-2xl font-extrabold tracking-tight whitespace-nowrap inline-block"
          style={{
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
    isMunicipalEncoder,
    isMunicipalAssistant,
    isSuperAdmin,
    activeTheme,
    refreshAll,
  } = useIUPOD();
  const prefersReduced = useReducedMotion();
  const navItems = useVisibleNavItems();
  const [currentTab, setCurrentTab] = useState<AppTab>('statistics');
  const [flipDirection, setFlipDirection] = useState<number>(1);
  const [selectedCoupleForCert, setSelectedCoupleForCert] = useState<CoupleRecord | null>(null);

  const handleSelectTab = (nextTab: AppTab) => {
    if (nextTab === currentTab) return;
    const prevIdx = TAB_ORDER.indexOf(currentTab);
    const nextIdx = TAB_ORDER.indexOf(nextTab);
    setFlipDirection(nextIdx >= prevIdx ? 1 : -1);
    setCurrentTab(nextTab);
  };

  // Always start in Dashboard on sign in for every user role
  useEffect(() => {
    if (!currentUser) return;
    setFlipDirection(-1);
    setCurrentTab('statistics');
  }, [currentUser]);

  // Independent Phone Intake & Walk-In Poster QR routing
  const [phoneSession, setPhoneSession] = useState<{
    code?: string;
    party?: 'groom' | 'bride' | null;
    walkInMunicipalityId?: string;
    kioskMode?: boolean;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('intake');
    const party = params.get('party');
    const walkin = params.get('walkin');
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
      const code = params.get('intake');
      const party = params.get('party');
      const walkin = params.get('walkin');
      if (walkin) {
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

  if (phoneSession) {
    return (
      <MobilePhoneIntake
        coupleCode={phoneSession.code}
        initialParty={phoneSession.party ?? null}
        walkInMunicipalityId={phoneSession.walkInMunicipalityId}
        kioskMode={Boolean(phoneSession.kioskMode)}
        onSubmittedCouple={() => {
          refreshAll();
        }}
        onExit={() => {
          setPhoneSession(null);
          if (
            window.location.search.includes('intake=') ||
            window.location.search.includes('walkin=')
          ) {
            window.history.replaceState({}, '', window.location.pathname);
          }
          refreshAll();
        }}
      />
    );
  }

  if (!currentUser) {
    return (
      <AuthPortal
        onLaunchPhoneIntake={(code, party) => {
          setPhoneSession({ code, party: party ?? null });
        }}
      />
    );
  }

  const themeVars = {
    '--theme-page-bg': activeTheme.pageBg,
    '--theme-page-glow': activeTheme.pageGlow,
    '--theme-header-bg': activeTheme.headerBg,
    '--theme-footer-bg': activeTheme.footerBg,
    '--theme-surface': activeTheme.surfaceBg,
    '--theme-surface-alt': activeTheme.surfaceAltBg,
    '--theme-surface-hover': activeTheme.surfaceHoverBg,
    '--theme-border': activeTheme.borderColor,
    '--theme-border-strong': activeTheme.borderStrong,
    '--theme-text-primary': activeTheme.textPrimary,
    '--theme-text-secondary': activeTheme.textSecondary,
    '--theme-text-muted': activeTheme.textMuted,
    '--theme-accent': activeTheme.accent,
    '--theme-accent-hover': activeTheme.accentHover,
    '--theme-accent-soft': activeTheme.accentSoft,
    '--theme-accent-border': activeTheme.accentBorder,
    '--theme-accent-text': activeTheme.accentText,
    '--theme-fluid-from': activeTheme.fluidFrom,
    '--theme-fluid-to': activeTheme.fluidTo,
    '--theme-fluid-glow': activeTheme.fluidGlow,
  } as React.CSSProperties;

  return (
    <div
      className="iupod-themed-shell min-h-screen flex flex-col"
      data-theme-dark={activeTheme.isDark ? 'true' : 'false'}
      style={themeVars}
    >
      <TopNav currentTab={currentTab} onSelectTab={handleSelectTab} navItems={navItems} />

      {welcomeCueId > 0 && (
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

        <main className="flex-1 min-w-0 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 overflow-x-clip">
          <AnimatePresence mode="wait">
            <TransformerPage
              key={currentTab}
              direction={flipDirection}
              reducedMotion={Boolean(prefersReduced)}
            >
              {currentTab === 'statistics' && <StatisticsDashboard />}

              {currentTab === 'form_builder' && isSuperAdmin && (
                <FormBuilder onGoToCouples={() => handleSelectTab('couples')} />
              )}

              {currentTab === 'couples' && (
                <CouplesAndResolver
                  onOpenPhoneSimulator={(code, party, kioskMode) =>
                    setPhoneSession({ code, party: party ?? null, kioskMode })
                  }
                  onOpenCertificate={(couple) => {
                    if (!isViewOnly) {
                      setSelectedCoupleForCert(couple);
                      handleSelectTab('certificates');
                    }
                  }}
                />
              )}

              {currentTab === 'schedules' && <MunicipalScheduler />}

              {currentTab === 'counselors' && <MunicipalCounselors />}

              {currentTab === 'certificates' && !isViewOnly && (
                <CertificateStudio
                  selectedCoupleForCert={selectedCoupleForCert}
                  onClearCoupleForCert={() => setSelectedCoupleForCert(null)}
                />
              )}

              {currentTab === 'assistant_access' && isMunicipalEncoder && (
                <MunicipalAssistantManager />
              )}

              {currentTab === 'facts_almanac' && isSuperAdmin && (
                <SuperAdminAlmanacTab />
              )}

              {currentTab === 'admin_setup' && isSuperAdmin && <SuperAdminConsole />}
            </TransformerPage>
          </AnimatePresence>
        </main>
      </div>

      <footer className="no-print border-t py-5 text-xs transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span className="font-semibold text-slate-700">
            i-UPOD — Iloilo Unified PMOC Online Database
          </span>
          <span>Province of Iloilo · Multi-Municipality Platform</span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <IUPODProvider>
      <MainShell />
    </IUPODProvider>
  );
}
