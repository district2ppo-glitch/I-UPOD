import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  CalendarNoteKind,
  CalendarNoteRecord,
  CalendarNoteScopeType,
  Counselor,
  Municipality,
  PMOCSession,
} from '../types';
import { isSafeImageUrl } from '../utils/pmocUtils';
import { isOrientationAndCounselingTrack, isPastDateIso } from '../utils/sessionScheduleUtils';
import {
  buildSessionCounselorConflictMap,
  doesCalendarNoteApplyToDistrictView,
  doesCalendarNoteOverlapMonth,
  formatCalendarNoteDateLabel,
  formatCalendarNoteScopeLabel,
  getCalendarNoteMeta,
  getNoWorkWarningsForDate,
  getPhilippineHolidaysMapForYears,
  getSessionCapacityStatus,
  isCalendarEventScheduleKind,
  isIsoDateWithinCalendarNote,
} from '../utils/calendarOpsUtils';
import { SessionCounselorMovingStrip } from './CounselorMovingCards';
import { CalendarNoteModal } from './CalendarNoteModal';
import { PrintableMonthlyCalendarModal } from './PrintableMonthlyCalendarModal';
import { DateInputMmDdYyyy } from './DateInputMmDdYyyy';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import { useIUPOD } from '../context/IUPODContext';
import { type BirthdayCelebrant, getBirthdaysByIsoFromList } from '../utils/birthdayUtils';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Cake,
  Calendar,
  CalendarDays,
  CalendarOff,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  GripVertical,
  List,
  Loader2,
  MapPin,
  Megaphone,
  Pencil,
  Plus,
  Printer,
  Square,
  StickyNote,
  Trash2,
  Users,
  X,
} from 'lucide-react';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MONOGRAM_STYLES = [
  'bg-sky-100 text-sky-900 border-sky-300',
  'bg-emerald-100 text-emerald-900 border-emerald-300',
  'bg-amber-100 text-amber-900 border-amber-300',
  'bg-indigo-100 text-indigo-900 border-indigo-300',
  'bg-rose-100 text-rose-900 border-rose-300',
  'bg-teal-100 text-teal-900 border-teal-300',
];

function getMunicipalityTone(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 33 + id.charCodeAt(i)) >>> 0;
  }
  return MONOGRAM_STYLES[hash % MONOGRAM_STYLES.length];
}

function getMunicipalityMonogram(name: string): string {
  const words = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'LG';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export const MunicipalityLogoBadge: React.FC<{
  municipality?: Municipality | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}> = ({ municipality, size = 'xs' }) => {
  const dims =
    size === 'lg'
      ? 'w-11 h-11 text-xs'
      : size === 'md'
      ? 'w-9 h-9 text-xs'
      : size === 'sm'
      ? 'w-7 h-7 text-[10px]'
      : 'w-5 h-5 text-[8.5px]';

  if (municipality?.logoUrl && isSafeImageUrl(municipality.logoUrl)) {
    return (
      <span
        className={`${dims} rounded-full overflow-hidden border border-slate-200 bg-white flex items-center justify-center shrink-0 p-[1px]`}
      >
        <img
          src={municipality.logoUrl}
          alt={municipality.name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain rounded-full"
        />
      </span>
    );
  }

  const tone = getMunicipalityTone(municipality?.id || municipality?.name || 'muni');
  return (
    <span
      className={`${dims} rounded-full border font-bold flex items-center justify-center shrink-0 leading-none select-none ${tone}`}
    >
      {getMunicipalityMonogram(municipality?.name || 'LGU')}
    </span>
  );
};

export function resolveSessionTeamCounselors(
  session: PMOCSession,
  counselors: Counselor[]
): { orientation: Counselor[]; counseling: Counselor[] } {
  const byId = new Map(counselors.map((c) => [c.id, c]));

  const pmoIds =
    session.orientationCounselorIds && session.orientationCounselorIds.length > 0
      ? session.orientationCounselorIds
      : Array.from(
          new Set(
            [session.leadCounselorId, ...(session.coCounselorIds || [])].filter(
              (id): id is string => Boolean(id)
            )
          )
        );

  const pmcIds =
    session.counselingCounselorIds && session.counselingCounselorIds.length > 0
      ? session.counselingCounselorIds
      : session.leadCounselorId
      ? [session.leadCounselorId]
      : [];

  return {
    orientation: pmoIds
      .map((id) => byId.get(id))
      .filter((c): c is Counselor => Boolean(c)),
    counseling: pmcIds
      .map((id) => byId.get(id))
      .filter((c): c is Counselor => Boolean(c)),
  };
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

interface DistrictScheduleCalendarProps {
  municipalities: Municipality[];
  sessions: PMOCSession[];
  counselors: Counselor[];
  calendarNotes?: CalendarNoteRecord[];
  activeMunicipalityId: string;
  editableMunicipalityIds: Set<string>;
  canSwitchDistrict: boolean;
  canPlot: boolean;
  canCreate?: boolean;
  canTransfer: boolean;
  isAssistantRole: boolean;
  canConfirmTransfers: boolean;
  canCreateCalendarNotes?: boolean;
  canCreateOfficialActivities?: boolean;
  isSuperAdmin?: boolean;
  isManagerOrAdmin?: boolean;
  isSupervisorOnly?: boolean;
  allowedNoteDistricts?: string[];
  allowedNoteMunicipalities?: Municipality[];
  canManageCalendarNote?: (note: CalendarNoteRecord) => boolean;
  onSaveCalendarNote?: (input: {
    id?: string;
    kind: CalendarNoteKind;
    title: string;
    description?: string;
    startDate: string;
    endDate?: string;
    isWholeMonth?: boolean;
    startTime?: string;
    endTime?: string;
    venue?: string;
    scopeType: CalendarNoteScopeType;
    targetDistricts: string[];
    targetMunicipalityIds: string[];
  }) => Promise<{ success: boolean; error?: string }>;
  onDeleteCalendarNote?: (noteId: string) => Promise<{ success: boolean; error?: string }>;
  onPlotDate: (isoDate: string) => void;
  onEditSession: (session: PMOCSession) => void;
  onDeleteSession?: (sessionId: string) => Promise<void> | void;
  onTransferSession: (sessionId: string, targetDate: string) => Promise<void>;
  onConfirmTransfer?: (sessionId: string) => Promise<void>;
  onDeclineTransfer?: (sessionId: string) => Promise<void>;
  onApprovePendingSession?: (sessionId: string) => Promise<void> | void;
  onDeclinePendingSession?: (sessionId: string) => Promise<void> | void;
  onPrintAttendanceSheet?: (session: PMOCSession) => void;
}

export const DistrictScheduleCalendar: React.FC<DistrictScheduleCalendarProps> = ({
  municipalities,
  sessions,
  counselors,
  calendarNotes = [],
  activeMunicipalityId,
  editableMunicipalityIds,
  canSwitchDistrict,
  canPlot,
  canCreate,
  canTransfer,
  isAssistantRole,
  canConfirmTransfers,
  canCreateCalendarNotes = false,
  canCreateOfficialActivities = false,
  isSuperAdmin = false,
  isManagerOrAdmin = false,
  isSupervisorOnly = false,
  allowedNoteDistricts = [],
  allowedNoteMunicipalities = [],
  canManageCalendarNote,
  onSaveCalendarNote,
  onDeleteCalendarNote,
  onPlotDate,
  onEditSession,
  onDeleteSession,
  onTransferSession,
  onConfirmTransfer,
  onDeclineTransfer,
  onApprovePendingSession,
  onDeclinePendingSession,
  onPrintAttendanceSheet,
}) => {
  const { birthdayCelebrants, currentUser, toggleCalendarNoteAttendance } = useIUPOD();
  const todayIso = useMemo(() => getTodayIso(), []);
  const [viewMode, setViewMode] = useState<'month' | 'agenda'>('month');
  const [calendarLayerFilter, setCalendarLayerFilter] = useState<'all' | 'pmoc' | 'events'>('all');
  const [overflowDayIso, setOverflowDayIso] = useState<string | null>(null);
  const [agendaRsvpBusyId, setAgendaRsvpBusyId] = useState<string | null>(null);
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const activeMuni = useMemo(() => {
    if (activeMunicipalityId !== 'all') {
      return municipalities.find((m) => m.id === activeMunicipalityId) || null;
    }
    const firstEditableId = Array.from(editableMunicipalityIds)[0];
    return municipalities.find((m) => m.id === firstEditableId) || municipalities[0] || null;
  }, [municipalities, activeMunicipalityId, editableMunicipalityIds]);

  const districts = useMemo(() => {
    const set = new Set<string>();
    for (const m of municipalities) {
      if (m.district) set.add(m.district);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [municipalities]);

  const [selectedDistrict, setSelectedDistrict] = useState<string>(() => {
    if (isManagerOrAdmin && activeMunicipalityId === 'all') return 'all';
    return activeMuni?.district || districts[0] || 'all';
  });
  const [highlightMuniId, setHighlightMuniId] = useState<string>('all');
  const [selectedSession, setSelectedSession] = useState<PMOCSession | null>(null);

  // Calendar Note / Targeted Activity Modal & Printable Poster Modal state
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [noteModalDate, setNoteModalDate] = useState<string>(todayIso);
  const [editingNote, setEditingNote] = useState<CalendarNoteRecord | null>(null);
  const [showPrintPoster, setShowPrintPoster] = useState(false);

  // Desktop hover preview card state (viewport-clamped fixed popover so it never clips)
  const [hoverPreview, setHoverPreview] = useState<{
    session: PMOCSession;
    top: number;
    left: number;
    placement: 'above' | 'below';
  } | null>(null);

  // Drag-and-drop transfer state
  const [draggingSessionId, setDraggingSessionId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [busyTransferId, setBusyTransferId] = useState<string | null>(null);
  const [modalTransferDate, setModalTransferDate] = useState<string>('');
  const [confirmDeleteInModal, setConfirmDeleteInModal] = useState(false);
  const monthFlipTimerRef = useRef<number | null>(null);

  // Sync default district when active municipality switches
  useEffect(() => {
    if (isManagerOrAdmin && activeMunicipalityId === 'all') {
      setSelectedDistrict('all');
      setHighlightMuniId('all');
      return;
    }
    if (activeMuni?.district) {
      setSelectedDistrict(activeMuni.district);
      setHighlightMuniId('all');
    }
  }, [isManagerOrAdmin, activeMunicipalityId, activeMuni?.id, activeMuni?.district]);

  useEffect(() => {
    return () => {
      if (monthFlipTimerRef.current) window.clearTimeout(monthFlipTimerRef.current);
    };
  }, []);

  const muniById = useMemo(
    () => new Map(municipalities.map((m) => [m.id, m])),
    [municipalities]
  );

  const districtMunicipalities = useMemo(() => {
    const filtered =
      selectedDistrict === 'all'
        ? municipalities
        : municipalities.filter((m) => m.district === selectedDistrict);
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
  }, [municipalities, selectedDistrict]);

  const districtMuniIds = useMemo(
    () => new Set(districtMunicipalities.map((m) => m.id)),
    [districtMunicipalities]
  );

  const visibleCalendarSessions = useMemo(() => {
    return sessions
      .filter((s) => {
        if (!districtMuniIds.has(s.municipalityId)) return false;
        if (highlightMuniId !== 'all' && s.municipalityId !== highlightMuniId) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.startTime.localeCompare(b.startTime);
      });
  }, [sessions, districtMuniIds, highlightMuniId]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, PMOCSession[]>();
    for (const s of visibleCalendarSessions) {
      const list = map.get(s.date) || [];
      list.push(s);
      map.set(s.date, list);
    }
    return map;
  }, [visibleCalendarSessions]);

  // Index pending transfers by their proposed targetDate so ghost previews appear on target calendar cells
  const pendingTransfersByTargetDate = useMemo(() => {
    const map = new Map<string, PMOCSession[]>();
    for (const s of visibleCalendarSessions) {
      if (!s.pendingTransfer?.targetDate) continue;
      const isOwn =
        activeMunicipalityId !== 'all'
          ? s.municipalityId === activeMunicipalityId
          : editableMunicipalityIds.has(s.municipalityId);
      if (!isOwn) continue;
      const list = map.get(s.pendingTransfer.targetDate) || [];
      list.push(s);
      map.set(s.pendingTransfer.targetDate, list);
    }
    return map;
  }, [visibleCalendarSessions, activeMunicipalityId, editableMunicipalityIds]);

  const monthPrefix = `${viewMonth.year}-${String(viewMonth.month + 1).padStart(2, '0')}`;

  const monthCountByMuni = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of sessions) {
      if (!districtMuniIds.has(s.municipalityId)) continue;
      if (!s.date.startsWith(monthPrefix)) continue;
      counts.set(s.municipalityId, (counts.get(s.municipalityId) || 0) + 1);
    }
    return counts;
  }, [sessions, districtMuniIds, monthPrefix]);

  const monthTotalSessions = useMemo(() => {
    let total = 0;
    monthCountByMuni.forEach((v) => {
      total += v;
    });
    return total;
  }, [monthCountByMuni]);

  // Philippine Regular & Special Non-Working Holidays for visible years
  const holidaysByDate = useMemo(() => {
    return getPhilippineHolidaysMapForYears([
      viewMonth.year - 1,
      viewMonth.year,
      viewMonth.year + 1,
    ]);
  }, [viewMonth.year]);

  // Staff (Encoders, Assistants, Supervisors, Managers) & Counselor birthdays for visible month (+ adjacent grid overflow months)
  const birthdaysByDate = useMemo(() => {
    const merged = new Map<string, BirthdayCelebrant[]>();
    const prevDate = new Date(viewMonth.year, viewMonth.month - 1, 1);
    const nextDate = new Date(viewMonth.year, viewMonth.month + 1, 1);
    const monthsToLoad = [
      { y: prevDate.getFullYear(), m: prevDate.getMonth() },
      { y: viewMonth.year, m: viewMonth.month },
      { y: nextDate.getFullYear(), m: nextDate.getMonth() },
    ];
    for (const { y, m } of monthsToLoad) {
      const mMap = getBirthdaysByIsoFromList(y, m, birthdayCelebrants);
      mMap.forEach((list, iso) => {
        merged.set(iso, list);
      });
    }
    return merged;
  }, [viewMonth.year, viewMonth.month, birthdayCelebrants]);

  // Same-day counselor double-booking conflict detector across all sessions
  const counselorConflictsBySessionId = useMemo(() => {
    return buildSessionCounselorConflictMap(sessions, counselors, municipalities);
  }, [sessions, counselors, municipalities]);

  // Calendar notes visible in the current district / municipality filter
  const visibleCalendarNotes = useMemo(() => {
    const effectiveHighlight =
      highlightMuniId !== 'all'
        ? highlightMuniId
        : isAssistantRole && activeMunicipalityId !== 'all'
        ? activeMunicipalityId
        : 'all';

    return calendarNotes.filter((note) =>
      doesCalendarNoteApplyToDistrictView(
        note,
        selectedDistrict,
        effectiveHighlight,
        municipalities
      )
    );
  }, [
    calendarNotes,
    selectedDistrict,
    highlightMuniId,
    isAssistantRole,
    activeMunicipalityId,
    municipalities,
  ]);

  // Whole-month & multi-day advisories overlapping the viewed month (banner above grid)
  const monthAdvisories = useMemo(() => {
    return visibleCalendarNotes.filter(
      (n) =>
        doesCalendarNoteOverlapMonth(n, viewMonth.year, viewMonth.month) &&
        (n.isWholeMonth || (n.endDate && n.endDate > n.startDate))
    );
  }, [visibleCalendarNotes, viewMonth.year, viewMonth.month]);

  // Chronological agenda days for the Large-Print Upcoming List view (includes next month's first week edge)
  const agendaDays = useMemo(() => {
    const daysInMonth = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate();
    const nextMonthStart = new Date(viewMonth.year, viewMonth.month + 1, 1);
    const nextYear = nextMonthStart.getFullYear();
    const nextMonth = nextMonthStart.getMonth();
    const isCurrentMonthView =
      viewMonth.year === Number(todayIso.slice(0, 4)) &&
      viewMonth.month === Number(todayIso.slice(5, 7)) - 1;

    const rows: Array<{
      iso: string;
      label: string;
      isToday: boolean;
      isPast: boolean;
      isNextMonthEdge?: boolean;
      sessions: PMOCSession[];
      notes: CalendarNoteRecord[];
      holidays: ReturnType<typeof holidaysByDate.get>;
      birthdays: BirthdayCelebrant[];
    }> = [];

    const pushDateRow = (y: number, m: number, d: number, isNextMonthEdge = false) => {
      const iso = toIsoDate(y, m, d);
      const daySessions =
        calendarLayerFilter === 'events' ? [] : sessionsByDate.get(iso) || [];
      const dayNotes = visibleCalendarNotes.filter((n) => {
        if (n.isWholeMonth || !isIsoDateWithinCalendarNote(iso, n)) return false;
        if (calendarLayerFilter === 'pmoc') return n.kind === 'lgu_no_work';
        if (calendarLayerFilter === 'events') return isCalendarEventScheduleKind(n.kind);
        return true;
      });
      const dayHolidays = holidaysByDate.get(iso) || [];
      const dayBirthdays = birthdaysByDate.get(iso) || [];

      if (
        daySessions.length === 0 &&
        dayNotes.length === 0 &&
        dayHolidays.length === 0 &&
        dayBirthdays.length === 0
      ) {
        return;
      }

      const dateObj = new Date(y, m, d);
      const label = `${dateObj.toLocaleDateString('en-US', {
        weekday: 'long',
      })}, ${formatDateMmDdYyyy(dateObj)}${isNextMonthEdge ? ' · Next Month' : ''}`;

      rows.push({
        iso,
        label,
        isToday: iso === todayIso,
        isPast: isPastDateIso(iso, todayIso),
        isNextMonthEdge,
        sessions: daySessions,
        notes: dayNotes,
        holidays: dayHolidays,
        birthdays: dayBirthdays,
      });
    };

    for (let d = 1; d <= daysInMonth; d++) {
      pushDateRow(viewMonth.year, viewMonth.month, d, false);
    }
    // Include next month's 1st week (days 1..7) so end-of-month planning stays seamless
    for (let d = 1; d <= 7; d++) {
      pushDateRow(nextYear, nextMonth, d, true);
    }

    if (isCurrentMonthView) {
      const upcoming = rows.filter((r) => !r.isPast);
      const past = rows.filter((r) => r.isPast);
      return [...upcoming, ...past];
    }
    return rows;
  }, [
    viewMonth,
    todayIso,
    sessionsByDate,
    visibleCalendarNotes,
    holidaysByDate,
    birthdaysByDate,
    calendarLayerFilter,
  ]);

  const monthEventCount = useMemo(() => {
    return visibleCalendarNotes.filter(
      (n) =>
        isCalendarEventScheduleKind(n.kind) &&
        doesCalendarNoteOverlapMonth(n, viewMonth.year, viewMonth.month)
    ).length;
  }, [visibleCalendarNotes, viewMonth]);

  const liveEditingNote = useMemo(() => {
    if (!editingNote) return null;
    return calendarNotes.find((n) => n.id === editingNote.id) || editingNote;
  }, [editingNote, calendarNotes]);

  const openCreateNoteForDate = (isoDate: string) => {
    if (!canCreateCalendarNotes) return;
    setEditingNote(null);
    setNoteModalDate(isoDate);
    setNoteModalOpen(true);
  };

  const openInspectOrEditNote = (note: CalendarNoteRecord) => {
    setEditingNote(note);
    setNoteModalDate(note.startDate);
    setNoteModalOpen(true);
  };

  const showSessionHoverPreview = (
    sess: PMOCSession,
    el: HTMLElement
  ) => {
    if (draggingSessionId) return;
    const rect = el.getBoundingClientRect();
    const cardWidth = 300;
    const margin = 12;
    const idealLeft = rect.left + rect.width / 2 - cardWidth / 2;
    const clampedLeft = Math.max(
      margin,
      Math.min(window.innerWidth - cardWidth - margin, idealLeft)
    );
    const spaceAbove = rect.top;
    const placement: 'above' | 'below' = spaceAbove > 235 ? 'above' : 'below';
    const top = placement === 'above' ? rect.top - 8 : rect.bottom + 8;
    setHoverPreview({ session: sess, top, left: clampedLeft, placement });
  };

  // Build calendar grid cells for the selected month + always extend through the first full week of the next month
  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewMonth.year, viewMonth.month, 1);
    const startWeekday = firstOfMonth.getDay();
    const daysInMonth = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate();
    const prevMonthLastDate = new Date(viewMonth.year, viewMonth.month, 0);
    const prevMonthDays = prevMonthLastDate.getDate();
    const prevYear = prevMonthLastDate.getFullYear();
    const prevMonth = prevMonthLastDate.getMonth();
    const prevMonthShort = prevMonthLastDate.toLocaleDateString('en-US', { month: 'short' });

    const nextMonthDate = new Date(viewMonth.year, viewMonth.month + 1, 1);
    const nextYear = nextMonthDate.getFullYear();
    const nextMonth = nextMonthDate.getMonth();
    const nextMonthShort = nextMonthDate.toLocaleDateString('en-US', { month: 'short' });

    // Finish the final week of the current month, then always include 1 full extra week into next month
    // (so e.g. December always shows January 1 through at least the first full week of January)
    const usedCells = startWeekday + daysInMonth;
    const remainderToEndOfWeek = (7 - (usedCells % 7)) % 7;
    const trailingNextMonthDays = remainderToEndOfWeek + 7;
    const totalCells = usedCells + trailingNextMonthDays;

    const cells: Array<{
      iso: string;
      dayNumber: number;
      inCurrentMonth: boolean;
      edgeKind: 'prev' | 'current' | 'next';
      monthShort: string;
    }> = [];

    for (let i = 0; i < totalCells; i++) {
      if (i < startWeekday) {
        const dayNum = prevMonthDays - startWeekday + i + 1;
        cells.push({
          iso: toIsoDate(prevYear, prevMonth, dayNum),
          dayNumber: dayNum,
          inCurrentMonth: false,
          edgeKind: 'prev',
          monthShort: prevMonthShort,
        });
      } else if (i < usedCells) {
        const dayNum = i - startWeekday + 1;
        cells.push({
          iso: toIsoDate(viewMonth.year, viewMonth.month, dayNum),
          dayNumber: dayNum,
          inCurrentMonth: true,
          edgeKind: 'current',
          monthShort: '',
        });
      } else {
        const dayNum = i - usedCells + 1;
        cells.push({
          iso: toIsoDate(nextYear, nextMonth, dayNum),
          dayNumber: dayNum,
          inCurrentMonth: false,
          edgeKind: 'next',
          monthShort: nextMonthShort,
        });
      }
    }
    return cells;
  }, [viewMonth]);

  const monthTitle = useMemo(() => {
    return new Date(viewMonth.year, viewMonth.month, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  }, [viewMonth]);

  const shiftMonth = (delta: number) => {
    setViewMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const jumpToToday = () => {
    const now = new Date();
    setViewMonth({ year: now.getFullYear(), month: now.getMonth() });
  };

  const scheduleAutoFlipMonth = (delta: number) => {
    if (!draggingSessionId) return;
    if (monthFlipTimerRef.current) return;
    monthFlipTimerRef.current = window.setTimeout(() => {
      monthFlipTimerRef.current = null;
      shiftMonth(delta);
    }, 520);
  };

  const clearAutoFlipMonth = () => {
    if (monthFlipTimerRef.current) {
      window.clearTimeout(monthFlipTimerRef.current);
      monthFlipTimerRef.current = null;
    }
  };

  const liveSelectedSession = useMemo(() => {
    if (!selectedSession) return null;
    return sessions.find((s) => s.id === selectedSession.id) || null;
  }, [selectedSession, sessions]);

  useEffect(() => {
    if (liveSelectedSession) {
      setModalTransferDate(
        liveSelectedSession.pendingTransfer?.targetDate || liveSelectedSession.date
      );
      setConfirmDeleteInModal(false);
    }
  }, [liveSelectedSession?.id, liveSelectedSession?.date, liveSelectedSession?.pendingTransfer?.targetDate]);

  // Close modal on Escape
  useEffect(() => {
    if (!liveSelectedSession) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedSession(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [liveSelectedSession]);

  const draggingSession = useMemo(
    () => (draggingSessionId ? sessions.find((s) => s.id === draggingSessionId) || null : null),
    [draggingSessionId, sessions]
  );

  // Determine whether a session belongs to the focused/primary editable municipality
  const isPrimarySession = (sess: PMOCSession): boolean => {
    if (activeMunicipalityId !== 'all') {
      return sess.municipalityId === activeMunicipalityId;
    }
    if (highlightMuniId !== 'all') {
      return sess.municipalityId === highlightMuniId && editableMunicipalityIds.has(sess.municipalityId);
    }
    return editableMunicipalityIds.has(sess.municipalityId);
  };

  const canCreateOnDate = canCreate ?? canPlot;

  const canDragSession = (sess: PMOCSession): boolean => {
    if (!canTransfer) return false;
    if (sess.status === 'Cancelled') return false;
    if (sess.pendingApproval) return false;
    return editableMunicipalityIds.has(sess.municipalityId);
  };

  const handleDropOnDate = async (targetIsoDate: string, droppedSessionId?: string) => {
    const sessionId = droppedSessionId || draggingSessionId;
    setDraggingSessionId(null);
    setDragOverDate(null);
    clearAutoFlipMonth();
    if (!sessionId || !canTransfer) return;

    const sess = sessions.find((s) => s.id === sessionId);
    if (!sess || !canDragSession(sess)) return;
    if (sess.date === targetIsoDate && !sess.pendingTransfer) return;

    setBusyTransferId(sess.id);
    await onTransferSession(sess.id, targetIsoDate);
    setBusyTransferId(null);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-x-clip">
      {/* Whole-Month & Multi-Day LGU Advisories Strip (scrolls naturally above frozen calendar header) */}
      {monthAdvisories.length > 0 && (
        <div className="px-5 py-2.5 bg-rose-50/70 border-b border-rose-200 space-y-1.5 rounded-t-xl">
          {monthAdvisories.map((note) => {
            const isNoWork = note.kind === 'lgu_no_work';
            const meta = getCalendarNoteMeta(note.kind);
            return (
              <button
                key={note.id}
                type="button"
                onClick={() => openInspectOrEditNote(note)}
                className={`w-full text-left px-3 py-2 rounded-lg border flex flex-wrap items-center justify-between gap-2 transition cursor-pointer bg-white ${
                  isNoWork
                    ? 'border-rose-300 hover:border-rose-500 text-rose-950'
                    : 'border-slate-300 hover:border-slate-500 text-slate-950'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold tracking-wide uppercase shrink-0 ${meta.tagClass}`}
                  >
                    {meta.shortTag}
                  </span>
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {note.title}
                  </span>
                  <span className="text-xs text-slate-500 hidden sm:inline">·</span>
                  <span className="text-xs text-slate-600 font-mono-tabular">
                    {formatCalendarNoteDateLabel(note)}
                  </span>
                </div>
                <span className="text-[11px] font-medium text-slate-600 shrink-0">
                  {formatCalendarNoteScopeLabel(note, municipalities)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* District Municipal Seal Legend / Interactive Filter */}
      {(!isAssistantRole || districtMunicipalities.length > 1) && (
        <div
          className={`px-5 py-2.5 bg-slate-50/80 border-b border-slate-200 flex items-center gap-2 overflow-x-auto ${
            monthAdvisories.length === 0 ? 'rounded-t-xl' : ''
          }`}
        >
          <button
            type="button"
            onClick={() => setHighlightMuniId('all')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border shrink-0 cursor-pointer transition whitespace-nowrap ${
              highlightMuniId === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
            }`}
          >
            {isAssistantRole
              ? `Assigned LGUs (${districtMunicipalities.length})`
              : selectedDistrict === 'all'
              ? `All Municipalities (${districtMunicipalities.length})`
              : `All in ${selectedDistrict} (${districtMunicipalities.length})`}
          </button>

          {districtMunicipalities.map((m) => {
            const count = monthCountByMuni.get(m.id) || 0;
            const isOwn = editableMunicipalityIds.has(m.id) && activeMunicipalityId === m.id;
            const isSelected = highlightMuniId === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setHighlightMuniId((cur) => (cur === m.id ? 'all' : m.id))}
                title={`Filter calendar to ${m.name} (${count} this month)`}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium border flex items-center gap-1.5 shrink-0 cursor-pointer transition whitespace-nowrap ${
                  isSelected
                    ? 'bg-sky-900 text-white border-sky-900'
                    : isOwn
                    ? 'bg-white text-slate-900 border-sky-400 ring-1 ring-sky-200 font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                <MunicipalityLogoBadge municipality={m} size="xs" />
                <span>{m.name}</span>
                {count > 0 && (
                  <span
                    className={`font-mono-tabular text-[10px] font-bold ${
                      isSelected ? 'text-sky-200' : 'text-sky-700'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Full-width concise usage tip (scrolls naturally above frozen header so the sticky bar stays slim & uncluttered) */}
      <div className="hidden sm:flex items-center justify-between gap-3 px-4 sm:px-5 py-1.5 bg-slate-50/60 border-b border-slate-100 text-[11px] text-slate-500">
        <p className="leading-snug">
          {isAssistantRole
            ? 'Click + Add on any date to propose a PMOC schedule (requires Municipal Encoder approval), or drag an approved schedule to request a transfer.'
            : canTransfer
            ? 'Drag and drop your municipality’s schedule onto any date to transfer immediately. Surrounding LGUs appear as seal icons.'
            : 'Surrounding municipalities in your district appear as seal icons on each date. Click any schedule or municipal icon to inspect details.'}
        </p>
      </div>

      {/* FROZEN STICKY HEADER: Month Title, Controls & Sun–Sat Day-of-Week Row */}
      <div
        className={`sticky top-[104px] md:top-[132px] z-20 bg-white/95 backdrop-blur-md shadow-xs border-b border-slate-200 ${
          monthAdvisories.length === 0 && (isAssistantRole && districtMunicipalities.length <= 1)
            ? 'rounded-t-xl'
            : ''
        }`}
      >
        {/* Top Calendar Bar — Clean 2-Row Layout (no cramped side columns or overflow) */}
        <div className="px-4 sm:px-5 py-2.5 space-y-2">
          {/* Row 1: Title, Scope Badge, Month Count + Month Navigation & Primary Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5 whitespace-nowrap">
                <Calendar className="w-4 h-4 text-sky-700 shrink-0" />
                <span>{isAssistantRole ? 'Municipal PMOC Calendar' : 'District PMOC Calendar'}</span>
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[11px] font-semibold text-sky-800 whitespace-nowrap">
                {isAssistantRole
                  ? activeMuni
                    ? `Municipality of ${activeMuni.name}`
                    : 'Assigned Municipality'
                  : selectedDistrict === 'all'
                  ? 'All Districts'
                  : selectedDistrict}
              </span>
              <span className="text-xs text-slate-600 font-mono-tabular whitespace-nowrap">
                {monthTotalSessions} plotted in {monthTitle.split(' ')[0]}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  onDragOver={(e) => {
                    if (!draggingSessionId) return;
                    e.preventDefault();
                    scheduleAutoFlipMonth(-1);
                  }}
                  onDragLeave={clearAutoFlipMonth}
                  className={`px-2 py-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer transition ${
                    draggingSessionId ? 'bg-sky-50 text-sky-800' : ''
                  }`}
                  title={
                    draggingSessionId
                      ? 'Hold dragged schedule here to switch to previous month'
                      : 'Previous Month'
                  }
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={jumpToToday}
                  className="px-3 py-1.5 text-xs font-bold text-slate-900 hover:bg-slate-50 border-x border-slate-200 cursor-pointer whitespace-nowrap min-w-[122px] text-center"
                >
                  {monthTitle}
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  onDragOver={(e) => {
                    if (!draggingSessionId) return;
                    e.preventDefault();
                    scheduleAutoFlipMonth(1);
                  }}
                  onDragLeave={clearAutoFlipMonth}
                  className={`px-2 py-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer transition ${
                    draggingSessionId ? 'bg-sky-50 text-sky-800' : ''
                  }`}
                  title={
                    draggingSessionId
                      ? 'Hold dragged schedule here to switch to next month'
                      : 'Next Month'
                  }
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={jumpToToday}
                className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer whitespace-nowrap"
              >
                Today
              </button>

              {canCreateCalendarNotes && (
                <button
                  type="button"
                  onClick={() => openCreateNoteForDate(todayIso)}
                  className="px-2.5 py-1.5 text-xs font-semibold border border-violet-300 bg-violet-50 hover:bg-violet-100 text-violet-950 rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  title="Schedule District Meeting, General Conference, RP/AHYD Lecture, Other Event, or LGU No-Work Note"
                >
                  <StickyNote className="w-3.5 h-3.5 text-violet-700" />
                  <span>+ Event / Note</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowPrintPoster(true)}
                className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title="Open landscape print-ready Monthly PMOC Schedule Poster"
              >
                <Printer className="w-3.5 h-3.5 text-sky-700" />
                <span className="hidden sm:inline">Print Calendar</span>
              </button>
            </div>
          </div>

          {/* Row 2: View Mode, Layer Filter & District / Municipality Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              {/* Segmented View Mode Switcher: Month Grid | Large-Print Upcoming List */}
              <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('month')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                    viewMode === 'month'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  <span>Month</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('agenda')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                    viewMode === 'agenda'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Large-print chronological agenda list (ideal for phones & 50+ staff)"
                >
                  <List className="w-3.5 h-3.5" />
                  <span>Upcoming List</span>
                </button>
              </div>

              {/* Compact Layer Filter Toggle (Anti-Clutter: All | PMOC | Events & Lectures) */}
              <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-semibold">
                {(
                  [
                    { id: 'all' as const, label: 'All' },
                    { id: 'pmoc' as const, label: 'PMOC' },
                    {
                      id: 'events' as const,
                      label: monthEventCount > 0 ? `Events (${monthEventCount})` : 'Events',
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCalendarLayerFilter(tab.id)}
                    className={`px-2 py-1 rounded-md cursor-pointer transition whitespace-nowrap ${
                      calendarLayerFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {canSwitchDistrict && districts.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Filter by Congressional District"
                  value={selectedDistrict}
                  onChange={(e) => {
                    setSelectedDistrict(e.target.value);
                    setHighlightMuniId('all');
                  }}
                  className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800 cursor-pointer"
                >
                  <option value="all">All Districts ({municipalities.length} LGUs)</option>
                  {districts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by Municipality"
                  value={highlightMuniId}
                  onChange={(e) => setHighlightMuniId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800 cursor-pointer max-w-[190px]"
                >
                  <option value="all">
                    All Municipalities ({districtMunicipalities.length})
                  </option>
                  {districtMunicipalities.map((m) => {
                    const count = monthCountByMuni.get(m.id) || 0;
                    return (
                      <option key={m.id} value={m.id}>
                        {m.name}
                        {count > 0 ? ` (${count})` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Frozen Calendar Weekday Headers (Month View) */}
        {viewMode === 'month' && (
          <div className="grid grid-cols-7 border-t border-slate-200 bg-slate-50/90">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="px-2 py-2 text-[11px] font-bold text-slate-600 text-center tracking-wide uppercase"
              >
                {day}
              </div>
            ))}
          </div>
        )}
      </div>

      {viewMode === 'month' ? (
        <>
          {/* Calendar Grid */}
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 border-b border-slate-100">
            {calendarDays.map((cell) => {
              const daySessions =
                calendarLayerFilter === 'events' ? [] : sessionsByDate.get(cell.iso) || [];
              const ownSessions = daySessions.filter((s) => isPrimarySession(s));
              const surroundingSessions = isAssistantRole
                ? []
                : daySessions.filter((s) => !isPrimarySession(s));
              const pendingArrivals =
                calendarLayerFilter === 'events'
                  ? []
                  : pendingTransfersByTargetDate.get(cell.iso) || [];
              const dayHolidays = holidaysByDate.get(cell.iso) || [];
              const dayBirthdays = birthdaysByDate.get(cell.iso) || [];
              const dayNotes = visibleCalendarNotes.filter((n) => {
                if (n.isWholeMonth || !isIsoDateWithinCalendarNote(cell.iso, n)) return false;
                if (calendarLayerFilter === 'pmoc') return n.kind === 'lgu_no_work';
                if (calendarLayerFilter === 'events') return isCalendarEventScheduleKind(n.kind);
                return true;
              });
              const hasNoWorkOnDay =
                dayNotes.some((n) => n.kind === 'lgu_no_work') ||
                dayHolidays.some((h) => h.category === 'regular');

              const isToday = cell.iso === todayIso;
              const isPast = isPastDateIso(cell.iso, todayIso);
              const isDropHovered =
                !isPast &&
                dragOverDate === cell.iso &&
                Boolean(draggingSession) &&
                draggingSession!.date !== cell.iso;

              const ownCount = ownSessions.length;
              const ownLogoSize: 'xs' | 'sm' | 'md' | 'lg' =
                ownCount === 1 ? 'lg' : ownCount === 2 ? 'sm' : 'xs';

              const partnerCount = surroundingSessions.length;
              const partnerLogoSize: 'xs' | 'sm' | 'md' =
                partnerCount <= 2 ? 'md' : partnerCount <= 4 ? 'sm' : 'xs';

              return (
                <div
                  key={cell.iso}
                  onDragOver={(e) => {
                    if (!canTransfer || !draggingSession || isPast) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverDate !== cell.iso) setDragOverDate(cell.iso);
                  }}
                  onDragLeave={() => {
                    if (dragOverDate === cell.iso) setDragOverDate(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (isPast) {
                      setDragOverDate(null);
                      return;
                    }
                    const droppedId = e.dataTransfer.getData('text/plain') || draggingSessionId || '';
                    void handleDropOnDate(cell.iso, droppedId);
                  }}
                  className={`group min-h-[144px] sm:min-h-[164px] p-1.5 flex flex-col justify-between gap-1.5 transition-colors ${
                    isDropHovered
                      ? isAssistantRole
                        ? 'bg-amber-50/90 ring-2 ring-inset ring-amber-500'
                        : 'bg-emerald-50/90 ring-2 ring-inset ring-emerald-500'
                      : cell.inCurrentMonth
                      ? isToday
                        ? 'bg-sky-50/35'
                        : hasNoWorkOnDay
                        ? 'bg-rose-50/30'
                        : isPast
                        ? 'bg-slate-50/55'
                        : 'bg-white'
                      : cell.edgeKind === 'next'
                      ? hasNoWorkOnDay
                        ? 'bg-rose-50/25'
                        : 'bg-indigo-50/25'
                      : 'bg-slate-50/60'
                  }`}
                >
                  {/* Top Row: Day Number + Next/Prev Month Edge Tag + Add Schedule / Click-to-Add Note Controls */}
                  <div className="flex flex-col flex-1 gap-1 min-h-0">
                    <div className="flex items-center justify-between gap-1 px-0.5 shrink-0">
                      {cell.edgeKind === 'next' ? (
                        <button
                          type="button"
                          onClick={() => shiftMonth(1)}
                          title={`Jump to ${cell.monthShort}`}
                          className={`inline-flex items-center gap-1 font-mono-tabular text-[11px] font-bold leading-none cursor-pointer transition ${
                            cell.dayNumber === 1
                              ? 'px-1.5 py-0.5 rounded-md bg-indigo-600 text-white hover:bg-indigo-700 shadow-2xs'
                              : isToday
                              ? 'px-1.5 py-0.5 rounded-full bg-slate-900 text-white'
                              : 'text-indigo-700 hover:text-indigo-950'
                          }`}
                        >
                          <span>{cell.monthShort}</span>
                          <span>{cell.dayNumber}</span>
                        </button>
                      ) : cell.edgeKind === 'prev' ? (
                        <button
                          type="button"
                          onClick={() => shiftMonth(-1)}
                          title={`Jump to ${cell.monthShort}`}
                          className="inline-flex items-center gap-0.5 font-mono-tabular text-[11px] font-semibold leading-none text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <span className="hidden sm:inline">{cell.monthShort}</span>
                          <span>{cell.dayNumber}</span>
                        </button>
                      ) : (
                        <span
                          className={`font-mono-tabular text-xs font-semibold leading-none ${
                            isToday
                              ? 'w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center'
                              : hasNoWorkOnDay
                              ? 'text-rose-700'
                              : isPast
                              ? 'text-slate-400'
                              : 'text-slate-800'
                          }`}
                        >
                          {cell.dayNumber}
                        </span>
                      )}

                      {!draggingSession && (
                        <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          {canCreateCalendarNotes && (
                            <button
                              type="button"
                              onClick={() => openCreateNoteForDate(cell.iso)}
                              title={`Schedule Event, Lecture, or LGU No-Work Note on ${cell.iso}`}
                              className="px-1 py-0.5 rounded text-[10px] font-semibold text-violet-700 hover:bg-violet-100 inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <StickyNote className="w-3 h-3" />
                              {!canCreateOnDate && <span className="hidden sm:inline">Event</span>}
                            </button>
                          )}

                          {canCreateOnDate && !isPast && (
                            <button
                              type="button"
                              onClick={() => onPlotDate(cell.iso)}
                              title={
                                isAssistantRole
                                  ? `Propose PMOC schedule on ${cell.iso} (for Encoder approval)`
                                  : `Add PMOC schedule on ${cell.iso}`
                              }
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-sky-800 hover:bg-sky-100 inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span className="hidden sm:inline">Add</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Philippine Holiday Tag */}
                    {dayHolidays.length > 0 && (
                      <div
                        title={`${dayHolidays[0].name} (${
                          dayHolidays[0].category === 'regular'
                            ? 'Philippine Regular Holiday'
                            : 'Special Non-Working Day'
                        })`}
                        className={`px-1 py-0.5 rounded text-[9px] font-semibold leading-tight truncate shrink-0 ${
                          dayHolidays[0].category === 'regular'
                            ? 'bg-rose-100/80 text-rose-800'
                            : 'bg-amber-100/70 text-amber-900'
                        }`}
                      >
                        PH Holiday: {dayHolidays[0].shortName}
                      </div>
                    )}

                    {/* Staff & Counselor Birthday Strip */}
                    {dayBirthdays.length > 0 && (
                      <div
                        title={dayBirthdays
                          .map((b) => `🎂 Happy Birthday ${b.name} (${b.roleLabel} · ${b.scopeLabel})`)
                          .join('\n')}
                        className="px-1.5 py-0.5 rounded border border-pink-300 bg-pink-50/90 text-pink-900 text-[9.5px] font-semibold leading-tight truncate flex items-center gap-1 shrink-0"
                      >
                        <Cake className="w-2.5 h-2.5 text-pink-600 shrink-0" />
                        <span className="truncate">
                          {dayBirthdays[0].name}
                          {dayBirthdays.length > 1 ? ` +${dayBirthdays.length - 1}` : ''}
                        </span>
                      </div>
                    )}

                    {/* Compact 1-Line Color-Coded Event, Lecture & LGU No-Work Pills */}
                    {dayNotes.length > 0 && (
                      <div className="space-y-0.5 shrink-0">
                        {dayNotes.slice(0, calendarLayerFilter === 'events' ? 4 : 2).map((note) => {
                          const meta = getCalendarNoteMeta(note.kind);
                          const isEvent = isCalendarEventScheduleKind(note.kind);
                          const attCount = note.attendees?.length || 0;
                          const isMeGoing = Boolean(
                            currentUser?.id &&
                              note.attendees?.some((a) => a.userId === currentUser.id)
                          );
                          return (
                            <button
                              key={note.id}
                              type="button"
                              onClick={() => openInspectOrEditNote(note)}
                              title={`${meta.label}: ${note.title}${
                                note.startTime ? ` · ${note.startTime}` : ''
                              }${note.venue ? ` @ ${note.venue}` : ''} · ${formatCalendarNoteScopeLabel(
                                note,
                                municipalities
                              )}${isEvent && attCount > 0 ? ` · ${attCount} attending` : ''}`}
                              className={`w-full text-left px-1 py-0.5 rounded border text-[9.5px] font-semibold leading-tight cursor-pointer transition flex items-center justify-between gap-1 ${meta.pillClass}`}
                            >
                              <span className="flex items-center gap-1 min-w-0">
                                <span
                                  className={`px-1 py-[1px] rounded text-[8px] font-extrabold tracking-tight leading-none shrink-0 ${meta.tagClass}`}
                                >
                                  {meta.shortTag}
                                </span>
                                <span className="truncate">{note.title}</span>
                              </span>
                              {isEvent && attCount > 0 && (
                                <span
                                  className={`px-1 py-[1px] rounded text-[8px] font-mono-tabular font-bold leading-none shrink-0 ${
                                    isMeGoing
                                      ? 'bg-emerald-700 text-white'
                                      : 'bg-white/80 text-slate-700 border border-slate-300/70'
                                  }`}
                                >
                                  ✓{attCount}
                                </span>
                              )}
                            </button>
                          );
                        })}
                        {dayNotes.length > (calendarLayerFilter === 'events' ? 4 : 2) && (
                          <button
                            type="button"
                            onClick={() => setOverflowDayIso(cell.iso)}
                            className="w-full text-left px-1 text-[9px] font-bold text-violet-700 hover:text-violet-950 cursor-pointer"
                          >
                            +{dayNotes.length - (calendarLayerFilter === 'events' ? 4 : 2)} more
                            event{dayNotes.length - (calendarLayerFilter === 'events' ? 4 : 2) > 1 ? 's' : ''}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Drop Target Cue */}
                    {isDropHovered && (
                      <div
                        className={`px-1.5 py-1 rounded-md border border-dashed text-[10px] font-semibold text-center shrink-0 ${
                          isAssistantRole
                            ? 'border-amber-500 bg-amber-100/70 text-amber-950'
                            : 'border-emerald-600 bg-emerald-100/70 text-emerald-950'
                        }`}
                      >
                        {isAssistantRole ? 'Drop to request move' : 'Drop to transfer here'}
                      </div>
                    )}

                    {/* Own Municipality Draggable Schedules — Dynamic Equal-Width Vertical Strips */}
                    {ownSessions.length > 0 && (
                      <div className="flex items-stretch gap-1 flex-1 min-h-[78px]">
                        {ownSessions.map((sess) => {
                          const muni = muniById.get(sess.municipalityId);
                          const draggable = canDragSession(sess);
                          const isDraggingThis = draggingSessionId === sess.id;
                          const isBusy = busyTransferId === sess.id;
                          const isPendingApproval = Boolean(sess.pendingApproval);
                          const hasPending = Boolean(sess.pendingTransfer);
                          const isPmcUpgraded = isOrientationAndCounselingTrack(sess.track);
                          const cap = getSessionCapacityStatus(
                            sess.enrolledCoupleIds.length,
                            sess.maxCapacity
                          );
                          const conflicts = counselorConflictsBySessionId.get(sess.id) || [];
                          const hasConflict = conflicts.length > 0;

                          return (
                            <div
                              key={sess.id}
                              role="button"
                              tabIndex={0}
                              draggable={draggable && !isBusy}
                              onMouseEnter={(e) => showSessionHoverPreview(sess, e.currentTarget)}
                              onMouseLeave={() => setHoverPreview(null)}
                              onFocus={(e) => showSessionHoverPreview(sess, e.currentTarget)}
                              onBlur={() => setHoverPreview(null)}
                              onDragStart={(e) => {
                                if (!draggable) return;
                                setHoverPreview(null);
                                e.dataTransfer.setData('text/plain', sess.id);
                                e.dataTransfer.effectAllowed = 'move';
                                setDraggingSessionId(sess.id);
                              }}
                              onDragEnd={() => {
                                setDraggingSessionId(null);
                                setDragOverDate(null);
                                clearAutoFlipMonth();
                              }}
                              onClick={() => {
                                setHoverPreview(null);
                                setSelectedSession(sess);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setHoverPreview(null);
                                  setSelectedSession(sess);
                                }
                              }}
                              className={`flex-1 min-w-0 flex flex-col justify-between items-center text-center px-1 py-1.5 rounded-lg border transition select-none ${
                                isDraggingThis
                                  ? 'opacity-45 border-sky-500 bg-sky-100'
                                  : isPendingApproval
                                  ? 'border-dashed bg-amber-50/90 border-amber-400 text-amber-950 hover:border-amber-600'
                                  : hasPending
                                  ? 'bg-amber-50/90 border-amber-300 text-amber-950 hover:border-amber-500'
                                  : isPmcUpgraded
                                  ? 'bg-violet-50 border-violet-400 text-violet-950 hover:border-violet-600'
                                  : 'bg-sky-50/90 border-sky-300 text-slate-900 hover:border-sky-500'
                              } ${draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
                            >
                              {/* Top Strip Indicator: Track label + Conflict Warning */}
                              <div className="w-full flex items-center justify-center gap-0.5 leading-none">
                                {draggable && ownCount <= 2 && (
                                  <GripVertical className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                                )}
                                <span
                                  className={`text-[9px] font-bold tracking-tight truncate ${
                                    isPendingApproval
                                      ? 'text-amber-900'
                                      : isPmcUpgraded
                                      ? 'text-violet-800'
                                      : 'text-sky-800'
                                  }`}
                                >
                                  {isPendingApproval
                                    ? 'Pending'
                                    : isPmcUpgraded
                                    ? ownCount >= 3
                                      ? 'PMC'
                                      : 'PMO + PMC'
                                    : 'PMO'}
                                </span>
                                {hasConflict && (
                                  <span
                                    title="Counselor double-booking conflict on this date"
                                    className="inline-flex items-center text-amber-700 shrink-0"
                                  >
                                    <AlertTriangle className="w-2.5 h-2.5" />
                                  </span>
                                )}
                              </div>

                              {/* Center Adaptive Municipality Seal Icon */}
                              <div className="my-1 flex items-center justify-center">
                                <MunicipalityLogoBadge municipality={muni} size={ownLogoSize} />
                              </div>

                              {/* Bottom Strip Info: Time / LGU + Capacity Fill Meter + Conflict Text */}
                              <div className="w-full min-w-0 leading-tight space-y-0.5">
                                <p className="text-[10px] font-bold truncate">
                                  {activeMunicipalityId === 'all'
                                    ? muni?.name || sess.sessionCode
                                    : sess.startTime}
                                </p>
                                {ownCount <= 2 && (
                                  <p
                                    className={`text-[9.5px] font-mono-tabular truncate ${
                                      cap.level === 'full'
                                        ? 'text-rose-700 font-bold'
                                        : cap.level === 'nearly_full'
                                        ? 'text-amber-800 font-semibold'
                                        : 'text-slate-600'
                                    }`}
                                  >
                                    {cap.enrolled}/{cap.max}
                                    {cap.level === 'full' ? ' · Full' : ''}
                                  </p>
                                )}
                                {/* Slim Capacity Fill Bar */}
                                <div className="w-full h-1 rounded-full bg-slate-200/80 overflow-hidden">
                                  <div
                                    style={{ width: `${cap.percent}%` }}
                                    className={`h-full rounded-full transition-all ${
                                      cap.level === 'full'
                                        ? 'bg-rose-600'
                                        : cap.level === 'nearly_full'
                                        ? 'bg-amber-500'
                                        : isPmcUpgraded
                                        ? 'bg-violet-500'
                                        : 'bg-sky-500'
                                    }`}
                                  />
                                </div>
                                {hasConflict && ownCount <= 2 && (
                                  <p className="text-[8.5px] font-bold text-amber-800 truncate">
                                    Conflict
                                  </p>
                                )}
                                {!isPendingApproval &&
                                  hasPending &&
                                  sess.pendingTransfer &&
                                  ownCount === 1 && (
                                    <p className="text-[9px] font-semibold text-amber-800 font-mono-tabular truncate">
                                      → {formatDateMmDdYyyy(sess.pendingTransfer.targetDate)}
                                    </p>
                                  )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Pending Transfer Destination Ghost Previews */}
                    {pendingArrivals.length > 0 && (
                      <div className="space-y-1 shrink-0">
                        {pendingArrivals.map((sess) => {
                          const muni = muniById.get(sess.municipalityId);
                          return (
                            <button
                              key={`pending-arrival-${sess.id}`}
                              type="button"
                              onClick={() => setSelectedSession(sess)}
                              title={`Pending transfer of ${sess.sessionCode} from ${formatDateMmDdYyyy(sess.date)} (requested by ${sess.pendingTransfer?.requestedBy})`}
                              className="w-full text-left px-1.5 py-1 rounded-md border border-dashed border-amber-400 bg-amber-50/75 hover:bg-amber-100/80 text-amber-950 transition cursor-pointer"
                            >
                              <div className="flex items-center gap-1 min-w-0">
                                <MunicipalityLogoBadge municipality={muni} size="xs" />
                                <div className="min-w-0 flex-1 leading-tight">
                                  <p className="text-[10px] font-bold truncate">
                                    Pending: {sess.sessionCode}
                                  </p>
                                  <p className="text-[9px] font-mono-tabular text-amber-800 truncate">
                                    From {formatDateMmDdYyyy(sess.date)}
                                  </p>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Bottom Row: Surrounding / District Peer Municipalities' Schedules */}
                  {surroundingSessions.length > 0 && (
                    <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-center gap-1 shrink-0">
                      {surroundingSessions.map((sess) => {
                        const muni = muniById.get(sess.municipalityId);
                        const isPmcPartner = isOrientationAndCounselingTrack(sess.track);
                        const hasConflict =
                          (counselorConflictsBySessionId.get(sess.id) || []).length > 0;
                        const showNameChip = surroundingSessions.length <= 3;
                        return (
                          <button
                            key={sess.id}
                            type="button"
                            onMouseEnter={(e) => showSessionHoverPreview(sess, e.currentTarget)}
                            onMouseLeave={() => setHoverPreview(null)}
                            onFocus={(e) => showSessionHoverPreview(sess, e.currentTarget)}
                            onBlur={() => setHoverPreview(null)}
                            onClick={() => {
                              setHoverPreview(null);
                              setSelectedSession(sess);
                            }}
                            aria-label={`${muni?.name || 'Partner LGU'} schedule on ${sess.date} at ${sess.startTime}`}
                            className={
                              showNameChip
                                ? `max-w-full inline-flex items-center gap-1 pl-0.5 pr-1.5 py-0.5 rounded-full border text-[9.5px] font-semibold leading-none transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                                    hasConflict
                                      ? 'bg-amber-50 border-amber-400 text-amber-950'
                                      : isPmcPartner
                                      ? 'bg-violet-50 border-violet-300 text-violet-950 hover:border-violet-500'
                                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-sky-400 hover:bg-sky-50/70'
                                  }`
                                : `relative rounded-full hover:scale-110 focus:scale-110 transition-transform cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                                    hasConflict
                                      ? 'ring-2 ring-amber-500'
                                      : isPmcPartner
                                      ? 'ring-2 ring-violet-500'
                                      : ''
                                  }`
                            }
                          >
                            <MunicipalityLogoBadge
                              municipality={muni}
                              size={showNameChip ? 'xs' : partnerLogoSize}
                            />
                            {showNameChip && (
                              <span className="truncate max-w-[82px]">
                                {muni?.name || 'LGU'}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        /* Large-Print Upcoming Agenda List View (Optimized for Phones & 50+ Staff) */
        <div className="divide-y divide-slate-200 border-b border-slate-200">
          {agendaDays.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-3">
              <CalendarDays className="w-9 h-9 text-slate-300 mx-auto" />
              <div className="text-base font-semibold text-slate-800">
                No PMOC schedules, holidays, or notes in {monthTitle}
              </div>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Switch months or plot a new PMOC schedule or LGU No-Work note to start filling this
                month&apos;s agenda.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {canCreateOnDate && (
                  <button
                    type="button"
                    onClick={() => onPlotDate(todayIso)}
                    className="px-4 py-2.5 text-sm font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
                  >
                    Schedule PMOC
                  </button>
                )}
                {canCreateCalendarNotes && (
                  <button
                    type="button"
                    onClick={() => openCreateNoteForDate(todayIso)}
                    className="px-4 py-2.5 text-sm font-semibold rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-900 cursor-pointer"
                  >
                    + Add Calendar Note
                  </button>
                )}
              </div>
            </div>
          ) : (
            agendaDays.map((day) => {
              const dayHolidays = day.holidays || [];
              return (
                <div
                  key={day.iso}
                  className={`px-5 py-4 space-y-3 ${
                    day.isToday
                      ? 'bg-sky-50/35'
                      : day.isPast
                      ? 'bg-slate-50/50'
                      : 'bg-white'
                  }`}
                >
                  {/* Date Header Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">
                        {day.label}
                      </h3>
                      {day.isToday && (
                        <span className="text-xs font-bold text-sky-800">· Today</span>
                      )}
                      {day.isPast && !day.isToday && (
                        <span className="text-xs font-medium text-slate-500">· Past date</span>
                      )}
                      {dayHolidays.map((h) => (
                        <span
                          key={h.name}
                          className="text-xs font-semibold text-rose-700"
                        >
                          · PH Holiday: {h.name}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      {canCreateCalendarNotes && (
                        <button
                          type="button"
                          onClick={() => openCreateNoteForDate(day.iso)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-800 cursor-pointer"
                        >
                          + Note
                        </button>
                      )}
                      {canCreateOnDate && !day.isPast && (
                        <button
                          type="button"
                          onClick={() => onPlotDate(day.iso)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-sky-200 bg-white hover:bg-sky-50 text-sky-900 cursor-pointer"
                        >
                          + Add PMOC
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Day Birthdays (Encoders, Assistants, Counselors, Supervisors & Managers) */}
                  {day.birthdays.length > 0 && (
                    <div className="p-3 rounded-xl bg-pink-50/85 border border-pink-200 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-pink-900">
                        <Cake className="w-4 h-4 text-pink-600 shrink-0" />
                        <span>
                          Birthday Highlight{day.birthdays.length > 1 ? 's' : ''} (
                          {day.birthdays.length})
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {day.birthdays.map((b) => (
                          <span
                            key={b.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-pink-200 text-xs text-pink-950"
                          >
                            <strong className="font-bold">{b.name}</strong>
                            <span className="text-pink-700">
                              ({b.roleLabel} · {b.scopeLabel})
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Day Events, Lectures & LGU No-Work Notes */}
                  {day.notes.length > 0 && (
                    <div className="space-y-2">
                      {day.notes.map((note) => {
                        const meta = getCalendarNoteMeta(note.kind);
                        const isEvent = isCalendarEventScheduleKind(note.kind);
                        const attCount = note.attendees?.length || 0;
                        const isMeGoing = Boolean(
                          currentUser?.id &&
                            note.attendees?.some((a) => a.userId === currentUser.id)
                        );
                        const isBusyRsvp = agendaRsvpBusyId === note.id;

                        return (
                          <div
                            key={note.id}
                            onClick={() => openInspectOrEditNote(note)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openInspectOrEditNote(note);
                              }
                            }}
                            className={`w-full text-left p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition ${meta.cardClass}`}
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wide ${meta.tagClass}`}
                                >
                                  {meta.shortTag}
                                </span>
                                <span className={`text-xs font-bold ${meta.textAccentClass}`}>
                                  {meta.label}
                                </span>
                                <span className="text-slate-400">·</span>
                                <span className="text-xs text-slate-600">
                                  {formatCalendarNoteScopeLabel(note, municipalities)}
                                </span>
                              </div>
                              <div className="text-[15px] font-bold text-slate-950">
                                {note.title}
                              </div>
                              {(note.startTime || note.venue || note.description) && (
                                <div className="text-sm text-slate-700">
                                  {[
                                    note.startTime
                                      ? `${note.startTime}${note.endTime ? `–${note.endTime}` : ''}`
                                      : null,
                                    note.venue,
                                    note.description,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {isEvent && currentUser && (
                                <button
                                  type="button"
                                  disabled={isBusyRsvp}
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    setAgendaRsvpBusyId(note.id);
                                    await toggleCalendarNoteAttendance(note.id, !isMeGoing);
                                    setAgendaRsvpBusyId(null);
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-60 ${
                                    isMeGoing
                                      ? 'bg-emerald-700 border-emerald-700 text-white'
                                      : 'bg-white border-slate-300 text-slate-800 hover:border-emerald-500 hover:text-emerald-800'
                                  }`}
                                >
                                  {isBusyRsvp ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : isMeGoing ? (
                                    <CheckSquare className="w-3.5 h-3.5" />
                                  ) : (
                                    <Square className="w-3.5 h-3.5 text-slate-400" />
                                  )}
                                  <span>I will attend / assist</span>
                                  {attCount > 0 && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular leading-none ${
                                        isMeGoing
                                          ? 'bg-white/20 text-white'
                                          : 'bg-slate-100 text-slate-700'
                                      }`}
                                    >
                                      {attCount}
                                    </span>
                                  )}
                                </button>
                              )}
                              <span className="text-xs font-semibold text-slate-600">
                                Details →
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Day PMOC Sessions (Large-Print High-Contrast Rows) */}
                  {day.sessions.length > 0 && (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
                      {day.sessions.map((sess) => {
                        const muni = muniById.get(sess.municipalityId);
                        const isPmc = isOrientationAndCounselingTrack(sess.track);
                        const cap = getSessionCapacityStatus(
                          sess.enrolledCoupleIds.length,
                          sess.maxCapacity
                        );
                        const conflicts = counselorConflictsBySessionId.get(sess.id) || [];
                        const { orientation, counseling } = resolveSessionTeamCounselors(
                          sess,
                          counselors
                        );
                        const allNames = Array.from(
                          new Set([...orientation, ...counseling].map((c) => c.name))
                        );

                        return (
                          <div
                            key={sess.id}
                            className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                          >
                            <div className="flex items-start gap-3.5 min-w-0">
                              <MunicipalityLogoBadge municipality={muni} size="md" />
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                                  <span className="text-slate-900">
                                    Municipality of {muni?.name || 'Unknown'}
                                  </span>
                                  <span className="text-slate-400">·</span>
                                  <span
                                    className={
                                      sess.pendingApproval
                                        ? 'text-amber-800'
                                        : isPmc
                                        ? 'text-violet-800'
                                        : 'text-sky-800'
                                    }
                                  >
                                    {sess.pendingApproval
                                      ? 'Pending Encoder Approval'
                                      : isPmc
                                      ? 'Orientation & Counseling (PMO + PMC)'
                                      : 'Standard Orientation (PMO)'}
                                  </span>
                                  <span className="text-slate-400">·</span>
                                  <span className="font-mono-tabular text-slate-600">
                                    {sess.sessionCode}
                                  </span>
                                </div>

                                <div className="text-[15px] font-bold text-slate-950 flex flex-wrap items-center gap-x-3 gap-y-1">
                                  <span className="font-mono-tabular">
                                    {sess.startTime} – {sess.endTime}
                                  </span>
                                  <span className="text-slate-300">|</span>
                                  <span>{sess.venue}</span>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700">
                                  <span
                                    className={`font-mono-tabular font-semibold ${
                                      cap.level === 'full'
                                        ? 'text-rose-700'
                                        : cap.level === 'nearly_full'
                                        ? 'text-amber-800'
                                        : 'text-slate-800'
                                    }`}
                                  >
                                    {cap.enrolled} / {cap.max} couples ({cap.label})
                                  </span>
                                  {allNames.length > 0 && (
                                    <>
                                      <span className="text-slate-400">·</span>
                                      <span className="text-slate-600">
                                        Counselors: {allNames.join(', ')}
                                      </span>
                                    </>
                                  )}
                                </div>

                                {conflicts.length > 0 && (
                                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-2.5 py-1 mt-1">
                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                    <span>
                                      Counselor conflict: {conflicts[0].counselorName} is also
                                      booked in {conflicts[0].otherMunicipalityName} (
                                      {conflicts[0].otherTimeRange})
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {onPrintAttendanceSheet &&
                                !sess.pendingApproval &&
                                sess.status !== 'Cancelled' && (
                                  <button
                                    type="button"
                                    onClick={() => onPrintAttendanceSheet(sess)}
                                    className="px-3.5 py-2.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Printer className="w-4 h-4 text-emerald-700" />
                                    <span>Attendance Sheet</span>
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() => setSelectedSession(sess)}
                                className="px-4 py-2.5 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
                              >
                                Open Details
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Footer Legend */}
      <div className="px-5 py-2.5 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-sky-50 border border-sky-300 inline-block" />
            <span>Standard Orientation (PMO)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-violet-50 border border-violet-400 inline-block" />
            <span>Orientation &amp; Counseling (PMO + PMC · ≤25)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-rose-50 border border-rose-300 inline-block" />
            <span>LGU No Work / PH Holiday</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-indigo-50 border border-indigo-300 inline-block" />
            <span>Official Activity</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Cake className="w-3 h-3 text-pink-600" />
            <span>Team Birthday</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3 h-3 text-amber-600" />
            <span>Counselor Conflict</span>
          </span>
          {!isAssistantRole && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-slate-200 border border-slate-300 inline-block" />
              <span>Partner Seal (Violet = PMO+PMC · Amber = Conflict)</span>
            </span>
          )}
        </div>
        <span>Hover any strip for instant preview · Drag strips onto future dates to move.</span>
      </div>

      {/* Desktop Instant Hover / Focus Preview Popover (Viewport-Clamped, Never Clips) */}
      {hoverPreview && !liveSelectedSession && (() => {
        const sess = hoverPreview.session;
        const muni = muniById.get(sess.municipalityId);
        const isPmc = isOrientationAndCounselingTrack(sess.track);
        const cap = getSessionCapacityStatus(sess.enrolledCoupleIds.length, sess.maxCapacity);
        const conflicts = counselorConflictsBySessionId.get(sess.id) || [];
        const { orientation, counseling } = resolveSessionTeamCounselors(sess, counselors);
        const counselorNames = Array.from(
          new Set([...orientation, ...counseling].map((c) => c.name))
        );
        const dateWarn = getNoWorkWarningsForDate(
          sess.date,
          sess.municipalityId,
          calendarNotes,
          municipalities
        );

        return (
          <div
            style={{
              top: hoverPreview.top,
              left: hoverPreview.left,
              transform: hoverPreview.placement === 'above' ? 'translateY(-100%)' : undefined,
            }}
            className="hidden md:block fixed z-40 w-[300px] pointer-events-none bg-white border border-slate-300 rounded-xl shadow-xl p-3.5 text-xs space-y-2 transition-opacity duration-150"
          >
            <div className="flex items-center gap-2.5">
              <MunicipalityLogoBadge municipality={muni} size="sm" />
              <div className="min-w-0">
                <div className="font-bold text-slate-900 truncate">
                  Municipality of {muni?.name || 'Unknown'}
                </div>
                <div className="text-[11px] font-semibold text-slate-500 font-mono-tabular truncate">
                  {sess.sessionCode} · {isPmc ? 'PMO + PMC (≤25)' : 'Standard Orientation'}
                </div>
              </div>
            </div>

            <div className="space-y-1 text-slate-700 border-t border-slate-100 pt-2">
              <div className="flex items-center gap-1.5 font-mono-tabular">
                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>
                  {formatDateMmDdYyyy(sess.date)} · {sess.startTime}–{sess.endTime}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{sess.venue}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold">
                  <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span
                    className={
                      cap.level === 'full'
                        ? 'text-rose-700'
                        : cap.level === 'nearly_full'
                        ? 'text-amber-800'
                        : 'text-slate-800'
                    }
                  >
                    {cap.enrolled} / {cap.max} couples ({cap.label})
                  </span>
                </span>
                <span className="font-mono-tabular text-[10px] text-slate-500">
                  {cap.percent}%
                </span>
              </div>
            </div>

            {counselorNames.length > 0 && (
              <div className="text-[11px] text-slate-600 border-t border-slate-100 pt-1.5">
                <strong className="text-slate-800">Counselors:</strong>{' '}
                {counselorNames.slice(0, 4).join(', ')}
                {counselorNames.length > 4 ? ` +${counselorNames.length - 4}` : ''}
              </div>
            )}

            {conflicts.length > 0 && (
              <div className="p-2 rounded-lg bg-amber-50 border border-amber-300 text-[11px] text-amber-950 font-medium">
                <strong>Counselor Conflict:</strong> {conflicts[0].counselorName} is also booked
                in {conflicts[0].otherMunicipalityName} ({conflicts[0].otherTimeRange}).
              </div>
            )}

            {(dateWarn.lguNoWorkNotes.length > 0 || dateWarn.phHolidays.length > 0) && (
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-300 text-[11px] text-rose-900 font-medium">
                <strong>No-Work / Holiday Alert:</strong>{' '}
                {dateWarn.lguNoWorkNotes[0]?.title || dateWarn.phHolidays[0]?.name}
              </div>
            )}
          </div>
        );
      })()}

      {/* Plotted Schedule Detail & Transfer Modal */}
      {liveSelectedSession && (() => {
        const muni = muniById.get(liveSelectedSession.municipalityId);
        const isOwnMuni = editableMunicipalityIds.has(liveSelectedSession.municipalityId);
        const canMoveThis = canDragSession(liveSelectedSession);
        const { orientation, counseling } = resolveSessionTeamCounselors(
          liveSelectedSession,
          counselors
        );
        const isBusy = busyTransferId === liveSelectedSession.id;

        return (
          <div
            onClick={() => setSelectedSession(null)}
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <MunicipalityLogoBadge municipality={muni} size="md" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-sky-800 truncate">
                      Municipality of {muni?.name || 'Unknown'} · {muni?.district || ''}
                    </p>
                    <h3 className="text-base font-bold text-slate-900 font-mono-tabular">
                      {liveSelectedSession.sessionCode}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSession(null)}
                  className="text-slate-400 hover:text-slate-800 cursor-pointer p-1"
                  aria-label="Close schedule details"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-slate-700">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {formatDateMmDdYyyy(liveSelectedSession.date)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="font-mono-tabular">
                      {liveSelectedSession.startTime} – {liveSelectedSession.endTime}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 sm:col-span-2">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{liveSelectedSession.venue}</span>
                  </div>
                  <div className="flex items-center gap-2 sm:col-span-2">
                    <Users className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="tabular-nums">
                      {liveSelectedSession.enrolledCoupleIds.length} / {liveSelectedSession.maxCapacity} couples enrolled · {liveSelectedSession.track}
                    </span>
                  </div>
                </div>

                {/* Pending Schedule Approval Callout (Assistant Proposed Schedule) */}
                {liveSelectedSession.pendingApproval && isOwnMuni && (
                  <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 space-y-2.5">
                    <div className="space-y-0.5">
                      <p className="font-bold text-amber-950 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-amber-700" />
                        <span>Pending Municipal Encoder Approval</span>
                      </p>
                      <p className="text-[11px] text-amber-900">
                        Proposed by <strong>{liveSelectedSession.pendingApproval.requestedBy}</strong>. Couples cannot be enrolled in PMOC Hub until this schedule is approved.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canConfirmTransfers && onApprovePendingSession && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyTransferId(liveSelectedSession.id);
                            await onApprovePendingSession(liveSelectedSession.id);
                            setBusyTransferId(null);
                          }}
                          className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Approve Schedule</span>
                        </button>
                      )}
                      {onDeclinePendingSession && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            const targetId = liveSelectedSession.id;
                            setBusyTransferId(targetId);
                            await onDeclinePendingSession(targetId);
                            setBusyTransferId(null);
                            setSelectedSession(null);
                          }}
                          className="px-3 py-1.5 border border-amber-400 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 text-amber-950 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          {canConfirmTransfers ? 'Decline Proposal' : 'Cancel Proposal'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Pending Transfer Callout */}
                {liveSelectedSession.pendingTransfer && isOwnMuni && (
                  <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 space-y-2.5">
                    <div className="space-y-0.5">
                      <p className="font-bold text-amber-950 flex items-center gap-1.5">
                        <span>Pending Schedule Transfer</span>
                        <span className="font-mono-tabular">
                          {formatDateMmDdYyyy(liveSelectedSession.date)}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-amber-700" />
                        <span className="font-mono-tabular">
                          {formatDateMmDdYyyy(liveSelectedSession.pendingTransfer.targetDate)}
                        </span>
                      </p>
                      <p className="text-[11px] text-amber-900">
                        Requested by <strong>{liveSelectedSession.pendingTransfer.requestedBy}</strong> · Waiting for Municipal Encoder confirmation.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canConfirmTransfers && onConfirmTransfer && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyTransferId(liveSelectedSession.id);
                            await onConfirmTransfer(liveSelectedSession.id);
                            setBusyTransferId(null);
                          }}
                          className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Confirm Transfer</span>
                        </button>
                      )}
                      {onDeclineTransfer && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyTransferId(liveSelectedSession.id);
                            await onDeclineTransfer(liveSelectedSession.id);
                            setBusyTransferId(null);
                          }}
                          className="px-3 py-1.5 border border-amber-400 bg-white hover:bg-amber-100/60 text-amber-950 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          {canConfirmTransfers ? 'Decline' : 'Cancel Request'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {liveSelectedSession.notes && (
                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    {liveSelectedSession.notes}
                  </p>
                )}

                {/* Counselor Double-Booking Conflict Warning */}
                {(() => {
                  const sessionConflicts =
                    counselorConflictsBySessionId.get(liveSelectedSession.id) || [];
                  if (sessionConflicts.length === 0) return null;
                  return (
                    <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 space-y-1">
                      <p className="font-bold text-amber-950 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>Counselor Double-Booking Conflict Detected</span>
                      </p>
                      <ul className="space-y-0.5 text-[11px] text-amber-900 list-disc pl-5">
                        {sessionConflicts.map((c, idx) => (
                          <li key={`${c.counselorId}-${c.otherSessionId}-${idx}`}>
                            <strong>{c.counselorName}</strong> is also assigned to{' '}
                            <strong>{c.otherMunicipalityName}</strong> ({c.otherSessionCode},{' '}
                            <span className="font-mono-tabular">{c.otherTimeRange}</span>) on{' '}
                            {liveSelectedSession.date}.
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })()}

                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-slate-700">
                    Assigned Orientation (PMO) &amp; Counseling (PMC) Counselors
                  </p>
                  <SessionCounselorMovingStrip
                    orientationCounselors={orientation}
                    counselingCounselors={counseling}
                  />
                </div>

                {/* Accessible Date Transfer Picker (complements drag-and-drop) */}
                {canMoveThis && (() => {
                  const transferWarn = getNoWorkWarningsForDate(
                    modalTransferDate,
                    liveSelectedSession.municipalityId,
                    calendarNotes,
                    municipalities
                  );
                  const hasTransferNoWorkWarn =
                    transferWarn.lguNoWorkNotes.length > 0 || transferWarn.phHolidays.length > 0;

                  return (
                    <div className="pt-3 border-t border-slate-200 space-y-2">
                      <label className="block text-[11px] font-bold text-slate-700">
                        {isAssistantRole
                          ? 'Transfer Schedule to Another Date (Requires Encoder Confirmation)'
                          : 'Transfer Schedule to Another Date'}
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="w-44">
                          <DateInputMmDdYyyy
                            min={todayIso}
                            value={modalTransferDate}
                            onChange={setModalTransferDate}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono-tabular"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={
                            isBusy ||
                            !modalTransferDate ||
                            isPastDateIso(modalTransferDate, todayIso) ||
                            (modalTransferDate === liveSelectedSession.date &&
                              !liveSelectedSession.pendingTransfer)
                          }
                          onClick={async () => {
                            setBusyTransferId(liveSelectedSession.id);
                            await onTransferSession(liveSelectedSession.id, modalTransferDate);
                            setBusyTransferId(null);
                          }}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                            hasTransferNoWorkWarn
                              ? 'bg-rose-700 hover:bg-rose-800 text-white'
                              : isAssistantRole
                              ? 'bg-amber-600 hover:bg-amber-700 text-white'
                              : 'bg-slate-900 hover:bg-slate-800 text-white'
                          }`}
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ArrowRight className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {hasTransferNoWorkWarn
                              ? isAssistantRole
                                ? 'Override & Request Move'
                                : 'Override & Transfer'
                              : isAssistantRole
                              ? 'Request Transfer'
                              : 'Transfer Now'}
                          </span>
                        </button>
                      </div>

                      {hasTransferNoWorkWarn && (
                        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-300 text-[11px] text-rose-900 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <p className="font-bold text-rose-950">
                              Warning: Target date falls on a Holiday / LGU No-Work Day
                            </p>
                            {transferWarn.lguNoWorkNotes.map((n) => (
                              <p key={n.id}>
                                • LGU Note: <strong>{n.title}</strong>
                                {n.description ? ` — ${n.description}` : ''}
                              </p>
                            ))}
                            {transferWarn.phHolidays.map((h) => (
                              <p key={h.name}>
                                • Philippine Holiday: <strong>{h.name}</strong>
                              </p>
                            ))}
                            <p className="text-rose-800">
                              You may still override and transfer if a special session is approved.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Printable Attendance Sheet Action for Approved Sessions */}
                {onPrintAttendanceSheet &&
                  !liveSelectedSession.pendingApproval &&
                  liveSelectedSession.status !== 'Cancelled' && (
                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">
                        Official pen-and-ink sign-in sheet &amp; CSV roster
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const target = liveSelectedSession;
                          setSelectedSession(null);
                          onPrintAttendanceSheet(target);
                        }}
                        className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Printer className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Print Attendance Sheet</span>
                      </button>
                    </div>
                  )}

                {/* Encoder Edit / Delete Controls OR Assistant Pending Proposal Edit OR Surrounding LGU Footer */}
                {isOwnMuni ? (
                  (canPlot || (isAssistantRole && Boolean(liveSelectedSession.pendingApproval))) && (
                    <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const target = liveSelectedSession;
                          setSelectedSession(null);
                          onEditSession(target);
                        }}
                        className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>
                          {isAssistantRole
                            ? 'Edit Pending Proposal'
                            : 'Edit Schedule & Counselors'}
                        </span>
                      </button>

                      {canPlot &&
                        onDeleteSession &&
                        (confirmDeleteInModal ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                const targetId = liveSelectedSession.id;
                                setSelectedSession(null);
                                await onDeleteSession(targetId);
                              }}
                              className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteInModal(false)}
                              className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteInModal(true)}
                            className="px-2.5 py-1.5 text-rose-700 hover:bg-rose-50 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        ))}
                    </div>
                  )
                ) : (
                  <div className="pt-3 border-t border-slate-200 flex items-center gap-2 text-[11px] text-slate-500">
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Surrounding municipality schedule in {muni?.district || 'your district'} — visible for district-wide coordination.
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Day Overflow Events Drawer (when a date has >2 events/notes) */}
      {overflowDayIso && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setOverflowDayIso(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full overflow-hidden shadow-xl max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Events &amp; Notes on {formatDateMmDdYyyy(overflowDayIso)}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Click any item to view Place, Time, Notes &amp; RSVP
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverflowDayIso(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer"
                aria-label="Close day events list"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2 overflow-y-auto">
              {visibleCalendarNotes
                .filter((n) => !n.isWholeMonth && isIsoDateWithinCalendarNote(overflowDayIso, n))
                .map((note) => {
                  const meta = getCalendarNoteMeta(note.kind);
                  const isEvent = isCalendarEventScheduleKind(note.kind);
                  const attCount = note.attendees?.length || 0;
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => {
                        setOverflowDayIso(null);
                        openInspectOrEditNote(note);
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition cursor-pointer space-y-1 ${meta.cardClass}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold uppercase ${meta.tagClass}`}
                          >
                            {meta.shortTag}
                          </span>
                          <span className={`text-xs font-bold ${meta.textAccentClass}`}>
                            {meta.label}
                          </span>
                        </span>
                        {isEvent && attCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-mono-tabular font-bold">
                            ✓ {attCount} attending
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-bold text-slate-950">{note.title}</div>
                      {(note.startTime || note.venue) && (
                        <div className="text-xs text-slate-600">
                          {[
                            note.startTime
                              ? `${note.startTime}${note.endTime ? `–${note.endTime}` : ''}`
                              : null,
                            note.venue,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Calendar Event, Lecture & Note Modal with RSVP Drawer */}
      {onSaveCalendarNote && (
        <CalendarNoteModal
          isOpen={noteModalOpen}
          initialDate={noteModalDate}
          editingNote={liveEditingNote}
          canEdit={
            liveEditingNote
              ? Boolean(canManageCalendarNote?.(liveEditingNote))
              : canCreateCalendarNotes
          }
          canCreateOfficialActivities={canCreateOfficialActivities}
          isSuperAdmin={isSuperAdmin}
          isManagerOrAdmin={isManagerOrAdmin}
          isSupervisorOnly={isSupervisorOnly}
          currentUserId={currentUser?.id}
          municipalities={municipalities}
          allowedDistricts={allowedNoteDistricts}
          allowedMunicipalities={allowedNoteMunicipalities}
          defaultMunicipalityId={activeMunicipalityId}
          onSave={onSaveCalendarNote}
          onDelete={onDeleteCalendarNote}
          onToggleAttendance={toggleCalendarNoteAttendance}
          onClose={() => {
            setNoteModalOpen(false);
            setEditingNote(null);
          }}
        />
      )}

      {/* Printable Landscape Monthly PMOC Calendar Poster Modal */}
      <PrintableMonthlyCalendarModal
        isOpen={showPrintPoster}
        year={viewMonth.year}
        month={viewMonth.month}
        scopeTitle={
          isAssistantRole
            ? activeMuni
              ? `Municipality of ${activeMuni.name}`
              : 'Assigned Municipality'
            : highlightMuniId !== 'all'
            ? `Municipality of ${muniById.get(highlightMuniId)?.name || 'Selected LGU'}`
            : selectedDistrict === 'all'
            ? 'Province-Wide (All Districts)'
            : selectedDistrict
        }
        activeMunicipality={
          highlightMuniId !== 'all' ? muniById.get(highlightMuniId) || activeMuni : activeMuni
        }
        municipalities={municipalities}
        sessions={visibleCalendarSessions}
        calendarNotes={visibleCalendarNotes}
        holidaysByDate={holidaysByDate}
        onClose={() => setShowPrintPoster(false)}
      />
    </div>
  );
};
