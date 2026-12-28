import React, { useEffect, useMemo, useRef, useState } from 'react';
import { IupodOfficialLogo } from './IupodOfficialLogo';
import { isSafeImageUrl } from '../utils/pmocUtils';

export interface LogoOriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface LoginCardFlipTransitionProps {
  originRect: LogoOriginRect;
  superAdminIconUrl?: string;
  targetDarkSurface?: boolean;
  reducedMotion: boolean;
  /** Called once the translucent backdrop is active so the live dashboard can mount behind it. */
  onBackdropCovered: () => void;
  /** Called right after the logo lands on the upper-left header and the translucent backdrop finishes clearing. */
  onComplete: () => void;
}

interface SectorCell {
  id: string;
  row: number;
  col: number;
  waveIndex: number;
  bgPosX: string;
  bgPosY: string;
}

const VEIL_FADE_IN_MS = 320;
const MOUNT_DASHBOARD_AT_MS = 220;
const LOGO_TO_CENTER_MS = 860;
const CENTER_HOLD_MS = 2000;
const LOGO_RETURN_MS = 1120;
const VEIL_CLEAR_MS = 1380;
const CARD_FLIP_DURATION_MS = 760;
const CARD_WAVE_STEP_MS = 55;
const CARD_ROW_MICRO_STEP_MS = 16;
const DASHBOARD_CARD_FLIP_MS = 1140;
const DASHBOARD_CARD_STAGGER_MS = 135;

function collectLiveDashboardCards(): HTMLElement[] {
  if (typeof document === 'undefined') return [];
  const root =
    document.querySelector<HTMLElement>('.dashboard-print-area') ||
    document.querySelector<HTMLElement>('main');
  if (!root) return [];

  const collected: HTMLElement[] = [];
  const pushIfVisible = (el: HTMLElement) => {
    if (collected.includes(el)) return;
    if (el.classList.contains('hidden')) return;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 30) return;
    collected.push(el);
  };

  // Capture top-level banner + layout grids (map card, KPI card, charts, calendar, tables)
  for (const child of Array.from(root.children)) {
    if (!(child instanceof HTMLElement)) continue;
    const isGridWrapper =
      child.className.includes('grid') &&
      !child.className.includes('bg-white') &&
      !child.className.includes('border');

    if (isGridWrapper) {
      for (const col of Array.from(child.children)) {
        if (!(col instanceof HTMLElement)) continue;
        const isColumnStack =
          !col.className.includes('chart-print-card') &&
          !col.className.includes('bg-white') &&
          !col.className.includes('border') &&
          col.children.length > 0;
        if (isColumnStack) {
          for (const nested of Array.from(col.children)) {
            if (nested instanceof HTMLElement) pushIfVisible(nested);
          }
        } else {
          pushIfVisible(col);
        }
      }
    } else {
      pushIfVisible(child);
    }
  }

  // Fallback: ensure any .chart-print-card (including the Iloilo map card) is included
  root.querySelectorAll<HTMLElement>('.chart-print-card').forEach((card) => {
    const alreadyCovered = collected.some((existing) => existing === card || existing.contains(card));
    if (!alreadyCovered) pushIfVisible(card);
  });

  return collected.slice(0, 14);
}

export const LoginCardFlipTransition: React.FC<LoginCardFlipTransitionProps> = ({
  originRect,
  superAdminIconUrl,
  targetDarkSurface = false,
  reducedMotion,
  onBackdropCovered,
  onComplete,
}) => {
  const [gridDims] = useState(() => {
    const isNarrow = typeof window !== 'undefined' && window.innerWidth < 768;
    return isNarrow ? { cols: 4, rows: 5 } : { cols: 6, rows: 4 };
  });

  const [phase, setPhase] = useState<'entering' | 'holding' | 'returning'>('entering');

  const veilRef = useRef<HTMLDivElement | null>(null);
  const logoWrapRef = useRef<HTMLDivElement | null>(null);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const sheenRefs = useRef<(HTMLDivElement | null)[]>([]);

  const onBackdropCoveredRef = useRef(onBackdropCovered);
  const onCompleteRef = useRef(onComplete);
  onBackdropCoveredRef.current = onBackdropCovered;
  onCompleteRef.current = onComplete;

  const hasCustomIcon = isSafeImageUrl(superAdminIconUrl);

  const sectors = useMemo<SectorCell[]>(() => {
    const list: SectorCell[] = [];
    const { cols, rows } = gridDims;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const bgPosX = cols > 1 ? `${(col / (cols - 1)) * 100}%` : '50%';
        const bgPosY = rows > 1 ? `${(row / (rows - 1)) * 100}%` : '50%';
        list.push({
          id: `sector-${row}-${col}`,
          row,
          col,
          waveIndex: col + row,
          bgPosX,
          bgPosY,
        });
      }
    }
    return list;
  }, [gridDims]);

  // Size the center logo to fill almost the entire screen while laying out the SVG at native 1:1 high-res pixels
  const layoutMetrics = useMemo(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const safeWidth = Math.max(originRect.width, 110);
    const safeHeight = Math.max(originRect.height, 36);

    const widthRatio = vw < 640 ? 0.92 : 0.88;
    const heightRatio = vh < 640 ? 0.66 : 0.7;
    const targetMaxWidth = Math.min(vw * widthRatio, 1850);
    const targetMaxHeight = Math.min(vh * heightRatio, 760);

    const maxByWidth = targetMaxWidth / safeWidth;
    const maxByHeight = targetMaxHeight / safeHeight;
    const growScale = Math.max(1.8, Math.min(12, maxByWidth, maxByHeight));

    const originCenterX = originRect.left + originRect.width / 2;
    const originCenterY = originRect.top + originRect.height / 2;
    const hiResWidth = originRect.width * growScale;
    const hiResHeight = originRect.height * growScale;

    return {
      vw,
      vh,
      growScale,
      startScale: 1 / growScale,
      originCenterX,
      originCenterY,
      dxToCenter: vw / 2 - originCenterX,
      dyToCenter: vh / 2 - originCenterY,
      hiResWidth,
      hiResHeight,
      hiResLeft: originCenterX - hiResWidth / 2,
      hiResTop: originCenterY - hiResHeight / 2,
    };
  }, [originRect]);

  useEffect(() => {
    let cancelled = false;
    const timers: number[] = [];
    const runningAnims: Animation[] = [];
    const restoreCallbacks: Array<() => void> = [];

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(() => resolve(), ms);
        timers.push(id);
      });

    const waitFrame = () =>
      new Promise<void>((resolve) => {
        const rafId = window.requestAnimationFrame(() => resolve());
        timers.push(
          window.setTimeout(() => {
            window.cancelAnimationFrame(rafId);
            resolve();
          }, 50)
        );
      });

    const track = (anim: Animation) => {
      runningAnims.push(anim);
      return anim;
    };

    const launchLiveDashboardCardFlips = async () => {
      // Wait for React to commit the authenticated dashboard (including the Iloilo Map & stat cards)
      let dashboardCards: HTMLElement[] = [];
      for (let attempt = 0; attempt < 10 && !cancelled; attempt++) {
        await waitFrame();
        dashboardCards = collectLiveDashboardCards();
        if (dashboardCards.length > 0) break;
        await wait(24);
      }
      if (cancelled || dashboardCards.length === 0) return;

      const styledParents = new Map<HTMLElement, string>();
      dashboardCards.forEach((cardEl, idx) => {
        const parent = cardEl.parentElement;
        if (parent && !styledParents.has(parent)) {
          styledParents.set(parent, parent.style.perspective);
          parent.style.perspective = '1400px';
          restoreCallbacks.push(() => {
            parent.style.perspective = styledParents.get(parent) ?? '';
          });
        }

        const prevOrigin = cardEl.style.transformOrigin;
        const prevStyle = cardEl.style.transformStyle;
        const prevWillChange = cardEl.style.willChange;

        cardEl.style.transformOrigin = 'center center';
        cardEl.style.transformStyle = 'preserve-3d';
        cardEl.style.willChange = 'transform, opacity';

        restoreCallbacks.push(() => {
          cardEl.style.transformOrigin = prevOrigin;
          cardEl.style.transformStyle = prevStyle;
          cardEl.style.willChange = prevWillChange;
        });

        // Staggered 3D card-flip wave across the map, KPI cards, and charts behind the translucent veil
        const flipDelay = 420 + idx * DASHBOARD_CARD_STAGGER_MS;
        const flipAnim = track(
          cardEl.animate(
            [
              {
                offset: 0,
                opacity: 0.14,
                transform: 'perspective(1400px) rotateY(-168deg) rotateX(6deg) scale(0.86)',
              },
              {
                offset: 0.34,
                opacity: 0.72,
                transform: 'perspective(1400px) rotateY(-88deg) rotateX(4deg) scale(0.92)',
              },
              {
                offset: 0.76,
                opacity: 1,
                transform: 'perspective(1400px) rotateY(8deg) rotateX(-1deg) scale(1.012)',
              },
              {
                offset: 1,
                opacity: 1,
                transform: 'perspective(1400px) rotateY(0deg) rotateX(0deg) scale(1)',
              },
            ],
            {
              duration: DASHBOARD_CARD_FLIP_MS,
              delay: flipDelay,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'both',
            }
          )
        );

        flipAnim.finished
          .then(() => {
            if (!cancelled) {
              flipAnim.cancel();
              cardEl.style.transformOrigin = prevOrigin;
              cardEl.style.transformStyle = prevStyle;
              cardEl.style.willChange = prevWillChange;
            }
          })
          .catch(() => {});
      });
    };

    const runSequence = async () => {
      if (reducedMotion) {
        onBackdropCoveredRef.current();
        await wait(420);
        if (!cancelled) onCompleteRef.current();
        return;
      }

      const veilEl = veilRef.current;
      const logoEl = logoWrapRef.current;
      const haloEl = haloRef.current;
      const cards = cardRefs.current.filter((el): el is HTMLDivElement => Boolean(el));
      const sheens = sheenRefs.current;

      if (!logoEl) {
        onBackdropCoveredRef.current();
        if (!cancelled) onCompleteRef.current();
        return;
      }

      const {
        growScale,
        startScale,
        originCenterX,
        originCenterY,
        dxToCenter,
        dyToCenter,
      } = layoutMetrics;

      // 1) Fade in the translucent frosted glass backdrop so the flipping dashboard stays visible behind it
      if (veilEl) {
        veilEl.style.willChange = 'opacity, backdrop-filter';
        track(
          veilEl.animate(
            [
              {
                opacity: 0,
                backdropFilter: 'blur(0px) saturate(1)',
              },
              {
                opacity: 1,
                backdropFilter: 'blur(5.5px) saturate(1.16)',
              },
            ],
            {
              duration: VEIL_FADE_IN_MS,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'forwards',
            }
          )
        );
      }

      // Materialize translucent glass sector panes smoothly
      cards.forEach((cardEl, idx) => {
        const cell = sectors[idx];
        const delay = cell ? cell.waveIndex * 18 : 0;
        cardEl.style.willChange = 'transform, opacity';
        track(
          cardEl.animate(
            [
              { opacity: 0, transform: 'rotateY(16deg) scale(0.95)' },
              { opacity: 1, transform: 'rotateY(0deg) scale(1)' },
            ],
            {
              duration: VEIL_FADE_IN_MS + 60,
              delay,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'forwards',
            }
          )
        );
      });

      // 2) Fly upper-left logo to center, growing to almost full screen at native 1:1 high-res vector quality
      logoEl.style.willChange = 'transform, filter';
      const flyToCenterAnim = track(
        logoEl.animate(
          [
            {
              offset: 0,
              transform: `translate3d(0px, 0px, 0px) scale(${startScale})`,
              filter: 'drop-shadow(0 2px 6px rgba(15, 23, 42, 0.08))',
            },
            {
              offset: 0.72,
              transform: `translate3d(${dxToCenter * 0.96}px, ${dyToCenter * 0.96}px, 0px) scale(1.016)`,
              filter: 'drop-shadow(0 24px 48px rgba(15, 23, 42, 0.22))',
            },
            {
              offset: 1,
              transform: `translate3d(${dxToCenter}px, ${dyToCenter}px, 0px) scale(1)`,
              filter: 'drop-shadow(0 20px 42px rgba(15, 23, 42, 0.18))',
            },
          ],
          {
            duration: LOGO_TO_CENTER_MS,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'forwards',
          }
        )
      );

      if (haloEl) {
        track(
          haloEl.animate(
            [
              { opacity: 0, transform: 'translate3d(-50%, -50%, 0) scale(0.68)' },
              { opacity: 1, transform: 'translate3d(-50%, -50%, 0) scale(1)' },
            ],
            {
              duration: LOGO_TO_CENTER_MS,
              delay: 120,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'forwards',
            }
          )
        );
      }

      // Mount the live authenticated dashboard behind the translucent frosted backdrop & kick off 3D card flips on the map + cards
      await wait(MOUNT_DASHBOARD_AT_MS);
      if (cancelled) return;
      onBackdropCoveredRef.current();
      void launchLiveDashboardCardFlips();

      // Wait until the giant logo settles at viewport center
      await flyToCenterAnim.finished.catch(() => {});
      if (cancelled) return;

      // 3) Center Hold — 2.0 seconds at almost-full-screen native vector crispness while map & dashboard cards flip behind the translucent glass
      setPhase('holding');
      const holdLogoAnim = track(
        logoEl.animate(
          [
            {
              offset: 0,
              transform: `translate3d(${dxToCenter}px, ${dyToCenter}px, 0px) scale(1)`,
              filter: 'drop-shadow(0 20px 42px rgba(15, 23, 42, 0.18))',
            },
            {
              offset: 0.5,
              transform: `translate3d(${dxToCenter}px, ${dyToCenter - 5}px, 0px) scale(1.015)`,
              filter:
                'drop-shadow(0 26px 56px rgba(13, 148, 136, 0.24)) drop-shadow(0 0 28px rgba(245, 158, 11, 0.18))',
            },
            {
              offset: 1,
              transform: `translate3d(${dxToCenter}px, ${dyToCenter}px, 0px) scale(1)`,
              filter: 'drop-shadow(0 20px 42px rgba(15, 23, 42, 0.18))',
            },
          ],
          {
            duration: CENTER_HOLD_MS,
            easing: 'ease-in-out',
            fill: 'forwards',
          }
        )
      );

      if (haloEl) {
        track(
          haloEl.animate(
            [
              { opacity: 0.92, transform: 'translate3d(-50%, -50%, 0) scale(1)' },
              { opacity: 1, transform: 'translate3d(-50%, -50%, 0) scale(1.08)' },
              { opacity: 0.9, transform: 'translate3d(-50%, -50%, 0) scale(1)' },
            ],
            {
              duration: CENTER_HOLD_MS,
              easing: 'ease-in-out',
              fill: 'forwards',
            }
          )
        );
      }

      await Promise.race([holdLogoAnim.finished.catch(() => {}), wait(CENTER_HOLD_MS)]);
      if (cancelled) return;

      // 4) Return to upper-left header + Translucent glass slowly becomes clearer + Sector cards flip open
      setPhase('returning');

      const dashboardLogoEl = document.querySelector<HTMLElement>(
        '[data-iupod-header-logo="dashboard"]'
      );
      const targetRect = dashboardLogoEl
        ? dashboardLogoEl.getBoundingClientRect()
        : originRect;

      const targetCenterX = targetRect.left + targetRect.width / 2;
      const targetCenterY = targetRect.top + targetRect.height / 2;
      const dxTarget = targetCenterX - originCenterX;
      const dyTarget = targetCenterY - originCenterY;
      const targetHeaderScale =
        originRect.height > 0 && targetRect.height > 0
          ? targetRect.height / originRect.height
          : 1;
      const endScale = targetHeaderScale / growScale;

      const returnAnims: Animation[] = [];

      // Slowly clear the translucent frosted glass backdrop as the logo returns to the upper-left corner
      if (veilEl) {
        returnAnims.push(
          track(
            veilEl.animate(
              [
                {
                  offset: 0,
                  opacity: 1,
                  backdropFilter: 'blur(5.5px) saturate(1.16)',
                },
                {
                  offset: 0.45,
                  opacity: 0.58,
                  backdropFilter: 'blur(3px) saturate(1.08)',
                },
                {
                  offset: 0.82,
                  opacity: 0.16,
                  backdropFilter: 'blur(1px) saturate(1.02)',
                },
                {
                  offset: 1,
                  opacity: 0,
                  backdropFilter: 'blur(0px) saturate(1)',
                },
              ],
              {
                duration: VEIL_CLEAR_MS,
                easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
                fill: 'forwards',
              }
            )
          )
        );
      }

      // Gently dissolve the center spotlight aura
      if (haloEl) {
        returnAnims.push(
          track(
            haloEl.animate(
              [
                { opacity: 0.9, transform: 'translate3d(-50%, -50%, 0) scale(1)' },
                { opacity: 0, transform: 'translate3d(-50%, -50%, 0) scale(0.76)' },
              ],
              {
                duration: 620,
                easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
                fill: 'forwards',
              }
            )
          )
        );
      }

      // Glide giant logo smoothly back to the upper-left dashboard header slot
      returnAnims.push(
        track(
          logoEl.animate(
            [
              {
                offset: 0,
                transform: `translate3d(${dxToCenter}px, ${dyToCenter}px, 0px) scale(1)`,
                filter: 'drop-shadow(0 20px 42px rgba(15, 23, 42, 0.18))',
              },
              {
                offset: 0.48,
                transform: `translate3d(${dxToCenter * 0.42 + dxTarget * 0.58}px, ${dyToCenter * 0.34 + dyTarget * 0.66}px, 0px) scale(${(1 + endScale) * 0.48})`,
                filter: 'drop-shadow(0 12px 24px rgba(15, 23, 42, 0.12))',
              },
              {
                offset: 1,
                transform: `translate3d(${dxTarget}px, ${dyTarget}px, 0px) scale(${endScale})`,
                filter: 'drop-shadow(0 0px 0px rgba(15, 23, 42, 0))',
              },
            ],
            {
              duration: LOGO_RETURN_MS,
              easing: 'cubic-bezier(0.26, 0.82, 0.22, 1)',
              fill: 'forwards',
            }
          )
        )
      );

      // Flip the translucent glass sector tiles away sector-by-sector like physical cards
      let maxReturnEndMs = Math.max(LOGO_RETURN_MS, VEIL_CLEAR_MS);
      cards.forEach((cardEl, idx) => {
        const cell = sectors[idx];
        if (!cell) return;
        const cardDelay =
          cell.waveIndex * CARD_WAVE_STEP_MS + cell.row * CARD_ROW_MICRO_STEP_MS;
        maxReturnEndMs = Math.max(maxReturnEndMs, cardDelay + CARD_FLIP_DURATION_MS);

        returnAnims.push(
          track(
            cardEl.animate(
              [
                {
                  offset: 0,
                  transform: 'rotateY(0deg) rotateX(0deg) scale(1)',
                  opacity: 1,
                },
                {
                  offset: 0.26,
                  transform: 'rotateY(34deg) rotateX(4deg) scale(0.955)',
                  opacity: 0.95,
                },
                {
                  offset: 0.6,
                  transform: 'rotateY(110deg) rotateX(5deg) scale(0.905)',
                  opacity: 0.65,
                },
                {
                  offset: 0.86,
                  transform: 'rotateY(160deg) rotateX(2deg) scale(0.87)',
                  opacity: 0.18,
                },
                {
                  offset: 1,
                  transform: 'rotateY(180deg) rotateX(0deg) scale(0.84)',
                  opacity: 0,
                },
              ],
              {
                duration: CARD_FLIP_DURATION_MS,
                delay: cardDelay,
                easing: 'cubic-bezier(0.45, 0.05, 0.25, 1)',
                fill: 'forwards',
              }
            )
          )
        );

        const sheenEl = sheens[idx];
        if (sheenEl) {
          returnAnims.push(
            track(
              sheenEl.animate(
                [
                  { opacity: 0, transform: 'translateX(-110%) skewX(-18deg)' },
                  { opacity: 0.72, transform: 'translateX(12%) skewX(-18deg)', offset: 0.42 },
                  { opacity: 0, transform: 'translateX(125%) skewX(-18deg)' },
                ],
                {
                  duration: Math.round(CARD_FLIP_DURATION_MS * 0.72),
                  delay: cardDelay,
                  easing: 'ease-out',
                  fill: 'forwards',
                }
              )
            )
          );
        }
      });

      await Promise.race([
        Promise.allSettled(returnAnims.map((a) => a.finished)),
        wait(maxReturnEndMs + 90),
      ]);

      if (!cancelled) {
        onCompleteRef.current();
      }
    };

    void runSequence();

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
      runningAnims.forEach((anim) => anim.cancel());
      restoreCallbacks.forEach((restore) => restore());
    };
  }, [gridDims, layoutMetrics, originRect, reducedMotion, sectors]);

  const iconDisplaySize = 36 * layoutMetrics.growScale;

  const veilBackground = targetDarkSurface
    ? 'radial-gradient(circle at 50% 50%, rgba(15, 23, 42, 0.62) 0%, rgba(15, 23, 42, 0.44) 52%, rgba(2, 6, 23, 0.34) 100%)'
    : 'radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.6) 0%, rgba(248, 250, 252, 0.42) 52%, rgba(226, 232, 240, 0.32) 100%)';

  const sectorFrontBackground = targetDarkSurface
    ? 'radial-gradient(circle at 22% 18%, rgba(20, 184, 166, 0.14), transparent 50%), radial-gradient(circle at 82% 80%, rgba(245, 158, 11, 0.12), transparent 52%), linear-gradient(135deg, rgba(15, 23, 42, 0.28) 0%, rgba(30, 41, 59, 0.22) 55%, rgba(15, 23, 42, 0.26) 100%)'
    : 'radial-gradient(circle at 22% 18%, rgba(20, 184, 166, 0.12), transparent 50%), radial-gradient(circle at 82% 80%, rgba(245, 158, 11, 0.12), transparent 52%), linear-gradient(135deg, rgba(255, 255, 255, 0.28) 0%, rgba(241, 245, 249, 0.22) 55%, rgba(238, 246, 246, 0.26) 100%)';

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[120] overflow-hidden select-none"
      style={{
        pointerEvents: phase === 'returning' ? 'none' : 'auto',
      }}
    >
      {/* Translucent frosted glass backdrop so the flipping map & dashboard cards remain visible behind the logo and slowly clear on return */}
      <div
        ref={veilRef}
        className="absolute inset-0 pointer-events-none"
        style={{
          opacity: reducedMotion ? 0.85 : 0,
          background: veilBackground,
          backdropFilter: reducedMotion ? 'blur(4px)' : 'blur(0px)',
          WebkitBackdropFilter: reducedMotion ? 'blur(4px)' : 'blur(0px)',
        }}
      />

      {/* Sector-by-sector translucent 3D glass card grid flipping open to reveal the crisp dashboard */}
      <div
        className="absolute inset-0 grid pointer-events-none"
        style={{
          gridTemplateColumns: `repeat(${gridDims.cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${gridDims.rows}, minmax(0, 1fr))`,
        }}
      >
        {sectors.map((cell, idx) => (
          <div
            key={cell.id}
            className="relative w-full h-full"
            style={{
              perspective: '1200px',
              perspectiveOrigin: '50% 50%',
            }}
          >
            {/* Flippable 3D translucent glass card wrapper */}
            <div
              ref={(el) => {
                cardRefs.current[idx] = el;
              }}
              className="relative w-full h-full"
              style={{
                opacity: reducedMotion ? 0.5 : 0,
                transformStyle: 'preserve-3d',
                transformOrigin: 'center center',
              }}
            >
              {/* Translucent Front Face */}
              <div
                className="absolute inset-0 overflow-hidden"
                style={{
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  backgroundImage: sectorFrontBackground,
                  backgroundSize: `${gridDims.cols * 100}% ${gridDims.rows * 100}%`,
                  backgroundPosition: `${cell.bgPosX} ${cell.bgPosY}`,
                  boxShadow: targetDarkSurface
                    ? 'inset 0 0 0 1px rgba(148, 163, 184, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.14)'
                    : 'inset 0 0 0 1px rgba(148, 163, 184, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.65)',
                }}
              >
                {/* Specular glass light sweep during the 3D flip */}
                <div
                  ref={(el) => {
                    sheenRefs.current[idx] = el;
                  }}
                  className="absolute inset-y-0 w-2/3 pointer-events-none"
                  style={{
                    opacity: 0,
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.68) 50%, rgba(254,243,199,0.28) 78%, rgba(255,255,255,0) 100%)',
                  }}
                />
              </div>

              {/* Translucent Back Face (brief iridescent edge glint past 90deg) */}
              <div
                className="absolute inset-0"
                style={{
                  transform: 'rotateY(180deg)',
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  background:
                    'linear-gradient(135deg, rgba(204, 251, 241, 0.42) 0%, rgba(254, 243, 199, 0.36) 55%, rgba(226, 232, 240, 0.34) 100%)',
                  boxShadow: 'inset 0 0 0 1px rgba(20, 184, 166, 0.26)',
                }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Soft luminous ambient spotlight behind the almost-full-screen logo for crisp legibility over the flipping map */}
      {!reducedMotion && (
        <div
          ref={haloRef}
          className="fixed left-1/2 top-1/2 pointer-events-none rounded-full"
          style={{
            width: 'min(1180px, 96vw)',
            height: 'min(640px, 78vh)',
            opacity: 0,
            transform: 'translate3d(-50%, -50%, 0) scale(0.68)',
            background: targetDarkSurface
              ? 'radial-gradient(ellipse at center, rgba(15, 23, 42, 0.72) 0%, rgba(13, 148, 136, 0.2) 44%, rgba(15, 23, 42, 0) 74%)'
              : 'radial-gradient(ellipse at center, rgba(255, 255, 255, 0.78) 0%, rgba(204, 251, 241, 0.28) 44%, rgba(255, 255, 255, 0) 74%)',
            filter: 'blur(18px)',
          }}
        />
      )}

      {/* Flying upper-left brand logo laid out at almost-full-screen native vector size so zero pixelation occurs */}
      <div
        ref={logoWrapRef}
        className="fixed flex items-center justify-center whitespace-nowrap pointer-events-none"
        style={{
          left: `${layoutMetrics.hiResLeft}px`,
          top: `${layoutMetrics.hiResTop}px`,
          width: `${layoutMetrics.hiResWidth}px`,
          height: `${layoutMetrics.hiResHeight}px`,
          gap: `${(10 * layoutMetrics.growScale).toFixed(2)}px`,
          transformOrigin: 'center center',
          transform: `translate3d(0px, 0px, 0px) scale(${layoutMetrics.startScale})`,
        }}
      >
        {hasCustomIcon && (
          <img
            src={superAdminIconUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="object-contain bg-white border border-slate-200 shrink-0"
            style={{
              width: `${iconDisplaySize.toFixed(2)}px`,
              height: `${iconDisplaySize.toFixed(2)}px`,
              borderRadius: `${Math.round(8 * layoutMetrics.growScale)}px`,
              padding: `${Math.round(2 * layoutMetrics.growScale)}px`,
              borderWidth: `${Math.max(1, Math.round(layoutMetrics.growScale))}px`,
            }}
          />
        )}
        <IupodOfficialLogo
          variant="full"
          darkSurface={targetDarkSurface}
          className="h-full w-auto shrink-0"
        />
      </div>
    </div>
  );
};

