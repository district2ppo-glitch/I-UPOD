import React, { useMemo, useState } from 'react';
import { Municipality, PMOCSession } from '../types';
import { useIUPOD } from '../context/IUPODContext';
import {
  CALENDAR_DATA_SOURCES,
  CalendarLoveFact,
  formatIsoDateLocal,
  getFactsForDateAndMunicipality,
  getMunicipalFactsForDate,
} from '../data/pmocCalendarFacts';
import {
  BookOpen,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  HeartHandshake,
  MapPin,
  Sparkles,
  Star,
} from 'lucide-react';

interface PMOCCalendarCardProps {
  sessions: PMOCSession[];
  municipalities: Municipality[];
  activeMunicipalityName?: string | null;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const CATEGORY_BADGE_COLORS: Record<CalendarLoveFact['category'], string> = {
  'Municipal Celebration': 'bg-amber-50 text-amber-900 border-amber-300',
  'Philippine Law': 'bg-sky-50 text-sky-800 border-sky-200',
  'Filipino Love Story': 'bg-rose-50 text-rose-800 border-rose-200',
  'Philippine Heritage': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Marriage Statistics': 'bg-teal-50 text-teal-800 border-teal-200',
  'PMOC Counseling': 'bg-indigo-50 text-indigo-800 border-indigo-200',
};

export const PMOCCalendarCard: React.FC<PMOCCalendarCardProps> = ({
  sessions,
  municipalities,
  activeMunicipalityName = null,
}) => {
  const { almanacVersion } = useIUPOD();
  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => formatIsoDateLocal(today), [today]);

  const [viewMonth, setViewMonth] = useState<Date>(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [selectedIso, setSelectedIso] = useState<string>(todayIso);
  const [showSources, setShowSources] = useState(false);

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

    const cells: Array<{ iso: string; day: number; hasMuniEvent: boolean } | null> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const cellDate = new Date(year, month, d);
      const hasMuniEvent = activeMunicipalityName
        ? getMunicipalFactsForDate(cellDate, activeMunicipalityName).length > 0
        : false;
      cells.push({
        iso: formatIsoDateLocal(cellDate),
        day: d,
        hasMuniEvent,
      });
    }
    return cells;
  }, [viewMonth, activeMunicipalityName, almanacVersion]);

  const selectedDateObj = useMemo(() => {
    const [y, m, d] = selectedIso.split('-').map(Number);
    if (!y || !m || !d) return today;
    return new Date(y, m - 1, d);
  }, [selectedIso, today]);

  const selectedSessions = sessionsByDate.get(selectedIso) || [];

  // Daily Almanac Facts: municipal celebrations appear pinned first, followed by
  // balanced multi-category Philippine marriage, love, law, and PMOC counseling facts.
  const dailyFacts = useMemo(
    () =>
      getFactsForDateAndMunicipality(selectedDateObj, {
        municipalityName: activeMunicipalityName,
        mode: 'priority_all',
      }),
    [selectedDateObj, activeMunicipalityName, almanacVersion]
  );

  const upcomingSessions = useMemo(() => {
    return sessions
      .filter((s) => s.status === 'Scheduled' && s.date >= todayIso)
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
      .slice(0, 4);
  }, [sessions, todayIso]);

  const monthTitle = viewMonth.toLocaleDateString('en-PH', {
    month: 'long',
    year: 'numeric',
  });

  const selectedPrettyDate = selectedDateObj.toLocaleDateString('en-PH', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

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

  const showingMunicipalExclusive = dailyFacts.some((f) => f.isMunicipalPriority);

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
            <span>PMOC Schedule Calendar & Philippine Marriage Almanac</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track today’s date, scheduled counseling sessions, and daily static Philippine marriage, municipal fiesta, and counseling facts.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={jumpToToday}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            Today ({today.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })})
          </button>
          <button
            type="button"
            onClick={() => setShowSources((v) => !v)}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{showSources ? 'Hide Sources' : 'Fact Sources'}</span>
          </button>
        </div>
      </div>

      {showSources && (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
          <p className="font-bold text-slate-800">
            Almanac Reference Repositories (Stored 366-Day & Municipal Sources):
          </p>
          <ul className="list-disc pl-5 space-y-0.5 text-slate-600">
            {CALENDAR_DATA_SOURCES.map((src) => (
              <li key={src}>{src}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Month Calendar + Scheduled Date Details */}
        <div className="lg:col-span-5 space-y-4">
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
                const hasSessions = daySessions.length > 0;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedIso(cell.iso)}
                    title={
                      hasSessions
                        ? `${cell.iso}: ${daySessions.length} scheduled session(s)`
                        : cell.iso
                    }
                    className={`h-10 rounded-lg text-xs font-mono-tabular flex flex-col items-center justify-center relative border transition cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 font-bold shadow-xs'
                        : cell.hasMuniEvent
                        ? 'bg-amber-50 text-amber-950 border-amber-400 font-bold hover:bg-amber-100'
                        : isToday
                        ? 'bg-sky-50 text-sky-900 border-sky-500 font-bold'
                        : hasSessions
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-300 font-semibold hover:bg-emerald-100'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>{cell.day}</span>
                    {hasSessions ? (
                      <span
                        className={`text-[9px] leading-none font-bold ${
                          isSelected ? 'text-sky-300' : 'text-emerald-700'
                        }`}
                      >
                        {daySessions.length}x
                      </span>
                    ) : cell.hasMuniEvent ? (
                      <span
                        className={`text-[8px] leading-none font-bold ${
                          isSelected ? 'text-amber-300' : 'text-amber-700'
                        }`}
                      >
                        LGU
                      </span>
                    ) : null}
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
              {activeMunicipalityName && (
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-100 border border-amber-400 inline-block" />
                  <span>{activeMunicipalityName} Celebration</span>
                </span>
              )}
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-900 inline-block" />
                <span>Selected</span>
              </span>
            </div>
          </div>

          {/* Sessions for Selected Date + Upcoming Quick List */}
          <div className="border border-slate-200 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900">
                {selectedIso === todayIso ? `Today · ${selectedPrettyDate}` : selectedPrettyDate}
              </p>
              <span className="text-[11px] font-mono-tabular font-semibold text-slate-600">
                {selectedSessions.length} session{selectedSessions.length === 1 ? '' : 's'}
              </span>
            </div>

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
                      {s.date} ({muniNameById.get(s.municipalityId) || 'LGU'})
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Multi-Category Daily Facts (with Municipal Celebrations Pinned First) */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              {showingMunicipalExclusive ? (
                <Star className="w-4 h-4 text-amber-600" />
              ) : (
                <HeartHandshake className="w-4 h-4 text-rose-600" />
              )}
              <span>
                {showingMunicipalExclusive && activeMunicipalityName
                  ? `${activeMunicipalityName} Celebration & Daily Almanac`
                  : selectedIso === todayIso
                  ? 'Today’s Philippine Love, Marriage & Counseling Facts'
                  : `Marriage & Counseling Almanac · ${selectedDateObj.toLocaleDateString('en-PH', {
                      month: 'short',
                      day: 'numeric',
                    })}`}
              </span>
            </h3>
            <span className="text-[11px] font-medium font-mono-tabular text-slate-500 flex items-center gap-1 shrink-0">
              <Sparkles className="w-3 h-3 text-amber-600" />
              <span>
                {dailyFacts.length} {dailyFacts.length === 1 ? 'fact' : 'facts'} ·{' '}
                {activeMunicipalityName || '366-Day Almanac'}
              </span>
            </span>
          </div>

          <div className="space-y-3">
            {dailyFacts.map((item) => (
              <div
                key={item.id}
                className={`p-4 rounded-xl border space-y-2 ${
                  item.isMunicipalPriority
                    ? 'border-amber-300 bg-amber-50/70'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-slate-900">{item.title}</h4>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                      CATEGORY_BADGE_COLORS[item.category]
                    }`}
                  >
                    {item.isMunicipalPriority
                      ? `${item.municipalityName} · ${item.municipalKind}`
                      : item.category}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{item.fact}</p>
                <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-200/80">
                  <strong className="text-slate-700">Source:</strong> {item.source}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
