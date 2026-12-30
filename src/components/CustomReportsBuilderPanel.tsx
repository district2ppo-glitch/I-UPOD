import React, { useEffect, useMemo, useState } from 'react';
import type {
  CertificateOrientation,
  CertificatePaperSize,
  ConsolidatedReportTemplate,
  Counselor,
  CounselorLendingRecord,
  CoupleRecord,
  CustomReportLibraryConfig,
  CustomReportTemplateRecord,
  FormQuestionField,
  FormTemplate,
  Municipality,
  PMOCSession,
  ReportCanvasBlock,
  ReportCanvasBlockKind,
  ReportCustomTableCell,
} from '../types';
import {
  buildOfficialPMOCReport,
  resolvePeriodRange,
  type ReportPeriodMode,
} from '../utils/officialReportExport';
import {
  buildReportTokenContext,
  createDefaultCustomReportLibrary,
  createStarterCustomReportRecord,
  downloadCustomReportXlsx,
  evaluateNumericFormula,
  formatFormulaNumber,
  getPart1QuestionOptionChoices,
  normalizeCustomReportLibraryConfig,
  REPORT_MERGE_TOKENS,
  REPORT_TABLE_SOURCES,
} from '../utils/reportTemplateEngine';
import { ReportTemplateCanvas } from './ReportTemplateCanvas';
import { DateInputMmDdYyyy } from './DateInputMmDdYyyy';
import {
  Building2,
  Calculator,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  GripVertical,
  Layers,
  Loader2,
  Minus,
  PenTool,
  Plus,
  Printer,
  Save,
  Shield,
  Sparkles,
  Table2,
  Trash2,
  Type,
} from 'lucide-react';

interface CustomReportsBuilderPanelProps {
  scopeControls?: React.ReactNode;
  scopedMunicipalities: Municipality[];
  allMunicipalities: Municipality[];
  couples: CoupleRecord[];
  sessions: PMOCSession[];
  counselors: Counselor[];
  counselorLendings: CounselorLendingRecord[];
  formFields?: FormQuestionField[];
  forms?: FormTemplate[];
  scopeLevel: 'Municipality' | 'District' | 'Province';
  scopeTitle: string;
  preparedByName: string;
  preparedByRole: string;
  isSandboxMode: boolean;
  isSuperAdmin: boolean;
  savedLibrary: CustomReportLibraryConfig | null;
  onSaveLibrary: (
    library: CustomReportLibraryConfig
  ) => Promise<{ success: boolean; error?: string }>;
}

const PAPER_OPTIONS: Array<{ id: CertificatePaperSize; label: string }> = [
  { id: 'a4', label: 'A4 (210×297mm)' },
  { id: 'folio', label: 'Folio / Long (216×330mm)' },
  { id: 'legal', label: 'Legal (216×356mm)' },
  { id: 'letter', label: 'Letter (216×279mm)' },
];

export const CustomReportsBuilderPanel: React.FC<CustomReportsBuilderPanelProps> = ({
  scopeControls,
  scopedMunicipalities,
  allMunicipalities,
  couples,
  sessions,
  counselors,
  counselorLendings,
  formFields,
  forms,
  scopeLevel,
  scopeTitle,
  preparedByName,
  preparedByRole,
  isSandboxMode,
  isSuperAdmin,
  savedLibrary,
  onSaveLibrary,
}) => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthStr = `${currentYear}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  // Period selector state (Monthly / Semi-Annual / Yearly / Custom)
  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('monthly');
  const [monthValue, setMonthValue] = useState<string>(currentMonthStr);
  const [yearValue, setYearValue] = useState<number>(currentYear);
  const [semesterValue, setSemesterValue] = useState<1 | 2>(now.getMonth() < 6 ? 1 : 2);
  const [customStart, setCustomStart] = useState<string>(`${currentYear}-01-01`);
  const [customEnd, setCustomEnd] = useState<string>(now.toISOString().slice(0, 10));

  // Library & active custom report state
  const [library, setLibrary] = useState<CustomReportLibraryConfig>(() =>
    savedLibrary ? normalizeCustomReportLibraryConfig(savedLibrary) : createDefaultCustomReportLibrary()
  );
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (savedLibrary && !dirty) {
      const normalized = normalizeCustomReportLibraryConfig(savedLibrary);
      setLibrary(normalized);
      setSelectedReportId((prev) =>
        normalized.reports.some((r) => r.id === prev)
          ? prev
          : normalized.reports[0]?.id || ''
      );
    }
  }, [savedLibrary, dirty]);

  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-report-template');
      document.body.classList.remove('printing-official-doc-inline');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-report-template');
      document.body.classList.remove('printing-official-doc-inline');
    };
  }, []);

  const [selectedReportId, setSelectedReportId] = useState<string>(
    () => library.reports[0]?.id || ''
  );
  const [mode, setMode] = useState<'preview' | 'edit'>('preview');
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // New report creator modal inline
  const [showNewDialog, setShowNewDialog] = useState(false);
  const [newReportName, setNewReportName] = useState('');
  const [newReportPreset, setNewReportPreset] = useState<
    'executive_part1' | 'municipality_comparison' | 'blank'
  >('executive_part1');

  // 1-Click Part 1 Formula Helper state (for formula_box & custom_table)
  const [helperQuestionId, setHelperQuestionId] = useState<string>('');
  const [helperOptionVal, setHelperOptionVal] = useState<string>('');
  const [helperGender, setHelperGender] = useState<'both' | 'male' | 'female'>('both');
  const [helperMuniName, setHelperMuniName] = useState<string>('');

  const activeRecord: CustomReportTemplateRecord = useMemo(() => {
    return (
      library.reports.find((r) => r.id === selectedReportId) ||
      library.reports[0] ||
      createStarterCustomReportRecord('Custom PMOC Report', 'executive_part1')
    );
  }, [library.reports, selectedReportId]);

  const activeTemplate = activeRecord.template;
  const safePageIndex = Math.min(activePageIndex, Math.max(0, activeTemplate.pages.length - 1));
  const activePage = activeTemplate.pages[safePageIndex] || activeTemplate.pages[0];

  const selectedBlock = useMemo(() => {
    if (!selectedBlockId || !activePage) return null;
    return activePage.blocks.find((b) => b.id === selectedBlockId) || null;
  }, [selectedBlockId, activePage]);

  // Compute live period data
  const periodInfo = useMemo(
    () =>
      resolvePeriodRange(
        periodMode,
        monthValue,
        yearValue,
        1,
        customStart,
        customEnd,
        semesterValue
      ),
    [periodMode, monthValue, yearValue, customStart, customEnd, semesterValue]
  );

  const reportData = useMemo(
    () =>
      buildOfficialPMOCReport({
        municipalities: scopedMunicipalities,
        allMunicipalities,
        couples,
        sessions,
        counselors,
        counselorLendings,
        startDateIso: periodInfo.startDateIso,
        endDateIso: periodInfo.endDateIso,
        periodLabel: periodInfo.periodLabel,
        periodMode,
        scopeLevel,
        scopeTitle,
        preparedByName,
        preparedByRole,
        isSandboxMode,
        formFields,
        forms,
      }),
    [
      scopedMunicipalities,
      allMunicipalities,
      couples,
      sessions,
      counselors,
      counselorLendings,
      periodInfo,
      periodMode,
      scopeLevel,
      scopeTitle,
      preparedByName,
      preparedByRole,
      isSandboxMode,
      formFields,
      forms,
    ]
  );

  const part1Questions = useMemo(() => reportData.part1Fields || [], [reportData.part1Fields]);
  const tokenCtx = useMemo(
    () => buildReportTokenContext(reportData, { reportTitle: activeTemplate.name }),
    [reportData, activeTemplate.name]
  );

  useEffect(() => {
    if (!helperQuestionId && part1Questions.length > 0) {
      setHelperQuestionId(part1Questions[0].id);
    }
  }, [helperQuestionId, part1Questions]);

  useEffect(() => {
    if (!helperMuniName && scopedMunicipalities.length > 0) {
      setHelperMuniName(scopedMunicipalities[0].name);
    }
  }, [helperMuniName, scopedMunicipalities]);

  const helperField = useMemo(
    () => part1Questions.find((q) => q.id === helperQuestionId) || null,
    [part1Questions, helperQuestionId]
  );
  const helperOptions = useMemo(() => getPart1QuestionOptionChoices(helperField), [helperField]);

  const updateActiveTemplate = (updater: (tpl: ConsolidatedReportTemplate) => ConsolidatedReportTemplate) => {
    setDirty(true);
    setLibrary((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      reports: prev.reports.map((rec) =>
        rec.id === activeRecord.id
          ? {
              ...rec,
              updatedAt: new Date().toISOString(),
              template: updater(rec.template),
            }
          : rec
      ),
    }));
  };

  const handleUpdateBlock = (blockId: string, patch: Partial<ReportCanvasBlock>) => {
    updateActiveTemplate((tpl) => ({
      ...tpl,
      pages: tpl.pages.map((p, idx) =>
        idx !== safePageIndex
          ? p
          : {
              ...p,
              blocks: p.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
            }
      ),
    }));
  };

  const handleAddBlock = (
    kind: ReportCanvasBlockKind,
    dropPos?: { xPct: number; yPct: number }
  ) => {
    const id = `blk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const firstQ = part1Questions[0];
    const base: ReportCanvasBlock = {
      id,
      kind,
      label: 'New Block',
      xPct: 8,
      yPct: 16,
      wPct: 42,
      hPct: 24,
      zIndex: 20,
      visible: true,
    };

    let created: ReportCanvasBlock = base;
    if (kind === 'part1_question_table') {
      created = {
        ...base,
        label: firstQ ? firstQ.label : 'Part 1 Question Table',
        part1QuestionId: firstQ?.id || '',
        part1QuestionLabel: firstQ?.label || 'Part 1 Question Breakdown',
        wPct: 46,
        hPct: 28,
        tableCompact: true,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
        tableFontSizePt: 8,
      };
    } else if (kind === 'municipality_breakdown_table') {
      created = {
        ...base,
        label: 'Municipality Comparison Table',
        municipalityMetricMode: 'couples',
        wPct: 48,
        hPct: 34,
        tableCompact: true,
        tableHeaderBg: '#1e3a8a',
        tableHeaderColor: '#ffffff',
        tableFontSizePt: 8,
      };
    } else if (kind === 'formula_box') {
      created = {
        ...base,
        label: 'Auto-Computed KPI',
        wPct: 24,
        hPct: 11,
        formulaTitle: 'Computed Metric',
        formulaExpression: '={{qualified_couples}}',
        formulaDecimals: 0,
        formulaSubtext: '{{period_label}}',
        bgColor: '#f0fdfa',
        borderColor: '#0d9488',
        borderWidthPx: 1,
        borderRadiusPx: 8,
        color: '#0f766e',
        fontSizePt: 15,
      };
    } else if (kind === 'crosstab_table') {
      created = {
        ...base,
        label: 'Civil Status Crosstab',
        tableSourceId: 'crosstab:civil_status',
        wPct: 46,
        hPct: 26,
        tableCompact: true,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
        tableFontSizePt: 8,
      };
    } else if (kind === 'indicator_table') {
      created = {
        ...base,
        label: 'Part 1 Indicator Counts',
        tableSourceId: 'counts:couple_household',
        wPct: 46,
        hPct: 26,
        tableCompact: true,
        tableHeaderBg: '#0f766e',
        tableHeaderColor: '#ffffff',
        tableFontSizePt: 8,
      };
    } else if (kind === 'custom_table') {
      created = {
        ...base,
        label: 'Custom Formula Grid',
        wPct: 50,
        hPct: 24,
        tableHeaderBg: '#334155',
        tableHeaderColor: '#ffffff',
        tableFontSizePt: 8,
        customColumns: ['Metric / Indicator', 'Value', '% of Couples'],
        customRows: [
          [
            { text: 'Qualified Couples', align: 'left' },
            { text: '={{qualified_couples}}', align: 'right', bold: true },
            { text: '100%', align: 'right' },
          ],
          [
            { text: 'Currently Living-In', align: 'left' },
            { text: '={{living_in_yes}}', align: 'right', bold: true },
            { text: '=PCT({{living_in_yes}}, {{qualified_couples}})', align: 'right' },
          ],
        ],
      };
    } else if (kind === 'text') {
      created = {
        ...base,
        label: 'Text / Header',
        wPct: 60,
        hPct: 7,
        text: '{{scope_title}} — {{period_label}}',
        fontFamily: 'sans',
        fontSizePt: 11,
        fontWeight: 'bold',
        color: '#0f172a',
      };
    } else if (kind === 'logo') {
      created = {
        ...base,
        label: 'Official Seal',
        wPct: 11,
        hPct: 11,
        logoSource: 'dynamic_scope',
      };
    } else if (kind === 'divider') {
      created = {
        ...base,
        label: 'Divider Line',
        wPct: 90,
        hPct: 0.4,
        bgColor: '#0f172a',
      };
    }

    if (dropPos) {
      const targetX = Math.max(0, Math.min(100 - created.wPct, dropPos.xPct - created.wPct / 2));
      const targetY = Math.max(0, Math.min(100 - created.hPct, dropPos.yPct - created.hPct / 2));
      created = {
        ...created,
        xPct: Number(targetX.toFixed(1)),
        yPct: Number(targetY.toFixed(1)),
      };
    }

    updateActiveTemplate((tpl) => ({
      ...tpl,
      pages: tpl.pages.map((p, idx) =>
        idx !== safePageIndex ? p : { ...p, blocks: [...p.blocks, created] }
      ),
    }));
    setSelectedBlockId(id);
  };

  const handleDeleteBlock = (blockId: string) => {
    updateActiveTemplate((tpl) => ({
      ...tpl,
      pages: tpl.pages.map((p, idx) =>
        idx !== safePageIndex ? p : { ...p, blocks: p.blocks.filter((b) => b.id !== blockId) }
      ),
    }));
    if (selectedBlockId === blockId) setSelectedBlockId(null);
  };

  const handleDuplicateBlock = (blk: ReportCanvasBlock) => {
    const copyId = `blk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const clone: ReportCanvasBlock = {
      ...JSON.parse(JSON.stringify(blk)),
      id: copyId,
      label: `${blk.label} (Copy)`,
      xPct: Math.min(88, blk.xPct + 3),
      yPct: Math.min(88, blk.yPct + 3),
    };
    updateActiveTemplate((tpl) => ({
      ...tpl,
      pages: tpl.pages.map((p, idx) =>
        idx !== safePageIndex ? p : { ...p, blocks: [...p.blocks, clone] }
      ),
    }));
    setSelectedBlockId(copyId);
  };

  const handleAddPage = () => {
    const nextNum = activeTemplate.pages.length + 1;
    updateActiveTemplate((tpl) => ({
      ...tpl,
      pages: [
        ...tpl.pages,
        {
          id: `page_${Date.now()}`,
          title: `Page ${nextNum} — Continuation`,
          blocks: [],
        },
      ],
    }));
    setActivePageIndex(nextNum - 1);
    setSelectedBlockId(null);
  };

  const handleDeletePage = () => {
    if (activeTemplate.pages.length <= 1) return;
    updateActiveTemplate((tpl) => ({
      ...tpl,
      pages: tpl.pages.filter((_, idx) => idx !== safePageIndex),
    }));
    setActivePageIndex(Math.max(0, safePageIndex - 1));
    setSelectedBlockId(null);
  };

  const handleCreateNewReport = async () => {
    const title = newReportName.trim() || `Custom PMOC Report ${library.reports.length + 1}`;
    const rec = createStarterCustomReportRecord(title, newReportPreset, preparedByName);
    const nextLib: CustomReportLibraryConfig = {
      ...library,
      updatedAt: new Date().toISOString(),
      reports: [...library.reports, rec],
    };
    const firstTitleBlock =
      rec.template.pages[0]?.blocks.find(
        (b) => b.kind === 'text' && (b.id === 'blk_title' || b.id === 'blk_hdr' || b.id === 'p1_letterhead')
      ) || rec.template.pages[0]?.blocks[0];

    setLibrary(nextLib);
    setSelectedReportId(rec.id);
    setActivePageIndex(0);
    setSelectedBlockId(firstTitleBlock?.id || null);
    setMode('edit');
    setShowNewDialog(false);
    setNewReportName('');

    // Auto-save immediately so switching tabs or refreshing never loses the newly created custom report
    setSaving(true);
    setFeedback(null);
    const res = await onSaveLibrary(nextLib);
    setSaving(false);
    if (!res.success) {
      setDirty(true);
      setFeedback({
        type: 'err',
        text: `Created "${title}" locally, but cloud save failed: ${res.error || 'Try clicking Save Formats.'}`,
      });
    } else {
      setDirty(false);
      setFeedback({
        type: 'ok',
        text: `Created & saved "${title}"! Your title is live on Page 1 — drag blocks onto the grid or edit text directly.`,
      });
    }
  };

  const handleDuplicateReport = async () => {
    const nowIso = new Date().toISOString();
    const copyId = `custom_rpt_${Date.now()}`;
    const cloned: CustomReportTemplateRecord = {
      ...JSON.parse(JSON.stringify(activeRecord)),
      id: copyId,
      createdAt: nowIso,
      updatedAt: nowIso,
      template: {
        ...JSON.parse(JSON.stringify(activeRecord.template)),
        name: `${activeRecord.template.name} (Copy)`,
        updatedAt: nowIso,
      },
    };
    const nextLib: CustomReportLibraryConfig = {
      ...library,
      updatedAt: nowIso,
      reports: [...library.reports, cloned],
    };
    setLibrary(nextLib);
    setSelectedReportId(copyId);
    setActivePageIndex(0);
    setSelectedBlockId(null);
    setMode('edit');

    setSaving(true);
    setFeedback(null);
    const res = await onSaveLibrary(nextLib);
    setSaving(false);
    if (!res.success) {
      setDirty(true);
      setFeedback({
        type: 'err',
        text: `Duplicated locally, but cloud save failed: ${res.error || 'Click Save Formats.'}`,
      });
    } else {
      setDirty(false);
      setFeedback({
        type: 'ok',
        text: `Duplicated & saved "${cloned.template.name}" globally!`,
      });
    }
  };

  const handleDeleteReport = async () => {
    if (library.reports.length <= 1) return;
    const removedTitle = activeRecord.template.name;
    const remaining = library.reports.filter((r) => r.id !== activeRecord.id);
    const nextLib: CustomReportLibraryConfig = {
      ...library,
      updatedAt: new Date().toISOString(),
      reports: remaining,
    };
    setLibrary(nextLib);
    setSelectedReportId(remaining[0].id);
    setActivePageIndex(0);
    setSelectedBlockId(null);

    setSaving(true);
    setFeedback(null);
    const res = await onSaveLibrary(nextLib);
    setSaving(false);
    if (!res.success) {
      setDirty(true);
      setFeedback({
        type: 'err',
        text: `Removed "${removedTitle}" locally, but cloud save failed: ${res.error || 'Click Save Formats.'}`,
      });
    } else {
      setDirty(false);
      setFeedback({
        type: 'ok',
        text: `Deleted "${removedTitle}" and synced remaining ${remaining.length} custom report${remaining.length === 1 ? '' : 's'}.`,
      });
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setFeedback(null);
    const res = await onSaveLibrary(library);
    setSaving(false);
    if (!res.success) {
      setFeedback({ type: 'err', text: res.error || 'Could not save custom reports.' });
    } else {
      setDirty(false);
      setFeedback({
        type: 'ok',
        text: `Saved ${library.reports.length} Custom Report format${library.reports.length > 1 ? 's' : ''} globally for all offices!`,
      });
    }
  };

  const appendToSelectedFormula = (snippet: string) => {
    if (!selectedBlock || selectedBlock.kind !== 'formula_box') return;
    const cur = selectedBlock.formulaExpression || '';
    const next = !cur || cur === '={{qualified_couples}}' ? `=${snippet}` : `${cur} + ${snippet}`;
    handleUpdateBlock(selectedBlock.id, { formulaExpression: next });
  };

  const updateCustomCell = (rIdx: number, cIdx: number, patch: Partial<ReportCustomTableCell>) => {
    if (!selectedBlock || selectedBlock.kind !== 'custom_table') return;
    const rows = (selectedBlock.customRows || []).map((row, ri) =>
      ri !== rIdx
        ? row
        : row.map((cell, ci) => (ci !== cIdx ? cell : { ...cell, ...patch }))
    );
    handleUpdateBlock(selectedBlock.id, { customRows: rows });
  };

  const singleMuni = scopedMunicipalities.length === 1 ? scopedMunicipalities[0] : null;
  const yearChoices = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1];

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Custom Report Picker, Period Selector (Month / Semi-Annual / Yearly), Print PDF & Excel */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
              <PenTool className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <span>Custom Formatted Reports &amp; Formula Builder</span>
                {dirty && isSuperAdmin && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold">
                    Unsaved Changes
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500">
                {isSuperAdmin
                  ? 'Drag & resize Part 1 tables, Municipality comparisons, and live auto-computed formula boxes.'
                  : 'Super Admin-published custom reports auto-computed for your scope and period.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && (
              <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setMode('preview')}
                  className={`px-2.5 py-1.5 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                    mode === 'preview' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Live Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('edit')}
                  className={`px-2.5 py-1.5 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                    mode === 'edit' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Format &amp; Formulas</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => downloadCustomReportXlsx(activeTemplate, reportData)}
              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('preview');
                document.body.classList.add('printing-report-template');
                document.body.classList.add('printing-official-doc-inline');
                window.setTimeout(() => window.print(), 140);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>

            {isSuperAdmin && (
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveAll}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save Formats</span>
              </button>
            )}
          </div>
        </div>

        {/* Saved Custom Report Selector + Super Admin Library Actions */}
        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-700 flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-indigo-600" />
              <span>Saved Report:</span>
            </span>
            <select
              value={activeRecord.id}
              onChange={(e) => {
                setSelectedReportId(e.target.value);
                setActivePageIndex(0);
                setSelectedBlockId(null);
              }}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-semibold max-w-[280px]"
            >
              {library.reports.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.template.name} ({r.template.pages.length}p)
                </option>
              ))}
            </select>

            {isSuperAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setShowNewDialog((v) => !v)}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Report</span>
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateReport}
                  className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Duplicate</span>
                </button>
                {library.reports.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDeleteReport}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}
              </>
            )}
          </div>

          {!isSuperAdmin && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <Shield className="w-3.5 h-3.5 text-slate-400" />
              <span>Layouts managed by Super Admin · Auto-computed for {scopeTitle}</span>
            </span>
          )}
        </div>

        {/* New Report Inline Creation Bar */}
        {isSuperAdmin && showNewDialog && (
          <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-wrap items-end gap-3 text-xs">
            <div className="flex-1 min-w-[200px]">
              <label className="block font-bold text-indigo-950 mb-1">New Custom Report Name</label>
              <input
                type="text"
                autoFocus
                value={newReportName}
                onChange={(e) => setNewReportName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleCreateNewReport();
                  }
                }}
                placeholder="e.g., POPCOM Semi-Annual Custom Brief"
                className="w-full px-3 py-1.5 border border-indigo-300 rounded-lg bg-white text-slate-900"
              />
            </div>
            <div>
              <label className="block font-bold text-indigo-950 mb-1">Starter Layout</label>
              <select
                value={newReportPreset}
                onChange={(e) => setNewReportPreset(e.target.value as any)}
                className="px-3 py-1.5 border border-indigo-300 rounded-lg bg-white text-slate-900"
              >
                <option value="executive_part1">Executive &amp; Part 1 Crosstabs (3 Pages)</option>
                <option value="municipality_comparison">Municipality Comparison &amp; Formulas (Landscape)</option>
                <option value="blank">Blank Canvas (Start from Scratch)</option>
              </select>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleCreateNewReport()}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold cursor-pointer"
            >
              {saving ? 'Creating...' : 'Create & Edit'}
            </button>
            <button
              type="button"
              onClick={() => setShowNewDialog(false)}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Scope & Period Bar: Monthly / Semi-Annual (H1/H2) / Yearly / Custom */}
        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          {scopeControls && <div>{scopeControls}</div>}

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 font-bold">
              {(
                [
                  { id: 'monthly' as const, label: 'Monthly' },
                  { id: 'semi_annual' as const, label: 'Semi-Annual' },
                  { id: 'annual' as const, label: 'Yearly' },
                  { id: 'custom' as const, label: 'Custom' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriodMode(p.id)}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                    periodMode === p.id ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {periodMode === 'monthly' && (
              <input
                type="month"
                value={monthValue}
                onChange={(e) => setMonthValue(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-mono-tabular"
              />
            )}

            {periodMode === 'semi_annual' && (
              <>
                <select
                  value={semesterValue}
                  onChange={(e) => setSemesterValue(Number(e.target.value) as 1 | 2)}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-medium"
                >
                  <option value={1}>1st Semester (Jan – Jun)</option>
                  <option value={2}>2nd Semester (Jul – Dec)</option>
                </select>
                <select
                  value={yearValue}
                  onChange={(e) => setYearValue(Number(e.target.value))}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-mono-tabular"
                >
                  {yearChoices.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </>
            )}

            {periodMode === 'annual' && (
              <select
                value={yearValue}
                onChange={(e) => setYearValue(Number(e.target.value))}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-mono-tabular"
              >
                {yearChoices.map((y) => (
                  <option key={y} value={y}>Whole Year {y}</option>
                ))}
              </select>
            )}

            {periodMode === 'custom' && (
              <div className="flex items-center gap-1.5">
                <DateInputMmDdYyyy
                  value={customStart}
                  onChange={setCustomStart}
                  className="w-32 px-2 py-1 border border-slate-300 rounded-lg bg-white text-slate-900 font-mono-tabular"
                />
                <span className="text-slate-400">to</span>
                <DateInputMmDdYyyy
                  value={customEnd}
                  onChange={setCustomEnd}
                  className="w-32 px-2 py-1 border border-slate-300 rounded-lg bg-white text-slate-900 font-mono-tabular"
                />
              </div>
            )}
          </div>
        </div>

        {feedback && (
          <div
            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      {/* DESIGN / FORMAT MODE (SUPER ADMIN ONLY) */}
      {isSuperAdmin && mode === 'edit' ? (
        <div className="no-print grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* LEFT RAIL: Page Settings + Block Palette */}
          <div className="xl:col-span-3 bg-white border border-slate-200 rounded-2xl p-3.5 space-y-4 text-xs">
            <div className="space-y-2 pb-3 border-b border-slate-200">
              <p className="font-bold text-slate-900 uppercase text-[10.5px] tracking-wider">
                Report Name &amp; Paper
              </p>
              <input
                type="text"
                value={activeTemplate.name}
                onChange={(e) =>
                  updateActiveTemplate((tpl) => ({ ...tpl, name: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-semibold"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={activeTemplate.paperSize}
                  onChange={(e) =>
                    updateActiveTemplate((tpl) => ({
                      ...tpl,
                      paperSize: e.target.value as CertificatePaperSize,
                    }))
                  }
                  className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 text-[11px]"
                >
                  {PAPER_OPTIONS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
                <select
                  value={activeTemplate.orientation}
                  onChange={(e) =>
                    updateActiveTemplate((tpl) => ({
                      ...tpl,
                      orientation: e.target.value as CertificateOrientation,
                    }))
                  }
                  className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 text-[11px]"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
            </div>

            {/* Page Switcher */}
            <div className="space-y-2 pb-3 border-b border-slate-200">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 uppercase text-[10.5px] tracking-wider flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-indigo-600" />
                  Pages ({activeTemplate.pages.length})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleAddPage}
                    className="px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold cursor-pointer"
                  >
                    + Page
                  </button>
                  {activeTemplate.pages.length > 1 && (
                    <button
                      type="button"
                      onClick={handleDeletePage}
                      className="px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer"
                    >
                      Del
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {activeTemplate.pages.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setActivePageIndex(idx);
                      setSelectedBlockId(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${
                      idx === safePageIndex
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Page {idx + 1}
                  </button>
                ))}
              </div>
            </div>

            {/* Draggable Block Palette (Drag directly onto paper grid OR click to add) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <p className="font-bold text-slate-900 uppercase text-[10.5px] tracking-wider">
                  Drag Onto Grid (or Click)
                </p>
                <span className="text-[10px] font-semibold text-indigo-700">Freeform</span>
              </div>
              {(
                [
                  {
                    kind: 'part1_question_table' as ReportCanvasBlockKind,
                    label: 'Part 1 Question Table',
                    cls: 'bg-teal-50 hover:bg-teal-100 border-teal-200 text-teal-950 font-bold',
                    Icon: Sparkles,
                    iconCls: 'text-teal-700',
                  },
                  {
                    kind: 'municipality_breakdown_table' as ReportCanvasBlockKind,
                    label: 'Municipality Table',
                    cls: 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-950 font-bold',
                    Icon: Building2,
                    iconCls: 'text-blue-700',
                  },
                  {
                    kind: 'formula_box' as ReportCanvasBlockKind,
                    label: 'Auto-Formula KPI Box',
                    cls: 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-950 font-bold',
                    Icon: Calculator,
                    iconCls: 'text-amber-700',
                  },
                  {
                    kind: 'crosstab_table' as ReportCanvasBlockKind,
                    label: 'Part 1 Standard Crosstab',
                    cls: 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800 font-semibold',
                    Icon: Table2,
                    iconCls: 'text-slate-600',
                  },
                  {
                    kind: 'indicator_table' as ReportCanvasBlockKind,
                    label: 'Part 1 Counts / Summary',
                    cls: 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800 font-semibold',
                    Icon: Table2,
                    iconCls: 'text-slate-600',
                  },
                  {
                    kind: 'custom_table' as ReportCanvasBlockKind,
                    label: 'Custom Formula Grid',
                    cls: 'bg-indigo-50/70 hover:bg-indigo-100 border-indigo-200 text-indigo-950 font-bold',
                    Icon: Calculator,
                    iconCls: 'text-indigo-600',
                  },
                ] as const
              ).map(({ kind, label, cls, Icon, iconCls }) => (
                <button
                  key={kind}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-iupod-report-block', `report-block:${kind}`);
                    e.dataTransfer.setData('text/plain', `report-block:${kind}`);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={() => handleAddBlock(kind)}
                  title="Drag directly onto any position on the report grid, or click to add"
                  className={`w-full px-2.5 py-2 rounded-xl border flex items-center gap-2 cursor-grab active:cursor-grabbing text-left transition ${cls}`}
                >
                  <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <Icon className={`w-4 h-4 shrink-0 ${iconCls}`} />
                  <span className="truncate">{label}</span>
                </button>
              ))}
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {(
                  [
                    { kind: 'text' as ReportCanvasBlockKind, label: 'Text', Icon: Type },
                    { kind: 'logo' as ReportCanvasBlockKind, label: 'Seal', Icon: Shield },
                    { kind: 'divider' as ReportCanvasBlockKind, label: 'Line', Icon: Minus },
                  ] as const
                ).map(({ kind, label, Icon }) => (
                  <button
                    key={kind}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-iupod-report-block', `report-block:${kind}`);
                      e.dataTransfer.setData('text/plain', `report-block:${kind}`);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => handleAddBlock(kind)}
                    title={`Drag ${label} onto the report grid or click to add`}
                    className="px-2 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold flex items-center justify-center gap-1 cursor-grab active:cursor-grabbing"
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <p className="text-[10.5px] text-slate-500 leading-snug pt-1">
                Tip: Drag any block straight onto the grid, double-click Text on the paper to edit inline, or use arrow keys to nudge.
              </p>
            </div>
          </div>

          {/* CENTER: Interactive Drag & Resize Canvas (Certificate-Style Format Grid) */}
          <div className="xl:col-span-6 bg-slate-100 border border-slate-200 rounded-2xl p-3 overflow-x-auto">
            <ReportTemplateCanvas
              template={activeTemplate}
              report={reportData}
              singleMunicipality={singleMuni}
              activePageIndex={safePageIndex}
              readOnly={false}
              selectedBlockId={selectedBlockId}
              onSelectBlock={setSelectedBlockId}
              onUpdateBlock={handleUpdateBlock}
              onDropNewBlock={(kind, xPct, yPct) => handleAddBlock(kind, { xPct, yPct })}
            />
          </div>

          {/* RIGHT RAIL: Selected Block Inspector (Part 1 Question Picker + Live Formula Helper) */}
          <div className="xl:col-span-3 bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3 text-xs max-h-[82vh] overflow-y-auto">
            {!selectedBlock ? (
              <div className="py-10 text-center text-slate-400 space-y-1">
                <p className="font-bold text-slate-600">Select a Block on the Canvas</p>
                <p className="text-[11px]">
                  Click any table, KPI box, or header to move, resize, bind Part 1 questions, or edit formulas.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <span className="font-bold text-slate-900 truncate">{selectedBlock.label}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDuplicateBlock(selectedBlock)}
                      title="Duplicate block"
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteBlock(selectedBlock.id)}
                      title="Delete block"
                      className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* TEXT BLOCK EDITOR — placed FIRST when a Text block is selected so editing visible title/text is unmistakable */}
                {selectedBlock.kind === 'text' && (
                  <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200 space-y-2">
                    <label className="block font-bold text-sky-950 text-[11px]">
                      Visible Text on Paper (supports {'{{report_title}}'}, {'{{tokens}}'} &amp; {'{{=formula}}'})
                    </label>
                    <textarea
                      rows={4}
                      value={selectedBlock.text || ''}
                      onChange={(e) => handleUpdateBlock(selectedBlock.id, { text: e.target.value })}
                      placeholder="Type the heading or text you want displayed on the paper..."
                      className="w-full px-2.5 py-1.5 border border-sky-300 rounded-lg bg-white text-slate-900 text-xs"
                    />
                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500">Size (pt)</label>
                        <input
                          type="number"
                          min={7}
                          max={28}
                          value={selectedBlock.fontSizePt || 11}
                          onChange={(e) =>
                            handleUpdateBlock(selectedBlock.id, {
                              fontSizePt: Number(e.target.value) || 11,
                            })
                          }
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-[11px] font-mono-tabular"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500">Align</label>
                        <select
                          value={selectedBlock.textAlign || 'left'}
                          onChange={(e) =>
                            handleUpdateBlock(selectedBlock.id, {
                              textAlign: e.target.value as 'left' | 'center' | 'right',
                            })
                          }
                          className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white text-[11px]"
                        >
                          <option value="left">Left</option>
                          <option value="center">Center</option>
                          <option value="right">Right</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500">Color</label>
                        <input
                          type="color"
                          value={selectedBlock.color || '#0f172a'}
                          onChange={(e) =>
                            handleUpdateBlock(selectedBlock.id, { color: e.target.value })
                          }
                          className="w-full h-7 rounded border border-slate-300 cursor-pointer"
                        />
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedBlock.fontWeight === 'bold'}
                        onChange={(e) =>
                          handleUpdateBlock(selectedBlock.id, {
                            fontWeight: e.target.checked ? 'bold' : 'normal',
                          })
                        }
                        className="accent-indigo-600"
                      />
                      <span>Bold Text</span>
                    </label>
                  </div>
                )}

                {/* Block Layer Label (Internal Inspector Name) */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {selectedBlock.kind === 'text' ? 'Layer Name (Internal Only)' : 'Block Title'}
                  </label>
                  <input
                    type="text"
                    value={selectedBlock.label}
                    onChange={(e) => handleUpdateBlock(selectedBlock.id, { label: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900"
                  />
                </div>

                {/* Position & Size (%) */}
                <div className="grid grid-cols-4 gap-1.5">
                  {(['xPct', 'yPct', 'wPct', 'hPct'] as const).map((k) => (
                    <div key={k}>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase">
                        {k.replace('Pct', '')} %
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={Number(selectedBlock[k].toFixed(1))}
                        onChange={(e) =>
                          handleUpdateBlock(selectedBlock.id, { [k]: Number(e.target.value) || 0 })
                        }
                        className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white text-slate-900 font-mono-tabular text-[11px]"
                      />
                    </div>
                  ))}
                </div>

                {/* PART 1 QUESTION TABLE BINDING */}
                {selectedBlock.kind === 'part1_question_table' && (
                  <div className="p-2.5 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2">
                    <p className="font-bold text-teal-950 text-[11px]">Bind Part 1 Question</p>
                    <select
                      value={selectedBlock.part1QuestionId || ''}
                      onChange={(e) => {
                        const q = part1Questions.find((f) => f.id === e.target.value);
                        handleUpdateBlock(selectedBlock.id, {
                          part1QuestionId: e.target.value,
                          part1QuestionLabel: q?.label || selectedBlock.label,
                          label: q?.label || selectedBlock.label,
                        });
                      }}
                      className="w-full px-2 py-1.5 border border-teal-300 rounded-lg bg-white text-slate-900 text-[11px]"
                    >
                      {part1Questions.map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* MUNICIPALITY BREAKDOWN TABLE BINDING */}
                {selectedBlock.kind === 'municipality_breakdown_table' && (
                  <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2">
                    <p className="font-bold text-blue-950 text-[11px]">Municipality Comparison Metric</p>
                    <select
                      value={selectedBlock.municipalityMetricMode || 'couples'}
                      onChange={(e) =>
                        handleUpdateBlock(selectedBlock.id, {
                          municipalityMetricMode: e.target.value as any,
                        })
                      }
                      className="w-full px-2 py-1.5 border border-blue-300 rounded-lg bg-white text-slate-900 text-[11px]"
                    >
                      <option value="couples">Qualified Couples Served</option>
                      <option value="individuals">Qualified Individuals Served</option>
                      <option value="living_in">Currently Living-In Couples</option>
                      <option value="dont_want_pregnancy">Brides Not Wanting Pregnancy</option>
                      <option value="pmo_certs">PMO Certificates Released</option>
                      <option value="pmc_certs">PMC Certificates Released</option>
                      <option value="part1_option">Any Part 1 Question + Answer Choice</option>
                    </select>

                    {selectedBlock.municipalityMetricMode === 'part1_option' && (
                      <div className="space-y-1.5 pt-1">
                        <select
                          value={selectedBlock.part1QuestionId || part1Questions[0]?.id || ''}
                          onChange={(e) =>
                            handleUpdateBlock(selectedBlock.id, {
                              part1QuestionId: e.target.value,
                              municipalityOptionValue: '',
                            })
                          }
                          className="w-full px-2 py-1 border border-blue-300 rounded bg-white text-slate-900 text-[11px]"
                        >
                          {part1Questions.map((q) => (
                            <option key={q.id} value={q.id}>{q.label}</option>
                          ))}
                        </select>

                        {(() => {
                          const qObj = part1Questions.find(
                            (q) => q.id === (selectedBlock.part1QuestionId || part1Questions[0]?.id)
                          );
                          const opts = getPart1QuestionOptionChoices(qObj);
                          return opts.length > 0 ? (
                            <select
                              value={selectedBlock.municipalityOptionValue || ''}
                              onChange={(e) =>
                                handleUpdateBlock(selectedBlock.id, {
                                  municipalityOptionValue: e.target.value,
                                })
                              }
                              className="w-full px-2 py-1 border border-blue-300 rounded bg-white text-slate-900 text-[11px]"
                            >
                              <option value="">All Non-Empty Responses</option>
                              {opts.map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={selectedBlock.municipalityOptionValue || ''}
                              onChange={(e) =>
                                handleUpdateBlock(selectedBlock.id, {
                                  municipalityOptionValue: e.target.value,
                                })
                              }
                              placeholder="Answer keyword (blank = all)"
                              className="w-full px-2 py-1 border border-blue-300 rounded bg-white text-slate-900 text-[11px]"
                            />
                          );
                        })()}

                        <select
                          value={selectedBlock.municipalityGenderFilter || 'both'}
                          onChange={(e) =>
                            handleUpdateBlock(selectedBlock.id, {
                              municipalityGenderFilter: e.target.value as any,
                            })
                          }
                          className="w-full px-2 py-1 border border-blue-300 rounded bg-white text-slate-900 text-[11px]"
                        >
                          <option value="both">Both Male &amp; Female</option>
                          <option value="male">Male (Grooms) Only</option>
                          <option value="female">Female (Brides) Only</option>
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {/* BUILT-IN TABLE SOURCE */}
                {(selectedBlock.kind === 'crosstab_table' ||
                  selectedBlock.kind === 'indicator_table') && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Table Source</label>
                    <select
                      value={selectedBlock.tableSourceId || ''}
                      onChange={(e) =>
                        handleUpdateBlock(selectedBlock.id, { tableSourceId: e.target.value })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 text-[11px]"
                    >
                      {REPORT_TABLE_SOURCES.map((s) => (
                        <option key={s.id} value={s.id}>
                          [{s.category}] {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* FORMULA / KPI BOX INSPECTOR + 1-CLICK PART 1 FORMULA BUILDER */}
                {selectedBlock.kind === 'formula_box' && (
                  <div className="space-y-2.5">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">KPI Card Heading</label>
                      <input
                        type="text"
                        value={selectedBlock.formulaTitle || ''}
                        onChange={(e) =>
                          handleUpdateBlock(selectedBlock.id, { formulaTitle: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Formula Expression
                      </label>
                      <textarea
                        rows={3}
                        value={selectedBlock.formulaExpression || ''}
                        onChange={(e) =>
                          handleUpdateBlock(selectedBlock.id, { formulaExpression: e.target.value })
                        }
                        placeholder='=PCT(QCOUNT("q_civil_status","Single","both"), {{qualified_individuals}})'
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-slate-50 text-slate-900 font-mono text-[11px]"
                      />
                      <p className="text-[11px] font-bold text-emerald-700 mt-1">
                        Live Result:{' '}
                        {selectedBlock.formulaPrefix || ''}
                        {formatFormulaNumber(
                          evaluateNumericFormula(selectedBlock.formulaExpression || '0', tokenCtx, reportData)
                            .value,
                          selectedBlock.formulaDecimals ?? 0
                        )}
                        {selectedBlock.formulaSuffix || ''}
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500">Prefix</label>
                        <input
                          type="text"
                          value={selectedBlock.formulaPrefix || ''}
                          onChange={(e) =>
                            handleUpdateBlock(selectedBlock.id, { formulaPrefix: e.target.value })
                          }
                          placeholder="₱"
                          className="w-full px-2 py-1 border border-slate-300 rounded text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500">Suffix</label>
                        <input
                          type="text"
                          value={selectedBlock.formulaSuffix || ''}
                          onChange={(e) =>
                            handleUpdateBlock(selectedBlock.id, { formulaSuffix: e.target.value })
                          }
                          placeholder="%"
                          className="w-full px-2 py-1 border border-slate-300 rounded text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500">Decimals</label>
                        <input
                          type="number"
                          min={0}
                          max={3}
                          value={selectedBlock.formulaDecimals ?? 0}
                          onChange={(e) =>
                            handleUpdateBlock(selectedBlock.id, {
                              formulaDecimals: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full px-2 py-1 border border-slate-300 rounded text-[11px]"
                        />
                      </div>
                    </div>

                    {/* 1-Click Part 1 & Municipality Formula Builder */}
                    <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 space-y-2">
                      <p className="font-bold text-amber-950 text-[11px]">
                        1-Click Part 1 Formula Inserter
                      </p>
                      <select
                        value={helperQuestionId}
                        onChange={(e) => {
                          setHelperQuestionId(e.target.value);
                          setHelperOptionVal('');
                        }}
                        className="w-full px-2 py-1 border border-amber-300 rounded bg-white text-slate-900 text-[11px]"
                      >
                        {part1Questions.map((q) => (
                          <option key={q.id} value={q.id}>{q.label}</option>
                        ))}
                      </select>

                      {helperOptions.length > 0 ? (
                        <select
                          value={helperOptionVal}
                          onChange={(e) => setHelperOptionVal(e.target.value)}
                          className="w-full px-2 py-1 border border-amber-300 rounded bg-white text-slate-900 text-[11px]"
                        >
                          <option value="">All Responses (Non-Empty)</option>
                          {helperOptions.map((o) => (
                            <option key={o} value={o}>{o}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={helperOptionVal}
                          onChange={(e) => setHelperOptionVal(e.target.value)}
                          placeholder="Match text (optional)"
                          className="w-full px-2 py-1 border border-amber-300 rounded bg-white text-slate-900 text-[11px]"
                        />
                      )}

                      <div className="flex items-center gap-1">
                        <select
                          value={helperGender}
                          onChange={(e) => setHelperGender(e.target.value as any)}
                          className="flex-1 px-2 py-1 border border-amber-300 rounded bg-white text-slate-900 text-[11px]"
                        >
                          <option value="both">Both</option>
                          <option value="male">Male</option>
                          <option value="female">Female</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            appendToSelectedFormula(
                              `QCOUNT("${helperQuestionId}", "${helperOptionVal}", "${helperGender}")`
                            )
                          }
                          className="px-2 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10.5px] cursor-pointer"
                        >
                          + QCOUNT
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            appendToSelectedFormula(
                              `QPCT("${helperQuestionId}", "${helperOptionVal}", "${helperGender}")`
                            )
                          }
                          className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[10.5px] cursor-pointer"
                        >
                          + QPCT%
                        </button>
                      </div>

                      <div className="flex items-center gap-1 pt-1 border-t border-amber-200/70">
                        <select
                          value={helperMuniName}
                          onChange={(e) => setHelperMuniName(e.target.value)}
                          className="flex-1 px-2 py-1 border border-amber-300 rounded bg-white text-slate-900 text-[11px]"
                        >
                          {scopedMunicipalities.map((m) => (
                            <option key={m.id} value={m.name}>{m.name}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => appendToSelectedFormula(`MCOUNT("${helperMuniName}")`)}
                          className="px-2 py-1 rounded bg-teal-700 hover:bg-teal-800 text-white font-bold text-[10.5px] cursor-pointer"
                        >
                          + MCOUNT
                        </button>
                      </div>
                    </div>

                    {/* Quick Standard Token Chips */}
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold text-slate-500 uppercase">Quick Tokens</p>
                      <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                        {REPORT_MERGE_TOKENS.filter((t) => t.isNumeric).slice(0, 14).map((t) => (
                          <button
                            key={t.token}
                            type="button"
                            onClick={() => appendToSelectedFormula(t.token)}
                            className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-[10px] cursor-pointer"
                          >
                            {t.token}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* CUSTOM FORMULA GRID EDITOR */}
                {selectedBlock.kind === 'custom_table' && (
                  <div className="space-y-2 border-t border-slate-200 pt-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">Editable Cells (supports =...)</span>
                      <button
                        type="button"
                        onClick={() => {
                          const cols = selectedBlock.customColumns || ['Label', 'Value'];
                          handleUpdateBlock(selectedBlock.id, {
                            customRows: [
                              ...(selectedBlock.customRows || []),
                              cols.map((_, ci) => ({
                                text: ci === 0 ? 'New Row' : '=0',
                                align: ci === 0 ? 'left' : 'right',
                              })),
                            ],
                          });
                        }}
                        className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold cursor-pointer"
                      >
                        + Row
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {(selectedBlock.customRows || []).map((row, ri) => (
                        <div key={ri} className="grid grid-cols-3 gap-1">
                          {row.map((cell, ci) => (
                            <input
                              key={ci}
                              type="text"
                              value={cell.text}
                              onChange={(e) => updateCustomCell(ri, ci, { text: e.target.value })}
                              className="px-1.5 py-1 border border-slate-300 rounded text-[10.5px] font-mono"
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* TEXT BLOCK EDITOR moved to top of inspector for immediate visibility */}

                {/* Shared Style Controls (Header Color / Font Size) */}
                {(selectedBlock.kind === 'part1_question_table' ||
                  selectedBlock.kind === 'municipality_breakdown_table' ||
                  selectedBlock.kind === 'crosstab_table' ||
                  selectedBlock.kind === 'indicator_table' ||
                  selectedBlock.kind === 'custom_table') && (
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500">Header Color</label>
                      <input
                        type="color"
                        value={selectedBlock.tableHeaderBg || '#0f172a'}
                        onChange={(e) =>
                          handleUpdateBlock(selectedBlock.id, { tableHeaderBg: e.target.value })
                        }
                        className="w-full h-7 rounded border border-slate-300 cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500">Font Size (pt)</label>
                      <input
                        type="number"
                        min={6}
                        max={14}
                        step={0.5}
                        value={selectedBlock.tableFontSizePt || 8}
                        onChange={(e) =>
                          handleUpdateBlock(selectedBlock.id, {
                            tableFontSizePt: Number(e.target.value) || 8,
                          })
                        }
                        className="w-full px-2 py-1 border border-slate-300 rounded text-[11px]"
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        /* LIVE MULTI-PAGE PREVIEW & PRINTABLE PDF OUTPUT */
        <div className="report-print-root bg-slate-100 border border-slate-200 rounded-2xl p-4 overflow-x-auto">
          <ReportTemplateCanvas
            template={activeTemplate}
            report={reportData}
            singleMunicipality={singleMuni}
            renderAllPages
            readOnly
          />
        </div>
      )}
    </div>
  );
};
