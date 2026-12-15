import React, { useMemo, useRef, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { ILOILO_MUNICIPALITY_CATALOG } from '../data/iloiloPresets';
import { ILOILO_DISTRICT_LIST } from './IloiloDistrictMap';
import { checkSupabaseHealth, SupabaseHealthResult } from '../lib/supabase';
import { UserRole } from '../types';
import { isSafeImageUrl, readAndCompressLogoFile } from '../utils/pmocUtils';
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
} from 'lucide-react';

export const SuperAdminConsole: React.FC = () => {
  const {
    isSuperAdmin,
    municipalities,
    users,
    superAdminIconUrl,
    updateSuperAdminIcon,
    createMunicipality,
    removeMunicipality,
    createEncoderAccount,
    updateEncoderStatus,
    resetEncoderPassword,
    removeEncoderAccount,
  } = useIUPOD();
  const [iconBusy, setIconBusy] = useState(false);

  // Municipality creation state
  const [selectedCatalogName, setSelectedCatalogName] = useState(
    ILOILO_MUNICIPALITY_CATALOG[0].name
  );
  const [customMuniName, setCustomMuniName] = useState('');
  const [district, setDistrict] = useState('2nd Congressional District');
  const [hallAddress, setHallAddress] = useState('');
  const [contactNum, setContactNum] = useState('');
  const [muniBusy, setMuniBusy] = useState(false);

  // Staff provisioning state (simplified: no email/username required)
  const [staffRole, setStaffRole] = useState<UserRole>('municipal_encoder');
  const [encName, setEncName] = useState('');
  const [encPassword, setEncPassword] = useState('');
  const [showEncPassword, setShowEncPassword] = useState(false);
  const [encMuniId, setEncMuniId] = useState(municipalities[0]?.id || '');
  const [supDistrict, setSupDistrict] = useState('1st Congressional District');
  const [encBusy, setEncBusy] = useState(false);

  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [newPassValue, setNewPassValue] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [staffSearch, setStaffSearch] = useState('');
  const staffNameInputRef = useRef<HTMLInputElement | null>(null);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [health, setHealth] = useState<SupabaseHealthResult | null>(null);
  const [checkingDb, setCheckingDb] = useState(false);

  const staffAccounts = useMemo(
    () => users.filter((u) => u.role !== 'super_admin'),
    [users]
  );

  const roleCounts: Record<UserRole, number> = useMemo(
    () => ({
      super_admin: 0,
      municipal_encoder: staffAccounts.filter((u) => u.role === 'municipal_encoder').length,
      municipal_assistant: staffAccounts.filter((u) => u.role === 'municipal_assistant').length,
      district_supervisor: staffAccounts.filter((u) => u.role === 'district_supervisor').length,
      province_manager: staffAccounts.filter((u) => u.role === 'province_manager').length,
    }),
    [staffAccounts]
  );

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staffAccounts.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      const muni = municipalities.find((m) => m.id === u.municipalityId);
      return (
        u.name.toLowerCase().includes(q) ||
        u.designation.toLowerCase().includes(q) ||
        (muni?.name || '').toLowerCase().includes(q) ||
        u.municipalityId.toLowerCase().includes(q)
      );
    });
  }, [staffAccounts, roleFilter, staffSearch, municipalities]);

  if (!isSuperAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Only the Super Admin can manage municipalities and assign staff accounts.
      </div>
    );
  }

  const handleRoleSelect = (role: UserRole) => {
    setStaffRole(role);
  };

  const quickAssignSupervisorOrManager = (
    role: 'province_manager' | 'district_supervisor',
    districtName?: string
  ) => {
    setStaffRole(role);
    if (districtName) setSupDistrict(districtName);
    setNotice(null);
    window.setTimeout(() => staffNameInputRef.current?.focus(), 40);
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
      setEncMuniId(res.municipality.id);
      setNotice({ type: 'ok', text: `Municipality of ${chosenName} added to Supabase.` });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not create municipality.' });
    }
  };

  const handleCreateEncoder = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    let scopeTarget = 'all';
    if (staffRole === 'municipal_encoder' || staffRole === 'municipal_assistant') {
      const targetMuni = encMuniId || municipalities[0]?.id;
      if (!targetMuni) {
        setNotice({ type: 'err', text: 'Create a municipality first before assigning municipal staff.' });
        return;
      }
      scopeTarget = targetMuni;
    } else if (staffRole === 'district_supervisor') {
      scopeTarget = supDistrict;
    }

    setEncBusy(true);
    const res = await createEncoderAccount({
      name: encName,
      password: encPassword,
      role: staffRole,
      municipalityId: scopeTarget,
    });
    setEncBusy(false);

    if (res.success && res.user) {
      setEncName('');
      setEncPassword('');
      setNotice({
        type: 'ok',
        text: `Account created for ${res.user.name} (${res.user.designation}).`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not create staff account.' });
    }
  };

  const handleCheckDb = async () => {
    setCheckingDb(true);
    const result = await checkSupabaseHealth();
    setHealth(result);
    setCheckingDb(false);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Super Admin · Municipalities &amp; Independent Encoders
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Register Iloilo municipalities and assign encoders/schedulers who work independently within their assigned LGU.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCheckDb}
          disabled={checkingDb}
          className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checkingDb ? 'animate-spin' : ''}`} />
          <span>{checkingDb ? 'Checking Supabase...' : 'Check Supabase Health'}</span>
        </button>
      </div>

      {/* Super Admin I-UPOD Login Icon Customization */}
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
            <span className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-extrabold tracking-tight shrink-0">
              I-UPOD
            </span>
          )}
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Super Admin Login Icon (&ldquo;I-UPOD&rdquo;)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              This icon appears on the login page header and opens the Super Admin sign-in dialog when clicked.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer">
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
                  const dataUrl = await readAndCompressLogoFile(file, 256);
                  const res = await updateSuperAdminIcon(dataUrl);
                  if (res.success) {
                    setNotice({ type: 'ok', text: 'I-UPOD Super Admin icon updated on login page.' });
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
                  setNotice({ type: 'ok', text: 'Reverted to default I-UPOD text icon.' });
                }
              }}
              className="px-3 py-2 border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 rounded-lg cursor-pointer"
            >
              Reset to Text
            </button>
          )}
        </div>
      </div>

      {health && (
        <div
          className={`p-4 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            health.connected
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {health.connected ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600" />
            )}
            <span>{health.message}</span>
          </div>
          {health.tableCounts && (
            <div className="font-mono-tabular text-[11px] flex flex-wrap gap-3">
              {Object.entries(health.tableCounts).map(([t, c]) => (
                <span key={t}>
                  {t}: <strong>{c}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Provision Municipalities */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-slate-700" />
              <span>1. Add Municipality</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select an Iloilo municipality or type a custom name.
            </p>
          </div>

          <form onSubmit={handleQuickAddCatalog} className="space-y-3 text-xs">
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
                    {item.name} ({item.district})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Or Custom Municipality Name
              </label>
              <input
                type="text"
                value={customMuniName}
                onChange={(e) => setCustomMuniName(e.target.value)}
                placeholder="Leave blank to use selected catalog item"
                className="w-full p-2.5 border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Hall Address</label>
                <input
                  type="text"
                  value={hallAddress}
                  onChange={(e) => setHallAddress(e.target.value)}
                  placeholder="Optional"
                  className="w-full p-2.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Office Contact</label>
                <input
                  type="text"
                  value={contactNum}
                  onChange={(e) => setContactNum(e.target.value)}
                  placeholder="Optional"
                  className="w-full p-2.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={muniBusy}
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{muniBusy ? 'Adding...' : 'Add Municipality'}</span>
            </button>
          </form>

          <div className="pt-3 border-t border-slate-200 space-y-2">
            <h3 className="text-xs font-bold text-slate-700">
              Registered Municipalities ({municipalities.length})
            </h3>
            {municipalities.length === 0 ? (
              <p className="text-xs text-slate-400">None created yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {municipalities.map((m) => (
                  <div key={m.id} className="py-2 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-slate-900">{m.name}</p>
                      <p className="text-[11px] text-slate-500">{m.district}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(`Delete Municipality of ${m.name}?`)) {
                          removeMunicipality(m.id);
                        }
                      }}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Delete Municipality"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Assign Encoders, Supervisors & Managers */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-slate-700" />
              <span>2. Add Encoders, Supervisors &amp; Managers</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Assistant Encoders are sub-accounts created inside each Municipal Encoder&apos;s workspace. Only Super Admin can permanently delete accounts (including Assistant Encoders).
            </p>
          </div>

          {/* One-Click Role Selector Cards (3 Top-Level Provisioned Roles) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            {(
              [
                {
                  role: 'municipal_encoder' as UserRole,
                  title: 'Municipal Encoder',
                  sub: 'Full LGU + Sub-Assistants',
                  Icon: Users,
                },
                {
                  role: 'district_supervisor' as UserRole,
                  title: 'District Supervisor',
                  sub: 'District View-Only',
                  Icon: BarChart3,
                },
                {
                  role: 'province_manager' as UserRole,
                  title: 'Province Manager',
                  sub: 'Province-Wide View',
                  Icon: ShieldCheck,
                },
              ] as const
            ).map(({ role, title, sub, Icon }) => {
              const selected = staffRole === role;
              const count = roleCounts[role];
              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => handleRoleSelect(role)}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                    selected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${selected ? 'text-white' : 'text-sky-700'}`} />
                    <span
                      className={`text-[10px] font-mono-tabular font-bold px-1.5 py-0.5 rounded-md ${
                        selected ? 'bg-white/20 text-white' : 'bg-white text-slate-600 border border-slate-200'
                      }`}
                    >
                      {count}
                    </span>
                  </div>
                  <p className="font-bold mt-1.5 leading-tight">{title}</p>
                  <p className={`text-[10px] leading-tight mt-0.5 ${selected ? 'text-white/80' : 'text-slate-500'}`}>
                    {sub}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Quick-Assign Coverage Bar for Province Manager & District Supervisors I-V */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <p className="text-[11px] font-bold text-slate-700">
              Quick-Add Oversight Coverage (Click any slot to assign)
            </p>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {(() => {
                const activeMgr = staffAccounts.find(
                  (u) => u.role === 'province_manager' && u.status === 'Active'
                );
                return (
                  <button
                    type="button"
                    onClick={() => quickAssignSupervisorOrManager('province_manager')}
                    className={`px-2.5 py-1 rounded-lg border font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                      activeMgr
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-white border-slate-300 text-slate-700 hover:border-slate-900'
                    }`}
                  >
                    <span>Province Manager:</span>
                    <strong>{activeMgr ? activeMgr.name : '+ Add'}</strong>
                  </button>
                );
              })()}

              {ILOILO_DISTRICT_LIST.filter((d) => d !== 'All Districts').map((distName) => {
                const activeSup = staffAccounts.find(
                  (u) =>
                    u.role === 'district_supervisor' &&
                    u.municipalityId === distName &&
                    u.status === 'Active'
                );
                const shortDist = distName.replace(' Congressional District', ' Dist.');
                return (
                  <button
                    key={distName}
                    type="button"
                    onClick={() => quickAssignSupervisorOrManager('district_supervisor', distName)}
                    className={`px-2.5 py-1 rounded-lg border font-semibold flex items-center gap-1 cursor-pointer transition ${
                      activeSup
                        ? 'bg-sky-50 border-sky-200 text-sky-900 hover:bg-sky-100'
                        : 'bg-white border-slate-300 text-slate-700 hover:border-slate-900'
                    }`}
                  >
                    <span>{shortDist}:</span>
                    <strong>{activeSup ? activeSup.name : '+ Add'}</strong>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleCreateEncoder} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(staffRole === 'municipal_encoder' || staffRole === 'municipal_assistant') && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Assigned Municipality *
                  </label>
                  <select
                    required
                    value={encMuniId || municipalities[0]?.id || ''}
                    onChange={(e) => setEncMuniId(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {municipalities.length === 0 ? (
                      <option value="">Create a municipality first</option>
                    ) : (
                      municipalities.map((m) => (
                        <option key={m.id} value={m.id}>
                          Municipality of {m.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              {staffRole === 'district_supervisor' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Concerned District *
                  </label>
                  <select
                    required
                    value={supDistrict}
                    onChange={(e) => setSupDistrict(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {ILOILO_DISTRICT_LIST.filter((d) => d !== 'All Districts').map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {staffRole === 'province_manager' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Jurisdiction
                  </label>
                  <input
                    type="text"
                    readOnly
                    value="Whole Province of Iloilo"
                    className="w-full p-2.5 border border-slate-200 rounded-lg bg-slate-50 text-slate-600"
                  />
                </div>
              )}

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
                  className="w-full p-2.5 border border-slate-300 rounded-lg"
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
                    className="w-full p-2.5 pr-9 border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEncPassword((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showEncPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Role Scope Explanation */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 leading-relaxed">
              {staffRole === 'municipal_encoder' && (
                <span>
                  <strong>Full LGU Access:</strong> Manages couple reconciliation, confidential Part 2 Counselor Reports, schedules, counselors, municipal logo, certificate issuance, and assistant passwords. (Form templates are managed solely by the Super Admin.)
                </span>
              )}
              {staffRole === 'municipal_assistant' && (
                <span>
                  <strong>Limited LGU Access:</strong> Can view municipal files, register walk-ins, share QRs, check in couples &amp; issue Part 2 PINs, enroll into schedules, and print issued certificates. <strong>Cannot</strong> delete records, edit forms, resolve partner conflicts, read confidential Part 2 reports, create/delete schedules, manage counselors, or edit/issue certificates.
                </span>
              )}
              {staffRole === 'district_supervisor' && (
                <span>
                  <strong>View-Only District Access:</strong> Inspects province map statistics locked strictly to their assigned Congressional District and its municipalities. Can also customize their own workspace theme.
                </span>
              )}
              {staffRole === 'province_manager' && (
                <span>
                  <strong>View-Only Province Access:</strong> Inspects live PMOC statistics across all 5 Congressional Districts and every municipality in Iloilo. Can also customize their own workspace theme.
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={
                encBusy ||
                ((staffRole === 'municipal_encoder' || staffRole === 'municipal_assistant') &&
                  municipalities.length === 0)
              }
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg cursor-pointer disabled:opacity-40"
            >
              {encBusy
                ? 'Creating Account...'
                : staffRole === 'district_supervisor'
                ? `Add Supervisor (${supDistrict.replace(' Congressional District', ' District')})`
                : staffRole === 'province_manager'
                ? 'Add Province-Wide Manager'
                : staffRole === 'municipal_assistant'
                ? 'Add Municipal Assistant'
                : 'Add Municipal Encoder'}
            </button>
          </form>

          {/* Assigned Staff Table with Role Filter & Search */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-700">
                Provisioned Accounts ({filteredStaff.length} of {staffAccounts.length})
              </h3>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Search name, LGU, or district..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-full sm:w-56"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {(
                [
                  { id: 'all' as const, label: `All (${staffAccounts.length})` },
                  { id: 'municipal_encoder' as const, label: `Encoders (${roleCounts.municipal_encoder})` },
                  { id: 'municipal_assistant' as const, label: `Assistants (${roleCounts.municipal_assistant})` },
                  { id: 'district_supervisor' as const, label: `Supervisors (${roleCounts.district_supervisor})` },
                  { id: 'province_manager' as const, label: `Managers (${roleCounts.province_manager})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoleFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition ${
                    roleFilter === tab.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filteredStaff.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-200 rounded-xl">
                No matching accounts in this filter.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                      <th className="py-2.5 px-3">Staff Member</th>
                      <th className="py-2.5 px-3">Role &amp; Scope</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(() => {
                      const renderAccountRow = (
                        enc: (typeof staffAccounts)[number],
                        isNestedSub = false
                      ) => {
                        const muni = municipalities.find((m) => m.id === enc.municipalityId);
                        const parentEncoder =
                          enc.role === 'municipal_assistant'
                            ? staffAccounts.find(
                                (u) =>
                                  u.role === 'municipal_encoder' &&
                                  u.municipalityId === enc.municipalityId
                              )
                            : null;
                        const subAssistantsCount =
                          enc.role === 'municipal_encoder'
                            ? staffAccounts.filter(
                                (u) =>
                                  u.role === 'municipal_assistant' &&
                                  u.municipalityId === enc.municipalityId
                              ).length
                            : 0;

                        const roleLabel =
                          enc.role === 'province_manager'
                            ? 'Province Manager (View-Only)'
                            : enc.role === 'district_supervisor'
                            ? 'District Supervisor (View-Only)'
                            : enc.role === 'municipal_assistant'
                            ? 'Assistant Encoder (Sub-Account)'
                            : 'Municipal Encoder';
                        const scopeText =
                          enc.role === 'province_manager'
                            ? 'Whole Province (Districts I–V)'
                            : enc.role === 'district_supervisor'
                            ? enc.municipalityId
                            : enc.role === 'municipal_assistant'
                            ? parentEncoder
                              ? `Sub of ${parentEncoder.name} · ${muni ? muni.name : 'LGU'}`
                              : muni
                              ? `Municipality of ${muni.name}`
                              : 'Unassigned'
                            : muni
                            ? `Municipality of ${muni.name}`
                            : 'Unassigned';

                        return (
                          <tr
                            key={enc.id}
                            className={isNestedSub ? 'bg-slate-50/60' : undefined}
                          >
                            <td className={`py-2.5 px-3 ${isNestedSub ? 'pl-7' : ''}`}>
                              <div className="flex items-center gap-1.5">
                                {isNestedSub && (
                                  <CornerDownRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                                <p className="font-bold text-slate-900">{enc.name}</p>
                                {subAssistantsCount > 0 && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800">
                                    {subAssistantsCount}{' '}
                                    {subAssistantsCount === 1 ? 'Assistant' : 'Assistants'}
                                  </span>
                                )}
                              </div>
                              <p
                                className={`text-[11px] text-slate-500 ${
                                  isNestedSub ? 'pl-5' : ''
                                }`}
                              >
                                {enc.email && !enc.email.endsWith('@iupod.local')
                                  ? `${enc.email} · ${enc.designation}`
                                  : enc.designation}
                              </p>
                            </td>
                            <td className="py-2.5 px-3">
                              <p className="font-semibold text-slate-800">{roleLabel}</p>
                              <p className="text-[11px] text-slate-500">{scopeText}</p>
                            </td>
                            <td className="py-2.5 px-3">
                              <button
                                type="button"
                                onClick={() =>
                                  updateEncoderStatus(
                                    enc.id,
                                    enc.status === 'Active' ? 'Suspended' : 'Active'
                                  )
                                }
                                className={`font-semibold cursor-pointer ${
                                  enc.status === 'Active' ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {enc.status === 'Active' ? 'Active' : 'Inactive'}
                              </button>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                {resetTargetId === enc.id ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="password"
                                      value={newPassValue}
                                      onChange={(e) => setNewPassValue(e.target.value)}
                                      placeholder="New pass (6+)"
                                      className="w-24 px-2 py-1 border border-slate-300 rounded text-[11px]"
                                    />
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
                                      className="px-2 py-1 bg-slate-900 text-white rounded text-[11px] cursor-pointer"
                                    >
                                      Save
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setResetTargetId(enc.id);
                                      setNewPassValue('');
                                    }}
                                    className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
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
                                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  title="Delete Account (Super Admin Only)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      };

                      // Group sub-account Assistant Encoders directly underneath their parent Municipal Encoder when showing All or Encoders
                      if (roleFilter === 'all' || roleFilter === 'municipal_encoder') {
                        const renderedIds = new Set<string>();
                        const rows: React.ReactNode[] = [];
                        for (const acc of filteredStaff) {
                          if (acc.role === 'municipal_assistant') continue;
                          renderedIds.add(acc.id);
                          rows.push(renderAccountRow(acc, false));
                          if (acc.role === 'municipal_encoder') {
                            const subAssistants = staffAccounts.filter(
                              (sub) =>
                                sub.role === 'municipal_assistant' &&
                                sub.municipalityId === acc.municipalityId
                            );
                            for (const sub of subAssistants) {
                              if (!renderedIds.has(sub.id)) {
                                renderedIds.add(sub.id);
                                rows.push(renderAccountRow(sub, true));
                              }
                            }
                          }
                        }
                        // Any remaining unparented assistants (e.g. from search or orphan municipality)
                        for (const acc of filteredStaff) {
                          if (!renderedIds.has(acc.id)) {
                            renderedIds.add(acc.id);
                            rows.push(renderAccountRow(acc, true));
                          }
                        }
                        return rows;
                      }

                      return filteredStaff.map((enc) =>
                        renderAccountRow(enc, enc.role === 'municipal_assistant')
                      );
                    })()}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
