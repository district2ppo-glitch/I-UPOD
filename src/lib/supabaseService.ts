import { supabase, isSupabaseConfigured } from './supabase';
import {
  ApiNotConfiguredError,
  fetchPublicBootstrapApi,
  fetchPublicDashboardApi,
  fetchPublicIntakeBundleApi,
  fetchPublicMunicipalitiesApi,
  fetchPublicMunicipalityApi,
  fetchStaffStateApi,
  publicIntakePostApi,
  staffMutateApi,
  UnauthorizedApiError,
  verifyCertificatePublicApi,
} from './apiClient';
import type { CertificateVerificationResult } from '../utils/certificateVerification';
import {
  BannerNoticeScopeMode,
  BannerNoticeSeverity,
  BannerNoticeTargetRole,
  BannerNoticesConfig,
  CalendarNoteKind,
  CalendarNoteRecord,
  CalendarNoteScopeType,
  CalendarNotesConfig,
  CertificateDesign,
  ConsolidatedReportTemplate,
  CrossLguResidencyDecision,
  CrossLguResidencyStatus,
  CrossLguResidentDecisionsConfig,
  CrossLguResidentReferral,
  CustomReportLibraryConfig,
  Counselor,
  CounselorLendingRecord,
  CoupleRecord,
  FormQuestionField,
  FormTemplate,
  IssuedCertificate,
  Municipality,
  MunicipalityApplicantGuide,
  PMOCSession,
  PublicBirthdayHighlight,
  PublicDashboardConfig,
  PublicDashboardPayload,
  LiveGoDecision,
  LiveGoRequest,
  SandboxConfig,
  StaffBannerNotice,
  StaffDelegationConfig,
  TemporaryStaffAssignment,
  User,
  UserRole,
} from '../types';
import { doAnswersMatch, generateSecurePin } from '../utils/pmocUtils';
import { evaluatePart1ResidencyPolicy } from '../utils/residencyPolicy';
import {
  computeCrossLguResidentReferrals,
  normalizeCrossLguDecisionsConfig,
} from '../utils/crossLguReferralUtils';
import {
  AlmanacRepositoryPayload,
  getDefaultAlmanacRepository,
  hydrateAlmanacRepository,
} from '../data/pmocCalendarFacts';
import {
  EncoderAssistantVault,
  isValidEncoderAssistantVault,
  isValidStaffCredentialVault,
  StaffCredentialVaultPayload,
} from '../utils/credentialVaultUtils';

export const DEFAULT_CERTIFICATE_DESIGN: CertificateDesign = {
  headerCountry: 'Republic of the Philippines',
  provinceLine: 'Province of Iloilo',
  municipalityTitle: 'Municipality',
  officeLine: 'Office of the Municipal Population Officer · PMOC Team',
  certificateTitle: 'Certificate of Compliance',
  certificateSubtitle: 'Pre-Marriage Orientation and Counseling (PMOC)',
  bodyStatement:
    'This certifies that the contracting parties named below have duly completed the mandatory Pre-Marriage Orientation and Counseling Program pursuant to Executive Order No. 209 (The Family Code of the Philippines) and Joint Memorandum Circular No. 1, Series of 2018.',
  legalBasisText: 'Issued in compliance with Articles 14, 15 & 16 of the Family Code of the Philippines.',
  validityNotice: 'Valid for Marriage License Application within the Municipality of issuance.',
  borderStyle: 'classic_double',
  accentColor: '#0f294a',
  showLogoWatermark: true,
  showVerificationCode: true,
  validityDays: 120,
  signatory1Name: 'Authorized PMOC Counselor',
  signatory1Title: 'Lead Accredited PMOC Counselor',
  signatory2Name: 'Municipal Population Officer',
  signatory2Title: 'PMOC Focal Person',
  signatory3Name: 'Municipal Civil Registrar',
  signatory3Title: 'Office of the Local Civil Registrar',
};

export interface RemoteState {
  municipalities: Municipality[];
  users: User[];
  counselors: Counselor[];
  couples: CoupleRecord[];
  sessions: PMOCSession[];
  benchmarkCouples?: CoupleRecord[];
  benchmarkSessions?: PMOCSession[];
  forms: FormTemplate[];
  superAdminIconUrl?: string;
  publicDashboardConfig?: PublicDashboardConfig;
  almanacSyncedAt?: string;
  staffCredentialVault?: StaffCredentialVaultPayload;
  encoderAssistantVaults?: Record<string, EncoderAssistantVault>;
  sandboxConfig: SandboxConfig;
  delegationConfig: StaffDelegationConfig;
  bannerNoticesConfig: BannerNoticesConfig;
  calendarNotesConfig: CalendarNotesConfig;
  reportTemplate?: ConsolidatedReportTemplate | null;
  customReportLibrary?: CustomReportLibraryConfig | null;
  crossLguReferrals?: CrossLguResidentReferral[];
  crossLguResidencyDecisions?: CrossLguResidentDecisionsConfig;
}

export function getDefaultApplicantGuide(
  muniName: string,
  hallAddress?: string
): MunicipalityApplicantGuide {
  const cleanName = muniName?.trim() || 'your Municipality';
  return {
    officeAddress:
      hallAddress?.trim() ||
      `Municipal Population / PMOC Office, ${cleanName} Municipal Hall, Iloilo`,
    postPart1Instructions:
      'After both partners finish Part 1, please proceed to the Municipal Population / PMOC Office with your Couple Code and valid IDs to verify your profile and complete Part 2 (In-Office Supervised Assessment). Your official PMOC session date, time, and venue will be assigned by the encoder after Part 2 is completed.',
    sessionWhatToBring:
      '• Valid government-issued ID (both Groom and Bride)\n• Couple Access Code (screenshot or written copy)\n• Ballpen & PSA Birth Certificate / CENOMAR (if requested by LCR)\n• Parental Consent (ages 18–20) or Parental Advice (ages 21–24), if applicable',
  };
}

function mapMunicipalityFromRow(row: any): Municipality {
  const rawTemplate =
    row.print_template && typeof row.print_template === 'object' ? row.print_template : null;
  const { _applicantGuide, ...templateDesign } = rawTemplate || {};
  const design = rawTemplate
    ? { ...DEFAULT_CERTIFICATE_DESIGN, ...templateDesign }
    : {
        ...DEFAULT_CERTIFICATE_DESIGN,
        municipalityTitle: `Municipality of ${row.name}`,
      };

  const defaults = getDefaultApplicantGuide(row.name, row.municipal_hall_address);
  const applicantGuide: MunicipalityApplicantGuide =
    _applicantGuide && typeof _applicantGuide === 'object'
      ? {
          officeAddress:
            typeof _applicantGuide.officeAddress === 'string' && _applicantGuide.officeAddress.trim()
              ? _applicantGuide.officeAddress
              : defaults.officeAddress,
          postPart1Instructions:
            typeof _applicantGuide.postPart1Instructions === 'string' &&
            _applicantGuide.postPart1Instructions.trim()
              ? _applicantGuide.postPart1Instructions
              : defaults.postPart1Instructions,
          sessionWhatToBring:
            typeof _applicantGuide.sessionWhatToBring === 'string' &&
            _applicantGuide.sessionWhatToBring.trim()
              ? _applicantGuide.sessionWhatToBring
              : defaults.sessionWhatToBring,
          requireAtLeastOneResident:
            typeof _applicantGuide.requireAtLeastOneResident === 'boolean'
              ? _applicantGuide.requireAtLeastOneResident
              : true,
          urbanRuralOverrides:
            _applicantGuide.urbanRuralOverrides &&
            typeof _applicantGuide.urbanRuralOverrides === 'object'
              ? _applicantGuide.urbanRuralOverrides
              : undefined,
        }
      : defaults;

  return {
    id: row.id,
    name: row.name,
    province: row.province || 'Iloilo',
    district: row.congressional_district || '2nd Congressional District',
    hallAddress: row.municipal_hall_address || '',
    contactNumber: row.contact_number || '',
    logoUrl: row.logo_url || undefined,
    certificateDesign: design,
    applicantGuide,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

const VALID_ROLES: UserRole[] = [
  'super_admin',
  'province_manager',
  'district_supervisor',
  'municipal_encoder',
  'municipal_assistant',
];

function mapUserFromRow(row: any): User {
  const role: UserRole = VALID_ROLES.includes(row.role) ? row.role : 'municipal_encoder';
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    username: row.username || row.email,
    role,
    municipalityId:
      row.municipality_id || (role === 'super_admin' ? 'all' : 'unassigned'),
    designation: row.designation || 'Municipal Encoder',
    contactNumber: row.contact_number || '',
    birthday: typeof row.birthday === 'string' ? row.birthday.trim() : '',
    sex: typeof row.sex === 'string' ? row.sex.trim() : '',
    officeEmployed: typeof row.office_employed === 'string' ? row.office_employed.trim() : '',
    educationalAttainment:
      typeof row.educational_attainment === 'string' ? row.educational_attainment.trim() : '',
    course: typeof row.course === 'string' ? row.course.trim() : '',
    employeeId: typeof row.employee_id === 'string' ? row.employee_id.trim() : '',
    accreditationNumber:
      typeof row.accreditation_number === 'string' ? row.accreditation_number.trim() : '',
    passwordHash: row.password || '',
    status: row.status === 'Suspended' ? 'Suspended' : 'Active',
    createdAt: row.created_at || new Date().toISOString(),
  };
}

const ACCRED_META_PREFIX = 'accred::';

function encodeAccreditationDates(granted?: string, validUntil?: string): string {
  const g = (granted || '').trim();
  const v = (validUntil || '').trim();
  if (!g && !v) return '';
  return `${ACCRED_META_PREFIX}${g}|${v}`;
}

function decodeAccreditationDatesFromLegacyEmail(rawEmail: unknown): {
  granted: string;
  validUntil: string;
} {
  if (typeof rawEmail !== 'string' || !rawEmail.startsWith(ACCRED_META_PREFIX)) {
    return { granted: '', validUntil: '' };
  }
  const payload = rawEmail.slice(ACCRED_META_PREFIX.length);
  const [granted = '', validUntil = ''] = payload.split('|');
  return { granted: granted.trim(), validUntil: validUntil.trim() };
}

function mapCounselorFromRow(row: any): Counselor {
  const legacyDates = decodeAccreditationDatesFromLegacyEmail(row.email);
  const accreditationDateGranted =
    (typeof row.accreditation_date === 'string' && row.accreditation_date.trim()) ||
    (typeof row.accreditation_date_granted === 'string' && row.accreditation_date_granted.trim()) ||
    legacyDates.granted ||
    '';
  const accreditationValidUntil =
    (typeof row.accreditation_expiry === 'string' && row.accreditation_expiry.trim()) ||
    (typeof row.accreditation_valid_until === 'string' && row.accreditation_valid_until.trim()) ||
    legacyDates.validUntil ||
    '';
  const birthday =
    (typeof row.birthday === 'string' && row.birthday.trim()) ||
    (typeof row.bio === 'string' && row.bio.startsWith('bday::')
      ? row.bio.slice(6, 16).trim()
      : '') ||
    '';

  return {
    id: row.id,
    municipalityId: row.municipality_id,
    name: row.name,
    title: row.title || 'PMOC Counselor',
    department: row.department || 'PPO / PopCom',
    accreditationNumber: row.accreditation_number || '',
    accreditationLevel: row.accreditation_level || 'Level II - Counselor',
    accreditationDateGranted,
    accreditationValidUntil,
    contact: row.contact || '',
    email:
      typeof row.email === 'string' && !row.email.startsWith(ACCRED_META_PREFIX)
        ? row.email
        : '',
    birthday,
    status: row.status === 'Inactive' ? 'Inactive' : 'Active',
    createdAt: row.created_at || new Date().toISOString(),
  };
}

function extractCertificatesFromRow(rawCert: any): {
  certificate?: IssuedCertificate;
  orientationCertificate?: IssuedCertificate;
  counselingCertificate?: IssuedCertificate;
} {
  if (!rawCert || typeof rawCert !== 'object') {
    return {};
  }
  const {
    orientationCertificate: nestedOrient,
    counselingCertificate: nestedCounsel,
    ...restCert
  } = rawCert;

  let orientationCertificate: IssuedCertificate | undefined =
    nestedOrient && nestedOrient.controlNumber
      ? { ...nestedOrient, certificateType: 'orientation' }
      : undefined;
  let counselingCertificate: IssuedCertificate | undefined =
    nestedCounsel && nestedCounsel.controlNumber
      ? { ...nestedCounsel, certificateType: 'counseling' }
      : undefined;

  // Backward compatibility for legacy single-certificate records
  if (!orientationCertificate && !counselingCertificate && restCert.controlNumber) {
    if (restCert.certificateType === 'counseling') {
      counselingCertificate = { ...restCert, certificateType: 'counseling' };
    } else {
      orientationCertificate = { ...restCert, certificateType: 'orientation' };
    }
  }

  const certificate: IssuedCertificate | undefined =
    orientationCertificate ||
    counselingCertificate ||
    (restCert.controlNumber ? (restCert as IssuedCertificate) : undefined);

  return {
    certificate,
    orientationCertificate,
    counselingCertificate,
  };
}

function mapCoupleFromRow(row: any): CoupleRecord {
  const intakeData = row.questionnaire_responses || {};
  const groomObj = row.groom || {};
  const brideObj = row.bride || {};
  const certs = extractCertificatesFromRow(row.certificate);
  const regNoUpper = typeof row.registration_no === 'string' ? row.registration_no.trim().toUpperCase() : '';
  const isSandbox = Boolean(
    intakeData._isSandbox ||
      regNoUpper.startsWith('SBX-') ||
      certs.orientationCertificate?.isSandbox ||
      certs.counselingCertificate?.isSandbox ||
      certs.certificate?.isSandbox ||
      certs.orientationCertificate?.controlNumber?.toUpperCase().startsWith('SANDBOX-') ||
      certs.counselingCertificate?.controlNumber?.toUpperCase().startsWith('SANDBOX-') ||
      certs.certificate?.controlNumber?.toUpperCase().startsWith('SANDBOX-')
  );

  return {
    id: row.id,
    registrationNo: row.registration_no,
    municipalityId: row.municipality_id,
    groomLabel: groomObj.fullName || intakeData.groomName || 'Groom (Pending)',
    brideLabel: brideObj.fullName || intakeData.brideName || 'Bride (Pending)',
    groomAge: typeof groomObj.age === 'number' ? groomObj.age : undefined,
    brideAge: typeof brideObj.age === 'number' ? brideObj.age : undefined,
    targetWeddingDate: row.target_wedding_date || undefined,
    scheduledSessionId: row.scheduled_session_id || undefined,
    status: row.status || 'Pending Partner Input',
    intake: {
      groomName: intakeData.groomName || groomObj.fullName || '',
      brideName: intakeData.brideName || brideObj.fullName || '',
      groomSubmittedAt: intakeData.groomSubmittedAt,
      brideSubmittedAt: intakeData.brideSubmittedAt,
      groomAnswers: intakeData.groomAnswers || {},
      brideAnswers: intakeData.brideAnswers || {},
      resolutions: intakeData.resolutions || {},
      counselorNotes: intakeData.counselorNotes,
      recommendedMethod: intakeData.recommendedMethod,
      part2Unlocked: Boolean(intakeData.part2Unlocked),
      part2UnlockedAt: intakeData.part2UnlockedAt,
      part2UnlockedBy: intakeData.part2UnlockedBy,
      part2GroomPin: intakeData.part2GroomPin,
      part2BridePin: intakeData.part2BridePin,
      part2GroomSubmittedAt: intakeData.part2GroomSubmittedAt,
      part2BrideSubmittedAt: intakeData.part2BrideSubmittedAt,
      part2GroomVia: intakeData.part2GroomVia,
      part2BrideVia: intakeData.part2BrideVia,
      part2GroomAnswers: intakeData.part2GroomAnswers || {},
      part2BrideAnswers: intakeData.part2BrideAnswers || {},
      sessionAttendance: intakeData.sessionAttendance || undefined,
    },
    certificate: certs.certificate,
    orientationCertificate: certs.orientationCertificate,
    counselingCertificate: certs.counselingCertificate,
    isSandbox,
    createdAt: row.created_at || row.registration_date || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

function mapSessionFromRow(row: any): PMOCSession {
  const rawCode = typeof row.session_code === 'string' ? row.session_code : '';
  const isSandbox = rawCode.trim().toUpperCase().startsWith('SBX-');
  const leadId = typeof row.lead_counselor_id === 'string' ? row.lead_counselor_id : '';
  const rawCoList: string[] = Array.isArray(row.co_counselor_ids)
    ? row.co_counselor_ids.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
    : [];

  const orientationCounselorIds: string[] = [];
  const counselingCounselorIds: string[] = [];
  const coCounselorIds: string[] = [];
  let pendingTransfer: PMOCSession['pendingTransfer'] = undefined;
  let pendingApproval: PMOCSession['pendingApproval'] = undefined;
  let counselingStartTime: string | undefined = undefined;

  for (const entry of rawCoList) {
    if (entry.startsWith('pmo:')) {
      const id = entry.slice(4).trim();
      if (id && !orientationCounselorIds.includes(id)) orientationCounselorIds.push(id);
    } else if (entry.startsWith('pmc:')) {
      const id = entry.slice(4).trim();
      if (id && !counselingCounselorIds.includes(id)) counselingCounselorIds.push(id);
    } else if (entry.startsWith('pmct:')) {
      const t = entry.slice(5).trim();
      if (t) counselingStartTime = t;
    } else if (entry.startsWith('xfer:')) {
      try {
        const parsed = JSON.parse(entry.slice(5));
        if (
          parsed &&
          typeof parsed === 'object' &&
          typeof parsed.targetDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(parsed.targetDate)
        ) {
          pendingTransfer = {
            targetDate: parsed.targetDate,
            requestedBy:
              typeof parsed.requestedBy === 'string' && parsed.requestedBy.trim()
                ? parsed.requestedBy.trim()
                : 'Assistant Encoder',
            requestedById:
              typeof parsed.requestedById === 'string' ? parsed.requestedById : '',
            requestedAt:
              typeof parsed.requestedAt === 'string'
                ? parsed.requestedAt
                : new Date().toISOString(),
          };
        }
      } catch {
        // Ignore malformed transfer tag
      }
    } else if (entry.startsWith('pend:')) {
      try {
        const parsed = JSON.parse(entry.slice(5));
        if (parsed && typeof parsed === 'object') {
          pendingApproval = {
            requestedBy:
              typeof parsed.requestedBy === 'string' && parsed.requestedBy.trim()
                ? parsed.requestedBy.trim()
                : 'Assistant Encoder',
            requestedById:
              typeof parsed.requestedById === 'string' ? parsed.requestedById : '',
            requestedAt:
              typeof parsed.requestedAt === 'string'
                ? parsed.requestedAt
                : new Date().toISOString(),
          };
        }
      } catch {
        // Ignore malformed approval tag
      }
    } else {
      if (!coCounselorIds.includes(entry)) coCounselorIds.push(entry);
    }
  }

  // Backward compatibility for legacy sessions without pmo:/pmc: tags
  if (orientationCounselorIds.length === 0 && (leadId || coCounselorIds.length > 0)) {
    if (leadId) orientationCounselorIds.push(leadId);
    for (const cid of coCounselorIds) {
      if (!orientationCounselorIds.includes(cid)) orientationCounselorIds.push(cid);
    }
  }
  if (counselingCounselorIds.length === 0 && leadId) {
    counselingCounselorIds.push(leadId);
  }

  return {
    id: row.id,
    sessionCode: rawCode,
    municipalityId: row.municipality_id,
    date: row.date || '',
    startTime: row.start_time || '08:00',
    endTime: row.end_time || '12:00',
    counselingStartTime,
    venue: row.venue || '',
    track: row.track || 'Standard Orientation (25+)',
    leadCounselorId: leadId || orientationCounselorIds[0] || counselingCounselorIds[0] || '',
    coCounselorIds,
    orientationCounselorIds,
    counselingCounselorIds,
    maxCapacity: row.max_capacity ?? 20,
    enrolledCoupleIds: Array.isArray(row.enrolled_couple_ids) ? row.enrolled_couple_ids : [],
    status: row.status || 'Scheduled',
    notes: row.notes || undefined,
    pendingTransfer,
    pendingApproval,
    isSandbox,
  };
}

function mapFormFromRow(row: any): FormTemplate | null {
  const payload = row.categories;
  if (
    !payload ||
    typeof payload !== 'object' ||
    payload.isAppBranding ||
    payload.isAlmanacRepository ||
    payload.isStaffCredentialVault ||
    payload.isEncoderAssistantVaults ||
    payload.isSandboxConfig ||
    payload.isStaffDelegationConfig ||
    payload.isBannerNoticesConfig ||
    payload.isCalendarNotesConfig ||
    payload.isReportTemplateConfig ||
    payload.isCustomReportsLibrary
  ) {
    return null;
  }
  return {
    id: row.id,
    title: payload.title || 'PMOC Dual-Party Intake Form',
    description:
      payload.description ||
      'Independent intake form for Bride and Groom with automatic partner matching.',
    municipalityId: payload.municipalityId || 'all',
    updatedAt: row.updated_at || payload.updatedAt || new Date().toISOString(),
    fields: Array.isArray(payload.fields) ? payload.fields : [],
  };
}

export interface PublicBootstrapState {
  municipalities: Municipality[];
  hasSuperAdmin: boolean;
  staffScopeMarkers: User[];
  sandboxConfig: SandboxConfig;
  superAdminIconUrl?: string;
  publicDashboardConfig?: PublicDashboardConfig;
  todayBirthdays?: PublicBirthdayHighlight[];
  almanacSyncedAt?: string;
}

export async function fetchPublicBootstrapRemote(): Promise<{
  success: boolean;
  data?: PublicBootstrapState;
  fallbackRequired?: boolean;
  error?: string;
}> {
  try {
    const res = await fetchPublicBootstrapApi();
    if (res.success && res.data) {
      if (res.data.almanac) {
        hydrateAlmanacRepository(res.data.almanac);
      }
      return {
        success: true,
        data: {
          municipalities: res.data.municipalities,
          hasSuperAdmin: res.data.hasSuperAdmin,
          staffScopeMarkers: res.data.staffScopeMarkers,
          sandboxConfig: res.data.sandboxConfig,
          superAdminIconUrl: res.data.superAdminIconUrl,
          publicDashboardConfig: res.data.publicDashboardConfig,
          todayBirthdays: res.data.todayBirthdays || [],
          almanacSyncedAt: res.data.almanacSyncedAt,
        },
      };
    }
    return { success: false, error: res.error || 'Could not load public portal data.' };
  } catch (err: any) {
    if (err instanceof ApiNotConfiguredError) {
      return { success: false, fallbackRequired: true };
    }
    return { success: false, error: err?.message || 'Failed to load public portal data.' };
  }
}

export async function verifyCertificateRemote(
  query: string,
  hash?: string | null
): Promise<{ result?: CertificateVerificationResult; fallbackRequired?: boolean; error?: string }> {
  try {
    const result = await verifyCertificatePublicApi(query, hash);
    return { result };
  } catch (err: any) {
    if (err instanceof ApiNotConfiguredError) {
      return { fallbackRequired: true };
    }
    return { error: err?.message || 'Certificate verification failed.' };
  }
}

export async function fetchAllStateFromSupabase(): Promise<{
  success: boolean;
  data?: RemoteState;
  currentUser?: User;
  unauthorized?: boolean;
  error?: string;
}> {
  try {
    const res = await fetchStaffStateApi();
    if (res.success && res.data) {
      if (res.data.almanac) {
        hydrateAlmanacRepository(res.data.almanac);
      }
      return {
        success: true,
        currentUser: res.currentUser,
        data: {
          municipalities: res.data.municipalities,
          users: res.data.users,
          counselors: res.data.counselors,
          couples: res.data.couples,
          sessions: res.data.sessions,
          benchmarkCouples: res.data.benchmarkCouples,
          benchmarkSessions: res.data.benchmarkSessions,
          forms: res.data.forms,
          superAdminIconUrl: res.data.superAdminIconUrl,
          publicDashboardConfig: res.data.publicDashboardConfig,
          almanacSyncedAt: res.data.almanacSyncedAt,
          staffCredentialVault: res.data.staffCredentialVault,
          encoderAssistantVaults: res.data.encoderAssistantVaults,
          sandboxConfig: res.data.sandboxConfig,
          delegationConfig: res.data.delegationConfig,
          bannerNoticesConfig: res.data.bannerNoticesConfig,
          calendarNotesConfig: res.data.calendarNotesConfig,
          reportTemplate: res.data.reportTemplate ?? null,
          customReportLibrary: res.data.customReportLibrary ?? null,
          crossLguReferrals: Array.isArray(res.data.crossLguReferrals)
            ? res.data.crossLguReferrals
            : undefined,
          crossLguResidencyDecisions: res.data.crossLguResidencyDecisions
            ? normalizeCrossLguDecisionsConfig(res.data.crossLguResidencyDecisions)
            : undefined,
        },
      };
    }
    return { success: false, error: res.error || 'Failed to fetch staff workspace state.' };
  } catch (err: any) {
    if (err instanceof UnauthorizedApiError) {
      return { success: false, unauthorized: true, error: err.message };
    }
    if (!(err instanceof ApiNotConfiguredError)) {
      return { success: false, error: err?.message || 'Failed to reach server API.' };
    }
  }

  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Supabase is not configured.' };
  }

  try {
    const [muniRes, userRes, counsRes, coupleRes, sessRes, formRes] = await Promise.all([
      supabase.from('municipalities').select('*').order('name'),
      supabase.from('users').select('*').order('created_at'),
      supabase.from('counselors').select('*').order('name'),
      supabase.from('couples').select('*').order('created_at', { ascending: false }),
      supabase.from('sessions').select('*').order('date', { ascending: false }),
      supabase.from('questionnaire_configs').select('*'),
    ]);

    if (muniRes.error) throw new Error(muniRes.error.message);
    if (userRes.error) throw new Error(userRes.error.message);
    if (counsRes.error) throw new Error(counsRes.error.message);
    if (coupleRes.error) throw new Error(coupleRes.error.message);
    if (sessRes.error) throw new Error(sessRes.error.message);
    if (formRes.error) throw new Error(formRes.error.message);

    const brandingRow = (formRes.data || []).find(
      (r: any) => r.id === 'app_branding' || r.categories?.isAppBranding
    );
    const superAdminIconUrl =
      typeof brandingRow?.categories?.superAdminIconUrl === 'string' &&
      brandingRow.categories.superAdminIconUrl.trim()
        ? brandingRow.categories.superAdminIconUrl
        : undefined;
    const publicDashboardConfig: PublicDashboardConfig = {
      enabled: Boolean(brandingRow?.categories?.publicDashboard?.enabled),
      showLoginButton: brandingRow?.categories?.publicDashboard?.showLoginButton !== false,
      updatedAt:
        typeof brandingRow?.categories?.publicDashboard?.updatedAt === 'string'
          ? brandingRow.categories.publicDashboard.updatedAt
          : undefined,
      updatedBy:
        typeof brandingRow?.categories?.publicDashboard?.updatedBy === 'string'
          ? brandingRow.categories.publicDashboard.updatedBy
          : undefined,
    };

    const almanacRow = (formRes.data || []).find(
      (r: any) => r.id === 'app_almanac_facts' || r.categories?.isAlmanacRepository
    );
    let almanacSyncedAt: string | undefined;
    if (almanacRow?.categories) {
      hydrateAlmanacRepository(almanacRow.categories);
      almanacSyncedAt = almanacRow.updated_at || almanacRow.categories.updatedAt || undefined;
    } else {
      // Auto-seed the complete 366-day & 43-municipality Almanac & Facts repository into Supabase
      const defaultRepo = getDefaultAlmanacRepository();
      const seedRes = await upsertAlmanacRepositoryRemote(defaultRepo);
      if (!seedRes.error) {
        almanacSyncedAt = seedRes.updatedAt || defaultRepo.updatedAt;
      }
    }

    const vaultRow = (formRes.data || []).find(
      (r: any) => r.id === 'app_staff_credential_vault' || r.categories?.isStaffCredentialVault
    );
    const staffCredentialVault = isValidStaffCredentialVault(vaultRow?.categories)
      ? vaultRow.categories
      : undefined;

    const encVaultRow = (formRes.data || []).find(
      (r: any) => r.id === 'app_encoder_assistant_vaults' || r.categories?.isEncoderAssistantVaults
    );
    const mergedEncoderVaults: Record<string, EncoderAssistantVault> = {};
    if (staffCredentialVault?.encoderVaults) {
      for (const [encId, sub] of Object.entries(staffCredentialVault.encoderVaults)) {
        if (isValidEncoderAssistantVault(sub)) {
          mergedEncoderVaults[encId] = sub;
        }
      }
    }
    if (encVaultRow?.categories?.vaults && typeof encVaultRow.categories.vaults === 'object') {
      for (const [encId, sub] of Object.entries(encVaultRow.categories.vaults)) {
        if (isValidEncoderAssistantVault(sub)) {
          mergedEncoderVaults[encId] = sub;
        }
      }
    }

    const sandboxRow = (formRes.data || []).find(
      (r: any) => r.id === 'app_sandbox_config' || r.categories?.isSandboxConfig
    );
    const sandboxConfig: SandboxConfig = normalizeSandboxConfig(
      sandboxRow?.categories,
      sandboxRow?.updated_at
    );

    const delegationRow = (formRes.data || []).find(
      (r: any) => r.id === 'app_delegation_config' || r.categories?.isStaffDelegationConfig
    );
    const delegationConfig: StaffDelegationConfig = normalizeDelegationConfig(
      delegationRow?.categories,
      delegationRow?.updated_at
    );

    const bannerNoticesRow = (formRes.data || []).find(
      (r: any) => r.id === 'app_banner_notices' || r.categories?.isBannerNoticesConfig
    );
    const bannerNoticesConfig: BannerNoticesConfig = normalizeBannerNoticesConfig(
      bannerNoticesRow?.categories,
      bannerNoticesRow?.updated_at
    );

    const calendarNotesRow = (formRes.data || []).find(
      (r: any) => r.id === 'app_calendar_notes' || r.categories?.isCalendarNotesConfig
    );
    const calendarNotesConfig: CalendarNotesConfig = normalizeCalendarNotesConfig(
      calendarNotesRow?.categories,
      calendarNotesRow?.updated_at
    );

    const reportTemplateRow = (formRes.data || []).find(
      (r: any) => r.id === 'app_report_template_config' || r.categories?.isReportTemplateConfig
    );
    const reportTemplate: ConsolidatedReportTemplate | null =
      reportTemplateRow?.categories?.reportTemplate &&
      Array.isArray(reportTemplateRow.categories.reportTemplate.pages)
        ? (reportTemplateRow.categories.reportTemplate as ConsolidatedReportTemplate)
        : null;

    const customReportsRow = (formRes.data || []).find(
      (r: any) => r.id === 'app_custom_reports_library' || r.categories?.isCustomReportsLibrary
    );
    const customReportLibrary: CustomReportLibraryConfig | null =
      customReportsRow?.categories?.customReportLibrary &&
      Array.isArray(customReportsRow.categories.customReportLibrary.reports)
        ? (customReportsRow.categories.customReportLibrary as CustomReportLibraryConfig)
        : null;

    const crossLguRow = (formRes.data || []).find(
      (r: any) =>
        r.id === 'app_cross_lgu_residency_decisions' ||
        r.categories?.isCrossLguResidencyDecisions
    );
    const crossLguResidencyDecisions = normalizeCrossLguDecisionsConfig(
      crossLguRow?.categories,
      crossLguRow?.updated_at
    );

    const mappedMunis = (muniRes.data || []).map(mapMunicipalityFromRow);
    const mappedCouples = (coupleRes.data || []).map(mapCoupleFromRow);
    const mappedSessions = (sessRes.data || []).map(mapSessionFromRow);
    const mappedForms = (formRes.data || [])
      .map(mapFormFromRow)
      .filter((f): f is FormTemplate => f !== null);
    const crossLguReferrals = computeCrossLguResidentReferrals({
      couples: mappedCouples,
      sessions: mappedSessions,
      municipalities: mappedMunis,
      forms: mappedForms,
      decisionsConfig: crossLguResidencyDecisions,
    });

    return {
      success: true,
      data: {
        municipalities: mappedMunis,
        users: (userRes.data || []).map(mapUserFromRow),
        counselors: (counsRes.data || []).map(mapCounselorFromRow),
        couples: mappedCouples,
        sessions: mappedSessions,
        forms: mappedForms,
        superAdminIconUrl,
        publicDashboardConfig,
        almanacSyncedAt,
        staffCredentialVault,
        encoderAssistantVaults: mergedEncoderVaults,
        sandboxConfig,
        delegationConfig,
        bannerNoticesConfig,
        calendarNotesConfig,
        reportTemplate,
        customReportLibrary,
        crossLguReferrals,
        crossLguResidencyDecisions,
      },
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to fetch data from Supabase.',
    };
  }
}

/**
 * Direct fetch for independent phone / 1-QR intake (?intake=CODE or ?intake=CODE&party=groom|bride).
 * Strips Part 2 answers and raw Part 2 PINs so partner responses and PINs stay strictly confidential.
 */
export async function fetchIntakeBundleByCode(registrationNo: string): Promise<{
  couple: CoupleRecord | null;
  municipality: Municipality | null;
  form: FormTemplate | null;
  session: PMOCSession | null;
  leadCounselorName?: string;
  coCounselorNames?: string[];
  error?: string;
}> {
  try {
    return await fetchPublicIntakeBundleApi(registrationNo);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return {
        couple: null,
        municipality: null,
        form: null,
        session: null,
        error: err?.message || 'Failed to load intake form.',
      };
    }
  }

  try {
    const { data: coupleRow, error: cErr } = await supabase
      .from('couples')
      .select('*')
      .eq('registration_no', registrationNo.trim().toUpperCase())
      .maybeSingle();

    if (cErr) {
      return { couple: null, municipality: null, form: null, session: null, error: cErr.message };
    }
    if (!coupleRow) {
      return {
        couple: null,
        municipality: null,
        form: null,
        session: null,
        error: `No couple record found for access code "${registrationNo}".`,
      };
    }

    const rawCouple = mapCoupleFromRow(coupleRow);
    // Redact blind Part 2 answers & raw PINs from public phone state
    const couple: CoupleRecord = {
      ...rawCouple,
      intake: {
        ...rawCouple.intake,
        part2GroomPin: undefined,
        part2BridePin: undefined,
        part2GroomAnswers: {},
        part2BrideAnswers: {},
      },
    };

    const [muniRes, formsRes, sessionsRes] = await Promise.all([
      supabase
        .from('municipalities')
        .select('*')
        .eq('id', couple.municipalityId)
        .maybeSingle(),
      supabase.from('questionnaire_configs').select('*'),
      supabase
        .from('sessions')
        .select('*')
        .eq('municipality_id', couple.municipalityId),
    ]);

    const municipality = muniRes.data ? mapMunicipalityFromRow(muniRes.data) : null;
    const allForms = (formsRes.data || [])
      .map(mapFormFromRow)
      .filter((f): f is FormTemplate => f !== null);

    const muniForm = allForms.find((f) => f.municipalityId === couple.municipalityId);
    const globalForm = allForms.find((f) => f.municipalityId === 'all') || allForms[0] || null;

    const mappedSessions = (sessionsRes.data || [])
      .map(mapSessionFromRow)
      .filter((s) => Boolean(s.isSandbox) === Boolean(couple.isSandbox));
    const matchedSession =
      mappedSessions.find((s) => s.id === couple.scheduledSessionId) ||
      mappedSessions.find((s) => s.enrolledCoupleIds.includes(couple.id)) ||
      null;

    let leadCounselorName: string | undefined;
    let coCounselorNames: string[] = [];
    const counselorIdsToFetch = Array.from(
      new Set(
        [
          matchedSession?.leadCounselorId,
          ...(Array.isArray(matchedSession?.coCounselorIds) ? matchedSession.coCounselorIds : []),
        ].filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      )
    );
    if (counselorIdsToFetch.length > 0) {
      const { data: counsRows } = await supabase
        .from('counselors')
        .select('id, name, title')
        .in('id', counselorIdsToFetch);
      const byId = new Map<string, string>();
      (counsRows || []).forEach((row: any) => {
        if (row?.id && row?.name) {
          byId.set(row.id, row.title ? `${row.name} (${row.title})` : row.name);
        }
      });
      if (matchedSession?.leadCounselorId) {
        leadCounselorName = byId.get(matchedSession.leadCounselorId);
      }
      if (Array.isArray(matchedSession?.coCounselorIds)) {
        coCounselorNames = matchedSession.coCounselorIds
          .map((id) => byId.get(id))
          .filter((name): name is string => Boolean(name));
      }
    }

    return {
      couple,
      municipality,
      form: muniForm || globalForm,
      session: matchedSession,
      leadCounselorName,
      coCounselorNames,
    };
  } catch (err: any) {
    return {
      couple: null,
      municipality: null,
      form: null,
      session: null,
      error: err?.message || 'Failed to load intake form.',
    };
  }
}

export interface DuplicateCoupleMatch {
  id: string;
  registrationNo: string;
  groomLabel: string;
  brideLabel: string;
  targetWeddingDate?: string;
  status: string;
}

function normalizePersonName(val?: string): string {
  return (val || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function namesLikelyMatch(a: string, b: string): boolean {
  const na = normalizePersonName(a);
  const nb = normalizePersonName(b);
  if (!na || !nb || na.length < 3 || nb.length < 3) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  const tokensA = na.split(' ').filter((t) => t.length >= 2);
  const tokensB = nb.split(' ').filter((t) => t.length >= 2);
  if (tokensA.length >= 2 && tokensB.length >= 2) {
    const overlap = tokensA.filter((t) => tokensB.includes(t));
    if (overlap.length >= 2) return true;
  }
  return false;
}

export async function findPossibleDuplicateCouplesRemote(params: {
  municipalityId: string;
  groomName?: string;
  brideName?: string;
  targetWeddingDate?: string;
  isSandbox?: boolean;
}): Promise<DuplicateCoupleMatch[]> {
  try {
    const res = await publicIntakePostApi<{ matches?: DuplicateCoupleMatch[] }>(
      'findDuplicates',
      params
    );
    return Array.isArray(res?.matches) ? res.matches : [];
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return [];
    }
  }

  try {
    const { data, error } = await supabase
      .from('couples')
      .select('id, registration_no, groom, bride, target_wedding_date, status, questionnaire_responses, certificate')
      .eq('municipality_id', params.municipalityId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error || !data) return [];

    const inputGroom = params.groomName?.trim() || '';
    const inputBride = params.brideName?.trim() || '';
    const inputDate = params.targetWeddingDate?.trim() || '';
    const targetSandbox = Boolean(params.isSandbox);

    const matches: DuplicateCoupleMatch[] = [];
    for (const row of data) {
      const regUpper = typeof row.registration_no === 'string' ? row.registration_no.trim().toUpperCase() : '';
      const rowIsSandbox = Boolean(
        row.questionnaire_responses?._isSandbox ||
          regUpper.startsWith('SBX-') ||
          row.certificate?.isSandbox
      );
      if (rowIsSandbox !== targetSandbox) continue;

      const groomLabel =
        row.groom?.fullName || row.questionnaire_responses?.groomName || '';
      const brideLabel =
        row.bride?.fullName || row.questionnaire_responses?.brideName || '';

      const directMatch =
        namesLikelyMatch(inputGroom, groomLabel) && namesLikelyMatch(inputBride, brideLabel);
      const swappedMatch =
        namesLikelyMatch(inputGroom, brideLabel) && namesLikelyMatch(inputBride, groomLabel);
      const dateAndPartnerMatch =
        Boolean(inputDate && row.target_wedding_date === inputDate) &&
        (namesLikelyMatch(inputGroom, groomLabel) ||
          namesLikelyMatch(inputBride, brideLabel) ||
          namesLikelyMatch(inputGroom, brideLabel) ||
          namesLikelyMatch(inputBride, groomLabel));

      if (directMatch || swappedMatch || dateAndPartnerMatch) {
        const cleanReg = String(row.registration_no || '').trim().toUpperCase();
        const regParts = cleanReg.split('-');
        const maskedReg =
          regParts.length >= 3
            ? `${regParts.slice(0, -1).join('-')}-****`
            : cleanReg.length > 4
            ? `${cleanReg.slice(0, cleanReg.length - 4)}****`
            : '****';
        matches.push({
          id: row.id,
          registrationNo: maskedReg,
          groomLabel: groomLabel || 'Groom',
          brideLabel: brideLabel || 'Bride',
          targetWeddingDate: row.target_wedding_date || undefined,
          status: row.status || 'Pending Partner Input',
        });
      }
    }
    return matches.slice(0, 3);
  } catch {
    return [];
  }
}

export async function fetchMunicipalityPublic(municipalityId: string): Promise<{
  municipality: Municipality | null;
  error?: string;
}> {
  try {
    return await fetchPublicMunicipalityApi(municipalityId);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { municipality: null, error: err?.message || 'Could not load municipality.' };
    }
  }

  try {
    const { data, error } = await supabase
      .from('municipalities')
      .select('*')
      .eq('id', municipalityId)
      .maybeSingle();
    if (error) return { municipality: null, error: error.message };
    if (!data) return { municipality: null, error: 'Municipality not found.' };
    return { municipality: mapMunicipalityFromRow(data) };
  } catch (err: any) {
    return { municipality: null, error: err?.message || 'Could not load municipality.' };
  }
}

export async function fetchPublicMunicipalities(): Promise<{
  municipalities: Municipality[];
  error?: string;
}> {
  try {
    return await fetchPublicMunicipalitiesApi();
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { municipalities: [], error: err?.message || 'Could not load registered municipalities.' };
    }
  }

  try {
    const { data, error } = await supabase
      .from('municipalities')
      .select('*')
      .order('name', { ascending: true });
    if (error) return { municipalities: [], error: error.message };
    return {
      municipalities: (data || []).map(mapMunicipalityFromRow),
    };
  } catch (err: any) {
    return {
      municipalities: [],
      error: err?.message || 'Could not load registered municipalities.',
    };
  }
}

export async function registerWalkInCoupleRemote(params: {
  municipalityId: string;
  groomName?: string;
  brideName?: string;
  groomBirthDate?: string;
  brideBirthDate?: string;
  groomAge?: number;
  brideAge?: number;
  groomNameParts?: Record<string, any>;
  brideNameParts?: Record<string, any>;
  targetWeddingDate?: string;
  isSandbox?: boolean;
}): Promise<{ couple?: CoupleRecord; error?: string }> {
  try {
    return await publicIntakePostApi<{ couple?: CoupleRecord; error?: string }>(
      'registerWalkIn',
      params
    );
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { error: err?.message || 'Unable to register walk-in couple.' };
    }
  }

  const { municipality, error: muniErr } = await fetchMunicipalityPublic(params.municipalityId);
  if (muniErr || !municipality) {
    return { error: muniErr || 'Invalid municipality.' };
  }

  // Enforce sandbox mode automatically for every municipality not yet approved for Live by Super Admin
  let effectiveSandbox = Boolean(params.isSandbox);
  if (!effectiveSandbox) {
    const sandboxCfg = await fetchSandboxConfigPublic();
    if (isMunicipalityInSandboxConfig(sandboxCfg, municipality)) {
      effectiveSandbox = true;
    }
  }

  const prefix = municipality.name.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'ILO';
  const randSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  const regNo = effectiveSandbox ? `SBX-${prefix}-${randSuffix}` : `UPOD-${prefix}-${randSuffix}`;
  const now = new Date().toISOString();

  const initialGroomAnswers: Record<string, any> = {};
  if (params.groomBirthDate) initialGroomAnswers.__birthDate = params.groomBirthDate;
  if (params.groomNameParts) initialGroomAnswers.__nameParts = params.groomNameParts;

  const initialBrideAnswers: Record<string, any> = {};
  if (params.brideBirthDate) initialBrideAnswers.__birthDate = params.brideBirthDate;
  if (params.brideNameParts) initialBrideAnswers.__nameParts = params.brideNameParts;

  const newCouple: CoupleRecord = {
    id: `cpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    registrationNo: regNo,
    municipalityId: municipality.id,
    groomLabel: params.groomName?.trim() || 'Groom (Walk-In)',
    brideLabel: params.brideName?.trim() || 'Bride (Walk-In)',
    groomAge: params.groomAge,
    brideAge: params.brideAge,
    targetWeddingDate: params.targetWeddingDate || undefined,
    status: 'Pending Partner Input',
    intake: {
      groomName: params.groomName?.trim() || '',
      brideName: params.brideName?.trim() || '',
      groomAnswers: initialGroomAnswers,
      brideAnswers: initialBrideAnswers,
      resolutions: {},
    },
    isSandbox: effectiveSandbox,
    createdAt: now,
    updatedAt: now,
  };

  const { error } = await upsertCoupleRemote(newCouple);
  if (error) return { error };
  return { couple: newCouple };
}

export async function upsertMunicipalityRemote(m: Municipality): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertMunicipality', m);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const printTemplatePayload = m.applicantGuide
    ? { ...m.certificateDesign, _applicantGuide: m.applicantGuide }
    : m.certificateDesign;

  const { error } = await supabase.from('municipalities').upsert(
    {
      id: m.id,
      name: m.name,
      province: m.province,
      region: 'Region VI (Western Visayas)',
      congressional_district: m.district,
      municipal_hall_address: m.hallAddress || null,
      contact_number: m.contactNumber || null,
      logo_url: m.logoUrl || null,
      print_template: printTemplatePayload,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function deleteMunicipalityRemote(id: string): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('deleteMunicipality', { id });
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Delete failed.' };
  }

  const { error } = await supabase.from('municipalities').delete().eq('id', id);
  return error ? { error: error.message } : {};
}

export async function upsertUserRemote(u: User): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertUser', u);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const { error } = await supabase.from('users').upsert(
    {
      id: u.id,
      name: u.name,
      email: u.email,
      username: u.username,
      role: u.role,
      municipality_id: u.municipalityId,
      designation: u.designation,
      contact_number: u.contactNumber || null,
      birthday: u.birthday || null,
      sex: u.sex || null,
      office_employed: u.officeEmployed || null,
      educational_attainment: u.educationalAttainment || null,
      course: u.course || null,
      employee_id: u.employeeId || null,
      accreditation_number: u.accreditationNumber || null,
      password: u.passwordHash,
      status: u.status,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function updateOwnProfileRemote(profile: {
  id: string;
  name: string;
  email?: string;
  contactNumber: string;
  birthday: string;
  sex: string;
  designation: string;
  officeEmployed: string;
  educationalAttainment: string;
  course?: string;
  employeeId?: string;
  accreditationNumber?: string;
}): Promise<{ user?: User; error?: string }> {
  try {
    return await staffMutateApi<{ user?: User; error?: string }>('updateOwnProfile', profile);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { error: err?.message || 'Failed to update profile.' };
    }
  }

  const updateFields: Record<string, any> = {
    name: profile.name.trim(),
    contact_number: profile.contactNumber.trim() || null,
    birthday: profile.birthday.trim() || null,
    sex: profile.sex.trim() || null,
    designation: profile.designation.trim(),
    office_employed: profile.officeEmployed.trim() || null,
    educational_attainment: profile.educationalAttainment.trim() || null,
    course: profile.course?.trim() || null,
    accreditation_number: profile.accreditationNumber?.trim() || null,
    updated_at: new Date().toISOString(),
  };
  if (profile.email !== undefined && profile.email.trim()) {
    updateFields.email = profile.email.trim().toLowerCase();
  }
  if (profile.employeeId !== undefined) {
    updateFields.employee_id = profile.employeeId.trim() || null;
  }

  const { data, error } = await supabase
    .from('users')
    .update(updateFields)
    .eq('id', profile.id)
    .select('*')
    .single();
  if (error || !data) return { error: error?.message || 'Failed to update profile.' };
  return { user: mapUserFromRow(data) };
}

export async function deleteUserRemote(id: string): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('deleteUser', { id });
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Delete failed.' };
  }

  const { error } = await supabase.from('users').delete().eq('id', id);
  return error ? { error: error.message } : {};
}

export async function upsertCounselorRemote(c: Counselor): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertCounselor', c);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const cleanEmail =
    typeof c.email === 'string' && !c.email.startsWith(ACCRED_META_PREFIX) ? c.email.trim() : '';

  // Write to live accreditation_date / accreditation_expiry / birthday columns without overwriting counselor email
  const cleanBirthday = typeof c.birthday === 'string' ? c.birthday.trim() : '';
  const withLiveCols = await supabase.from('counselors').upsert(
    {
      id: c.id,
      municipality_id: c.municipalityId,
      name: c.name,
      title: c.title,
      department: c.department,
      accreditation_number: c.accreditationNumber,
      accreditation_level: c.accreditationLevel,
      accreditation_date: c.accreditationDateGranted || null,
      accreditation_expiry: c.accreditationValidUntil || null,
      birthday: cleanBirthday || null,
      contact: c.contact,
      email: cleanEmail,
      status: c.status,
    },
    { onConflict: 'id' }
  );

  if (!withLiveCols.error) {
    return {};
  }

  const msg = withLiveCols.error.message || '';
  if (
    msg.includes('accreditation_date') ||
    msg.includes('accreditation_expiry') ||
    withLiveCols.error.code === '42703' ||
    withLiveCols.error.code === 'PGRST204'
  ) {
    const encodedDates = encodeAccreditationDates(
      c.accreditationDateGranted,
      c.accreditationValidUntil
    );
    const fallback = await supabase.from('counselors').upsert(
      {
        id: c.id,
        municipality_id: c.municipalityId,
        name: c.name,
        title: c.title,
        department: c.department,
        accreditation_number: c.accreditationNumber,
        accreditation_level: c.accreditationLevel,
        contact: c.contact,
        email: cleanEmail || encodedDates,
        status: c.status,
      },
      { onConflict: 'id' }
    );
    return fallback.error ? { error: fallback.error.message } : {};
  }

  return { error: msg };
}

export async function deleteCounselorRemote(id: string): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('deleteCounselor', { id });
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Delete failed.' };
  }

  const { error } = await supabase.from('counselors').delete().eq('id', id);
  return error ? { error: error.message } : {};
}

export async function upsertCoupleRemote(cp: CoupleRecord): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertCouple', cp);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const primaryCert = cp.orientationCertificate || cp.counselingCertificate || cp.certificate;
  const certificatePayload =
    primaryCert || cp.orientationCertificate || cp.counselingCertificate
      ? {
          ...(primaryCert || {}),
          ...(cp.orientationCertificate
            ? { orientationCertificate: cp.orientationCertificate }
            : {}),
          ...(cp.counselingCertificate
            ? { counselingCertificate: cp.counselingCertificate }
            : {}),
        }
      : null;

  const questionnairePayload = cp.isSandbox
    ? { ...cp.intake, _isSandbox: true }
    : { ...cp.intake, _isSandbox: false };

  const { error } = await supabase.from('couples').upsert(
    {
      id: cp.id,
      registration_no: cp.registrationNo,
      municipality_id: cp.municipalityId,
      groom: { fullName: cp.groomLabel, age: cp.groomAge ?? null },
      bride: { fullName: cp.brideLabel, age: cp.brideAge ?? null },
      registration_date: cp.createdAt,
      scheduled_session_id: cp.scheduledSessionId || null,
      target_wedding_date: cp.targetWeddingDate || null,
      status: cp.status,
      questionnaire_responses: questionnairePayload,
      certificate: certificatePayload,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

/**
 * Safely merges only ONE partner's phone submission onto the latest database row
 * so simultaneous phone submissions from Bride and Groom never overwrite each other!
 */
export async function submitPartnerAnswersRemote(params: {
  coupleId: string;
  party: 'groom' | 'bride';
  partnerName: string;
  partnerAge?: number;
  answers: Record<string, any>;
  fields: FormQuestionField[];
  evaluateConflicts: (
    fields: FormQuestionField[],
    intake: CoupleRecord['intake']
  ) => { unresolvedCount: number };
}): Promise<{ couple?: CoupleRecord; error?: string }> {
  const { coupleId, party, partnerName, partnerAge, answers, fields, evaluateConflicts } = params;

  try {
    return await publicIntakePostApi<{ couple?: CoupleRecord; error?: string }>(
      'submitPartnerAnswers',
      { coupleId, party, partnerName, partnerAge, answers, fields }
    );
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { error: err?.message || 'Submission failed.' };
    }
  }

  const { data: latestRow, error: fetchErr } = await supabase
    .from('couples')
    .select('*')
    .eq('id', coupleId)
    .single();

  if (fetchErr || !latestRow) {
    return { error: fetchErr?.message || 'Couple record not found.' };
  }

  const latestCouple = mapCoupleFromRow(latestRow);
  const nowIso = new Date().toISOString();

  const nextGroomAnswers =
    party === 'groom'
      ? { ...latestCouple.intake.groomAnswers, ...answers }
      : latestCouple.intake.groomAnswers;
  const nextBrideAnswers =
    party === 'bride'
      ? { ...latestCouple.intake.brideAnswers, ...answers }
      : latestCouple.intake.brideAnswers;

  // Enforce per-municipality "at least 1 resident" policy in direct-Supabase fallback mode too
  if (latestCouple.municipalityId) {
    const { data: muniRow } = await supabase
      .from('municipalities')
      .select('*')
      .eq('id', latestCouple.municipalityId)
      .maybeSingle();
    if (muniRow) {
      const applyingMuni = mapMunicipalityFromRow(muniRow);
      const otherSubmitted =
        party === 'groom'
          ? Boolean(latestCouple.intake.brideSubmittedAt)
          : Boolean(latestCouple.intake.groomSubmittedAt);
      const residencyEval = evaluatePart1ResidencyPolicy({
        municipality: applyingMuni,
        fields,
        incomingAnswers: party === 'groom' ? nextGroomAnswers : nextBrideAnswers,
        otherPartnerAnswers: party === 'groom' ? nextBrideAnswers : nextGroomAnswers,
        otherPartnerSubmitted: otherSubmitted,
      });
      if (!residencyEval.allowed && residencyEval.error) {
        return { error: residencyEval.error };
      }
    }
  }

  const nextResolutions = { ...(latestCouple.intake.resolutions || {}) };
  for (const key of Object.keys(answers)) {
    if (nextResolutions[key] && !doAnswersMatch(nextGroomAnswers[key], nextBrideAnswers[key])) {
      delete nextResolutions[key];
    }
  }

  const mergedIntake = {
    ...latestCouple.intake,
    groomName: party === 'groom' ? partnerName || latestCouple.intake.groomName : latestCouple.intake.groomName,
    brideName: party === 'bride' ? partnerName || latestCouple.intake.brideName : latestCouple.intake.brideName,
    groomSubmittedAt: party === 'groom' ? nowIso : latestCouple.intake.groomSubmittedAt,
    brideSubmittedAt: party === 'bride' ? nowIso : latestCouple.intake.brideSubmittedAt,
    groomAnswers: nextGroomAnswers,
    brideAnswers: nextBrideAnswers,
    resolutions: nextResolutions,
  };

  const { unresolvedCount } = evaluateConflicts(fields, mergedIntake);
  const bothSubmitted = Boolean(mergedIntake.groomSubmittedAt && mergedIntake.brideSubmittedAt);

  let nextStatus = latestCouple.status;
  if (nextStatus === 'Pending Partner Input' || nextStatus === 'Conflict Detected' || nextStatus === 'Verified & Ready') {
    if (unresolvedCount > 0) {
      nextStatus = 'Conflict Detected';
    } else if (bothSubmitted) {
      nextStatus = 'Verified & Ready';
    } else {
      nextStatus = 'Pending Partner Input';
    }
  }

  const updatedCouple: CoupleRecord = {
    ...latestCouple,
    groomLabel: party === 'groom' && partnerName ? partnerName : latestCouple.groomLabel,
    brideLabel: party === 'bride' && partnerName ? partnerName : latestCouple.brideLabel,
    groomAge: party === 'groom' && partnerAge !== undefined ? partnerAge : latestCouple.groomAge,
    brideAge: party === 'bride' && partnerAge !== undefined ? partnerAge : latestCouple.brideAge,
    status: nextStatus,
    intake: mergedIntake,
    updatedAt: nowIso,
  };

  const { error: saveErr } = await upsertCoupleRemote(updatedCouple);
  if (saveErr) return { error: saveErr };
  return { couple: updatedCouple };
}

/**
 * Verifies a partner's 4-digit In-Office Part 2 PIN against Supabase without exposing the partner's PIN or answers.
 */
export async function verifyPart2PinRemote(params: {
  coupleId: string;
  party: 'groom' | 'bride';
  pin: string;
}): Promise<{ valid: boolean; error?: string }> {
  const { coupleId, party, pin } = params;
  const cleanPin = pin.trim();
  if (!cleanPin) return { valid: false, error: 'Enter your 4-digit office PIN.' };

  try {
    return await publicIntakePostApi<{ valid: boolean; error?: string }>('verifyPart2Pin', {
      coupleId,
      party,
      pin: cleanPin,
    });
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { valid: false, error: err?.message || 'PIN verification failed.' };
    }
  }

  const { data: row, error } = await supabase
    .from('couples')
    .select('*')
    .eq('id', coupleId)
    .single();

  if (error || !row) {
    return { valid: false, error: error?.message || 'Couple record not found.' };
  }

  const couple = mapCoupleFromRow(row);
  if (!couple.intake.part2Unlocked) {
    return { valid: false, error: 'Part 2 is not unlocked yet. Please check in at the municipal PMOC desk.' };
  }

  const alreadySubmitted =
    party === 'groom'
      ? Boolean(couple.intake.part2GroomSubmittedAt)
      : Boolean(couple.intake.part2BrideSubmittedAt);
  if (alreadySubmitted) {
    return { valid: false, error: 'Your Part 2 responses are already sealed and cannot be reopened.' };
  }

  const expectedPin =
    party === 'groom' ? couple.intake.part2GroomPin : couple.intake.part2BridePin;

  if (!expectedPin || expectedPin !== cleanPin) {
    return { valid: false, error: 'Incorrect PIN. Please check your personal PIN with the municipal encoder.' };
  }

  return { valid: true };
}

/**
 * Submits Part 2 In-Office Supervised Assessment for one partner, immediately sealing it and invalidating their PIN.
 */
export async function submitPart2AnswersRemote(params: {
  coupleId: string;
  party: 'groom' | 'bride';
  pin?: string;
  answers: Record<string, any>;
  via: 'phone' | 'kiosk' | 'paper_staff';
  bypassPinForStaff?: boolean;
}): Promise<{ couple?: CoupleRecord; error?: string }> {
  const { coupleId, party, pin, answers, via, bypassPinForStaff } = params;

  try {
    if (bypassPinForStaff) {
      return await staffMutateApi<{ couple?: CoupleRecord; error?: string }>('submitPart2Staff', {
        coupleId,
        party,
        answers,
        via,
      });
    }
    return await publicIntakePostApi<{ couple?: CoupleRecord; error?: string }>(
      'submitPart2Answers',
      { coupleId, party, pin, answers, via }
    );
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { error: err?.message || 'Part 2 submission failed.' };
    }
  }

  const { data: latestRow, error: fetchErr } = await supabase
    .from('couples')
    .select('*')
    .eq('id', coupleId)
    .single();

  if (fetchErr || !latestRow) {
    return { error: fetchErr?.message || 'Couple record not found.' };
  }

  const latestCouple = mapCoupleFromRow(latestRow);

  if (!bypassPinForStaff) {
    if (!latestCouple.intake.part2Unlocked) {
      return { error: 'Part 2 has not been unlocked by the office yet.' };
    }
    const alreadySubmitted =
      party === 'groom'
        ? Boolean(latestCouple.intake.part2GroomSubmittedAt)
        : Boolean(latestCouple.intake.part2BrideSubmittedAt);
    if (alreadySubmitted) {
      return { error: 'Part 2 has already been sealed for this partner.' };
    }
    const expectedPin =
      party === 'groom'
        ? latestCouple.intake.part2GroomPin
        : latestCouple.intake.part2BridePin;
    if (!expectedPin || expectedPin !== (pin || '').trim()) {
      return { error: 'Invalid or expired office PIN.' };
    }
  }

  const nowIso = new Date().toISOString();
  const nextIntake = {
    ...latestCouple.intake,
    part2GroomSubmittedAt:
      party === 'groom' ? nowIso : latestCouple.intake.part2GroomSubmittedAt,
    part2BrideSubmittedAt:
      party === 'bride' ? nowIso : latestCouple.intake.part2BrideSubmittedAt,
    part2GroomVia: party === 'groom' ? via : latestCouple.intake.part2GroomVia,
    part2BrideVia: party === 'bride' ? via : latestCouple.intake.part2BrideVia,
    part2GroomAnswers:
      party === 'groom'
        ? { ...(latestCouple.intake.part2GroomAnswers || {}), ...answers }
        : latestCouple.intake.part2GroomAnswers || {},
    part2BrideAnswers:
      party === 'bride'
        ? { ...(latestCouple.intake.part2BrideAnswers || {}), ...answers }
        : latestCouple.intake.part2BrideAnswers || {},
    // Consume PIN once submitted unless entered by staff override
    part2GroomPin:
      party === 'groom' && !bypassPinForStaff ? undefined : latestCouple.intake.part2GroomPin,
    part2BridePin:
      party === 'bride' && !bypassPinForStaff ? undefined : latestCouple.intake.part2BridePin,
  };

  const updatedCouple: CoupleRecord = {
    ...latestCouple,
    intake: nextIntake,
    updatedAt: nowIso,
  };

  const { error: saveErr } = await upsertCoupleRemote(updatedCouple);
  if (saveErr) return { error: saveErr };
  return { couple: updatedCouple };
}

/**
 * Atomically unlocks Part 2 for a couple by reading the latest row server-side first,
 * preserving any partner Part 2 submission that may have arrived while the staff screen was open.
 */
export async function unlockPart2CoupleRemote(
  coupleId: string,
  unlockedBy = 'Municipal Staff'
): Promise<{ couple?: CoupleRecord; error?: string }> {
  try {
    return await staffMutateApi<{ couple?: CoupleRecord; error?: string }>('unlockPart2', {
      coupleId,
    });
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { error: err?.message || 'Could not unlock Part 2 PINs.' };
    }
  }

  const { data: latestRow, error: fetchErr } = await supabase
    .from('couples')
    .select('*')
    .eq('id', coupleId)
    .single();
  if (fetchErr || !latestRow) {
    return { error: fetchErr?.message || 'Couple record not found.' };
  }

  const latestCouple = mapCoupleFromRow(latestRow);
  const groomPin = latestCouple.intake.part2GroomSubmittedAt
    ? undefined
    : latestCouple.intake.part2GroomPin || generateSecurePin();
  const bridePin = latestCouple.intake.part2BrideSubmittedAt
    ? undefined
    : latestCouple.intake.part2BridePin || generateSecurePin(groomPin);
  const nowIso = new Date().toISOString();

  const updatedCouple: CoupleRecord = {
    ...latestCouple,
    intake: {
      ...latestCouple.intake,
      part2Unlocked: true,
      part2UnlockedAt: latestCouple.intake.part2UnlockedAt || nowIso,
      part2UnlockedBy: unlockedBy,
      part2GroomPin: groomPin,
      part2BridePin: bridePin,
    },
    updatedAt: nowIso,
  };

  const { error: saveErr } = await upsertCoupleRemote(updatedCouple);
  if (saveErr) return { error: saveErr };
  return { couple: updatedCouple };
}

/**
 * Atomically regenerates a single partner's Part 2 PIN server-side without overwriting
 * the other partner's Part 1 or Part 2 submission.
 */
export async function regeneratePartnerPinRemote(
  coupleId: string,
  party: 'groom' | 'bride',
  unlockedBy = 'Municipal Staff'
): Promise<{ couple?: CoupleRecord; error?: string }> {
  try {
    return await staffMutateApi<{ couple?: CoupleRecord; error?: string }>(
      'regeneratePartnerPin',
      { coupleId, party }
    );
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { error: err?.message || 'Could not regenerate office PIN.' };
    }
  }

  const { data: latestRow, error: fetchErr } = await supabase
    .from('couples')
    .select('*')
    .eq('id', coupleId)
    .single();
  if (fetchErr || !latestRow) {
    return { error: fetchErr?.message || 'Couple record not found.' };
  }

  const latestCouple = mapCoupleFromRow(latestRow);
  const alreadySubmitted =
    party === 'groom'
      ? Boolean(latestCouple.intake.part2GroomSubmittedAt)
      : Boolean(latestCouple.intake.part2BrideSubmittedAt);
  if (alreadySubmitted) {
    return {
      error: `The ${party === 'groom' ? 'Groom' : 'Bride'} has already sealed Part 2 — PIN is no longer needed.`,
    };
  }

  const otherPin =
    party === 'groom' ? latestCouple.intake.part2BridePin : latestCouple.intake.part2GroomPin;
  const newPin = generateSecurePin(otherPin);
  const nowIso = new Date().toISOString();

  const updatedCouple: CoupleRecord = {
    ...latestCouple,
    intake: {
      ...latestCouple.intake,
      part2Unlocked: true,
      part2UnlockedAt: latestCouple.intake.part2UnlockedAt || nowIso,
      part2UnlockedBy: unlockedBy,
      part2GroomPin: party === 'groom' ? newPin : latestCouple.intake.part2GroomPin,
      part2BridePin: party === 'bride' ? newPin : latestCouple.intake.part2BridePin,
    },
    updatedAt: nowIso,
  };

  const { error: saveErr } = await upsertCoupleRemote(updatedCouple);
  if (saveErr) return { error: saveErr };
  return { couple: updatedCouple };
}

export async function deleteCoupleRemote(id: string): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('deleteCouple', { id });
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Delete failed.' };
  }

  const { error } = await supabase.from('couples').delete().eq('id', id);
  return error ? { error: error.message } : {};
}

export async function upsertSessionRemote(s: PMOCSession): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertSession', s);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const normalizedCode =
    s.isSandbox && !s.sessionCode.trim().toUpperCase().startsWith('SBX-')
      ? `SBX-${s.sessionCode.trim()}`
      : s.sessionCode.trim();

  const cleanOrient = Array.from(
    new Set((s.orientationCounselorIds || []).map((id) => id.trim()).filter(Boolean))
  );
  const cleanCounsel = Array.from(
    new Set((s.counselingCounselorIds || []).map((id) => id.trim()).filter(Boolean))
  );
  const primaryLead =
    s.leadCounselorId?.trim() || cleanOrient[0] || cleanCounsel[0] || '';
  const plainCo = Array.from(
    new Set(
      [...(s.coCounselorIds || []), ...cleanOrient, ...cleanCounsel]
        .map((id) => id.trim())
        .filter(
          (id) =>
            id &&
            id !== primaryLead &&
            !id.startsWith('pmo:') &&
            !id.startsWith('pmc:') &&
            !id.startsWith('pmct:') &&
            !id.startsWith('xfer:') &&
            !id.startsWith('pend:')
        )
    )
  );
  const encodedPmcTime =
    s.counselingStartTime && s.counselingStartTime.trim()
      ? [`pmct:${s.counselingStartTime.trim()}`]
      : [];
  const encodedTransfer =
    s.pendingTransfer && /^\d{4}-\d{2}-\d{2}$/.test(s.pendingTransfer.targetDate)
      ? [
          `xfer:${JSON.stringify({
            targetDate: s.pendingTransfer.targetDate,
            requestedBy: s.pendingTransfer.requestedBy,
            requestedById: s.pendingTransfer.requestedById,
            requestedAt: s.pendingTransfer.requestedAt,
          })}`,
        ]
      : [];
  const encodedApproval = s.pendingApproval
    ? [
        `pend:${JSON.stringify({
          requestedBy: s.pendingApproval.requestedBy,
          requestedById: s.pendingApproval.requestedById,
          requestedAt: s.pendingApproval.requestedAt,
        })}`,
      ]
    : [];
  const encodedCoCounselors = [
    ...plainCo,
    ...cleanOrient.map((id) => `pmo:${id}`),
    ...cleanCounsel.map((id) => `pmc:${id}`),
    ...encodedPmcTime,
    ...encodedTransfer,
    ...encodedApproval,
  ];

  const { error } = await supabase.from('sessions').upsert(
    {
      id: s.id,
      session_code: normalizedCode,
      municipality_id: s.municipalityId,
      date: s.date,
      start_time: s.startTime,
      end_time: s.endTime,
      venue: s.venue,
      track: s.track,
      lead_counselor_id: primaryLead,
      co_counselor_ids: encodedCoCounselors,
      max_capacity: s.maxCapacity,
      enrolled_couple_ids: s.enrolledCoupleIds,
      status: s.status,
      notes: s.notes || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function deleteSessionRemote(id: string): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('deleteSession', { id });
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Delete failed.' };
  }

  const { error } = await supabase.from('sessions').delete().eq('id', id);
  return error ? { error: error.message } : {};
}

export const DEFAULT_RECOMMENDED_SANDBOX_DAYS = 14;

export function normalizeSandboxConfig(raw: any, rowUpdatedAt?: string): SandboxConfig {
  const sandboxDistricts = Array.isArray(raw?.sandboxDistricts)
    ? raw.sandboxDistricts.filter((d: unknown): d is string => typeof d === 'string')
    : [];
  const liveMunicipalityIds: string[] = Array.isArray(raw?.liveMunicipalityIds)
    ? Array.from(
        new Set<string>(
          raw.liveMunicipalityIds.filter((id: unknown): id is string => typeof id === 'string')
        )
      )
    : [];

  const municipalitySandboxSince: Record<string, string> = {};
  if (raw?.municipalitySandboxSince && typeof raw.municipalitySandboxSince === 'object') {
    for (const [k, v] of Object.entries(raw.municipalitySandboxSince)) {
      if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
        municipalitySandboxSince[k] = v;
      }
    }
  }

  const liveRequests: Record<string, LiveGoRequest> = {};
  if (raw?.liveRequests && typeof raw.liveRequests === 'object') {
    for (const [muniId, req] of Object.entries(raw.liveRequests as Record<string, any>)) {
      if (
        req &&
        typeof req === 'object' &&
        typeof req.requestedBy === 'string' &&
        typeof req.requestedAt === 'string'
      ) {
        liveRequests[muniId] = {
          municipalityId: typeof req.municipalityId === 'string' ? req.municipalityId : muniId,
          requestedBy: req.requestedBy,
          requestedById: typeof req.requestedById === 'string' ? req.requestedById : '',
          requestedAt: req.requestedAt,
          note: typeof req.note === 'string' ? req.note : undefined,
        };
      }
    }
  }

  const liveDecisions: Record<string, LiveGoDecision> = {};
  if (raw?.liveDecisions && typeof raw.liveDecisions === 'object') {
    for (const [muniId, dec] of Object.entries(raw.liveDecisions as Record<string, any>)) {
      if (
        dec &&
        typeof dec === 'object' &&
        dec.status === 'declined' &&
        typeof dec.decidedBy === 'string' &&
        typeof dec.decidedAt === 'string'
      ) {
        liveDecisions[muniId] = {
          status: 'declined',
          decidedBy: dec.decidedBy,
          decidedAt: dec.decidedAt,
          note: typeof dec.note === 'string' ? dec.note : undefined,
        };
      }
    }
  }

  const recommendedSandboxDays =
    typeof raw?.recommendedSandboxDays === 'number' &&
    Number.isFinite(raw.recommendedSandboxDays) &&
    raw.recommendedSandboxDays >= 0
      ? Math.min(90, Math.floor(raw.recommendedSandboxDays))
      : DEFAULT_RECOMMENDED_SANDBOX_DAYS;

  return {
    sandboxDistricts,
    liveMunicipalityIds,
    municipalitySandboxSince,
    liveRequests,
    liveDecisions,
    recommendedSandboxDays,
    updatedAt: rowUpdatedAt || (typeof raw?.updatedAt === 'string' ? raw.updatedAt : ''),
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

/**
 * Sandbox-by-default policy:
 * Every municipality (existing & newly added) operates in SANDBOX / TRAINING MODE
 * until explicitly approved for LIVE production by Super Admin (`liveMunicipalityIds`).
 */
export function isMunicipalityInSandboxConfig(
  cfg: SandboxConfig | null | undefined,
  municipality: { id: string; district?: string } | null | undefined
): boolean {
  if (!municipality) return true;
  if (municipality.district && (cfg?.sandboxDistricts || []).includes(municipality.district)) {
    return true;
  }
  const liveIds = cfg?.liveMunicipalityIds || [];
  return !liveIds.includes(municipality.id);
}

export async function fetchSandboxConfigPublic(): Promise<SandboxConfig> {
  try {
    const boot = await fetchPublicBootstrapApi();
    if (boot.success && boot.data?.sandboxConfig) {
      return boot.data.sandboxConfig;
    }
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return normalizeSandboxConfig(null);
    }
  }

  if (!isSupabaseConfigured()) {
    return normalizeSandboxConfig(null);
  }
  try {
    const { data, error } = await supabase
      .from('questionnaire_configs')
      .select('categories, updated_at')
      .eq('id', 'app_sandbox_config')
      .maybeSingle();
    if (error || !data?.categories) {
      return normalizeSandboxConfig(null);
    }
    return normalizeSandboxConfig(data.categories, data.updated_at);
  } catch {
    return normalizeSandboxConfig(null);
  }
}

export async function upsertSandboxConfigRemote(
  config: SandboxConfig
): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertSandboxConfig', config);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const updatedAt = config.updatedAt || new Date().toISOString();
  const payload = {
    isSandboxConfig: true,
    sandboxDistricts: Array.from(new Set(config.sandboxDistricts || [])),
    liveMunicipalityIds: Array.from(new Set(config.liveMunicipalityIds || [])),
    municipalitySandboxSince: config.municipalitySandboxSince || {},
    liveRequests: config.liveRequests || {},
    liveDecisions: config.liveDecisions || {},
    recommendedSandboxDays:
      typeof config.recommendedSandboxDays === 'number'
        ? config.recommendedSandboxDays
        : DEFAULT_RECOMMENDED_SANDBOX_DAYS,
    updatedAt,
    updatedBy: config.updatedBy || 'Super Admin',
  };
  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_sandbox_config',
      categories: payload,
      updated_at: updatedAt,
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export function normalizeDelegationConfig(
  raw: any,
  fallbackUpdatedAt?: string
): StaffDelegationConfig {
  const validKinds = new Set([
    'encoder_temp_muni',
    'supervisor_temp_scope',
    'temp_district_supervisor',
  ]);
  const temporaryAssignments: TemporaryStaffAssignment[] = Array.isArray(
    raw?.temporaryAssignments
  )
    ? raw.temporaryAssignments
        .filter(
          (item: any) =>
            item &&
            typeof item.id === 'string' &&
            typeof item.userId === 'string' &&
            typeof item.targetScope === 'string' &&
            validKinds.has(item.kind)
        )
        .map((item: any) => ({
          id: String(item.id),
          userId: String(item.userId),
          targetScope: String(item.targetScope),
          kind: item.kind,
          assignedBy: String(item.assignedBy || 'Staff'),
          assignedById: String(item.assignedById || ''),
          assignedAt: String(item.assignedAt || new Date().toISOString()),
          note: typeof item.note === 'string' && item.note.trim() ? item.note.trim() : undefined,
        }))
    : [];

  const counselorLendings: CounselorLendingRecord[] = Array.isArray(raw?.counselorLendings)
    ? raw.counselorLendings
        .filter(
          (item: any) =>
            item &&
            typeof item.id === 'string' &&
            typeof item.counselorId === 'string' &&
            typeof item.fromMunicipalityId === 'string' &&
            typeof item.toMunicipalityId === 'string'
        )
        .map((item: any) => ({
          id: String(item.id),
          counselorId: String(item.counselorId),
          fromMunicipalityId: String(item.fromMunicipalityId),
          toMunicipalityId: String(item.toMunicipalityId),
          district: String(item.district || ''),
          assignedBy: String(item.assignedBy || 'District Supervisor'),
          assignedById: String(item.assignedById || ''),
          assignedAt: String(item.assignedAt || new Date().toISOString()),
          note: typeof item.note === 'string' && item.note.trim() ? item.note.trim() : undefined,
        }))
    : [];

  return {
    temporaryAssignments,
    counselorLendings,
    updatedAt:
      (typeof raw?.updatedAt === 'string' && raw.updatedAt) ||
      fallbackUpdatedAt ||
      new Date().toISOString(),
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

export async function upsertDelegationConfigRemote(
  config: StaffDelegationConfig
): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertDelegationConfig', config);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const updatedAt = config.updatedAt || new Date().toISOString();
  const payload = {
    isStaffDelegationConfig: true,
    temporaryAssignments: config.temporaryAssignments || [],
    counselorLendings: config.counselorLendings || [],
    updatedAt,
    updatedBy: config.updatedBy || 'Staff',
  };
  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_delegation_config',
      categories: payload,
      updated_at: updatedAt,
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

const VALID_NOTICE_SEVERITIES = new Set<BannerNoticeSeverity>(['warning', 'reminder']);
const VALID_NOTICE_ROLES = new Set<BannerNoticeTargetRole>([
  'district_supervisor',
  'municipal_encoder',
  'municipal_assistant',
]);
const VALID_NOTICE_SCOPE_MODES = new Set<BannerNoticeScopeMode>([
  'all_authorized',
  'districts',
  'municipalities',
  'mixed',
]);

export function normalizeBannerNoticesConfig(
  raw: any,
  fallbackUpdatedAt?: string
): BannerNoticesConfig {
  const notices: StaffBannerNotice[] = Array.isArray(raw?.notices)
    ? raw.notices
        .filter(
          (n: any) =>
            n &&
            typeof n === 'object' &&
            typeof n.id === 'string' &&
            typeof n.title === 'string' &&
            n.title.trim() &&
            typeof n.message === 'string' &&
            n.message.trim() &&
            typeof n.expiresAt === 'string' &&
            !Number.isNaN(Date.parse(n.expiresAt))
        )
        .map((n: any): StaffBannerNotice => {
          const severity: BannerNoticeSeverity = VALID_NOTICE_SEVERITIES.has(n.severity)
            ? n.severity
            : 'reminder';
          const targetRoles: BannerNoticeTargetRole[] = Array.isArray(n.targetRoles)
            ? Array.from(
                new Set(
                  n.targetRoles.filter((r: any): r is BannerNoticeTargetRole =>
                    VALID_NOTICE_ROLES.has(r)
                  )
                )
              )
            : ['municipal_encoder'];
          const scopeMode: BannerNoticeScopeMode = VALID_NOTICE_SCOPE_MODES.has(n.scopeMode)
            ? n.scopeMode
            : 'all_authorized';
          const targetDistricts: string[] = Array.isArray(n.targetDistricts)
            ? Array.from(
                new Set<string>(
                  n.targetDistricts
                    .filter((d: unknown): d is string => typeof d === 'string' && d.trim().length > 0)
                    .map((d: string) => d.trim())
                )
              )
            : [];
          const targetMunicipalityIds: string[] = Array.isArray(n.targetMunicipalityIds)
            ? Array.from(
                new Set<string>(
                  n.targetMunicipalityIds
                    .filter((m: unknown): m is string => typeof m === 'string' && m.trim().length > 0)
                    .map((m: string) => m.trim())
                )
              )
            : [];
          const authorDistrictScope: string[] | undefined = Array.isArray(n.authorDistrictScope)
            ? Array.from(
                new Set<string>(
                  n.authorDistrictScope
                    .filter((d: unknown): d is string => typeof d === 'string' && d.trim().length > 0)
                    .map((d: string) => d.trim())
                )
              )
            : undefined;
          const createdByRole =
            n.createdByRole === 'super_admin' ||
            n.createdByRole === 'province_manager' ||
            n.createdByRole === 'district_supervisor'
              ? n.createdByRole
              : 'province_manager';

          return {
            id: n.id,
            severity,
            title: n.title.trim(),
            message: n.message.trim(),
            targetRoles: targetRoles.length > 0 ? targetRoles : ['municipal_encoder'],
            scopeMode,
            targetDistricts,
            targetMunicipalityIds,
            authorDistrictScope:
              authorDistrictScope && authorDistrictScope.length > 0
                ? authorDistrictScope
                : undefined,
            expiresAt: n.expiresAt,
            manuallyExpiredAt:
              typeof n.manuallyExpiredAt === 'string' && n.manuallyExpiredAt
                ? n.manuallyExpiredAt
                : undefined,
            createdByUserId: typeof n.createdByUserId === 'string' ? n.createdByUserId : '',
            createdByName:
              typeof n.createdByName === 'string' && n.createdByName.trim()
                ? n.createdByName.trim()
                : 'Staff',
            createdByRole,
            createdAt:
              typeof n.createdAt === 'string' && n.createdAt
                ? n.createdAt
                : new Date().toISOString(),
            updatedAt:
              typeof n.updatedAt === 'string' && n.updatedAt
                ? n.updatedAt
                : new Date().toISOString(),
          };
        })
    : [];

  return {
    notices,
    updatedAt:
      (typeof raw?.updatedAt === 'string' && raw.updatedAt) ||
      fallbackUpdatedAt ||
      new Date().toISOString(),
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

export async function upsertBannerNoticesConfigRemote(
  config: BannerNoticesConfig
): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertBannerNoticesConfig', config);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const updatedAt = config.updatedAt || new Date().toISOString();
  const payload = {
    isBannerNoticesConfig: true,
    notices: config.notices || [],
    updatedAt,
    updatedBy: config.updatedBy || 'Staff',
  };
  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_banner_notices',
      categories: payload,
      updated_at: updatedAt,
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

const VALID_CALENDAR_NOTE_KINDS = new Set<CalendarNoteKind>([
  'lgu_no_work',
  'official_activity',
  'district_meeting',
  'general_conference',
  'rp_lecture',
  'ahyd_lecture',
  'other_event',
]);
const VALID_CALENDAR_NOTE_SCOPES = new Set<CalendarNoteScopeType>([
  'all',
  'districts',
  'municipalities',
]);
const VALID_USER_ROLES = new Set<UserRole>([
  'super_admin',
  'province_manager',
  'district_supervisor',
  'municipal_encoder',
  'municipal_assistant',
]);

export function normalizeCalendarNotesConfig(
  raw: any,
  fallbackUpdatedAt?: string
): CalendarNotesConfig {
  const notes: CalendarNoteRecord[] = Array.isArray(raw?.notes)
    ? raw.notes
        .filter(
          (n: any) =>
            n &&
            typeof n === 'object' &&
            typeof n.id === 'string' &&
            typeof n.title === 'string' &&
            n.title.trim() &&
            typeof n.startDate === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(n.startDate)
        )
        .map((n: any): CalendarNoteRecord => {
          const kind: CalendarNoteKind = VALID_CALENDAR_NOTE_KINDS.has(n.kind)
            ? n.kind
            : 'lgu_no_work';
          const scopeType: CalendarNoteScopeType = VALID_CALENDAR_NOTE_SCOPES.has(n.scopeType)
            ? n.scopeType
            : 'municipalities';
          const endDate =
            typeof n.endDate === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(n.endDate) &&
            n.endDate >= n.startDate
              ? n.endDate
              : n.startDate;
          const targetDistricts: string[] = Array.isArray(n.targetDistricts)
            ? Array.from(
                new Set<string>(
                  n.targetDistricts
                    .filter((d: unknown): d is string => typeof d === 'string' && d.trim().length > 0)
                    .map((d: string) => d.trim())
                )
              )
            : [];
          const targetMunicipalityIds: string[] = Array.isArray(n.targetMunicipalityIds)
            ? Array.from(
                new Set<string>(
                  n.targetMunicipalityIds
                    .filter((m: unknown): m is string => typeof m === 'string' && m.trim().length > 0)
                    .map((m: string) => m.trim())
                )
              )
            : [];
          const authorDistrictScope: string[] | undefined = Array.isArray(n.authorDistrictScope)
            ? Array.from(
                new Set<string>(
                  n.authorDistrictScope
                    .filter((d: unknown): d is string => typeof d === 'string' && d.trim().length > 0)
                    .map((d: string) => d.trim())
                )
              )
            : undefined;
          const createdByRole: UserRole = VALID_USER_ROLES.has(n.createdByRole)
            ? n.createdByRole
            : 'municipal_encoder';
          const attendees = Array.isArray(n.attendees)
            ? n.attendees
                .filter(
                  (a: any) =>
                    a &&
                    typeof a === 'object' &&
                    typeof a.userId === 'string' &&
                    a.userId.trim().length > 0
                )
                .map((a: any) => ({
                  userId: a.userId.trim(),
                  userName:
                    typeof a.userName === 'string' && a.userName.trim()
                      ? a.userName.trim()
                      : 'Staff',
                  role: VALID_USER_ROLES.has(a.role) ? a.role : 'municipal_encoder',
                  municipalityName:
                    typeof a.municipalityName === 'string' && a.municipalityName.trim()
                      ? a.municipalityName.trim()
                      : undefined,
                  district:
                    typeof a.district === 'string' && a.district.trim()
                      ? a.district.trim()
                      : undefined,
                  respondedAt:
                    typeof a.respondedAt === 'string' && a.respondedAt
                      ? a.respondedAt
                      : new Date().toISOString(),
                }))
            : [];

          return {
            id: n.id,
            kind,
            title: n.title.trim(),
            description:
              typeof n.description === 'string' && n.description.trim()
                ? n.description.trim()
                : undefined,
            startDate: n.startDate,
            endDate,
            isWholeMonth: Boolean(n.isWholeMonth),
            startTime:
              typeof n.startTime === 'string' && n.startTime.trim()
                ? n.startTime.trim()
                : undefined,
            endTime:
              typeof n.endTime === 'string' && n.endTime.trim()
                ? n.endTime.trim()
                : undefined,
            venue:
              typeof n.venue === 'string' && n.venue.trim() ? n.venue.trim() : undefined,
            attendees: attendees.length > 0 ? attendees : undefined,
            scopeType,
            targetDistricts,
            targetMunicipalityIds,
            authorDistrictScope:
              authorDistrictScope && authorDistrictScope.length > 0
                ? authorDistrictScope
                : undefined,
            createdByUserId: typeof n.createdByUserId === 'string' ? n.createdByUserId : '',
            createdByName:
              typeof n.createdByName === 'string' && n.createdByName.trim()
                ? n.createdByName.trim()
                : 'Staff',
            createdByRole,
            createdAt:
              typeof n.createdAt === 'string' && n.createdAt
                ? n.createdAt
                : new Date().toISOString(),
            updatedAt:
              typeof n.updatedAt === 'string' && n.updatedAt
                ? n.updatedAt
                : new Date().toISOString(),
          };
        })
    : [];

  return {
    notes,
    updatedAt:
      (typeof raw?.updatedAt === 'string' && raw.updatedAt) ||
      fallbackUpdatedAt ||
      new Date().toISOString(),
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

export async function upsertCalendarNotesConfigRemote(
  config: CalendarNotesConfig
): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertCalendarNotesConfig', config);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const updatedAt = config.updatedAt || new Date().toISOString();
  const payload = {
    isCalendarNotesConfig: true,
    notes: config.notes || [],
    updatedAt,
    updatedBy: config.updatedBy || 'Staff',
  };
  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_calendar_notes',
      categories: payload,
      updated_at: updatedAt,
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function toggleCalendarNoteAttendanceRemote(params: {
  noteId: string;
  attending: boolean;
  attendee: {
    userId: string;
    userName: string;
    role: UserRole;
    municipalityName?: string;
    district?: string;
  };
}): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('toggleCalendarNoteAttendance', params);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { error: err?.message || 'Could not update attendance.' };
    }
  }

  // Fallback for direct-Supabase dev mode without API routes
  const { data: existingRow } = await supabase
    .from('questionnaire_configs')
    .select('categories, updated_at')
    .eq('id', 'app_calendar_notes')
    .maybeSingle();

  const normalized = normalizeCalendarNotesConfig(
    existingRow?.categories,
    existingRow?.updated_at
  );
  const target = normalized.notes.find((n) => n.id === params.noteId);
  if (!target) return { error: 'Calendar event not found.' };

  const nowIso = new Date().toISOString();
  const nextNotes = normalized.notes.map((n) => {
    if (n.id !== params.noteId) return n;
    const prevList = Array.isArray(n.attendees) ? n.attendees : [];
    const filtered = prevList.filter((a) => a.userId !== params.attendee.userId);
    const nextAttendees = params.attending
      ? [
          ...filtered,
          {
            userId: params.attendee.userId,
            userName: params.attendee.userName,
            role: params.attendee.role,
            municipalityName: params.attendee.municipalityName,
            district: params.attendee.district,
            respondedAt: nowIso,
          },
        ]
      : filtered;
    return {
      ...n,
      attendees: nextAttendees.length > 0 ? nextAttendees : undefined,
    };
  });

  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_calendar_notes',
      categories: {
        isCalendarNotesConfig: true,
        notes: nextNotes,
        updatedAt: nowIso,
        updatedBy: params.attendee.userName,
      },
      updated_at: nowIso,
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function upsertReportTemplateRemote(
  template: ConsolidatedReportTemplate
): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertReportTemplate', template);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const updatedAt = template.updatedAt || new Date().toISOString();
  const payload = {
    isReportTemplateConfig: true,
    reportTemplate: {
      ...template,
      updatedAt,
    },
    updatedAt,
    updatedBy: template.updatedBy || 'Super Admin',
  };
  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_report_template_config',
      categories: payload,
      updated_at: updatedAt,
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function upsertCustomReportLibraryRemote(
  library: CustomReportLibraryConfig
): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertCustomReportLibrary', library);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const updatedAt = library.updatedAt || new Date().toISOString();
  const payload = {
    isCustomReportsLibrary: true,
    customReportLibrary: {
      ...library,
      updatedAt,
    },
    updatedAt,
    updatedBy: library.updatedBy || 'Super Admin',
  };
  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_custom_reports_library',
      categories: payload,
      updated_at: updatedAt,
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function saveCrossLguResidencyDecisionRemote(params: {
  coupleId: string;
  partnerRole: 'groom' | 'bride';
  homeMunicipalityId: string;
  status: CrossLguResidencyStatus;
  note?: string;
  actorName: string;
  actorId: string;
}): Promise<{ decision?: CrossLguResidencyDecision; error?: string }> {
  try {
    return await staffMutateApi<{ decision?: CrossLguResidencyDecision; error?: string }>(
      'decideCrossLguResidency',
      {
        coupleId: params.coupleId,
        partnerRole: params.partnerRole,
        homeMunicipalityId: params.homeMunicipalityId,
        status: params.status,
        note: params.note,
      }
    );
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { error: err?.message || 'Failed to save residency verification decision.' };
    }
  }

  const updatedAt = new Date().toISOString();
  const decisionId = `${params.coupleId}:${params.partnerRole}`;
  const { data: existingRow } = await supabase
    .from('questionnaire_configs')
    .select('categories')
    .eq('id', 'app_cross_lgu_residency_decisions')
    .maybeSingle();

  const existingDecisions =
    existingRow?.categories?.decisions && typeof existingRow.categories.decisions === 'object'
      ? { ...existingRow.categories.decisions }
      : {};

  const decision: CrossLguResidencyDecision = {
    id: decisionId,
    coupleId: params.coupleId,
    partnerRole: params.partnerRole,
    homeMunicipalityId: params.homeMunicipalityId,
    status: params.status,
    decidedBy: params.actorName,
    decidedById: params.actorId,
    decidedAt: updatedAt,
    ...(params.note?.trim() ? { note: params.note.trim() } : {}),
  };
  existingDecisions[decisionId] = decision;

  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_cross_lgu_residency_decisions',
      categories: {
        isCrossLguResidencyDecisions: true,
        decisions: existingDecisions,
        updatedAt,
        updatedBy: params.actorName,
      },
      updated_at: updatedAt,
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : { decision };
}

/**
 * Permanently hard-deletes specified sandbox couples and sessions from Supabase.
 * Never touches municipalities, staff users, counselors, forms, branding, or almanac.
 */
export async function purgeSandboxRecordsRemote(params: {
  coupleIds: string[];
  sessionIds: string[];
}): Promise<{ deletedCouples: number; deletedSessions: number; error?: string }> {
  try {
    return await staffMutateApi('purgeSandboxRecords', params);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { deletedCouples: 0, deletedSessions: 0, error: err?.message || 'Purge failed.' };
    }
  }

  const BATCH_SIZE = 50;
  let deletedCouples = 0;
  let deletedSessions = 0;

  try {
    for (let i = 0; i < params.coupleIds.length; i += BATCH_SIZE) {
      const batch = params.coupleIds.slice(i, i + BATCH_SIZE);
      if (batch.length === 0) continue;
      const { error } = await supabase.from('couples').delete().in('id', batch);
      if (error) {
        return { deletedCouples, deletedSessions, error: error.message };
      }
      deletedCouples += batch.length;
    }

    for (let i = 0; i < params.sessionIds.length; i += BATCH_SIZE) {
      const batch = params.sessionIds.slice(i, i + BATCH_SIZE);
      if (batch.length === 0) continue;
      const { error } = await supabase.from('sessions').delete().in('id', batch);
      if (error) {
        return { deletedCouples, deletedSessions, error: error.message };
      }
      deletedSessions += batch.length;
    }

    return { deletedCouples, deletedSessions };
  } catch (err: any) {
    return {
      deletedCouples,
      deletedSessions,
      error: err?.message || 'Failed to purge sandbox records.',
    };
  }
}

export async function upsertFormTemplateRemote(form: FormTemplate): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertFormTemplate', form);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: form.id,
      categories: form,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function upsertAppBrandingRemote(params: {
  superAdminIconUrl?: string;
  publicDashboard?: PublicDashboardConfig;
}): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertAppBranding', params);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const { data: existingRow } = await supabase
    .from('questionnaire_configs')
    .select('categories')
    .eq('id', 'app_branding')
    .maybeSingle();
  const prevCat =
    existingRow?.categories && typeof existingRow.categories === 'object'
      ? existingRow.categories
      : {};
  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_branding',
      categories: {
        ...prevCat,
        isAppBranding: true,
        superAdminIconUrl:
          'superAdminIconUrl' in params
            ? params.superAdminIconUrl || null
            : prevCat.superAdminIconUrl ?? null,
        publicDashboard:
          'publicDashboard' in params
            ? params.publicDashboard
            : prevCat.publicDashboard ?? { enabled: false, showLoginButton: true },
      },
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function fetchPublicDashboardRemote(filters?: {
  year?: string;
  month?: string;
  district?: string;
  municipalityId?: string;
}): Promise<{ success: boolean; data?: PublicDashboardPayload; error?: string }> {
  try {
    return await fetchPublicDashboardApi(filters);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) {
      return { success: false, error: err?.message || 'Could not load public dashboard.' };
    }
    return {
      success: false,
      error: 'Public dashboard API requires the deployed server endpoint.',
    };
  }
}

export async function upsertAlmanacRepositoryRemote(
  repo: AlmanacRepositoryPayload
): Promise<{ updatedAt?: string; error?: string }> {
  try {
    const res = await staffMutateApi<{ updatedAt?: string; error?: string }>(
      'upsertAlmanacRepository',
      repo
    );
    if (!res.error && res.updatedAt) {
      hydrateAlmanacRepository({ ...repo, updatedAt: res.updatedAt });
    }
    return res;
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const updatedAt = new Date().toISOString();
  const payload = {
    isAlmanacRepository: true,
    version: repo.version || 1,
    updatedAt,
    dailyFacts: repo.dailyFacts,
    municipalFacts: repo.municipalFacts,
  };
  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_almanac_facts',
      categories: payload,
      updated_at: updatedAt,
    },
    { onConflict: 'id' }
  );
  if (error) return { error: error.message };
  hydrateAlmanacRepository({ ...repo, updatedAt });
  return { updatedAt };
}

export async function fetchLatestStaffCredentialVaultRemote(): Promise<StaffCredentialVaultPayload | null> {
  try {
    const res = await staffMutateApi<{ vault?: StaffCredentialVaultPayload | null }>(
      'fetchStaffCredentialVault'
    );
    return res?.vault && isValidStaffCredentialVault(res.vault) ? res.vault : null;
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return null;
  }

  if (!isSupabaseConfigured()) return null;
  const { data, error } = await supabase
    .from('questionnaire_configs')
    .select('categories')
    .eq('id', 'app_staff_credential_vault')
    .maybeSingle();

  if (error || !data) return null;
  return isValidStaffCredentialVault(data.categories) ? data.categories : null;
}

export async function upsertStaffCredentialVaultRemote(
  vault: StaffCredentialVaultPayload
): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertStaffCredentialVault', vault);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const updatedAt = new Date().toISOString();
  const payload: StaffCredentialVaultPayload = {
    ...vault,
    isStaffCredentialVault: true,
    version: 1,
    updatedAt,
  };
  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_staff_credential_vault',
      categories: payload,
      updated_at: updatedAt,
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}

export async function fetchLatestEncoderAssistantVaultsRemote(): Promise<
  Record<string, EncoderAssistantVault>
> {
  try {
    const res = await staffMutateApi<{ vaults?: Record<string, EncoderAssistantVault> }>(
      'fetchEncoderAssistantVaults'
    );
    return res?.vaults && typeof res.vaults === 'object' ? res.vaults : {};
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return {};
  }

  if (!isSupabaseConfigured()) return {};
  const [encRes, masterVault] = await Promise.all([
    supabase
      .from('questionnaire_configs')
      .select('categories')
      .eq('id', 'app_encoder_assistant_vaults')
      .maybeSingle(),
    fetchLatestStaffCredentialVaultRemote(),
  ]);

  const merged: Record<string, EncoderAssistantVault> = {};
  if (masterVault?.encoderVaults) {
    for (const [encId, sub] of Object.entries(masterVault.encoderVaults)) {
      if (isValidEncoderAssistantVault(sub)) {
        merged[encId] = sub;
      }
    }
  }
  const rawVaults = encRes.data?.categories?.vaults;
  if (!encRes.error && rawVaults && typeof rawVaults === 'object') {
    for (const [encId, sub] of Object.entries(rawVaults)) {
      if (isValidEncoderAssistantVault(sub)) {
        merged[encId] = sub;
      }
    }
  }
  return merged;
}

export async function upsertEncoderAssistantVaultsRemote(
  vaults: Record<string, EncoderAssistantVault>
): Promise<{ error?: string }> {
  try {
    return await staffMutateApi('upsertEncoderAssistantVaults', vaults);
  } catch (err: any) {
    if (!(err instanceof ApiNotConfiguredError)) return { error: err?.message || 'Save failed.' };
  }

  const updatedAt = new Date().toISOString();
  const { error } = await supabase.from('questionnaire_configs').upsert(
    {
      id: 'app_encoder_assistant_vaults',
      categories: {
        isEncoderAssistantVaults: true,
        version: 1,
        vaults,
        updatedAt,
      },
      updated_at: updatedAt,
    },
    { onConflict: 'id' }
  );
  return error ? { error: error.message } : {};
}


