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
  FormQuestionField,
  IssuedCertificate,
  Municipality,
  PMOCSession,
  ReleasedCertificateSnapshot,
} from '../types';
import { DEFAULT_CERTIFICATE_DESIGN } from '../lib/supabaseService';
import {
  buildCertificateVerificationUrl,
  normalizeValidityDays,
} from '../utils/certificateVerification';
import {
  getEffectiveCertificateLayout,
  isCouplePart2Completed,
  isMandatoryCounselingCouple,
  resolveCoupleCertificateData,
  resolveInitialCertificateSignatories,
} from '../utils/certificateLayout';
import {
  doAnswersMatch,
  formatAnswerForDisplay,
  getFieldStage,
  getMatrixConfig,
  getSingleMatrixQuestionInfo,
  hasValue,
  lookupMatrixStatementEntry,
  parseMatrixAnswerValue,
} from '../utils/pmocUtils';
import { formatDateMmDdYyyy, formatDateTimeMmDdYyyy } from '../utils/dateFormat';
import { CertificateCanvasEditor } from './CertificateCanvasEditor';
import {
  AlertTriangle,
  Award,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  FileBadge2,
  FlaskConical,
  ListChecks,
  MapPin,
  QrCode,
  Search,
  User,
  Users,
  X,
} from 'lucide-react';

interface CoupleQARecordsProps {
  onOpenVerifyCertificate?: (controlNo: string, hash?: string | null) => void;
}

interface PrintedCertificateBundle {
  certType: CertificateType;
  cert: IssuedCertificate;
  printedAt: string;
  snapshot: ReleasedCertificateSnapshot;
  snapshotMunicipality: Municipality;
}

interface FinishedCoupleEntry {
  couple: CoupleRecord;
  municipalityName: string;
  needsCounseling: boolean;
  isSandbox: boolean;
  pmoCert: IssuedCertificate;
  pmcCert: IssuedCertificate | null;
  latestPrintedAt: string;
}

const NOOP_SELECT_BLOCK = () => {};
const NOOP_UPDATE_BLOCK = () => {};

type StageFilter = 'all' | 'part1' | 'part2';

interface MatrixStatementDisplay {
  key: string;
  code: string;
  statement: string;
  groomRating: string;
  groomReason?: string;
  brideRating: string;
  brideReason?: string;
  differs: boolean;
}

type QACardItem =
  | {
      kind: 'question';
      key: string;
      stage: 'part1' | 'part2';
      code: string;
      label: string;
      audience: FormQuestionField['audience'];
      groomText: string;
      groomReason?: string;
      brideText: string;
      brideReason?: string;
      differs: boolean;
    }
  | {
      kind: 'matrix_group';
      key: string;
      stage: 'part1' | 'part2';
      code: string;
      label: string;
      audience: FormQuestionField['audience'];
      statements: MatrixStatementDisplay[];
      diffCount: number;
    };

interface QACategoryGroup {
  key: string;
  stage: 'part1' | 'part2';
  categoryTitle: string;
  items: QACardItem[];
  rowCount: number;
  diffCount: number;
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

function hasPart1Completed(couple: CoupleRecord): boolean {
  const gBag = couple.intake?.groomAnswers || {};
  const bBag = couple.intake?.brideAnswers || {};
  const groomDone =
    Boolean(couple.intake?.groomSubmittedAt) ||
    Object.keys(gBag).some((k) => !k.startsWith('__') && hasValue(gBag[k]));
  const brideDone =
    Boolean(couple.intake?.brideSubmittedAt) ||
    Object.keys(bBag).some((k) => !k.startsWith('__') && hasValue(bBag[k]));
  return groomDone && brideDone;
}

function getValidPrintedCert(cert?: IssuedCertificate): IssuedCertificate | null {
  if (!cert || cert.revokedAt || !cert.printedAt) return null;
  return cert;
}

function getEffectivePmoCert(cp: CoupleRecord): IssuedCertificate | null {
  const candidate =
    cp.orientationCertificate ||
    (cp.certificate && cp.certificate.certificateType !== 'counseling'
      ? cp.certificate
      : undefined);
  return getValidPrintedCert(candidate);
}

function getEffectivePmcCert(cp: CoupleRecord): IssuedCertificate | null {
  const candidate =
    cp.counselingCertificate ||
    (cp.certificate?.certificateType === 'counseling' ? cp.certificate : undefined);
  return getValidPrintedCert(candidate);
}

interface QACategoryCardProps {
  group: QACategoryGroup;
  isCollapsed: boolean;
  onToggle: (groupKey: string) => void;
}

const QACategoryCard = React.memo<QACategoryCardProps>(({ group, isCollapsed, onToggle }) => {
  const isPart2 = group.stage === 'part2';

  return (
    <section
      className={`bg-white border rounded-2xl overflow-hidden shadow-2xs transition-colors ${
        isPart2 ? 'border-indigo-200/80' : 'border-slate-200'
      }`}
    >
      {/* Clickable Category Accordion Header */}
      <button
        type="button"
        onClick={() => onToggle(group.key)}
        aria-expanded={!isCollapsed}
        className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
          isPart2
            ? 'bg-indigo-50/75 hover:bg-indigo-50 border-b border-indigo-100'
            : 'bg-slate-50/85 hover:bg-slate-100/75 border-b border-slate-200/80'
        } ${isCollapsed ? 'border-b-0' : ''}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider shrink-0 ${
              isPart2 ? 'bg-indigo-700 text-white' : 'bg-sky-700 text-white'
            }`}
          >
            {isPart2 ? 'Part 2' : 'Part 1'}
          </span>
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
            {group.categoryTitle}
          </h3>
          <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10.5px] font-mono-tabular font-semibold text-slate-600 shrink-0">
            {group.rowCount} {group.rowCount === 1 ? 'item' : 'items'}
          </span>
          {group.diffCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-[10.5px] font-mono-tabular font-bold text-amber-900 inline-flex items-center gap-1 shrink-0">
              <AlertTriangle className="w-3 h-3 text-amber-700" />
              <span>
                {group.diffCount} {group.diffCount === 1 ? 'differs' : 'differ'}
              </span>
            </span>
          )}
        </div>

        <span
          aria-hidden="true"
          className="w-7 h-7 rounded-lg bg-white border border-slate-200 inline-flex items-center justify-center text-slate-500 shrink-0"
        >
          {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </span>
      </button>

      {/* Expanded Question & Matrix Rows */}
      {!isCollapsed && (
        <div className="divide-y divide-slate-100">
          {group.items.map((item) => {
            if (item.kind === 'matrix_group') {
              return (
                <div key={item.key} className="divide-y divide-slate-100">
                  {/* Matrix Sub-Header */}
                  <div className="px-4 py-2.5 bg-slate-50/70 flex flex-wrap items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-slate-200/90 text-slate-700 font-mono-tabular text-[10px] font-bold">
                      {item.code}
                    </span>
                    <span className="text-xs font-bold text-slate-900">{item.label}</span>
                    <span className="text-[11px] text-slate-500">
                      ({item.statements.length} statements)
                    </span>
                  </div>

                  {/* Individual Statements */}
                  {item.statements.map((stmt) => (
                    <div
                      key={stmt.key}
                      className={`px-4 py-3 text-xs transition-colors ${
                        stmt.differs
                          ? 'bg-amber-50/55 border-l-3 border-l-amber-400'
                          : 'hover:bg-slate-50/60'
                      }`}
                    >
                      {/* Desktop: 3-column aligned with sticky Groom / Bride header */}
                      <div className="hidden md:grid md:grid-cols-[minmax(0,38%)_minmax(0,31%)_minmax(0,31%)] md:gap-4 items-start">
                        <div className="flex items-start gap-2 pl-2 min-w-0">
                          <span className="text-[10px] font-mono-tabular font-semibold text-slate-400 mt-0.5 shrink-0">
                            {stmt.code}
                          </span>
                          <div className="min-w-0 flex-1">
                            <span className="text-xs text-slate-800 leading-snug break-words">
                              {stmt.statement}
                            </span>
                            {stmt.differs && (
                              <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9.5px] font-bold uppercase tracking-wide align-middle">
                                Differs
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="border-l border-slate-100 pl-3 min-w-0">
                          <div
                            className={`leading-snug break-words ${
                              stmt.groomRating.startsWith('—')
                                ? 'text-slate-400'
                                : 'text-slate-900 font-semibold'
                            }`}
                          >
                            {stmt.groomRating}
                          </div>
                          {stmt.groomReason && (
                            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug break-words">
                              Reason: {stmt.groomReason}
                            </p>
                          )}
                        </div>

                        <div className="border-l border-slate-100 pl-3 min-w-0">
                          <div
                            className={`leading-snug break-words ${
                              stmt.brideRating.startsWith('—')
                                ? 'text-slate-400'
                                : 'text-slate-900 font-semibold'
                            }`}
                          >
                            {stmt.brideRating}
                          </div>
                          {stmt.brideReason && (
                            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug break-words">
                              Reason: {stmt.brideReason}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Mobile: Stacked Question + Side-by-side Groom / Bride cards (Zero horizontal scroll) */}
                      <div className="md:hidden space-y-2">
                        <div className="flex items-start gap-2">
                          <span className="text-[10px] font-mono-tabular font-semibold text-slate-400 mt-0.5 shrink-0">
                            {stmt.code}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-slate-800 leading-snug break-words">
                              {stmt.statement}
                            </p>
                            {stmt.differs && (
                              <span className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9.5px] font-bold uppercase tracking-wide">
                                Differs
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="rounded-lg bg-sky-50/65 border border-sky-200/70 p-2 min-w-0">
                            <div className="text-[9.5px] font-bold uppercase tracking-wider text-sky-700 mb-0.5">
                              Groom
                            </div>
                            <div
                              className={`text-xs leading-snug break-words ${
                                stmt.groomRating.startsWith('—')
                                  ? 'text-slate-400'
                                  : 'text-slate-900 font-semibold'
                              }`}
                            >
                              {stmt.groomRating}
                            </div>
                            {stmt.groomReason && (
                              <p className="text-[10.5px] text-slate-600 mt-1 leading-snug break-words">
                                Reason: {stmt.groomReason}
                              </p>
                            )}
                          </div>

                          <div className="rounded-lg bg-rose-50/65 border border-rose-200/70 p-2 min-w-0">
                            <div className="text-[9.5px] font-bold uppercase tracking-wider text-rose-700 mb-0.5">
                              Bride
                            </div>
                            <div
                              className={`text-xs leading-snug break-words ${
                                stmt.brideRating.startsWith('—')
                                  ? 'text-slate-400'
                                  : 'text-slate-900 font-semibold'
                              }`}
                            >
                              {stmt.brideRating}
                            </div>
                            {stmt.brideReason && (
                              <p className="text-[10.5px] text-slate-600 mt-1 leading-snug break-words">
                                Reason: {stmt.brideReason}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              );
            }

            // Standard Question Row
            return (
              <div
                key={item.key}
                className={`px-4 py-3 text-xs transition-colors ${
                  item.differs
                    ? 'bg-amber-50/55 border-l-3 border-l-amber-400'
                    : 'hover:bg-slate-50/60'
                }`}
              >
                {/* Desktop: 3-column aligned with sticky Groom / Bride header */}
                <div className="hidden md:grid md:grid-cols-[minmax(0,38%)_minmax(0,31%)_minmax(0,31%)] md:gap-4 items-start">
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono-tabular text-[10px] font-bold shrink-0 mt-0.5">
                      {item.code}
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-semibold text-slate-900 leading-snug break-words">
                        {item.label}
                      </span>
                      {item.differs && (
                        <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9.5px] font-bold uppercase tracking-wide align-middle">
                          Differs
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="border-l border-slate-100 pl-3 min-w-0">
                    <div
                      className={`leading-snug break-words ${
                        item.groomText.startsWith('—')
                          ? 'text-slate-400'
                          : 'text-slate-900 font-medium'
                      }`}
                    >
                      {item.groomText}
                    </div>
                    {item.groomReason && (
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug break-words">
                        Reason: {item.groomReason}
                      </p>
                    )}
                  </div>

                  <div className="border-l border-slate-100 pl-3 min-w-0">
                    <div
                      className={`leading-snug break-words ${
                        item.brideText.startsWith('—')
                          ? 'text-slate-400'
                          : 'text-slate-900 font-medium'
                      }`}
                    >
                      {item.brideText}
                    </div>
                    {item.brideReason && (
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug break-words">
                        Reason: {item.brideReason}
                      </p>
                    )}
                  </div>
                </div>

                {/* Mobile: Stacked Question + Side-by-side Groom / Bride cards (Zero horizontal scroll) */}
                <div className="md:hidden space-y-2">
                  <div className="flex items-start gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono-tabular text-[10px] font-bold shrink-0 mt-0.5">
                      {item.code}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 leading-snug break-words">
                        {item.label}
                      </p>
                      {item.differs && (
                        <span className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9.5px] font-bold uppercase tracking-wide">
                          Differs
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg bg-sky-50/65 border border-sky-200/70 p-2 min-w-0">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-sky-700 mb-0.5">
                        Groom
                      </div>
                      <div
                        className={`text-xs leading-snug break-words ${
                          item.groomText.startsWith('—')
                            ? 'text-slate-400'
                            : 'text-slate-900 font-medium'
                        }`}
                      >
                        {item.groomText}
                      </div>
                      {item.groomReason && (
                        <p className="text-[10.5px] text-slate-600 mt-1 leading-snug break-words">
                          Reason: {item.groomReason}
                        </p>
                      )}
                    </div>

                    <div className="rounded-lg bg-rose-50/65 border border-rose-200/70 p-2 min-w-0">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-rose-700 mb-0.5">
                        Bride
                      </div>
                      <div
                        className={`text-xs leading-snug break-words ${
                          item.brideText.startsWith('—')
                            ? 'text-slate-400'
                            : 'text-slate-900 font-medium'
                        }`}
                      >
                        {item.brideText}
                      </div>
                      {item.brideReason && (
                        <p className="text-[10.5px] text-slate-600 mt-1 leading-snug break-words">
                          Reason: {item.brideReason}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
});

export const CoupleQARecords: React.FC<CoupleQARecordsProps> = ({
  onOpenVerifyCertificate,
}) => {
  const {
    municipalities,
    visibleMunicipalities,
    activeMunicipalityId,
    isSuperAdmin,
    rawCouples,
    rawSessions,
    counselors,
    forms,
    activeForm,
  } = useIUPOD();

  const prefersReducedMotion = useReducedMotion();

  const [selectedCoupleId, setSelectedCoupleId] = useState<string>('');
  const [selectedMuniFilter, setSelectedMuniFilter] = useState<string>('all');
  const [mobileListOpen, setMobileListOpen] = useState(false);
  const [coupleSearch, setCoupleSearch] = useState('');
  const deferredCoupleSearch = useDeferredValue(coupleSearch);

  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [questionSearch, setQuestionSearch] = useState('');
  const deferredQuestionSearch = useDeferredValue(questionSearch);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Actual Printed Certificate preview modal state
  const [certModalOpen, setCertModalOpen] = useState(false);
  const [activeCertType, setActiveCertType] = useState<CertificateType>('orientation');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const qrMapRef = useRef<Record<string, string>>({});
  qrMapRef.current = qrMap;

  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSelectedMuniFilter('all');
  }, [activeMunicipalityId]);

  useEffect(() => {
    if (mobileListOpen) {
      window.setTimeout(() => mobileSearchInputRef.current?.focus(), 60);
    }
  }, [mobileListOpen]);

  const visibleMuniIdSet = useMemo(
    () => new Set(visibleMunicipalities.map((m) => m.id)),
    [visibleMunicipalities]
  );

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

  // Pre-indexed lookup maps for O(1) form & lazy certificate snapshot resolution
  const formsByMuniId = useMemo(() => {
    const map = new Map<string, (typeof forms)[number]>();
    for (const f of forms) {
      if (!map.has(f.municipalityId)) map.set(f.municipalityId, f);
    }
    return map;
  }, [forms]);

  const sessionsById = useMemo(
    () => new Map(rawSessions.map((s) => [s.id, s])),
    [rawSessions]
  );

  const sessionsByCoupleId = useMemo(() => {
    const map = new Map<string, PMOCSession>();
    for (const s of rawSessions) {
      for (const cid of s.enrolledCoupleIds) {
        if (!map.has(cid)) map.set(cid, s);
      }
    }
    return map;
  }, [rawSessions]);

  const counselorsByMuniId = useMemo(() => {
    const map = new Map<string, typeof counselors>();
    for (const c of counselors) {
      const arr = map.get(c.municipalityId);
      if (arr) arr.push(c);
      else map.set(c.municipalityId, [c]);
    }
    return map;
  }, [counselors]);

  // Scoped couples respecting each role's scope + optional per-tab municipality filter
  const scopedCouples = useMemo(() => {
    if (effectiveMuniFilterId === 'all') {
      if (isSuperAdmin) return rawCouples;
      return rawCouples.filter((c) => visibleMuniIdSet.has(c.municipalityId));
    }
    return rawCouples.filter((c) => c.municipalityId === effectiveMuniFilterId);
  }, [rawCouples, effectiveMuniFilterId, isSuperAdmin, visibleMuniIdSet]);

  // Fallback snapshot builder — called LAZILY only when the user actually opens a certificate modal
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
        cert.isSandbox || cp.isSandbox || cert.controlNumber.toUpperCase().startsWith('SANDBOX-')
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

  // Strict start-to-printed-certificate finished couples list
  const finishedCouples = useMemo<FinishedCoupleEntry[]>(() => {
    const list: FinishedCoupleEntry[] = [];

    for (const cp of scopedCouples) {
      if (!hasPart1Completed(cp)) continue;
      if (!isCouplePart2Completed(cp)) continue;

      const pmoRaw = getEffectivePmoCert(cp);
      if (!pmoRaw) continue;

      const needsCounseling = isMandatoryCounselingCouple(cp);
      const pmcRaw = getEffectivePmcCert(cp);
      if (needsCounseling && !pmcRaw) continue;

      const latestPrintedAt =
        pmcRaw && pmcRaw.printedAt! > pmoRaw.printedAt!
          ? pmcRaw.printedAt!
          : pmoRaw.printedAt!;

      const isSandbox = Boolean(
        cp.isSandbox ||
          pmoRaw.isSandbox ||
          pmcRaw?.isSandbox ||
          pmoRaw.controlNumber.toUpperCase().startsWith('SANDBOX-')
      );

      list.push({
        couple: cp,
        municipalityName:
          muniById.get(cp.municipalityId)?.name ||
          pmoRaw.printedSnapshot?.municipalityName ||
          'Iloilo',
        needsCounseling,
        isSandbox,
        pmoCert: pmoRaw,
        pmcCert: pmcRaw,
        latestPrintedAt,
      });
    }

    return list.sort((a, b) => b.latestPrintedAt.localeCompare(a.latestPrintedAt));
  }, [scopedCouples, muniById]);

  // Filtered couples in the Master sidebar / mobile drawer
  const filteredSidebarCouples = useMemo(() => {
    const q = deferredCoupleSearch.trim().toLowerCase();
    if (!q) return finishedCouples;
    return finishedCouples.filter((entry) => {
      const cp = entry.couple;
      return (
        cp.groomLabel.toLowerCase().includes(q) ||
        cp.brideLabel.toLowerCase().includes(q) ||
        cp.registrationNo.toLowerCase().includes(q) ||
        entry.municipalityName.toLowerCase().includes(q) ||
        entry.pmoCert.controlNumber.toLowerCase().includes(q) ||
        (entry.pmcCert?.controlNumber.toLowerCase().includes(q) ?? false)
      );
    });
  }, [finishedCouples, deferredCoupleSearch]);

  // Synchronously resolve selected index/entry from the active visible list
  const selectedIndex = useMemo(() => {
    if (finishedCouples.length === 0) return -1;
    if (selectedCoupleId) {
      const idx = finishedCouples.findIndex((e) => e.couple.id === selectedCoupleId);
      if (idx >= 0) return idx;
    }
    return 0;
  }, [finishedCouples, selectedCoupleId]);

  const selectedEntry = selectedIndex >= 0 ? finishedCouples[selectedIndex] : null;
  const deferredSelectedEntry = useDeferredValue(selectedEntry);

  const sandboxFinishedCount = useMemo(
    () => finishedCouples.filter((e) => e.isSandbox).length,
    [finishedCouples]
  );

  // Build Category-grouped Part 1 -> Part 2 accordion sections for the selected couple
  const {
    categoryGroups,
    part1QuestionCount,
    part2QuestionCount,
    totalDiffCount,
    visibleRowCount,
  } = useMemo(() => {
    const targetEntry = deferredSelectedEntry || selectedEntry;
    if (!targetEntry) {
      return {
        categoryGroups: [] as QACategoryGroup[],
        part1QuestionCount: 0,
        part2QuestionCount: 0,
        totalDiffCount: 0,
        visibleRowCount: 0,
      };
    }

    const cp = targetEntry.couple;
    const matchedForm =
      formsByMuniId.get(cp.municipalityId) || formsByMuniId.get('all') || activeForm;
    const fields = matchedForm?.fields || [];
    const part1Fields = fields.filter((f) => getFieldStage(f) === 'part1_pre_intake');
    const part2Fields = fields.filter((f) => getFieldStage(f) === 'part2_office_exam');

    const qFilter = deferredQuestionSearch.trim().toLowerCase();
    const groups: QACategoryGroup[] = [];
    let allDiffsInStage = 0;

    const appendStageCategories = (
      stage: 'part1' | 'part2',
      stageFields: FormQuestionField[],
      groomBag: Record<string, any>,
      brideBag: Record<string, any>
    ) => {
      if (stageFilter === 'part1' && stage !== 'part1') return;
      if (stageFilter === 'part2' && stage !== 'part2') return;

      const prefix = stage === 'part1' ? 'P1' : 'P2';
      const defaultCategory =
        stage === 'part1' ? 'Pre-Marriage Intake Questions' : 'Supervised In-Office Exam';

      const groupByCat = new Map<string, QACategoryGroup>();
      const ensureGroup = (catName: string): QACategoryGroup => {
        const cleanCat = catName.trim() || defaultCategory;
        const mapKey = `${stage}::${cleanCat.toLowerCase()}`;
        let grp = groupByCat.get(mapKey);
        if (!grp) {
          grp = {
            key: mapKey,
            stage,
            categoryTitle: cleanCat,
            items: [],
            rowCount: 0,
            diffCount: 0,
          };
          groupByCat.set(mapKey, grp);
          groups.push(grp);
        }
        return grp;
      };

      stageFields.forEach((field, idx) => {
        const qNum = idx + 1;
        const code = `${prefix}-Q${qNum}`;
        const gRaw = groomBag[field.id];
        const bRaw = brideBag[field.id];
        const catTitle = (field.category || '').trim() || defaultCategory;

        if (field.type === 'likert_matrix') {
          const singleInfo = getSingleMatrixQuestionInfo(field);
          const cfg = getMatrixConfig(field);
          const statements = cfg.statements.map((s) => s.trim()).filter(Boolean);
          const gParsed = parseMatrixAnswerValue(gRaw);
          const bParsed = parseMatrixAnswerValue(bRaw);

          if (singleInfo.isSingleStatement && singleInfo.singleStatement) {
            const stmt = singleInfo.singleStatement;
            const gEntry = lookupMatrixStatementEntry(gParsed, stmt);
            const bEntry = lookupMatrixStatementEntry(bParsed, stmt);
            const gText =
              field.audience === 'bride_only'
                ? '— (Bride only)'
                : gEntry?.rating?.trim() || '—';
            const bText =
              field.audience === 'groom_only'
                ? '— (Groom only)'
                : bEntry?.rating?.trim() || '—';
            const differs =
              field.audience === 'both' &&
              Boolean(gEntry?.rating?.trim()) &&
              Boolean(bEntry?.rating?.trim()) &&
              gEntry!.rating.trim().toLowerCase() !== bEntry!.rating.trim().toLowerCase();

            if (differs) allDiffsInStage += 1;
            if (differencesOnly && !differs) return;

            const matchesSearch =
              !qFilter ||
              singleInfo.combinedLabel.toLowerCase().includes(qFilter) ||
              catTitle.toLowerCase().includes(qFilter) ||
              gText.toLowerCase().includes(qFilter) ||
              bText.toLowerCase().includes(qFilter);

            if (matchesSearch) {
              const grp = ensureGroup(catTitle);
              grp.items.push({
                kind: 'question',
                key: `${stage}-${field.id}`,
                stage,
                code,
                label: singleInfo.combinedLabel,
                audience: field.audience,
                groomText: gText,
                groomReason: field.audience === 'bride_only' ? undefined : gEntry?.reason?.trim(),
                brideText: bText,
                brideReason: field.audience === 'groom_only' ? undefined : bEntry?.reason?.trim(),
                differs,
              });
              grp.rowCount += 1;
              if (differs) grp.diffCount += 1;
            }
            return;
          }

          // Multi-statement rating grid
          const allStatements: string[] = [...statements];
          for (const extraKey of [...Object.keys(gParsed), ...Object.keys(bParsed)]) {
            const trimmed = extraKey.trim();
            if (
              trimmed &&
              !allStatements.some((s) => s.toLowerCase() === trimmed.toLowerCase())
            ) {
              allStatements.push(trimmed);
            }
          }

          const headerMatches =
            !qFilter ||
            field.label.toLowerCase().includes(qFilter) ||
            catTitle.toLowerCase().includes(qFilter);

          const matchedStatements: MatrixStatementDisplay[] = [];
          let matrixDiffs = 0;

          allStatements.forEach((stmt, sIdx) => {
            const gEntry = lookupMatrixStatementEntry(gParsed, stmt);
            const bEntry = lookupMatrixStatementEntry(bParsed, stmt);
            const gRating =
              field.audience === 'bride_only'
                ? '— (Bride only)'
                : gEntry?.rating?.trim() || '—';
            const bRating =
              field.audience === 'groom_only'
                ? '— (Groom only)'
                : bEntry?.rating?.trim() || '—';
            const differs =
              field.audience === 'both' &&
              Boolean(gEntry?.rating?.trim()) &&
              Boolean(bEntry?.rating?.trim()) &&
              gEntry!.rating.trim().toLowerCase() !== bEntry!.rating.trim().toLowerCase();

            if (differs) allDiffsInStage += 1;
            if (differencesOnly && !differs) return;

            const rowMatches =
              headerMatches ||
              stmt.toLowerCase().includes(qFilter) ||
              gRating.toLowerCase().includes(qFilter) ||
              bRating.toLowerCase().includes(qFilter);

            if (rowMatches) {
              matchedStatements.push({
                key: `${stage}-${field.id}-stmt-${sIdx}`,
                code: `${code}.${sIdx + 1}`,
                statement: stmt,
                groomRating: gRating,
                groomReason: field.audience === 'bride_only' ? undefined : gEntry?.reason?.trim(),
                brideRating: bRating,
                brideReason: field.audience === 'groom_only' ? undefined : bEntry?.reason?.trim(),
                differs,
              });
              if (differs) matrixDiffs += 1;
            }
          });

          if (matchedStatements.length > 0) {
            const grp = ensureGroup(catTitle);
            grp.items.push({
              kind: 'matrix_group',
              key: `${stage}-${field.id}-matrix`,
              stage,
              code,
              label: field.label,
              audience: field.audience,
              statements: matchedStatements,
              diffCount: matrixDiffs,
            });
            grp.rowCount += matchedStatements.length;
            grp.diffCount += matrixDiffs;
          }
          return;
        }

        const gText =
          field.audience === 'bride_only'
            ? '— (Bride only)'
            : formatAnswerForDisplay(gRaw);
        const bText =
          field.audience === 'groom_only'
            ? '— (Groom only)'
            : formatAnswerForDisplay(bRaw);
        const differs =
          field.audience === 'both' &&
          hasValue(gRaw) &&
          hasValue(bRaw) &&
          !doAnswersMatch(gRaw, bRaw);

        if (differs) allDiffsInStage += 1;
        if (differencesOnly && !differs) return;

        const matchesSearch =
          !qFilter ||
          field.label.toLowerCase().includes(qFilter) ||
          catTitle.toLowerCase().includes(qFilter) ||
          gText.toLowerCase().includes(qFilter) ||
          bText.toLowerCase().includes(qFilter);

        if (matchesSearch) {
          const grp = ensureGroup(catTitle);
          grp.items.push({
            kind: 'question',
            key: `${stage}-${field.id}`,
            stage,
            code,
            label: field.label,
            audience: field.audience,
            groomText: gText,
            brideText: bText,
            differs,
          });
          grp.rowCount += 1;
          if (differs) grp.diffCount += 1;
        }
      });
    };

    appendStageCategories(
      'part1',
      part1Fields,
      cp.intake.groomAnswers || {},
      cp.intake.brideAnswers || {}
    );
    appendStageCategories(
      'part2',
      part2Fields,
      cp.intake.part2GroomAnswers || {},
      cp.intake.part2BrideAnswers || {}
    );

    const visibleRows = groups.reduce((acc, g) => acc + g.rowCount, 0);

    return {
      categoryGroups: groups,
      part1QuestionCount: part1Fields.length,
      part2QuestionCount: part2Fields.length,
      totalDiffCount: allDiffsInStage,
      visibleRowCount: visibleRows,
    };
  }, [
    deferredSelectedEntry,
    selectedEntry,
    formsByMuniId,
    activeForm,
    stageFilter,
    differencesOnly,
    deferredQuestionSearch,
  ]);

  const handleToggleGroup = useCallback((groupKey: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
  }, []);

  const allGroupsCollapsed =
    categoryGroups.length > 0 && categoryGroups.every((g) => Boolean(collapsedGroups[g.key]));

  const handleToggleAllGroups = () => {
    if (allGroupsCollapsed) {
      setCollapsedGroups({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of categoryGroups) next[g.key] = true;
      setCollapsedGroups(next);
    }
  };

  // Lazily construct the printed certificate snapshot ONLY when the certificate modal is actually open
  const activeModalBundle: PrintedCertificateBundle | null = useMemo(() => {
    if (!certModalOpen || !selectedEntry) return null;
    const usePmc = activeCertType === 'counseling' && Boolean(selectedEntry.pmcCert);
    const certType: CertificateType = usePmc ? 'counseling' : 'orientation';
    const cert = usePmc ? selectedEntry.pmcCert! : selectedEntry.pmoCert;
    const snapshot =
      cert.printedSnapshot || buildFallbackSnapshot(selectedEntry.couple, certType, cert);
    return {
      certType,
      cert,
      printedAt: cert.printedAt!,
      snapshot,
      snapshotMunicipality: buildSnapshotMunicipality(selectedEntry.couple.municipalityId, snapshot),
    };
  }, [certModalOpen, selectedEntry, activeCertType, buildFallbackSnapshot]);

  // Generate QR data URL LAZILY only when the certificate preview modal is opened
  useEffect(() => {
    if (!certModalOpen || !activeModalBundle) return;
    const url = activeModalBundle.snapshot.verificationUrl;
    if (!url || qrMapRef.current[url]) return;

    let cancelled = false;
    import('qrcode')
      .then((mod) => {
        const QRCodeLib = mod.default || mod;
        return QRCodeLib.toDataURL(url, {
          width: 220,
          margin: 1,
          color: { dark: '#0f172a', light: '#ffffff' },
          errorCorrectionLevel: 'M',
        });
      })
      .then((dataUrl) => {
        if (cancelled || !dataUrl) return;
        setQrMap((prev) => (prev[url] ? prev : { ...prev, [url]: dataUrl }));
      })
      .catch(() => {
        // non-fatal QR load error
      });

    return () => {
      cancelled = true;
    };
  }, [certModalOpen, activeModalBundle]);

  // Close certificate modal or mobile drawer on Escape
  useEffect(() => {
    if (!certModalOpen && !mobileListOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (certModalOpen) setCertModalOpen(false);
        else if (mobileListOpen) setMobileListOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [certModalOpen, mobileListOpen]);

  const openCertificateModal = (certType: CertificateType) => {
    setActiveCertType(certType);
    setCertModalOpen(true);
  };

  const handleStepCouple = (delta: -1 | 1) => {
    if (finishedCouples.length <= 1 || selectedIndex < 0) return;
    const nextIdx = (selectedIndex + delta + finishedCouples.length) % finishedCouples.length;
    setSelectedCoupleId(finishedCouples[nextIdx].couple.id);
  };

  const handleSelectCouple = (coupleId: string) => {
    setSelectedCoupleId(coupleId);
    setMobileListOpen(false);
  };

  const renderCoupleListContent = (isMobileDrawer: boolean) => (
    <>
      <div className="p-3 border-b border-slate-200 bg-slate-50/90 space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <ListChecks className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs font-bold text-slate-900 truncate">Couple Q&amp;A</h2>
              <p className="text-[10.5px] text-slate-500 font-mono-tabular">
                {finishedCouples.length} finished
                {sandboxFinishedCount > 0 ? ` · ${sandboxFinishedCount} sandbox` : ''}
              </p>
            </div>
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileListOpen(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 cursor-pointer"
              aria-label="Close couple list"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            finishedCouples.length > 1 && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleStepCouple(-1)}
                  title="Previous couple"
                  aria-label="Previous couple"
                  className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStepCouple(1)}
                  title="Next couple"
                  aria-label="Next couple"
                  className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )
          )}
        </div>

        {/* Municipality Filter (Supervisors / Managers / Super Admin when viewing All LGUs) */}
        {activeMunicipalityId === 'all' && filterableMunicipalities.length > 1 && (
          <div className="relative flex items-center">
            <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
            <select
              aria-label="Filter finished couples by municipality"
              value={selectedMuniFilter}
              onChange={(e) => setSelectedMuniFilter(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800 cursor-pointer"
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

        {/* Searchable Couple Input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            ref={isMobileDrawer ? mobileSearchInputRef : undefined}
            type="text"
            value={coupleSearch}
            onChange={(e) => setCoupleSearch(e.target.value)}
            placeholder="Search groom, bride, reg #, cert #..."
            className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
          {coupleSearch && (
            <button
              type="button"
              onClick={() => setCoupleSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Clear couple search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Couple Cards */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {filteredSidebarCouples.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            {finishedCouples.length === 0
              ? 'No completed couples in this scope yet.'
              : `No couples match "${coupleSearch}".`}
          </div>
        ) : (
          filteredSidebarCouples.map((entry) => {
            const isSelected = selectedEntry?.couple.id === entry.couple.id;
            return (
              <button
                key={entry.couple.id}
                type="button"
                onClick={() => handleSelectCouple(entry.couple.id)}
                aria-current={isSelected ? 'true' : undefined}
                className={`w-full px-3.5 py-2.5 text-left transition cursor-pointer flex flex-col gap-1 ${
                  isSelected
                    ? 'bg-slate-900 text-white'
                    : 'bg-white hover:bg-slate-50 text-slate-900'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold leading-snug line-clamp-2">
                    {entry.couple.groomLabel} &amp; {entry.couple.brideLabel}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold shrink-0 ${
                      isSelected
                        ? 'bg-white/15 text-white'
                        : entry.pmcCert
                        ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    }`}
                  >
                    {entry.pmcCert ? 'PMO+PMC' : 'PMO'}
                  </span>
                </div>

                <div
                  className={`flex items-center justify-between gap-1.5 text-[10.5px] font-mono-tabular ${
                    isSelected ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  <span className="truncate">
                    {entry.couple.registrationNo} · {entry.municipalityName}
                  </span>
                  <span className="shrink-0">{formatDateMmDdYyyy(entry.latestPrintedAt)}</span>
                </div>

                {entry.isSandbox && (
                  <span
                    className={`self-start px-1.5 py-0.2 rounded text-[9.5px] font-semibold inline-flex items-center gap-1 ${
                      isSelected
                        ? 'bg-amber-400/20 text-amber-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    <FlaskConical className="w-2.5 h-2.5" />
                    <span>Sandbox</span>
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </>
  );

  return (
    <div className="space-y-4">
      {/* Mobile Compact Sticky Couple Switcher Bar (< lg) */}
      <div className="lg:hidden no-print sticky top-[56px] z-30 bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl px-3 py-2 shadow-xs flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMobileListOpen(true)}
          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
        >
          <span className="w-7 h-7 rounded-lg bg-slate-900 text-white inline-flex items-center justify-center shrink-0">
            <Users className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {selectedEntry
                ? `Couple ${selectedIndex + 1} of ${finishedCouples.length} · Tap to switch`
                : 'Couple Q&A Records'}
            </p>
            <p className="text-xs font-bold text-slate-900 truncate">
              {selectedEntry
                ? `${selectedEntry.couple.groomLabel} & ${selectedEntry.couple.brideLabel}`
                : 'No completed couples yet'}
            </p>
          </div>
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        {finishedCouples.length > 1 && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleStepCouple(-1)}
              aria-label="Previous couple"
              className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleStepCouple(1)}
              aria-label="Next couple"
              className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Master-Detail Split Layout */}
      <div className="flex flex-col lg:flex-row lg:items-start gap-4">
        {/* LEFT MASTER SIDEBAR (Desktop lg+) */}
        <aside className="hidden lg:flex lg:flex-col w-[310px] xl:w-[340px] shrink-0 sticky top-[76px] max-h-[calc(100vh-92px)] bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
          {renderCoupleListContent(false)}
        </aside>

        {/* RIGHT DETAIL PANE */}
        <div className="flex-1 min-w-0 space-y-3.5">
          {!selectedEntry ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                <ListChecks className="w-5 h-5" />
              </div>
              <h2 className="text-sm font-bold text-slate-900">
                No Completed Start-to-Certificate Couples Yet
              </h2>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Couples appear here once both partners complete Part 1, complete Part 2, and have
                all required certificates printed (PMO for 26+, or both PMO &amp; PMC for 25 and
                below).
              </p>
            </div>
          ) : (
            <>
              {/* Compact 1-Line Couple Summary Bar + Printed Certificate Buttons */}
              <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-2xs flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                      {selectedEntry.couple.groomLabel} &amp; {selectedEntry.couple.brideLabel}
                    </h1>
                    {selectedEntry.isSandbox && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-300 text-[10px] font-bold">
                        <FlaskConical className="w-3 h-3 text-amber-700" />
                        <span>Sandbox</span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-600">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      {selectedEntry.municipalityName}
                    </span>
                    <span className="font-mono-tabular">
                      Reg #:{' '}
                      <strong className="text-slate-900">{selectedEntry.couple.registrationNo}</strong>
                    </span>
                    {selectedEntry.couple.targetWeddingDate && (
                      <span className="font-mono-tabular">
                        Wedding:{' '}
                        <strong className="text-slate-900">
                          {formatDateMmDdYyyy(selectedEntry.couple.targetWeddingDate)}
                        </strong>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {selectedEntry.pmcCert ? 'PMO & PMC Printed' : 'PMO Printed'}
                    </span>
                  </div>
                </div>

                {/* Clickable Printed Certificate Buttons */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openCertificateModal('orientation')}
                    className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer whitespace-nowrap"
                  >
                    <FileBadge2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{selectedEntry.pmcCert ? 'PMO Cert' : 'View Certificate'}</span>
                    <span className="px-1.5 py-0.5 rounded bg-white/15 font-mono-tabular text-[10px]">
                      {selectedEntry.pmoCert.controlNumber}
                    </span>
                  </button>

                  {selectedEntry.pmcCert && (
                    <button
                      type="button"
                      onClick={() => openCertificateModal('counseling')}
                      className="px-3 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer whitespace-nowrap"
                    >
                      <Award className="w-3.5 h-3.5 shrink-0" />
                      <span>PMC Cert</span>
                      <span className="px-1.5 py-0.5 rounded bg-white/15 font-mono-tabular text-[10px]">
                        {selectedEntry.pmcCert.controlNumber}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Q&A Filter Toolbar (Stage + Differences Only + Expand/Collapse + Search) */}
              <div className="bg-white border border-slate-200 rounded-2xl px-3.5 py-2.5 shadow-2xs flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: `All (${part1QuestionCount + part2QuestionCount})` },
                      { id: 'part1', label: `Part 1 (${part1QuestionCount})` },
                      { id: 'part2', label: `Part 2 (${part2QuestionCount})` },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setStageFilter(pill.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                        stageFilter === pill.id
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}

                  {/* Differences Only Toggle */}
                  <button
                    type="button"
                    onClick={() => setDifferencesOnly((v) => !v)}
                    aria-pressed={differencesOnly}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap border ${
                      differencesOnly
                        ? 'bg-amber-600 border-amber-600 text-white shadow-2xs'
                        : totalDiffCount > 0
                        ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                        : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Differences Only</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono-tabular font-extrabold ${
                        differencesOnly
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-200/80 text-amber-950'
                      }`}
                    >
                      {totalDiffCount}
                    </span>
                  </button>

                  {categoryGroups.length > 1 && (
                    <button
                      type="button"
                      onClick={handleToggleAllGroups}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {allGroupsCollapsed ? 'Expand All' : 'Collapse All'}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 w-full xl:w-auto">
                  <span className="text-[11px] text-slate-500 font-mono-tabular whitespace-nowrap hidden sm:inline">
                    {visibleRowCount} {visibleRowCount === 1 ? 'row' : 'rows'}
                  </span>
                  <div className="relative flex-1 xl:w-60">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={questionSearch}
                      onChange={(e) => setQuestionSearch(e.target.value)}
                      placeholder="Filter questions or answers..."
                      className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                    {questionSearch && (
                      <button
                        type="button"
                        onClick={() => setQuestionSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label="Clear question filter"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Mobile Compact Groom / Bride Submission Timestamps Strip (< md) */}
              <div className="md:hidden grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-xl bg-sky-950 text-white p-2.5 space-y-1">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    <User className="w-3 h-3" />
                    <span>Groom</span>
                  </div>
                  <p className="font-bold text-xs truncate">{selectedEntry.couple.groomLabel}</p>
                  <p className="text-[10px] text-sky-200/90 font-mono-tabular">
                    P1: {formatDateTimeMmDdYyyy(selectedEntry.couple.intake.groomSubmittedAt, '—')}
                  </p>
                  <p className="text-[10px] text-sky-200/90 font-mono-tabular">
                    P2:{' '}
                    {formatDateTimeMmDdYyyy(
                      selectedEntry.couple.intake.part2GroomSubmittedAt,
                      '—'
                    )}
                  </p>
                </div>

                <div className="rounded-xl bg-rose-950 text-white p-2.5 space-y-1">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                    <User className="w-3 h-3" />
                    <span>Bride</span>
                  </div>
                  <p className="font-bold text-xs truncate">{selectedEntry.couple.brideLabel}</p>
                  <p className="text-[10px] text-rose-200/90 font-mono-tabular">
                    P1: {formatDateTimeMmDdYyyy(selectedEntry.couple.intake.brideSubmittedAt, '—')}
                  </p>
                  <p className="text-[10px] text-rose-200/90 font-mono-tabular">
                    P2:{' '}
                    {formatDateTimeMmDdYyyy(
                      selectedEntry.couple.intake.part2BrideSubmittedAt,
                      '—'
                    )}
                  </p>
                </div>
              </div>

              {/* Sticky Desktop Groom vs. Bride Comparison Header (md+) */}
              <div className="hidden md:grid md:grid-cols-[minmax(0,38%)_minmax(0,31%)_minmax(0,31%)] md:gap-4 sticky top-[68px] z-20 rounded-2xl bg-slate-900 text-white px-4 py-3 shadow-md border border-slate-800 text-xs">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Grouped by Category
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5">
                    Questions (Part 1 → Part 2)
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    Click any category card below to collapse or expand
                  </div>
                </div>

                <div className="border-l border-slate-700/80 pl-3 min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                    <User className="w-3 h-3" />
                    <span>Groom</span>
                    {selectedEntry.couple.intake.part2GroomVia === 'paper_staff' && (
                      <span className="px-1.5 py-0.2 rounded bg-sky-800/80 text-[9.5px] font-sans text-sky-100">
                        Paper P2
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5 truncate">
                    {selectedEntry.couple.groomLabel}
                  </div>
                  <div className="mt-1 space-y-0.5 text-[10.5px] text-sky-100/90 font-mono-tabular">
                    <div className="flex items-center gap-1 truncate">
                      <Clock className="w-3 h-3 text-sky-300 shrink-0" />
                      <span className="text-sky-300 font-sans font-semibold">P1:</span>
                      <span className="truncate">
                        {formatDateTimeMmDdYyyy(selectedEntry.couple.intake.groomSubmittedAt, '—')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 truncate">
                      <Clock className="w-3 h-3 text-sky-300 shrink-0" />
                      <span className="text-sky-300 font-sans font-semibold">P2:</span>
                      <span className="truncate">
                        {formatDateTimeMmDdYyyy(
                          selectedEntry.couple.intake.part2GroomSubmittedAt,
                          '—'
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="border-l border-slate-700/80 pl-3 min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                    <User className="w-3 h-3" />
                    <span>Bride</span>
                    {selectedEntry.couple.intake.part2BrideVia === 'paper_staff' && (
                      <span className="px-1.5 py-0.2 rounded bg-rose-800/80 text-[9.5px] font-sans text-rose-100">
                        Paper P2
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5 truncate">
                    {selectedEntry.couple.brideLabel}
                  </div>
                  <div className="mt-1 space-y-0.5 text-[10.5px] text-rose-100/90 font-mono-tabular">
                    <div className="flex items-center gap-1 truncate">
                      <Clock className="w-3 h-3 text-rose-300 shrink-0" />
                      <span className="text-rose-300 font-sans font-semibold">P1:</span>
                      <span className="truncate">
                        {formatDateTimeMmDdYyyy(selectedEntry.couple.intake.brideSubmittedAt, '—')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 truncate">
                      <Clock className="w-3 h-3 text-rose-300 shrink-0" />
                      <span className="text-rose-300 font-sans font-semibold">P2:</span>
                      <span className="truncate">
                        {formatDateTimeMmDdYyyy(
                          selectedEntry.couple.intake.part2BrideSubmittedAt,
                          '—'
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Grouped Category Accordion Cards */}
              <div
                data-no-flip-children="true"
                className={`space-y-3 transition-opacity duration-150 ${
                  deferredSelectedEntry && deferredSelectedEntry.couple.id !== selectedEntry.couple.id
                    ? 'opacity-60'
                    : 'opacity-100'
                }`}
              >
                {categoryGroups.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl py-12 px-6 text-center space-y-2">
                    <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto" />
                    <p className="text-sm font-semibold text-slate-900">
                      {differencesOnly
                        ? 'No differing answers found in this view'
                        : 'No questions match your current filter'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {differencesOnly
                        ? 'Groom and Bride matched on every question in this section. Turn off "Differences Only" to view all answers.'
                        : 'Try clearing the search box or switching between Part 1, Part 2, and All.'}
                    </p>
                    {differencesOnly && (
                      <button
                        type="button"
                        onClick={() => setDifferencesOnly(false)}
                        className="mt-1 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                      >
                        Show All Answers
                      </button>
                    )}
                  </div>
                ) : (
                  categoryGroups.map((group) => (
                    <QACategoryCard
                      key={group.key}
                      group={group}
                      isCollapsed={Boolean(collapsedGroups[group.key])}
                      onToggle={handleToggleGroup}
                    />
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Mobile Couple Picker Drawer (< lg) */}
      <AnimatePresence>
        {mobileListOpen && (
          <motion.div
            key="couple-qa-mobile-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setMobileListOpen(false)}
            className="lg:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          >
            <motion.div
              key="couple-qa-mobile-drawer-panel"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 24 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 18 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md h-[82vh] bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
            >
              {renderCoupleListContent(true)}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Actual Printed Certificate Modal (Exact Frozen Format, Zero-Shake Scroll Gutter) */}
      <AnimatePresence>
        {certModalOpen && selectedEntry && activeModalBundle && (
          <motion.div
            key="couple-qa-cert-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setCertModalOpen(false)}
            className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          >
            <motion.div
              key={`couple-qa-cert-modal-${selectedEntry.couple.id}-${activeModalBundle.certType}`}
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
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
                      {activeModalBundle.certType === 'counseling'
                        ? 'Pre-Marriage Counseling (PMC) Certificate'
                        : 'Pre-Marriage Orientation (PMO) Certificate'}{' '}
                      · {selectedEntry.couple.groomLabel} &amp; {selectedEntry.couple.brideLabel}
                    </span>
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                    {activeModalBundle.cert.controlNumber}
                    {' · '}Printed {formatDateTimeMmDdYyyy(activeModalBundle.printedAt)}
                    {activeModalBundle.cert.printedBy
                      ? ` by ${activeModalBundle.cert.printedBy}`
                      : ''}
                    {' · '}Actual printed format
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedEntry.pmcCert && (
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                      <button
                        type="button"
                        onClick={() => setActiveCertType('orientation')}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition cursor-pointer ${
                          activeModalBundle.certType === 'orientation'
                            ? 'bg-emerald-700 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        PMO Orientation
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveCertType('counseling')}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition cursor-pointer ${
                          activeModalBundle.certType === 'counseling'
                            ? 'bg-indigo-700 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        PMC Counseling
                      </button>
                    </div>
                  )}

                  {onOpenVerifyCertificate && (
                    <button
                      type="button"
                      onClick={() => {
                        const ctrl = activeModalBundle.cert.controlNumber;
                        const hash = activeModalBundle.cert.verificationHash;
                        setCertModalOpen(false);
                        onOpenVerifyCertificate(ctrl, hash);
                      }}
                      className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Verify QR</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setCertModalOpen(false)}
                    className="p-1.5 text-slate-400 hover:text-slate-900 cursor-pointer"
                    aria-label="Close printed certificate viewer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {activeModalBundle.snapshot.isSandboxCert && (
                <div className="no-print px-5 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-950 flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>SANDBOX CERTIFICATE:</strong> Carries a{' '}
                    <code className="font-mono font-bold">SANDBOX-</code> control number and is
                    watermarked <strong>NOT VALID FOR MARRIAGE LICENSE</strong>.
                  </span>
                </div>
              )}

              {/* Full-Scale Exact Printed Certificate Face */}
              <div className="flex-1 overflow-y-scroll overflow-x-hidden p-4 bg-slate-100">
                <CertificateCanvasEditor
                  layout={activeModalBundle.snapshot.layout}
                  municipality={activeModalBundle.snapshotMunicipality}
                  logoUrls={activeModalBundle.snapshot.logoUrls}
                  coupleData={activeModalBundle.snapshot.coupleData}
                  signatories={activeModalBundle.snapshot.signatories}
                  issuedCert={activeModalBundle.cert}
                  footerQrDataUrl={qrMap[activeModalBundle.snapshot.verificationUrl] || ''}
                  isSandboxCert={Boolean(activeModalBundle.snapshot.isSandboxCert)}
                  readOnly={true}
                  selectedBlockId={null}
                  onSelectBlock={NOOP_SELECT_BLOCK}
                  onUpdateBlock={NOOP_UPDATE_BLOCK}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
