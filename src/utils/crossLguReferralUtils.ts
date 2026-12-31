import type {
  CoupleRecord,
  CrossLguResidencyDecision,
  CrossLguResidencyStatus,
  CrossLguResidentDecisionsConfig,
  CrossLguResidentReferral,
  FormQuestionField,
  FormTemplate,
  IssuedCertificate,
  Municipality,
  PMOCSession,
} from '../types';
import { calculateAgeOnDate, getFieldStage } from './pmocUtils.js';

export function normalizeIloiloMuniKey(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^(municipality|city)\s+of\s+/i, '')
    .replace(/\bsta\.?\b/g, 'santa')
    .replace(/\bsto\.?\b/g, 'santo')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

export function normalizeCrossLguDecisionsConfig(
  raw: any,
  fallbackUpdatedAt?: string
): CrossLguResidentDecisionsConfig {
  const decisions: Record<string, CrossLguResidencyDecision> = {};
  const src = raw?.decisions && typeof raw.decisions === 'object' ? raw.decisions : {};
  for (const [key, val] of Object.entries(src)) {
    const rec = val as any;
    if (!rec || typeof rec !== 'object') continue;
    const status: CrossLguResidencyStatus =
      rec.status === 'approved' || rec.status === 'declined' ? rec.status : 'pending';
    if (!rec.coupleId || (rec.partnerRole !== 'groom' && rec.partnerRole !== 'bride')) continue;
    const id = String(rec.id || key);
    decisions[id] = {
      id,
      coupleId: String(rec.coupleId),
      partnerRole: rec.partnerRole,
      homeMunicipalityId: String(rec.homeMunicipalityId || ''),
      status,
      decidedBy: String(rec.decidedBy || 'Municipal Encoder'),
      decidedById: String(rec.decidedById || ''),
      decidedAt: String(rec.decidedAt || new Date().toISOString()),
      note: typeof rec.note === 'string' && rec.note.trim() ? rec.note.trim() : undefined,
    };
  }
  return {
    decisions,
    updatedAt:
      typeof raw?.updatedAt === 'string'
        ? raw.updatedAt
        : fallbackUpdatedAt || new Date().toISOString(),
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

function findBirthDateInAnswers(answers: Record<string, any> | undefined): string | null {
  if (!answers || typeof answers !== 'object') return null;
  for (const [key, val] of Object.entries(answers)) {
    if (
      typeof val === 'string' &&
      /^\d{4}-\d{2}-\d{2}/.test(val.trim()) &&
      /birth|dob|bday/i.test(key)
    ) {
      return val.trim().slice(0, 10);
    }
  }
  return null;
}

function parseSessionDateRef(dateStr?: string): Date {
  if (!dateStr) return new Date();
  const clean = dateStr.trim();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(clean)
    ? new Date(`${clean}T12:00:00+08:00`)
    : new Date(`${clean}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function isMandatoryPmcOnDate(couple: CoupleRecord, refDate: Date): boolean {
  const gDob = findBirthDateInAnswers(couple.intake?.groomAnswers);
  const bDob = findBirthDateInAnswers(couple.intake?.brideAnswers);
  const gAge =
    gDob !== null
      ? calculateAgeOnDate(gDob, refDate)
      : typeof couple.groomAge === 'number'
      ? couple.groomAge
      : null;
  const bAge =
    bDob !== null
      ? calculateAgeOnDate(bDob, refDate)
      : typeof couple.brideAge === 'number'
      ? couple.brideAge
      : null;
  return (gAge !== null && gAge <= 25) || (bAge !== null && bAge <= 25);
}

function getActiveCert(
  couple: CoupleRecord,
  certType: 'orientation' | 'counseling'
): IssuedCertificate | null {
  const cert =
    certType === 'counseling'
      ? couple.counselingCertificate ||
        (couple.certificate?.certificateType === 'counseling' ? couple.certificate : undefined)
      : couple.orientationCertificate ||
        (couple.certificate && couple.certificate.certificateType !== 'counseling'
          ? couple.certificate
          : undefined);
  if (!cert || cert.revokedAt) return null;
  return cert;
}

function getPrioritizedCurrentAddressFieldIds(fields: FormQuestionField[]): string[] {
  const part1Addresses = fields.filter(
    (f) =>
      getFieldStage(f) === 'part1_pre_intake' &&
      (f.type === 'address_ph_foreign' || /\baddress\b|\bresidence\b/i.test(f.label || ''))
  );
  return [...part1Addresses]
    .sort((a, b) => {
      const score = (f: FormQuestionField) => {
        const lbl = (f.label || '').toLowerCase();
        if (lbl.includes('current') || lbl.includes('residential') || lbl.includes('present')) {
          return 0;
        }
        if (lbl.includes('planned') || lbl.includes('after marriage') || lbl.includes('future')) {
          return 3;
        }
        if (f.type === 'address_ph_foreign') return 1;
        return 2;
      };
      return score(a) - score(b);
    })
    .map((f) => f.id);
}

function extractPartnerIloiloHomeAddress(
  answers: Record<string, any> | undefined,
  addressFieldIds: string[],
  muniByNormKey: Map<string, Municipality>
): { municipality: Municipality; barangay: string } | null {
  if (!answers || typeof answers !== 'object') return null;

  const metaBag =
    answers.__addressMeta && typeof answers.__addressMeta === 'object'
      ? (answers.__addressMeta as Record<string, any>)
      : {};

  const candidateIds = [
    ...addressFieldIds,
    ...Object.keys(metaBag).filter((id) => !addressFieldIds.includes(id)),
  ];

  // 1. Prefer structured __addressMeta
  for (const fid of candidateIds) {
    const meta = metaBag[fid];
    if (!meta || typeof meta !== 'object') continue;
    if (meta.locationKind === 'iloilo_muni' && typeof meta.municipality === 'string') {
      const matchedMuni = muniByNormKey.get(normalizeIloiloMuniKey(meta.municipality));
      if (matchedMuni) {
        return {
          municipality: matchedMuni,
          barangay: typeof meta.barangay === 'string' ? meta.barangay.trim() : '',
        };
      }
      return null;
    }
    if (
      meta.locationKind === 'iloilo_city' ||
      meta.locationKind === 'other_ph' ||
      meta.locationKind === 'foreign'
    ) {
      return null;
    }
  }

  // 2. Fallback: structured object or comma-separated string (e.g., "Brgy. Poblacion, Pototan, Iloilo")
  for (const fid of addressFieldIds) {
    const raw = answers[fid];
    if (raw && typeof raw === 'object') {
      const mStr = typeof raw.municipality === 'string' ? raw.municipality.trim() : '';
      const bStr = typeof raw.barangay === 'string' ? raw.barangay.trim() : '';
      if (mStr) {
        const matched = muniByNormKey.get(normalizeIloiloMuniKey(mStr));
        if (matched) return { municipality: matched, barangay: bStr };
      }
      continue;
    }
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const text = raw.trim();
    if (/iloilo city/i.test(text)) return null;
    const parts = text
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      const matched = muniByNormKey.get(normalizeIloiloMuniKey(parts[i]));
      if (matched) {
        const brgyCandidate = i > 0 ? parts[i - 1].replace(/^brgy\.?\s*/i, '').trim() : '';
        return { municipality: matched, barangay: brgyCandidate };
      }
    }
  }

  return null;
}

/**
 * Computes all privacy-safe Cross-LGU Resident Referrals across Iloilo municipalities.
 * Trigger rule:
 *  - Couple's Morning PMO attendance is confirmed (`orientationAttended === true`), AND
 *  - If Afternoon PMC is required (<=25 on scheduled date) or assigned, Afternoon PMC attendance
 *    MUST ALSO be confirmed (`counselingAttended === true`).
 *  - Partner's Part 1 Current Address resolves to a DIFFERENT active Iloilo Province municipality
 *    than the applying municipality (`homeMunicipality.id !== couple.municipalityId`).
 */
export function computeCrossLguResidentReferrals(params: {
  couples: CoupleRecord[];
  sessions: PMOCSession[];
  municipalities: Municipality[];
  forms: FormTemplate[];
  decisionsConfig?: CrossLguResidentDecisionsConfig | null;
}): CrossLguResidentReferral[] {
  const { couples, sessions, municipalities, forms, decisionsConfig } = params;

  const muniById = new Map<string, Municipality>();
  const muniByNormKey = new Map<string, Municipality>();
  for (const m of municipalities) {
    muniById.set(m.id, m);
    const k = normalizeIloiloMuniKey(m.name);
    if (k) muniByNormKey.set(k, m);
  }

  const sessionById = new Map<string, PMOCSession>();
  const sessionByCoupleId = new Map<string, PMOCSession>();
  for (const s of sessions) {
    sessionById.set(s.id, s);
    if (s.status !== 'Cancelled') {
      for (const cid of s.enrolledCoupleIds || []) {
        if (!sessionByCoupleId.has(cid)) sessionByCoupleId.set(cid, s);
      }
    }
  }

  const formByMuniId = new Map<string, FormTemplate>();
  let globalForm: FormTemplate | undefined;
  for (const f of forms) {
    if (f.municipalityId === 'all') globalForm = f;
    else if (!formByMuniId.has(f.municipalityId)) formByMuniId.set(f.municipalityId, f);
  }

  const decisions = decisionsConfig?.decisions || {};
  const referrals: CrossLguResidentReferral[] = [];

  for (const cp of couples) {
    const att = cp.intake?.sessionAttendance;
    if (!att?.orientationAttended) continue;

    const cpSession =
      (cp.scheduledSessionId ? sessionById.get(cp.scheduledSessionId) : undefined) ||
      sessionByCoupleId.get(cp.id);
    const sessionDateRef = parseSessionDateRef(cpSession?.date);

    const pmcRequired =
      isMandatoryPmcOnDate(cp, sessionDateRef) ||
      Boolean(att.counselingAssigned) ||
      Boolean(att.counselingAttended);

    // Strictly wait until Afternoon PMC is completed whenever PMC is required or assigned
    if (pmcRequired && !att.counselingAttended) continue;

    const applyingMuni = muniById.get(cp.municipalityId);
    if (!applyingMuni) continue;

    const matchedForm = formByMuniId.get(cp.municipalityId) || globalForm || forms[0];
    const addressFieldIds = getPrioritizedCurrentAddressFieldIds(matchedForm?.fields || []);

    const pmoCert = getActiveCert(cp, 'orientation');
    const pmcCert = getActiveCert(cp, 'counseling');
    const completedAt =
      (pmcRequired ? att.counselingAttendedAt : undefined) ||
      att.orientationAttendedAt ||
      pmcCert?.issuedAt ||
      pmoCert?.issuedAt ||
      cp.updatedAt ||
      cp.createdAt;

    const partnerConfigs: Array<{
      role: 'groom' | 'bride';
      answers: Record<string, any> | undefined;
      residentName: string;
      partnerName: string;
      fallbackAge?: number;
    }> = [
      {
        role: 'groom',
        answers: cp.intake?.groomAnswers,
        residentName: cp.groomLabel || 'Groom',
        partnerName: cp.brideLabel || 'Bride',
        fallbackAge: cp.groomAge,
      },
      {
        role: 'bride',
        answers: cp.intake?.brideAnswers,
        residentName: cp.brideLabel || 'Bride',
        partnerName: cp.groomLabel || 'Groom',
        fallbackAge: cp.brideAge,
      },
    ];

    for (const p of partnerConfigs) {
      const home = extractPartnerIloiloHomeAddress(p.answers, addressFieldIds, muniByNormKey);
      if (!home) continue;
      if (home.municipality.id === applyingMuni.id) continue;

      const refId = `${cp.id}:${p.role}`;
      const existingDecision = decisions[refId];
      const dob = findBirthDateInAnswers(p.answers);
      const ageOnSession =
        dob !== null
          ? calculateAgeOnDate(dob, sessionDateRef)
          : typeof p.fallbackAge === 'number'
          ? p.fallbackAge
          : null;

      referrals.push({
        id: refId,
        coupleId: cp.id,
        registrationNo: cp.registrationNo,
        partnerRole: p.role,
        residentName: p.residentName,
        residentAgeOnSession: ageOnSession,
        residentBirthdayIso: dob,
        residentBarangay: home.barangay,
        homeMunicipalityId: home.municipality.id,
        homeMunicipalityName: home.municipality.name,
        homeDistrict: home.municipality.district,
        partnerName: p.partnerName,
        applyingMunicipalityId: applyingMuni.id,
        applyingMunicipalityName: applyingMuni.name,
        applyingDistrict: applyingMuni.district,
        sessionId: cpSession?.id,
        sessionCode: cpSession?.sessionCode,
        sessionDate: cpSession?.date,
        pmoAttendedAt: att.orientationAttendedAt,
        pmcRequired,
        pmcAttendedAt: att.counselingAttendedAt,
        pmoControlNumber: pmoCert?.controlNumber,
        pmoVerificationHash: pmoCert?.verificationHash,
        pmcControlNumber: pmcCert?.controlNumber,
        pmcVerificationHash: pmcCert?.verificationHash,
        completedAt,
        isSandbox: Boolean(cp.isSandbox || cpSession?.isSandbox),
        decisionStatus: existingDecision?.status || 'pending',
        decidedBy: existingDecision?.decidedBy,
        decidedAt: existingDecision?.decidedAt,
        decisionNote: existingDecision?.note,
      });
    }
  }

  return referrals.sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
}
