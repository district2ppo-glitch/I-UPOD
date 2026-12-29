import React, { useMemo, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { ILOILO_DISTRICT_LIST } from './IloiloDistrictMap';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FlaskConical,
  Link2,
  Loader2,
  Radio,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';

const DISTRICTS_ONLY = ILOILO_DISTRICT_LIST.filter((d) => d !== 'All Districts');
const PRESET_RECOMMENDED_DAYS = [7, 14, 21, 30];

interface PendingConfirmAction {
  type:
    | 'approve_municipality'
    | 'end_district'
    | 'end_all'
    | 'purge_municipality'
    | 'purge_district'
    | 'purge_all';
  municipalityId?: string;
  municipalityName?: string;
  district?: string;
  title: string;
  description: string;
  couplesCount: number;
  sessionsCount: number;
  certsCount: number;
}

function countCoupleCerts(
  couples: Array<{
    orientationCertificate?: unknown;
    counselingCertificate?: unknown;
    certificate?: unknown;
  }>
): number {
  return couples.reduce((sum, c) => {
    let n = 0;
    if (c.orientationCertificate) n += 1;
    if (c.counselingCertificate) n += 1;
    if (n === 0 && c.certificate) n += 1;
    return sum + n;
  }, 0);
}

export const DistrictSandboxControlPanel: React.FC = () => {
  const {
    isSuperAdmin,
    municipalities,
    counselors,
    rawCouples,
    rawSessions,
    liveRequests,
    recommendedSandboxDays,
    sandboxConfigUpdatedAt,
    sandboxConfigUpdatedBy,
    workspaceMode,
    setWorkspaceMode,
    isMunicipalityInSandbox,
    getMunicipalitySandboxStartedAt,
    getMunicipalitySandboxDays,
    setMunicipalitySandboxMode,
    approveMunicipalityGoLive,
    declineMunicipalityGoLiveRequest,
    updateRecommendedSandboxDays,
    setDistrictSandboxMode,
    setMultipleDistrictsSandboxMode,
    purgeSandboxData,
  } = useIUPOD();

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
  const [declineTarget, setDeclineTarget] = useState<{
    municipalityId: string;
    municipalityName: string;
  } | null>(null);
  const [declineNote, setDeclineNote] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [muniFilter, setMuniFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'sandbox' | 'live' | 'requested'>('all');

  const municipalityStatsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        isSandbox: boolean;
        sandboxStartedAt: string | null;
        sandboxDays: number;
        liveCouplesCount: number;
        liveSessionsCount: number;
        sandboxCouplesCount: number;
        sandboxSessionsCount: number;
        sandboxCertsCount: number;
        activeCounselorsCount: number;
        pendingRequest: (typeof liveRequests)[string] | null;
      }
    >();

    for (const m of municipalities) {
      const mCouples = rawCouples.filter((c) => c.municipalityId === m.id);
      const mSessions = rawSessions.filter((s) => s.municipalityId === m.id);
      const liveCouples = mCouples.filter((c) => !c.isSandbox);
      const sandboxCouples = mCouples.filter((c) => Boolean(c.isSandbox));
      const liveSessions = mSessions.filter((s) => !s.isSandbox);
      const sandboxSessions = mSessions.filter((s) => Boolean(s.isSandbox));
      const activeCounselorsCount = counselors.filter(
        (c) => c.municipalityId === m.id && c.status === 'Active'
      ).length;
      const inSandbox = isMunicipalityInSandbox(m.id);

      map.set(m.id, {
        isSandbox: inSandbox,
        sandboxStartedAt: getMunicipalitySandboxStartedAt(m.id),
        sandboxDays: getMunicipalitySandboxDays(m.id),
        liveCouplesCount: liveCouples.length,
        liveSessionsCount: liveSessions.length,
        sandboxCouplesCount: sandboxCouples.length,
        sandboxSessionsCount: sandboxSessions.length,
        sandboxCertsCount: countCoupleCerts(sandboxCouples),
        activeCounselorsCount,
        pendingRequest: inSandbox ? liveRequests[m.id] || null : null,
      });
    }

    return map;
  }, [
    municipalities,
    rawCouples,
    rawSessions,
    counselors,
    liveRequests,
    isMunicipalityInSandbox,
    getMunicipalitySandboxStartedAt,
    getMunicipalitySandboxDays,
  ]);

  const pendingGoLiveQueue = useMemo(() => {
    return Object.values(liveRequests)
      .filter((req) => isMunicipalityInSandbox(req.municipalityId))
      .map((req) => {
        const muni = municipalities.find((m) => m.id === req.municipalityId);
        const stats = municipalityStatsMap.get(req.municipalityId);
        return muni && stats ? { req, muni, stats } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => a.req.requestedAt.localeCompare(b.req.requestedAt));
  }, [liveRequests, isMunicipalityInSandbox, municipalities, municipalityStatsMap]);

  const districtStats = useMemo(() => {
    const q = muniFilter.trim().toLowerCase();

    return DISTRICTS_ONLY.map((districtName) => {
      const distMunis = municipalities
        .filter((m) => m.district === districtName)
        .sort((a, b) => a.name.localeCompare(b.name));

      const filteredMunis = distMunis.filter((m) => {
        const st = municipalityStatsMap.get(m.id);
        if (!st) return false;
        if (statusFilter === 'sandbox' && !st.isSandbox) return false;
        if (statusFilter === 'live' && st.isSandbox) return false;
        if (statusFilter === 'requested' && !st.pendingRequest) return false;
        if (q && !m.name.toLowerCase().includes(q) && !districtName.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });

      const muniIds = new Set(distMunis.map((m) => m.id));
      const distCouples = rawCouples.filter((c) => muniIds.has(c.municipalityId));
      const distSessions = rawSessions.filter((s) => muniIds.has(s.municipalityId));
      const sandboxCouples = distCouples.filter((c) => Boolean(c.isSandbox));
      const sandboxSessions = distSessions.filter((s) => Boolean(s.isSandbox));
      const sandboxCount = distMunis.filter((m) => municipalityStatsMap.get(m.id)?.isSandbox).length;
      const liveCount = distMunis.length - sandboxCount;

      return {
        districtName,
        allMunicipalities: distMunis,
        filteredMunicipalities: filteredMunis,
        sandboxCount,
        liveCount,
        sandboxCouplesCount: sandboxCouples.length,
        sandboxSessionsCount: sandboxSessions.length,
        sandboxCertsCount: countCoupleCerts(sandboxCouples),
      };
    });
  }, [municipalities, municipalityStatsMap, rawCouples, rawSessions, muniFilter, statusFilter]);

  const totals = useMemo(() => {
    let sandboxMuniCount = 0;
    let liveMuniCount = 0;
    for (const m of municipalities) {
      if (isMunicipalityInSandbox(m.id)) {
        sandboxMuniCount += 1;
      } else {
        liveMuniCount += 1;
      }
    }
    const sandboxCouples = rawCouples.filter((c) => Boolean(c.isSandbox));
    const sandboxSessions = rawSessions.filter((s) => Boolean(s.isSandbox));
    return {
      totalMunicipalities: municipalities.length,
      sandboxMuniCount,
      liveMuniCount,
      pendingRequestsCount: pendingGoLiveQueue.length,
      sandboxCouplesCount: sandboxCouples.length,
      sandboxSessionsCount: sandboxSessions.length,
      sandboxCertsCount: countCoupleCerts(sandboxCouples),
    };
  }, [municipalities, isMunicipalityInSandbox, rawCouples, rawSessions, pendingGoLiveQueue.length]);

  if (!isSuperAdmin) return null;

  const sandboxTrainingUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?sandbox=1`
      : '?sandbox=1';

  const handleCopyTrainingLink = async () => {
    try {
      await navigator.clipboard.writeText(sandboxTrainingUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setNotice({
        type: 'err',
        text: 'Could not copy link automatically. Copy it manually from the box.',
      });
    }
  };

  const handleUpdateRecommendedDays = async (days: number) => {
    setNotice(null);
    setBusyKey(`rec_days:${days}`);
    const res = await updateRecommendedSandboxDays(days);
    setBusyKey(null);
    if (res.success) {
      setNotice({
        type: 'ok',
        text:
          days > 0
            ? `Recommended Sandbox practice duration updated to ${days} days.`
            : 'Recommended minimum Sandbox duration cleared.',
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not update Sandbox guidance.' });
    }
  };

  const handleSwitchMunicipalityToSandbox = async (muniId: string, muniName: string) => {
    setNotice(null);
    setBusyKey(`muni_sbx:${muniId}`);
    const res = await setMunicipalitySandboxMode(muniId, true);
    setBusyKey(null);
    if (res.success) {
      setNotice({
        type: 'ok',
        text: `Municipality of ${muniName} returned to SANDBOX / TRAINING MODE. All existing Live records remain protected and untouched.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not switch municipality to Sandbox.' });
    }
  };

  const handleEnableDistrictSandbox = async (districtName: string) => {
    setNotice(null);
    setBusyKey(`enable:${districtName}`);
    const res = await setDistrictSandboxMode(districtName, true);
    setBusyKey(null);
    if (res.success) {
      setNotice({
        type: 'ok',
        text: `All municipalities in ${districtName} are now in SANDBOX / TRAINING MODE.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not enable sandbox for this district.' });
    }
  };

  const handleEnableAllSandbox = async () => {
    setNotice(null);
    setBusyKey('enable_all');
    const res = await setMultipleDistrictsSandboxMode(DISTRICTS_ONLY, true);
    setBusyKey(null);
    if (res.success) {
      setNotice({
        type: 'ok',
        text: 'All municipalities across all 5 Congressional Districts are now in SANDBOX / TRAINING MODE.',
      });
    } else {
      setNotice({
        type: 'err',
        text: res.error || 'Could not switch all municipalities to Sandbox.',
      });
    }
  };

  const handleConfirmDecline = async () => {
    if (!declineTarget) return;
    setNotice(null);
    setBusyKey(`decline:${declineTarget.municipalityId}`);
    const res = await declineMunicipalityGoLiveRequest(declineTarget.municipalityId, declineNote);
    setBusyKey(null);
    if (res.success) {
      setNotice({
        type: 'ok',
        text: `Municipality of ${declineTarget.municipalityName} remains in Sandbox for additional practice. Your note has been shown to their Municipal Encoder.`,
      });
      setDeclineTarget(null);
      setDeclineNote('');
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not update Go-Live request.' });
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    setNotice(null);
    setBusyKey(
      `confirm:${confirmAction.type}:${confirmAction.municipalityId || confirmAction.district || 'all'}`
    );

    let res: {
      success: boolean;
      deletedCouples?: number;
      deletedSessions?: number;
      error?: string;
    };

    if (confirmAction.type === 'approve_municipality' && confirmAction.municipalityId) {
      res = await approveMunicipalityGoLive(confirmAction.municipalityId, { purgeOnEnd: true });
    } else if (confirmAction.type === 'purge_municipality' && confirmAction.municipalityId) {
      res = await purgeSandboxData({ municipalityId: confirmAction.municipalityId });
    } else if (confirmAction.type === 'end_district' && confirmAction.district) {
      res = await setDistrictSandboxMode(confirmAction.district, false, { purgeOnEnd: true });
    } else if (confirmAction.type === 'end_all') {
      res = await setMultipleDistrictsSandboxMode(DISTRICTS_ONLY, false, { purgeOnEnd: true });
    } else if (confirmAction.type === 'purge_district' && confirmAction.district) {
      res = await purgeSandboxData({ district: confirmAction.district });
    } else {
      res = await purgeSandboxData({ all: true });
    }

    setBusyKey(null);
    setConfirmAction(null);

    if (res.success) {
      const delC = res.deletedCouples ?? 0;
      const delS = res.deletedSessions ?? 0;
      if (confirmAction.type === 'approve_municipality') {
        setNotice({
          type: 'ok',
          text: `Municipality of ${confirmAction.municipalityName} is now LIVE. Permanently cleared ${delC} sandbox couple(s) and ${delS} sandbox schedule(s). Staff accounts, counselors, questionnaires, and certificate layouts carried over to Live.`,
        });
      } else if (confirmAction.type === 'end_district') {
        setNotice({
          type: 'ok',
          text: `All municipalities in ${confirmAction.district} are now LIVE. Permanently cleared ${delC} sandbox couple(s) and ${delS} sandbox schedule(s).`,
        });
      } else if (confirmAction.type === 'end_all') {
        setNotice({
          type: 'ok',
          text: `All municipalities are now LIVE. Permanently cleared ${delC} sandbox couple(s) and ${delS} sandbox schedule(s).`,
        });
      } else {
        setNotice({
          type: 'ok',
          text: `Hard-deleted ${delC} sandbox couple(s) and ${delS} sandbox schedule(s). Live records and system configurations were untouched.`,
        });
      }
    } else {
      setNotice({ type: 'err', text: res.error || 'Operation failed.' });
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Overview & Policy Controls */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-200">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Sandbox-by-Default &amp; Go-Live Approval Center</span>
            </h2>
            <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
              Every existing and newly added municipality starts in{' '}
              <strong>Sandbox / Training Mode</strong> so each LGU has enough time to practice
              intake, PMOC Hub, schedules, and certificate layouts. Municipal Encoders can submit a
              Go-Live request when ready, and only <strong>Super Admin</strong> can approve the
              transition to <strong>Live Production</strong>.
            </p>
            {sandboxConfigUpdatedAt && (
              <p className="text-[11px] text-slate-400 font-mono-tabular">
                Last updated {new Date(sandboxConfigUpdatedAt).toLocaleString()}
                {sandboxConfigUpdatedBy ? ` · ${sandboxConfigUpdatedBy}` : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setWorkspaceMode(workspaceMode === 'sandbox' ? 'live' : 'sandbox')}
              className={`px-3 py-2 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                workspaceMode === 'sandbox'
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>
                Viewing: {workspaceMode === 'sandbox' ? 'Sandbox Workspace' : 'Live Workspace'}
              </span>
            </button>

            {totals.liveMuniCount > 0 && (
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={handleEnableAllSandbox}
                className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                {busyKey === 'enable_all' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FlaskConical className="w-3.5 h-3.5" />
                )}
                <span>All LGUs → Sandbox</span>
              </button>
            )}

            {(totals.sandboxCouplesCount > 0 || totals.sandboxSessionsCount > 0) && (
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() =>
                  setConfirmAction({
                    type: 'purge_all',
                    title: 'Hard-Delete All Sandbox Records Province-Wide?',
                    description:
                      'This permanently deletes all sandbox couple applications, schedules, and test certificates across all municipalities without changing any Live/Sandbox status.',
                    couplesCount: totals.sandboxCouplesCount,
                    sessionsCount: totals.sandboxSessionsCount,
                    certsCount: totals.sandboxCertsCount,
                  })
                }
                className="px-3 py-2 bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Purge All Sandbox Data</span>
              </button>
            )}
          </div>
        </div>

        {/* 4-Column Tabular Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200 border-b border-slate-200">
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium text-slate-500">In Sandbox (Training)</p>
            <p className="text-xl font-bold text-amber-800 font-mono-tabular mt-0.5">
              {totals.sandboxMuniCount}
              <span className="text-xs font-normal text-slate-500">
                {' '}
                / {totals.totalMunicipalities} LGUs
              </span>
            </p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium text-slate-500">Approved Live</p>
            <p className="text-xl font-bold text-emerald-700 font-mono-tabular mt-0.5">
              {totals.liveMuniCount}
              <span className="text-xs font-normal text-slate-500">
                {' '}
                / {totals.totalMunicipalities} LGUs
              </span>
            </p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium text-slate-500">Pending Go-Live Requests</p>
            <p
              className={`text-xl font-bold font-mono-tabular mt-0.5 ${
                totals.pendingRequestsCount > 0 ? 'text-sky-700' : 'text-slate-900'
              }`}
            >
              {totals.pendingRequestsCount}
            </p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium text-slate-500">Sandbox Test Records</p>
            <p className="text-sm font-bold text-slate-900 font-mono-tabular mt-1.5">
              {totals.sandboxCouplesCount} couples · {totals.sandboxSessionsCount} sched ·{' '}
              {totals.sandboxCertsCount} certs
            </p>
          </div>
        </div>

        {/* Recommended Sandbox Practice Period + Always-Available Training Link */}
        <div className="p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Recommended Sandbox Practice Period</span>
              </p>
              <p className="text-[11px] text-slate-500">
                Guidance shown to Municipal Encoders so new LGUs take enough time in Sandbox before
                requesting Live. Super Admin can always approve earlier or extend practice time.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg shrink-0">
              {PRESET_RECOMMENDED_DAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => handleUpdateRecommendedDays(d)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition whitespace-nowrap ${
                    recommendedSandboxDays === d
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {d} days
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Link2 className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900">
                  Always-Available Training Sandbox Link (For Future Workshops After Go-Live)
                </p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Share this link during trainings so trainees can submit test applications even in
                  already-Live municipalities without affecting real couples:
                </p>
                <code className="block mt-1 text-[11px] font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded px-2 py-1 truncate">
                  {sandboxTrainingUrl}
                </code>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopyTrainingLink}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedLink ? 'Copied!' : 'Copy Sandbox Link'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Inline Status Notice */}
      {notice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* PENDING GO-LIVE APPROVAL QUEUE */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Radio className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Pending Go-Live Approval Requests</span>
              <span className="font-mono-tabular text-xs font-semibold text-slate-500">
                ({pendingGoLiveQueue.length})
              </span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Municipal Encoders who opted to transition from Sandbox to Live Production. Review
              their Sandbox duration and practice activity before approving.
            </p>
          </div>
        </div>

        {pendingGoLiveQueue.length === 0 ? (
          <div className="px-5 py-6 text-center text-xs text-slate-500">
            No pending Go-Live requests right now. Municipal Encoders can submit a request from
            their Sandbox banner once their office finishes practicing.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {pendingGoLiveQueue.map(({ req, muni, stats }) => {
              const metRecommended =
                recommendedSandboxDays <= 0 || stats.sandboxDays >= recommendedSandboxDays;
              return (
                <div
                  key={muni.id}
                  className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <p className="text-sm font-bold text-slate-900">
                        Municipality of {muni.name}
                      </p>
                      <span className="text-xs text-slate-500">· {muni.district}</span>
                      <span className="text-xs text-slate-500">
                        · Requested by <strong className="text-slate-800">{req.requestedBy}</strong>
                      </span>
                      <span className="text-[11px] font-mono-tabular text-slate-500">
                        · {new Date(req.requestedAt).toLocaleString()}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-tabular text-slate-600">
                      <span
                        className={`font-sans font-semibold ${
                          metRecommended ? 'text-emerald-800' : 'text-amber-800'
                        }`}
                      >
                        {stats.sandboxDays} day{stats.sandboxDays === 1 ? '' : 's'} in Sandbox
                        {recommendedSandboxDays > 0
                          ? metRecommended
                            ? ` (Meets ${recommendedSandboxDays}d rec.)`
                            : ` (Under ${recommendedSandboxDays}d rec.)`
                          : ''}
                      </span>
                      <span>·</span>
                      <span>{stats.activeCounselorsCount} counselors</span>
                      <span>·</span>
                      <span>{stats.sandboxCouplesCount} test couples</span>
                      <span>·</span>
                      <span>{stats.sandboxSessionsCount} test scheds</span>
                      <span>·</span>
                      <span>{stats.sandboxCertsCount} test certs</span>
                    </div>

                    {req.note && (
                      <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                        Encoder note: &ldquo;{req.note}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => {
                        setDeclineTarget({ municipalityId: muni.id, municipalityName: muni.name });
                        setDeclineNote('');
                      }}
                      className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      Keep in Sandbox
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        setConfirmAction({
                          type: 'approve_municipality',
                          municipalityId: muni.id,
                          municipalityName: muni.name,
                          title: `Approve Go-Live for Municipality of ${muni.name}?`,
                          description: `Municipality of ${muni.name} will switch to LIVE production mode immediately. All sandbox couples, schedules, attendance logs, and test certificates in ${muni.name} will be permanently hard-deleted for a clean Live start.`,
                          couplesCount: stats.sandboxCouplesCount,
                          sessionsCount: stats.sandboxSessionsCount,
                          certsCount: stats.sandboxCertsCount,
                        })
                      }
                      className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>Approve &amp; Go Live</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Filter Bar for Municipalities */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg text-xs">
          {(
            [
              { id: 'all' as const, label: `All (${totals.totalMunicipalities})` },
              { id: 'sandbox' as const, label: `Sandbox (${totals.sandboxMuniCount})` },
              { id: 'live' as const, label: `Live (${totals.liveMuniCount})` },
              { id: 'requested' as const, label: `Requested (${totals.pendingRequestsCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={muniFilter}
            onChange={(e) => setMuniFilter(e.target.value)}
            placeholder="Filter municipality or district..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
          />
        </div>
      </div>

      {/* Per-District Municipality Rosters (Single-Elevation Cards with Hairline Dividers) */}
      <div className="space-y-4">
        {districtStats.map((d) => {
          const isEnablingDist = busyKey === `enable:${d.districtName}`;
          const hasDistrictSandboxRecords =
            d.sandboxCouplesCount > 0 || d.sandboxSessionsCount > 0;
          if (
            (muniFilter.trim() || statusFilter !== 'all') &&
            d.filteredMunicipalities.length === 0
          ) {
            return null;
          }

          return (
            <section
              key={d.districtName}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{d.districtName}</h3>
                  <p className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                    {d.allMunicipalities.length} registered LGU
                    {d.allMunicipalities.length === 1 ? '' : 's'} · {d.sandboxCount} Sandbox ·{' '}
                    {d.liveCount} Live
                  </p>
                </div>

                {d.allMunicipalities.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {d.liveCount > 0 && (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => handleEnableDistrictSandbox(d.districtName)}
                        className="px-2.5 py-1.5 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      >
                        {isEnablingDist ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <FlaskConical className="w-3 h-3" />
                        )}
                        <span>District → Sandbox</span>
                      </button>
                    )}

                    {d.sandboxCount > 0 && (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() =>
                          setConfirmAction({
                            type: 'end_district',
                            district: d.districtName,
                            title: `Approve Go-Live for All LGUs in ${d.districtName}?`,
                            description: `All ${d.sandboxCount} Sandbox municipality(ies) in ${d.districtName} will switch to LIVE production mode, and all sandbox couples, schedules, and test certificates in this district will be permanently hard-deleted.`,
                            couplesCount: d.sandboxCouplesCount,
                            sessionsCount: d.sandboxSessionsCount,
                            certsCount: d.sandboxCertsCount,
                          })
                        }
                        className="px-2.5 py-1.5 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-950 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      >
                        <Radio className="w-3 h-3" />
                        <span>Approve All → Live</span>
                      </button>
                    )}

                    {hasDistrictSandboxRecords && (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() =>
                          setConfirmAction({
                            type: 'purge_district',
                            district: d.districtName,
                            title: `Reset Sandbox Data for ${d.districtName}?`,
                            description: `Permanently hard-deletes all sandbox test couples, schedules, and certificates in ${d.districtName} without changing Live/Sandbox status.`,
                            couplesCount: d.sandboxCouplesCount,
                            sessionsCount: d.sandboxSessionsCount,
                            certsCount: d.sandboxCertsCount,
                          })
                        }
                        className="px-2.5 py-1.5 border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Reset District Test Data</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {d.filteredMunicipalities.length === 0 ? (
                <p className="px-5 py-5 text-xs text-slate-500">
                  No municipalities registered in {d.districtName} yet. Newly added municipalities
                  start in Sandbox automatically.
                </p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {d.filteredMunicipalities.map((m) => {
                    const st = municipalityStatsMap.get(m.id);
                    if (!st) return null;
                    const isBusyMuni = busyKey === `muni_sbx:${m.id}`;
                    const hasMuniSandboxRecords =
                      st.sandboxCouplesCount > 0 || st.sandboxSessionsCount > 0;

                    return (
                      <div
                        key={m.id}
                        className="px-5 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/60 transition"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <p className="text-xs font-bold text-slate-900">
                              Municipality of {m.name}
                            </p>
                            <span className="text-slate-300">·</span>
                            {st.isSandbox ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800">
                                <FlaskConical className="w-3 h-3" />
                                <span>Sandbox</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                                <Radio className="w-3 h-3" />
                                <span>Live</span>
                              </span>
                            )}
                            {st.pendingRequest && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span className="text-[11px] font-bold text-sky-700">
                                  Go-Live Requested by {st.pendingRequest.requestedBy}
                                </span>
                              </>
                            )}
                          </div>

                          <p className="text-[11px] text-slate-500 font-mono-tabular">
                            {st.isSandbox ? (
                              <>
                                Day {st.sandboxDays + 1} in Sandbox
                                {st.sandboxStartedAt
                                  ? ` (since ${formatDateMmDdYyyy(st.sandboxStartedAt)})`
                                  : ''}
                                {' · '}
                              </>
                            ) : null}
                            Live: {st.liveCouplesCount} couples / {st.liveSessionsCount} sched ·
                            Sandbox: {st.sandboxCouplesCount} couples / {st.sandboxSessionsCount}{' '}
                            sched / {st.sandboxCertsCount} certs
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {st.isSandbox ? (
                            <>
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() =>
                                  setConfirmAction({
                                    type: 'approve_municipality',
                                    municipalityId: m.id,
                                    municipalityName: m.name,
                                    title: `Approve Go-Live for Municipality of ${m.name}?`,
                                    description: `Municipality of ${m.name} will switch to LIVE production mode. All sandbox couples, schedules, attendance logs, and test certificates for ${m.name} will be permanently hard-deleted.`,
                                    couplesCount: st.sandboxCouplesCount,
                                    sessionsCount: st.sandboxSessionsCount,
                                    certsCount: st.sandboxCertsCount,
                                  })
                                }
                                className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                              >
                                <Radio className="w-3.5 h-3.5" />
                                <span>
                                  {st.pendingRequest ? 'Approve Request' : 'Approve Live'}
                                </span>
                              </button>

                              {hasMuniSandboxRecords && (
                                <button
                                  type="button"
                                  disabled={busyKey !== null}
                                  onClick={() =>
                                    setConfirmAction({
                                      type: 'purge_municipality',
                                      municipalityId: m.id,
                                      municipalityName: m.name,
                                      title: `Reset Sandbox Data for ${m.name}?`,
                                      description: `Municipality of ${m.name} will stay in SANDBOX mode while its test couples, schedules, and certificates are permanently hard-deleted for a fresh practice run.`,
                                      couplesCount: st.sandboxCouplesCount,
                                      sessionsCount: st.sandboxSessionsCount,
                                      certsCount: st.sandboxCertsCount,
                                    })
                                  }
                                  className="px-2.5 py-1.5 border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Reset Test Data</span>
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => handleSwitchMunicipalityToSandbox(m.id, m.name)}
                                className="px-3 py-1.5 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                              >
                                {isBusyMuni ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <FlaskConical className="w-3.5 h-3.5" />
                                )}
                                <span>Return to Sandbox</span>
                              </button>

                              {hasMuniSandboxRecords && (
                                <button
                                  type="button"
                                  disabled={busyKey !== null}
                                  onClick={() =>
                                    setConfirmAction({
                                      type: 'purge_municipality',
                                      municipalityId: m.id,
                                      municipalityName: m.name,
                                      title: `Purge Practice Sandbox Data in ${m.name}?`,
                                      description: `Municipality of ${m.name} remains LIVE. Permanently hard-deletes leftover sandbox practice couples, schedules, and certificates while keeping all Live records untouched.`,
                                      couplesCount: st.sandboxCouplesCount,
                                      sessionsCount: st.sandboxSessionsCount,
                                      certsCount: st.sandboxCertsCount,
                                    })
                                  }
                                  className="px-2.5 py-1.5 border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Purge Practice</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Carry-Over vs Hard-Delete Reference Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 text-xs">
        <div className="p-4 space-y-1">
          <p className="font-bold text-emerald-900 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Always Carried to Live (Never Deleted)</span>
          </p>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            Municipalities &amp; official logos · Staff accounts (Encoders, Assistants,
            Supervisors, Managers) · Partner Counselors directory · Form Builder questionnaires ·
            Certificate templates &amp; signatories · Editable municipal post-Part-1 instructions ·
            Almanac &amp; app branding.
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="font-bold text-rose-900 flex items-center gap-1.5">
            <Trash2 className="w-4 h-4 text-rose-700 shrink-0" />
            <span>Isolated to Sandbox &amp; Hard-Deleted on Go-Live</span>
          </p>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            Sandbox couple applications (<code className="font-mono">SBX-...</code>) · Sandbox Part
            1 &amp; Part 2 responses · Sandbox PMOC schedules (
            <code className="font-mono">SBX-SCH-...</code>) · Sandbox attendance records · Sandbox
            PMO/PMC certificates (<code className="font-mono">SANDBOX-PMO-...</code> /{' '}
            <code className="font-mono">SANDBOX-PMC-...</code>, watermarked{' '}
            <strong>NOT VALID FOR MARRIAGE LICENSE</strong>).
          </p>
        </div>
      </div>

      {/* Keep in Sandbox (Decline Go-Live Request) Modal */}
      {declineTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Keep {declineTarget.municipalityName} in Sandbox
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Give this municipality more practice time before approving Live production.
                </p>
              </div>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => setDeclineTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="superadmin-decline-note"
                className="block text-xs font-semibold text-slate-700"
              >
                Feedback for Municipal Encoder (Optional)
              </label>
              <textarea
                id="superadmin-decline-note"
                rows={3}
                value={declineNote}
                onChange={(e) => setDeclineNote(e.target.value)}
                placeholder="e.g., Please practice at least one full PMOC Hub batch and verify counselor accreditation numbers before re-requesting Live."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => setDeclineTarget(null)}
                className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={handleConfirmDecline}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyKey !== null && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Keep in Sandbox</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hard-Delete Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">{confirmAction.title}</h3>
              </div>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => setConfirmAction(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close confirmation modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">{confirmAction.description}</p>

            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-1.5 text-xs">
              <p className="font-bold text-rose-900">Records to be Permanently Hard-Deleted:</p>
              <ul className="space-y-1 text-rose-900/90 font-mono-tabular">
                <li>• {confirmAction.couplesCount} Sandbox Couple Application(s)</li>
                <li>• {confirmAction.sessionsCount} Sandbox PMOC Schedule(s)</li>
                <li>• {confirmAction.certsCount} Sandbox Certificate(s)</li>
              </ul>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Protected &amp; Carried to Live:</strong> All Live couple records,
                municipalities, encoders, assistants, partner counselors, questionnaires, office
                instructions, and certificate formats will NOT be affected.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={executeConfirmedAction}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyKey !== null ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {busyKey !== null ? 'Deleting & Updating...' : 'Confirm & Hard-Delete'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
