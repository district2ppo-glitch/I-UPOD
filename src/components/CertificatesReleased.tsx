import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useIUPOD } from '../context/IUPODContext';
import {
  CertificateDesign,
  CertificateType,
  CoupleRecord,
  IssuedCertificate,
  Municipality,
  PMOCSession,
  ReleasedCertificateSnapshot,
} from '../types';
import { DEFAULT_CERTIFICATE_DESIGN } from '../lib/supabaseService';
import {
  buildCertificateVerificationUrl,
  formatVerificationDate,
  normalizeValidityDays,
} from '../utils/certificateVerification';
import {
  getEffectiveCertificateLayout,
  PAPER_SIZE_SPECS,
  resolveCoupleCertificateData,
  resolveInitialCertificateSignatories,
} from '../utils/certificateLayout';
import { CertificateCanvasEditor } from './CertificateCanvasEditor';
import { CorrectReissueCertificateModal } from './CorrectReissueCertificateModal';
import { PMOCAttendanceSheetModal } from './PMOCAttendanceSheetModal';
import { StickyTabHeader } from './StickyTabHeader';
import {
  ScheduledDoneSessionItem,
  ScheduledDoneSessionsPanel,
} from './ScheduledDoneSessionsPanel';
import { CrossLguResidentsPanel } from './CrossLguResidentsPanel';
import {
  evaluateSessionArchiveStatus,
  getActiveCoupleCert,
  getManilaTodayIso,
} from '../utils/sessionArchiveUtils';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Building2,
  Calendar,
  CheckCheck,
  CheckCircle2,
  FileBadge2,
  FlaskConical,
  History,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Maximize2,
  Pencil,
  Printer,
  QrCode,
  Search,
  UserCheck,
  X,
} from 'lucide-react';

type ReleasedTrackFilter = 'all' | 'orientation' | 'counseling';
type CertificatesReleasedSection = 'certificates' | 'scheduled_done' | 'cross_lgu_residents';

interface CertificatesReleasedProps {
  initialSection?: CertificatesReleasedSection;
  onOpenVerifyCertificate?: (controlNo: string, hash?: string | null) => void;
}

interface ReleasedCertificateEntry {
  id: string;
  couple: CoupleRecord;
  certType: CertificateType;
  cert: IssuedCertificate;
  printedAt: string;
  monthKey: string;
  monthLabel: string;
  snapshot: ReleasedCertificateSnapshot;
  snapshotMunicipality: Municipality;
}

function getMonthKeyAndLabel(isoDate: string): { key: string; label: string } {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return { key: 'unknown', label: 'Unknown Month' };
  }
  const year = parsed.getFullYear();
  const monthIdx = parsed.getMonth();
  const key = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
  const label = parsed.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  return { key, label };
}

function formatPrintedDateTime(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function buildSnapshotMunicipality(
  municipalityId: string,
  snapshot: ReleasedCertificateSnapshot
): Municipality {
  return {
    id: municipalityId,
    name: snapshot.municipalityName,
    province: snapshot.municipalityProvince,
    district: snapshot.municipalityDistrict,
    hallAddress: snapshot.coupleData.sessionVenue || '',
    contactNumber: '',
    logoUrl: snapshot.municipalityLogoUrl,
    certificateDesign: DEFAULT_CERTIFICATE_DESIGN,
    createdAt: '',
  };
}

const INITIAL_VISIBLE_CERTS = 12;
const LOAD_MORE_STEP = 12;
const NOOP_SELECT_BLOCK = () => {};
const NOOP_UPDATE_BLOCK = () => {};

interface ReleasedCertificateCardProps {
  entry: ReleasedCertificateEntry;
  previewWidth: number;
  onOpen: (entryId: string) => void;
}

const ReleasedCertificateCard = React.memo<ReleasedCertificateCardProps>(
  ({ entry, previewWidth, onOpen }) => {
    const isPmc = entry.certType === 'counseling';
    const paperSpec = PAPER_SIZE_SPECS[entry.snapshot.layout.paperSize] || PAPER_SIZE_SPECS.a4;
    const prevCount = entry.cert.previousCertificates?.length || 0;
    const versionNum = entry.cert.versionNumber || prevCount + 1;

    return (
      <div className="relative flex flex-col">
        {prevCount > 0 && (
          <div
            aria-hidden="true"
            className="absolute -bottom-1.5 inset-x-2 h-full rounded-xl bg-amber-50 border border-amber-300/80 shadow-2xs pointer-events-none"
          />
        )}
        <button
          type="button"
          onClick={() => onOpen(entry.id)}
          className="relative group bg-white border border-slate-200 hover:border-slate-400 rounded-xl overflow-hidden text-left transition cursor-pointer flex flex-col flex-1 focus:outline-none focus:ring-2 focus:ring-slate-900/20"
        >
          {/* Miniature Actual Certificate Face */}
          <div className="relative bg-slate-100/90 border-b border-slate-200 p-3 w-full aspect-[4/3] flex items-center justify-center overflow-hidden">
            <div className="w-full h-full flex items-center justify-center pointer-events-none">
              <CertificateCanvasEditor
                layout={entry.snapshot.layout}
                municipality={entry.snapshotMunicipality}
                logoUrls={entry.snapshot.logoUrls}
                coupleData={entry.snapshot.coupleData}
                signatories={entry.snapshot.signatories}
                issuedCert={entry.cert}
                footerQrDataUrl=""
                isSandboxCert={Boolean(entry.snapshot.isSandboxCert)}
                readOnly={true}
                compactThumbnail={true}
                fixedStageWidth={previewWidth}
                selectedBlockId={null}
                onSelectBlock={NOOP_SELECT_BLOCK}
                onUpdateBlock={NOOP_UPDATE_BLOCK}
              />
            </div>

            {prevCount > 0 && (
              <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-bold inline-flex items-center gap-1 shadow-sm">
                <Layers className="w-3 h-3" />
                <span>
                  Amended v{versionNum} · {prevCount + 1} stacked
                </span>
              </span>
            )}

            {/* Hover / Mobile Tap Enlarge Cue */}
            <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/15 transition-colors flex items-end justify-end p-2.5">
              <span className="opacity-95 md:opacity-0 md:group-hover:opacity-100 transition-opacity bg-slate-900/90 text-white text-[11px] font-semibold px-2.5 py-1 rounded-md inline-flex items-center gap-1.5 shadow-sm">
                <Maximize2 className="w-3 h-3" />
                <span>{prevCount > 0 ? 'View Stacked Versions' : 'View Certificate'}</span>
              </span>
            </div>
          </div>

          {/* Unboxed Archival Metadata */}
          <div className="p-4 space-y-1.5 flex-1 flex flex-col justify-between">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className={`font-bold ${isPmc ? 'text-sky-800' : 'text-emerald-800'}`}>
                  {isPmc ? 'Counseling (PMC)' : 'Orientation (PMO)'}
                </span>
                <span className="font-mono-tabular text-slate-500">{entry.monthLabel}</span>
              </div>

              <h2 className="text-sm font-bold text-slate-900 leading-snug truncate">
                {entry.couple.groomLabel} &amp; {entry.couple.brideLabel}
              </h2>

              <p className="text-[11px] font-mono-tabular text-slate-600 truncate">
                {entry.cert.controlNumber}
                {' · '}
                {entry.snapshot.municipalityName}
              </p>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500 font-mono-tabular">
              <span>Printed {formatVerificationDate(entry.printedAt)}</span>
              <span className="capitalize">
                {paperSpec.shortLabel} · {entry.snapshot.layout.orientation}
              </span>
            </div>
          </div>
        </button>
      </div>
    );
  }
);

export const CertificatesReleased: React.FC<CertificatesReleasedProps> = ({
  initialSection = 'certificates',
  onOpenVerifyCertificate,
}) => {
  const {
    municipalities,
    visibleMunicipalities,
    activeMunicipalityId,
    isSuperAdmin,
    isViewOnly,
    isMunicipalEncoder,
    isMunicipalAssistant,
    canOperateAsEncoderInMunicipality,
    isEffectiveSandboxMode,
    couples,
    sessions,
    counselors,
    forms,
    activeForm,
    issueCoupleCertificate,
    markCertificatePrinted,
    amendAndReissueCoupleCertificates,
    crossLguReferrals,
    decideCrossLguResidency,
  } = useIUPOD();

  const prefersReducedMotion = useReducedMotion();

  const [activeSection, setActiveSection] =
    useState<CertificatesReleasedSection>(initialSection);
  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  const [manilaTodayIso, setManilaTodayIso] = useState<string>(() => getManilaTodayIso());
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getManilaTodayIso();
      setManilaTodayIso((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [trackFilter, setTrackFilter] = useState<ReleasedTrackFilter>('all');
  const [certViewMode, setCertViewMode] = useState<'grid' | 'list'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [visibleCount, setVisibleCount] = useState<number>(INITIAL_VISIBLE_CERTS);
  const [enlargedEntryId, setEnlargedEntryId] = useState<string | null>(null);
  const [attendanceSheetSession, setAttendanceSheetSession] = useState<PMOCSession | null>(null);
  const [pendingPrintTarget, setPendingPrintTarget] = useState<{
    coupleId: string;
    certType: CertificateType;
    sessionId: string;
  } | null>(null);
  const [didTriggerPendingPrint, setDidTriggerPendingPrint] = useState(false);
  const [busyConfirmPendingPrint, setBusyConfirmPendingPrint] = useState(false);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const qrMapRef = useRef<Record<string, string>>({});
  qrMapRef.current = qrMap;
  const [correctingEntry, setCorrectingEntry] = useState<ReleasedCertificateEntry | null>(null);
  const [archiveNotice, setArchiveNotice] = useState<{
    type: 'ok' | 'warn';
    text: string;
  } | null>(null);

  const galleryGridRef = useRef<HTMLDivElement | null>(null);
  const [cardPreviewWidth, setCardPreviewWidth] = useState<number>(310);

  const visibleMuniIdSet = useMemo(
    () => new Set(visibleMunicipalities.map((m) => m.id)),
    [visibleMunicipalities]
  );

  // Flexible per-tab municipality filter across all 3 PMOC Archive sub-tabs
  const [selectedMuniFilter, setSelectedMuniFilter] = useState<string>('all');
  useEffect(() => {
    setSelectedMuniFilter('all');
  }, [activeMunicipalityId]);

  const filterableMunicipalities = useMemo(() => {
    const pool = isSuperAdmin ? municipalities : visibleMunicipalities;
    return [...pool].sort((a, b) => a.name.localeCompare(b.name));
  }, [isSuperAdmin, municipalities, visibleMunicipalities]);

  const effectiveMuniFilterId =
    activeMunicipalityId !== 'all' ? activeMunicipalityId : selectedMuniFilter;

  const muniById = useMemo(
    () => new Map(municipalities.map((m) => [m.id, m])),
    [municipalities]
  );

  // Pre-indexed lookup maps for O(1) fallback snapshot resolution
  const sessionsById = useMemo(
    () => new Map(sessions.map((s) => [s.id, s])),
    [sessions]
  );

  const sessionsByCoupleId = useMemo(() => {
    const map = new Map<string, PMOCSession>();
    for (const s of sessions) {
      for (const cid of s.enrolledCoupleIds) {
        if (!map.has(cid)) map.set(cid, s);
      }
    }
    return map;
  }, [sessions]);

  const formsByMuniId = useMemo(() => {
    const map = new Map<string, (typeof forms)[number]>();
    for (const f of forms) {
      if (!map.has(f.municipalityId)) map.set(f.municipalityId, f);
    }
    return map;
  }, [forms]);

  const counselorsByMuniId = useMemo(() => {
    const map = new Map<string, typeof counselors>();
    for (const c of counselors) {
      const arr = map.get(c.municipalityId);
      if (arr) arr.push(c);
      else map.set(c.municipalityId, [c]);
    }
    return map;
  }, [counselors]);

  const scopedCouples = useMemo(() => {
    if (effectiveMuniFilterId === 'all') {
      if (isSuperAdmin) return couples;
      return couples.filter((c) => visibleMuniIdSet.has(c.municipalityId));
    }
    return couples.filter((c) => c.municipalityId === effectiveMuniFilterId);
  }, [couples, effectiveMuniFilterId, isSuperAdmin, visibleMuniIdSet]);

  const couplesById = useMemo(
    () => new Map(couples.map((c) => [c.id, c])),
    [couples]
  );

  // Scoped sessions that have automatically transferred into "Scheduled Done"
  // (past midnight PH time AND every enrolled couple settled).
  const scheduledDoneItems = useMemo<ScheduledDoneSessionItem[]>(() => {
    const scoped =
      effectiveMuniFilterId === 'all'
        ? isSuperAdmin
          ? sessions
          : sessions.filter((s) => visibleMuniIdSet.has(s.municipalityId))
        : sessions.filter((s) => s.municipalityId === effectiveMuniFilterId);

    const results: ScheduledDoneSessionItem[] = [];
    for (const s of scoped) {
      const evalInfo = evaluateSessionArchiveStatus(s, couplesById, manilaTodayIso);
      if (!evalInfo.isScheduledDone) continue;
      const { key: monthKey, label: monthLabel } = getMonthKeyAndLabel(`${s.date}T12:00:00+08:00`);
      results.push({
        session: s,
        evalInfo,
        municipality: muniById.get(s.municipalityId) || null,
        monthKey,
        monthLabel,
      });
    }

    return results.sort((a, b) => {
      if (a.session.date !== b.session.date) return b.session.date.localeCompare(a.session.date);
      return b.session.startTime.localeCompare(a.session.startTime);
    });
  }, [
    sessions,
    effectiveMuniFilterId,
    isSuperAdmin,
    visibleMuniIdSet,
    couplesById,
    manilaTodayIso,
    muniById,
  ]);

  // Supervisory & Managerial roles (isViewOnly) are strictly view-only in PMOC Archive
  const canPrintCertInMuni = useCallback(
    (muniId: string) => {
      if (isSuperAdmin) return true;
      if (isViewOnly) return false;
      if (isMunicipalAssistant) return true;
      return canOperateAsEncoderInMunicipality(muniId);
    },
    [isSuperAdmin, isViewOnly, isMunicipalAssistant, canOperateAsEncoderInMunicipality]
  );

  const canApproveCrossLguInMuni = useCallback(
    (muniId: string) => {
      if (isSuperAdmin) return true;
      if (isViewOnly) return false;
      if (isMunicipalEncoder) return canOperateAsEncoderInMunicipality(muniId);
      return false;
    },
    [isSuperAdmin, isViewOnly, isMunicipalEncoder, canOperateAsEncoderInMunicipality]
  );

  const scopedCrossLguReferrals = useMemo(() => {
    if (effectiveMuniFilterId !== 'all') {
      return crossLguReferrals.filter((r) => r.homeMunicipalityId === effectiveMuniFilterId);
    }
    if (isSuperAdmin) return crossLguReferrals;
    return crossLguReferrals.filter((r) => visibleMuniIdSet.has(r.homeMunicipalityId));
  }, [crossLguReferrals, effectiveMuniFilterId, isSuperAdmin, visibleMuniIdSet]);

  const crossLguCounts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    for (const r of scopedCrossLguReferrals) {
      if (r.decisionStatus === 'approved') approved += 1;
      else if (r.decisionStatus === 'pending') pending += 1;
    }
    return { pending, approved, total: scopedCrossLguReferrals.length };
  }, [scopedCrossLguReferrals]);

  // Helper for rare legacy printed records lacking printedSnapshot (O(1) map lookups)
  const buildFallbackSnapshot = useCallback(
    (
      cp: CoupleRecord,
      certType: CertificateType,
      cert: IssuedCertificate
    ): ReleasedCertificateSnapshot => {
      const muni = muniById.get(cp.municipalityId) || null;
      const design: CertificateDesign = {
        ...DEFAULT_CERTIFICATE_DESIGN,
        ...(muni?.certificateDesign || {}),
        validityDays: normalizeValidityDays(muni?.certificateDesign?.validityDays),
      };
      const layout = cert.customLayoutOverride
        ? cert.customLayoutOverride
        : getEffectiveCertificateLayout(design, certType, muni?.name || 'Iloilo');
      const cpSession: PMOCSession | null =
        (cp.scheduledSessionId ? sessionsById.get(cp.scheduledSessionId) || null : null) ||
        sessionsByCoupleId.get(cp.id) ||
        null;
      const matchedForm =
        formsByMuniId.get(cp.municipalityId) || formsByMuniId.get('all') || activeForm;
      const muniCounselors = counselorsByMuniId.get(cp.municipalityId) || [];
      const signatories = resolveInitialCertificateSignatories({
        certType,
        session: cpSession,
        municipalityCounselors: muniCounselors,
        allCounselors: counselors,
        issuedCert: cert,
      });
      const isSandboxCert = Boolean(
        cert.isSandbox || cert.controlNumber.toUpperCase().startsWith('SANDBOX-')
      );
      const coupleData = resolveCoupleCertificateData({
        couple: cp,
        formFields: matchedForm?.fields || [],
        municipality: muni,
        design,
        certType,
        session: cpSession,
        issuedCert: cert,
        signatories,
        isSandboxCert,
      });

      return {
        layout,
        logoUrls: [
          muni?.logoUrl || undefined,
          design.additionalLogoUrls?.[0] || undefined,
          design.additionalLogoUrls?.[1] || undefined,
        ],
        municipalityName: muni?.name || 'Iloilo',
        municipalityProvince: muni?.province || 'Iloilo',
        municipalityDistrict: muni?.district || '',
        municipalityLogoUrl: muni?.logoUrl,
        coupleData,
        signatories,
        verificationUrl: buildCertificateVerificationUrl({
          controlNumber: cert.controlNumber,
          verificationHash: cert.verificationHash,
        }),
        isSandboxCert,
      };
    },
    [
      muniById,
      sessionsById,
      sessionsByCoupleId,
      formsByMuniId,
      activeForm,
      counselorsByMuniId,
      counselors,
    ]
  );

  // Collect every printed (non-revoked) PMO & PMC certificate in active scope
  const allReleasedEntries = useMemo<ReleasedCertificateEntry[]>(() => {
    const entries: ReleasedCertificateEntry[] = [];

    const pushIfPrinted = (
      cp: CoupleRecord,
      certType: CertificateType,
      cert: IssuedCertificate | undefined
    ) => {
      if (!cert || cert.revokedAt || !cert.printedAt) return;
      const snapshot = cert.printedSnapshot || buildFallbackSnapshot(cp, certType, cert);
      const { key: monthKey, label: monthLabel } = getMonthKeyAndLabel(cert.printedAt);
      entries.push({
        id: `${cp.id}-${certType}-${cert.controlNumber}`,
        couple: cp,
        certType,
        cert,
        printedAt: cert.printedAt,
        monthKey,
        monthLabel,
        snapshot,
        snapshotMunicipality: buildSnapshotMunicipality(cp.municipalityId, snapshot),
      });
    };

    for (const cp of scopedCouples) {
      const pmoCert =
        cp.orientationCertificate ||
        (cp.certificate && cp.certificate.certificateType !== 'counseling'
          ? cp.certificate
          : undefined);
      const pmcCert =
        cp.counselingCertificate ||
        (cp.certificate?.certificateType === 'counseling' ? cp.certificate : undefined);

      pushIfPrinted(cp, 'orientation', pmoCert);
      pushIfPrinted(cp, 'counseling', pmcCert);
    }

    return entries.sort((a, b) => b.printedAt.localeCompare(a.printedAt));
  }, [scopedCouples, buildFallbackSnapshot]);

  // Fast O(1) lookup from coupleId + certType -> released entry ID for Scheduled Done attendee links
  const releasedEntryByCoupleTrack = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of allReleasedEntries) {
      const k = `${e.couple.id}:${e.certType}`;
      if (!map.has(k)) map.set(k, e.id);
    }
    return map;
  }, [allReleasedEntries]);

  // Context for printing an attendance-confirmed certificate that wasn't printed yet directly from Scheduled Done
  const pendingPrintContext = useMemo(() => {
    if (!pendingPrintTarget) return null;
    const cp = couplesById.get(pendingPrintTarget.coupleId) || null;
    if (!cp) return null;
    const muni = muniById.get(cp.municipalityId) || null;
    if (!muni) return null;
    const cpSession =
      sessionsById.get(pendingPrintTarget.sessionId) ||
      (cp.scheduledSessionId ? sessionsById.get(cp.scheduledSessionId) || null : null) ||
      sessionsByCoupleId.get(cp.id) ||
      null;
    const cert = getActiveCoupleCert(cp, pendingPrintTarget.certType);
    const design: CertificateDesign = {
      ...DEFAULT_CERTIFICATE_DESIGN,
      ...(muni.certificateDesign || {}),
      validityDays: normalizeValidityDays(muni.certificateDesign?.validityDays),
    };
    const layout = cert?.customLayoutOverride
      ? cert.customLayoutOverride
      : getEffectiveCertificateLayout(design, pendingPrintTarget.certType, muni.name);
    const matchedForm =
      formsByMuniId.get(cp.municipalityId) || formsByMuniId.get('all') || activeForm;
    const muniCounselors = counselorsByMuniId.get(cp.municipalityId) || [];
    const signatories = resolveInitialCertificateSignatories({
      certType: pendingPrintTarget.certType,
      session: cpSession,
      municipalityCounselors: muniCounselors,
      allCounselors: counselors,
      issuedCert: cert,
    });
    const isSandboxCert = Boolean(
      cert?.isSandbox ||
        cp.isSandbox ||
        cpSession?.isSandbox ||
        isEffectiveSandboxMode
    );
    const coupleData = resolveCoupleCertificateData({
      couple: cp,
      formFields: matchedForm?.fields || [],
      municipality: muni,
      design,
      certType: pendingPrintTarget.certType,
      session: cpSession,
      issuedCert: cert,
      signatories,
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
      session: cpSession,
      cert,
      certType: pendingPrintTarget.certType,
      layout,
      coupleData,
      logoUrls,
      signatories,
      isSandboxCert,
      verifyUrl,
    };
  }, [
    pendingPrintTarget,
    couplesById,
    muniById,
    sessionsById,
    sessionsByCoupleId,
    formsByMuniId,
    activeForm,
    counselorsByMuniId,
    counselors,
    isEffectiveSandboxMode,
  ]);

  const handleOpenPendingPrintFromScheduledDone = useCallback(
    async (couple: CoupleRecord, certType: CertificateType, session: PMOCSession) => {
      if (!canPrintCertInMuni(couple.municipalityId)) return;
      const existing = getActiveCoupleCert(couple, certType);
      if (!existing) {
        const res = await issueCoupleCertificate(couple.id, certType);
        if (!res.success) {
          setArchiveNotice({
            type: 'warn',
            text: res.error || 'Unable to generate certificate before printing.',
          });
          return;
        }
      }
      setDidTriggerPendingPrint(false);
      setPendingPrintTarget({
        coupleId: couple.id,
        certType,
        sessionId: session.id,
      });
    },
    [canPrintCertInMuni, issueCoupleCertificate]
  );

  const handleConfirmPendingPrintRelease = async () => {
    if (!pendingPrintContext || !pendingPrintContext.cert) return;
    const frozenSnapshot: ReleasedCertificateSnapshot = {
      layout: JSON.parse(JSON.stringify(pendingPrintContext.layout)),
      logoUrls: [...pendingPrintContext.logoUrls] as [
        string | undefined,
        string | undefined,
        string | undefined,
      ],
      municipalityName: pendingPrintContext.municipality.name,
      municipalityProvince: pendingPrintContext.municipality.province,
      municipalityDistrict: pendingPrintContext.municipality.district,
      municipalityLogoUrl: pendingPrintContext.municipality.logoUrl,
      coupleData: JSON.parse(JSON.stringify(pendingPrintContext.coupleData)),
      signatories: JSON.parse(JSON.stringify(pendingPrintContext.signatories)),
      verificationUrl: pendingPrintContext.verifyUrl,
      isSandboxCert: pendingPrintContext.isSandboxCert,
    };

    setBusyConfirmPendingPrint(true);
    const res = await markCertificatePrinted(
      pendingPrintContext.couple.id,
      pendingPrintContext.certType,
      frozenSnapshot
    );
    setBusyConfirmPendingPrint(false);

    if (!res.success) {
      setArchiveNotice({
        type: 'warn',
        text: res.error || 'Failed to record printed certificate.',
      });
      return;
    }

    const trackLabel =
      pendingPrintContext.certType === 'counseling' ? 'Counseling (PMC)' : 'Orientation (PMO)';
    const pairLabel = `${pendingPrintContext.couple.groomLabel} & ${pendingPrintContext.couple.brideLabel}`;
    const ctrl = pendingPrintContext.cert.controlNumber;
    setPendingPrintTarget(null);
    setDidTriggerPendingPrint(false);
    setArchiveNotice({
      type: 'ok',
      text: `${trackLabel} certificate (${ctrl}) for ${pairLabel} confirmed printed and saved to Released Certificates.`,
    });
  };

  // Distinct archive months sorted newest first
  const availableMonths = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const entry of allReleasedEntries) {
      const existing = map.get(entry.monthKey);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(entry.monthKey, {
          key: entry.monthKey,
          label: entry.monthLabel,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [allReleasedEntries]);

  // Reset month filter if active scope no longer contains that month
  useEffect(() => {
    if (selectedMonth === 'all') return;
    if (!availableMonths.some((m) => m.key === selectedMonth)) {
      setSelectedMonth('all');
    }
  }, [availableMonths, selectedMonth]);

  const filteredEntries = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return allReleasedEntries.filter((entry) => {
      if (selectedMonth !== 'all' && entry.monthKey !== selectedMonth) return false;
      if (trackFilter !== 'all' && entry.certType !== trackFilter) return false;
      if (!q) return true;
      return (
        entry.couple.groomLabel.toLowerCase().includes(q) ||
        entry.couple.brideLabel.toLowerCase().includes(q) ||
        entry.couple.registrationNo.toLowerCase().includes(q) ||
        entry.cert.controlNumber.toLowerCase().includes(q) ||
        entry.snapshot.municipalityName.toLowerCase().includes(q) ||
        entry.monthLabel.toLowerCase().includes(q)
      );
    });
  }, [allReleasedEntries, selectedMonth, trackFilter, deferredSearchQuery]);

  const hasGalleryDom =
    activeSection === 'certificates' && certViewMode === 'grid' && filteredEntries.length > 0;

  // Measure gallery grid ONCE via a single shared ResizeObserver with rAF + scrollbar-safe hysteresis
  useEffect(() => {
    if (!hasGalleryDom) return;
    const gridEl = galleryGridRef.current;
    if (!gridEl) return;
    let rafId: number | null = null;
    let hasMeasuredOnce = false;

    const computeCardWidth = () => {
      rafId = null;
      const gridWidth = gridEl.clientWidth;
      if (gridWidth <= 0) return;
      const cols = gridWidth >= 1120 ? 3 : gridWidth >= 680 ? 2 : 1;
      const gapTotal = (cols - 1) * 20;
      const cardInner = Math.max(180, Math.round((gridWidth - gapTotal) / cols - 32));
      setCardPreviewWidth((prev) => {
        if (!hasMeasuredOnce) {
          hasMeasuredOnce = true;
          return cardInner;
        }
        return Math.abs(prev - cardInner) > 18 ? cardInner : prev;
      });
    };

    computeCardWidth();
    const ro = new ResizeObserver(() => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(computeCardWidth);
    });
    ro.observe(gridEl);
    return () => {
      ro.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [hasGalleryDom]);

  // Reset gallery batch size whenever filter/search changes
  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_CERTS);
  }, [selectedMonth, trackFilter, deferredSearchQuery, activeMunicipalityId]);

  const visibleEntries = useMemo(
    () => filteredEntries.slice(0, visibleCount),
    [filteredEntries, visibleCount]
  );

  const metrics = useMemo(() => {
    let pmo = 0;
    let pmc = 0;
    for (const e of allReleasedEntries) {
      if (e.certType === 'counseling') pmc += 1;
      else pmo += 1;
    }
    return {
      total: allReleasedEntries.length,
      pmo,
      pmc,
      months: availableMonths.length,
    };
  }, [allReleasedEntries, availableMonths]);

  const enlargedEntry = useMemo(
    () =>
      enlargedEntryId
        ? allReleasedEntries.find((e) => e.id === enlargedEntryId) || null
        : null,
    [enlargedEntryId, allReleasedEntries]
  );

  const handleOpenEnlarged = useCallback((entryId: string) => {
    setEnlargedEntryId(entryId);
  }, []);

  // Generate real scannable QR data URLs lazily ONLY when an enlarged or pending-print modal is open
  // (avoids blocking the main thread on tab mount with N x QRCode.toDataURL calls for tiny thumbnails)
  useEffect(() => {
    if (!enlargedEntry && !pendingPrintContext) return;
    const rawUrls: string[] = [];
    if (enlargedEntry?.snapshot.verificationUrl) {
      rawUrls.push(enlargedEntry.snapshot.verificationUrl);
    }
    if (pendingPrintContext?.verifyUrl) {
      rawUrls.push(pendingPrintContext.verifyUrl);
    }
    for (const oldCert of enlargedEntry?.cert.previousCertificates || []) {
      const oldUrl =
        oldCert.printedSnapshot?.verificationUrl ||
        buildCertificateVerificationUrl({
          controlNumber: oldCert.controlNumber,
          verificationHash: oldCert.verificationHash,
        });
      if (oldUrl) rawUrls.push(oldUrl);
    }
    const existing = qrMapRef.current;
    const urlsNeeded = Array.from(new Set(rawUrls.filter((url) => Boolean(url) && !existing[url])));
    if (urlsNeeded.length === 0) return;

    let cancelled = false;
    import('qrcode')
      .then((mod) => {
        const QRCodeLib = mod.default || mod;
        return Promise.all(
          urlsNeeded.map(async (url) => {
            try {
              const dataUrl = await QRCodeLib.toDataURL(url, {
                width: 220,
                margin: 1,
                color: { dark: '#0f172a', light: '#ffffff' },
                errorCorrectionLevel: 'M',
              });
              return [url, dataUrl] as const;
            } catch {
              return [url, ''] as const;
            }
          })
        );
      })
      .then((pairs) => {
        if (cancelled) return;
        setQrMap((prev) => {
          const next = { ...prev };
          for (const [u, d] of pairs) {
            if (d) next[u] = d;
          }
          return next;
        });
      })
      .catch(() => {
        // non-fatal QR load error
      });

    return () => {
      cancelled = true;
    };
  }, [enlargedEntry, pendingPrintContext]);

  // Close enlarged / pending-print modal on Escape
  useEffect(() => {
    if (!enlargedEntryId && !pendingPrintTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingPrintTarget) setPendingPrintTarget(null);
        else if (enlargedEntryId) setEnlargedEntryId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enlargedEntryId, pendingPrintTarget]);

  return (
    <div className="space-y-5">
      {/* Archive Amendment / Reissue Feedback Banner */}
      {archiveNotice && (
        <div
          className={`no-print rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            archiveNotice.type === 'warn'
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
          }`}
        >
          <div className="flex items-start gap-2">
            {archiveNotice.type === 'warn' ? (
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            )}
            <span className="font-semibold leading-snug">{archiveNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setArchiveNotice(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Frozen Header & 3-Section Switcher */}
      <StickyTabHeader
        mobileTitle={
          activeSection === 'scheduled_done'
            ? 'Scheduled Done'
            : activeSection === 'cross_lgu_residents'
            ? 'Cross-LGU Residents'
            : 'PMOC Archive'
        }
        mobileBadge={
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular font-bold border ${
              activeSection === 'cross_lgu_residents' && crossLguCounts.pending > 0
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {activeSection === 'scheduled_done'
              ? scheduledDoneItems.length
              : activeSection === 'cross_lgu_residents'
              ? crossLguCounts.pending > 0
                ? `${crossLguCounts.pending} Pending`
                : crossLguCounts.approved
              : metrics.total}
          </span>
        }
        expandLabel="Sections"
      >
        <div className="p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-3.5">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
              <FileBadge2 className="w-5 h-5 text-emerald-700" />
              <span>PMOC Archive</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 hidden md:block">
              {activeSection === 'certificates'
                ? 'Immutable visual archive of printed Orientation (PMO) and Counseling (PMC) certificates. Each card retains the exact layout, logos, and wording printed on its release date.'
                : activeSection === 'scheduled_done'
                ? 'Completed PMOC schedules transferred automatically from PMOC Hub after end of day (12:00 AM PH) once every enrolled couple is settled, with full attendee roster, attendance logs, and certificates.'
                : 'Residents of your municipality who completed their full required PMOC schedule in another Iloilo LGU, ready for Municipal Encoder residency verification and archival.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start xl:self-auto">
            {activeMunicipalityId === 'all' && filterableMunicipalities.length > 1 && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs">
                <Building2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <select
                  aria-label="Filter PMOC Archive by municipality"
                  value={selectedMuniFilter}
                  onChange={(e) => setSelectedMuniFilter(e.target.value)}
                  className="bg-transparent text-slate-800 font-semibold focus:outline-none cursor-pointer max-w-[180px]"
                >
                  <option value="all">
                    All Municipalities ({filterableMunicipalities.length})
                  </option>
                  {filterableMunicipalities.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setActiveSection('certificates')}
              className={`px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition whitespace-nowrap ${
                activeSection === 'certificates'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileBadge2 className="w-3.5 h-3.5" />
              <span>Released Certificates</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular font-extrabold leading-none ${
                  activeSection === 'certificates'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {metrics.total}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('scheduled_done')}
              className={`px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition whitespace-nowrap ${
                activeSection === 'scheduled_done'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Scheduled Done</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular font-extrabold leading-none ${
                  activeSection === 'scheduled_done'
                    ? 'bg-white/20 text-white'
                    : 'bg-indigo-100 text-indigo-800'
                }`}
              >
                {scheduledDoneItems.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('cross_lgu_residents')}
              className={`px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition whitespace-nowrap ${
                activeSection === 'cross_lgu_residents'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Cross-LGU Residents</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular font-extrabold leading-none ${
                  activeSection === 'cross_lgu_residents'
                    ? 'bg-white/20 text-white'
                    : 'bg-teal-100 text-teal-800'
                }`}
              >
                {crossLguCounts.approved}
              </span>
              {crossLguCounts.pending > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular font-extrabold leading-none bg-amber-500 text-white shadow-2xs animate-pulse">
                  {crossLguCounts.pending} Pending
                </span>
              )}
            </button>
          </div>
          </div>
        </div>
      </StickyTabHeader>

      {isViewOnly && (
        <div className="no-print bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-700">
          <strong>View-Only Mode:</strong> You can inspect released certificates, verify QR codes, review completed schedules, and view Cross-LGU resident referrals across your jurisdiction. Printing, amending, and residency approval are reserved for Municipal Encoders and Super Admin.
        </div>
      )}

      {activeSection === 'scheduled_done' ? (
        <ScheduledDoneSessionsPanel
          items={scheduledDoneItems}
          counselors={counselors}
          releasedEntryByCoupleTrack={releasedEntryByCoupleTrack}
          canPrintCertInMuni={canPrintCertInMuni}
          onOpenReleasedCert={handleOpenEnlarged}
          onPrintUnprintedCert={handleOpenPendingPrintFromScheduledDone}
          onOpenAttendanceSheet={(s) => setAttendanceSheetSession(s)}
        />
      ) : activeSection === 'cross_lgu_residents' ? (
        <CrossLguResidentsPanel
          referrals={scopedCrossLguReferrals}
          canApproveInMuni={canApproveCrossLguInMuni}
          onDecide={decideCrossLguResidency}
          onOpenVerifyCertificate={onOpenVerifyCertificate}
          showHomeMuniBadge={effectiveMuniFilterId === 'all'}
        />
      ) : (
        <>
      {/* Streamlined Filter & View Toolbar (Track Counts, Month, Search, List/Gallery Toggle) */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-2xs flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200 text-xs">
            {(
              [
                { id: 'all' as const, label: `All (${metrics.total})` },
                { id: 'orientation' as const, label: `PMO (${metrics.pmo})` },
                { id: 'counseling' as const, label: `PMC (${metrics.pmc})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTrackFilter(tab.id)}
                className={`px-2.5 py-1.5 rounded-md font-semibold cursor-pointer whitespace-nowrap transition ${
                  trackFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative inline-flex items-center">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
            <select
              aria-label="Filter released certificates by month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800 cursor-pointer"
            >
              <option value="all">All Months ({allReleasedEntries.length})</option>
              {availableMonths.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label} ({m.count})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full xl:w-auto">
          <div className="relative flex-1 xl:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search couple, control no, municipality..."
              className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Clear certificate search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Compact List / Visual Gallery Toggle */}
          <div
            role="group"
            aria-label="Certificate layout view"
            className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200 shrink-0"
          >
            <button
              type="button"
              onClick={() => setCertViewMode('list')}
              title="Compact List View"
              className={`px-2 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                certViewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">List</span>
            </button>
            <button
              type="button"
              onClick={() => setCertViewMode('grid')}
              title="Visual Card Gallery"
              className={`px-2 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                certViewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cards</span>
            </button>
          </div>
        </div>
      </div>

      {/* Released Certificates (Compact List or Visual Card Gallery) */}
      {filteredEntries.length === 0 ? (
        <div className="no-print bg-white border border-slate-200 rounded-2xl py-16 px-6 text-center space-y-2">
          <FileBadge2 className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">
            {allReleasedEntries.length === 0
              ? 'No certificates have been printed & released yet'
              : 'No released certificates match your current filter'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {allReleasedEntries.length === 0
              ? 'Print an attendance-confirmed certificate from PMOC Hub Column 3 and confirm printing to freeze its exact visual copy here.'
              : 'Try selecting All Months, switching the PMO/PMC toggle, or clearing the search box.'}
          </p>
          {allReleasedEntries.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedMonth('all');
                setTrackFilter('all');
                setSearchQuery('');
              }}
              className="mt-1 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : certViewMode === 'list' ? (
        <div className="no-print space-y-4" data-no-flip-children="true">
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs divide-y divide-slate-100">
            {visibleEntries.map((entry) => {
              const isPmc = entry.certType === 'counseling';
              const prevCount = entry.cert.previousCertificates?.length || 0;
              const versionNum = entry.cert.versionNumber || prevCount + 1;

              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => handleOpenEnlarged(entry.id)}
                  className="w-full px-4 py-3 text-left hover:bg-slate-50/90 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <span
                      className={`px-2 py-1 rounded-lg text-[10.5px] font-bold shrink-0 border ${
                        isPmc
                          ? 'bg-sky-50 border-sky-200 text-sky-800'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      }`}
                    >
                      {isPmc ? 'PMC' : 'PMO'}
                    </span>

                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                          {entry.couple.groomLabel} &amp; {entry.couple.brideLabel}
                        </span>
                        {prevCount > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[9.5px] font-bold inline-flex items-center gap-1 shrink-0">
                            <Layers className="w-2.5 h-2.5" />
                            <span>v{versionNum} Amended</span>
                          </span>
                        )}
                        {entry.snapshot.isSandboxCert && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[9.5px] font-bold inline-flex items-center gap-0.5 shrink-0">
                            <FlaskConical className="w-2.5 h-2.5" />
                            SBX
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 font-mono-tabular">
                        <span className="font-semibold text-slate-700">
                          {entry.cert.controlNumber}
                        </span>
                        <span className="font-sans">· {entry.snapshot.municipalityName}</span>
                        <span>· Printed {formatVerificationDate(entry.printedAt)}</span>
                      </div>
                    </div>
                  </div>

                  <span className="self-start sm:self-center px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0">
                    <Maximize2 className="w-3 h-3 text-slate-500" />
                    <span>{prevCount > 0 ? 'View Versions' : 'View / Print'}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {filteredEntries.length > visibleEntries.length && (
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + LOAD_MORE_STEP)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
              >
                Show {Math.min(LOAD_MORE_STEP, filteredEntries.length - visibleEntries.length)} More
                Certificates ({filteredEntries.length - visibleEntries.length} remaining)
              </button>
              {filteredEntries.length - visibleEntries.length > LOAD_MORE_STEP && (
                <button
                  type="button"
                  onClick={() => setVisibleCount(filteredEntries.length)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
                >
                  Show All ({filteredEntries.length})
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="no-print space-y-5" data-no-flip-children="true">
          <div
            ref={galleryGridRef}
            data-no-flip-children="true"
            className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5"
          >
            {visibleEntries.map((entry) => (
              <ReleasedCertificateCard
                key={entry.id}
                entry={entry}
                previewWidth={cardPreviewWidth}
                onOpen={handleOpenEnlarged}
              />
            ))}
          </div>

          {filteredEntries.length > visibleEntries.length && (
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + LOAD_MORE_STEP)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
              >
                Show {Math.min(LOAD_MORE_STEP, filteredEntries.length - visibleEntries.length)} More
                Certificates ({filteredEntries.length - visibleEntries.length} remaining)
              </button>
              {filteredEntries.length - visibleEntries.length > LOAD_MORE_STEP && (
                <button
                  type="button"
                  onClick={() => setVisibleCount(filteredEntries.length)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
                >
                  Show All ({filteredEntries.length})
                </button>
              )}
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* Enlarged Actual Printed Certificate Modal */}
      <AnimatePresence>
        {enlargedEntry && (
          <motion.div
            key="released-cert-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setEnlargedEntryId(null)}
            className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              key={`released-cert-modal-${enlargedEntry.id}`}
              initial={
                prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }
              }
              animate={
                prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }
              }
              exit={
                prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }
              }
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden"
            >
              {/* Modal Header */}
              <div className="no-print px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <FileBadge2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="truncate">
                      {enlargedEntry.certType === 'counseling'
                        ? 'Pre-Marriage Counseling (PMC) Certificate'
                        : 'Pre-Marriage Orientation (PMO) Certificate'}{' '}
                      · {enlargedEntry.couple.groomLabel} &amp; {enlargedEntry.couple.brideLabel}
                    </span>
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                    {enlargedEntry.cert.controlNumber}
                    {' · '}Printed {formatPrintedDateTime(enlargedEntry.printedAt)}
                    {enlargedEntry.cert.printedBy ? ` by ${enlargedEntry.cert.printedBy}` : ''}
                    {' · '}Frozen historical format
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!isViewOnly &&
                    isMunicipalEncoder &&
                    canOperateAsEncoderInMunicipality(enlargedEntry.couple.municipalityId) && (
                      <button
                        type="button"
                        onClick={() => setCorrectingEntry(enlargedEntry)}
                        className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-2xs"
                        title="Encoder-only: Correct applicant Name, Birthday or Address and reissue new certificate on top of the old one"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Correct &amp; Reissue</span>
                      </button>
                    )}

                  {canPrintCertInMuni(enlargedEntry.couple.municipalityId) && (
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Printer className="w-4 h-4" />
                      <span>
                        {(enlargedEntry.cert.previousCertificates?.length || 0) > 0
                          ? 'Print Latest Amended Copy'
                          : 'Reprint Official Copy'}
                      </span>
                    </button>
                  )}

                  {onOpenVerifyCertificate && (
                    <button
                      type="button"
                      onClick={() => {
                        const ctrl = enlargedEntry.cert.controlNumber;
                        const hash = enlargedEntry.cert.verificationHash;
                        setEnlargedEntryId(null);
                        onOpenVerifyCertificate(ctrl, hash);
                      }}
                      className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Verify QR</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setEnlargedEntryId(null)}
                    className="p-1.5 text-slate-400 hover:text-slate-900 cursor-pointer"
                    aria-label="Close enlarged certificate"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {enlargedEntry.snapshot.isSandboxCert && (
                <div className="no-print px-5 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-950 flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>SANDBOX CERTIFICATE:</strong> Carries a{' '}
                    <code className="font-mono font-bold">SANDBOX-</code> control number and is
                    watermarked <strong>NOT VALID FOR MARRIAGE LICENSE</strong>.
                  </span>
                </div>
              )}

              {/* Full-Scale Active Certificate on TOP + Superseded Previous Versions Stacked Underneath */}
              <div className="flex-1 overflow-y-scroll overflow-x-hidden p-4 bg-slate-100 space-y-6">
                {(enlargedEntry.cert.previousCertificates?.length || 0) > 0 && (
                  <div className="no-print rounded-xl border border-emerald-300 bg-emerald-50 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        <span>
                          ACTIVE AMENDED CERTIFICATE · v
                          {enlargedEntry.cert.versionNumber ||
                            (enlargedEntry.cert.previousCertificates?.length || 0) + 1}{' '}
                          (Current Official Copy on Top)
                        </span>
                      </span>
                      <span className="text-[11px] font-mono-tabular font-semibold text-emerald-800">
                        Amended {formatVerificationDate(enlargedEntry.cert.amendedAt)}
                        {enlargedEntry.cert.amendedBy ? ` by ${enlargedEntry.cert.amendedBy}` : ''}
                      </span>
                    </div>
                    {enlargedEntry.cert.amendmentReason && (
                      <p className="text-xs text-emerald-900">
                        <strong>Reason for Correction:</strong> {enlargedEntry.cert.amendmentReason}
                      </p>
                    )}
                    {enlargedEntry.cert.amendedFields &&
                      enlargedEntry.cert.amendedFields.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {enlargedEntry.cert.amendedFields.map((ch, idx) => (
                            <span
                              key={`${ch.field}-${idx}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] text-slate-700"
                            >
                              <strong className="text-slate-900">{ch.field}:</strong>
                              <span className="line-through text-rose-700">{ch.before}</span>
                              <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="font-semibold text-emerald-800">{ch.after}</span>
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                )}

                <CertificateCanvasEditor
                  layout={enlargedEntry.snapshot.layout}
                  municipality={enlargedEntry.snapshotMunicipality}
                  logoUrls={enlargedEntry.snapshot.logoUrls}
                  coupleData={enlargedEntry.snapshot.coupleData}
                  signatories={enlargedEntry.snapshot.signatories}
                  issuedCert={enlargedEntry.cert}
                  footerQrDataUrl={qrMap[enlargedEntry.snapshot.verificationUrl] || ''}
                  isSandboxCert={Boolean(enlargedEntry.snapshot.isSandboxCert)}
                  readOnly={true}
                  selectedBlockId={null}
                  onSelectBlock={() => {}}
                  onUpdateBlock={() => {}}
                />

                {/* SUPERSEDED PREVIOUS CERTIFICATE(S) STACKED DIRECTLY UNDERNEATH (never printed) */}
                {(enlargedEntry.cert.previousCertificates?.length || 0) > 0 && (
                  <div className="no-print space-y-4 pt-4 border-t-2 border-dashed border-slate-300">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wide">
                      <History className="w-4 h-4 text-amber-700" />
                      <span>
                        Superseded Previous Certificate(s) · Archived Below Current Copy (
                        {enlargedEntry.cert.previousCertificates!.length})
                      </span>
                    </div>

                    {enlargedEntry.cert.previousCertificates!.map((oldCert, oldIdx) => {
                      const oldSnap =
                        oldCert.printedSnapshot ||
                        buildFallbackSnapshot(
                          enlargedEntry.couple,
                          enlargedEntry.certType,
                          oldCert
                        );
                      const oldMuni = buildSnapshotMunicipality(
                        enlargedEntry.couple.municipalityId,
                        oldSnap
                      );
                      const oldQr = qrMap[oldSnap.verificationUrl] || '';
                      const oldVersion =
                        oldCert.versionNumber ||
                        enlargedEntry.cert.previousCertificates!.length - oldIdx;

                      return (
                        <div
                          key={`${oldCert.controlNumber}-${oldIdx}`}
                          className="rounded-2xl border-2 border-amber-300 bg-white overflow-hidden shadow-xs"
                        >
                          <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold uppercase tracking-wider">
                                  SUPERSEDED · v{oldVersion}
                                </span>
                                <span className="font-mono-tabular font-bold text-slate-900">
                                  {oldCert.controlNumber}
                                </span>
                                {oldCert.supersededByControlNumber && (
                                  <span className="text-[11px] text-slate-600">
                                    → Replaced by{' '}
                                    <strong className="font-mono-tabular text-slate-900">
                                      {oldCert.supersededByControlNumber}
                                    </strong>
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-amber-950">
                                <strong>Reason:</strong> {oldCert.supersededReason || 'Amended by Encoder'}
                                {oldCert.supersededAt
                                  ? ` · Superseded ${formatVerificationDate(oldCert.supersededAt)}`
                                  : ''}
                                {oldCert.supersededBy ? ` by ${oldCert.supersededBy}` : ''}
                              </p>
                            </div>

                            {onOpenVerifyCertificate && (
                              <button
                                type="button"
                                onClick={() => {
                                  const ctrl = oldCert.controlNumber;
                                  const h = oldCert.verificationHash;
                                  setEnlargedEntryId(null);
                                  onOpenVerifyCertificate(ctrl, h);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-950 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>Check Superseded QR</span>
                              </button>
                            )}
                          </div>

                          <div className="relative p-4 bg-slate-100/80 opacity-85">
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden"
                            >
                              <span className="text-4xl sm:text-6xl font-black tracking-[0.22em] text-rose-600/20 -rotate-18 border-4 border-rose-600/20 px-6 py-2 rounded-xl select-none">
                                SUPERSEDED
                              </span>
                            </div>
                            <CertificateCanvasEditor
                              layout={oldSnap.layout}
                              municipality={oldMuni}
                              logoUrls={oldSnap.logoUrls}
                              coupleData={oldSnap.coupleData}
                              signatories={oldSnap.signatories}
                              issuedCert={oldCert}
                              footerQrDataUrl={oldQr}
                              isSandboxCert={Boolean(oldSnap.isSandboxCert)}
                              readOnly={true}
                              selectedBlockId={null}
                              onSelectBlock={() => {}}
                              onUpdateBlock={() => {}}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Direct Print & Confirm Release Modal for Unprinted Certificates inside Scheduled Done */}
      <AnimatePresence>
        {pendingPrintContext && (
          <motion.div
            key="scheduled-done-print-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setPendingPrintTarget(null)}
            className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              key={`scheduled-done-print-modal-${pendingPrintContext.couple.id}-${pendingPrintContext.certType}`}
              initial={
                prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }
              }
              animate={
                prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }
              }
              exit={
                prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }
              }
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden"
            >
              <div className="no-print px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Printer className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="truncate">
                      Print{' '}
                      {pendingPrintContext.certType === 'counseling'
                        ? 'Counseling (PMC)'
                        : 'Orientation (PMO)'}{' '}
                      Certificate · {pendingPrintContext.couple.groomLabel} &amp;{' '}
                      {pendingPrintContext.couple.brideLabel}
                    </span>
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                    {pendingPrintContext.cert?.controlNumber || 'Pending Control No.'}
                    {' · '}
                    {pendingPrintContext.municipality.name}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setDidTriggerPendingPrint(true);
                      window.print();
                    }}
                    className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Certificate</span>
                  </button>

                  {pendingPrintContext.cert && (
                    <button
                      type="button"
                      disabled={busyConfirmPendingPrint}
                      onClick={() => void handleConfirmPendingPrintRelease()}
                      className={`px-3.5 py-2 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                        didTriggerPendingPrint
                          ? 'bg-emerald-700 hover:bg-emerald-800 ring-2 ring-emerald-500/30'
                          : 'bg-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      {busyConfirmPendingPrint ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCheck className="w-3.5 h-3.5" />
                      )}
                      <span>Confirm Printed &amp; Release</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setPendingPrintTarget(null)}
                    className="p-1.5 text-slate-400 hover:text-slate-900 cursor-pointer"
                    aria-label="Close certificate print preview"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-scroll overflow-x-hidden p-4 bg-slate-100">
                <CertificateCanvasEditor
                  layout={pendingPrintContext.layout}
                  municipality={pendingPrintContext.municipality}
                  logoUrls={pendingPrintContext.logoUrls}
                  coupleData={pendingPrintContext.coupleData}
                  signatories={pendingPrintContext.signatories}
                  issuedCert={pendingPrintContext.cert}
                  footerQrDataUrl={qrMap[pendingPrintContext.verifyUrl] || ''}
                  isSandboxCert={pendingPrintContext.isSandboxCert}
                  readOnly={true}
                  selectedBlockId={null}
                  onSelectBlock={() => {}}
                  onUpdateBlock={() => {}}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Printable Official PMOC Attendance Sheet Modal for Scheduled Done Sessions */}
      <PMOCAttendanceSheetModal
        session={attendanceSheetSession}
        onClose={() => setAttendanceSheetSession(null)}
        municipalities={municipalities}
        couples={couples}
        counselors={counselors}
        isSandboxMode={Boolean(attendanceSheetSession?.isSandbox || isEffectiveSandboxMode)}
      />

      {/* Encoder-Only Post-Issuance Correction & Reissue Modal */}
      {correctingEntry && (() => {
        const cp = correctingEntry.couple;
        const muni = muniById.get(cp.municipalityId) || null;
        const cpSession =
          (cp.scheduledSessionId ? sessions.find((s) => s.id === cp.scheduledSessionId) : null) ||
          sessions.find((s) => s.enrolledCoupleIds.includes(cp.id)) ||
          null;
        const matchedForm =
          forms.find((f) => f.municipalityId === cp.municipalityId) ||
          forms.find((f) => f.municipalityId === 'all') ||
          activeForm;

        return (
          <CorrectReissueCertificateModal
            couple={cp}
            session={cpSession}
            municipality={muni}
            formFields={matchedForm?.fields || []}
            onClose={() => setCorrectingEntry(null)}
            onSubmit={(payload) => amendAndReissueCoupleCertificates(cp.id, payload)}
            onSuccess={({ couple: updatedCp, reissuedTypes, mandatoryPmcTriggered }) => {
              const newCert =
                correctingEntry.certType === 'counseling'
                  ? updatedCp.counselingCertificate
                  : updatedCp.orientationCertificate || updatedCp.certificate;
              if (newCert) {
                setEnlargedEntryId(
                  `${updatedCp.id}-${correctingEntry.certType}-${newCert.controlNumber}`
                );
              }
              const trackSummary =
                reissuedTypes.length === 2
                  ? 'both PMO & PMC Certificates'
                  : reissuedTypes[0] === 'counseling'
                  ? 'PMC Certificate'
                  : 'PMO Certificate';
              setArchiveNotice({
                type: mandatoryPmcTriggered ? 'warn' : 'ok',
                text: mandatoryPmcTriggered
                  ? `Amended & reissued ${trackSummary} for ${updatedCp.groomLabel} & ${updatedCp.brideLabel} (${newCert?.controlNumber || ''}). WARNING: Corrected age on schedule date is ≤25 — couple was automatically queued for Mandatory Afternoon PMC in PMOC Hub!`
                  : `Amended & reissued ${trackSummary} for ${updatedCp.groomLabel} & ${updatedCp.brideLabel} (${newCert?.controlNumber || ''}). The previous copy is archived as SUPERSEDED below the new copy.`,
              });
            }}
          />
        );
      })()}
    </div>
  );
};
