import {
  CertificateCanvasBlock,
  CertificateDesign,
  CertificateLayoutTemplate,
  CertificateOrientation,
  CertificatePaperSize,
  CertificateSignatorySnapshot,
  CertificateType,
  Counselor,
  CoupleRecord,
  FormQuestionField,
  IssuedCertificate,
  Municipality,
  PMOCSession,
  ResolvedCoupleCertificateData,
} from '../types';
export type { ResolvedCoupleCertificateData } from '../types';
import { calculateAgeOnDate, getFieldStage, hasValue } from './pmocUtils';
import {
  computeCertificateExpiryIso,
  formatVerificationDate,
  normalizeValidityDays,
} from './certificateVerification';

export interface PaperSizeSpec {
  id: CertificatePaperSize;
  label: string;
  shortLabel: string;
  /** Portrait width in millimeters */
  widthMm: number;
  /** Portrait height in millimeters */
  heightMm: number;
  dimensionsLabel: string;
}

export const PAPER_SIZE_SPECS: Record<CertificatePaperSize, PaperSizeSpec> = {
  a4: {
    id: 'a4',
    label: 'A4 (210 × 297 mm)',
    shortLabel: 'A4',
    widthMm: 210,
    heightMm: 297,
    dimensionsLabel: '210 × 297 mm',
  },
  letter: {
    id: 'letter',
    label: 'Short / Letter (8.5 × 11 in)',
    shortLabel: 'Short (Letter)',
    widthMm: 215.9,
    heightMm: 279.4,
    dimensionsLabel: '8.5 × 11 in',
  },
  folio: {
    id: 'folio',
    label: 'Long / Folio (8.5 × 13 in)',
    shortLabel: 'Long (Folio)',
    widthMm: 215.9,
    heightMm: 330.2,
    dimensionsLabel: '8.5 × 13 in',
  },
  legal: {
    id: 'legal',
    label: 'Legal (8.5 × 14 in)',
    shortLabel: 'Legal',
    widthMm: 215.9,
    heightMm: 355.6,
    dimensionsLabel: '8.5 × 14 in',
  },
  a5: {
    id: 'a5',
    label: 'Half-Sheet / A5 (148 × 210 mm)',
    shortLabel: 'Half-Sheet (A5)',
    widthMm: 148,
    heightMm: 210,
    dimensionsLabel: '148 × 210 mm',
  },
};

export const PAPER_SIZE_LIST: PaperSizeSpec[] = [
  PAPER_SIZE_SPECS.a4,
  PAPER_SIZE_SPECS.letter,
  PAPER_SIZE_SPECS.folio,
  PAPER_SIZE_SPECS.legal,
  PAPER_SIZE_SPECS.a5,
];

export function getPaperDimensionsMm(
  paperSize: CertificatePaperSize,
  orientation: CertificateOrientation
): { widthMm: number; heightMm: number } {
  const spec = PAPER_SIZE_SPECS[paperSize] || PAPER_SIZE_SPECS.a4;
  if (orientation === 'landscape') {
    return { widthMm: spec.heightMm, heightMm: spec.widthMm };
  }
  return { widthMm: spec.widthMm, heightMm: spec.heightMm };
}

/**
 * Logical reference pixel dimensions at 96 DPI (1 inch = 25.4 mm -> 3.779527559 px/mm)
 * so font sizes in `pt` scale uniformly on screen and match printed paper 1:1.
 */
export function getLogicalCanvasPx(
  paperSize: CertificatePaperSize,
  orientation: CertificateOrientation
): { widthPx: number; heightPx: number } {
  const { widthMm, heightMm } = getPaperDimensionsMm(paperSize, orientation);
  const pxPerMm = 96 / 25.4;
  return {
    widthPx: Math.round(widthMm * pxPerMm),
    heightPx: Math.round(heightMm * pxPerMm),
  };
}

/**
 * Computes auto-adjusted, paper-proportional placement & sizing for the
 * permanently locked i-UPOD logo + QR + Validity footer so it adapts cleanly
 * to any selected paper size (A4, Letter, Folio, Legal, A5) and orientation.
 */
export function getLockedQrFooterMetrics(
  paperSize: CertificatePaperSize,
  orientation: CertificateOrientation,
  showBorder: boolean
): {
  bottomPx: number;
  sideInsetPx: number;
  qrPx: number;
  logoHeightPx: number;
  fontSizePt: number;
  captionPt: number;
  heightPct: number;
} {
  const isCompact = paperSize === 'a5';
  const isPortrait = orientation === 'portrait';
  const borderPad = showBorder ? (isCompact ? 22 : 28) : isCompact ? 14 : 20;

  if (isCompact && isPortrait) {
    return {
      bottomPx: borderPad,
      sideInsetPx: borderPad,
      qrPx: 42,
      logoHeightPx: 18,
      fontSizePt: 6.2,
      captionPt: 5.8,
      heightPct: 9.5,
    };
  }
  if (isCompact) {
    return {
      bottomPx: borderPad,
      sideInsetPx: borderPad,
      qrPx: 44,
      logoHeightPx: 20,
      fontSizePt: 6.6,
      captionPt: 6.2,
      heightPct: 12,
    };
  }
  if (isPortrait) {
    return {
      bottomPx: borderPad,
      sideInsetPx: borderPad,
      qrPx: 54,
      logoHeightPx: 24,
      fontSizePt: 7.4,
      captionPt: 6.8,
      heightPct: 8,
    };
  }
  return {
    bottomPx: borderPad,
    sideInsetPx: borderPad,
    qrPx: 56,
    logoHeightPx: 25,
    fontSizePt: 8,
    captionPt: 7.2,
    heightPct: 9.5,
  };
}

export interface MergeTokenOption {
  token: string;
  label: string;
  group: 'Couple' | 'Municipality' | 'Session & Certificate';
}

export const CERTIFICATE_MERGE_TOKENS: MergeTokenOption[] = [
  { token: '{{groom_name}}', label: 'Groom Full Name', group: 'Couple' },
  { token: '{{groom_age}}', label: 'Groom Age', group: 'Couple' },
  { token: '{{groom_address}}', label: 'Groom Full Address', group: 'Couple' },
  { token: '{{bride_name}}', label: 'Bride Full Name', group: 'Couple' },
  { token: '{{bride_age}}', label: 'Bride Age', group: 'Couple' },
  { token: '{{bride_address}}', label: 'Bride Full Address', group: 'Couple' },
  { token: '{{municipality}}', label: 'Municipality Name', group: 'Municipality' },
  { token: '{{municipality_title}}', label: 'Municipality Title', group: 'Municipality' },
  { token: '{{province}}', label: 'Province', group: 'Municipality' },
  { token: '{{office_line}}', label: 'Office Name', group: 'Municipality' },
  { token: '{{program_name}}', label: 'Program (PMO/PMC)', group: 'Session & Certificate' },
  { token: '{{session_date}}', label: 'Session Date', group: 'Session & Certificate' },
  { token: '{{session_venue}}', label: 'Session Venue', group: 'Session & Certificate' },
  { token: '{{issued_date}}', label: 'Date Issued', group: 'Session & Certificate' },
  { token: '{{valid_until}}', label: 'Valid Until', group: 'Session & Certificate' },
  { token: '{{control_number}}', label: 'Control No.', group: 'Session & Certificate' },
  { token: '{{counselor_names}}', label: 'Counselor Names', group: 'Session & Certificate' },
];

export function getMinimumCounselorCount(certType: CertificateType): number {
  return certType === 'counseling' ? 1 : 2;
}

export function countAccreditedCounselors(
  signatories: CertificateSignatorySnapshot[]
): number {
  return signatories.filter(
    (s) =>
      s.isAccreditedCounselor !== false &&
      Boolean(s.name?.trim())
  ).length;
}

export function createDefaultCertificateLayout(
  design: CertificateDesign,
  certType: CertificateType,
  municipalityName?: string
): CertificateLayoutTemplate {
  const isCounseling = certType === 'counseling';
  const accent = design.accentColor || '#0f294a';
  const muniTitle =
    design.municipalityTitle?.trim() ||
    (municipalityName ? `Municipality of ${municipalityName}` : 'Municipality');

  const programFull = isCounseling
    ? 'Pre-Marriage Counseling (PMC) Program'
    : 'Pre-Marriage Orientation (PMO) Program';

  const defaultBody = (design.bodyStatement || '')
    .replace(/Pre-Marriage Orientation and Counseling Program/gi, programFull)
    .trim() ||
    `This certifies that the contracting parties named below have duly completed the mandatory ${programFull} pursuant to Executive Order No. 209 (The Family Code of the Philippines) and Joint Memorandum Circular No. 1, Series of 2018.`;

  const blocks: CertificateCanvasBlock[] = [
    {
      id: 'seal',
      kind: 'seal',
      label: 'Municipal Seal / Logo',
      visible: true,
      x: 44,
      y: 4,
      width: 12,
      height: 12,
      align: 'center',
    },
    {
      id: 'header',
      kind: 'text',
      label: 'Header (Republic & Province)',
      visible: true,
      x: 14,
      y: 16.5,
      width: 72,
      height: 6,
      content: `${design.headerCountry || 'Republic of the Philippines'}\n${design.provinceLine || 'Province of Iloilo'}`,
      fontFamily: 'sans',
      fontSizePt: 10.5,
      fontWeight: 'medium',
      align: 'center',
      color: '#475569',
      lineHeight: 1.3,
    },
    {
      id: 'municipality',
      kind: 'text',
      label: 'Municipality & Office',
      visible: true,
      x: 10,
      y: 22.5,
      width: 80,
      height: 7.5,
      content: `${muniTitle}\n${design.officeLine || 'Office of the Municipal Population Officer · PMOC Team'}`,
      fontFamily: 'sans',
      fontSizePt: 12.5,
      fontWeight: 'bold',
      align: 'center',
      color: accent,
      lineHeight: 1.35,
    },
    {
      id: 'title',
      kind: 'text',
      label: 'Certificate Title',
      visible: true,
      x: 8,
      y: 30.5,
      width: 84,
      height: 8.5,
      content: design.certificateTitle || 'Certificate of Compliance',
      fontFamily: 'serif',
      fontSizePt: 27,
      fontWeight: 'bold',
      align: 'center',
      color: accent,
      lineHeight: 1.15,
    },
    {
      id: 'subtitle',
      kind: 'text',
      label: 'Program Subtitle',
      visible: true,
      x: 14,
      y: 38.5,
      width: 72,
      height: 4.5,
      content: programFull,
      fontFamily: 'sans',
      fontSizePt: 10.5,
      fontWeight: 'bold',
      uppercase: true,
      align: 'center',
      color: '#334155',
      lineHeight: 1.2,
    },
    {
      id: 'body',
      kind: 'text',
      label: 'Body Statement',
      visible: true,
      x: 10,
      y: 43.5,
      width: 80,
      height: 10.5,
      content: defaultBody,
      fontFamily: 'sans',
      fontSizePt: 10.5,
      fontWeight: 'normal',
      align: 'center',
      color: '#334155',
      lineHeight: 1.48,
    },
    {
      id: 'parties',
      kind: 'parties',
      label: 'Contracting Parties (Name, Age & Address)',
      visible: true,
      x: 8,
      y: 54.5,
      width: 84,
      height: 15.5,
      fontFamily: 'serif',
      fontSizePt: 15.5,
      fontWeight: 'bold',
      align: 'center',
      color: '#0f172a',
      lineHeight: 1.3,
      showDividerLines: true,
      showAgeAndAddress: true,
    },
    {
      id: 'legal_basis',
      kind: 'text',
      label: 'Legal Basis & Session Details',
      visible: true,
      x: 10,
      y: 70.5,
      width: 80,
      height: 6,
      content: `Given this {{issued_date}} at {{municipality_title}}, {{province}}. ${design.legalBasisText || ''}`.trim(),
      fontFamily: 'sans',
      fontSizePt: 9,
      fontWeight: 'normal',
      align: 'center',
      color: '#475569',
      lineHeight: 1.38,
    },
    {
      id: 'counselors',
      kind: 'counselors',
      label: isCounseling
        ? 'Accredited PMC Counselor(s)'
        : 'Accredited PMO Counselors (Min. 2)',
      visible: true,
      x: 6,
      y: 77,
      width: 88,
      height: 11.5,
      fontFamily: 'sans',
      fontSizePt: 9.5,
      fontWeight: 'bold',
      align: 'center',
      color: '#0f172a',
      lineHeight: 1.25,
      showAccreditation: true,
    },
    {
      id: 'qr_footer',
      kind: 'qr_footer',
      label: 'Verification QR & Control Code',
      visible: true,
      x: 5,
      y: 88.5,
      width: 90,
      height: 9,
      fontFamily: 'mono',
      fontSizePt: 8,
      fontWeight: 'normal',
      align: 'right',
      color: '#334155',
      lineHeight: 1.25,
    },
  ];

  return {
    paperSize: 'a4',
    orientation: 'landscape',
    borderStyle: design.borderStyle || 'classic_double',
    showBorder: true,
    accentColor: accent,
    backgroundOpacity: 1,
    showLogoWatermark: design.showLogoWatermark ?? true,
    showVerificationCode: true,
    blocks,
  };
}

export function getEffectiveCertificateLayout(
  design: CertificateDesign,
  certType: CertificateType,
  municipalityName?: string
): CertificateLayoutTemplate {
  const saved = certType === 'counseling' ? design.pmcLayout : design.pmoLayout;
  if (saved && Array.isArray(saved.blocks) && saved.blocks.length > 0) {
    const normalizedBlocks = saved.blocks.map((b) =>
      b.kind === 'qr_footer' ? { ...b, visible: true } : { ...b }
    );
    if (!normalizedBlocks.some((b) => b.kind === 'qr_footer')) {
      normalizedBlocks.push({
        id: 'qr_footer',
        kind: 'qr_footer',
        label: 'i-UPOD Verification QR & Validity Footer (Locked)',
        visible: true,
        x: 5,
        y: 88.5,
        width: 90,
        height: 9,
        fontFamily: 'mono',
        fontSizePt: 8,
        fontWeight: 'normal',
        align: 'right',
        color: '#334155',
        lineHeight: 1.25,
      });
    }
    return {
      ...saved,
      paperSize: saved.paperSize || 'a4',
      orientation: saved.orientation || 'landscape',
      borderStyle: saved.borderStyle || design.borderStyle || 'classic_double',
      showBorder: saved.showBorder ?? true,
      accentColor: saved.accentColor || design.accentColor || '#0f294a',
      backgroundOpacity:
        typeof saved.backgroundOpacity === 'number' ? saved.backgroundOpacity : 1,
      showLogoWatermark: saved.showLogoWatermark ?? design.showLogoWatermark ?? true,
      watermarkLogoSlot:
        saved.watermarkLogoSlot === 2 || saved.watermarkLogoSlot === 3
          ? saved.watermarkLogoSlot
          : 1,
      watermarkOpacity:
        typeof saved.watermarkOpacity === 'number'
          ? Math.max(0.04, Math.min(0.5, saved.watermarkOpacity))
          : 0.08,
      watermarkScale:
        typeof saved.watermarkScale === 'number'
          ? Math.max(20, Math.min(75, saved.watermarkScale))
          : 38,
      showVerificationCode: true,
      blocks: normalizedBlocks,
    };
  }
  return createDefaultCertificateLayout(design, certType, municipalityName);
}

/**
 * Resolves one of the up to 3 uploaded municipal/partner certificate logos.
 * Slot 1 is municipality.logoUrl; Slots 2 & 3 live in certificateDesign.additionalLogoUrls.
 */
export function getMunicipalityLogoBySlot(
  municipality: { logoUrl?: string; certificateDesign?: CertificateDesign } | null | undefined,
  slot: 1 | 2 | 3 = 1,
  designOverride?: CertificateDesign
): string | undefined {
  if (!municipality) return undefined;
  if (slot === 1) return municipality.logoUrl || undefined;
  const extras = (designOverride || municipality.certificateDesign)?.additionalLogoUrls;
  if (!Array.isArray(extras)) return undefined;
  return extras[slot - 2] || undefined;
}

/**
 * Normalizes a block's geometry within valid 0..100% bounds.
 */
export function clampBlockGeometry(
  block: CertificateCanvasBlock
): CertificateCanvasBlock {
  const width = Math.max(8, Math.min(100, Number(block.width) || 20));
  const height = Math.max(4, Math.min(100, Number(block.height) || 8));
  const x = Math.max(0, Math.min(100 - width, Number(block.x) || 0));
  const y = Math.max(0, Math.min(100 - height, Number(block.y) || 0));
  return {
    ...block,
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    width: Math.round(width * 10) / 10,
    height: Math.round(height * 10) / 10,
  };
}

/**
 * Formats an address answer from Part 1 (`address_ph_foreign` or plain string) cleanly
 * for official certificate display (full Barangay, Municipality/City, Province or Foreign).
 */
export function formatCertificateAddress(rawVal: unknown): string {
  if (!hasValue(rawVal)) return '';
  if (typeof rawVal === 'string') {
    let cleaned = rawVal.trim();
    // Clean any internal "Foreign — " or "Other Province — " category tags while keeping full location
    cleaned = cleaned.replace(/^(?:Foreign\s*(?:Address)?|Outside\s+Philippines)\s*[—–-]\s*/i, '');
    cleaned = cleaned.replace(/^Applying\s+Municipality\s*[—–-]\s*/i, '');
    cleaned = cleaned.replace(/^Other\s+Iloilo\s+Municipality\s*[—–-]\s*/i, '');
    cleaned = cleaned.replace(/^Other\s+Philippine\s+Province\s*[—–-]\s*/i, '');
    cleaned = cleaned.replace(/^Iloilo\s+City\s*[—–-]\s*/i, 'Iloilo City, ');
    return cleaned.replace(/\s+/g, ' ').replace(/,\s*,+/g, ', ').trim();
  }
  if (typeof rawVal === 'object' && rawVal !== null) {
    const obj = rawVal as Record<string, unknown>;
    const parts = [
      obj.barangay || obj.brgy || obj.street,
      obj.district,
      obj.municipality || obj.city,
      obj.province,
      obj.country,
    ]
      .map((p) => (typeof p === 'string' ? p.trim() : ''))
      .filter(Boolean);
    return parts.join(', ');
  }
  return String(rawVal).trim();
}

function findBirthDateFieldIds(fields: FormQuestionField[]): string[] {
  return fields
    .filter(
      (f) =>
        getFieldStage(f) === 'part1_pre_intake' &&
        (f.type === 'date_birthdate_auto_age' ||
          /birth\s*date|date\s+of\s+birth|\bdob\b/i.test(f.label || ''))
    )
    .map((f) => f.id);
}

function findResidentialAddressFieldIds(fields: FormQuestionField[]): string[] {
  const part1Addresses = fields.filter(
    (f) =>
      getFieldStage(f) === 'part1_pre_intake' &&
      (f.type === 'address_ph_foreign' || /\baddress\b|\bresidence\b/i.test(f.label || ''))
  );
  // Prioritize current/residential address over "Planned Residence After Marriage"
  const sorted = [...part1Addresses].sort((a, b) => {
    const score = (f: FormQuestionField) => {
      const lbl = (f.label || '').toLowerCase();
      if (lbl.includes('current') || lbl.includes('residential') || lbl.includes('present')) return 0;
      if (lbl.includes('planned') || lbl.includes('after marriage') || lbl.includes('future')) return 3;
      if (f.type === 'address_ph_foreign') return 1;
      return 2;
    };
    return score(a) - score(b);
  });
  return sorted.map((f) => f.id);
}

function extractPartnerAnswerByIds(
  answers: Record<string, any> | undefined,
  ids: string[],
  fallbackRegex?: RegExp
): unknown {
  if (!answers) return undefined;
  for (const id of ids) {
    if (hasValue(answers[id])) return answers[id];
  }
  if (fallbackRegex) {
    for (const [k, v] of Object.entries(answers)) {
      if (fallbackRegex.test(k) && hasValue(v)) return v;
    }
  }
  return undefined;
}

export function isCouplePart2Completed(couple: CoupleRecord): boolean {
  return Boolean(
    couple.intake?.part2GroomSubmittedAt && couple.intake?.part2BrideSubmittedAt
  );
}

/**
 * Mandatory afternoon Counseling (PMC) applies to all couples where either Groom or Bride
 * is aged 25 and below (computed from Part 1 birthdate if available, or recorded age).
 */
export function resolveCouplePartnerAges(
  couple: CoupleRecord,
  referenceDate: Date = new Date()
): { groomAge: number | null; brideAge: number | null } {
  const findBirthDate = (answers: Record<string, any> | undefined): string | undefined => {
    if (!answers) return undefined;
    for (const [key, val] of Object.entries(answers)) {
      if (
        typeof val === 'string' &&
        /^\d{4}-\d{2}-\d{2}/.test(val.trim()) &&
        /birth|dob|bday/i.test(key)
      ) {
        return val.trim();
      }
    }
    return undefined;
  };

  const gBirth = findBirthDate(couple.intake?.groomAnswers);
  const bBirth = findBirthDate(couple.intake?.brideAnswers);
  const computedG = gBirth ? calculateAgeOnDate(gBirth, referenceDate) : null;
  const computedB = bBirth ? calculateAgeOnDate(bBirth, referenceDate) : null;

  return {
    groomAge:
      computedG !== null
        ? computedG
        : typeof couple.groomAge === 'number'
        ? couple.groomAge
        : null,
    brideAge:
      computedB !== null
        ? computedB
        : typeof couple.brideAge === 'number'
        ? couple.brideAge
        : null,
  };
}

export function isMandatoryCounselingCouple(
  couple: CoupleRecord,
  referenceDate: Date = new Date()
): boolean {
  const { groomAge, brideAge } = resolveCouplePartnerAges(couple, referenceDate);
  return (
    (groomAge !== null && groomAge <= 25) ||
    (brideAge !== null && brideAge <= 25)
  );
}

/**
 * Auto-computes Groom & Bride ages (strictly as of Certificate Issuance Date, or today during preview)
 * and extracts full Barangay & LGU / Foreign Residential Addresses from Part 1 intake data.
 */
export function resolveCoupleCertificateData(params: {
  couple: CoupleRecord | null;
  formFields: FormQuestionField[];
  municipality: Municipality | null;
  design: CertificateDesign;
  certType: CertificateType;
  session: PMOCSession | null;
  issuedCert: IssuedCertificate | null;
  signatories: CertificateSignatorySnapshot[];
  isSandboxCert: boolean;
}): ResolvedCoupleCertificateData {
  const {
    couple,
    formFields,
    municipality,
    design,
    certType,
    session,
    issuedCert,
    signatories,
    isSandboxCert,
  } = params;

  // Age reference date: strictly based on the PMOC schedule date when assigned; falls back to issuance date or today
  const scheduleDateParsed =
    session?.date && /^\d{4}-\d{2}-\d{2}$/.test(session.date)
      ? new Date(`${session.date}T12:00:00+08:00`)
      : null;
  const ageRefDate =
    scheduleDateParsed && !Number.isNaN(scheduleDateParsed.getTime())
      ? scheduleDateParsed
      : issuedCert?.issuedAt
      ? new Date(issuedCert.issuedAt)
      : new Date();
  const safeRefDate = Number.isNaN(ageRefDate.getTime()) ? new Date() : ageRefDate;
  const ageReferenceDateLabel = formatVerificationDate(safeRefDate.toISOString());

  const dobFieldIds = findBirthDateFieldIds(formFields);
  const addrFieldIds = findResidentialAddressFieldIds(formFields);

  const gAnswers = couple?.intake?.groomAnswers || {};
  const bAnswers = couple?.intake?.brideAnswers || {};

  const rawGroomDob = extractPartnerAnswerByIds(
    gAnswers,
    dobFieldIds,
    /dob|birth/i
  );
  const rawBrideDob = extractPartnerAnswerByIds(
    bAnswers,
    dobFieldIds,
    /dob|birth/i
  );

  const groomDobStr = typeof rawGroomDob === 'string' ? rawGroomDob.trim() : undefined;
  const brideDobStr = typeof rawBrideDob === 'string' ? rawBrideDob.trim() : undefined;

  const computedGroomAge =
    (groomDobStr ? calculateAgeOnDate(groomDobStr, safeRefDate) : null) ??
    (typeof couple?.groomAge === 'number' ? couple.groomAge : null);
  const computedBrideAge =
    (brideDobStr ? calculateAgeOnDate(brideDobStr, safeRefDate) : null) ??
    (typeof couple?.brideAge === 'number' ? couple.brideAge : null);

  const rawGroomAddr = extractPartnerAnswerByIds(
    gAnswers,
    addrFieldIds,
    /addr|residen|brgy|barangay/i
  );
  const rawBrideAddr = extractPartnerAnswerByIds(
    bAnswers,
    addrFieldIds,
    /addr|residen|brgy|barangay/i
  );

  const groomAddress =
    formatCertificateAddress(rawGroomAddr) ||
    (couple ? '' : 'Brgy. Poblacion, Leganes, Iloilo');
  const brideAddress =
    formatCertificateAddress(rawBrideAddr) ||
    (couple ? '' : 'Brgy. Nabitasan, Leganes, Iloilo');

  const groomName = couple?.groomLabel?.trim() || 'Juan M. Dela Cruz';
  const brideName = couple?.brideLabel?.trim() || 'Maria L. Santos';
  const groomAge = couple ? computedGroomAge : 26;
  const brideAge = couple ? computedBrideAge : 24;
  const groomAgeText = groomAge !== null ? `${groomAge} years old` : '—';
  const brideAgeText = brideAge !== null ? `${brideAge} years old` : '—';

  const municipalityName = municipality?.name || 'Iloilo';
  const municipalityTitle =
    design.municipalityTitle?.trim() || `Municipality of ${municipalityName}`;
  const province = design.provinceLine?.trim() || `Province of ${municipality?.province || 'Iloilo'}`;
  const officeLine =
    design.officeLine?.trim() || 'Office of the Municipal Population Officer · PMOC Team';
  const programName =
    certType === 'counseling'
      ? 'Pre-Marriage Counseling (PMC) Program'
      : 'Pre-Marriage Orientation (PMO) Program';

  const sessionDate = session?.date
    ? formatVerificationDate(session.date)
    : formatVerificationDate(safeRefDate.toISOString());
  const sessionVenue =
    session?.venue?.trim() ||
    municipality?.hallAddress?.trim() ||
    `${municipalityTitle} PMOC Hall`;

  const issuedDate = issuedCert?.issuedAt
    ? formatVerificationDate(issuedCert.issuedAt)
    : formatVerificationDate(safeRefDate.toISOString());

  const configuredDays = normalizeValidityDays(
    issuedCert?.validityDays ?? design.validityDays
  );
  const validUntil = isSandboxCert
    ? 'NOT VALID (SANDBOX)'
    : issuedCert
    ? issuedCert.expiresAt
      ? formatVerificationDate(issuedCert.expiresAt)
      : 'No Expiration'
    : configuredDays === 0
    ? 'No Expiration'
    : formatVerificationDate(
        computeCertificateExpiryIso(safeRefDate.toISOString(), configuredDays)
      );

  const controlNumber =
    issuedCert?.controlNumber ||
    (isSandboxCert
      ? certType === 'counseling'
        ? 'SANDBOX-PMC-PREVIEW'
        : 'SANDBOX-PMO-PREVIEW'
      : certType === 'counseling'
      ? 'PREVIEW-PMC-NOT-ISSUED'
      : 'PREVIEW-PMO-NOT-ISSUED');

  const counselorNames = signatories
    .map((s) => s.name.trim())
    .filter(Boolean)
    .join(', ');

  const tokenMap: Record<string, string> = {
    groom_name: groomName,
    groom_age: groomAge !== null ? String(groomAge) : '—',
    groom_address: groomAddress || 'Address not specified',
    bride_name: brideName,
    bride_age: brideAge !== null ? String(brideAge) : '—',
    bride_address: brideAddress || 'Address not specified',
    municipality: municipalityName,
    municipality_title: municipalityTitle,
    province,
    office_line: officeLine,
    program_name: programName,
    session_date: sessionDate,
    session_venue: sessionVenue,
    issued_date: issuedDate,
    valid_until: validUntil,
    control_number: controlNumber,
    counselor_names: counselorNames || 'Accredited PMOC Counselors',
  };

  return {
    groomName,
    groomAge,
    groomAgeText,
    groomBirthDate: groomDobStr,
    groomAddress,
    brideName,
    brideAge,
    brideAgeText,
    brideBirthDate: brideDobStr,
    brideAddress,
    ageReferenceDateLabel,
    municipalityName,
    municipalityTitle,
    province,
    officeLine,
    programName,
    sessionDate,
    sessionVenue,
    issuedDate,
    validUntil,
    controlNumber,
    counselorNames,
    tokenMap,
  };
}

export function interpolateCertificateText(
  template: string | undefined,
  tokenMap: Record<string, string>
): string {
  if (!template) return '';
  return template.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (match, key) => {
    const normalizedKey = String(key).toLowerCase();
    return Object.prototype.hasOwnProperty.call(tokenMap, normalizedKey)
      ? tokenMap[normalizedKey]
      : match;
  });
}

export function counselorToSignatory(counselor: Counselor): CertificateSignatorySnapshot {
  return {
    counselorId: counselor.id,
    name: counselor.name,
    title: counselor.title || counselor.accreditationLevel || 'Accredited PMOC Counselor',
    accreditationNumber: counselor.accreditationNumber || '',
    isAccreditedCounselor: true,
  };
}

/**
 * Resolves the initial list of signing counselors for a certificate preview or issuance:
 * 1. If already issued, returns its persisted signatoriesSnapshot.
 * 2. Otherwise, auto-populates from the couple's scheduled PMOC session (Lead + Co-Counselors)
 *    resolved against the Partner Counselors Directory (with Accreditation No.).
 * 3. If the couple has no session counselors yet (or preview mode), falls back to active counselors
 *    in the target municipality (pre-selecting up to 2 for PMO or 1 for PMC).
 */
export function resolveInitialCertificateSignatories(params: {
  certType: CertificateType;
  session: PMOCSession | null;
  municipalityCounselors: Counselor[];
  allCounselors: Counselor[];
  issuedCert: IssuedCertificate | null;
}): CertificateSignatorySnapshot[] {
  const { certType, session, municipalityCounselors, allCounselors, issuedCert } = params;

  if (issuedCert?.signatoriesSnapshot && issuedCert.signatoriesSnapshot.length > 0) {
    return issuedCert.signatoriesSnapshot.map((s) => ({
      ...s,
      isAccreditedCounselor: s.isAccreditedCounselor ?? true,
    }));
  }

  const byId = new Map<string, Counselor>();
  for (const c of allCounselors) byId.set(c.id, c);

  const selected: CertificateSignatorySnapshot[] = [];
  const seenIds = new Set<string>();

  const pushCounselorById = (id?: string) => {
    if (!id || seenIds.has(id)) return;
    const found = byId.get(id);
    if (!found) return;
    seenIds.add(id);
    selected.push(counselorToSignatory(found));
  };

  if (session) {
    const roleSpecificIds =
      certType === 'counseling'
        ? session.counselingCounselorIds
        : session.orientationCounselorIds;

    if (roleSpecificIds && roleSpecificIds.length > 0) {
      for (const cid of roleSpecificIds) {
        pushCounselorById(cid);
      }
    } else {
      pushCounselorById(session.leadCounselorId);
      for (const coId of session.coCounselorIds || []) {
        pushCounselorById(coId);
      }
    }
  }

  const minNeeded = getMinimumCounselorCount(certType);
  if (selected.length < minNeeded) {
    const activeLocal = municipalityCounselors.filter((c) => c.status === 'Active');
    for (const c of activeLocal) {
      if (selected.length >= minNeeded) break;
      if (!seenIds.has(c.id)) {
        seenIds.add(c.id);
        selected.push(counselorToSignatory(c));
      }
    }
  }

  return selected;
}

/**
 * Compresses an uploaded certificate background image (e.g. pre-printed LGU parchment artwork)
 * so it prints crisply while staying lightweight for Supabase JSON storage.
 */
export function readAndCompressBackgroundFile(file: File, maxDim = 2400): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid PNG, JPG, or WebP background image.'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Background image must be under 10 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.92));
      };
      img.onerror = () => reject(new Error('Could not decode background image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read background image file.'));
    reader.readAsDataURL(file);
  });
}
