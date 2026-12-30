import {
  Counselor,
  CounselorLendingRecord,
  CoupleRecord,
  FormQuestionField,
  FormTemplate,
  IssuedCertificate,
  Municipality,
  PMOCSession,
  ReportGroupingConfig,
} from '../types';
import {
  isCouplePart2Completed,
  isMandatoryCounselingCouple,
  resolveCouplePartnerAges,
} from './certificateLayout';
import {
  getBlankBucketOrderIndex,
  resolveReportGroupedBucket,
} from './reportGrouping';
import { normalizeLguKey, parseAddressFromValue } from '../data/phAddressData';
import { classifyAddressUrbanRural } from './urbanRuralUtils';
import { parseOccupationFromValue } from '../data/occupationData';
import { parseReligionFromValue } from '../data/religionData';
import { formatDateMmDdYyyy } from './dateFormat';

export type ReportPeriodMode = 'monthly' | 'quarterly' | 'semi_annual' | 'annual' | 'custom';

export interface OfficialReportSummary {
  totalCouplesRegistered: number;
  qualifiedCouples: number;
  qualifiedIndividuals: number;
  part1Completed: number;
  part2Completed: number;
  conflictsPending: number;
  scheduledCouples: number;
  pmoAttended: number;
  mandatoryCounselingCouples: number;
  voluntaryCounselingCouples: number;
  pmcAttended: number;
  pmoCertsIssued: number;
  pmoCertsReleased: number;
  pmcCertsIssued: number;
  pmcCertsReleased: number;
  sessionsConducted: number;
  activeCounselorsCount: number;
  conductingCounselorsCount: number;
}

export interface AgeBracketRow {
  label: string;
  legalBasis: string;
  groomCount: number;
  brideCount: number;
  totalIndividuals: number;
}

export interface Part1CrosstabRow {
  label: string;
  male: number;
  female: number;
  total: number;
  percent: number;
}

export interface Part1CrosstabTable {
  id: string;
  title: string;
  subtitle: string;
  groupingSource: 'form_builder' | 'standard_popcom' | 'raw_options';
  rows: Part1CrosstabRow[];
  totalMale: number;
  totalFemale: number;
  grandTotal: number;
}

export interface ConsolidatedIndicatorItem {
  id: string;
  label: string;
  count: number;
  unit: 'Couples' | 'Brides' | 'Individuals';
  maleCount?: number;
  femaleCount?: number;
  percentOfBase: number;
  baseLabel: string;
  note?: string;
  highlight?: boolean;
  isSubItem?: boolean;
}

export interface ConsolidatedIndicatorGroup {
  id: string;
  title: string;
  subtitle: string;
  items: ConsolidatedIndicatorItem[];
}

export interface MunicipalityReportRow {
  municipalityId: string;
  municipalityName: string;
  district: string;
  registeredCouples: number;
  qualifiedCouples: number;
  part2Completed: number;
  sessionsHeld: number;
  pmoAttended: number;
  mandatoryPmc: number;
  pmcAttended: number;
  pmoCertsReleased: number;
  pmcCertsReleased: number;
  activeCounselors: number;
}

export interface CounselorWorkloadRow {
  counselorId: string;
  name: string;
  homeMunicipalityName: string;
  department: string;
  accreditationNumber: string;
  accreditationLevel: string;
  pmoSessions: number;
  pmcSessions: number;
  totalSessions: number;
  crossLguSessions: number;
  lentToMunicipalities: string;
}

export interface CoupleRegisterRow {
  registrationNo: string;
  registeredDate: string;
  municipalityName: string;
  district: string;
  groomName: string;
  groomAge: string;
  brideName: string;
  brideAge: string;
  status: string;
  sessionCode: string;
  sessionDate: string;
  pmoAttended: string;
  pmcCategory: string;
  pmcAttended: string;
  pmoCertControlNo: string;
  pmoReleasedDate: string;
  pmcCertControlNo: string;
  pmcReleasedDate: string;
  qualifiedForConsolidated: boolean;
}

export interface OfficialPMOCReportData {
  periodMode: ReportPeriodMode;
  periodLabel: string;
  startDateIso: string;
  endDateIso: string;
  scopeLevel: 'Municipality' | 'District' | 'Province';
  scopeTitle: string;
  generatedAtIso: string;
  preparedByName: string;
  preparedByRole: string;
  isSandboxMode: boolean;
  conductingCounselorNames: string[];
  summary: OfficialReportSummary;
  ageBrackets: AgeBracketRow[];
  part1Counts: ConsolidatedIndicatorGroup[];
  part1Crosstabs: Part1CrosstabTable[];
  municipalityRows: MunicipalityReportRow[];
  counselorRows: CounselorWorkloadRow[];
  coupleRows: CoupleRegisterRow[];
  qualifiedCoupleRecords?: CoupleRecord[];
  part1Fields?: FormQuestionField[];
}

export function resolvePeriodRange(
  mode: ReportPeriodMode,
  monthValue: string, // YYYY-MM
  yearValue: number,
  quarterValue: 1 | 2 | 3 | 4,
  customStart: string,
  customEnd: string,
  semesterValue: 1 | 2 = 1
): { startDateIso: string; endDateIso: string; periodLabel: string; fileSlug: string } {
  if (mode === 'monthly') {
    const [yStr, mStr] = (monthValue || new Date().toISOString().slice(0, 7)).split('-');
    const y = Number(yStr) || new Date().getFullYear();
    const m = Math.min(12, Math.max(1, Number(mStr) || 1));
    const lastDay = new Date(y, m, 0).getDate();
    const mm = String(m).padStart(2, '0');
    const monthName = new Date(y, m - 1, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
    return {
      startDateIso: `${y}-${mm}-01`,
      endDateIso: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
      periodLabel: monthName,
      fileSlug: `${y}-${mm}`,
    };
  }

  if (mode === 'quarterly') {
    const startMonth = (quarterValue - 1) * 3 + 1;
    const endMonth = startMonth + 2;
    const lastDay = new Date(yearValue, endMonth, 0).getDate();
    const sm = String(startMonth).padStart(2, '0');
    const em = String(endMonth).padStart(2, '0');
    const qLabels: Record<1 | 2 | 3 | 4, string> = {
      1: 'Q1 (January – March)',
      2: 'Q2 (April – June)',
      3: 'Q3 (July – September)',
      4: 'Q4 (October – December)',
    };
    return {
      startDateIso: `${yearValue}-${sm}-01`,
      endDateIso: `${yearValue}-${em}-${String(lastDay).padStart(2, '0')}`,
      periodLabel: `${qLabels[quarterValue]} ${yearValue}`,
      fileSlug: `${yearValue}-Q${quarterValue}`,
    };
  }

  if (mode === 'semi_annual') {
    if (semesterValue === 1) {
      return {
        startDateIso: `${yearValue}-01-01`,
        endDateIso: `${yearValue}-06-30`,
        periodLabel: `1st Semester (January – June) ${yearValue}`,
        fileSlug: `${yearValue}-S1`,
      };
    }
    return {
      startDateIso: `${yearValue}-07-01`,
      endDateIso: `${yearValue}-12-31`,
      periodLabel: `2nd Semester (July – December) ${yearValue}`,
      fileSlug: `${yearValue}-S2`,
    };
  }

  if (mode === 'annual') {
    return {
      startDateIso: `${yearValue}-01-01`,
      endDateIso: `${yearValue}-12-31`,
      periodLabel: `Annual Report — CY ${yearValue}`,
      fileSlug: `CY-${yearValue}`,
    };
  }

  const s = customStart || new Date().toISOString().slice(0, 10);
  const e = customEnd && customEnd >= s ? customEnd : s;
  return {
    startDateIso: s,
    endDateIso: e,
    periodLabel: `${formatDateMmDdYyyy(s)} to ${formatDateMmDdYyyy(e)}`,
    fileSlug: `${s}_to_${e}`,
  };
}

function toIsoDateOnly(raw?: string | null): string {
  if (!raw) return '';
  return raw.slice(0, 10);
}

function isDateWithinRange(iso: string, startIso: string, endIso: string): boolean {
  if (!iso || iso.length < 10) return false;
  const d = iso.slice(0, 10);
  return d >= startIso && d <= endIso;
}

function getActiveCert(
  couple: CoupleRecord,
  certType: 'orientation' | 'counseling'
): IssuedCertificate | null {
  if (certType === 'orientation') {
    const primary = couple.orientationCertificate;
    if (primary && !primary.revokedAt) return primary;
    const legacy = couple.certificate;
    if (legacy && !legacy.revokedAt && legacy.certificateType !== 'counseling') {
      return legacy;
    }
    return null;
  }

  const primary = couple.counselingCertificate;
  if (primary && !primary.revokedAt) return primary;
  const legacy = couple.certificate;
  if (legacy && !legacy.revokedAt && legacy.certificateType === 'counseling') {
    return legacy;
  }
  return null;
}

function resolveSessionTeamCounselorsLocal(
  session: PMOCSession,
  counselors: Counselor[]
): { orientation: Counselor[]; counseling: Counselor[] } {
  const byId = new Map(counselors.map((c) => [c.id, c]));

  const pmoIds =
    session.orientationCounselorIds && session.orientationCounselorIds.length > 0
      ? session.orientationCounselorIds
      : Array.from(
          new Set(
            [session.leadCounselorId, ...(session.coCounselorIds || [])].filter(
              (id): id is string => Boolean(id)
            )
          )
        );

  const pmcIds =
    session.counselingCounselorIds && session.counselingCounselorIds.length > 0
      ? session.counselingCounselorIds
      : session.leadCounselorId
      ? [session.leadCounselorId]
      : [];

  return {
    orientation: pmoIds
      .map((id) => byId.get(id))
      .filter((c): c is Counselor => Boolean(c)),
    counseling: pmcIds
      .map((id) => byId.get(id))
      .filter((c): c is Counselor => Boolean(c)),
  };
}

export function isCoupleQualifiedForPeriod(
  cp: CoupleRecord,
  sess: PMOCSession | null,
  startDateIso: string,
  endDateIso: string
): boolean {
  const att = cp.intake.sessionAttendance;
  const pmoCert = getActiveCert(cp, 'orientation');
  const pmcCert = getActiveCert(cp, 'counseling');

  const isCompletedOrAttended =
    Boolean(att?.orientationAttended) ||
    Boolean(att?.counselingAttended) ||
    Boolean(pmoCert) ||
    Boolean(pmcCert) ||
    (isCouplePart2Completed(cp) &&
      (cp.status === 'Completed' || cp.status === 'Certificate Issued'));

  if (!isCompletedOrAttended) return false;

  if (sess && isDateWithinRange(sess.date, startDateIso, endDateIso)) return true;

  if (
    isDateWithinRange(toIsoDateOnly(att?.orientationAttendedAt), startDateIso, endDateIso) ||
    isDateWithinRange(toIsoDateOnly(att?.counselingAttendedAt), startDateIso, endDateIso)
  ) {
    return true;
  }

  const certs = [pmoCert, pmcCert].filter((c): c is IssuedCertificate => Boolean(c));
  for (const cert of certs) {
    if (
      isDateWithinRange(toIsoDateOnly(cert.issuedAt), startDateIso, endDateIso) ||
      isDateWithinRange(toIsoDateOnly(cert.printedAt), startDateIso, endDateIso)
    ) {
      return true;
    }
  }

  return false;
}

// ============================================================================
// PART 1 CONSOLIDATED FIELD RESOLVER & CROSSTAB BUILDER
// ============================================================================

interface ResolvedPart1FieldMap {
  birthdate?: FormQuestionField;
  weddingType?: FormQuestionField;
  livingTogether?: FormQuestionField;
  nationality?: FormQuestionField;
  civilStatus?: FormQuestionField;
  currentAddress?: FormQuestionField;
  plannedAddress?: FormQuestionField;
  education?: FormQuestionField;
  occupation?: FormQuestionField;
  monthlyIncome?: FormQuestionField;
  religion?: FormQuestionField;
  desiredChildren?: FormQuestionField;
  hasChildren?: FormQuestionField;
  childrenFromWhom?: FormQuestionField;
  childrenCountCurrent?: FormQuestionField;
  childrenCountPrevious?: FormQuestionField;
  fpHeard?: FormQuestionField;
  fpCurrentlyUsing?: FormQuestionField;
  fpCurrentMethod?: FormQuestionField;
  fpIntendToUse?: FormQuestionField;
  fpIntendedMethod?: FormQuestionField;
  currentlyPregnant?: FormQuestionField;
  whenExpecting?: FormQuestionField;
  whenWantPregnant?: FormQuestionField;
}

function resolvePart1Fields(fields: FormQuestionField[]): ResolvedPart1FieldMap {
  const part1 = fields.filter((f) => (f.stage || 'part1_pre_intake') === 'part1_pre_intake');

  const findBy = (pred: (f: FormQuestionField) => boolean) => part1.find(pred);

  const addressFields = part1.filter((f) => f.type === 'address_ph_foreign');
  const currentAddress =
    addressFields.find((f) => /current|present/i.test(f.label)) || addressFields[0];
  const plannedAddress =
    addressFields.find((f) => /after marriage|planned|future/i.test(f.label)) ||
    addressFields.find((f) => f.id !== currentAddress?.id);

  const fpCurrentlyUsing = findBy((f) =>
    /currently using.*family planning|using a family planning/i.test(f.label)
  );
  const fpIntendToUse = findBy((f) =>
    /intend to use.*family planning|plan to use.*family planning/i.test(f.label)
  );
  const methodFields = part1.filter((f) => /what method|fp method|family planning method/i.test(f.label) && f.id !== fpCurrentlyUsing?.id && f.id !== fpIntendToUse?.id);
  const fpCurrentMethod =
    methodFields.find(
      (f) => fpCurrentlyUsing && f.conditionalDisplay?.dependsOnQuestionId === fpCurrentlyUsing.id
    ) || methodFields[0];
  const fpIntendedMethod =
    methodFields.find(
      (f) => fpIntendToUse && f.conditionalDisplay?.dependsOnQuestionId === fpIntendToUse.id
    ) || methodFields.find((f) => f.id !== fpCurrentMethod?.id);

  return {
    birthdate: findBy((f) => f.type === 'date_birthdate_auto_age' || /date of birth|birthdate/i.test(f.label)),
    weddingType: findBy((f) => /type of wedding|wedding type/i.test(f.label)),
    livingTogether: findBy((f) => /currently living together|living together|cohabit/i.test(f.label)),
    nationality: findBy((f) => /nationality|citizenship/i.test(f.label)),
    civilStatus: findBy((f) => /civil status|marital status/i.test(f.label)),
    currentAddress,
    plannedAddress,
    education: findBy((f) => /highest educational|education|attainment/i.test(f.label)),
    occupation: findBy((f) => f.type === 'occupation_sector' || /occupation|employment sector/i.test(f.label)),
    monthlyIncome: findBy((f) => /monthly income|estimated.*income|salary|earning/i.test(f.label)),
    religion: findBy((f) => f.type === 'religion_group' || /religion|denomination/i.test(f.label)),
    desiredChildren: findBy((f) => /how many children do you wish|desired.*children|wish to have/i.test(f.label)),
    hasChildren: findBy((f) => /do you have any children|have existing children|have children\?/i.test(f.label)),
    childrenFromWhom: findBy((f) => /from whom/i.test(f.label)),
    childrenCountCurrent: findBy((f) => /how many from current partner/i.test(f.label)),
    childrenCountPrevious: findBy((f) => /how many from previous partner/i.test(f.label)),
    fpHeard: findBy((f) => /heard of family planning/i.test(f.label)),
    fpCurrentlyUsing,
    fpCurrentMethod,
    fpIntendToUse,
    fpIntendedMethod,
    currentlyPregnant: findBy((f) => /currently pregnant/i.test(f.label)),
    whenExpecting: findBy((f) => /when are you expecting/i.test(f.label)),
    whenWantPregnant: findBy((f) => /when do you want to get pregnant|want to get pregnant/i.test(f.label)),
  };
}

function getAnswerString(bag: Record<string, any> | undefined, field?: FormQuestionField): string {
  if (!bag || !field) return '';
  const v = bag[field.id];
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function getCoupleLevelAnswer(
  cp: CoupleRecord,
  field?: FormQuestionField
): string {
  if (!field) return '';
  const gVal = getAnswerString(cp.intake.groomAnswers, field);
  const bVal = getAnswerString(cp.intake.brideAnswers, field);
  if (gVal) return gVal;
  return bVal;
}

function parseFlexibleAmount(raw: string): number | null {
  const cleaned = String(raw || '')
    .replace(/[₱$,\s]/g, '')
    .replace(/^php/i, '')
    .trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function isYesValue(raw: string): boolean {
  const lower = raw.trim().toLowerCase();
  return lower === 'yes' || lower === 'true' || lower === 'oo' || lower.startsWith('yes');
}

function isNoValue(raw: string): boolean {
  const lower = raw.trim().toLowerCase();
  return lower === 'no' || lower === 'false' || lower === 'hindi' || lower.startsWith('no');
}

function normalizeCivilStatus(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (!lower) return 'Not Recorded';
  if (lower.includes('single')) return 'Single';
  if (lower.includes('widow')) return 'Widow/er';
  if (lower.includes('divorce') || lower.includes('annul') || lower.includes('separat')) {
    return 'Divorced/Annulled';
  }
  return raw.trim();
}

const STANDARD_POPCOM_INCOME_BRACKETS: Array<{
  label: string;
  min: number | null;
  max: number | null;
}> = [
  { label: 'No Income', min: 0, max: 0 },
  { label: 'Below ₱5,000', min: 1, max: 4999 },
  { label: '₱5,000 – ₱9,999', min: 5000, max: 9999 },
  { label: '₱10,000 – ₱19,999', min: 10000, max: 19999 },
  { label: '₱20,000 – ₱29,999', min: 20000, max: 29999 },
  { label: '₱30,000 – ₱49,999', min: 30000, max: 49999 },
  { label: '₱50,000 and above', min: 50000, max: null },
];

const STANDARD_POPCOM_AGE_BRACKETS: Array<{
  label: string;
  min: number | null;
  max: number | null;
  alwaysShow: boolean;
}> = [
  { label: 'Under 18', min: null, max: 17, alwaysShow: false },
  { label: '18 – 20', min: 18, max: 20, alwaysShow: true },
  { label: '21 – 24', min: 21, max: 24, alwaysShow: true },
  { label: '25 – 29', min: 25, max: 29, alwaysShow: true },
  { label: '30 – 34', min: 30, max: 34, alwaysShow: true },
  { label: '35 – 39', min: 35, max: 39, alwaysShow: true },
  { label: '40 – 44', min: 40, max: 44, alwaysShow: true },
  { label: '45 and above', min: 45, max: null, alwaysShow: true },
];

const STANDARD_EDUCATION_ORDER = [
  'No Education',
  'Elementary Level',
  'Elementary Graduate',
  'High School Level',
  'High School Graduate',
  'Vocational',
  'College Level',
  'College Graduate',
  'Post Graduate',
];

const STANDARD_DESIRED_CHILDREN_ORDER = [
  '0 (None)',
  '1 Child',
  '2 Children',
  '3 Children',
  '4 or more Children',
];

function classifyIncomeStandard(raw: string): { label: string; orderIndex: number } {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (!trimmed || lower === 'none' || lower === 'n/a' || lower === 'no income' || lower === 'not applicable') {
    return { label: 'No Income', orderIndex: 0 };
  }
  const num = parseFlexibleAmount(trimmed);
  if (num === null) {
    return { label: 'Not Recorded', orderIndex: 99 };
  }
  if (num <= 0) return { label: 'No Income', orderIndex: 0 };
  for (let i = 1; i < STANDARD_POPCOM_INCOME_BRACKETS.length; i++) {
    const b = STANDARD_POPCOM_INCOME_BRACKETS[i];
    const meetsMin = b.min === null || num >= b.min;
    const meetsMax = b.max === null || num <= b.max;
    if (meetsMin && meetsMax) return { label: b.label, orderIndex: i };
  }
  return { label: '₱50,000 and above', orderIndex: STANDARD_POPCOM_INCOME_BRACKETS.length - 1 };
}

function classifyAgeStandard(age: number | null): { label: string; orderIndex: number } {
  if (age === null) return { label: 'Not Recorded', orderIndex: 99 };
  for (let i = 0; i < STANDARD_POPCOM_AGE_BRACKETS.length; i++) {
    const b = STANDARD_POPCOM_AGE_BRACKETS[i];
    const meetsMin = b.min === null || age >= b.min;
    const meetsMax = b.max === null || age <= b.max;
    if (meetsMin && meetsMax) return { label: b.label, orderIndex: i };
  }
  return { label: '45 and above', orderIndex: STANDARD_POPCOM_AGE_BRACKETS.length - 1 };
}

function classifyDesiredChildren(raw: string): { label: string; orderIndex: number } {
  const trimmed = raw.trim();
  if (!trimmed) return { label: 'Not Recorded', orderIndex: 99 };
  const n = parseFlexibleAmount(trimmed);
  if (n === null) return { label: trimmed, orderIndex: 50 };
  if (n <= 0) return { label: '0 (None)', orderIndex: 0 };
  if (n === 1) return { label: '1 Child', orderIndex: 1 };
  if (n === 2) return { label: '2 Children', orderIndex: 2 };
  if (n === 3) return { label: '3 Children', orderIndex: 3 };
  return { label: '4 or more Children', orderIndex: 4 };
}

function classifyAddressStandard(
  raw: string,
  field: FormQuestionField | undefined,
  bag: Record<string, any>,
  hostMunicipalityName?: string | null
): { label: string; orderIndex: number } {
  if (!raw.trim()) return { label: 'Not Recorded', orderIndex: 99 };
  const savedMeta =
    field && bag.__addressMeta && typeof bag.__addressMeta === 'object'
      ? bag.__addressMeta[field.id]
      : undefined;
  const parsed = parseAddressFromValue(raw, savedMeta);
  if (!parsed) return { label: 'Other PH Province / City', orderIndex: 3 };
  if (parsed.residency === 'foreign' || parsed.locationKind === 'foreign') {
    return { label: 'Abroad / Foreign', orderIndex: 4 };
  }
  if (parsed.locationKind === 'iloilo_muni') {
    if (
      hostMunicipalityName &&
      normalizeLguKey(parsed.municipality) === normalizeLguKey(hostMunicipalityName)
    ) {
      return { label: 'Local Resident (Host LGU)', orderIndex: 0 };
    }
    return { label: 'Other Iloilo Municipality', orderIndex: 1 };
  }
  if (parsed.locationKind === 'iloilo_city') {
    return { label: 'Iloilo City', orderIndex: 2 };
  }
  return { label: 'Other PH Province / City', orderIndex: 3 };
}

function getOrderedPresetLabels(cfg?: ReportGroupingConfig): string[] {
  if (!cfg || !cfg.enabled) return [];
  if (cfg.mode === 'numeric_brackets' && cfg.numericBrackets?.length) {
    return cfg.numericBrackets.map((b) => b.label.trim()).filter(Boolean);
  }
  if (cfg.mode === 'category_map' && cfg.categoryGroups?.length) {
    return cfg.categoryGroups.map((g) => g.label.trim()).filter(Boolean);
  }
  if (cfg.mode === 'address_scope') {
    return [
      (cfg.localResidentLabel || 'Local Resident').trim(),
      (cfg.otherIloiloLabel || 'Other Iloilo Municipality / City').trim(),
      (cfg.otherPhLabel || 'Other PH Province / City').trim(),
      (cfg.foreignLabel || 'Abroad / Foreign').trim(),
    ];
  }
  return [];
}

class CrosstabAccumulator {
  private buckets = new Map<string, { label: string; orderIndex: number; male: number; female: number; alwaysShow: boolean }>();

  seed(labels: string[], alwaysShow = true) {
    labels.forEach((label, idx) => {
      if (!this.buckets.has(label)) {
        this.buckets.set(label, { label, orderIndex: idx, male: 0, female: 0, alwaysShow });
      }
    });
  }

  add(party: 'male' | 'female', label: string, orderIndex = 500) {
    const clean = label.trim() || 'Not Recorded';
    let entry = this.buckets.get(clean);
    if (!entry) {
      entry = { label: clean, orderIndex, male: 0, female: 0, alwaysShow: false };
      this.buckets.set(clean, entry);
    }
    if (party === 'male') entry.male += 1;
    else entry.female += 1;
  }

  build(
    id: string,
    title: string,
    subtitle: string,
    groupingSource: Part1CrosstabTable['groupingSource']
  ): Part1CrosstabTable {
    const entries = Array.from(this.buckets.values())
      .filter((e) => e.alwaysShow || e.male > 0 || e.female > 0)
      .sort((a, b) => {
        if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
        const totA = a.male + a.female;
        const totB = b.male + b.female;
        if (totB !== totA) return totB - totA;
        return a.label.localeCompare(b.label);
      });

    const totalMale = entries.reduce((sum, e) => sum + e.male, 0);
    const totalFemale = entries.reduce((sum, e) => sum + e.female, 0);
    const grandTotal = totalMale + totalFemale;

    const rows: Part1CrosstabRow[] = entries.map((e) => {
      const total = e.male + e.female;
      return {
        label: e.label,
        male: e.male,
        female: e.female,
        total,
        percent: grandTotal > 0 ? Math.round((total / grandTotal) * 1000) / 10 : 0,
      };
    });

    return {
      id,
      title,
      subtitle,
      groupingSource,
      rows,
      totalMale,
      totalFemale,
      grandTotal,
    };
  }
}

function pct(count: number, base: number): number {
  if (base <= 0) return 0;
  return Math.round((count / base) * 1000) / 10;
}

function buildPart1ConsolidatedAnalytics(params: {
  qualifiedCouples: CoupleRecord[];
  sessions: PMOCSession[];
  sessionById: Map<string, PMOCSession>;
  muniById: Map<string, Municipality>;
  formFields?: FormQuestionField[];
  forms?: FormTemplate[];
}): {
  part1Counts: ConsolidatedIndicatorGroup[];
  part1Crosstabs: Part1CrosstabTable[];
} {
  const { qualifiedCouples, sessions, sessionById, muniById, formFields, forms } = params;
  const allMunicipalities = Array.from(muniById.values());

  const formByMuniId = new Map<string, FormTemplate>();
  for (const f of forms || []) {
    if (f.municipalityId && f.municipalityId !== 'all') {
      formByMuniId.set(f.municipalityId, f);
    }
  }
  const primaryFields =
    formFields && formFields.length > 0
      ? formFields
      : forms?.find((f) => f.municipalityId === 'all')?.fields || forms?.[0]?.fields || [];
  const primaryMap = resolvePart1Fields(primaryFields);

  const getFieldMapForCouple = (cp: CoupleRecord): ResolvedPart1FieldMap => {
    const muniForm = formByMuniId.get(cp.municipalityId);
    if (muniForm?.fields?.length) {
      return resolvePart1Fields(muniForm.fields);
    }
    return primaryMap;
  };

  // Determine grouping source flags from primary form fields
  const ageUseFormBuilder = Boolean(primaryMap.birthdate?.reportGrouping?.enabled);
  const incomeUseFormBuilder = Boolean(primaryMap.monthlyIncome?.reportGrouping?.enabled);
  const eduUseFormBuilder = Boolean(primaryMap.education?.reportGrouping?.enabled);
  const occUseFormBuilder = Boolean(primaryMap.occupation?.reportGrouping?.enabled);
  const relUseFormBuilder = Boolean(primaryMap.religion?.reportGrouping?.enabled);
  const curAddrUseFormBuilder = Boolean(primaryMap.currentAddress?.reportGrouping?.enabled);
  const planAddrUseFormBuilder = Boolean(primaryMap.plannedAddress?.reportGrouping?.enabled);
  const fpCurMethodUseFormBuilder = Boolean(primaryMap.fpCurrentMethod?.reportGrouping?.enabled);
  const fpIntMethodUseFormBuilder = Boolean(primaryMap.fpIntendedMethod?.reportGrouping?.enabled);

  // Accumulators for all Part 1 Male vs. Female Crosstabs
  const ageAcc = new CrosstabAccumulator();
  if (ageUseFormBuilder) {
    ageAcc.seed(getOrderedPresetLabels(primaryMap.birthdate?.reportGrouping), true);
  } else {
    ageAcc.seed(
      STANDARD_POPCOM_AGE_BRACKETS.filter((b) => b.alwaysShow).map((b) => b.label),
      true
    );
  }

  const civilAcc = new CrosstabAccumulator();
  civilAcc.seed(['Single', 'Widow/er', 'Divorced/Annulled'], true);

  const incomeAcc = new CrosstabAccumulator();
  if (incomeUseFormBuilder) {
    incomeAcc.seed(getOrderedPresetLabels(primaryMap.monthlyIncome?.reportGrouping), true);
  } else {
    incomeAcc.seed(STANDARD_POPCOM_INCOME_BRACKETS.map((b) => b.label), true);
  }

  const eduAcc = new CrosstabAccumulator();
  if (eduUseFormBuilder) {
    eduAcc.seed(getOrderedPresetLabels(primaryMap.education?.reportGrouping), true);
  } else {
    eduAcc.seed(STANDARD_EDUCATION_ORDER, true);
  }

  const occAcc = new CrosstabAccumulator();
  if (occUseFormBuilder) {
    occAcc.seed(getOrderedPresetLabels(primaryMap.occupation?.reportGrouping), true);
  }

  const relAcc = new CrosstabAccumulator();
  if (relUseFormBuilder) {
    relAcc.seed(getOrderedPresetLabels(primaryMap.religion?.reportGrouping), true);
  } else {
    relAcc.seed(['Roman Catholic', 'Protestant', 'Iglesia ni Cristo', 'Born Again', 'Aglipay', 'Islam', 'Other', 'No Religion'], false);
  }

  const natAcc = new CrosstabAccumulator();
  natAcc.seed(['Philippines (Filipino)', 'Foreign National'], true);

  const curAddrAcc = new CrosstabAccumulator();
  if (curAddrUseFormBuilder) {
    curAddrAcc.seed(getOrderedPresetLabels(primaryMap.currentAddress?.reportGrouping), true);
  } else {
    curAddrAcc.seed(
      ['Local Resident (Host LGU)', 'Other Iloilo Municipality', 'Iloilo City', 'Other PH Province / City', 'Abroad / Foreign'],
      true
    );
  }

  const urbanRuralAcc = new CrosstabAccumulator();
  urbanRuralAcc.seed(['Urban', 'Rural'], true);

  const planAddrAcc = new CrosstabAccumulator();
  if (planAddrUseFormBuilder) {
    planAddrAcc.seed(getOrderedPresetLabels(primaryMap.plannedAddress?.reportGrouping), true);
  } else {
    planAddrAcc.seed(
      ['Local Resident (Host LGU)', 'Other Iloilo Municipality', 'Iloilo City', 'Other PH Province / City', 'Abroad / Foreign'],
      true
    );
  }

  const desiredKidsAcc = new CrosstabAccumulator();
  desiredKidsAcc.seed(STANDARD_DESIRED_CHILDREN_ORDER, true);

  const fpCurMethodAcc = new CrosstabAccumulator();
  if (fpCurMethodUseFormBuilder) {
    fpCurMethodAcc.seed(getOrderedPresetLabels(primaryMap.fpCurrentMethod?.reportGrouping), true);
  }

  const fpIntMethodAcc = new CrosstabAccumulator();
  if (fpIntMethodUseFormBuilder) {
    fpIntMethodAcc.seed(getOrderedPresetLabels(primaryMap.fpIntendedMethod?.reportGrouping), true);
  }

  // Couple & Maternal Indicator Counters
  let weddingCivil = 0;
  let weddingChurch = 0;
  let weddingOther = 0;
  let livingInYes = 0;
  let livingInNo = 0;
  let couplesWithChildren = 0;
  let childrenFromCurrent = 0;
  let childrenFromPrevious = 0;
  let childrenFromBoth = 0;

  let bridePregnantYes = 0;
  let bridePregnantNo = 0;
  const expectingCounts = new Map<string, number>();

  let brideDontWantPregnancy = 0;
  let bridePostponePregnancy = 0;
  let brideAnytimeAfterMarriage = 0;

  let fpHeardMale = 0;
  let fpHeardFemale = 0;
  let fpUsingMale = 0;
  let fpUsingFemale = 0;
  let fpIntendMale = 0;
  let fpIntendFemale = 0;

  for (const cp of qualifiedCouples) {
    const fMap = getFieldMapForCouple(cp);
    const muniName = muniById.get(cp.municipalityId)?.name || null;
    const sess =
      (cp.scheduledSessionId ? sessionById.get(cp.scheduledSessionId) : undefined) ||
      sessions.find((s) => s.enrolledCoupleIds.includes(cp.id)) ||
      null;
    const refDate = sess?.date ? new Date(`${sess.date}T12:00:00`) : new Date();
    const ages = resolveCouplePartnerAges(cp, refDate);

    const gBag = cp.intake.groomAnswers || {};
    const bBag = cp.intake.brideAnswers || {};

    // Couple-level indicators
    const wedVal = getCoupleLevelAnswer(cp, fMap.weddingType).toLowerCase();
    if (wedVal.includes('civil')) weddingCivil += 1;
    else if (wedVal.includes('church')) weddingChurch += 1;
    else if (wedVal) weddingOther += 1;

    const livVal = getCoupleLevelAnswer(cp, fMap.livingTogether);
    if (isYesValue(livVal)) livingInYes += 1;
    else if (isNoValue(livVal)) livingInNo += 1;

    // Existing children (either partner answered Yes)
    const gHasKids = isYesValue(getAnswerString(gBag, fMap.hasChildren));
    const bHasKids = isYesValue(getAnswerString(bBag, fMap.hasChildren));
    if (gHasKids || bHasKids) {
      couplesWithChildren += 1;
      const gFrom = getAnswerString(gBag, fMap.childrenFromWhom).toLowerCase();
      const bFrom = getAnswerString(bBag, fMap.childrenFromWhom).toLowerCase();
      const combinedFrom = `${gFrom} ${bFrom}`;
      if (
        combinedFrom.includes('both') ||
        (combinedFrom.includes('current') && combinedFrom.includes('previous'))
      ) {
        childrenFromBoth += 1;
      } else if (combinedFrom.includes('previous')) {
        childrenFromPrevious += 1;
      } else if (combinedFrom.includes('current')) {
        childrenFromCurrent += 1;
      }
    }

    // Bride maternal indicators
    const pregVal = getAnswerString(bBag, fMap.currentlyPregnant);
    if (isYesValue(pregVal)) {
      bridePregnantYes += 1;
      const expVal = getAnswerString(bBag, fMap.whenExpecting);
      if (expVal) {
        expectingCounts.set(expVal, (expectingCounts.get(expVal) || 0) + 1);
      }
    } else if (isNoValue(pregVal)) {
      bridePregnantNo += 1;
    }

    const wantPregVal = getAnswerString(bBag, fMap.whenWantPregnant).toLowerCase();
    if (wantPregVal) {
      if (wantPregVal.includes("doesn't want") || wantPregVal.includes('does not want') || wantPregVal.includes('do not want') || wantPregVal.includes("don't want")) {
        brideDontWantPregnancy += 1;
      } else if (wantPregVal.includes('postpone')) {
        bridePostponePregnancy += 1;
      } else if (wantPregVal.includes('anytime')) {
        brideAnytimeAfterMarriage += 1;
      }
    }

    // Partner-level crosstab tallies (Male = Groom, Female = Bride)
    const partnerSpecs: Array<{
      party: 'male' | 'female';
      bag: Record<string, any>;
      age: number | null;
    }> = [
      { party: 'male', bag: gBag, age: ages.groomAge },
      { party: 'female', bag: bBag, age: ages.brideAge },
    ];

    for (const { party, bag, age } of partnerSpecs) {
      // 1. Age Group
      if (fMap.birthdate?.reportGrouping?.enabled) {
        const rawDob = getAnswerString(bag, fMap.birthdate);
        const bucket = rawDob
          ? resolveReportGroupedBucket(rawDob, fMap.birthdate, bag, muniName)
          : null;
        if (bucket) {
          ageAcc.add(party, bucket.label, bucket.orderIndex);
        } else {
          const std = classifyAgeStandard(age);
          ageAcc.add(party, std.label, std.orderIndex);
        }
      } else {
        const std = classifyAgeStandard(age);
        ageAcc.add(party, std.label, std.orderIndex);
      }

      // 2. Civil Status
      const civilRaw = getAnswerString(bag, fMap.civilStatus);
      const civilNorm = normalizeCivilStatus(civilRaw);
      const civilIdx =
        civilNorm === 'Single'
          ? 0
          : civilNorm === 'Widow/er'
          ? 1
          : civilNorm === 'Divorced/Annulled'
          ? 2
          : civilNorm === 'Not Recorded'
          ? 99
          : 50;
      civilAcc.add(party, civilNorm, civilIdx);

      // 3. Monthly Income Bracket
      const incRaw = getAnswerString(bag, fMap.monthlyIncome);
      if (fMap.monthlyIncome?.reportGrouping?.enabled) {
        if (!incRaw) {
          const blankLbl = (fMap.monthlyIncome.reportGrouping.blankLabel || 'No Income').trim();
          const blankIdx = getBlankBucketOrderIndex(fMap.monthlyIncome.reportGrouping);
          incomeAcc.add(party, blankLbl, blankIdx >= 0 ? blankIdx : 0);
        } else {
          const bucket = resolveReportGroupedBucket(incRaw, fMap.monthlyIncome, bag, muniName);
          if (bucket) {
            incomeAcc.add(party, bucket.label, bucket.orderIndex);
          } else {
            const std = classifyIncomeStandard(incRaw);
            incomeAcc.add(party, std.label, std.orderIndex);
          }
        }
      } else {
        const std = classifyIncomeStandard(incRaw);
        incomeAcc.add(party, std.label, std.orderIndex);
      }

      // 4. Highest Educational Attainment
      const eduRaw = getAnswerString(bag, fMap.education);
      if (fMap.education?.reportGrouping?.enabled && eduRaw) {
        const bucket = resolveReportGroupedBucket(eduRaw, fMap.education, bag, muniName);
        eduAcc.add(party, bucket?.label || eduRaw, bucket?.orderIndex ?? 50);
      } else if (!eduRaw) {
        eduAcc.add(party, 'Not Recorded', 99);
      } else {
        const stdIdx = STANDARD_EDUCATION_ORDER.findIndex(
          (s) => s.toLowerCase() === eduRaw.toLowerCase()
        );
        eduAcc.add(
          party,
          stdIdx >= 0 ? STANDARD_EDUCATION_ORDER[stdIdx] : eduRaw,
          stdIdx >= 0 ? stdIdx : 50
        );
      }

      // 5. Occupation / Employment Sector
      const occRaw = getAnswerString(bag, fMap.occupation);
      if (fMap.occupation?.reportGrouping?.enabled && occRaw) {
        const bucket = resolveReportGroupedBucket(occRaw, fMap.occupation, bag, muniName);
        occAcc.add(party, bucket?.label || occRaw, bucket?.orderIndex ?? 50);
      } else if (!occRaw) {
        occAcc.add(party, 'Not Recorded', 99);
      } else {
        const savedMeta =
          fMap.occupation && bag.__occupationMeta && typeof bag.__occupationMeta === 'object'
            ? bag.__occupationMeta[fMap.occupation.id]
            : undefined;
        const parsed = parseOccupationFromValue(occRaw, savedMeta, fMap.occupation?.guidedOptions);
        const sectorLabel = parsed?.sector?.trim() || occRaw.split('—')[0].trim() || occRaw;
        occAcc.add(party, sectorLabel, 20);
      }

      // 6. Religion
      const relRaw = getAnswerString(bag, fMap.religion);
      if (fMap.religion?.reportGrouping?.enabled && relRaw) {
        const bucket = resolveReportGroupedBucket(relRaw, fMap.religion, bag, muniName);
        relAcc.add(party, bucket?.label || relRaw, bucket?.orderIndex ?? 50);
      } else if (!relRaw) {
        relAcc.add(party, 'Not Recorded', 99);
      } else {
        const savedMeta =
          fMap.religion && bag.__religionMeta && typeof bag.__religionMeta === 'object'
            ? bag.__religionMeta[fMap.religion.id]
            : undefined;
        const parsed = parseReligionFromValue(relRaw, savedMeta, fMap.religion?.guidedOptions);
        const groupLabel = parsed?.group?.trim() || relRaw.split('—')[0].trim() || relRaw;
        relAcc.add(party, groupLabel, 20);
      }

      // 7. Nationality
      const natRaw = getAnswerString(bag, fMap.nationality);
      if (!natRaw) {
        natAcc.add(party, 'Not Recorded', 99);
      } else if (/philippines|filipino|pilipino/i.test(natRaw)) {
        natAcc.add(party, 'Philippines (Filipino)', 0);
      } else {
        natAcc.add(party, 'Foreign National', 1);
      }

      // 8. Current Residential Address + Automatic Urban vs. Rural Classification
      const curAddrRaw = getAnswerString(bag, fMap.currentAddress);
      if (fMap.currentAddress?.reportGrouping?.enabled && curAddrRaw) {
        const bucket = resolveReportGroupedBucket(curAddrRaw, fMap.currentAddress, bag, muniName);
        curAddrAcc.add(party, bucket?.label || curAddrRaw, bucket?.orderIndex ?? 50);
      } else {
        const std = classifyAddressStandard(curAddrRaw, fMap.currentAddress, bag, muniName);
        curAddrAcc.add(party, std.label, std.orderIndex);
      }

      const curAddrMeta =
        fMap.currentAddress && bag.__addressMeta && typeof bag.__addressMeta === 'object'
          ? bag.__addressMeta[fMap.currentAddress.id]
          : undefined;
      const urbanRuralClass = classifyAddressUrbanRural(curAddrRaw, curAddrMeta, allMunicipalities);
      if (urbanRuralClass === 'Urban') {
        urbanRuralAcc.add(party, 'Urban', 0);
      } else if (urbanRuralClass === 'Rural') {
        urbanRuralAcc.add(party, 'Rural', 1);
      }

      // 9. Address After Marriage
      const planAddrRaw = getAnswerString(bag, fMap.plannedAddress);
      if (fMap.plannedAddress?.reportGrouping?.enabled && planAddrRaw) {
        const bucket = resolveReportGroupedBucket(planAddrRaw, fMap.plannedAddress, bag, muniName);
        planAddrAcc.add(party, bucket?.label || planAddrRaw, bucket?.orderIndex ?? 50);
      } else {
        const std = classifyAddressStandard(planAddrRaw, fMap.plannedAddress, bag, muniName);
        planAddrAcc.add(party, std.label, std.orderIndex);
      }

      // 10. Desired Number of Children
      const desKidsRaw = getAnswerString(bag, fMap.desiredChildren);
      const desBucket = classifyDesiredChildren(desKidsRaw);
      desiredKidsAcc.add(party, desBucket.label, desBucket.orderIndex);

      // 11. Family Planning indicators + Current & Intended Methods
      if (isYesValue(getAnswerString(bag, fMap.fpHeard))) {
        if (party === 'male') fpHeardMale += 1;
        else fpHeardFemale += 1;
      }

      const usingFp = isYesValue(getAnswerString(bag, fMap.fpCurrentlyUsing));
      if (usingFp) {
        if (party === 'male') fpUsingMale += 1;
        else fpUsingFemale += 1;
        const mRaw = getAnswerString(bag, fMap.fpCurrentMethod);
        if (mRaw) {
          if (fMap.fpCurrentMethod?.reportGrouping?.enabled) {
            const bucket = resolveReportGroupedBucket(mRaw, fMap.fpCurrentMethod, bag, muniName);
            fpCurMethodAcc.add(party, bucket?.label || mRaw, bucket?.orderIndex ?? 50);
          } else {
            fpCurMethodAcc.add(party, mRaw, 20);
          }
        }
      }

      const intendFp = isYesValue(getAnswerString(bag, fMap.fpIntendToUse));
      if (intendFp) {
        if (party === 'male') fpIntendMale += 1;
        else fpIntendFemale += 1;
        const mRaw = getAnswerString(bag, fMap.fpIntendedMethod);
        if (mRaw) {
          if (fMap.fpIntendedMethod?.reportGrouping?.enabled) {
            const bucket = resolveReportGroupedBucket(mRaw, fMap.fpIntendedMethod, bag, muniName);
            fpIntMethodAcc.add(party, bucket?.label || mRaw, bucket?.orderIndex ?? 50);
          } else {
            fpIntMethodAcc.add(party, mRaw, 20);
          }
        }
      }
    }
  }

  const totalQualifiedCouples = qualifiedCouples.length;
  const totalQualifiedIndividuals = totalQualifiedCouples * 2;

  const expectingSubItems: ConsolidatedIndicatorItem[] = Array.from(expectingCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label, count], idx) => ({
      id: `preg_exp_${idx}`,
      label: `Expected Delivery: ${label}`,
      count,
      unit: 'Brides',
      percentOfBase: pct(count, bridePregnantYes || totalQualifiedCouples),
      baseLabel: bridePregnantYes > 0 ? 'of pregnant brides' : 'of brides',
      isSubItem: true,
    }));

  const part1Counts: ConsolidatedIndicatorGroup[] = [
    {
      id: 'couple_household',
      title: 'A. Couple Household & Marriage Profile',
      subtitle: 'Based on qualified completed / PMO-attended / certified couples within the reporting period',
      items: [
        {
          id: 'qualified_couples',
          label: 'Total Qualified Couples Covered (Completed / Certified)',
          count: totalQualifiedCouples,
          unit: 'Couples',
          percentOfBase: totalQualifiedCouples > 0 ? 100 : 0,
          baseLabel: 'base',
          highlight: true,
        },
        {
          id: 'wedding_civil',
          label: 'Type of Wedding — Civil Ceremony',
          count: weddingCivil,
          unit: 'Couples',
          percentOfBase: pct(weddingCivil, totalQualifiedCouples),
          baseLabel: 'of couples',
        },
        {
          id: 'wedding_church',
          label: 'Type of Wedding — Church Ceremony',
          count: weddingChurch,
          unit: 'Couples',
          percentOfBase: pct(weddingChurch, totalQualifiedCouples),
          baseLabel: 'of couples',
        },
        ...(weddingOther > 0
          ? [
              {
                id: 'wedding_other',
                label: 'Type of Wedding — Other / Specified',
                count: weddingOther,
                unit: 'Couples' as const,
                percentOfBase: pct(weddingOther, totalQualifiedCouples),
                baseLabel: 'of couples',
              },
            ]
          : []),
        {
          id: 'living_in_yes',
          label: 'Couples Currently Living-In (Cohabiting Prior to Marriage)',
          count: livingInYes,
          unit: 'Couples',
          percentOfBase: pct(livingInYes, totalQualifiedCouples),
          baseLabel: 'of couples',
          highlight: true,
        },
        {
          id: 'living_in_no',
          label: 'Couples Not Currently Living Together',
          count: livingInNo,
          unit: 'Couples',
          percentOfBase: pct(livingInNo, totalQualifiedCouples),
          baseLabel: 'of couples',
        },
        {
          id: 'couples_with_children',
          label: 'Couples with Existing Children (Prior to Marriage)',
          count: couplesWithChildren,
          unit: 'Couples',
          percentOfBase: pct(couplesWithChildren, totalQualifiedCouples),
          baseLabel: 'of couples',
          highlight: true,
        },
        {
          id: 'children_current_partner',
          label: 'Children from Current Partner',
          count: childrenFromCurrent,
          unit: 'Couples',
          percentOfBase: pct(childrenFromCurrent, totalQualifiedCouples),
          baseLabel: 'of couples',
          isSubItem: true,
        },
        {
          id: 'children_previous_partner',
          label: 'Children from Previous Partner/s',
          count: childrenFromPrevious,
          unit: 'Couples',
          percentOfBase: pct(childrenFromPrevious, totalQualifiedCouples),
          baseLabel: 'of couples',
          isSubItem: true,
        },
        {
          id: 'children_both_partners',
          label: 'Children from Both Current & Previous Partner/s',
          count: childrenFromBoth,
          unit: 'Couples',
          percentOfBase: pct(childrenFromBoth, totalQualifiedCouples),
          baseLabel: 'of couples',
          isSubItem: true,
        },
      ],
    },
    {
      id: 'maternal_pregnancy',
      title: 'B. Maternal Status & Fertility Intentions (Brides / Women)',
      subtitle: 'Bride-specific reproductive health & pregnancy intention counts',
      items: [
        {
          id: 'bride_pregnant_yes',
          label: 'Women / Brides Currently Pregnant at Time of Application',
          count: bridePregnantYes,
          unit: 'Brides',
          percentOfBase: pct(bridePregnantYes, totalQualifiedCouples),
          baseLabel: 'of brides',
          highlight: true,
        },
        ...expectingSubItems,
        {
          id: 'bride_pregnant_no',
          label: 'Women / Brides Not Currently Pregnant',
          count: bridePregnantNo,
          unit: 'Brides',
          percentOfBase: pct(bridePregnantNo, totalQualifiedCouples),
          baseLabel: 'of brides',
        },
        {
          id: 'bride_dont_want_pregnancy',
          label: 'Women / Brides Who Do NOT Want to Get Pregnant',
          count: brideDontWantPregnancy,
          unit: 'Brides',
          percentOfBase: pct(brideDontWantPregnancy, totalQualifiedCouples),
          baseLabel: 'of brides',
          highlight: true,
        },
        {
          id: 'bride_postpone_pregnancy',
          label: 'Women / Brides Who Want to Postpone Pregnancy (1 or More Years)',
          count: bridePostponePregnancy,
          unit: 'Brides',
          percentOfBase: pct(bridePostponePregnancy, totalQualifiedCouples),
          baseLabel: 'of brides',
        },
        {
          id: 'bride_anytime_pregnancy',
          label: 'Women / Brides Who Want Pregnancy Anytime After Marriage',
          count: brideAnytimeAfterMarriage,
          unit: 'Brides',
          percentOfBase: pct(brideAnytimeAfterMarriage, totalQualifiedCouples),
          baseLabel: 'of brides',
        },
      ],
    },
    {
      id: 'family_planning',
      title: 'C. Family Planning Awareness, Current Use & Intention',
      subtitle: 'Individual counts across Male (Groom) and Female (Bride) applicants',
      items: [
        {
          id: 'fp_heard',
          label: 'Applicants Who Have Heard of Family Planning',
          count: fpHeardMale + fpHeardFemale,
          maleCount: fpHeardMale,
          femaleCount: fpHeardFemale,
          unit: 'Individuals',
          percentOfBase: pct(fpHeardMale + fpHeardFemale, totalQualifiedIndividuals),
          baseLabel: 'of individuals',
        },
        {
          id: 'fp_using',
          label: 'Applicants Currently Using a Family Planning Method',
          count: fpUsingMale + fpUsingFemale,
          maleCount: fpUsingMale,
          femaleCount: fpUsingFemale,
          unit: 'Individuals',
          percentOfBase: pct(fpUsingMale + fpUsingFemale, totalQualifiedIndividuals),
          baseLabel: 'of individuals',
          highlight: true,
        },
        {
          id: 'fp_intend',
          label: 'Applicants Intending to Use a Family Planning Method',
          count: fpIntendMale + fpIntendFemale,
          maleCount: fpIntendMale,
          femaleCount: fpIntendFemale,
          unit: 'Individuals',
          percentOfBase: pct(fpIntendMale + fpIntendFemale, totalQualifiedIndividuals),
          baseLabel: 'of individuals',
          highlight: true,
        },
      ],
    },
  ];

  const part1Crosstabs: Part1CrosstabTable[] = [
    ageAcc.build(
      'age_group',
      '1. Age Distribution (Male vs. Female)',
      ageUseFormBuilder
        ? 'Grouped using Form Builder age brackets'
        : 'Standard PPO / POPCOM 5-year demographic age brackets',
      ageUseFormBuilder ? 'form_builder' : 'standard_popcom'
    ),
    civilAcc.build(
      'civil_status',
      '2. Civil Status (Male vs. Female)',
      'Single, Widow/er, and Divorced/Annulled distribution',
      'standard_popcom'
    ),
    incomeAcc.build(
      'monthly_income',
      '3. Estimated Monthly Income Bracket (Male vs. Female)',
      incomeUseFormBuilder
        ? 'Grouped using Form Builder income brackets'
        : 'Standard PPO / POPCOM monthly income brackets (PHP)',
      incomeUseFormBuilder ? 'form_builder' : 'standard_popcom'
    ),
    eduAcc.build(
      'education',
      '4. Highest Educational Attainment (Male vs. Female)',
      eduUseFormBuilder
        ? 'Grouped using Form Builder education rules'
        : 'Standard educational attainment levels',
      eduUseFormBuilder ? 'form_builder' : 'raw_options'
    ),
    occAcc.build(
      'occupation',
      '5. Occupation / Employment Sector (Male vs. Female)',
      occUseFormBuilder
        ? 'Grouped using Form Builder employment rules'
        : 'Employment sector breakdown from Part 1 intake',
      occUseFormBuilder ? 'form_builder' : 'raw_options'
    ),
    relAcc.build(
      'religion',
      '6. Religion / Faith Affiliation (Male vs. Female)',
      relUseFormBuilder
        ? 'Grouped using Form Builder religion rules'
        : 'Canonical religious affiliation groups',
      relUseFormBuilder ? 'form_builder' : 'raw_options'
    ),
    natAcc.build(
      'nationality',
      '7. Country of Nationality (Male vs. Female)',
      'Filipino vs. Foreign national applicants',
      'standard_popcom'
    ),
    curAddrAcc.build(
      'current_address',
      '8. Current Residential Address (Male vs. Female)',
      curAddrUseFormBuilder
        ? 'Grouped using Form Builder address scope rules'
        : 'Residency classification relative to host municipality',
      curAddrUseFormBuilder ? 'form_builder' : 'standard_popcom'
    ),
    urbanRuralAcc.build(
      'urban_rural',
      '8B. Place of Residence — Urban vs. Rural (Male vs. Female)',
      'Auto-classified from Current Address (PSA defaults + LGU barangay overrides; Cities & Abroad = Urban, Other Provinces = Rural)',
      'standard_popcom'
    ),
    planAddrAcc.build(
      'planned_address',
      '9. Planned Address After Marriage (Male vs. Female)',
      planAddrUseFormBuilder
        ? 'Grouped using Form Builder address scope rules'
        : 'Planned post-marriage residency classification',
      planAddrUseFormBuilder ? 'form_builder' : 'standard_popcom'
    ),
    desiredKidsAcc.build(
      'desired_children',
      '10. Desired Number of Children (Male vs. Female)',
      'Target family size reported in Part 1',
      'standard_popcom'
    ),
    fpCurMethodAcc.build(
      'fp_current_method',
      '11. Family Planning — Current Method Used (Male vs. Female)',
      fpCurMethodUseFormBuilder
        ? 'Grouped using Form Builder FP method categories (among current users)'
        : 'Specific methods reported by current FP users',
      fpCurMethodUseFormBuilder ? 'form_builder' : 'raw_options'
    ),
    fpIntMethodAcc.build(
      'fp_intended_method',
      '12. Family Planning — Intended Method to Use (Male vs. Female)',
      fpIntMethodUseFormBuilder
        ? 'Grouped using Form Builder FP method categories (among intenders)'
        : 'Specific methods reported by FP intenders',
      fpIntMethodUseFormBuilder ? 'form_builder' : 'raw_options'
    ),
  ];

  return { part1Counts, part1Crosstabs };
}

export function buildOfficialPMOCReport(params: {
  municipalities: Municipality[];
  allMunicipalities: Municipality[];
  couples: CoupleRecord[];
  sessions: PMOCSession[];
  counselors: Counselor[];
  counselorLendings: CounselorLendingRecord[];
  startDateIso: string;
  endDateIso: string;
  periodLabel: string;
  periodMode?: ReportPeriodMode;
  scopeLevel: 'Municipality' | 'District' | 'Province';
  scopeTitle: string;
  preparedByName: string;
  preparedByRole: string;
  isSandboxMode: boolean;
  formFields?: FormQuestionField[];
  forms?: FormTemplate[];
}): OfficialPMOCReportData {
  const {
    municipalities,
    allMunicipalities,
    couples,
    sessions,
    counselors,
    counselorLendings,
    startDateIso,
    endDateIso,
    periodLabel,
    periodMode = 'monthly',
    scopeLevel,
    scopeTitle,
    preparedByName,
    preparedByRole,
    isSandboxMode,
    formFields,
    forms,
  } = params;

  const scopedMuniIds = new Set(municipalities.map((m) => m.id));
  const muniById = new Map(allMunicipalities.map((m) => [m.id, m]));
  const sessionById = new Map(sessions.map((s) => [s.id, s]));

  // Approved, non-cancelled sessions in scope within the reporting date range
  const periodSessions = sessions.filter(
    (s) =>
      scopedMuniIds.has(s.municipalityId) &&
      !s.pendingApproval &&
      s.status !== 'Cancelled' &&
      isDateWithinRange(s.date, startDateIso, endDateIso)
  );

  // Couples in scope
  const scopedCouplesAll = couples.filter((c) => scopedMuniIds.has(c.municipalityId));

  // Period pipeline couples (registered, scheduled, or certified in range)
  const periodCouples = scopedCouplesAll.filter((c) => {
    const regDate = toIsoDateOnly(c.createdAt);
    if (isDateWithinRange(regDate, startDateIso, endDateIso)) return true;

    const sess =
      (c.scheduledSessionId ? sessionById.get(c.scheduledSessionId) : undefined) ||
      sessions.find((s) => s.enrolledCoupleIds.includes(c.id)) ||
      null;
    if (sess && isDateWithinRange(sess.date, startDateIso, endDateIso)) return true;

    if (isCoupleQualifiedForPeriod(c, sess, startDateIso, endDateIso)) return true;
    return false;
  });

  // Qualified completed / certified / PMO-attended couples in period (strictly used for Part 1 Consolidated Crosstabs & Counts)
  const qualifiedCouples: CoupleRecord[] = [];
  const qualifiedIdSet = new Set<string>();
  for (const c of scopedCouplesAll) {
    const sess =
      (c.scheduledSessionId ? sessionById.get(c.scheduledSessionId) : undefined) ||
      sessions.find((s) => s.enrolledCoupleIds.includes(c.id)) ||
      null;
    if (isCoupleQualifiedForPeriod(c, sess, startDateIso, endDateIso)) {
      qualifiedCouples.push(c);
      qualifiedIdSet.add(c.id);
    }
  }

  // Statutory age bracket counters (based on qualifiedCouples for consistency with consolidated counts)
  const brackets = [
    { key: '18-20', label: '18 – 20 years old', legalBasis: 'Parental Consent + Mandatory PMC', groomCount: 0, brideCount: 0 },
    { key: '21-24', label: '21 – 24 years old', legalBasis: 'Parental Advice + Mandatory PMC', groomCount: 0, brideCount: 0 },
    { key: '25', label: '25 years old', legalBasis: 'Mandatory Afternoon Counseling (PMC)', groomCount: 0, brideCount: 0 },
    { key: '26+', label: '26 years old & above', legalBasis: 'Standard Morning Orientation (PMO)', groomCount: 0, brideCount: 0 },
    { key: 'unknown', label: 'Age Not Yet Recorded', legalBasis: 'Pending Part 1 Birth Date', groomCount: 0, brideCount: 0 },
  ];

  const tallyAge = (age: number | null, party: 'groom' | 'bride') => {
    let idx = 4;
    if (age !== null) {
      if (age <= 20) idx = 0;
      else if (age <= 24) idx = 1;
      else if (age === 25) idx = 2;
      else idx = 3;
    }
    if (party === 'groom') brackets[idx].groomCount += 1;
    else brackets[idx].brideCount += 1;
  };

  let part1Completed = 0;
  let part2Completed = 0;
  let conflictsPending = 0;
  let scheduledCouples = 0;
  let pmoAttended = 0;
  let mandatoryCounselingCouples = 0;
  let voluntaryCounselingCouples = 0;
  let pmcAttended = 0;
  let pmoCertsIssued = 0;
  let pmoCertsReleased = 0;
  let pmcCertsIssued = 0;
  let pmcCertsReleased = 0;

  const muniStatsMap = new Map<string, MunicipalityReportRow>();
  for (const m of municipalities) {
    muniStatsMap.set(m.id, {
      municipalityId: m.id,
      municipalityName: m.name,
      district: m.district,
      registeredCouples: 0,
      qualifiedCouples: 0,
      part2Completed: 0,
      sessionsHeld: 0,
      pmoAttended: 0,
      mandatoryPmc: 0,
      pmcAttended: 0,
      pmoCertsReleased: 0,
      pmcCertsReleased: 0,
      activeCounselors: counselors.filter((c) => c.municipalityId === m.id && c.status === 'Active')
        .length,
    });
  }

  for (const s of periodSessions) {
    const row = muniStatsMap.get(s.municipalityId);
    if (row) row.sessionsHeld += 1;
  }

  const coupleRows: CoupleRegisterRow[] = [];

  for (const cp of periodCouples) {
    const mRow = muniStatsMap.get(cp.municipalityId);
    const muni = muniById.get(cp.municipalityId);
    const sess =
      (cp.scheduledSessionId ? sessionById.get(cp.scheduledSessionId) : undefined) ||
      sessions.find((s) => s.enrolledCoupleIds.includes(cp.id)) ||
      null;
    const refDate = sess?.date ? new Date(`${sess.date}T12:00:00`) : new Date();
    const ages = resolveCouplePartnerAges(cp, refDate);
    const isQualified = qualifiedIdSet.has(cp.id);

    if (isQualified) {
      tallyAge(ages.groomAge, 'groom');
      tallyAge(ages.brideAge, 'bride');
    }

    const p1Done = Boolean(cp.intake.groomSubmittedAt && cp.intake.brideSubmittedAt);
    const p2Done = isCouplePart2Completed(cp);
    const isConflict = cp.status === 'Conflict Detected';
    const isScheduled = Boolean(sess);
    const att = cp.intake.sessionAttendance;
    const isPmoAttended = Boolean(att?.orientationAttended);
    const isMandatoryPmc = isMandatoryCounselingCouple(cp, refDate);
    const isVoluntaryPmc = !isMandatoryPmc && Boolean(att?.counselingAssigned || att?.counselingAttended);
    const isPmcAttended = Boolean(att?.counselingAttended);

    const pmoCert = getActiveCert(cp, 'orientation');
    const pmcCert = getActiveCert(cp, 'counseling');

    if (p1Done) part1Completed += 1;
    if (p2Done) part2Completed += 1;
    if (isConflict) conflictsPending += 1;
    if (isScheduled) scheduledCouples += 1;
    if (isPmoAttended) pmoAttended += 1;
    if (isMandatoryPmc) mandatoryCounselingCouples += 1;
    if (isVoluntaryPmc) voluntaryCounselingCouples += 1;
    if (isPmcAttended) pmcAttended += 1;
    if (pmoCert) pmoCertsIssued += 1;
    if (pmoCert?.printedAt) pmoCertsReleased += 1;
    if (pmcCert) pmcCertsIssued += 1;
    if (pmcCert?.printedAt) pmcCertsReleased += 1;

    if (mRow) {
      mRow.registeredCouples += 1;
      if (isQualified) mRow.qualifiedCouples += 1;
      if (p2Done) mRow.part2Completed += 1;
      if (isPmoAttended) mRow.pmoAttended += 1;
      if (isMandatoryPmc) mRow.mandatoryPmc += 1;
      if (isPmcAttended) mRow.pmcAttended += 1;
      if (pmoCert?.printedAt) mRow.pmoCertsReleased += 1;
      if (pmcCert?.printedAt) mRow.pmcCertsReleased += 1;
    }

    coupleRows.push({
      registrationNo: cp.registrationNo,
      registeredDate: toIsoDateOnly(cp.createdAt),
      municipalityName: muni?.name || 'Unknown LGU',
      district: muni?.district || '—',
      groomName: cp.groomLabel,
      groomAge: ages.groomAge !== null ? String(ages.groomAge) : '—',
      brideName: cp.brideLabel,
      brideAge: ages.brideAge !== null ? String(ages.brideAge) : '—',
      status: cp.status,
      sessionCode: sess?.sessionCode || 'Unscheduled',
      sessionDate: sess?.date || '—',
      pmoAttended: isPmoAttended ? 'Yes' : 'No',
      pmcCategory: isMandatoryPmc
        ? 'Mandatory (<=25)'
        : isVoluntaryPmc
        ? 'Moved / Voluntary'
        : 'Not Required',
      pmcAttended: isPmcAttended ? 'Yes' : 'No',
      pmoCertControlNo: pmoCert?.controlNumber || '—',
      pmoReleasedDate: pmoCert?.printedAt ? toIsoDateOnly(pmoCert.printedAt) : '—',
      pmcCertControlNo: pmcCert?.controlNumber || '—',
      pmcReleasedDate: pmcCert?.printedAt ? toIsoDateOnly(pmcCert.printedAt) : '—',
      qualifiedForConsolidated: isQualified,
    });
  }

  coupleRows.sort((a, b) => {
    if (a.municipalityName !== b.municipalityName) {
      return a.municipalityName.localeCompare(b.municipalityName);
    }
    return b.registeredDate.localeCompare(a.registeredDate);
  });

  // Build Part 1 Consolidated Crosstabs & Couple/Maternal Indicator Counts
  const { part1Counts, part1Crosstabs } = buildPart1ConsolidatedAnalytics({
    qualifiedCouples,
    sessions,
    sessionById,
    muniById,
    formFields,
    forms,
  });

  // Counselor workload across periodSessions (including cross-LGU counselors serving in scope)
  const counselorStatsMap = new Map<
    string,
    { pmo: number; pmc: number; totalSet: Set<string>; crossLguSet: Set<string> }
  >();

  const ensureStat = (cid: string) => {
    let st = counselorStatsMap.get(cid);
    if (!st) {
      st = { pmo: 0, pmc: 0, totalSet: new Set(), crossLguSet: new Set() };
      counselorStatsMap.set(cid, st);
    }
    return st;
  };

  for (const s of periodSessions) {
    const team = resolveSessionTeamCounselorsLocal(s, counselors);
    for (const c of team.orientation) {
      const st = ensureStat(c.id);
      st.pmo += 1;
      st.totalSet.add(s.id);
      if (c.municipalityId !== s.municipalityId) st.crossLguSet.add(s.id);
    }
    for (const c of team.counseling) {
      const st = ensureStat(c.id);
      st.pmc += 1;
      st.totalSet.add(s.id);
      if (c.municipalityId !== s.municipalityId) st.crossLguSet.add(s.id);
    }
  }

  const lentMapByCounselor = new Map<string, string[]>();
  for (const l of counselorLendings) {
    const targetName = muniById.get(l.toMunicipalityId)?.name;
    if (!targetName) continue;
    const arr = lentMapByCounselor.get(l.counselorId) || [];
    if (!arr.includes(targetName)) arr.push(targetName);
    lentMapByCounselor.set(l.counselorId, arr);
  }

  const relevantCounselors = counselors.filter(
    (c) =>
      (scopedMuniIds.has(c.municipalityId) && c.status === 'Active') ||
      counselorStatsMap.has(c.id) ||
      counselorLendings.some((l) => l.counselorId === c.id && scopedMuniIds.has(l.toMunicipalityId))
  );

  const counselorRows: CounselorWorkloadRow[] = relevantCounselors
    .map((c) => {
      const st = counselorStatsMap.get(c.id);
      const homeMuni = muniById.get(c.municipalityId);
      const lentTargets = lentMapByCounselor.get(c.id) || [];
      return {
        counselorId: c.id,
        name: c.name,
        homeMunicipalityName: homeMuni?.name || 'Unknown LGU',
        department: c.department,
        accreditationNumber: c.accreditationNumber || '—',
        accreditationLevel: c.accreditationLevel,
        pmoSessions: st?.pmo || 0,
        pmcSessions: st?.pmc || 0,
        totalSessions: st?.totalSet.size || 0,
        crossLguSessions: st?.crossLguSet.size || 0,
        lentToMunicipalities: lentTargets.length > 0 ? lentTargets.join(', ') : '—',
      };
    })
    .sort((a, b) => {
      if (b.totalSessions !== a.totalSessions) return b.totalSessions - a.totalSessions;
      return a.name.localeCompare(b.name);
    });

  const conductingCounselorNames = counselorRows
    .filter((c) => c.totalSessions > 0)
    .map((c) => c.name);

  const municipalityRows = Array.from(muniStatsMap.values()).sort((a, b) => {
    if (a.district !== b.district) return a.district.localeCompare(b.district);
    return a.municipalityName.localeCompare(b.municipalityName);
  });

  const activeCounselorsCount = counselors.filter(
    (c) => scopedMuniIds.has(c.municipalityId) && c.status === 'Active'
  ).length;

  return {
    periodMode,
    periodLabel,
    startDateIso,
    endDateIso,
    scopeLevel,
    scopeTitle,
    generatedAtIso: new Date().toISOString(),
    preparedByName,
    preparedByRole,
    isSandboxMode,
    conductingCounselorNames,
    summary: {
      totalCouplesRegistered: periodCouples.length,
      qualifiedCouples: qualifiedCouples.length,
      qualifiedIndividuals: qualifiedCouples.length * 2,
      part1Completed,
      part2Completed,
      conflictsPending,
      scheduledCouples,
      pmoAttended,
      mandatoryCounselingCouples,
      voluntaryCounselingCouples,
      pmcAttended,
      pmoCertsIssued,
      pmoCertsReleased,
      pmcCertsIssued,
      pmcCertsReleased,
      sessionsConducted: periodSessions.length,
      activeCounselorsCount,
      conductingCounselorsCount: conductingCounselorNames.length,
    },
    ageBrackets: brackets.map((b) => ({
      label: b.label,
      legalBasis: b.legalBasis,
      groomCount: b.groomCount,
      brideCount: b.brideCount,
      totalIndividuals: b.groomCount + b.brideCount,
    })),
    part1Counts,
    part1Crosstabs,
    municipalityRows,
    counselorRows,
    coupleRows,
    qualifiedCoupleRecords: qualifiedCouples,
    part1Fields: (
      formFields ||
      forms?.find((f) => f.municipalityId === 'all')?.fields ||
      forms?.[0]?.fields ||
      []
    ).filter((f) => !f.stage || f.stage === 'part1_pre_intake'),
  };
}

// ============================================================================
// FORMULA-INJECTION SAFE CSV + SPEC-COMPLIANT MULTI-SHEET OOXML (.XLSX) WRITER
// ============================================================================

function neutralizeSpreadsheetCell(val: string | number): string | number {
  if (typeof val === 'number') return val;
  const s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function escapeCsvField(val: string | number): string {
  const safe = String(neutralizeSpreadsheetCell(val));
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function sanitizeFilenameSegment(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

export function downloadCsvRows(
  headers: string[],
  rows: (string | number)[][],
  filename: string
): void {
  const lines = [
    headers.map(escapeCsvField).join(','),
    ...rows.map((r) => r.map(escapeCsvField).join(',')),
  ];
  const csvText = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, filename);
}

export function downloadConsolidatedSummaryCsv(
  report: OfficialPMOCReportData,
  fileSlug: string
): void {
  const headers = ['Section', 'Category / Indicator', 'Male (Groom)', 'Female (Bride)', 'Total / Count', 'Share (%)'];
  const rows: (string | number)[][] = [
    ['Report Metadata', 'Coverage Scope', `${report.scopeLevel}: ${report.scopeTitle}`, '', '', ''],
    ['Report Metadata', 'Reporting Period', report.periodLabel, `${formatDateMmDdYyyy(report.startDateIso)} to ${formatDateMmDdYyyy(report.endDateIso)}`, '', ''],
    [
      'Report Metadata',
      'Conducting Counselors',
      report.conductingCounselorNames.length > 0
        ? report.conductingCounselorNames.join('; ')
        : 'None recorded in period',
      '',
      report.conductingCounselorNames.length,
      '',
    ],
    ['Report Metadata', 'Prepared By', `${report.preparedByName} (${report.preparedByRole})`, '', '', ''],
  ];

  for (const grp of report.part1Counts) {
    for (const item of grp.items) {
      rows.push([
        grp.title,
        item.isSubItem ? `  - ${item.label}` : item.label,
        item.maleCount !== undefined ? item.maleCount : '—',
        item.femaleCount !== undefined ? item.femaleCount : '—',
        item.count,
        `${item.percentOfBase}%`,
      ]);
    }
  }

  for (const table of report.part1Crosstabs) {
    for (const r of table.rows) {
      rows.push([table.title, r.label, r.male, r.female, r.total, `${r.percent}%`]);
    }
    rows.push([table.title, 'TOTAL', table.totalMale, table.totalFemale, table.grandTotal, '100%']);
  }

  const scopeSlug = sanitizeFilenameSegment(report.scopeTitle);
  downloadCsvRows(headers, rows, `iUPOD_Consolidated_PMOC_Report_${scopeSlug}_${fileSlug}.csv`);
}

export function downloadOfficialReportCsv(
  report: OfficialPMOCReportData,
  fileSlug: string
): void {
  const headers = [
    'Registration No.',
    'Registered Date',
    'Municipality',
    'District',
    'Groom Name',
    'Groom Age',
    'Bride Name',
    'Bride Age',
    'Case Status',
    'Qualified (Consolidated)',
    'PMOC Session Code',
    'Session Date',
    'PMO Attended',
    'Afternoon PMC Track',
    'PMC Attended',
    'PMO Cert Control No.',
    'PMO Released Date',
    'PMC Cert Control No.',
    'PMC Released Date',
  ];
  const rows = report.coupleRows.map((r) => [
    r.registrationNo,
    r.registeredDate,
    r.municipalityName,
    r.district,
    r.groomName,
    r.groomAge,
    r.brideName,
    r.brideAge,
    r.status,
    r.qualifiedForConsolidated ? 'Yes' : 'No',
    r.sessionCode,
    r.sessionDate,
    r.pmoAttended,
    r.pmcCategory,
    r.pmcAttended,
    r.pmoCertControlNo,
    r.pmoReleasedDate,
    r.pmcCertControlNo,
    r.pmcReleasedDate,
  ]);
  const scopeSlug = sanitizeFilenameSegment(report.scopeTitle);
  downloadCsvRows(headers, rows, `iUPOD_PMOC_Register_${scopeSlug}_${fileSlug}.csv`);
}

// --- Minimal spec-compliant OOXML (.xlsx) multi-sheet generator (zero warnings) ---

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colIndexToLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export interface XlsxSheetSpec {
  name: string;
  rows: { cells: (string | number)[]; style?: 'title' | 'header' | 'total' | 'normal' }[];
  colWidths?: number[];
}

function buildWorksheetXml(sheet: XlsxSheetSpec): string {
  const colsXml = sheet.colWidths?.length
    ? `<cols>${sheet.colWidths
        .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
        .join('')}</cols>`
    : '';

  const styleIndexMap: Record<NonNullable<XlsxSheetSpec['rows'][number]['style']>, number> = {
    normal: 0,
    title: 1,
    header: 2,
    total: 3,
  };

  const rowsXml = sheet.rows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const sIdx = styleIndexMap[row.style || 'normal'];
      const cellsXml = row.cells
        .map((rawVal, cIdx) => {
          const ref = `${colIndexToLetter(cIdx)}${rNum}`;
          const safe = neutralizeSpreadsheetCell(rawVal);
          if (typeof safe === 'number' && Number.isFinite(safe)) {
            return `<c r="${ref}" s="${sIdx}"><v>${safe}</v></c>`;
          }
          const txt = escapeXml(String(safe));
          return `<c r="${ref}" s="${sIdx}" t="inlineStr"><is><t>${txt}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    colsXml +
    `<sheetData>${rowsXml}</sheetData>` +
    `</worksheet>`
  );
}

// CRC-32 table for ZIP archive assembly (STORE method)
const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBytes(entries: { path: string; content: string }[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const dataBytes = encoder.encode(entry.content);
    const checksum = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLength);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

export function createXlsxBlob(sheets: XlsxSheetSpec[]): Blob {
  const safeSheets = sheets.map((s, idx) => ({
    ...s,
    name:
      s.name
        .replace(/[\\/*?:[\]]/g, ' ')
        .trim()
        .slice(0, 31) || `Sheet${idx + 1}`,
  }));

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    safeSheets
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      )
      .join('') +
    `</Types>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets>` +
    safeSheets
      .map(
        (s, i) =>
          `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
      )
      .join('') +
    `</sheets></workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    safeSheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
      )
      .join('') +
    `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  // 4 clean styles: 0=Normal, 1=Title bold 13pt, 2=Header bold slate fill, 3=Totals bold soft fill
  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="4">` +
    `<font><sz val="10"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="13"/><color rgb="FF0F172A"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="4">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/><bgColor indexed="64"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="2">` +
    `<border><left/><right/><top/><bottom/><diagonal/></border>` +
    `<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>` +
    `</borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="4">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0"/>` +
    `<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0"/>` +
    `</cellXfs>` +
    `</styleSheet>`;

  const entries: { path: string; content: string }[] = [
    { path: '[Content_Types].xml', content: contentTypesXml },
    { path: '_rels/.rels', content: rootRelsXml },
    { path: 'xl/workbook.xml', content: workbookXml },
    { path: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { path: 'xl/styles.xml', content: stylesXml },
    ...safeSheets.map((s, i) => ({
      path: `xl/worksheets/sheet${i + 1}.xml`,
      content: buildWorksheetXml(s),
    })),
  ];

  const zipBytes = buildZipBytes(entries);
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  return new Blob([copy], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function downloadOfficialReportXlsx(
  report: OfficialPMOCReportData,
  fileSlug: string
): void {
  const s = report.summary;
  const totalGrooms = report.ageBrackets.reduce((acc, r) => acc + r.groomCount, 0);
  const totalBrides = report.ageBrackets.reduce((acc, r) => acc + r.brideCount, 0);

  const summaryRows: XlsxSheetSpec['rows'] = [
    { cells: ['REPUBLIC OF THE PHILIPPINES — PROVINCE OF ILOILO'], style: 'title' },
    {
      cells: ['CONSOLIDATED PRE-MARRIAGE ORIENTATION & COUNSELING (PMOC) REPORT'],
      style: 'title',
    },
    {
      cells: [
        'Coverage Scope',
        `${report.scopeLevel}: ${report.scopeTitle}`,
        'Reporting Period',
        report.periodLabel,
      ],
    },
    {
      cells: [
        'Date Range',
        `${formatDateMmDdYyyy(report.startDateIso)} to ${formatDateMmDdYyyy(report.endDateIso)}`,
        'Data Environment',
        report.isSandboxMode ? 'SANDBOX (Practice Data)' : 'OFFICIAL LIVE',
      ],
    },
    {
      cells: [
        'Conducting Counselors',
        report.conductingCounselorNames.length > 0
          ? report.conductingCounselorNames.join(', ')
          : 'No sessions recorded in period',
        'Prepared By',
        `${report.preparedByName} (${report.preparedByRole})`,
      ],
    },
    { cells: [] },
    { cells: ['EXECUTIVE PMOC ACCOMPLISHMENT INDICATOR', 'COUNT', 'NOTES / BENCHMARK', ''], style: 'header' },
    { cells: ['Qualified Couples (Completed / Certified in Period)', s.qualifiedCouples, 'Base for Part 1 Consolidated Crosstabs & Counts', ''] },
    { cells: ['Qualified Individual Clients Served', s.qualifiedIndividuals, 'Grooms + Brides (2 per qualified couple)', ''] },
    { cells: ['Total Couples Registered in Period', s.totalCouplesRegistered, 'Pipeline registrations in range', ''] },
    { cells: ['Part 1 Profile Completed (Both Partners)', s.part1Completed, 'Matched partner records', ''] },
    { cells: ['Part 2 Intake Completed', s.part2Completed, 'Ready for PMOC scheduling', ''] },
    { cells: ['Active PMOC Sessions Conducted', s.sessionsConducted, 'Approved, non-cancelled schedules', ''] },
    { cells: ['Morning Orientation (PMO) Attended', s.pmoAttended, 'Verified session attendance', ''] },
    { cells: ['Mandatory Counseling Couples (<=25 yrs)', s.mandatoryCounselingCouples, 'Auto-assigned Afternoon PMC', ''] },
    { cells: ['Voluntary / Encoder-Moved PMC Couples', s.voluntaryCounselingCouples, 'Added to Afternoon PMC', ''] },
    { cells: ['Afternoon Counseling (PMC) Attended', s.pmcAttended, 'Verified afternoon attendance', ''] },
    { cells: ['PMO Certificates Issued / Released', `${s.pmoCertsIssued} / ${s.pmoCertsReleased}`, 'Issued / Printed & Released', ''] },
    { cells: ['PMC Certificates Issued / Released', `${s.pmcCertsIssued} / ${s.pmcCertsReleased}`, 'Issued / Printed & Released', ''] },
    { cells: ['Conducting / Active Accredited Counselors', `${s.conductingCounselorsCount} / ${s.activeCounselorsCount}`, 'Conducted in period / Active roster', ''] },
    { cells: [] },
    { cells: ['KEY PART 1 COUPLE & MATERNAL INDICATOR COUNTS', 'COUNT', 'SHARE (%)', 'BREAKDOWN / UNIT'], style: 'header' },
  ];

  for (const grp of report.part1Counts) {
    summaryRows.push({ cells: [grp.title, '', '', ''], style: 'total' });
    for (const item of grp.items) {
      const breakdown =
        item.maleCount !== undefined && item.femaleCount !== undefined
          ? `Male: ${item.maleCount} · Female: ${item.femaleCount} (${item.unit})`
          : `${item.unit} (${item.baseLabel})`;
      summaryRows.push({
        cells: [
          item.isSubItem ? `   • ${item.label}` : item.label,
          item.count,
          `${item.percentOfBase}%`,
          breakdown,
        ],
      });
    }
  }

  summaryRows.push(
    { cells: [] },
    { cells: ['STATUTORY AGE & LEGAL TRACK (QUALIFIED APPLICANTS)', 'GROOMS', 'BRIDES', 'TOTAL'], style: 'header' },
    ...report.ageBrackets.map((b) => ({
      cells: [`${b.label} (${b.legalBasis})`, b.groomCount, b.brideCount, b.totalIndividuals],
    })),
    {
      cells: ['TOTAL QUALIFIED APPLICANTS', totalGrooms, totalBrides, totalGrooms + totalBrides],
      style: 'total',
    }
  );

  const summarySheet: XlsxSheetSpec = {
    name: 'Summary & Counts',
    colWidths: [48, 22, 18, 34],
    rows: summaryRows,
  };

  // Sheet 2: All Part 1 Male vs. Female Crosstab Tables
  const crosstabRows: XlsxSheetSpec['rows'] = [
    { cells: ['CONSOLIDATED PART 1 CROSSTAB TABLES (MALE VS. FEMALE)'], style: 'title' },
    {
      cells: [
        'Coverage',
        `${report.scopeLevel}: ${report.scopeTitle}`,
        'Period',
        report.periodLabel,
        `Base: ${s.qualifiedCouples} Qualified Couples`,
      ],
    },
    { cells: [] },
  ];

  for (const tbl of report.part1Crosstabs) {
    crosstabRows.push({ cells: [tbl.title, tbl.subtitle, '', '', ''], style: 'title' });
    crosstabRows.push({
      cells: ['Category / Bracket', 'Male (Groom)', 'Female (Bride)', 'Total', 'Share (%)'],
      style: 'header',
    });
    if (tbl.rows.length === 0) {
      crosstabRows.push({ cells: ['No recorded responses for this period', 0, 0, 0, '0%'] });
    } else {
      for (const r of tbl.rows) {
        crosstabRows.push({
          cells: [r.label, r.male, r.female, r.total, `${r.percent}%`],
        });
      }
      crosstabRows.push({
        cells: ['TOTAL', tbl.totalMale, tbl.totalFemale, tbl.grandTotal, tbl.grandTotal > 0 ? '100%' : '0%'],
        style: 'total',
      });
    }
    crosstabRows.push({ cells: [] });
  }

  const crosstabSheet: XlsxSheetSpec = {
    name: 'Part 1 Crosstabs',
    colWidths: [40, 16, 16, 14, 14],
    rows: crosstabRows,
  };

  const muniTotals = report.municipalityRows.reduce(
    (acc, r) => ({
      reg: acc.reg + r.registeredCouples,
      qual: acc.qual + r.qualifiedCouples,
      p2: acc.p2 + r.part2Completed,
      sess: acc.sess + r.sessionsHeld,
      pmo: acc.pmo + r.pmoAttended,
      mand: acc.mand + r.mandatoryPmc,
      pmc: acc.pmc + r.pmcAttended,
      pmoRel: acc.pmoRel + r.pmoCertsReleased,
      pmcRel: acc.pmcRel + r.pmcCertsReleased,
      coun: acc.coun + r.activeCounselors,
    }),
    { reg: 0, qual: 0, p2: 0, sess: 0, pmo: 0, mand: 0, pmc: 0, pmoRel: 0, pmcRel: 0, coun: 0 }
  );

  const municipalitySheet: XlsxSheetSpec = {
    name: 'Municipality Summary',
    colWidths: [24, 16, 14, 14, 14, 13, 14, 15, 14, 15, 15, 14],
    rows: [
      {
        cells: [
          'Municipality',
          'District',
          'Qualified',
          'Registered',
          'Part 2 Done',
          'Sessions',
          'PMO Attended',
          'Mandatory <=25',
          'PMC Attended',
          'PMO Released',
          'PMC Released',
          'Counselors',
        ],
        style: 'header',
      },
      ...report.municipalityRows.map((r) => ({
        cells: [
          r.municipalityName,
          r.district,
          r.qualifiedCouples,
          r.registeredCouples,
          r.part2Completed,
          r.sessionsHeld,
          r.pmoAttended,
          r.mandatoryPmc,
          r.pmcAttended,
          r.pmoCertsReleased,
          r.pmcCertsReleased,
          r.activeCounselors,
        ],
      })),
      {
        cells: [
          'TOTAL',
          `${report.municipalityRows.length} LGUs`,
          muniTotals.qual,
          muniTotals.reg,
          muniTotals.p2,
          muniTotals.sess,
          muniTotals.pmo,
          muniTotals.mand,
          muniTotals.pmc,
          muniTotals.pmoRel,
          muniTotals.pmcRel,
          muniTotals.coun,
        ],
        style: 'total',
      },
    ],
  };

  const counselorSheet: XlsxSheetSpec = {
    name: 'Conducting Counselors',
    colWidths: [28, 20, 22, 20, 20, 14, 14, 14, 15, 22],
    rows: [
      {
        cells: [
          'Counselor Name',
          'Home Municipality',
          'Partner Agency',
          'Accreditation No.',
          'Accreditation Level',
          'Morning PMO',
          'Afternoon PMC',
          'Total Sessions',
          'Cross-LGU Sessions',
          'Lent / Detailed To',
        ],
        style: 'header',
      },
      ...report.counselorRows.map((c) => ({
        cells: [
          c.name,
          c.homeMunicipalityName,
          c.department,
          c.accreditationNumber,
          c.accreditationLevel,
          c.pmoSessions,
          c.pmcSessions,
          c.totalSessions,
          c.crossLguSessions,
          c.lentToMunicipalities,
        ],
      })),
    ],
  };

  const coupleSheet: XlsxSheetSpec = {
    name: 'Couple Register',
    colWidths: [18, 14, 18, 14, 24, 10, 24, 10, 18, 12, 18, 13, 12, 18, 12, 22, 14, 22, 14],
    rows: [
      {
        cells: [
          'Registration No.',
          'Date Registered',
          'Municipality',
          'District',
          'Groom Name',
          'Groom Age',
          'Bride Name',
          'Bride Age',
          'Status',
          'Qualified',
          'Session Code',
          'Session Date',
          'PMO Attended',
          'Afternoon PMC Track',
          'PMC Attended',
          'PMO Cert Control No.',
          'PMO Released',
          'PMC Cert Control No.',
          'PMC Released',
        ],
        style: 'header',
      },
      ...report.coupleRows.map((r) => ({
        cells: [
          r.registrationNo,
          r.registeredDate,
          r.municipalityName,
          r.district,
          r.groomName,
          r.groomAge,
          r.brideName,
          r.brideAge,
          r.status,
          r.qualifiedForConsolidated ? 'Yes' : 'No',
          r.sessionCode,
          r.sessionDate,
          r.pmoAttended,
          r.pmcCategory,
          r.pmcAttended,
          r.pmoCertControlNo,
          r.pmoReleasedDate,
          r.pmcCertControlNo,
          r.pmcReleasedDate,
        ],
      })),
    ],
  };

  const blob = createXlsxBlob([
    summarySheet,
    crosstabSheet,
    municipalitySheet,
    counselorSheet,
    coupleSheet,
  ]);
  const scopeSlug = sanitizeFilenameSegment(report.scopeTitle);
  triggerBlobDownload(blob, `iUPOD_Consolidated_PMOC_Report_${scopeSlug}_${fileSlug}.xlsx`);
}
