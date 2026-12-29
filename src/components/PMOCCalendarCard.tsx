import React, { useMemo, useState } from 'react';
import { Municipality, PMOCSession } from '../types';
import { useIUPOD } from '../context/IUPODContext';
import {
  formatBirthdayMonthDay,
  getBirthdaysByIsoFromList,
  getUpcomingBirthdaysFromList,
} from '../utils/birthdayUtils';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import {
  Cake,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
} from 'lucide-react';

interface PMOCCalendarCardProps {
  sessions: PMOCSession[];
  municipalities: Municipality[];
  activeMunicipalityName?: string | null;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const PMOCCalendarCard: React.FC<PMOCCalendarCardProps> = ({
  sessions,
  municipalities,
}) => {
  const { birthdayCelebrants } = useIUPOD();
  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => formatIsoDateLocal(today), [today]);

  const [viewMonth, setViewMonth] = useState<Date>(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [selectedIso, setSelectedIso] = useState<string>(todayIso);

  const muniNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of municipalities) {
      map.set(m.id, m.name);
    }
    return map;
  }, [municipalities]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, PMOCSession[]>();
    for (const s of sessions) {
      if (s.status === 'Cancelled') continue;
      const list = map.get(s.date) || [];
      list.push(s);
      map.set(s.date, list);
    }
    return map;
  }, [sessions]);

  const calendarCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const cellDate = new Date(year, month, d);
      cells.push({
        iso: formatIsoDateLocal(cellDate),
        day: d,
      });
    }
    return cells;
  }, [viewMonth]);

  const birthdaysByDate = useMemo(
    () =>
      getBirthdaysByIsoFromList(
        viewMonth.getFullYear(),
        viewMonth.getMonth(),
        birthdayCelebrants
      ),
    [viewMonth, birthdayCelebrants]
  );

  const selectedDateObj = useMemo(() => {
    const [y, m, d] = selectedIso.split('-').map(Number);
    if (!y || !m || !d) return today;
    return new Date(y, m - 1, d);
  }, [selectedIso, today]);

  const selectedSessions = sessionsByDate.get(selectedIso) || [];

  const selectedBirthdays = useMemo(() => {
    const map = getBirthdaysByIsoFromList(
      selectedDateObj.getFullYear(),
      selectedDateObj.getMonth(),
      birthdayCelebrants
    );
    return map.get(selectedIso) || [];
  }, [selectedDateObj, selectedIso, birthdayCelebrants]);

  const upcomingBirthdays = useMemo(
    () => getUpcomingBirthdaysFromList(today, birthdayCelebrants, 30).slice(0, 8),
    [today, birthdayCelebrants]
  );

  const upcomingSessions = useMemo(() => {
    return sessions
      .filter((s) => s.status === 'Scheduled' && s.date >= todayIso)
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
      .slice(0, 6);
  }, [sessions, todayIso]);

  const monthTitle = viewMonth.toLocaleDateString('en-PH', {
    month: 'long',
    year: 'numeric',
  });

  const selectedPrettyDate = `${selectedDateObj.toLocaleDateString('en-US', {
    weekday: 'long',
  })}, ${formatDateMmDdYyyy(selectedDateObj)}`;

  const goPrevMonth = () => {
    setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };
  const goNextMonth = () => {
    setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };
  const jumpToToday = () => {
    setViewMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedIso(todayIso);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-sky-700" />
            <span>PMOC Schedule Calendar</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track scheduled counseling sessions and PMOC team birthdays across your scope.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={jumpToToday}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            Today ({formatDateMmDdYyyy(today)})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Month Calendar */}
        <div className="lg:col-span-6">
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/50 space-y-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={goPrevMonth}
                aria-label="Previous month"
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-bold text-slate-900">{monthTitle}</span>
              <button
                type="button"
                onClick={goNextMonth}
                aria-label="Next month"
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} className="h-10" />;
                }
                const isToday = cell.iso === todayIso;
                const isSelected = cell.iso === selectedIso;
                const daySessions = sessionsByDate.get(cell.iso) || [];
                const dayBirthdays = birthdaysByDate.get(cell.iso) || [];
                const hasSessions = daySessions.length > 0;
                const hasBirthdays = dayBirthdays.length > 0;
                const titleParts: string[] = [];
                if (hasSessions) {
                  titleParts.push(`${daySessions.length} scheduled session(s)`);
                }
                if (hasBirthdays) {
                  titleParts.push(
                    `Birthday: ${dayBirthdays.map((b) => `${b.name} (${b.roleLabel})`).join(', ')}`
                  );
                }

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedIso(cell.iso)}
                    title={
                      titleParts.length > 0
                        ? `${formatDateMmDdYyyy(cell.iso)}: ${titleParts.join(' · ')}`
                        : formatDateMmDdYyyy(cell.iso)
                    }
                    className={`h-10 rounded-lg text-xs font-mono-tabular flex flex-col items-center justify-center relative border transition cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 font-bold shadow-xs'
                        : isToday
                        ? 'bg-sky-50 text-sky-900 border-sky-500 font-bold'
                        : hasSessions && hasBirthdays
                        ? 'bg-gradient-to-br from-emerald-50 to-pink-50 text-slate-900 border-pink-300 font-semibold hover:from-emerald-100 hover:to-pink-100'
                        : hasSessions
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-300 font-semibold hover:bg-emerald-100'
                        : hasBirthdays
                        ? 'bg-pink-50 text-pink-900 border-pink-300 font-semibold hover:bg-pink-100'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>{cell.day}</span>
                    {(hasSessions || hasBirthdays) && (
                      <span className="inline-flex items-center gap-0.5 text-[9px] leading-none font-bold">
                        {hasSessions && (
                          <span className={isSelected ? 'text-sky-300' : 'text-emerald-700'}>
                            {daySessions.length}x
                          </span>
                        )}
                        {hasBirthdays && (
                          <Cake
                            className={`w-2.5 h-2.5 ${
                              isSelected ? 'text-pink-300' : 'text-pink-600'
                            }`}
                          />
                        )}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-100 border border-sky-500 inline-block" />
                <span>Today</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-100 border border-emerald-400 inline-block" />
                <span>Scheduled PMOC</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-pink-100 border border-pink-400 inline-block" />
                <span>Team Birthday</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-900 inline-block" />
                <span>Selected</span>
              </span>
            </div>
          </div>
        </div>

        {/* Right: Sessions for Selected Date + Upcoming Quick List */}
        <div className="lg:col-span-6 space-y-4">
          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900">
                {selectedIso === todayIso ? `Today · ${selectedPrettyDate}` : selectedPrettyDate}
              </p>
              <span className="text-[11px] font-mono-tabular font-semibold text-slate-600">
                {selectedSessions.length} session{selectedSessions.length === 1 ? '' : 's'}
              </span>
            </div>

            {selectedBirthdays.length > 0 && (
              <div className="p-3 rounded-xl bg-pink-50/90 border border-pink-200 space-y-2">
                <p className="text-xs font-bold text-pink-900 flex items-center gap-1.5">
                  <Cake className="w-4 h-4 text-pink-600 shrink-0" />
                  <span>
                    Birthday Celebrant{selectedBirthdays.length === 1 ? '' : 's'} (
                    {selectedBirthdays.length})
                  </span>
                </p>
                <div className="space-y-1.5">
                  {selectedBirthdays.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 text-xs bg-white/85 border border-pink-200/80 rounded-lg px-2.5 py-1.5"
                    >
                      <span className="font-bold text-pink-950 truncate">{b.name}</span>
                      <span className="text-[11px] font-medium text-pink-800 shrink-0">
                        {b.roleLabel} · {b.scopeLabel}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedSessions.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                No PMOC counseling sessions scheduled on this date.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedSessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-950 truncate">
                        {muniNameById.get(sess.municipalityId) || 'LGU'} · {sess.track}
                      </span>
                      <span className="font-mono-tabular text-[11px] font-semibold text-emerald-800 shrink-0">
                        {sess.enrolledCoupleIds.length}/{sess.maxCapacity} couples
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-emerald-900">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>
                          {sess.startTime}–{sess.endTime}
                        </span>
                      </span>
                      <span className="flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{sess.venue}</span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {upcomingSessions.length > 0 && (
              <div className="pt-2 border-t border-slate-200 space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-500">
                  Upcoming Scheduled Dates
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {upcomingSessions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        const [y, m] = s.date.split('-').map(Number);
                        if (y && m) setViewMonth(new Date(y, m - 1, 1));
                        setSelectedIso(s.date);
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] font-mono-tabular font-semibold bg-white border border-slate-300 hover:border-slate-600 text-slate-800 cursor-pointer"
                    >
                      {formatDateMmDdYyyy(s.date)} ({muniNameById.get(s.municipalityId) || 'LGU'})
                    </button>
                  ))}
                </div>
              </div>
            )}
            {upcomingBirthdays.length > 0 && (
              <div className="pt-2 border-t border-slate-200 space-y-1.5">
                <p className="text-[11px] font-semibold text-pink-700 flex items-center gap-1.5">
                  <Cake className="w-3.5 h-3.5 text-pink-600" />
                  <span>Upcoming Team Birthdays (Next 30 Days)</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {upcomingBirthdays.map((b) => (
                    <button
                      key={`${b.id}-${b.isoDate}`}
                      type="button"
                      onClick={() => {
                        const [y, m] = b.isoDate.split('-').map(Number);
                        if (y && m) setViewMonth(new Date(y, m - 1, 1));
                        setSelectedIso(b.isoDate);
                      }}
                      title={`${b.name} · ${b.roleLabel} (${b.scopeLabel})`}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition ${
                        b.daysUntil === 0
                          ? 'bg-pink-600 text-white border-pink-700 hover:bg-pink-700'
                          : 'bg-pink-50/70 text-pink-900 border-pink-200 hover:border-pink-400'
                      }`}
                    >
                      {b.daysUntil === 0 ? 'Today' : formatBirthdayMonthDay(b.birthday)} · {b.name}{' '}
                      ({b.roleLabel})
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
