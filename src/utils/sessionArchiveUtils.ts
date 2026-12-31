import { CoupleRecord, IssuedCertificate, PMOCSession } from '../types';
import { isMandatoryCounselingCouple } from './certificateLayout';
import { getLocalTodayIso } from './sessionScheduleUtils';

/**
 * Returns today's calendar date (YYYY-MM-DD) strictly in Philippines time (Asia/Manila, UTC+8).
 * Ensures the "end of the day (midnight PH time)" cutoff is accurate regardless of device timezone.
 */
export function getManilaTodayIso(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to local calendar date
  }
  return getLocalTodayIso(now);
}

/**
 * Parses a YYYY-MM-DD session date as midday in Asia/Manila (+08:00)
 * for accurate age computation and mandatory PMC (<=25) checks on the session date.
 */
export function parseSessionDateRefManila(dateStr?: string): Date {
  if (!dateStr) return new Date();
  const clean = dateStr.trim();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(clean)
    ? new Date(`${clean}T12:00:00+08:00`)
    : new Date(`${clean}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export interface SessionArchiveEvaluation {
  /** True once the session date is strictly earlier than today in PH time (past 12:00 AM PH). */
  isPastEndOfDay: boolean;
  enrolledCouples: CoupleRecord[];
  enrolledCount: number;
  pmoRequiredCount: number;
  pmoAttendedCount: number;
  pmcRequiredCount: number;
  pmcAttendedCount: number;
  unresolvedPmoCount: number;
  unresolvedPmcCount: number;
  /** Number of unique enrolled couples still missing PMO or required/assigned PMC attendance. */
  unresolvedTotalCount: number;
  /** True when every enrolled couple has PMO checked + required/assigned PMC checked (or all reverted). */
  allEnrolledSettled: boolean;
  /**
   * True when the session has automatically transferred out of PMOC Hub
   * into Certificates Released -> Scheduled Done:
   *  - Approved (not pendingApproval) and not Cancelled
   *  - Past end of day (session.date < Manila today)
   *  - Every enrolled couple is settled (unresolvedTotalCount === 0)
   */
  isScheduledDone: boolean;
  /**
   * True when the session date is past midnight PH time, NOT cancelled/pending,
   * yet >= 1 enrolled couple still has unchecked PMO or required/assigned PMC attendance.
   * Keeps the card pinned in PMOC Hub with an Action Needed alert until resolved.
   */
  needsResolutionInHub: boolean;
  /**
   * True when the session is today (or upcoming), has >= 1 enrolled couple, and all enrolled
   * couples are already settled — waiting for midnight PH time to transfer to Scheduled Done.
   */
  readyForEndOfDayTransfer: boolean;
}

/**
 * Evaluates a single PMOCSession against its enrolled couples to determine whether it belongs in
 * active PMOC Hub (upcoming / today / past-unresolved) or archived in Certificates Released -> Scheduled Done.
 */
export function evaluateSessionArchiveStatus(
  session: PMOCSession,
  couplesById: Map<string, CoupleRecord>,
  todayIso: string = getManilaTodayIso()
): SessionArchiveEvaluation {
  const enrolledCouples: CoupleRecord[] = [];
  for (const cid of session.enrolledCoupleIds || []) {
    const cp = couplesById.get(cid);
    if (cp) enrolledCouples.push(cp);
  }

  const sessionDateRef = parseSessionDateRefManila(session.date);
  let pmoAttendedCount = 0;
  let pmcRequiredCount = 0;
  let pmcAttendedCount = 0;
  let unresolvedPmoCount = 0;
  let unresolvedPmcCount = 0;
  let unresolvedTotalCount = 0;

  for (const cp of enrolledCouples) {
    const att = cp.intake?.sessionAttendance;
    const pmoDone = Boolean(att?.orientationAttended);
    const needsPmc =
      isMandatoryCounselingCouple(cp, sessionDateRef) ||
      Boolean(att?.counselingAssigned) ||
      Boolean(att?.counselingAttended);
    const pmcDone = Boolean(att?.counselingAttended);

    if (pmoDone) {
      pmoAttendedCount += 1;
    } else {
      unresolvedPmoCount += 1;
    }

    if (needsPmc) {
      pmcRequiredCount += 1;
      if (pmcDone) {
        pmcAttendedCount += 1;
      } else {
        unresolvedPmcCount += 1;
      }
    }

    const coupleUnsettled = !pmoDone || (needsPmc && !pmcDone);
    if (coupleUnsettled) {
      unresolvedTotalCount += 1;
    }
  }

  const hasValidDate = Boolean(session.date && /^\d{4}-\d{2}-\d{2}$/.test(session.date.trim()));
  const isPastEndOfDay = hasValidDate && session.date.trim() < todayIso;
  const isEligibleSession = !session.pendingApproval && session.status !== 'Cancelled';
  const allEnrolledSettled = unresolvedTotalCount === 0;

  const isScheduledDone = isEligibleSession && isPastEndOfDay && allEnrolledSettled;
  const needsResolutionInHub = isEligibleSession && isPastEndOfDay && !allEnrolledSettled;
  const readyForEndOfDayTransfer =
    isEligibleSession &&
    !isPastEndOfDay &&
    enrolledCouples.length > 0 &&
    allEnrolledSettled;

  return {
    isPastEndOfDay,
    enrolledCouples,
    enrolledCount: enrolledCouples.length,
    pmoRequiredCount: enrolledCouples.length,
    pmoAttendedCount,
    pmcRequiredCount,
    pmcAttendedCount,
    unresolvedPmoCount,
    unresolvedPmcCount,
    unresolvedTotalCount,
    allEnrolledSettled,
    isScheduledDone,
    needsResolutionInHub,
    readyForEndOfDayTransfer,
  };
}

/**
 * Extracts active (non-revoked) PMO or PMC certificate from a CoupleRecord.
 */
export function getActiveCoupleCert(
  couple: CoupleRecord,
  certType: 'orientation' | 'counseling'
): IssuedCertificate | null {
  const cert =
    certType === 'counseling'
      ? couple.counselingCertificate ||
        (couple.certificate?.certificateType === 'counseling' ? couple.certificate : undefined)
      : couple.orientationCertificate ||
        (couple.certificate && couple.certificate.certificateType !== 'counseling'
          ? couple.certificate
          : undefined);
  if (!cert || cert.revokedAt) return null;
  return cert;
}

/**
 * Extracts a clean display birth date (YYYY-MM-DD) and formatted Barangay/Municipality/Province
 * address string from a partner's Part 1 answers without exposing sensitive street numbers.
 */
export function extractPartnerArchiveDetails(
  answers: Record<string, any> | undefined
): { birthDateIso: string | null; addressLabel: string | null } {
  if (!answers || typeof answers !== 'object') {
    return { birthDateIso: null, addressLabel: null };
  }

  let birthDateIso: string | null = null;
  let addressLabel: string | null = null;

  for (const [key, val] of Object.entries(answers)) {
    if (!birthDateIso && typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val.trim()) && /birth|dob|bday/i.test(key)) {
      birthDateIso = val.trim().slice(0, 10);
    }
    if (!addressLabel && /address|residence|barangay/i.test(key) && val) {
      if (typeof val === 'string' && val.trim()) {
        addressLabel = val.trim();
      } else if (typeof val === 'object') {
        const parts: string[] = [];
        if (typeof val.barangay === 'string' && val.barangay.trim()) {
          parts.push(`Brgy. ${val.barangay.trim().replace(/^brgy\.?\s*/i, '')}`);
        }
        if (typeof val.municipality === 'string' && val.municipality.trim()) {
          parts.push(val.municipality.trim());
        } else if (typeof val.city === 'string' && val.city.trim()) {
          parts.push(val.city.trim());
        }
        if (typeof val.province === 'string' && val.province.trim()) {
          parts.push(val.province.trim());
        } else if (typeof val.country === 'string' && val.country.trim()) {
          parts.push(val.country.trim());
        }
        if (parts.length > 0) {
          addressLabel = parts.join(', ');
        }
      }
    }
  }

  return { birthDateIso, addressLabel };
}
