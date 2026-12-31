import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { userDirectlyAssignedToMunicipality } from '../utils/staffScopeUtils';
import { formatBirthdayMonthDay, isStaffProfileComplete } from '../utils/birthdayUtils';
import { getDefaultApplicantGuide } from '../lib/supabaseService';
import { isMunicipalityResidencyRequired } from '../utils/residencyPolicy';
import { getBarangaysForIloiloMunicipality } from '../data/phAddressData';
import { resolveIloiloBarangayUrbanRural } from '../utils/urbanRuralUtils';
import { DateInputMmDdYyyy } from './DateInputMmDdYyyy';
import { StickyTabHeader } from './StickyTabHeader';
import {
  KeyRound,
  UserPlus,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  ShieldCheck,
  Power,
  Copy,
  Check,
  Lock,
  Unlock,
  Cake,
  Building2,
  FileText,
  Save,
  SlidersHorizontal,
  Trees,
  Loader2,
} from 'lucide-react';

const BarangayUrbanRuralEditorModal = lazy(() =>
  import('./BarangayUrbanRuralEditorModal').then((m) => ({
    default: m.BarangayUrbanRuralEditorModal,
  }))
);

export const MunicipalAssistantManager: React.FC = () => {
  const {
    currentUser,
    isMunicipalEncoder,
    activeMunicipalityId,
    activeMunicipality,
    users,
    assistantPasswords,
    isAssistantVaultUnlocked,
    unlockAssistantVault,
    createEncoderAccount,
    updateEncoderStatus,
    resetEncoderPassword,
    updateMunicipalityApplicantGuide,
  } = useIUPOD();

  // Sub-tab switcher inside Municipal Settings
  const [activeSubTab, setActiveSubTab] = useState<
    'office_guide' | 'urban_rural' | 'assistants'
  >('office_guide');

  // Barangay Urban / Rural popup state
  const [showUrbanRuralModal, setShowUrbanRuralModal] = useState(false);

  // Post-Part 1 Office Guide & Applicant Instructions editor state
  const [guideOfficeAddress, setGuideOfficeAddress] = useState('');
  const [guidePostPart1Text, setGuidePostPart1Text] = useState('');
  const [guideWhatToBring, setGuideWhatToBring] = useState('');
  const [savingGuide, setSavingGuide] = useState(false);
  const [guideNotice, setGuideNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!activeMunicipality) return;
    const guide =
      activeMunicipality.applicantGuide ||
      getDefaultApplicantGuide(activeMunicipality.name, activeMunicipality.hallAddress);
    setGuideOfficeAddress(guide.officeAddress || '');
    setGuidePostPart1Text(guide.postPart1Instructions || '');
    setGuideWhatToBring(guide.sessionWhatToBring || '');
    setGuideNotice(null);
  }, [activeMunicipality]);

  const urbanRuralStats = useMemo(() => {
    if (!activeMunicipality) {
      return { total: 0, urban: 0, rural: 0, customCount: 0 };
    }
    const brgys = getBarangaysForIloiloMunicipality(activeMunicipality.name);
    const urban = brgys.filter(
      (b) =>
        resolveIloiloBarangayUrbanRural(activeMunicipality.name, b, [activeMunicipality]) ===
        'Urban'
    ).length;
    const customCount = Object.keys(
      activeMunicipality.applicantGuide?.urbanRuralOverrides || {}
    ).length;
    return {
      total: brgys.length,
      urban,
      rural: Math.max(0, brgys.length - urban),
      customCount,
    };
  }, [activeMunicipality]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [newPass, setNewPass] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [savingPass, setSavingPass] = useState(false);

  // Password viewer & vault unlock state (visible by default for Encoder convenience, with Hide/Show toggle)
  const [showPasswords, setShowPasswords] = useState(true);
  const [rowVisibility, setRowVisibility] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [unlockPass, setUnlockPass] = useState('');
  const [showUnlockPass, setShowUnlockPass] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  // Quick-add Assistant Encoder sub-account state
  const [showAddForm, setShowAddForm] = useState(false);
  const [astName, setAstName] = useState('');
  const [astBirthday, setAstBirthday] = useState('');
  const [astPassword, setAstPassword] = useState('');
  const [showAddPass, setShowAddPass] = useState(false);
  const [adding, setAdding] = useState(false);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const assistants = useMemo(() => {
    if (!currentUser || !activeMunicipalityId || activeMunicipalityId === 'unassigned') return [];
    return users.filter(
      (u) =>
        u.role === 'municipal_assistant' &&
        userDirectlyAssignedToMunicipality(u, activeMunicipalityId)
    );
  }, [users, currentUser, activeMunicipalityId]);

  if (!isMunicipalEncoder || !currentUser) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Only the primary Municipal Encoder can manage Municipal Settings and Assistant Encoder sub-accounts.
      </div>
    );
  }

  const muniName = activeMunicipality
    ? `Municipality of ${activeMunicipality.name}`
    : 'your municipality';

  const residencyRequired = activeMunicipality
    ? isMunicipalityResidencyRequired(activeMunicipality)
    : true;

  const handleSaveOfficeGuide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMunicipality) return;
    setSavingGuide(true);
    setGuideNotice(null);
    const existing = activeMunicipality.applicantGuide;
    const res = await updateMunicipalityApplicantGuide(activeMunicipality.id, {
      officeAddress: guideOfficeAddress,
      postPart1Instructions: guidePostPart1Text,
      sessionWhatToBring: guideWhatToBring,
      requireAtLeastOneResident: existing?.requireAtLeastOneResident,
      urbanRuralOverrides: existing?.urbanRuralOverrides,
    });
    setSavingGuide(false);
    if (res.success) {
      setGuideNotice({
        type: 'ok',
        text: `Saved Post-Part 1 Office Guide & Instructions for ${muniName}.`,
      });
    } else {
      setGuideNotice({
        type: 'err',
        text: res.error || 'Could not save Office Guide & Instructions.',
      });
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setUnlocking(true);
    const res = await unlockAssistantVault(unlockPass);
    setUnlocking(false);
    if (res.success) {
      setUnlockPass('');
      setNotice({
        type: 'ok',
        text: 'Assistant password vault unlocked for this session. Toggle "Show Passwords" to inspect or copy credentials.',
      });
    } else {
      setNotice({
        type: 'err',
        text: res.error || 'Incorrect Municipal Encoder password.',
      });
    }
  };

  const handleCopyPassword = async (assistantId: string, secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopiedId(assistantId);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === assistantId ? null : curr));
      }, 1800);
    } catch {
      setNotice({
        type: 'err',
        text: 'Clipboard access was blocked by the browser. Click "Show Passwords" to read it directly.',
      });
    }
  };

  const handleSavePassword = async (assistantId: string, assistantName: string) => {
    setNotice(null);
    setSavingPass(true);
    const res = await resetEncoderPassword(assistantId, newPass);
    setSavingPass(false);
    if (res.success) {
      setEditingId(null);
      setNewPass('');
      setNotice({
        type: 'ok',
        text: `Updated password for Assistant Encoder ${assistantName}. Signing into ${muniName} with this password opens Assistant View.`,
      });
    } else {
      setNotice({
        type: 'err',
        text: res.error || 'Could not update assistant password.',
      });
    }
  };

  const handleToggleInactive = async (
    assistantId: string,
    assistantName: string,
    currentStatus: 'Active' | 'Suspended'
  ) => {
    const nextStatus = currentStatus === 'Active' ? 'Suspended' : 'Active';
    await updateEncoderStatus(assistantId, nextStatus);
    setNotice({
      type: 'ok',
      text:
        nextStatus === 'Active'
          ? `${assistantName} is now Active and can sign into ${muniName}.`
          : `${assistantName} is now in Inactive mode and cannot sign in.`,
    });
  };

  const handleAddAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setAdding(true);
    const res = await createEncoderAccount({
      name: astName,
      password: astPassword,
      role: 'municipal_assistant',
      municipalityId: activeMunicipalityId,
      designation: `Assistant Encoder (Sub of ${currentUser.name})`,
      birthday: astBirthday.trim() || undefined,
    });
    setAdding(false);
    if (res.success && res.user) {
      setAstName('');
      setAstBirthday('');
      setAstPassword('');
      setShowAddForm(false);
      setNotice({
        type: 'ok',
        text: `Added Assistant Encoder ${res.user.name} as a sub-account under your Municipal Encoder office.`,
      });
    } else {
      setNotice({
        type: 'err',
        text: res.error || 'Could not create Assistant Encoder sub-account.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Frozen Page Header + Sub-Tab Navigation */}
      <StickyTabHeader
        mobileTitle={`Settings · ${muniName}`}
        expandLabel="Sections"
      >
      <div className="p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                Municipal Settings ({muniName})
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 hidden md:block">
                Manage your Post-Part 1 Office Guide &amp; Applicant Instructions, Barangay Urban / Rural list, and Assistant Encoder sub-accounts under <strong>{currentUser.name}</strong>.
              </p>
            </div>
          </div>
        </div>

        {/* Municipal Settings Sub-Tabs */}
        <div
          role="tablist"
          aria-label="Municipal Settings sections"
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl w-full sm:w-fit"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'office_guide'}
            onClick={() => setActiveSubTab('office_guide')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeSubTab === 'office_guide'
                ? 'bg-sky-700 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>Office Guide &amp; Instructions</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'urban_rural'}
            onClick={() => setActiveSubTab('urban_rural')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeSubTab === 'urban_rural'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span>Barangay Urban / Rural</span>
            {urbanRuralStats.total > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular font-extrabold leading-none ${
                  activeSubTab === 'urban_rural'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {urbanRuralStats.total}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'assistants'}
            onClick={() => setActiveSubTab('assistants')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeSubTab === 'assistants'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span>Assistant Encoders</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular font-extrabold leading-none ${
                activeSubTab === 'assistants'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {assistants.length}
            </span>
          </button>
        </div>
      </div>
      </StickyTabHeader>

      {/* SUB-TAB 1: Post-Part 1 Office Guide & Applicant Instructions (Copied exact Schedules setup) */}
      {activeSubTab === 'office_guide' && activeMunicipality && (
        <form
          onSubmit={handleSaveOfficeGuide}
          className="bg-white border-2 border-sky-200 rounded-xl p-5 space-y-4 shadow-2xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-sky-700" />
                <span>Applicant Post-Part-1 Instructions &amp; Session Reminders</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Customize the exact office address, post-Part-1 requirements, and what-to-bring checklist that couples from <strong>{activeMunicipality.name}</strong> see on their phone.
              </p>
            </div>

            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 self-start ${
                residencyRequired
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
              }`}
              title="Part 1 Residency Requirement is managed by the Provincial Super Admin"
            >
              Residency Rule: {residencyRequired ? 'Strict ON (≥1 Resident)' : 'OFF (Open)'} · Super Admin
            </span>
          </div>

          {guideNotice && (
            <div
              className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
                guideNotice.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {guideNotice.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{guideNotice.text}</span>
            </div>
          )}

          <div className="space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Municipal PMOC Office Address / Room
              </label>
              <input
                type="text"
                value={guideOfficeAddress}
                onChange={(e) => setGuideOfficeAddress(e.target.value)}
                placeholder="e.g., 2nd Floor, Municipal Population Office, Municipal Hall"
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Message Shown Right After Part 1 (Requirements &amp; How to Take Part 2)
              </label>
              <textarea
                rows={3}
                value={guidePostPart1Text}
                onChange={(e) => setGuidePostPart1Text(e.target.value)}
                placeholder="Tell couples what documents/IDs to bring, office hours, and how Part 2 check-in works..."
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white leading-relaxed"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                &ldquo;What to Bring&rdquo; Checklist (Shown on Couple&apos;s Phone Once Session Is Scheduled)
              </label>
              <textarea
                rows={4}
                value={guideWhatToBring}
                onChange={(e) => setGuideWhatToBring(e.target.value)}
                placeholder="• Valid government ID&#10;• Couple Code&#10;• Ballpen..."
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white leading-relaxed"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">
              Updates appear immediately on applicant phones for {activeMunicipality.name}.
            </span>
            <button
              type="submit"
              disabled={savingGuide}
              className="px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {savingGuide ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{savingGuide ? 'Saving...' : 'Save Instructions'}</span>
            </button>
          </div>
        </form>
      )}

      {/* SUB-TAB 2: Barangay Urban / Rural Classification Card */}
      {activeSubTab === 'urban_rural' && activeMunicipality && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Building2 className="w-4 h-4 text-sky-700 shrink-0" />
              <h2 className="text-sm font-bold text-slate-900">
                Barangay Urban / Rural Classification
              </h2>
              {urbanRuralStats.total > 0 && (
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                  <span className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 inline-flex items-center gap-1 font-mono-tabular">
                    <Building2 className="w-3 h-3" />
                    {urbanRuralStats.urban} Urban
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 inline-flex items-center gap-1 font-mono-tabular">
                    <Trees className="w-3 h-3" />
                    {urbanRuralStats.rural} Rural
                  </span>
                  {urbanRuralStats.customCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-mono-tabular">
                      {urbanRuralStats.customCount} Custom
                    </span>
                  )}
                </div>
              )}
            </div>
            <p className="text-xs text-slate-500 max-w-2xl">
              Decide which barangays in <strong>{activeMunicipality.name}</strong> are classified as{' '}
              <strong>Urban</strong> or <strong>Rural</strong> (PSA / MPDC standard). Applicants are auto-classified from their Part 1 Current Address for Consolidated Reports and Dashboards.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowUrbanRuralModal(true)}
            className="px-4 py-2.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer shrink-0 shadow-xs transition"
          >
            <Building2 className="w-4 h-4" />
            <span>Configure Barangay Urban / Rural</span>
          </button>
        </div>
      )}

      {/* SUB-TAB 3: Assistant Encoders & Password Vault */}
      {activeSubTab === 'assistants' && (
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Assistant Encoders · Sub-Accounts ({muniName})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Assistant Encoders operate as sub-accounts under <strong>{currentUser.name}</strong>. Add assistants, view or update their passwords, or switch them to <strong>Inactive</strong> mode anytime. Only the Provincial Super Admin has authority to permanently delete accounts.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowAddForm((v) => !v);
              setNotice(null);
            }}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>{showAddForm ? 'Close Form' : 'Add Assistant Encoder'}</span>
          </button>
        </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={handleAddAssistant}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-sm font-bold text-slate-900">
            Add Assistant Encoder (Sub-Account for {muniName})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={astName}
                onChange={(e) => setAstName(e.target.value)}
                placeholder="e.g., Maria Clara Reyes"
                className="w-full p-2.5 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Birthday (Optional)
              </label>
              <DateInputMmDdYyyy
                value={astBirthday}
                onChange={setAstBirthday}
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Assistant Password (min. 6 chars) *
              </label>
              <div className="relative">
                <input
                  type={showAddPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={astPassword}
                  onChange={(e) => setAstPassword(e.target.value)}
                  placeholder="Distinct from Encoder password"
                  className="w-full p-2.5 pr-9 border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShowAddPass((p) => !p)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showAddPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adding}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
            >
              {adding ? 'Saving...' : 'Create Assistant Sub-Account'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Sub-Account Assistant Encoders ({assistants.length})
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                View encrypted assistant passwords, update credentials, or pause access anytime.
              </p>
            </div>

            {assistants.length > 0 && isAssistantVaultUnlocked && (
              <button
                type="button"
                onClick={() => {
                  const next = !showPasswords;
                  setShowPasswords(next);
                  setRowVisibility({});
                }}
                className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                {showPasswords ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                    <span>Hide Passwords</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5 text-slate-600" />
                    <span>Show Passwords</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Inline Encoder Password Vault Unlock Banner (for restored sessions) */}
          {assistants.length > 0 && !isAssistantVaultUnlocked && (
            <form
              onSubmit={handleUnlockVault}
              className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-start gap-2 min-w-0">
                <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                <p className="text-slate-600">
                  Confirm your <strong>Municipal Encoder</strong> password to unlock encrypted assistant passwords for this browser session.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="relative">
                  <input
                    type={showUnlockPass ? 'text' : 'password'}
                    required
                    value={unlockPass}
                    onChange={(e) => setUnlockPass(e.target.value)}
                    placeholder="Encoder password"
                    className="w-44 pl-2.5 pr-8 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowUnlockPass((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showUnlockPass ? 'Hide encoder password' : 'Show encoder password'}
                  >
                    {showUnlockPass ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={unlocking || !unlockPass.trim()}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>{unlocking ? 'Unlocking...' : 'Unlock'}</span>
                </button>
              </div>
            </form>
          )}

          {assistants.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900">
                No Assistant Encoder sub-accounts yet
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Click &ldquo;Add Assistant Encoder&rdquo; above to create a sub-account for front-desk walk-in encoding, QR sharing, and Part 2 PIN check-ins.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Assistant Encoder</th>
                    <th className="py-3 px-4">Password</th>
                    <th className="py-3 px-4">Access Mode</th>
                    <th className="py-3 px-4 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {assistants.map((ast) => {
                    const isActive = ast.status === 'Active';
                    const revealedPassword = assistantPasswords[ast.id];
                    const isRowPasswordVisible = rowVisibility[ast.id] ?? showPasswords;
                    return (
                      <tr key={ast.id}>
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-slate-900">{ast.name}</p>
                          <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>
                              {ast.email && !ast.email.endsWith('@iupod.local')
                                ? `${ast.email} · ${ast.designation}`
                                : ast.designation}
                            </span>
                            {ast.birthday && (
                              <span className="inline-flex items-center gap-1 text-pink-700 font-semibold">
                                <Cake className="w-3 h-3 shrink-0" />
                                <span>{formatBirthdayMonthDay(ast.birthday)}</span>
                              </span>
                            )}
                            {!isStaffProfileComplete(ast) && (
                              <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 rounded">
                                Profile incomplete
                              </span>
                            )}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          {revealedPassword ? (
                            <div className="inline-flex items-center gap-1.5">
                              <code className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-900 select-all">
                                {isRowPasswordVisible ? revealedPassword : '••••••••'}
                              </code>
                              <button
                                type="button"
                                onClick={() =>
                                  setRowVisibility((prev) => ({
                                    ...prev,
                                    [ast.id]: !isRowPasswordVisible,
                                  }))
                                }
                                className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                                title={isRowPasswordVisible ? 'Mask password' : 'Reveal password'}
                                aria-label={
                                  isRowPasswordVisible
                                    ? `Hide password for ${ast.name}`
                                    : `Show password for ${ast.name}`
                                }
                              >
                                {isRowPasswordVisible ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyPassword(ast.id, revealedPassword)}
                                className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                                title="Copy assistant password"
                                aria-label={`Copy password for ${ast.name}`}
                              >
                                {copiedId === ast.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          ) : !isAssistantVaultUnlocked ? (
                            <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                              <Lock className="w-3 h-3 text-slate-400" />
                              <span>Unlock above to view</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(ast.id);
                                setNewPass('');
                                setNotice(null);
                              }}
                              className="text-[11px] font-semibold text-sky-700 hover:text-sky-900 underline underline-offset-2 cursor-pointer"
                              title="Set or re-save password to display it in your Encoder vault"
                            >
                              Set password to reveal
                            </button>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[11px] font-bold ${
                                isActive ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {isActive ? 'Active' : 'Inactive'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleInactive(ast.id, ast.name, ast.status)}
                              className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 hover:bg-slate-50 rounded-md text-[11px] font-semibold text-slate-700 cursor-pointer"
                              title={isActive ? 'Put in Inactive mode' : 'Restore Active mode'}
                            >
                              <Power className="w-3 h-3" />
                              <span>{isActive ? 'Set Inactive' : 'Activate'}</span>
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {editingId === ast.id ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <div className="relative">
                                <input
                                  type={showNewPass ? 'text' : 'password'}
                                  value={newPass}
                                  onChange={(e) => setNewPass(e.target.value)}
                                  placeholder="New password (6+)"
                                  className="w-40 pl-2.5 pr-8 py-1.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-slate-900"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowNewPass((p) => !p)}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                                >
                                  {showNewPass ? (
                                    <EyeOff className="w-3.5 h-3.5" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                              <button
                                type="button"
                                disabled={savingPass || newPass.trim().length < 6}
                                onClick={() => handleSavePassword(ast.id, ast.name)}
                                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg text-xs cursor-pointer disabled:opacity-40"
                              >
                                {savingPass ? 'Saving...' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(null);
                                  setNewPass('');
                                }}
                                className="px-2 py-1.5 text-slate-500 hover:text-slate-900 text-xs cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(ast.id);
                                setNewPass('');
                                setNotice(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>Edit Password</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Role Reading & Governance Matrix */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-sky-700" />
            <span>Sub-Account Governance</span>
          </h3>
          <p className="text-slate-500 leading-relaxed">
            When signing into {muniName} from the map, the password determines what can be read and edited:
          </p>
          <div className="space-y-2 pt-1">
            <div>
              <p className="font-bold text-slate-900">Allowed with Assistant Password:</p>
              <ul className="list-disc list-inside text-slate-600 space-y-0.5 mt-1">
                <li>View municipal couple cases &amp; Part 1 summary</li>
                <li>Create walk-in couples &amp; copy QR links</li>
                <li>Unlock Part 2 PINs &amp; launch Office Kiosk</li>
                <li>Assign couples &amp; confirm attendance in PMOC Hub</li>
                <li>Print already-issued certificates &amp; view Certificates Released</li>
              </ul>
            </div>
            <div className="pt-2 border-t border-slate-100">
              <p className="font-bold text-slate-900">Restricted to Municipal Encoder &amp; Super Admin:</p>
              <ul className="list-disc list-inside text-slate-600 space-y-0.5 mt-1">
                <li>Certificate Editor &amp; Studio (hidden from Assistants)</li>
                <li>Counselor Editor &amp; Directory (hidden from Assistants)</li>
                <li>Municipal Settings tab &amp; assistant password vault</li>
                <li>Read confidential Part 2 Counselor Reports</li>
                <li>Resolve Part 1 discrepancies &amp; manage schedules</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
      </div>
      )}

      {showUrbanRuralModal && activeMunicipality && (
        <Suspense fallback={null}>
          <BarangayUrbanRuralEditorModal
            municipality={activeMunicipality}
            onSaveGuide={updateMunicipalityApplicantGuide}
            onClose={() => setShowUrbanRuralModal(false)}
          />
        </Suspense>
      )}
    </div>
  );
};

