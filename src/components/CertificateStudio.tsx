import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import QRCode from 'qrcode';
import { useIUPOD } from '../context/IUPODContext';
import {
  CertificateBorderStyle,
  CertificateCanvasBlock,
  CertificateDesign,
  CertificateFontFamily,
  CertificateLayoutTemplate,
  CertificateOrientation,
  CertificatePaperSize,
  CertificateSignatorySnapshot,
  CertificateTextAlign,
  CertificateType,
  CoupleRecord,
} from '../types';
import { DEFAULT_CERTIFICATE_DESIGN } from '../lib/supabaseService';
import { isSafeImageUrl, readAndCompressLogoFile } from '../utils/pmocUtils';
import {
  buildCertificateVerificationUrl,
  evaluateCertificateValidity,
  formatVerificationDate,
  formatVerificationDateTime,
  getCertificateTypeLabel,
  normalizeValidityDays,
} from '../utils/certificateVerification';
import {
  CERTIFICATE_MERGE_TOKENS,
  clampBlockGeometry,
  countAccreditedCounselors,
  counselorToSignatory,
  createDefaultCertificateLayout,
  getEffectiveCertificateLayout,
  getMinimumCounselorCount,
  PAPER_SIZE_LIST,
  readAndCompressBackgroundFile,
  resolveCoupleCertificateData,
  resolveInitialCertificateSignatories,
} from '../utils/certificateLayout';
import { evaluateAccreditationStatus } from '../utils/counselorAccreditation';
import { CertificateCanvasEditor } from './CertificateCanvasEditor';
import { StickyTabHeader } from './StickyTabHeader';
import { ReportTemplateStudio } from './ReportTemplateStudio';
import {
  Upload,
  Printer,
  Save,
  Award,
  Trash2,
  Check,
  Loader2,
  X,
  Copy,
  ExternalLink,
  ShieldCheck,
  ShieldX,
  RotateCcw,
  Clock,
  AlertCircle,
  ClipboardCheck,
  FlaskConical,
  Lock,
  Undo2,
  Redo2,
  Plus,
  Eye,
  EyeOff,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignHorizontalJustifyCenter,
  Layers,
  SlidersHorizontal,
  Users,
  Image as ImageIcon,
  ArrowUp,
  ArrowDown,
  Search,
  RefreshCw,
  UserPlus,
  FileSpreadsheet,
} from 'lucide-react';

interface CertificateStudioProps {
  selectedCoupleForCert: CoupleRecord | null;
  initialCertType?: CertificateType;
  onClearCoupleForCert: () => void;
  onOpenVerifyCertificate?: (controlNumber: string, verificationHash?: string) => void;
}

type InspectorTab = 'page' | 'boxes' | 'counselors';
type EditScopeMode = 'template' | 'couple_tweak';

const BORDER_OPTIONS: Array<{ value: CertificateBorderStyle; label: string }> = [
  { value: 'classic_double', label: 'Classic Double Frame' },
  { value: 'civic_navy', label: 'Civic Solid Frame' },
  { value: 'heritage_gold', label: 'Heritage Gold Trim' },
  { value: 'minimal_frame', label: 'Clean Modern Frame' },
];

const VALIDITY_PRESETS: Array<{ days: number; label: string }> = [
  { days: 60, label: '60 days' },
  { days: 120, label: '120 days' },
  { days: 180, label: '180 days' },
  { days: 0, label: 'No expiry' },
];

function cloneLayout(layout: CertificateLayoutTemplate): CertificateLayoutTemplate {
  return {
    ...layout,
    blocks: layout.blocks.map((b) => ({ ...b })),
  };
}

const CertificateStudioInner: React.FC<CertificateStudioProps> = ({
  selectedCoupleForCert,
  initialCertType,
  onClearCoupleForCert,
  onOpenVerifyCertificate,
}) => {
  const {
    municipalities,
    visibleMunicipalities,
    activeMunicipalityId,
    isSuperAdmin,
    isMunicipalEncoder,
    isMunicipalAssistant,
    isEffectiveSandboxMode,
    couples,
    sessions,
    counselors,
    forms,
    activeForm,
    updateMunicipalityLogo,
    updateCertificateDesign,
    issueCoupleCertificate,
    updateCoupleCertificateCustomization,
    revokeCoupleCertificate,
    reinstateCoupleCertificate,
  } = useIUPOD();

  // Certificate Designer is strictly for Municipal Encoders; Super Admin gets a read-only viewer of each municipality's current certificate with couples
  const canDesignCertificate = isMunicipalEncoder;
  const isSuperAdminViewer = isSuperAdmin && !isMunicipalEncoder;

  // Always resolve the freshest couple record from context so issuance/revocation updates live
  const liveSelectedCouple = useMemo(() => {
    if (!selectedCoupleForCert) return null;
    return couples.find((c) => c.id === selectedCoupleForCert.id) || selectedCoupleForCert;
  }, [selectedCoupleForCert, couples]);

  const selectableMunicipalities =
    visibleMunicipalities.length > 0 ? visibleMunicipalities : municipalities;

  const [targetMuniId, setTargetMuniId] = useState<string>(
    liveSelectedCouple?.municipalityId ||
      (activeMunicipalityId !== 'all'
        ? activeMunicipalityId
        : selectableMunicipalities[0]?.id || '')
  );

  useEffect(() => {
    if (liveSelectedCouple) {
      setTargetMuniId(liveSelectedCouple.municipalityId);
    } else if (activeMunicipalityId !== 'all') {
      setTargetMuniId(activeMunicipalityId);
    } else if (!targetMuniId && selectableMunicipalities[0]) {
      setTargetMuniId(selectableMunicipalities[0].id);
    }
  }, [activeMunicipalityId, selectableMunicipalities, liveSelectedCouple, targetMuniId]);

  const targetMunicipality = municipalities.find((m) => m.id === targetMuniId) || null;

  // Separate certificate type selector: Orientation (PMO) vs Counseling (PMC)
  const [activeCertType, setActiveCertType] = useState<CertificateType>(
    initialCertType || 'orientation'
  );
  useEffect(() => {
    if (initialCertType) {
      setActiveCertType(initialCertType);
    }
  }, [initialCertType, selectedCoupleForCert?.id]);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('page');
  const [editScope, setEditScope] = useState<EditScopeMode>('template');

  const [design, setDesign] = useState<CertificateDesign>(
    targetMunicipality?.certificateDesign || DEFAULT_CERTIFICATE_DESIGN
  );

  // Active working canvas layout + Undo/Redo stack
  const [workingLayout, setWorkingLayout] = useState<CertificateLayoutTemplate>(() =>
    getEffectiveCertificateLayout(
      targetMunicipality?.certificateDesign || DEFAULT_CERTIFICATE_DESIGN,
      'orientation',
      targetMunicipality?.name
    )
  );
  const [historyPast, setHistoryPast] = useState<CertificateLayoutTemplate[]>([]);
  const [historyFuture, setHistoryFuture] = useState<CertificateLayoutTemplate[]>([]);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [hasUnsavedLayoutChanges, setHasUnsavedLayoutChanges] = useState(false);

  // Busy & status notices
  const [logoSavingSlot, setLogoSavingSlot] = useState<1 | 2 | 3 | null>(null);
  const [bgUploading, setBgUploading] = useState(false);
  const [designSaving, setDesignSaving] = useState(false);
  const [issuingBusy, setIssuingBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Manual revocation drawer state
  const [revokeFormOpen, setRevokeFormOpen] = useState(false);
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeBusy, setRevokeBusy] = useState(false);

  // Counselor Directory Picker state
  const [selectedSignatories, setSelectedSignatories] = useState<CertificateSignatorySnapshot[]>([]);
  const [counselorSearch, setCounselorSearch] = useState('');
  const [showAllLguCounselors, setShowAllLguCounselors] = useState(false);
  const [manualSigOpen, setManualSigOpen] = useState(false);
  const [manualSigName, setManualSigName] = useState('');
  const [manualSigTitle, setManualSigTitle] = useState('');

  // Crisp DataURL QR code for the certificate footer
  const [footerQrDataUrl, setFooterQrDataUrl] = useState<string>('');
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingLogoSlotRef = useRef<1 | 2 | 3>(1);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const textEditorRef = useRef<HTMLTextAreaElement | null>(null);

  // Super Admin read-only couple picker state (browse any couple in the chosen municipality)
  const [viewerCoupleId, setViewerCoupleId] = useState<string | null>(
    liveSelectedCouple?.id || null
  );
  const [viewerCoupleSearch, setViewerCoupleSearch] = useState('');
  const [viewerOnlyIssued, setViewerOnlyIssued] = useState(false);

  const municipalityCouples = useMemo(
    () =>
      couples
        .filter((c) => c.municipalityId === targetMuniId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [couples, targetMuniId]
  );

  useEffect(() => {
    if (liveSelectedCouple && liveSelectedCouple.municipalityId === targetMuniId) {
      setViewerCoupleId(liveSelectedCouple.id);
      return;
    }
    if (
      viewerCoupleId &&
      municipalityCouples.some((c) => c.id === viewerCoupleId)
    ) {
      return;
    }
    setViewerCoupleId(municipalityCouples[0]?.id || null);
  }, [targetMuniId, liveSelectedCouple, municipalityCouples, viewerCoupleId]);

  const previewCouple = isSuperAdminViewer
    ? municipalityCouples.find((c) => c.id === viewerCoupleId) ||
      municipalityCouples[0] ||
      null
    : liveSelectedCouple || municipalityCouples[0] || null;

  const orientationCert =
    previewCouple?.orientationCertificate ||
    (previewCouple?.certificate && previewCouple.certificate.certificateType !== 'counseling'
      ? previewCouple.certificate
      : undefined) ||
    null;
  const counselingCert =
    previewCouple?.counselingCertificate ||
    (previewCouple?.certificate && previewCouple.certificate.certificateType === 'counseling'
      ? previewCouple.certificate
      : undefined) ||
    null;

  const issuedCert = activeCertType === 'counseling' ? counselingCert : orientationCert;

  // Resolve scheduled PMOC session for previewCouple
  const previewSession = useMemo(() => {
    if (!previewCouple) return null;
    if (previewCouple.scheduledSessionId) {
      const direct = sessions.find((s) => s.id === previewCouple.scheduledSessionId);
      if (direct) return direct;
    }
    return sessions.find((s) => s.enrolledCoupleIds.includes(previewCouple.id)) || null;
  }, [previewCouple, sessions]);

  const municipalityCounselors = useMemo(
    () =>
      counselors
        .filter((c) => c.municipalityId === targetMuniId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [counselors, targetMuniId]
  );

  // Sync municipal design when municipality changes
  useEffect(() => {
    if (targetMunicipality) {
      setDesign({
        ...DEFAULT_CERTIFICATE_DESIGN,
        ...targetMunicipality.certificateDesign,
        validityDays: normalizeValidityDays(targetMunicipality.certificateDesign.validityDays),
      });
    }
  }, [targetMunicipality]);

  // Hydrate working layout whenever municipality, cert track, or couple changes
  useEffect(() => {
    if (!targetMunicipality) return;
    const baseDesign: CertificateDesign = {
      ...DEFAULT_CERTIFICATE_DESIGN,
      ...targetMunicipality.certificateDesign,
      validityDays: normalizeValidityDays(targetMunicipality.certificateDesign.validityDays),
    };
    const hasCoupleOverride = Boolean(previewCouple && issuedCert?.customLayoutOverride);
    const nextScope: EditScopeMode = hasCoupleOverride ? 'couple_tweak' : 'template';
    setEditScope(nextScope);

    const hydrated = hasCoupleOverride && issuedCert?.customLayoutOverride
      ? cloneLayout(issuedCert.customLayoutOverride)
      : getEffectiveCertificateLayout(baseDesign, activeCertType, targetMunicipality.name);

    setWorkingLayout(hydrated);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedBlockId(null);
    setHasUnsavedLayoutChanges(false);
    setRevokeFormOpen(false);
    setRevokeReason('');
    setNotice(null);
  }, [
    targetMunicipality?.id,
    activeCertType,
    previewCouple?.id,
    issuedCert?.controlNumber,
  ]);

  // Auto-populate counselors from issuedCert snapshot OR scheduled session OR active local counselors
  useEffect(() => {
    const initial = resolveInitialCertificateSignatories({
      certType: activeCertType,
      session: previewSession,
      municipalityCounselors,
      allCounselors: counselors,
      issuedCert,
    });
    setSelectedSignatories(initial);
  }, [
    activeCertType,
    previewCouple?.id,
    previewSession?.id,
    targetMuniId,
    issuedCert?.controlNumber,
  ]);

  const orientationAttended = Boolean(previewCouple?.intake.sessionAttendance?.orientationAttended);
  const counselingAttended = Boolean(previewCouple?.intake.sessionAttendance?.counselingAttended);
  const isAttendanceVerified =
    activeCertType === 'counseling' ? counselingAttended : orientationAttended;
  const attendanceVerifierName =
    activeCertType === 'counseling'
      ? previewCouple?.intake.sessionAttendance?.counselingVerifiedBy
      : previewCouple?.intake.sessionAttendance?.orientationVerifiedBy;
  const attendanceVerifiedAt =
    activeCertType === 'counseling'
      ? previewCouple?.intake.sessionAttendance?.counselingAttendedAt
      : previewCouple?.intake.sessionAttendance?.orientationAttendedAt;

  const issuedValidity = useMemo(() => {
    if (!issuedCert) return null;
    return evaluateCertificateValidity(issuedCert, targetMunicipality);
  }, [issuedCert, targetMunicipality]);

  const isCertRevoked = Boolean(issuedCert?.revokedAt);

  const isSandboxCert = Boolean(
    isEffectiveSandboxMode ||
      previewCouple?.isSandbox ||
      issuedCert?.isSandbox ||
      issuedCert?.controlNumber?.toUpperCase().startsWith('SANDBOX-')
  );

  // Active questionnaire fields for accurate DOB & Residential Address extraction
  const activeFormFields = useMemo(() => {
    if (!targetMunicipality) return activeForm?.fields || [];
    const matched =
      forms.find((f) => f.municipalityId === targetMunicipality.id) ||
      forms.find((f) => f.municipalityId === 'all') ||
      activeForm;
    return matched?.fields || [];
  }, [targetMunicipality, forms, activeForm]);

  // Auto-computed Groom & Bride age (as of issuance date) + full Barangay & LGU address + merge tokens
  const resolvedCoupleData = useMemo(
    () =>
      resolveCoupleCertificateData({
        couple: previewCouple,
        formFields: activeFormFields,
        municipality: targetMunicipality,
        design,
        certType: activeCertType,
        session: previewSession,
        issuedCert,
        signatories: selectedSignatories,
        isSandboxCert,
      }),
    [
      previewCouple,
      activeFormFields,
      targetMunicipality,
      design,
      activeCertType,
      previewSession,
      issuedCert,
      selectedSignatories,
      isSandboxCert,
    ]
  );

  // Minimum accredited counselor check: PMO >= 2, PMC >= 1
  const minCounselorsRequired = getMinimumCounselorCount(activeCertType);
  const accreditedCounselorCount = useMemo(
    () => countAccreditedCounselors(selectedSignatories),
    [selectedSignatories]
  );
  const meetsCounselorMinimum = accreditedCounselorCount >= minCounselorsRequired;

  // Build verification URL embedded inside the certificate footer QR code
  const verificationUrl = useMemo(() => {
    if (issuedCert) {
      return buildCertificateVerificationUrl({
        controlNumber: issuedCert.controlNumber,
        verificationHash: issuedCert.verificationHash,
      });
    }
    return buildCertificateVerificationUrl({
      controlNumber:
        activeCertType === 'counseling' ? 'PREVIEW-PMC-NOT-ISSUED' : 'PREVIEW-PMO-NOT-ISSUED',
      verificationHash: 'UPOD-PREVIEW',
    });
  }, [issuedCert, activeCertType]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(verificationUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setFooterQrDataUrl(url);
      })
      .catch(() => {
        if (active) setFooterQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [verificationUrl]);

  // Layout mutation helper with Undo/Redo history
  const mutateLayout = useCallback(
    (
      updater: (prev: CertificateLayoutTemplate) => CertificateLayoutTemplate,
      commitHistory = true
    ) => {
      setWorkingLayout((prev) => {
        const next = updater(prev);
        if (commitHistory) {
          setHistoryPast((past) => [...past.slice(-29), cloneLayout(prev)]);
          setHistoryFuture([]);
        }
        return next;
      });
      setHasUnsavedLayoutChanges(true);
    },
    []
  );

  const handleUndo = () => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((p) => p.slice(0, -1));
    setHistoryFuture((f) => [cloneLayout(workingLayout), ...f.slice(0, 29)]);
    setWorkingLayout(previous);
    setHasUnsavedLayoutChanges(true);
  };

  const handleRedo = () => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((p) => [...p.slice(-29), cloneLayout(workingLayout)]);
    setWorkingLayout(next);
    setHasUnsavedLayoutChanges(true);
  };

  const handleUpdateBlock = useCallback(
    (blockId: string, patch: Partial<CertificateCanvasBlock>, commitHistory = true) => {
      mutateLayout(
        (prev) => ({
          ...prev,
          blocks: prev.blocks.map((b) => {
            if (b.id !== blockId || b.kind === 'qr_footer') return b;
            return clampBlockGeometry({ ...b, ...patch });
          }),
        }),
        commitHistory
      );
    },
    [mutateLayout]
  );

  const handleSelectBlock = useCallback(
    (blockId: string | null) => {
      if (blockId) {
        const target = workingLayout.blocks.find((b) => b.id === blockId);
        if (target?.kind === 'qr_footer') return;
        setInspectorTab('boxes');
      }
      setSelectedBlockId(blockId);
    },
    [workingLayout.blocks]
  );

  const handleAddCustomTextBox = () => {
    const customCount = workingLayout.blocks.filter((b) => b.id.startsWith('custom_')).length + 1;
    const newId = `custom_${Date.now()}`;
    const newBlock: CertificateCanvasBlock = {
      id: newId,
      kind: 'text',
      label: `Custom Text Box ${customCount}`,
      visible: true,
      x: 20,
      y: 46,
      width: 60,
      height: 7,
      content: 'Enter custom text or insert a merge field below...',
      fontFamily: 'sans',
      fontSizePt: 10.5,
      fontWeight: 'medium',
      align: 'center',
      color: '#1e293b',
      lineHeight: 1.35,
    };
    mutateLayout((prev) => ({
      ...prev,
      blocks: [...prev.blocks, newBlock],
    }));
    setSelectedBlockId(newId);
    setInspectorTab('boxes');
  };

  const handleDeleteBlock = (blockId: string) => {
    mutateLayout((prev) => ({
      ...prev,
      blocks: prev.blocks.filter((b) => b.id !== blockId || b.kind === 'qr_footer'),
    }));
    if (selectedBlockId === blockId) setSelectedBlockId(null);
  };

  const handleInsertMergeToken = (token: string) => {
    if (!selectedBlock || selectedBlock.kind !== 'text') return;
    const el = textEditorRef.current;
    const current = selectedBlock.content || '';
    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd ?? start;
      const updated = `${current.slice(0, start)}${token}${current.slice(end)}`;
      handleUpdateBlock(selectedBlock.id, { content: updated }, true);
      window.requestAnimationFrame(() => {
        el.focus();
        const cursor = start + token.length;
        el.setSelectionRange(cursor, cursor);
      });
    } else {
      handleUpdateBlock(
        selectedBlock.id,
        { content: current ? `${current} ${token}` : token },
        true
      );
    }
  };

  const selectedBlock = useMemo(
    () => workingLayout.blocks.find((b) => b.id === selectedBlockId) || null,
    [workingLayout.blocks, selectedBlockId]
  );

  // Switch between Municipal Template mode vs One-Off Couple Tweak mode
  const handleSwitchEditScope = (nextScope: EditScopeMode) => {
    if (nextScope === editScope) return;
    setEditScope(nextScope);
    if (nextScope === 'template' && targetMunicipality) {
      setWorkingLayout(
        getEffectiveCertificateLayout(design, activeCertType, targetMunicipality.name)
      );
      setHistoryPast([]);
      setHistoryFuture([]);
      setHasUnsavedLayoutChanges(false);
    }
  };

  const resolvedLogoUrls = useMemo<
    [string | undefined, string | undefined, string | undefined]
  >(
    () => [
      targetMunicipality?.logoUrl || undefined,
      design.additionalLogoUrls?.[0] || undefined,
      design.additionalLogoUrls?.[1] || undefined,
    ],
    [targetMunicipality?.logoUrl, design.additionalLogoUrls]
  );

  const findSealBlockForSlot = (
    blocks: CertificateCanvasBlock[],
    slot: 1 | 2 | 3
  ): CertificateCanvasBlock | undefined => {
    return blocks.find(
      (b) => b.kind === 'seal' && (b.logoSlot || 1) === slot
    );
  };

  const ensureSealBlockForSlot = (slot: 1 | 2 | 3, makeVisible = true) => {
    mutateLayout((prev) => {
      const existing = findSealBlockForSlot(prev.blocks, slot);
      if (existing) {
        return {
          ...prev,
          blocks: prev.blocks.map((b) =>
            b.id === existing.id ? { ...b, visible: makeVisible } : b
          ),
        };
      }
      const defaultPos =
        slot === 1
          ? { id: 'seal', label: 'Logo 1 · Municipal Seal', x: 44, y: 4 }
          : slot === 2
          ? { id: 'seal_2', label: 'Logo 2 · Secondary Seal', x: 78, y: 4 }
          : { id: 'seal_3', label: 'Logo 3 · Third Seal', x: 10, y: 4 };
      const nextBlock: CertificateCanvasBlock = {
        id: defaultPos.id,
        kind: 'seal',
        label: defaultPos.label,
        visible: makeVisible,
        x: defaultPos.x,
        y: defaultPos.y,
        width: 12,
        height: 12,
        align: 'center',
        logoSlot: slot,
        opacity: 1,
        isBackgroundLayer: false,
      };
      return {
        ...prev,
        blocks: [nextBlock, ...prev.blocks],
      };
    });
  };

  const handleToggleSealOnCanvas = (slot: 1 | 2 | 3) => {
    const existing = findSealBlockForSlot(workingLayout.blocks, slot);
    if (existing && existing.visible) {
      handleUpdateBlock(existing.id, { visible: false }, true);
    } else {
      ensureSealBlockForSlot(slot, true);
    }
  };

  const handleToggleTranslucentBgLogo = (slot: 1 | 2 | 3) => {
    const isAlreadyActive =
      workingLayout.showLogoWatermark && (workingLayout.watermarkLogoSlot || 1) === slot;
    if (isAlreadyActive) {
      mutateLayout((prev) => ({
        ...prev,
        showLogoWatermark: false,
      }));
    } else {
      mutateLayout((prev) => ({
        ...prev,
        showLogoWatermark: true,
        watermarkLogoSlot: slot,
        watermarkOpacity: prev.watermarkOpacity ?? 0.08,
        watermarkScale: prev.watermarkScale ?? 38,
      }));
    }
  };

  const triggerLogoUploadForSlot = (slot: 1 | 2 | 3) => {
    pendingLogoSlotRef.current = slot;
    logoFileInputRef.current?.click();
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const slot = pendingLogoSlotRef.current;
    if (!file || !targetMunicipality) return;
    setLogoSavingSlot(slot);
    setNotice(null);
    try {
      const dataUrl = await readAndCompressLogoFile(file);
      if (slot === 1) {
        const res = await updateMunicipalityLogo(targetMunicipality.id, dataUrl);
        if (res.success) {
          ensureSealBlockForSlot(1, true);
        }
        setNotice({
          type: res.success ? 'ok' : 'err',
          text: res.success ? 'Logo 1 (Primary Municipal Seal) saved.' : res.error || 'Upload failed.',
        });
      } else {
        const nextExtras: Array<string | undefined> = [
          design.additionalLogoUrls?.[0],
          design.additionalLogoUrls?.[1],
        ];
        nextExtras[slot - 2] = dataUrl;
        const nextDesign: CertificateDesign = {
          ...design,
          additionalLogoUrls: nextExtras,
        };
        const res = await updateCertificateDesign(targetMunicipality.id, nextDesign);
        if (res.success) {
          setDesign(nextDesign);
          ensureSealBlockForSlot(slot, true);
        }
        setNotice({
          type: res.success ? 'ok' : 'err',
          text: res.success
            ? `Logo ${slot} saved and placed on the canvas. Drag to position or toggle Translucent BG.`
            : res.error || 'Upload failed.',
        });
      }
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Could not process logo image.' });
    } finally {
      setLogoSavingSlot(null);
      e.target.value = '';
    }
  };

  const handleRemoveLogoSlot = async (slot: 1 | 2 | 3) => {
    if (!targetMunicipality) return;
    setLogoSavingSlot(slot);
    setNotice(null);
    try {
      if (slot === 1) {
        const res = await updateMunicipalityLogo(targetMunicipality.id, undefined);
        if (res.success) {
          setNotice({ type: 'ok', text: 'Logo 1 removed.' });
        }
      } else {
        const nextExtras: Array<string | undefined> = [
          design.additionalLogoUrls?.[0],
          design.additionalLogoUrls?.[1],
        ];
        nextExtras[slot - 2] = undefined;
        const nextDesign: CertificateDesign = {
          ...design,
          additionalLogoUrls: nextExtras,
        };
        const res = await updateCertificateDesign(targetMunicipality.id, nextDesign);
        if (res.success) {
          setDesign(nextDesign);
          // Hide extra seal block if present
          const existing = findSealBlockForSlot(workingLayout.blocks, slot);
          if (existing) {
            handleUpdateBlock(existing.id, { visible: false }, true);
          }
          setNotice({ type: 'ok', text: `Logo ${slot} removed.` });
        }
      }
      if (workingLayout.showLogoWatermark && (workingLayout.watermarkLogoSlot || 1) === slot) {
        mutateLayout((prev) => ({ ...prev, showLogoWatermark: false }));
      }
    } finally {
      setLogoSavingSlot(null);
    }
  };

  const handleBackgroundUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBgUploading(true);
    setNotice(null);
    try {
      const dataUrl = await readAndCompressBackgroundFile(file);
      mutateLayout((prev) => ({
        ...prev,
        backgroundImageUrl: dataUrl,
        backgroundOpacity: prev.backgroundOpacity ?? 1,
      }));
      setNotice({
        type: 'ok',
        text: 'Background image loaded onto the canvas. Click Save to keep it.',
      });
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Could not process background image.' });
    } finally {
      setBgUploading(false);
      e.target.value = '';
    }
  };

  const handleResetToDefaultLayout = () => {
    if (!targetMunicipality) return;
    const fresh = createDefaultCertificateLayout(
      design,
      activeCertType,
      targetMunicipality.name
    );
    mutateLayout(() => fresh, true);
    setSelectedBlockId(null);
    setNotice({
      type: 'ok',
      text: `Reset ${activeCertType === 'counseling' ? 'PMC' : 'PMO'} layout to standard default positions.`,
    });
  };

  const handleCopyLayoutToOtherTrack = async () => {
    if (!targetMunicipality) return;
    const targetTrack: CertificateType =
      activeCertType === 'orientation' ? 'counseling' : 'orientation';
    const cloned = cloneLayout(workingLayout);
    // Gently update default subtitle & counselor label for the destination track
    cloned.blocks = cloned.blocks.map((b) => {
      if (b.id === 'subtitle' && b.kind === 'text') {
        return {
          ...b,
          content:
            targetTrack === 'counseling'
              ? 'Pre-Marriage Counseling (PMC) Program'
              : 'Pre-Marriage Orientation (PMO) Program',
        };
      }
      if (b.kind === 'counselors') {
        return {
          ...b,
          label:
            targetTrack === 'counseling'
              ? 'Accredited PMC Counselor(s)'
              : 'Accredited PMO Counselors (Min. 2)',
        };
      }
      return b;
    });

    const nextDesign: CertificateDesign = {
      ...design,
      validityDays: normalizeValidityDays(design.validityDays),
      [activeCertType === 'counseling' ? 'pmcLayout' : 'pmoLayout']: cloneLayout(workingLayout),
      [targetTrack === 'counseling' ? 'pmcLayout' : 'pmoLayout']: cloned,
    };

    setDesignSaving(true);
    const res = await updateCertificateDesign(targetMunicipality.id, nextDesign);
    setDesignSaving(false);
    if (res.success) {
      setDesign(nextDesign);
      setHasUnsavedLayoutChanges(false);
      setNotice({
        type: 'ok',
        text: `Saved and copied this layout to ${
          targetTrack === 'counseling' ? 'Counseling (PMC)' : 'Orientation (PMO)'
        }.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not copy layout.' });
    }
  };

  const handleSaveDesign = async () => {
    if (!targetMunicipality) return;
    setDesignSaving(true);
    setNotice(null);

    // If saving a One-Off Couple Tweak on an already-issued certificate
    if (editScope === 'couple_tweak' && liveSelectedCouple) {
      if (issuedCert) {
        const res = await updateCoupleCertificateCustomization(
          liveSelectedCouple.id,
          activeCertType,
          {
            customLayoutOverride: cloneLayout(workingLayout),
            signatoriesSnapshot: selectedSignatories,
          }
        );
        setDesignSaving(false);
        if (res.success) setHasUnsavedLayoutChanges(false);
        setNotice({
          type: res.success ? 'ok' : 'err',
          text: res.success
            ? 'One-off couple layout & counselor adjustment saved for this certificate.'
            : res.error || 'Could not save couple customization.',
        });
        return;
      }
      // If not issued yet, keep the tweak ready in state until Issue & Print
      setDesignSaving(false);
      setHasUnsavedLayoutChanges(false);
      setNotice({
        type: 'ok',
        text: 'One-off couple tweak is active and will be saved on this couple’s certificate upon issuance (municipal template unchanged).',
      });
      return;
    }

    // Save to Municipal Template (independent pmoLayout or pmcLayout)
    const normalizedDesign: CertificateDesign = {
      ...design,
      borderStyle: workingLayout.borderStyle,
      accentColor: workingLayout.accentColor,
      showLogoWatermark: workingLayout.showLogoWatermark,
      showVerificationCode: true,
      validityDays: normalizeValidityDays(design.validityDays),
      ...(activeCertType === 'counseling'
        ? { pmcLayout: { ...cloneLayout(workingLayout), showVerificationCode: true } }
        : { pmoLayout: { ...cloneLayout(workingLayout), showVerificationCode: true } }),
    };

    const res = await updateCertificateDesign(targetMunicipality.id, normalizedDesign);
    setDesignSaving(false);
    if (res.success) {
      setDesign(normalizedDesign);
      setHasUnsavedLayoutChanges(false);
    }
    setNotice({
      type: res.success ? 'ok' : 'err',
      text: res.success
        ? `Saved ${
            activeCertType === 'counseling' ? 'Counseling (PMC)' : 'Orientation (PMO)'
          } municipal template for ${targetMunicipality.name}.`
        : res.error || 'Save failed.',
    });
  };

  const handleRevertCoupleTweak = async () => {
    if (!targetMunicipality) return;
    const baseTemplate = getEffectiveCertificateLayout(
      design,
      activeCertType,
      targetMunicipality.name
    );
    if (liveSelectedCouple && issuedCert?.customLayoutOverride) {
      setDesignSaving(true);
      await updateCoupleCertificateCustomization(liveSelectedCouple.id, activeCertType, {
        customLayoutOverride: null,
      });
      setDesignSaving(false);
    }
    setEditScope('template');
    setWorkingLayout(baseTemplate);
    setHistoryPast([]);
    setHistoryFuture([]);
    setHasUnsavedLayoutChanges(false);
    setNotice({
      type: 'ok',
      text: 'Reverted to the municipality’s saved certificate template.',
    });
  };

  // Counselor picker handlers
  const handleAddCounselor = (counselorId: string) => {
    const found = counselors.find((c) => c.id === counselorId);
    if (!found) return;
    if (selectedSignatories.some((s) => s.counselorId === found.id)) return;
    setSelectedSignatories((prev) => [...prev, counselorToSignatory(found)]);
    setHasUnsavedLayoutChanges(true);
  };

  const handleRemoveSignatory = (index: number) => {
    setSelectedSignatories((prev) => prev.filter((_, i) => i !== index));
    setHasUnsavedLayoutChanges(true);
  };

  const handleMoveSignatory = (index: number, dir: -1 | 1) => {
    setSelectedSignatories((prev) => {
      const targetIdx = index + dir;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(targetIdx, 0, item);
      return copy;
    });
    setHasUnsavedLayoutChanges(true);
  };

  const handleAutoFillFromSession = () => {
    const refilled = resolveInitialCertificateSignatories({
      certType: activeCertType,
      session: previewSession,
      municipalityCounselors,
      allCounselors: counselors,
      issuedCert: null,
    });
    setSelectedSignatories(refilled);
    setNotice({
      type: 'ok',
      text: previewSession
        ? `Loaded ${refilled.length} counselor(s) from scheduled session ${previewSession.sessionCode}.`
        : `Loaded ${refilled.length} active municipal counselor(s).`,
    });
  };

  const handleAddManualSignatory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualSigName.trim()) return;
    setSelectedSignatories((prev) => [
      ...prev,
      {
        name: manualSigName.trim(),
        title: manualSigTitle.trim() || 'Authorized Officer',
        isAccreditedCounselor: false,
      },
    ]);
    setManualSigName('');
    setManualSigTitle('');
    setManualSigOpen(false);
    setHasUnsavedLayoutChanges(true);
  };

  const availableDirectoryCounselors = useMemo(() => {
    const source = showAllLguCounselors ? counselors : municipalityCounselors;
    const q = counselorSearch.trim().toLowerCase();
    return source
      .filter((c) => c.status === 'Active')
      .filter((c) => !selectedSignatories.some((s) => s.counselorId === c.id))
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          (c.accreditationNumber || '').toLowerCase().includes(q) ||
          (c.title || '').toLowerCase().includes(q)
      );
  }, [
    showAllLguCounselors,
    counselors,
    municipalityCounselors,
    selectedSignatories,
    counselorSearch,
  ]);

  const handleIssueAndPrint = async () => {
    if (isCertRevoked && liveSelectedCouple) {
      setNotice({
        type: 'err',
        text: 'This certificate is currently revoked. Reinstate it before printing.',
      });
      return;
    }

    if (liveSelectedCouple && !issuedCert) {
      if (isMunicipalAssistant) {
        setNotice({
          type: 'err',
          text: 'Issuing new certificates is restricted to the Municipal Encoder.',
        });
        return;
      }
      if (!isAttendanceVerified) {
        setNotice({
          type: 'err',
          text: `Cannot issue ${getCertificateTypeLabel({ certificateType: activeCertType })} yet. Please verify attendance in the Session Attendance Checklist first.`,
        });
        return;
      }
      if (!meetsCounselorMinimum) {
        setInspectorTab('counselors');
        setNotice({
          type: 'err',
          text:
            activeCertType === 'orientation'
              ? `Orientation (PMO) requires at least 2 accredited counselors (currently ${accreditedCounselorCount} selected). Add counselors in the Counselors tab.`
              : `Counseling (PMC) requires at least 1 accredited counselor (currently ${accreditedCounselorCount} selected). Add a counselor in the Counselors tab.`,
        });
        return;
      }

      setNotice(null);
      setIssuingBusy(true);
      const res = await issueCoupleCertificate(liveSelectedCouple.id, activeCertType, {
        signatories: selectedSignatories,
        customLayoutOverride:
          editScope === 'couple_tweak' ? cloneLayout(workingLayout) : undefined,
      });
      setIssuingBusy(false);

      const mintedCert =
        activeCertType === 'counseling'
          ? res.couple?.counselingCertificate
          : res.couple?.orientationCertificate || res.couple?.certificate;
      if (!res.success || !mintedCert) {
        setNotice({
          type: 'err',
          text: res.error || 'Could not issue certificate.',
        });
        return;
      }

      const liveUrl = buildCertificateVerificationUrl({
        controlNumber: mintedCert.controlNumber,
        verificationHash: mintedCert.verificationHash,
      });
      try {
        const freshQr = await QRCode.toDataURL(liveUrl, {
          width: 240,
          margin: 1,
          color: { dark: '#0f172a', light: '#ffffff' },
          errorCorrectionLevel: 'M',
        });
        setFooterQrDataUrl(freshQr);
      } catch {
        // fallback handled by effect
      }

      setHasUnsavedLayoutChanges(false);
      setNotice({
        type: 'ok',
        text: `${getCertificateTypeLabel(mintedCert)} (${mintedCert.controlNumber}) issued with ${accreditedCounselorCount} accredited counselor(s) and live QR verification.`,
      });
      setSelectedBlockId(null);
      window.setTimeout(() => window.print(), 240);
      return;
    }

    setSelectedBlockId(null);
    window.setTimeout(() => window.print(), 80);
  };

  const handleCopyVerifyLink = async () => {
    if (!issuedCert) return;
    try {
      await navigator.clipboard.writeText(verificationUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setNotice({ type: 'err', text: 'Could not copy verification link to clipboard.' });
    }
  };

  const handleRevokeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewCouple || !issuedCert) return;
    setNotice(null);
    setRevokeBusy(true);
    const res = await revokeCoupleCertificate(previewCouple.id, revokeReason, activeCertType);
    setRevokeBusy(false);
    if (res.success) {
      setRevokeFormOpen(false);
      setRevokeReason('');
      setNotice({
        type: 'ok',
        text: `Certificate ${issuedCert.controlNumber} has been revoked. Scanning its QR code now shows Revoked / Invalidated.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not revoke certificate.' });
    }
  };

  const handleReinstate = async () => {
    if (!previewCouple || !issuedCert) return;
    setNotice(null);
    setRevokeBusy(true);
    const res = await reinstateCoupleCertificate(previewCouple.id, activeCertType);
    setRevokeBusy(false);
    if (res.success) {
      setNotice({
        type: 'ok',
        text: `Certificate ${issuedCert.controlNumber} has been reinstated and is active again.`,
      });
    } else {
      setNotice({ type: 'err', text: res.error || 'Could not reinstate certificate.' });
    }
  };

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
    <div className="space-y-4">
      {/* Frozen Top Studio Header Bar */}
      <StickyTabHeader
        mobileTitle={isSuperAdminViewer ? 'Certificates Viewer' : 'Certificate Studio'}
        mobileQuickActions={
          canDesignCertificate ? (
            <button
              type="button"
              onClick={handleSaveDesign}
              disabled={designSaving}
              className="p-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg cursor-pointer disabled:opacity-50"
              title="Save Template"
              aria-label="Save Certificate Template"
            >
              {designSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
            </button>
          ) : undefined
        }
      >
      <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">
            {isSuperAdminViewer
              ? 'Municipal Certificates Viewer'
              : 'Certificate Designer & Issuance Studio'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 hidden md:block">
            {isSuperAdminViewer
              ? 'Inspect each municipality’s current Orientation (PMO) and Counseling (PMC) certificates with registered couples. Layout editing is exclusive to Municipal Encoders.'
              : 'Adjust paper size and orientation, drag & resize any text box, upload up to 3 logos, auto-compute bride & groom age and address, and assign accredited counselors.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && municipalities.length > 1 && (
            <select
              aria-label="Select Municipality"
              value={targetMuniId}
              onChange={(e) => {
                setTargetMuniId(e.target.value);
                setViewerCoupleId(null);
              }}
              className="text-xs font-semibold border border-slate-300 rounded-lg px-3 py-2 bg-white"
            >
              {municipalities.map((m) => {
                const count = couples.filter((c) => c.municipalityId === m.id).length;
                return (
                  <option key={m.id} value={m.id}>
                    Municipality of {m.name} ({count} {count === 1 ? 'couple' : 'couples'})
                  </option>
                );
              })}
            </select>
          )}

          {canDesignCertificate && (
            <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
              <button
                type="button"
                onClick={handleUndo}
                disabled={historyPast.length === 0}
                className="px-2.5 py-2 text-slate-700 hover:bg-slate-200/70 disabled:opacity-35 cursor-pointer"
                title="Undo layout change"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={historyFuture.length === 0}
                className="px-2.5 py-2 border-l border-slate-200 text-slate-700 hover:bg-slate-200/70 disabled:opacity-35 cursor-pointer"
                title="Redo layout change"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {liveSelectedCouple && !isSuperAdminViewer && (
            <button
              type="button"
              onClick={onClearCoupleForCert}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit Couple</span>
            </button>
          )}

          {canDesignCertificate && (
            <button
              type="button"
              onClick={handleSaveDesign}
              disabled={designSaving}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {designSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>
                {editScope === 'couple_tweak'
                  ? 'Save Couple Tweak'
                  : `Save ${activeCertType === 'counseling' ? 'PMC' : 'PMO'} Template`}
              </span>
            </button>
          )}

          {!isSuperAdminViewer && (
            <button
              type="button"
              disabled={
                issuingBusy ||
                Boolean(isCertRevoked && liveSelectedCouple) ||
                Boolean(isMunicipalAssistant && liveSelectedCouple && !issuedCert) ||
                Boolean(
                  liveSelectedCouple &&
                    !issuedCert &&
                    (!isAttendanceVerified || !meetsCounselorMinimum)
                )
              }
              onClick={handleIssueAndPrint}
              className="px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              {issuingBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : liveSelectedCouple &&
                !issuedCert &&
                (!isAttendanceVerified || !meetsCounselorMinimum) ? (
                <Lock className="w-3.5 h-3.5" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>
                {issuingBusy
                  ? 'Issuing...'
                  : liveSelectedCouple && !issuedCert
                  ? isMunicipalAssistant
                    ? 'Awaiting Encoder Issuance'
                    : !isAttendanceVerified
                    ? 'Attendance Not Verified'
                    : !meetsCounselorMinimum
                    ? `Need ${minCounselorsRequired}+ Counselor${minCounselorsRequired > 1 ? 's' : ''}`
                    : activeCertType === 'counseling'
                    ? 'Issue & Print PMC Cert'
                    : 'Issue & Print PMO Cert'
                  : isCertRevoked && liveSelectedCouple
                  ? 'Revoked (Cannot Print)'
                  : activeCertType === 'counseling'
                  ? 'Print PMC Certificate'
                  : 'Print PMO Certificate'}
              </span>
            </button>
          )}
        </div>
      </div>
      </StickyTabHeader>

      {/* Certificate Track Switcher + Template vs Couple Tweak Scope + Attendance/Counselor Gates */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setActiveCertType('orientation')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
                  activeCertType === 'orientation'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <span>1. Orientation (PMO · Min 2)</span>
                {orientationCert && !orientationCert.revokedAt ? (
                  <span className="text-[10px] opacity-80">· Issued</span>
                ) : orientationAttended ? (
                  <span className="text-[10px] opacity-80">· Ready</span>
                ) : null}
              </button>

              <button
                type="button"
                onClick={() => setActiveCertType('counseling')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
                  activeCertType === 'counseling'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <span>2. Counseling (PMC · Min 1)</span>
                {counselingCert && !counselingCert.revokedAt ? (
                  <span className="text-[10px] opacity-80">· Issued</span>
                ) : counselingAttended ? (
                  <span className="text-[10px] opacity-80">· Ready</span>
                ) : null}
              </button>
            </div>

            {/* Template vs One-Off Couple Tweak Toggle */}
            {canDesignCertificate && liveSelectedCouple && (
              <div className="flex items-center gap-2">
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => handleSwitchEditScope('template')}
                    className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                      editScope === 'template'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Municipal Template
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchEditScope('couple_tweak')}
                    className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                      editScope === 'couple_tweak'
                        ? 'bg-sky-700 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Adjust for This Couple Only
                  </button>
                </div>
                {editScope === 'couple_tweak' && (
                  <button
                    type="button"
                    onClick={handleRevertCoupleTweak}
                    className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer whitespace-nowrap"
                  >
                    Revert to Template
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span>
              Counselors:{' '}
              <strong
                className={`font-mono-tabular ${
                  meetsCounselorMinimum ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {accreditedCounselorCount}/{minCounselorsRequired} required
              </strong>
            </span>
            {hasUnsavedLayoutChanges && canDesignCertificate && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-amber-700 font-semibold">Unsaved edits</span>
              </>
            )}
          </div>
        </div>

        {/* Couple Attendance + Counselor Readiness Summary */}
        {previewCouple && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div
              className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                isAttendanceVerified
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              {isAttendanceVerified ? (
                <ClipboardCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-bold">
                  {previewCouple.groomLabel} &amp; {previewCouple.brideLabel}
                </p>
                {isAttendanceVerified ? (
                  <p className="text-[11px] opacity-90 mt-0.5">
                    Attendance verified by <strong>{attendanceVerifierName || 'Staff'}</strong>
                    {attendanceVerifiedAt
                      ? ` on ${formatVerificationDateTime(attendanceVerifiedAt)}`
                      : ''}
                    .
                  </p>
                ) : (
                  <p className="text-[11px] opacity-90 mt-0.5">
                    Attendance not yet checked off in Schedules → Attendance Checklist before issuance.
                  </p>
                )}
              </div>
            </div>

            <div
              className={`p-3 rounded-lg border text-xs flex items-start justify-between gap-2 ${
                meetsCounselorMinimum
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-rose-50 border-rose-200 text-rose-950'
              }`}
            >
              <div className="flex items-start gap-2">
                {meetsCounselorMinimum ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-bold">
                    {activeCertType === 'counseling'
                      ? 'PMC Counseling Signatory Rule (Min. 1 Counselor)'
                      : 'PMO Orientation Signatory Rule (Min. 2 Counselors)'}
                  </p>
                  <p className="text-[11px] opacity-90 mt-0.5">
                    {meetsCounselorMinimum
                      ? `${accreditedCounselorCount} accredited counselor${
                          accreditedCounselorCount === 1 ? '' : 's'
                        } ready to print with accreditation numbers.`
                      : `Select at least ${minCounselorsRequired} accredited counselor${
                          minCounselorsRequired > 1 ? 's' : ''
                        } from the Partner Counselors Directory before issuing.`}
                  </p>
                </div>
              </div>
              {canDesignCertificate && (
                <button
                  type="button"
                  onClick={() => setInspectorTab('counselors')}
                  className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-[11px] font-semibold rounded-md shrink-0 cursor-pointer whitespace-nowrap"
                >
                  Edit Counselors
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {isSuperAdminViewer && (
        <div className="no-print bg-slate-100 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700">
          <strong>Super Admin View-Only:</strong> You are viewing the current saved certificate format of{' '}
          <strong>Municipality of {targetMunicipality.name}</strong> with its registered couples. Only each municipality&apos;s Municipal Encoder can access the Certificate Designer.
        </div>
      )}

      {isMunicipalAssistant && (
        <div className="no-print bg-sky-50 border border-sky-200 rounded-xl p-3.5 text-xs text-sky-900">
          <strong>Municipal Assistant Mode:</strong> You can preview and print already-issued certificates. Editing layout boxes, changing paper size, selecting counselors, and issuing or revoking certificates are reserved for the Municipal Encoder.
        </div>
      )}

      {notice && (
        <div
          className={`no-print px-4 py-3 border rounded-xl text-xs font-medium flex items-center justify-between gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'ok' ? (
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-current opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Live Authenticity, Verification Link & Revocation Controls for an Issued Certificate */}
      {previewCouple && issuedCert && issuedValidity && (
        <div
          className={`no-print border rounded-xl p-4 space-y-3 text-xs ${
            issuedValidity.status === 'revoked'
              ? 'bg-rose-50 border-rose-200 text-rose-950'
              : issuedValidity.status === 'expired'
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {issuedValidity.status === 'revoked' ? (
                <ShieldX className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
              ) : issuedValidity.status === 'expired' ? (
                <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <p className="font-bold text-sm">
                  {issuedValidity.status === 'revoked'
                    ? `Revoked Certificate · ${issuedCert.controlNumber}`
                    : issuedValidity.status === 'expired'
                    ? `Expired Certificate · ${issuedCert.controlNumber}`
                    : `Live QR Verification Active · ${issuedCert.controlNumber}`}
                </p>
                <p className="text-xs opacity-85">
                  {previewCouple.groomLabel} &amp; {previewCouple.brideLabel} · Issued{' '}
                  <span className="font-mono-tabular">
                    {formatVerificationDate(issuedCert.issuedAt)}
                  </span>{' '}
                  ·{' '}
                  {issuedValidity.status === 'revoked' ? (
                    <>
                      Revoked{' '}
                      <span className="font-mono-tabular">
                        {formatVerificationDateTime(issuedCert.revokedAt)}
                      </span>
                      {issuedCert.revokedReason ? ` (${issuedCert.revokedReason})` : ''}
                    </>
                  ) : issuedValidity.expiresAt ? (
                    <>
                      {issuedValidity.status === 'expired' ? 'Expired' : 'Valid until'}{' '}
                      <span className="font-mono-tabular font-semibold">
                        {formatVerificationDate(issuedValidity.expiresAt)}
                      </span>
                    </>
                  ) : (
                    'No automatic expiration'
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyVerifyLink}
                className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedLink ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedLink ? 'Link Copied' : 'Copy Verify Link'}</span>
              </button>

              {onOpenVerifyCertificate && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenVerifyCertificate(
                      issuedCert.controlNumber,
                      issuedCert.verificationHash
                    )
                  }
                  className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Verification Page</span>
                </button>
              )}

              {canDesignCertificate &&
                (issuedValidity.status === 'revoked' ? (
                  <button
                    type="button"
                    disabled={revokeBusy}
                    onClick={handleReinstate}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{revokeBusy ? 'Restoring...' : 'Reinstate'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRevokeFormOpen((open) => !open)}
                    className="px-3 py-1.5 bg-white border border-rose-300 hover:bg-rose-50 text-rose-700 font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <ShieldX className="w-3.5 h-3.5" />
                    <span>{revokeFormOpen ? 'Cancel' : 'Revoke'}</span>
                  </button>
                ))}
            </div>
          </div>

          {revokeFormOpen && canDesignCertificate && !isCertRevoked && (
            <form
              onSubmit={handleRevokeSubmit}
              className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center gap-2"
            >
              <input
                type="text"
                required
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="Reason for revocation (e.g., Spelling error in legal name — replaced)"
                className="flex-1 p-2 border border-rose-300 rounded-lg bg-white text-xs text-slate-900"
              />
              <button
                type="submit"
                disabled={revokeBusy || !revokeReason.trim()}
                className="px-3.5 py-2 bg-rose-700 hover:bg-rose-800 text-white font-semibold rounded-lg cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                {revokeBusy ? 'Revoking...' : 'Confirm Revoke'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Main Studio Split: Encoder gets 3-Tab Designer | Super Admin gets Read-Only Municipality Couples Browser | Assistant gets Canvas Only */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {isSuperAdminViewer && (
          <div className="no-print lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
            <div className="p-4 border-b border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-sky-700" />
                  <span>Couples in {targetMunicipality.name}</span>
                </h2>
                <span className="font-mono-tabular text-[11px] text-slate-500">
                  {municipalityCouples.length} total
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={viewerCoupleSearch}
                  onChange={(e) => setViewerCoupleSearch(e.target.value)}
                  placeholder="Search groom, bride, or reg no..."
                  className="w-full pl-8 pr-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={viewerOnlyIssued}
                  onChange={(e) => setViewerOnlyIssued(e.target.checked)}
                  className="accent-slate-900"
                />
                <span>Only show couples with issued certificates</span>
              </label>
            </div>

            <div className="max-h-[620px] overflow-y-auto divide-y divide-slate-100">
              {(() => {
                const q = viewerCoupleSearch.trim().toLowerCase();
                const filtered = municipalityCouples.filter((cp) => {
                  const hasPmo = Boolean(
                    cp.orientationCertificate && !cp.orientationCertificate.revokedAt
                  );
                  const hasPmc = Boolean(
                    cp.counselingCertificate && !cp.counselingCertificate.revokedAt
                  );
                  const hasLegacy = Boolean(cp.certificate && !cp.certificate.revokedAt);
                  if (viewerOnlyIssued && !hasPmo && !hasPmc && !hasLegacy) return false;
                  if (!q) return true;
                  return (
                    cp.groomLabel.toLowerCase().includes(q) ||
                    cp.brideLabel.toLowerCase().includes(q) ||
                    cp.registrationNo.toLowerCase().includes(q)
                  );
                });

                if (filtered.length === 0) {
                  return (
                    <div className="py-10 px-4 text-center text-xs text-slate-500 space-y-1">
                      <p className="font-semibold text-slate-700">No couples found</p>
                      <p>
                        {municipalityCouples.length === 0
                          ? `Municipality of ${targetMunicipality.name} has no registered couples yet. The canvas shows its current template preview.`
                          : 'Try clearing the search or filter above.'}
                      </p>
                    </div>
                  );
                }

                return filtered.map((cp) => {
                  const selected = previewCouple?.id === cp.id;
                  const pmo =
                    cp.orientationCertificate && !cp.orientationCertificate.revokedAt
                      ? cp.orientationCertificate
                      : cp.certificate &&
                        cp.certificate.certificateType !== 'counseling' &&
                        !cp.certificate.revokedAt
                      ? cp.certificate
                      : null;
                  const pmc =
                    cp.counselingCertificate && !cp.counselingCertificate.revokedAt
                      ? cp.counselingCertificate
                      : cp.certificate &&
                        cp.certificate.certificateType === 'counseling' &&
                        !cp.certificate.revokedAt
                      ? cp.certificate
                      : null;

                  return (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() => setViewerCoupleId(cp.id)}
                      className={`w-full text-left px-4 py-3 transition cursor-pointer ${
                        selected
                          ? 'bg-sky-50 text-sky-950'
                          : 'bg-white hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <p className="font-bold text-slate-900 truncate">
                        {cp.groomLabel} &amp; {cp.brideLabel}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
                        {cp.registrationNo} · {cp.status}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[10.5px]">
                        <span
                          className={
                            pmo ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                          }
                        >
                          PMO: {pmo ? pmo.controlNumber : 'Not issued'}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span
                          className={
                            pmc ? 'text-sky-700 font-semibold' : 'text-slate-400'
                          }
                        >
                          PMC: {pmc ? pmc.controlNumber : 'Not issued'}
                        </span>
                      </div>
                    </button>
                  );
                });
              })()}
            </div>
          </div>
        )}

        {canDesignCertificate && (
          <div className="no-print lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
            {/* 3-Tab Inspector Navigation */}
            <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/80">
              <button
                type="button"
                onClick={() => setInspectorTab('page')}
                className={`py-2.5 px-2 font-semibold flex items-center justify-center gap-1.5 border-b-2 transition cursor-pointer whitespace-nowrap ${
                  inspectorTab === 'page'
                    ? 'border-slate-900 text-slate-900 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Page &amp; Style</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('boxes')}
                className={`py-2.5 px-2 font-semibold flex items-center justify-center gap-1.5 border-b-2 transition cursor-pointer whitespace-nowrap ${
                  inspectorTab === 'boxes'
                    ? 'border-slate-900 text-slate-900 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Boxes &amp; Text</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('counselors')}
                className={`py-2.5 px-2 font-semibold flex items-center justify-center gap-1.5 border-b-2 transition cursor-pointer whitespace-nowrap ${
                  inspectorTab === 'counselors'
                    ? 'border-slate-900 text-slate-900 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Counselors</span>
                <span
                  className={`font-mono-tabular text-[10px] font-bold ${
                    meetsCounselorMinimum ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {accreditedCounselorCount}/{minCounselorsRequired}
                </span>
              </button>
            </div>

            <div className="p-4 space-y-5 max-h-[78vh] overflow-y-auto">
              {/* TAB 1: PAGE SIZE, ORIENTATION, BACKGROUND & SEAL */}
              {inspectorTab === 'page' && (
                <>
                  {/* Paper Size & Orientation */}
                  <div className="space-y-3 pb-4 border-b border-slate-200">
                    <h2 className="text-sm font-bold text-slate-900">Paper Size &amp; Orientation</h2>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Physical Paper Size
                      </label>
                      <select
                        value={workingLayout.paperSize}
                        onChange={(e) =>
                          mutateLayout((prev) => ({
                            ...prev,
                            paperSize: e.target.value as CertificatePaperSize,
                          }))
                        }
                        className="w-full p-2 border border-slate-300 rounded-lg bg-white font-medium"
                      >
                        {PAPER_SIZE_LIST.map((spec) => (
                          <option key={spec.id} value={spec.id}>
                            {spec.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Page Orientation
                      </label>
                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                        {(['landscape', 'portrait'] as CertificateOrientation[]).map((orient) => (
                          <button
                            key={orient}
                            type="button"
                            onClick={() =>
                              mutateLayout((prev) => ({
                                ...prev,
                                orientation: orient,
                              }))
                            }
                            className={`py-2 px-3 rounded-md font-semibold capitalize cursor-pointer transition ${
                              workingLayout.orientation === orient
                                ? 'bg-slate-900 text-white shadow-2xs'
                                : 'text-slate-700 hover:text-slate-900'
                            }`}
                          >
                            {orient}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Custom Background Image (Pre-printed paper / Parchment) */}
                  <div className="space-y-3 pb-4 border-b border-slate-200">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-900">
                        Custom Background Image
                      </h2>
                      <span className="text-[11px] text-slate-500">Optional</span>
                    </div>

                    <input
                      ref={bgFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleBackgroundUpload}
                      className="hidden"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={bgUploading}
                        onClick={() => bgFileInputRef.current?.click()}
                        className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>
                          {bgUploading
                            ? 'Processing...'
                            : workingLayout.backgroundImageUrl
                            ? 'Replace Background'
                            : 'Upload Background'}
                        </span>
                      </button>

                      {workingLayout.backgroundImageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            mutateLayout((prev) => ({
                              ...prev,
                              backgroundImageUrl: undefined,
                            }))
                          }
                          className="px-2.5 py-2 border border-slate-200 hover:text-rose-600 rounded-lg cursor-pointer inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    {workingLayout.backgroundImageUrl && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] text-slate-600">
                          <span>Background Opacity</span>
                          <span className="font-mono-tabular font-semibold">
                            {Math.round((workingLayout.backgroundOpacity ?? 1) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          value={Math.round((workingLayout.backgroundOpacity ?? 1) * 100)}
                          onChange={(e) =>
                            mutateLayout(
                              (prev) => ({
                                ...prev,
                                backgroundOpacity: Number(e.target.value) / 100,
                              }),
                              false
                            )
                          }
                          className="w-full accent-slate-900 cursor-pointer"
                        />
                      </div>
                    )}

                    <p className="text-[11px] text-slate-500">
                      Upload a scanned LGU parchment border or custom artwork, or turn off the built-in border below if printing onto pre-printed paper stock.
                    </p>
                  </div>

                  {/* Border, Accent & Visibility */}
                  <div className="space-y-3 pb-4 border-b border-slate-200">
                    <h2 className="text-sm font-bold text-slate-900">Frame &amp; Elements</h2>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Border Style
                        </label>
                        <select
                          value={workingLayout.borderStyle}
                          disabled={!workingLayout.showBorder}
                          onChange={(e) =>
                            mutateLayout((prev) => ({
                              ...prev,
                              borderStyle: e.target.value as CertificateBorderStyle,
                            }))
                          }
                          className="w-full p-2 border border-slate-300 rounded-lg bg-white disabled:opacity-45"
                        >
                          {BORDER_OPTIONS.map((b) => (
                            <option key={b.value} value={b.value}>
                              {b.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Accent Color
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={workingLayout.accentColor}
                            onChange={(e) =>
                              mutateLayout((prev) => ({
                                ...prev,
                                accentColor: e.target.value,
                              }))
                            }
                            className="h-9 w-11 rounded border border-slate-300 cursor-pointer"
                          />
                          <span className="font-mono-tabular text-slate-600">
                            {workingLayout.accentColor}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 pt-1">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={workingLayout.showBorder}
                          onChange={(e) =>
                            mutateLayout((prev) => ({
                              ...prev,
                              showBorder: e.target.checked,
                            }))
                          }
                          className="accent-slate-900"
                        />
                        <span>Show Built-in Certificate Border</span>
                      </label>
                      <div className="flex items-start gap-2 pt-1 text-[11px] text-slate-600">
                        <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                        <span>
                          i-UPOD logo, verification QR code, control number, and validity footer are permanently locked and auto-fit to paper size &amp; orientation.
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Municipal & Partner Logos (Up to 3) + Translucent Background Logo */}
                  <div className="space-y-3 pb-4 border-b border-slate-200">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          Certificate Logos (Up to 3)
                        </h2>
                        <p className="text-[11px] text-slate-500">
                          Upload up to 3 seals/logos. Place them on the certificate or set any logo as a translucent background watermark.
                        </p>
                      </div>
                      <span className="font-mono-tabular text-[11px] font-semibold text-slate-500 shrink-0">
                        {resolvedLogoUrls.filter(Boolean).length}/3
                      </span>
                    </div>

                    <input
                      ref={logoFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />

                    <div className="space-y-2">
                      {(
                        [
                          { slot: 1 as const, title: 'Logo 1 · Primary Municipal Seal' },
                          { slot: 2 as const, title: 'Logo 2 · Secondary / Partner Seal' },
                          { slot: 3 as const, title: 'Logo 3 · Third / Office Seal' },
                        ]
                      ).map(({ slot, title }) => {
                        const url = resolvedLogoUrls[slot - 1];
                        const hasLogo = Boolean(url && isSafeImageUrl(url));
                        const isUploading = logoSavingSlot === slot;
                        const sealBlock = findSealBlockForSlot(workingLayout.blocks, slot);
                        const isOnCanvas = Boolean(sealBlock && sealBlock.visible);
                        const isBgWatermark =
                          workingLayout.showLogoWatermark &&
                          (workingLayout.watermarkLogoSlot || 1) === slot;

                        return (
                          <div
                            key={slot}
                            className={`p-2.5 rounded-lg border transition ${
                              isBgWatermark
                                ? 'border-sky-300 bg-sky-50/40'
                                : 'border-slate-200 bg-slate-50/50'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <div className="w-12 h-12 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                                {hasLogo ? (
                                  <img
                                    src={url}
                                    alt={title}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-contain p-1"
                                  />
                                ) : (
                                  <Award className="w-5 h-5 text-slate-300" />
                                )}
                              </div>

                              <div className="min-w-0 flex-1 space-y-1.5">
                                <p className="text-[11px] font-bold text-slate-800 truncate">
                                  {title}
                                </p>

                                <div className="flex flex-wrap items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={logoSavingSlot !== null}
                                    onClick={() => triggerLogoUploadForSlot(slot)}
                                    className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white text-[10.5px] font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <Upload className="w-3 h-3" />
                                    <span>
                                      {isUploading
                                        ? 'Uploading...'
                                        : hasLogo
                                        ? 'Replace'
                                        : 'Upload'}
                                    </span>
                                  </button>

                                  {hasLogo && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleToggleSealOnCanvas(slot)}
                                        className={`px-2 py-1 text-[10.5px] font-semibold rounded-md border cursor-pointer whitespace-nowrap transition ${
                                          isOnCanvas
                                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'
                                        }`}
                                        title="Toggle movable logo box on certificate"
                                      >
                                        {isOnCanvas ? 'On Cert' : '+ On Cert'}
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleToggleTranslucentBgLogo(slot)}
                                        className={`px-2 py-1 text-[10.5px] font-semibold rounded-md border cursor-pointer whitespace-nowrap transition ${
                                          isBgWatermark
                                            ? 'bg-sky-700 border-sky-700 text-white'
                                            : 'bg-white border-slate-200 text-slate-700 hover:border-sky-400'
                                        }`}
                                        title="Use as translucent center background logo"
                                      >
                                        {isBgWatermark ? 'Translucent BG ✓' : 'Translucent BG'}
                                      </button>

                                      <button
                                        type="button"
                                        disabled={logoSavingSlot !== null}
                                        onClick={() => handleRemoveLogoSlot(slot)}
                                        className="p-1 border border-slate-200 bg-white hover:text-rose-600 rounded-md cursor-pointer"
                                        title={`Remove Logo ${slot}`}
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Translucent Background Logo Controls */}
                    <div className="pt-2 space-y-2.5 border-t border-slate-100">
                      <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={workingLayout.showLogoWatermark}
                          onChange={(e) =>
                            mutateLayout((prev) => ({
                              ...prev,
                              showLogoWatermark: e.target.checked,
                              watermarkLogoSlot: prev.watermarkLogoSlot || 1,
                              watermarkOpacity: prev.watermarkOpacity ?? 0.08,
                              watermarkScale: prev.watermarkScale ?? 38,
                            }))
                          }
                          className="accent-slate-900"
                        />
                        <span>Show Translucent Background Logo</span>
                      </label>

                      {workingLayout.showLogoWatermark && (
                        <div className="space-y-2.5 pl-1">
                          <div className="space-y-1">
                            <span className="block text-[11px] font-semibold text-slate-600">
                              Background Logo Source
                            </span>
                            <div className="grid grid-cols-3 gap-1.5">
                              {([1, 2, 3] as const).map((slot) => {
                                const hasLogo = Boolean(resolvedLogoUrls[slot - 1]);
                                const active = (workingLayout.watermarkLogoSlot || 1) === slot;
                                return (
                                  <button
                                    key={slot}
                                    type="button"
                                    onClick={() =>
                                      mutateLayout((prev) => ({
                                        ...prev,
                                        watermarkLogoSlot: slot,
                                      }))
                                    }
                                    className={`py-1.5 px-2 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition ${
                                      active
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : hasLogo
                                        ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                        : 'bg-slate-50 text-slate-400 border-slate-200'
                                    }`}
                                  >
                                    Logo {slot}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-slate-600">
                              <span>Background Translucency (Opacity)</span>
                              <span className="font-mono-tabular font-semibold text-slate-900">
                                {Math.round((workingLayout.watermarkOpacity ?? 0.08) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={4}
                              max={45}
                              value={Math.round((workingLayout.watermarkOpacity ?? 0.08) * 100)}
                              onChange={(e) =>
                                mutateLayout(
                                  (prev) => ({
                                    ...prev,
                                    watermarkOpacity: Number(e.target.value) / 100,
                                  }),
                                  false
                                )
                              }
                              className="w-full accent-slate-900 cursor-pointer"
                            />
                          </div>

                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-slate-600">
                              <span>Background Logo Size</span>
                              <span className="font-mono-tabular font-semibold text-slate-900">
                                {Math.round(workingLayout.watermarkScale ?? 38)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={20}
                              max={75}
                              value={Math.round(workingLayout.watermarkScale ?? 38)}
                              onChange={(e) =>
                                mutateLayout(
                                  (prev) => ({
                                    ...prev,
                                    watermarkScale: Number(e.target.value),
                                  }),
                                  false
                                )
                              }
                              className="w-full accent-slate-900 cursor-pointer"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Validity Policy */}
                  <div className="space-y-2.5 pb-4 border-b border-slate-200">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-900">Certificate Validity</h2>
                      <span className="font-mono-tabular text-[11px] text-slate-500">
                        {normalizeValidityDays(design.validityDays) === 0
                          ? 'No expiry'
                          : `${normalizeValidityDays(design.validityDays)} days`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={3650}
                        value={normalizeValidityDays(design.validityDays)}
                        onChange={(e) => {
                          const parsed = parseInt(e.target.value, 10);
                          setDesign((d) => ({
                            ...d,
                            validityDays:
                              Number.isFinite(parsed) && parsed >= 0
                                ? Math.min(3650, parsed)
                                : 0,
                          }));
                          setHasUnsavedLayoutChanges(true);
                        }}
                        className="w-24 p-2 border border-slate-300 rounded-lg font-mono-tabular bg-white"
                      />
                      <div className="flex flex-wrap gap-1">
                        {VALIDITY_PRESETS.map((preset) => {
                          const active = normalizeValidityDays(design.validityDays) === preset.days;
                          return (
                            <button
                              key={preset.days}
                              type="button"
                              onClick={() => {
                                setDesign((d) => ({ ...d, validityDays: preset.days }));
                                setHasUnsavedLayoutChanges(true);
                              }}
                              className={`px-2 py-1.5 rounded-md border text-[11px] font-semibold cursor-pointer ${
                                active
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Template Actions */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={handleCopyLayoutToOtherTrack}
                      disabled={designSaving}
                      className="w-full px-3 py-2 border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>
                        Copy Layout to{' '}
                        {activeCertType === 'orientation' ? 'Counseling (PMC)' : 'Orientation (PMO)'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetToDefaultLayout}
                      className="w-full px-3 py-2 border border-slate-200 hover:bg-slate-50 text-slate-600 font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset to Standard Layout</span>
                    </button>
                  </div>
                </>
              )}

              {/* TAB 2: MOVABLE BOXES, TEXT EDITOR & DIMENSIONS */}
              {inspectorTab === 'boxes' && (
                <>
                  {/* Selected Box Inspector */}
                  {selectedBlock ? (
                    <div className="space-y-3.5 pb-4 border-b border-slate-200">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-sm font-bold text-slate-900 truncate">
                          {selectedBlock.label}
                        </h2>
                        <button
                          type="button"
                          onClick={() => setSelectedBlockId(null)}
                          className="text-[11px] font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Done
                        </button>
                      </div>

                      {/* Position & Dimensions (% of physical sheet) */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-700">
                            Position &amp; Box Size (%)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateBlock(
                                selectedBlock.id,
                                { x: Math.round((50 - selectedBlock.width / 2) * 10) / 10 },
                                true
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:text-sky-900 cursor-pointer"
                          >
                            <AlignHorizontalJustifyCenter className="w-3.5 h-3.5" />
                            <span>Center H</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5">
                          {(
                            [
                              ['x', 'Left X'],
                              ['y', 'Top Y'],
                              ['width', 'Width'],
                              ['height', 'Height'],
                            ] as const
                          ).map(([key, label]) => (
                            <div key={key}>
                              <label className="block text-[10px] text-slate-500 mb-0.5">
                                {label}
                              </label>
                              <input
                                type="number"
                                step={0.5}
                                min={key === 'width' ? 8 : key === 'height' ? 4 : 0}
                                max={100}
                                value={selectedBlock[key]}
                                onChange={(e) => {
                                  const num = parseFloat(e.target.value);
                                  if (Number.isFinite(num)) {
                                    handleUpdateBlock(selectedBlock.id, { [key]: num }, true);
                                  }
                                }}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded-md font-mono-tabular text-xs bg-white"
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Text Content & Merge Field Inserter (for Text Blocks) */}
                      {selectedBlock.kind === 'text' && (
                        <div className="space-y-2.5">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">
                              Box Label
                            </label>
                            <input
                              type="text"
                              value={selectedBlock.label}
                              onChange={(e) =>
                                handleUpdateBlock(
                                  selectedBlock.id,
                                  { label: e.target.value },
                                  false
                                )
                              }
                              className="w-full p-2 border border-slate-300 rounded-lg bg-white"
                            />
                          </div>

                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">
                              Text Content
                            </label>
                            <textarea
                              ref={textEditorRef}
                              rows={4}
                              value={selectedBlock.content || ''}
                              onChange={(e) =>
                                handleUpdateBlock(
                                  selectedBlock.id,
                                  { content: e.target.value },
                                  false
                                )
                              }
                              onBlur={() =>
                                handleUpdateBlock(
                                  selectedBlock.id,
                                  { content: selectedBlock.content || '' },
                                  true
                                )
                              }
                              className="w-full p-2 border border-slate-300 rounded-lg bg-white leading-relaxed"
                              placeholder="Type certificate text or insert auto-fill fields below..."
                            />
                          </div>

                          {/* One-Click Merge Fields */}
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold text-slate-600">
                              Insert Auto-Fill Field (click to insert at cursor):
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {CERTIFICATE_MERGE_TOKENS.map((item) => (
                                <button
                                  key={item.token}
                                  type="button"
                                  onClick={() => handleInsertMergeToken(item.token)}
                                  className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-[10px] font-medium text-slate-700 cursor-pointer"
                                  title={`Insert ${item.token}`}
                                >
                                  + {item.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Contracting Parties Block Toggles */}
                      {selectedBlock.kind === 'parties' && (
                        <div className="space-y-2 py-2 border-y border-slate-200">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedBlock.showAgeAndAddress !== false}
                              onChange={(e) =>
                                handleUpdateBlock(
                                  selectedBlock.id,
                                  { showAgeAndAddress: e.target.checked },
                                  true
                                )
                              }
                              className="accent-slate-900"
                            />
                            <span>Show Auto-Computed Age &amp; Full Address</span>
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedBlock.showDividerLines !== false}
                              onChange={(e) =>
                                handleUpdateBlock(
                                  selectedBlock.id,
                                  { showDividerLines: e.target.checked },
                                  true
                                )
                              }
                              className="accent-slate-900"
                            />
                            <span>Show Top &amp; Bottom Divider Lines</span>
                          </label>
                        </div>
                      )}

                      {/* Counselors Block Toggles */}
                      {selectedBlock.kind === 'counselors' && (
                        <div className="space-y-2 py-2 border-y border-slate-200">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedBlock.showAccreditation !== false}
                              onChange={(e) =>
                                handleUpdateBlock(
                                  selectedBlock.id,
                                  { showAccreditation: e.target.checked },
                                  true
                                )
                              }
                              className="accent-slate-900"
                            />
                            <span>Print Counselor Accreditation Number</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setInspectorTab('counselors')}
                            className="w-full py-1.5 px-3 border border-slate-300 rounded-lg hover:bg-slate-50 font-semibold text-slate-800 cursor-pointer"
                          >
                            Pick / Reorder Signing Counselors ({selectedSignatories.length})
                          </button>
                        </div>
                      )}

                      {/* Seal / Logo Box Controls (Slot, Translucency & Background Layer) */}
                      {selectedBlock.kind === 'seal' && (
                        <div className="space-y-3 py-2.5 border-y border-slate-200">
                          <div className="space-y-1">
                            <span className="block font-semibold text-slate-700">
                              Logo Slot Displayed
                            </span>
                            <div className="grid grid-cols-3 gap-1.5">
                              {([1, 2, 3] as const).map((slot) => {
                                const active = (selectedBlock.logoSlot || 1) === slot;
                                const hasLogo = Boolean(resolvedLogoUrls[slot - 1]);
                                return (
                                  <button
                                    key={slot}
                                    type="button"
                                    onClick={() =>
                                      handleUpdateBlock(
                                        selectedBlock.id,
                                        {
                                          logoSlot: slot,
                                          label:
                                            slot === 1
                                              ? 'Logo 1 · Municipal Seal'
                                              : slot === 2
                                              ? 'Logo 2 · Secondary Seal'
                                              : 'Logo 3 · Third Seal',
                                        },
                                        true
                                      )
                                    }
                                    className={`py-1.5 px-2 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition ${
                                      active
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : hasLogo
                                        ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                        : 'bg-slate-50 text-slate-400 border-slate-200'
                                    }`}
                                  >
                                    Logo {slot}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-slate-700">
                                Logo Opacity / Translucency
                              </span>
                              <span className="font-mono-tabular font-semibold text-slate-900">
                                {Math.round((selectedBlock.opacity ?? 1) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={5}
                              max={100}
                              value={Math.round((selectedBlock.opacity ?? 1) * 100)}
                              onChange={(e) =>
                                handleUpdateBlock(
                                  selectedBlock.id,
                                  { opacity: Number(e.target.value) / 100 },
                                  false
                                )
                              }
                              className="w-full accent-slate-900 cursor-pointer"
                            />
                            <div className="flex items-center gap-1.5 pt-0.5">
                              {[
                                { label: '10% Faint', val: 0.1 },
                                { label: '20% Soft', val: 0.2 },
                                { label: '100% Solid', val: 1 },
                              ].map((preset) => (
                                <button
                                  key={preset.val}
                                  type="button"
                                  onClick={() =>
                                    handleUpdateBlock(
                                      selectedBlock.id,
                                      {
                                        opacity: preset.val,
                                        isBackgroundLayer: preset.val < 0.5,
                                      },
                                      true
                                    )
                                  }
                                  className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer"
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <label className="flex items-center gap-2 cursor-pointer text-[11px] font-medium text-slate-700">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedBlock.isBackgroundLayer)}
                              onChange={(e) => {
                                const asBg = e.target.checked;
                                handleUpdateBlock(
                                  selectedBlock.id,
                                  {
                                    isBackgroundLayer: asBg,
                                    opacity: asBg
                                      ? (selectedBlock.opacity ?? 1) >= 0.8
                                        ? 0.15
                                        : selectedBlock.opacity
                                      : 1,
                                  },
                                  true
                                );
                              }}
                              className="accent-slate-900"
                            />
                            <span>Send behind text as translucent background logo</span>
                          </label>
                        </div>
                      )}

                      {/* Typography Controls (for text, parties, counselors, qr_footer) */}
                      {selectedBlock.kind !== 'seal' && (
                        <div className="space-y-2.5 pt-1">
                          <p className="font-semibold text-slate-700">Typography &amp; Alignment</p>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-0.5">
                                Font Style
                              </label>
                              <select
                                value={selectedBlock.fontFamily || 'sans'}
                                onChange={(e) =>
                                  handleUpdateBlock(
                                    selectedBlock.id,
                                    { fontFamily: e.target.value as CertificateFontFamily },
                                    true
                                  )
                                }
                                className="w-full p-1.5 border border-slate-300 rounded-md bg-white"
                              >
                                <option value="serif">Playfair Serif</option>
                                <option value="sans">Clean Sans</option>
                                <option value="mono">Monospace</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-0.5">
                                Size (pt)
                              </label>
                              <input
                                type="number"
                                min={6}
                                max={64}
                                step={0.5}
                                value={selectedBlock.fontSizePt || 11}
                                onChange={(e) => {
                                  const v = parseFloat(e.target.value);
                                  if (Number.isFinite(v) && v >= 6 && v <= 64) {
                                    handleUpdateBlock(selectedBlock.id, { fontSizePt: v }, true);
                                  }
                                }}
                                className="w-full p-1.5 border border-slate-300 rounded-md font-mono-tabular bg-white"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-500 mb-0.5">
                                Weight
                              </label>
                              <select
                                value={selectedBlock.fontWeight || 'normal'}
                                onChange={(e) =>
                                  handleUpdateBlock(
                                    selectedBlock.id,
                                    {
                                      fontWeight: e.target.value as CertificateCanvasBlock['fontWeight'],
                                    },
                                    true
                                  )
                                }
                                className="w-full p-1.5 border border-slate-300 rounded-md bg-white"
                              >
                                <option value="normal">Regular</option>
                                <option value="medium">Medium</option>
                                <option value="semibold">SemiBold</option>
                                <option value="bold">Bold</option>
                              </select>
                            </div>

                            <div>
                              <label className="block text-[10px] text-slate-500 mb-0.5">
                                Text Color
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="color"
                                  value={selectedBlock.color || '#0f172a'}
                                  onChange={(e) =>
                                    handleUpdateBlock(
                                      selectedBlock.id,
                                      { color: e.target.value },
                                      true
                                    )
                                  }
                                  className="h-8 w-10 rounded border border-slate-300 cursor-pointer"
                                />
                                <span className="font-mono-tabular text-[11px] text-slate-600">
                                  {selectedBlock.color || '#0f172a'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex items-center border border-slate-200 rounded-md overflow-hidden bg-slate-50">
                              {(
                                [
                                  ['left', AlignLeft],
                                  ['center', AlignCenter],
                                  ['right', AlignRight],
                                ] as Array<[CertificateTextAlign, React.ElementType]>
                              ).map(([alignVal, Icon]) => (
                                <button
                                  key={alignVal}
                                  type="button"
                                  onClick={() =>
                                    handleUpdateBlock(selectedBlock.id, { align: alignVal }, true)
                                  }
                                  className={`px-2.5 py-1.5 cursor-pointer ${
                                    (selectedBlock.align || 'center') === alignVal
                                      ? 'bg-slate-900 text-white'
                                      : 'text-slate-700 hover:bg-slate-200/70'
                                  }`}
                                  title={`Align ${alignVal}`}
                                >
                                  <Icon className="w-3.5 h-3.5" />
                                </button>
                              ))}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateBlock(
                                    selectedBlock.id,
                                    { italic: !selectedBlock.italic },
                                    true
                                  )
                                }
                                className={`px-2.5 py-1.5 rounded-md border font-serif italic cursor-pointer ${
                                  selectedBlock.italic
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-slate-50 text-slate-700 border-slate-200'
                                }`}
                                title="Toggle Italic"
                              >
                                I
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateBlock(
                                    selectedBlock.id,
                                    { uppercase: !selectedBlock.uppercase },
                                    true
                                  )
                                }
                                className={`px-2 py-1.5 rounded-md border font-semibold text-[11px] cursor-pointer ${
                                  selectedBlock.uppercase
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-slate-50 text-slate-700 border-slate-200'
                                }`}
                                title="Toggle UPPERCASE"
                              >
                                AA
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-600">
                      Click any box on the certificate canvas (or pick a layer below) to drag, resize, or edit its wording and font style.
                    </div>
                  )}

                  {/* All Certificate Layers / Boxes List */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">Certificate Boxes</h3>
                      <button
                        type="button"
                        onClick={handleAddCustomTextBox}
                        className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Text Box</span>
                      </button>
                    </div>

                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                      {workingLayout.blocks
                        .filter((b) => b.kind !== 'qr_footer')
                        .map((block) => {
                          const isSel = selectedBlockId === block.id;
                          const isCustom = block.id.startsWith('custom_');
                          return (
                            <div
                              key={block.id}
                              className={`flex items-center justify-between gap-2 px-3 py-2 cursor-pointer transition ${
                                isSel ? 'bg-sky-50 text-sky-950' : 'bg-white hover:bg-slate-50'
                              }`}
                              onClick={() => setSelectedBlockId(block.id)}
                            >
                              <div className="min-w-0">
                                <p
                                  className={`font-semibold truncate ${
                                    !block.visible ? 'line-through text-slate-400' : 'text-slate-900'
                                  }`}
                                >
                                  {block.label}
                                </p>
                                <p className="text-[10px] font-mono-tabular text-slate-500">
                                  X {Math.round(block.x)}% · Y {Math.round(block.y)}% ·{' '}
                                  {Math.round(block.width)}×{Math.round(block.height)}%
                                </p>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleUpdateBlock(block.id, { visible: !block.visible }, true);
                                  }}
                                  className="p-1.5 rounded hover:bg-slate-200/70 text-slate-600 cursor-pointer"
                                  title={block.visible ? 'Hide box' : 'Show box'}
                                >
                                  {block.visible ? (
                                    <Eye className="w-3.5 h-3.5" />
                                  ) : (
                                    <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                                  )}
                                </button>
                                {isCustom && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteBlock(block.id);
                                    }}
                                    className="p-1.5 rounded hover:bg-rose-100 text-rose-600 cursor-pointer"
                                    title="Delete custom text box"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}

                      {/* Permanently Locked Footer Row */}
                      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50/90 text-slate-600">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 truncate">
                            i-UPOD Logo, QR Code &amp; Validity Footer
                          </p>
                          <p className="text-[10px] text-slate-500">
                            Locked · Auto-adjusts to paper size &amp; orientation
                          </p>
                        </div>
                        <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* TAB 3: COUPLE AUTO-COMPUTED AGE/ADDRESS & ACCREDITED COUNSELORS */}
              {inspectorTab === 'counselors' && (
                <>
                  {/* Auto-Computed Couple Age & Address Preview */}
                  <div className="space-y-2.5 pb-4 border-b border-slate-200">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-bold text-slate-900">
                        Auto-Computed Couple Details
                      </h2>
                      <span className="text-[10px] text-slate-500">
                        As of {resolvedCoupleData.ageReferenceDateLabel}
                      </span>
                    </div>

                    <div className="space-y-2 text-[11px]">
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-0.5">
                        <p className="font-bold text-slate-900">
                          Groom: {resolvedCoupleData.groomName}
                        </p>
                        <p className="text-slate-600">
                          Age:{' '}
                          <strong className="font-mono-tabular text-slate-900">
                            {resolvedCoupleData.groomAgeText}
                          </strong>
                          {resolvedCoupleData.groomBirthDate
                            ? ` (DOB ${resolvedCoupleData.groomBirthDate})`
                            : ''}
                        </p>
                        <p className="text-slate-600">
                          Address:{' '}
                          <span className="text-slate-900">
                            {resolvedCoupleData.groomAddress || 'Not yet encoded in Part 1'}
                          </span>
                        </p>
                      </div>

                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-0.5">
                        <p className="font-bold text-slate-900">
                          Bride: {resolvedCoupleData.brideName}
                        </p>
                        <p className="text-slate-600">
                          Age:{' '}
                          <strong className="font-mono-tabular text-slate-900">
                            {resolvedCoupleData.brideAgeText}
                          </strong>
                          {resolvedCoupleData.brideBirthDate
                            ? ` (DOB ${resolvedCoupleData.brideBirthDate})`
                            : ''}
                        </p>
                        <p className="text-slate-600">
                          Address:{' '}
                          <span className="text-slate-900">
                            {resolvedCoupleData.brideAddress || 'Not yet encoded in Part 1'}
                          </span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Selected Signing Counselors */}
                  <div className="space-y-2.5 pb-4 border-b border-slate-200">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          Signing Counselors ({accreditedCounselorCount}/{minCounselorsRequired}{' '}
                          min)
                        </h2>
                        <p className="text-[11px] text-slate-500">
                          {activeCertType === 'counseling'
                            ? 'PMC requires at least 1 accredited counselor.'
                            : 'PMO requires at least 2 accredited counselors.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleAutoFillFromSession}
                        className="px-2 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-md text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer shrink-0"
                        title="Auto-fill from scheduled PMOC session"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Auto-Fill</span>
                      </button>
                    </div>

                    {selectedSignatories.length === 0 ? (
                      <div className="p-3 rounded-lg border border-dashed border-rose-300 bg-rose-50/50 text-rose-800 text-[11px]">
                        No counselors selected yet. Pick from the Partner Counselors Directory below.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {selectedSignatories.map((sig, idx) => {
                          const dirMatch = sig.counselorId
                            ? counselors.find((c) => c.id === sig.counselorId)
                            : null;
                          const accredStatus = dirMatch
                            ? evaluateAccreditationStatus(dirMatch.accreditationValidUntil)
                            : null;

                          return (
                            <div
                              key={`${sig.counselorId || sig.name}-${idx}`}
                              className="p-2.5 rounded-lg border border-slate-200 bg-white flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <p className="font-bold text-slate-900 truncate">{sig.name}</p>
                                <p className="text-[11px] text-slate-600 truncate">{sig.title}</p>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                  {sig.accreditationNumber && (
                                    <span className="font-mono-tabular text-slate-600">
                                      Accred. {sig.accreditationNumber}
                                    </span>
                                  )}
                                  {sig.isAccreditedCounselor === false && (
                                    <span className="text-slate-500">
                                      · Additional Signatory
                                    </span>
                                  )}
                                  {accredStatus?.state === 'expired' && (
                                    <span className="font-bold text-rose-700">
                                      · Accreditation Expired
                                    </span>
                                  )}
                                  {accredStatus?.state === 'expiring_soon' && (
                                    <span className="font-semibold text-amber-700">
                                      · {accredStatus.detail}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveSignatory(idx, -1)}
                                  className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                                  title="Move left / up"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === selectedSignatories.length - 1}
                                  onClick={() => handleMoveSignatory(idx, 1)}
                                  className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                                  title="Move right / down"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSignatory(idx)}
                                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  title="Remove from certificate"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Partner Counselors Directory Picker */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-slate-900">
                        Add from Partner Counselors Directory
                      </h3>
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showAllLguCounselors}
                          onChange={(e) => setShowAllLguCounselors(e.target.checked)}
                          className="accent-slate-900"
                        />
                        <span>All Iloilo LGUs</span>
                      </label>
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={counselorSearch}
                        onChange={(e) => setCounselorSearch(e.target.value)}
                        placeholder="Search counselor name or accreditation no..."
                        className="w-full pl-8 pr-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                      />
                    </div>

                    <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {availableDirectoryCounselors.length === 0 ? (
                        <p className="p-3 text-[11px] text-slate-500 text-center">
                          No additional active counselors found in this list.
                        </p>
                      ) : (
                        availableDirectoryCounselors.map((c) => {
                          const status = evaluateAccreditationStatus(c.accreditationValidUntil);
                          return (
                            <div
                              key={c.id}
                              className="px-2.5 py-2 flex items-center justify-between gap-2 hover:bg-slate-50"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 truncate">{c.name}</p>
                                <p className="text-[10px] text-slate-500 truncate">
                                  {c.title}
                                  {c.accreditationNumber
                                    ? ` · Accred. ${c.accreditationNumber}`
                                    : ''}
                                  {status.state === 'expired'
                                    ? ' · Expired'
                                    : status.state === 'expiring_soon'
                                    ? ` · ${status.detail}`
                                    : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleAddCounselor(c.id)}
                                className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold rounded-md shrink-0 cursor-pointer"
                              >
                                + Add
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Optional Extra Non-Counselor Signatory (e.g., LCR / Municipal Mayor / Focal) */}
                    <div className="pt-2 border-t border-slate-200">
                      {!manualSigOpen ? (
                        <button
                          type="button"
                          onClick={() => setManualSigOpen(true)}
                          className="text-[11px] font-semibold text-sky-700 hover:text-sky-900 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Add Additional Official Signatory (e.g., LCR / Focal Person)</span>
                        </button>
                      ) : (
                        <form onSubmit={handleAddManualSignatory} className="space-y-2">
                          <p className="text-[11px] font-semibold text-slate-700">
                            Additional Signatory (does not replace required accredited counselors)
                          </p>
                          <input
                            type="text"
                            required
                            value={manualSigName}
                            onChange={(e) => setManualSigName(e.target.value)}
                            placeholder="Full Name (e.g., Hon. / Municipal Civil Registrar)"
                            className="w-full p-2 border border-slate-300 rounded-lg bg-white"
                          />
                          <input
                            type="text"
                            value={manualSigTitle}
                            onChange={(e) => setManualSigTitle(e.target.value)}
                            placeholder="Designation / Title"
                            className="w-full p-2 border border-slate-300 rounded-lg bg-white"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              className="px-3 py-1.5 bg-slate-900 text-white font-semibold rounded-lg cursor-pointer"
                            >
                              Add Signatory
                            </button>
                            <button
                              type="button"
                              onClick={() => setManualSigOpen(false)}
                              className="px-2.5 py-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Right Column: Live Certificate Canvas (Interactive for Encoder, Read-Only for Super Admin & Assistant) */}
        <div
          className={
            canDesignCertificate || isSuperAdminViewer
              ? 'lg:col-span-8'
              : 'lg:col-span-12 max-w-5xl mx-auto w-full'
          }
        >
          {isSandboxCert && (
            <div className="no-print mb-3 p-3 rounded-xl bg-amber-50 border-2 border-amber-300 text-xs text-amber-950 flex items-start gap-2.5">
              <FlaskConical className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <strong>SANDBOX CERTIFICATE MODE:</strong> Certificates issued or printed here
                carry a <code className="font-mono font-bold">SANDBOX-</code> control number, an
                automatic <strong>&ldquo;SANDBOX — NOT VALID FOR MARRIAGE LICENSE&rdquo;</strong>{' '}
                print watermark, and are blocked from verifying as valid on Live. Saved PMO &amp;
                PMC municipal templates <strong>still carry over to Live</strong>.
              </p>
            </div>
          )}

          <CertificateCanvasEditor
            layout={workingLayout}
            municipality={targetMunicipality}
            logoUrls={resolvedLogoUrls}
            coupleData={resolvedCoupleData}
            signatories={selectedSignatories}
            issuedCert={issuedCert}
            footerQrDataUrl={footerQrDataUrl}
            isSandboxCert={isSandboxCert}
            readOnly={!canDesignCertificate}
            selectedBlockId={canDesignCertificate ? selectedBlockId : null}
            onSelectBlock={canDesignCertificate ? handleSelectBlock : () => {}}
            onUpdateBlock={canDesignCertificate ? handleUpdateBlock : () => {}}
            onRequestEditBlockText={
              canDesignCertificate
                ? (id) => {
                    setSelectedBlockId(id);
                    setInspectorTab('boxes');
                  }
                : undefined
            }
          />
        </div>
      </div>
    </div>
  );
};

export const CertificateStudio: React.FC<CertificateStudioProps> = (props) => {
  const { isMunicipalAssistant, isSuperAdmin } = useIUPOD();
  const [studioMode, setStudioMode] = useState<'certificates' | 'report_format'>('certificates');

  useEffect(() => {
    if (props.selectedCoupleForCert) {
      setStudioMode('certificates');
    }
  }, [props.selectedCoupleForCert]);

  if (isMunicipalAssistant) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-1.5">
        <p className="text-sm font-bold text-slate-900">Access Restricted</p>
        <p className="text-xs text-slate-500">
          The Certificate Editor is restricted to the Municipal Encoder and cannot be accessed by Assistant Encoders.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {isSuperAdmin && (
        <div className="no-print bg-white border border-slate-200 rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2 shadow-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStudioMode('certificates')}
              className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition ${
                studioMode === 'certificates'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>PMOC Certificates</span>
            </button>
            <button
              type="button"
              onClick={() => setStudioMode('report_format')}
              className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition ${
                studioMode === 'report_format'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Consolidated Report Format Designer</span>
            </button>
          </div>
          <span className="text-[11px] text-slate-500 px-2">
            {studioMode === 'report_format'
              ? 'Super Admin Master Layout · Used by Encoders (Municipality), Supervisors (District) & Managers (Province)'
              : 'View municipal certificate templates & issued couple certificates'}
          </span>
        </div>
      )}

      {isSuperAdmin && studioMode === 'report_format' ? (
        <ReportTemplateStudio />
      ) : (
        <CertificateStudioInner {...props} />
      )}
    </div>
  );
};
