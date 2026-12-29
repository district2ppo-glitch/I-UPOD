import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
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
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileBadge2,
  FlaskConical,
  ListChecks,
  MapPin,
  QrCode,
  Search,
  User,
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
  pmoCert: PrintedCertificateBundle;
  pmcCert: PrintedCertificateBundle | null;
  latestPrintedAt: string;
}

type StageFilter = 'all' | 'part1' | 'part2';

type TableRenderRow =
  | {
      kind: 'section';
      key: string;
      stage: 'part1' | 'part2';
      title: string;
      subtitle: string;
      questionCount: number;
    }
  | {
      kind: 'matrix_header';
      key: string;
      stage: 'part1' | 'part2';
      code: string;
      label: string;
      category: string;
      statementCount: number;
    }
  | {
      kind: 'matrix_statement';
      key: string;
      stage: 'part1' | 'part2';
      code: string;
      statement: string;
      audience: FormQuestionField['audience'];
      groomRating: string;
      groomReason?: string;
      brideRating: string;
      brideReason?: string;
      differs: boolean;
    }
  | {
      kind: 'question';
      key: string;
      stage: 'part1' | 'part2';
      code: string;
      label: string;
      category: string;
      audience: FormQuestionField['audience'];
      groomText: string;
      groomReason?: string;
      brideText: string;
      brideReason?: string;
      differs: boolean;
    };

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
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [coupleSearch, setCoupleSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [questionSearch, setQuestionSearch] = useState('');

  // Actual Printed Certificate preview modal state
  const [certModalOpen, setCertModalOpen] = useState(false);
  const [activeCertType, setActiveCertType] = useState<CertificateType>('orientation');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const visibleMuniIdSet = useMemo(
    () => new Set(visibleMunicipalities.map((m) => m.id)),
    [visibleMunicipalities]
  );

  const muniById = useMemo(
    () => new Map(municipalities.map((m) => [m.id, m])),
    [municipalities]
  );

  // Scoped couples respecting each role's existing scope (includes both Live and Sandbox couples)
  const scopedCouples = useMemo(() => {
    if (activeMunicipalityId === 'all') {
      if (isSuperAdmin) return rawCouples;
      return rawCouples.filter((c) => visibleMuniIdSet.has(c.municipalityId));
    }
    return rawCouples.filter((c) => c.municipalityId === activeMunicipalityId);
  }, [rawCouples, activeMunicipalityId, isSuperAdmin, visibleMuniIdSet]);

  // Fallback snapshot builder for any rare legacy printed certificate lacking printedSnapshot
  const buildFallbackSnapshot = (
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
      (cp.scheduledSessionId
        ? rawSessions.find((s) => s.id === cp.scheduledSessionId) || null
        : null) ||
      rawSessions.find((s) => s.enrolledCoupleIds.includes(cp.id)) ||
      null;
    const matchedForm =
      forms.find((f) => f.municipalityId === cp.municipalityId) ||
      forms.find((f) => f.municipalityId === 'all') ||
      activeForm;
    const muniCounselors = counselors.filter((c) => c.municipalityId === cp.municipalityId);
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
  };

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

      const pmoSnap =
        pmoRaw.printedSnapshot || buildFallbackSnapshot(cp, 'orientation', pmoRaw);
      const pmoBundle: PrintedCertificateBundle = {
        certType: 'orientation',
        cert: pmoRaw,
        printedAt: pmoRaw.printedAt!,
        snapshot: pmoSnap,
        snapshotMunicipality: buildSnapshotMunicipality(cp.municipalityId, pmoSnap),
      };

      let pmcBundle: PrintedCertificateBundle | null = null;
      if (pmcRaw) {
        const pmcSnap =
          pmcRaw.printedSnapshot || buildFallbackSnapshot(cp, 'counseling', pmcRaw);
        pmcBundle = {
          certType: 'counseling',
          cert: pmcRaw,
          printedAt: pmcRaw.printedAt!,
          snapshot: pmcSnap,
          snapshotMunicipality: buildSnapshotMunicipality(cp.municipalityId, pmcSnap),
        };
      }

      const latestPrintedAt =
        pmcBundle && pmcBundle.printedAt > pmoBundle.printedAt
          ? pmcBundle.printedAt
          : pmoBundle.printedAt;

      const isSandbox = Boolean(
        cp.isSandbox ||
          pmoRaw.isSandbox ||
          pmcRaw?.isSandbox ||
          pmoRaw.controlNumber.toUpperCase().startsWith('SANDBOX-')
      );

      list.push({
        couple: cp,
        municipalityName: muniById.get(cp.municipalityId)?.name || pmoSnap.municipalityName || 'Iloilo',
        needsCounseling,
        isSandbox,
        pmoCert: pmoBundle,
        pmcCert: pmcBundle,
        latestPrintedAt,
      });
    }

    return list.sort((a, b) => b.latestPrintedAt.localeCompare(a.latestPrintedAt));
  }, [scopedCouples, muniById, rawSessions, counselors, forms, activeForm]);

  // Keep selected couple valid when scope/list changes
  useEffect(() => {
    if (finishedCouples.length === 0) {
      if (selectedCoupleId) setSelectedCoupleId('');
      return;
    }
    if (!finishedCouples.some((e) => e.couple.id === selectedCoupleId)) {
      setSelectedCoupleId(finishedCouples[0].couple.id);
    }
  }, [finishedCouples, selectedCoupleId]);

  // Close searchable couple dropdown on outside click or Escape
  useEffect(() => {
    if (!dropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dropdownOpen]);

  useEffect(() => {
    if (dropdownOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [dropdownOpen]);

  const filteredDropdownCouples = useMemo(() => {
    const q = coupleSearch.trim().toLowerCase();
    if (!q) return finishedCouples;
    return finishedCouples.filter((entry) => {
      const cp = entry.couple;
      return (
        cp.groomLabel.toLowerCase().includes(q) ||
        cp.brideLabel.toLowerCase().includes(q) ||
        cp.registrationNo.toLowerCase().includes(q) ||
        entry.municipalityName.toLowerCase().includes(q) ||
        entry.pmoCert.cert.controlNumber.toLowerCase().includes(q) ||
        (entry.pmcCert?.cert.controlNumber.toLowerCase().includes(q) ?? false)
      );
    });
  }, [finishedCouples, coupleSearch]);

  const sandboxFinishedCount = useMemo(
    () => finishedCouples.filter((e) => e.isSandbox).length,
    [finishedCouples]
  );

  const selectedIndex = useMemo(
    () => finishedCouples.findIndex((e) => e.couple.id === selectedCoupleId),
    [finishedCouples, selectedCoupleId]
  );

  const selectedEntry = selectedIndex >= 0 ? finishedCouples[selectedIndex] : null;

  // Generate QR data URLs for the selected couple's printed certificate(s)
  useEffect(() => {
    if (!selectedEntry) return;
    const urlsNeeded = [
      selectedEntry.pmoCert.snapshot.verificationUrl,
      selectedEntry.pmcCert?.snapshot.verificationUrl,
    ]
      .filter((u): u is string => Boolean(u))
      .filter((u) => !qrMap[u]);
    if (urlsNeeded.length === 0) return;

    let cancelled = false;
    Promise.all(
      urlsNeeded.map(async (url) => {
        try {
          const dataUrl = await QRCode.toDataURL(url, {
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
    ).then((pairs) => {
      if (cancelled) return;
      setQrMap((prev) => {
        const next = { ...prev };
        for (const [u, d] of pairs) {
          if (d) next[u] = d;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [selectedEntry, qrMap]);

  // Build ordered Part 1 -> Part 2 vertical rows for the selected couple
  const { tableRows, part1QuestionCount, part2QuestionCount, totalRowCount } = useMemo(() => {
    if (!selectedEntry) {
      return {
        tableRows: [] as TableRenderRow[],
        part1QuestionCount: 0,
        part2QuestionCount: 0,
        totalRowCount: 0,
      };
    }

    const cp = selectedEntry.couple;
    const matchedForm =
      forms.find((f) => f.municipalityId === cp.municipalityId) ||
      forms.find((f) => f.municipalityId === 'all') ||
      activeForm;
    const fields = matchedForm?.fields || [];
    const part1Fields = fields.filter((f) => getFieldStage(f) === 'part1_pre_intake');
    const part2Fields = fields.filter((f) => getFieldStage(f) === 'part2_office_exam');

    const qFilter = questionSearch.trim().toLowerCase();
    const rows: TableRenderRow[] = [];

    const appendStageRows = (
      stage: 'part1' | 'part2',
      stageFields: FormQuestionField[],
      groomBag: Record<string, any>,
      brideBag: Record<string, any>
    ) => {
      if (stageFilter === 'part1' && stage !== 'part1') return;
      if (stageFilter === 'part2' && stage !== 'part2') return;

      const stageRows: TableRenderRow[] = [];
      const prefix = stage === 'part1' ? 'P1' : 'P2';

      stageFields.forEach((field, idx) => {
        const qNum = idx + 1;
        const code = `${prefix}-Q${qNum}`;
        const gRaw = groomBag[field.id];
        const bRaw = brideBag[field.id];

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

            const matchesSearch =
              !qFilter ||
              singleInfo.combinedLabel.toLowerCase().includes(qFilter) ||
              (field.category || '').toLowerCase().includes(qFilter) ||
              gText.toLowerCase().includes(qFilter) ||
              bText.toLowerCase().includes(qFilter);

            if (matchesSearch) {
              stageRows.push({
                kind: 'question',
                key: `${stage}-${field.id}`,
                stage,
                code,
                label: singleInfo.combinedLabel,
                category: field.category || '',
                audience: field.audience,
                groomText: gText,
                groomReason: field.audience === 'bride_only' ? undefined : gEntry?.reason?.trim(),
                brideText: bText,
                brideReason: field.audience === 'groom_only' ? undefined : bEntry?.reason?.trim(),
                differs,
              });
            }
            return;
          }

          // Multi-statement Likert / Statement Rating Grid: expand each statement into its own aligned row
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

          const statementRows: TableRenderRow[] = [];
          const headerMatches =
            !qFilter ||
            field.label.toLowerCase().includes(qFilter) ||
            (field.category || '').toLowerCase().includes(qFilter);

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

            const rowMatches =
              headerMatches ||
              stmt.toLowerCase().includes(qFilter) ||
              gRating.toLowerCase().includes(qFilter) ||
              bRating.toLowerCase().includes(qFilter);

            if (rowMatches) {
              statementRows.push({
                kind: 'matrix_statement',
                key: `${stage}-${field.id}-stmt-${sIdx}`,
                stage,
                code: `${code}.${sIdx + 1}`,
                statement: stmt,
                audience: field.audience,
                groomRating: gRating,
                groomReason: field.audience === 'bride_only' ? undefined : gEntry?.reason?.trim(),
                brideRating: bRating,
                brideReason: field.audience === 'groom_only' ? undefined : bEntry?.reason?.trim(),
                differs,
              });
            }
          });

          if (statementRows.length > 0) {
            stageRows.push({
              kind: 'matrix_header',
              key: `${stage}-${field.id}-hdr`,
              stage,
              code,
              label: field.label,
              category: field.category || '',
              statementCount: allStatements.length,
            });
            stageRows.push(...statementRows);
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

        const matchesSearch =
          !qFilter ||
          field.label.toLowerCase().includes(qFilter) ||
          (field.category || '').toLowerCase().includes(qFilter) ||
          gText.toLowerCase().includes(qFilter) ||
          bText.toLowerCase().includes(qFilter);

        if (matchesSearch) {
          stageRows.push({
            kind: 'question',
            key: `${stage}-${field.id}`,
            stage,
            code,
            label: field.label,
            category: field.category || '',
            audience: field.audience,
            groomText: gText,
            brideText: bText,
            differs,
          });
        }
      });

      if (stageRows.length > 0) {
        rows.push({
          kind: 'section',
          key: `section-${stage}`,
          stage,
          title:
            stage === 'part1'
              ? 'Part 1 — Pre-Marriage Intake Questionnaire'
              : 'Part 2 — Supervised In-Office Exam',
          subtitle:
            stage === 'part1'
              ? 'Questions answered during initial couple intake in exact form order'
              : 'Blind supervised exam responses in exact form order',
          questionCount: stageFields.length,
        });
        rows.push(...stageRows);
      }
    };

    appendStageRows(
      'part1',
      part1Fields,
      cp.intake.groomAnswers || {},
      cp.intake.brideAnswers || {}
    );
    appendStageRows(
      'part2',
      part2Fields,
      cp.intake.part2GroomAnswers || {},
      cp.intake.part2BrideAnswers || {}
    );

    const dataRows = rows.filter(
      (r) => r.kind === 'question' || r.kind === 'matrix_statement'
    ).length;

    return {
      tableRows: rows,
      part1QuestionCount: part1Fields.length,
      part2QuestionCount: part2Fields.length,
      totalRowCount: dataRows,
    };
  }, [selectedEntry, forms, activeForm, stageFilter, questionSearch]);

  const activeModalBundle: PrintedCertificateBundle | null = useMemo(() => {
    if (!selectedEntry) return null;
    if (activeCertType === 'counseling' && selectedEntry.pmcCert) {
      return selectedEntry.pmcCert;
    }
    return selectedEntry.pmoCert;
  }, [selectedEntry, activeCertType]);

  const openCertificateModal = (certType: CertificateType) => {
    setActiveCertType(certType);
    setCertModalOpen(true);
  };

  const handleStepCouple = (delta: -1 | 1) => {
    if (finishedCouples.length <= 1 || selectedIndex < 0) return;
    const nextIdx = (selectedIndex + delta + finishedCouples.length) % finishedCouples.length;
    setSelectedCoupleId(finishedCouples[nextIdx].couple.id);
  };

  return (
    <div className="space-y-5">
      {/* Page Header + Searchable Couple Selector */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                <ListChecks className="w-4 h-4" />
              </div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                Couple Q&amp;A Records
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono-tabular">
                {finishedCouples.length} Finished {finishedCouples.length === 1 ? 'Couple' : 'Couples'}
              </span>
              {sandboxFinishedCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1 font-mono-tabular">
                  <FlaskConical className="w-3 h-3" />
                  {sandboxFinishedCount} Sandbox
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 max-w-2xl">
              Complete Part 1 to Part 2 question-and-answer log for live and sandbox couples who
              completed every stage through official certificate printing.
            </p>
          </div>

          {/* Searchable Couple Dropdown + Prev / Next */}
          {finishedCouples.length > 0 && selectedEntry && (
            <div className="flex items-center gap-2 w-full lg:w-auto">
              <div className="relative flex-1 lg:w-[390px]" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setDropdownOpen((v) => !v)}
                  aria-expanded={dropdownOpen}
                  aria-haspopup="listbox"
                  className="w-full px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100/80 border border-slate-300 rounded-xl text-left flex items-center justify-between gap-2 transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Selected Couple ({selectedIndex + 1} of {finishedCouples.length})
                    </div>
                    <div className="text-sm font-bold text-slate-900 truncate flex items-center gap-1.5">
                      <span className="truncate">
                        {selectedEntry.couple.groomLabel} &amp; {selectedEntry.couple.brideLabel}
                      </span>
                      {selectedEntry.isSandbox && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                          Sandbox
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-tabular truncate">
                      {selectedEntry.couple.registrationNo} · {selectedEntry.municipalityName}
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                      dropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {dropdownOpen && (
                  <div className="absolute right-0 mt-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-xl z-40 overflow-hidden">
                    <div className="p-2.5 border-b border-slate-100 bg-slate-50">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          ref={searchInputRef}
                          type="text"
                          value={coupleSearch}
                          onChange={(e) => setCoupleSearch(e.target.value)}
                          placeholder="Search groom, bride, reg #, control #, LGU..."
                          className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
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

                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100" role="listbox">
                      {filteredDropdownCouples.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-500">
                          No finished couples match "{coupleSearch}".
                        </div>
                      ) : (
                        filteredDropdownCouples.map((entry) => {
                          const isSelected = entry.couple.id === selectedEntry.couple.id;
                          return (
                            <button
                              key={entry.couple.id}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                setSelectedCoupleId(entry.couple.id);
                                setDropdownOpen(false);
                                setCoupleSearch('');
                              }}
                              className={`w-full px-3.5 py-2.5 text-left transition cursor-pointer flex items-start justify-between gap-2 ${
                                isSelected
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-white hover:bg-slate-50 text-slate-900'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold truncate">
                                  {entry.couple.groomLabel} &amp; {entry.couple.brideLabel}
                                </div>
                                <div
                                  className={`text-[11px] font-mono-tabular truncate mt-0.5 ${
                                    isSelected ? 'text-slate-300' : 'text-slate-500'
                                  }`}
                                >
                                  {entry.couple.registrationNo} · {entry.municipalityName} · Printed{' '}
                                  {formatDateMmDdYyyy(entry.latestPrintedAt)}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {entry.isSandbox && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                      isSelected
                                        ? 'bg-amber-400/25 text-amber-200'
                                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                                    }`}
                                  >
                                    Sandbox
                                  </span>
                                )}
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                    isSelected
                                      ? 'bg-white/15 text-white'
                                      : entry.pmcCert
                                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  }`}
                                >
                                  {entry.pmcCert ? 'PMO + PMC' : 'PMO'}
                                </span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {finishedCouples.length > 1 && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleStepCouple(-1)}
                    title="Previous couple"
                    aria-label="Previous couple"
                    className="p-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepCouple(1)}
                    title="Next couple"
                    aria-label="Next couple"
                    className="p-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Selected Couple Summary Strip + Clickable Actual Printed Certificate Buttons */}
        {selectedEntry && (
          <div className="pt-3.5 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                {selectedEntry.municipalityName}
              </span>
              <span className="font-mono-tabular">
                Reg #: <strong className="text-slate-900">{selectedEntry.couple.registrationNo}</strong>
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
                {selectedEntry.pmcCert ? 'PMO & PMC Printed' : 'PMO Certificate Printed'}
              </span>
              {selectedEntry.isSandbox && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-300 text-[11px] font-semibold">
                  <FlaskConical className="w-3 h-3 text-amber-700" />
                  Sandbox Test Couple
                </span>
              )}
            </div>

            {/* Clickable Actual Printed Certificate Triggers */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openCertificateModal('orientation')}
                className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-xs transition cursor-pointer"
              >
                <FileBadge2 className="w-4 h-4 shrink-0" />
                <span>
                  {selectedEntry.pmcCert ? 'PMO Certificate' : 'View Printed Certificate'}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-white/15 font-mono-tabular text-[10px]">
                  {selectedEntry.pmoCert.cert.controlNumber}
                </span>
              </button>

              {selectedEntry.pmcCert && (
                <button
                  type="button"
                  onClick={() => openCertificateModal('counseling')}
                  className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-xs transition cursor-pointer"
                >
                  <Award className="w-4 h-4 shrink-0" />
                  <span>PMC Certificate</span>
                  <span className="px-1.5 py-0.5 rounded bg-white/15 font-mono-tabular text-[10px]">
                    {selectedEntry.pmcCert.cert.controlNumber}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Empty State when no couple in scope has finished start -> certificate print */}
      {!selectedEntry ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <ListChecks className="w-5 h-5" />
          </div>
          <h2 className="text-sm font-bold text-slate-900">
            No Completed Start-to-Certificate Couples Yet
          </h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Couples appear here once both partners complete Part 1, complete Part 2, and have all
            required certificates printed (PMO for 26+, or both PMO &amp; PMC for 25 and below).
          </p>
        </div>
      ) : (
        /* Main Vertical-Questions x Horizontal-Groom/Bride Matrix Card */
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          {/* Quick Filter Toolbar */}
          <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-center gap-1.5 flex-wrap">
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
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    stageFilter === pill.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
              <span className="text-[11px] text-slate-500 ml-1 font-mono-tabular">
                Showing {totalRowCount} {totalRowCount === 1 ? 'row' : 'rows'}
              </span>
            </div>

            <div className="relative w-full sm:w-64">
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

          {/* Q&A Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-white border-b border-slate-800">
                  <th className="py-3.5 px-4 w-[38%] min-w-[260px] align-top">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Vertical Sequence
                    </div>
                    <div className="text-sm font-bold text-white mt-0.5">
                      Individual Questions (Part 1 → Part 2)
                    </div>
                    <div className="text-[11px] text-slate-300 font-normal mt-1">
                      In exact Form Builder order · Rating grids expanded per statement
                    </div>
                  </th>

                  {/* Groom Column Header with Name + Part 1 & Part 2 Date/Time */}
                  <th className="py-3.5 px-4 w-[31%] min-w-[230px] align-top border-l border-slate-800 bg-sky-950/60">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                      <User className="w-3 h-3" />
                      <span>Groom</span>
                    </div>
                    <div className="text-sm font-bold text-white mt-0.5 leading-snug">
                      {selectedEntry.couple.groomLabel}
                    </div>
                    <div className="mt-2 space-y-1 text-[11px] font-normal text-sky-100/90 font-mono-tabular">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Clock className="w-3 h-3 text-sky-300 shrink-0" />
                        <span className="text-sky-300 font-sans font-semibold">Part 1:</span>
                        <span>
                          {formatDateTimeMmDdYyyy(selectedEntry.couple.intake.groomSubmittedAt, '—')}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Clock className="w-3 h-3 text-sky-300 shrink-0" />
                        <span className="text-sky-300 font-sans font-semibold">Part 2:</span>
                        <span>
                          {formatDateTimeMmDdYyyy(
                            selectedEntry.couple.intake.part2GroomSubmittedAt,
                            '—'
                          )}
                        </span>
                        {selectedEntry.couple.intake.part2GroomVia === 'paper_staff' && (
                          <span className="px-1.5 py-0.2 rounded bg-sky-800/80 text-[10px] font-sans">
                            Paper
                          </span>
                        )}
                      </div>
                    </div>
                  </th>

                  {/* Bride Column Header with Name + Part 1 & Part 2 Date/Time */}
                  <th className="py-3.5 px-4 w-[31%] min-w-[230px] align-top border-l border-slate-800 bg-rose-950/50">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                      <User className="w-3 h-3" />
                      <span>Bride</span>
                    </div>
                    <div className="text-sm font-bold text-white mt-0.5 leading-snug">
                      {selectedEntry.couple.brideLabel}
                    </div>
                    <div className="mt-2 space-y-1 text-[11px] font-normal text-rose-100/90 font-mono-tabular">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Clock className="w-3 h-3 text-rose-300 shrink-0" />
                        <span className="text-rose-300 font-sans font-semibold">Part 1:</span>
                        <span>
                          {formatDateTimeMmDdYyyy(selectedEntry.couple.intake.brideSubmittedAt, '—')}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Clock className="w-3 h-3 text-rose-300 shrink-0" />
                        <span className="text-rose-300 font-sans font-semibold">Part 2:</span>
                        <span>
                          {formatDateTimeMmDdYyyy(
                            selectedEntry.couple.intake.part2BrideSubmittedAt,
                            '—'
                          )}
                        </span>
                        {selectedEntry.couple.intake.part2BrideVia === 'paper_staff' && (
                          <span className="px-1.5 py-0.2 rounded bg-rose-800/80 text-[10px] font-sans">
                            Paper
                          </span>
                        )}
                      </div>
                    </div>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {tableRows.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-10 px-4 text-center text-xs text-slate-500">
                      No questions match your current filter.
                    </td>
                  </tr>
                ) : (
                  tableRows.map((row) => {
                    if (row.kind === 'section') {
                      const isPart2 = row.stage === 'part2';
                      return (
                        <tr
                          key={row.key}
                          className={
                            isPart2
                              ? 'bg-indigo-50/90 border-y border-indigo-200'
                              : 'bg-sky-50/90 border-y border-sky-200'
                          }
                        >
                          <td colSpan={3} className="py-2.5 px-4">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                                    isPart2
                                      ? 'bg-indigo-700 text-white'
                                      : 'bg-sky-700 text-white'
                                  }`}
                                >
                                  {isPart2 ? 'Part 2' : 'Part 1'}
                                </span>
                                <span className="text-xs font-bold text-slate-900">
                                  {row.title}
                                </span>
                              </div>
                              <span className="text-[11px] text-slate-600">{row.subtitle}</span>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    if (row.kind === 'matrix_header') {
                      return (
                        <tr key={row.key} className="bg-slate-50/90 border-t border-slate-200">
                          <td colSpan={3} className="py-2.5 px-4">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-mono-tabular text-[10px] font-bold">
                                {row.code}
                              </span>
                              <span className="text-xs font-bold text-slate-900">
                                {row.label}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                ({row.statementCount} statements
                                {row.category ? ` · ${row.category}` : ''})
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    if (row.kind === 'matrix_statement') {
                      return (
                        <tr
                          key={row.key}
                          className={
                            row.differs
                              ? 'bg-amber-50/40 hover:bg-amber-50/70 transition-colors'
                              : 'hover:bg-slate-50/60 transition-colors'
                          }
                        >
                          <td className="py-2.5 pl-8 pr-4 align-top">
                            <div className="flex items-start gap-2">
                              <span className="text-[10px] font-mono-tabular font-semibold text-slate-400 mt-0.5 shrink-0">
                                {row.code}
                              </span>
                              <span className="text-xs text-slate-800 leading-snug">
                                {row.statement}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-4 align-top border-l border-slate-100">
                            <div
                              className={`font-semibold leading-snug ${
                                row.groomRating.startsWith('—')
                                  ? 'text-slate-400 font-normal'
                                  : 'text-slate-900'
                              }`}
                            >
                              {row.groomRating}
                            </div>
                            {row.groomReason && (
                              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                Reason: {row.groomReason}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 align-top border-l border-slate-100">
                            <div
                              className={`font-semibold leading-snug ${
                                row.brideRating.startsWith('—')
                                  ? 'text-slate-400 font-normal'
                                  : 'text-slate-900'
                              }`}
                            >
                              {row.brideRating}
                            </div>
                            {row.brideReason && (
                              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                Reason: {row.brideReason}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    }

                    // Standard individual question row (or single-statement matrix)
                    return (
                      <tr
                        key={row.key}
                        className={
                          row.differs
                            ? 'bg-amber-50/40 hover:bg-amber-50/70 transition-colors'
                            : 'hover:bg-slate-50/60 transition-colors'
                        }
                      >
                        <td className="py-3 px-4 align-top">
                          <div className="flex items-start gap-2">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono-tabular text-[10px] font-bold shrink-0 mt-0.5">
                              {row.code}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 leading-snug">
                                {row.label}
                              </div>
                              {row.category && (
                                <div className="text-[10px] text-slate-400 mt-0.5">
                                  {row.category}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top border-l border-slate-100">
                          <div
                            className={`leading-snug break-words ${
                              row.groomText.startsWith('—')
                                ? 'text-slate-400'
                                : 'text-slate-900 font-medium'
                            }`}
                          >
                            {row.groomText}
                          </div>
                          {row.groomReason && (
                            <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                              Reason: {row.groomReason}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top border-l border-slate-100">
                          <div
                            className={`leading-snug break-words ${
                              row.brideText.startsWith('—')
                                ? 'text-slate-400'
                                : 'text-slate-900 font-medium'
                            }`}
                          >
                            {row.brideText}
                          </div>
                          {row.brideReason && (
                            <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                              Reason: {row.brideReason}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Actual Printed Certificate Modal (Exact Frozen Format from Certificates Tab) */}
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
              initial={
                prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 10 }
              }
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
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
                  {/* PMO / PMC Switcher when couple has both certificates */}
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
              <div className="flex-1 overflow-auto p-4 bg-slate-100">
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
                  onSelectBlock={() => {}}
                  onUpdateBlock={() => {}}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
