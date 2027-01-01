import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarNoteKind,
  CalendarNoteRecord,
  CalendarNoteScopeType,
  Municipality,
  UserRole,
} from '../types';
import {
  formatCalendarNoteDateLabel,
  formatCalendarNoteScopeLabel,
  getCalendarNoteMeta,
  isCalendarEventScheduleKind,
  isDistrictOnlyCalendarKind,
} from '../utils/calendarOpsUtils';
import { DateInputMmDdYyyy } from './DateInputMmDdYyyy';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CalendarOff,
  Check,
  CheckSquare,
  Clock,
  Globe2,
  GraduationCap,
  Loader2,
  MapPin,
  Megaphone,
  Pencil,
  Sparkles,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';

interface CalendarNoteModalProps {
  isOpen: boolean;
  initialDate: string;
  initialKind?: CalendarNoteKind;
  editingNote: CalendarNoteRecord | null;
  canEdit: boolean;
  canCreateOfficialActivities: boolean;
  isSuperAdmin?: boolean;
  isManagerOrAdmin: boolean;
  isSupervisorOnly: boolean;
  currentUserId?: string;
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
  onToggleAttendance?: (
    noteId: string,
    attending: boolean
  ) => Promise<{ success: boolean; error?: string }>;
  onClose: () => void;
}

type DurationMode = 'single' | 'range' | 'whole_month';

const ROLE_DISPLAY_LABEL: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  province_manager: 'Province Manager',
  district_supervisor: 'District Supervisor',
  municipal_encoder: 'Encoder',
  municipal_assistant: 'Assistant Encoder',
};

function renderKindIcon(kind: CalendarNoteKind, className = 'w-4 h-4') {
  switch (kind) {
    case 'lgu_no_work':
      return <CalendarOff className={className} />;
    case 'district_meeting':
      return <Users className={className} />;
    case 'general_conference':
      return <Globe2 className={className} />;
    case 'rp_lecture':
      return <BookOpen className={className} />;
    case 'ahyd_lecture':
      return <GraduationCap className={className} />;
    case 'other_event':
      return <Sparkles className={className} />;
    default:
      return <Megaphone className={className} />;
  }
}

function formatTime12h(hhmm?: string): string {
  if (!hhmm) return '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export const CalendarNoteModal: React.FC<CalendarNoteModalProps> = ({
  isOpen,
  initialDate,
  initialKind,
  editingNote,
  canEdit,
  canCreateOfficialActivities,
  isSuperAdmin = false,
  isManagerOrAdmin,
  isSupervisorOnly,
  currentUserId,
  municipalities,
  allowedDistricts,
  allowedMunicipalities,
  defaultMunicipalityId,
  onSave,
  onDelete,
  onToggleAttendance,
  onClose,
}) => {
  const [mode, setMode] = useState<'inspect' | 'edit'>('edit');
  const [kind, setKind] = useState<CalendarNoteKind>('rp_lecture');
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
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEncoderOnly = !isManagerOrAdmin && !isSupervisorOnly;

  // Encoder's own districts derived from their assigned municipality(ies)
  const encoderDistricts = useMemo(() => {
    const set = new Set<string>();
    for (const m of allowedMunicipalities) {
      if (m.district) set.add(m.district);
    }
    return Array.from(set);
  }, [allowedMunicipalities]);

  const effectiveDistrictOptions = useMemo(() => {
    if (allowedDistricts.length > 0) return allowedDistricts;
    return encoderDistricts;
  }, [allowedDistricts, encoderDistricts]);

  // Creatable kinds by role:
  // - Super Admin: all 5 event types + LGU No-Work
  // - Province Manager & District Supervisor: District Meeting, General Conference, Other Events, LGU No-Work (NO RP/AHYD — those are municipal-encoder events)
  // - Municipal Encoders: RP Lecture, AHYD Lecture, Other Events (Municipal), LGU No-Work
  const creatableKinds: CalendarNoteKind[] = useMemo(() => {
    if (isSuperAdmin) {
      return [
        'district_meeting',
        'general_conference',
        'rp_lecture',
        'ahyd_lecture',
        'other_event',
        'lgu_no_work',
      ];
    }
    if (isManagerOrAdmin || isSupervisorOnly || canCreateOfficialActivities) {
      return [
        'district_meeting',
        'general_conference',
        'other_event',
        'lgu_no_work',
      ];
    }
    return ['rp_lecture', 'ahyd_lecture', 'other_event', 'lgu_no_work'];
  }, [isSuperAdmin, isManagerOrAdmin, isSupervisorOnly, canCreateOfficialActivities]);

  // Reset form/view state whenever modal opens for a new target
  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setConfirmDelete(false);

    if (editingNote) {
      // Open existing records in the clean Inspect & RSVP view first so staff can immediately check "I will attend / assist"
      setMode('inspect');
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
    setMode('edit');
    const defaultKind: CalendarNoteKind =
      initialKind && creatableKinds.includes(initialKind)
        ? initialKind
        : canCreateOfficialActivities
        ? 'district_meeting'
        : 'rp_lecture';
    setKind(defaultKind);
    setTitle('');
    setDescription('');
    setDurationMode('single');
    setStartDate(initialDate);
    setEndDate(initialDate);
    setStartTime('09:00');
    setEndTime('12:00');
    setVenue('');

    const isDistOnly = isDistrictOnlyCalendarKind(defaultKind);
    if (isDistOnly) {
      setScopeType('districts');
      setSelectedDistricts(effectiveDistrictOptions.slice(0, 1));
      setSelectedMuniIds([]);
    } else if (isManagerOrAdmin) {
      if (defaultMunicipalityId && defaultMunicipalityId !== 'all') {
        setScopeType('municipalities');
        setSelectedMuniIds([defaultMunicipalityId]);
        setSelectedDistricts([]);
      } else {
        setScopeType('districts');
        setSelectedDistricts(effectiveDistrictOptions.slice(0, 1));
        setSelectedMuniIds([]);
      }
    } else if (isSupervisorOnly) {
      setScopeType('districts');
      setSelectedDistricts(effectiveDistrictOptions.slice(0, 1));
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
    editingNote?.id,
    initialDate,
    initialKind,
    canCreateOfficialActivities,
    creatableKinds,
    isManagerOrAdmin,
    isSupervisorOnly,
    effectiveDistrictOptions,
    allowedMunicipalities,
    defaultMunicipalityId,
  ]);

  // Adjust scope automatically whenever the user switches category in edit mode
  const handleSelectKind = (nextKind: CalendarNoteKind) => {
    setKind(nextKind);
    setError(null);
    if (isDistrictOnlyCalendarKind(nextKind)) {
      setScopeType('districts');
      if (selectedDistricts.length === 0 && effectiveDistrictOptions.length > 0) {
        setSelectedDistricts([effectiveDistrictOptions[0]]);
      }
      setSelectedMuniIds([]);
    } else if (isEncoderOnly) {
      setScopeType('municipalities');
      if (selectedMuniIds.length === 0 && allowedMunicipalities.length > 0) {
        const preferred =
          defaultMunicipalityId &&
          allowedMunicipalities.some((m) => m.id === defaultMunicipalityId)
            ? [defaultMunicipalityId]
            : [allowedMunicipalities[0].id];
        setSelectedMuniIds(preferred);
      }
      setSelectedDistricts([]);
    } else if (scopeType === 'districts' && selectedDistricts.length === 0 && effectiveDistrictOptions.length > 0) {
      setSelectedDistricts([effectiveDistrictOptions[0]]);
    }
  };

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

  const activeKind: CalendarNoteKind =
    mode === 'inspect' && editingNote ? editingNote.kind : kind;
  const meta = getCalendarNoteMeta(activeKind);
  const isEventSchedule = isCalendarEventScheduleKind(activeKind);
  const isDistrictOnly = isDistrictOnlyCalendarKind(kind);

  const attendees = editingNote?.attendees || [];
  const isCurrentUserAttending = Boolean(
    currentUserId && attendees.some((a) => a.userId === currentUserId)
  );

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

  const handleToggleRsvp = async () => {
    if (!editingNote || !onToggleAttendance || rsvpBusy) return;
    setError(null);
    setRsvpBusy(true);
    try {
      const res = await onToggleAttendance(editingNote.id, !isCurrentUserAttending);
      if (!res.success) {
        setError(res.error || 'Could not update your attendance right now.');
      }
    } finally {
      setRsvpBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingNote && !canEdit) return;
    setError(null);
    setSaving(true);
    try {
      const eventSchedule = isCalendarEventScheduleKind(kind);
      const effectiveScopeType: CalendarNoteScopeType = isDistrictOnly
        ? 'districts'
        : isEncoderOnly
        ? 'municipalities'
        : scopeType;
      const effectiveDistricts =
        effectiveScopeType === 'districts'
          ? selectedDistricts.length > 0
            ? selectedDistricts
            : effectiveDistrictOptions.slice(0, 1)
          : [];
      const effectiveMuniIds =
        effectiveScopeType === 'municipalities'
          ? selectedMuniIds.length > 0
            ? selectedMuniIds
            : allowedMunicipalities.slice(0, 1).map((m) => m.id)
          : [];

      const res = await onSave({
        id: editingNote?.id,
        kind,
        title,
        description,
        startDate,
        endDate: durationMode === 'range' ? endDate : startDate,
        isWholeMonth: durationMode === 'whole_month',
        startTime: eventSchedule ? startTime : undefined,
        endTime: eventSchedule ? endTime : undefined,
        venue: eventSchedule ? venue : undefined,
        scopeType: effectiveScopeType,
        targetDistricts: effectiveDistricts,
        targetMunicipalityIds: effectiveMuniIds,
      });
      if (!res.success) {
        setError(res.error || 'Could not save calendar schedule.');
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
        setError(res.error || 'Could not delete calendar entry.');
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
        className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full overflow-hidden max-h-[92vh] flex flex-col shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-start justify-between gap-3 ${meta.headerBgClass}`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 shadow-2xs ${meta.iconBgClass}`}
            >
              {renderKindIcon(activeKind, 'w-4 h-4')}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold tracking-wide uppercase ${meta.tagClass}`}
                >
                  {meta.shortTag}
                </span>
                <h3 className="text-base font-bold text-slate-900 leading-tight">
                  {mode === 'inspect' && editingNote
                    ? meta.label
                    : editingNote
                    ? `Edit ${meta.label}`
                    : 'Schedule Event or Calendar Note'}
                </h3>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {mode === 'inspect' && editingNote
                  ? `Posted by ${editingNote.createdByName || 'Staff'} (${
                      ROLE_DISPLAY_LABEL[editingNote.createdByRole] || 'Staff'
                    })`
                  : 'Add District Meetings, General Conferences, RP / AHYD Lectures, Other Events, or LGU No-Work notices.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/80 cursor-pointer shrink-0"
            aria-label="Close calendar event modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* INSPECT & RSVP DRAWER VIEW */}
        {mode === 'inspect' && editingNote ? (
          <div className="p-5 space-y-4 overflow-y-auto text-sm text-slate-700">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {meta.label}
              </div>
              <div className="text-lg font-bold text-slate-950 mt-0.5 leading-snug">
                {editingNote.title}
              </div>
            </div>

            {/* Key Schedule Metadata Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <div>
                <div className="text-slate-500 font-medium">Date</div>
                <div className="font-semibold text-slate-900 mt-0.5 font-mono-tabular">
                  {formatCalendarNoteDateLabel(editingNote)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 font-medium">Scope / Audience</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {formatCalendarNoteScopeLabel(editingNote, municipalities)}
                </div>
              </div>
              {isEventSchedule && (editingNote.startTime || editingNote.endTime) && (
                <div className="flex items-start gap-1.5 text-slate-800">
                  <Clock className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${meta.textAccentClass}`} />
                  <div>
                    <div className="text-slate-500 font-medium">Time</div>
                    <div className="font-mono-tabular font-semibold">
                      {formatTime12h(editingNote.startTime || '08:00')}
                      {editingNote.endTime ? ` – ${formatTime12h(editingNote.endTime)}` : ''}
                    </div>
                  </div>
                </div>
              )}
              {isEventSchedule && editingNote.venue && (
                <div className="flex items-start gap-1.5 text-slate-800">
                  <MapPin className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${meta.textAccentClass}`} />
                  <div>
                    <div className="text-slate-500 font-medium">Place / Venue</div>
                    <div className="font-semibold text-slate-900">{editingNote.venue}</div>
                  </div>
                </div>
              )}
            </div>

            {/* Notes */}
            {editingNote.description && (
              <div className="space-y-1">
                <div className="text-xs font-bold text-slate-600">Notes &amp; Details</div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {editingNote.description}
                </div>
              </div>
            )}

            {/* Interactive "I will attend / assist" RSVP Section (All Scheduled Event Types) */}
            {isEventSchedule && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Staff Attendance &amp; Assistance RSVP
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Let your District &amp; Provincial team know you will join or help facilitate.
                    </div>
                  </div>

                  {onToggleAttendance && currentUserId && (
                    <button
                      type="button"
                      disabled={rsvpBusy}
                      onClick={handleToggleRsvp}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition shrink-0 disabled:opacity-60 ${
                        isCurrentUserAttending
                          ? 'bg-emerald-700 border-emerald-700 text-white shadow-xs hover:bg-emerald-800'
                          : 'bg-white border-slate-300 text-slate-800 hover:border-emerald-500 hover:text-emerald-800'
                      }`}
                    >
                      {rsvpBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isCurrentUserAttending ? (
                        <CheckSquare className="w-4 h-4" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400" />
                      )}
                      <span>I will attend / assist</span>
                    </button>
                  )}
                </div>

                {/* Live Attendee Roster */}
                <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-emerald-700" />
                      <span>
                        Confirmed Attending / Assisting ({attendees.length})
                      </span>
                    </span>
                  </div>

                  {attendees.length === 0 ? (
                    <p className="text-xs text-slate-500 italic">
                      No staff confirmed yet — check &ldquo;I will attend / assist&rdquo; above to add your name.
                    </p>
                  ) : (
                    <div className="max-h-44 overflow-y-auto divide-y divide-slate-200/70 rounded-lg border border-slate-200 bg-white">
                      {attendees.map((att) => {
                        const isMe = att.userId === currentUserId;
                        const locLabel = att.municipalityName || att.district || 'Provincial Office';
                        return (
                          <div
                            key={att.userId}
                            className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                              isMe ? 'bg-emerald-50/50' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                                <span>{att.userName}</span>
                                {isMe && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9.5px] font-extrabold">
                                    You
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {ROLE_DISPLAY_LABEL[att.role] || att.role} · {locLabel}
                              </div>
                            </div>
                            <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                              {formatDateMmDdYyyy(att.respondedAt)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {editingNote.kind === 'lgu_no_work' && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>
                  This date is marked as <strong>No Work / LGU Holiday</strong>. Please select
                  another available date when proposing a regular PMOC session unless specially
                  authorized.
                </span>
              </div>
            )}

            {/* Inspect Footer */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                {canEdit && onDelete && (
                  <>
                    {!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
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
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      setError(null);
                      setMode('edit');
                    }}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Schedule</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* CREATE / EDIT SCHEDULE FORM */
          <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Category Selector Grid */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Schedule / Activity Type
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {creatableKinds.map((k) => {
                  const km = getCalendarNoteMeta(k);
                  const active = kind === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => handleSelectKind(k)}
                      className={`px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                        active
                          ? `${km.pillClass} ring-2 ring-offset-1 ring-slate-900/20 shadow-2xs`
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <span
                          className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${km.iconBgClass}`}
                        >
                          {renderKindIcon(k, 'w-3 h-3')}
                        </span>
                        <span className="truncate">{km.label}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-1 leading-tight line-clamp-1">
                        {km.districtOnly ? 'District level' : km.description}
                      </div>
                    </button>
                  );
                })}
              </div>
              {isEncoderOnly && (
                <p className="text-[10.5px] text-slate-500 mt-1.5">
                  RP &amp; AHYD Lectures automatically appear across your entire District. District
                  Meetings &amp; General Conferences are scheduled by Supervisors, Managers, or
                  Super Admins.
                </p>
              )}
              {isSupervisorOnly && (
                <p className="text-[10.5px] text-slate-500 mt-1.5">
                  RP &amp; AHYD Lectures are municipal events plotted by Municipal Encoders and
                  appear automatically on your District calendar for viewing and RSVP.
                </p>
              )}
            </div>

            {/* Title */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {kind === 'lgu_no_work' ? 'Holiday / No-Work Reason *' : `${meta.label} Title *`}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={meta.titlePlaceholder}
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
                    { id: 'range', label: 'Multi-Day Range' },
                    ...(kind === 'lgu_no_work'
                      ? ([{ id: 'whole_month', label: 'Whole Month' }] as const)
                      : []),
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setDurationMode(m.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                      durationMode === m.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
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
                  <DateInputMmDdYyyy
                    required
                    value={startDate}
                    onChange={(val) => {
                      setStartDate(val);
                      if (durationMode === 'single' || endDate < val) {
                        setEndDate(val);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-tabular"
                  />
                </div>
                {durationMode === 'range' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      End Date *
                    </label>
                    <DateInputMmDdYyyy
                      required
                      min={startDate}
                      value={endDate}
                      onChange={setEndDate}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-tabular"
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

            {/* Time & Place / Venue (For all 5 Event Types) */}
            {isCalendarEventScheduleKind(kind) && (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-3">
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
                <div className="sm:col-span-3">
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
                <div className="sm:col-span-6">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Place / Venue
                  </label>
                  <input
                    type="text"
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="e.g., Municipal Covered Gym, District Hub, Capitol"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            )}

            {/* Target Scope Picker (Enforces District-Only vs Municipal/District/Province rules) */}
            <div className="space-y-2.5 pt-1 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Show on Calendar For
                </label>
                {isDistrictOnly && (
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700">
                    District Level Only
                  </span>
                )}
              </div>

              {isDistrictOnly ? (
                /* District Meeting, RP Lecture, AHYD Lecture -> strictly District level */
                effectiveDistrictOptions.length <= 1 ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                    Visible to all municipalities in:{' '}
                    <strong className="text-slate-900">
                      {effectiveDistrictOptions[0] || 'Your Congressional District'}
                    </strong>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    {effectiveDistrictOptions.map((dist) => {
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
                )
              ) : isManagerOrAdmin || isSupervisorOnly ? (
                /* General Conference, Other Events, LGU No-Work (Supervisors / Managers / Admins) */
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setScopeType('municipalities')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                        scopeType === 'municipalities'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      Municipal Level
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setScopeType('districts');
                        if (selectedDistricts.length === 0 && effectiveDistrictOptions.length > 0) {
                          setSelectedDistricts([effectiveDistrictOptions[0]]);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                        scopeType === 'districts'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {isSupervisorOnly ? 'Entire District' : 'District Level'}
                    </button>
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
                        Province-Wide (All Districts)
                      </button>
                    )}
                  </div>

                  {scopeType === 'districts' && (
                    <div className="flex flex-wrap gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      {effectiveDistrictOptions.map((dist) => {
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
                          <div className="text-[11px] font-bold text-slate-500 mb-1.5">{dist}</div>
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
                /* Municipal Encoder — Other Events & LGU No-Work strictly scoped to assigned municipality */
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  {allowedMunicipalities.length <= 1 ? (
                    <div className="text-xs text-slate-700">
                      Applies to your municipality:{' '}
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

            {/* Notes */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Notes / Remarks (Optional)
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={meta.notesPlaceholder}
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
                        <span>Delete</span>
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
                  onClick={() => {
                    if (editingNote) {
                      setMode('inspect');
                      setError(null);
                    } else {
                      onClose();
                    }
                  }}
                  className="px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={`px-4 py-2 text-xs font-semibold text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${meta.buttonBgClass}`}
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingNote ? 'Save Changes' : `Post ${meta.label}`}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
