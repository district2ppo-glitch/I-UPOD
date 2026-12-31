import React, { useState, useMemo, useEffect, useDeferredValue } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { IupodOfficialLogo } from './IupodOfficialLogo';
import { CoupleRecord, DiscrepancyItem, FormQuestionField } from '../types';
import {
  calculateAgeOnDate,
  evaluatePart2CounselorComparison,
  evaluatePartnerDiscrepancies,
  formatAnswerForDisplay,
  getAgeLegalBracket,
  getFieldStage,
  getMatrixConfig,
  getMaxBirthDateForMarriageDate,
  getMinTentativeMarriageDate,
  getSingleMatrixQuestionInfo,
  getVisibleOptionsForParty,
  hasValue,
  isFieldAvailableForParty,
  lookupMatrixStatementEntry,
  parseMatrixAnswerValue,
  validateBirthDateAgainstMarriageDate,
  validateMatrixAnswer,
  validateTentativeMarriageDate,
} from '../utils/pmocUtils';
import { isCouplePart2Completed } from '../utils/certificateLayout';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import { DateInputMmDdYyyy } from './DateInputMmDdYyyy';
import { StickyTabHeader } from './StickyTabHeader';
import { QrCodeBox } from './QrCodeBox';
import {
  EMPTY_STRUCTURED_NAME,
  StructuredNameFields,
  StructuredNameValue,
  formatStructuredName,
  validateStructuredName,
} from './StructuredNameFields';
import {
  Plus,
  Copy,
  Check,
  Smartphone,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Eye,
  Award,
  X,
  RefreshCw,
  QrCode,
  KeyRound,
  Lock,
  MonitorSmartphone,
  FileSpreadsheet,
  ShieldAlert,
  Globe,
  ClipboardCheck,
  Building2,
  Search,
  Calendar,
  ArrowRight,
  FlaskConical,
} from 'lucide-react';

interface CouplesAndResolverProps {
  onOpenPhoneSimulator: (
    code: string,
    party?: 'groom' | 'bride' | null,
    kioskMode?: boolean
  ) => void;
  onOpenCertificate: (couple: CoupleRecord) => void;
  onGoToPMOCHub?: () => void;
}

type ModalTab = 'qr_checkin' | 'part1_sync' | 'part2_counselor';
type PendingStageFilter =
  | 'all'
  | 'awaiting_part1'
  | 'needs_reconcile'
  | 'ready_part2'
  | 'part2_in_progress';

export const CouplesAndResolver: React.FC<CouplesAndResolverProps> = ({
  onOpenPhoneSimulator,
  onOpenCertificate,
  onGoToPMOCHub,
}) => {
  const {
    municipalities,
    visibleMunicipalities,
    activeMunicipalityId,
    isSuperAdmin,
    isViewOnly,
    isMunicipalAssistant,
    couples,
    forms,
    activeForm,
    canOperateAsEncoderInMunicipality,
    createCoupleCase,
    resolvePartnerDiscrepancy,
    unlockPart2ForCouple,
    regeneratePartnerPin,
    submitStaffPaperPart2,
    deleteCoupleCase,
    refreshAll,
    syncing,
    lastSyncedAt,
    idleScreensaverActive,
  } = useIUPOD();

  // Smart background auto-sync every 12 seconds so phone Part 1 / Part 2 submissions appear automatically
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden' || idleScreensaverActive) return;
      void refreshAll({ silent: true, minIntervalMs: 10000 });
    }, 12000);
    return () => window.clearInterval(id);
  }, [refreshAll, idleScreensaverActive]);

  // Supervisory & Managerial roles (isViewOnly) are strictly view-only in Couple Pending
  const canOperateCouplesInMuni = (muniId: string): boolean => {
    if (isSuperAdmin) return true;
    if (isViewOnly) return false;
    if (isMunicipalAssistant) return true; // Strictly locked to single home municipality in context
    return canOperateAsEncoderInMunicipality(muniId);
  };

  const canEncoderWriteInMuni = (muniId: string): boolean => {
    if (isSuperAdmin) return true;
    if (isViewOnly || isMunicipalAssistant) return false;
    return canOperateAsEncoderInMunicipality(muniId);
  };

  const editableMunicipalities = useMemo(() => {
    const pool = isSuperAdmin ? municipalities : visibleMunicipalities;
    if (isSuperAdmin) return pool;
    if (isViewOnly) return [];
    if (isMunicipalAssistant) return visibleMunicipalities;
    return pool.filter((m) => canOperateAsEncoderInMunicipality(m.id));
  }, [isSuperAdmin, isViewOnly, isMunicipalAssistant, municipalities, visibleMunicipalities, canOperateAsEncoderInMunicipality]);

  const canOperateActiveScope =
    activeMunicipalityId === 'all'
      ? editableMunicipalities.length > 0
      : canOperateCouplesInMuni(activeMunicipalityId);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showWalkInQrModal, setShowWalkInQrModal] = useState(false);
  const [qrPosterScope, setQrPosterScope] = useState<'municipal' | 'provincial'>('municipal');
  const [walkInMuniId, setWalkInMuniId] = useState(
    activeMunicipalityId !== 'all' ? activeMunicipalityId : visibleMunicipalities[0]?.id || ''
  );

  const [targetMuniId, setTargetMuniId] = useState(
    activeMunicipalityId !== 'all' ? activeMunicipalityId : visibleMunicipalities[0]?.id || ''
  );
  const [groomParts, setGroomParts] = useState<StructuredNameValue>({ ...EMPTY_STRUCTURED_NAME });
  const [groomDob, setGroomDob] = useState('');
  const [brideParts, setBrideParts] = useState<StructuredNameValue>({ ...EMPTY_STRUCTURED_NAME });
  const [brideDob, setBrideDob] = useState('');
  const [weddingDate, setWeddingDate] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const minTentativeMarriageDate = useMemo(() => getMinTentativeMarriageDate(), []);
  const maxBirthDateForWedding = useMemo(
    () => getMaxBirthDateForMarriageDate(weddingDate),
    [weddingDate]
  );

  const [selectedCoupleId, setSelectedCoupleId] = useState<string | null>(null);
  const [modalTab, setModalTab] = useState<ModalTab>('qr_checkin');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [customOverrides, setCustomOverrides] = useState<Record<string, string>>({});
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [resolvingQId, setResolvingQId] = useState<string | null>(null);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);

  // Staff Paper Entry state for Part 2 zero-device fallback
  const [paperParty, setPaperParty] = useState<'groom' | 'bride' | null>(null);
  const [paperAnswers, setPaperAnswers] = useState<Record<string, any>>({});
  const [paperError, setPaperError] = useState<string | null>(null);
  const [counselorNoteDraft, setCounselorNoteDraft] = useState('');
  const [savingPaper, setSavingPaper] = useState(false);

  const visibleMuniIdSet = useMemo(
    () => new Set(visibleMunicipalities.map((m) => m.id)),
    [visibleMunicipalities]
  );

  // Flexible per-tab municipality filter + stage filter + search for fast queue navigation
  const [selectedMuniFilter, setSelectedMuniFilter] = useState<string>('all');
  const [pendingStageFilter, setPendingStageFilter] = useState<PendingStageFilter>('all');
  const [pendingSearch, setPendingSearch] = useState<string>('');
  const deferredPendingSearch = useDeferredValue(pendingSearch);
  useEffect(() => {
    setSelectedMuniFilter('all');
  }, [activeMunicipalityId]);

  const filterableMunicipalities = useMemo(() => {
    const pool = isSuperAdmin ? municipalities : visibleMunicipalities;
    return [...pool].sort((a, b) => a.name.localeCompare(b.name));
  }, [isSuperAdmin, municipalities, visibleMunicipalities]);

  const baseScopedCouples = useMemo(() => {
    if (activeMunicipalityId === 'all') {
      if (isSuperAdmin) return couples;
      return couples.filter((c) => visibleMuniIdSet.has(c.municipalityId));
    }
    return couples.filter((c) => c.municipalityId === activeMunicipalityId);
  }, [couples, activeMunicipalityId, isSuperAdmin, visibleMuniIdSet]);

  const pendingCountByMuni = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of baseScopedCouples) {
      if (!isCouplePart2Completed(c)) {
        map.set(c.municipalityId, (map.get(c.municipalityId) || 0) + 1);
      }
    }
    return map;
  }, [baseScopedCouples]);

  const scopedCouples = useMemo(() => {
    if (activeMunicipalityId === 'all' && selectedMuniFilter !== 'all') {
      return baseScopedCouples.filter((c) => c.municipalityId === selectedMuniFilter);
    }
    return baseScopedCouples;
  }, [baseScopedCouples, activeMunicipalityId, selectedMuniFilter]);

  // Couples unfinished with Part 1 or Part 2 stay here; once both finish Part 2 they move to PMOC Hub
  const activeIntakeCouples = useMemo(
    () => scopedCouples.filter((c) => !isCouplePart2Completed(c)),
    [scopedCouples]
  );

  const graduatedPart2Count = scopedCouples.length - activeIntakeCouples.length;

  const muniById = useMemo(
    () => new Map(municipalities.map((m) => [m.id, m])),
    [municipalities]
  );

  const formsByMuniId = useMemo(() => {
    const map = new Map<string, (typeof forms)[number]>();
    for (const f of forms) {
      if (!map.has(f.municipalityId)) map.set(f.municipalityId, f);
    }
    return map;
  }, [forms]);

  // Pre-compute queue stage metadata once per couple so filters, counters, and rows stay snappy
  const enrichedPendingCouples = useMemo(() => {
    return activeIntakeCouples.map((cp) => {
      const muni = muniById.get(cp.municipalityId) || null;
      const form =
        formsByMuniId.get(cp.municipalityId) || formsByMuniId.get('all') || activeForm;
      const check = evaluatePartnerDiscrepancies(form.fields, cp.intake);
      const p2Count = form.fields.filter(
        (f) => getFieldStage(f) === 'part2_office_exam'
      ).length;
      const p1BothDone = Boolean(cp.intake.groomSubmittedAt && cp.intake.brideSubmittedAt);
      const p2GroomDone = Boolean(cp.intake.part2GroomSubmittedAt);
      const p2BrideDone = Boolean(cp.intake.part2BrideSubmittedAt);

      let stageBucket: Exclude<PendingStageFilter, 'all'>;
      if (!p1BothDone) {
        stageBucket = 'awaiting_part1';
      } else if (check.unresolvedCount > 0) {
        stageBucket = 'needs_reconcile';
      } else if (cp.intake.part2Unlocked) {
        stageBucket = 'part2_in_progress';
      } else {
        stageBucket = 'ready_part2';
      }

      return {
        couple: cp,
        muni,
        check,
        p2Count,
        p1BothDone,
        p2GroomDone,
        p2BrideDone,
        stageBucket,
      };
    });
  }, [activeIntakeCouples, muniById, formsByMuniId, activeForm]);

  const pendingStageCounts = useMemo(() => {
    const counts = {
      all: enrichedPendingCouples.length,
      awaiting_part1: 0,
      needs_reconcile: 0,
      ready_part2: 0,
      part2_in_progress: 0,
    };
    for (const item of enrichedPendingCouples) {
      counts[item.stageBucket] += 1;
    }
    return counts;
  }, [enrichedPendingCouples]);

  const filteredPendingCouples = useMemo(() => {
    const q = deferredPendingSearch.trim().toLowerCase();
    return enrichedPendingCouples.filter((item) => {
      if (pendingStageFilter !== 'all' && item.stageBucket !== pendingStageFilter) {
        return false;
      }
      if (!q) return true;
      const cp = item.couple;
      return (
        cp.groomLabel.toLowerCase().includes(q) ||
        cp.brideLabel.toLowerCase().includes(q) ||
        cp.registrationNo.toLowerCase().includes(q) ||
        (item.muni?.name || '').toLowerCase().includes(q) ||
        (cp.status || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedPendingCouples, pendingStageFilter, deferredPendingSearch]);

  const selectedCouple = useMemo(
    () => couples.find((c) => c.id === selectedCoupleId) || null,
    [couples, selectedCoupleId]
  );

  const getFormForCouple = (couple: CoupleRecord) => {
    return (
      forms.find((f) => f.municipalityId === couple.municipalityId) ||
      forms.find((f) => f.municipalityId === 'all') ||
      activeForm
    );
  };

  const handleCreateCouple = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const muniToUse =
      activeMunicipalityId !== 'all'
        ? activeMunicipalityId
        : targetMuniId || editableMunicipalities[0]?.id;
    if (!muniToUse || !canOperateCouplesInMuni(muniToUse)) {
      setCreateError('You do not have permission to register couples in this municipality.');
      return;
    }

    const weddingErr = validateTentativeMarriageDate(weddingDate);
    if (weddingErr) {
      setCreateError(weddingErr);
      return;
    }

    const groomErr = validateStructuredName(groomParts, 'Groom', true);
    if (groomErr) {
      setCreateError(groomErr);
      return;
    }
    const groomDobErr = validateBirthDateAgainstMarriageDate(groomDob, weddingDate, 'Groom');
    if (groomDobErr) {
      setCreateError(groomDobErr);
      return;
    }

    const brideErr = validateStructuredName(brideParts, 'Bride', false);
    if (brideErr) {
      setCreateError(brideErr);
      return;
    }
    const brideDobErr = validateBirthDateAgainstMarriageDate(brideDob, weddingDate, 'Bride');
    if (brideDobErr) {
      setCreateError(brideDobErr);
      return;
    }

    const groomAgeOnWedding = calculateAgeOnDate(groomDob, weddingDate) ?? undefined;
    const brideAgeOnWedding = calculateAgeOnDate(brideDob, weddingDate) ?? undefined;

    setCreating(true);
    const res = await createCoupleCase({
      municipalityId: muniToUse,
      groomLabel: formatStructuredName(groomParts, true),
      brideLabel: formatStructuredName(brideParts, false),
      groomBirthDate: groomDob,
      brideBirthDate: brideDob,
      groomAge: groomAgeOnWedding,
      brideAge: brideAgeOnWedding,
      groomNameParts: groomParts,
      brideNameParts: brideParts,
      targetWeddingDate: weddingDate,
    });
    setCreating(false);
    if (res.success && res.couple) {
      setShowCreateForm(false);
      setGroomParts({ ...EMPTY_STRUCTURED_NAME });
      setGroomDob('');
      setBrideParts({ ...EMPTY_STRUCTURED_NAME });
      setBrideDob('');
      setWeddingDate('');
      setCreateError(null);
      setModalTab('qr_checkin');
      setSelectedCoupleId(res.couple.id);
    } else if (res.error) {
      setCreateError(res.error);
    }
  };

  const buildSharedQrLink = (code: string) => {
    const base = window.location.origin + window.location.pathname;
    return `${base}?intake=${encodeURIComponent(code)}`;
  };

  const buildWalkInPosterLink = (muniId: string) => {
    const base = window.location.origin + window.location.pathname;
    return `${base}?walkin=${encodeURIComponent(muniId)}`;
  };

  const buildProvincialApplyLink = () => {
    const base = window.location.origin + window.location.pathname;
    return `${base}?apply=1`;
  };

  const buildPhoneLink = (code: string, party: 'groom' | 'bride') => {
    const base = window.location.origin + window.location.pathname;
    return `${base}?intake=${encodeURIComponent(code)}&party=${party}`;
  };

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleResolve = async (
    couple: CoupleRecord,
    item: DiscrepancyItem,
    strategy: 'accepted_groom' | 'accepted_bride' | 'joint_override'
  ) => {
    const qId = item.question.id;
    let finalValue: any = item.groomValue;
    if (strategy === 'accepted_bride') {
      finalValue = item.brideValue;
    } else if (strategy === 'joint_override') {
      const typed = customOverrides[qId];
      if (!typed || !typed.trim()) return;
      finalValue = typed.trim();
    }

    setResolvingQId(qId);
    await resolvePartnerDiscrepancy({
      coupleId: couple.id,
      questionId: qId,
      resolvedValue: finalValue,
      strategy,
      note: resolutionNotes[qId],
    });
    setResolvingQId(null);
  };

  const renderPaperFieldControl = (q: FormQuestionField, party: 'groom' | 'bride') => {
    const val = paperAnswers[q.id];
    const setVal = (v: any) => setPaperAnswers((p) => ({ ...p, [q.id]: v }));

    if (q.type === 'yes_no') {
      return (
        <div className="flex gap-2">
          {['Yes', 'No'].map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setVal(opt)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                val === opt
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      );
    }

    if (q.type === 'scale_1_5') {
      return (
        <div className="flex gap-1.5">
          {['1', '2', '3', '4', '5'].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setVal(n)}
              className={`w-9 h-9 text-xs font-bold font-mono-tabular rounded-lg border cursor-pointer ${
                String(val) === n
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      );
    }

    if ((q.type === 'radio' || q.type === 'select') && q.options) {
      const visibleOpts = getVisibleOptionsForParty(q, party);
      return (
        <select
          value={val || ''}
          onChange={(e) => setVal(e.target.value)}
          className="w-full p-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">Select answer...</option>
          {visibleOpts.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      );
    }

    if (q.type === 'checkbox' && q.options) {
      const visibleOpts = getVisibleOptionsForParty(q, party);
      const selectedArr = Array.isArray(val) ? val : [];
      return (
        <div className="space-y-1.5 pt-0.5">
          {visibleOpts.map((opt) => {
            const isChecked = selectedArr.includes(opt);
            return (
              <label
                key={opt}
                className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() =>
                    setVal(
                      isChecked
                        ? selectedArr.filter((x: string) => x !== opt)
                        : [...selectedArr, opt]
                    )
                  }
                  className="accent-slate-900 w-3.5 h-3.5 rounded shrink-0"
                />
                <span>{opt}</span>
              </label>
            );
          })}
        </div>
      );
    }

    if (q.type === 'likert_matrix') {
      const mCfg = getMatrixConfig(q);
      const statements = mCfg.statements.map((s) => s.trim()).filter(Boolean);
      const parsed = parseMatrixAnswerValue(val);
      const isSingle = statements.length === 1;
      const ratedCount = statements.filter((s) =>
        Boolean(lookupMatrixStatementEntry(parsed, s)?.rating)
      ).length;
      return (
        <div className={isSingle ? 'space-y-1.5 pt-1' : 'space-y-2.5 pt-1 divide-y divide-slate-100'}>
          {!isSingle && (
            <div className="flex items-center justify-between text-[10px] font-semibold pb-0.5">
              <span className="text-slate-500">Rate every statement</span>
              <span
                className={
                  ratedCount === statements.length
                    ? 'text-emerald-700'
                    : q.required
                    ? 'text-amber-700'
                    : 'text-slate-500'
                }
              >
                {ratedCount} / {statements.length} rated
              </span>
            </div>
          )}
          {statements.map((stmt, idx) => {
            const rowAns = lookupMatrixStatementEntry(parsed, stmt) || { rating: '', reason: '' };
            const isMissingRequired = Boolean(paperError && q.required && !rowAns.rating);
            return (
              <div
                key={`${idx}_${stmt}`}
                className={`${idx > 0 ? 'pt-2.5 ' : ''}space-y-1.5 ${
                  isMissingRequired ? 'rounded-md bg-rose-50/70 p-2 -mx-1 border border-rose-200' : ''
                }`}
              >
                {!isSingle && (
                  <p className="text-[11px] font-medium text-slate-800">
                    <span className="font-mono-tabular text-slate-400 mr-1">{idx + 1}.</span>
                    {stmt}
                    {q.required && <span className="text-rose-500 ml-0.5">*</span>}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {mCfg.scaleOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setPaperError(null);
                        setVal({
                          ...parsed,
                          [stmt]: { ...rowAns, rating: opt },
                        });
                      }}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                        rowAns.rating === opt
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
                {mCfg.allowReason && (
                  <input
                    type="text"
                    value={rowAns.reason || ''}
                    onChange={(e) => {
                      setPaperError(null);
                      setVal({
                        ...parsed,
                        [stmt]: { ...rowAns, rating: rowAns.rating || '', reason: e.target.value },
                      });
                    }}
                    placeholder={mCfg.reasonPlaceholder || 'Reason (optional)...'}
                    className="w-full px-2 py-1 text-[11px] border border-slate-200 rounded bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                )}
              </div>
            );
          })}
        </div>
      );
    }

    const naValue = (q.notApplicableLabel || 'Not applicable / None').trim() || 'Not applicable / None';
    const isNaChecked = Boolean(q.allowNotApplicable) && val === naValue;

    return (
      <div className="space-y-1.5">
        <input
          type={q.type === 'number' ? 'number' : q.type === 'date' ? 'date' : 'text'}
          disabled={isNaChecked}
          value={isNaChecked ? '' : val ?? ''}
          onChange={(e) => setVal(e.target.value)}
          placeholder={isNaChecked ? naValue : 'Enter paper sheet answer...'}
          className={`w-full p-2 text-xs border border-slate-300 rounded-lg ${
            isNaChecked ? 'bg-slate-100 text-slate-400' : 'bg-white'
          }`}
        />
        {q.allowNotApplicable && (
          <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={isNaChecked}
              onChange={(e) => setVal(e.target.checked ? naValue : '')}
              className="accent-slate-900 w-3.5 h-3.5 rounded"
            />
            <span>{naValue}</span>
          </label>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Frozen Header Bar */}
      <StickyTabHeader
        mobileTitle="Couple Pending"
        mobileBadge={
          <span className="px-1.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-mono-tabular font-bold text-slate-700">
            {activeIntakeCouples.length}
          </span>
        }
        hasActiveFilters={
          pendingStageFilter !== 'all' ||
          Boolean(pendingSearch.trim()) ||
          selectedMuniFilter !== 'all'
        }
        mobileQuickActions={
          canOperateActiveScope && !isViewOnly ? (
            <button
              type="button"
              disabled={editableMunicipalities.length === 0}
              onClick={() => {
                setTargetMuniId(
                  activeMunicipalityId !== 'all' && canOperateCouplesInMuni(activeMunicipalityId)
                    ? activeMunicipalityId
                    : editableMunicipalities[0]?.id || ''
                );
                setShowCreateForm((v) => !v);
              }}
              className="p-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg cursor-pointer disabled:opacity-40"
              title="New Couple / Walk-In"
              aria-label="New Couple or Walk-In"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          ) : undefined
        }
      >
      <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">
            Couple Pending
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 hidden md:block">
            Share 1 QR code per couple, issue private Groom/Bride PINs for blind in-office Part 2 assessments, run Walk-In Kiosk Mode, and review private Counselor Comparison Reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeMunicipalityId === 'all' && filterableMunicipalities.length > 1 && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs">
              <Building2 className="w-3.5 h-3.5 text-sky-700 shrink-0" />
              <select
                aria-label="Filter Couple Pending by municipality"
                value={selectedMuniFilter}
                onChange={(e) => setSelectedMuniFilter(e.target.value)}
                className="bg-transparent text-slate-800 font-semibold focus:outline-none cursor-pointer max-w-[180px]"
              >
                <option value="all">
                  All Municipalities ({filterableMunicipalities.length})
                </option>
                {filterableMunicipalities.map((m) => {
                  const cnt = pendingCountByMuni.get(m.id) || 0;
                  return (
                    <option key={m.id} value={m.id}>
                      {m.name}
                      {cnt > 0 ? ` (${cnt})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-900 whitespace-nowrap"
            title="Auto-syncs every 12 seconds so Groom & Bride phone submissions appear live"
          >
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-70" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600" />
            </span>
            <span>
              {syncing
                ? 'Syncing...'
                : lastSyncedAt
                ? `Live Sync · ${lastSyncedAt}`
                : 'Live Sync'}
            </span>
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={() => refreshAll()}
            className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {canOperateActiveScope && !isViewOnly && (
            <>
              <button
                type="button"
                disabled={editableMunicipalities.length === 0}
                onClick={() => {
                  setWalkInMuniId(
                    activeMunicipalityId !== 'all' && canOperateCouplesInMuni(activeMunicipalityId)
                      ? activeMunicipalityId
                      : editableMunicipalities[0]?.id || ''
                  );
                  setQrPosterScope(
                    isSuperAdmin && activeMunicipalityId === 'all' ? 'provincial' : 'municipal'
                  );
                  setShowWalkInQrModal(true);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40"
              >
                <QrCode className="w-3.5 h-3.5 text-sky-700" />
                <span>QR &amp; Online Link</span>
              </button>

              <button
                type="button"
                disabled={editableMunicipalities.length === 0}
                onClick={() => {
                  setTargetMuniId(
                    activeMunicipalityId !== 'all' && canOperateCouplesInMuni(activeMunicipalityId)
                      ? activeMunicipalityId
                      : editableMunicipalities[0]?.id || ''
                  );
                  setShowCreateForm((v) => !v);
                }}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40"
              >
                <Plus className="w-4 h-4" />
                <span>New Couple / Walk-In</span>
              </button>
            </>
          )}
        </div>
      </div>
      </StickyTabHeader>

      {isMunicipalAssistant && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 text-xs text-sky-900">
          <strong>Municipal Assistant Mode:</strong> You can register couples, share QR links, unlock in-office PINs, and launch Kiosk Mode. Deleting records, overriding partner conflicts, and viewing confidential Part 2 Counselor Reports are reserved for the Municipal Encoder.
        </div>
      )}

      {(isViewOnly || !canOperateActiveScope) && (
        <div className="bg-slate-100 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700">
          <strong>View-Only Mode:</strong> You are inspecting couple progress within your assigned jurisdiction. Editing, PIN issuance, and confidential counselor answers are locked.
        </div>
      )}

      {municipalities.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900">
          No municipalities created yet. Ask the Super Admin to create a municipality first before generating couple QR codes.
        </div>
      )}

      {/* Create Couple Modal / Inline Card */}
      {showCreateForm && canOperateActiveScope && (
        <form
          onSubmit={handleCreateCouple}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Register Couple / Walk-In Intake Case
            </h2>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(isSuperAdmin || editableMunicipalities.length > 1) &&
                activeMunicipalityId === 'all' && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Municipality <span className="text-rose-600">*</span>
                    </label>
                    <select
                      required
                      value={targetMuniId}
                      onChange={(e) => setTargetMuniId(e.target.value)}
                      className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                    >
                      {editableMunicipalities.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tentative Marriage Date <span className="text-rose-600">*</span>
                </label>
                <DateInputMmDdYyyy
                  required
                  min={minTentativeMarriageDate}
                  value={weddingDate}
                  onChange={(val) => {
                    setWeddingDate(val);
                    if (createError) setCreateError(null);
                  }}
                  className="w-full p-2.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Future date only — more than 10 days from today (earliest:{' '}
                  {formatDateMmDdYyyy(minTentativeMarriageDate)}).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="flex flex-col justify-between gap-3 p-3.5 rounded-xl bg-slate-50/70 border border-slate-200">
                <StructuredNameFields
                  title="Groom's Legal Name"
                  value={groomParts}
                  onChange={setGroomParts}
                  includeSuffix={true}
                  compact
                />
                <div className="pt-2 border-t border-slate-200 space-y-1">
                  <label className="block font-semibold text-slate-700">
                    Groom&apos;s Date of Birth <span className="text-rose-600">*</span>
                  </label>
                  <DateInputMmDdYyyy
                    required
                    max={maxBirthDateForWedding}
                    value={groomDob}
                    onChange={(val) => {
                      setGroomDob(val);
                      if (createError) setCreateError(null);
                    }}
                    className="w-full p-2 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                  />
                  {(() => {
                    const gBracket = getAgeLegalBracket(
                      calculateAgeOnDate(groomDob, weddingDate || undefined)
                    );
                    if (!gBracket) return null;
                    return (
                      <p
                        className={`text-[11px] font-semibold ${
                          gBracket.severity === 'critical'
                            ? 'text-rose-700'
                            : gBracket.severity === 'warning'
                            ? 'text-amber-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {gBracket.label}
                      </p>
                    );
                  })()}
                </div>
              </div>

              <div className="flex flex-col justify-between gap-3 p-3.5 rounded-xl bg-slate-50/70 border border-slate-200">
                <StructuredNameFields
                  title="Bride's Legal Name"
                  value={brideParts}
                  onChange={setBrideParts}
                  includeSuffix={false}
                  compact
                />
                <div className="pt-2 border-t border-slate-200 space-y-1">
                  <label className="block font-semibold text-slate-700">
                    Bride&apos;s Date of Birth <span className="text-rose-600">*</span>
                  </label>
                  <DateInputMmDdYyyy
                    required
                    max={maxBirthDateForWedding}
                    value={brideDob}
                    onChange={(val) => {
                      setBrideDob(val);
                      if (createError) setCreateError(null);
                    }}
                    className="w-full p-2 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                  />
                  {(() => {
                    const bBracket = getAgeLegalBracket(
                      calculateAgeOnDate(brideDob, weddingDate || undefined)
                    );
                    if (!bBracket) return null;
                    return (
                      <p
                        className={`text-[11px] font-semibold ${
                          bBracket.severity === 'critical'
                            ? 'text-rose-700'
                            : bBracket.severity === 'warning'
                            ? 'text-amber-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {bBracket.label}
                      </p>
                    );
                  })()}
                </div>
              </div>
            </div>

            {createError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{createError}</span>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {creating ? 'Creating...' : 'Create Couple & Open QR'}
            </button>
          </div>
        </form>
      )}

      {/* Compact Stage Filter Strip + Live Search + PMOC Hub Handoff Link */}
      <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-2xs space-y-2.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          {/* Actionable Pipeline Stage Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: 'all' as const,
                  label: 'All Pending',
                  count: pendingStageCounts.all,
                  activeCls: 'bg-slate-900 border-slate-900 text-white',
                  idleCls: 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100',
                },
                {
                  id: 'needs_reconcile' as const,
                  label: 'Needs Reconciliation',
                  count: pendingStageCounts.needs_reconcile,
                  activeCls: 'bg-rose-700 border-rose-700 text-white',
                  idleCls:
                    pendingStageCounts.needs_reconcile > 0
                      ? 'bg-rose-50 border-rose-200 text-rose-900 hover:bg-rose-100'
                      : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100',
                },
                {
                  id: 'ready_part2' as const,
                  label: 'Ready for Part 2 PIN',
                  count: pendingStageCounts.ready_part2,
                  activeCls: 'bg-amber-600 border-amber-600 text-white',
                  idleCls:
                    pendingStageCounts.ready_part2 > 0
                      ? 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                      : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100',
                },
                {
                  id: 'part2_in_progress' as const,
                  label: 'Part 2 In Progress',
                  count: pendingStageCounts.part2_in_progress,
                  activeCls: 'bg-sky-700 border-sky-700 text-white',
                  idleCls:
                    pendingStageCounts.part2_in_progress > 0
                      ? 'bg-sky-50 border-sky-200 text-sky-900 hover:bg-sky-100'
                      : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100',
                },
                {
                  id: 'awaiting_part1' as const,
                  label: 'Awaiting Part 1',
                  count: pendingStageCounts.awaiting_part1,
                  activeCls: 'bg-slate-800 border-slate-800 text-white',
                  idleCls: 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100',
                },
              ] as const
            ).map((pill) => {
              const active = pendingStageFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setPendingStageFilter(pill.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                    active ? pill.activeCls : pill.idleCls
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono-tabular font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-white/80 text-slate-800'
                    }`}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search + Graduated Link */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={pendingSearch}
                onChange={(e) => setPendingSearch(e.target.value)}
                placeholder="Search groom, bride, code..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              {pendingSearch && (
                <button
                  type="button"
                  onClick={() => setPendingSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Clear pending search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {graduatedPart2Count > 0 && onGoToPMOCHub && (
              <button
                type="button"
                onClick={onGoToPMOCHub}
                className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition"
                title="Couples who finished Part 2 moved automatically to PMOC Hub"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="font-mono-tabular font-bold">{graduatedPart2Count}</span>
                <span>in PMOC Hub</span>
                <ArrowRight className="w-3 h-3 text-emerald-700" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Couples Queue (Unfinished Part 1 / Part 2) */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        {activeIntakeCouples.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">
              {graduatedPart2Count > 0
                ? 'All registered couples have completed Part 2'
                : 'No active Part 1 / Part 2 couple cases yet'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {graduatedPart2Count > 0
                ? 'Couples who completed Part 2 automatically move to PMOC Hub for drag-and-drop scheduling, session attendance, and certificate printing.'
                : 'Create a couple case (or print the Walk-In Desk QR) to collect Part 1 on phones and unlock Part 2 at the office with unique PINs.'}
            </p>
            {graduatedPart2Count > 0 && onGoToPMOCHub && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onGoToPMOCHub}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>Go to PMOC Hub</span>
                </button>
              </div>
            )}
          </div>
        ) : filteredPendingCouples.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">
              No pending couples match your current filter
            </p>
            <p className="text-xs text-slate-500">
              Try switching to All Pending or clearing your search box.
            </p>
            <button
              type="button"
              onClick={() => {
                setPendingStageFilter('all');
                setPendingSearch('');
              }}
              className="mt-1 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Native Couple Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-200">
              {filteredPendingCouples.map(
                ({
                  couple: cp,
                  muni,
                  check,
                  p2Count,
                  p1BothDone,
                  p2GroomDone,
                  p2BrideDone,
                  stageBucket,
                }) => {
                  const openCoupleModal = () => {
                    const canOperateCp = canOperateCouplesInMuni(cp.municipalityId);
                    const canSeePart2 = canEncoderWriteInMuni(cp.municipalityId);
                    setModalTab(
                      !canOperateCp
                        ? 'part1_sync'
                        : canSeePart2 && (p2GroomDone || p2BrideDone)
                        ? 'part2_counselor'
                        : check.unresolvedCount > 0
                        ? 'part1_sync'
                        : 'qr_checkin'
                    );
                    setPaperParty(null);
                    setCounselorNoteDraft(cp.intake.counselorNotes || '');
                    setSelectedCoupleId(cp.id);
                  };

                  const accentBorder =
                    stageBucket === 'needs_reconcile'
                      ? 'border-l-4 border-l-rose-500'
                      : stageBucket === 'ready_part2'
                      ? 'border-l-4 border-l-amber-500'
                      : stageBucket === 'part2_in_progress'
                      ? 'border-l-4 border-l-sky-500'
                      : 'border-l-4 border-l-slate-300';

                  return (
                    <div key={cp.id} className={`p-4 space-y-3 bg-white ${accentBorder}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-tabular text-xs font-extrabold text-slate-900">
                              {cp.registrationNo}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              · {muni ? muni.name : 'Municipality'}
                            </span>
                            {cp.isSandbox && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[9.5px] font-bold">
                                <FlaskConical className="w-2.5 h-2.5" />
                                SBX
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-bold text-slate-900 mt-0.5 leading-snug">
                            {cp.groomLabel} &amp; {cp.brideLabel}
                          </p>
                          {cp.targetWeddingDate && (
                            <p className="text-[10.5px] text-slate-500 font-mono-tabular mt-0.5 inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-slate-400" />
                              <span>Wedding: {formatDateMmDdYyyy(cp.targetWeddingDate)}</span>
                            </p>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold shrink-0 border ${
                            stageBucket === 'needs_reconcile'
                              ? 'bg-rose-50 border-rose-200 text-rose-800'
                              : stageBucket === 'ready_part2'
                              ? 'bg-amber-50 border-amber-200 text-amber-900'
                              : stageBucket === 'part2_in_progress'
                              ? 'bg-sky-50 border-sky-200 text-sky-900'
                              : 'bg-slate-100 border-slate-200 text-slate-700'
                          }`}
                        >
                          {stageBucket === 'needs_reconcile'
                            ? `${check.unresolvedCount} Mismatch${check.unresolvedCount === 1 ? '' : 'es'}`
                            : stageBucket === 'ready_part2'
                            ? 'Ready for PIN'
                            : stageBucket === 'part2_in_progress'
                            ? 'Part 2 Active'
                            : 'Awaiting Part 1'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                          <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                            Part 1 Phone Sync
                          </span>
                          <p className="text-slate-700">
                            G: <strong>{cp.intake.groomSubmittedAt ? 'Done' : 'Pending'}</strong> · B:{' '}
                            <strong>{cp.intake.brideSubmittedAt ? 'Done' : 'Pending'}</strong>
                          </p>
                          {check.unresolvedCount > 0 ? (
                            <span className="text-rose-700 font-bold inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>
                                {check.unresolvedCount} mismatch
                                {check.unresolvedCount === 1 ? '' : 'es'}
                              </span>
                            </span>
                          ) : p1BothDone ? (
                            <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>Matched</span>
                            </span>
                          ) : (
                            <span className="text-slate-400">Awaiting Part 1</span>
                          )}
                        </div>

                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                          <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                            Part 2 In-Office
                          </span>
                          {p2Count === 0 ? (
                            <span className="text-slate-400">No Part 2</span>
                          ) : p2GroomDone && p2BrideDone ? (
                            <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>Both Sealed</span>
                            </span>
                          ) : cp.intake.part2Unlocked ? (
                            <>
                              <span className="text-sky-800 font-bold block">PINs Active</span>
                              <span className="font-mono-tabular text-[11px] text-slate-700 block">
                                G: {p2GroomDone ? 'Sealed' : cp.intake.part2GroomPin || '—'} · B:{' '}
                                {p2BrideDone ? 'Sealed' : cp.intake.part2BridePin || '—'}
                              </span>
                            </>
                          ) : (
                            <span className="text-slate-500 inline-flex items-center gap-1">
                              <Lock className="w-3 h-3 text-slate-400" />
                              <span>Office Locked</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={openCoupleModal}
                          className="flex-1 min-h-[42px] px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                          <span>
                            {canOperateCouplesInMuni(cp.municipalityId)
                              ? stageBucket === 'needs_reconcile'
                                ? 'Reconcile Answers'
                                : stageBucket === 'ready_part2'
                                ? 'Unlock Part 2 PINs'
                                : 'Open QR / Check-In & PINs'
                              : 'Inspect Couple'}
                          </span>
                        </button>

                        {canEncoderWriteInMuni(cp.municipalityId) && (
                          <button
                            type="button"
                            onClick={() => onOpenCertificate(cp)}
                            aria-label="Certificate Preview"
                            className="w-11 h-[42px] border border-slate-200 hover:bg-slate-100 rounded-xl text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <Award className="w-4 h-4" />
                          </button>
                        )}

                        {canEncoderWriteInMuni(cp.municipalityId) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`Delete couple case ${cp.registrationNo}?`)) {
                                deleteCoupleCase(cp.id);
                              }
                            }}
                            aria-label="Delete couple case"
                            className="w-11 h-[42px] border border-slate-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 rounded-xl flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }
              )}
            </div>

            {/* Desktop Table (md+) — Clickable rows with crisp visual stage cues */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Couple &amp; Code</th>
                    <th className="py-3 px-4">Part 1 (Phone Sync)</th>
                    <th className="py-3 px-4">Part 2 (In-Office PINs)</th>
                    <th className="py-3 px-4">Next Step</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredPendingCouples.map(
                    ({
                      couple: cp,
                      muni,
                      check,
                      p2Count,
                      p1BothDone,
                      p2GroomDone,
                      p2BrideDone,
                      stageBucket,
                    }) => {
                      const openRowModal = () => {
                        const canOperateCp = canOperateCouplesInMuni(cp.municipalityId);
                        const canSeePart2 = canEncoderWriteInMuni(cp.municipalityId);
                        setModalTab(
                          !canOperateCp
                            ? 'part1_sync'
                            : canSeePart2 && (p2GroomDone || p2BrideDone)
                            ? 'part2_counselor'
                            : check.unresolvedCount > 0
                            ? 'part1_sync'
                            : 'qr_checkin'
                        );
                        setPaperParty(null);
                        setCounselorNoteDraft(cp.intake.counselorNotes || '');
                        setSelectedCoupleId(cp.id);
                      };

                      return (
                        <tr
                          key={cp.id}
                          onClick={openRowModal}
                          className={`hover:bg-slate-50/90 transition-colors cursor-pointer ${
                            stageBucket === 'needs_reconcile'
                              ? 'bg-rose-50/20'
                              : stageBucket === 'ready_part2'
                              ? 'bg-amber-50/20'
                              : ''
                          }`}
                        >
                          <td className="py-3.5 px-4">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-slate-900">
                                  {cp.groomLabel} &amp; {cp.brideLabel}
                                </span>
                                {cp.isSandbox && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[9.5px] font-bold">
                                    <FlaskConical className="w-2.5 h-2.5" />
                                    SBX
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 font-mono-tabular">
                                <span className="font-semibold text-slate-700">
                                  {cp.registrationNo}
                                </span>
                                <span className="font-sans">
                                  · {muni ? muni.name : 'Municipality'}
                                </span>
                                {cp.targetWeddingDate && (
                                  <span className="inline-flex items-center gap-1">
                                    · Wedding {formatDateMmDdYyyy(cp.targetWeddingDate)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 space-y-1">
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <span
                                className={`px-1.5 py-0.5 rounded font-semibold ${
                                  cp.intake.groomSubmittedAt
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-500 border border-slate-200'
                                }`}
                              >
                                G: {cp.intake.groomSubmittedAt ? 'Done' : 'Pending'}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded font-semibold ${
                                  cp.intake.brideSubmittedAt
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-500 border border-slate-200'
                                }`}
                              >
                                B: {cp.intake.brideSubmittedAt ? 'Done' : 'Pending'}
                              </span>
                            </div>
                            {check.unresolvedCount > 0 ? (
                              <span className="text-rose-700 font-semibold flex items-center gap-1">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                <span className="tabular-nums">
                                  {check.unresolvedCount} mismatch
                                  {check.unresolvedCount === 1 ? '' : 'es'}
                                </span>
                              </span>
                            ) : p1BothDone ? (
                              <span className="text-emerald-700 font-semibold flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Matched</span>
                              </span>
                            ) : (
                              <span className="text-slate-400">Awaiting Part 1</span>
                            )}
                          </td>

                          <td className="py-3.5 px-4">
                            {p2Count === 0 ? (
                              <span className="text-slate-400">No Part 2 questions</span>
                            ) : p2GroomDone && p2BrideDone ? (
                              <span className="text-emerald-700 font-semibold flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Both Sealed</span>
                              </span>
                            ) : cp.intake.part2Unlocked ? (
                              <div className="space-y-1">
                                <span className="text-sky-800 font-semibold block">
                                  Unlocked · PINs Active
                                </span>
                                <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular">
                                  <span className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-900">
                                    G: {p2GroomDone ? 'Sealed' : cp.intake.part2GroomPin || '—'}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-900">
                                    B: {p2BrideDone ? 'Sealed' : cp.intake.part2BridePin || '—'}
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-500 flex items-center gap-1">
                                <Lock className="w-3.5 h-3.5 text-slate-400" />
                                <span>Office Locked</span>
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                                stageBucket === 'needs_reconcile'
                                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                                  : stageBucket === 'ready_part2'
                                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                                  : stageBucket === 'part2_in_progress'
                                  ? 'bg-sky-50 border-sky-200 text-sky-900'
                                  : 'bg-slate-100 border-slate-200 text-slate-700'
                              }`}
                            >
                              {stageBucket === 'needs_reconcile'
                                ? 'Reconcile Part 1'
                                : stageBucket === 'ready_part2'
                                ? 'Issue Part 2 PINs'
                                : stageBucket === 'part2_in_progress'
                                ? 'Awaiting Part 2 Submit'
                                : 'Complete Part 1'}
                            </span>
                          </td>

                          <td
                            className="py-3.5 px-4 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={openRowModal}
                                className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>
                                  {canOperateCouplesInMuni(cp.municipalityId)
                                    ? stageBucket === 'needs_reconcile'
                                      ? 'Reconcile'
                                      : stageBucket === 'ready_part2'
                                      ? 'Unlock PINs'
                                      : 'Open'
                                    : 'Inspect'}
                                </span>
                              </button>

                              {canEncoderWriteInMuni(cp.municipalityId) && (
                                <button
                                  type="button"
                                  onClick={() => onOpenCertificate(cp)}
                                  title="Certificate Preview"
                                  className="p-1.5 border border-slate-200 hover:bg-slate-100 rounded-lg text-slate-700 cursor-pointer"
                                >
                                  <Award className="w-4 h-4" />
                                </button>
                              )}

                              {canEncoderWriteInMuni(cp.municipalityId) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (confirm(`Delete couple case ${cp.registrationNo}?`)) {
                                      deleteCoupleCase(cp.id);
                                    }
                                  }}
                                  title="Delete"
                                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    }
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Walk-In & Provincial Online Application QR Code Modal */}
      {showWalkInQrModal && editableMunicipalities.length > 0 && (() => {
        const muni =
          editableMunicipalities.find((m) => m.id === walkInMuniId) ||
          editableMunicipalities[0];
        const isProvincialPoster = qrPosterScope === 'provincial';
        const activePosterUrl = isProvincialPoster
          ? buildProvincialApplyLink()
          : buildWalkInPosterLink(muni.id);
        return (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-xl p-6 space-y-4">
              <div className="no-print flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {isProvincialPoster
                      ? 'Shared Provincial Online Link'
                      : 'Municipal Walk-In Desk QR'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isProvincialPoster
                      ? 'One link for the whole province — couples pick their municipality first.'
                      : 'Display this QR at your counter to auto-lock couples to your municipality.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowWalkInQrModal(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="no-print grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setQrPosterScope('provincial')}
                  className={`py-1.5 px-2.5 font-semibold rounded-md transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    isProvincialPoster
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 text-sky-700" />
                  <span>Provincial Online</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQrPosterScope('municipal')}
                  className={`py-1.5 px-2.5 font-semibold rounded-md transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    !isProvincialPoster
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Municipal Desk</span>
                </button>
              </div>

              {!isProvincialPoster && editableMunicipalities.length > 1 && (
                <div className="no-print">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Municipality Desk
                  </label>
                  <select
                    value={muni.id}
                    onChange={(e) => setWalkInMuniId(e.target.value)}
                    className="w-full p-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {editableMunicipalities.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="poster-print-area flex flex-col items-center bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-center">
                <IupodOfficialLogo variant="full" className="h-11 w-auto" />
                <div className="space-y-0.5">
                  <p className="font-friendly-display text-sm font-bold text-slate-900">
                    {isProvincialPoster
                      ? 'Province of Iloilo · Online PMOC Application'
                      : `Municipality of ${muni.name}, Province of Iloilo`}
                  </p>
                  <p className="text-xs text-slate-500">
                    {isProvincialPoster
                      ? 'Scan or open this link, choose your municipality, and complete your PMOC Intake'
                      : 'Scan to start your Pre-Marriage Orientation & Counseling (PMOC) Intake'}
                  </p>
                </div>
                <QrCodeBox
                  value={activePosterUrl}
                  size={200}
                  label={
                    isProvincialPoster
                      ? 'Province of Iloilo · Online PMOC Intake'
                      : `PMOC Walk-In · Municipality of ${muni.name}`
                  }
                />
                <p className="font-mono-tabular text-[11px] text-slate-600 text-center break-all">
                  {activePosterUrl}
                </p>
              </div>

              <div className="no-print flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText('walkin_qr', activePosterUrl)}
                  className="flex-1 py-2.5 px-3 border border-slate-300 hover:bg-slate-50 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'walkin_qr' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedKey === 'walkin_qr'
                      ? 'Copied Link'
                      : isProvincialPoster
                      ? 'Copy Provincial Link'
                      : 'Copy Walk-In Link'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Print Poster
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Inspection, 1-QR, PIN Check-In & Counselor Report Modal */}
      {selectedCouple && (() => {
        const form = getFormForCouple(selectedCouple);
        const matchSummary = evaluatePartnerDiscrepancies(form.fields, selectedCouple.intake);
        const part2Summary = evaluatePart2CounselorComparison(form.fields, selectedCouple.intake);
        const part1Fields = form.fields.filter((f) => getFieldStage(f) === 'part1_pre_intake');
        const part2Fields = form.fields.filter((f) => getFieldStage(f) === 'part2_office_exam');

        const sharedQrUrl = buildSharedQrLink(selectedCouple.registrationNo);
        const groomUrl = buildPhoneLink(selectedCouple.registrationNo, 'groom');
        const brideUrl = buildPhoneLink(selectedCouple.registrationNo, 'bride');

        const p2GroomDone = Boolean(selectedCouple.intake.part2GroomSubmittedAt);
        const p2BrideDone = Boolean(selectedCouple.intake.part2BrideSubmittedAt);

        return (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-xl overflow-hidden pb-safe sm:pb-0">
              {/* Modal Header */}
              <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono-tabular font-bold text-slate-900">
                      {selectedCouple.registrationNo}
                    </span>
                    <span>·</span>
                    <span>{selectedCouple.status}</span>
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                    {selectedCouple.groomLabel} &amp; {selectedCouple.brideLabel}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCoupleId(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Sub-Tabs */}
              <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2">
                {canOperateCouplesInMuni(selectedCouple.municipalityId) && (
                  <button
                    type="button"
                    onClick={() => setModalTab('qr_checkin')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                      modalTab === 'qr_checkin'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    1-QR Code, PINs &amp; Kiosk
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setModalTab('part1_sync')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                    modalTab === 'part1_sync'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  Part 1 Reconciliation ({matchSummary.unresolvedCount})
                </button>
                {canEncoderWriteInMuni(selectedCouple.municipalityId) && (
                  <button
                    type="button"
                    onClick={() => setModalTab('part2_counselor')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                      modalTab === 'part2_counselor'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    Part 2 Counselor Report &amp; Paper Entry
                  </button>
                )}
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {/* TAB 1: 1-QR, OFFICE PINs & KIOSK MODE */}
                {modalTab === 'qr_checkin' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                      {/* 1 Shared Couple QR Code */}
                      <div className="lg:col-span-5 border border-slate-200 rounded-xl p-5 flex flex-col items-center text-center space-y-3 bg-slate-50/40">
                        <h3 className="text-sm font-bold text-slate-900">
                          1 Shared QR Code (Groom &amp; Bride)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Both Groom and Bride scan this single QR code and select who is answering.
                        </p>
                        <QrCodeBox
                          value={sharedQrUrl}
                          size={180}
                          label={`Code: ${selectedCouple.registrationNo}`}
                        />
                        <div className="w-full flex flex-col gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => copyText('shared_qr', sharedQrUrl)}
                            className="w-full py-2 px-3 border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {copiedKey === 'shared_qr' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {copiedKey === 'shared_qr' ? 'Copied Shared Link' : 'Copy Shared QR Link'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCoupleId(null);
                              onOpenPhoneSimulator(selectedCouple.registrationNo, null, false);
                            }}
                            className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Open 1-QR Partner Gate
                          </button>
                        </div>
                      </div>

                      {/* In-Office Check-In, Personal Part 2 PINs & Walk-In Kiosk */}
                      <div className="lg:col-span-7 space-y-4">
                        <div className="border border-slate-200 rounded-xl p-5 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                                <KeyRound className="w-4 h-4 text-sky-700" />
                                <span>In-Office Part 2 Check-In &amp; Personal PINs</span>
                              </h3>
                              <p className="text-xs text-slate-500 mt-0.5">
                                Only unlock when both partners are physically present at your office. Each gets their own 4-digit PIN.
                              </p>
                            </div>

                            {!selectedCouple.intake.part2Unlocked && (
                              <button
                                type="button"
                                disabled={unlockingId === selectedCouple.id}
                                onClick={async () => {
                                  setUnlockingId(selectedCouple.id);
                                  await unlockPart2ForCouple(selectedCouple.id);
                                  setUnlockingId(null);
                                }}
                                className="px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                              >
                                {unlockingId === selectedCouple.id
                                  ? 'Unlocking...'
                                  : 'Check In & Generate PINs'}
                              </button>
                            )}
                          </div>

                          {!selectedCouple.intake.part2Unlocked ? (
                            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 flex items-center gap-2.5">
                              <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                              <span>
                                Part 2 is currently locked so the couple cannot view or answer office questions early from home.
                              </span>
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {/* Groom PIN Box */}
                              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-2">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-bold text-slate-900">Groom Office PIN</span>
                                  <span className="text-slate-500">
                                    {p2GroomDone ? 'Sealed' : 'Active'}
                                  </span>
                                </div>
                                {p2GroomDone ? (
                                  <p className="text-xs font-semibold text-emerald-700">
                                    Submitted ({selectedCouple.intake.part2GroomVia || 'phone'}) · PIN Consumed
                                  </p>
                                ) : (
                                  <>
                                    <p className="text-2xl font-mono-tabular font-extrabold tracking-widest text-slate-900">
                                      {selectedCouple.intake.part2GroomPin || '—'}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => regeneratePartnerPin(selectedCouple.id, 'groom')}
                                      className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                                    >
                                      Regenerate Groom PIN
                                    </button>
                                  </>
                                )}
                              </div>

                              {/* Bride PIN Box */}
                              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-2">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-bold text-slate-900">Bride Office PIN</span>
                                  <span className="text-slate-500">
                                    {p2BrideDone ? 'Sealed' : 'Active'}
                                  </span>
                                </div>
                                {p2BrideDone ? (
                                  <p className="text-xs font-semibold text-emerald-700">
                                    Submitted ({selectedCouple.intake.part2BrideVia || 'phone'}) · PIN Consumed
                                  </p>
                                ) : (
                                  <>
                                    <p className="text-2xl font-mono-tabular font-extrabold tracking-widest text-slate-900">
                                      {selectedCouple.intake.part2BridePin || '—'}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => regeneratePartnerPin(selectedCouple.id, 'bride')}
                                      className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                                    >
                                      Regenerate Bride PIN
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          )}

                          {p2GroomDone && p2BrideDone && (
                            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                              <div className="flex items-start gap-2 text-emerald-950">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                <div>
                                  <p className="font-bold">
                                    Part 2 Complete — Ready in PMOC Hub!
                                  </p>
                                  <p className="text-[11px] text-emerald-800">
                                    Both Groom and Bride have sealed Part 2. Assign them to a PMOC schedule in PMOC Hub.
                                  </p>
                                </div>
                              </div>
                              {onGoToPMOCHub && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCoupleId(null);
                                    onGoToPMOCHub();
                                  }}
                                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <ClipboardCheck className="w-3.5 h-3.5" />
                                  <span>Open PMOC Hub</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Shared Office Kiosk Launcher (For walk-ins without phones) */}
                        <div className="border border-slate-200 rounded-xl p-5 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                                <MonitorSmartphone className="w-4 h-4 text-slate-700" />
                                <span>Office Kiosk Mode (No Smartphone Walk-Ins)</span>
                              </h3>
                              <p className="text-xs text-slate-500 mt-0.5">
                                Use an office tablet or desktop. Auto-wipes and returns to the PIN gate after Groom submits so Bride can safely answer on the same device.
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCoupleId(null);
                                onOpenPhoneSimulator(selectedCouple.registrationNo, null, true);
                              }}
                              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              Launch Shared Office Kiosk
                            </button>

                            <button
                              type="button"
                              onClick={() => copyText('groom_direct', groomUrl)}
                              className="px-3 py-2 border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 rounded-lg cursor-pointer flex items-center gap-1.5"
                            >
                              <Smartphone className="w-3.5 h-3.5 text-sky-700" />
                              <span>{copiedKey === 'groom_direct' ? 'Copied' : 'Groom Link'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => copyText('bride_direct', brideUrl)}
                              className="px-3 py-2 border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 rounded-lg cursor-pointer flex items-center gap-1.5"
                            >
                              <Smartphone className="w-3.5 h-3.5 text-rose-700" />
                              <span>{copiedKey === 'bride_direct' ? 'Copied' : 'Bride Link'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: PART 1 RECONCILIATION */}
                {modalTab === 'part1_sync' && (
                  <div className="space-y-6">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          Part 1 Partner Match Verification ({matchSummary.discrepancies.length} conflict{matchSummary.discrepancies.length === 1 ? '' : 's'})
                        </h3>
                        <span className="text-xs text-slate-500 tabular-nums">
                          {matchSummary.matchedCount} matched directly · {Object.keys(selectedCouple.intake.resolutions || {}).length} resolved
                        </span>
                      </div>

                      {matchSummary.discrepancies.length === 0 ? (
                        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600">
                          {selectedCouple.intake.groomSubmittedAt && selectedCouple.intake.brideSubmittedAt
                            ? 'No conflicts detected. Every Part 1 question marked "Must Match Partner" matches between Groom and Bride.'
                            : 'Discrepancy check will run automatically once both Groom and Bride submit Part 1.'}
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {matchSummary.discrepancies.map((item) => {
                            const qId = item.question.id;
                            const isBusy = resolvingQId === qId;

                            return (
                              <div
                                key={qId}
                                className="border border-rose-200 bg-rose-50/40 rounded-xl p-4 space-y-3"
                              >
                                <div>
                                  <p className="text-xs font-bold text-rose-800 flex items-center gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    Mismatch on Required Shared Question
                                  </p>
                                  <p className="text-sm font-bold text-slate-900 mt-1">
                                    {item.question.label}
                                  </p>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                  <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                                    <span className="text-[11px] font-semibold text-slate-500 block">
                                      Groom Answered:
                                    </span>
                                    <p className="text-sm font-bold text-slate-900">
                                      {formatAnswerForDisplay(item.groomValue)}
                                    </p>
                                    {canEncoderWriteInMuni(selectedCouple.municipalityId) && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleResolve(selectedCouple, item, 'accepted_groom')}
                                        className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                                      >
                                        Adopt Groom&apos;s Answer
                                      </button>
                                    )}
                                  </div>

                                  <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                                    <span className="text-[11px] font-semibold text-slate-500 block">
                                      Bride Answered:
                                    </span>
                                    <p className="text-sm font-bold text-slate-900">
                                      {formatAnswerForDisplay(item.brideValue)}
                                    </p>
                                    {canEncoderWriteInMuni(selectedCouple.municipalityId) && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleResolve(selectedCouple, item, 'accepted_bride')}
                                        className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                                      >
                                        Adopt Bride&apos;s Answer
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {canEncoderWriteInMuni(selectedCouple.municipalityId) ? (
                                  <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                                    <span className="text-[11px] font-semibold text-slate-600 block">
                                      Or Enter Jointly Agreed Answer &amp; Resolution Note:
                                    </span>
                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                      <input
                                        type={item.question.type === 'date' ? 'date' : 'text'}
                                        value={customOverrides[qId] || ''}
                                        onChange={(e) =>
                                          setCustomOverrides((p) => ({ ...p, [qId]: e.target.value }))
                                        }
                                        placeholder="Type agreed final answer..."
                                        className="sm:col-span-5 text-xs px-2.5 py-2 border border-slate-300 rounded-lg"
                                      />
                                      <input
                                        type="text"
                                        value={resolutionNotes[qId] || ''}
                                        onChange={(e) =>
                                          setResolutionNotes((p) => ({ ...p, [qId]: e.target.value }))
                                        }
                                        placeholder="Optional note (e.g. verified with couple)"
                                        className="sm:col-span-4 text-xs px-2.5 py-2 border border-slate-300 rounded-lg"
                                      />
                                      <button
                                        type="button"
                                        disabled={isBusy || !customOverrides[qId]?.trim()}
                                        onClick={() => handleResolve(selectedCouple, item, 'joint_override')}
                                        className="sm:col-span-3 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-40"
                                      >
                                        Save Resolution
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <p className="text-[11px] font-semibold text-amber-800">
                                    Conflict resolution is restricted to the Municipal Encoder or Counselor.
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="space-y-3">
                      <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-2">
                        Part 1 Complete Intake Comparison
                      </h3>
                      {part1Fields.length === 0 ? (
                        <p className="text-xs text-slate-500">No Part 1 fields defined yet.</p>
                      ) : (
                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                                <th className="py-2.5 px-3">Question</th>
                                <th className="py-2.5 px-3">Groom</th>
                                <th className="py-2.5 px-3">Bride</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {part1Fields.map((q) => {
                                const resRecord = selectedCouple.intake.resolutions?.[q.id];
                                const singleMatrixInfo = getSingleMatrixQuestionInfo(q);
                                return (
                                  <tr key={q.id}>
                                    <td className="py-2.5 px-3 font-medium text-slate-800">
                                      <div>{singleMatrixInfo.combinedLabel}</div>
                                      {resRecord && (
                                        <div className="text-[11px] text-emerald-700 mt-0.5">
                                          Resolved by {resRecord.resolvedBy}
                                          {resRecord.note ? ` · ${resRecord.note}` : ''}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-slate-700 align-top">
                                      {q.audience === 'bride_only' ? (
                                        '— (Bride only)'
                                      ) : q.type === 'likert_matrix' ? (
                                        (() => {
                                          const parsed = parseMatrixAnswerValue(
                                            selectedCouple.intake.groomAnswers[q.id]
                                          );
                                          const entries = Object.entries(parsed).filter(([, e]) =>
                                            Boolean(e.rating)
                                          );
                                          if (entries.length === 0) return '—';
                                          return (
                                            <div className="space-y-1.5">
                                              {entries.map(([stmt, e]) => (
                                                <div key={stmt} className="leading-snug">
                                                  {!singleMatrixInfo.isSingleStatement && (
                                                    <span className="text-slate-600">{stmt}: </span>
                                                  )}
                                                  <strong className="text-slate-900">{e.rating}</strong>
                                                  {e.reason?.trim() && (
                                                    <div className="text-[11px] text-slate-500">
                                                      Reason: {e.reason.trim()}
                                                    </div>
                                                  )}
                                                </div>
                                              ))}
                                            </div>
                                          );
                                        })()
                                      ) : (
                                        formatAnswerForDisplay(
                                          selectedCouple.intake.groomAnswers[q.id]
                                        )
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-slate-700 align-top">
                                      {q.audience === 'groom_only' ? (
                                        '— (Groom only)'
                                      ) : q.type === 'likert_matrix' ? (
                                        (() => {
                                          const parsed = parseMatrixAnswerValue(
                                            selectedCouple.intake.brideAnswers[q.id]
                                          );
                                          const entries = Object.entries(parsed).filter(([, e]) =>
                                            Boolean(e.rating)
                                          );
                                          if (entries.length === 0) return '—';
                                          return (
                                            <div className="space-y-1.5">
                                              {entries.map(([stmt, e]) => (
                                                <div key={stmt} className="leading-snug">
                                                  {!singleMatrixInfo.isSingleStatement && (
                                                    <span className="text-slate-600">{stmt}: </span>
                                                  )}
                                                  <strong className="text-slate-900">{e.rating}</strong>
                                                  {e.reason?.trim() && (
                                                    <div className="text-[11px] text-slate-500">
                                                      Reason: {e.reason.trim()}
                                                    </div>
                                                  )}
                                                </div>
                                              ))}
                                            </div>
                                          );
                                        })()
                                      ) : (
                                        formatAnswerForDisplay(
                                          selectedCouple.intake.brideAnswers[q.id]
                                        )
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 3: PART 2 COUNSELOR REPORT & PAPER ENTRY */}
                {modalTab === 'part2_counselor' && (
                  <div className="space-y-6">
                    {/* Private Summary Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <ShieldAlert className="w-4 h-4 text-sky-700" />
                          <span>Confidential Counselor-Only Part 2 Comparison</span>
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Hidden from the couple. Use differing expectations and counseling flags below to guide the live PMOC session.
                        </p>
                      </div>

                      <div className="flex items-center gap-4 text-xs tabular-nums">
                        <span>
                          Aligned: <strong className="text-emerald-700">{part2Summary.alignedCount}</strong>
                        </span>
                        <span>
                          Different: <strong className="text-amber-700">{part2Summary.differingCount}</strong>
                        </span>
                        <span>
                          Counselor Flags: <strong className="text-rose-700">{part2Summary.totalFlags}</strong>
                        </span>
                      </div>
                    </div>

                    {/* Staff Paper Sheet Entry Fallback */}
                    <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                          <FileSpreadsheet className="w-4 h-4 text-slate-600" />
                          <span>Zero-Device Walk-In Fallback: Staff Paper Entry</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setPaperError(null);
                              setPaperParty(paperParty === 'groom' ? null : 'groom');
                              setPaperAnswers(selectedCouple.intake.part2GroomAnswers || {});
                            }}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                              paperParty === 'groom'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300'
                            }`}
                          >
                            {p2GroomDone ? 'Edit Groom Paper' : 'Encode Groom Paper'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPaperError(null);
                              setPaperParty(paperParty === 'bride' ? null : 'bride');
                              setPaperAnswers(selectedCouple.intake.part2BrideAnswers || {});
                            }}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                              paperParty === 'bride'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300'
                            }`}
                          >
                            {p2BrideDone ? 'Edit Bride Paper' : 'Encode Bride Paper'}
                          </button>
                        </div>
                      </div>

                      {paperParty && part2Fields.length > 0 && (
                        <div className="pt-3 border-t border-slate-200 space-y-3">
                          <p className="text-xs font-semibold text-slate-700">
                            Encoding Part 2 Paper Sheet for{' '}
                            <span className="text-sky-800 uppercase">{paperParty}</span>
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {part2Fields
                              .filter((f) => isFieldAvailableForParty(f, paperParty))
                              .map((q) => (
                                <div key={q.id} className="space-y-1 bg-white p-3 rounded-lg border border-slate-200">
                                  <label className="block text-xs font-semibold text-slate-800">
                                    {getSingleMatrixQuestionInfo(q).combinedLabel}
                                    {q.required && <span className="text-rose-500 ml-0.5">*</span>}
                                  </label>
                                  {renderPaperFieldControl(q, paperParty)}
                                </div>
                              ))}
                          </div>
                          {paperError && (
                            <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                              <span>{paperError}</span>
                            </div>
                          )}
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setPaperError(null);
                                setPaperParty(null);
                              }}
                              className="px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={savingPaper}
                              onClick={async () => {
                                const visibleFields = part2Fields.filter((f) =>
                                  isFieldAvailableForParty(f, paperParty)
                                );
                                const normalizedAnswers: Record<string, any> = { ...paperAnswers };
                                for (const q of visibleFields) {
                                  const rawVal = normalizedAnswers[q.id];
                                  if (q.type === 'likert_matrix') {
                                    const matrixErr = validateMatrixAnswer(
                                      q,
                                      rawVal,
                                      getSingleMatrixQuestionInfo(q).combinedLabel
                                    );
                                    if (matrixErr) {
                                      setPaperError(matrixErr);
                                      return;
                                    }
                                    normalizedAnswers[q.id] = parseMatrixAnswerValue(rawVal);
                                  } else if (q.required && !hasValue(rawVal)) {
                                    setPaperError(
                                      `Please complete required question "${q.label}" before saving.`
                                    );
                                    return;
                                  }
                                }
                                setPaperError(null);
                                setSavingPaper(true);
                                await submitStaffPaperPart2({
                                  coupleId: selectedCouple.id,
                                  party: paperParty,
                                  answers: normalizedAnswers,
                                  counselorNotes: counselorNoteDraft,
                                });
                                setSavingPaper(false);
                                setPaperParty(null);
                              }}
                              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                            >
                              {savingPaper ? 'Saving...' : `Save ${paperParty === 'groom' ? 'Groom' : 'Bride'} Paper Entry`}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Counselor Comparison Table */}
                    {part2Fields.length === 0 ? (
                      <div className="p-6 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500">
                        No Part 2 In-Office Exam questions have been added in the Form Builder yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                              <th className="py-2.5 px-3">Part 2 Assessment Item</th>
                              <th className="py-2.5 px-3">Groom ({p2GroomDone ? 'Submitted' : 'Pending'})</th>
                              <th className="py-2.5 px-3">Bride ({p2BrideDone ? 'Submitted' : 'Pending'})</th>
                              <th className="py-2.5 px-3">Counselor Insight</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {part2Summary.rows.map((row) => (
                              <tr
                                key={row.question.id}
                                className={row.answersDiffer ? 'bg-amber-50/40' : ''}
                              >
                                <td className="py-3 px-3 font-medium text-slate-900">
                                  <div>{getSingleMatrixQuestionInfo(row.question).combinedLabel}</div>
                                  <span className="text-[11px] text-slate-400">
                                    {row.question.category}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-slate-800 align-top">
                                  {row.question.audience === 'bride_only' ? (
                                    '— (Bride only)'
                                  ) : row.question.type === 'likert_matrix' ? (
                                    (() => {
                                      const singleInfo = getSingleMatrixQuestionInfo(row.question);
                                      const parsed = parseMatrixAnswerValue(row.groomValue);
                                      const entries = Object.entries(parsed).filter(([, e]) =>
                                        Boolean(e.rating)
                                      );
                                      if (entries.length === 0) return '—';
                                      return (
                                        <div className="space-y-1.5">
                                          {entries.map(([stmt, e]) => (
                                            <div key={stmt} className="leading-snug">
                                              {!singleInfo.isSingleStatement && (
                                                <span className="text-slate-600">{stmt}: </span>
                                              )}
                                              <strong className="text-slate-900">{e.rating}</strong>
                                              {e.reason?.trim() && (
                                                <div className="text-[11px] text-slate-500">
                                                  Reason: {e.reason.trim()}
                                                </div>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      );
                                    })()
                                  ) : (
                                    formatAnswerForDisplay(row.groomValue)
                                  )}
                                  {row.groomAlerts.map((al) => (
                                    <div key={al.id} className="text-[11px] text-rose-700 mt-1">
                                      Flag: {al.message}
                                    </div>
                                  ))}
                                </td>
                                <td className="py-3 px-3 text-slate-800 align-top">
                                  {row.question.audience === 'groom_only' ? (
                                    '— (Groom only)'
                                  ) : row.question.type === 'likert_matrix' ? (
                                    (() => {
                                      const singleInfo = getSingleMatrixQuestionInfo(row.question);
                                      const parsed = parseMatrixAnswerValue(row.brideValue);
                                      const entries = Object.entries(parsed).filter(([, e]) =>
                                        Boolean(e.rating)
                                      );
                                      if (entries.length === 0) return '—';
                                      return (
                                        <div className="space-y-1.5">
                                          {entries.map(([stmt, e]) => (
                                            <div key={stmt} className="leading-snug">
                                              {!singleInfo.isSingleStatement && (
                                                <span className="text-slate-600">{stmt}: </span>
                                              )}
                                              <strong className="text-slate-900">{e.rating}</strong>
                                              {e.reason?.trim() && (
                                                <div className="text-[11px] text-slate-500">
                                                  Reason: {e.reason.trim()}
                                                </div>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      );
                                    })()
                                  ) : (
                                    formatAnswerForDisplay(row.brideValue)
                                  )}
                                  {row.brideAlerts.map((al) => (
                                    <div key={al.id} className="text-[11px] text-rose-700 mt-1">
                                      Flag: {al.message}
                                    </div>
                                  ))}
                                </td>
                                <td className="py-3 px-3">
                                  {row.answersDiffer ? (
                                    <span className="font-semibold text-amber-800">
                                      Different Answers · Discuss
                                    </span>
                                  ) : row.groomValue && row.brideValue ? (
                                    <span className="font-semibold text-emerald-700">
                                      Aligned
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">Waiting</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
