import React, { useState, useMemo } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { PMOCSession, SessionTrack } from '../types';
import { Plus, Calendar, Trash2, Users, X, UserPlus } from 'lucide-react';

const TRACKS: SessionTrack[] = [
  'Standard Orientation (25+)',
  'Orientation & Counseling (18-25)',
  'Special Track (Remarriage / Mixed)',
];

export const MunicipalScheduler: React.FC = () => {
  const {
    municipalities,
    visibleMunicipalities,
    activeMunicipalityId,
    isSuperAdmin,
    isViewOnly,
    isMunicipalAssistant,
    counselors,
    couples,
    sessions,
    saveSession,
    removeSession,
    enrollCoupleInSession,
    unenrollCoupleFromSession,
  } = useIUPOD();

  const [showCreate, setShowCreate] = useState(false);
  const [muniId, setMuniId] = useState(
    activeMunicipalityId !== 'all' ? activeMunicipalityId : visibleMunicipalities[0]?.id || ''
  );
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('08:30');
  const [endTime, setEndTime] = useState('12:00');
  const [venue, setVenue] = useState('');
  const [track, setTrack] = useState<SessionTrack>('Standard Orientation (25+)');
  const [leadCounselorId, setLeadCounselorId] = useState('');
  const [maxCapacity, setMaxCapacity] = useState(15);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [enrollingSession, setEnrollingSession] = useState<PMOCSession | null>(null);

  const visibleMuniIdSet = useMemo(
    () => new Set(visibleMunicipalities.map((m) => m.id)),
    [visibleMunicipalities]
  );

  const scopedSessions = useMemo(() => {
    if (activeMunicipalityId === 'all') {
      if (isSuperAdmin) return sessions;
      return sessions.filter((s) => visibleMuniIdSet.has(s.municipalityId));
    }
    return sessions.filter((s) => s.municipalityId === activeMunicipalityId);
  }, [sessions, activeMunicipalityId, isSuperAdmin, visibleMuniIdSet]);

  const muniCounselors = useMemo(() => {
    const targetMuni = activeMunicipalityId !== 'all' ? activeMunicipalityId : muniId;
    return counselors.filter((c) => c.municipalityId === targetMuni && c.status === 'Active');
  }, [counselors, activeMunicipalityId, muniId]);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetMuni =
      activeMunicipalityId !== 'all' ? activeMunicipalityId : muniId || municipalities[0]?.id;
    if (!targetMuni || !date || !venue.trim()) return;

    setSaving(true);
    const res = await saveSession({
      municipalityId: targetMuni,
      date,
      startTime,
      endTime,
      venue,
      track,
      leadCounselorId,
      coCounselorIds: [],
      maxCapacity,
      status: 'Scheduled',
      notes,
    });
    setSaving(false);
    if (res.success) {
      setShowCreate(false);
      setDate('');
      setVenue('');
      setNotes('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">PMOC Session Schedules</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Create orientation &amp; counseling schedules for your municipality and assign your partner counselors.
          </p>
        </div>

        {!isViewOnly && !isMunicipalAssistant && (
          <button
            type="button"
            disabled={visibleMunicipalities.length === 0}
            onClick={() => {
              setMuniId(
                activeMunicipalityId !== 'all'
                  ? activeMunicipalityId
                  : visibleMunicipalities[0]?.id || ''
              );
              setShowCreate((v) => !v);
            }}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Schedule</span>
          </button>
        )}
      </div>

      {isViewOnly && (
        <div className="bg-slate-100 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700">
          <strong>View-Only Mode:</strong> Inspecting PMOC orientation schedules within your assigned jurisdiction.
        </div>
      )}

      {isMunicipalAssistant && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 text-xs text-sky-900">
          <strong>Municipal Assistant Mode:</strong> You can enroll verified couples into existing schedules. Creating or deleting schedules is reserved for the Municipal Encoder.
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreateSession}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-slate-700" />
              <span>Schedule PMOC Session</span>
            </h2>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="text-slate-400 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {isSuperAdmin && activeMunicipalityId === 'all' && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Municipality *</label>
                <select
                  required
                  value={muniId}
                  onChange={(e) => setMuniId(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                >
                  {municipalities.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Session Date *</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Start Time</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">End Time</label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Venue *</label>
              <input
                type="text"
                required
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="e.g., Municipal Conference Room"
                className="w-full p-2.5 border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">PMOC Track</label>
              <select
                value={track}
                onChange={(e) => setTrack(e.target.value as SessionTrack)}
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
              >
                {TRACKS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Lead Partner Counselor
              </label>
              <select
                value={leadCounselorId}
                onChange={(e) => setLeadCounselorId(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select counselor...</option>
                {muniCounselors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.department})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Max Couples</label>
              <input
                type="number"
                min={1}
                max={100}
                value={maxCapacity}
                onChange={(e) => setMaxCapacity(Number(e.target.value))}
                className="w-full p-2.5 border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Session Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Instructions or reminders for couples..."
                className="w-full p-2.5 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Publish Schedule'}
            </button>
          </div>
        </form>
      )}

      {/* Sessions Grid */}
      {scopedSessions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-14 px-6 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">No schedules created yet</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Create an orientation or counseling schedule and assign an accredited partner counselor from your municipality.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {scopedSessions.map((sess) => {
            const muni = municipalities.find((m) => m.id === sess.municipalityId);
            const lead = counselors.find((c) => c.id === sess.leadCounselorId);

            return (
              <div
                key={sess.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-mono-tabular font-bold text-slate-900">
                      {sess.sessionCode}
                    </span>
                    <span>{muni ? muni.name : 'Municipality'}</span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900">
                    {sess.date} · {sess.startTime}–{sess.endTime}
                  </h3>

                  <p className="text-xs text-slate-600">{sess.venue}</p>
                  <p className="text-xs text-slate-500">{sess.track}</p>

                  <div className="pt-2 border-t border-slate-100 text-xs space-y-1">
                    <p className="text-slate-600">
                      Counselor:{' '}
                      <strong className="text-slate-900">
                        {lead ? lead.name : 'Unassigned'}
                      </strong>
                    </p>
                    <p className="text-slate-600 tabular-nums">
                      Enrolled:{' '}
                      <strong className="text-slate-900">
                        {sess.enrolledCoupleIds.length} / {sess.maxCapacity} couples
                      </strong>
                    </p>
                  </div>
                </div>

                {!isViewOnly && (
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setEnrollingSession(sess)}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Manage Couples</span>
                    </button>

                    {!isMunicipalAssistant && (
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(`Delete schedule ${sess.sessionCode}?`)) {
                            removeSession(sess.id);
                          }
                        }}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                        title="Delete Schedule"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Enroll Couples Modal */}
      {enrollingSession && (() => {
        const liveSession = sessions.find((s) => s.id === enrollingSession.id) || enrollingSession;
        const eligibleCouples = couples.filter(
          (c) => c.municipalityId === liveSession.municipalityId
        );

        return (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-xl w-full p-6 border border-slate-200 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Users className="w-4 h-4 text-slate-700" />
                    <span>Assign Couples · {liveSession.sessionCode}</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    {liveSession.date} · {liveSession.venue}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEnrollingSession(null)}
                  className="text-slate-400 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {eligibleCouples.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    No couple cases registered in this municipality yet.
                  </p>
                ) : (
                  eligibleCouples.map((cp) => {
                    const isEnrolled = liveSession.enrolledCoupleIds.includes(cp.id);
                    const hasConflict = cp.status === 'Conflict Detected';
                    return (
                      <div key={cp.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-bold text-slate-900">
                            {cp.groomLabel} &amp; {cp.brideLabel}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono-tabular">
                            {cp.registrationNo} · {cp.status}
                          </p>
                        </div>
                        {isEnrolled ? (
                          <button
                            type="button"
                            onClick={() => unenrollCoupleFromSession(liveSession.id, cp.id)}
                            className="px-3 py-1.5 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg font-semibold cursor-pointer"
                          >
                            Remove
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={hasConflict}
                            onClick={() => enrollCoupleInSession(liveSession.id, cp.id)}
                            title={
                              hasConflict
                                ? 'Resolve partner conflicts first before scheduling'
                                : 'Assign to schedule'
                            }
                            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold cursor-pointer disabled:opacity-40"
                          >
                            {hasConflict ? 'Conflict Pending' : 'Enroll'}
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
