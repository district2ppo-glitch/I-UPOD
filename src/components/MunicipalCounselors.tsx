import React, { useState, useMemo } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { Counselor } from '../types';
import { Plus, Edit2, Trash2, X, UserCheck } from 'lucide-react';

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
    isViewOnly,
    isMunicipalAssistant,
    counselors,
    saveCounselor,
    removeCounselor,
  } = useIUPOD();

  const canManageCounselors = !isViewOnly && !isMunicipalAssistant;

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [muniId, setMuniId] = useState(
    activeMunicipalityId !== 'all' ? activeMunicipalityId : visibleMunicipalities[0]?.id || ''
  );
  const [name, setName] = useState('');
  const [title, setTitle] = useState('PMOC Partner Counselor');
  const [department, setDepartment] = useState<Counselor['department']>('MHO (Health)');
  const [accreditationNumber, setAccreditationNumber] = useState('');
  const [accreditationLevel, setAccreditationLevel] =
    useState<Counselor['accreditationLevel']>('Level II - Counselor');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const visibleMuniIdSet = useMemo(
    () => new Set(visibleMunicipalities.map((m) => m.id)),
    [visibleMunicipalities]
  );

  const scopedCounselors = useMemo(() => {
    if (activeMunicipalityId === 'all') {
      if (isSuperAdmin) return counselors;
      return counselors.filter((c) => visibleMuniIdSet.has(c.municipalityId));
    }
    return counselors.filter((c) => c.municipalityId === activeMunicipalityId);
  }, [counselors, activeMunicipalityId, isSuperAdmin, visibleMuniIdSet]);

  const openNew = () => {
    setEditingId(undefined);
    setMuniId(activeMunicipalityId !== 'all' ? activeMunicipalityId : municipalities[0]?.id || '');
    setName('');
    setTitle('PMOC Partner Counselor');
    setDepartment('MHO (Health)');
    setAccreditationNumber('');
    setAccreditationLevel('Level II - Counselor');
    setContact('');
    setEmail('');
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
    setContact(c.contact);
    setEmail(c.email);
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
    setSaving(true);
    const res = await saveCounselor({
      id: editingId,
      municipalityId: muniId,
      name,
      title,
      department,
      accreditationNumber,
      accreditationLevel,
      contact,
      email,
      status,
    });
    setSaving(false);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to save counselor.');
      return;
    }
    setShowForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Partner Counselors Directory
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Appoint and maintain accredited PMOC counselors independent to your municipality.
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

      {!canManageCounselors && (
        <div className="bg-slate-100 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700">
          <strong>Read-Only Directory:</strong> Appointing, editing, or removing partner counselors is restricted to the Municipal Encoder or Super Admin.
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
            {isSuperAdmin && activeMunicipalityId === 'all' && (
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
                  {municipalities.map((m) => (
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
              <label className="block font-semibold text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="counselor@lgu.gov.ph"
                className="w-full p-2.5 border border-slate-300 rounded-lg"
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
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Status</th>
                  {canManageCounselors && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedCounselors.map((c) => {
                  const muni = municipalities.find((m) => m.id === c.municipalityId);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900">{c.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {c.title}
                          {muni ? ` · ${muni.name}` : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-slate-800">{c.department}</p>
                        <p className="text-[11px] text-slate-500">{c.accreditationLevel}</p>
                      </td>
                      <td className="py-3.5 px-4 font-mono-tabular text-slate-700">
                        {c.accreditationNumber || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        <div>{c.contact || '—'}</div>
                        <div className="text-[11px] text-slate-400">{c.email}</div>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-800">{c.status}</td>
                      {canManageCounselors && (
                        <td className="py-3.5 px-4 text-right">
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
    </div>
  );
};
