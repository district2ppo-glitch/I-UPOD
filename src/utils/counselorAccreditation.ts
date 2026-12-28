import { Counselor } from '../types';

export type AccreditationValidityState = 'valid' | 'expiring_soon' | 'expired' | 'not_set';

export interface AccreditationStatusInfo {
  state: AccreditationValidityState;
  daysRemaining: number | null;
  label: string;
  detail: string;
}

export interface ExpiringCounselorAlert {
  counselor: Counselor;
  status: AccreditationStatusInfo;
}

/**
 * Parse a YYYY-MM-DD calendar date string in local time so timezone offsets never shift the day.
 */
export function parseLocalIsoDate(iso?: string): Date | null {
  if (!iso || typeof iso !== 'string') return null;
  const trimmed = iso.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) {
    const fallback = new Date(trimmed);
    return Number.isNaN(fallback.getTime())
      ? null
      : new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate());
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const d = new Date(year, month, day);
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) {
    return null;
  }
  return d;
}

export function formatAccreditationDate(iso?: string): string {
  const d = parseLocalIsoDate(iso);
  if (!d) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Evaluates whether a counselor's accreditation validity date is valid, expiring within 6 calendar months,
 * or already expired.
 */
export function evaluateAccreditationStatus(
  validUntil?: string,
  referenceDate: Date = new Date()
): AccreditationStatusInfo {
  const expiry = parseLocalIsoDate(validUntil);
  if (!expiry) {
    return {
      state: 'not_set',
      daysRemaining: null,
      label: 'No validity set',
      detail: '',
    };
  }

  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  const msPerDay = 1000 * 60 * 60 * 24;
  const daysRemaining = Math.round((expiry.getTime() - today.getTime()) / msPerDay);

  if (daysRemaining < 0) {
    const overdue = Math.abs(daysRemaining);
    const detail =
      overdue === 1
        ? 'Expired yesterday'
        : overdue < 60
        ? `Expired ${overdue} days ago`
        : `Expired ${Math.floor(overdue / 30)} mos ago`;
    return {
      state: 'expired',
      daysRemaining,
      label: 'Expired',
      detail,
    };
  }

  // Exact 6 calendar months from today
  const sixMonthsCutoff = new Date(
    today.getFullYear(),
    today.getMonth() + 6,
    today.getDate()
  );

  if (expiry.getTime() <= sixMonthsCutoff.getTime()) {
    let detail: string;
    if (daysRemaining === 0) {
      detail = 'Expires today';
    } else if (daysRemaining === 1) {
      detail = 'Expires tomorrow';
    } else if (daysRemaining <= 30) {
      detail = `Expires in ${daysRemaining} days`;
    } else {
      const approxMonths = Math.max(1, Math.round(daysRemaining / 30.44));
      detail = `Expires in ~${approxMonths} ${approxMonths === 1 ? 'mo' : 'mos'} (${daysRemaining}d)`;
    }
    return {
      state: 'expiring_soon',
      daysRemaining,
      label: 'Expiring within 6 mos',
      detail,
    };
  }

  const approxMonths = Math.max(6, Math.floor(daysRemaining / 30.44));
  const detail =
    approxMonths >= 24
      ? `Valid for ${Math.floor(approxMonths / 12)} yrs`
      : `Valid for ${approxMonths} mos`;

  return {
    state: 'valid',
    daysRemaining,
    label: 'Valid',
    detail,
  };
}

/**
 * Returns active counselors whose accreditation expires within 6 months (or has already expired),
 * sorted most urgent first.
 */
export function getExpiringCounselorAlerts(
  counselors: Counselor[],
  referenceDate: Date = new Date()
): ExpiringCounselorAlert[] {
  const alerts: ExpiringCounselorAlert[] = [];

  for (const counselor of counselors) {
    if (counselor.status !== 'Active') continue;
    const status = evaluateAccreditationStatus(counselor.accreditationValidUntil, referenceDate);
    if (status.state === 'expired' || status.state === 'expiring_soon') {
      alerts.push({ counselor, status });
    }
  }

  return alerts.sort((a, b) => {
    const da = a.status.daysRemaining ?? Number.POSITIVE_INFINITY;
    const db = b.status.daysRemaining ?? Number.POSITIVE_INFINITY;
    if (da !== db) return da - db;
    return a.counselor.name.localeCompare(b.counselor.name);
  });
}
