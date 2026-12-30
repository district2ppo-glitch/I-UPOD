import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  CoupleRecord,
  DiscrepancyItem,
  FormQuestionField,
  FormTemplate,
  Municipality,
  PMOCSession,
  SandboxConfig,
} from '../types';
import {
  DEFAULT_CERTIFICATE_DESIGN,
  DuplicateCoupleMatch,
  fetchIntakeBundleByCode,
  fetchMunicipalityPublic,
  fetchPublicMunicipalities,
  fetchSandboxConfigPublic,
  findPossibleDuplicateCouplesRemote,
  getDefaultApplicantGuide,
  isMunicipalityInSandboxConfig,
  registerWalkInCoupleRemote,
  submitPart2AnswersRemote,
  submitPartnerAnswersRemote,
  verifyPart2PinRemote,
} from '../lib/supabaseService';
import { loadSavedRecentCouple, saveRecentCouple } from '../utils/recentCoupleStorage';
import {
  ApplicantLanguage,
  formatMinutesLeftLabel,
  loadApplicantLanguage,
  saveApplicantLanguage,
  tUi,
  translateOptionHiligaynon,
  translateQuestionHiligaynon,
} from '../utils/hiligaynonTranslator';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import { DateInputMmDdYyyy } from './DateInputMmDdYyyy';
import {
  calculateAgeOnDate,
  evaluateConditionalRule,
  evaluatePartnerDiscrepancies,
  formatAnswerForDisplay,
  getDeterministicShuffledFields,
  getFieldStage,
  getMatchingAlerts,
  getMatrixConfig,
  getMaxBirthDateForMarriageDate,
  getMinTentativeMarriageDate,
  getSingleMatrixQuestionInfo,
  getVisibleOptionsForParty,
  isFieldAvailableForParty,
  isSafeImageUrl,
  isTentativeMarriageDateField,
  lookupMatrixStatementEntry,
  parseMatrixAnswerValue,
  validateBirthDateAgainstMarriageDate,
  validateMatrixAnswer,
  validateTentativeMarriageDate,
} from '../utils/pmocUtils';
import { IupodOfficialLogo } from './IupodOfficialLogo';
import {
  EMPTY_STRUCTURED_NAME,
  StructuredNameFieldKey,
  StructuredNameFields,
  StructuredNameValue,
  formatStructuredName,
  getStructuredNameFieldError,
  hydrateStructuredName,
} from './StructuredNameFields';
import {
  evaluatePart1ResidencyPolicy,
  isPart1CurrentAddressField,
} from '../utils/residencyPolicy';
import { StepByStepAddressInput, type AddressResidencyNotice } from './StepByStepAddressInput';
import { StructuredAddressMeta, validateStructuredAddress } from '../data/phAddressData';
import { StepByStepOccupationInput } from './StepByStepOccupationInput';
import {
  StructuredOccupationMeta,
  validateStructuredOccupation,
} from '../data/occupationData';
import { StepByStepReligionInput } from './StepByStepReligionInput';
import {
  StructuredReligionMeta,
  validateStructuredReligion,
} from '../data/religionData';
import {
  formatPhilippinePhoneInput,
  isPhilippineContactField,
  validatePhilippineMobileNumber,
} from '../utils/phPhoneUtils';
import { downloadCouplePassCardPng } from '../utils/couplePassCard';
import {
  clearPart1Draft,
  loadPart1Draft,
  savePart1Draft,
} from '../utils/part1DraftStorage';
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
  Search,
  MapPin,
  LogOut,
  Eye,
  EyeOff,
  Share2,
  Calendar,
  Users,
  Award,
  BookmarkCheck,
  ClipboardList,
  FlaskConical,
  Download,
  CalendarPlus,
  ExternalLink,
  Radio,
  X,
  Sparkles,
  Zap,
  Globe,
  List,
} from 'lucide-react';

export type PreviewStageJump =
  | 'start'
  | 'partner_gate'
  | 'part1_groom'
  | 'part1_bride'
  | 'conflicts'
  | 'part2_pin'
  | 'part2_groom'
  | 'part2_bride'
  | 'live_queued'
  | 'live_scheduled';

export interface IntakePreviewConfig {
  scenario: 'online' | 'walkin';
  draftForm: FormTemplate;
  municipalities: Municipality[];
  defaultMunicipality: Municipality | null;
  initialStageJump?: PreviewStageJump;
  initialLanguage?: ApplicantLanguage;
}

interface MobilePhoneIntakeProps {
  coupleCode?: string;
  initialParty?: 'groom' | 'bride' | null;
  walkInMunicipalityId?: string;
  openProvincialApply?: boolean;
  kioskMode?: boolean;
  forceSandboxMode?: boolean;
  previewConfig?: IntakePreviewConfig;
  onExit: () => void;
  onSubmittedCouple?: (updated: CoupleRecord) => void;
}

const FALLBACK_PREVIEW_MUNICIPALITY: Municipality = {
  id: 'preview-muni-pavia',
  name: 'Pavia',
  province: 'Iloilo',
  district: '2nd Congressional District',
  hallAddress: 'Municipal Hall, Pavia, Iloilo',
  contactNumber: '(033) 329-0000',
  certificateDesign: DEFAULT_CERTIFICATE_DESIGN,
  createdAt: new Date().toISOString(),
};

function buildPreviewWeddingDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const HIDDEN_APPLICANT_HELPER_PATTERN =
  /must match|exact same|same with partner|partner-verified|both partners must|both bride and groom must|flagged for counselor|system checks age bracket|family code|ra\s*11596|standard track|standard age|step-by-step selector:/i;

function getCleanApplicantLabel(label: string): string {
  return (label || '')
    .replace(/\s*\(auto-calculates legal age\)/gi, '')
    .trim();
}

function getCleanApplicantHelperText(helperText?: string): string | null {
  const trimmed = (helperText || '').trim();
  if (!trimmed) return null;
  if (HIDDEN_APPLICANT_HELPER_PATTERN.test(trimmed)) return null;
  return trimmed;
}

function buildSamplePreviewCouple(muniId: string): CoupleRecord {
  const nowIso = new Date().toISOString();
  const weddingDate = buildPreviewWeddingDate();
  return {
    id: `preview_couple_${Date.now()}`,
    registrationNo: 'TEST-PREVIEW-01',
    municipalityId: muniId,
    groomLabel: 'Juan Miguel R. Dela Cruz',
    brideLabel: 'Maria Clara S. Santos',
    groomAge: 27,
    brideAge: 25,
    targetWeddingDate: weddingDate,
    status: 'Pending Partner Input',
    intake: {
      groomName: 'Juan Miguel R. Dela Cruz',
      brideName: 'Maria Clara S. Santos',
      groomAnswers: {
        __nameParts: {
          firstName: 'Juan Miguel',
          middleName: 'Reyes',
          middleNameNA: false,
          lastName: 'Dela Cruz',
          suffix: '',
          suffixNA: true,
        },
        __birthDate: '1999-05-14',
      },
      brideAnswers: {
        __nameParts: {
          firstName: 'Maria Clara',
          middleName: 'Santos',
          middleNameNA: false,
          lastName: 'Santos',
          suffix: '',
          suffixNA: true,
        },
        __birthDate: '2001-08-22',
      },
      resolutions: {},
      part2Unlocked: true,
      part2UnlockedAt: nowIso,
      part2UnlockedBy: 'Preview Sandbox',
      part2GroomPin: '1111',
      part2BridePin: '2222',
      part2GroomAnswers: {},
      part2BrideAnswers: {},
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

type IntakeScreenMode =
  | 'select_municipality'
  | 'walkin_register'
  | 'partner_gate'
  | 'part1_form'
  | 'status_hub'
  | 'part2_pin_gate'
  | 'part2_exam'
  | 'part2_sealed'
  | 'live_schedule';

function shouldJumpDirectlyToLiveSchedule(
  c: CoupleRecord,
  party: 'groom' | 'bride' | null,
  session: PMOCSession | null,
  isKiosk: boolean
): boolean {
  if (isKiosk) return false;
  const hasCert = Boolean(
    (c.orientationCertificate && !c.orientationCertificate.revokedAt) ||
      (c.counselingCertificate && !c.counselingCertificate.revokedAt)
  );
  if (session || hasCert) return true;
  const groomP2 = Boolean(c.intake.part2GroomSubmittedAt);
  const brideP2 = Boolean(c.intake.part2BrideSubmittedAt);
  if (groomP2 && brideP2) return true;
  if (party === 'groom' && groomP2) return true;
  if (party === 'bride' && brideP2) return true;
  return false;
}

function buildSessionCountdownBadge(
  isoDate?: string
): { label: string; tone: 'today' | 'upcoming' | 'past' } | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const now = new Date();
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = isoDate.split('-').map(Number);
  const targetLocal = new Date(y, m - 1, d);
  const diffDays = Math.round(
    (targetLocal.getTime() - todayLocal.getTime()) / (24 * 60 * 60 * 1000)
  );
  if (diffDays === 0) return { label: 'Today!', tone: 'today' };
  if (diffDays === 1) return { label: 'Tomorrow', tone: 'today' };
  if (diffDays > 1) return { label: `In ${diffDays} days`, tone: 'upcoming' };
  return { label: 'Session Date Passed', tone: 'past' };
}

function parseTimeToIcs(timeStr?: string): { hh: string; mm: string } {
  const clean = (timeStr || '').trim();
  const ampm = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampm) {
    let h = parseInt(ampm[1], 10);
    const m = parseInt(ampm[2], 10);
    const mer = ampm[3].toUpperCase();
    if (mer === 'PM' && h < 12) h += 12;
    if (mer === 'AM' && h === 12) h = 0;
    return { hh: String(h).padStart(2, '0'), mm: String(m).padStart(2, '0') };
  }
  const hm = clean.match(/^(\d{1,2}):(\d{2})/);
  if (hm) {
    return {
      hh: String(Math.min(23, Math.max(0, parseInt(hm[1], 10)))).padStart(2, '0'),
      mm: String(Math.min(59, Math.max(0, parseInt(hm[2], 10)))).padStart(2, '0'),
    };
  }
  return { hh: '08', mm: '00' };
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function downloadSessionCalendarIcs(params: {
  session: PMOCSession;
  couple: CoupleRecord;
  municipalityName?: string;
  leadCounselorName?: string;
  whatToBring?: string;
}): void {
  const { session, couple, municipalityName, leadCounselorName, whatToBring } = params;
  const dateCompact = session.date.replace(/-/g, '');
  const startT = parseTimeToIcs(session.startTime);
  const endT = parseTimeToIcs(session.endTime || '12:00');
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const descParts = [
    `Couple Code: ${couple.registrationNo}`,
    `Couple: ${couple.groomLabel} & ${couple.brideLabel}`,
    `Program Track: ${session.track}`,
    `Session Code: ${session.sessionCode}`,
    leadCounselorName ? `Facilitator: ${leadCounselorName}` : '',
    whatToBring ? `What to Bring:\n${whatToBring}` : '',
  ].filter(Boolean);

  const summary = `PMOC Session (${session.track})${
    municipalityName ? ` - Municipality of ${municipalityName}` : ''
  }`;
  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//i-UPOD//Province of Iloilo PMOC//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${session.id}-${couple.registrationNo}@iupod.iloilo`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dateCompact}T${startT.hh}${startT.mm}00`,
    `DTEND:${dateCompact}T${endT.hh}${endT.mm}00`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `LOCATION:${escapeIcsText(session.venue || municipalityName || 'Municipal PMOC Office')}`,
    `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([icsLines], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PMOC-Schedule-${couple.registrationNo}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const MobilePhoneIntake: React.FC<MobilePhoneIntakeProps> = ({
  coupleCode: initialCoupleCode,
  initialParty = null,
  walkInMunicipalityId,
  openProvincialApply = false,
  kioskMode = false,
  forceSandboxMode = false,
  previewConfig,
  onExit,
  onSubmittedCouple,
}) => {
  const isPreview = Boolean(previewConfig);
  const effectiveOpenProvincialApply = isPreview
    ? previewConfig!.scenario === 'online'
    : openProvincialApply;
  const effectiveKioskMode = isPreview
    ? previewConfig!.scenario === 'walkin'
    : kioskMode;

  const [activeCode, setActiveCode] = useState<string>(initialCoupleCode || '');
  const [activeParty, setActiveParty] = useState<'groom' | 'bride' | null>(initialParty);
  const [screen, setScreen] = useState<IntakeScreenMode>(
    isPreview
      ? previewConfig!.scenario === 'online'
        ? 'select_municipality'
        : 'walkin_register'
      : openProvincialApply && !initialCoupleCode
      ? 'select_municipality'
      : walkInMunicipalityId && !initialCoupleCode
      ? 'walkin_register'
      : initialParty
      ? 'part1_form'
      : 'partner_gate'
  );

  const [loading, setLoading] = useState(!isPreview);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [couple, setCouple] = useState<CoupleRecord | null>(null);
  const [municipality, setMunicipality] = useState<Municipality | null>(null);
  const [form, setForm] = useState<FormTemplate | null>(
    isPreview ? previewConfig!.draftForm : null
  );
  const [scheduledSession, setScheduledSession] = useState<PMOCSession | null>(null);
  const [leadCounselorName, setLeadCounselorName] = useState<string | undefined>(undefined);
  const [coCounselorNames, setCoCounselorNames] = useState<string[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [liveUpdateBanner, setLiveUpdateBanner] = useState<string | null>(null);
  const [justSealedPart2, setJustSealedPart2] = useState(false);
  const prevLiveSigRef = useRef<{
    code: string;
    sessionKey: string;
    groomP2: boolean;
    brideP2: boolean;
    orientAtt: boolean;
    counselAtt: boolean;
    orientCert: string;
    counselCert: string;
    part2Unlocked: boolean;
  } | null>(null);

  // Provincial Municipality Picker state (Option 2: 1 shared link -> pick municipality first)
  const [publicMunicipalities, setPublicMunicipalities] = useState<Municipality[]>([]);
  const [muniSearch, setMuniSearch] = useState('');
  const [selectedMunicipalityId, setSelectedMunicipalityId] = useState<string>(
    walkInMunicipalityId || ''
  );
  const [copiedGateShare, setCopiedGateShare] = useState(false);
  const [sharedGateNative, setSharedGateNative] = useState(false);

  // Walk-In / Online self-registration fields (structured names + DOB + tentative marriage date)
  const [walkInGroomParts, setWalkInGroomParts] = useState<StructuredNameValue>({
    ...EMPTY_STRUCTURED_NAME,
  });
  const [walkInGroomDob, setWalkInGroomDob] = useState('');
  const [walkInBrideParts, setWalkInBrideParts] = useState<StructuredNameValue>({
    ...EMPTY_STRUCTURED_NAME,
  });
  const [walkInBrideDob, setWalkInBrideDob] = useState('');
  const [walkInWeddingDate, setWalkInWeddingDate] = useState('');
  const [walkInError, setWalkInError] = useState<string | null>(null);
  const [walkInFieldError, setWalkInFieldError] = useState<{
    target:
      | 'weddingDate'
      | 'groomName'
      | 'groomDob'
      | 'brideName'
      | 'brideDob'
      | 'sandboxAck';
    nameField?: StructuredNameFieldKey;
  } | null>(null);
  const [creatingWalkIn, setCreatingWalkIn] = useState(false);
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateCoupleMatch[]>([]);
  const [sandboxConfig, setSandboxConfig] = useState<SandboxConfig | null>(null);
  const [sandboxAcknowledged, setSandboxAcknowledged] = useState(false);

  const urlSandboxFlag = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const sb = params.get('sandbox');
    return sb === '1' || sb === 'true';
  }, []);

  useEffect(() => {
    if (isPreview) return;
    let active = true;
    fetchSandboxConfigPublic().then((cfg) => {
      if (active) setSandboxConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, [isPreview]);

  const isSandboxActive = Boolean(
    !isPreview &&
      (forceSandboxMode ||
        urlSandboxFlag ||
        couple?.isSandbox ||
        (municipality && isMunicipalityInSandboxConfig(sandboxConfig, municipality)))
  );

  useEffect(() => {
    setSandboxAcknowledged(false);
  }, [municipality?.id]);

  // Part 1 state
  const [partnerNameParts, setPartnerNameParts] = useState<StructuredNameValue>({
    ...EMPTY_STRUCTURED_NAME,
  });
  const [partnerBirthDate, setPartnerBirthDate] = useState('');
  const [part1Answers, setPart1Answers] = useState<Record<string, any>>({});
  const [part1StepIdx, setPart1StepIdx] = useState(0);
  const [submittingPart1, setSubmittingPart1] = useState(false);
  const [part1Error, setPart1Error] = useState<string | null>(null);
  const [highlightedFieldId, setHighlightedFieldId] = useState<string | null>(null);
  const [highlightedNameField, setHighlightedNameField] =
    useState<StructuredNameFieldKey | null>(null);
  const [draftCorrections, setDraftCorrections] = useState<Record<string, any>>({});
  const [fixingQuestionId, setFixingQuestionId] = useState<string | null>(null);
  const [checkingPartner, setCheckingPartner] = useState(false);
  const [copiedMyLink, setCopiedMyLink] = useState(false);
  const [downloadingPassCard, setDownloadingPassCard] = useState(false);
  const [passCardSaved, setPassCardSaved] = useState(false);
  const [restoredDraftAt, setRestoredDraftAt] = useState<string | null>(null);
  const [lastDraftSavedAt, setLastDraftSavedAt] = useState<string | null>(null);

  // Part 2 In-Office Blind & Shuffled Exam state
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [verifiedPin, setVerifiedPin] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [part2Answers, setPart2Answers] = useState<Record<string, any>>({});
  const [part2StepIdx, setPart2StepIdx] = useState(0);
  const [submittingPart2, setSubmittingPart2] = useState(false);
  const [part2Error, setPart2Error] = useState<string | null>(null);

  // Applicant UX Ergonomics: Optional Hiligaynon toggle, Part 2 Auto-Advance, Matrix 1-by-1 Focus, Identity Collapse
  const [applicantLang, setApplicantLang] = useState<ApplicantLanguage>(() =>
    previewConfig?.initialLanguage || loadApplicantLanguage()
  );
  const [autoAdvancePart2, setAutoAdvancePart2] = useState<boolean>(true);
  const [part2MatrixStmtIdx, setPart2MatrixStmtIdx] = useState<number>(0);
  const [part2MatrixShowAll, setPart2MatrixShowAll] = useState<boolean>(false);
  const [editingRegisteredIdentity, setEditingRegisteredIdentity] = useState<boolean>(false);
  const [copiedSameAddressFieldId, setCopiedSameAddressFieldId] = useState<string | null>(null);
  const part2AutoAdvanceTimerRef = useRef<number | null>(null);

  const handleToggleApplicantLang = useCallback((nextLang: ApplicantLanguage) => {
    setApplicantLang(nextLang);
    if (!isPreview) {
      saveApplicantLanguage(nextLang);
    }
  }, [isPreview]);

  useEffect(() => {
    if (previewConfig?.initialLanguage) {
      setApplicantLang(previewConfig.initialLanguage);
    }
  }, [previewConfig?.initialLanguage]);

  // Reset statement focus index & clear any pending auto-advance timer when Part 2 question changes
  useEffect(() => {
    setPart2MatrixStmtIdx(0);
    if (part2AutoAdvanceTimerRef.current !== null) {
      window.clearTimeout(part2AutoAdvanceTimerRef.current);
      part2AutoAdvanceTimerRef.current = null;
    }
  }, [part2StepIdx, screen]);

  useEffect(() => {
    return () => {
      if (part2AutoAdvanceTimerRef.current !== null) {
        window.clearTimeout(part2AutoAdvanceTimerRef.current);
      }
    };
  }, []);

  // Auto-expand registered identity editor if validation flags a legal-name error
  useEffect(() => {
    if (highlightedFieldId === 'legal-name') {
      setEditingRegisteredIdentity(true);
    }
  }, [highlightedFieldId]);

  const renderLanguageToggle = () => (
    <div
      className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 shrink-0"
      role="group"
      aria-label="Language"
    >
      <button
        type="button"
        onClick={() => handleToggleApplicantLang('en')}
        className={`px-2 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
          applicantLang === 'en'
            ? 'bg-white text-slate-900 shadow-2xs'
            : 'text-slate-500 hover:text-slate-800'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => handleToggleApplicantLang('hil')}
        title="Hiligaynon / Ilonggo assist"
        className={`px-2 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
          applicantLang === 'hil'
            ? 'bg-teal-700 text-white shadow-2xs'
            : 'text-slate-500 hover:text-slate-800'
        }`}
      >
        Hil
      </button>
    </div>
  );

  // Keep phone viewport aligned to top when moving between screens, Part 1 steps, or Part 2 questions
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [screen, part1StepIdx, part2StepIdx]);

  // Initialize in-memory Preview Sandbox when previewConfig is provided (zero DB reads/writes)
  useEffect(() => {
    if (!previewConfig) return;
    const availableMunis =
      previewConfig.municipalities.length > 0
        ? previewConfig.municipalities
        : [previewConfig.defaultMunicipality || FALLBACK_PREVIEW_MUNICIPALITY];
    const targetMuni =
      previewConfig.defaultMunicipality || availableMunis[0] || FALLBACK_PREVIEW_MUNICIPALITY;

    setPublicMunicipalities(availableMunis);
    setForm(previewConfig.draftForm);
    setLoadError(null);
    setLoading(false);

    const jump = previewConfig.initialStageJump || 'start';
    if (jump === 'start') {
      if (previewConfig.scenario === 'online') {
        setMunicipality(null);
        setSelectedMunicipalityId('');
        setScreen('select_municipality');
      } else {
        setMunicipality(targetMuni);
        setSelectedMunicipalityId(targetMuni.id);
        setScreen('walkin_register');
      }
      return;
    }

    // Quick-jump directly into ANY stage of the full applicant journey with an ephemeral sample couple
    const sampleCouple = buildSamplePreviewCouple(targetMuni.id);
    const nowIso = new Date().toISOString();
    setMunicipality(targetMuni);
    setSelectedMunicipalityId(targetMuni.id);
    setActiveCode(sampleCouple.registrationNo);
    setScheduledSession(null);
    setLeadCounselorName(undefined);
    setCoCounselorNames([]);
    setJustSealedPart2(false);
    setEditingRegisteredIdentity(false);

    if (jump === 'partner_gate') {
      setCouple(sampleCouple);
      setActiveParty(null);
      setScreen('partner_gate');
      return;
    }

    if (jump === 'conflicts') {
      const matchField = previewConfig.draftForm.fields.find(
        (f) => getFieldStage(f) === 'part1_pre_intake' && f.mustMatchPartner
      );
      const conflictCouple: CoupleRecord = {
        ...sampleCouple,
        intake: {
          ...sampleCouple.intake,
          groomSubmittedAt: nowIso,
          brideSubmittedAt: nowIso,
          groomAnswers: {
            ...sampleCouple.intake.groomAnswers,
            ...(matchField
              ? {
                  [matchField.id]:
                    matchField.type === 'date'
                      ? buildPreviewWeddingDate()
                      : matchField.options?.[0] || 'Brgy. Ungka II, Pavia, Iloilo',
                }
              : {}),
          },
          brideAnswers: {
            ...sampleCouple.intake.brideAnswers,
            ...(matchField
              ? {
                  [matchField.id]:
                    matchField.type === 'date'
                      ? (() => {
                          const d = new Date();
                          d.setDate(d.getDate() + 45);
                          return d.toISOString().slice(0, 10);
                        })()
                      : matchField.options?.[1] || 'Brgy. Mali-ao, Pavia, Iloilo',
                }
              : {}),
          },
        },
      };
      setCouple(conflictCouple);
      setActiveParty('groom');
      setScreen('status_hub');
      return;
    }

    if (jump === 'part2_pin') {
      const pinReadyCouple: CoupleRecord = {
        ...sampleCouple,
        intake: {
          ...sampleCouple.intake,
          groomSubmittedAt: nowIso,
          brideSubmittedAt: nowIso,
          part2Unlocked: true,
        },
      };
      setCouple(pinReadyCouple);
      setActiveParty('groom');
      setPinInput('');
      setVerifiedPin(null);
      setPinError(null);
      setScreen('part2_pin_gate');
      return;
    }

    if (jump === 'live_queued' || jump === 'live_scheduled') {
      const sessionDateObj = new Date();
      sessionDateObj.setDate(sessionDateObj.getDate() + 4);
      const sessionIsoDate = `${sessionDateObj.getFullYear()}-${String(
        sessionDateObj.getMonth() + 1
      ).padStart(2, '0')}-${String(sessionDateObj.getDate()).padStart(2, '0')}`;
      const sampleSession: PMOCSession | null =
        jump === 'live_scheduled'
          ? {
              id: 'preview_session_1',
              municipalityId: targetMuni.id,
              sessionCode: `PMOC-${targetMuni.name.slice(0, 3).toUpperCase()}-2026-04`,
              date: sessionIsoDate,
              startTime: '08:30 AM',
              endTime: '12:00 PM',
              venue: `${targetMuni.hallAddress || `${targetMuni.name} Municipal Hall`} — Conference Room A`,
              track: 'Orientation & Counseling (18-25)',
              leadCounselorId: 'preview_c1',
              coCounselorIds: ['preview_c2'],
              maxCapacity: 25,
              enrolledCoupleIds: [sampleCouple.id],
              status: 'Scheduled',
            }
          : null;

      const completedCouple: CoupleRecord = {
        ...sampleCouple,
        status: jump === 'live_scheduled' ? 'Scheduled' : 'Verified & Ready',
        scheduledSessionId: sampleSession?.id,
        intake: {
          ...sampleCouple.intake,
          groomSubmittedAt: nowIso,
          brideSubmittedAt: nowIso,
          part2GroomSubmittedAt: nowIso,
          part2BrideSubmittedAt: nowIso,
          sessionAttendance:
            jump === 'live_scheduled'
              ? {
                  orientationAttended: true,
                  orientationAttendedAt: nowIso,
                  counselingAttended: true,
                  counselingAttendedAt: nowIso,
                }
              : undefined,
        },
        orientationCertificate:
          jump === 'live_scheduled'
            ? {
                controlNumber: `PMO-ILO-${targetMuni.name.slice(0, 3).toUpperCase()}-2026-0042`,
                issuedAt: nowIso,
                issuedBy: 'Preview Municipal Encoder',
                verificationHash: 'PREVIEW-SAMPLE-HASH-0042',
              }
            : undefined,
      };
      setCouple(completedCouple);
      setActiveParty('groom');
      setScheduledSession(sampleSession);
      if (jump === 'live_scheduled') {
        setLeadCounselorName('Ms. Elena M. Reyes, RSW (Lead PMOC Counselor)');
        setCoCounselorNames(['Mr. Carlo D. Villanueva (POPCOM Officer)']);
      }
      setLastSyncedAt(
        new Date().toLocaleTimeString('en-PH', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
      setScreen('live_schedule');
      return;
    }

    setCouple(sampleCouple);
    const targetParty: 'groom' | 'bride' =
      jump === 'part1_bride' || jump === 'part2_bride' ? 'bride' : 'groom';
    setActiveParty(targetParty);

    const ownAnswers =
      targetParty === 'groom'
        ? { ...sampleCouple.intake.groomAnswers }
        : { ...sampleCouple.intake.brideAnswers };
    const ownName =
      targetParty === 'groom'
        ? sampleCouple.intake.groomName || ''
        : sampleCouple.intake.brideName || '';
    const savedDob = typeof ownAnswers.__birthDate === 'string' ? ownAnswers.__birthDate : '';
    const dobField = previewConfig.draftForm.fields.find(
      (f) => getFieldStage(f) === 'part1_pre_intake' && f.type === 'date_birthdate_auto_age'
    );
    if (dobField && savedDob && !ownAnswers[dobField.id]) {
      ownAnswers[dobField.id] = savedDob;
    }

    setPartnerNameParts(
      hydrateStructuredName(ownName, ownAnswers.__nameParts || null, targetParty !== 'bride')
    );
    setPartnerBirthDate(savedDob);
    setPart1Answers(ownAnswers);
    setPart1StepIdx(0);

    if (jump === 'part2_groom' || jump === 'part2_bride') {
      setVerifiedPin(targetParty === 'groom' ? '1111' : '2222');
      setPart2Answers({});
      setPart2StepIdx(0);
      setScreen('part2_exam');
    } else {
      setScreen('part1_form');
    }
  }, [previewConfig]);

  // Load all registered municipalities when opened via shared provincial apply link (?apply=1)
  useEffect(() => {
    if (isPreview || !openProvincialApply || activeCode) return;
    setLoading(true);
    setLoadError(null);
    fetchPublicMunicipalities().then((res) => {
      if (res.error) {
        setLoadError(res.error);
      } else {
        setPublicMunicipalities(res.municipalities);
      }
      setLoading(false);
    });
  }, [isPreview, openProvincialApply, activeCode]);

  // Load Walk-In municipality header if opened via ?walkin=MUNI-ID
  useEffect(() => {
    if (isPreview || !walkInMunicipalityId || openProvincialApply || activeCode) return;
    setLoading(true);
    fetchMunicipalityPublic(walkInMunicipalityId).then((res) => {
      if (res.error || !res.municipality) {
        setLoadError(res.error || 'Municipality walk-in link is invalid.');
      } else {
        setMunicipality(res.municipality);
        setSelectedMunicipalityId(res.municipality.id);
      }
      setLoading(false);
    });
  }, [isPreview, walkInMunicipalityId, openProvincialApply, activeCode]);

  // Keep latest form & party in refs so loading a Couple Code never triggers a React effect loop
  const formRef = useRef<FormTemplate | null>(form);
  formRef.current = form;
  const activePartyRef = useRef<'groom' | 'bride' | null>(activeParty);
  activePartyRef.current = activeParty;
  const bundleRequestSeqRef = useRef(0);

  const hydratePartyFromBundle = useCallback(
    (
      c: CoupleRecord,
      party: 'groom' | 'bride',
      forceHomeScreen = false,
      bundleForm?: FormTemplate | null
    ) => {
      const ownAnswers = {
        ...((party === 'groom' ? c.intake.groomAnswers : c.intake.brideAnswers) || {}),
      };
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

      const template = bundleForm || formRef.current;
      const dobField = template?.fields.find(
        (f) =>
          getFieldStage(f) === 'part1_pre_intake' && f.type === 'date_birthdate_auto_age'
      );
      const savedDob =
        (dobField && typeof ownAnswers[dobField.id] === 'string' && ownAnswers[dobField.id]) ||
        (typeof ownAnswers.__birthDate === 'string' ? ownAnswers.__birthDate : '');

      if (dobField && savedDob && !ownAnswers[dobField.id]) {
        ownAnswers[dobField.id] = savedDob;
      }

      const baseNameParts = hydrateStructuredName(
        ownName,
        ownAnswers && typeof ownAnswers.__nameParts === 'object' ? ownAnswers.__nameParts : null,
        party !== 'bride'
      );

      // Restore any unsaved local Part 1 phone draft so weak signal / reloads never lose progress
      const savedDraft =
        !isPreview && !alreadySubmittedPart1 ? loadPart1Draft(c.registrationNo, party) : null;

      if (savedDraft) {
        const mergedAnswers = { ...ownAnswers, ...savedDraft.answers };
        setPartnerNameParts(savedDraft.partnerNameParts || baseNameParts);
        setPartnerBirthDate(savedDraft.partnerBirthDate || savedDob || '');
        setPart1Answers(mergedAnswers);
        setPart1StepIdx(typeof savedDraft.stepIdx === 'number' && savedDraft.stepIdx >= 0 ? savedDraft.stepIdx : 0);
        setRestoredDraftAt(savedDraft.savedAt);
        setLastDraftSavedAt(savedDraft.savedAt);
      } else {
        setPartnerNameParts(baseNameParts);
        setPartnerBirthDate(savedDob || '');
        setPart1Answers(ownAnswers);
        setRestoredDraftAt(null);
        setLastDraftSavedAt(null);
      }

      if (alreadySubmittedPart2) {
        setScreen(effectiveKioskMode ? 'part2_sealed' : 'live_schedule');
      } else if (forceHomeScreen || alreadySubmittedPart1) {
        setScreen(alreadySubmittedPart1 ? 'status_hub' : 'part1_form');
      } else {
        setScreen('part1_form');
      }
    },
    [effectiveKioskMode, isPreview]
  );

  const loadBundle = useCallback(
    async (initialLoad = false) => {
      if (isPreview) return;
      if (!activeCode) return;
      const reqId = ++bundleRequestSeqRef.current;
      if (initialLoad) {
        setLoading(true);
        setLoadError(null);
      }
      const bundle = await fetchIntakeBundleByCode(activeCode);
      if (reqId !== bundleRequestSeqRef.current) return;

      if (bundle.error || !bundle.couple) {
        if (initialLoad) {
          setLoadError(bundle.error || 'Couple case not found.');
          setLoading(false);
        }
        return;
      }

      const nextCouple = bundle.couple;
      const nextSession = bundle.session || null;

      // Detect meaningful live office updates while applicant is viewing their status/schedule
      const nextSig = {
        code: nextCouple.registrationNo,
        sessionKey: nextSession
          ? `${nextSession.id}|${nextSession.date}|${nextSession.startTime}|${nextSession.endTime}|${nextSession.venue}|${nextSession.track}`
          : '',
        groomP2: Boolean(nextCouple.intake.part2GroomSubmittedAt),
        brideP2: Boolean(nextCouple.intake.part2BrideSubmittedAt),
        orientAtt: Boolean(nextCouple.intake.sessionAttendance?.orientationAttended),
        counselAtt: Boolean(nextCouple.intake.sessionAttendance?.counselingAttended),
        orientCert:
          nextCouple.orientationCertificate && !nextCouple.orientationCertificate.revokedAt
            ? nextCouple.orientationCertificate.controlNumber
            : '',
        counselCert:
          nextCouple.counselingCertificate && !nextCouple.counselingCertificate.revokedAt
            ? nextCouple.counselingCertificate.controlNumber
            : '',
        part2Unlocked: Boolean(nextCouple.intake.part2Unlocked),
      };

      const prevSig = prevLiveSigRef.current;
      if (!initialLoad && prevSig && prevSig.code === nextSig.code) {
        if (!prevSig.sessionKey && nextSig.sessionKey) {
          setLiveUpdateBanner(
            `New PMOC Schedule Assigned: ${formatDateMmDdYyyy(nextSession!.date)} · ${nextSession!.startTime} – ${nextSession!.endTime}`
          );
        } else if (prevSig.sessionKey && !nextSig.sessionKey) {
          setLiveUpdateBanner(
            'Your previous PMOC session was marked for rescheduling. Your new schedule will appear here automatically once assigned.'
          );
        } else if (prevSig.sessionKey && nextSig.sessionKey && prevSig.sessionKey !== nextSig.sessionKey) {
          setLiveUpdateBanner(
            `Schedule Updated by Office: ${formatDateMmDdYyyy(nextSession!.date)} · ${nextSession!.startTime} – ${nextSession!.endTime}`
          );
        } else if (
          (!prevSig.orientCert && nextSig.orientCert) ||
          (!prevSig.counselCert && nextSig.counselCert)
        ) {
          setLiveUpdateBanner('Official PMOC Certificate Released! Check your certificate details below.');
        } else if (
          (!prevSig.orientAtt && nextSig.orientAtt) ||
          (!prevSig.counselAtt && nextSig.counselAtt)
        ) {
          setLiveUpdateBanner('Your PMOC Session Attendance was just verified by the office.');
        } else if (
          (!prevSig.groomP2 && nextSig.groomP2) ||
          (!prevSig.brideP2 && nextSig.brideP2)
        ) {
          setLiveUpdateBanner('Your partner just completed Part 2! Both records are now synced.');
        } else if (!prevSig.part2Unlocked && nextSig.part2Unlocked) {
          setLiveUpdateBanner('Part 2 In-Office Exam is now unlocked by the municipal staff.');
        }
      }
      prevLiveSigRef.current = nextSig;

      setCouple(nextCouple);
      setMunicipality(bundle.municipality);
      setForm(bundle.form);
      setScheduledSession(nextSession);
      setLeadCounselorName(bundle.leadCounselorName);
      setCoCounselorNames(bundle.coCounselorNames || []);
      setLastSyncedAt(
        new Date().toLocaleTimeString('en-PH', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );

      const savedLocal = loadSavedRecentCouple();
      const rememberedParty =
        activePartyRef.current ||
        (savedLocal && savedLocal.code === nextCouple.registrationNo
          ? savedLocal.lastParty || null
          : null);

      if (!effectiveKioskMode) {
        const bothP2 = nextSig.groomP2 && nextSig.brideP2;
        const myP2 =
          rememberedParty === 'groom'
            ? nextSig.groomP2
            : rememberedParty === 'bride'
            ? nextSig.brideP2
            : bothP2;
        saveRecentCouple({
          code: nextCouple.registrationNo,
          municipalityName: bundle.municipality?.name,
          groomLabel: nextCouple.groomLabel,
          brideLabel: nextCouple.brideLabel,
          lastParty: rememberedParty || undefined,
          myPart2Done: myP2,
          bothPart2Done: bothP2,
          hasSchedule: Boolean(nextSession),
          scheduleDate: nextSession?.date || '',
          scheduleTime: nextSession ? `${nextSession.startTime} – ${nextSession.endTime}` : '',
          scheduleVenue: nextSession?.venue || '',
          scheduleTrack: nextSession?.track || '',
          certIssued: Boolean(nextSig.orientCert || nextSig.counselCert),
        });
      }

      if (initialLoad) {
        const currentParty = activePartyRef.current;
        const effectiveParty = currentParty || rememberedParty;
        if (shouldJumpDirectlyToLiveSchedule(nextCouple, effectiveParty, nextSession, effectiveKioskMode)) {
          if (effectiveParty && !currentParty) {
            setActiveParty(effectiveParty);
          }
          setScreen('live_schedule');
        } else if (currentParty) {
          hydratePartyFromBundle(nextCouple, currentParty, true, bundle.form);
        } else {
          setScreen('partner_gate');
        }
        setLoading(false);
      }
    },
    [isPreview, effectiveKioskMode, activeCode, hydratePartyFromBundle]
  );

  useEffect(() => {
    if (isPreview) return;
    if (activeCode) {
      loadBundle(true);
    }
  }, [isPreview, activeCode, loadBundle]);

  // Always-connected silent background auto-sync for couple status & schedule screens
  useEffect(() => {
    if (isPreview || !activeCode) return;
    const isLiveScreen =
      screen === 'live_schedule' ||
      screen === 'status_hub' ||
      screen === 'part2_sealed' ||
      screen === 'partner_gate';
    if (!isLiveScreen) return;

    const triggerSync = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      loadBundle(false);
    };

    const intervalId = window.setInterval(triggerSync, 15000);
    window.addEventListener('focus', triggerSync);
    window.addEventListener('online', triggerSync);
    document.addEventListener('visibilitychange', triggerSync);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', triggerSync);
      window.removeEventListener('online', triggerSync);
      document.removeEventListener('visibilitychange', triggerSync);
    };
  }, [isPreview, activeCode, screen, loadBundle]);

  // Background check on status hub for Part 1 sync + Office Part 2 unlock
  useEffect(() => {
    if (isPreview) return;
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
  }, [isPreview, screen, couple, activeParty, loadBundle]);

  const part1VisibleFields: FormQuestionField[] = useMemo(() => {
    if (!form || !activeParty) return [];
    return form.fields.filter((f) => {
      if (getFieldStage(f) !== 'part1_pre_intake') return false;
      if (!isFieldAvailableForParty(f, activeParty)) return false;
      return evaluateConditionalRule(f.conditionalDisplay, part1Answers);
    });
  }, [form, activeParty, part1Answers]);

  // Dynamic category-based wizard steps derived from live conditional visibility.
  // All answers stay in the shared `part1Answers` map so cross-step logic never breaks,
  // and any category whose conditional questions are all currently hidden auto-skips.
  const part1Steps = useMemo(() => {
    const groups: Array<{
      id: string;
      title: string;
      includeLegalName: boolean;
      fields: FormQuestionField[];
    }> = [];
    const byCategory = new Map<string, FormQuestionField[]>();

    for (const field of part1VisibleFields) {
      const cat = (field.category || 'General').trim() || 'General';
      if (!byCategory.has(cat)) {
        byCategory.set(cat, []);
      }
      byCategory.get(cat)!.push(field);
    }

    if (byCategory.size === 0) {
      return [
        {
          id: 'Basic Information',
          title: 'Basic Information',
          includeLegalName: true,
          fields: [] as FormQuestionField[],
        },
      ];
    }

    let idx = 0;
    for (const [cat, fields] of byCategory.entries()) {
      groups.push({
        id: cat,
        title: cat,
        includeLegalName: idx === 0,
        fields,
      });
      idx += 1;
    }
    return groups;
  }, [part1VisibleFields]);

  const part1GlobalIndexById = useMemo(() => {
    const map = new Map<string, number>();
    part1VisibleFields.forEach((f, idx) => map.set(f.id, idx + 1));
    return map;
  }, [part1VisibleFields]);

  const safePart1StepIdx = Math.min(part1StepIdx, Math.max(0, part1Steps.length - 1));
  const currentPart1Step = part1Steps[safePart1StepIdx] || part1Steps[0];

  const part1Progress = useMemo(() => {
    const total = part1VisibleFields.length;
    if (total === 0) return { answered: 0, total: 0, pct: 100 };
    const addrMetaBag =
      part1Answers.__addressMeta && typeof part1Answers.__addressMeta === 'object'
        ? (part1Answers.__addressMeta as Record<string, StructuredAddressMeta | null>)
        : {};
    const occMetaBag =
      part1Answers.__occupationMeta && typeof part1Answers.__occupationMeta === 'object'
        ? (part1Answers.__occupationMeta as Record<string, StructuredOccupationMeta | null>)
        : {};
    const relMetaBag =
      part1Answers.__religionMeta && typeof part1Answers.__religionMeta === 'object'
        ? (part1Answers.__religionMeta as Record<string, StructuredReligionMeta | null>)
        : {};

    let answered = 0;
    for (const q of part1VisibleFields) {
      const val = part1Answers[q.id];
      if (q.type === 'address_ph_foreign') {
        if (!validateStructuredAddress(addrMetaBag[q.id], val, q.label)) answered++;
      } else if (q.type === 'occupation_sector') {
        if (!validateStructuredOccupation(occMetaBag[q.id], val, q.label, q.guidedOptions)) answered++;
      } else if (q.type === 'religion_group') {
        if (!validateStructuredReligion(relMetaBag[q.id], val, q.label, q.guidedOptions)) answered++;
      } else if (q.type === 'likert_matrix') {
        if (!validateMatrixAnswer(q, val)) answered++;
      } else if (isPhilippineContactField(q)) {
        const naVal = q.allowNotApplicable
          ? (q.notApplicableLabel || 'Not applicable / None').trim() || 'Not applicable / None'
          : undefined;
        if (validatePhilippineMobileNumber(val, undefined, naVal).valid) answered++;
      } else if (Array.isArray(val)) {
        if (val.length > 0) answered++;
      } else if (val !== undefined && val !== null && String(val).trim() !== '') {
        answered++;
      }
    }
    return {
      answered,
      total,
      pct: Math.round((answered / total) * 100),
    };
  }, [part1VisibleFields, part1Answers]);

  const part2FieldsForPartner: FormQuestionField[] = useMemo(() => {
    if (!form || !activeParty || !couple) return [];
    const basePart2 = form.fields.filter((f) => {
      if (getFieldStage(f) !== 'part2_office_exam') return false;
      if (!isFieldAvailableForParty(f, activeParty)) return false;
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

  const minTentativeMarriageDate = useMemo(() => getMinTentativeMarriageDate(), []);

  const part1DobField = useMemo(
    () => part1VisibleFields.find((f) => f.type === 'date_birthdate_auto_age') || null,
    [part1VisibleFields]
  );

  const effectivePart1MarriageDate = useMemo(() => {
    const customWeddingField = part1VisibleFields.find((f) => isTentativeMarriageDateField(f));
    const customVal = customWeddingField ? part1Answers[customWeddingField.id] : '';
    if (typeof customVal === 'string' && customVal.trim()) return customVal.trim();
    return couple?.targetWeddingDate || '';
  }, [part1VisibleFields, part1Answers, couple?.targetWeddingDate]);

  const effectivePart1BirthDate = useMemo(() => {
    if (part1DobField && typeof part1Answers[part1DobField.id] === 'string' && part1Answers[part1DobField.id]) {
      return part1Answers[part1DobField.id];
    }
    return partnerBirthDate;
  }, [part1DobField, part1Answers, partnerBirthDate]);

  const detectedAge = useMemo(() => {
    const age = calculateAgeOnDate(
      effectivePart1BirthDate,
      effectivePart1MarriageDate || undefined
    );
    return age === null ? undefined : age;
  }, [effectivePart1BirthDate, effectivePart1MarriageDate]);

  const conflictReport = useMemo(() => {
    if (!form || !couple) {
      return { discrepancies: [], unresolvedCount: 0, matchedCount: 0, totalMatchFields: 0 };
    }
    return evaluatePartnerDiscrepancies(form.fields, couple.intake);
  }, [form, couple]);

  const handleSelectPartyFromGate = (party: 'groom' | 'bride') => {
    if (!couple) return;
    setActiveParty(party);
    if (!effectiveKioskMode) {
      saveRecentCouple({
        code: couple.registrationNo,
        municipalityName: municipality?.name,
        groomLabel: couple.groomLabel,
        brideLabel: couple.brideLabel,
        lastParty: party,
      });
    }
    setPart1StepIdx(0);
    setPart1Error(null);
    setHighlightedFieldId(null);
    setPinInput('');
    setVerifiedPin(null);
    setPinError(null);
    setPart2Answers({});
    setPart2StepIdx(0);
    hydratePartyFromBundle(couple, party, true);
  };

  const focusWalkInError = (
    msg: string,
    target:
      | 'weddingDate'
      | 'groomName'
      | 'groomDob'
      | 'brideName'
      | 'brideDob'
      | 'sandboxAck',
    nameField?: StructuredNameFieldKey
  ) => {
    setWalkInError(msg);
    setWalkInFieldError({ target, nameField });
    const elementId =
      target === 'weddingDate'
        ? 'walkin-wedding-date'
        : target === 'groomName'
        ? nameField
          ? `walkin-groom-${nameField}`
          : 'walkin-groom-card'
        : target === 'groomDob'
        ? 'walkin-groom-dob'
        : target === 'brideName'
        ? nameField
          ? `walkin-bride-${nameField}`
          : 'walkin-bride-card'
        : target === 'brideDob'
        ? 'walkin-bride-dob'
        : 'walkin-sandbox-ack';
    window.setTimeout(() => {
      document.getElementById(elementId)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 30);
  };

  const performWalkInCreate = async (bypassDuplicateCheck = false) => {
    const targetMuniId = selectedMunicipalityId || walkInMunicipalityId || municipality?.id;
    if (!targetMuniId) return;

    const weddingErr = validateTentativeMarriageDate(walkInWeddingDate);
    if (weddingErr) {
      focusWalkInError(weddingErr, 'weddingDate');
      return;
    }

    const groomErr = getStructuredNameFieldError(walkInGroomParts, 'Groom', true);
    if (groomErr) {
      focusWalkInError(groomErr.message, 'groomName', groomErr.field);
      return;
    }
    const groomDobErr = validateBirthDateAgainstMarriageDate(
      walkInGroomDob,
      walkInWeddingDate,
      'Groom'
    );
    if (groomDobErr) {
      focusWalkInError(groomDobErr, 'groomDob');
      return;
    }

    const brideErr = getStructuredNameFieldError(walkInBrideParts, 'Bride', false);
    if (brideErr) {
      focusWalkInError(brideErr.message, 'brideName', brideErr.field);
      return;
    }
    const brideDobErr = validateBirthDateAgainstMarriageDate(
      walkInBrideDob,
      walkInWeddingDate,
      'Bride'
    );
    if (brideDobErr) {
      focusWalkInError(brideDobErr, 'brideDob');
      return;
    }

    const groomAgeOnWedding = calculateAgeOnDate(walkInGroomDob, walkInWeddingDate) ?? undefined;
    const brideAgeOnWedding = calculateAgeOnDate(walkInBrideDob, walkInWeddingDate) ?? undefined;
    const groomFull = formatStructuredName(walkInGroomParts, true);
    const brideFull = formatStructuredName(walkInBrideParts, false);

    if (isPreview && previewConfig) {
      const nowIso = new Date().toISOString();
      const previewCouple: CoupleRecord = {
        id: `preview_couple_${Date.now()}`,
        registrationNo: 'TEST-PREVIEW-01',
        municipalityId: targetMuniId,
        groomLabel: groomFull,
        brideLabel: brideFull,
        groomAge: groomAgeOnWedding,
        brideAge: brideAgeOnWedding,
        targetWeddingDate: walkInWeddingDate,
        status: 'Pending Partner Input',
        intake: {
          groomName: groomFull,
          brideName: brideFull,
          groomAnswers: {
            __nameParts: walkInGroomParts,
            __birthDate: walkInGroomDob,
          },
          brideAnswers: {
            __nameParts: walkInBrideParts,
            __birthDate: walkInBrideDob,
          },
          resolutions: {},
          part2Unlocked: true,
          part2UnlockedAt: nowIso,
          part2UnlockedBy: 'Preview Sandbox',
          part2GroomPin: '1111',
          part2BridePin: '2222',
          part2GroomAnswers: {},
          part2BrideAnswers: {},
        },
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setWalkInError(null);
      setWalkInFieldError(null);
      setDuplicateMatches([]);
      setCouple(previewCouple);
      setForm(previewConfig.draftForm);
      setActiveCode(previewCouple.registrationNo);
      setActiveParty(null);
      setScreen('partner_gate');
      return;
    }

    if (isSandboxActive && !sandboxAcknowledged) {
      focusWalkInError(
        'Please check the Sandbox / Training Mode confirmation box below before creating a test Couple Code.',
        'sandboxAck'
      );
      return;
    }

    setCreatingWalkIn(true);
    setWalkInError(null);
    setWalkInFieldError(null);

    if (!bypassDuplicateCheck) {
      const matches = await findPossibleDuplicateCouplesRemote({
        municipalityId: targetMuniId,
        groomName: groomFull,
        brideName: brideFull,
        targetWeddingDate: walkInWeddingDate,
        isSandbox: isSandboxActive,
      });
      if (matches.length > 0) {
        setDuplicateMatches(matches);
        setCreatingWalkIn(false);
        return;
      }
    }

    setDuplicateMatches([]);
    const res = await registerWalkInCoupleRemote({
      municipalityId: targetMuniId,
      groomName: groomFull,
      brideName: brideFull,
      groomBirthDate: walkInGroomDob,
      brideBirthDate: walkInBrideDob,
      groomAge: groomAgeOnWedding,
      brideAge: brideAgeOnWedding,
      groomNameParts: walkInGroomParts,
      brideNameParts: walkInBrideParts,
      targetWeddingDate: walkInWeddingDate,
      isSandbox: isSandboxActive,
    });
    setCreatingWalkIn(false);
    if (res.error || !res.couple) {
      setWalkInError(res.error || 'Could not register couple application.');
      return;
    }

    if (!effectiveKioskMode) {
      saveRecentCouple({
        code: res.couple.registrationNo,
        municipalityName: municipality?.name,
        groomLabel: res.couple.groomLabel,
        brideLabel: res.couple.brideLabel,
      });
    }

    setCouple(res.couple);
    setActiveParty(null);
    setActiveCode(res.couple.registrationNo);
    setScreen('partner_gate');
  };

  const handleCreateWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    await performWalkInCreate(false);
  };

  const validateSinglePart1Field = (q: FormQuestionField): string | null => {
    const val = part1Answers[q.id];
    const cleanLabel = getCleanApplicantLabel(q.label);
    const activeOwnerLabel = activeParty === 'groom' ? 'Groom' : 'Bride';
    const isRequired = Boolean(q.required);

    if (q.type === 'address_ph_foreign') {
      const metaBag =
        part1Answers.__addressMeta && typeof part1Answers.__addressMeta === 'object'
          ? (part1Answers.__addressMeta as Record<string, StructuredAddressMeta | null>)
          : {};
      const meta = metaBag[q.id];
      const hasAddressInput =
        (typeof val === 'string' && val.trim().length > 0) ||
        Boolean(
          meta &&
            (meta.municipality ||
              meta.barangay ||
              meta.provinceOrCity ||
              meta.foreignAddress)
        );
      if (!isRequired && !hasAddressInput) return null;
      const baseErr = validateStructuredAddress(meta, val, cleanLabel);
      if (baseErr) return baseErr;

      // Enforce per-municipality "at least 1 resident" rule on primary Part 1 Current Address
      if (form && activeParty && couple && isPart1CurrentAddressField(q, form.fields)) {
        const otherSubmitted =
          activeParty === 'groom'
            ? Boolean(couple.intake.brideSubmittedAt)
            : Boolean(couple.intake.groomSubmittedAt);
        const otherAnswers =
          activeParty === 'groom' ? couple.intake.brideAnswers : couple.intake.groomAnswers;
        const residencyEval = evaluatePart1ResidencyPolicy({
          municipality,
          fields: form.fields,
          incomingAnswers: part1Answers,
          otherPartnerAnswers: otherAnswers,
          otherPartnerSubmitted: otherSubmitted,
        });
        if (!residencyEval.allowed && residencyEval.error) {
          return residencyEval.error;
        }
      }
      return null;
    }

    if (q.type === 'occupation_sector') {
      const occMetaBag =
        part1Answers.__occupationMeta && typeof part1Answers.__occupationMeta === 'object'
          ? (part1Answers.__occupationMeta as Record<string, StructuredOccupationMeta | null>)
          : {};
      const meta = occMetaBag[q.id];
      const hasOccInput =
        (typeof val === 'string' && val.trim().length > 0) ||
        Boolean(meta && (meta.sector || meta.specificWork));
      if (!isRequired && !hasOccInput) return null;
      return validateStructuredOccupation(meta, val, cleanLabel, q.guidedOptions);
    }

    if (q.type === 'religion_group') {
      const relMetaBag =
        part1Answers.__religionMeta && typeof part1Answers.__religionMeta === 'object'
          ? (part1Answers.__religionMeta as Record<string, StructuredReligionMeta | null>)
          : {};
      const meta = relMetaBag[q.id];
      const hasRelInput =
        (typeof val === 'string' && val.trim().length > 0) ||
        Boolean(meta && (meta.group || meta.specificReligion));
      if (!isRequired && !hasRelInput) return null;
      return validateStructuredReligion(meta, val, cleanLabel, q.guidedOptions);
    }

    if (q.type === 'likert_matrix') {
      if (!isRequired) {
        const parsed = parseMatrixAnswerValue(val);
        const hasAnyMatrixEntry = Object.values(parsed).some(
          (row) => Boolean(row?.rating?.trim()) || Boolean(row?.reason?.trim())
        );
        if (!hasAnyMatrixEntry) return null;
      }
      return validateMatrixAnswer(q, val, cleanLabel);
    }

    if (isPhilippineContactField(q)) {
      if (!isRequired && (val === undefined || val === null || String(val).trim() === '')) {
        return null;
      }
      const naVal = q.allowNotApplicable
        ? (q.notApplicableLabel || 'Not applicable / None').trim() || 'Not applicable / None'
        : undefined;
      const phoneCheck = validatePhilippineMobileNumber(val, cleanLabel, naVal);
      if (!phoneCheck.valid) {
        return phoneCheck.error || `Please enter a valid Philippine mobile number for "${cleanLabel}".`;
      }
      return null;
    }

    const missing =
      val === undefined ||
      val === null ||
      (Array.isArray(val) ? val.length === 0 : String(val).trim() === '');
    if (missing) {
      if (!isRequired) return null;
      return `Please answer: "${cleanLabel}"`;
    }

    if (isTentativeMarriageDateField(q)) {
      const marriageErr = validateTentativeMarriageDate(String(val));
      if (marriageErr) return marriageErr;
    }

    if (q.type === 'date_birthdate_auto_age') {
      const dobErr = validateBirthDateAgainstMarriageDate(
        String(val),
        effectivePart1MarriageDate,
        activeOwnerLabel
      );
      if (dobErr) return dobErr;
    }

    return null;
  };

  const validatePart1Step = (step: {
    includeLegalName: boolean;
    fields: FormQuestionField[];
  }): { message: string; fieldId: string; nameField?: StructuredNameFieldKey } | null => {
    const includeSuffix = activeParty !== 'bride';
    const activeOwnerLabel = activeParty === 'groom' ? 'Groom' : 'Bride';

    if (step.includeLegalName) {
      const nameErr = getStructuredNameFieldError(partnerNameParts, undefined, includeSuffix);
      if (nameErr) {
        return { message: nameErr.message, fieldId: 'legal-name', nameField: nameErr.field };
      }

      if (!part1DobField) {
        const dobErr = validateBirthDateAgainstMarriageDate(
          effectivePart1BirthDate,
          effectivePart1MarriageDate,
          activeOwnerLabel
        );
        if (dobErr) return { message: dobErr, fieldId: 'legal-name' };
      }
    }

    for (const q of step.fields) {
      const err = validateSinglePart1Field(q);
      if (err) return { message: err, fieldId: q.id };
    }

    return null;
  };

  const focusPart1FieldError = (
    msg: string,
    fieldId?: string,
    nameField?: StructuredNameFieldKey
  ) => {
    setPart1Error(msg);
    if (!fieldId) return;

    const ownerStepIdx =
      fieldId === 'legal-name'
        ? 0
        : part1Steps.findIndex((s) => s.fields.some((f) => f.id === fieldId));

    const switchedStep = ownerStepIdx >= 0 && ownerStepIdx !== safePart1StepIdx;
    if (switchedStep) {
      setPart1StepIdx(ownerStepIdx);
    }

    setHighlightedFieldId(fieldId);
    setHighlightedNameField(fieldId === 'legal-name' ? nameField || null : null);
    const scrollTargetId =
      fieldId === 'legal-name' && nameField
        ? `part1-name-${nameField}`
        : `intake-q-${fieldId}`;
    window.setTimeout(
      () => {
        document.getElementById(scrollTargetId)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      },
      switchedStep ? 120 : 30
    );
  };

  const handlePart1NextStep = () => {
    if (!currentPart1Step) return;
    setPart1Error(null);
    setHighlightedFieldId(null);
    setHighlightedNameField(null);

    const stepIssue = validatePart1Step(currentPart1Step);
    if (stepIssue) {
      focusPart1FieldError(stepIssue.message, stepIssue.fieldId, stepIssue.nameField);
      return;
    }

    if (safePart1StepIdx < part1Steps.length - 1) {
      setPart1StepIdx(safePart1StepIdx + 1);
    }
  };

  const handlePart1JumpToStep = (targetIdx: number) => {
    if (targetIdx === safePart1StepIdx) return;
    setPart1Error(null);
    setHighlightedFieldId(null);

    if (targetIdx < safePart1StepIdx) {
      setPart1StepIdx(targetIdx);
      return;
    }

    // Validate intermediate steps before jumping forward so required answers aren't skipped
    for (let i = safePart1StepIdx; i < targetIdx; i += 1) {
      const issue = validatePart1Step(part1Steps[i]);
      if (issue) {
        focusPart1FieldError(issue.message, issue.fieldId, issue.nameField);
        return;
      }
    }
    setPart1StepIdx(targetIdx);
  };

  const handleSubmitPart1 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couple || !form || !activeParty) return;

    // On non-final steps, pressing Enter / submitting advances cleanly to the next section
    if (safePart1StepIdx < part1Steps.length - 1) {
      handlePart1NextStep();
      return;
    }

    setPart1Error(null);
    setHighlightedFieldId(null);
    setHighlightedNameField(null);

    const includeSuffix = activeParty !== 'bride';
    const activeOwnerLabel = activeParty === 'groom' ? 'Groom' : 'Bride';

    for (const step of part1Steps) {
      const issue = validatePart1Step(step);
      if (issue) {
        focusPart1FieldError(issue.message, issue.fieldId, issue.nameField);
        return;
      }
    }

    const dobErr = validateBirthDateAgainstMarriageDate(
      effectivePart1BirthDate,
      effectivePart1MarriageDate,
      activeOwnerLabel
    );
    if (dobErr) {
      focusPart1FieldError(dobErr, part1DobField?.id || 'legal-name');
      return;
    }

    const assembledName = formatStructuredName(partnerNameParts, includeSuffix);
    const payloadAnswers = {
      ...part1Answers,
      __nameParts: partnerNameParts,
      __birthDate: effectivePart1BirthDate,
    };

    if (isPreview) {
      const nowIso = new Date().toISOString();
      const nextIntake = {
        ...couple.intake,
        ...(activeParty === 'groom'
          ? {
              groomName: assembledName,
              groomSubmittedAt: nowIso,
              groomAnswers: { ...couple.intake.groomAnswers, ...payloadAnswers },
            }
          : {
              brideName: assembledName,
              brideSubmittedAt: nowIso,
              brideAnswers: { ...couple.intake.brideAnswers, ...payloadAnswers },
            }),
      };
      const bothDone = Boolean(nextIntake.groomSubmittedAt && nextIntake.brideSubmittedAt);
      const report = evaluatePartnerDiscrepancies(form.fields, nextIntake);
      const nextStatus: CoupleRecord['status'] = !bothDone
        ? 'Pending Partner Input'
        : report.unresolvedCount > 0
        ? 'Conflict Detected'
        : 'Verified & Ready';

      setCouple({
        ...couple,
        groomLabel: activeParty === 'groom' ? assembledName : couple.groomLabel,
        brideLabel: activeParty === 'bride' ? assembledName : couple.brideLabel,
        groomAge: activeParty === 'groom' ? detectedAge : couple.groomAge,
        brideAge: activeParty === 'bride' ? detectedAge : couple.brideAge,
        status: nextStatus,
        intake: nextIntake,
        updatedAt: nowIso,
      });
      setScreen('status_hub');
      return;
    }

    setSubmittingPart1(true);
    const res = await submitPartnerAnswersRemote({
      coupleId: couple.id,
      party: activeParty,
      partnerName: assembledName,
      partnerAge: detectedAge,
      answers: payloadAnswers,
      fields: form.fields,
      evaluateConflicts: (fields, intake) => evaluatePartnerDiscrepancies(fields, intake),
    });
    setSubmittingPart1(false);

    if (res.error || !res.couple) {
      setPart1Error(res.error || 'Could not submit your answers.');
      return;
    }

    clearPart1Draft(couple.registrationNo, activeParty);
    setRestoredDraftAt(null);
    setLastDraftSavedAt(null);
    setCouple(res.couple);
    setScreen('status_hub');
    if (onSubmittedCouple) onSubmittedCouple(res.couple);
  };

  // Debounced local auto-save for Part 1 answers on the couple's phone (never stores Part 2 exam answers)
  useEffect(() => {
    if (isPreview || screen !== 'part1_form' || !couple?.registrationNo || !activeParty) {
      return;
    }
    const timer = window.setTimeout(() => {
      const nowIso = new Date().toISOString();
      savePart1Draft({
        registrationNo: couple.registrationNo,
        party: activeParty,
        partnerName: formatStructuredName(partnerNameParts, activeParty !== 'bride'),
        partnerNameParts,
        partnerBirthDate,
        answers: part1Answers,
        stepIdx: part1StepIdx,
        savedAt: nowIso,
      });
      setLastDraftSavedAt(nowIso);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    isPreview,
    screen,
    couple?.registrationNo,
    activeParty,
    partnerNameParts,
    partnerBirthDate,
    part1Answers,
    part1StepIdx,
  ]);

  const handleDownloadPassCard = async () => {
    if (!couple || downloadingPassCard) return;
    setDownloadingPassCard(true);
    try {
      const base = window.location.origin + window.location.pathname;
      const intakeUrl = `${base}?intake=${encodeURIComponent(couple.registrationNo)}`;
      await downloadCouplePassCardPng({
        couple,
        municipality,
        intakeUrl,
      });
      setPassCardSaved(true);
      window.setTimeout(() => setPassCardSaved(false), 2600);
    } catch {
      // ignore download errors
    } finally {
      setDownloadingPassCard(false);
    }
  };

  const handleSelfUpdateDiscrepancy = async (item: DiscrepancyItem, newValue: any) => {
    if (!couple || !form || !activeParty) return;
    const qId = item.question.id;
    const missing =
      newValue === undefined ||
      newValue === null ||
      (Array.isArray(newValue) ? newValue.length === 0 : String(newValue).trim() === '');
    if (missing) return;

    if (isPhilippineContactField(item.question)) {
      const naVal = item.question.allowNotApplicable
        ? (item.question.notApplicableLabel || 'Not applicable / None').trim() || 'Not applicable / None'
        : undefined;
      if (!validatePhilippineMobileNumber(newValue, undefined, naVal).valid) return;
    }

    setFixingQuestionId(qId);
    setPart1Answers((prev) => ({ ...prev, [qId]: newValue }));

    if (isPreview) {
      const nowIso = new Date().toISOString();
      const nextIntake = {
        ...couple.intake,
        ...(activeParty === 'groom'
          ? { groomAnswers: { ...couple.intake.groomAnswers, [qId]: newValue } }
          : { brideAnswers: { ...couple.intake.brideAnswers, [qId]: newValue } }),
      };
      const report = evaluatePartnerDiscrepancies(form.fields, nextIntake);
      setCouple({
        ...couple,
        status: report.unresolvedCount > 0 ? 'Conflict Detected' : 'Verified & Ready',
        intake: nextIntake,
        updatedAt: nowIso,
      });
      setDraftCorrections((prev) => {
        const next = { ...prev };
        delete next[qId];
        return next;
      });
      setFixingQuestionId(null);
      if (report.unresolvedCount === 0) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    const res = await submitPartnerAnswersRemote({
      coupleId: couple.id,
      party: activeParty,
      partnerName:
        formatStructuredName(partnerNameParts, activeParty !== 'bride') ||
        (activeParty === 'groom' ? 'Groom' : 'Bride'),
      partnerAge: detectedAge,
      answers: { [qId]: newValue },
      fields: form.fields,
      evaluateConflicts: (fields, intake) => evaluatePartnerDiscrepancies(fields, intake),
    });
    setFixingQuestionId(null);

    if (res.couple) {
      setCouple(res.couple);
      setDraftCorrections((prev) => {
        const next = { ...prev };
        delete next[qId];
        return next;
      });
      if (onSubmittedCouple) onSubmittedCouple(res.couple);
      const nextReport = evaluatePartnerDiscrepancies(form.fields, res.couple.intake);
      if (nextReport.unresolvedCount === 0) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const handleVerifyPart2Pin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couple || !activeParty) return;
    setPinError(null);

    if (isPreview) {
      const expectedPin = activeParty === 'groom' ? '1111' : '2222';
      if (pinInput.trim() !== expectedPin) {
        setPinError(`Preview mode test PIN for ${activeParty === 'groom' ? 'Groom' : 'Bride'} is ${expectedPin}.`);
        return;
      }
      setVerifiedPin(pinInput.trim());
      setPart2Answers({});
      setPart2StepIdx(0);
      setPart2Error(null);
      setScreen('part2_exam');
      return;
    }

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
      const val = part2Answers[q.id];
      const isRequired = Boolean(q.required);
      const missingIdx = part2VisibleFields.findIndex((x) => x.id === q.id);

      if (q.type === 'address_ph_foreign') {
        const metaBag =
          part2Answers.__addressMeta && typeof part2Answers.__addressMeta === 'object'
            ? (part2Answers.__addressMeta as Record<string, StructuredAddressMeta | null>)
            : {};
        const meta = metaBag[q.id];
        const hasAddressInput =
          (typeof val === 'string' && val.trim().length > 0) ||
          Boolean(
            meta &&
              (meta.municipality ||
                meta.barangay ||
                meta.provinceOrCity ||
                meta.foreignAddress)
          );
        if (!isRequired && !hasAddressInput) continue;
        const addrErr = validateStructuredAddress(meta, val, q.label);
        if (addrErr) {
          if (missingIdx >= 0) setPart2StepIdx(missingIdx);
          setPart2Error(addrErr);
          return;
        }
        continue;
      }

      if (q.type === 'occupation_sector') {
        const occMetaBag =
          part2Answers.__occupationMeta && typeof part2Answers.__occupationMeta === 'object'
            ? (part2Answers.__occupationMeta as Record<string, StructuredOccupationMeta | null>)
            : {};
        const meta = occMetaBag[q.id];
        const hasOccInput =
          (typeof val === 'string' && val.trim().length > 0) ||
          Boolean(meta && (meta.sector || meta.specificWork));
        if (!isRequired && !hasOccInput) continue;
        const occErr = validateStructuredOccupation(
          meta,
          val,
          q.label,
          q.guidedOptions
        );
        if (occErr) {
          if (missingIdx >= 0) setPart2StepIdx(missingIdx);
          setPart2Error(occErr);
          return;
        }
        continue;
      }

      if (q.type === 'religion_group') {
        const relMetaBag =
          part2Answers.__religionMeta && typeof part2Answers.__religionMeta === 'object'
            ? (part2Answers.__religionMeta as Record<string, StructuredReligionMeta | null>)
            : {};
        const meta = relMetaBag[q.id];
        const hasRelInput =
          (typeof val === 'string' && val.trim().length > 0) ||
          Boolean(meta && (meta.group || meta.specificReligion));
        if (!isRequired && !hasRelInput) continue;
        const relErr = validateStructuredReligion(
          meta,
          val,
          q.label,
          q.guidedOptions
        );
        if (relErr) {
          if (missingIdx >= 0) setPart2StepIdx(missingIdx);
          setPart2Error(relErr);
          return;
        }
        continue;
      }

      if (q.type === 'likert_matrix') {
        if (!isRequired) {
          const parsed = parseMatrixAnswerValue(val);
          const hasAnyMatrixEntry = Object.values(parsed).some(
            (row) => Boolean(row?.rating?.trim()) || Boolean(row?.reason?.trim())
          );
          if (!hasAnyMatrixEntry) continue;
        }
        const matrixErr = validateMatrixAnswer(q, val, q.label);
        if (matrixErr) {
          if (missingIdx >= 0) setPart2StepIdx(missingIdx);
          setPart2Error(matrixErr);
          return;
        }
        continue;
      }

      if (isPhilippineContactField(q)) {
        if (!isRequired && (val === undefined || val === null || String(val).trim() === '')) {
          continue;
        }
        const naVal = q.allowNotApplicable
          ? (q.notApplicableLabel || 'Not applicable / None').trim() || 'Not applicable / None'
          : undefined;
        const phoneCheck = validatePhilippineMobileNumber(val, q.label, naVal);
        if (!phoneCheck.valid) {
          if (missingIdx >= 0) setPart2StepIdx(missingIdx);
          setPart2Error(phoneCheck.error || `Please enter a valid Philippine mobile number for "${q.label}".`);
          return;
        }
        continue;
      }

      const missing =
        val === undefined ||
        val === null ||
        (Array.isArray(val) ? val.length === 0 : String(val).trim() === '');
      if (missing) {
        if (!isRequired) continue;
        if (missingIdx >= 0) setPart2StepIdx(missingIdx);
        setPart2Error(`Please answer required question: "${q.label}"`);
        return;
      }
    }

    if (isPreview) {
      const nowIso = new Date().toISOString();
      setPart2Answers({});
      setVerifiedPin(null);
      setPinInput('');
      setCouple({
        ...couple,
        intake: {
          ...couple.intake,
          ...(activeParty === 'groom'
            ? { part2GroomSubmittedAt: nowIso }
            : { part2BrideSubmittedAt: nowIso }),
        },
        updatedAt: nowIso,
      });
      setJustSealedPart2(true);
      setScreen(effectiveKioskMode ? 'part2_sealed' : 'live_schedule');
      return;
    }

    setSubmittingPart2(true);
    const res = await submitPart2AnswersRemote({
      coupleId: couple.id,
      party: activeParty,
      pin: verifiedPin,
      answers: part2Answers,
      via: effectiveKioskMode ? 'kiosk' : 'phone',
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
    if (!effectiveKioskMode) {
      const groomP2 = Boolean(sanitizedCouple.intake.part2GroomSubmittedAt);
      const brideP2 = Boolean(sanitizedCouple.intake.part2BrideSubmittedAt);
      saveRecentCouple({
        code: sanitizedCouple.registrationNo,
        municipalityName: municipality?.name,
        groomLabel: sanitizedCouple.groomLabel,
        brideLabel: sanitizedCouple.brideLabel,
        lastParty: activeParty,
        myPart2Done: true,
        bothPart2Done: groomP2 && brideP2,
        hasSchedule: Boolean(scheduledSession),
      });
      setJustSealedPart2(true);
      setScreen('live_schedule');
    } else {
      setScreen('part2_sealed');
    }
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

  const handleSafeExit = useCallback(() => {
    setPart2Answers({});
    setVerifiedPin(null);
    setPinInput('');
    setPinError(null);
    onExit();
  }, [onExit]);

  const renderExitButton = (label = 'Exit') => (
    <button
      type="button"
      onClick={handleSafeExit}
      className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
      aria-label="Exit questionnaire and return to login"
      title="Exit questionnaire and return to login"
    >
      <LogOut className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </button>
  );

  const renderSandboxBanner = (forceShow = false) => {
    if (isPreview) return null;
    if (!forceShow && !isSandboxActive) return null;
    return (
      <div
        role="alert"
        className="bg-amber-500 text-slate-950 border-b border-amber-600/40 px-4 py-2.5 text-xs"
      >
        <div className="max-w-xl mx-auto flex items-start gap-2">
          <FlaskConical className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="leading-snug">
            <strong className="uppercase tracking-wide">
              SANDBOX / TRAINING MODE — NOT FOR OFFICIAL MARRIAGE LICENSE.
            </strong>{' '}
            Test applications, schedules, and certificates submitted here will{' '}
            <strong>NOT</strong> be carried over to Live and will be permanently deleted once Sandbox ends.
          </p>
        </div>
      </div>
    );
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
    onChangeVal: (v: any) => void,
    onSingleTapCommit?: () => void
  ) => {
    const naValue = (q.notApplicableLabel || 'Not applicable / None').trim() || 'Not applicable / None';
    const isNaChecked = Boolean(q.allowNotApplicable) && currentVal === naValue;
    const isPart2Field = getFieldStage(q) === 'part2_office_exam';
    const formatOptionLabel = (opt: string) => {
      if (applicantLang !== 'hil') return { primary: opt, secondary: null as string | null };
      const hil = translateOptionHiligaynon(opt);
      return hil ? { primary: hil, secondary: opt } : { primary: opt, secondary: null as string | null };
    };

    const renderNaCheckbox = () =>
      q.allowNotApplicable ? (
        <label
          className={`min-h-[48px] px-3.5 py-2.5 border rounded-xl flex items-center gap-3 cursor-pointer text-sm font-medium transition active:scale-[0.99] ${
            isNaChecked
              ? 'border-slate-900 bg-slate-50 text-slate-900 font-semibold'
              : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-600'
          }`}
        >
          <input
            type="checkbox"
            checked={isNaChecked}
            onChange={(e) => onChangeVal(e.target.checked ? naValue : '')}
            className="accent-slate-900 w-5 h-5 rounded shrink-0"
          />
          <span>{naValue}</span>
        </label>
      ) : null;

    if (isPhilippineContactField(q)) {
      const phoneCheck = validatePhilippineMobileNumber(
        isNaChecked ? naValue : currentVal,
        undefined,
        q.allowNotApplicable ? naValue : undefined
      );
      const hasInput = !isNaChecked && String(currentVal || '').trim().length > 0;
      const showLiveError =
        hasInput &&
        (phoneCheck.prefixInvalid ||
          phoneCheck.digitCount > 11 ||
          (phoneCheck.digitCount > 0 && phoneCheck.digitCount < 11));

      return (
        <div className="space-y-2">
          <div className="relative">
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              disabled={isNaChecked}
              value={isNaChecked ? '' : String(currentVal || '')}
              onChange={(e) => {
                const formatted = formatPhilippinePhoneInput(e.target.value);
                onChangeVal(formatted);
              }}
              placeholder={isNaChecked ? naValue : q.placeholder || '0917-123-4567'}
              className={`w-full min-h-[48px] px-3.5 pr-16 py-3 text-base sm:text-sm font-mono-tabular placeholder:text-slate-400 border rounded-xl focus:outline-none focus:ring-2 ${
                isNaChecked
                  ? 'bg-slate-100 text-slate-400 border-slate-300'
                  : phoneCheck.valid && hasInput
                  ? 'bg-white text-slate-900 border-emerald-300 focus:ring-emerald-600'
                  : hasInput && (phoneCheck.prefixInvalid || phoneCheck.digitCount > 11)
                  ? 'bg-white text-slate-900 border-rose-400 focus:ring-rose-500'
                  : 'bg-white text-slate-900 border-slate-300 focus:ring-slate-900'
              }`}
            />
            {!isNaChecked && (
              <span
                className={`absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono-tabular font-bold pointer-events-none ${
                  phoneCheck.digitCount === 11 && phoneCheck.valid
                    ? 'text-emerald-700'
                    : phoneCheck.digitCount > 11 || phoneCheck.prefixInvalid
                    ? 'text-rose-600'
                    : 'text-slate-500'
                }`}
              >
                {phoneCheck.digitCount}/11
              </span>
            )}
          </div>

          {!isNaChecked && hasInput && phoneCheck.valid && (
            <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                Valid PH mobile number{phoneCheck.network ? ` (${phoneCheck.network})` : ''} · 11/11 digits
              </span>
            </p>
          )}

          {!isNaChecked && showLiveError && phoneCheck.error && (
            <p
              className={`text-xs font-semibold flex items-start gap-1.5 ${
                phoneCheck.prefixInvalid || phoneCheck.digitCount > 11
                  ? 'text-rose-700'
                  : 'text-amber-700'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{phoneCheck.error}</span>
            </p>
          )}

          {!isNaChecked && !hasInput && (
            <p className="text-xs text-slate-500">
              Philippine mobile format: 11 digits starting with a valid PH prefix (e.g., 0917-123-4567).
            </p>
          )}

          {renderNaCheckbox()}
        </div>
      );
    }

    if (q.type === 'text') {
      return (
        <div className="space-y-2">
          <input
            type="text"
            disabled={isNaChecked}
            value={isNaChecked ? '' : currentVal || ''}
            onChange={(e) => onChangeVal(e.target.value)}
            placeholder={isNaChecked ? naValue : q.placeholder || 'Type your answer...'}
            className={`w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm placeholder:text-slate-400 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 ${
              isNaChecked ? 'bg-slate-100 text-slate-400' : 'bg-white text-slate-900'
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
            className={`w-full px-3.5 py-3 text-base sm:text-sm placeholder:text-slate-400 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 ${
              isNaChecked ? 'bg-slate-100 text-slate-400' : 'bg-white text-slate-900'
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
            inputMode="numeric"
            disabled={isNaChecked}
            value={isNaChecked ? '' : currentVal ?? ''}
            onChange={(e) => onChangeVal(e.target.value)}
            placeholder={isNaChecked ? naValue : q.placeholder || '0'}
            className={`w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm font-mono-tabular placeholder:text-slate-400 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 ${
              isNaChecked ? 'bg-slate-100 text-slate-400' : 'bg-white text-slate-900'
            }`}
          />
          {renderNaCheckbox()}
        </div>
      );
    }

    if (q.type === 'date' || q.type === 'date_birthdate_auto_age') {
      const isDob = q.type === 'date_birthdate_auto_age';
      const isMarriageDate = isTentativeMarriageDateField(q);
      const maxDob = isDob
        ? getMaxBirthDateForMarriageDate(effectivePart1MarriageDate)
        : undefined;
      return (
        <div className="space-y-2">
          <DateInputMmDdYyyy
            disabled={isNaChecked}
            min={isMarriageDate ? minTentativeMarriageDate : undefined}
            max={maxDob}
            value={isNaChecked ? '' : currentVal || ''}
            onChange={(val) => {
              onChangeVal(val);
              if (isDob) setPartnerBirthDate(val);
            }}
            className={`w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm font-mono-tabular border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 ${
              isNaChecked ? 'bg-slate-100 text-slate-400' : 'bg-white text-slate-900'
            }`}
          />
          {isMarriageDate && (
            <p className="text-xs text-slate-500">
              Earliest allowed date: {formatDateMmDdYyyy(minTentativeMarriageDate)}
            </p>
          )}
          {q.type === 'date' ? renderNaCheckbox() : null}
        </div>
      );
    }

    if (q.type === 'radio' && q.options) {
      const visibleOpts = getVisibleOptionsForParty(q, activeParty);
      const useCompactPills = visibleOpts.length <= 6 && visibleOpts.every((o) => o.length <= 26);
      return (
        <div className={useCompactPills ? 'flex flex-wrap gap-2' : 'space-y-2'}>
          {visibleOpts.map((opt) => {
            const selected = currentVal === opt;
            const { primary, secondary } = formatOptionLabel(opt);
            return (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  onChangeVal(opt);
                  onSingleTapCommit?.();
                }}
                className={`${
                  useCompactPills ? 'px-4 py-2.5 rounded-full' : 'w-full px-3.5 py-3 rounded-xl text-left'
                } min-h-[46px] border flex items-center gap-2.5 cursor-pointer text-sm transition active:scale-[0.98] ${
                  selected
                    ? 'border-slate-900 bg-slate-900 text-white font-semibold shadow-xs'
                    : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-800 font-medium'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    selected ? 'border-white bg-white text-slate-900' : 'border-slate-300 bg-white'
                  }`}
                >
                  {selected && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <span className="leading-snug flex-1">
                  <span>{primary}</span>
                  {secondary && (
                    <span
                      className={`block text-[11px] font-normal ${
                        selected ? 'text-slate-200' : 'text-slate-400'
                      }`}
                    >
                      {secondary}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      );
    }

    if (q.type === 'checkbox' && q.options) {
      const visibleOpts = getVisibleOptionsForParty(q, activeParty);
      const arr = Array.isArray(currentVal) ? currentVal : [];
      return (
        <div className="space-y-2">
          {visibleOpts.map((opt) => {
            const checked = arr.includes(opt);
            const { primary, secondary } = formatOptionLabel(opt);
            return (
              <label
                key={opt}
                className={`min-h-[48px] px-3.5 py-3 border rounded-xl flex items-center gap-3 cursor-pointer text-base sm:text-sm transition active:scale-[0.99] ${
                  checked
                    ? 'border-slate-900 bg-slate-900/5 font-semibold text-slate-900 ring-1 ring-slate-900/15'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => {
                    const exists = arr.includes(opt);
                    onChangeVal(exists ? arr.filter((x: string) => x !== opt) : [...arr, opt]);
                  }}
                  className="accent-slate-900 w-5 h-5 rounded shrink-0"
                />
                <span className="leading-snug">
                  <span>{primary}</span>
                  {secondary && (
                    <span className="block text-[11px] font-normal text-slate-400">{secondary}</span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
      );
    }

    if (q.type === 'select' && q.options) {
      const visibleOpts = getVisibleOptionsForParty(q, activeParty);
      // Render short option lists (<= 8 options) as fast thumb-friendly Tap Pills instead of dropdowns
      if (visibleOpts.length <= 8) {
        const allShort = visibleOpts.every((o) => o.length <= 18);
        return (
          <div className={allShort ? 'flex flex-wrap gap-2' : 'grid grid-cols-1 sm:grid-cols-2 gap-2'}>
            {visibleOpts.map((opt) => {
              const selected = currentVal === opt;
              const { primary, secondary } = formatOptionLabel(opt);
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    onChangeVal(opt);
                    onSingleTapCommit?.();
                  }}
                  className={`${
                    allShort ? 'px-4 py-2.5 rounded-full' : 'px-3.5 py-2.5 rounded-xl text-left'
                  } min-h-[46px] border inline-flex items-center gap-2 cursor-pointer text-sm transition active:scale-[0.98] ${
                    selected
                      ? 'border-slate-900 bg-slate-900 text-white font-semibold shadow-xs'
                      : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-800 font-medium'
                  }`}
                >
                  {selected && <Check className="w-3.5 h-3.5 shrink-0 stroke-[2.75]" />}
                  <span className="leading-snug">
                    <span>{primary}</span>
                    {secondary && (
                      <span
                        className={`block text-[10px] font-normal ${
                          selected ? 'text-slate-200' : 'text-slate-400'
                        }`}
                      >
                        {secondary}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        );
      }

      return (
        <select
          value={currentVal || ''}
          onChange={(e) => {
            onChangeVal(e.target.value);
            if (e.target.value) onSingleTapCommit?.();
          }}
          className="w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm text-slate-900 border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
        >
          <option value="">{tUi(applicantLang, 'Select an option...')}</option>
          {visibleOpts.map((opt) => {
            const { primary, secondary } = formatOptionLabel(opt);
            return (
              <option key={opt} value={opt}>
                {secondary ? `${primary} (${secondary})` : primary}
              </option>
            );
          })}
        </select>
      );
    }

    if (q.type === 'yes_no') {
      return (
        <div className="grid grid-cols-2 gap-2.5">
          {['Yes', 'No'].map((choice) => {
            const selected = currentVal === choice;
            const { primary, secondary } = formatOptionLabel(choice);
            return (
              <button
                key={choice}
                type="button"
                onClick={() => {
                  onChangeVal(choice);
                  onSingleTapCommit?.();
                }}
                className={`min-h-[52px] py-3 px-3 text-base sm:text-sm font-bold rounded-full border transition cursor-pointer active:scale-[0.98] flex flex-col items-center justify-center leading-tight ${
                  selected
                    ? choice === 'Yes'
                      ? 'bg-emerald-700 border-emerald-700 text-white shadow-xs'
                      : 'bg-slate-900 border-slate-900 text-white shadow-xs'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{primary}</span>
                {secondary && (
                  <span className={`text-[10px] font-normal ${selected ? 'text-white/80' : 'text-slate-400'}`}>
                    {secondary}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      );
    }

    if (q.type === 'likert_matrix') {
      const mCfg = getMatrixConfig(q);
      const statements = mCfg.statements.map((s) => s.trim()).filter(Boolean);
      const scaleOptions = mCfg.scaleOptions;
      const matrixVal = parseMatrixAnswerValue(currentVal);
      const ratedCount = statements.filter((s) =>
        Boolean(lookupMatrixStatementEntry(matrixVal, s)?.rating)
      ).length;

      const getRatingActiveClass = (opt: string) => {
        const lower = opt.trim().toLowerCase();
        if (lower === 'agree' || lower === 'strongly agree') {
          return 'bg-emerald-700 border-emerald-700 text-white';
        }
        if (lower === 'disagree' || lower === 'strongly disagree') {
          return 'bg-rose-700 border-rose-700 text-white';
        }
        if (lower === 'neutral' || lower === 'undecided') {
          return 'bg-slate-800 border-slate-800 text-white';
        }
        return 'bg-slate-900 border-slate-900 text-white';
      };

      const gridColsClass =
        scaleOptions.length === 2
          ? 'grid-cols-2'
          : scaleOptions.length === 3
          ? 'grid-cols-3'
          : scaleOptions.length === 4
          ? 'grid-cols-2 sm:grid-cols-4'
          : 'grid-cols-2 sm:grid-cols-5';

      // When only 1 statement is configured under a Statement Rating Grid,
      // render it directly as 1 unified question (no matrix counter header or "1." sub-row).
      if (statements.length === 1) {
        const stmt = statements[0];
        const rowAns = lookupMatrixStatementEntry(matrixVal, stmt) || { rating: '', reason: '' };
        const showReasonBox =
          mCfg.allowReason &&
          (Boolean(rowAns.rating) ||
            Boolean(rowAns.reason && rowAns.reason.trim()) ||
            Boolean(mCfg.requireReason));

        return (
          <div className="space-y-3">
            <div className={`grid ${gridColsClass} gap-2`}>
              {scaleOptions.map((opt) => {
                const isSelected = rowAns.rating === opt;
                const { primary, secondary } = formatOptionLabel(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      onChangeVal({
                        ...matrixVal,
                        [stmt]: {
                          ...rowAns,
                          rating: opt,
                        },
                      });
                      if (!mCfg.requireReason) {
                        onSingleTapCommit?.();
                      }
                    }}
                    className={`min-h-[48px] px-3 py-2.5 text-sm font-semibold rounded-xl border transition cursor-pointer active:scale-[0.98] leading-tight flex flex-col items-center justify-center ${
                      isSelected
                        ? getRatingActiveClass(opt)
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{primary}</span>
                    {secondary && (
                      <span className={`text-[10px] font-normal mt-0.5 ${isSelected ? 'text-white/80' : 'text-slate-400'}`}>
                        {secondary}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {showReasonBox && (
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-500">
                  Reason{mCfg.requireReason ? ' (required)' : ' (optional)'}
                </label>
                <input
                  type="text"
                  value={rowAns.reason || ''}
                  onChange={(e) => {
                    onChangeVal({
                      ...matrixVal,
                      [stmt]: {
                        ...rowAns,
                        rating: rowAns.rating || '',
                        reason: e.target.value,
                      },
                    });
                  }}
                  placeholder={
                    mCfg.reasonPlaceholder ||
                    (mCfg.requireReason
                      ? 'Please state your reason...'
                      : 'State your reason (optional)...')
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            )}
          </div>
        );
      }

      // 1-Statement Focus Mode for multi-statement matrices in Part 2 (prevents long intimidating tables on phones)
      if (isPart2Field && !part2MatrixShowAll && statements.length > 1) {
        const safeStmtIdx = Math.min(part2MatrixStmtIdx, statements.length - 1);
        const activeStmt = statements[safeStmtIdx];
        const rowAns = lookupMatrixStatementEntry(matrixVal, activeStmt) || { rating: '', reason: '' };
        const hilStmt = applicantLang === 'hil' ? translateQuestionHiligaynon(activeStmt) : null;
        const showReasonBox =
          mCfg.allowReason &&
          (Boolean(rowAns.rating) ||
            Boolean(rowAns.reason && rowAns.reason.trim()) ||
            Boolean(mCfg.requireReason));

        return (
          <div className="space-y-3.5">
            {/* Compact Statement Progress Header + Show All toggle */}
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-sky-900 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-full">
                {tUi(applicantLang, 'Statement')} {safeStmtIdx + 1} / {statements.length} · {ratedCount} rated
              </span>
              <button
                type="button"
                onClick={() => setPart2MatrixShowAll(true)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold cursor-pointer"
              >
                <List className="w-3 h-3" />
                <span>{tUi(applicantLang, 'Show All')}</span>
              </button>
            </div>

            {/* Interactive Statement Dots */}
            <div className="flex items-center gap-1 flex-wrap">
              {statements.map((st, idx) => {
                const isRated = Boolean(lookupMatrixStatementEntry(matrixVal, st)?.rating);
                const isCur = idx === safeStmtIdx;
                return (
                  <button
                    key={`${idx}_${st}`}
                    type="button"
                    onClick={() => setPart2MatrixStmtIdx(idx)}
                    title={`Statement ${idx + 1}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      isCur
                        ? 'w-6 bg-slate-900'
                        : isRated
                        ? 'w-3 bg-emerald-500'
                        : 'w-2.5 bg-slate-200 hover:bg-slate-300'
                    }`}
                  />
                );
              })}
            </div>

            {/* Focused Single Statement Card */}
            <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200 space-y-3.5">
              <div className="space-y-1">
                <p className="text-base font-bold text-slate-900 leading-snug">
                  <span className="font-mono-tabular text-xs text-slate-400 mr-1.5">
                    {safeStmtIdx + 1}.
                  </span>
                  {hilStmt || activeStmt}
                </p>
                {hilStmt && (
                  <p className="text-xs text-slate-500 leading-snug">{activeStmt}</p>
                )}
              </div>

              <div className={`grid ${gridColsClass} gap-2`}>
                {scaleOptions.map((opt) => {
                  const isSelected = rowAns.rating === opt;
                  const { primary, secondary } = formatOptionLabel(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        const nextMatrixVal = {
                          ...matrixVal,
                          [activeStmt]: {
                            ...rowAns,
                            rating: opt,
                          },
                        };
                        onChangeVal(nextMatrixVal);
                        if (!mCfg.requireReason) {
                          if (safeStmtIdx < statements.length - 1) {
                            if (autoAdvancePart2) {
                              if (part2AutoAdvanceTimerRef.current !== null) {
                                window.clearTimeout(part2AutoAdvanceTimerRef.current);
                              }
                              part2AutoAdvanceTimerRef.current = window.setTimeout(() => {
                                setPart2MatrixStmtIdx((prev) =>
                                  Math.min(statements.length - 1, prev + 1)
                                );
                              }, 280);
                            }
                          } else {
                            // All statements rated? Trigger next Part 2 question automatically
                            const allRatedNow = statements.every((st) =>
                              st === activeStmt
                                ? true
                                : Boolean(lookupMatrixStatementEntry(nextMatrixVal, st)?.rating)
                            );
                            if (allRatedNow) {
                              onSingleTapCommit?.();
                            }
                          }
                        }
                      }}
                      className={`min-h-[48px] px-2.5 py-2.5 text-xs sm:text-sm font-semibold rounded-xl border transition cursor-pointer active:scale-[0.98] leading-tight flex flex-col items-center justify-center ${
                        isSelected
                          ? getRatingActiveClass(opt)
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{primary}</span>
                      {secondary && (
                        <span className={`text-[10px] font-normal mt-0.5 ${isSelected ? 'text-white/80' : 'text-slate-400'}`}>
                          {secondary}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {showReasonBox && (
                <div className="pt-0.5 space-y-1">
                  <label className="block text-[11px] font-medium text-slate-500">
                    Reason{mCfg.requireReason ? ' (required)' : ' (optional)'}
                  </label>
                  <input
                    type="text"
                    value={rowAns.reason || ''}
                    onChange={(e) => {
                      onChangeVal({
                        ...matrixVal,
                        [activeStmt]: {
                          ...rowAns,
                          rating: rowAns.rating || '',
                          reason: e.target.value,
                        },
                      });
                    }}
                    placeholder={
                      mCfg.reasonPlaceholder ||
                      (mCfg.requireReason
                        ? 'Please state your reason...'
                        : 'State your reason (optional)...')
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              )}

              {/* Prev / Next Statement Controls */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={safeStmtIdx === 0}
                  onClick={() => setPart2MatrixStmtIdx((i) => Math.max(0, i - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  ← {tUi(applicantLang, 'Prev Statement')}
                </button>
                <button
                  type="button"
                  disabled={safeStmtIdx >= statements.length - 1}
                  onClick={() => setPart2MatrixStmtIdx((i) => Math.min(statements.length - 1, i + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  {tUi(applicantLang, 'Next Statement')} →
                </button>
              </div>
            </div>
          </div>
        );
      }

      return (
        <div className="border border-slate-200 rounded-xl bg-white overflow-hidden divide-y divide-slate-200">
          <div className="px-3.5 py-2 bg-slate-50 flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500">
            <span>{tUi(applicantLang, 'Select one rating per statement')}</span>
            <div className="flex items-center gap-2">
              <span className="font-mono-tabular font-semibold text-slate-700">
                {ratedCount} / {statements.length} rated
              </span>
              {isPart2Field && statements.length > 1 && (
                <button
                  type="button"
                  onClick={() => setPart2MatrixShowAll(false)}
                  className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-semibold cursor-pointer"
                >
                  {tUi(applicantLang, 'Focus 1-by-1')}
                </button>
              )}
            </div>
          </div>

          {statements.map((stmt, sIdx) => {
            const rowAns = lookupMatrixStatementEntry(matrixVal, stmt) || { rating: '', reason: '' };
            const hilStmt = applicantLang === 'hil' ? translateQuestionHiligaynon(stmt) : null;
            const showReasonBox =
              mCfg.allowReason &&
              (Boolean(rowAns.rating) ||
                Boolean(rowAns.reason && rowAns.reason.trim()) ||
                Boolean(mCfg.requireReason));

            return (
              <div key={`${sIdx}_${stmt}`} className="p-3.5 space-y-2.5">
                <p className="text-sm font-medium text-slate-900 leading-snug">
                  <span className="font-mono-tabular text-xs text-slate-400 mr-1.5">
                    {sIdx + 1}.
                  </span>
                  {hilStmt || stmt}
                </p>
                {hilStmt && <p className="text-xs text-slate-500 -mt-1.5">{stmt}</p>}

                <div className={`grid ${gridColsClass} gap-2`}>
                  {scaleOptions.map((opt) => {
                    const isSelected = rowAns.rating === opt;
                    const { primary, secondary } = formatOptionLabel(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          onChangeVal({
                            ...matrixVal,
                            [stmt]: {
                              ...rowAns,
                              rating: opt,
                            },
                          });
                        }}
                        className={`min-h-[46px] px-2.5 py-2 text-xs sm:text-sm font-semibold rounded-xl border transition cursor-pointer active:scale-[0.99] leading-tight flex flex-col items-center justify-center ${
                          isSelected
                            ? getRatingActiveClass(opt)
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span>{primary}</span>
                        {secondary && (
                          <span className={`text-[10px] font-normal mt-0.5 ${isSelected ? 'text-white/80' : 'text-slate-400'}`}>
                            {secondary}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {showReasonBox && (
                  <div className="pt-0.5 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-500">
                      Reason{mCfg.requireReason ? ' (required)' : ' (optional)'}
                    </label>
                    <input
                      type="text"
                      value={rowAns.reason || ''}
                      onChange={(e) => {
                        onChangeVal({
                          ...matrixVal,
                          [stmt]: {
                            ...rowAns,
                            rating: rowAns.rating || '',
                            reason: e.target.value,
                          },
                        });
                      }}
                      placeholder={
                        mCfg.reasonPlaceholder ||
                        (mCfg.requireReason
                          ? 'Please state your reason...'
                          : 'State your reason (optional)...')
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-base sm:text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    if (q.type === 'address_ph_foreign') {
      const isPart2Field = getFieldStage(q) === 'part2_office_exam';
      const activeBag = isPart2Field ? part2Answers : part1Answers;
      const setActiveBag = isPart2Field ? setPart2Answers : setPart1Answers;
      const metaBag =
        activeBag.__addressMeta && typeof activeBag.__addressMeta === 'object'
          ? (activeBag.__addressMeta as Record<string, StructuredAddressMeta | null>)
          : {};

      let requireLocalOnly = false;
      let residencyNotice: AddressResidencyNotice | null = null;
      if (!isPart2Field && form && activeParty && couple && municipality && isPart1CurrentAddressField(q, form.fields)) {
        const otherSubmitted =
          activeParty === 'groom'
            ? Boolean(couple.intake.brideSubmittedAt)
            : Boolean(couple.intake.groomSubmittedAt);
        const otherAnswers =
          activeParty === 'groom' ? couple.intake.brideAnswers : couple.intake.groomAnswers;
        const residencyEval = evaluatePart1ResidencyPolicy({
          municipality,
          fields: form.fields,
          incomingAnswers: part1Answers,
          otherPartnerAnswers: otherAnswers,
          otherPartnerSubmitted: otherSubmitted,
        });
        if (residencyEval.policyEnabled) {
          if (residencyEval.mustBeLocalResident) {
            requireLocalOnly = true;
            residencyNotice = {
              tone: 'required',
              text: `Required (${municipality.name} Resident): Your partner's current address is outside ${municipality.name}. Because ${municipality.name} requires at least one resident applicant, select a barangay in ${municipality.name} below — or apply at the municipal office where either of you currently resides.`,
            };
          } else if (residencyEval.otherPartnerSubmitted && residencyEval.otherPartnerIsLocal) {
            residencyNotice = {
              tone: 'success',
              text: `Residency satisfied: Your partner is a current resident of ${municipality.name}, so you may enter any current address.`,
            };
          } else {
            residencyNotice = {
              tone: 'info',
              text: `Residency Rule (${municipality.name}): At least one partner (Groom or Bride) must be a current resident of ${municipality.name}.`,
            };
          }
        }
      }

      const currentAddrField =
        !isPart2Field && form && !isPart1CurrentAddressField(q, form.fields)
          ? form.fields.find(
              (f) =>
                f.id !== q.id &&
                f.type === 'address_ph_foreign' &&
                isPart1CurrentAddressField(f, form.fields)
            )
          : null;
      const sourceCurrentAddressValue =
        currentAddrField && typeof part1Answers[currentAddrField.id] === 'string'
          ? part1Answers[currentAddrField.id].trim()
          : '';
      const sourceCurrentAddressMeta = currentAddrField ? metaBag[currentAddrField.id] || null : null;

      return (
        <div className="space-y-2.5">
          {sourceCurrentAddressValue && (
            <button
              type="button"
              onClick={() => {
                onChangeVal(sourceCurrentAddressValue);
                setActiveBag((prev) => ({
                  ...prev,
                  __addressMeta: {
                    ...(prev.__addressMeta && typeof prev.__addressMeta === 'object'
                      ? prev.__addressMeta
                      : {}),
                    [q.id]: sourceCurrentAddressMeta
                      ? { ...sourceCurrentAddressMeta }
                      : null,
                  },
                }));
                setCopiedSameAddressFieldId(q.id);
                window.setTimeout(() => {
                  setCopiedSameAddressFieldId((cur) => (cur === q.id ? null : cur));
                }, 2200);
              }}
              className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                copiedSameAddressFieldId === q.id || currentVal === sourceCurrentAddressValue
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-900'
              }`}
            >
              <span className="inline-flex items-center gap-2 text-left min-w-0">
                {copiedSameAddressFieldId === q.id || currentVal === sourceCurrentAddressValue ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <Copy className="w-4 h-4 text-sky-700 shrink-0" />
                )}
                <span className="truncate">
                  {copiedSameAddressFieldId === q.id
                    ? tUi(applicantLang, 'Copied from current address!')
                    : tUi(applicantLang, 'Same as my Current Address')}
                </span>
              </span>
              <span className="text-[10px] font-semibold opacity-75 shrink-0">1-Tap</span>
            </button>
          )}
          <StepByStepAddressInput
            value={typeof currentVal === 'string' ? currentVal : ''}
            meta={metaBag[q.id] || null}
            applyingMunicipalityName={municipality?.name || null}
            addressConfig={q.addressConfig}
            requireLocalMunicipalityOnly={requireLocalOnly}
            residencyNotice={residencyNotice}
            onChange={(canonicalValue, nextMeta) => {
              onChangeVal(canonicalValue);
              setActiveBag((prev) => ({
                ...prev,
                __addressMeta: {
                  ...(prev.__addressMeta && typeof prev.__addressMeta === 'object'
                    ? prev.__addressMeta
                    : {}),
                  [q.id]: nextMeta,
                },
              }));
            }}
          />
        </div>
      );
    }

    if (q.type === 'occupation_sector') {
      const isPart2Field = getFieldStage(q) === 'part2_office_exam';
      const activeBag = isPart2Field ? part2Answers : part1Answers;
      const setActiveBag = isPart2Field ? setPart2Answers : setPart1Answers;
      const occMetaBag =
        activeBag.__occupationMeta && typeof activeBag.__occupationMeta === 'object'
          ? (activeBag.__occupationMeta as Record<string, StructuredOccupationMeta | null>)
          : {};
      return (
        <StepByStepOccupationInput
          value={typeof currentVal === 'string' ? currentVal : ''}
          meta={occMetaBag[q.id] || null}
          customOptions={q.guidedOptions}
          onChange={(canonicalValue, nextMeta) => {
            onChangeVal(canonicalValue);
            setActiveBag((prev) => ({
              ...prev,
              __occupationMeta: {
                ...(prev.__occupationMeta && typeof prev.__occupationMeta === 'object'
                  ? prev.__occupationMeta
                  : {}),
                [q.id]: nextMeta,
              },
            }));
          }}
        />
      );
    }

    if (q.type === 'religion_group') {
      const isPart2Field = getFieldStage(q) === 'part2_office_exam';
      const activeBag = isPart2Field ? part2Answers : part1Answers;
      const setActiveBag = isPart2Field ? setPart2Answers : setPart1Answers;
      const relMetaBag =
        activeBag.__religionMeta && typeof activeBag.__religionMeta === 'object'
          ? (activeBag.__religionMeta as Record<string, StructuredReligionMeta | null>)
          : {};
      return (
        <StepByStepReligionInput
          value={typeof currentVal === 'string' ? currentVal : ''}
          meta={relMetaBag[q.id] || null}
          customOptions={q.guidedOptions}
          onChange={(canonicalValue, nextMeta) => {
            onChangeVal(canonicalValue);
            setActiveBag((prev) => ({
              ...prev,
              __religionMeta: {
                ...(prev.__religionMeta && typeof prev.__religionMeta === 'object'
                  ? prev.__religionMeta
                  : {}),
                [q.id]: nextMeta,
              },
            }));
          }}
        />
      );
    }

    if (q.type === 'scale_1_5') {
      return (
        <div className="grid grid-cols-5 gap-2">
          {['1', '2', '3', '4', '5'].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => {
                onChangeVal(num);
                onSingleTapCommit?.();
              }}
              className={`min-h-[50px] py-3 text-base sm:text-sm font-bold font-mono-tabular rounded-full border transition cursor-pointer active:scale-[0.96] ${
                String(currentVal) === num
                  ? 'bg-slate-900 border-slate-900 text-white shadow-xs'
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
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-600 gap-4">
        <Loader2 className="w-6 h-6 animate-spin text-slate-900" />
        <span className="text-sm font-medium">Loading i-UPOD Couple Portal...</span>
        {renderExitButton('Exit to Login')}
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
            onClick={handleSafeExit}
            className="w-full min-h-[44px] py-2.5 px-4 bg-slate-900 text-white text-sm font-semibold rounded-xl cursor-pointer"
          >
            Exit to i-UPOD Login
          </button>
        </div>
      </div>
    );
  }

  // SCREEN 0A: Shared Provincial Online Application — Step 1: Pick Municipality
  if (screen === 'select_municipality') {
    const query = muniSearch.trim().toLowerCase();
    const filteredMunis = publicMunicipalities.filter((m) => {
      if (!query) return true;
      return (
        m.name.toLowerCase().includes(query) ||
        (m.district || '').toLowerCase().includes(query)
      );
    });

    return (
      <div className="min-h-screen bg-slate-50 pb-12">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleSafeExit}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 -ml-2 cursor-pointer"
            aria-label="Back to Login"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <IupodOfficialLogo variant="compact" className="h-6 w-auto shrink-0" />
            <p className="text-sm font-bold text-slate-900 truncate">
              PMOC Online Application
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline text-[11px] font-semibold text-slate-500">
              Step 1 of 2
            </span>
            {renderExitButton()}
          </div>
        </header>

        {renderSandboxBanner(Boolean(forceSandboxMode || urlSandboxFlag))}

        <div className="max-w-lg mx-auto px-4 pt-7 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-sky-800 inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                <span>Province of Iloilo · i-UPOD</span>
              </p>
              <h1 className="text-xl font-bold text-slate-900">
                Which municipality are you applying to?
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Select the municipality where you are applying for your marriage license. Your couple record will be sent exclusively to that municipality&apos;s PMOC office for scheduling.
              </p>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={muniSearch}
                onChange={(e) => setMuniSearch(e.target.value)}
                placeholder="Search municipality (e.g., Leganes, Leon, Zarraga)..."
                className="w-full min-h-[48px] pl-10 pr-3.5 py-3 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            {publicMunicipalities.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                No active municipalities are registered yet. Please contact the Provincial PMOC Office.
              </div>
            ) : filteredMunis.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                No municipality matched &ldquo;{muniSearch}&rdquo;. Try another spelling.
              </div>
            ) : (
              <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {filteredMunis.map((m) => {
                  const muniInSandbox =
                    !isPreview &&
                    (forceSandboxMode ||
                      urlSandboxFlag ||
                      isMunicipalityInSandboxConfig(sandboxConfig, m));
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setMunicipality(m);
                        setSelectedMunicipalityId(m.id);
                        setScreen('walkin_register');
                      }}
                      className="w-full px-4 py-3.5 bg-white hover:bg-slate-50 text-left flex items-center justify-between gap-3 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {m.logoUrl && isSafeImageUrl(m.logoUrl) ? (
                          <img
                            src={m.logoUrl}
                            alt={`${m.name} Seal`}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full object-contain border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                            <Building2 className="w-4 h-4 text-slate-500" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-sm font-bold text-slate-900 truncate">
                              Municipality of {m.name}
                            </p>
                            {muniInSandbox && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 text-[10px] font-bold uppercase tracking-wide shrink-0">
                                Sandbox Training
                              </span>
                            )}
                          </div>
                          {m.district && (
                            <p className="text-[11px] text-slate-500 truncate">{m.district}</p>
                          )}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // SCREEN 0B: Walk-In / Online Couple Registration (Locked to Chosen Municipality)
  if (screen === 'walkin_register' && municipality) {
    return (
      <div className="min-h-screen bg-slate-50 pb-12">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (effectiveOpenProvincialApply) {
                setScreen('select_municipality');
              } else {
                handleSafeExit();
              }
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 -ml-2 cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <p className="text-sm font-bold text-slate-900 truncate">
            {municipality.name} · Couple Registration
          </p>
          <div className="flex items-center gap-2 shrink-0">
            {effectiveOpenProvincialApply && (
              <span className="hidden sm:inline text-[11px] font-semibold text-slate-500">
                Step 2 of 2
              </span>
            )}
            {renderExitButton()}
          </div>
        </header>

        {renderSandboxBanner()}

        <form noValidate onSubmit={handleCreateWalkIn} className="max-w-lg mx-auto px-4 pt-8 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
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
                    {effectiveOpenProvincialApply ? 'Online Couple Registration' : 'Walk-In Couple Registration'}
                  </h1>
                </div>
              </div>

              {effectiveOpenProvincialApply && (
                <button
                  type="button"
                  onClick={() => setScreen('select_municipality')}
                  className="text-xs font-semibold text-sky-700 hover:text-sky-900 underline shrink-0 cursor-pointer"
                >
                  Change
                </button>
              )}
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Register your couple profile once to generate your shared Couple Code for <strong>Municipality of {municipality.name}</strong>. Both Groom and Bride will use this same code to answer Part 1 independently.
            </p>

            <div className="space-y-5 pt-1">
              {(() => {
                const walkInMaxDob = getMaxBirthDateForMarriageDate(walkInWeddingDate);
                const walkInWeddingValidation = walkInWeddingDate
                  ? validateTentativeMarriageDate(walkInWeddingDate)
                  : null;
                const groomAgeOnWedding = walkInGroomDob
                  ? calculateAgeOnDate(walkInGroomDob, walkInWeddingDate || undefined)
                  : null;
                const brideAgeOnWedding = walkInBrideDob
                  ? calculateAgeOnDate(walkInBrideDob, walkInWeddingDate || undefined)
                  : null;
                const weddingDateErr = walkInFieldError?.target === 'weddingDate';
                const groomDobErr = walkInFieldError?.target === 'groomDob';
                const brideDobErr = walkInFieldError?.target === 'brideDob';

                return (
                  <>
                    <div
                      id="walkin-wedding-date"
                      className={`scroll-mt-28 p-4 rounded-xl border space-y-2 transition-colors ${
                        weddingDateErr
                          ? 'bg-rose-50/70 border-rose-400 ring-2 ring-rose-100'
                          : 'bg-sky-50/60 border-sky-200'
                      }`}
                    >
                      <label className="block text-xs font-bold text-slate-800">
                        Tentative Marriage Date <span className="text-rose-600">*</span>
                      </label>
                      <DateInputMmDdYyyy
                        required
                        min={minTentativeMarriageDate}
                        value={walkInWeddingDate}
                        onChange={(val) => {
                          setWalkInWeddingDate(val);
                          if (walkInError) setWalkInError(null);
                          if (walkInFieldError?.target === 'weddingDate') setWalkInFieldError(null);
                        }}
                        className={`w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm font-mono-tabular border rounded-xl bg-white ${
                          weddingDateErr ? 'border-rose-500 ring-2 ring-rose-100' : 'border-slate-300'
                        }`}
                      />
                      <p className="text-xs text-slate-600">
                        Earliest allowed date:{' '}
                        <span className="font-mono-tabular font-semibold text-slate-800">
                          {formatDateMmDdYyyy(minTentativeMarriageDate)}
                        </span>
                      </p>
                      {(walkInWeddingValidation || weddingDateErr) && (
                        <p className="text-xs font-semibold text-rose-700">
                          {walkInWeddingValidation ||
                            walkInError ||
                            `Please choose a Tentative Marriage Date on or after ${formatDateMmDdYyyy(minTentativeMarriageDate)}.`}
                        </p>
                      )}
                    </div>

                    <div
                      id="walkin-groom-card"
                      className="scroll-mt-28 p-4 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3"
                    >
                      <StructuredNameFields
                        title="Groom's Legal Name"
                        value={walkInGroomParts}
                        onChange={(v) => {
                          setWalkInGroomParts(v);
                          if (walkInError) setWalkInError(null);
                          if (walkInFieldError?.target === 'groomName') setWalkInFieldError(null);
                        }}
                        includeSuffix={true}
                        fieldIdPrefix="walkin-groom"
                        highlightedField={
                          walkInFieldError?.target === 'groomName'
                            ? walkInFieldError.nameField || null
                            : null
                        }
                      />
                      <div
                        id="walkin-groom-dob"
                        className={`scroll-mt-28 pt-2 border-t space-y-1.5 rounded-xl transition-colors ${
                          groomDobErr
                            ? 'border-rose-300 bg-rose-50/80 p-3 -mx-1 ring-2 ring-rose-100'
                            : 'border-slate-200'
                        }`}
                      >
                        <label className="block text-xs font-semibold text-slate-700">
                          Groom&apos;s Date of Birth <span className="text-rose-600">*</span>
                        </label>
                        <DateInputMmDdYyyy
                          required
                          max={walkInMaxDob}
                          value={walkInGroomDob}
                          onChange={(val) => {
                            setWalkInGroomDob(val);
                            if (walkInError) setWalkInError(null);
                            if (walkInFieldError?.target === 'groomDob') setWalkInFieldError(null);
                          }}
                          className={`w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm font-mono-tabular border rounded-xl bg-white ${
                            groomDobErr ? 'border-rose-500 ring-2 ring-rose-100' : 'border-slate-300'
                          }`}
                        />
                        {groomAgeOnWedding !== null && groomAgeOnWedding < 18 ? (
                          <div className="p-2.5 rounded-lg border bg-rose-50 border-rose-200 text-xs font-semibold text-rose-800">
                            Must be at least 18 years old.
                          </div>
                        ) : groomDobErr ? (
                          <p className="text-xs font-semibold text-rose-700">
                            {walkInError || "Please enter Groom's Date of Birth."}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div
                      id="walkin-bride-card"
                      className="scroll-mt-28 p-4 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3"
                    >
                      <StructuredNameFields
                        title="Bride's Legal Name"
                        value={walkInBrideParts}
                        onChange={(v) => {
                          setWalkInBrideParts(v);
                          if (walkInError) setWalkInError(null);
                          if (walkInFieldError?.target === 'brideName') setWalkInFieldError(null);
                        }}
                        includeSuffix={false}
                        fieldIdPrefix="walkin-bride"
                        highlightedField={
                          walkInFieldError?.target === 'brideName'
                            ? walkInFieldError.nameField || null
                            : null
                        }
                      />
                      <div
                        id="walkin-bride-dob"
                        className={`scroll-mt-28 pt-2 border-t space-y-1.5 rounded-xl transition-colors ${
                          brideDobErr
                            ? 'border-rose-300 bg-rose-50/80 p-3 -mx-1 ring-2 ring-rose-100'
                            : 'border-slate-200'
                        }`}
                      >
                        <label className="block text-xs font-semibold text-slate-700">
                          Bride&apos;s Date of Birth <span className="text-rose-600">*</span>
                        </label>
                        <DateInputMmDdYyyy
                          required
                          max={walkInMaxDob}
                          value={walkInBrideDob}
                          onChange={(val) => {
                            setWalkInBrideDob(val);
                            if (walkInError) setWalkInError(null);
                            if (walkInFieldError?.target === 'brideDob') setWalkInFieldError(null);
                          }}
                          className={`w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm font-mono-tabular border rounded-xl bg-white ${
                            brideDobErr ? 'border-rose-500 ring-2 ring-rose-100' : 'border-slate-300'
                          }`}
                        />
                        {brideAgeOnWedding !== null && brideAgeOnWedding < 18 ? (
                          <div className="p-2.5 rounded-lg border bg-rose-50 border-rose-200 text-xs font-semibold text-rose-800">
                            Must be at least 18 years old.
                          </div>
                        ) : brideDobErr ? (
                          <p className="text-xs font-semibold text-rose-700">
                            {walkInError || "Please enter Bride's Date of Birth."}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>

            {duplicateMatches.length > 0 && (
              <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-300 space-y-3 text-xs text-amber-950">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold text-sm text-amber-950">
                      Possible Existing Application Found
                    </p>
                    <p className="leading-relaxed">
                      We found an existing application in <strong>{municipality.name}</strong> with
                      similar partner details. For your privacy, the full access code is masked —
                      please open your saved Couple Pass QR/code or ask the municipal encoder, or
                      continue below only if you are a different couple.
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {duplicateMatches.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-lg bg-white border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-mono-tabular font-bold text-slate-900">
                          {m.registrationNo}
                        </p>
                        <p className="text-slate-700 truncate">
                          {m.groomLabel} &amp; {m.brideLabel}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Status: {m.status}
                          {m.targetWeddingDate ? ` · Target Wedding: ${m.targetWeddingDate}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDuplicateMatches([]);
                          setActiveCode('');
                          setActiveParty(null);
                          setScreen('select_municipality');
                        }}
                        className="px-3 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Enter My Saved Code
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={creatingWalkIn}
                  onClick={() => performWalkInCreate(true)}
                  className="w-full py-2 px-3 bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  This Is a Different Couple · Create New Record Anyway
                </button>
              </div>
            )}

            {isSandboxActive && (
              <label
                id="walkin-sandbox-ack"
                className={`scroll-mt-28 p-3.5 rounded-xl border-2 flex items-start gap-3 cursor-pointer text-xs transition ${
                  walkInFieldError?.target === 'sandboxAck'
                    ? 'bg-rose-50 border-rose-500 text-rose-950 ring-2 ring-rose-200'
                    : sandboxAcknowledged
                    ? 'bg-amber-50 border-amber-500 text-amber-950'
                    : 'bg-amber-50/70 border-amber-300 text-amber-950'
                }`}
              >
                <input
                  type="checkbox"
                  checked={sandboxAcknowledged}
                  onChange={(e) => {
                    setSandboxAcknowledged(e.target.checked);
                    if (walkInError) setWalkInError(null);
                    if (walkInFieldError?.target === 'sandboxAck') setWalkInFieldError(null);
                  }}
                  className={`mt-0.5 w-4 h-4 rounded shrink-0 ${
                    walkInFieldError?.target === 'sandboxAck'
                      ? 'accent-rose-600'
                      : 'accent-amber-700'
                  }`}
                />
                <span className="leading-relaxed">
                  <strong>Sandbox / Training Mode Confirmation (Required):</strong> I understand that{' '}
                  <strong>{municipality.name}</strong> ({municipality.district}) is currently in{' '}
                  <strong>SANDBOX / TRAINING MODE</strong>. This test application will{' '}
                  <strong>NOT</strong> be carried over to Live, will be permanently deleted when
                  Sandbox ends, and is <strong>NOT valid for an official Marriage License</strong>.
                  {walkInFieldError?.target === 'sandboxAck' && (
                    <span className="block mt-1.5 font-bold text-rose-700">
                      Please check this box to continue.
                    </span>
                  )}
                </span>
              </label>
            )}

            {walkInError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{walkInError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={creatingWalkIn}
              className={`w-full h-12 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                isSandboxActive
                  ? 'bg-amber-700 hover:bg-amber-800'
                  : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              {creatingWalkIn ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>
                {creatingWalkIn
                  ? 'Checking & Creating Code...'
                  : isSandboxActive
                  ? 'Create Sandbox Test Code & Begin'
                  : 'Create Couple Code & Begin'}
              </span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (!couple) return null;

  // DIRECT LIVE SCHEDULE & STATUS HUB (1-Tap Destination after Part 2 — Always Connected & Auto-Updating)
  if (screen === 'live_schedule') {
    const groomP1Done = Boolean(couple.intake.groomSubmittedAt);
    const brideP1Done = Boolean(couple.intake.brideSubmittedAt);
    const groomP2Done = Boolean(couple.intake.part2GroomSubmittedAt);
    const brideP2Done = Boolean(couple.intake.part2BrideSubmittedAt);
    const bothP2Done = groomP2Done && brideP2Done;
    const attendance = couple.intake.sessionAttendance;
    const orientCert =
      couple.orientationCertificate && !couple.orientationCertificate.revokedAt
        ? couple.orientationCertificate
        : null;
    const counselCert =
      couple.counselingCertificate && !couple.counselingCertificate.revokedAt
        ? couple.counselingCertificate
        : null;
    const effectiveGuideLive =
      municipality?.applicantGuide ||
      getDefaultApplicantGuide(municipality?.name || 'your Municipality', municipality?.hallAddress);
    const formattedSessionDate = scheduledSession?.date
      ? new Date(`${scheduledSession.date}T00:00:00`).toLocaleDateString('en-PH', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })
      : '';
    const countdown = buildSessionCountdownBadge(scheduledSession?.date);
    const pendingPartnerSide: 'groom' | 'bride' | null =
      groomP2Done && !brideP2Done ? 'bride' : !groomP2Done && brideP2Done ? 'groom' : null;
    const pendingPartnerLabel = pendingPartnerSide === 'bride' ? 'Bride' : 'Groom';
    const liveAgeNotes = (() => {
      const notes: string[] = [];
      const ages = [
        { label: 'Groom', age: couple.groomAge },
        { label: 'Bride', age: couple.brideAge },
      ];
      const consentParties = ages.filter((a) => typeof a.age === 'number' && a.age >= 18 && a.age <= 20);
      const adviceParties = ages.filter((a) => typeof a.age === 'number' && a.age >= 21 && a.age <= 24);
      if (consentParties.length > 0) {
        notes.push(
          `Parental Consent required (Family Code Art. 14) for ${consentParties
            .map((p) => `${p.label}, age ${p.age}`)
            .join(' & ')} — plus mandatory Pre-Marriage Counseling (PMC).`
        );
      }
      if (adviceParties.length > 0) {
        notes.push(
          `Parental Advice required (Family Code Art. 15) for ${adviceParties
            .map((p) => `${p.label}, age ${p.age}`)
            .join(' & ')} — plus mandatory Pre-Marriage Counseling (PMC).`
        );
      }
      return notes;
    })();
    const partnerShareUrlLive = `${window.location.origin}${window.location.pathname}?intake=${encodeURIComponent(
      couple.registrationNo
    )}`;

    return (
      <div className="min-h-screen bg-slate-50 pb-14">
        {/* Sticky Live Schedule Header */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {municipality?.logoUrl && isSafeImageUrl(municipality.logoUrl) ? (
              <img
                src={municipality.logoUrl}
                alt={`${municipality.name} Seal`}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-contain border border-slate-200 shrink-0"
              />
            ) : (
              <IupodOfficialLogo variant="compact" className="h-6 w-auto shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate leading-tight">
                My Live PMOC Schedule
              </p>
              <p className="text-[10px] font-mono-tabular font-semibold text-slate-500 truncate">
                {couple.registrationNo}
                {municipality ? ` · ${municipality.name}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Live</span>
            </span>
            {renderExitButton()}
          </div>
        </header>

        {renderSandboxBanner()}

        <div className="max-w-lg mx-auto px-4 pt-4 space-y-4">
          {/* Always-Connected Live Sync Status Strip */}
          <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-2xs">
            <div className="flex items-center gap-2 min-w-0 text-xs text-slate-700">
              <Radio className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 truncate">
                  Connected to {municipality ? `${municipality.name} PMOC Office` : 'Municipal PMOC Office'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  Auto-updates live · {lastSyncedAt ? `Checked ${lastSyncedAt}` : 'Syncing...'}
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
              title="Check for latest office updates right now"
              className="min-h-[36px] px-2.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingPartner ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          </div>

          {/* Live Office Update Toast */}
          {liveUpdateBanner && (
            <div className="p-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-start justify-between gap-2 shadow-md">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">{liveUpdateBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setLiveUpdateBanner(null)}
                aria-label="Dismiss update"
                className="p-0.5 hover:bg-emerald-700 rounded cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Just-Sealed Part 2 Confirmation Strip (only right after submitting Part 2) */}
          {justSealedPart2 && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-sm text-emerald-950">
                    Part 2 Answers Sealed &amp; Connected Live
                  </p>
                  <p className="leading-relaxed text-emerald-900/90">
                    Your in-office responses are locked confidentially for your counselor. Next time you open i-UPOD on this phone, tapping your saved code brings you straight to this live schedule screen.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setJustSealedPart2(false)}
                aria-label="Dismiss confirmation"
                className="p-1 text-emerald-700 hover:bg-emerald-100 rounded-md cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Live Rescheduled Session Notice (automatically shown if office moved or queued couple for rescheduling) */}
          {(couple.intake.rescheduleHistory?.length || 0) > 0 && (() => {
            const hist = couple.intake.rescheduleHistory!;
            const latest = hist[hist.length - 1];
            const movedToCurrent = Boolean(
              scheduledSession && latest.toSessionId && scheduledSession.id === latest.toSessionId
            );
            const waitingNewDate = !scheduledSession;
            if (!movedToCurrent && !waitingNewDate) return null;
            return (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-amber-950">
                    {movedToCurrent
                      ? 'Your PMOC Session Was Rescheduled'
                      : 'Rescheduling in Progress'}
                  </p>
                  <p className="leading-relaxed text-amber-900/90">
                    {movedToCurrent ? (
                      <>
                        Your previous schedule ({formatDateMmDdYyyy(latest.fromDate)}) was moved to{' '}
                        <strong>{formatDateMmDdYyyy(scheduledSession!.date)}</strong>.
                      </>
                    ) : (
                      <>
                        Your previous schedule ({formatDateMmDdYyyy(latest.fromDate)}) was cleared for rescheduling. Your new date and time will appear here automatically once assigned by the office.
                      </>
                    )}
                    {latest.reason ? ` (${latest.reason})` : ''}
                  </p>
                </div>
              </div>
            );
          })()}

          {/* HERO SECTION: CONFIRMED LIVE PMOC SCHEDULE OR QUEUED LIVE WAITING CARD */}
          {scheduledSession ? (
            <div className="bg-white border-2 border-emerald-400 rounded-2xl p-5 space-y-4 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                        Confirmed PMOC Schedule
                      </span>
                      {countdown && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            countdown.tone === 'today'
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : countdown.tone === 'upcoming'
                              ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {countdown.label}
                        </span>
                      )}
                    </div>
                    <h1 className="text-lg font-extrabold text-slate-900 leading-snug mt-0.5">
                      {formattedSessionDate || formatDateMmDdYyyy(scheduledSession.date)}
                    </h1>
                    <p className="text-[11px] font-mono-tabular font-semibold text-slate-500">
                      Date: {formatDateMmDdYyyy(scheduledSession.date)} · Code: {scheduledSession.sessionCode}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                  <p className="text-[11px] font-semibold text-emerald-900/75">Session Time</p>
                  <p className="font-bold text-slate-900 font-mono-tabular text-sm mt-0.5">
                    {scheduledSession.startTime} – {scheduledSession.endTime}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold text-slate-500">Program Track</p>
                  <p className="font-bold text-slate-900 text-sm mt-0.5">{scheduledSession.track}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2">
                  <p className="text-[11px] font-semibold text-slate-500">Venue / Location</p>
                  <p className="font-bold text-slate-900 text-sm mt-0.5">{scheduledSession.venue}</p>
                </div>
                {(leadCounselorName || coCounselorNames.length > 0) && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2 space-y-1">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Assigned PMOC Counselor / Facilitators
                    </p>
                    {leadCounselorName && (
                      <p className="font-semibold text-slate-900">{leadCounselorName}</p>
                    )}
                    {coCounselorNames.length > 0 && (
                      <p className="text-[11px] text-slate-600">
                        Co-Facilitators: {coCounselorNames.join(', ')}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 1-Tap Add to Phone Calendar (.ics) */}
              <button
                type="button"
                onClick={() =>
                  downloadSessionCalendarIcs({
                    session: scheduledSession,
                    couple,
                    municipalityName: municipality?.name,
                    leadCounselorName,
                    whatToBring: effectiveGuideLive.sessionWhatToBring,
                  })
                }
                className="w-full min-h-[46px] px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition shadow-2xs"
              >
                <CalendarPlus className="w-4 h-4 shrink-0" />
                <span>Add to Phone Calendar (.ics)</span>
              </button>

              {effectiveGuideLive.sessionWhatToBring && (
                <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-950 space-y-1.5">
                  <p className="font-bold flex items-center gap-1.5 text-amber-950">
                    <ClipboardList className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>What to Bring to Your Session</span>
                  </p>
                  <p className="leading-relaxed whitespace-pre-line">
                    {effectiveGuideLive.sessionWhatToBring}
                  </p>
                </div>
              )}

              {liveAgeNotes.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
                  <p className="font-bold">Age-Based Legal Requirement Reminder</p>
                  {liveAgeNotes.map((n, i) => (
                    <p key={i} className="leading-relaxed">
                      • {n}
                    </p>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border-2 border-sky-200 rounded-2xl p-5 space-y-4 shadow-xs">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-sky-800">
                    {bothP2Done ? 'Queued for PMOC Schedule' : 'Waiting for Partner Part 2'}
                  </p>
                  <h1 className="text-base font-extrabold text-slate-900 leading-snug">
                    {bothP2Done
                      ? 'Your Schedule Will Appear Here Automatically'
                      : `Waiting for ${pendingPartnerLabel} to Finish Part 2`}
                  </h1>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {bothP2Done
                      ? 'Both Groom and Bride have completed Part 1 and Part 2. No need to text or chat the office — as soon as the municipal encoder assigns your PMOC date, time, and venue, this screen updates live automatically.'
                      : `Your Part 2 assessment is already sealed. Once the ${pendingPartnerLabel} finishes Part 2 with their 4-digit office PIN, your couple record enters the PMOC scheduling queue automatically.`}
                  </p>
                </div>
              </div>

              {pendingPartnerSide && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5 text-xs">
                  <p className="font-semibold text-amber-950">
                    Need to finish {pendingPartnerLabel}&apos;s Part 2 right now?
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectPartyFromGate(pendingPartnerSide)}
                      className="min-h-[40px] px-3 py-2 bg-sky-700 hover:bg-sky-800 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Switch to {pendingPartnerLabel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(partnerShareUrlLive);
                        setCopiedGateShare(true);
                        setTimeout(() => setCopiedGateShare(false), 2200);
                      }}
                      className="min-h-[40px] px-3 py-2 bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {copiedGateShare ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedGateShare ? 'Link Copied' : `Copy Link for ${pendingPartnerLabel}`}</span>
                    </button>
                  </div>
                </div>
              )}

              {effectiveGuideLive.officeAddress && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-slate-800">
                      {municipality ? `Municipality of ${municipality.name}` : 'Municipal'} PMOC Office
                    </p>
                    <p className="text-slate-600 mt-0.5">{effectiveGuideLive.officeAddress}</p>
                    {municipality?.contactNumber && (
                      <p className="text-slate-500 mt-0.5">
                        Office Contact: {municipality.contactNumber}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* LIVE 5-STEP APPLICATION TRACKER */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Live Application Progress</h2>
                <p className="text-[11px] text-slate-500">
                  {couple.groomLabel} &amp; {couple.brideLabel}
                </p>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-1 rounded-md bg-slate-100 text-slate-700">
                {orientCert || counselCert
                  ? 'Certificate Issued'
                  : attendance?.orientationAttended || attendance?.counselingAttended
                  ? 'Attended'
                  : scheduledSession
                  ? 'Scheduled'
                  : bothP2Done
                  ? 'Awaiting Schedule'
                  : 'In Progress'}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              {/* Step 1: Part 1 */}
              <div className="flex items-start gap-3 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    groomP1Done && brideP1Done ? 'text-emerald-600' : 'text-amber-500'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900">1. Part 1 Online Questionnaire</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Groom: <strong>{groomP1Done ? 'Submitted' : 'Pending'}</strong> · Bride:{' '}
                    <strong>{brideP1Done ? 'Submitted' : 'Pending'}</strong>
                  </p>
                </div>
              </div>

              {/* Step 2: Part 2 */}
              <div className="flex items-start gap-3 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
                <ShieldCheck
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    bothP2Done ? 'text-emerald-600' : 'text-amber-500'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900">2. Part 2 In-Office Assessment</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Groom: <strong>{groomP2Done ? 'Sealed' : 'Pending'}</strong> · Bride:{' '}
                    <strong>{brideP2Done ? 'Sealed' : 'Pending'}</strong>
                  </p>
                </div>
              </div>

              {/* Step 3: Schedule */}
              <div
                className={`flex items-start gap-3 p-2.5 rounded-xl border ${
                  scheduledSession
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-sky-50/60 border-sky-200'
                }`}
              >
                <Calendar
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    scheduledSession ? 'text-emerald-700' : 'text-sky-600'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900">3. PMOC Session Schedule</p>
                  <p className="text-[11px] text-slate-700 mt-0.5">
                    {scheduledSession
                      ? `${formatDateMmDdYyyy(scheduledSession.date)} · ${scheduledSession.startTime} – ${scheduledSession.endTime}`
                      : bothP2Done
                      ? 'Queued at Municipal PMOC Office — waiting for date assignment'
                      : 'Will be queued once both partners seal Part 2'}
                  </p>
                </div>
              </div>

              {/* Step 4: Attendance */}
              <div
                className={`flex items-start gap-3 p-2.5 rounded-xl border ${
                  attendance?.orientationAttended || attendance?.counselingAttended
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-slate-50/80 border-slate-200/80'
                }`}
              >
                <Users
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    attendance?.orientationAttended || attendance?.counselingAttended
                      ? 'text-emerald-700'
                      : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900">4. PMOC Session Attendance</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Orientation (PMO):{' '}
                    <strong>{attendance?.orientationAttended ? 'Verified Present' : 'Pending'}</strong>
                    {' · '}Counseling (PMC):{' '}
                    <strong>
                      {attendance?.counselingAttended ? 'Verified Present' : 'Pending / If Required'}
                    </strong>
                  </p>
                </div>
              </div>

              {/* Step 5: Certificates */}
              <div
                className={`flex items-start gap-3 p-2.5 rounded-xl border ${
                  orientCert || counselCert
                    ? 'bg-teal-50/80 border-teal-200'
                    : 'bg-slate-50/80 border-slate-200/80'
                }`}
              >
                <Award
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    orientCert || counselCert ? 'text-teal-700' : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="font-bold text-slate-900">5. Official PMOC Certificates</p>
                  {orientCert || counselCert ? (
                    <div className="space-y-1.5">
                      {orientCert && (
                        <div className="flex items-center justify-between gap-2 bg-white border border-teal-200 rounded-lg px-2.5 py-1.5">
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold text-teal-900">
                              PMO Certificate Issued
                            </p>
                            <p className="font-mono-tabular text-[11px] text-slate-700 truncate">
                              {orientCert.controlNumber}
                            </p>
                          </div>
                          <a
                            href={`${window.location.pathname}?verify=${encodeURIComponent(
                              orientCert.controlNumber
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-[10px] font-bold shrink-0"
                          >
                            <span>Verify</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                      {counselCert && (
                        <div className="flex items-center justify-between gap-2 bg-white border border-teal-200 rounded-lg px-2.5 py-1.5">
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold text-teal-900">
                              PMC Certificate Issued
                            </p>
                            <p className="font-mono-tabular text-[11px] text-slate-700 truncate">
                              {counselCert.controlNumber}
                            </p>
                          </div>
                          <a
                            href={`${window.location.pathname}?verify=${encodeURIComponent(
                              counselCert.controlNumber
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-[10px] font-bold shrink-0"
                          >
                            <span>Verify</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-600">
                      Your official certificate control number(s) will appear here once released by the Municipal PMOC Office.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Quick Pass Card & Secondary Actions */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 shadow-2xs">
            <button
              type="button"
              onClick={handleDownloadPassCard}
              disabled={downloadingPassCard}
              className="w-full min-h-[44px] px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition"
            >
              {downloadingPassCard ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : passCardSaved ? (
                <Check className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>
                {downloadingPassCard
                  ? 'Generating Couple Pass...'
                  : passCardSaved
                  ? 'Couple Pass Card Saved!'
                  : 'Save Couple Pass Card (PNG with QR + Code)'}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveParty(null);
                  setScreen('partner_gate');
                }}
                className="min-h-[40px] px-3 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Switch Partner
              </button>
              <button
                type="button"
                onClick={handleSafeExit}
                className="min-h-[40px] px-3 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Back to Home
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // SCREEN 1: 1-QR Partner Gate (shared by Groom & Bride)
  if (screen === 'partner_gate' || !activeParty) {
    const groomP1Done = Boolean(couple.intake.groomSubmittedAt);
    const brideP1Done = Boolean(couple.intake.brideSubmittedAt);
    const groomP2Done = Boolean(couple.intake.part2GroomSubmittedAt);
    const brideP2Done = Boolean(couple.intake.part2BrideSubmittedAt);
    const partnerShareUrl = `${window.location.origin}${window.location.pathname}?intake=${encodeURIComponent(
      couple.registrationNo
    )}`;

    return (
      <div className="min-h-screen bg-slate-50 pb-12">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleSafeExit}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 -ml-2 cursor-pointer"
            aria-label="Exit to Login"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <IupodOfficialLogo variant="compact" className="h-6 w-auto shrink-0" />
            <p className="text-sm font-bold text-slate-900 truncate">
              {kioskMode ? 'Office Kiosk Mode' : 'Couple Portal'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {renderLanguageToggle()}
            {renderExitButton()}
          </div>
        </header>

        {renderSandboxBanner()}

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
                  {tUi(applicantLang, 'Select Who Is Answering')}
                </h1>
              </div>
            </div>

            {!effectiveKioskMode && (
              <div className="p-4 rounded-xl bg-sky-50 border-2 border-sky-200 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wide text-sky-900">
                      Save / Screenshot &amp; Share Your Couple Code
                    </p>
                    <p className="font-mono-tabular text-xl font-extrabold text-slate-900 tracking-wider mt-0.5">
                      {couple.registrationNo}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-md shrink-0">
                    <BookmarkCheck className="w-3 h-3" />
                    Auto-saved
                  </span>
                </div>

                <p className="text-xs text-sky-950/85 leading-relaxed">
                  Take a screenshot or send this code to your partner so both of you answer under the same application. You will also present this code at the Municipal PMOC Office.
                </p>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const shareText = `Our i-UPOD PMOC Couple Code is ${couple.registrationNo}${
                        municipality ? ` (Municipality of ${municipality.name})` : ''
                      }. Open this link to answer your Part 1 questionnaire: ${partnerShareUrl}`;
                      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                        try {
                          await navigator.share({
                            title: `PMOC Couple Code: ${couple.registrationNo}`,
                            text: shareText,
                            url: partnerShareUrl,
                          });
                          setSharedGateNative(true);
                          setTimeout(() => setSharedGateNative(false), 2200);
                          return;
                        } catch {
                          // Fall back to clipboard if user cancels or share fails
                        }
                      }
                      navigator.clipboard.writeText(shareText);
                      setSharedGateNative(true);
                      setTimeout(() => setSharedGateNative(false), 2200);
                    }}
                    className="py-2 px-3 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {sharedGateNative ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Share2 className="w-3.5 h-3.5" />
                    )}
                    <span>{sharedGateNative ? 'Shared!' : 'Share Code'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(partnerShareUrl);
                      setCopiedGateShare(true);
                      setTimeout(() => setCopiedGateShare(false), 2200);
                    }}
                    className="py-2 px-3 bg-white hover:bg-sky-100 border border-sky-300 text-sky-900 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedGateShare ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedGateShare ? 'Link Copied' : 'Copy Link'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadPassCard}
                    disabled={downloadingPassCard}
                    className="col-span-2 py-2.5 px-3 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
                  >
                    {downloadingPassCard ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : passCardSaved ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {downloadingPassCard
                        ? 'Generating Pass Card...'
                        : passCardSaved
                        ? 'Pass Card Saved to Device!'
                        : 'Save Pass Card (PNG with QR + Code)'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            <p className="text-xs text-slate-600 leading-relaxed">
              Both Groom and Bride use this same portal. Choose your side below to answer Part 1 or enter your personal Part 2 office PIN.
            </p>

            {!effectiveKioskMode && (groomP2Done || brideP2Done || Boolean(scheduledSession)) && (
              <button
                type="button"
                onClick={() => setScreen('live_schedule')}
                className="w-full min-h-[52px] px-4 py-3 bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold rounded-xl flex items-center justify-between gap-3 cursor-pointer shadow-xs transition"
              >
                <span className="inline-flex items-center gap-2 text-left">
                  <Calendar className="w-4 h-4 shrink-0" />
                  <span>
                    {scheduledSession
                      ? `Go Directly to Live Schedule (${formatDateMmDdYyyy(scheduledSession.date)})`
                      : 'Go Directly to Live Schedule & Status'}
                  </span>
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            )}

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => handleSelectPartyFromGate('groom')}
                className="w-full min-h-[72px] p-4 border border-slate-300 hover:border-slate-900 bg-white hover:bg-slate-50 rounded-xl text-left flex items-center justify-between gap-3 transition cursor-pointer"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-base font-bold text-slate-900">I am the Groom</p>
                  <p className="text-sm font-semibold text-slate-800 leading-snug break-words">
                    {couple.groomLabel}
                  </p>
                  <p className="text-xs text-slate-500">
                    Part 1: {groomP1Done ? 'Submitted' : 'Pending'}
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
                className="w-full min-h-[72px] p-4 border border-slate-300 hover:border-slate-900 bg-white hover:bg-slate-50 rounded-xl text-left flex items-center justify-between gap-3 transition cursor-pointer"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-base font-bold text-slate-900">I am the Bride</p>
                  <p className="text-sm font-semibold text-slate-800 leading-snug break-words">
                    {couple.brideLabel}
                  </p>
                  <p className="text-xs text-slate-500">
                    Part 1: {brideP1Done ? 'Submitted' : 'Pending'}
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
  const otherPart2Submitted =
    activeParty === 'groom'
      ? Boolean(couple.intake.part2BrideSubmittedAt)
      : Boolean(couple.intake.part2GroomSubmittedAt);

  // Per-municipality editable applicant instructions + Live PMOC Schedule + Attendance/Certificates
  const effectiveApplicantGuide =
    municipality?.applicantGuide ||
    getDefaultApplicantGuide(municipality?.name || 'your Municipality', municipality?.hallAddress);

  const ageRequirementNotes = (() => {
    const notes: string[] = [];
    const ages = [
      { label: 'Groom', age: couple.groomAge },
      { label: 'Bride', age: couple.brideAge },
    ];
    const consentParties = ages.filter((a) => typeof a.age === 'number' && a.age >= 18 && a.age <= 20);
    const adviceParties = ages.filter((a) => typeof a.age === 'number' && a.age >= 21 && a.age <= 24);
    if (consentParties.length > 0) {
      notes.push(
        `Parental Consent required (Family Code Art. 14) for ${consentParties
          .map((p) => `${p.label}, age ${p.age}`)
          .join(' & ')} — plus mandatory Pre-Marriage Counseling (PMC).`
      );
    }
    if (adviceParties.length > 0) {
      notes.push(
        `Parental Advice required (Family Code Art. 15) for ${adviceParties
          .map((p) => `${p.label}, age ${p.age}`)
          .join(' & ')} — plus mandatory Pre-Marriage Counseling (PMC).`
      );
    }
    return notes;
  })();

  const renderApplicantScheduleAndGuide = () => {
    const attendance = couple.intake.sessionAttendance;
    const orientCert = couple.orientationCertificate;
    const counselCert = couple.counselingCertificate;
    const formattedSessionDate = scheduledSession?.date
      ? new Date(`${scheduledSession.date}T00:00:00`).toLocaleDateString('en-PH', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })
      : '';

    return (
      <div className="space-y-4">
        {/* Live Scheduled PMOC Session Card (shown once Encoder schedules the couple after Part 2) */}
        {scheduledSession ? (
          <div className="bg-white border-2 border-emerald-300 rounded-2xl p-5 space-y-4 text-left">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                  <Calendar className="w-5 h-5 text-emerald-700" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                    Your Assigned PMOC Schedule
                  </p>
                  <h2 className="text-base font-bold text-slate-900">
                    {formattedSessionDate || scheduledSession.date}
                  </h2>
                </div>
              </div>
              <span className="text-[11px] font-mono-tabular font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-md shrink-0">
                {scheduledSession.sessionCode}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Time</p>
                <p className="font-bold text-slate-900 font-mono-tabular mt-0.5">
                  {scheduledSession.startTime} – {scheduledSession.endTime}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Program Track</p>
                <p className="font-bold text-slate-900 mt-0.5">{scheduledSession.track}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2">
                <p className="text-[11px] text-slate-500">Venue</p>
                <p className="font-bold text-slate-900 mt-0.5">{scheduledSession.venue}</p>
              </div>
              {leadCounselorName && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2">
                  <p className="text-[11px] text-slate-500">Facilitator / Lead Counselor</p>
                  <p className="font-semibold text-slate-900 mt-0.5">{leadCounselorName}</p>
                </div>
              )}
            </div>

            {scheduledSession.notes && (
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950">
                <p className="font-bold text-[11px] uppercase tracking-wide text-sky-800 mb-0.5">
                  Session Reminder from Office
                </p>
                <p className="leading-relaxed whitespace-pre-line">{scheduledSession.notes}</p>
              </div>
            )}

            {effectiveApplicantGuide.sessionWhatToBring && (
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-950 space-y-1.5">
                <p className="font-bold flex items-center gap-1.5 text-amber-950">
                  <ClipboardList className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>What to Bring to Your PMOC Session</span>
                </p>
                <p className="leading-relaxed whitespace-pre-line">
                  {effectiveApplicantGuide.sessionWhatToBring}
                </p>
              </div>
            )}

            {ageRequirementNotes.length > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
                <p className="font-bold">Age-Based Legal Requirement Reminder</p>
                {ageRequirementNotes.map((n, i) => (
                  <p key={i} className="leading-relaxed">
                    • {n}
                  </p>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Editable Per-Municipality Post-Part-1 Office Instructions Card */
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-left">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
              <MapPin className="w-4 h-4 text-sky-700 shrink-0" />
              <span>
                Next Steps · {municipality ? `Municipality of ${municipality.name}` : 'Municipal'} PMOC Office
              </span>
            </div>

            {effectiveApplicantGuide.officeAddress && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <p className="text-[11px] font-semibold text-slate-500">Office Location</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {effectiveApplicantGuide.officeAddress}
                </p>
                {municipality?.contactNumber && (
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Contact: {municipality.contactNumber}
                  </p>
                )}
              </div>
            )}

            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
              {effectiveApplicantGuide.postPart1Instructions}
            </p>

            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-start gap-2">
              <Calendar className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
              <span>
                Your PMOC session <strong>date, time, venue, and what to bring</strong> will appear here automatically once Part 2 is finished and the municipal encoder assigns your schedule.
              </span>
            </div>

            {ageRequirementNotes.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                <p className="font-bold">Age-Based Legal Requirement Reminder</p>
                {ageRequirementNotes.map((n, i) => (
                  <p key={i} className="leading-relaxed">
                    • {n}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Attendance & Issued Separate Certificates Status Card */}
        {(attendance?.orientationAttended ||
          attendance?.counselingAttended ||
          orientCert ||
          counselCert) && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-left">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
              <Award className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Attendance &amp; Certificate Progress</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div
                className={`p-3 rounded-xl border ${
                  attendance?.orientationAttended
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <p className="font-bold">1. Pre-Marriage Orientation (PMO)</p>
                <p className="mt-0.5">
                  Attendance:{' '}
                  <strong>{attendance?.orientationAttended ? 'Verified Present' : 'Pending'}</strong>
                </p>
                {orientCert && !orientCert.revokedAt && (
                  <p className="mt-1 font-mono-tabular text-[11px] font-bold text-emerald-800">
                    Cert: {orientCert.controlNumber}
                  </p>
                )}
              </div>

              <div
                className={`p-3 rounded-xl border ${
                  attendance?.counselingAttended
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <p className="font-bold">2. Pre-Marriage Counseling (PMC)</p>
                <p className="mt-0.5">
                  Attendance:{' '}
                  <strong>{attendance?.counselingAttended ? 'Verified Present' : 'Pending / If Required'}</strong>
                </p>
                {counselCert && !counselCert.revokedAt && (
                  <p className="mt-1 font-mono-tabular text-[11px] font-bold text-emerald-800">
                    Cert: {counselCert.controlNumber}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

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
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline font-mono-tabular text-[11px] font-semibold text-slate-500">
              {couple.registrationNo}
            </span>
            {renderExitButton()}
          </div>
        </header>

        {renderSandboxBanner()}

        <div className="max-w-lg mx-auto px-4 pt-8 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 text-center space-y-4">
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

            <div className="flex justify-center">
              <button
                type="button"
                onClick={async () => {
                  setCheckingPartner(true);
                  await loadBundle(false);
                  setCheckingPartner(false);
                }}
                className="min-h-[40px] px-3.5 border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingPartner ? 'animate-spin' : ''}`} />
                <span>Refresh Schedule &amp; Attendance Status</span>
              </button>
            </div>

            {effectiveKioskMode ? (
              <button
                type="button"
                onClick={handleKioskWipeAndSwitch}
                className="w-full h-12 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Wipe Screen &amp; Hand Tablet to Partner</span>
              </button>
            ) : (
              <div className="space-y-2.5 pt-1">
                {!otherPart2Submitted && (
                  <button
                    type="button"
                    onClick={() =>
                      handleSelectPartyFromGate(activeParty === 'groom' ? 'bride' : 'groom')
                    }
                    className="w-full min-h-[44px] bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Users className="w-4 h-4" />
                    <span>Partner Using This Same Phone? Switch to {otherPartyLabel}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveParty(null);
                    setScreen('partner_gate');
                  }}
                  className="w-full min-h-[44px] border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Back to Partner Gate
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

          {renderApplicantScheduleAndGuide()}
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
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline font-mono-tabular text-[11px] font-semibold text-slate-500">
              {couple.registrationNo}
            </span>
            {renderExitButton()}
          </div>
        </header>

        {renderSandboxBanner()}

        <form onSubmit={handleVerifyPart2Pin} className="max-w-md mx-auto px-4 pt-10 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-slate-900">
              <KeyRound className="w-5 h-5 text-sky-700" />
              <h1 className="text-lg font-bold">Enter Your {partyLabel} Office PIN</h1>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Ask the municipal PMOC staff at the desk for your personal 4-digit PIN. Do not share your screen or discuss answers with your partner during Part 2.
            </p>

            {isPreview && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2.5">
                <p className="font-medium">
                  Preview mode — no office code needed. Test PIN:{' '}
                  <strong className="font-mono-tabular">
                    {activeParty === 'groom' ? '1111' : '2222'}
                  </strong>
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPinError(null);
                    setVerifiedPin(activeParty === 'groom' ? '1111' : '2222');
                    setPart2StepIdx(0);
                    setScreen('part2_exam');
                  }}
                  className="w-full h-10 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Open Part 2 Immediately (No Code Needed)</span>
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                4-Digit Personal PIN ({partyLabel} Only)
              </label>
              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="w-full h-14 px-11 text-center text-2xl tracking-[0.5em] font-mono-tabular font-bold border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                  title={showPin ? 'Hide PIN' : 'Show PIN'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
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
    const remainingPart2 = Math.max(0, total - safeIdx);
    const part2TimeLeft = formatMinutesLeftLabel(remainingPart2, 16, applicantLang);

    // Mini-Milestones to keep momentum positive during Part 2
    const milestoneInfo = (() => {
      if (total < 4 || safeIdx === 0) return null;
      if (remainingPart2 <= 3 && safeIdx > 0) {
        return {
          tone: 'emerald' as const,
          text: tUi(applicantLang, 'Last 3 questions — almost done!'),
        };
      }
      const q25 = Math.floor(total * 0.25);
      const q50 = Math.floor(total * 0.5);
      const q75 = Math.floor(total * 0.75);
      if (safeIdx === q75 && q75 > q50) {
        return {
          tone: 'teal' as const,
          text: tUi(applicantLang, 'Almost finished! Final stretch ahead.'),
        };
      }
      if (safeIdx === q50 && q50 > q25) {
        return {
          tone: 'sky' as const,
          text: tUi(applicantLang, 'Halfway there! You are making great progress.'),
        };
      }
      if (safeIdx === q25 && q25 >= 2) {
        return {
          tone: 'amber' as const,
          text: tUi(
            applicantLang,
            'Great start! Keep going — every honest answer helps your counselor.'
          ),
        };
      }
      return null;
    })();

    const schedulePart2AutoAdvance = () => {
      if (!autoAdvancePart2 || safeIdx >= total - 1) return;
      if (part2AutoAdvanceTimerRef.current !== null) {
        window.clearTimeout(part2AutoAdvanceTimerRef.current);
      }
      part2AutoAdvanceTimerRef.current = window.setTimeout(() => {
        setPart2Error(null);
        setPart2StepIdx((i) => Math.min(total - 1, i + 1));
      }, 320);
    };

    const currentQCombinedLabel = currentQ
      ? getSingleMatrixQuestionInfo(currentQ, getCleanApplicantLabel(currentQ.label)).combinedLabel
      : '';
    const currentQHilLabel =
      applicantLang === 'hil' && currentQCombinedLabel
        ? translateQuestionHiligaynon(currentQCombinedLabel)
        : null;

    return (
      <div className="min-h-screen bg-slate-50 pb-40">
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-sky-800 whitespace-nowrap">
            {partyLabel} · Blind
          </span>
          <p className="text-sm font-bold text-slate-900 truncate">
            {tUi(applicantLang, 'Part 2 Supervised Assessment')}
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            {renderLanguageToggle()}
            {renderExitButton()}
          </div>
        </header>

        {renderSandboxBanner()}

        <div className="max-w-xl mx-auto px-4 pt-5 space-y-4">
          {isPreview && (
            <div className="bg-sky-50 border border-sky-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-sky-950">
                Previewing Part 2 as <strong>{partyLabel}</strong> (no code required)
              </span>
              <button
                type="button"
                onClick={() => {
                  const nextParty = activeParty === 'groom' ? 'bride' : 'groom';
                  setActiveParty(nextParty);
                  setVerifiedPin(nextParty === 'groom' ? '1111' : '2222');
                  setPart2Answers({});
                  setPart2StepIdx(0);
                  setPart2Error(null);
                }}
                className="px-2.5 py-1 bg-white border border-sky-300 hover:bg-sky-100 text-sky-900 text-[11px] font-semibold rounded-md cursor-pointer whitespace-nowrap"
              >
                Switch to {otherPartyLabel} View
              </button>
            </div>
          )}

          {/* Friendly Time-Left Progress Bar + Auto-Next Toggle */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                <span>{part2TimeLeft}</span>
                <span className="text-slate-400 font-normal">· {progressPct}%</span>
              </span>
              <button
                type="button"
                onClick={() => setAutoAdvancePart2((prev) => !prev)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 border transition cursor-pointer ${
                  autoAdvancePart2
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-white border-slate-200 text-slate-500'
                }`}
              >
                <Zap className="w-3 h-3 shrink-0" />
                <span>
                  {tUi(applicantLang, 'Auto-next')}: {autoAdvancePart2 ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
            <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-teal-600 to-emerald-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Encouraging Mini-Milestone Banner */}
          {milestoneInfo && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                milestoneInfo.tone === 'emerald'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : milestoneInfo.tone === 'teal'
                  ? 'bg-teal-50 border-teal-200 text-teal-900'
                  : milestoneInfo.tone === 'sky'
                  ? 'bg-sky-50 border-sky-200 text-sky-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{milestoneInfo.text}</span>
            </div>
          )}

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
            <div
              id="part2-question-card"
              className="bg-white border border-slate-200 rounded-2xl shadow-2xs"
            >
              {/* Frozen / Sticky Main Question Prompt */}
              <div className="sticky top-14 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200 rounded-t-2xl px-5 py-3.5 space-y-1 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.08)]">
                <p className="text-[11px] font-semibold text-slate-500">
                  {currentQ.category} · {safeIdx + 1} / {total}
                </p>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                  {currentQHilLabel || currentQCombinedLabel}
                  {currentQ.required && <span className="text-rose-600 ml-1">*</span>}
                </h2>
                {currentQHilLabel && (
                  <p className="text-xs text-slate-500 leading-snug">{currentQCombinedLabel}</p>
                )}
                {getCleanApplicantHelperText(currentQ.helperText) && (
                  <p className="text-xs text-slate-500 leading-snug">
                    {getCleanApplicantHelperText(currentQ.helperText)}
                  </p>
                )}
              </div>

              <div className="p-5 space-y-4">
                {renderFieldInput(
                  currentQ,
                  part2Answers[currentQ.id],
                  (val) => setPart2Answers((prev) => ({ ...prev, [currentQ.id]: val })),
                  schedulePart2AutoAdvance
                )}

                <p className="text-xs text-slate-400 pt-1">
                  {tUi(
                    applicantLang,
                    'Answer honestly on your own. This response goes directly to your counselor and cannot be viewed by your partner.'
                  )}
                </p>
              </div>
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
          <div className="fixed bottom-0 left-0 right-0 z-30 px-3 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] bg-white/95 backdrop-blur-md border-t border-slate-200">
            <div className="max-w-xl mx-auto flex items-center gap-2.5">
              <button
                type="button"
                disabled={safeIdx === 0}
                onClick={() => {
                  setPart2Error(null);
                  setPart2StepIdx((i) => Math.max(0, i - 1));
                  window.setTimeout(() => {
                    document
                      .getElementById('part2-question-card')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 30);
                }}
                className="min-h-[48px] px-4 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-xl disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>

              {safeIdx < total - 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    const val = part2Answers[currentQ.id];
                    const isCurRequired = Boolean(currentQ.required);
                    if (currentQ.type === 'likert_matrix') {
                      const parsed = parseMatrixAnswerValue(val);
                      const hasAnyMatrixEntry = Object.values(parsed).some(
                        (row) => Boolean(row?.rating?.trim()) || Boolean(row?.reason?.trim())
                      );
                      if (isCurRequired || hasAnyMatrixEntry) {
                        const matrixErr = validateMatrixAnswer(
                          currentQ,
                          val,
                          getCleanApplicantLabel(currentQ.label)
                        );
                        if (matrixErr) {
                          setPart2Error(matrixErr);
                          return;
                        }
                      }
                    } else if (isPhilippineContactField(currentQ)) {
                      const isEmptyPhone =
                        val === undefined || val === null || String(val).trim() === '';
                      if (isCurRequired || !isEmptyPhone) {
                        const naVal = currentQ.allowNotApplicable
                          ? (currentQ.notApplicableLabel || 'Not applicable / None').trim() || 'Not applicable / None'
                          : undefined;
                        const phoneCheck = validatePhilippineMobileNumber(val, undefined, naVal);
                        if (!phoneCheck.valid) {
                          setPart2Error(phoneCheck.error || 'Please enter a valid 11-digit Philippine mobile number.');
                          return;
                        }
                      }
                    } else if (isCurRequired) {
                      const missing =
                        val === undefined ||
                        val === null ||
                        (Array.isArray(val) ? val.length === 0 : String(val).trim() === '');
                      if (missing) {
                        setPart2Error('Please answer this required question before moving to the next one.');
                        return;
                      }
                    }
                    setPart2Error(null);
                    setPart2StepIdx((i) => Math.min(total - 1, i + 1));
                    window.setTimeout(() => {
                      document
                        .getElementById('part2-question-card')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 30);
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
    const needsPart1ConfirmationFirst =
      otherSubmitted && unresolvedConflicts.length > 0 && !myPart2Submitted;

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
            {needsPart1ConfirmationFirst
              ? `${partyLabel} · Confirm Part 1 Answers`
              : `${partyLabel} Status Hub`}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline font-mono-tabular text-[11px] font-semibold text-slate-500">
              {couple.registrationNo}
            </span>
            {renderExitButton()}
          </div>
        </header>

        {renderSandboxBanner()}

        <div className="max-w-xl mx-auto px-4 pt-6 space-y-5">
          {needsPart1ConfirmationFirst ? (
            <>
              {/* Step 1 Gate: Unreconciled Part 1 Answers Must Be Confirmed First */}
              <div className="bg-white border-2 border-rose-300 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-rose-100 border border-rose-200 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-5 h-5 text-rose-600" />
                    </div>
                    <div>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-rose-100 text-rose-800 border border-rose-200 mb-1">
                        Action Required Before Part 2 Instructions
                      </span>
                      <h1 className="text-lg font-bold text-slate-900">
                        Questions Needing Confirmation ({unresolvedConflicts.length})
                      </h1>
                      <p className="text-xs text-slate-500 mt-0.5">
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

                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-950 leading-relaxed">
                  Your Part 1 answers are saved, but you and the <strong>{otherPartyLabel}</strong>{' '}
                  entered different answers on{' '}
                  <strong>
                    {unresolvedConflicts.length}{' '}
                    {unresolvedConflicts.length === 1 ? 'shared question' : 'shared questions'}
                  </strong>
                  . Please confirm and match each answer below first — once all answers match, your{' '}
                  <strong>instructions on how to proceed to Part 2</strong> will unlock automatically.
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setScreen('part1_form')}
                    className="min-h-[40px] px-3.5 py-2 border border-slate-300 hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Full Part 1</span>
                  </button>

                  {isPreview && (
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectPartyFromGate(activeParty === 'groom' ? 'bride' : 'groom')
                      }
                      className="min-h-[40px] px-3.5 py-2 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-xl text-xs font-semibold text-sky-900 flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      <span>Test as {activeParty === 'groom' ? 'Bride' : 'Groom'} Now</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Interactive Part 1 Mismatch Self-Resolution Cards */}
              <div className="space-y-4">
                <h2 className="text-sm font-bold text-slate-900 px-1 flex items-center justify-between gap-2">
                  <span>Part 1 Questions Needing Confirmation</span>
                  <span className="text-xs font-semibold text-rose-700 font-mono-tabular">
                    {unresolvedConflicts.length} remaining
                  </span>
                </h2>

                {unresolvedConflicts.map((item, idx) => {
                  const q = item.question;
                  const myVal = activeParty === 'groom' ? item.groomValue : item.brideValue;
                  const partnerVal = activeParty === 'groom' ? item.brideValue : item.groomValue;
                  const isBusy = fixingQuestionId === q.id;
                  const customVal =
                    draftCorrections[q.id] !== undefined ? draftCorrections[q.id] : myVal;

                  return (
                    <div
                      key={q.id}
                      className="bg-white border border-rose-200 rounded-2xl p-5 space-y-4 shadow-2xs"
                    >
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-rose-700">
                          Question {idx + 1} of {unresolvedConflicts.length} · Shared Answer Mismatch
                        </p>
                        <h3 className="text-base font-bold text-slate-900">
                          {getSingleMatrixQuestionInfo(q, getCleanApplicantLabel(q.label)).combinedLabel}
                        </h3>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                          <span className="text-slate-500 block">Your Answer ({partyLabel}):</span>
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
                            className="w-full min-h-[44px] py-2.5 px-4 border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
                          >
                            Save My Updated Answer
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Locked Next-Step Notice */}
              <div className="bg-slate-100 border border-slate-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-slate-600">
                <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-slate-800">
                    Next Step: Municipal Office &amp; Part 2 Instructions
                  </p>
                  <p className="mt-0.5 leading-relaxed">
                    Confirm the mismatched{' '}
                    {unresolvedConflicts.length === 1 ? 'question' : 'questions'} above first to
                    proceed to your Pass Card and step-by-step instructions for Part 2.
                  </p>
                </div>
              </div>
            </>
          ) : (
            <>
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
                  <div className="p-4 bg-sky-50/70 border border-sky-200 rounded-xl space-y-3 text-xs text-slate-700">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 font-bold text-slate-900">
                        <Clock className="w-4 h-4 text-sky-700 shrink-0" />
                        <span>Waiting for {otherPartyLabel}&apos;s Part 1 Submission</span>
                      </div>
                      <p className="leading-relaxed">
                        Your partner can answer using this same phone right now, or open your Couple Code ({couple.registrationNo}) on their own phone later.
                      </p>
                    </div>

                    {!effectiveKioskMode && (
                      <button
                        type="button"
                        onClick={() =>
                          handleSelectPartyFromGate(activeParty === 'groom' ? 'bride' : 'groom')
                        }
                        className="w-full min-h-[44px] px-4 py-2.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition"
                      >
                        <Users className="w-4 h-4 shrink-0" />
                        <span>Partner Using This Same Phone? Switch to {otherPartyLabel} Now</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1 text-xs text-emerald-900">
                    <div className="flex items-center gap-2 font-bold text-sm">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Part 1 Complete · All Shared Answers Match!</span>
                    </div>
                    <p className="leading-relaxed">
                      Follow the municipal PMOC office instructions below for your in-office verification and supervised Part 2 assessment.
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadPassCard}
                    disabled={downloadingPassCard}
                    className="min-h-[44px] px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {downloadingPassCard ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : passCardSaved ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{passCardSaved ? 'Pass Card Saved!' : 'Save Pass Card (PNG)'}</span>
                  </button>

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

                  {isPreview && (
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectPartyFromGate(activeParty === 'groom' ? 'bride' : 'groom')
                      }
                      className="min-h-[44px] px-3.5 py-2 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-xl text-xs font-semibold text-sky-900 flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      <span>
                        Test as {activeParty === 'groom' ? 'Bride' : 'Groom'} Now
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Editable Per-Municipality Post-Part-1 Instructions + Live PMOC Schedule & Attendance */}
              {renderApplicantScheduleAndGuide()}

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
                  ) : isPreview ? (
                    <div className="space-y-2.5">
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Preview mode lets you review all Part 2 questions right away without an office code or PIN.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setPinError(null);
                          setVerifiedPin(activeParty === 'groom' ? '1111' : '2222');
                          setPart2StepIdx(0);
                          setScreen('part2_exam');
                        }}
                        className="w-full h-12 bg-sky-700 hover:bg-sky-800 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Building2 className="w-4 h-4" />
                        <span>Open Part 2 Now ({partyLabel} · No Code Needed)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPinInput('');
                          setPinError(null);
                          setScreen('part2_pin_gate');
                        }}
                        className="w-full py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Or test the 4-digit PIN screen (PIN: {activeParty === 'groom' ? '1111' : '2222'})
                      </button>
                    </div>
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
            </>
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

  // SCREEN 6: Part 1 Intake Form (Multi-Step Category Wizard — Cellphone-First Clean Layout)
  const isFirstPart1Step = safePart1StepIdx === 0;
  const isLastPart1Step = safePart1StepIdx >= part1Steps.length - 1;
  const nextPart1Step = !isLastPart1Step ? part1Steps[safePart1StepIdx + 1] : null;
  const hasMultiplePart1Steps = part1Steps.length > 1;

  return (
    <div className="min-h-screen bg-slate-50 pb-44">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="h-14 px-3 sm:px-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              if (!isFirstPart1Step) {
                setPart1Error(null);
                setHighlightedFieldId(null);
                setPart1StepIdx((prev) => Math.max(0, prev - 1));
              } else {
                setActiveParty(null);
                setScreen('partner_gate');
              }
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 -ml-1 cursor-pointer"
            aria-label={isFirstPart1Step ? 'Back to Partner Gate' : 'Previous Section'}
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
                {tUi(applicantLang, `${partyLabel} Questionnaire`)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {renderLanguageToggle()}
            {renderExitButton()}
          </div>
        </div>

        {/* Slim Mobile Step & Friendly Time-Left Progress Strip */}
        {(part1Progress.total > 0 || hasMultiplePart1Steps) && (
          <div className="px-3 sm:px-4 pb-2.5">
            <div className="max-w-2xl mx-auto space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
                <span className="truncate text-slate-700">
                  {hasMultiplePart1Steps
                    ? `Step ${safePart1StepIdx + 1} of ${part1Steps.length} · ${currentPart1Step.title}`
                    : `${part1Progress.answered} of ${part1Progress.total} answered`}
                </span>
                <span className="font-semibold text-teal-700 shrink-0 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 shrink-0" />
                  <span>
                    {formatMinutesLeftLabel(
                      Math.max(0, part1Progress.total - part1Progress.answered),
                      15,
                      applicantLang
                    )}
                  </span>
                  <span className="text-slate-400 font-mono-tabular">({part1Progress.pct}%)</span>
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-teal-600 to-emerald-500 rounded-full transition-all duration-300"
                  style={{ width: `${part1Progress.pct}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </header>

      {renderSandboxBanner()}

      <form noValidate onSubmit={handleSubmitPart1} className="max-w-2xl mx-auto px-3 sm:px-4 pt-4 sm:pt-6 space-y-4">
        {/* Restored / Auto-saved Part 1 Phone Draft Indicator */}
        {!isPreview && (restoredDraftAt || lastDraftSavedAt) && (
          <div className="bg-emerald-50/90 border border-emerald-200 rounded-xl px-3.5 py-2 text-xs text-emerald-900 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BookmarkCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="truncate font-medium">
                {restoredDraftAt
                  ? 'Draft restored · Auto-saving answers on this phone'
                  : 'Answers auto-saved on this phone'}
              </span>
            </div>
            {restoredDraftAt && couple && activeParty && (
              <button
                type="button"
                onClick={() => {
                  clearPart1Draft(couple.registrationNo, activeParty);
                  setRestoredDraftAt(null);
                  setLastDraftSavedAt(null);
                  const freshAnswers = {
                    ...((activeParty === 'groom'
                      ? couple.intake.groomAnswers
                      : couple.intake.brideAnswers) || {}),
                  };
                  setPart1Answers(freshAnswers);
                  setPart1StepIdx(0);
                }}
                className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 underline shrink-0 cursor-pointer"
              >
                Discard Draft
              </button>
            )}
          </div>
        )}

        {/* Form Title Banner (shown on Step 1) */}
        {isFirstPart1Step && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-800">
              <Smartphone className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {municipality ? `Municipality of ${municipality.name}, Iloilo` : 'i-UPOD'} · {partyLabel}
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              {form?.title || 'PMOC Questionnaire'}
            </h1>
            {form?.description && (
              <p className="text-xs text-slate-600 leading-relaxed">{form.description}</p>
            )}
          </div>
        )}

        {/* Compact Horizontal Category Stepper (when form spans 2+ sections) */}
        {hasMultiplePart1Steps && (
          <div className="space-y-2.5">
            <div
              className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
              role="tablist"
              aria-label="Questionnaire sections"
            >
              {part1Steps.map((step, sIdx) => {
                const isActive = sIdx === safePart1StepIdx;
                const isDone = validatePart1Step(step) === null;
                return (
                  <button
                    key={step.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handlePart1JumpToStep(sIdx)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                      isActive
                        ? 'bg-slate-900 text-white border-slate-900'
                        : isDone
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:border-emerald-400'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {isDone && !isActive ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <span
                        className={`font-mono-tabular text-[11px] ${
                          isActive ? 'text-white/80' : 'text-slate-400'
                        }`}
                      >
                        {sIdx + 1}.
                      </span>
                    )}
                    <span>{step.title}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 px-1">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                {currentPart1Step.title}
              </h2>
              <span className="text-[11px] font-semibold text-slate-500 tabular-nums shrink-0">
                {currentPart1Step.fields.length}{' '}
                {currentPart1Step.fields.length === 1 ? 'question' : 'questions'}
              </span>
            </div>
          </div>
        )}

        {/* Legal Name Card (Step 1 only — Collapses into sleek pre-filled summary when already complete) */}
        {currentPart1Step.includeLegalName && (() => {
          const hasPrefilledName = Boolean(
            partnerNameParts.firstName.trim() && partnerNameParts.lastName.trim()
          );
          const hasPrefilledDobIfNeeded = Boolean(part1DobField || partnerBirthDate.trim());
          const formattedFullName = [
            partnerNameParts.firstName.trim(),
            !partnerNameParts.middleNameNA ? partnerNameParts.middleName.trim() : '',
            partnerNameParts.lastName.trim(),
            !partnerNameParts.suffixNA ? partnerNameParts.suffix.trim() : '',
          ]
            .filter(Boolean)
            .join(' ');
          const showCollapsedSummary =
            hasPrefilledName &&
            hasPrefilledDobIfNeeded &&
            !editingRegisteredIdentity &&
            highlightedFieldId !== 'legal-name';

          return (
            <div
              id="intake-q-legal-name"
              className={`scroll-mt-32 bg-white border rounded-2xl p-4 sm:p-5 space-y-4 transition-colors ${
                highlightedFieldId === 'legal-name'
                  ? 'border-rose-400 ring-2 ring-rose-100'
                  : 'border-slate-200'
              }`}
            >
              {showCollapsedSummary ? (
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                        {tUi(applicantLang, 'Your Registered Identity')} ·{' '}
                        {tUi(applicantLang, 'Pre-filled from registration')}
                      </p>
                      <p className="text-sm sm:text-base font-bold text-slate-900 mt-0.5 break-words">
                        {formattedFullName}
                      </p>
                      {!part1DobField && partnerBirthDate && (
                        <p className="text-xs text-slate-600 font-mono-tabular mt-0.5">
                          {tUi(applicantLang, 'Date of Birth')}: {formatDateMmDdYyyy(partnerBirthDate)}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingRegisteredIdentity(true)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{tUi(applicantLang, 'Edit')}</span>
                  </button>
                </div>
              ) : (
                <>
                  {hasPrefilledName && hasPrefilledDobIfNeeded && (
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <span className="text-[11px] font-semibold text-slate-500">
                        {tUi(applicantLang, 'Your Registered Identity')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingRegisteredIdentity(false)}
                        className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        {tUi(applicantLang, 'Done')}
                      </button>
                    </div>
                  )}
                  <StructuredNameFields
                    title={`Your Full Name (${partyLabel})`}
                    value={partnerNameParts}
                    onChange={(next) => {
                      setPartnerNameParts(next);
                      if (highlightedFieldId === 'legal-name') {
                        setHighlightedFieldId(null);
                        setHighlightedNameField(null);
                      }
                    }}
                    includeSuffix={activeParty !== 'bride'}
                    fieldIdPrefix="part1-name"
                    highlightedField={
                      highlightedFieldId === 'legal-name' ? highlightedNameField : null
                    }
                  />

                  {!part1DobField && (
                    <div className="pt-3 border-t border-slate-200 space-y-2">
                      <label className="block text-sm font-bold text-slate-800">
                        {tUi(applicantLang, 'Date of Birth')} <span className="text-rose-600">*</span>
                      </label>
                      <DateInputMmDdYyyy
                        required
                        max={getMaxBirthDateForMarriageDate(effectivePart1MarriageDate)}
                        value={partnerBirthDate}
                        onChange={setPartnerBirthDate}
                        className="w-full min-h-[48px] px-3.5 py-3 text-base sm:text-sm font-mono-tabular border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                      {(() => {
                        const ageOnWedding = calculateAgeOnDate(
                          partnerBirthDate,
                          effectivePart1MarriageDate || undefined
                        );
                        if (ageOnWedding === null || ageOnWedding >= 18) return null;
                        return (
                          <div className="p-3 rounded-xl border bg-rose-50 border-rose-200 text-xs font-semibold text-rose-800">
                            Must be at least 18 years old.
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })()}

        {/* Active Section Questions */}
        {!form || part1VisibleFields.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-500 space-y-3">
            <p>No Part 1 questions configured yet for this municipality.</p>
            {hasPart2Questions && (
              <button
                type="button"
                onClick={() => setScreen('status_hub')}
                className="min-h-[44px] px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                Proceed to Office Check-In / Part 2
              </button>
            )}
          </div>
        ) : (
          currentPart1Step.fields.map((q) => {
            const globalNum = part1GlobalIndexById.get(q.id) || 1;
            const val = part1Answers[q.id];
            const calcAge =
              q.type === 'date_birthdate_auto_age'
                ? calculateAgeOnDate(val, effectivePart1MarriageDate || undefined)
                : null;
            const activeAlerts = getMatchingAlerts(
              q.conditionalAlerts,
              q.type === 'date_birthdate_auto_age' && calcAge !== null ? calcAge : val
            ).filter((al) => !HIDDEN_APPLICANT_HELPER_PATTERN.test(al.message));
            const cleanLabel = getCleanApplicantLabel(q.label);
            const combinedLabel = getSingleMatrixQuestionInfo(q, cleanLabel).combinedLabel;
            const hilLabel =
              applicantLang === 'hil' ? translateQuestionHiligaynon(combinedLabel) : null;
            const cleanHelper = getCleanApplicantHelperText(q.helperText);
            const isHighlighted = highlightedFieldId === q.id;

            return (
              <div
                key={q.id}
                id={`intake-q-${q.id}`}
                className={`scroll-mt-32 scroll-mb-36 bg-white border rounded-2xl p-4 sm:p-5 space-y-3 transition-colors ${
                  isHighlighted ? 'border-rose-400 ring-2 ring-rose-100' : 'border-slate-200'
                }`}
              >
                <div className="space-y-1">
                  <label className="text-[15px] sm:text-sm font-bold text-slate-900 leading-snug block">
                    <span className="text-slate-400 font-semibold mr-1.5">{globalNum}.</span>
                    {hilLabel || combinedLabel}
                    {q.required ? (
                      <span className="text-rose-600 ml-1">*</span>
                    ) : (
                      <span className="text-xs font-normal text-slate-400 ml-1.5">
                        ({tUi(applicantLang, 'Optional')})
                      </span>
                    )}
                  </label>
                  {hilLabel && (
                    <p className="text-xs text-slate-500 leading-snug">{combinedLabel}</p>
                  )}
                  {cleanHelper && <p className="text-xs text-slate-500 leading-relaxed">{cleanHelper}</p>}
                </div>

                {renderFieldInput(q, val, (v) => {
                  setPart1Answers((prev) => ({ ...prev, [q.id]: v }));
                  if (highlightedFieldId === q.id) {
                    setHighlightedFieldId(null);
                    setPart1Error(null);
                  }
                })}

                {calcAge !== null && calcAge < 18 && (
                  <div className="p-3 rounded-xl border bg-rose-50 border-rose-200 text-xs font-semibold text-rose-800">
                    Must be at least 18 years old.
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

        {/* Sticky Thumb-Zone Step Navigation Bar */}
        <div className="fixed bottom-0 left-0 right-0 z-30 px-3 pt-2.5 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] bg-white/95 backdrop-blur-md border-t border-slate-200 space-y-2">
          {part1Error && (
            <div className="max-w-2xl mx-auto px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="line-clamp-2">{part1Error}</span>
            </div>
          )}
          <div className="max-w-2xl mx-auto flex items-center gap-2.5">
            {isFirstPart1Step ? (
              <button
                type="button"
                onClick={handleSafeExit}
                className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 text-slate-700 font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Exit</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPart1Error(null);
                  setHighlightedFieldId(null);
                  setPart1StepIdx((prev) => Math.max(0, prev - 1));
                }}
                className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Back</span>
              </button>
            )}

            {!isLastPart1Step && nextPart1Step ? (
              <button
                type="button"
                onClick={handlePart1NextStep}
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span className="truncate">Next: {nextPart1Step.title}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submittingPart1 || !form}
                className="flex-1 min-h-[48px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
              >
                {submittingPart1 ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span>
                  {submittingPart1 ? 'Saving...' : `Submit ${partyLabel} Answers`}
                </span>
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};
