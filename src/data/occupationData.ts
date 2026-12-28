import { GuidedChoiceOption } from '../types';

export type OccupationSector =
  | 'Government Employee'
  | 'Private Employee'
  | 'Practice of Profession'
  | 'Business'
  | 'Laborer'
  | 'Vendor'
  | 'Farmer'
  | 'Fisherfolk'
  | 'Housekeeper'
  | 'Student'
  | 'Unemployed / None';

export interface StructuredOccupationMeta {
  sector: string;
  specificWork?: string;
}

export const OCCUPATION_SECTORS: GuidedChoiceOption[] = [
  {
    value: 'Government Employee',
    hint: 'LGU, DPWH, DepEd, PNP, public hospital, or any government agency',
    requiresSpecific: true,
    specificPrompt: 'Specify your exact job title & government office/agency',
    specificPlaceholder: 'e.g., Civil Engineer – DPWH, Public School Teacher – DepEd, LGU Clerk',
    shortTag: 'Gov',
  },
  {
    value: 'Private Employee',
    hint: 'Private school, company staff, BPO, bank, private hospital, or OFW employed abroad',
    requiresSpecific: true,
    specificPrompt: 'Specify your exact job title or role',
    specificPlaceholder: 'e.g., Private School Teacher, Bank Teller, BPO Agent, Nurse, Seafarer',
    shortTag: 'Private',
  },
  {
    value: 'Practice of Profession',
    hint: 'Self-employed licensed professional (Doctor, Lawyer, Architect, Engineer, CPA)',
    requiresSpecific: true,
    specificPrompt: 'Specify your profession or specialization',
    specificPlaceholder: 'e.g., Self-Employed Civil Engineer, Private Practice Lawyer, Dentist',
    shortTag: 'Prof.',
  },
  {
    value: 'Business',
    hint: 'Business owner, sari-sari store, online seller, contractor, or entrepreneur',
    requiresSpecific: true,
    specificPrompt: 'Specify your type of business',
    specificPlaceholder: 'e.g., Sari-sari Store Owner, Catering Services, Online Apparel Shop',
    shortTag: 'Business',
  },
  {
    value: 'Laborer',
    hint: 'Skilled or manual work (construction, driver, carpenter, mechanic, helper)',
    requiresSpecific: true,
    specificPrompt: 'Specify your trade or type of work',
    specificPlaceholder: 'e.g., Tricycle Driver, Carpenter, Construction Worker, Mechanic',
    shortTag: 'Laborer',
  },
  {
    value: 'Vendor',
    hint: 'Public market vendor, food stall operator, street or ambulant seller',
    requiresSpecific: true,
    specificPrompt: 'Specify what you sell or vend',
    specificPlaceholder: 'e.g., Public Market Vegetable Vendor, Fish Vendor, Street Food Stall',
    shortTag: 'Vendor',
  },
  {
    value: 'Farmer',
    hint: 'Rice, crop, livestock, poultry, or agricultural farming',
    requiresSpecific: false,
  },
  {
    value: 'Fisherfolk',
    hint: 'Fishing, aquaculture, fishpond, or marine livelihood',
    requiresSpecific: false,
  },
  {
    value: 'Housekeeper',
    hint: 'Homemaker or full-time taking care of household / family',
    requiresSpecific: false,
  },
  {
    value: 'Student',
    hint: 'Currently enrolled in high school, college, vocational, or graduate studies',
    requiresSpecific: false,
  },
  {
    value: 'Unemployed / None',
    hint: 'Currently not working or between jobs',
    requiresSpecific: false,
  },
];

export function resolveOccupationOptions(
  customOptions?: GuidedChoiceOption[] | null
): GuidedChoiceOption[] {
  if (customOptions && customOptions.length > 0) {
    return customOptions.filter((o) => Boolean(o.value && o.value.trim()));
  }
  return OCCUPATION_SECTORS;
}

export function getOccupationSectorOption(
  sector?: string | null,
  customOptions?: GuidedChoiceOption[] | null
): GuidedChoiceOption | undefined {
  if (!sector) return undefined;
  const key = sector.trim().toLowerCase();
  const active = resolveOccupationOptions(customOptions);
  return (
    active.find((s) => s.value.trim().toLowerCase() === key) ||
    OCCUPATION_SECTORS.find((s) => s.value.trim().toLowerCase() === key)
  );
}

export function formatStructuredOccupation(
  meta: StructuredOccupationMeta | null | undefined,
  customOptions?: GuidedChoiceOption[] | null
): string {
  if (!meta || !meta.sector) return '';
  const option = getOccupationSectorOption(meta.sector, customOptions);
  const specific = (meta.specificWork || '').trim();
  if (option?.requiresSpecific) {
    return specific ? `${meta.sector} — ${specific}` : '';
  }
  return meta.sector;
}

export function isStructuredOccupationComplete(
  meta: StructuredOccupationMeta | null | undefined,
  customOptions?: GuidedChoiceOption[] | null
): boolean {
  if (!meta || !meta.sector) return false;
  const option = getOccupationSectorOption(meta.sector, customOptions);
  if (!option) return Boolean(meta.sector.trim());
  if (option.requiresSpecific) {
    return Boolean((meta.specificWork || '').trim());
  }
  return true;
}

export function parseOccupationFromValue(
  rawValue: unknown,
  savedMeta?: StructuredOccupationMeta | null,
  customOptions?: GuidedChoiceOption[] | null
): StructuredOccupationMeta | null {
  if (savedMeta && savedMeta.sector) {
    return {
      sector: savedMeta.sector,
      specificWork: savedMeta.specificWork?.trim() || undefined,
    };
  }
  if (typeof rawValue !== 'string' || !rawValue.trim()) return null;
  const trimmed = rawValue.trim();

  // Check "Sector — Specific Work" or "Sector - Specific Work"
  const sepMatch = trimmed.match(/^(.+?)\s+[—–-]\s+(.+)$/);
  if (sepMatch) {
    const matchedSector = getOccupationSectorOption(sepMatch[1], customOptions);
    if (matchedSector) {
      return {
        sector: matchedSector.value,
        specificWork: sepMatch[2].trim(),
      };
    }
    return {
      sector: sepMatch[1].trim(),
      specificWork: sepMatch[2].trim(),
    };
  }

  // Exact sector match
  const exact = getOccupationSectorOption(trimmed, customOptions);
  if (exact) {
    return { sector: exact.value };
  }

  return null;
}

export function validateStructuredOccupation(
  meta: StructuredOccupationMeta | null | undefined,
  rawValue: unknown,
  fieldLabel: string,
  customOptions?: GuidedChoiceOption[] | null
): string | null {
  const parsed = parseOccupationFromValue(rawValue, meta, customOptions);
  if (!parsed || !parsed.sector) {
    return `Please select your employment category for "${fieldLabel}".`;
  }
  const option = getOccupationSectorOption(parsed.sector, customOptions);
  if (option?.requiresSpecific && !(parsed.specificWork || '').trim()) {
    return `Please specify your exact job title or work under "${parsed.sector}" for "${fieldLabel}".`;
  }
  return null;
}

export function getOccupationAnalyticsLabels(
  rawValue: string,
  savedMeta?: StructuredOccupationMeta | null,
  customOptions?: GuidedChoiceOption[] | null
): {
  sectorLabel: string;
  specificWorkLabel: string;
} {
  const parsed = parseOccupationFromValue(rawValue, savedMeta, customOptions);
  if (parsed) {
    const opt = getOccupationSectorOption(parsed.sector, customOptions);
    const specific = (parsed.specificWork || '').trim();
    if (opt?.requiresSpecific && specific) {
      return {
        sectorLabel: parsed.sector,
        specificWorkLabel: opt.shortTag ? `${specific} (${opt.shortTag})` : specific,
      };
    }
    return {
      sectorLabel: parsed.sector,
      specificWorkLabel: parsed.sector,
    };
  }

  const fallback = rawValue.trim() || 'Unspecified';
  return {
    sectorLabel: fallback,
    specificWorkLabel: fallback,
  };
}
