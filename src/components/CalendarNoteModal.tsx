import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarNoteKind,
  CalendarNoteRecord,
  CalendarNoteScopeType,
  Municipality,
} from '../types';
import {
  formatCalendarNoteDateLabel,
  formatCalendarNoteScopeLabel,
} from '../utils/calendarOpsUtils';
import {
  AlertTriangle,
  Calendar,
  CalendarOff,
  Check,
  Clock,
  Loader2,
  MapPin,
  Megaphone,
  Trash2,
  X,
} from 'lucide-react';

interface CalendarNoteModalProps {
  isOpen: boolean;
  initialDate: string;
  editingNote: CalendarNoteRecord | null;
  canEdit: boolean;
  canCreateOfficialActivities: boolean;
  isManagerOrAdmin: boolean;
  isSupervisorOnly: boolean;
  municipalities: Municipality[];
  allowedDistricts: string[];
  allowedMunicipalities: Municipality[];
  defaultMunicipalityId?: string;
  onSave: (input: {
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
  onDelete?: (noteId: string) => Promise<{ success: boolean; error?: string }>;
  onClose: () => void;
}

type DurationMode = 'single' | 'range' | 'whole_month';

export const CalendarNoteModal: React.FC<CalendarNoteModalProps> = ({
  isOpen,
  initialDate,
  editingNote,
  canEdit,
  canCreateOfficialActivities,
  isManagerOrAdmin,
  isSupervisorOnly,
  municipalities,
  allowedDistricts,
  allowedMunicipalities,
  defaultMunicipalityId,
  onSave,
  onDelete,
  onClose,
}) => {
  const [kind, setKind] = useState<CalendarNoteKind>('lgu_no_work');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [durationMode, setDurationMode] = useState<DurationMode>('single');
  const [startDate, setStartDate] = useState(initialDate);
  const [endDate, setEndDate] = useState(initialDate);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('12:00');
  const [venue, setVenue] = useState('');
  const [scopeType, setScopeType] = useState<CalendarNoteScopeType>('municipalities');
  const [selectedDistricts, setSelectedDistricts] = useState<string[]>([]);
  const [selectedMuniIds, setSelectedMuniIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setConfirmDelete(false);

    if (editingNote) {
      setKind(editingNote.kind);
      setTitle(editingNote.title);
      setDescription(editingNote.description || '');
      setStartDate(editingNote.startDate);
      setEndDate(editingNote.endDate || editingNote.startDate);
      setDurationMode(
        editingNote.isWholeMonth
          ? 'whole_month'
          : editingNote.endDate && editingNote.endDate > editingNote.startDate
          ? 'range'
          : 'single'
      );
      setStartTime(editingNote.startTime || '09:00');
      setEndTime(editingNote.endTime || '12:00');
      setVenue(editingNote.venue || '');
      setScopeType(editingNote.scopeType);
      setSelectedDistricts(editingNote.targetDistricts || []);
      setSelectedMuniIds(editingNote.targetMunicipalityIds || []);
      return;
    }

    // Creating a new entry
    setKind(canCreateOfficialActivities ? 'lgu_no_work' : 'lgu_no_work');
    setTitle('');
    setDescription('');
    setDurationMode('single');
    setStartDate(initialDate);
    setEndDate(initialDate);
    setStartTime('09:00');
    setEndTime('12:00');
    setVenue('');

    if (isManagerOrAdmin) {
      if (defaultMunicipalityId && defaultMunicipalityId !== 'all') {
        setScopeType('municipalities');
        setSelectedMuniIds([defaultMunicipalityId]);
        setSelectedDistricts([]);
      } else {
        setScopeType('all');
        setSelectedDistricts([]);
        setSelectedMuniIds([]);
      }
    } else if (isSupervisorOnly) {
      setScopeType('districts');
      setSelectedDistricts(allowedDistricts.slice(0, 1));
      setSelectedMuniIds([]);
    } else {
      setScopeType('municipalities');
      const preferred =
        defaultMunicipalityId &&
        allowedMunicipalities.some((m) => m.id === defaultMunicipalityId)
          ? [defaultMunicipalityId]
          : allowedMunicipalities.slice(0, 1).map((m) => m.id);
      setSelectedMuniIds(preferred);
      setSelectedDistricts([]);
    }
  }, [
    isOpen,
    editingNote,
    initialDate,
    canCreateOfficialActivities,
    isManagerOrAdmin,
    isSupervisorOnly,
    allowedDistricts,
    allowedMunicipalities,
    defaultMunicipalityId,
  ]);

  const groupedAllowedMunis = useMemo(() => {
    const map = new Map<string, Municipality[]>();
    for (const m of allowedMunicipalities) {
      const dist = m.district || 'Province';
      const arr = map.get(dist) || [];
      arr.push(m);
      map.set(dist, arr);
    }
    return Array.from(map.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], undefined, { numeric: true })
    );
  }, [allowedMunicipalities]);

  if (!isOpen) return null;

  const isReadOnly = Boolean(editingNote && !canEdit);

  const toggleDistrict = (dist: string) => {
    setSelectedDistricts((prev) =>
      prev.includes(dist) ? prev.filter((d) => d !== dist) : [...prev, dist]
    );
  };

  const toggleMuni = (id: string) => {
    setSelectedMuniIds((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    setError(null);
    setSaving(true);
    try {
      const res = await onSave({
        id: editingNote?.id,
        kind: canCreateOfficialActivities ? kind : 'lgu_no_work',
        title,
        description,
        startDate,
        endDate: durationMode === 'range' ? endDate : startDate,
        isWholeMonth: durationMode === 'whole_month',
        startTime: kind === 'official_activity' ? startTime : undefined,
        endTime: kind === 'official_activity' ? endTime : undefined,
        venue: kind === 'official_activity' ? venue : undefined,
        scopeType,
        targetDistricts: selectedDistricts,
        targetMunicipalityIds: selectedMuniIds,
      });
      if (!res.success) {
        setError(res.error || 'Could not save calendar note.');
      } else {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingNote || !onDelete) return;
    setError(null);
    setSaving(true);
    try {
      const res = await onDelete(editingNote.id);
      if (!res.success) {
        setError(res.error || 'Could not delete calendar note.');
      } else {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full overflow-hidden max-h-[92vh] flex flex-col shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-start justify-between gap-3 ${
            (editingNote ? editingNote.kind : kind) === 'lgu_no_work'
              ? 'bg-rose-50/70 border-rose-200'
              : 'bg-indigo-50/70 border-indigo-200'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                (editingNote ? editingNote.kind : kind) === 'lgu_no_work'
                  ? 'bg-rose-600 text-white'
                  : 'bg-indigo-600 text-white'
              }`}
            >
              {(editingNote ? editingNote.kind : kind) === 'lgu_no_work' ? (
                <CalendarOff className="w-4 h-4" />
              ) : (
                <Megaphone className="w-4 h-4" />
              )}
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 leading-tight">
                {isReadOnly
                  ? editingNote?.kind === 'lgu_no_work'
                    ? 'LGU Holiday / No-Work Advisory'
                    : 'Official Calendar Activity'
                  : editingNote
                  ? 'Edit Calendar Note / Activity'
                  : canCreateOfficialActivities
                  ? 'Add Calendar Note or Activity'
                  : 'Mark LGU Holiday / No-Work Note'}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {isReadOnly
                  ? `Posted by ${editingNote?.createdByName || 'Staff'}`
                  : canCreateOfficialActivities
                  ? 'Choose target municipalities or districts so encoders and assistants see this on their calendar.'
                  : 'Mark local holidays or no-work dates so your Assistant Encoder knows which dates are open.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/80 cursor-pointer shrink-0"
            aria-label="Close calendar note modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Read-Only Inspector Mode */}
        {isReadOnly && editingNote ? (
          <div className="p-5 space-y-4 overflow-y-auto text-sm text-slate-700">
            <div>
              <div className="text-xs font-semibold text-slate-500">Title</div>
              <div className="text-base font-bold text-slate-900 mt-0.5">
                {editingNote.title}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <div>
                <div className="text-slate-500 font-medium">Effective Date(s)</div>
                <div className="font-semibold text-slate-900 mt-0.5 font-mono-tabular">
                  {formatCalendarNoteDateLabel(editingNote)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 font-medium">Applies To</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {formatCalendarNoteScopeLabel(editingNote, municipalities)}
                </div>
              </div>
              {editingNote.kind === 'official_activity' &&
                (editingNote.startTime || editingNote.endTime) && (
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <Clock className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span className="font-mono-tabular font-semibold">
                      {editingNote.startTime || '08:00'}
                      {editingNote.endTime ? ` – ${editingNote.endTime}` : ''}
                    </span>
                  </div>
                )}
              {editingNote.kind === 'official_activity' && editingNote.venue && (
                <div className="flex items-center gap-1.5 text-slate-700">
                  <MapPin className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span className="font-medium">{editingNote.venue}</span>
                </div>
              )}
            </div>

            {editingNote.description && (
              <div className="bg-white border border-slate-200 rounded-xl p-3.5 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                {editingNote.description}
              </div>
            )}

            {editingNote.kind === 'lgu_no_work' && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>
                  This date is marked as <strong>No Work / LGU Holiday</strong>. Please select another
                  available date when proposing a regular PMOC session unless specially authorized.
                </span>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          /* Editable Form */
          <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Category Switcher (Managers/Supervisors choose between No-Work & Official Activity) */}
            {canCreateOfficialActivities && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Calendar Entry Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setKind('lgu_no_work')}
                    className={`px-3 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                      kind === 'lgu_no_work'
                        ? 'bg-rose-50 border-rose-400 text-rose-950 ring-1 ring-rose-300'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <CalendarOff className="w-3.5 h-3.5 text-rose-600" />
                      LGU Holiday / No Work
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      Warns staff when plotting PMOC
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setKind('official_activity')}
                    className={`px-3 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                      kind === 'official_activity'
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-950 ring-1 ring-indigo-300'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Megaphone className="w-3.5 h-3.5 text-indigo-600" />
                      Official Activity / Event
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      Meetings, reviews & advisories
                    </div>
                  </button>
                </div>
              </div>
            )}

            {/* Title */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {kind === 'lgu_no_work'
                  ? 'Holiday / No-Work Reason *'
                  : 'Activity / Schedule Title *'}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  kind === 'lgu_no_work'
                    ? 'e.g., Municipal Fiesta — No Work, Special LGU Holiday, Office Closed'
                    : 'e.g., District 2 PMOC Quarterly Review, Provincial Counselors Meeting'
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Duration Mode & Dates */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-slate-700">
                Date Coverage
              </label>
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg gap-1">
                {(
                  [
                    { id: 'single', label: 'Single Date' },
                    { id: 'range', label: 'Date Range' },
                    { id: 'whole_month', label: 'Whole Month' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setDurationMode(mode.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                      durationMode === mode.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {durationMode === 'whole_month'
                      ? 'Any Date in Target Month *'
                      : durationMode === 'range'
                      ? 'Start Date *'
                      : 'Date *'}
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (durationMode === 'single' || endDate < e.target.value) {
                        setEndDate(e.target.value);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                {durationMode === 'range' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      End Date *
                    </label>
                    <input
                      type="date"
                      required
                      min={startDate}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                    />
                  </div>
                )}
                {durationMode === 'whole_month' && (
                  <div className="flex items-end">
                    <div className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Applies across the entire selected month</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Optional Time & Venue for Official Activities */}
            {kind === 'official_activity' && canCreateOfficialActivities && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Start Time
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    End Time
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Venue (Optional)
                  </label>
                  <input
                    type="text"
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="e.g., Provincial Capitol"
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            )}

            {/* Target Scope Picker */}
            <div className="space-y-2.5 pt-1 border-t border-slate-100">
              <label className="block text-xs font-semibold text-slate-700">
                Show on Calendar For
              </label>

              {isManagerOrAdmin || isSupervisorOnly ? (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isManagerOrAdmin && (
                      <button
                        type="button"
                        onClick={() => setScopeType('all')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                          scopeType === 'all'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                        }`}
                      >
                        All Municipalities (Province)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setScopeType('districts');
                        if (selectedDistricts.length === 0 && allowedDistricts.length > 0) {
                          setSelectedDistricts([allowedDistricts[0]]);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                        scopeType === 'districts'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {isSupervisorOnly ? 'Entire District' : 'Choose District(s)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setScopeType('municipalities')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                        scopeType === 'municipalities'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      Specific Municipality(ies)
                    </button>
                  </div>

                  {scopeType === 'districts' && (
                    <div className="flex flex-wrap gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      {allowedDistricts.map((dist) => {
                        const checked = selectedDistricts.includes(dist);
                        return (
                          <button
                            key={dist}
                            type="button"
                            onClick={() => toggleDistrict(dist)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer transition ${
                              checked
                                ? 'bg-sky-900 text-white border-sky-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                            {dist}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {scopeType === 'municipalities' && (
                    <div className="max-h-44 overflow-y-auto p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      {groupedAllowedMunis.map(([dist, list]) => (
                        <div key={dist}>
                          <div className="text-[11px] font-bold text-slate-500 mb-1.5">
                            {dist}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {list.map((m) => {
                              const checked = selectedMuniIds.includes(m.id);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => toggleMuni(m.id)}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border inline-flex items-center gap-1 cursor-pointer transition ${
                                    checked
                                      ? 'bg-sky-900 text-white border-sky-900'
                                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3" />}
                                  {m.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                /* Municipal Encoder — scoped to their assigned municipality(ies) */
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  {allowedMunicipalities.length <= 1 ? (
                    <div className="text-xs text-slate-700">
                      Applies to your assigned municipality:{' '}
                      <strong className="text-slate-900">
                        {allowedMunicipalities[0]?.name || 'Assigned LGU'}
                      </strong>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {allowedMunicipalities.map((m) => {
                        const checked = selectedMuniIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => toggleMuni(m.id)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium border inline-flex items-center gap-1 cursor-pointer transition ${
                              checked
                                ? 'bg-sky-900 text-white border-sky-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                            {m.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Additional Note */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Special Instructions / Remarks (Optional)
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  kind === 'lgu_no_work'
                    ? 'e.g., Executive Order No. 12 — Local Holiday. Please schedule PMOC batches on the following week.'
                    : 'e.g., All Municipal Encoders and Lead Counselors are requested to attend.'
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Footer Actions */}
            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                {editingNote && onDelete && (
                  <>
                    {!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Note
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleDelete}
                          className="px-3 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={`px-4 py-2 text-xs font-semibold text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                    kind === 'lgu_no_work'
                      ? 'bg-rose-700 hover:bg-rose-800'
                      : 'bg-indigo-700 hover:bg-indigo-800'
                  }`}
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingNote ? 'Save Changes' : 'Post to Calendar'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
