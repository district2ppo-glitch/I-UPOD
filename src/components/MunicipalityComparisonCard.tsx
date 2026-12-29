import React, { useEffect, useMemo, useState } from 'react';
import {
  Counselor,
  CoupleRecord,
  FormTemplate,
  Municipality,
  PMOCSession,
} from '../types';
import { calculateAge, evaluatePartnerDiscrepancies } from '../utils/pmocUtils';
import {
  collectCrosstabDimensions,
  computeCrosstabMatrix,
  CrosstabDimensionId,
} from '../utils/crosstabUtils';
import { DISTRICT_PALETTES, ILOILO_DISTRICT_LIST } from './IloiloDistrictMap';
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  Compass,
  GitCompare,
  Globe2,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';

interface MunicipalityComparisonCardProps {
  municipalities: Municipality[];
  couples: CoupleRecord[]; // already filtered by selected Month/Year (province-wide benchmark for Admin/Manager/Supervisor)
  sessions: PMOCSession[]; // already filtered by selected Month/Year
  counselors: Counselor[];
  forms: FormTemplate[];
  activeForm: FormTemplate;
  defaultPrimaryMuniId?: string | null;
  defaultPrimaryDistrict?: string | null;
  allowDistrictAndProvinceModes?: boolean;
  periodLabel: string;
  onClose?: () => void;
}

type ComparisonTab = 'municipality' | 'district' | 'all_districts';

const COLOR_A = '#0EA5E9'; // Vivid Sky Blue
const COLOR_B = '#EC4899'; // Vibrant Rose Pink
const DISTRICTS_CANONICAL: string[] = ILOILO_DISTRICT_LIST.filter((d) => d !== 'All Districts');

const DISTRICT_VIBRANT_COLORS: Record<string, string> = {
  '1st Congressional District': '#0EA5E9',
  '2nd Congressional District': '#10B981',
  '3rd Congressional District': '#F97316',
  '4th Congressional District': '#8B5CF6',
  '5th Congressional District': '#EC4899',
};

interface MetricsSnapshot {
  targetId: string;
  label: string;
  sublabel: string;
  couples: number;
  rawCouplesCount: number;
  part1Complete: number;
  conflicts: number;
  part2Sealed: number;
  scheduled: number;
  certificates: number;
  rawCertificatesCount: number;
  completionRate: number;
  sessions: number;
  counselors: number;
  ageUnder18: number;
  age18to20: number;
  age21to25: number;
  age26Plus: number;
  ageTotal: number;
  filteredCouples: CoupleRecord[];
  activeMuniNameForAddress: string | null;
  isProvinceTotal: boolean;
}

function shortDistrictName(dist: string): string {
  return DISTRICT_PALETTES[dist]?.short || dist.replace(' Congressional District', ' District');
}

function computeSnapshot(params: {
  targetId: string;
  label: string;
  sublabel: string;
  couples: CoupleRecord[];
  sessions: PMOCSession[];
  counselors: Counselor[];
  forms: FormTemplate[];
  activeForm: FormTemplate;
  divisor?: number;
  activeMuniNameForAddress?: string | null;
  isProvinceTotal?: boolean;
}): MetricsSnapshot {
  const {
    targetId,
    label,
    sublabel,
    couples,
    sessions,
    counselors,
    forms,
    activeForm,
    divisor = 1,
    activeMuniNameForAddress = null,
    isProvinceTotal = false,
  } = params;
  const d = Math.max(1, divisor);

  let part1Complete = 0;
  let conflicts = 0;
  let part2Sealed = 0;
  let scheduled = 0;
  let certificates = 0;
  let ageUnder18 = 0;
  let age18to20 = 0;
  let age21to25 = 0;
  let age26Plus = 0;

  for (const cp of couples) {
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

    const birthFieldIds = muniForm.fields
      .filter((f) => f.type === 'date_birthdate_auto_age')
      .map((f) => f.id);

    const resolveAge = (directAge: number | undefined, answers?: Record<string, any>) => {
      if (typeof directAge === 'number' && Number.isFinite(directAge) && directAge > 0) {
        return directAge;
      }
      if (answers) {
        for (const fid of birthFieldIds) {
          const raw = answers[fid];
          if (typeof raw === 'string' && raw.trim()) {
            const c = calculateAge(raw);
            if (c !== null) return c;
          }
        }
      }
      return null;
    };

    for (const age of [
      resolveAge(cp.groomAge, cp.intake.groomAnswers),
      resolveAge(cp.brideAge, cp.intake.brideAnswers),
    ]) {
      if (age === null) continue;
      if (age < 18) ageUnder18++;
      else if (age <= 20) age18to20++;
      else if (age <= 25) age21to25++;
      else age26Plus++;
    }
  }

  const roundVal = (n: number) => (d === 1 ? n : Math.round((n / d) * 10) / 10);
  const completionRate =
    couples.length > 0 ? Math.round((certificates / couples.length) * 100) : 0;

  return {
    targetId,
    label,
    sublabel,
    couples: roundVal(couples.length),
    rawCouplesCount: couples.length,
    part1Complete: roundVal(part1Complete),
    conflicts: roundVal(conflicts),
    part2Sealed: roundVal(part2Sealed),
    scheduled: roundVal(scheduled),
    certificates: roundVal(certificates),
    rawCertificatesCount: certificates,
    completionRate,
    sessions: roundVal(sessions.length),
    counselors: roundVal(counselors.filter((c) => c.status === 'Active').length),
    ageUnder18,
    age18to20,
    age21to25,
    age26Plus,
    ageTotal: ageUnder18 + age18to20 + age21to25 + age26Plus,
    filteredCouples: couples,
    activeMuniNameForAddress,
    isProvinceTotal,
  };
}

export const MunicipalityComparisonCard: React.FC<MunicipalityComparisonCardProps> = ({
  municipalities,
  couples,
  sessions,
  counselors,
  forms,
  activeForm,
  defaultPrimaryMuniId = null,
  defaultPrimaryDistrict = null,
  allowDistrictAndProvinceModes = false,
  periodLabel,
  onClose,
}) => {
  const coupleCountByMuniId = useMemo(() => {
    const map = new Map<string, number>();
    for (const cp of couples) {
      map.set(cp.municipalityId, (map.get(cp.municipalityId) || 0) + 1);
    }
    return map;
  }, [couples]);

  const muniById = useMemo(
    () => new Map(municipalities.map((m) => [m.id, m])),
    [municipalities]
  );

  const availableDistricts = useMemo(() => {
    const extra = Array.from(
      new Set(
        municipalities
          .map((m) => m.district)
          .filter((d) => Boolean(d) && !DISTRICTS_CANONICAL.includes(d))
      )
    ).sort();
    const presentSet = new Set(municipalities.map((m) => m.district));
    const ordered = [...DISTRICTS_CANONICAL, ...extra].filter(
      (d) => presentSet.has(d) || DISTRICTS_CANONICAL.includes(d)
    );
    return ordered;
  }, [municipalities]);

  const coupleCountByDistrict = useMemo(() => {
    const map = new Map<string, number>();
    for (const cp of couples) {
      const dist = muniById.get(cp.municipalityId)?.district;
      if (dist) map.set(dist, (map.get(dist) || 0) + 1);
    }
    return map;
  }, [couples, muniById]);

  const sortedMunicipalities = useMemo(() => {
    return [...municipalities].sort((a, b) => {
      const diff = (coupleCountByMuniId.get(b.id) || 0) - (coupleCountByMuniId.get(a.id) || 0);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    });
  }, [municipalities, coupleCountByMuniId]);

  const pickDefaultMuniA = () => {
    if (defaultPrimaryMuniId && municipalities.some((m) => m.id === defaultPrimaryMuniId)) {
      return `muni:${defaultPrimaryMuniId}`;
    }
    const leganes = sortedMunicipalities.find((m) => m.name.toLowerCase().includes('leganes'));
    if (leganes) return `muni:${leganes.id}`;
    return sortedMunicipalities[0] ? `muni:${sortedMunicipalities[0].id}` : 'province_total';
  };

  const pickDefaultDistrictA = () => {
    if (defaultPrimaryDistrict && availableDistricts.includes(defaultPrimaryDistrict)) {
      return `dist:${defaultPrimaryDistrict}`;
    }
    const topDist = [...availableDistricts].sort(
      (a, b) => (coupleCountByDistrict.get(b) || 0) - (coupleCountByDistrict.get(a) || 0)
    )[0];
    return `dist:${topDist || '2nd Congressional District'}`;
  };

  const [tab, setTab] = useState<ComparisonTab>('municipality');
  const [targetA, setTargetA] = useState<string>(() => pickDefaultMuniA());
  const [targetB, setTargetB] = useState<string>(() => {
    const a = pickDefaultMuniA();
    const second = sortedMunicipalities.find((m) => `muni:${m.id}` !== a);
    return second ? `muni:${second.id}` : 'province_total';
  });

  // Sync primary LGU if user clicks a municipality on the map while in municipality tab
  useEffect(() => {
    if (
      tab === 'municipality' &&
      defaultPrimaryMuniId &&
      municipalities.some((m) => m.id === defaultPrimaryMuniId)
    ) {
      const nextA = `muni:${defaultPrimaryMuniId}`;
      if (nextA !== targetA) {
        setTargetA(nextA);
        if (targetB === nextA) {
          const alt = sortedMunicipalities.find((m) => m.id !== defaultPrimaryMuniId);
          setTargetB(alt ? `muni:${alt.id}` : 'province_total');
        }
      }
    }
  }, [defaultPrimaryMuniId, municipalities]);

  const switchComparisonTab = (nextTab: ComparisonTab) => {
    setTab(nextTab);
    if (nextTab === 'municipality') {
      const a = pickDefaultMuniA();
      setTargetA(a);
      const second = sortedMunicipalities.find((m) => `muni:${m.id}` !== a);
      setTargetB(second ? `muni:${second.id}` : 'province_total');
    } else if (nextTab === 'district') {
      const a = pickDefaultDistrictA();
      setTargetA(a);
      setTargetB('province_total');
    }
  };

  // Resolve any target token (muni:<id>, dist:<name>, dist_avg:<name>, province_total, province_muni_avg, province_dist_avg)
  const resolveTargetSnapshot = (targetToken: string): MetricsSnapshot => {
    const activeDistrictCount = Math.max(
      1,
      new Set(municipalities.map((m) => m.district).filter(Boolean)).size
    );

    if (targetToken === 'province_total') {
      return computeSnapshot({
        targetId: targetToken,
        label: 'Whole Province of Iloilo',
        sublabel: `All ${municipalities.length} activated LGUs (${activeDistrictCount} districts)`,
        couples,
        sessions,
        counselors,
        forms,
        activeForm,
        divisor: 1,
        isProvinceTotal: true,
      });
    }

    if (targetToken === 'province_muni_avg') {
      return computeSnapshot({
        targetId: targetToken,
        label: 'Province LGU Average',
        sublabel: `Per-municipality avg across ${municipalities.length} LGUs`,
        couples,
        sessions,
        counselors,
        forms,
        activeForm,
        divisor: Math.max(1, municipalities.length),
      });
    }

    if (targetToken === 'province_dist_avg') {
      return computeSnapshot({
        targetId: targetToken,
        label: 'Province District Avg',
        sublabel: `Per-district avg across ${activeDistrictCount} active districts`,
        couples,
        sessions,
        counselors,
        forms,
        activeForm,
        divisor: activeDistrictCount,
      });
    }

    if (targetToken.startsWith('dist_avg:') || targetToken.startsWith('dist:')) {
      const isAvg = targetToken.startsWith('dist_avg:');
      const distName = targetToken.slice(isAvg ? 9 : 5);
      const distMunis = municipalities.filter((m) => m.district === distName);
      const distIds = new Set(distMunis.map((m) => m.id));
      return computeSnapshot({
        targetId: targetToken,
        label: isAvg ? `${shortDistrictName(distName)} (LGU Avg)` : shortDistrictName(distName),
        sublabel: isAvg
          ? `Per-LGU avg across ${distMunis.length} LGUs`
          : `${distMunis.length} activated ${distMunis.length === 1 ? 'LGU' : 'LGUs'}`,
        couples: couples.filter((c) => distIds.has(c.municipalityId)),
        sessions: sessions.filter((s) => distIds.has(s.municipalityId)),
        counselors: counselors.filter((c) => distIds.has(c.municipalityId)),
        forms,
        activeForm,
        divisor: isAvg ? Math.max(1, distMunis.length) : 1,
      });
    }

    const muniId = targetToken.startsWith('muni:') ? targetToken.slice(5) : targetToken;
    const muni = muniById.get(muniId) || sortedMunicipalities[0];
    if (!muni) {
      return computeSnapshot({
        targetId: 'province_total',
        label: 'Whole Province',
        sublabel: 'All LGUs',
        couples,
        sessions,
        counselors,
        forms,
        activeForm,
        isProvinceTotal: true,
      });
    }
    return computeSnapshot({
      targetId: `muni:${muni.id}`,
      label: muni.name,
      sublabel: shortDistrictName(muni.district),
      couples: couples.filter((c) => c.municipalityId === muni.id),
      sessions: sessions.filter((s) => s.municipalityId === muni.id),
      counselors: counselors.filter((c) => c.municipalityId === muni.id),
      forms,
      activeForm,
      activeMuniNameForAddress: muni.name,
    });
  };

  const snapshotA = useMemo(
    () => resolveTargetSnapshot(targetA),
    [targetA, municipalities, couples, sessions, counselors, forms, activeForm]
  );
  const snapshotB = useMemo(
    () => resolveTargetSnapshot(targetB),
    [targetB, municipalities, couples, sessions, counselors, forms, activeForm]
  );

  // All 5 Congressional Districts provincial leaderboard snapshots
  const allDistrictsModel = useMemo(() => {
    const provinceTotal = resolveTargetSnapshot('province_total');
    const rows = availableDistricts.map((dist) => {
      const snap = resolveTargetSnapshot(`dist:${dist}`);
      const muniCount = municipalities.filter((m) => m.district === dist).length;
      const coupleSharePct =
        provinceTotal.rawCouplesCount > 0
          ? Math.round((snap.rawCouplesCount / provinceTotal.rawCouplesCount) * 100)
          : 0;
      const certSharePct =
        provinceTotal.rawCertificatesCount > 0
          ? Math.round((snap.rawCertificatesCount / provinceTotal.rawCertificatesCount) * 100)
          : 0;
      return {
        district: dist,
        short: shortDistrictName(dist),
        color: DISTRICT_VIBRANT_COLORS[dist] || DISTRICT_PALETTES[dist]?.selectedFill || '#0EA5E9',
        muniCount,
        snap,
        coupleSharePct,
        certSharePct,
      };
    });
    return { provinceTotal, rows };
  }, [availableDistricts, municipalities, couples, sessions, counselors, forms, activeForm]);

  // Encoded Couple Question Head-to-Head Matchup (A vs B)
  const combinedCouplesForQuestion = useMemo(() => {
    const seen = new Set<string>();
    const out: CoupleRecord[] = [];
    for (const c of [...snapshotA.filteredCouples, ...snapshotB.filteredCouples]) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        out.push(c);
      }
    }
    return out;
  }, [snapshotA.filteredCouples, snapshotB.filteredCouples]);

  const questionDimensions = useMemo(() => {
    const dims = collectCrosstabDimensions(
      combinedCouplesForQuestion,
      forms,
      activeForm,
      municipalities
    );
    return dims.filter(
      (d) => d.id === '__age_bracket' || d.id === '__pmoc_track' || d.id.startsWith('q:')
    );
  }, [combinedCouplesForQuestion, forms, activeForm, municipalities]);

  const [selectedQuestionId, setSelectedQuestionId] = useState<CrosstabDimensionId>('__age_bracket');

  useEffect(() => {
    if (questionDimensions.length === 0) return;
    if (!questionDimensions.some((d) => d.id === selectedQuestionId)) {
      const firstEncoded = questionDimensions.find((d) => d.id.startsWith('q:'));
      setSelectedQuestionId(firstEncoded ? firstEncoded.id : questionDimensions[0].id);
    }
  }, [questionDimensions, selectedQuestionId]);

  const questionComparisonRows = useMemo(() => {
    const targetDim = questionDimensions.find((d) => d.id === selectedQuestionId);
    if (!targetDim) return [];
    const partyDim = {
      id: '__party' as const,
      label: 'Partner',
      shortLabel: 'Partner',
      group: 'Core Couple Profile' as const,
      answeredCount: 0,
      supportsCouplePair: false,
    };

    const matA = computeCrosstabMatrix({
      couples: snapshotA.filteredCouples,
      forms,
      activeForm,
      municipalities,
      rowDimension: partyDim,
      colDimension: targetDim,
      mode: 'individual',
      partyFilter: 'all',
      useGroupedSummary: true,
      activeMunicipalityName: snapshotA.activeMuniNameForAddress,
    });
    const matB = computeCrosstabMatrix({
      couples: snapshotB.filteredCouples,
      forms,
      activeForm,
      municipalities,
      rowDimension: partyDim,
      colDimension: targetDim,
      mode: 'individual',
      partyFilter: 'all',
      useGroupedSummary: true,
      activeMunicipalityName: snapshotB.activeMuniNameForAddress,
    });

    const allCats = Array.from(new Set([...matA.colLabels, ...matB.colLabels]));
    return allCats
      .map((cat) => {
        const idxA = matA.colLabels.indexOf(cat);
        const idxB = matB.colLabels.indexOf(cat);
        const countA = idxA >= 0 ? matA.colTotals[idxA] : 0;
        const countB = idxB >= 0 ? matB.colTotals[idxB] : 0;
        const pctA = matA.grandTotal > 0 ? Math.round((countA / matA.grandTotal) * 100) : 0;
        const pctB = matB.grandTotal > 0 ? Math.round((countB / matB.grandTotal) * 100) : 0;
        return {
          category: cat,
          countA,
          countB,
          pctA,
          pctB,
          diffPct: pctA - pctB,
        };
      })
      .sort((a, b) => b.countA + b.countB - (a.countA + a.countB))
      .slice(0, 8);
  }, [questionDimensions, selectedQuestionId, snapshotA, snapshotB, forms, activeForm, municipalities]);

  if (municipalities.length < 2) return null;

  const handleSwap = () => {
    setTargetA(targetB);
    setTargetB(targetA);
  };

  const renderTargetOptions = (excludeToken?: string) => (
    <>
      {allowDistrictAndProvinceModes && (
        <optgroup label="★ Whole Province of Iloilo">
          {excludeToken !== 'province_total' && (
            <option value="province_total">
              ★ Whole Province of Iloilo — Total ({couples.length} couples)
            </option>
          )}
          {excludeToken !== 'province_muni_avg' && (
            <option value="province_muni_avg">
              ★ Whole Province — Average per Municipality ({municipalities.length} LGUs)
            </option>
          )}
          {excludeToken !== 'province_dist_avg' && (
            <option value="province_dist_avg">
              ★ Whole Province — Average per Congressional District
            </option>
          )}
        </optgroup>
      )}

      {allowDistrictAndProvinceModes && (
        <optgroup label="Congressional Districts (Inter-District)">
          {availableDistricts.map((d) => {
            const distCount = coupleCountByDistrict.get(d) || 0;
            const lguCnt = municipalities.filter((m) => m.district === d).length;
            return (
              <React.Fragment key={d}>
                {excludeToken !== `dist:${d}` && (
                  <option value={`dist:${d}`}>
                    {shortDistrictName(d)} — Total ({lguCnt} LGUs · {distCount} couples)
                  </option>
                )}
                {excludeToken !== `dist_avg:${d}` && (
                  <option value={`dist_avg:${d}`}>
                    {shortDistrictName(d)} — Avg per LGU
                  </option>
                )}
              </React.Fragment>
            );
          })}
        </optgroup>
      )}

      {availableDistricts.map((dist) => {
        const munisInDist = sortedMunicipalities.filter((m) => m.district === dist);
        if (munisInDist.length === 0) return null;
        return (
          <optgroup key={`grp-${dist}`} label={`Municipalities · ${shortDistrictName(dist)}`}>
            {munisInDist.map((m) => {
              const tok = `muni:${m.id}`;
              if (excludeToken === tok) return null;
              return (
                <option key={m.id} value={tok}>
                  {m.name} ({coupleCountByMuniId.get(m.id) || 0} couples)
                </option>
              );
            })}
          </optgroup>
        );
      })}
    </>
  );

  const pipelineBars = [
    { label: 'Registered', a: snapshotA.couples, b: snapshotB.couples },
    { label: 'Part 1 Done', a: snapshotA.part1Complete, b: snapshotB.part1Complete },
    { label: 'Conflicts', a: snapshotA.conflicts, b: snapshotB.conflicts },
    { label: 'Part 2 Sealed', a: snapshotA.part2Sealed, b: snapshotB.part2Sealed },
    { label: 'Scheduled', a: snapshotA.scheduled, b: snapshotB.scheduled },
    { label: 'Certified', a: snapshotA.certificates, b: snapshotB.certificates },
    { label: 'Sessions', a: snapshotA.sessions, b: snapshotB.sessions },
  ];

  const maxPipelineVal = Math.max(1, ...pipelineBars.flatMap((x) => [x.a, x.b]));
  const nicePipelineMax = maxPipelineVal <= 4 ? 4 : Math.ceil(maxPipelineVal * 1.18);

  const ageBuckets = [
    {
      label: 'Under 18 (RA 11596)',
      a: snapshotA.ageTotal > 0 ? Math.round((snapshotA.ageUnder18 / snapshotA.ageTotal) * 100) : 0,
      b: snapshotB.ageTotal > 0 ? Math.round((snapshotB.ageUnder18 / snapshotB.ageTotal) * 100) : 0,
      rawA: snapshotA.ageUnder18,
      rawB: snapshotB.ageUnder18,
    },
    {
      label: '18–20 (Art. 14 Consent)',
      a: snapshotA.ageTotal > 0 ? Math.round((snapshotA.age18to20 / snapshotA.ageTotal) * 100) : 0,
      b: snapshotB.ageTotal > 0 ? Math.round((snapshotB.age18to20 / snapshotB.ageTotal) * 100) : 0,
      rawA: snapshotA.age18to20,
      rawB: snapshotB.age18to20,
    },
    {
      label: '21–25 (Art. 15 Advice)',
      a: snapshotA.ageTotal > 0 ? Math.round((snapshotA.age21to25 / snapshotA.ageTotal) * 100) : 0,
      b: snapshotB.ageTotal > 0 ? Math.round((snapshotB.age21to25 / snapshotB.ageTotal) * 100) : 0,
      rawA: snapshotA.age21to25,
      rawB: snapshotB.age21to25,
    },
    {
      label: '26+ (Standard PMO)',
      a: snapshotA.ageTotal > 0 ? Math.round((snapshotA.age26Plus / snapshotA.ageTotal) * 100) : 0,
      b: snapshotB.ageTotal > 0 ? Math.round((snapshotB.age26Plus / snapshotB.ageTotal) * 100) : 0,
      rawA: snapshotA.age26Plus,
      rawB: snapshotB.age26Plus,
    },
  ];

  const kpiCards = [
    { label: 'Couples Registered', a: snapshotA.couples, b: snapshotB.couples, Icon: Users },
    { label: 'Part 1 Complete', a: snapshotA.part1Complete, b: snapshotB.part1Complete, Icon: CheckCircle2 },
    {
      label: 'Certificates Issued',
      a: snapshotA.certificates,
      b: snapshotB.certificates,
      subA: `${snapshotA.completionRate}% rate`,
      subB: `${snapshotB.completionRate}% rate`,
      Icon: Award,
    },
    {
      label: 'PMOC Sessions & Counselors',
      a: snapshotA.sessions,
      b: snapshotB.sessions,
      subA: `${snapshotA.counselors} counselors`,
      subB: `${snapshotB.counselors} counselors`,
      Icon: Calendar,
    },
  ];

  const formatDelta = (a: number, b: number) => {
    const diff = Math.round((a - b) * 10) / 10;
    if (diff === 0) return 'Tied';
    return diff > 0 ? `+${diff} vs B` : `${diff} vs B`;
  };

  // Share-of-province banner when comparing a specific LGU or District against Whole Province Total
  const shareOfProvinceHighlight =
    snapshotB.isProvinceTotal && !snapshotA.isProvinceTotal && snapshotB.rawCouplesCount > 0
      ? {
          subject: snapshotA.label,
          coupleShare: Math.round((snapshotA.rawCouplesCount / snapshotB.rawCouplesCount) * 100),
          certShare:
            snapshotB.rawCertificatesCount > 0
              ? Math.round((snapshotA.rawCertificatesCount / snapshotB.rawCertificatesCount) * 100)
              : 0,
        }
      : snapshotA.isProvinceTotal && !snapshotB.isProvinceTotal && snapshotA.rawCouplesCount > 0
      ? {
          subject: snapshotB.label,
          coupleShare: Math.round((snapshotB.rawCouplesCount / snapshotA.rawCouplesCount) * 100),
          certShare:
            snapshotA.rawCertificatesCount > 0
              ? Math.round((snapshotB.rawCertificatesCount / snapshotA.rawCertificatesCount) * 100)
              : 0,
        }
      : null;

  return (
    <section
      onClick={(e) => e.stopPropagation()}
      className="chart-print-card bg-white border-2 border-sky-200/90 rounded-2xl overflow-hidden shadow-sm"
    >
      {/* Vibrant Dual-Tone Top Accent Bar */}
      <div
        aria-hidden="true"
        className="h-1.5 w-full"
        style={{
          background: `linear-gradient(90deg, ${COLOR_A} 0%, #6366F1 50%, ${COLOR_B} 100%)`,
        }}
      />

      <div className="p-5 space-y-5">
        {/* Header + Scope Mode Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500 via-indigo-500 to-pink-500 text-white inline-flex items-center justify-center shrink-0">
                  <GitCompare className="w-4 h-4" />
                </span>
                <span>
                  {allowDistrictAndProvinceModes
                    ? 'Cross-Municipality, Inter-District & Whole Province Comparison'
                    : 'Municipality Comparison Studio'}
                </span>
              </h2>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                {periodLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {allowDistrictAndProvinceModes
                ? 'Compare any Municipality against another Municipality, compare Congressional Districts head-to-head, or benchmark any LGU or District against the Whole Province of Iloilo.'
                : 'Compare municipalities head-to-head across workflow volume, age tracks, and encoded couple answers.'}
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
            {allowDistrictAndProvinceModes && (
              <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => switchComparisonTab('municipality')}
                  className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition ${
                    tab === 'municipality'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5 text-sky-600" />
                  <span>Municipality</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchComparisonTab('district')}
                  className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition ${
                    tab === 'district'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Inter-District</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchComparisonTab('all_districts')}
                  className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition ${
                    tab === 'all_districts'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>All 5 Districts vs Province</span>
                </button>
              </div>
            )}

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer shrink-0"
              >
                Hide
              </button>
            )}
          </div>
        </div>

        {/* 1-Click Quick Benchmarks for Managers, Supervisors & Super Admin */}
        {allowDistrictAndProvinceModes && tab !== 'all_districts' && (
          <div className="no-print flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Quick Compare:
            </span>
            <button
              type="button"
              onClick={() => {
                setTab('municipality');
                setTargetA(pickDefaultMuniA());
                setTargetB('province_total');
              }}
              className="px-2.5 py-1 rounded-full bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 font-semibold cursor-pointer"
            >
              Municipality vs Whole Province
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('municipality');
                setTargetA(pickDefaultMuniA());
                setTargetB('province_muni_avg');
              }}
              className="px-2.5 py-1 rounded-full bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 font-semibold cursor-pointer"
            >
              Municipality vs Province LGU Avg
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('district');
                const a = pickDefaultDistrictA();
                const otherDist =
                  availableDistricts.find((d) => `dist:${d}` !== a) || availableDistricts[0];
                setTargetA(a);
                setTargetB(otherDist ? `dist:${otherDist}` : 'province_total');
              }}
              className="px-2.5 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 font-semibold cursor-pointer"
            >
              District vs District
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('district');
                setTargetA(pickDefaultDistrictA());
                setTargetB('province_total');
              }}
              className="px-2.5 py-1 rounded-full bg-pink-50 hover:bg-pink-100 border border-pink-200 text-pink-900 font-semibold cursor-pointer"
            >
              District vs Whole Province
            </button>
          </div>
        )}

        {/* TAB 3: ALL 5 CONGRESSIONAL DISTRICTS VS WHOLE PROVINCE OVERVIEW */}
        {tab === 'all_districts' && allowDistrictAndProvinceModes ? (
          <div className="space-y-5">
            {/* Provincial Share Stacked Ribbon */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Globe2 className="w-4 h-4 text-emerald-600" />
                    <span>Whole Province of Iloilo — Congressional District Share ({periodLabel})</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Total Province: <strong className="text-slate-900">{allDistrictsModel.provinceTotal.couples} couples</strong> ·{' '}
                    <strong className="text-slate-900">{allDistrictsModel.provinceTotal.certificates} certificates</strong> ({allDistrictsModel.provinceTotal.completionRate}%) ·{' '}
                    <strong className="text-slate-900">{allDistrictsModel.provinceTotal.sessions} sessions</strong>
                  </p>
                </div>
              </div>

              {allDistrictsModel.provinceTotal.rawCouplesCount > 0 ? (
                <div className="space-y-2">
                  <div className="h-9 w-full rounded-xl bg-slate-200/70 overflow-hidden flex p-0.5 gap-0.5">
                    {allDistrictsModel.rows.map((r) => {
                      if (r.snap.rawCouplesCount === 0) return null;
                      const exactPct =
                        (r.snap.rawCouplesCount / allDistrictsModel.provinceTotal.rawCouplesCount) *
                        100;
                      return (
                        <button
                          key={r.district}
                          type="button"
                          onClick={() => {
                            setTab('district');
                            setTargetA(`dist:${r.district}`);
                            setTargetB('province_total');
                          }}
                          title={`Click to compare ${r.short} vs Whole Province: ${r.snap.couples} couples (${r.coupleSharePct}%)`}
                          style={{ width: `${exactPct}%`, backgroundColor: r.color }}
                          className="h-full rounded-lg text-white text-xs font-extrabold font-mono-tabular flex items-center justify-center px-1.5 cursor-pointer hover:opacity-90 transition overflow-hidden"
                        >
                          {exactPct >= 14 ? `${r.short}: ${r.coupleSharePct}%` : `${r.coupleSharePct}%`}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {allDistrictsModel.rows.map((r) => (
                      <span key={r.district} className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: r.color }}
                        />
                        <span>{r.short}</span>
                        <span className="font-mono-tabular text-slate-500">
                          ({r.snap.couples} · {r.coupleSharePct}%)
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 py-3">
                  No couples recorded across the province in {periodLabel} yet.
                </p>
              )}
            </div>

            {/* Lively Multi-District Grouped Column Graph */}
            {(() => {
              const maxD = Math.max(
                1,
                ...allDistrictsModel.rows.flatMap((r) => [
                  r.snap.couples,
                  r.snap.part1Complete,
                  r.snap.certificates,
                  r.snap.sessions,
                ])
              );
              const niceD = maxD <= 4 ? 4 : Math.ceil(maxD * 1.18);
              return (
                <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                      <BarChart3 className="w-4 h-4 text-indigo-600" />
                      <span>All Congressional Districts — Side-by-Side Activity Graph</span>
                    </h3>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-700">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-sky-500" />
                        <span>Couples</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                        <span>Part 1</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                        <span>Certified</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-violet-500" />
                        <span>Sessions</span>
                      </span>
                    </div>
                  </div>

                  <div className="w-full overflow-x-auto">
                    <svg
                      viewBox="0 0 600 225"
                      className="w-full h-auto min-w-[400px] select-none"
                      role="img"
                      aria-label="Inter-district comparison chart"
                    >
                      {[0, 1, 2, 3, 4].map((step) => {
                        const frac = step / 4;
                        const y = 24 + 150 * (1 - frac);
                        return (
                          <g key={step}>
                            <line
                              x1={34}
                              x2={586}
                              y1={y}
                              y2={y}
                              stroke={step === 0 ? '#CBD5E1' : '#E2E8F0'}
                              strokeDasharray={step === 0 ? undefined : '3 3'}
                            />
                            <text
                              x={28}
                              y={y + 3.5}
                              textAnchor="end"
                              fontSize="9.5"
                              fill="#64748B"
                              className="font-mono-tabular"
                            >
                              {Math.round(niceD * frac)}
                            </text>
                          </g>
                        );
                      })}

                      {allDistrictsModel.rows.map((r, idx) => {
                        const slotW = (586 - 34) / Math.max(1, allDistrictsModel.rows.length);
                        const center = 34 + idx * slotW + slotW / 2;
                        const metrics = [
                          { val: r.snap.couples, color: '#0EA5E9', lbl: 'Couples' },
                          { val: r.snap.part1Complete, color: '#10B981', lbl: 'Part 1' },
                          { val: r.snap.certificates, color: '#F59E0B', lbl: 'Certified' },
                          { val: r.snap.sessions, color: '#8B5CF6', lbl: 'Sessions' },
                        ];
                        const barW = 14;
                        const gap = 3;
                        const totalW = metrics.length * barW + (metrics.length - 1) * gap;
                        const startX = center - totalW / 2;

                        return (
                          <g key={r.district}>
                            {metrics.map((m, mIdx) => {
                              const h = m.val > 0 ? Math.max(4, (m.val / niceD) * 150) : 0;
                              const x = startX + mIdx * (barW + gap);
                              const y = 24 + 150 - h;
                              return (
                                <g key={m.lbl}>
                                  <rect x={x} y={y} width={barW} height={h} rx={3.5} fill={m.color}>
                                    <title>{`${r.short} — ${m.lbl}: ${m.val}`}</title>
                                  </rect>
                                  {m.val > 0 && (
                                    <text
                                      x={x + barW / 2}
                                      y={Math.max(13, y - 4)}
                                      textAnchor="middle"
                                      fontSize="9"
                                      fontWeight="700"
                                      fill="#0F172A"
                                      className="font-mono-tabular"
                                    >
                                      {m.val}
                                    </text>
                                  )}
                                </g>
                              );
                            })}
                            <text
                              x={center}
                              y={193}
                              textAnchor="middle"
                              fontSize="10.5"
                              fontWeight="700"
                              fill="#1E293B"
                            >
                              {r.short}
                            </text>
                            <text
                              x={center}
                              y={207}
                              textAnchor="middle"
                              fontSize="9"
                              fill="#64748B"
                              className="font-mono-tabular"
                            >
                              {r.coupleSharePct}% of Prov.
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              );
            })()}

            {/* Inter-District vs Whole Province Summary Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                      <th className="py-3 px-4">Congressional District</th>
                      <th className="py-3 px-3 text-right">LGUs</th>
                      <th className="py-3 px-3 text-right">Couples</th>
                      <th className="py-3 px-3 text-right">% of Prov.</th>
                      <th className="py-3 px-3 text-right">Part 1</th>
                      <th className="py-3 px-3 text-right">Part 2</th>
                      <th className="py-3 px-3 text-right">Certified</th>
                      <th className="py-3 px-3 text-right">Sessions</th>
                      <th className="py-3 px-4 text-right">Compare</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allDistrictsModel.rows.map((r) => (
                      <tr key={r.district} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-bold text-slate-900 flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: r.color }}
                          />
                          <span>{r.short}</span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular text-slate-600">
                          {r.muniCount}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular font-bold text-slate-900">
                          {r.snap.couples}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-sky-700">
                          {r.coupleSharePct}%
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular text-emerald-700 font-semibold">
                          {r.snap.part1Complete}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular text-indigo-700">
                          {r.snap.part2Sealed}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular font-bold text-amber-800">
                          {r.snap.certificates}{' '}
                          <span className="text-[10px] font-normal text-slate-500">
                            ({r.snap.completionRate}%)
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular text-slate-700">
                          {r.snap.sessions}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setTab('district');
                              setTargetA(`dist:${r.district}`);
                              setTargetB('province_total');
                            }}
                            className="no-print px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[11px] font-semibold cursor-pointer"
                          >
                            vs Province
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100/90 border-t-2 border-slate-200 font-mono-tabular font-extrabold text-slate-950">
                      <td className="py-3 px-4">Whole Province of Iloilo</td>
                      <td className="py-3 px-3 text-right">{municipalities.length}</td>
                      <td className="py-3 px-3 text-right">
                        {allDistrictsModel.provinceTotal.couples}
                      </td>
                      <td className="py-3 px-3 text-right">100%</td>
                      <td className="py-3 px-3 text-right">
                        {allDistrictsModel.provinceTotal.part1Complete}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {allDistrictsModel.provinceTotal.part2Sealed}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {allDistrictsModel.provinceTotal.certificates} (
                        {allDistrictsModel.provinceTotal.completionRate}%)
                      </td>
                      <td className="py-3 px-3 text-right">
                        {allDistrictsModel.provinceTotal.sessions}
                      </td>
                      <td className="py-3 px-4 text-right text-[11px] text-slate-500">Benchmark</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        ) : (
          /* TAB 1 & TAB 2: HEAD-TO-HEAD TARGET A vs TARGET B (MUNICIPALITY, DISTRICT, OR WHOLE PROVINCE) */
          <>
            {/* Target A vs Target B Dropdown Bar */}
            <div className="no-print grid grid-cols-1 md:grid-cols-11 gap-3 items-end p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="md:col-span-5 space-y-1">
                <label
                  htmlFor="compare-target-a"
                  className="flex items-center gap-1.5 text-xs font-extrabold text-sky-900"
                >
                  <span
                    className="w-3 h-3 rounded-full inline-block shrink-0"
                    style={{ backgroundColor: COLOR_A }}
                  />
                  <span>
                    {tab === 'district'
                      ? 'Primary District / Target A'
                      : 'Primary Municipality / Target A'}
                  </span>
                </label>
                <select
                  id="compare-target-a"
                  value={targetA}
                  onChange={(e) => setTargetA(e.target.value)}
                  className="w-full px-3 py-2.5 text-xs font-bold border-2 border-sky-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                >
                  {renderTargetOptions()}
                </select>
              </div>

              <div className="md:col-span-1 flex justify-center">
                <button
                  type="button"
                  onClick={handleSwap}
                  title="Swap Target A and Target B"
                  className="w-full md:w-10 h-10 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer"
                >
                  <ArrowLeftRight className="w-4 h-4 text-indigo-600" />
                </button>
              </div>

              <div className="md:col-span-5 space-y-1">
                <label
                  htmlFor="compare-target-b"
                  className="flex items-center gap-1.5 text-xs font-extrabold text-pink-900"
                >
                  <span
                    className="w-3 h-3 rounded-full inline-block shrink-0"
                    style={{ backgroundColor: COLOR_B }}
                  />
                  <span>Compare Against (Municipality, District, or Whole Province)</span>
                </label>
                <select
                  id="compare-target-b"
                  value={targetB}
                  onChange={(e) => setTargetB(e.target.value)}
                  className="w-full px-3 py-2.5 text-xs font-bold border-2 border-pink-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-pink-600"
                >
                  {renderTargetOptions(targetA)}
                </select>
              </div>
            </div>

            {/* Share-of-Province Contribution Callout (when benchmarked against Whole Province Total) */}
            {shareOfProvinceHighlight && (
              <div className="p-3.5 rounded-xl bg-gradient-to-r from-sky-50 via-indigo-50 to-pink-50 border border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-indigo-950 font-semibold">
                  <Globe2 className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>
                    <strong>{shareOfProvinceHighlight.subject}</strong> accounts for{' '}
                    <strong className="font-mono-tabular text-sky-800">
                      {shareOfProvinceHighlight.coupleShare}%
                    </strong>{' '}
                    of Whole Province couples
                    {shareOfProvinceHighlight.certShare > 0
                      ? ` and ${shareOfProvinceHighlight.certShare}% of Whole Province certificates`
                      : ''}{' '}
                    ({periodLabel}).
                  </span>
                </div>
              </div>
            )}

            {/* Head-to-Head KPI Scorecards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {kpiCards.map(({ label, a, b, subA, subB, Icon }) => {
                const total = Math.max(1, a + b);
                const aShare = a + b === 0 ? 50 : Math.round((a / total) * 100);
                const bShare = 100 - aShare;
                return (
                  <div
                    key={label}
                    className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
                      <span className="truncate">{label}</span>
                      <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </div>

                    <div className="flex items-end justify-between gap-2 font-mono-tabular">
                      <div className="min-w-0">
                        <p
                          className="text-[10px] font-bold text-sky-700 truncate max-w-[105px]"
                          title={snapshotA.label}
                        >
                          {snapshotA.label}
                        </p>
                        <p className="text-xl font-extrabold text-slate-950 leading-tight">{a}</p>
                        {subA && <p className="text-[10px] text-slate-500">{subA}</p>}
                      </div>
                      <div className="text-right min-w-0">
                        <p
                          className="text-[10px] font-bold text-pink-700 truncate max-w-[105px]"
                          title={snapshotB.label}
                        >
                          {snapshotB.label}
                        </p>
                        <p className="text-xl font-extrabold text-slate-950 leading-tight">{b}</p>
                        {subB && <p className="text-[10px] text-slate-500">{subB}</p>}
                      </div>
                    </div>

                    <div className="h-2 w-full rounded-full overflow-hidden flex bg-slate-100">
                      <div
                        style={{ width: `${aShare}%`, backgroundColor: COLOR_A }}
                        className="h-full transition-all duration-300"
                      />
                      <div
                        style={{ width: `${bShare}%`, backgroundColor: COLOR_B }}
                        className="h-full transition-all duration-300"
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-500">
                      <span>{formatDelta(a, b)}</span>
                      <span>
                        {aShare}% / {bShare}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Two Visual Graphs Side by Side */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Dual-Color Grouped Vertical Bar Chart */}
              <div className="lg:col-span-7 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-sky-600" />
                    <span>Workflow &amp; Activity Comparison</span>
                  </h3>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                    <span className="inline-flex items-center gap-1.5 text-sky-800">
                      <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: COLOR_A }} />
                      <span>{snapshotA.label}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-pink-800">
                      <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: COLOR_B }} />
                      <span>{snapshotB.label}</span>
                    </span>
                  </div>
                </div>

                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox="0 0 540 220"
                    className="w-full h-auto min-w-[360px] select-none"
                    role="img"
                    aria-label="Comparison grouped bar graph"
                  >
                    {[0, 1, 2, 3, 4].map((step) => {
                      const frac = step / 4;
                      const y = 24 + 150 * (1 - frac);
                      const tick = Math.round(nicePipelineMax * frac);
                      return (
                        <g key={step}>
                          <line
                            x1={34}
                            x2={526}
                            y1={y}
                            y2={y}
                            stroke={step === 0 ? '#CBD5E1' : '#E2E8F0'}
                            strokeWidth={step === 0 ? 1.2 : 1}
                            strokeDasharray={step === 0 ? undefined : '3 3'}
                          />
                          <text
                            x={28}
                            y={y + 3.5}
                            textAnchor="end"
                            fontSize="9.5"
                            fill="#64748B"
                            className="font-mono-tabular"
                          >
                            {tick}
                          </text>
                        </g>
                      );
                    })}

                    {pipelineBars.map((item, idx) => {
                      const slotW = (526 - 34) / pipelineBars.length;
                      const centerX = 34 + idx * slotW + slotW / 2;
                      const barW = 19;
                      const gap = 4;
                      const hA = item.a > 0 ? Math.max(4, (item.a / nicePipelineMax) * 150) : 0;
                      const hB = item.b > 0 ? Math.max(4, (item.b / nicePipelineMax) * 150) : 0;
                      const yA = 24 + 150 - hA;
                      const yB = 24 + 150 - hB;

                      return (
                        <g key={item.label}>
                          <rect
                            x={centerX - barW - gap / 2}
                            y={yA}
                            width={barW}
                            height={hA}
                            rx={4}
                            fill={COLOR_A}
                          >
                            <title>{`${snapshotA.label} — ${item.label}: ${item.a}`}</title>
                          </rect>
                          {item.a > 0 && (
                            <text
                              x={centerX - barW / 2 - gap / 2}
                              y={Math.max(13, yA - 5)}
                              textAnchor="middle"
                              fontSize="9.5"
                              fontWeight="700"
                              fill="#0369A1"
                              className="font-mono-tabular"
                            >
                              {item.a}
                            </text>
                          )}

                          <rect
                            x={centerX + gap / 2}
                            y={yB}
                            width={barW}
                            height={hB}
                            rx={4}
                            fill={COLOR_B}
                          >
                            <title>{`${snapshotB.label} — ${item.label}: ${item.b}`}</title>
                          </rect>
                          {item.b > 0 && (
                            <text
                              x={centerX + barW / 2 + gap / 2}
                              y={Math.max(13, yB - 5)}
                              textAnchor="middle"
                              fontSize="9.5"
                              fontWeight="700"
                              fill="#BE185D"
                              className="font-mono-tabular"
                            >
                              {item.b}
                            </text>
                          )}

                          <text
                            x={centerX}
                            y={194}
                            textAnchor="middle"
                            fontSize="10"
                            fontWeight="600"
                            fill="#334155"
                          >
                            {item.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              {/* Right: Legal Age Bracket Share Comparison */}
              <div className="lg:col-span-5 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-pink-600" />
                    <span>Applicant Age Track Share (%)</span>
                  </h3>
                  <span className="text-[10.5px] font-mono-tabular text-slate-500">
                    {snapshotA.ageTotal} vs {snapshotB.ageTotal} partners
                  </span>
                </div>

                {snapshotA.ageTotal === 0 && snapshotB.ageTotal === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                    No partner ages recorded in this period yet.
                  </div>
                ) : (
                  <div className="space-y-3 pt-1">
                    {ageBuckets.map((row) => (
                      <div key={row.label} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-slate-800">{row.label}</span>
                          <span className="font-mono-tabular text-slate-600">
                            <strong className="text-sky-700">{row.a}%</strong>
                            <span className="mx-1 text-slate-400">vs</span>
                            <strong className="text-pink-700">{row.b}%</strong>
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              style={{ width: `${row.a}%`, backgroundColor: COLOR_A }}
                              title={`${snapshotA.label}: ${row.rawA} partners (${row.a}%)`}
                              className="h-full rounded-full transition-all duration-300"
                            />
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              style={{ width: `${row.b}%`, backgroundColor: COLOR_B }}
                              title={`${snapshotB.label}: ${row.rawB} partners (${row.b}%)`}
                              className="h-full rounded-full transition-all duration-300"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Encoded Couple Question Head-to-Head Matchup */}
            {questionDimensions.length > 0 && (
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-violet-600 shrink-0" />
                    <div>
                      <h3 className="text-xs font-extrabold text-slate-900">
                        Encoded Couple Answer Matchup ({snapshotA.label} vs {snapshotB.label})
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Pick any encoded question to compare proportional answers between both selections.
                      </p>
                    </div>
                  </div>

                  <select
                    aria-label="Select encoded question to compare"
                    value={selectedQuestionId}
                    onChange={(e) => setSelectedQuestionId(e.target.value as CrosstabDimensionId)}
                    className="no-print px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-900 max-w-xs"
                  >
                    {questionDimensions.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                {questionComparisonRows.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    No encoded responses recorded for this question in the selected period.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    {questionComparisonRows.map((row) => (
                      <div
                        key={row.category}
                        className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5"
                      >
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-bold text-slate-900 truncate" title={row.category}>
                            {row.category}
                          </span>
                          <span
                            className={`font-mono-tabular text-[10.5px] font-bold shrink-0 ${
                              row.diffPct > 0
                                ? 'text-sky-700'
                                : row.diffPct < 0
                                ? 'text-pink-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {row.diffPct === 0
                              ? 'Same %'
                              : row.diffPct > 0
                              ? `+${row.diffPct}pt ${snapshotA.label}`
                              : `+${Math.abs(row.diffPct)}pt ${snapshotB.label}`}
                          </span>
                        </div>

                        <div className="space-y-1 text-[11px] font-mono-tabular">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-24 truncate text-sky-800 font-semibold"
                              title={snapshotA.label}
                            >
                              {snapshotA.label}
                            </span>
                            <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                style={{ width: `${row.pctA}%`, backgroundColor: COLOR_A }}
                                className="h-full rounded-full"
                              />
                            </div>
                            <span className="w-16 text-right font-bold text-slate-800">
                              {row.countA} ({row.pctA}%)
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className="w-24 truncate text-pink-800 font-semibold"
                              title={snapshotB.label}
                            >
                              {snapshotB.label}
                            </span>
                            <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                style={{ width: `${row.pctB}%`, backgroundColor: COLOR_B }}
                                className="h-full rounded-full"
                              />
                            </div>
                            <span className="w-16 text-right font-bold text-slate-800">
                              {row.countB} ({row.pctB}%)
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
