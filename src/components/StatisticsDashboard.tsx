import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import {
  DISTRICT_PALETTES,
  ILOILO_DISTRICT_LIST,
  IloiloDistrictMap,
  normalizeIloiloLguName,
} from './IloiloDistrictMap';
import { ILOILO_MAP_LGUS, IloiloMapLgu } from '../data/iloiloMapPaths';
import { calculateAge, evaluatePartnerDiscrepancies } from '../utils/pmocUtils';
import {
  getPmcCertifiedDateIso,
  getPmoCertifiedDateIso,
  isPmcCertifiedCouple,
  isPmoCertifiedCouple,
} from '../utils/dashboardPrivacyUtils';
import { classifyAddressUrbanRural } from '../utils/urbanRuralUtils';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import { CoupleCrosstabAnalyticsCard } from './CoupleCrosstabAnalyticsCard';
import { MunicipalityBarangayHeatmapCard } from './MunicipalityBarangayHeatmapCard';
import { MunicipalityComparisonCard } from './MunicipalityComparisonCard';
import { QuestionAnswerAnalyticsCard } from './QuestionAnswerAnalyticsCard';
import type { BarangayHeatCountMode } from '../utils/barangayHeatmapUtils';
import { IupodOfficialLogo } from './IupodOfficialLogo';
import {
  formatStaffScopeSummary,
  userHasProvinceWideScope,
} from '../utils/staffScopeUtils';
import {
  PUNCHY_PALETTE,
  PunchyDonutChart,
  PunchyHorizontalBarChart,
  PunchyTrendLineChart,
  PunchyVerticalBarChart,
  TrendPoint,
} from './DashboardCharts';
import {
  BarChart3,
  Eye,
  Users,
  CheckCircle2,
  AlertTriangle,
  Award,
  Calendar,
  CalendarDays,
  GitCompare,
  UserCheck,
  ShieldCheck,
  ArrowLeft,
  Printer,
  TrendingUp,
  PieChart,
  Building2,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileSpreadsheet,
  Presentation,
  Globe,
  Copy,
  Check,
  ExternalLink,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { OfficialPMOCReportModal } from './OfficialPMOCReportModal';
import { DashboardPresentationModal } from './DashboardPresentationModal';

function getMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function getMonthShortLabel(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
}

function getDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function getDayShortLabel(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const MONTH_OPTIONS = [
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

function matchesSelectedPeriod(
  isoOrDate: string | undefined,
  selectedYear: string,
  selectedMonth: string
): boolean {
  if (selectedYear === 'all' && selectedMonth === 'all') return true;
  if (!isoOrDate) return false;
  // Support both YYYY-MM-DD and full ISO timestamps cleanly
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoOrDate.trim());
  let yr: number;
  let mo: number;
  if (isoMatch) {
    yr = Number(isoMatch[1]);
    mo = Number(isoMatch[2]);
  } else {
    const d = new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return false;
    yr = d.getFullYear();
    mo = d.getMonth() + 1;
  }
  if (selectedYear !== 'all' && yr !== Number(selectedYear)) return false;
  if (selectedMonth !== 'all' && mo !== Number(selectedMonth)) return false;
  return true;
}

export const StatisticsDashboard: React.FC = () => {
  const {
    currentUser,
    isSuperAdmin,
    isProvinceManager,
    isDistrictSupervisor,
    isEffectiveDistrictSupervisor,
    isTempDistrictSupervisor,
    isMunicipalEncoder,
    isMunicipalAssistant,
    isViewOnly,
    isEffectiveSandboxMode,
    assignedDistrict,
    supervisedDistricts,
    municipalities,
    visibleMunicipalities,
    activeMunicipality,
    users,
    couples,
    sessions,
    benchmarkCouples,
    benchmarkSessions,
    counselors,
    counselorLendings,
    forms,
    activeForm,
    consolidatedReportTemplate,
    publicDashboardConfig,
    updatePublicDashboardConfig,
    crossLguReferrals,
    refreshAll,
    syncing,
  } = useIUPOD();

  const approvedCrossLguReferrals = useMemo(
    () => crossLguReferrals.filter((r) => r.decisionStatus === 'approved'),
    [crossLguReferrals]
  );

  const effectiveAssignedDistrict =
    assignedDistrict ||
    (isEffectiveDistrictSupervisor && supervisedDistricts.length === 1
      ? supervisedDistricts[0]
      : null);

  const [selectedDistrictScope, setSelectedDistrictScope] = useState<string>(
    effectiveAssignedDistrict || 'All Districts'
  );
  const [selectedLgu, setSelectedLgu] = useState<IloiloMapLgu | null>(null);
  const [showAllDistrictsInSnapshot, setShowAllDistrictsInSnapshot] = useState(false);
  const [showEmptyMunicipalitiesInTable, setShowEmptyMunicipalitiesInTable] = useState(false);
  const [showOfficialReportModal, setShowOfficialReportModal] = useState(false);
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [showMunicipalityComparison, setShowMunicipalityComparison] = useState<boolean>(false);
  const [showPresentationView, setShowPresentationView] = useState<boolean>(false);
  const [showPublicShareModal, setShowPublicShareModal] = useState<boolean>(false);
  const [publicShareBusy, setPublicShareBusy] = useState<boolean>(false);
  const [copiedPublicDashUrl, setCopiedPublicDashUrl] = useState<boolean>(false);
  const [barangayHeatmapCountMode, setBarangayHeatmapCountMode] =
    useState<BarangayHeatCountMode>('partners');
  const [chartUnitMode, setChartUnitMode] = useState<'couples' | 'people'>('couples');

  // Keep Barangay Heat Map year strictly synced with the Dashboard Period selector
  const barangayHeatmapYear: 'all' | number =
    selectedYear === 'all' ? 'all' : Number(selectedYear);
  const handleSelectBarangayHeatmapYear = (yr: 'all' | number) => {
    if (yr === 'all') {
      setSelectedYear('all');
      setSelectedMonth('all');
    } else {
      setSelectedYear(String(yr));
    }
  };

  // Sticky frozen control bar detection (zero scroll-jank via IntersectionObserver)
  const stickySentinelRef = useRef<HTMLDivElement | null>(null);
  const [isControlBarStuck, setIsControlBarStuck] = useState<boolean>(false);
  const [mobileFiltersExpanded, setMobileFiltersExpanded] = useState<boolean>(false);

  useEffect(() => {
    const sentinel = stickySentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const stuck = !entry.isIntersecting && entry.boundingClientRect.top < 80;
        setIsControlBarStuck(stuck);
        if (!stuck) setMobileFiltersExpanded(false);
      },
      { rootMargin: '-64px 0px 0px 0px', threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  // Strictly include ONLY confirmed couples who have been issued an active PMO certificate
  const pmoCertifiedCouples = useMemo(
    () => couples.filter(isPmoCertifiedCouple),
    [couples]
  );

  const pmcCertifiedAllCouples = useMemo(
    () => couples.filter(isPmcCertifiedCouple),
    [couples]
  );

  const pmoCertifiedBenchmarkCouples = useMemo(
    () => benchmarkCouples.filter(isPmoCertifiedCouple),
    [benchmarkCouples]
  );

  const availableYears = useMemo(() => {
    const years = new Set<number>([new Date().getFullYear()]);
    for (const cp of pmoCertifiedCouples) {
      const iso = getPmoCertifiedDateIso(cp);
      if (!iso) continue;
      const d = new Date(iso);
      if (!Number.isNaN(d.getTime())) years.add(d.getFullYear());
    }
    for (const cp of pmcCertifiedAllCouples) {
      const iso = getPmcCertifiedDateIso(cp);
      if (!iso) continue;
      const d = new Date(iso);
      if (!Number.isNaN(d.getTime())) years.add(d.getFullYear());
    }
    for (const sess of sessions) {
      const yr = Number(sess.date?.slice(0, 4));
      if (Number.isFinite(yr) && yr >= 2020) years.add(yr);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [pmoCertifiedCouples, pmcCertifiedAllCouples, sessions]);

  const periodCouples = useMemo(
    () =>
      pmoCertifiedCouples.filter((cp) =>
        matchesSelectedPeriod(getPmoCertifiedDateIso(cp), selectedYear, selectedMonth)
      ),
    [pmoCertifiedCouples, selectedYear, selectedMonth]
  );

  const periodPmcCouples = useMemo(
    () =>
      pmcCertifiedAllCouples.filter((cp) =>
        matchesSelectedPeriod(getPmcCertifiedDateIso(cp), selectedYear, selectedMonth)
      ),
    [pmcCertifiedAllCouples, selectedYear, selectedMonth]
  );

  const periodSessions = useMemo(
    () => sessions.filter((s) => matchesSelectedPeriod(s.date, selectedYear, selectedMonth)),
    [sessions, selectedYear, selectedMonth]
  );

  const periodBenchmarkCouples = useMemo(
    () =>
      pmoCertifiedBenchmarkCouples.filter((cp) =>
        matchesSelectedPeriod(getPmoCertifiedDateIso(cp), selectedYear, selectedMonth)
      ),
    [pmoCertifiedBenchmarkCouples, selectedYear, selectedMonth]
  );

  const periodBenchmarkSessions = useMemo(
    () =>
      benchmarkSessions.filter((s) =>
        matchesSelectedPeriod(s.date, selectedYear, selectedMonth)
      ),
    [benchmarkSessions, selectedYear, selectedMonth]
  );

  const periodLabel = useMemo(() => {
    if (selectedYear === 'all' && selectedMonth === 'all') return 'All Years (All-Time)';
    if (selectedMonth === 'all') return `Whole Year ${selectedYear}`;
    const mName = MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label || `Month ${selectedMonth}`;
    return selectedYear === 'all' ? `${mName} (All Years)` : `${mName} ${selectedYear}`;
  }, [selectedYear, selectedMonth]);

  const effectiveDistrict = effectiveAssignedDistrict || selectedDistrictScope;

  const isSingleMunicipalityLocked =
    isMunicipalAssistant ||
    (isMunicipalEncoder && !isEffectiveDistrictSupervisor && visibleMunicipalities.length <= 1);
  const lockedSingleMuni = isSingleMunicipalityLocked
    ? activeMunicipality || visibleMunicipalities[0] || null
    : null;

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

  // Resolve the latest form template matching the currently inspected scope
  const scopedActiveForm = useMemo(() => {
    if (selectedMunicipalityRecord) {
      const specific = forms.find((f) => f.municipalityId === selectedMunicipalityRecord.id);
      if (specific) return specific;
    }
    return forms.find((f) => f.municipalityId === 'all') || activeForm;
  }, [selectedMunicipalityRecord, forms, activeForm]);

  // Compute live statistics map for every provisioned municipality (strictly PMO-certified couples + PMC people)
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
        pmcCertifiedCouples: number;
        pmcCertifiedPeople: number;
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
        pmcCertifiedCouples: 0,
        pmcCertifiedPeople: 0,
        sessions: 0,
        counselors: 0,
      };
    }

    for (const cp of periodCouples) {
      const bucket = result[cp.municipalityId];
      if (!bucket) continue;
      bucket.couples += 1;
      bucket.certificates += 1;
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
    }

    for (const cp of periodPmcCouples) {
      const bucket = result[cp.municipalityId];
      if (!bucket) continue;
      bucket.pmcCertifiedCouples += 1;
      bucket.pmcCertifiedPeople += 2;
    }

    for (const sess of periodSessions) {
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
  }, [municipalities, periodCouples, periodPmcCouples, periodSessions, counselors, forms, activeForm]);

  // Determine municipalities included in current inspection scope
  const scopedMunicipalities = useMemo(() => {
    if (selectedMunicipalityRecord) return [selectedMunicipalityRecord];
    if (activeLgu && !selectedMunicipalityRecord) return []; // Unactivated map LGU clicked
    if (effectiveDistrict !== 'All Districts') {
      return visibleMunicipalities.filter((m) => m.district === effectiveDistrict);
    }
    return visibleMunicipalities;
  }, [selectedMunicipalityRecord, activeLgu, effectiveDistrict, visibleMunicipalities]);

  const scopedMuniIds = useMemo(
    () => new Set(scopedMunicipalities.map((m) => m.id)),
    [scopedMunicipalities]
  );

  const hasFullProvinceAccess = Boolean(
    isSuperAdmin || (currentUser && isProvinceManager && userHasProvinceWideScope(currentUser))
  );

  const canCompareDistrictsAndProvince = Boolean(
    isSuperAdmin || isProvinceManager || isEffectiveDistrictSupervisor
  );

  const comparableMunicipalities = useMemo(
    () => (canCompareDistrictsAndProvince ? municipalities : visibleMunicipalities),
    [canCompareDistrictsAndProvince, municipalities, visibleMunicipalities]
  );

  const scopedCouples = useMemo(() => {
    if (
      hasFullProvinceAccess &&
      !activeLgu &&
      effectiveDistrict === 'All Districts'
    ) {
      return periodCouples;
    }
    return periodCouples.filter((c) => scopedMuniIds.has(c.municipalityId));
  }, [periodCouples, scopedMuniIds, hasFullProvinceAccess, activeLgu, effectiveDistrict]);

  const scopedPmcCouples = useMemo(() => {
    if (
      hasFullProvinceAccess &&
      !activeLgu &&
      effectiveDistrict === 'All Districts'
    ) {
      return periodPmcCouples;
    }
    return periodPmcCouples.filter((c) => scopedMuniIds.has(c.municipalityId));
  }, [periodPmcCouples, scopedMuniIds, hasFullProvinceAccess, activeLgu, effectiveDistrict]);

  const scopedSessions = useMemo(() => {
    if (
      hasFullProvinceAccess &&
      !activeLgu &&
      effectiveDistrict === 'All Districts'
    ) {
      return periodSessions;
    }
    return periodSessions.filter((s) => scopedMuniIds.has(s.municipalityId));
  }, [periodSessions, scopedMuniIds, hasFullProvinceAccess, activeLgu, effectiveDistrict]);

  const scopedCounselors = useMemo(() => {
    if (
      hasFullProvinceAccess &&
      !activeLgu &&
      effectiveDistrict === 'All Districts'
    ) {
      return counselors.filter((c) => c.status === 'Active');
    }
    return counselors.filter(
      (c) => c.status === 'Active' && scopedMuniIds.has(c.municipalityId)
    );
  }, [counselors, scopedMuniIds, hasFullProvinceAccess, activeLgu, effectiveDistrict]);

  // Aggregate KPI metrics + age brackets (falling back to birthdate form answers when top-level age is absent)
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
    let ageUnder18G = 0;
    let ageUnder18B = 0;
    let age18to20G = 0;
    let age18to20B = 0;
    let age21to25G = 0;
    let age21to25B = 0;
    let age26PlusG = 0;
    let age26PlusB = 0;
    let groomAgeSum = 0;
    let groomAgeCount = 0;
    let brideAgeSum = 0;
    let brideAgeCount = 0;

    let urbanMale = 0;
    let urbanFemale = 0;
    let ruralMale = 0;
    let ruralFemale = 0;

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
      certificates++;

      const birthFieldIds = muniForm.fields
        .filter((f) => f.type === 'date_birthdate_auto_age')
        .map((f) => f.id);

      const resolvePartnerAge = (
        directAge: number | undefined,
        answers: Record<string, any> | undefined
      ): number | null => {
        if (typeof directAge === 'number' && Number.isFinite(directAge) && directAge > 0) {
          return directAge;
        }
        if (answers) {
          for (const fid of birthFieldIds) {
            const raw = answers[fid];
            if (typeof raw === 'string' && raw.trim()) {
              const computed = calculateAge(raw);
              if (computed !== null) return computed;
            }
          }
        }
        return null;
      };

      const groomResolvedAge = resolvePartnerAge(cp.groomAge, cp.intake.groomAnswers);
      const brideResolvedAge = resolvePartnerAge(cp.brideAge, cp.intake.brideAnswers);

      if (groomResolvedAge !== null) {
        groomAgeSum += groomResolvedAge;
        groomAgeCount++;
        if (groomResolvedAge < 18) {
          ageUnder18++;
          ageUnder18G++;
        } else if (groomResolvedAge <= 20) {
          age18to20++;
          age18to20G++;
        } else if (groomResolvedAge <= 25) {
          age21to25++;
          age21to25G++;
        } else {
          age26Plus++;
          age26PlusG++;
        }
      }

      if (brideResolvedAge !== null) {
        brideAgeSum += brideResolvedAge;
        brideAgeCount++;
        if (brideResolvedAge < 18) {
          ageUnder18++;
          ageUnder18B++;
        } else if (brideResolvedAge <= 20) {
          age18to20++;
          age18to20B++;
        } else if (brideResolvedAge <= 25) {
          age21to25++;
          age21to25B++;
        } else {
          age26Plus++;
          age26PlusB++;
        }
      }

      const addrFields = muniForm.fields.filter(
        (f) =>
          (f.stage || 'part1_pre_intake') === 'part1_pre_intake' &&
          f.type === 'address_ph_foreign'
      );
      const curAddrField =
        addrFields.find((f) => /current|present/i.test(f.label || '')) || addrFields[0];
      if (curAddrField) {
        const gBag = cp.intake.groomAnswers || {};
        const bBag = cp.intake.brideAnswers || {};
        const gMeta =
          gBag.__addressMeta && typeof gBag.__addressMeta === 'object'
            ? gBag.__addressMeta[curAddrField.id]
            : undefined;
        const bMeta =
          bBag.__addressMeta && typeof bBag.__addressMeta === 'object'
            ? bBag.__addressMeta[curAddrField.id]
            : undefined;
        const gClass = classifyAddressUrbanRural(gBag[curAddrField.id], gMeta, municipalities);
        const bClass = classifyAddressUrbanRural(bBag[curAddrField.id], bMeta, municipalities);
        if (gClass === 'Urban') urbanMale++;
        else if (gClass === 'Rural') ruralMale++;
        if (bClass === 'Urban') urbanFemale++;
        else if (bClass === 'Rural') ruralFemale++;
      }
    }

    const totalCouples = scopedCouples.length;
    const pmoCertifiedPeople = totalCouples * 2;
    const pmcCertifiedCouples = scopedPmcCouples.length;
    const pmcCertifiedPeople = pmcCertifiedCouples * 2;
    const pmoOnlyCouples = Math.max(0, totalCouples - pmcCertifiedCouples);
    const completionRate =
      totalCouples > 0 ? Math.round((pmcCertifiedCouples / totalCouples) * 100) : 0;
    const ageRecordedCount = ageUnder18 + age18to20 + age21to25 + age26Plus;
    const avgGroomAge =
      groomAgeCount > 0 ? Math.round((groomAgeSum / groomAgeCount) * 10) / 10 : null;
    const avgBrideAge =
      brideAgeCount > 0 ? Math.round((brideAgeSum / brideAgeCount) * 10) / 10 : null;
    const urbanTotal = urbanMale + urbanFemale;
    const ruralTotal = ruralMale + ruralFemale;
    const urbanRuralRecordedCount = urbanTotal + ruralTotal;

    return {
      totalCouples,
      pmoCertifiedPeople,
      pmoOnlyCouples,
      pmcCertifiedCouples,
      pmcCertifiedPeople,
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
      ageUnder18G,
      ageUnder18B,
      age18to20G,
      age18to20B,
      age21to25G,
      age21to25B,
      age26PlusG,
      age26PlusB,
      avgGroomAge,
      avgBrideAge,
      ageRecordedCount,
      urbanMale,
      urbanFemale,
      urbanTotal,
      ruralMale,
      ruralFemale,
      ruralTotal,
      urbanRuralRecordedCount,
    };
  }, [scopedCouples, scopedPmcCouples, forms, activeForm, municipalities]);

  // Dynamic PMO & PMC Certification Trend (unit-matched so PMO & PMC share the exact same Y-axis scale)
  const trendChartModel = useMemo(() => {
    const unitMult = chartUnitMode === 'people' ? 2 : 1;
    const unitNoun = chartUnitMode === 'people' ? 'people' : 'couples';
    const seriesALabel =
      chartUnitMode === 'people' ? 'PMO Certified People' : 'PMO Certified Couples';
    const seriesBLabel =
      chartUnitMode === 'people' ? 'PMC Certified People' : 'PMC Certified Couples';
    const seriesAShortLabel = 'PMO';
    const seriesBShortLabel = 'PMC';

    const pmoDates: Date[] = [];
    const pmcDates: Date[] = [];

    for (const cp of scopedCouples) {
      const pmoIso = getPmoCertifiedDateIso(cp);
      if (pmoIso) {
        const pmoDate = new Date(pmoIso);
        if (!Number.isNaN(pmoDate.getTime())) {
          pmoDates.push(pmoDate);
        }
      }
    }
    for (const cp of scopedPmcCouples) {
      const pmcIso = getPmcCertifiedDateIso(cp);
      if (pmcIso) {
        const pmcDate = new Date(pmcIso);
        if (!Number.isNaN(pmcDate.getTime())) {
          pmcDates.push(pmcDate);
        }
      }
    }

    const allDates = [...pmoDates, ...pmcDates];
    if (allDates.length === 0) {
      return {
        points: [] as TrendPoint[],
        title: 'PMO & PMC Certification Trend',
        subtitle: 'Issued certificates across available dates.',
        totalRegistered: 0,
        totalCertified: 0,
        hasCertifiedData: false,
        seriesALabel,
        seriesBLabel,
        seriesAShortLabel,
        seriesBShortLabel,
        unitNoun,
      };
    }

    const minTime = Math.min(...allDates.map((d) => d.getTime()));
    const maxTime = Math.max(...allDates.map((d) => d.getTime()));
    const spanDays = Math.ceil((maxTime - minTime) / (1000 * 60 * 60 * 24));

    // If all available records fall within <= 45 days, show a crisp Daily activity window around available dates
    if (spanDays <= 45) {
      const startDay = new Date(minTime);
      startDay.setHours(0, 0, 0, 0);
      const endDay = new Date(maxTime);
      endDay.setHours(0, 0, 0, 0);

      // Ensure at least a 5-day readable window when records fall on 1–4 days
      const actualDays = Math.round((endDay.getTime() - startDay.getTime()) / 86400000) + 1;
      if (actualDays < 5) {
        startDay.setDate(startDay.getDate() - Math.floor((5 - actualDays) / 2));
        endDay.setTime(startDay.getTime() + 4 * 86400000);
      }

      const totalWindowDays = Math.round((endDay.getTime() - startDay.getTime()) / 86400000) + 1;
      const stepDays = totalWindowDays > 14 ? Math.ceil(totalWindowDays / 10) : 1;

      const buckets: Array<{
        startMs: number;
        endMs: number;
        label: string;
        seriesA: number;
        seriesB: number;
      }> = [];

      for (let d = new Date(startDay); d.getTime() <= endDay.getTime(); d.setDate(d.getDate() + stepDays)) {
        const bStart = new Date(d);
        const bEnd = new Date(d);
        bEnd.setDate(bEnd.getDate() + stepDays - 1);
        bEnd.setHours(23, 59, 59, 999);
        buckets.push({
          startMs: bStart.getTime(),
          endMs: bEnd.getTime(),
          label: getDayShortLabel(bStart),
          seriesA: 0,
          seriesB: 0,
        });
      }

      for (const d of pmoDates) {
        const t = d.getTime();
        const bucket = buckets.find((b) => t >= b.startMs && t <= b.endMs);
        if (bucket) bucket.seriesA += unitMult;
      }
      for (const d of pmcDates) {
        const t = d.getTime();
        const bucket = buckets.find((b) => t >= b.startMs && t <= b.endMs);
        if (bucket) bucket.seriesB += unitMult;
      }

      const rangeText =
        getDayKey(startDay) === getDayKey(endDay)
          ? getDayShortLabel(startDay)
          : `${getDayShortLabel(startDay)} – ${getDayShortLabel(endDay)}`;

      return {
        points: buckets.map(({ label, seriesA, seriesB }) => ({ label, seriesA, seriesB })),
        title: stepDays === 1 ? 'Daily PMO & PMC Certification Trend' : 'PMO & PMC Certification Trend',
        subtitle: `PMO & PMC certified ${unitNoun} on the same scale (${rangeText}).`,
        totalRegistered: pmoDates.length * unitMult,
        totalCertified: pmcDates.length * unitMult,
        hasCertifiedData: pmcDates.length > 0,
        seriesALabel,
        seriesBLabel,
        seriesAShortLabel,
        seriesBShortLabel,
        unitNoun,
      };
    }

    // Otherwise span monthly from earliest available month to latest available month (max 12 most recent months)
    const minMonthDate = new Date(new Date(minTime).getFullYear(), new Date(minTime).getMonth(), 1);
    const maxMonthDate = new Date(new Date(maxTime).getFullYear(), new Date(maxTime).getMonth(), 1);
    const monthSpan =
      (maxMonthDate.getFullYear() - minMonthDate.getFullYear()) * 12 +
      (maxMonthDate.getMonth() - minMonthDate.getMonth()) +
      1;
    const monthsCount = Math.min(12, Math.max(2, monthSpan));

    const months: Array<{ key: string; label: string; seriesA: number; seriesB: number }> = [];
    const lookup = new Map<string, number>();

    for (let offset = monthsCount - 1; offset >= 0; offset--) {
      const d = new Date(maxMonthDate.getFullYear(), maxMonthDate.getMonth() - offset, 1);
      const key = getMonthKey(d);
      lookup.set(key, months.length);
      months.push({
        key,
        label: getMonthShortLabel(d),
        seriesA: 0,
        seriesB: 0,
      });
    }

    let countedPmo = 0;
    let countedPmc = 0;
    for (const d of pmoDates) {
      const idx = lookup.get(getMonthKey(d));
      if (idx !== undefined) {
        months[idx].seriesA += unitMult;
        countedPmo += unitMult;
      }
    }
    for (const d of pmcDates) {
      const idx = lookup.get(getMonthKey(d));
      if (idx !== undefined) {
        months[idx].seriesB += unitMult;
        countedPmc += unitMult;
      }
    }

    const firstLabel = months[0]?.label || '';
    const lastLabel = months[months.length - 1]?.label || '';

    return {
      points: months.map(({ label, seriesA, seriesB }) => ({ label, seriesA, seriesB })),
      title: 'Monthly PMO & PMC Certification Trend',
      subtitle: `PMO & PMC certified ${unitNoun} on the same scale (${firstLabel} – ${lastLabel}).`,
      totalRegistered: countedPmo,
      totalCertified: countedPmc,
      hasCertifiedData: countedPmc > 0,
      seriesALabel,
      seriesBLabel,
      seriesAShortLabel,
      seriesBShortLabel,
      unitNoun,
    };
  }, [scopedCouples, scopedPmcCouples, chartUnitMode]);

  // PMOC Certification Track Breakdown Bar Chart (consistent unit: Couples or People)
  const pipelineBarData = useMemo(() => {
    if (summary.totalCouples === 0 && summary.pmcCertifiedPeople === 0) return [];
    const unitMult = chartUnitMode === 'people' ? 2 : 1;
    const unitWord = chartUnitMode === 'people' ? 'People' : 'Couples';
    const pmoOnlyPct =
      summary.totalCouples > 0
        ? Math.round((summary.pmoOnlyCouples / summary.totalCouples) * 100)
        : 0;
    const allStages = [
      {
        label: `All PMO Certified (${unitWord})`,
        shortLabel: 'All PMO',
        value: summary.totalCouples * unitMult,
        color: 'var(--chart-c1, #0D9488)',
        sublabel: '100% of certified',
      },
      {
        label: `PMO Only · 26+ (${unitWord})`,
        shortLabel: 'PMO Only',
        value: summary.pmoOnlyCouples * unitMult,
        color: 'var(--chart-c2, #2563EB)',
        sublabel: `${pmoOnlyPct}% of PMO`,
      },
      {
        label: `PMO + PMC Track (${unitWord})`,
        shortLabel: 'PMO + PMC',
        value: summary.pmcCertifiedCouples * unitMult,
        color: 'var(--chart-c3, #F97316)',
        sublabel: `${summary.completionRate}% of PMO`,
      },
    ];
    return allStages.filter((stage) => stage.value > 0);
  }, [summary, chartUnitMode]);

  // Legal Age Bracket Donut Series (only chosen/recorded age brackets > 0 render)
  const ageBracketDonutData = useMemo(
    () => [
      {
        label: '26+ (Standard)',
        value: summary.age26Plus,
        color: 'var(--chart-c1, #0D9488)',
        sublabel: `Regular legal age · ${summary.age26PlusG}G · ${summary.age26PlusB}B`,
      },
      {
        label: '21–25 (Art. 15 Advice)',
        value: summary.age21to25,
        color: 'var(--chart-c2, #2563EB)',
        sublabel: `Parental advice · ${summary.age21to25G}G · ${summary.age21to25B}B`,
      },
      {
        label: '18–20 (Art. 14 Consent)',
        value: summary.age18to20,
        color: 'var(--chart-c6, #F59E0B)',
        sublabel: `Parental consent · ${summary.age18to20G}G · ${summary.age18to20B}B`,
      },
      {
        label: 'Under 18 (RA 11596)',
        value: summary.ageUnder18,
        color: 'var(--chart-c4, #E11D48)',
        sublabel: `Prohibition flag · ${summary.ageUnder18G}G · ${summary.ageUnder18B}B`,
      },
    ],
    [summary]
  );

  // Municipality Volume Horizontal Bar Data (ONLY municipalities with recorded couples > 0)
  const activeMunicipalityBarData = useMemo(() => {
    const rows = scopedMunicipalities
      .map((m) => {
        const st = statsByMuniId[m.id];
        return {
          name: m.name,
          district: m.district,
          couples: st?.couples || 0,
          certificates: st?.certificates || 0,
          pmcPeople: st?.pmcCertifiedPeople || 0,
        };
      })
      .filter((r) => r.couples > 0)
      .sort((a, b) => b.couples - a.couples || a.name.localeCompare(b.name));

    const total = rows.reduce((sum, r) => sum + r.couples, 0);

    return rows.map((r, idx) => {
      const pmcCouples = Math.round(r.pmcPeople / 2);
      const pmcRate = r.couples > 0 ? Math.round((pmcCouples / r.couples) * 100) : 0;
      return {
        muniName: r.name,
        label: `${r.name} (${r.district})`,
        primaryValue: r.couples,
        totalValue: r.couples,
        pct: total > 0 ? Math.round((r.couples / total) * 100) : 0,
        metaText:
          r.pmcPeople > 0
            ? `${r.couples} PMO · ${r.pmcPeople} PMC people (${pmcRate}% PMC)`
            : `${r.couples} PMO certified`,
        color: PUNCHY_PALETTE[idx % PUNCHY_PALETTE.length],
      };
    });
  }, [scopedMunicipalities, statsByMuniId]);

  // Sorted Municipality Table Data + Dynamic Non-Empty Columns
  const municipalityTableModel = useMemo(() => {
    const enriched = scopedMunicipalities
      .map((m) => {
        const st = statsByMuniId[m.id] || {
          couples: 0,
          part1Complete: 0,
          conflicts: 0,
          part2BothSealed: 0,
          scheduled: 0,
          certificates: 0,
          pmcCertifiedCouples: 0,
          pmcCertifiedPeople: 0,
          sessions: 0,
          counselors: 0,
        };
        const hasAnyData =
          st.couples > 0 || st.pmcCertifiedPeople > 0 || st.sessions > 0 || st.counselors > 0;
        return { muni: m, stats: st, hasAnyData };
      })
      .sort((a, b) => {
        if (b.stats.couples !== a.stats.couples) return b.stats.couples - a.stats.couples;
        if (b.stats.pmcCertifiedPeople !== a.stats.pmcCertifiedPeople) {
          return b.stats.pmcCertifiedPeople - a.stats.pmcCertifiedPeople;
        }
        if (b.stats.sessions !== a.stats.sessions) return b.stats.sessions - a.stats.sessions;
        if (b.stats.counselors !== a.stats.counselors) return b.stats.counselors - a.stats.counselors;
        return a.muni.name.localeCompare(b.muni.name);
      });

    const withDataRows = enriched.filter((r) => r.hasAnyData);
    const hasHiddenEmptyRows = withDataRows.length > 0 && withDataRows.length < enriched.length;
    const displayedRows =
      !showEmptyMunicipalitiesInTable && hasHiddenEmptyRows ? withDataRows : enriched;

    return {
      allCount: enriched.length,
      withDataCount: withDataRows.length,
      hasHiddenEmptyRows,
      rows: displayedRows,
      showPart1: false,
      showConflicts: false,
      showPart2: false,
      showSessions: displayedRows.some((r) => r.stats.sessions > 0),
      showCounselors: displayedRows.some((r) => r.stats.counselors > 0),
      showCertificates: displayedRows.some((r) => r.stats.pmcCertifiedPeople > 0),
    };
  }, [scopedMunicipalities, statsByMuniId, showEmptyMunicipalitiesInTable]);

  // Live Provincial & Congressional District Rollout Snapshot (scoped to user's visible coverage)
  const provincialSnapshot = useMemo(() => {
    const scopeMunis = hasFullProvinceAccess ? municipalities : visibleMunicipalities;
    const scopeMuniIds = new Set(scopeMunis.map((m) => m.id));
    const activatedKeys = new Set(scopeMunis.map((m) => normalizeIloiloLguName(m.name)));
    const provinceLgus = ILOILO_MAP_LGUS.filter((l) => l.isProvinceLgu);

    const districtRows = ILOILO_DISTRICT_LIST.filter((d) => d !== 'All Districts').map(
      (district) => {
        const lgusInDist = provinceLgus.filter((l) => l.district === district);
        const munisInDist = scopeMunis.filter((m) => m.district === district);
        const activatedInDist = lgusInDist.filter((l) =>
          activatedKeys.has(normalizeIloiloLguName(l.name))
        ).length;
        const couplesInDist = munisInDist.reduce(
          (sum, m) => sum + (statsByMuniId[m.id]?.couples || 0),
          0
        );
        return {
          district,
          short: DISTRICT_PALETTES[district]?.short || district,
          accent: DISTRICT_PALETTES[district]?.selectedFill || '#0e7490',
          total: lgusInDist.length,
          activated: activatedInDist,
          couples: couplesInDist,
        };
      }
    );

    const activatedDistrictRows = districtRows.filter((r) => r.activated > 0 || r.couples > 0);
    const activatedLgusTotal = districtRows.reduce((s, r) => s + r.activated, 0);
    const activeDistrictsCount = districtRows.filter((r) => r.activated > 0).length;
    const couplesServed = hasFullProvinceAccess
      ? periodCouples.length
      : periodCouples.filter((c) => scopeMuniIds.has(c.municipalityId)).length;
    const sessionsCount = hasFullProvinceAccess
      ? periodSessions.length
      : periodSessions.filter((s) => scopeMuniIds.has(s.municipalityId)).length;

    return {
      totalProvinceLgus: provinceLgus.length,
      activatedLgusTotal,
      activeDistrictsCount,
      couplesServed,
      sessionsCount,
      districtRows,
      activatedDistrictRows,
      hasInactiveDistricts:
        activatedDistrictRows.length > 0 && activatedDistrictRows.length < districtRows.length,
    };
  }, [
    hasFullProvinceAccess,
    municipalities,
    visibleMunicipalities,
    statsByMuniId,
    periodCouples,
    periodSessions,
  ]);

  const canSwitchDistrictInSnapshot =
    !isSingleMunicipalityLocked && !effectiveAssignedDistrict;

  const assignedScopeLabel = currentUser
    ? formatStaffScopeSummary(currentUser, municipalities)
    : 'Province of Iloilo';

  const scopeTitle = activeLgu
    ? activeLgu.name.startsWith('City of ')
      ? activeLgu.name
      : `Municipality of ${activeLgu.name}`
    : effectiveDistrict !== 'All Districts'
    ? effectiveDistrict
    : hasFullProvinceAccess
    ? 'Province of Iloilo (All 5 Congressional Districts)'
    : assignedScopeLabel;

  const scopeSubtitle = activeLgu
    ? activeLgu.district
    : effectiveDistrict !== 'All Districts'
    ? `${scopedMunicipalities.length} activated ${
        scopedMunicipalities.length === 1 ? 'municipality' : 'municipalities'
      } in this district`
    : hasFullProvinceAccess
    ? `${municipalities.length} activated ${
        municipalities.length === 1 ? 'municipality' : 'municipalities'
      } across 5 districts`
    : `${scopedMunicipalities.length} assigned ${
        scopedMunicipalities.length === 1 ? 'municipality' : 'municipalities'
      } in your coverage`;

  const generatedStamp = useMemo(() => formatDateMmDdYyyy(new Date()), []);

  const handleOutsideMapZoomOut = () => {
    if (isSingleMunicipalityLocked) return;
    if (activeLgu) {
      setSelectedLgu(null);
      return;
    }
    if (!effectiveAssignedDistrict && effectiveDistrict !== 'All Districts') {
      setSelectedDistrictScope('All Districts');
    }
  };

  return (
    <div onClick={handleOutsideMapZoomOut} className="dashboard-print-area space-y-6">
      {/* Executive Official Print Header (Visible only when printing / exporting PDF) */}
      <div className="hidden print:flex items-center justify-between gap-4 border-b-2 border-slate-900 pb-4">
        <div className="flex items-center gap-3.5">
          <IupodOfficialLogo variant="full" className="h-12 w-auto" />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
              Province of Iloilo · Pre-Marriage Orientation &amp; Counseling
            </p>
            <h1 className="text-lg font-extrabold text-slate-900 leading-tight">
              PMOC Statistical &amp; Visual Analytics Report
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              {scopeTitle} · {scopeSubtitle} · Period: {periodLabel}
            </p>
          </div>
        </div>
        <div className="text-right text-xs text-slate-600 shrink-0">
          <p className="font-semibold text-slate-900">Report Generated</p>
          <p className="font-mono-tabular">{generatedStamp}</p>
        </div>
      </div>

      {/* Screen Header Banner */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="no-print bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-teal-600" />
              <span>
                {isEffectiveDistrictSupervisor
                  ? `${effectiveAssignedDistrict || assignedScopeLabel} · PMOC Statistics`
                  : isProvinceManager
                  ? hasFullProvinceAccess
                    ? 'Province-Wide PMOC Statistics'
                    : `${assignedScopeLabel} · PMOC Statistics`
                  : 'Iloilo PMOC Live Statistics & Map'}
              </span>
            </h1>
            {isViewOnly && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                <span>·</span>
                <Eye className="w-3.5 h-3.5 text-teal-600" />
                <span>View-Only Access</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {isEffectiveDistrictSupervisor
              ? `Inspect live PMOC graphs for ${effectiveAssignedDistrict || assignedScopeLabel} or click any municipality in your assigned coverage.`
              : isSingleMunicipalityLocked
              ? lockedSingleMuni
                ? `Live PMOC graphs and printable statistics for Municipality of ${lockedSingleMuni.name}.`
                : 'Live PMOC graphs and printable statistics for your assigned municipality.'
              : hasFullProvinceAccess
              ? 'Click Province-Wide, any Congressional District, or any Municipality on the map to filter all graphs and reports.'
              : `Inspect live PMOC graphs across your assigned coverage (${assignedScopeLabel}) or click any assigned municipality on the map.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeLgu && !isSingleMunicipalityLocked && (
            <button
              type="button"
              onClick={() => setSelectedLgu(null)}
              className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>
                Back to{' '}
                {effectiveDistrict === 'All Districts' ? 'Province Totals' : effectiveDistrict}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => refreshAll()}
            disabled={syncing}
            className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Refresh Graphs'}</span>
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setShowPublicShareModal(true)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer border transition ${
                publicDashboardConfig.enabled
                  ? 'bg-teal-50 border-teal-300 text-teal-900 hover:bg-teal-100'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Globe className={`w-3.5 h-3.5 ${publicDashboardConfig.enabled ? 'text-teal-700' : 'text-slate-500'}`} />
              <span>{publicDashboardConfig.enabled ? 'Public: ON' : 'Share Public'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowPresentationView(true)}
            className="px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Presentation className="w-3.5 h-3.5" />
            <span>Presentation View</span>
          </button>
          <button
            type="button"
            onClick={() => setShowOfficialReportModal(true)}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Official Monthly Report &amp; Export</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Visual Graphs</span>
          </button>
        </div>
      </div>

      {/* Invisible 1px sentinel to detect when the frozen control bar sticks */}
      <div ref={stickySentinelRef} className="no-print h-px -mb-6 pointer-events-none" aria-hidden="true" />

      {/* Frozen (Sticky) Dashboard Control Bar — Auto-shrinks on Mobile while scrolling */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`no-print sticky top-[56px] md:top-[64px] z-30 rounded-2xl border transition-all duration-200 ${
          isControlBarStuck
            ? 'bg-white/95 backdrop-blur-md border-slate-300/90 shadow-md'
            : 'bg-white border-slate-200 shadow-2xs'
        }`}
      >
        {/* Compact 1-Row Mobile Sticky Strip (visible ONLY on <md when scrolled down) */}
        {isControlBarStuck && (
          <div className="md:hidden px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <CalendarDays className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span className="font-bold text-slate-900 truncate">{periodLabel}</span>
              <span className="px-1.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 font-mono-tabular text-[10px] font-bold shrink-0">
                {scopedCouples.length} PMO
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowOfficialReportModal(true)}
                className="p-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                title="Official Monthly Report & Export"
                aria-label="Official Monthly Report and Export"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
                title="Print Visual Graphs"
                aria-label="Print Visual Graphs"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMobileFiltersExpanded((v) => !v)}
                aria-expanded={mobileFiltersExpanded}
                className={`relative px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                  mobileFiltersExpanded
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-300 text-slate-800'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filters</span>
                {(selectedYear !== 'all' || selectedMonth !== 'all' || showMunicipalityComparison) && (
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                )}
                {mobileFiltersExpanded ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>
        )}

        {/* Full Control Bar (Always visible on md+ and at top on mobile; expandable on mobile when scrolled) */}
        <div
          className={`${
            isControlBarStuck && !mobileFiltersExpanded ? 'hidden md:flex' : 'flex'
          } ${
            isControlBarStuck ? 'border-t border-slate-200/80 md:border-t-0' : ''
          } px-3.5 sm:px-4 py-3 flex-col lg:flex-row lg:items-center justify-between gap-3`}
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
              <CalendarDays className="w-4 h-4 text-sky-600 shrink-0" />
              <span>Period:</span>
            </span>

            <select
              aria-label="Filter dashboard by year"
              value={selectedYear}
              onChange={(e) => {
                const nextYr = e.target.value;
                setSelectedYear(nextYr);
                if (nextYr === 'all') {
                  setSelectedMonth('all');
                }
              }}
              className="px-2.5 sm:px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-semibold cursor-pointer"
            >
              <option value="all">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  {yr}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter dashboard by month or whole year"
              value={selectedMonth}
              onChange={(e) => {
                const nextMo = e.target.value;
                setSelectedMonth(nextMo);
                if (nextMo !== 'all' && selectedYear === 'all') {
                  setSelectedYear(String(availableYears[0]));
                }
              }}
              className="px-2.5 sm:px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 font-semibold cursor-pointer"
            >
              <option value="all">Whole Year (All Months)</option>
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-sky-900 font-bold text-[11px]">
              <span>Showing: {periodLabel}</span>
              <span className="text-sky-700 font-mono-tabular">
                ({scopedCouples.length} PMO {scopedCouples.length === 1 ? 'couple' : 'couples'} · {summary.pmcCertifiedPeople} PMC)
              </span>
            </span>

            {(selectedYear !== 'all' || selectedMonth !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSelectedYear('all');
                  setSelectedMonth('all');
                }}
                className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-200">
            {/* Toggle Switch for Municipality vs Municipality Comparison Area */}
            {comparableMunicipalities.length >= 2 && (
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-1.5 text-xs">
                  <GitCompare
                    className={`w-4 h-4 shrink-0 ${
                      showMunicipalityComparison ? 'text-pink-600' : 'text-slate-500'
                    }`}
                  />
                  <span className="font-bold text-slate-800">
                    {canCompareDistrictsAndProvince
                      ? 'Compare'
                      : 'Compare LGUs'}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showMunicipalityComparison}
                  aria-label="Toggle Municipality vs Municipality Comparison Area"
                  onClick={() => setShowMunicipalityComparison((v) => !v)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-1 ${
                    showMunicipalityComparison
                      ? 'bg-gradient-to-r from-sky-500 to-pink-500'
                      : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                      showMunicipalityComparison ? 'translate-x-[22px]' : 'translate-x-[3px]'
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Quick Report / Print actions surface right inside the frozen bar once scrolled on desktop */}
            {isControlBarStuck && (
              <div className="hidden md:inline-flex items-center gap-1.5 pl-2 border-l border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowOfficialReportModal(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Cross-Municipality, Inter-District & Whole Province Comparison Studio */}
      {showMunicipalityComparison && comparableMunicipalities.length >= 2 && (
        <MunicipalityComparisonCard
          municipalities={comparableMunicipalities}
          couples={canCompareDistrictsAndProvince ? periodBenchmarkCouples : periodCouples}
          sessions={canCompareDistrictsAndProvince ? periodBenchmarkSessions : periodSessions}
          counselors={counselors}
          forms={forms}
          activeForm={scopedActiveForm}
          defaultPrimaryMuniId={selectedMunicipalityRecord?.id || activeMunicipality?.id || null}
          defaultPrimaryDistrict={
            effectiveDistrict !== 'All Districts'
              ? effectiveDistrict
              : effectiveAssignedDistrict || null
          }
          allowDistrictAndProvinceModes={canCompareDistrictsAndProvince}
          periodLabel={periodLabel}
          onClose={() => setShowMunicipalityComparison(false)}
        />
      )}

      {/* Main Grid: Full-Width Barangay Heat Map Showcase (Individual Encoders/Assistants) OR Provincial Map + KPI Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {isSingleMunicipalityLocked ? (
          <div className="xl:col-span-12 chart-print-card">
            <MunicipalityBarangayHeatmapCard
              municipality={lockedSingleMuni}
              couples={pmoCertifiedCouples}
              formFields={scopedActiveForm.fields}
              selectedYear={barangayHeatmapYear}
              onSelectYear={handleSelectBarangayHeatmapYear}
              selectedMonth={selectedMonth}
              periodLabel={periodLabel}
              countMode={barangayHeatmapCountMode}
              onSelectCountMode={setBarangayHeatmapCountMode}
              compact={false}
              approvedCrossLguReferrals={approvedCrossLguReferrals}
            />
          </div>
        ) : (
          <div className="xl:col-span-7 chart-print-card">
            <IloiloDistrictMap
              municipalities={hasFullProvinceAccess ? municipalities : visibleMunicipalities}
              users={users}
              selectedLguPsgc={activeLgu?.psgc || null}
              onSelectLgu={(lgu) => setSelectedLgu(lgu)}
              onClearSelectedLgu={() => setSelectedLgu(null)}
              selectedDistrictScope={effectiveDistrict}
              onSelectDistrictScope={(dist) => {
                setSelectedDistrictScope(dist);
                setSelectedLgu(null);
              }}
              lockedDistrict={effectiveAssignedDistrict}
              statsByMuniId={statsByMuniId}
              sizeVariant="stats"
              twoStepMapMode={true}
              enableBarangayOverlay={true}
              barangayHeatmapCouples={pmoCertifiedCouples}
              barangayHeatmapFields={scopedActiveForm.fields}
              barangayHeatmapYear={barangayHeatmapYear}
              barangayHeatmapCountMode={barangayHeatmapCountMode}
            />
          </div>
        )}

        {/* Right Statistics Column (Spans full 12 columns below the full-width map for individual Encoders/Assistants) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`${isSingleMunicipalityLocked ? 'xl:col-span-12' : 'xl:col-span-5'} space-y-5`}
        >
          {/* Active Scope Card */}
          <div className="chart-print-card bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3.5">
              <div>
                <p className="text-[11px] font-semibold text-teal-700">{scopeSubtitle}</p>
                <h2 className="text-lg font-bold text-slate-900 mt-0.5">{scopeTitle}</h2>
              </div>
              {activeLgu && !selectedMunicipalityRecord && (
                <span className="text-[11px] font-semibold text-amber-700 shrink-0">
                  Not Activated
                </span>
              )}
            </div>

            {activeLgu && !selectedMunicipalityRecord ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600">
                {activeLgu.name} has not been activated by the Super Admin yet, so it has no PMOC
                records to display.
              </div>
            ) : (
              <>
                {summary.totalCouples === 0 && summary.pmcCertifiedPeople === 0 ? (
                  <div className="space-y-3">
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 leading-relaxed">
                      No confirmed couples with an issued <strong className="text-slate-800">PMO Certificate</strong> are recorded in{' '}
                      <strong className="text-slate-800">{scopeTitle}</strong> for {periodLabel}.
                      Dashboard statistics strictly count confirmed PMO-certified couples and PMC-certified individuals.
                    </div>
                    {(scopedCounselors.length > 0 || scopedSessions.length > 0) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        {scopedCounselors.length > 0 && (
                          <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between">
                            <span className="text-slate-600 flex items-center gap-1.5">
                              <UserCheck className="w-3.5 h-3.5 text-teal-600" />
                              <span>Active Counselors</span>
                            </span>
                            <strong className="font-mono-tabular text-slate-900 text-sm">
                              {scopedCounselors.length}
                            </strong>
                          </div>
                        )}
                        {scopedSessions.length > 0 && (
                          <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between">
                            <span className="text-slate-600 flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-orange-500" />
                              <span>PMOC Sessions</span>
                            </span>
                            <strong className="font-mono-tabular text-slate-900 text-sm">
                              {scopedSessions.length}
                            </strong>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className={isSingleMunicipalityLocked ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start' : 'space-y-4'}>
                    <div className={isSingleMunicipalityLocked ? 'lg:col-span-5 space-y-3.5' : 'space-y-4'}>
                    {/* Confirmed PMO-Certified Couples & PMC-Certified People KPI Tiles */}
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50/80 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Confirmed couples issued PMO Certificate only + PMC-certified people</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200">
                        <div className="flex items-center justify-between text-xs font-semibold text-teal-900">
                          <span>PMO Certified Couples</span>
                          <Award className="w-4 h-4 text-teal-600" />
                        </div>
                        <p className="text-2xl font-extrabold font-mono-tabular text-teal-950 mt-1">
                          {summary.totalCouples.toLocaleString()}
                        </p>
                        <p className="text-[11px] font-medium text-teal-800 mt-0.5">
                          {summary.pmoCertifiedPeople.toLocaleString()} people issued PMO Cert
                        </p>
                      </div>

                      <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                        <div className="flex items-center justify-between text-xs font-semibold text-amber-900">
                          <span>PMC Certified People</span>
                          <Users className="w-4 h-4 text-amber-600" />
                        </div>
                        <p className="text-2xl font-extrabold font-mono-tabular text-amber-950 mt-1">
                          {summary.pmcCertifiedPeople.toLocaleString()}
                        </p>
                        <p className="text-[11px] font-medium text-amber-800 mt-0.5">
                          {summary.pmcCertifiedCouples.toLocaleString()}{' '}
                          {summary.pmcCertifiedCouples === 1 ? 'couple' : 'couples'} issued PMC Cert
                        </p>
                      </div>
                    </div>

                    {/* Operational Capacity Row (only show available counselors/sessions) */}
                    {(scopedCounselors.length > 0 || scopedSessions.length > 0) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                        {scopedCounselors.length > 0 && (
                          <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between">
                            <span className="text-slate-600 flex items-center gap-1.5">
                              <UserCheck className="w-3.5 h-3.5 text-teal-600" />
                              <span>Active Counselors</span>
                            </span>
                            <strong className="font-mono-tabular text-slate-900 text-sm">
                              {scopedCounselors.length}
                            </strong>
                          </div>
                        )}
                        {scopedSessions.length > 0 && (
                          <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between">
                            <span className="text-slate-600 flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-orange-500" />
                              <span>PMOC Sessions</span>
                            </span>
                            <strong className="font-mono-tabular text-slate-900 text-sm">
                              {scopedSessions.length}
                            </strong>
                          </div>
                        )}
                      </div>
                    )}
                    </div>

                    {/* Applicant Legal Age Brackets & Urban/Rural Classification */}
                    {(summary.ageRecordedCount > 0 || summary.urbanRuralRecordedCount > 0) && (
                      <div
                        className={
                          isSingleMunicipalityLocked
                            ? 'lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-5 pt-3.5 lg:pt-0 border-t lg:border-t-0 lg:border-l border-slate-200 lg:pl-6'
                            : 'space-y-4'
                        }
                      >
                    {/* Applicant Legal Age Brackets — Rendered only when partner age/birthdate data is available */}
                    {summary.ageRecordedCount > 0 && (
                      <div className={isSingleMunicipalityLocked ? 'space-y-3' : 'pt-3.5 border-t border-slate-200 space-y-3'}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <PieChart className="w-3.5 h-3.5 text-teal-600" />
                            <span>Applicant Legal Age Distribution</span>
                          </h3>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {(summary.avgGroomAge !== null || summary.avgBrideAge !== null) && (
                              <span className="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-[10px] font-bold font-mono-tabular text-teal-800">
                                Avg:{' '}
                                {summary.avgGroomAge !== null ? `${summary.avgGroomAge}G` : '—'}
                                {' · '}
                                {summary.avgBrideAge !== null ? `${summary.avgBrideAge}B` : '—'}
                              </span>
                            )}
                            <span className="text-[11px] text-slate-500 font-mono-tabular">
                              {summary.ageRecordedCount} partners
                            </span>
                          </div>
                        </div>
                        <PunchyDonutChart
                          size={162}
                          centerLabel="Partners"
                          data={ageBracketDonutData}
                        />
                      </div>
                    )}

                    {/* Automatic Urban vs. Rural Residence Classification (from Current Address) */}
                    {summary.urbanRuralRecordedCount > 0 && (
                      <div className={isSingleMunicipalityLocked ? 'space-y-2.5' : 'pt-3.5 border-t border-slate-200 space-y-2.5'}>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-sky-600" />
                            <span>Residence Classification (Urban vs. Rural)</span>
                          </h3>
                          <span className="text-[11px] text-slate-500 font-mono-tabular">
                            {summary.urbanRuralRecordedCount} applicants
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2.5 text-xs">
                          <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-sky-900">Urban</span>
                              <span className="font-mono-tabular text-[11px] font-bold text-sky-700">
                                {Math.round(
                                  (summary.urbanTotal / summary.urbanRuralRecordedCount) * 100
                                )}
                                %
                              </span>
                            </div>
                            <p className="text-lg font-extrabold font-mono-tabular text-sky-950 leading-none">
                              {summary.urbanTotal.toLocaleString()}
                            </p>
                            {summary.urbanTotal > 0 && (
                              <div className="h-1.5 w-full rounded-full overflow-hidden bg-rose-200 flex">
                                <div
                                  className="h-full bg-blue-600 transition-all duration-300"
                                  style={{
                                    width: `${Math.round(
                                      (summary.urbanMale / summary.urbanTotal) * 100
                                    )}%`,
                                  }}
                                />
                                <div
                                  className="h-full bg-rose-500 transition-all duration-300"
                                  style={{
                                    width: `${Math.round(
                                      (summary.urbanFemale / summary.urbanTotal) * 100
                                    )}%`,
                                  }}
                                />
                              </div>
                            )}
                            <p className="text-[10px] text-sky-800 font-mono-tabular flex items-center justify-between">
                              <span className="inline-flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                                M: {summary.urbanMale}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                F: {summary.urbanFemale}
                              </span>
                            </p>
                          </div>
                          <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-emerald-900">Rural</span>
                              <span className="font-mono-tabular text-[11px] font-bold text-emerald-700">
                                {Math.round(
                                  (summary.ruralTotal / summary.urbanRuralRecordedCount) * 100
                                )}
                                %
                              </span>
                            </div>
                            <p className="text-lg font-extrabold font-mono-tabular text-emerald-950 leading-none">
                              {summary.ruralTotal.toLocaleString()}
                            </p>
                            {summary.ruralTotal > 0 && (
                              <div className="h-1.5 w-full rounded-full overflow-hidden bg-rose-200 flex">
                                <div
                                  className="h-full bg-blue-600 transition-all duration-300"
                                  style={{
                                    width: `${Math.round(
                                      (summary.ruralMale / summary.ruralTotal) * 100
                                    )}%`,
                                  }}
                                />
                                <div
                                  className="h-full bg-rose-500 transition-all duration-300"
                                  style={{
                                    width: `${Math.round(
                                      (summary.ruralFemale / summary.ruralTotal) * 100
                                    )}%`,
                                  }}
                                />
                              </div>
                            )}
                            <p className="text-[10px] text-emerald-800 font-mono-tabular flex items-center justify-between">
                              <span className="inline-flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                                M: {summary.ruralMale}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                F: {summary.ruralFemale}
                              </span>
                            </p>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="h-3 w-full rounded-full overflow-hidden bg-emerald-100 flex">
                            <div
                              className="h-full bg-sky-600 transition-all duration-300"
                              style={{
                                width: `${Math.round(
                                  (summary.urbanTotal / summary.urbanRuralRecordedCount) * 100
                                )}%`,
                              }}
                            />
                            <div
                              className="h-full bg-emerald-600 transition-all duration-300"
                              style={{
                                width: `${Math.round(
                                  (summary.ruralTotal / summary.urbanRuralRecordedCount) * 100
                                )}%`,
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 font-mono-tabular">
                            <span className="text-sky-700">
                              Urban {Math.round((summary.urbanTotal / summary.urbanRuralRecordedCount) * 100)}%
                            </span>
                            <span className="text-emerald-700">
                              Rural {Math.round((summary.ruralTotal / summary.urbanRuralRecordedCount) * 100)}%
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Dedicated Barangay Boundary Heat Map Breakdown for Supervisors / Managers / Super Admin when zoomed into a Municipality */}
      {!isSingleMunicipalityLocked && activeLgu && (
        <div className="chart-print-card" onClick={(e) => e.stopPropagation()}>
          <MunicipalityBarangayHeatmapCard
            municipality={selectedMunicipalityRecord}
            lguPsgc={activeLgu.psgc}
            lguNameOverride={activeLgu.name}
            couples={pmoCertifiedCouples}
            formFields={scopedActiveForm.fields}
            selectedYear={barangayHeatmapYear}
            onSelectYear={handleSelectBarangayHeatmapYear}
            selectedMonth={selectedMonth}
            periodLabel={periodLabel}
            countMode={barangayHeatmapCountMode}
            onSelectCountMode={setBarangayHeatmapCountMode}
            approvedCrossLguReferrals={approvedCrossLguReferrals}
          />
        </div>
      )}

      {/* Live Iloilo Provincial / Multi-LGU Coverage Snapshot (hidden when locked to or inspecting 1 municipality) */}
      {!isSingleMunicipalityLocked && !selectedMunicipalityRecord && provincialSnapshot.activatedLgusTotal > 0 && (
        <section
          onClick={(e) => e.stopPropagation()}
          className="chart-print-card bg-white border border-slate-200 rounded-2xl p-5"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Header + Key Coverage Figures */}
            <div className="lg:col-span-5 space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  {hasFullProvinceAccess ? 'Iloilo Provincial Snapshot' : 'Coverage Rollout Snapshot'}
                </h2>
                <span className="text-[11px] text-slate-500 whitespace-nowrap">
                  Live PMOC Coverage
                </span>
              </div>

              <div className="grid grid-cols-2 border-y border-slate-200/80 divide-x divide-slate-200/80">
                <div className="py-3.5 pr-3 space-y-0.5">
                  <p className="text-[11px] text-slate-500">Activated LGUs</p>
                  <p className="text-2xl font-bold text-slate-900 font-mono-tabular leading-tight">
                    {provincialSnapshot.activatedLgusTotal}
                    {hasFullProvinceAccess && (
                      <span className="text-xs font-normal text-slate-400 ml-1">
                        / {provincialSnapshot.totalProvinceLgus}
                      </span>
                    )}
                  </p>
                </div>
                <div className="py-3.5 pl-4 space-y-0.5">
                  <p className="text-[11px] text-slate-500">Active Districts</p>
                  <p className="text-2xl font-bold text-slate-900 font-mono-tabular leading-tight">
                    {provincialSnapshot.activeDistrictsCount}
                    {hasFullProvinceAccess && (
                      <span className="text-xs font-normal text-slate-400 ml-1">/ 5</span>
                    )}
                  </p>
                </div>
                <div className="py-3.5 pr-3 border-t border-slate-200/80 space-y-0.5">
                  <p className="text-[11px] text-slate-500">PMO Certified Couples</p>
                  <p className="text-2xl font-bold text-slate-900 font-mono-tabular leading-tight">
                    {provincialSnapshot.couplesServed.toLocaleString()}
                  </p>
                </div>
                <div className="py-3.5 pl-4 border-t border-slate-200/80 space-y-0.5">
                  <p className="text-[11px] text-slate-500">PMOC Sessions</p>
                  <p className="text-2xl font-bold text-slate-900 font-mono-tabular leading-tight">
                    {provincialSnapshot.sessionsCount.toLocaleString()}
                  </p>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Showing congressional districts with activated LGUs and live PMOC records.
              </p>
            </div>

            {/* Right: Congressional District Breakdown */}
            <div className="lg:col-span-7 space-y-1.5 lg:border-l lg:border-slate-200/80 lg:pl-6">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 pb-1">
                <span className="font-semibold text-slate-700">Congressional Districts</span>
                <div className="flex items-center gap-3">
                  {provincialSnapshot.hasInactiveDistricts && (
                    <button
                      type="button"
                      onClick={() => setShowAllDistrictsInSnapshot((v) => !v)}
                      className="no-print text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
                    >
                      {showAllDistrictsInSnapshot
                        ? 'Active districts only'
                        : `Show all ${provincialSnapshot.districtRows.length} districts`}
                    </button>
                  )}
                  <span className="hidden sm:inline">
                    {canSwitchDistrictInSnapshot ? 'Click to filter map' : 'Rollout coverage'}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {(showAllDistrictsInSnapshot || !provincialSnapshot.hasInactiveDistricts
                  ? provincialSnapshot.districtRows
                  : provincialSnapshot.activatedDistrictRows
                ).map((row) => {
                  const isFocused = effectiveDistrict === row.district;
                  const pct =
                    row.total > 0 ? Math.round((row.activated / row.total) * 100) : 0;

                  if (!canSwitchDistrictInSnapshot) {
                    return (
                      <div
                        key={row.district}
                        className={`py-2 px-2.5 -mx-2.5 rounded-lg flex items-center gap-3 ${
                          isFocused ? 'bg-slate-100/90 text-slate-900' : 'text-slate-800'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: row.accent }}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold truncate">{row.short}</span>
                            <span className="tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
                              {row.activated} / {row.total} LGUs
                              {row.couples > 0 ? ` · ${row.couples} couples` : ''}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full rounded-full overflow-hidden bg-slate-100">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: row.accent,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={row.district}
                      type="button"
                      onClick={() => {
                        setSelectedDistrictScope(isFocused ? 'All Districts' : row.district);
                        setSelectedLgu(null);
                      }}
                      className={`w-full py-2 px-2.5 -mx-2.5 rounded-lg text-left transition cursor-pointer flex items-center gap-3 ${
                        isFocused
                          ? 'bg-slate-900 text-white'
                          : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: row.accent }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold truncate">{row.short}</span>
                          <span
                            className={`tabular-nums text-[11px] whitespace-nowrap ${
                              isFocused ? 'text-slate-200' : 'text-slate-500'
                            }`}
                          >
                            {row.activated} / {row.total} LGUs
                            {row.couples > 0 ? ` · ${row.couples} couples` : ''}
                          </span>
                        </div>
                        <div
                          className={`mt-1 h-1.5 w-full rounded-full overflow-hidden ${
                            isFocused ? 'bg-white/20' : 'bg-slate-100'
                          }`}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: isFocused ? '#ffffff' : row.accent,
                            }}
                          />
                        </div>
                      </div>
                      <ChevronRight
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isFocused ? 'text-white/80' : 'text-slate-400'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Executive Visual Analytics Charts Row (rendered only when couple records exist) */}
      {(!activeLgu || selectedMunicipalityRecord) &&
        (pipelineBarData.length > 0 || trendChartModel.points.length > 0) && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`grid grid-cols-1 ${
              pipelineBarData.length > 0 && trendChartModel.points.length > 0
                ? 'lg:grid-cols-2'
                : ''
            } gap-6`}
          >
            {/* Certification Summary Bar Chart (unit-consistent: Couples or People) */}
            {pipelineBarData.length > 0 && (
              <div className="chart-print-card bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-teal-600" />
                      <span>PMO &amp; PMC Track Breakdown</span>
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Certified {chartUnitMode === 'people' ? 'individuals' : 'couples'} by program track in {scopeTitle}.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div
                      className="no-print inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                      role="group"
                      aria-label="Chart count unit"
                    >
                      <button
                        type="button"
                        onClick={() => setChartUnitMode('couples')}
                        className={`px-2 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer ${
                          chartUnitMode === 'couples'
                            ? 'bg-teal-700 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Couples
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartUnitMode('people')}
                        className={`px-2 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer ${
                          chartUnitMode === 'people'
                            ? 'bg-teal-700 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        People
                      </button>
                    </div>
                  </div>
                </div>

                <PunchyVerticalBarChart data={pipelineBarData} height={225} />
              </div>
            )}

            {/* Dynamic-Range PMO & PMC Certification Trend Line Chart (unit-synced) */}
            {trendChartModel.points.length > 0 && (
              <div className="chart-print-card bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-teal-600" />
                      <span>{trendChartModel.title}</span>
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">{trendChartModel.subtitle}</p>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-slate-600 shrink-0">
                    {trendChartModel.totalRegistered} PMO {trendChartModel.unitNoun}
                    {trendChartModel.hasCertifiedData
                      ? ` · ${trendChartModel.totalCertified} PMC ${trendChartModel.unitNoun}`
                      : ''}
                  </span>
                </div>

                <PunchyTrendLineChart
                  data={trendChartModel.points}
                  seriesALabel={trendChartModel.seriesALabel}
                  seriesBLabel={trendChartModel.seriesBLabel}
                  seriesAShortLabel={trendChartModel.seriesAShortLabel}
                  seriesBShortLabel={trendChartModel.seriesBShortLabel}
                  seriesAColor="var(--chart-c1, #0D9488)"
                  seriesBColor="var(--chart-c3, #F97316)"
                  showSeriesB={trendChartModel.hasCertifiedData}
                  height={225}
                />
              </div>
            )}
          </div>
        )}

      {/* Municipality Comparison Chart + Data-Adaptive Table (only when 2+ municipalities exist in scope) */}
      {!activeLgu && scopedMunicipalities.length >= 2 && (
        <div onClick={(e) => e.stopPropagation()} className="space-y-6">
          {/* Active Municipality Horizontal Bar Chart (shown only when couples exist across municipalities) */}
          {activeMunicipalityBarData.length > 0 && (
            <div className="chart-print-card bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-orange-500" />
                    <span>Active Municipality Case Volume</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ranks municipalities with certified couples in {scopeTitle}. Click any bar to inspect its barangays.
                  </p>
                </div>
                <span className="font-mono-tabular text-xs font-semibold text-slate-600">
                  {activeMunicipalityBarData.length} of {scopedMunicipalities.length} with records
                </span>
              </div>

              <PunchyHorizontalBarChart
                data={activeMunicipalityBarData}
                onSelectRow={(rowIdx) => {
                  const row = activeMunicipalityBarData[rowIdx];
                  if (!row?.muniName) return;
                  const matchingLgu = ILOILO_MAP_LGUS.find(
                    (l) =>
                      l.isProvinceLgu &&
                      normalizeIloiloLguName(l.name) === normalizeIloiloLguName(row.muniName)
                  );
                  if (matchingLgu) setSelectedLgu(matchingLgu);
                }}
              />
            </div>
          )}

          {/* Interactive Municipality-by-Municipality Table (sorted by data, dynamic non-zero columns) */}
          <div className="chart-print-card bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Municipality Statistics ({municipalityTableModel.rows.length}
                  {municipalityTableModel.hasHiddenEmptyRows && !showEmptyMunicipalitiesInTable
                    ? ` of ${municipalityTableModel.allCount} active`
                    : ''}
                  )
                </h2>
                <p className="text-xs text-slate-500">
                  Sorted by recorded activity. Click any municipality row to inspect its details.
                </p>
              </div>
              {municipalityTableModel.hasHiddenEmptyRows && (
                <button
                  type="button"
                  onClick={() => setShowEmptyMunicipalitiesInTable((v) => !v)}
                  className="no-print self-start sm:self-auto px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
                >
                  {showEmptyMunicipalitiesInTable
                    ? `With Data Only (${municipalityTableModel.withDataCount})`
                    : `Show All Activated (${municipalityTableModel.allCount})`}
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Municipality</th>
                    <th className="py-3 px-4">District</th>
                    <th className="py-3 px-4 text-right">PMO Couples</th>
                    {municipalityTableModel.showCertificates && (
                      <th className="py-3 px-4 text-right">PMC People</th>
                    )}
                    {municipalityTableModel.showSessions && (
                      <th className="py-3 px-4 text-right">Sessions</th>
                    )}
                    {municipalityTableModel.showCounselors && (
                      <th className="py-3 px-4 text-right">Counselors</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {municipalityTableModel.rows.map(({ muni: m, stats: st }) => {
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
                        <td className="py-3 px-4 font-bold text-slate-900">{m.name}</td>
                        <td className="py-3 px-4 text-slate-600">{m.district}</td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-teal-800">
                          {st.couples}
                        </td>
                        {municipalityTableModel.showCertificates && (
                          <td className="py-3 px-4 text-right font-mono-tabular font-bold text-amber-800">
                            {st.pmcCertifiedPeople}
                          </td>
                        )}
                        {municipalityTableModel.showSessions && (
                          <td className="py-3 px-4 text-right font-mono-tabular text-slate-700">
                            {st.sessions}
                          </td>
                        )}
                        {municipalityTableModel.showCounselors && (
                          <td className="py-3 px-4 text-right font-mono-tabular text-slate-700">
                            {st.counselors}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Couple Encoded Data Insights & Crosstab Comparison Graphs */}
      {(!activeLgu || selectedMunicipalityRecord) && scopedCouples.length > 0 && (
        <CoupleCrosstabAnalyticsCard
          couples={scopedCouples}
          forms={forms}
          activeForm={scopedActiveForm}
          municipalities={scopedMunicipalities.length > 0 ? scopedMunicipalities : municipalities}
          scopeLabel={scopeTitle}
          activeMunicipalityName={selectedMunicipalityRecord?.name || activeLgu?.name || null}
        />
      )}

      {/* Question-by-Question Answer Charts (only chosen answers displayed) */}
      <QuestionAnswerAnalyticsCard
        couples={scopedCouples}
        forms={forms}
        activeForm={scopedActiveForm}
        scopeLabel={scopeTitle}
        activeMunicipalityName={selectedMunicipalityRecord?.name || activeLgu?.name || null}
      />

      {/* Official Monthly / Quarterly / Semi-Annual / Annual Report & Excel/CSV/PDF Export Modal */}
      <OfficialPMOCReportModal
        isOpen={showOfficialReportModal}
        onClose={() => setShowOfficialReportModal(false)}
        scopedMunicipalities={
          scopedMunicipalities.length > 0 ? scopedMunicipalities : visibleMunicipalities
        }
        allMunicipalities={municipalities}
        couples={couples}
        sessions={sessions}
        counselors={counselors}
        counselorLendings={counselorLendings}
        formFields={scopedActiveForm?.fields}
        forms={forms}
        reportTemplate={consolidatedReportTemplate}
        scopeLevel={
          selectedMunicipalityRecord || scopedMunicipalities.length === 1
            ? 'Municipality'
            : effectiveDistrict !== 'All Districts' ||
              (isEffectiveDistrictSupervisor && !hasFullProvinceAccess)
            ? 'District'
            : 'Province'
        }
        scopeTitle={
          selectedMunicipalityRecord
            ? selectedMunicipalityRecord.name
            : scopeTitle
        }
        preparedByName={currentUser?.name || 'i-UPOD Staff'}
        preparedByRole={
          isSuperAdmin
            ? 'Super Admin'
            : isProvinceManager
            ? isTempDistrictSupervisor
              ? 'Province Manager · Temp. District Supervisor'
              : 'Province Manager'
            : isDistrictSupervisor
            ? 'District Supervisor'
            : isMunicipalEncoder
            ? isTempDistrictSupervisor
              ? 'Municipal Encoder · Temp. District Supervisor'
              : 'Municipal Encoder'
            : 'Assistant Encoder'
        }
        isSandboxMode={isEffectiveSandboxMode}
      />

      {/* Executive Fullscreen Slide Deck Presentation View */}
      <DashboardPresentationModal
        isOpen={showPresentationView}
        onClose={() => setShowPresentationView(false)}
        scopeTitle={selectedMunicipalityRecord ? selectedMunicipalityRecord.name : scopeTitle}
        periodLabel={periodLabel}
        summary={summary}
        pipelineBarData={pipelineBarData}
        trendModel={trendChartModel}
        ageBracketDonutData={ageBracketDonutData}
        activeMunicipalityBarData={activeMunicipalityBarData}
        couples={scopedCouples}
        forms={forms}
        activeForm={scopedActiveForm}
        municipalities={
          scopedMunicipalities.length > 0 ? scopedMunicipalities : visibleMunicipalities
        }
        activeMunicipalityName={selectedMunicipalityRecord?.name || activeLgu?.name || null}
      />

      {/* Super Admin Public Dashboard Share Modal */}
      {isSuperAdmin && showPublicShareModal && (
        <div
          onClick={() => !publicShareBusy && setShowPublicShareModal(false)}
          className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Share Public Dashboard"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Share Public Dashboard (Zero Personal Info)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Only Live couples &amp; questions checked <strong>Include in Dashboard</strong> in Form Builder are visible.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPublicShareModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Privacy Guaranteed:</strong> Names, birthdates, phone numbers, Facebook handles, emails, and addresses are automatically blocked. Part 2 question counts under 5 respondents are suppressed server-side.
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <p className="font-bold text-slate-900">Public Dashboard Access</p>
                  <p className="text-[11px] text-slate-500">
                    {publicDashboardConfig.enabled
                      ? 'Active — anyone with the link can view anonymous stats.'
                      : 'Private — public link shows an access-off notice.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={publicShareBusy}
                  onClick={async () => {
                    setPublicShareBusy(true);
                    await updatePublicDashboardConfig({
                      enabled: !publicDashboardConfig.enabled,
                    });
                    setPublicShareBusy(false);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition disabled:opacity-50 ${
                    publicDashboardConfig.enabled
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  {publicShareBusy
                    ? 'Saving...'
                    : publicDashboardConfig.enabled
                    ? 'ON · Turn Off'
                    : 'OFF · Turn On'}
                </button>
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={publicShareBusy}
                  checked={publicDashboardConfig.showLoginButton}
                  onChange={async (e) => {
                    setPublicShareBusy(true);
                    await updatePublicDashboardConfig({ showLoginButton: e.target.checked });
                    setPublicShareBusy(false);
                  }}
                  className="accent-teal-700 w-4 h-4 rounded"
                />
                <span className="font-semibold text-slate-700">
                  Show &quot;Public Statistics&quot; button on the Login Page (when Public Access is ON)
                </span>
              </label>

              <div className="space-y-1.5">
                <p className="font-bold text-slate-800">Shareable Public Link</p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={`${window.location.origin}${window.location.pathname}?dashboard=public`}
                    className="flex-1 px-3 py-2 font-mono-tabular text-[11px] bg-slate-50 border border-slate-300 rounded-lg text-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(
                        `${window.location.origin}${window.location.pathname}?dashboard=public`
                      );
                      setCopiedPublicDashUrl(true);
                      setTimeout(() => setCopiedPublicDashUrl(false), 2200);
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedPublicDashUrl ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedPublicDashUrl ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <a
                  href={`${window.location.pathname}?dashboard=public`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold inline-flex items-center gap-1.5"
                >
                  <span>Open Public Dashboard</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setShowPublicShareModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
