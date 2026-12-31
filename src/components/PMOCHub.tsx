import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useIUPOD } from '../context/IUPODContext';
import {
  CertificateDesign,
  CertificateSignatorySnapshot,
  CertificateType,
  CoupleRecord,
  IssuedCertificate,
  PMOCSession,
  ReleasedCertificateSnapshot,
} from '../types';
import { DEFAULT_CERTIFICATE_DESIGN } from '../lib/supabaseService';
import {
  buildCertificateVerificationUrl,
  getCertificateTypeLabel,
  normalizeValidityDays,
} from '../utils/certificateVerification';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import {
  evaluateSessionAttendanceWindow,
  formatTime12hLabel,
  getEffectivePmcStartTime,
  getLocalTodayIso,
} from '../utils/sessionScheduleUtils';
import { calculateAgeOnDate } from '../utils/pmocUtils';
import { DateInputMmDdYyyy } from './DateInputMmDdYyyy';
import {
  countAccreditedCounselors,
  getEffectiveCertificateLayout,
  getMinimumCounselorCount,
  isCouplePart2Completed,
  isMandatoryCounselingCouple,
  resolveCoupleCertificateData,
  resolveCouplePartnerAges,
  resolveInitialCertificateSignatories,
} from '../utils/certificateLayout';
import {
  CounselorFaceFrame,
  SessionCounselorMovingStrip,
} from './CounselorMovingCards';
import {
  MunicipalityLogoBadge,
  resolveSessionTeamCounselors,
} from './DistrictScheduleCalendar';
import { CertificateCanvasEditor } from './CertificateCanvasEditor';
import { CorrectReissueCertificateModal } from './CorrectReissueCertificateModal';
import { PMOCAttendanceSheetModal } from './PMOCAttendanceSheetModal';
import { StickyTabHeader } from './StickyTabHeader';
import {
  evaluateSessionArchiveStatus,
  getManilaTodayIso,
  SessionArchiveEvaluation,
} from '../utils/sessionArchiveUtils';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowDownRight,
  ArrowRight,
  Award,
  Calendar,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileBadge2,
  FlaskConical,
  GripVertical,
  Loader2,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCw,
  Save,
  Search,
  ShieldAlert,
  Unlock,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';

type PrintTrackFilter = 'all' | 'orientation' | 'counseling';

interface PMOCHubProps {
  onOpenCertificateStudio?: (couple: CoupleRecord, certType: CertificateType) => void;
  onGoToSchedules: () => void;
  onGoToCertificatesReleased?: () => void;
  onGoToScheduledDone?: () => void;
}

interface ReadyToPrintItem {
  key: string;
  couple: CoupleRecord;
  certType: CertificateType;
  cert: IssuedCertificate | null;
  session: PMOCSession | null;
  attendedAt?: string;
}

function getActiveCertForTrack(
  couple: CoupleRecord,
  certType: CertificateType
): IssuedCertificate | null {
  const cert =
    certType === 'counseling'
      ? couple.counselingCertificate ||
        (couple.certificate?.certificateType === 'counseling' ? couple.certificate : undefined)
      : couple.orientationCertificate ||
        (couple.certificate && couple.certificate.certificateType !== 'counseling'
          ? couple.certificate
          : undefined);
  if (!cert || cert.revokedAt) return null;
  return cert;
}

function parseSessionDateRef(dateStr?: string): Date {
  if (!dateStr) return new Date();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())
    ? new Date(`${dateStr.trim()}T12:00:00+08:00`)
    : new Date(`${dateStr}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

interface CoupleIdentityBlockProps {
  groomName: string;
  brideName: string;
  groomAge?: number | null;
  brideAge?: number | null;
  registrationNo?: string;
  municipalityName?: string;
  sessionDateLabel?: string;
  indexNumber?: number;
  dragHandle?: boolean;
  topLeftBadge?: React.ReactNode;
  topRightBadge?: React.ReactNode;
  statusChips?: React.ReactNode;
}

const CoupleIdentityBlock: React.FC<CoupleIdentityBlockProps> = ({
  groomName,
  brideName,
  groomAge,
  brideAge,
  registrationNo,
  municipalityName,
  sessionDateLabel,
  indexNumber,
  dragHandle = false,
  topLeftBadge,
  topRightBadge,
  statusChips,
}) => {
  const renderAgePill = (age?: number | null) => {
    if (age === null || age === undefined) return null;
    const isYoung = age <= 25;
    return (
      <span
        className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-mono-tabular font-semibold shrink-0 border ${
          isYoung
            ? 'bg-amber-50 border-amber-200 text-amber-900'
            : 'bg-slate-50 border-slate-200 text-slate-600'
        }`}
        title={isYoung ? 'Aged 25 or below (requires Afternoon PMC)' : undefined}
      >
        {age} yrs
      </span>
    );
  };

  return (
    <div className="space-y-2.5 min-w-0">
      {/* Top Meta Strip: Index / Reg No / Municipality / Track */}
      {(indexNumber !== undefined ||
        dragHandle ||
        registrationNo ||
        municipalityName ||
        sessionDateLabel ||
        topLeftBadge ||
        topRightBadge) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {dragHandle && (
              <GripVertical
                className="w-3.5 h-3.5 text-slate-400 shrink-0 -ml-0.5"
                aria-hidden="true"
              />
            )}
            {indexNumber !== undefined && (
              <span className="px-1.5 py-0.5 rounded-md bg-slate-900 text-white font-mono-tabular text-[10.5px] font-bold shrink-0">
                #{String(indexNumber).padStart(2, '0')}
              </span>
            )}
            {topLeftBadge}
            {registrationNo && (
              <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/80 text-slate-700 font-mono-tabular text-[10.5px] font-semibold">
                {registrationNo}
              </span>
            )}
            {municipalityName && (
              <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600 text-[10.5px] font-medium">
                {municipalityName}
              </span>
            )}
            {sessionDateLabel && (
              <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600 font-mono-tabular text-[10.5px] font-medium">
                {sessionDateLabel}
              </span>
            )}
          </div>
          {topRightBadge && <div className="shrink-0">{topRightBadge}</div>}
        </div>
      )}

      {/* Spacious Stacked Groom & Bride Name Rows (Never Crushed or Clipped) */}
      <div className="space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <span
              className="w-5 h-5 mt-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 text-[10px] font-extrabold inline-flex items-center justify-center shrink-0"
              title="Groom"
            >
              G
            </span>
            <p className="text-[13px] sm:text-[13.5px] font-bold text-slate-900 leading-snug break-words">
              {groomName}
            </p>
          </div>
          {renderAgePill(groomAge)}
        </div>

        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <span
              className="w-5 h-5 mt-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-800 text-[10px] font-extrabold inline-flex items-center justify-center shrink-0"
              title="Bride"
            >
              B
            </span>
            <p className="text-[13px] sm:text-[13.5px] font-bold text-slate-900 leading-snug break-words">
              {brideName}
            </p>
          </div>
          {renderAgePill(brideAge)}
        </div>
      </div>

      {/* Semantic Status Chips */}
      {statusChips && <div className="flex flex-wrap items-center gap-1.5">{statusChips}</div>}
    </div>
  );
};

export const PMOCHub: React.FC<PMOCHubProps> = ({
  onOpenCertificateStudio,
  onGoToSchedules,
  onGoToCertificatesReleased,
  onGoToScheduledDone,
}) => {
  const {
    municipalities,
    visibleMunicipalities,
    activeMunicipalityId,
    isSuperAdmin,
    isMunicipalEncoder,
    isViewOnly,
    isMunicipalAssistant,
    isEffectiveDistrictSupervisor,
    isTempDistrictSupervisor,
    isEffectiveSandboxMode,
    isMunicipalityInSandbox,
    sessions,
    couples,
    counselors,
    counselorLendings,
    forms,
    activeForm,
    canOperateAsEncoderInMunicipality,
    canAssignCounselorsInMunicipality,
    enrollCoupleInSession,
    unenrollCoupleFromSession,
    rescheduleCoupleSession,
    assignCounselorToSession,
    removeCounselorFromSession,
    updateCoupleAttendance,
    updateCoupleCoreDetails,
    amendAndReissueCoupleCertificates,
    issueCoupleCertificate,
    markCertificatePrinted,
    refreshAll,
    syncing,
    lastSyncedAt,
    idleScreensaverActive,
  } = useIUPOD();

  // Smart background auto-sync every 12 seconds so newly completed Part 2 couples appear live in Column 1
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden' || idleScreensaverActive) return;
      void refreshAll({ silent: true, minIntervalMs: 10000 });
    }, 12000);
    return () => window.clearInterval(id);
  }, [refreshAll, idleScreensaverActive]);

  const prefersReducedMotion = useReducedMotion();

  const canOperateCouplesInMuni = (muniId: string): boolean => {
    if (isSuperAdmin) return true;
    if (isMunicipalAssistant) return true; // Assistant is strictly locked to home municipality in context
    return canOperateAsEncoderInMunicipality(muniId);
  };

  const canMoveCouplesToPmcInMuni = (muniId: string): boolean => {
    if (isSuperAdmin) return true;
    if (isMunicipalAssistant) return false;
    return canOperateAsEncoderInMunicipality(muniId);
  };

  const canOpenStudioInMuni = (muniId: string): boolean =>
    Boolean(onOpenCertificateStudio) &&
    !isMunicipalAssistant &&
    (isSuperAdmin || canOperateAsEncoderInMunicipality(muniId));

  const canDragDeckCounselors =
    activeMunicipalityId !== 'all'
      ? canAssignCounselorsInMunicipality(activeMunicipalityId)
      : isSuperAdmin || isEffectiveDistrictSupervisor || (!isViewOnly && !isMunicipalAssistant);

  const visibleMuniIdSet = useMemo(
    () => new Set(visibleMunicipalities.map((m) => m.id)),
    [visibleMunicipalities]
  );

  const muniById = useMemo(
    () => new Map(municipalities.map((m) => [m.id, m])),
    [municipalities]
  );

  const scopedSessionsInScope = useMemo(() => {
    return activeMunicipalityId === 'all'
      ? isSuperAdmin
        ? sessions
        : sessions.filter((s) => visibleMuniIdSet.has(s.municipalityId))
      : sessions.filter((s) => s.municipalityId === activeMunicipalityId);
  }, [sessions, activeMunicipalityId, isSuperAdmin, visibleMuniIdSet]);

  const pendingApprovalCount = useMemo(
    () => scopedSessionsInScope.filter((s) => Boolean(s.pendingApproval)).length,
    [scopedSessionsInScope]
  );

  // Live Philippines (Asia/Manila) calendar date — ticks every 60s so settled sessions
  // transfer out of PMOC Hub automatically once midnight PH time passes.
  const [manilaTodayIso, setManilaTodayIso] = useState<string>(() => getManilaTodayIso());
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getManilaTodayIso();
      setManilaTodayIso((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const couplesById = useMemo(
    () => new Map(couples.map((c) => [c.id, c])),
    [couples]
  );

  const sessionArchiveEvalMap = useMemo(() => {
    const map = new Map<string, SessionArchiveEvaluation>();
    for (const s of scopedSessionsInScope) {
      map.set(s.id, evaluateSessionArchiveStatus(s, couplesById, manilaTodayIso));
    }
    return map;
  }, [scopedSessionsInScope, couplesById, manilaTodayIso]);

  const scheduledDoneCount = useMemo(() => {
    let count = 0;
    for (const s of scopedSessionsInScope) {
      if (sessionArchiveEvalMap.get(s.id)?.isScheduledDone) count += 1;
    }
    return count;
  }, [scopedSessionsInScope, sessionArchiveEvalMap]);

  const scopedSessions = useMemo(() => {
    const base = scopedSessionsInScope.filter((s) => {
      if (s.pendingApproval) return false;
      if (sessionArchiveEvalMap.get(s.id)?.isScheduledDone) return false;
      return true;
    });

    return [...base].sort((a, b) => {
      const aCancelled = a.status === 'Cancelled' ? 1 : 0;
      const bCancelled = b.status === 'Cancelled' ? 1 : 0;
      if (aCancelled !== bCancelled) return aCancelled - bCancelled;

      // Surface past-date sessions that still have unchecked couples right at the top
      const aUnresolved = sessionArchiveEvalMap.get(a.id)?.needsResolutionInHub ? 0 : 1;
      const bUnresolved = sessionArchiveEvalMap.get(b.id)?.needsResolutionInHub ? 0 : 1;
      if (aUnresolved !== bUnresolved) return aUnresolved - bUnresolved;

      const aUpcoming = a.date >= manilaTodayIso ? 0 : 1;
      const bUpcoming = b.date >= manilaTodayIso ? 0 : 1;
      if (aUpcoming !== bUpcoming) return aUpcoming - bUpcoming;

      if (aUpcoming === 0) {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.startTime.localeCompare(b.startTime);
      }
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.startTime.localeCompare(a.startTime);
    });
  }, [scopedSessionsInScope, sessionArchiveEvalMap, manilaTodayIso]);

  const unresolvedPastCount = useMemo(
    () =>
      scopedSessions.filter((s) => Boolean(sessionArchiveEvalMap.get(s.id)?.needsResolutionInHub))
        .length,
    [scopedSessions, sessionArchiveEvalMap]
  );

  const scopedCouples = useMemo(() => {
    if (activeMunicipalityId === 'all') {
      if (isSuperAdmin) return couples;
      return couples.filter((c) => visibleMuniIdSet.has(c.municipalityId));
    }
    return couples.filter((c) => c.municipalityId === activeMunicipalityId);
  }, [couples, activeMunicipalityId, isSuperAdmin, visibleMuniIdSet]);

  const enrolledCoupleIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of sessions) {
      if (s.status === 'Cancelled') continue;
      for (const cid of s.enrolledCoupleIds) {
        set.add(cid);
      }
    }
    return set;
  }, [sessions]);

  const sessionForCouple = (cp: CoupleRecord): PMOCSession | null => {
    if (cp.scheduledSessionId) {
      const direct = sessions.find((s) => s.id === cp.scheduledSessionId);
      if (direct) return direct;
    }
    return sessions.find((s) => s.enrolledCoupleIds.includes(cp.id)) || null;
  };

  // Column & Counselor Deck filters
  const [mobileHubLane, setMobileHubLane] = useState<'queue' | 'schedules' | 'print'>('queue');
  const [col1Search, setCol1Search] = useState('');
  const [col2Search, setCol2Search] = useState('');
  const [col3TrackFilter, setCol3TrackFilter] = useState<PrintTrackFilter>('all');
  const [col3Search, setCol3Search] = useState('');
  const [counselorSearch, setCounselorSearch] = useState('');
  const [includeDistrictCounselors, setIncludeDistrictCounselors] = useState(
    isEffectiveDistrictSupervisor
  );

  useEffect(() => {
    if (isEffectiveDistrictSupervisor) {
      setIncludeDistrictCounselors(true);
    }
  }, [isEffectiveDistrictSupervisor]);

  // Drag-and-drop state (Couples -> Schedule & Counselors -> Schedule)
  const [draggingCoupleId, setDraggingCoupleId] = useState<string | null>(null);
  const [draggingCounselorId, setDraggingCounselorId] = useState<string | null>(null);
  const [dragOverSessionId, setDragOverSessionId] = useState<string | null>(null);
  const [dragOverCounselorTarget, setDragOverCounselorTarget] = useState<{
    sessionId: string;
    lane: 'orientation' | 'counseling';
  } | null>(null);
  const [busyEnrollId, setBusyEnrollId] = useState<string | null>(null);
  const [busyCounselorKey, setBusyCounselorKey] = useState<string | null>(null);

  // Flipped Big Schedule Card Modal state
  const [flippedSessionId, setFlippedSessionId] = useState<string | null>(null);
  const [attendanceSheetSessionId, setAttendanceSheetSessionId] = useState<string | null>(null);
  const [busyAttendanceId, setBusyAttendanceId] = useState<string | null>(null);
  const [busyBulkPmo, setBusyBulkPmo] = useState(false);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [draggingModalCoupleId, setDraggingModalCoupleId] = useState<string | null>(null);
  const [dragOverAfternoonZone, setDragOverAfternoonZone] = useState(false);
  const [draggingModalCounselorId, setDraggingModalCounselorId] = useState<string | null>(null);
  const [dragOverCounselorSidebarLane, setDragOverCounselorSidebarLane] = useState<
    'orientation' | 'counseling' | null
  >(null);
  const [showAfternoonCounselorAdd, setShowAfternoonCounselorAdd] = useState(false);

  // Printing & Certificate Release state
  const [busyIssueKey, setBusyIssueKey] = useState<string | null>(null);
  const [busyConfirmPrint, setBusyConfirmPrint] = useState(false);
  const [didTriggerBrowserPrint, setDidTriggerBrowserPrint] = useState(false);
  const [printModal, setPrintModal] = useState<{
    coupleId: string;
    certType: CertificateType;
    signatories: CertificateSignatorySnapshot[];
  } | null>(null);
  const [printQrDataUrl, setPrintQrDataUrl] = useState('');

  const [hubNotice, setHubNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
    studioCouple?: CoupleRecord;
    studioCertType?: CertificateType;
    showReleasedLink?: boolean;
    showScheduledDoneLink?: boolean;
  } | null>(null);

  // If staff settle the final couple on a past-date schedule while its modal is open,
  // automatically close the flipped card and confirm transfer to Certificates Released -> Scheduled Done.
  useEffect(() => {
    if (!flippedSessionId) return;
    const evalInfo = sessionArchiveEvalMap.get(flippedSessionId);
    if (evalInfo?.isScheduledDone) {
      const archivedSession = sessions.find((s) => s.id === flippedSessionId);
      setFlippedSessionId(null);
      setHubNotice({
        type: 'ok',
        text: `Schedule ${archivedSession?.sessionCode || ''} is now fully settled and has been transferred to Certificates Released → Scheduled Done.`,
        showScheduledDoneLink: Boolean(onGoToScheduledDone || onGoToCertificatesReleased),
      });
    }
  }, [
    flippedSessionId,
    sessionArchiveEvalMap,
    sessions,
    onGoToScheduledDone,
    onGoToCertificatesReleased,
  ]);

  // Reset modal-specific transient UI when switching flipped schedule
  useEffect(() => {
    setDraggingModalCoupleId(null);
    setDragOverAfternoonZone(false);
    setDraggingModalCounselorId(null);
    setDragOverCounselorSidebarLane(null);
    setShowAfternoonCounselorAdd(false);
  }, [flippedSessionId]);

  // Close flipped modal on Escape
  useEffect(() => {
    if (!flippedSessionId && !printModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (printModal) {
          setPrintModal(null);
        } else if (flippedSessionId) {
          setFlippedSessionId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flippedSessionId, printModal]);

  // COLUMN 1: Part 2 Completed & Unscheduled Couples
  const part2UnscheduledAll = useMemo(() => {
    return scopedCouples
      .filter((cp) => {
        if (!isCouplePart2Completed(cp)) return false;
        if (cp.scheduledSessionId && sessions.some((s) => s.id === cp.scheduledSessionId && s.status !== 'Cancelled')) {
          return false;
        }
        if (enrolledCoupleIdSet.has(cp.id)) return false;
        return true;
      })
      .sort((a, b) => {
        const aTime = a.intake.part2BrideSubmittedAt || a.intake.part2GroomSubmittedAt || a.updatedAt;
        const bTime = b.intake.part2BrideSubmittedAt || b.intake.part2GroomSubmittedAt || b.updatedAt;
        return bTime.localeCompare(aTime);
      });
  }, [scopedCouples, sessions, enrolledCoupleIdSet]);

  const col1Couples = useMemo(() => {
    const q = col1Search.trim().toLowerCase();
    if (!q) return part2UnscheduledAll;
    return part2UnscheduledAll.filter((cp) => {
      const mName = muniById.get(cp.municipalityId)?.name || '';
      return (
        cp.groomLabel.toLowerCase().includes(q) ||
        cp.brideLabel.toLowerCase().includes(q) ||
        cp.registrationNo.toLowerCase().includes(q) ||
        mName.toLowerCase().includes(q)
      );
    });
  }, [part2UnscheduledAll, col1Search, muniById]);

  // COLUMN 2: Available Schedules
  const col2Sessions = useMemo(() => {
    const q = col2Search.trim().toLowerCase();
    if (!q) return scopedSessions;
    return scopedSessions.filter((s) => {
      const mName = muniById.get(s.municipalityId)?.name || '';
      return (
        s.sessionCode.toLowerCase().includes(q) ||
        s.date.toLowerCase().includes(q) ||
        s.venue.toLowerCase().includes(q) ||
        s.track.toLowerCase().includes(q) ||
        mName.toLowerCase().includes(q)
      );
    });
  }, [scopedSessions, col2Search, muniById]);

  // COLUMN 3: Ready to Print (attendance confirmed, NOT yet confirmed printed)
  const readyToPrintAll = useMemo<ReadyToPrintItem[]>(() => {
    const items: ReadyToPrintItem[] = [];
    for (const cp of scopedCouples) {
      const att = cp.intake.sessionAttendance;
      const cpSession = sessionForCouple(cp);

      if (att?.orientationAttended) {
        const pmoCert = getActiveCertForTrack(cp, 'orientation');
        if (!pmoCert?.printedAt) {
          items.push({
            key: `${cp.id}-orientation`,
            couple: cp,
            certType: 'orientation',
            cert: pmoCert,
            session: cpSession,
            attendedAt: att.orientationAttendedAt || cp.updatedAt,
          });
        }
      }

      if (att?.counselingAttended) {
        const pmcCert = getActiveCertForTrack(cp, 'counseling');
        if (!pmcCert?.printedAt) {
          items.push({
            key: `${cp.id}-counseling`,
            couple: cp,
            certType: 'counseling',
            cert: pmcCert,
            session: cpSession,
            attendedAt: att.counselingAttendedAt || cp.updatedAt,
          });
        }
      }
    }

    return items.sort((a, b) => (b.attendedAt || '').localeCompare(a.attendedAt || ''));
  }, [scopedCouples, sessions]);

  const col3Items = useMemo(() => {
    const q = col3Search.trim().toLowerCase();
    return readyToPrintAll.filter((item) => {
      if (col3TrackFilter !== 'all' && item.certType !== col3TrackFilter) return false;
      if (!q) return true;
      const mName = muniById.get(item.couple.municipalityId)?.name || '';
      return (
        item.couple.groomLabel.toLowerCase().includes(q) ||
        item.couple.brideLabel.toLowerCase().includes(q) ||
        item.couple.registrationNo.toLowerCase().includes(q) ||
        (item.cert?.controlNumber || '').toLowerCase().includes(q) ||
        mName.toLowerCase().includes(q)
      );
    });
  }, [readyToPrintAll, col3TrackFilter, col3Search, muniById]);

  const releasedCount = useMemo(() => {
    let count = 0;
    for (const cp of scopedCouples) {
      const pmo = getActiveCertForTrack(cp, 'orientation');
      const pmc = getActiveCertForTrack(cp, 'counseling');
      if (pmo?.printedAt) count += 1;
      if (pmc?.printedAt) count += 1;
    }
    return count;
  }, [scopedCouples]);

  const totalEnrolledAcrossActiveSessions = useMemo(() => {
    return scopedSessions
      .filter((s) => s.status !== 'Cancelled')
      .reduce((sum, s) => sum + s.enrolledCoupleIds.length, 0);
  }, [scopedSessions]);

  // Scoped active counselors for the PMOC Hub Draggable Counselor Deck
  const activeScopeDistrict = useMemo(() => {
    if (activeMunicipalityId !== 'all') {
      return muniById.get(activeMunicipalityId)?.district || null;
    }
    return null;
  }, [activeMunicipalityId, muniById]);

  const lentToActiveMuniMap = useMemo(() => {
    const map = new Map<string, (typeof counselorLendings)[number]>();
    for (const l of counselorLendings) {
      if (activeMunicipalityId === 'all') {
        if (isSuperAdmin || visibleMuniIdSet.has(l.toMunicipalityId)) {
          if (!map.has(l.counselorId)) map.set(l.counselorId, l);
        }
      } else if (l.toMunicipalityId === activeMunicipalityId) {
        map.set(l.counselorId, l);
      }
    }
    return map;
  }, [counselorLendings, activeMunicipalityId, isSuperAdmin, visibleMuniIdSet]);

  const municipalDeckCounselors = useMemo(() => {
    return counselors
      .filter((c) => {
        if (c.status !== 'Active') return false;
        if (activeMunicipalityId === 'all') {
          return isSuperAdmin
            ? true
            : visibleMuniIdSet.has(c.municipalityId) || lentToActiveMuniMap.has(c.id);
        }
        return c.municipalityId === activeMunicipalityId || lentToActiveMuniMap.has(c.id);
      })
      .sort((a, b) => {
        const aLocal =
          activeMunicipalityId === 'all' || a.municipalityId === activeMunicipalityId ? 0 : 1;
        const bLocal =
          activeMunicipalityId === 'all' || b.municipalityId === activeMunicipalityId ? 0 : 1;
        if (aLocal !== bLocal) return aLocal - bLocal;
        return a.name.localeCompare(b.name);
      });
  }, [counselors, activeMunicipalityId, isSuperAdmin, visibleMuniIdSet, lentToActiveMuniMap]);

  const districtDeckCounselors = useMemo(() => {
    if (!activeScopeDistrict) return municipalDeckCounselors;
    const districtMuniIds = new Set(
      municipalities.filter((m) => m.district === activeScopeDistrict).map((m) => m.id)
    );
    return counselors
      .filter(
        (c) =>
          c.status === 'Active' &&
          (districtMuniIds.has(c.municipalityId) || lentToActiveMuniMap.has(c.id))
      )
      .sort((a, b) => {
        const aRank =
          a.municipalityId === activeMunicipalityId ? 0 : lentToActiveMuniMap.has(a.id) ? 1 : 2;
        const bRank =
          b.municipalityId === activeMunicipalityId ? 0 : lentToActiveMuniMap.has(b.id) ? 1 : 2;
        if (aRank !== bRank) return aRank - bRank;
        return a.name.localeCompare(b.name);
      });
  }, [
    counselors,
    municipalities,
    activeScopeDistrict,
    activeMunicipalityId,
    municipalDeckCounselors,
    lentToActiveMuniMap,
  ]);

  const deckCounselors = useMemo(() => {
    const base =
      includeDistrictCounselors && districtDeckCounselors.length > municipalDeckCounselors.length
        ? districtDeckCounselors
        : municipalDeckCounselors;
    const q = counselorSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((c) => {
      const mName = muniById.get(c.municipalityId)?.name || '';
      return (
        c.name.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q) ||
        (c.accreditationNumber || '').toLowerCase().includes(q) ||
        mName.toLowerCase().includes(q)
      );
    });
  }, [
    includeDistrictCounselors,
    districtDeckCounselors,
    municipalDeckCounselors,
    counselorSearch,
    muniById,
  ]);

  const draggingCouple = useMemo(
    () => (draggingCoupleId ? couples.find((c) => c.id === draggingCoupleId) || null : null),
    [draggingCoupleId, couples]
  );

  const draggingCounselor = useMemo(
    () => (draggingCounselorId ? counselors.find((c) => c.id === draggingCounselorId) || null : null),
    [draggingCounselorId, counselors]
  );

  // Assign couple to schedule (via drag-drop OR accessible dropdown)
  const handleAssignCoupleToSession = async (session: PMOCSession, coupleId: string) => {
    if (!canOperateCouplesInMuni(session.municipalityId)) return;
    const couple = couples.find((c) => c.id === coupleId);
    if (!couple) return;
    setHubNotice(null);

    if (session.status === 'Cancelled') {
      setHubNotice({
        type: 'err',
        text: `Schedule ${session.sessionCode} is cancelled and cannot accept couples.`,
      });
      return;
    }

    if (couple.municipalityId !== session.municipalityId) {
      const coupleMuni = muniById.get(couple.municipalityId)?.name || 'their municipality';
      const sessionMuni = muniById.get(session.municipalityId)?.name || 'this schedule';
      setHubNotice({
        type: 'err',
        text: `Cannot place ${couple.groomLabel} & ${couple.brideLabel} (${coupleMuni}) into ${session.sessionCode} (${sessionMuni}). Drop onto a schedule in ${coupleMuni}.`,
      });
      return;
    }

    if (couple.status === 'Conflict Detected') {
      setHubNotice({
        type: 'err',
        text: `Resolve the Part 1 discrepancy for ${couple.groomLabel} & ${couple.brideLabel} first before scheduling.`,
      });
      return;
    }

    if (
      !session.enrolledCoupleIds.includes(couple.id) &&
      session.enrolledCoupleIds.length >= session.maxCapacity
    ) {
      setHubNotice({
        type: 'err',
        text: `Schedule ${session.sessionCode} is already at full capacity (${session.maxCapacity}/${session.maxCapacity}).`,
      });
      return;
    }

    setBusyEnrollId(couple.id);
    await enrollCoupleInSession(session.id, couple.id);
    setBusyEnrollId(null);
    setHubNotice({
      type: 'ok',
      text: `${couple.groomLabel} & ${couple.brideLabel} assigned to ${session.sessionCode} (${session.date}). Click the schedule card to confirm attendance.`,
    });
  };

  // Assign counselor to schedule (Morning Orientation PMO or Afternoon Counseling PMC)
  const handleAssignCounselorToSchedule = async (
    session: PMOCSession,
    counselorId: string,
    preferredLane?: 'orientation' | 'counseling'
  ) => {
    if (!canAssignCounselorsInMunicipality(session.municipalityId)) return;
    const counselor = counselors.find((c) => c.id === counselorId);
    if (!counselor) return;
    setHubNotice(null);

    if (session.status === 'Cancelled') {
      setHubNotice({
        type: 'err',
        text: `Schedule ${session.sessionCode} is cancelled and cannot accept counselor assignments.`,
      });
      return;
    }

    const team = resolveSessionTeamCounselors(session, counselors);
    const alreadyInPmo = team.orientation.some((c) => c.id === counselor.id);
    const alreadyInPmc = team.counseling.some((c) => c.id === counselor.id);
    const targetLane: 'orientation' | 'counseling' =
      preferredLane || (alreadyInPmo && !alreadyInPmc ? 'counseling' : 'orientation');

    const busyKey = `${session.id}-${counselor.id}-${targetLane}`;
    setBusyCounselorKey(busyKey);
    const res = await assignCounselorToSession(session.id, counselor.id, targetLane);
    setBusyCounselorKey(null);

    if (!res.success) {
      setHubNotice({
        type: 'err',
        text: res.error || 'Could not assign counselor to schedule.',
      });
      return;
    }

    const laneLabel =
      targetLane === 'counseling' ? 'Afternoon Counseling (PMC)' : 'Morning Orientation (PMO)';

    if (res.alreadyAssigned) {
      setHubNotice({
        type: 'ok',
        text: `${counselor.name} is already assigned to ${laneLabel} for ${session.sessionCode}.`,
      });
      return;
    }

    // Check if the counselor is also scheduled in another municipality on the same date
    const otherSession = sessions.find(
      (s) =>
        s.id !== session.id &&
        s.status !== 'Cancelled' &&
        s.date === session.date &&
        ((s.orientationCounselorIds || []).includes(counselor.id) ||
          (s.counselingCounselorIds || []).includes(counselor.id) ||
          s.leadCounselorId === counselor.id)
    );
    const otherMuniName = otherSession
      ? muniById.get(otherSession.municipalityId)?.name || 'another municipality'
      : null;

    setHubNotice({
      type: 'ok',
      text: otherMuniName
        ? `Assigned ${counselor.name} to ${laneLabel} on ${session.sessionCode} (${session.date}). Note: also booked in ${otherMuniName} on this date.`
        : `Assigned ${counselor.name} to ${laneLabel} on ${session.sessionCode} (${session.date}).`,
    });
  };

  const handleRemoveCounselorFromSchedule = async (
    session: PMOCSession,
    counselorId: string,
    lane: 'orientation' | 'counseling'
  ) => {
    if (!canAssignCounselorsInMunicipality(session.municipalityId)) return;
    const counselor = counselors.find((c) => c.id === counselorId);
    setBusyCounselorKey(`${session.id}-${counselorId}-${lane}`);
    const res = await removeCounselorFromSession(session.id, counselorId, lane);
    setBusyCounselorKey(null);
    if (!res.success) {
      setHubNotice({
        type: 'err',
        text: res.error || 'Could not remove counselor from schedule.',
      });
      return;
    }
    const laneLabel =
      lane === 'counseling' ? 'Afternoon Counseling (PMC)' : 'Morning Orientation (PMO)';
    setHubNotice({
      type: 'ok',
      text: `Removed ${counselor?.name || 'counselor'} from ${laneLabel} on ${session.sessionCode}.`,
    });
  };

  // Move enrolled couple into Afternoon Counseling (PMC) via drag-and-drop or button
  const handleMoveCoupleToAfternoonPmc = async (cp: CoupleRecord) => {
    if (!canMoveCouplesToPmcInMuni(cp.municipalityId)) return;
    setHubNotice(null);
    setBusyAttendanceId(cp.id);
    const res = await updateCoupleAttendance(cp.id, { counselingAssigned: true });
    setBusyAttendanceId(null);
    if (!res.success) {
      setHubNotice({
        type: 'err',
        text: res.error || 'Could not move couple to Afternoon Counseling.',
      });
      return;
    }
    setHubNotice({
      type: 'ok',
      text: `Moved ${cp.groomLabel} & ${cp.brideLabel} into Afternoon Counseling (PMC). Check "PMC Attended" after the session to release their counseling certificate.`,
    });
  };

  const handleRemoveCoupleFromAfternoonPmc = async (cp: CoupleRecord) => {
    if (!canMoveCouplesToPmcInMuni(cp.municipalityId)) return;
    setHubNotice(null);
    setBusyAttendanceId(cp.id);
    const res = await updateCoupleAttendance(cp.id, {
      counselingAssigned: false,
      counselingAttended: false,
    });
    setBusyAttendanceId(null);
    if (!res.success) {
      setHubNotice({
        type: 'err',
        text: res.error || 'Could not remove couple from Afternoon Counseling.',
      });
      return;
    }
    setHubNotice({
      type: 'ok',
      text: `Removed ${cp.groomLabel} & ${cp.brideLabel} from the Afternoon Counseling (PMC) list.`,
    });
  };

  // Flipped Big Schedule Card resolved data
  const flippedSession = useMemo(
    () => (flippedSessionId ? sessions.find((s) => s.id === flippedSessionId) || null : null),
    [flippedSessionId, sessions]
  );

  const flippedSessionMuni = flippedSession
    ? muniById.get(flippedSession.municipalityId) || null
    : null;

  const flippedSessionTeam = flippedSession
    ? resolveSessionTeamCounselors(flippedSession, counselors)
    : { orientation: [], counseling: [] };

  const flippedEnrolledCouples = useMemo(() => {
    if (!flippedSession) return [];
    const byId = new Map(couples.map((c) => [c.id, c]));
    return flippedSession.enrolledCoupleIds
      .map((id) => byId.get(id))
      .filter((c): c is CoupleRecord => Boolean(c))
      .sort((a, b) => a.groomLabel.localeCompare(b.groomLabel));
  }, [flippedSession, couples]);

  const flippedSessionDateRef = useMemo(
    () => parseSessionDateRef(flippedSession?.date),
    [flippedSession?.date]
  );

  const flippedAfternoonPmcCouples = useMemo(() => {
    return flippedEnrolledCouples.filter(
      (cp) =>
        isMandatoryCounselingCouple(cp, flippedSessionDateRef) ||
        Boolean(cp.intake.sessionAttendance?.counselingAssigned) ||
        Boolean(cp.intake.sessionAttendance?.counselingAttended)
    );
  }, [flippedEnrolledCouples, flippedSessionDateRef]);

  const flippedAfternoonPmcIdSet = useMemo(
    () => new Set(flippedAfternoonPmcCouples.map((c) => c.id)),
    [flippedAfternoonPmcCouples]
  );

  const flippedHasAfternoonSection = useMemo(() => {
    if (!flippedSession) return false;
    return (
      flippedAfternoonPmcCouples.length > 0 ||
      flippedSessionTeam.counseling.length > 0 ||
      flippedSession.track.includes('Counseling') ||
      showAfternoonCounselorAdd
    );
  }, [
    flippedSession,
    flippedAfternoonPmcCouples.length,
    flippedSessionTeam.counseling.length,
    showAfternoonCounselorAdd,
  ]);

  const flippedAvailableCounselorsPool = useMemo(() => {
    if (!flippedSession) return [];
    const sessionMuni = muniById.get(flippedSession.municipalityId);
    const districtMuniIds = sessionMuni
      ? new Set(
          municipalities
            .filter((m) => m.district === sessionMuni.district)
            .map((m) => m.id)
        )
      : new Set([flippedSession.municipalityId]);
    const lentIdsForSessionMuni = new Set(
      counselorLendings
        .filter((l) => l.toMunicipalityId === flippedSession.municipalityId)
        .map((l) => l.counselorId)
    );

    return counselors
      .filter(
        (c) =>
          c.status === 'Active' &&
          (districtMuniIds.has(c.municipalityId) || lentIdsForSessionMuni.has(c.id))
      )
      .sort((a, b) => {
        const aRank =
          a.municipalityId === flippedSession.municipalityId
            ? 0
            : lentIdsForSessionMuni.has(a.id)
            ? 1
            : 2;
        const bRank =
          b.municipalityId === flippedSession.municipalityId
            ? 0
            : lentIdsForSessionMuni.has(b.id)
            ? 1
            : 2;
        if (aRank !== bRank) return aRank - bRank;
        return a.name.localeCompare(b.name);
      });
  }, [flippedSession, counselors, municipalities, muniById, counselorLendings]);

  const flippedCanOperateCouples = flippedSession
    ? canOperateCouplesInMuni(flippedSession.municipalityId)
    : false;
  const flippedCanMovePmc = flippedSession
    ? canMoveCouplesToPmcInMuni(flippedSession.municipalityId)
    : false;
  const flippedCanManageCounselors = flippedSession
    ? canAssignCounselorsInMunicipality(flippedSession.municipalityId)
    : false;

  const flippedUnconfirmedPmoCount = flippedEnrolledCouples.filter(
    (cp) => !cp.intake.sessionAttendance?.orientationAttended
  ).length;

  // Live clock tick (every 15s) while viewing a session so exact-time PMO & PMC locks unlock automatically
  const [attendanceClockMs, setAttendanceClockMs] = useState<number>(() => Date.now());
  const [superAdminOverrideSessions, setSuperAdminOverrideSessions] = useState<Record<string, boolean>>({});
  const [sandboxSimulateSessions, setSandboxSimulateSessions] = useState<Record<string, boolean>>({});
  const [confirmingOverrideSessionId, setConfirmingOverrideSessionId] = useState<string | null>(null);

  // Inline Edit Applicant Details (Name, Birthday, Address) modal state inside PMOC Hub
  const [editDetailsTarget, setEditDetailsTarget] = useState<{
    couple: CoupleRecord;
    session: PMOCSession | null;
    groomName: string;
    brideName: string;
    groomBirthDate: string;
    brideBirthDate: string;
    groomAddress: string;
    brideAddress: string;
  } | null>(null);
  const [editDetailsBusy, setEditDetailsBusy] = useState(false);
  const [editDetailsError, setEditDetailsError] = useState<string | null>(null);
  const [correctReissueTarget, setCorrectReissueTarget] = useState<{
    couple: CoupleRecord;
    session: PMOCSession | null;
  } | null>(null);

  // 1-Click Reschedule Couple modal state
  const [rescheduleTarget, setRescheduleTarget] = useState<{
    session: PMOCSession;
    couple: CoupleRecord;
  } | null>(null);
  const [rescheduleReason, setRescheduleReason] = useState<string>('Absent / No-Show');
  const [rescheduleCustomNote, setRescheduleCustomNote] = useState<string>('');
  const [rescheduleBusy, setRescheduleBusy] = useState<boolean>(false);

  useEffect(() => {
    if (!flippedSessionId) {
      setConfirmingOverrideSessionId(null);
      return;
    }
    setAttendanceClockMs(Date.now());
    const id = window.setInterval(() => setAttendanceClockMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, [flippedSessionId]);

  const flippedIsSandboxSession = Boolean(
    flippedSession &&
      (flippedSession.isSandbox ||
        isEffectiveSandboxMode ||
        isMunicipalityInSandbox(flippedSession.municipalityId))
  );

  const flippedHasSuperAdminOverride = Boolean(
    isSuperAdmin && flippedSession && superAdminOverrideSessions[flippedSession.id]
  );

  const flippedHasSandboxSimulate = Boolean(
    flippedIsSandboxSession && flippedSession && sandboxSimulateSessions[flippedSession.id]
  );

  const flippedAttendanceWindow = useMemo(() => {
    if (!flippedSession) {
      return evaluateSessionAttendanceWindow(null, { track: 'orientation' });
    }
    return evaluateSessionAttendanceWindow(flippedSession, {
      track: 'orientation',
      isSandbox: flippedIsSandboxSession,
      sandboxSimulateTime: flippedHasSandboxSimulate,
      superAdminOverride: flippedHasSuperAdminOverride,
      now: new Date(attendanceClockMs),
    });
  }, [
    flippedSession,
    flippedIsSandboxSession,
    flippedHasSandboxSimulate,
    flippedHasSuperAdminOverride,
    attendanceClockMs,
  ]);

  const flippedPmcAttendanceWindow = useMemo(() => {
    if (!flippedSession) {
      return evaluateSessionAttendanceWindow(null, { track: 'counseling' });
    }
    return evaluateSessionAttendanceWindow(flippedSession, {
      track: 'counseling',
      isSandbox: flippedIsSandboxSession,
      sandboxSimulateTime: flippedHasSandboxSimulate,
      superAdminOverride: flippedHasSuperAdminOverride,
      now: new Date(attendanceClockMs),
    });
  }, [
    flippedSession,
    flippedIsSandboxSession,
    flippedHasSandboxSimulate,
    flippedHasSuperAdminOverride,
    attendanceClockMs,
  ]);

  const openEditApplicantDetailsModal = (cp: CoupleRecord, session: PMOCSession | null) => {
    const muni = muniById.get(cp.municipalityId) || null;
    const muniForm =
      forms.find((f) => f.municipalityId === cp.municipalityId) ||
      forms.find((f) => f.municipalityId === 'all') ||
      activeForm;
    const resolved = resolveCoupleCertificateData({
      couple: cp,
      formFields: muniForm?.fields || [],
      municipality: muni,
      design: muni?.certificateDesign || DEFAULT_CERTIFICATE_DESIGN,
      certType: 'orientation',
      session,
      issuedCert: null,
      signatories: [],
      isSandboxCert: Boolean(cp.isSandbox),
    });

    setEditDetailsError(null);
    setEditDetailsTarget({
      couple: cp,
      session,
      groomName: cp.groomLabel || cp.intake.groomName || resolved.groomName || '',
      brideName: cp.brideLabel || cp.intake.brideName || resolved.brideName || '',
      groomBirthDate: resolved.groomBirthDate || '',
      brideBirthDate: resolved.brideBirthDate || '',
      groomAddress: resolved.groomAddress || '',
      brideAddress: resolved.brideAddress || '',
    });
  };

  const handleSaveApplicantCoreDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDetailsTarget) return;
    setEditDetailsBusy(true);
    setEditDetailsError(null);
    const res = await updateCoupleCoreDetails(editDetailsTarget.couple.id, {
      groomName: editDetailsTarget.groomName,
      brideName: editDetailsTarget.brideName,
      groomBirthDate: editDetailsTarget.groomBirthDate,
      brideBirthDate: editDetailsTarget.brideBirthDate,
      groomAddress: editDetailsTarget.groomAddress,
      brideAddress: editDetailsTarget.brideAddress,
      scheduleDateIso: editDetailsTarget.session?.date,
    });
    setEditDetailsBusy(false);
    if (!res.success) {
      setEditDetailsError(res.error || 'Could not update applicant details.');
      return;
    }
    setHubNotice({
      type: 'ok',
      text: `Updated Name, Birthday & Address for ${editDetailsTarget.groomName.trim()} & ${editDetailsTarget.brideName.trim()}. Age recomputed based on PMOC schedule date and synced across all records.`,
    });
    setEditDetailsTarget(null);
  };

  const rescheduleCandidateSessions = useMemo(() => {
    if (!rescheduleTarget) return [];
    const todayIso = getLocalTodayIso();
    return sessions
      .filter(
        (s) =>
          s.id !== rescheduleTarget.session.id &&
          s.municipalityId === rescheduleTarget.session.municipalityId &&
          Boolean(s.isSandbox) === Boolean(rescheduleTarget.session.isSandbox) &&
          s.status !== 'Cancelled' &&
          !s.pendingApproval &&
          Boolean(s.date) &&
          s.date >= todayIso &&
          s.enrolledCoupleIds.length < s.maxCapacity
      )
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [rescheduleTarget, sessions]);

  const handleConfirmReschedule = async (targetSessionId: string | null) => {
    if (!rescheduleTarget) return;
    const combinedReason = rescheduleCustomNote.trim()
      ? `${rescheduleReason} — ${rescheduleCustomNote.trim()}`
      : rescheduleReason;
    setRescheduleBusy(true);
    setHubNotice(null);
    const res = await rescheduleCoupleSession({
      fromSessionId: rescheduleTarget.session.id,
      coupleId: rescheduleTarget.couple.id,
      targetSessionId,
      reason: combinedReason,
    });
    setRescheduleBusy(false);
    if (!res.success) {
      setHubNotice({
        type: 'err',
        text: res.error || 'Could not reschedule couple.',
      });
      return;
    }
    const targetSession = targetSessionId
      ? sessions.find((s) => s.id === targetSessionId) || null
      : null;
    setHubNotice({
      type: 'ok',
      text:
        res.mode === 'moved' && targetSession
          ? `Rescheduled ${rescheduleTarget.couple.groomLabel} & ${rescheduleTarget.couple.brideLabel} to ${targetSession.sessionCode} (${formatDateMmDdYyyy(targetSession.date)} · ${targetSession.startTime}). Their Live Couple Schedule has been updated automatically.`
          : `Returned ${rescheduleTarget.couple.groomLabel} & ${rescheduleTarget.couple.brideLabel} to the Part 2 Completed queue for rescheduling (${combinedReason}).`,
    });
    setRescheduleTarget(null);
    setRescheduleCustomNote('');
  };

  const handleConfirmAllPmoInFlipped = async () => {
    if (!flippedSession || !canOperateCouplesInMuni(flippedSession.municipalityId)) return;
    if (!flippedAttendanceWindow.allowed) {
      setHubNotice({ type: 'err', text: flippedAttendanceWindow.message });
      return;
    }
    const unconfirmed = flippedEnrolledCouples.filter(
      (cp) => !cp.intake.sessionAttendance?.orientationAttended
    );
    if (unconfirmed.length === 0) return;
    setBusyBulkPmo(true);
    setHubNotice(null);
    let confirmedCount = 0;
    let firstErr: string | null = null;
    for (const cp of unconfirmed) {
      const res = await updateCoupleAttendance(cp.id, {
        orientationAttended: true,
        sandboxSimulateTime: flippedHasSandboxSimulate,
        superAdminOverride: flippedHasSuperAdminOverride,
      });
      if (res.success) {
        confirmedCount += 1;
      } else if (!firstErr && res.error) {
        firstErr = res.error;
      }
    }
    setBusyBulkPmo(false);
    if (firstErr && confirmedCount === 0) {
      setHubNotice({ type: 'err', text: firstErr });
      return;
    }
    setHubNotice({
      type: 'ok',
      text: `Confirmed Morning Orientation (PMO) attendance for ${confirmedCount} couple(s) in ${flippedSession.sessionCode}. Their certificates are now in Ready to Print.`,
    });
  };

  // Issue (if Encoder) & Open Print Preview Modal
  const handleIssueOrPrintCertificate = async (
    cp: CoupleRecord,
    certType: CertificateType
  ) => {
    if (!canOperateCouplesInMuni(cp.municipalityId)) return;
    setHubNotice(null);

    const att = cp.intake.sessionAttendance;
    const attended =
      certType === 'counseling'
        ? Boolean(att?.counselingAttended)
        : Boolean(att?.orientationAttended);

    if (!attended) {
      setHubNotice({
        type: 'err',
        text: `Confirm ${
          certType === 'counseling' ? 'Counseling (PMC)' : 'Orientation (PMO)'
        } attendance first before printing the certificate.`,
      });
      return;
    }

    const cpSession = sessionForCouple(cp);
    const muniCounselors = counselors
      .filter((c) => c.municipalityId === cp.municipalityId)
      .sort((a, b) => a.name.localeCompare(b.name));
    const existingCert = getActiveCertForTrack(cp, certType);

    const resolvedSignatories = resolveInitialCertificateSignatories({
      certType,
      session: cpSession,
      municipalityCounselors: muniCounselors,
      allCounselors: counselors,
      issuedCert: existingCert,
    });

    if (existingCert) {
      setDidTriggerBrowserPrint(false);
      setPrintModal({
        coupleId: cp.id,
        certType,
        signatories: resolvedSignatories,
      });
      return;
    }

    // Assistant Encoders can print already-issued certificates but cannot mint/customize certificates
    if (isMunicipalAssistant) {
      setHubNotice({
        type: 'err',
        text: 'Only the Municipal Encoder can issue new certificates. Ask the Encoder to issue this certificate first.',
      });
      return;
    }

    // Validate minimum accredited counselors before minting (PMO >= 2, PMC >= 1)
    const minReq = getMinimumCounselorCount(certType);
    const accreditedCount = countAccreditedCounselors(resolvedSignatories);
    if (accreditedCount < minReq) {
      setHubNotice({
        type: 'err',
        text: `${
          certType === 'counseling' ? 'Counseling (PMC)' : 'Orientation (PMO)'
        } requires at least ${minReq} accredited counselor(s), but only ${accreditedCount} was resolved for this session/municipality. Assign counselors in Schedules or adjust signatories in Certificate Studio.`,
        studioCouple: canOpenStudioInMuni(cp.municipalityId) ? cp : undefined,
        studioCertType: canOpenStudioInMuni(cp.municipalityId) ? certType : undefined,
      });
      return;
    }

    const issueKey = `${cp.id}-${certType}`;
    setBusyIssueKey(issueKey);
    const res = await issueCoupleCertificate(cp.id, certType, {
      signatories: resolvedSignatories,
    });
    setBusyIssueKey(null);

    if (!res.success || !res.couple) {
      setHubNotice({
        type: 'err',
        text: res.error || 'Unable to issue certificate.',
        studioCouple: canOpenStudioInMuni(cp.municipalityId) ? cp : undefined,
        studioCertType: canOpenStudioInMuni(cp.municipalityId) ? certType : undefined,
      });
      return;
    }

    const minted = getActiveCertForTrack(res.couple, certType);
    setHubNotice({
      type: 'ok',
      text: `${
        minted ? `${getCertificateTypeLabel(minted)} (${minted.controlNumber})` : 'Certificate'
      } issued for ${cp.groomLabel} & ${cp.brideLabel}. Print and confirm release below.`,
    });

    setDidTriggerBrowserPrint(false);
    setPrintModal({
      coupleId: res.couple.id,
      certType,
      signatories: resolvedSignatories,
    });
  };

  // Resolve live certificate context for print modal
  const printPreviewContext = useMemo(() => {
    if (!printModal) return null;
    const cp = couples.find((c) => c.id === printModal.coupleId);
    if (!cp) return null;
    const muni = muniById.get(cp.municipalityId);
    if (!muni) return null;

    const cert = getActiveCertForTrack(cp, printModal.certType);
    const cpSession = sessionForCouple(cp);
    const design: CertificateDesign = {
      ...DEFAULT_CERTIFICATE_DESIGN,
      ...muni.certificateDesign,
      validityDays: normalizeValidityDays(muni.certificateDesign.validityDays),
    };
    const layout = cert?.customLayoutOverride
      ? cert.customLayoutOverride
      : getEffectiveCertificateLayout(design, printModal.certType, muni.name);

    const isSandboxCert = Boolean(
      isEffectiveSandboxMode ||
        cert?.isSandbox ||
        cert?.controlNumber?.toUpperCase().startsWith('SANDBOX-')
    );

    const matchedForm =
      forms.find((f) => f.municipalityId === muni.id) ||
      forms.find((f) => f.municipalityId === 'all') ||
      activeForm;

    const effectiveSignatories =
      cert?.signatoriesSnapshot && cert.signatoriesSnapshot.length > 0
        ? cert.signatoriesSnapshot
        : printModal.signatories;

    const coupleData = resolveCoupleCertificateData({
      couple: cp,
      formFields: matchedForm?.fields || [],
      municipality: muni,
      design,
      certType: printModal.certType,
      session: cpSession,
      issuedCert: cert,
      signatories: effectiveSignatories,
      isSandboxCert,
    });

    const logoUrls: [string | undefined, string | undefined, string | undefined] = [
      muni.logoUrl || undefined,
      design.additionalLogoUrls?.[0] || undefined,
      design.additionalLogoUrls?.[1] || undefined,
    ];

    const verifyUrl = cert
      ? buildCertificateVerificationUrl({
          controlNumber: cert.controlNumber,
          verificationHash: cert.verificationHash,
        })
      : buildCertificateVerificationUrl({
          controlNumber: 'PREVIEW-NOT-ISSUED',
          verificationHash: 'UPOD-PREVIEW',
        });

    return {
      couple: cp,
      municipality: muni,
      cert,
      layout,
      coupleData,
      logoUrls,
      signatories: effectiveSignatories,
      isSandboxCert,
      verifyUrl,
      certType: printModal.certType,
    };
  }, [printModal, couples, muniById, sessions, forms, activeForm, isEffectiveSandboxMode]);

  useEffect(() => {
    if (!printPreviewContext?.verifyUrl) {
      setPrintQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(printPreviewContext.verifyUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setPrintQrDataUrl(url);
      })
      .catch(() => {
        if (active) setPrintQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [printPreviewContext?.verifyUrl]);

  // Freeze exact visual format snapshot & move certificate to Certificates Released
  const handleConfirmPrintedAndRelease = async () => {
    if (
      !printPreviewContext ||
      !printPreviewContext.cert ||
      !canOperateCouplesInMuni(printPreviewContext.couple.municipalityId)
    ) {
      return;
    }

    const frozenSnapshot: ReleasedCertificateSnapshot = {
      layout: JSON.parse(JSON.stringify(printPreviewContext.layout)),
      logoUrls: [...printPreviewContext.logoUrls] as [
        string | undefined,
        string | undefined,
        string | undefined,
      ],
      municipalityName: printPreviewContext.municipality.name,
      municipalityProvince: printPreviewContext.municipality.province,
      municipalityDistrict: printPreviewContext.municipality.district,
      municipalityLogoUrl: printPreviewContext.municipality.logoUrl,
      coupleData: JSON.parse(JSON.stringify(printPreviewContext.coupleData)),
      signatories: JSON.parse(JSON.stringify(printPreviewContext.signatories)),
      verificationUrl: printPreviewContext.verifyUrl,
      isSandboxCert: printPreviewContext.isSandboxCert,
    };

    setBusyConfirmPrint(true);
    const res = await markCertificatePrinted(
      printPreviewContext.couple.id,
      printPreviewContext.certType,
      frozenSnapshot
    );
    setBusyConfirmPrint(false);

    if (!res.success) {
      setHubNotice({
        type: 'err',
        text: res.error || 'Failed to record printed certificate.',
      });
      return;
    }

    const label =
      printPreviewContext.certType === 'counseling'
        ? 'Counseling (PMC)'
        : 'Orientation (PMO)';
    const pairLabel = `${printPreviewContext.couple.groomLabel} & ${printPreviewContext.couple.brideLabel}`;
    const controlNo = printPreviewContext.cert.controlNumber;

    setPrintModal(null);
    setDidTriggerBrowserPrint(false);
    setHubNotice({
      type: 'ok',
      text: `${label} certificate (${controlNo}) for ${pairLabel} confirmed printed and transferred to Certificates Released with its exact layout preserved.`,
      showReleasedLink: Boolean(onGoToCertificatesReleased),
    });
  };

  return (
    <div className="space-y-5">
      {/* Frozen Header Bar */}
      <StickyTabHeader
        mobileTitle="PMOC Hub"
        mobileBadge={
          <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-mono-tabular font-bold text-emerald-800">
            {readyToPrintAll.length} Print
          </span>
        }
        mobileQuickActions={
          <button
            type="button"
            disabled={syncing}
            onClick={() => refreshAll()}
            className="p-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer disabled:opacity-60"
            title="Refresh"
            aria-label="Refresh PMOC Hub"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          </button>
        }
      >
        <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-emerald-700" />
              <span>PMOC Hub</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 hidden md:block">
              Drag Part 2–completed couples onto a PMOC schedule, flip any schedule card to confirm morning Orientation &amp; mandatory afternoon Counseling (≤25), then print and transfer to Certificates Released.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-900 whitespace-nowrap"
              title="Auto-syncs every 12 seconds so newly completed Part 2 couples arrive automatically"
            >
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-70" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600" />
              </span>
              <span>
                {syncing
                  ? 'Syncing...'
                  : lastSyncedAt
                  ? `Live Sync · ${lastSyncedAt}`
                  : 'Live Sync'}
              </span>
            </div>

            <button
              type="button"
              disabled={syncing}
              onClick={() => refreshAll()}
              className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={onGoToSchedules}
              className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Calendar className="w-3.5 h-3.5 text-sky-700" />
              <span>Manage Schedules</span>
            </button>

            {onGoToCertificatesReleased && (
              <button
                type="button"
                onClick={onGoToCertificatesReleased}
                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <FileBadge2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Certificates Released</span>
                <span className="font-mono-tabular text-slate-300">({releasedCount})</span>
              </button>
            )}
          </div>
        </div>
      </StickyTabHeader>

      {/* 4-Column Tabular Pipeline Strip */}
      <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200">
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Part 2 Queue (Unscheduled)</p>
            <p className="text-lg font-bold text-slate-900 font-mono-tabular mt-0.5">
              {part2UnscheduledAll.length}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Active Schedules · Enrolled</p>
            <p className="text-lg font-bold text-slate-900 font-mono-tabular mt-0.5">
              {scopedSessions.filter((s) => s.status !== 'Cancelled').length}
              <span className="text-xs font-normal text-slate-500">
                {' '}
                · {totalEnrolledAcrossActiveSessions} couples
              </span>
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Ready to Print</p>
            <p className="text-lg font-bold text-emerald-700 font-mono-tabular mt-0.5">
              {readyToPrintAll.length}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Printed &amp; Released</p>
            <p className="text-lg font-bold text-sky-700 font-mono-tabular mt-0.5">
              {releasedCount}
            </p>
          </div>
        </div>
      </div>

      {/* District Supervisor Read-Only + Cross-LGU Counselor Assignment Banner */}
      {isEffectiveDistrictSupervisor &&
        (activeMunicipalityId === 'all' || !canOperateCouplesInMuni(activeMunicipalityId)) && (
          <div className="no-print rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-950 flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="font-semibold">
                {isTempDistrictSupervisor
                  ? 'Temporary District Supervisor Mode:'
                  : 'District Supervisor Mode:'}
              </strong>{' '}
              Viewing{' '}
              <span className="font-semibold">
                {activeMunicipalityId === 'all'
                  ? 'all municipalities in your assigned district'
                  : muniById.get(activeMunicipalityId)?.name || 'this municipality'}
              </span>{' '}
              in read-only mode for couples, attendance, and certificate printing, with active cross-municipality counselor assignment.
            </div>
          </div>
        )}

      {/* Status Notice Banner */}
      {hubNotice && (
        <div
          className={`no-print rounded-xl p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 border ${
            hubNotice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <div className="flex items-start gap-2">
            {hubNotice.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            )}
            <span>{hubNotice.text}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {hubNotice.showScheduledDoneLink &&
              (onGoToScheduledDone || onGoToCertificatesReleased) && (
                <button
                  type="button"
                  onClick={onGoToScheduledDone || onGoToCertificatesReleased}
                  className="px-2.5 py-1 bg-indigo-700 hover:bg-indigo-800 text-white rounded-md font-semibold cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                >
                  <Archive className="w-3 h-3" />
                  <span>Open Scheduled Done</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            {hubNotice.showReleasedLink && onGoToCertificatesReleased && (
              <button
                type="button"
                onClick={onGoToCertificatesReleased}
                className="px-2.5 py-1 bg-emerald-800 hover:bg-emerald-900 text-white rounded-md font-semibold cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
              >
                <span>Open Certificates Released</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
            {hubNotice.studioCouple &&
              hubNotice.studioCertType &&
              canOpenStudioInMuni(hubNotice.studioCouple.municipalityId) && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenCertificateStudio?.(hubNotice.studioCouple!, hubNotice.studioCertType!)
                  }
                  className="px-2.5 py-1 bg-slate-900 text-white rounded-md font-semibold cursor-pointer whitespace-nowrap"
                >
                  Open Certificate Studio
                </button>
              )}
            <button
              type="button"
              onClick={() => setHubNotice(null)}
              className="text-slate-500 hover:text-slate-900 cursor-pointer"
              aria-label="Dismiss message"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* PARTNER COUNSELORS CARD DECK (DRAGGABLE ONTO SCHEDULE CARDS) */}
      <section className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-sky-700 shrink-0" />
              <span>Partner Counselors</span>
              <span className="font-mono-tabular text-xs font-semibold text-slate-500">
                ({deckCounselors.length})
              </span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {canDragDeckCounselors
                ? isEffectiveDistrictSupervisor
                  ? 'Drag any counselor from your district onto a schedule card in Column 2 to assign them to Morning Orientation (PMO) or Afternoon Counseling (PMC).'
                  : 'Drag any counselor card onto a schedule card in Column 2 to assign them to Morning Orientation (PMO) or Afternoon Counseling (PMC).'
                : 'Active partner counselors in this municipal scope. Municipal Encoders and District Supervisors manage counselor assignments.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {districtDeckCounselors.length > municipalDeckCounselors.length && (
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={includeDistrictCounselors}
                  onChange={(e) => setIncludeDistrictCounselors(e.target.checked)}
                  className="accent-slate-900"
                />
                <span>Include District Counselors</span>
              </label>
            )}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={counselorSearch}
                onChange={(e) => setCounselorSearch(e.target.value)}
                placeholder="Filter counselors..."
                className="w-44 pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>
        </div>

        <div className="p-3">
          {deckCounselors.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              {municipalDeckCounselors.length === 0
                ? 'No active counselors registered in this municipal scope yet.'
                : 'No counselors match your filter.'}
            </p>
          ) : (
            <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
              {deckCounselors.map((c) => {
                const isDraggingThis = draggingCounselorId === c.id;
                const cMuni = muniById.get(c.municipalityId);
                const lentRec = lentToActiveMuniMap.get(c.id);
                const isLentHere =
                  Boolean(lentRec) &&
                  (activeMunicipalityId === 'all' || c.municipalityId !== activeMunicipalityId);
                const isGuest =
                  activeMunicipalityId !== 'all' &&
                  c.municipalityId !== activeMunicipalityId &&
                  !isLentHere;

                return (
                  <div
                    key={c.id}
                    draggable={canDragDeckCounselors}
                    onDragStart={(e) => {
                      if (!canDragDeckCounselors) return;
                      e.dataTransfer.setData('text/plain', `counselor:${c.id}`);
                      e.dataTransfer.effectAllowed = 'copyMove';
                      setDraggingCoupleId(null);
                      setDraggingCounselorId(c.id);
                    }}
                    onDragEnd={() => {
                      setDraggingCounselorId(null);
                      setDragOverSessionId(null);
                      setDragOverCounselorTarget(null);
                    }}
                    className={`w-56 shrink-0 rounded-xl border p-2.5 bg-white transition flex items-center gap-2.5 select-none ${
                      isDraggingThis
                        ? 'opacity-50 border-sky-500 bg-sky-50/40'
                        : canDragDeckCounselors
                        ? 'border-slate-200 hover:border-sky-400 cursor-grab active:cursor-grabbing'
                        : 'border-slate-200'
                    }`}
                  >
                    <CounselorFaceFrame counselor={c} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-1">
                        <p className="text-xs font-bold text-slate-900 truncate leading-snug">
                          {c.name}
                        </p>
                        {canDragDeckCounselors && (
                          <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        )}
                      </div>
                      <p className="text-[10.5px] text-slate-600 truncate">
                        {c.title} · {c.department}
                      </p>
                      <p className="text-[10px] font-mono-tabular text-slate-500 truncate">
                        {c.accreditationNumber || c.accreditationLevel}
                        {isGuest && cMuni ? ` · ${cMuni.name}` : ''}
                      </p>
                      {isLentHere && cMuni && (
                        <p className="text-[10px] font-semibold text-sky-700 truncate">
                          Lent from {cMuni.name}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Native Mobile 3-Lane Switcher (< lg) so phone users switch cleanly between Queue, Schedules, and Print */}
      <div
        role="tablist"
        aria-label="PMOC Hub pipeline lanes"
        className="no-print lg:hidden grid grid-cols-3 gap-1 p-1 bg-white border border-slate-200 rounded-2xl shadow-2xs"
      >
        {(
          [
            { id: 'queue' as const, label: '1. Queue', count: part2UnscheduledAll.length },
            {
              id: 'schedules' as const,
              label: '2. Schedules',
              count: scopedSessions.filter((s) => s.status !== 'Cancelled').length,
            },
            { id: 'print' as const, label: '3. Print', count: readyToPrintAll.length },
          ] as const
        ).map((lane) => {
          const active = mobileHubLane === lane.id;
          return (
            <button
              key={lane.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMobileHubLane(lane.id)}
              className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="truncate">{lane.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {lane.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* 3-COLUMN DRAG-AND-DROP HUB BOARD */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* ============================================================
            COLUMN 1: PART 2 COMPLETED COUPLES (DRAGGABLE CARDS)
           ============================================================ */}
        <section
          className={`lg:col-span-4 bg-white border border-slate-200 rounded-xl flex-col overflow-hidden ${
            mobileHubLane === 'queue' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="px-4 py-3.5 border-b border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">1. Part 2 Completed</h2>
                <p className="text-[11px] text-slate-500">
                  Drag a couple card onto a schedule in Column 2
                </p>
              </div>
              <span className="font-mono-tabular text-xs font-bold text-slate-700">
                {part2UnscheduledAll.length}
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={col1Search}
                onChange={(e) => setCol1Search(e.target.value)}
                placeholder="Search couple or reg. no..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          <div className="p-3 space-y-2.5 max-h-[68vh] overflow-y-auto">
            {col1Couples.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-1.5">
                <p className="text-xs font-semibold text-slate-800">
                  {part2UnscheduledAll.length === 0
                    ? 'No unscheduled Part 2 couples waiting'
                    : 'No couples match your search'}
                </p>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {part2UnscheduledAll.length === 0
                    ? 'Once both Groom and Bride complete Part 2, their card moves automatically from Couple Pending to this queue.'
                    : 'Try clearing the search box.'}
                </p>
              </div>
            ) : (
              col1Couples.map((cp) => {
                const ages = resolveCouplePartnerAges(cp);
                const mandatoryPmc = isMandatoryCounselingCouple(cp);
                const hasConflict = cp.status === 'Conflict Detected';
                const muni = muniById.get(cp.municipalityId);
                const isDragging = draggingCoupleId === cp.id;
                const isBusy = busyEnrollId === cp.id;

                const compatibleSessions = scopedSessions.filter(
                  (s) =>
                    s.municipalityId === cp.municipalityId &&
                    s.status !== 'Cancelled' &&
                    s.date >= manilaTodayIso &&
                    s.enrolledCoupleIds.length < s.maxCapacity
                );
                const canOperateThisCouple = canOperateCouplesInMuni(cp.municipalityId);

                const rescheduleHist = cp.intake.rescheduleHistory || [];
                const latestReschedule =
                  rescheduleHist.length > 0 ? rescheduleHist[rescheduleHist.length - 1] : null;
                const hasChips = mandatoryPmc || Boolean(latestReschedule) || hasConflict;

                return (
                  <div
                    key={cp.id}
                    draggable={canOperateThisCouple && !hasConflict && !isBusy}
                    onDragStart={(e) => {
                      if (!canOperateThisCouple || hasConflict) return;
                      e.dataTransfer.setData('text/plain', `couple:${cp.id}`);
                      e.dataTransfer.effectAllowed = 'move';
                      setDraggingCounselorId(null);
                      setDraggingCoupleId(cp.id);
                    }}
                    onDragEnd={() => {
                      setDraggingCoupleId(null);
                      setDragOverSessionId(null);
                    }}
                    className={`rounded-xl border border-l-4 p-3.5 space-y-3 transition shadow-2xs ${
                      isDragging
                        ? 'opacity-50 border-emerald-500 border-l-emerald-600 bg-emerald-50/40'
                        : hasConflict
                        ? 'border-rose-200 border-l-rose-500 bg-rose-50/40'
                        : mandatoryPmc
                        ? 'border-slate-200 border-l-amber-500 bg-white hover:border-slate-300'
                        : 'border-slate-200 border-l-slate-400 bg-white hover:border-slate-300'
                    } ${canOperateThisCouple && !hasConflict ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  >
                    <CoupleIdentityBlock
                      groomName={cp.groomLabel}
                      brideName={cp.brideLabel}
                      groomAge={ages.groomAge}
                      brideAge={ages.brideAge}
                      registrationNo={cp.registrationNo}
                      municipalityName={activeMunicipalityId === 'all' ? muni?.name : undefined}
                      dragHandle={canOperateThisCouple && !hasConflict}
                      statusChips={
                        hasChips ? (
                          <>
                            {mandatoryPmc && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10.5px] font-semibold text-amber-900">
                                Mandatory Afternoon PMC (≤25)
                              </span>
                            )}
                            {latestReschedule && (
                              <span
                                title={`Last missed: ${formatDateMmDdYyyy(latestReschedule.fromDate)} — ${latestReschedule.reason}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10.5px] font-semibold text-amber-900"
                              >
                                <CalendarClock className="w-3 h-3 shrink-0" />
                                <span>
                                  Rescheduled ({rescheduleHist.length}×) · {latestReschedule.reason}
                                </span>
                              </span>
                            )}
                            {hasConflict && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-100 border border-rose-200 text-[10.5px] font-semibold text-rose-800">
                                Conflict Detected · Resolve in Couples tab
                              </span>
                            )}
                          </>
                        ) : undefined
                      }
                    />

                    {/* Accessible Click-to-Assign fallback + Edit Applicant Details */}
                    {canOperateThisCouple && (
                      <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2">
                        {!hasConflict && (
                          <select
                            aria-label={`Assign ${cp.groomLabel} & ${cp.brideLabel} to schedule`}
                            value=""
                            disabled={isBusy || compatibleSessions.length === 0}
                            onChange={(e) => {
                              const target = compatibleSessions.find(
                                (s) => s.id === e.target.value
                              );
                              if (target) {
                                void handleAssignCoupleToSession(target, cp.id);
                              }
                            }}
                            className="flex-1 min-w-0 min-h-[38px] sm:min-h-0 px-2.5 py-2 sm:py-1.5 text-xs sm:text-[11.5px] border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100/70 text-slate-700 font-medium cursor-pointer disabled:opacity-50 transition"
                          >
                            <option value="">
                              {isBusy
                                ? 'Assigning...'
                                : compatibleSessions.length === 0
                                ? 'No open schedule in municipality'
                                : 'Quick assign to schedule...'}
                            </option>
                            {compatibleSessions.map((s) => (
                              <option key={s.id} value={s.id}>
                                {formatDateMmDdYyyy(s.date)} · {s.sessionCode} ({s.enrolledCoupleIds.length}/
                                {s.maxCapacity})
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditApplicantDetailsModal(cp, null)}
                          title="Edit Name, Birthday & Address"
                          className="min-h-[38px] sm:min-h-0 px-2.5 py-2 sm:py-1.5 text-xs sm:text-[11.5px] font-semibold border border-slate-200 rounded-lg bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1 cursor-pointer shrink-0 transition"
                        >
                          <Pencil className="w-3 h-3 text-slate-500" />
                          <span>Edit</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* ============================================================
            COLUMN 2: AVAILABLE SCHEDULES (DROP TARGETS + FLIP CARDS)
           ============================================================ */}
        <section
          className={`lg:col-span-4 bg-white border border-slate-200 rounded-xl flex-col overflow-hidden ${
            mobileHubLane === 'schedules' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="px-4 py-3.5 border-b border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">2. Available Schedules</h2>
                <p className="text-[11px] text-slate-500">
                  Drop couples or counselors here · Click a card to open roster &amp; counselors
                </p>
              </div>
              <span className="font-mono-tabular text-xs font-bold text-slate-700">
                {col2Sessions.length}
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={col2Search}
                onChange={(e) => setCol2Search(e.target.value)}
                placeholder="Filter schedule code, date, venue..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>

            {unresolvedPastCount > 0 && (
              <div className="rounded-lg border border-rose-200 bg-rose-50/80 px-3 py-2 text-[11px] text-rose-950 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0 mt-0.5" />
                <span>
                  <strong className="font-mono-tabular">{unresolvedPastCount}</strong> past{' '}
                  {unresolvedPastCount === 1 ? 'schedule still has' : 'schedules still have'}{' '}
                  unchecked couples. Confirm attendance or revert no-shows to waitlist to transfer to{' '}
                  <strong>Scheduled Done</strong>.
                </span>
              </div>
            )}

            {scheduledDoneCount > 0 && (onGoToScheduledDone || onGoToCertificatesReleased) && (
              <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/60 px-3 py-2 text-[11px] text-indigo-950 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Archive className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                  <span className="truncate">
                    <strong className="font-mono-tabular">{scheduledDoneCount}</strong> finished{' '}
                    {scheduledDoneCount === 1 ? 'schedule' : 'schedules'} archived in{' '}
                    <strong>Scheduled Done</strong>
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onGoToScheduledDone || onGoToCertificatesReleased}
                  className="font-semibold text-indigo-800 hover:text-indigo-950 underline cursor-pointer shrink-0 inline-flex items-center gap-0.5"
                >
                  <span>View</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            )}

            {pendingApprovalCount > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950 flex items-center justify-between gap-2">
                <span>
                  <strong className="font-mono-tabular">{pendingApprovalCount}</strong> schedule{' '}
                  {pendingApprovalCount === 1 ? 'proposal' : 'proposals'} pending Encoder approval.
                </span>
                <button
                  type="button"
                  onClick={onGoToSchedules}
                  className="font-semibold text-amber-900 underline hover:text-amber-700 cursor-pointer shrink-0"
                >
                  Review
                </button>
              </div>
            )}
          </div>

          <div className="p-3 space-y-3 max-h-[68vh] overflow-y-auto">
            {col2Sessions.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <p className="text-xs font-semibold text-slate-800">No PMOC schedules found</p>
                <p className="text-[11px] text-slate-500">
                  Create a municipal PMOC schedule first so couples can be assigned.
                </p>
                <button
                  type="button"
                  onClick={onGoToSchedules}
                  className="mt-1 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Go to Schedules
                </button>
              </div>
            ) : (
              col2Sessions.map((session) => {
                const muni = muniById.get(session.municipalityId) || null;
                const team = resolveSessionTeamCounselors(session, counselors);
                const evalInfo = sessionArchiveEvalMap.get(session.id);
                const enrolledList =
                  evalInfo?.enrolledCouples ||
                  couples.filter((c) => session.enrolledCoupleIds.includes(c.id));
                const afternoonPmcCount = evalInfo?.pmcRequiredCount ?? 0;
                const pmoAttendedCount = evalInfo?.pmoAttendedCount ?? 0;
                const pmcAttendedCount = evalInfo?.pmcAttendedCount ?? 0;
                const needsResolutionInHub = Boolean(evalInfo?.needsResolutionInHub);
                const readyForEndOfDayTransfer = Boolean(evalInfo?.readyForEndOfDayTransfer);
                const unresolvedTotalCount = evalInfo?.unresolvedTotalCount ?? 0;

                const isCancelled = session.status === 'Cancelled';
                const isFull = session.enrolledCoupleIds.length >= session.maxCapacity;
                const isDragOver = dragOverSessionId === session.id;
                const isCompatibleCoupleDrag =
                  Boolean(draggingCouple) &&
                  !isCancelled &&
                  !isFull &&
                  draggingCouple!.municipalityId === session.municipalityId;
                const isIncompatibleCoupleDrag =
                  Boolean(draggingCouple) && !isCompatibleCoupleDrag;
                const canCounselorDropOnSession = canAssignCounselorsInMunicipality(
                  session.municipalityId
                );
                const canCoupleDropOnSession = canOperateCouplesInMuni(session.municipalityId);
                const isCounselorDragTarget =
                  Boolean(draggingCounselor) && canCounselorDropOnSession && !isCancelled;
                const isOverPmoLane =
                  dragOverCounselorTarget?.sessionId === session.id &&
                  dragOverCounselorTarget.lane === 'orientation';
                const isOverPmcLane =
                  dragOverCounselorTarget?.sessionId === session.id &&
                  dragOverCounselorTarget.lane === 'counseling';

                return (
                  <div
                    key={session.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setFlippedSessionId(session.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setFlippedSessionId(session.id);
                      }
                    }}
                    onDragOver={(e) => {
                      if (isCancelled) return;
                      if (isCounselorDragTarget) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'copy';
                        if (dragOverSessionId !== session.id) {
                          setDragOverSessionId(session.id);
                        }
                        return;
                      }
                      if (!canCoupleDropOnSession) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = isCompatibleCoupleDrag ? 'move' : 'none';
                      if (dragOverSessionId !== session.id) {
                        setDragOverSessionId(session.id);
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        if (dragOverSessionId === session.id) {
                          setDragOverSessionId(null);
                        }
                        if (dragOverCounselorTarget?.sessionId === session.id) {
                          setDragOverCounselorTarget(null);
                        }
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverSessionId(null);
                      setDragOverCounselorTarget(null);
                      const raw = e.dataTransfer.getData('text/plain') || '';
                      if (raw.startsWith('counselor:') || draggingCounselorId) {
                        const cid = raw.startsWith('counselor:')
                          ? raw.slice('counselor:'.length)
                          : draggingCounselorId || '';
                        setDraggingCounselorId(null);
                        if (cid) {
                          void handleAssignCounselorToSchedule(session, cid);
                        }
                        return;
                      }
                      const coupleId = raw.startsWith('couple:')
                        ? raw.slice('couple:'.length)
                        : raw || draggingCoupleId || '';
                      setDraggingCoupleId(null);
                      if (coupleId) {
                        void handleAssignCoupleToSession(session, coupleId);
                      }
                    }}
                    className={`rounded-xl border p-3.5 text-left transition cursor-pointer select-none space-y-2.5 ${
                      isDragOver && isCompatibleCoupleDrag
                        ? 'border-emerald-600 ring-2 ring-emerald-500/30 bg-emerald-50/50'
                        : isDragOver && isIncompatibleCoupleDrag
                        ? 'border-rose-400 ring-2 ring-rose-400/20 bg-rose-50/40'
                        : isDragOver && isCounselorDragTarget
                        ? 'border-sky-600 ring-2 ring-sky-500/30 bg-sky-50/40'
                        : isCounselorDragTarget
                        ? 'border-sky-300 border-dashed bg-sky-50/15'
                        : isCompatibleCoupleDrag
                        ? 'border-emerald-300 border-dashed bg-emerald-50/20'
                        : isCancelled
                        ? 'border-slate-200 bg-slate-50 opacity-70'
                        : needsResolutionInHub
                        ? 'border-rose-300 border-l-4 border-l-rose-500 bg-rose-50/35 hover:border-rose-400'
                        : readyForEndOfDayTransfer
                        ? 'border-emerald-300 border-l-4 border-l-emerald-500 bg-emerald-50/25 hover:border-emerald-400'
                        : 'border-slate-200 bg-white hover:border-slate-400'
                    }`}
                  >
                    {needsResolutionInHub && (
                      <div className="rounded-lg bg-rose-100/90 border border-rose-200 px-2.5 py-1.5 text-[10.5px] text-rose-950 flex items-center justify-between gap-2">
                        <span className="font-bold inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-rose-700 shrink-0" />
                          <span>
                            Action Needed · {unresolvedTotalCount} Unchecked
                          </span>
                        </span>
                        <span className="text-[10px] text-rose-800 font-medium">
                          Past date
                        </span>
                      </div>
                    )}
                    {!needsResolutionInHub && readyForEndOfDayTransfer && (
                      <div className="rounded-lg bg-emerald-100/80 border border-emerald-200 px-2.5 py-1.5 text-[10.5px] text-emerald-950 flex items-center justify-between gap-2">
                        <span className="font-bold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-700 shrink-0" />
                          <span>All Settled · Transfers after 12:00 AM PH</span>
                        </span>
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <MunicipalityLogoBadge municipality={muni} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 font-mono-tabular truncate">
                            {session.sessionCode}
                            {isCancelled && (
                              <span className="font-sans font-semibold text-rose-700 ml-1.5">
                                · Cancelled
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-600 truncate">
                            {muni?.name || 'LGU'} · {formatDateMmDdYyyy(session.date)}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <p
                          className={`text-xs font-bold font-mono-tabular ${
                            isFull ? 'text-amber-700' : 'text-slate-900'
                          }`}
                        >
                          {session.enrolledCoupleIds.length}/{session.maxCapacity}
                        </p>
                        <p className="text-[10px] text-slate-500">couples</p>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600 space-y-0.5">
                      <p className="flex items-center gap-1.5 font-mono-tabular">
                        <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>
                          {session.startTime} – {session.endTime}
                        </span>
                      </p>
                      <p className="flex items-center gap-1.5 truncate">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{session.venue}</span>
                      </p>
                    </div>

                    {/* Compact attendance & afternoon PMC telemetry line + Attendance Sheet trigger */}
                    <div className="pt-1 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600 font-mono-tabular">
                        PMO {pmoAttendedCount}/{enrolledList.length} · PMC {pmcAttendedCount}/
                        {afternoonPmcCount}
                      </span>
                      <div className="flex items-center gap-2">
                        {afternoonPmcCount > 0 && (
                          <span className="font-semibold text-amber-800">
                            {afternoonPmcCount} Afternoon PMC
                          </span>
                        )}
                        {!isCancelled && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAttendanceSheetSessionId(session.id);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                            title="Open printable PMOC Attendance Sheet"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Sheet</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {(team.orientation.length > 0 || team.counseling.length > 0) && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="pt-0.5"
                      >
                        <SessionCounselorMovingStrip
                          orientationCounselors={team.orientation}
                          counselingCounselors={team.counseling}
                        />
                      </div>
                    )}

                    {/* Direct Morning PMO / Afternoon PMC Drop Targets when dragging a Counselor */}
                    {isCounselorDragTarget && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="grid grid-cols-2 gap-1.5 pt-1"
                      >
                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = 'copy';
                            setDragOverSessionId(session.id);
                            setDragOverCounselorTarget({
                              sessionId: session.id,
                              lane: 'orientation',
                            });
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setDragOverSessionId(null);
                            setDragOverCounselorTarget(null);
                            const raw = e.dataTransfer.getData('text/plain') || '';
                            const cid = raw.startsWith('counselor:')
                              ? raw.slice('counselor:'.length)
                              : draggingCounselorId || '';
                            setDraggingCounselorId(null);
                            if (cid) {
                              void handleAssignCounselorToSchedule(session, cid, 'orientation');
                            }
                          }}
                          className={`rounded-lg border border-dashed px-2 py-2 text-center text-[10.5px] font-semibold transition ${
                            isOverPmoLane
                              ? 'border-emerald-600 bg-emerald-100 text-emerald-950'
                              : 'border-emerald-300 bg-emerald-50/70 text-emerald-800'
                          }`}
                        >
                          Drop → Morning (PMO)
                        </div>
                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = 'copy';
                            setDragOverSessionId(session.id);
                            setDragOverCounselorTarget({
                              sessionId: session.id,
                              lane: 'counseling',
                            });
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setDragOverSessionId(null);
                            setDragOverCounselorTarget(null);
                            const raw = e.dataTransfer.getData('text/plain') || '';
                            const cid = raw.startsWith('counselor:')
                              ? raw.slice('counselor:'.length)
                              : draggingCounselorId || '';
                            setDraggingCounselorId(null);
                            if (cid) {
                              void handleAssignCounselorToSchedule(session, cid, 'counseling');
                            }
                          }}
                          className={`rounded-lg border border-dashed px-2 py-2 text-center text-[10.5px] font-semibold transition ${
                            isOverPmcLane
                              ? 'border-sky-600 bg-sky-100 text-sky-950'
                              : 'border-sky-300 bg-sky-50/70 text-sky-800'
                          }`}
                        >
                          Drop → Afternoon (PMC)
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1 text-[11px] font-semibold text-emerald-800">
                      <span>
                        {isDragOver && isCompatibleCoupleDrag
                          ? 'Release to enroll couple here'
                          : isDragOver && isIncompatibleCoupleDrag
                          ? isFull
                            ? 'Session is full'
                            : 'Different municipality'
                          : isCounselorDragTarget
                          ? `Drop ${draggingCounselor?.name || 'counselor'} onto Morning or Afternoon`
                          : 'Click to open full schedule & counselors'}
                      </span>
                      <RotateCw className="w-3.5 h-3.5 shrink-0" />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* ============================================================
            COLUMN 3: READY TO PRINT CERTIFICATES
           ============================================================ */}
        <section
          className={`lg:col-span-4 bg-white border border-slate-200 rounded-xl flex-col overflow-hidden ${
            mobileHubLane === 'print' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="px-4 py-3.5 border-b border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">3. Ready to Print</h2>
                <p className="text-[11px] text-slate-500">
                  Attendance-confirmed certificates awaiting print release
                </p>
              </div>
              <span className="font-mono-tabular text-xs font-bold text-emerald-700">
                {readyToPrintAll.length}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200 text-[11px] shrink-0">
                {(
                  [
                    { id: 'all' as const, label: 'All' },
                    { id: 'orientation' as const, label: 'PMO' },
                    { id: 'counseling' as const, label: 'PMC' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCol3TrackFilter(t.id)}
                    className={`px-2 py-1 rounded-md font-semibold cursor-pointer transition ${
                      col3TrackFilter === t.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={col3Search}
                  onChange={(e) => setCol3Search(e.target.value)}
                  placeholder="Search couple..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>
          </div>

          <div className="p-3 space-y-2.5 max-h-[68vh] overflow-y-auto">
            {col3Items.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <p className="text-xs font-semibold text-slate-800">
                  {readyToPrintAll.length === 0
                    ? 'No unprinted certificates queued'
                    : 'No certificates match your filter'}
                </p>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {readyToPrintAll.length === 0
                    ? 'Click any schedule in Column 2 to confirm Orientation (PMO) or Counseling (PMC) attendance. Confirmed couples appear here immediately.'
                    : 'Try switching the track toggle or clearing the search box.'}
                </p>
                {onGoToCertificatesReleased && releasedCount > 0 && (
                  <button
                    type="button"
                    onClick={onGoToCertificatesReleased}
                    className="mt-1 px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileBadge2 className="w-3.5 h-3.5 text-emerald-700" />
                    <span>View {releasedCount} Released</span>
                  </button>
                )}
              </div>
            ) : (
              col3Items.map((item) => {
                const { couple, certType, cert, session } = item;
                const muni = muniById.get(couple.municipalityId);
                const isIssuing = busyIssueKey === item.key;
                const isPmc = certType === 'counseling';

                const ages = resolveCouplePartnerAges(
                  couple,
                  session ? parseSessionDateRef(session.date) : undefined
                );

                return (
                  <div
                    key={item.key}
                    className={`rounded-xl border border-l-4 bg-white p-3.5 space-y-3 hover:border-slate-300 transition shadow-2xs ${
                      isPmc
                        ? 'border-slate-200 border-l-sky-600'
                        : 'border-slate-200 border-l-emerald-600'
                    }`}
                  >
                    <CoupleIdentityBlock
                      groomName={couple.groomLabel}
                      brideName={couple.brideLabel}
                      groomAge={ages.groomAge}
                      brideAge={ages.brideAge}
                      registrationNo={couple.registrationNo}
                      municipalityName={activeMunicipalityId === 'all' ? muni?.name : undefined}
                      sessionDateLabel={session ? formatDateMmDdYyyy(session.date) : undefined}
                      topLeftBadge={
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                            isPmc
                              ? 'bg-sky-50 border-sky-200 text-sky-900'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          }`}
                        >
                          {isPmc ? 'Counseling (PMC)' : 'Orientation (PMO)'}
                        </span>
                      }
                      topRightBadge={
                        <span className="text-[10.5px] font-mono-tabular font-medium text-slate-500">
                          {cert ? cert.controlNumber : 'Attendance confirmed'}
                        </span>
                      }
                    />

                    {canOperateCouplesInMuni(couple.municipalityId) && (
                      <div className="flex items-center gap-2 pt-2.5 border-t border-slate-100">
                        {isMunicipalAssistant && !cert ? (
                          <span className="text-[11px] font-medium text-slate-500 py-1">
                            Awaiting Municipal Encoder issuance
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isIssuing}
                            onClick={() => handleIssueOrPrintCertificate(couple, certType)}
                            className={`flex-1 px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-50 ${
                              cert
                                ? isPmc
                                  ? 'bg-sky-700 hover:bg-sky-800 text-white'
                                  : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                : 'bg-slate-900 hover:bg-slate-800 text-white'
                            }`}
                          >
                            {isIssuing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Printer className="w-3.5 h-3.5" />
                            )}
                            <span>{cert ? 'Print & Release' : 'Issue & Print'}</span>
                          </button>
                        )}

                        {canOpenStudioInMuni(couple.municipalityId) && (
                          <button
                            type="button"
                            onClick={() => onOpenCertificateStudio?.(couple, certType)}
                            className="px-2.5 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                            title="Open in Certificate Studio"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Studio</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* ============================================================
          3D FLIPPING BIG SCHEDULE CARD MODAL
          Left: Morning Orientation + Draggable Afternoon Counseling
          Right: Assigned Counselor List (Divided by Afternoon if any)
         ============================================================ */}
      <AnimatePresence>
        {flippedSession && (
          <motion.div
            key="flipped-schedule-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setFlippedSessionId(null)}
            className="no-print fixed inset-0 z-40 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
            style={{ perspective: 1400 }}
          >
            <motion.div
              key={`flipped-card-${flippedSession.id}`}
              initial={
                prefersReducedMotion
                  ? { opacity: 0, scale: 0.96 }
                  : { opacity: 0, rotateY: -82, scale: 0.82 }
              }
              animate={
                prefersReducedMotion
                  ? { opacity: 1, scale: 1 }
                  : { opacity: 1, rotateY: 0, scale: 1 }
              }
              exit={
                prefersReducedMotion
                  ? { opacity: 0, scale: 0.96 }
                  : { opacity: 0, rotateY: 72, scale: 0.84 }
              }
              transition={{
                type: 'spring',
                stiffness: 240,
                damping: 26,
                mass: 0.9,
              }}
              style={{ transformStyle: 'preserve-3d' }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-6xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden"
            >
              {/* Big Schedule Card Header */}
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <MunicipalityLogoBadge municipality={flippedSessionMuni} size="md" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono-tabular text-sm font-bold text-slate-900">
                          {flippedSession.sessionCode}
                        </span>
                        <span>·</span>
                        <span className="font-semibold text-slate-700">
                          Municipality of {flippedSessionMuni?.name || 'LGU'}
                        </span>
                        <span>·</span>
                        <span>{flippedSession.track}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-slate-700">
                        <span className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold text-slate-900">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {formatDateMmDdYyyy(flippedSession.date)}
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          PMO {formatTime12hLabel(flippedSession.startTime)} – {formatTime12hLabel(flippedSession.endTime)}
                          {' · '}
                          <span className="text-sky-800 font-semibold">
                            PMC {formatTime12hLabel(getEffectivePmcStartTime(flippedSession))}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          {flippedSession.venue}
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold text-slate-900">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {flippedEnrolledCouples.length}/{flippedSession.maxCapacity} enrolled
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end md:self-start shrink-0">
                    {flippedSession.status !== 'Cancelled' && (
                      <button
                        type="button"
                        onClick={() => setAttendanceSheetSessionId(flippedSession.id)}
                        className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Printer className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Attendance Sheet</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setFlippedSessionId(null)}
                      className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 cursor-pointer"
                      aria-label="Close schedule card"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Big Card 2-Column Split Body: Left = Couples (Morning + Afternoon) | Right = Counselor List */}
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
                {/* LEFT MAIN COLUMN: MORNING ORIENTATION & AFTERNOON COUNSELING COUPLES */}
                <div className="lg:col-span-8 overflow-y-auto p-6 space-y-6">
                  {/* EXACT-TIME ATTENDANCE LOCK STATUS BANNER (PMO & PMC) */}
                  <div
                    className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
                      !flippedAttendanceWindow.allowed
                        ? 'bg-amber-50 border-amber-300 text-amber-950'
                        : flippedAttendanceWindow.reason === 'super_admin_override'
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-950'
                        : flippedAttendanceWindow.reason === 'sandbox_simulated'
                        ? 'bg-sky-50 border-sky-300 text-sky-950'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {!flippedAttendanceWindow.allowed ? (
                        <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      ) : flippedAttendanceWindow.reason === 'super_admin_override' ? (
                        <ShieldAlert className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
                      ) : flippedAttendanceWindow.reason === 'sandbox_simulated' ? (
                        <FlaskConical className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
                      ) : (
                        <Unlock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="font-bold leading-snug">
                          {!flippedAttendanceWindow.allowed
                            ? 'Attendance Checkboxes Hidden Until Exact PMOC Schedule Time'
                            : flippedAttendanceWindow.reason === 'super_admin_override'
                            ? 'Super Admin Early Attendance Override Active'
                            : flippedAttendanceWindow.reason === 'sandbox_simulated'
                            ? 'Sandbox Session-Time Simulation Active (PMO & PMC Unlocked)'
                            : !flippedPmcAttendanceWindow.allowed
                            ? 'Morning PMO Open · Afternoon PMC Pending Start Time'
                            : 'PMO & PMC Attendance Check-In Open'}
                        </p>
                        <p className="text-[11px] opacity-90 mt-0.5 leading-snug">
                          {!flippedAttendanceWindow.allowed
                            ? `${flippedAttendanceWindow.message} Afternoon PMC unlocks at ${flippedPmcAttendanceWindow.unlockTimeLabel}.`
                            : !flippedPmcAttendanceWindow.allowed
                            ? `PMO check-in is open now. ${flippedPmcAttendanceWindow.message}`
                            : flippedAttendanceWindow.message}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 flex flex-wrap items-center gap-1.5 self-start sm:self-center">
                      {flippedIsSandboxSession &&
                        (!flippedAttendanceWindow.allowed ||
                          !flippedPmcAttendanceWindow.allowed ||
                          flippedHasSandboxSimulate) && (
                          <button
                            type="button"
                            onClick={() =>
                              setSandboxSimulateSessions((prev) => ({
                                ...prev,
                                [flippedSession.id]: !prev[flippedSession.id],
                              }))
                            }
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                              flippedHasSandboxSimulate
                                ? 'border-sky-400 bg-white hover:bg-sky-100 text-sky-900'
                                : 'border-amber-400 bg-white hover:bg-amber-100 text-amber-950'
                            }`}
                          >
                            <FlaskConical className="w-3.5 h-3.5" />
                            <span>
                              {flippedHasSandboxSimulate
                                ? 'Stop Sandbox Simulation'
                                : 'Simulate Session Time (Sandbox)'}
                            </span>
                          </button>
                        )}

                      {isSuperAdmin &&
                        !flippedIsSandboxSession &&
                        (!flippedAttendanceWindow.allowed || !flippedPmcAttendanceWindow.allowed) && (
                          <>
                            {confirmingOverrideSessionId === flippedSession.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSuperAdminOverrideSessions((prev) => ({
                                      ...prev,
                                      [flippedSession.id]: true,
                                    }));
                                    setConfirmingOverrideSessionId(null);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                                >
                                  Confirm Early Unlock
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmingOverrideSessionId(null)}
                                  className="px-2 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 text-[11px] font-semibold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmingOverrideSessionId(flippedSession.id)}
                                className="px-2.5 py-1.5 rounded-lg border border-amber-400 bg-white hover:bg-amber-100 text-amber-950 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                              >
                                <Unlock className="w-3.5 h-3.5" />
                                <span>Super Admin Override</span>
                              </button>
                            )}
                          </>
                        )}

                      {isSuperAdmin &&
                        !flippedIsSandboxSession &&
                        flippedHasSuperAdminOverride && (
                          <button
                            type="button"
                            onClick={() =>
                              setSuperAdminOverrideSessions((prev) => {
                                const next = { ...prev };
                                delete next[flippedSession.id];
                                return next;
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white hover:bg-indigo-100 text-indigo-900 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Re-Lock Attendance
                          </button>
                        )}
                    </div>
                  </div>

                  {/* SECTION A: MORNING ORIENTATION (PMO) — ALL ENROLLED COUPLES */}
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Morning Orientation (PMO) — Enrolled Couples (
                          <span className="font-mono-tabular">{flippedEnrolledCouples.length}</span>)
                        </h3>
                        <p className="text-xs text-slate-500">
                          {flippedCanMovePmc
                            ? 'Confirm PMO attendance on session day, drag a couple to Afternoon PMC, or click Reschedule if a couple cannot attend.'
                            : 'All couples enrolled in this session. Confirming PMO on session day sends their certificate to Ready to Print.'}
                        </p>
                      </div>

                      {flippedCanOperateCouples &&
                        flippedUnconfirmedPmoCount > 0 &&
                        flippedAttendanceWindow.allowed && (
                          <button
                            type="button"
                            disabled={busyBulkPmo}
                            title={`Confirm PMO attendance for all ${flippedUnconfirmedPmoCount} unconfirmed couples`}
                            onClick={handleConfirmAllPmoInFlipped}
                            className="px-3 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shrink-0 self-start sm:self-auto bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer disabled:opacity-50"
                          >
                            {busyBulkPmo ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCheck className="w-3.5 h-3.5" />
                            )}
                            <span>Confirm All PMO ({flippedUnconfirmedPmoCount})</span>
                          </button>
                        )}
                    </div>

                    {flippedEnrolledCouples.length === 0 ? (
                      <div className="py-8 px-4 rounded-xl border border-dashed border-slate-300 text-center space-y-1">
                        <p className="text-xs font-semibold text-slate-800">
                          No couples enrolled in {flippedSession.sessionCode} yet
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Close this card and drag Part 2–completed couple cards from Column 1 onto this schedule.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {flippedEnrolledCouples.map((cp, idx) => {
                          const att = cp.intake.sessionAttendance;
                          const pmoChecked = Boolean(att?.orientationAttended);
                          const ages = resolveCouplePartnerAges(cp, flippedSessionDateRef);
                          const mandatoryPmc = isMandatoryCounselingCouple(
                            cp,
                            flippedSessionDateRef
                          );
                          const alreadyInAfternoon = flippedAfternoonPmcIdSet.has(cp.id);
                          const canDragToPmc = flippedCanMovePmc && !alreadyInAfternoon;
                          const isDraggingThisCouple = draggingModalCoupleId === cp.id;
                          const pmoCert = getActiveCertForTrack(cp, 'orientation');
                          const isBusyAtt = busyAttendanceId === cp.id;
                          const noteDraft =
                            noteDrafts[cp.id] !== undefined
                              ? noteDrafts[cp.id]
                              : att?.attendanceNotes || '';
                          const rescheduleCount = cp.intake.rescheduleHistory?.length || 0;
                          const hasStatusChips =
                            mandatoryPmc ||
                            alreadyInAfternoon ||
                            Boolean(pmoCert?.printedAt) ||
                            rescheduleCount > 0;

                          return (
                            <div
                              key={cp.id}
                              draggable={canDragToPmc}
                              onDragStart={(e) => {
                                if (!canDragToPmc) return;
                                e.dataTransfer.setData('text/plain', `modal-couple:${cp.id}`);
                                e.dataTransfer.effectAllowed = 'copyMove';
                                setDraggingModalCoupleId(cp.id);
                              }}
                              onDragEnd={() => {
                                setDraggingModalCoupleId(null);
                                setDragOverAfternoonZone(false);
                              }}
                              className={`rounded-xl border border-l-4 p-4 space-y-3 transition shadow-2xs ${
                                isDraggingThisCouple
                                  ? 'border-sky-400 border-l-sky-600 bg-sky-50/70 opacity-60'
                                  : pmoCert?.printedAt
                                  ? 'border-slate-200 border-l-emerald-600 bg-white'
                                  : mandatoryPmc
                                  ? 'border-slate-200 border-l-amber-500 bg-white hover:border-slate-300'
                                  : 'border-slate-200 border-l-emerald-500/70 bg-white hover:border-slate-300'
                              } ${canDragToPmc ? 'cursor-grab active:cursor-grabbing' : ''}`}
                            >
                              {/* TOP ZONE: Full-Width Couple Identity (Never Crushed by Action Buttons) */}
                              <CoupleIdentityBlock
                                groomName={cp.groomLabel}
                                brideName={cp.brideLabel}
                                groomAge={ages.groomAge}
                                brideAge={ages.brideAge}
                                registrationNo={cp.registrationNo}
                                indexNumber={idx + 1}
                                dragHandle={canDragToPmc}
                                statusChips={
                                  hasStatusChips ? (
                                    <>
                                      {mandatoryPmc ? (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10.5px] font-semibold text-amber-900">
                                          Mandatory Afternoon PMC (≤25)
                                        </span>
                                      ) : alreadyInAfternoon ? (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-[10.5px] font-semibold text-sky-900">
                                          In Afternoon PMC
                                        </span>
                                      ) : null}
                                      {pmoCert?.printedAt && (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-semibold text-emerald-800">
                                          PMO Released
                                          {(pmoCert.versionNumber || 1) > 1
                                            ? ` (v${pmoCert.versionNumber})`
                                            : ''}
                                        </span>
                                      )}
                                      {rescheduleCount > 0 && (
                                        <span
                                          title={`Previously rescheduled ${rescheduleCount} time(s)`}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10.5px] font-semibold text-amber-900"
                                        >
                                          <CalendarClock className="w-3 h-3 shrink-0" />
                                          <span>Rescheduled ({rescheduleCount}×)</span>
                                        </span>
                                      )}
                                    </>
                                  ) : undefined
                                }
                              />

                              {/* MIDDLE ZONE: Attendance Remarks (Full-width, neat) */}
                              {flippedCanOperateCouples && (
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={noteDraft}
                                    onChange={(e) =>
                                      setNoteDrafts((prev) => ({
                                        ...prev,
                                        [cp.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Add attendance remarks (optional)..."
                                    className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                                  />
                                  <button
                                    type="button"
                                    disabled={isBusyAtt}
                                    onClick={async () => {
                                      setBusyAttendanceId(cp.id);
                                      await updateCoupleAttendance(cp.id, {
                                        attendanceNotes: noteDraft,
                                      });
                                      setBusyAttendanceId(null);
                                    }}
                                    className="px-2.5 py-1.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                                    title="Save remarks"
                                  >
                                    <Save className="w-3.5 h-3.5 text-slate-500" />
                                    <span className="hidden sm:inline">Save Note</span>
                                  </button>
                                </div>
                              )}

                              {/* BOTTOM ZONE: Cleanly Separated Action Bar */}
                              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  {(() => {
                                    const pmcCertForRow = getActiveCertForTrack(cp, 'counseling');
                                    const anyCertPrinted = Boolean(
                                      pmoCert?.printedAt || pmcCertForRow?.printedAt
                                    );
                                    const pmoLockedBySchedule = !flippedAttendanceWindow.allowed;
                                    const pmoDisabled =
                                      !flippedCanOperateCouples ||
                                      isBusyAtt ||
                                      pmoLockedBySchedule ||
                                      Boolean(pmoCert?.printedAt);
                                    const pmoIssueKey = `${cp.id}-orientation`;
                                    const isBusyPmoPrint = busyIssueKey === pmoIssueKey;
                                    const canAssistantPrintPmo =
                                      !isMunicipalAssistant || Boolean(pmoCert);

                                    return (
                                      <>
                                        {pmoLockedBySchedule && !pmoChecked ? (
                                          <span
                                            title={flippedAttendanceWindow.message}
                                            className="px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50/70 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                                          >
                                            <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                            <span>
                                              PMO starts {flippedAttendanceWindow.unlockDateLabel} ·{' '}
                                              {flippedAttendanceWindow.unlockTimeLabel}
                                            </span>
                                          </span>
                                        ) : (
                                          <label
                                            title={
                                              pmoCert?.printedAt
                                                ? 'PMO certificate already printed and released'
                                                : 'Confirm Morning Orientation (PMO) attendance'
                                            }
                                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 transition ${
                                              pmoDisabled
                                                ? 'cursor-not-allowed opacity-70'
                                                : 'cursor-pointer'
                                            } ${
                                              pmoChecked
                                                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                                                : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                                            }`}
                                          >
                                            <input
                                              type="checkbox"
                                              disabled={pmoDisabled}
                                              checked={pmoChecked}
                                              onChange={async (e) => {
                                                setBusyAttendanceId(cp.id);
                                                const res = await updateCoupleAttendance(cp.id, {
                                                  orientationAttended: e.target.checked,
                                                  sandboxSimulateTime: flippedHasSandboxSimulate,
                                                  superAdminOverride: flippedHasSuperAdminOverride,
                                                });
                                                if (!res.success && res.error) {
                                                  setHubNotice({ type: 'err', text: res.error });
                                                }
                                                setBusyAttendanceId(null);
                                              }}
                                              className="w-4 h-4 accent-emerald-700"
                                            />
                                            <span>PMO Attended</span>
                                          </label>
                                        )}

                                        {pmoChecked && flippedCanOperateCouples && (
                                          <button
                                            type="button"
                                            disabled={isBusyPmoPrint || !canAssistantPrintPmo}
                                            onClick={() =>
                                              void handleIssueOrPrintCertificate(cp, 'orientation')
                                            }
                                            title={
                                              !canAssistantPrintPmo
                                                ? 'Ask Municipal Encoder to issue the PMO certificate first'
                                                : pmoCert?.printedAt
                                                ? 'Open printable PMO certificate'
                                                : 'Open printable PMO Certificate'
                                            }
                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-2xs transition ${
                                              !canAssistantPrintPmo
                                                ? 'bg-slate-100 border border-slate-200 text-slate-500 cursor-not-allowed'
                                                : pmoCert?.printedAt
                                                ? 'bg-emerald-50 border border-emerald-300 text-emerald-900 hover:bg-emerald-100 cursor-pointer'
                                                : 'bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer'
                                            }`}
                                          >
                                            {isBusyPmoPrint ? (
                                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                              <Printer className="w-3.5 h-3.5" />
                                            )}
                                            <span>
                                              {pmoCert?.printedAt
                                                ? 'Reprint PMO Cert'
                                                : 'Print PMO Cert'}
                                            </span>
                                          </button>
                                        )}

                                        {anyCertPrinted &&
                                          isMunicipalEncoder &&
                                          canOperateAsEncoderInMunicipality(cp.municipalityId) && (
                                            <button
                                              type="button"
                                              disabled={isBusyAtt}
                                              onClick={() =>
                                                setCorrectReissueTarget({
                                                  couple: cp,
                                                  session: flippedSession,
                                                })
                                              }
                                              className="px-2.5 py-1.5 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                                              title="Encoder-only: Correct applicant Name, Birthday or Address and reissue new certificate on top of the old one"
                                            >
                                              <Pencil className="w-3.5 h-3.5 text-amber-700" />
                                              <span>Correct &amp; Reissue</span>
                                            </button>
                                          )}
                                      </>
                                    );
                                  })()}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  {canDragToPmc && (
                                    <button
                                      type="button"
                                      disabled={isBusyAtt}
                                      onClick={() => void handleMoveCoupleToAfternoonPmc(cp)}
                                      className="px-2.5 py-1.5 border border-sky-200 bg-sky-50/70 hover:bg-sky-100 text-sky-900 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                                      title="Also include this couple in Afternoon Counseling (PMC)"
                                    >
                                      <ArrowDownRight className="w-3.5 h-3.5" />
                                      <span>Move to PMC</span>
                                    </button>
                                  )}

                                  {(() => {
                                    const pmcCertForRow = getActiveCertForTrack(cp, 'counseling');
                                    const anyCertPrinted = Boolean(
                                      pmoCert?.printedAt || pmcCertForRow?.printedAt
                                    );
                                    if (!flippedCanOperateCouples || anyCertPrinted) return null;
                                    return (
                                      <>
                                        <button
                                          type="button"
                                          disabled={isBusyAtt}
                                          onClick={() =>
                                            openEditApplicantDetailsModal(cp, flippedSession)
                                          }
                                          className="px-2.5 py-1.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                                          title="Edit Groom & Bride Name, Birthday (age computed on schedule date) & Address"
                                        >
                                          <Pencil className="w-3.5 h-3.5 text-slate-500" />
                                          <span>Edit Info</span>
                                        </button>

                                        <button
                                          type="button"
                                          disabled={isBusyAtt}
                                          onClick={() => {
                                            setRescheduleReason('Absent / No-Show');
                                            setRescheduleCustomNote('');
                                            setRescheduleTarget({
                                              session: flippedSession,
                                              couple: cp,
                                            });
                                          }}
                                          className="px-2.5 py-1.5 border border-amber-300 bg-amber-50/70 text-amber-950 hover:bg-amber-100 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                                          title="Couple cannot attend or no-show — move to another PMOC date or return to queue"
                                        >
                                          <CalendarClock className="w-3.5 h-3.5 text-amber-700" />
                                          <span>Reschedule</span>
                                        </button>
                                      </>
                                    );
                                  })()}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* SECTION B: AFTERNOON COUNSELING (PMC) — DROP TARGET + MANDATORY & ENCODER-MOVED COUPLES */}
                  <div
                    onDragOver={(e) => {
                      if (!flippedCanMovePmc || !draggingModalCoupleId) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      if (!dragOverAfternoonZone) setDragOverAfternoonZone(true);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        setDragOverAfternoonZone(false);
                      }
                    }}
                    onDrop={(e) => {
                      if (!flippedCanMovePmc) return;
                      e.preventDefault();
                      setDragOverAfternoonZone(false);
                      const raw = e.dataTransfer.getData('text/plain') || '';
                      const cid = raw.startsWith('modal-couple:')
                        ? raw.slice('modal-couple:'.length)
                        : draggingModalCoupleId || '';
                      setDraggingModalCoupleId(null);
                      if (!cid) return;
                      const targetCouple = flippedEnrolledCouples.find((c) => c.id === cid);
                      if (targetCouple && !flippedAfternoonPmcIdSet.has(targetCouple.id)) {
                        void handleMoveCoupleToAfternoonPmc(targetCouple);
                      }
                    }}
                    className={`rounded-xl border p-4 space-y-3 transition ${
                      dragOverAfternoonZone
                        ? 'border-sky-600 ring-2 ring-sky-500/25 bg-sky-50/70'
                        : draggingModalCoupleId
                        ? 'border-sky-400 border-dashed bg-sky-50/35'
                        : 'border-slate-200 bg-slate-50/40'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Afternoon Counseling (PMC) Session (
                          <span className="font-mono-tabular">
                            {flippedAfternoonPmcCouples.length}
                          </span>
                          )
                        </h3>
                        <p className="text-xs text-slate-500">
                          Couples aged 25 &amp; below (as of {formatDateMmDdYyyy(flippedSession.date)}) appear here automatically. PMC checkbox unlocks at exact start time ({formatTime12hLabel(getEffectivePmcStartTime(flippedSession))}) after PMO is confirmed.
                          {flippedCanMovePmc
                            ? ' Drag any couple from Morning Orientation above to add them here.'
                            : ''}
                        </p>
                      </div>
                    </div>

                    {draggingModalCoupleId && (
                      <div className="rounded-lg border border-dashed border-sky-500 bg-white px-3 py-2 text-xs font-semibold text-sky-900 text-center">
                        Release to add couple to Afternoon Counseling (PMC)
                      </div>
                    )}

                    {flippedAfternoonPmcCouples.length === 0 ? (
                      <div className="py-6 px-4 rounded-xl border border-dashed border-slate-300 bg-white text-center">
                        <p className="text-xs font-medium text-slate-600">
                          No couples in Afternoon Counseling yet.
                        </p>
                        {flippedCanMovePmc && flippedEnrolledCouples.length > 0 && (
                          <p className="text-[11px] text-slate-500 mt-1">
                            Drag any enrolled couple card from Morning Orientation above and drop it here to schedule them for Afternoon Counseling.
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {flippedAfternoonPmcCouples.map((cp, idx) => {
                          const att = cp.intake.sessionAttendance;
                          const pmcChecked = Boolean(att?.counselingAttended);
                          const ages = resolveCouplePartnerAges(cp, flippedSessionDateRef);
                          const isMandatory = isMandatoryCounselingCouple(
                            cp,
                            flippedSessionDateRef
                          );
                          const pmcCert = getActiveCertForTrack(cp, 'counseling');
                          const isBusyAtt = busyAttendanceId === cp.id;

                          return (
                            <div
                              key={cp.id}
                              className={`rounded-xl border border-l-4 bg-white p-4 space-y-3 shadow-2xs ${
                                pmcCert?.printedAt
                                  ? 'border-slate-200 border-l-sky-600'
                                  : isMandatory
                                  ? 'border-slate-200 border-l-amber-500'
                                  : 'border-slate-200 border-l-sky-500'
                              }`}
                            >
                              {/* TOP ZONE: Consistent Full-Width Couple Identity */}
                              <CoupleIdentityBlock
                                groomName={cp.groomLabel}
                                brideName={cp.brideLabel}
                                groomAge={ages.groomAge}
                                brideAge={ages.brideAge}
                                registrationNo={cp.registrationNo}
                                indexNumber={idx + 1}
                                statusChips={
                                  <>
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${
                                        isMandatory
                                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                                          : 'bg-sky-50 border-sky-200 text-sky-900'
                                      }`}
                                    >
                                      {isMandatory ? 'Mandatory PMC (≤25)' : 'Moved for Counseling'}
                                    </span>
                                    {pmcCert?.printedAt && (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-[10.5px] font-semibold text-sky-800">
                                        PMC Released
                                        {(pmcCert.versionNumber || 1) > 1
                                          ? ` (v${pmcCert.versionNumber})`
                                          : ''}
                                      </span>
                                    )}
                                  </>
                                }
                              />

                              {/* BOTTOM ZONE: Consistent Action Bar */}
                              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  {(() => {
                                    const pmoConfirmedForCouple = Boolean(att?.orientationAttended);
                                    const pmcLockedBySchedule = !flippedPmcAttendanceWindow.allowed;
                                    const pmcNeedsPmoFirst = !pmoConfirmedForCouple && !pmcChecked;
                                    const pmcDisabled =
                                      !flippedCanOperateCouples ||
                                      isBusyAtt ||
                                      pmcLockedBySchedule ||
                                      pmcNeedsPmoFirst ||
                                      Boolean(pmcCert?.printedAt);
                                    const pmcIssueKey = `${cp.id}-counseling`;
                                    const isBusyPmcPrint = busyIssueKey === pmcIssueKey;
                                    const canAssistantPrintPmc =
                                      !isMunicipalAssistant || Boolean(pmcCert);

                                    return (
                                      <>
                                        {pmcLockedBySchedule && !pmcChecked ? (
                                          <span
                                            title={flippedPmcAttendanceWindow.message}
                                            className="px-3 py-1.5 rounded-lg border border-sky-200 bg-sky-50/70 text-sky-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                                          >
                                            <Clock className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                                            <span>
                                              Pending PMC start (
                                              {flippedPmcAttendanceWindow.unlockTimeLabel})
                                            </span>
                                          </span>
                                        ) : pmcNeedsPmoFirst ? (
                                          <span
                                            title="Confirm Morning Orientation (PMO) Attended first before checking PMC Attended"
                                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-100 text-slate-600 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                                          >
                                            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                            <span>Confirm PMO First</span>
                                          </span>
                                        ) : (
                                          <label
                                            title={
                                              pmcCert?.printedAt
                                                ? 'PMC certificate already printed and released'
                                                : 'Confirm Afternoon Counseling (PMC) attendance'
                                            }
                                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 transition ${
                                              pmcDisabled
                                                ? 'cursor-not-allowed opacity-70'
                                                : 'cursor-pointer'
                                            } ${
                                              pmcChecked
                                                ? 'bg-sky-50 border-sky-300 text-sky-950'
                                                : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                                            }`}
                                          >
                                            <input
                                              type="checkbox"
                                              disabled={pmcDisabled}
                                              checked={pmcChecked}
                                              onChange={async (e) => {
                                                setBusyAttendanceId(cp.id);
                                                const res = await updateCoupleAttendance(cp.id, {
                                                  counselingAttended: e.target.checked,
                                                  sandboxSimulateTime: flippedHasSandboxSimulate,
                                                  superAdminOverride: flippedHasSuperAdminOverride,
                                                });
                                                if (!res.success && res.error) {
                                                  setHubNotice({ type: 'err', text: res.error });
                                                }
                                                setBusyAttendanceId(null);
                                              }}
                                              className="w-4 h-4 accent-sky-700"
                                            />
                                            <span>PMC Attended</span>
                                          </label>
                                        )}

                                        {pmcChecked && flippedCanOperateCouples && (
                                          <button
                                            type="button"
                                            disabled={isBusyPmcPrint || !canAssistantPrintPmc}
                                            onClick={() =>
                                              void handleIssueOrPrintCertificate(cp, 'counseling')
                                            }
                                            title={
                                              !canAssistantPrintPmc
                                                ? 'Ask Municipal Encoder to issue the PMC certificate first'
                                                : pmcCert?.printedAt
                                                ? 'Open printable PMC certificate'
                                                : 'Open printable PMC Certificate'
                                            }
                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-2xs transition ${
                                              !canAssistantPrintPmc
                                                ? 'bg-slate-100 border border-slate-200 text-slate-500 cursor-not-allowed'
                                                : pmcCert?.printedAt
                                                ? 'bg-sky-50 border border-sky-300 text-sky-900 hover:bg-sky-100 cursor-pointer'
                                                : 'bg-sky-700 hover:bg-sky-800 text-white cursor-pointer'
                                            }`}
                                          >
                                            {isBusyPmcPrint ? (
                                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                              <Printer className="w-3.5 h-3.5" />
                                            )}
                                            <span>
                                              {pmcCert?.printedAt
                                                ? 'Reprint PMC Cert'
                                                : 'Print PMC Cert'}
                                            </span>
                                          </button>
                                        )}
                                      </>
                                    );
                                  })()}
                                </div>

                                {!isMandatory && flippedCanMovePmc && !pmcCert?.printedAt && (
                                  <button
                                    type="button"
                                    disabled={isBusyAtt}
                                    onClick={() => void handleRemoveCoupleFromAfternoonPmc(cp)}
                                    className="px-2.5 py-1.5 border border-slate-200 hover:border-rose-200 text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                    title="Remove couple from Afternoon Counseling"
                                    aria-label={`Remove ${cp.groomLabel} & ${cp.brideLabel} from Afternoon Counseling`}
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    <span>Remove</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT SIDE COLUMN: ASSIGNED COUNSELOR LIST (DIVIDED BY AFTERNOON IF THERE IS ONE) */}
                <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 bg-slate-50/60 overflow-y-auto p-5 space-y-5">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4 text-sky-700 shrink-0" />
                        <span>Assigned Counselors</span>
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        {flippedHasAfternoonSection
                          ? 'Divided into Morning Orientation & Afternoon Counseling'
                          : 'Morning Orientation (PMO) counselor roster'}
                      </p>
                    </div>
                  </div>

                  {/* MORNING ORIENTATION (PMO) COUNSELORS */}
                  <div
                    onDragOver={(e) => {
                      if (!flippedCanManageCounselors || !draggingModalCounselorId) return;
                      e.preventDefault();
                      setDragOverCounselorSidebarLane('orientation');
                    }}
                    onDragLeave={() =>
                      setDragOverCounselorSidebarLane((curr) =>
                        curr === 'orientation' ? null : curr
                      )
                    }
                    onDrop={(e) => {
                      if (!flippedCanManageCounselors) return;
                      e.preventDefault();
                      setDragOverCounselorSidebarLane(null);
                      const cid = draggingModalCounselorId;
                      setDraggingModalCounselorId(null);
                      if (cid) {
                        void handleAssignCounselorToSchedule(
                          flippedSession,
                          cid,
                          'orientation'
                        );
                      }
                    }}
                    className={`space-y-2.5 rounded-xl transition ${
                      dragOverCounselorSidebarLane === 'orientation'
                        ? 'p-2.5 border border-dashed border-emerald-500 bg-emerald-50/50'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-emerald-900">
                        Morning Orientation (PMO)
                      </p>
                      <span
                        className={`font-mono-tabular text-[11px] font-bold ${
                          flippedSessionTeam.orientation.length >= 2
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {flippedSessionTeam.orientation.length}/2+
                      </span>
                    </div>

                    {flippedSessionTeam.orientation.length === 0 ? (
                      <div className="p-3.5 rounded-xl border border-dashed border-slate-300 bg-white text-center text-[11px] text-slate-500">
                        No Morning Orientation counselors assigned yet.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {flippedSessionTeam.orientation.map((c) => {
                          const isBusy =
                            busyCounselorKey === `${flippedSession.id}-${c.id}-orientation`;
                          return (
                            <div
                              key={`pmo-${c.id}`}
                              draggable={flippedCanManageCounselors}
                              onDragStart={() => setDraggingModalCounselorId(c.id)}
                              onDragEnd={() => {
                                setDraggingModalCounselorId(null);
                                setDragOverCounselorSidebarLane(null);
                              }}
                              className={`bg-white border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2 ${
                                flippedCanManageCounselors
                                  ? 'hover:border-slate-300 cursor-grab active:cursor-grabbing'
                                  : ''
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <CounselorFaceFrame counselor={c} size="sm" />
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 truncate">
                                    {c.name}
                                  </p>
                                  <p className="text-[10.5px] text-slate-500 truncate">
                                    {c.title} · {c.department}
                                  </p>
                                  {c.accreditationNumber && (
                                    <p className="text-[10px] font-mono-tabular text-slate-500 truncate">
                                      Accred. {c.accreditationNumber}
                                    </p>
                                  )}
                                </div>
                              </div>
                              {flippedCanManageCounselors && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleRemoveCounselorFromSchedule(
                                      flippedSession,
                                      c.id,
                                      'orientation'
                                    )
                                  }
                                  className="p-1 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer shrink-0 disabled:opacity-40"
                                  title="Remove from Morning Orientation"
                                  aria-label={`Remove ${c.name} from Morning Orientation`}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {flippedCanManageCounselors && (
                      <select
                        aria-label="Add Morning Orientation counselor"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            void handleAssignCounselorToSchedule(
                              flippedSession,
                              e.target.value,
                              'orientation'
                            );
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-[11px] border border-slate-300 rounded-lg bg-white text-slate-700 font-medium cursor-pointer"
                      >
                        <option value="">+ Add Morning (PMO) counselor...</option>
                        {flippedAvailableCounselorsPool
                          .filter(
                            (c) => !flippedSessionTeam.orientation.some((x) => x.id === c.id)
                          )
                          .map((c) => {
                            const cMuni = muniById.get(c.municipalityId);
                            const isGuest = c.municipalityId !== flippedSession.municipalityId;
                            return (
                              <option key={c.id} value={c.id}>
                                {c.name} · {c.department}
                                {isGuest && cMuni ? ` (${cMuni.name})` : ''}
                              </option>
                            );
                          })}
                      </select>
                    )}
                  </div>

                  {/* AFTERNOON COUNSELING (PMC) COUNSELORS — DIVIDED WHEN AN AFTERNOON SESSION EXISTS */}
                  {flippedHasAfternoonSection ? (
                    <div
                      onDragOver={(e) => {
                        if (!flippedCanManageCounselors || !draggingModalCounselorId) return;
                        e.preventDefault();
                        setDragOverCounselorSidebarLane('counseling');
                      }}
                      onDragLeave={() =>
                        setDragOverCounselorSidebarLane((curr) =>
                          curr === 'counseling' ? null : curr
                        )
                      }
                      onDrop={(e) => {
                        if (!flippedCanManageCounselors) return;
                        e.preventDefault();
                        setDragOverCounselorSidebarLane(null);
                        const cid = draggingModalCounselorId;
                        setDraggingModalCounselorId(null);
                        if (cid) {
                          void handleAssignCounselorToSchedule(
                            flippedSession,
                            cid,
                            'counseling'
                          );
                        }
                      }}
                      className={`pt-5 border-t border-slate-200 space-y-2.5 transition ${
                        dragOverCounselorSidebarLane === 'counseling'
                          ? 'p-2.5 rounded-xl border border-dashed border-sky-500 bg-sky-50/60'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-sky-900">
                          Afternoon Counseling (PMC)
                        </p>
                        <span
                          className={`font-mono-tabular text-[11px] font-bold ${
                            flippedSessionTeam.counseling.length >= 1
                              ? 'text-sky-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {flippedSessionTeam.counseling.length}/1+
                        </span>
                      </div>

                      {flippedSessionTeam.counseling.length === 0 ? (
                        <div className="p-3.5 rounded-xl border border-dashed border-sky-300 bg-white text-center text-[11px] text-slate-500">
                          No Afternoon Counseling counselors assigned yet.
                          {flippedCanManageCounselors
                            ? ' Drag a Morning counselor here or select one below.'
                            : ''}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {flippedSessionTeam.counseling.map((c) => {
                            const isBusy =
                              busyCounselorKey === `${flippedSession.id}-${c.id}-counseling`;
                            return (
                              <div
                                key={`pmc-${c.id}`}
                                draggable={flippedCanManageCounselors}
                                onDragStart={() => setDraggingModalCounselorId(c.id)}
                                onDragEnd={() => {
                                  setDraggingModalCounselorId(null);
                                  setDragOverCounselorSidebarLane(null);
                                }}
                                className={`bg-white border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2 ${
                                  flippedCanManageCounselors
                                    ? 'hover:border-slate-300 cursor-grab active:cursor-grabbing'
                                    : ''
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <CounselorFaceFrame counselor={c} size="sm" />
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 truncate">
                                      {c.name}
                                    </p>
                                    <p className="text-[10.5px] text-slate-500 truncate">
                                      {c.title} · {c.department}
                                    </p>
                                    {c.accreditationNumber && (
                                      <p className="text-[10px] font-mono-tabular text-slate-500 truncate">
                                        Accred. {c.accreditationNumber}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                {flippedCanManageCounselors && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleRemoveCounselorFromSchedule(
                                        flippedSession,
                                        c.id,
                                        'counseling'
                                      )
                                    }
                                    className="p-1 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer shrink-0 disabled:opacity-40"
                                    title="Remove from Afternoon Counseling"
                                    aria-label={`Remove ${c.name} from Afternoon Counseling`}
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {flippedCanManageCounselors && (
                        <select
                          aria-label="Add Afternoon Counseling counselor"
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              void handleAssignCounselorToSchedule(
                                flippedSession,
                                e.target.value,
                                'counseling'
                              );
                            }
                          }}
                          className="w-full px-2.5 py-1.5 text-[11px] border border-slate-300 rounded-lg bg-white text-slate-700 font-medium cursor-pointer"
                        >
                          <option value="">+ Add Afternoon (PMC) counselor...</option>
                          {flippedAvailableCounselorsPool
                            .filter(
                              (c) => !flippedSessionTeam.counseling.some((x) => x.id === c.id)
                            )
                            .map((c) => {
                              const cMuni = muniById.get(c.municipalityId);
                              const isGuest = c.municipalityId !== flippedSession.municipalityId;
                              return (
                                <option key={c.id} value={c.id}>
                                  {c.name} · {c.department}
                                  {isGuest && cMuni ? ` (${cMuni.name})` : ''}
                                </option>
                              );
                            })}
                        </select>
                      )}
                    </div>
                  ) : (
                    flippedCanManageCounselors && (
                      <div className="pt-4 border-t border-slate-200">
                        <button
                          type="button"
                          onClick={() => setShowAfternoonCounselorAdd(true)}
                          className="w-full px-3 py-2 border border-dashed border-slate-300 hover:border-sky-400 bg-white text-slate-700 hover:text-sky-900 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Afternoon Counseling Counselor</span>
                        </button>
                      </div>
                    )
                  )}
                </aside>
              </div>

              {/* Big Card Footer */}
              <div className="px-6 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="text-slate-600">
                  Confirmed Orientation and Counseling couples appear automatically in{' '}
                  <strong className="text-slate-900">Column 3 (Ready to Print)</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => setFlippedSessionId(null)}
                  className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg cursor-pointer"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ============================================================
          OFFICIAL CERTIFICATE PRINT & CONFIRM RELEASE MODAL
         ============================================================ */}
      {printPreviewContext && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden">
            <div className="no-print px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Award className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="truncate">
                    {printPreviewContext.certType === 'counseling'
                      ? 'Pre-Marriage Counseling (PMC) Certificate'
                      : 'Pre-Marriage Orientation (PMO) Certificate'}{' '}
                    · {printPreviewContext.couple.groomLabel} &amp;{' '}
                    {printPreviewContext.couple.brideLabel}
                  </span>
                </h2>
                {printPreviewContext.cert && (
                  <p className="text-[11px] font-mono-tabular text-slate-500">
                    Control No: {printPreviewContext.cert.controlNumber} · Verified Attendance
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setDidTriggerBrowserPrint(true);
                    window.print();
                  }}
                  className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Certificate</span>
                </button>

                {printPreviewContext.cert &&
                  canOperateCouplesInMuni(printPreviewContext.couple.municipalityId) && (
                    <button
                      type="button"
                      disabled={busyConfirmPrint}
                      onClick={handleConfirmPrintedAndRelease}
                      className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      {busyConfirmPrint ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>Confirm Printed &amp; Transfer</span>
                    </button>
                  )}

                {canOpenStudioInMuni(printPreviewContext.couple.municipalityId) && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetCouple = printPreviewContext.couple;
                      const targetType = printPreviewContext.certType;
                      setPrintModal(null);
                      onOpenCertificateStudio?.(targetCouple, targetType);
                    }}
                    className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isSuperAdmin ? 'View Certificate' : 'Studio'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPrintModal(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-800 cursor-pointer"
                  aria-label="Close print preview"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="no-print px-5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>
                {didTriggerBrowserPrint
                  ? 'Once printing finishes, click "Confirm Printed & Transfer" to lock this exact certificate format into Certificates Released.'
                  : 'Step 1: Click "Print Certificate". Step 2: Click "Confirm Printed & Transfer" to freeze this exact visual copy in Certificates Released.'}
              </span>
            </div>

            {printPreviewContext.isSandboxCert && (
              <div className="no-print px-5 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-950 flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  <strong>SANDBOX CERTIFICATE:</strong> Carries a{' '}
                  <code className="font-mono font-bold">SANDBOX-</code> control number and is
                  watermarked <strong>NOT VALID FOR MARRIAGE LICENSE</strong>.
                </span>
              </div>
            )}

            <div className="flex-1 overflow-auto p-4 bg-slate-100">
              <CertificateCanvasEditor
                layout={printPreviewContext.layout}
                municipality={printPreviewContext.municipality}
                logoUrls={printPreviewContext.logoUrls}
                coupleData={printPreviewContext.coupleData}
                signatories={printPreviewContext.signatories}
                issuedCert={printPreviewContext.cert}
                footerQrDataUrl={printQrDataUrl}
                isSandboxCert={printPreviewContext.isSandboxCert}
                readOnly={true}
                selectedBlockId={null}
                onSelectBlock={() => {}}
                onUpdateBlock={() => {}}
              />
            </div>
          </div>
        </div>
      )}

      {/* Official Printable PMOC Session Attendance Sheet Modal */}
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

      {/* EDIT APPLICANT DETAILS MODAL (Name, Birthday & Address synced across all records; Age computed on schedule date) */}
      {editDetailsTarget && (() => {
        const refDate = parseSessionDateRef(editDetailsTarget.session?.date);
        const refDateLabel = editDetailsTarget.session?.date
          ? formatDateMmDdYyyy(editDetailsTarget.session.date)
          : formatDateMmDdYyyy(getLocalTodayIso());
        const previewGroomAge = editDetailsTarget.groomBirthDate
          ? calculateAgeOnDate(editDetailsTarget.groomBirthDate, refDate)
          : null;
        const previewBrideAge = editDetailsTarget.brideBirthDate
          ? calculateAgeOnDate(editDetailsTarget.brideBirthDate, refDate)
          : null;
        const willNeedMandatoryPmc =
          (previewGroomAge !== null && previewGroomAge <= 25) ||
          (previewBrideAge !== null && previewBrideAge <= 25);

        return (
          <div
            onClick={() => !editDetailsBusy && setEditDetailsTarget(null)}
            className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Edit Applicant Details"
          >
            <form
              onSubmit={handleSaveApplicantCoreDetails}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0">
                    <Pencil className="w-4 h-4 text-teal-700" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Edit Applicant Name, Birthday &amp; Address
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {editDetailsTarget.couple.registrationNo} · Changes update all records, Part 1 answers &amp; certificates. Age is computed as of{' '}
                      <strong className="text-slate-900 font-mono-tabular">{refDateLabel}</strong>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={editDetailsBusy}
                  onClick={() => setEditDetailsTarget(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer"
                  aria-label="Close applicant details editor"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4">
                {editDetailsError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                    {editDetailsError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Groom Column */}
                  <div className="rounded-xl border border-sky-200 bg-sky-50/30 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 border-b border-sky-200/70 pb-2">
                      <span className="text-xs font-bold text-sky-950 uppercase tracking-wide">
                        Groom Details
                      </span>
                      <span className="text-[11px] font-mono-tabular font-bold px-2 py-0.5 rounded-full bg-white border border-sky-200 text-sky-900">
                        {previewGroomAge !== null ? `Age: ${previewGroomAge}` : 'Age: —'}
                      </span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={editDetailsTarget.groomName}
                        onChange={(e) =>
                          setEditDetailsTarget((prev) =>
                            prev ? { ...prev, groomName: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Birthday (MM/DD/YYYY)
                      </label>
                      <DateInputMmDdYyyy
                        value={editDetailsTarget.groomBirthDate}
                        onChange={(iso) =>
                          setEditDetailsTarget((prev) =>
                            prev ? { ...prev, groomBirthDate: iso } : null
                          )
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono-tabular"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Current Address
                      </label>
                      <textarea
                        rows={2}
                        value={editDetailsTarget.groomAddress}
                        onChange={(e) =>
                          setEditDetailsTarget((prev) =>
                            prev ? { ...prev, groomAddress: e.target.value } : null
                          )
                        }
                        placeholder="Brgy., Municipality/City, Province"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white resize-none"
                      />
                    </div>
                  </div>

                  {/* Bride Column */}
                  <div className="rounded-xl border border-rose-200 bg-rose-50/30 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 border-b border-rose-200/70 pb-2">
                      <span className="text-xs font-bold text-rose-950 uppercase tracking-wide">
                        Bride Details
                      </span>
                      <span className="text-[11px] font-mono-tabular font-bold px-2 py-0.5 rounded-full bg-white border border-rose-200 text-rose-900">
                        {previewBrideAge !== null ? `Age: ${previewBrideAge}` : 'Age: —'}
                      </span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={editDetailsTarget.brideName}
                        onChange={(e) =>
                          setEditDetailsTarget((prev) =>
                            prev ? { ...prev, brideName: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Birthday (MM/DD/YYYY)
                      </label>
                      <DateInputMmDdYyyy
                        value={editDetailsTarget.brideBirthDate}
                        onChange={(iso) =>
                          setEditDetailsTarget((prev) =>
                            prev ? { ...prev, brideBirthDate: iso } : null
                          )
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono-tabular"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Current Address
                      </label>
                      <textarea
                        rows={2}
                        value={editDetailsTarget.brideAddress}
                        onChange={(e) =>
                          setEditDetailsTarget((prev) =>
                            prev ? { ...prev, brideAddress: e.target.value } : null
                          )
                        }
                        placeholder="Brgy., Municipality/City, Province"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white resize-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Live Schedule-Date Age & Mandatory PMC Status Preview */}
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                    willNeedMandatoryPmc
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  }`}
                >
                  <span>
                    Ages computed on schedule date{' '}
                    <strong className="font-mono-tabular">{refDateLabel}</strong>: Groom{' '}
                    <strong>{previewGroomAge ?? '—'}</strong> / Bride{' '}
                    <strong>{previewBrideAge ?? '—'}</strong>
                  </span>
                  <span className="font-bold">
                    {willNeedMandatoryPmc
                      ? '→ Mandatory Afternoon PMC (≤25)'
                      : '→ Standard Morning PMO (26+)'}
                  </span>
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={editDetailsBusy}
                  onClick={() => setEditDetailsTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editDetailsBusy}
                  className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {editDetailsBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Save &amp; Sync All Applicant Data</span>
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Encoder-Only Post-Issuance Correction & Reissue Modal (from PMOC Hub) */}
      {correctReissueTarget && (() => {
        const cp = correctReissueTarget.couple;
        const muni = muniById.get(cp.municipalityId) || null;
        const matchedForm =
          forms.find((f) => f.municipalityId === cp.municipalityId) ||
          forms.find((f) => f.municipalityId === 'all') ||
          activeForm;

        return (
          <CorrectReissueCertificateModal
            couple={cp}
            session={correctReissueTarget.session}
            municipality={muni}
            formFields={matchedForm?.fields || []}
            onClose={() => setCorrectReissueTarget(null)}
            onSubmit={(payload) => amendAndReissueCoupleCertificates(cp.id, payload)}
            onSuccess={({ couple: updatedCp, reissuedTypes, mandatoryPmcTriggered }) => {
              const trackSummary =
                reissuedTypes.length === 2
                  ? 'both PMO & PMC Certificates'
                  : reissuedTypes[0] === 'counseling'
                  ? 'PMC Certificate'
                  : 'PMO Certificate';
              setHubNotice({
                type: 'ok',
                text: mandatoryPmcTriggered
                  ? `Amended & reissued ${trackSummary} for ${updatedCp.groomLabel} & ${updatedCp.brideLabel}. Corrected age on schedule date is ≤25 — couple was automatically added to Afternoon Counseling (PMC) below!`
                  : `Amended & reissued ${trackSummary} for ${updatedCp.groomLabel} & ${updatedCp.brideLabel}. The previous copy is archived as SUPERSEDED below the new copy in Certificates Released.`,
                showReleasedLink: true,
              });
            }}
          />
        );
      })()}

      {/* 1-Click Reschedule / No-Show Couple Modal */}
      {rescheduleTarget && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Reschedule Couple"
          onClick={() => !rescheduleBusy && setRescheduleTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-amber-50/70 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center shrink-0">
                  <CalendarClock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    Reschedule Scheduled Couple
                  </h3>
                  <p className="text-xs font-semibold text-slate-700 truncate mt-0.5">
                    {rescheduleTarget.couple.groomLabel} &amp; {rescheduleTarget.couple.brideLabel}
                  </p>
                  <p className="text-[11px] font-mono-tabular text-slate-500">
                    Current: {rescheduleTarget.session.sessionCode} ·{' '}
                    {formatDateMmDdYyyy(rescheduleTarget.session.date)} ({rescheduleTarget.session.startTime})
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={rescheduleBusy}
                onClick={() => setRescheduleTarget(null)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-amber-100 cursor-pointer"
                aria-label="Close reschedule modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* Reason Selection */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-800">
                  Reason for Rescheduling
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Absent / No-Show',
                    'Cannot Attend / Conflict',
                    'Medical / Emergency',
                    'Requested New Date',
                  ].map((r) => {
                    const active = rescheduleReason === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRescheduleReason(r)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                          active
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {r}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={rescheduleCustomNote}
                  onChange={(e) => setRescheduleCustomNote(e.target.value)}
                  placeholder="Optional remarks (e.g., partner on duty, typhoon, family emergency)..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              {/* Option 1: Direct Move to Another Upcoming Session */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-800">
                    Option 1 · Move Directly to Another Open Schedule
                  </p>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {rescheduleCandidateSessions.length} available
                  </span>
                </div>

                {rescheduleCandidateSessions.length === 0 ? (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-600">
                    No other upcoming open PMOC schedules in this municipality yet. Use{' '}
                    <strong>Return to Queue</strong> below so you can schedule them as soon as a new date is created.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {rescheduleCandidateSessions.map((target) => {
                      const remaining = Math.max(
                        0,
                        target.maxCapacity - target.enrolledCoupleIds.length
                      );
                      return (
                        <div
                          key={target.id}
                          className="p-3 rounded-xl border border-slate-200 bg-white hover:border-emerald-300 flex items-center justify-between gap-3 transition"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 font-mono-tabular">
                              {formatDateMmDdYyyy(target.date)} · {target.startTime} – {target.endTime}
                            </p>
                            <p className="text-[11px] text-slate-600 truncate mt-0.5">
                              {target.sessionCode} · {target.venue}
                            </p>
                            <p className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                              {remaining} slot{remaining === 1 ? '' : 's'} remaining ({target.enrolledCoupleIds.length}/{target.maxCapacity})
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={rescheduleBusy}
                            onClick={() => void handleConfirmReschedule(target.id)}
                            className="px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
                          >
                            {rescheduleBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ArrowRight className="w-3.5 h-3.5" />
                            )}
                            <span>Move Here</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Option 2: Return to Part 2 Queue */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <p className="text-xs font-bold text-slate-800">
                  Option 2 · Return to Part 2 Completed Queue
                </p>
                <p className="text-[11px] text-slate-500">
                  Removes this couple from {rescheduleTarget.session.sessionCode} and places them back in Column 1 with a <strong>Rescheduled</strong> badge until a new date is assigned. Their Live Couple Schedule updates automatically.
                </p>
                <button
                  type="button"
                  disabled={rescheduleBusy}
                  onClick={() => void handleConfirmReschedule(null)}
                  className="w-full py-2.5 px-3 border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-900 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {rescheduleBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <UserMinus className="w-3.5 h-3.5" />
                  )}
                  <span>Return to Part 2 Queue (Assign Date Later)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
