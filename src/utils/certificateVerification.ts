import {
  CertificateSignatorySnapshot,
  Counselor,
  CoupleRecord,
  IssuedCertificate,
  Municipality,
  PMOCSession,
} from '../types';

export const DEFAULT_CERTIFICATE_VALIDITY_DAYS = 120;

export type CertificateVerificationStatus =
  | 'valid'
  | 'expired'
  | 'revoked'
  | 'superseded'
  | 'sandbox'
  | 'hash_mismatch'
  | 'not_found';

export interface CertificateVerificationResult {
  status: CertificateVerificationStatus;
  query: string;
  providedHash?: string;
  couple: CoupleRecord | null;
  certificate: IssuedCertificate | null;
  replacedByCertificate?: IssuedCertificate | null;
  municipality: Municipality | null;
  session: PMOCSession | null;
  leadCounselor: Counselor | null;
  signatories: CertificateSignatorySnapshot[];
  validityDays: number;
  expiresAt: string | null;
  daysRemaining: number | null;
  daysExpired: number | null;
}

export function normalizeValidityDays(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.min(3650, Math.round(raw));
  }
  return DEFAULT_CERTIFICATE_VALIDITY_DAYS;
}

export function computeCertificateExpiryIso(
  issuedAtIso: string,
  validityDays: number
): string | null {
  const days = normalizeValidityDays(validityDays);
  if (days === 0) return null;
  const issuedDate = new Date(issuedAtIso);
  if (Number.isNaN(issuedDate.getTime())) return null;
  const expiry = new Date(issuedDate.getTime() + days * 24 * 60 * 60 * 1000);
  return expiry.toISOString();
}

export function buildCertificateVerificationUrl(params: {
  controlNumber: string;
  verificationHash?: string;
}): string {
  const base =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '/';
  const search = new URLSearchParams();
  search.set('verify', params.controlNumber.trim().toUpperCase());
  if (params.verificationHash?.trim()) {
    search.set('hash', params.verificationHash.trim().toUpperCase());
  }
  return `${base}?${search.toString()}`;
}

export function formatVerificationDate(iso?: string | null): string {
  if (!iso) return '—';
  const raw = String(iso).trim();
  const isoOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (isoOnly) {
    return `${isoOnly[2]}/${isoOnly[3]}/${isoOnly[1]}`;
  }
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw;
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  const yyyy = String(dt.getFullYear());
  return `${mm}/${dd}/${yyyy}`;
}

export function formatVerificationDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  const yyyy = String(dt.getFullYear());
  const timePart = dt.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${mm}/${dd}/${yyyy}, ${timePart}`;
}

export function resolveCertificateSignatories(
  certificate: IssuedCertificate | null,
  municipality: Municipality | null
): CertificateSignatorySnapshot[] {
  if (certificate?.signatoriesSnapshot && certificate.signatoriesSnapshot.length > 0) {
    return certificate.signatoriesSnapshot.filter((s) => s.name.trim() || s.title.trim());
  }
  if (!municipality) return [];
  const d = municipality.certificateDesign;
  return [
    { name: d.signatory1Name, title: d.signatory1Title },
    { name: d.signatory2Name, title: d.signatory2Title },
    { name: d.signatory3Name, title: d.signatory3Title },
  ].filter((s) => s.name.trim() || s.title.trim());
}

/**
 * Evaluates a single issued certificate against current date/time and revocation state.
 */
export function evaluateCertificateValidity(
  certificate: IssuedCertificate,
  municipality: Municipality | null,
  now: Date = new Date()
): {
  status: 'valid' | 'expired' | 'revoked';
  validityDays: number;
  expiresAt: string | null;
  daysRemaining: number | null;
  daysExpired: number | null;
} {
  const validityDays =
    certificate.validityDays !== undefined
      ? normalizeValidityDays(certificate.validityDays)
      : normalizeValidityDays(municipality?.certificateDesign?.validityDays);

  const expiresAt =
    certificate.expiresAt !== undefined
      ? certificate.expiresAt
      : computeCertificateExpiryIso(certificate.issuedAt, validityDays);

  if (certificate.revokedAt) {
    return {
      status: 'revoked',
      validityDays,
      expiresAt,
      daysRemaining: null,
      daysExpired: null,
    };
  }

  if (expiresAt) {
    const expTime = new Date(expiresAt).getTime();
    if (!Number.isNaN(expTime)) {
      const diffMs = expTime - now.getTime();
      const dayMs = 24 * 60 * 60 * 1000;
      if (diffMs < 0) {
        return {
          status: 'expired',
          validityDays,
          expiresAt,
          daysRemaining: 0,
          daysExpired: Math.max(1, Math.ceil(Math.abs(diffMs) / dayMs)),
        };
      }
      return {
        status: 'valid',
        validityDays,
        expiresAt,
        daysRemaining: Math.max(1, Math.ceil(diffMs / dayMs)),
        daysExpired: null,
      };
    }
  }

  return {
    status: 'valid',
    validityDays: 0,
    expiresAt: null,
    daysRemaining: null,
    daysExpired: null,
  };
}

export function getCertificateTypeLabel(
  cert?: Pick<IssuedCertificate, 'certificateType'> | null
): string {
  if (cert?.certificateType === 'counseling') {
    return 'Pre-Marriage Counseling (PMC)';
  }
  if (cert?.certificateType === 'orientation') {
    return 'Pre-Marriage Orientation (PMO)';
  }
  return 'Pre-Marriage Orientation and Counseling (PMOC)';
}

/**
 * Resolves a Control Number or Verification Hash lookup against live i-UPOD records.
 * Checks Orientation, Counseling, and legacy certificates.
 * When `providedHash` is supplied (from a QR code URL), verifies that it strictly matches
 * the certificate's stored `verificationHash` to detect forged/tampered QR links.
 */
export function verifyCertificateRecord(params: {
  query: string;
  providedHash?: string | null;
  couples: CoupleRecord[];
  municipalities: Municipality[];
  sessions: PMOCSession[];
  counselors: Counselor[];
  now?: Date;
}): CertificateVerificationResult {
  const cleanQuery = params.query.trim().toUpperCase();
  const cleanHash = params.providedHash?.trim().toUpperCase() || undefined;

  if (!cleanQuery) {
    return {
      status: 'not_found',
      query: '',
      providedHash: cleanHash,
      couple: null,
      certificate: null,
      municipality: null,
      session: null,
      leadCounselor: null,
      signatories: [],
      validityDays: DEFAULT_CERTIFICATE_VALIDITY_DAYS,
      expiresAt: null,
      daysRemaining: null,
      daysExpired: null,
    };
  }

  let matchedCouple: CoupleRecord | null = null;
  let matchedCert: IssuedCertificate | null = null;
  let replacedByCert: IssuedCertificate | null = null;

  for (const c of params.couples) {
    const candidates: IssuedCertificate[] = [];
    if (c.orientationCertificate) candidates.push(c.orientationCertificate);
    if (c.counselingCertificate) candidates.push(c.counselingCertificate);
    if (
      c.certificate &&
      !candidates.some(
        (existing) =>
          existing.controlNumber.trim().toUpperCase() ===
          c.certificate!.controlNumber.trim().toUpperCase()
      )
    ) {
      candidates.push(c.certificate);
    }

    const foundActive = candidates.find(
      (cert) =>
        cert.controlNumber.trim().toUpperCase() === cleanQuery ||
        cert.verificationHash.trim().toUpperCase() === cleanQuery
    );
    if (foundActive) {
      matchedCouple = c;
      matchedCert = foundActive;
      replacedByCert = null;
      break;
    }

    // Also search archived/superseded previous versions so old paper QR codes clearly show SUPERSEDED
    let foundOld: IssuedCertificate | null = null;
    let parentActive: IssuedCertificate | null = null;
    for (const activeCert of candidates) {
      const prevList = Array.isArray(activeCert.previousCertificates)
        ? activeCert.previousCertificates
        : [];
      const hit = prevList.find(
        (oldCert) =>
          oldCert.controlNumber.trim().toUpperCase() === cleanQuery ||
          oldCert.verificationHash.trim().toUpperCase() === cleanQuery
      );
      if (hit) {
        foundOld = hit;
        parentActive = activeCert;
        break;
      }
    }
    if (foundOld) {
      matchedCouple = c;
      matchedCert = foundOld;
      replacedByCert = parentActive;
      break;
    }
  }

  const looksLikeSandboxQuery =
    cleanQuery.startsWith('SANDBOX-') ||
    cleanQuery.startsWith('SBX-') ||
    Boolean(cleanHash && cleanHash.startsWith('SBX-'));

  if (!matchedCouple || !matchedCert) {
    return {
      status: looksLikeSandboxQuery ? 'sandbox' : 'not_found',
      query: cleanQuery,
      providedHash: cleanHash,
      couple: null,
      certificate: null,
      municipality: null,
      session: null,
      leadCounselor: null,
      signatories: [],
      validityDays: DEFAULT_CERTIFICATE_VALIDITY_DAYS,
      expiresAt: null,
      daysRemaining: null,
      daysExpired: null,
    };
  }

  const cert = matchedCert;
  const municipality =
    params.municipalities.find((m) => m.id === matchedCouple!.municipalityId) || null;
  const session = matchedCouple.scheduledSessionId
    ? params.sessions.find((s) => s.id === matchedCouple!.scheduledSessionId) || null
    : params.sessions.find((s) => s.enrolledCoupleIds.includes(matchedCouple!.id)) || null;
  const leadCounselor = session?.leadCounselorId
    ? params.counselors.find((co) => co.id === session.leadCounselorId) || null
    : null;
  const signatories = resolveCertificateSignatories(cert, municipality);

  // Never allow a Sandbox / Training certificate to verify as valid for an official Marriage License
  const isSandboxCert = Boolean(
    cert.isSandbox ||
      matchedCouple.isSandbox ||
      cert.controlNumber.trim().toUpperCase().startsWith('SANDBOX-') ||
      cert.verificationHash.trim().toUpperCase().startsWith('SBX-') ||
      looksLikeSandboxQuery
  );
  if (isSandboxCert) {
    return {
      status: 'sandbox',
      query: cleanQuery,
      providedHash: cleanHash,
      couple: matchedCouple,
      certificate: cert,
      municipality,
      session,
      leadCounselor,
      signatories,
      validityDays: normalizeValidityDays(cert.validityDays ?? municipality?.certificateDesign?.validityDays),
      expiresAt: null,
      daysRemaining: null,
      daysExpired: null,
    };
  }

  // If a QR hash parameter was provided, verify exact match to prevent tampered QR URLs
  if (cleanHash && cert.verificationHash.trim().toUpperCase() !== cleanHash) {
    return {
      status: 'hash_mismatch',
      query: cleanQuery,
      providedHash: cleanHash,
      couple: null,
      certificate: null,
      municipality,
      session: null,
      leadCounselor: null,
      signatories: [],
      validityDays: normalizeValidityDays(cert.validityDays ?? municipality?.certificateDesign?.validityDays),
      expiresAt: null,
      daysRemaining: null,
      daysExpired: null,
    };
  }

  if (replacedByCert || cert.supersededAt) {
    const evalResult = evaluateCertificateValidity(cert, municipality, params.now);
    return {
      status: 'superseded',
      query: cleanQuery,
      providedHash: cleanHash,
      couple: matchedCouple,
      certificate: cert,
      replacedByCertificate: replacedByCert,
      municipality,
      session,
      leadCounselor,
      signatories,
      validityDays: evalResult.validityDays,
      expiresAt: evalResult.expiresAt,
      daysRemaining: null,
      daysExpired: null,
    };
  }

  const evalResult = evaluateCertificateValidity(cert, municipality, params.now);

  return {
    status: evalResult.status,
    query: cleanQuery,
    providedHash: cleanHash,
    couple: matchedCouple,
    certificate: cert,
    replacedByCertificate: null,
    municipality,
    session,
    leadCounselor,
    signatories,
    validityDays: evalResult.validityDays,
    expiresAt: evalResult.expiresAt,
    daysRemaining: evalResult.daysRemaining,
    daysExpired: evalResult.daysExpired,
  };
}
