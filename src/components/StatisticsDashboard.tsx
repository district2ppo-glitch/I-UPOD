import React, { useMemo, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { IloiloDistrictMap, normalizeIloiloLguName } from './IloiloDistrictMap';
import { ILOILO_MAP_LGUS, IloiloMapLgu } from '../data/iloiloMapPaths';
import { evaluatePartnerDiscrepancies } from '../utils/pmocUtils';
import { PMOCCalendarCard } from './PMOCCalendarCard';
import { QuestionAnswerAnalyticsCard } from './QuestionAnswerAnalyticsCard';
import {
  BarChart3,
  Eye,
  Users,
  CheckCircle2,
  AlertTriangle,
  Award,
  Calendar,
  UserCheck,
  ShieldCheck,
  ArrowLeft,
} from 'lucide-react';

export const StatisticsDashboard: React.FC = () => {
  const {
    isSuperAdmin,
    isProvinceManager,
    isDistrictSupervisor,
    isMunicipalEncoder,
    isMunicipalAssistant,
    isViewOnly,
    assignedDistrict,
    municipalities,
    visibleMunicipalities,
    users,
    couples,
    sessions,
    counselors,
    forms,
    activeForm,
  } = useIUPOD();

  const [selectedDistrictScope, setSelectedDistrictScope] = useState<string>(
    assignedDistrict || 'All Districts'
  );
  const [selectedLgu, setSelectedLgu] = useState<IloiloMapLgu | null>(null);

  const effectiveDistrict = assignedDistrict || selectedDistrictScope;

  const isSingleMunicipalityLocked = isMunicipalEncoder || isMunicipalAssistant;
  const lockedSingleMuni = isSingleMunicipalityLocked ? visibleMunicipalities[0] || null : null;

  // Map municipalities by normalized name for fast lookup
  const muniByNormName = useMemo(() => {
    const map = new Map<string, (typeof municipalities)[number]>();
    for (const m of municipalities) {
      map.set(normalizeIloiloLguName(m.name), m);
    }
    return map;
  }, [municipalities]);

  const activeLgu = useMemo(() => {
    if (lockedSingleMuni) {
      return (
        ILOILO_MAP_LGUS.find(
          (l) =>
            l.isProvinceLgu &&
            normalizeIloiloLguName(l.name) === normalizeIloiloLguName(lockedSingleMuni.name)
        ) || null
      );
    }
    return selectedLgu;
  }, [lockedSingleMuni, selectedLgu]);

  const selectedMunicipalityRecord = useMemo(() => {
    if (lockedSingleMuni) return lockedSingleMuni;
    if (!activeLgu) return null;
    return muniByNormName.get(normalizeIloiloLguName(activeLgu.name)) || null;
  }, [lockedSingleMuni, activeLgu, muniByNormName]);

  // Compute live statistics map for every provisioned municipality (used for hover tooltips & table)
  const statsByMuniId = useMemo(() => {
    const result: Record<
      string,
      {
        couples: number;
        part1Complete: number;
        conflicts: number;
        part2BothSealed: number;
        scheduled: number;
        certificates: number;
        sessions: number;
        counselors: number;
      }
    > = {};

    for (const m of municipalities) {
      result[m.id] = {
        couples: 0,
        part1Complete: 0,
        conflicts: 0,
        part2BothSealed: 0,
        scheduled: 0,
        certificates: 0,
        sessions: 0,
        counselors: 0,
      };
    }

    for (const cp of couples) {
      const bucket = result[cp.municipalityId];
      if (!bucket) continue;
      bucket.couples += 1;
      if (cp.intake.groomSubmittedAt && cp.intake.brideSubmittedAt) {
        bucket.part1Complete += 1;
      }
      const muniForm =
        forms.find((f) => f.municipalityId === cp.municipalityId) ||
        forms.find((f) => f.municipalityId === 'all') ||
        activeForm;
      const diff = evaluatePartnerDiscrepancies(muniForm.fields, cp.intake);
      if (diff.unresolvedCount > 0 || cp.status === 'Conflict Detected') {
        bucket.conflicts += 1;
      }
      if (cp.intake.part2GroomSubmittedAt && cp.intake.part2BrideSubmittedAt) {
        bucket.part2BothSealed += 1;
      }
      if (cp.status === 'Scheduled' || cp.scheduledSessionId) {
        bucket.scheduled += 1;
      }
      if (cp.certificate || cp.status === 'Certificate Issued') {
        bucket.certificates += 1;
      }
    }

    for (const sess of sessions) {
      if (result[sess.municipalityId]) {
        result[sess.municipalityId].sessions += 1;
      }
    }

    for (const coun of counselors) {
      if (coun.status === 'Active' && result[coun.municipalityId]) {
        result[coun.municipalityId].counselors += 1;
      }
    }

    return result;
  }, [municipalities, couples, sessions, counselors, forms, activeForm]);

  // Determine municipalities included in current inspection scope
  const scopedMunicipalities = useMemo(() => {
    if (selectedMunicipalityRecord) return [selectedMunicipalityRecord];
    if (activeLgu && !selectedMunicipalityRecord) return []; // Unactivated map LGU clicked
    if (effectiveDistrict !== 'All Districts') {
      return visibleMunicipalities.filter((m) => m.district === effectiveDistrict);
    }
    return visibleMunicipalities;
  }, [
    selectedMunicipalityRecord,
    activeLgu,
    effectiveDistrict,
    visibleMunicipalities,
  ]);

  const scopedMuniIds = useMemo(
    () => new Set(scopedMunicipalities.map((m) => m.id)),
    [scopedMunicipalities]
  );

  const scopedCouples = useMemo(() => {
    if (
      (isSuperAdmin || isProvinceManager) &&
      !activeLgu &&
      effectiveDistrict === 'All Districts'
    ) {
      return couples;
    }
    return couples.filter((c) => scopedMuniIds.has(c.municipalityId));
  }, [couples, scopedMuniIds, isSuperAdmin, isProvinceManager, activeLgu, effectiveDistrict]);

  const scopedSessions = useMemo(() => {
    if (
      (isSuperAdmin || isProvinceManager) &&
      !activeLgu &&
      effectiveDistrict === 'All Districts'
    ) {
      return sessions;
    }
    return sessions.filter((s) => scopedMuniIds.has(s.municipalityId));
  }, [sessions, scopedMuniIds, isSuperAdmin, isProvinceManager, activeLgu, effectiveDistrict]);

  const scopedCounselors = useMemo(() => {
    if (
      (isSuperAdmin || isProvinceManager) &&
      !activeLgu &&
      effectiveDistrict === 'All Districts'
    ) {
      return counselors.filter((c) => c.status === 'Active');
    }
    return counselors.filter(
      (c) => c.status === 'Active' && scopedMuniIds.has(c.municipalityId)
    );
  }, [counselors, scopedMuniIds, isSuperAdmin, isProvinceManager, activeLgu, effectiveDistrict]);

  // Aggregate KPI metrics + age brackets
  const summary = useMemo(() => {
    let part1Complete = 0;
    let conflicts = 0;
    let part2Sealed = 0;
    let scheduled = 0;
    let certificates = 0;

    let ageUnder18 = 0;
    let age18to20 = 0;
    let age21to25 = 0;
    let age26Plus = 0;

    for (const cp of scopedCouples) {
      if (cp.intake.groomSubmittedAt && cp.intake.brideSubmittedAt) part1Complete++;
      const muniForm =
        forms.find((f) => f.municipalityId === cp.municipalityId) ||
        forms.find((f) => f.municipalityId === 'all') ||
        activeForm;
      const diff = evaluatePartnerDiscrepancies(muniForm.fields, cp.intake);
      if (diff.unresolvedCount > 0 || cp.status === 'Conflict Detected') conflicts++;
      if (cp.intake.part2GroomSubmittedAt && cp.intake.part2BrideSubmittedAt) part2Sealed++;
      if (cp.status === 'Scheduled' || cp.scheduledSessionId) scheduled++;
      if (cp.certificate || cp.status === 'Certificate Issued') certificates++;

      for (const age of [cp.groomAge, cp.brideAge]) {
        if (typeof age !== 'number') continue;
        if (age < 18) ageUnder18++;
        else if (age <= 20) age18to20++;
        else if (age <= 25) age21to25++;
        else age26Plus++;
      }
    }

    const totalCouples = scopedCouples.length;
    const completionRate =
      totalCouples > 0 ? Math.round((certificates / totalCouples) * 100) : 0;

    return {
      totalCouples,
      part1Complete,
      conflicts,
      part2Sealed,
      scheduled,
      certificates,
      completionRate,
      ageUnder18,
      age18to20,
      age21to25,
      age26Plus,
    };
  }, [scopedCouples, forms, activeForm]);

  const scopeTitle = activeLgu
    ? activeLgu.name.startsWith('City of ')
      ? activeLgu.name
      : `Municipality of ${activeLgu.name}`
    : effectiveDistrict !== 'All Districts'
    ? effectiveDistrict
    : 'Province of Iloilo (All 5 Congressional Districts)';

  const scopeSubtitle = activeLgu
    ? activeLgu.district
    : effectiveDistrict !== 'All Districts'
    ? `${scopedMunicipalities.length} activated ${
        scopedMunicipalities.length === 1 ? 'municipality' : 'municipalities'
      } in this district`
    : `${municipalities.length} activated ${
        municipalities.length === 1 ? 'municipality' : 'municipalities'
      } across 5 districts`;

  const handleOutsideMapZoomOut = () => {
    if (isSingleMunicipalityLocked) return;
    if (activeLgu) {
      setSelectedLgu(null);
      return;
    }
    if (!assignedDistrict && effectiveDistrict !== 'All Districts') {
      setSelectedDistrictScope('All Districts');
    }
  };

  return (
    <div onClick={handleOutsideMapZoomOut} className="space-y-6">
      {/* Header Banner */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-sky-700" />
              <span>
                {isDistrictSupervisor
                  ? `${assignedDistrict} · PMOC Statistics`
                  : isProvinceManager
                  ? 'Province-Wide PMOC Statistics'
                  : 'Iloilo PMOC Live Statistics & Map'}
              </span>
            </h1>
            {isViewOnly && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 px-2.5 py-0.5 rounded-md">
                <Eye className="w-3.5 h-3.5" />
                <span>View-Only Access</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {isDistrictSupervisor
              ? `Inspect live PMOC numbers for ${assignedDistrict} as a whole or click any municipality inside your district.`
              : isSingleMunicipalityLocked
              ? 'Live PMOC statistics for your municipality.'
              : 'Click Province-Wide, any Congressional District, or any Municipality on the map to view full PMOC statistics.'}
          </p>
        </div>

        {activeLgu && !isSingleMunicipalityLocked && (
          <button
            type="button"
            onClick={() => setSelectedLgu(null)}
            className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>
              Back to {effectiveDistrict === 'All Districts' ? 'Province Totals' : effectiveDistrict}
            </span>
          </button>
        )}
      </div>

      {/* Main Grid: Map + Live Statistics */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {!isSingleMunicipalityLocked && (
          <div className="xl:col-span-7">
            <IloiloDistrictMap
              municipalities={municipalities}
              users={users}
              selectedLguPsgc={activeLgu?.psgc || null}
              onSelectLgu={(lgu) => setSelectedLgu(lgu)}
              onClearSelectedLgu={() => setSelectedLgu(null)}
              selectedDistrictScope={effectiveDistrict}
              onSelectDistrictScope={(dist) => {
                setSelectedDistrictScope(dist);
                setSelectedLgu(null);
              }}
              lockedDistrict={assignedDistrict}
              statsByMuniId={statsByMuniId}
              sizeVariant="stats"
              twoStepMapMode={true}
            />
          </div>
        )}

        {/* Right Statistics Column */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`${isSingleMunicipalityLocked ? 'xl:col-span-12' : 'xl:col-span-5'} space-y-5`}
        >
          {/* Active Scope Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3.5">
              <div>
                <p className="text-[11px] font-semibold text-sky-700">{scopeSubtitle}</p>
                <h2 className="text-lg font-bold text-slate-900 mt-0.5">{scopeTitle}</h2>
              </div>
              {activeLgu && !selectedMunicipalityRecord && (
                <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md shrink-0">
                  Not Activated
                </span>
              )}
            </div>

            {activeLgu && !selectedMunicipalityRecord ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600">
                {activeLgu.name} has not been activated by the Super Admin yet, so it has no PMOC records to display.
              </div>
            ) : (
              <>
                {/* 6 Core Stat Tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Couples</span>
                      <Users className="w-3.5 h-3.5 text-slate-500" />
                    </div>
                    <p className="text-2xl font-extrabold font-mono-tabular text-slate-900 mt-1">
                      {summary.totalCouples}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200">
                    <div className="flex items-center justify-between text-xs text-emerald-800">
                      <span>Part 1 Done</span>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    </div>
                    <p className="text-2xl font-extrabold font-mono-tabular text-emerald-900 mt-1">
                      {summary.part1Complete}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-rose-50/60 border border-rose-200">
                    <div className="flex items-center justify-between text-xs text-rose-800">
                      <span>Conflicts</span>
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                    </div>
                    <p className="text-2xl font-extrabold font-mono-tabular text-rose-900 mt-1">
                      {summary.conflicts}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-sky-50/60 border border-sky-200">
                    <div className="flex items-center justify-between text-xs text-sky-800">
                      <span>Part 2 Sealed</span>
                      <ShieldCheck className="w-3.5 h-3.5 text-sky-700" />
                    </div>
                    <p className="text-2xl font-extrabold font-mono-tabular text-sky-900 mt-1">
                      {summary.part2Sealed}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Scheduled</span>
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                    </div>
                    <p className="text-2xl font-extrabold font-mono-tabular text-slate-900 mt-1">
                      {summary.scheduled}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200">
                    <div className="flex items-center justify-between text-xs text-amber-900">
                      <span>Certificates</span>
                      <Award className="w-3.5 h-3.5 text-amber-700" />
                    </div>
                    <p className="text-2xl font-extrabold font-mono-tabular text-amber-950 mt-1">
                      {summary.certificates}
                      <span className="text-xs font-semibold text-amber-700 ml-1">
                        ({summary.completionRate}%)
                      </span>
                    </p>
                  </div>
                </div>

                {/* Operational Capacity Row */}
                <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                  <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between">
                    <span className="text-slate-600 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                      <span>Active Counselors</span>
                    </span>
                    <strong className="font-mono-tabular text-slate-900 text-sm">
                      {scopedCounselors.length}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between">
                    <span className="text-slate-600 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      <span>PMOC Sessions</span>
                    </span>
                    <strong className="font-mono-tabular text-slate-900 text-sm">
                      {scopedSessions.length}
                    </strong>
                  </div>
                </div>

                {/* Legal Age Track Breakdown */}
                <div className="pt-3 border-t border-slate-200 space-y-2.5">
                  <h3 className="text-xs font-bold text-slate-800">
                    Applicant Age Brackets (Individual Partners Recorded)
                  </h3>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
                      <span className="text-slate-600">26+ (Standard)</span>
                      <strong className="font-mono-tabular text-slate-900">
                        {summary.age26Plus}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-lg bg-sky-50/50 border border-sky-200 flex items-center justify-between">
                      <span className="text-sky-900">21–25 (Art. 15 Advice)</span>
                      <strong className="font-mono-tabular text-sky-950">
                        {summary.age21to25}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-200 flex items-center justify-between">
                      <span className="text-amber-900">18–20 (Art. 14 Consent)</span>
                      <strong className="font-mono-tabular text-amber-950">
                        {summary.age18to20}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-lg bg-rose-50/60 border border-rose-200 flex items-center justify-between">
                      <span className="text-rose-800">Under 18 (RA 11596)</span>
                      <strong className="font-mono-tabular text-rose-900">
                        {summary.ageUnder18}
                      </strong>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Municipal Breakdown Table (when inspecting Province or District totals) */}
      {!activeLgu && scopedMunicipalities.length > 0 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Municipality-by-Municipality Statistics ({scopedMunicipalities.length})
              </h2>
              <p className="text-xs text-slate-500">
                Click any municipality row to inspect its statistics in detail.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Municipality</th>
                  <th className="py-3 px-4">District</th>
                  <th className="py-3 px-4 text-right">Couples</th>
                  <th className="py-3 px-4 text-right">Part 1 Done</th>
                  <th className="py-3 px-4 text-right">Conflicts</th>
                  <th className="py-3 px-4 text-right">Part 2 Sealed</th>
                  <th className="py-3 px-4 text-right">Sessions</th>
                  <th className="py-3 px-4 text-right">Counselors</th>
                  <th className="py-3 px-4 text-right">Certificates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedMunicipalities.map((m) => {
                  const st = statsByMuniId[m.id] || {
                    couples: 0,
                    part1Complete: 0,
                    conflicts: 0,
                    part2BothSealed: 0,
                    scheduled: 0,
                    certificates: 0,
                    sessions: 0,
                    counselors: 0,
                  };
                  const matchingLgu = ILOILO_MAP_LGUS.find(
                    (l) =>
                      l.isProvinceLgu &&
                      normalizeIloiloLguName(l.name) === normalizeIloiloLguName(m.name)
                  );

                  return (
                    <tr
                      key={m.id}
                      onClick={() => {
                        if (matchingLgu) setSelectedLgu(matchingLgu);
                      }}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {m.name}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{m.district}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                        {st.couples}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-emerald-700 font-semibold">
                        {st.part1Complete}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-rose-700 font-semibold">
                        {st.conflicts}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-sky-700 font-semibold">
                        {st.part2BothSealed}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-700">
                        {st.sessions}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-700">
                        {st.counselors}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-bold text-amber-800">
                        {st.certificates}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Question-by-Question Answer Statistics (auto-tabulated from active form questions) */}
      <QuestionAnswerAnalyticsCard
        couples={scopedCouples}
        forms={forms}
        activeForm={activeForm}
        scopeLabel={scopeTitle}
      />

      {/* Special PMOC Calendar & Philippine Marriage, Love & Counseling Almanac */}
      <PMOCCalendarCard
        sessions={scopedSessions}
        municipalities={municipalities}
        activeMunicipalityName={
          selectedMunicipalityRecord?.name || activeLgu?.name || null
        }
      />
    </div>
  );
};
