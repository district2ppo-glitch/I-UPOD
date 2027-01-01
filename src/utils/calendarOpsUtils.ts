import {
  CalendarNoteKind,
  CalendarNoteRecord,
  Counselor,
  Municipality,
  PMOCSession,
  User,
} from '../types';
import { formatDateMmDdYyyy } from './dateFormat';

export interface CalendarEventKindMeta {
  kind: CalendarNoteKind;
  label: string;
  shortTag: string;
  description: string;
  isEventSchedule: boolean;
  districtOnly: boolean;
  requiresSupervisorOrHigher: boolean;
  titlePlaceholder: string;
  notesPlaceholder: string;
  pillClass: string;
  tagClass: string;
  cardClass: string;
  headerBgClass: string;
  iconBgClass: string;
  textAccentClass: string;
  buttonBgClass: string;
}

export const CALENDAR_EVENT_KIND_META: Record<CalendarNoteKind, CalendarEventKindMeta> = {
  district_meeting: {
    kind: 'district_meeting',
    label: 'District Meeting',
    shortTag: 'MTG',
    description: 'District-level coordination & review',
    isEventSchedule: true,
    districtOnly: true,
    requiresSupervisorOrHigher: true,
    titlePlaceholder: 'e.g., 2nd Quarter District PMOC Coordination Meeting',
    notesPlaceholder: 'Agenda items, required reports, or staff to bring attendance logs...',
    pillClass: 'bg-violet-50 border-violet-300 text-violet-950 hover:border-violet-500',
    tagClass: 'bg-violet-600 text-white',
    cardClass: 'bg-violet-50/75 border-violet-300 hover:border-violet-500',
    headerBgClass: 'bg-violet-50/80 border-violet-200',
    iconBgClass: 'bg-violet-600 text-white',
    textAccentClass: 'text-violet-800',
    buttonBgClass: 'bg-violet-700 hover:bg-violet-800',
  },
  general_conference: {
    kind: 'general_conference',
    label: 'General Conference',
    shortTag: 'CONF',
    description: 'Municipal, District, or Province assembly',
    isEventSchedule: true,
    districtOnly: false,
    requiresSupervisorOrHigher: true,
    titlePlaceholder: 'e.g., Provincial PMOC General Conference & Annual Review',
    notesPlaceholder: 'Conference theme, dress code, registration notes, or speakers...',
    pillClass: 'bg-blue-50 border-blue-300 text-blue-950 hover:border-blue-500',
    tagClass: 'bg-blue-600 text-white',
    cardClass: 'bg-blue-50/75 border-blue-300 hover:border-blue-500',
    headerBgClass: 'bg-blue-50/80 border-blue-200',
    iconBgClass: 'bg-blue-600 text-white',
    textAccentClass: 'text-blue-800',
    buttonBgClass: 'bg-blue-700 hover:bg-blue-800',
  },
  rp_lecture: {
    kind: 'rp_lecture',
    label: 'RP Lecture',
    shortTag: 'RP',
    description: 'Responsible Parenthood (District-wide)',
    isEventSchedule: true,
    districtOnly: true,
    requiresSupervisorOrHigher: false,
    titlePlaceholder: 'e.g., Responsible Parenthood & Family Planning Lecture',
    notesPlaceholder: 'Target audience, resource speaker, materials or IEC kits needed...',
    pillClass: 'bg-emerald-50 border-emerald-300 text-emerald-950 hover:border-emerald-500',
    tagClass: 'bg-emerald-600 text-white',
    cardClass: 'bg-emerald-50/75 border-emerald-300 hover:border-emerald-500',
    headerBgClass: 'bg-emerald-50/80 border-emerald-200',
    iconBgClass: 'bg-emerald-600 text-white',
    textAccentClass: 'text-emerald-800',
    buttonBgClass: 'bg-emerald-700 hover:bg-emerald-800',
  },
  ahyd_lecture: {
    kind: 'ahyd_lecture',
    label: 'AHYD Lecture',
    shortTag: 'AHYD',
    description: 'Adolescent Health & Youth Dev (District)',
    isEventSchedule: true,
    districtOnly: true,
    requiresSupervisorOrHigher: false,
    titlePlaceholder: 'e.g., AHYD School / Barangay Youth Orientation Lecture',
    notesPlaceholder: 'Partner school or SK, expected youth attendees, facilitator notes...',
    pillClass: 'bg-fuchsia-50 border-fuchsia-300 text-fuchsia-950 hover:border-fuchsia-500',
    tagClass: 'bg-fuchsia-600 text-white',
    cardClass: 'bg-fuchsia-50/75 border-fuchsia-300 hover:border-fuchsia-500',
    headerBgClass: 'bg-fuchsia-50/80 border-fuchsia-200',
    iconBgClass: 'bg-fuchsia-600 text-white',
    textAccentClass: 'text-fuchsia-800',
    buttonBgClass: 'bg-fuchsia-700 hover:bg-fuchsia-800',
  },
  other_event: {
    kind: 'other_event',
    label: 'Other Events',
    shortTag: 'EVT',
    description: 'Municipal or District special activity',
    isEventSchedule: true,
    districtOnly: false,
    requiresSupervisorOrHigher: false,
    titlePlaceholder: 'e.g., Barangay Population Caravan, Special Outreach, Workshop',
    notesPlaceholder: 'Key reminders, logistics, or partner offices involved...',
    pillClass: 'bg-amber-50 border-amber-300 text-amber-950 hover:border-amber-500',
    tagClass: 'bg-amber-600 text-white',
    cardClass: 'bg-amber-50/75 border-amber-300 hover:border-amber-500',
    headerBgClass: 'bg-amber-50/80 border-amber-200',
    iconBgClass: 'bg-amber-600 text-white',
    textAccentClass: 'text-amber-800',
    buttonBgClass: 'bg-amber-700 hover:bg-amber-800',
  },
  official_activity: {
    kind: 'official_activity',
    label: 'Official Activity',
    shortTag: 'ACT',
    description: 'General official calendar activity',
    isEventSchedule: true,
    districtOnly: false,
    requiresSupervisorOrHigher: true,
    titlePlaceholder: 'e.g., Official Calendar Activity',
    notesPlaceholder: 'Special instructions or remarks...',
    pillClass: 'bg-indigo-50 border-indigo-300 text-indigo-950 hover:border-indigo-500',
    tagClass: 'bg-indigo-600 text-white',
    cardClass: 'bg-indigo-50/75 border-indigo-300 hover:border-indigo-500',
    headerBgClass: 'bg-indigo-50/80 border-indigo-200',
    iconBgClass: 'bg-indigo-600 text-white',
    textAccentClass: 'text-indigo-800',
    buttonBgClass: 'bg-indigo-700 hover:bg-indigo-800',
  },
  lgu_no_work: {
    kind: 'lgu_no_work',
    label: 'LGU Holiday / No Work',
    shortTag: 'NO WORK',
    description: 'Warns staff when plotting PMOC',
    isEventSchedule: false,
    districtOnly: false,
    requiresSupervisorOrHigher: false,
    titlePlaceholder: 'e.g., Municipal Fiesta — No Work, Special LGU Holiday, Office Closed',
    notesPlaceholder: 'e.g., Executive Order No. 12 — Local Holiday. Please schedule PMOC on another date.',
    pillClass: 'bg-rose-50 border-rose-300 text-rose-950 hover:border-rose-500',
    tagClass: 'bg-rose-600 text-white',
    cardClass: 'bg-rose-50/75 border-rose-300 hover:border-rose-500',
    headerBgClass: 'bg-rose-50/80 border-rose-200',
    iconBgClass: 'bg-rose-600 text-white',
    textAccentClass: 'text-rose-800',
    buttonBgClass: 'bg-rose-700 hover:bg-rose-800',
  },
};

export function getCalendarNoteMeta(kind: CalendarNoteKind): CalendarEventKindMeta {
  return CALENDAR_EVENT_KIND_META[kind] || CALENDAR_EVENT_KIND_META.other_event;
}

export function isCalendarEventScheduleKind(kind: CalendarNoteKind): boolean {
  return kind !== 'lgu_no_work';
}

export function isDistrictOnlyCalendarKind(kind: CalendarNoteKind): boolean {
  return kind === 'district_meeting' || kind === 'rp_lecture' || kind === 'ahyd_lecture';
}

export function isSupervisorOnlyCalendarKind(kind: CalendarNoteKind): boolean {
  return (
    kind === 'district_meeting' ||
    kind === 'general_conference' ||
    kind === 'official_activity'
  );
}

export interface PhilippineHoliday {
  date: string; // YYYY-MM-DD
  name: string;
  shortName: string;
  category: 'regular' | 'special_non_working';
}

export interface SessionCounselorConflict {
  counselorId: string;
  counselorName: string;
  otherSessionId: string;
  otherSessionCode: string;
  otherMunicipalityId: string;
  otherMunicipalityName: string;
  otherTimeRange: string;
}

export interface SessionCapacityStatus {
  enrolled: number;
  max: number;
  ratio: number;
  percent: number;
  level: 'normal' | 'nearly_full' | 'full';
  label: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatYmd(year: number, month1Based: number, day: number): string {
  return `${year}-${pad2(month1Based)}-${pad2(day)}`;
}

/**
 * Meeus/Jones/Butcher Gregorian Easter algorithm.
 * Returns local Date for Easter Sunday of the given year.
 */
function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=March, 4=April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function shiftDateYmd(base: Date, deltaDays: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays);
  return formatYmd(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/**
 * Last Monday of August (National Heroes Day — RA 9492).
 */
function getLastMondayOfAugust(year: number): string {
  const aug31 = new Date(year, 7, 31); // Month 7 = August
  const dow = aug31.getDay(); // 0=Sun, 1=Mon, ...
  const offsetToMonday = (dow + 6) % 7;
  const day = 31 - offsetToMonday;
  return formatYmd(year, 8, day);
}

/**
 * Computes Philippine Regular & Special Non-Working Holidays dynamically for any year.
 */
export function getPhilippineHolidaysForYear(year: number): PhilippineHoliday[] {
  const easter = getEasterSunday(year);
  const list: PhilippineHoliday[] = [
    {
      date: formatYmd(year, 1, 1),
      name: "New Year's Day",
      shortName: "New Year's Day",
      category: 'regular',
    },
    {
      date: shiftDateYmd(easter, -3),
      name: 'Maundy Thursday',
      shortName: 'Maundy Thu',
      category: 'regular',
    },
    {
      date: shiftDateYmd(easter, -2),
      name: 'Good Friday',
      shortName: 'Good Friday',
      category: 'regular',
    },
    {
      date: shiftDateYmd(easter, -1),
      name: 'Black Saturday',
      shortName: 'Black Sat',
      category: 'special_non_working',
    },
    {
      date: formatYmd(year, 4, 9),
      name: 'Araw ng Kagitingan (Day of Valor)',
      shortName: 'Araw ng Kagitingan',
      category: 'regular',
    },
    {
      date: formatYmd(year, 5, 1),
      name: 'Labor Day',
      shortName: 'Labor Day',
      category: 'regular',
    },
    {
      date: formatYmd(year, 6, 12),
      name: 'Independence Day',
      shortName: 'Independence Day',
      category: 'regular',
    },
    {
      date: formatYmd(year, 8, 21),
      name: 'Ninoy Aquino Day',
      shortName: 'Ninoy Aquino Day',
      category: 'special_non_working',
    },
    {
      date: getLastMondayOfAugust(year),
      name: 'National Heroes Day',
      shortName: 'National Heroes Day',
      category: 'regular',
    },
    {
      date: formatYmd(year, 11, 1),
      name: "All Saints' Day",
      shortName: "All Saints' Day",
      category: 'special_non_working',
    },
    {
      date: formatYmd(year, 11, 2),
      name: "All Souls' Day",
      shortName: "All Souls' Day",
      category: 'special_non_working',
    },
    {
      date: formatYmd(year, 11, 30),
      name: 'Bonifacio Day',
      shortName: 'Bonifacio Day',
      category: 'regular',
    },
    {
      date: formatYmd(year, 12, 8),
      name: 'Feast of the Immaculate Conception',
      shortName: 'Immaculate Conception',
      category: 'special_non_working',
    },
    {
      date: formatYmd(year, 12, 24),
      name: 'Christmas Eve',
      shortName: 'Christmas Eve',
      category: 'special_non_working',
    },
    {
      date: formatYmd(year, 12, 25),
      name: 'Christmas Day',
      shortName: 'Christmas Day',
      category: 'regular',
    },
    {
      date: formatYmd(year, 12, 30),
      name: 'Rizal Day',
      shortName: 'Rizal Day',
      category: 'regular',
    },
    {
      date: formatYmd(year, 12, 31),
      name: 'Last Day of the Year',
      shortName: "New Year's Eve",
      category: 'special_non_working',
    },
  ];

  return list.sort((a, b) => a.date.localeCompare(b.date));
}

export function getPhilippineHolidaysMapForYears(
  years: number[]
): Map<string, PhilippineHoliday[]> {
  const map = new Map<string, PhilippineHoliday[]>();
  const uniqueYears = Array.from(new Set(years.filter((y) => Number.isFinite(y) && y >= 1970)));
  for (const year of uniqueYears) {
    for (const h of getPhilippineHolidaysForYear(year)) {
      const existing = map.get(h.date) || [];
      existing.push(h);
      map.set(h.date, existing);
    }
  }
  return map;
}

export function getPhilippineHolidaysForDate(isoDate: string): PhilippineHoliday[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return [];
  const year = Number(isoDate.slice(0, 4));
  if (!Number.isFinite(year)) return [];
  return getPhilippineHolidaysForYear(year).filter((h) => h.date === isoDate);
}

/**
 * Checks whether a calendar date (YYYY-MM-DD) falls within a CalendarNoteRecord's effective span.
 */
export function isIsoDateWithinCalendarNote(
  isoDate: string,
  note: CalendarNoteRecord
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  if (note.isWholeMonth) {
    return isoDate.slice(0, 7) === note.startDate.slice(0, 7);
  }
  const end = note.endDate && note.endDate >= note.startDate ? note.endDate : note.startDate;
  return isoDate >= note.startDate && isoDate <= end;
}

/**
 * Checks whether a CalendarNoteRecord overlaps a given calendar month (year, 0-based monthIndex).
 */
export function doesCalendarNoteOverlapMonth(
  note: CalendarNoteRecord,
  year: number,
  monthIndex: number
): boolean {
  const monthPrefix = `${year}-${pad2(monthIndex + 1)}`;
  if (note.isWholeMonth) {
    return note.startDate.slice(0, 7) === monthPrefix;
  }
  const firstDay = `${monthPrefix}-01`;
  const lastDayDate = new Date(year, monthIndex + 1, 0);
  const lastDay = formatYmd(year, monthIndex + 1, lastDayDate.getDate());
  const end = note.endDate && note.endDate >= note.startDate ? note.endDate : note.startDate;
  return note.startDate <= lastDay && end >= firstDay;
}

/**
 * Resolves whether a CalendarNoteRecord applies to a specific municipality.
 */
export function doesCalendarNoteApplyToMunicipality(
  note: CalendarNoteRecord,
  municipalityId: string,
  municipalities: Municipality[]
): boolean {
  const muni = municipalities.find((m) => m.id === municipalityId);
  if (!muni) return false;

  // Hard district supervisor boundary clamp if present
  if (note.authorDistrictScope && note.authorDistrictScope.length > 0) {
    if (!note.authorDistrictScope.includes(muni.district)) return false;
  }

  if (note.scopeType === 'all') return true;

  if (note.scopeType === 'districts') {
    return note.targetDistricts.includes(muni.district);
  }

  return (
    note.targetMunicipalityIds.includes(muni.id) ||
    note.targetDistricts.includes(muni.district)
  );
}

/**
 * Resolves whether a CalendarNoteRecord is relevant when viewing a specific Congressional District
 * (or 'all' districts).
 */
export function doesCalendarNoteApplyToDistrictView(
  note: CalendarNoteRecord,
  selectedDistrict: string,
  highlightMuniId: string,
  municipalities: Municipality[]
): boolean {
  if (highlightMuniId !== 'all') {
    return doesCalendarNoteApplyToMunicipality(note, highlightMuniId, municipalities);
  }

  if (selectedDistrict === 'all') return true;

  const districtMunis = municipalities.filter((m) => m.district === selectedDistrict);
  return districtMunis.some((m) =>
    doesCalendarNoteApplyToMunicipality(note, m.id, municipalities)
  );
}

/**
 * Filters all calendar notes down to the strict set a logged-in user is permitted to see.
 * - Super Admin & Province Manager: all notes
 * - District Supervisor: notes targeting any municipality in their authorized district(s) or authored by them
 * - Municipal Encoder: notes targeting any of their directly assigned municipalities or authored by them
 * - Assistant Encoder: strictly notes targeting their single assigned municipality (read-only)
 */
export function filterCalendarNotesForUser(
  notes: CalendarNoteRecord[],
  user: User | null,
  municipalities: Municipality[],
  authorizedDistricts: string[],
  directlyAssignedMuniIds: Set<string>
): CalendarNoteRecord[] {
  if (!user) return [];
  if (user.role === 'super_admin' || user.role === 'province_manager') {
    return notes;
  }

  if (user.role === 'district_supervisor') {
    const allowedMunis = municipalities.filter((m) =>
      authorizedDistricts.includes(m.district)
    );
    return notes.filter(
      (n) =>
        n.createdByUserId === user.id ||
        allowedMunis.some((m) => doesCalendarNoteApplyToMunicipality(n, m.id, municipalities))
    );
  }

  if (user.role === 'municipal_encoder') {
    const assignedList = Array.from(directlyAssignedMuniIds);
    return notes.filter(
      (n) =>
        n.createdByUserId === user.id ||
        assignedList.some((mId) => doesCalendarNoteApplyToMunicipality(n, mId, municipalities))
    );
  }

  // municipal_assistant: strictly scoped to their assigned municipality only
  const assignedList = Array.from(directlyAssignedMuniIds);
  if (assignedList.length === 0) return [];
  return notes.filter((n) =>
    assignedList.some((mId) => doesCalendarNoteApplyToMunicipality(n, mId, municipalities))
  );
}

/**
 * Checks whether the current user can edit or delete a specific CalendarNoteRecord.
 */
export function canUserManageCalendarNote(
  note: CalendarNoteRecord,
  user: User | null,
  authorizedDistricts: string[],
  directlyAssignedMuniIds: Set<string>,
  municipalities: Municipality[]
): boolean {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  if (user.role === 'province_manager') {
    return note.kind !== 'rp_lecture' && note.kind !== 'ahyd_lecture';
  }
  if (user.role === 'municipal_assistant') return false;

  if (user.role === 'district_supervisor') {
    if (note.kind === 'rp_lecture' || note.kind === 'ahyd_lecture') return false;
    if (note.createdByUserId === user.id) return true;
    // Supervisors can manage LGU encoder notes & lectures inside their authorized district(s), but not Manager/Super Admin entries
    if (
      note.createdByRole === 'super_admin' ||
      note.createdByRole === 'province_manager'
    ) {
      return false;
    }
    if (note.scopeType === 'districts' && note.targetDistricts.length > 0) {
      return note.targetDistricts.every((d) => authorizedDistricts.includes(d));
    }
    const muniById = new Map(municipalities.map((m) => [m.id, m]));
    const targetedMunis = note.targetMunicipalityIds
      .map((id) => muniById.get(id))
      .filter((m): m is Municipality => Boolean(m));
    return (
      targetedMunis.length > 0 &&
      targetedMunis.every((m) => authorizedDistricts.includes(m.district))
    );
  }

  if (user.role === 'municipal_encoder') {
    if (note.createdByUserId !== user.id) return false;
    if (isSupervisorOnlyCalendarKind(note.kind)) return false;
    if (note.kind === 'rp_lecture' || note.kind === 'ahyd_lecture') {
      const encoderDistricts = new Set(
        municipalities
          .filter((m) => directlyAssignedMuniIds.has(m.id))
          .map((m) => m.district)
          .filter(Boolean)
      );
      return (
        note.scopeType === 'districts' &&
        note.targetDistricts.length > 0 &&
        note.targetDistricts.every((d) => encoderDistricts.has(d))
      );
    }
    return (
      (note.kind === 'lgu_no_work' || note.kind === 'other_event') &&
      note.scopeType === 'municipalities' &&
      note.targetMunicipalityIds.length > 0 &&
      note.targetMunicipalityIds.every((id) => directlyAssignedMuniIds.has(id))
    );
  }

  return false;
}

/**
 * Returns any LGU No-Work / Holiday notes AND Philippine holidays overlapping a specific
 * date & municipality — used to display the red non-blocking override warning in the
 * Schedule Form and Transfer Modal.
 */
export function getNoWorkWarningsForDate(
  isoDate: string,
  municipalityId: string,
  calendarNotes: CalendarNoteRecord[],
  municipalities: Municipality[]
): {
  lguNoWorkNotes: CalendarNoteRecord[];
  phHolidays: PhilippineHoliday[];
} {
  if (!isoDate) return { lguNoWorkNotes: [], phHolidays: [] };

  const phHolidays = getPhilippineHolidaysForDate(isoDate);
  const lguNoWorkNotes = municipalityId
    ? calendarNotes.filter(
        (n) =>
          n.kind === 'lgu_no_work' &&
          isIsoDateWithinCalendarNote(isoDate, n) &&
          doesCalendarNoteApplyToMunicipality(n, municipalityId, municipalities)
      )
    : [];

  return { lguNoWorkNotes, phHolidays };
}

/**
 * Formats a concise human-readable audience label for a CalendarNoteRecord.
 */
export function formatCalendarNoteScopeLabel(
  note: CalendarNoteRecord,
  municipalities: Municipality[]
): string {
  if (note.scopeType === 'all') {
    if (note.authorDistrictScope && note.authorDistrictScope.length > 0) {
      return note.authorDistrictScope.join(', ');
    }
    return 'All Municipalities (Province-Wide)';
  }

  const parts: string[] = [];
  if (note.targetDistricts.length > 0) {
    parts.push(note.targetDistricts.join(', '));
  }
  if (note.targetMunicipalityIds.length > 0) {
    const muniById = new Map(municipalities.map((m) => [m.id, m.name]));
    const names = note.targetMunicipalityIds
      .map((id) => muniById.get(id))
      .filter((name): name is string => Boolean(name));
    if (names.length <= 3) {
      parts.push(names.join(', '));
    } else {
      parts.push(`${names.slice(0, 2).join(', ')} +${names.length - 2} LGUs`);
    }
  }
  return parts.join(' · ') || 'Selected LGUs';
}

/**
 * Formats a human-readable date span label for a CalendarNoteRecord.
 */
export function formatCalendarNoteDateLabel(note: CalendarNoteRecord): string {
  if (note.isWholeMonth) {
    const [y, m] = note.startDate.split('-').map(Number);
    if (y && m) {
      const monthName = new Date(y, m - 1, 1).toLocaleDateString('en-PH', {
        month: 'long',
        year: 'numeric',
      });
      return `Whole Month · ${monthName}`;
    }
    return 'Whole Month';
  }
  if (!note.endDate || note.endDate === note.startDate) {
    return formatDateMmDdYyyy(note.startDate, note.startDate);
  }
  return `${formatDateMmDdYyyy(note.startDate, note.startDate)} to ${formatDateMmDdYyyy(
    note.endDate,
    note.endDate
  )}`;
}

/**
 * Computes capacity fill status for a PMOCSession.
 */
export function getSessionCapacityStatus(
  enrolledCount: number,
  maxCapacity: number
): SessionCapacityStatus {
  const max = Math.max(1, maxCapacity || 1);
  const enrolled = Math.max(0, enrolledCount || 0);
  const ratio = enrolled / max;
  const percent = Math.min(100, Math.round(ratio * 100));

  if (ratio >= 1) {
    return {
      enrolled,
      max,
      ratio,
      percent,
      level: 'full',
      label: 'Full',
    };
  }
  if (ratio >= 0.8) {
    return {
      enrolled,
      max,
      ratio,
      percent,
      level: 'nearly_full',
      label: 'Nearly full',
    };
  }
  return {
    enrolled,
    max,
    ratio,
    percent,
    level: 'normal',
    label: 'Open',
  };
}

function getAllCounselorIdsForSession(session: PMOCSession): string[] {
  const set = new Set<string>();
  if (session.leadCounselorId) set.add(session.leadCounselorId);
  for (const id of session.coCounselorIds || []) {
    if (id) set.add(id);
  }
  for (const id of session.orientationCounselorIds || []) {
    if (id) set.add(id);
  }
  for (const id of session.counselingCounselorIds || []) {
    if (id) set.add(id);
  }
  return Array.from(set);
}

/**
 * Detects same-day counselor double-bookings across non-cancelled sessions.
 * Returns a Map keyed by sessionId with all conflicts involving that session.
 */
export function buildSessionCounselorConflictMap(
  sessions: PMOCSession[],
  counselors: Counselor[],
  municipalities: Municipality[]
): Map<string, SessionCounselorConflict[]> {
  const conflictMap = new Map<string, SessionCounselorConflict[]>();
  const counselorById = new Map(counselors.map((c) => [c.id, c]));
  const muniById = new Map(municipalities.map((m) => [m.id, m]));

  // Group active (non-cancelled) sessions by date
  const byDate = new Map<string, PMOCSession[]>();
  for (const s of sessions) {
    if (s.status === 'Cancelled') continue;
    const list = byDate.get(s.date) || [];
    list.push(s);
    byDate.set(s.date, list);
  }

  for (const [, daySessions] of byDate.entries()) {
    if (daySessions.length < 2) continue;

    // Map counselorId -> sessions on this date
    const byCounselor = new Map<string, PMOCSession[]>();
    for (const s of daySessions) {
      for (const cid of getAllCounselorIdsForSession(s)) {
        const list = byCounselor.get(cid) || [];
        list.push(s);
        byCounselor.set(cid, list);
      }
    }

    for (const [counselorId, bookedSessions] of byCounselor.entries()) {
      if (bookedSessions.length < 2) continue;
      const counselorName = counselorById.get(counselorId)?.name || 'Assigned Counselor';

      for (const session of bookedSessions) {
        const existing = conflictMap.get(session.id) || [];
        for (const other of bookedSessions) {
          if (other.id === session.id) continue;
          const otherMuni = muniById.get(other.municipalityId);
          existing.push({
            counselorId,
            counselorName,
            otherSessionId: other.id,
            otherSessionCode: other.sessionCode,
            otherMunicipalityId: other.municipalityId,
            otherMunicipalityName: otherMuni?.name || 'Another LGU',
            otherTimeRange: `${other.startTime}–${other.endTime}`,
          });
        }
        conflictMap.set(session.id, existing);
      }
    }
  }

  return conflictMap;
}
