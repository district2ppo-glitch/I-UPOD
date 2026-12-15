import {
  ConditionalAlertRule,
  ConditionalDisplayRule,
  CoupleIntakeSubmission,
  DiscrepancyItem,
  FormQuestionField,
} from '../types';

export function calculateAge(birthDateStr?: string): number | null {
  if (!birthDateStr) return null;
  const dob = new Date(birthDateStr);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age >= 0 && age <= 120 ? age : null;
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

export function evaluateConditionalRule(
  rule: ConditionalDisplayRule | undefined,
  answers: Record<string, any>
): boolean {
  if (!rule || !rule.dependsOnQuestionId) return true;
  const rawVal = answers[rule.dependsOnQuestionId];
  if (rawVal === undefined || rawVal === null || rawVal === '') return false;

  const actualStr = Array.isArray(rawVal)
    ? rawVal.join(', ').toLowerCase()
    : String(rawVal).trim().toLowerCase();
  const targetStr = String(rule.value || '').trim().toLowerCase();

  switch (rule.operator) {
    case 'equals':
      return actualStr === targetStr;
    case 'not_equals':
      return actualStr !== targetStr;
    case 'contains':
      return actualStr.includes(targetStr);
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
  if (value === undefined || value === null || value === '') return [];

  const strVal = Array.isArray(value)
    ? value.join(', ').toLowerCase()
    : String(value).trim().toLowerCase();

  return rules.filter((r) => {
    const target = String(r.triggerValue || '').trim().toLowerCase();
    switch (r.operator) {
      case 'equals':
        return strVal === target;
      case 'not_equals':
        return strVal !== target;
      case 'contains':
        return strVal.includes(target);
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

export function formatAnswerForDisplay(val: any): string {
  if (val === undefined || val === null || val === '') return '—';
  if (Array.isArray(val)) return val.length > 0 ? val.join(', ') : '—';
  return String(val);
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
  return String(val).trim().length > 0;
}

export function getFieldStage(field: FormQuestionField): 'part1_pre_intake' | 'part2_office_exam' {
  return field.stage === 'part2_office_exam' ? 'part2_office_exam' : 'part1_pre_intake';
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
    (f) => getFieldStage(f) === 'part1_pre_intake' && f.mustMatchPartner && f.audience === 'both'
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

export function readAndCompressLogoFile(file: File, maxDim = 280): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid PNG, JPG, or WebP image file.'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('Image must be under 5 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}
