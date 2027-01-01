import type {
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
  Counselor,
  CounselorLendingRecord,
  CoupleRecord,
  FormTemplate,
  IssuedCertificate,
  LiveGoDecision,
  LiveGoRequest,
  Municipality,
  MunicipalityApplicantGuide,
  PMOCSession,
  SandboxConfig,
  StaffBannerNotice,
  StaffDelegationConfig,
  TemporaryStaffAssignment,
  User,
  UserRole,
} from '../../src/types';

export const DEFAULT_RECOMMENDED_SANDBOX_DAYS = 14;

export const DEFAULT_CERTIFICATE_DESIGN: CertificateDesign = {
  headerCountry: 'Republic of the Philippines',
  provinceLine: 'Province of Iloilo',
  municipalityTitle: 'Municipality',
  officeLine: 'Office of the Municipal Population Officer · PMOC Team',
  certificateTitle: 'Certificate of Compliance',
  certificateSubtitle: 'Pre-Marriage Orientation and Counseling (PMOC)',
  bodyStatement:
    'This certifies that the contracting parties named below have duly completed the mandatory Pre-Marriage Orientation and Counseling Program pursuant to Executive Order No. 209 (The Family Code of the Philippines) and Joint Memorandum Circular No. 1, Series of 2018.',
  legalBasisText:
    'Issued in compliance with Articles 14, 15 & 16 of the Family Code of the Philippines.',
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
    requireAtLeastOneResident: true,
  };
}

export function mapMunicipalityFromRow(row: any): Municipality {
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

export function mapUserFromRow(row: any): User {
  const role: UserRole = VALID_ROLES.includes(row.role) ? row.role : 'municipal_encoder';
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    username: row.username || row.email,
    role,
    municipalityId: row.municipality_id || (role === 'super_admin' ? 'all' : 'unassigned'),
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

export function sanitizeUserForClient(user: User): User {
  return {
    ...user,
    passwordHash: '',
  };
}

/**
 * Minimal non-PII scope marker for the public AuthPortal map (shows which LGUs/Districts
 * have active staff accounts without exposing names, emails, usernames, or password hashes).
 */
export function toPublicStaffScopeMarker(user: User): User {
  return {
    id: user.id,
    name: '',
    email: '',
    username: '',
    role: user.role,
    municipalityId: user.municipalityId,
    designation: '',
    contactNumber: '',
    passwordHash: '',
    status: user.status,
    createdAt: '',
  };
}

const ACCRED_META_PREFIX = 'accred::';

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

const BDAY_BIO_PREFIX = 'bday::';

function decodeCounselorBirthdayFromBio(rawBio: unknown): string {
  if (typeof rawBio !== 'string' || !rawBio.startsWith(BDAY_BIO_PREFIX)) return '';
  return rawBio.slice(BDAY_BIO_PREFIX.length, BDAY_BIO_PREFIX.length + 10).trim();
}

export function mapCounselorFromRow(row: any): Counselor {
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
    decodeCounselorBirthdayFromBio(row.bio) ||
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
      typeof row.email === 'string' && !row.email.startsWith(ACCRED_META_PREFIX) ? row.email : '',
    birthday,
    status: row.status === 'Inactive' ? 'Inactive' : 'Active',
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function extractCertificatesFromRow(rawCert: any): {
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

export function mapCoupleFromRow(row: any): CoupleRecord {
  const intakeData = row.questionnaire_responses || {};
  const groomObj = row.groom || {};
  const brideObj = row.bride || {};
  const certs = extractCertificatesFromRow(row.certificate);
  const regNoUpper =
    typeof row.registration_no === 'string' ? row.registration_no.trim().toUpperCase() : '';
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

export function redactCoupleForPublicIntake(rawCouple: CoupleRecord): CoupleRecord {
  return {
    ...rawCouple,
    intake: {
      ...rawCouple.intake,
      part2GroomPin: undefined,
      part2BridePin: undefined,
      part2GroomAnswers: {},
      part2BrideAnswers: {},
      counselorNotes: undefined,
    },
  };
}

export function mapSessionFromRow(row: any): PMOCSession {
  const rawCode = typeof row.session_code === 'string' ? row.session_code : '';
  const isSandbox = rawCode.trim().toUpperCase().startsWith('SBX-');
  const leadId = typeof row.lead_counselor_id === 'string' ? row.lead_counselor_id : '';
  const rawCoList: string[] = Array.isArray(row.co_counselor_ids)
    ? row.co_counselor_ids.filter(
        (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0
      )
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
            requestedById: typeof parsed.requestedById === 'string' ? parsed.requestedById : '',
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
            requestedById: typeof parsed.requestedById === 'string' ? parsed.requestedById : '',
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

export function mapFormFromRow(row: any): FormTemplate | null {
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

export function normalizeDelegationConfig(
  raw: any,
  fallbackUpdatedAt?: string
): StaffDelegationConfig {
  const validKinds = new Set([
    'encoder_temp_muni',
    'supervisor_temp_scope',
    'temp_district_supervisor',
  ]);
  const temporaryAssignments: TemporaryStaffAssignment[] = Array.isArray(raw?.temporaryAssignments)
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
              typeof n.endTime === 'string' && n.endTime.trim() ? n.endTime.trim() : undefined,
            venue: typeof n.venue === 'string' && n.venue.trim() ? n.venue.trim() : undefined,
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

export function normalizeReportTemplateFromRow(
  raw: any,
  fallbackUpdatedAt?: string
): ConsolidatedReportTemplate | null {
  const candidate = raw?.reportTemplate || raw;
  if (
    !candidate ||
    typeof candidate !== 'object' ||
    !Array.isArray(candidate.pages) ||
    candidate.pages.length === 0
  ) {
    return null;
  }
  const validPaper = ['a4', 'letter', 'legal', 'folio'].includes(candidate.paperSize)
    ? candidate.paperSize
    : 'a4';
  const validOrientation = candidate.orientation === 'landscape' ? 'landscape' : 'portrait';
  return {
    version: typeof candidate.version === 'number' ? candidate.version : 1,
    name:
      typeof candidate.name === 'string' && candidate.name.trim()
        ? candidate.name.trim()
        : 'PPO Iloilo Standard Consolidated PMOC Report',
    paperSize: validPaper,
    orientation: validOrientation,
    marginMm:
      typeof candidate.marginMm === 'number' && Number.isFinite(candidate.marginMm)
        ? Math.max(0, Math.min(25, candidate.marginMm))
        : 8,
    showPageNumbers: candidate.showPageNumbers !== false,
    pages: candidate.pages,
    updatedAt:
      typeof candidate.updatedAt === 'string'
        ? candidate.updatedAt
        : fallbackUpdatedAt || new Date().toISOString(),
    updatedBy: typeof candidate.updatedBy === 'string' ? candidate.updatedBy : undefined,
  };
}

export function buildCoupleRowPayload(cp: CoupleRecord) {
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

  return {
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
  };
}
