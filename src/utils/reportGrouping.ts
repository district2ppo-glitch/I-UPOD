import {
  CoupleRecord,
  FormQuestionField,
  ReportCategoryGroupRule,
  ReportGroupingConfig,
  ReportNumericBracketRule,
} from '../types';
import { calculateAge } from './pmocUtils';
import {
  StructuredAddressMeta,
  normalizeLguKey,
  parseAddressFromValue,
} from '../data/phAddressData';
import {
  StructuredOccupationMeta,
  parseOccupationFromValue,
} from '../data/occupationData';
import {
  StructuredReligionMeta,
  parseReligionFromValue,
} from '../data/religionData';

export interface GroupedBucketResult {
  label: string;
  orderIndex: number;
}

export function getOccupationEmploymentPreset(): ReportGroupingConfig {
  return {
    enabled: true,
    mode: 'category_map',
    categoryGroups: [
      {
        id: 'grp_employed',
        label: 'Currently Employed',
        matchValues: [
          'Government Employee',
          'Private Employee',
          'Farmer',
          'Fisherfolk',
          'Laborer',
          'Vendor',
          'Practice of Profession',
          'Business',
        ],
      },
      {
        id: 'grp_student',
        label: 'Student',
        matchValues: ['Student'],
      },
      {
        id: 'grp_unemployed',
        label: 'Unemployed',
        matchValues: ['Housekeeper', 'Housewife', 'None', 'Unemployed'],
      },
    ],
    unmatchedLabel: '',
    blankLabel: '',
  };
}

export function getIncomeBracketsPreset(): ReportGroupingConfig {
  return {
    enabled: true,
    mode: 'numeric_brackets',
    blankLabel: 'No Income',
    numericBrackets: [
      { id: 'inc_0', label: 'No Income', min: 0, max: 0 },
      { id: 'inc_1', label: 'Under ₱5,000', min: 1, max: 4999 },
      { id: 'inc_2', label: '₱5,000 – ₱9,999', min: 5000, max: 9999 },
      { id: 'inc_3', label: '₱10,000 – ₱19,999', min: 10000, max: 19999 },
      { id: 'inc_4', label: '₱20,000 – ₱49,999', min: 20000, max: 49999 },
      { id: 'inc_5', label: '₱50,000 and above', min: 50000, max: null },
    ],
  };
}

export function getAgeBracketsPreset(): ReportGroupingConfig {
  return {
    enabled: true,
    mode: 'numeric_brackets',
    blankLabel: '',
    numericBrackets: [
      { id: 'age_u18', label: 'Under 18', min: null, max: 17 },
      { id: 'age_18_19', label: '18–19', min: 18, max: 19 },
      { id: 'age_20_24', label: '20–24', min: 20, max: 24 },
      { id: 'age_25_29', label: '25–29', min: 25, max: 29 },
      { id: 'age_30_34', label: '30–34', min: 30, max: 34 },
      { id: 'age_35_39', label: '35–39', min: 35, max: 39 },
      { id: 'age_40_plus', label: '40 and above', min: 40, max: null },
    ],
  };
}

export function getScaleGroupingPreset(): ReportGroupingConfig {
  return {
    enabled: true,
    mode: 'numeric_brackets',
    blankLabel: '',
    numericBrackets: [
      { id: 'scale_low', label: 'Low (1–2)', min: 1, max: 2 },
      { id: 'scale_mid', label: 'Neutral (3)', min: 3, max: 3 },
      { id: 'scale_high', label: 'High (4–5)', min: 4, max: 5 },
    ],
  };
}

export function getReligionBroadPreset(): ReportGroupingConfig {
  return {
    enabled: true,
    mode: 'category_map',
    categoryGroups: [
      { id: 'rel_rc', label: 'Roman Catholic', matchValues: ['Roman Catholic'] },
      {
        id: 'rel_other_chr',
        label: 'Other Christian',
        matchValues: ['Protestant', 'Iglesia ni Cristo', 'Born Again', 'Aglipay'],
      },
      { id: 'rel_islam', label: 'Islam', matchValues: ['Islam'] },
      { id: 'rel_other', label: 'Other / No Religion', matchValues: ['No Religion', 'Other'] },
    ],
    unmatchedLabel: '',
    blankLabel: '',
  };
}

export function getAddressScopePreset(): ReportGroupingConfig {
  return {
    enabled: true,
    mode: 'address_scope',
    localResidentLabel: 'Local Resident',
    otherIloiloLabel: 'Other Iloilo Municipality / City',
    otherPhLabel: 'Other PH Province / City',
    foreignLabel: 'Abroad / Foreign',
  };
}

export function getDateQuarterPreset(): ReportGroupingConfig {
  return {
    enabled: true,
    mode: 'date_quarter',
  };
}

export function getDefaultReportGroupingForField(
  field: Pick<FormQuestionField, 'type' | 'label' | 'options' | 'guidedOptions'>
): ReportGroupingConfig {
  const lowerLabel = (field.label || '').toLowerCase();

  if (field.type === 'occupation_sector') {
    return getOccupationEmploymentPreset();
  }
  if (field.type === 'religion_group') {
    return getReligionBroadPreset();
  }
  if (field.type === 'date_birthdate_auto_age') {
    return getAgeBracketsPreset();
  }
  if (field.type === 'scale_1_5') {
    return getScaleGroupingPreset();
  }
  if (field.type === 'address_ph_foreign') {
    return getAddressScopePreset();
  }
  if (field.type === 'date') {
    return getDateQuarterPreset();
  }
  if (field.type === 'number') {
    if (
      lowerLabel.includes('income') ||
      lowerLabel.includes('salary') ||
      lowerLabel.includes('earn') ||
      lowerLabel.includes('wage') ||
      lowerLabel.includes('peso')
    ) {
      return getIncomeBracketsPreset();
    }
    return {
      enabled: true,
      mode: 'numeric_brackets',
      blankLabel: '',
      numericBrackets: [
        { id: 'num_0', label: '0 / None', min: 0, max: 0 },
        { id: 'num_1', label: '1 – 2', min: 1, max: 2 },
        { id: 'num_2', label: '3 – 5', min: 3, max: 5 },
        { id: 'num_3', label: '6 and above', min: 6, max: null },
      ],
    };
  }

  // Choice / text questions default to category_map
  if (
    lowerLabel.includes('education') ||
    lowerLabel.includes('school') ||
    lowerLabel.includes('attainment')
  ) {
    return {
      enabled: true,
      mode: 'category_map',
      categoryGroups: [
        {
          id: 'edu_elem',
          label: 'Elementary',
          matchValues: ['Elementary Level', 'Elementary Graduate'],
        },
        {
          id: 'edu_hs',
          label: 'High School',
          matchValues: [
            'High School Level',
            'High School Graduate',
            'Junior High School',
            'Senior High School',
          ],
        },
        {
          id: 'edu_voc',
          label: 'Vocational / Tech-Voc',
          matchValues: ['Vocational', 'Tech-Voc', 'TESDA'],
        },
        {
          id: 'edu_col',
          label: 'College / Higher Ed',
          matchValues: ['College Level', 'College Graduate', 'Post-Graduate', 'Post Graduate'],
        },
      ],
      unmatchedLabel: '',
      blankLabel: '',
    };
  }

  return {
    enabled: true,
    mode: 'category_map',
    categoryGroups: [
      {
        id: `grp_${Date.now()}_1`,
        label: 'Group 1',
        matchValues: field.options && field.options.length > 0 ? [field.options[0]] : [],
      },
      {
        id: `grp_${Date.now()}_2`,
        label: 'Group 2',
        matchValues: field.options && field.options.length > 1 ? [field.options[1]] : [],
      },
    ],
    unmatchedLabel: '',
    blankLabel: '',
  };
}

function parseFlexibleNumber(raw: string): number | null {
  const cleaned = String(raw || '')
    .replace(/[₱$,\s]/g, '')
    .replace(/^php/i, '')
    .trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function buildComparableValueSet(
  rawValue: string,
  field: FormQuestionField,
  bag: Record<string, any>
): string[] {
  const tokens = new Set<string>();
  const trimmed = rawValue.trim().toLowerCase();
  if (trimmed) tokens.add(trimmed);

  // Split canonical 2-step strings like "Government Employee — Engineer" or "Other — None"
  const parts = trimmed.split(/\s+—\s+/);
  if (parts.length >= 2) {
    if (parts[0].trim()) tokens.add(parts[0].trim());
    const rest = parts.slice(1).join(' — ').trim();
    if (rest) tokens.add(rest);
  }

  if (field.type === 'occupation_sector') {
    const savedMeta =
      bag.__occupationMeta && typeof bag.__occupationMeta === 'object'
        ? (bag.__occupationMeta[field.id] as StructuredOccupationMeta | undefined)
        : undefined;
    const parsed = parseOccupationFromValue(rawValue, savedMeta, field.guidedOptions);
    if (parsed?.sector) tokens.add(parsed.sector.trim().toLowerCase());
    if (parsed?.specificWork) tokens.add(parsed.specificWork.trim().toLowerCase());
  } else if (field.type === 'religion_group') {
    const savedMeta =
      bag.__religionMeta && typeof bag.__religionMeta === 'object'
        ? (bag.__religionMeta[field.id] as StructuredReligionMeta | undefined)
        : undefined;
    const parsed = parseReligionFromValue(rawValue, savedMeta, field.guidedOptions);
    if (parsed?.group) tokens.add(parsed.group.trim().toLowerCase());
    if (parsed?.specificReligion) tokens.add(parsed.specificReligion.trim().toLowerCase());
  }

  return Array.from(tokens);
}

export function resolveReportGroupedBucket(
  rawValue: string,
  field: FormQuestionField,
  bag: Record<string, any>,
  activeMunicipalityName?: string | null
): GroupedBucketResult | null {
  const cfg = field.reportGrouping;
  if (!cfg || !cfg.enabled) return null;

  if (cfg.mode === 'category_map') {
    const groups: ReportCategoryGroupRule[] = cfg.categoryGroups || [];
    const tokens = buildComparableValueSet(rawValue, field, bag);

    for (let idx = 0; idx < groups.length; idx++) {
      const grp = groups[idx];
      const lbl = (grp.label || '').trim();
      if (!lbl) continue;
      const matches = (grp.matchValues || [])
        .map((m) => m.trim().toLowerCase())
        .filter(Boolean);
      if (matches.some((m) => tokens.includes(m))) {
        return { label: lbl, orderIndex: idx };
      }
    }

    const fallback = (cfg.unmatchedLabel || '').trim();
    if (fallback) {
      return { label: fallback, orderIndex: groups.length + 10 };
    }
    // Keep original clean label if unmatched
    return { label: rawValue.trim(), orderIndex: groups.length + 100 };
  }

  if (cfg.mode === 'numeric_brackets') {
    const brackets: ReportNumericBracketRule[] = cfg.numericBrackets || [];
    const numVal =
      field.type === 'date_birthdate_auto_age'
        ? calculateAge(rawValue)
        : parseFlexibleNumber(rawValue);

    if (numVal === null) {
      const lower = rawValue.trim().toLowerCase();
      if (
        cfg.blankLabel?.trim() &&
        (lower === 'none' || lower === 'n/a' || lower === 'not applicable' || lower === 'no income')
      ) {
        const blankIdx = brackets.findIndex(
          (b) => b.label.trim().toLowerCase() === cfg.blankLabel!.trim().toLowerCase()
        );
        return {
          label: cfg.blankLabel.trim(),
          orderIndex: blankIdx >= 0 ? blankIdx : -1,
        };
      }
      return { label: rawValue.trim() || 'Unspecified', orderIndex: brackets.length + 100 };
    }

    for (let idx = 0; idx < brackets.length; idx++) {
      const b = brackets[idx];
      const lbl = (b.label || '').trim();
      if (!lbl) continue;
      const meetsMin = b.min === null || b.min === undefined || numVal >= b.min;
      const meetsMax = b.max === null || b.max === undefined || numVal <= b.max;
      if (meetsMin && meetsMax) {
        return { label: lbl, orderIndex: idx };
      }
    }

    return { label: String(numVal), orderIndex: brackets.length + 100 };
  }

  if (cfg.mode === 'address_scope') {
    const savedMeta =
      bag.__addressMeta && typeof bag.__addressMeta === 'object'
        ? (bag.__addressMeta[field.id] as StructuredAddressMeta | undefined)
        : undefined;
    const parsed = parseAddressFromValue(rawValue, savedMeta);
    const localLabel = (cfg.localResidentLabel || 'Local Resident').trim();
    const otherIloiloLabel = (cfg.otherIloiloLabel || 'Other Iloilo Municipality / City').trim();
    const otherPhLabel = (cfg.otherPhLabel || 'Other PH Province / City').trim();
    const foreignLabel = (cfg.foreignLabel || 'Abroad / Foreign').trim();

    if (!parsed) {
      return { label: otherPhLabel, orderIndex: 2 };
    }
    if (parsed.residency === 'foreign' || parsed.locationKind === 'foreign') {
      return { label: foreignLabel, orderIndex: 3 };
    }
    if (parsed.locationKind === 'iloilo_muni') {
      const isLocal =
        Boolean(activeMunicipalityName) &&
        normalizeLguKey(parsed.municipality) === normalizeLguKey(activeMunicipalityName);
      if (isLocal) {
        return { label: localLabel, orderIndex: 0 };
      }
      return { label: otherIloiloLabel, orderIndex: 1 };
    }
    if (parsed.locationKind === 'iloilo_city') {
      const isLocal =
        Boolean(activeMunicipalityName) &&
        normalizeLguKey(activeMunicipalityName) === normalizeLguKey('Iloilo City');
      return isLocal
        ? { label: localLabel, orderIndex: 0 }
        : { label: otherIloiloLabel, orderIndex: 1 };
    }
    return { label: otherPhLabel, orderIndex: 2 };
  }

  if (cfg.mode === 'date_quarter') {
    const parsed = new Date(rawValue);
    if (!Number.isNaN(parsed.getTime())) {
      const year = parsed.getFullYear();
      const quarter = Math.floor(parsed.getMonth() / 3) + 1;
      return {
        label: `Q${quarter} ${year}`,
        orderIndex: year * 10 + quarter,
      };
    }
    return { label: rawValue.trim(), orderIndex: 999999 };
  }

  return null;
}

/**
 * Checks if a partner actually participated/submitted this stage, so that
 * blankLabel (e.g. "No Income" for hidden/skipped Estimated Income) only counts
 * submitted respondents and never unsubmitted pending records.
 */
export function hasPartnerParticipatedInStage(
  couple: CoupleRecord,
  who: 'groom' | 'bride',
  stage: 'part1_pre_intake' | 'part2_office_exam'
): boolean {
  if (stage === 'part2_office_exam') {
    if (who === 'groom') {
      if (couple.intake.part2GroomSubmittedAt) return true;
      const bag = couple.intake.part2GroomAnswers || {};
      return Object.keys(bag).some((k) => !k.startsWith('__'));
    } else {
      if (couple.intake.part2BrideSubmittedAt) return true;
      const bag = couple.intake.part2BrideAnswers || {};
      return Object.keys(bag).some((k) => !k.startsWith('__'));
    }
  }

  if (who === 'groom') {
    if (couple.intake.groomSubmittedAt) return true;
    const bag = couple.intake.groomAnswers || {};
    return Object.keys(bag).some((k) => !k.startsWith('__'));
  } else {
    if (couple.intake.brideSubmittedAt) return true;
    const bag = couple.intake.brideAnswers || {};
    return Object.keys(bag).some((k) => !k.startsWith('__'));
  }
}

export function getBlankBucketOrderIndex(cfg: ReportGroupingConfig): number {
  const blank = (cfg.blankLabel || '').trim().toLowerCase();
  if (!blank) return -1;
  if (cfg.mode === 'numeric_brackets' && cfg.numericBrackets) {
    const idx = cfg.numericBrackets.findIndex(
      (b) => b.label.trim().toLowerCase() === blank
    );
    if (idx >= 0) return idx;
  }
  if (cfg.mode === 'category_map' && cfg.categoryGroups) {
    const idx = cfg.categoryGroups.findIndex(
      (g) => g.label.trim().toLowerCase() === blank
    );
    if (idx >= 0) return idx;
  }
  return -1;
}
