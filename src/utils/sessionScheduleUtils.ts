import { CoupleRecord, PMOCSession, SessionTrack } from '../types';
import { isMandatoryCounselingCouple } from './certificateLayout';
import { formatDateMmDdYyyy } from './dateFormat';

export const ATTENDANCE_EARLY_CHECKIN_MINUTES = 30;

export interface AttendanceWindowEvaluation {
  allowed: boolean;
  reason:
    | 'unlocked_live'
    | 'sandbox_bypass'
    | 'super_admin_override'
    | 'locked_before_schedule'
    | 'no_session';
  unlockAt: Date | null;
  unlockDateLabel: string;
  unlockTimeLabel: string;
  countdownLabel: string;
  message: string;
}

/**
 * Parses a session date (YYYY-MM-DD) and startTime ("08:30", "8:30 AM", "13:00", etc.)
 * into an exact Asia/Manila (+08:00) Date instant.
 */
export function parseSessionStartDateTimeManila(
  dateIso?: string,
  startTime?: string
): Date | null {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return null;
  const clean = (startTime || '').trim();
  let hours = 8;
  let minutes = 0;

  const ampm = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampm) {
    hours = parseInt(ampm[1], 10);
    minutes = parseInt(ampm[2], 10);
    const mer = ampm[3].toUpperCase();
    if (mer === 'PM' && hours < 12) hours += 12;
    if (mer === 'AM' && hours === 12) hours = 0;
  } else {
    const hm = clean.match(/^(\d{1,2}):(\d{2})/);
    if (hm) {
      hours = Math.min(23, Math.max(0, parseInt(hm[1], 10)));
      minutes = Math.min(59, Math.max(0, parseInt(hm[2], 10)));
    }
  }

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const parsed = new Date(`${dateIso}T${hh}:${mm}:00+08:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatManilaTime12h(date: Date): string {
  try {
    return date.toLocaleTimeString('en-PH', {
      timeZone: 'Asia/Manila',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
}

function formatCountdownToUnlock(msRemaining: number): string {
  if (msRemaining <= 0) return 'Now open';
  const totalMinutes = Math.ceil(msRemaining / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) {
    return hours > 0 ? `in ${days}d ${hours}h` : `in ${days}d`;
  }
  if (hours > 0) {
    return mins > 0 ? `in ${hours}h ${mins}m` : `in ${hours}h`;
  }
  return `in ${Math.max(1, mins)}m`;
}

/**
 * Evaluates whether PMO / PMC attendance checkboxes may be toggled for a given session.
 * Rule:
 *  - Unlocks 30 minutes before the scheduled PMOC session start time (Asia/Manila) and stays open afterward.
 *  - Sandbox / Training sessions bypass the date/time lock so LGUs can practice anytime.
 *  - Super Admin may explicitly override the lock after confirmation.
 */
export function evaluateSessionAttendanceWindow(
  session: PMOCSession | null | undefined,
  options?: {
    isSandbox?: boolean;
    superAdminOverride?: boolean;
    now?: Date;
  }
): AttendanceWindowEvaluation {
  if (!session || !session.date) {
    return {
      allowed: false,
      reason: 'no_session',
      unlockAt: null,
      unlockDateLabel: '',
      unlockTimeLabel: '',
      countdownLabel: '',
      message: 'Couple must be enrolled in a scheduled PMOC session before confirming attendance.',
    };
  }

  const startDt = parseSessionStartDateTimeManila(session.date, session.startTime);
  const unlockAt = startDt
    ? new Date(startDt.getTime() - ATTENDANCE_EARLY_CHECKIN_MINUTES * 60 * 1000)
    : null;
  const unlockDateLabel = formatDateMmDdYyyy(session.date);
  const unlockTimeLabel = unlockAt ? formatManilaTime12h(unlockAt) : session.startTime || '8:00 AM';
  const now = options?.now || new Date();

  if (options?.isSandbox || session.isSandbox) {
    return {
      allowed: true,
      reason: 'sandbox_bypass',
      unlockAt,
      unlockDateLabel,
      unlockTimeLabel,
      countdownLabel: 'Sandbox unlocked',
      message: 'Sandbox / Training Mode — attendance date/time lock bypassed for practice.',
    };
  }

  if (options?.superAdminOverride) {
    return {
      allowed: true,
      reason: 'super_admin_override',
      unlockAt,
      unlockDateLabel,
      unlockTimeLabel,
      countdownLabel: 'Override active',
      message: `Super Admin early-unlock override active for ${session.sessionCode}.`,
    };
  }

  if (!unlockAt || now.getTime() >= unlockAt.getTime()) {
    return {
      allowed: true,
      reason: 'unlocked_live',
      unlockAt,
      unlockDateLabel,
      unlockTimeLabel,
      countdownLabel: 'Now open',
      message: `Attendance check-in open (scheduled ${unlockDateLabel} · ${session.startTime}).`,
    };
  }

  const countdownLabel = formatCountdownToUnlock(unlockAt.getTime() - now.getTime());
  return {
    allowed: false,
    reason: 'locked_before_schedule',
    unlockAt,
    unlockDateLabel,
    unlockTimeLabel,
    countdownLabel,
    message: `Attendance unlocks on ${unlockDateLabel} at ${unlockTimeLabel} (30 min before ${session.startTime} start · ${countdownLabel}).`,
  };
}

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
