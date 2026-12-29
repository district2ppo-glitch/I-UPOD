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

// Smooth, crisp 60fps timing curve (pure GPU transform + opacity, zero React re-renders mid-flight)
const VEIL_FADE_IN_MS = 280;
const MOUNT_DASHBOARD_AT_MS = 200;
const LOGO_TO_CENTER_MS = 760;
const CENTER_HOLD_MS = 1450;
const LOGO_RETURN_MS = 920;
const VEIL_CLEAR_MS = 1040;
const CARD_FLIP_DURATION_MS = 640;
const CARD_WAVE_STEP_MS = 52;
const CARD_ROW_MICRO_STEP_MS = 14;
const DASHBOARD_CARD_REVEAL_MS = 760;
const DASHBOARD_CARD_STAGGER_MS = 70;

function collectVisibleDashboardCards(): HTMLElement[] {
  if (typeof document === 'undefined') return [];
  const root =
    document.querySelector<HTMLElement>('.dashboard-print-area') ||
    document.querySelector<HTMLElement>('main');
  if (!root) return [];

  const vh = window.innerHeight || 900;
  const collected: HTMLElement[] = [];
  const pushIfAboveFold = (el: HTMLElement) => {
    if (collected.includes(el)) return;
    if (el.classList.contains('hidden')) return;
    const rect = el.getBoundingClientRect();
    // Only animate above-the-fold cards so GPU never wastes fill-rate on offscreen elements
    if (rect.width < 40 || rect.height < 30 || rect.top > vh + 120) return;
    collected.push(el);
  };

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
            if (nested instanceof HTMLElement) pushIfAboveFold(nested);
          }
        } else {
          pushIfAboveFold(col);
        }
      }
    } else {
      pushIfAboveFold(child);
    }
  }

  return collected.slice(0, 8);
}

export const LoginCardFlipTransition: React.FC<LoginCardFlipTransitionProps> = ({
  originRect,
  superAdminIconUrl,
  targetDarkSurface = false,
  reducedMotion,
  onBackdropCovered,
  onComplete,
}) => {
  // Compact 4x3 desktop / 3x4 mobile sector grid (12 GPU layers instead of 24+48) for locked 60fps
  const [gridDims] = useState(() => {
    const isNarrow = typeof window !== 'undefined' && window.innerWidth < 768;
    return isNarrow ? { cols: 3, rows: 4 } : { cols: 4, rows: 3 };
  });

  const rootRef = useRef<HTMLDivElement | null>(null);
  const veilRef = useRef<HTMLDivElement | null>(null);
  const sheenSweepRef = useRef<HTMLDivElement | null>(null);
  const logoWrapRef = useRef<HTMLDivElement | null>(null);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);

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

  // Size the center logo at native 1:1 high-res vector pixels and animate strictly via GPU transform
  const layoutMetrics = useMemo(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const safeWidth = Math.max(originRect.width, 110);
    const safeHeight = Math.max(originRect.height, 36);

    const widthRatio = vw < 640 ? 0.9 : 0.84;
    const heightRatio = vh < 640 ? 0.62 : 0.66;
    const targetMaxWidth = Math.min(vw * widthRatio, 1480);
    const targetMaxHeight = Math.min(vh * heightRatio, 620);

    const maxByWidth = targetMaxWidth / safeWidth;
    const maxByHeight = targetMaxHeight / safeHeight;
    const growScale = Math.max(1.8, Math.min(10, maxByWidth, maxByHeight));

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

    const nextFrame = () =>
      new Promise<void>((resolve) => {
        const rafId = window.requestAnimationFrame(() => resolve());
        timers.push(
          window.setTimeout(() => {
            window.cancelAnimationFrame(rafId);
            resolve();
          }, 40)
        );
      });

    const track = (anim: Animation) => {
      runningAnims.push(anim);
      return anim;
    };

    const launchLiveDashboardCardReveal = async () => {
      let dashboardCards: HTMLElement[] = [];
      for (let attempt = 0; attempt < 8 && !cancelled; attempt++) {
        await nextFrame();
        dashboardCards = collectVisibleDashboardCards();
        if (dashboardCards.length > 0) break;
        await wait(20);
      }
      if (cancelled || dashboardCards.length === 0) return;

      // Batch style writes before starting animations (zero read/write layout thrashing)
      dashboardCards.forEach((cardEl, idx) => {
        const prevWillChange = cardEl.style.willChange;
        cardEl.style.willChange = 'transform, opacity';
        restoreCallbacks.push(() => {
          cardEl.style.willChange = prevWillChange;
        });

        const revealDelay = 260 + idx * DASHBOARD_CARD_STAGGER_MS;
        const anim = track(
          cardEl.animate(
            [
              {
                offset: 0,
                opacity: 0.15,
                transform: 'translate3d(0px, 26px, 0px) scale(0.955)',
              },
              {
                offset: 0.72,
                opacity: 1,
                transform: 'translate3d(0px, -2px, 0px) scale(1.005)',
              },
              {
                offset: 1,
                opacity: 1,
                transform: 'translate3d(0px, 0px, 0px) scale(1)',
              },
            ],
            {
              duration: DASHBOARD_CARD_REVEAL_MS,
              delay: revealDelay,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'both',
            }
          )
        );

        anim.finished
          .then(() => {
            if (!cancelled) {
              anim.cancel();
              cardEl.style.willChange = prevWillChange;
            }
          })
          .catch(() => {});
      });
    };

    const runSequence = async () => {
      if (reducedMotion) {
        onBackdropCoveredRef.current();
        await wait(320);
        if (!cancelled) onCompleteRef.current();
        return;
      }

      const veilEl = veilRef.current;
      const logoEl = logoWrapRef.current;
      const haloEl = haloRef.current;
      const sheenEl = sheenSweepRef.current;
      const cards = cardRefs.current.filter((el): el is HTMLDivElement => Boolean(el));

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

      // Sync to compositor frame boundary before launching animations
      await nextFrame();
      if (cancelled) return;

      // 1) Fade in translucent glass backdrop (PURE GPU opacity — zero per-frame backdrop-filter blur!)
      if (veilEl) {
        track(
          veilEl.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: VEIL_FADE_IN_MS,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'forwards',
          })
        );
      }

      // Materialize translucent 3D glass sector panes smoothly (pure GPU transform + opacity)
      cards.forEach((cardEl, idx) => {
        const cell = sectors[idx];
        const delay = cell ? cell.waveIndex * 16 : 0;
        track(
          cardEl.animate(
            [
              { opacity: 0, transform: 'rotateY(14deg) scale(0.96) translateZ(0)' },
              { opacity: 1, transform: 'rotateY(0deg) scale(1) translateZ(0)' },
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

      // 2) Fly upper-left logo to center (PURE GPU transform only — zero animated drop-shadow rasterization!)
      const flyToCenterAnim = track(
        logoEl.animate(
          [
            {
              offset: 0,
              transform: `translate3d(0px, 0px, 0px) scale(${startScale})`,
            },
            {
              offset: 0.74,
              transform: `translate3d(${(dxToCenter * 0.97).toFixed(2)}px, ${(dyToCenter * 0.97).toFixed(2)}px, 0px) scale(1.018)`,
            },
            {
              offset: 1,
              transform: `translate3d(${dxToCenter.toFixed(2)}px, ${dyToCenter.toFixed(2)}px, 0px) scale(1)`,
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
              { opacity: 0, transform: 'translate3d(-50%, -50%, 0) scale(0.72)' },
              { opacity: 1, transform: 'translate3d(-50%, -50%, 0) scale(1)' },
            ],
            {
              duration: LOGO_TO_CENTER_MS,
              delay: 80,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'forwards',
            }
          )
        );
      }

      // Mount live dashboard behind the translucent glass & launch smooth GPU card reveal
      await wait(MOUNT_DASHBOARD_AT_MS);
      if (cancelled) return;
      onBackdropCoveredRef.current();
      void launchLiveDashboardCardReveal();

      await flyToCenterAnim.finished.catch(() => {});
      if (cancelled) return;

      // 3) Smooth floating center hold (pure GPU transform + halo pulse, zero React state update!)
      const holdLogoAnim = track(
        logoEl.animate(
          [
            {
              offset: 0,
              transform: `translate3d(${dxToCenter.toFixed(2)}px, ${dyToCenter.toFixed(2)}px, 0px) scale(1)`,
            },
            {
              offset: 0.5,
              transform: `translate3d(${dxToCenter.toFixed(2)}px, ${(dyToCenter - 5).toFixed(2)}px, 0px) scale(1.016)`,
            },
            {
              offset: 1,
              transform: `translate3d(${dxToCenter.toFixed(2)}px, ${dyToCenter.toFixed(2)}px, 0px) scale(1)`,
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
              { opacity: 1, transform: 'translate3d(-50%, -50%, 0) scale(1.07)' },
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

      // 4) Measure target header logo in one clean frame, release pointer events directly on DOM (zero React re-render!)
      await nextFrame();
      if (cancelled) return;

      if (rootRef.current) {
        rootRef.current.style.pointerEvents = 'none';
      }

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

      // Smoothly clear translucent backdrop via GPU opacity
      if (veilEl) {
        returnAnims.push(
          track(
            veilEl.animate(
              [
                { offset: 0, opacity: 1 },
                { offset: 0.52, opacity: 0.45 },
                { offset: 1, opacity: 0 },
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

      // Single unified specular light sweep across the flipping glass wave (1 GPU layer instead of 24!)
      if (sheenEl) {
        returnAnims.push(
          track(
            sheenEl.animate(
              [
                { opacity: 0, transform: 'translate3d(-120%, 0, 0) skewX(-18deg)' },
                { opacity: 0.55, transform: 'translate3d(15%, 0, 0) skewX(-18deg)', offset: 0.45 },
                { opacity: 0, transform: 'translate3d(140%, 0, 0) skewX(-18deg)' },
              ],
              {
                duration: 820,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                fill: 'forwards',
              }
            )
          )
        );
      }

      if (haloEl) {
        returnAnims.push(
          track(
            haloEl.animate(
              [
                { opacity: 0.9, transform: 'translate3d(-50%, -50%, 0) scale(1)' },
                { opacity: 0, transform: 'translate3d(-50%, -50%, 0) scale(0.74)' },
              ],
              {
                duration: 540,
                easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
                fill: 'forwards',
              }
            )
          )
        );
      }

      // Glide logo cleanly into the upper-left dashboard header slot (pure GPU transform)
      returnAnims.push(
        track(
          logoEl.animate(
            [
              {
                offset: 0,
                transform: `translate3d(${dxToCenter.toFixed(2)}px, ${dyToCenter.toFixed(2)}px, 0px) scale(1)`,
              },
              {
                offset: 0.48,
                transform: `translate3d(${(dxToCenter * 0.4 + dxTarget * 0.6).toFixed(2)}px, ${(dyToCenter * 0.32 + dyTarget * 0.68).toFixed(2)}px, 0px) scale(${((1 + endScale) * 0.48).toFixed(4)})`,
              },
              {
                offset: 1,
                transform: `translate3d(${dxTarget.toFixed(2)}px, ${dyTarget.toFixed(2)}px, 0px) scale(${endScale.toFixed(4)})`,
              },
            ],
            {
              duration: LOGO_RETURN_MS,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'forwards',
            }
          )
        )
      );

      // Flip the 12 glass sector panes open in a diagonal wave (pure GPU rotateY + opacity)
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
                  transform: 'rotateY(0deg) scale(1) translateZ(0)',
                  opacity: 1,
                },
                {
                  offset: 0.35,
                  transform: 'rotateY(52deg) scale(0.94) translateZ(0)',
                  opacity: 0.88,
                },
                {
                  offset: 0.78,
                  transform: 'rotateY(142deg) scale(0.88) translateZ(0)',
                  opacity: 0.24,
                },
                {
                  offset: 1,
                  transform: 'rotateY(180deg) scale(0.85) translateZ(0)',
                  opacity: 0,
                },
              ],
              {
                duration: CARD_FLIP_DURATION_MS,
                delay: cardDelay,
                easing: 'cubic-bezier(0.32, 0.04, 0.22, 1)',
                fill: 'forwards',
              }
            )
          )
        );
      });

      await Promise.race([
        Promise.allSettled(returnAnims.map((a) => a.finished)),
        wait(maxReturnEndMs + 60),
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

  // Soft frosted translucent veil with zero live backdrop-filter re-blurring (pure GPU composited)
  const veilBackground = targetDarkSurface
    ? 'radial-gradient(circle at 50% 50%, rgba(15, 23, 42, 0.82) 0%, rgba(15, 23, 42, 0.68) 54%, rgba(2, 6, 23, 0.56) 100%)'
    : 'radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.86) 0%, rgba(248, 250, 252, 0.72) 54%, rgba(226, 232, 240, 0.62) 100%)';

  const sectorFrontBackground = targetDarkSurface
    ? 'radial-gradient(circle at 22% 18%, rgba(20, 184, 166, 0.16), transparent 52%), radial-gradient(circle at 82% 80%, rgba(245, 158, 11, 0.14), transparent 54%), linear-gradient(135deg, rgba(15, 23, 42, 0.34) 0%, rgba(30, 41, 59, 0.24) 55%, rgba(15, 23, 42, 0.3) 100%)'
    : 'radial-gradient(circle at 22% 18%, rgba(20, 184, 166, 0.14), transparent 52%), radial-gradient(circle at 82% 80%, rgba(245, 158, 11, 0.14), transparent 54%), linear-gradient(135deg, rgba(255, 255, 255, 0.34) 0%, rgba(241, 245, 249, 0.24) 55%, rgba(238, 246, 246, 0.3) 100%)';

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="fixed inset-0 z-[120] overflow-hidden select-none"
      style={{
        pointerEvents: 'auto',
        contain: 'strict',
      }}
    >
      {/* Translucent frosted backdrop (pure GPU opacity) */}
      <div
        ref={veilRef}
        className="absolute inset-0 pointer-events-none"
        style={{
          opacity: reducedMotion ? 0.85 : 0,
          background: veilBackground,
          willChange: 'opacity',
          transform: 'translateZ(0)',
        }}
      />

      {/* Sector-by-sector 3D glass card grid (12 GPU-promoted panes) */}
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
            <div
              ref={(el) => {
                cardRefs.current[idx] = el;
              }}
              className="relative w-full h-full"
              style={{
                opacity: reducedMotion ? 0.5 : 0,
                transformStyle: 'preserve-3d',
                transformOrigin: 'center center',
                willChange: 'transform, opacity',
              }}
            >
              {/* Front Face */}
              <div
                className="absolute inset-0"
                style={{
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  backgroundImage: sectorFrontBackground,
                  backgroundSize: `${gridDims.cols * 100}% ${gridDims.rows * 100}%`,
                  backgroundPosition: `${cell.bgPosX} ${cell.bgPosY}`,
                  boxShadow: targetDarkSurface
                    ? 'inset 0 0 0 1px rgba(148, 163, 184, 0.22)'
                    : 'inset 0 0 0 1px rgba(148, 163, 184, 0.26)',
                }}
              />

              {/* Iridescent Back Face */}
              <div
                className="absolute inset-0"
                style={{
                  transform: 'rotateY(180deg)',
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  background:
                    'linear-gradient(135deg, rgba(204, 251, 241, 0.44) 0%, rgba(254, 243, 199, 0.36) 55%, rgba(226, 232, 240, 0.34) 100%)',
                  boxShadow: 'inset 0 0 0 1px rgba(20, 184, 166, 0.26)',
                }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Single unified diagonal glass sheen sweep (replaces 24 per-tile sheen layers) */}
      {!reducedMotion && (
        <div
          ref={sheenSweepRef}
          className="fixed inset-y-0 left-0 w-[55vw] pointer-events-none"
          style={{
            opacity: 0,
            willChange: 'transform, opacity',
            background:
              'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.42) 50%, rgba(254,243,199,0.22) 74%, rgba(255,255,255,0) 100%)',
          }}
        />
      )}

      {/* Soft luminous ambient spotlight behind logo (feathered radial-gradient — ZERO expensive CSS blur filter!) */}
      {!reducedMotion && (
        <div
          ref={haloRef}
          className="fixed left-1/2 top-1/2 pointer-events-none rounded-full"
          style={{
            width: 'min(1160px, 94vw)',
            height: 'min(620px, 76vh)',
            opacity: 0,
            willChange: 'transform, opacity',
            transform: 'translate3d(-50%, -50%, 0) scale(0.72)',
            background: targetDarkSurface
              ? 'radial-gradient(ellipse at center, rgba(15, 23, 42, 0.72) 0%, rgba(13, 148, 136, 0.22) 40%, rgba(15, 23, 42, 0) 72%)'
              : 'radial-gradient(ellipse at center, rgba(255, 255, 255, 0.88) 0%, rgba(204, 251, 241, 0.34) 40%, rgba(255, 255, 255, 0) 72%)',
          }}
        />
      )}

      {/* Flying upper-left brand logo laid out at native 1:1 vector size and driven purely by GPU transform */}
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
          willChange: 'transform',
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
