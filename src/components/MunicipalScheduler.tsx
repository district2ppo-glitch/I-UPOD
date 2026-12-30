import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { PMOCSession, SessionTrack } from '../types';
import { getDefaultApplicantGuide } from '../lib/supabaseService';
import { CounselorAssignmentBoard } from './CounselorMovingCards';
import {
  DistrictScheduleCalendar,
  MunicipalityLogoBadge,
  resolveSessionTeamCounselors,
} from './DistrictScheduleCalendar';
import { PMOCAttendanceSheetModal } from './PMOCAttendanceSheetModal';
import {
  countPendingApprovalUpcomingSessionsForMunicipality,
  getLocalTodayIso,
  isOrientationAndCounselingTrack,
  isPastDateIso,
} from '../utils/sessionScheduleUtils';
import { getNoWorkWarningsForDate } from '../utils/calendarOpsUtils';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import { DateInputMmDdYyyy } from './DateInputMmDdYyyy';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  FileEdit,
  Loader2,
  Plus,
  Save,
  Sparkles,
  X,
} from 'lucide-react';

export const MunicipalScheduler: React.FC = () => {
  const {
    municipalities,
    visibleMunicipalities,
    activeMunicipalityId,
    isSuperAdmin,
    isProvinceManager,
    isEffectiveDistrictSupervisor,
    supervisedDistricts,
    isViewOnly,
    isMunicipalAssistant,
    isEffectiveSandboxMode,
    couples,
    counselors,
    counselorLendings,
    sessions,
    calendarNotes,
    canCreateCalendarNotes,
    canCreateOfficialActivities,
    canManageCalendarNote,
    saveCalendarNote,
    deleteCalendarNote,
    missingUpcomingScheduleMunis,
    canOperateAsEncoderInMunicipality,
    saveSession,
    removeSession,
    approvePendingSession,
    declinePendingSession,
    transferSessionDate,
    confirmSessionTransfer,
    declineSessionTransfer,
    updateMunicipalityApplicantGuide,
  } = useIUPOD();

  const todayIso = getLocalTodayIso();

  const [attendanceSheetSessionId, setAttendanceSheetSessionId] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [muniId, setMuniId] = useState(
    activeMunicipalityId !== 'all' ? activeMunicipalityId : visibleMunicipalities[0]?.id || ''
  );
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('08:30');
  const [endTime, setEndTime] = useState('12:00');
  const [counselingStartTime, setCounselingStartTime] = useState('13:00');
  const [venue, setVenue] = useState('');
  const [track, setTrack] = useState<SessionTrack>('Standard Orientation (25+)');
  const [orientationCounselorIds, setOrientationCounselorIds] = useState<string[]>([]);
  const [counselingCounselorIds, setCounselingCounselorIds] = useState<string[]>([]);
  const [maxCapacity, setMaxCapacity] = useState(15);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Transfer & approval confirmation feedback state
  const [busyTransferSessionId, setBusyTransferSessionId] = useState<string | null>(null);
  const [busyApprovalSessionId, setBusyApprovalSessionId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Per-municipality Editable Applicant Post-Part-1 Instructions & What to Bring
  const [showGuideEditor, setShowGuideEditor] = useState(false);
  const [guideMuniId, setGuideMuniId] = useState(
    activeMunicipalityId !== 'all' ? activeMunicipalityId : visibleMunicipalities[0]?.id || ''
  );
  const [guideOfficeAddress, setGuideOfficeAddress] = useState('');
  const [guidePostPart1Text, setGuidePostPart1Text] = useState('');
  const [guideWhatToBring, setGuideWhatToBring] = useState('');
  const [savingGuide, setSavingGuide] = useState(false);
  const [guideSavedMsg, setGuideSavedMsg] = useState<string | null>(null);

  const visibleMuniIdSet = useMemo(
    () => new Set(visibleMunicipalities.map((m) => m.id)),
    [visibleMunicipalities]
  );

  const editableMuniIdSet = useMemo(() => {
    if (isSuperAdmin) return new Set(municipalities.map((m) => m.id));
    if (isMunicipalAssistant) return new Set(visibleMunicipalities.map((m) => m.id));
    return new Set(
      visibleMunicipalities
        .filter((m) => canOperateAsEncoderInMunicipality(m.id))
        .map((m) => m.id)
    );
  }, [isSuperAdmin, isMunicipalAssistant, municipalities, visibleMunicipalities, canOperateAsEncoderInMunicipality]);

  const editableMunicipalities = useMemo(() => {
    const pool = isSuperAdmin ? municipalities : visibleMunicipalities;
    return pool.filter((m) => editableMuniIdSet.has(m.id));
  }, [isSuperAdmin, municipalities, visibleMunicipalities, editableMuniIdSet]);

  const muniById = useMemo(
    () => new Map(municipalities.map((m) => [m.id, m])),
    [municipalities]
  );

  const isManagerOrAdmin = isSuperAdmin || isProvinceManager;
  const isSupervisorOnly = !isManagerOrAdmin && isEffectiveDistrictSupervisor;

  const allowedNoteDistricts = useMemo(() => {
    if (isManagerOrAdmin) {
      return Array.from(new Set(municipalities.map((m) => m.district).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b, undefined, { numeric: true })
      );
    }
    if (isSupervisorOnly) {
      return [...supervisedDistricts].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      );
    }
    return [];
  }, [isManagerOrAdmin, isSupervisorOnly, municipalities, supervisedDistricts]);

  const allowedNoteMunicipalities = useMemo(() => {
    if (isManagerOrAdmin) {
      return [...municipalities].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (isSupervisorOnly) {
      const distSet = new Set(supervisedDistricts);
      return municipalities
        .filter((m) => distSet.has(m.district))
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    return [...editableMunicipalities].sort((a, b) => a.name.localeCompare(b.name));
  }, [
    isManagerOrAdmin,
    isSupervisorOnly,
    municipalities,
    supervisedDistricts,
    editableMunicipalities,
  ]);

  const effectiveGuideMuniId =
    activeMunicipalityId !== 'all'
      ? activeMunicipalityId
      : guideMuniId || visibleMunicipalities[0]?.id || '';

  const guideMuni = useMemo(
    () => municipalities.find((m) => m.id === effectiveGuideMuniId) || null,
    [municipalities, effectiveGuideMuniId]
  );

  useEffect(() => {
    if (!guideMuni) return;
    const guide =
      guideMuni.applicantGuide ||
      getDefaultApplicantGuide(guideMuni.name, guideMuni.hallAddress);
    setGuideOfficeAddress(guide.officeAddress || '');
    setGuidePostPart1Text(guide.postPart1Instructions || '');
    setGuideWhatToBring(guide.sessionWhatToBring || '');
  }, [guideMuni]);

  // Pending new schedule proposals submitted by Assistant Encoders
  const pendingApprovalSessions = useMemo(() => {
    return sessions
      .filter((s) => {
        if (!s.pendingApproval) return false;
        if (activeMunicipalityId !== 'all') {
          return s.municipalityId === activeMunicipalityId && editableMuniIdSet.has(s.municipalityId);
        }
        return editableMuniIdSet.has(s.municipalityId);
      })
      .sort((a, b) =>
        (b.pendingApproval?.requestedAt || '').localeCompare(
          a.pendingApproval?.requestedAt || ''
        )
      );
  }, [sessions, activeMunicipalityId, editableMuniIdSet]);

  // Pending transfer requests in active editable scope
  const pendingTransferSessions = useMemo(() => {
    return sessions
      .filter((s) => {
        if (!s.pendingTransfer) return false;
        if (activeMunicipalityId !== 'all') {
          return s.municipalityId === activeMunicipalityId && editableMuniIdSet.has(s.municipalityId);
        }
        return editableMuniIdSet.has(s.municipalityId);
      })
      .sort((a, b) =>
        (b.pendingTransfer?.requestedAt || '').localeCompare(
          a.pendingTransfer?.requestedAt || ''
        )
      );
  }, [sessions, activeMunicipalityId, editableMuniIdSet]);

  const targetFormMuniId =
    activeMunicipalityId !== 'all'
      ? activeMunicipalityId
      : muniId || visibleMunicipalities[0]?.id || municipalities[0]?.id || '';

  const targetFormMuni = useMemo(
    () => muniById.get(targetFormMuniId) || null,
    [muniById, targetFormMuniId]
  );

  const lentToTargetMuniIdSet = useMemo(() => {
    return new Set(
      counselorLendings
        .filter((l) => l.toMunicipalityId === targetFormMuniId)
        .map((l) => l.counselorId)
    );
  }, [counselorLendings, targetFormMuniId]);

  const muniCounselors = useMemo(() => {
    return counselors
      .filter(
        (c) =>
          c.status === 'Active' &&
          (c.municipalityId === targetFormMuniId || lentToTargetMuniIdSet.has(c.id))
      )
      .sort((a, b) => {
        const aLocal = a.municipalityId === targetFormMuniId ? 0 : 1;
        const bLocal = b.municipalityId === targetFormMuniId ? 0 : 1;
        if (aLocal !== bLocal) return aLocal - bLocal;
        return a.name.localeCompare(b.name);
      });
  }, [counselors, targetFormMuniId, lentToTargetMuniIdSet]);

  const districtCounselors = useMemo(() => {
    if (!targetFormMuni?.district) return muniCounselors;
    const sameDistrictMuniIds = new Set(
      municipalities
        .filter((m) => m.district === targetFormMuni.district)
        .map((m) => m.id)
    );
    return counselors.filter(
      (c) =>
        c.status === 'Active' &&
        (sameDistrictMuniIds.has(c.municipalityId) || lentToTargetMuniIdSet.has(c.id))
    );
  }, [counselors, municipalities, targetFormMuni, muniCounselors, lentToTargetMuniIdSet]);

  // Flag counselors already plotted on another session across the district on the chosen date
  const busyOnSameDateMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (!date) return map;
    for (const s of sessions) {
      if (s.date !== date) continue;
      if (editingSessionId && s.id === editingSessionId) continue;
      const mName = muniById.get(s.municipalityId)?.name || 'another LGU';
      const ids = new Set<string>([
        ...(s.orientationCounselorIds || []),
        ...(s.counselingCounselorIds || []),
        ...(s.leadCounselorId ? [s.leadCounselorId] : []),
        ...(s.coCounselorIds || []),
      ]);
      ids.forEach((cid) => {
        if (!map[cid]) map[cid] = mName;
      });
    }
    return map;
  }, [date, sessions, editingSessionId, muniById]);

  const resetFormFields = (prefillDate = '', prefillMuniId?: string) => {
    const chosenMuni =
      prefillMuniId ||
      (activeMunicipalityId !== 'all' && editableMuniIdSet.has(activeMunicipalityId)
        ? activeMunicipalityId
        : editableMunicipalities[0]?.id || '');
    const m = muniById.get(chosenMuni);
    setEditingSessionId(null);
    setMuniId(chosenMuni);
    setDate(prefillDate);
    setStartTime('08:30');
    setEndTime('12:00');
    setCounselingStartTime('13:00');
    setVenue(m?.applicantGuide?.officeAddress || m?.hallAddress || '');
    setTrack('Standard Orientation (25+)');
    setOrientationCounselorIds([]);
    setCounselingCounselorIds([]);
    setMaxCapacity(15);
    setNotes('');
  };

  const openPlotForDate = (isoDate: string) => {
    if (!canCreateSchedule) return;
    if (isPastDateIso(isoDate, todayIso)) {
      setNotice({
        type: 'err',
        text: 'PMOC schedules can only be created for today or a future date.',
      });
      return;
    }
    resetFormFields(isoDate);
    setShowCreate(true);
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const openEditSession = (sess: PMOCSession) => {
    if (!editableMuniIdSet.has(sess.municipalityId)) return;
    if (isMunicipalAssistant && !sess.pendingApproval) return;
    const { orientation, counseling } = resolveSessionTeamCounselors(sess, counselors);
    setEditingSessionId(sess.id);
    setMuniId(sess.municipalityId);
    setDate(sess.date);
    setStartTime(sess.startTime);
    setEndTime(sess.endTime);
    setCounselingStartTime(sess.counselingStartTime || '13:00');
    setVenue(sess.venue);
    setTrack(sess.track);
    setOrientationCounselorIds(
      sess.orientationCounselorIds && sess.orientationCounselorIds.length > 0
        ? sess.orientationCounselorIds
        : orientation.map((c) => c.id)
    );
    setCounselingCounselorIds(
      sess.counselingCounselorIds && sess.counselingCounselorIds.length > 0
        ? sess.counselingCounselorIds
        : counseling.map((c) => c.id)
    );
    setMaxCapacity(sess.maxCapacity);
    setNotes(sess.notes || '');
    setShowCreate(true);
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetMuni =
      editingSessionId
        ? muniId
        : activeMunicipalityId !== 'all'
        ? activeMunicipalityId
        : muniId || municipalities[0]?.id;
    if (!targetMuni || !date || !venue.trim()) return;

    const existing = editingSessionId
      ? sessions.find((s) => s.id === editingSessionId)
      : undefined;

    const isChangingDate = !editingSessionId || existing?.date !== date;
    if (isChangingDate && isPastDateIso(date, todayIso)) {
      setNotice({
        type: 'err',
        text: 'PMOC schedules can only be set for today or a future date (past dates are blocked).',
      });
      return;
    }

    const primaryLead =
      orientationCounselorIds[0] || counselingCounselorIds[0] || '';
    const extraIds = Array.from(
      new Set([...orientationCounselorIds, ...counselingCounselorIds])
    ).filter((id) => id !== primaryLead);

    setSaving(true);
    const res = await saveSession({
      id: editingSessionId || undefined,
      municipalityId: targetMuni,
      date,
      startTime,
      endTime,
      counselingStartTime: counselingStartTime.trim() || '13:00',
      venue: venue.trim(),
      track,
      leadCounselorId: primaryLead,
      coCounselorIds: extraIds,
      orientationCounselorIds,
      counselingCounselorIds,
      maxCapacity,
      status: existing?.status || 'Scheduled',
      notes: notes.trim(),
    });
    setSaving(false);
    if (res.success) {
      setShowCreate(false);
      setEditingSessionId(null);
      resetFormFields();
      setNotice({
        type: 'ok',
        text:
          res.mode === 'pending_approval'
            ? editingSessionId
              ? `Updated pending schedule proposal for ${date}. Waiting for Municipal Encoder approval.`
              : `PMOC schedule for ${date} submitted for Municipal Encoder approval.`
            : editingSessionId
            ? `Schedule updated for ${date}.`
            : `New PMOC schedule added for ${date}.`,
      });
    } else if (res.error) {
      setNotice({ type: 'err', text: res.error });
    }
  };

  const handleApprovePendingSession = async (sessionId: string) => {
    setNotice(null);
    const sess = sessions.find((s) => s.id === sessionId);
    setBusyApprovalSessionId(sessionId);
    const res = await approvePendingSession(sessionId);
    setBusyApprovalSessionId(null);
    if (!res.success) {
      setNotice({ type: 'err', text: res.error || 'Failed to approve proposed schedule.' });
      return;
    }
    setNotice({
      type: 'ok',
      text: `Approved schedule ${sess?.sessionCode || ''} (${sess?.date || ''}). It is now live and open for couple enrollment in PMOC Hub.`,
    });
  };

  const handleDeclinePendingSession = async (sessionId: string) => {
    setNotice(null);
    const sess = sessions.find((s) => s.id === sessionId);
    setBusyApprovalSessionId(sessionId);
    const res = await declinePendingSession(sessionId);
    setBusyApprovalSessionId(null);
    if (!res.success) {
      setNotice({ type: 'err', text: res.error || 'Failed to remove pending schedule proposal.' });
      return;
    }
    if (editingSessionId === sessionId) {
      setShowCreate(false);
      setEditingSessionId(null);
    }
    setNotice({
      type: 'ok',
      text: isMunicipalAssistant
        ? `Cancelled your pending schedule proposal for ${sess?.date || 'selected date'}.`
        : `Declined and removed pending schedule proposal ${sess?.sessionCode || ''} (${sess?.date || ''}).`,
    });
  };

  const handleTransferSession = async (sessionId: string, targetDate: string) => {
    setNotice(null);
    const sess = sessions.find((s) => s.id === sessionId);
    const res = await transferSessionDate(sessionId, targetDate);
    if (!res.success) {
      setNotice({ type: 'err', text: res.error || 'Could not transfer schedule.' });
      return;
    }

    if (res.mode === 'pending_confirmation') {
      setNotice({
        type: 'ok',
        text: `Transfer request submitted for ${sess?.sessionCode || 'schedule'} (${sess?.date} → ${targetDate}). The Municipal Encoder must confirm before the schedule date changes.`,
      });
    } else {
      setNotice({
        type: 'ok',
        text: `Schedule ${sess?.sessionCode || ''} transferred to ${targetDate}.`,
      });
    }
  };

  const handleConfirmTransfer = async (sessionId: string) => {
    setNotice(null);
    const sess = sessions.find((s) => s.id === sessionId);
    const targetDate = sess?.pendingTransfer?.targetDate;
    setBusyTransferSessionId(sessionId);
    const res = await confirmSessionTransfer(sessionId);
    setBusyTransferSessionId(null);
    if (!res.success) {
      setNotice({ type: 'err', text: res.error || 'Failed to confirm schedule transfer.' });
      return;
    }
    setNotice({
      type: 'ok',
      text: `Confirmed transfer for ${sess?.sessionCode || 'schedule'} to ${targetDate || 'new date'}.`,
    });
  };

  const handleDeclineTransfer = async (sessionId: string) => {
    setNotice(null);
    const sess = sessions.find((s) => s.id === sessionId);
    setBusyTransferSessionId(sessionId);
    const res = await declineSessionTransfer(sessionId);
    setBusyTransferSessionId(null);
    if (!res.success) {
      setNotice({ type: 'err', text: res.error || 'Failed to cancel pending transfer.' });
      return;
    }
    setNotice({
      type: 'ok',
      text: isMunicipalAssistant
        ? `Cancelled your transfer request for ${sess?.sessionCode || 'schedule'}.`
        : `Declined transfer request for ${sess?.sessionCode || 'schedule'}. Original date (${sess?.date}) kept.`,
    });
  };

  const handleSaveApplicantGuide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guideMuni) return;
    setSavingGuide(true);
    setGuideSavedMsg(null);
    const res = await updateMunicipalityApplicantGuide(guideMuni.id, {
      officeAddress: guideOfficeAddress,
      postPart1Instructions: guidePostPart1Text,
      sessionWhatToBring: guideWhatToBring,
    });
    setSavingGuide(false);
    if (res.success) {
      setGuideSavedMsg(`Saved applicant instructions for Municipality of ${guideMuni.name}.`);
      setTimeout(() => setGuideSavedMsg(null), 3500);
    }
  };

  const canOperateActiveScope =
    activeMunicipalityId === 'all'
      ? editableMuniIdSet.size > 0
      : editableMuniIdSet.has(activeMunicipalityId);

  const canCreateSchedule = !isViewOnly && canOperateActiveScope;
  const canPlot = !isViewOnly && !isMunicipalAssistant && canOperateActiveScope;
  const canTransfer = !isViewOnly && canOperateActiveScope;
  const canConfirmTransfers = !isViewOnly && !isMunicipalAssistant && canOperateActiveScope;
  const canSwitchDistrict = (isSuperAdmin || isProvinceManager) && !isMunicipalAssistant;

  return (
    <div className="space-y-5">
      {/* Focused Header: Add Schedule + Applicant Instructions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">PMOC Schedules</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isMunicipalAssistant
              ? 'Add PMOC schedules for your assigned municipality (submitted pending Municipal Encoder approval) or drag-and-drop approved schedules to request a date transfer.'
              : 'Add PMOC schedules, drag and drop to transfer dates, and view surrounding municipalities’ schedules as icons directly on each calendar date.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isViewOnly && !isMunicipalAssistant && canOperateActiveScope && (
            <button
              type="button"
              disabled={visibleMunicipalities.length === 0}
              onClick={() => {
                setGuideMuniId(
                  activeMunicipalityId !== 'all'
                    ? activeMunicipalityId
                    : visibleMunicipalities[0]?.id || ''
                );
                setShowGuideEditor((v) => !v);
              }}
              className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <FileEdit className="w-3.5 h-3.5 text-sky-700" />
              <span>Applicant Instructions</span>
            </button>
          )}

          {canCreateSchedule && (
            <button
              type="button"
              disabled={visibleMunicipalities.length === 0}
              onClick={() => {
                if (showCreate && !editingSessionId) {
                  setShowCreate(false);
                } else {
                  resetFormFields('');
                  setShowCreate(true);
                }
              }}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{isMunicipalAssistant ? 'Add Schedule (For Approval)' : 'Add Schedule'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Automatic Sticky Reminder When Scoped Municipality Has < 1 Upcoming Approved PMOC Schedule */}
      {missingUpcomingScheduleMunis.length > 0 && (
        <div
          role="alert"
          className="sticky top-16 z-20 bg-red-50 border border-red-300 shadow-sm rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <p className="font-bold text-red-900">
                No Pending Schedule Date —{' '}
                {missingUpcomingScheduleMunis
                  .slice(0, 5)
                  .map((m) => m.name)
                  .join(', ')}
                {missingUpcomingScheduleMunis.length > 5
                  ? ` +${missingUpcomingScheduleMunis.length - 5} more`
                  : ''}
              </p>
              <p className="text-red-800/90 leading-relaxed">
                There is currently no upcoming approved PMOC schedule date plotted (today or future
                date). This notification stays pinned here and on the Schedules tab until a pending
                schedule date is added.
                {missingUpcomingScheduleMunis.some(
                  (m) =>
                    countPendingApprovalUpcomingSessionsForMunicipality(m.id, sessions, todayIso) >
                    0
                ) && (
                  <>
                    {' '}
                    An Assistant proposal is currently waiting for Municipal Encoder approval below.
                  </>
                )}
              </p>
            </div>
          </div>
          {canCreateSchedule && (
            <button
              type="button"
              onClick={() => {
                const firstMissing = missingUpcomingScheduleMunis[0];
                const nextDate = new Date();
                nextDate.setDate(nextDate.getDate() + 1);
                resetFormFields(getLocalTodayIso(nextDate), firstMissing?.id);
                setShowCreate(true);
                setTimeout(() => {
                  formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 60);
              }}
              className="px-3.5 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 self-end sm:self-center"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {isMunicipalAssistant ? 'Propose Next Schedule' : 'Schedule Next PMOC'}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Feedback Banner */}
      {notice && (
        <div
          className={`rounded-xl p-3.5 text-xs flex items-center justify-between gap-3 border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <div className="flex items-start gap-2">
            {notice.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pending New PMOC Schedule Approvals Bar (Assistant Proposal -> Encoder Approval) */}
      {pendingApprovalSessions.length > 0 && !isViewOnly && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-700" />
                <span>
                  Pending Schedule Approvals ({pendingApprovalSessions.length})
                </span>
              </h2>
              <p className="text-[11px] text-amber-900 mt-0.5">
                {canConfirmTransfers
                  ? 'An Assistant Encoder proposed the PMOC schedule(s) below. Approve to publish them for couple enrollment in PMOC Hub, or decline to remove.'
                  : 'Your proposed PMOC schedules are awaiting Municipal Encoder approval before couples can be enrolled.'}
              </p>
            </div>
          </div>

          <div className="divide-y divide-amber-200/80 border border-amber-200 rounded-lg bg-white overflow-hidden">
            {pendingApprovalSessions.map((sess) => {
              const req = sess.pendingApproval!;
              const muni = muniById.get(sess.municipalityId);
              const isBusy = busyApprovalSessionId === sess.id;

              return (
                <div
                  key={sess.id}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <MunicipalityLogoBadge municipality={muni} size="sm" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-tabular">{sess.sessionCode}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono-tabular text-amber-900">
                          {formatDateMmDdYyyy(sess.date)}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono-tabular font-medium text-slate-700">
                          {sess.startTime}–{sess.endTime}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-600 truncate">
                        {sess.venue} · {sess.track} ·{' '}
                        <span className="font-mono-tabular">Max {sess.maxCapacity} couples</span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Proposed by <strong className="text-slate-700">{req.requestedBy}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                    {canConfirmTransfers && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApprovePendingSession(sess.id)}
                        className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>Approve Schedule</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditSession(sess)}
                      className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeclinePendingSession(sess.id)}
                      className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {canConfirmTransfers ? 'Decline' : 'Cancel Proposal'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pending Schedule Transfer Requests Bar (Assistant Proposal -> Encoder Confirmation) */}
      {pendingTransferSessions.length > 0 && !isViewOnly && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-700" />
                <span>
                  Pending Schedule Transfers ({pendingTransferSessions.length})
                </span>
              </h2>
              <p className="text-[11px] text-amber-900 mt-0.5">
                {canConfirmTransfers
                  ? 'An Assistant Encoder requested transferring the schedule date below. Confirm to apply the move or decline to keep the original date.'
                  : 'Your drag-and-drop transfer requests are waiting for Municipal Encoder confirmation.'}
              </p>
            </div>
          </div>

          <div className="divide-y divide-amber-200/80 border border-amber-200 rounded-lg bg-white overflow-hidden">
            {pendingTransferSessions.map((sess) => {
              const req = sess.pendingTransfer!;
              const muni = muniById.get(sess.municipalityId);
              const isBusy = busyTransferSessionId === sess.id;
              const targetDateNeighbors = sessions.filter(
                (other) =>
                  other.id !== sess.id &&
                  other.date === req.targetDate &&
                  other.municipalityId !== sess.municipalityId &&
                  muniById.get(other.municipalityId)?.district === muni?.district
              );

              return (
                <div
                  key={sess.id}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <MunicipalityLogoBadge municipality={muni} size="sm" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-tabular">{sess.sessionCode}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono-tabular text-slate-700">
                          {formatDateMmDdYyyy(sess.date)}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-amber-700" />
                        <span className="font-mono-tabular text-amber-900">
                          {formatDateMmDdYyyy(req.targetDate)}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Requested by <strong className="text-slate-700">{req.requestedBy}</strong>
                        {' · '}
                        <span className="font-mono-tabular">
                          {sess.enrolledCoupleIds.length}/{sess.maxCapacity} couples
                        </span>
                        {targetDateNeighbors.length > 0 && (
                          <span className="text-amber-800 font-medium">
                            {' · '}
                            {targetDateNeighbors.length} surrounding LGU(s) also plotted on{' '}
                            {formatDateMmDdYyyy(req.targetDate)}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {canConfirmTransfers && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleConfirmTransfer(sess.id)}
                        className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>Confirm Transfer</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeclineTransfer(sess.id)}
                      className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {canConfirmTransfers ? 'Decline' : 'Cancel'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Editable Per-Municipality Applicant Instructions & What to Bring Panel */}
      {showGuideEditor && guideMuni && !isViewOnly && !isMunicipalAssistant && (
        <form
          onSubmit={handleSaveApplicantGuide}
          className="bg-white border-2 border-sky-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <FileEdit className="w-4 h-4 text-sky-700" />
                <span>Applicant Post-Part-1 Instructions &amp; Session Reminders</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Customize the exact office address, post-Part-1 requirements, and what-to-bring checklist that couples from <strong>{guideMuni.name}</strong> see on their phone.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowGuideEditor(false)}
              className="text-slate-400 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {isSuperAdmin && activeMunicipalityId === 'all' && visibleMunicipalities.length > 1 && (
            <div className="max-w-xs text-xs">
              <label className="block font-semibold text-slate-700 mb-1">
                Municipality to Edit
              </label>
              <select
                value={effectiveGuideMuniId}
                onChange={(e) => setGuideMuniId(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
              >
                {editableMunicipalities.map((m) => (
                  <option key={m.id} value={m.id}>
                    Municipality of {m.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Municipal PMOC Office Address / Room
              </label>
              <input
                type="text"
                value={guideOfficeAddress}
                onChange={(e) => setGuideOfficeAddress(e.target.value)}
                placeholder="e.g., 2nd Floor, Municipal Population Office, Municipal Hall"
                className="w-full p-2.5 border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Message Shown Right After Part 1 (Requirements &amp; How to Take Part 2)
              </label>
              <textarea
                rows={3}
                value={guidePostPart1Text}
                onChange={(e) => setGuidePostPart1Text(e.target.value)}
                placeholder="Tell couples what documents/IDs to bring, office hours, and how Part 2 check-in works..."
                className="w-full p-2.5 border border-slate-300 rounded-lg leading-relaxed"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                &ldquo;What to Bring&rdquo; Checklist (Shown on Couple&apos;s Phone Once Session Is Scheduled)
              </label>
              <textarea
                rows={4}
                value={guideWhatToBring}
                onChange={(e) => setGuideWhatToBring(e.target.value)}
                placeholder="• Valid government ID&#10;• Couple Code&#10;• Ballpen..."
                className="w-full p-2.5 border border-slate-300 rounded-lg leading-relaxed"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {guideSavedMsg ? (
              <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                <Check className="w-4 h-4" />
                <span>{guideSavedMsg}</span>
              </span>
            ) : (
              <span className="text-[11px] text-slate-500">
                Updates appear immediately on applicant phones for {guideMuni.name}.
              </span>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowGuideEditor(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={savingGuide}
                className="px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingGuide ? 'Saving...' : 'Save Instructions'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Add / Edit PMOC Schedule Form with Moving Counselor Cards */}
      {showCreate && canCreateSchedule && (
        <form
          ref={formRef}
          onSubmit={handleSaveSession}
          className="bg-white border-2 border-slate-300 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MunicipalityLogoBadge municipality={targetFormMuni} size="sm" />
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-slate-700" />
                <span>
                  {editingSessionId
                    ? isMunicipalAssistant
                      ? `Edit Pending Schedule Proposal${targetFormMuni ? ` · ${targetFormMuni.name}` : ''}`
                      : `Edit PMOC Schedule${targetFormMuni ? ` · ${targetFormMuni.name}` : ''}`
                    : isMunicipalAssistant
                    ? `Propose PMOC Schedule${targetFormMuni ? ` · ${targetFormMuni.name}` : ''}`
                    : `Add PMOC Schedule${targetFormMuni ? ` · ${targetFormMuni.name}` : ''}`}
                </span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowCreate(false);
                setEditingSessionId(null);
              }}
              className="text-slate-400 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {isMunicipalAssistant && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 flex items-start gap-2">
              <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                <strong>Pending Encoder Approval:</strong> Schedules added by an Assistant Encoder
                require Municipal Encoder approval before couples can be enrolled in PMOC Hub.
              </span>
            </div>
          )}

          {(() => {
            const formWarn = getNoWorkWarningsForDate(
              date,
              targetFormMuniId,
              calendarNotes,
              municipalities
            );
            if (formWarn.lguNoWorkNotes.length === 0 && formWarn.phHolidays.length === 0) {
              return null;
            }
            return (
              <div
                role="alert"
                className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-3 text-xs text-rose-950 flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-rose-950">
                    Warning: {date} falls on a Declared LGU No-Work Day / Holiday
                  </p>
                  {formWarn.lguNoWorkNotes.map((n) => (
                    <p key={n.id} className="text-rose-900">
                      • <strong>LGU Note:</strong> {n.title}
                      {n.description ? ` — ${n.description}` : ''}
                    </p>
                  ))}
                  {formWarn.phHolidays.map((h) => (
                    <p key={h.name} className="text-rose-900">
                      • <strong>Philippine Holiday:</strong> {h.name} (
                      {h.category === 'regular' ? 'Regular Holiday' : 'Special Non-Working Day'})
                    </p>
                  ))}
                  <p className="text-rose-800">
                    Please pick another open date if the office is closed, or continue below to
                    override intentionally for a special session.
                  </p>
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {(isSuperAdmin || editableMunicipalities.length > 1) &&
              activeMunicipalityId === 'all' &&
              !editingSessionId && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Municipality *</label>
                  <select
                    required
                    value={targetFormMuniId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setMuniId(nextId);
                      setOrientationCounselorIds([]);
                      setCounselingCounselorIds([]);
                      const nextM = muniById.get(nextId);
                      if (nextM && !venue) {
                        setVenue(nextM.applicantGuide?.officeAddress || nextM.hallAddress || '');
                      }
                    }}
                    className="w-full p-2.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {editableMunicipalities.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.district})
                      </option>
                    ))}
                  </select>
                </div>
              )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Session Date * <span className="font-normal text-slate-500">(Today or future)</span>
              </label>
              <DateInputMmDdYyyy
                required
                min={todayIso}
                value={date}
                onChange={setDate}
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">PMO Start</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">PMO End</label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-semibold text-sky-900 mb-1" title="Exact time Afternoon Counseling (PMC) attendance unlocks">
                  PMC Start
                </label>
                <input
                  type="time"
                  value={counselingStartTime}
                  onChange={(e) => setCounselingStartTime(e.target.value)}
                  className="w-full p-2.5 border border-sky-300 bg-sky-50/40 rounded-lg font-mono-tabular"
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
              <label className="block font-semibold text-slate-700 mb-1">PMOC Track (Automatic)</label>
              <div
                className={`w-full px-3 py-2 border rounded-lg text-xs leading-snug ${
                  editingSessionId && isOrientationAndCounselingTrack(track)
                    ? 'bg-violet-50 border-violet-300 text-violet-950'
                    : 'bg-sky-50/70 border-sky-200 text-slate-800'
                }`}
              >
                <p className="font-bold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 shrink-0 text-sky-700" />
                  <span>
                    {editingSessionId && isOrientationAndCounselingTrack(track)
                      ? 'Orientation & Counseling (PMO + PMC)'
                      : 'Standard Orientation (PMO)'}
                  </span>
                </p>
                <p className="text-[10.5px] text-slate-600 mt-0.5">
                  Auto-transforms to Orientation &amp; Counseling when a couple aged 25 or below is
                  scheduled, and reverts if none remain.
                </p>
              </div>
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

            <div className="sm:col-span-2 lg:col-span-3">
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

          {/* Moving Counselor Cards Board for Orientation (PMO) & Counseling (PMC) */}
          <CounselorAssignmentBoard
            availableCounselors={muniCounselors}
            allDistrictCounselors={districtCounselors}
            orientationCounselorIds={orientationCounselorIds}
            counselingCounselorIds={counselingCounselorIds}
            busyOnSameDateMap={busyOnSameDateMap}
            onChangeOrientation={setOrientationCounselorIds}
            onChangeCounseling={setCounselingCounselorIds}
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setShowCreate(false);
                setEditingSessionId(null);
              }}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? 'Saving...'
                  : isMunicipalAssistant
                  ? editingSessionId
                    ? 'Update Pending Proposal'
                    : 'Submit for Encoder Approval'
                  : editingSessionId
                  ? 'Save Schedule Changes'
                  : 'Publish Schedule'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* District-Wide Interactive PMOC Calendar with Drag-and-Drop Transfers, Calendar Notes & Agenda View */}
      <DistrictScheduleCalendar
        municipalities={municipalities}
        sessions={sessions}
        counselors={counselors}
        calendarNotes={calendarNotes}
        activeMunicipalityId={activeMunicipalityId}
        editableMunicipalityIds={editableMuniIdSet}
        canSwitchDistrict={canSwitchDistrict}
        canPlot={canPlot}
        canCreate={canCreateSchedule}
        canTransfer={canTransfer}
        isAssistantRole={isMunicipalAssistant}
        canConfirmTransfers={canConfirmTransfers}
        canCreateCalendarNotes={canCreateCalendarNotes}
        canCreateOfficialActivities={canCreateOfficialActivities}
        isManagerOrAdmin={isManagerOrAdmin}
        isSupervisorOnly={isSupervisorOnly}
        allowedNoteDistricts={allowedNoteDistricts}
        allowedNoteMunicipalities={allowedNoteMunicipalities}
        canManageCalendarNote={canManageCalendarNote}
        onSaveCalendarNote={async (input) => {
          const res = await saveCalendarNote(input);
          if (res.success) {
            setNotice({
              type: 'ok',
              text: input.id
                ? 'Calendar note updated and synced.'
                : 'Calendar note posted and visible to targeted municipalities.',
            });
          }
          return res;
        }}
        onDeleteCalendarNote={async (noteId) => {
          const res = await deleteCalendarNote(noteId);
          if (res.success) {
            setNotice({
              type: 'ok',
              text: 'Calendar note removed.',
            });
          }
          return res;
        }}
        onPlotDate={openPlotForDate}
        onEditSession={openEditSession}
        onDeleteSession={canPlot ? removeSession : undefined}
        onTransferSession={handleTransferSession}
        onConfirmTransfer={canConfirmTransfers ? handleConfirmTransfer : undefined}
        onDeclineTransfer={canOperateActiveScope && !isViewOnly ? handleDeclineTransfer : undefined}
        onApprovePendingSession={canConfirmTransfers ? handleApprovePendingSession : undefined}
        onDeclinePendingSession={
          canOperateActiveScope && !isViewOnly ? handleDeclinePendingSession : undefined
        }
        onPrintAttendanceSheet={(sess) => setAttendanceSheetSessionId(sess.id)}
      />

      <PMOCAttendanceSheetModal
        session={
          attendanceSheetSessionId
            ? sessions.find((s) => s.id === attendanceSheetSessionId) || null
            : null
        }
        onClose={() => setAttendanceSheetSessionId(null)}
        municipalities={municipalities}
        couples={couples}
        counselors={counselors}
        isSandboxMode={isEffectiveSandboxMode}
      />
    </div>
  );
};
