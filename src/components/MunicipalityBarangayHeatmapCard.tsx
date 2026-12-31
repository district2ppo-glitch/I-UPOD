import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CoupleRecord,
  CrossLguResidentReferral,
  FormQuestionField,
  Municipality,
} from '../types';
import { ILOILO_MAP_LGUS } from '../data/iloiloMapPaths';
import {
  blendHexWithBg,
  DISTRICT_PALETTES,
  MUNICIPAL_PALETTE_BY_PSGC,
  normalizeIloiloLguName,
} from './IloiloDistrictMap';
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
  UserCheck,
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
  /** Optional approved Cross-LGU residents that can be optionally layered onto this LGU's barangay heat map */
  approvedCrossLguReferrals?: CrossLguResidentReferral[];
}

interface ViewBoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CameraTransform {
  scale: number;
  tx: number;
  ty: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 5.0;
const MAP_BG_HEX = '#eef6fb';

function parseViewBox(vb?: string): ViewBoxRect {
  if (!vb) return { x: 0, y: 0, w: 100, h: 100 };
  const parts = vb.trim().split(/\s+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) {
    return { x: 0, y: 0, w: 100, h: 100 };
  }
  return { x: parts[0], y: parts[1], w: Math.max(1, parts[2]), h: Math.max(1, parts[3]) };
}

function expandViewBoxWithPadding(rect: ViewBoxRect, padFraction = 0.09): ViewBoxRect {
  const padX = rect.w * padFraction;
  const padY = rect.h * padFraction;
  return {
    x: rect.x - padX,
    y: rect.y - padY,
    w: rect.w + padX * 2,
    h: rect.h + padY * 2,
  };
}

function getPathBBox(d: string): ViewBoxRect | null {
  const nums = d.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 4) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = Number(nums[i]);
    const y = Number(nums[i + 1]);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
}

function clampCamera(cam: CameraTransform, stageW: number, stageH: number): CameraTransform {
  const scale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.scale));
  if (scale <= 1.001 || stageW <= 0 || stageH <= 0) {
    return { scale: 1, tx: 0, ty: 0 };
  }
  const marginX = stageW * 0.08;
  const marginY = stageH * 0.08;
  const minTx = stageW - stageW * scale - marginX;
  const maxTx = marginX;
  const minTy = stageH - stageH * scale - marginY;
  const maxTy = marginY;
  return {
    scale,
    tx: Math.max(minTx, Math.min(maxTx, cam.tx)),
    ty: Math.max(minTy, Math.min(maxTy, cam.ty)),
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
  approvedCrossLguReferrals = [],
}) => {
  const [internalYear, setInternalYear] = useState<'all' | number>('all');
  const [internalMode, setInternalMode] = useState<BarangayHeatCountMode>('partners');
  const [includeCrossLguResidents, setIncludeCrossLguResidents] = useState<boolean>(false);
  const [hoveredPsgc, setHoveredPsgc] = useState<string | null>(null);
  const [pinnedPsgc, setPinnedPsgc] = useState<string | null>(null);
  const [brgySearch, setBrgySearch] = useState('');
  const [isDraggingMap, setIsDraggingMap] = useState(false);
  // Display zoom rounded to 0.1x (updated only on meaningful step changes — zero 60fps React re-renders!)
  const [displayZoom, setDisplayZoom] = useState<number>(1);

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

  // Exact Login-map silhouette & padded cartographic viewBox so neighboring Iloilo LGUs frame the town naturally
  const muniPerimeterPath = mapData?.municipalPath || resolvedLgu?.path || '';
  const baseBox = useMemo(() => {
    if (mapData?.viewBox) {
      return expandViewBoxWithPadding(parseViewBox(mapData.viewBox), 0.08);
    }
    if (resolvedLgu?.path) {
      const bb = getPathBBox(resolvedLgu.path);
      if (bb) return expandViewBoxWithPadding(bb, 0.14);
    }
    return { x: 0, y: 0, w: 100, h: 100 };
  }, [mapData?.viewBox, resolvedLgu?.path]);

  // Identify surrounding Iloilo municipalities that overlap the visible stage (same geographic context as Login map)
  const surroundingLgus = useMemo(() => {
    if (!resolvedLgu) return [];
    const padX = baseBox.w * 1.1;
    const padY = baseBox.h * 1.1;
    const minX = baseBox.x - padX;
    const maxX = baseBox.x + baseBox.w + padX;
    const minY = baseBox.y - padY;
    const maxY = baseBox.y + baseBox.h + padY;

    return ILOILO_MAP_LGUS.filter((lgu) => {
      if (lgu.psgc === resolvedLgu.psgc) return false;
      const bb = getPathBBox(lgu.path);
      if (!bb) return false;
      return !(
        bb.x + bb.w < minX ||
        bb.x > maxX ||
        bb.y + bb.h < minY ||
        bb.y > maxY
      );
    }).map((lgu) => {
      const isSameDistrict = lgu.isProvinceLgu && lgu.district === resolvedLgu.district;
      const muniSwatch = MUNICIPAL_PALETTE_BY_PSGC[lgu.psgc];
      const distPal = DISTRICT_PALETTES[lgu.district];
      const rawFill = !lgu.isProvinceLgu
        ? '#cbd5e1'
        : isSameDistrict && muniSwatch
        ? muniSwatch.fill
        : distPal?.baseFill || '#e2e8f0';
      const rawStroke = !lgu.isProvinceLgu
        ? '#94a3b8'
        : isSameDistrict && muniSwatch
        ? muniSwatch.stroke
        : distPal?.stroke || '#94a3b8';

      return {
        lgu,
        isSameDistrict,
        fill: blendHexWithBg(rawFill, MAP_BG_HEX, isSameDistrict ? 0.56 : 0.32),
        stroke: blendHexWithBg(rawStroke, MAP_BG_HEX, isSameDistrict ? 0.58 : 0.35),
      };
    });
  }, [resolvedLgu, baseBox]);

  // Exact Login-map municipality color tokens so 0-count barangays match the vibrant Login map aesthetic
  const activeMuniStyle = useMemo(() => {
    const muniSwatch = resolvedLgu ? MUNICIPAL_PALETTE_BY_PSGC[resolvedLgu.psgc] : undefined;
    const distPal = resolvedLgu ? DISTRICT_PALETTES[resolvedLgu.district] : undefined;
    const baseFill = muniSwatch?.fill || distPal?.activeFill || '#bae6fd';
    const baseHover = muniSwatch?.hover || distPal?.hoverFill || '#7dd3fc';
    const baseStroke = muniSwatch?.stroke || distPal?.stroke || '#0284c7';
    return {
      zeroFill: blendHexWithBg(baseFill, '#ffffff', 0.42),
      zeroHover: blendHexWithBg(baseHover, '#ffffff', 0.62),
      zeroStroke: blendHexWithBg(baseStroke, '#ffffff', 0.52),
      accentHex: baseStroke,
    };
  }, [resolvedLgu]);

  // ============================================================================
  // TRUE 60FPS GPU-COMPOSITED ZOOM & PAN ENGINE (Zero React Re-renders Per Frame)
  // ============================================================================
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const curCamRef = useRef<CameraTransform>({ scale: 1, tx: 0, ty: 0 });
  const tgtCamRef = useRef<CameraTransform>({ scale: 1, tx: 0, ty: 0 });
  const rafRef = useRef<number | null>(null);
  const lastReportedZoomRef = useRef<number>(1);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startClientX: number;
    startClientY: number;
    startCam: CameraTransform;
    startDist: number;
    startMidLocalX: number;
    startMidLocalY: number;
    moved: boolean;
  }>({
    mode: 'none',
    startClientX: 0,
    startClientY: 0,
    startCam: { scale: 1, tx: 0, ty: 0 },
    startDist: 1,
    startMidLocalX: 0,
    startMidLocalY: 0,
    moved: false,
  });
  const suppressNextClickRef = useRef(false);

  const applyTransformToDom = useCallback((cam: CameraTransform) => {
    const stage = stageRef.current;
    if (!stage) return;
    if (cam.scale <= 1.001 && Math.abs(cam.tx) < 0.25 && Math.abs(cam.ty) < 0.25) {
      stage.style.transform = 'translate3d(0px, 0px, 0px) scale(1)';
      stage.style.willChange = 'auto';
    } else {
      stage.style.willChange = 'transform';
      stage.style.transform = `translate3d(${cam.tx.toFixed(2)}px, ${cam.ty.toFixed(2)}px, 0px) scale(${cam.scale.toFixed(4)})`;
    }
    const rounded = Math.round(cam.scale * 10) / 10;
    if (Math.abs(rounded - lastReportedZoomRef.current) >= 0.1) {
      lastReportedZoomRef.current = rounded;
      setDisplayZoom(rounded);
    }
  }, []);

  const setCameraImmediate = useCallback(
    (nextRaw: CameraTransform) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const box = viewportRef.current?.getBoundingClientRect();
      const clamped = clampCamera(nextRaw, box?.width || 0, box?.height || 0);
      curCamRef.current = clamped;
      tgtCamRef.current = clamped;
      applyTransformToDom(clamped);
    },
    [applyTransformToDom]
  );

  const animateCameraTo = useCallback(
    (nextRaw: CameraTransform) => {
      const box = viewportRef.current?.getBoundingClientRect();
      const clamped = clampCamera(nextRaw, box?.width || 0, box?.height || 0);
      tgtCamRef.current = clamped;

      if (rafRef.current !== null) return;
      const tick = () => {
        const cur = curCamRef.current;
        const tgt = tgtCamRef.current;
        // Smooth critically-damped lerp at 60fps
        const factor = 0.22;
        const nScale = cur.scale + (tgt.scale - cur.scale) * factor;
        const nTx = cur.tx + (tgt.tx - cur.tx) * factor;
        const nTy = cur.ty + (tgt.ty - cur.ty) * factor;

        const done =
          Math.abs(tgt.scale - nScale) < 0.002 &&
          Math.abs(tgt.tx - nTx) < 0.35 &&
          Math.abs(tgt.ty - nTy) < 0.35;

        const next = done ? tgt : { scale: nScale, tx: nTx, ty: nTy };
        curCamRef.current = next;
        applyTransformToDom(next);

        if (done) {
          rafRef.current = null;
          const finalRounded = Math.round(next.scale * 10) / 10;
          if (finalRounded !== lastReportedZoomRef.current) {
            lastReportedZoomRef.current = finalRounded;
            setDisplayZoom(finalRounded);
          }
        } else {
          rafRef.current = requestAnimationFrame(tick);
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [applyTransformToDom]
  );

  // Reset camera cleanly when switching municipality
  useEffect(() => {
    setCameraImmediate({ scale: 1, tx: 0, ty: 0 });
    lastReportedZoomRef.current = 1;
    setDisplayZoom(1);
  }, [resolvedLgu?.psgc, setCameraImmediate]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const zoomAroundViewportPoint = useCallback(
    (multiplier: number, localX?: number, localY?: number) => {
      const box = viewportRef.current?.getBoundingClientRect();
      if (!box || box.width <= 0 || box.height <= 0) return;
      const cur = tgtCamRef.current;
      const nextScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cur.scale * multiplier));
      const pivotX = localX !== undefined ? localX : box.width / 2;
      const pivotY = localY !== undefined ? localY : box.height / 2;
      const ratio = nextScale / cur.scale;
      const nextTx = pivotX - (pivotX - cur.tx) * ratio;
      const nextTy = pivotY - (pivotY - cur.ty) * ratio;
      animateCameraTo({ scale: nextScale, tx: nextTx, ty: nextTy });
    },
    [animateCameraTo]
  );

  // Smoothly pan & zoom directly onto any barangay's SVG centroid (used when clicking Top Barangays)
  const focusBarangayOnMap = useCallback(
    (svgX: number, svgY: number) => {
      const box = viewportRef.current?.getBoundingClientRect();
      if (!box || box.width <= 0 || box.height <= 0) return;
      const fitScale = Math.min(box.width / baseBox.w, box.height / baseBox.h);
      const renderedW = baseBox.w * fitScale;
      const renderedH = baseBox.h * fitScale;
      const offsetX = (box.width - renderedW) / 2;
      const offsetY = (box.height - renderedH) / 2;

      const stagePtX = offsetX + (svgX - baseBox.x) * fitScale;
      const stagePtY = offsetY + (svgY - baseBox.y) * fitScale;
      const targetZoom = Math.max(2.3, Math.min(3.2, tgtCamRef.current.scale));

      animateCameraTo({
        scale: targetZoom,
        tx: box.width / 2 - stagePtX * targetZoom,
        ty: box.height / 2 - stagePtY * targetZoom,
      });
    },
    [baseBox, animateCameraTo]
  );

  const handleWheelZoom = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (!mapData) return;
      const isPinchWheel = e.ctrlKey || e.metaKey;
      const isZoomed = curCamRef.current.scale > 1.03;
      if (!isPinchWheel && !isZoomed) return;
      e.preventDefault();
      const box = viewportRef.current?.getBoundingClientRect();
      if (!box) return;
      const dir = e.deltaY < 0 ? 1.24 : 1 / 1.24;
      zoomAroundViewportPoint(dir, e.clientX - box.left, e.clientY - box.top);
    },
    [mapData, zoomAroundViewportPoint]
  );

  const handleDoubleClickZoom = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!mapData) return;
      const box = viewportRef.current?.getBoundingClientRect();
      if (!box) return;
      if (curCamRef.current.scale > 2.4) {
        animateCameraTo({ scale: 1, tx: 0, ty: 0 });
      } else {
        zoomAroundViewportPoint(1.85, e.clientX - box.left, e.clientY - box.top);
      }
    },
    [mapData, animateCameraTo, zoomAroundViewportPoint]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!mapData) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const box = viewportRef.current?.getBoundingClientRect();
      if (!box) return;

      if (activePointersRef.current.size === 2) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2 - box.left;
        const midY = (pts[0].y + pts[1].y) / 2 - box.top;
        gestureRef.current = {
          mode: 'pinch',
          startClientX: midX,
          startClientY: midY,
          startCam: { ...curCamRef.current },
          startDist: Math.max(10, dist),
          startMidLocalX: midX,
          startMidLocalY: midY,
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
          startCam: { ...curCamRef.current },
          startDist: 1,
          startMidLocalX: 0,
          startMidLocalY: 0,
          moved: false,
        };
      }
    },
    [mapData]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!activePointersRef.current.has(e.pointerId)) return;
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      const box = viewportRef.current?.getBoundingClientRect();
      if (!box || box.width <= 0 || box.height <= 0) return;

      if (activePointersRef.current.size === 2 && gestureRef.current.mode === 'pinch') {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2 - box.left;
        const midY = (pts[0].y + pts[1].y) / 2 - box.top;
        const g = gestureRef.current;

        const nextScale = Math.max(
          MIN_ZOOM,
          Math.min(MAX_ZOOM, g.startCam.scale * (dist / g.startDist))
        );
        const ratio = nextScale / g.startCam.scale;
        const nextTx = midX - (g.startMidLocalX - g.startCam.tx) * ratio;
        const nextTy = midY - (g.startMidLocalY - g.startCam.ty) * ratio;
        setCameraImmediate({ scale: nextScale, tx: nextTx, ty: nextTy });
        return;
      }

      if (activePointersRef.current.size === 1 && gestureRef.current.mode === 'pan') {
        const g = gestureRef.current;
        if (g.startCam.scale <= 1.03) return;
        const dx = e.clientX - g.startClientX;
        const dy = e.clientY - g.startClientY;
        if (!g.moved && Math.hypot(dx, dy) < 5) return;

        if (!g.moved) {
          g.moved = true;
          setIsDraggingMap(true);
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }

        setCameraImmediate({
          scale: g.startCam.scale,
          tx: g.startCam.tx + dx,
          ty: g.startCam.ty + dy,
        });
      }
    },
    [setCameraImmediate]
  );

  const handlePointerUpOrCancel = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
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
      approvedCrossLguReferrals,
      includeApprovedCrossLgu: includeCrossLguResidents,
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
    approvedCrossLguReferrals,
    includeCrossLguResidents,
  ]);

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

  const topLabelPsgcSet = useMemo(() => {
    const set = new Set<string>();
    for (const item of sortedRanking.slice(0, 12)) {
      if (item.partners > 0) set.add(item.psgc);
    }
    return set;
  }, [sortedRanking]);

  const activeInspectPsgc = hoveredPsgc || pinnedPsgc;
  const activeInspectStat = activeInspectPsgc ? heatmap.byPsgc[activeInspectPsgc] || null : null;

  // Dynamic zoom-compensated SVG typography (compact barangay labels to prevent crowding)
  const span = Math.max(baseBox.w, baseBox.h);
  const labelFontSize = useMemo(() => {
    const count = mapData?.barangays.length || 20;
    const densityFactor = count > 60 ? 0.0095 : count > 35 ? 0.012 : 0.0145;
    const baseSize = Math.max(0.45, Math.min(2.1, span * densityFactor));
    return baseSize / Math.pow(Math.max(1, displayZoom), 0.78);
  }, [span, mapData?.barangays.length, displayZoom]);

  const neighborLabelFontSize = useMemo(() => {
    const baseSize = Math.max(0.95, Math.min(3.2, span * 0.022));
    return baseSize / Math.pow(Math.max(1, displayZoom), 0.72);
  }, [span, displayZoom]);

  const bleedStrokeWidth = useMemo(() => {
    return Math.max(0.28, Math.min(1.15, span * 0.0095));
  }, [span]);

  const neighborBleedWidth = useMemo(() => {
    return Math.max(0.35, Math.min(1.3, span * 0.011));
  }, [span]);

  const forestPatternSize = useMemo(() => {
    return Math.max(1.2, Math.min(4.2, span * 0.028));
  }, [span]);

  if (!resolvedLgu) {
    return null;
  }

  const baseViewBoxStr = `${baseBox.x.toFixed(2)} ${baseBox.y.toFixed(2)} ${baseBox.w.toFixed(2)} ${baseBox.h.toFixed(2)}`;
  const isZoomedIn = displayZoom > 1.05;

  const highlightedBarangayPolys = mapData
    ? mapData.barangays.filter((b) => {
        const isSearchMatch =
          Boolean(brgySearch.trim()) &&
          b.name.toLowerCase().includes(brgySearch.trim().toLowerCase());
        return b.psgc === hoveredPsgc || b.psgc === pinnedPsgc || isSearchMatch;
      })
    : [];

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      {/* Header + Controls (Yearly / Total Selector + Partners / Couples Toggle) */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <div
              className="w-7 h-7 rounded-lg text-white flex items-center justify-center shrink-0 shadow-2xs"
              style={{ backgroundColor: activeMuniStyle.accentHex }}
            >
              <Layers className="w-3.5 h-3.5" />
            </div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight truncate">
              {resolvedLgu.name} Barangay Heat Map
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
              {resolvedLgu.district}
            </span>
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
            {includeCrossLguResidents && heatmap.includedCrossLguCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono-tabular inline-flex items-center gap-1">
                <UserCheck className="w-3 h-3" />
                <span>+{heatmap.includedCrossLguCount} Cross-LGU</span>
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            Seamless barangay map of {resolvedLgu.name} matching the Iloilo Login Map. Pinch,
            double-tap, or use zoom controls to inspect every barangay.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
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

          {heatmap.availableApprovedCrossLguCount > 0 && (
            <button
              type="button"
              onClick={() => setIncludeCrossLguResidents((v) => !v)}
              title="Optionally layer approved Cross-LGU Residents onto this municipality's barangay heat map (does not change Provincial or Consolidated Report totals)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                includeCrossLguResidents
                  ? 'bg-emerald-700 border-emerald-700 text-white shadow-2xs'
                  : 'bg-white border-slate-300 text-slate-700 hover:border-emerald-400 hover:text-emerald-800'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                {includeCrossLguResidents ? 'Cross-LGU Included' : 'Include Cross-LGU'}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular leading-none ${
                  includeCrossLguResidents
                    ? 'bg-white/20 text-white'
                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                }`}
              >
                +{heatmap.availableApprovedCrossLguCount}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Split: Full-Width Showcase (Map 8/12 + Ranking 4/12 on lg+) or Stacked if compact */}
      <div
        className={`grid grid-cols-1 ${
          compact ? '' : 'lg:grid-cols-12'
        } divide-y ${compact ? '' : 'lg:divide-y-0 lg:divide-x'} divide-slate-200`}
      >
        {/* Left / Primary: Seamless Login-Style GPU-Composited Barangay Map */}
        <div
          className={`${compact ? '' : 'lg:col-span-8'} flex flex-col`}
          style={{ backgroundColor: MAP_BG_HEX }}
        >
          <div
            ref={viewportRef}
            onWheel={handleWheelZoom}
            onDoubleClick={handleDoubleClickZoom}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUpOrCancel}
            onPointerCancel={handlePointerUpOrCancel}
            className={`relative flex-1 min-h-[360px] sm:min-h-[450px] lg:min-h-[520px] flex items-center justify-center overflow-hidden ${
              isZoomedIn
                ? isDraggingMap
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
                : 'cursor-default'
            }`}
            style={{
              contain: 'layout paint style',
              touchAction: isZoomedIn ? 'none' : 'pinch-zoom pan-y',
            }}
          >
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
              <div
                ref={stageRef}
                className="w-full h-[360px] sm:h-[450px] lg:h-[520px]"
                style={{
                  transformOrigin: '0 0',
                  backfaceVisibility: 'hidden',
                }}
              >
                <svg
                  ref={svgRef}
                  viewBox={baseViewBoxStr}
                  preserveAspectRatio="xMidYMid meet"
                  shapeRendering="geometricPrecision"
                  className="w-full h-full select-none block"
                  style={{ overflow: 'visible' }}
                  role="img"
                  aria-label={`${resolvedLgu.name} Barangay Address Heat Map`}
                >
                  <defs>
                    {muniPerimeterPath && (
                      <clipPath id={`brgy-card-clip-${mapData.psgc}`}>
                        <path d={muniPerimeterPath} />
                      </clipPath>
                    )}
                    {mapData.hasForestReserve && (
                      <pattern
                        id={`brgy-card-forest-${mapData.psgc}`}
                        width={forestPatternSize}
                        height={forestPatternSize}
                        patternUnits="userSpaceOnUse"
                        patternTransform="rotate(45)"
                      >
                        <rect
                          width={forestPatternSize}
                          height={forestPatternSize}
                          fill="#dcfce7"
                        />
                        <line
                          x1="0"
                          y1="0"
                          x2="0"
                          y2={forestPatternSize}
                          stroke="#4ade80"
                          strokeWidth={forestPatternSize * 0.24}
                        />
                      </pattern>
                    )}
                    <filter
                      id={`brgy-muni-shadow-${mapData.psgc}`}
                      x="-8%"
                      y="-8%"
                      width="116%"
                      height="116%"
                    >
                      <feDropShadow
                        dx="0"
                        dy="0.4"
                        stdDeviation="0.9"
                        floodColor="#0f172a"
                        floodOpacity="0.16"
                      />
                    </filter>
                  </defs>

                  {/* Surrounding Iloilo Neighboring Municipalities (exact Login Map zoomed geographic context) */}
                  {surroundingLgus.length > 0 && (
                    <g className="pointer-events-none" aria-hidden="true">
                      {/* Neighbor seamless bleed layer */}
                      {surroundingLgus.map(({ lgu, fill }) => (
                        <path
                          key={`nbr-bleed-${lgu.psgc}`}
                          d={lgu.path}
                          fill={fill}
                          stroke={fill}
                          strokeWidth={neighborBleedWidth}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                        />
                      ))}
                      {/* Neighbor crisp shared borders */}
                      {surroundingLgus.map(({ lgu, fill, stroke }) => (
                        <path
                          key={`nbr-${lgu.psgc}`}
                          d={lgu.path}
                          fill={fill}
                          stroke={stroke}
                          strokeWidth={0.9}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                      {/* Subtle neighbor town names */}
                      {surroundingLgus.map(({ lgu, isSameDistrict }) => (
                        <text
                          key={`nbr-lbl-${lgu.psgc}`}
                          x={lgu.labelX}
                          y={lgu.labelY}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={neighborLabelFontSize}
                          fontWeight={600}
                          fill={isSameDistrict ? '#475569' : '#64748b'}
                          fillOpacity={0.72}
                          stroke="#ffffff"
                          strokeOpacity={0.65}
                          strokeWidth={neighborLabelFontSize * 0.24}
                          paintOrder="stroke"
                        >
                          {lgu.name.replace(/^City of /, '')}
                        </text>
                      ))}
                    </g>
                  )}

                  {/* 1:1 Login-Map Municipal Base Silhouette (subtle elevation shadow + Forest Reserve hatch when applicable) */}
                  {muniPerimeterPath && (
                    <path
                      d={muniPerimeterPath}
                      fill={
                        mapData.hasForestReserve
                          ? `url(#brgy-card-forest-${mapData.psgc})`
                          : activeMuniStyle.zeroFill
                      }
                      stroke="none"
                      filter={`url(#brgy-muni-shadow-${mapData.psgc})`}
                    >
                      {mapData.hasForestReserve && (
                        <title>
                          {mapData.forestReserveLabel || 'Forest Reserve / Watershed'}
                        </title>
                      )}
                    </path>
                  )}

                  {/* Seamless 3-Layer Barangay Choropleth strictly clipped to 1:1 Login-Map Municipal Perimeter */}
                  <g
                    clipPath={
                      muniPerimeterPath ? `url(#brgy-card-clip-${mapData.psgc})` : undefined
                    }
                  >
                    {/* Layer 1: Seamless Fill-Bleed Underlay — eliminates 100% of sub-pixel gaps between barangays & perimeter slivers */}
                    <g className="pointer-events-none" aria-hidden="true">
                      {mapData.barangays.map((b) => {
                        const stat = heatmap.byPsgc[b.psgc];
                        const val = stat
                          ? countMode === 'partners'
                            ? stat.partners
                            : stat.uniqueCouples
                          : 0;
                        const swatch = getCoolChoroplethSwatch(val, maxMetric);
                        const fill = val === 0 ? activeMuniStyle.zeroFill : swatch.fill;
                        return (
                          <path
                            key={`bleed-${b.psgc}`}
                            d={b.path}
                            fill={fill}
                            stroke={fill}
                            strokeWidth={bleedStrokeWidth}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                        );
                      })}
                    </g>

                    {/* Layer 2: Interactive Barangay Polygons with crisp non-scaling shared borders */}
                    <g>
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

                        const fill =
                          val === 0
                            ? isHighlighted
                              ? activeMuniStyle.zeroHover
                              : activeMuniStyle.zeroFill
                            : isHighlighted
                            ? swatch.hoverFill
                            : swatch.fill;
                        const stroke = val === 0 ? activeMuniStyle.zeroStroke : swatch.stroke;

                        return (
                          <path
                            key={b.psgc}
                            d={b.path}
                            fill={fill}
                            stroke={stroke}
                            strokeWidth={0.9}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            vectorEffect="non-scaling-stroke"
                            onMouseEnter={() => setHoveredPsgc(b.psgc)}
                            onMouseLeave={() =>
                              setHoveredPsgc((cur) => (cur === b.psgc ? null : cur))
                            }
                            onClick={() => {
                              if (suppressNextClickRef.current) return;
                              setPinnedPsgc((cur) => (cur === b.psgc ? null : b.psgc));
                            }}
                            style={{
                              cursor: 'pointer',
                              transition: 'fill 150ms ease, stroke 150ms ease',
                            }}
                          >
                            <title>
                              {`Brgy. ${b.name}: ${stat?.partners || 0} partners (${
                                stat?.grooms || 0
                              } G, ${stat?.brides || 0} B) · ${stat?.uniqueCouples || 0} couples`}
                            </title>
                          </path>
                        );
                      })}
                    </g>

                    {/* Layer 2b: Highlighted / Hovered / Pinned Barangay Crisp Outline on top (never clipped by neighbors) */}
                    {highlightedBarangayPolys.length > 0 && (
                      <g className="pointer-events-none">
                        {highlightedBarangayPolys.map((b) => (
                          <path
                            key={`hi-${b.psgc}`}
                            d={b.path}
                            fill="none"
                            stroke="#0f172a"
                            strokeWidth={1.9}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            vectorEffect="non-scaling-stroke"
                          />
                        ))}
                      </g>
                    )}

                    {/* Layer 3: Crisp Compact Zoom-Adaptive Barangay Labels (with overlap de-crowding) */}
                    <g className="pointer-events-none">
                      {(() => {
                        const placedBoxes: Array<{
                          x1: number;
                          y1: number;
                          x2: number;
                          y2: number;
                        }> = [];

                        const candidates = mapData.barangays
                          .map((b) => {
                            const stat = heatmap.byPsgc[b.psgc];
                            const val = stat
                              ? countMode === 'partners'
                                ? stat.partners
                                : stat.uniqueCouples
                              : 0;
                            const isHovered = hoveredPsgc === b.psgc;
                            const isPinned = pinnedPsgc === b.psgc;
                            const isSearchMatch =
                              Boolean(brgySearch.trim()) &&
                              b.name.toLowerCase().includes(brgySearch.trim().toLowerCase());
                            const isHighlighted = isHovered || isPinned || isSearchMatch;
                            return { b, val, isHovered, isHighlighted };
                          })
                          // Prioritize highlighted & higher-count barangays first so they win tight spaces
                          .sort((a, z) => {
                            if (a.isHighlighted !== z.isHighlighted) {
                              return a.isHighlighted ? -1 : 1;
                            }
                            return z.val - a.val;
                          });

                        const visibleItems: typeof candidates = [];
                        for (const item of candidates) {
                          const { b, val, isHighlighted } = item;
                          const showLabel =
                            isHighlighted ||
                            displayZoom >= 1.55 ||
                            mapData.barangays.length <= 24 ||
                            (mapData.barangays.length <= 42 && val > 0) ||
                            topLabelPsgcSet.has(b.psgc);

                          if (!showLabel) continue;

                          const fs = isHighlighted ? labelFontSize * 1.2 : labelFontSize;
                          const estHalfW = Math.max(fs * 1.5, b.name.length * fs * 0.28);
                          const estHalfH = fs * 0.62;
                          const box = {
                            x1: b.labelX - estHalfW,
                            y1: b.labelY - estHalfH,
                            x2: b.labelX + estHalfW,
                            y2: b.labelY + estHalfH,
                          };

                          if (!isHighlighted && displayZoom < 2.6) {
                            const overlaps = placedBoxes.some(
                              (p) =>
                                box.x1 < p.x2 &&
                                box.x2 > p.x1 &&
                                box.y1 < p.y2 &&
                                box.y2 > p.y1
                            );
                            if (overlaps) continue;
                          }

                          placedBoxes.push(box);
                          visibleItems.push(item);
                        }

                        // Render highlighted labels last so they paint cleanly on top
                        return visibleItems.reverse().map(({ b, val, isHovered, isHighlighted }) => {
                          const swatch = getCoolChoroplethSwatch(val, maxMetric);
                          const fs = isHighlighted ? labelFontSize * 1.2 : labelFontSize;
                          return (
                            <text
                              key={`lbl-${b.psgc}`}
                              x={b.labelX}
                              y={b.labelY}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fontSize={fs}
                              fontWeight={val > 0 || isHighlighted ? 700 : 500}
                              letterSpacing="-0.01em"
                              fill={swatch.tier >= 4 && !isHovered ? '#ffffff' : '#0f172a'}
                              stroke={swatch.tier >= 4 && !isHovered ? '#0f3a60' : '#ffffff'}
                              strokeWidth={fs * 0.22}
                              paintOrder="stroke"
                            >
                              {b.name}
                            </text>
                          );
                        });
                      })()}
                    </g>
                  </g>

                  {/* Crisp 1:1 Reconciled Municipal Outer Perimeter Outline (white cartographic halo + dark border) */}
                  {muniPerimeterPath && (
                    <g className="pointer-events-none">
                      <path
                        d={muniPerimeterPath}
                        fill="none"
                        stroke="#ffffff"
                        strokeOpacity={0.78}
                        strokeWidth={3.3}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                      />
                      <path
                        d={muniPerimeterPath}
                        fill="none"
                        stroke="#0f172a"
                        strokeWidth={1.85}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </g>
                  )}
                </svg>
              </div>
            )}

            {/* Floating Zoom / Pan Controls (Top-Right of Map Stage — touch-friendly) */}
            {mapData && mapData.barangays.length > 0 && (
              <div className="no-print absolute top-3 right-3 z-20 flex flex-col items-end gap-1.5">
                <div className="inline-flex items-center gap-1 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl p-1 shadow-sm">
                  <button
                    type="button"
                    onClick={() => zoomAroundViewportPoint(1.45)}
                    disabled={displayZoom >= MAX_ZOOM - 0.05}
                    className="w-8 h-8 rounded-lg hover:bg-slate-100 disabled:opacity-40 text-slate-800 flex items-center justify-center cursor-pointer transition"
                    title="Zoom in"
                    aria-label="Zoom in barangay map"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => zoomAroundViewportPoint(1 / 1.45)}
                    disabled={!isZoomedIn}
                    className="w-8 h-8 rounded-lg hover:bg-slate-100 disabled:opacity-40 text-slate-800 flex items-center justify-center cursor-pointer transition"
                    title="Zoom out"
                    aria-label="Zoom out barangay map"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => animateCameraTo({ scale: 1, tx: 0, ty: 0 })}
                    disabled={!isZoomedIn}
                    className="px-2 h-8 rounded-lg hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-[11px] font-mono-tabular font-bold inline-flex items-center gap-1 cursor-pointer transition"
                    title="Reset map zoom"
                    aria-label="Reset barangay map zoom"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>{displayZoom.toFixed(1)}×</span>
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
              {COOL_CHOROPLETH_LEGEND.map((step, idx) => (
                <span key={step.label} className="inline-flex items-center gap-1 text-slate-600">
                  <span
                    className="w-3 h-3 rounded-xs border"
                    style={{
                      backgroundColor: idx === 0 ? activeMuniStyle.zeroFill : step.fill,
                      borderColor: idx === 0 ? activeMuniStyle.zeroStroke : step.border,
                    }}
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
                  No PMO-certified couples{' '}
                  {periodLabel
                    ? `in ${periodLabel}`
                    : selectedYear === 'all'
                    ? 'yet'
                    : `in ${selectedYear}`}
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
