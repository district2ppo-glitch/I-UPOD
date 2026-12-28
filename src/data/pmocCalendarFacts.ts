import { normalizeIloiloLguName } from '../components/IloiloDistrictMap';
import { AlmanacCategory, DAILY_ALMANAC_H1, DailyAlmanacEntry } from './dailyAlmanacH1';
import { DAILY_ALMANAC_H2 } from './dailyAlmanacH2';
import {
  ILOILO_MUNICIPAL_FACTS,
  MunicipalAlmanacFact,
} from './iloiloMunicipalityAlmanac';

export interface CalendarLoveFact {
  id: string;
  mmdd: string;
  category: AlmanacCategory | 'Municipal Celebration';
  title: string;
  fact: string;
  source: string;
  isMunicipalPriority?: boolean;
  municipalityName?: string;
  municipalKind?: MunicipalAlmanacFact['kind'];
}

export interface AlmanacRepositoryPayload {
  version: number;
  updatedAt: string;
  dailyFacts: DailyAlmanacEntry[];
  municipalFacts: MunicipalAlmanacFact[];
}

export const CALENDAR_DATA_SOURCES = [
  'Official Gazette of the Philippines (E.O. 209, RA 10354, RA 11596, Proc. No. 60, RA 8469)',
  'National Historical Commission of the Philippines (NHCP)',
  'National Commission for Culture and the Arts (NCCA)',
  'Commission on Population and Development (CPD / POPCOM · JMC No. 1, s. 2018)',
  'Philippine Statistics Authority (PSA Vital Statistics on Marriages)',
  'Province of Iloilo & Municipal LGU Official Heritage/Fiesta Calendars (43 LGUs)',
] as const;

const ALMANAC_CATEGORIES: AlmanacCategory[] = [
  'Philippine Law',
  'Filipino Love Story',
  'Philippine Heritage',
  'Marriage Statistics',
  'PMOC Counseling',
];

const DAILY_FACTS_TARGET_COUNT = 4;

// Live mutable almanac store hydrated from Supabase (pre-populated with built-in verified dataset)
let liveDailyEntries: DailyAlmanacEntry[] = [...DAILY_ALMANAC_H1, ...DAILY_ALMANAC_H2];
let liveMunicipalFacts: MunicipalAlmanacFact[] = [...ILOILO_MUNICIPAL_FACTS];
let liveUpdatedAt: string = new Date().toISOString();

let dailyGeneralByMmdd = new Map<string, CalendarLoveFact[]>();
let generalFactsByCategory = new Map<AlmanacCategory, CalendarLoveFact[]>();
let municipalByMmddAndKey = new Map<string, CalendarLoveFact[]>();
let municipalByMmdd = new Map<string, CalendarLoveFact[]>();

function rebuildIndexes() {
  const allGeneral: CalendarLoveFact[] = liveDailyEntries.map((entry, idx) => ({
    id: `day-${entry.mmdd}-${idx}`,
    mmdd: entry.mmdd,
    category: entry.category,
    title: entry.title,
    fact: entry.fact,
    source: entry.source,
    isMunicipalPriority: false,
  }));

  const byMmdd = new Map<string, CalendarLoveFact[]>();
  const byCat = new Map<AlmanacCategory, CalendarLoveFact[]>();
  for (const cat of ALMANAC_CATEGORIES) {
    byCat.set(cat, []);
  }

  for (const item of allGeneral) {
    const list = byMmdd.get(item.mmdd) || [];
    list.push(item);
    byMmdd.set(item.mmdd, list);

    if (item.category !== 'Municipal Celebration') {
      const catList = byCat.get(item.category);
      if (catList) catList.push(item);
    }
  }

  const muniByComposite = new Map<string, CalendarLoveFact[]>();
  const muniByDate = new Map<string, CalendarLoveFact[]>();

  for (const m of liveMunicipalFacts) {
    const mapped: CalendarLoveFact = {
      id: m.id,
      mmdd: m.mmdd,
      category: 'Municipal Celebration',
      title: m.title,
      fact: m.fact,
      source: m.source,
      isMunicipalPriority: true,
      municipalityName: m.municipalityName,
      municipalKind: m.kind,
    };

    const composite = `${m.mmdd}|${m.municipalityKey}`;
    const cList = muniByComposite.get(composite) || [];
    cList.push(mapped);
    muniByComposite.set(composite, cList);

    const dList = muniByDate.get(m.mmdd) || [];
    dList.push(mapped);
    muniByDate.set(m.mmdd, dList);
  }

  dailyGeneralByMmdd = byMmdd;
  generalFactsByCategory = byCat;
  municipalByMmddAndKey = muniByComposite;
  municipalByMmdd = muniByDate;
}

// Build initial indexes from bundled verified dataset immediately on module load
rebuildIndexes();

export function getDefaultAlmanacRepository(): AlmanacRepositoryPayload {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    dailyFacts: [...DAILY_ALMANAC_H1, ...DAILY_ALMANAC_H2],
    municipalFacts: [...ILOILO_MUNICIPAL_FACTS],
  };
}

export function getCurrentAlmanacRepository(): AlmanacRepositoryPayload {
  return {
    version: 1,
    updatedAt: liveUpdatedAt,
    dailyFacts: [...liveDailyEntries],
    municipalFacts: [...liveMunicipalFacts],
  };
}

export function hydrateAlmanacRepository(payload: Partial<AlmanacRepositoryPayload> | null | undefined) {
  if (!payload) return;
  if (Array.isArray(payload.dailyFacts) && payload.dailyFacts.length > 0) {
    liveDailyEntries = payload.dailyFacts.map((d) => ({
      mmdd: String(d.mmdd || '01-01'),
      category: ALMANAC_CATEGORIES.includes(d.category) ? d.category : 'PMOC Counseling',
      title: String(d.title || ''),
      fact: String(d.fact || ''),
      source: String(d.source || ''),
    }));
  }
  if (Array.isArray(payload.municipalFacts) && payload.municipalFacts.length > 0) {
    liveMunicipalFacts = payload.municipalFacts.map((m, idx) => ({
      id: m.id || `muni-${m.municipalityKey || 'lgu'}-${m.mmdd}-${idx}`,
      municipalityKey: m.municipalityKey || normalizeIloiloLguName(m.municipalityName || ''),
      municipalityName: String(m.municipalityName || ''),
      district: String(m.district || 'Province of Iloilo'),
      mmdd: String(m.mmdd || '01-01'),
      kind: m.kind || 'Fiesta',
      title: String(m.title || ''),
      fact: String(m.fact || ''),
      source: String(m.source || ''),
    }));
  }
  if (payload.updatedAt) {
    liveUpdatedAt = payload.updatedAt;
  }
  rebuildIndexes();
}

export function formatIsoDateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMmdd(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${m}-${d}`;
}

// Deterministic per-municipality PRNG shuffle so multiple facts on the same date
// appear in a distinct randomized order per municipality (while keeping priority municipal facts on top)
function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicShuffle<T>(items: T[], seedKey: string): T[] {
  if (items.length <= 1) return [...items];
  const arr = [...items];
  let state = hashSeed(seedKey) || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const j = (state >>> 0) % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Composes a balanced multi-category daily briefing (at least DAILY_FACTS_TARGET_COUNT distinct facts)
 * for any MM-DD date: starts with all exact-date facts, then fills unrepresented categories
 * deterministically from the 366-day verified library so every single day offers rich almanac content.
 */
function buildEnrichedGeneralFactsForMmdd(
  mmdd: string,
  seedBase: string
): CalendarLoveFact[] {
  const exactFacts = dailyGeneralByMmdd.get(mmdd) || [];
  const chosen: CalendarLoveFact[] = [...exactFacts];
  const usedIds = new Set(chosen.map((f) => f.id));
  const usedTitles = new Set(chosen.map((f) => f.title.toLowerCase()));
  const representedCategories = new Set<string>(chosen.map((f) => f.category));

  if (chosen.length >= DAILY_FACTS_TARGET_COUNT) {
    return deterministicShuffle(chosen, `${seedBase}|gen`);
  }

  const missingCategories = deterministicShuffle(
    ALMANAC_CATEGORIES.filter((cat) => !representedCategories.has(cat)),
    `${seedBase}|cats`
  );

  const candidateCategoryOrder: AlmanacCategory[] = [
    ...missingCategories,
    ...deterministicShuffle(ALMANAC_CATEGORIES, `${seedBase}|cats-extra`),
  ];

  const baseHash = hashSeed(`${mmdd}|almanac-enrich`);

  for (
    let step = 0;
    step < candidateCategoryOrder.length && chosen.length < DAILY_FACTS_TARGET_COUNT;
    step++
  ) {
    const cat = candidateCategoryOrder[step];
    const pool = generalFactsByCategory.get(cat) || [];
    if (pool.length === 0) continue;

    const startIdx = (baseHash + step * 37) % pool.length;
    for (let probe = 0; probe < pool.length; probe++) {
      const candidate = pool[(startIdx + probe) % pool.length];
      const titleKey = candidate.title.toLowerCase();
      if (!usedIds.has(candidate.id) && !usedTitles.has(titleKey)) {
        usedIds.add(candidate.id);
        usedTitles.add(titleKey);
        chosen.push({
          ...candidate,
          id: `${candidate.id}-for-${mmdd}`,
        });
        break;
      }
    }
  }

  const exactCount = exactFacts.length;
  const featured = deterministicShuffle(chosen.slice(0, exactCount), `${seedBase}|exact`);
  const complementary = deterministicShuffle(chosen.slice(exactCount), `${seedBase}|comp`);
  return [...featured, ...complementary];
}

export interface FactResolutionOptions {
  municipalityName?: string | null;
  mode?: 'exclusive' | 'priority_all';
  salt?: number;
}

export function getFactsForDateAndMunicipality(
  date: Date,
  options: FactResolutionOptions = {}
): CalendarLoveFact[] {
  const mmdd = getMmdd(date);
  const { municipalityName, mode = 'priority_all', salt = 0 } = options;
  const normMuni = municipalityName ? normalizeIloiloLguName(municipalityName) : '';
  const seedBase = `${mmdd}|${normMuni || 'province'}|${salt}`;

  const enrichedGeneral = buildEnrichedGeneralFactsForMmdd(mmdd, seedBase);

  if (normMuni) {
    const muniFacts = municipalByMmddAndKey.get(`${mmdd}|${normMuni}`) || [];
    const shuffledMuni = deterministicShuffle(muniFacts, `${seedBase}|muni`);

    if (shuffledMuni.length > 0) {
      if (mode === 'exclusive') {
        return shuffledMuni;
      }
      return [...shuffledMuni, ...enrichedGeneral];
    }

    return enrichedGeneral;
  }

  const allMuniOnDate = municipalByMmdd.get(mmdd) || [];
  if (allMuniOnDate.length > 0) {
    const shuffledAllMuni = deterministicShuffle(allMuniOnDate, `${seedBase}|allmuni`);
    return [...shuffledAllMuni, ...enrichedGeneral];
  }

  return enrichedGeneral;
}

export function getMunicipalFactsForDate(
  date: Date,
  municipalityName?: string | null
): CalendarLoveFact[] {
  const mmdd = getMmdd(date);
  if (municipalityName) {
    const key = normalizeIloiloLguName(municipalityName);
    return municipalByMmddAndKey.get(`${mmdd}|${key}`) || [];
  }
  return municipalByMmdd.get(mmdd) || [];
}

export function getGeneralFactCountForDate(date: Date): number {
  const mmdd = getMmdd(date);
  const exactCount = (dailyGeneralByMmdd.get(mmdd) || []).length;
  return Math.max(DAILY_FACTS_TARGET_COUNT, exactCount);
}

export function getFactsForCalendarDate(
  date: Date,
  municipalityName?: string | null
): CalendarLoveFact[] {
  return getFactsForDateAndMunicipality(date, {
    municipalityName,
    mode: 'priority_all',
  });
}

export function getMunicipalFactsInMonth(
  monthOneBased: number,
  municipalityName?: string | null
): MunicipalAlmanacFact[] {
  const mm = String(monthOneBased).padStart(2, '0');
  const norm = municipalityName ? normalizeIloiloLguName(municipalityName) : '';
  return liveMunicipalFacts
    .filter((m) => {
      if (!m.mmdd.startsWith(`${mm}-`)) return false;
      if (norm && m.municipalityKey !== norm) return false;
      return true;
    })
    .sort((a, b) => a.mmdd.localeCompare(b.mmdd));
}
