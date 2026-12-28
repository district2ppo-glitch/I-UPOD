import type { StructuredNameValue } from '../components/StructuredNameFields';

export interface Part1PhoneDraft {
  registrationNo: string;
  party: 'groom' | 'bride';
  partnerName: string;
  partnerNameParts?: StructuredNameValue;
  partnerBirthDate?: string;
  answers: Record<string, any>;
  stepIdx: number;
  savedAt: string;
}

const DRAFT_PREFIX = 'iupod_part1_draft_v1::';

function buildDraftKey(registrationNo: string, party: 'groom' | 'bride'): string {
  return `${DRAFT_PREFIX}${registrationNo.trim().toUpperCase()}::${party}`;
}

export function loadPart1Draft(
  registrationNo: string | undefined,
  party: 'groom' | 'bride' | null
): Part1PhoneDraft | null {
  if (!registrationNo || !party || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(buildDraftKey(registrationNo, party));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Part1PhoneDraft;
    if (!parsed || typeof parsed !== 'object' || !parsed.answers || typeof parsed.answers !== 'object') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function savePart1Draft(draft: Part1PhoneDraft): void {
  if (!draft.registrationNo || !draft.party || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      buildDraftKey(draft.registrationNo, draft.party),
      JSON.stringify(draft)
    );
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function clearPart1Draft(
  registrationNo: string | undefined,
  party: 'groom' | 'bride' | null
): void {
  if (!registrationNo || !party || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(buildDraftKey(registrationNo, party));
  } catch {
    // Ignore storage errors
  }
}
