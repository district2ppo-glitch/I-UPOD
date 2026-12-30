import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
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
import {
  Calendar,
  FileBadge2,
  FlaskConical,
  Maximize2,
  Printer,
  QrCode,
  Search,
  X,
} from 'lucide-react';

type ReleasedTrackFilter = 'all' | 'orientation' | 'counseling';

interface CertificatesReleasedProps {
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

export const CertificatesReleased: React.FC<CertificatesReleasedProps> = ({
  onOpenVerifyCertificate,
}) => {
  const {
    municipalities,
    visibleMunicipalities,
    activeMunicipalityId,
    isSuperAdmin,
    couples,
    sessions,
    counselors,
    forms,
    activeForm,
  } = useIUPOD();

  const prefersReducedMotion = useReducedMotion();

  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [trackFilter, setTrackFilter] = useState<ReleasedTrackFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [enlargedEntryId, setEnlargedEntryId] = useState<string | null>(null);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  const visibleMuniIdSet = useMemo(
    () => new Set(visibleMunicipalities.map((m) => m.id)),
    [visibleMunicipalities]
  );

  const muniById = useMemo(
    () => new Map(municipalities.map((m) => [m.id, m])),
    [municipalities]
  );

  const scopedCouples = useMemo(() => {
    if (activeMunicipalityId === 'all') {
      if (isSuperAdmin) return couples;
      return couples.filter((c) => visibleMuniIdSet.has(c.municipalityId));
    }
    return couples.filter((c) => c.municipalityId === activeMunicipalityId);
  }, [couples, activeMunicipalityId, isSuperAdmin, visibleMuniIdSet]);

  // Helper for rare legacy printed records lacking printedSnapshot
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
        ? sessions.find((s) => s.id === cp.scheduledSessionId) || null
        : null) ||
      sessions.find((s) => s.enrolledCoupleIds.includes(cp.id)) ||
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
  };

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
  }, [scopedCouples, muniById, sessions, counselors, forms, activeForm]);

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
    const q = searchQuery.trim().toLowerCase();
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
  }, [allReleasedEntries, selectedMonth, trackFilter, searchQuery]);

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

  // Generate QR data URLs for visible released certificates
  useEffect(() => {
    const urlsNeeded = Array.from(
      new Set(
        filteredEntries
          .map((e) => e.snapshot.verificationUrl)
          .filter((url) => Boolean(url) && !qrMap[url])
      )
    );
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
  }, [filteredEntries, qrMap]);

  const enlargedEntry = useMemo(
    () =>
      enlargedEntryId
        ? allReleasedEntries.find((e) => e.id === enlargedEntryId) || null
        : null,
    [enlargedEntryId, allReleasedEntries]
  );

  // Close enlarged modal on Escape
  useEffect(() => {
    if (!enlargedEntryId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEnlargedEntryId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enlargedEntryId]);

  return (
    <div className="space-y-5">
      {/* Header & KPI Strip */}
      <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <FileBadge2 className="w-5 h-5 text-emerald-700" />
              <span>Certificates Released</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Immutable visual archive of printed Orientation (PMO) and Counseling (PMC) certificates. Each card retains the exact layout, logos, and wording printed on its release date.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200">
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Total Certificates Released</p>
            <p className="text-lg font-bold text-slate-900 font-mono-tabular mt-0.5">
              {metrics.total}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Orientation (PMO)</p>
            <p className="text-lg font-bold text-emerald-700 font-mono-tabular mt-0.5">
              {metrics.pmo}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Counseling (PMC)</p>
            <p className="text-lg font-bold text-sky-700 font-mono-tabular mt-0.5">
              {metrics.pmc}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Months Archived</p>
            <p className="text-lg font-bold text-slate-900 font-mono-tabular mt-0.5">
              {metrics.months}
            </p>
          </div>
        </div>
      </div>

      {/* Filter Toolbar (Month, PMO/PMC Track, Live Search) */}
      <div className="no-print bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200 text-xs">
            {(
              [
                { id: 'all' as const, label: `All (${metrics.total})` },
                { id: 'orientation' as const, label: `Orientation (PMO)` },
                { id: 'counseling' as const, label: `Counseling (PMC)` },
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

        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search couple, control no, municipality..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          />
        </div>
      </div>

      {/* Actual Printed Certificate Face Card Grid */}
      {filteredEntries.length === 0 ? (
        <div className="no-print bg-white border border-slate-200 rounded-xl py-16 px-6 text-center space-y-2">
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
        </div>
      ) : (
        <div className="no-print grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredEntries.map((entry) => {
            const isPmc = entry.certType === 'counseling';
            const paperSpec =
              PAPER_SIZE_SPECS[entry.snapshot.layout.paperSize] || PAPER_SIZE_SPECS.a4;
            const qrUrl = qrMap[entry.snapshot.verificationUrl] || '';

            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => setEnlargedEntryId(entry.id)}
                className="group bg-white border border-slate-200 hover:border-slate-400 rounded-xl overflow-hidden text-left transition cursor-pointer flex flex-col focus:outline-none focus:ring-2 focus:ring-slate-900/20"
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
                      footerQrDataUrl={qrUrl}
                      isSandboxCert={Boolean(entry.snapshot.isSandboxCert)}
                      readOnly={true}
                      compactThumbnail={true}
                      selectedBlockId={null}
                      onSelectBlock={() => {}}
                      onUpdateBlock={() => {}}
                    />
                  </div>

                  {/* Hover / Mobile Tap Enlarge Cue */}
                  <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/15 transition-colors flex items-end justify-end p-2.5">
                    <span className="opacity-95 md:opacity-0 md:group-hover:opacity-100 transition-opacity bg-slate-900/90 text-white text-[11px] font-semibold px-2.5 py-1 rounded-md inline-flex items-center gap-1.5 shadow-sm">
                      <Maximize2 className="w-3 h-3" />
                      <span>View Certificate</span>
                    </span>
                  </div>
                </div>

                {/* Unboxed Archival Metadata */}
                <div className="p-4 space-y-1.5 flex-1 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`font-bold ${
                          isPmc ? 'text-sky-800' : 'text-emerald-800'
                        }`}
                      >
                        {isPmc ? 'Counseling (PMC)' : 'Orientation (PMO)'}
                      </span>
                      <span className="font-mono-tabular text-slate-500">
                        {entry.monthLabel}
                      </span>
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
            );
          })}
        </div>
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
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, scale: 0.92, y: 12 }
              }
              animate={
                prefersReducedMotion
                  ? { opacity: 1 }
                  : { opacity: 1, scale: 1, y: 0 }
              }
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, scale: 0.94, y: 8 }
              }
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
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
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Reprint Official Copy</span>
                  </button>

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

              {/* Full-Scale Frozen Certificate Face */}
              <div className="flex-1 overflow-auto p-4 bg-slate-100">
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
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
