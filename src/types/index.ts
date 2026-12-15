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
  passwordHash: string;
  status: 'Active' | 'Suspended';
  createdAt: string;
}

export type CertificateBorderStyle =
  | 'classic_double'
  | 'civic_navy'
  | 'heritage_gold'
  | 'minimal_frame';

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
  signatory1Name: string;
  signatory1Title: string;
  signatory2Name: string;
  signatory2Title: string;
  signatory3Name: string;
  signatory3Title: string;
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
  contact: string;
  email: string;
  status: 'Active' | 'Inactive';
  createdAt: string;
}

export type SessionTrack =
  | 'Standard Orientation (25+)'
  | 'Orientation & Counseling (18-25)'
  | 'Special Track (Remarriage / Mixed)';

export interface PMOCSession {
  id: string;
  sessionCode: string;
  municipalityId: string;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  track: SessionTrack;
  leadCounselorId: string;
  coCounselorIds: string[];
  maxCapacity: number;
  enrolledCoupleIds: string[];
  status: 'Scheduled' | 'Completed' | 'Cancelled';
  notes?: string;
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
  | 'number';

export type FormStage = 'part1_pre_intake' | 'part2_office_exam';

export type QuestionAudience = 'both' | 'groom_only' | 'bride_only';

export type QuestionCategory =
  | 'Basic Information'
  | 'Marriage & Relationship'
  | 'Family Planning'
  | 'Financial Readiness'
  | 'Health & Legal'
  | 'General';

export interface ConditionalDisplayRule {
  dependsOnQuestionId: string;
  operator: 'equals' | 'not_equals' | 'contains' | 'greater_than' | 'less_than';
  value: string;
}

export interface ConditionalAlertRule {
  id: string;
  operator: 'equals' | 'not_equals' | 'contains' | 'greater_than' | 'less_than';
  triggerValue: string;
  severity: 'info' | 'warning' | 'critical';
  message: string;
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
  options?: string[];
  placeholder?: string;
  helperText?: string;
  layoutWidth: 'full' | 'half' | 'third';
  conditionalDisplay?: ConditionalDisplayRule;
  conditionalAlerts?: ConditionalAlertRule[];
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
}

export interface IssuedCertificate {
  controlNumber: string;
  issuedAt: string;
  issuedBy: string;
  verificationHash: string;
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
  certificate?: IssuedCertificate;
  createdAt: string;
  updatedAt: string;
}
