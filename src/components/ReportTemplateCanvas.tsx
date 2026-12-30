import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ConsolidatedReportTemplate,
  Municipality,
  ReportCanvasBlock,
  ReportCanvasBlockKind,
  ReportTemplatePage,
} from '../types';
import type { OfficialPMOCReportData } from '../utils/officialReportExport';
import {
  buildReportTokenContext,
  clampReportBlockGeometry,
  computeMunicipalityBreakdownTable,
  computePart1QuestionTable,
  evaluateNumericFormula,
  formatFormulaNumber,
  resolveReportTextOrFormula,
  type ReportTokenContext,
} from '../utils/reportTemplateEngine';
import {
  getLogicalCanvasPx,
  getPaperDimensionsMm,
} from '../utils/certificateLayout';
import { isSafeImageUrl } from '../utils/pmocUtils';
import { IupodOfficialLogo } from './IupodOfficialLogo';
import { MunicipalityLogoBadge } from './DistrictScheduleCalendar';
import {
  Grid3X3,
  Magnet,
  Maximize2,
  Move,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const HANDLE_STYLES: Record<ResizeHandle, { className: string; cursor: string }> = {
  nw: { className: '-top-1.5 -left-1.5', cursor: 'nwse-resize' },
  n: { className: '-top-1.5 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
  ne: { className: '-top-1.5 -right-1.5', cursor: 'nesw-resize' },
  e: { className: 'top-1/2 -right-1.5 -translate-y-1/2', cursor: 'ew-resize' },
  se: { className: '-bottom-1.5 -right-1.5', cursor: 'nwse-resize' },
  s: { className: '-bottom-1.5 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
  sw: { className: '-bottom-1.5 -left-1.5', cursor: 'nesw-resize' },
  w: { className: 'top-1/2 -left-1.5 -translate-y-1/2', cursor: 'ew-resize' },
};

const FONT_FAMILY_CSS: Record<string, string> = {
  serif: "'Playfair Display', Georgia, serif",
  sans: "'DM Sans', system-ui, -apple-system, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
};

const FONT_WEIGHT_CSS: Record<string, number> = {
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
};

export interface ReportTemplateCanvasProps {
  template: ConsolidatedReportTemplate;
  report: OfficialPMOCReportData;
  singleMunicipality?: Municipality | null;
  preparedBy?: string;
  notedBy?: string;
  activePageIndex?: number;
  renderAllPages?: boolean;
  readOnly?: boolean;
  selectedBlockId?: string | null;
  onSelectBlock?: (blockId: string | null) => void;
  onUpdateBlock?: (
    blockId: string,
    patch: Partial<ReportCanvasBlock>,
    commitHistory?: boolean
  ) => void;
  /** Called when a new block kind is dragged from the palette and dropped directly onto the paper grid */
  onDropNewBlock?: (kind: ReportCanvasBlockKind, xPct: number, yPct: number) => void;
}

const BuiltinReportTableRenderer: React.FC<{
  block: ReportCanvasBlock;
  report: OfficialPMOCReportData;
}> = ({ block, report }) => {
  const srcId = block.tableSourceId || 'crosstab:civil_status';
  const fontSizePx = Math.max(8, Math.round((block.tableFontSizePt || 8) * 1.32));
  const headerBg = block.tableHeaderBg || '#0f172a';
  const headerColor = block.tableHeaderColor || '#ffffff';
  const cellPad = block.tableCompact !== false ? '2px 5px' : '4px 7px';

  if (srcId.startsWith('crosstab:')) {
    const cId = srcId.slice('crosstab:'.length);
    const tbl = report.part1Crosstabs.find((t) => t.id === cId);
    if (!tbl) {
      return (
        <div className="p-2 text-[10px] text-slate-500 border border-dashed border-slate-300 rounded">
          Table not found: {cId}
        </div>
      );
    }
    return (
      <div className="w-full h-full flex flex-col border border-slate-300 rounded overflow-hidden bg-white">
        <div
          className="font-bold px-2 py-1 leading-tight truncate shrink-0"
          style={{ backgroundColor: headerBg, color: headerColor, fontSize: `${fontSizePx + 0.5}px` }}
        >
          {tbl.title}
        </div>
        <div className="flex-1 overflow-hidden">
          <table className="w-full border-collapse text-left" style={{ fontSize: `${fontSizePx}px` }}>
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-800">
                <th style={{ padding: cellPad }}>Category</th>
                <th style={{ padding: cellPad }} className="text-right">Male</th>
                <th style={{ padding: cellPad }} className="text-right">Female</th>
                <th style={{ padding: cellPad }} className="text-right">Total</th>
                <th style={{ padding: cellPad }} className="text-right">%</th>
              </tr>
            </thead>
            <tbody>
              {tbl.rows.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: cellPad }} className="text-center text-slate-400">
                    No responses in period
                  </td>
                </tr>
              ) : (
                tbl.rows.map((r) => (
                  <tr key={r.label} className="border-b border-slate-200">
                    <td style={{ padding: cellPad }} className="text-slate-900 font-medium truncate max-w-[160px]">
                      {r.label}
                    </td>
                    <td style={{ padding: cellPad }} className="text-right font-mono-tabular text-sky-900">
                      {r.male}
                    </td>
                    <td style={{ padding: cellPad }} className="text-right font-mono-tabular text-rose-900">
                      {r.female}
                    </td>
                    <td style={{ padding: cellPad }} className="text-right font-mono-tabular font-bold text-slate-900">
                      {r.total}
                    </td>
                    <td style={{ padding: cellPad }} className="text-right font-mono-tabular text-slate-600">
                      {r.percent.toFixed(1)}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {tbl.rows.length > 0 && (
              <tfoot>
                <tr className="bg-slate-100 border-t border-slate-300 font-bold text-slate-900">
                  <td style={{ padding: cellPad }}>TOTAL</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">
                    {tbl.totalMale}
                  </td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">
                    {tbl.totalFemale}
                  </td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">
                    {tbl.grandTotal}
                  </td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">
                    {tbl.grandTotal > 0 ? '100%' : '0%'}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    );
  }

  if (srcId.startsWith('counts:')) {
    const gId = srcId.slice('counts:'.length);
    const grp = report.part1Counts.find((g) => g.id === gId);
    if (!grp) return null;
    const hasGender = grp.items.some(
      (i) => i.maleCount !== undefined || i.femaleCount !== undefined
    );
    return (
      <div className="w-full h-full flex flex-col border border-slate-300 rounded overflow-hidden bg-white">
        <div
          className="font-bold px-2 py-1 leading-tight truncate shrink-0"
          style={{ backgroundColor: headerBg, color: headerColor, fontSize: `${fontSizePx + 0.5}px` }}
        >
          {grp.title}
        </div>
        <div className="flex-1 overflow-hidden">
          <table className="w-full border-collapse text-left" style={{ fontSize: `${fontSizePx}px` }}>
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-800">
                <th style={{ padding: cellPad }}>Indicator</th>
                {hasGender && (
                  <>
                    <th style={{ padding: cellPad }} className="text-right">M</th>
                    <th style={{ padding: cellPad }} className="text-right">F</th>
                  </>
                )}
                <th style={{ padding: cellPad }} className="text-right">Count</th>
                <th style={{ padding: cellPad }} className="text-right">%</th>
              </tr>
            </thead>
            <tbody>
              {grp.items.map((item) => (
                <tr
                  key={item.id}
                  className={`border-b border-slate-200 ${item.highlight ? 'bg-sky-50/50' : ''}`}
                >
                  <td
                    style={{
                      padding: cellPad,
                      paddingLeft: item.isSubItem ? '14px' : undefined,
                    }}
                    className={
                      item.isSubItem
                        ? 'text-slate-600'
                        : item.highlight
                        ? 'font-semibold text-slate-900'
                        : 'text-slate-800'
                    }
                  >
                    {item.isSubItem ? `• ${item.label}` : item.label}
                  </td>
                  {hasGender && (
                    <>
                      <td style={{ padding: cellPad }} className="text-right font-mono-tabular text-sky-900">
                        {item.maleCount ?? '—'}
                      </td>
                      <td style={{ padding: cellPad }} className="text-right font-mono-tabular text-rose-900">
                        {item.femaleCount ?? '—'}
                      </td>
                    </>
                  )}
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular font-bold text-slate-900">
                    {item.count}
                  </td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular text-slate-600">
                    {item.percentOfBase.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (srcId === 'builtin:statutory_age') {
    const tG = report.ageBrackets.reduce((a, b) => a + b.groomCount, 0);
    const tB = report.ageBrackets.reduce((a, b) => a + b.brideCount, 0);
    return (
      <div className="w-full h-full flex flex-col border border-slate-300 rounded overflow-hidden bg-white">
        <div
          className="font-bold px-2 py-1 leading-tight truncate shrink-0"
          style={{ backgroundColor: headerBg, color: headerColor, fontSize: `${fontSizePx + 0.5}px` }}
        >
          Statutory Age Bracket &amp; Legal PMC Track
        </div>
        <div className="flex-1 overflow-hidden">
          <table className="w-full border-collapse text-left" style={{ fontSize: `${fontSizePx}px` }}>
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-800">
                <th style={{ padding: cellPad }}>Age Group</th>
                <th style={{ padding: cellPad }}>Legal Basis</th>
                <th style={{ padding: cellPad }} className="text-right">Male</th>
                <th style={{ padding: cellPad }} className="text-right">Female</th>
                <th style={{ padding: cellPad }} className="text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {report.ageBrackets.map((b) => (
                <tr key={b.label} className="border-b border-slate-200">
                  <td style={{ padding: cellPad }} className="font-semibold text-slate-900">{b.label}</td>
                  <td style={{ padding: cellPad }} className="text-slate-600">{b.legalBasis}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{b.groomCount}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{b.brideCount}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular font-bold">{b.totalIndividuals}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 border-t border-slate-300 font-bold">
                <td colSpan={2} style={{ padding: cellPad }}>TOTAL</td>
                <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{tG}</td>
                <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{tB}</td>
                <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{tG + tB}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    );
  }

  if (srcId === 'builtin:municipality_summary') {
    const totals = report.municipalityRows.reduce(
      (acc, r) => ({
        qual: acc.qual + r.qualifiedCouples,
        reg: acc.reg + r.registeredCouples,
        sess: acc.sess + r.sessionsHeld,
        pmo: acc.pmo + r.pmoAttended,
        pmc: acc.pmc + r.pmcAttended,
        pmoRel: acc.pmoRel + r.pmoCertsReleased,
        pmcRel: acc.pmcRel + r.pmcCertsReleased,
      }),
      { qual: 0, reg: 0, sess: 0, pmo: 0, pmc: 0, pmoRel: 0, pmcRel: 0 }
    );
    return (
      <div className="w-full h-full flex flex-col border border-slate-300 rounded overflow-hidden bg-white">
        <div
          className="font-bold px-2 py-1 leading-tight truncate shrink-0"
          style={{ backgroundColor: headerBg, color: headerColor, fontSize: `${fontSizePx + 0.5}px` }}
        >
          Municipality Accomplishment Breakdown ({report.municipalityRows.length}{' '}
          {report.municipalityRows.length === 1 ? 'LGU' : 'LGUs'})
        </div>
        <div className="flex-1 overflow-hidden">
          <table className="w-full border-collapse text-left" style={{ fontSize: `${fontSizePx}px` }}>
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-800">
                <th style={{ padding: cellPad }}>Municipality</th>
                <th style={{ padding: cellPad }}>District</th>
                <th style={{ padding: cellPad }} className="text-right">Qual.</th>
                <th style={{ padding: cellPad }} className="text-right">Reg.</th>
                <th style={{ padding: cellPad }} className="text-right">Sess.</th>
                <th style={{ padding: cellPad }} className="text-right">PMO</th>
                <th style={{ padding: cellPad }} className="text-right">PMC</th>
                <th style={{ padding: cellPad }} className="text-right">PMO Rel.</th>
                <th style={{ padding: cellPad }} className="text-right">PMC Rel.</th>
              </tr>
            </thead>
            <tbody>
              {report.municipalityRows.slice(0, 18).map((r) => (
                <tr key={r.municipalityId} className="border-b border-slate-200">
                  <td style={{ padding: cellPad }} className="font-semibold text-slate-900">{r.municipalityName}</td>
                  <td style={{ padding: cellPad }} className="text-slate-600">{r.district}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular font-bold text-emerald-900">{r.qualifiedCouples}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{r.registeredCouples}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{r.sessionsHeld}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{r.pmoAttended}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{r.pmcAttended}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{r.pmoCertsReleased}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{r.pmcCertsReleased}</td>
                </tr>
              ))}
            </tbody>
            {report.municipalityRows.length > 1 && (
              <tfoot>
                <tr className="bg-slate-100 border-t border-slate-300 font-bold">
                  <td colSpan={2} style={{ padding: cellPad }}>
                    TOTAL ({report.municipalityRows.length} LGUs)
                  </td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{totals.qual}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{totals.reg}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{totals.sess}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{totals.pmo}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{totals.pmc}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{totals.pmoRel}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{totals.pmcRel}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    );
  }

  // builtin:conducting_counselors
  return (
    <div className="w-full h-full flex flex-col border border-slate-300 rounded overflow-hidden bg-white">
      <div
        className="font-bold px-2 py-1 leading-tight truncate shrink-0"
        style={{ backgroundColor: headerBg, color: headerColor, fontSize: `${fontSizePx + 0.5}px` }}
      >
        Conducting &amp; Accredited Partner Counselors ({report.counselorRows.length})
      </div>
      <div className="flex-1 overflow-hidden">
        <table className="w-full border-collapse text-left" style={{ fontSize: `${fontSizePx}px` }}>
          <thead>
            <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-800">
              <th style={{ padding: cellPad }}>Counselor Name</th>
              <th style={{ padding: cellPad }}>Home LGU</th>
              <th style={{ padding: cellPad }}>Agency / Accred. No.</th>
              <th style={{ padding: cellPad }} className="text-right">PMO</th>
              <th style={{ padding: cellPad }} className="text-right">PMC</th>
              <th style={{ padding: cellPad }} className="text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {report.counselorRows.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: cellPad }} className="text-center text-slate-400">
                  No active counselors in scope
                </td>
              </tr>
            ) : (
              report.counselorRows.slice(0, 14).map((c) => (
                <tr key={c.counselorId} className="border-b border-slate-200">
                  <td style={{ padding: cellPad }} className="font-semibold text-slate-900">{c.name}</td>
                  <td style={{ padding: cellPad }} className="text-slate-600">{c.homeMunicipalityName}</td>
                  <td style={{ padding: cellPad }} className="text-slate-600">
                    {c.department}
                    {c.accreditationNumber !== '—' ? ` · ${c.accreditationNumber}` : ''}
                  </td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{c.pmoSessions}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{c.pmcSessions}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular font-bold">{c.totalSessions}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const ReportBlockContent: React.FC<{
  block: ReportCanvasBlock;
  report: OfficialPMOCReportData;
  tokenCtx: ReportTokenContext;
  singleMunicipality?: Municipality | null;
}> = ({ block, report, tokenCtx, singleMunicipality }) => {
  if (block.kind === 'divider') {
    return (
      <div
        className="w-full h-full"
        style={{
          backgroundColor: block.bgColor || '#0f172a',
          borderRadius: `${block.borderRadiusPx || 0}px`,
        }}
      />
    );
  }

  if (block.kind === 'logo') {
    const src = block.logoSource || 'dynamic_scope';
    if (src === 'custom_url' && block.customLogoUrl && isSafeImageUrl(block.customLogoUrl)) {
      return (
        <div className="w-full h-full flex items-center justify-center">
          <img
            src={block.customLogoUrl}
            alt={block.label}
            className="max-w-full max-h-full object-contain"
          />
        </div>
      );
    }
    if (src === 'dynamic_scope' && singleMunicipality) {
      return (
        <div className="w-full h-full flex items-center justify-center">
          {singleMunicipality.logoUrl && isSafeImageUrl(singleMunicipality.logoUrl) ? (
            <img
              src={singleMunicipality.logoUrl}
              alt={singleMunicipality.name}
              className="max-w-full max-h-full object-contain rounded-full"
            />
          ) : (
            <MunicipalityLogoBadge municipality={singleMunicipality} size="md" />
          )}
        </div>
      );
    }
    return (
      <div className="w-full h-full flex items-center justify-center">
        <IupodOfficialLogo className="max-w-full max-h-full w-auto h-full object-contain" />
      </div>
    );
  }

  if (block.kind === 'formula_box') {
    const { value, error } = evaluateNumericFormula(block.formulaExpression || '0', tokenCtx, report);
    const formatted = error
      ? 'ERR'
      : formatFormulaNumber(
          value,
          block.formulaDecimals ?? 0,
          block.formulaPrefix || '',
          block.formulaSuffix || ''
        );
    const resolvedTitle = resolveReportTextOrFormula(block.formulaTitle || block.label, tokenCtx, 1, report);
    const resolvedSub = block.formulaSubtext
      ? resolveReportTextOrFormula(block.formulaSubtext, tokenCtx, 1, report)
      : '';
    return (
      <div
        className="w-full h-full flex flex-col justify-center overflow-hidden"
        style={{
          backgroundColor: block.bgColor || '#f8fafc',
          color: block.color || '#0f172a',
          border:
            (block.borderWidthPx ?? 1) > 0
              ? `${block.borderWidthPx ?? 1}px solid ${block.borderColor || '#cbd5e1'}`
              : 'none',
          borderRadius: `${block.borderRadiusPx ?? 8}px`,
          padding: `${block.paddingPx ?? 8}px`,
          textAlign: block.textAlign || 'left',
          fontFamily: FONT_FAMILY_CSS[block.fontFamily || 'sans'],
        }}
      >
        <p className="text-[10px] font-bold uppercase tracking-wider opacity-80 leading-tight truncate">
          {resolvedTitle}
        </p>
        <p
          className="font-bold font-mono-tabular leading-tight mt-0.5 truncate"
          style={{ fontSize: `${Math.round((block.fontSizePt || 16) * 1.33)}px` }}
        >
          {formatted}
        </p>
        {resolvedSub && (
          <p className="text-[9.5px] opacity-75 leading-tight mt-0.5 truncate">{resolvedSub}</p>
        )}
      </div>
    );
  }

  if (block.kind === 'crosstab_table' || block.kind === 'indicator_table') {
    return <BuiltinReportTableRenderer block={block} report={report} />;
  }

  if (block.kind === 'part1_question_table') {
    const fontSizePx = Math.max(8, Math.round((block.tableFontSizePt || 8) * 1.32));
    const headerBg = block.tableHeaderBg || '#0f172a';
    const headerColor = block.tableHeaderColor || '#ffffff';
    const cellPad = block.tableCompact !== false ? '2px 5px' : '4px 7px';
    const res = computePart1QuestionTable(
      report,
      block.part1QuestionId,
      block.part1QuestionLabel || block.label
    );
    return (
      <div className="w-full h-full flex flex-col border border-slate-300 rounded overflow-hidden bg-white">
        <div
          className="font-bold px-2 py-1 leading-tight truncate shrink-0"
          style={{ backgroundColor: headerBg, color: headerColor, fontSize: `${fontSizePx + 0.5}px` }}
        >
          {res.title}
        </div>
        <div className="flex-1 overflow-hidden">
          <table className="w-full border-collapse text-left" style={{ fontSize: `${fontSizePx}px` }}>
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-800">
                <th style={{ padding: cellPad }}>Part 1 Response</th>
                <th style={{ padding: cellPad }} className="text-right">Male</th>
                <th style={{ padding: cellPad }} className="text-right">Female</th>
                <th style={{ padding: cellPad }} className="text-right">Total</th>
                <th style={{ padding: cellPad }} className="text-right">%</th>
              </tr>
            </thead>
            <tbody>
              {res.rows.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: cellPad }} className="text-center text-slate-400">
                    No responses recorded in period
                  </td>
                </tr>
              ) : (
                res.rows.map((r) => (
                  <tr key={r.label} className="border-b border-slate-200">
                    <td style={{ padding: cellPad }} className="text-slate-900 font-medium truncate max-w-[165px]">
                      {r.label}
                    </td>
                    <td style={{ padding: cellPad }} className="text-right font-mono-tabular text-sky-900">
                      {r.male}
                    </td>
                    <td style={{ padding: cellPad }} className="text-right font-mono-tabular text-rose-900">
                      {r.female}
                    </td>
                    <td style={{ padding: cellPad }} className="text-right font-mono-tabular font-bold text-slate-900">
                      {r.total}
                    </td>
                    <td style={{ padding: cellPad }} className="text-right font-mono-tabular text-slate-600">
                      {r.percent.toFixed(1)}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {res.rows.length > 0 && (
              <tfoot>
                <tr className="bg-slate-100 border-t border-slate-300 font-bold text-slate-900">
                  <td style={{ padding: cellPad }}>TOTAL</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{res.totalMale}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{res.totalFemale}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{res.grandTotal}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">
                    {res.grandTotal > 0 ? '100%' : '0%'}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    );
  }

  if (block.kind === 'municipality_breakdown_table') {
    const fontSizePx = Math.max(8, Math.round((block.tableFontSizePt || 8) * 1.32));
    const headerBg = block.tableHeaderBg || '#1e3a8a';
    const headerColor = block.tableHeaderColor || '#ffffff';
    const cellPad = block.tableCompact !== false ? '2px 5px' : '4px 7px';
    const res = computeMunicipalityBreakdownTable(report, block);
    return (
      <div className="w-full h-full flex flex-col border border-slate-300 rounded overflow-hidden bg-white">
        <div
          className="font-bold px-2 py-1 leading-tight truncate shrink-0"
          style={{ backgroundColor: headerBg, color: headerColor, fontSize: `${fontSizePx + 0.5}px` }}
        >
          {res.title}
        </div>
        <div className="flex-1 overflow-hidden">
          <table className="w-full border-collapse text-left" style={{ fontSize: `${fontSizePx}px` }}>
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-800">
                <th style={{ padding: cellPad }}>Municipality</th>
                <th style={{ padding: cellPad }}>District</th>
                {res.showGenderCols && (
                  <>
                    <th style={{ padding: cellPad }} className="text-right">Male</th>
                    <th style={{ padding: cellPad }} className="text-right">Female</th>
                  </>
                )}
                <th style={{ padding: cellPad }} className="text-right">Total</th>
                <th style={{ padding: cellPad }} className="text-right">%</th>
              </tr>
            </thead>
            <tbody>
              {res.rows.length === 0 ? (
                <tr>
                  <td colSpan={res.showGenderCols ? 6 : 4} style={{ padding: cellPad }} className="text-center text-slate-400">
                    No municipalities in scope
                  </td>
                </tr>
              ) : (
                res.rows.slice(0, 22).map((r) => (
                  <tr key={r.municipalityId} className="border-b border-slate-200">
                    <td style={{ padding: cellPad }} className="font-semibold text-slate-900 truncate max-w-[130px]">
                      {r.municipalityName}
                    </td>
                    <td style={{ padding: cellPad }} className="text-slate-600 truncate max-w-[115px]">
                      {r.district.replace(' Congressional District', ' Dist.')}
                    </td>
                    {res.showGenderCols && (
                      <>
                        <td style={{ padding: cellPad }} className="text-right font-mono-tabular text-sky-900">
                          {r.male}
                        </td>
                        <td style={{ padding: cellPad }} className="text-right font-mono-tabular text-rose-900">
                          {r.female}
                        </td>
                      </>
                    )}
                    <td style={{ padding: cellPad }} className="text-right font-mono-tabular font-bold text-slate-900">
                      {r.total}
                    </td>
                    <td style={{ padding: cellPad }} className="text-right font-mono-tabular text-slate-600">
                      {r.percent.toFixed(1)}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {res.rows.length > 1 && (
              <tfoot>
                <tr className="bg-slate-100 border-t border-slate-300 font-bold text-slate-900">
                  <td colSpan={2} style={{ padding: cellPad }}>
                    TOTAL ({res.rows.length} LGUs)
                  </td>
                  {res.showGenderCols && (
                    <>
                      <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{res.totalMale}</td>
                      <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{res.totalFemale}</td>
                    </>
                  )}
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">{res.grandTotal}</td>
                  <td style={{ padding: cellPad }} className="text-right font-mono-tabular">
                    {res.grandTotal > 0 ? '100%' : '0%'}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    );
  }

  if (block.kind === 'custom_table') {
    const cols = block.customColumns || ['Indicator', 'Male', 'Female', 'Total'];
    const rows = block.customRows || [];
    const fontSizePx = Math.max(8, Math.round((block.tableFontSizePt || 8.5) * 1.32));
    const headerBg = block.tableHeaderBg || '#0f172a';
    const headerColor = block.tableHeaderColor || '#ffffff';
    return (
      <div className="w-full h-full flex flex-col border border-slate-300 rounded overflow-hidden bg-white">
        {block.label && (
          <div
            className="font-bold px-2 py-1 leading-tight truncate shrink-0"
            style={{ backgroundColor: headerBg, color: headerColor, fontSize: `${fontSizePx + 0.5}px` }}
          >
            {resolveReportTextOrFormula(block.label, tokenCtx, 1, report)}
          </div>
        )}
        <div className="flex-1 overflow-hidden">
          <table className="w-full border-collapse" style={{ fontSize: `${fontSizePx}px` }}>
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-800">
                {cols.map((col, cIdx) => (
                  <th key={cIdx} className="px-1.5 py-1 border-r last:border-r-0 border-slate-200 text-left">
                    {resolveReportTextOrFormula(col, tokenCtx, 1, report)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-slate-200">
                  {cols.map((_, cIdx) => {
                    const cell = row[cIdx] || { text: '' };
                    const rendered = resolveReportTextOrFormula(cell.text, tokenCtx, 1, report);
                    return (
                      <td
                        key={cIdx}
                        className="px-1.5 py-1 border-r last:border-r-0 border-slate-200 font-mono-tabular"
                        style={{
                          textAlign: cell.align || (cIdx === 0 ? 'left' : 'right'),
                          fontWeight: cell.bold ? 700 : 400,
                          backgroundColor: cell.bgColor || undefined,
                          color: '#0f172a',
                        }}
                      >
                        {rendered}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Default: 'text'
  const resolvedText = resolveReportTextOrFormula(block.text || '', tokenCtx, 1, report);
  return (
    <div
      className="w-full h-full overflow-hidden whitespace-pre-wrap"
      style={{
        fontFamily: FONT_FAMILY_CSS[block.fontFamily || 'sans'],
        fontSize: `${Math.round((block.fontSizePt || 10) * 1.33)}px`,
        fontWeight: FONT_WEIGHT_CSS[block.fontWeight || 'normal'],
        fontStyle: block.fontStyle || 'normal',
        textAlign: block.textAlign || 'left',
        color: block.color || '#0f172a',
        backgroundColor: block.bgColor || 'transparent',
        border:
          (block.borderWidthPx ?? 0) > 0
            ? `${block.borderWidthPx}px solid ${block.borderColor || '#cbd5e1'}`
            : 'none',
        borderRadius: `${block.borderRadiusPx || 0}px`,
        padding: `${block.paddingPx ?? 2}px`,
        textTransform: block.uppercase ? 'uppercase' : 'none',
        lineHeight: 1.35,
      }}
    >
      {resolvedText}
    </div>
  );
};

export const ReportTemplateCanvas: React.FC<ReportTemplateCanvasProps> = ({
  template,
  report,
  singleMunicipality,
  preparedBy,
  notedBy,
  activePageIndex = 0,
  renderAllPages = false,
  readOnly = true,
  selectedBlockId = null,
  onSelectBlock,
  onUpdateBlock,
  onDropNewBlock,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const [stageWidth, setStageWidth] = useState<number>(760);
  const [zoomMode, setZoomMode] = useState<'fit' | number>('fit');
  const [showGrid, setShowGrid] = useState<boolean>(!readOnly);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);
  const [dropPreview, setDropPreview] = useState<{ xPct: number; yPct: number } | null>(null);
  const [snapGuides, setSnapGuides] = useState<{
    vCenter: boolean;
    hCenter: boolean;
    vEdgePct: number | null;
    hEdgePct: number | null;
  }>({
    vCenter: false,
    hCenter: false,
    vEdgePct: null,
    hEdgePct: null,
  });

  useEffect(() => {
    if (!readOnly) {
      setShowGrid(true);
    } else {
      setInlineEditingId(null);
      setDropPreview(null);
    }
  }, [readOnly]);

  const tokenCtx = useMemo(
    () =>
      buildReportTokenContext(report, {
        preparedBy,
        notedBy,
        reportTitle: template.name,
      }),
    [report, preparedBy, notedBy, template.name]
  );

  const { widthMm, heightMm } = useMemo(
    () => getPaperDimensionsMm(template.paperSize, template.orientation),
    [template.paperSize, template.orientation]
  );

  const { widthPx, heightPx } = useMemo(
    () => getLogicalCanvasPx(template.paperSize, template.orientation),
    [template.paperSize, template.orientation]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 120) {
        setStageWidth(rect.width - 28);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitScale = useMemo(() => {
    const raw = stageWidth / widthPx;
    return Math.max(0.28, Math.min(1.05, raw));
  }, [stageWidth, widthPx]);

  const activeScale = zoomMode === 'fit' ? fitScale : zoomMode;

  const activePage: ReportTemplatePage =
    template.pages[Math.min(activePageIndex, template.pages.length - 1)] || template.pages[0];

  // Arrow-key nudging in edit mode
  useEffect(() => {
    if (readOnly || !selectedBlockId || !onUpdateBlock || !activePage) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const blk = activePage.blocks.find((b) => b.id === selectedBlockId);
      if (!blk || blk.locked) return;
      e.preventDefault();
      const step = e.shiftKey ? 1 : 0.25;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      const clamped = clampReportBlockGeometry({
        ...blk,
        xPct: blk.xPct + dx,
        yPct: blk.yPct + dy,
      });
      onUpdateBlock(
        blk.id,
        { xPct: clamped.xPct, yPct: clamped.yPct },
        true
      );
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [readOnly, selectedBlockId, onUpdateBlock, activePage]);

  const startDrag = (e: React.PointerEvent, block: ReportCanvasBlock) => {
    if (readOnly || block.locked || !onUpdateBlock) return;
    if (inlineEditingId === block.id) return;
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelectBlock?.(block.id);

    const sheetEl = sheetRef.current;
    if (!sheetEl) return;
    const rect = sheetEl.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = block.xPct;
    const origY = block.yPct;
    let moved = false;

    const siblingBlocks = (activePage?.blocks || []).filter(
      (b) => b.visible && b.id !== block.id
    );

    const handleMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startX) / rect.width) * 100;
      const dyPct = ((ev.clientY - startY) / rect.height) * 100;
      if (Math.abs(dxPct) > 0.1 || Math.abs(dyPct) > 0.1) moved = true;

      let nextX = origX + dxPct;
      let nextY = origY + dyPct;
      let vCenter = false;
      let hCenter = false;
      let vEdgePct: number | null = null;
      let hEdgePct: number | null = null;

      if (snapEnabled) {
        // Snap to page center
        const centerX = nextX + block.wPct / 2;
        if (Math.abs(centerX - 50) < 1.1) {
          nextX = 50 - block.wPct / 2;
          vCenter = true;
        }
        const centerY = nextY + block.hPct / 2;
        if (Math.abs(centerY - 50) < 1.1) {
          nextY = 50 - block.hPct / 2;
          hCenter = true;
        }

        // Smart snap to sibling edges (left/right/top/bottom alignment)
        if (!vCenter) {
          for (const sib of siblingBlocks) {
            if (Math.abs(nextX - sib.xPct) < 0.85) {
              nextX = sib.xPct;
              vEdgePct = sib.xPct;
              break;
            }
            const rightEdge = nextX + block.wPct;
            const sibRight = sib.xPct + sib.wPct;
            if (Math.abs(rightEdge - sibRight) < 0.85) {
              nextX = sibRight - block.wPct;
              vEdgePct = sibRight;
              break;
            }
          }
        }
        if (!hCenter) {
          for (const sib of siblingBlocks) {
            if (Math.abs(nextY - sib.yPct) < 0.85) {
              nextY = sib.yPct;
              hEdgePct = sib.yPct;
              break;
            }
            const botEdge = nextY + block.hPct;
            const sibBot = sib.yPct + sib.hPct;
            if (Math.abs(botEdge - sibBot) < 0.85) {
              nextY = sibBot - block.hPct;
              hEdgePct = sibBot;
              break;
            }
          }
        }

        // Snap to 2% format grid when grid is visible and no center/edge snap won
        if (showGrid && !vCenter && vEdgePct === null) {
          nextX = Math.round(nextX / 2) * 2;
        }
        if (showGrid && !hCenter && hEdgePct === null) {
          nextY = Math.round(nextY / 2) * 2;
        }
      }
      setSnapGuides({ vCenter, hCenter, vEdgePct, hEdgePct });

      const clamped = clampReportBlockGeometry({ ...block, xPct: nextX, yPct: nextY });
      onUpdateBlock(block.id, { xPct: clamped.xPct, yPct: clamped.yPct }, false);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setSnapGuides({ vCenter: false, hCenter: false, vEdgePct: null, hEdgePct: null });
      if (moved) {
        onUpdateBlock(block.id, {}, true);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleSheetDragOver = (e: React.DragEvent) => {
    if (readOnly || !onDropNewBlock) return;
    const types = Array.from(e.dataTransfer.types || []);
    if (
      !types.includes('application/x-iupod-report-block') &&
      !types.includes('text/plain')
    ) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const sheetEl = sheetRef.current;
    if (!sheetEl) return;
    const rect = sheetEl.getBoundingClientRect();
    let xPct = ((e.clientX - rect.left) / rect.width) * 100;
    let yPct = ((e.clientY - rect.top) / rect.height) * 100;
    if (snapEnabled && showGrid) {
      xPct = Math.round(xPct / 2) * 2;
      yPct = Math.round(yPct / 2) * 2;
    }
    xPct = Math.max(0, Math.min(98, Number(xPct.toFixed(1))));
    yPct = Math.max(0, Math.min(98, Number(yPct.toFixed(1))));
    setDropPreview({ xPct, yPct });
  };

  const handleSheetDrop = (e: React.DragEvent) => {
    if (readOnly || !onDropNewBlock) return;
    const rawKind =
      e.dataTransfer.getData('application/x-iupod-report-block') ||
      e.dataTransfer.getData('text/plain');
    setDropPreview(null);
    if (!rawKind || !rawKind.startsWith('report-block:')) return;
    e.preventDefault();
    const kind = rawKind.slice('report-block:'.length) as ReportCanvasBlockKind;
    const sheetEl = sheetRef.current;
    if (!sheetEl) return;
    const rect = sheetEl.getBoundingClientRect();
    let xPct = ((e.clientX - rect.left) / rect.width) * 100;
    let yPct = ((e.clientY - rect.top) / rect.height) * 100;
    if (snapEnabled && showGrid) {
      xPct = Math.round(xPct / 2) * 2;
      yPct = Math.round(yPct / 2) * 2;
    }
    xPct = Math.max(0, Math.min(95, Number(xPct.toFixed(1))));
    yPct = Math.max(0, Math.min(95, Number(yPct.toFixed(1))));
    onDropNewBlock(kind, xPct, yPct);
  };

  const startResize = (e: React.PointerEvent, block: ReportCanvasBlock, handle: ResizeHandle) => {
    if (readOnly || block.locked || !onUpdateBlock) return;
    e.stopPropagation();
    e.preventDefault();

    const sheetEl = sheetRef.current;
    if (!sheetEl) return;
    const rect = sheetEl.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { x: block.xPct, y: block.yPct, w: block.wPct, h: block.hPct };

    const handleMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startX) / rect.width) * 100;
      const dyPct = ((ev.clientY - startY) / rect.height) * 100;
      let { x, y, w, h } = orig;

      if (handle.includes('e')) w = orig.w + dxPct;
      if (handle.includes('s')) h = orig.h + dyPct;
      if (handle.includes('w')) {
        x = orig.x + dxPct;
        w = orig.w - dxPct;
      }
      if (handle.includes('n')) {
        y = orig.y + dyPct;
        h = orig.h - dyPct;
      }

      const clamped = clampReportBlockGeometry({ ...block, xPct: x, yPct: y, wPct: w, hPct: h });
      onUpdateBlock(
        block.id,
        { xPct: clamped.xPct, yPct: clamped.yPct, wPct: clamped.wPct, hPct: clamped.hPct },
        false
      );
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      onUpdateBlock(block.id, {}, true);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const renderPageSheet = (page: ReportTemplatePage, pageIdx: number, isInteractive: boolean) => {
    const sortedBlocks = [...page.blocks]
      .filter((b) => b.visible)
      .sort((a, b) => a.zIndex - b.zIndex);

    return (
      <div
        key={page.id}
        className="report-template-page-wrap mx-auto"
        style={
          {
            width: `${Math.round(widthPx * activeScale)}px`,
            height: `${Math.round(heightPx * activeScale)}px`,
            '--report-page-w': `${widthMm}mm`,
            '--report-page-h': `${heightMm}mm`,
          } as React.CSSProperties
        }
      >
        <div
          ref={isInteractive ? sheetRef : undefined}
          onDragOver={isInteractive ? handleSheetDragOver : undefined}
          onDragLeave={isInteractive ? () => setDropPreview(null) : undefined}
          onDrop={isInteractive ? handleSheetDrop : undefined}
          onClick={() => {
            if (!isInteractive) return;
            setInlineEditingId(null);
            onSelectBlock?.(null);
          }}
          className={`report-template-print-page relative bg-white shadow-lg border overflow-hidden select-none transition-colors ${
            dropPreview
              ? 'border-indigo-500 ring-4 ring-indigo-300/40'
              : 'border-slate-300'
          }`}
          style={{
            width: `${widthPx}px`,
            height: `${heightPx}px`,
            transform: `scale(${activeScale})`,
            transformOrigin: 'top left',
            color: '#0f172a',
          }}
        >
          {/* Optional custom page background */}
          {page.backgroundImageUrl && isSafeImageUrl(page.backgroundImageUrl) && (
            <img
              src={page.backgroundImageUrl}
              alt=""
              className="absolute inset-0 w-full h-full object-fill pointer-events-none"
              style={{ opacity: page.backgroundOpacity ?? 0.25 }}
            />
          )}

          {/* Optional alignment grid in edit mode */}
          {isInteractive && showGrid && (
            <div
              className="no-print absolute inset-0 pointer-events-none"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(14,165,233,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(14,165,233,0.16) 1px, transparent 1px)',
                backgroundSize: '4% 4%',
              }}
            />
          )}

          {/* Snap center & edge alignment guides */}
          {isInteractive && snapGuides.vCenter && (
            <div className="no-print absolute top-0 bottom-0 left-1/2 w-[1.5px] bg-sky-500/85 pointer-events-none z-50" />
          )}
          {isInteractive && snapGuides.hCenter && (
            <div className="no-print absolute left-0 right-0 top-1/2 h-[1.5px] bg-sky-500/85 pointer-events-none z-50" />
          )}
          {isInteractive && snapGuides.vEdgePct !== null && (
            <div
              className="no-print absolute top-0 bottom-0 w-[1.5px] bg-emerald-500/80 pointer-events-none z-50"
              style={{ left: `${snapGuides.vEdgePct}%` }}
            />
          )}
          {isInteractive && snapGuides.hEdgePct !== null && (
            <div
              className="no-print absolute left-0 right-0 h-[1.5px] bg-emerald-500/80 pointer-events-none z-50"
              style={{ top: `${snapGuides.hEdgePct}%` }}
            />
          )}

          {/* Live Drop-Target Crosshair when dragging a new block from the palette */}
          {isInteractive && dropPreview && (
            <div
              className="no-print absolute pointer-events-none z-50"
              style={{ left: `${dropPreview.xPct}%`, top: `${dropPreview.yPct}%` }}
            >
              <div className="-translate-x-1/2 -translate-y-1/2 px-2.5 py-1 rounded-full bg-indigo-600 text-white text-[10px] font-bold shadow-lg whitespace-nowrap">
                Drop here · {dropPreview.xPct}% , {dropPreview.yPct}%
              </div>
            </div>
          )}

          {/* Canvas Blocks */}
          {sortedBlocks.map((block) => {
            const isSelected = isInteractive && selectedBlockId === block.id;
            const isInlineEditing = isInteractive && inlineEditingId === block.id && block.kind === 'text';
            return (
              <div
                key={block.id}
                onPointerDown={(e) => isInteractive && startDrag(e, block)}
                onDoubleClick={(e) => {
                  if (!isInteractive || block.locked || block.kind !== 'text') return;
                  e.stopPropagation();
                  onSelectBlock?.(block.id);
                  setInlineEditingId(block.id);
                }}
                onClick={(e) => {
                  if (!isInteractive) return;
                  e.stopPropagation();
                  onSelectBlock?.(block.id);
                }}
                className={`absolute ${
                  isInteractive
                    ? block.locked
                      ? 'cursor-default'
                      : isInlineEditing
                      ? 'cursor-text'
                      : 'cursor-move hover:outline hover:outline-1 hover:outline-sky-400/80'
                    : ''
                } ${
                  isSelected
                    ? 'ring-2 ring-sky-600 ring-offset-1 shadow-sm'
                    : ''
                }`}
                style={{
                  left: `${block.xPct}%`,
                  top: `${block.yPct}%`,
                  width: `${block.wPct}%`,
                  height: `${block.hPct}%`,
                  zIndex: isSelected ? 40 : block.zIndex,
                }}
              >
                {isInlineEditing ? (
                  <textarea
                    autoFocus
                    value={block.text || ''}
                    onChange={(e) => onUpdateBlock?.(block.id, { text: e.target.value }, false)}
                    onBlur={() => {
                      onUpdateBlock?.(block.id, {}, true);
                      setInlineEditingId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        onUpdateBlock?.(block.id, {}, true);
                        setInlineEditingId(null);
                      }
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="w-full h-full resize-none bg-white/95 outline-none border border-sky-500 rounded p-1 select-text"
                    style={{
                      fontFamily: FONT_FAMILY_CSS[block.fontFamily || 'sans'],
                      fontSize: `${Math.round((block.fontSizePt || 10) * 1.33)}px`,
                      fontWeight: FONT_WEIGHT_CSS[block.fontWeight || 'normal'],
                      fontStyle: block.fontStyle || 'normal',
                      textAlign: block.textAlign || 'left',
                      color: block.color || '#0f172a',
                      textTransform: block.uppercase ? 'uppercase' : 'none',
                      lineHeight: 1.35,
                    }}
                  />
                ) : (
                  <ReportBlockContent
                    block={block}
                    report={report}
                    tokenCtx={tokenCtx}
                    singleMunicipality={singleMunicipality}
                  />
                )}

                {isSelected && !block.locked && (
                  <>
                    <div className="no-print absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-sky-700 text-white text-[9px] font-semibold whitespace-nowrap inline-flex items-center gap-1 pointer-events-none shadow">
                      <Move className="w-2.5 h-2.5" />
                      <span>
                        {block.label} · {Math.round(block.xPct)}%,{Math.round(block.yPct)}% ({Math.round(block.wPct)}×{Math.round(block.hPct)}%)
                      </span>
                    </div>
                    {(Object.keys(HANDLE_STYLES) as ResizeHandle[]).map((h) => (
                      <div
                        key={h}
                        onPointerDown={(e) => startResize(e, block, h)}
                        className={`no-print absolute w-3 h-3 bg-white border-2 border-sky-600 rounded-xs shadow-xs ${HANDLE_STYLES[h].className}`}
                        style={{ cursor: HANDLE_STYLES[h].cursor }}
                      />
                    ))}
                  </>
                )}
              </div>
            );
          })}

          {/* Optional page number footer */}
          {template.showPageNumbers !== false && (
            <div
              className="absolute bottom-2 right-5 text-[10px] font-mono-tabular text-slate-500 pointer-events-none"
            >
              Page {pageIdx + 1} of {template.pages.length}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div ref={containerRef} className="w-full space-y-3">
      {/* Canvas Controls Bar (hidden on print) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs">
        <div className="flex items-center gap-2 text-slate-600 font-medium">
          <span className="font-mono-tabular font-bold text-slate-800 uppercase">
            {template.paperSize} · {template.orientation}
          </span>
          <span className="text-slate-400">·</span>
          <span className="font-mono-tabular">
            {widthMm} × {heightMm} mm
          </span>
          <span className="text-slate-400">·</span>
          <span>
            {renderAllPages
              ? `${template.pages.length} page${template.pages.length === 1 ? '' : 's'}`
              : `Page ${activePageIndex + 1} of ${template.pages.length}`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => setShowGrid((g) => !g)}
                className={`px-2 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  showGrid
                    ? 'bg-sky-700 text-white border-sky-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span>Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setSnapEnabled((s) => !s)}
                className={`px-2 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  snapEnabled
                    ? 'bg-sky-700 text-white border-sky-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Magnet className="w-3.5 h-3.5" />
                <span>Snap</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setZoomMode(Math.max(0.35, Math.round((activeScale - 0.1) * 100) / 100))}
            className="p-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoomMode('fit')}
            className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-mono-tabular font-semibold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
            title="Fit to screen"
          >
            <Maximize2 className="w-3 h-3" />
            <span>{Math.round(activeScale * 100)}%</span>
          </button>
          <button
            type="button"
            onClick={() => setZoomMode(Math.min(1.3, Math.round((activeScale + 0.1) * 100) / 100))}
            className="p-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Rendered Page Sheets */}
      <div className="report-template-pages-stack space-y-5 overflow-x-auto pb-2">
        {renderAllPages
          ? template.pages.map((p, idx) => renderPageSheet(p, idx, false))
          : activePage && renderPageSheet(activePage, activePageIndex, !readOnly)}
      </div>
    </div>
  );
};
