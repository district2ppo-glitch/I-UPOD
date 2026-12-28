import { CoupleRecord, PMOCSession, SessionTrack } from '../types';
import { isMandatoryCounselingCouple } from './certificateLayout';

/**
 * Returns local calendar date as YYYY-MM-DD (avoids UTC offset drift in PH UTC+8).
 */
export function getLocalTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * True if YYYY-MM-DD is strictly earlier than local today.
 * Today and all future dates return false (allowed).
 */
export function isPastDateIso(dateIso: string, todayIso: string = getLocalTodayIso()): boolean {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return false;
  return dateIso < todayIso;
}

/**
 * Automatically derives a session's PMOC track from its enrolled couples:
 * - Defaults to 'Standard Orientation (25+)'
 * - Automatically transforms to 'Orientation & Counseling (18-25)' when >= 1 enrolled couple is <= 25
 * - Automatically reverts to 'Standard Orientation (25+)' when no enrolled couple <= 25 remains
 */
export function resolveAutoSessionTrack(
  sessionDate: string,
  enrolledCoupleIds: string[],
  allCouples: CoupleRecord[]
): SessionTrack {
  if (!enrolledCoupleIds || enrolledCoupleIds.length === 0) {
    return 'Standard Orientation (25+)';
  }
  const refDate =
    sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(sessionDate)
      ? new Date(`${sessionDate}T12:00:00`)
      : new Date();
  const coupleMap = new Map(allCouples.map((c) => [c.id, c]));

  for (const cid of enrolledCoupleIds) {
    const couple = coupleMap.get(cid);
    if (couple && isMandatoryCounselingCouple(couple, refDate)) {
      return 'Orientation & Counseling (18-25)';
    }
  }
  return 'Standard Orientation (25+)';
}

export function isOrientationAndCounselingTrack(track?: string | null): boolean {
  return Boolean(track && track.toLowerCase().includes('counseling'));
}

export function formatShortTrackLabel(track?: string | null): string {
  return isOrientationAndCounselingTrack(track) ? 'Orientation & Counseling' : 'Standard Orientation';
}

/**
 * Counts approved, non-cancelled PMOC sessions scheduled for today or a future date
 * for a given municipality.
 */
export function countUpcomingApprovedSessionsForMunicipality(
  municipalityId: string,
  sessions: PMOCSession[],
  todayIso: string = getLocalTodayIso()
): number {
  return sessions.filter(
    (s) =>
      s.municipalityId === municipalityId &&
      !s.pendingApproval &&
      s.status !== 'Cancelled' &&
      Boolean(s.date) &&
      s.date >= todayIso
  ).length;
}

/**
 * Counts pending-approval (Assistant-proposed) future sessions for a given municipality.
 */
export function countPendingApprovalUpcomingSessionsForMunicipality(
  municipalityId: string,
  sessions: PMOCSession[],
  todayIso: string = getLocalTodayIso()
): number {
  return sessions.filter(
    (s) =>
      s.municipalityId === municipalityId &&
      Boolean(s.pendingApproval) &&
      s.status !== 'Cancelled' &&
      Boolean(s.date) &&
      s.date >= todayIso
  ).length;
}
