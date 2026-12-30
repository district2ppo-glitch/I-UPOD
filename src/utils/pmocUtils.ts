import {
  ConditionalAlertRule,
  ConditionalDisplayRule,
  CoupleIntakeSubmission,
  DiscrepancyItem,
  FormQuestionField,
  MatrixAnswerValue,
  MatrixFieldConfig,
  QuestionAudience,
} from '../types';

export function parseIsoDateLocal(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const trimmed = String(dateStr).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const dt = new Date(year, month - 1, day);
    if (
      dt.getFullYear() === year &&
      dt.getMonth() === month - 1 &&
      dt.getDate() === day
    ) {
      return dt;
    }
    return null;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

export function toIsoDateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calculateAgeOnDate(
  birthDateStr?: string,
  referenceDate?: string | Date
): number | null {
  const dob = parseIsoDateLocal(birthDateStr);
  if (!dob) return null;
  const ref =
    referenceDate instanceof Date
      ? new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate())
      : referenceDate
      ? parseIsoDateLocal(referenceDate)
      : (() => {
          const now = new Date();
          return new Date(now.getFullYear(), now.getMonth(), now.getDate());
        })();
  if (!ref) return null;

  let age = ref.getFullYear() - dob.getFullYear();
  const m = ref.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && ref.getDate() < dob.getDate())) {
    age--;
  }
  return age >= 0 && age <= 120 ? age : null;
}

export function calculateAge(birthDateStr?: string): number | null {
  return calculateAgeOnDate(birthDateStr);
}

/**
 * Earliest allowed Tentative Marriage Date: strictly future and NOT within 10 days
 * from the date of application (mandatory 10-day posting period -> today + 11 days).
 */
export function getMinTentativeMarriageDate(applicationDate: Date = new Date()): string {
  const minDate = new Date(
    applicationDate.getFullYear(),
    applicationDate.getMonth(),
    applicationDate.getDate() + 11
  );
  return toIsoDateLocal(minDate);
}

/**
 * Latest allowed Date of Birth so applicant is at least 18 years old on the Tentative Marriage Date
 * (Date of Birth must be at least 18 years earlier than the tentative marriage date).
 */
export function getMaxBirthDateForMarriageDate(weddingDateStr?: string): string | undefined {
  const wedding = parseIsoDateLocal(weddingDateStr);
  if (!wedding) return undefined;
  const targetYear = wedding.getFullYear() - 18;
  const targetMonth = wedding.getMonth();
  const lastDayOfMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const targetDay = Math.min(wedding.getDate(), lastDayOfMonth);
  return toIsoDateLocal(new Date(targetYear, targetMonth, targetDay));
}

export function validateTentativeMarriageDate(
  weddingDateStr?: string,
  applicationDate: Date = new Date()
): string | null {
  if (!weddingDateStr || !weddingDateStr.trim()) {
    return 'Please select a Tentative Marriage Date.';
  }
  const wedding = parseIsoDateLocal(weddingDateStr);
  if (!wedding) {
    return 'Please enter a valid Tentative Marriage Date.';
  }
  const today = new Date(
    applicationDate.getFullYear(),
    applicationDate.getMonth(),
    applicationDate.getDate()
  );
  const minAllowed = new Date(
    applicationDate.getFullYear(),
    applicationDate.getMonth(),
    applicationDate.getDate() + 11
  );
  const minIso = toIsoDateLocal(minAllowed);

  if (wedding <= today) {
    return `Tentative Marriage Date must be a future date (earliest allowed: ${minIso}).`;
  }
  if (wedding < minAllowed) {
    return `Tentative Marriage Date cannot be within 10 days from the date of application. Earliest allowed date is ${minIso}.`;
  }
  return null;
}

export function validateBirthDateAgainstMarriageDate(
  birthDateStr: string | undefined,
  weddingDateStr: string | undefined,
  ownerLabel?: string
): string | null {
  const who = ownerLabel ? `${ownerLabel}'s ` : '';
  const subject = ownerLabel || 'Applicant';

  if (!birthDateStr || !birthDateStr.trim()) {
    return `Please enter ${who}Date of Birth.`;
  }
  const dob = parseIsoDateLocal(birthDateStr);
  if (!dob) {
    return `Please enter a valid ${who}Date of Birth.`;
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (dob > today) {
    return `${subject}'s Date of Birth cannot be in the future.`;
  }

  const refDate = weddingDateStr && parseIsoDateLocal(weddingDateStr) ? weddingDateStr : today;
  const ageOnRef = calculateAgeOnDate(birthDateStr, refDate);
  if (ageOnRef === null) {
    return `Please enter a valid ${who}Date of Birth.`;
  }

  if (ageOnRef < 18) {
    if (weddingDateStr && parseIsoDateLocal(weddingDateStr)) {
      const maxDob = getMaxBirthDateForMarriageDate(weddingDateStr);
      return `${subject} must be at least 18 years old on the Tentative Marriage Date (${weddingDateStr}). Date of Birth must be on or before ${maxDob}.`;
    }
    return `${subject} must be at least 18 years old to apply for marriage (RA 11596).`;
  }

  return null;
}

export function isTentativeMarriageDateField(field: FormQuestionField): boolean {
  if (field.type !== 'date') return false;
  const label = (field.label || '').toLowerCase();
  return (
    (label.includes('wedding') || label.includes('marriage')) &&
    (label.includes('date') || label.includes('tentative') || label.includes('target'))
  );
}

export function getAgeLegalBracket(age: number | null): {
  label: string;
  severity: 'critical' | 'warning' | 'info' | 'nominal';
  note: string;
} | null {
  if (age === null) return null;
  if (age < 18) {
    return {
      label: `${age} yrs — Minor (Prohibited under RA 11596)`,
      severity: 'critical',
      note: 'Marriage below age 18 is prohibited by Republic Act No. 11596.',
    };
  }
  if (age <= 20) {
    return {
      label: `${age} yrs — Parental Consent Required (Art. 14)`,
      severity: 'warning',
      note: 'Applicants aged 18–20 require sworn Parental Consent and PMOC Counseling.',
    };
  }
  if (age <= 25) {
    return {
      label: `${age} yrs — Parental Advice Required (Art. 15)`,
      severity: 'info',
      note: 'Applicants aged 21–25 require written Parental Advice and PMOC Counseling.',
    };
  }
  return {
    label: `${age} yrs — Legal Age (Standard Track)`,
    severity: 'nominal',
    note: 'Applicant is of full legal age for standard Pre-Marriage Orientation.',
  };
}

function parseRuleList(value: string): string[] {
  return String(value || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function extractComparableAnswerTokens(rawVal: unknown): string[] {
  if (rawVal === undefined || rawVal === null) return [];
  const rawList = Array.isArray(rawVal) ? rawVal.map((v) => String(v)) : [String(rawVal)];
  const tokens = new Set<string>();
  for (const item of rawList) {
    const trimmed = item.trim().toLowerCase();
    if (!trimmed) continue;
    tokens.add(trimmed);
    // Support 2-step canonical strings like "Government Employee — Engineer" or "Other — None"
    const emDashParts = trimmed.split(/\s+—\s+/);
    if (emDashParts.length >= 2) {
      const prefix = emDashParts[0].trim();
      const suffix = emDashParts.slice(1).join(' — ').trim();
      if (prefix) tokens.add(prefix);
      if (suffix) tokens.add(suffix);
    }
  }
  return Array.from(tokens);
}

export function evaluateConditionalRule(
  rule: ConditionalDisplayRule | undefined,
  answers: Record<string, any>
): boolean {
  if (!rule || !rule.dependsOnQuestionId) return true;
  const rawVal = answers[rule.dependsOnQuestionId];
  if (
    rawVal === undefined ||
    rawVal === null ||
    (Array.isArray(rawVal) ? rawVal.length === 0 : String(rawVal).trim() === '')
  ) {
    return false;
  }

  const actualStr = Array.isArray(rawVal)
    ? rawVal.join(', ').toLowerCase()
    : String(rawVal).trim().toLowerCase();
  const tokens = extractComparableAnswerTokens(rawVal);
  const targetStr = String(rule.value || '').trim().toLowerCase();

  switch (rule.operator) {
    case 'equals':
      return actualStr === targetStr || tokens.includes(targetStr);
    case 'not_equals':
      return actualStr !== targetStr && !tokens.includes(targetStr);
    case 'in': {
      const targets = parseRuleList(rule.value);
      if (targets.length === 0) return true;
      return targets.some((t) => actualStr === t || tokens.includes(t));
    }
    case 'not_in': {
      const excluded = parseRuleList(rule.value);
      if (excluded.length === 0) return true;
      return !excluded.some((t) => actualStr === t || tokens.includes(t));
    }
    case 'contains':
      return targetStr ? actualStr.includes(targetStr) : true;
    case 'not_contains':
      return targetStr ? !actualStr.includes(targetStr) : true;
    case 'greater_than': {
      const a = Number(rawVal);
      const b = Number(rule.value);
      return !Number.isNaN(a) && !Number.isNaN(b) && a > b;
    }
    case 'less_than': {
      const a = Number(rawVal);
      const b = Number(rule.value);
      return !Number.isNaN(a) && !Number.isNaN(b) && a < b;
    }
    default:
      return true;
  }
}

export function getMatchingAlerts(
  rules: ConditionalAlertRule[] | undefined,
  value: any
): ConditionalAlertRule[] {
  if (!rules || rules.length === 0) return [];
  if (
    value === undefined ||
    value === null ||
    (Array.isArray(value) ? value.length === 0 : String(value).trim() === '')
  ) {
    return [];
  }

  const strVal = Array.isArray(value)
    ? value.join(', ').toLowerCase()
    : String(value).trim().toLowerCase();
  const tokens = extractComparableAnswerTokens(value);

  return rules.filter((r) => {
    const target = String(r.triggerValue || '').trim().toLowerCase();
    switch (r.operator) {
      case 'equals':
        return strVal === target || tokens.includes(target);
      case 'not_equals':
        return strVal !== target && !tokens.includes(target);
      case 'in': {
        const targets = parseRuleList(r.triggerValue);
        return targets.length > 0 && targets.some((t) => strVal === t || tokens.includes(t));
      }
      case 'not_in': {
        const excluded = parseRuleList(r.triggerValue);
        return excluded.length > 0 && !excluded.some((t) => strVal === t || tokens.includes(t));
      }
      case 'contains':
        return Boolean(target) && strVal.includes(target);
      case 'not_contains':
        return Boolean(target) && !strVal.includes(target);
      case 'greater_than': {
        const a = Number(value);
        const b = Number(r.triggerValue);
        return !Number.isNaN(a) && !Number.isNaN(b) && a > b;
      }
      case 'less_than': {
        const a = Number(value);
        const b = Number(r.triggerValue);
        return !Number.isNaN(a) && !Number.isNaN(b) && a < b;
      }
      default:
        return false;
    }
  });
}

export const DEFAULT_MATRIX_SCALE_OPTIONS = ['Agree', 'Neutral', 'Disagree'];

export function createDefaultMatrixConfig(): MatrixFieldConfig {
  return {
    statements: [
      'My partner gives me compliments or praises',
      'We do things together',
      'I receive gifts, flowers, small things, etc.',
    ],
    scaleOptions: [...DEFAULT_MATRIX_SCALE_OPTIONS],
    allowReason: true,
    requireReason: false,
    reasonPlaceholder: 'State your reason (optional)...',
  };
}

export function getMatrixConfig(field: Pick<FormQuestionField, 'matrixConfig'>): MatrixFieldConfig {
  const raw = field.matrixConfig;
  const statements =
    raw?.statements && raw.statements.length > 0
      ? raw.statements
      : createDefaultMatrixConfig().statements;
  const scaleOptions =
    raw?.scaleOptions && raw.scaleOptions.filter((s) => s.trim()).length > 0
      ? raw.scaleOptions.filter((s) => s.trim())
      : [...DEFAULT_MATRIX_SCALE_OPTIONS];
  return {
    statements,
    scaleOptions,
    allowReason: raw?.allowReason ?? true,
    requireReason: Boolean(raw?.requireReason),
    reasonPlaceholder:
      raw?.reasonPlaceholder ||
      (raw?.requireReason ? 'Please state your reason...' : 'State your reason (optional)...'),
  };
}

function normalizePromptCompare(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[.!?:;,\s]+$/g, '')
    .replace(/\s+/g, ' ');
}

export function combineSingleStatementPrompt(
  mainPrompt: string,
  singleStatement: string
): string {
  const prompt = mainPrompt.trim();
  const stmt = singleStatement.trim();
  if (!prompt) return stmt;
  if (!stmt) return prompt;
  if (normalizePromptCompare(prompt) === normalizePromptCompare(stmt)) {
    return stmt.length >= prompt.length ? stmt : prompt;
  }
  if (/(\.{2,}|…|[:,;\-–—?!.])$/.test(prompt)) {
    return `${prompt} ${stmt}`;
  }
  if (/^[a-z]/.test(stmt)) {
    return `${prompt} ${stmt}`;
  }
  return `${prompt}: ${stmt}`;
}

export function getSingleMatrixQuestionInfo(
  field: Pick<FormQuestionField, 'type' | 'label' | 'matrixConfig'>,
  cleanLabel?: string
): {
  isSingleStatement: boolean;
  singleStatement: string | null;
  combinedLabel: string;
} {
  const baseLabel = (cleanLabel ?? field.label ?? '').trim();
  if (field.type !== 'likert_matrix') {
    return {
      isSingleStatement: false,
      singleStatement: null,
      combinedLabel: baseLabel,
    };
  }
  const cfg = getMatrixConfig(field);
  const activeStatements = cfg.statements.map((s) => s.trim()).filter(Boolean);
  if (activeStatements.length === 1) {
    const singleStatement = activeStatements[0];
    return {
      isSingleStatement: true,
      singleStatement,
      combinedLabel: combineSingleStatementPrompt(baseLabel, singleStatement),
    };
  }
  return {
    isSingleStatement: false,
    singleStatement: null,
    combinedLabel: baseLabel,
  };
}

export function isMatrixAnswerObject(val: unknown): val is MatrixAnswerValue {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const entries = Object.values(val as Record<string, unknown>);
  if (entries.length === 0) return true;
  return entries.some(
    (entry) =>
      Boolean(entry) &&
      typeof entry === 'object' &&
      !Array.isArray(entry) &&
      'rating' in (entry as Record<string, unknown>)
  );
}

/**
 * Maps historical matrix statement strings (from prior typo-fix migrations) to their
 * canonical current wording so previously submitted couple records never appear blank
 * after statement wording fixes in `form_global`.
 */
const LEGACY_MATRIX_STATEMENT_ALIASES: Record<string, string> = {
  'an assurance that someone will takes care of us when we get old':
    'An assurance that someone will take care of us when we get old',
  'a bond who will strengthens our relationship as spouses':
    'A bond that will strengthen our relationship as spouses',
  'we will live independently form our parents / relative':
    'we will live independently from our parents / relatives',
};

export function canonicalizeMatrixStatementKey(statement: string): string {
  const collapsed = String(statement || '').trim().replace(/\s+/g, ' ');
  if (!collapsed) return '';
  const alias = LEGACY_MATRIX_STATEMENT_ALIASES[collapsed.toLowerCase()];
  return alias || collapsed;
}

export function lookupMatrixStatementEntry(
  parsed: MatrixAnswerValue,
  statement: string
): MatrixAnswerValue[string] | undefined {
  if (parsed[statement]) return parsed[statement];
  const canonical = canonicalizeMatrixStatementKey(statement);
  if (canonical && parsed[canonical]) return parsed[canonical];
  const targetLower = canonical.toLowerCase();
  if (!targetLower) return undefined;
  for (const [k, v] of Object.entries(parsed)) {
    if (canonicalizeMatrixStatementKey(k).toLowerCase() === targetLower) {
      return v;
    }
  }
  return undefined;
}

export function parseMatrixAnswerValue(val: unknown): MatrixAnswerValue {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
  const result: MatrixAnswerValue = {};
  for (const [statement, entry] of Object.entries(val as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const rating = typeof rec.rating === 'string' ? rec.rating.trim() : '';
    const reason = typeof rec.reason === 'string' ? rec.reason : undefined;
    if (rating || (reason && reason.trim())) {
      const canonicalKey = canonicalizeMatrixStatementKey(statement) || statement;
      const existing = result[canonicalKey];
      if (existing && existing.rating) {
        // Preserve already-present canonical rating; merge missing reason if available
        if (!existing.reason?.trim() && reason?.trim()) {
          result[canonicalKey] = { ...existing, reason };
        }
      } else {
        result[canonicalKey] = {
          rating,
          ...(reason !== undefined ? { reason } : {}),
        };
      }
    }
  }
  return result;
}

export function validateMatrixAnswer(
  field: FormQuestionField,
  val: unknown,
  cleanLabel?: string
): string | null {
  const cfg = getMatrixConfig(field);
  const activeStatements = cfg.statements.map((s) => s.trim()).filter(Boolean);
  if (activeStatements.length === 0) return null;

  const parsed = parseMatrixAnswerValue(val);
  const label = cleanLabel || field.label || 'Statement Rating Grid';
  const singleInfo = getSingleMatrixQuestionInfo(field, cleanLabel);

  for (const stmt of activeStatements) {
    const row = lookupMatrixStatementEntry(parsed, stmt);
    const hasRating = Boolean(row?.rating && row.rating.trim());
    if (field.required && !hasRating) {
      if (singleInfo.isSingleStatement) {
        return `Please select an answer for "${singleInfo.combinedLabel}".`;
      }
      return `Please select an answer for "${stmt}" under "${label}".`;
    }
    if (
      cfg.allowReason &&
      cfg.requireReason &&
      (field.required || hasRating) &&
      !(row?.reason && row.reason.trim())
    ) {
      if (singleInfo.isSingleStatement) {
        return `Please state your reason for "${singleInfo.combinedLabel}".`;
      }
      return `Please state your reason for "${stmt}" under "${label}".`;
    }
  }
  return null;
}

export function formatAnswerForDisplay(val: any): string {
  if (val === undefined || val === null || val === '') return '—';
  if (Array.isArray(val)) return val.length > 0 ? val.join(', ') : '—';
  if (isMatrixAnswerObject(val)) {
    const parsed = parseMatrixAnswerValue(val);
    const parts = Object.entries(parsed)
      .filter(([, entry]) => Boolean(entry.rating))
      .map(([stmt, entry]) => {
        const reasonText = entry.reason?.trim() ? ` — "${entry.reason.trim()}"` : '';
        return `${stmt}: ${entry.rating}${reasonText}`;
      });
    return parts.length > 0 ? parts.join(' | ') : '—';
  }
  const str = String(val);
  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
  if (isoDateOnly) {
    return `${isoDateOnly[2]}/${isoDateOnly[3]}/${isoDateOnly[1]}`;
  }
  return str;
}

export function normalizeAnswerForMatch(val: any): string {
  if (val === undefined || val === null) return '';
  if (Array.isArray(val)) {
    return val
      .map((item) => String(item).trim().toLowerCase())
      .filter(Boolean)
      .sort()
      .join('|');
  }
  if (isMatrixAnswerObject(val)) {
    const parsed = parseMatrixAnswerValue(val);
    return Object.entries(parsed)
      .filter(([, entry]) => Boolean(entry.rating))
      .map(([stmt, entry]) => `${stmt.trim().toLowerCase()}=${entry.rating.trim().toLowerCase()}`)
      .sort()
      .join('|');
  }
  return String(val)
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function doAnswersMatch(a: any, b: any): boolean {
  return normalizeAnswerForMatch(a) === normalizeAnswerForMatch(b);
}

export function hasValue(val: any): boolean {
  if (val === undefined || val === null) return false;
  if (Array.isArray(val)) return val.length > 0;
  if (isMatrixAnswerObject(val)) {
    const parsed = parseMatrixAnswerValue(val);
    return Object.values(parsed).some((entry) => Boolean(entry.rating?.trim()));
  }
  return String(val).trim().length > 0;
}

export function getFieldStage(field: FormQuestionField): 'part1_pre_intake' | 'part2_office_exam' {
  return field.stage === 'part2_office_exam' ? 'part2_office_exam' : 'part1_pre_intake';
}

export function isChoiceAudienceSupportedType(type: FormQuestionField['type']): boolean {
  return type === 'radio' || type === 'checkbox' || type === 'select';
}

export function getOptionAudience(
  field: Pick<FormQuestionField, 'type' | 'audience' | 'optionAudienceMap'>,
  optionLabel: string
): QuestionAudience {
  if (!isChoiceAudienceSupportedType(field.type)) return 'both';
  if (field.audience === 'groom_only') return 'groom_only';
  if (field.audience === 'bride_only') return 'bride_only';
  const map = field.optionAudienceMap;
  if (!map) return 'both';
  const direct = map[optionLabel];
  if (direct === 'groom_only' || direct === 'bride_only' || direct === 'both') {
    return direct;
  }
  const normalizedTarget = String(optionLabel || '').trim().toLowerCase();
  if (!normalizedTarget) return 'both';
  for (const [k, v] of Object.entries(map)) {
    if (k.trim().toLowerCase() === normalizedTarget) {
      return v === 'groom_only' || v === 'bride_only' ? v : 'both';
    }
  }
  return 'both';
}

export function hasExclusiveChoiceOptions(
  field: Pick<FormQuestionField, 'type' | 'audience' | 'options' | 'optionAudienceMap'>
): boolean {
  if (!isChoiceAudienceSupportedType(field.type)) return false;
  if (field.audience !== 'both') return false;
  const opts = field.options || [];
  for (const opt of opts) {
    if (!String(opt).trim()) continue;
    const aud = getOptionAudience(field, opt);
    if (aud === 'groom_only' || aud === 'bride_only') {
      return true;
    }
  }
  return false;
}

export function getVisibleOptionsForParty(
  field: Pick<FormQuestionField, 'type' | 'audience' | 'options' | 'optionAudienceMap'>,
  party: 'groom' | 'bride' | null | undefined
): string[] {
  const opts = field.options || [];
  if (!party || !isChoiceAudienceSupportedType(field.type) || field.audience !== 'both') {
    return opts;
  }
  return opts.filter((opt) => {
    const aud = getOptionAudience(field, opt);
    if (aud === 'groom_only') return party === 'groom';
    if (aud === 'bride_only') return party === 'bride';
    return true;
  });
}

export function isFieldAvailableForParty(
  field: Pick<FormQuestionField, 'type' | 'audience' | 'options' | 'optionAudienceMap'>,
  party: 'groom' | 'bride'
): boolean {
  if (field.audience === 'groom_only' && party !== 'groom') return false;
  if (field.audience === 'bride_only' && party !== 'bride') return false;
  if (isChoiceAudienceSupportedType(field.type) && (field.options || []).length > 0) {
    return getVisibleOptionsForParty(field, party).length > 0;
  }
  return true;
}

/**
 * Inspects a couple's Part 1 Groom & Bride answers against the FormTemplate fields.
 * Part 2 questions are blind to couples and excluded from partner-facing reconciliation.
 */
export function evaluatePartnerDiscrepancies(
  fields: FormQuestionField[],
  intake: CoupleIntakeSubmission
): {
  discrepancies: DiscrepancyItem[];
  unresolvedCount: number;
  matchedCount: number;
  totalMatchFields: number;
} {
  const matchFields = fields.filter(
    (f) =>
      getFieldStage(f) === 'part1_pre_intake' &&
      f.mustMatchPartner &&
      f.audience === 'both' &&
      !hasExclusiveChoiceOptions(f)
  );
  const discrepancies: DiscrepancyItem[] = [];
  let matchedCount = 0;

  for (const q of matchFields) {
    const gVal = intake.groomAnswers?.[q.id];
    const bVal = intake.brideAnswers?.[q.id];
    const resolution = intake.resolutions?.[q.id];

    const gHas = hasValue(gVal);
    const bHas = hasValue(bVal);

    if (gHas && bHas) {
      if (doAnswersMatch(gVal, bVal)) {
        matchedCount++;
      } else {
        discrepancies.push({
          question: q,
          groomValue: gVal,
          brideValue: bVal,
          isResolved: Boolean(resolution),
          resolution,
        });
      }
    }
  }

  const unresolvedCount = discrepancies.filter((d) => !d.isResolved).length;

  return {
    discrepancies,
    unresolvedCount,
    matchedCount,
    totalMatchFields: matchFields.length,
  };
}

export function normalizeMunicipalityMatchKey(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^municipality\s+of\s+/i, '')
    .replace(/^city\s+of\s+/i, '')
    .replace(/,\s*iloilo$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function resolveChoiceToMunicipalityId(
  choiceValue: any,
  optionMunicipalityMap: Record<string, string> | undefined,
  municipalities: Array<{ id: string; name: string }>
): string | null {
  if (!hasValue(choiceValue)) return null;
  const raw = String(choiceValue).trim();
  const validMuniIds = new Set(municipalities.map((m) => m.id));

  if (optionMunicipalityMap) {
    const exactId = optionMunicipalityMap[raw];
    if (exactId && validMuniIds.has(exactId)) return exactId;

    const normRaw = normalizeAnswerForMatch(raw);
    for (const [optKey, muniId] of Object.entries(optionMunicipalityMap)) {
      if (normalizeAnswerForMatch(optKey) === normRaw && muniId && validMuniIds.has(muniId)) {
        return muniId;
      }
    }
  }

  const targetKey = normalizeMunicipalityMatchKey(raw);
  if (!targetKey) return null;
  const matchedByName = municipalities.find(
    (m) => normalizeMunicipalityMatchKey(m.name) === targetKey
  );
  return matchedByName ? matchedByName.id : null;
}

export interface MunicipalityRoutingResult {
  hasRoutingQuestion: boolean;
  question?: FormQuestionField;
  matched: boolean;
  pendingPartner: boolean;
  hasConflict: boolean;
  targetMunicipalityId: string | null;
  matchedAnswer?: string;
}

/**
 * Evaluates a form's municipality-linked question (if any).
 * Only returns matched=true and a targetMunicipalityId when BOTH Groom & Bride
 * answer the same choice (or staff resolves their discrepancy to a municipality).
 */
export function evaluateMunicipalityRouting(
  fields: FormQuestionField[],
  intake: CoupleIntakeSubmission,
  municipalities: Array<{ id: string; name: string }>
): MunicipalityRoutingResult {
  const routingField = fields.find(
    (f) =>
      getFieldStage(f) === 'part1_pre_intake' &&
      Boolean(f.assignMunicipalityOnMatch) &&
      f.audience === 'both'
  );

  if (!routingField) {
    return {
      hasRoutingQuestion: false,
      matched: false,
      pendingPartner: false,
      hasConflict: false,
      targetMunicipalityId: null,
    };
  }

  const gVal = intake.groomAnswers?.[routingField.id];
  const bVal = intake.brideAnswers?.[routingField.id];
  const resolution = intake.resolutions?.[routingField.id];

  if (resolution && hasValue(resolution.resolvedValue)) {
    const targetMunicipalityId = resolveChoiceToMunicipalityId(
      resolution.resolvedValue,
      routingField.optionMunicipalityMap,
      municipalities
    );
    return {
      hasRoutingQuestion: true,
      question: routingField,
      matched: Boolean(targetMunicipalityId),
      pendingPartner: false,
      hasConflict: false,
      targetMunicipalityId,
      matchedAnswer: String(resolution.resolvedValue),
    };
  }

  const gHas = hasValue(gVal);
  const bHas = hasValue(bVal);

  if (!gHas || !bHas) {
    return {
      hasRoutingQuestion: true,
      question: routingField,
      matched: false,
      pendingPartner: true,
      hasConflict: false,
      targetMunicipalityId: null,
    };
  }

  if (!doAnswersMatch(gVal, bVal)) {
    return {
      hasRoutingQuestion: true,
      question: routingField,
      matched: false,
      pendingPartner: false,
      hasConflict: true,
      targetMunicipalityId: null,
    };
  }

  const targetMunicipalityId = resolveChoiceToMunicipalityId(
    gVal,
    routingField.optionMunicipalityMap,
    municipalities
  );
  return {
    hasRoutingQuestion: true,
    question: routingField,
    matched: Boolean(targetMunicipalityId),
    pendingPartner: false,
    hasConflict: false,
    targetMunicipalityId,
    matchedAnswer: String(gVal),
  };
}

export interface Part2ComparisonRow {
  question: FormQuestionField;
  groomValue: any;
  brideValue: any;
  answersDiffer: boolean;
  groomAlerts: ConditionalAlertRule[];
  brideAlerts: ConditionalAlertRule[];
}

/**
 * Private Counselor-Only comparison for Part 2 Supervised In-Office Exam.
 */
export function evaluatePart2CounselorComparison(
  fields: FormQuestionField[],
  intake: CoupleIntakeSubmission
): {
  rows: Part2ComparisonRow[];
  alignedCount: number;
  differingCount: number;
  totalFlags: number;
} {
  const part2Fields = fields.filter((f) => getFieldStage(f) === 'part2_office_exam');
  const gAns = intake.part2GroomAnswers || {};
  const bAns = intake.part2BrideAnswers || {};

  let alignedCount = 0;
  let differingCount = 0;
  let totalFlags = 0;

  const rows: Part2ComparisonRow[] = part2Fields.map((q) => {
    const gVal = gAns[q.id];
    const bVal = bAns[q.id];
    const groomAlerts = getMatchingAlerts(q.conditionalAlerts, gVal);
    const brideAlerts = getMatchingAlerts(q.conditionalAlerts, bVal);
    totalFlags += groomAlerts.length + brideAlerts.length;

    const bothAnswered = q.audience === 'both' && hasValue(gVal) && hasValue(bVal);
    const answersDiffer = bothAnswered ? !doAnswersMatch(gVal, bVal) : false;

    if (bothAnswered) {
      if (answersDiffer) {
        differingCount++;
      } else {
        alignedCount++;
      }
    }

    return {
      question: q,
      groomValue: gVal,
      brideValue: bVal,
      answersDiffer,
      groomAlerts,
      brideAlerts,
    };
  });

  return {
    rows,
    alignedCount,
    differingCount,
    totalFlags,
  };
}

/**
 * Generates a cryptographically random 4-digit PIN (1000-9999) for in-office Part 2 access.
 */
export function generateSecurePin(excludePin?: string): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const pin = String(1000 + (buf[0] % 9000));
    if (pin !== excludePin) return pin;
  }
  return excludePin === '1942' ? '8374' : '1942';
}

/**
 * Deterministically shuffles Part 2 questions differently for Groom vs Bride
 * using a seed so anti-cheating order stays stable if a partner refreshes mid-exam.
 */
export function getDeterministicShuffledFields(
  fields: FormQuestionField[],
  seedKey: string
): FormQuestionField[] {
  const list = [...fields];
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  const nextRand = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

/**
 * Salted SHA-256 password hashing using Web Crypto API
 */
export async function hashPassword(password: string, existingSalt?: string): Promise<string> {
  const saltBytes = new Uint8Array(12);
  if (!existingSalt) {
    crypto.getRandomValues(saltBytes);
  }
  const salt =
    existingSalt ||
    Array.from(saltBytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

  const data = new TextEncoder().encode(`${salt}:${password.trim()}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hashHex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return `sha256$${salt}$${hashHex}`;
}

export async function verifyPassword(attempt: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  if (storedHash.startsWith('sha256$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const salt = parts[1];
    const computed = await hashPassword(attempt, salt);
    return computed === storedHash;
  }
  return attempt.trim() === storedHash;
}

export function isSafeImageUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function readAndCompressLogoFile(file: File, maxDim = 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid PNG, JPG, SVG, or WebP image file.'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Image must be under 10 MB.'));
      return;
    }

    // Preserve lossless SVG vector logos when safe and compact
    if (file.type === 'image/svg+xml' && file.size <= 512 * 1024) {
      const textReader = new FileReader();
      textReader.onload = () => {
        const raw = String(textReader.result || '');
        if (/<script[\s>]|on\w+\s*=/i.test(raw)) {
          reject(new Error('SVG contains unsupported active script content.'));
          return;
        }
        const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
        resolve(encoded);
      };
      textReader.onerror = () => reject(new Error('Failed to read SVG file.'));
      textReader.readAsText(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = Math.max(img.width, img.height);
        const scale = Math.min(1, maxDim / maxSide);
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        // Progressive high-quality downsampling when shrinking by more than 2x
        let srcCanvas: HTMLCanvasElement | HTMLImageElement = img;
        let curW = img.width;
        let curH = img.height;

        while (curW * 0.5 > targetW && curH * 0.5 > targetH) {
          const stepCanvas = document.createElement('canvas');
          curW = Math.max(targetW, Math.round(curW * 0.5));
          curH = Math.max(targetH, Math.round(curH * 0.5));
          stepCanvas.width = curW;
          stepCanvas.height = curH;
          const stepCtx = stepCanvas.getContext('2d');
          if (!stepCtx) break;
          stepCtx.imageSmoothingEnabled = true;
          stepCtx.imageSmoothingQuality = 'high';
          stepCtx.drawImage(srcCanvas, 0, 0, curW, curH);
          srcCanvas = stepCanvas;
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(srcCanvas, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}
