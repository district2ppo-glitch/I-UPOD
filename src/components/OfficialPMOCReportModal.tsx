import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Counselor,
  CounselorLendingRecord,
  CoupleRecord,
  Municipality,
  PMOCSession,
} from '../types';
import {
  ReportPeriodMode,
  buildOfficialPMOCReport,
  downloadOfficialReportCsv,
  downloadOfficialReportXlsx,
  resolvePeriodRange,
} from '../utils/officialReportExport';
import { IupodOfficialLogo } from './IupodOfficialLogo';
import { MunicipalityLogoBadge } from './DistrictScheduleCalendar';
import {
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Printer,
  X,
} from 'lucide-react';

interface OfficialPMOCReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  scopedMunicipalities: Municipality[];
  allMunicipalities: Municipality[];
  couples: CoupleRecord[];
  sessions: PMOCSession[];
  counselors: Counselor[];
  counselorLendings: CounselorLendingRecord[];
  scopeLevel: 'Municipality' | 'District' | 'Province';
  scopeTitle: string;
  preparedByName: string;
  preparedByRole: string;
  isSandboxMode: boolean;
}

export const OfficialPMOCReportModal: React.FC<OfficialPMOCReportModalProps> = ({
  isOpen,
  onClose,
  scopedMunicipalities,
  allMunicipalities,
  couples,
  sessions,
  counselors,
  counselorLendings,
  scopeLevel,
  scopeTitle,
  preparedByName,
  preparedByRole,
  isSandboxMode,
}) => {
  const now = new Date();
  const currentMonthIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const currentQuarter = (Math.floor(now.getMonth() / 3) + 1) as 1 | 2 | 3 | 4;

  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('monthly');
  const [monthValue, setMonthValue] = useState(currentMonthIso);
  const [yearValue, setYearValue] = useState(now.getFullYear());
  const [quarterValue, setQuarterValue] = useState<1 | 2 | 3 | 4>(currentQuarter);
  const [customStart, setCustomStart] = useState(`${currentMonthIso}-01`);
  const [customEnd, setCustomEnd] = useState(now.toISOString().slice(0, 10));
  const [includeCoupleRegister, setIncludeCoupleRegister] = useState(false);
  const [preparedByInput, setPreparedByInput] = useState(preparedByName);
  const [notedByInput, setNotedByInput] = useState(
    scopeLevel === 'Municipality'
      ? 'Municipal Population Officer / MSWDO'
      : scopeLevel === 'District'
      ? 'Provincial Population Office — District Supervisor'
      : 'Provincial Population Officer, Province of Iloilo'
  );

  useEffect(() => {
    setPreparedByInput(preparedByName);
  }, [preparedByName]);

  useEffect(() => {
    if (!isOpen) return;
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-official-doc');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-official-doc');
    };
  }, [isOpen]);

  const period = useMemo(
    () =>
      resolvePeriodRange(
        periodMode,
        monthValue,
        yearValue,
        quarterValue,
        customStart,
        customEnd
      ),
    [periodMode, monthValue, yearValue, quarterValue, customStart, customEnd]
  );

  const report = useMemo(
    () =>
      buildOfficialPMOCReport({
        municipalities: scopedMunicipalities,
        allMunicipalities,
        couples,
        sessions,
        counselors,
        counselorLendings,
        startDateIso: period.startDateIso,
        endDateIso: period.endDateIso,
        periodLabel: period.periodLabel,
        scopeLevel,
        scopeTitle,
        preparedByName: preparedByInput.trim() || preparedByName,
        preparedByRole,
        isSandboxMode,
      }),
    [
      scopedMunicipalities,
      allMunicipalities,
      couples,
      sessions,
      counselors,
      counselorLendings,
      period,
      scopeLevel,
      scopeTitle,
      preparedByInput,
      preparedByName,
      preparedByRole,
      isSandboxMode,
    ]
  );

  if (!isOpen || typeof document === 'undefined') return null;

  const singleMuni = scopedMunicipalities.length === 1 ? scopedMunicipalities[0] : null;
  const s = report.summary;
  const totalGrooms = report.ageBrackets.reduce((sum, b) => sum + b.groomCount, 0);
  const totalBrides = report.ageBrackets.reduce((sum, b) => sum + b.brideCount, 0);

  const muniTotals = report.municipalityRows.reduce(
    (acc, r) => ({
      reg: acc.reg + r.registeredCouples,
      p2: acc.p2 + r.part2Completed,
      sess: acc.sess + r.sessionsHeld,
      pmo: acc.pmo + r.pmoAttended,
      mand: acc.mand + r.mandatoryPmc,
      pmc: acc.pmc + r.pmcAttended,
      pmoRel: acc.pmoRel + r.pmoCertsReleased,
      pmcRel: acc.pmcRel + r.pmcCertsReleased,
      coun: acc.coun + r.activeCounselors,
    }),
    { reg: 0, p2: 0, sess: 0, pmo: 0, mand: 0, pmc: 0, pmoRel: 0, pmcRel: 0, coun: 0 }
  );

  const handlePrintPdf = () => {
    document.body.classList.add('printing-official-doc');
    setTimeout(() => {
      window.print();
    }, 60);
  };

  return createPortal(
    <div
      className="official-doc-print-backdrop fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="official-doc-print-shell bg-white rounded-2xl max-w-6xl w-full max-h-[94vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Action & Period Controls Bar (Hidden when printing) */}
        <div className="no-print px-5 py-4 border-b border-slate-200 bg-slate-50 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Official PMOC Accomplishment Report &amp; Export</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Scoped to <strong>{scopeLevel}: {scopeTitle}</strong> · Export multi-sheet Excel (.xlsx), UTF-8 CSV, or print-ready PDF.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => downloadOfficialReportXlsx(report, period.fileSlug)}
                className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Download Excel (.xlsx)</span>
              </button>

              <button
                type="button"
                onClick={() => downloadOfficialReportCsv(report, period.fileSlug)}
                className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={handlePrintPdf}
                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save PDF</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg cursor-pointer"
                aria-label="Close report modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Period & Signatory Filters */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-slate-200 text-xs items-end">
            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Report Frequency
              </label>
              <select
                value={periodMode}
                onChange={(e) => setPeriodMode(e.target.value as ReportPeriodMode)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-medium"
              >
                <option value="monthly">Monthly Summary</option>
                <option value="quarterly">Quarterly Summary</option>
                <option value="annual">Annual (Calendar Year)</option>
                <option value="custom">Custom Date Range</option>
              </select>
            </div>

            {periodMode === 'monthly' && (
              <div className="md:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Reporting Month
                </label>
                <input
                  type="month"
                  value={monthValue}
                  onChange={(e) => setMonthValue(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                />
              </div>
            )}

            {periodMode === 'quarterly' && (
              <>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Quarter
                  </label>
                  <select
                    value={quarterValue}
                    onChange={(e) => setQuarterValue(Number(e.target.value) as 1 | 2 | 3 | 4)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={1}>Q1 (Jan – Mar)</option>
                    <option value={2}>Q2 (Apr – Jun)</option>
                    <option value={3}>Q3 (Jul – Sep)</option>
                    <option value={4}>Q4 (Oct – Dec)</option>
                  </select>
                </div>
                <div className="md:col-span-1">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Year
                  </label>
                  <input
                    type="number"
                    min={2020}
                    max={2035}
                    value={yearValue}
                    onChange={(e) => setYearValue(Number(e.target.value) || now.getFullYear())}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                  />
                </div>
              </>
            )}

            {periodMode === 'annual' && (
              <div className="md:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Calendar Year
                </label>
                <input
                  type="number"
                  min={2020}
                  max={2035}
                  value={yearValue}
                  onChange={(e) => setYearValue(Number(e.target.value) || now.getFullYear())}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                />
              </div>
            )}

            {periodMode === 'custom' && (
              <>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={customEnd}
                    min={customStart}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                  />
                </div>
              </>
            )}

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Prepared By
              </label>
              <input
                type="text"
                value={preparedByInput}
                onChange={(e) => setPreparedByInput(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Noted / Approved By
              </label>
              <input
                type="text"
                value={notedByInput}
                onChange={(e) => setNotedByInput(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="md:col-span-2 flex items-center h-[34px]">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCoupleRegister}
                  onChange={(e) => setIncludeCoupleRegister(e.target.checked)}
                  className="accent-slate-900"
                />
                <span>Include Couple Appendix in PDF</span>
              </label>
            </div>
          </div>
        </div>

        {/* Scrollable Printable Official Report Sheet */}
        <div className="official-doc-print-scroll flex-1 overflow-y-auto bg-slate-100/80 p-4 sm:p-6">
          <article className="official-doc-print-area bg-white border border-slate-200 rounded-xl p-6 sm:p-8 max-w-5xl mx-auto space-y-6 text-slate-900 shadow-xs">
            {/* Official Government Letterhead */}
            <header className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {singleMuni ? (
                  <MunicipalityLogoBadge municipality={singleMuni} size="md" />
                ) : (
                  <IupodOfficialLogo className="w-12 h-12 shrink-0" />
                )}
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    Republic of the Philippines · Province of Iloilo
                  </p>
                  <h1 className="text-lg font-bold text-slate-950 leading-tight mt-0.5">
                    PRE-MARRIAGE ORIENTATION &amp; COUNSELING (PMOC) ACCOMPLISHMENT REPORT
                  </h1>
                  <p className="text-xs text-slate-700 mt-0.5">
                    Coverage: <strong>{report.scopeLevel} — {report.scopeTitle}</strong> · Period:{' '}
                    <strong className="font-mono-tabular">{report.periodLabel}</strong> ({report.startDateIso} to {report.endDateIso})
                  </p>
                </div>
              </div>

              <div className="text-left sm:text-right text-[11px] text-slate-600 shrink-0">
                <p className="font-semibold text-slate-900">i-UPOD Reporting System</p>
                <p className="font-mono-tabular">
                  Generated: {new Date(report.generatedAtIso).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </p>
                {isSandboxMode && (
                  <p className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 font-semibold">
                    <FlaskConical className="w-3 h-3" />
                    <span>SANDBOX PRACTICE DATA</span>
                  </p>
                )}
              </div>
            </header>

            {/* Section 1: Executive Summary KPIs */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <span>I. Executive Accomplishment Summary</span>
              </h2>

              <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-300 rounded-lg overflow-hidden divide-x divide-y divide-slate-200">
                <div className="p-3 bg-white">
                  <p className="text-[11px] text-slate-500">Couples Registered</p>
                  <p className="text-xl font-bold font-mono-tabular text-slate-950 mt-0.5">
                    {s.totalCouplesRegistered}
                  </p>
                  <p className="text-[10.5px] text-slate-500 font-mono-tabular">
                    Part 2 Done: {s.part2Completed}
                  </p>
                </div>
                <div className="p-3 bg-white">
                  <p className="text-[11px] text-slate-500">PMOC Sessions Held</p>
                  <p className="text-xl font-bold font-mono-tabular text-slate-950 mt-0.5">
                    {s.sessionsConducted}
                  </p>
                  <p className="text-[10.5px] text-slate-500 font-mono-tabular">
                    Enrolled: {s.scheduledCouples} couples
                  </p>
                </div>
                <div className="p-3 bg-white">
                  <p className="text-[11px] text-slate-500">Morning PMO Attended</p>
                  <p className="text-xl font-bold font-mono-tabular text-emerald-800 mt-0.5">
                    {s.pmoAttended}
                  </p>
                  <p className="text-[10.5px] text-slate-500 font-mono-tabular">
                    PMO Released: {s.pmoCertsReleased}
                  </p>
                </div>
                <div className="p-3 bg-white">
                  <p className="text-[11px] text-slate-500">Afternoon PMC Attended</p>
                  <p className="text-xl font-bold font-mono-tabular text-sky-800 mt-0.5">
                    {s.pmcAttended}
                  </p>
                  <p className="text-[10.5px] text-slate-500 font-mono-tabular">
                    Mandatory ≤25: {s.mandatoryCounselingCouples} · PMC Rel: {s.pmcCertsReleased}
                  </p>
                </div>
              </div>
            </section>

            {/* Section 2: Age & Legal Bracket Distribution */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                II. Applicant Age Bracket &amp; Legal Counseling Requirement
              </h2>
              <div className="overflow-x-auto border border-slate-300 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-700">
                      <th className="py-2 px-3">Age Group</th>
                      <th className="py-2 px-3">Statutory Requirement</th>
                      <th className="py-2 px-3 text-right">Grooms</th>
                      <th className="py-2 px-3 text-right">Brides</th>
                      <th className="py-2 px-3 text-right">Total Individuals</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {report.ageBrackets.map((b) => (
                      <tr key={b.label}>
                        <td className="py-2 px-3 font-semibold text-slate-900">{b.label}</td>
                        <td className="py-2 px-3 text-slate-600">{b.legalBasis}</td>
                        <td className="py-2 px-3 text-right font-mono-tabular">{b.groomCount}</td>
                        <td className="py-2 px-3 text-right font-mono-tabular">{b.brideCount}</td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-bold text-slate-900">
                          {b.totalIndividuals}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 border-t border-slate-300 font-bold text-slate-950">
                      <td className="py-2 px-3" colSpan={2}>
                        Total Individual Applicants
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular">{totalGrooms}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular">{totalBrides}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular">
                        {totalGrooms + totalBrides}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            {/* Section 3: Municipality Breakdown */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                III. Accomplishment Breakdown by Municipality ({report.municipalityRows.length}{' '}
                {report.municipalityRows.length === 1 ? 'LGU' : 'LGUs'})
              </h2>
              <div className="overflow-x-auto border border-slate-300 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-700">
                      <th className="py-2 px-2.5">Municipality</th>
                      <th className="py-2 px-2.5">District</th>
                      <th className="py-2 px-2 text-right">Reg.</th>
                      <th className="py-2 px-2 text-right">Part 2</th>
                      <th className="py-2 px-2 text-right">Sessions</th>
                      <th className="py-2 px-2 text-right">PMO Att.</th>
                      <th className="py-2 px-2 text-right">Mand. ≤25</th>
                      <th className="py-2 px-2 text-right">PMC Att.</th>
                      <th className="py-2 px-2 text-right">PMO Rel.</th>
                      <th className="py-2 px-2 text-right">PMC Rel.</th>
                      <th className="py-2 px-2 text-right">Counselors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {report.municipalityRows.map((row) => (
                      <tr key={row.municipalityId}>
                        <td className="py-1.5 px-2.5 font-semibold text-slate-900">
                          {row.municipalityName}
                        </td>
                        <td className="py-1.5 px-2.5 text-slate-600">{row.district}</td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular">
                          {row.registeredCouples}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular">
                          {row.part2Completed}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular">
                          {row.sessionsHeld}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular">
                          {row.pmoAttended}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular">
                          {row.mandatoryPmc}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular">
                          {row.pmcAttended}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular font-semibold text-emerald-800">
                          {row.pmoCertsReleased}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular font-semibold text-sky-800">
                          {row.pmcCertsReleased}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular">
                          {row.activeCounselors}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {report.municipalityRows.length > 1 && (
                    <tfoot>
                      <tr className="bg-slate-100 border-t border-slate-300 font-bold text-slate-950">
                        <td className="py-2 px-2.5" colSpan={2}>
                          TOTAL ({report.municipalityRows.length} Municipalities)
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular">{muniTotals.reg}</td>
                        <td className="py-2 px-2 text-right font-mono-tabular">{muniTotals.p2}</td>
                        <td className="py-2 px-2 text-right font-mono-tabular">
                          {muniTotals.sess}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular">{muniTotals.pmo}</td>
                        <td className="py-2 px-2 text-right font-mono-tabular">
                          {muniTotals.mand}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular">{muniTotals.pmc}</td>
                        <td className="py-2 px-2 text-right font-mono-tabular text-emerald-800">
                          {muniTotals.pmoRel}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular text-sky-800">
                          {muniTotals.pmcRel}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular">
                          {muniTotals.coun}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>

            {/* Section 4: Partner Counselor Workload */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                IV. Accredited Partner Counselor Workload ({report.counselorRows.length})
              </h2>
              {report.counselorRows.length === 0 ? (
                <p className="text-xs text-slate-500 border border-dashed border-slate-300 rounded-lg p-4 text-center">
                  No active counselors recorded in this scope.
                </p>
              ) : (
                <div className="overflow-x-auto border border-slate-300 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-300 text-[11px] font-bold text-slate-700">
                        <th className="py-2 px-2.5">Counselor Name</th>
                        <th className="py-2 px-2.5">Home LGU</th>
                        <th className="py-2 px-2.5">Agency / Accred. No.</th>
                        <th className="py-2 px-2 text-right">PMO</th>
                        <th className="py-2 px-2 text-right">PMC</th>
                        <th className="py-2 px-2 text-right">Total</th>
                        <th className="py-2 px-2.5">Cross-LGU / Lent</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {report.counselorRows.map((c) => (
                        <tr key={c.counselorId}>
                          <td className="py-1.5 px-2.5 font-semibold text-slate-900">{c.name}</td>
                          <td className="py-1.5 px-2.5 text-slate-600">
                            {c.homeMunicipalityName}
                          </td>
                          <td className="py-1.5 px-2.5 text-slate-600">
                            {c.department}
                            {c.accreditationNumber !== '—' ? (
                              <span className="font-mono-tabular text-slate-500">
                                {' '}
                                · {c.accreditationNumber}
                              </span>
                            ) : null}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono-tabular">
                            {c.pmoSessions}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono-tabular">
                            {c.pmcSessions}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono-tabular font-bold text-slate-900">
                            {c.totalSessions}
                          </td>
                          <td className="py-1.5 px-2.5 text-[11px] text-slate-600">
                            {c.lentToMunicipalities !== '—'
                              ? `Lent to ${c.lentToMunicipalities}`
                              : c.crossLguSessions > 0
                              ? `${c.crossLguSessions} cross-LGU session(s)`
                              : 'Home LGU'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Optional Section 5: Couple Accomplishment Register Appendix */}
            {includeCoupleRegister && (
              <section className="space-y-2.5 pt-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                  <span>
                    V. Couple Accomplishment Register Appendix ({report.coupleRows.length} Couples)
                  </span>
                </h2>
                {report.coupleRows.length === 0 ? (
                  <p className="text-xs text-slate-500 border border-dashed border-slate-300 rounded-lg p-4 text-center">
                    No couple records fall within {report.periodLabel}.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-slate-300 rounded-lg">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-700">
                          <th className="py-2 px-2">#</th>
                          <th className="py-2 px-2">Reg. No. &amp; LGU</th>
                          <th className="py-2 px-2">Couple (Groom &amp; Bride)</th>
                          <th className="py-2 px-2">Ages</th>
                          <th className="py-2 px-2">Session</th>
                          <th className="py-2 px-2">PMO</th>
                          <th className="py-2 px-2">PMC</th>
                          <th className="py-2 px-2">Cert. Control No.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {report.coupleRows.map((cp, idx) => (
                          <tr key={`${cp.registrationNo}-${idx}`}>
                            <td className="py-1.5 px-2 font-mono-tabular text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="py-1.5 px-2 font-mono-tabular">
                              <span className="font-semibold text-slate-900">
                                {cp.registrationNo}
                              </span>
                              <span className="block font-sans text-[10px] text-slate-500">
                                {cp.municipalityName}
                              </span>
                            </td>
                            <td className="py-1.5 px-2 font-semibold text-slate-900">
                              {cp.groomName} &amp; {cp.brideName}
                            </td>
                            <td className="py-1.5 px-2 font-mono-tabular">
                              {cp.groomAge} / {cp.brideAge}
                            </td>
                            <td className="py-1.5 px-2 font-mono-tabular">
                              {cp.sessionCode}
                              {cp.sessionDate !== '—' ? (
                                <span className="block text-[10px] text-slate-500">
                                  {cp.sessionDate}
                                </span>
                              ) : null}
                            </td>
                            <td className="py-1.5 px-2">{cp.pmoAttended}</td>
                            <td className="py-1.5 px-2">
                              {cp.pmcAttended === 'Yes'
                                ? 'Attended'
                                : cp.pmcCategory === 'Mandatory (<=25)'
                                ? 'Req. (≤25)'
                                : cp.pmcCategory === 'Moved / Voluntary'
                                ? 'Assigned'
                                : '—'}
                            </td>
                            <td className="py-1.5 px-2 font-mono-tabular text-[10px]">
                              {cp.pmoCertControlNo !== '—' && (
                                <span className="block">PMO: {cp.pmoCertControlNo}</span>
                              )}
                              {cp.pmcCertControlNo !== '—' && (
                                <span className="block">PMC: {cp.pmcCertControlNo}</span>
                              )}
                              {cp.pmoCertControlNo === '—' && cp.pmcCertControlNo === '—' && '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {/* Official Signatory Footer */}
            <footer className="pt-6 border-t border-slate-300 grid grid-cols-1 sm:grid-cols-2 gap-8 text-xs">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                  Prepared and Certified True by:
                </p>
                <div className="mt-10 border-b border-slate-800 pb-1 font-bold text-slate-950">
                  {preparedByInput.trim() || preparedByName}
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">{preparedByRole}</p>
              </div>

              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                  Reviewed and Noted by:
                </p>
                <div className="mt-10 border-b border-slate-800 pb-1 font-bold text-slate-950">
                  {notedByInput.trim() || 'Approving Officer'}
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {report.scopeLevel}: {report.scopeTitle}
                </p>
              </div>
            </footer>
          </article>
        </div>
      </div>
    </div>,
    document.body
  );
};
