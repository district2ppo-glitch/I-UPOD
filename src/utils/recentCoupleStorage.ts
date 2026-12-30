export interface SavedRecentCouple {
  code: string;
  municipalityName?: string;
  groomLabel?: string;
  brideLabel?: string;
  /** Which partner last opened/answered on this phone so 1-tap resume jumps straight to their view */
  lastParty?: 'groom' | 'bride';
  /** True once this device's partner has completed Part 2 */
  myPart2Done?: boolean;
  /** True once both Groom and Bride have completed Part 2 */
  bothPart2Done?: boolean;
  /** True once a PMOC session schedule has been assigned */
  hasSchedule?: boolean;
  scheduleDate?: string;
  scheduleTime?: string;
  scheduleVenue?: string;
  scheduleTrack?: string;
  /** True once at least one active PMOC certificate has been issued */
  certIssued?: boolean;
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
      lastParty:
        parsed.lastParty === 'groom' || parsed.lastParty === 'bride'
          ? parsed.lastParty
          : undefined,
      myPart2Done: typeof parsed.myPart2Done === 'boolean' ? parsed.myPart2Done : undefined,
      bothPart2Done: typeof parsed.bothPart2Done === 'boolean' ? parsed.bothPart2Done : undefined,
      hasSchedule: typeof parsed.hasSchedule === 'boolean' ? parsed.hasSchedule : undefined,
      scheduleDate: typeof parsed.scheduleDate === 'string' ? parsed.scheduleDate : undefined,
      scheduleTime: typeof parsed.scheduleTime === 'string' ? parsed.scheduleTime : undefined,
      scheduleVenue: typeof parsed.scheduleVenue === 'string' ? parsed.scheduleVenue : undefined,
      scheduleTrack: typeof parsed.scheduleTrack === 'string' ? parsed.scheduleTrack : undefined,
      certIssued: typeof parsed.certIssued === 'boolean' ? parsed.certIssued : undefined,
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
    const existing = loadSavedRecentCouple();
    const sameCode = existing && existing.code === cleanCode ? existing : null;

    const payload: SavedRecentCouple = {
      code: cleanCode,
      municipalityName: entry.municipalityName?.trim() || sameCode?.municipalityName || undefined,
      groomLabel: entry.groomLabel?.trim() || sameCode?.groomLabel || undefined,
      brideLabel: entry.brideLabel?.trim() || sameCode?.brideLabel || undefined,
      lastParty: entry.lastParty ?? sameCode?.lastParty,
      myPart2Done: entry.myPart2Done ?? sameCode?.myPart2Done,
      bothPart2Done: entry.bothPart2Done ?? sameCode?.bothPart2Done,
      hasSchedule: entry.hasSchedule ?? sameCode?.hasSchedule,
      scheduleDate: entry.scheduleDate !== undefined ? entry.scheduleDate || undefined : sameCode?.scheduleDate,
      scheduleTime: entry.scheduleTime !== undefined ? entry.scheduleTime || undefined : sameCode?.scheduleTime,
      scheduleVenue: entry.scheduleVenue !== undefined ? entry.scheduleVenue || undefined : sameCode?.scheduleVenue,
      scheduleTrack: entry.scheduleTrack !== undefined ? entry.scheduleTrack || undefined : sameCode?.scheduleTrack,
      certIssued: entry.certIssued ?? sameCode?.certIssued,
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
