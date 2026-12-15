import React, { useState, useEffect, useRef } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import {
  CertificateBorderStyle,
  CertificateDesign,
  CoupleRecord,
} from '../types';
import { DEFAULT_CERTIFICATE_DESIGN } from '../lib/supabaseService';
import { isSafeImageUrl, readAndCompressLogoFile } from '../utils/pmocUtils';
import {
  Upload,
  Printer,
  Save,
  Award,
  Trash2,
  Check,
  Loader2,
  X,
} from 'lucide-react';

interface CertificateStudioProps {
  selectedCoupleForCert: CoupleRecord | null;
  onClearCoupleForCert: () => void;
}

const BORDER_OPTIONS: Array<{ value: CertificateBorderStyle; label: string }> = [
  { value: 'classic_double', label: 'Classic Double Frame' },
  { value: 'civic_navy', label: 'Civic Solid Frame' },
  { value: 'heritage_gold', label: 'Heritage Gold Trim' },
  { value: 'minimal_frame', label: 'Clean Modern Frame' },
];

export const CertificateStudio: React.FC<CertificateStudioProps> = ({
  selectedCoupleForCert,
  onClearCoupleForCert,
}) => {
  const {
    municipalities,
    activeMunicipalityId,
    isSuperAdmin,
    isMunicipalAssistant,
    couples,
    updateMunicipalityLogo,
    updateCertificateDesign,
    issueCoupleCertificate,
  } = useIUPOD();

  const [targetMuniId, setTargetMuniId] = useState<string>(
    selectedCoupleForCert?.municipalityId ||
      (activeMunicipalityId !== 'all' ? activeMunicipalityId : municipalities[0]?.id || '')
  );

  useEffect(() => {
    if (selectedCoupleForCert) {
      setTargetMuniId(selectedCoupleForCert.municipalityId);
    } else if (activeMunicipalityId !== 'all') {
      setTargetMuniId(activeMunicipalityId);
    } else if (!targetMuniId && municipalities[0]) {
      setTargetMuniId(municipalities[0].id);
    }
  }, [activeMunicipalityId, municipalities, selectedCoupleForCert, targetMuniId]);

  const targetMunicipality = municipalities.find((m) => m.id === targetMuniId) || null;

  const [design, setDesign] = useState<CertificateDesign>(
    targetMunicipality?.certificateDesign || DEFAULT_CERTIFICATE_DESIGN
  );
  const [logoSaving, setLogoSaving] = useState(false);
  const [designSaving, setDesignSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (targetMunicipality) {
      setDesign(targetMunicipality.certificateDesign);
    }
  }, [targetMunicipality]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !targetMunicipality) return;
    setLogoSaving(true);
    setNotice(null);
    try {
      const dataUrl = await readAndCompressLogoFile(file);
      const res = await updateMunicipalityLogo(targetMunicipality.id, dataUrl);
      setNotice(res.success ? 'Municipal logo saved to Supabase.' : res.error || 'Upload failed.');
    } catch (err: any) {
      setNotice(err?.message || 'Could not process logo image.');
    } finally {
      setLogoSaving(false);
      e.target.value = '';
    }
  };

  const handleSaveDesign = async () => {
    if (!targetMunicipality) return;
    setDesignSaving(true);
    setNotice(null);
    const res = await updateCertificateDesign(targetMunicipality.id, design);
    setDesignSaving(false);
    setNotice(res.success ? 'Certificate design saved.' : res.error || 'Save failed.');
  };

  const handleIssueAndPrint = async () => {
    if (selectedCoupleForCert && !selectedCoupleForCert.certificate) {
      if (isMunicipalAssistant) {
        setNotice('Issuing new certificates is restricted to the Municipal Encoder.');
        return;
      }
      await issueCoupleCertificate(selectedCoupleForCert.id);
    }
    window.print();
  };

  const previewCouple =
    selectedCoupleForCert ||
    couples.find((c) => c.municipalityId === targetMuniId) ||
    null;

  const borderClasses =
    design.borderStyle === 'classic_double'
      ? 'border-4 border-double'
      : design.borderStyle === 'heritage_gold'
      ? 'border-[6px] border-double'
      : design.borderStyle === 'civic_navy'
      ? 'border-4'
      : 'border';

  if (!targetMunicipality) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
        <p className="text-sm font-bold text-slate-900">No municipality selected</p>
        <p className="text-xs text-slate-500">
          Create or select a municipality first to upload a logo and customize its certificate layout.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Certificate Designer &amp; Municipal Logo
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload your municipal seal/logo and design your municipality&apos;s own PMOC Certificate of Compliance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && activeMunicipalityId === 'all' && municipalities.length > 1 && (
            <select
              value={targetMuniId}
              onChange={(e) => setTargetMuniId(e.target.value)}
              className="text-xs font-semibold border border-slate-300 rounded-lg px-3 py-2 bg-white"
            >
              {municipalities.map((m) => (
                <option key={m.id} value={m.id}>
                  Municipality of {m.name}
                </option>
              ))}
            </select>
          )}

          {selectedCoupleForCert && (
            <button
              type="button"
              onClick={onClearCoupleForCert}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit Couple Print</span>
            </button>
          )}

          {!isMunicipalAssistant && (
            <button
              type="button"
              onClick={handleSaveDesign}
              disabled={designSaving}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              {designSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save Certificate Design</span>
            </button>
          )}

          <button
            type="button"
            disabled={Boolean(
              isMunicipalAssistant && selectedCoupleForCert && !selectedCoupleForCert.certificate
            )}
            onClick={handleIssueAndPrint}
            className="px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>
              {selectedCoupleForCert && !selectedCoupleForCert.certificate
                ? isMunicipalAssistant
                  ? 'Awaiting Encoder Issuance'
                  : 'Issue & Print'
                : 'Print Certificate'}
            </span>
          </button>
        </div>
      </div>

      {isMunicipalAssistant && (
        <div className="no-print bg-sky-50 border border-sky-200 rounded-xl p-3.5 text-xs text-sky-900">
          <strong>Municipal Assistant Mode:</strong> You can preview and print already-issued certificates. Uploading logos, altering certificate layout, and issuing new certificates are reserved for the Municipal Encoder.
        </div>
      )}

      {notice && (
        <div className="no-print px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls Column */}
        {!isMunicipalAssistant && (
          <div className="no-print lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5 text-xs">
          {/* Logo Upload Section */}
          <div className="space-y-3 pb-4 border-b border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">Municipal Seal / Logo</h2>
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                {targetMunicipality.logoUrl && isSafeImageUrl(targetMunicipality.logoUrl) ? (
                  <img
                    src={targetMunicipality.logoUrl}
                    alt={`${targetMunicipality.name} Logo`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain p-1"
                  />
                ) : (
                  <Award className="w-7 h-7 text-slate-300" />
                )}
              </div>

              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={logoSaving}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{logoSaving ? 'Uploading...' : 'Upload Logo'}</span>
                  </button>
                  {targetMunicipality.logoUrl && (
                    <button
                      type="button"
                      onClick={() => updateMunicipalityLogo(targetMunicipality.id, undefined)}
                      className="px-2.5 py-2 border border-slate-200 hover:text-rose-600 rounded-lg cursor-pointer"
                      title="Remove Logo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  PNG, JPG, or WebP. Automatically compressed and saved for your municipality.
                </p>
              </div>
            </div>
          </div>

          {/* Layout & Visual Customization */}
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Header &amp; Frame Styling</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Border Style</label>
                <select
                  value={design.borderStyle}
                  onChange={(e) =>
                    setDesign((d) => ({
                      ...d,
                      borderStyle: e.target.value as CertificateBorderStyle,
                    }))
                  }
                  className="w-full p-2 border border-slate-300 rounded-lg bg-white"
                >
                  {BORDER_OPTIONS.map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Accent Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={design.accentColor}
                    onChange={(e) => setDesign((d) => ({ ...d, accentColor: e.target.value }))}
                    className="h-9 w-12 rounded border border-slate-300 cursor-pointer"
                  />
                  <span className="font-mono-tabular text-slate-600">{design.accentColor}</span>
                </div>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Municipality Title</label>
              <input
                type="text"
                value={design.municipalityTitle}
                onChange={(e) => setDesign((d) => ({ ...d, municipalityTitle: e.target.value }))}
                className="w-full p-2 border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Office Line</label>
              <input
                type="text"
                value={design.officeLine}
                onChange={(e) => setDesign((d) => ({ ...d, officeLine: e.target.value }))}
                className="w-full p-2 border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Certificate Title</label>
              <input
                type="text"
                value={design.certificateTitle}
                onChange={(e) => setDesign((d) => ({ ...d, certificateTitle: e.target.value }))}
                className="w-full p-2 border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Body Statement</label>
              <textarea
                rows={3}
                value={design.bodyStatement}
                onChange={(e) => setDesign((d) => ({ ...d, bodyStatement: e.target.value }))}
                className="w-full p-2 border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={design.showLogoWatermark}
                  onChange={(e) =>
                    setDesign((d) => ({ ...d, showLogoWatermark: e.target.checked }))
                  }
                  className="accent-slate-900"
                />
                <span>Logo Watermark</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={design.showVerificationCode}
                  onChange={(e) =>
                    setDesign((d) => ({ ...d, showVerificationCode: e.target.checked }))
                  }
                  className="accent-slate-900"
                />
                <span>Show Control Code</span>
              </label>
            </div>
          </div>

          {/* Signatories */}
          <div className="space-y-2.5 pt-4 border-t border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">Authorized Signatories</h2>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={design.signatory1Name}
                onChange={(e) => setDesign((d) => ({ ...d, signatory1Name: e.target.value }))}
                placeholder="Signatory 1 Name"
                className="p-2 border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={design.signatory1Title}
                onChange={(e) => setDesign((d) => ({ ...d, signatory1Title: e.target.value }))}
                placeholder="Title"
                className="p-2 border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={design.signatory2Name}
                onChange={(e) => setDesign((d) => ({ ...d, signatory2Name: e.target.value }))}
                placeholder="Signatory 2 Name"
                className="p-2 border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={design.signatory2Title}
                onChange={(e) => setDesign((d) => ({ ...d, signatory2Title: e.target.value }))}
                placeholder="Title"
                className="p-2 border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={design.signatory3Name}
                onChange={(e) => setDesign((d) => ({ ...d, signatory3Name: e.target.value }))}
                placeholder="Signatory 3 Name"
                className="p-2 border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={design.signatory3Title}
                onChange={(e) => setDesign((d) => ({ ...d, signatory3Title: e.target.value }))}
                placeholder="Title"
                className="p-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </div>
        )}

        {/* Live Certificate Preview & Print Sheet */}
        <div className={isMunicipalAssistant ? 'lg:col-span-12 max-w-4xl mx-auto w-full' : 'lg:col-span-7'}>
          <div
            className={`certificate-print-area bg-white p-8 sm:p-12 rounded-xl relative overflow-hidden ${borderClasses}`}
            style={{
              borderColor:
                design.borderStyle === 'heritage_gold' ? '#b45309' : design.accentColor,
            }}
          >
            {/* Watermark */}
            {design.showLogoWatermark &&
              targetMunicipality.logoUrl &&
              isSafeImageUrl(targetMunicipality.logoUrl) && (
                <img
                  src={targetMunicipality.logoUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 object-contain opacity-[0.06]"
                />
              )}

            <div className="relative z-10 text-center space-y-6">
              {/* Header with Uploaded Municipal Logo */}
              <div className="flex flex-col items-center space-y-2">
                {targetMunicipality.logoUrl && isSafeImageUrl(targetMunicipality.logoUrl) && (
                  <img
                    src={targetMunicipality.logoUrl}
                    alt={`${targetMunicipality.name} Official Seal`}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 object-contain mb-1"
                  />
                )}
                <p className="text-xs font-medium text-slate-600">{design.headerCountry}</p>
                <p className="text-xs font-semibold text-slate-700">{design.provinceLine}</p>
                <p
                  className="text-sm font-bold"
                  style={{ color: design.accentColor }}
                >
                  {design.municipalityTitle}
                </p>
                <p className="text-[11px] text-slate-500">{design.officeLine}</p>
              </div>

              {/* Certificate Main Heading */}
              <div className="pt-2 space-y-1">
                <h2
                  className="font-serif-display text-3xl font-bold tracking-tight"
                  style={{ color: design.accentColor }}
                >
                  {design.certificateTitle}
                </h2>
                <p className="text-xs font-semibold text-slate-600">
                  {design.certificateSubtitle}
                </p>
              </div>

              {/* Body Copy */}
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed max-w-xl mx-auto">
                {design.bodyStatement}
              </p>

              {/* Couple Contracting Parties */}
              <div className="py-4 border-y border-slate-200 max-w-lg mx-auto space-y-1">
                <p className="text-[11px] text-slate-500">Contracting Parties</p>
                <p className="font-serif-display text-xl font-bold text-slate-900">
                  {previewCouple ? previewCouple.groomLabel : 'Groom Full Legal Name'}
                </p>
                <p className="text-xs text-slate-400 italic">and</p>
                <p className="font-serif-display text-xl font-bold text-slate-900">
                  {previewCouple ? previewCouple.brideLabel : 'Bride Full Legal Name'}
                </p>
              </div>

              {/* Legal Basis */}
              <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                {design.legalBasisText} {design.validityNotice}
              </p>

              {/* Signatories Grid */}
              <div className="pt-8 grid grid-cols-3 gap-4 text-center">
                {[
                  { name: design.signatory1Name, title: design.signatory1Title },
                  { name: design.signatory2Name, title: design.signatory2Title },
                  { name: design.signatory3Name, title: design.signatory3Title },
                ].map((sig, i) => (
                  <div key={i} className="space-y-1">
                    <div className="border-b border-slate-400 pb-1 text-xs font-bold text-slate-900">
                      {sig.name}
                    </div>
                    <p className="text-[10px] text-slate-500">{sig.title}</p>
                  </div>
                ))}
              </div>

              {design.showVerificationCode && (
                <div className="pt-4 text-[10px] font-mono-tabular text-slate-500 flex items-center justify-between border-t border-slate-100">
                  <span>
                    Control No:{' '}
                    {previewCouple?.certificate?.controlNumber || 'PREVIEW-NOT-ISSUED'}
                  </span>
                  <span>
                    Verify Hash:{' '}
                    {previewCouple?.certificate?.verificationHash || 'UPOD-PREVIEW'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
