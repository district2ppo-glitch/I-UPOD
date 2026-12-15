import React, { useMemo, useState } from 'react';
import { ILOILO_MUNICIPALITY_CATALOG } from '../data/iloiloPresets';
import {
  CALENDAR_DATA_SOURCES,
  CalendarLoveFact,
  formatIsoDateLocal,
  getFactsForDateAndMunicipality,
  getGeneralFactCountForDate,
  getMunicipalFactsForDate,
  getMunicipalFactsInMonth,
} from '../data/pmocCalendarFacts';
import {
  BookOpen,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Shuffle,
  Sparkles,
  Star,
} from 'lucide-react';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const BADGE_STYLE_BY_CAT: Record<CalendarLoveFact['category'], string> = {
  'Municipal Celebration': 'bg-amber-50 text-amber-900 border-amber-300',
  'Philippine Law': 'bg-sky-50 text-sky-800 border-sky-200',
  'Filipino Love Story': 'bg-rose-50 text-rose-800 border-rose-200',
  'Philippine Heritage': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Marriage Statistics': 'bg-teal-50 text-teal-800 border-teal-200',
  'PMOC Counseling': 'bg-indigo-50 text-indigo-800 border-indigo-200',
};

export const SuperAdminAlmanacTab: React.FC = () => {
  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => formatIsoDateLocal(today), [today]);

  const [viewMonth, setViewMonth] = useState<Date>(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [selectedIso, setSelectedIso] = useState<string>(todayIso);
  const [selectedMunicipality, setSelectedMunicipality] = useState<string>('all');
  const [reshuffleSalt, setReshuffleSalt] = useState<number>(0);

  const sortedMunicipalityNames = useMemo(
    () =>
      [...ILOILO_MUNICIPALITY_CATALOG]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((m) => m.name),
    []
  );

  const selectedDateObj = useMemo(() => {
    const [y, m, d] = selectedIso.split('-').map(Number);
    if (!y || !m || !d) return today;
    return new Date(y, m - 1, d);
  }, [selectedIso, today]);

  const calendarCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{
      iso: string;
      day: number;
      dateObj: Date;
      muniCount: number;
      totalCount: number;
    } | null> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push(null);
    }

    const muniFilter = selectedMunicipality === 'all' ? null : selectedMunicipality;
    for (let d = 1; d <= daysInMonth; d++) {
      const dateObj = new Date(year, month, d);
      const muniCount = getMunicipalFactsForDate(dateObj, muniFilter).length;
      const genCount = getGeneralFactCountForDate(dateObj);
      cells.push({
        iso: formatIsoDateLocal(dateObj),
        day: d,
        dateObj,
        muniCount,
        totalCount: muniCount + genCount,
      });
    }
    return cells;
  }, [viewMonth, selectedMunicipality]);

  const activeMunicipalityLabel =
    selectedMunicipality === 'all' ? null : selectedMunicipality;

  // Priority municipal facts first, followed by per-municipality randomized general facts on that date
  const factsForClickedDate = useMemo(
    () =>
      getFactsForDateAndMunicipality(selectedDateObj, {
        municipalityName: activeMunicipalityLabel,
        mode: 'priority_all',
        salt: reshuffleSalt,
      }),
    [selectedDateObj, activeMunicipalityLabel, reshuffleSalt]
  );

  const monthMunicipalHighlights = useMemo(
    () =>
      getMunicipalFactsInMonth(
        viewMonth.getMonth() + 1,
        activeMunicipalityLabel
      ),
    [viewMonth, activeMunicipalityLabel]
  );

  const monthTitle = viewMonth.toLocaleDateString('en-PH', {
    month: 'long',
    year: 'numeric',
  });

  const selectedDatePretty = selectedDateObj.toLocaleDateString('en-PH', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const hasMunicipalPriorityOnSelected = factsForClickedDate.some(
    (f) => f.isMunicipalPriority
  );

  return (
    <div className="space-y-6">
      {/* Header & Municipality Selector */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-sky-700" />
            <span>Facts & Almanac (366-Day & 43 Iloilo Municipalities)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Inspect every calendar date and municipality. Municipal celebrations appear as priority facts exclusive to that municipality on login and dashboard views, while multi-fact dates appear in randomized order per LGU.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <MapPin className="w-4 h-4 text-sky-700 shrink-0" />
            <select
              value={selectedMunicipality}
              onChange={(e) => {
                setSelectedMunicipality(e.target.value);
                setReshuffleSalt(0);
              }}
              aria-label="Choose Municipality for Almanac"
              className="text-xs font-semibold bg-transparent text-slate-900 focus:outline-none cursor-pointer"
            >
              <option value="all">All Municipalities (Province-Wide)</option>
              {sortedMunicipalityNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              setViewMonth(new Date(today.getFullYear(), today.getMonth(), 1));
              setSelectedIso(todayIso);
            }}
            className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            Jump to Today
          </button>
        </div>
      </div>

      {/* Main Split: Month Calendar + Selected Date Facts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Month Calendar */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() =>
                setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
              }
              aria-label="Previous month"
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <CalendarIcon className="w-4 h-4 text-sky-700" />
              <span>{monthTitle}</span>
            </h2>
            <button
              type="button"
              onClick={() =>
                setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
              }
              aria-label="Next month"
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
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

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell) return <div key={`blank-${idx}`} className="h-12" />;
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedIso;
              const hasMuni = cell.muniCount > 0;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedIso(cell.iso)}
                  className={`h-12 rounded-xl border text-xs font-mono-tabular flex flex-col items-center justify-center transition cursor-pointer relative ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 font-bold shadow-xs'
                      : hasMuni
                      ? 'bg-amber-50 text-amber-950 border-amber-300 font-bold hover:bg-amber-100'
                      : isToday
                      ? 'bg-sky-50 text-sky-900 border-sky-500 font-bold'
                      : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>{cell.day}</span>
                  <span
                    className={`text-[9px] leading-none mt-0.5 ${
                      isSelected
                        ? 'text-amber-300'
                        : hasMuni
                        ? 'text-amber-700 font-bold'
                        : 'text-slate-400'
                    }`}
                  >
                    {hasMuni
                      ? `${cell.muniCount} LGU`
                      : `${cell.totalCount}f`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Calendar Legend */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200 text-[11px] text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-100 border border-amber-400 inline-block" />
              <span>Municipal Fiesta / Foundation</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-sky-100 border border-sky-500 inline-block" />
              <span>Today</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-900 inline-block" />
              <span>Selected Date</span>
            </span>
          </div>

          {/* Month Municipal Highlights */}
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <p className="text-xs font-bold text-slate-800">
              Municipal Celebrations in {viewMonth.toLocaleDateString('en-PH', { month: 'long' })} ({monthMunicipalHighlights.length})
            </p>
            {monthMunicipalHighlights.length === 0 ? (
              <p className="text-xs text-slate-500">
                No municipal fiesta or foundation day recorded in this month for {selectedMunicipality === 'all' ? 'Iloilo' : selectedMunicipality}. General daily facts still appear every day.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                {monthMunicipalHighlights.map((m) => {
                  const targetIso = `${viewMonth.getFullYear()}-${m.mmdd}`;
                  const active = selectedIso === targetIso;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedIso(targetIso);
                        setSelectedMunicipality(m.municipalityName);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-amber-50/70 text-amber-950 border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      {m.mmdd} · {m.municipalityName} ({m.kind})
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Facts Available on Clicked Date */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <p className="text-[11px] font-semibold text-sky-700">
                {activeMunicipalityLabel
                  ? `Municipality View · ${activeMunicipalityLabel}`
                  : 'Province-Wide View · All 43 LGUs'}
              </p>
              <h2 className="text-base font-bold text-slate-900 mt-0.5">
                {selectedDatePretty} ({factsForClickedDate.length}{' '}
                {factsForClickedDate.length === 1 ? 'fact' : 'facts'})
              </h2>
            </div>

            {factsForClickedDate.length > 1 && (
              <button
                type="button"
                onClick={() => setReshuffleSalt((s) => s + 1)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Preview Alternate Order</span>
              </button>
            )}
          </div>

          {hasMunicipalPriorityOnSelected && activeMunicipalityLabel && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
              <Star className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>{activeMunicipalityLabel} Priority Rule Active:</strong> On this date, {activeMunicipalityLabel}’s municipal celebration fact displays exclusively in place of general facts on the {activeMunicipalityLabel} dashboard and login marquee.
              </span>
            </div>
          )}

          <div className="space-y-3">
            {factsForClickedDate.map((item, idx) => (
              <div
                key={item.id}
                className={`p-4 rounded-xl border space-y-2 ${
                  item.isMunicipalPriority
                    ? 'bg-amber-50/70 border-amber-300'
                    : 'bg-slate-50/70 border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {item.isMunicipalPriority ? (
                      <Star className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                    )}
                    <h3 className="text-sm font-bold text-slate-900">
                      {idx === 0 && item.isMunicipalPriority ? 'Priority · ' : ''}
                      {item.title}
                    </h3>
                  </div>

                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                      BADGE_STYLE_BY_CAT[item.category]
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

          <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-500 space-y-1">
            <p className="font-semibold text-slate-700">Stored Almanac Repositories:</p>
            <p>{CALENDAR_DATA_SOURCES.join(' · ')}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
