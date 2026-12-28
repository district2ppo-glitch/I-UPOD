export interface SavedRecentCouple {
  code: string;
  municipalityName?: string;
  groomLabel?: string;
  brideLabel?: string;
  savedAt: string;
}

const STORAGE_KEY = 'iupod_recent_couple_v1';

export function loadSavedRecentCouple(): SavedRecentCouple | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.code !== 'string' || !parsed.code.trim()) {
      return null;
    }
    return {
      code: parsed.code.trim().toUpperCase(),
      municipalityName:
        typeof parsed.municipalityName === 'string' ? parsed.municipalityName : undefined,
      groomLabel: typeof parsed.groomLabel === 'string' ? parsed.groomLabel : undefined,
      brideLabel: typeof parsed.brideLabel === 'string' ? parsed.brideLabel : undefined,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveRecentCouple(entry: Omit<SavedRecentCouple, 'savedAt'>): void {
  try {
    const cleanCode = entry.code.trim().toUpperCase();
    if (!cleanCode) return;
    const payload: SavedRecentCouple = {
      code: cleanCode,
      municipalityName: entry.municipalityName?.trim() || undefined,
      groomLabel: entry.groomLabel?.trim() || undefined,
      brideLabel: entry.brideLabel?.trim() || undefined,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

export function clearSavedRecentCouple(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
