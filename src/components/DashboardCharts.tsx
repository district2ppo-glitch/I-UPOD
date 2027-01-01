import React, { useId, useState } from 'react';

/**
 * Refined Executive & Institutional Presentation Palette.
 * High-contrast, colorblind-conscious, crisp on boardroom projectors and printed PDFs.
 */
export const PUNCHY_PALETTE = [
  'var(--chart-c1, #0F766E)', // Deep Institutional Teal
  'var(--chart-c2, #1D4ED8)', // Executive Royal Blue
  'var(--chart-c3, #D97706)', // Warm Ochre Amber
  'var(--chart-c4, #BE123C)', // Authoritative Crimson
  'var(--chart-c5, #4F46E5)', // Boardroom Indigo
  'var(--chart-c6, #059669)', // Civic Emerald
  'var(--chart-c7, #0284C7)', // Cerulean Sky
  'var(--chart-c8, #7C3AED)', // Royal Violet
  'var(--chart-c9, #C2410C)', // Burnt Sienna
  'var(--chart-c10, #334155)', // Slate Charcoal
];

export const RATING_SCALE_COLORS: Record<string, string> = {
  '1': 'var(--chart-c4, #BE123C)',
  '2': 'var(--chart-c3, #EA580C)',
  '3': 'var(--chart-c6, #D97706)',
  '4': 'var(--chart-c8, #0284C7)',
  '5': 'var(--chart-c7, #059669)',
};

/**
 * Computes human-friendly rounded Y-axis ticks (1, 2, 5, 10, 20, 25, 50, 100...)
 * so charts always look clean and executive on slides and printed reports.
 */
export function computeNiceScale(maxValue: number, tickCount = 4): { niceMax: number; ticks: number[] } {
  const safeMax = Math.max(1, maxValue);
  const rawStep = safeMax / tickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let niceStepFactor = 1;
  if (normalized <= 1) niceStepFactor = 1;
  else if (normalized <= 2) niceStepFactor = 2;
  else if (normalized <= 2.5) niceStepFactor = 2.5;
  else if (normalized <= 5) niceStepFactor = 5;
  else niceStepFactor = 10;

  let step = niceStepFactor * magnitude;
  if (step < 1) step = 1;
  else if (step < 5 && !Number.isInteger(step)) step = Math.ceil(step);

  const niceMax = Math.max(step * tickCount, Math.ceil(safeMax / step) * step);
  const ticks: number[] = [];
  for (let i = 0; i <= tickCount; i++) {
    ticks.push(Math.round((niceMax * i) / tickCount));
  }
  return { niceMax, ticks };
}

/**
 * Fritsch-Carlson monotone cubic Bezier spline generator.
 * Produces smooth executive trend curves that NEVER overshoot peaks or dip below zero.
 */
export function buildSmoothMonotonePath(pts: Array<{ x: number; y: number }>): string {
  const n = pts.length;
  if (n === 0) return '';
  if (n === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  if (n === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dxi = pts[i + 1].x - pts[i].x;
    const dyi = pts[i + 1].y - pts[i].y;
    dx.push(dxi);
    dy.push(dyi);
    m.push(dxi !== 0 ? dyi / dxi : 0);
  }

  const tangents: number[] = new Array(n).fill(0);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (m[i - 1] + m[i]) * 0.5;
    }
  }

  // Clamp tangents to preserve monotonicity
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m[i];
      const b = tangents[i + 1] / m[i];
      const s = a * a + b * b;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        tangents[i] = t * a * m[i];
        tangents[i + 1] = t * b * m[i];
      }
    }
  }

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    const cp1x = pts[i].x + h;
    const cp1y = pts[i].y + tangents[i] * h;
    const cp2x = pts[i + 1].x - h;
    const cp2y = pts[i + 1].y - tangents[i + 1] * h;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
  }
  return d;
}

/**
 * Generates a top-rounded SVG bar rectangle path (flat bottom along X-axis, rounded top corners).
 */
function buildTopRoundedBarPath(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0 || w <= 0) return '';
  const radius = Math.min(r, w / 2, h);
  const x2 = x + w;
  const y2 = y + h;
  return [
    `M ${x.toFixed(1)} ${y2.toFixed(1)}`,
    `L ${x.toFixed(1)} ${(y + radius).toFixed(1)}`,
    `Q ${x.toFixed(1)} ${y.toFixed(1)} ${(x + radius).toFixed(1)} ${y.toFixed(1)}`,
    `L ${(x2 - radius).toFixed(1)} ${y.toFixed(1)}`,
    `Q ${x2.toFixed(1)} ${y.toFixed(1)} ${x2.toFixed(1)} ${(y + radius).toFixed(1)}`,
    `L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    'Z',
  ].join(' ');
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArcWedge(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startDeg: number,
  endDeg: number
): string {
  const sweep = Math.min(359.95, Math.max(0.1, endDeg - startDeg));
  const effEnd = startDeg + sweep;
  const largeArc = sweep > 180 ? 1 : 0;

  const p1 = polarToCartesian(cx, cy, outerR, startDeg);
  const p2 = polarToCartesian(cx, cy, outerR, effEnd);

  if (innerR <= 0.5) {
    return [
      `M ${cx.toFixed(2)} ${cy.toFixed(2)}`,
      `L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
      `A ${outerR.toFixed(2)} ${outerR.toFixed(2)} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
      'Z',
    ].join(' ');
  }

  const p3 = polarToCartesian(cx, cy, innerR, effEnd);
  const p4 = polarToCartesian(cx, cy, innerR, startDeg);

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR.toFixed(2)} ${outerR.toFixed(2)} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR.toFixed(2)} ${innerR.toFixed(2)} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export interface DonutSliceDatum {
  label: string;
  labelSuffix?: string;
  labelSuffixTone?: 'groom' | 'bride';
  value: number;
  color?: string;
  sublabel?: string;
}

interface PunchyDonutChartProps {
  data: DonutSliceDatum[];
  centerLabel?: string;
  centerValue?: string | number;
  emptyText?: string;
  size?: number;
  variant?: 'donut' | 'pie';
  presentation?: boolean;
}

/**
 * Executive SVG Donut / Pie Chart with true geometric wedges, radial hover pop-out,
 * direct percentage callouts, and structured boardroom legend with share bars.
 */
export const PunchyDonutChart: React.FC<PunchyDonutChartProps> = ({
  data,
  centerLabel = 'Total',
  centerValue,
  emptyText = 'No recorded responses yet.',
  size = 188,
  variant = 'donut',
  presentation = false,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [chartStyle, setChartStyle] = useState<'donut' | 'pie'>(variant);
  const shadowId = useId();

  const activeData = data.filter((d) => d.value > 0);
  const total = activeData.reduce((sum, d) => sum + d.value, 0);

  if (total === 0) {
    return (
      <div className="py-8 px-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
        {emptyText}
      </div>
    );
  }

  const effectiveSize = presentation ? Math.max(240, size) : size;
  const cx = effectiveSize / 2;
  const cy = effectiveSize / 2;
  const outerR = effectiveSize * 0.43;
  const innerR = chartStyle === 'pie' ? 0 : effectiveSize * 0.255;

  let cursorDeg = 0;
  const segments = activeData.map((item, idx) => {
    const fraction = item.value / total;
    const sweepDeg = fraction * 360;
    const startDeg = cursorDeg;
    const endDeg = cursorDeg + sweepDeg;
    const midDeg = startDeg + sweepDeg * 0.5;
    cursorDeg = endDeg;

    const labelR = chartStyle === 'pie' ? outerR * 0.62 : (outerR + innerR) * 0.5;
    const labelPos = polarToCartesian(cx, cy, labelR, midDeg);
    const rad = ((midDeg - 90) * Math.PI) / 180;
    const popDist = activeData.length > 1 ? 5.5 : 0;

    return {
      ...item,
      color: item.color || PUNCHY_PALETTE[idx % PUNCHY_PALETTE.length],
      pct: Math.round(fraction * 100),
      exactPct: (fraction * 100).toFixed(1),
      startDeg,
      endDeg,
      labelPos,
      popX: Math.cos(rad) * popDist,
      popY: Math.sin(rad) * popDist,
      path: describeArcWedge(cx, cy, outerR, innerR, startDeg, endDeg),
    };
  });

  const hoveredItem = hoveredIdx !== null ? segments[hoveredIdx] : null;

  return (
    <div className="space-y-3">
      <div
        className={`flex flex-col sm:flex-row items-center ${
          presentation ? 'gap-8' : 'gap-5'
        }`}
      >
        {/* Pie / Donut SVG Graphic */}
        <div className="flex flex-col items-center gap-2 shrink-0">
          <div
            className="relative shrink-0"
            style={{ width: effectiveSize, height: effectiveSize }}
          >
            <svg
              viewBox={`0 0 ${effectiveSize} ${effectiveSize}`}
              width={effectiveSize}
              height={effectiveSize}
              className="overflow-visible select-none"
              role="img"
              aria-label="Distribution pie chart"
            >
              <defs>
                <filter id={shadowId} x="-15%" y="-15%" width="130%" height="130%">
                  <feDropShadow dx="0" dy="3" stdDeviation="3.5" floodColor="#0F172A" floodOpacity="0.12" />
                </filter>
              </defs>

              <g filter={`url(#${shadowId})`}>
                {segments.map((seg, idx) => {
                  const isHovered = hoveredIdx === idx;
                  const isDimmed = hoveredIdx !== null && !isHovered;
                  return (
                    <g
                      key={seg.label}
                      style={{
                        transform: isHovered
                          ? `translate(${seg.popX.toFixed(1)}px, ${seg.popY.toFixed(1)}px)`
                          : 'translate(0px, 0px)',
                        transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms ease',
                        opacity: isDimmed ? 0.42 : 1,
                      }}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      onClick={() => setHoveredIdx((cur) => (cur === idx ? null : idx))}
                    >
                      <title>{`${seg.label}: ${seg.value} (${seg.exactPct}%)`}</title>
                      <path
                        d={seg.path}
                        fill={seg.color}
                        stroke="#FFFFFF"
                        strokeWidth={segments.length > 1 ? 2 : 0}
                        strokeLinejoin="round"
                      />
                      {seg.pct >= 10 && (
                        <text
                          x={seg.labelPos.x}
                          y={seg.labelPos.y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={presentation ? 12 : effectiveSize >= 180 ? 10.5 : 9.5}
                          fontWeight="800"
                          fill="#FFFFFF"
                          className="font-mono-tabular pointer-events-none"
                          style={{ textShadow: '0 1px 2px rgba(15,23,42,0.45)' }}
                        >
                          {seg.pct}%
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>

            {/* Center KPI Readout (Donut Mode) */}
            {chartStyle === 'donut' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-5">
                <span
                  className={`font-mono-tabular font-extrabold text-slate-900 leading-none ${
                    presentation ? 'text-2xl' : 'text-xl'
                  }`}
                >
                  {hoveredItem ? `${hoveredItem.pct}%` : centerValue ?? total}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-1 max-w-[96px] truncate">
                  {hoveredItem ? hoveredItem.label : centerLabel}
                </span>
                {hoveredItem && (
                  <span className="text-[10px] font-mono-tabular font-semibold text-slate-600 mt-0.5">
                    {hoveredItem.value} of {total}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Crisp Donut / Pie Style Switcher */}
          <div className="no-print inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-bold">
            <button
              type="button"
              onClick={() => setChartStyle('donut')}
              className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                chartStyle === 'donut'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Donut
            </button>
            <button
              type="button"
              onClick={() => setChartStyle('pie')}
              className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                chartStyle === 'pie'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Pie
            </button>
          </div>
        </div>

        {/* Executive Structured Legend with Mini Share Bars */}
        <div className="flex-1 w-full space-y-2 min-w-0">
          {segments.map((seg, idx) => {
            const isHovered = hoveredIdx === idx;
            return (
              <div
                key={seg.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => setHoveredIdx((cur) => (cur === idx ? null : idx))}
                className={`px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                  isHovered
                    ? 'bg-slate-50 border-slate-300 shadow-2xs'
                    : 'bg-white border-slate-100 hover:border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-xs shrink-0 ring-1 ring-black/10"
                      style={{ backgroundColor: seg.color }}
                    />
                    <div className="min-w-0">
                      <p
                        className={`font-bold text-slate-800 truncate ${
                          presentation ? 'text-sm' : 'text-xs'
                        }`}
                      >
                        <span>{seg.label}</span>
                        {seg.labelSuffix && (
                          <span
                            className={`ml-1.5 text-[10px] font-semibold ${
                              seg.labelSuffixTone === 'groom'
                                ? 'text-blue-700'
                                : seg.labelSuffixTone === 'bride'
                                ? 'text-rose-700'
                                : 'text-slate-500'
                            }`}
                          >
                            · {seg.labelSuffix}
                          </span>
                        )}
                      </p>
                      {seg.sublabel && (
                        <p className="text-[10.5px] text-slate-500 truncate font-mono-tabular">
                          {seg.sublabel}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="text-right font-mono-tabular shrink-0">
                    <span
                      className={`font-extrabold text-slate-900 ${
                        presentation ? 'text-sm' : 'text-xs'
                      }`}
                    >
                      {seg.value}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 ml-1.5">
                      {seg.pct}%
                    </span>
                  </div>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(2, seg.pct)}%`, backgroundColor: seg.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export interface VerticalBarDatum {
  label: string;
  shortLabel?: string;
  value: number;
  color?: string;
  sublabel?: string;
}

interface PunchyVerticalBarChartProps {
  data: VerticalBarDatum[];
  height?: number;
  emptyText?: string;
  valueSuffix?: string;
  presentation?: boolean;
  showAverageLine?: boolean;
  showSharePct?: boolean;
}

/**
 * Executive Column Bar Graph with human-rounded Y-axis ticks, top-rounded gradient columns,
 * optional average benchmark line, direct data labels, floating tooltip, and touch tap support.
 */
export const PunchyVerticalBarChart: React.FC<PunchyVerticalBarChartProps> = ({
  data,
  height = 240,
  emptyText = 'No data available yet.',
  valueSuffix = '',
  presentation = false,
  showAverageLine = false,
  showSharePct = false,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const uid = useId();

  if (data.length === 0) {
    return (
      <div className="py-8 px-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const totalVal = data.reduce((sum, d) => sum + d.value, 0);
  const avgVal = data.length > 0 ? totalVal / data.length : 0;
  const { niceMax, ticks } = computeNiceScale(maxVal, 4);

  const vbWidth = Math.max(presentation ? 580 : 460, data.length * (presentation ? 104 : 92));
  const vbHeight = presentation ? Math.max(280, height) : height;
  const padTop = 34;
  const padBottom = 48;
  const padLeft = 42;
  const padRight = 22;
  const plotW = vbWidth - padLeft - padRight;
  const plotH = vbHeight - padTop - padBottom;

  const slotW = plotW / data.length;
  const barW = Math.min(presentation ? 56 : 46, Math.max(22, slotW * 0.52));
  const avgY = padTop + plotH - (avgVal / niceMax) * plotH;

  const hoveredItem = hoveredIdx !== null ? data[hoveredIdx] : null;
  const hoveredPct =
    hoveredItem && totalVal > 0 ? Math.round((hoveredItem.value / totalVal) * 100) : 0;

  return (
    <div className="space-y-2">
      {/* Live Executive Hover / Tap Readout */}
      <div className="flex items-center justify-between gap-2 min-h-[22px] text-[11px] text-slate-500">
        <span className="truncate">
          {hoveredItem ? (
            <span className="inline-flex items-center gap-2 text-slate-800 font-semibold">
              <span
                className="w-2.5 h-2.5 rounded-xs inline-block shrink-0"
                style={{
                  backgroundColor:
                    hoveredItem.color || PUNCHY_PALETTE[(hoveredIdx || 0) % PUNCHY_PALETTE.length],
                }}
              />
              <span className="truncate">{hoveredItem.label}:</span>
              <strong className="font-mono-tabular text-slate-950">
                {hoveredItem.value.toLocaleString()}
                {valueSuffix}
              </strong>
              {showSharePct && totalVal > 0 && (
                <span className="text-teal-700 font-mono-tabular font-bold">
                  ({hoveredPct}%)
                </span>
              )}
              {hoveredItem.sublabel && (
                <span className="text-slate-500 font-mono-tabular hidden sm:inline">
                  · {hoveredItem.sublabel}
                </span>
              )}
            </span>
          ) : (
            <span>Hover or tap any bar for exact metrics</span>
          )}
        </span>
        <span className="font-mono-tabular text-[10.5px] font-semibold text-slate-400 shrink-0">
          Peak: {maxVal.toLocaleString()}
          {valueSuffix}
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${vbWidth} ${vbHeight}`}
          className="w-full h-auto min-w-[300px] select-none"
          role="img"
          aria-label="Executive vertical bar graph"
        >
          <defs>
            {data.map((item, idx) => {
              const color = item.color || PUNCHY_PALETTE[idx % PUNCHY_PALETTE.length];
              return (
                <linearGradient
                  key={`grad-${idx}`}
                  id={`${uid}-bar-${idx}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor={color} stopOpacity="1" />
                  <stop offset="100%" stopColor={color} stopOpacity="0.72" />
                </linearGradient>
              );
            })}
            <filter id={`${uid}-shadow`} x="-10%" y="-10%" width="120%" height="125%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.2" floodColor="#0F172A" floodOpacity="0.1" />
            </filter>
          </defs>

          {/* Horizontal Presentation Gridlines */}
          {ticks.map((tickVal, idx) => {
            const frac = idx / Math.max(1, ticks.length - 1);
            const y = padTop + plotH * (1 - frac);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  x2={vbWidth - padRight}
                  y1={y}
                  y2={y}
                  stroke={
                    idx === 0
                      ? 'var(--theme-border-strong, #94A3B8)'
                      : 'var(--theme-border, #E2E8F0)'
                  }
                  strokeWidth={idx === 0 ? 1.4 : 1}
                  strokeDasharray={idx === 0 ? undefined : '4 4'}
                />
                <text
                  x={padLeft - 10}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={presentation ? 11.5 : 10}
                  fontWeight="600"
                  fill="var(--theme-text-muted, #64748B)"
                  className="font-mono-tabular"
                >
                  {tickVal}
                </text>
              </g>
            );
          })}

          {/* Optional Dashed Mean Benchmark Line */}
          {showAverageLine && data.length >= 3 && avgVal > 0 && (
            <g className="pointer-events-none">
              <line
                x1={padLeft}
                x2={vbWidth - padRight}
                y1={avgY}
                y2={avgY}
                stroke="#0F766E"
                strokeOpacity={0.45}
                strokeWidth={1.25}
                strokeDasharray="5 4"
              />
              <rect
                x={vbWidth - padRight - 58}
                y={Math.max(padTop, avgY - 16)}
                width={56}
                height={14}
                rx={4}
                fill="#F0FDFA"
                stroke="#99F6E4"
                strokeWidth={0.8}
              />
              <text
                x={vbWidth - padRight - 30}
                y={Math.max(padTop + 10, avgY - 6)}
                textAnchor="middle"
                fontSize={8.5}
                fontWeight="700"
                fill="#0F766E"
                className="font-mono-tabular"
              >
                Avg {avgVal >= 10 ? Math.round(avgVal) : avgVal.toFixed(1)}
              </text>
            </g>
          )}

          {/* Executive Columns */}
          {data.map((item, idx) => {
            const barH = item.value > 0 ? Math.max(5, (item.value / niceMax) * plotH) : 0;
            const x = padLeft + idx * slotW + (slotW - barW) / 2;
            const y = padTop + plotH - barH;
            const isHovered = hoveredIdx === idx;
            const isDimmed = hoveredIdx !== null && !isHovered;
            const itemPct = totalVal > 0 ? Math.round((item.value / totalVal) * 100) : 0;

            return (
              <g
                key={item.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => setHoveredIdx((cur) => (cur === idx ? null : idx))}
                className="cursor-pointer"
              >
                <title>
                  {`${item.label}: ${item.value}${valueSuffix}${item.sublabel ? ` (${item.sublabel})` : ''}`}
                </title>

                {/* Hover Spotlight Column */}
                <rect
                  x={padLeft + idx * slotW + 4}
                  y={padTop - 4}
                  width={Math.max(4, slotW - 8)}
                  height={plotH + 4}
                  rx={8}
                  fill="var(--theme-surface-alt, #F1F5F9)"
                  opacity={isHovered ? 0.9 : 0}
                  className="transition-opacity duration-150"
                />

                {/* Top-Rounded Gradient Column */}
                {barH > 0 && (
                  <path
                    d={buildTopRoundedBarPath(x, y, barW, barH, 8)}
                    fill={`url(#${uid}-bar-${idx})`}
                    filter={isHovered ? `url(#${uid}-shadow)` : undefined}
                    opacity={isDimmed ? 0.42 : 1}
                    className="transition-opacity duration-150"
                  />
                )}

                {/* Crisp Direct Data Callout Above Column */}
                <text
                  x={x + barW / 2}
                  y={Math.max(15, y - 9)}
                  textAnchor="middle"
                  fontSize={presentation ? 13 : 11.5}
                  fontWeight="800"
                  fill="var(--theme-text-primary, #0F172A)"
                  opacity={isDimmed ? 0.45 : 1}
                  className="font-mono-tabular transition-opacity duration-150"
                >
                  {item.value.toLocaleString()}
                  {valueSuffix}
                </text>

                {/* Subtle % Share Badge Inside Tall Bars */}
                {showSharePct && barH >= 28 && totalVal > 0 && (
                  <text
                    x={x + barW / 2}
                    y={y + barH / 2 + 3.5}
                    textAnchor="middle"
                    fontSize={presentation ? 10.5 : 9.5}
                    fontWeight="800"
                    fill="#FFFFFF"
                    opacity={isDimmed ? 0.45 : 0.95}
                    className="font-mono-tabular pointer-events-none"
                    style={{ textShadow: '0 1px 2px rgba(15,23,42,0.35)' }}
                  >
                    {itemPct}%
                  </text>
                )}

                {/* X-Axis Stage Label */}
                <text
                  x={x + barW / 2}
                  y={padTop + plotH + 18}
                  textAnchor="middle"
                  fontSize={presentation ? 12 : 10.5}
                  fontWeight={isHovered ? '800' : '700'}
                  fill={isHovered ? '#0F172A' : 'var(--theme-text-secondary, #1E293B)'}
                >
                  {item.shortLabel || item.label}
                </text>

                {item.sublabel && (
                  <text
                    x={x + barW / 2}
                    y={padTop + plotH + 33}
                    textAnchor="middle"
                    fontSize={presentation ? 10.5 : 9.5}
                    fontWeight="600"
                    fill="var(--theme-text-muted, #64748B)"
                    className="font-mono-tabular"
                  >
                    {item.sublabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

export interface HorizontalBarDatum {
  label: string;
  labelSuffix?: string;
  labelSuffixTone?: 'groom' | 'bride';
  primaryValue: number;
  secondaryValue?: number;
  totalValue: number;
  pct: number;
  metaText?: string;
  color?: string;
}

interface PunchyHorizontalBarChartProps {
  data: HorizontalBarDatum[];
  primaryLabel?: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  useSplitColors?: boolean;
  emptyText?: string;
  presentation?: boolean;
  onSelectRow?: (index: number) => void;
}

/**
 * Executive Ranked Horizontal Bar Chart with subtle scale reference gridlines,
 * rank badges, optional row click-to-drill-down, and split Groom/Bride support.
 */
export const PunchyHorizontalBarChart: React.FC<PunchyHorizontalBarChartProps> = ({
  data,
  primaryLabel = 'Groom',
  secondaryLabel = 'Bride',
  primaryColor = 'var(--chart-groom, #1D4ED8)',
  secondaryColor = 'var(--chart-bride, #DB2777)',
  useSplitColors = false,
  emptyText = 'No chosen answers recorded yet.',
  presentation = false,
  onSelectRow,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const activeData = data.filter((d) => d.totalValue > 0);
  if (activeData.length === 0) {
    return (
      <div className="py-6 px-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
        {emptyText}
      </div>
    );
  }

  const maxTotal = Math.max(1, ...activeData.map((d) => d.totalValue));

  return (
    <div className="space-y-3">
      {useSplitColors && (
        <div className="flex items-center gap-5 text-[11px] font-bold text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-3 rounded-xs inline-block"
              style={{ backgroundColor: primaryColor }}
            />
            <span>{primaryLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-3 rounded-xs inline-block"
              style={{ backgroundColor: secondaryColor }}
            />
            <span>{secondaryLabel}</span>
          </span>
        </div>
      )}

      <div className="space-y-2.5">
        {activeData.map((row, idx) => {
          const widthPct = Math.max(3, Math.round((row.totalValue / maxTotal) * 100));
          const barColor = row.color || PUNCHY_PALETTE[idx % PUNCHY_PALETTE.length];
          const primaryShare =
            useSplitColors && row.totalValue > 0
              ? (row.primaryValue / row.totalValue) * 100
              : 100;
          const secondaryShare =
            useSplitColors && row.totalValue > 0 && row.secondaryValue !== undefined
              ? (row.secondaryValue / row.totalValue) * 100
              : 0;
          const isHovered = hoveredIdx === idx;
          const isDimmed = hoveredIdx !== null && !isHovered;

          return (
            <div
              key={row.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => {
                setHoveredIdx((cur) => (cur === idx ? null : idx));
                if (onSelectRow) onSelectRow(idx);
              }}
              className={`rounded-xl px-2.5 py-2 transition-all ${
                onSelectRow ? 'cursor-pointer' : 'cursor-default'
              } ${
                isHovered ? 'bg-slate-50 ring-1 ring-slate-200' : ''
              }`}
              style={{ opacity: isDimmed ? 0.55 : 1 }}
            >
              <div className="flex items-baseline justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  {activeData.length >= 3 && (
                    <span className="w-5 h-5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-mono-tabular font-bold text-slate-500 flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                  )}
                  <span
                    className={`font-bold text-slate-800 truncate ${
                      presentation ? 'text-sm' : 'text-xs'
                    }`}
                  >
                    <span>{row.label}</span>
                    {row.labelSuffix && (
                      <span
                        className={`ml-1.5 text-[11px] font-semibold ${
                          row.labelSuffixTone === 'groom'
                            ? 'text-blue-700'
                            : row.labelSuffixTone === 'bride'
                            ? 'text-rose-700'
                            : 'text-slate-500'
                        }`}
                      >
                        · {row.labelSuffix}
                      </span>
                    )}
                  </span>
                </div>
                <span
                  className={`font-mono-tabular text-slate-600 shrink-0 ${
                    presentation ? 'text-xs' : 'text-[11px]'
                  }`}
                >
                  <strong className="text-slate-950 font-extrabold">{row.totalValue}</strong>{' '}
                  <span className="text-slate-500">({row.pct}%)</span>
                  {row.metaText ? ` · ${row.metaText}` : ''}
                </span>
              </div>

              <div
                className={`relative rounded-lg overflow-hidden flex ${
                  presentation ? 'h-5' : 'h-4'
                }`}
                style={{ backgroundColor: 'var(--chart-track, #E2E8F0)' }}
              >
                {/* Subtle quarter reference ticks */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 grid grid-cols-4 pointer-events-none"
                >
                  <div className="border-r border-white/50" />
                  <div className="border-r border-white/50" />
                  <div className="border-r border-white/50" />
                  <div />
                </div>

                <div
                  className="relative z-10 h-full rounded-lg overflow-hidden flex transition-all duration-300"
                  style={{ width: `${widthPct}%` }}
                >
                  {useSplitColors ? (
                    <>
                      {row.primaryValue > 0 && (
                        <div
                          className="h-full"
                          style={{
                            width: `${primaryShare}%`,
                            backgroundColor: primaryColor,
                          }}
                        />
                      )}
                      {row.secondaryValue && row.secondaryValue > 0 ? (
                        <div
                          className="h-full"
                          style={{
                            width: `${secondaryShare}%`,
                            backgroundColor: secondaryColor,
                          }}
                        />
                      ) : null}
                    </>
                  ) : (
                    <div
                      className="h-full w-full"
                      style={{
                        background: `linear-gradient(90deg, ${barColor} 0%, ${barColor} 100%)`,
                      }}
                    />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface TrendPoint {
  label: string;
  seriesA: number;
  seriesB: number;
}

interface PunchyTrendLineChartProps {
  data: TrendPoint[];
  seriesALabel: string;
  seriesBLabel: string;
  seriesAShortLabel?: string;
  seriesBShortLabel?: string;
  seriesAColor?: string;
  seriesBColor?: string;
  showSeriesB?: boolean;
  height?: number;
  presentation?: boolean;
  allowModeSwitch?: boolean;
}

/**
 * Executive Smooth Monotone Spline / Grouped Column Trend Chart.
 * Features Line/Bar & Period/Cumulative toggles, accurate series callouts,
 * floating SVG hover/tap tooltip, mean reference line, and crisp print/slide rendering.
 */
export const PunchyTrendLineChart: React.FC<PunchyTrendLineChartProps> = ({
  data,
  seriesALabel,
  seriesBLabel,
  seriesAShortLabel,
  seriesBShortLabel,
  seriesAColor = 'var(--chart-c1, #0F766E)',
  seriesBColor = 'var(--chart-c3, #D97706)',
  showSeriesB = true,
  height = 240,
  presentation = false,
  allowModeSwitch = true,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [visualStyle, setVisualStyle] = useState<'line' | 'bars'>('line');
  const [cumulativeMode, setCumulativeMode] = useState<boolean>(false);
  const gradAId = useId();
  const gradBId = useId();

  if (data.length === 0) return null;

  const shortA = seriesAShortLabel || seriesALabel.split(' ')[0] || 'Series A';
  const shortB = seriesBShortLabel || seriesBLabel.split(' ')[0] || 'Series B';

  const plottedData: TrendPoint[] = cumulativeMode
    ? data.reduce<TrendPoint[]>((acc, pt) => {
        const prev = acc[acc.length - 1];
        acc.push({
          label: pt.label,
          seriesA: (prev ? prev.seriesA : 0) + pt.seriesA,
          seriesB: (prev ? prev.seriesB : 0) + pt.seriesB,
        });
        return acc;
      }, [])
    : data;

  const maxVal = Math.max(
    1,
    ...plottedData.map((d) => (showSeriesB ? Math.max(d.seriesA, d.seriesB) : d.seriesA))
  );
  const avgA =
    plottedData.length > 0
      ? plottedData.reduce((sum, d) => sum + d.seriesA, 0) / plottedData.length
      : 0;
  const { niceMax, ticks } = computeNiceScale(maxVal, 4);

  const vbWidth = presentation ? 620 : 540;
  const vbHeight = presentation ? Math.max(280, height) : height;
  const padTop = 32;
  const padBottom = 40;
  const padLeft = 42;
  const padRight = 24;
  const plotW = vbWidth - padLeft - padRight;
  const plotH = vbHeight - padTop - padBottom;
  const baselineY = padTop + plotH;

  const slotW = plotW / Math.max(1, plottedData.length);
  const getX = (i: number) =>
    visualStyle === 'bars'
      ? padLeft + i * slotW + slotW / 2
      : plottedData.length === 1
      ? padLeft + plotW / 2
      : padLeft + (i / (plottedData.length - 1)) * plotW;
  const getY = (val: number) => padTop + plotH - (val / niceMax) * plotH;

  const ptsA = plottedData.map((d, i) => ({ x: getX(i), y: getY(d.seriesA) }));
  const ptsB = plottedData.map((d, i) => ({ x: getX(i), y: getY(d.seriesB) }));

  const pathA = buildSmoothMonotonePath(ptsA);
  const pathB = buildSmoothMonotonePath(ptsB);

  const areaA = `${pathA} L ${getX(plottedData.length - 1).toFixed(1)} ${baselineY.toFixed(1)} L ${getX(0).toFixed(1)} ${baselineY.toFixed(1)} Z`;
  const areaB = `${pathB} L ${getX(plottedData.length - 1).toFixed(1)} ${baselineY.toFixed(1)} L ${getX(0).toFixed(1)} ${baselineY.toFixed(1)} Z`;

  const avgY = getY(avgA);
  const xLabelStep = plottedData.length > 9 ? 2 : 1;
  const hoveredPoint = hoveredIdx !== null ? plottedData[hoveredIdx] : null;
  const groupBarW = Math.min(20, Math.max(7, slotW * (showSeriesB ? 0.34 : 0.48)));

  return (
    <div className="space-y-3">
      {/* Executive Legend + Mode Toggles + Accurate Callout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3.5 font-bold text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3.5 h-1.5 rounded-full inline-block"
              style={{ backgroundColor: seriesAColor }}
            />
            <span>{seriesALabel}</span>
          </span>
          {showSeriesB && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3.5 h-1.5 rounded-full inline-block"
                style={{ backgroundColor: seriesBColor }}
              />
              <span>{seriesBLabel}</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {allowModeSwitch && !presentation && (
            <>
              <div className="no-print inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setVisualStyle('line')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                    visualStyle === 'line'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Line
                </button>
                <button
                  type="button"
                  onClick={() => setVisualStyle('bars')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                    visualStyle === 'bars'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Bars
                </button>
              </div>

              <div className="no-print inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setCumulativeMode(false)}
                  className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                    !cumulativeMode
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Period
                </button>
                <button
                  type="button"
                  onClick={() => setCumulativeMode(true)}
                  className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                    cumulativeMode
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Cumulative
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Live Period Callout Strip (accurate series labels!) */}
      <div className="flex items-center justify-between min-h-[22px] text-[11px]">
        {hoveredPoint ? (
          <div className="inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono-tabular text-[11px] font-bold shadow-xs">
            <span className="text-slate-300">{hoveredPoint.label}</span>
            <span>·</span>
            <span className="text-teal-300">
              {hoveredPoint.seriesA.toLocaleString()} {shortA}
            </span>
            {showSeriesB && (
              <>
                <span>·</span>
                <span className="text-amber-300">
                  {hoveredPoint.seriesB.toLocaleString()} {shortB}
                </span>
              </>
            )}
          </div>
        ) : (
          <span className="text-slate-400 font-medium">
            Hover or tap any point for period details
            {cumulativeMode ? ' (cumulative running total)' : ''}
          </span>
        )}
        <span className="font-mono-tabular text-[10.5px] font-semibold text-slate-400 shrink-0">
          Peak: {maxVal.toLocaleString()}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
        className="w-full h-auto select-none"
        role="img"
        aria-label="Executive trend graph"
      >
        <defs>
          <linearGradient id={gradAId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={seriesAColor} stopOpacity="0.26" />
            <stop offset="85%" stopColor={seriesAColor} stopOpacity="0.03" />
            <stop offset="100%" stopColor={seriesAColor} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={gradBId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={seriesBColor} stopOpacity="0.18" />
            <stop offset="100%" stopColor={seriesBColor} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Horizontal Reference Gridlines */}
        {ticks.map((tickVal, idx) => {
          const frac = idx / Math.max(1, ticks.length - 1);
          const y = padTop + plotH * (1 - frac);
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={vbWidth - padRight}
                y1={y}
                y2={y}
                stroke={
                  idx === 0
                    ? 'var(--theme-border-strong, #94A3B8)'
                    : 'var(--theme-border, #E2E8F0)'
                }
                strokeWidth={idx === 0 ? 1.4 : 1}
                strokeDasharray={idx === 0 ? undefined : '4 4'}
              />
              <text
                x={padLeft - 10}
                y={y + 3.5}
                textAnchor="end"
                fontSize={presentation ? 11.5 : 10}
                fontWeight="600"
                fill="var(--theme-text-muted, #64748B)"
                className="font-mono-tabular"
              >
                {tickVal}
              </text>
            </g>
          );
        })}

        {/* Subtle Mean Benchmark Line (Period mode with 3+ points) */}
        {!cumulativeMode && plottedData.length >= 3 && avgA > 0 && (
          <g className="pointer-events-none">
            <line
              x1={padLeft}
              x2={vbWidth - padRight}
              y1={avgY}
              y2={avgY}
              stroke={seriesAColor}
              strokeOpacity={0.35}
              strokeWidth={1.1}
              strokeDasharray="4 4"
            />
          </g>
        )}

        {/* LINE / AREA MODE */}
        {visualStyle === 'line' && (
          <>
            {plottedData.length > 1 && <path d={areaA} fill={`url(#${gradAId})`} />}
            {showSeriesB && plottedData.length > 1 && <path d={areaB} fill={`url(#${gradBId})`} />}

            {plottedData.length > 1 && (
              <path
                d={pathA}
                fill="none"
                stroke={seriesAColor}
                strokeWidth={presentation ? 3.5 : 3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {showSeriesB && plottedData.length > 1 && (
              <path
                d={pathB}
                fill="none"
                stroke={seriesBColor}
                strokeWidth={presentation ? 3 : 2.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </>
        )}

        {/* Interactive Points / Grouped Bars & Direct Labels */}
        {plottedData.map((pt, i) => {
          const x = ptsA[i].x;
          const yA = ptsA[i].y;
          const yB = ptsB[i].y;
          const isHovered = hoveredIdx === i;
          const isDimmed = hoveredIdx !== null && !isHovered;
          const labelOverlap = Math.abs(yA - yB) < 16;
          const showXTick =
            i === 0 || i === plottedData.length - 1 || i % xLabelStep === 0 || isHovered;

          const barAH = pt.seriesA > 0 ? Math.max(4, baselineY - yA) : 0;
          const barBH = pt.seriesB > 0 ? Math.max(4, baselineY - yB) : 0;

          return (
            <g
              key={pt.label}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => setHoveredIdx((cur) => (cur === i ? null : i))}
              className="cursor-pointer"
            >
              <rect
                x={x - Math.max(16, slotW / 2)}
                y={padTop}
                width={Math.max(32, slotW)}
                height={plotH}
                fill="transparent"
              />

              {/* Hover Column Highlight */}
              {isHovered && (
                <line
                  x1={x}
                  x2={x}
                  y1={padTop}
                  y2={baselineY}
                  stroke="#64748B"
                  strokeWidth={1.25}
                  strokeDasharray="3 3"
                />
              )}

              {visualStyle === 'bars' ? (
                <>
                  {barAH > 0 && (
                    <path
                      d={buildTopRoundedBarPath(
                        showSeriesB ? x - groupBarW - 1.5 : x - groupBarW / 2,
                        baselineY - barAH,
                        groupBarW,
                        barAH,
                        5
                      )}
                      fill={seriesAColor}
                      opacity={isDimmed ? 0.42 : 0.95}
                    />
                  )}
                  {showSeriesB && barBH > 0 && (
                    <path
                      d={buildTopRoundedBarPath(
                        x + 1.5,
                        baselineY - barBH,
                        groupBarW,
                        barBH,
                        5
                      )}
                      fill={seriesBColor}
                      opacity={isDimmed ? 0.42 : 0.92}
                    />
                  )}
                  {pt.seriesA > 0 && (
                    <text
                      x={showSeriesB ? x - groupBarW / 2 - 1.5 : x}
                      y={Math.max(14, baselineY - barAH - 6)}
                      textAnchor="middle"
                      fontSize={presentation ? 11 : 9.5}
                      fontWeight="800"
                      fill={seriesAColor}
                      opacity={isDimmed ? 0.45 : 1}
                      className="font-mono-tabular"
                    >
                      {pt.seriesA}
                    </text>
                  )}
                  {showSeriesB && pt.seriesB > 0 && (
                    <text
                      x={x + groupBarW / 2 + 1.5}
                      y={Math.max(14, baselineY - barBH - 6)}
                      textAnchor="middle"
                      fontSize={presentation ? 11 : 9.5}
                      fontWeight="800"
                      fill={seriesBColor}
                      opacity={isDimmed ? 0.45 : 1}
                      className="font-mono-tabular"
                    >
                      {pt.seriesB}
                    </text>
                  )}
                </>
              ) : (
                <>
                  {/* Series A Point + Glow Ring */}
                  {isHovered && (
                    <circle cx={x} cy={yA} r={10} fill={seriesAColor} opacity={0.18} />
                  )}
                  <circle
                    cx={x}
                    cy={yA}
                    r={isHovered ? 6 : 4.5}
                    fill="#FFFFFF"
                    stroke={seriesAColor}
                    strokeWidth={2.75}
                  />
                  {pt.seriesA > 0 && (
                    <text
                      x={x}
                      y={Math.max(14, yA - 10)}
                      textAnchor="middle"
                      fontSize={presentation ? 12 : 10.5}
                      fontWeight="800"
                      fill={seriesAColor}
                      className="font-mono-tabular"
                    >
                      {pt.seriesA}
                    </text>
                  )}

                  {/* Series B Point */}
                  {showSeriesB && (
                    <>
                      {isHovered && (
                        <circle cx={x} cy={yB} r={9} fill={seriesBColor} opacity={0.18} />
                      )}
                      <circle
                        cx={x}
                        cy={yB}
                        r={isHovered ? 5.5 : 4}
                        fill="#FFFFFF"
                        stroke={seriesBColor}
                        strokeWidth={2.5}
                      />
                      {pt.seriesB > 0 && !labelOverlap && (
                        <text
                          x={x}
                          y={Math.min(baselineY - 6, yB + 16)}
                          textAnchor="middle"
                          fontSize={presentation ? 11.5 : 10}
                          fontWeight="800"
                          fill={seriesBColor}
                          className="font-mono-tabular"
                        >
                          {pt.seriesB}
                        </text>
                      )}
                    </>
                  )}
                </>
              )}

              {/* X-Axis Period Label */}
              {showXTick && (
                <text
                  x={x}
                  y={baselineY + 21}
                  textAnchor="middle"
                  fontSize={presentation ? 11.5 : 10}
                  fontWeight={isHovered ? '800' : '600'}
                  fill={isHovered ? '#0F172A' : 'var(--theme-text-secondary, #475569)'}
                >
                  {pt.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
