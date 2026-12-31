import React, { useMemo, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { StickyTabHeader } from './StickyTabHeader';
import {
  getUserAssignedDistricts,
  getUserAssignedMunicipalityIds,
  isDistrictScopeToken,
  parseStaffScopes,
} from '../utils/staffScopeUtils';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

export const StaffAssignmentsConsole: React.FC = () => {
  const {
    currentUser,
    municipalities,
    visibleMunicipalities,
    users,
    counselors,
    isSuperAdmin,
    isProvinceManager,
    isDistrictSupervisor,
    isTempDistrictSupervisor,
    isEffectiveDistrictSupervisor,
    tempSupervisedDistricts,
    supervisedDistricts,
    vacantDistricts,
    temporaryAssignments,
    counselorLendings,
    assignTemporaryEncoderMunicipality,
    assignSupervisorScope,
    assignTemporaryDistrictSupervisor,
    revertTemporaryAssignment,
    lendCounselorToMunicipality,
    recallLentCounselor,
  } = useIUPOD();

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Per-row inline selector state
  const [encoderTargetMuniById, setEncoderTargetMuniById] = useState<Record<string, string>>({});
  const [supervisorTargetScopeById, setSupervisorTargetScopeById] = useState<
    Record<string, string>
  >({});
  const [vacantDistrictEncoderByDist, setVacantDistrictEncoderByDist] = useState<
    Record<string, string>
  >({});

  // Cross-municipality counselor lending form state
  const [lendCounselorId, setLendCounselorId] = useState<string>('');
  const [lendTargetMuniId, setLendTargetMuniId] = useState<string>('');
  const [lendNote, setLendNote] = useState<string>('');

  const muniById = useMemo(
    () => new Map(municipalities.map((m) => [m.id, m])),
    [municipalities]
  );

  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const counselorById = useMemo(
    () => new Map(counselors.map((c) => [c.id, c])),
    [counselors]
  );

  const allDistricts = useMemo(() => {
    return Array.from(new Set(municipalities.map((m) => m.district).filter(Boolean))).sort(
      (a, b) => a.localeCompare(b, undefined, { numeric: true })
    );
  }, [municipalities]);

  const vacantDistrictSet = useMemo(() => new Set(vacantDistricts), [vacantDistricts]);

  // Municipalities inside the caller's supervised scope (for District Supervisor / Temp District Supervisor / Super Admin)
  const supervisedMunicipalities = useMemo(() => {
    if (isSuperAdmin) return [...municipalities].sort((a, b) => a.name.localeCompare(b.name));
    if (isDistrictSupervisor) {
      return [...visibleMunicipalities].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (isTempDistrictSupervisor) {
      const distSet = new Set(tempSupervisedDistricts);
      return municipalities
        .filter((m) => distSet.has(m.district))
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    return [];
  }, [
    isSuperAdmin,
    isDistrictSupervisor,
    isTempDistrictSupervisor,
    municipalities,
    visibleMunicipalities,
    tempSupervisedDistricts,
  ]);

  const supervisedMuniIdSet = useMemo(
    () => new Set(supervisedMunicipalities.map((m) => m.id)),
    [supervisedMunicipalities]
  );

  // District Encoders eligible for temporary cross-LGU assignments
  const districtEncoders = useMemo(() => {
    return users
      .filter((u) => {
        if (u.role !== 'municipal_encoder') return false;
        if (isSuperAdmin) return true;
        return getUserAssignedMunicipalityIds(u).some((mId) => supervisedMuniIdSet.has(mId));
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [users, isSuperAdmin, supervisedMuniIdSet]);

  // District Assistant Encoders (strictly read-only / locked to single LGU)
  const districtAssistants = useMemo(() => {
    return users
      .filter((u) => {
        if (u.role !== 'municipal_assistant') return false;
        if (isSuperAdmin) return true;
        return getUserAssignedMunicipalityIds(u).some((mId) => supervisedMuniIdSet.has(mId));
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [users, isSuperAdmin, supervisedMuniIdSet]);

  // Active counselors inside supervised district(s) eligible for lending
  const districtActiveCounselors = useMemo(() => {
    return counselors
      .filter(
        (c) =>
          c.status === 'Active' && (isSuperAdmin || supervisedMuniIdSet.has(c.municipalityId))
      )
      .sort((a, b) => {
        const mA = muniById.get(a.municipalityId)?.name || '';
        const mB = muniById.get(b.municipalityId)?.name || '';
        if (mA !== mB) return mA.localeCompare(mB);
        return a.name.localeCompare(b.name);
      });
  }, [counselors, isSuperAdmin, supervisedMuniIdSet, muniById]);

  // Active counselor lendings visible in the caller's supervised scope
  const visibleLendings = useMemo(() => {
    return counselorLendings
      .filter(
        (l) =>
          isSuperAdmin ||
          supervisedMuniIdSet.has(l.toMunicipalityId) ||
          supervisedMuniIdSet.has(l.fromMunicipalityId)
      )
      .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));
  }, [counselorLendings, isSuperAdmin, supervisedMuniIdSet]);

  // All District Supervisors (for Province Manager / Super Admin)
  const allSupervisors = useMemo(() => {
    return users
      .filter((u) => u.role === 'district_supervisor')
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [users]);

  // All active Municipal Encoders province-wide (for Manager appointing Temporary District Supervisor)
  const allActiveEncoders = useMemo(() => {
    return users
      .filter((u) => u.role === 'municipal_encoder' && u.status === 'Active')
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [users]);

  const selectedLendCounselor = useMemo(
    () => districtActiveCounselors.find((c) => c.id === lendCounselorId) || null,
    [districtActiveCounselors, lendCounselorId]
  );

  const lendTargetOptions = useMemo(() => {
    if (!selectedLendCounselor) return supervisedMunicipalities;
    const fromMuni = muniById.get(selectedLendCounselor.municipalityId);
    return supervisedMunicipalities.filter((m) => {
      if (m.id === selectedLendCounselor.municipalityId) return false;
      if (!isSuperAdmin && fromMuni && m.district !== fromMuni.district) return false;
      return true;
    });
  }, [selectedLendCounselor, supervisedMunicipalities, muniById, isSuperAdmin]);

  const formatScopeLabel = (scopeToken: string): string => {
    if (isDistrictScopeToken(scopeToken)) {
      return scopeToken.replace(' Congressional District', ' District');
    }
    return muniById.get(scopeToken)?.name || scopeToken;
  };

  const handleAssignTempEncoder = async (encoderId: string) => {
    const targetMuniId = encoderTargetMuniById[encoderId];
    if (!targetMuniId) return;
    setNotice(null);
    setBusyKey(`enc_${encoderId}`);
    const res = await assignTemporaryEncoderMunicipality(encoderId, targetMuniId);
    setBusyKey(null);
    if (!res.success) {
      setNotice({ type: 'err', text: res.error || 'Could not assign temporary municipality.' });
      return;
    }
    const enc = userById.get(encoderId);
    const muni = muniById.get(targetMuniId);
    setEncoderTargetMuniById((prev) => ({ ...prev, [encoderId]: '' }));
    setNotice({
      type: 'ok',
      text: `Assigned ${enc?.name || 'Encoder'} to Municipality of ${muni?.name || 'selected LGU'}. Only their name, profile, and password carry over — they must sign out and click ${muni?.name || 'that municipality'} on the Login Map to operate as Acting Municipal Encoder.`,
    });
  };

  const handleAssignSupervisorScope = async (supervisorId: string) => {
    const targetScope = supervisorTargetScopeById[supervisorId];
    if (!targetScope) return;
    setNotice(null);
    setBusyKey(`sup_${supervisorId}`);
    const res = await assignSupervisorScope(supervisorId, targetScope);
    setBusyKey(null);
    if (!res.success) {
      setNotice({ type: 'err', text: res.error || 'Could not assign scope to Supervisor.' });
      return;
    }
    const sup = userById.get(supervisorId);
    setSupervisorTargetScopeById((prev) => ({ ...prev, [supervisorId]: '' }));
    const isDist = isDistrictScopeToken(targetScope);
    setNotice({
      type: 'ok',
      text: `Assigned ${sup?.name || 'Supervisor'} to ${formatScopeLabel(targetScope)} (Temporary). Only their name, profile, and password carry over — they must sign out and click ${formatScopeLabel(targetScope)} on the Login Map to operate as ${isDist ? 'Acting District Supervisor' : 'Acting Municipal Encoder'}.`,
    });
  };

  const handleAppointTempDistrictSupervisor = async (
    district: string,
    targetUserId: string
  ) => {
    if (!targetUserId) return;
    setNotice(null);
    setBusyKey(`tdsup_${district}`);
    const res = await assignTemporaryDistrictSupervisor(district, targetUserId);
    setBusyKey(null);
    if (!res.success) {
      setNotice({
        type: 'err',
        text: res.error || 'Could not appoint Temporary District Supervisor.',
      });
      return;
    }
    const appointed = userById.get(targetUserId);
    setVacantDistrictEncoderByDist((prev) => ({ ...prev, [district]: '' }));
    setNotice({
      type: 'ok',
      text: `${appointed?.name || 'Staff member'} is now assigned as Acting District Supervisor for ${district}. To enter District Supervisor view, they must sign out and click ${district} on the Login Map using their password.`,
    });
  };

  const handleRevertAssignment = async (assignmentId: string, summaryLabel: string) => {
    setNotice(null);
    setBusyKey(`rev_${assignmentId}`);
    const res = await revertTemporaryAssignment(assignmentId);
    setBusyKey(null);
    if (!res.success) {
      setNotice({ type: 'err', text: res.error || 'Could not revert temporary assignment.' });
      return;
    }
    setNotice({
      type: 'ok',
      text: `Reverted temporary assignment: ${summaryLabel}.`,
    });
  };

  const handleLendCounselor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lendCounselorId || !lendTargetMuniId) return;
    setNotice(null);
    setBusyKey('lend_counselor');
    const res = await lendCounselorToMunicipality(lendCounselorId, lendTargetMuniId, lendNote);
    setBusyKey(null);
    if (!res.success) {
      setNotice({ type: 'err', text: res.error || 'Could not lend counselor.' });
      return;
    }
    const c = counselorById.get(lendCounselorId);
    const toM = muniById.get(lendTargetMuniId);
    setLendCounselorId('');
    setLendTargetMuniId('');
    setLendNote('');
    setNotice({
      type: 'ok',
      text: `Lent ${c?.name || 'Counselor'} to Municipality of ${toM?.name || 'target LGU'}. They now appear in ${toM?.name || 'that LGU'}’s active counselor roster and schedules.`,
    });
  };

  const handleRecallCounselor = async (lendingId: string, label: string) => {
    setNotice(null);
    setBusyKey(`recall_${lendingId}`);
    const res = await recallLentCounselor(lendingId);
    setBusyKey(null);
    if (!res.success) {
      setNotice({ type: 'err', text: res.error || 'Could not recall counselor.' });
      return;
    }
    setNotice({
      type: 'ok',
      text: `Recalled ${label} back to their home municipality only.`,
    });
  };

  const showManagerSection = isProvinceManager || isSuperAdmin;
  const showSupervisorSection = isEffectiveDistrictSupervisor || isSuperAdmin;

  const activeTempCount = useMemo(() => {
    if (isSuperAdmin || isProvinceManager) return temporaryAssignments.length;
    return temporaryAssignments.filter(
      (ta) => ta.kind === 'encoder_temp_muni' && supervisedMuniIdSet.has(ta.targetScope)
    ).length;
  }, [isSuperAdmin, isProvinceManager, temporaryAssignments, supervisedMuniIdSet]);

  return (
    <div className="space-y-5">
      {/* Frozen Page Header */}
      <StickyTabHeader
        mobileTitle="Staff Assignments"
        mobileBadge={
          <span className="px-1.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-mono-tabular font-bold text-slate-700">
            {activeTempCount} Temp
          </span>
        }
      >
      <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">Staff Assignments &amp; Delegation</h1>
          <p className="text-xs text-slate-500 mt-0.5 max-w-3xl hidden md:block">
            {showManagerSection && showSupervisorSection
              ? 'Manage District Supervisor assignments, fill vacant Congressional Districts with Temporary Supervisors, temporarily assign Encoders across municipalities, and lend counselors inside your supervised district.'
              : showManagerSection
              ? 'Reassign District Supervisors to other municipalities or districts, and appoint an active Encoder or yourself as Temporary District Supervisor whenever a district has no active Supervisor.'
              : 'Temporarily assign Municipal Encoders to cover additional municipalities and lend active counselors across municipalities within your district. Assistant Encoders remain locked to their single home municipality.'}
          </p>
          {isTempDistrictSupervisor && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-2.5 py-1">
              <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>
                Acting as Temporary District Supervisor for:{' '}
                {tempSupervisedDistricts.join(', ')}
              </span>
            </p>
          )}
        </div>

        {/* Crisp Tabular Summary Metrics */}
        <div className="grid grid-cols-3 gap-2.5 shrink-0">
          <div className="px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50/70">
            <p className="text-[11px] font-medium text-slate-500">Temporary Roles</p>
            <p className="text-lg font-bold text-slate-900 font-mono-tabular leading-tight">
              {activeTempCount}
            </p>
          </div>
          {showSupervisorSection && (
            <div className="px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50/70">
              <p className="text-[11px] font-medium text-slate-500">Lent Counselors</p>
              <p className="text-lg font-bold text-slate-900 font-mono-tabular leading-tight">
                {visibleLendings.length}
              </p>
            </div>
          )}
          {showManagerSection ? (
            <div className="px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50/70">
              <p className="text-[11px] font-medium text-slate-500">Vacant Districts</p>
              <p
                className={`text-lg font-bold font-mono-tabular leading-tight ${
                  vacantDistricts.length > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {vacantDistricts.length}
              </p>
            </div>
          ) : (
            <div className="px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50/70">
              <p className="text-[11px] font-medium text-slate-500">District LGUs</p>
              <p className="text-lg font-bold text-slate-900 font-mono-tabular leading-tight">
                {supervisedMunicipalities.length}
              </p>
            </div>
          )}
        </div>
      </div>
      </StickyTabHeader>

      {/* Inline Feedback Notice */}
      {notice && (
        <div
          className={`rounded-xl p-3.5 text-xs flex items-center justify-between gap-3 border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <div className="flex items-start gap-2">
            {notice.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* PROVINCE MANAGER SECTION: Vacant Districts & Supervisor Scopes     */}
      {/* ================================================================= */}
      {showManagerSection && (
        <div className="space-y-5">
          {/* A. District Supervision Coverage & Vacant District Temporary Supervisor */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-sky-700" />
                  <span>Congressional District Coverage &amp; Temporary Supervisors</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  When a district has no active permanent District Supervisor, appoint an active
                  Municipal Encoder or yourself as Acting District Supervisor. Only their name,
                  details, and password are linked — they still click the District on the Login Map
                  to view and operate as District Supervisor.
                </p>
              </div>
              <span className="text-xs font-mono-tabular text-slate-600">
                {allDistricts.length} Districts · {vacantDistricts.length} Vacant
              </span>
            </div>

            {allDistricts.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 text-center">
                No Congressional Districts with registered municipalities yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {allDistricts.map((dist) => {
                  const distMunis = municipalities.filter((m) => m.district === dist);
                  const permSupervisors = users.filter(
                    (u) =>
                      u.role === 'district_supervisor' &&
                      u.status === 'Active' &&
                      getUserAssignedDistricts(u).includes(dist)
                  );
                  const isVacant = vacantDistrictSet.has(dist);
                  const activeTempSup = temporaryAssignments.find(
                    (ta) => ta.kind === 'temp_district_supervisor' && ta.targetScope === dist
                  );
                  const activeTempUser = activeTempSup
                    ? userById.get(activeTempSup.userId)
                    : null;
                  const isSelfActing = Boolean(
                    activeTempSup && currentUser && activeTempSup.userId === currentUser.id
                  );
                  const isBusy =
                    busyKey === `tdsup_${dist}` ||
                    (activeTempSup ? busyKey === `rev_${activeTempSup.id}` : false);

                  return (
                    <div
                      key={dist}
                      className="px-5 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900">{dist}</h3>
                          <span className="text-xs text-slate-400">·</span>
                          <span className="text-xs text-slate-600 font-mono-tabular">
                            {distMunis.length} {distMunis.length === 1 ? 'Municipality' : 'Municipalities'}
                          </span>
                          {!isVacant ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Permanent Supervisor Active</span>
                            </span>
                          ) : activeTempUser ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-950 bg-amber-50 border border-amber-300 rounded-md px-2 py-0.5">
                              <Clock className="w-3 h-3 text-amber-700" />
                              <span>Temporary Supervisor Active</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-md px-2 py-0.5">
                              <AlertCircle className="w-3 h-3 text-amber-700" />
                              <span>Vacant — No Permanent Supervisor</span>
                            </span>
                          )}
                        </div>

                        {!isVacant ? (
                          <p className="text-xs text-slate-600">
                            Supervisor:{' '}
                            <strong className="text-slate-900">
                              {permSupervisors.map((u) => u.name).join(', ')}
                            </strong>
                          </p>
                        ) : activeTempSup && activeTempUser ? (
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700 pt-0.5">
                            <span>
                              Acting Temporary Supervisor:{' '}
                              <strong className="text-slate-900">{activeTempUser.name}</strong> (
                              {activeTempUser.role === 'province_manager'
                                ? 'Province Manager — Self'
                                : 'Municipal Encoder'}
                              )
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-[11px] text-slate-500">
                              Assigned by {activeTempSup.assignedBy}
                            </span>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500">
                            No permanent or temporary supervisor assigned. Appoint an Encoder or
                            assign yourself below.
                          </p>
                        )}
                      </div>

                      {/* Vacant District Controls */}
                      {isVacant && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {activeTempSup && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleRevertAssignment(
                                  activeTempSup.id,
                                  `${activeTempUser?.name || 'Temporary Supervisor'} (${dist})`
                                )
                              }
                              className="px-3 py-1.5 border border-amber-400 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 text-amber-950 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="w-3.5 h-3.5" />
                              )}
                              <span>End Temporary Role</span>
                            </button>
                          )}

                          {/* Assign Encoder as Temporary District Supervisor */}
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label={`Select Encoder as Temporary Supervisor for ${dist}`}
                              value={vacantDistrictEncoderByDist[dist] || ''}
                              onChange={(e) =>
                                setVacantDistrictEncoderByDist((prev) => ({
                                  ...prev,
                                  [dist]: e.target.value,
                                }))
                              }
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 max-w-[210px]"
                            >
                              <option value="">Select Encoder...</option>
                              {allActiveEncoders.map((enc) => {
                                const encMunis = getUserAssignedMunicipalityIds(enc)
                                  .map((id) => muniById.get(id)?.name)
                                  .filter(Boolean)
                                  .join(', ');
                                return (
                                  <option key={enc.id} value={enc.id}>
                                    {enc.name} {encMunis ? `(${encMunis})` : ''}
                                  </option>
                                );
                              })}
                            </select>
                            <button
                              type="button"
                              disabled={isBusy || !vacantDistrictEncoderByDist[dist]}
                              onClick={() =>
                                handleAppointTempDistrictSupervisor(
                                  dist,
                                  vacantDistrictEncoderByDist[dist]
                                )
                              }
                              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>Assign Temp. Supervisor</span>
                            </button>
                          </div>

                          {/* One-Click Self Assignment for Province Manager */}
                          {isProvinceManager && currentUser && !isSelfActing && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleAppointTempDistrictSupervisor(dist, currentUser.id)
                              }
                              className="px-3 py-1.5 border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Act as Temp. Supervisor (Self)</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* B. Assign District Supervisors to Other Municipalities or Districts */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-sky-700" />
                  <span>District Supervisor Assignments Across Municipalities &amp; Districts</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Assign any District Supervisor to cover an additional municipality (as Acting
                  Municipal Encoder) or another Congressional District (as Acting District
                  Supervisor). Only their name, profile details, and password carry over — they must
                  click the target Municipality or District on the Login Map to operate in it.
                </p>
              </div>
              <span className="text-xs font-mono-tabular text-slate-600">
                {allSupervisors.length} Supervisor(s)
              </span>
            </div>

            {allSupervisors.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 text-center">
                No District Supervisor accounts registered yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {allSupervisors.map((sup) => {
                  const scopes = parseStaffScopes(sup.municipalityId);
                  const tempRecordsForSup = temporaryAssignments.filter(
                    (ta) => ta.userId === sup.id && ta.kind === 'supervisor_temp_scope'
                  );
                  const tempByScope = new Map(
                    tempRecordsForSup.map((ta) => [ta.targetScope, ta])
                  );
                  const isBusy = busyKey === `sup_${sup.id}`;

                  return (
                    <div
                      key={sup.id}
                      className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{sup.name}</span>
                          <span className="text-xs text-slate-400">·</span>
                          <span className="text-xs text-slate-500">{sup.designation}</span>
                          {sup.status === 'Suspended' && (
                            <span className="text-[11px] font-semibold text-rose-700">
                              (Suspended)
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {scopes.length === 0 ? (
                            <span className="text-xs text-slate-400">Unassigned</span>
                          ) : (
                            scopes.map((tok) => {
                              const tempRec = tempByScope.get(tok);
                              return (
                                <span
                                  key={tok}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs ${
                                    tempRec
                                      ? 'bg-amber-50 border-amber-300 text-amber-950 font-semibold'
                                      : 'bg-slate-50 border-slate-200 text-slate-800 font-medium'
                                  }`}
                                >
                                  {tempRec && <Clock className="w-3 h-3 text-amber-700" />}
                                  <span>{formatScopeLabel(tok)}</span>
                                  {tempRec && (
                                    <>
                                      <span className="text-[10px] text-amber-800 font-semibold">
                                        Temporary
                                      </span>
                                      <button
                                        type="button"
                                        disabled={busyKey === `rev_${tempRec.id}`}
                                        onClick={() =>
                                          handleRevertAssignment(
                                            tempRec.id,
                                            `${sup.name} → ${formatScopeLabel(tok)}`
                                          )
                                        }
                                        title="Revert temporary assignment"
                                        className="ml-0.5 text-amber-800 hover:text-rose-700 cursor-pointer disabled:opacity-40"
                                      >
                                        <RotateCcw className="w-3 h-3" />
                                      </button>
                                    </>
                                  )}
                                </span>
                              );
                            })
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          aria-label={`Assign additional district or municipality to ${sup.name}`}
                          value={supervisorTargetScopeById[sup.id] || ''}
                          onChange={(e) =>
                            setSupervisorTargetScopeById((prev) => ({
                              ...prev,
                              [sup.id]: e.target.value,
                            }))
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 max-w-[220px]"
                        >
                          <option value="">Add district or LGU...</option>
                          <optgroup label="Congressional Districts">
                            {allDistricts
                              .filter((d) => !scopes.includes(d))
                              .map((d) => (
                                <option key={d} value={d}>
                                  {d}
                                </option>
                              ))}
                          </optgroup>
                          <optgroup label="Municipalities">
                            {municipalities
                              .filter((m) => !scopes.includes(m.id))
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} ({m.district.replace(' Congressional District', '')})
                                </option>
                              ))}
                          </optgroup>
                        </select>
                        <button
                          type="button"
                          disabled={isBusy || !supervisorTargetScopeById[sup.id]}
                          onClick={() => handleAssignSupervisorScope(sup.id)}
                          className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>Assign Temporary</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* DISTRICT SUPERVISOR SECTION: Encoder Temp LGUs & Counselor Lending */}
      {/* ================================================================= */}
      {showSupervisorSection && (
        <div className="space-y-5">
          {/* A. Temporary Multi-Municipality Encoder Assignments + Assistant Lock */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-700" />
                  <span>
                    Temporary Encoder Assignments
                    {!isSuperAdmin && supervisedDistricts.length > 0
                      ? ` · ${supervisedDistricts.join(', ')}`
                      : ''}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Temporarily assign a Municipal Encoder to cover another municipality inside your
                  district. Only their name, profile details, and password carry over — they must
                  sign out and click that target municipality on the Login Map to view and operate
                  in it. Assistant Encoders remain strictly locked to their single home municipality.
                </p>
              </div>
              <span className="text-xs font-mono-tabular text-slate-600">
                {districtEncoders.length} Encoder(s)
              </span>
            </div>

            {districtEncoders.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 text-center">
                No Municipal Encoders found within your supervised district.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {districtEncoders.map((enc) => {
                  const assignedMuniIds = getUserAssignedMunicipalityIds(enc);
                  const tempRecordsForEnc = temporaryAssignments.filter(
                    (ta) => ta.userId === enc.id && ta.kind === 'encoder_temp_muni'
                  );
                  const tempByMuni = new Map(
                    tempRecordsForEnc.map((ta) => [ta.targetScope, ta])
                  );
                  const availableTargets = supervisedMunicipalities.filter(
                    (m) => !assignedMuniIds.includes(m.id)
                  );
                  const isBusy = busyKey === `enc_${enc.id}`;

                  return (
                    <div
                      key={enc.id}
                      className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{enc.name}</span>
                          <span className="text-xs text-slate-400">·</span>
                          <span className="text-xs text-slate-500 font-mono-tabular">
                            {assignedMuniIds.length}{' '}
                            {assignedMuniIds.length === 1 ? 'Municipality' : 'Municipalities'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {assignedMuniIds.map((mId) => {
                            const mName = muniById.get(mId)?.name || mId;
                            const tempRec = tempByMuni.get(mId);
                            return (
                              <span
                                key={mId}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs ${
                                  tempRec
                                    ? 'bg-amber-50 border-amber-300 text-amber-950 font-semibold'
                                    : 'bg-slate-50 border-slate-200 text-slate-800 font-medium'
                                }`}
                              >
                                {tempRec && <Clock className="w-3 h-3 text-amber-700" />}
                                <span>{mName}</span>
                                {tempRec ? (
                                  <>
                                    <span className="text-[10px] text-amber-800 font-semibold">
                                      Temporary
                                    </span>
                                    <button
                                      type="button"
                                      disabled={busyKey === `rev_${tempRec.id}`}
                                      onClick={() =>
                                        handleRevertAssignment(
                                          tempRec.id,
                                          `${enc.name} → ${mName}`
                                        )
                                      }
                                      title="End temporary municipality assignment"
                                      className="ml-0.5 text-amber-800 hover:text-rose-700 cursor-pointer disabled:opacity-40"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                    </button>
                                  </>
                                ) : (
                                  <span className="text-[10px] text-slate-500">Home</span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          aria-label={`Assign temporary municipality to ${enc.name}`}
                          value={encoderTargetMuniById[enc.id] || ''}
                          onChange={(e) =>
                            setEncoderTargetMuniById((prev) => ({
                              ...prev,
                              [enc.id]: e.target.value,
                            }))
                          }
                          disabled={availableTargets.length === 0}
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 max-w-[210px] disabled:opacity-50"
                        >
                          <option value="">
                            {availableTargets.length === 0
                              ? 'Covers all district LGUs'
                              : 'Assign temporary LGU...'}
                          </option>
                          {availableTargets.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={isBusy || !encoderTargetMuniById[enc.id]}
                          onClick={() => handleAssignTempEncoder(enc.id)}
                          className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>Assign Temporary LGU</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Locked Assistant Encoders Roster (Visual Enforcement of Single-LGU Policy) */}
            {districtAssistants.length > 0 && (
              <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 space-y-2">
                <p className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  <span>
                    Assistant Encoders ({districtAssistants.length}) — Locked to Home Municipality
                    Only
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {districtAssistants.map((ast) => {
                    const homeMuniId = getUserAssignedMunicipalityIds(ast)[0];
                    const homeName = homeMuniId
                      ? muniById.get(homeMuniId)?.name || homeMuniId
                      : 'Unassigned';
                    return (
                      <div
                        key={ast.id}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 inline-flex items-center gap-1.5"
                      >
                        <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="font-semibold text-slate-900">{ast.name}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600">{homeName} only</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* B. Cross-Municipality Counselor Lending */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-sky-700" />
                  <span>Cross-Municipality Counselor Lending</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Lend an active counselor from one municipality to another municipality’s roster
                  within your district. You can also assign counselors directly onto schedules in
                  PMOC Hub.
                </p>
              </div>
              <span className="text-xs font-mono-tabular text-slate-600">
                {visibleLendings.length} Active Lending(s)
              </span>
            </div>

            <form
              onSubmit={handleLendCounselor}
              className="px-5 py-4 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end text-xs"
            >
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Active Counselor *
                </label>
                <select
                  required
                  value={lendCounselorId}
                  onChange={(e) => {
                    setLendCounselorId(e.target.value);
                    setLendTargetMuniId('');
                  }}
                  className="w-full p-2 border border-slate-300 rounded-lg bg-white text-slate-800"
                >
                  <option value="">Select counselor...</option>
                  {districtActiveCounselors.map((c) => {
                    const home = muniById.get(c.municipalityId)?.name || 'Unknown LGU';
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name} — {home} ({c.accreditationLevel})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Lend to Municipality *
                </label>
                <select
                  required
                  value={lendTargetMuniId}
                  onChange={(e) => setLendTargetMuniId(e.target.value)}
                  disabled={!lendCounselorId}
                  className="w-full p-2 border border-slate-300 rounded-lg bg-white text-slate-800 disabled:opacity-50"
                >
                  <option value="">Select target LGU...</option>
                  {lendTargetOptions.map((m) => (
                    <option key={m.id} value={m.id}>
                      Municipality of {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={lendNote}
                  onChange={(e) => setLendNote(e.target.value)}
                  placeholder="e.g., Afternoon PMC support"
                  className="w-full p-2 border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <button
                  type="submit"
                  disabled={busyKey === 'lend_counselor' || !lendCounselorId || !lendTargetMuniId}
                  className="w-full px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  {busyKey === 'lend_counselor' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>Lend Counselor</span>
                </button>
              </div>
            </form>

            {visibleLendings.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 text-center">
                No cross-municipality counselor lendings active right now.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {visibleLendings.map((l) => {
                  const c = counselorById.get(l.counselorId);
                  const fromM = muniById.get(l.fromMunicipalityId);
                  const toM = muniById.get(l.toMunicipalityId);
                  const isBusy = busyKey === `recall_${l.id}`;
                  return (
                    <div
                      key={l.id}
                      className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                          <span>{c?.name || 'Counselor'}</span>
                          <span className="text-slate-400 font-normal">·</span>
                          <span className="font-medium text-slate-600">
                            {fromM?.name || l.fromMunicipalityId}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-amber-700" />
                          <span className="font-semibold text-amber-950">
                            {toM?.name || l.toMunicipalityId}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded px-1.5 py-0.5">
                            <Clock className="w-2.5 h-2.5 text-amber-700" />
                            <span>Temporary Lending</span>
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {c?.accreditationLevel || 'Accredited Counselor'} · Assigned by{' '}
                          <strong className="text-slate-700">{l.assignedBy}</strong>
                          {l.note ? ` · ${l.note}` : ''}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleRecallCounselor(
                            l.id,
                            `${c?.name || 'Counselor'} from ${toM?.name || 'target LGU'}`
                          )
                        }
                        className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0 self-end sm:self-center whitespace-nowrap"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3.5 h-3.5" />
                        )}
                        <span>Recall</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
