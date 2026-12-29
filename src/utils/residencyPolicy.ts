import type { FormQuestionField, Municipality } from '../types';

function normalizeLguToken(raw?: string | null): string {
  return String(raw || '')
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

/**
 * Returns whether the applying municipality enforces the "at least 1 partner
 * must be a current resident" requirement. Defaults to `true` (ON) unless
 * explicitly toggled OFF by the Super Admin.
 */
export function isMunicipalityResidencyRequired(
  municipality?: Pick<Municipality, 'applicantGuide'> | null
): boolean {
  return municipality?.applicantGuide?.requireAtLeastOneResident !== false;
}

/**
 * Returns Part 1 Current / Residential Address field IDs in priority order,
 * excluding "Planned Residence After Marriage" or future-residence fields.
 */
export function getPart1CurrentAddressFieldIds(fields: FormQuestionField[]): string[] {
  const candidates = fields.filter((f) => {
    const stage = f.stage === 'part2_office_exam' ? 'part2_office_exam' : 'part1_pre_intake';
    if (stage !== 'part1_pre_intake') return false;
    const lbl = (f.label || '').toLowerCase();
    if (lbl.includes('planned') || lbl.includes('after marriage') || lbl.includes('future')) {
      return false;
    }
    return f.type === 'address_ph_foreign' || /\baddress\b|\bresidence\b/i.test(f.label || '');
  });

  return [...candidates]
    .sort((a, b) => {
      const score = (f: FormQuestionField) => {
        const lbl = (f.label || '').toLowerCase();
        if (lbl.includes('current') || lbl.includes('residential') || lbl.includes('present')) {
          return 0;
        }
        if (f.type === 'address_ph_foreign') return 1;
        return 2;
      };
      return score(a) - score(b);
    })
    .map((f) => f.id);
}

/**
 * Checks whether a single Part 1 field is the primary Current Residential Address
 * subject to the municipality's residency policy.
 */
export function isPart1CurrentAddressField(
  field: FormQuestionField,
  allFields: FormQuestionField[]
): boolean {
  const ids = getPart1CurrentAddressFieldIds(allFields);
  return ids.length > 0 && ids[0] === field.id;
}

/**
 * Determines whether a partner's Part 1 answer bag represents a current resident
 * of `municipalityName`.
 */
export function isPartnerCurrentResidentOfMunicipality(
  answers: Record<string, any> | undefined,
  fields: FormQuestionField[],
  municipalityName?: string | null
): boolean {
  const targetKey = normalizeLguToken(municipalityName);
  if (!targetKey || !answers || typeof answers !== 'object') return false;

  const fieldIds = getPart1CurrentAddressFieldIds(fields);
  const metaBag =
    answers.__addressMeta && typeof answers.__addressMeta === 'object'
      ? (answers.__addressMeta as Record<string, any>)
      : {};

  // 1. Check prioritized structured __addressMeta first
  const metaIdsToCheck =
    fieldIds.length > 0
      ? fieldIds
      : Object.keys(metaBag);

  for (const fid of metaIdsToCheck) {
    const meta = metaBag[fid];
    if (!meta || typeof meta !== 'object') continue;
    if (meta.locationKind === 'iloilo_muni') {
      const muniKey = normalizeLguToken(meta.municipality);
      const hasBarangay = typeof meta.barangay === 'string' && meta.barangay.trim().length > 0;
      return Boolean(muniKey && muniKey === targetKey && hasBarangay);
    }
    if (
      meta.locationKind === 'iloilo_city' ||
      meta.locationKind === 'other_ph' ||
      meta.locationKind === 'foreign' ||
      meta.residency === 'foreign'
    ) {
      return false;
    }
  }

  // 2. Fallback to raw string value on prioritized current-address fields
  for (const fid of fieldIds) {
    const raw = answers[fid];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const text = raw.trim();
    if (/iloilo\s+city/i.test(text) && targetKey !== 'iloilo') return false;
    const segments = text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length >= 2) {
      return segments.some((seg) => normalizeLguToken(seg) === targetKey);
    }
    return false;
  }

  return false;
}

export interface ResidencyEvaluationResult {
  policyEnabled: boolean;
  allowed: boolean;
  otherPartnerSubmitted: boolean;
  otherPartnerIsLocal: boolean;
  incomingIsLocal: boolean;
  mustBeLocalResident: boolean;
  error: string | null;
}

/**
 * Evaluates the per-municipality "at least 1 resident" policy for Part 1 submission.
 * - When policy is OFF (`requireAtLeastOneResident === false`): always allowed.
 * - When policy is ON:
 *   - First partner to submit may enter any address (partner 2 might be local).
 *   - If the other partner ALREADY submitted and is NOT a resident of the applying
 *     municipality, the incoming partner MUST have a current address in the applying
 *     municipality; otherwise submission is hard-blocked with a clear explanation.
 */
export function evaluatePart1ResidencyPolicy(params: {
  municipality?: Pick<Municipality, 'name' | 'applicantGuide'> | null;
  fields: FormQuestionField[];
  incomingAnswers?: Record<string, any>;
  otherPartnerAnswers?: Record<string, any>;
  otherPartnerSubmitted: boolean;
}): ResidencyEvaluationResult {
  const {
    municipality,
    fields,
    incomingAnswers,
    otherPartnerAnswers,
    otherPartnerSubmitted,
  } = params;

  const policyEnabled = isMunicipalityResidencyRequired(municipality);
  const muniName = (municipality?.name || '').trim();
  const addressFieldIds = getPart1CurrentAddressFieldIds(fields);

  if (!policyEnabled || !muniName || addressFieldIds.length === 0) {
    return {
      policyEnabled: false,
      allowed: true,
      otherPartnerSubmitted,
      otherPartnerIsLocal: false,
      incomingIsLocal: false,
      mustBeLocalResident: false,
      error: null,
    };
  }

  const otherPartnerIsLocal = otherPartnerSubmitted
    ? isPartnerCurrentResidentOfMunicipality(otherPartnerAnswers, fields, muniName)
    : false;
  const incomingIsLocal = isPartnerCurrentResidentOfMunicipality(
    incomingAnswers,
    fields,
    muniName
  );
  const mustBeLocalResident = otherPartnerSubmitted && !otherPartnerIsLocal;

  if (mustBeLocalResident && !incomingIsLocal) {
    return {
      policyEnabled: true,
      allowed: false,
      otherPartnerSubmitted,
      otherPartnerIsLocal,
      incomingIsLocal,
      mustBeLocalResident: true,
      error: `Residency Requirement: At least one partner (Groom or Bride) must be a current resident of ${muniName}. Because your partner's current address is outside ${muniName}, please select a barangay in ${muniName} — or apply at the municipal office where either of you currently resides.`,
    };
  }

  return {
    policyEnabled: true,
    allowed: true,
    otherPartnerSubmitted,
    otherPartnerIsLocal,
    incomingIsLocal,
    mustBeLocalResident,
    error: null,
  };
}
