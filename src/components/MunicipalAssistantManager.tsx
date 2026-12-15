import React, { useMemo, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import {
  KeyRound,
  UserPlus,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  ShieldCheck,
  Power,
} from 'lucide-react';

export const MunicipalAssistantManager: React.FC = () => {
  const {
    currentUser,
    isMunicipalEncoder,
    activeMunicipality,
    users,
    createEncoderAccount,
    updateEncoderStatus,
    resetEncoderPassword,
  } = useIUPOD();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [newPass, setNewPass] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [savingPass, setSavingPass] = useState(false);

  // Quick-add Assistant Encoder sub-account state (name + password only)
  const [showAddForm, setShowAddForm] = useState(false);
  const [astName, setAstName] = useState('');
  const [astPassword, setAstPassword] = useState('');
  const [showAddPass, setShowAddPass] = useState(false);
  const [adding, setAdding] = useState(false);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const assistants = useMemo(() => {
    if (!currentUser) return [];
    return users.filter(
      (u) =>
        u.role === 'municipal_assistant' &&
        u.municipalityId === currentUser.municipalityId
    );
  }, [users, currentUser]);

  if (!isMunicipalEncoder || !currentUser) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Only the primary Municipal Encoder can manage Assistant Encoder sub-accounts.
      </div>
    );
  }

  const muniName = activeMunicipality
    ? `Municipality of ${activeMunicipality.name}`
    : 'your municipality';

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
      municipalityId: currentUser.municipalityId,
      designation: `Assistant Encoder (Sub of ${currentUser.name})`,
    });
    setAdding(false);
    if (res.success && res.user) {
      setAstName('');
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
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Assistant Encoders · Sub-Accounts ({muniName})
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Assistant Encoders operate as sub-accounts under <strong>{currentUser.name}</strong>. Add assistants, edit their passwords, or switch them to <strong>Inactive</strong> mode anytime. Only the Provincial Super Admin has authority to permanently delete accounts.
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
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
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Sub-Account Assistant Encoders ({assistants.length})
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Put an assistant into Inactive mode to temporarily pause their access.
              </p>
            </div>
          </div>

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
                    <th className="py-3 px-4">Access Mode</th>
                    <th className="py-3 px-4 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {assistants.map((ast) => {
                    const isActive = ast.status === 'Active';
                    return (
                      <tr key={ast.id}>
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-slate-900">{ast.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {ast.email && !ast.email.endsWith('@iupod.local')
                              ? `${ast.email} · ${ast.designation}`
                              : ast.designation}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                                isActive
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : 'bg-rose-50 border-rose-200 text-rose-700'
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
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold rounded-lg cursor-pointer"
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
                <li>Enroll couples into existing schedules</li>
                <li>Print certificates already issued by Encoder</li>
              </ul>
            </div>
            <div className="pt-2 border-t border-slate-100">
              <p className="font-bold text-slate-900">Restricted to Municipal Encoder &amp; Super Admin:</p>
              <ul className="list-disc list-inside text-slate-600 space-y-0.5 mt-1">
                <li>Read confidential Part 2 Counselor Reports</li>
                <li>Resolve Part 1 partner discrepancies</li>
                <li>Manage schedules, counselors &amp; certificates</li>
                <li>Add Assistant Encoders or set them Inactive</li>
                <li>Only Super Admin can permanently delete accounts</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
