import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import {
  ApiNotConfiguredError,
  fetchSupabaseStorageApi,
  type SupabaseStorageReport,
  type SupabaseTableStorageMetric,
} from '../lib/apiClient';
import { formatDateTimeMmDdYyyy } from '../utils/dateFormat';
import { StickyTabHeader } from './StickyTabHeader';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  FlaskConical,
  HardDrive,
  Image as ImageIcon,
  Info,
  Layers,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';

type SupabasePlanKey = 'free' | 'pro';

interface SupabasePlanQuota {
  id: SupabasePlanKey;
  label: string;
  dbBytes: number;
  fileStorageBytes: number;
}

const SUPABASE_PLANS: Record<SupabasePlanKey, SupabasePlanQuota> = {
  free: {
    id: 'free',
    label: 'Free Plan (500 MB DB · 1 GB Files)',
    dbBytes: 500 * 1024 * 1024,
    fileStorageBytes: 1024 * 1024 * 1024,
  },
  pro: {
    id: 'pro',
    label: 'Pro Plan (8 GB DB · 100 GB Files)',
    dbBytes: 8 * 1024 * 1024 * 1024,
    fileStorageBytes: 100 * 1024 * 1024 * 1024,
  },
};

const PLAN_STORAGE_KEY = 'iupod_superadmin_supabase_plan';

const TABLE_BAR_COLORS: Record<string, string> = {
  couples: 'bg-sky-600',
  municipalities: 'bg-indigo-600',
  questionnaire_configs: 'bg-violet-600',
  counselors: 'bg-emerald-600',
  sessions: 'bg-amber-500',
  users: 'bg-rose-500',
};

const TABLE_LABELS: Record<string, string> = {
  couples: 'Couples (Part 1, Part 2 & Certificates)',
  municipalities: 'Municipalities (Logos & Cert Templates)',
  questionnaire_configs: 'Forms & App Configs',
  counselors: 'Counselors & Avatars',
  sessions: 'PMOC Sessions / Schedules',
  users: 'Staff Accounts',
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  const decimals = idx === 0 ? 0 : val >= 100 ? 1 : 2;
  return `${val.toFixed(decimals)} ${units[idx]}`;
}

function measureJsonBytes(val: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(val ?? null)).length;
  } catch {
    return 0;
  }
}

function getUsageTone(pct: number): {
  label: string;
  barClass: string;
  badgeClass: string;
  ringClass: string;
} {
  if (pct >= 85) {
    return {
      label: 'Critical',
      barClass: 'bg-rose-600',
      badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
      ringClass: 'border-rose-200',
    };
  }
  if (pct >= 70) {
    return {
      label: 'Warning',
      barClass: 'bg-amber-500',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      ringClass: 'border-amber-200',
    };
  }
  return {
    label: 'Healthy',
    barClass: 'bg-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    ringClass: 'border-slate-200',
  };
}

export const SuperAdminMonitoringTab: React.FC = () => {
  const {
    isSuperAdmin,
    rawCouples,
    rawSessions,
    municipalities,
    users,
    counselors,
    forms,
  } = useIUPOD();

  const [planKey, setPlanKey] = useState<SupabasePlanKey>(() => {
    try {
      const saved = window.localStorage.getItem(PLAN_STORAGE_KEY);
      return saved === 'pro' ? 'pro' : 'free';
    } catch {
      return 'free';
    }
  });

  const [report, setReport] = useState<SupabaseStorageReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const buildClientFallbackReport = useCallback((): SupabaseStorageReport => {
    let liveCouplesCount = 0;
    let sandboxCouplesCount = 0;
    let liveCouplesBytes = 0;
    let sandboxCouplesBytes = 0;
    let printedSnapshotsBytes = 0;

    for (const c of rawCouples) {
      const b = measureJsonBytes(c);
      if (c.isSandbox) {
        sandboxCouplesCount += 1;
        sandboxCouplesBytes += b;
      } else {
        liveCouplesCount += 1;
        liveCouplesBytes += b;
      }
      if (c.certificate?.printedSnapshot) {
        printedSnapshotsBytes += measureJsonBytes(c.certificate.printedSnapshot);
      }
      if (c.orientationCertificate?.printedSnapshot) {
        printedSnapshotsBytes += measureJsonBytes(c.orientationCertificate.printedSnapshot);
      }
      if (c.counselingCertificate?.printedSnapshot) {
        printedSnapshotsBytes += measureJsonBytes(c.counselingCertificate.printedSnapshot);
      }
    }

    let liveSessionsCount = 0;
    let sandboxSessionsCount = 0;
    let sandboxSessionsBytes = 0;
    for (const s of rawSessions) {
      if (s.isSandbox) {
        sandboxSessionsCount += 1;
        sandboxSessionsBytes += measureJsonBytes(s);
      } else {
        liveSessionsCount += 1;
      }
    }

    let inlineLogosBytes = 0;
    for (const m of municipalities) {
      if (m.logoUrl?.startsWith('data:')) inlineLogosBytes += measureJsonBytes(m.logoUrl);
      for (const u of m.certificateDesign?.additionalLogoUrls || []) {
        if (u?.startsWith('data:')) inlineLogosBytes += measureJsonBytes(u);
      }
    }

    let counselorAvatarsBytes = 0;
    for (const c of counselors) {
      if (c.photoUrl?.startsWith('data:')) counselorAvatarsBytes += measureJsonBytes(c.photoUrl);
    }

    const tables: SupabaseTableStorageMetric[] = [
      {
        name: 'couples',
        rowCount: rawCouples.length,
        totalBytes: liveCouplesBytes + sandboxCouplesBytes,
        tableBytes: liveCouplesBytes + sandboxCouplesBytes,
        indexBytes: 0,
        toastBytes: 0,
      },
      {
        name: 'municipalities',
        rowCount: municipalities.length,
        totalBytes: measureJsonBytes(municipalities),
        tableBytes: measureJsonBytes(municipalities),
        indexBytes: 0,
        toastBytes: 0,
      },
      {
        name: 'questionnaire_configs',
        rowCount: forms.length,
        totalBytes: measureJsonBytes(forms),
        tableBytes: measureJsonBytes(forms),
        indexBytes: 0,
        toastBytes: 0,
      },
      {
        name: 'counselors',
        rowCount: counselors.length,
        totalBytes: measureJsonBytes(counselors),
        tableBytes: measureJsonBytes(counselors),
        indexBytes: 0,
        toastBytes: 0,
      },
      {
        name: 'sessions',
        rowCount: rawSessions.length,
        totalBytes: measureJsonBytes(rawSessions),
        tableBytes: measureJsonBytes(rawSessions),
        indexBytes: 0,
        toastBytes: 0,
      },
      {
        name: 'users',
        rowCount: users.length,
        totalBytes: measureJsonBytes(users),
        tableBytes: measureJsonBytes(users),
        indexBytes: 0,
        toastBytes: 0,
      },
    ].sort((a, b) => b.totalBytes - a.totalBytes);

    const totalBytes = tables.reduce((acc, t) => acc + t.totalBytes, 0);
    const totalRecords = tables.reduce((acc, t) => acc + t.rowCount, 0);

    return {
      projectRef: 'rhlyuybyvskxrbaturgt',
      measuredAt: new Date().toISOString(),
      dbLatencyMs: 0,
      telemetryMode: 'client_estimate',
      rpcErrorNote:
        'Local Vite mode detected (Vercel /api/staff/storage unavailable). Showing in-memory payload estimate.',
      databaseBytes: totalBytes,
      publicSchemaBytes: totalBytes,
      systemOverheadBytes: 0,
      fileStorageBytes: 0,
      fileStorageCount: 0,
      totalRecords,
      avgCoupleBytes:
        rawCouples.length > 0
          ? Math.round((liveCouplesBytes + sandboxCouplesBytes) / rawCouples.length)
          : 0,
      tables,
      storageBuckets: [],
      breakdown: {
        liveCouplesCount,
        sandboxCouplesCount,
        liveCouplesBytes,
        sandboxCouplesBytes,
        liveSessionsCount,
        sandboxSessionsCount,
        sandboxSessionsBytes,
        printedSnapshotsBytes,
        inlineLogosBytes,
        counselorAvatarsBytes,
      },
    };
  }, [rawCouples, rawSessions, municipalities, users, counselors, forms]);

  const loadStorageMetrics = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchSupabaseStorageApi();
        if (res.success && res.data) {
          setReport(res.data);
        } else {
          setErrorMsg(res.error || 'Could not load Supabase storage telemetry.');
          setReport(buildClientFallbackReport());
        }
      } catch (err: any) {
        if (err instanceof ApiNotConfiguredError) {
          setReport(buildClientFallbackReport());
        } else {
          setErrorMsg(err?.message || 'Failed to query Supabase storage endpoint.');
          setReport(buildClientFallbackReport());
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [buildClientFallbackReport]
  );

  useEffect(() => {
    if (!isSuperAdmin) return;
    void loadStorageMetrics(false);
  }, [isSuperAdmin, loadStorageMetrics]);

  const handlePlanChange = (nextPlan: SupabasePlanKey) => {
    setPlanKey(nextPlan);
    try {
      window.localStorage.setItem(PLAN_STORAGE_KEY, nextPlan);
    } catch {
      // Ignore storage quota errors
    }
  };

  const activePlan = SUPABASE_PLANS[planKey];

  const derived = useMemo(() => {
    if (!report) return null;
    const dbPct = Math.min(100, (report.databaseBytes / activePlan.dbBytes) * 100);
    const dbRemainingBytes = Math.max(0, activePlan.dbBytes - report.databaseBytes);
    const filePct = Math.min(100, (report.fileStorageBytes / activePlan.fileStorageBytes) * 100);
    const fileRemainingBytes = Math.max(0, activePlan.fileStorageBytes - report.fileStorageBytes);
    const estCoupleCapacity =
      report.avgCoupleBytes > 0 ? Math.floor(dbRemainingBytes / report.avgCoupleBytes) : null;
    const totalPublicTableBytes = report.tables.reduce((acc, t) => acc + t.totalBytes, 0);
    const sandboxTotalBytes =
      report.breakdown.sandboxCouplesBytes + report.breakdown.sandboxSessionsBytes;
    const inlineMediaTotalBytes =
      report.breakdown.printedSnapshotsBytes +
      report.breakdown.inlineLogosBytes +
      report.breakdown.counselorAvatarsBytes;

    return {
      dbPct,
      dbRemainingBytes,
      dbTone: getUsageTone(dbPct),
      filePct,
      fileRemainingBytes,
      fileTone: getUsageTone(filePct),
      estCoupleCapacity,
      totalPublicTableBytes,
      sandboxTotalBytes,
      inlineMediaTotalBytes,
    };
  }, [report, activePlan]);

  if (!isSuperAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-600">
        Monitoring is restricted to the Super Admin account.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Frozen Header Card */}
      <StickyTabHeader
        mobileTitle="Storage Monitoring"
        mobileQuickActions={
          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => void loadStorageMetrics(true)}
            className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white cursor-pointer disabled:opacity-50"
            title="Refresh Now"
            aria-label="Refresh Storage Metrics"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        }
      >
      <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              Supabase Storage Monitoring
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-emerald-700" />
              Super Admin Only
            </span>
            {report && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  report.telemetryMode === 'exact_postgres'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {report.telemetryMode === 'exact_postgres'
                  ? 'Exact Postgres Disk Telemetry'
                  : report.telemetryMode === 'estimated_payload'
                  ? 'Estimated Table Payload'
                  : 'Local Payload Estimate'}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 hidden md:block">
            Live database disk footprint, per-table storage distribution, file bucket capacity, and
            sandbox vs. live data weight for project{' '}
            <code className="font-mono text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">
              {report?.projectRef || 'rhlyuybyvskxrbaturgt'}
            </code>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            aria-label="Supabase Plan Quota"
            value={planKey}
            onChange={(e) => handlePlanChange(e.target.value as SupabasePlanKey)}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer"
          >
            <option value="free">{SUPABASE_PLANS.free.label}</option>
            <option value="pro">{SUPABASE_PLANS.pro.label}</option>
          </select>

          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => void loadStorageMetrics(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Checking...' : 'Refresh Now'}</span>
          </button>
        </div>
      </div>
      </StickyTabHeader>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading && !report ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-slate-400" />
          <span>Measuring Supabase database and bucket storage levels...</span>
        </div>
      ) : report && derived ? (
        <>
          {/* Exact Postgres RPC Tip Banner (only shown if Migration 006 hasn't been applied yet) */}
          {report.telemetryMode !== 'exact_postgres' && (
            <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Showing table payload estimate — run Migration 006 for exact PostgreSQL disk size
                </p>
                <p className="text-sky-900/80 leading-relaxed">
                  Run{' '}
                  <code className="font-mono bg-white/80 px-1.5 py-0.5 rounded border border-sky-200">
                    supabase/migrations/202612290006_superadmin_storage_monitoring_rpc.sql
                  </code>{' '}
                  in your Supabase SQL Editor to enable exact{' '}
                  <code className="font-mono">pg_database_size()</code>, index, TOAST, and Storage
                  bucket byte measurements.
                </p>
              </div>
            </div>
          )}

          {/* Primary Storage Level Hero Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* PostgreSQL Database Storage Gauge */}
            <div
              className={`bg-white border ${derived.dbTone.ringClass} rounded-2xl p-5 shadow-xs space-y-4`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      PostgreSQL Database Storage
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      {report.telemetryMode === 'exact_postgres'
                        ? 'Total database disk usage (tables + indexes + TOAST + system)'
                        : 'Estimated JSON payload across all public tables'}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${derived.dbTone.badgeClass}`}
                >
                  {derived.dbTone.label}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-mono-tabular">
                      {formatBytes(report.databaseBytes)}
                    </span>
                    <span className="text-xs text-slate-500 font-mono-tabular">
                      / {formatBytes(activePlan.dbBytes)}
                    </span>
                  </div>
                  <span className="text-sm font-bold text-slate-800 font-mono-tabular">
                    {derived.dbPct < 0.01 && report.databaseBytes > 0
                      ? '< 0.01%'
                      : `${derived.dbPct.toFixed(2)}%`}
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-3.5 rounded-full bg-slate-100 overflow-hidden border border-slate-200/80">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${derived.dbTone.barClass}`}
                    style={{
                      width: `${Math.max(report.databaseBytes > 0 ? 1.5 : 0, derived.dbPct)}%`,
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono-tabular">
                  <span>Remaining: {formatBytes(derived.dbRemainingBytes)}</span>
                  {derived.estCoupleCapacity !== null && (
                    <span>
                      Est. room: ~{derived.estCoupleCapacity.toLocaleString()} more couples
                    </span>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                  <div className="text-[10px] text-slate-500 font-medium">Public Tables</div>
                  <div className="text-xs font-bold text-slate-900 font-mono-tabular mt-0.5">
                    {formatBytes(report.publicSchemaBytes)}
                  </div>
                </div>
                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                  <div className="text-[10px] text-slate-500 font-medium">System / Auth</div>
                  <div className="text-xs font-bold text-slate-900 font-mono-tabular mt-0.5">
                    {report.telemetryMode === 'exact_postgres'
                      ? formatBytes(report.systemOverheadBytes)
                      : '—'}
                  </div>
                </div>
                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                  <div className="text-[10px] text-slate-500 font-medium">DB Latency</div>
                  <div className="text-xs font-bold text-emerald-700 font-mono-tabular mt-0.5 inline-flex items-center gap-1 justify-center">
                    <CheckCircle2 className="w-3 h-3" />
                    {report.dbLatencyMs > 0 ? `${report.dbLatencyMs} ms` : 'Local'}
                  </div>
                </div>
              </div>
            </div>

            {/* Supabase File Storage (Buckets) Gauge */}
            <div
              className={`bg-white border ${derived.fileTone.ringClass} rounded-2xl p-5 shadow-xs space-y-4`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-violet-50 border border-violet-200 text-violet-700 flex items-center justify-center shrink-0">
                    <HardDrive className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Supabase File Storage (Buckets)
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Uploaded objects stored in Supabase Storage buckets
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${derived.fileTone.badgeClass}`}
                >
                  {derived.fileTone.label}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-mono-tabular">
                      {formatBytes(report.fileStorageBytes)}
                    </span>
                    <span className="text-xs text-slate-500 font-mono-tabular">
                      / {formatBytes(activePlan.fileStorageBytes)}
                    </span>
                  </div>
                  <span className="text-sm font-bold text-slate-800 font-mono-tabular">
                    {derived.filePct < 0.01 && report.fileStorageBytes > 0
                      ? '< 0.01%'
                      : `${derived.filePct.toFixed(2)}%`}
                  </span>
                </div>

                <div className="w-full h-3.5 rounded-full bg-slate-100 overflow-hidden border border-slate-200/80">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${derived.fileTone.barClass}`}
                    style={{
                      width: `${Math.max(report.fileStorageBytes > 0 ? 1.5 : 0, derived.filePct)}%`,
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono-tabular">
                  <span>Remaining: {formatBytes(derived.fileRemainingBytes)}</span>
                  <span>
                    {report.storageBuckets.length}{' '}
                    {report.storageBuckets.length === 1 ? 'bucket' : 'buckets'} ·{' '}
                    {report.fileStorageCount.toLocaleString()} files
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100">
                {report.storageBuckets.length === 0 ? (
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    No Supabase Storage buckets created yet. Logos, counselor avatars, and frozen
                    certificate snapshots are currently stored inside PostgreSQL tables (counted in
                    the Database gauge on the left).
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-24 overflow-y-auto">
                    {report.storageBuckets.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between text-xs bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-slate-800 truncate">{b.name}</span>
                          <span className="px-1.5 py-0.2 rounded text-[10px] bg-slate-200 text-slate-700">
                            {b.isPublic ? 'Public' : 'Private'}
                          </span>
                        </div>
                        <span className="font-mono-tabular text-slate-700 shrink-0">
                          {b.fileCount} files · {formatBytes(b.totalBytes)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Quick Footprint Highlights (Records, Sandbox Weight, Inline Media) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Total Records Across Tables</span>
                <Server className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 font-mono-tabular">
                {report.totalRecords.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500">
                Avg couple record:{' '}
                <strong className="font-mono-tabular text-slate-700">
                  {formatBytes(report.avgCoupleBytes)}
                </strong>
                {' · '}Checked {formatDateTimeMmDdYyyy(report.measuredAt)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Sandbox Test Data Footprint</span>
                <FlaskConical className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-extrabold text-amber-800 font-mono-tabular">
                {formatBytes(derived.sandboxTotalBytes)}
              </div>
              <div className="text-[11px] text-slate-500 font-mono-tabular">
                {report.breakdown.sandboxCouplesCount} sandbox couples ·{' '}
                {report.breakdown.sandboxSessionsCount} sandbox sessions (vs{' '}
                {report.breakdown.liveCouplesCount} live couples)
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Inline Images &amp; Cert Snapshots</span>
                <ImageIcon className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-extrabold text-indigo-900 font-mono-tabular">
                {formatBytes(derived.inlineMediaTotalBytes)}
              </div>
              <div className="text-[11px] text-slate-500 font-mono-tabular">
                Logos: {formatBytes(report.breakdown.inlineLogosBytes)} · Avatars:{' '}
                {formatBytes(report.breakdown.counselorAvatarsBytes)} · Snapshots:{' '}
                {formatBytes(report.breakdown.printedSnapshotsBytes)}
              </div>
            </div>
          </div>

          {/* Per-Table Storage Distribution */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-slate-700" />
                <h2 className="text-sm font-bold text-slate-900">
                  Per-Table Storage Breakdown (`public` schema)
                </h2>
              </div>
              <span className="text-[11px] font-mono-tabular text-slate-500">
                {report.tables.length} tables · {formatBytes(derived.totalPublicTableBytes)} total
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                    <th className="py-2.5 px-4 font-semibold">Table</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Rows</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Table Data</th>
                    {report.telemetryMode === 'exact_postgres' && (
                      <>
                        <th className="py-2.5 px-4 font-semibold text-right">Indexes</th>
                        <th className="py-2.5 px-4 font-semibold text-right">TOAST</th>
                      </>
                    )}
                    <th className="py-2.5 px-4 font-semibold text-right">Total Size</th>
                    <th className="py-2.5 px-4 font-semibold w-48">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.tables.map((t) => {
                    const sharePct =
                      derived.totalPublicTableBytes > 0
                        ? (t.totalBytes / derived.totalPublicTableBytes) * 100
                        : 0;
                    const barColor = TABLE_BAR_COLORS[t.name] || 'bg-slate-600';
                    return (
                      <tr key={t.name} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-mono font-bold text-slate-900">{t.name}</div>
                          {TABLE_LABELS[t.name] && (
                            <div className="text-[11px] text-slate-500">{TABLE_LABELS[t.name]}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-800">
                          {t.rowCount.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-700">
                          {formatBytes(t.tableBytes)}
                        </td>
                        {report.telemetryMode === 'exact_postgres' && (
                          <>
                            <td className="py-3 px-4 text-right font-mono-tabular text-slate-600">
                              {formatBytes(t.indexBytes)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular text-slate-600">
                              {formatBytes(t.toastBytes)}
                            </td>
                          </>
                        )}
                        <td className="py-3 px-4 text-right font-mono-tabular font-bold text-slate-900">
                          {formatBytes(t.totalBytes)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${barColor}`}
                                style={{ width: `${Math.max(t.totalBytes > 0 ? 2 : 0, sharePct)}%` }}
                              />
                            </div>
                            <span className="w-11 text-right font-mono-tabular text-[11px] text-slate-600">
                              {sharePct.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
