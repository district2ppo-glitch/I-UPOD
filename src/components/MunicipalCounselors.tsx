import React, { useState, useMemo } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { Counselor } from '../types';
import {
  evaluateAccreditationStatus,
  formatAccreditationDate,
  getExpiringCounselorAlerts,
  parseLocalIsoDate,
} from '../utils/counselorAccreditation';
import { formatBirthdayMonthDay } from '../utils/birthdayUtils';
import { DateInputMmDdYyyy } from './DateInputMmDdYyyy';
import { StickyTabHeader } from './StickyTabHeader';
import {
  Plus,
  Edit2,
  Trash2,
  X,
  UserCheck,
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  ArrowRightLeft,
  RotateCcw,
  Cake,
} from 'lucide-react';

const DEPARTMENTS: Counselor['department'][] = [
  'MHO (Health)',
  'MSWDO (Social Welfare)',
  'PPO / PopCom',
  'DepEd / Guidance',
  'NGO Partner',
  'Faith-Based',
];

const LEVELS: Counselor['accreditationLevel'][] = [
  'Level I - Orientor',
  'Level II - Counselor',
  'Master Trainer',
];

export const MunicipalCounselors: React.FC = () => {
  const {
    municipalities,
    visibleMunicipalities,
    activeMunicipalityId,
    isSuperAdmin,
    isMunicipalAssistant,
    isEffectiveDistrictSupervisor,
    counselors,
    counselorLendings,
    canOperateAsEncoderInMunicipality,
    saveCounselor,
    removeCounselor,
    recallLentCounselor,
  } = useIUPOD();

  const editableMunicipalities = useMemo(() => {
    if (isSuperAdmin) return municipalities;
    if (isMunicipalAssistant) return [];
    return visibleMunicipalities.filter((m) => canOperateAsEncoderInMunicipality(m.id));
  }, [isSuperAdmin, isMunicipalAssistant, municipalities, visibleMunicipalities, canOperateAsEncoderInMunicipality]);

  const canManageCounselors =
    !isMunicipalAssistant &&
    (activeMunicipalityId === 'all'
      ? editableMunicipalities.length > 0
      : isSuperAdmin || canOperateAsEncoderInMunicipality(activeMunicipalityId));

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [muniId, setMuniId] = useState(
    activeMunicipalityId !== 'all'
      ? activeMunicipalityId
      : editableMunicipalities[0]?.id || visibleMunicipalities[0]?.id || ''
  );
  const [name, setName] = useState('');
  const [title, setTitle] = useState('PMOC Partner Counselor');
  const [department, setDepartment] = useState<Counselor['department']>('MHO (Health)');
  const [accreditationNumber, setAccreditationNumber] = useState('');
  const [accreditationLevel, setAccreditationLevel] =
    useState<Counselor['accreditationLevel']>('Level II - Counselor');
  const [accreditationDateGranted, setAccreditationDateGranted] = useState('');
  const [accreditationValidUntil, setAccreditationValidUntil] = useState('');
  const [contact, setContact] = useState('');
  const [birthday, setBirthday] = useState('');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');
  const [saving, setSaving] = useState(false);
  const [busyRecallId, setBusyRecallId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const visibleMuniIdSet = useMemo(
    () => new Set(visibleMunicipalities.map((m) => m.id)),
    [visibleMunicipalities]
  );

  const muniById = useMemo(
    () => new Map(municipalities.map((m) => [m.id, m])),
    [municipalities]
  );

  const scopedCounselors = useMemo(() => {
    if (activeMunicipalityId === 'all') {
      if (isSuperAdmin) return counselors;
      return counselors.filter((c) => visibleMuniIdSet.has(c.municipalityId));
    }
    return counselors.filter((c) => c.municipalityId === activeMunicipalityId);
  }, [counselors, activeMunicipalityId, isSuperAdmin, visibleMuniIdSet]);

  const lentInScope = useMemo(() => {
    return counselorLendings
      .filter((l) => {
        if (activeMunicipalityId === 'all') {
          return isSuperAdmin || visibleMuniIdSet.has(l.toMunicipalityId);
        }
        return l.toMunicipalityId === activeMunicipalityId;
      })
      .map((lending) => {
        const counselor = counselors.find((c) => c.id === lending.counselorId);
        return counselor ? { lending, counselor } : null;
      })
      .filter(
        (x): x is { lending: (typeof counselorLendings)[number]; counselor: Counselor } =>
          Boolean(x)
      );
  }, [counselorLendings, counselors, activeMunicipalityId, isSuperAdmin, visibleMuniIdSet]);

  const expiringAlerts = useMemo(
    () => getExpiringCounselorAlerts(scopedCounselors),
    [scopedCounselors]
  );

  const liveFormValidity = useMemo(
    () => evaluateAccreditationStatus(accreditationValidUntil),
    [accreditationValidUntil]
  );

  const openNew = () => {
    setEditingId(undefined);
    setMuniId(
      activeMunicipalityId !== 'all' &&
        (isSuperAdmin || canOperateAsEncoderInMunicipality(activeMunicipalityId))
        ? activeMunicipalityId
        : editableMunicipalities[0]?.id || municipalities[0]?.id || ''
    );
    setName('');
    setTitle('PMOC Partner Counselor');
    setDepartment('MHO (Health)');
    setAccreditationNumber('');
    setAccreditationLevel('Level II - Counselor');
    setAccreditationDateGranted('');
    setAccreditationValidUntil('');
    setContact('');
    setBirthday('');
    setStatus('Active');
    setErrorMsg(null);
    setShowForm(true);
  };

  const openEdit = (c: Counselor) => {
    setEditingId(c.id);
    setMuniId(c.municipalityId);
    setName(c.name);
    setTitle(c.title);
    setDepartment(c.department);
    setAccreditationNumber(c.accreditationNumber);
    setAccreditationLevel(c.accreditationLevel);
    setAccreditationDateGranted(c.accreditationDateGranted || '');
    setAccreditationValidUntil(c.accreditationValidUntil || '');
    setContact(c.contact);
    setBirthday(c.birthday || '');
    setStatus(c.status);
    setErrorMsg(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!muniId) {
      setErrorMsg('Please select a municipality.');
      return;
    }
    const grantedDate = parseLocalIsoDate(accreditationDateGranted);
    const validUntilDate = parseLocalIsoDate(accreditationValidUntil);
    if (grantedDate && validUntilDate && validUntilDate.getTime() < grantedDate.getTime()) {
      setErrorMsg('Accreditation validity date must be on or after the Date Granted.');
      return;
    }

    setSaving(true);
    const res = await saveCounselor({
      id: editingId,
      municipalityId: muniId,
      name,
      title,
      department,
      accreditationNumber,
      accreditationLevel,
      accreditationDateGranted,
      accreditationValidUntil,
      contact,
      birthday: birthday.trim() || undefined,
      status,
    });
    setSaving(false);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to save counselor.');
      return;
    }
    setShowForm(false);
  };

  if (isMunicipalAssistant) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-1.5">
        <p className="text-sm font-bold text-slate-900">Access Restricted</p>
        <p className="text-xs text-slate-500">
          The Counselor Editor and Partner Counselors Directory can only be accessed by the Municipal Encoder.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <StickyTabHeader
        mobileTitle="Partner Counselors"
        mobileQuickActions={
          canManageCounselors ? (
            <button
              type="button"
              disabled={visibleMunicipalities.length === 0}
              onClick={openNew}
              className="p-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg cursor-pointer disabled:opacity-40"
              title="Appoint Partner Counselor"
              aria-label="Appoint Partner Counselor"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          ) : undefined
        }
      >
      <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">
            Partner Counselors Directory
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 hidden md:block">
            Appoint and maintain accredited PMOC counselors and track accreditation validity dates.
          </p>
        </div>

        {canManageCounselors && (
          <button
            type="button"
            disabled={visibleMunicipalities.length === 0}
            onClick={openNew}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Appoint Partner Counselor</span>
          </button>
        )}
      </div>
      </StickyTabHeader>

      {!canManageCounselors && (
        <div className="bg-slate-100 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700">
          <strong>Read-Only Directory:</strong> Appointing, editing, or removing partner counselors is restricted to the Municipal Encoder or Super Admin.
        </div>
      )}

      {/* 6-Month Accreditation Renewal Notification Banner */}
      {expiringAlerts.length > 0 && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <Bell className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <h2 className="text-xs font-bold text-amber-950">
                Accreditation Renewal Alert ({expiringAlerts.length}{' '}
                {expiringAlerts.length === 1 ? 'Counselor' : 'Counselors'})
              </h2>
              <p className="text-xs text-amber-900/90 mt-0.5">
                The following active partner counselor accreditations have expired or will expire within 6 months. Please coordinate accreditation renewal.
              </p>
            </div>
          </div>

          <div className="divide-y divide-amber-200/80 border-t border-amber-200/80 pt-1">
            {expiringAlerts.map(({ counselor, status: validity }) => {
              const muni = municipalities.find((m) => m.id === counselor.municipalityId);
              const isExpired = validity.state === 'expired';
              return (
                <div
                  key={counselor.id}
                  className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-slate-900">{counselor.name}</span>
                    {muni && activeMunicipalityId === 'all' && (
                      <span className="text-slate-600"> · {muni.name}</span>
                    )}
                    {counselor.accreditationNumber && (
                      <span className="font-mono-tabular text-slate-600">
                        {' '}
                        · {counselor.accreditationNumber}
                      </span>
                    )}
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                      <span className="text-slate-700">
                        Valid until{' '}
                        <strong className="font-mono-tabular">
                          {formatAccreditationDate(counselor.accreditationValidUntil)}
                        </strong>
                      </span>
                      <span
                        className={`font-semibold ${
                          isExpired ? 'text-rose-700' : 'text-amber-800'
                        }`}
                      >
                        · {validity.detail}
                      </span>
                    </div>
                  </div>

                  {(isSuperAdmin || canOperateAsEncoderInMunicipality(counselor.municipalityId)) && (
                    <button
                      type="button"
                      onClick={() => openEdit(counselor)}
                      className="self-start sm:self-auto px-3 py-1.5 text-[11px] font-semibold bg-white border border-amber-300 hover:bg-amber-100/70 text-amber-950 rounded-lg cursor-pointer shrink-0"
                    >
                      Update Validity
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-slate-700" />
              <span>{editingId ? 'Update Partner Counselor' : 'Appoint New Partner Counselor'}</span>
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-slate-400 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {(isSuperAdmin || editableMunicipalities.length > 1) &&
              activeMunicipalityId === 'all' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Municipality *
                  </label>
                  <select
                    required
                    value={muniId}
                    onChange={(e) => setMuniId(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {editableMunicipalities.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Dr. Elena Santos, RSW"
                className="w-full p-2.5 border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Official Role / Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Partner Agency</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value as Counselor['department'])}
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Accreditation No.</label>
              <input
                type="text"
                value={accreditationNumber}
                onChange={(e) => setAccreditationNumber(e.target.value)}
                placeholder="e.g., PMOC-R06-2026-014"
                className="w-full p-2.5 border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Accreditation Level</label>
              <select
                value={accreditationLevel}
                onChange={(e) =>
                  setAccreditationLevel(e.target.value as Counselor['accreditationLevel'])
                }
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
              >
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Date Granted (Accreditation)
              </label>
              <DateInputMmDdYyyy
                value={accreditationDateGranted}
                onChange={setAccreditationDateGranted}
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Accreditation Validity (Valid Until)
              </label>
              <DateInputMmDdYyyy
                value={accreditationValidUntil}
                min={accreditationDateGranted || undefined}
                onChange={setAccreditationValidUntil}
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
              />
              {accreditationValidUntil &&
                (liveFormValidity.state === 'expired' ||
                  liveFormValidity.state === 'expiring_soon') && (
                  <p
                    className={`mt-1 text-[11px] font-semibold flex items-center gap-1 ${
                      liveFormValidity.state === 'expired'
                        ? 'text-rose-700'
                        : 'text-amber-700'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>
                      {liveFormValidity.state === 'expired'
                        ? `${liveFormValidity.detail} — renewal required.`
                        : `${liveFormValidity.detail} (within 6-month alert window).`}
                    </span>
                  </p>
                )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Contact Number</label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="09XX XXX XXXX"
                className="w-full p-2.5 border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Birthday (Calendar &amp; Marquee)
              </label>
              <DateInputMmDdYyyy
                value={birthday}
                onChange={setBirthday}
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'Active' | 'Inactive')}
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Counselor'}
            </button>
          </div>
        </form>
      )}

      {/* Directory List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {scopedCounselors.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">
              No partner counselors appointed yet
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Add accredited counselors from MHO, MSWDO, PopCom, or partner agencies so you can assign them to PMOC schedules.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Counselor Name</th>
                  <th className="py-3 px-4">Agency &amp; Level</th>
                  <th className="py-3 px-4">Accreditation</th>
                  <th className="py-3 px-4">Date Granted &amp; Validity</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Status</th>
                  {canManageCounselors && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedCounselors.map((c) => {
                  const muni = municipalities.find((m) => m.id === c.municipalityId);
                  const validity = evaluateAccreditationStatus(c.accreditationValidUntil);
                  const isActiveAlert =
                    c.status === 'Active' &&
                    (validity.state === 'expired' || validity.state === 'expiring_soon');

                  return (
                    <tr
                      key={c.id}
                      className={
                        isActiveAlert && validity.state === 'expired'
                          ? 'bg-rose-50/45 hover:bg-rose-50/70'
                          : isActiveAlert && validity.state === 'expiring_soon'
                          ? 'bg-amber-50/45 hover:bg-amber-50/70'
                          : 'hover:bg-slate-50/60'
                      }
                    >
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900">{c.name}</p>
                        <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>
                            {c.title}
                            {muni ? ` · ${muni.name}` : ''}
                          </span>
                          {c.birthday && (
                            <span className="inline-flex items-center gap-1 text-pink-700 font-semibold">
                              <Cake className="w-3 h-3 shrink-0" />
                              <span>{formatBirthdayMonthDay(c.birthday)}</span>
                            </span>
                          )}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-slate-800">{c.department}</p>
                        <p className="text-[11px] text-slate-500">{c.accreditationLevel}</p>
                      </td>
                      <td className="py-3.5 px-4 font-mono-tabular text-slate-700">
                        {c.accreditationNumber || '—'}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          <div className="text-[11px] text-slate-600">
                            <span className="text-slate-400">Granted:</span>{' '}
                            <span className="font-mono-tabular font-medium text-slate-700">
                              {formatAccreditationDate(c.accreditationDateGranted)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600">
                            <span className="text-slate-400">Valid until:</span>{' '}
                            <span className="font-mono-tabular font-semibold text-slate-900">
                              {formatAccreditationDate(c.accreditationValidUntil)}
                            </span>
                          </div>
                          {validity.state === 'expired' && (
                            <p className="text-[11px] font-semibold text-rose-700 flex items-center gap-1 pt-0.5">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>{validity.detail}</span>
                            </p>
                          )}
                          {validity.state === 'expiring_soon' && (
                            <p className="text-[11px] font-semibold text-amber-800 flex items-center gap-1 pt-0.5">
                              <CalendarClock className="w-3 h-3 shrink-0" />
                              <span>{validity.detail}</span>
                            </p>
                          )}
                          {validity.state === 'valid' && (
                            <p className="text-[11px] font-medium text-emerald-700 flex items-center gap-1 pt-0.5">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>{validity.detail}</span>
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 font-mono-tabular">
                        {c.contact || '—'}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-800">{c.status}</td>
                      {canManageCounselors && (
                        <td className="py-3.5 px-4 text-right">
                          {isSuperAdmin || canOperateAsEncoderInMunicipality(c.municipalityId) ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEdit(c)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
                                title="Edit"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirm(`Remove counselor ${c.name}?`)) {
                                    removeCounselor(c.id);
                                  }
                                }}
                                className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                                title="Remove"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">View only</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Lent / Cross-Municipality Counselors Roster */}
      {lentInScope.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <ArrowRightLeft className="w-4 h-4 text-sky-700 shrink-0" />
                <span>Lent / Detailed Counselors ({lentInScope.length})</span>
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Accredited counselors temporarily detailed from another municipality in the district. They are automatically available in PMOC Hub and PMOC Schedules.
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {lentInScope.map(({ lending, counselor }) => {
              const fromMuni = muniById.get(lending.fromMunicipalityId);
              const toMuni = muniById.get(lending.toMunicipalityId);
              const canRecall = isSuperAdmin || isEffectiveDistrictSupervisor;
              return (
                <div
                  key={lending.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">{counselor.name}</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-[11px] font-semibold text-sky-800">
                        <ArrowRightLeft className="w-3 h-3" />
                        <span>
                          Lent from {fromMuni?.name || 'Home LGU'}
                          {activeMunicipalityId === 'all' && toMuni ? ` → ${toMuni.name}` : ''}
                        </span>
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {counselor.title} · {counselor.department}
                      {counselor.accreditationNumber
                        ? ` · Accred. ${counselor.accreditationNumber}`
                        : ''}
                    </p>
                    {lending.note && (
                      <p className="text-[11px] text-slate-500">Note: {lending.note}</p>
                    )}
                    <p className="text-[10.5px] text-slate-400">
                      Assigned by {lending.assignedBy}
                    </p>
                  </div>

                  {canRecall && (
                    <button
                      type="button"
                      disabled={busyRecallId === lending.id}
                      onClick={async () => {
                        setBusyRecallId(lending.id);
                        await recallLentCounselor(lending.id);
                        setBusyRecallId(null);
                      }}
                      className="self-start sm:self-auto px-3 py-1.5 border border-slate-300 hover:border-rose-300 bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{busyRecallId === lending.id ? 'Recalling...' : 'Recall'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
