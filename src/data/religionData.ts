import { GuidedChoiceOption } from '../types';

export interface StructuredReligionMeta {
  group: string;
  specificReligion?: string;
}

export const DEFAULT_RELIGION_OPTIONS: GuidedChoiceOption[] = [
  {
    value: 'Roman Catholic',
    hint: 'Roman Catholic Church',
    requiresSpecific: false,
  },
  {
    value: 'Protestant',
    hint: 'Baptist, Seventh-day Adventist, Methodist, UCCP, Lutheran, Presbyterian, Episcopal, Jehovah’s Witnesses, LDS/Mormon, or other Christian churches not listed separately',
    requiresSpecific: true,
    specificPrompt: 'Select or specify your Protestant / Christian denomination',
    specificPlaceholder: 'e.g., Baptist, Seventh-day Adventist, Methodist, UCCP, Lutheran',
    subOptions: [
      'Baptist',
      'Seventh-day Adventist',
      'Methodist',
      'UCCP',
      'Lutheran',
      'Presbyterian',
      'Episcopal',
      "Jehovah's Witnesses",
      'LDS / Mormon',
      'General Protestant',
    ],
    shortTag: 'Protestant',
  },
  {
    value: 'Iglesia ni Cristo',
    hint: 'Iglesia ni Cristo (INC)',
    requiresSpecific: false,
  },
  {
    value: 'Born Again',
    hint: 'Born Again Christian / Evangelical / Full Gospel',
    requiresSpecific: false,
  },
  {
    value: 'Aglipay',
    hint: 'Philippine Independent Church (IFI / Aglipayan)',
    requiresSpecific: false,
  },
  {
    value: 'Islam',
    hint: 'Muslim / Islamic faith',
    requiresSpecific: false,
  },
  {
    value: 'No Religion',
    hint: 'Non-religious, Agnostic, or Atheist',
    requiresSpecific: false,
  },
  {
    value: 'Other',
    hint: 'Non-Christian & non-Islamic faiths only (Buddhism, Hinduism, Pagan / Indigenous Faith, Sikhism, Taoism, Judaism)',
    requiresSpecific: true,
    specificPrompt:
      'Select or specify your religion (Note: other Christian denominations belong under Protestant)',
    specificPlaceholder: 'e.g., Buddhism, Hinduism, Pagan / Indigenous Faith, Sikhism',
    subOptions: [
      'Buddhism',
      'Hinduism',
      'Pagan / Indigenous Faith',
      'Sikhism',
      'Taoism',
      'Judaism',
    ],
    shortTag: 'Other',
  },
];

export function resolveReligionOptions(
  customOptions?: GuidedChoiceOption[] | null
): GuidedChoiceOption[] {
  if (customOptions && customOptions.length > 0) {
    return customOptions.filter((o) => Boolean(o.value && o.value.trim()));
  }
  return DEFAULT_RELIGION_OPTIONS;
}

export function findReligionOption(
  group: string | null | undefined,
  customOptions?: GuidedChoiceOption[] | null
): GuidedChoiceOption | undefined {
  if (!group) return undefined;
  const key = group.trim().toLowerCase();
  const active = resolveReligionOptions(customOptions);
  return (
    active.find((o) => o.value.trim().toLowerCase() === key) ||
    DEFAULT_RELIGION_OPTIONS.find((o) => o.value.trim().toLowerCase() === key)
  );
}

export function formatStructuredReligion(
  meta: StructuredReligionMeta | null | undefined,
  customOptions?: GuidedChoiceOption[] | null
): string {
  if (!meta || !meta.group) return '';
  const opt = findReligionOption(meta.group, customOptions);
  const specific = (meta.specificReligion || '').trim();
  if (opt?.requiresSpecific) {
    return specific ? `${meta.group} — ${specific}` : '';
  }
  return meta.group;
}

export function isStructuredReligionComplete(
  meta: StructuredReligionMeta | null | undefined,
  customOptions?: GuidedChoiceOption[] | null
): boolean {
  if (!meta || !meta.group) return false;
  const opt = findReligionOption(meta.group, customOptions);
  if (!opt) return Boolean(meta.group.trim());
  if (opt.requiresSpecific) {
    return Boolean((meta.specificReligion || '').trim());
  }
  return true;
}

export function parseReligionFromValue(
  rawValue: unknown,
  savedMeta?: StructuredReligionMeta | null,
  customOptions?: GuidedChoiceOption[] | null
): StructuredReligionMeta | null {
  if (savedMeta && savedMeta.group) {
    return {
      group: savedMeta.group,
      specificReligion: savedMeta.specificReligion?.trim() || undefined,
    };
  }
  if (typeof rawValue !== 'string' || !rawValue.trim()) return null;
  const trimmed = rawValue.trim();

  const sepMatch = trimmed.match(/^(.+?)\s+[—–-]\s+(.+)$/);
  if (sepMatch) {
    const matched = findReligionOption(sepMatch[1], customOptions);
    if (matched) {
      return {
        group: matched.value,
        specificReligion: sepMatch[2].trim(),
      };
    }
    return {
      group: sepMatch[1].trim(),
      specificReligion: sepMatch[2].trim(),
    };
  }

  const exact = findReligionOption(trimmed, customOptions);
  if (exact) {
    return { group: exact.value };
  }

  return null;
}

export function validateStructuredReligion(
  meta: StructuredReligionMeta | null | undefined,
  rawValue: unknown,
  fieldLabel: string,
  customOptions?: GuidedChoiceOption[] | null
): string | null {
  const parsed = parseReligionFromValue(rawValue, meta, customOptions);
  if (!parsed || !parsed.group) {
    return `Please select your religion for "${fieldLabel}".`;
  }
  const opt = findReligionOption(parsed.group, customOptions);
  if (opt?.requiresSpecific && !(parsed.specificReligion || '').trim()) {
    return `Please select or specify your religion/denomination under "${parsed.group}" for "${fieldLabel}".`;
  }
  return null;
}

export function getReligionAnalyticsLabels(
  rawValue: string,
  savedMeta?: StructuredReligionMeta | null,
  customOptions?: GuidedChoiceOption[] | null
): {
  groupLabel: string;
  specificLabel: string;
} {
  const parsed = parseReligionFromValue(rawValue, savedMeta, customOptions);
  if (parsed) {
    const opt = findReligionOption(parsed.group, customOptions);
    const specific = (parsed.specificReligion || '').trim();
    if (opt?.requiresSpecific && specific) {
      return {
        groupLabel: parsed.group,
        specificLabel: opt.shortTag ? `${specific} (${opt.shortTag})` : specific,
      };
    }
    return {
      groupLabel: parsed.group,
      specificLabel: parsed.group,
    };
  }

  const fallback = rawValue.trim() || 'Unspecified';
  return {
    groupLabel: fallback,
    specificLabel: fallback,
  };
}
