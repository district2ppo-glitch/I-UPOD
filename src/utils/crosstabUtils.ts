import {
  CoupleRecord,
  FormQuestionField,
  FormTemplate,
  Municipality,
} from '../types';
import { calculateAge, isMatrixAnswerObject, parseMatrixAnswerValue } from './pmocUtils';
import {
  getDefaultReportGroupingForField,
  hasPartnerParticipatedInStage,
  resolveReportGroupedBucket,
} from './reportGrouping';
import {
  StructuredAddressMeta,
  getAddressAnalyticsLabels,
} from '../data/phAddressData';
import {
  StructuredOccupationMeta,
  getOccupationAnalyticsLabels,
} from '../data/occupationData';
import {
  StructuredReligionMeta,
  getReligionAnalyticsLabels,
} from '../data/religionData';

/**
 * Lively, high-contrast categorical color palette for dashboard crosstabs & graphs.
 */
export const LIVELY_CROSSTAB_COLORS = [
  '#0EA5E9', // Vivid Sky Blue
  '#F97316', // Vibrant Tangerine
  '#10B981', // Crisp Emerald
  '#EC4899', // Lively Rose Pink
  '#8B5CF6', // Electric Violet
  '#F59E0B', // Sunny Amber
  '#14B8A6', // Bright Teal
  '#EF4444', // Coral Red
  '#6366F1', // Royal Indigo
  '#84CC16', // Fresh Lime
];

export type BuiltinDimensionId =
  | '__party'
  | '__age_bracket'
  | '__pmoc_track'
  | '__municipality'
  | '__status';

export type CrosstabDimensionId = BuiltinDimensionId | `q:${string}`;

export interface CrosstabDimensionOption {
  id: CrosstabDimensionId;
  label: string;
  shortLabel: string;
  group: 'Core Couple Profile' | 'Part 1 Intake Questions' | 'Part 2 Exam Questions';
  field?: FormQuestionField;
  answeredCount: number;
  supportsCouplePair: boolean;
}

export interface CrosstabCell {
  rowKey: string;
  colKey: string;
  count: number;
  rowPct: number;
  colPct: number;
  totalPct: number;
}

export interface CrosstabMatrixResult {
  rowDimension: CrosstabDimensionOption;
  colDimension: CrosstabDimensionOption;
  unitLabel: 'partners' | 'couples';
  rowLabels: string[];
  colLabels: string[];
  /** counts[rowIdx][colIdx] */
  cells: CrosstabCell[][];
  rowTotals: number[];
  colTotals: number[];
  grandTotal: number;
  maxCellCount: number;
  maxRowPct: number;
  isPairAlignment: boolean;
  samePairCount: number;
  samePairPct: number;
  insights: Array<{
    tone: 'sky' | 'emerald' | 'amber' | 'pink' | 'violet';
    title: string;
    detail: string;
  }>;
}

export interface CrosstabPreset {
  id: string;
  label: string;
  description: string;
  mode: 'individual' | 'couple_pair';
  rowId: CrosstabDimensionId;
  colId: CrosstabDimensionId;
  accent: string;
}

function getAgeBracketFromAge(age: number | null): { label: string; order: number } | null {
  if (age === null || !Number.isFinite(age) || age <= 0) return null;
  if (age < 18) return { label: 'Under 18 (RA 11596)', order: 0 };
  if (age <= 20) return { label: '18–20 (Consent)', order: 1 };
  if (age <= 25) return { label: '21–25 (Advice)', order: 2 };
  if (age <= 30) return { label: '26–30', order: 3 };
  if (age <= 39) return { label: '31–39', order: 4 };
  return { label: '40+', order: 5 };
}

function resolvePartnerAgeForCouple(
  cp: CoupleRecord,
  who: 'groom' | 'bride',
  birthFieldIds: string[]
): number | null {
  const direct = who === 'groom' ? cp.groomAge : cp.brideAge;
  if (typeof direct === 'number' && Number.isFinite(direct) && direct > 0) return direct;
  const bag = who === 'groom' ? cp.intake.groomAnswers : cp.intake.brideAnswers;
  if (bag) {
    for (const fid of birthFieldIds) {
      const raw = bag[fid];
      if (typeof raw === 'string' && raw.trim()) {
        const computed = calculateAge(raw);
        if (computed !== null) return computed;
      }
    }
  }
  return null;
}

function resolveCoupleTrack(
  cp: CoupleRecord,
  birthFieldIds: string[]
): { label: string; order: number } {
  const gAge = resolvePartnerAgeForCouple(cp, 'groom', birthFieldIds);
  const bAge = resolvePartnerAgeForCouple(cp, 'bride', birthFieldIds);
  const ages = [gAge, bAge].filter((a): a is number => a !== null);
  if (ages.some((a) => a < 18)) {
    return { label: 'Under-18 Flagged', order: 0 };
  }
  if (ages.some((a) => a >= 18 && a <= 25)) {
    return { label: 'PMO + PMC (18–25)', order: 1 };
  }
  if (ages.length > 0) {
    return { label: 'Standard PMO (26+)', order: 2 };
  }
  return { label: 'Age Unrecorded', order: 3 };
}

function resolveStatusBucket(cp: CoupleRecord): { label: string; order: number } {
  if (cp.certificate || cp.status === 'Certificate Issued') {
    return { label: 'Certificate Issued', order: 5 };
  }
  if (cp.status === 'Scheduled' || cp.scheduledSessionId) {
    return { label: 'Scheduled', order: 4 };
  }
  if (cp.intake.part2GroomSubmittedAt && cp.intake.part2BrideSubmittedAt) {
    return { label: 'Part 2 Sealed', order: 3 };
  }
  if (cp.status === 'Conflict Detected') {
    return { label: 'Conflict Detected', order: 2 };
  }
  if (cp.intake.groomSubmittedAt && cp.intake.brideSubmittedAt) {
    return { label: 'Part 1 Complete', order: 1 };
  }
  return { label: 'Intake Pending', order: 0 };
}

function extractQuestionValuesForPartner(
  cp: CoupleRecord,
  who: 'groom' | 'bride',
  field: FormQuestionField,
  useGroupedSummary: boolean,
  activeMunicipalityName?: string | null
): Array<{ label: string; order: number }> {
  const stage = field.stage || 'part1_pre_intake';
  const bag =
    stage === 'part2_office_exam'
      ? who === 'groom'
        ? cp.intake.part2GroomAnswers || {}
        : cp.intake.part2BrideAnswers || {}
      : who === 'groom'
      ? cp.intake.groomAnswers || {}
      : cp.intake.brideAnswers || {};

  const rawVal = bag[field.id];

  // Skip name/signature/long-essay free-text that aren't categorical unless short
  if (isMatrixAnswerObject(rawVal)) {
    const parsed = parseMatrixAnswerValue(rawVal);
    const ratings = Object.values(parsed)
      .map((e) => e.rating?.trim())
      .filter((r): r is string => Boolean(r));
    if (ratings.length === 0) return [];
    // Use dominant / first rating for matrix summary
    const freq = new Map<string, number>();
    for (const r of ratings) freq.set(r, (freq.get(r) || 0) + 1);
    const top = Array.from(freq.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
    return top ? [{ label: top, order: 50 }] : [];
  }

  const rawList: string[] = Array.isArray(rawVal)
    ? rawVal.map((v) => String(v).trim()).filter(Boolean)
    : rawVal !== undefined && rawVal !== null && String(rawVal).trim()
    ? [String(rawVal).trim()]
    : [];

  // Use explicit reportGrouping OR smart default grouping in grouped summary mode for numeric/occupation/religion/address/age/education
  const explicitGrouping = field.reportGrouping?.enabled ? field.reportGrouping : undefined;
  const shouldUseSmartDefault =
    useGroupedSummary &&
    !explicitGrouping &&
    (field.type === 'occupation_sector' ||
      field.type === 'religion_group' ||
      field.type === 'date_birthdate_auto_age' ||
      field.type === 'address_ph_foreign' ||
      field.type === 'number' ||
      field.type === 'scale_1_5');

  const effectiveGrouping = useGroupedSummary
    ? explicitGrouping || (shouldUseSmartDefault ? getDefaultReportGroupingForField(field) : undefined)
    : undefined;

  if (rawList.length === 0) {
    const blankLbl = effectiveGrouping?.blankLabel?.trim();
    if (blankLbl && hasPartnerParticipatedInStage(cp, who, stage)) {
      return [{ label: blankLbl, order: 0 }];
    }
    return [];
  }

  const out: Array<{ label: string; order: number }> = [];
  for (const v of rawList) {
    if (effectiveGrouping) {
      const grouped = resolveReportGroupedBucket(
        v,
        { ...field, reportGrouping: effectiveGrouping },
        bag,
        activeMunicipalityName
      );
      if (grouped) {
        out.push({ label: grouped.label, order: grouped.orderIndex });
        continue;
      }
    }

    if (field.type === 'occupation_sector') {
      const savedMeta =
        bag.__occupationMeta && typeof bag.__occupationMeta === 'object'
          ? (bag.__occupationMeta[field.id] as StructuredOccupationMeta | undefined)
          : undefined;
      const { sectorLabel, specificWorkLabel } = getOccupationAnalyticsLabels(
        v,
        savedMeta,
        field.guidedOptions
      );
      out.push({ label: useGroupedSummary ? sectorLabel : specificWorkLabel || sectorLabel, order: 50 });
    } else if (field.type === 'religion_group') {
      const savedMeta =
        bag.__religionMeta && typeof bag.__religionMeta === 'object'
          ? (bag.__religionMeta[field.id] as StructuredReligionMeta | undefined)
          : undefined;
      const { groupLabel, specificLabel } = getReligionAnalyticsLabels(
        v,
        savedMeta,
        field.guidedOptions
      );
      out.push({ label: useGroupedSummary ? groupLabel : specificLabel || groupLabel, order: 50 });
    } else if (field.type === 'address_ph_foreign') {
      const savedMeta =
        bag.__addressMeta && typeof bag.__addressMeta === 'object'
          ? (bag.__addressMeta[field.id] as StructuredAddressMeta | undefined)
          : undefined;
      const { municipalityLabel, barangayLabel } = getAddressAnalyticsLabels(
        v,
        savedMeta,
        activeMunicipalityName
      );
      out.push({
        label: useGroupedSummary ? municipalityLabel : barangayLabel || municipalityLabel,
        order: 50,
      });
    } else if (field.type === 'date_birthdate_auto_age') {
      const age = calculateAge(v);
      const b = getAgeBracketFromAge(age);
      if (b) out.push(b);
    } else if (field.type === 'scale_1_5') {
      const n = Number(v);
      out.push({ label: `Rating ${v}`, order: Number.isFinite(n) ? n : 50 });
    } else if (field.type === 'date') {
      const d = new Date(v);
      if (!Number.isNaN(d.getTime())) {
        out.push({
          label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
          order: d.getFullYear() * 100 + d.getMonth(),
        });
      }
    } else {
      const optIdx = field.options?.findIndex(
        (o) => o.trim().toLowerCase() === v.toLowerCase()
      );
      out.push({
        label: v.length > 36 ? `${v.slice(0, 34)}…` : v,
        order: optIdx !== undefined && optIdx >= 0 ? optIdx : 50,
      });
    }
  }

  return out;
}

function isFieldSuitableForCrosstab(field: FormQuestionField): boolean {
  const lower = (field.label || '').toLowerCase();
  // Exclude personal identifiers (names, phone, email, contact, remarks)
  if (
    field.type === 'text' ||
    field.type === 'textarea'
  ) {
    if (
      /name|contact|mobile|phone|email|remarks|notes|specify|other|signature|id number/i.test(lower)
    ) {
      return false;
    }
    // Only allow text fields if explicitly configured with reportGrouping
    return Boolean(field.reportGrouping?.enabled);
  }
  return true;
}

function shortenLabel(label: string, maxLen = 38): string {
  const cleaned = label.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1)}…`;
}

/**
 * Collects all built-in + encoded couple questionnaire dimensions that have actual data.
 */
export function collectCrosstabDimensions(
  couples: CoupleRecord[],
  forms: FormTemplate[],
  activeForm: FormTemplate,
  municipalities: Municipality[]
): CrosstabDimensionOption[] {
  const options: CrosstabDimensionOption[] = [];

  // Build deduplicated field catalog prioritizing activeForm
  const fieldMap = new Map<string, FormQuestionField>();
  for (const f of activeForm.fields) fieldMap.set(f.id, f);
  for (const tmpl of forms) {
    for (const f of tmpl.fields) {
      if (!fieldMap.has(f.id)) fieldMap.set(f.id, f);
    }
  }
  const allFields = Array.from(fieldMap.values());
  const birthFieldIds = allFields
    .filter((f) => f.type === 'date_birthdate_auto_age')
    .map((f) => f.id);

  // Built-in core dimensions
  const totalPartners = couples.length * 2;
  options.push({
    id: '__party',
    label: 'Partner (Groom vs Bride)',
    shortLabel: 'Partner',
    group: 'Core Couple Profile',
    answeredCount: totalPartners,
    supportsCouplePair: false,
  });

  let ageCount = 0;
  for (const cp of couples) {
    if (resolvePartnerAgeForCouple(cp, 'groom', birthFieldIds) !== null) ageCount++;
    if (resolvePartnerAgeForCouple(cp, 'bride', birthFieldIds) !== null) ageCount++;
  }
  options.push({
    id: '__age_bracket',
    label: 'Legal Age Bracket',
    shortLabel: 'Age Bracket',
    group: 'Core Couple Profile',
    answeredCount: ageCount,
    supportsCouplePair: true,
  });

  options.push({
    id: '__pmoc_track',
    label: 'PMOC Track (18–25 PMC vs 26+ PMO)',
    shortLabel: 'PMOC Track',
    group: 'Core Couple Profile',
    answeredCount: totalPartners,
    supportsCouplePair: false,
  });

  options.push({
    id: '__status',
    label: 'PMOC Workflow Stage',
    shortLabel: 'Workflow Stage',
    group: 'Core Couple Profile',
    answeredCount: totalPartners,
    supportsCouplePair: false,
  });

  const activeMuniIds = new Set(couples.map((c) => c.municipalityId));
  if (municipalities.length >= 2 && activeMuniIds.size >= 1) {
    options.push({
      id: '__municipality',
      label: 'Municipality (LGU)',
      shortLabel: 'Municipality',
      group: 'Core Couple Profile',
      answeredCount: totalPartners,
      supportsCouplePair: false,
    });
  }

  // Dynamic encoded form questions
  for (const field of allFields) {
    if (!isFieldSuitableForCrosstab(field)) continue;
    // Avoid duplicating birthday as both built-in Legal Age Bracket and raw birthdate question
    if (field.type === 'date_birthdate_auto_age') continue;

    let answeredCount = 0;
    const stage = field.stage || 'part1_pre_intake';
    for (const cp of couples) {
      const gBag =
        stage === 'part2_office_exam'
          ? cp.intake.part2GroomAnswers || {}
          : cp.intake.groomAnswers || {};
      const bBag =
        stage === 'part2_office_exam'
          ? cp.intake.part2BrideAnswers || {}
          : cp.intake.brideAnswers || {};

      const hasVal = (v: unknown) => {
        if (v === undefined || v === null) return false;
        if (Array.isArray(v)) return v.length > 0;
        if (isMatrixAnswerObject(v)) {
          return Object.values(parseMatrixAnswerValue(v)).some((e) => Boolean(e.rating?.trim()));
        }
        return String(v).trim().length > 0;
      };
      if (hasVal(gBag[field.id])) answeredCount++;
      if (hasVal(bBag[field.id])) answeredCount++;
    }

    if (answeredCount > 0) {
      options.push({
        id: `q:${field.id}`,
        label: field.label,
        shortLabel: shortenLabel(field.label, 30),
        group:
          stage === 'part2_office_exam'
            ? 'Part 2 Exam Questions'
            : 'Part 1 Intake Questions',
        field,
        answeredCount,
        supportsCouplePair: field.audience === 'both',
      });
    }
  }

  return options;
}

/**
 * Builds useful 1-click presets tailored to the actual encoded couple data in scope.
 */
export function buildSmartCrosstabPresets(
  dimensions: CrosstabDimensionOption[]
): CrosstabPreset[] {
  const findByPattern = (re: RegExp, typeMatch?: FormQuestionField['type']) =>
    dimensions.find(
      (d) =>
        d.field &&
        ((typeMatch && d.field.type === typeMatch) || re.test(d.label.toLowerCase()))
    );

  const occDim = findByPattern(/occupation|employment|work|job/, 'occupation_sector');
  const eduDim = findByPattern(/education|attainment|school/);
  const incDim = findByPattern(/income|salary|earn|wage|monthly/);
  const relDim = findByPattern(/religion|faith|denomination/, 'religion_group');
  const addrDim = findByPattern(/address|residence|residency/, 'address_ph_foreign');
  const fpDim = findByPattern(/family planning|children|contracept|living together|cohabit|pregnant/);
  const muniDim = dimensions.find((d) => d.id === '__municipality');
  const firstQ = dimensions.find((d) => d.id.startsWith('q:'));

  const presets: CrosstabPreset[] = [];

  if (occDim) {
    presets.push({
      id: 'age_x_occ',
      label: 'Age × Occupation',
      description: 'Compare youth (18–25) vs 26+ employment & livelihood readiness',
      mode: 'individual',
      rowId: '__age_bracket',
      colId: occDim.id,
      accent: '#0EA5E9',
    });
  }

  if (eduDim && incDim) {
    presets.push({
      id: 'edu_x_inc',
      label: 'Education × Income',
      description: 'Compare educational attainment across monthly income brackets',
      mode: 'individual',
      rowId: eduDim.id,
      colId: incDim.id,
      accent: '#10B981',
    });
  } else if (eduDim) {
    presets.push({
      id: 'party_x_edu',
      label: 'Groom vs Bride × Education',
      description: 'Side-by-side comparison of Groom & Bride educational attainment',
      mode: 'individual',
      rowId: '__party',
      colId: eduDim.id,
      accent: '#10B981',
    });
  } else if (incDim) {
    presets.push({
      id: 'party_x_inc',
      label: 'Groom vs Bride × Income',
      description: 'Compare Groom and Bride monthly income brackets',
      mode: 'individual',
      rowId: '__party',
      colId: incDim.id,
      accent: '#10B981',
    });
  }

  if (fpDim) {
    presets.push({
      id: 'age_x_fp',
      label: `Age × ${fpDim.shortLabel}`,
      description: 'Spot youth counseling patterns across age brackets',
      mode: 'individual',
      rowId: '__age_bracket',
      colId: fpDim.id,
      accent: '#EC4899',
    });
  } else if (relDim) {
    presets.push({
      id: 'pair_rel',
      label: 'Groom × Bride Religion',
      description: 'See same-faith vs mixed-faith couple pairings',
      mode: 'couple_pair',
      rowId: relDim.id,
      colId: relDim.id,
      accent: '#8B5CF6',
    });
  } else if (addrDim) {
    presets.push({
      id: 'party_x_addr',
      label: 'Groom vs Bride × Residence',
      description: 'Local residents vs other municipalities / abroad',
      mode: 'individual',
      rowId: '__party',
      colId: addrDim.id,
      accent: '#14B8A6',
    });
  }

  // Always include a Couple-Pair Groom × Bride Age Alignment preset
  presets.push({
    id: 'pair_age',
    label: 'Groom × Bride Age Match',
    description: 'Cross-tabulate Groom age bracket against Bride age bracket per couple',
    mode: 'couple_pair',
    rowId: '__age_bracket',
    colId: '__age_bracket',
    accent: '#F97316',
  });

  if (muniDim) {
    presets.push({
      id: 'muni_x_track',
      label: 'Municipality × PMOC Track',
      description: 'Compare 18–25 PMC vs 26+ PMO caseload across LGUs',
      mode: 'individual',
      rowId: '__municipality',
      colId: '__pmoc_track',
      accent: '#6366F1',
    });
  } else if (firstQ && !presets.some((p) => p.colId === firstQ.id)) {
    presets.push({
      id: 'party_x_firstq',
      label: `Groom vs Bride × ${firstQ.shortLabel}`,
      description: 'Compare Groom and Bride answers side by side',
      mode: 'individual',
      rowId: '__party',
      colId: firstQ.id,
      accent: '#8B5CF6',
    });
  }

  // Fallback universal preset if very few dimensions
  if (presets.length < 2) {
    presets.unshift({
      id: 'party_x_age',
      label: 'Groom vs Bride × Age',
      description: 'Compare legal age distribution between Grooms and Brides',
      mode: 'individual',
      rowId: '__party',
      colId: '__age_bracket',
      accent: '#0EA5E9',
    });
  }

  return presets.slice(0, 5);
}

function resolveDimensionValues(
  cp: CoupleRecord,
  who: 'groom' | 'bride',
  dim: CrosstabDimensionOption,
  birthFieldIds: string[],
  muniNameById: Map<string, string>,
  useGroupedSummary: boolean,
  activeMunicipalityName?: string | null
): Array<{ label: string; order: number }> {
  if (dim.id === '__party') {
    return [{ label: who === 'groom' ? 'Groom' : 'Bride', order: who === 'groom' ? 0 : 1 }];
  }
  if (dim.id === '__age_bracket') {
    const b = getAgeBracketFromAge(resolvePartnerAgeForCouple(cp, who, birthFieldIds));
    return b ? [b] : [];
  }
  if (dim.id === '__pmoc_track') {
    return [resolveCoupleTrack(cp, birthFieldIds)];
  }
  if (dim.id === '__status') {
    return [resolveStatusBucket(cp)];
  }
  if (dim.id === '__municipality') {
    const name = muniNameById.get(cp.municipalityId) || 'Unknown LGU';
    return [{ label: name, order: 50 }];
  }
  if (dim.field) {
    return extractQuestionValuesForPartner(
      cp,
      who,
      dim.field,
      useGroupedSummary,
      activeMunicipalityName
    );
  }
  return [];
}

/**
 * Computes a complete Crosstab Matrix (counts, row %, col %, total %, insights)
 * from encoded couple records.
 */
export function computeCrosstabMatrix(params: {
  couples: CoupleRecord[];
  forms: FormTemplate[];
  activeForm: FormTemplate;
  municipalities: Municipality[];
  rowDimension: CrosstabDimensionOption;
  colDimension: CrosstabDimensionOption;
  mode: 'individual' | 'couple_pair';
  partyFilter: 'all' | 'groom' | 'bride';
  useGroupedSummary: boolean;
  activeMunicipalityName?: string | null;
  maxRows?: number;
  maxCols?: number;
}): CrosstabMatrixResult {
  const {
    couples,
    forms,
    activeForm,
    municipalities,
    rowDimension,
    colDimension,
    mode,
    partyFilter,
    useGroupedSummary,
    activeMunicipalityName,
    maxRows = 10,
    maxCols = 8,
  } = params;

  const muniNameById = new Map(municipalities.map((m) => [m.id, m.name]));
  const birthFieldIds = Array.from(
    new Set(
      [activeForm, ...forms]
        .flatMap((f) => f.fields)
        .filter((f) => f.type === 'date_birthdate_auto_age')
        .map((f) => f.id)
    )
  );

  const rowOrderMap = new Map<string, { label: string; order: number; total: number }>();
  const colOrderMap = new Map<string, { label: string; order: number; total: number }>();
  const pairCounts = new Map<string, number>();

  const recordHit = (r: { label: string; order: number }, c: { label: string; order: number }) => {
    const rPrev = rowOrderMap.get(r.label) || { label: r.label, order: r.order, total: 0 };
    rPrev.total += 1;
    rPrev.order = Math.min(rPrev.order, r.order);
    rowOrderMap.set(r.label, rPrev);

    const cPrev = colOrderMap.get(c.label) || { label: c.label, order: c.order, total: 0 };
    cPrev.total += 1;
    cPrev.order = Math.min(cPrev.order, c.order);
    colOrderMap.set(c.label, cPrev);

    const key = `${r.label}\u0000${c.label}`;
    pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
  };

  if (mode === 'couple_pair') {
    // Row = Groom's value on rowDimension; Col = Bride's value on colDimension
    for (const cp of couples) {
      const rVals = resolveDimensionValues(
        cp,
        'groom',
        rowDimension,
        birthFieldIds,
        muniNameById,
        useGroupedSummary,
        activeMunicipalityName
      );
      const cVals = resolveDimensionValues(
        cp,
        'bride',
        colDimension,
        birthFieldIds,
        muniNameById,
        useGroupedSummary,
        activeMunicipalityName
      );
      if (rVals.length === 0 || cVals.length === 0) continue;
      recordHit(rVals[0], cVals[0]);
    }
  } else {
    const parties: Array<'groom' | 'bride'> =
      partyFilter === 'groom' ? ['groom'] : partyFilter === 'bride' ? ['bride'] : ['groom', 'bride'];

    for (const cp of couples) {
      for (const who of parties) {
        const rVals = resolveDimensionValues(
          cp,
          who,
          rowDimension,
          birthFieldIds,
          muniNameById,
          useGroupedSummary,
          activeMunicipalityName
        );
        const cVals = resolveDimensionValues(
          cp,
          who,
          colDimension,
          birthFieldIds,
          muniNameById,
          useGroupedSummary,
          activeMunicipalityName
        );
        if (rVals.length === 0 || cVals.length === 0) continue;
        // Pair values (cap multi-select fanout gently)
        for (const r of rVals.slice(0, 3)) {
          for (const c of cVals.slice(0, 3)) {
            recordHit(r, c);
          }
        }
      }
    }
  }

  const sortBuckets = (list: Array<{ label: string; order: number; total: number }>) =>
    list.sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      if (b.total !== a.total) return b.total - a.total;
      return a.label.localeCompare(b.label);
    });

  // Keep top buckets if high cardinality so graphs stay crisp and readable
  const topRows = sortBuckets(
    Array.from(rowOrderMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, maxRows)
  );
  const topCols = sortBuckets(
    Array.from(colOrderMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, maxCols)
  );

  const rowLabels = topRows.map((r) => r.label);
  const colLabels = topCols.map((c) => c.label);

  const rowTotals = rowLabels.map(() => 0);
  const colTotals = colLabels.map(() => 0);
  let grandTotal = 0;

  const rawGrid: number[][] = rowLabels.map((rLbl, rIdx) =>
    colLabels.map((cLbl, cIdx) => {
      const count = pairCounts.get(`${rLbl}\u0000${cLbl}`) || 0;
      rowTotals[rIdx] += count;
      colTotals[cIdx] += count;
      grandTotal += count;
      return count;
    })
  );

  let maxCellCount = 0;
  let maxRowPct = 0;
  let samePairCount = 0;

  const cells: CrosstabCell[][] = rawGrid.map((row, rIdx) =>
    row.map((count, cIdx) => {
      if (count > maxCellCount) maxCellCount = count;
      const rowPct = rowTotals[rIdx] > 0 ? Math.round((count / rowTotals[rIdx]) * 100) : 0;
      const colPct = colTotals[cIdx] > 0 ? Math.round((count / colTotals[cIdx]) * 100) : 0;
      const totalPct = grandTotal > 0 ? Math.round((count / grandTotal) * 100) : 0;
      if (rowPct > maxRowPct) maxRowPct = rowPct;
      if (mode === 'couple_pair' && rowLabels[rIdx] === colLabels[cIdx]) {
        samePairCount += count;
      }
      return {
        rowKey: rowLabels[rIdx],
        colKey: colLabels[cIdx],
        count,
        rowPct,
        colPct,
        totalPct,
      };
    })
  );

  const isPairAlignment = mode === 'couple_pair' && rowDimension.id === colDimension.id;
  const samePairPct =
    isPairAlignment && grandTotal > 0 ? Math.round((samePairCount / grandTotal) * 100) : 0;

  // Build plain-English actionable insights
  const insights: CrosstabMatrixResult['insights'] = [];
  const unitLabel: 'partners' | 'couples' = mode === 'couple_pair' ? 'couples' : 'partners';

  if (grandTotal > 0) {
    // 1. Top hotspot intersection
    let bestCell: CrosstabCell | null = null;
    for (const r of cells) {
      for (const cell of r) {
        if (!bestCell || cell.count > bestCell.count) bestCell = cell;
      }
    }
    if (bestCell && bestCell.count > 0) {
      insights.push({
        tone: 'sky',
        title: 'Largest Group',
        detail: `${
          mode === 'couple_pair' ? `Groom: ${bestCell.rowKey} × Bride: ${bestCell.colKey}` : `${bestCell.rowKey} × ${bestCell.colKey}`
        } leads with ${bestCell.count} ${unitLabel} (${bestCell.totalPct}% of total).`,
      });
    }

    // 2. Partner Alignment rate (in couple-pair same-question mode) OR Largest Row Contrast
    if (isPairAlignment) {
      const diffCount = grandTotal - samePairCount;
      insights.push({
        tone: 'emerald',
        title: 'Couple Alignment Rate',
        detail: `${samePairPct}% of couples (${samePairCount}/${grandTotal}) share the same "${rowDimension.shortLabel}" category; ${diffCount} ${
          diffCount === 1 ? 'couple differs' : 'couples differ'
        }.`,
      });
    } else if (rowLabels.length >= 2 && colLabels.length >= 1) {
      // Find column with biggest % spread between two rows
      let bestSpread = { diff: -1, col: '', hiRow: '', hiPct: 0, loRow: '', loPct: 0 };
      for (let cIdx = 0; cIdx < colLabels.length; cIdx++) {
        let hiIdx = 0;
        let loIdx = 0;
        for (let rIdx = 1; rIdx < rowLabels.length; rIdx++) {
          if (cells[rIdx][cIdx].rowPct > cells[hiIdx][cIdx].rowPct) hiIdx = rIdx;
          if (cells[rIdx][cIdx].rowPct < cells[loIdx][cIdx].rowPct) loIdx = rIdx;
        }
        const diff = cells[hiIdx][cIdx].rowPct - cells[loIdx][cIdx].rowPct;
        if (diff > bestSpread.diff && rowTotals[hiIdx] > 0 && rowTotals[loIdx] > 0) {
          bestSpread = {
            diff,
            col: colLabels[cIdx],
            hiRow: rowLabels[hiIdx],
            hiPct: cells[hiIdx][cIdx].rowPct,
            loRow: rowLabels[loIdx],
            loPct: cells[loIdx][cIdx].rowPct,
          };
        }
      }
      if (bestSpread.diff > 0) {
        insights.push({
          tone: 'violet',
          title: 'Key Crosstab Contrast',
          detail: `"${bestSpread.col}" is ${bestSpread.hiPct}% in ${bestSpread.hiRow} vs ${bestSpread.loPct}% in ${bestSpread.loRow} (${bestSpread.diff}pt gap).`,
        });
      }
    }

    // 3. Top Column overall
    let topColIdx = 0;
    for (let i = 1; i < colTotals.length; i++) {
      if (colTotals[i] > colTotals[topColIdx]) topColIdx = i;
    }
    const topColPct = Math.round((colTotals[topColIdx] / grandTotal) * 100);
    insights.push({
      tone: 'amber',
      title: `Top ${colDimension.shortLabel}`,
      detail: `"${colLabels[topColIdx]}" accounts for ${colTotals[topColIdx]} of ${grandTotal} ${unitLabel} (${topColPct}%).`,
    });
  }

  return {
    rowDimension,
    colDimension,
    unitLabel,
    rowLabels,
    colLabels,
    cells,
    rowTotals,
    colTotals,
    grandTotal,
    maxCellCount,
    maxRowPct,
    isPairAlignment,
    samePairCount,
    samePairPct,
    insights,
  };
}

export function buildCrosstabCsv(
  matrix: CrosstabMatrixResult,
  pctBasis: 'row' | 'col' | 'total'
): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    `${matrix.rowDimension.label} \\ ${matrix.colDimension.label}`,
    ...matrix.colLabels.flatMap((c) => [c, `${c} (%)`]),
    'Row Total',
  ];
  const lines = [header.map(esc).join(',')];

  matrix.rowLabels.forEach((rLbl, rIdx) => {
    const rowCells = matrix.cells[rIdx].flatMap((cell) => {
      const pct =
        pctBasis === 'row'
          ? cell.rowPct
          : pctBasis === 'col'
          ? cell.colPct
          : cell.totalPct;
      return [cell.count, `${pct}%`];
    });
    lines.push([rLbl, ...rowCells, matrix.rowTotals[rIdx]].map(esc).join(','));
  });

  const footer = [
    'Column Total',
    ...matrix.colTotals.flatMap((t) => [
      t,
      matrix.grandTotal > 0 ? `${Math.round((t / matrix.grandTotal) * 100)}%` : '0%',
    ]),
    matrix.grandTotal,
  ];
  lines.push(footer.map(esc).join(','));
  return lines.join('\n');
}
