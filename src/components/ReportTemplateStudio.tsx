import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import type {
  CertificateFontFamily,
  CertificateOrientation,
  CertificatePaperSize,
  CertificateTextAlign,
  ConsolidatedReportTemplate,
  ReportCanvasBlock,
  ReportCustomTableCell,
  ReportTemplatePage,
} from '../types';
import {
  buildOfficialPMOCReport,
  resolvePeriodRange,
  type ReportPeriodMode,
} from '../utils/officialReportExport';
import {
  buildReportTokenContext,
  clampReportBlockGeometry,
  createDefaultConsolidatedReportTemplate,
  evaluateNumericFormula,
  formatFormulaNumber,
  REPORT_MERGE_TOKENS,
  REPORT_TABLE_SOURCES,
} from '../utils/reportTemplateEngine';
import {
  PAPER_SIZE_LIST,
  readAndCompressBackgroundFile,
} from '../utils/certificateLayout';
import { ReportTemplateCanvas } from './ReportTemplateCanvas';
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Calculator,
  Check,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  Grid,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Minus,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Table2,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
} from 'lucide-react';

type StudioInspectorTab = 'elements' | 'properties' | 'page';

function cloneTemplate(t: ConsolidatedReportTemplate): ConsolidatedReportTemplate {
  return JSON.parse(JSON.stringify(t));
}

export const ReportTemplateStudio: React.FC = () => {
  const {
    currentUser,
    municipalities,
    couples,
    sessions,
    counselors,
    counselorLendings,
    forms,
    activeForm,
    isEffectiveSandboxMode,
    consolidatedReportTemplate,
    saveConsolidatedReportTemplate,
  } = useIUPOD();

  const [workingTemplate, setWorkingTemplate] = useState<ConsolidatedReportTemplate>(() =>
    cloneTemplate(consolidatedReportTemplate || createDefaultConsolidatedReportTemplate())
  );
  const [historyPast, setHistoryPast] = useState<ConsolidatedReportTemplate[]>([]);
  const [historyFuture, setHistoryFuture] = useState<ConsolidatedReportTemplate[]>([]);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<StudioInspectorTab>('elements');
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [printingAll, setPrintingAll] = useState(false);
  const [bgUploading, setBgUploading] = useState(false);
  const [addTableSourceId, setAddTableSourceId] = useState<string>('crosstab:civil_status');
  const [tokenFilter, setTokenFilter] = useState<string>('');

  const bgInputRef = useRef<HTMLInputElement | null>(null);

  // Live preview data controls
  const now = new Date();
  const [previewScope, setPreviewScope] = useState<string>('province'); // 'province' | 'district:<name>' | 'muni:<id>'
  const [previewPeriodMode, setPreviewPeriodMode] = useState<ReportPeriodMode>('annual');
  const [previewMonth, setPreviewMonth] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  );
  const [previewYear, setPreviewYear] = useState(now.getFullYear());
  const [previewSemester, setPreviewSemester] = useState<1 | 2>(now.getMonth() < 6 ? 1 : 2);
  const [previewQuarter, setPreviewQuarter] = useState<1 | 2 | 3 | 4>(
    (Math.floor(now.getMonth() / 3) + 1) as 1 | 2 | 3 | 4
  );

  // Sync from remote if no unsaved edits
  useEffect(() => {
    if (!hasUnsaved && consolidatedReportTemplate) {
      setWorkingTemplate(cloneTemplate(consolidatedReportTemplate));
    }
  }, [consolidatedReportTemplate, hasUnsaved]);

  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintingAll(false);
      document.body.classList.remove('printing-report-template');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-report-template');
    };
  }, []);

  const districts = useMemo(() => {
    const s = new Set<string>();
    municipalities.forEach((m) => m.district && s.add(m.district));
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [municipalities]);

  const { previewMunis, previewScopeLevel, previewScopeTitle, previewSingleMuni } = useMemo(() => {
    if (previewScope.startsWith('muni:')) {
      const mId = previewScope.slice(5);
      const found = municipalities.find((m) => m.id === mId);
      if (found) {
        return {
          previewMunis: [found],
          previewScopeLevel: 'Municipality' as const,
          previewScopeTitle: found.name,
          previewSingleMuni: found,
        };
      }
    }
    if (previewScope.startsWith('district:')) {
      const dist = previewScope.slice(9);
      const list = municipalities.filter((m) => m.district === dist);
      return {
        previewMunis: list,
        previewScopeLevel: 'District' as const,
        previewScopeTitle: dist,
        previewSingleMuni: null,
      };
    }
    return {
      previewMunis: municipalities,
      previewScopeLevel: 'Province' as const,
      previewScopeTitle: 'Province of Iloilo',
      previewSingleMuni: null,
    };
  }, [previewScope, municipalities]);

  const previewPeriod = useMemo(
    () =>
      resolvePeriodRange(
        previewPeriodMode,
        previewMonth,
        previewYear,
        previewQuarter,
        `${previewYear}-01-01`,
        `${previewYear}-12-31`,
        previewSemester
      ),
    [previewPeriodMode, previewMonth, previewYear, previewQuarter, previewSemester]
  );

  const previewReport = useMemo(
    () =>
      buildOfficialPMOCReport({
        municipalities: previewMunis,
        allMunicipalities: municipalities,
        couples,
        sessions,
        counselors,
        counselorLendings,
        formFields: activeForm?.fields,
        forms,
        startDateIso: previewPeriod.startDateIso,
        endDateIso: previewPeriod.endDateIso,
        periodLabel: previewPeriod.periodLabel,
        periodMode: previewPeriodMode,
        scopeLevel: previewScopeLevel,
        scopeTitle: previewScopeTitle,
        preparedByName: currentUser?.name || 'Super Admin',
        preparedByRole: 'Super Admin',
        isSandboxMode: isEffectiveSandboxMode,
      }),
    [
      previewMunis,
      municipalities,
      couples,
      sessions,
      counselors,
      counselorLendings,
      activeForm,
      forms,
      previewPeriod,
      previewPeriodMode,
      previewScopeLevel,
      previewScopeTitle,
      currentUser?.name,
      isEffectiveSandboxMode,
    ]
  );

  const previewTokenCtx = useMemo(
    () => buildReportTokenContext(previewReport),
    [previewReport]
  );

  const safePageIdx = Math.min(activePageIndex, Math.max(0, workingTemplate.pages.length - 1));
  const currentPage: ReportTemplatePage = workingTemplate.pages[safePageIdx];
  const selectedBlock = useMemo(
    () => currentPage?.blocks.find((b) => b.id === selectedBlockId) || null,
    [currentPage, selectedBlockId]
  );

  const commitChange = (
    updater: (prev: ConsolidatedReportTemplate) => ConsolidatedReportTemplate,
    recordHistory = true
  ) => {
    setWorkingTemplate((prev) => {
      if (recordHistory) {
        setHistoryPast((past) => [...past.slice(-24), cloneTemplate(prev)]);
        setHistoryFuture([]);
      }
      setHasUnsaved(true);
      return updater(cloneTemplate(prev));
    });
  };

  const handleUndo = () => {
    if (historyPast.length === 0) return;
    const prev = historyPast[historyPast.length - 1];
    setHistoryPast((p) => p.slice(0, -1));
    setHistoryFuture((f) => [cloneTemplate(workingTemplate), ...f.slice(0, 24)]);
    setWorkingTemplate(prev);
    setHasUnsaved(true);
  };

  const handleRedo = () => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((p) => [...p.slice(-24), cloneTemplate(workingTemplate)]);
    setWorkingTemplate(next);
    setHasUnsaved(true);
  };

  const handleUpdateBlock = (
    blockId: string,
    patch: Partial<ReportCanvasBlock>,
    commitHistory = true
  ) => {
    commitChange((draft) => {
      const page = draft.pages[safePageIdx];
      if (!page) return draft;
      page.blocks = page.blocks.map((b) =>
        b.id === blockId ? clampReportBlockGeometry({ ...b, ...patch }) : b
      );
      return draft;
    }, commitHistory);
  };

  const addBlock = (newBlock: ReportCanvasBlock) => {
    commitChange((draft) => {
      const page = draft.pages[safePageIdx];
      if (!page) return draft;
      const maxZ = page.blocks.reduce((m, b) => Math.max(m, b.zIndex), 10);
      page.blocks.push(clampReportBlockGeometry({ ...newBlock, zIndex: maxZ + 1 }));
      return draft;
    });
    setSelectedBlockId(newBlock.id);
    setInspectorTab('properties');
  };

  const handleAddFormulaBox = () => {
    addBlock({
      id: `blk_formula_${Date.now()}`,
      kind: 'formula_box',
      label: 'Custom Computation Box',
      xPct: 10,
      yPct: 20,
      wPct: 24,
      hPct: 9,
      zIndex: 15,
      visible: true,
      formulaTitle: 'Living-In Rate',
      formulaExpression: '= PCT({{living_in_yes}}, {{qualified_couples}})',
      formulaSuffix: '%',
      formulaDecimals: 1,
      formulaSubtext: '{{living_in_yes}} of {{qualified_couples}} couples',
      color: '#0c4a6e',
      bgColor: '#f0f9ff',
      borderColor: '#7dd3fc',
      borderWidthPx: 1,
      borderRadiusPx: 8,
      fontSizePt: 15,
    });
  };

  const handleAddTextBox = () => {
    addBlock({
      id: `blk_text_${Date.now()}`,
      kind: 'text',
      label: 'Text / Name Box',
      xPct: 10,
      yPct: 15,
      wPct: 42,
      hPct: 8,
      zIndex: 15,
      visible: true,
      text: 'Prepared By: {{prepared_by}}\nPeriod: {{period_label}} · {{scope_title}}',
      fontFamily: 'sans',
      fontSizePt: 10,
      fontWeight: 'semibold',
      textAlign: 'left',
      color: '#0f172a',
      bgColor: '#ffffff',
      borderColor: '#cbd5e1',
      borderWidthPx: 1,
      borderRadiusPx: 6,
      paddingPx: 6,
    });
  };

  const handleAddBuiltinTable = () => {
    const meta = REPORT_TABLE_SOURCES.find((s) => s.id === addTableSourceId);
    if (!meta) return;
    addBlock({
      id: `blk_tbl_${Date.now()}`,
      kind: meta.kind,
      label: meta.label,
      xPct: 4,
      yPct: 18,
      wPct: 45,
      hPct: 30,
      zIndex: 12,
      visible: true,
      tableSourceId: meta.id,
      tableCompact: true,
      tableFontSizePt: 8,
      tableHeaderBg: '#0f172a',
      tableHeaderColor: '#ffffff',
    });
  };

  const handleAddCustomFormulaTable = () => {
    addBlock({
      id: `blk_grid_${Date.now()}`,
      kind: 'custom_table',
      label: 'Custom Summary & Computation Table',
      xPct: 4,
      yPct: 22,
      wPct: 60,
      hPct: 22,
      zIndex: 14,
      visible: true,
      tableFontSizePt: 8.5,
      tableHeaderBg: '#0f172a',
      tableHeaderColor: '#ffffff',
      customColumns: ['Indicator', 'Male', 'Female', 'Total / Formula'],
      customRows: [
        [
          { text: 'Single Applicants', align: 'left', bold: false },
          { text: '{{civil_single_male}}', align: 'right' },
          { text: '{{civil_single_female}}', align: 'right' },
          { text: '= {{civil_single_male}} + {{civil_single_female}}', align: 'right', bold: true },
        ],
        [
          { text: 'Living-In Couples (%)', align: 'left', bold: false },
          { text: '—', align: 'right' },
          { text: '—', align: 'right' },
          { text: '= ROUND(PCT({{living_in_yes}}, {{qualified_couples}}), 1)', align: 'right', bold: true },
        ],
      ],
    });
  };

  const handleAddLogo = () => {
    addBlock({
      id: `blk_logo_${Date.now()}`,
      kind: 'logo',
      label: 'Official Seal / Logo',
      xPct: 5,
      yPct: 3,
      wPct: 10,
      hPct: 8,
      zIndex: 15,
      visible: true,
      logoSource: 'dynamic_scope',
    });
  };

  const handleAddDivider = () => {
    addBlock({
      id: `blk_div_${Date.now()}`,
      kind: 'divider',
      label: 'Divider Line',
      xPct: 4,
      yPct: 14,
      wPct: 92,
      hPct: 0.4,
      zIndex: 10,
      visible: true,
      bgColor: '#0f172a',
    });
  };

  const handleDuplicateBlock = (blk: ReportCanvasBlock) => {
    const copy: ReportCanvasBlock = {
      ...JSON.parse(JSON.stringify(blk)),
      id: `blk_copy_${Date.now()}`,
      label: `${blk.label} (Copy)`,
      xPct: Math.min(90, blk.xPct + 2),
      yPct: Math.min(90, blk.yPct + 2),
    };
    addBlock(copy);
  };

  const handleDeleteBlock = (blockId: string) => {
    commitChange((draft) => {
      const page = draft.pages[safePageIdx];
      if (!page) return draft;
      page.blocks = page.blocks.filter((b) => b.id !== blockId);
      return draft;
    });
    if (selectedBlockId === blockId) setSelectedBlockId(null);
  };

  const handleAddPage = () => {
    const nextNum = workingTemplate.pages.length + 1;
    commitChange((draft) => {
      draft.pages.push({
        id: `page_${Date.now()}`,
        title: `Page ${nextNum}`,
        blocks: [
          {
            id: `p${nextNum}_hdr_${Date.now()}`,
            kind: 'text',
            label: `Page ${nextNum} Header`,
            xPct: 4,
            yPct: 2.5,
            wPct: 92,
            hPct: 4,
            zIndex: 10,
            visible: true,
            text: 'CONSOLIDATED PMOC REPORT — {{scope_title}} ({{period_label}})',
            fontFamily: 'sans',
            fontSizePt: 9.5,
            fontWeight: 'bold',
            color: '#0f172a',
            bgColor: '#f8fafc',
            borderColor: '#cbd5e1',
            borderWidthPx: 1,
            borderRadiusPx: 6,
            paddingPx: 6,
          },
        ],
      });
      return draft;
    });
    setActivePageIndex(workingTemplate.pages.length);
    setSelectedBlockId(null);
  };

  const handleDuplicatePage = () => {
    if (!currentPage) return;
    const dup: ReportTemplatePage = JSON.parse(JSON.stringify(currentPage));
    dup.id = `page_${Date.now()}`;
    dup.title = `${currentPage.title} (Copy)`;
    dup.blocks = dup.blocks.map((b, i) => ({ ...b, id: `blk_dup_${Date.now()}_${i}` }));
    commitChange((draft) => {
      draft.pages.splice(safePageIdx + 1, 0, dup);
      return draft;
    });
    setActivePageIndex(safePageIdx + 1);
    setSelectedBlockId(null);
  };

  const handleDeletePage = () => {
    if (workingTemplate.pages.length <= 1) return;
    commitChange((draft) => {
      draft.pages.splice(safePageIdx, 1);
      return draft;
    });
    setActivePageIndex(Math.max(0, safePageIdx - 1));
    setSelectedBlockId(null);
  };

  const handleMovePage = (dir: -1 | 1) => {
    const target = safePageIdx + dir;
    if (target < 0 || target >= workingTemplate.pages.length) return;
    commitChange((draft) => {
      const [item] = draft.pages.splice(safePageIdx, 1);
      draft.pages.splice(target, 0, item);
      return draft;
    });
    setActivePageIndex(target);
  };

  const handleBackgroundUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBgUploading(true);
    try {
      const dataUrl = await readAndCompressBackgroundFile(file);
      commitChange((draft) => {
        const page = draft.pages[safePageIdx];
        if (page) {
          page.backgroundImageUrl = dataUrl;
          page.backgroundOpacity = page.backgroundOpacity ?? 0.3;
        }
        return draft;
      });
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to read background image.' });
    } finally {
      setBgUploading(false);
    }
  };

  const handleSaveTemplate = async () => {
    setSaving(true);
    setNotice(null);
    const res = await saveConsolidatedReportTemplate(workingTemplate);
    setSaving(false);
    if (res.success) {
      setHasUnsaved(false);
      setNotice({
        type: 'ok',
        text: 'Official Consolidated Report Format saved globally! All Encoders, Supervisors, and Managers will print with this format.',
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Failed to save report format.' });
    }
  };

  const handleResetDefault = () => {
    const fresh = createDefaultConsolidatedReportTemplate();
    commitChange(() => fresh);
    setActivePageIndex(0);
    setSelectedBlockId(null);
    setNotice({
      type: 'ok',
      text: 'Loaded PPO Iloilo default 3-page layout. Click "Save Official Format" to apply globally.',
    });
  };

  const handlePrintPreviewPdf = () => {
    setPrintingAll(true);
    document.body.classList.add('printing-report-template');
    setTimeout(() => {
      window.print();
    }, 120);
  };

  const filteredTokens = useMemo(() => {
    const q = tokenFilter.trim().toLowerCase();
    if (!q) return REPORT_MERGE_TOKENS;
    return REPORT_MERGE_TOKENS.filter(
      (t) =>
        t.token.toLowerCase().includes(q) ||
        t.label.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
    );
  }, [tokenFilter]);

  const insertTokenIntoSelected = (token: string) => {
    if (!selectedBlock) return;
    if (selectedBlock.kind === 'formula_box') {
      const curr = selectedBlock.formulaExpression || '= ';
      handleUpdateBlock(selectedBlock.id, {
        formulaExpression: `${curr}${curr.endsWith(' ') || curr.endsWith('(') ? '' : ' '}${token}`,
      });
    } else if (selectedBlock.kind === 'text') {
      const curr = selectedBlock.text || '';
      handleUpdateBlock(selectedBlock.id, {
        text: `${curr}${curr.endsWith(' ') || curr.endsWith('\n') || !curr ? '' : ' '}${token}`,
      });
    }
  };

  // Custom Table Grid helpers
  const updateCustomCell = (
    blk: ReportCanvasBlock,
    rIdx: number,
    cIdx: number,
    patch: Partial<ReportCustomTableCell>
  ) => {
    const rows = (blk.customRows || []).map((row, ri) =>
      ri === rIdx
        ? row.map((cell, ci) => (ci === cIdx ? { ...cell, ...patch } : cell))
        : row
    );
    handleUpdateBlock(blk.id, { customRows: rows });
  };

  const addCustomRow = (blk: ReportCanvasBlock) => {
    const cols = blk.customColumns || ['Indicator', 'Value'];
    const newRow: ReportCustomTableCell[] = cols.map((_, ci) => ({
      text: ci === 0 ? 'New Row' : '0',
      align: ci === 0 ? 'left' : 'right',
    }));
    handleUpdateBlock(blk.id, { customRows: [...(blk.customRows || []), newRow] });
  };

  const removeCustomRow = (blk: ReportCanvasBlock, rIdx: number) => {
    handleUpdateBlock(blk.id, {
      customRows: (blk.customRows || []).filter((_, i) => i !== rIdx),
    });
  };

  const addCustomColumn = (blk: ReportCanvasBlock) => {
    const cols = [...(blk.customColumns || ['Indicator']), `Col ${(blk.customColumns?.length || 1) + 1}`];
    const rows = (blk.customRows || []).map((row) => [
      ...row,
      { text: '0', align: 'right' as const },
    ]);
    handleUpdateBlock(blk.id, { customColumns: cols, customRows: rows });
  };

  const removeCustomColumn = (blk: ReportCanvasBlock, cIdx: number) => {
    const cols = (blk.customColumns || []).filter((_, i) => i !== cIdx);
    if (cols.length === 0) return;
    const rows = (blk.customRows || []).map((row) => row.filter((_, i) => i !== cIdx));
    handleUpdateBlock(blk.id, { customColumns: cols, customRows: rows });
  };

  return (
    <div className="space-y-4">
      {/* Top Designer Action Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={workingTemplate.name}
                onChange={(e) =>
                  commitChange((d) => {
                    d.name = e.target.value;
                    return d;
                  })
                }
                className="text-base font-bold text-slate-900 bg-transparent border-b border-dashed border-slate-300 focus:border-sky-600 focus:outline-none px-1 py-0.5 min-w-[260px] max-w-full"
                aria-label="Report Template Name"
              />
              {hasUnsaved && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10.5px] font-semibold">
                  Unsaved changes
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Drag &amp; resize Part 1 crosstab tables, computed formula boxes, custom formula grids, logos, and signatories. Saved globally for Municipality, District &amp; Provincial PDF printing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={historyPast.length === 0}
              onClick={handleUndo}
              className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              title="Undo"
            >
              <Undo2 className="w-4 h-4 text-slate-700" />
            </button>
            <button
              type="button"
              disabled={historyFuture.length === 0}
              onClick={handleRedo}
              className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              title="Redo"
            >
              <Redo2 className="w-4 h-4 text-slate-700" />
            </button>
            <button
              type="button"
              onClick={handleResetDefault}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Default</span>
            </button>
            <button
              type="button"
              onClick={handlePrintPreviewPdf}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Preview PDF</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveTemplate}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Save Official Format</span>
            </button>
          </div>
        </div>

        {/* Live Data Preview Bar */}
        <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center gap-2.5 text-xs">
          <span className="font-semibold text-slate-600">Live Preview Data:</span>
          <select
            value={previewScope}
            onChange={(e) => setPreviewScope(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-slate-900"
          >
            <option value="province">Province of Iloilo (Provincial Consolidation)</option>
            <optgroup label="District Consolidation">
              {districts.map((d) => (
                <option key={d} value={`district:${d}`}>
                  {d} (District Consolidation)
                </option>
              ))}
            </optgroup>
            <optgroup label="Municipality">
              {municipalities
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((m) => (
                  <option key={m.id} value={`muni:${m.id}`}>
                    {m.name} ({m.district})
                  </option>
                ))}
            </optgroup>
          </select>

          <select
            value={previewPeriodMode}
            onChange={(e) => setPreviewPeriodMode(e.target.value as ReportPeriodMode)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-slate-900"
          >
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="semi_annual">Semi-Annual</option>
            <option value="annual">Annual</option>
          </select>

          {previewPeriodMode === 'monthly' && (
            <input
              type="month"
              value={previewMonth}
              onChange={(e) => setPreviewMonth(e.target.value)}
              className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
            />
          )}

          {previewPeriodMode === 'quarterly' && (
            <select
              value={previewQuarter}
              onChange={(e) => setPreviewQuarter(Number(e.target.value) as 1 | 2 | 3 | 4)}
              className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value={1}>Q1</option>
              <option value={2}>Q2</option>
              <option value={3}>Q3</option>
              <option value={4}>Q4</option>
            </select>
          )}

          {previewPeriodMode === 'semi_annual' && (
            <select
              value={previewSemester}
              onChange={(e) => setPreviewSemester(Number(e.target.value) as 1 | 2)}
              className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value={1}>1st Sem (Jan–Jun)</option>
              <option value={2}>2nd Sem (Jul–Dec)</option>
            </select>
          )}

          {previewPeriodMode !== 'monthly' && (
            <input
              type="number"
              min={2020}
              max={2035}
              value={previewYear}
              onChange={(e) => setPreviewYear(Number(e.target.value) || now.getFullYear())}
              className="w-20 px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
            />
          )}

          <span className="ml-auto text-[11px] font-mono-tabular text-slate-500">
            Preview Base: <strong className="text-slate-900">{previewReport.summary.qualifiedCouples}</strong> qualified couples
          </span>
        </div>

        {notice && (
          <div
            className={`px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-2 border ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-rose-50 border-rose-200 text-rose-950'
            }`}
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
        )}
      </div>

      {/* Multi-Page Tabs Strip */}
      <div className="no-print bg-white border border-slate-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {workingTemplate.pages.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setActivePageIndex(idx);
                setSelectedBlockId(null);
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition ${
                idx === safePageIdx
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Page {idx + 1}
              <span className="ml-1.5 text-[10px] opacity-75">({p.blocks.length})</span>
            </button>
          ))}
          <button
            type="button"
            onClick={handleAddPage}
            className="px-2.5 py-1.5 rounded-lg border border-dashed border-sky-400 text-sky-800 hover:bg-sky-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Add Page</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePageIdx === 0}
            onClick={() => handleMovePage(-1)}
            className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            title="Move page left"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={safePageIdx >= workingTemplate.pages.length - 1}
            onClick={() => handleMovePage(1)}
            className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            title="Move page right"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDuplicatePage}
            className="px-2 py-1.5 rounded border border-slate-200 hover:bg-slate-50 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Copy className="w-3 h-3" />
            <span>Duplicate</span>
          </button>
          <button
            type="button"
            disabled={workingTemplate.pages.length <= 1}
            onClick={handleDeletePage}
            className="px-2 py-1.5 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-40 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Delete Page</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Interactive Canvas + Right Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left/Center: Interactive Multi-Page Report Canvas */}
        <div className="xl:col-span-8 bg-slate-100/70 border border-slate-200 rounded-2xl p-3 sm:p-4">
          <ReportTemplateCanvas
            template={workingTemplate}
            report={previewReport}
            singleMunicipality={previewSingleMuni}
            activePageIndex={safePageIdx}
            renderAllPages={printingAll}
            readOnly={printingAll}
            selectedBlockId={selectedBlockId}
            onSelectBlock={(id) => {
              setSelectedBlockId(id);
              if (id) setInspectorTab('properties');
            }}
            onUpdateBlock={handleUpdateBlock}
          />
        </div>

        {/* Right: Inspector Sidebar */}
        <aside className="no-print xl:col-span-4 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="grid grid-cols-3 border-b border-slate-200 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setInspectorTab('elements')}
              className={`py-2.5 px-2 flex items-center justify-center gap-1.5 cursor-pointer border-b-2 transition ${
                inspectorTab === 'elements'
                  ? 'border-sky-600 text-sky-900 bg-sky-50/50'
                  : 'border-transparent text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Elements</span>
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('properties')}
              className={`py-2.5 px-2 flex items-center justify-center gap-1.5 cursor-pointer border-b-2 transition ${
                inspectorTab === 'properties'
                  ? 'border-sky-600 text-sky-900 bg-sky-50/50'
                  : 'border-transparent text-slate-600 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Properties</span>
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('page')}
              className={`py-2.5 px-2 flex items-center justify-center gap-1.5 cursor-pointer border-b-2 transition ${
                inspectorTab === 'page'
                  ? 'border-sky-600 text-sky-900 bg-sky-50/50'
                  : 'border-transparent text-slate-600 hover:bg-slate-50'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Page Setup</span>
            </button>
          </div>

          <div className="p-4 space-y-4 max-h-[74vh] overflow-y-auto text-xs">
            {/* TAB 1: ADD ELEMENTS & LAYERS */}
            {inspectorTab === 'elements' && (
              <>
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Add to Page {safePageIdx + 1}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleAddFormulaBox}
                      className="p-2.5 rounded-xl border border-sky-200 bg-sky-50/60 hover:bg-sky-100/70 text-left cursor-pointer space-y-1"
                    >
                      <Calculator className="w-4 h-4 text-sky-700" />
                      <p className="font-bold text-slate-900">Formula Box</p>
                      <p className="text-[10px] text-slate-500">Live count, % or math</p>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddTextBox}
                      className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left cursor-pointer space-y-1"
                    >
                      <Type className="w-4 h-4 text-slate-700" />
                      <p className="font-bold text-slate-900">Text / Name</p>
                      <p className="text-[10px] text-slate-500">Header, note, signatory</p>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddCustomFormulaTable}
                      className="p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-100/70 text-left cursor-pointer space-y-1"
                    >
                      <Grid className="w-4 h-4 text-emerald-700" />
                      <p className="font-bold text-slate-900">Formula Grid</p>
                      <p className="text-[10px] text-slate-500">Custom table w/ cells</p>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddLogo}
                      className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left cursor-pointer space-y-1"
                    >
                      <ImageIcon className="w-4 h-4 text-amber-700" />
                      <p className="font-bold text-slate-900">Seal / Logo</p>
                      <p className="text-[10px] text-slate-500">Dynamic LGU / i-UPOD</p>
                    </button>
                  </div>

                  {/* Built-in Report Table Adder */}
                  <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                    <p className="font-bold text-slate-800 flex items-center gap-1.5">
                      <Table2 className="w-3.5 h-3.5 text-teal-700" />
                      <span>Insert Part 1 / Accomplishment Table</span>
                    </p>
                    <div className="flex gap-1.5">
                      <select
                        value={addTableSourceId}
                        onChange={(e) => setAddTableSourceId(e.target.value)}
                        className="flex-1 min-w-0 px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-[11px]"
                      >
                        {['Part 1 Counts', 'Part 1 Crosstabs', 'Accomplishment'].map((cat) => (
                          <optgroup key={cat} label={cat}>
                            {REPORT_TABLE_SOURCES.filter((s) => s.category === cat).map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.label}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleAddBuiltinTable}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddDivider}
                    className="w-full py-1.5 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                    <span>Add Divider Line</span>
                  </button>
                </div>

                {/* Page Layers List */}
                <div className="space-y-1.5 pt-2 border-t border-slate-200">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Page {safePageIdx + 1} Layers ({currentPage?.blocks.length || 0})
                  </p>
                  <div className="space-y-1">
                    {(currentPage?.blocks || [])
                      .slice()
                      .sort((a, b) => b.zIndex - a.zIndex)
                      .map((blk) => (
                        <div
                          key={blk.id}
                          onClick={() => {
                            setSelectedBlockId(blk.id);
                          }}
                          className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-1.5 cursor-pointer transition ${
                            selectedBlockId === blk.id
                              ? 'bg-sky-50 border-sky-400 text-sky-950'
                              : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold truncate">{blk.label}</p>
                            <p className="text-[10px] text-slate-500 uppercase">{blk.kind.replace('_', ' ')}</p>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateBlock(blk.id, { visible: !blk.visible });
                              }}
                              className="p-1 rounded hover:bg-slate-200/70 text-slate-500 cursor-pointer"
                              title={blk.visible ? 'Hide' : 'Show'}
                            >
                              {blk.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateBlock(blk.id, { locked: !blk.locked });
                              }}
                              className="p-1 rounded hover:bg-slate-200/70 text-slate-500 cursor-pointer"
                              title={blk.locked ? 'Unlock' : 'Lock position'}
                            >
                              {blk.locked ? <Lock className="w-3.5 h-3.5 text-amber-700" /> : <Unlock className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDuplicateBlock(blk);
                              }}
                              className="p-1 rounded hover:bg-slate-200/70 text-slate-500 cursor-pointer"
                              title="Duplicate"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteBlock(blk.id);
                              }}
                              className="p-1 rounded hover:bg-rose-100 text-rose-600 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: SELECTED BLOCK PROPERTIES */}
            {inspectorTab === 'properties' && (
              <>
                {!selectedBlock ? (
                  <div className="p-6 text-center text-slate-500 border border-dashed border-slate-300 rounded-xl">
                    Click any box, table, logo, or formula card on the page canvas to edit its properties or computation.
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                      <input
                        type="text"
                        value={selectedBlock.label}
                        onChange={(e) =>
                          handleUpdateBlock(selectedBlock.id, { label: e.target.value })
                        }
                        className="flex-1 px-2 py-1 border border-slate-300 rounded-lg font-bold text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdateBlock(selectedBlock.id, { zIndex: selectedBlock.zIndex + 1 })}
                        className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 cursor-pointer"
                        title="Bring forward"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateBlock(selectedBlock.id, { zIndex: Math.max(1, selectedBlock.zIndex - 1) })}
                        className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 cursor-pointer"
                        title="Send backward"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBlock(selectedBlock.id)}
                        className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Delete element"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Position & Size (%) */}
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          ['X %', 'xPct'],
                          ['Y %', 'yPct'],
                          ['W %', 'wPct'],
                          ['H %', 'hPct'],
                        ] as const
                      ).map(([lbl, key]) => (
                        <div key={key}>
                          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                            {lbl}
                          </label>
                          <input
                            type="number"
                            step={0.5}
                            value={selectedBlock[key]}
                            onChange={(e) =>
                              handleUpdateBlock(selectedBlock.id, {
                                [key]: Number(e.target.value),
                              })
                            }
                            className="w-full px-1.5 py-1 border border-slate-300 rounded font-mono-tabular text-[11px]"
                          />
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateBlock(selectedBlock.id, {
                          xPct: Math.round(((100 - selectedBlock.wPct) / 2) * 10) / 10,
                        })
                      }
                      className="w-full py-1 px-2 rounded border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <AlignHorizontalJustifyCenter className="w-3.5 h-3.5" />
                      <span>Center Horizontally</span>
                    </button>

                    {/* FORMULA BOX EDITOR */}
                    {selectedBlock.kind === 'formula_box' && (
                      <div className="space-y-2.5 pt-2 border-t border-slate-200">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Box Title
                          </label>
                          <input
                            type="text"
                            value={selectedBlock.formulaTitle || ''}
                            onChange={(e) =>
                              handleUpdateBlock(selectedBlock.id, { formulaTitle: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] font-semibold text-slate-600">
                              Computation Formula
                            </label>
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-mono-tabular font-bold text-[11px]">
                              Result:{' '}
                              {(() => {
                                const { value, error } = evaluateNumericFormula(
                                  selectedBlock.formulaExpression || '0',
                                  previewTokenCtx
                                );
                                return error
                                  ? 'ERR'
                                  : formatFormulaNumber(
                                      value,
                                      selectedBlock.formulaDecimals ?? 0,
                                      selectedBlock.formulaPrefix || '',
                                      selectedBlock.formulaSuffix || ''
                                    );
                              })()}
                            </span>
                          </div>
                          <textarea
                            rows={2}
                            value={selectedBlock.formulaExpression || ''}
                            onChange={(e) =>
                              handleUpdateBlock(selectedBlock.id, {
                                formulaExpression: e.target.value,
                              })
                            }
                            placeholder="= PCT({{living_in_yes}}, {{qualified_couples}})"
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-tabular text-[11px]"
                          />
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {['+', '-', '*', '/', 'PCT( , )', 'SUM( , )', 'ROUND( , 1)'].map((op) => (
                              <button
                                key={op}
                                type="button"
                                onClick={() =>
                                  handleUpdateBlock(selectedBlock.id, {
                                    formulaExpression: `${selectedBlock.formulaExpression || '= '} ${op}`,
                                  })
                                }
                                className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 border border-slate-300 font-mono-tabular text-[10px] font-bold cursor-pointer"
                              >
                                {op}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Prefix
                            </label>
                            <input
                              type="text"
                              value={selectedBlock.formulaPrefix || ''}
                              onChange={(e) =>
                                handleUpdateBlock(selectedBlock.id, { formulaPrefix: e.target.value })
                              }
                              placeholder="₱"
                              className="w-full px-2 py-1 border border-slate-300 rounded"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Suffix
                            </label>
                            <input
                              type="text"
                              value={selectedBlock.formulaSuffix || ''}
                              onChange={(e) =>
                                handleUpdateBlock(selectedBlock.id, { formulaSuffix: e.target.value })
                              }
                              placeholder="%"
                              className="w-full px-2 py-1 border border-slate-300 rounded"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Decimals
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={4}
                              value={selectedBlock.formulaDecimals ?? 0}
                              onChange={(e) =>
                                handleUpdateBlock(selectedBlock.id, {
                                  formulaDecimals: Number(e.target.value) || 0,
                                })
                              }
                              className="w-full px-2 py-1 border border-slate-300 rounded font-mono-tabular"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Subtext (supports tokens &amp; {'{{= ...}}'})
                          </label>
                          <input
                            type="text"
                            value={selectedBlock.formulaSubtext || ''}
                            onChange={(e) =>
                              handleUpdateBlock(selectedBlock.id, { formulaSubtext: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-[11px]"
                          />
                        </div>
                      </div>
                    )}

                    {/* TEXT BOX EDITOR */}
                    {selectedBlock.kind === 'text' && (
                      <div className="space-y-2.5 pt-2 border-t border-slate-200">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Text Content (supports {'{{tokens}}'} &amp; {'{{= formulas}}'})
                          </label>
                          <textarea
                            rows={4}
                            value={selectedBlock.text || ''}
                            onChange={(e) =>
                              handleUpdateBlock(selectedBlock.id, { text: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-1.5">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Font
                            </label>
                            <select
                              value={selectedBlock.fontFamily || 'sans'}
                              onChange={(e) =>
                                handleUpdateBlock(selectedBlock.id, {
                                  fontFamily: e.target.value as CertificateFontFamily,
                                })
                              }
                              className="w-full px-1.5 py-1 border border-slate-300 rounded text-[11px]"
                            >
                              <option value="sans">Sans</option>
                              <option value="serif">Serif</option>
                              <option value="mono">Mono</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Size (pt)
                            </label>
                            <input
                              type="number"
                              min={6}
                              max={36}
                              step={0.5}
                              value={selectedBlock.fontSizePt || 10}
                              onChange={(e) =>
                                handleUpdateBlock(selectedBlock.id, {
                                  fontSizePt: Number(e.target.value) || 10,
                                })
                              }
                              className="w-full px-1.5 py-1 border border-slate-300 rounded font-mono-tabular text-[11px]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Weight
                            </label>
                            <select
                              value={selectedBlock.fontWeight || 'normal'}
                              onChange={(e) =>
                                handleUpdateBlock(selectedBlock.id, {
                                  fontWeight: e.target.value as any,
                                })
                              }
                              className="w-full px-1.5 py-1 border border-slate-300 rounded text-[11px]"
                            >
                              <option value="normal">Regular</option>
                              <option value="medium">Medium</option>
                              <option value="semibold">SemiBold</option>
                              <option value="bold">Bold</option>
                            </select>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          {(
                            [
                              ['left', AlignLeft],
                              ['center', AlignCenter],
                              ['right', AlignRight],
                            ] as const
                          ).map(([al, Icon]) => (
                            <button
                              key={al}
                              type="button"
                              onClick={() =>
                                handleUpdateBlock(selectedBlock.id, {
                                  textAlign: al as CertificateTextAlign,
                                })
                              }
                              className={`flex-1 py-1 rounded border flex items-center justify-center cursor-pointer ${
                                (selectedBlock.textAlign || 'left') === al
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-700 border-slate-300'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* BUILT-IN TABLE EDITOR */}
                    {(selectedBlock.kind === 'crosstab_table' ||
                      selectedBlock.kind === 'indicator_table') && (
                      <div className="space-y-2.5 pt-2 border-t border-slate-200">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Data Table Source
                          </label>
                          <select
                            value={selectedBlock.tableSourceId || ''}
                            onChange={(e) => {
                              const found = REPORT_TABLE_SOURCES.find((s) => s.id === e.target.value);
                              handleUpdateBlock(selectedBlock.id, {
                                tableSourceId: e.target.value,
                                kind: found?.kind || selectedBlock.kind,
                                label: found?.label || selectedBlock.label,
                              });
                            }}
                            className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-[11px]"
                          >
                            {REPORT_TABLE_SOURCES.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.category}: {s.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Font (pt)
                            </label>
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
                              className="w-full px-2 py-1 border border-slate-300 rounded font-mono-tabular"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Header Fill
                            </label>
                            <input
                              type="color"
                              value={selectedBlock.tableHeaderBg || '#0f172a'}
                              onChange={(e) =>
                                handleUpdateBlock(selectedBlock.id, {
                                  tableHeaderBg: e.target.value,
                                })
                              }
                              className="w-full h-7 border border-slate-300 rounded cursor-pointer"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Header Text
                            </label>
                            <input
                              type="color"
                              value={selectedBlock.tableHeaderColor || '#ffffff'}
                              onChange={(e) =>
                                handleUpdateBlock(selectedBlock.id, {
                                  tableHeaderColor: e.target.value,
                                })
                              }
                              className="w-full h-7 border border-slate-300 rounded cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* CUSTOM EDITABLE FORMULA GRID TABLE */}
                    {selectedBlock.kind === 'custom_table' && (
                      <div className="space-y-2.5 pt-2 border-t border-slate-200">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-700">
                            Editable Cells (tokens &amp; = formulas)
                          </span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => addCustomColumn(selectedBlock)}
                              className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[10px] font-semibold cursor-pointer"
                            >
                              + Col
                            </button>
                            <button
                              type="button"
                              onClick={() => addCustomRow(selectedBlock)}
                              className="px-2 py-1 rounded bg-sky-100 hover:bg-sky-200 border border-sky-300 text-sky-900 text-[10px] font-semibold cursor-pointer"
                            >
                              + Row
                            </button>
                          </div>
                        </div>

                        {/* Column headers */}
                        <div className="space-y-1">
                          <p className="text-[10px] font-semibold text-slate-500">Columns</p>
                          <div className="flex flex-wrap gap-1">
                            {(selectedBlock.customColumns || []).map((col, cIdx) => (
                              <div key={cIdx} className="flex items-center gap-0.5">
                                <input
                                  type="text"
                                  value={col}
                                  onChange={(e) => {
                                    const next = [...(selectedBlock.customColumns || [])];
                                    next[cIdx] = e.target.value;
                                    handleUpdateBlock(selectedBlock.id, { customColumns: next });
                                  }}
                                  className="w-24 px-1.5 py-1 border border-slate-300 rounded text-[10.5px] font-semibold"
                                />
                                {(selectedBlock.customColumns?.length || 0) > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeCustomColumn(selectedBlock, cIdx)}
                                    className="text-rose-600 hover:text-rose-800 px-1 cursor-pointer"
                                    title="Remove column"
                                  >
                                    ×
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Editable rows */}
                        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                          {(selectedBlock.customRows || []).map((row, rIdx) => (
                            <div
                              key={rIdx}
                              className="p-2 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-bold text-slate-500">
                                  Row {rIdx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => removeCustomRow(selectedBlock, rIdx)}
                                  className="text-[10px] text-rose-600 hover:underline cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                              <div className="grid grid-cols-1 gap-1">
                                {(selectedBlock.customColumns || []).map((colName, cIdx) => {
                                  const cell = row[cIdx] || { text: '' };
                                  return (
                                    <div key={cIdx} className="flex items-center gap-1">
                                      <span className="w-16 truncate text-[10px] text-slate-500 shrink-0">
                                        {colName}:
                                      </span>
                                      <input
                                        type="text"
                                        value={cell.text}
                                        onChange={(e) =>
                                          updateCustomCell(selectedBlock, rIdx, cIdx, {
                                            text: e.target.value,
                                          })
                                        }
                                        className="flex-1 min-w-0 px-1.5 py-0.5 border border-slate-300 rounded bg-white font-mono-tabular text-[10.5px]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateCustomCell(selectedBlock, rIdx, cIdx, {
                                            bold: !cell.bold,
                                          })
                                        }
                                        className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                                          cell.bold
                                            ? 'bg-slate-900 text-white border-slate-900'
                                            : 'bg-white text-slate-600 border-slate-300'
                                        }`}
                                        title="Bold"
                                      >
                                        B
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* LOGO SOURCE EDITOR */}
                    {selectedBlock.kind === 'logo' && (
                      <div className="space-y-2 pt-2 border-t border-slate-200">
                        <label className="block text-[11px] font-semibold text-slate-600">
                          Logo Source
                        </label>
                        <select
                          value={selectedBlock.logoSource || 'dynamic_scope'}
                          onChange={(e) =>
                            handleUpdateBlock(selectedBlock.id, {
                              logoSource: e.target.value as any,
                            })
                          }
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-lg"
                        >
                          <option value="dynamic_scope">
                            Dynamic Scope Logo (Municipality Seal or i-UPOD)
                          </option>
                          <option value="iupod">i-UPOD Official Logo</option>
                          <option value="custom_url">Custom Image URL</option>
                        </select>
                        {selectedBlock.logoSource === 'custom_url' && (
                          <input
                            type="url"
                            value={selectedBlock.customLogoUrl || ''}
                            onChange={(e) =>
                              handleUpdateBlock(selectedBlock.id, {
                                customLogoUrl: e.target.value,
                              })
                            }
                            placeholder="https://..."
                            className="w-full px-2 py-1.5 border border-slate-300 rounded-lg"
                          />
                        )}
                      </div>
                    )}

                    {/* SHARED COLORS & BORDER (for text / formula_box / divider) */}
                    {(selectedBlock.kind === 'text' ||
                      selectedBlock.kind === 'formula_box' ||
                      selectedBlock.kind === 'divider') && (
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200">
                        {selectedBlock.kind !== 'divider' && (
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Text Color
                            </label>
                            <input
                              type="color"
                              value={selectedBlock.color || '#0f172a'}
                              onChange={(e) =>
                                handleUpdateBlock(selectedBlock.id, { color: e.target.value })
                              }
                              className="w-full h-7 border border-slate-300 rounded cursor-pointer"
                            />
                          </div>
                        )}
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                            Fill Color
                          </label>
                          <input
                            type="color"
                            value={selectedBlock.bgColor || '#ffffff'}
                            onChange={(e) =>
                              handleUpdateBlock(selectedBlock.id, { bgColor: e.target.value })
                            }
                            className="w-full h-7 border border-slate-300 rounded cursor-pointer"
                          />
                        </div>
                        {selectedBlock.kind !== 'divider' && (
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Border
                            </label>
                            <input
                              type="color"
                              value={selectedBlock.borderColor || '#cbd5e1'}
                              onChange={(e) =>
                                handleUpdateBlock(selectedBlock.id, {
                                  borderColor: e.target.value,
                                  borderWidthPx: selectedBlock.borderWidthPx ?? 1,
                                })
                              }
                              className="w-full h-7 border border-slate-300 rounded cursor-pointer"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* LIVE TOKEN PICKER (for Text & Formula Boxes) */}
                    {(selectedBlock.kind === 'formula_box' ||
                      selectedBlock.kind === 'text' ||
                      selectedBlock.kind === 'custom_table') && (
                      <div className="space-y-1.5 pt-2 border-t border-slate-200">
                        <p className="text-[11px] font-bold text-slate-700">
                          Live Data Tokens (click to insert / copy)
                        </p>
                        <input
                          type="text"
                          value={tokenFilter}
                          onChange={(e) => setTokenFilter(e.target.value)}
                          placeholder="Search token (e.g. living_in, civil, income, pregnant)..."
                          className="w-full px-2 py-1 border border-slate-300 rounded-lg text-[11px]"
                        />
                        <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                          {filteredTokens
                            .filter((t) =>
                              selectedBlock.kind === 'formula_box' ? t.isNumeric : true
                            )
                            .map((t) => (
                              <button
                                key={t.token}
                                type="button"
                                onClick={() => {
                                  if (selectedBlock.kind === 'custom_table') {
                                    navigator.clipboard?.writeText(t.token);
                                  } else {
                                    insertTokenIntoSelected(t.token);
                                  }
                                }}
                                className="w-full text-left px-2 py-1 rounded border border-slate-200 hover:bg-sky-50 hover:border-sky-300 flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <span className="truncate text-[10.5px] text-slate-800">
                                  {t.label}
                                </span>
                                <code className="text-[9.5px] text-sky-800 font-mono-tabular shrink-0">
                                  {t.token}
                                </code>
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* TAB 3: PAGE SETUP */}
            {inspectorTab === 'page' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Paper Size
                    </label>
                    <select
                      value={workingTemplate.paperSize}
                      onChange={(e) =>
                        commitChange((d) => {
                          d.paperSize = e.target.value as CertificatePaperSize;
                          return d;
                        })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
                    >
                      {PAPER_SIZE_LIST.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Orientation
                    </label>
                    <select
                      value={workingTemplate.orientation}
                      onChange={(e) =>
                        commitChange((d) => {
                          d.orientation = e.target.value as CertificateOrientation;
                          return d;
                        })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="portrait">Portrait</option>
                      <option value="landscape">Landscape</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Page {safePageIdx + 1} Title
                  </label>
                  <input
                    type="text"
                    value={currentPage?.title || ''}
                    onChange={(e) =>
                      commitChange((d) => {
                        if (d.pages[safePageIdx]) d.pages[safePageIdx].title = e.target.value;
                        return d;
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={workingTemplate.showPageNumbers !== false}
                    onChange={(e) =>
                      commitChange((d) => {
                        d.showPageNumbers = e.target.checked;
                        return d;
                      })
                    }
                    className="accent-slate-900"
                  />
                  <span>Show Page Numbers (Page X of Y)</span>
                </label>

                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Page {safePageIdx + 1} Form Background / Watermark
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Upload a scanned PPO/POPCOM blank sheet or custom letterhead image behind Page {safePageIdx + 1}, then align tables and formula boxes right on top.
                  </p>
                  <input
                    ref={bgInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleBackgroundUpload}
                    className="hidden"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={bgUploading}
                      onClick={() => bgInputRef.current?.click()}
                      className="flex-1 py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {bgUploading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>Upload Background</span>
                    </button>
                    {currentPage?.backgroundImageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          commitChange((d) => {
                            if (d.pages[safePageIdx]) {
                              d.pages[safePageIdx].backgroundImageUrl = undefined;
                            }
                            return d;
                          })
                        }
                        className="px-3 py-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {currentPage?.backgroundImageUrl && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Background Opacity ({Math.round((currentPage.backgroundOpacity ?? 0.3) * 100)}%)
                      </label>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        value={currentPage.backgroundOpacity ?? 0.3}
                        onChange={(e) =>
                          commitChange(
                            (d) => {
                              if (d.pages[safePageIdx]) {
                                d.pages[safePageIdx].backgroundOpacity = Number(e.target.value);
                              }
                              return d;
                            },
                            false
                          )
                        }
                        className="w-full accent-sky-700"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
