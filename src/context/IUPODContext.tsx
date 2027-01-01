import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  BannerNoticeScopeMode,
  BannerNoticeSeverity,
  BannerNoticeTargetRole,
  BannerNoticesConfig,
  CalendarNoteKind,
  CalendarNoteRecord,
  CalendarNoteScopeType,
  CertificateDesign,
  CertificateFieldChange,
  CertificateLayoutTemplate,
  CertificateSignatorySnapshot,
  CertificateType,
  ConsolidatedReportTemplate,
  CrossLguResidencyStatus,
  CrossLguResidentDecisionsConfig,
  CrossLguResidentReferral,
  CustomReportLibraryConfig,
  Counselor,
  CounselorLendingRecord,
  CoupleRecord,
  CoupleRescheduleEntry,
  CoupleSessionAttendance,
  FormQuestionField,
  FormTemplate,
  IssuedCertificate,
  LiveGoDecision,
  LiveGoRequest,
  LoginScopeOption,
  Municipality,
  MunicipalityApplicantGuide,
  PartnerResolution,
  PMOCSession,
  PublicBirthdayHighlight,
  PublicDashboardConfig,
  ReleasedCertificateSnapshot,
  SandboxConfig,
  StaffBannerNotice,
  StaffDelegationConfig,
  TemporaryStaffAssignment,
  User,
  UserRole,
} from '../types';
import {
  countAccreditedCounselors,
  getEffectiveCertificateLayout,
  getMinimumCounselorCount,
  resolveCoupleCertificateData,
  resolveInitialCertificateSignatories,
} from '../utils/certificateLayout';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import { computeCrossLguResidentReferrals } from '../utils/crossLguReferralUtils';
import {
  DEFAULT_CERTIFICATE_DESIGN,
  DEFAULT_RECOMMENDED_SANDBOX_DAYS,
  deleteCounselorRemote,
  deleteCoupleRemote,
  deleteMunicipalityRemote,
  deleteSessionRemote,
  deleteUserRemote,
  fetchAllStateFromSupabase,
  fetchLatestEncoderAssistantVaultsRemote,
  fetchLatestStaffCredentialVaultRemote,
  fetchPublicBootstrapRemote,
  fetchSandboxConfigPublic,
  purgeSandboxRecordsRemote,
  regeneratePartnerPinRemote,
  submitPart2AnswersRemote,
  submitPartnerAnswersRemote,
  unlockPart2CoupleRemote,
  upsertAlmanacRepositoryRemote,
  upsertAppBrandingRemote,
  upsertBannerNoticesConfigRemote,
  upsertCalendarNotesConfigRemote,
  toggleCalendarNoteAttendanceRemote,
  upsertReportTemplateRemote,
  upsertCustomReportLibraryRemote,
  saveCrossLguResidencyDecisionRemote,
  upsertCounselorRemote,
  upsertCoupleRemote,
  upsertDelegationConfigRemote,
  upsertEncoderAssistantVaultsRemote,
  upsertFormTemplateRemote,
  upsertMunicipalityRemote,
  upsertSandboxConfigRemote,
  upsertSessionRemote,
  upsertStaffCredentialVaultRemote,
  upsertUserRemote,
  updateOwnProfileRemote,
} from '../lib/supabaseService';
import {
  ApiNotConfiguredError,
  fetchSessionApi,
  getApiSecurityMode,
  loginIdentifierApi,
  loginScopeApi,
  logoutApi,
  registerSuperAdminApi,
  verifyCurrentPasswordApi,
  type ApiSecurityMode,
} from '../lib/apiClient';
import {
  createEncoderAssistantVault,
  createStaffCredentialVault,
  decryptVaultEntries,
  encryptStaffPasswordForVault,
  EncoderAssistantVault,
  isValidEncoderAssistantVault,
  StaffCredentialVaultPayload,
  unlockEncoderAssistantVault,
  unlockStaffCredentialVault,
} from '../utils/credentialVaultUtils';
import type { AlmanacRepositoryPayload } from '../data/pmocCalendarFacts';
import {
  calculateAgeOnDate,
  evaluatePartnerDiscrepancies,
  generateSecurePin,
  getFieldStage,
  hashPassword,
  verifyPassword,
} from '../utils/pmocUtils';
import {
  AppThemePreset,
  getDefaultThemeIdForRole,
  getThemeById,
} from '../data/themes';
import {
  ALL_PROVINCE_SCOPE,
  UNASSIGNED_SCOPE,
  doStaffScopesOverlap,
  getUserAssignedDistricts,
  getUserAssignedMunicipalityIds,
  getUserVisibleMunicipalities,
  isDistrictScopeToken,
  listAvailableLoginScopesForUser,
  parseStaffScopes,
  resolveScopedSessionForUser,
  serializeStaffScopes,
  userCanSignInAtDistrict,
  userCanSignInAtMunicipality,
  userCanSignInAtProvince,
  userCoversMunicipality,
  userDirectlyAssignedToMunicipality,
} from '../utils/staffScopeUtils';
import {
  buildCertificateVerificationUrl,
  computeCertificateExpiryIso,
  normalizeValidityDays,
} from '../utils/certificateVerification';
import {
  canUserManageNotice,
  canUserSeeNoticeInConsole,
  doesNoticeMatchBannerViewer,
  isNoticeActive,
} from '../utils/bannerNoticeUtils';
import {
  countUpcomingApprovedSessionsForMunicipality,
  evaluateSessionAttendanceWindow,
  getLocalTodayIso,
  isPastDateIso,
  resolveAutoSessionTrack,
} from '../utils/sessionScheduleUtils';
import {
  canUserManageCalendarNote,
  filterCalendarNotesForUser,
  isCalendarEventScheduleKind,
  isDistrictOnlyCalendarKind,
  isSupervisorOnlyCalendarKind,
} from '../utils/calendarOpsUtils';
import {
  type BirthdayCelebrant,
  collectBirthdayCelebrants,
  getBirthdayMmDdForYear,
  getMissingStaffProfileFields,
  isStaffProfileComplete,
  isStaffProfileRequiredRole,
} from '../utils/birthdayUtils';

interface IUPODContextValue {
  loading: boolean;
  syncing: boolean;
  dbError: string | null;
  lastSyncedAt: string | null;
  apiSecurityMode: ApiSecurityMode;
  idleLogoutNotice: string | null;
  clearIdleLogoutNotice: () => void;
  idleScreensaverActive: boolean;
  idleSecondsRemaining: number;
  wakeFromIdleScreensaver: () => void;
  previewScreensaverActive: boolean;
  openScreensaverPreview: () => void;
  closeScreensaverPreview: () => void;
  refreshAll: (
    forceOrOptions?: boolean | { silent?: boolean; minIntervalMs?: number }
  ) => Promise<void>;

  currentUser: User | null;
  hasSuperAdmin: boolean;
  superAdminRegistrationRequired: boolean;
  registerSuperAdmin: (input: {
    name: string;
    email: string;
    designation: string;
    password: string;
  }) => Promise<{ success: boolean; error?: string }>;
  login: (
    identifier: string,
    password: string,
    selectedScope?: { scopeType: LoginScopeOption['scopeType']; scopeId: string }
  ) => Promise<{
    success: boolean;
    error?: string;
    requiresScopeSelection?: boolean;
    availableScopes?: LoginScopeOption[];
    staffName?: string;
  }>;
  loginByScopeAndPassword: (params: {
    scopeType: 'super_admin' | 'province' | 'district' | 'municipality' | 'any_staff';
    scopeId: string;
    password: string;
    onSuccessBeforeEnter?: () => Promise<void>;
  }) => Promise<{ success: boolean; error?: string }>;
  welcomeCueId: number;
  clearWelcomeCue: () => void;
  logout: () => void;

  isSuperAdmin: boolean;
  isProvinceManager: boolean;
  isDistrictSupervisor: boolean;
  isTempDistrictSupervisor: boolean;
  isEffectiveDistrictSupervisor: boolean;
  tempSupervisedDistricts: string[];
  supervisedDistricts: string[];
  vacantDistricts: string[];
  isMunicipalEncoder: boolean;
  isMunicipalAssistant: boolean;
  isViewOnly: boolean;
  assignedDistrict: string | null;
  visibleMunicipalities: Municipality[];
  activeMunicipalityId: string;
  setActiveMunicipalityId: (id: string) => void;
  activeMunicipality: Municipality | null;
  canOperateAsEncoderInMunicipality: (municipalityId: string) => boolean;
  canAssignCounselorsInMunicipality: (municipalityId: string) => boolean;
  temporaryAssignments: TemporaryStaffAssignment[];
  counselorLendings: CounselorLendingRecord[];
  assignTemporaryEncoderMunicipality: (
    encoderUserId: string,
    municipalityId: string,
    note?: string
  ) => Promise<{ success: boolean; error?: string }>;
  assignSupervisorScope: (
    supervisorUserId: string,
    targetScope: string,
    note?: string
  ) => Promise<{ success: boolean; error?: string }>;
  assignTemporaryDistrictSupervisor: (
    district: string,
    targetUserId: string,
    note?: string
  ) => Promise<{ success: boolean; error?: string }>;
  revertTemporaryAssignment: (
    assignmentId: string
  ) => Promise<{ success: boolean; error?: string }>;
  lendCounselorToMunicipality: (
    counselorId: string,
    toMunicipalityId: string,
    note?: string
  ) => Promise<{ success: boolean; error?: string }>;
  recallLentCounselor: (
    lendingId: string
  ) => Promise<{ success: boolean; error?: string }>;

  bannerNotices: StaffBannerNotice[];
  activeBannerNoticesForUser: StaffBannerNotice[];
  bannerNoticeClockMs: number;
  canManageBannerNotices: boolean;
  birthdayCelebrants: BirthdayCelebrant[];
  todayBirthdays: PublicBirthdayHighlight[];
  isOwnProfileComplete: boolean;
  missingOwnProfileFields: string[];
  needsMandatoryProfileCompletion: boolean;
  updateOwnProfile: (profile: {
    name: string;
    email?: string;
    designation: string;
    contactNumber: string;
    birthday: string;
    sex: string;
    officeEmployed: string;
    educationalAttainment: string;
    course?: string;
    employeeId?: string;
    accreditationNumber?: string;
  }) => Promise<{ success: boolean; user?: User; error?: string }>;
  createBannerNotice: (input: {
    severity: BannerNoticeSeverity;
    title: string;
    message: string;
    targetRoles: BannerNoticeTargetRole[];
    scopeMode: BannerNoticeScopeMode;
    targetDistricts: string[];
    targetMunicipalityIds: string[];
    expiresAt: string;
  }) => Promise<{ success: boolean; notice?: StaffBannerNotice; error?: string }>;
  updateBannerNotice: (
    noticeId: string,
    input: {
      severity: BannerNoticeSeverity;
      title: string;
      message: string;
      targetRoles: BannerNoticeTargetRole[];
      scopeMode: BannerNoticeScopeMode;
      targetDistricts: string[];
      targetMunicipalityIds: string[];
      expiresAt: string;
      clearManualExpiry?: boolean;
    }
  ) => Promise<{ success: boolean; notice?: StaffBannerNotice; error?: string }>;
  expireBannerNoticeNow: (noticeId: string) => Promise<{ success: boolean; error?: string }>;
  deleteBannerNotice: (noticeId: string) => Promise<{ success: boolean; error?: string }>;
  calendarNotes: CalendarNoteRecord[];
  canCreateCalendarNotes: boolean;
  canCreateOfficialActivities: boolean;
  canManageCalendarNote: (note: CalendarNoteRecord) => boolean;
  saveCalendarNote: (input: {
    id?: string;
    kind: CalendarNoteKind;
    title: string;
    description?: string;
    startDate: string;
    endDate?: string;
    isWholeMonth?: boolean;
    startTime?: string;
    endTime?: string;
    venue?: string;
    scopeType: CalendarNoteScopeType;
    targetDistricts: string[];
    targetMunicipalityIds: string[];
  }) => Promise<{ success: boolean; note?: CalendarNoteRecord; error?: string }>;
  deleteCalendarNote: (noteId: string) => Promise<{ success: boolean; error?: string }>;
  toggleCalendarNoteAttendance: (
    noteId: string,
    attending: boolean
  ) => Promise<{ success: boolean; error?: string }>;
  missingUpcomingScheduleMunis: Municipality[];
  pendingScheduleApprovalCount: number;
  pendingScheduleTransferCount: number;
  schedulesNavAlertCount: number;

  municipalities: Municipality[];
  users: User[];
  counselors: Counselor[];
  couples: CoupleRecord[];
  sessions: PMOCSession[];
  benchmarkCouples: CoupleRecord[];
  benchmarkSessions: PMOCSession[];
  rawCouples: CoupleRecord[];
  rawSessions: PMOCSession[];
  forms: FormTemplate[];
  activeForm: FormTemplate;
  // Per-Municipality & District Sandbox-by-Default & Go-Live Approval State
  sandboxDistricts: string[];
  liveMunicipalityIds: string[];
  municipalitySandboxSince: Record<string, string>;
  liveRequests: Record<string, LiveGoRequest>;
  liveDecisions: Record<string, LiveGoDecision>;
  recommendedSandboxDays: number;
  sandboxConfigUpdatedAt: string | null;
  sandboxConfigUpdatedBy?: string;
  workspaceMode: 'live' | 'sandbox';
  setWorkspaceMode: (mode: 'live' | 'sandbox') => void;
  isCurrentScopeLockedToSandbox: boolean;
  isEffectiveSandboxMode: boolean;
  isDistrictInSandbox: (district: string) => boolean;
  isMunicipalityInSandbox: (municipalityId: string) => boolean;
  getMunicipalitySandboxStartedAt: (municipalityId: string) => string | null;
  getMunicipalitySandboxDays: (municipalityId: string) => number;
  requestMunicipalityGoLive: (
    municipalityId: string,
    note?: string
  ) => Promise<{ success: boolean; error?: string }>;
  cancelMunicipalityGoLiveRequest: (
    municipalityId: string
  ) => Promise<{ success: boolean; error?: string }>;
  setMunicipalitySandboxMode: (
    municipalityId: string,
    enableSandbox: boolean,
    options?: { purgeOnEnd?: boolean }
  ) => Promise<{
    success: boolean;
    deletedCouples?: number;
    deletedSessions?: number;
    error?: string;
  }>;
  approveMunicipalityGoLive: (
    municipalityId: string,
    options?: { purgeOnEnd?: boolean }
  ) => Promise<{
    success: boolean;
    deletedCouples?: number;
    deletedSessions?: number;
    error?: string;
  }>;
  declineMunicipalityGoLiveRequest: (
    municipalityId: string,
    note?: string
  ) => Promise<{ success: boolean; error?: string }>;
  updateRecommendedSandboxDays: (
    days: number
  ) => Promise<{ success: boolean; error?: string }>;
  setDistrictSandboxMode: (
    district: string,
    enableSandbox: boolean,
    options?: { purgeOnEnd?: boolean }
  ) => Promise<{
    success: boolean;
    deletedCouples?: number;
    deletedSessions?: number;
    error?: string;
  }>;
  setMultipleDistrictsSandboxMode: (
    districts: string[],
    enableSandbox: boolean,
    options?: { purgeOnEnd?: boolean }
  ) => Promise<{
    success: boolean;
    deletedCouples?: number;
    deletedSessions?: number;
    error?: string;
  }>;
  purgeSandboxData: (scope: {
    municipalityId?: string;
    district?: string;
    all?: boolean;
  }) => Promise<{
    success: boolean;
    deletedCouples?: number;
    deletedSessions?: number;
    error?: string;
  }>;
  superAdminIconUrl: string | undefined;
  publicDashboardConfig: PublicDashboardConfig;
  updatePublicDashboardConfig: (
    next: Partial<PublicDashboardConfig>
  ) => Promise<{ success: boolean; error?: string }>;
  updateSuperAdminIcon: (iconUrl: string | undefined) => Promise<{ success: boolean; error?: string }>;
  consolidatedReportTemplate: ConsolidatedReportTemplate | null;
  saveConsolidatedReportTemplate: (
    template: ConsolidatedReportTemplate
  ) => Promise<{ success: boolean; error?: string }>;
  customReportLibrary: CustomReportLibraryConfig | null;
  saveCustomReportLibrary: (
    library: CustomReportLibraryConfig
  ) => Promise<{ success: boolean; error?: string }>;
  crossLguReferrals: CrossLguResidentReferral[];
  pendingCrossLguReferralCount: number;
  decideCrossLguResidency: (
    referral: Pick<CrossLguResidentReferral, 'coupleId' | 'partnerRole' | 'homeMunicipalityId'>,
    status: CrossLguResidencyStatus,
    note?: string
  ) => Promise<{ success: boolean; error?: string }>;
  almanacVersion: number;
  almanacSyncedAt: string | null;
  saveAlmanacRepository: (
    repo: AlmanacRepositoryPayload
  ) => Promise<{ success: boolean; error?: string }>;
  userThemeId: string;
  activeTheme: AppThemePreset;
  setUserThemeId: (themeId: string) => void;

  // Super Admin actions
  createMunicipality: (input: {
    name: string;
    district: string;
    hallAddress: string;
    contactNumber: string;
  }) => Promise<{ success: boolean; municipality?: Municipality; error?: string }>;
  updateMunicipality: (
    id: string,
    updates: Partial<Municipality>
  ) => Promise<{ success: boolean; error?: string }>;
  removeMunicipality: (id: string) => Promise<{ success: boolean; error?: string }>;

  createEncoderAccount: (input: {
    name: string;
    email?: string;
    username?: string;
    password: string;
    role?: UserRole;
    municipalityId?: string;
    assignedScopes?: string[];
    designation?: string;
    contactNumber?: string;
    birthday?: string;
  }) => Promise<{ success: boolean; user?: User; error?: string }>;
  updateStaffAssignments: (
    userId: string,
    scopes: string[]
  ) => Promise<{ success: boolean; user?: User; error?: string }>;
  updateEncoderStatus: (userId: string, status: 'Active' | 'Suspended') => Promise<void>;
  resetEncoderPassword: (userId: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
  removeEncoderAccount: (userId: string) => Promise<void>;
  staffPasswords: Record<string, string>;
  isStaffVaultUnlocked: boolean;
  unlockStaffVault: (superAdminPassword: string) => Promise<{ success: boolean; error?: string }>;
  assistantPasswords: Record<string, string>;
  isAssistantVaultUnlocked: boolean;
  unlockAssistantVault: (encoderPassword: string) => Promise<{ success: boolean; error?: string }>;

  // Form Builder actions
  saveFormTemplate: (form: FormTemplate) => Promise<{ success: boolean; error?: string }>;

  // Couple & Dual-Party Resolution actions
  createCoupleCase: (input: {
    municipalityId: string;
    groomLabel?: string;
    brideLabel?: string;
    groomBirthDate?: string;
    brideBirthDate?: string;
    groomAge?: number;
    brideAge?: number;
    groomNameParts?: Record<string, any>;
    brideNameParts?: Record<string, any>;
    targetWeddingDate?: string;
  }) => Promise<{ success: boolean; couple?: CoupleRecord; error?: string }>;
  submitPartnerIntake: (params: {
    coupleId: string;
    party: 'groom' | 'bride';
    partnerName: string;
    partnerAge?: number;
    answers: Record<string, any>;
  }) => Promise<{ success: boolean; couple?: CoupleRecord; error?: string }>;
  resolvePartnerDiscrepancy: (params: {
    coupleId: string;
    questionId: string;
    resolvedValue: any;
    strategy: PartnerResolution['strategy'];
    note?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  unlockPart2ForCouple: (coupleId: string) => Promise<{ success: boolean; error?: string }>;
  regeneratePartnerPin: (
    coupleId: string,
    party: 'groom' | 'bride'
  ) => Promise<{ success: boolean; error?: string }>;
  submitStaffPaperPart2: (params: {
    coupleId: string;
    party: 'groom' | 'bride';
    answers: Record<string, any>;
    counselorNotes?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  deleteCoupleCase: (id: string) => Promise<void>;

  // Partner Counselors actions
  saveCounselor: (
    input: Omit<Counselor, 'id' | 'createdAt'> & { id?: string }
  ) => Promise<{ success: boolean; error?: string }>;
  removeCounselor: (id: string) => Promise<void>;

  // Schedules actions
  saveSession: (
    input: Omit<PMOCSession, 'id' | 'sessionCode' | 'enrolledCoupleIds'> & {
      id?: string;
      sessionCode?: string;
      enrolledCoupleIds?: string[];
    }
  ) => Promise<{ success: boolean; mode?: 'published' | 'pending_approval'; error?: string }>;
  removeSession: (id: string) => Promise<void>;
  approvePendingSession: (sessionId: string) => Promise<{ success: boolean; error?: string }>;
  declinePendingSession: (sessionId: string) => Promise<{ success: boolean; error?: string }>;
  transferSessionDate: (
    sessionId: string,
    targetDate: string
  ) => Promise<{ success: boolean; mode?: 'transferred' | 'pending_confirmation'; error?: string }>;
  confirmSessionTransfer: (sessionId: string) => Promise<{ success: boolean; error?: string }>;
  declineSessionTransfer: (sessionId: string) => Promise<{ success: boolean; error?: string }>;
  assignCounselorToSession: (
    sessionId: string,
    counselorId: string,
    lane: 'orientation' | 'counseling'
  ) => Promise<{ success: boolean; alreadyAssigned?: boolean; error?: string }>;
  removeCounselorFromSession: (
    sessionId: string,
    counselorId: string,
    lane: 'orientation' | 'counseling'
  ) => Promise<{ success: boolean; error?: string }>;
  enrollCoupleInSession: (sessionId: string, coupleId: string) => Promise<void>;
  unenrollCoupleFromSession: (sessionId: string, coupleId: string) => Promise<void>;
  rescheduleCoupleSession: (params: {
    fromSessionId: string;
    coupleId: string;
    targetSessionId?: string | null;
    reason: string;
  }) => Promise<{ success: boolean; mode?: 'moved' | 'returned_to_queue'; error?: string }>;

  // Certificate, Office Guide & Attendance actions
  updateMunicipalityLogo: (municipalityId: string, logoUrl: string | undefined) => Promise<{ success: boolean; error?: string }>;
  updateCertificateDesign: (municipalityId: string, design: CertificateDesign) => Promise<{ success: boolean; error?: string }>;
  updateMunicipalityApplicantGuide: (
    municipalityId: string,
    guide: MunicipalityApplicantGuide
  ) => Promise<{ success: boolean; error?: string }>;
  updateCoupleAttendance: (
    coupleId: string,
    patch: {
      orientationAttended?: boolean;
      counselingAssigned?: boolean;
      counselingAttended?: boolean;
      attendanceNotes?: string;
      sandboxSimulateTime?: boolean;
      superAdminOverride?: boolean;
    }
  ) => Promise<{ success: boolean; couple?: CoupleRecord; error?: string }>;
  updateCoupleCoreDetails: (
    coupleId: string,
    payload: {
      groomName: string;
      brideName: string;
      groomBirthDate: string;
      brideBirthDate: string;
      groomAddress: string;
      brideAddress: string;
      scheduleDateIso?: string;
    }
  ) => Promise<{ success: boolean; couple?: CoupleRecord; error?: string }>;
  issueCoupleCertificate: (
    coupleId: string,
    certType?: CertificateType,
    options?: {
      signatories?: CertificateSignatorySnapshot[];
      customLayoutOverride?: CertificateLayoutTemplate;
    }
  ) => Promise<{ success: boolean; couple?: CoupleRecord; error?: string }>;
  updateCoupleCertificateCustomization: (
    coupleId: string,
    certType: CertificateType,
    patch: {
      customLayoutOverride?: CertificateLayoutTemplate | null;
      signatoriesSnapshot?: CertificateSignatorySnapshot[];
    }
  ) => Promise<{ success: boolean; couple?: CoupleRecord; error?: string }>;
  revokeCoupleCertificate: (
    coupleId: string,
    reason: string,
    certType?: CertificateType
  ) => Promise<{ success: boolean; couple?: CoupleRecord; error?: string }>;
  reinstateCoupleCertificate: (
    coupleId: string,
    certType?: CertificateType
  ) => Promise<{ success: boolean; couple?: CoupleRecord; error?: string }>;
  markCertificatePrinted: (
    coupleId: string,
    certType: CertificateType,
    snapshot: ReleasedCertificateSnapshot
  ) => Promise<{ success: boolean; couple?: CoupleRecord; error?: string }>;
  amendAndReissueCoupleCertificates: (
    coupleId: string,
    payload: {
      groomName: string;
      brideName: string;
      groomBirthDate: string;
      brideBirthDate: string;
      groomAddress: string;
      brideAddress: string;
      reason: string;
    }
  ) => Promise<{
    success: boolean;
    couple?: CoupleRecord;
    reissuedTypes?: CertificateType[];
    mandatoryPmcTriggered?: boolean;
    changedFields?: CertificateFieldChange[];
    error?: string;
  }>;
}

const IUPODContext = createContext<IUPODContextValue | undefined>(undefined);

export const IUPODProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [apiSecurityMode, setApiSecurityMode] = useState<ApiSecurityMode>('unknown');
  const [idleLogoutNotice, setIdleLogoutNotice] = useState<string | null>(null);
  const clearIdleLogoutNotice = useCallback(() => setIdleLogoutNotice(null), []);
  const [idleScreensaverActive, setIdleScreensaverActive] = useState(false);
  const [idleSecondsRemaining, setIdleSecondsRemaining] = useState(600);
  const [previewScreensaverActive, setPreviewScreensaverActive] = useState(false);
  const lastActivityRef = useRef<number>(Date.now());
  const lastServerHeartbeatRef = useRef<number>(Date.now());
  const idleScreensaverActiveRef = useRef<boolean>(false);
  idleScreensaverActiveRef.current = idleScreensaverActive;
  const previewScreensaverActiveRef = useRef<boolean>(false);
  previewScreensaverActiveRef.current = previewScreensaverActive;
  const [bootstrapHasSuperAdmin, setBootstrapHasSuperAdmin] = useState<boolean | null>(() => {
    try {
      return typeof window !== 'undefined' &&
        window.localStorage.getItem('iupod_has_super_admin_hint') === '1'
        ? true
        : null;
    } catch {
      return null;
    }
  });
  const [bootstrapVerified, setBootstrapVerified] = useState<boolean>(false);

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const currentUserRef = useRef<User | null>(null);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);
  const [welcomeCueId, setWelcomeCueId] = useState<number>(0);
  const clearWelcomeCue = useCallback(() => setWelcomeCueId(0), []);
  const [activeMunicipalityId, setActiveMunicipalityId] = useState<string>('all');

  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [counselors, setCounselors] = useState<Counselor[]>([]);
  const [allCouples, setAllCouples] = useState<CoupleRecord[]>([]);
  const [allSessions, setAllSessions] = useState<PMOCSession[]>([]);
  const [allBenchmarkCouples, setAllBenchmarkCouples] = useState<CoupleRecord[] | null>(null);
  const [allBenchmarkSessions, setAllBenchmarkSessions] = useState<PMOCSession[] | null>(null);
  const [forms, setForms] = useState<FormTemplate[]>([]);
  const [sandboxDistricts, setSandboxDistricts] = useState<string[]>([]);
  const [liveMunicipalityIds, setLiveMunicipalityIds] = useState<string[]>([]);
  const [municipalitySandboxSince, setMunicipalitySandboxSince] = useState<Record<string, string>>({});
  const [liveRequests, setLiveRequests] = useState<Record<string, LiveGoRequest>>({});
  const [liveDecisions, setLiveDecisions] = useState<Record<string, LiveGoDecision>>({});
  const [recommendedSandboxDays, setRecommendedSandboxDays] = useState<number>(
    DEFAULT_RECOMMENDED_SANDBOX_DAYS
  );
  const [sandboxConfigUpdatedAt, setSandboxConfigUpdatedAt] = useState<string | null>(null);
  const [sandboxConfigUpdatedBy, setSandboxConfigUpdatedBy] = useState<string | undefined>(undefined);
  const [temporaryAssignments, setTemporaryAssignments] = useState<TemporaryStaffAssignment[]>([]);
  const [counselorLendings, setCounselorLendings] = useState<CounselorLendingRecord[]>([]);
  const [bannerNotices, setBannerNotices] = useState<StaffBannerNotice[]>([]);
  const [bannerNoticeClockMs, setBannerNoticeClockMs] = useState<number>(() => Date.now());
  const [calendarNotes, setCalendarNotes] = useState<CalendarNoteRecord[]>([]);
  const [workspaceMode, setWorkspaceModeState] = useState<'live' | 'sandbox'>('sandbox');
  const userToggledWorkspaceRef = useRef<boolean>(false);
  const [superAdminIconUrl, setSuperAdminIconUrl] = useState<string | undefined>(undefined);
  const [publicDashboardConfig, setPublicDashboardConfig] = useState<PublicDashboardConfig>({
    enabled: false,
    showLoginButton: true,
  });
  const [staffCredentialVault, setStaffCredentialVault] =
    useState<StaffCredentialVaultPayload | null>(null);
  const [encoderAssistantVaults, setEncoderAssistantVaults] = useState<
    Record<string, EncoderAssistantVault>
  >({});
  const vaultPrivateKeyRef = useRef<CryptoKey | null>(null);
  const [decryptedStaffPasswords, setDecryptedStaffPasswords] = useState<Record<string, string>>({});
  const [isStaffVaultUnlocked, setIsStaffVaultUnlocked] = useState<boolean>(false);
  const encoderVaultPrivateKeyRef = useRef<CryptoKey | null>(null);
  const encoderVaultOwnerIdRef = useRef<string | null>(null);
  const [decryptedAssistantPasswords, setDecryptedAssistantPasswords] = useState<
    Record<string, string>
  >({});
  const [isEncoderVaultUnlocked, setIsEncoderVaultUnlocked] = useState<boolean>(false);
  const [almanacVersion, setAlmanacVersion] = useState<number>(0);
  const [almanacSyncedAt, setAlmanacSyncedAt] = useState<string | null>(null);
  const [consolidatedReportTemplate, setConsolidatedReportTemplate] =
    useState<ConsolidatedReportTemplate | null>(null);
  const [customReportLibrary, setCustomReportLibrary] =
    useState<CustomReportLibraryConfig | null>(null);
  const [remoteCrossLguReferrals, setRemoteCrossLguReferrals] = useState<
    CrossLguResidentReferral[] | null
  >(null);
  const [crossLguDecisionsConfig, setCrossLguDecisionsConfig] =
    useState<CrossLguResidentDecisionsConfig | null>(null);
  const [publicTodayBirthdays, setPublicTodayBirthdays] = useState<PublicBirthdayHighlight[]>([]);
  const [userThemeId, setUserThemeIdState] = useState<string>('ocean');

  useEffect(() => {
    if (!currentUser) {
      setUserThemeIdState('ocean');
      return;
    }
    try {
      const saved = localStorage.getItem(`iupod_theme_${currentUser.id}`);
      setUserThemeIdState(saved || getDefaultThemeIdForRole(currentUser.role));
    } catch {
      setUserThemeIdState(getDefaultThemeIdForRole(currentUser.role));
    }
  }, [currentUser]);

  const setUserThemeId = useCallback(
    (themeId: string) => {
      setUserThemeIdState(themeId);
      if (currentUser) {
        try {
          localStorage.setItem(`iupod_theme_${currentUser.id}`, themeId);
        } catch {
          // ignore storage quota errors
        }
      }
    },
    [currentUser]
  );

  const activeTheme = useMemo(
    () => getThemeById(userThemeId, currentUser?.role),
    [userThemeId, currentUser?.role]
  );

  const loadPublicBootstrap = useCallback(async (): Promise<{
    loaded: boolean;
    fallbackRequired?: boolean;
  }> => {
    const boot = await fetchPublicBootstrapRemote();
    setApiSecurityMode(getApiSecurityMode());
    if (boot.success && boot.data) {
      setMunicipalities(boot.data.municipalities);
      setUsers(boot.data.staffScopeMarkers);
      setBootstrapHasSuperAdmin(boot.data.hasSuperAdmin);
      setBootstrapVerified(true);
      try {
        if (typeof window !== 'undefined') {
          if (boot.data.hasSuperAdmin) {
            window.localStorage.setItem('iupod_has_super_admin_hint', '1');
          } else {
            window.localStorage.removeItem('iupod_has_super_admin_hint');
          }
        }
      } catch {
        // ignore storage errors
      }
      setCounselors([]);
      setAllCouples([]);
      setAllSessions([]);
      setAllBenchmarkCouples(null);
      setAllBenchmarkSessions(null);
      setForms([]);
      const sc = boot.data.sandboxConfig;
      setSandboxDistricts(sc?.sandboxDistricts || []);
      setLiveMunicipalityIds(sc?.liveMunicipalityIds || []);
      setMunicipalitySandboxSince(sc?.municipalitySandboxSince || {});
      setLiveRequests(sc?.liveRequests || {});
      setLiveDecisions(sc?.liveDecisions || {});
      setRecommendedSandboxDays(
        typeof sc?.recommendedSandboxDays === 'number'
          ? sc.recommendedSandboxDays
          : DEFAULT_RECOMMENDED_SANDBOX_DAYS
      );
      setSandboxConfigUpdatedAt(sc?.updatedAt || null);
      setSandboxConfigUpdatedBy(sc?.updatedBy);
      setSuperAdminIconUrl(boot.data.superAdminIconUrl);
      if (boot.data.publicDashboardConfig) {
        setPublicDashboardConfig(boot.data.publicDashboardConfig);
      }
      setPublicTodayBirthdays(boot.data.todayBirthdays || []);
      if (boot.data.almanacSyncedAt) {
        setAlmanacSyncedAt(boot.data.almanacSyncedAt);
      }
      setAlmanacVersion((v) => v + 1);
      setLastSyncedAt(new Date().toLocaleTimeString());
      return { loaded: true };
    }
    if (boot.fallbackRequired) {
      return { loaded: false, fallbackRequired: true };
    }
    setDbError(boot.error || 'Could not load public portal metadata.');
    return { loaded: false };
  }, []);

  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const lastSyncMsRef = useRef<number>(0);

  const refreshAll = useCallback(
    async (forceOrOptions?: boolean | { silent?: boolean; minIntervalMs?: number }) => {
      const forceStaffFetch = typeof forceOrOptions === 'boolean' ? forceOrOptions : false;
      const silent =
        typeof forceOrOptions === 'object' && forceOrOptions !== null
          ? Boolean(forceOrOptions.silent)
          : false;
      const minIntervalMs =
        typeof forceOrOptions === 'object' && forceOrOptions !== null
          ? forceOrOptions.minIntervalMs ?? 0
          : 0;

      if (minIntervalMs > 0 && Date.now() - lastSyncMsRef.current < minIntervalMs) {
        return;
      }
      if (refreshInFlightRef.current) {
        return refreshInFlightRef.current;
      }

      const run = (async () => {
        setSyncing(true);
        if (!silent) {
          setDbError(null);
        }

        try {
          // When unauthenticated and running in secured API mode, only fetch non-PII public bootstrap
          if (!forceStaffFetch && !currentUserRef.current && getApiSecurityMode() === 'secured') {
            await loadPublicBootstrap();
            lastSyncMsRef.current = Date.now();
            return;
          }

          const res = await fetchAllStateFromSupabase();
          setApiSecurityMode(getApiSecurityMode());
          if (res.unauthorized) {
            setCurrentUser(null);
            await loadPublicBootstrap();
            lastSyncMsRef.current = Date.now();
            return;
          }
          if (res.success && res.data) {
            if (res.currentUser) {
              const incomingUser = res.currentUser;
              setCurrentUser((prev) =>
                prev && JSON.stringify(prev) === JSON.stringify(incomingUser) ? prev : incomingUser
              );
            }
            const foundSuperAdmin =
              res.currentUser?.role === 'super_admin' ||
              res.data.users.some((u) => u.role === 'super_admin');
            if (foundSuperAdmin) {
              setBootstrapHasSuperAdmin(true);
              setBootstrapVerified(true);
              try {
                if (typeof window !== 'undefined') {
                  window.localStorage.setItem('iupod_has_super_admin_hint', '1');
                }
              } catch {
                // ignore
              }
            } else if (getApiSecurityMode() === 'legacy_fallback') {
              setBootstrapHasSuperAdmin(false);
              setBootstrapVerified(true);
            }
            setMunicipalities(res.data.municipalities);
            setUsers(res.data.users);
            setCounselors(res.data.counselors);
            setAllCouples(res.data.couples);
            setAllSessions(res.data.sessions);
            setAllBenchmarkCouples(res.data.benchmarkCouples || null);
            setAllBenchmarkSessions(res.data.benchmarkSessions || null);
            setForms(res.data.forms);
            const sc = res.data.sandboxConfig;
            setSandboxDistricts(sc?.sandboxDistricts || []);
            setLiveMunicipalityIds(sc?.liveMunicipalityIds || []);
            setMunicipalitySandboxSince(sc?.municipalitySandboxSince || {});
            setLiveRequests(sc?.liveRequests || {});
            setLiveDecisions(sc?.liveDecisions || {});
            setRecommendedSandboxDays(
              typeof sc?.recommendedSandboxDays === 'number'
                ? sc.recommendedSandboxDays
                : DEFAULT_RECOMMENDED_SANDBOX_DAYS
            );
            setSandboxConfigUpdatedAt(sc?.updatedAt || null);
            setSandboxConfigUpdatedBy(sc?.updatedBy);
            const dc = res.data.delegationConfig;
            setTemporaryAssignments(dc?.temporaryAssignments || []);
            setCounselorLendings(dc?.counselorLendings || []);
            const bnc = res.data.bannerNoticesConfig;
            setBannerNotices(bnc?.notices || []);
            setBannerNoticeClockMs(Date.now());
            const cnc = res.data.calendarNotesConfig;
            setCalendarNotes(cnc?.notes || []);
            setConsolidatedReportTemplate(res.data.reportTemplate ?? null);
            setCustomReportLibrary(res.data.customReportLibrary ?? null);
            setRemoteCrossLguReferrals(res.data.crossLguReferrals ?? null);
            setCrossLguDecisionsConfig(res.data.crossLguResidencyDecisions ?? null);
            setSuperAdminIconUrl(res.data.superAdminIconUrl);
            if (res.data.publicDashboardConfig) {
              setPublicDashboardConfig(res.data.publicDashboardConfig);
            }
            const remoteVault = res.data.staffCredentialVault || null;
            const remoteEncoderVaults = res.data.encoderAssistantVaults || {};
            setStaffCredentialVault(remoteVault);
            setEncoderAssistantVaults(remoteEncoderVaults);
            if (remoteVault && vaultPrivateKeyRef.current) {
              const plainMap = await decryptVaultEntries(
                remoteVault.entries,
                vaultPrivateKeyRef.current
              );
              setDecryptedStaffPasswords(plainMap);
            }
            if (encoderVaultPrivateKeyRef.current && encoderVaultOwnerIdRef.current) {
              const encSub =
                remoteEncoderVaults[encoderVaultOwnerIdRef.current] ||
                remoteVault?.encoderVaults?.[encoderVaultOwnerIdRef.current];
              if (encSub && isValidEncoderAssistantVault(encSub)) {
                const plainAsst = await decryptVaultEntries(
                  encSub.entries,
                  encoderVaultPrivateKeyRef.current
                );
                setDecryptedAssistantPasswords((prev) => ({ ...prev, ...plainAsst }));
              }
            }
            if (res.data.almanacSyncedAt) {
              setAlmanacSyncedAt(res.data.almanacSyncedAt);
            }
            setAlmanacVersion((v) => v + 1);
            lastSyncMsRef.current = Date.now();
            setLastSyncedAt(new Date().toLocaleTimeString());
          } else if (!silent) {
            setDbError(res.error || 'Could not reach Supabase database.');
          }
        } finally {
          setSyncing(false);
          setLoading(false);
          refreshInFlightRef.current = null;
        }
      })();

      refreshInFlightRef.current = run;
      return run;
    },
    [loadPublicBootstrap]
  );

  const initializeOrUnlockSuperAdminVault = useCallback(
    async (superAdminPassword: string): Promise<boolean> => {
      try {
        const latestVault =
          (await fetchLatestStaffCredentialVaultRemote()) || staffCredentialVault;

        if (!latestVault) {
          const { vault, privateKey } = await createStaffCredentialVault(superAdminPassword);
          await upsertStaffCredentialVaultRemote(vault);
          vaultPrivateKeyRef.current = privateKey;
          setStaffCredentialVault(vault);
          setDecryptedStaffPasswords({});
          setIsStaffVaultUnlocked(true);
          return true;
        }

        const privateKey = await unlockStaffCredentialVault(latestVault, superAdminPassword);
        if (!privateKey) {
          return false;
        }

        vaultPrivateKeyRef.current = privateKey;
        setStaffCredentialVault(latestVault);
        const plainMap = await decryptVaultEntries(latestVault.entries, privateKey);
        setDecryptedStaffPasswords(plainMap);
        setIsStaffVaultUnlocked(true);

        // Opportunistically backfill any decrypted assistant passwords into covering Municipal Encoders' sub-vaults
        try {
          const latestEncVaults = await fetchLatestEncoderAssistantVaultsRemote();
          const mergedEncVaults: Record<string, EncoderAssistantVault> = {
            ...encoderAssistantVaults,
            ...(latestVault.encoderVaults || {}),
            ...latestEncVaults,
          };
          let backfillChanged = false;
          const assistants = users.filter((u) => u.role === 'municipal_assistant');
          for (const ast of assistants) {
            const plainPass = plainMap[ast.id];
            if (!plainPass) continue;
            const astMuniIds = getUserAssignedMunicipalityIds(ast);
            for (const enc of users) {
              if (enc.role !== 'municipal_encoder') continue;
              const sub = mergedEncVaults[enc.id];
              if (!sub || !isValidEncoderAssistantVault(sub)) continue;
              if (sub.entries && sub.entries[ast.id]) continue;
              const covers = astMuniIds.some((mId) => {
                const muni = municipalities.find((m) => m.id === mId);
                return muni
                  ? userCoversMunicipality(enc, muni)
                  : userDirectlyAssignedToMunicipality(enc, mId);
              });
              if (!covers) continue;
              const encCipher = await encryptStaffPasswordForVault(sub.publicKeyJwk, plainPass);
              mergedEncVaults[enc.id] = {
                ...sub,
                entries: {
                  ...(sub.entries || {}),
                  [ast.id]: encCipher,
                },
                updatedAt: new Date().toISOString(),
              };
              backfillChanged = true;
            }
          }
          if (backfillChanged) {
            await upsertEncoderAssistantVaultsRemote(mergedEncVaults);
            setEncoderAssistantVaults(mergedEncVaults);
          }
        } catch {
          // Non-fatal backfill
        }

        return true;
      } catch {
        return false;
      }
    },
    [staffCredentialVault, encoderAssistantVaults, users, municipalities]
  );

  const initializeOrUnlockEncoderVault = useCallback(
    async (encoderUser: User, encoderPassword: string): Promise<boolean> => {
      const cleanPass = encoderPassword.trim();
      if (!cleanPass || encoderUser.role !== 'municipal_encoder') return false;
      try {
        const [latestEncVaults, latestMasterVault] = await Promise.all([
          fetchLatestEncoderAssistantVaultsRemote(),
          fetchLatestStaffCredentialVaultRemote(),
        ]);

        const mergedEncVaults: Record<string, EncoderAssistantVault> = {
          ...encoderAssistantVaults,
          ...(latestMasterVault?.encoderVaults || {}),
          ...latestEncVaults,
        };

        const existingSub = mergedEncVaults[encoderUser.id];
        if (existingSub && isValidEncoderAssistantVault(existingSub)) {
          const unlockedKey = await unlockEncoderAssistantVault(existingSub, cleanPass);
          if (unlockedKey) {
            encoderVaultPrivateKeyRef.current = unlockedKey;
            encoderVaultOwnerIdRef.current = encoderUser.id;
            const plainMap = await decryptVaultEntries(existingSub.entries, unlockedKey);
            setEncoderAssistantVaults(mergedEncVaults);
            setDecryptedAssistantPasswords(plainMap);
            setIsEncoderVaultUnlocked(true);
            return true;
          }
        }

        // First sign-in or password was rotated externally: provision a standalone encrypted sub-vault for this Encoder
        const { vault: newSubVault, privateKey } = await createEncoderAssistantVault(cleanPass);
        const nextEncVaults: Record<string, EncoderAssistantVault> = {
          ...mergedEncVaults,
          [encoderUser.id]: newSubVault,
        };

        const { error: encErr } = await upsertEncoderAssistantVaultsRemote(nextEncVaults);
        if (latestMasterVault) {
          void upsertStaffCredentialVaultRemote({
            ...latestMasterVault,
            encoderVaults: nextEncVaults,
            updatedAt: new Date().toISOString(),
          });
        }

        encoderVaultPrivateKeyRef.current = privateKey;
        encoderVaultOwnerIdRef.current = encoderUser.id;
        setEncoderAssistantVaults(nextEncVaults);
        setDecryptedAssistantPasswords({});
        setIsEncoderVaultUnlocked(true);
        return !encErr;
      } catch {
        return false;
      }
    },
    [encoderAssistantVaults]
  );

  const persistStaffPasswordInVault = useCallback(
    async (
      userId: string,
      plainPassword: string,
      options?: {
        targetUser?: User;
        reseedEncoderSubVault?: boolean;
      }
    ) => {
      const cleanPass = plainPassword.trim();
      if (!cleanPass) return;
      try {
        const [latestMasterVault, latestEncVaults] = await Promise.all([
          fetchLatestStaffCredentialVaultRemote(),
          fetchLatestEncoderAssistantVaultsRemote(),
        ]);
        const activeMaster = latestMasterVault || staffCredentialVault;

        const nextEncoderVaults: Record<string, EncoderAssistantVault> = {
          ...encoderAssistantVaults,
          ...(activeMaster?.encoderVaults || {}),
          ...latestEncVaults,
        };
        let encVaultsChanged = false;

        const resolvedTarget =
          options?.targetUser || users.find((u) => u.id === userId) || null;

        // If creating/resetting a Municipal Encoder password, provision/rotate their personal encrypted assistant sub-vault
        if (resolvedTarget?.role === 'municipal_encoder' && options?.reseedEncoderSubVault) {
          const { vault: newSubVault } = await createEncoderAssistantVault(cleanPass);
          if (vaultPrivateKeyRef.current) {
            const encMunis = getUserVisibleMunicipalities(resolvedTarget, municipalities);
            const encMuniIdSet = new Set(encMunis.map((m) => m.id));
            const coveredAssistants = users.filter(
              (u) =>
                u.role === 'municipal_assistant' &&
                getUserAssignedMunicipalityIds(u).some((mId) => encMuniIdSet.has(mId))
            );
            for (const asst of coveredAssistants) {
              const knownPass = decryptedStaffPasswords[asst.id];
              if (knownPass) {
                newSubVault.entries[asst.id] = await encryptStaffPasswordForVault(
                  newSubVault.publicKeyJwk,
                  knownPass
                );
              }
            }
          }
          nextEncoderVaults[resolvedTarget.id] = newSubVault;
          encVaultsChanged = true;
        }

        // If saving an Assistant Encoder password, encrypt it into every covering Municipal Encoder's sub-vault
        if (resolvedTarget?.role === 'municipal_assistant') {
          const targetMuniIds = getUserAssignedMunicipalityIds(resolvedTarget);
          const coveringEncoders = users.filter((u) => {
            if (u.role !== 'municipal_encoder') return false;
            return targetMuniIds.some((mId) => {
              const muni = municipalities.find((m) => m.id === mId);
              return muni
                ? userCoversMunicipality(u, muni)
                : userDirectlyAssignedToMunicipality(u, mId);
            });
          });
          for (const enc of coveringEncoders) {
            const sub = nextEncoderVaults[enc.id];
            if (sub && isValidEncoderAssistantVault(sub)) {
              const encCipher = await encryptStaffPasswordForVault(sub.publicKeyJwk, cleanPass);
              nextEncoderVaults[enc.id] = {
                ...sub,
                entries: {
                  ...(sub.entries || {}),
                  [userId]: encCipher,
                },
                updatedAt: new Date().toISOString(),
              };
              encVaultsChanged = true;
            }
          }

          // Immediately reflect the saved assistant password in-memory for the active Municipal Encoder
          if (
            currentUser?.role === 'municipal_encoder' &&
            targetMuniIds.some((mId) => {
              const muni = municipalities.find((m) => m.id === mId);
              return muni
                ? userCoversMunicipality(currentUser, muni)
                : userDirectlyAssignedToMunicipality(currentUser, mId);
            })
          ) {
            setDecryptedAssistantPasswords((prev) => ({ ...prev, [userId]: cleanPass }));
          }
        }

        if (encVaultsChanged) {
          const { error: encErr } = await upsertEncoderAssistantVaultsRemote(nextEncoderVaults);
          if (!encErr) {
            setEncoderAssistantVaults(nextEncoderVaults);
          }
        }

        if (activeMaster?.publicKeyJwk) {
          const encryptedForSuperAdmin = await encryptStaffPasswordForVault(
            activeMaster.publicKeyJwk,
            cleanPass
          );
          const updatedVault: StaffCredentialVaultPayload = {
            ...activeMaster,
            entries: {
              ...(activeMaster.entries || {}),
              [userId]: encryptedForSuperAdmin,
            },
            encoderVaults: nextEncoderVaults,
            updatedAt: new Date().toISOString(),
          };
          const { error } = await upsertStaffCredentialVaultRemote(updatedVault);
          if (!error) {
            setStaffCredentialVault(updatedVault);
            if (vaultPrivateKeyRef.current) {
              setDecryptedStaffPasswords((prev) => ({ ...prev, [userId]: cleanPass }));
            }
          }
        }
      } catch {
        // Non-fatal: primary passwordHash authentication still succeeded
      }
    },
    [
      staffCredentialVault,
      encoderAssistantVaults,
      users,
      municipalities,
      decryptedStaffPasswords,
      currentUser,
    ]
  );

  const removeStaffPasswordFromVault = useCallback(
    async (userId: string) => {
      try {
        const [latestMasterVault, latestEncVaults] = await Promise.all([
          fetchLatestStaffCredentialVaultRemote(),
          fetchLatestEncoderAssistantVaultsRemote(),
        ]);
        const activeMaster = latestMasterVault || staffCredentialVault;

        const nextEncoderVaults: Record<string, EncoderAssistantVault> = {
          ...encoderAssistantVaults,
          ...(activeMaster?.encoderVaults || {}),
          ...latestEncVaults,
        };
        let encChanged = false;
        if (userId in nextEncoderVaults) {
          delete nextEncoderVaults[userId];
          encChanged = true;
        }
        for (const [encId, sub] of Object.entries(nextEncoderVaults)) {
          if (sub?.entries && userId in sub.entries) {
            const cleaned = { ...sub.entries };
            delete cleaned[userId];
            nextEncoderVaults[encId] = {
              ...sub,
              entries: cleaned,
              updatedAt: new Date().toISOString(),
            };
            encChanged = true;
          }
        }
        if (encChanged) {
          const { error: encErr } = await upsertEncoderAssistantVaultsRemote(nextEncoderVaults);
          if (!encErr) {
            setEncoderAssistantVaults(nextEncoderVaults);
          }
        }

        if (activeMaster) {
          let masterChanged = encChanged;
          const nextEntries = { ...(activeMaster.entries || {}) };
          if (userId in nextEntries) {
            delete nextEntries[userId];
            masterChanged = true;
          }
          if (masterChanged) {
            const updatedVault: StaffCredentialVaultPayload = {
              ...activeMaster,
              entries: nextEntries,
              encoderVaults: nextEncoderVaults,
              updatedAt: new Date().toISOString(),
            };
            const { error } = await upsertStaffCredentialVaultRemote(updatedVault);
            if (!error) {
              setStaffCredentialVault(updatedVault);
            }
          }
        }
      } catch {
        // ignore cleanup error
      }
      setDecryptedStaffPasswords((prev) => {
        if (!(userId in prev)) return prev;
        const next = { ...prev };
        delete next[userId];
        return next;
      });
      setDecryptedAssistantPasswords((prev) => {
        if (!(userId in prev)) return prev;
        const next = { ...prev };
        delete next[userId];
        return next;
      });
    },
    [staffCredentialVault, encoderAssistantVaults]
  );

  const unlockStaffVault = useCallback(
    async (superAdminPassword: string) => {
      if (!currentUser || currentUser.role !== 'super_admin') {
        return { success: false, error: 'Super Admin access required.' };
      }
      let valid = false;
      if (currentUser.passwordHash) {
        valid = await verifyPassword(superAdminPassword, currentUser.passwordHash);
      } else {
        try {
          const check = await verifyCurrentPasswordApi(superAdminPassword);
          valid = Boolean(check.success);
        } catch {
          valid = false;
        }
      }
      if (!valid) {
        return { success: false, error: 'Incorrect Super Admin password.' };
      }
      const unlocked = await initializeOrUnlockSuperAdminVault(superAdminPassword);
      if (!unlocked) {
        return { success: false, error: 'Could not unlock encrypted password vault.' };
      }
      return { success: true };
    },
    [currentUser, initializeOrUnlockSuperAdminVault]
  );

  const unlockAssistantVault = useCallback(
    async (encoderPassword: string) => {
      if (!currentUser || currentUser.role !== 'municipal_encoder') {
        return { success: false, error: 'Municipal Encoder access required.' };
      }
      let valid = false;
      if (currentUser.passwordHash) {
        valid = await verifyPassword(encoderPassword, currentUser.passwordHash);
      } else {
        try {
          const check = await verifyCurrentPasswordApi(encoderPassword);
          valid = Boolean(check.success);
        } catch {
          valid = false;
        }
      }
      if (!valid) {
        return { success: false, error: 'Incorrect Municipal Encoder password.' };
      }
      const unlocked = await initializeOrUnlockEncoderVault(currentUser, encoderPassword);
      if (!unlocked) {
        return { success: false, error: 'Could not unlock encrypted assistant password vault.' };
      }
      return { success: true };
    },
    [currentUser, initializeOrUnlockEncoderVault]
  );

  const saveAlmanacRepository = useCallback(
    async (repo: AlmanacRepositoryPayload) => {
      const res = await upsertAlmanacRepositoryRemote(repo);
      if (res.error) return { success: false, error: res.error };
      if (res.updatedAt) setAlmanacSyncedAt(res.updatedAt);
      setAlmanacVersion((v) => v + 1);
      return { success: true };
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      // Standalone public phone intake or certificate verification URLs do not need staff state on boot
      const params =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const isPublicStandaloneUrl = Boolean(
        params &&
          (params.has('intake') ||
            params.has('walkin') ||
            params.has('apply') ||
            params.has('verify'))
      );

      try {
        // Auto-logout on every page refresh/reload: clear any prior server session cookie
        // and never auto-restore a signed-in staff session across reloads.
        setCurrentUser(null);
        await logoutApi().catch((err) => {
          if (err instanceof ApiNotConfiguredError) {
            throw err;
          }
        });
        if (cancelled) return;
        setApiSecurityMode(getApiSecurityMode());
        if (isPublicStandaloneUrl) {
          setLoading(false);
          setSyncing(false);
          return;
        }
        const boot = await loadPublicBootstrap();
        if (!cancelled && boot.fallbackRequired) {
          await refreshAll(true);
          return;
        }
        if (!cancelled) {
          setLoading(false);
          setSyncing(false);
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err instanceof ApiNotConfiguredError) {
          setApiSecurityMode('legacy_fallback');
          // In legacy pre-lockdown mode, skip full-DB boot on standalone intake URLs unless verify needs it
          if (
            params &&
            (params.has('intake') || params.has('walkin') || params.has('apply')) &&
            !params.has('verify')
          ) {
            setLoading(false);
            setSyncing(false);
            return;
          }
          await refreshAll(true);
          return;
        }
        setDbError(err?.message || 'Failed to initialize application.');
        setLoading(false);
        setSyncing(false);
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [loadPublicBootstrap, refreshAll]);

  // Also clear the server session cookie immediately when the tab is reloaded or closed
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePageHide = () => {
      if (!currentUserRef.current) return;
      if (getApiSecurityMode() !== 'secured') return;
      try {
        void fetch('/api/auth/session', {
          method: 'POST',
          credentials: 'same-origin',
          keepalive: true,
        });
      } catch {
        // ignore unload errors
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  const wakeFromIdleScreensaver = useCallback(() => {
    lastActivityRef.current = Date.now();
    setIdleScreensaverActive(false);
    setIdleSecondsRemaining(600);
    if (getApiSecurityMode() === 'secured') {
      lastServerHeartbeatRef.current = Date.now();
      void fetchSessionApi().catch(() => {});
    }
  }, []);

  const openScreensaverPreview = useCallback(() => {
    if (currentUser?.role !== 'super_admin') return;
    lastActivityRef.current = Date.now();
    setPreviewScreensaverActive(true);
  }, [currentUser?.role]);

  const closeScreensaverPreview = useCallback(() => {
    lastActivityRef.current = Date.now();
    setPreviewScreensaverActive(false);
    if (getApiSecurityMode() === 'secured') {
      lastServerHeartbeatRef.current = Date.now();
      void fetchSessionApi().catch(() => {});
    }
  }, []);

  // 25-minute rolling inactivity auto-logout with 10-minute Malthusian screensaver lead-in (starts at 15:00)
  useEffect(() => {
    if (!currentUser) {
      setIdleScreensaverActive(false);
      setPreviewScreensaverActive(false);
      setIdleSecondsRemaining(600);
      return;
    }
    const IDLE_LOGOUT_MS = 25 * 60 * 1000;
    const SCREENSAVER_START_MS = 15 * 60 * 1000;
    const HEARTBEAT_INTERVAL_MS = 8 * 60 * 1000;
    lastActivityRef.current = Date.now();
    lastServerHeartbeatRef.current = Date.now();

    let lastMouseX: number | null = null;
    let lastMouseY: number | null = null;

    const bumpActivity = () => {
      if (previewScreensaverActiveRef.current) return;
      const wasInScreensaver = idleScreensaverActiveRef.current;
      lastActivityRef.current = Date.now();
      if (wasInScreensaver) {
        setIdleScreensaverActive(false);
        setIdleSecondsRemaining(600);
        if (getApiSecurityMode() === 'secured') {
          lastServerHeartbeatRef.current = Date.now();
          void fetchSessionApi().catch(() => {});
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (previewScreensaverActiveRef.current) return;
      if (idleScreensaverActiveRef.current) {
        if (lastMouseX === null || lastMouseY === null) {
          lastMouseX = e.clientX;
          lastMouseY = e.clientY;
          return;
        }
        const dist = Math.hypot(e.clientX - lastMouseX, e.clientY - lastMouseY);
        if (dist < 14) return; // ignore tiny desk vibration while screensaver is running
      }
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      bumpActivity();
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    for (const ev of events) {
      window.addEventListener(ev, bumpActivity, { passive: true });
    }
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const checkId = window.setInterval(() => {
      if (previewScreensaverActiveRef.current) {
        lastActivityRef.current = Date.now();
        return;
      }
      const now = Date.now();
      const elapsed = now - lastActivityRef.current;

      // Refresh server session cookie periodically only while user is genuinely active
      if (
        elapsed < 5 * 60 * 1000 &&
        now - lastServerHeartbeatRef.current >= HEARTBEAT_INTERVAL_MS &&
        getApiSecurityMode() === 'secured'
      ) {
        lastServerHeartbeatRef.current = now;
        void fetchSessionApi().catch(() => {});
      }

      if (elapsed >= IDLE_LOGOUT_MS) {
        setIdleScreensaverActive(false);
        setPreviewScreensaverActive(false);
        setIdleSecondsRemaining(0);
        void logoutApi().catch(() => {});
        vaultPrivateKeyRef.current = null;
        setDecryptedStaffPasswords({});
        setIsStaffVaultUnlocked(false);
        encoderVaultPrivateKeyRef.current = null;
        encoderVaultOwnerIdRef.current = null;
        setDecryptedAssistantPasswords({});
        setIsEncoderVaultUnlocked(false);
        setWelcomeCueId(0);
        setCurrentUser(null);
        setActiveMunicipalityId('all');
        setIdleLogoutNotice(
          'Signed out automatically after 25 minutes of inactivity to protect municipal records.'
        );
        if (getApiSecurityMode() === 'secured') {
          void loadPublicBootstrap();
        }
        return;
      }

      if (elapsed >= SCREENSAVER_START_MS) {
        if (!idleScreensaverActiveRef.current) {
          lastMouseX = null;
          lastMouseY = null;
          setIdleScreensaverActive(true);
        }
        const remSec = Math.max(0, Math.ceil((IDLE_LOGOUT_MS - elapsed) / 1000));
        setIdleSecondsRemaining(remSec);
      } else if (idleScreensaverActiveRef.current) {
        setIdleScreensaverActive(false);
        setIdleSecondsRemaining(600);
      }
    }, 1000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, bumpActivity);
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.clearInterval(checkId);
    };
  }, [currentUser, loadPublicBootstrap]);

  // Keep a lightweight 30-second clock ticking so expired warnings/reminders disappear automatically on time
  useEffect(() => {
    const id = window.setInterval(() => {
      setBannerNoticeClockMs(Date.now());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  // Instant smart silent sync when staff returns to the browser tab or window focus
  useEffect(() => {
    if (!currentUser) return;
    const triggerSilentSync = () => {
      if (document.visibilityState === 'hidden' || idleScreensaverActiveRef.current) return;
      void refreshAll({ silent: true, minIntervalMs: 5000 });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerSilentSync();
      }
    };
    window.addEventListener('focus', triggerSilentSync);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', triggerSilentSync);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [currentUser, refreshAll]);

  const hasSuperAdmin = useMemo(
    () => (bootstrapHasSuperAdmin !== null ? bootstrapHasSuperAdmin : users.some((u) => u.role === 'super_admin')),
    [bootstrapHasSuperAdmin, users]
  );

  // Only show first-time Super Admin registration when the server explicitly confirmed
  // zero Super Admin accounts exist (never during loading, logout transitions, or transient errors).
  const superAdminRegistrationRequired = useMemo(
    () => bootstrapVerified && !loading && !dbError && !hasSuperAdmin,
    [bootstrapVerified, loading, dbError, hasSuperAdmin]
  );

  const isSuperAdmin = currentUser?.role === 'super_admin';
  const isProvinceManager = currentUser?.role === 'province_manager';
  const isDistrictSupervisor = currentUser?.role === 'district_supervisor';
  const isMunicipalEncoder = currentUser?.role === 'municipal_encoder';
  const isMunicipalAssistant = currentUser?.role === 'municipal_assistant';
  const isViewOnly = isProvinceManager || isDistrictSupervisor;

  // All registered Congressional Districts that have NO active permanent District Supervisor
  const vacantDistricts = useMemo(() => {
    const allDistricts = Array.from(
      new Set(municipalities.map((m) => m.district).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return allDistricts.filter(
      (dist) =>
        !users.some(
          (u) =>
            u.role === 'district_supervisor' &&
            u.status === 'Active' &&
            getUserAssignedDistricts(u).includes(dist)
        )
    );
  }, [municipalities, users]);

  // Strictly isolated single-clicked-scope model:
  // A user is acting as Temporary District Supervisor ONLY when signed into that District scope.
  const isTempDistrictSupervisor = Boolean(
    currentUser && currentUser.role === 'district_supervisor' && currentUser.isActingSession
  );

  const tempSupervisedDistricts = useMemo(() => {
    if (!currentUser || !isTempDistrictSupervisor) return [];
    return getUserAssignedDistricts(currentUser);
  }, [currentUser, isTempDistrictSupervisor]);

  const isEffectiveDistrictSupervisor = isDistrictSupervisor || isTempDistrictSupervisor;

  const supervisedDistricts = useMemo(() => {
    if (!currentUser) return [];
    if (isDistrictSupervisor || isTempDistrictSupervisor) {
      return getUserAssignedDistricts(currentUser);
    }
    return [];
  }, [currentUser, isDistrictSupervisor, isTempDistrictSupervisor]);

  const supervisedMunicipalityIdSet = useMemo(() => {
    if (isSuperAdmin) {
      return new Set(municipalities.map((m) => m.id));
    }
    if (!currentUser) return new Set<string>();
    const set = new Set<string>();
    if (isDistrictSupervisor || isTempDistrictSupervisor) {
      for (const m of getUserVisibleMunicipalities(currentUser, municipalities)) {
        set.add(m.id);
      }
    }
    return set;
  }, [isSuperAdmin, currentUser, isDistrictSupervisor, isTempDistrictSupervisor, municipalities]);

  const assignedDistrict = useMemo(() => {
    if (!currentUser) return null;
    if (isDistrictSupervisor || isTempDistrictSupervisor) {
      const dists = getUserAssignedDistricts(currentUser);
      const directMunis = getUserAssignedMunicipalityIds(currentUser);
      if (dists.length === 1 && directMunis.length === 0) {
        return dists[0];
      }
      return null;
    }
    return null;
  }, [isDistrictSupervisor, isTempDistrictSupervisor, currentUser]);

  // Strictly isolated to the single clicked Municipality / District (no cross-assignment merging)
  const visibleMunicipalities = useMemo(() => {
    return getUserVisibleMunicipalities(currentUser, municipalities);
  }, [currentUser, municipalities]);

  const canOperateAsEncoderInMunicipality = useCallback(
    (municipalityId: string): boolean => {
      if (!currentUser || !municipalityId || municipalityId === ALL_PROVINCE_SCOPE) return false;
      if (isSuperAdmin) return true;
      if (isMunicipalEncoder) {
        return userDirectlyAssignedToMunicipality(currentUser, municipalityId);
      }
      return false;
    },
    [currentUser, isSuperAdmin, isMunicipalEncoder]
  );

  const canAssignCounselorsInMunicipality = useCallback(
    (municipalityId: string): boolean => {
      if (!currentUser || !municipalityId || municipalityId === ALL_PROVINCE_SCOPE) return false;
      if (isSuperAdmin) return true;
      if (isMunicipalEncoder && userDirectlyAssignedToMunicipality(currentUser, municipalityId)) {
        return true;
      }
      if (isEffectiveDistrictSupervisor && supervisedMunicipalityIdSet.has(municipalityId)) {
        return true;
      }
      return false;
    },
    [
      currentUser,
      isSuperAdmin,
      isMunicipalEncoder,
      isEffectiveDistrictSupervisor,
      supervisedMunicipalityIdSet,
    ]
  );

  // Enforce strict scope isolation while allowing multi-municipality staff to switch among their assigned LGUs
  const scopedMunicipalityId = useMemo(() => {
    if (!currentUser) return 'all';
    if (currentUser.role === 'super_admin') {
      return activeMunicipalityId;
    }
    if (currentUser.role === 'municipal_assistant') {
      if (visibleMunicipalities.some((m) => m.id === activeMunicipalityId)) {
        return activeMunicipalityId;
      }
      return visibleMunicipalities[0]?.id || UNASSIGNED_SCOPE;
    }
    if (currentUser.role === 'municipal_encoder' && !isTempDistrictSupervisor) {
      if (visibleMunicipalities.some((m) => m.id === activeMunicipalityId)) {
        return activeMunicipalityId;
      }
      return visibleMunicipalities[0]?.id || UNASSIGNED_SCOPE;
    }
    // District Supervisors, Province Managers, and Temporary District Supervisors can view 'all' or focus any visible municipality
    if (
      activeMunicipalityId !== 'all' &&
      visibleMunicipalities.some((m) => m.id === activeMunicipalityId)
    ) {
      return activeMunicipalityId;
    }
    if (
      visibleMunicipalities.length === 1 &&
      !parseStaffScopes(currentUser.municipalityId).includes(ALL_PROVINCE_SCOPE) &&
      getUserAssignedDistricts(currentUser).length === 0 &&
      tempSupervisedDistricts.length === 0
    ) {
      return visibleMunicipalities[0].id;
    }
    return 'all';
  }, [
    currentUser,
    activeMunicipalityId,
    visibleMunicipalities,
    isTempDistrictSupervisor,
    tempSupervisedDistricts.length,
  ]);

  const activeMunicipality = useMemo(
    () => municipalities.find((m) => m.id === scopedMunicipalityId) || null,
    [municipalities, scopedMunicipalityId]
  );

  const isMunicipalityInSandbox = useCallback(
    (municipalityId: string) => {
      const muni = municipalities.find((m) => m.id === municipalityId);
      if (!muni) return true;
      if (sandboxDistricts.includes(muni.district)) return true;
      return !liveMunicipalityIds.includes(muni.id);
    },
    [municipalities, sandboxDistricts, liveMunicipalityIds]
  );

  const isDistrictInSandbox = useCallback(
    (district: string) => {
      if (sandboxDistricts.includes(district)) return true;
      const distMunis = municipalities.filter((m) => m.district === district);
      if (distMunis.length === 0) return true;
      return distMunis.every((m) => !liveMunicipalityIds.includes(m.id));
    },
    [municipalities, sandboxDistricts, liveMunicipalityIds]
  );

  const getMunicipalitySandboxStartedAt = useCallback(
    (municipalityId: string): string | null => {
      if (municipalitySandboxSince[municipalityId]) {
        return municipalitySandboxSince[municipalityId];
      }
      const muni = municipalities.find((m) => m.id === municipalityId);
      return muni?.createdAt || null;
    },
    [municipalitySandboxSince, municipalities]
  );

  const getMunicipalitySandboxDays = useCallback(
    (municipalityId: string): number => {
      const started = getMunicipalitySandboxStartedAt(municipalityId);
      if (!started) return 0;
      const ms = Date.now() - new Date(started).getTime();
      if (!Number.isFinite(ms) || ms <= 0) return 0;
      return Math.floor(ms / (1000 * 60 * 60 * 24));
    },
    [getMunicipalitySandboxStartedAt]
  );

  // Non-Super-Admin staff working inside any municipality/scope still in SANDBOX are locked to Sandbox until Super Admin approves Live
  const isCurrentScopeLockedToSandbox = useMemo(() => {
    if (!currentUser || isSuperAdmin) return false;
    // While municipalities/sandbox config are still loading, default safely to Sandbox so Live-only gates don't flash prematurely
    if (municipalities.length === 0) return true;
    if (activeMunicipality) {
      return isMunicipalityInSandbox(activeMunicipality.id);
    }
    if (isDistrictSupervisor && assignedDistrict) {
      return isDistrictInSandbox(assignedDistrict);
    }
    if (
      visibleMunicipalities.length === 0 ||
      visibleMunicipalities.every((m) => isMunicipalityInSandbox(m.id))
    ) {
      return true;
    }
    return false;
  }, [
    currentUser,
    isSuperAdmin,
    municipalities.length,
    activeMunicipality,
    isMunicipalityInSandbox,
    isDistrictSupervisor,
    assignedDistrict,
    isDistrictInSandbox,
    visibleMunicipalities,
  ]);

  // Reset manual workspace override when switching user accounts
  useEffect(() => {
    userToggledWorkspaceRef.current = false;
  }, [currentUser?.id]);

  // Auto-select workspace:
  // - Non-Super-Admin staff strictly follow their scope's Live vs Sandbox status (once Live, cannot switch back to Sandbox unless switched by Super Admin).
  // - Super Admin defaults to 'sandbox' when no Live LGUs exist yet, otherwise 'live', and may freely toggle.
  useEffect(() => {
    if (!currentUser) return;
    if (!isSuperAdmin) {
      setWorkspaceModeState(isCurrentScopeLockedToSandbox ? 'sandbox' : 'live');
      return;
    }
    if (userToggledWorkspaceRef.current) return;
    setWorkspaceModeState(liveMunicipalityIds.length === 0 ? 'sandbox' : 'live');
  }, [currentUser, isSuperAdmin, isCurrentScopeLockedToSandbox, liveMunicipalityIds.length]);

  const isEffectiveSandboxMode = isSuperAdmin
    ? workspaceMode === 'sandbox'
    : isCurrentScopeLockedToSandbox;

  const birthdayCelebrants = useMemo(
    () => collectBirthdayCelebrants(users, counselors, municipalities),
    [users, counselors, municipalities]
  );

  const todayBirthdays = useMemo<PublicBirthdayHighlight[]>(() => {
    const now = new Date(bannerNoticeClockMs);
    const yr = now.getFullYear();
    const todayMmDd = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const computed = birthdayCelebrants
      .filter((c) => getBirthdayMmDdForYear(c.birthday, yr) === todayMmDd)
      .map(({ id, name, roleLabel, scopeLabel, mmdd, personType }) => ({
        id,
        name,
        roleLabel,
        scopeLabel,
        mmdd,
        personType,
      }));
    if (computed.length > 0 || currentUser) {
      return computed;
    }
    return publicTodayBirthdays;
  }, [bannerNoticeClockMs, birthdayCelebrants, currentUser, publicTodayBirthdays]);

  const missingOwnProfileFields = useMemo(
    () => getMissingStaffProfileFields(currentUser),
    [currentUser]
  );

  const isOwnProfileComplete = useMemo(
    () => isStaffProfileComplete(currentUser),
    [currentUser]
  );

  const needsMandatoryProfileCompletion = useMemo(
    () =>
      Boolean(
        currentUser &&
          !loading &&
          municipalities.length > 0 &&
          isStaffProfileRequiredRole(currentUser.role) &&
          !isEffectiveSandboxMode &&
          !isOwnProfileComplete
      ),
    [
      currentUser,
      loading,
      municipalities.length,
      isEffectiveSandboxMode,
      isOwnProfileComplete,
    ]
  );

  const updateOwnProfile = useCallback(
    async (profile: {
      name: string;
      email?: string;
      designation: string;
      contactNumber: string;
      birthday: string;
      sex: string;
      officeEmployed: string;
      educationalAttainment: string;
      course?: string;
      employeeId?: string;
      accreditationNumber?: string;
    }): Promise<{ success: boolean; user?: User; error?: string }> => {
      if (!currentUser) {
        return { success: false, error: 'You must be signed in to update your profile.' };
      }
      const resolvedEmail =
        profile.email !== undefined ? profile.email.trim().toLowerCase() : currentUser.email;
      const resolvedEmpId =
        profile.employeeId !== undefined
          ? (profile.employeeId || '').trim() || undefined
          : currentUser.employeeId;
      const nextUser: User = {
        ...currentUser,
        name: profile.name.trim(),
        email: resolvedEmail,
        designation: profile.designation.trim(),
        contactNumber: profile.contactNumber.trim(),
        birthday: profile.birthday.trim(),
        sex: profile.sex.trim(),
        officeEmployed: profile.officeEmployed.trim(),
        educationalAttainment: profile.educationalAttainment.trim(),
        course: (profile.course || '').trim() || undefined,
        employeeId: resolvedEmpId,
        accreditationNumber: (profile.accreditationNumber || '').trim() || undefined,
      };
      const res = await updateOwnProfileRemote({
        id: currentUser.id,
        name: profile.name.trim(),
        ...(profile.email !== undefined ? { email: profile.email.trim().toLowerCase() } : {}),
        designation: profile.designation.trim(),
        contactNumber: profile.contactNumber.trim(),
        birthday: profile.birthday.trim(),
        sex: profile.sex.trim(),
        officeEmployed: profile.officeEmployed.trim(),
        educationalAttainment: profile.educationalAttainment.trim(),
        course: (profile.course || '').trim() || undefined,
        ...(profile.employeeId !== undefined
          ? { employeeId: (profile.employeeId || '').trim() || undefined }
          : {}),
        accreditationNumber: (profile.accreditationNumber || '').trim() || undefined,
      });
      if (res.error) {
        return { success: false, error: res.error };
      }
      const baseSavedUser = res.user || nextUser;
      const savedUser: User = {
        ...baseSavedUser,
        role: currentUser.role,
        municipalityId: currentUser.municipalityId,
        isActingSession: currentUser.isActingSession,
        actingRoleLabel: currentUser.actingRoleLabel,
        baseRole: currentUser.baseRole,
      };
      setCurrentUser(savedUser);
      setUsers((prev) =>
        prev.map((u) => (u.id === baseSavedUser.id ? { ...u, ...baseSavedUser } : u))
      );
      return { success: true, user: savedUser };
    },
    [currentUser]
  );

  const setWorkspaceMode = useCallback(
    (mode: 'live' | 'sandbox') => {
      // Only Super Admin may manually toggle between Live and Sandbox;
      // once a non-Super-Admin scope is Live, it cannot switch back to Sandbox unless switched by Super Admin.
      if (!isSuperAdmin) {
        return;
      }
      if (isCurrentScopeLockedToSandbox && mode === 'live') {
        return;
      }
      userToggledWorkspaceRef.current = true;
      setWorkspaceModeState(mode);
    },
    [isSuperAdmin, isCurrentScopeLockedToSandbox]
  );

  // Cleanly isolate transactional couples & sessions by Live vs Sandbox workspace
  const couples = useMemo(
    () => allCouples.filter((c) => Boolean(c.isSandbox) === isEffectiveSandboxMode),
    [allCouples, isEffectiveSandboxMode]
  );

  const sessions = useMemo(
    () => allSessions.filter((s) => Boolean(s.isSandbox) === isEffectiveSandboxMode),
    [allSessions, isEffectiveSandboxMode]
  );

  const benchmarkCouples = useMemo(() => {
    const src = allBenchmarkCouples || allCouples;
    return src.filter((c) => Boolean(c.isSandbox) === isEffectiveSandboxMode);
  }, [allBenchmarkCouples, allCouples, isEffectiveSandboxMode]);

  const benchmarkSessions = useMemo(() => {
    const src = allBenchmarkSessions || allSessions;
    return src.filter((s) => Boolean(s.isSandbox) === isEffectiveSandboxMode);
  }, [allBenchmarkSessions, allSessions, isEffectiveSandboxMode]);

  // Privacy-safe Cross-LGU Resident Referrals (isolated strictly by Live vs Sandbox mode)
  const crossLguReferrals = useMemo<CrossLguResidentReferral[]>(() => {
    const base =
      remoteCrossLguReferrals !== null
        ? remoteCrossLguReferrals
        : computeCrossLguResidentReferrals({
            couples: allCouples,
            sessions: allSessions,
            municipalities,
            forms,
            decisionsConfig: crossLguDecisionsConfig,
          });
    const decisionMap = crossLguDecisionsConfig?.decisions || {};
    return base
      .filter((ref) => Boolean(ref.isSandbox) === isEffectiveSandboxMode)
      .map((ref) => {
        const liveDec = decisionMap[ref.id];
        if (!liveDec) return ref;
        return {
          ...ref,
          decisionStatus: liveDec.status,
          decidedBy: liveDec.decidedBy,
          decidedAt: liveDec.decidedAt,
          decisionNote: liveDec.note,
        };
      });
  }, [
    remoteCrossLguReferrals,
    allCouples,
    allSessions,
    municipalities,
    forms,
    crossLguDecisionsConfig,
    isEffectiveSandboxMode,
  ]);

  // Pending Cross-LGU resident verifications in active scope (drives live badge on PMOC Archive tab)
  const pendingCrossLguReferralCount = useMemo(() => {
    if (!currentUser) return 0;
    const isApprover =
      currentUser.role === 'super_admin' || currentUser.role === 'municipal_encoder';
    if (!isApprover) return 0;
    const visIds = new Set(visibleMunicipalities.map((m) => m.id));
    return crossLguReferrals.filter((r) => {
      if (r.decisionStatus !== 'pending') return false;
      if (activeMunicipalityId !== 'all') {
        return r.homeMunicipalityId === activeMunicipalityId;
      }
      return currentUser.role === 'super_admin' || visIds.has(r.homeMunicipalityId);
    }).length;
  }, [currentUser, crossLguReferrals, activeMunicipalityId, visibleMunicipalities]);

  // Strict municipality isolation for Assistant Encoders: expose ONLY their directly assigned municipality(ies) across the entire app
  const assistantAllowedMuniIdSet = useMemo(() => {
    if (!isMunicipalAssistant) return null;
    return new Set(visibleMunicipalities.map((m) => m.id));
  }, [isMunicipalAssistant, visibleMunicipalities]);

  const exposedMunicipalities = useMemo(
    () =>
      assistantAllowedMuniIdSet
        ? municipalities.filter((m) => assistantAllowedMuniIdSet.has(m.id))
        : municipalities,
    [assistantAllowedMuniIdSet, municipalities]
  );

  const exposedCounselors = useMemo(
    () =>
      assistantAllowedMuniIdSet
        ? counselors.filter((c) => assistantAllowedMuniIdSet.has(c.municipalityId))
        : counselors,
    [assistantAllowedMuniIdSet, counselors]
  );

  const exposedUsers = useMemo(
    () =>
      assistantAllowedMuniIdSet
        ? users.filter(
            (u) =>
              u.id === currentUser?.id ||
              getUserAssignedMunicipalityIds(u).some((mId) => assistantAllowedMuniIdSet.has(mId))
          )
        : users,
    [assistantAllowedMuniIdSet, users, currentUser?.id]
  );

  const exposedCouples = useMemo(
    () =>
      assistantAllowedMuniIdSet
        ? couples.filter((c) => assistantAllowedMuniIdSet.has(c.municipalityId))
        : couples,
    [assistantAllowedMuniIdSet, couples]
  );

  const exposedSessions = useMemo(
    () =>
      assistantAllowedMuniIdSet
        ? sessions.filter((s) => assistantAllowedMuniIdSet.has(s.municipalityId))
        : sessions,
    [assistantAllowedMuniIdSet, sessions]
  );

  const exposedRawCouples = useMemo(
    () =>
      assistantAllowedMuniIdSet
        ? allCouples.filter((c) => assistantAllowedMuniIdSet.has(c.municipalityId))
        : allCouples,
    [assistantAllowedMuniIdSet, allCouples]
  );

  const exposedRawSessions = useMemo(
    () =>
      assistantAllowedMuniIdSet
        ? allSessions.filter((s) => assistantAllowedMuniIdSet.has(s.municipalityId))
        : allSessions,
    [assistantAllowedMuniIdSet, allSessions]
  );

  const exposedForms = useMemo(
    () =>
      assistantAllowedMuniIdSet
        ? forms.filter(
            (f) => f.municipalityId === 'all' || assistantAllowedMuniIdSet.has(f.municipalityId)
          )
        : forms,
    [assistantAllowedMuniIdSet, forms]
  );

  const exposedLiveRequests = useMemo(() => {
    if (!assistantAllowedMuniIdSet) return liveRequests;
    const filtered: typeof liveRequests = {};
    for (const [mId, req] of Object.entries(liveRequests)) {
      if (assistantAllowedMuniIdSet.has(mId)) filtered[mId] = req;
    }
    return filtered;
  }, [assistantAllowedMuniIdSet, liveRequests]);

  const exposedLiveDecisions = useMemo(() => {
    if (!assistantAllowedMuniIdSet) return liveDecisions;
    const filtered: typeof liveDecisions = {};
    for (const [mId, dec] of Object.entries(liveDecisions)) {
      if (assistantAllowedMuniIdSet.has(mId)) filtered[mId] = dec;
    }
    return filtered;
  }, [assistantAllowedMuniIdSet, liveDecisions]);

  // Determine the active form for the current municipal scope (fallback to blank scratch form)
  const activeForm: FormTemplate = useMemo(() => {
    const scopeId = scopedMunicipalityId !== 'all' ? scopedMunicipalityId : 'all';
    const specific = forms.find((f) => f.municipalityId === scopeId);
    if (specific) return specific;

    const globalForm = forms.find((f) => f.municipalityId === 'all') || forms[0];
    if (globalForm) {
      return scopeId === 'all'
        ? globalForm
        : {
            ...globalForm,
            id: `form_${scopeId}`,
            municipalityId: scopeId,
          };
    }

    return {
      id: scopeId === 'all' ? 'form_global' : `form_${scopeId}`,
      title: 'PMOC Bride & Groom Intake Form',
      description:
        'Independent mobile questionnaire for Bride and Groom with automatic matching on shared questions.',
      municipalityId: scopeId,
      updatedAt: new Date().toISOString(),
      fields: [],
    };
  }, [forms, scopedMunicipalityId]);

  const registerSuperAdmin = async (input: {
    name: string;
    email: string;
    designation: string;
    password: string;
  }) => {
    if (hasSuperAdmin) {
      return { success: false, error: 'A Super Admin account already exists.' };
    }
    if (!input.name.trim() || !input.email.trim() || input.password.trim().length < 6) {
      return {
        success: false,
        error: 'Provide full name, valid email, and a password of at least 6 characters.',
      };
    }

    try {
      const apiRes = await registerSuperAdminApi(input);
      if (!apiRes.success || !apiRes.user) {
        return { success: false, error: apiRes.error || 'Could not register Super Admin.' };
      }
      setIdleLogoutNotice(null);
      setCurrentUser(apiRes.user);
      setWelcomeCueId((n) => n + 1);
      setActiveMunicipalityId('all');
      await refreshAll(true);
      await initializeOrUnlockSuperAdminVault(input.password);
      return { success: true };
    } catch (err: any) {
      if (!(err instanceof ApiNotConfiguredError)) {
        return { success: false, error: err?.message || 'Could not register Super Admin.' };
      }
    }

    const passwordHash = await hashPassword(input.password);
    const adminUser: User = {
      id: `user_sa_${Date.now()}`,
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      username: input.email.trim().toLowerCase(),
      role: 'super_admin',
      municipalityId: 'all',
      designation: input.designation.trim() || 'Super Admin · Provincial PMOC Coordinator',
      passwordHash,
      status: 'Active',
      createdAt: new Date().toISOString(),
    };

    const { error } = await upsertUserRemote(adminUser);
    if (error) return { success: false, error };

    setUsers((prev) => [...prev, adminUser]);
    setCurrentUser(adminUser);
    setWelcomeCueId((n) => n + 1);
    setActiveMunicipalityId('all');
    await initializeOrUnlockSuperAdminVault(input.password);
    return { success: true };
  };

  const login = async (
    identifier: string,
    password: string,
    selectedScope?: { scopeType: LoginScopeOption['scopeType']; scopeId: string }
  ): Promise<{
    success: boolean;
    error?: string;
    requiresScopeSelection?: boolean;
    availableScopes?: LoginScopeOption[];
    staffName?: string;
  }> => {
    try {
      const apiRes = await loginIdentifierApi(identifier, password, selectedScope);
      if (apiRes.requiresScopeSelection && apiRes.availableScopes?.length) {
        return {
          success: false,
          requiresScopeSelection: true,
          availableScopes: apiRes.availableScopes,
          staffName: apiRes.staffName,
        };
      }
      if (!apiRes.success || !apiRes.user) {
        return { success: false, error: apiRes.error || 'Incorrect credentials.' };
      }
      const target = apiRes.user;
      setIdleLogoutNotice(null);
      setCurrentUser(target);
      setWelcomeCueId((n) => n + 1);
      await refreshAll(true);
      if (target.role === 'super_admin') {
        encoderVaultPrivateKeyRef.current = null;
        encoderVaultOwnerIdRef.current = null;
        setDecryptedAssistantPasswords({});
        setIsEncoderVaultUnlocked(false);
        await initializeOrUnlockSuperAdminVault(password);
      } else if (target.role === 'municipal_encoder') {
        vaultPrivateKeyRef.current = null;
        setDecryptedStaffPasswords({});
        setIsStaffVaultUnlocked(false);
        await initializeOrUnlockEncoderVault(target, password);
        if (!staffCredentialVault?.entries?.[target.id]) {
          void persistStaffPasswordInVault(target.id, password, { targetUser: target });
        }
      } else {
        vaultPrivateKeyRef.current = null;
        setDecryptedStaffPasswords({});
        setIsStaffVaultUnlocked(false);
        encoderVaultPrivateKeyRef.current = null;
        encoderVaultOwnerIdRef.current = null;
        setDecryptedAssistantPasswords({});
        setIsEncoderVaultUnlocked(false);
        if (
          !staffCredentialVault?.entries?.[target.id] ||
          target.role === 'municipal_assistant'
        ) {
          void persistStaffPasswordInVault(target.id, password, { targetUser: target });
        }
      }
      const targetVisible = getUserVisibleMunicipalities(target, municipalities);
      if (target.role === 'municipal_encoder' || target.role === 'municipal_assistant') {
        setActiveMunicipalityId(targetVisible[0]?.id || target.municipalityId || UNASSIGNED_SCOPE);
      } else {
        setActiveMunicipalityId('all');
      }
      return { success: true };
    } catch (err: any) {
      if (!(err instanceof ApiNotConfiguredError)) {
        return { success: false, error: err?.message || 'Sign-in failed.' };
      }
    }

    const cleanId = identifier.trim().toLowerCase();
    const dbTarget = users.find(
      (u) =>
        u.email.toLowerCase() === cleanId ||
        u.username.toLowerCase() === cleanId
    );
    if (!dbTarget) {
      return { success: false, error: 'No account found with that email or username.' };
    }
    if (dbTarget.status === 'Suspended') {
      return { success: false, error: 'This account is currently set to Inactive.' };
    }
    const valid = await verifyPassword(password, dbTarget.passwordHash);
    if (!valid) {
      return { success: false, error: 'Incorrect password.' };
    }

    const availableScopes = listAvailableLoginScopesForUser(
      dbTarget,
      municipalities,
      temporaryAssignments
    );
    if (availableScopes.length === 0) {
      return {
        success: false,
        error: 'This account has no Municipality or District assignment yet.',
      };
    }

    let chosenScope = availableScopes[0];
    if (selectedScope) {
      const matched = availableScopes.find(
        (opt) =>
          opt.scopeType === selectedScope.scopeType &&
          opt.scopeId === selectedScope.scopeId
      );
      if (!matched) {
        return {
          success: false,
          error: 'Selected Municipality or District is not assigned to this account.',
        };
      }
      chosenScope = matched;
    } else if (availableScopes.length > 1) {
      return {
        success: false,
        requiresScopeSelection: true,
        availableScopes,
        staffName: dbTarget.name,
      };
    }

    const resolved = resolveScopedSessionForUser(
      dbTarget,
      chosenScope.scopeType,
      chosenScope.scopeId,
      temporaryAssignments
    );
    const target: User = {
      ...dbTarget,
      role: resolved.role,
      municipalityId: resolved.municipalityId,
      isActingSession: resolved.isActingSession,
      actingRoleLabel: resolved.actingRoleLabel,
      baseRole: resolved.baseRole,
    };

    setCurrentUser(target);
    setWelcomeCueId((n) => n + 1);
    if (target.role === 'super_admin') {
      encoderVaultPrivateKeyRef.current = null;
      encoderVaultOwnerIdRef.current = null;
      setDecryptedAssistantPasswords({});
      setIsEncoderVaultUnlocked(false);
      await initializeOrUnlockSuperAdminVault(password);
    } else if (target.role === 'municipal_encoder') {
      vaultPrivateKeyRef.current = null;
      setDecryptedStaffPasswords({});
      setIsStaffVaultUnlocked(false);
      await initializeOrUnlockEncoderVault(target, password);
      if (!staffCredentialVault?.entries?.[target.id]) {
        void persistStaffPasswordInVault(target.id, password, { targetUser: target });
      }
    } else {
      vaultPrivateKeyRef.current = null;
      setDecryptedStaffPasswords({});
      setIsStaffVaultUnlocked(false);
      encoderVaultPrivateKeyRef.current = null;
      encoderVaultOwnerIdRef.current = null;
      setDecryptedAssistantPasswords({});
      setIsEncoderVaultUnlocked(false);
      if (
        !staffCredentialVault?.entries?.[target.id] ||
        target.role === 'municipal_assistant'
      ) {
        void persistStaffPasswordInVault(target.id, password, { targetUser: target });
      }
    }
    const targetVisible = getUserVisibleMunicipalities(target, municipalities);
    if (target.role === 'municipal_encoder' || target.role === 'municipal_assistant') {
      setActiveMunicipalityId(targetVisible[0]?.id || target.municipalityId || UNASSIGNED_SCOPE);
    } else {
      setActiveMunicipalityId('all');
    }
    return { success: true };
  };

  const loginByScopeAndPassword = async (params: {
    scopeType: 'super_admin' | 'province' | 'district' | 'municipality' | 'any_staff';
    scopeId: string;
    password: string;
    onSuccessBeforeEnter?: () => Promise<void>;
  }) => {
    const cleanPass = params.password;
    if (!cleanPass.trim()) {
      return { success: false, error: 'Please enter a password.' };
    }

    try {
      const apiRes = await loginScopeApi({
        scopeType: params.scopeType,
        scopeId: params.scopeId,
        password: cleanPass,
      });
      if (!apiRes.success || !apiRes.user) {
        return {
          success: false,
          error:
            apiRes.error ||
            (params.scopeType === 'super_admin'
              ? 'Incorrect Super Admin password.'
              : 'Incorrect password for this scope.'),
        };
      }
      const candidate = apiRes.user;
      if (params.onSuccessBeforeEnter) {
        await params.onSuccessBeforeEnter();
      }
      setIdleLogoutNotice(null);
      setCurrentUser(candidate);
      setWelcomeCueId((n) => n + 1);
      await refreshAll(true);
      if (candidate.role === 'super_admin') {
        encoderVaultPrivateKeyRef.current = null;
        encoderVaultOwnerIdRef.current = null;
        setDecryptedAssistantPasswords({});
        setIsEncoderVaultUnlocked(false);
        await initializeOrUnlockSuperAdminVault(cleanPass);
      } else if (candidate.role === 'municipal_encoder') {
        vaultPrivateKeyRef.current = null;
        setDecryptedStaffPasswords({});
        setIsStaffVaultUnlocked(false);
        await initializeOrUnlockEncoderVault(candidate, cleanPass);
        if (!staffCredentialVault?.entries?.[candidate.id]) {
          void persistStaffPasswordInVault(candidate.id, cleanPass, { targetUser: candidate });
        }
      } else {
        vaultPrivateKeyRef.current = null;
        setDecryptedStaffPasswords({});
        setIsStaffVaultUnlocked(false);
        encoderVaultPrivateKeyRef.current = null;
        encoderVaultOwnerIdRef.current = null;
        setDecryptedAssistantPasswords({});
        setIsEncoderVaultUnlocked(false);
        if (
          !staffCredentialVault?.entries?.[candidate.id] ||
          candidate.role === 'municipal_assistant'
        ) {
          void persistStaffPasswordInVault(candidate.id, cleanPass, { targetUser: candidate });
        }
      }
      if (params.scopeType === 'municipality') {
        setActiveMunicipalityId(params.scopeId);
      } else if (
        candidate.role === 'municipal_encoder' ||
        candidate.role === 'municipal_assistant'
      ) {
        const candVisible = getUserVisibleMunicipalities(candidate, municipalities);
        const inClickedDistrict =
          params.scopeType === 'district'
            ? candVisible.find((m) => m.district === params.scopeId)
            : undefined;
        setActiveMunicipalityId(
          inClickedDistrict?.id || candVisible[0]?.id || UNASSIGNED_SCOPE
        );
      } else {
        setActiveMunicipalityId('all');
      }
      return { success: true };
    } catch (err: any) {
      if (!(err instanceof ApiNotConfiguredError)) {
        return { success: false, error: err?.message || 'Sign-in failed.' };
      }
    }

    const targetMuniForLogin =
      params.scopeType === 'municipality'
        ? municipalities.find((m) => m.id === params.scopeId) || params.scopeId
        : null;

    const candidates = users
      .filter((u) => {
        if (params.scopeType === 'super_admin') {
          return u.role === 'super_admin';
        }
        if (params.scopeType === 'province') {
          return userCanSignInAtProvince(u);
        }
        if (params.scopeType === 'district') {
          return userCanSignInAtDistrict(u, params.scopeId, temporaryAssignments);
        }
        if (params.scopeType === 'any_staff') {
          return u.role !== 'super_admin';
        }
        return targetMuniForLogin
          ? userCanSignInAtMunicipality(u, targetMuniForLogin, temporaryAssignments)
          : false;
      })
      .sort((a, b) => {
        // When signing in at a specific municipality, check directly-assigned staff before district-covered staff
        if (params.scopeType === 'municipality') {
          const aDirect = userDirectlyAssignedToMunicipality(a, params.scopeId) ? 0 : 1;
          const bDirect = userDirectlyAssignedToMunicipality(b, params.scopeId) ? 0 : 1;
          return aDirect - bDirect;
        }
        return 0;
      });

    if (candidates.length === 0) {
      return {
        success: false,
        error:
          params.scopeType === 'super_admin'
            ? 'No Super Admin account has been registered yet.'
            : params.scopeType === 'province'
            ? 'No Province-Wide Manager account has been assigned yet.'
            : params.scopeType === 'district'
            ? `No staff account has been assigned to ${params.scopeId} yet.`
            : params.scopeType === 'any_staff'
            ? 'No staff accounts have been assigned yet.'
            : 'No staff account has been assigned to this municipality yet.',
      };
    }

    // Check active accounts first so password variation determines exact role & isolated single scope
    for (const rawCandidate of candidates) {
      if (rawCandidate.status !== 'Active') continue;
      const valid = await verifyPassword(cleanPass, rawCandidate.passwordHash);
      if (valid) {
        let resolvedScopeType: 'super_admin' | 'province' | 'district' | 'municipality' =
          params.scopeType === 'any_staff' ? 'municipality' : params.scopeType;
        let resolvedScopeId = params.scopeId;
        if (params.scopeType === 'any_staff') {
          const scopes = listAvailableLoginScopesForUser(
            rawCandidate,
            municipalities,
            temporaryAssignments
          );
          if (scopes.length > 0) {
            resolvedScopeType = scopes[0].scopeType;
            resolvedScopeId = scopes[0].scopeId;
          }
        }
        const resolved = resolveScopedSessionForUser(
          rawCandidate,
          resolvedScopeType,
          resolvedScopeId,
          temporaryAssignments
        );
        const candidate: User = {
          ...rawCandidate,
          role: resolved.role,
          municipalityId: resolved.municipalityId,
          isActingSession: resolved.isActingSession,
          actingRoleLabel: resolved.actingRoleLabel,
          baseRole: resolved.baseRole,
        };
        if (params.onSuccessBeforeEnter) {
          await params.onSuccessBeforeEnter();
        }
        setCurrentUser(candidate);
        setWelcomeCueId((n) => n + 1);
        if (candidate.role === 'super_admin') {
          encoderVaultPrivateKeyRef.current = null;
          encoderVaultOwnerIdRef.current = null;
          setDecryptedAssistantPasswords({});
          setIsEncoderVaultUnlocked(false);
          await initializeOrUnlockSuperAdminVault(cleanPass);
        } else if (candidate.role === 'municipal_encoder') {
          vaultPrivateKeyRef.current = null;
          setDecryptedStaffPasswords({});
          setIsStaffVaultUnlocked(false);
          await initializeOrUnlockEncoderVault(candidate, cleanPass);
          if (!staffCredentialVault?.entries?.[candidate.id]) {
            void persistStaffPasswordInVault(candidate.id, cleanPass, { targetUser: candidate });
          }
        } else {
          vaultPrivateKeyRef.current = null;
          setDecryptedStaffPasswords({});
          setIsStaffVaultUnlocked(false);
          encoderVaultPrivateKeyRef.current = null;
          encoderVaultOwnerIdRef.current = null;
          setDecryptedAssistantPasswords({});
          setIsEncoderVaultUnlocked(false);
          if (
            !staffCredentialVault?.entries?.[candidate.id] ||
            candidate.role === 'municipal_assistant'
          ) {
            void persistStaffPasswordInVault(candidate.id, cleanPass, { targetUser: candidate });
          }
        }
        if (params.scopeType === 'municipality') {
          setActiveMunicipalityId(params.scopeId);
        } else if (
          candidate.role === 'municipal_encoder' ||
          candidate.role === 'municipal_assistant'
        ) {
          const candVisible = getUserVisibleMunicipalities(candidate, municipalities);
          setActiveMunicipalityId(
            candVisible[0]?.id || candidate.municipalityId || UNASSIGNED_SCOPE
          );
        } else {
          setActiveMunicipalityId('all');
        }
        return { success: true };
      }
    }

    // Check inactive candidates so user gets an accurate status notice
    for (const candidate of candidates) {
      if (candidate.status === 'Suspended') {
        const valid = await verifyPassword(cleanPass, candidate.passwordHash);
        if (valid) {
          return { success: false, error: 'This account is currently set to Inactive.' };
        }
      }
    }

    return {
      success: false,
      error:
        params.scopeType === 'super_admin'
          ? 'Incorrect Super Admin password.'
          : 'Incorrect password for this scope.',
    };
  };

  const logout = () => {
    void logoutApi().catch(() => {});
    vaultPrivateKeyRef.current = null;
    setDecryptedStaffPasswords({});
    setIsStaffVaultUnlocked(false);
    encoderVaultPrivateKeyRef.current = null;
    encoderVaultOwnerIdRef.current = null;
    setDecryptedAssistantPasswords({});
    setIsEncoderVaultUnlocked(false);
    setWelcomeCueId(0);
    setCurrentUser(null);
    setActiveMunicipalityId('all');
    if (getApiSecurityMode() === 'secured') {
      void loadPublicBootstrap();
    }
  };

  const createMunicipality = async (input: {
    name: string;
    district: string;
    hallAddress: string;
    contactNumber: string;
  }) => {
    if (!isSuperAdmin) return { success: false, error: 'Super Admin access required.' };
    const cleanName = input.name.trim();
    if (!cleanName) return { success: false, error: 'Municipality name is required.' };

    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const newMuni: Municipality = {
      id: `muni_${slug}_${Date.now().toString(36)}`,
      name: cleanName,
      province: 'Iloilo',
      district: input.district || '2nd Congressional District',
      hallAddress: input.hallAddress.trim(),
      contactNumber: input.contactNumber.trim(),
      certificateDesign: {
        ...DEFAULT_CERTIFICATE_DESIGN,
        municipalityTitle: `Municipality of ${cleanName}`,
        officeLine: `Office of the Municipal Population Officer · ${cleanName}, Iloilo`,
      },
      createdAt: new Date().toISOString(),
    };

    const { error } = await upsertMunicipalityRemote(newMuni);
    if (error) return { success: false, error };

    // Every newly created municipality automatically starts in Sandbox with its training start timestamp recorded
    const latestCfg = await fetchSandboxConfigPublic();
    const nextSince = {
      ...(latestCfg.municipalitySandboxSince || municipalitySandboxSince),
      [newMuni.id]: newMuni.createdAt,
    };
    const nextLiveIds = (latestCfg.liveMunicipalityIds || liveMunicipalityIds).filter(
      (id) => id !== newMuni.id
    );
    const nextCfg: SandboxConfig = {
      ...latestCfg,
      liveMunicipalityIds: nextLiveIds,
      municipalitySandboxSince: nextSince,
      updatedAt: newMuni.createdAt,
      updatedBy: currentUser?.name || 'Super Admin',
    };
    await upsertSandboxConfigRemote(nextCfg);
    setLiveMunicipalityIds(nextLiveIds);
    setMunicipalitySandboxSince(nextSince);
    setSandboxConfigUpdatedAt(newMuni.createdAt);
    setSandboxConfigUpdatedBy(nextCfg.updatedBy);

    setMunicipalities((prev) => [...prev, newMuni].sort((a, b) => a.name.localeCompare(b.name)));
    return { success: true, municipality: newMuni };
  };

  const updateMunicipality = async (id: string, updates: Partial<Municipality>) => {
    if (isViewOnly || isMunicipalAssistant) {
      return { success: false, error: 'Only Super Admin or Municipal Encoder can modify municipality settings.' };
    }
    const target = municipalities.find((m) => m.id === id);
    if (!target) return { success: false, error: 'Municipality not found.' };
    const updated = { ...target, ...updates };
    const { error } = await upsertMunicipalityRemote(updated);
    if (error) return { success: false, error };
    setMunicipalities((prev) => prev.map((m) => (m.id === id ? updated : m)));
    return { success: true };
  };

  const removeMunicipality = async (id: string) => {
    if (!isSuperAdmin) return { success: false, error: 'Super Admin access required.' };
    const { error } = await deleteMunicipalityRemote(id);
    if (error) return { success: false, error };
    setMunicipalities((prev) => prev.filter((m) => m.id !== id));
    if (activeMunicipalityId === id) setActiveMunicipalityId('all');

    // Cleanly detach the removed municipality from any independent staff accounts without deleting the accounts
    const affectedUsers = users.filter((u) =>
      parseStaffScopes(u.municipalityId).includes(id)
    );
    if (affectedUsers.length > 0) {
      const updatedList: User[] = [];
      for (const u of affectedUsers) {
        const nextScopes = parseStaffScopes(u.municipalityId).filter((s) => s !== id);
        const updatedUser: User = {
          ...u,
          municipalityId: serializeStaffScopes(nextScopes),
        };
        await upsertUserRemote(updatedUser);
        updatedList.push(updatedUser);
      }
      const updatedMap = new Map(updatedList.map((u) => [u.id, u]));
      setUsers((prev) => prev.map((u) => updatedMap.get(u.id) || u));
    }

    return { success: true };
  };

  const updateSuperAdminIcon = async (iconUrl: string | undefined) => {
    if (!isSuperAdmin) return { success: false, error: 'Super Admin access required.' };
    const { error } = await upsertAppBrandingRemote({ superAdminIconUrl: iconUrl });
    if (error) return { success: false, error };
    setSuperAdminIconUrl(iconUrl);
    return { success: true };
  };

  const updatePublicDashboardConfig = async (next: Partial<PublicDashboardConfig>) => {
    if (!isSuperAdmin) return { success: false, error: 'Super Admin access required.' };
    const merged: PublicDashboardConfig = {
      enabled: next.enabled !== undefined ? Boolean(next.enabled) : publicDashboardConfig.enabled,
      showLoginButton:
        next.showLoginButton !== undefined
          ? Boolean(next.showLoginButton)
          : publicDashboardConfig.showLoginButton,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || 'Super Admin',
    };
    const { error } = await upsertAppBrandingRemote({ publicDashboard: merged });
    if (error) return { success: false, error };
    setPublicDashboardConfig(merged);
    return { success: true };
  };

  const hasPasswordCollisionInScope = async (params: {
    role: UserRole;
    scopes: string[];
    password?: string;
    passwordHash?: string;
    excludeUserId?: string;
  }) => {
    if (params.scopes.length === 0) return false;

    const peers = users.filter((u) => {
      if (u.id === params.excludeUserId) return false;
      const peerScopes = parseStaffScopes(u.municipalityId);
      return doStaffScopesOverlap(
        params.role,
        params.scopes,
        u.role,
        peerScopes,
        municipalities
      );
    });

    for (const peer of peers) {
      if (params.password) {
        if (await verifyPassword(params.password, peer.passwordHash)) {
          return true;
        }
      } else if (params.passwordHash && peer.passwordHash === params.passwordHash) {
        return true;
      }
    }
    return false;
  };

  const createEncoderAccount = async (input: {
    name: string;
    email?: string;
    username?: string;
    password: string;
    role?: UserRole;
    municipalityId?: string;
    assignedScopes?: string[];
    designation?: string;
    contactNumber?: string;
    birthday?: string;
  }) => {
    const targetRole: UserRole = input.role || 'municipal_encoder';
    const rawScopes =
      input.assignedScopes !== undefined
        ? input.assignedScopes
        : parseStaffScopes(input.municipalityId);
    const normalizedScopeValue = serializeStaffScopes(rawScopes);
    const normalizedScopes = parseStaffScopes(normalizedScopeValue);

    const targetAssistantMuni =
      normalizedScopes.length === 1
        ? municipalities.find((m) => m.id === normalizedScopes[0]) || null
        : null;
    const encoderAddingOwnAssistant =
      isMunicipalEncoder &&
      currentUser &&
      targetRole === 'municipal_assistant' &&
      Boolean(targetAssistantMuni && userCoversMunicipality(currentUser, targetAssistantMuni));

    if (targetRole === 'municipal_assistant') {
      if (!encoderAddingOwnAssistant && !isSuperAdmin) {
        return {
          success: false,
          error:
            'Assistant Encoders can only be created for a municipality currently assigned to your office.',
        };
      }
    } else if (!isSuperAdmin) {
      return { success: false, error: 'Unauthorized to provision this account.' };
    }
    if (!input.name.trim()) {
      return { success: false, error: 'Full name or label is required.' };
    }
    if (input.password.trim().length < 6) {
      return { success: false, error: 'Password must be at least 6 characters.' };
    }

    const providedEmail = input.email?.trim().toLowerCase() || '';
    const providedUsername = input.username?.trim().toLowerCase() || '';
    const slugBase =
      input.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '') || 'staff';
    const uniqueSuffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

    const emailClean = providedEmail || `${slugBase}.${uniqueSuffix}@iupod.local`;
    const userClean = providedUsername || providedEmail || `${slugBase}_${uniqueSuffix}`;

    if (
      (providedEmail || providedUsername) &&
      users.some(
        (u) =>
          (providedEmail && u.email.toLowerCase() === providedEmail) ||
          (providedUsername && u.username.toLowerCase() === providedUsername)
      )
    ) {
      return { success: false, error: 'An account with this email or username already exists.' };
    }

    if (
      targetRole === 'municipal_assistant' &&
      (normalizedScopes.length > 1 ||
        normalizedScopes.some(
          (tok) => tok === ALL_PROVINCE_SCOPE || isDistrictScopeToken(tok)
        ))
    ) {
      return {
        success: false,
        error:
          'Assistant Encoders can only be assigned to a single home municipality and cannot be assigned to multiple municipalities or districts.',
      };
    }

    if (
      await hasPasswordCollisionInScope({
        role: targetRole,
        scopes: normalizedScopes,
        password: input.password,
      })
    ) {
      return {
        success: false,
        error:
          'This password matches another staff account already assigned to one of the selected municipalities or districts. Use a distinct password variation.',
      };
    }

    const defaultDesignation =
      targetRole === 'province_manager'
        ? 'Province-Wide PMOC Manager'
        : targetRole === 'district_supervisor'
        ? 'District PMOC Supervisor'
        : targetRole === 'municipal_assistant'
        ? 'Assistant Encoder (Sub-Account)'
        : 'Municipal PMOC Encoder / Scheduler';

    const passwordHash = await hashPassword(input.password);
    const encoder: User = {
      id: `user_staff_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim(),
      email: emailClean,
      username: userClean,
      role: targetRole,
      municipalityId: normalizedScopeValue,
      designation: input.designation?.trim() || defaultDesignation,
      contactNumber: input.contactNumber?.trim(),
      birthday: input.birthday?.trim() || undefined,
      passwordHash,
      status: 'Active',
      createdAt: new Date().toISOString(),
    };

    const { error } = await upsertUserRemote(encoder);
    if (error) return { success: false, error };

    setUsers((prev) => [...prev, encoder]);
    await persistStaffPasswordInVault(encoder.id, input.password, {
      targetUser: encoder,
      reseedEncoderSubVault: encoder.role === 'municipal_encoder',
    });
    return { success: true, user: encoder };
  };

  const persistDelegationState = async (
    nextTemp: TemporaryStaffAssignment[],
    nextLendings: CounselorLendingRecord[]
  ): Promise<{ error?: string }> => {
    const cfg: StaffDelegationConfig = {
      temporaryAssignments: nextTemp,
      counselorLendings: nextLendings,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || 'Staff',
    };
    const res = await upsertDelegationConfigRemote(cfg);
    if (res.error) return res;
    setTemporaryAssignments(nextTemp);
    setCounselorLendings(nextLendings);
    return {};
  };

  const updateStaffAssignments = async (userId: string, scopes: string[]) => {
    if (!isSuperAdmin) {
      return { success: false, error: 'Only the Super Admin can assign or reassign staff.' };
    }
    const target = users.find((u) => u.id === userId);
    if (!target || target.role === 'super_admin') {
      return { success: false, error: 'Staff account not found.' };
    }

    const serialized = serializeStaffScopes(scopes);
    const cleanScopes = parseStaffScopes(serialized);

    // Strict single-municipality lock for Assistant Encoders
    if (
      target.role === 'municipal_assistant' &&
      (cleanScopes.length > 1 ||
        cleanScopes.some((tok) => tok === ALL_PROVINCE_SCOPE || isDistrictScopeToken(tok)))
    ) {
      return {
        success: false,
        error:
          'Assistant Encoders are locked to a single municipality and cannot be assigned to another municipality or district.',
      };
    }

    if (
      await hasPasswordCollisionInScope({
        role: target.role,
        scopes: cleanScopes,
        passwordHash: target.passwordHash,
        excludeUserId: target.id,
      })
    ) {
      return {
        success: false,
        error:
          'Another account assigned to this municipality/district uses the exact same password. Reset one password first before assigning them together.',
      };
    }

    const updated: User = {
      ...target,
      municipalityId: serialized,
    };

    const { error } = await upsertUserRemote(updated);
    if (error) return { success: false, error };

    setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));

    // If a permanent District Supervisor was just assigned to a district, clean up any temporary supervisor record for that district
    if (target.role === 'district_supervisor' && target.status === 'Active') {
      const newlyAssignedDists = new Set(cleanScopes.filter(isDistrictScopeToken));
      if (newlyAssignedDists.size > 0) {
        const cleanedTemp = temporaryAssignments.filter(
          (ta) =>
            !(ta.kind === 'temp_district_supervisor' && newlyAssignedDists.has(ta.targetScope))
        );
        if (cleanedTemp.length !== temporaryAssignments.length) {
          await persistDelegationState(cleanedTemp, counselorLendings);
        }
      }
    }

    return { success: true, user: updated };
  };

  // District Supervisor (or Temp District Supervisor / Super Admin) assigns an Encoder temporarily to another municipality in their district
  const assignTemporaryEncoderMunicipality = async (
    encoderUserId: string,
    municipalityId: string,
    note?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || (!isSuperAdmin && !isEffectiveDistrictSupervisor)) {
      return {
        success: false,
        error: 'Only a District Supervisor or Super Admin can temporarily assign Encoders to another municipality.',
      };
    }
    const target = users.find((u) => u.id === encoderUserId);
    if (!target) return { success: false, error: 'Staff account not found.' };
    if (target.role === 'municipal_assistant') {
      return {
        success: false,
        error:
          'Assistant Encoders are locked to their assigned municipality and cannot be assigned to another municipality.',
      };
    }
    if (target.role !== 'municipal_encoder') {
      return {
        success: false,
        error: 'Only Municipal Encoders can receive temporary cross-municipality Encoder assignments.',
      };
    }
    const targetMuni = municipalities.find((m) => m.id === municipalityId);
    if (!targetMuni) {
      return { success: false, error: 'Selected municipality not found.' };
    }
    if (!isSuperAdmin) {
      if (!supervisedMunicipalityIdSet.has(municipalityId)) {
        return {
          success: false,
          error: 'You can only assign Encoders to municipalities within your assigned district.',
        };
      }
      const encMuniIds = getUserAssignedMunicipalityIds(target);
      const inSupervisedDistrict = encMuniIds.some((mId) =>
        supervisedMunicipalityIdSet.has(mId)
      );
      if (!inSupervisedDistrict) {
        return {
          success: false,
          error: 'You can only assign Encoders who belong to your supervised district.',
        };
      }
    }

    const currentScopes = parseStaffScopes(target.municipalityId);
    if (currentScopes.includes(municipalityId)) {
      return {
        success: false,
        error: `${target.name} is already assigned to ${targetMuni.name}.`,
      };
    }

    const nextScopes = [...currentScopes, municipalityId];
    if (
      await hasPasswordCollisionInScope({
        role: target.role,
        scopes: nextScopes,
        passwordHash: target.passwordHash,
        excludeUserId: target.id,
      })
    ) {
      return {
        success: false,
        error: `Another staff account in ${targetMuni.name} uses the exact same password as ${target.name}. Ask Super Admin to reset one password first.`,
      };
    }

    const updatedUser: User = {
      ...target,
      municipalityId: serializeStaffScopes(nextScopes),
    };
    const { error: userErr } = await upsertUserRemote(updatedUser);
    if (userErr) return { success: false, error: userErr };

    const newRecord: TemporaryStaffAssignment = {
      id: `ta_enc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: target.id,
      targetScope: municipalityId,
      kind: 'encoder_temp_muni',
      assignedBy: currentUser.name,
      assignedById: currentUser.id,
      assignedAt: new Date().toISOString(),
      note: note?.trim() || undefined,
    };
    const nextTemp = [
      ...temporaryAssignments.filter(
        (ta) =>
          !(
            ta.userId === target.id &&
            ta.targetScope === municipalityId &&
            ta.kind === 'encoder_temp_muni'
          )
      ),
      newRecord,
    ];
    const { error: cfgErr } = await persistDelegationState(nextTemp, counselorLendings);
    if (cfgErr) return { success: false, error: cfgErr };

    setUsers((prev) => prev.map((u) => (u.id === target.id ? updatedUser : u)));
    return { success: true };
  };

  // Province Manager (or Super Admin) assigns a District Supervisor to another municipality or Congressional District
  const assignSupervisorScope = async (
    supervisorUserId: string,
    targetScope: string,
    note?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || (!isSuperAdmin && !isProvinceManager)) {
      return {
        success: false,
        error: 'Only the Province Manager or Super Admin can assign District Supervisors to other municipalities or districts.',
      };
    }
    const target = users.find((u) => u.id === supervisorUserId);
    if (!target || target.role !== 'district_supervisor') {
      return { success: false, error: 'District Supervisor account not found.' };
    }
    const cleanScope = targetScope.trim();
    if (!cleanScope || cleanScope === ALL_PROVINCE_SCOPE || cleanScope === UNASSIGNED_SCOPE) {
      return { success: false, error: 'Please select a valid municipality or Congressional District.' };
    }

    const isDistrictTarget = isDistrictScopeToken(cleanScope);
    if (isDistrictTarget) {
      const distExists = municipalities.some((m) => m.district === cleanScope);
      if (!distExists) {
        return { success: false, error: 'Selected Congressional District has no registered municipalities.' };
      }
    } else {
      const muniExists = municipalities.some((m) => m.id === cleanScope);
      if (!muniExists) {
        return { success: false, error: 'Selected municipality not found.' };
      }
    }

    const currentScopes = parseStaffScopes(target.municipalityId);
    if (currentScopes.includes(cleanScope)) {
      return { success: false, error: `${target.name} is already assigned to that scope.` };
    }

    const nextScopes = [...currentScopes, cleanScope];
    if (
      await hasPasswordCollisionInScope({
        role: target.role,
        scopes: nextScopes,
        passwordHash: target.passwordHash,
        excludeUserId: target.id,
      })
    ) {
      return {
        success: false,
        error:
          'Another account in the target municipality/district uses the exact same password as this Supervisor. Reset one password first.',
      };
    }

    const updatedUser: User = {
      ...target,
      municipalityId: serializeStaffScopes(nextScopes),
    };
    const { error: userErr } = await upsertUserRemote(updatedUser);
    if (userErr) return { success: false, error: userErr };

    const newRecord: TemporaryStaffAssignment = {
      id: `ta_sup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: target.id,
      targetScope: cleanScope,
      kind: 'supervisor_temp_scope',
      assignedBy: currentUser.name,
      assignedById: currentUser.id,
      assignedAt: new Date().toISOString(),
      note: note?.trim() || undefined,
    };

    // If assigning a Supervisor to a district, also auto-clear any temporary district supervisor on that district
    const nextTemp = [
      ...temporaryAssignments.filter(
        (ta) =>
          !(
            ta.userId === target.id &&
            ta.targetScope === cleanScope &&
            ta.kind === 'supervisor_temp_scope'
          ) &&
          !(
            isDistrictTarget &&
            ta.kind === 'temp_district_supervisor' &&
            ta.targetScope === cleanScope
          )
      ),
      newRecord,
    ];
    const { error: cfgErr } = await persistDelegationState(nextTemp, counselorLendings);
    if (cfgErr) return { success: false, error: cfgErr };

    setUsers((prev) => prev.map((u) => (u.id === target.id ? updatedUser : u)));
    return { success: true };
  };

  // Province Manager (or Super Admin) assigns an Encoder OR themselves as Temporary District Supervisor of a vacant district
  const assignTemporaryDistrictSupervisor = async (
    district: string,
    targetUserId: string,
    note?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || (!isSuperAdmin && !isProvinceManager)) {
      return {
        success: false,
        error: 'Only the Province Manager or Super Admin can appoint a Temporary District Supervisor.',
      };
    }
    const cleanDist = district.trim();
    if (!cleanDist || !municipalities.some((m) => m.district === cleanDist)) {
      return { success: false, error: 'Selected Congressional District not found.' };
    }

    const hasPermanentSupervisor = users.some(
      (u) =>
        u.role === 'district_supervisor' &&
        u.status === 'Active' &&
        getUserAssignedDistricts(u).includes(cleanDist)
    );
    if (hasPermanentSupervisor) {
      return {
        success: false,
        error: `${cleanDist} already has an active District Supervisor. Temporary Supervisors can only be appointed for vacant districts.`,
      };
    }

    const target = users.find((u) => u.id === targetUserId);
    if (!target || target.status !== 'Active') {
      return { success: false, error: 'Selected staff account is not active.' };
    }
    if (target.role === 'municipal_assistant') {
      return {
        success: false,
        error: 'Assistant Encoders cannot be assigned as Temporary District Supervisor.',
      };
    }
    const allowedTarget =
      target.role === 'municipal_encoder' ||
      (target.role === 'province_manager' && (isSuperAdmin || target.id === currentUser.id));
    if (!allowedTarget) {
      return {
        success: false,
        error:
          'Only an active Municipal Encoder or the Province Manager themselves can be assigned as Temporary District Supervisor.',
      };
    }

    const newRecord: TemporaryStaffAssignment = {
      id: `ta_tdsup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: target.id,
      targetScope: cleanDist,
      kind: 'temp_district_supervisor',
      assignedBy: currentUser.name,
      assignedById: currentUser.id,
      assignedAt: new Date().toISOString(),
      note: note?.trim() || undefined,
    };

    // One active Temporary District Supervisor per vacant district at a time
    const nextTemp = [
      ...temporaryAssignments.filter(
        (ta) => !(ta.kind === 'temp_district_supervisor' && ta.targetScope === cleanDist)
      ),
      newRecord,
    ];
    const { error } = await persistDelegationState(nextTemp, counselorLendings);
    if (error) return { success: false, error };
    return { success: true };
  };

  // One-click revert for any Temporary Staff Assignment
  const revertTemporaryAssignment = async (
    assignmentId: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser) return { success: false, error: 'Sign in required.' };
    const ta = temporaryAssignments.find((item) => item.id === assignmentId);
    if (!ta) return { success: false, error: 'Temporary assignment record not found.' };

    if (ta.kind === 'encoder_temp_muni') {
      const allowed =
        isSuperAdmin ||
        (isEffectiveDistrictSupervisor && supervisedMunicipalityIdSet.has(ta.targetScope));
      if (!allowed) {
        return {
          success: false,
          error: 'Only the District Supervisor or Super Admin can revert this temporary Encoder assignment.',
        };
      }
    } else {
      const allowed = isSuperAdmin || isProvinceManager;
      if (!allowed) {
        return {
          success: false,
          error: 'Only the Province Manager or Super Admin can revert this Supervisor assignment.',
        };
      }
    }

    const nextTemp = temporaryAssignments.filter((item) => item.id !== assignmentId);

    if (ta.kind === 'encoder_temp_muni' || ta.kind === 'supervisor_temp_scope') {
      const target = users.find((u) => u.id === ta.userId);
      if (target) {
        const stillGrantedByAnother = nextTemp.some(
          (other) =>
            other.userId === ta.userId &&
            other.targetScope === ta.targetScope &&
            (other.kind === 'encoder_temp_muni' || other.kind === 'supervisor_temp_scope')
        );
        if (!stillGrantedByAnother) {
          const remainingScopes = parseStaffScopes(target.municipalityId).filter(
            (s) => s !== ta.targetScope
          );
          const updatedUser: User = {
            ...target,
            municipalityId: serializeStaffScopes(remainingScopes),
          };
          const { error: userErr } = await upsertUserRemote(updatedUser);
          if (userErr) return { success: false, error: userErr };
          setUsers((prev) => prev.map((u) => (u.id === target.id ? updatedUser : u)));
        }
      }
    }

    const { error: cfgErr } = await persistDelegationState(nextTemp, counselorLendings);
    if (cfgErr) return { success: false, error: cfgErr };
    return { success: true };
  };

  // District Supervisor (or Temp District Supervisor / Super Admin) lends a counselor from one LGU to another LGU within their district
  const lendCounselorToMunicipality = async (
    counselorId: string,
    toMunicipalityId: string,
    note?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || (!isSuperAdmin && !isEffectiveDistrictSupervisor)) {
      return {
        success: false,
        error: 'Only a District Supervisor or Super Admin can lend counselors to another municipality.',
      };
    }
    const counselor = counselors.find((c) => c.id === counselorId);
    if (!counselor || counselor.status !== 'Active') {
      return { success: false, error: 'Active counselor record not found.' };
    }
    const fromMuni = municipalities.find((m) => m.id === counselor.municipalityId);
    const toMuni = municipalities.find((m) => m.id === toMunicipalityId);
    if (!fromMuni || !toMuni) {
      return { success: false, error: 'Source or target municipality not found.' };
    }
    if (fromMuni.id === toMuni.id) {
      return { success: false, error: 'Counselor already belongs to that municipality.' };
    }
    if (!isSuperAdmin) {
      if (
        !supervisedMunicipalityIdSet.has(fromMuni.id) ||
        !supervisedMunicipalityIdSet.has(toMuni.id)
      ) {
        return {
          success: false,
          error: 'District Supervisors can only lend counselors between municipalities within their assigned district.',
        };
      }
    }

    const duplicate = counselorLendings.some(
      (l) => l.counselorId === counselorId && l.toMunicipalityId === toMunicipalityId
    );
    if (duplicate) {
      return {
        success: false,
        error: `${counselor.name} is already lent to ${toMuni.name}.`,
      };
    }

    const newLending: CounselorLendingRecord = {
      id: `lend_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      counselorId: counselor.id,
      fromMunicipalityId: fromMuni.id,
      toMunicipalityId: toMuni.id,
      district: toMuni.district,
      assignedBy: currentUser.name,
      assignedById: currentUser.id,
      assignedAt: new Date().toISOString(),
      note: note?.trim() || undefined,
    };
    const nextLendings = [newLending, ...counselorLendings];
    const { error } = await persistDelegationState(temporaryAssignments, nextLendings);
    if (error) return { success: false, error };
    return { success: true };
  };

  const recallLentCounselor = async (
    lendingId: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || (!isSuperAdmin && !isEffectiveDistrictSupervisor)) {
      return {
        success: false,
        error: 'Only a District Supervisor or Super Admin can recall a lent counselor.',
      };
    }
    const lending = counselorLendings.find((l) => l.id === lendingId);
    if (!lending) return { success: false, error: 'Counselor lending record not found.' };
    if (
      !isSuperAdmin &&
      !supervisedMunicipalityIdSet.has(lending.toMunicipalityId) &&
      !supervisedMunicipalityIdSet.has(lending.fromMunicipalityId)
    ) {
      return {
        success: false,
        error: 'You can only recall counselor lendings inside your supervised district.',
      };
    }

    const nextLendings = counselorLendings.filter((l) => l.id !== lendingId);
    const { error } = await persistDelegationState(temporaryAssignments, nextLendings);
    if (error) return { success: false, error };
    return { success: true };
  };

  const canManageBannerNotices = Boolean(
    currentUser && (isSuperAdmin || isProvinceManager || isEffectiveDistrictSupervisor)
  );

  const persistBannerNoticesState = async (
    nextNotices: StaffBannerNotice[]
  ): Promise<{ error?: string }> => {
    const nowIso = new Date().toISOString();
    const cfg: BannerNoticesConfig = {
      notices: nextNotices,
      updatedAt: nowIso,
      updatedBy: currentUser?.name || 'Staff',
    };
    const res = await upsertBannerNoticesConfigRemote(cfg);
    if (res.error) return { error: res.error };
    setBannerNotices(nextNotices);
    setBannerNoticeClockMs(Date.now());
    return {};
  };

  const validateAndNormalizeNoticeDraft = (input: {
    severity: BannerNoticeSeverity;
    title: string;
    message: string;
    targetRoles: BannerNoticeTargetRole[];
    scopeMode: BannerNoticeScopeMode;
    targetDistricts: string[];
    targetMunicipalityIds: string[];
    expiresAt: string;
  }): {
    error?: string;
    clean?: {
      severity: BannerNoticeSeverity;
      title: string;
      message: string;
      targetRoles: BannerNoticeTargetRole[];
      scopeMode: BannerNoticeScopeMode;
      targetDistricts: string[];
      targetMunicipalityIds: string[];
      authorDistrictScope?: string[];
      expiresAt: string;
      authorRole: 'super_admin' | 'province_manager' | 'district_supervisor';
    };
  } => {
    if (!currentUser || !canManageBannerNotices) {
      return {
        error: 'Only Province Managers, District Supervisors, or Super Admins can publish banner notices.',
      };
    }

    const title = input.title.trim();
    const message = input.message.trim();
    if (!title) return { error: 'Please enter a short headline for the reminder or warning.' };
    if (!message) return { error: 'Please enter the warning or reminder message.' };

    const expMs = Date.parse(input.expiresAt);
    if (!input.expiresAt || Number.isNaN(expMs)) {
      return { error: 'A specific expiration date and time is mandatory.' };
    }
    if (expMs <= Date.now()) {
      return { error: 'Expiration date and time must be set in the future.' };
    }

    const actingAsSupervisorOnly = !isSuperAdmin && !isProvinceManager && isEffectiveDistrictSupervisor;
    const authorRole: 'super_admin' | 'province_manager' | 'district_supervisor' = isSuperAdmin
      ? 'super_admin'
      : isProvinceManager
      ? 'province_manager'
      : 'district_supervisor';

    const allowedRoles: BannerNoticeTargetRole[] = actingAsSupervisorOnly
      ? ['municipal_encoder', 'municipal_assistant']
      : ['district_supervisor', 'municipal_encoder', 'municipal_assistant'];

    const cleanRoles = Array.from(
      new Set(input.targetRoles.filter((r) => allowedRoles.includes(r)))
    );
    if (cleanRoles.length === 0) {
      return { error: 'Select at least one recipient role for this notice.' };
    }

    const allowedDistrictSet = actingAsSupervisorOnly
      ? new Set(supervisedDistricts)
      : isSuperAdmin || parseStaffScopes(currentUser.municipalityId).includes(ALL_PROVINCE_SCOPE)
      ? new Set(municipalities.map((m) => m.district).filter(Boolean))
      : new Set(visibleMunicipalities.map((m) => m.district).filter(Boolean));

    const allowedMuniIdSet = actingAsSupervisorOnly
      ? supervisedMunicipalityIdSet
      : isSuperAdmin
      ? new Set(municipalities.map((m) => m.id))
      : new Set(visibleMunicipalities.map((m) => m.id));

    if (actingAsSupervisorOnly && allowedDistrictSet.size === 0) {
      return { error: 'Your account does not currently have an assigned Congressional District.' };
    }

    let cleanDistricts = Array.from(
      new Set((input.targetDistricts || []).filter((d) => allowedDistrictSet.has(d)))
    );
    let cleanMuniIds = Array.from(
      new Set((input.targetMunicipalityIds || []).filter((id) => allowedMuniIdSet.has(id)))
    );

    let scopeMode: BannerNoticeScopeMode = input.scopeMode;
    if (scopeMode !== 'all_authorized') {
      if (cleanDistricts.length === 0 && cleanMuniIds.length === 0) {
        return {
          error: actingAsSupervisorOnly
            ? 'Select your entire district or at least one municipality within your district.'
            : 'Select Whole Province, at least one District, or at least one Municipality.',
        };
      }
      if (cleanDistricts.length > 0 && cleanMuniIds.length > 0) {
        scopeMode = 'mixed';
      } else if (cleanDistricts.length > 0) {
        scopeMode = 'districts';
      } else {
        scopeMode = 'municipalities';
      }
    } else {
      cleanDistricts = actingAsSupervisorOnly ? Array.from(allowedDistrictSet) : [];
      cleanMuniIds = [];
    }

    return {
      clean: {
        severity: input.severity === 'warning' ? 'warning' : 'reminder',
        title,
        message,
        targetRoles: cleanRoles,
        scopeMode,
        targetDistricts: cleanDistricts,
        targetMunicipalityIds: cleanMuniIds,
        authorDistrictScope: actingAsSupervisorOnly ? Array.from(allowedDistrictSet) : undefined,
        expiresAt: new Date(expMs).toISOString(),
        authorRole,
      },
    };
  };

  const createBannerNotice: IUPODContextValue['createBannerNotice'] = async (input) => {
    const validated = validateAndNormalizeNoticeDraft(input);
    if (validated.error || !validated.clean || !currentUser) {
      return { success: false, error: validated.error || 'Unable to publish notice.' };
    }
    const nowIso = new Date().toISOString();
    const notice: StaffBannerNotice = {
      id: `notice_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      severity: validated.clean.severity,
      title: validated.clean.title,
      message: validated.clean.message,
      targetRoles: validated.clean.targetRoles,
      scopeMode: validated.clean.scopeMode,
      targetDistricts: validated.clean.targetDistricts,
      targetMunicipalityIds: validated.clean.targetMunicipalityIds,
      authorDistrictScope: validated.clean.authorDistrictScope,
      expiresAt: validated.clean.expiresAt,
      createdByUserId: currentUser.id,
      createdByName: currentUser.name,
      createdByRole: validated.clean.authorRole,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextNotices = [notice, ...bannerNotices];
    const { error } = await persistBannerNoticesState(nextNotices);
    if (error) return { success: false, error };
    return { success: true, notice };
  };

  const updateBannerNotice: IUPODContextValue['updateBannerNotice'] = async (noticeId, input) => {
    const existing = bannerNotices.find((n) => n.id === noticeId);
    if (!existing) return { success: false, error: 'Notice not found.' };
    if (
      !canUserManageNotice({
        notice: existing,
        viewer: currentUser,
        viewerSupervisedDistricts: supervisedDistricts,
      })
    ) {
      return { success: false, error: 'You do not have permission to edit this notice.' };
    }

    const validated = validateAndNormalizeNoticeDraft(input);
    if (validated.error || !validated.clean) {
      return { success: false, error: validated.error || 'Unable to update notice.' };
    }

    const nowIso = new Date().toISOString();
    const updated: StaffBannerNotice = {
      ...existing,
      severity: validated.clean.severity,
      title: validated.clean.title,
      message: validated.clean.message,
      targetRoles: validated.clean.targetRoles,
      scopeMode: validated.clean.scopeMode,
      targetDistricts: validated.clean.targetDistricts,
      targetMunicipalityIds: validated.clean.targetMunicipalityIds,
      authorDistrictScope: validated.clean.authorDistrictScope ?? existing.authorDistrictScope,
      expiresAt: validated.clean.expiresAt,
      manuallyExpiredAt: input.clearManualExpiry ? undefined : existing.manuallyExpiredAt,
      updatedAt: nowIso,
    };

    const nextNotices = bannerNotices.map((n) => (n.id === noticeId ? updated : n));
    const { error } = await persistBannerNoticesState(nextNotices);
    if (error) return { success: false, error };
    return { success: true, notice: updated };
  };

  const expireBannerNoticeNow: IUPODContextValue['expireBannerNoticeNow'] = async (noticeId) => {
    const existing = bannerNotices.find((n) => n.id === noticeId);
    if (!existing) return { success: false, error: 'Notice not found.' };
    if (
      !canUserManageNotice({
        notice: existing,
        viewer: currentUser,
        viewerSupervisedDistricts: supervisedDistricts,
      })
    ) {
      return { success: false, error: 'You do not have permission to end this notice.' };
    }
    const nowIso = new Date().toISOString();
    const nextNotices = bannerNotices.map((n) =>
      n.id === noticeId ? { ...n, manuallyExpiredAt: nowIso, updatedAt: nowIso } : n
    );
    const { error } = await persistBannerNoticesState(nextNotices);
    if (error) return { success: false, error };
    return { success: true };
  };

  const deleteBannerNotice: IUPODContextValue['deleteBannerNotice'] = async (noticeId) => {
    const existing = bannerNotices.find((n) => n.id === noticeId);
    if (!existing) return { success: false, error: 'Notice not found.' };
    if (
      !canUserManageNotice({
        notice: existing,
        viewer: currentUser,
        viewerSupervisedDistricts: supervisedDistricts,
      })
    ) {
      return { success: false, error: 'You do not have permission to delete this notice.' };
    }
    const nextNotices = bannerNotices.filter((n) => n.id !== noticeId);
    const { error } = await persistBannerNoticesState(nextNotices);
    if (error) return { success: false, error };
    return { success: true };
  };

  const activeBannerNoticesForUser = useMemo(() => {
    if (!currentUser) return [];
    return bannerNotices
      .filter((notice) =>
        doesNoticeMatchBannerViewer({
          notice,
          viewer: currentUser,
          allMunicipalities: municipalities,
          viewerVisibleMunicipalities: visibleMunicipalities,
          viewerSupervisedDistricts: supervisedDistricts,
          activeMunicipalityId: scopedMunicipalityId,
          nowMs: bannerNoticeClockMs,
        })
      )
      .sort((a, b) => {
        if (a.severity !== b.severity) return a.severity === 'warning' ? -1 : 1;
        return Date.parse(a.expiresAt) - Date.parse(b.expiresAt);
      });
  }, [
    bannerNotices,
    currentUser,
    municipalities,
    visibleMunicipalities,
    supervisedDistricts,
    scopedMunicipalityId,
    bannerNoticeClockMs,
  ]);

  const exposedBannerNotices = useMemo(() => {
    if (!currentUser) return [];
    if (canManageBannerNotices) {
      return bannerNotices
        .filter((notice) =>
          canUserSeeNoticeInConsole({
            notice,
            viewer: currentUser,
            allMunicipalities: municipalities,
            viewerVisibleMunicipalities: visibleMunicipalities,
            viewerSupervisedDistricts: supervisedDistricts,
          })
        )
        .sort((a, b) => {
          const aActive = isNoticeActive(a, bannerNoticeClockMs);
          const bActive = isNoticeActive(b, bannerNoticeClockMs);
          if (aActive !== bActive) return aActive ? -1 : 1;
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
        });
    }
    return activeBannerNoticesForUser;
  }, [
    currentUser,
    canManageBannerNotices,
    bannerNotices,
    municipalities,
    visibleMunicipalities,
    supervisedDistricts,
    bannerNoticeClockMs,
    activeBannerNoticesForUser,
  ]);

  // Calendar Notes & Manager/Supervisor Targeted Activities (Supabase-synced & strictly isolated to active scope)
  const directlyAssignedMuniIdSet = useMemo(() => {
    if (!currentUser) return new Set<string>();
    return new Set<string>(getUserAssignedMunicipalityIds(currentUser));
  }, [currentUser]);

  const canCreateCalendarNotes = Boolean(
    currentUser &&
      (isSuperAdmin ||
        isProvinceManager ||
        isEffectiveDistrictSupervisor ||
        isMunicipalEncoder)
  );

  const canCreateOfficialActivities = Boolean(
    currentUser && (isSuperAdmin || isProvinceManager || isEffectiveDistrictSupervisor)
  );

  const persistCalendarNotesState = async (
    nextNotes: CalendarNoteRecord[]
  ): Promise<{ error?: string }> => {
    const res = await upsertCalendarNotesConfigRemote({
      notes: nextNotes,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || 'Staff',
    });
    if (res.error) return { error: res.error };
    setCalendarNotes(nextNotes);
    return {};
  };

  const canManageCalendarNote = useCallback(
    (note: CalendarNoteRecord): boolean => {
      return canUserManageCalendarNote(
        note,
        currentUser,
        supervisedDistricts,
        directlyAssignedMuniIdSet,
        municipalities
      );
    },
    [currentUser, supervisedDistricts, directlyAssignedMuniIdSet, municipalities]
  );

  const saveCalendarNote: IUPODContextValue['saveCalendarNote'] = async (input) => {
    if (!currentUser || !canCreateCalendarNotes) {
      return {
        success: false,
        error: 'Your role does not have permission to post calendar notes or activities.',
      };
    }

    const title = (input.title || '').trim();
    if (!title) {
      return { success: false, error: 'Please enter a short title for this calendar note.' };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate || '')) {
      return { success: false, error: 'Please choose a valid start date.' };
    }

    const isWholeMonth = Boolean(input.isWholeMonth);
    const startDate = input.startDate;
    let endDate = input.endDate && /^\d{4}-\d{2}-\d{2}$/.test(input.endDate)
      ? input.endDate
      : startDate;
    if (isWholeMonth) {
      const [y, m] = startDate.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      endDate = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    } else if (endDate < startDate) {
      return { success: false, error: 'End date cannot be earlier than start date.' };
    }

    const existing = input.id ? calendarNotes.find((n) => n.id === input.id) : undefined;
    if (input.id && !existing) {
      return { success: false, error: 'Calendar note not found.' };
    }
    if (existing && !canManageCalendarNote(existing)) {
      return { success: false, error: 'You do not have permission to edit this calendar note.' };
    }

    const isManagerOrAdmin = isSuperAdmin || isProvinceManager;
    const isSupervisorOnly = !isManagerOrAdmin && isEffectiveDistrictSupervisor;
    const isEncoderOnly = !isManagerOrAdmin && !isSupervisorOnly && isMunicipalEncoder;

    // Enforce kind permission:
    // - Encoders can create LGU No-Work, RP Lecture, AHYD Lecture, and Municipal Other Events
    // - District Supervisors & Province Managers CANNOT plot RP or AHYD Lectures (municipal-encoder events)
    // - District Meetings & General Conferences require District Supervisor, Province Manager, or Super Admin
    if (isEncoderOnly && isSupervisorOnlyCalendarKind(input.kind)) {
      return {
        success: false,
        error:
          'Only District Supervisors, Province Managers, or Super Admins can schedule District Meetings or General Conferences.',
      };
    }
    if (
      (isSupervisorOnly || isProvinceManager) &&
      (input.kind === 'rp_lecture' || input.kind === 'ahyd_lecture')
    ) {
      return {
        success: false,
        error:
          'RP Lectures and AHYD Lectures are municipal events plotted by Municipal Encoders.',
      };
    }

    const kind: CalendarNoteKind = input.kind;
    const isEventSchedule = isCalendarEventScheduleKind(kind);
    const districtOnlyKind = isDistrictOnlyCalendarKind(kind);

    let scopeType: CalendarNoteScopeType = districtOnlyKind ? 'districts' : input.scopeType;
    let cleanDistricts: string[] = [];
    let cleanMuniIds: string[] = [];
    let authorDistrictScope: string[] | undefined = undefined;

    if (isEncoderOnly) {
      const assignedMunis = municipalities.filter((m) => directlyAssignedMuniIdSet.has(m.id));
      const assignedDistricts = Array.from(
        new Set(assignedMunis.map((m) => m.district).filter(Boolean))
      );

      if (districtOnlyKind) {
        // RP Lecture & AHYD Lecture: automatically scoped to the Encoder's own District
        scopeType = 'districts';
        cleanDistricts = assignedDistricts;
        cleanMuniIds = [];
        authorDistrictScope = assignedDistricts.length > 0 ? assignedDistricts : undefined;
        if (cleanDistricts.length === 0) {
          return {
            success: false,
            error: 'No Congressional District found for your assigned municipality.',
          };
        }
      } else {
        // LGU No-Work & Other Events (for Encoders): strictly municipal level
        scopeType = 'municipalities';
        cleanMuniIds = Array.from(
          new Set(
            (input.targetMunicipalityIds || []).filter((id) => directlyAssignedMuniIdSet.has(id))
          )
        );
        if (cleanMuniIds.length === 0) {
          const firstAssigned = Array.from(directlyAssignedMuniIdSet)[0];
          if (firstAssigned) cleanMuniIds = [firstAssigned];
        }
        if (cleanMuniIds.length === 0) {
          return {
            success: false,
            error: 'No assigned municipality found for your Municipal Encoder account.',
          };
        }
      }
    } else if (isSupervisorOnly) {
      if (supervisedDistricts.length === 0) {
        return {
          success: false,
          error: 'Your District Supervisor account has no assigned Congressional District.',
        };
      }
      authorDistrictScope = [...supervisedDistricts];
      const allowedDistrictSet = new Set(supervisedDistricts);
      cleanDistricts = Array.from(
        new Set((input.targetDistricts || []).filter((d) => allowedDistrictSet.has(d)))
      );
      cleanMuniIds = Array.from(
        new Set(
          (input.targetMunicipalityIds || []).filter((id) => supervisedMunicipalityIdSet.has(id))
        )
      );

      if (districtOnlyKind || scopeType === 'all' || scopeType === 'districts') {
        scopeType = 'districts';
        if (cleanDistricts.length === 0) cleanDistricts = [...supervisedDistricts];
        cleanMuniIds = [];
      } else {
        if (cleanMuniIds.length === 0 && cleanDistricts.length === 0) {
          return {
            success: false,
            error: 'Select at least one municipality or district within your supervised scope.',
          };
        }
      }
    } else {
      // Province Manager / Super Admin
      const validDistrictSet = new Set(municipalities.map((m) => m.district).filter(Boolean));
      const validMuniSet = new Set(municipalities.map((m) => m.id));
      cleanDistricts = Array.from(
        new Set((input.targetDistricts || []).filter((d) => validDistrictSet.has(d)))
      );
      cleanMuniIds = Array.from(
        new Set((input.targetMunicipalityIds || []).filter((id) => validMuniSet.has(id)))
      );

      if (districtOnlyKind) {
        scopeType = 'districts';
        if (cleanDistricts.length === 0) {
          return { success: false, error: 'Select at least one Congressional District.' };
        }
        cleanMuniIds = [];
      } else if (scopeType === 'all') {
        cleanDistricts = [];
        cleanMuniIds = [];
      } else if (scopeType === 'districts') {
        if (cleanDistricts.length === 0) {
          return { success: false, error: 'Select at least one Congressional District.' };
        }
        cleanMuniIds = [];
      } else {
        if (cleanMuniIds.length === 0 && cleanDistricts.length === 0) {
          return {
            success: false,
            error: 'Select at least one municipality or district.',
          };
        }
      }
    }

    const nowIso = new Date().toISOString();
    const record: CalendarNoteRecord = {
      id: existing?.id || `calnote-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind,
      title,
      description: input.description?.trim() || undefined,
      startDate,
      endDate,
      isWholeMonth,
      startTime: isEventSchedule ? input.startTime?.trim() || undefined : undefined,
      endTime: isEventSchedule ? input.endTime?.trim() || undefined : undefined,
      venue: isEventSchedule ? input.venue?.trim() || undefined : undefined,
      attendees: isEventSchedule ? existing?.attendees : undefined,
      scopeType,
      targetDistricts: cleanDistricts,
      targetMunicipalityIds: cleanMuniIds,
      authorDistrictScope: authorDistrictScope ?? existing?.authorDistrictScope,
      createdByUserId: existing?.createdByUserId || currentUser.id,
      createdByName: existing?.createdByName || currentUser.name,
      createdByRole: existing?.createdByRole || currentUser.role,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const nextNotes = existing
      ? calendarNotes.map((n) => (n.id === existing.id ? record : n))
      : [record, ...calendarNotes];

    const { error } = await persistCalendarNotesState(nextNotes);
    if (error) return { success: false, error };
    return { success: true, note: record };
  };

  const deleteCalendarNote: IUPODContextValue['deleteCalendarNote'] = async (noteId) => {
    const existing = calendarNotes.find((n) => n.id === noteId);
    if (!existing) return { success: false, error: 'Calendar note not found.' };
    if (!canManageCalendarNote(existing)) {
      return { success: false, error: 'You do not have permission to delete this calendar note.' };
    }
    const nextNotes = calendarNotes.filter((n) => n.id !== noteId);
    const { error } = await persistCalendarNotesState(nextNotes);
    if (error) return { success: false, error };
    return { success: true };
  };

  const toggleCalendarNoteAttendance: IUPODContextValue['toggleCalendarNoteAttendance'] = async (
    noteId,
    attending
  ) => {
    if (!currentUser) {
      return { success: false, error: 'Sign in required to confirm attendance.' };
    }
    const target = calendarNotes.find((n) => n.id === noteId);
    if (!target) return { success: false, error: 'Calendar event not found.' };
    if (!isCalendarEventScheduleKind(target.kind)) {
      return { success: false, error: 'Attendance RSVP is not applicable to no-work advisories.' };
    }

    const activeMuni =
      activeMunicipalityId !== 'all'
        ? municipalities.find((m) => m.id === activeMunicipalityId)
        : visibleMunicipalities.length === 1
        ? visibleMunicipalities[0]
        : undefined;
    const attendeeMuniName = activeMuni?.name;
    const attendeeDistrict =
      activeMuni?.district ||
      (supervisedDistricts.length === 1 ? supervisedDistricts[0] : undefined);

    const nowIso = new Date().toISOString();
    const prevNotes = calendarNotes;
    const optimisticNotes = calendarNotes.map((n) => {
      if (n.id !== noteId) return n;
      const filtered = (n.attendees || []).filter((a) => a.userId !== currentUser.id);
      const nextAttendees = attending
        ? [
            ...filtered,
            {
              userId: currentUser.id,
              userName: currentUser.name,
              role: currentUser.role,
              municipalityName: attendeeMuniName,
              district: attendeeDistrict,
              respondedAt: nowIso,
            },
          ]
        : filtered;
      return {
        ...n,
        attendees: nextAttendees.length > 0 ? nextAttendees : undefined,
      };
    });

    setCalendarNotes(optimisticNotes);
    const res = await toggleCalendarNoteAttendanceRemote({
      noteId,
      attending,
      attendee: {
        userId: currentUser.id,
        userName: currentUser.name,
        role: currentUser.role,
        municipalityName: attendeeMuniName,
        district: attendeeDistrict,
      },
    });
    if (res.error) {
      setCalendarNotes(prevNotes);
      return { success: false, error: res.error };
    }
    return { success: true };
  };

  const exposedCalendarNotes = useMemo(() => {
    return filterCalendarNotesForUser(
      calendarNotes,
      currentUser,
      municipalities,
      supervisedDistricts,
      directlyAssignedMuniIdSet
    ).sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [
    calendarNotes,
    currentUser,
    municipalities,
    supervisedDistricts,
    directlyAssignedMuniIdSet,
  ]);

  const updateEncoderStatus = async (userId: string, status: 'Active' | 'Suspended') => {
    const target = users.find((u) => u.id === userId);
    if (!target || target.role === 'super_admin') return;
    const targetMuniIds = getUserAssignedMunicipalityIds(target);
    const encoderManagingOwnAssistant =
      isMunicipalEncoder &&
      currentUser &&
      target.role === 'municipal_assistant' &&
      targetMuniIds.some((mId) => {
        const muni = municipalities.find((m) => m.id === mId);
        return muni
          ? userCoversMunicipality(currentUser, muni)
          : userDirectlyAssignedToMunicipality(currentUser, mId);
      });

    if (!isSuperAdmin && !encoderManagingOwnAssistant) return;

    const updated = { ...target, status };
    const { error } = await upsertUserRemote(updated);
    if (!error) {
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
    }
  };

  const resetEncoderPassword = async (userId: string, newPassword: string) => {
    const target = users.find((u) => u.id === userId);
    if (!target) return { success: false, error: 'User not found.' };

    const targetMuniIds = getUserAssignedMunicipalityIds(target);
    const encoderUpdatingOwnAssistant =
      isMunicipalEncoder &&
      currentUser &&
      target.role === 'municipal_assistant' &&
      targetMuniIds.some((mId) => {
        const muni = municipalities.find((m) => m.id === mId);
        return muni
          ? userCoversMunicipality(currentUser, muni)
          : userDirectlyAssignedToMunicipality(currentUser, mId);
      });

    if (!isSuperAdmin && !encoderUpdatingOwnAssistant) {
      return {
        success: false,
        error: 'Only the Super Admin or your Municipal Encoder can edit this password.',
      };
    }

    if (newPassword.trim().length < 6) return { success: false, error: 'Minimum 6 characters.' };

    if (
      await hasPasswordCollisionInScope({
        role: target.role,
        scopes: parseStaffScopes(target.municipalityId),
        password: newPassword,
        excludeUserId: target.id,
      })
    ) {
      return {
        success: false,
        error:
          'This password matches another staff account in the same municipality/district. Use a distinct password variation.',
      };
    }

    const passwordHash = await hashPassword(newPassword);
    const updated = { ...target, passwordHash };
    const { error } = await upsertUserRemote(updated);
    if (error) return { success: false, error };
    setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
    if (target.role !== 'super_admin') {
      await persistStaffPasswordInVault(userId, newPassword, {
        targetUser: updated,
        reseedEncoderSubVault: updated.role === 'municipal_encoder',
      });
    }
    return { success: true };
  };

  const removeEncoderAccount = async (userId: string) => {
    if (!isSuperAdmin) return;
    const target = users.find((u) => u.id === userId);
    if (!target || target.role === 'super_admin') return;
    const { error } = await deleteUserRemote(userId);
    if (!error) {
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      await removeStaffPasswordFromVault(userId);
    }
  };

  const saveFormTemplate = async (form: FormTemplate) => {
    if (!isSuperAdmin) {
      return { success: false, error: 'Only the Super Admin can modify questionnaire forms.' };
    }
    const finalForm: FormTemplate = {
      ...form,
      updatedAt: new Date().toISOString(),
    };
    const { error } = await upsertFormTemplateRemote(finalForm);
    if (error) return { success: false, error };
    setForms((prev) => {
      const exists = prev.some((f) => f.id === finalForm.id);
      return exists
        ? prev.map((f) => (f.id === finalForm.id ? finalForm : f))
        : [...prev, finalForm];
    });
    return { success: true };
  };

  const createCoupleCase = async (input: {
    municipalityId: string;
    groomLabel?: string;
    brideLabel?: string;
    groomBirthDate?: string;
    brideBirthDate?: string;
    groomAge?: number;
    brideAge?: number;
    groomNameParts?: Record<string, any>;
    brideNameParts?: Record<string, any>;
    targetWeddingDate?: string;
  }) => {
    if (isViewOnly) return { success: false, error: 'View-only access cannot register new couples.' };
    const muni = municipalities.find((m) => m.id === input.municipalityId);
    const prefix = muni
      ? muni.name.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase()
      : 'ILO';
    const recordSandbox =
      isEffectiveSandboxMode || isMunicipalityInSandbox(input.municipalityId);
    const randSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const regNo = recordSandbox ? `SBX-${prefix}-${randSuffix}` : `UPOD-${prefix}-${randSuffix}`;

    const initialGroomAnswers: Record<string, any> = {};
    if (input.groomBirthDate) initialGroomAnswers.__birthDate = input.groomBirthDate;
    if (input.groomNameParts) initialGroomAnswers.__nameParts = input.groomNameParts;

    const initialBrideAnswers: Record<string, any> = {};
    if (input.brideBirthDate) initialBrideAnswers.__birthDate = input.brideBirthDate;
    if (input.brideNameParts) initialBrideAnswers.__nameParts = input.brideNameParts;

    const now = new Date().toISOString();
    const newCouple: CoupleRecord = {
      id: `cpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      registrationNo: regNo,
      municipalityId: input.municipalityId,
      groomLabel: input.groomLabel?.trim() || 'Groom (Awaiting Phone Input)',
      brideLabel: input.brideLabel?.trim() || 'Bride (Awaiting Phone Input)',
      groomAge: input.groomAge,
      brideAge: input.brideAge,
      targetWeddingDate: input.targetWeddingDate || undefined,
      status: 'Pending Partner Input',
      intake: {
        groomName: input.groomLabel?.trim() || '',
        brideName: input.brideLabel?.trim() || '',
        groomAnswers: initialGroomAnswers,
        brideAnswers: initialBrideAnswers,
        resolutions: {},
      },
      isSandbox: recordSandbox,
      createdAt: now,
      updatedAt: now,
    };

    const { error } = await upsertCoupleRemote(newCouple);
    if (error) return { success: false, error };
    setAllCouples((prev) => [newCouple, ...prev]);
    return { success: true, couple: newCouple };
  };

  const submitPartnerIntake = async (params: {
    coupleId: string;
    party: 'groom' | 'bride';
    partnerName: string;
    partnerAge?: number;
    answers: Record<string, any>;
  }) => {
    const target = allCouples.find((c) => c.id === params.coupleId);
    const formForMuni =
      forms.find((f) => f.municipalityId === target?.municipalityId) ||
      forms.find((f) => f.municipalityId === 'all') ||
      activeForm;

    const res = await submitPartnerAnswersRemote({
      ...params,
      fields: formForMuni.fields,
      evaluateConflicts: (fields, intake) => evaluatePartnerDiscrepancies(fields, intake),
    });

    if (res.error || !res.couple) {
      return { success: false, error: res.error || 'Submission failed.' };
    }

    setAllCouples((prev) => prev.map((c) => (c.id === res.couple!.id ? res.couple! : c)));
    return { success: true, couple: res.couple };
  };

  const resolvePartnerDiscrepancy = async (params: {
    coupleId: string;
    questionId: string;
    resolvedValue: any;
    strategy: PartnerResolution['strategy'];
    note?: string;
  }) => {
    if (isViewOnly || isMunicipalAssistant) {
      return { success: false, error: 'Only Municipal Encoder or Super Admin can resolve conflicts.' };
    }
    const target = allCouples.find((c) => c.id === params.coupleId);
    if (!target) return { success: false, error: 'Couple record not found.' };

    const formForMuni =
      forms.find((f) => f.municipalityId === target.municipalityId) ||
      forms.find((f) => f.municipalityId === 'all') ||
      activeForm;

    const now = new Date().toISOString();
    const resolution: PartnerResolution = {
      questionId: params.questionId,
      groomValue: target.intake.groomAnswers[params.questionId],
      brideValue: target.intake.brideAnswers[params.questionId],
      resolvedValue: params.resolvedValue,
      strategy: params.strategy,
      resolvedBy: currentUser?.name || 'Municipal Staff',
      resolvedAt: now,
      note: params.note?.trim(),
    };

    const nextIntake = {
      ...target.intake,
      groomAnswers: {
        ...target.intake.groomAnswers,
        [params.questionId]: params.resolvedValue,
      },
      brideAnswers: {
        ...target.intake.brideAnswers,
        [params.questionId]: params.resolvedValue,
      },
      resolutions: {
        ...target.intake.resolutions,
        [params.questionId]: resolution,
      },
    };

    const { unresolvedCount } = evaluatePartnerDiscrepancies(formForMuni.fields, nextIntake);
    const bothSubmitted = Boolean(nextIntake.groomSubmittedAt && nextIntake.brideSubmittedAt);

    let nextStatus = target.status;
    if (
      nextStatus === 'Conflict Detected' ||
      nextStatus === 'Pending Partner Input' ||
      nextStatus === 'Verified & Ready'
    ) {
      nextStatus =
        unresolvedCount > 0
          ? 'Conflict Detected'
          : bothSubmitted
          ? 'Verified & Ready'
          : 'Pending Partner Input';
    }

    const updatedCouple: CoupleRecord = {
      ...target,
      status: nextStatus,
      intake: nextIntake,
      updatedAt: now,
    };

    const { error } = await upsertCoupleRemote(updatedCouple);
    if (error) return { success: false, error };

    setAllCouples((prev) => prev.map((c) => (c.id === updatedCouple.id ? updatedCouple : c)));
    return { success: true };
  };

  const unlockPart2ForCouple = async (coupleId: string) => {
    if (isViewOnly) return { success: false, error: 'View-only access cannot unlock PINs.' };
    const res = await unlockPart2CoupleRemote(coupleId, currentUser?.name || 'Municipal Staff');
    if (res.error || !res.couple) {
      return { success: false, error: res.error || 'Could not unlock Part 2 PINs.' };
    }
    const mergedCouple = res.couple;
    setAllCouples((prev) => prev.map((c) => (c.id === mergedCouple.id ? mergedCouple : c)));
    return { success: true };
  };

  const regeneratePartnerPin = async (coupleId: string, party: 'groom' | 'bride') => {
    if (isViewOnly) return { success: false, error: 'View-only access cannot regenerate PINs.' };
    const res = await regeneratePartnerPinRemote(
      coupleId,
      party,
      currentUser?.name || 'Municipal Staff'
    );
    if (res.error || !res.couple) {
      return { success: false, error: res.error || 'Could not regenerate office PIN.' };
    }
    const mergedCouple = res.couple;
    setAllCouples((prev) => prev.map((c) => (c.id === mergedCouple.id ? mergedCouple : c)));
    return { success: true };
  };

  const submitStaffPaperPart2 = async (params: {
    coupleId: string;
    party: 'groom' | 'bride';
    answers: Record<string, any>;
    counselorNotes?: string;
  }) => {
    if (isViewOnly || isMunicipalAssistant) {
      return { success: false, error: 'Restricted to Municipal Encoder or Counselor.' };
    }
    const res = await submitPart2AnswersRemote({
      coupleId: params.coupleId,
      party: params.party,
      answers: params.answers,
      via: 'paper_staff',
      bypassPinForStaff: true,
    });
    if (res.error || !res.couple) {
      return { success: false, error: res.error || 'Could not save paper entry.' };
    }
    let finalCouple = res.couple;
    if (params.counselorNotes !== undefined) {
      finalCouple = {
        ...finalCouple,
        intake: {
          ...finalCouple.intake,
          counselorNotes: params.counselorNotes,
        },
      };
      await upsertCoupleRemote(finalCouple);
    }
    setAllCouples((prev) => prev.map((c) => (c.id === finalCouple.id ? finalCouple : c)));
    return { success: true };
  };

  const deleteCoupleCase = async (id: string) => {
    if (isViewOnly || isMunicipalAssistant) return;
    const { error } = await deleteCoupleRemote(id);
    if (!error) {
      const remainingCouples = allCouples.filter((c) => c.id !== id);
      const affectedSessions = allSessions.filter((s) => s.enrolledCoupleIds.includes(id));
      const updatedAffectedSessions = affectedSessions.map((s) => {
        const nextEnrolled = s.enrolledCoupleIds.filter((cid) => cid !== id);
        return {
          ...s,
          enrolledCoupleIds: nextEnrolled,
          track: resolveAutoSessionTrack(s.date, nextEnrolled, remainingCouples),
        };
      });
      if (updatedAffectedSessions.length > 0) {
        await Promise.all(updatedAffectedSessions.map((s) => upsertSessionRemote(s)));
        const affectedMap = new Map(updatedAffectedSessions.map((s) => [s.id, s]));
        setAllSessions((prev) => prev.map((s) => affectedMap.get(s.id) || s));
      }
      setAllCouples(remainingCouples);
    }
  };

  const saveCounselor = async (
    input: Omit<Counselor, 'id' | 'createdAt'> & { id?: string }
  ) => {
    if (isViewOnly || isMunicipalAssistant) {
      return { success: false, error: 'Only Municipal Encoder or Super Admin can manage counselors.' };
    }
    const isEdit = Boolean(input.id);
    const existing = counselors.find((c) => c.id === input.id);
    const record: Counselor = {
      id: input.id || `coun_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      municipalityId: input.municipalityId,
      name: input.name.trim(),
      title: input.title.trim() || 'PMOC Counselor',
      department: input.department,
      accreditationNumber: input.accreditationNumber.trim(),
      accreditationLevel: input.accreditationLevel,
      accreditationDateGranted: (input.accreditationDateGranted || '').trim(),
      accreditationValidUntil: (input.accreditationValidUntil || '').trim(),
      contact: input.contact.trim(),
      email: (input.email || existing?.email || '').trim(),
      birthday: (input.birthday || '').trim() || undefined,
      status: input.status,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    const { error } = await upsertCounselorRemote(record);
    if (error) return { success: false, error };

    setCounselors((prev) =>
      isEdit ? prev.map((c) => (c.id === record.id ? record : c)) : [record, ...prev]
    );
    return { success: true };
  };

  const removeCounselor = async (id: string) => {
    if (isViewOnly || isMunicipalAssistant) return;
    const { error } = await deleteCounselorRemote(id);
    if (!error) {
      setCounselors((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const saveSession = async (
    input: Omit<PMOCSession, 'id' | 'sessionCode' | 'enrolledCoupleIds'> & {
      id?: string;
      sessionCode?: string;
      enrolledCoupleIds?: string[];
    }
  ): Promise<{ success: boolean; mode?: 'published' | 'pending_approval'; error?: string }> => {
    if (!currentUser || isViewOnly) {
      return { success: false, error: 'You do not have permission to create or edit schedules.' };
    }
    const allowedForMuni =
      isSuperAdmin || userDirectlyAssignedToMunicipality(currentUser, input.municipalityId);
    if (!allowedForMuni) {
      return {
        success: false,
        error: 'You can only create or edit schedules for your assigned municipality.',
      };
    }

    const muni = municipalities.find((m) => m.id === input.municipalityId);
    const prefix = muni
      ? muni.name.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase()
      : 'ILO';
    const isEdit = Boolean(input.id);
    const existingSession = input.id ? allSessions.find((s) => s.id === input.id) : undefined;

    if (isMunicipalAssistant && isEdit) {
      if (!existingSession) {
        return { success: false, error: 'Schedule proposal not found.' };
      }
      if (!existingSession.pendingApproval) {
        return {
          success: false,
          error: 'Published schedules can only be edited by the Municipal Encoder.',
        };
      }
      if (!userDirectlyAssignedToMunicipality(currentUser, existingSession.municipalityId)) {
        return {
          success: false,
          error: 'You can only edit pending schedule proposals for your assigned municipality.',
        };
      }
    }

    const cleanDate = (input.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      return { success: false, error: 'Please select a valid session date.' };
    }
    const todayIso = getLocalTodayIso();
    const isChangingDate = !isEdit || existingSession?.date !== cleanDate;
    if (isChangingDate && isPastDateIso(cleanDate, todayIso)) {
      return {
        success: false,
        error: 'PMOC schedules can only be set for today or a future date (past dates are blocked).',
      };
    }

    const recordSandbox = isEdit
      ? Boolean(existingSession?.isSandbox)
      : isEffectiveSandboxMode || isMunicipalityInSandbox(input.municipalityId);

    const rawBaseCode =
      input.sessionCode ||
      `SCH-${prefix}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const finalSessionCode =
      recordSandbox && !rawBaseCode.trim().toUpperCase().startsWith('SBX-')
        ? `SBX-${rawBaseCode.trim()}`
        : rawBaseCode.trim();

    const orientIds = Array.from(
      new Set((input.orientationCounselorIds || []).map((id) => id.trim()).filter(Boolean))
    );
    const counselIds = Array.from(
      new Set((input.counselingCounselorIds || []).map((id) => id.trim()).filter(Boolean))
    );
    const primaryLead =
      input.leadCounselorId?.trim() || orientIds[0] || counselIds[0] || '';
    const mergedCo = Array.from(
      new Set(
        [...(input.coCounselorIds || []), ...orientIds, ...counselIds].filter(
          (id) => id && id !== primaryLead
        )
      )
    );

    const nextPendingApproval = isMunicipalAssistant
      ? {
          requestedBy: existingSession?.pendingApproval?.requestedBy || currentUser.name,
          requestedById: existingSession?.pendingApproval?.requestedById || currentUser.id,
          requestedAt:
            existingSession?.pendingApproval?.requestedAt || new Date().toISOString(),
        }
      : isEdit && existingSession?.pendingApproval
      ? existingSession.pendingApproval
      : undefined;

    const nextEnrolledIds =
      input.enrolledCoupleIds ?? existingSession?.enrolledCoupleIds ?? [];
    const autoTrack = resolveAutoSessionTrack(cleanDate, nextEnrolledIds, allCouples);

    const record: PMOCSession = {
      id: input.id || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sessionCode: finalSessionCode,
      municipalityId: input.municipalityId,
      date: cleanDate,
      startTime: input.startTime,
      endTime: input.endTime,
      counselingStartTime: input.counselingStartTime?.trim() || existingSession?.counselingStartTime || '13:00',
      venue: input.venue.trim(),
      track: autoTrack,
      leadCounselorId: primaryLead,
      coCounselorIds: mergedCo,
      orientationCounselorIds: orientIds,
      counselingCounselorIds: counselIds,
      maxCapacity: input.maxCapacity,
      enrolledCoupleIds: nextEnrolledIds,
      status: input.status,
      notes: input.notes?.trim(),
      pendingTransfer:
        isEdit && existingSession && existingSession.date === cleanDate
          ? existingSession.pendingTransfer
          : undefined,
      pendingApproval: nextPendingApproval,
      isSandbox: recordSandbox,
    };

    const { error } = await upsertSessionRemote(record);
    if (error) return { success: false, error };

    setAllSessions((prev) =>
      isEdit ? prev.map((s) => (s.id === record.id ? record : s)) : [record, ...prev]
    );
    return {
      success: true,
      mode: nextPendingApproval ? 'pending_approval' : 'published',
    };
  };

  const removeSession = async (id: string) => {
    if (isViewOnly || isMunicipalAssistant) return;
    const { error } = await deleteSessionRemote(id);
    if (!error) {
      setAllSessions((prev) => prev.filter((s) => s.id !== id));
    }
  };

  const approvePendingSession = async (
    sessionId: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || isViewOnly || isMunicipalAssistant) {
      return {
        success: false,
        error: 'Only the Municipal Encoder or Super Admin can approve proposed schedules.',
      };
    }
    const session = allSessions.find((s) => s.id === sessionId);
    if (!session || !session.pendingApproval) {
      return { success: false, error: 'No pending schedule approval found.' };
    }
    const allowedForMuni =
      isSuperAdmin || userDirectlyAssignedToMunicipality(currentUser, session.municipalityId);
    if (!allowedForMuni) {
      return {
        success: false,
        error: 'You can only approve schedules belonging to your own municipality.',
      };
    }

    const updated: PMOCSession = {
      ...session,
      pendingApproval: undefined,
    };
    const { error } = await upsertSessionRemote(updated);
    if (error) return { success: false, error };
    setAllSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    return { success: true };
  };

  const declinePendingSession = async (
    sessionId: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || isViewOnly) {
      return { success: false, error: 'You do not have permission to decline this proposal.' };
    }
    const session = allSessions.find((s) => s.id === sessionId);
    if (!session || !session.pendingApproval) {
      return { success: false, error: 'No pending schedule proposal found.' };
    }
    const allowedForMuni =
      isSuperAdmin || userDirectlyAssignedToMunicipality(currentUser, session.municipalityId);
    if (!allowedForMuni) {
      return {
        success: false,
        error: 'You can only decline schedule proposals for your own municipality.',
      };
    }

    const { error } = await deleteSessionRemote(session.id);
    if (error) return { success: false, error };
    setAllSessions((prev) => prev.filter((s) => s.id !== session.id));
    return { success: true };
  };

  const transferSessionDate = async (
    sessionId: string,
    targetDate: string
  ): Promise<{ success: boolean; mode?: 'transferred' | 'pending_confirmation'; error?: string }> => {
    if (!currentUser || isViewOnly) {
      return { success: false, error: 'You do not have permission to transfer schedules.' };
    }
    const cleanDate = targetDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      return { success: false, error: 'Please select a valid target date.' };
    }
    const parsedCheck = new Date(`${cleanDate}T00:00:00`);
    if (Number.isNaN(parsedCheck.getTime())) {
      return { success: false, error: 'Invalid calendar date selected.' };
    }
    if (isPastDateIso(cleanDate)) {
      return {
        success: false,
        error: 'Schedules can only be transferred to today or a future date.',
      };
    }

    const session = allSessions.find((s) => s.id === sessionId);
    if (!session) {
      return { success: false, error: 'Schedule record not found.' };
    }
    if (session.status === 'Cancelled') {
      return { success: false, error: 'Cancelled schedules cannot be transferred.' };
    }
    if (session.pendingApproval) {
      return {
        success: false,
        error: 'This schedule must be approved by the Municipal Encoder before it can be transferred.',
      };
    }

    const allowedForMuni =
      isSuperAdmin || userDirectlyAssignedToMunicipality(currentUser, session.municipalityId);
    if (!allowedForMuni) {
      return {
        success: false,
        error: 'You can only transfer schedules belonging to your own municipality.',
      };
    }

    if (session.date === cleanDate) {
      if (session.pendingTransfer) {
        const cleared: PMOCSession = { ...session, pendingTransfer: undefined };
        const { error } = await upsertSessionRemote(cleared);
        if (error) return { success: false, error };
        setAllSessions((prev) => prev.map((s) => (s.id === cleared.id ? cleared : s)));
        return { success: true, mode: 'transferred' };
      }
      return { success: false, error: 'Schedule is already plotted on that date.' };
    }

    // Assistant Encoders can propose a transfer via drag-and-drop, pending Municipal Encoder confirmation
    if (isMunicipalAssistant) {
      const updated: PMOCSession = {
        ...session,
        pendingTransfer: {
          targetDate: cleanDate,
          requestedBy: currentUser.name,
          requestedById: currentUser.id,
          requestedAt: new Date().toISOString(),
        },
      };
      const { error } = await upsertSessionRemote(updated);
      if (error) return { success: false, error };
      setAllSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      return { success: true, mode: 'pending_confirmation' };
    }

    // Municipal Encoder & Super Admin transfer directly (and keep auto-track synced)
    const updated: PMOCSession = {
      ...session,
      date: cleanDate,
      track: resolveAutoSessionTrack(cleanDate, session.enrolledCoupleIds, allCouples),
      pendingTransfer: undefined,
    };
    const { error } = await upsertSessionRemote(updated);
    if (error) return { success: false, error };
    setAllSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    return { success: true, mode: 'transferred' };
  };

  const confirmSessionTransfer = async (
    sessionId: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || isViewOnly || isMunicipalAssistant) {
      return {
        success: false,
        error: 'Only the Municipal Encoder or Super Admin can confirm schedule transfers.',
      };
    }
    const session = allSessions.find((s) => s.id === sessionId);
    if (!session || !session.pendingTransfer) {
      return { success: false, error: 'No pending transfer found for this schedule.' };
    }
    if (isPastDateIso(session.pendingTransfer.targetDate)) {
      return {
        success: false,
        error: 'The requested target date is now in the past. Please decline and transfer to a future date.',
      };
    }
    const allowedForMuni =
      isSuperAdmin || userDirectlyAssignedToMunicipality(currentUser, session.municipalityId);
    if (!allowedForMuni) {
      return {
        success: false,
        error: 'You can only confirm schedule transfers for your own municipality.',
      };
    }

    const updated: PMOCSession = {
      ...session,
      date: session.pendingTransfer.targetDate,
      track: resolveAutoSessionTrack(
        session.pendingTransfer.targetDate,
        session.enrolledCoupleIds,
        allCouples
      ),
      pendingTransfer: undefined,
    };
    const { error } = await upsertSessionRemote(updated);
    if (error) return { success: false, error };
    setAllSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    return { success: true };
  };

  const declineSessionTransfer = async (
    sessionId: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || isViewOnly) {
      return { success: false, error: 'You do not have permission to cancel this transfer.' };
    }
    const session = allSessions.find((s) => s.id === sessionId);
    if (!session || !session.pendingTransfer) {
      return { success: false, error: 'No pending transfer found for this schedule.' };
    }
    const allowedForMuni =
      isSuperAdmin || userDirectlyAssignedToMunicipality(currentUser, session.municipalityId);
    if (!allowedForMuni) {
      return {
        success: false,
        error: 'You can only update pending transfers for your own municipality.',
      };
    }

    const updated: PMOCSession = {
      ...session,
      pendingTransfer: undefined,
    };
    const { error } = await upsertSessionRemote(updated);
    if (error) return { success: false, error };
    setAllSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    return { success: true };
  };

  const assignCounselorToSession = async (
    sessionId: string,
    counselorId: string,
    lane: 'orientation' | 'counseling'
  ): Promise<{ success: boolean; alreadyAssigned?: boolean; error?: string }> => {
    if (!currentUser || isMunicipalAssistant) {
      return {
        success: false,
        error:
          'Only Municipal Encoder, District Supervisor, or Super Admin can assign counselors to schedules.',
      };
    }
    const session = allSessions.find((s) => s.id === sessionId);
    if (!session) return { success: false, error: 'Schedule record not found.' };
    if (session.status === 'Cancelled') {
      return { success: false, error: 'Cannot assign counselors to a cancelled schedule.' };
    }
    if (session.pendingApproval) {
      return {
        success: false,
        error: 'Approve this schedule first before assigning counselors.',
      };
    }
    if (!canAssignCounselorsInMunicipality(session.municipalityId)) {
      return {
        success: false,
        error:
          'You can only assign counselors to schedules within your assigned municipality or supervised district.',
      };
    }
    const counselor = counselors.find((c) => c.id === counselorId);
    if (!counselor) return { success: false, error: 'Counselor record not found.' };

    // Supervisors assigning counselors must source counselors within their supervised district (or lent to that municipality)
    if (
      !isSuperAdmin &&
      !canOperateAsEncoderInMunicipality(session.municipalityId) &&
      isEffectiveDistrictSupervisor
    ) {
      const counselorAllowedInDistrict =
        supervisedMunicipalityIdSet.has(counselor.municipalityId) ||
        counselorLendings.some(
          (l) => l.counselorId === counselor.id && l.toMunicipalityId === session.municipalityId
        );
      if (!counselorAllowedInDistrict) {
        return {
          success: false,
          error: 'District Supervisors can only assign counselors from municipalities inside their supervised district.',
        };
      }
    }

    const prevOrient = Array.from(
      new Set(
        (
          session.orientationCounselorIds && session.orientationCounselorIds.length > 0
            ? session.orientationCounselorIds
            : [session.leadCounselorId, ...(session.coCounselorIds || [])]
        ).filter(Boolean)
      )
    );
    const prevCounsel = Array.from(
      new Set((session.counselingCounselorIds || []).filter(Boolean))
    );

    if (lane === 'orientation' && prevOrient.includes(counselorId)) {
      return { success: true, alreadyAssigned: true };
    }
    if (lane === 'counseling' && prevCounsel.includes(counselorId)) {
      return { success: true, alreadyAssigned: true };
    }

    const nextOrient =
      lane === 'orientation' ? [...prevOrient, counselorId] : prevOrient;
    const nextCounsel =
      lane === 'counseling' ? [...prevCounsel, counselorId] : prevCounsel;
    const primaryLead =
      session.leadCounselorId &&
      (nextOrient.includes(session.leadCounselorId) || nextCounsel.includes(session.leadCounselorId))
        ? session.leadCounselorId
        : nextOrient[0] || nextCounsel[0] || '';
    const mergedCo = Array.from(
      new Set([...nextOrient, ...nextCounsel].filter((id) => id && id !== primaryLead))
    );

    const updated: PMOCSession = {
      ...session,
      leadCounselorId: primaryLead,
      coCounselorIds: mergedCo,
      orientationCounselorIds: nextOrient,
      counselingCounselorIds: nextCounsel,
    };

    const { error } = await upsertSessionRemote(updated);
    if (error) return { success: false, error };
    setAllSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    return { success: true };
  };

  const removeCounselorFromSession = async (
    sessionId: string,
    counselorId: string,
    lane: 'orientation' | 'counseling'
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || isMunicipalAssistant) {
      return {
        success: false,
        error:
          'Only Municipal Encoder, District Supervisor, or Super Admin can remove counselors from schedules.',
      };
    }
    const session = allSessions.find((s) => s.id === sessionId);
    if (!session) return { success: false, error: 'Schedule record not found.' };
    if (!canAssignCounselorsInMunicipality(session.municipalityId)) {
      return {
        success: false,
        error:
          'You can only update counselors on schedules within your assigned municipality or supervised district.',
      };
    }

    const prevOrient = Array.from(
      new Set(
        (
          session.orientationCounselorIds && session.orientationCounselorIds.length > 0
            ? session.orientationCounselorIds
            : [session.leadCounselorId, ...(session.coCounselorIds || [])]
        ).filter(Boolean)
      )
    );
    const prevCounsel = Array.from(
      new Set((session.counselingCounselorIds || []).filter(Boolean))
    );

    const nextOrient =
      lane === 'orientation' ? prevOrient.filter((id) => id !== counselorId) : prevOrient;
    const nextCounsel =
      lane === 'counseling' ? prevCounsel.filter((id) => id !== counselorId) : prevCounsel;
    const primaryLead =
      session.leadCounselorId &&
      (nextOrient.includes(session.leadCounselorId) || nextCounsel.includes(session.leadCounselorId))
        ? session.leadCounselorId
        : nextOrient[0] || nextCounsel[0] || '';
    const mergedCo = Array.from(
      new Set([...nextOrient, ...nextCounsel].filter((id) => id && id !== primaryLead))
    );

    const updated: PMOCSession = {
      ...session,
      leadCounselorId: primaryLead,
      coCounselorIds: mergedCo,
      orientationCounselorIds: nextOrient,
      counselingCounselorIds: nextCounsel,
    };

    const { error } = await upsertSessionRemote(updated);
    if (error) return { success: false, error };
    setAllSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    return { success: true };
  };

  const enrollCoupleInSession = async (sessionId: string, coupleId: string) => {
    if (isViewOnly || !currentUser) return;
    const session = allSessions.find((s) => s.id === sessionId);
    const couple = allCouples.find((c) => c.id === coupleId);
    if (!session || !couple) return;
    if (!isSuperAdmin && !userDirectlyAssignedToMunicipality(currentUser, session.municipalityId)) {
      return;
    }
    if (session.pendingApproval) return;
    if (Boolean(session.isSandbox) !== Boolean(couple.isSandbox)) return;
    if (session.enrolledCoupleIds.includes(coupleId)) return;
    if (session.enrolledCoupleIds.length >= session.maxCapacity) return;
    if (couple.municipalityId !== session.municipalityId) return;
    if (couple.status === 'Conflict Detected') return;

    const previousSessions = allSessions.filter(
      (s) => s.id !== sessionId && s.enrolledCoupleIds.includes(coupleId)
    );
    const cleanedPreviousSessions = previousSessions.map((s) => {
      const nextPrevIds = s.enrolledCoupleIds.filter((id) => id !== coupleId);
      return {
        ...s,
        enrolledCoupleIds: nextPrevIds,
        track: resolveAutoSessionTrack(s.date, nextPrevIds, allCouples),
      };
    });

    const nextEnrolledIds = [...session.enrolledCoupleIds, coupleId];
    const updatedSession: PMOCSession = {
      ...session,
      enrolledCoupleIds: nextEnrolledIds,
      track: resolveAutoSessionTrack(session.date, nextEnrolledIds, allCouples),
    };
    const updatedCouple: CoupleRecord = {
      ...couple,
      scheduledSessionId: sessionId,
      status: couple.status === 'Certificate Issued' ? 'Certificate Issued' : 'Scheduled',
      updatedAt: new Date().toISOString(),
    };

    await Promise.all([
      upsertSessionRemote(updatedSession),
      ...cleanedPreviousSessions.map((s) => upsertSessionRemote(s)),
      upsertCoupleRemote(updatedCouple),
    ]);

    const cleanedMap = new Map(cleanedPreviousSessions.map((s) => [s.id, s]));
    setAllSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId ? updatedSession : cleanedMap.get(s.id) || s
      )
    );
    setAllCouples((prev) => prev.map((c) => (c.id === coupleId ? updatedCouple : c)));
  };

  const unenrollCoupleFromSession = async (sessionId: string, coupleId: string) => {
    if (isViewOnly || !currentUser) return;
    const session = allSessions.find((s) => s.id === sessionId);
    const couple = allCouples.find((c) => c.id === coupleId);
    if (!session || !couple) return;
    if (!isSuperAdmin && !userDirectlyAssignedToMunicipality(currentUser, session.municipalityId)) {
      return;
    }

    const nextEnrolledIds = session.enrolledCoupleIds.filter((id) => id !== coupleId);
    const updatedSession: PMOCSession = {
      ...session,
      enrolledCoupleIds: nextEnrolledIds,
      track: resolveAutoSessionTrack(session.date, nextEnrolledIds, allCouples),
    };
    const updatedCouple: CoupleRecord = {
      ...couple,
      scheduledSessionId: undefined,
      status: 'Verified & Ready',
      updatedAt: new Date().toISOString(),
    };

    await Promise.all([
      upsertSessionRemote(updatedSession),
      upsertCoupleRemote(updatedCouple),
    ]);

    setAllSessions((prev) => prev.map((s) => (s.id === sessionId ? updatedSession : s)));
    setAllCouples((prev) => prev.map((c) => (c.id === coupleId ? updatedCouple : c)));
  };

  const rescheduleCoupleSession = async (params: {
    fromSessionId: string;
    coupleId: string;
    targetSessionId?: string | null;
    reason: string;
  }): Promise<{ success: boolean; mode?: 'moved' | 'returned_to_queue'; error?: string }> => {
    if (isViewOnly || !currentUser) {
      return {
        success: false,
        error: 'Only Municipal Encoder, Municipal Assistant, or Super Admin can reschedule couples.',
      };
    }
    const fromSession = allSessions.find((s) => s.id === params.fromSessionId);
    const couple = allCouples.find((c) => c.id === params.coupleId);
    if (!fromSession || !couple) {
      return { success: false, error: 'Session or couple record not found.' };
    }
    const muni = municipalities.find((m) => m.id === fromSession.municipalityId) || null;
    if (!isSuperAdmin && !userCoversMunicipality(currentUser, muni)) {
      return { success: false, error: 'You are not assigned to this municipality.' };
    }

    const pmoPrinted = Boolean(
      couple.orientationCertificate &&
        !couple.orientationCertificate.revokedAt &&
        couple.orientationCertificate.printedAt
    );
    const pmcPrinted = Boolean(
      couple.counselingCertificate &&
        !couple.counselingCertificate.revokedAt &&
        couple.counselingCertificate.printedAt
    );
    if (pmoPrinted || pmcPrinted) {
      return {
        success: false,
        error: 'Cannot reschedule a couple whose PMOC certificate has already been printed and released.',
      };
    }

    const cleanReason = params.reason.trim() || 'Unable to attend scheduled PMOC session';
    const nowIso = new Date().toISOString();
    const targetSession = params.targetSessionId
      ? allSessions.find((s) => s.id === params.targetSessionId) || null
      : null;

    if (params.targetSessionId) {
      if (!targetSession) {
        return { success: false, error: 'Selected new PMOC schedule was not found.' };
      }
      if (targetSession.id === fromSession.id) {
        return { success: false, error: 'Couple is already enrolled in that PMOC schedule.' };
      }
      if (targetSession.municipalityId !== fromSession.municipalityId) {
        return { success: false, error: 'Target schedule must belong to the same municipality.' };
      }
      if (Boolean(targetSession.isSandbox) !== Boolean(fromSession.isSandbox)) {
        return { success: false, error: 'Cannot move between Live and Sandbox schedules.' };
      }
      if (targetSession.status === 'Cancelled') {
        return { success: false, error: 'Cannot reschedule into a cancelled session.' };
      }
      if (
        !targetSession.enrolledCoupleIds.includes(couple.id) &&
        targetSession.enrolledCoupleIds.length >= targetSession.maxCapacity
      ) {
        return {
          success: false,
          error: `${targetSession.sessionCode} is already at full capacity (${targetSession.maxCapacity} couples).`,
        };
      }
    }

    const nextFromIds = fromSession.enrolledCoupleIds.filter((id) => id !== couple.id);
    const updatedFromSession: PMOCSession = {
      ...fromSession,
      enrolledCoupleIds: nextFromIds,
      track: resolveAutoSessionTrack(fromSession.date, nextFromIds, allCouples),
    };

    const updatedTargetSession: PMOCSession | null = targetSession
      ? (() => {
          const nextToIds = targetSession.enrolledCoupleIds.includes(couple.id)
            ? targetSession.enrolledCoupleIds
            : [...targetSession.enrolledCoupleIds, couple.id];
          return {
            ...targetSession,
            enrolledCoupleIds: nextToIds,
            track: resolveAutoSessionTrack(targetSession.date, nextToIds, allCouples),
          };
        })()
      : null;

    const historyEntry: CoupleRescheduleEntry = {
      fromSessionId: fromSession.id,
      fromSessionCode: fromSession.sessionCode,
      fromDate: fromSession.date,
      toSessionId: updatedTargetSession?.id,
      toSessionCode: updatedTargetSession?.sessionCode,
      toDate: updatedTargetSession?.date,
      reason: cleanReason,
      rescheduledBy: currentUser.name || 'Municipal Staff',
      rescheduledAt: nowIso,
    };

    const prevAtt = couple.intake.sessionAttendance;
    const resetAttendance: CoupleSessionAttendance = {
      orientationAttended: false,
      orientationAttendedAt: undefined,
      orientationVerifiedBy: undefined,
      counselingAssigned: prevAtt?.counselingAssigned,
      counselingAttended: false,
      counselingAttendedAt: undefined,
      counselingVerifiedBy: undefined,
      attendanceNotes: prevAtt?.attendanceNotes,
    };

    const updatedCouple: CoupleRecord = {
      ...couple,
      scheduledSessionId: updatedTargetSession?.id,
      status: updatedTargetSession ? 'Scheduled' : 'Verified & Ready',
      intake: {
        ...couple.intake,
        sessionAttendance: resetAttendance,
        rescheduleHistory: [...(couple.intake.rescheduleHistory || []), historyEntry],
      },
      updatedAt: nowIso,
    };

    const saves: Array<Promise<{ error?: string }>> = [
      upsertSessionRemote(updatedFromSession),
      upsertCoupleRemote(updatedCouple),
    ];
    if (updatedTargetSession) {
      saves.push(upsertSessionRemote(updatedTargetSession));
    }
    const results = await Promise.all(saves);
    const firstErr = results.find((r) => r.error)?.error;
    if (firstErr) {
      return { success: false, error: firstErr };
    }

    setAllSessions((prev) =>
      prev.map((s) => {
        if (s.id === updatedFromSession.id) return updatedFromSession;
        if (updatedTargetSession && s.id === updatedTargetSession.id) return updatedTargetSession;
        return s;
      })
    );
    setAllCouples((prev) => prev.map((c) => (c.id === couple.id ? updatedCouple : c)));
    return {
      success: true,
      mode: updatedTargetSession ? 'moved' : 'returned_to_queue',
    };
  };

  const updateMunicipalityLogo = async (municipalityId: string, logoUrl: string | undefined) => {
    return updateMunicipality(municipalityId, { logoUrl });
  };

  const updateCertificateDesign = async (municipalityId: string, design: CertificateDesign) => {
    return updateMunicipality(municipalityId, { certificateDesign: design });
  };

  const updateMunicipalityApplicantGuide = async (
    municipalityId: string,
    guide: MunicipalityApplicantGuide
  ) => {
    const existingMuni = municipalities.find((m) => m.id === municipalityId);
    const existingResidencyRule =
      existingMuni?.applicantGuide?.requireAtLeastOneResident !== false;
    const nextUrbanRuralOverrides =
      guide.urbanRuralOverrides !== undefined
        ? guide.urbanRuralOverrides
        : existingMuni?.applicantGuide?.urbanRuralOverrides;
    return updateMunicipality(municipalityId, {
      applicantGuide: {
        officeAddress: guide.officeAddress.trim(),
        postPart1Instructions: guide.postPart1Instructions.trim(),
        sessionWhatToBring: guide.sessionWhatToBring.trim(),
        requireAtLeastOneResident:
          isSuperAdmin && typeof guide.requireAtLeastOneResident === 'boolean'
            ? guide.requireAtLeastOneResident
            : existingResidencyRule,
        ...(nextUrbanRuralOverrides ? { urbanRuralOverrides: nextUrbanRuralOverrides } : {}),
      },
    });
  };

  const updateCoupleAttendance = async (
    coupleId: string,
    patch: {
      orientationAttended?: boolean;
      counselingAssigned?: boolean;
      counselingAttended?: boolean;
      attendanceNotes?: string;
      sandboxSimulateTime?: boolean;
      superAdminOverride?: boolean;
    }
  ) => {
    if (isViewOnly) {
      return {
        success: false,
        error: 'Only Municipal Encoder, Municipal Assistant, or Super Admin can verify session attendance.',
      };
    }
    const couple = allCouples.find((c) => c.id === coupleId);
    if (!couple) return { success: false, error: 'Couple not found.' };
    const muni = municipalities.find((m) => m.id === couple.municipalityId) || null;
    if (!isSuperAdmin && (!currentUser || !userCoversMunicipality(currentUser, muni))) {
      return { success: false, error: 'You are not assigned to this couple’s municipality.' };
    }

    const prev: CoupleSessionAttendance = couple.intake.sessionAttendance || {
      orientationAttended: false,
      counselingAttended: false,
    };

    const assignedSession =
      allSessions.find((s) => s.id === couple.scheduledSessionId) ||
      allSessions.find((s) => s.enrolledCoupleIds.includes(couple.id)) ||
      null;
    const isSandboxSession = Boolean(
      couple.isSandbox ||
        assignedSession?.isSandbox ||
        isMunicipalityInSandbox(couple.municipalityId)
    );

    if (patch.orientationAttended !== undefined) {
      const pmoWindowEval = evaluateSessionAttendanceWindow(assignedSession, {
        track: 'orientation',
        isSandbox: isSandboxSession,
        sandboxSimulateTime: Boolean(patch.sandboxSimulateTime),
        superAdminOverride: Boolean(isSuperAdmin && patch.superAdminOverride),
      });
      if (!pmoWindowEval.allowed) {
        return { success: false, error: pmoWindowEval.message };
      }
    }

    if (patch.counselingAttended !== undefined) {
      const pmcWindowEval = evaluateSessionAttendanceWindow(assignedSession, {
        track: 'counseling',
        isSandbox: isSandboxSession,
        sandboxSimulateTime: Boolean(patch.sandboxSimulateTime),
        superAdminOverride: Boolean(isSuperAdmin && patch.superAdminOverride),
      });
      if (!pmcWindowEval.allowed) {
        return { success: false, error: pmcWindowEval.message };
      }
    }

    const pmoPrinted = Boolean(
      couple.orientationCertificate &&
        !couple.orientationCertificate.revokedAt &&
        couple.orientationCertificate.printedAt
    );
    const pmcPrinted = Boolean(
      couple.counselingCertificate &&
        !couple.counselingCertificate.revokedAt &&
        couple.counselingCertificate.printedAt
    );

    if (patch.orientationAttended === false && pmoPrinted) {
      return {
        success: false,
        error: 'Cannot uncheck PMO Attended after the PMO certificate has already been printed.',
      };
    }
    if (patch.counselingAttended === false && pmcPrinted) {
      return {
        success: false,
        error: 'Cannot uncheck PMC Attended after the PMC certificate has already been printed.',
      };
    }

    const nowIso = new Date().toISOString();
    const verifier = currentUser?.name || 'Municipal Staff';

    const nextOrientation =
      patch.orientationAttended !== undefined ? patch.orientationAttended : prev.orientationAttended;
    let nextCounseling =
      patch.counselingAttended !== undefined ? patch.counselingAttended : prev.counselingAttended;

    // Enforce PMO Attended before PMC Attended
    if (patch.counselingAttended === true && !nextOrientation) {
      return {
        success: false,
        error: 'Confirm Morning Orientation (PMO) Attended first before checking Afternoon Counseling (PMC) Attended.',
      };
    }
    if (patch.orientationAttended === false && nextCounseling) {
      if (pmcPrinted) {
        return {
          success: false,
          error: 'Cannot uncheck PMO Attended because the Afternoon Counseling (PMC) certificate is already printed.',
        };
      }
      nextCounseling = false;
    }

    const nextCounselingAssigned =
      patch.counselingAssigned !== undefined
        ? patch.counselingAssigned
        : nextCounseling
        ? true
        : prev.counselingAssigned;

    const nextAttendance: CoupleSessionAttendance = {
      ...prev,
      orientationAttended: nextOrientation,
      orientationAttendedAt:
        patch.orientationAttended !== undefined
          ? nextOrientation
            ? nowIso
            : undefined
          : prev.orientationAttendedAt,
      orientationVerifiedBy:
        patch.orientationAttended !== undefined
          ? nextOrientation
            ? verifier
            : undefined
          : prev.orientationVerifiedBy,
      counselingAssigned: nextCounselingAssigned,
      counselingAttended: nextCounseling,
      counselingAttendedAt:
        patch.counselingAttended !== undefined || (patch.orientationAttended === false && !nextCounseling)
          ? nextCounseling
            ? nowIso
            : undefined
          : prev.counselingAttendedAt,
      counselingVerifiedBy:
        patch.counselingAttended !== undefined || (patch.orientationAttended === false && !nextCounseling)
          ? nextCounseling
            ? verifier
            : undefined
          : prev.counselingVerifiedBy,
      attendanceNotes:
        patch.attendanceNotes !== undefined ? patch.attendanceNotes.trim() : prev.attendanceNotes,
    };

    const hasIssuedCert = Boolean(
      couple.orientationCertificate || couple.counselingCertificate || couple.certificate
    );
    let nextStatus = couple.status;
    if (!hasIssuedCert) {
      if (nextOrientation || nextCounseling) {
        nextStatus = 'Completed';
      } else if (couple.status === 'Completed') {
        nextStatus = couple.scheduledSessionId ? 'Scheduled' : 'Verified & Ready';
      }
    }

    const updated: CoupleRecord = {
      ...couple,
      status: nextStatus,
      intake: {
        ...couple.intake,
        sessionAttendance: nextAttendance,
      },
      updatedAt: nowIso,
    };

    const { error } = await upsertCoupleRemote(updated);
    if (error) return { success: false, error };
    setAllCouples((prevList) => prevList.map((c) => (c.id === coupleId ? updated : c)));
    return { success: true, couple: updated };
  };

  const updateCoupleCoreDetails = async (
    coupleId: string,
    payload: {
      groomName: string;
      brideName: string;
      groomBirthDate: string;
      brideBirthDate: string;
      groomAddress: string;
      brideAddress: string;
      scheduleDateIso?: string;
    }
  ): Promise<{ success: boolean; couple?: CoupleRecord; error?: string }> => {
    if (isViewOnly) {
      return {
        success: false,
        error: 'Only Municipal Encoder, Municipal Assistant, or Super Admin can edit applicant details.',
      };
    }
    const couple = allCouples.find((c) => c.id === coupleId);
    if (!couple) return { success: false, error: 'Couple not found.' };
    const muni = municipalities.find((m) => m.id === couple.municipalityId) || null;
    if (!isSuperAdmin && (!currentUser || !userCoversMunicipality(currentUser, muni))) {
      return { success: false, error: 'You are not assigned to this couple’s municipality.' };
    }

    const pmoPrinted = Boolean(
      couple.orientationCertificate &&
        !couple.orientationCertificate.revokedAt &&
        couple.orientationCertificate.printedAt
    );
    const pmcPrinted = Boolean(
      couple.counselingCertificate &&
        !couple.counselingCertificate.revokedAt &&
        couple.counselingCertificate.printedAt
    );
    if (pmoPrinted || pmcPrinted) {
      return {
        success: false,
        error:
          'Applicant details are locked because an official certificate has already been printed. Revoke the certificate first if a correction is needed.',
      };
    }

    const cleanGroomName = payload.groomName.trim();
    const cleanBrideName = payload.brideName.trim();
    if (!cleanGroomName || !cleanBrideName) {
      return { success: false, error: 'Both Groom Name and Bride Name are required.' };
    }

    const cleanGroomDob = payload.groomBirthDate.trim();
    const cleanBrideDob = payload.brideBirthDate.trim();
    if (cleanGroomDob && !/^\d{4}-\d{2}-\d{2}$/.test(cleanGroomDob)) {
      return { success: false, error: 'Groom Birthday must be a valid date.' };
    }
    if (cleanBrideDob && !/^\d{4}-\d{2}-\d{2}$/.test(cleanBrideDob)) {
      return { success: false, error: 'Bride Birthday must be a valid date.' };
    }

    const cleanGroomAddress = payload.groomAddress.trim();
    const cleanBrideAddress = payload.brideAddress.trim();

    const assignedSession =
      allSessions.find((s) => s.id === couple.scheduledSessionId) ||
      allSessions.find((s) => s.enrolledCoupleIds.includes(couple.id)) ||
      null;
    const refDateIso =
      payload.scheduleDateIso && /^\d{4}-\d{2}-\d{2}$/.test(payload.scheduleDateIso)
        ? payload.scheduleDateIso
        : assignedSession?.date && /^\d{4}-\d{2}-\d{2}$/.test(assignedSession.date)
        ? assignedSession.date
        : null;
    const ageRefDate = refDateIso ? new Date(`${refDateIso}T12:00:00+08:00`) : new Date();

    const computedGroomAge = cleanGroomDob ? calculateAgeOnDate(cleanGroomDob, ageRefDate) : null;
    const computedBrideAge = cleanBrideDob ? calculateAgeOnDate(cleanBrideDob, ageRefDate) : null;

    const muniForm =
      forms.find((f) => f.municipalityId === couple.municipalityId) ||
      forms.find((f) => f.municipalityId === 'all') ||
      activeForm;
    const part1Fields = (muniForm?.fields || []).filter(
      (f) => getFieldStage(f) === 'part1_pre_intake'
    );

    const birthFieldIds = part1Fields
      .filter(
        (f) =>
          f.type === 'date_birthdate_auto_age' ||
          /birth\s*date|date\s+of\s+birth|\bdob\b/i.test(f.label || '')
      )
      .map((f) => f.id);

    const addressFields = part1Fields
      .filter(
        (f) =>
          (f.type === 'address_ph_foreign' || /\baddress\b|\bresidence\b/i.test(f.label || '')) &&
          !/planned|after\s*marriage|future/i.test(f.label || '')
      )
      .sort((a, b) => {
        const score = (f: FormQuestionField) => {
          const lbl = (f.label || '').toLowerCase();
          if (lbl.includes('current') || lbl.includes('residential') || lbl.includes('present')) return 0;
          if (f.type === 'address_ph_foreign') return 1;
          return 2;
        };
        return score(a) - score(b);
      });
    const primaryAddressFieldId = addressFields[0]?.id;

    const fullNameFieldIds = part1Fields
      .filter(
        (f) =>
          f.type === 'text' &&
          /\b(full\s*name|complete\s*name|your\s*name|applicant\s*name)\b/i.test(f.label || '') &&
          !/mother|father|parent|emergency|guardian|counselor|facebook|fb/i.test(f.label || '')
      )
      .map((f) => f.id);

    const nextGroomAnswers: Record<string, any> = {
      ...(couple.intake.groomAnswers || {}),
    };
    const nextBrideAnswers: Record<string, any> = {
      ...(couple.intake.brideAnswers || {}),
    };

    if (cleanGroomDob) {
      nextGroomAnswers.__birthDate = cleanGroomDob;
      for (const fid of birthFieldIds) {
        nextGroomAnswers[fid] = cleanGroomDob;
      }
      // Also update any legacy birthdate key already present in groomAnswers
      for (const key of Object.keys(nextGroomAnswers)) {
        if (
          /birth|dob|bday/i.test(key) &&
          typeof nextGroomAnswers[key] === 'string' &&
          /^\d{4}-\d{2}-\d{2}/.test(nextGroomAnswers[key].trim())
        ) {
          nextGroomAnswers[key] = cleanGroomDob;
        }
      }
    }

    if (cleanBrideDob) {
      nextBrideAnswers.__birthDate = cleanBrideDob;
      for (const fid of birthFieldIds) {
        nextBrideAnswers[fid] = cleanBrideDob;
      }
      for (const key of Object.keys(nextBrideAnswers)) {
        if (
          /birth|dob|bday/i.test(key) &&
          typeof nextBrideAnswers[key] === 'string' &&
          /^\d{4}-\d{2}-\d{2}/.test(nextBrideAnswers[key].trim())
        ) {
          nextBrideAnswers[key] = cleanBrideDob;
        }
      }
    }

    if (cleanGroomAddress) {
      if (primaryAddressFieldId) {
        nextGroomAnswers[primaryAddressFieldId] = cleanGroomAddress;
      } else {
        nextGroomAnswers.__currentAddress = cleanGroomAddress;
      }
    }
    if (cleanBrideAddress) {
      if (primaryAddressFieldId) {
        nextBrideAnswers[primaryAddressFieldId] = cleanBrideAddress;
      } else {
        nextBrideAnswers.__currentAddress = cleanBrideAddress;
      }
    }

    for (const fid of fullNameFieldIds) {
      nextGroomAnswers[fid] = cleanGroomName;
      nextBrideAnswers[fid] = cleanBrideName;
    }

    const nowIso = new Date().toISOString();
    const updated: CoupleRecord = {
      ...couple,
      groomLabel: cleanGroomName,
      brideLabel: cleanBrideName,
      groomAge: computedGroomAge !== null ? computedGroomAge : couple.groomAge,
      brideAge: computedBrideAge !== null ? computedBrideAge : couple.brideAge,
      intake: {
        ...couple.intake,
        groomName: cleanGroomName,
        brideName: cleanBrideName,
        groomAnswers: nextGroomAnswers,
        brideAnswers: nextBrideAnswers,
      },
      updatedAt: nowIso,
    };

    const { error } = await upsertCoupleRemote(updated);
    if (error) return { success: false, error };

    const nextCouplesList = allCouples.map((c) => (c.id === coupleId ? updated : c));
    setAllCouples(nextCouplesList);

    // Recompute assigned session track automatically if updated age on schedule date changed Mandatory PMC (<=25)
    if (assignedSession) {
      const nextTrack = resolveAutoSessionTrack(
        assignedSession.date,
        assignedSession.enrolledCoupleIds,
        nextCouplesList
      );
      if (nextTrack !== assignedSession.track) {
        const updatedSession: PMOCSession = {
          ...assignedSession,
          track: nextTrack,
        };
        await upsertSessionRemote(updatedSession);
        setAllSessions((prev) =>
          prev.map((s) => (s.id === updatedSession.id ? updatedSession : s))
        );
      }
    }

    return { success: true, couple: updated };
  };

  const issueCoupleCertificate = async (
    coupleId: string,
    certType: CertificateType = 'orientation',
    options?: {
      signatories?: CertificateSignatorySnapshot[];
      customLayoutOverride?: CertificateLayoutTemplate;
    }
  ) => {
    if (isViewOnly || isMunicipalAssistant) {
      return { success: false, error: 'Only Municipal Encoder or Super Admin can issue certificates.' };
    }
    const couple = allCouples.find((c) => c.id === coupleId);
    if (!couple) return { success: false, error: 'Couple not found.' };
    const muni = municipalities.find((m) => m.id === couple.municipalityId) || null;
    if (!isSuperAdmin && (!currentUser || !userCoversMunicipality(currentUser, muni))) {
      return { success: false, error: 'You are not assigned to this couple’s municipality.' };
    }

    // Strict attendance gate: certificates can only be issued after verified attendance
    const attendance = couple.intake.sessionAttendance;
    if (certType === 'orientation' && !attendance?.orientationAttended) {
      return {
        success: false,
        error:
          'Cannot issue Orientation Certificate yet. An encoder or assistant must first confirm Orientation Attendance in the session checklist.',
      };
    }
    if (certType === 'counseling' && !attendance?.counselingAttended) {
      return {
        success: false,
        error:
          'Cannot issue Counseling Certificate yet. An encoder or assistant must first confirm Counseling Attendance in the session checklist.',
      };
    }

    // Strict accredited counselor minimum gate: PMO >= 2 counselors, PMC >= 1 counselor
    const minRequiredCounselors = getMinimumCounselorCount(certType);
    const cleanedProvidedSignatories = (options?.signatories || []).filter(
      (s) => s.name.trim() || s.title.trim()
    );
    if (options?.signatories !== undefined) {
      const accreditedCount = countAccreditedCounselors(cleanedProvidedSignatories);
      if (accreditedCount < minRequiredCounselors) {
        return {
          success: false,
          error:
            certType === 'orientation'
              ? `Orientation (PMO) certificates require at least 2 accredited counselors (currently ${accreditedCount} selected).`
              : `Counseling (PMC) certificates require at least 1 accredited counselor (currently ${accreditedCount} selected).`,
        };
      }
    }

    const code = muni
      ? muni.name.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase()
      : 'ILO';
    const typeTag = certType === 'counseling' ? 'PMC' : 'PMO';
    const issuedAt = new Date().toISOString();
    const certIsSandbox = Boolean(
      couple.isSandbox || isEffectiveSandboxMode || isMunicipalityInSandbox(couple.municipalityId)
    );
    const controlPrefix = certIsSandbox ? 'SANDBOX' : 'CERT';
    const hashPrefix = certIsSandbox ? 'SBX' : 'UPOD';
    const controlNumber = `${controlPrefix}-${typeTag}-${code}-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const verificationHash = `${hashPrefix}-${typeTag}-${code}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const validityDays = normalizeValidityDays(muni?.certificateDesign?.validityDays);
    const expiresAt = computeCertificateExpiryIso(issuedAt, validityDays);

    const fallbackSignatories: CertificateSignatorySnapshot[] = muni
      ? [
          { name: muni.certificateDesign.signatory1Name, title: muni.certificateDesign.signatory1Title },
          { name: muni.certificateDesign.signatory2Name, title: muni.certificateDesign.signatory2Title },
          { name: muni.certificateDesign.signatory3Name, title: muni.certificateDesign.signatory3Title },
        ].filter((s) => s.name.trim() || s.title.trim())
      : [];

    const signatoriesSnapshot =
      cleanedProvidedSignatories.length > 0 ? cleanedProvidedSignatories : fallbackSignatories;

    const newCert: IssuedCertificate = {
      certificateType: certType,
      controlNumber,
      issuedAt,
      issuedBy: currentUser?.name || 'Authorized Officer',
      verificationHash,
      validityDays,
      expiresAt,
      signatoriesSnapshot,
      ...(options?.customLayoutOverride
        ? { customLayoutOverride: options.customLayoutOverride }
        : {}),
      isSandbox: certIsSandbox,
    };

    const nextOrientationCert =
      certType === 'orientation' ? newCert : couple.orientationCertificate;
    const nextCounselingCert =
      certType === 'counseling' ? newCert : couple.counselingCertificate;

    const updated: CoupleRecord = {
      ...couple,
      isSandbox: certIsSandbox || couple.isSandbox,
      status: 'Certificate Issued',
      certificate: nextOrientationCert || nextCounselingCert || newCert,
      orientationCertificate: nextOrientationCert,
      counselingCertificate: nextCounselingCert,
      updatedAt: issuedAt,
    };

    const { error } = await upsertCoupleRemote(updated);
    if (error) return { success: false, error };
    setAllCouples((prev) => prev.map((c) => (c.id === coupleId ? updated : c)));
    return { success: true, couple: updated };
  };


  const updateCoupleCertificateCustomization = async (
    coupleId: string,
    certType: CertificateType,
    patch: {
      customLayoutOverride?: CertificateLayoutTemplate | null;
      signatoriesSnapshot?: CertificateSignatorySnapshot[];
    }
  ) => {
    if (isViewOnly || isMunicipalAssistant) {
      return {
        success: false,
        error: 'Only Municipal Encoder or Super Admin can customize couple certificates.',
      };
    }
    const couple = allCouples.find((c) => c.id === coupleId);
    const targetCert =
      certType === 'counseling'
        ? couple?.counselingCertificate
        : couple?.orientationCertificate || couple?.certificate;
    if (!couple || !targetCert) {
      return { success: false, error: 'Issued certificate record not found.' };
    }
    const muni = municipalities.find((m) => m.id === couple.municipalityId) || null;
    if (!isSuperAdmin && (!currentUser || !userCoversMunicipality(currentUser, muni))) {
      return { success: false, error: 'You are not assigned to this couple’s municipality.' };
    }

    if (patch.signatoriesSnapshot) {
      const minRequired = getMinimumCounselorCount(certType);
      const count = countAccreditedCounselors(patch.signatoriesSnapshot);
      if (count < minRequired) {
        return {
          success: false,
          error:
            certType === 'orientation'
              ? `Orientation (PMO) certificates require at least 2 accredited counselors.`
              : `Counseling (PMC) certificates require at least 1 accredited counselor.`,
        };
      }
    }

    const updatedCert: IssuedCertificate = {
      ...targetCert,
      certificateType: certType,
      ...(patch.signatoriesSnapshot ? { signatoriesSnapshot: patch.signatoriesSnapshot } : {}),
    };
    if (patch.customLayoutOverride === null) {
      delete updatedCert.customLayoutOverride;
    } else if (patch.customLayoutOverride !== undefined) {
      updatedCert.customLayoutOverride = patch.customLayoutOverride;
    }

    const nextOrientationCert =
      certType === 'orientation' ? updatedCert : couple.orientationCertificate;
    const nextCounselingCert =
      certType === 'counseling' ? updatedCert : couple.counselingCertificate;

    const updated: CoupleRecord = {
      ...couple,
      certificate: nextOrientationCert || nextCounselingCert || updatedCert,
      orientationCertificate: nextOrientationCert,
      counselingCertificate: nextCounselingCert,
      updatedAt: new Date().toISOString(),
    };

    const { error } = await upsertCoupleRemote(updated);
    if (error) return { success: false, error };
    setAllCouples((prev) => prev.map((c) => (c.id === coupleId ? updated : c)));
    return { success: true, couple: updated };
  };


  const revokeCoupleCertificate = async (
    coupleId: string,
    reason: string,
    certType: CertificateType = 'orientation'
  ) => {
    if (isViewOnly || isMunicipalAssistant) {
      return { success: false, error: 'Only Municipal Encoder or Super Admin can revoke certificates.' };
    }
    const cleanReason = reason.trim();
    if (!cleanReason) {
      return { success: false, error: 'Please provide a brief reason for revoking this certificate.' };
    }
    const couple = allCouples.find((c) => c.id === coupleId);
    const targetCert =
      certType === 'counseling'
        ? couple?.counselingCertificate
        : couple?.orientationCertificate || couple?.certificate;
    if (!couple || !targetCert) {
      return { success: false, error: 'Issued certificate record not found.' };
    }
    const muni = municipalities.find((m) => m.id === couple.municipalityId) || null;
    if (!isSuperAdmin && (!currentUser || !userCoversMunicipality(currentUser, muni))) {
      return { success: false, error: 'You are not assigned to this couple’s municipality.' };
    }

    const nowIso = new Date().toISOString();
    const revokedCert: IssuedCertificate = {
      ...targetCert,
      certificateType: certType,
      revokedAt: nowIso,
      revokedBy: currentUser?.name || 'Authorized Officer',
      revokedReason: cleanReason,
    };

    const nextOrientationCert =
      certType === 'orientation' ? revokedCert : couple.orientationCertificate;
    const nextCounselingCert =
      certType === 'counseling' ? revokedCert : couple.counselingCertificate;

    const updated: CoupleRecord = {
      ...couple,
      certificate: nextOrientationCert || nextCounselingCert || revokedCert,
      orientationCertificate: nextOrientationCert,
      counselingCertificate: nextCounselingCert,
      updatedAt: nowIso,
    };

    const { error } = await upsertCoupleRemote(updated);
    if (error) return { success: false, error };
    setAllCouples((prev) => prev.map((c) => (c.id === coupleId ? updated : c)));
    return { success: true, couple: updated };
  };


  const reinstateCoupleCertificate = async (
    coupleId: string,
    certType: CertificateType = 'orientation'
  ) => {
    if (isViewOnly || isMunicipalAssistant) {
      return { success: false, error: 'Only Municipal Encoder or Super Admin can reinstate certificates.' };
    }
    const couple = allCouples.find((c) => c.id === coupleId);
    const targetCert =
      certType === 'counseling'
        ? couple?.counselingCertificate
        : couple?.orientationCertificate || couple?.certificate;
    if (!couple || !targetCert) {
      return { success: false, error: 'Issued certificate record not found.' };
    }
    const muni = municipalities.find((m) => m.id === couple.municipalityId) || null;
    if (!isSuperAdmin && (!currentUser || !userCoversMunicipality(currentUser, muni))) {
      return { success: false, error: 'You are not assigned to this couple’s municipality.' };
    }

    const { revokedAt: _rAt, revokedBy: _rBy, revokedReason: _rReason, ...activeCert } = targetCert;
    const reinstatedCert: IssuedCertificate = { ...activeCert, certificateType: certType };
    const nextOrientationCert =
      certType === 'orientation' ? reinstatedCert : couple.orientationCertificate;
    const nextCounselingCert =
      certType === 'counseling' ? reinstatedCert : couple.counselingCertificate;

    const nowIso = new Date().toISOString();
    const updated: CoupleRecord = {
      ...couple,
      status: 'Certificate Issued',
      certificate: nextOrientationCert || nextCounselingCert || reinstatedCert,
      orientationCertificate: nextOrientationCert,
      counselingCertificate: nextCounselingCert,
      updatedAt: nowIso,
    };

    const { error } = await upsertCoupleRemote(updated);
    if (error) return { success: false, error };
    setAllCouples((prev) => prev.map((c) => (c.id === coupleId ? updated : c)));
    return { success: true, couple: updated };
  };


  const markCertificatePrinted = async (
    coupleId: string,
    certType: CertificateType,
    snapshot: ReleasedCertificateSnapshot
  ) => {
    if (isViewOnly) {
      return { success: false, error: 'View-only users cannot confirm certificate printing.' };
    }
    const couple = allCouples.find((c) => c.id === coupleId);
    const targetCert =
      certType === 'counseling'
        ? couple?.counselingCertificate
        : couple?.orientationCertificate || couple?.certificate;
    if (!couple || !targetCert || targetCert.revokedAt) {
      return { success: false, error: 'Active issued certificate not found for printing.' };
    }
    const muni = municipalities.find((m) => m.id === couple.municipalityId) || null;
    if (!isSuperAdmin && (!currentUser || !userCoversMunicipality(currentUser, muni))) {
      return { success: false, error: 'You are not assigned to this couple’s municipality.' };
    }

    const nowIso = new Date().toISOString();
    const printedCert: IssuedCertificate = {
      ...targetCert,
      certificateType: certType,
      printedAt: targetCert.printedAt || nowIso,
      printedBy: targetCert.printedBy || currentUser?.name || 'Authorized Staff',
      // Preserve the immutable visual format snapshot frozen on first confirmed print
      printedSnapshot: targetCert.printedSnapshot || snapshot,
    };

    const nextOrientationCert =
      certType === 'orientation' ? printedCert : couple.orientationCertificate;
    const nextCounselingCert =
      certType === 'counseling' ? printedCert : couple.counselingCertificate;

    const updated: CoupleRecord = {
      ...couple,
      status: 'Certificate Issued',
      certificate: nextOrientationCert || nextCounselingCert || printedCert,
      orientationCertificate: nextOrientationCert,
      counselingCertificate: nextCounselingCert,
      updatedAt: nowIso,
    };

    const { error } = await upsertCoupleRemote(updated);
    if (error) return { success: false, error };
    setAllCouples((prev) => prev.map((c) => (c.id === coupleId ? updated : c)));
    return { success: true, couple: updated };
  };

  /**
   * Post-issuance Certificate Correction & Reissue (Strictly Municipal Encoder ONLY).
   * - Updates Groom & Bride Name, Birthday (recomputing age strictly on PMOC schedule date),
   *   and Address across ALL applicant records (labels, Part 1 answers, reports, Q&A).
   * - Archives the prior active PMO & PMC certificate(s) as SUPERSEDED inside `previousCertificates`
   *   with frozen visual snapshots, mandatory reason, encoder name, and timestamp.
   * - Issues fresh amended certificate(s) with `-R1`/`-R2` control numbers and new QR verification hashes
   *   stacked right on top of the old certificate(s).
   * - If a birthday correction drops either partner's schedule-date age to <=25 (and they have no PMC cert yet),
   *   automatically queues them for Mandatory Afternoon PMC and updates the session track.
   */
  const amendAndReissueCoupleCertificates = async (
    coupleId: string,
    payload: {
      groomName: string;
      brideName: string;
      groomBirthDate: string;
      brideBirthDate: string;
      groomAddress: string;
      brideAddress: string;
      reason: string;
    }
  ): Promise<{
    success: boolean;
    couple?: CoupleRecord;
    reissuedTypes?: CertificateType[];
    mandatoryPmcTriggered?: boolean;
    changedFields?: CertificateFieldChange[];
    error?: string;
  }> => {
    // Strictly Municipal Encoder ONLY (even Super Admin / Assistant / Supervisor cannot perform this)
    if (!currentUser || currentUser.role !== 'municipal_encoder') {
      return {
        success: false,
        error:
          'Strictly Restricted: Only the assigned Municipal Encoder can perform post-issuance certificate corrections and reissues.',
      };
    }

    const couple = allCouples.find((c) => c.id === coupleId);
    if (!couple) return { success: false, error: 'Couple record not found.' };
    if (!canOperateAsEncoderInMunicipality(couple.municipalityId)) {
      return {
        success: false,
        error: 'You can only correct and reissue certificates for couples in your assigned municipality.',
      };
    }

    const cleanReason = payload.reason.trim();
    if (cleanReason.length < 5) {
      return {
        success: false,
        error: 'Please state a clear Correction Reason (at least 5 characters) before reissuing.',
      };
    }

    const cleanGroomName = payload.groomName.trim();
    const cleanBrideName = payload.brideName.trim();
    if (!cleanGroomName || !cleanBrideName) {
      return { success: false, error: 'Both Groom Name and Bride Name are required.' };
    }

    const cleanGroomDob = payload.groomBirthDate.trim();
    const cleanBrideDob = payload.brideBirthDate.trim();
    if (cleanGroomDob && !/^\d{4}-\d{2}-\d{2}$/.test(cleanGroomDob)) {
      return { success: false, error: 'Groom Birthday must be a valid date.' };
    }
    if (cleanBrideDob && !/^\d{4}-\d{2}-\d{2}$/.test(cleanBrideDob)) {
      return { success: false, error: 'Bride Birthday must be a valid date.' };
    }

    const cleanGroomAddress = payload.groomAddress.trim();
    const cleanBrideAddress = payload.brideAddress.trim();

    const activePmo =
      couple.orientationCertificate && !couple.orientationCertificate.revokedAt
        ? couple.orientationCertificate
        : couple.certificate &&
          !couple.certificate.revokedAt &&
          couple.certificate.certificateType !== 'counseling'
        ? couple.certificate
        : undefined;
    const activePmc =
      couple.counselingCertificate && !couple.counselingCertificate.revokedAt
        ? couple.counselingCertificate
        : couple.certificate &&
          !couple.certificate.revokedAt &&
          couple.certificate.certificateType === 'counseling'
        ? couple.certificate
        : undefined;

    if (!activePmo && !activePmc) {
      return {
        success: false,
        error: 'No active issued certificate was found to amend and reissue for this couple.',
      };
    }

    const muni = municipalities.find((m) => m.id === couple.municipalityId) || null;
    const assignedSession =
      allSessions.find((s) => s.id === couple.scheduledSessionId) ||
      allSessions.find((s) => s.enrolledCoupleIds.includes(couple.id)) ||
      null;
    const muniForm =
      forms.find((f) => f.municipalityId === couple.municipalityId) ||
      forms.find((f) => f.municipalityId === 'all') ||
      activeForm;
    const formFields = muniForm?.fields || [];
    const design = muni?.certificateDesign || DEFAULT_CERTIFICATE_DESIGN;
    const muniCounselors = counselors.filter((c) => c.municipalityId === couple.municipalityId);

    // Resolve BEFORE values for clean audit diff
    const beforeData = resolveCoupleCertificateData({
      couple,
      formFields,
      municipality: muni,
      design,
      certType: activePmo ? 'orientation' : 'counseling',
      session: assignedSession,
      issuedCert: activePmo || activePmc || null,
      signatories: [],
      isSandboxCert: Boolean(couple.isSandbox),
    });

    const changedFields: CertificateFieldChange[] = [];
    const normStr = (v?: string) => (v || '').trim();
    if (normStr(beforeData.groomName) !== cleanGroomName) {
      changedFields.push({
        field: 'Groom Name',
        before: normStr(beforeData.groomName) || '—',
        after: cleanGroomName,
      });
    }
    if (normStr(beforeData.brideName) !== cleanBrideName) {
      changedFields.push({
        field: 'Bride Name',
        before: normStr(beforeData.brideName) || '—',
        after: cleanBrideName,
      });
    }
    if (cleanGroomDob && normStr(beforeData.groomBirthDate) !== cleanGroomDob) {
      changedFields.push({
        field: 'Groom Birthday',
        before: beforeData.groomBirthDate ? formatDateMmDdYyyy(beforeData.groomBirthDate) : '—',
        after: formatDateMmDdYyyy(cleanGroomDob),
      });
    }
    if (cleanBrideDob && normStr(beforeData.brideBirthDate) !== cleanBrideDob) {
      changedFields.push({
        field: 'Bride Birthday',
        before: beforeData.brideBirthDate ? formatDateMmDdYyyy(beforeData.brideBirthDate) : '—',
        after: formatDateMmDdYyyy(cleanBrideDob),
      });
    }
    if (cleanGroomAddress && normStr(beforeData.groomAddress) !== cleanGroomAddress) {
      changedFields.push({
        field: 'Groom Address',
        before: normStr(beforeData.groomAddress) || '—',
        after: cleanGroomAddress,
      });
    }
    if (cleanBrideAddress && normStr(beforeData.brideAddress) !== cleanBrideAddress) {
      changedFields.push({
        field: 'Bride Address',
        before: normStr(beforeData.brideAddress) || '—',
        after: cleanBrideAddress,
      });
    }

    if (changedFields.length === 0) {
      return {
        success: false,
        error: 'Please edit at least one field (Name, Birthday, or Address) before reissuing.',
      };
    }

    // Recompute ages strictly based on the PMOC schedule date
    const refDateIso =
      assignedSession?.date && /^\d{4}-\d{2}-\d{2}$/.test(assignedSession.date)
        ? assignedSession.date
        : null;
    const ageRefDate = refDateIso ? new Date(`${refDateIso}T12:00:00+08:00`) : new Date();
    const computedGroomAge = cleanGroomDob ? calculateAgeOnDate(cleanGroomDob, ageRefDate) : null;
    const computedBrideAge = cleanBrideDob ? calculateAgeOnDate(cleanBrideDob, ageRefDate) : null;

    const part1Fields = formFields.filter((f) => getFieldStage(f) === 'part1_pre_intake');
    const birthFieldIds = part1Fields
      .filter(
        (f) =>
          f.type === 'date_birthdate_auto_age' ||
          /birth\s*date|date\s+of\s+birth|\bdob\b/i.test(f.label || '')
      )
      .map((f) => f.id);

    const addressFields = part1Fields
      .filter(
        (f) =>
          (f.type === 'address_ph_foreign' || /\baddress\b|\bresidence\b/i.test(f.label || '')) &&
          !/planned|after\s*marriage|future/i.test(f.label || '')
      )
      .sort((a, b) => {
        const score = (f: FormQuestionField) => {
          const lbl = (f.label || '').toLowerCase();
          if (lbl.includes('current') || lbl.includes('residential') || lbl.includes('present')) return 0;
          if (f.type === 'address_ph_foreign') return 1;
          return 2;
        };
        return score(a) - score(b);
      });
    const primaryAddressFieldId = addressFields[0]?.id;

    const fullNameFieldIds = part1Fields
      .filter(
        (f) =>
          f.type === 'text' &&
          /\b(full\s*name|complete\s*name|your\s*name|applicant\s*name)\b/i.test(f.label || '') &&
          !/mother|father|parent|emergency|guardian|counselor|facebook|fb/i.test(f.label || '')
      )
      .map((f) => f.id);

    const nextGroomAnswers: Record<string, any> = { ...(couple.intake.groomAnswers || {}) };
    const nextBrideAnswers: Record<string, any> = { ...(couple.intake.brideAnswers || {}) };

    if (cleanGroomDob) {
      nextGroomAnswers.__birthDate = cleanGroomDob;
      for (const fid of birthFieldIds) nextGroomAnswers[fid] = cleanGroomDob;
      for (const key of Object.keys(nextGroomAnswers)) {
        if (
          /birth|dob|bday/i.test(key) &&
          typeof nextGroomAnswers[key] === 'string' &&
          /^\d{4}-\d{2}-\d{2}/.test(nextGroomAnswers[key].trim())
        ) {
          nextGroomAnswers[key] = cleanGroomDob;
        }
      }
    }
    if (cleanBrideDob) {
      nextBrideAnswers.__birthDate = cleanBrideDob;
      for (const fid of birthFieldIds) nextBrideAnswers[fid] = cleanBrideDob;
      for (const key of Object.keys(nextBrideAnswers)) {
        if (
          /birth|dob|bday/i.test(key) &&
          typeof nextBrideAnswers[key] === 'string' &&
          /^\d{4}-\d{2}-\d{2}/.test(nextBrideAnswers[key].trim())
        ) {
          nextBrideAnswers[key] = cleanBrideDob;
        }
      }
    }
    if (cleanGroomAddress) {
      if (primaryAddressFieldId) nextGroomAnswers[primaryAddressFieldId] = cleanGroomAddress;
      else nextGroomAnswers.__currentAddress = cleanGroomAddress;
    }
    if (cleanBrideAddress) {
      if (primaryAddressFieldId) nextBrideAnswers[primaryAddressFieldId] = cleanBrideAddress;
      else nextBrideAnswers.__currentAddress = cleanBrideAddress;
    }
    for (const fid of fullNameFieldIds) {
      nextGroomAnswers[fid] = cleanGroomName;
      nextBrideAnswers[fid] = cleanBrideName;
    }

    const finalGroomAge = computedGroomAge !== null ? computedGroomAge : couple.groomAge;
    const finalBrideAge = computedBrideAge !== null ? computedBrideAge : couple.brideAge;
    const isNowMandatoryPmc =
      (typeof finalGroomAge === 'number' && finalGroomAge <= 25) ||
      (typeof finalBrideAge === 'number' && finalBrideAge <= 25);
    const mandatoryPmcTriggered = Boolean(isNowMandatoryPmc && !activePmc);

    const prevAtt = couple.intake.sessionAttendance;
    const nextSessionAttendance: CoupleSessionAttendance | undefined = mandatoryPmcTriggered
      ? {
          orientationAttended: Boolean(prevAtt?.orientationAttended ?? true),
          orientationAttendedAt: prevAtt?.orientationAttendedAt,
          orientationVerifiedBy: prevAtt?.orientationVerifiedBy,
          counselingAssigned: true,
          counselingAttended: Boolean(prevAtt?.counselingAttended),
          counselingAttendedAt: prevAtt?.counselingAttendedAt,
          counselingVerifiedBy: prevAtt?.counselingVerifiedBy,
          attendanceNotes: prevAtt?.attendanceNotes,
        }
      : prevAtt;

    const nowIso = new Date().toISOString();
    const baseUpdatedCouple: CoupleRecord = {
      ...couple,
      groomLabel: cleanGroomName,
      brideLabel: cleanBrideName,
      groomAge: finalGroomAge,
      brideAge: finalBrideAge,
      intake: {
        ...couple.intake,
        groomName: cleanGroomName,
        brideName: cleanBrideName,
        groomAnswers: nextGroomAnswers,
        brideAnswers: nextBrideAnswers,
        sessionAttendance: nextSessionAttendance,
      },
      updatedAt: nowIso,
    };

    const buildSnapshotForCert = (
      targetCouple: CoupleRecord,
      certType: CertificateType,
      cert: IssuedCertificate
    ): ReleasedCertificateSnapshot => {
      const layout =
        cert.customLayoutOverride || getEffectiveCertificateLayout(design, certType, muni?.name);
      const signatories = resolveInitialCertificateSignatories({
        certType,
        session: assignedSession,
        municipalityCounselors: muniCounselors,
        allCounselors: counselors,
        issuedCert: cert,
      });
      const isSandboxCert = Boolean(
        cert.isSandbox || cert.controlNumber.toUpperCase().startsWith('SANDBOX-')
      );
      const coupleData = resolveCoupleCertificateData({
        couple: targetCouple,
        formFields,
        municipality: muni,
        design,
        certType,
        session: assignedSession,
        issuedCert: cert,
        signatories,
        isSandboxCert,
      });
      return {
        layout,
        logoUrls: [
          muni?.logoUrl || undefined,
          design.additionalLogoUrls?.[0] || undefined,
          design.additionalLogoUrls?.[1] || undefined,
        ],
        municipalityName: muni?.name || 'Iloilo',
        municipalityProvince: muni?.province || 'Iloilo',
        municipalityDistrict: muni?.district || '',
        municipalityLogoUrl: muni?.logoUrl,
        coupleData,
        signatories,
        verificationUrl: buildCertificateVerificationUrl({
          controlNumber: cert.controlNumber,
          verificationHash: cert.verificationHash,
        }),
        isSandboxCert,
      };
    };

    const buildAmendedCert = (
      existing: IssuedCertificate,
      certType: CertificateType
    ): IssuedCertificate => {
      const prevVersion = existing.versionNumber || 1;
      const nextVersion = prevVersion + 1;
      const baseControl = existing.controlNumber.replace(/-R\d+$/i, '');
      const newControlNumber = `${baseControl}-R${nextVersion - 1}`;
      const isSandboxCert = Boolean(
        existing.isSandbox || existing.controlNumber.toUpperCase().startsWith('SANDBOX-')
      );
      const randomToken = `${Math.random().toString(36).substring(2, 6)}${Math.random()
        .toString(36)
        .substring(2, 6)}`
        .toUpperCase()
        .slice(0, 8);
      const newVerificationHash = isSandboxCert ? `SBX-${randomToken}` : randomToken;

      // Freeze the prior version's snapshot BEFORE discarding nested previousCertificates
      const { previousCertificates: priorStack = [], ...existingFlat } = existing;
      const frozenOldSnapshot =
        existingFlat.printedSnapshot || buildSnapshotForCert(couple, certType, existingFlat);

      const archivedOldCert: IssuedCertificate = {
        ...existingFlat,
        certificateType: certType,
        versionNumber: prevVersion,
        printedSnapshot: frozenOldSnapshot,
        supersededAt: nowIso,
        supersededBy: currentUser.name,
        supersededReason: cleanReason,
        supersededByControlNumber: newControlNumber,
      };

      const validityDays =
        existing.validityDays !== undefined
          ? normalizeValidityDays(existing.validityDays)
          : normalizeValidityDays(muni?.certificateDesign?.validityDays);
      const expiresAt =
        existing.expiresAt !== undefined
          ? existing.expiresAt
          : computeCertificateExpiryIso(existing.issuedAt || nowIso, validityDays);

      const nextCertDraft: IssuedCertificate = {
        certificateType: certType,
        controlNumber: newControlNumber,
        issuedAt: nowIso,
        issuedBy: currentUser.name,
        verificationHash: newVerificationHash,
        validityDays,
        expiresAt,
        signatoriesSnapshot: existing.signatoriesSnapshot,
        customLayoutOverride: existing.customLayoutOverride,
        isSandbox: isSandboxCert,
        versionNumber: nextVersion,
        amendedFromControlNumber: existing.controlNumber,
        amendmentReason: cleanReason,
        amendedBy: currentUser.name,
        amendedAt: nowIso,
        amendedFields: changedFields,
        printedAt: existing.printedAt ? nowIso : undefined,
        printedBy: existing.printedAt ? currentUser.name : undefined,
        previousCertificates: [archivedOldCert, ...priorStack],
      };

      const freshSnapshot = buildSnapshotForCert(baseUpdatedCouple, certType, nextCertDraft);
      return {
        ...nextCertDraft,
        printedSnapshot: existing.printedAt ? freshSnapshot : undefined,
      };
    };

    const reissuedTypes: CertificateType[] = [];
    let nextOrientationCert = couple.orientationCertificate;
    let nextCounselingCert = couple.counselingCertificate;

    if (activePmo) {
      nextOrientationCert = buildAmendedCert(activePmo, 'orientation');
      reissuedTypes.push('orientation');
    }
    if (activePmc) {
      nextCounselingCert = buildAmendedCert(activePmc, 'counseling');
      reissuedTypes.push('counseling');
    }

    const updatedCouple: CoupleRecord = {
      ...baseUpdatedCouple,
      status: 'Certificate Issued',
      certificate: nextOrientationCert || nextCounselingCert || couple.certificate,
      orientationCertificate: nextOrientationCert,
      counselingCertificate: nextCounselingCert,
    };

    const { error } = await upsertCoupleRemote(updatedCouple);
    if (error) return { success: false, error };

    const nextCouplesList = allCouples.map((c) => (c.id === coupleId ? updatedCouple : c));
    setAllCouples(nextCouplesList);

    // Recompute assigned session track automatically if birthday edit triggered Mandatory PMC (<=25)
    if (assignedSession) {
      const nextTrack = resolveAutoSessionTrack(
        assignedSession.date,
        assignedSession.enrolledCoupleIds,
        nextCouplesList
      );
      if (nextTrack !== assignedSession.track) {
        const updatedSession: PMOCSession = {
          ...assignedSession,
          track: nextTrack,
        };
        await upsertSessionRemote(updatedSession);
        setAllSessions((prev) =>
          prev.map((s) => (s.id === updatedSession.id ? updatedSession : s))
        );
      }
    }

    return {
      success: true,
      couple: updatedCouple,
      reissuedTypes,
      mandatoryPmcTriggered,
      changedFields,
    };
  };

  const applySandboxConfigLocally = (cfg: SandboxConfig) => {
    setSandboxDistricts(cfg.sandboxDistricts || []);
    setLiveMunicipalityIds(cfg.liveMunicipalityIds || []);
    setMunicipalitySandboxSince(cfg.municipalitySandboxSince || {});
    setLiveRequests(cfg.liveRequests || {});
    setLiveDecisions(cfg.liveDecisions || {});
    setRecommendedSandboxDays(
      typeof cfg.recommendedSandboxDays === 'number'
        ? cfg.recommendedSandboxDays
        : DEFAULT_RECOMMENDED_SANDBOX_DAYS
    );
    setSandboxConfigUpdatedAt(cfg.updatedAt || null);
    setSandboxConfigUpdatedBy(cfg.updatedBy);
  };

  const purgeSandboxData = async (scope: {
    municipalityId?: string;
    district?: string;
    all?: boolean;
  }) => {
    if (!isSuperAdmin) {
      return { success: false, error: 'Only the Super Admin can purge sandbox data.' };
    }
    const targetMuniIds = scope.all
      ? null
      : scope.municipalityId
      ? new Set([scope.municipalityId])
      : new Set(
          municipalities
            .filter((m) => m.district === scope.district)
            .map((m) => m.id)
        );

    const sandboxCouplesToDelete = allCouples.filter(
      (c) => Boolean(c.isSandbox) && (!targetMuniIds || targetMuniIds.has(c.municipalityId))
    );
    const sandboxSessionsToDelete = allSessions.filter(
      (s) => Boolean(s.isSandbox) && (!targetMuniIds || targetMuniIds.has(s.municipalityId))
    );

    const coupleIds = sandboxCouplesToDelete.map((c) => c.id);
    const sessionIds = sandboxSessionsToDelete.map((s) => s.id);

    if (coupleIds.length === 0 && sessionIds.length === 0) {
      return { success: true, deletedCouples: 0, deletedSessions: 0 };
    }

    const res = await purgeSandboxRecordsRemote({ coupleIds, sessionIds });
    if (res.error) {
      return {
        success: false,
        deletedCouples: res.deletedCouples,
        deletedSessions: res.deletedSessions,
        error: res.error,
      };
    }

    const delCoupleSet = new Set(coupleIds);
    const delSessionSet = new Set(sessionIds);
    setAllCouples((prev) => prev.filter((c) => !delCoupleSet.has(c.id)));
    setAllSessions((prev) => prev.filter((s) => !delSessionSet.has(s.id)));

    return {
      success: true,
      deletedCouples: res.deletedCouples,
      deletedSessions: res.deletedSessions,
    };
  };

  const requestMunicipalityGoLive = async (municipalityId: string, note?: string) => {
    if (!currentUser || (!isMunicipalEncoder && !isSuperAdmin)) {
      return {
        success: false,
        error: 'Only the Municipal Encoder can submit a Go-Live request.',
      };
    }
    if (isMunicipalEncoder && !visibleMunicipalities.some((m) => m.id === municipalityId)) {
      return {
        success: false,
        error: 'You can only request Go-Live for your assigned municipality.',
      };
    }
    if (!isMunicipalityInSandbox(municipalityId)) {
      return { success: false, error: 'This municipality is already operating in Live mode.' };
    }

    const latestCfg = await fetchSandboxConfigPublic();
    const nowIso = new Date().toISOString();
    const nextRequests: Record<string, LiveGoRequest> = {
      ...(latestCfg.liveRequests || {}),
      [municipalityId]: {
        municipalityId,
        requestedBy: currentUser.name,
        requestedById: currentUser.id,
        requestedAt: nowIso,
        note: note?.trim() || undefined,
      },
    };
    const nextDecisions = { ...(latestCfg.liveDecisions || {}) };
    delete nextDecisions[municipalityId];

    const nextCfg: SandboxConfig = {
      ...latestCfg,
      liveRequests: nextRequests,
      liveDecisions: nextDecisions,
      updatedAt: nowIso,
      updatedBy: currentUser.name,
    };

    const { error } = await upsertSandboxConfigRemote(nextCfg);
    if (error) return { success: false, error };
    applySandboxConfigLocally(nextCfg);
    return { success: true };
  };

  const cancelMunicipalityGoLiveRequest = async (municipalityId: string) => {
    if (!currentUser || (!isMunicipalEncoder && !isSuperAdmin)) {
      return {
        success: false,
        error: 'Only the Municipal Encoder or Super Admin can cancel a Go-Live request.',
      };
    }
    if (isMunicipalEncoder && !visibleMunicipalities.some((m) => m.id === municipalityId)) {
      return {
        success: false,
        error: 'You can only manage requests for your assigned municipality.',
      };
    }

    const latestCfg = await fetchSandboxConfigPublic();
    const nowIso = new Date().toISOString();
    const nextRequests = { ...(latestCfg.liveRequests || {}) };
    delete nextRequests[municipalityId];

    const nextCfg: SandboxConfig = {
      ...latestCfg,
      liveRequests: nextRequests,
      updatedAt: nowIso,
      updatedBy: currentUser.name,
    };

    const { error } = await upsertSandboxConfigRemote(nextCfg);
    if (error) return { success: false, error };
    applySandboxConfigLocally(nextCfg);
    return { success: true };
  };

  const setMunicipalitySandboxMode = async (
    municipalityId: string,
    enableSandbox: boolean,
    options?: { purgeOnEnd?: boolean }
  ) => {
    if (!isSuperAdmin) {
      return {
        success: false,
        error: 'Only the Super Admin can approve Live mode or switch municipality Sandbox status.',
      };
    }
    const muni = municipalities.find((m) => m.id === municipalityId);
    if (!muni) {
      return { success: false, error: 'Municipality not found.' };
    }

    const latestCfg = await fetchSandboxConfigPublic();
    const nowIso = new Date().toISOString();
    const updatedBy = currentUser?.name || 'Super Admin';
    const nextLiveSet = new Set(latestCfg.liveMunicipalityIds || []);
    const nextDistrictSet = new Set(latestCfg.sandboxDistricts || []);
    const nextSince = { ...(latestCfg.municipalitySandboxSince || {}) };
    const nextRequests = { ...(latestCfg.liveRequests || {}) };
    const nextDecisions = { ...(latestCfg.liveDecisions || {}) };

    if (enableSandbox) {
      nextLiveSet.delete(municipalityId);
      nextSince[municipalityId] = nowIso;
      delete nextRequests[municipalityId];
    } else {
      nextLiveSet.add(municipalityId);
      // Clear any legacy district-level sandbox block so this approved LGU can go Live
      // (all other LGUs in the same district NOT in nextLiveSet remain safely in Sandbox).
      nextDistrictSet.delete(muni.district);
      delete nextRequests[municipalityId];
      delete nextDecisions[municipalityId];
    }

    const nextCfg: SandboxConfig = {
      ...latestCfg,
      sandboxDistricts: Array.from(nextDistrictSet),
      liveMunicipalityIds: Array.from(nextLiveSet),
      municipalitySandboxSince: nextSince,
      liveRequests: nextRequests,
      liveDecisions: nextDecisions,
      updatedAt: nowIso,
      updatedBy,
    };

    const { error: cfgErr } = await upsertSandboxConfigRemote(nextCfg);
    if (cfgErr) return { success: false, error: cfgErr };
    applySandboxConfigLocally(nextCfg);

    // Hard-delete sandbox couples, schedules & certificates when approving Go-Live for this municipality
    if (!enableSandbox && options?.purgeOnEnd !== false) {
      const coupleIds = allCouples
        .filter((c) => Boolean(c.isSandbox) && c.municipalityId === municipalityId)
        .map((c) => c.id);
      const sessionIds = allSessions
        .filter((s) => Boolean(s.isSandbox) && s.municipalityId === municipalityId)
        .map((s) => s.id);

      if (coupleIds.length > 0 || sessionIds.length > 0) {
        const purgeRes = await purgeSandboxRecordsRemote({ coupleIds, sessionIds });
        if (purgeRes.error) {
          return {
            success: false,
            deletedCouples: purgeRes.deletedCouples,
            deletedSessions: purgeRes.deletedSessions,
            error: `Municipality switched to Live, but sandbox cleanup failed: ${purgeRes.error}`,
          };
        }
        const delCoupleSet = new Set(coupleIds);
        const delSessionSet = new Set(sessionIds);
        setAllCouples((prev) => prev.filter((c) => !delCoupleSet.has(c.id)));
        setAllSessions((prev) => prev.filter((s) => !delSessionSet.has(s.id)));
        return {
          success: true,
          deletedCouples: purgeRes.deletedCouples,
          deletedSessions: purgeRes.deletedSessions,
        };
      }
    }

    return { success: true, deletedCouples: 0, deletedSessions: 0 };
  };

  const approveMunicipalityGoLive = async (
    municipalityId: string,
    options?: { purgeOnEnd?: boolean }
  ) => {
    return setMunicipalitySandboxMode(municipalityId, false, options);
  };

  const declineMunicipalityGoLiveRequest = async (municipalityId: string, note?: string) => {
    if (!isSuperAdmin) {
      return { success: false, error: 'Only the Super Admin can review Go-Live requests.' };
    }
    const latestCfg = await fetchSandboxConfigPublic();
    const nowIso = new Date().toISOString();
    const updatedBy = currentUser?.name || 'Super Admin';
    const nextRequests = { ...(latestCfg.liveRequests || {}) };
    delete nextRequests[municipalityId];

    const nextDecisions: Record<string, LiveGoDecision> = {
      ...(latestCfg.liveDecisions || {}),
      [municipalityId]: {
        status: 'declined',
        decidedBy: updatedBy,
        decidedAt: nowIso,
        note:
          note?.trim() ||
          'Additional practice time in Sandbox is recommended before switching to Live.',
      },
    };

    const nextCfg: SandboxConfig = {
      ...latestCfg,
      liveRequests: nextRequests,
      liveDecisions: nextDecisions,
      updatedAt: nowIso,
      updatedBy,
    };

    const { error } = await upsertSandboxConfigRemote(nextCfg);
    if (error) return { success: false, error };
    applySandboxConfigLocally(nextCfg);
    return { success: true };
  };

  const updateRecommendedSandboxDays = async (days: number) => {
    if (!isSuperAdmin) {
      return { success: false, error: 'Only the Super Admin can update Sandbox guidelines.' };
    }
    const clamped = Math.max(0, Math.min(90, Math.floor(Number.isFinite(days) ? days : 14)));
    const latestCfg = await fetchSandboxConfigPublic();
    const nowIso = new Date().toISOString();
    const nextCfg: SandboxConfig = {
      ...latestCfg,
      recommendedSandboxDays: clamped,
      updatedAt: nowIso,
      updatedBy: currentUser?.name || 'Super Admin',
    };
    const { error } = await upsertSandboxConfigRemote(nextCfg);
    if (error) return { success: false, error };
    applySandboxConfigLocally(nextCfg);
    return { success: true };
  };

  const setMultipleDistrictsSandboxMode = async (
    districts: string[],
    enableSandbox: boolean,
    options?: { purgeOnEnd?: boolean }
  ) => {
    if (!isSuperAdmin) {
      return { success: false, error: 'Only the Super Admin can switch district sandbox mode.' };
    }

    const latestCfg = await fetchSandboxConfigPublic();
    const nowIso = new Date().toISOString();
    const updatedBy = currentUser?.name || 'Super Admin';
    const targetMunis = municipalities.filter((m) => districts.includes(m.district));
    const targetMuniIds = new Set(targetMunis.map((m) => m.id));

    const nextDistrictSet = new Set(latestCfg.sandboxDistricts || []);
    const nextLiveSet = new Set(latestCfg.liveMunicipalityIds || []);
    const nextSince = { ...(latestCfg.municipalitySandboxSince || {}) };
    const nextRequests = { ...(latestCfg.liveRequests || {}) };
    const nextDecisions = { ...(latestCfg.liveDecisions || {}) };

    for (const d of districts) {
      if (enableSandbox) {
        nextDistrictSet.delete(d); // Controlled per-municipality via nextLiveSet
      } else {
        nextDistrictSet.delete(d);
      }
    }

    for (const m of targetMunis) {
      if (enableSandbox) {
        nextLiveSet.delete(m.id);
        nextSince[m.id] = nowIso;
        delete nextRequests[m.id];
      } else {
        nextLiveSet.add(m.id);
        delete nextRequests[m.id];
        delete nextDecisions[m.id];
      }
    }

    const nextCfg: SandboxConfig = {
      ...latestCfg,
      sandboxDistricts: Array.from(nextDistrictSet),
      liveMunicipalityIds: Array.from(nextLiveSet),
      municipalitySandboxSince: nextSince,
      liveRequests: nextRequests,
      liveDecisions: nextDecisions,
      updatedAt: nowIso,
      updatedBy,
    };

    const { error: cfgErr } = await upsertSandboxConfigRemote(nextCfg);
    if (cfgErr) return { success: false, error: cfgErr };
    applySandboxConfigLocally(nextCfg);

    // Hard-delete sandbox couples, schedules & certificates when ending sandbox for those districts
    if (!enableSandbox && options?.purgeOnEnd !== false) {
      const coupleIds = allCouples
        .filter((c) => Boolean(c.isSandbox) && targetMuniIds.has(c.municipalityId))
        .map((c) => c.id);
      const sessionIds = allSessions
        .filter((s) => Boolean(s.isSandbox) && targetMuniIds.has(s.municipalityId))
        .map((s) => s.id);

      if (coupleIds.length > 0 || sessionIds.length > 0) {
        const purgeRes = await purgeSandboxRecordsRemote({ coupleIds, sessionIds });
        if (purgeRes.error) {
          return {
            success: false,
            deletedCouples: purgeRes.deletedCouples,
            deletedSessions: purgeRes.deletedSessions,
            error: `District switched to Live, but sandbox cleanup failed: ${purgeRes.error}`,
          };
        }
        const delCoupleSet = new Set(coupleIds);
        const delSessionSet = new Set(sessionIds);
        setAllCouples((prev) => prev.filter((c) => !delCoupleSet.has(c.id)));
        setAllSessions((prev) => prev.filter((s) => !delSessionSet.has(s.id)));
        return {
          success: true,
          deletedCouples: purgeRes.deletedCouples,
          deletedSessions: purgeRes.deletedSessions,
        };
      }
    }

    return { success: true, deletedCouples: 0, deletedSessions: 0 };
  };

  const setDistrictSandboxMode = async (
    district: string,
    enableSandbox: boolean,
    options?: { purgeOnEnd?: boolean }
  ) => {
    return setMultipleDistrictsSandboxMode([district], enableSandbox, options);
  };

  const scheduleAlertScopeMunis = useMemo(() => {
    if (!currentUser) return [];
    if (isMunicipalEncoder) {
      return municipalities.filter((m) => canOperateAsEncoderInMunicipality(m.id));
    }
    if (isMunicipalAssistant) {
      return visibleMunicipalities;
    }
    if (scopedMunicipalityId !== 'all') {
      return municipalities.filter((m) => m.id === scopedMunicipalityId);
    }
    return isSuperAdmin ? municipalities : visibleMunicipalities;
  }, [
    currentUser,
    isMunicipalEncoder,
    isMunicipalAssistant,
    isSuperAdmin,
    scopedMunicipalityId,
    municipalities,
    visibleMunicipalities,
    canOperateAsEncoderInMunicipality,
  ]);

  const missingUpcomingScheduleMunis = useMemo(() => {
    if (scheduleAlertScopeMunis.length === 0) return [];
    const todayIso = getLocalTodayIso(new Date(bannerNoticeClockMs));
    return scheduleAlertScopeMunis.filter(
      (m) => countUpcomingApprovedSessionsForMunicipality(m.id, sessions, todayIso) < 1
    );
  }, [scheduleAlertScopeMunis, bannerNoticeClockMs, sessions]);

  const { pendingScheduleApprovalCount, pendingScheduleTransferCount } = useMemo(() => {
    if (scheduleAlertScopeMunis.length === 0) {
      return { pendingScheduleApprovalCount: 0, pendingScheduleTransferCount: 0 };
    }
    const scopeIds = new Set(scheduleAlertScopeMunis.map((m) => m.id));
    let approvals = 0;
    let transfers = 0;
    for (const s of sessions) {
      if (s.status === 'Cancelled') continue;
      if (!scopeIds.has(s.municipalityId)) continue;
      if (s.pendingApproval) approvals += 1;
      if (s.pendingTransfer) transfers += 1;
    }
    return {
      pendingScheduleApprovalCount: approvals,
      pendingScheduleTransferCount: transfers,
    };
  }, [scheduleAlertScopeMunis, sessions]);

  const schedulesNavAlertCount =
    missingUpcomingScheduleMunis.length +
    pendingScheduleApprovalCount +
    pendingScheduleTransferCount;

  return (
    <IUPODContext.Provider
      value={{
        loading,
        syncing,
        dbError,
        lastSyncedAt,
        apiSecurityMode,
        idleLogoutNotice,
        clearIdleLogoutNotice,
        idleScreensaverActive,
        idleSecondsRemaining,
        wakeFromIdleScreensaver,
        previewScreensaverActive,
        openScreensaverPreview,
        closeScreensaverPreview,
        refreshAll,
        currentUser,
        hasSuperAdmin,
        superAdminRegistrationRequired,
        registerSuperAdmin,
        login,
        loginByScopeAndPassword,
        welcomeCueId,
        clearWelcomeCue,
        logout,
        isSuperAdmin,
        isProvinceManager,
        isDistrictSupervisor,
        isTempDistrictSupervisor,
        isEffectiveDistrictSupervisor,
        tempSupervisedDistricts,
        supervisedDistricts,
        vacantDistricts,
        isMunicipalEncoder,
        isMunicipalAssistant,
        isViewOnly,
        assignedDistrict,
        visibleMunicipalities,
        activeMunicipalityId: scopedMunicipalityId,
        setActiveMunicipalityId,
        activeMunicipality,
        canOperateAsEncoderInMunicipality,
        canAssignCounselorsInMunicipality,
        temporaryAssignments: isMunicipalAssistant ? [] : temporaryAssignments,
        counselorLendings: isMunicipalAssistant
          ? counselorLendings.filter(
              (l) => assistantAllowedMuniIdSet?.has(l.toMunicipalityId) ?? false
            )
          : counselorLendings,
        assignTemporaryEncoderMunicipality,
        assignSupervisorScope,
        assignTemporaryDistrictSupervisor,
        revertTemporaryAssignment,
        lendCounselorToMunicipality,
        recallLentCounselor,
        bannerNotices: exposedBannerNotices,
        activeBannerNoticesForUser,
        bannerNoticeClockMs,
        canManageBannerNotices,
        birthdayCelebrants,
        todayBirthdays,
        isOwnProfileComplete,
        missingOwnProfileFields,
        needsMandatoryProfileCompletion,
        updateOwnProfile,
        createBannerNotice,
        updateBannerNotice,
        expireBannerNoticeNow,
        deleteBannerNotice,
        calendarNotes: exposedCalendarNotes,
        canCreateCalendarNotes,
        canCreateOfficialActivities,
        canManageCalendarNote,
        saveCalendarNote,
        deleteCalendarNote,
        toggleCalendarNoteAttendance,
        missingUpcomingScheduleMunis,
        pendingScheduleApprovalCount,
        pendingScheduleTransferCount,
        schedulesNavAlertCount,
        municipalities: exposedMunicipalities,
        users: exposedUsers,
        counselors: exposedCounselors,
        couples: exposedCouples,
        sessions: exposedSessions,
        benchmarkCouples: assistantAllowedMuniIdSet ? exposedCouples : benchmarkCouples,
        benchmarkSessions: assistantAllowedMuniIdSet ? exposedSessions : benchmarkSessions,
        rawCouples: exposedRawCouples,
        rawSessions: exposedRawSessions,
        forms: exposedForms,
        activeForm,
        sandboxDistricts,
        liveMunicipalityIds,
        municipalitySandboxSince,
        liveRequests: exposedLiveRequests,
        liveDecisions: exposedLiveDecisions,
        recommendedSandboxDays,
        sandboxConfigUpdatedAt,
        sandboxConfigUpdatedBy,
        workspaceMode,
        setWorkspaceMode,
        isCurrentScopeLockedToSandbox,
        isEffectiveSandboxMode,
        isDistrictInSandbox,
        isMunicipalityInSandbox,
        getMunicipalitySandboxStartedAt,
        getMunicipalitySandboxDays,
        requestMunicipalityGoLive,
        cancelMunicipalityGoLiveRequest,
        setMunicipalitySandboxMode,
        approveMunicipalityGoLive,
        declineMunicipalityGoLiveRequest,
        updateRecommendedSandboxDays,
        setDistrictSandboxMode,
        setMultipleDistrictsSandboxMode,
        purgeSandboxData,
        superAdminIconUrl,
        publicDashboardConfig,
        updatePublicDashboardConfig,
        updateSuperAdminIcon,
        almanacVersion,
        almanacSyncedAt,
        saveAlmanacRepository,
        userThemeId,
        activeTheme,
        setUserThemeId,
        createMunicipality,
        updateMunicipality,
        removeMunicipality,
        createEncoderAccount,
        updateStaffAssignments,
        updateEncoderStatus,
        resetEncoderPassword,
        removeEncoderAccount,
        staffPasswords: isSuperAdmin
          ? (() => {
              const merged: Record<string, string> = { ...decryptedStaffPasswords };
              for (const u of users) {
                if (
                  u.role !== 'super_admin' &&
                  !merged[u.id] &&
                  u.passwordHash &&
                  !u.passwordHash.startsWith('sha256$')
                ) {
                  merged[u.id] = u.passwordHash;
                }
              }
              return merged;
            })()
          : {},
        isStaffVaultUnlocked: isSuperAdmin && isStaffVaultUnlocked,
        unlockStaffVault,
        assistantPasswords:
          isMunicipalEncoder && currentUser
            ? (() => {
                const directMuniIds = new Set(getUserAssignedMunicipalityIds(currentUser));
                const scoped: Record<string, string> = {};
                for (const u of users) {
                  if (u.role !== 'municipal_assistant') continue;
                  const covered = getUserAssignedMunicipalityIds(u).some((mId) =>
                    directMuniIds.has(mId)
                  );
                  if (!covered) continue;
                  if (decryptedAssistantPasswords[u.id]) {
                    scoped[u.id] = decryptedAssistantPasswords[u.id];
                  } else if (u.passwordHash && !u.passwordHash.startsWith('sha256$')) {
                    scoped[u.id] = u.passwordHash;
                  }
                }
                return scoped;
              })()
            : {},
        isAssistantVaultUnlocked: isMunicipalEncoder && isEncoderVaultUnlocked,
        unlockAssistantVault,
        saveFormTemplate,
        createCoupleCase,
        submitPartnerIntake,
        resolvePartnerDiscrepancy,
        unlockPart2ForCouple,
        regeneratePartnerPin,
        submitStaffPaperPart2,
        deleteCoupleCase,
        saveCounselor,
        removeCounselor,
        saveSession,
        removeSession,
        approvePendingSession,
        declinePendingSession,
        transferSessionDate,
        confirmSessionTransfer,
        declineSessionTransfer,
        assignCounselorToSession,
        removeCounselorFromSession,
        enrollCoupleInSession,
        unenrollCoupleFromSession,
        rescheduleCoupleSession,
        updateMunicipalityLogo,
        updateCertificateDesign,
        updateMunicipalityApplicantGuide,
        updateCoupleAttendance,
        updateCoupleCoreDetails,
        issueCoupleCertificate,
        updateCoupleCertificateCustomization,
        revokeCoupleCertificate,
        reinstateCoupleCertificate,
        markCertificatePrinted,
        amendAndReissueCoupleCertificates,
        consolidatedReportTemplate,
        saveConsolidatedReportTemplate: async (template: ConsolidatedReportTemplate) => {
          if (currentUser?.role !== 'super_admin') {
            return { success: false, error: 'Only Super Admin can update the Official Report Format.' };
          }
          const nextTemplate: ConsolidatedReportTemplate = {
            ...template,
            updatedAt: new Date().toISOString(),
            updatedBy: currentUser.name,
          };
          const res = await upsertReportTemplateRemote(nextTemplate);
          if (res.error) return { success: false, error: res.error };
          setConsolidatedReportTemplate(nextTemplate);
          return { success: true };
        },
        customReportLibrary,
        saveCustomReportLibrary: async (library: CustomReportLibraryConfig) => {
          if (currentUser?.role !== 'super_admin') {
            return { success: false, error: 'Only Super Admin can save Custom Report Formats.' };
          }
          const nextLib: CustomReportLibraryConfig = {
            ...library,
            updatedAt: new Date().toISOString(),
            updatedBy: currentUser.name,
          };
          const res = await upsertCustomReportLibraryRemote(nextLib);
          if (res.error) return { success: false, error: res.error };
          setCustomReportLibrary(nextLib);
          return { success: true };
        },
        crossLguReferrals,
        pendingCrossLguReferralCount,
        decideCrossLguResidency: async (
          referral: Pick<CrossLguResidentReferral, 'coupleId' | 'partnerRole' | 'homeMunicipalityId'>,
          status: CrossLguResidencyStatus,
          note?: string
        ) => {
          if (!currentUser) return { success: false, error: 'Not signed in.' };
          const allowed =
            currentUser.role === 'super_admin' ||
            (currentUser.role === 'municipal_encoder' &&
              canOperateAsEncoderInMunicipality(referral.homeMunicipalityId));
          if (!allowed) {
            return {
              success: false,
              error: 'Only the Municipal Encoder (or Super Admin) can approve or decline resident verifications.',
            };
          }
          const res = await saveCrossLguResidencyDecisionRemote({
            coupleId: referral.coupleId,
            partnerRole: referral.partnerRole,
            homeMunicipalityId: referral.homeMunicipalityId,
            status,
            note,
            actorName: currentUser.name,
            actorId: currentUser.id,
          });
          if (res.error) return { success: false, error: res.error };
          const nowIso = res.decision?.decidedAt || new Date().toISOString();
          const decisionId = `${referral.coupleId}:${referral.partnerRole}`;
          const savedDecision = res.decision || {
            id: decisionId,
            coupleId: referral.coupleId,
            partnerRole: referral.partnerRole,
            homeMunicipalityId: referral.homeMunicipalityId,
            status,
            decidedBy: currentUser.name,
            decidedById: currentUser.id,
            decidedAt: nowIso,
            ...(note?.trim() ? { note: note.trim() } : {}),
          };
          setCrossLguDecisionsConfig((prev) => ({
            decisions: {
              ...(prev?.decisions || {}),
              [decisionId]: savedDecision,
            },
            updatedAt: nowIso,
            updatedBy: currentUser.name,
          }));
          setRemoteCrossLguReferrals((prev) =>
            prev
              ? prev.map((r) =>
                  r.id === decisionId
                    ? {
                        ...r,
                        decisionStatus: savedDecision.status,
                        decidedBy: savedDecision.decidedBy,
                        decidedAt: savedDecision.decidedAt,
                        decisionNote: savedDecision.note,
                      }
                    : r
                )
              : prev
          );
          return { success: true };
        },
      }}
    >
      {children}
    </IUPODContext.Provider>
  );
};

export const useIUPOD = () => {
  const ctx = useContext(IUPODContext);
  if (!ctx) throw new Error('useIUPOD must be used inside IUPODProvider');
  return ctx;
};
