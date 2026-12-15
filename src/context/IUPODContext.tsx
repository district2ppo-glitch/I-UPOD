import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  CertificateDesign,
  Counselor,
  CoupleRecord,
  FormQuestionField,
  FormTemplate,
  Municipality,
  PartnerResolution,
  PMOCSession,
  User,
  UserRole,
} from '../types';
import {
  DEFAULT_CERTIFICATE_DESIGN,
  deleteCounselorRemote,
  deleteCoupleRemote,
  deleteMunicipalityRemote,
  deleteSessionRemote,
  deleteUserRemote,
  fetchAllStateFromSupabase,
  submitPart2AnswersRemote,
  submitPartnerAnswersRemote,
  upsertAppBrandingRemote,
  upsertCounselorRemote,
  upsertCoupleRemote,
  upsertFormTemplateRemote,
  upsertMunicipalityRemote,
  upsertSessionRemote,
  upsertUserRemote,
} from '../lib/supabaseService';
import {
  evaluatePartnerDiscrepancies,
  generateSecurePin,
  hashPassword,
  verifyPassword,
} from '../utils/pmocUtils';
import {
  AppThemePreset,
  getDefaultThemeIdForRole,
  getThemeById,
} from '../data/themes';

interface IUPODContextValue {
  loading: boolean;
  syncing: boolean;
  dbError: string | null;
  lastSyncedAt: string | null;
  refreshAll: () => Promise<void>;

  currentUser: User | null;
  hasSuperAdmin: boolean;
  registerSuperAdmin: (input: {
    name: string;
    email: string;
    designation: string;
    password: string;
  }) => Promise<{ success: boolean; error?: string }>;
  login: (identifier: string, password: string) => Promise<{ success: boolean; error?: string }>;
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
  isMunicipalEncoder: boolean;
  isMunicipalAssistant: boolean;
  isViewOnly: boolean;
  assignedDistrict: string | null;
  visibleMunicipalities: Municipality[];
  activeMunicipalityId: string;
  setActiveMunicipalityId: (id: string) => void;
  activeMunicipality: Municipality | null;

  municipalities: Municipality[];
  users: User[];
  counselors: Counselor[];
  couples: CoupleRecord[];
  sessions: PMOCSession[];
  forms: FormTemplate[];
  activeForm: FormTemplate;
  superAdminIconUrl: string | undefined;
  updateSuperAdminIcon: (iconUrl: string | undefined) => Promise<{ success: boolean; error?: string }>;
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
    municipalityId: string;
    designation?: string;
    contactNumber?: string;
  }) => Promise<{ success: boolean; user?: User; error?: string }>;
  updateEncoderStatus: (userId: string, status: 'Active' | 'Suspended') => Promise<void>;
  resetEncoderPassword: (userId: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
  removeEncoderAccount: (userId: string) => Promise<void>;

  // Form Builder actions
  saveFormTemplate: (form: FormTemplate) => Promise<{ success: boolean; error?: string }>;

  // Couple & Dual-Party Resolution actions
  createCoupleCase: (input: {
    municipalityId: string;
    groomLabel?: string;
    brideLabel?: string;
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
  ) => Promise<{ success: boolean; error?: string }>;
  removeSession: (id: string) => Promise<void>;
  enrollCoupleInSession: (sessionId: string, coupleId: string) => Promise<void>;
  unenrollCoupleFromSession: (sessionId: string, coupleId: string) => Promise<void>;

  // Certificate & Logo actions
  updateMunicipalityLogo: (municipalityId: string, logoUrl: string | undefined) => Promise<{ success: boolean; error?: string }>;
  updateCertificateDesign: (municipalityId: string, design: CertificateDesign) => Promise<{ success: boolean; error?: string }>;
  issueCoupleCertificate: (coupleId: string) => Promise<{ success: boolean; error?: string }>;
}

const IUPODContext = createContext<IUPODContextValue | undefined>(undefined);

export const IUPODProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [welcomeCueId, setWelcomeCueId] = useState<number>(0);
  const clearWelcomeCue = useCallback(() => setWelcomeCueId(0), []);
  const [activeMunicipalityId, setActiveMunicipalityId] = useState<string>('all');

  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [counselors, setCounselors] = useState<Counselor[]>([]);
  const [couples, setCouples] = useState<CoupleRecord[]>([]);
  const [sessions, setSessions] = useState<PMOCSession[]>([]);
  const [forms, setForms] = useState<FormTemplate[]>([]);
  const [superAdminIconUrl, setSuperAdminIconUrl] = useState<string | undefined>(undefined);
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

  const refreshAll = useCallback(async () => {
    setSyncing(true);
    setDbError(null);
    const res = await fetchAllStateFromSupabase();
    if (res.success && res.data) {
      setMunicipalities(res.data.municipalities);
      setUsers(res.data.users);
      setCounselors(res.data.counselors);
      setCouples(res.data.couples);
      setSessions(res.data.sessions);
      setForms(res.data.forms);
      setSuperAdminIconUrl(res.data.superAdminIconUrl);
      setLastSyncedAt(new Date().toLocaleTimeString());
    } else {
      setDbError(res.error || 'Could not reach Supabase database.');
    }
    setSyncing(false);
    setLoading(false);
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const hasSuperAdmin = useMemo(
    () => users.some((u) => u.role === 'super_admin'),
    [users]
  );

  const isSuperAdmin = currentUser?.role === 'super_admin';
  const isProvinceManager = currentUser?.role === 'province_manager';
  const isDistrictSupervisor = currentUser?.role === 'district_supervisor';
  const isMunicipalEncoder = currentUser?.role === 'municipal_encoder';
  const isMunicipalAssistant = currentUser?.role === 'municipal_assistant';
  const isViewOnly = isProvinceManager || isDistrictSupervisor;
  const assignedDistrict = isDistrictSupervisor ? currentUser?.municipalityId || null : null;

  const visibleMunicipalities = useMemo(() => {
    if (isDistrictSupervisor && assignedDistrict) {
      return municipalities.filter((m) => m.district === assignedDistrict);
    }
    if ((isMunicipalEncoder || isMunicipalAssistant) && currentUser) {
      return municipalities.filter((m) => m.id === currentUser.municipalityId);
    }
    return municipalities;
  }, [municipalities, isDistrictSupervisor, assignedDistrict, isMunicipalEncoder, isMunicipalAssistant, currentUser]);

  // Enforce strict scope isolation
  const scopedMunicipalityId = useMemo(() => {
    if (!currentUser) return 'all';
    if (currentUser.role === 'municipal_encoder' || currentUser.role === 'municipal_assistant') {
      return currentUser.municipalityId;
    }
    if (currentUser.role === 'district_supervisor') {
      if (
        activeMunicipalityId !== 'all' &&
        visibleMunicipalities.some((m) => m.id === activeMunicipalityId)
      ) {
        return activeMunicipalityId;
      }
      return 'all';
    }
    return activeMunicipalityId;
  }, [currentUser, activeMunicipalityId, visibleMunicipalities]);

  const activeMunicipality = useMemo(
    () => municipalities.find((m) => m.id === scopedMunicipalityId) || null,
    [municipalities, scopedMunicipalityId]
  );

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
    return { success: true };
  };

  const login = async (identifier: string, password: string) => {
    const cleanId = identifier.trim().toLowerCase();
    const target = users.find(
      (u) =>
        u.email.toLowerCase() === cleanId ||
        u.username.toLowerCase() === cleanId
    );
    if (!target) {
      return { success: false, error: 'No account found with that email or username.' };
    }
    if (target.status === 'Suspended') {
      return { success: false, error: 'This account is currently set to Inactive.' };
    }
    const valid = await verifyPassword(password, target.passwordHash);
    if (!valid) {
      return { success: false, error: 'Incorrect password.' };
    }
    setCurrentUser(target);
    setWelcomeCueId((n) => n + 1);
    if (target.role === 'municipal_encoder' || target.role === 'municipal_assistant') {
      setActiveMunicipalityId(target.municipalityId);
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

    const candidates = users.filter((u) => {
      if (params.scopeType === 'super_admin') {
        return u.role === 'super_admin';
      }
      if (params.scopeType === 'province') {
        return u.role === 'province_manager';
      }
      if (params.scopeType === 'district') {
        return u.role === 'district_supervisor' && u.municipalityId === params.scopeId;
      }
      if (params.scopeType === 'any_staff') {
        return u.role !== 'super_admin';
      }
      return (
        (u.role === 'municipal_encoder' || u.role === 'municipal_assistant') &&
        u.municipalityId === params.scopeId
      );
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
            ? `No District Supervisor account assigned to ${params.scopeId} yet.`
            : params.scopeType === 'any_staff'
            ? 'No staff accounts have been assigned yet.'
            : 'No Encoder or Assistant account has been assigned to this municipality yet.',
      };
    }

    // Check active accounts first so password variation determines exact role & reading scope
    for (const candidate of candidates) {
      if (candidate.status !== 'Active') continue;
      const valid = await verifyPassword(cleanPass, candidate.passwordHash);
      if (valid) {
        if (params.onSuccessBeforeEnter) {
          await params.onSuccessBeforeEnter();
        }
        setCurrentUser(candidate);
        setWelcomeCueId((n) => n + 1);
        if (candidate.role === 'municipal_encoder' || candidate.role === 'municipal_assistant') {
          setActiveMunicipalityId(candidate.municipalityId);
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
    setWelcomeCueId(0);
    setCurrentUser(null);
    setActiveMunicipalityId('all');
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
    return { success: true };
  };

  const updateSuperAdminIcon = async (iconUrl: string | undefined) => {
    if (!isSuperAdmin) return { success: false, error: 'Super Admin access required.' };
    const { error } = await upsertAppBrandingRemote({ superAdminIconUrl: iconUrl });
    if (error) return { success: false, error };
    setSuperAdminIconUrl(iconUrl);
    return { success: true };
  };

  const hasPasswordCollisionInScope = async (params: {
    role: UserRole;
    municipalityId: string;
    password: string;
    excludeUserId?: string;
  }) => {
    const peers = users.filter((u) => {
      if (u.id === params.excludeUserId) return false;
      if (params.role === 'province_manager') {
        return u.role === 'province_manager';
      }
      if (params.role === 'district_supervisor') {
        return u.role === 'district_supervisor' && u.municipalityId === params.municipalityId;
      }
      if (params.role === 'municipal_encoder' || params.role === 'municipal_assistant') {
        return (
          (u.role === 'municipal_encoder' || u.role === 'municipal_assistant') &&
          u.municipalityId === params.municipalityId
        );
      }
      return false;
    });

    for (const peer of peers) {
      if (await verifyPassword(params.password, peer.passwordHash)) {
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
    municipalityId: string;
    designation?: string;
    contactNumber?: string;
  }) => {
    const targetRole: UserRole = input.role || 'municipal_encoder';
    const encoderAddingOwnAssistant =
      isMunicipalEncoder &&
      currentUser &&
      targetRole === 'municipal_assistant' &&
      input.municipalityId === currentUser.municipalityId;

    if (targetRole === 'municipal_assistant') {
      if (!encoderAddingOwnAssistant) {
        return {
          success: false,
          error:
            'Assistant Encoders are sub-accounts created inside their Municipal Encoder account.',
        };
      }
    } else if (!isSuperAdmin) {
      return { success: false, error: 'Unauthorized to provision this account.' };
    }
    if (!input.name.trim()) {
      return { success: false, error: 'Full name or label is required.' };
    }
    if (
      (targetRole === 'municipal_encoder' || targetRole === 'municipal_assistant') &&
      (!input.municipalityId || input.municipalityId === 'all')
    ) {
      return { success: false, error: 'Assign a specific municipality to this account.' };
    }
    if (targetRole === 'district_supervisor' && !input.municipalityId.includes('District')) {
      return { success: false, error: 'Select a Congressional District for this supervisor.' };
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

    const scopeValue =
      targetRole === 'province_manager' ? 'all' : input.municipalityId;

    if (
      await hasPasswordCollisionInScope({
        role: targetRole,
        municipalityId: scopeValue,
        password: input.password,
      })
    ) {
      return {
        success: false,
        error:
          'This password matches another staff account in the same jurisdiction. Use a distinct password variation so sign-in selects the exact role.',
      };
    }

    const defaultDesignation =
      targetRole === 'province_manager'
        ? 'Province-Wide PMOC Manager (View-Only)'
        : targetRole === 'district_supervisor'
        ? 'District PMOC Supervisor (View-Only)'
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
      municipalityId: scopeValue,
      designation: input.designation?.trim() || defaultDesignation,
      contactNumber: input.contactNumber?.trim(),
      passwordHash,
      status: 'Active',
      createdAt: new Date().toISOString(),
    };

    const { error } = await upsertUserRemote(encoder);
    if (error) return { success: false, error };

    setUsers((prev) => [...prev, encoder]);
    return { success: true, user: encoder };
  };

  const updateEncoderStatus = async (userId: string, status: 'Active' | 'Suspended') => {
    const target = users.find((u) => u.id === userId);
    if (!target || target.role === 'super_admin') return;
    const encoderManagingOwnAssistant =
      isMunicipalEncoder &&
      currentUser &&
      target.role === 'municipal_assistant' &&
      target.municipalityId === currentUser.municipalityId;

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

    const encoderUpdatingOwnAssistant =
      isMunicipalEncoder &&
      currentUser &&
      target.role === 'municipal_assistant' &&
      target.municipalityId === currentUser.municipalityId;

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
        municipalityId: target.municipalityId,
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
    return { success: true };
  };

  const removeEncoderAccount = async (userId: string) => {
    if (!isSuperAdmin) return;
    const target = users.find((u) => u.id === userId);
    if (!target || target.role === 'super_admin') return;
    const { error } = await deleteUserRemote(userId);
    if (!error) {
      setUsers((prev) => prev.filter((u) => u.id !== userId));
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
    targetWeddingDate?: string;
  }) => {
    if (isViewOnly) return { success: false, error: 'View-only access cannot register new couples.' };
    const muni = municipalities.find((m) => m.id === input.municipalityId);
    const prefix = muni
      ? muni.name.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase()
      : 'ILO';
    const randSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const regNo = `UPOD-${prefix}-${randSuffix}`;

    const now = new Date().toISOString();
    const newCouple: CoupleRecord = {
      id: `cpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      registrationNo: regNo,
      municipalityId: input.municipalityId,
      groomLabel: input.groomLabel?.trim() || 'Groom (Awaiting Phone Input)',
      brideLabel: input.brideLabel?.trim() || 'Bride (Awaiting Phone Input)',
      targetWeddingDate: input.targetWeddingDate || undefined,
      status: 'Pending Partner Input',
      intake: {
        groomName: input.groomLabel?.trim() || '',
        brideName: input.brideLabel?.trim() || '',
        groomAnswers: {},
        brideAnswers: {},
        resolutions: {},
      },
      createdAt: now,
      updatedAt: now,
    };

    const { error } = await upsertCoupleRemote(newCouple);
    if (error) return { success: false, error };
    setCouples((prev) => [newCouple, ...prev]);
    return { success: true, couple: newCouple };
  };

  const submitPartnerIntake = async (params: {
    coupleId: string;
    party: 'groom' | 'bride';
    partnerName: string;
    partnerAge?: number;
    answers: Record<string, any>;
  }) => {
    const target = couples.find((c) => c.id === params.coupleId);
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

    setCouples((prev) => prev.map((c) => (c.id === res.couple!.id ? res.couple! : c)));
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
    const target = couples.find((c) => c.id === params.coupleId);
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

    setCouples((prev) => prev.map((c) => (c.id === updatedCouple.id ? updatedCouple : c)));
    return { success: true };
  };

  const unlockPart2ForCouple = async (coupleId: string) => {
    if (isViewOnly) return { success: false, error: 'View-only access cannot unlock PINs.' };
    const target = couples.find((c) => c.id === coupleId);
    if (!target) return { success: false, error: 'Couple record not found.' };

    const groomPin = target.intake.part2GroomSubmittedAt
      ? undefined
      : target.intake.part2GroomPin || generateSecurePin();
    const bridePin = target.intake.part2BrideSubmittedAt
      ? undefined
      : target.intake.part2BridePin || generateSecurePin(groomPin);

    const now = new Date().toISOString();
    const updatedCouple: CoupleRecord = {
      ...target,
      intake: {
        ...target.intake,
        part2Unlocked: true,
        part2UnlockedAt: target.intake.part2UnlockedAt || now,
        part2UnlockedBy: currentUser?.name || 'Municipal Staff',
        part2GroomPin: groomPin,
        part2BridePin: bridePin,
      },
      updatedAt: now,
    };

    const { error } = await upsertCoupleRemote(updatedCouple);
    if (error) return { success: false, error };
    setCouples((prev) => prev.map((c) => (c.id === updatedCouple.id ? updatedCouple : c)));
    return { success: true };
  };

  const regeneratePartnerPin = async (coupleId: string, party: 'groom' | 'bride') => {
    if (isViewOnly) return { success: false, error: 'View-only access cannot regenerate PINs.' };
    const target = couples.find((c) => c.id === coupleId);
    if (!target) return { success: false, error: 'Couple record not found.' };

    const otherPin =
      party === 'groom' ? target.intake.part2BridePin : target.intake.part2GroomPin;
    const newPin = generateSecurePin(otherPin);
    const now = new Date().toISOString();

    const updatedCouple: CoupleRecord = {
      ...target,
      intake: {
        ...target.intake,
        part2Unlocked: true,
        part2UnlockedAt: target.intake.part2UnlockedAt || now,
        part2UnlockedBy: currentUser?.name || 'Municipal Staff',
        part2GroomPin: party === 'groom' ? newPin : target.intake.part2GroomPin,
        part2BridePin: party === 'bride' ? newPin : target.intake.part2BridePin,
      },
      updatedAt: now,
    };

    const { error } = await upsertCoupleRemote(updatedCouple);
    if (error) return { success: false, error };
    setCouples((prev) => prev.map((c) => (c.id === updatedCouple.id ? updatedCouple : c)));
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
    setCouples((prev) => prev.map((c) => (c.id === finalCouple.id ? finalCouple : c)));
    return { success: true };
  };

  const deleteCoupleCase = async (id: string) => {
    if (isViewOnly || isMunicipalAssistant) return;
    const { error } = await deleteCoupleRemote(id);
    if (!error) {
      setCouples((prev) => prev.filter((c) => c.id !== id));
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
      contact: input.contact.trim(),
      email: input.email.trim(),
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
  ) => {
    if (isViewOnly || isMunicipalAssistant) {
      return { success: false, error: 'Only Municipal Encoder or Super Admin can create or edit schedules.' };
    }
    const muni = municipalities.find((m) => m.id === input.municipalityId);
    const prefix = muni
      ? muni.name.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase()
      : 'ILO';
    const isEdit = Boolean(input.id);

    const record: PMOCSession = {
      id: input.id || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sessionCode:
        input.sessionCode ||
        `SCH-${prefix}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
      municipalityId: input.municipalityId,
      date: input.date,
      startTime: input.startTime,
      endTime: input.endTime,
      venue: input.venue.trim(),
      track: input.track,
      leadCounselorId: input.leadCounselorId,
      coCounselorIds: input.coCounselorIds || [],
      maxCapacity: input.maxCapacity,
      enrolledCoupleIds: input.enrolledCoupleIds || [],
      status: input.status,
      notes: input.notes?.trim(),
    };

    const { error } = await upsertSessionRemote(record);
    if (error) return { success: false, error };

    setSessions((prev) =>
      isEdit ? prev.map((s) => (s.id === record.id ? record : s)) : [record, ...prev]
    );
    return { success: true };
  };

  const removeSession = async (id: string) => {
    if (isViewOnly || isMunicipalAssistant) return;
    const { error } = await deleteSessionRemote(id);
    if (!error) {
      setSessions((prev) => prev.filter((s) => s.id !== id));
    }
  };

  const enrollCoupleInSession = async (sessionId: string, coupleId: string) => {
    if (isViewOnly) return;
    const session = sessions.find((s) => s.id === sessionId);
    const couple = couples.find((c) => c.id === coupleId);
    if (!session || !couple) return;
    if (session.enrolledCoupleIds.includes(coupleId)) return;

    const updatedSession: PMOCSession = {
      ...session,
      enrolledCoupleIds: [...session.enrolledCoupleIds, coupleId],
    };
    const updatedCouple: CoupleRecord = {
      ...couple,
      scheduledSessionId: sessionId,
      status: 'Scheduled',
      updatedAt: new Date().toISOString(),
    };

    await Promise.all([
      upsertSessionRemote(updatedSession),
      upsertCoupleRemote(updatedCouple),
    ]);

    setSessions((prev) => prev.map((s) => (s.id === sessionId ? updatedSession : s)));
    setCouples((prev) => prev.map((c) => (c.id === coupleId ? updatedCouple : c)));
  };

  const unenrollCoupleFromSession = async (sessionId: string, coupleId: string) => {
    if (isViewOnly) return;
    const session = sessions.find((s) => s.id === sessionId);
    const couple = couples.find((c) => c.id === coupleId);
    if (!session || !couple) return;

    const updatedSession: PMOCSession = {
      ...session,
      enrolledCoupleIds: session.enrolledCoupleIds.filter((id) => id !== coupleId),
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

    setSessions((prev) => prev.map((s) => (s.id === sessionId ? updatedSession : s)));
    setCouples((prev) => prev.map((c) => (c.id === coupleId ? updatedCouple : c)));
  };

  const updateMunicipalityLogo = async (municipalityId: string, logoUrl: string | undefined) => {
    return updateMunicipality(municipalityId, { logoUrl });
  };

  const updateCertificateDesign = async (municipalityId: string, design: CertificateDesign) => {
    return updateMunicipality(municipalityId, { certificateDesign: design });
  };

  const issueCoupleCertificate = async (coupleId: string) => {
    if (isViewOnly || isMunicipalAssistant) {
      return { success: false, error: 'Only Municipal Encoder or Super Admin can issue certificates.' };
    }
    const couple = couples.find((c) => c.id === coupleId);
    if (!couple) return { success: false, error: 'Couple not found.' };
    const muni = municipalities.find((m) => m.id === couple.municipalityId);
    const code = muni
      ? muni.name.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase()
      : 'ILO';
    const controlNumber = `CERT-${code}-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const verificationHash = `UPOD-${code}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    const updated: CoupleRecord = {
      ...couple,
      status: 'Certificate Issued',
      certificate: {
        controlNumber,
        issuedAt: new Date().toISOString(),
        issuedBy: currentUser?.name || 'Authorized Officer',
        verificationHash,
      },
      updatedAt: new Date().toISOString(),
    };

    const { error } = await upsertCoupleRemote(updated);
    if (error) return { success: false, error };
    setCouples((prev) => prev.map((c) => (c.id === coupleId ? updated : c)));
    return { success: true };
  };

  return (
    <IUPODContext.Provider
      value={{
        loading,
        syncing,
        dbError,
        lastSyncedAt,
        refreshAll,
        currentUser,
        hasSuperAdmin,
        registerSuperAdmin,
        login,
        loginByScopeAndPassword,
        welcomeCueId,
        clearWelcomeCue,
        logout,
        isSuperAdmin,
        isProvinceManager,
        isDistrictSupervisor,
        isMunicipalEncoder,
        isMunicipalAssistant,
        isViewOnly,
        assignedDistrict,
        visibleMunicipalities,
        activeMunicipalityId: scopedMunicipalityId,
        setActiveMunicipalityId,
        activeMunicipality,
        municipalities,
        users,
        counselors,
        couples,
        sessions,
        forms,
        activeForm,
        superAdminIconUrl,
        updateSuperAdminIcon,
        userThemeId,
        activeTheme,
        setUserThemeId,
        createMunicipality,
        updateMunicipality,
        removeMunicipality,
        createEncoderAccount,
        updateEncoderStatus,
        resetEncoderPassword,
        removeEncoderAccount,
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
        enrollCoupleInSession,
        unenrollCoupleFromSession,
        updateMunicipalityLogo,
        updateCertificateDesign,
        issueCoupleCertificate,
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
