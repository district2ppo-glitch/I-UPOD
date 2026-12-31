import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CoupleRecord, FormQuestionField, Municipality } from '../types';
import { ILOILO_MAP_LGUS } from '../data/iloiloMapPaths';
import { normalizeIloiloLguName } from './IloiloDistrictMap';
import {
  BarangayHeatCountMode,
  COOL_CHOROPLETH_LEGEND,
  computeMunicipalityBarangayHeatmap,
  getCachedMunicipalityBarangayMap,
  getCoolChoroplethSwatch,
  loadMunicipalityBarangayMap,
  MunicipalityBarangayMapData,
} from '../utils/barangayHeatmapUtils';
import {
  Calendar,
  Globe2,
  Layers,
  Loader2,
  MapPin,
  Maximize2,
  Move,
  Search,
  Trophy,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface MunicipalityBarangayHeatmapCardProps {
  municipality: Municipality | null;
  lguPsgc?: string | null;
  lguNameOverride?: string;
  couples: CoupleRecord[];
  formFields: FormQuestionField[];
  /** Optional controlled year filter (falls back to internal state when omitted) */
  selectedYear?: 'all' | number;
  onSelectYear?: (year: 'all' | number) => void;
  /** Optional controlled month filter ('all' or '01'..'12') synced with Dashboard period bar */
  selectedMonth?: 'all' | string;
  /** Optional human-readable period label when synced with Dashboard (e.g. 'December 2026') */
  periodLabel?: string;
  /** Optional controlled count mode */
  countMode?: BarangayHeatCountMode;
  onSelectCountMode?: (mode: BarangayHeatCountMode) => void;
  /** Stacked compact layout when placed inside a narrow container */
  compact?: boolean;
}

interface ViewBoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 5.5;

function parseViewBox(vb?: string): ViewBoxRect {
  if (!vb) return { x: 0, y: 0, w: 100, h: 100 };
  const parts = vb.trim().split(/\s+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) {
    return { x: 0, y: 0, w: 100, h: 100 };
  }
  return { x: parts[0], y: parts[1], w: Math.max(1, parts[2]), h: Math.max(1, parts[3]) };
}

function clampRectToBase(rect: ViewBoxRect, base: ViewBoxRect): ViewBoxRect {
  const minW = base.w / MAX_ZOOM;
  const minH = base.h / MAX_ZOOM;
  const w = Math.max(minW, Math.min(base.w, rect.w));
  const h = Math.max(minH, Math.min(base.h, rect.h));

  // Allow slight 8% breathing margin around edges while zoomed in so edge barangays are easy to inspect
  const padX = (base.w - w) > 0 ? base.w * 0.06 : 0;
  const padY = (base.h - h) > 0 ? base.h * 0.06 : 0;
  const minX = base.x - padX;
  const maxX = base.x + base.w - w + padX;
  const minY = base.y - padY;
  const maxY = base.y + base.h - h + padY;

  return {
    x: Math.max(minX, Math.min(maxX, rect.x)),
    y: Math.max(minY, Math.min(maxY, rect.y)),
    w,
    h,
  };
}

export const MunicipalityBarangayHeatmapCard: React.FC<MunicipalityBarangayHeatmapCardProps> = ({
  municipality,
  lguPsgc,
  lguNameOverride,
  couples,
  formFields,
  selectedYear: controlledYear,
  onSelectYear,
  selectedMonth = 'all',
  periodLabel,
  countMode: controlledMode,
  onSelectCountMode,
  compact = false,
}) => {
  const [internalYear, setInternalYear] = useState<'all' | number>('all');
  const [internalMode, setInternalMode] = useState<BarangayHeatCountMode>('partners');
  const [hoveredPsgc, setHoveredPsgc] = useState<string | null>(null);
  const [pinnedPsgc, setPinnedPsgc] = useState<string | null>(null);
  const [brgySearch, setBrgySearch] = useState('');
  const [isDraggingMap, setIsDraggingMap] = useState(false);

  const selectedYear = controlledYear !== undefined ? controlledYear : internalYear;
  const setSelectedYear = (y: 'all' | number) => {
    if (onSelectYear) onSelectYear(y);
    else setInternalYear(y);
  };

  const countMode = controlledMode !== undefined ? controlledMode : internalMode;
  const setCountMode = (m: BarangayHeatCountMode) => {
    if (onSelectCountMode) onSelectCountMode(m);
    else setInternalMode(m);
  };

  // Resolve canonical PSGC & display name from either explicit lguPsgc or municipality record
  const resolvedLgu = useMemo(() => {
    if (lguPsgc) {
      const byPsgc = ILOILO_MAP_LGUS.find((l) => l.psgc === lguPsgc && l.isProvinceLgu);
      if (byPsgc) return byPsgc;
    }
    const targetName = lguNameOverride || municipality?.name || '';
    if (!targetName) return null;
    const norm = normalizeIloiloLguName(targetName);
    const exact = ILOILO_MAP_LGUS.find(
      (l) => l.isProvinceLgu && normalizeIloiloLguName(l.name) === norm
    );
    if (exact) return exact;

    // Fallback: strip leading "Municipality of " / "City of " or punctuation differences
    const cleaned = norm
      .replace(/^(municipality|city)\s+of\s+/i, '')
      .replace(/\s+/g, '');
    return (
      ILOILO_MAP_LGUS.find(
        (l) =>
          l.isProvinceLgu &&
          normalizeIloiloLguName(l.name).replace(/\s+/g, '') === cleaned
      ) || null
    );
  }, [lguPsgc, lguNameOverride, municipality?.name]);

  const [mapData, setMapData] = useState<MunicipalityBarangayMapData | null>(() =>
    resolvedLgu ? getCachedMunicipalityBarangayMap(resolvedLgu.psgc) : null
  );
  const [loadingMap, setLoadingMap] = useState<boolean>(
    Boolean(resolvedLgu && !getCachedMunicipalityBarangayMap(resolvedLgu.psgc))
  );

  useEffect(() => {
    setHoveredPsgc(null);
    setPinnedPsgc(null);
    setBrgySearch('');
    if (!resolvedLgu) {
      setMapData(null);
      setLoadingMap(false);
      return;
    }
    const cached = getCachedMunicipalityBarangayMap(resolvedLgu.psgc);
    if (cached) {
      setMapData(cached);
      setLoadingMap(false);
      return;
    }
    let cancelled = false;
    setLoadingMap(true);
    loadMunicipalityBarangayMap(resolvedLgu.psgc).then((data) => {
      if (cancelled) return;
      setMapData(data);
      setLoadingMap(false);
    });
    return () => {
      cancelled = true;
    };
  }, [resolvedLgu]);

  const baseBox = useMemo(() => parseViewBox(mapData?.viewBox), [mapData?.viewBox]);
  const [viewBoxRect, setViewBoxRect] = useState<ViewBoxRect>(() => baseBox);

  // Smooth 60fps viewBox animation refs (target + live + rAF)
  const svgRef = useRef<SVGSVGElement | null>(null);
  const currentRectRef = useRef<ViewBoxRect>(baseBox);
  const targetRectRef = useRef<ViewBoxRect>(baseBox);
  const animFrameRef = useRef<number | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startClientX: number;
    startClientY: number;
    startRect: ViewBoxRect;
    startDist: number;
    startMidSvgX: number;
    startMidSvgY: number;
    moved: boolean;
  }>({
    mode: 'none',
    startClientX: 0,
    startClientY: 0,
    startRect: baseBox,
    startDist: 1,
    startMidSvgX: 0,
    startMidSvgY: 0,
    moved: false,
  });
  const suppressNextClickRef = useRef(false);

  // Reset zoom/pan cleanly whenever switching municipalities
  useEffect(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    currentRectRef.current = baseBox;
    targetRectRef.current = baseBox;
    setViewBoxRect(baseBox);
  }, [baseBox]);

  useEffect(() => {
    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, []);

  const animateToRect = useCallback(
    (nextTargetRaw: ViewBoxRect) => {
      const clamped = clampRectToBase(nextTargetRaw, baseBox);
      targetRectRef.current = clamped;

      if (animFrameRef.current !== null) return;
      const step = () => {
        const cur = currentRectRef.current;
        const tgt = targetRectRef.current;
        const lerp = 0.24;
        const nx = cur.x + (tgt.x - cur.x) * lerp;
        const ny = cur.y + (tgt.y - cur.y) * lerp;
        const nw = cur.w + (tgt.w - cur.w) * lerp;
        const nh = cur.h + (tgt.h - cur.h) * lerp;

        const done =
          Math.abs(tgt.x - nx) < baseBox.w * 0.0008 &&
          Math.abs(tgt.y - ny) < baseBox.h * 0.0008 &&
          Math.abs(tgt.w - nw) < baseBox.w * 0.0008 &&
          Math.abs(tgt.h - nh) < baseBox.h * 0.0008;

        const next = done ? tgt : { x: nx, y: ny, w: nw, h: nh };
        currentRectRef.current = next;
        setViewBoxRect(next);

        if (done) {
          animFrameRef.current = null;
        } else {
          animFrameRef.current = requestAnimationFrame(step);
        }
      };
      animFrameRef.current = requestAnimationFrame(step);
    },
    [baseBox]
  );

  const setImmediateRect = useCallback(
    (nextRaw: ViewBoxRect) => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      const clamped = clampRectToBase(nextRaw, baseBox);
      currentRectRef.current = clamped;
      targetRectRef.current = clamped;
      setViewBoxRect(clamped);
    },
    [baseBox]
  );

  const zoomFactor = useMemo(() => {
    if (viewBoxRect.w <= 0) return 1;
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, baseBox.w / viewBoxRect.w));
  }, [baseBox.w, viewBoxRect.w]);

  const zoomAroundPoint = useCallback(
    (factor: number, svgPoint?: { x: number; y: number }) => {
      const cur = targetRectRef.current;
      const curZoom = baseBox.w / Math.max(0.01, cur.w);
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, curZoom * factor));
      const nextW = baseBox.w / nextZoom;
      const nextH = baseBox.h / nextZoom;

      const anchorX = svgPoint ? svgPoint.x : cur.x + cur.w / 2;
      const anchorY = svgPoint ? svgPoint.y : cur.y + cur.h / 2;
      const ratioX = (anchorX - cur.x) / cur.w;
      const ratioY = (anchorY - cur.y) / cur.h;

      animateToRect({
        x: anchorX - ratioX * nextW,
        y: anchorY - ratioY * nextH,
        w: nextW,
        h: nextH,
      });
    },
    [baseBox, animateToRect]
  );

  const focusBarangayOnMap = useCallback(
    (labelX: number, labelY: number) => {
      const desiredZoom = Math.max(2.2, Math.min(3.2, zoomFactor));
      const nextW = baseBox.w / desiredZoom;
      const nextH = baseBox.h / desiredZoom;
      animateToRect({
        x: labelX - nextW / 2,
        y: labelY - nextH / 2,
        w: nextW,
        h: nextH,
      });
    },
    [baseBox, zoomFactor, animateToRect]
  );

  const clientToSvgPoint = useCallback(
    (clientX: number, clientY: number, rect: ViewBoxRect): { x: number; y: number } => {
      const svg = svgRef.current;
      if (!svg) return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
      const box = svg.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) {
        return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
      }
      // Account for preserveAspectRatio="xMidYMid meet" letterboxing
      const scale = Math.min(box.width / rect.w, box.height / rect.h);
      const renderedW = rect.w * scale;
      const renderedH = rect.h * scale;
      const offsetX = (box.width - renderedW) / 2;
      const offsetY = (box.height - renderedH) / 2;

      return {
        x: rect.x + (clientX - box.left - offsetX) / scale,
        y: rect.y + (clientY - box.top - offsetY) / scale,
      };
    },
    []
  );

  const handleWheelZoom = useCallback(
    (e: React.WheelEvent<SVGSVGElement>) => {
      if (!mapData) return;
      // Only hijack scroll wheel when already zoomed in OR holding Ctrl/Meta, so normal page scrolling works naturally
      const isPinchWheel = e.ctrlKey || e.metaKey;
      const isZoomed = zoomFactor > 1.03;
      if (!isPinchWheel && !isZoomed) return;
      e.preventDefault();
      const pt = clientToSvgPoint(e.clientX, e.clientY, currentRectRef.current);
      const dir = e.deltaY < 0 ? 1.22 : 1 / 1.22;
      zoomAroundPoint(dir, pt);
    },
    [mapData, zoomFactor, clientToSvgPoint, zoomAroundPoint]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!mapData) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointersRef.current.size === 2) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const cur = currentRectRef.current;
        const midSvg = clientToSvgPoint(midX, midY, cur);
        gestureRef.current = {
          mode: 'pinch',
          startClientX: midX,
          startClientY: midY,
          startRect: cur,
          startDist: Math.max(10, dist),
          startMidSvgX: midSvg.x,
          startMidSvgY: midSvg.y,
          moved: true,
        };
        setIsDraggingMap(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        return;
      }

      if (activePointersRef.current.size === 1) {
        gestureRef.current = {
          mode: 'pan',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startRect: currentRectRef.current,
          startDist: 1,
          startMidSvgX: 0,
          startMidSvgY: 0,
          moved: false,
        };
      }
    },
    [mapData, clientToSvgPoint]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!activePointersRef.current.has(e.pointerId)) return;
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      const svg = svgRef.current;
      if (!svg) return;
      const box = svg.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return;

      if (activePointersRef.current.size === 2 && gestureRef.current.mode === 'pinch') {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const g = gestureRef.current;
        const scaleChange = Math.max(0.25, Math.min(4, dist / g.startDist));

        const nextW = Math.max(
          baseBox.w / MAX_ZOOM,
          Math.min(baseBox.w, g.startRect.w / scaleChange)
        );
        const nextH = Math.max(
          baseBox.h / MAX_ZOOM,
          Math.min(baseBox.h, g.startRect.h / scaleChange)
        );

        const nextScale = Math.min(box.width / nextW, box.height / nextH);
        const renderedW = nextW * nextScale;
        const renderedH = nextH * nextScale;
        const offsetX = (box.width - renderedW) / 2;
        const offsetY = (box.height - renderedH) / 2;

        const nextX = g.startMidSvgX - (midX - box.left - offsetX) / nextScale;
        const nextY = g.startMidSvgY - (midY - box.top - offsetY) / nextScale;
        setImmediateRect({ x: nextX, y: nextY, w: nextW, h: nextH });
        return;
      }

      if (activePointersRef.current.size === 1 && gestureRef.current.mode === 'pan') {
        const g = gestureRef.current;
        const dxPx = e.clientX - g.startClientX;
        const dyPx = e.clientY - g.startClientY;

        // Only initiate pan if zoomed in AND moved past tap threshold (5px)
        const isZoomed = baseBox.w / Math.max(0.01, g.startRect.w) > 1.03;
        if (!isZoomed) return;
        if (!g.moved && Math.hypot(dxPx, dyPx) < 5) return;

        if (!g.moved) {
          g.moved = true;
          setIsDraggingMap(true);
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }

        const scale = Math.min(box.width / g.startRect.w, box.height / g.startRect.h);
        setImmediateRect({
          x: g.startRect.x - dxPx / scale,
          y: g.startRect.y - dyPx / scale,
          w: g.startRect.w,
          h: g.startRect.h,
        });
      }
    },
    [baseBox, setImmediateRect]
  );

  const handlePointerUpOrCancel = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (gestureRef.current.moved) {
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 60);
    }
    if (activePointersRef.current.size === 0) {
      gestureRef.current.mode = 'none';
      gestureRef.current.moved = false;
      setIsDraggingMap(false);
    }
  }, []);

  const heatmap = useMemo(() => {
    return computeMunicipalityBarangayHeatmap({
      couples,
      formFields,
      municipalityId: municipality?.id || null,
      municipalityName: resolvedLgu?.name || municipality?.name || '',
      barangays: mapData?.barangays || [],
      selectedYear,
      selectedMonth,
    });
  }, [
    couples,
    formFields,
    municipality?.id,
    municipality?.name,
    resolvedLgu?.name,
    mapData,
    selectedYear,
    selectedMonth,
  ]);

  // Build dropdown years (always include current year + any years present in PMO-certified couples)
  const dropdownYears = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const set = new Set<number>([currentYear, ...heatmap.availableYears]);
    return Array.from(set).sort((a, b) => b - a);
  }, [heatmap.availableYears]);

  const maxMetric = countMode === 'partners' ? heatmap.maxPartners : heatmap.maxUniqueCouples;
  const totalLocalMetric =
    countMode === 'partners' ? heatmap.totalLocalPartners : heatmap.totalLocalUniqueCouples;
  const outsideMetric =
    countMode === 'partners' ? heatmap.outsidePartners : heatmap.outsideUniqueCouples;

  const sortedRanking = useMemo(() => {
    const q = brgySearch.trim().toLowerCase();
    const list = [...heatmap.ranking].sort((a, b) => {
      const aVal = countMode === 'partners' ? a.partners : a.uniqueCouples;
      const bVal = countMode === 'partners' ? b.partners : b.uniqueCouples;
      if (bVal !== aVal) return bVal - aVal;
      if (b.partners !== a.partners) return b.partners - a.partners;
      return a.name.localeCompare(b.name);
    });
    if (!q) return list;
    return list.filter((b) => b.name.toLowerCase().includes(q));
  }, [heatmap.ranking, countMode, brgySearch]);

  const topRankingDisplay = useMemo(() => {
    if (brgySearch.trim()) return sortedRanking.slice(0, 18);
    const nonZero = sortedRanking.filter((b) =>
      countMode === 'partners' ? b.partners > 0 : b.uniqueCouples > 0
    );
    return (nonZero.length > 0 ? nonZero : sortedRanking).slice(0, 12);
  }, [sortedRanking, brgySearch, countMode]);

  // Build a lookup of top barangay PSGC codes so dense municipalities stay clean at 1x zoom
  const topLabelPsgcSet = useMemo(() => {
    const set = new Set<string>();
    const ranked = sortedRanking.slice(0, 12);
    for (const item of ranked) {
      if (item.partners > 0) set.add(item.psgc);
    }
    return set;
  }, [sortedRanking]);

  const activeInspectPsgc = hoveredPsgc || pinnedPsgc;
  const activeInspectStat = activeInspectPsgc ? heatmap.byPsgc[activeInspectPsgc] || null : null;

  // Dynamic zoom-compensated SVG label font size & border stroke width (razor-sharp at all zoom levels)
  const labelFontSize = useMemo(() => {
    const span = Math.max(baseBox.w, baseBox.h);
    const count = mapData?.barangays.length || 20;
    const densityFactor = count > 60 ? 0.017 : count > 35 ? 0.021 : 0.026;
    const baseSize = Math.max(0.85, Math.min(3.6, span * densityFactor));
    return baseSize / Math.pow(zoomFactor, 0.72);
  }, [baseBox, mapData?.barangays.length, zoomFactor]);

  const strokeWidthBase = useMemo(() => {
    const span = Math.max(baseBox.w, baseBox.h);
    const baseStroke = Math.max(0.12, Math.min(0.6, span * 0.0042));
    return baseStroke / Math.pow(zoomFactor, 0.65);
  }, [baseBox, zoomFactor]);

  if (!resolvedLgu) {
    return null;
  }

  const effectiveViewBoxStr = `${viewBoxRect.x.toFixed(3)} ${viewBoxRect.y.toFixed(3)} ${viewBoxRect.w.toFixed(3)} ${viewBoxRect.h.toFixed(3)}`;
  const isZoomedIn = zoomFactor > 1.04;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      {/* Header + Controls (Yearly / Total Selector + Partners / Couples Toggle) */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="w-7 h-7 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Layers className="w-3.5 h-3.5" />
            </div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight truncate">
              {resolvedLgu.name} Barangay Heat Map
            </h2>
            {mapData && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-800 border border-sky-200 font-mono-tabular">
                {mapData.barangays.length} Barangays
              </span>
            )}
            {periodLabel && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 text-teal-800 border border-teal-200">
                {periodLabel}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            Current address distribution of PMO-certified couples across {resolvedLgu.name}. Use
            pinch or zoom controls to inspect every barangay.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Yearly or Total Dropdown Selector */}
          <div className="inline-flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-2.5 py-1.5">
            <Calendar className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <select
              aria-label="Barangay heat map period"
              value={selectedYear === 'all' ? 'all' : String(selectedYear)}
              onChange={(e) => {
                const v = e.target.value;
                setSelectedYear(v === 'all' ? 'all' : Number(v));
              }}
              className="text-xs font-semibold text-slate-800 bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="all">Total (All Years)</option>
              {dropdownYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  Year {yr}
                </option>
              ))}
            </select>
          </div>

          {/* Count Mode Toggle: Partners (Groom + Bride) vs Unique Couples */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setCountMode('partners')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                countMode === 'partners'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Partners (G+B)
            </button>
            <button
              type="button"
              onClick={() => setCountMode('couples')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                countMode === 'couples'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Unique Couples
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Split: Full-Width Showcase (Map 8/12 + Ranking 4/12 on lg+) or Stacked if compact */}
      <div
        className={`grid grid-cols-1 ${
          compact ? '' : 'lg:grid-cols-12'
        } divide-y ${compact ? '' : 'lg:divide-y-0 lg:divide-x'} divide-slate-200`}
      >
        {/* Left / Primary: Interactive Zoomable Barangay SVG Choropleth Map */}
        <div className={`${compact ? '' : 'lg:col-span-8'} flex flex-col bg-[#f3f8fc]`}>
          <div className="relative flex-1 min-h-[340px] sm:min-h-[440px] lg:min-h-[500px] flex items-center justify-center p-2 sm:p-3 overflow-hidden">
            {loadingMap ? (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
                <span>Loading {resolvedLgu.name} barangay boundaries...</span>
              </div>
            ) : !mapData || mapData.barangays.length === 0 ? (
              <div className="text-xs text-slate-500 text-center p-6">
                Barangay boundary map unavailable for {resolvedLgu.name}.
              </div>
            ) : (
              <svg
                ref={svgRef}
                viewBox={effectiveViewBoxStr}
                preserveAspectRatio="xMidYMid meet"
                onWheel={handleWheelZoom}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUpOrCancel}
                onPointerCancel={handlePointerUpOrCancel}
                className={`w-full h-[360px] sm:h-[450px] lg:h-[510px] select-none block ${
                  isZoomedIn
                    ? isDraggingMap
                      ? 'cursor-grabbing'
                      : 'cursor-grab'
                    : 'cursor-default'
                }`}
                style={{ touchAction: isZoomedIn ? 'none' : 'pinch-zoom pan-y' }}
                role="img"
                aria-label={`${resolvedLgu.name} Barangay Address Heat Map`}
              >
                {mapData.municipalPath && (
                  <defs>
                    <clipPath id={`brgy-card-clip-${mapData.psgc}`}>
                      <path d={mapData.municipalPath} />
                    </clipPath>
                    {mapData.hasForestReserve && (
                      <pattern
                        id={`brgy-card-forest-${mapData.psgc}`}
                        width={strokeWidthBase * 7}
                        height={strokeWidthBase * 7}
                        patternUnits="userSpaceOnUse"
                        patternTransform="rotate(45)"
                      >
                        <rect
                          width={strokeWidthBase * 7}
                          height={strokeWidthBase * 7}
                          fill="#dcfce7"
                        />
                        <line
                          x1="0"
                          y1="0"
                          x2="0"
                          y2={strokeWidthBase * 7}
                          stroke="#4ade80"
                          strokeWidth={strokeWidthBase * 1.9}
                        />
                      </pattern>
                    )}
                  </defs>
                )}

                {/* 1:1 Municipal Base Silhouette (shows hatched Forest Reserve / Watershed in uncovered upland areas) */}
                {mapData.municipalPath && (
                  <path
                    d={mapData.municipalPath}
                    fill={
                      mapData.hasForestReserve
                        ? `url(#brgy-card-forest-${mapData.psgc})`
                        : '#f8fafc'
                    }
                    stroke="none"
                  >
                    {mapData.hasForestReserve && (
                      <title>{mapData.forestReserveLabel || 'Forest Reserve / Watershed'}</title>
                    )}
                  </path>
                )}

                <g
                  clipPath={
                    mapData.municipalPath ? `url(#brgy-card-clip-${mapData.psgc})` : undefined
                  }
                >
                  {mapData.barangays.map((b) => {
                    const stat = heatmap.byPsgc[b.psgc];
                    const val = stat
                      ? countMode === 'partners'
                        ? stat.partners
                        : stat.uniqueCouples
                      : 0;
                    const swatch = getCoolChoroplethSwatch(val, maxMetric);
                    const isHovered = hoveredPsgc === b.psgc;
                    const isPinned = pinnedPsgc === b.psgc;
                    const isSearchMatch =
                      Boolean(brgySearch.trim()) &&
                      b.name.toLowerCase().includes(brgySearch.trim().toLowerCase());
                    const isHighlighted = isHovered || isPinned || isSearchMatch;

                    // Progressive label reveal: clean overview at 1x, reveal all labels as user zooms in
                    const showLabel =
                      isHighlighted ||
                      zoomFactor >= 1.55 ||
                      mapData.barangays.length <= 24 ||
                      (mapData.barangays.length <= 42 && val > 0) ||
                      topLabelPsgcSet.has(b.psgc);

                    return (
                      <g
                        key={b.psgc}
                        onMouseEnter={() => setHoveredPsgc(b.psgc)}
                        onMouseLeave={() =>
                          setHoveredPsgc((cur) => (cur === b.psgc ? null : cur))
                        }
                        onClick={() => {
                          if (suppressNextClickRef.current) return;
                          setPinnedPsgc((cur) => (cur === b.psgc ? null : b.psgc));
                        }}
                        style={{ cursor: 'pointer' }}
                      >
                        <title>
                          {`Brgy. ${b.name}: ${stat?.partners || 0} partners (${
                            stat?.grooms || 0
                          } G, ${stat?.brides || 0} B) · ${stat?.uniqueCouples || 0} couples`}
                        </title>
                        <path
                          d={b.path}
                          fill={isHighlighted ? swatch.hoverFill : swatch.fill}
                          stroke={isHighlighted ? '#0f172a' : swatch.stroke}
                          strokeWidth={isHighlighted ? strokeWidthBase * 2.2 : strokeWidthBase}
                          strokeLinejoin="round"
                        />
                        {showLabel && (
                          <text
                            x={b.labelX}
                            y={b.labelY}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={isHighlighted ? labelFontSize * 1.15 : labelFontSize}
                            fontWeight={val > 0 || isHighlighted ? 700 : 500}
                            fill={swatch.tier >= 4 && !isHovered ? '#ffffff' : '#0f172a'}
                            stroke={swatch.tier >= 4 && !isHovered ? '#0f3a60' : '#ffffff'}
                            strokeWidth={labelFontSize * 0.24}
                            paintOrder="stroke"
                            className="pointer-events-none"
                          >
                            {b.name}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>

                {/* Crisp 1:1 Municipal Outer Perimeter Outline */}
                {mapData.municipalPath && (
                  <path
                    d={mapData.municipalPath}
                    fill="none"
                    stroke="#0f172a"
                    strokeWidth={strokeWidthBase * 1.9}
                    strokeLinejoin="round"
                    className="pointer-events-none"
                  />
                )}
              </svg>
            )}

            {/* Floating Zoom / Pan Controls (Top-Right of Map Stage — touch-friendly) */}
            {mapData && mapData.barangays.length > 0 && (
              <div className="no-print absolute top-3 right-3 z-20 flex flex-col items-end gap-1.5">
                <div className="inline-flex items-center gap-1 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl p-1 shadow-sm">
                  <button
                    type="button"
                    onClick={() => zoomAroundPoint(1.4)}
                    disabled={zoomFactor >= MAX_ZOOM - 0.05}
                    className="w-8 h-8 rounded-lg hover:bg-slate-100 disabled:opacity-40 text-slate-800 flex items-center justify-center cursor-pointer transition"
                    title="Zoom in"
                    aria-label="Zoom in barangay map"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => zoomAroundPoint(1 / 1.4)}
                    disabled={!isZoomedIn}
                    className="w-8 h-8 rounded-lg hover:bg-slate-100 disabled:opacity-40 text-slate-800 flex items-center justify-center cursor-pointer transition"
                    title="Zoom out"
                    aria-label="Zoom out barangay map"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => animateToRect(baseBox)}
                    disabled={!isZoomedIn}
                    className="px-2 h-8 rounded-lg hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-[11px] font-mono-tabular font-bold inline-flex items-center gap-1 cursor-pointer transition"
                    title="Reset map zoom"
                    aria-label="Reset barangay map zoom"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>{zoomFactor.toFixed(1)}×</span>
                  </button>
                </div>
                {isZoomedIn && (
                  <span className="px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-medium inline-flex items-center gap-1 shadow-2xs pointer-events-none">
                    <Move className="w-2.5 h-2.5" />
                    <span>Drag to pan</span>
                  </span>
                )}
              </div>
            )}

            {/* Floating Inspect Tooltip Pill */}
            {activeInspectStat && (
              <div className="absolute top-3 left-3 z-20 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-md text-xs max-w-[260px] pointer-events-auto">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-slate-900 leading-snug">
                    Brgy. {activeInspectStat.name}
                  </div>
                  {pinnedPsgc === activeInspectStat.psgc && (
                    <button
                      type="button"
                      onClick={() => setPinnedPsgc(null)}
                      className="text-slate-400 hover:text-slate-800 cursor-pointer"
                      aria-label="Unpin barangay"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center font-mono-tabular">
                  <div className="bg-sky-50 border border-sky-100 rounded-lg px-1.5 py-1">
                    <div className="text-[9px] font-sans font-semibold text-sky-700">Grooms</div>
                    <div className="text-xs font-bold text-slate-900">
                      {activeInspectStat.grooms}
                    </div>
                  </div>
                  <div className="bg-rose-50 border border-rose-100 rounded-lg px-1.5 py-1">
                    <div className="text-[9px] font-sans font-semibold text-rose-700">Brides</div>
                    <div className="text-xs font-bold text-slate-900">
                      {activeInspectStat.brides}
                    </div>
                  </div>
                  <div className="bg-teal-50 border border-teal-100 rounded-lg px-1.5 py-1">
                    <div className="text-[9px] font-sans font-semibold text-teal-700">Couples</div>
                    <div className="text-xs font-bold text-slate-900">
                      {activeInspectStat.uniqueCouples}
                    </div>
                  </div>
                </div>
                <div className="mt-1.5 text-[10px] text-slate-500 font-mono-tabular">
                  {activeInspectStat.partners} total{' '}
                  {activeInspectStat.partners === 1 ? 'partner' : 'partners'}
                  {totalLocalMetric > 0 && (
                    <>
                      {' · '}
                      {(
                        ((countMode === 'partners'
                          ? activeInspectStat.partners
                          : activeInspectStat.uniqueCouples) /
                          totalLocalMetric) *
                        100
                      ).toFixed(1)}
                      % of local
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Cool Density Legend Bar */}
          <div className="px-4 py-2.5 bg-white/95 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-slate-600 mr-1">Density:</span>
              {COOL_CHOROPLETH_LEGEND.map((step) => (
                <span key={step.label} className="inline-flex items-center gap-1 text-slate-600">
                  <span
                    className="w-3 h-3 rounded-xs border"
                    style={{ backgroundColor: step.fill, borderColor: step.border }}
                  />
                  <span>{step.label}</span>
                </span>
              ))}
              {mapData?.hasForestReserve && (
                <span
                  className="inline-flex items-center gap-1 text-emerald-800 font-medium ml-1"
                  title={
                    mapData.forestReserveLabel ||
                    'Protected Forest Reserve / Watershed (outside barangay settlement polygons)'
                  }
                >
                  <span
                    className="w-3 h-3 rounded-xs border border-emerald-500"
                    style={{
                      backgroundImage:
                        'repeating-linear-gradient(45deg, #dcfce7 0 2px, #4ade80 2px 3.5px)',
                    }}
                  />
                  <span>Forest Reserve</span>
                </span>
              )}
            </div>
            <div className="text-slate-500 font-mono-tabular">
              {heatmap.activeBarangaysCount}/{mapData?.barangays.length || 0} active barangays ·{' '}
              {heatmap.totalFinishedCouples} PMO-certified{' '}
              {heatmap.totalFinishedCouples === 1 ? 'couple' : 'couples'}
            </div>
          </div>
        </div>

        {/* Right / Secondary: Outside-LGU Summary Chip + Top Barangays Ranking */}
        <div
          className={`${
            compact ? '' : 'lg:col-span-4'
          } p-4 flex flex-col justify-between gap-4 bg-white`}
        >
          <div className="space-y-3.5">
            {/* Outside-Municipality / Other LGU Summary Chip */}
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-sky-950">
                  <Globe2 className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                  <span>Outside {resolvedLgu.name} / Other LGU</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white border border-sky-200 text-xs font-extrabold text-sky-900 font-mono-tabular">
                  {outsideMetric}
                </span>
              </div>
              {heatmap.outsideBreakdown.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {heatmap.outsideBreakdown.slice(0, 6).map((item) => (
                    <span
                      key={item.label}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-sky-200/80 text-[10.5px] font-medium text-sky-900"
                    >
                      <span className="truncate max-w-[130px]">{item.label}</span>
                      <strong className="font-mono-tabular text-sky-700">{item.count}</strong>
                    </span>
                  ))}
                  {heatmap.outsideBreakdown.length > 6 && (
                    <span className="text-[10px] text-sky-700 font-medium self-center">
                      +{heatmap.outsideBreakdown.length - 6} more
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-sky-900/75">
                  {heatmap.totalFinishedCouples === 0
                    ? 'No PMO-certified couples recorded for this period yet.'
                    : `All recorded current addresses for this period reside inside ${resolvedLgu.name}.`}
                </p>
              )}
            </div>

            {/* Search & Top Barangays Header */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Trophy className="w-3.5 h-3.5 text-teal-700" />
                  <span>
                    {brgySearch.trim() ? 'Matching Barangays' : 'Top Barangays'}
                  </span>
                </div>
                <span className="text-[10px] font-mono-tabular text-slate-500">
                  {countMode === 'partners' ? 'Groom + Bride' : 'Unique Couples'}
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={brgySearch}
                  onChange={(e) => setBrgySearch(e.target.value)}
                  placeholder={`Search barangay in ${resolvedLgu.name}...`}
                  className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
                {brgySearch && (
                  <button
                    type="button"
                    onClick={() => setBrgySearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Clear barangay search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Ranking List */}
            {heatmap.totalFinishedCouples === 0 && !brgySearch.trim() ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center space-y-1">
                <Users className="w-5 h-5 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-700">
                  No PMO-certified couples {periodLabel ? `in ${periodLabel}` : selectedYear === 'all' ? 'yet' : `in ${selectedYear}`}
                </p>
                <p className="text-[11px] text-slate-500">
                  Couples appear on the barangay map as soon as their PMO Certificate is issued.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-0.5">
                {topRankingDisplay.map((item, idx) => {
                  const val = countMode === 'partners' ? item.partners : item.uniqueCouples;
                  const pct = maxMetric > 0 ? Math.max(val > 0 ? 4 : 0, (val / maxMetric) * 100) : 0;
                  const swatch = getCoolChoroplethSwatch(val, maxMetric);
                  const isActive = activeInspectPsgc === item.psgc;
                  const poly = mapData?.barangays.find((b) => b.psgc === item.psgc);

                  return (
                    <button
                      key={item.psgc}
                      type="button"
                      onMouseEnter={() => setHoveredPsgc(item.psgc)}
                      onMouseLeave={() =>
                        setHoveredPsgc((cur) => (cur === item.psgc ? null : cur))
                      }
                      onClick={() => {
                        setPinnedPsgc((cur) => {
                          const next = cur === item.psgc ? null : item.psgc;
                          if (next && poly) {
                            focusBarangayOnMap(poly.labelX, poly.labelY);
                          }
                          return next;
                        });
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-xl border transition cursor-pointer ${
                        isActive
                          ? 'bg-sky-50 border-sky-400 ring-1 ring-sky-200'
                          : 'bg-slate-50/70 border-slate-100 hover:bg-slate-100/80 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[10px] font-mono-tabular font-bold text-slate-400 w-4 shrink-0">
                            {idx + 1}.
                          </span>
                          <MapPin className="w-3 h-3 text-teal-700 shrink-0" />
                          <span className="font-semibold text-slate-900 truncate">
                            {item.name}
                          </span>
                        </div>
                        <span className="font-mono-tabular font-bold text-slate-900 shrink-0">
                          {val}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: val > 0 ? swatch.fill : '#cbd5e1',
                            }}
                          />
                        </div>
                        <span className="text-[10px] font-mono-tabular text-slate-500 shrink-0">
                          {item.grooms}G · {item.brides}B · {item.uniqueCouples}C
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Local Totals Footer */}
          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-mono-tabular">
            <span>
              Local Residents:{' '}
              <strong className="text-slate-900">{heatmap.totalLocalPartners}</strong>
            </span>
            <span>
              Local Couples:{' '}
              <strong className="text-slate-900">{heatmap.totalLocalUniqueCouples}</strong>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
