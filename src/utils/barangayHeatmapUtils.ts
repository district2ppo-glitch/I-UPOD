import { CoupleRecord, CrossLguResidentReferral, FormQuestionField } from '../types';
import { normalizeLguKey, StructuredAddressMeta } from '../data/phAddressData';
import { getActivePmoCertificate, getPmoCertifiedDateIso } from './dashboardPrivacyUtils';
import { getFieldStage } from './pmocUtils';

export interface BarangayPolygon {
  psgc: string;
  name: string;
  labelX: number;
  labelY: number;
  path: string;
}

export interface MunicipalityBarangayMapData {
  psgc: string;
  name: string;
  district: string;
  viewBox: string;
  /** Exact 1:1 municipal outer boundary path (barangay-union for standard LGUs; full PSA outline for Forest Reserve LGUs) */
  municipalPath?: string;
  hasForestReserve?: boolean;
  forestReserveLabel?: string;
  coverageRatio?: number;
  barangays: BarangayPolygon[];
}

export type BarangayHeatCountMode = 'partners' | 'couples';

export interface BarangayHeatStat {
  psgc: string;
  name: string;
  grooms: number;
  brides: number;
  partners: number;
  uniqueCouples: number;
}

export interface MunicipalityBarangayHeatmapResult {
  byPsgc: Record<string, BarangayHeatStat>;
  ranking: BarangayHeatStat[];
  availableYears: number[];
  totalFinishedCouples: number;
  totalLocalPartners: number;
  totalLocalUniqueCouples: number;
  outsidePartners: number;
  outsideUniqueCouples: number;
  outsideBreakdown: Array<{ label: string; count: number }>;
  unmappedLocalPartners: number;
  activeBarangaysCount: number;
  maxPartners: number;
  maxUniqueCouples: number;
  availableApprovedCrossLguCount: number;
  includedCrossLguCount: number;
}

export interface ChoroplethSwatch {
  fill: string;
  hoverFill: string;
  stroke: string;
  textColor: string;
  tier: number;
}

export const COOL_CHOROPLETH_LEGEND = [
  { label: '0', fill: '#f1f5f9', border: '#cbd5e1' },
  { label: 'Low', fill: '#e0f2fe', border: '#7dd3fc' },
  { label: 'Mod', fill: '#7dd3fc', border: '#0284c7' },
  { label: 'Mid', fill: '#38bdf8', border: '#0369a1' },
  { label: 'High', fill: '#0d9488', border: '#115e59' },
  { label: 'Peak', fill: '#0f3a60', border: '#082f49' },
] as const;

export function getCoolChoroplethSwatch(count: number, maxCount: number): ChoroplethSwatch {
  if (count <= 0 || maxCount <= 0) {
    return {
      fill: '#f1f5f9',
      hoverFill: '#e2e8f0',
      stroke: '#94a3b8',
      textColor: '#334155',
      tier: 0,
    };
  }
  const ratio = count / maxCount;
  if (ratio <= 0.2) {
    return {
      fill: '#e0f2fe',
      hoverFill: '#bae6fd',
      stroke: '#38bdf8',
      textColor: '#0c4a6e',
      tier: 1,
    };
  }
  if (ratio <= 0.4) {
    return {
      fill: '#7dd3fc',
      hoverFill: '#38bdf8',
      stroke: '#0284c7',
      textColor: '#0c4a6e',
      tier: 2,
    };
  }
  if (ratio <= 0.6) {
    return {
      fill: '#38bdf8',
      hoverFill: '#0ea5e9',
      stroke: '#0369a1',
      textColor: '#082f49',
      tier: 3,
    };
  }
  if (ratio <= 0.8) {
    return {
      fill: '#0d9488',
      hoverFill: '#0f766e',
      stroke: '#115e59',
      textColor: '#ffffff',
      tier: 4,
    };
  }
  return {
    fill: '#0f3a60',
    hoverFill: '#0a2742',
    stroke: '#082f49',
    textColor: '#ffffff',
    tier: 5,
  };
}

const mapDataCache = new Map<string, MunicipalityBarangayMapData>();
const inflightMapLoads = new Map<string, Promise<MunicipalityBarangayMapData | null>>();

export function getCachedMunicipalityBarangayMap(
  psgc: string
): MunicipalityBarangayMapData | null {
  return mapDataCache.get(psgc) || null;
}

export async function loadMunicipalityBarangayMap(
  psgc: string
): Promise<MunicipalityBarangayMapData | null> {
  const cleanPsgc = String(psgc || '').trim();
  if (!cleanPsgc) return null;
  const cached = mapDataCache.get(cleanPsgc);
  if (cached) return cached;

  const existing = inflightMapLoads.get(cleanPsgc);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const res = await fetch(
        `/maps/barangays/${encodeURIComponent(cleanPsgc)}.json?v=20261231-reconciled`
      );
      if (!res.ok) return null;
      const data = (await res.json()) as MunicipalityBarangayMapData;
      if (!data || !Array.isArray(data.barangays)) return null;
      mapDataCache.set(cleanPsgc, data);
      return data;
    } catch {
      return null;
    } finally {
      inflightMapLoads.delete(cleanPsgc);
    }
  })();

  inflightMapLoads.set(cleanPsgc, promise);
  return promise;
}

export function normalizeBarangayKey(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^(brgy\.?|bgy\.?|barangay)\s+/i, '')
    .replace(/\bpob\.?\b/g, 'poblacion')
    .replace(/\bsta\.?\b/g, 'santa')
    .replace(/\bsto\.?\b/g, 'santo')
    .replace(/\b(zone|dist\.?|district)\s*/g, 'zone ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function getCoupleFinishedCertificateInfo(couple: CoupleRecord): {
  isFinished: boolean;
  completedYear: number | null;
  completedMonth: string | null;
  latestPrintedAt: string | null;
} {
  // Match Dashboard strictly: include every confirmed couple with an active (non-revoked) PMO Certificate
  const pmoCert = getActivePmoCertificate(couple);
  if (!pmoCert) {
    return { isFinished: false, completedYear: null, completedMonth: null, latestPrintedAt: null };
  }

  const refIso = getPmoCertifiedDateIso(couple) || pmoCert.printedAt || pmoCert.issuedAt || couple.createdAt;
  const parsed = refIso ? new Date(refIso) : null;
  const validDate = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
  const completedYear = validDate ? validDate.getFullYear() : null;
  const completedMonth = validDate ? String(validDate.getMonth() + 1).padStart(2, '0') : null;

  return {
    isFinished: true,
    completedYear,
    completedMonth,
    latestPrintedAt: refIso || null,
  };
}

function getCurrentAddressFieldIds(fields: FormQuestionField[]): string[] {
  const part1Addresses = fields.filter(
    (f) =>
      getFieldStage(f) === 'part1_pre_intake' &&
      (f.type === 'address_ph_foreign' || /\baddress\b|\bresidence\b/i.test(f.label || ''))
  );
  return [...part1Addresses]
    .sort((a, b) => {
      const score = (f: FormQuestionField) => {
        const lbl = (f.label || '').toLowerCase();
        if (lbl.includes('current') || lbl.includes('residential') || lbl.includes('present')) {
          return 0;
        }
        if (lbl.includes('planned') || lbl.includes('after marriage') || lbl.includes('future')) {
          return 3;
        }
        if (f.type === 'address_ph_foreign') return 1;
        return 2;
      };
      return score(a) - score(b);
    })
    .map((f) => f.id);
}

type ExtractedAddressResult =
  | { kind: 'local'; barangay: string }
  | { kind: 'outside'; label: string }
  | { kind: 'unknown' };

function extractPartnerAddress(
  answers: Record<string, any> | undefined,
  addressFieldIds: string[],
  targetMuniKey: string,
  knownBarangayKeys: Set<string>
): ExtractedAddressResult {
  if (!answers || typeof answers !== 'object') return { kind: 'unknown' };

  const metaBag =
    answers.__addressMeta && typeof answers.__addressMeta === 'object'
      ? (answers.__addressMeta as Record<string, StructuredAddressMeta | null>)
      : {};

  // 1. Prefer structured __addressMeta on prioritized current-address fields
  const candidateIds = [
    ...addressFieldIds,
    ...Object.keys(metaBag).filter((id) => !addressFieldIds.includes(id)),
  ];

  for (const fid of candidateIds) {
    const meta = metaBag[fid];
    if (!meta || typeof meta !== 'object') continue;
    if (meta.locationKind === 'iloilo_muni') {
      const metaMuniKey = normalizeLguKey(meta.municipality);
      if (metaMuniKey && metaMuniKey === targetMuniKey) {
        if (meta.barangay && meta.barangay.trim()) {
          return { kind: 'local', barangay: meta.barangay.trim() };
        }
        return { kind: 'unknown' };
      }
      if (meta.municipality && meta.municipality.trim()) {
        return { kind: 'outside', label: meta.municipality.trim() };
      }
    }
    if (meta.locationKind === 'iloilo_city') {
      return { kind: 'outside', label: 'Iloilo City' };
    }
    if (meta.locationKind === 'other_ph') {
      return {
        kind: 'outside',
        label: meta.provinceOrCity?.trim() || 'Other PH Province',
      };
    }
    if (meta.locationKind === 'foreign' || meta.residency === 'foreign') {
      return {
        kind: 'outside',
        label: meta.foreignAddress?.trim() || 'Abroad / Foreign',
      };
    }
  }

  // 2. Fallback: parse raw string or object current address (e.g., "Brgy. Poblacion, Leganes, Iloilo")
  for (const fid of addressFieldIds) {
    const raw = answers[fid];
    if (raw && typeof raw === 'object') {
      const objMuni = typeof raw.municipality === 'string' ? raw.municipality.trim() : '';
      const objBrgy = typeof raw.barangay === 'string' ? raw.barangay.trim() : '';
      if (objMuni && normalizeLguKey(objMuni) === targetMuniKey) {
        if (objBrgy) return { kind: 'local', barangay: objBrgy };
        continue;
      }
      if (objMuni) {
        return { kind: 'outside', label: objMuni };
      }
      if (typeof raw.province === 'string' && raw.province.trim()) {
        return { kind: 'outside', label: raw.province.trim() };
      }
      if (typeof raw.country === 'string' && raw.country.trim()) {
        return { kind: 'outside', label: raw.country.trim() };
      }
      continue;
    }
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const text = raw.trim();
    const parts = text
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);

    if (parts.length >= 2) {
      const hasTargetMuni = parts.some((p) => normalizeLguKey(p) === targetMuniKey);
      if (hasTargetMuni) {
        // Pick first segment that matches a known barangay or precedes the municipality
        for (const p of parts) {
          if (normalizeLguKey(p) === targetMuniKey) break;
          const cleanedKey = normalizeBarangayKey(p);
          if (cleanedKey && knownBarangayKeys.has(cleanedKey)) {
            return { kind: 'local', barangay: p };
          }
        }
        return { kind: 'local', barangay: parts[0] };
      }
      // Explicitly mentions another Iloilo city / province / country
      if (/iloilo city/i.test(text)) {
        return { kind: 'outside', label: 'Iloilo City' };
      }
      return { kind: 'outside', label: parts[parts.length - 1] || 'Outside LGU' };
    }

    // Single token: check if it matches a known barangay directly
    const singleKey = normalizeBarangayKey(text);
    if (singleKey && knownBarangayKeys.has(singleKey)) {
      return { kind: 'local', barangay: text };
    }
  }

  return { kind: 'unknown' };
}

function matchBarangayPolygon(
  rawBarangay: string,
  barangayByNormKey: Map<string, BarangayPolygon>,
  barangays: BarangayPolygon[]
): BarangayPolygon | null {
  const key = normalizeBarangayKey(rawBarangay);
  if (!key) return null;

  const exact = barangayByNormKey.get(key);
  if (exact) return exact;

  // Compact alphanumeric fallback (handles spacing/punctuation differences e.g., "San Jose" vs "Sanjose")
  const compact = key.replace(/\s+/g, '');
  for (const b of barangays) {
    const bKey = normalizeBarangayKey(b.name);
    if (bKey.replace(/\s+/g, '') === compact) return b;
  }

  // Containment fallback for parenthetical PSA variants like "Poblacion (Iloilo)" or "Poblacion Zone 1"
  for (const b of barangays) {
    const bKey = normalizeBarangayKey(b.name);
    if (
      bKey &&
      (bKey.startsWith(`${key} `) ||
        key.startsWith(`${bKey} `) ||
        bKey.includes(key) ||
        key.includes(bKey))
    ) {
      if (Math.min(bKey.length, key.length) >= 4) {
        return b;
      }
    }
  }

  return null;
}

export function computeMunicipalityBarangayHeatmap(params: {
  couples: CoupleRecord[];
  formFields: FormQuestionField[];
  municipalityId?: string | null;
  municipalityName: string;
  barangays: BarangayPolygon[];
  selectedYear: 'all' | number;
  selectedMonth?: 'all' | string;
  approvedCrossLguReferrals?: CrossLguResidentReferral[];
  includeApprovedCrossLgu?: boolean;
}): MunicipalityBarangayHeatmapResult {
  const {
    couples,
    formFields,
    municipalityId,
    municipalityName,
    barangays,
    selectedYear,
    selectedMonth = 'all',
    approvedCrossLguReferrals = [],
    includeApprovedCrossLgu = false,
  } = params;
  const targetMuniKey = normalizeLguKey(municipalityName);
  const addressFieldIds = getCurrentAddressFieldIds(formFields);

  const barangayByNormKey = new Map<string, BarangayPolygon>();
  const knownBarangayKeys = new Set<string>();
  const byPsgc: Record<string, BarangayHeatStat> = {};

  for (const b of barangays) {
    const norm = normalizeBarangayKey(b.name);
    if (norm) {
      barangayByNormKey.set(norm, b);
      knownBarangayKeys.add(norm);
    }
    byPsgc[b.psgc] = {
      psgc: b.psgc,
      name: b.name,
      grooms: 0,
      brides: 0,
      partners: 0,
      uniqueCouples: 0,
    };
  }

  // Filter to this municipality's PMO-certified couples (matching Dashboard KPI totals 1:1)
  const yearSet = new Set<number>();
  const eligibleCouples: Array<{
    couple: CoupleRecord;
    year: number | null;
    month: string | null;
  }> = [];

  for (const cp of couples) {
    if (municipalityId && cp.municipalityId !== municipalityId) continue;
    const info = getCoupleFinishedCertificateInfo(cp);
    if (!info.isFinished) continue;
    if (info.completedYear) yearSet.add(info.completedYear);
    eligibleCouples.push({
      couple: cp,
      year: info.completedYear,
      month: info.completedMonth,
    });
  }

  // Match approved Cross-LGU residents whose home address is this municipality
  const eligibleApprovedReferrals: Array<{
    referral: CrossLguResidentReferral;
    year: number | null;
    month: string | null;
  }> = [];

  for (const ref of approvedCrossLguReferrals) {
    if (ref.decisionStatus !== 'approved') continue;
    const matchesMuni = municipalityId
      ? ref.homeMunicipalityId === municipalityId ||
        (Boolean(targetMuniKey) && normalizeLguKey(ref.homeMunicipalityName) === targetMuniKey)
      : Boolean(targetMuniKey) && normalizeLguKey(ref.homeMunicipalityName) === targetMuniKey;
    if (!matchesMuni) continue;

    const refIso =
      ref.completedAt || (ref.sessionDate ? `${ref.sessionDate}T12:00:00+08:00` : null);
    const parsed = refIso ? new Date(refIso) : null;
    const validDate = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
    const year = validDate ? validDate.getFullYear() : null;
    const month = validDate ? String(validDate.getMonth() + 1).padStart(2, '0') : null;
    if (year) yearSet.add(year);
    eligibleApprovedReferrals.push({ referral: ref, year, month });
  }

  const availableYears = Array.from(yearSet).sort((a, b) => b - a);
  const filteredCouples = eligibleCouples.filter((item) => {
    if (selectedYear !== 'all' && item.year !== selectedYear) return false;
    if (selectedMonth !== 'all' && item.month !== selectedMonth) return false;
    return true;
  });

  const periodApprovedReferrals = eligibleApprovedReferrals
    .filter((item) => {
      if (selectedYear !== 'all' && item.year !== selectedYear) return false;
      if (selectedMonth !== 'all' && item.month !== selectedMonth) return false;
      return true;
    })
    .map((item) => item.referral);

  let totalLocalPartners = 0;
  let totalLocalUniqueCouples = 0;
  let outsidePartners = 0;
  let outsideUniqueCouples = 0;
  let unmappedLocalPartners = 0;
  const outsideMap = new Map<string, number>();

  for (const { couple } of filteredCouples) {
    const gAddr = extractPartnerAddress(
      couple.intake?.groomAnswers,
      addressFieldIds,
      targetMuniKey,
      knownBarangayKeys
    );
    const bAddr = extractPartnerAddress(
      couple.intake?.brideAnswers,
      addressFieldIds,
      targetMuniKey,
      knownBarangayKeys
    );

    const coupleLocalPsgcs = new Set<string>();
    let coupleHadOutside = false;

    const recordPartner = (addr: ExtractedAddressResult, who: 'groom' | 'bride') => {
      if (addr.kind === 'local') {
        const matched = matchBarangayPolygon(addr.barangay, barangayByNormKey, barangays);
        if (matched) {
          const stat = byPsgc[matched.psgc];
          if (who === 'groom') stat.grooms += 1;
          else stat.brides += 1;
          stat.partners += 1;
          totalLocalPartners += 1;
          coupleLocalPsgcs.add(matched.psgc);
        } else {
          unmappedLocalPartners += 1;
        }
      } else if (addr.kind === 'outside') {
        outsidePartners += 1;
        coupleHadOutside = true;
        outsideMap.set(addr.label, (outsideMap.get(addr.label) || 0) + 1);
      }
    };

    recordPartner(gAddr, 'groom');
    recordPartner(bAddr, 'bride');

    if (coupleLocalPsgcs.size > 0) {
      totalLocalUniqueCouples += 1;
      for (const psgc of coupleLocalPsgcs) {
        byPsgc[psgc].uniqueCouples += 1;
      }
    }
    if (coupleHadOutside) {
      outsideUniqueCouples += 1;
    }
  }

  let includedCrossLguCount = 0;
  if (includeApprovedCrossLgu && periodApprovedReferrals.length > 0) {
    const byCoupleId = new Map<string, CrossLguResidentReferral[]>();
    for (const ref of periodApprovedReferrals) {
      const list = byCoupleId.get(ref.coupleId) || [];
      list.push(ref);
      byCoupleId.set(ref.coupleId, list);
    }

    for (const refs of byCoupleId.values()) {
      const coupleCrossPsgcs = new Set<string>();
      for (const ref of refs) {
        includedCrossLguCount += 1;
        const matched = ref.residentBarangay
          ? matchBarangayPolygon(ref.residentBarangay, barangayByNormKey, barangays)
          : null;
        if (matched) {
          const stat = byPsgc[matched.psgc];
          if (ref.partnerRole === 'groom') stat.grooms += 1;
          else stat.brides += 1;
          stat.partners += 1;
          totalLocalPartners += 1;
          coupleCrossPsgcs.add(matched.psgc);
        } else {
          unmappedLocalPartners += 1;
        }
      }
      if (coupleCrossPsgcs.size > 0) {
        totalLocalUniqueCouples += 1;
        for (const psgc of coupleCrossPsgcs) {
          byPsgc[psgc].uniqueCouples += 1;
        }
      }
    }
  }

  let maxPartners = 0;
  let maxUniqueCouples = 0;
  let activeBarangaysCount = 0;
  const statsArr = Object.values(byPsgc);
  for (const s of statsArr) {
    if (s.partners > maxPartners) maxPartners = s.partners;
    if (s.uniqueCouples > maxUniqueCouples) maxUniqueCouples = s.uniqueCouples;
    if (s.partners > 0) activeBarangaysCount += 1;
  }

  const ranking = [...statsArr].sort((a, b) => {
    if (b.partners !== a.partners) return b.partners - a.partners;
    if (b.uniqueCouples !== a.uniqueCouples) return b.uniqueCouples - a.uniqueCouples;
    return a.name.localeCompare(b.name);
  });

  const outsideBreakdown = Array.from(outsideMap.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);

  return {
    byPsgc,
    ranking,
    availableYears,
    totalFinishedCouples: filteredCouples.length,
    totalLocalPartners,
    totalLocalUniqueCouples,
    outsidePartners,
    outsideUniqueCouples,
    outsideBreakdown,
    unmappedLocalPartners,
    activeBarangaysCount,
    maxPartners,
    maxUniqueCouples,
    availableApprovedCrossLguCount: periodApprovedReferrals.length,
    includedCrossLguCount,
  };
}
