import { normalizeIloiloLguName } from '../components/IloiloDistrictMap';
import { AlmanacCategory, DAILY_ALMANAC_H1 } from './dailyAlmanacH1';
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

export const CALENDAR_DATA_SOURCES = [
  'Official Gazette of the Philippines (E.O. 209, RA 10354, RA 11596, Proc. No. 60, RA 8469)',
  'National Historical Commission of the Philippines (NHCP)',
  'National Commission for Culture and the Arts (NCCA)',
  'Commission on Population and Development (CPD / POPCOM · JMC No. 1, s. 2018)',
  'Philippine Statistics Authority (PSA Vital Statistics on Marriages)',
  'Province of Iloilo & Municipal LGU Official Heritage/Fiesta Calendars (43 LGUs)',
] as const;

const ALL_DAILY_GENERAL_FACTS: CalendarLoveFact[] = [
  ...DAILY_ALMANAC_H1,
  ...DAILY_ALMANAC_H2,
].map((entry, idx) => ({
  id: `day-${entry.mmdd}-${idx}`,
  mmdd: entry.mmdd,
  category: entry.category,
  title: entry.title,
  fact: entry.fact,
  source: entry.source,
  isMunicipalPriority: false,
}));

const DAILY_GENERAL_BY_MMDD = (() => {
  const map = new Map<string, CalendarLoveFact[]>();
  for (const item of ALL_DAILY_GENERAL_FACTS) {
    const list = map.get(item.mmdd) || [];
    list.push(item);
    map.set(item.mmdd, list);
  }
  return map;
})();

const MUNICIPAL_BY_MMDD_AND_KEY = (() => {
  const map = new Map<string, CalendarLoveFact[]>();
  for (const m of ILOILO_MUNICIPAL_FACTS) {
    const composite = `${m.mmdd}|${m.municipalityKey}`;
    const list = map.get(composite) || [];
    list.push({
      id: m.id,
      mmdd: m.mmdd,
      category: 'Municipal Celebration',
      title: m.title,
      fact: m.fact,
      source: m.source,
      isMunicipalPriority: true,
      municipalityName: m.municipalityName,
      municipalKind: m.kind,
    });
    map.set(composite, list);
  }
  return map;
})();

const MUNICIPAL_BY_MMDD = (() => {
  const map = new Map<string, CalendarLoveFact[]>();
  for (const m of ILOILO_MUNICIPAL_FACTS) {
    const list = map.get(m.mmdd) || [];
    list.push({
      id: m.id,
      mmdd: m.mmdd,
      category: 'Municipal Celebration',
      title: m.title,
      fact: m.fact,
      source: m.source,
      isMunicipalPriority: true,
      municipalityName: m.municipalityName,
      municipalKind: m.kind,
    });
    map.set(m.mmdd, list);
  }
  return map;
})();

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

export interface FactResolutionOptions {
  municipalityName?: string | null;
  /**
   * 'exclusive': When the concerned municipality has municipal facts on that date,
   *              display ONLY its municipal facts instead of usual daily facts.
   * 'priority_all': Always show municipal priority facts first followed by daily facts
   *                 (used in Super Admin Facts & Almanac inspector so all facts remain visible).
   */
  mode?: 'exclusive' | 'priority_all';
  /**
   * Optional extra salt (e.g., manual reshuffle preview in Super Admin tab)
   */
  salt?: number;
}

export function getFactsForDateAndMunicipality(
  date: Date,
  options: FactResolutionOptions = {}
): CalendarLoveFact[] {
  const mmdd = getMmdd(date);
  const { municipalityName, mode = 'exclusive', salt = 0 } = options;
  const normMuni = municipalityName ? normalizeIloiloLguName(municipalityName) : '';
  const seedBase = `${mmdd}|${normMuni || 'province'}|${salt}`;

  const generalFacts = DAILY_GENERAL_BY_MMDD.get(mmdd) || [];

  if (normMuni) {
    const muniFacts = MUNICIPAL_BY_MMDD_AND_KEY.get(`${mmdd}|${normMuni}`) || [];
    const shuffledMuni = deterministicShuffle(muniFacts, `${seedBase}|muni`);
    const shuffledGeneral = deterministicShuffle(generalFacts, `${seedBase}|gen`);

    if (shuffledMuni.length > 0) {
      if (mode === 'exclusive') {
        // Show strictly the municipal celebration facts instead of other usual facts
        return shuffledMuni;
      }
      // Priority municipal facts first, then per-municipality randomized general facts
      return [...shuffledMuni, ...shuffledGeneral];
    }

    return shuffledGeneral;
  }

  // Province-wide / All Municipalities scope
  if (mode === 'priority_all') {
    const allMuniOnDate = MUNICIPAL_BY_MMDD.get(mmdd) || [];
    const shuffledAllMuni = deterministicShuffle(allMuniOnDate, `${seedBase}|allmuni`);
    const shuffledGeneral = deterministicShuffle(generalFacts, `${seedBase}|gen`);
    return [...shuffledAllMuni, ...shuffledGeneral];
  }

  return deterministicShuffle(generalFacts, `${seedBase}|gen`);
}

export function getMunicipalFactsForDate(
  date: Date,
  municipalityName?: string | null
): CalendarLoveFact[] {
  const mmdd = getMmdd(date);
  if (municipalityName) {
    const key = normalizeIloiloLguName(municipalityName);
    return MUNICIPAL_BY_MMDD_AND_KEY.get(`${mmdd}|${key}`) || [];
  }
  return MUNICIPAL_BY_MMDD.get(mmdd) || [];
}

export function getGeneralFactCountForDate(date: Date): number {
  const mmdd = getMmdd(date);
  return (DAILY_GENERAL_BY_MMDD.get(mmdd) || []).length;
}

export function getFactsForCalendarDate(date: Date, municipalityName?: string | null): CalendarLoveFact[] {
  return getFactsForDateAndMunicipality(date, {
    municipalityName,
    mode: 'exclusive',
  });
}

export function getMunicipalFactsInMonth(
  monthOneBased: number,
  municipalityName?: string | null
): MunicipalAlmanacFact[] {
  const mm = String(monthOneBased).padStart(2, '0');
  const norm = municipalityName ? normalizeIloiloLguName(municipalityName) : '';
  return ILOILO_MUNICIPAL_FACTS.filter((m) => {
    if (!m.mmdd.startsWith(`${mm}-`)) return false;
    if (norm && m.municipalityKey !== norm) return false;
    return true;
  }).sort((a, b) => a.mmdd.localeCompare(b.mmdd));
}
