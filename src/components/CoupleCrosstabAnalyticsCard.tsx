import React, { useEffect, useId, useMemo, useState } from 'react';
import { CoupleRecord, FormTemplate, Municipality } from '../types';
import {
  buildCrosstabCsv,
  buildSmartCrosstabPresets,
  collectCrosstabDimensions,
  computeCrosstabMatrix,
  CrosstabDimensionId,
  CrosstabDimensionOption,
} from '../utils/crosstabUtils';
import {
  buildSmoothMonotonePath,
  computeNiceScale,
  PunchyDonutChart,
} from './DashboardCharts';
import {
  ArrowLeftRight,
  BarChart3,
  Download,
  HeartHandshake,
  Layers,
  PieChart as PieChartIcon,
  Table2,
  TrendingUp,
  Users,
} from 'lucide-react';

const EXECUTIVE_SERIES_COLORS = [
  '#0F766E', // Deep Teal
  '#1D4ED8', // Executive Royal Blue
  '#D97706', // Warm Amber
  '#BE123C', // Institutional Crimson
  '#4F46E5', // Indigo
  '#059669', // Civic Emerald
  '#0284C7', // Cerulean
  '#7C3AED', // Royal Violet
  '#C2410C', // Burnt Sienna
  '#334155', // Slate Charcoal
];

interface CoupleCrosstabAnalyticsCardProps {
  couples: CoupleRecord[];
  forms: FormTemplate[];
  activeForm: FormTemplate;
  municipalities: Municipality[];
  scopeLabel: string;
  activeMunicipalityName?: string | null;
  presentation?: boolean;
}

type GraphVisualMode = 'grouped_columns' | 'multi_line' | 'pie_donut' | 'stacked_100';
type PctBasis = 'row' | 'col' | 'total';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(14, 165, 233, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const CoupleCrosstabAnalyticsCard: React.FC<CoupleCrosstabAnalyticsCardProps> = ({
  couples,
  forms,
  activeForm,
  municipalities,
  scopeLabel,
  activeMunicipalityName = null,
  presentation = false,
}) => {
  const uid = useId();
  const dimensions = useMemo(
    () => collectCrosstabDimensions(couples, forms, activeForm, municipalities),
    [couples, forms, activeForm, municipalities]
  );

  const presets = useMemo(() => buildSmartCrosstabPresets(dimensions), [dimensions]);

  const [mode, setMode] = useState<'individual' | 'couple_pair'>(
    () => presets[0]?.mode || 'individual'
  );
  const [rowId, setRowId] = useState<CrosstabDimensionId>(
    () => presets[0]?.rowId || '__age_bracket'
  );
  const [colId, setColId] = useState<CrosstabDimensionId>(
    () => presets[0]?.colId || '__pmoc_track'
  );
  const [partyFilter, setPartyFilter] = useState<'all' | 'groom' | 'bride'>('all');
  const [useGroupedSummary, setUseGroupedSummary] = useState<boolean>(true);
  const [visualMode, setVisualMode] = useState<GraphVisualMode>('grouped_columns');
  const [pieRowIdx, setPieRowIdx] = useState<number | 'all'>('all');
  const [pctBasis, setPctBasis] = useState<PctBasis>('row');
  const [hoveredColIdx, setHoveredColIdx] = useState<number | null>(null);
  const [hoveredRowIdx, setHoveredRowIdx] = useState<number | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{ r: number; c: number } | null>(null);

  const dimById = useMemo(
    () => new Map(dimensions.map((d) => [d.id, d])),
    [dimensions]
  );

  // Keep selections valid when scope/form changes
  useEffect(() => {
    if (dimensions.length === 0) return;
    if (!dimById.has(rowId)) {
      setRowId(presets[0]?.rowId || dimensions[0].id);
    }
    if (!dimById.has(colId)) {
      setColId(presets[0]?.colId || dimensions[Math.min(1, dimensions.length - 1)].id);
    }
  }, [dimensions, dimById, rowId, colId, presets]);

  const pairCapableDimensions = useMemo(
    () => dimensions.filter((d) => d.supportsCouplePair),
    [dimensions]
  );

  const rowDimension: CrosstabDimensionOption | undefined =
    dimById.get(rowId) || dimensions[0];
  const colDimension: CrosstabDimensionOption | undefined =
    dimById.get(colId) || dimensions[Math.min(1, dimensions.length - 1)];

  const matrix = useMemo(() => {
    if (!rowDimension || !colDimension || couples.length === 0) return null;
    return computeCrosstabMatrix({
      couples,
      forms,
      activeForm,
      municipalities,
      rowDimension,
      colDimension,
      mode,
      partyFilter,
      useGroupedSummary,
      activeMunicipalityName,
    });
  }, [
    couples,
    forms,
    activeForm,
    municipalities,
    rowDimension,
    colDimension,
    mode,
    partyFilter,
    useGroupedSummary,
    activeMunicipalityName,
  ]);

  if (couples.length === 0 || !rowDimension || !colDimension) {
    return null;
  }

  const applyPreset = (presetId: string) => {
    const p = presets.find((x) => x.id === presetId);
    if (!p) return;
    setMode(p.mode);
    setRowId(p.rowId);
    setColId(p.colId);
    setPartyFilter('all');
  };

  const handleModeSwitch = (nextMode: 'individual' | 'couple_pair') => {
    setMode(nextMode);
    if (nextMode === 'couple_pair') {
      // Ensure both axes support partner-pair alignment
      const fallback = pairCapableDimensions[0]?.id || '__age_bracket';
      const nextRow = dimById.get(rowId)?.supportsCouplePair ? rowId : fallback;
      const nextCol = dimById.get(colId)?.supportsCouplePair ? colId : nextRow;
      setRowId(nextRow);
      setColId(nextCol);
    } else if (rowId === colId) {
      // Avoid identical axes in individual mode
      const alt = dimensions.find((d) => d.id !== rowId)?.id || '__party';
      setRowId(alt);
    }
  };

  const handleSwapAxes = () => {
    setRowId(colId);
    setColId(rowId);
  };

  const handleExportCsv = () => {
    if (!matrix || matrix.grandTotal === 0) return;
    const csv = buildCrosstabCsv(matrix, pctBasis);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = `${matrix.rowDimension.shortLabel}_vs_${matrix.colDimension.shortLabel}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_');
    a.href = url;
    a.download = `iupod_crosstab_${safeName}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const groupedSelectList = (list: CrosstabDimensionOption[]) => {
    const groups: Array<CrosstabDimensionOption['group']> = [
      'Core Couple Profile',
      'Part 1 Intake Questions',
    ];
    return groups
      .map((g) => ({
        group: g,
        items: list.filter((d) => d.group === g),
      }))
      .filter((x) => x.items.length > 0);
  };

  const selectableList = mode === 'couple_pair' ? pairCapableDimensions : dimensions;
  const selectGroups = groupedSelectList(selectableList);

  const activePresetId = presets.find(
    (p) => p.mode === mode && p.rowId === rowId && p.colId === colId
  )?.id;

  const getCellPct = (cell: { rowPct: number; colPct: number; totalPct: number }) =>
    pctBasis === 'row' ? cell.rowPct : pctBasis === 'col' ? cell.colPct : cell.totalPct;

  return (
    <section
      onClick={(e) => e.stopPropagation()}
      className={`chart-print-card bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs ${
        presentation ? 'border-slate-300' : ''
      }`}
    >
      {/* Refined Executive Navy-Teal Top Accent Rule */}
      <div
        aria-hidden="true"
        className="h-1 w-full"
        style={{
          background: 'linear-gradient(90deg, #0F172A 0%, #0F766E 55%, #1D4ED8 100%)',
        }}
      />

      <div className={presentation ? 'p-6 space-y-5' : 'p-5 space-y-5'}>
        {/* Header + Export */}
        {!presentation && (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-slate-900 text-white inline-flex items-center justify-center shadow-xs shrink-0">
                    <BarChart3 className="w-4 h-4 text-teal-400" />
                  </span>
                  <span>Executive Couple Insights &amp; Crosstab Graphs</span>
                </h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {scopeLabel}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Presentation-ready Bar, Line, Pie/Donut, and Stacked charts cross-comparing encoded couple responses and Groom vs Bride alignment.
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={!matrix || matrix.grandTotal === 0}
                onClick={handleExportCsv}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5 text-teal-700" />
                <span>Export Crosstab CSV</span>
              </button>
            </div>
          </div>
        )}

        {/* 1-Click Smart Useful Presets */}
        <div className="no-print space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Quick Useful Comparisons
          </p>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => {
              const isActive = activePresetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  title={p.description}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition inline-flex items-center gap-2 cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white text-slate-800 border-slate-200 hover:border-slate-400 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: p.accent }}
                  />
                  <span>{p.label}</span>
                  {p.mode === 'couple_pair' && (
                    <HeartHandshake
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-pink-300' : 'text-pink-500'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Crosstab Variable Builder Controls (hidden in fullscreen presentation slide) */}
        {!presentation && (
        <div className="no-print p-3.5 rounded-xl bg-slate-50/90 border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Analysis Mode Switch */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-white border border-slate-200">
              <button
                type="button"
                onClick={() => handleModeSwitch('individual')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  mode === 'individual'
                    ? 'bg-sky-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Partner Crosstab (Var A × Var B)</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('couple_pair')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  mode === 'couple_pair'
                    ? 'bg-pink-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <HeartHandshake className="w-3.5 h-3.5" />
                <span>Groom × Bride Alignment</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {mode === 'individual' && (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold">
                  {(
                    [
                      { id: 'all', label: 'All Partners' },
                      { id: 'groom', label: 'Grooms' },
                      { id: 'bride', label: 'Brides' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPartyFilter(opt.id)}
                      className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                        partyFilter === opt.id
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="inline-flex items-center p-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setUseGroupedSummary(true)}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                    useGroupedSummary
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Grouped
                </button>
                <button
                  type="button"
                  onClick={() => setUseGroupedSummary(false)}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                    !useGroupedSummary
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Detailed
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end text-xs">
            <div className="md:col-span-5">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                {mode === 'couple_pair' ? 'Groom Dimension (Rows)' : 'Row Variable (Compare Groups)'}
              </label>
              <select
                value={rowId}
                onChange={(e) => {
                  const next = e.target.value as CrosstabDimensionId;
                  setRowId(next);
                  if (mode === 'couple_pair') setColId(next);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 font-medium"
              >
                {selectGroups.map((g) => (
                  <optgroup key={g.group} label={g.group}>
                    {g.items.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label} ({d.answeredCount})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="md:col-span-2 flex justify-center">
              <button
                type="button"
                onClick={handleSwapAxes}
                title="Swap Row and Column variables"
                className="w-full md:w-auto px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-violet-600" />
                <span>Swap</span>
              </button>
            </div>

            <div className="md:col-span-5">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                {mode === 'couple_pair'
                  ? 'Bride Dimension (Columns)'
                  : 'Column Variable (Breakdown Series)'}
              </label>
              <select
                value={colId}
                onChange={(e) => setColId(e.target.value as CrosstabDimensionId)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 font-medium"
              >
                {selectGroups.map((g) => (
                  <optgroup key={g.group} label={g.group}>
                    {g.items.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label} ({d.answeredCount})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>
        </div>
        )}

        {/* Empty State if Chosen Variables Have No Overlapping Data */}
        {!matrix || matrix.grandTotal === 0 ? (
          <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 space-y-1.5">
            <p className="text-sm font-bold text-slate-800">
              No overlapping responses for this pair of questions yet
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Try one of the Quick Useful Comparisons above or pick two questions that have been answered by the same couples.
            </p>
          </div>
        ) : (
          <>
            {/* Auto-Generated Lively Key Insights Strip */}
            {matrix.insights.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {matrix.insights.map((ins, idx) => {
                  const toneStyle =
                    ins.tone === 'emerald'
                      ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                      : ins.tone === 'violet'
                      ? 'bg-violet-50/80 border-violet-200 text-violet-950'
                      : ins.tone === 'amber'
                      ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                      : ins.tone === 'pink'
                      ? 'bg-pink-50/80 border-pink-200 text-pink-950'
                      : 'bg-sky-50/80 border-sky-200 text-sky-950';

                  const dotColor =
                    ins.tone === 'emerald'
                      ? '#10B981'
                      : ins.tone === 'violet'
                      ? '#8B5CF6'
                      : ins.tone === 'amber'
                      ? '#F59E0B'
                      : ins.tone === 'pink'
                      ? '#EC4899'
                      : '#0EA5E9';

                  return (
                    <div
                      key={`${ins.title}-${idx}`}
                      className={`p-3.5 rounded-xl border space-y-1 ${toneStyle}`}
                    >
                      <p className="text-[11px] font-extrabold uppercase tracking-wide flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: dotColor }}
                        />
                        <span>{ins.title}</span>
                      </p>
                      <p className="text-xs font-medium leading-relaxed opacity-90">{ins.detail}</p>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Lively Graph Panel */}
            <div className="border border-slate-200 rounded-2xl p-4 sm:p-5 bg-gradient-to-b from-slate-50/50 to-white space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {mode === 'couple_pair'
                      ? `Groom (${matrix.rowDimension.shortLabel}) × Bride (${matrix.colDimension.shortLabel})`
                      : `${matrix.rowDimension.shortLabel} × ${matrix.colDimension.shortLabel}`}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
                    n = {matrix.grandTotal} {matrix.unitLabel} · {matrix.rowLabels.length} rows ×{' '}
                    {matrix.colLabels.length} columns
                    {matrix.isPairAlignment
                      ? ` · ${matrix.samePairPct}% exact partner match`
                      : ''}
                  </p>
                </div>

                {/* Executive Graph Style Switcher: Bar, Line, Pie/Donut, Stacked */}
                <div className="no-print inline-flex flex-wrap items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setVisualMode('grouped_columns')}
                    className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition ${
                      visualMode === 'grouped_columns'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-blue-700" />
                    <span>Bar Graph</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisualMode('multi_line')}
                    className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition ${
                      visualMode === 'multi_line'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <TrendingUp className="w-3.5 h-3.5 text-teal-700" />
                    <span>Line Graph</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPieRowIdx('all');
                      setVisualMode('pie_donut');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition ${
                      visualMode === 'pie_donut'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <PieChartIcon className="w-3.5 h-3.5 text-amber-600" />
                    <span>Pie / Donut</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisualMode('stacked_100')}
                    className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition ${
                      visualMode === 'stacked_100'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 text-indigo-700" />
                    <span>100% Stacked</span>
                  </button>
                </div>
              </div>

              {/* Interactive Executive Column Legend (hover highlights across graph + table) */}
              {visualMode !== 'pie_donut' && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {matrix.colLabels.map((cLbl, cIdx) => {
                    const color = EXECUTIVE_SERIES_COLORS[cIdx % EXECUTIVE_SERIES_COLORS.length];
                    const isActive = hoveredColIdx === cIdx;
                    const isDimmed = hoveredColIdx !== null && !isActive;
                    const colShare =
                      matrix.grandTotal > 0
                        ? Math.round((matrix.colTotals[cIdx] / matrix.grandTotal) * 100)
                        : 0;
                    return (
                      <button
                        key={cLbl}
                        type="button"
                        onMouseEnter={() => setHoveredColIdx(cIdx)}
                        onMouseLeave={() => setHoveredColIdx(null)}
                        onClick={() => setHoveredColIdx((cur) => (cur === cIdx ? null : cIdx))}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1.5 transition cursor-pointer ${
                          isActive
                            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                            : 'bg-white text-slate-800 border-slate-200 hover:border-slate-400'
                        }`}
                        style={{ opacity: isDimmed ? 0.45 : 1 }}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        <span className="truncate max-w-[160px]">{cLbl}</span>
                        <span
                          className={`font-mono-tabular text-[10px] ${
                            isActive ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {matrix.colTotals[cIdx]} ({colShare}%)
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* VISUAL MODE 1: Executive Grouped Vertical Column Bar Graph */}
              {visualMode === 'grouped_columns' && (() => {
                const { niceMax, ticks } = computeNiceScale(Math.max(1, matrix.maxCellCount), 4);
                const numCols = Math.max(1, matrix.colLabels.length);
                const groupWidth = Math.max(96, numCols * 28 + 34);
                const padLeft = 42;
                const padRight = 20;
                const padTop = 30;
                const padBottom = 48;
                const vbWidth = Math.max(
                  presentation ? 600 : 480,
                  padLeft + padRight + matrix.rowLabels.length * groupWidth
                );
                const vbHeight = presentation ? 300 : 265;
                const plotW = vbWidth - padLeft - padRight;
                const plotH = vbHeight - padTop - padBottom;
                const slotW = plotW / Math.max(1, matrix.rowLabels.length);
                const innerW = slotW * 0.76;
                const barGap = 5;
                const barW = Math.min(34, Math.max(12, (innerW - barGap * (numCols - 1)) / numCols));

                return (
                  <div className="w-full overflow-x-auto pt-1">
                    <svg
                      viewBox={`0 0 ${vbWidth} ${vbHeight}`}
                      className="w-full h-auto min-w-[360px] select-none"
                      role="img"
                      aria-label="Executive grouped comparison bar graph"
                    >
                      <defs>
                        {matrix.colLabels.map((_, cIdx) => {
                          const color =
                            EXECUTIVE_SERIES_COLORS[cIdx % EXECUTIVE_SERIES_COLORS.length];
                          return (
                            <linearGradient
                              key={`cg-${cIdx}`}
                              id={`${uid}-cg-${cIdx}`}
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop offset="0%" stopColor={color} stopOpacity="1" />
                              <stop offset="100%" stopColor={color} stopOpacity="0.8" />
                            </linearGradient>
                          );
                        })}
                      </defs>

                      {ticks.map((tick, step) => {
                        const frac = step / Math.max(1, ticks.length - 1);
                        const y = padTop + plotH * (1 - frac);
                        return (
                          <g key={step}>
                            <line
                              x1={padLeft}
                              x2={vbWidth - padRight}
                              y1={y}
                              y2={y}
                              stroke={step === 0 ? '#94A3B8' : '#E2E8F0'}
                              strokeWidth={step === 0 ? 1.4 : 1}
                              strokeDasharray={step === 0 ? undefined : '4 4'}
                            />
                            <text
                              x={padLeft - 10}
                              y={y + 3.5}
                              textAnchor="end"
                              fontSize="10.5"
                              fontWeight="600"
                              fill="#64748B"
                              className="font-mono-tabular"
                            >
                              {tick}
                            </text>
                          </g>
                        );
                      })}

                      {matrix.rowLabels.map((rLbl, rIdx) => {
                        const groupCenter = padLeft + rIdx * slotW + slotW / 2;
                        const totalBarsW = numCols * barW + (numCols - 1) * barGap;
                        const startX = groupCenter - totalBarsW / 2;
                        const shortRow = rLbl.length > 16 ? `${rLbl.slice(0, 15)}…` : rLbl;

                        return (
                          <g key={rLbl}>
                            {matrix.cells[rIdx].map((cell, cIdx) => {
                              const barH =
                                cell.count > 0 ? Math.max(5, (cell.count / niceMax) * plotH) : 0;
                              const x = startX + cIdx * (barW + barGap);
                              const y = padTop + plotH - barH;
                              const isDimmed = hoveredColIdx !== null && hoveredColIdx !== cIdx;
                              const rRad = Math.min(5, barW / 2, barH);
                              const barPath =
                                barH > 0
                                  ? `M ${x.toFixed(1)} ${(y + barH).toFixed(1)} L ${x.toFixed(1)} ${(y + rRad).toFixed(1)} Q ${x.toFixed(1)} ${y.toFixed(1)} ${(x + rRad).toFixed(1)} ${y.toFixed(1)} L ${(x + barW - rRad).toFixed(1)} ${y.toFixed(1)} Q ${(x + barW).toFixed(1)} ${y.toFixed(1)} ${(x + barW).toFixed(1)} ${(y + rRad).toFixed(1)} L ${(x + barW).toFixed(1)} ${(y + barH).toFixed(1)} Z`
                                  : '';

                              return (
                                <g
                                  key={cell.colKey}
                                  onMouseEnter={() => {
                                    setHoveredColIdx(cIdx);
                                    setHoveredCell({ r: rIdx, c: cIdx });
                                  }}
                                  onMouseLeave={() => {
                                    setHoveredColIdx(null);
                                    setHoveredCell(null);
                                  }}
                                  className="cursor-pointer"
                                >
                                  <title>
                                    {`${rLbl} × ${cell.colKey}: ${cell.count} ${matrix.unitLabel} (${cell.rowPct}% of row)`}
                                  </title>
                                  {barH > 0 && (
                                    <path
                                      d={barPath}
                                      fill={`url(#${uid}-cg-${cIdx})`}
                                      opacity={isDimmed ? 0.3 : 1}
                                      className="transition-opacity duration-150"
                                    />
                                  )}
                                  {cell.count > 0 && (
                                    <text
                                      x={x + barW / 2}
                                      y={Math.max(14, y - 6)}
                                      textAnchor="middle"
                                      fontSize={presentation ? 11.5 : 10.5}
                                      fontWeight="800"
                                      fill="#0F172A"
                                      opacity={isDimmed ? 0.3 : 1}
                                      className="font-mono-tabular"
                                    >
                                      {cell.count}
                                    </text>
                                  )}
                                </g>
                              );
                            })}

                            <text
                              x={groupCenter}
                              y={padTop + plotH + 19}
                              textAnchor="middle"
                              fontSize={presentation ? 11.5 : 10.5}
                              fontWeight="700"
                              fill="#1E293B"
                            >
                              {shortRow}
                            </text>
                            <text
                              x={groupCenter}
                              y={padTop + plotH + 34}
                              textAnchor="middle"
                              fontSize="9.5"
                              fontWeight="600"
                              fill="#64748B"
                              className="font-mono-tabular"
                            >
                              n={matrix.rowTotals[rIdx]}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                );
              })()}

              {/* VISUAL MODE 2: Executive Multi-Series Smooth Line Graph */}
              {visualMode === 'multi_line' && (() => {
                const { niceMax, ticks } = computeNiceScale(Math.max(1, matrix.maxCellCount), 4);
                const padLeft = 44;
                const padRight = 28;
                const padTop = 30;
                const padBottom = 46;
                const vbWidth = Math.max(presentation ? 620 : 520, matrix.rowLabels.length * 98);
                const vbHeight = presentation ? 300 : 265;
                const plotW = vbWidth - padLeft - padRight;
                const plotH = vbHeight - padTop - padBottom;
                const baselineY = padTop + plotH;

                const getX = (rIdx: number) =>
                  matrix.rowLabels.length <= 1
                    ? padLeft + plotW / 2
                    : padLeft + (rIdx / (matrix.rowLabels.length - 1)) * plotW;
                const getY = (val: number) => padTop + plotH - (val / niceMax) * plotH;

                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between min-h-[22px] text-[11px]">
                      {hoveredRowIdx !== null && matrix.rowLabels[hoveredRowIdx] ? (
                        <div className="flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono-tabular text-[11px] font-bold">
                          <span className="text-slate-300">{matrix.rowLabels[hoveredRowIdx]}:</span>
                          {matrix.cells[hoveredRowIdx].map((cell, cIdx) => (
                            <span key={cell.colKey} className="inline-flex items-center gap-1">
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{
                                  backgroundColor:
                                    EXECUTIVE_SERIES_COLORS[cIdx % EXECUTIVE_SERIES_COLORS.length],
                                }}
                              />
                              <span>
                                {cell.colKey}: {cell.count}
                              </span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400">
                          Hover any category along the X-axis to compare all series values
                        </span>
                      )}
                    </div>

                    <div className="w-full overflow-x-auto">
                      <svg
                        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
                        className="w-full h-auto min-w-[360px] select-none"
                        role="img"
                        aria-label="Executive multi-series comparison line graph"
                      >
                        {ticks.map((tick, step) => {
                          const frac = step / Math.max(1, ticks.length - 1);
                          const y = padTop + plotH * (1 - frac);
                          return (
                            <g key={step}>
                              <line
                                x1={padLeft}
                                x2={vbWidth - padRight}
                                y1={y}
                                y2={y}
                                stroke={step === 0 ? '#94A3B8' : '#E2E8F0'}
                                strokeWidth={step === 0 ? 1.4 : 1}
                                strokeDasharray={step === 0 ? undefined : '4 4'}
                              />
                              <text
                                x={padLeft - 10}
                                y={y + 3.5}
                                textAnchor="end"
                                fontSize="10.5"
                                fontWeight="600"
                                fill="#64748B"
                                className="font-mono-tabular"
                              >
                                {tick}
                              </text>
                            </g>
                          );
                        })}

                        {/* Vertical hover crosshair */}
                        {hoveredRowIdx !== null && (
                          <line
                            x1={getX(hoveredRowIdx)}
                            x2={getX(hoveredRowIdx)}
                            y1={padTop}
                            y2={baselineY}
                            stroke="#64748B"
                            strokeWidth={1.25}
                            strokeDasharray="3 3"
                          />
                        )}

                        {/* Smooth Spline Series Lines */}
                        {matrix.colLabels.map((cLbl, cIdx) => {
                          const color =
                            EXECUTIVE_SERIES_COLORS[cIdx % EXECUTIVE_SERIES_COLORS.length];
                          const pts = matrix.rowLabels.map((_, rIdx) => ({
                            x: getX(rIdx),
                            y: getY(matrix.cells[rIdx][cIdx].count),
                          }));
                          const isDimmed = hoveredColIdx !== null && hoveredColIdx !== cIdx;
                          const isHotSeries = hoveredColIdx === cIdx;

                          return (
                            <g
                              key={cLbl}
                              opacity={isDimmed ? 0.22 : 1}
                              className="transition-opacity duration-150"
                            >
                              {pts.length > 1 && (
                                <path
                                  d={buildSmoothMonotonePath(pts)}
                                  fill="none"
                                  stroke={color}
                                  strokeWidth={isHotSeries ? 3.8 : presentation ? 3.2 : 2.75}
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              )}
                              {pts.map((pt, rIdx) => {
                                const cell = matrix.cells[rIdx][cIdx];
                                const isHotPt = hoveredRowIdx === rIdx || isHotSeries;
                                return (
                                  <g key={`${cLbl}-${rIdx}`}>
                                    {isHotPt && (
                                      <circle cx={pt.x} cy={pt.y} r={8.5} fill={color} opacity={0.18} />
                                    )}
                                    <circle
                                      cx={pt.x}
                                      cy={pt.y}
                                      r={isHotPt ? 5.2 : 4}
                                      fill="#FFFFFF"
                                      stroke={color}
                                      strokeWidth={2.5}
                                    />
                                    {cell.count > 0 && (matrix.colLabels.length <= 3 || isHotPt) && (
                                      <text
                                        x={pt.x}
                                        y={Math.max(14, pt.y - 9)}
                                        textAnchor="middle"
                                        fontSize="10"
                                        fontWeight="800"
                                        fill={color}
                                        className="font-mono-tabular"
                                      >
                                        {cell.count}
                                      </text>
                                    )}
                                  </g>
                                );
                              })}
                            </g>
                          );
                        })}

                        {/* Interactive X-axis hit zones & labels */}
                        {matrix.rowLabels.map((rLbl, rIdx) => {
                          const x = getX(rIdx);
                          const shortRow = rLbl.length > 16 ? `${rLbl.slice(0, 15)}…` : rLbl;
                          const hitW = Math.max(
                            44,
                            plotW / Math.max(1, matrix.rowLabels.length)
                          );
                          return (
                            <g
                              key={`x-${rLbl}`}
                              onMouseEnter={() => setHoveredRowIdx(rIdx)}
                              onMouseLeave={() => setHoveredRowIdx(null)}
                              className="cursor-pointer"
                            >
                              <rect
                                x={x - hitW / 2}
                                y={padTop}
                                width={hitW}
                                height={plotH}
                                fill="transparent"
                              />
                              <text
                                x={x}
                                y={baselineY + 19}
                                textAnchor="middle"
                                fontSize={presentation ? 11.5 : 10.5}
                                fontWeight={hoveredRowIdx === rIdx ? '800' : '700'}
                                fill={hoveredRowIdx === rIdx ? '#0F172A' : '#334155'}
                              >
                                {shortRow}
                              </text>
                              <text
                                x={x}
                                y={baselineY + 34}
                                textAnchor="middle"
                                fontSize="9.5"
                                fill="#64748B"
                                className="font-mono-tabular"
                              >
                                n={matrix.rowTotals[rIdx]}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  </div>
                );
              })()}

              {/* VISUAL MODE 3: Executive Pie / Donut Distribution Graph */}
              {visualMode === 'pie_donut' && (() => {
                const safeRowIdx =
                  pieRowIdx !== 'all' && pieRowIdx < matrix.rowLabels.length ? pieRowIdx : 'all';
                const pieSlices = matrix.colLabels.map((cLbl, cIdx) => {
                  const val =
                    safeRowIdx === 'all'
                      ? matrix.colTotals[cIdx]
                      : matrix.cells[safeRowIdx][cIdx].count;
                  return {
                    label: cLbl,
                    value: val,
                    color: EXECUTIVE_SERIES_COLORS[cIdx % EXECUTIVE_SERIES_COLORS.length],
                    sublabel:
                      safeRowIdx === 'all'
                        ? `All ${matrix.rowDimension.shortLabel}`
                        : matrix.rowLabels[safeRowIdx],
                  };
                });

                return (
                  <div className="space-y-4 pt-1">
                    {/* Row Slice Filter Pills */}
                    <div className="no-print flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-500 mr-1">Slice by:</span>
                      <button
                        type="button"
                        onClick={() => setPieRowIdx('all')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                          safeRowIdx === 'all'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        All Combined (n={matrix.grandTotal})
                      </button>
                      {matrix.rowLabels.map((rLbl, rIdx) => (
                        <button
                          key={rLbl}
                          type="button"
                          onClick={() => setPieRowIdx(rIdx)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                            safeRowIdx === rIdx
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {rLbl} ({matrix.rowTotals[rIdx]})
                        </button>
                      ))}
                    </div>

                    <PunchyDonutChart
                      data={pieSlices}
                      size={presentation ? 250 : 206}
                      presentation={presentation}
                      centerLabel={
                        safeRowIdx === 'all' ? matrix.unitLabel : matrix.rowLabels[safeRowIdx]
                      }
                    />
                  </div>
                );
              })()}

              {/* VISUAL MODE 4: Executive 100% Stacked Horizontal Comparison Bars */}
              {visualMode === 'stacked_100' && (
                <div className="space-y-3 pt-1">
                  {matrix.rowLabels.map((rLbl, rIdx) => {
                    const rTotal = matrix.rowTotals[rIdx];
                    const rowCells = matrix.cells[rIdx];
                    return (
                      <div key={rLbl} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-bold text-slate-800 truncate">
                            {mode === 'couple_pair' ? `Groom: ${rLbl}` : rLbl}
                          </span>
                          <span className="font-mono-tabular text-[11px] font-semibold text-slate-500 shrink-0">
                            {rTotal} {matrix.unitLabel} (
                            {matrix.grandTotal > 0
                              ? Math.round((rTotal / matrix.grandTotal) * 100)
                              : 0}
                            %)
                          </span>
                        </div>
                        <div className="h-8 w-full rounded-xl bg-slate-100 overflow-hidden flex p-0.5 gap-0.5 shadow-inner">
                          {rowCells.map((cell, cIdx) => {
                            if (cell.count === 0) return null;
                            const exactPct = rTotal > 0 ? (cell.count / rTotal) * 100 : 0;
                            const color =
                              EXECUTIVE_SERIES_COLORS[cIdx % EXECUTIVE_SERIES_COLORS.length];
                            const isHighlighted =
                              hoveredColIdx === cIdx ||
                              (hoveredCell?.r === rIdx && hoveredCell?.c === cIdx);
                            const isDimmed =
                              (hoveredColIdx !== null && hoveredColIdx !== cIdx) ||
                              (hoveredCell !== null &&
                                (hoveredCell.r !== rIdx || hoveredCell.c !== cIdx));

                            return (
                              <div
                                key={cell.colKey}
                                onMouseEnter={() => {
                                  setHoveredColIdx(cIdx);
                                  setHoveredCell({ r: rIdx, c: cIdx });
                                }}
                                onMouseLeave={() => {
                                  setHoveredColIdx(null);
                                  setHoveredCell(null);
                                }}
                                title={`${rLbl} × ${cell.colKey}: ${cell.count} ${matrix.unitLabel} (${cell.rowPct}% of row · ${cell.totalPct}% of total)`}
                                style={{
                                  width: `${exactPct}%`,
                                  backgroundColor: color,
                                  opacity: isDimmed ? 0.35 : 1,
                                  transform: isHighlighted ? 'scaleY(1.04)' : undefined,
                                }}
                                className="h-full rounded-lg flex items-center justify-center text-white text-[11px] font-extrabold font-mono-tabular transition-all duration-150 cursor-pointer overflow-hidden px-1 select-none"
                              >
                                {exactPct >= 11 ? `${cell.rowPct}%` : exactPct >= 6 ? cell.count : ''}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Interactive Color-Heatmap Crosstab Matrix Table (compact / hidden on presentation slide) */}
            {!presentation && (
            <div className="border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Table2 className="w-4 h-4 text-violet-600" />
                  <span className="text-xs font-bold text-slate-900">
                    Crosstab Comparison Table (Color-Intensity Heatmap)
                  </span>
                  {matrix.isPairAlignment && (
                    <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                      Green Outline = Exact Partner Match
                    </span>
                  )}
                </div>

                <div className="no-print inline-flex items-center p-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold">
                  {(
                    [
                      { id: 'row', label: 'Row %' },
                      { id: 'col', label: 'Col %' },
                      { id: 'total', label: 'Total %' },
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setPctBasis(b.id)}
                      className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                        pctBasis === b.id
                          ? 'bg-violet-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-white border-b border-slate-200">
                      <th className="py-3 px-4 font-bold text-slate-700 min-w-[160px] bg-slate-50/70">
                        {mode === 'couple_pair'
                          ? `Groom: ${matrix.rowDimension.shortLabel} \\ Bride: ${matrix.colDimension.shortLabel}`
                          : `${matrix.rowDimension.shortLabel} \\ ${matrix.colDimension.shortLabel}`}
                      </th>
                      {matrix.colLabels.map((cLbl, cIdx) => {
                        const color = EXECUTIVE_SERIES_COLORS[cIdx % EXECUTIVE_SERIES_COLORS.length];
                        const isColHot = hoveredColIdx === cIdx;
                        return (
                          <th
                            key={cLbl}
                            onMouseEnter={() => setHoveredColIdx(cIdx)}
                            onMouseLeave={() => setHoveredColIdx(null)}
                            className={`py-3 px-3 text-center font-bold whitespace-nowrap transition cursor-pointer ${
                              isColHot ? 'bg-slate-100' : ''
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: color }}
                              />
                              <span className="text-slate-800 max-w-[120px] truncate" title={cLbl}>
                                {cLbl}
                              </span>
                            </span>
                          </th>
                        );
                      })}
                      <th className="py-3 px-4 text-right font-extrabold text-slate-900 bg-slate-50/70 whitespace-nowrap">
                        Row Total
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {matrix.rowLabels.map((rLbl, rIdx) => {
                      const rTotal = matrix.rowTotals[rIdx];
                      const rShare =
                        matrix.grandTotal > 0
                          ? Math.round((rTotal / matrix.grandTotal) * 100)
                          : 0;
                      return (
                        <tr key={rLbl} className="hover:bg-slate-50/50">
                          <td className="py-3 px-4 font-bold text-slate-900 bg-slate-50/40 whitespace-nowrap">
                            {rLbl}
                          </td>

                          {matrix.cells[rIdx].map((cell, cIdx) => {
                            const color =
                              EXECUTIVE_SERIES_COLORS[cIdx % EXECUTIVE_SERIES_COLORS.length];
                            const pct = getCellPct(cell);
                            const intensity =
                              cell.count === 0
                                ? 0
                                : Math.min(0.42, 0.08 + (pct / 100) * 0.34);
                            const isDiag = matrix.isPairAlignment && rLbl === cell.colKey;
                            const isHot =
                              hoveredColIdx === cIdx ||
                              (hoveredCell?.r === rIdx && hoveredCell?.c === cIdx);

                            return (
                              <td
                                key={cell.colKey}
                                onMouseEnter={() => {
                                  setHoveredColIdx(cIdx);
                                  setHoveredCell({ r: rIdx, c: cIdx });
                                }}
                                onMouseLeave={() => {
                                  setHoveredColIdx(null);
                                  setHoveredCell(null);
                                }}
                                style={{
                                  backgroundColor:
                                    cell.count > 0 ? hexToRgba(color, intensity) : undefined,
                                }}
                                className={`py-2.5 px-3 text-center font-mono-tabular transition cursor-default ${
                                  isDiag && cell.count > 0
                                    ? 'ring-2 ring-inset ring-emerald-500'
                                    : isHot
                                    ? 'ring-1 ring-inset ring-slate-400'
                                    : ''
                                }`}
                              >
                                {cell.count === 0 ? (
                                  <span className="text-slate-300">—</span>
                                ) : (
                                  <div className="leading-tight">
                                    <div className="text-sm font-extrabold text-slate-950">
                                      {cell.count}
                                    </div>
                                    <div className="text-[10.5px] font-bold text-slate-700">
                                      {pct}%
                                    </div>
                                  </div>
                                )}
                              </td>
                            );
                          })}

                          <td className="py-3 px-4 text-right font-mono-tabular bg-slate-50/40 whitespace-nowrap">
                            <span className="font-extrabold text-slate-900">{rTotal}</span>
                            <span className="text-[11px] text-slate-500 ml-1">({rShare}%)</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>

                  <tfoot>
                    <tr className="bg-slate-100/80 border-t-2 border-slate-200 font-mono-tabular">
                      <td className="py-3 px-4 font-extrabold text-slate-900">Column Total</td>
                      {matrix.colTotals.map((t, cIdx) => {
                        const pct =
                          matrix.grandTotal > 0 ? Math.round((t / matrix.grandTotal) * 100) : 0;
                        return (
                          <td key={matrix.colLabels[cIdx]} className="py-3 px-3 text-center">
                            <div className="font-extrabold text-slate-900">{t}</div>
                            <div className="text-[10.5px] font-semibold text-slate-600">{pct}%</div>
                          </td>
                        );
                      })}
                      <td className="py-3 px-4 text-right font-extrabold text-slate-950">
                        {matrix.grandTotal} (100%)
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
