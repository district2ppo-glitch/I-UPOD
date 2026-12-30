import React, { useEffect, useMemo, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { IupodOfficialLogo } from './IupodOfficialLogo';
import { isSafeImageUrl } from '../utils/pmocUtils';
import {
  CertificateVerificationResult,
  formatVerificationDate,
  formatVerificationDateTime,
  getCertificateTypeLabel,
  verifyCertificateRecord,
} from '../utils/certificateVerification';
import { verifyCertificateRemote } from '../lib/supabaseService';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  FlaskConical,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
} from 'lucide-react';

interface CertificateVerificationPortalProps {
  initialQuery: string;
  initialHash?: string | null;
  onExit: () => void;
  onQueryChange?: (query: string, hash: string | null) => void;
}

export const CertificateVerificationPortal: React.FC<CertificateVerificationPortalProps> = ({
  initialQuery,
  initialHash = null,
  onExit,
  onQueryChange,
}) => {
  const {
    loading,
    syncing,
    dbError,
    rawCouples,
    municipalities,
    rawSessions,
    counselors,
    currentUser,
    refreshAll,
  } = useIUPOD();

  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [activeHash, setActiveHash] = useState<string | null>(initialHash);
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [checkedAt, setCheckedAt] = useState<string>(() => new Date().toISOString());
  const [remoteResult, setRemoteResult] = useState<CertificateVerificationResult | null>(null);
  const [remoteLoading, setRemoteLoading] = useState<boolean>(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [useLegacyLocalFallback, setUseLegacyLocalFallback] = useState<boolean>(false);

  useEffect(() => {
    setActiveQuery(initialQuery);
    setActiveHash(initialHash);
    setSearchInput(initialQuery);
    setCheckedAt(new Date().toISOString());
  }, [initialQuery, initialHash]);

  const runServerVerification = React.useCallback(async (q: string, h: string | null) => {
    const cleanQ = q.trim().toUpperCase();
    if (!cleanQ) {
      setRemoteResult(null);
      setRemoteError(null);
      return;
    }
    setRemoteLoading(true);
    setRemoteError(null);
    const res = await verifyCertificateRemote(cleanQ, h);
    if (res.fallbackRequired) {
      setUseLegacyLocalFallback(true);
      setRemoteResult(null);
      setRemoteLoading(false);
      return;
    }
    setUseLegacyLocalFallback(false);
    if (res.result) {
      setRemoteResult(res.result);
    } else if (res.error) {
      setRemoteError(res.error);
    }
    setCheckedAt(new Date().toISOString());
    setRemoteLoading(false);
  }, []);

  useEffect(() => {
    void runServerVerification(activeQuery, activeHash);
  }, [activeQuery, activeHash, runServerVerification]);

  const localFallbackResult = useMemo(
    () =>
      verifyCertificateRecord({
        query: activeQuery,
        providedHash: activeHash,
        couples: rawCouples,
        municipalities,
        sessions: rawSessions,
        counselors,
      }),
    [activeQuery, activeHash, rawCouples, municipalities, rawSessions, counselors]
  );

  const result = useLegacyLocalFallback || !remoteResult ? localFallbackResult : remoteResult;
  const effectiveLoading = remoteLoading || (useLegacyLocalFallback && loading);
  const effectiveDbError = remoteError || dbError;

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchInput.trim().toUpperCase();
    if (!cleaned) return;
    setActiveQuery(cleaned);
    setActiveHash(null);
    setCheckedAt(new Date().toISOString());
    onQueryChange?.(cleaned, null);
  };

  const handleLiveRefresh = async () => {
    if (useLegacyLocalFallback) {
      await refreshAll();
    } else {
      await runServerVerification(activeQuery, activeHash);
    }
    setCheckedAt(new Date().toISOString());
  };

  const muniLogoSafe =
    result.municipality?.logoUrl && isSafeImageUrl(result.municipality.logoUrl)
      ? result.municipality.logoUrl
      : null;

  const showOfficialDetails =
    result.status === 'valid' ||
    result.status === 'expired' ||
    result.status === 'revoked' ||
    result.status === 'superseded';

  const qrHashConfirmed = Boolean(
    activeHash &&
      result.certificate &&
      result.certificate.verificationHash.trim().toUpperCase() === activeHash.trim().toUpperCase()
  );

  return (
    <div className="min-h-screen iupod-hablon-backdrop flex flex-col">
      {/* Hablon Heritage Top Ribbon */}
      <div aria-hidden="true" className="no-print iupod-hablon-ribbon w-full shrink-0" />

      {/* Clean Single-Row Top Bar */}
      <header className="no-print bg-white/95 border-b border-slate-200/90 sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onExit}
            className="flex items-center gap-2.5 cursor-pointer whitespace-nowrap shrink-0 focus:outline-none hover:opacity-90 transition-opacity"
          >
            <IupodOfficialLogo variant="full" className="h-9 sm:h-10 w-auto" />
          </button>

          <button
            type="button"
            onClick={onExit}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{currentUser ? 'Back to Workspace' : 'Return to Portal'}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
        {/* Manual Lookup Utility Bar (supports desktop Civil Registrars checking multiple certificates) */}
        <section className="no-print bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <form
            onSubmit={handleManualLookup}
            className="flex flex-col sm:flex-row sm:items-center gap-2.5"
          >
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Enter Control Number (e.g., CERT-PAV-2026-48219) or Verify Hash"
                aria-label="Certificate Control Number or Verification Hash"
                className="w-full pl-9 pr-3 py-2.5 text-xs font-mono-tabular uppercase bg-slate-50/70 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={!searchInput.trim()}
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                Verify Certificate
              </button>
              <button
                type="button"
                onClick={handleLiveRefresh}
                disabled={effectiveLoading || syncing}
                title="Refresh live provincial registry"
                className="px-3 py-2.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${effectiveLoading || syncing ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          </form>
        </section>

        {/* Database Connectivity Notice */}
        {effectiveDbError && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-xs text-rose-900 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Unable to reach provincial registry</p>
                <p className="mt-0.5 text-rose-800">{effectiveDbError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLiveRefresh}
              className="px-3 py-1.5 bg-white border border-rose-300 hover:bg-rose-100 rounded-lg font-semibold cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading State for Direct QR Scans */}
        {effectiveLoading ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
            <Loader2 className="w-7 h-7 text-slate-700 animate-spin mx-auto" />
            <p className="text-sm font-semibold text-slate-900">
              Checking Official i-UPOD Certificate Registry
            </p>
            <p className="text-xs text-slate-500">
              Verifying authenticity, expiration period, and municipal issuance record...
            </p>
          </section>
        ) : (
          <article className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {/* Verification Verdict Banner */}
            {result.status === 'valid' && (
              <div className="bg-emerald-50 border-b border-emerald-200 px-5 sm:px-7 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <h1 className="text-base sm:text-lg font-bold text-emerald-950 flex flex-wrap items-center gap-2">
                      <span>Authentic &amp; Valid {getCertificateTypeLabel(result.certificate)}</span>
                      {(result.certificate?.versionNumber || 1) > 1 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-bold uppercase tracking-wider">
                          Amended Copy v{result.certificate?.versionNumber}
                        </span>
                      )}
                    </h1>
                    {result.certificate?.amendedFromControlNumber && (
                      <p className="text-[11px] text-emerald-900 font-medium">
                        Replaces superseded certificate{' '}
                        <span className="font-mono-tabular font-bold">
                          {result.certificate.amendedFromControlNumber}
                        </span>
                        {result.certificate.amendedAt
                          ? ` · Amended ${formatVerificationDate(result.certificate.amendedAt)}`
                          : ''}
                        {result.certificate.amendmentReason
                          ? ` (${result.certificate.amendmentReason})`
                          : ''}
                      </p>
                    )}
                    <p className="text-xs text-emerald-800">
                      {result.expiresAt ? (
                        <>
                          Valid through{' '}
                          <strong className="font-mono-tabular">
                            {formatVerificationDate(result.expiresAt)}
                          </strong>
                          {result.daysRemaining !== null && (
                            <>
                              {' '}
                              ·{' '}
                              <span className="font-mono-tabular font-semibold">
                                {result.daysRemaining}{' '}
                                {result.daysRemaining === 1 ? 'day' : 'days'} remaining
                              </span>
                            </>
                          )}
                        </>
                      ) : (
                        'Confirmed active in the Province of Iloilo i-UPOD registry · No automatic expiration'
                      )}
                    </p>
                  </div>
                </div>
                <div className="text-[11px] font-mono-tabular text-emerald-800 sm:text-right shrink-0">
                  Checked {formatVerificationDateTime(checkedAt)}
                </div>
              </div>
            )}

            {result.status === 'expired' && (
              <div className="bg-amber-50 border-b border-amber-200 px-5 sm:px-7 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Clock className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <h1 className="text-base sm:text-lg font-bold text-amber-950">
                      Authentic Record · Validity Period Expired
                    </h1>
                    <p className="text-xs text-amber-900">
                      This certificate was legitimately issued, but its{' '}
                      <span className="font-mono-tabular font-semibold">
                        {result.validityDays}-day
                      </span>{' '}
                      validity expired on{' '}
                      <strong className="font-mono-tabular">
                        {formatVerificationDate(result.expiresAt)}
                      </strong>
                      {result.daysExpired !== null && (
                        <>
                          {' '}
                          ({result.daysExpired} {result.daysExpired === 1 ? 'day' : 'days'} ago)
                        </>
                      )}
                      . Contact the issuing municipality if renewal or re-issuance is required.
                    </p>
                  </div>
                </div>
                <div className="text-[11px] font-mono-tabular text-amber-900 sm:text-right shrink-0">
                  Checked {formatVerificationDateTime(checkedAt)}
                </div>
              </div>
            )}

            {result.status === 'revoked' && (
              <div className="bg-rose-50 border-b border-rose-200 px-5 sm:px-7 py-5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <ShieldX className="w-6 h-6 text-rose-700 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <h1 className="text-base sm:text-lg font-bold text-rose-950">
                        Certificate Revoked / Invalidated
                      </h1>
                      <p className="text-xs text-rose-800">
                        Do not accept this printout for Marriage License issuance. This certificate was officially revoked on{' '}
                        <strong className="font-mono-tabular">
                          {formatVerificationDateTime(result.certificate?.revokedAt)}
                        </strong>
                        {result.certificate?.revokedBy
                          ? ` by ${result.certificate.revokedBy}`
                          : ''}
                        .
                      </p>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-rose-800 sm:text-right shrink-0">
                    Checked {formatVerificationDateTime(checkedAt)}
                  </div>
                </div>
                {result.certificate?.revokedReason && (
                  <div className="text-xs text-rose-900 pt-2 border-t border-rose-200/80">
                    <span className="font-semibold">Recorded Revocation Reason:</span>{' '}
                    {result.certificate.revokedReason}
                  </div>
                )}
              </div>
            )}

            {result.status === 'superseded' && (
              <div className="bg-amber-50 border-b-2 border-amber-300 px-5 sm:px-7 py-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <span className="inline-block px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold uppercase tracking-wider">
                        Superseded · Replaced Copy
                      </span>
                      <h1 className="text-base sm:text-lg font-extrabold text-amber-950">
                        Old Certificate Superseded — Do Not Accept This Printout
                      </h1>
                      <p className="text-xs text-amber-950 leading-relaxed">
                        <strong>Notice to Local Civil Registrar (LCR):</strong> This earlier certificate copy was officially replaced on{' '}
                        <strong className="font-mono-tabular">
                          {formatVerificationDateTime(result.certificate?.supersededAt)}
                        </strong>
                        {result.certificate?.supersededBy
                          ? ` by ${result.certificate.supersededBy}`
                          : ''}
                        . Please ask the couple to present their latest amended certificate.
                      </p>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-amber-900 sm:text-right shrink-0">
                    Checked {formatVerificationDateTime(checkedAt)}
                  </div>
                </div>

                {result.certificate?.supersededReason && (
                  <div className="text-xs text-amber-950 pt-2 border-t border-amber-200/80">
                    <span className="font-semibold">Recorded Correction Reason:</span>{' '}
                    {result.certificate.supersededReason}
                  </div>
                )}

                {result.replacedByCertificate && (
                  <div className="pt-2 border-t border-amber-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-amber-950">
                      Latest Valid Control Number:{' '}
                      <strong className="font-mono-tabular text-slate-950">
                        {result.replacedByCertificate.controlNumber}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const latestCtrl = result.replacedByCertificate!.controlNumber;
                        const latestHash = result.replacedByCertificate!.verificationHash;
                        setSearchInput(latestCtrl);
                        setActiveQuery(latestCtrl);
                        setActiveHash(latestHash);
                        setCheckedAt(new Date().toISOString());
                        onQueryChange?.(latestCtrl, latestHash);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Verify Latest Valid Certificate →
                    </button>
                  </div>
                )}
              </div>
            )}

            {result.status === 'sandbox' && (
              <div className="bg-rose-50 border-b-2 border-rose-300 px-5 sm:px-7 py-5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <FlaskConical className="w-6 h-6 text-rose-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <span className="inline-block px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold uppercase tracking-wider">
                        Sandbox / Training Only
                      </span>
                      <h1 className="text-base sm:text-lg font-extrabold text-rose-950">
                        SANDBOX RECORD — NOT VALID FOR MARRIAGE LICENSE
                      </h1>
                      <p className="text-xs text-rose-900 leading-relaxed">
                        <strong>Notice to Local Civil Registrar (LCR):</strong> Do{' '}
                        <strong>NOT</strong> accept this certificate for a Marriage License
                        application. Control number{' '}
                        <span className="font-mono-tabular font-bold">{result.query}</span> was
                        generated inside i-UPOD <strong>Sandbox / Training Mode</strong> for
                        practice or demonstration purposes only and is not an official live PMOC
                        certificate.
                      </p>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-rose-800 sm:text-right shrink-0">
                    Checked {formatVerificationDateTime(checkedAt)}
                  </div>
                </div>
              </div>
            )}

            {result.status === 'hash_mismatch' && (
              <div className="bg-rose-50 border-b border-rose-200 px-5 sm:px-7 py-5 flex items-start gap-3">
                <ShieldAlert className="w-6 h-6 text-rose-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h1 className="text-base sm:text-lg font-bold text-rose-950">
                    Verification Hash Mismatch
                  </h1>
                  <p className="text-xs text-rose-800 leading-relaxed">
                    The Control Number{' '}
                    <span className="font-mono-tabular font-bold">{result.query}</span> was
                    located, but the scanned security hash (
                    <span className="font-mono-tabular font-semibold">{result.providedHash}</span>
                    ) does not match the official record on file. Treat this document as potentially altered and confirm directly with the issuing Municipal Population Office.
                  </p>
                </div>
              </div>
            )}

            {result.status === 'not_found' && (
              <div className="bg-slate-50 border-b border-slate-200 px-5 sm:px-7 py-5 flex items-start gap-3">
                <AlertCircle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h1 className="text-base sm:text-lg font-bold text-slate-900">
                    Certificate Record Not Found
                  </h1>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {activeQuery ? (
                      <>
                        No issued PMOC certificate matches{' '}
                        <span className="font-mono-tabular font-bold text-slate-900">
                          {activeQuery}
                        </span>{' '}
                        in the Province of Iloilo i-UPOD database. Double-check the Control Number or Verification Hash printed in the certificate footer.
                      </>
                    ) : (
                      'Enter a Control Number or Verification Hash above to verify an official PMOC Certificate of Compliance.'
                    )}
                  </p>
                </div>
              </div>
            )}

            {/* Official Certificate Record Body */}
            {showOfficialDetails && result.couple && result.certificate ? (
              <div className="p-5 sm:p-8 space-y-7">
                {/* Institutional Authority Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
                  <div className="flex items-center gap-4">
                    {muniLogoSafe ? (
                      <img
                        src={muniLogoSafe}
                        alt={`${result.municipality?.name || 'Municipality'} Official Seal`}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 object-contain shrink-0"
                      />
                    ) : (
                      <div className="shrink-0">
                        <IupodOfficialLogo variant="full" className="h-11 w-auto" />
                      </div>
                    )}
                    <div className="space-y-0.5">
                      <p className="text-xs text-slate-500">
                        Republic of the Philippines · Province of Iloilo
                      </p>
                      <h2 className="font-serif-display text-xl sm:text-2xl font-bold text-slate-900 leading-tight">
                        {result.municipality
                          ? result.municipality.certificateDesign.municipalityTitle ||
                            `Municipality of ${result.municipality.name}`
                          : 'Province of Iloilo PMOC Office'}
                      </h2>
                      <p className="text-xs text-slate-600">
                        {result.municipality?.district}
                        {result.municipality?.certificateDesign.officeLine
                          ? ` · ${result.municipality.certificateDesign.officeLine}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="text-xs sm:text-right space-y-0.5 shrink-0">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-sky-800">
                      {getCertificateTypeLabel(result.certificate)}
                    </p>
                    <p className="text-slate-500">Control Number</p>
                    <p className="font-mono-tabular font-bold text-slate-900 text-sm">
                      {result.certificate.controlNumber}
                    </p>
                    <p className="text-[11px] font-mono-tabular text-slate-500">
                      Hash: {result.certificate.verificationHash}
                      {qrHashConfirmed ? ' · Exact QR Match' : ''}
                    </p>
                  </div>
                </div>

                {/* Contracting Parties Formal Block */}
                <section className="space-y-2 pb-6 border-b border-slate-200">
                  <p className="text-xs font-semibold text-slate-500">
                    Certified Contracting Parties
                  </p>
                  {(() => {
                    const longestLen = Math.max(
                      result.couple.groomLabel.length,
                      result.couple.brideLabel.length
                    );
                    const nameSizeCls =
                      longestLen > 42
                        ? 'text-sm sm:text-base'
                        : longestLen > 32
                        ? 'text-base sm:text-lg'
                        : 'text-lg sm:text-xl';
                    return (
                      <div className="space-y-3 pt-1">
                        <div>
                          <p className="text-[11px] text-slate-500">Groom Full Legal Name</p>
                          <p
                            className={`font-serif-display ${nameSizeCls} font-bold text-slate-900 mt-0.5 leading-snug sm:whitespace-nowrap`}
                          >
                            {result.couple.groomLabel}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">Bride Full Legal Name</p>
                          <p
                            className={`font-serif-display ${nameSizeCls} font-bold text-slate-900 mt-0.5 leading-snug sm:whitespace-nowrap`}
                          >
                            {result.couple.brideLabel}
                          </p>
                        </div>
                      </div>
                    );
                  })()}
                  <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>
                      Registration Code:{' '}
                      <strong className="font-mono-tabular text-slate-800">
                        {result.couple.registrationNo}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Certificate Title:{' '}
                      <strong className="text-slate-800">
                        {result.municipality?.certificateDesign.certificateTitle ||
                          'Certificate of Compliance'}
                      </strong>
                    </span>
                  </div>
                </section>

                {/* Issuance & Validity Metadata Definition List */}
                <section className="space-y-3 pb-6 border-b border-slate-200">
                  <h3 className="text-sm font-bold text-slate-900">
                    Issuance &amp; Validity Details
                  </h3>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-xs">
                    <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100">
                      <dt className="text-slate-500">Date Issued</dt>
                      <dd className="font-mono-tabular font-semibold text-slate-900 text-right">
                        {formatVerificationDate(result.certificate.issuedAt)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100">
                      <dt className="text-slate-500">Valid Until</dt>
                      <dd className="font-mono-tabular font-semibold text-slate-900 text-right">
                        {result.expiresAt
                          ? formatVerificationDate(result.expiresAt)
                          : 'No Expiration'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100">
                      <dt className="text-slate-500">Municipal Validity Policy</dt>
                      <dd className="font-mono-tabular font-semibold text-slate-900 text-right">
                        {result.validityDays > 0
                          ? `${result.validityDays} calendar days`
                          : 'Indefinite (No expiry)'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100">
                      <dt className="text-slate-500">Issued By</dt>
                      <dd className="font-semibold text-slate-900 text-right">
                        {result.certificate.issuedBy}
                      </dd>
                    </div>
                    {result.municipality?.hallAddress && (
                      <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100 sm:col-span-2">
                        <dt className="text-slate-500 shrink-0">Issuing Office Address</dt>
                        <dd className="font-medium text-slate-800 text-right">
                          {result.municipality.hallAddress}
                          {result.municipality.contactNumber
                            ? ` · ${result.municipality.contactNumber}`
                            : ''}
                        </dd>
                      </div>
                    )}
                  </dl>
                </section>

                {/* PMOC Session Attendance Details */}
                <section className="space-y-3 pb-6 border-b border-slate-200">
                  <h3 className="text-sm font-bold text-slate-900">
                    PMOC Session Attendance Record
                  </h3>
                  {result.session ? (
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-xs">
                      <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100">
                        <dt className="text-slate-500">Session Code</dt>
                        <dd className="font-mono-tabular font-semibold text-slate-900 text-right">
                          {result.session.sessionCode}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100">
                        <dt className="text-slate-500">Session Date &amp; Time</dt>
                        <dd className="font-mono-tabular font-semibold text-slate-900 text-right">
                          {formatVerificationDate(result.session.date)} · {result.session.startTime}–
                          {result.session.endTime}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100">
                        <dt className="text-slate-500">Program Track</dt>
                        <dd className="font-semibold text-slate-900 text-right">
                          {result.session.track}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100">
                        <dt className="text-slate-500">Venue</dt>
                        <dd className="font-semibold text-slate-900 text-right">
                          {result.session.venue || 'Municipal PMOC Hall'}
                        </dd>
                      </div>
                      {result.leadCounselor && (
                        <div className="flex justify-between gap-4 py-1.5 border-b border-slate-100 sm:col-span-2">
                          <dt className="text-slate-500 shrink-0">Lead Accredited Counselor</dt>
                          <dd className="font-semibold text-slate-900 text-right">
                            {result.leadCounselor.name} ({result.leadCounselor.title}
                            {result.leadCounselor.accreditationNumber
                              ? ` · Accred. No. ${result.leadCounselor.accreditationNumber}`
                              : ''}
                            )
                          </dd>
                        </div>
                      )}
                    </dl>
                  ) : (
                    <p className="text-xs text-slate-600">
                      PMOC completion verified and certified by the issuing Municipal Population Office.
                    </p>
                  )}
                </section>

                {/* Authorized Signatories Recorded on Certificate */}
                {result.signatories.length > 0 && (
                  <section className="space-y-3 pb-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      Authorized Certificate Signatories
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                      {result.signatories.map((sig, idx) => (
                        <div
                          key={`${sig.name}-${idx}`}
                          className="pt-3 border-t border-slate-300 text-left sm:text-center space-y-0.5"
                        >
                          <p className="text-xs font-bold text-slate-900">{sig.name}</p>
                          <p className="text-[11px] text-slate-500">{sig.title}</p>
                          {sig.accreditationNumber && (
                            <p className="text-[10px] font-mono-tabular text-slate-600">
                              Accred. No. {sig.accreditationNumber}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Verification Footer & Print Action */}
                <div className="pt-5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-500">
                    Official verification sourced live from the Province of Iloilo i-UPOD database. Confidential counseling assessments are omitted under RA 10173.
                  </p>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="no-print px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-800 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Verification Summary</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
                <p>
                  Need help confirming a paper certificate? Contact the issuing Municipal Population Office or Local Civil Registrar.
                </p>
                <button
                  type="button"
                  onClick={onExit}
                  className="no-print px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg cursor-pointer shrink-0 whitespace-nowrap"
                >
                  Back to i-UPOD Portal
                </button>
              </div>
            )}
          </article>
        )}
      </main>
    </div>
  );
};
