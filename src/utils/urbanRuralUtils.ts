import type { Municipality } from '../types';

export type UrbanRuralClassification = 'Urban' | 'Rural';

export interface SimpleAddressMeta {
  residency?: 'philippines' | 'foreign';
  locationKind?: 'iloilo_muni' | 'iloilo_city' | 'other_ph' | 'foreign';
  municipality?: string;
  barangay?: string;
  district?: string;
  provinceOrCity?: string;
  foreignAddress?: string;
}

export function normalizeGeoKey(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^municipality\s+of\s+/i, '')
    .replace(/^city\s+of\s+/i, '')
    .replace(/^brgy\.?\s+/i, '')
    .replace(/^barangay\s+/i, '')
    .replace(/,\s*iloilo$/i, '')
    .replace(/\s+city$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Known PSA 2020 CPH urbanized non-Poblacion growth barangays in Iloilo Province.
 * Any barangay containing "Poblacion", "Pob.", "Zone I-X", or "Centro" is ALSO
 * automatically classified as Urban unless overridden by the LGU's MPDC/Encoder table.
 */
const PSA_KNOWN_ILOILO_URBAN_NON_POBLACION: Record<string, string[]> = {
  pavia: ['ungka i', 'ungka ii', 'jibao an', 'balabag', 'mali ao', 'pagsanga an', 'cabugao sur', 'cabugao norte', 'aganon', 'aganan', 'anilao', 'pandac', 'tigum', 'amparo'],
  oton: ['alegre', 'abilay norte', 'abilay sur', 'san nicolas', 'trapiche', 'cagbang', 'buray', 'botong', 'pakiad', 'lambuyao', 'caboloan norte', 'caboloan sur', 'tagbac norte', 'tagbac sur'],
  leganes: ['guihaman', 'gua an', 'buntatala', 'lapayon', 'nabitasan', 'cari mayor', 'cari minor', 'cagamutan norte', 'cagamutan sur', 'napnud'],
  'santa barbara': ['bolong oeste', 'bolong este', 'duyan duyan', 'miraga guibuangan', 'san sebastian', 'balabag', 'buyo', 'cadagmayan norte', 'cadagmayan sur', 'cabugao norte', 'cabugao sur', 'lanag'],
  'san miguel': ['san jose', 'santa cruz', 'santo angel', 'santo nino', 'san antonio', 'consing'],
  tigbauan: ['parara norte', 'parara sur', 'buyu an', 'namocon', 'baguingin', 'atanon', 'barroc'],
  guimbal: ['nanga', 'particion', 'cabasi', 'buluangan'],
  miagao: ['baybay norte', 'baybay sur', 'mat y', 'tacas', 'kirayan norte', 'kirayan sur', 'sapa'],
  passi: ['sablogon', 'man it', 'agdayao', 'gemumua agahon', 'nueva union', 'salngan'],
  pototan: ['rumbang', 'nabitasan', 'guibuangan', 'nanga', 'barasan', 'tacas'],
  dumangas: ['lacturan', 'sapao', 'balud', 'pd monfort north', 'pd monfort south', 'aurora del pilar', 'ilaya 1st', 'ilaya 2nd', 'ilaya 3rd'],
  'barotac nuevo': ['ilaud poblacion', 'ilaya poblacion', 'tabucan', 'tiwi', 'jalandoni', 'bungca'],
  zarraga: ['jibolo', 'talibong', 'inagdangan centro', 'sigangao'],
  cabatuan: ['tiring', 'gaub', 'tabucan', 'banguit'],
  janiuay: ['crispin salazar north', 'crispin salazar south', 'don t lutero center', 'don t lutero east', 'don t lutero west', 'locsin', 'aquino nobleza east', 'aquino nobleza west', 'r armada', 's m villa'],
  estancia: ['bayuyan', 'bulaquena', 'dacu', 'pa on', 'tacas', 'villa pani an'],
  sara: ['apelo', 'prensa', 'castor', 'tady'],
  lambunao: ['walang', 'jayubo', 'tampucao'],
  calinog: ['simsiman', 'garangan', 'malitbog centro'],
  ajuy: ['san antonio', 'culasi', 'malayu an', 'pedada'],
  concepcion: ['lo ong', 'polopina', 'bacjawan norte', 'bacjawan sur'],
  'barotac viejo': ['san lucas', 'san juan', 'vista alegre', 'natividad'],
  banate: ['bularan', 'carmelo', 'san salvador', 'talokgangan'],
  dingle: ['moroboro', 'tabugon', 'san matias', 'lincud'],
  carles: ['bancal', 'cabilao grande', 'pantalan'],
  balasan: ['maya', 'tingui an', 'salong'],
};

const POBLACION_URBAN_REGEX =
  /\b(poblacion|pob\.?|centro|proper|zone\s*[ivx0-9]+|barangay\s*[ivx0-9]+|brgy\.?\s*[ivx0-9]+|ilaya\s+poblacion|ilawod\s+poblacion|ilaud\s+poblacion)\b/i;

const MAJOR_PH_URBAN_HUC_SET = new Set([
  'iloilo city',
  'bacolod city',
  'roxas city',
  'cebu city',
  'mandaue city',
  'lapu lapu city',
  'tacloban city',
  'dumaguete city',
  'tagbilaran city',
  'metro manila ncr',
  'metro manila',
  'ncr',
  'manila',
  'manila city',
  'quezon city',
  'makati',
  'makati city',
  'taguig',
  'taguig city',
  'pasig',
  'pasig city',
  'pasay',
  'pasay city',
  'mandaluyong',
  'mandaluyong city',
  'paranaque',
  'paranaque city',
  'las pinas',
  'las pinas city',
  'muntinlupa',
  'muntinlupa city',
  'caloocan',
  'caloocan city',
  'marikina',
  'marikina city',
  'valenzuela',
  'valenzuela city',
  'malabon',
  'malabon city',
  'navotas',
  'navotas city',
  'san juan city',
  'pateros',
  'baguio city',
  'angeles city',
  'olongapo city',
  'san fernando city pampanga',
  'antipolo city',
  'lucena city',
  'naga city',
  'legazpi city',
  'puerto princesa city',
  'davao city',
  'cagayan de oro city',
  'zamboanga city',
  'general santos city',
  'butuan city',
  'iligan city',
  'cotabato city',
]);

const KNOWN_COUNTRIES: Array<{ label: string; aliases: string[] }> = [
  { label: 'United States', aliases: ['united states', 'usa', 'u.s.a', 'u.s.', 'america', 'california', 'texas', 'new york', 'florida', 'hawaii', 'nevada', 'illinois', 'washington', 'alaska', 'new jersey'] },
  { label: 'Canada', aliases: ['canada', 'ontario', 'toronto', 'alberta', 'vancouver', 'british columbia', 'manitoba', 'winnipeg', 'quebec', 'calgary', 'edmonton'] },
  { label: 'United Kingdom', aliases: ['united kingdom', 'uk', 'u.k.', 'england', 'london', 'scotland', 'wales', 'ireland', 'britain'] },
  { label: 'Australia', aliases: ['australia', 'sydney', 'melbourne', 'brisbane', 'perth', 'adelaide', 'queensland', 'victoria'] },
  { label: 'New Zealand', aliases: ['new zealand', 'auckland', 'wellington', 'christchurch'] },
  { label: 'Japan', aliases: ['japan', 'tokyo', 'osaka', 'nagoya', 'yokohama', 'kyoto', 'fukuoka', 'chiba', 'saitama'] },
  { label: 'South Korea', aliases: ['south korea', 'korea', 'seoul', 'busan', 'incheon'] },
  { label: 'Singapore', aliases: ['singapore'] },
  { label: 'Hong Kong', aliases: ['hong kong', 'hongkong'] },
  { label: 'Taiwan', aliases: ['taiwan', 'taipei', 'taichung', 'kaohsiung'] },
  { label: 'Macau', aliases: ['macau', 'macao'] },
  { label: 'Malaysia', aliases: ['malaysia', 'kuala lumpur', 'sabah', 'sarawak', 'penang'] },
  { label: 'Brunei', aliases: ['brunei'] },
  { label: 'Thailand', aliases: ['thailand', 'bangkok'] },
  { label: 'Vietnam', aliases: ['vietnam', 'ho chi minh', 'hanoi'] },
  { label: 'Indonesia', aliases: ['indonesia', 'jakarta', 'bali'] },
  { label: 'China', aliases: ['china', 'beijing', 'shanghai', 'guangzhou', 'shenzhen'] },
  { label: 'United Arab Emirates', aliases: ['united arab emirates', 'uae', 'u.a.e', 'dubai', 'abu dhabi', 'sharjah'] },
  { label: 'Saudi Arabia', aliases: ['saudi arabia', 'ksa', 'riyadh', 'jeddah', 'dammam', 'al khobar'] },
  { label: 'Qatar', aliases: ['qatar', 'doha'] },
  { label: 'Kuwait', aliases: ['kuwait'] },
  { label: 'Bahrain', aliases: ['bahrain', 'manama'] },
  { label: 'Oman', aliases: ['oman', 'muscat'] },
  { label: 'Jordan', aliases: ['jordan', 'amman'] },
  { label: 'Israel', aliases: ['israel', 'tel aviv', 'jerusalem'] },
  { label: 'Italy', aliases: ['italy', 'rome', 'milan', 'milano', 'naples'] },
  { label: 'Spain', aliases: ['spain', 'madrid', 'barcelona'] },
  { label: 'France', aliases: ['france', 'paris'] },
  { label: 'Germany', aliases: ['germany', 'berlin', 'munich', 'frankfurt', 'hamburg'] },
  { label: 'Netherlands', aliases: ['netherlands', 'holland', 'amsterdam'] },
  { label: 'Belgium', aliases: ['belgium', 'brussels'] },
  { label: 'Switzerland', aliases: ['switzerland', 'zurich', 'geneva'] },
  { label: 'Austria', aliases: ['austria', 'vienna'] },
  { label: 'Norway', aliases: ['norway', 'oslo'] },
  { label: 'Sweden', aliases: ['sweden', 'stockholm'] },
  { label: 'Denmark', aliases: ['denmark', 'copenhagen'] },
  { label: 'Finland', aliases: ['finland', 'helsinki'] },
  { label: 'Poland', aliases: ['poland', 'warsaw'] },
  { label: 'Greece', aliases: ['greece', 'athens'] },
  { label: 'Cyprus', aliases: ['cyprus'] },
  { label: 'Malta', aliases: ['malta'] },
  { label: 'Guam', aliases: ['guam'] },
  { label: 'Saipan / Northern Mariana Islands', aliases: ['saipan', 'northern mariana'] },
  { label: 'Papua New Guinea', aliases: ['papua new guinea', 'port moresby'] },
  { label: 'India', aliases: ['india', 'mumbai', 'delhi'] },
  { label: 'Pakistan', aliases: ['pakistan'] },
  { label: 'Mexico', aliases: ['mexico'] },
  { label: 'Brazil', aliases: ['brazil'] },
  { label: 'South Africa', aliases: ['south africa'] },
];

/**
 * Lightweight, zero-dependency parser compatible with both browser & Vercel Node 26 ESM.
 */
export function parseBasicAddress(
  rawValue: unknown,
  savedMeta?: SimpleAddressMeta | null
): SimpleAddressMeta | null {
  if (savedMeta && typeof savedMeta === 'object' && savedMeta.locationKind) {
    return savedMeta;
  }
  const str = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!str) return null;

  if (/^(?:foreign|abroad|outside\s+philippines)\s*[:—–-]\s*/i.test(str)) {
    return {
      residency: 'foreign',
      locationKind: 'foreign',
      foreignAddress: str.replace(/^(?:foreign|abroad|outside\s+philippines)\s*[:—–-]\s*/i, '').trim(),
    };
  }

  const cityMatch = /^(.+),\s*Iloilo City$/i.exec(str);
  if (cityMatch) {
    return {
      residency: 'philippines',
      locationKind: 'iloilo_city',
      district: cityMatch[1].trim(),
    };
  }
  if (/^iloilo\s+city$/i.test(str)) {
    return {
      residency: 'philippines',
      locationKind: 'iloilo_city',
    };
  }

  const iloiloMuniMatch = /^(?:Brgy\.?\s+|Barangay\s+)?(.+),\s*([^,]+),\s*Iloilo$/i.exec(str);
  if (iloiloMuniMatch) {
    return {
      residency: 'philippines',
      locationKind: 'iloilo_muni',
      barangay: iloiloMuniMatch[1].trim(),
      municipality: iloiloMuniMatch[2].trim(),
    };
  }

  return {
    residency: 'philippines',
    locationKind: 'other_ph',
    provinceOrCity: str,
  };
}

/**
 * Default PSA-aligned Urban/Rural classification for an Iloilo municipal barangay
 * (before applying any LGU-specific override).
 */
export function getDefaultIloiloBarangayUrbanRural(
  municipalityName?: string | null,
  barangayName?: string | null
): UrbanRuralClassification {
  const cleanBrgy = String(barangayName || '').trim();
  if (!cleanBrgy) return 'Rural';
  if (POBLACION_URBAN_REGEX.test(cleanBrgy)) return 'Urban';

  const muniKey = normalizeGeoKey(municipalityName);
  const brgyKey = normalizeGeoKey(cleanBrgy);
  const knownList = PSA_KNOWN_ILOILO_URBAN_NON_POBLACION[muniKey];
  if (knownList && knownList.includes(brgyKey)) {
    return 'Urban';
  }
  return 'Rural';
}

/**
 * Resolves Urban vs. Rural for an Iloilo barangay, prioritizing any LGU-saved
 * override in `municipality.applicantGuide.urbanRuralOverrides`.
 */
export function resolveIloiloBarangayUrbanRural(
  municipalityName: string,
  barangayName: string,
  municipalities?: Municipality[] | null
): UrbanRuralClassification {
  const muniKey = normalizeGeoKey(municipalityName);
  const brgyKey = normalizeGeoKey(barangayName);

  if (municipalities && municipalities.length > 0 && muniKey && brgyKey) {
    const matchedMuni = municipalities.find((m) => normalizeGeoKey(m.name) === muniKey);
    const overrides = matchedMuni?.applicantGuide?.urbanRuralOverrides;
    if (overrides && typeof overrides === 'object') {
      // Check both exact barangay name and normalized key
      if (overrides[barangayName] === 'Urban' || overrides[barangayName] === 'Rural') {
        return overrides[barangayName];
      }
      for (const [k, v] of Object.entries(overrides)) {
        if ((v === 'Urban' || v === 'Rural') && normalizeGeoKey(k) === brgyKey) {
          return v;
        }
      }
    }
  }

  return getDefaultIloiloBarangayUrbanRural(municipalityName, barangayName);
}

/**
 * Strict 2-row Urban vs. Rural classifier for any address value:
 * - Iloilo City -> Urban
 * - Foreign / Abroad -> Urban
 * - Other PH Major Cities / NCR -> Urban; Other PH Provinces -> Rural
 * - Iloilo Province Municipality -> LGU Override (if set) else PSA Urban/Rural Default
 * Returns null only if the address is blank/unrecorded.
 */
export function classifyAddressUrbanRural(
  rawValue: unknown,
  savedMeta?: SimpleAddressMeta | null,
  municipalities?: Municipality[] | null
): UrbanRuralClassification | null {
  const parsed = parseBasicAddress(rawValue, savedMeta);
  if (!parsed) return null;

  if (parsed.locationKind === 'foreign' || parsed.residency === 'foreign') {
    return 'Urban';
  }
  if (parsed.locationKind === 'iloilo_city') {
    return 'Urban';
  }
  if (parsed.locationKind === 'iloilo_muni') {
    return resolveIloiloBarangayUrbanRural(
      parsed.municipality || '',
      parsed.barangay || '',
      municipalities
    );
  }

  // Other PH Province or Major City
  const locText = (parsed.provinceOrCity || '').trim();
  if (!locText) return null;
  const locKey = normalizeGeoKey(locText);
  if (
    MAJOR_PH_URBAN_HUC_SET.has(locKey) ||
    /\b(city|ncr|metro\s+manila)\b/i.test(locText)
  ) {
    return 'Urban';
  }
  return 'Rural';
}

/**
 * Extracts a safe Country-only label from any foreign address text
 * so no street, building number, or postal address ever appears on public/staff dashboards.
 */
export function extractSafeForeignCountry(foreignText?: string | null): string {
  const clean = String(foreignText || '').trim();
  if (!clean) return 'Foreign / Abroad';
  const lower = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  for (const country of KNOWN_COUNTRIES) {
    for (const alias of country.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
      if (regex.test(lower)) {
        return country.label;
      }
    }
  }

  // If the text is a simple 1-2 word country name without digits (e.g. "Portugal", "Iceland"), accept it safely
  const segments = clean
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const lastSeg = segments[segments.length - 1] || '';
  if (
    lastSeg &&
    !/\d/.test(lastSeg) &&
    lastSeg.split(/\s+/).length <= 3 &&
    lastSeg.length <= 28
  ) {
    return lastSeg;
  }

  return 'Foreign / Abroad';
}

/**
 * Strictly privacy-safe Dashboard label for any `address_ph_foreign` value:
 * - Inside Iloilo Province: "Brgy. <Barangay>, <Municipality>" (no street/building/house)
 * - Iloilo City: "Iloilo City — <District>" (or "Iloilo City")
 * - Outside Iloilo Province (PH): "<Province / Major City>" ONLY
 * - Outside Philippines: "<Country>" ONLY
 */
export function sanitizeAddressForDashboard(
  rawValue: unknown,
  savedMeta?: SimpleAddressMeta | null,
  activeMunicipalityName?: string | null
): string {
  const parsed = parseBasicAddress(rawValue, savedMeta);
  if (!parsed) return '';

  if (parsed.locationKind === 'foreign' || parsed.residency === 'foreign') {
    const country = extractSafeForeignCountry(parsed.foreignAddress);
    return country === 'Foreign / Abroad' ? 'Foreign / Abroad' : `${country} (Abroad)`;
  }

  if (parsed.locationKind === 'iloilo_city') {
    const dist = (parsed.district || '').trim();
    return dist ? `Iloilo City — ${dist}` : 'Iloilo City';
  }

  if (parsed.locationKind === 'iloilo_muni') {
    const muni = (parsed.municipality || '').trim() || 'Iloilo';
    const rawBrgy = (parsed.barangay || '').trim();
    // Strip any accidental street/purok prefix before the barangay name if someone edited it manually
    const brgyParts = rawBrgy
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const cleanBrgy = (brgyParts[brgyParts.length - 1] || rawBrgy)
      .replace(/^(?:Brgy\.?\s+|Barangay\s+)/i, '')
      .trim();

    if (!cleanBrgy) return muni;
    const isSameAsActive =
      Boolean(activeMunicipalityName) &&
      normalizeGeoKey(activeMunicipalityName) === normalizeGeoKey(muni);
    return isSameAsActive ? `Brgy. ${cleanBrgy}` : `Brgy. ${cleanBrgy}, ${muni}`;
  }

  // Outside Iloilo (PH): Province or Major City ONLY (strip any extra comma-separated street/barangay prefix)
  const rawProv = (parsed.provinceOrCity || '').trim();
  if (!rawProv) return 'Other PH Province';
  const parts = rawProv
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p && !/^philippines$/i.test(p));
  return parts[parts.length - 1] || rawProv;
}
