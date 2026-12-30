import type {
  CoupleRecord,
  FormQuestionField,
  FormTemplate,
  IssuedCertificate,
  Municipality,
  PMOCSession,
  PublicDashboardConfig,
  PublicDashboardMatrixStatementStat,
  PublicDashboardOptionCount,
  PublicDashboardPayload,
  PublicDashboardQuestionStat,
} from '../types';
import {
  calculateAgeOnDate,
  getFieldStage,
  getMatrixConfig,
  parseMatrixAnswerValue,
} from './pmocUtils.js';
import {
  classifyAddressUrbanRural,
  sanitizeAddressForDashboard,
} from './urbanRuralUtils.js';

/**
 * Returns the active (non-revoked) PMO (Orientation) certificate for a couple, if issued.
 */
export function getActivePmoCertificate(couple: CoupleRecord): IssuedCertificate | null {
  const primary = couple.orientationCertificate;
  if (primary && !primary.revokedAt) return primary;
  const legacy = couple.certificate;
  if (legacy && !legacy.revokedAt && legacy.certificateType !== 'counseling') {
    return legacy;
  }
  return null;
}

/**
 * Returns the active (non-revoked) PMC (Counseling) certificate for a couple, if issued.
 */
export function getActivePmcCertificate(couple: CoupleRecord): IssuedCertificate | null {
  const primary = couple.counselingCertificate;
  if (primary && !primary.revokedAt) return primary;
  const legacy = couple.certificate;
  if (legacy && !legacy.revokedAt && legacy.certificateType === 'counseling') {
    return legacy;
  }
  return null;
}

export function isPmoCertifiedCouple(couple: CoupleRecord): boolean {
  return Boolean(getActivePmoCertificate(couple));
}

export function isPmcCertifiedCouple(couple: CoupleRecord): boolean {
  return Boolean(getActivePmcCertificate(couple));
}

/**
 * Returns the canonical PMO certificate issuance timestamp for dashboard period filtering.
 */
export function getPmoCertifiedDateIso(couple: CoupleRecord): string | undefined {
  return getActivePmoCertificate(couple)?.issuedAt || couple.createdAt;
}

/**
 * Returns the canonical PMC certificate issuance timestamp for dashboard period filtering.
 */
export function getPmcCertifiedDateIso(couple: CoupleRecord): string | undefined {
  return getActivePmcCertificate(couple)?.issuedAt || couple.createdAt;
}

function resolveQuickPartnerAges(cp: CoupleRecord): { groomAge: number | null; brideAge: number | null } {
  const gDob =
    typeof cp.intake.groomAnswers?.__birthDate === 'string'
      ? cp.intake.groomAnswers.__birthDate
      : undefined;
  const bDob =
    typeof cp.intake.brideAnswers?.__birthDate === 'string'
      ? cp.intake.brideAnswers.__birthDate
      : undefined;
  const groomAge =
    typeof cp.groomAge === 'number' && Number.isFinite(cp.groomAge)
      ? cp.groomAge
      : calculateAgeOnDate(gDob);
  const brideAge =
    typeof cp.brideAge === 'number' && Number.isFinite(cp.brideAge)
      ? cp.brideAge
      : calculateAgeOnDate(bDob);
  return { groomAge, brideAge };
}

/** Minimum respondents required before showing Part 2 aggregate breakdown publicly */
export const PUBLIC_PART2_MIN_RESPONDENTS = 5;

const PII_STRICT_LABEL_REGEX =
  /\b(first\s*name|middle\s*name|last\s*name|full\s*name|given\s*name|surname|suffix|maiden\s*name|birth\s*date|date\s*of\s*birth|birthday|mobile|cellphone|cell\s*(no|number|#)?|cp\s*(no|number|#)?|contact\s*(no|number|#)?|phone|tel\.?\s*(no|number)?|email|e-mail|facebook|fb\b|messenger|instagram|tiktok|social\s*media|handle|username|street|purok|sitio|house\s*no|id\s*(no|number)|sss|tin|philhealth|passport|license\s*no)\b/i;

const PII_FREE_TEXT_ADDRESS_REGEX = /\b(address|residence)\b/i;

/**
 * Strictly identifies fields containing Personal Identifiable Information (PII)
 * so they can NEVER be toggled on for public or aggregate question dashboards.
 * Note: Safe multiple-choice questions mentioning "residence" (e.g., "Own Home vs. Parents")
 * are allowed; only structured/free-text addresses and direct identifiers are blocked.
 */
export function isSensitivePiiQuestion(
  field: Pick<FormQuestionField, 'type' | 'label'>
): boolean {
  if (!field) return true;
  if (
    field.type === 'phone_ph' ||
    field.type === 'date_birthdate_auto_age'
  ) {
    return true;
  }
  // Structured `address_ph_foreign` only collects Barangay/Municipality (or Province/Country) with zero street/house info
  if (field.type === 'address_ph_foreign') {
    return false;
  }
  const label = (field.label || '').trim();
  if (!label) return false;
  if (PII_STRICT_LABEL_REGEX.test(label)) return true;
  if (
    (field.type === 'text' || field.type === 'textarea') &&
    PII_FREE_TEXT_ADDRESS_REGEX.test(label)
  ) {
    return true;
  }
  return false;
}

/**
 * Determines whether a question should appear on the Staff & Public Dashboard.
 * - Protected PII fields are ALWAYS excluded (false).
 * - Explicit Form Builder checkbox (`includeInDashboard`) is strictly respected.
 * - For legacy fields where `includeInDashboard` has not been set yet:
 *   categorical/choice/scale/matrix/occupation/religion/structured-address fields default to true;
 *   free-text/date/number fields default to false for privacy safety.
 */
export function isQuestionIncludedInDashboard(
  field: Pick<FormQuestionField, 'type' | 'label' | 'includeInDashboard'>
): boolean {
  if (isSensitivePiiQuestion(field)) return false;
  if (typeof field.includeInDashboard === 'boolean') {
    return field.includeInDashboard;
  }
  return (
    field.type === 'radio' ||
    field.type === 'select' ||
    field.type === 'checkbox' ||
    field.type === 'yes_no' ||
    field.type === 'scale_1_5' ||
    field.type === 'likert_matrix' ||
    field.type === 'occupation_sector' ||
    field.type === 'religion_group' ||
    field.type === 'address_ph_foreign'
  );
}

export function normalizePublicDashboardConfig(raw: any): PublicDashboardConfig {
  return {
    enabled: Boolean(raw?.enabled),
    showLoginButton: raw?.showLoginButton !== false,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : undefined,
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

function getCoupleReferenceDate(cp: CoupleRecord): Date | null {
  const candidates = [
    getActivePmoCertificate(cp)?.issuedAt,
    getActivePmcCertificate(cp)?.issuedAt,
    cp.createdAt,
  ];
  for (const iso of candidates) {
    if (!iso) continue;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

function extractAnswerLabels(val: unknown): string[] {
  if (val === undefined || val === null) return [];
  if (Array.isArray(val)) {
    return val
      .map((item) => (typeof item === 'string' ? item.trim() : String(item || '').trim()))
      .filter(Boolean);
  }
  if (typeof val === 'string') {
    const clean = val.trim();
    return clean ? [clean] : [];
  }
  if (typeof val === 'number' || typeof val === 'boolean') {
    return [String(val)];
  }
  return [];
}

const MONTH_SHORT_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const AGE_BRACKETS: Array<{ label: string; min: number; max: number }> = [
  { label: '18–20', min: 18, max: 20 },
  { label: '21–24', min: 21, max: 24 },
  { label: '25–29', min: 25, max: 29 },
  { label: '30–34', min: 30, max: 34 },
  { label: '35–39', min: 35, max: 39 },
  { label: '40+', min: 40, max: 120 },
];

/**
 * Pure zero-PII aggregator shared by `api/public/dashboard.ts` (server-side)
 * and fallback local preview. Never includes couple names, codes, phones, or raw records.
 */
export function buildPublicDashboardPayload(params: {
  enabled: boolean;
  couples: CoupleRecord[];
  sessions: PMOCSession[];
  municipalities: Municipality[];
  form: FormTemplate | null;
  filters?: {
    year?: string;
    month?: string;
    district?: string;
    municipalityId?: string;
  };
}): PublicDashboardPayload {
  const { enabled, couples, municipalities, form } = params;
  const yearFilter = (params.filters?.year || 'all').trim();
  const monthFilter = (params.filters?.month || 'all').trim();
  const districtFilter = (params.filters?.district || 'all').trim();
  const municipalityFilter = (params.filters?.municipalityId || 'all').trim();

  // Strictly Live (non-Sandbox) couples who have been issued an active PMO certificate
  const liveCouples = couples.filter((c) => !c.isSandbox && isPmoCertifiedCouple(c));
  const livePmcCouples = couples.filter((c) => !c.isSandbox && isPmcCertifiedCouple(c));
  const muniMap = new Map(municipalities.map((m) => [m.id, m]));

  // Available years from all live PMO/PMC certified couples
  const yearSet = new Set<number>();
  const currentYear = new Date().getFullYear();
  yearSet.add(currentYear);
  for (const cp of liveCouples) {
    const refDate = getCoupleReferenceDate(cp);
    if (refDate) yearSet.add(refDate.getFullYear());
  }
  for (const cp of livePmcCouples) {
    const pmcIso = getPmcCertifiedDateIso(cp);
    if (pmcIso) {
      const d = new Date(pmcIso);
      if (!Number.isNaN(d.getTime())) yearSet.add(d.getFullYear());
    }
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  // Apply Year + Month filter first (used for Map & District overview so user can still click other LGUs)
  const timeFilteredCouples = liveCouples.filter((cp) => {
    const refDate = getCoupleReferenceDate(cp);
    if (!refDate) return yearFilter === 'all' && monthFilter === 'all';
    if (yearFilter !== 'all' && String(refDate.getFullYear()) !== yearFilter) return false;
    if (monthFilter !== 'all' && String(refDate.getMonth() + 1) !== monthFilter) return false;
    return true;
  });

  // Apply District + Municipality scope filter
  const scopedCouples = timeFilteredCouples.filter((cp) => {
    const muni = muniMap.get(cp.municipalityId);
    if (municipalityFilter !== 'all' && cp.municipalityId !== municipalityFilter) return false;
    if (districtFilter !== 'all' && muni?.district !== districtFilter) return false;
    return true;
  });

  // Active PMC-certified couples in the same period & geographic scope (each couple = 2 people)
  const scopedPmcCouples = livePmcCouples.filter((cp) => {
    const muni = muniMap.get(cp.municipalityId);
    if (municipalityFilter !== 'all' && cp.municipalityId !== municipalityFilter) return false;
    if (districtFilter !== 'all' && muni?.district !== districtFilter) return false;
    const pmcIso = getPmcCertifiedDateIso(cp);
    if (!pmcIso) return yearFilter === 'all' && monthFilter === 'all';
    const d = new Date(pmcIso);
    if (Number.isNaN(d.getTime())) return yearFilter === 'all' && monthFilter === 'all';
    if (yearFilter !== 'all' && String(d.getFullYear()) !== yearFilter) return false;
    if (monthFilter !== 'all' && String(d.getMonth() + 1) !== monthFilter) return false;
    return true;
  });

  // KPI calculations (strictly PMO-certified couples + PMC-certified people count)
  let completedPmoc = 0;
  let certificatesIssued = 0;
  const pmcCertifiedCouples = scopedPmcCouples.length;
  let scheduledCouples = 0;
  let part2CompletedCouples = 0;
  let youthCouplesCount = 0;
  const groomAges: number[] = [];
  const brideAges: number[] = [];
  const activeMuniIds = new Set<string>();

  const ageCounts = AGE_BRACKETS.map((b) => ({ label: b.label, groom: 0, bride: 0 }));

  // Automatic Urban vs. Rural classification from Current Address (strictly 2 rows: Urban vs. Rural)
  const part1AddressFields = (form?.fields || []).filter(
    (f) => getFieldStage(f) === 'part1_pre_intake' && f.type === 'address_ph_foreign'
  );
  const currentAddressField =
    part1AddressFields.find((f) => /current|present/i.test(f.label || '')) ||
    part1AddressFields[0];
  const urbanRural = {
    urban: { groom: 0, bride: 0, total: 0 },
    rural: { groom: 0, bride: 0, total: 0 },
  };
  const selectedMuniNameForAddr =
    municipalityFilter !== 'all' ? muniMap.get(municipalityFilter)?.name || null : null;

  // Monthly trend uses the selected Year (or current year if 'all') and selected District/Muni scope
  const trendYear = yearFilter !== 'all' ? Number(yearFilter) : currentYear;
  const monthlyTrend = MONTH_SHORT_LABELS.map((label, idx) => ({
    month: idx + 1,
    label,
    couples: 0,
    certificates: 0,
  }));

  for (const cp of liveCouples) {
    const muni = muniMap.get(cp.municipalityId);
    if (municipalityFilter !== 'all' && cp.municipalityId !== municipalityFilter) continue;
    if (districtFilter !== 'all' && muni?.district !== districtFilter) continue;
    const refDate = getCoupleReferenceDate(cp);
    if (refDate && refDate.getFullYear() === trendYear) {
      const mIdx = refDate.getMonth();
      if (monthlyTrend[mIdx]) {
        monthlyTrend[mIdx].couples += 1;
      }
    }
  }
  for (const cp of livePmcCouples) {
    const muni = muniMap.get(cp.municipalityId);
    if (municipalityFilter !== 'all' && cp.municipalityId !== municipalityFilter) continue;
    if (districtFilter !== 'all' && muni?.district !== districtFilter) continue;
    const pmcIso = getPmcCertifiedDateIso(cp);
    if (pmcIso) {
      const d = new Date(pmcIso);
      if (!Number.isNaN(d.getTime()) && d.getFullYear() === trendYear) {
        const mIdx = d.getMonth();
        if (monthlyTrend[mIdx]) {
          monthlyTrend[mIdx].certificates += 1;
        }
      }
    }
  }

  for (const cp of scopedCouples) {
    activeMuniIds.add(cp.municipalityId);
    certificatesIssued += 1;
    completedPmoc += 1;
    if (cp.scheduledSessionId || cp.status === 'Scheduled') {
      scheduledCouples += 1;
    }
    if (cp.intake.part2GroomSubmittedAt && cp.intake.part2BrideSubmittedAt) {
      part2CompletedCouples += 1;
    }

    const ages = resolveQuickPartnerAges(cp);
    if (typeof ages.groomAge === 'number' && ages.groomAge >= 15 && ages.groomAge <= 110) {
      groomAges.push(ages.groomAge);
      const idx = AGE_BRACKETS.findIndex(
        (b) => ages.groomAge! >= b.min && ages.groomAge! <= b.max
      );
      if (idx >= 0) ageCounts[idx].groom += 1;
    }
    if (typeof ages.brideAge === 'number' && ages.brideAge >= 15 && ages.brideAge <= 110) {
      brideAges.push(ages.brideAge);
      const idx = AGE_BRACKETS.findIndex(
        (b) => ages.brideAge! >= b.min && ages.brideAge! <= b.max
      );
      if (idx >= 0) ageCounts[idx].bride += 1;
    }
    if (
      (typeof ages.groomAge === 'number' && ages.groomAge <= 25) ||
      (typeof ages.brideAge === 'number' && ages.brideAge <= 25)
    ) {
      youthCouplesCount += 1;
    }

    if (currentAddressField) {
      const gBag = cp.intake.groomAnswers || {};
      const bBag = cp.intake.brideAnswers || {};
      const gMeta =
        gBag.__addressMeta && typeof gBag.__addressMeta === 'object'
          ? gBag.__addressMeta[currentAddressField.id]
          : undefined;
      const bMeta =
        bBag.__addressMeta && typeof bBag.__addressMeta === 'object'
          ? bBag.__addressMeta[currentAddressField.id]
          : undefined;
      const gClass = classifyAddressUrbanRural(gBag[currentAddressField.id], gMeta, municipalities);
      const bClass = classifyAddressUrbanRural(bBag[currentAddressField.id], bMeta, municipalities);
      if (gClass === 'Urban') {
        urbanRural.urban.groom += 1;
        urbanRural.urban.total += 1;
      } else if (gClass === 'Rural') {
        urbanRural.rural.groom += 1;
        urbanRural.rural.total += 1;
      }
      if (bClass === 'Urban') {
        urbanRural.urban.bride += 1;
        urbanRural.urban.total += 1;
      } else if (bClass === 'Rural') {
        urbanRural.rural.bride += 1;
        urbanRural.rural.total += 1;
      }
    }
  }

  const avgGroomAge =
    groomAges.length > 0
      ? Number((groomAges.reduce((a, b) => a + b, 0) / groomAges.length).toFixed(1))
      : null;
  const avgBrideAge =
    brideAges.length > 0
      ? Number((brideAges.reduce((a, b) => a + b, 0) / brideAges.length).toFixed(1))
      : null;

  // District & Municipality Stats (across timeFilteredCouples so full map stays rich & interactive)
  const muniStatMap = new Map<
    string,
    { municipalityId: string; name: string; district: string; couples: number; completed: number; certificates: number }
  >();
  for (const m of municipalities) {
    muniStatMap.set(m.id, {
      municipalityId: m.id,
      name: m.name,
      district: m.district,
      couples: 0,
      completed: 0,
      certificates: 0,
    });
  }
  const districtStatMap = new Map<
    string,
    { district: string; couples: number; completed: number; certificates: number }
  >();

  for (const cp of timeFilteredCouples) {
    const muni = muniMap.get(cp.municipalityId);
    if (!muni) continue;
    const hasCert = Boolean(
      (cp.orientationCertificate && !cp.orientationCertificate.revokedAt) ||
        (cp.counselingCertificate && !cp.counselingCertificate.revokedAt) ||
        (cp.certificate && !cp.certificate.revokedAt)
    );
    const attended = Boolean(
      cp.intake.sessionAttendance?.orientationAttended ||
        cp.intake.sessionAttendance?.counselingAttended
    );
    const isDone = hasCert || attended || cp.status === 'Completed' || cp.status === 'Certificate Issued';

    const mEntry = muniStatMap.get(muni.id);
    if (mEntry) {
      mEntry.couples += 1;
      if (isDone) mEntry.completed += 1;
      if (hasCert) mEntry.certificates += 1;
    }

    const dEntry = districtStatMap.get(muni.district) || {
      district: muni.district,
      couples: 0,
      completed: 0,
      certificates: 0,
    };
    dEntry.couples += 1;
    if (isDone) dEntry.completed += 1;
    if (hasCert) dEntry.certificates += 1;
    districtStatMap.set(muni.district, dEntry);
  }

  // Strictly checked non-PII Part 1 & Part 2 Question Stats
  const questionStats: PublicDashboardQuestionStat[] = [];
  const dashboardFields = (form?.fields || []).filter((f) => isQuestionIncludedInDashboard(f));

  for (const field of dashboardFields) {
    const stage = getFieldStage(field);
    let groomResponses = 0;
    let brideResponses = 0;

    if (field.type === 'likert_matrix') {
      const mCfg = getMatrixConfig(field);
      const stmtMap = new Map<
        string,
        {
          statement: string;
          totalResponses: number;
          ratings: Map<string, { label: string; groom: number; bride: number }>;
        }
      >();
      for (const stmt of mCfg.statements.map((s) => s.trim()).filter(Boolean)) {
        const rMap = new Map<string, { label: string; groom: number; bride: number }>();
        for (const opt of mCfg.scaleOptions) {
          rMap.set(opt.toLowerCase(), { label: opt, groom: 0, bride: 0 });
        }
        stmtMap.set(stmt.toLowerCase(), { statement: stmt, totalResponses: 0, ratings: rMap });
      }

      for (const cp of scopedCouples) {
        const gBag =
          stage === 'part2_office_exam'
            ? cp.intake.part2GroomAnswers || {}
            : cp.intake.groomAnswers || {};
        const bBag =
          stage === 'part2_office_exam'
            ? cp.intake.part2BrideAnswers || {}
            : cp.intake.brideAnswers || {};

        const recordPartner = (rawObj: unknown, who: 'groom' | 'bride') => {
          const parsed = parseMatrixAnswerValue(rawObj);
          const entries = Object.entries(parsed).filter(([, e]) => Boolean(e?.rating?.trim()));
          if (entries.length === 0) return;
          if (who === 'groom') groomResponses += 1;
          else brideResponses += 1;

          for (const [stmtRaw, entry] of entries) {
            const stmtClean = stmtRaw.trim();
            if (!stmtClean) continue;
            const stmtKey = stmtClean.toLowerCase();
            let bucket = stmtMap.get(stmtKey);
            if (!bucket) {
              const rMap = new Map<string, { label: string; groom: number; bride: number }>();
              for (const opt of mCfg.scaleOptions) {
                rMap.set(opt.toLowerCase(), { label: opt, groom: 0, bride: 0 });
              }
              bucket = { statement: stmtClean, totalResponses: 0, ratings: rMap };
              stmtMap.set(stmtKey, bucket);
            }
            const ratingLabel = entry.rating.trim();
            const rKey = ratingLabel.toLowerCase();
            const rBucket = bucket.ratings.get(rKey) || { label: ratingLabel, groom: 0, bride: 0 };
            if (who === 'groom') rBucket.groom += 1;
            else rBucket.bride += 1;
            bucket.ratings.set(rKey, rBucket);
            bucket.totalResponses += 1;
          }
        };

        recordPartner(gBag[field.id], 'groom');
        recordPartner(bBag[field.id], 'bride');
      }

      const totalRespondents = groomResponses + brideResponses;
      const suppressedForPrivacy =
        stage === 'part2_office_exam' &&
        totalRespondents > 0 &&
        totalRespondents < PUBLIC_PART2_MIN_RESPONDENTS;

      const matrixStatements: PublicDashboardMatrixStatementStat[] = suppressedForPrivacy
        ? []
        : Array.from(stmtMap.values()).map((st) => ({
            statement: st.statement,
            totalResponses: st.totalResponses,
            ratings: Array.from(st.ratings.values()).map((r) => ({
              label: r.label,
              groom: r.groom,
              bride: r.bride,
              total: r.groom + r.bride,
            })),
          }));

      questionStats.push({
        id: field.id,
        label: field.label,
        stage,
        category: field.category,
        type: field.type,
        groomResponses: suppressedForPrivacy ? 0 : groomResponses,
        brideResponses: suppressedForPrivacy ? 0 : brideResponses,
        totalRespondents,
        suppressedForPrivacy,
        options: [],
        matrixStatements,
      });
      continue;
    }

    const optCounts = new Map<string, { label: string; groom: number; bride: number }>();
    if (Array.isArray(field.options)) {
      for (const opt of field.options) {
        const clean = opt.trim();
        if (clean) optCounts.set(clean.toLowerCase(), { label: clean, groom: 0, bride: 0 });
      }
    } else if (field.type === 'yes_no') {
      optCounts.set('yes', { label: 'Yes', groom: 0, bride: 0 });
      optCounts.set('no', { label: 'No', groom: 0, bride: 0 });
    } else if (field.type === 'scale_1_5') {
      for (const n of ['1', '2', '3', '4', '5']) {
        optCounts.set(n, { label: n, groom: 0, bride: 0 });
      }
    }

    for (const cp of scopedCouples) {
      const gBag =
        stage === 'part2_office_exam'
          ? cp.intake.part2GroomAnswers || {}
          : cp.intake.groomAnswers || {};
      const bBag =
        stage === 'part2_office_exam'
          ? cp.intake.part2BrideAnswers || {}
          : cp.intake.brideAnswers || {};

      const gLabels =
        field.type === 'address_ph_foreign'
          ? (() => {
              const gMeta =
                gBag.__addressMeta && typeof gBag.__addressMeta === 'object'
                  ? gBag.__addressMeta[field.id]
                  : undefined;
              const safe = sanitizeAddressForDashboard(
                gBag[field.id],
                gMeta,
                selectedMuniNameForAddr
              );
              return safe ? [safe] : [];
            })()
          : extractAnswerLabels(gBag[field.id]);
      const bLabels =
        field.type === 'address_ph_foreign'
          ? (() => {
              const bMeta =
                bBag.__addressMeta && typeof bBag.__addressMeta === 'object'
                  ? bBag.__addressMeta[field.id]
                  : undefined;
              const safe = sanitizeAddressForDashboard(
                bBag[field.id],
                bMeta,
                selectedMuniNameForAddr
              );
              return safe ? [safe] : [];
            })()
          : extractAnswerLabels(bBag[field.id]);

      if (gLabels.length > 0) {
        groomResponses += 1;
        for (const lbl of gLabels) {
          const key = lbl.toLowerCase();
          const cur = optCounts.get(key) || { label: lbl, groom: 0, bride: 0 };
          cur.groom += 1;
          optCounts.set(key, cur);
        }
      }
      if (bLabels.length > 0) {
        brideResponses += 1;
        for (const lbl of bLabels) {
          const key = lbl.toLowerCase();
          const cur = optCounts.get(key) || { label: lbl, groom: 0, bride: 0 };
          cur.bride += 1;
          optCounts.set(key, cur);
        }
      }
    }

    const totalRespondents = groomResponses + brideResponses;
    const suppressedForPrivacy =
      stage === 'part2_office_exam' &&
      totalRespondents > 0 &&
      totalRespondents < PUBLIC_PART2_MIN_RESPONDENTS;

    const options: PublicDashboardOptionCount[] = suppressedForPrivacy
      ? []
      : Array.from(optCounts.values())
          .map((o) => ({
            label: o.label,
            groom: o.groom,
            bride: o.bride,
            total: o.groom + o.bride,
          }))
          .filter((o) => o.total > 0)
          .sort((a, b) => b.total - a.total);

    questionStats.push({
      id: field.id,
      label: field.label,
      stage,
      category: field.category,
      type: field.type,
      groomResponses: suppressedForPrivacy ? 0 : groomResponses,
      brideResponses: suppressedForPrivacy ? 0 : brideResponses,
      totalRespondents,
      suppressedForPrivacy,
      options,
    });
  }

  return {
    enabled,
    generatedAt: new Date().toISOString(),
    filters: {
      year: yearFilter,
      month: monthFilter,
      district: districtFilter,
      municipalityId: municipalityFilter,
    },
    availableYears,
    municipalities: municipalities.map((m) => ({
      id: m.id,
      name: m.name,
      district: m.district,
    })),
    kpis: {
      totalCouples: scopedCouples.length,
      pmoCertifiedPeople: scopedCouples.length * 2,
      pmcCertifiedCouples,
      pmcCertifiedPeople: pmcCertifiedCouples * 2,
      completedPmoc,
      certificatesIssued,
      scheduledCouples,
      activeMunicipalities: activeMuniIds.size,
      totalMunicipalities: municipalities.length,
      avgGroomAge,
      avgBrideAge,
      youthCouplesCount,
      youthCouplesPct:
        scopedCouples.length > 0
          ? Math.round((youthCouplesCount / scopedCouples.length) * 100)
          : 0,
      part2CompletedCouples,
    },
    monthlyTrend,
    urbanRural,
    ageBrackets: ageCounts,
    districtStats: Array.from(districtStatMap.values()).sort((a, b) =>
      a.district.localeCompare(b.district)
    ),
    municipalityStats: Array.from(muniStatMap.values()).sort((a, b) => b.couples - a.couples),
    questionStats,
  };
}
