import React, { useId, useState } from 'react';

/**
 * High-contrast, punchy, print-safe categorical palette inspired by i-UPOD's official crest.
 * Distinct both on bright presentation projectors and on color/grayscale paper prints.
 */
export const PUNCHY_PALETTE = [
  'var(--chart-c1, #0D9488)', // Vivid Teal / Luminous Aqua
  'var(--chart-c2, #2563EB)', // Royal Cobalt / Electric Sky
  'var(--chart-c3, #F97316)', // Vibrant Tangerine
  'var(--chart-c4, #E11D48)', // Punchy Crimson / Luminous Coral
  'var(--chart-c5, #7C3AED)', // Electric Violet / Neon Orchid
  'var(--chart-c6, #F59E0B)', // Marigold Amber / Bright Gold
  'var(--chart-c7, #10B981)', // Crisp Emerald / Mint
  'var(--chart-c8, #0891B2)', // Deep Cyan / Bright Cyan
  'var(--chart-c9, #DB2777)', // Berry Magenta / Vibrant Pink
  'var(--chart-c10, #4F46E5)', // Indigo / Periwinkle
];

export const RATING_SCALE_COLORS: Record<string, string> = {
  '1': 'var(--chart-c4, #E11D48)',
  '2': 'var(--chart-c3, #F97316)',
  '3': 'var(--chart-c6, #F59E0B)',
  '4': 'var(--chart-c8, #0EA5E9)',
  '5': 'var(--chart-c7, #10B981)',
};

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
}

/**
 * Vector SVG Donut / Pie chart with interactive hover + print-safe direct legend with exact counts & shares.
 * Automatically ignores zero-value entries so only chosen/active categories appear.
 */
export const PunchyDonutChart: React.FC<PunchyDonutChartProps> = ({
  data,
  centerLabel = 'Total',
  centerValue,
  emptyText = 'No recorded responses yet.',
  size = 180,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeData = data.filter((d) => d.value > 0);
  const total = activeData.reduce((sum, d) => sum + d.value, 0);

  if (total === 0) {
    return (
      <div className="py-8 px-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
        {emptyText}
      </div>
    );
  }

  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.37;
  const strokeWidth = size * 0.165;
  const circumference = 2 * Math.PI * radius;

  let cumulativeFraction = 0;
  const segments = activeData.map((item, idx) => {
    const fraction = item.value / total;
    const dashLength = Math.max(0, fraction * circumference);
    const dashGap = Math.max(0, circumference - dashLength);
    const offset = -cumulativeFraction * circumference;
    cumulativeFraction += fraction;

    return {
      ...item,
      color: item.color || PUNCHY_PALETTE[idx % PUNCHY_PALETTE.length],
      pct: Math.round(fraction * 100),
      dashLength,
      dashGap,
      offset,
    };
  });

  const hoveredItem = hoveredIdx !== null ? segments[hoveredIdx] : null;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          viewBox={`0 0 ${size} ${size}`}
          width={size}
          height={size}
          className="overflow-visible"
          role="img"
          aria-label="Distribution chart"
        >
          {/* Base track */}
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="var(--chart-track, #E2E8F0)"
            strokeWidth={strokeWidth}
          />

          <g transform={`rotate(-90 ${cx} ${cy})`}>
            {segments.map((seg, idx) => {
              const isHovered = hoveredIdx === idx;
              const isDimmed = hoveredIdx !== null && !isHovered;
              // Add crisp 1.5px white visual separation when multiple slices exist
              const visibleDash =
                segments.length > 1 ? Math.max(1.5, seg.dashLength - 2) : seg.dashLength;
              return (
                <circle
                  key={seg.label}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={`${visibleDash} ${circumference - visibleDash}`}
                  strokeDashoffset={seg.offset}
                  strokeLinecap="butt"
                  opacity={isDimmed ? 0.42 : 1}
                  className="transition-all duration-150 cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              );
            })}
          </g>
        </svg>

        {/* Center readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
          <span className="font-mono-tabular text-xl font-extrabold text-slate-900 leading-none">
            {hoveredItem ? `${hoveredItem.pct}%` : centerValue ?? total}
          </span>
          <span className="text-[10px] font-semibold text-slate-500 mt-1 max-w-[92px] truncate">
            {hoveredItem ? hoveredItem.label : centerLabel}
          </span>
        </div>
      </div>

      {/* Crisp Print-Ready Legend */}
      <div className="flex-1 w-full space-y-2 min-w-0">
        {segments.map((seg, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-lg transition-colors cursor-default ${
                isHovered ? 'bg-slate-100' : 'bg-transparent'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3 h-3 rounded-[3px] shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 truncate">
                    <span>{seg.label}</span>
                    {seg.labelSuffix && (
                      <span
                        className={`ml-1.5 text-[10px] font-medium ${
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
                    <p className="text-[10px] text-slate-500 truncate font-mono-tabular">
                      {seg.sublabel}
                    </p>
                  )}
                </div>
              </div>
              <div className="text-right font-mono-tabular shrink-0">
                <span className="text-xs font-bold text-slate-900">{seg.value}</span>
                <span className="text-[11px] font-semibold text-slate-500 ml-1">
                  ({seg.pct}%)
                </span>
              </div>
            </div>
          );
        })}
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
}

/**
 * Vector SVG Vertical Column Bar Chart with punchy bar colors, direct top labels,
 * subtle horizontal gridlines, and print-ready vector output.
 */
export const PunchyVerticalBarChart: React.FC<PunchyVerticalBarChartProps> = ({
  data,
  height = 220,
  emptyText = 'No data available yet.',
  valueSuffix = '',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="py-8 px-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const niceMax = maxVal <= 5 ? Math.max(4, maxVal) : Math.ceil(maxVal * 1.15);

  const vbWidth = Math.max(420, data.length * 82);
  const vbHeight = height;
  const padTop = 26;
  const padBottom = 42;
  const padLeft = 36;
  const padRight = 16;
  const plotW = vbWidth - padLeft - padRight;
  const plotH = vbHeight - padTop - padBottom;

  const slotW = plotW / data.length;
  const barW = Math.min(46, Math.max(20, slotW * 0.56));

  const gridSteps = 4;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
        className="w-full h-auto min-w-[320px] select-none"
        role="img"
        aria-label="Bar chart"
      >
        {/* Subtle horizontal reference grid */}
        {Array.from({ length: gridSteps + 1 }).map((_, idx) => {
          const frac = idx / gridSteps;
          const y = padTop + plotH * (1 - frac);
          const tickVal = Math.round(niceMax * frac);
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={vbWidth - padRight}
                y1={y}
                y2={y}
                stroke={idx === 0 ? 'var(--theme-border-strong, #CBD5E1)' : 'var(--theme-border, #E2E8F0)'}
                strokeWidth={idx === 0 ? 1.2 : 1}
                strokeDasharray={idx === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="var(--theme-text-muted, #64748B)"
                className="font-mono-tabular"
              >
                {tickVal}
              </text>
            </g>
          );
        })}

        {/* Bars */}
        {data.map((item, idx) => {
          const color = item.color || PUNCHY_PALETTE[idx % PUNCHY_PALETTE.length];
          const barH = item.value > 0 ? Math.max(4, (item.value / niceMax) * plotH) : 0;
          const x = padLeft + idx * slotW + (slotW - barW) / 2;
          const y = padTop + plotH - barH;
          const isHovered = hoveredIdx === idx;
          const isDimmed = hoveredIdx !== null && !isHovered;

          return (
            <g
              key={item.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              {/* Subtle hover pillar */}
              {isHovered && (
                <rect
                  x={padLeft + idx * slotW + 4}
                  y={padTop}
                  width={slotW - 8}
                  height={plotH}
                  rx={6}
                  fill="var(--theme-surface-alt, #F1F5F9)"
                />
              )}

              {/* Solid punchy bar */}
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={6}
                fill={color}
                opacity={isDimmed ? 0.5 : 1}
                className="transition-opacity duration-150"
              />

              {/* Direct numeric value above bar (crucial for print & slides) */}
              <text
                x={x + barW / 2}
                y={Math.max(14, y - 7)}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="700"
                fill="var(--theme-text-primary, #0F172A)"
                className="font-mono-tabular"
              >
                {item.value}
                {valueSuffix}
              </text>

              {/* Category label */}
              <text
                x={x + barW / 2}
                y={padTop + plotH + 17}
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="600"
                fill="var(--theme-text-secondary, #334155)"
              >
                {item.shortLabel || item.label}
              </text>

              {item.sublabel && (
                <text
                  x={x + barW / 2}
                  y={padTop + plotH + 31}
                  textAnchor="middle"
                  fontSize="9.5"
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
}

/**
 * High-contrast Horizontal Bar Chart ideal for long category names (Countries, Municipalities, Choices).
 * Supports either single punchy categorical bars or Groom/Bride dual-segment bars.
 */
export const PunchyHorizontalBarChart: React.FC<PunchyHorizontalBarChartProps> = ({
  data,
  primaryLabel = 'Groom',
  secondaryLabel = 'Bride',
  primaryColor = 'var(--chart-groom, #2563EB)',
  secondaryColor = 'var(--chart-bride, #EC4899)',
  useSplitColors = false,
  emptyText = 'No chosen answers recorded yet.',
}) => {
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
        <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-[3px] inline-block"
              style={{ backgroundColor: primaryColor }}
            />
            <span>{primaryLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-[3px] inline-block"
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

          return (
            <div key={row.label} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800 truncate">
                  <span>{row.label}</span>
                  {row.labelSuffix && (
                    <span
                      className={`ml-1.5 text-[11px] font-medium ${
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
                <span className="font-mono-tabular text-[11px] text-slate-600 shrink-0">
                  <strong className="text-slate-900">{row.totalValue}</strong> ({row.pct}%)
                  {row.metaText ? ` · ${row.metaText}` : ''}
                </span>
              </div>

              <div
                className="h-3 rounded-md overflow-hidden flex"
                style={{ backgroundColor: 'var(--chart-track, #E2E8F0)' }}
              >
                <div
                  className="h-full rounded-md overflow-hidden flex transition-all duration-300"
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
                      style={{ backgroundColor: barColor }}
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
  seriesAColor?: string;
  seriesBColor?: string;
  showSeriesB?: boolean;
  height?: number;
}

/**
 * Dual-series vector SVG Line + Soft Area Chart for monthly/daily PMOC trends.
 * Crisp markers and direct point labels guarantee legibility on slides and printed PDFs.
 */
export const PunchyTrendLineChart: React.FC<PunchyTrendLineChartProps> = ({
  data,
  seriesALabel,
  seriesBLabel,
  seriesAColor = 'var(--chart-c1, #0D9488)',
  seriesBColor = 'var(--chart-c3, #F97316)',
  showSeriesB = true,
  height = 220,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const gradientId = useId();

  if (data.length === 0) return null;

  const maxVal = Math.max(
    1,
    ...data.map((d) => (showSeriesB ? Math.max(d.seriesA, d.seriesB) : d.seriesA))
  );
  const niceMax = maxVal <= 4 ? 4 : Math.ceil(maxVal * 1.2);

  const vbWidth = 520;
  const vbHeight = height;
  const padTop = 26;
  const padBottom = 34;
  const padLeft = 36;
  const padRight = 24;
  const plotW = vbWidth - padLeft - padRight;
  const plotH = vbHeight - padTop - padBottom;

  const getX = (i: number) =>
    data.length === 1 ? padLeft + plotW / 2 : padLeft + (i / (data.length - 1)) * plotW;
  const getY = (val: number) => padTop + plotH - (val / niceMax) * plotH;

  const buildPath = (vals: number[]) =>
    vals
      .map((v, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(v).toFixed(1)}`)
      .join(' ');

  const pathA = buildPath(data.map((d) => d.seriesA));
  const pathB = buildPath(data.map((d) => d.seriesB));

  const areaA = `${pathA} L ${getX(data.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${getX(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const gridSteps = 4;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4 font-semibold text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-1 rounded-full inline-block"
              style={{ backgroundColor: seriesAColor }}
            />
            <span>{seriesALabel}</span>
          </span>
          {showSeriesB && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-1 rounded-full inline-block"
                style={{ backgroundColor: seriesBColor }}
              />
              <span>{seriesBLabel}</span>
            </span>
          )}
        </div>

        {hoveredIdx !== null && data[hoveredIdx] && (
          <span className="font-mono-tabular text-[11px] font-semibold text-slate-600">
            {data[hoveredIdx].label}: {data[hoveredIdx].seriesA} reg
            {showSeriesB ? ` · ${data[hoveredIdx].seriesB} cert` : ''}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
        className="w-full h-auto select-none"
        role="img"
        aria-label="Trend line chart"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={seriesAColor} stopOpacity="0.22" />
            <stop offset="100%" stopColor={seriesAColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Gridlines */}
        {Array.from({ length: gridSteps + 1 }).map((_, idx) => {
          const frac = idx / gridSteps;
          const y = padTop + plotH * (1 - frac);
          const tickVal = Math.round(niceMax * frac);
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={vbWidth - padRight}
                y1={y}
                y2={y}
                stroke={idx === 0 ? 'var(--theme-border-strong, #CBD5E1)' : 'var(--theme-border, #E2E8F0)'}
                strokeWidth={idx === 0 ? 1.2 : 1}
                strokeDasharray={idx === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="var(--theme-text-muted, #64748B)"
                className="font-mono-tabular"
              >
                {tickVal}
              </text>
            </g>
          );
        })}

        {/* Soft area under primary trend */}
        {data.length > 1 && <path d={areaA} fill={`url(#${gradientId})`} />}

        {/* Lines */}
        {data.length > 1 && (
          <path
            d={pathA}
            fill="none"
            stroke={seriesAColor}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {showSeriesB && data.length > 1 && (
          <path
            d={pathB}
            fill="none"
            stroke={seriesBColor}
            strokeWidth={2.75}
            strokeDasharray="6 4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Points + X labels */}
        {data.map((pt, i) => {
          const x = getX(i);
          const yA = getY(pt.seriesA);
          const yB = getY(pt.seriesB);
          const isHovered = hoveredIdx === i;
          const labelOverlap = Math.abs(yA - yB) < 15;

          return (
            <g
              key={pt.label}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              {/* Invisible wide hit column */}
              <rect
                x={x - 24}
                y={padTop}
                width={48}
                height={plotH}
                fill="transparent"
              />
              {isHovered && (
                <line
                  x1={x}
                  x2={x}
                  y1={padTop}
                  y2={padTop + plotH}
                  stroke="#94A3B8"
                  strokeWidth={1}
                  strokeDasharray="2 2"
                />
              )}

              {/* Series A marker */}
              <circle
                cx={x}
                cy={yA}
                r={isHovered ? 6 : 4.5}
                fill="var(--chart-point-fill, #FFFFFF)"
                stroke={seriesAColor}
                strokeWidth={2.5}
              />
              {pt.seriesA > 0 && (
                <text
                  x={x}
                  y={Math.max(12, yA - 9)}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="700"
                  fill={seriesAColor}
                  className="font-mono-tabular"
                >
                  {pt.seriesA}
                </text>
              )}

              {/* Series B marker */}
              {showSeriesB && (
                <>
                  <circle
                    cx={x}
                    cy={yB}
                    r={isHovered ? 5.5 : 4}
                    fill="var(--chart-point-fill, #FFFFFF)"
                    stroke={seriesBColor}
                    strokeWidth={2.5}
                  />
                  {pt.seriesB > 0 && !labelOverlap && (
                    <text
                      x={x}
                      y={yB + 15}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill={seriesBColor}
                      className="font-mono-tabular"
                    >
                      {pt.seriesB}
                    </text>
                  )}
                </>
              )}

              {/* X-axis month label */}
              <text
                x={x}
                y={padTop + plotH + 20}
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="600"
                fill="var(--theme-text-secondary, #475569)"
              >
                {pt.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
