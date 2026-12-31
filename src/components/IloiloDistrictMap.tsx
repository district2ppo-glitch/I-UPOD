import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ILOILO_MAP_LGUS, ILOILO_MAP_VIEWBOX, IloiloMapLgu } from '../data/iloiloMapPaths';
import { CoupleRecord, FormQuestionField, Municipality, User } from '../types';
import { Search, ArrowLeft } from 'lucide-react';
import { userCanSignInAtMunicipality } from '../utils/staffScopeUtils';
import {
  BarangayHeatCountMode,
  computeMunicipalityBarangayHeatmap,
  getCachedMunicipalityBarangayMap,
  getCoolChoroplethSwatch,
  loadMunicipalityBarangayMap,
  MunicipalityBarangayMapData,
} from '../utils/barangayHeatmapUtils';

export function normalizeIloiloLguName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^municipality\s+of\s+/i, '')
    .replace(/^city\s+of\s+/i, '')
    .replace(/\s+city$/i, '')
    .replace(/[^a-z0-9]/g, '');
}

export const ILOILO_DISTRICT_LIST = [
  'All Districts',
  '1st Congressional District',
  '2nd Congressional District',
  '3rd Congressional District',
  '4th Congressional District',
  '5th Congressional District',
] as const;

interface DistrictPalette {
  short: string;
  baseFill: string;
  activeFill: string;
  hoverFill: string;
  selectedFill: string;
  stroke: string;
  dotColor: string;
}

export const DISTRICT_PALETTES: Record<string, DistrictPalette> = {
  '1st Congressional District': {
    short: '1st District',
    baseFill: '#67e8f9',
    activeFill: '#22d3ee',
    hoverFill: '#06b6d4',
    selectedFill: '#0e7490',
    stroke: '#155e75',
    dotColor: '#0e7490',
  },
  '2nd Congressional District': {
    short: '2nd District',
    baseFill: '#93c5fd',
    activeFill: '#60a5fa',
    hoverFill: '#3b82f6',
    selectedFill: '#1d4ed8',
    stroke: '#1e40af',
    dotColor: '#1d4ed8',
  },
  '3rd Congressional District': {
    short: '3rd District',
    baseFill: '#c4b5fd',
    activeFill: '#a78bfa',
    hoverFill: '#8b5cf6',
    selectedFill: '#6d28d9',
    stroke: '#5b21b6',
    dotColor: '#6d28d9',
  },
  '4th Congressional District': {
    short: '4th District',
    baseFill: '#fcd34d',
    activeFill: '#fbbf24',
    hoverFill: '#f59e0b',
    selectedFill: '#b45309',
    stroke: '#92400e',
    dotColor: '#b45309',
  },
  '5th Congressional District': {
    short: '5th District',
    baseFill: '#86efac',
    activeFill: '#4ade80',
    hoverFill: '#22c55e',
    selectedFill: '#15803d',
    stroke: '#166534',
    dotColor: '#15803d',
  },
};

interface MunicipalColorSwatch {
  fill: string;
  hover: string;
  selected: string;
  stroke: string;
}

const MUNICIPAL_ZOOM_PALETTE: MunicipalColorSwatch[] = [
  { fill: '#7dd3fc', hover: '#38bdf8', selected: '#0284c7', stroke: '#0369a1' }, // Sky
  { fill: '#fdba74', hover: '#fb923c', selected: '#ea580c', stroke: '#9a3412' }, // Apricot
  { fill: '#6ee7b7', hover: '#34d399', selected: '#059669', stroke: '#065f46' }, // Mint
  { fill: '#c4b5fd', hover: '#a78bfa', selected: '#7c3aed', stroke: '#5b21b6' }, // Lavender
  { fill: '#fda4af', hover: '#fb7185', selected: '#e11d48', stroke: '#9f1239' }, // Coral Rose
  { fill: '#fde047', hover: '#facc15', selected: '#ca8a04', stroke: '#854d0e' }, // Sunlit Gold
  { fill: '#5eead4', hover: '#2dd4bf', selected: '#0d9488', stroke: '#115e59' }, // Aqua Teal
  { fill: '#bef264', hover: '#a3e635', selected: '#65a30d', stroke: '#3f6212' }, // Meadow Lime
  { fill: '#a5b4fc', hover: '#818cf8', selected: '#4f46e5', stroke: '#3730a3' }, // Periwinkle
  { fill: '#f0abfc', hover: '#e879f9', selected: '#c026d3', stroke: '#86198f' }, // Orchid Pink
  { fill: '#fcd34d', hover: '#f59e0b', selected: '#b45309', stroke: '#78350f' }, // Warm Ochre
];

export const MUNICIPAL_PALETTE_BY_PSGC: Record<string, MunicipalColorSwatch> = (() => {
  const byDistrict = new Map<string, IloiloMapLgu[]>();
  for (const lgu of ILOILO_MAP_LGUS) {
    if (!lgu.isProvinceLgu) continue;
    const list = byDistrict.get(lgu.district) || [];
    list.push(lgu);
    byDistrict.set(lgu.district, list);
  }
  const map: Record<string, MunicipalColorSwatch> = {};
  for (const list of byDistrict.values()) {
    list.forEach((lgu, idx) => {
      map[lgu.psgc] = MUNICIPAL_ZOOM_PALETTE[idx % MUNICIPAL_ZOOM_PALETTE.length];
    });
  }
  return map;
})();

function computePathBounds(paths: string[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const coordRe = /(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g;
  for (const p of paths) {
    let match: RegExpExecArray | null;
    coordRe.lastIndex = 0;
    while ((match = coordRe.exec(p)) !== null) {
      const x = parseFloat(match[1]);
      const y = parseFloat(match[2]);
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

const DISTRICT_TO_DISTRICT_BORDER_PATH: string = (() => {
  const edgeOwners = new Map<
    string,
    { x1: number; y1: number; x2: number; y2: number; districts: Set<string> }
  >();
  const coordRe = /(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g;

  for (const lgu of ILOILO_MAP_LGUS) {
    const distTag = lgu.isProvinceLgu ? lgu.district : '__HUC_ILOILO_CITY__';
    const subpaths = lgu.path.split('M').slice(1);
    for (const sub of subpaths) {
      const pts: Array<[number, number]> = [];
      coordRe.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = coordRe.exec(sub)) !== null) {
        const x = parseFloat(m[1]);
        const y = parseFloat(m[2]);
        if (pts.length > 0 && pts[pts.length - 1][0] === x && pts[pts.length - 1][1] === y) continue;
        pts.push([x, y]);
      }
      if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) {
        pts.pop();
      }
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 1) % pts.length];
        const k1 = `${x1},${y1}|${x2},${y2}`;
        const k2 = `${x2},${y2}|${x1},${y1}`;
        const key = k1 < k2 ? k1 : k2;
        const entry = edgeOwners.get(key);
        if (entry) {
          entry.districts.add(distTag);
        } else {
          edgeOwners.set(key, { x1, y1, x2, y2, districts: new Set([distTag]) });
        }
      }
    }
  }

  const segs: string[] = [];
  for (const edge of edgeOwners.values()) {
    if (edge.districts.size >= 2) {
      segs.push(`M${edge.x1},${edge.y1}L${edge.x2},${edge.y2}`);
    }
  }
  return segs.join('');
})();

export function blendHexWithBg(hex: string, bgHex: string, ratio: number): string {
  const parse = (h: string): [number, number, number] => {
    const clean = h.replace('#', '');
    if (clean.length !== 6) return [226, 232, 240];
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  };
  const [r1, g1, b1] = parse(hex);
  const [r2, g2, b2] = parse(bgHex);
  const mix = (a: number, b: number) => Math.round(a * ratio + b * (1 - ratio));
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(mix(r1, r2))}${toHex(mix(g1, g2))}${toHex(mix(b1, b2))}`;
}

const PROVINCE_TIGHT_VIEWBOX = (() => {
  const targets = ILOILO_MAP_LGUS.filter((l) => l.isProvinceLgu);
  const bounds = computePathBounds(targets.map((t) => t.path));
  if (!bounds) return ILOILO_MAP_VIEWBOX;
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const padX = Math.max(8, width * 0.03);
  const padY = Math.max(8, height * 0.03);
  return `${(bounds.minX - padX).toFixed(1)} ${(bounds.minY - padY).toFixed(1)} ${(width + padX * 2).toFixed(1)} ${(height + padY * 2).toFixed(1)}`;
})();

function computeDistrictViewBox(districtFilter: string): string {
  if (districtFilter === 'All Districts') return PROVINCE_TIGHT_VIEWBOX;

  const targets = ILOILO_MAP_LGUS.filter(
    (l) => l.isProvinceLgu && l.district === districtFilter
  );
  if (targets.length === 0) return PROVINCE_TIGHT_VIEWBOX;

  const bounds = computePathBounds(targets.map((t) => t.path));
  if (!bounds) return PROVINCE_TIGHT_VIEWBOX;

  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const padX = Math.max(6, width * 0.035);
  const padY = Math.max(6, height * 0.035);

  return `${(bounds.minX - padX).toFixed(1)} ${(bounds.minY - padY).toFixed(1)} ${(width + padX * 2).toFixed(1)} ${(height + padY * 2).toFixed(1)}`;
}

function computeMunicipalityViewBox(lgu: IloiloMapLgu): string {
  const bounds = computePathBounds([lgu.path]);
  if (!bounds) return computeDistrictViewBox(lgu.district);

  const width = Math.max(14, bounds.maxX - bounds.minX);
  const height = Math.max(14, bounds.maxY - bounds.minY);
  const padX = Math.max(6, width * 0.09);
  const padY = Math.max(6, height * 0.09);

  return `${(bounds.minX - padX).toFixed(1)} ${(bounds.minY - padY).toFixed(1)} ${(width + padX * 2).toFixed(1)} ${(height + padY * 2).toFixed(1)}`;
}

type ViewBoxTuple = [number, number, number, number];

function parseViewBox(vb: string): ViewBoxTuple {
  const parts = vb.trim().split(/\s+/).map(Number);
  if (parts.length === 4 && parts.every(Number.isFinite)) {
    return [parts[0], parts[1], parts[2], parts[3]];
  }
  return [0, 0, 800, 720];
}

function getViewBoxPixelProjection(
  vb: ViewBoxTuple,
  width: number,
  height: number
): { scale: number; ox: number; oy: number } {
  const [vx, vy, vw, vh] = vb;
  const safeW = Math.max(1, vw);
  const safeH = Math.max(1, vh);
  const scale = Math.min(width / safeW, height / safeH);
  const ox = (width - safeW * scale) / 2 - vx * scale;
  const oy = (height - safeH * scale) / 2 - vy * scale;
  return { scale, ox, oy };
}

/**
 * Pure GPU-composited FLIP zoom/pan hook for SVG maps.
 * - Commits the crisp destination `viewBox` ONCE (zero per-frame React re-renders,
 *   zero per-frame SVG path re-tessellation).
 * - Runs the entire zoom/pan transition on the GPU compositor thread using
 *   `transform: translate3d(tx, ty, 0) scale(k)` -> `translate3d(0, 0, 0) scale(1)`
 *   for locked 60/120 FPS motion, including seamless mid-flight interruption.
 */
function useGpuFlipMapZoom(
  stageRef: React.RefObject<HTMLDivElement | null>,
  targetViewBox: string,
  durationMs = 440
): void {
  const committedVbRef = useRef<ViewBoxTuple>(parseViewBox(targetViewBox));
  const initializedRef = useRef(false);

  useLayoutEffect(() => {
    const el = stageRef.current;
    const nextVb = parseViewBox(targetViewBox);

    if (!el) {
      committedVbRef.current = nextVb;
      return;
    }

    if (!initializedRef.current) {
      initializedRef.current = true;
      committedVbRef.current = nextVb;
      el.style.transition = 'none';
      el.style.transform = 'translate3d(0px, 0px, 0px) scale(1)';
      return;
    }

    const prevVb = committedVbRef.current;
    committedVbRef.current = nextVb;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (
      prefersReduced ||
      (Math.abs(prevVb[0] - nextVb[0]) < 0.15 &&
        Math.abs(prevVb[1] - nextVb[1]) < 0.15 &&
        Math.abs(prevVb[2] - nextVb[2]) < 0.15 &&
        Math.abs(prevVb[3] - nextVb[3]) < 0.15)
    ) {
      el.style.transition = 'none';
      el.style.transform = 'translate3d(0px, 0px, 0px) scale(1)';
      el.style.willChange = 'auto';
      return;
    }

    // Measure untransformed stage box dimensions
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    if (width <= 1 || height <= 1) {
      el.style.transition = 'none';
      el.style.transform = 'translate3d(0px, 0px, 0px) scale(1)';
      return;
    }

    // Capture live on-screen transform in case the user interrupted a zoom mid-flight
    let liveScale = 1;
    let liveTx = 0;
    let liveTy = 0;
    try {
      const computed = window.getComputedStyle(el).transform;
      if (computed && computed !== 'none') {
        const m = new DOMMatrixReadOnly(computed);
        if (Number.isFinite(m.a) && m.a > 0.01) {
          liveScale = m.a;
          liveTx = m.e;
          liveTy = m.f;
        }
      }
    } catch {
      // Fallback to resting previous viewBox
    }

    const prevProj = getViewBoxPixelProjection(prevVb, width, height);
    const nextProj = getViewBoxPixelProjection(nextVb, width, height);

    // Exact on-screen projection before this viewBox change
    const effScale = liveScale * prevProj.scale;
    const effOx = liveTx + liveScale * prevProj.ox;
    const effOy = liveTy + liveScale * prevProj.oy;

    // Exact inverse FLIP transform mapping new viewBox pixels back to previous screen position
    const k = effScale / nextProj.scale;
    const tx = effOx - k * nextProj.ox;
    const ty = effOy - k * nextProj.oy;

    // 1. Invert immediately before browser paint (0px visual jump)
    el.style.willChange = 'transform';
    el.style.transition = 'none';
    el.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0px) scale(${k.toFixed(5)})`;

    // Flush style so the browser locks the starting keyframe before transitioning
    void el.offsetWidth;

    let cleanedUp = false;
    const onEnd = (ev?: TransitionEvent) => {
      if (ev && ev.propertyName !== 'transform') return;
      if (cleanedUp) return;
      cleanedUp = true;
      el.style.willChange = 'auto';
      el.removeEventListener('transitionend', onEnd);
    };

    // 2. Play purely on the GPU compositor thread at 60/120 FPS
    el.addEventListener('transitionend', onEnd);
    el.style.transition = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
    el.style.transform = 'translate3d(0px, 0px, 0px) scale(1)';

    const fallbackTimer = window.setTimeout(() => onEnd(), durationMs + 80);
    return () => {
      window.clearTimeout(fallbackTimer);
      el.removeEventListener('transitionend', onEnd);
    };
  }, [stageRef, targetViewBox, durationMs]);
}

interface IloiloDistrictMapProps {
  municipalities: Municipality[];
  users: User[];
  selectedLguPsgc: string | null;
  onSelectLgu: (lgu: IloiloMapLgu) => void;
  onClearSelectedLgu?: () => void;
  selectedDistrictScope?: string;
  onSelectDistrictScope?: (district: string) => void;
  onSelectProvinceScope?: () => void;
  lockedDistrict?: string | null;
  statsByMuniId?: Record<string, { couples: number; conflicts: number; certificates: number }>;
  sizeVariant?: 'login' | 'stats';
  twoStepMapMode?: boolean;
  topLeftOverlay?: React.ReactNode;
  bottomRightOverlay?: React.ReactNode;
  /** When true (Dashboard map), zooming into a municipality overlays its official PSA/PSGC barangay boundaries as a choropleth heat map */
  enableBarangayOverlay?: boolean;
  barangayHeatmapCouples?: CoupleRecord[];
  barangayHeatmapFields?: FormQuestionField[];
  barangayHeatmapYear?: 'all' | number;
  barangayHeatmapCountMode?: BarangayHeatCountMode;
}

export const IloiloDistrictMap: React.FC<IloiloDistrictMapProps> = ({
  municipalities,
  users,
  selectedLguPsgc,
  onSelectLgu,
  onClearSelectedLgu,
  selectedDistrictScope,
  onSelectDistrictScope,
  onSelectProvinceScope,
  lockedDistrict = null,
  statsByMuniId,
  sizeVariant = 'login',
  twoStepMapMode = true,
  topLeftOverlay,
  bottomRightOverlay,
  enableBarangayOverlay = false,
  barangayHeatmapCouples,
  barangayHeatmapFields,
  barangayHeatmapYear = 'all',
  barangayHeatmapCountMode = 'partners',
}) => {
  const [internalDistrictFilter, setInternalDistrictFilter] = useState<string>(
    lockedDistrict || 'All Districts'
  );
  const [hoveredLgu, setHoveredLgu] = useState<IloiloMapLgu | null>(null);
  const [hoveredBarangayPsgc, setHoveredBarangayPsgc] = useState<string | null>(null);
  const [activeBarangayMap, setActiveBarangayMap] = useState<MunicipalityBarangayMapData | null>(
    null
  );
  const [searchText, setSearchText] = useState('');

  useEffect(() => {
    if (lockedDistrict) {
      setInternalDistrictFilter(lockedDistrict);
    } else if (selectedDistrictScope) {
      setInternalDistrictFilter(selectedDistrictScope);
    }
  }, [lockedDistrict, selectedDistrictScope]);

  const districtFilter = lockedDistrict || selectedDistrictScope || internalDistrictFilter;

  const handleDistrictChange = (dist: string) => {
    if (lockedDistrict && dist !== lockedDistrict) return;
    setInternalDistrictFilter(dist);
    onClearSelectedLgu?.();
    onSelectDistrictScope?.(dist);
  };

  const activeMuniByKey = useMemo(() => {
    const map = new Map<string, Municipality>();
    for (const m of municipalities) {
      map.set(normalizeIloiloLguName(m.name), m);
    }
    return map;
  }, [municipalities]);

  const staffCountByMuniId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of municipalities) {
      let count = 0;
      for (const u of users) {
        if (u.role === 'super_admin' || u.status !== 'Active') continue;
        if (userCanSignInAtMunicipality(u, m)) {
          count += 1;
        }
      }
      counts.set(m.id, count);
    }
    return counts;
  }, [users, municipalities]);

  const provinceLgus = useMemo(
    () => ILOILO_MAP_LGUS.filter((l) => l.isProvinceLgu),
    []
  );

  const selectedLguObj = useMemo(
    () => provinceLgus.find((l) => l.psgc === selectedLguPsgc) || null,
    [provinceLgus, selectedLguPsgc]
  );

  // Lazily load real barangay boundaries when zoomed into a municipality on Dashboard map
  useEffect(() => {
    setHoveredBarangayPsgc(null);
    if (!enableBarangayOverlay || !selectedLguObj) {
      setActiveBarangayMap(null);
      return;
    }
    const cached = getCachedMunicipalityBarangayMap(selectedLguObj.psgc);
    if (cached) {
      setActiveBarangayMap(cached);
      return;
    }
    let cancelled = false;
    loadMunicipalityBarangayMap(selectedLguObj.psgc).then((data) => {
      if (!cancelled) setActiveBarangayMap(data);
    });
    return () => {
      cancelled = true;
    };
  }, [enableBarangayOverlay, selectedLguObj]);

  const selectedMuniRecord = useMemo(
    () =>
      selectedLguObj
        ? activeMuniByKey.get(normalizeIloiloLguName(selectedLguObj.name)) || null
        : null,
    [selectedLguObj, activeMuniByKey]
  );

  const overlayHeatmap = useMemo(() => {
    if (!enableBarangayOverlay || !selectedLguObj || !activeBarangayMap) return null;
    if (activeBarangayMap.psgc !== selectedLguObj.psgc) return null;
    return computeMunicipalityBarangayHeatmap({
      couples: barangayHeatmapCouples || [],
      formFields: barangayHeatmapFields || [],
      municipalityId: selectedMuniRecord?.id || null,
      municipalityName: selectedLguObj.name,
      barangays: activeBarangayMap.barangays,
      selectedYear: barangayHeatmapYear,
    });
  }, [
    enableBarangayOverlay,
    selectedLguObj,
    activeBarangayMap,
    barangayHeatmapCouples,
    barangayHeatmapFields,
    selectedMuniRecord?.id,
    barangayHeatmapYear,
  ]);

  const hoveredBarangayStat =
    hoveredBarangayPsgc && overlayHeatmap
      ? overlayHeatmap.byPsgc[hoveredBarangayPsgc] || null
      : null;

  const isProvinceOverview =
    twoStepMapMode && districtFilter === 'All Districts' && !selectedLguObj;

  const targetViewBox = useMemo(() => {
    if (selectedLguObj) {
      return computeMunicipalityViewBox(selectedLguObj);
    }
    return computeDistrictViewBox(districtFilter);
  }, [selectedLguObj, districtFilter]);

  const mapStageRef = useRef<HTMLDivElement | null>(null);
  useGpuFlipMapZoom(mapStageRef, targetViewBox, 440);

  const filteredListForQuickJump = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return provinceLgus.filter((l) => {
      if (lockedDistrict && l.district !== lockedDistrict) return false;
      const matchDistrict =
        districtFilter === 'All Districts' || l.district === districtFilter;
      const matchQuery =
        !q ||
        l.name.toLowerCase().includes(q) ||
        l.district.toLowerCase().includes(q);
      return matchDistrict && matchQuery;
    });
  }, [provinceLgus, districtFilter, searchText, lockedDistrict]);

  const inspectedLgu = hoveredLgu || selectedLguObj || null;
  const inspectedMuni = inspectedLgu
    ? activeMuniByKey.get(normalizeIloiloLguName(inspectedLgu.name))
    : undefined;
  const inspectedStaffCount = inspectedMuni
    ? staffCountByMuniId.get(inspectedMuni.id) || 0
    : 0;
  const inspectedStats =
    inspectedMuni && statsByMuniId ? statsByMuniId[inspectedMuni.id] : undefined;

  const mapHeightClass =
    sizeVariant === 'login'
      ? 'h-[520px] sm:h-[620px] lg:h-[calc(100vh-14.5rem)] lg:min-h-[540px] lg:max-h-[720px]'
      : 'h-[460px] sm:h-[560px] lg:h-[620px]';

  const handleLguPolygonClick = (lgu: IloiloMapLgu) => {
    const isOutsideLocked = Boolean(lockedDistrict) && lgu.district !== lockedDistrict;
    if (isOutsideLocked) return;

    // Step 0 (Province Overview): Clicking any area zooms smoothly into its Congressional District
    if (isProvinceOverview) {
      handleDistrictChange(lgu.district);
      return;
    }

    // Step 2 (Municipality Zoomed):
    // - Clicking the same municipality zooms back out to its District
    // - Clicking another municipality is strictly limited to the active District
    if (selectedLguObj) {
      if (lgu.psgc === selectedLguObj.psgc) {
        onClearSelectedLgu?.();
        return;
      }
      if (lgu.district === districtFilter) {
        onSelectLgu(lgu);
      }
      return;
    }

    // Step 1 (District Zoomed):
    // - Clicking a surrounding district transitions smoothly to that district
    // - Clicking a municipality inside the current district zooms in to that municipality
    if (lgu.district !== districtFilter) {
      handleDistrictChange(lgu.district);
      return;
    }

    onSelectLgu(lgu);
  };

  const handleBackgroundClick = () => {
    if (selectedLguObj) {
      onClearSelectedLgu?.();
      return;
    }
    if (!lockedDistrict && districtFilter !== 'All Districts') {
      handleDistrictChange('All Districts');
      return;
    }
    if (!lockedDistrict && districtFilter === 'All Districts') {
      onSelectProvinceScope?.();
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`${
        sizeVariant === 'login' ? 'bg-white/85' : 'bg-white'
      } border border-slate-200/90 rounded-2xl shadow-xs`}
    >
      {/* Label-Free Full-Bleed Interactive SVG Map Stage */}
      <div
        className={`${
          sizeVariant === 'login' ? 'bg-[#eef6fb]/52' : 'bg-[#eef6fb]'
        } rounded-t-2xl`}
      >
        <div className="relative">
          <div
            className="rounded-t-2xl overflow-hidden"
            style={{ contain: 'layout paint style' }}
          >
            <div
              ref={mapStageRef}
              className="w-full"
              style={{
                transformOrigin: '0 0',
                backfaceVisibility: 'hidden',
              }}
            >
              <svg
                viewBox={targetViewBox}
                preserveAspectRatio="xMidYMid meet"
                className={`w-full ${mapHeightClass} select-none block`}
                style={{ overflow: 'visible' }}
                role="img"
                aria-label="Interactive Province of Iloilo District and Municipality Map"
              >
            {/* Clicking outside the Iloilo landmass zooms back out or opens Province Login */}
            <rect
              x="-5000"
              y="-5000"
              width="10000"
              height="10000"
              fill={sizeVariant === 'login' ? 'transparent' : '#eef6fb'}
              onClick={handleBackgroundClick}
              style={{
                cursor: selectedLguObj
                  ? 'zoom-out'
                  : !lockedDistrict && (districtFilter !== 'All Districts' || onSelectProvinceScope)
                  ? 'pointer'
                  : 'default',
              }}
            >
              {!selectedLguObj && !lockedDistrict && onSelectProvinceScope && (
                <title>Click outside the map for Province Login</title>
              )}
            </rect>

          {(() => {
            const dimBgHex = sizeVariant === 'login' ? '#f8fafc' : '#eef6fb';
            const bleedStrokeWidth = selectedLguObj
              ? 0.45
              : districtFilter === 'All Districts'
              ? 1.25
              : 0.75;

            const renderedLgus = ILOILO_MAP_LGUS.map((lgu) => {
              const isReferenceHuc = !lgu.isProvinceLgu;
              const palette = DISTRICT_PALETTES[lgu.district];
              const matchedMuni = activeMuniByKey.get(normalizeIloiloLguName(lgu.name));
              const isActivated = Boolean(matchedMuni);
              const isSelected = selectedLguPsgc === lgu.psgc;

              const isOutsideLockedDistrict =
                Boolean(lockedDistrict) && lgu.isProvinceLgu && lgu.district !== lockedDistrict;

              // At municipality zoom level, only municipalities inside the active district can be clicked
              const isOutsideCurrentDistrictInMuniZoom =
                Boolean(selectedLguObj) &&
                lgu.isProvinceLgu &&
                lgu.district !== districtFilter;

              const isBlocked = isOutsideLockedDistrict || isOutsideCurrentDistrictInMuniZoom;

              const isHovered =
                !isBlocked &&
                (isProvinceOverview
                  ? hoveredLgu?.district === lgu.district
                  : !selectedLguObj && hoveredLgu && hoveredLgu.district !== districtFilter
                  ? hoveredLgu.district === lgu.district && lgu.district === hoveredLgu.district
                  : hoveredLgu?.psgc === lgu.psgc);

              const isDimmed =
                isOutsideLockedDistrict ||
                (selectedLguObj
                  ? lgu.psgc !== selectedLguObj.psgc && lgu.isProvinceLgu
                  : districtFilter !== 'All Districts' &&
                    lgu.district !== districtFilter &&
                    lgu.isProvinceLgu);

              if (isReferenceHuc) {
                return {
                  lgu,
                  isReferenceHuc: true,
                  isActivated: false,
                  isSelected: false,
                  isBlocked: true,
                  isHovered: false,
                  fill: '#e2e8f0',
                  strokeColor: '#94a3b8',
                  strokeWidthPx: districtFilter === 'All Districts' ? 0.9 : 0.75,
                  showLabel: true,
                  fontSize: districtFilter === 'All Districts' ? 6.5 : 4.2,
                };
              }

              const muniSwatch = MUNICIPAL_PALETTE_BY_PSGC[lgu.psgc];
              const useIndividualMuniColors =
                !isProvinceOverview && lgu.district === districtFilter && Boolean(muniSwatch);

              let fill = palette ? palette.baseFill : '#f8fafc';
              let strokeColor = palette?.stroke || '#475569';

              if (isOutsideLockedDistrict || isOutsideCurrentDistrictInMuniZoom) {
                fill = '#e2e8f0';
                strokeColor = '#cbd5e1';
              } else if (useIndividualMuniColors && muniSwatch) {
                strokeColor = isSelected ? '#0f172a' : muniSwatch.stroke;
                if (isSelected) {
                  fill = muniSwatch.selected;
                } else if (isHovered) {
                  fill = muniSwatch.hover;
                } else {
                  fill = muniSwatch.fill;
                }
              } else if (isSelected && palette) {
                fill = palette.selectedFill;
                strokeColor = '#0f172a';
              } else if (isHovered && palette) {
                fill = palette.hoverFill;
              } else if (isActivated && palette) {
                fill = palette.activeFill;
              }

              // Use solid pre-blended fills instead of translucent opacity so adjacent municipalities & districts stay 100% seamless with zero hairline bleed
              if (isOutsideLockedDistrict || isOutsideCurrentDistrictInMuniZoom) {
                fill = blendHexWithBg('#e2e8f0', dimBgHex, 0.55);
                strokeColor = blendHexWithBg('#94a3b8', dimBgHex, 0.42);
              } else if (selectedLguObj && !isSelected) {
                fill = blendHexWithBg(fill, dimBgHex, 0.8);
                strokeColor = blendHexWithBg(strokeColor, dimBgHex, 0.72);
              } else if (isDimmed) {
                const factor = isHovered ? 0.72 : 0.38;
                fill = blendHexWithBg(fill, dimBgHex, factor);
                strokeColor = blendHexWithBg(strokeColor, dimBgHex, isHovered ? 0.65 : 0.42);
              }

              const strokeWidthPx = isSelected
                ? 1.7
                : isHovered && !isBlocked
                ? 1.45
                : isProvinceOverview
                ? 0.75
                : 0.95;

              const showLabel =
                !isOutsideLockedDistrict &&
                (isSelected
                  ? true
                  : selectedLguObj
                  ? lgu.district === districtFilter
                  : districtFilter !== 'All Districts'
                  ? lgu.district === districtFilter
                  : isActivated || hoveredLgu?.psgc === lgu.psgc);

              const fontSize = selectedLguObj
                ? 3.2
                : districtFilter === 'All Districts'
                ? 7.8
                : 5.2;

              return {
                lgu,
                isReferenceHuc: false,
                isActivated,
                isSelected,
                isBlocked,
                isHovered,
                fill,
                strokeColor,
                strokeWidthPx,
                showLabel,
                fontSize,
              };
            });

            const highlightedItems = renderedLgus.filter(
              (item) => !item.isReferenceHuc && (item.isSelected || item.isHovered)
            );

            return (
              <>
                {/* Layer 1: Seamless fill-bleed landmass underlay (eliminates sub-pixel SVG anti-aliasing gaps between municipalities & districts) */}
                <g className="pointer-events-none" aria-hidden="true">
                  {renderedLgus.map(({ lgu, fill }) => (
                    <path
                      key={`bleed-${lgu.psgc}`}
                      d={lgu.path}
                      fill={fill}
                      stroke={fill}
                      strokeWidth={bleedStrokeWidth}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  ))}
                </g>

                {/* Layer 2: Interactive municipalities with crisp non-scaling shared borders */}
                <g>
                  {renderedLgus.map((item) => {
                    const {
                      lgu,
                      isReferenceHuc,
                      isSelected,
                      isBlocked,
                      fill,
                      strokeColor,
                      strokeWidthPx,
                    } = item;

                    if (isReferenceHuc) {
                      return (
                        <path
                          key={lgu.psgc}
                          d={lgu.path}
                          fill={fill}
                          stroke={strokeColor}
                          strokeWidth={strokeWidthPx}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    }

                    return (
                      <path
                        key={lgu.psgc}
                        data-lgu-psgc={lgu.psgc}
                        d={lgu.path}
                        fill={fill}
                        stroke={strokeColor}
                        strokeWidth={strokeWidthPx}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleLguPolygonClick(lgu);
                        }}
                        onMouseEnter={() => {
                          if (!isBlocked) {
                            setHoveredLgu(lgu);
                          }
                        }}
                        onMouseLeave={() =>
                          setHoveredLgu((prev) => (prev?.psgc === lgu.psgc ? null : prev))
                        }
                        style={{
                          cursor: isBlocked
                            ? 'default'
                            : isSelected
                            ? 'zoom-out'
                            : 'pointer',
                          transition: 'fill 160ms ease, stroke 160ms ease',
                        }}
                      >
                        <title>
                          {isSelected
                            ? `${lgu.name} (Click again to zoom out)`
                            : isProvinceOverview
                            ? `${lgu.district} (${lgu.name})`
                            : `${lgu.name} · ${lgu.district}`}
                        </title>
                      </path>
                    );
                  })}
                </g>

                {/* Layer 2b: Seamless District-to-District Shared Boundary Lines */}
                {DISTRICT_TO_DISTRICT_BORDER_PATH && (
                  <path
                    d={DISTRICT_TO_DISTRICT_BORDER_PATH}
                    fill="none"
                    stroke={isProvinceOverview ? '#0f172a' : '#334155'}
                    strokeOpacity={isProvinceOverview ? 0.55 : 0.45}
                    strokeWidth={isProvinceOverview ? 1.55 : 1.25}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className="pointer-events-none"
                  />
                )}

                {/* Layer 2c: Hovered & Selected Perimeter Crisp Outline (never occluded by neighboring polygons) */}
                {highlightedItems.length > 0 && (
                  <g className="pointer-events-none">
                    {highlightedItems.map(({ lgu, isSelected, strokeColor }) => (
                      <path
                        key={`hi-${lgu.psgc}`}
                        d={lgu.path}
                        fill="none"
                        stroke={isSelected ? '#0f172a' : strokeColor}
                        strokeWidth={isSelected ? 2 : 1.5}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </g>
                )}

                {/* Layer 3: Activation Dots & Labels (always cleanly above all fills and borders) */}
                <g className="pointer-events-none">
                  {renderedLgus.map((item) => {
                    const {
                      lgu,
                      isReferenceHuc,
                      isActivated,
                      isSelected,
                      isBlocked,
                      showLabel,
                      fontSize,
                    } = item;

                    if (isReferenceHuc) {
                      return (
                        <text
                          key={`lbl-${lgu.psgc}`}
                          x={lgu.labelX}
                          y={lgu.labelY}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={fontSize}
                          fontWeight={600}
                          fill="#64748b"
                        >
                          Iloilo City
                        </text>
                      );
                    }

                    const hideLabelForBrgyOverlay =
                      isSelected &&
                      enableBarangayOverlay &&
                      activeBarangayMap &&
                      activeBarangayMap.psgc === lgu.psgc;

                    return (
                      <React.Fragment key={`lbl-${lgu.psgc}`}>
                        {isActivated && !isSelected && !isBlocked && (
                          <circle
                            cx={lgu.labelX}
                            cy={lgu.labelY - (showLabel ? (selectedLguObj ? 3.5 : 6) : 0)}
                            r={
                              selectedLguObj
                                ? 1.1
                                : districtFilter === 'All Districts'
                                ? 2.6
                                : 1.7
                            }
                            fill="#0f172a"
                          />
                        )}
                        {showLabel && !hideLabelForBrgyOverlay && (
                          <text
                            x={lgu.labelX}
                            y={
                              lgu.labelY +
                              (isActivated && !isSelected ? (selectedLguObj ? 2 : 3.5) : 0)
                            }
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={fontSize}
                            fontWeight={isSelected || isActivated ? 700 : 600}
                            fill={isSelected ? '#ffffff' : '#0f172a'}
                            stroke={isSelected ? 'none' : '#ffffff'}
                            strokeWidth={isSelected ? 0 : selectedLguObj ? 0.8 : 1.3}
                            paintOrder="stroke"
                          >
                            {lgu.name.replace(/^City of /, '')}
                          </text>
                        )}
                      </React.Fragment>
                    );
                  })}
                </g>
              </>
            );
          })()}

          {/* Real Barangay Boundary Choropleth Overlay inside Zoomed Municipality (Dashboard Stats Map) */}
          {enableBarangayOverlay &&
            selectedLguObj &&
            activeBarangayMap &&
            activeBarangayMap.psgc === selectedLguObj.psgc &&
            overlayHeatmap && (() => {
              const vbParts = parseViewBox(activeBarangayMap.viewBox);
              const span = Math.max(vbParts[2], vbParts[3]);
              const brgyCount = activeBarangayMap.barangays.length || 20;
              const brgyFont = Math.max(
                0.45,
                Math.min(1.95, span * (brgyCount > 60 ? 0.009 : brgyCount > 35 ? 0.0115 : 0.014))
              );
              const brgyStroke = Math.max(0.1, Math.min(0.45, span * 0.0038));
              const maxMetric =
                barangayHeatmapCountMode === 'partners'
                  ? overlayHeatmap.maxPartners
                  : overlayHeatmap.maxUniqueCouples;

              const muniPerimeterPath = activeBarangayMap.municipalPath || selectedLguObj.path;
              const clipId = `district-map-brgy-clip-${selectedLguObj.psgc}`;
              const forestPatId = `district-map-forest-${selectedLguObj.psgc}`;

              return (
                <g data-barangay-overlay={selectedLguObj.psgc}>
                  <defs>
                    <clipPath id={clipId}>
                      <path d={muniPerimeterPath} />
                    </clipPath>
                    {activeBarangayMap.hasForestReserve && (
                      <pattern
                        id={forestPatId}
                        width={brgyStroke * 7}
                        height={brgyStroke * 7}
                        patternUnits="userSpaceOnUse"
                        patternTransform="rotate(45)"
                      >
                        <rect
                          width={brgyStroke * 7}
                          height={brgyStroke * 7}
                          fill="#dcfce7"
                        />
                        <line
                          x1="0"
                          y1="0"
                          x2="0"
                          y2={brgyStroke * 7}
                          stroke="#4ade80"
                          strokeWidth={brgyStroke * 1.9}
                        />
                      </pattern>
                    )}
                  </defs>

                  {/* 1:1 Municipal Base (shows Forest Reserve hatch in uncovered upland zones) */}
                  <path
                    d={muniPerimeterPath}
                    fill={
                      activeBarangayMap.hasForestReserve
                        ? `url(#${forestPatId})`
                        : blendHexWithBg(
                            MUNICIPAL_PALETTE_BY_PSGC[selectedLguObj.psgc]?.fill || '#e0f2fe',
                            '#ffffff',
                            0.38
                          )
                    }
                    stroke="none"
                  >
                    {activeBarangayMap.hasForestReserve && (
                      <title>
                        {activeBarangayMap.forestReserveLabel || 'Forest Reserve / Watershed'}
                      </title>
                    )}
                  </path>

                  <g clipPath={`url(#${clipId})`}>
                    {/* Layer 1: Seamless fill-bleed underlay (eliminates sub-pixel hairline gaps between barangays & perimeter slivers) */}
                    <g className="pointer-events-none" aria-hidden="true">
                      {activeBarangayMap.barangays.map((b) => {
                        const stat = overlayHeatmap.byPsgc[b.psgc];
                        const val = stat
                          ? barangayHeatmapCountMode === 'partners'
                            ? stat.partners
                            : stat.uniqueCouples
                          : 0;
                        const swatch = getCoolChoroplethSwatch(val, maxMetric);
                        const baseZeroFill = blendHexWithBg(
                          MUNICIPAL_PALETTE_BY_PSGC[selectedLguObj.psgc]?.fill || '#e0f2fe',
                          '#ffffff',
                          0.38
                        );
                        const fill = val === 0 ? baseZeroFill : swatch.fill;
                        return (
                          <path
                            key={`ov-bleed-${b.psgc}`}
                            d={b.path}
                            fill={fill}
                            stroke={fill}
                            strokeWidth={brgyStroke * 2.4}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                        );
                      })}
                    </g>

                    {/* Layer 2: Interactive barangay polygons with crisp non-scaling shared borders */}
                    {activeBarangayMap.barangays.map((b) => {
                      const stat = overlayHeatmap.byPsgc[b.psgc];
                      const val = stat
                        ? barangayHeatmapCountMode === 'partners'
                          ? stat.partners
                          : stat.uniqueCouples
                        : 0;
                      const swatch = getCoolChoroplethSwatch(val, maxMetric);
                      const muniSwatch = MUNICIPAL_PALETTE_BY_PSGC[selectedLguObj.psgc];
                      const baseZeroFill = blendHexWithBg(
                        muniSwatch?.fill || '#e0f2fe',
                        '#ffffff',
                        0.38
                      );
                      const baseZeroHover = blendHexWithBg(
                        muniSwatch?.hover || '#bae6fd',
                        '#ffffff',
                        0.55
                      );
                      const baseZeroStroke = blendHexWithBg(
                        muniSwatch?.stroke || '#0284c7',
                        '#ffffff',
                        0.52
                      );
                      const isBrgyHover = hoveredBarangayPsgc === b.psgc;
                      const fill =
                        val === 0
                          ? isBrgyHover
                            ? baseZeroHover
                            : baseZeroFill
                          : isBrgyHover
                          ? swatch.hoverFill
                          : swatch.fill;
                      const stroke = val === 0 ? baseZeroStroke : swatch.stroke;

                      return (
                        <path
                          key={b.psgc}
                          d={b.path}
                          fill={fill}
                          stroke={stroke}
                          strokeWidth={0.85}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                          onClick={(e) => {
                            e.stopPropagation();
                          }}
                          onMouseEnter={() => setHoveredBarangayPsgc(b.psgc)}
                          onMouseLeave={() =>
                            setHoveredBarangayPsgc((cur) => (cur === b.psgc ? null : cur))
                          }
                          style={{
                            cursor: 'pointer',
                            transition: 'fill 150ms ease',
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

                    {/* Layer 3: Hovered barangay outline & crisp labels on top */}
                    {hoveredBarangayPsgc && (() => {
                      const hb = activeBarangayMap.barangays.find(
                        (x) => x.psgc === hoveredBarangayPsgc
                      );
                      if (!hb) return null;
                      return (
                        <path
                          d={hb.path}
                          fill="none"
                          stroke="#0f172a"
                          strokeWidth={1.8}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                          className="pointer-events-none"
                        />
                      );
                    })()}

                    <g className="pointer-events-none">
                      {(() => {
                        const placedBoxes: Array<{
                          x1: number;
                          y1: number;
                          x2: number;
                          y2: number;
                        }> = [];

                        const candidates = activeBarangayMap.barangays
                          .map((b) => {
                            const stat = overlayHeatmap.byPsgc[b.psgc];
                            const val = stat
                              ? barangayHeatmapCountMode === 'partners'
                                ? stat.partners
                                : stat.uniqueCouples
                              : 0;
                            const isBrgyHover = hoveredBarangayPsgc === b.psgc;
                            return { b, val, isBrgyHover };
                          })
                          .sort((a, z) => {
                            if (a.isBrgyHover !== z.isBrgyHover) return a.isBrgyHover ? -1 : 1;
                            return z.val - a.val;
                          });

                        const visibleItems: typeof candidates = [];
                        for (const item of candidates) {
                          const { b, val, isBrgyHover } = item;
                          const showBrgyLabel = brgyCount <= 28 || val > 0 || isBrgyHover;
                          if (!showBrgyLabel) continue;

                          const fs = isBrgyHover ? brgyFont * 1.2 : brgyFont;
                          const estHalfW = Math.max(fs * 1.5, b.name.length * fs * 0.28);
                          const estHalfH = fs * 0.62;
                          const box = {
                            x1: b.labelX - estHalfW,
                            y1: b.labelY - estHalfH,
                            x2: b.labelX + estHalfW,
                            y2: b.labelY + estHalfH,
                          };

                          if (!isBrgyHover) {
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

                        return visibleItems.reverse().map(({ b, val, isBrgyHover }) => {
                          const swatch = getCoolChoroplethSwatch(val, maxMetric);
                          const fs = isBrgyHover ? brgyFont * 1.2 : brgyFont;
                          return (
                            <text
                              key={`ov-lbl-${b.psgc}`}
                              x={b.labelX}
                              y={b.labelY}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fontSize={fs}
                              fontWeight={val > 0 || isBrgyHover ? 700 : 500}
                              letterSpacing="-0.01em"
                              fill={swatch.tier >= 4 && !isBrgyHover ? '#ffffff' : '#0f172a'}
                              stroke={swatch.tier >= 4 && !isBrgyHover ? '#0f3a60' : '#ffffff'}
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

                  {/* Crisp 1:1 Municipal Outer Perimeter Outline */}
                  <path
                    d={muniPerimeterPath}
                    fill="none"
                    stroke="#0f172a"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className="pointer-events-none"
                  />
                </g>
              );
            })()}
              </svg>
            </div>
          </div>

          {topLeftOverlay && (
            <div
              className="absolute top-3 left-3 z-30 max-w-[calc(100%-1.5rem)] sm:w-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {topLeftOverlay}
            </div>
          )}

          {bottomRightOverlay && (
            <div
              className={`absolute bottom-3 right-3 z-20 max-w-[calc(100%-1.5rem)] sm:w-[324px] ${
                topLeftOverlay ? 'hidden sm:block' : ''
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              {bottomRightOverlay}
            </div>
          )}
        </div>

        {/* Bottom Map Status & Zoom Controls */}
        <div className="bg-white/95 border-t border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600">
          <div className="flex flex-wrap items-center gap-3">
            {hoveredBarangayStat && selectedLguObj ? (
              <span className="font-semibold text-slate-900">
                Brgy. {hoveredBarangayStat.name} · {selectedLguObj.name}
                <span className="text-teal-800 font-mono-tabular ml-2">
                  {hoveredBarangayStat.partners} partners ({hoveredBarangayStat.grooms} G,{' '}
                  {hoveredBarangayStat.brides} B) · {hoveredBarangayStat.uniqueCouples} couples
                </span>
              </span>
            ) : inspectedLgu ? (
              <span className="font-semibold text-slate-800">
                {isProvinceOverview
                  ? `${inspectedLgu.district}`
                  : `${inspectedLgu.name} · ${DISTRICT_PALETTES[inspectedLgu.district]?.short || inspectedLgu.district}`}
                {inspectedStats ? (
                  <span className="text-sky-800 font-mono-tabular ml-2">
                    ({inspectedStats.couples} couples · {inspectedStats.certificates} certs)
                  </span>
                ) : inspectedMuni ? (
                  <span className="text-emerald-700 ml-2">
                    Active ({inspectedStaffCount}{' '}
                    {inspectedStaffCount === 1 ? 'account' : 'accounts'})
                  </span>
                ) : null}
              </span>
            ) : (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-900 inline-block" />
                  <span>Activated LGU ({municipalities.length})</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-100 border border-sky-700 inline-block" />
                  <span>43 LGUs · Region VI</span>
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {selectedLguObj && (
              <button
                type="button"
                onClick={() => onClearSelectedLgu?.()}
                className="px-2.5 py-1 text-[11px] font-semibold text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded-md flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Zoom Out to District</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Quick Search / Accessible LGU Picker Strip */}
      <div className="p-3.5 sm:p-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl space-y-2.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Find municipality by name (e.g., Pavia, Miagao, Passi, Estancia)..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        {(searchText.trim() || municipalities.length > 0) && (
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
            {filteredListForQuickJump
              .filter((l) => {
                if (searchText.trim()) return true;
                return activeMuniByKey.has(normalizeIloiloLguName(l.name));
              })
              .map((lgu) => {
                const isSelected = lgu.psgc === selectedLguPsgc;
                const isActive = activeMuniByKey.has(normalizeIloiloLguName(lgu.name));
                return (
                  <button
                    key={lgu.psgc}
                    type="button"
                    onClick={() => {
                      if (isSelected) {
                        onClearSelectedLgu?.();
                        return;
                      }
                      if (lgu.district !== districtFilter) {
                        setInternalDistrictFilter(lgu.district);
                        onSelectDistrictScope?.(lgu.district);
                      }
                      onSelectLgu(lgu);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : isActive
                        ? 'bg-white text-slate-900 border-slate-300 hover:border-slate-500'
                        : 'bg-slate-100 text-slate-500 border-slate-200 hover:text-slate-800'
                    }`}
                  >
                    {lgu.name.replace(/^City of /, '')}
                  </button>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
};
