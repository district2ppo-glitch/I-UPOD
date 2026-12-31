export type UserRole =
  | 'super_admin'
  | 'province_manager'
  | 'district_supervisor'
  | 'municipal_encoder'
  | 'municipal_assistant';

export interface User {
  id: string;
  name: string;
  email: string;
  username: string;
  role: UserRole;
  municipalityId: string; // 'all' for super_admin/province_manager, district name for district_supervisor, municipality ID for encoder/assistant
  designation: string;
  contactNumber?: string;
  birthday?: string; // YYYY-MM-DD
  sex?: string;
  officeEmployed?: string;
  educationalAttainment?: string;
  course?: string;
  employeeId?: string;
  accreditationNumber?: string;
  avatarUrl?: string; // Future staff profile photo (encoder, assistant, supervisor, manager)
  passwordHash: string;
  status: 'Active' | 'Suspended';
  createdAt: string;
  /** Runtime-only active single-scope session metadata (never persisted to users table) */
  isActingSession?: boolean;
  actingRoleLabel?: string;
  baseRole?: UserRole;
}

export interface LoginScopeOption {
  scopeType: 'super_admin' | 'province' | 'district' | 'municipality';
  scopeId: string;
  label: string;
  roleLabel: string;
  isActing: boolean;
}

export interface PublicBirthdayHighlight {
  id: string;
  name: string;
  roleLabel: string;
  scopeLabel: string;
  mmdd: string;
  personType: 'staff' | 'counselor';
}

export type CertificateBorderStyle =
  | 'classic_double'
  | 'civic_navy'
  | 'heritage_gold'
  | 'minimal_frame';

export type CertificatePaperSize = 'a4' | 'letter' | 'folio' | 'legal' | 'a5';

export type CertificateOrientation = 'landscape' | 'portrait';

export type CertificateBlockKind =
  | 'text'
  | 'seal'
  | 'parties'
  | 'counselors'
  | 'qr_footer';

export type CertificateFontFamily = 'serif' | 'sans' | 'mono';

export type CertificateTextAlign = 'left' | 'center' | 'right';

export interface CertificateCanvasBlock {
  id: string;
  kind: CertificateBlockKind;
  label: string;
  visible: boolean;
  x: number; // Percentage 0..100 from left of physical sheet
  y: number; // Percentage 0..100 from top of physical sheet
  width: number; // Percentage 5..100 of sheet width
  height: number; // Percentage 4..100 of sheet height
  content?: string; // Editable text template supporting {{merge_tokens}}
  fontFamily?: CertificateFontFamily;
  fontSizePt?: number; // Logical font size in points (scaled uniformly with paper zoom)
  fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';
  italic?: boolean;
  uppercase?: boolean;
  align?: CertificateTextAlign;
  color?: string;
  lineHeight?: number;
  showDividerLines?: boolean;
  showAccreditation?: boolean; // For counselors block: render Accreditation No. beneath title
  showAgeAndAddress?: boolean; // For parties block: show auto-computed age & full address
  logoSlot?: 1 | 2 | 3; // For seal blocks: which uploaded municipal logo slot (1..3) to display
  opacity?: number; // 0.05..1 opacity for seal/logo blocks (enables translucent background placement)
  isBackgroundLayer?: boolean; // When true, renders behind text layers as a background graphic
}

export interface CertificateLayoutTemplate {
  paperSize: CertificatePaperSize;
  orientation: CertificateOrientation;
  borderStyle: CertificateBorderStyle;
  showBorder: boolean;
  accentColor: string;
  backgroundImageUrl?: string;
  backgroundOpacity?: number; // 0.1..1
  showLogoWatermark: boolean;
  watermarkLogoSlot?: 1 | 2 | 3; // Which uploaded logo (1..3) is used for the translucent center background logo
  watermarkOpacity?: number; // 0.04..0.5 translucency for center background logo
  watermarkScale?: number; // 20..75 (% width of sheet) for center background logo
  showVerificationCode: boolean;
  blocks: CertificateCanvasBlock[];
}

export interface CertificateDesign {
  headerCountry: string;
  provinceLine: string;
  municipalityTitle: string;
  officeLine: string;
  certificateTitle: string;
  certificateSubtitle: string;
  bodyStatement: string;
  legalBasisText: string;
  validityNotice: string;
  borderStyle: CertificateBorderStyle;
  accentColor: string;
  showLogoWatermark: boolean;
  showVerificationCode: boolean;
  validityDays?: number; // Custom validity period in days (default 120; 0 = no automatic expiration)
  additionalLogoUrls?: Array<string | undefined>; // Extra municipal/partner seals: index 0 = Logo 2, index 1 = Logo 3 (Logo 1 is municipality.logoUrl)
  signatory1Name: string;
  signatory1Title: string;
  signatory2Name: string;
  signatory2Title: string;
  signatory3Name: string;
  signatory3Title: string;
  // Separate freeform drag-and-resize layouts for Orientation (PMO) and Counseling (PMC)
  pmoLayout?: CertificateLayoutTemplate;
  pmcLayout?: CertificateLayoutTemplate;
}

export interface MunicipalityApplicantGuide {
  postPart1Instructions: string;
  officeAddress: string;
  sessionWhatToBring: string;
  /** Super Admin toggle: when true (default), at least 1 partner must currently reside in this municipality */
  requireAtLeastOneResident?: boolean;
  /** Per-barangay Urban/Rural overrides configured by Super Admin or Municipal Encoder (exact PSA/MPDC list) */
  urbanRuralOverrides?: Record<string, 'Urban' | 'Rural'>;
}

export interface Municipality {
  id: string;
  name: string;
  province: string;
  district: string;
  hallAddress: string;
  contactNumber: string;
  logoUrl?: string;
  certificateDesign: CertificateDesign;
  applicantGuide?: MunicipalityApplicantGuide;
  createdAt: string;
}

export interface Counselor {
  id: string;
  municipalityId: string;
  name: string;
  title: string;
  department:
    | 'MHO (Health)'
    | 'MSWDO (Social Welfare)'
    | 'PPO / PopCom'
    | 'DepEd / Guidance'
    | 'NGO Partner'
    | 'Faith-Based';
  accreditationNumber: string;
  accreditationLevel: 'Level I - Orientor' | 'Level II - Counselor' | 'Master Trainer';
  accreditationDateGranted?: string;
  accreditationValidUntil?: string;
  contact: string;
  email?: string;
  birthday?: string; // YYYY-MM-DD
  photoUrl?: string; // Ready for counselor profile/face photo attachment
  status: 'Active' | 'Inactive';
  createdAt: string;
}

export type SessionTrack =
  | 'Standard Orientation (25+)'
  | 'Orientation & Counseling (18-25)'
  | 'Special Track (Remarriage / Mixed)';

export interface PendingSessionTransfer {
  targetDate: string; // Proposed YYYY-MM-DD awaiting Municipal Encoder confirmation
  requestedBy: string;
  requestedById: string;
  requestedAt: string;
}

export interface PendingSessionApproval {
  requestedBy: string;
  requestedById: string;
  requestedAt: string;
}

export interface PMOCSession {
  id: string;
  sessionCode: string;
  municipalityId: string;
  date: string;
  startTime: string;
  endTime: string;
  counselingStartTime?: string; // Afternoon PMC start time (e.g. '13:00'); defaults to 1:00 PM when omitted
  venue: string;
  track: SessionTrack;
  leadCounselorId: string;
  coCounselorIds: string[];
  orientationCounselorIds?: string[]; // Assigned Orientation (PMO) counselors (min 2 recommended)
  counselingCounselorIds?: string[]; // Assigned Counseling (PMC) counselors (min 1 recommended)
  maxCapacity: number;
  enrolledCoupleIds: string[];
  status: 'Scheduled' | 'Completed' | 'Cancelled';
  notes?: string;
  pendingTransfer?: PendingSessionTransfer;
  pendingApproval?: PendingSessionApproval;
  isSandbox?: boolean;
}

export interface LiveGoRequest {
  municipalityId: string;
  requestedBy: string;
  requestedById: string;
  requestedAt: string;
  note?: string;
}

export interface LiveGoDecision {
  status: 'declined';
  decidedBy: string;
  decidedAt: string;
  note?: string;
}

export interface SandboxConfig {
  sandboxDistricts: string[]; // Legacy district-level sandbox overrides
  /** Municipality IDs explicitly approved by Super Admin for LIVE production.
   *  All municipalities NOT in this list (including all current & newly created LGUs) default to SANDBOX. */
  liveMunicipalityIds?: string[];
  /** ISO timestamp when each municipality entered/started Sandbox (falls back to municipality.createdAt). */
  municipalitySandboxSince?: Record<string, string>;
  /** Pending Go-Live requests submitted by Municipal Encoders awaiting Super Admin approval. */
  liveRequests?: Record<string, LiveGoRequest>;
  /** Most recent Super Admin feedback when keeping an LGU in Sandbox for more practice time. */
  liveDecisions?: Record<string, LiveGoDecision>;
  /** Recommended minimum days in Sandbox for training guidance (default 14; Super Admin always has final say). */
  recommendedSandboxDays?: number;
  updatedAt: string;
  updatedBy?: string;
}

export type TemporaryAssignmentKind =
  | 'encoder_temp_muni'
  | 'supervisor_temp_scope'
  | 'temp_district_supervisor';

export interface TemporaryStaffAssignment {
  id: string;
  userId: string;
  targetScope: string; // Municipality ID or Congressional District name
  kind: TemporaryAssignmentKind;
  assignedBy: string;
  assignedById: string;
  assignedAt: string;
  note?: string;
}

export interface CounselorLendingRecord {
  id: string;
  counselorId: string;
  fromMunicipalityId: string;
  toMunicipalityId: string;
  district: string;
  assignedBy: string;
  assignedById: string;
  assignedAt: string;
  note?: string;
}

export interface StaffDelegationConfig {
  temporaryAssignments: TemporaryStaffAssignment[];
  counselorLendings: CounselorLendingRecord[];
  updatedAt: string;
  updatedBy?: string;
}

export type QuestionType =
  | 'text'
  | 'textarea'
  | 'radio'
  | 'checkbox'
  | 'select'
  | 'yes_no'
  | 'scale_1_5'
  | 'date'
  | 'date_birthdate_auto_age'
  | 'number'
  | 'phone_ph'
  | 'address_ph_foreign'
  | 'occupation_sector'
  | 'religion_group'
  | 'likert_matrix';

export type FormStage = 'part1_pre_intake' | 'part2_office_exam';

export type QuestionAudience = 'both' | 'groom_only' | 'bride_only';

export type QuestionCategory =
  | 'Basic Information'
  | 'Marriage & Relationship'
  | 'Family Planning'
  | 'Financial Readiness'
  | 'Health & Legal'
  | 'General';

export interface GuidedChoiceOption {
  value: string;
  hint?: string;
  requiresSpecific?: boolean;
  specificPrompt?: string;
  specificPlaceholder?: string;
  subOptions?: string[];
  shortTag?: string;
}

export interface AddressFieldConfig {
  allowApplyingMunicipality?: boolean;
  allowOtherIloiloMunicipalities?: boolean;
  allowIloiloCity?: boolean;
  iloiloCityDistricts?: string[];
  allowOtherPhProvinces?: boolean;
  allowForeign?: boolean;
  foreignPrompt?: string;
  foreignPlaceholder?: string;
}

export interface MatrixFieldConfig {
  statements: string[];
  scaleOptions: string[];
  allowReason: boolean;
  requireReason?: boolean;
  reasonPlaceholder?: string;
}

export interface MatrixStatementAnswer {
  rating: string;
  reason?: string;
}

export type MatrixAnswerValue = Record<string, MatrixStatementAnswer>;

export type ConditionalRuleOperator =
  | 'equals'
  | 'not_equals'
  | 'in'
  | 'not_in'
  | 'contains'
  | 'not_contains'
  | 'greater_than'
  | 'less_than';

export interface ConditionalDisplayRule {
  dependsOnQuestionId: string;
  operator: ConditionalRuleOperator;
  value: string;
}

export interface ConditionalAlertRule {
  id: string;
  operator: ConditionalRuleOperator;
  triggerValue: string;
  severity: 'info' | 'warning' | 'critical';
  message: string;
}

export type ReportGroupingMode =
  | 'category_map'
  | 'numeric_brackets'
  | 'address_scope'
  | 'date_quarter';

export interface ReportCategoryGroupRule {
  id: string;
  label: string;
  matchValues: string[];
}

export interface ReportNumericBracketRule {
  id: string;
  label: string;
  min?: number | null;
  max?: number | null;
}

export interface ReportGroupingConfig {
  enabled: boolean;
  mode: ReportGroupingMode;
  categoryGroups?: ReportCategoryGroupRule[];
  unmatchedLabel?: string;
  numericBrackets?: ReportNumericBracketRule[];
  blankLabel?: string;
  localResidentLabel?: string;
  otherIloiloLabel?: string;
  otherPhLabel?: string;
  foreignLabel?: string;
}

export interface FormQuestionField {
  id: string;
  label: string;
  type: QuestionType;
  category: QuestionCategory;
  stage?: FormStage; // Defaults to 'part1_pre_intake' if omitted
  required: boolean;
  allowNotApplicable?: boolean;
  notApplicableLabel?: string;
  audience: QuestionAudience;
  mustMatchPartner: boolean; // Used in Part 1 so Groom & Bride factual answers match
  assignMunicipalityOnMatch?: boolean; // When true, matching Groom & Bride choice auto-assigns couple's municipality
  optionMunicipalityMap?: Record<string, string>; // Maps choice label (e.g. "Leganes") -> municipalityId
  optionAudienceMap?: Record<string, QuestionAudience>; // Per-choice visibility for radio/checkbox/select ('both' | 'groom_only' | 'bride_only')
  options?: string[];
  guidedOptions?: GuidedChoiceOption[]; // Editable categories/sub-choices for Occupation (2-Step) & Religion Compilation
  addressConfig?: AddressFieldConfig; // Editable branch/district settings for Address (PH / Foreign)
  matrixConfig?: MatrixFieldConfig; // Grouped statements rated on a shared scale (e.g. Agree/Neutral/Disagree) with optional reason
  placeholder?: string;
  helperText?: string;
  layoutWidth: 'full' | 'half' | 'third';
  conditionalDisplay?: ConditionalDisplayRule;
  conditionalAlerts?: ConditionalAlertRule[];
  reportGrouping?: ReportGroupingConfig;
  /** Controlled in Form Builder: when true (and not a protected PII field), shown on Staff & Public Dashboards */
  includeInDashboard?: boolean;
}

export interface FormTemplate {
  id: string;
  title: string;
  description: string;
  municipalityId: string; // 'all' or municipality specific
  updatedAt: string;
  fields: FormQuestionField[];
}

export interface PartnerResolution {
  questionId: string;
  groomValue: any;
  brideValue: any;
  resolvedValue: any;
  strategy: 'accepted_groom' | 'accepted_bride' | 'joint_override';
  resolvedBy: string;
  resolvedAt: string;
  note?: string;
}

export interface DiscrepancyItem {
  question: FormQuestionField;
  groomValue: any;
  brideValue: any;
  isResolved: boolean;
  resolution?: PartnerResolution;
}

export type CoupleStatus =
  | 'Pending Partner Input'
  | 'Conflict Detected'
  | 'Verified & Ready'
  | 'Scheduled'
  | 'Completed'
  | 'Certificate Issued';

export type SubmissionChannel = 'phone' | 'kiosk' | 'paper_staff';

export interface CoupleSessionAttendance {
  orientationAttended: boolean;
  orientationAttendedAt?: string;
  orientationVerifiedBy?: string;
  counselingAssigned?: boolean; // Set true when Encoder moves a >25 couple into Afternoon Counseling (PMC)
  counselingAttended: boolean;
  counselingAttendedAt?: string;
  counselingVerifiedBy?: string;
  attendanceNotes?: string;
}

export interface CoupleRescheduleEntry {
  fromSessionId: string;
  fromSessionCode: string;
  fromDate: string;
  toSessionId?: string;
  toSessionCode?: string;
  toDate?: string;
  reason: string;
  rescheduledBy: string;
  rescheduledAt: string;
}

export interface CoupleIntakeSubmission {
  groomName?: string;
  brideName?: string;
  groomSubmittedAt?: string;
  brideSubmittedAt?: string;
  groomAnswers: Record<string, any>;
  brideAnswers: Record<string, any>;
  resolutions: Record<string, PartnerResolution>;
  counselorNotes?: string;
  recommendedMethod?: string;
  // Part 2: Supervised In-Office Blind & Anti-Cheating Assessment
  part2Unlocked?: boolean;
  part2UnlockedAt?: string;
  part2UnlockedBy?: string;
  part2GroomPin?: string;
  part2BridePin?: string;
  part2GroomSubmittedAt?: string;
  part2BrideSubmittedAt?: string;
  part2GroomVia?: SubmissionChannel;
  part2BrideVia?: SubmissionChannel;
  part2GroomAnswers?: Record<string, any>;
  part2BrideAnswers?: Record<string, any>;
  // Session attendance verified by Encoder or Assistant before certificate issuance
  sessionAttendance?: CoupleSessionAttendance;
  // Audit trail of missed / rescheduled sessions (also visible as live update on couple phone)
  rescheduleHistory?: CoupleRescheduleEntry[];
}

export type CertificateType = 'orientation' | 'counseling';

export interface CertificateSignatorySnapshot {
  counselorId?: string;
  name: string;
  title: string;
  accreditationNumber?: string;
  isAccreditedCounselor?: boolean;
}

export interface ResolvedCoupleCertificateData {
  groomName: string;
  groomAge: number | null;
  groomAgeText: string;
  groomBirthDate?: string;
  groomAddress: string;
  brideName: string;
  brideAge: number | null;
  brideAgeText: string;
  brideBirthDate?: string;
  brideAddress: string;
  ageReferenceDateLabel: string;
  municipalityName: string;
  municipalityTitle: string;
  province: string;
  officeLine: string;
  programName: string;
  sessionDate: string;
  sessionVenue: string;
  issuedDate: string;
  validUntil: string;
  controlNumber: string;
  counselorNames: string;
  tokenMap: Record<string, string>;
}

export interface ReleasedCertificateSnapshot {
  layout: CertificateLayoutTemplate;
  logoUrls: [string | undefined, string | undefined, string | undefined];
  municipalityName: string;
  municipalityProvince: string;
  municipalityDistrict: string;
  municipalityLogoUrl?: string;
  coupleData: ResolvedCoupleCertificateData;
  signatories: CertificateSignatorySnapshot[];
  verificationUrl: string;
  isSandboxCert?: boolean;
}

export interface CertificateFieldChange {
  field: string;
  before: string;
  after: string;
}

export interface IssuedCertificate {
  certificateType?: CertificateType;
  controlNumber: string;
  issuedAt: string;
  issuedBy: string;
  verificationHash: string;
  validityDays?: number; // Snapshot of municipality's configured validity days at issuance (0 = no expiry)
  expiresAt?: string | null; // ISO timestamp when certificate expires, or null when no expiration
  revokedAt?: string;
  revokedBy?: string;
  revokedReason?: string;
  signatoriesSnapshot?: CertificateSignatorySnapshot[];
  customLayoutOverride?: CertificateLayoutTemplate; // Optional one-off layout/text tweak saved for this couple
  printedAt?: string; // ISO timestamp when staff confirmed printing & transferred to Certificates Released
  printedBy?: string;
  printedSnapshot?: ReleasedCertificateSnapshot; // Immutable visual format snapshot frozen at print time
  isSandbox?: boolean;
  // Post-issuance Encoder amendment & version stack metadata
  versionNumber?: number; // 1 for original, 2+ for amended/reissued copies
  amendedFromControlNumber?: string;
  amendmentReason?: string;
  amendedBy?: string;
  amendedAt?: string;
  amendedFields?: CertificateFieldChange[];
  supersededAt?: string;
  supersededBy?: string;
  supersededReason?: string;
  supersededByControlNumber?: string;
  previousCertificates?: IssuedCertificate[]; // Superseded older versions stacked underneath the active certificate
}

export interface CoupleRecord {
  id: string;
  registrationNo: string; // Also used as short couple access code for phone links
  municipalityId: string;
  groomLabel: string; // Display name for groom
  brideLabel: string; // Display name for bride
  groomAge?: number;
  brideAge?: number;
  targetWeddingDate?: string;
  scheduledSessionId?: string;
  status: CoupleStatus;
  intake: CoupleIntakeSubmission;
  certificate?: IssuedCertificate; // Legacy / primary issued certificate pointer
  orientationCertificate?: IssuedCertificate;
  counselingCertificate?: IssuedCertificate;
  isSandbox?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type BannerNoticeSeverity = 'warning' | 'reminder';

export type BannerNoticeTargetRole =
  | 'district_supervisor'
  | 'municipal_encoder'
  | 'municipal_assistant';

export type BannerNoticeScopeMode =
  | 'all_authorized'
  | 'districts'
  | 'municipalities'
  | 'mixed';

export interface PublicDashboardConfig {
  enabled: boolean;
  showLoginButton: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface PublicDashboardOptionCount {
  label: string;
  groom: number;
  bride: number;
  total: number;
}

export interface PublicDashboardMatrixStatementStat {
  statement: string;
  totalResponses: number;
  ratings: PublicDashboardOptionCount[];
}

export interface PublicDashboardQuestionStat {
  id: string;
  label: string;
  stage: FormStage;
  category: QuestionCategory;
  type: QuestionType;
  groomResponses: number;
  brideResponses: number;
  totalRespondents: number;
  suppressedForPrivacy: boolean;
  options: PublicDashboardOptionCount[];
  matrixStatements?: PublicDashboardMatrixStatementStat[];
}

export interface PublicDashboardPayload {
  enabled: boolean;
  generatedAt: string;
  filters: {
    year: string;
    month: string;
    district: string;
    municipalityId: string;
  };
  availableYears: number[];
  municipalities: Array<{
    id: string;
    name: string;
    district: string;
  }>;
  kpis: {
    totalCouples: number;
    pmoCertifiedPeople: number;
    pmcCertifiedCouples: number;
    pmcCertifiedPeople: number;
    completedPmoc: number;
    certificatesIssued: number;
    scheduledCouples: number;
    activeMunicipalities: number;
    totalMunicipalities: number;
    avgGroomAge: number | null;
    avgBrideAge: number | null;
    youthCouplesCount: number;
    youthCouplesPct: number;
    part2CompletedCouples: number;
  };
  monthlyTrend: Array<{
    month: number;
    label: string;
    couples: number;
    certificates: number;
  }>;
  urbanRural?: {
    urban: { groom: number; bride: number; total: number };
    rural: { groom: number; bride: number; total: number };
  };
  ageBrackets: Array<{
    label: string;
    groom: number;
    bride: number;
  }>;
  districtStats: Array<{
    district: string;
    couples: number;
    completed: number;
    certificates: number;
  }>;
  municipalityStats: Array<{
    municipalityId: string;
    name: string;
    district: string;
    couples: number;
    completed: number;
    certificates: number;
  }>;
  questionStats: PublicDashboardQuestionStat[];
}

export interface StaffBannerNotice {
  id: string;
  severity: BannerNoticeSeverity;
  title: string;
  message: string;
  targetRoles: BannerNoticeTargetRole[];
  scopeMode: BannerNoticeScopeMode;
  targetDistricts: string[];
  targetMunicipalityIds: string[];
  /** Author's authorized district boundary when created by a District Supervisor (hard read/write clamp) */
  authorDistrictScope?: string[];
  /** Mandatory exact expiration ISO timestamp */
  expiresAt: string;
  manuallyExpiredAt?: string;
  createdByUserId: string;
  createdByName: string;
  createdByRole: 'super_admin' | 'province_manager' | 'district_supervisor';
  createdAt: string;
  updatedAt: string;
}

export interface BannerNoticesConfig {
  notices: StaffBannerNotice[];
  updatedAt: string;
  updatedBy?: string;
}

export type CalendarNoteKind =
  | 'lgu_no_work'
  | 'official_activity'
  | 'district_meeting'
  | 'general_conference'
  | 'rp_lecture'
  | 'ahyd_lecture'
  | 'other_event';

export type CalendarNoteScopeType = 'all' | 'districts' | 'municipalities';

export interface CalendarEventAttendee {
  userId: string;
  userName: string;
  role: UserRole;
  municipalityName?: string;
  district?: string;
  respondedAt: string;
}

export interface CalendarNoteRecord {
  id: string;
  kind: CalendarNoteKind;
  title: string;
  description?: string;
  /** Inclusive start date YYYY-MM-DD */
  startDate: string;
  /** Inclusive end date YYYY-MM-DD (same as startDate for single-day notes) */
  endDate: string;
  /** When true, marks the entire calendar month of startDate (YYYY-MM) */
  isWholeMonth?: boolean;
  /** Optional time & venue for events, lectures, meetings & official activities */
  startTime?: string;
  endTime?: string;
  venue?: string;
  /** Staff who checked "I will attend / assist" */
  attendees?: CalendarEventAttendee[];
  scopeType: CalendarNoteScopeType;
  targetDistricts: string[];
  targetMunicipalityIds: string[];
  /** Hard district scope boundary when authored by a District Supervisor */
  authorDistrictScope?: string[];
  createdByUserId: string;
  createdByName: string;
  createdByRole: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarNotesConfig {
  notes: CalendarNoteRecord[];
  updatedAt: string;
  updatedBy?: string;
}

export type ReportCanvasBlockKind =
  | 'text'
  | 'formula_box'
  | 'crosstab_table'
  | 'indicator_table'
  | 'part1_question_table'
  | 'municipality_breakdown_table'
  | 'custom_table'
  | 'logo'
  | 'divider';

export interface ReportCustomTableCell {
  text: string;
  align?: CertificateTextAlign;
  bold?: boolean;
  bgColor?: string;
}

export interface ReportCanvasBlock {
  id: string;
  kind: ReportCanvasBlockKind;
  label: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  zIndex: number;
  visible: boolean;
  locked?: boolean;
  // Text & general typography
  text?: string;
  fontFamily?: CertificateFontFamily;
  fontSizePt?: number;
  fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textAlign?: CertificateTextAlign;
  color?: string;
  bgColor?: string;
  borderColor?: string;
  borderWidthPx?: number;
  borderRadiusPx?: number;
  paddingPx?: number;
  uppercase?: boolean;
  // Computed Formula Box settings
  formulaTitle?: string;
  formulaExpression?: string;
  formulaPrefix?: string;
  formulaSuffix?: string;
  formulaDecimals?: number;
  formulaSubtext?: string;
  // Built-in Table binding
  tableSourceId?: string;
  tableCompact?: boolean;
  tableHeaderBg?: string;
  tableHeaderColor?: string;
  tableFontSizePt?: number;
  // Dynamic Part 1 Question Table & Municipality Comparison Table bindings
  part1QuestionId?: string;
  part1QuestionLabel?: string;
  municipalityMetricMode?:
    | 'couples'
    | 'individuals'
    | 'living_in'
    | 'dont_want_pregnancy'
    | 'pmo_certs'
    | 'pmc_certs'
    | 'part1_option';
  municipalityOptionValue?: string;
  municipalityGenderFilter?: 'both' | 'male' | 'female';
  // Custom Editable Formula Grid Table
  customColumns?: string[];
  customRows?: ReportCustomTableCell[][];
  // Logo / Seal
  logoSource?: 'dynamic_scope' | 'iupod' | 'custom_url';
  customLogoUrl?: string;
}

export interface ReportTemplatePage {
  id: string;
  title: string;
  backgroundImageUrl?: string;
  backgroundOpacity?: number;
  blocks: ReportCanvasBlock[];
}

export interface ConsolidatedReportTemplate {
  version: number;
  name: string;
  paperSize: CertificatePaperSize;
  orientation: CertificateOrientation;
  marginMm: number;
  showPageNumbers?: boolean;
  pages: ReportTemplatePage[];
  updatedAt: string;
  updatedBy?: string;
}

export interface CustomReportTemplateRecord {
  id: string;
  description?: string;
  template: ConsolidatedReportTemplate;
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface CustomReportLibraryConfig {
  reports: CustomReportTemplateRecord[];
  updatedAt: string;
  updatedBy?: string;
}

export type CrossLguResidencyStatus = 'pending' | 'approved' | 'declined';

export interface CrossLguResidencyDecision {
  /** Deterministic key: `${coupleId}:${partnerRole}` */
  id: string;
  coupleId: string;
  partnerRole: 'groom' | 'bride';
  homeMunicipalityId: string;
  status: CrossLguResidencyStatus;
  decidedBy: string;
  decidedById: string;
  decidedAt: string;
  note?: string;
}

export interface CrossLguResidentDecisionsConfig {
  decisions: Record<string, CrossLguResidencyDecision>;
  updatedAt: string;
  updatedBy?: string;
}

/**
 * Privacy-safe cross-municipality resident referral surfaced to a partner's home Iloilo LGU
 * once the couple completes their required scheduled PMOC (PMO for 26+, or PMO + PMC for <=25 / PMC-assigned).
 */
export interface CrossLguResidentReferral {
  id: string; // `${coupleId}:${partnerRole}`
  coupleId: string;
  registrationNo: string;
  partnerRole: 'groom' | 'bride';
  residentName: string;
  residentAgeOnSession: number | null;
  residentBirthdayIso: string | null;
  residentBarangay: string;
  homeMunicipalityId: string;
  homeMunicipalityName: string;
  homeDistrict: string;
  partnerName: string;
  applyingMunicipalityId: string;
  applyingMunicipalityName: string;
  applyingDistrict: string;
  sessionId?: string;
  sessionCode?: string;
  sessionDate?: string; // YYYY-MM-DD
  pmoAttendedAt?: string;
  pmcRequired: boolean;
  pmcAttendedAt?: string;
  pmoControlNumber?: string;
  pmoVerificationHash?: string;
  pmcControlNumber?: string;
  pmcVerificationHash?: string;
  completedAt: string;
  isSandbox: boolean;
  decisionStatus: CrossLguResidencyStatus;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
}




