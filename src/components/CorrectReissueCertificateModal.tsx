import React, { useMemo, useState } from 'react';
import {
  CertificateFieldChange,
  CertificateType,
  CoupleRecord,
  FormQuestionField,
  Municipality,
  PMOCSession,
} from '../types';
import { DEFAULT_CERTIFICATE_DESIGN } from '../lib/supabaseService';
import { resolveCoupleCertificateData } from '../utils/certificateLayout';
import { calculateAgeOnDate } from '../utils/pmocUtils';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import { getLocalTodayIso } from '../utils/sessionScheduleUtils';
import { DateInputMmDdYyyy } from './DateInputMmDdYyyy';
import {
  AlertTriangle,
  FileCheck2,
  History,
  Loader2,
  Pencil,
  ShieldAlert,
  X,
} from 'lucide-react';

const QUICK_REASONS = [
  'Typo in Applicant Name (per PSA Birth Certificate)',
  'Correction in Birthdate (per PSA Birth Certificate)',
  'Correction in Barangay / Current Address',
  'Middle Name / Suffix Correction',
];

interface CorrectReissueCertificateModalProps {
  couple: CoupleRecord;
  session: PMOCSession | null;
  municipality: Municipality | null;
  formFields: FormQuestionField[];
  onClose: () => void;
  onSubmit: (payload: {
    groomName: string;
    brideName: string;
    groomBirthDate: string;
    brideBirthDate: string;
    groomAddress: string;
    brideAddress: string;
    reason: string;
  }) => Promise<{
    success: boolean;
    couple?: CoupleRecord;
    reissuedTypes?: CertificateType[];
    mandatoryPmcTriggered?: boolean;
    changedFields?: CertificateFieldChange[];
    error?: string;
  }>;
  onSuccess?: (result: {
    couple: CoupleRecord;
    reissuedTypes: CertificateType[];
    mandatoryPmcTriggered: boolean;
    changedFields: CertificateFieldChange[];
  }) => void;
}

export const CorrectReissueCertificateModal: React.FC<CorrectReissueCertificateModalProps> = ({
  couple,
  session,
  municipality,
  formFields,
  onClose,
  onSubmit,
  onSuccess,
}) => {
  const initialResolved = useMemo(() => {
    const activeCert =
      (couple.orientationCertificate && !couple.orientationCertificate.revokedAt
        ? couple.orientationCertificate
        : undefined) ||
      (couple.counselingCertificate && !couple.counselingCertificate.revokedAt
        ? couple.counselingCertificate
        : undefined) ||
      (couple.certificate && !couple.certificate.revokedAt ? couple.certificate : null);
    return resolveCoupleCertificateData({
      couple,
      formFields,
      municipality,
      design: municipality?.certificateDesign || DEFAULT_CERTIFICATE_DESIGN,
      certType: activeCert?.certificateType === 'counseling' ? 'counseling' : 'orientation',
      session,
      issuedCert: activeCert,
      signatories: [],
      isSandboxCert: Boolean(couple.isSandbox),
    });
  }, [couple, formFields, municipality, session]);

  const [groomName, setGroomName] = useState(
    couple.groomLabel || couple.intake.groomName || initialResolved.groomName || ''
  );
  const [brideName, setBrideName] = useState(
    couple.brideLabel || couple.intake.brideName || initialResolved.brideName || ''
  );
  const [groomBirthDate, setGroomBirthDate] = useState(initialResolved.groomBirthDate || '');
  const [brideBirthDate, setBrideBirthDate] = useState(initialResolved.brideBirthDate || '');
  const [groomAddress, setGroomAddress] = useState(initialResolved.groomAddress || '');
  const [brideAddress, setBrideAddress] = useState(initialResolved.brideAddress || '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasActivePmo = Boolean(
    (couple.orientationCertificate && !couple.orientationCertificate.revokedAt) ||
      (couple.certificate &&
        !couple.certificate.revokedAt &&
        couple.certificate.certificateType !== 'counseling')
  );
  const hasActivePmc = Boolean(
    (couple.counselingCertificate && !couple.counselingCertificate.revokedAt) ||
      (couple.certificate &&
        !couple.certificate.revokedAt &&
        couple.certificate.certificateType === 'counseling')
  );

  const refDate = useMemo(() => {
    if (session?.date && /^\d{4}-\d{2}-\d{2}$/.test(session.date)) {
      return new Date(`${session.date}T12:00:00+08:00`);
    }
    return new Date();
  }, [session?.date]);

  const refDateLabel = session?.date
    ? formatDateMmDdYyyy(session.date)
    : formatDateMmDdYyyy(getLocalTodayIso());

  const previewGroomAge = groomBirthDate ? calculateAgeOnDate(groomBirthDate, refDate) : null;
  const previewBrideAge = brideBirthDate ? calculateAgeOnDate(brideBirthDate, refDate) : null;
  const willBeMandatoryPmc =
    (previewGroomAge !== null && previewGroomAge <= 25) ||
    (previewBrideAge !== null && previewBrideAge <= 25);
  const triggersNewMandatoryPmc = willBeMandatoryPmc && !hasActivePmc;

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (reason.trim().length < 5) {
      setError('Please state a clear Correction Reason (at least 5 characters).');
      return;
    }
    setBusy(true);
    const res = await onSubmit({
      groomName,
      brideName,
      groomBirthDate,
      brideBirthDate,
      groomAddress,
      brideAddress,
      reason,
    });
    setBusy(false);
    if (!res.success || !res.couple) {
      setError(res.error || 'Could not amend and reissue certificate.');
      return;
    }
    onSuccess?.({
      couple: res.couple,
      reissuedTypes: res.reissuedTypes || [],
      mandatoryPmcTriggered: Boolean(res.mandatoryPmcTriggered),
      changedFields: res.changedFields || [],
    });
    onClose();
  };

  return (
    <div
      onClick={() => !busy && onClose()}
      className="no-print fixed inset-0 z-60 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Correct and Reissue Certificate"
    >
      <form
        onSubmit={handleFormSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-amber-50/70 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0">
              <Pencil className="w-4 h-4 text-amber-900" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Correct Applicant Data &amp; Reissue Official Certificate
              </h3>
              <p className="text-xs text-slate-700 mt-0.5">
                {couple.registrationNo} · Encoder-only post-issuance amendment. The old certificate stays archived as <strong>SUPERSEDED</strong> beneath the new amended copy.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-amber-100 cursor-pointer"
            aria-label="Close correction modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Reissue Scope Info */}
          <div className="rounded-xl border border-teal-200 bg-teal-50/60 px-3.5 py-2.5 text-xs text-teal-950 flex items-start gap-2">
            <History className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">
                {hasActivePmo && hasActivePmc
                  ? 'Auto-Reissue Scope: Both PMO & PMC Certificates'
                  : hasActivePmc
                  ? 'Auto-Reissue Scope: PMC Certificate'
                  : 'Auto-Reissue Scope: PMO Certificate'}
              </span>
              <p className="text-[11px] text-teal-900 mt-0.5 leading-snug">
                Generates a new <code className="font-mono font-bold">-R</code> Control Number &amp; QR code, stacks the new copy on top of the old one, and marks the old QR code as <strong>SUPERSEDED</strong> in the Verification Portal.
              </p>
            </div>
          </div>

          {/* Groom & Bride Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Groom */}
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
                  value={groomName}
                  onChange={(e) => setGroomName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Birthday (MM/DD/YYYY)
                </label>
                <DateInputMmDdYyyy
                  value={groomBirthDate}
                  onChange={setGroomBirthDate}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono-tabular"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Current Address
                </label>
                <textarea
                  rows={2}
                  value={groomAddress}
                  onChange={(e) => setGroomAddress(e.target.value)}
                  placeholder="Brgy., Municipality/City, Province"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white resize-none"
                />
              </div>
            </div>

            {/* Bride */}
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
                  value={brideName}
                  onChange={(e) => setBrideName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Birthday (MM/DD/YYYY)
                </label>
                <DateInputMmDdYyyy
                  value={brideBirthDate}
                  onChange={setBrideBirthDate}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono-tabular"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Current Address
                </label>
                <textarea
                  rows={2}
                  value={brideAddress}
                  onChange={(e) => setBrideAddress(e.target.value)}
                  placeholder="Brgy., Municipality/City, Province"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white resize-none"
                />
              </div>
            </div>
          </div>

          {/* Schedule-Date Age Preview + Mandatory PMC Crossing Alert */}
          {triggersNewMandatoryPmc ? (
            <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-3.5 text-xs text-amber-950 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  Mandatory Afternoon PMC Triggered (Age ≤25 on {refDateLabel})
                </p>
                <p className="text-[11px] text-amber-900 mt-0.5 leading-snug">
                  Based on the corrected birthday, at least one partner is aged 25 or below on the PMOC schedule date (Groom {previewGroomAge ?? '—'} / Bride {previewBrideAge ?? '—'}). Saving will reissue the PMO Certificate AND automatically queue this couple into <strong>Afternoon Counseling (PMC)</strong> in PMOC Hub.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <span>
                Age computed on PMOC schedule date{' '}
                <strong className="font-mono-tabular text-slate-900">{refDateLabel}</strong>: Groom{' '}
                <strong>{previewGroomAge ?? '—'}</strong> / Bride{' '}
                <strong>{previewBrideAge ?? '—'}</strong>
              </span>
              <span className="font-semibold text-slate-800">
                {willBeMandatoryPmc ? 'Mandatory PMC Track (≤25)' : 'Standard Orientation (26+)'}
              </span>
            </div>
          )}

          {/* Mandatory Reason */}
          <div className="space-y-2 pt-1">
            <label className="block text-xs font-bold text-slate-900">
              Mandatory Correction Reason <span className="text-rose-600">*</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                    reason === preset
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <textarea
              required
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="State the exact reason for this post-issuance correction (recorded permanently on both the active and superseded certificates)..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || reason.trim().length < 5}
            className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileCheck2 className="w-3.5 h-3.5" />
            )}
            <span>Save Correction &amp; Reissue Certificate</span>
          </button>
        </div>
      </form>
    </div>
  );
};
