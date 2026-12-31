import React, { useMemo } from 'react';
import { CalendarNoteRecord, Municipality, PMOCSession } from '../types';
import { isSafeImageUrl } from '../utils/pmocUtils';
import { isOrientationAndCounselingTrack } from '../utils/sessionScheduleUtils';
import {
  PhilippineHoliday,
  doesCalendarNoteOverlapMonth,
  formatCalendarNoteDateLabel,
  formatCalendarNoteScopeLabel,
  getCalendarNoteMeta,
  isIsoDateWithinCalendarNote,
} from '../utils/calendarOpsUtils';
import { Printer, X } from 'lucide-react';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface PrintableMonthlyCalendarModalProps {
  isOpen: boolean;
  year: number;
  month: number; // 0-based
  scopeTitle: string;
  activeMunicipality?: Municipality | null;
  municipalities: Municipality[];
  sessions: PMOCSession[];
  calendarNotes: CalendarNoteRecord[];
  holidaysByDate: Map<string, PhilippineHoliday[]>;
  onClose: () => void;
}

function toIso(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const PrintableMonthlyCalendarModal: React.FC<PrintableMonthlyCalendarModalProps> = ({
  isOpen,
  year,
  month,
  scopeTitle,
  activeMunicipality,
  municipalities,
  sessions,
  calendarNotes,
  holidaysByDate,
  onClose,
}) => {
  const muniById = useMemo(
    () => new Map(municipalities.map((m) => [m.id, m])),
    [municipalities]
  );

  const monthTitle = useMemo(() => {
    return new Date(year, month, 1).toLocaleDateString('en-PH', {
      month: 'long',
      year: 'numeric',
    });
  }, [year, month]);

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(year, month, 1);
    const startWeekday = firstOfMonth.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthLastDate = new Date(year, month, 0);
    const prevMonthDays = prevMonthLastDate.getDate();
    const prevYear = prevMonthLastDate.getFullYear();
    const prevMonth = prevMonthLastDate.getMonth();

    const nextMonthFirst = new Date(year, month + 1, 1);
    const nextYear = nextMonthFirst.getFullYear();
    const nextMonth = nextMonthFirst.getMonth();

    const cells: Array<{ iso: string; dayNumber: number; inCurrentMonth: boolean }> = [];
    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      cells.push({ iso: toIso(prevYear, prevMonth, d), dayNumber: d, inCurrentMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ iso: toIso(year, month, d), dayNumber: d, inCurrentMonth: true });
    }
    const trailing = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= trailing; d++) {
      cells.push({ iso: toIso(nextYear, nextMonth, d), dayNumber: d, inCurrentMonth: false });
    }
    return cells;
  }, [year, month]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, PMOCSession[]>();
    for (const s of sessions) {
      if (s.status === 'Cancelled' || s.pendingApproval) continue;
      const arr = map.get(s.date) || [];
      arr.push(s);
      map.set(s.date, arr);
    }
    return map;
  }, [sessions]);

  const monthWholeOrRangeNotes = useMemo(() => {
    return calendarNotes.filter(
      (n) =>
        doesCalendarNoteOverlapMonth(n, year, month) &&
        (n.isWholeMonth || (n.endDate && n.endDate > n.startDate))
    );
  }, [calendarNotes, year, month]);

  if (!isOpen) return null;

  const printedOn = new Date().toLocaleDateString('en-PH', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-6 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0 print:block"
      onClick={onClose}
    >
      {/* Scoped print CSS so ONLY this monthly poster prints cleanly in landscape */}
      <style>{`
        @media print {
          @page { size: landscape; margin: 8mm; }
          body * { visibility: hidden !important; }
          #iupod-printable-monthly-calendar,
          #iupod-printable-monthly-calendar * { visibility: visible !important; }
          #iupod-printable-monthly-calendar {
            position: fixed !important;
            inset: 0 !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
            background: #ffffff !important;
            overflow: visible !important;
          }
          .no-print { display: none !important; }
        }
      `}</style>

      <div
        id="iupod-printable-monthly-calendar"
        className="bg-white rounded-2xl border border-slate-200 w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl print:max-h-none print:rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Action Bar (Hidden When Printing) */}
        <div className="no-print px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold">Printable Monthly PMOC Schedule Poster</div>
            <div className="text-xs text-slate-300">
              Formatted in landscape for LGU bulletin boards and Local Civil Registrar posting.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Close print preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Sheet Body */}
        <div className="p-5 sm:p-6 overflow-y-auto bg-white print:p-2 print:overflow-visible">
          {/* Official Civic Header */}
          <div className="flex items-center justify-between gap-4 pb-3 border-b-2 border-slate-900">
            <div className="flex items-center gap-3">
              {activeMunicipality?.logoUrl && isSafeImageUrl(activeMunicipality.logoUrl) && (
                <img
                  src={activeMunicipality.logoUrl}
                  alt={activeMunicipality.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 object-contain rounded-full border border-slate-300 bg-white p-0.5 shrink-0"
                />
              )}
              <div>
                <div className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
                  Republic of the Philippines · Province of Iloilo · i-UPOD PMOC Program
                </div>
                <h2 className="text-xl font-bold text-slate-950 leading-tight">
                  Monthly PMOC Schedule — {monthTitle}
                </h2>
                <div className="text-xs text-slate-700 font-medium mt-0.5">
                  Scope: <strong>{scopeTitle}</strong> · Prepared {printedOn}
                </div>
              </div>
            </div>
            <div className="text-right text-[11px] text-slate-600 leading-snug shrink-0">
              <div className="font-bold text-slate-900">Pre-Marriage Orientation &amp; Counseling</div>
              <div>Official Bulletin &amp; LCR Reference Copy</div>
            </div>
          </div>

          {/* Whole-Month / Multi-Day LGU Advisories */}
          {monthWholeOrRangeNotes.length > 0 && (
            <div className="mt-2.5 p-2.5 rounded-lg border border-rose-300 bg-rose-50/70 space-y-1">
              <div className="text-[11px] font-bold text-rose-900">
                Monthly Advisories &amp; LGU Closures:
              </div>
              {monthWholeOrRangeNotes.map((note) => {
                const meta = getCalendarNoteMeta(note.kind);
                return (
                  <div key={note.id} className="text-[11px] text-slate-800">
                    <strong className={meta.textAccentClass}>
                      [{meta.label.toUpperCase()}]
                    </strong>{' '}
                    <strong>{note.title}</strong> ({formatCalendarNoteDateLabel(note)} ·{' '}
                    {formatCalendarNoteScopeLabel(note, municipalities)})
                    {note.venue ? ` @ ${note.venue}` : ''}
                    {note.description ? ` — ${note.description}` : ''}
                  </div>
                );
              })}
            </div>
          )}

          {/* 7-Column Calendar Grid */}
          <div className="mt-3 border border-slate-400">
            <div className="grid grid-cols-7 bg-slate-100 border-b border-slate-400 divide-x divide-slate-400">
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="px-2 py-1.5 text-[11px] font-bold text-slate-800 text-center"
                >
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-slate-300">
              {calendarCells.map((cell) => {
                const daySessions = sessionsByDate.get(cell.iso) || [];
                const dayHolidays = holidaysByDate.get(cell.iso) || [];
                const dayNotes = calendarNotes.filter(
                  (n) => !n.isWholeMonth && isIsoDateWithinCalendarNote(cell.iso, n)
                );

                return (
                  <div
                    key={cell.iso}
                    className={`min-h-[86px] p-1.5 flex flex-col gap-1 ${
                      cell.inCurrentMonth ? 'bg-white' : 'bg-slate-50/70 text-slate-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span
                        className={`font-mono-tabular text-xs font-bold leading-none ${
                          cell.inCurrentMonth ? 'text-slate-900' : 'text-slate-400'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                      {dayHolidays.length > 0 && (
                        <span className="text-[9px] font-bold text-rose-700 text-right leading-tight truncate">
                          {dayHolidays[0].shortName}
                        </span>
                      )}
                    </div>

                    {dayNotes.map((note) => {
                      const meta = getCalendarNoteMeta(note.kind);
                      return (
                        <div
                          key={note.id}
                          className={`px-1 py-0.5 rounded border text-[9px] leading-tight font-semibold ${meta.pillClass}`}
                        >
                          {meta.shortTag}: {note.title}
                          {note.startTime ? ` (${note.startTime})` : ''}
                        </div>
                      );
                    })}

                    {daySessions.map((sess) => {
                      const muni = muniById.get(sess.municipalityId);
                      const isPmc = isOrientationAndCounselingTrack(sess.track);
                      return (
                        <div
                          key={sess.id}
                          className={`px-1.5 py-1 rounded border text-[9.5px] leading-tight ${
                            isPmc
                              ? 'bg-violet-50 border-violet-300 text-violet-950'
                              : 'bg-sky-50 border-sky-300 text-slate-900'
                          }`}
                        >
                          <div className="font-bold truncate">
                            {muni?.name || 'LGU'} · {isPmc ? 'PMO + PMC' : 'PMO'}
                          </div>
                          <div className="font-mono-tabular text-[9px] text-slate-700">
                            {sess.startTime}–{sess.endTime} · {sess.enrolledCoupleIds.length}/
                            {sess.maxCapacity}
                          </div>
                          <div className="text-[8.5px] text-slate-600 truncate">
                            {sess.venue}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Footer Legend */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-700">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                <strong>PMO:</strong> Standard Pre-Marriage Orientation
              </span>
              <span>
                <strong>PMO + PMC:</strong> Orientation &amp; Counseling (with couple aged ≤25)
              </span>
              <span className="text-rose-800">
                <strong>NO WORK:</strong> Declared LGU / Philippine Holiday
              </span>
              <span className="text-indigo-800">
                <strong>EVENT:</strong> Official District / Provincial Activity
              </span>
            </div>
            <div className="text-slate-500">
              i-UPOD Provincial PMOC Operations System
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
