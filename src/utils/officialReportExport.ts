import {
  Counselor,
  CounselorLendingRecord,
  CoupleRecord,
  IssuedCertificate,
  Municipality,
  PMOCSession,
} from '../types';
import {
  isCouplePart2Completed,
  isMandatoryCounselingCouple,
  resolveCouplePartnerAges,
} from './certificateLayout';
import { resolveSessionTeamCounselors } from '../components/DistrictScheduleCalendar';

export type ReportPeriodMode = 'monthly' | 'quarterly' | 'annual' | 'custom';

export interface OfficialReportSummary {
  totalCouplesRegistered: number;
  part1Completed: number;
  part2Completed: number;
  conflictsPending: number;
  scheduledCouples: number;
  pmoAttended: number;
  mandatoryCounselingCouples: number;
  voluntaryCounselingCouples: number;
  pmcAttended: number;
  pmoCertsIssued: number;
  pmoCertsReleased: number;
  pmcCertsIssued: number;
  pmcCertsReleased: number;
  sessionsConducted: number;
  activeCounselorsCount: number;
}

export interface AgeBracketRow {
  label: string;
  legalBasis: string;
  groomCount: number;
  brideCount: number;
  totalIndividuals: number;
}

export interface MunicipalityReportRow {
  municipalityId: string;
  municipalityName: string;
  district: string;
  registeredCouples: number;
  part2Completed: number;
  sessionsHeld: number;
  pmoAttended: number;
  mandatoryPmc: number;
  pmcAttended: number;
  pmoCertsReleased: number;
  pmcCertsReleased: number;
  activeCounselors: number;
}

export interface CounselorWorkloadRow {
  counselorId: string;
  name: string;
  homeMunicipalityName: string;
  department: string;
  accreditationNumber: string;
  accreditationLevel: string;
  pmoSessions: number;
  pmcSessions: number;
  totalSessions: number;
  crossLguSessions: number;
  lentToMunicipalities: string;
}

export interface CoupleRegisterRow {
  registrationNo: string;
  registeredDate: string;
  municipalityName: string;
  district: string;
  groomName: string;
  groomAge: string;
  brideName: string;
  brideAge: string;
  status: string;
  sessionCode: string;
  sessionDate: string;
  pmoAttended: string;
  pmcCategory: string;
  pmcAttended: string;
  pmoCertControlNo: string;
  pmoReleasedDate: string;
  pmcCertControlNo: string;
  pmcReleasedDate: string;
}

export interface OfficialPMOCReportData {
  periodLabel: string;
  startDateIso: string;
  endDateIso: string;
  scopeLevel: 'Municipality' | 'District' | 'Province';
  scopeTitle: string;
  generatedAtIso: string;
  preparedByName: string;
  preparedByRole: string;
  isSandboxMode: boolean;
  summary: OfficialReportSummary;
  ageBrackets: AgeBracketRow[];
  municipalityRows: MunicipalityReportRow[];
  counselorRows: CounselorWorkloadRow[];
  coupleRows: CoupleRegisterRow[];
}

export function resolvePeriodRange(
  mode: ReportPeriodMode,
  monthValue: string, // YYYY-MM
  yearValue: number,
  quarterValue: 1 | 2 | 3 | 4,
  customStart: string,
  customEnd: string
): { startDateIso: string; endDateIso: string; periodLabel: string; fileSlug: string } {
  if (mode === 'monthly') {
    const [yStr, mStr] = (monthValue || new Date().toISOString().slice(0, 7)).split('-');
    const y = Number(yStr) || new Date().getFullYear();
    const m = Math.min(12, Math.max(1, Number(mStr) || 1));
    const lastDay = new Date(y, m, 0).getDate();
    const mm = String(m).padStart(2, '0');
    const monthName = new Date(y, m - 1, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
    return {
      startDateIso: `${y}-${mm}-01`,
      endDateIso: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
      periodLabel: monthName,
      fileSlug: `${y}-${mm}`,
    };
  }

  if (mode === 'quarterly') {
    const startMonth = (quarterValue - 1) * 3 + 1;
    const endMonth = startMonth + 2;
    const lastDay = new Date(yearValue, endMonth, 0).getDate();
    const sm = String(startMonth).padStart(2, '0');
    const em = String(endMonth).padStart(2, '0');
    const qLabels: Record<1 | 2 | 3 | 4, string> = {
      1: 'Q1 (January – March)',
      2: 'Q2 (April – June)',
      3: 'Q3 (July – September)',
      4: 'Q4 (October – December)',
    };
    return {
      startDateIso: `${yearValue}-${sm}-01`,
      endDateIso: `${yearValue}-${em}-${String(lastDay).padStart(2, '0')}`,
      periodLabel: `${qLabels[quarterValue]} ${yearValue}`,
      fileSlug: `${yearValue}-Q${quarterValue}`,
    };
  }

  if (mode === 'annual') {
    return {
      startDateIso: `${yearValue}-01-01`,
      endDateIso: `${yearValue}-12-31`,
      periodLabel: `Annual Report — CY ${yearValue}`,
      fileSlug: `CY-${yearValue}`,
    };
  }

  const s = customStart || new Date().toISOString().slice(0, 10);
  const e = customEnd && customEnd >= s ? customEnd : s;
  return {
    startDateIso: s,
    endDateIso: e,
    periodLabel: `${s} to ${e}`,
    fileSlug: `${s}_to_${e}`,
  };
}

function toIsoDateOnly(raw?: string | null): string {
  if (!raw) return '';
  return raw.slice(0, 10);
}

function isDateWithinRange(iso: string, startIso: string, endIso: string): boolean {
  if (!iso || iso.length < 10) return false;
  const d = iso.slice(0, 10);
  return d >= startIso && d <= endIso;
}

function getActiveCert(couple: CoupleRecord, certType: 'orientation' | 'counseling'): IssuedCertificate | null {
  if (certType === 'orientation') {
    const primary = couple.orientationCertificate;
    if (primary && !primary.revokedAt) return primary;
    const legacy = couple.certificate;
    if (legacy && !legacy.revokedAt && legacy.certificateType !== 'counseling') {
      return legacy;
    }
    return null;
  }

  const primary = couple.counselingCertificate;
  if (primary && !primary.revokedAt) return primary;
  const legacy = couple.certificate;
  if (legacy && !legacy.revokedAt && legacy.certificateType === 'counseling') {
    return legacy;
  }
  return null;
}

export function buildOfficialPMOCReport(params: {
  municipalities: Municipality[];
  allMunicipalities: Municipality[];
  couples: CoupleRecord[];
  sessions: PMOCSession[];
  counselors: Counselor[];
  counselorLendings: CounselorLendingRecord[];
  startDateIso: string;
  endDateIso: string;
  periodLabel: string;
  scopeLevel: 'Municipality' | 'District' | 'Province';
  scopeTitle: string;
  preparedByName: string;
  preparedByRole: string;
  isSandboxMode: boolean;
}): OfficialPMOCReportData {
  const {
    municipalities,
    allMunicipalities,
    couples,
    sessions,
    counselors,
    counselorLendings,
    startDateIso,
    endDateIso,
    periodLabel,
    scopeLevel,
    scopeTitle,
    preparedByName,
    preparedByRole,
    isSandboxMode,
  } = params;

  const scopedMuniIds = new Set(municipalities.map((m) => m.id));
  const muniById = new Map(allMunicipalities.map((m) => [m.id, m]));
  const sessionById = new Map(sessions.map((s) => [s.id, s]));

  // Approved, non-cancelled sessions in scope within the reporting date range
  const periodSessions = sessions.filter(
    (s) =>
      scopedMuniIds.has(s.municipalityId) &&
      !s.pendingApproval &&
      s.status !== 'Cancelled' &&
      isDateWithinRange(s.date, startDateIso, endDateIso)
  );

  // Couples in scope whose registration, scheduled session, or certificate issuance/print falls in range
  const scopedCouplesAll = couples.filter((c) => scopedMuniIds.has(c.municipalityId));
  const periodCouples = scopedCouplesAll.filter((c) => {
    const regDate = toIsoDateOnly(c.createdAt);
    if (isDateWithinRange(regDate, startDateIso, endDateIso)) return true;

    const sess =
      (c.scheduledSessionId ? sessionById.get(c.scheduledSessionId) : undefined) ||
      sessions.find((s) => s.enrolledCoupleIds.includes(c.id));
    if (sess && isDateWithinRange(sess.date, startDateIso, endDateIso)) return true;

    const certs = [
      c.orientationCertificate,
      c.counselingCertificate,
      c.certificate,
    ].filter((cert): cert is IssuedCertificate => Boolean(cert && !cert.revokedAt));
    for (const cert of certs) {
      if (
        isDateWithinRange(toIsoDateOnly(cert.issuedAt), startDateIso, endDateIso) ||
        isDateWithinRange(toIsoDateOnly(cert.printedAt), startDateIso, endDateIso)
      ) {
        return true;
      }
    }
    return false;
  });

  // Age bracket counters
  const brackets = [
    { key: '18-20', label: '18 – 20 years old', legalBasis: 'Parental Consent + Mandatory PMC', groomCount: 0, brideCount: 0 },
    { key: '21-24', label: '21 – 24 years old', legalBasis: 'Parental Advice + Mandatory PMC', groomCount: 0, brideCount: 0 },
    { key: '25', label: '25 years old', legalBasis: 'Mandatory Afternoon Counseling (PMC)', groomCount: 0, brideCount: 0 },
    { key: '26+', label: '26 years old & above', legalBasis: 'Standard Morning Orientation (PMO)', groomCount: 0, brideCount: 0 },
    { key: 'unknown', label: 'Age Not Yet Recorded', legalBasis: 'Pending Part 1 Birth Date', groomCount: 0, brideCount: 0 },
  ];

  const tallyAge = (age: number | null, party: 'groom' | 'bride') => {
    let idx = 4;
    if (age !== null) {
      if (age <= 20) idx = 0;
      else if (age <= 24) idx = 1;
      else if (age === 25) idx = 2;
      else idx = 3;
    }
    if (party === 'groom') brackets[idx].groomCount += 1;
    else brackets[idx].brideCount += 1;
  };

  let part1Completed = 0;
  let part2Completed = 0;
  let conflictsPending = 0;
  let scheduledCouples = 0;
  let pmoAttended = 0;
  let mandatoryCounselingCouples = 0;
  let voluntaryCounselingCouples = 0;
  let pmcAttended = 0;
  let pmoCertsIssued = 0;
  let pmoCertsReleased = 0;
  let pmcCertsIssued = 0;
  let pmcCertsReleased = 0;

  const muniStatsMap = new Map<string, MunicipalityReportRow>();
  for (const m of municipalities) {
    muniStatsMap.set(m.id, {
      municipalityId: m.id,
      municipalityName: m.name,
      district: m.district,
      registeredCouples: 0,
      part2Completed: 0,
      sessionsHeld: 0,
      pmoAttended: 0,
      mandatoryPmc: 0,
      pmcAttended: 0,
      pmoCertsReleased: 0,
      pmcCertsReleased: 0,
      activeCounselors: counselors.filter((c) => c.municipalityId === m.id && c.status === 'Active')
        .length,
    });
  }

  for (const s of periodSessions) {
    const row = muniStatsMap.get(s.municipalityId);
    if (row) row.sessionsHeld += 1;
  }

  const coupleRows: CoupleRegisterRow[] = [];

  for (const cp of periodCouples) {
    const mRow = muniStatsMap.get(cp.municipalityId);
    const muni = muniById.get(cp.municipalityId);
    const sess =
      (cp.scheduledSessionId ? sessionById.get(cp.scheduledSessionId) : undefined) ||
      sessions.find((s) => s.enrolledCoupleIds.includes(cp.id)) ||
      null;
    const refDate = sess?.date ? new Date(`${sess.date}T12:00:00`) : new Date();
    const ages = resolveCouplePartnerAges(cp, refDate);
    tallyAge(ages.groomAge, 'groom');
    tallyAge(ages.brideAge, 'bride');

    const p1Done = Boolean(cp.intake.groomSubmittedAt && cp.intake.brideSubmittedAt);
    const p2Done = isCouplePart2Completed(cp);
    const isConflict = cp.status === 'Conflict Detected';
    const isScheduled = Boolean(sess);
    const att = cp.intake.sessionAttendance;
    const isPmoAttended = Boolean(att?.orientationAttended);
    const isMandatoryPmc = isMandatoryCounselingCouple(cp, refDate);
    const isVoluntaryPmc = !isMandatoryPmc && Boolean(att?.counselingAssigned || att?.counselingAttended);
    const isPmcAttended = Boolean(att?.counselingAttended);

    const pmoCert = getActiveCert(cp, 'orientation');
    const pmcCert = getActiveCert(cp, 'counseling');

    if (p1Done) part1Completed += 1;
    if (p2Done) part2Completed += 1;
    if (isConflict) conflictsPending += 1;
    if (isScheduled) scheduledCouples += 1;
    if (isPmoAttended) pmoAttended += 1;
    if (isMandatoryPmc) mandatoryCounselingCouples += 1;
    if (isVoluntaryPmc) voluntaryCounselingCouples += 1;
    if (isPmcAttended) pmcAttended += 1;
    if (pmoCert) pmoCertsIssued += 1;
    if (pmoCert?.printedAt) pmoCertsReleased += 1;
    if (pmcCert) pmcCertsIssued += 1;
    if (pmcCert?.printedAt) pmcCertsReleased += 1;

    if (mRow) {
      mRow.registeredCouples += 1;
      if (p2Done) mRow.part2Completed += 1;
      if (isPmoAttended) mRow.pmoAttended += 1;
      if (isMandatoryPmc) mRow.mandatoryPmc += 1;
      if (isPmcAttended) mRow.pmcAttended += 1;
      if (pmoCert?.printedAt) mRow.pmoCertsReleased += 1;
      if (pmcCert?.printedAt) mRow.pmcCertsReleased += 1;
    }

    coupleRows.push({
      registrationNo: cp.registrationNo,
      registeredDate: toIsoDateOnly(cp.createdAt),
      municipalityName: muni?.name || 'Unknown LGU',
      district: muni?.district || '—',
      groomName: cp.groomLabel,
      groomAge: ages.groomAge !== null ? String(ages.groomAge) : '—',
      brideName: cp.brideLabel,
      brideAge: ages.brideAge !== null ? String(ages.brideAge) : '—',
      status: cp.status,
      sessionCode: sess?.sessionCode || 'Unscheduled',
      sessionDate: sess?.date || '—',
      pmoAttended: isPmoAttended ? 'Yes' : 'No',
      pmcCategory: isMandatoryPmc
        ? 'Mandatory (<=25)'
        : isVoluntaryPmc
        ? 'Moved / Voluntary'
        : 'Not Required',
      pmcAttended: isPmcAttended ? 'Yes' : 'No',
      pmoCertControlNo: pmoCert?.controlNumber || '—',
      pmoReleasedDate: pmoCert?.printedAt ? toIsoDateOnly(pmoCert.printedAt) : '—',
      pmcCertControlNo: pmcCert?.controlNumber || '—',
      pmcReleasedDate: pmcCert?.printedAt ? toIsoDateOnly(pmcCert.printedAt) : '—',
    });
  }

  coupleRows.sort((a, b) => {
    if (a.municipalityName !== b.municipalityName) {
      return a.municipalityName.localeCompare(b.municipalityName);
    }
    return b.registeredDate.localeCompare(a.registeredDate);
  });

  // Counselor workload across periodSessions (including cross-LGU counselors serving in scope)
  const counselorStatsMap = new Map<
    string,
    { pmo: number; pmc: number; totalSet: Set<string>; crossLguSet: Set<string> }
  >();

  const ensureStat = (cid: string) => {
    let st = counselorStatsMap.get(cid);
    if (!st) {
      st = { pmo: 0, pmc: 0, totalSet: new Set(), crossLguSet: new Set() };
      counselorStatsMap.set(cid, st);
    }
    return st;
  };

  for (const s of periodSessions) {
    const team = resolveSessionTeamCounselors(s, counselors);
    for (const c of team.orientation) {
      const st = ensureStat(c.id);
      st.pmo += 1;
      st.totalSet.add(s.id);
      if (c.municipalityId !== s.municipalityId) st.crossLguSet.add(s.id);
    }
    for (const c of team.counseling) {
      const st = ensureStat(c.id);
      st.pmc += 1;
      st.totalSet.add(s.id);
      if (c.municipalityId !== s.municipalityId) st.crossLguSet.add(s.id);
    }
  }

  const lentMapByCounselor = new Map<string, string[]>();
  for (const l of counselorLendings) {
    const targetName = muniById.get(l.toMunicipalityId)?.name;
    if (!targetName) continue;
    const arr = lentMapByCounselor.get(l.counselorId) || [];
    if (!arr.includes(targetName)) arr.push(targetName);
    lentMapByCounselor.set(l.counselorId, arr);
  }

  const relevantCounselors = counselors.filter(
    (c) =>
      (scopedMuniIds.has(c.municipalityId) && c.status === 'Active') ||
      counselorStatsMap.has(c.id) ||
      counselorLendings.some((l) => l.counselorId === c.id && scopedMuniIds.has(l.toMunicipalityId))
  );

  const counselorRows: CounselorWorkloadRow[] = relevantCounselors
    .map((c) => {
      const st = counselorStatsMap.get(c.id);
      const homeMuni = muniById.get(c.municipalityId);
      const lentTargets = lentMapByCounselor.get(c.id) || [];
      return {
        counselorId: c.id,
        name: c.name,
        homeMunicipalityName: homeMuni?.name || 'Unknown LGU',
        department: c.department,
        accreditationNumber: c.accreditationNumber || '—',
        accreditationLevel: c.accreditationLevel,
        pmoSessions: st?.pmo || 0,
        pmcSessions: st?.pmc || 0,
        totalSessions: st?.totalSet.size || 0,
        crossLguSessions: st?.crossLguSet.size || 0,
        lentToMunicipalities: lentTargets.length > 0 ? lentTargets.join(', ') : '—',
      };
    })
    .sort((a, b) => {
      if (b.totalSessions !== a.totalSessions) return b.totalSessions - a.totalSessions;
      return a.name.localeCompare(b.name);
    });

  const municipalityRows = Array.from(muniStatsMap.values()).sort((a, b) => {
    if (a.district !== b.district) return a.district.localeCompare(b.district);
    return a.municipalityName.localeCompare(b.municipalityName);
  });

  const activeCounselorsCount = counselors.filter(
    (c) => scopedMuniIds.has(c.municipalityId) && c.status === 'Active'
  ).length;

  return {
    periodLabel,
    startDateIso,
    endDateIso,
    scopeLevel,
    scopeTitle,
    generatedAtIso: new Date().toISOString(),
    preparedByName,
    preparedByRole,
    isSandboxMode,
    summary: {
      totalCouplesRegistered: periodCouples.length,
      part1Completed,
      part2Completed,
      conflictsPending,
      scheduledCouples,
      pmoAttended,
      mandatoryCounselingCouples,
      voluntaryCounselingCouples,
      pmcAttended,
      pmoCertsIssued,
      pmoCertsReleased,
      pmcCertsIssued,
      pmcCertsReleased,
      sessionsConducted: periodSessions.length,
      activeCounselorsCount,
    },
    ageBrackets: brackets.map((b) => ({
      label: b.label,
      legalBasis: b.legalBasis,
      groomCount: b.groomCount,
      brideCount: b.brideCount,
      totalIndividuals: b.groomCount + b.brideCount,
    })),
    municipalityRows,
    counselorRows,
    coupleRows,
  };
}

// ============================================================================
// FORMULA-INJECTION SAFE CSV + SPEC-COMPLIANT MULTI-SHEET OOXML (.XLSX) WRITER
// ============================================================================

function neutralizeSpreadsheetCell(val: string | number): string | number {
  if (typeof val === 'number') return val;
  const s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function escapeCsvField(val: string | number): string {
  const safe = String(neutralizeSpreadsheetCell(val));
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function sanitizeFilenameSegment(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

export function downloadCsvRows(
  headers: string[],
  rows: (string | number)[][],
  filename: string
): void {
  const lines = [
    headers.map(escapeCsvField).join(','),
    ...rows.map((r) => r.map(escapeCsvField).join(',')),
  ];
  const csvText = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, filename);
}

export function downloadOfficialReportCsv(
  report: OfficialPMOCReportData,
  fileSlug: string
): void {
  const headers = [
    'Registration No.',
    'Registered Date',
    'Municipality',
    'District',
    'Groom Name',
    'Groom Age',
    'Bride Name',
    'Bride Age',
    'Case Status',
    'PMOC Session Code',
    'Session Date',
    'PMO Attended',
    'Afternoon PMC Track',
    'PMC Attended',
    'PMO Cert Control No.',
    'PMO Released Date',
    'PMC Cert Control No.',
    'PMC Released Date',
  ];
  const rows = report.coupleRows.map((r) => [
    r.registrationNo,
    r.registeredDate,
    r.municipalityName,
    r.district,
    r.groomName,
    r.groomAge,
    r.brideName,
    r.brideAge,
    r.status,
    r.sessionCode,
    r.sessionDate,
    r.pmoAttended,
    r.pmcCategory,
    r.pmcAttended,
    r.pmoCertControlNo,
    r.pmoReleasedDate,
    r.pmcCertControlNo,
    r.pmcReleasedDate,
  ]);
  const scopeSlug = sanitizeFilenameSegment(report.scopeTitle);
  downloadCsvRows(headers, rows, `iUPOD_PMOC_Register_${scopeSlug}_${fileSlug}.csv`);
}

// --- Minimal spec-compliant OOXML (.xlsx) multi-sheet generator (zero warnings) ---

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colIndexToLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

interface XlsxSheetSpec {
  name: string;
  rows: { cells: (string | number)[]; style?: 'title' | 'header' | 'total' | 'normal' }[];
  colWidths?: number[];
}

function buildWorksheetXml(sheet: XlsxSheetSpec): string {
  const colsXml = sheet.colWidths?.length
    ? `<cols>${sheet.colWidths
        .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
        .join('')}</cols>`
    : '';

  const styleIndexMap: Record<NonNullable<XlsxSheetSpec['rows'][number]['style']>, number> = {
    normal: 0,
    title: 1,
    header: 2,
    total: 3,
  };

  const rowsXml = sheet.rows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const sIdx = styleIndexMap[row.style || 'normal'];
      const cellsXml = row.cells
        .map((rawVal, cIdx) => {
          const ref = `${colIndexToLetter(cIdx)}${rNum}`;
          const safe = neutralizeSpreadsheetCell(rawVal);
          if (typeof safe === 'number' && Number.isFinite(safe)) {
            return `<c r="${ref}" s="${sIdx}"><v>${safe}</v></c>`;
          }
          const txt = escapeXml(String(safe));
          return `<c r="${ref}" s="${sIdx}" t="inlineStr"><is><t>${txt}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    colsXml +
    `<sheetData>${rowsXml}</sheetData>` +
    `</worksheet>`
  );
}

// CRC-32 table for ZIP archive assembly (STORE method)
const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBytes(entries: { path: string; content: string }[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const dataBytes = encoder.encode(entry.content);
    const checksum = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // Compression: STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLength);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

function createXlsxBlob(sheets: XlsxSheetSpec[]): Blob {
  const safeSheets = sheets.map((s, idx) => ({
    ...s,
    name:
      s.name
        .replace(/[\\/*?:[\]]/g, ' ')
        .trim()
        .slice(0, 31) || `Sheet${idx + 1}`,
  }));

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    safeSheets
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      )
      .join('') +
    `</Types>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets>` +
    safeSheets
      .map(
        (s, i) =>
          `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
      )
      .join('') +
    `</sheets></workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    safeSheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
      )
      .join('') +
    `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  // 4 clean styles: 0=Normal, 1=Title bold 13pt, 2=Header bold slate fill, 3=Totals bold soft fill
  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="4">` +
    `<font><sz val="10"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="13"/><color rgb="FF0F172A"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="4">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/><bgColor indexed="64"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="2">` +
    `<border><left/><right/><top/><bottom/><diagonal/></border>` +
    `<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>` +
    `</borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="4">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0"/>` +
    `<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0"/>` +
    `</cellXfs>` +
    `</styleSheet>`;

  const entries: { path: string; content: string }[] = [
    { path: '[Content_Types].xml', content: contentTypesXml },
    { path: '_rels/.rels', content: rootRelsXml },
    { path: 'xl/workbook.xml', content: workbookXml },
    { path: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { path: 'xl/styles.xml', content: stylesXml },
    ...safeSheets.map((s, i) => ({
      path: `xl/worksheets/sheet${i + 1}.xml`,
      content: buildWorksheetXml(s),
    })),
  ];

  const zipBytes = buildZipBytes(entries);
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  return new Blob([copy], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function downloadOfficialReportXlsx(
  report: OfficialPMOCReportData,
  fileSlug: string
): void {
  const s = report.summary;
  const totalGrooms = report.ageBrackets.reduce((acc, r) => acc + r.groomCount, 0);
  const totalBrides = report.ageBrackets.reduce((acc, r) => acc + r.brideCount, 0);

  const summarySheet: XlsxSheetSpec = {
    name: 'Monthly Summary',
    colWidths: [38, 22, 34, 18],
    rows: [
      { cells: ['REPUBLIC OF THE PHILIPPINES — PROVINCE OF ILOILO'], style: 'title' },
      {
        cells: ['i-UPOD OFFICIAL PMOC ACCOMPLISHMENT REPORT'],
        style: 'title',
      },
      {
        cells: [
          'Coverage Scope',
          `${report.scopeLevel}: ${report.scopeTitle}`,
          'Reporting Period',
          report.periodLabel,
        ],
      },
      {
        cells: [
          'Date Range',
          `${report.startDateIso} to ${report.endDateIso}`,
          'Data Environment',
          report.isSandboxMode ? 'SANDBOX (Practice Data)' : 'OFFICIAL LIVE',
        ],
      },
      {
        cells: [
          'Prepared By',
          `${report.preparedByName} (${report.preparedByRole})`,
          'Generated At',
          report.generatedAtIso.slice(0, 16).replace('T', ' '),
        ],
      },
      { cells: [] },
      { cells: ['EXECUTIVE PMOC INDICATOR', 'COUNT', 'NOTES / BENCHMARK'], style: 'header' },
      { cells: ['Total Couples Registered', s.totalCouplesRegistered, 'Within reporting period'] },
      { cells: ['Part 1 Profile Completed (Both Partners)', s.part1Completed, 'Matched partner records'] },
      { cells: ['Part 2 Intake Completed', s.part2Completed, 'Ready for PMOC scheduling'] },
      { cells: ['Pending Discrepancies / Conflicts', s.conflictsPending, 'Requires Encoder review'] },
      { cells: ['Couples Enrolled in PMOC Schedules', s.scheduledCouples, 'Assigned to approved sessions'] },
      { cells: ['Active PMOC Sessions Conducted', s.sessionsConducted, 'Approved, non-cancelled schedules'] },
      { cells: ['Morning Orientation (PMO) Attended', s.pmoAttended, 'Verified session attendance'] },
      { cells: ['Mandatory Counseling Couples (<=25 yrs)', s.mandatoryCounselingCouples, 'Auto-assigned Afternoon PMC'] },
      { cells: ['Voluntary / Encoder-Moved PMC Couples', s.voluntaryCounselingCouples, 'Added to Afternoon PMC'] },
      { cells: ['Afternoon Counseling (PMC) Attended', s.pmcAttended, 'Verified afternoon attendance'] },
      { cells: ['PMO Certificates Issued', s.pmoCertsIssued, 'Active control numbers minted'] },
      { cells: ['PMO Certificates Printed & Released', s.pmoCertsReleased, 'Transferred to Released archive'] },
      { cells: ['PMC Certificates Issued', s.pmcCertsIssued, 'Active control numbers minted'] },
      { cells: ['PMC Certificates Printed & Released', s.pmcCertsReleased, 'Transferred to Released archive'] },
      { cells: ['Active Accredited Partner Counselors', s.activeCounselorsCount, 'Within coverage scope'] },
      { cells: [] },
      { cells: ['AGE BRACKET (INDIVIDUAL APPLICANTS)', 'GROOMS', 'BRIDES', 'TOTAL'], style: 'header' },
      ...report.ageBrackets.map((b) => ({
        cells: [`${b.label} (${b.legalBasis})`, b.groomCount, b.brideCount, b.totalIndividuals],
      })),
      {
        cells: ['TOTAL APPLICANTS', totalGrooms, totalBrides, totalGrooms + totalBrides],
        style: 'total',
      },
    ],
  };

  const muniTotals = report.municipalityRows.reduce(
    (acc, r) => ({
      reg: acc.reg + r.registeredCouples,
      p2: acc.p2 + r.part2Completed,
      sess: acc.sess + r.sessionsHeld,
      pmo: acc.pmo + r.pmoAttended,
      mand: acc.mand + r.mandatoryPmc,
      pmc: acc.pmc + r.pmcAttended,
      pmoRel: acc.pmoRel + r.pmoCertsReleased,
      pmcRel: acc.pmcRel + r.pmcCertsReleased,
      coun: acc.coun + r.activeCounselors,
    }),
    { reg: 0, p2: 0, sess: 0, pmo: 0, mand: 0, pmc: 0, pmoRel: 0, pmcRel: 0, coun: 0 }
  );

  const municipalitySheet: XlsxSheetSpec = {
    name: 'Municipality Breakdown',
    colWidths: [24, 16, 14, 14, 13, 14, 15, 14, 15, 15, 14],
    rows: [
      {
        cells: [
          'Municipality',
          'District',
          'Registered',
          'Part 2 Done',
          'Sessions',
          'PMO Attended',
          'Mandatory <=25',
          'PMC Attended',
          'PMO Released',
          'PMC Released',
          'Counselors',
        ],
        style: 'header',
      },
      ...report.municipalityRows.map((r) => ({
        cells: [
          r.municipalityName,
          r.district,
          r.registeredCouples,
          r.part2Completed,
          r.sessionsHeld,
          r.pmoAttended,
          r.mandatoryPmc,
          r.pmcAttended,
          r.pmoCertsReleased,
          r.pmcCertsReleased,
          r.activeCounselors,
        ],
      })),
      {
        cells: [
          'TOTAL',
          `${report.municipalityRows.length} LGUs`,
          muniTotals.reg,
          muniTotals.p2,
          muniTotals.sess,
          muniTotals.pmo,
          muniTotals.mand,
          muniTotals.pmc,
          muniTotals.pmoRel,
          muniTotals.pmcRel,
          muniTotals.coun,
        ],
        style: 'total',
      },
    ],
  };

  const counselorSheet: XlsxSheetSpec = {
    name: 'Counselor Workload',
    colWidths: [28, 20, 22, 20, 20, 14, 14, 14, 15, 22],
    rows: [
      {
        cells: [
          'Counselor Name',
          'Home Municipality',
          'Partner Agency',
          'Accreditation No.',
          'Accreditation Level',
          'Morning PMO',
          'Afternoon PMC',
          'Total Sessions',
          'Cross-LGU Sessions',
          'Lent / Detailed To',
        ],
        style: 'header',
      },
      ...report.counselorRows.map((c) => ({
        cells: [
          c.name,
          c.homeMunicipalityName,
          c.department,
          c.accreditationNumber,
          c.accreditationLevel,
          c.pmoSessions,
          c.pmcSessions,
          c.totalSessions,
          c.crossLguSessions,
          c.lentToMunicipalities,
        ],
      })),
    ],
  };

  const coupleSheet: XlsxSheetSpec = {
    name: 'Couple Register',
    colWidths: [18, 14, 18, 14, 24, 10, 24, 10, 18, 18, 13, 12, 18, 12, 22, 14, 22, 14],
    rows: [
      {
        cells: [
          'Registration No.',
          'Date Registered',
          'Municipality',
          'District',
          'Groom Name',
          'Groom Age',
          'Bride Name',
          'Bride Age',
          'Status',
          'Session Code',
          'Session Date',
          'PMO Attended',
          'Afternoon PMC Track',
          'PMC Attended',
          'PMO Cert Control No.',
          'PMO Released',
          'PMC Cert Control No.',
          'PMC Released',
        ],
        style: 'header',
      },
      ...report.coupleRows.map((r) => ({
        cells: [
          r.registrationNo,
          r.registeredDate,
          r.municipalityName,
          r.district,
          r.groomName,
          r.groomAge,
          r.brideName,
          r.brideAge,
          r.status,
          r.sessionCode,
          r.sessionDate,
          r.pmoAttended,
          r.pmcCategory,
          r.pmcAttended,
          r.pmoCertControlNo,
          r.pmoReleasedDate,
          r.pmcCertControlNo,
          r.pmcReleasedDate,
        ],
      })),
    ],
  };

  const blob = createXlsxBlob([summarySheet, municipalitySheet, counselorSheet, coupleSheet]);
  const scopeSlug = sanitizeFilenameSegment(report.scopeTitle);
  triggerBlobDownload(blob, `iUPOD_PMOC_Official_Report_${scopeSlug}_${fileSlug}.xlsx`);
}
