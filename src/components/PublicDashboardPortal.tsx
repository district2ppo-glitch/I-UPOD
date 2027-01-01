import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PublicDashboardPayload } from '../types';
import { fetchPublicDashboardRemote } from '../lib/supabaseService';
import { useIUPOD } from '../context/IUPODContext';
import {
  buildPublicDashboardPayload,
  PUBLIC_PART2_MIN_RESPONDENTS,
} from '../utils/dashboardPrivacyUtils';
import { IupodOfficialLogo } from './IupodOfficialLogo';
import { IloiloDistrictMap, ILOILO_DISTRICT_LIST, normalizeIloiloLguName } from './IloiloDistrictMap';
import { ILOILO_MAP_LGUS } from '../data/iloiloMapPaths';
import { DEFAULT_CERTIFICATE_DESIGN } from '../lib/supabaseService';
import type { Municipality } from '../types';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Filter,
  Globe,
  HeartHandshake,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';

interface PublicDashboardPortalProps {
  onExit: () => void;
}

const MONTH_OPTIONS = [
  { value: 'all', label: 'Whole Year' },
  { value: '1', label: 'January' },
  { value: '2', label: 'February' },
  { value: '3', label: 'March' },
  { value: '4', label: 'April' },
  { value: '5', label: 'May' },
  { value: '6', label: 'June' },
  { value: '7', label: 'July' },
  { value: '8', label: 'August' },
  { value: '9', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

export const PublicDashboardPortal: React.FC<PublicDashboardPortalProps> = ({ onExit }) => {
  const {
    currentUser,
    isSuperAdmin,
    publicDashboardConfig,
    couples,
    sessions,
    municipalities,
    activeForm,
  } = useIUPOD();

  const [year, setYear] = useState<string>('all');
  const [month, setMonth] = useState<string>('all');
  const [district, setDistrict] = useState<string>('all');
  const [municipalityId, setMunicipalityId] = useState<string>('all');
  const [questionStage, setQuestionStage] = useState<'all' | 'part1_pre_intake' | 'part2_office_exam'>('all');
  const [part2LayoutOrder, setPart2LayoutOrder] = useState<'balanced' | 'form'>('balanced');

  const [data, setData] = useState<PublicDashboardPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchPublicDashboardRemote({
      year,
      month,
      district,
      municipalityId,
    });
    if (res.success && res.data) {
      setData(res.data);
      setLoading(false);
      return;
    }

    // Local dev fallback when staff/Super Admin previews without Vercel serverless functions running
    if (currentUser && (publicDashboardConfig.enabled || isSuperAdmin)) {
      const localPayload = buildPublicDashboardPayload({
        enabled: true,
        couples,
        sessions,
        municipalities,
        form: activeForm,
        filters: { year, month, district, municipalityId },
      });
      setData(localPayload);
      setLoading(false);
      return;
    }

    setError(res.error || 'Could not load public dashboard.');
    setLoading(false);
  }, [
    year,
    month,
    district,
    municipalityId,
    currentUser,
    publicDashboardConfig.enabled,
    isSuperAdmin,
    couples,
    sessions,
    municipalities,
    activeForm,
  ]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const filteredMunicipalities = useMemo(() => {
    if (!data) return [];
    if (district === 'all') return data.municipalities;
    return data.municipalities.filter((m) => m.district === district);
  }, [data, district]);

  const publicMapMunicipalities = useMemo<Municipality[]>(() => {
    if (!data) return [];
    return data.municipalities.map((m) => ({
      id: m.id,
      name: m.name,
      province: 'Iloilo',
      district: m.district,
      hallAddress: '',
      contactNumber: '',
      certificateDesign: DEFAULT_CERTIFICATE_DESIGN,
      createdAt: data.generatedAt,
    }));
  }, [data]);

  const publicMapStatsByMuniId = useMemo(() => {
    const out: Record<string, { couples: number; conflicts: number; certificates: number }> = {};
    if (!data) return out;
    for (const m of data.municipalityStats) {
      out[m.municipalityId] = {
        couples: m.couples,
        conflicts: 0,
        certificates: m.certificates,
      };
    }
    return out;
  }, [data]);

  const selectedMuniName = useMemo(() => {
    if (!data || municipalityId === 'all') return null;
    return data.municipalities.find((m) => m.id === municipalityId)?.name || null;
  }, [data, municipalityId]);

  const selectedLguPsgc = useMemo(() => {
    if (!selectedMuniName) return null;
    const norm = normalizeIloiloLguName(selectedMuniName);
    return (
      ILOILO_MAP_LGUS.find((l) => normalizeIloiloLguName(l.name) === norm)?.psgc || null
    );
  }, [selectedMuniName]);

  const { visiblePart1Questions, visiblePart2Questions } = useMemo(() => {
    if (!data) {
      return {
        visiblePart1Questions: [] as PublicDashboardPayload['questionStats'],
        visiblePart2Questions: [] as PublicDashboardPayload['questionStats'],
      };
    }
    const p1 =
      questionStage === 'part2_office_exam'
        ? []
        : data.questionStats.filter((q) => q.stage !== 'part2_office_exam');
    const p2Raw =
      questionStage === 'part1_pre_intake'
        ? []
        : data.questionStats.filter((q) => q.stage === 'part2_office_exam');

    if (part2LayoutOrder === 'form' || p2Raw.length <= 2) {
      return { visiblePart1Questions: p1, visiblePart2Questions: p2Raw };
    }

    type MeasuredPublicPart2 = {
      q: PublicDashboardPayload['questionStats'][number];
      groupKey: string;
      weight: number;
      idx: number;
    };

    const measured: MeasuredPublicPart2[] = p2Raw.map((q, idx) => {
      if (q.suppressedForPrivacy) {
        return { q, groupKey: 'suppressed:0', weight: 1.5, idx };
      }
      if (q.totalRespondents === 0) {
        return { q, groupKey: 'empty:0', weight: 1.0, idx };
      }
      if (q.type === 'likert_matrix' && q.matrixStatements && q.matrixStatements.length > 0) {
        const stmtCount = q.matrixStatements.length;
        return {
          q,
          groupKey: `matrix:${stmtCount}`,
          weight: stmtCount === 1 ? 2.5 : 2 + stmtCount * 1.45,
          idx,
        };
      }
      const optCount = Math.min(q.options.length, 10);
      return {
        q,
        groupKey: `opts:${optCount}`,
        weight: 1.5 + optCount * 0.85,
        idx,
      };
    });

    const groups = new Map<string, MeasuredPublicPart2[]>();
    for (const m of measured) {
      const list = groups.get(m.groupKey) || [];
      list.push(m);
      groups.set(m.groupKey, list);
    }

    const pairs: Array<{ items: MeasuredPublicPart2[]; avgWeight: number; firstIdx: number }> = [];
    const leftovers: MeasuredPublicPart2[] = [];

    for (const list of groups.values()) {
      for (let i = 0; i + 1 < list.length; i += 2) {
        pairs.push({
          items: [list[i], list[i + 1]],
          avgWeight: (list[i].weight + list[i + 1].weight) / 2,
          firstIdx: Math.min(list[i].idx, list[i + 1].idx),
        });
      }
      if (list.length % 2 === 1) leftovers.push(list[list.length - 1]);
    }

    leftovers.sort((a, b) => a.weight - b.weight || a.idx - b.idx);
    let finalOdd: MeasuredPublicPart2 | null = null;
    for (let i = 0; i < leftovers.length; i += 2) {
      if (i + 1 < leftovers.length) {
        pairs.push({
          items: [leftovers[i], leftovers[i + 1]],
          avgWeight: (leftovers[i].weight + leftovers[i + 1].weight) / 2,
          firstIdx: Math.min(leftovers[i].idx, leftovers[i + 1].idx),
        });
      } else {
        finalOdd = leftovers[i];
      }
    }

    pairs.sort((a, b) => a.avgWeight - b.avgWeight || a.firstIdx - b.firstIdx);
    const balanced: PublicDashboardPayload['questionStats'] = [];
    for (const pair of pairs) {
      for (const m of pair.items) balanced.push(m.q);
    }
    if (finalOdd) balanced.push(finalOdd.q);

    return { visiblePart1Questions: p1, visiblePart2Questions: balanced };
  }, [data, questionStage, part2LayoutOrder]);

  const visibleQuestionsCount = visiblePart1Questions.length + visiblePart2Questions.length;

  const part1Count = useMemo(
    () => (data ? data.questionStats.filter((q) => q.stage === 'part1_pre_intake').length : 0),
    [data]
  );
  const part2Count = useMemo(
    () => (data ? data.questionStats.filter((q) => q.stage === 'part2_office_exam').length : 0),
    [data]
  );

  const maxTrendVal = useMemo(() => {
    if (!data) return 1;
    return Math.max(1, ...data.monthlyTrend.map((m) => Math.max(m.couples, m.certificates)));
  }, [data]);

  const maxAgeVal = useMemo(() => {
    if (!data) return 1;
    return Math.max(1, ...data.ageBrackets.map((b) => Math.max(b.groom, b.bride)));
  }, [data]);

  const handleCopyShareLink = () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?dashboard=public`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2200);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-14">
      {/* Subtle Top Hablon Gradient Ribbon */}
      <div
        aria-hidden="true"
        className="h-1.5 w-full bg-gradient-to-r from-emerald-500 via-teal-600 to-amber-500"
      />

      {/* Sticky Executive Public Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <IupodOfficialLogo variant="compact" className="h-8 w-auto shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                  Province of Iloilo · Public PMOC Dashboard
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-800">
                  <ShieldCheck className="w-3 h-3" />
                  Zero Personal Info
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                Official Anonymous Aggregate Statistics · Confirmed Live PMO-Certified Couples Only
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">{copiedLink ? 'Link Copied' : 'Share Link'}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              disabled={loading}
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer disabled:opacity-50"
              title="Refresh live statistics"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onExit}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Portal</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {loading && !data ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-slate-600">
            <Loader2 className="w-7 h-7 animate-spin text-teal-600" />
            <p className="text-sm font-semibold">Loading Province of Iloilo Public PMOC Statistics...</p>
          </div>
        ) : error ? (
          <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-3 max-w-lg mx-auto">
            <Lock className="w-8 h-8 text-rose-500 mx-auto" />
            <h2 className="text-base font-bold text-slate-900">Unable to Load Public Dashboard</h2>
            <p className="text-xs text-slate-600">{error}</p>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : data && !data.enabled ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3 max-w-lg mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto">
              <Globe className="w-6 h-6 text-slate-500" />
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Public Dashboard Sharing Is Currently Off
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              The Provincial Super Admin has not enabled public viewing for the i-UPOD PMOC Dashboard yet. Please check back later or sign in as authorized PMOC staff.
            </p>
            <button
              type="button"
              onClick={onExit}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              Return to i-UPOD Login Portal
            </button>
          </div>
        ) : data ? (
          <>
            {/* Privacy Guarantee & Interactive Scope Filters */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-900 font-semibold">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Privacy Protected: Strictly anonymous aggregates of confirmed Live couples issued a PMO Certificate (+ PMC-certified individuals). Names, contacts, addresses &amp; Part 2 groups under {PUBLIC_PART2_MIN_RESPONDENTS} respondents are never shown.
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 font-mono-tabular">
                  Updated {new Date(data.generatedAt).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 mr-1">
                  <Filter className="w-3.5 h-3.5" />
                  Scope:
                </span>

                <select
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  aria-label="Filter by Year"
                  className="text-xs font-semibold border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                >
                  <option value="all">All Years</option>
                  {data.availableYears.map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </select>

                <select
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  aria-label="Filter by Month"
                  className="text-xs font-semibold border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>

                <select
                  value={district}
                  onChange={(e) => {
                    setDistrict(e.target.value);
                    setMunicipalityId('all');
                  }}
                  aria-label="Filter by District"
                  className="text-xs font-semibold border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                >
                  <option value="all">All 5 Congressional Districts</option>
                  {ILOILO_DISTRICT_LIST.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>

                <select
                  value={municipalityId}
                  onChange={(e) => setMunicipalityId(e.target.value)}
                  aria-label="Filter by Municipality"
                  className="text-xs font-semibold border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                >
                  <option value="all">All Municipalities ({filteredMunicipalities.length})</option>
                  {filteredMunicipalities.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>

                {(year !== 'all' || month !== 'all' || district !== 'all' || municipalityId !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setYear('all');
                      setMonth('all');
                      setDistrict('all');
                      setMunicipalityId('all');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-sky-700 hover:bg-sky-50 cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            </div>

            {/* Executive KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-white border border-teal-200 rounded-2xl p-4 space-y-1 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-teal-800">
                  <span>PMO Certified Couples</span>
                  <HeartHandshake className="w-4 h-4 text-teal-600" />
                </div>
                <p className="text-2xl sm:text-3xl font-extrabold font-mono-tabular text-slate-900">
                  {data.kpis.totalCouples.toLocaleString()}
                </p>
                <p className="text-[11px] text-slate-500">
                  {(data.kpis.pmoCertifiedPeople ?? data.kpis.totalCouples * 2).toLocaleString()} people issued PMO Cert
                </p>
              </div>

              <div className="bg-white border border-amber-200 rounded-2xl p-4 space-y-1 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-900">
                  <span>PMC Certified People</span>
                  <CheckCircle2 className="w-4 h-4 text-amber-600" />
                </div>
                <p className="text-2xl sm:text-3xl font-extrabold font-mono-tabular text-amber-700">
                  {(data.kpis.pmcCertifiedPeople ?? 0).toLocaleString()}
                </p>
                <p className="text-[11px] text-slate-500">
                  {(data.kpis.pmcCertifiedCouples ?? 0).toLocaleString()}{' '}
                  {(data.kpis.pmcCertifiedCouples ?? 0) === 1 ? 'couple' : 'couples'} issued PMC Cert
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Youth Couples (≤25 yrs)</span>
                  <Users className="w-4 h-4 text-amber-600" />
                </div>
                <p className="text-2xl sm:text-3xl font-extrabold font-mono-tabular text-slate-900">
                  {data.kpis.youthCouplesPct}%
                </p>
                <p className="text-[11px] text-slate-500">
                  Avg Age: G {data.kpis.avgGroomAge ?? '—'} · B {data.kpis.avgBrideAge ?? '—'}
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Active Iloilo LGUs</span>
                  <Building2 className="w-4 h-4 text-sky-600" />
                </div>
                <p className="text-2xl sm:text-3xl font-extrabold font-mono-tabular text-slate-900">
                  {data.kpis.activeMunicipalities}
                  <span className="text-base font-semibold text-slate-400">
                    /{data.kpis.totalMunicipalities}
                  </span>
                </p>
                <p className="text-[11px] text-slate-500">
                  LGUs with PMO-certified couples
                </p>
              </div>
            </div>

            {/* Interactive Iloilo Map + Monthly Trend & Age Brackets */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Interactive Seamless Iloilo Map */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Province of Iloilo Coverage Map
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Click any municipality to filter live public statistics
                    </p>
                  </div>
                  {selectedMuniName && (
                    <span className="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-[11px] font-bold text-teal-800">
                      {selectedMuniName}
                    </span>
                  )}
                </div>

                <div className="flex-1 min-h-[300px] rounded-xl bg-slate-50/70 border border-slate-100 overflow-hidden p-2">
                  <IloiloDistrictMap
                    municipalities={publicMapMunicipalities}
                    users={[]}
                    sizeVariant="stats"
                    twoStepMapMode={false}
                    selectedDistrictScope={district === 'all' ? 'All Districts' : district}
                    selectedLguPsgc={selectedLguPsgc}
                    statsByMuniId={publicMapStatsByMuniId}
                    onClearSelectedLgu={() => setMunicipalityId('all')}
                    onSelectProvinceScope={() => {
                      setDistrict('all');
                      setMunicipalityId('all');
                    }}
                    onSelectDistrictScope={(d) => {
                      if (d === 'All Districts') {
                        setDistrict('all');
                        setMunicipalityId('all');
                      } else {
                        setDistrict(d);
                        setMunicipalityId('all');
                      }
                    }}
                    onSelectLgu={(lgu) => {
                      const match = data.municipalities.find(
                        (m) => normalizeIloiloLguName(m.name) === normalizeIloiloLguName(lgu.name)
                      );
                      if (match) {
                        setDistrict(match.district);
                        setMunicipalityId(match.id);
                      }
                    }}
                  />
                </div>
              </div>

              {/* Right Column: Monthly Trend Bar/Area + Age Group Crosstab */}
              <div className="lg:col-span-7 space-y-5">
                {/* Monthly Activity Chart */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Monthly PMOC Volume ({year === 'all' ? new Date().getFullYear() : year})
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        PMO-certified couples vs. PMC-certified couples released
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-slate-700">
                        <span className="w-2.5 h-2.5 rounded-sm bg-teal-600" /> PMO Cert Couples
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-slate-700">
                        <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> PMC Cert Couples
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-1.5 items-end h-44 pt-4">
                    {data.monthlyTrend.map((m) => {
                      const cPct = Math.round((m.couples / maxTrendVal) * 100);
                      const certPct = Math.round((m.certificates / maxTrendVal) * 100);
                      return (
                        <div key={m.month} className="flex flex-col items-center gap-1.5 h-full justify-end">
                          <div className="w-full flex items-end justify-center gap-0.5 flex-1">
                            <div
                              title={`${m.label}: ${m.couples} PMO-certified couples (${m.couples * 2} people)`}
                              className="w-2.5 sm:w-3.5 rounded-t bg-teal-600 transition-all duration-300"
                              style={{ height: `${Math.max(m.couples > 0 ? 6 : 2, cPct)}%` }}
                            />
                            <div
                              title={`${m.label}: ${m.certificates} PMC-certified couples (${m.certificates * 2} people)`}
                              className="w-2.5 sm:w-3.5 rounded-t bg-amber-500 transition-all duration-300"
                              style={{ height: `${Math.max(m.certificates > 0 ? 6 : 0, certPct)}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-semibold text-slate-500">{m.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Partner Age Distribution Crosstab */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Applicant Age Distribution (Groom vs. Bride)
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        Aggregate partner counts by age bracket
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-slate-700">
                        <span className="w-2.5 h-2.5 rounded-full bg-sky-600" /> Groom
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-slate-700">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Bride
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {data.ageBrackets.map((b) => (
                      <div key={b.label} className="grid grid-cols-12 items-center gap-2 text-xs">
                        <span className="col-span-2 font-mono-tabular font-bold text-slate-700">
                          {b.label}
                        </span>
                        <div className="col-span-8 space-y-1">
                          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-sky-600 rounded-full transition-all"
                              style={{ width: `${Math.round((b.groom / maxAgeVal) * 100)}%` }}
                            />
                          </div>
                          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-rose-500 rounded-full transition-all"
                              style={{ width: `${Math.round((b.bride / maxAgeVal) * 100)}%` }}
                            />
                          </div>
                        </div>
                        <span className="col-span-2 text-right font-mono-tabular text-[11px] text-slate-600">
                          {b.groom} / {b.bride}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Automatic Urban vs. Rural Residence Classification */}
                {data.urbanRural &&
                  data.urbanRural.urban.total + data.urbanRural.rural.total > 0 && (() => {
                    const urTotal =
                      data.urbanRural.urban.total + data.urbanRural.rural.total;
                    const urbanPct = Math.round((data.urbanRural.urban.total / urTotal) * 100);
                    const ruralPct = 100 - urbanPct;
                    return (
                      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-2xs">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <h2 className="text-sm font-bold text-slate-900">
                              Residence Classification (Urban vs. Rural)
                            </h2>
                            <p className="text-[11px] text-slate-500">
                              Auto-classified from Current Address (Male / Female totals)
                            </p>
                          </div>
                          <span className="text-[11px] font-mono-tabular text-slate-500">
                            {urTotal.toLocaleString()} applicants
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200">
                            <div className="flex items-center justify-between font-bold text-sky-900">
                              <span>Urban</span>
                              <span className="font-mono-tabular">{urbanPct}%</span>
                            </div>
                            <p className="text-2xl font-extrabold font-mono-tabular text-sky-950 mt-0.5">
                              {data.urbanRural.urban.total.toLocaleString()}
                            </p>
                            <p className="text-[11px] text-sky-800 font-mono-tabular">
                              Groom: {data.urbanRural.urban.groom} · Bride: {data.urbanRural.urban.bride}
                            </p>
                          </div>
                          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                            <div className="flex items-center justify-between font-bold text-emerald-900">
                              <span>Rural</span>
                              <span className="font-mono-tabular">{ruralPct}%</span>
                            </div>
                            <p className="text-2xl font-extrabold font-mono-tabular text-emerald-950 mt-0.5">
                              {data.urbanRural.rural.total.toLocaleString()}
                            </p>
                            <p className="text-[11px] text-emerald-800 font-mono-tabular">
                              Groom: {data.urbanRural.rural.groom} · Bride: {data.urbanRural.rural.bride}
                            </p>
                          </div>
                        </div>
                        <div className="h-2.5 w-full rounded-full overflow-hidden bg-slate-100 flex">
                          <div
                            className="h-full bg-sky-600 transition-all"
                            style={{ width: `${urbanPct}%` }}
                          />
                          <div
                            className="h-full bg-emerald-600 transition-all"
                            style={{ width: `${ruralPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })()}
              </div>
            </div>

            {/* Checked Part 1 & Part 2 Question Statistics */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-teal-600" />
                    <span>Part 1 &amp; Part 2 Questionnaire Statistics</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Strictly approved non-personal questions enabled by Super Admin in Form Builder.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  {visiblePart2Questions.length >= 2 && (
                    <div className="inline-flex items-center gap-0.5 p-1 bg-sky-50 border border-sky-200 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setPart2LayoutOrder('balanced')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                          part2LayoutOrder === 'balanced'
                            ? 'bg-sky-700 text-white shadow-2xs'
                            : 'text-sky-900 hover:bg-sky-100/70'
                        }`}
                      >
                        Part 2: Balanced
                      </button>
                      <button
                        type="button"
                        onClick={() => setPart2LayoutOrder('form')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                          part2LayoutOrder === 'form'
                            ? 'bg-slate-900 text-white shadow-2xs'
                            : 'text-sky-900 hover:bg-sky-100/70'
                        }`}
                      >
                        Form Order
                      </button>
                    </div>
                  )}

                  <div className="inline-flex items-center gap-0.5 p-1 bg-slate-100 border border-slate-200 rounded-xl">
                    {(
                      [
                        { id: 'all', label: `All (${part1Count + part2Count})` },
                        { id: 'part1_pre_intake', label: `Part 1 (${part1Count})` },
                        { id: 'part2_office_exam', label: `Part 2 (${part2Count})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setQuestionStage(tab.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                          questionStage === tab.id
                            ? tab.id === 'part2_office_exam'
                              ? 'bg-sky-700 text-white shadow-2xs'
                              : 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {visibleQuestionsCount === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No dashboard-enabled questions in this section yet.
                </div>
              ) : (() => {
                const renderPublicCard = (q: PublicDashboardPayload['questionStats'][number]) => {
                  const isPart2 = q.stage === 'part2_office_exam';
                  const maxOptTotal = Math.max(1, ...q.options.map((o) => o.total));
                  return (
                    <div
                      key={q.id}
                      className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/40"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap mb-1">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                isPart2
                                  ? 'bg-sky-100 text-sky-900 border border-sky-200'
                                  : 'bg-teal-50 text-teal-900 border border-teal-200'
                              }`}
                            >
                              {isPart2 ? 'Part 2 In-Office' : 'Part 1 Intake'}
                            </span>
                            <span className="text-[10px] font-semibold text-slate-500">
                              {q.category}
                            </span>
                            {q.type === 'likert_matrix' &&
                              q.matrixStatements &&
                              q.matrixStatements.length > 1 && (
                                <span className="text-[10px] font-mono-tabular font-semibold text-sky-700">
                                  · {q.matrixStatements.length} items
                                </span>
                              )}
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 leading-snug">
                            {q.label}
                          </h3>
                        </div>
                        <span className="text-[11px] font-mono-tabular font-semibold text-slate-500 shrink-0">
                          n = {q.totalRespondents}
                        </span>
                      </div>

                      {q.suppressedForPrivacy ? (
                        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
                          <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                          <span>
                            <strong>Privacy Shield Active:</strong> Fewer than{' '}
                            {PUBLIC_PART2_MIN_RESPONDENTS} Part 2 respondents in the current filter. Widen the district, municipality, or date range to view aggregate percentages.
                          </span>
                        </div>
                      ) : q.totalRespondents === 0 ? (
                        <p className="text-xs text-slate-400 py-2">
                          No responses recorded for the selected period/scope yet.
                        </p>
                      ) : q.type === 'likert_matrix' && q.matrixStatements ? (
                        <div className="space-y-3">
                          {q.matrixStatements.map((st, idx) => (
                            <div
                              key={`${idx}_${st.statement}`}
                              className="p-3 rounded-lg bg-white border border-slate-200/80 space-y-2"
                            >
                              <p className="text-xs font-semibold text-slate-800 leading-snug">
                                {idx + 1}. {st.statement}
                              </p>
                              <div className="space-y-1.5">
                                {st.ratings
                                  .filter((r) => r.total > 0)
                                  .map((r) => {
                                    const pct =
                                      st.totalResponses > 0
                                        ? Math.round((r.total / st.totalResponses) * 100)
                                        : 0;
                                    return (
                                      <div key={r.label} className="space-y-0.5 text-[11px]">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-medium text-slate-700 truncate">
                                            {r.label}
                                          </span>
                                          <span className="font-mono-tabular font-semibold text-slate-600 shrink-0">
                                            {r.total} ({pct}%) · G:{r.groom} B:{r.bride}
                                          </span>
                                        </div>
                                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                                          <div
                                            className="h-full bg-sky-600 rounded-full"
                                            style={{ width: `${pct}%` }}
                                          />
                                        </div>
                                      </div>
                                    );
                                  })}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {q.options.slice(0, 10).map((opt) => {
                            const sharePct =
                              q.totalRespondents > 0
                                ? Math.round((opt.total / q.totalRespondents) * 100)
                                : 0;
                            const barPct = Math.round((opt.total / maxOptTotal) * 100);
                            return (
                              <div key={opt.label} className="space-y-1 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-medium text-slate-800 truncate">
                                    {opt.label}
                                  </span>
                                  <span className="font-mono-tabular text-[11px] font-semibold text-slate-600 shrink-0">
                                    {opt.total} ({sharePct}%) · G:{opt.groom} B:{opt.bride}
                                  </span>
                                </div>
                                <div className="h-2.5 bg-slate-200/70 rounded-full overflow-hidden flex">
                                  <div
                                    className="h-full bg-sky-600"
                                    style={{
                                      width: `${Math.round((opt.groom / maxOptTotal) * 100)}%`,
                                    }}
                                  />
                                  <div
                                    className="h-full bg-rose-500"
                                    style={{
                                      width: `${Math.round((opt.bride / maxOptTotal) * 100)}%`,
                                    }}
                                  />
                                  {opt.groom === 0 && opt.bride === 0 && (
                                    <div
                                      className="h-full bg-teal-600"
                                      style={{ width: `${barPct}%` }}
                                    />
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                };

                const showBothSections =
                  visiblePart1Questions.length > 0 && visiblePart2Questions.length > 0;

                return (
                  <div className="space-y-5">
                    {visiblePart1Questions.length > 0 && (
                      <div className="space-y-3">
                        {showBothSections && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                              Part 1 · Pre-Intake ({visiblePart1Questions.length})
                            </span>
                            <span className="text-[11px] text-slate-400">Form order</span>
                          </div>
                        )}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {visiblePart1Questions.map(renderPublicCard)}
                        </div>
                      </div>
                    )}

                    {visiblePart2Questions.length > 0 && (
                      <div className={showBothSections ? 'space-y-3 pt-4 border-t border-slate-200' : 'space-y-3'}>
                        {showBothSections && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-sky-800 uppercase tracking-wide">
                              Part 2 · In-Office ({visiblePart2Questions.length})
                            </span>
                            <span className="text-[11px] text-sky-700 font-medium">
                              {part2LayoutOrder === 'balanced'
                                ? 'Paired side-by-side by item count'
                                : 'Form order'}
                            </span>
                          </div>
                        )}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {visiblePart2Questions.map(renderPublicCard)}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </section>

            {/* Footer Attribution */}
            <footer className="text-center text-[11px] text-slate-500 pt-2 flex flex-col sm:flex-row items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <Award className="w-3.5 h-3.5 text-teal-600" />
                i-UPOD — Iloilo Unified PMOC Online Database
              </span>
              <span className="hidden sm:inline">·</span>
              <span>Province of Iloilo · Anonymous Public Statistical Release</span>
            </footer>
          </>
        ) : null}
      </main>
    </div>
  );
};
