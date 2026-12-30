import {
  getAllProvinces,
  getBarangaysByMunicipality,
  getMunicipalitiesByProvince,
} from '@aivangogh/ph-address';
import { extractSafeForeignCountry } from '../utils/urbanRuralUtils';

export const ILOILO_PROVINCE_PSGC = '0603000000';

export const ILOILO_CITY_DISTRICTS = [
  'Arevalo',
  'City Proper',
  'Jaro',
  'La Paz',
  'Lapuz',
  'Mandurriao',
  'Molo',
] as const;

export type AddressLocationKind = 'iloilo_muni' | 'iloilo_city' | 'other_ph' | 'foreign';

export interface StructuredAddressMeta {
  residency: 'philippines' | 'foreign';
  locationKind: AddressLocationKind;
  municipality?: string;
  barangay?: string;
  district?: string;
  provinceOrCity?: string;
  foreignAddress?: string;
}

export interface IloiloLguOption {
  name: string;
  psgcCode: string;
  barangayCount: number;
}

export interface PhLocationOption {
  label: string;
  group: 'Western Visayas & Nearby' | 'Major Cities & Metro Manila' | 'Other Philippine Provinces';
}

const WESTERN_VISAYAS_NEARBY = new Set([
  'Guimaras',
  'Capiz',
  'Aklan',
  'Antique',
  'Negros Occidental',
  'Negros Oriental',
  'Bacolod City',
  'Roxas City',
  'Cebu',
  'Cebu City',
]);

const PHILIPPINE_MAJOR_CITIES: string[] = [
  // Western Visayas & Visayas Major Cities
  'Bacolod City',
  'Roxas City',
  'Cebu City',
  'Mandaue City',
  'Lapu-Lapu City',
  'Tacloban City',
  'Dumaguete City',
  'Tagbilaran City',
  // Metro Manila (NCR)
  'Metro Manila (NCR)',
  'Manila City',
  'Quezon City',
  'Makati City',
  'Taguig City',
  'Pasig City',
  'Pasay City',
  'Mandaluyong City',
  'Parañaque City',
  'Las Piñas City',
  'Muntinlupa City',
  'Caloocan City',
  'Marikina City',
  'Valenzuela City',
  'Malabon City',
  'Navotas City',
  'San Juan City',
  'Pateros',
  // Luzon & Mindanao Highly Urbanized Cities
  'Baguio City',
  'Angeles City',
  'Olongapo City',
  'San Fernando City (Pampanga)',
  'Antipolo City',
  'Lucena City',
  'Naga City',
  'Legazpi City',
  'Puerto Princesa City',
  'Davao City',
  'Cagayan de Oro City',
  'Zamboanga City',
  'General Santos City',
  'Butuan City',
  'Iligan City',
  'Cotabato City',
];

export function normalizeLguKey(name?: string | null): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^municipality\s+of\s+/i, '')
    .replace(/^city\s+of\s+/i, '')
    .replace(/,\s*iloilo$/i, '')
    .replace(/\s+city$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

let cachedIloiloLgus: IloiloLguOption[] | null = null;
const barangayCache = new Map<string, string[]>();
let cachedOtherPhOptions: PhLocationOption[] | null = null;

export function getIloiloProvinceMunicipalities(): IloiloLguOption[] {
  if (cachedIloiloLgus) return cachedIloiloLgus;
  const raw = getMunicipalitiesByProvince(ILOILO_PROVINCE_PSGC) || [];
  cachedIloiloLgus = raw
    .filter((lgu) => normalizeLguKey(lgu.name) !== 'iloilo')
    .map((lgu) => ({
      name: lgu.name,
      psgcCode: lgu.psgcCode,
      barangayCount: (getBarangaysByMunicipality(lgu.psgcCode) || []).length,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return cachedIloiloLgus;
}

export function findCanonicalIloiloMunicipality(name?: string | null): IloiloLguOption | null {
  const key = normalizeLguKey(name);
  if (!key) return null;
  const lgus = getIloiloProvinceMunicipalities();
  return lgus.find((l) => normalizeLguKey(l.name) === key) || null;
}

export function getBarangaysForIloiloMunicipality(municipalityName?: string | null): string[] {
  const match = findCanonicalIloiloMunicipality(municipalityName);
  if (!match) return [];
  const cached = barangayCache.get(match.psgcCode);
  if (cached) return cached;
  const list = (getBarangaysByMunicipality(match.psgcCode) || [])
    .map((b) => b.name)
    .sort((a, b) => a.localeCompare(b));
  barangayCache.set(match.psgcCode, list);
  return list;
}

export function getOtherPhProvincesAndMajorCities(): PhLocationOption[] {
  if (cachedOtherPhOptions) return cachedOtherPhOptions;

  const seen = new Set<string>();
  const nearby: PhLocationOption[] = [];
  const majorCities: PhLocationOption[] = [];
  const provinces: PhLocationOption[] = [];

  const pushUnique = (
    label: string,
    group: PhLocationOption['group'],
    bucket: PhLocationOption[]
  ) => {
    const k = label.trim().toLowerCase();
    if (!k || seen.has(k)) return;
    seen.add(k);
    bucket.push({ label: label.trim(), group });
  };

  // Nearby Western Visayas provinces & hubs first
  for (const name of [
    'Guimaras',
    'Capiz',
    'Aklan',
    'Antique',
    'Negros Occidental',
    'Bacolod City',
    'Roxas City',
    'Negros Oriental',
    'Cebu',
    'Cebu City',
  ]) {
    pushUnique(name, 'Western Visayas & Nearby', nearby);
  }

  // Major Cities & Metro Manila
  for (const city of PHILIPPINE_MAJOR_CITIES) {
    if (WESTERN_VISAYAS_NEARBY.has(city)) continue;
    pushUnique(city, 'Major Cities & Metro Manila', majorCities);
  }

  // All other official Philippine provinces (excluding Iloilo)
  const rawProvinces = getAllProvinces() || [];
  const sortedProvinces = rawProvinces
    .map((p) => p.name)
    .filter((name) => normalizeLguKey(name) !== 'iloilo')
    .sort((a, b) => a.localeCompare(b));

  for (const prov of sortedProvinces) {
    if (WESTERN_VISAYAS_NEARBY.has(prov)) continue;
    pushUnique(prov, 'Other Philippine Provinces', provinces);
  }

  cachedOtherPhOptions = [...nearby, ...majorCities, ...provinces];
  return cachedOtherPhOptions;
}

function formatBrgyLabel(barangay: string): string {
  const trimmed = barangay.trim();
  if (!trimmed) return '';
  if (/^brgy\.?\s+/i.test(trimmed) || /^barangay\s+/i.test(trimmed)) {
    return trimmed;
  }
  return `Brgy. ${trimmed}`;
}

export function formatStructuredAddress(meta: StructuredAddressMeta | null | undefined): string {
  if (!meta) return '';
  if (meta.residency === 'foreign' || meta.locationKind === 'foreign') {
    const clean = (meta.foreignAddress || '').trim();
    return clean ? `Foreign: ${clean}` : '';
  }
  if (meta.locationKind === 'iloilo_muni') {
    const muni = (meta.municipality || '').trim();
    const brgy = (meta.barangay || '').trim();
    if (!muni || !brgy) return '';
    return `${formatBrgyLabel(brgy)}, ${muni}, Iloilo`;
  }
  if (meta.locationKind === 'iloilo_city') {
    const dist = (meta.district || '').trim();
    if (!dist) return '';
    return `${dist}, Iloilo City`;
  }
  if (meta.locationKind === 'other_ph') {
    const loc = (meta.provinceOrCity || '').trim();
    return loc || '';
  }
  return '';
}

export function isStructuredAddressComplete(
  meta: StructuredAddressMeta | null | undefined
): boolean {
  return formatStructuredAddress(meta).length > 0;
}

export function parseAddressFromValue(
  rawValue: unknown,
  savedMeta?: StructuredAddressMeta | null
): StructuredAddressMeta | null {
  if (savedMeta && typeof savedMeta === 'object' && savedMeta.locationKind) {
    return savedMeta;
  }
  const str = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!str) return null;

  if (/^foreign:\s*/i.test(str)) {
    return {
      residency: 'foreign',
      locationKind: 'foreign',
      foreignAddress: str.replace(/^foreign:\s*/i, '').trim(),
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

  const iloiloMuniMatch = /^(?:Brgy\.?\s+|Barangay\s+)?(.+),\s*([^,]+),\s*Iloilo$/i.exec(str);
  if (iloiloMuniMatch) {
    const canonical = findCanonicalIloiloMunicipality(iloiloMuniMatch[2].trim());
    return {
      residency: 'philippines',
      locationKind: 'iloilo_muni',
      barangay: iloiloMuniMatch[1].trim(),
      municipality: canonical?.name || iloiloMuniMatch[2].trim(),
    };
  }

  return {
    residency: 'philippines',
    locationKind: 'other_ph',
    provinceOrCity: str,
  };
}

export function validateStructuredAddress(
  meta: StructuredAddressMeta | null | undefined,
  canonicalValue: unknown,
  questionLabel?: string
): string | null {
  const prefix = questionLabel ? `"${questionLabel}": ` : '';
  const resolved = meta || parseAddressFromValue(canonicalValue);

  if (!resolved) {
    return `${prefix}Please select Philippines or Foreign / Living Abroad.`;
  }
  if (resolved.residency === 'foreign' || resolved.locationKind === 'foreign') {
    if (!resolved.foreignAddress || !resolved.foreignAddress.trim()) {
      return `${prefix}Please enter the foreign address.`;
    }
    return null;
  }
  if (resolved.locationKind === 'iloilo_muni') {
    if (!resolved.municipality || !resolved.municipality.trim()) {
      return `${prefix}Please select an Iloilo municipality.`;
    }
    if (!resolved.barangay || !resolved.barangay.trim()) {
      return `${prefix}Please select a Barangay in ${resolved.municipality}.`;
    }
    return null;
  }
  if (resolved.locationKind === 'iloilo_city') {
    if (!resolved.district || !resolved.district.trim()) {
      return `${prefix}Please select an Iloilo City district.`;
    }
    return null;
  }
  if (resolved.locationKind === 'other_ph') {
    if (!resolved.provinceOrCity || !resolved.provinceOrCity.trim()) {
      return `${prefix}Please select a Province or Major City.`;
    }
    return null;
  }
  return `${prefix}Please complete the address selection.`;
}

export function getAddressAnalyticsLabels(
  rawValue: unknown,
  savedMeta?: StructuredAddressMeta | null,
  activeMunicipalityName?: string | null
): {
  municipalityLabel: string;
  barangayLabel: string;
  isIloiloMunicipality: boolean;
} {
  const parsed = parseAddressFromValue(rawValue, savedMeta);
  if (!parsed) {
    const fallback = String(rawValue || '').trim();
    return {
      municipalityLabel: fallback || 'Unspecified',
      barangayLabel: fallback || 'Unspecified',
      isIloiloMunicipality: false,
    };
  }

  if (parsed.locationKind === 'foreign' || parsed.residency === 'foreign') {
    const country = extractSafeForeignCountry(parsed.foreignAddress);
    const label = country === 'Foreign / Abroad' ? 'Foreign / Abroad' : `${country} (Abroad)`;
    return {
      municipalityLabel: label,
      barangayLabel: label,
      isIloiloMunicipality: false,
    };
  }

  if (parsed.locationKind === 'iloilo_city') {
    const dist = (parsed.district || '').trim();
    return {
      municipalityLabel: 'Iloilo City',
      barangayLabel: dist ? `Iloilo City — ${dist}` : 'Iloilo City',
      isIloiloMunicipality: false,
    };
  }

  if (parsed.locationKind === 'iloilo_muni') {
    const muni = (parsed.municipality || '').trim() || 'Iloilo';
    const brgy = (parsed.barangay || '').trim();
    const isSameAsActive =
      Boolean(activeMunicipalityName) &&
      normalizeLguKey(activeMunicipalityName) === normalizeLguKey(muni);
    return {
      municipalityLabel: muni,
      barangayLabel: brgy
        ? isSameAsActive
          ? formatBrgyLabel(brgy)
          : `${formatBrgyLabel(brgy)}, ${muni}`
        : muni,
      isIloiloMunicipality: true,
    };
  }

  const rawProv = (parsed.provinceOrCity || '').trim();
  const provParts = rawProv
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p && !/^philippines$/i.test(p));
  const prov = provParts[provParts.length - 1] || rawProv || 'Other PH Province';
  return {
    municipalityLabel: prov,
    barangayLabel: prov,
    isIloiloMunicipality: false,
  };
}
