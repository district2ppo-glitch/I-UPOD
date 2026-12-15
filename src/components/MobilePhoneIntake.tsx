import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  CoupleRecord,
  DiscrepancyItem,
  FormQuestionField,
  FormTemplate,
  Municipality,
} from '../types';
import {
  fetchIntakeBundleByCode,
  fetchMunicipalityPublic,
  registerWalkInCoupleRemote,
  submitPart2AnswersRemote,
  submitPartnerAnswersRemote,
  verifyPart2PinRemote,
} from '../lib/supabaseService';
import {
  calculateAge,
  evaluateConditionalRule,
  evaluatePartnerDiscrepancies,
  formatAnswerForDisplay,
  getAgeLegalBracket,
  getDeterministicShuffledFields,
  getFieldStage,
  getMatchingAlerts,
  isSafeImageUrl,
} from '../utils/pmocUtils';
import {
  CheckCircle2,
  AlertTriangle,
  Smartphone,
  ArrowLeft,
  ArrowRight,
  Loader2,
  ShieldCheck,
  RefreshCw,
  Edit3,
  Copy,
  Check,
  Clock,
  Lock,
  KeyRound,
  Building2,
  RotateCcw,
} from 'lucide-react';

interface MobilePhoneIntakeProps {
  coupleCode?: string;
  initialParty?: 'groom' | 'bride' | null;
  walkInMunicipalityId?: string;
  kioskMode?: boolean;
  onExit: () => void;
  onSubmittedCouple?: (updated: CoupleRecord) => void;
}

type IntakeScreenMode =
  | 'walkin_register'
  | 'partner_gate'
  | 'part1_form'
  | 'status_hub'
  | 'part2_pin_gate'
  | 'part2_exam'
  | 'part2_sealed';

export const MobilePhoneIntake: React.FC<MobilePhoneIntakeProps> = ({
  coupleCode: initialCoupleCode,
  initialParty = null,
  walkInMunicipalityId,
  kioskMode = false,
  onExit,
  onSubmittedCouple,
}) => {
  const [activeCode, setActiveCode] = useState<string>(initialCoupleCode || '');
  const [activeParty, setActiveParty] = useState<'groom' | 'bride' | null>(initialParty);
  const [screen, setScreen] = useState<IntakeScreenMode>(
    walkInMunicipalityId && !initialCoupleCode
      ? 'walkin_register'
      : initialParty
      ? 'part1_form'
      : 'partner_gate'
  );

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [couple, setCouple] = useState<CoupleRecord | null>(null);
  const [municipality, setMunicipality] = useState<Municipality | null>(null);
  const [form, setForm] = useState<FormTemplate | null>(null);

  // Walk-In self-registration fields
  const [walkInGroomName, setWalkInGroomName] = useState('');
  const [walkInBrideName, setWalkInBrideName] = useState('');
  const [walkInWeddingDate, setWalkInWeddingDate] = useState('');
  const [creatingWalkIn, setCreatingWalkIn] = useState(false);

  // Part 1 state
  const [partnerName, setPartnerName] = useState('');
  const [part1Answers, setPart1Answers] = useState<Record<string, any>>({});
  const [submittingPart1, setSubmittingPart1] = useState(false);
  const [part1Error, setPart1Error] = useState<string | null>(null);
  const [draftCorrections, setDraftCorrections] = useState<Record<string, any>>({});
  const [fixingQuestionId, setFixingQuestionId] = useState<string | null>(null);
  const [checkingPartner, setCheckingPartner] = useState(false);
  const [copiedMyLink, setCopiedMyLink] = useState(false);

  // Part 2 In-Office Blind & Shuffled Exam state
  const [pinInput, setPinInput] = useState('');
  const [verifiedPin, setVerifiedPin] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [part2Answers, setPart2Answers] = useState<Record<string, any>>({});
  const [part2StepIdx, setPart2StepIdx] = useState(0);
  const [submittingPart2, setSubmittingPart2] = useState(false);
  const [part2Error, setPart2Error] = useState<string | null>(null);

  // Load Walk-In municipality header if opened via ?walkin=MUNI-ID
  useEffect(() => {
    if (!walkInMunicipalityId || activeCode) return;
    setLoading(true);
    fetchMunicipalityPublic(walkInMunicipalityId).then((res) => {
      if (res.error || !res.municipality) {
        setLoadError(res.error || 'Municipality walk-in link is invalid.');
      } else {
        setMunicipality(res.municipality);
      }
      setLoading(false);
    });
  }, [walkInMunicipalityId, activeCode]);

  const hydratePartyFromBundle = useCallback(
    (c: CoupleRecord, party: 'groom' | 'bride', forceHomeScreen = false) => {
      const ownAnswers = party === 'groom' ? c.intake.groomAnswers : c.intake.brideAnswers;
      const ownName =
        party === 'groom' ? c.intake.groomName || '' : c.intake.brideName || '';
      const alreadySubmittedPart1 =
        party === 'groom'
          ? Boolean(c.intake.groomSubmittedAt)
          : Boolean(c.intake.brideSubmittedAt);
      const alreadySubmittedPart2 =
        party === 'groom'
          ? Boolean(c.intake.part2GroomSubmittedAt)
          : Boolean(c.intake.part2BrideSubmittedAt);

      setPartnerName(
        ownName &&
          !ownName.includes('Pending') &&
          !ownName.includes('Awaiting') &&
          !ownName.includes('Walk-In')
          ? ownName
          : ''
      );
      setPart1Answers(ownAnswers || {});

      if (alreadySubmittedPart2) {
        setScreen('part2_sealed');
      } else if (forceHomeScreen || alreadySubmittedPart1) {
        setScreen(alreadySubmittedPart1 ? 'status_hub' : 'part1_form');
      } else {
        setScreen('part1_form');
      }
    },
    []
  );

  const loadBundle = useCallback(
    async (initialLoad = false) => {
      if (!activeCode) return;
      if (initialLoad) {
        setLoading(true);
        setLoadError(null);
      }
      const bundle = await fetchIntakeBundleByCode(activeCode);

      if (bundle.error || !bundle.couple) {
        if (initialLoad) {
          setLoadError(bundle.error || 'Couple case not found.');
          setLoading(false);
        }
        return;
      }

      setCouple(bundle.couple);
      setMunicipality(bundle.municipality);
      setForm(bundle.form);

      if (initialLoad) {
        if (activeParty) {
          hydratePartyFromBundle(bundle.couple, activeParty, true);
        } else {
          setScreen('partner_gate');
        }
        setLoading(false);
      }
    },
    [activeCode, activeParty, hydratePartyFromBundle]
  );

  useEffect(() => {
    if (activeCode) {
      loadBundle(true);
    }
  }, [activeCode, loadBundle]);

  // Background check on status hub for Part 1 sync + Office Part 2 unlock
  useEffect(() => {
    if (screen !== 'status_hub' || !couple || !activeParty) return;
    const otherSubmitted =
      activeParty === 'groom'
        ? Boolean(couple.intake.brideSubmittedAt)
        : Boolean(couple.intake.groomSubmittedAt);
    const shouldPoll =
      !otherSubmitted ||
      couple.status === 'Conflict Detected' ||
      !couple.intake.part2Unlocked;
    if (!shouldPoll) return;

    const timer = window.setInterval(() => {
      loadBundle(false);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [screen, couple, activeParty, loadBundle]);

  const part1VisibleFields: FormQuestionField[] = useMemo(() => {
    if (!form || !activeParty) return [];
    return form.fields.filter((f) => {
      if (getFieldStage(f) !== 'part1_pre_intake') return false;
      if (f.audience === 'groom_only' && activeParty !== 'groom') return false;
      if (f.audience === 'bride_only' && activeParty !== 'bride') return false;
      return evaluateConditionalRule(f.conditionalDisplay, part1Answers);
    });
  }, [form, activeParty, part1Answers]);

  const part2FieldsForPartner: FormQuestionField[] = useMemo(() => {
    if (!form || !activeParty || !couple) return [];
    const basePart2 = form.fields.filter((f) => {
      if (getFieldStage(f) !== 'part2_office_exam') return false;
      if (f.audience === 'groom_only' && activeParty !== 'groom') return false;
      if (f.audience === 'bride_only' && activeParty !== 'bride') return false;
      return true;
    });
    // Deterministic anti-cheating shuffle unique per partner
    return getDeterministicShuffledFields(
      basePart2,
      `${couple.registrationNo}-${activeParty}`
    );
  }, [form, activeParty, couple]);

  const part2VisibleFields: FormQuestionField[] = useMemo(() => {
    const combinedAnswers = { ...part1Answers, ...part2Answers };
    return part2FieldsForPartner.filter((f) =>
      evaluateConditionalRule(f.conditionalDisplay, combinedAnswers)
    );
  }, [part2FieldsForPartner, part1Answers, part2Answers]);

  const hasPart2Questions = useMemo(
    () => Boolean(form?.fields.some((f) => getFieldStage(f) === 'part2_office_exam')),
    [form]
  );

  const detectedAge = useMemo(() => {
    if (!form) return undefined;
    const dobField = form.fields.find((f) => f.type === 'date_birthdate_auto_age');
    if (!dobField) return undefined;
    const age = calculateAge(part1Answers[dobField.id]);
    return age === null ? undefined : age;
  }, [form, part1Answers]);

  const conflictReport = useMemo(() => {
    if (!form || !couple) {
      return { discrepancies: [], unresolvedCount: 0, matchedCount: 0, totalMatchFields: 0 };
    }
    return evaluatePartnerDiscrepancies(form.fields, couple.intake);
  }, [form, couple]);

  const handleSelectPartyFromGate = (party: 'groom' | 'bride') => {
    if (!couple) return;
    setActiveParty(party);
    setPinInput('');
    setVerifiedPin(null);
    setPinError(null);
    setPart2Answers({});
    setPart2StepIdx(0);
    hydratePartyFromBundle(couple, party, true);
  };

  const handleCreateWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!walkInMunicipalityId) return;
    setCreatingWalkIn(true);
    setLoadError(null);
    const res = await registerWalkInCoupleRemote({
      municipalityId: walkInMunicipalityId,
      groomName: walkInGroomName,
      brideName: walkInBrideName,
      targetWeddingDate: walkInWeddingDate || undefined,
    });
    setCreatingWalkIn(false);
    if (res.error || !res.couple) {
      setLoadError(res.error || 'Could not register walk-in couple.');
      return;
    }
    setActiveCode(res.couple.registrationNo);
    setActiveParty(null);
    setScreen('partner_gate');
  };

  const handleSubmitPart1 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couple || !form || !activeParty) return;
    setPart1Error(null);

    if (!partnerName.trim()) {
      setPart1Error('Please enter your full name before submitting.');
      return;
    }

    for (const q of part1VisibleFields) {
      if (q.required) {
        const val = part1Answers[q.id];
        const missing =
          val === undefined ||
          val === null ||
          (Array.isArray(val) ? val.length === 0 : String(val).trim() === '');
        if (missing) {
          setPart1Error(`Please answer required question: "${q.label}"`);
          return;
        }
      }
    }

    setSubmittingPart1(true);
    const res = await submitPartnerAnswersRemote({
      coupleId: couple.id,
      party: activeParty,
      partnerName: partnerName.trim(),
      partnerAge: detectedAge,
      answers: part1Answers,
      fields: form.fields,
      evaluateConflicts: (fields, intake) => evaluatePartnerDiscrepancies(fields, intake),
    });
    setSubmittingPart1(false);

    if (res.error || !res.couple) {
      setPart1Error(res.error || 'Could not submit your answers.');
      return;
    }

    setCouple(res.couple);
    setScreen('status_hub');
    if (onSubmittedCouple) onSubmittedCouple(res.couple);
  };

  const handleSelfUpdateDiscrepancy = async (item: DiscrepancyItem, newValue: any) => {
    if (!couple || !form || !activeParty) return;
    const qId = item.question.id;
    const missing =
      newValue === undefined ||
      newValue === null ||
      (Array.isArray(newValue) ? newValue.length === 0 : String(newValue).trim() === '');
    if (missing) return;

    setFixingQuestionId(qId);
    setPart1Answers((prev) => ({ ...prev, [qId]: newValue }));

    const res = await submitPartnerAnswersRemote({
      coupleId: couple.id,
      party: activeParty,
      partnerName: partnerName.trim() || (activeParty === 'groom' ? 'Groom' : 'Bride'),
      partnerAge: detectedAge,
      answers: { [qId]: newValue },
      fields: form.fields,
      evaluateConflicts: (fields, intake) => evaluatePartnerDiscrepancies(fields, intake),
    });
    setFixingQuestionId(null);

    if (res.couple) {
      setCouple(res.couple);
      if (onSubmittedCouple) onSubmittedCouple(res.couple);
    }
  };

  const handleVerifyPart2Pin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couple || !activeParty) return;
    setPinError(null);
    setVerifyingPin(true);
    const res = await verifyPart2PinRemote({
      coupleId: couple.id,
      party: activeParty,
      pin: pinInput,
    });
    setVerifyingPin(false);
    if (!res.valid) {
      setPinError(res.error || 'Invalid PIN.');
      return;
    }
    setVerifiedPin(pinInput.trim());
    setPart2Answers({});
    setPart2StepIdx(0);
    setPart2Error(null);
    setScreen('part2_exam');
  };

  const handleSubmitPart2Exam = async () => {
    if (!couple || !activeParty || !verifiedPin) return;
    setPart2Error(null);

    for (const q of part2VisibleFields) {
      if (q.required) {
        const val = part2Answers[q.id];
        const missing =
          val === undefined ||
          val === null ||
          (Array.isArray(val) ? val.length === 0 : String(val).trim() === '');
        if (missing) {
          const missingIdx = part2VisibleFields.findIndex((x) => x.id === q.id);
          if (missingIdx >= 0) setPart2StepIdx(missingIdx);
          setPart2Error(`Please answer required question: "${q.label}"`);
          return;
        }
      }
    }

    setSubmittingPart2(true);
    const res = await submitPart2AnswersRemote({
      coupleId: couple.id,
      party: activeParty,
      pin: verifiedPin,
      answers: part2Answers,
      via: kioskMode ? 'kiosk' : 'phone',
    });
    setSubmittingPart2(false);

    if (res.error || !res.couple) {
      setPart2Error(res.error || 'Could not submit Part 2 exam.');
      return;
    }

    // Immediately scrub answers and PIN from device memory (anti-cheating + blind results)
    setPart2Answers({});
    setVerifiedPin(null);
    setPinInput('');
    const sanitizedCouple: CoupleRecord = {
      ...res.couple,
      intake: {
        ...res.couple.intake,
        part2GroomPin: undefined,
        part2BridePin: undefined,
        part2GroomAnswers: {},
        part2BrideAnswers: {},
      },
    };
    setCouple(sanitizedCouple);
    setScreen('part2_sealed');
    if (onSubmittedCouple) onSubmittedCouple(res.couple);
  };

  const handleKioskWipeAndSwitch = async () => {
    setPart1Answers({});
    setPart2Answers({});
    setVerifiedPin(null);
    setPinInput('');
    setPinError(null);
    setActiveParty(null);
    await loadBundle(false);
    setScreen('partner_gate');
  };

  const handleCopyOwnLink = () => {
    if (!activeParty || !couple) return;
    const base = window.location.origin + window.location.pathname;
    const url = `${base}?intake=${encodeURIComponent(couple.registrationNo)}&party=${activeParty}`;
    navigator.clipboard.writeText(url);
    setCopiedMyLink(true);
    setTimeout(() => setCopiedMyLink(false), 2000);
  };

  const renderFieldInput = (
    q: FormQuestionField,
    currentVal: any,
    onChangeVal: (v: any) => void
  ) => {
    const naValue = (q.notApplicableLabel || 'Not applicable / None').trim() || 'Not applicable / None';
    const isNaChecked = Boolean(q.allowNotApplicable) && currentVal === naValue;

    const renderNaCheckbox = () =>
      q.allowNotApplicable ? (
        <label
          className={`min-h-[44px] px-3.5 py-2 border rounded-xl flex items-center gap-2.5 cursor-pointer text-xs font-medium transition ${
            isNaChecked
              ? 'border-slate-900 bg-slate-50 text-slate-900 font-semibold'
              : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-600'
          }`}
        >
          <input
            type="checkbox"
            checked={isNaChecked}
            onChange={(e) => onChangeVal(e.target.checked ? naValue : '')}
            className="accent-slate-900 w-4 h-4 rounded"
          />
          <span>{naValue}</span>
        </label>
      ) : null;

    if (q.type === 'text') {
      return (
        <div className="space-y-2">
          <input
            type="text"
            disabled={isNaChecked}
            value={isNaChecked ? '' : currentVal || ''}
            onChange={(e) => onChangeVal(e.target.value)}
            placeholder={isNaChecked ? naValue : q.placeholder || 'Type your answer...'}
            className={`w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 ${
              isNaChecked ? 'bg-slate-100 text-slate-400' : 'bg-white'
            }`}
          />
          {renderNaCheckbox()}
        </div>
      );
    }

    if (q.type === 'textarea') {
      return (
        <div className="space-y-2">
          <textarea
            rows={3}
            disabled={isNaChecked}
            value={isNaChecked ? '' : currentVal || ''}
            onChange={(e) => onChangeVal(e.target.value)}
            placeholder={isNaChecked ? naValue : q.placeholder || 'Write your answer...'}
            className={`w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 ${
              isNaChecked ? 'bg-slate-100 text-slate-400' : 'bg-white'
            }`}
          />
          {renderNaCheckbox()}
        </div>
      );
    }

    if (q.type === 'number') {
      return (
        <div className="space-y-2">
          <input
            type="number"
            disabled={isNaChecked}
            value={isNaChecked ? '' : currentVal ?? ''}
            onChange={(e) => onChangeVal(e.target.value)}
            placeholder={isNaChecked ? naValue : q.placeholder || '0'}
            className={`w-full min-h-[44px] px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 ${
              isNaChecked ? 'bg-slate-100 text-slate-400' : 'bg-white'
            }`}
          />
          {renderNaCheckbox()}
        </div>
      );
    }

    if (q.type === 'date' || q.type === 'date_birthdate_auto_age') {
      return (
        <div className="space-y-2">
          <input
            type="date"
            disabled={isNaChecked}
            value={isNaChecked ? '' : currentVal || ''}
            onChange={(e) => onChangeVal(e.target.value)}
            className={`w-full min-h-[44px] px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 ${
              isNaChecked ? 'bg-slate-100 text-slate-400' : 'bg-white'
            }`}
          />
          {q.type === 'date' ? renderNaCheckbox() : null}
        </div>
      );
    }

    if (q.type === 'radio' && q.options) {
      return (
        <div className="space-y-2">
          {q.options.map((opt) => (
            <label
              key={opt}
              className={`min-h-[44px] px-3.5 py-2.5 border rounded-xl flex items-center gap-3 cursor-pointer text-sm transition ${
                currentVal === opt
                  ? 'border-slate-900 bg-slate-50 font-semibold text-slate-900'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <input
                type="radio"
                name={`input_${q.id}`}
                checked={currentVal === opt}
                onChange={() => onChangeVal(opt)}
                className="accent-slate-900 w-4 h-4"
              />
              <span>{opt}</span>
            </label>
          ))}
        </div>
      );
    }

    if (q.type === 'checkbox' && q.options) {
      const arr = Array.isArray(currentVal) ? currentVal : [];
      return (
        <div className="space-y-2">
          {q.options.map((opt) => {
            const checked = arr.includes(opt);
            return (
              <label
                key={opt}
                className={`min-h-[44px] px-3.5 py-2.5 border rounded-xl flex items-center gap-3 cursor-pointer text-sm transition ${
                  checked
                    ? 'border-slate-900 bg-slate-50 font-semibold text-slate-900'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => {
                    const exists = arr.includes(opt);
                    onChangeVal(exists ? arr.filter((x: string) => x !== opt) : [...arr, opt]);
                  }}
                  className="accent-slate-900 w-4 h-4 rounded"
                />
                <span>{opt}</span>
              </label>
            );
          })}
        </div>
      );
    }

    if (q.type === 'select' && q.options) {
      return (
        <select
          value={currentVal || ''}
          onChange={(e) => onChangeVal(e.target.value)}
          className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
        >
          <option value="">Select an option...</option>
          {q.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      );
    }

    if (q.type === 'yes_no') {
      return (
        <div className="grid grid-cols-2 gap-2.5">
          {['Yes', 'No'].map((choice) => (
            <button
              key={choice}
              type="button"
              onClick={() => onChangeVal(choice)}
              className={`min-h-[44px] py-2.5 text-sm font-semibold rounded-xl border transition cursor-pointer ${
                currentVal === choice
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {choice}
            </button>
          ))}
        </div>
      );
    }

    if (q.type === 'scale_1_5') {
      return (
        <div className="grid grid-cols-5 gap-2">
          {['1', '2', '3', '4', '5'].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => onChangeVal(num)}
              className={`min-h-[44px] py-2.5 text-sm font-bold font-mono-tabular rounded-xl border transition cursor-pointer ${
                String(currentVal) === num
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {num}
            </button>
          ))}
        </div>
      );
    }

    return null;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-600 gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-slate-900" />
        <span className="text-sm font-medium">Loading i-UPOD Couple Portal...</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-rose-700 font-bold text-base">
            <AlertTriangle className="w-5 h-5" />
            <span>Unable to Open Couple Session</span>
          </div>
          <p className="text-sm text-slate-600">{loadError}</p>
          <button
            type="button"
            onClick={onExit}
            className="w-full min-h-[44px] py-2.5 px-4 bg-slate-900 text-white text-sm font-semibold rounded-xl cursor-pointer"
          >
            Back to i-UPOD Portal
          </button>
        </div>
      </div>
    );
  }

  // SCREEN 0: Walk-In Municipal Poster QR Registration
  if (screen === 'walkin_register' && municipality) {
    return (
      <div className="min-h-screen bg-slate-50 pb-12">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 -ml-2 cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <p className="text-sm font-bold text-slate-900 truncate">
            {municipality.name} Walk-In Registration
          </p>
          <span className="w-8" />
        </header>

        <form onSubmit={handleCreateWalkIn} className="max-w-lg mx-auto px-4 pt-8 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              {municipality.logoUrl && isSafeImageUrl(municipality.logoUrl) && (
                <img
                  src={municipality.logoUrl}
                  alt={`${municipality.name} Seal`}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-contain border border-slate-200 shrink-0"
                />
              )}
              <div>
                <p className="text-xs font-semibold text-sky-800">
                  Municipality of {municipality.name}, Iloilo
                </p>
                <h1 className="text-lg font-bold text-slate-900">
                  Walk-In Couple Registration
                </h1>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Welcome to the PMOC Office. Register your couple profile below to receive your Couple Code and start Part 1 right on your phone.
            </p>

            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Groom Full Name
                </label>
                <input
                  type="text"
                  required
                  value={walkInGroomName}
                  onChange={(e) => setWalkInGroomName(e.target.value)}
                  placeholder="First Name, Middle Name, Last Name"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Bride Full Name
                </label>
                <input
                  type="text"
                  required
                  value={walkInBrideName}
                  onChange={(e) => setWalkInBrideName(e.target.value)}
                  placeholder="First Name, Middle Name, Last Name"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Wedding Date (Optional)
                </label>
                <input
                  type="date"
                  value={walkInWeddingDate}
                  onChange={(e) => setWalkInWeddingDate(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingWalkIn}
              className="w-full h-12 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {creatingWalkIn ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>{creatingWalkIn ? 'Creating Couple Code...' : 'Create Couple Code & Begin'}</span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (!couple) return null;

  // SCREEN 1: 1-QR Partner Gate (shared by Groom & Bride)
  if (screen === 'partner_gate' || !activeParty) {
    const groomP1Done = Boolean(couple.intake.groomSubmittedAt);
    const brideP1Done = Boolean(couple.intake.brideSubmittedAt);
    const groomP2Done = Boolean(couple.intake.part2GroomSubmittedAt);
    const brideP2Done = Boolean(couple.intake.part2BrideSubmittedAt);

    return (
      <div className="min-h-screen bg-slate-50 pb-12">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 -ml-2 cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <p className="text-sm font-bold text-slate-900 truncate">
            {kioskMode ? 'Office Kiosk Mode' : 'i-UPOD Couple Portal'}
          </p>
          <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
            {couple.registrationNo}
          </span>
        </header>

        <div className="max-w-lg mx-auto px-4 pt-8 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-3">
              {municipality?.logoUrl && isSafeImageUrl(municipality.logoUrl) && (
                <img
                  src={municipality.logoUrl}
                  alt={`${municipality.name} Seal`}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-contain border border-slate-200 shrink-0"
                />
              )}
              <div>
                <p className="text-xs font-semibold text-sky-800">
                  {municipality ? `Municipality of ${municipality.name}, Iloilo` : 'i-UPOD Intake'}
                </p>
                <h1 className="text-lg font-bold text-slate-900">
                  Select Who Is Answering
                </h1>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Both Groom and Bride use this same portal. Choose your side below to answer Part 1 or enter your personal Part 2 office PIN.
            </p>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => handleSelectPartyFromGate('groom')}
                className="w-full min-h-[68px] p-4 border border-slate-300 hover:border-slate-900 bg-white hover:bg-slate-50 rounded-xl text-left flex items-center justify-between gap-3 transition cursor-pointer"
              >
                <div>
                  <p className="text-base font-bold text-slate-900">I am the Groom</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {couple.groomLabel} · Part 1: {groomP1Done ? 'Submitted' : 'Pending'}
                    {hasPart2Questions
                      ? ` · Part 2: ${
                          groomP2Done
                            ? 'Sealed'
                            : couple.intake.part2Unlocked
                            ? 'PIN Ready'
                            : 'Office Locked'
                        }`
                      : ''}
                  </p>
                </div>
                <ArrowRight className="w-5 h-5 text-slate-700 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleSelectPartyFromGate('bride')}
                className="w-full min-h-[68px] p-4 border border-slate-300 hover:border-slate-900 bg-white hover:bg-slate-50 rounded-xl text-left flex items-center justify-between gap-3 transition cursor-pointer"
              >
                <div>
                  <p className="text-base font-bold text-slate-900">I am the Bride</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {couple.brideLabel} · Part 1: {brideP1Done ? 'Submitted' : 'Pending'}
                    {hasPart2Questions
                      ? ` · Part 2: ${
                          brideP2Done
                            ? 'Sealed'
                            : couple.intake.part2Unlocked
                            ? 'PIN Ready'
                            : 'Office Locked'
                        }`
                      : ''}
                  </p>
                </div>
                <ArrowRight className="w-5 h-5 text-slate-700 shrink-0" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => loadBundle(false)}
              className="w-full min-h-[44px] py-2.5 border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-600 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Office Unlock Status</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const partyLabel = activeParty === 'groom' ? 'Groom' : 'Bride';
  const otherPartyLabel = activeParty === 'groom' ? 'Bride' : 'Groom';
  const myPart2Submitted =
    activeParty === 'groom'
      ? Boolean(couple.intake.part2GroomSubmittedAt)
      : Boolean(couple.intake.part2BrideSubmittedAt);

  // SCREEN 2: Part 2 Sealed Confirmation (Strict Blind Result)
  if (screen === 'part2_sealed') {
    return (
      <div className="min-h-screen bg-slate-50 pb-12">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (kioskMode) {
                handleKioskWipeAndSwitch();
              } else {
                setActiveParty(null);
                setScreen('partner_gate');
              }
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 -ml-2 cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <p className="text-sm font-bold text-slate-900 truncate">
            {partyLabel} Part 2 Sealed
          </p>
          <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
            {couple.registrationNo}
          </span>
        </header>

        <div className="max-w-lg mx-auto px-4 pt-10 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-7 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
              <ShieldCheck className="w-7 h-7 text-emerald-700" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold text-slate-900">
                Part 2 Answers Sealed
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Thank you. Your in-office assessment responses have been locked and sent confidentially to your PMOC Counselor.
              </p>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 leading-relaxed text-left">
              <strong>Confidential Notice:</strong> Individual answers and partner comparisons are not displayed on applicant phones. Your counselor will review both records privately during your counseling session.
            </div>

            {kioskMode ? (
              <button
                type="button"
                onClick={handleKioskWipeAndSwitch}
                className="w-full h-12 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Wipe Screen &amp; Hand Tablet to Partner</span>
              </button>
            ) : (
              <div className="space-y-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveParty(null);
                    setScreen('partner_gate');
                  }}
                  className="w-full min-h-[44px] border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Switch to Partner Gate
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="w-full min-h-[44px] bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer"
                >
                  Done &amp; Exit
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // SCREEN 3: Part 2 PIN Gate
  if (screen === 'part2_pin_gate') {
    return (
      <div className="min-h-screen bg-slate-50 pb-12">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setScreen('status_hub')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 -ml-2 cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <p className="text-sm font-bold text-slate-900 truncate">
            {partyLabel} In-Office Part 2 PIN
          </p>
          <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
            {couple.registrationNo}
          </span>
        </header>

        <form onSubmit={handleVerifyPart2Pin} className="max-w-md mx-auto px-4 pt-10 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-slate-900">
              <KeyRound className="w-5 h-5 text-sky-700" />
              <h1 className="text-lg font-bold">Enter Your {partyLabel} Office PIN</h1>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Ask the municipal PMOC staff at the desk for your personal 4-digit PIN. Do not share your screen or discuss answers with your partner during Part 2.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                4-Digit Personal PIN ({partyLabel} Only)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full h-14 text-center text-2xl tracking-[0.5em] font-mono-tabular font-bold border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            {pinError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{pinError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={verifyingPin || pinInput.length < 4}
              className="w-full h-12 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
            >
              {verifyingPin ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
              <span>{verifyingPin ? 'Verifying PIN...' : 'Unlock Part 2 Questions'}</span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  // SCREEN 4: Part 2 Shuffled One-Question-at-a-Time Blind Exam
  if (screen === 'part2_exam') {
    const total = part2VisibleFields.length;
    const safeIdx = Math.min(part2StepIdx, Math.max(0, total - 1));
    const currentQ = part2VisibleFields[safeIdx];
    const progressPct = total > 0 ? Math.round(((safeIdx + 1) / total) * 100) : 100;

    return (
      <div className="min-h-screen bg-slate-50 pb-28">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-sky-800 whitespace-nowrap">
            {partyLabel} · Blind Mode
          </span>
          <p className="text-sm font-bold text-slate-900 truncate">
            Part 2 Supervised Assessment
          </p>
          <span className="font-mono-tabular text-xs font-bold text-slate-600">
            {total > 0 ? `${safeIdx + 1}/${total}` : '0/0'}
          </span>
        </header>

        <div className="max-w-xl mx-auto px-4 pt-6 space-y-5">
          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Randomized Individual Order</span>
              <span className="font-mono-tabular font-semibold">{progressPct}%</span>
            </div>
            <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-slate-900 transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {!currentQ ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
              <p className="text-sm text-slate-600">
                No Part 2 questions configured by this municipality yet.
              </p>
              <button
                type="button"
                onClick={() => setScreen('status_hub')}
                className="px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                Back to Status
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-500">
                  Question {safeIdx + 1} of {total} · {currentQ.category}
                </p>
                <h2 className="text-lg font-bold text-slate-900 leading-snug">
                  {currentQ.label}
                  {currentQ.required && <span className="text-rose-600 ml-1">*</span>}
                </h2>
                {currentQ.helperText && (
                  <p className="text-xs text-slate-500">{currentQ.helperText}</p>
                )}
              </div>

              {renderFieldInput(currentQ, part2Answers[currentQ.id], (val) =>
                setPart2Answers((prev) => ({ ...prev, [currentQ.id]: val }))
              )}

              <p className="text-[11px] text-slate-400 pt-1">
                Answer honestly on your own. This response goes directly to your counselor and cannot be viewed by your partner.
              </p>
            </div>
          )}

          {part2Error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{part2Error}</span>
            </div>
          )}
        </div>

        {/* Sticky Thumb-Zone Navigation */}
        {currentQ && (
          <div className="fixed bottom-0 left-0 right-0 z-30 p-3 bg-white/95 backdrop-blur-md border-t border-slate-200">
            <div className="max-w-xl mx-auto flex items-center gap-2.5">
              <button
                type="button"
                disabled={safeIdx === 0}
                onClick={() => setPart2StepIdx((i) => Math.max(0, i - 1))}
                className="min-h-[48px] px-4 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-xl disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>

              {safeIdx < total - 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (currentQ.required) {
                      const val = part2Answers[currentQ.id];
                      const missing =
                        val === undefined ||
                        val === null ||
                        (Array.isArray(val) ? val.length === 0 : String(val).trim() === '');
                      if (missing) {
                        setPart2Error('Please answer this question before moving to the next one.');
                        return;
                      }
                    }
                    setPart2Error(null);
                    setPart2StepIdx((i) => Math.min(total - 1, i + 1));
                  }}
                  className="flex-1 min-h-[48px] bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Next Question</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submittingPart2}
                  onClick={handleSubmitPart2Exam}
                  className="flex-1 min-h-[48px] bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {submittingPart2 ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                  <span>{submittingPart2 ? 'Sealing Answers...' : 'Seal & Submit Part 2'}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // SCREEN 5: Status Hub (after Part 1 submission)
  if (screen === 'status_hub') {
    const otherSubmitted =
      activeParty === 'groom'
        ? Boolean(couple.intake.brideSubmittedAt)
        : Boolean(couple.intake.groomSubmittedAt);
    const unresolvedConflicts = conflictReport.discrepancies.filter((d) => !d.isResolved);

    return (
      <div className="min-h-screen bg-slate-50 pb-10">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setActiveParty(null);
              setScreen('partner_gate');
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 -ml-2 cursor-pointer"
            aria-label="Back to Partner Gate"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <p className="text-sm font-bold text-slate-900 truncate">
            {partyLabel} Status Hub
          </p>
          <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
            {couple.registrationNo}
          </span>
        </header>

        <div className="max-w-xl mx-auto px-4 pt-6 space-y-5">
          {/* Part 1 Confirmation Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0" />
                <div>
                  <h1 className="text-lg font-bold text-slate-900">
                    Part 1 Answers Saved
                  </h1>
                  <p className="text-xs text-slate-500">
                    {municipality ? `Municipality of ${municipality.name}` : 'i-UPOD'} · Code{' '}
                    <span className="font-mono-tabular font-semibold text-slate-800">
                      {couple.registrationNo}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  setCheckingPartner(true);
                  await loadBundle(false);
                  setCheckingPartner(false);
                }}
                className="min-h-[40px] px-3 border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingPartner ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {!otherSubmitted ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-xs text-slate-700">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <Clock className="w-4 h-4 text-sky-700" />
                  <span>Waiting for {otherPartyLabel}&apos;s Part 1 Submission</span>
                </div>
                <p className="leading-relaxed">
                  You can answer hours or days apart. Your partner can scan the same couple QR code later and select {otherPartyLabel}.
                </p>
              </div>
            ) : unresolvedConflicts.length > 0 ? (
              <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl space-y-1.5 text-xs text-rose-900">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    Part 1 Mismatch Detected ({unresolvedConflicts.length}{' '}
                    {unresolvedConflicts.length === 1 ? 'question' : 'questions'})
                  </span>
                </div>
                <p className="leading-relaxed">
                  You and the {otherPartyLabel} entered different answers on shared Part 1 questions below. Confirm so both records match before proceeding to the office.
                </p>
              </div>
            ) : (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1 text-xs text-emerald-900">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Part 1 Complete · All Shared Answers Match!</span>
                </div>
                <p className="leading-relaxed">
                  Please proceed together to the Municipal PMOC Office for your supervised Part 2 couple assessment.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyOwnLink}
                className="min-h-[44px] px-3.5 py-2 border border-slate-300 hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                {copiedMyLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedMyLink ? 'Link Copied' : 'Copy My Link'}</span>
              </button>

              <button
                type="button"
                onClick={() => setScreen('part1_form')}
                className="min-h-[44px] px-3.5 py-2 border border-slate-300 hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Part 1</span>
              </button>
            </div>
          </div>

          {/* Part 2 In-Office Gate Card */}
          {hasPart2Questions && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                  <Building2 className="w-5 h-5 text-sky-700" />
                  <span>Part 2: In-Office Assessment</span>
                </div>
                <span className="text-xs font-semibold text-slate-500">
                  {myPart2Submitted
                    ? 'Sealed'
                    : couple.intake.part2Unlocked
                    ? 'Unlocked at Desk'
                    : 'Locked'}
                </span>
              </div>

              {myPart2Submitted ? (
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
                  Your Part 2 assessment is already sealed and submitted to your counselor. Results remain strictly confidential.
                </p>
              ) : couple.intake.part2Unlocked ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    The municipal office has checked you in. Seat separately from your partner and enter your personal {partyLabel} PIN from the desk to start Part 2.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setPinInput('');
                      setPinError(null);
                      setScreen('part2_pin_gate');
                    }}
                    className="w-full h-12 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>Enter {partyLabel} PIN &amp; Start Part 2</span>
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                  Part 2 cannot be opened from home. Both Groom and Bride must proceed physically to the{' '}
                  <strong>{municipality ? `Municipality of ${municipality.name}` : 'Municipal'} PMOC Office</strong>{' '}
                  so staff can verify attendance and issue your personal 4-digit PINs.
                </p>
              )}
            </div>
          )}

          {/* Interactive Part 1 Mismatch Self-Resolution */}
          {otherSubmitted && unresolvedConflicts.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-slate-900 px-1">
                Part 1 Questions Needing Confirmation
              </h2>

              {unresolvedConflicts.map((item) => {
                const q = item.question;
                const myVal = activeParty === 'groom' ? item.groomValue : item.brideValue;
                const partnerVal = activeParty === 'groom' ? item.brideValue : item.groomValue;
                const isBusy = fixingQuestionId === q.id;
                const customVal =
                  draftCorrections[q.id] !== undefined ? draftCorrections[q.id] : myVal;

                return (
                  <div
                    key={q.id}
                    className="bg-white border border-rose-200 rounded-2xl p-5 space-y-4"
                  >
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-rose-700">
                        Shared Question Mismatch
                      </p>
                      <h3 className="text-base font-bold text-slate-900">{q.label}</h3>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-slate-500 block">Your Answer:</span>
                        <p className="text-sm font-bold text-slate-900 mt-0.5">
                          {formatAnswerForDisplay(myVal)}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                        <span className="text-amber-800 block">
                          {otherPartyLabel}&apos;s Answer:
                        </span>
                        <p className="text-sm font-bold text-slate-900 mt-0.5">
                          {formatAnswerForDisplay(partnerVal)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSelfUpdateDiscrepancy(item, partnerVal)}
                        className="w-full min-h-[44px] py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
                      >
                        {isBusy
                          ? 'Updating...'
                          : `Agree & Match ${otherPartyLabel}'s Answer (${formatAnswerForDisplay(partnerVal)})`}
                      </button>

                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold text-slate-600">
                          Or update your answer after discussing together:
                        </p>
                        {renderFieldInput(q, customVal, (val) =>
                          setDraftCorrections((p) => ({ ...p, [q.id]: val }))
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSelfUpdateDiscrepancy(item, customVal)}
                          className="w-full min-h-[44px] py-2.5 px-4 border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl cursor-pointer"
                        >
                          Save My Updated Answer
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={onExit}
            className="w-full min-h-[44px] py-3 px-4 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-xl cursor-pointer"
          >
            Return to i-UPOD Home
          </button>
        </div>
      </div>
    );
  }

  // SCREEN 6: Part 1 Intake Form
  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            setActiveParty(null);
            setScreen('partner_gate');
          }}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 -ml-2 cursor-pointer"
          aria-label="Back to Partner Gate"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          {municipality?.logoUrl && isSafeImageUrl(municipality.logoUrl) && (
            <img
              src={municipality.logoUrl}
              alt={`${municipality.name} Seal`}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-full object-contain border border-slate-200 shrink-0"
            />
          )}
          <div className="truncate text-center">
            <p className="text-sm font-bold text-slate-900 truncate">
              {partyLabel} Part 1 Intake
            </p>
          </div>
        </div>

        <span className="font-mono-tabular text-[11px] font-semibold text-slate-500 shrink-0">
          {couple.registrationNo}
        </span>
      </header>

      <form onSubmit={handleSubmitPart1} className="max-w-2xl mx-auto px-4 pt-6 space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-800">
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>
              {municipality ? `Municipality of ${municipality.name}, Iloilo` : 'i-UPOD Intake'} ·{' '}
              Part 1 (Pre-Office) · {partyLabel}
            </span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            {form?.title || 'PMOC Intake Form'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {form?.description ||
              'Complete Part 1 before heading to the municipal PMOC office. Part 2 will be unlocked at the office desk.'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <label className="block text-sm font-bold text-slate-900">
            Your Full Name ({partyLabel}) *
          </label>
          <input
            type="text"
            required
            value={partnerName}
            onChange={(e) => setPartnerName(e.target.value)}
            placeholder="First Name, Middle Name, Last Name"
            className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        {!form || part1VisibleFields.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-500 space-y-3">
            <p>No Part 1 questions configured yet for this municipality.</p>
            {hasPart2Questions && (
              <button
                type="button"
                onClick={() => setScreen('status_hub')}
                className="px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                Proceed to Office Check-In / Part 2
              </button>
            )}
          </div>
        ) : (
          part1VisibleFields.map((q, idx) => {
            const val = part1Answers[q.id];
            const calcAge = q.type === 'date_birthdate_auto_age' ? calculateAge(val) : null;
            const ageBracket = getAgeLegalBracket(calcAge);
            const activeAlerts = getMatchingAlerts(
              q.conditionalAlerts,
              q.type === 'date_birthdate_auto_age' && calcAge !== null ? calcAge : val
            );

            return (
              <div key={q.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <div className="space-y-1">
                  <label className="text-sm font-bold text-slate-900 leading-snug block">
                    {idx + 1}. {q.label}
                    {q.required && <span className="text-rose-600 ml-1">*</span>}
                  </label>
                  {q.mustMatchPartner && q.audience === 'both' && (
                    <p className="text-[11px] font-semibold text-amber-700 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Partner-verified question — must match your partner&apos;s answer</span>
                    </p>
                  )}
                  {q.helperText && <p className="text-xs text-slate-500">{q.helperText}</p>}
                </div>

                {renderFieldInput(q, val, (v) =>
                  setPart1Answers((prev) => ({ ...prev, [q.id]: v }))
                )}

                {ageBracket && (
                  <div
                    className={`p-3 rounded-xl border text-xs ${
                      ageBracket.severity === 'critical'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : ageBracket.severity === 'warning'
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <p className="font-bold">{ageBracket.label}</p>
                    <p className="mt-0.5">{ageBracket.note}</p>
                  </div>
                )}

                {activeAlerts.map((al) => (
                  <div
                    key={al.id}
                    className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{al.message}</span>
                  </div>
                ))}
              </div>
            );
          })
        )}

        {part1Error && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{part1Error}</span>
          </div>
        )}

        <div className="fixed bottom-0 left-0 right-0 z-30 p-3 bg-white/95 backdrop-blur-md border-t border-slate-200">
          <div className="max-w-2xl mx-auto">
            <button
              type="submit"
              disabled={submittingPart1 || !form}
              className="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
            >
              {submittingPart1 ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>
                {submittingPart1
                  ? 'Saving to Supabase...'
                  : `Submit ${partyLabel} Part 1 Answers`}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
