import React, { useEffect, useMemo, useState } from 'react';
import { CoupleRecord, FormTemplate, Municipality } from '../types';
import {
  buildCrosstabCsv,
  buildSmartCrosstabPresets,
  collectCrosstabDimensions,
  computeCrosstabMatrix,
  CrosstabDimensionId,
  CrosstabDimensionOption,
  LIVELY_CROSSTAB_COLORS,
} from '../utils/crosstabUtils';
import {
  ArrowLeftRight,
  BarChart3,
  CircleDot,
  Download,
  HeartHandshake,
  Layers,
  Sparkles,
  Table2,
  Users,
} from 'lucide-react';

interface CoupleCrosstabAnalyticsCardProps {
  couples: CoupleRecord[];
  forms: FormTemplate[];
  activeForm: FormTemplate;
  municipalities: Municipality[];
  scopeLabel: string;
  activeMunicipalityName?: string | null;
}

type GraphVisualMode = 'stacked_100' | 'grouped_columns' | 'bubble_matrix';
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
}) => {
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
  const [visualMode, setVisualMode] = useState<GraphVisualMode>('stacked_100');
  const [pctBasis, setPctBasis] = useState<PctBasis>('row');
  const [hoveredColIdx, setHoveredColIdx] = useState<number | null>(null);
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
      'Part 2 Exam Questions',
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
      className="chart-print-card bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs"
    >
      {/* Lively Vibrant Gradient Top Accent Ribbon */}
      <div
        aria-hidden="true"
        className="h-1.5 w-full"
        style={{
          background:
            'linear-gradient(90deg, #0EA5E9 0%, #10B981 28%, #8B5CF6 56%, #EC4899 80%, #F97316 100%)',
        }}
      />

      <div className="p-5 space-y-5">
        {/* Header + Export */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500 via-violet-500 to-pink-500 text-white inline-flex items-center justify-center shadow-xs shrink-0">
                  <Sparkles className="w-4 h-4" />
                </span>
                <span>Couple Data Insights &amp; Crosstab Comparison</span>
              </h2>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-violet-50 text-violet-800 border border-violet-200">
                {scopeLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Cross-compare any two encoded couple answers—or match Groom vs Bride responses—to uncover counseling priorities, age/livelihood patterns, and partner alignment.
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!matrix || matrix.grandTotal === 0}
              onClick={handleExportCsv}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5 text-sky-600" />
              <span>Export Crosstab CSV</span>
            </button>
          </div>
        </div>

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

        {/* Crosstab Variable Builder Controls */}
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

                {/* Graph Style Switcher */}
                <div className="no-print inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setVisualMode('stacked_100')}
                    className={`px-2.5 py-1.5 rounded-md inline-flex items-center gap-1.5 cursor-pointer transition ${
                      visualMode === 'stacked_100'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 text-sky-600" />
                    <span>100% Stacked</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisualMode('grouped_columns')}
                    className={`px-2.5 py-1.5 rounded-md inline-flex items-center gap-1.5 cursor-pointer transition ${
                      visualMode === 'grouped_columns'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-violet-600" />
                    <span>Grouped Bars</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisualMode('bubble_matrix')}
                    className={`px-2.5 py-1.5 rounded-md inline-flex items-center gap-1.5 cursor-pointer transition ${
                      visualMode === 'bubble_matrix'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <CircleDot className="w-3.5 h-3.5 text-pink-600" />
                    <span>Bubble Matrix</span>
                  </button>
                </div>
              </div>

              {/* Interactive Colorful Column Legend (hover highlights across graph + table) */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {matrix.colLabels.map((cLbl, cIdx) => {
                  const color = LIVELY_CROSSTAB_COLORS[cIdx % LIVELY_CROSSTAB_COLORS.length];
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
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1.5 transition cursor-pointer ${
                        isActive
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-white text-slate-800 border-slate-200 hover:border-slate-400'
                      }`}
                      style={{ opacity: isDimmed ? 0.45 : 1 }}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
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

              {/* VISUAL MODE 1: Lively 100% Stacked Horizontal Comparison Bars */}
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
                              LIVELY_CROSSTAB_COLORS[cIdx % LIVELY_CROSSTAB_COLORS.length];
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

              {/* VISUAL MODE 2: Lively Grouped Vertical Column SVG Graph */}
              {visualMode === 'grouped_columns' && (() => {
                const maxVal = Math.max(1, matrix.maxCellCount);
                const niceMax = maxVal <= 4 ? 4 : Math.ceil(maxVal * 1.18);
                const numCols = Math.max(1, matrix.colLabels.length);
                const groupWidth = Math.max(88, numCols * 24 + 28);
                const padLeft = 38;
                const padRight = 18;
                const padTop = 26;
                const padBottom = 46;
                const vbWidth = Math.max(460, padLeft + padRight + matrix.rowLabels.length * groupWidth);
                const vbHeight = 250;
                const plotW = vbWidth - padLeft - padRight;
                const plotH = vbHeight - padTop - padBottom;
                const slotW = plotW / Math.max(1, matrix.rowLabels.length);
                const innerW = slotW * 0.78;
                const barGap = 4;
                const barW = Math.min(28, Math.max(10, (innerW - barGap * (numCols - 1)) / numCols));

                return (
                  <div className="w-full overflow-x-auto pt-1">
                    <svg
                      viewBox={`0 0 ${vbWidth} ${vbHeight}`}
                      className="w-full h-auto min-w-[360px] select-none"
                      role="img"
                      aria-label="Grouped crosstab comparison bar chart"
                    >
                      {[0, 1, 2, 3, 4].map((step) => {
                        const frac = step / 4;
                        const y = padTop + plotH * (1 - frac);
                        const tick = Math.round(niceMax * frac);
                        return (
                          <g key={step}>
                            <line
                              x1={padLeft}
                              x2={vbWidth - padRight}
                              y1={y}
                              y2={y}
                              stroke={step === 0 ? '#CBD5E1' : '#E2E8F0'}
                              strokeWidth={step === 0 ? 1.25 : 1}
                              strokeDasharray={step === 0 ? undefined : '3 3'}
                            />
                            <text
                              x={padLeft - 8}
                              y={y + 3.5}
                              textAnchor="end"
                              fontSize="10"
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
                        const shortRow = rLbl.length > 15 ? `${rLbl.slice(0, 14)}…` : rLbl;

                        return (
                          <g key={rLbl}>
                            {matrix.cells[rIdx].map((cell, cIdx) => {
                              const color =
                                LIVELY_CROSSTAB_COLORS[cIdx % LIVELY_CROSSTAB_COLORS.length];
                              const barH =
                                cell.count > 0 ? Math.max(4, (cell.count / niceMax) * plotH) : 0;
                              const x = startX + cIdx * (barW + barGap);
                              const y = padTop + plotH - barH;
                              const isDimmed = hoveredColIdx !== null && hoveredColIdx !== cIdx;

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
                                  <rect
                                    x={x}
                                    y={y}
                                    width={barW}
                                    height={barH}
                                    rx={5}
                                    fill={color}
                                    opacity={isDimmed ? 0.3 : 1}
                                    className="transition-opacity duration-150"
                                  />
                                  {cell.count > 0 && (
                                    <text
                                      x={x + barW / 2}
                                      y={Math.max(13, y - 5)}
                                      textAnchor="middle"
                                      fontSize="10"
                                      fontWeight="700"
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
                              y={padTop + plotH + 18}
                              textAnchor="middle"
                              fontSize="10.5"
                              fontWeight="700"
                              fill="#334155"
                            >
                              {shortRow}
                            </text>
                            <text
                              x={groupCenter}
                              y={padTop + plotH + 32}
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
                );
              })()}

              {/* VISUAL MODE 3: Lively Proportional Bubble Matrix */}
              {visualMode === 'bubble_matrix' && (
                <div className="overflow-x-auto pt-1">
                  <div className="min-w-[440px] space-y-2">
                    <div
                      className="grid gap-2 items-center text-[11px] font-bold text-slate-600 pb-1 border-b border-slate-200"
                      style={{
                        gridTemplateColumns: `minmax(120px, 1.4fr) repeat(${matrix.colLabels.length}, minmax(64px, 1fr))`,
                      }}
                    >
                      <span className="text-slate-500">
                        {mode === 'couple_pair' ? 'Groom ↓ / Bride →' : 'Row ↓ / Col →'}
                      </span>
                      {matrix.colLabels.map((cLbl, cIdx) => (
                        <span
                          key={cLbl}
                          className="text-center truncate px-1"
                          style={{
                            color: LIVELY_CROSSTAB_COLORS[cIdx % LIVELY_CROSSTAB_COLORS.length],
                          }}
                          title={cLbl}
                        >
                          {cLbl}
                        </span>
                      ))}
                    </div>

                    {matrix.rowLabels.map((rLbl, rIdx) => (
                      <div
                        key={rLbl}
                        className="grid gap-2 items-center py-1"
                        style={{
                          gridTemplateColumns: `minmax(120px, 1.4fr) repeat(${matrix.colLabels.length}, minmax(64px, 1fr))`,
                        }}
                      >
                        <div className="text-xs font-bold text-slate-800 truncate pr-2" title={rLbl}>
                          {rLbl}
                        </div>
                        {matrix.cells[rIdx].map((cell, cIdx) => {
                          const color =
                            LIVELY_CROSSTAB_COLORS[cIdx % LIVELY_CROSSTAB_COLORS.length];
                          const ratio =
                            matrix.maxCellCount > 0 ? cell.count / matrix.maxCellCount : 0;
                          const sizePx = cell.count === 0 ? 10 : Math.round(24 + Math.sqrt(ratio) * 32);
                          const isDiag = matrix.isPairAlignment && rLbl === cell.colKey;
                          const isDimmed = hoveredColIdx !== null && hoveredColIdx !== cIdx;

                          return (
                            <div
                              key={cell.colKey}
                              className="flex items-center justify-center h-14"
                              onMouseEnter={() => {
                                setHoveredColIdx(cIdx);
                                setHoveredCell({ r: rIdx, c: cIdx });
                              }}
                              onMouseLeave={() => {
                                setHoveredColIdx(null);
                                setHoveredCell(null);
                              }}
                            >
                              {cell.count === 0 ? (
                                <span className="w-2 h-2 rounded-full bg-slate-200" />
                              ) : (
                                <div
                                  title={`${rLbl} × ${cell.colKey}: ${cell.count} ${matrix.unitLabel} (${cell.rowPct}% of row · ${cell.totalPct}% of total)`}
                                  style={{
                                    width: sizePx,
                                    height: sizePx,
                                    backgroundColor: color,
                                    boxShadow: isDiag
                                      ? `0 0 0 3px #FFFFFF, 0 0 0 5px #10B981`
                                      : `0 6px 14px -4px ${hexToRgba(color, 0.55)}`,
                                    opacity: isDimmed ? 0.3 : 1,
                                  }}
                                  className="rounded-full text-white font-extrabold font-mono-tabular text-xs flex flex-col items-center justify-center leading-none transition-all duration-150 cursor-pointer"
                                >
                                  <span>{cell.count}</span>
                                  {sizePx >= 42 && (
                                    <span className="text-[9px] font-semibold opacity-90 mt-0.5">
                                      {cell.rowPct}%
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Color-Heatmap Crosstab Matrix Table */}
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
                        const color = LIVELY_CROSSTAB_COLORS[cIdx % LIVELY_CROSSTAB_COLORS.length];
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
                              LIVELY_CROSSTAB_COLORS[cIdx % LIVELY_CROSSTAB_COLORS.length];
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
          </>
        )}
      </div>
    </section>
  );
};
