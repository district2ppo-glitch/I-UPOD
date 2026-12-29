import type {
  Counselor,
  Municipality,
  PublicBirthdayHighlight,
  User,
  UserRole,
} from '../types';

export interface BirthdayCelebrant extends PublicBirthdayHighlight {
  birthday: string; // YYYY-MM-DD
  municipalityId?: string;
}

export const STAFF_PROFILE_REQUIRED_ROLES: UserRole[] = [
  'municipal_encoder',
  'municipal_assistant',
  'district_supervisor',
  'province_manager',
];

export const STAFF_ROLE_BIRTHDAY_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  province_manager: 'Province Manager',
  district_supervisor: 'District Supervisor',
  municipal_encoder: 'Municipal Encoder',
  municipal_assistant: 'Assistant Encoder',
};

export const EDUCATIONAL_ATTAINMENT_OPTIONS = [
  'High School Graduate',
  'Vocational / Technical',
  'College Level',
  'College Graduate',
  'Post Graduate / Masteral',
  'Doctorate',
] as const;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function isValidIsoDate(val?: string | null): boolean {
  if (!val || typeof val !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val.trim());
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1920 || year > 2030 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

/**
 * Returns normalized MM-DD for a given reference year (mapping Feb 29 to Feb 28 on non-leap years).
 */
export function getBirthdayMmDdForYear(birthday: string, referenceYear: number): string | null {
  if (!isValidIsoDate(birthday)) return null;
  const mm = birthday.slice(5, 7);
  const dd = birthday.slice(8, 10);
  if (mm === '02' && dd === '29' && !isLeapYear(referenceYear)) {
    return '02-28';
  }
  return `${mm}-${dd}`;
}

export function formatBirthdayMonthDay(birthday?: string | null): string {
  if (!isValidIsoDate(birthday)) return '';
  const month = Number(birthday!.slice(5, 7));
  const day = Number(birthday!.slice(8, 10));
  const d = new Date(2024, month - 1, day);
  return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
}

function resolveUserScopeLabel(user: User, muniById: Map<string, Municipality>): string {
  const raw = (user.municipalityId || '').trim();
  if (!raw || raw === 'all') return 'Province of Iloilo';
  if (raw === 'unassigned') return 'Iloilo PMOC';
  const tokens = raw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const labels = tokens.map((tok) => {
    const muni = muniById.get(tok);
    if (muni) return muni.name;
    return tok.replace(' Congressional District', ' District');
  });
  return labels.slice(0, 2).join(', ') + (labels.length > 2 ? ` +${labels.length - 2}` : '');
}

/**
 * Collects active staff (Encoders, Assistants, Supervisors, Managers) AND active Counselors
 * who have a recorded birthday.
 */
export function collectBirthdayCelebrants(
  users: User[],
  counselors: Counselor[],
  municipalities: Municipality[]
): BirthdayCelebrant[] {
  const muniById = new Map<string, Municipality>();
  for (const m of municipalities) {
    muniById.set(m.id, m);
  }

  const results: BirthdayCelebrant[] = [];
  const seenKeys = new Set<string>();

  for (const u of users) {
    if (u.status !== 'Active') continue;
    if (!STAFF_PROFILE_REQUIRED_ROLES.includes(u.role)) continue;
    if (!isValidIsoDate(u.birthday)) continue;
    const bday = u.birthday!.trim();
    const dedupe = `${u.name.trim().toLowerCase()}|${bday.slice(5, 10)}`;
    if (seenKeys.has(dedupe)) continue;
    seenKeys.add(dedupe);
    results.push({
      id: `bday-user-${u.id}`,
      name: u.name.trim(),
      roleLabel: STAFF_ROLE_BIRTHDAY_LABELS[u.role] || u.designation || 'PMOC Staff',
      scopeLabel: resolveUserScopeLabel(u, muniById),
      mmdd: bday.slice(5, 10),
      birthday: bday,
      personType: 'staff',
      municipalityId: u.municipalityId,
    });
  }

  for (const c of counselors) {
    if (c.status !== 'Active') continue;
    if (!isValidIsoDate(c.birthday)) continue;
    const bday = c.birthday!.trim();
    const dedupe = `${c.name.trim().toLowerCase()}|${bday.slice(5, 10)}`;
    if (seenKeys.has(dedupe)) continue;
    seenKeys.add(dedupe);
    const muni = muniById.get(c.municipalityId);
    results.push({
      id: `bday-counselor-${c.id}`,
      name: c.name.trim(),
      roleLabel: c.accreditationLevel || 'PMOC Counselor',
      scopeLabel: muni ? muni.name : 'Iloilo PMOC',
      mmdd: bday.slice(5, 10),
      birthday: bday,
      personType: 'counselor',
      municipalityId: c.municipalityId,
    });
  }

  return results.sort((a, b) => a.mmdd.localeCompare(b.mmdd) || a.name.localeCompare(b.name));
}

export function getBirthdaysForDate(
  date: Date,
  users: User[],
  counselors: Counselor[],
  municipalities: Municipality[]
): BirthdayCelebrant[] {
  const year = date.getFullYear();
  const targetMmDd = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
  return collectBirthdayCelebrants(users, counselors, municipalities).filter(
    (c) => getBirthdayMmDdForYear(c.birthday, year) === targetMmDd
  );
}

export function getBirthdaysByIsoFromList(
  year: number,
  monthIndex: number,
  celebrants: BirthdayCelebrant[]
): Map<string, BirthdayCelebrant[]> {
  const map = new Map<string, BirthdayCelebrant[]>();
  const mmTarget = String(monthIndex + 1).padStart(2, '0');
  for (const c of celebrants) {
    const mmdd = getBirthdayMmDdForYear(c.birthday, year);
    if (!mmdd || !mmdd.startsWith(`${mmTarget}-`)) continue;
    const iso = `${year}-${mmdd}`;
    const list = map.get(iso) || [];
    list.push(c);
    map.set(iso, list);
  }
  return map;
}

export function getBirthdaysByIsoForMonth(
  year: number,
  monthIndex: number,
  users: User[],
  counselors: Counselor[],
  municipalities: Municipality[]
): Map<string, BirthdayCelebrant[]> {
  return getBirthdaysByIsoFromList(
    year,
    monthIndex,
    collectBirthdayCelebrants(users, counselors, municipalities)
  );
}

export function getUpcomingBirthdaysFromList(
  fromDate: Date,
  celebrants: BirthdayCelebrant[],
  windowDays = 30
): Array<BirthdayCelebrant & { isoDate: string; daysUntil: number }> {
  const baseDay = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  const upcoming: Array<BirthdayCelebrant & { isoDate: string; daysUntil: number }> = [];

  for (const c of celebrants) {
    for (const yr of [baseDay.getFullYear(), baseDay.getFullYear() + 1]) {
      const mmdd = getBirthdayMmDdForYear(c.birthday, yr);
      if (!mmdd) continue;
      const [m, d] = mmdd.split('-').map(Number);
      const occ = new Date(yr, m - 1, d);
      const diffDays = Math.round((occ.getTime() - baseDay.getTime()) / (24 * 60 * 60 * 1000));
      if (diffDays >= 0 && diffDays <= windowDays) {
        upcoming.push({
          ...c,
          isoDate: `${yr}-${mmdd}`,
          daysUntil: diffDays,
        });
        break;
      }
    }
  }

  return upcoming.sort((a, b) => a.daysUntil - b.daysUntil || a.name.localeCompare(b.name));
}

export function getUpcomingBirthdays(
  fromDate: Date,
  users: User[],
  counselors: Counselor[],
  municipalities: Municipality[],
  windowDays = 30
): Array<BirthdayCelebrant & { isoDate: string; daysUntil: number }> {
  return getUpcomingBirthdaysFromList(
    fromDate,
    collectBirthdayCelebrants(users, counselors, municipalities),
    windowDays
  );
}

export function isStaffProfileRequiredRole(role?: UserRole | null): boolean {
  return Boolean(role && STAFF_PROFILE_REQUIRED_ROLES.includes(role));
}

export function getMissingStaffProfileFields(user?: User | null): string[] {
  if (!user || !isStaffProfileRequiredRole(user.role)) return [];
  const missing: string[] = [];
  if (!user.name?.trim()) missing.push('Full Name');
  if (!isValidIsoDate(user.birthday)) missing.push('Birthday');
  if (!user.sex?.trim()) missing.push('Sex');
  if (
    !user.email?.trim() ||
    !user.email.includes('@') ||
    user.email.trim().toLowerCase().endsWith('@iupod.local')
  ) {
    missing.push('Official Email');
  }
  if (!user.contactNumber?.trim() || user.contactNumber.replace(/\D/g, '').length < 7) {
    missing.push('Contact Number');
  }
  if (!user.designation?.trim()) missing.push('Designation / Position');
  if (!user.officeEmployed?.trim()) missing.push('Office / Agency Employed');
  if (!user.educationalAttainment?.trim()) missing.push('Educational Attainment');
  const needsCourse =
    user.educationalAttainment &&
    /college|vocational|post graduate|masteral|doctorate/i.test(user.educationalAttainment);
  if (needsCourse && !user.course?.trim()) {
    missing.push('Course / Degree');
  }
  return missing;
}

export function isStaffProfileComplete(user?: User | null): boolean {
  return getMissingStaffProfileFields(user).length === 0;
}
