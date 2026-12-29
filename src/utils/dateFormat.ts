/**
 * Standardized MM/DD/YYYY date formatting and parsing helpers for i-UPOD.
 * Internal storage continues to use canonical ISO YYYY-MM-DD strings so sorting,
 * Supabase persistence, and age/range calculations remain rock-solid while every
 * user-facing display and date input renders as MM/DD/YYYY.
 */

export function isValidCalendarYmd(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

/**
 * Formats an ISO date ("YYYY-MM-DD"), ISO timestamp, "MM/DD/YYYY", or Date object as "MM/DD/YYYY".
 */
export function formatDateMmDdYyyy(
  value?: string | Date | null,
  fallback = ''
): string {
  if (value === undefined || value === null || value === '') return fallback;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return fallback;
    const mm = String(value.getMonth() + 1).padStart(2, '0');
    const dd = String(value.getDate()).padStart(2, '0');
    const yyyy = String(value.getFullYear());
    return `${mm}/${dd}/${yyyy}`;
  }

  const raw = String(value).trim();
  if (!raw) return fallback;

  // Exact YYYY-MM-DD (avoid UTC shift)
  const isoOnly = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (isoOnly) {
    const yyyy = Number(isoOnly[1]);
    const mm = Number(isoOnly[2]);
    const dd = Number(isoOnly[3]);
    if (isValidCalendarYmd(yyyy, mm, dd)) {
      return `${String(mm).padStart(2, '0')}/${String(dd).padStart(2, '0')}/${yyyy}`;
    }
    return raw;
  }

  // Already MM/DD/YYYY or M/D/YYYY
  const usMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (usMatch) {
    const mm = Number(usMatch[1]);
    const dd = Number(usMatch[2]);
    const yyyy = Number(usMatch[3]);
    if (isValidCalendarYmd(yyyy, mm, dd)) {
      return `${String(mm).padStart(2, '0')}/${String(dd).padStart(2, '0')}/${yyyy}`;
    }
    return raw;
  }

  // ISO timestamp or general parseable date string
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const dd = String(parsed.getDate()).padStart(2, '0');
    const yyyy = String(parsed.getFullYear());
    return `${mm}/${dd}/${yyyy}`;
  }

  return fallback || raw;
}

/**
 * Formats an ISO timestamp or Date as "MM/DD/YYYY, hh:mm AM/PM".
 */
export function formatDateTimeMmDdYyyy(
  value?: string | Date | null,
  fallback = ''
): string {
  if (!value) return fallback;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return fallback || String(value);
  const datePart = formatDateMmDdYyyy(d);
  const timePart = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart}, ${timePart}`;
}

/**
 * Parses a user-entered "MM/DD/YYYY" (or "M/D/YYYY" or "YYYY-MM-DD") into canonical "YYYY-MM-DD".
 * Returns null if incomplete or not a real calendar date.
 */
export function parseMmDdYyyyToIso(input: string): string | null {
  const raw = (input || '').trim();
  if (!raw) return null;

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (isoMatch) {
    const yyyy = Number(isoMatch[1]);
    const mm = Number(isoMatch[2]);
    const dd = Number(isoMatch[3]);
    if (!isValidCalendarYmd(yyyy, mm, dd)) return null;
    return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }

  const usMatch = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(raw);
  if (usMatch) {
    const mm = Number(usMatch[1]);
    const dd = Number(usMatch[2]);
    const yyyy = Number(usMatch[3]);
    if (!isValidCalendarYmd(yyyy, mm, dd)) return null;
    return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }

  return null;
}

/**
 * Auto-formats typed digits into MM/DD/YYYY as the user types (e.g. "12292026" -> "12/29/2026").
 * Preserves manual slash typing and allows easy backspace deletion.
 */
export function autoFormatMmDdYyyyInput(raw: string, prevValue = ''): string {
  // If user is deleting a trailing slash, let them backspace cleanly
  if (raw.length < prevValue.length && prevValue.endsWith('/') && raw === prevValue.slice(0, -1)) {
    return raw;
  }

  // Strip everything except digits and slashes
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length === 0) return '';
  if (digits.length <= 2) {
    return raw.endsWith('/') && digits.length === 1
      ? `0${digits}/`
      : digits.length === 2 && raw.length >= prevValue.length
      ? `${digits}/`
      : digits;
  }
  if (digits.length <= 4) {
    const mm = digits.slice(0, 2);
    const dd = digits.slice(2);
    return dd.length === 2 && raw.length >= prevValue.length
      ? `${mm}/${dd}/`
      : `${mm}/${dd}`;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
}

/**
 * Formats a single ISO date or date range as "MM/DD/YYYY" or "MM/DD/YYYY – MM/DD/YYYY".
 */
export function formatIsoRangeMmDdYyyy(startIso: string, endIso?: string): string {
  const start = formatDateMmDdYyyy(startIso, startIso);
  if (!endIso || endIso === startIso) return start;
  return `${start} – ${formatDateMmDdYyyy(endIso, endIso)}`;
}
