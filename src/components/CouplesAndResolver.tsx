import React, { useState, useMemo } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { CoupleRecord, DiscrepancyItem, FormQuestionField } from '../types';
import {
  evaluatePart2CounselorComparison,
  evaluatePartnerDiscrepancies,
  formatAnswerForDisplay,
  getFieldStage,
} from '../utils/pmocUtils';
import { QrCodeBox } from './QrCodeBox';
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
} from 'lucide-react';

interface CouplesAndResolverProps {
  onOpenPhoneSimulator: (
    code: string,
    party?: 'groom' | 'bride' | null,
    kioskMode?: boolean
  ) => void;
  onOpenCertificate: (couple: CoupleRecord) => void;
}

type ModalTab = 'qr_checkin' | 'part1_sync' | 'part2_counselor';

export const CouplesAndResolver: React.FC<CouplesAndResolverProps> = ({
  onOpenPhoneSimulator,
  onOpenCertificate,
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
    createCoupleCase,
    resolvePartnerDiscrepancy,
    unlockPart2ForCouple,
    regeneratePartnerPin,
    submitStaffPaperPart2,
    deleteCoupleCase,
    refreshAll,
  } = useIUPOD();

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showWalkInQrModal, setShowWalkInQrModal] = useState(false);
  const [walkInMuniId, setWalkInMuniId] = useState(
    activeMunicipalityId !== 'all' ? activeMunicipalityId : visibleMunicipalities[0]?.id || ''
  );

  const [targetMuniId, setTargetMuniId] = useState(
    activeMunicipalityId !== 'all' ? activeMunicipalityId : visibleMunicipalities[0]?.id || ''
  );
  const [groomHint, setGroomHint] = useState('');
  const [brideHint, setBrideHint] = useState('');
  const [weddingDate, setWeddingDate] = useState('');
  const [creating, setCreating] = useState(false);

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
  const [counselorNoteDraft, setCounselorNoteDraft] = useState('');
  const [savingPaper, setSavingPaper] = useState(false);

  const visibleMuniIdSet = useMemo(
    () => new Set(visibleMunicipalities.map((m) => m.id)),
    [visibleMunicipalities]
  );

  const scopedCouples = useMemo(() => {
    if (activeMunicipalityId === 'all') {
      if (isSuperAdmin) return couples;
      return couples.filter((c) => visibleMuniIdSet.has(c.municipalityId));
    }
    return couples.filter((c) => c.municipalityId === activeMunicipalityId);
  }, [couples, activeMunicipalityId, isSuperAdmin, visibleMuniIdSet]);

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
    const muniToUse =
      activeMunicipalityId !== 'all' ? activeMunicipalityId : targetMuniId || municipalities[0]?.id;
    if (!muniToUse) return;
    setCreating(true);
    const res = await createCoupleCase({
      municipalityId: muniToUse,
      groomLabel: groomHint,
      brideLabel: brideHint,
      targetWeddingDate: weddingDate || undefined,
    });
    setCreating(false);
    if (res.success && res.couple) {
      setShowCreateForm(false);
      setGroomHint('');
      setBrideHint('');
      setWeddingDate('');
      setModalTab('qr_checkin');
      setSelectedCoupleId(res.couple.id);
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

  const renderPaperFieldControl = (q: FormQuestionField) => {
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
      return (
        <select
          value={val || ''}
          onChange={(e) => setVal(e.target.value)}
          className="w-full p-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">Select answer...</option>
          {q.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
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
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Couples, Office Check-In &amp; Reconciliation
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Share 1 QR code per couple, issue private Groom/Bride PINs for blind in-office Part 2 assessments, run Walk-In Kiosk Mode, and review private Counselor Comparison Reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => refreshAll()}
            className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>

          {!isViewOnly && (
            <>
              <button
                type="button"
                disabled={visibleMunicipalities.length === 0}
                onClick={() => {
                  setWalkInMuniId(
                    activeMunicipalityId !== 'all'
                      ? activeMunicipalityId
                      : visibleMunicipalities[0]?.id || ''
                  );
                  setShowWalkInQrModal(true);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40"
              >
                <QrCode className="w-3.5 h-3.5 text-sky-700" />
                <span>Walk-In Desk QR</span>
              </button>

              <button
                type="button"
                disabled={visibleMunicipalities.length === 0}
                onClick={() => {
                  setTargetMuniId(
                    activeMunicipalityId !== 'all'
                      ? activeMunicipalityId
                      : visibleMunicipalities[0]?.id || ''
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

      {isMunicipalAssistant && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 text-xs text-sky-900">
          <strong>Municipal Assistant Mode:</strong> You can register couples, share QR links, unlock in-office PINs, and launch Kiosk Mode. Deleting records, overriding partner conflicts, and viewing confidential Part 2 Counselor Reports are reserved for the Municipal Encoder.
        </div>
      )}

      {isViewOnly && (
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
      {showCreateForm && (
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {isSuperAdmin && activeMunicipalityId === 'all' && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Municipality *
                </label>
                <select
                  required
                  value={targetMuniId}
                  onChange={(e) => setTargetMuniId(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                >
                  {municipalities.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Groom Name (optional)
              </label>
              <input
                type="text"
                value={groomHint}
                onChange={(e) => setGroomHint(e.target.value)}
                placeholder="Or filled on phone / kiosk"
                className="w-full p-2.5 border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Bride Name (optional)
              </label>
              <input
                type="text"
                value={brideHint}
                onChange={(e) => setBrideHint(e.target.value)}
                placeholder="Or filled on phone / kiosk"
                className="w-full p-2.5 border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Target Wedding Date
              </label>
              <input
                type="date"
                value={weddingDate}
                onChange={(e) => setWeddingDate(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-lg"
              />
            </div>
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

      {/* Couples Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {scopedCouples.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">No couple cases yet</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Create a couple case (or print the Walk-In Desk QR) to collect Part 1 on phones, unlock Part 2 at the office with unique PINs, and review confidential counselor results.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Couple Code</th>
                  <th className="py-3 px-4">Groom &amp; Bride</th>
                  <th className="py-3 px-4">Part 1 (Phone Sync)</th>
                  <th className="py-3 px-4">Part 2 (In-Office Exam)</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {scopedCouples.map((cp) => {
                  const muni = municipalities.find((m) => m.id === cp.municipalityId);
                  const form = getFormForCouple(cp);
                  const check = evaluatePartnerDiscrepancies(form.fields, cp.intake);
                  const p2Count = form.fields.filter(
                    (f) => getFieldStage(f) === 'part2_office_exam'
                  ).length;
                  const p2GroomDone = Boolean(cp.intake.part2GroomSubmittedAt);
                  const p2BrideDone = Boolean(cp.intake.part2BrideSubmittedAt);

                  return (
                    <tr key={cp.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4">
                        <span className="font-mono-tabular font-bold text-slate-900">
                          {cp.registrationNo}
                        </span>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {muni ? muni.name : 'Municipality'}
                        </p>
                      </td>

                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-900">{cp.groomLabel}</p>
                        <p className="font-semibold text-slate-700 mt-0.5">{cp.brideLabel}</p>
                      </td>

                      <td className="py-3.5 px-4 space-y-1">
                        <div className="text-[11px] text-slate-600">
                          G:{' '}
                          <span className="font-semibold text-slate-900">
                            {cp.intake.groomSubmittedAt ? 'Done' : 'Pending'}
                          </span>
                          {' · '}
                          B:{' '}
                          <span className="font-semibold text-slate-900">
                            {cp.intake.brideSubmittedAt ? 'Done' : 'Pending'}
                          </span>
                        </div>
                        {check.unresolvedCount > 0 ? (
                          <span className="text-rose-700 font-semibold flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span className="tabular-nums">
                              {check.unresolvedCount} mismatch{check.unresolvedCount === 1 ? '' : 'es'}
                            </span>
                          </span>
                        ) : cp.intake.groomSubmittedAt && cp.intake.brideSubmittedAt ? (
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
                          <div className="space-y-0.5">
                            <span className="text-sky-800 font-semibold block">
                              Unlocked · PINs Active
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono-tabular">
                              G: {p2GroomDone ? 'Sealed' : cp.intake.part2GroomPin || '—'} · B:{' '}
                              {p2BrideDone ? 'Sealed' : cp.intake.part2BridePin || '—'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-500 flex items-center gap-1">
                            <Lock className="w-3.5 h-3.5 text-slate-400" />
                            <span>Office Locked</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-semibold text-slate-800">
                        {cp.status}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const canSeePart2 = !isViewOnly && !isMunicipalAssistant;
                              setModalTab(
                                isViewOnly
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
                            }}
                            className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{isViewOnly ? 'Inspect' : 'QR / Check-In'}</span>
                          </button>

                          {!isViewOnly && (
                            <button
                              type="button"
                              onClick={() => onOpenCertificate(cp)}
                              title="Certificate Preview"
                              className="p-1.5 border border-slate-200 hover:bg-slate-100 rounded-lg text-slate-700 cursor-pointer"
                            >
                              <Award className="w-4 h-4" />
                            </button>
                          )}

                          {!isViewOnly && !isMunicipalAssistant && (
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
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Walk-In Poster QR Code Modal */}
      {showWalkInQrModal && municipalities.length > 0 && (() => {
        const muni = municipalities.find((m) => m.id === walkInMuniId) || municipalities[0];
        const walkInUrl = buildWalkInPosterLink(muni.id);
        return (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-xl p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Walk-In Desk Poster QR Code
                  </h2>
                  <p className="text-xs text-slate-500">
                    Display this 1 QR code at your counter for walk-in couples with phones.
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

              {isSuperAdmin && municipalities.length > 1 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Municipality Desk
                  </label>
                  <select
                    value={muni.id}
                    onChange={(e) => setWalkInMuniId(e.target.value)}
                    className="w-full p-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {municipalities.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-col items-center bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3">
                <QrCodeBox
                  value={walkInUrl}
                  size={200}
                  label={`PMOC Walk-In · Municipality of ${muni.name}`}
                />
                <p className="font-mono-tabular text-[11px] text-slate-600 text-center break-all">
                  {walkInUrl}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText('walkin_qr', walkInUrl)}
                  className="flex-1 py-2.5 px-3 border border-slate-300 hover:bg-slate-50 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'walkin_qr' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKey === 'walkin_qr' ? 'Copied Link' : 'Copy Walk-In Link'}</span>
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
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-xl overflow-hidden">
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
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
                {!isViewOnly && (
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
                {!isViewOnly && !isMunicipalAssistant && (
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
                                    {!isViewOnly && !isMunicipalAssistant && (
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
                                    {!isViewOnly && !isMunicipalAssistant && (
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

                                {!isViewOnly && !isMunicipalAssistant ? (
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
                                return (
                                  <tr key={q.id}>
                                    <td className="py-2.5 px-3 font-medium text-slate-800">
                                      <div>{q.label}</div>
                                      {resRecord && (
                                        <div className="text-[11px] text-emerald-700 mt-0.5">
                                          Resolved by {resRecord.resolvedBy}
                                          {resRecord.note ? ` · ${resRecord.note}` : ''}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-slate-700">
                                      {q.audience === 'bride_only'
                                        ? '— (Bride only)'
                                        : formatAnswerForDisplay(selectedCouple.intake.groomAnswers[q.id])}
                                    </td>
                                    <td className="py-2.5 px-3 text-slate-700">
                                      {q.audience === 'groom_only'
                                        ? '— (Groom only)'
                                        : formatAnswerForDisplay(selectedCouple.intake.brideAnswers[q.id])}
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
                              .filter(
                                (f) =>
                                  !(f.audience === 'groom_only' && paperParty !== 'groom') &&
                                  !(f.audience === 'bride_only' && paperParty !== 'bride')
                              )
                              .map((q) => (
                                <div key={q.id} className="space-y-1 bg-white p-3 rounded-lg border border-slate-200">
                                  <label className="block text-xs font-semibold text-slate-800">
                                    {q.label}
                                  </label>
                                  {renderPaperFieldControl(q)}
                                </div>
                              ))}
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setPaperParty(null)}
                              className="px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={savingPaper}
                              onClick={async () => {
                                setSavingPaper(true);
                                await submitStaffPaperPart2({
                                  coupleId: selectedCouple.id,
                                  party: paperParty,
                                  answers: paperAnswers,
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
                                  <div>{row.question.label}</div>
                                  <span className="text-[11px] text-slate-400">
                                    {row.question.category}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-slate-800">
                                  {row.question.audience === 'bride_only'
                                    ? '— (Bride only)'
                                    : formatAnswerForDisplay(row.groomValue)}
                                  {row.groomAlerts.map((al) => (
                                    <div key={al.id} className="text-[11px] text-rose-700 mt-1">
                                      Flag: {al.message}
                                    </div>
                                  ))}
                                </td>
                                <td className="py-3 px-3 text-slate-800">
                                  {row.question.audience === 'groom_only'
                                    ? '— (Groom only)'
                                    : formatAnswerForDisplay(row.brideValue)}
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
