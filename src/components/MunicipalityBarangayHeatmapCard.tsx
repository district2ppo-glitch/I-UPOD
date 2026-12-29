import React, { useEffect, useMemo, useState } from 'react';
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
  Search,
  Trophy,
  Users,
  X,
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
  /** Optional controlled count mode */
  countMode?: BarangayHeatCountMode;
  onSelectCountMode?: (mode: BarangayHeatCountMode) => void;
  /** Compact mode when displayed alongside IloiloDistrictMap for Supervisor/Manager/Admin */
  compact?: boolean;
}

export const MunicipalityBarangayHeatmapCard: React.FC<MunicipalityBarangayHeatmapCardProps> = ({
  municipality,
  lguPsgc,
  lguNameOverride,
  couples,
  formFields,
  selectedYear: controlledYear,
  onSelectYear,
  countMode: controlledMode,
  onSelectCountMode,
  compact = false,
}) => {
  const [internalYear, setInternalYear] = useState<'all' | number>('all');
  const [internalMode, setInternalMode] = useState<BarangayHeatCountMode>('partners');
  const [hoveredPsgc, setHoveredPsgc] = useState<string | null>(null);
  const [pinnedPsgc, setPinnedPsgc] = useState<string | null>(null);
  const [brgySearch, setBrgySearch] = useState('');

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
    return (
      ILOILO_MAP_LGUS.find(
        (l) => l.isProvinceLgu && normalizeIloiloLguName(l.name) === norm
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

  const heatmap = useMemo(() => {
    return computeMunicipalityBarangayHeatmap({
      couples,
      formFields,
      municipalityId: municipality?.id || null,
      municipalityName: resolvedLgu?.name || municipality?.name || '',
      barangays: mapData?.barangays || [],
      selectedYear,
    });
  }, [couples, formFields, municipality?.id, municipality?.name, resolvedLgu?.name, mapData, selectedYear]);

  // Build dropdown years (always include current year + any years present in finished couples)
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
    if (brgySearch.trim()) return sortedRanking.slice(0, 15);
    const nonZero = sortedRanking.filter((b) =>
      countMode === 'partners' ? b.partners > 0 : b.uniqueCouples > 0
    );
    return (nonZero.length > 0 ? nonZero : sortedRanking).slice(0, 10);
  }, [sortedRanking, brgySearch, countMode]);

  const activeInspectPsgc = hoveredPsgc || pinnedPsgc;
  const activeInspectStat = activeInspectPsgc ? heatmap.byPsgc[activeInspectPsgc] || null : null;

  // Compute proportional font size for SVG barangay labels based on municipality viewBox dimensions
  const labelFontSize = useMemo(() => {
    if (!mapData?.viewBox) return 2.2;
    const parts = mapData.viewBox.split(/\s+/).map(Number);
    const w = parts[2] || 40;
    const h = parts[3] || 40;
    const span = Math.max(w, h);
    const count = mapData.barangays.length || 20;
    const densityFactor = count > 60 ? 0.017 : count > 35 ? 0.021 : 0.026;
    return Math.max(0.85, Math.min(3.8, span * densityFactor));
  }, [mapData]);

  const strokeWidthBase = useMemo(() => {
    if (!mapData?.viewBox) return 0.25;
    const parts = mapData.viewBox.split(/\s+/).map(Number);
    const span = Math.max(parts[2] || 40, parts[3] || 40);
    return Math.max(0.12, Math.min(0.6, span * 0.0042));
  }, [mapData]);

  if (!resolvedLgu) {
    return null;
  }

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
          </div>
          <p className="text-[11px] text-slate-500">
            Current address distribution of finished couples (Part 2 &amp; printed certificate) across{' '}
            {resolvedLgu.name}.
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

      {/* Main Content Split: Interactive Barangay Map + Top Barangays Ranking & Outside Chip */}
      <div className={`grid grid-cols-1 ${compact ? 'lg:grid-cols-12' : 'xl:grid-cols-12'} divide-y xl:divide-y-0 xl:divide-x divide-slate-200`}>
        {/* Left: Barangay SVG Choropleth Map */}
        <div className={`${compact ? 'lg:col-span-7' : 'xl:col-span-8'} flex flex-col bg-[#f3f8fc]`}>
          <div className="relative flex-1 min-h-[340px] sm:min-h-[430px] flex items-center justify-center p-2 sm:p-3 overflow-hidden">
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
                viewBox={mapData.viewBox}
                preserveAspectRatio="xMidYMid meet"
                className="w-full h-[350px] sm:h-[440px] select-none block"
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
                    const showLabel =
                      mapData.barangays.length <= 28 || val > 0 || isHighlighted;

                    return (
                      <g
                        key={b.psgc}
                        onMouseEnter={() => setHoveredPsgc(b.psgc)}
                        onMouseLeave={() =>
                          setHoveredPsgc((cur) => (cur === b.psgc ? null : cur))
                        }
                        onClick={() =>
                          setPinnedPsgc((cur) => (cur === b.psgc ? null : b.psgc))
                        }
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

            {/* Floating Inspect Tooltip Pill */}
            {activeInspectStat && (
              <div className="absolute top-3 left-3 z-20 bg-white/95 border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-md text-xs max-w-[260px] pointer-events-auto">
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

          {/* Cool Teal/Blue Legend Strip + Summary Metrics */}
          <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-[11px]">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-slate-600">Intensity:</span>
              <div className="flex items-center gap-1 flex-wrap">
                {COOL_CHOROPLETH_LEGEND.map((step) => (
                  <span key={step.label} className="inline-flex items-center gap-1">
                    <span
                      className="w-4 h-3 rounded-xs border inline-block"
                      style={{ backgroundColor: step.fill, borderColor: step.border }}
                    />
                    <span className="text-[10px] text-slate-500 mr-1">{step.label}</span>
                  </span>
                ))}
                {mapData?.hasForestReserve && (
                  <span
                    className="inline-flex items-center gap-1 ml-1 pl-2 border-l border-slate-200"
                    title={mapData.forestReserveLabel || 'Forest Reserve / Watershed'}
                  >
                    <span
                      className="w-4 h-3 rounded-xs border border-emerald-500 inline-block"
                      style={{
                        backgroundColor: '#dcfce7',
                        backgroundImage:
                          'repeating-linear-gradient(45deg, transparent, transparent 2px, #4ade80 2px, #4ade80 3.5px)',
                      }}
                    />
                    <span className="text-[10px] font-semibold text-emerald-800">
                      Forest Reserve / Watershed
                    </span>
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 font-mono-tabular text-slate-600">
              <span>
                Finished Couples:{' '}
                <strong className="text-slate-900">{heatmap.totalFinishedCouples}</strong>
              </span>
              <span>
                Active Brgys:{' '}
                <strong className="text-teal-800">
                  {heatmap.activeBarangaysCount} / {mapData?.barangays.length || 0}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Right: Top Barangays Ranking + Outside-LGU Chip */}
        <div className={`${compact ? 'lg:col-span-5' : 'xl:col-span-4'} p-4 flex flex-col justify-between gap-4 bg-white`}>
          <div className="space-y-3">
            {/* Outside-LGU / Other Municipality / Foreign Chip */}
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-sky-950">
                  <Globe2 className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                  <span>Outside {resolvedLgu.name} / Foreign</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white border border-sky-200 text-[11px] font-bold font-mono-tabular text-sky-900">
                  {outsideMetric}{' '}
                  {countMode === 'partners'
                    ? outsideMetric === 1
                      ? 'partner'
                      : 'partners'
                    : outsideMetric === 1
                    ? 'couple'
                    : 'couples'}
                </span>
              </div>
              {heatmap.outsideBreakdown.length > 0 ? (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {heatmap.outsideBreakdown.slice(0, 6).map((item) => (
                    <span
                      key={item.label}
                      className="px-1.5 py-0.5 rounded bg-white/90 border border-sky-200/80 text-[10px] text-slate-700 font-medium"
                    >
                      {item.label}: <strong className="font-mono-tabular">{item.count}</strong>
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
                    ? 'No finished couples recorded for this period yet.'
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
                  No finished couples {selectedYear === 'all' ? 'yet' : `in ${selectedYear}`}
                </p>
                <p className="text-[11px] text-slate-500">
                  Couples appear here once Part 2 is completed and their required certificate is
                  printed.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[290px] overflow-y-auto pr-0.5">
                {topRankingDisplay.map((item, idx) => {
                  const val = countMode === 'partners' ? item.partners : item.uniqueCouples;
                  const pct = maxMetric > 0 ? Math.max(val > 0 ? 4 : 0, (val / maxMetric) * 100) : 0;
                  const swatch = getCoolChoroplethSwatch(val, maxMetric);
                  const isActive = activeInspectPsgc === item.psgc;

                  return (
                    <button
                      key={item.psgc}
                      type="button"
                      onMouseEnter={() => setHoveredPsgc(item.psgc)}
                      onMouseLeave={() =>
                        setHoveredPsgc((cur) => (cur === item.psgc ? null : cur))
                      }
                      onClick={() =>
                        setPinnedPsgc((cur) => (cur === item.psgc ? null : item.psgc))
                      }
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
