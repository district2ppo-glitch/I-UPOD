import React, { Suspense, lazy, useMemo, useRef, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { IupodOfficialLogo } from './IupodOfficialLogo';
import { ILOILO_MUNICIPALITY_CATALOG } from '../data/iloiloPresets';
import { ILOILO_DISTRICT_LIST } from './IloiloDistrictMap';
import { checkSupabaseHealth, SupabaseHealthResult } from '../lib/supabase';
import { getDefaultApplicantGuide } from '../lib/supabaseService';
import { isMunicipalityResidencyRequired } from '../utils/residencyPolicy';
import { getBarangaysForIloiloMunicipality } from '../data/phAddressData';
import { resolveIloiloBarangayUrbanRural } from '../utils/urbanRuralUtils';
import { Municipality, User, UserRole } from '../types';
import { isSafeImageUrl, readAndCompressLogoFile } from '../utils/pmocUtils';
import { formatBirthdayMonthDay, isStaffProfileComplete } from '../utils/birthdayUtils';
import { DateInputMmDdYyyy } from './DateInputMmDdYyyy';
import { StickyTabHeader } from './StickyTabHeader';
import {
  ALL_PROVINCE_SCOPE,
  formatStaffScopeSummary,
  getUserAssignedDistricts,
  getUserAssignedMunicipalityIds,
  isUserUnassigned,
  parseStaffScopes,
  userCanSignInAtDistrict,
  userCanSignInAtProvince,
  userDirectlyAssignedToMunicipality,
  userHasProvinceWideScope,
} from '../utils/staffScopeUtils';
import { DistrictSandboxControlPanel } from './DistrictSandboxControlPanel';

const StaffAssignmentsConsole = lazy(() =>
  import('./StaffAssignmentsConsole').then((m) => ({ default: m.StaffAssignmentsConsole }))
);
const FormReviewPreviewModal = lazy(() =>
  import('./FormReviewPreviewModal').then((m) => ({ default: m.FormReviewPreviewModal }))
);
const BarangayUrbanRuralEditorModal = lazy(() =>
  import('./BarangayUrbanRuralEditorModal').then((m) => ({
    default: m.BarangayUrbanRuralEditorModal,
  }))
);
import {
  Building2,
  UserPlus,
  Trash2,
  KeyRound,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Plus,
  ImagePlus,
  Eye,
  EyeOff,
  Search,
  BarChart3,
  ShieldCheck,
  Users,
  CornerDownRight,
  MapPin,
  X,
  Compass,
  SlidersHorizontal,
  Copy,
  Check,
  Lock,
  Loader2,
  FlaskConical,
  Cake,
  Globe,
  ExternalLink,
} from 'lucide-react';

export type AdminSectionTab =
  | 'staff'
  | 'assignments'
  | 'municipalities'
  | 'districts'
  | 'sandbox'
  | 'system';

const DISTRICTS_ONLY = ILOILO_DISTRICT_LIST.filter((d) => d !== 'All Districts');

function getDistrictRank(districtName: string): number {
  const idx = DISTRICTS_ONLY.indexOf(districtName as (typeof DISTRICTS_ONLY)[number]);
  return idx >= 0 ? idx : DISTRICTS_ONLY.length;
}

function compareMunicipalitiesByDistrictAndName(a: Municipality, b: Municipality): number {
  const rankDiff = getDistrictRank(a.district) - getDistrictRank(b.district);
  if (rankDiff !== 0) return rankDiff;
  const distDiff = a.district.localeCompare(b.district);
  if (distDiff !== 0) return distDiff;
  return a.name.localeCompare(b.name);
}

const ROLE_PRIORITY_PROVINCE: Record<UserRole, number> = {
  super_admin: 0,
  province_manager: 1,
  district_supervisor: 2,
  municipal_encoder: 3,
  municipal_assistant: 4,
};

const ROLE_PRIORITY_DISTRICT: Record<UserRole, number> = {
  super_admin: 0,
  district_supervisor: 1,
  province_manager: 2,
  municipal_encoder: 3,
  municipal_assistant: 4,
};

const ROLE_PRIORITY_MUNICIPALITY: Record<UserRole, number> = {
  super_admin: 0,
  municipal_encoder: 1,
  province_manager: 2,
  district_supervisor: 3,
  municipal_assistant: 4,
};

function sortByRoleAndName(list: User[], priority: Record<UserRole, number>): User[] {
  return [...list].sort((a, b) => {
    const roleDiff = (priority[a.role] ?? 9) - (priority[b.role] ?? 9);
    if (roleDiff !== 0) return roleDiff;
    return a.name.localeCompare(b.name);
  });
}

interface StaffHierarchyRow {
  user: User;
  tier: 'province' | 'district' | 'municipality' | 'unassigned';
  primaryMunicipalityName?: string;
  isAssistantNested: boolean;
}

interface StaffHierarchySection {
  key: string;
  title: string;
  subtitle: string;
  accent: 'province' | 'district' | 'unassigned';
  rows: StaffHierarchyRow[];
}

function getRoleShortBadge(role: UserRole): string {
  if (role === 'province_manager') return 'Manager';
  if (role === 'district_supervisor') return 'Supervisor';
  if (role === 'municipal_assistant') return 'Assistant';
  return 'Encoder';
}

function getRoleFullLabel(role: UserRole): string {
  if (role === 'province_manager') return 'Province Manager';
  if (role === 'district_supervisor') return 'District Supervisor';
  if (role === 'municipal_assistant') return 'Assistant Encoder';
  return 'Municipal Encoder';
}

interface SuperAdminConsoleProps {
  initialTab?: AdminSectionTab;
}

export const SuperAdminConsole: React.FC<SuperAdminConsoleProps> = ({ initialTab }) => {
  const {
    isSuperAdmin,
    municipalities,
    forms,
    users,
    liveRequests,
    temporaryAssignments,
    counselorLendings,
    isMunicipalityInSandbox,
    superAdminIconUrl,
    updateSuperAdminIcon,
    publicDashboardConfig,
    updatePublicDashboardConfig,
    createMunicipality,
    updateMunicipalityApplicantGuide,
    removeMunicipality,
    createEncoderAccount,
    updateStaffAssignments,
    updateEncoderStatus,
    resetEncoderPassword,
    removeEncoderAccount,
    staffPasswords,
    isStaffVaultUnlocked,
    unlockStaffVault,
  } = useIUPOD();

  // Active sub-section tab for effortless navigation
  const [activeTab, setActiveTab] = useState<AdminSectionTab>(initialTab || 'staff');

  React.useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Collapsible creation drawers
  const [showAddStaffForm, setShowAddStaffForm] = useState(false);
  const [showAddMuniForm, setShowAddMuniForm] = useState(false);

  // Branding & System state
  const [iconBusy, setIconBusy] = useState(false);
  const [togglingResidencyMuniId, setTogglingResidencyMuniId] = useState<string | null>(null);
  const [health, setHealth] = useState<SupabaseHealthResult | null>(null);
  const [checkingDb, setCheckingDb] = useState(false);
  const [applicantJourneyPreviewOpen, setApplicantJourneyPreviewOpen] = useState(false);
  const [publicDashBusy, setPublicDashBusy] = useState(false);
  const [copiedPublicUrl, setCopiedPublicUrl] = useState(false);

  const previewTargetForm = useMemo(() => {
    return (
      forms.find((f) => f.municipalityId === 'all') ||
      forms[0] || {
        id: 'preview_fallback_form',
        municipalityId: 'all',
        title: 'Official PMOC Pre-Marriage Questionnaire',
        description: 'Standard Province of Iloilo PMOC Intake Form',
        fields: [],
        updatedAt: new Date().toISOString(),
      }
    );
  }, [forms]);

  // Municipality creation & filters
  const [selectedCatalogName, setSelectedCatalogName] = useState(
    ILOILO_MUNICIPALITY_CATALOG[0].name
  );
  const [customMuniName, setCustomMuniName] = useState('');
  const [district, setDistrict] = useState('2nd Congressional District');
  const [hallAddress, setHallAddress] = useState('');
  const [contactNum, setContactNum] = useState('');
  const [muniBusy, setMuniBusy] = useState(false);
  const [muniSearch, setMuniSearch] = useState('');
  const [muniDistrictFilter, setMuniDistrictFilter] = useState<string>('all');
  const [showUncoveredOnly, setShowUncoveredOnly] = useState(false);

  // Quick-assign staff pickers inside municipality cards or district cards
  const [assignPickerMuniId, setAssignPickerMuniId] = useState<string | null>(null);
  const [muniPickerSearch, setMuniPickerSearch] = useState('');
  const [assignPickerDistrict, setAssignPickerDistrict] = useState<string | null>(null);
  const [districtPickerSearch, setDistrictPickerSearch] = useState('');
  const [quickAssignBusyId, setQuickAssignBusyId] = useState<string | null>(null);

  // Independent Staff creation state
  const [staffRole, setStaffRole] = useState<UserRole>('municipal_encoder');
  const [encName, setEncName] = useState('');
  const [encDesignation, setEncDesignation] = useState('');
  const [encBirthday, setEncBirthday] = useState('');
  const [encPassword, setEncPassword] = useState('');
  const [showEncPassword, setShowEncPassword] = useState(false);
  const [initialScopes, setInitialScopes] = useState<string[]>([]);
  const [encBusy, setEncBusy] = useState(false);

  // Inline multi-assignment editor & password reset per staff row
  const [editingAssignUserId, setEditingAssignUserId] = useState<string | null>(null);
  const [draftScopes, setDraftScopes] = useState<string[]>([]);
  const [savingAssign, setSavingAssign] = useState(false);

  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [newPassValue, setNewPassValue] = useState('');
  const [showResetPass, setShowResetPass] = useState(false);
  const [showPasswords, setShowPasswords] = useState(true);
  const [copiedPasswordId, setCopiedPasswordId] = useState<string | null>(null);
  const [vaultUnlockInput, setVaultUnlockInput] = useState('');
  const [vaultUnlockBusy, setVaultUnlockBusy] = useState(false);
  const [roleFilter, setRoleFilter] = useState<'all' | 'unassigned' | UserRole>('all');
  const [staffSearch, setStaffSearch] = useState('');
  const staffNameInputRef = useRef<HTMLInputElement | null>(null);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [urbanRuralMuniId, setUrbanRuralMuniId] = useState<string | null>(null);

  const urbanRuralTargetMuni = useMemo(
    () => (urbanRuralMuniId ? municipalities.find((m) => m.id === urbanRuralMuniId) || null : null),
    [urbanRuralMuniId, municipalities]
  );

  const staffAccounts = useMemo(
    () => users.filter((u) => u.role !== 'super_admin'),
    [users]
  );

  const roleCounts = useMemo(
    () => ({
      super_admin: 0,
      unassigned: staffAccounts.filter((u) => isUserUnassigned(u)).length,
      municipal_encoder: staffAccounts.filter((u) => u.role === 'municipal_encoder').length,
      municipal_assistant: staffAccounts.filter((u) => u.role === 'municipal_assistant').length,
      district_supervisor: staffAccounts.filter((u) => u.role === 'district_supervisor').length,
      province_manager: staffAccounts.filter((u) => u.role === 'province_manager').length,
    }),
    [staffAccounts]
  );

  const uncoveredMunicipalityCount = useMemo(() => {
    return municipalities.filter((m) => {
      const hasDirect = staffAccounts.some((u) => userDirectlyAssignedToMunicipality(u, m.id));
      const hasDist = staffAccounts.some((u) => userCanSignInAtDistrict(u, m.district));
      return !hasDirect && !hasDist;
    }).length;
  }, [municipalities, staffAccounts]);

  const orderedMunicipalities = useMemo(
    () => [...municipalities].sort(compareMunicipalitiesByDistrictAndName),
    [municipalities]
  );

  const orderedDistrictNames = useMemo(() => {
    const extraDistricts = Array.from(
      new Set(
        orderedMunicipalities
          .map((m) => m.district)
          .filter((d) => Boolean(d) && !DISTRICTS_ONLY.includes(d as (typeof DISTRICTS_ONLY)[number]))
      )
    ).sort((a, b) => a.localeCompare(b));
    return [...DISTRICTS_ONLY, ...extraDistricts];
  }, [orderedMunicipalities]);

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staffAccounts.filter((u) => {
      if (roleFilter === 'unassigned') {
        if (!isUserUnassigned(u)) return false;
      } else if (roleFilter !== 'all' && u.role !== roleFilter) {
        return false;
      }
      if (!q) return true;
      const summary = formatStaffScopeSummary(u, orderedMunicipalities).toLowerCase();
      return (
        u.name.toLowerCase().includes(q) ||
        u.designation.toLowerCase().includes(q) ||
        summary.includes(q) ||
        u.municipalityId.toLowerCase().includes(q)
      );
    });
  }, [staffAccounts, roleFilter, staffSearch, orderedMunicipalities]);

  // Hierarchical Staff Pool arrangement:
  // 1. Province-Wide staff
  // 2. Each Congressional District (1st–5th):
  //    a) District Supervisors / District-level staff first
  //    b) Each Municipality in canonical order, with Encoders followed immediately by their Assistants
  // 3. Unassigned staff at the bottom
  const staffHierarchySections = useMemo<StaffHierarchySection[]>(() => {
    const muniById = new Map<string, Municipality>();
    const muniOrderIdx = new Map<string, number>();
    orderedMunicipalities.forEach((m, idx) => {
      muniById.set(m.id, m);
      muniOrderIdx.set(m.id, idx);
    });

    const provinceBucket: User[] = [];
    const districtLevelMap = new Map<string, User[]>();
    const muniStaffMap = new Map<string, User[]>();
    const unassignedBucket: User[] = [];

    for (const user of filteredStaff) {
      if (userHasProvinceWideScope(user)) {
        provinceBucket.push(user);
        continue;
      }

      const assignedDistricts = getUserAssignedDistricts(user);
      if (assignedDistricts.length > 0) {
        const primaryDistrict = [...assignedDistricts].sort((a, b) => {
          const rankDiff = getDistrictRank(a) - getDistrictRank(b);
          return rankDiff !== 0 ? rankDiff : a.localeCompare(b);
        })[0];
        const bucket = districtLevelMap.get(primaryDistrict) || [];
        bucket.push(user);
        districtLevelMap.set(primaryDistrict, bucket);
        continue;
      }

      const assignedMuniIds = getUserAssignedMunicipalityIds(user);
      const matchedMunis = assignedMuniIds
        .map((id) => muniById.get(id))
        .filter((m): m is Municipality => Boolean(m));

      if (matchedMunis.length > 0) {
        matchedMunis.sort(
          (a, b) => (muniOrderIdx.get(a.id) ?? 9999) - (muniOrderIdx.get(b.id) ?? 9999)
        );
        const primaryMuni = matchedMunis[0];
        const bucket = muniStaffMap.get(primaryMuni.id) || [];
        bucket.push(user);
        muniStaffMap.set(primaryMuni.id, bucket);
        continue;
      }

      unassignedBucket.push(user);
    }

    const sections: StaffHierarchySection[] = [];

    if (provinceBucket.length > 0) {
      const sortedProvince = sortByRoleAndName(provinceBucket, ROLE_PRIORITY_PROVINCE);
      sections.push({
        key: 'province_wide',
        title: 'Province-Wide',
        subtitle: `${sortedProvince.length} ${sortedProvince.length === 1 ? 'account' : 'accounts'}`,
        accent: 'province',
        rows: sortedProvince.map((user) => ({
          user,
          tier: 'province',
          isAssistantNested: false,
        })),
      });
    }

    const allDistrictKeys = Array.from(
      new Set([...orderedDistrictNames, ...Array.from(districtLevelMap.keys())])
    ).sort((a, b) => {
      const rankDiff = getDistrictRank(a) - getDistrictRank(b);
      return rankDiff !== 0 ? rankDiff : a.localeCompare(b);
    });

    for (const distName of allDistrictKeys) {
      const distRows: StaffHierarchyRow[] = [];
      const distStaff = sortByRoleAndName(
        districtLevelMap.get(distName) || [],
        ROLE_PRIORITY_DISTRICT
      );

      for (const user of distStaff) {
        distRows.push({
          user,
          tier: 'district',
          isAssistantNested: user.role === 'municipal_assistant',
        });
      }

      const distMunis = orderedMunicipalities.filter((m) => m.district === distName);
      let municipalCount = 0;

      for (const muni of distMunis) {
        const muniUsers = muniStaffMap.get(muni.id);
        if (!muniUsers || muniUsers.length === 0) continue;

        const nonAssistants = sortByRoleAndName(
          muniUsers.filter((u) => u.role !== 'municipal_assistant'),
          ROLE_PRIORITY_MUNICIPALITY
        );
        const assistants = [...muniUsers.filter((u) => u.role === 'municipal_assistant')].sort(
          (a, b) => a.name.localeCompare(b.name)
        );

        for (const enc of nonAssistants) {
          distRows.push({
            user: enc,
            tier: 'municipality',
            primaryMunicipalityName: muni.name,
            isAssistantNested: false,
          });
          municipalCount += 1;
        }
        for (const asst of assistants) {
          distRows.push({
            user: asst,
            tier: 'municipality',
            primaryMunicipalityName: muni.name,
            isAssistantNested: true,
          });
          municipalCount += 1;
        }
      }

      if (distRows.length > 0) {
        const parts: string[] = [];
        if (distStaff.length > 0) {
          const allSupervisors = distStaff.every((u) => u.role === 'district_supervisor');
          parts.push(
            allSupervisors
              ? `${distStaff.length} ${distStaff.length === 1 ? 'Supervisor' : 'Supervisors'}`
              : `${distStaff.length} District Staff`
          );
        }
        if (municipalCount > 0) {
          parts.push(`${municipalCount} Municipal Staff`);
        }
        sections.push({
          key: `district:${distName}`,
          title: distName,
          subtitle: parts.join(' · '),
          accent: 'district',
          rows: distRows,
        });
      }
    }

    if (unassignedBucket.length > 0) {
      const sortedUnassigned = sortByRoleAndName(unassignedBucket, ROLE_PRIORITY_PROVINCE);
      sections.push({
        key: 'unassigned_pool',
        title: 'Unassigned Staff Pool',
        subtitle: `${sortedUnassigned.length} available for deployment`,
        accent: 'unassigned',
        rows: sortedUnassigned.map((user) => ({
          user,
          tier: 'unassigned',
          isAssistantNested: user.role === 'municipal_assistant',
        })),
      });
    }

    return sections;
  }, [filteredStaff, orderedMunicipalities, orderedDistrictNames]);

  const filteredMunicipalities = useMemo(() => {
    const q = muniSearch.trim().toLowerCase();
    return orderedMunicipalities.filter((m) => {
      if (muniDistrictFilter !== 'all' && m.district !== muniDistrictFilter) return false;
      if (showUncoveredOnly) {
        const hasDirect = staffAccounts.some((u) => userDirectlyAssignedToMunicipality(u, m.id));
        const hasDist = staffAccounts.some((u) => userCanSignInAtDistrict(u, m.district));
        if (hasDirect || hasDist) return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.district.toLowerCase().includes(q) ||
        (m.hallAddress || '').toLowerCase().includes(q)
      );
    });
  }, [orderedMunicipalities, muniSearch, muniDistrictFilter, showUncoveredOnly, staffAccounts]);

  const groupedMunicipalitiesByDistrict = useMemo(() => {
    const groups: Array<{ district: string; items: Municipality[] }> = [];
    for (const distName of orderedDistrictNames) {
      const items = filteredMunicipalities.filter((m) => m.district === distName);
      if (items.length > 0) {
        groups.push({ district: distName, items });
      }
    }
    return groups;
  }, [filteredMunicipalities, orderedDistrictNames]);

  if (!isSuperAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Only the Super Admin can manage municipalities and assign staff accounts.
      </div>
    );
  }

  const handleRoleSelect = (role: UserRole) => {
    setStaffRole(role);
    setInitialScopes([]);
  };

  const toggleInitialScope = (token: string) => {
    setInitialScopes((prev) => {
      if (token === ALL_PROVINCE_SCOPE) {
        return prev.includes(ALL_PROVINCE_SCOPE) ? [] : [ALL_PROVINCE_SCOPE];
      }
      const withoutAll = prev.filter((s) => s !== ALL_PROVINCE_SCOPE);
      return withoutAll.includes(token)
        ? withoutAll.filter((s) => s !== token)
        : [...withoutAll, token];
    });
  };

  const toggleDraftScope = (token: string) => {
    setDraftScopes((prev) => {
      if (token === ALL_PROVINCE_SCOPE) {
        return prev.includes(ALL_PROVINCE_SCOPE) ? [] : [ALL_PROVINCE_SCOPE];
      }
      const withoutAll = prev.filter((s) => s !== ALL_PROVINCE_SCOPE);
      return withoutAll.includes(token)
        ? withoutAll.filter((s) => s !== token)
        : [...withoutAll, token];
    });
  };

  const openNewStaffForScope = (
    role: 'province_manager' | 'district_supervisor' | 'municipal_encoder',
    scopeToken?: string
  ) => {
    setStaffRole(role);
    setInitialScopes(
      role === 'province_manager' && !scopeToken
        ? [ALL_PROVINCE_SCOPE]
        : scopeToken
        ? [scopeToken]
        : []
    );
    setActiveTab('staff');
    setShowAddStaffForm(true);
    setNotice(null);
    window.setTimeout(() => staffNameInputRef.current?.focus(), 60);
  };

  const handleQuickAddCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const chosenName = customMuniName.trim() || selectedCatalogName;
    const catMatch = ILOILO_MUNICIPALITY_CATALOG.find((c) => c.name === chosenName);
    if (municipalities.some((m) => m.name.toLowerCase() === chosenName.toLowerCase())) {
      setNotice({ type: 'err', text: `${chosenName} is already added.` });
      return;
    }

    setMuniBusy(true);
    const res = await createMunicipality({
      name: chosenName,
      district: catMatch?.district || district,
      hallAddress,
      contactNumber: contactNum,
    });
    setMuniBusy(false);

    if (res.success && res.municipality) {
      setCustomMuniName('');
      setHallAddress('');
      setContactNum('');
      setShowAddMuniForm(false);
      setNotice({
        type: 'ok',
        text: `Municipality of ${chosenName} added. You can now assign any Encoder, Supervisor, or Manager to it anytime.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not create municipality.' });
    }
  };

  const handleCreateEncoder = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    setEncBusy(true);
    const res = await createEncoderAccount({
      name: encName,
      password: encPassword,
      role: staffRole,
      assignedScopes: initialScopes,
      designation: encDesignation.trim() || undefined,
      birthday: encBirthday.trim() || undefined,
    });
    setEncBusy(false);

    if (res.success && res.user) {
      setEncName('');
      setEncDesignation('');
      setEncBirthday('');
      setEncPassword('');
      setInitialScopes([]);
      setShowAddStaffForm(false);
      const scopeSummary = formatStaffScopeSummary(res.user, municipalities);
      setNotice({
        type: 'ok',
        text: `Account created for ${res.user.name} (${scopeSummary}).`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not create staff account.' });
    }
  };

  const handleQuickAssignToMunicipality = async (staff: User, muniId: string, muniName: string) => {
    setNotice(null);
    setQuickAssignBusyId(`${muniId}:${staff.id}`);
    const existing = parseStaffScopes(staff.municipalityId).filter(
      (s) => s !== ALL_PROVINCE_SCOPE
    );
    const nextScopes = existing.includes(muniId) ? existing : [...existing, muniId];
    const res = await updateStaffAssignments(staff.id, nextScopes);
    setQuickAssignBusyId(null);

    if (res.success) {
      setNotice({
        type: 'ok',
        text: `${staff.name} (${getRoleShortBadge(staff.role)}) assigned to Municipality of ${muniName}.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not assign staff to municipality.' });
    }
  };

  const handleQuickUnassignFromMunicipality = async (
    staff: User,
    muniId: string,
    muniName: string
  ) => {
    setNotice(null);
    setQuickAssignBusyId(`${muniId}:${staff.id}`);
    const nextScopes = parseStaffScopes(staff.municipalityId).filter((s) => s !== muniId);
    const res = await updateStaffAssignments(staff.id, nextScopes);
    setQuickAssignBusyId(null);

    if (res.success) {
      setNotice({
        type: 'ok',
        text: `Removed ${staff.name} from Municipality of ${muniName}. Their account remains active in the staff pool.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not unassign staff.' });
    }
  };

  const handleQuickAssignToDistrict = async (staff: User, districtName: string) => {
    setNotice(null);
    setQuickAssignBusyId(`${districtName}:${staff.id}`);
    const existing = parseStaffScopes(staff.municipalityId).filter(
      (s) => s !== ALL_PROVINCE_SCOPE
    );
    const nextScopes = existing.includes(districtName) ? existing : [...existing, districtName];
    const res = await updateStaffAssignments(staff.id, nextScopes);
    setQuickAssignBusyId(null);

    if (res.success) {
      setNotice({
        type: 'ok',
        text: `${staff.name} (${getRoleShortBadge(staff.role)}) assigned to ${districtName}.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not assign staff to district.' });
    }
  };

  const handleQuickUnassignFromDistrict = async (staff: User, districtName: string) => {
    setNotice(null);
    setQuickAssignBusyId(`${districtName}:${staff.id}`);
    const nextScopes = parseStaffScopes(staff.municipalityId).filter((s) => s !== districtName);
    const res = await updateStaffAssignments(staff.id, nextScopes);
    setQuickAssignBusyId(null);

    if (res.success) {
      setNotice({
        type: 'ok',
        text: `Removed ${staff.name} from ${districtName}. Their account remains active in the staff pool.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not unassign staff from district.' });
    }
  };

  const handleQuickAssignToProvince = async (staff: User) => {
    setNotice(null);
    setQuickAssignBusyId(`${ALL_PROVINCE_SCOPE}:${staff.id}`);
    const res = await updateStaffAssignments(staff.id, [ALL_PROVINCE_SCOPE]);
    setQuickAssignBusyId(null);

    if (res.success) {
      setNotice({
        type: 'ok',
        text: `${staff.name} is now assigned to Province-Wide coverage.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not assign province coverage.' });
    }
  };

  const handleQuickUnassignFromProvince = async (staff: User) => {
    setNotice(null);
    setQuickAssignBusyId(`${ALL_PROVINCE_SCOPE}:${staff.id}`);
    const nextScopes = parseStaffScopes(staff.municipalityId).filter(
      (s) => s !== ALL_PROVINCE_SCOPE
    );
    const res = await updateStaffAssignments(staff.id, nextScopes);
    setQuickAssignBusyId(null);

    if (res.success) {
      setNotice({
        type: 'ok',
        text: `Removed ${staff.name} from Province-Wide coverage.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not unassign staff.' });
    }
  };

  const handleSaveRowAssignments = async (staff: User) => {
    setNotice(null);
    setSavingAssign(true);
    const res = await updateStaffAssignments(staff.id, draftScopes);
    setSavingAssign(false);

    if (res.success && res.user) {
      setEditingAssignUserId(null);
      setDraftScopes([]);
      setNotice({
        type: 'ok',
        text: `Updated assignments for ${staff.name}: ${formatStaffScopeSummary(res.user, municipalities)}.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not update assignments.' });
    }
  };

  const handleCheckDb = async () => {
    setCheckingDb(true);
    const result = await checkSupabaseHealth();
    setHealth(result);
    setCheckingDb(false);
  };

  const activeAssignmentsCount = temporaryAssignments.length + counselorLendings.length;

  const navTabs: Array<{
    id: AdminSectionTab;
    label: string;
    count?: number;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'staff', label: 'Staff Pool', count: staffAccounts.length, Icon: Users },
    {
      id: 'assignments',
      label: 'Staff Assignments',
      count: activeAssignmentsCount > 0 ? activeAssignmentsCount : undefined,
      Icon: UserPlus,
    },
    { id: 'municipalities', label: 'Municipalities', count: municipalities.length, Icon: Building2 },
    { id: 'districts', label: 'District Coverage', count: DISTRICTS_ONLY.length, Icon: Compass },
    {
      id: 'sandbox',
      label: 'Sandbox & Go-Live',
      count: (() => {
        const pending = Object.keys(liveRequests).filter((id) =>
          isMunicipalityInSandbox(id)
        ).length;
        if (pending > 0) return pending;
        const sandboxCount = municipalities.filter((m) => isMunicipalityInSandbox(m.id)).length;
        return sandboxCount > 0 ? sandboxCount : undefined;
      })(),
      Icon: FlaskConical,
    },
    { id: 'system', label: 'Branding & System', Icon: SlidersHorizontal },
  ];

  const provinceStaff = useMemo(
    () =>
      sortByRoleAndName(
        staffAccounts.filter((u) => userCanSignInAtProvince(u)),
        ROLE_PRIORITY_PROVINCE
      ),
    [staffAccounts]
  );

  return (
    <div className="space-y-5">
      {/* Frozen Page Header & Sub-Navigation */}
      <StickyTabHeader
        mobileTitle="Municipalities & Staff"
        mobileBadge={
          <span className="px-1.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-mono-tabular font-bold text-slate-700">
            {municipalities.length} LGUs
          </span>
        }
        expandLabel="Sections"
      >
      <div className="p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">Municipalities &amp; Staff</h1>
            <p className="text-xs text-slate-500 max-w-2xl hidden md:block">
              Municipalities and staff accounts are managed independently—assign or reassign any Encoder, Supervisor, or Manager across one or multiple LGUs and Congressional Districts anytime.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 font-medium tabular-nums shrink-0">
            <span>
              <strong className="text-slate-900">{municipalities.length}</strong> Municipalities
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-slate-900">{staffAccounts.length}</strong> Staff
            </span>
            {roleCounts.unassigned > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('staff');
                    setRoleFilter('unassigned');
                  }}
                  className="text-amber-700 hover:underline font-semibold cursor-pointer"
                >
                  {roleCounts.unassigned} Unassigned
                </button>
              </>
            )}
            {uncoveredMunicipalityCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('municipalities');
                    setShowUncoveredOnly(true);
                  }}
                  className="text-amber-700 hover:underline font-semibold cursor-pointer"
                >
                  {uncoveredMunicipalityCount} Needs Coverage
                </button>
              </>
            )}
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setApplicantJourneyPreviewOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs transition"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Review Full Applicant Journey</span>
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div
          role="tablist"
          aria-label="Municipalities and Staff sections"
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl w-full sm:w-fit"
        >
          {navTabs.map(({ id, label, count, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
                {typeof count === 'number' && (
                  <span
                    className={`font-mono-tabular text-[11px] ${
                      active ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      </StickyTabHeader>

      {/* Dismissible Status Notice */}
      {notice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {notice.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* =====================================================================
          TAB 1: STAFF POOL
         ===================================================================== */}
      {activeTab === 'staff' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {/* Toolbar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Independent Staff Pool</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Search, filter by role, create accounts, or click <strong>Assign</strong> on any person to manage their LGUs and Districts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddStaffForm((prev) => !prev);
                setNotice(null);
              }}
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              {showAddStaffForm ? (
                <>
                  <X className="w-4 h-4" />
                  <span>Close Form</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>New Staff Account</span>
                </>
              )}
            </button>
          </div>

          {/* Collapsible Create Staff Panel */}
          {showAddStaffForm && (
            <form
              onSubmit={handleCreateEncoder}
              className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Create Independent Staff Account</h3>
                  <p className="text-[11px] text-slate-500">
                    Choose a role and optionally assign initial LGUs or Congressional Districts (or leave unassigned).
                  </p>
                </div>
              </div>

              {/* Role Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      role: 'municipal_encoder' as UserRole,
                      title: 'Municipal Encoder',
                      sub: '1+ LGUs or Districts',
                      Icon: Users,
                    },
                    {
                      role: 'district_supervisor' as UserRole,
                      title: 'District Supervisor',
                      sub: '1+ Districts or LGUs',
                      Icon: BarChart3,
                    },
                    {
                      role: 'province_manager' as UserRole,
                      title: 'Province Manager',
                      sub: 'Whole Province, Districts or LGUs',
                      Icon: ShieldCheck,
                    },
                  ] as const
                ).map(({ role, title, sub, Icon }) => {
                  const selected = staffRole === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => handleRoleSelect(role)}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        selected
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Icon className={`w-4 h-4 shrink-0 ${selected ? 'text-white' : 'text-sky-700'}`} />
                        <span
                          className={`font-mono-tabular text-[11px] font-semibold ${
                            selected ? 'text-white/80' : 'text-slate-500'
                          }`}
                        >
                          {roleCounts[role]} existing
                        </span>
                      </div>
                      <p className="font-bold mt-1.5">{title}</p>
                      <p className={`text-[11px] mt-0.5 ${selected ? 'text-white/80' : 'text-slate-500'}`}>
                        {sub}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Credentials Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input
                    ref={staffNameInputRef}
                    type="text"
                    required
                    value={encName}
                    onChange={(e) => setEncName(e.target.value)}
                    placeholder={
                      staffRole === 'district_supervisor'
                        ? 'e.g., Dr. Elena Torres'
                        : staffRole === 'province_manager'
                        ? 'e.g., Atty. Marco Reyes'
                        : 'e.g., Juan Dela Cruz'
                    }
                    className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Home Base / Label (Optional)
                  </label>
                  <input
                    type="text"
                    value={encDesignation}
                    onChange={(e) => setEncDesignation(e.target.value)}
                    placeholder="e.g., Brgy. Poblacion Relief Encoder"
                    className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Birthday (Optional)
                  </label>
                  <DateInputMmDdYyyy
                    value={encBirthday}
                    onChange={setEncBirthday}
                    className="w-full p-2.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Password (min. 6 chars) *
                  </label>
                  <div className="relative">
                    <input
                      type={showEncPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={encPassword}
                      onChange={(e) => setEncPassword(e.target.value)}
                      placeholder="Assign login password"
                      className="w-full p-2.5 pr-9 border border-slate-300 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEncPassword((p) => !p)}
                      aria-label={showEncPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showEncPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Optional Initial Assignments */}
              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-slate-700">
                    Initial Assignment — Optional ({initialScopes.length === 0 ? 'Unassigned Pool' : `${initialScopes.length} selected`})
                  </p>
                  {initialScopes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setInitialScopes([])}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Clear Selection
                    </button>
                  )}
                </div>

                {staffRole === 'province_manager' && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleInitialScope(ALL_PROVINCE_SCOPE)}
                      className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                        initialScopes.includes(ALL_PROVINCE_SCOPE)
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-slate-900'
                      }`}
                    >
                      Whole Province (All Municipalities)
                    </button>
                  </div>
                )}

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500">Congressional Districts</p>
                  <div className="flex flex-wrap gap-1.5">
                    {DISTRICTS_ONLY.map((d) => {
                      const active = initialScopes.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => toggleInitialScope(d)}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                            active
                              ? 'bg-sky-700 text-white border-sky-700'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          {d.replace(' Congressional District', ' District')}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500">Specific Municipalities</p>
                  {orderedMunicipalities.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      No municipalities registered yet — you can still create this account now and assign LGUs later.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {orderedMunicipalities.map((m) => {
                        const active = initialScopes.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => toggleInitialScope(m.id)}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                              active
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            {m.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddStaffForm(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={encBusy}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg cursor-pointer disabled:opacity-40"
                >
                  {encBusy ? 'Creating...' : `Create ${getRoleFullLabel(staffRole)}`}
                </button>
              </div>
            </form>
          )}

          {/* Filter & Search Row */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg text-[11px]">
              {(
                [
                  { id: 'all' as const, label: 'All', count: staffAccounts.length },
                  { id: 'unassigned' as const, label: 'Unassigned', count: roleCounts.unassigned },
                  { id: 'municipal_encoder' as const, label: 'Encoders', count: roleCounts.municipal_encoder },
                  { id: 'municipal_assistant' as const, label: 'Assistants', count: roleCounts.municipal_assistant },
                  { id: 'district_supervisor' as const, label: 'Supervisors', count: roleCounts.district_supervisor },
                  { id: 'province_manager' as const, label: 'Managers', count: roleCounts.province_manager },
                ] as const
              ).map((tab) => {
                const active = roleFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRoleFilter(tab.id)}
                    className={`px-2.5 py-1.5 rounded-md font-semibold cursor-pointer transition whitespace-nowrap inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono-tabular text-[10px] opacity-70">{tab.count}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full lg:w-auto">
              <button
                type="button"
                onClick={() => setShowPasswords((prev) => !prev)}
                className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showPasswords ? 'Hide Passwords' : 'Show Passwords'}</span>
              </button>

              <div className="relative flex-1 lg:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Search name, barangay, LGU..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>
          </div>

          {!isStaffVaultUnlocked && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!vaultUnlockInput.trim()) return;
                setNotice(null);
                setVaultUnlockBusy(true);
                const res = await unlockStaffVault(vaultUnlockInput);
                setVaultUnlockBusy(false);
                if (res.success) {
                  setVaultUnlockInput('');
                  setNotice({ type: 'ok', text: 'Encrypted staff passwords unlocked for this session.' });
                } else {
                  setNotice({ type: 'err', text: res.error || 'Could not unlock passwords.' });
                }
              }}
              className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2 text-amber-900">
                <Lock className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Enter your Super Admin password to unlock the encrypted staff password column.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="password"
                  value={vaultUnlockInput}
                  onChange={(e) => setVaultUnlockInput(e.target.value)}
                  placeholder="Super Admin password"
                  className="px-3 py-1.5 text-xs border border-amber-300 rounded-lg bg-white w-44"
                />
                <button
                  type="submit"
                  disabled={vaultUnlockBusy || !vaultUnlockInput.trim()}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  {vaultUnlockBusy ? 'Unlocking...' : 'Unlock'}
                </button>
              </div>
            </form>
          )}

          {isStaffVaultUnlocked &&
            staffAccounts.some((u) => !staffPasswords[u.id]) && (
              <div className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-[11px] text-slate-600 flex items-start gap-2">
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  Accounts created before the encrypted password viewer was added still have active passwords, but older one-way hashes cannot be reversed. Each password will appear here automatically the next time that staff member signs in, or right away if you click <strong>Re-set</strong>.
                </span>
              </div>
            )}

          {/* Staff Directory Table */}
          {filteredStaff.length === 0 ? (
            <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-xl space-y-2">
              <p className="text-sm font-semibold text-slate-800">No staff accounts found</p>
              <p className="text-xs text-slate-500">
                {staffAccounts.length === 0
                  ? 'Create your first Encoder, Supervisor, or Manager account to start assigning coverage.'
                  : 'Try clearing your search or selecting a different role filter.'}
              </p>
              {staffAccounts.length === 0 && (
                <button
                  type="button"
                  onClick={() => setShowAddStaffForm(true)}
                  className="mt-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  + New Staff Account
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Assigned Coverage</th>
                    <th className="py-3 px-4">Password</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staffHierarchySections.map((section) => (
                    <React.Fragment key={section.key}>
                      <tr
                        className={
                          section.accent === 'province'
                            ? 'bg-emerald-50/70 border-y border-emerald-200/70'
                            : section.accent === 'unassigned'
                            ? 'bg-amber-50/70 border-y border-amber-200/70'
                            : 'bg-slate-100/80 border-y border-slate-200'
                        }
                      >
                        <td colSpan={6} className="py-2 px-4">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[11px] font-bold uppercase tracking-wider ${
                                section.accent === 'province'
                                  ? 'text-emerald-800'
                                  : section.accent === 'unassigned'
                                  ? 'text-amber-800'
                                  : 'text-slate-700'
                              }`}
                            >
                              {section.title}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                              {section.subtitle}
                            </span>
                          </div>
                        </td>
                      </tr>

                      {section.rows.map(({ user: enc, isAssistantNested }) => {
                        const isAssistant = enc.role === 'municipal_assistant' || isAssistantNested;
                        const unassigned = isUserUnassigned(enc);
                        const assignedMuniIds = getUserAssignedMunicipalityIds(enc);
                        const assignedDistNames = getUserAssignedDistricts(enc);
                        const totalAssignedUnits = assignedMuniIds.length + assignedDistNames.length;
                        const isEditingAssign = editingAssignUserId === enc.id;
                        const roleLabel = getRoleFullLabel(enc.role);
                        const scopeSummary = formatStaffScopeSummary(enc, orderedMunicipalities);
                        const multiScopeTag =
                          totalAssignedUnits > 1
                            ? [
                                assignedDistNames.length > 0
                                  ? `${assignedDistNames.length} ${assignedDistNames.length === 1 ? 'Dist' : 'Dists'}`
                                  : null,
                                assignedMuniIds.length > 0
                                  ? `${assignedMuniIds.length} ${assignedMuniIds.length === 1 ? 'LGU' : 'LGUs'}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : null;

                        return (
                          <React.Fragment key={enc.id}>
                            <tr
                              className={`hover:bg-slate-50/70 transition ${
                                isAssistant ? 'bg-slate-50/40' : ''
                              }`}
                            >
                              <td className={`py-3 pr-4 ${isAssistant ? 'pl-8' : 'pl-4'}`}>
                                <div className="flex items-center gap-1.5">
                                  {isAssistant && (
                                    <CornerDownRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  )}
                                  <span
                                    className={
                                      isAssistant
                                        ? 'font-semibold text-slate-800'
                                        : 'font-bold text-slate-900'
                                    }
                                  >
                                    {enc.name}
                                  </span>
                                  {multiScopeTag && (
                                    <span className="text-[11px] font-semibold text-sky-700 font-mono-tabular">
                                      · {multiScopeTag}
                                    </span>
                                  )}
                                </div>
                                <p
                                  className={`text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 ${
                                    isAssistant ? 'pl-5' : ''
                                  }`}
                                >
                                  <span>
                                    {enc.email && !enc.email.endsWith('@iupod.local')
                                      ? `${enc.email} · ${enc.designation}`
                                      : enc.designation}
                                  </span>
                                  {enc.birthday && (
                                    <span className="inline-flex items-center gap-1 text-pink-700 font-semibold">
                                      <Cake className="w-3 h-3 shrink-0" />
                                      <span>{formatBirthdayMonthDay(enc.birthday)}</span>
                                    </span>
                                  )}
                                  {!isStaffProfileComplete(enc) && (
                                    <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded">
                                      Profile incomplete
                                    </span>
                                  )}
                                </p>
                              </td>

                              <td className="py-3 px-4 whitespace-nowrap font-semibold text-slate-800">
                                {roleLabel}
                              </td>

                              <td className="py-3 px-4">
                                <span
                                  className={`text-xs ${
                                    unassigned ? 'text-amber-700 font-semibold' : 'text-slate-600'
                                  }`}
                                >
                                  {scopeSummary}
                                </span>
                              </td>

                              <td className="py-3 px-4 whitespace-nowrap">
                                {(() => {
                                  const revealedPass = staffPasswords[enc.id];
                                  if (!isStaffVaultUnlocked) {
                                    return (
                                      <span className="text-[11px] text-slate-400 italic">
                                        Locked
                                      </span>
                                    );
                                  }
                                  if (!revealedPass) {
                                    return (
                                      <div className="inline-flex items-center gap-2">
                                        <span
                                          className="text-[11px] text-slate-500"
                                          title="Active password from an earlier hash — appears automatically after next sign-in or when re-set"
                                        >
                                          Existing (hidden)
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setResetTargetId(enc.id);
                                            setNewPassValue('');
                                          }}
                                          className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                                        >
                                          Re-set
                                        </button>
                                      </div>
                                    );
                                  }
                                  const isCopied = copiedPasswordId === enc.id;
                                  return (
                                    <div className="inline-flex items-center gap-1.5">
                                      <code className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-900 font-mono text-[11px] select-all">
                                        {showPasswords ? revealedPass : '••••••••'}
                                      </code>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          try {
                                            await navigator.clipboard.writeText(revealedPass);
                                            setCopiedPasswordId(enc.id);
                                            window.setTimeout(() => {
                                              setCopiedPasswordId((cur) =>
                                                cur === enc.id ? null : cur
                                              );
                                            }, 1800);
                                          } catch {
                                            // clipboard unavailable
                                          }
                                        }}
                                        title={`Copy password for ${enc.name}`}
                                        className="p-1 text-slate-400 hover:text-slate-800 rounded hover:bg-slate-100 cursor-pointer"
                                      >
                                        {isCopied ? (
                                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    </div>
                                  );
                                })()}
                              </td>

                              <td className="py-3 px-4 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateEncoderStatus(
                                      enc.id,
                                      enc.status === 'Active' ? 'Suspended' : 'Active'
                                    )
                                  }
                                  className={`font-semibold cursor-pointer hover:underline ${
                                    enc.status === 'Active' ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  {enc.status === 'Active' ? 'Active' : 'Inactive'}
                                </button>
                              </td>

                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isEditingAssign) {
                                        setEditingAssignUserId(null);
                                        setDraftScopes([]);
                                      } else {
                                        setEditingAssignUserId(enc.id);
                                        setDraftScopes(parseStaffScopes(enc.municipalityId));
                                        setNotice(null);
                                      }
                                    }}
                                    className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition cursor-pointer inline-flex items-center gap-1 ${
                                      isEditingAssign
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                    }`}
                                  >
                                    <MapPin className="w-3 h-3" />
                                    <span>{isEditingAssign ? 'Editing' : 'Assign'}</span>
                                  </button>

                                  {resetTargetId === enc.id ? (
                                    <div className="flex items-center gap-1">
                                      <div className="relative">
                                        <input
                                          type={showResetPass ? 'text' : 'password'}
                                          value={newPassValue}
                                          onChange={(e) => setNewPassValue(e.target.value)}
                                          placeholder="New pass (6+)"
                                          className="w-28 pl-2 pr-6 py-1.5 border border-slate-300 rounded-lg text-[11px]"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => setShowResetPass((prev) => !prev)}
                                          aria-label={showResetPass ? 'Hide password' : 'Show password'}
                                          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                                        >
                                          {showResetPass ? (
                                            <EyeOff className="w-3 h-3" />
                                          ) : (
                                            <Eye className="w-3 h-3" />
                                          )}
                                        </button>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          setNotice(null);
                                          const res = await resetEncoderPassword(enc.id, newPassValue);
                                          if (res.success) {
                                            setResetTargetId(null);
                                            setNewPassValue('');
                                            setNotice({
                                              type: 'ok',
                                              text: `Password updated for ${enc.name}.`,
                                            });
                                          } else {
                                            setNotice({
                                              type: 'err',
                                              text: res.error || 'Could not update password.',
                                            });
                                          }
                                        }}
                                        className="px-2.5 py-1.5 bg-slate-900 text-white rounded-lg text-[11px] font-semibold cursor-pointer"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setResetTargetId(null);
                                          setNewPassValue('');
                                        }}
                                        className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                        title="Cancel"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setResetTargetId(enc.id);
                                        setNewPassValue('');
                                      }}
                                      className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                                      title="Reset Password"
                                    >
                                      <KeyRound className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (confirm(`Permanently delete account for ${enc.name}?`)) {
                                        removeEncoderAccount(enc.id);
                                      }
                                    }}
                                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                                    title="Delete Account"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {/* Inline Multi-Assignment Drawer */}
                            {isEditingAssign && (
                              <tr className="bg-slate-50/90">
                                <td colSpan={6} className="p-4 space-y-3.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-xs font-bold text-slate-900">
                                      Manage Coverage for {enc.name}{' '}
                                      <span className="font-normal text-slate-500">({roleLabel})</span>
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => setDraftScopes([])}
                                      className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
                                    >
                                      Unassign All (Return to Pool)
                                    </button>
                                  </div>

                                  {enc.role === 'province_manager' && (
                                    <div className="space-y-1.5">
                                      <p className="text-[11px] font-semibold text-slate-500">
                                        Provincial Access
                                      </p>
                                      <button
                                        type="button"
                                        onClick={() => toggleDraftScope(ALL_PROVINCE_SCOPE)}
                                        className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                                          draftScopes.includes(ALL_PROVINCE_SCOPE)
                                            ? 'bg-emerald-700 text-white border-emerald-700'
                                            : 'bg-white text-slate-700 border-slate-300 hover:border-slate-900'
                                        }`}
                                      >
                                        Whole Province (All Municipalities)
                                      </button>
                                    </div>
                                  )}

                                  <div className="space-y-1.5">
                                    <p className="text-[11px] font-semibold text-slate-500">
                                      Congressional Districts (covers all LGUs inside selected districts)
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                      {DISTRICTS_ONLY.map((d) => {
                                        const active = draftScopes.includes(d);
                                        return (
                                          <button
                                            key={d}
                                            type="button"
                                            onClick={() => toggleDraftScope(d)}
                                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                                              active
                                                ? 'bg-sky-700 text-white border-sky-700'
                                                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                                            }`}
                                          >
                                            {d.replace(' Congressional District', ' District')}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div className="space-y-1.5">
                                    <p className="text-[11px] font-semibold text-slate-500">
                                      Specific Municipalities (select 1, 2, or more)
                                    </p>
                                    {orderedMunicipalities.length === 0 ? (
                                      <p className="text-[11px] text-slate-400">
                                        No municipalities registered yet.
                                      </p>
                                    ) : (
                                      <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                                        {orderedMunicipalities.map((m) => {
                                          const active = draftScopes.includes(m.id);
                                          return (
                                            <button
                                              key={m.id}
                                              type="button"
                                              onClick={() => toggleDraftScope(m.id)}
                                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                                                active
                                                  ? 'bg-slate-900 text-white border-slate-900'
                                                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                                              }`}
                                            >
                                              {m.name}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingAssignUserId(null);
                                        setDraftScopes([]);
                                      }}
                                      className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 rounded-lg cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      disabled={savingAssign}
                                      onClick={() => handleSaveRowAssignments(enc)}
                                      className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-40"
                                    >
                                      {savingAssign ? 'Saving...' : 'Save Assignments'}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 2: MUNICIPALITIES DIRECTORY & STAFF DEPLOYMENT
         ===================================================================== */}
      {activeTab === 'municipalities' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {/* Toolbar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Registered Municipalities</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Register LGUs independently and deploy any permanent or temporary relief staff to manage them.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddMuniForm((prev) => !prev);
                setNotice(null);
              }}
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              {showAddMuniForm ? (
                <>
                  <X className="w-4 h-4" />
                  <span>Close Form</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Add Municipality</span>
                </>
              )}
            </button>
          </div>

          {/* Collapsible Add Municipality Form */}
          {showAddMuniForm && (
            <form
              onSubmit={handleQuickAddCatalog}
              className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4 text-xs"
            >
              <div className="pb-2 border-b border-slate-200">
                <h3 className="text-sm font-bold text-slate-900">Register Municipality</h3>
                <p className="text-[11px] text-slate-500">
                  Pick from the Iloilo Municipality Catalog or enter a custom municipality name.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Iloilo Municipality Catalog
                  </label>
                  <select
                    value={selectedCatalogName}
                    onChange={(e) => setSelectedCatalogName(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {ILOILO_MUNICIPALITY_CATALOG.map((item) => (
                      <option key={item.name} value={item.name}>
                        {item.name} ({item.district.replace(' Congressional District', ' Dist.')})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Custom Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={customMuniName}
                    onChange={(e) => setCustomMuniName(e.target.value)}
                    placeholder="Leave blank to use catalog"
                    className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Hall Address (Optional)
                  </label>
                  <input
                    type="text"
                    value={hallAddress}
                    onChange={(e) => setHallAddress(e.target.value)}
                    placeholder="e.g., Municipal Hall, Poblacion"
                    className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Office Contact (Optional)
                  </label>
                  <input
                    type="text"
                    value={contactNum}
                    onChange={(e) => setContactNum(e.target.value)}
                    placeholder="e.g., (033) 329-0000"
                    className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              {customMuniName.trim() && (
                <div className="max-w-xs">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Congressional District
                  </label>
                  <select
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {DISTRICTS_ONLY.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddMuniForm(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={muniBusy}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-4 h-4" />
                  <span>{muniBusy ? 'Adding...' : 'Add Municipality'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Filter & Search Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={muniDistrictFilter}
                onChange={(e) => setMuniDistrictFilter(e.target.value)}
                aria-label="Filter by Congressional District"
                className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                <option value="all">All Districts ({municipalities.length})</option>
                {DISTRICTS_ONLY.map((d) => {
                  const cnt = municipalities.filter((m) => m.district === d).length;
                  return (
                    <option key={d} value={d}>
                      {d.replace(' Congressional District', ' District')} ({cnt})
                    </option>
                  );
                })}
              </select>

              <button
                type="button"
                onClick={() => setShowUncoveredOnly((prev) => !prev)}
                className={`px-3 py-2 rounded-lg border text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  showUncoveredOnly
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Needs Coverage ({uncoveredMunicipalityCount})
              </button>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={muniSearch}
                onChange={(e) => setMuniSearch(e.target.value)}
                placeholder="Search municipality..."
                className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          {/* Municipalities 2-Column Grid */}
          {filteredMunicipalities.length === 0 ? (
            <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-xl space-y-2">
              <p className="text-sm font-semibold text-slate-800">No municipalities matched</p>
              <p className="text-xs text-slate-500">
                {municipalities.length === 0
                  ? 'Add your first Iloilo municipality to start managing schedules, couples, and staff coverage.'
                  : 'Try resetting your district filter or search query.'}
              </p>
              {municipalities.length === 0 && (
                <button
                  type="button"
                  onClick={() => setShowAddMuniForm(true)}
                  className="mt-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  + Add Municipality
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {groupedMunicipalitiesByDistrict.map(({ district: distTitle, items }) => (
                <div key={distTitle} className="space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      {distTitle}
                    </h3>
                    <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                      {items.length} {items.length === 1 ? 'municipality' : 'municipalities'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {items.map((m) => {
                      const assignedHere = sortByRoleAndName(
                        staffAccounts.filter((u) => userDirectlyAssignedToMunicipality(u, m.id)),
                        ROLE_PRIORITY_MUNICIPALITY
                      );
                      const coveredViaDistrict = sortByRoleAndName(
                        staffAccounts.filter(
                          (u) =>
                            !userDirectlyAssignedToMunicipality(u, m.id) &&
                            userCanSignInAtDistrict(u, m.district)
                        ),
                        ROLE_PRIORITY_DISTRICT
                      );
                      const availableToAssign = staffAccounts.filter((u) => {
                        if (userDirectlyAssignedToMunicipality(u, m.id)) return false;
                        const pq = muniPickerSearch.trim().toLowerCase();
                        if (!pq) return true;
                        return (
                          u.name.toLowerCase().includes(pq) ||
                          u.designation.toLowerCase().includes(pq) ||
                          getRoleShortBadge(u.role).toLowerCase().includes(pq)
                        );
                      });
                      const pickerOpen = assignPickerMuniId === m.id;
                      const uncovered = assignedHere.length === 0 && coveredViaDistrict.length === 0;

                      return (
                        <div
                          key={m.id}
                          className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900">{m.name}</p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {m.district}
                                {m.contactNumber ? ` · ${m.contactNumber}` : ''}
                              </p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setMuniPickerSearch('');
                                  setAssignPickerMuniId((cur) => (cur === m.id ? null : m.id));
                                }}
                                className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition cursor-pointer inline-flex items-center gap-1 ${
                                  pickerOpen
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                <MapPin className="w-3 h-3" />
                                <span>{pickerOpen ? 'Done' : 'Assign Staff'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    confirm(
                                      `Delete Municipality of ${m.name}? Assigned staff accounts will NOT be deleted—they will simply be unassigned from ${m.name}.`
                                    )
                                  ) {
                                    removeMunicipality(m.id);
                                  }
                                }}
                                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                                title="Delete Municipality"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Part 1 Residency Requirement Toggle (Super Admin Only) */}
                          {(() => {
                            const residencyOn = isMunicipalityResidencyRequired(m);
                            const isBusyRes = togglingResidencyMuniId === m.id;
                            return (
                              <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-[11px] font-semibold text-slate-800">
                                    Part 1 Residency Requirement
                                  </p>
                                  <p className="text-[10px] text-slate-500">
                                    {residencyOn
                                      ? `Strict ON · At least 1 partner must reside in ${m.name}`
                                      : 'OFF · Allows non-resident couples to apply here'}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={residencyOn}
                                  disabled={isBusyRes}
                                  onClick={async () => {
                                    setTogglingResidencyMuniId(m.id);
                                    const baseGuide =
                                      m.applicantGuide ||
                                      getDefaultApplicantGuide(m.name, m.hallAddress);
                                    await updateMunicipalityApplicantGuide(m.id, {
                                      ...baseGuide,
                                      requireAtLeastOneResident: !residencyOn,
                                    });
                                    setTogglingResidencyMuniId(null);
                                  }}
                                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
                                    residencyOn
                                      ? 'bg-emerald-600 border-emerald-700'
                                      : 'bg-slate-300 border-slate-400'
                                  }`}
                                  title={
                                    residencyOn
                                      ? `Click to turn OFF residency requirement for ${m.name}`
                                      : `Click to turn ON residency requirement for ${m.name}`
                                  }
                                >
                                  <span
                                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                                      residencyOn ? 'translate-x-5' : 'translate-x-1'
                                    }`}
                                  />
                                </button>
                              </div>
                            );
                          })()}

                          {/* Per-Municipality Barangay Urban / Rural Classification */}
                          {(() => {
                            const brgys = getBarangaysForIloiloMunicipality(m.name);
                            const urbanCnt = brgys.filter(
                              (b) => resolveIloiloBarangayUrbanRural(m.name, b, [m]) === 'Urban'
                            ).length;
                            const ruralCnt = Math.max(0, brgys.length - urbanCnt);
                            const customCnt = Object.keys(
                              m.applicantGuide?.urbanRuralOverrides || {}
                            ).length;
                            return (
                              <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-[11px] font-semibold text-slate-800">
                                    Barangay Urban / Rural
                                  </p>
                                  <p className="text-[10px] text-slate-500">
                                    {brgys.length > 0
                                      ? `${urbanCnt} Urban · ${ruralCnt} Rural${
                                          customCnt > 0 ? ` · ${customCnt} custom` : ' (PSA defaults)'
                                        }`
                                      : 'Configure barangay Urban/Rural list'}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setUrbanRuralMuniId(m.id)}
                                  className="px-2.5 py-1.5 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition"
                                  title={`Configure Urban / Rural barangays for ${m.name}`}
                                >
                                  <Building2 className="w-3 h-3 text-sky-700" />
                                  <span>Urban / Rural</span>
                                </button>
                              </div>
                            );
                          })()}

                          {/* Assigned Coverage List */}
                          <div className="pt-2 border-t border-slate-200/80 space-y-1.5">
                            {uncovered ? (
                              <p className="text-[11px] font-medium text-amber-700">
                                No staff currently assigned — deploy any relief Encoder, Supervisor, or Manager.
                              </p>
                            ) : (
                              <div className="space-y-1.5">
                                {coveredViaDistrict.map((st) => (
                                  <div
                                    key={`dist-${st.id}`}
                                    className="flex items-center justify-between gap-2 py-1 px-2.5 rounded-lg bg-sky-50/70 border border-sky-200 text-sky-900"
                                  >
                                    <div className="min-w-0 truncate">
                                      <strong className="font-semibold">{st.name}</strong>
                                      <span className="text-sky-700">
                                        {' '}
                                        · {getRoleShortBadge(st.role)} (via{' '}
                                        {m.district.replace(' Congressional District', ' Dist.')})
                                      </span>
                                    </div>
                                  </div>
                                ))}
                                {assignedHere.map((st) => {
                                  const isAsst = st.role === 'municipal_assistant';
                                  return (
                                    <div
                                      key={st.id}
                                      className={`flex items-center justify-between gap-2 py-1 px-2.5 rounded-lg bg-white border border-slate-200 ${
                                        isAsst ? 'ml-4' : ''
                                      }`}
                                    >
                                      <div className="min-w-0 truncate flex items-center gap-1.5">
                                        {isAsst && (
                                          <CornerDownRight className="w-3 h-3 text-slate-400 shrink-0" />
                                        )}
                                        <span className="truncate">
                                          <strong className="font-semibold text-slate-900">
                                            {st.name}
                                          </strong>
                                          <span className="text-slate-500">
                                            {' '}
                                            · {getRoleShortBadge(st.role)}
                                          </span>
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        disabled={quickAssignBusyId === `${m.id}:${st.id}`}
                                        onClick={() =>
                                          handleQuickUnassignFromMunicipality(st, m.id, m.name)
                                        }
                                        title={`Remove ${st.name} from ${m.name}`}
                                        className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* Quick Inline Staff Picker */}
                          {pickerOpen && (
                            <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-[11px] font-bold text-slate-800">
                                  Deploy Staff to {m.name}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => openNewStaffForScope('municipal_encoder', m.id)}
                                  className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                                >
                                  + Create New Account
                                </button>
                              </div>

                              {staffAccounts.length > 4 && (
                                <div className="relative">
                                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  <input
                                    type="text"
                                    value={muniPickerSearch}
                                    onChange={(e) => setMuniPickerSearch(e.target.value)}
                                    placeholder="Filter available staff..."
                                    className="w-full pl-8 pr-2.5 py-1.5 text-[11px] border border-slate-300 rounded-lg bg-white"
                                  />
                                </div>
                              )}

                              {availableToAssign.length === 0 ? (
                                <p className="text-[11px] text-slate-500">
                                  {staffAccounts.length === 0
                                    ? 'Create a staff account first to assign here.'
                                    : 'No additional staff match this filter.'}
                                </p>
                              ) : (
                                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100">
                                  {availableToAssign.map((candidate) => {
                                    const busy = quickAssignBusyId === `${m.id}:${candidate.id}`;
                                    return (
                                      <div
                                        key={candidate.id}
                                        className="py-1.5 flex items-center justify-between gap-2"
                                      >
                                        <div className="min-w-0">
                                          <p className="font-semibold text-slate-800 truncate">
                                            {candidate.name}{' '}
                                            <span className="font-normal text-slate-500">
                                              ({getRoleShortBadge(candidate.role)})
                                            </span>
                                          </p>
                                          <p className="text-[10px] text-slate-500 truncate">
                                            Currently: {formatStaffScopeSummary(candidate, orderedMunicipalities)}
                                          </p>
                                        </div>
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() =>
                                            handleQuickAssignToMunicipality(candidate, m.id, m.name)
                                          }
                                          className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold rounded-md shrink-0 cursor-pointer disabled:opacity-40"
                                        >
                                          {busy ? 'Saving...' : '+ Assign'}
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 3: DISTRICT & PROVINCIAL COVERAGE
         ===================================================================== */}
      {activeTab === 'districts' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Provincial &amp; Congressional District Coverage
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Assign Supervisors, Managers, or relief Encoders to whole Congressional Districts or Province-Wide oversight.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Province-Wide Oversight Card */}
            {(() => {
              const pickerOpen = assignPickerDistrict === ALL_PROVINCE_SCOPE;
              const availableManagers = staffAccounts.filter(
                (u) => u.role === 'province_manager' && !userCanSignInAtProvince(u)
              );
              return (
                <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        Province-Wide (All Iloilo LGUs)
                      </p>
                      <p className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
                        {municipalities.length} registered municipalities across 5 districts
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setAssignPickerDistrict((cur) =>
                            cur === ALL_PROVINCE_SCOPE ? null : ALL_PROVINCE_SCOPE
                          )
                        }
                        className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition cursor-pointer ${
                          pickerOpen
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {pickerOpen ? 'Done' : 'Assign'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewStaffForScope('province_manager')}
                        className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
                      >
                        + New
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-emerald-200/70 space-y-1.5">
                    {provinceStaff.length === 0 ? (
                      <p className="text-[11px] font-medium text-amber-700">
                        No Province-Wide Manager currently assigned.
                      </p>
                    ) : (
                      provinceStaff.map((st) => (
                        <div
                          key={st.id}
                          className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-white border border-slate-200"
                        >
                          <div className="min-w-0 truncate">
                            <strong className="font-semibold text-slate-900">{st.name}</strong>
                            <span className="text-slate-500"> · {getRoleShortBadge(st.role)}</span>
                          </div>
                          <button
                            type="button"
                            disabled={quickAssignBusyId === `${ALL_PROVINCE_SCOPE}:${st.id}`}
                            onClick={() => handleQuickUnassignFromProvince(st)}
                            className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                            title={`Remove ${st.name} from Province-Wide coverage`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  {pickerOpen && (
                    <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-2">
                      <p className="text-[11px] font-bold text-slate-800">
                        Assign Province Manager to Whole Province
                      </p>
                      {availableManagers.length === 0 ? (
                        <p className="text-[11px] text-slate-500">
                          No unassigned Province Manager accounts available. Click <strong>+ New</strong> to create one.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {availableManagers.map((cand) => {
                            const busy = quickAssignBusyId === `${ALL_PROVINCE_SCOPE}:${cand.id}`;
                            return (
                              <div
                                key={cand.id}
                                className="py-1.5 flex items-center justify-between gap-2"
                              >
                                <span className="font-semibold text-slate-800 truncate">
                                  {cand.name}
                                </span>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleQuickAssignToProvince(cand)}
                                  className="px-2.5 py-1 bg-slate-900 text-white text-[11px] font-semibold rounded-md cursor-pointer disabled:opacity-40"
                                >
                                  {busy ? 'Saving...' : '+ Assign'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 1st–5th Congressional District Cards */}
            {DISTRICTS_ONLY.map((distName) => {
              const distLgus = orderedMunicipalities.filter((m) => m.district === distName);
              const assignedToDist = sortByRoleAndName(
                staffAccounts.filter((u) => userCanSignInAtDistrict(u, distName)),
                ROLE_PRIORITY_DISTRICT
              );
              const availableForDist = staffAccounts.filter((u) => {
                if (userCanSignInAtDistrict(u, distName)) return false;
                const dq = districtPickerSearch.trim().toLowerCase();
                if (!dq) return true;
                return (
                  u.name.toLowerCase().includes(dq) ||
                  getRoleShortBadge(u.role).toLowerCase().includes(dq)
                );
              });
              const pickerOpen = assignPickerDistrict === distName;

              return (
                <div
                  key={distName}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{distName}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {distLgus.length} registered {distLgus.length === 1 ? 'municipality' : 'municipalities'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setDistrictPickerSearch('');
                          setAssignPickerDistrict((cur) => (cur === distName ? null : distName));
                        }}
                        className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition cursor-pointer ${
                          pickerOpen
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {pickerOpen ? 'Done' : 'Assign'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewStaffForScope('district_supervisor', distName)}
                        className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
                      >
                        + New
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200/80 space-y-1.5">
                    {assignedToDist.length === 0 ? (
                      <p className="text-[11px] font-medium text-amber-700">
                        No staff assigned to {distName.replace(' Congressional District', ' District')}.
                      </p>
                    ) : (
                      assignedToDist.map((st) => (
                        <div
                          key={st.id}
                          className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-white border border-slate-200"
                        >
                          <div className="min-w-0 truncate">
                            <strong className="font-semibold text-slate-900">{st.name}</strong>
                            <span className="text-slate-500"> · {getRoleShortBadge(st.role)}</span>
                          </div>
                          <button
                            type="button"
                            disabled={quickAssignBusyId === `${distName}:${st.id}`}
                            onClick={() => handleQuickUnassignFromDistrict(st, distName)}
                            title={`Remove ${st.name} from ${distName}`}
                            className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  {pickerOpen && (
                    <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-2.5">
                      <p className="text-[11px] font-bold text-slate-800">
                        Assign Staff to {distName}
                      </p>
                      {staffAccounts.length > 4 && (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={districtPickerSearch}
                            onChange={(e) => setDistrictPickerSearch(e.target.value)}
                            placeholder="Filter staff..."
                            className="w-full pl-8 pr-2.5 py-1.5 text-[11px] border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                      )}
                      {availableForDist.length === 0 ? (
                        <p className="text-[11px] text-slate-500">
                          No additional staff available for this filter.
                        </p>
                      ) : (
                        <div className="max-h-36 overflow-y-auto divide-y divide-slate-100">
                          {availableForDist.map((cand) => {
                            const busy = quickAssignBusyId === `${distName}:${cand.id}`;
                            return (
                              <div
                                key={cand.id}
                                className="py-1.5 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-800 truncate">
                                    {cand.name}{' '}
                                    <span className="font-normal text-slate-500">
                                      ({getRoleShortBadge(cand.role)})
                                    </span>
                                  </p>
                                  <p className="text-[10px] text-slate-500 truncate">
                                    Currently: {formatStaffScopeSummary(cand, municipalities)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleQuickAssignToDistrict(cand, distName)}
                                  className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold rounded-md shrink-0 cursor-pointer disabled:opacity-40"
                                >
                                  {busy ? 'Saving...' : '+ Assign'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB: STAFF ASSIGNMENTS & COUNSELOR LENDING
         ===================================================================== */}
      {activeTab === 'assignments' && (
        <Suspense
          fallback={
            <div className="min-h-[35vh] flex flex-col items-center justify-center gap-2.5 p-8 text-slate-600 bg-white border border-slate-200 rounded-xl">
              <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
              <span className="text-sm font-medium">Loading Staff Assignments...</span>
            </div>
          }
        >
          <StaffAssignmentsConsole />
        </Suspense>
      )}

      {/* =====================================================================
          TAB 4: SANDBOX & GO-LIVE CONTROL CENTER (PER-DISTRICT)
         ===================================================================== */}
      {activeTab === 'sandbox' && <DistrictSandboxControlPanel />}

      {/* =====================================================================
          TAB 5: BRANDING & SYSTEM
         ===================================================================== */}
      {activeTab === 'system' && (
        <div className="space-y-4">
          {/* Official i-UPOD Logo & Super Admin Emblem */}
          <div className="bg-gradient-to-r from-sky-50 via-teal-50/80 to-emerald-50 border border-sky-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-700 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Eye className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Full Applicant Experience Reviewer (End-to-End Sandbox)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Walk through the exact mobile &amp; kiosk look an applicant sees: Online/Walk-In Registration, Partner Gate, Part 1 (pre-filled identity, 1-tap address copy, tap pills, Hiligaynon toggle), Conflicts, Part 2 (auto-advance, 1-by-1 matrix focus, mini-milestones), and the Live Schedule + Certificate tracker — zero DB writes.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setApplicantJourneyPreviewOpen(true)}
              className="px-4 py-2.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
            >
              <Eye className="w-4 h-4" />
              <span>Open Applicant Reviewer</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {isSafeImageUrl(superAdminIconUrl) ? (
                <img
                  src={superAdminIconUrl}
                  alt="I-UPOD Icon"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
                />
              ) : (
                <div className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white shrink-0">
                  <IupodOfficialLogo variant="full" className="h-9 w-auto" />
                </div>
              )}
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Official i-UPOD Logo &amp; Super Admin Emblem
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Displayed across headers, certificates, and printable QR posters. Optionally upload a companion Super Admin emblem.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{iconBusy ? 'Uploading...' : 'Upload Icon'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={iconBusy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setNotice(null);
                    setIconBusy(true);
                    try {
                      const dataUrl = await readAndCompressLogoFile(file, 1024);
                      const res = await updateSuperAdminIcon(dataUrl);
                      if (res.success) {
                        setNotice({ type: 'ok', text: 'I-UPOD Super Admin icon updated at high resolution (up to 1024px / lossless SVG).' });
                      } else {
                        setNotice({ type: 'err', text: res.error || 'Could not save icon.' });
                      }
                    } catch (err: any) {
                      setNotice({ type: 'err', text: err?.message || 'Invalid image file.' });
                    } finally {
                      setIconBusy(false);
                    }
                  }}
                />
              </label>
              {isSafeImageUrl(superAdminIconUrl) && (
                <button
                  type="button"
                  disabled={iconBusy}
                  onClick={async () => {
                    setIconBusy(true);
                    const res = await updateSuperAdminIcon(undefined);
                    setIconBusy(false);
                    if (res.success) {
                      setNotice({ type: 'ok', text: 'Reverted to default official i-UPOD logo.' });
                    }
                  }}
                  className="px-3 py-2 border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Use Official Logo Only
                </button>
              )}
            </div>
          </div>

          {/* Public Dashboard Sharing & Zero-PII Privacy Control */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-sm font-bold text-slate-900">
                      Public Dashboard Sharing (Zero Personal Info)
                    </h2>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        publicDashboardConfig.enabled
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-slate-100 border-slate-200 text-slate-600'
                      }`}
                    >
                      {publicDashboardConfig.enabled ? 'PUBLIC LINK ACTIVE' : 'OFF (PRIVATE)'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Shares strictly anonymous aggregate KPIs, Iloilo map, and Part 1 &amp; Part 2 questions checked <strong>Include in Dashboard</strong> in Form Builder. Live couples only; PII is blocked automatically and Part 2 breakdowns under 5 respondents are suppressed.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={publicDashBusy}
                onClick={async () => {
                  setPublicDashBusy(true);
                  const res = await updatePublicDashboardConfig({
                    enabled: !publicDashboardConfig.enabled,
                  });
                  setPublicDashBusy(false);
                  if (res.success) {
                    setNotice({
                      type: 'ok',
                      text: !publicDashboardConfig.enabled
                        ? 'Public Dashboard enabled! Anyone with the link can now view anonymous statistics.'
                        : 'Public Dashboard turned OFF (private to staff only).',
                    });
                  } else {
                    setNotice({ type: 'err', text: res.error || 'Could not update Public Dashboard setting.' });
                  }
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition disabled:opacity-50 ${
                  publicDashboardConfig.enabled
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {publicDashBusy
                  ? 'Saving...'
                  : publicDashboardConfig.enabled
                  ? 'Turn Public Sharing OFF'
                  : 'Enable Public Dashboard'}
              </button>
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={publicDashBusy}
                  checked={publicDashboardConfig.showLoginButton}
                  onChange={async (e) => {
                    setPublicDashBusy(true);
                    await updatePublicDashboardConfig({ showLoginButton: e.target.checked });
                    setPublicDashBusy(false);
                  }}
                  className="accent-teal-700 w-4 h-4 rounded"
                />
                <span>Show &quot;Public Statistics&quot; button on the Login Page (when enabled)</span>
              </label>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const url = `${window.location.origin}${window.location.pathname}?dashboard=public`;
                    navigator.clipboard.writeText(url);
                    setCopiedPublicUrl(true);
                    setTimeout(() => setCopiedPublicUrl(false), 2200);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedPublicUrl ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedPublicUrl ? 'Copied!' : 'Copy Public Link'}</span>
                </button>
                <a
                  href={`${window.location.pathname}?dashboard=public`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <span>Open Public View</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>

          {/* High-Resolution Favicon, App Icons & Official Share Banner */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  High-Resolution Favicon, App Icons &amp; Official Banner
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Active vector SVG &amp; Retina PNG assets bundled for browser tabs, iOS/Android home screens, and link previews.
                </p>
              </div>
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-teal-50 text-teal-800 border border-teal-200 self-start sm:self-center">
                Up to 2400×1260 · 1024px HD
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-center">
              <div className="md:col-span-5 flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <img
                  src="/icons/icon-1024x1024.png"
                  alt="i-UPOD High-Resolution Favicon"
                  className="w-14 h-14 rounded-xl object-contain bg-white border border-slate-200 p-1 shadow-2xs shrink-0"
                />
                <img
                  src="/icons/icon-maskable-1024x1024.png"
                  alt="i-UPOD High-Resolution Maskable App Icon"
                  className="w-14 h-14 rounded-xl object-cover border border-slate-200 shadow-2xs shrink-0"
                />
                <div className="min-w-0 text-xs">
                  <p className="font-bold text-slate-800">Favicon &amp; App Icons</p>
                  <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                    SVG vector + 16–256px multi-res ICO + 180/192/512/1024px Retina PNGs
                  </p>
                </div>
              </div>
              <div className="md:col-span-7 flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <img
                  src="/iupod-banner.png"
                  alt="i-UPOD 2400x1260 Official Banner"
                  className="h-16 w-auto rounded-lg border border-slate-200 shadow-2xs object-cover shrink-0"
                />
                <div className="min-w-0 text-xs">
                  <p className="font-bold text-slate-800">Official Banner (2400×1260)</p>
                  <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                    2× Retina OpenGraph &amp; Twitter share banner with crisp SVG vector master
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Supabase Connection & Table Health */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Database Health Check</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Verify live Supabase connectivity and inspect table row counts.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCheckDb}
                disabled={checkingDb}
                className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingDb ? 'animate-spin' : ''}`} />
                <span>{checkingDb ? 'Checking...' : 'Check Supabase Health'}</span>
              </button>
            </div>

            {health && (
              <div
                className={`p-4 rounded-xl border text-xs space-y-3 ${
                  health.connected
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {health.connected ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{health.message}</span>
                </div>
                {health.tableCounts && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pt-2 border-t border-emerald-200/70 font-mono-tabular text-[11px]">
                    {Object.entries(health.tableCounts).map(([t, c]) => (
                      <div
                        key={t}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <span className="text-slate-600 truncate">{t}</span>
                        <strong className="text-slate-900">{c}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {applicantJourneyPreviewOpen && (
        <Suspense fallback={null}>
          <FormReviewPreviewModal
            open={applicantJourneyPreviewOpen}
            onClose={() => setApplicantJourneyPreviewOpen(false)}
            draftForm={previewTargetForm}
            municipalities={municipalities}
            activeMunicipality={municipalities[0] || null}
          />
        </Suspense>
      )}

      {urbanRuralTargetMuni && (
        <Suspense fallback={null}>
          <BarangayUrbanRuralEditorModal
            municipality={urbanRuralTargetMuni}
            onSaveGuide={updateMunicipalityApplicantGuide}
            onClose={() => setUrbanRuralMuniId(null)}
          />
        </Suspense>
      )}
    </div>
  );
};
