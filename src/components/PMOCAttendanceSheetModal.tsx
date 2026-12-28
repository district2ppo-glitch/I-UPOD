import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Counselor, CoupleRecord, Municipality, PMOCSession } from '../types';
import {
  isMandatoryCounselingCouple,
  resolveCouplePartnerAges,
} from '../utils/certificateLayout';
import {
  MunicipalityLogoBadge,
  resolveSessionTeamCounselors,
} from './DistrictScheduleCalendar';
import { IupodOfficialLogo } from './IupodOfficialLogo';
import { downloadCsvRows, sanitizeFilenameSegment } from '../utils/officialReportExport';
import {
  Calendar,
  Clock,
  Download,
  FlaskConical,
  MapPin,
  Printer,
  Users,
  X,
} from 'lucide-react';

interface PMOCAttendanceSheetModalProps {
  session: PMOCSession | null;
  onClose: () => void;
  municipalities: Municipality[];
  couples: CoupleRecord[];
  counselors: Counselor[];
  isSandboxMode: boolean;
}

export const PMOCAttendanceSheetModal: React.FC<PMOCAttendanceSheetModalProps> = ({
  session,
  onClose,
  municipalities,
  couples,
  counselors,
  isSandboxMode,
}) => {
  const [blankRowsCount, setBlankRowsCount] = useState<number>(5);
  const [showAfternoonCol, setShowAfternoonCol] = useState<boolean>(true);

  useEffect(() => {
    if (!session) return;
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-official-doc');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-official-doc');
    };
  }, [session]);

  const muniById = useMemo(
    () => new Map(municipalities.map((m) => [m.id, m])),
    [municipalities]
  );

  const sessionMuni = session ? muniById.get(session.municipalityId) || null : null;

  const sessionDateRef = useMemo(() => {
    if (!session?.date) return new Date();
    const parsed = new Date(`${session.date}T12:00:00`);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }, [session?.date]);

  const enrolledCouples = useMemo(() => {
    if (!session) return [];
    const byId = new Map(couples.map((c) => [c.id, c]));
    return session.enrolledCoupleIds
      .map((id) => byId.get(id))
      .filter((c): c is CoupleRecord => Boolean(c));
  }, [session, couples]);

  const team = useMemo(() => {
    if (!session) return { orientation: [], counseling: [] };
    return resolveSessionTeamCounselors(session, counselors);
  }, [session, counselors]);

  const mandatoryOrMovedPmcCount = useMemo(() => {
    return enrolledCouples.filter(
      (cp) =>
        isMandatoryCounselingCouple(cp, sessionDateRef) ||
        Boolean(cp.intake.sessionAttendance?.counselingAssigned) ||
        Boolean(cp.intake.sessionAttendance?.counselingAttended)
    ).length;
  }, [enrolledCouples, sessionDateRef]);

  useEffect(() => {
    if (!session) return;
    const hasAfternoon =
      mandatoryOrMovedPmcCount > 0 ||
      team.counseling.length > 0 ||
      session.track.includes('Counseling');
    setShowAfternoonCol(hasAfternoon);
  }, [session?.id, mandatoryOrMovedPmcCount, team.counseling.length, session?.track]);

  if (!session || typeof document === 'undefined') return null;

  const handlePrintPdf = () => {
    document.body.classList.add('printing-official-doc');
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleDownloadCsv = () => {
    const headers = [
      '#',
      'Registration No.',
      'Groom Name',
      'Groom Age',
      'Bride Name',
      'Bride Age',
      'Afternoon PMC Requirement',
      'PMO Confirmed In-App',
      'PMC Confirmed In-App',
      'Remarks',
    ];
    const rows = enrolledCouples.map((cp, idx) => {
      const ages = resolveCouplePartnerAges(cp, sessionDateRef);
      const isMand = isMandatoryCounselingCouple(cp, sessionDateRef);
      const isMoved = !isMand && Boolean(cp.intake.sessionAttendance?.counselingAssigned);
      return [
        idx + 1,
        cp.registrationNo,
        cp.groomLabel,
        ages.groomAge ?? '',
        cp.brideLabel,
        ages.brideAge ?? '',
        isMand ? 'Mandatory (<=25)' : isMoved ? 'Moved for PMC' : 'Orientation Only',
        cp.intake.sessionAttendance?.orientationAttended ? 'Yes' : 'No',
        cp.intake.sessionAttendance?.counselingAttended ? 'Yes' : 'No',
        cp.intake.sessionAttendance?.attendanceNotes || '',
      ];
    });
    const codeSlug = sanitizeFilenameSegment(session.sessionCode);
    downloadCsvRows(
      headers,
      rows,
      `iUPOD_Attendance_${codeSlug}_${session.date}.csv`
    );
  };

  const uniqueSignatoryCounselors = Array.from(
    new Map([...team.orientation, ...team.counseling].map((c) => [c.id, c])).values()
  );

  const blankRows = Array.from({ length: blankRowsCount }, (_, i) => enrolledCouples.length + i + 1);

  return createPortal(
    <div
      className="official-doc-print-backdrop fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="official-doc-print-shell bg-white rounded-2xl max-w-5xl w-full max-h-[94vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Controls Bar (hidden when printing) */}
        <div className="no-print px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Printer className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Printable PMOC Attendance Sheet · {session.sessionCode}</span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Ready for pen-and-ink couple signatures during Morning Orientation (PMO) and Afternoon Counseling (PMC).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0 text-xs">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
              <span>Blank Walk-In Rows:</span>
              <select
                value={blankRowsCount}
                onChange={(e) => setBlankRowsCount(Number(e.target.value))}
                className="px-2 py-1 border border-slate-300 rounded-md bg-white font-mono-tabular"
              >
                <option value={0}>0</option>
                <option value={3}>3</option>
                <option value={5}>5</option>
                <option value={10}>10</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showAfternoonCol}
                onChange={(e) => setShowAfternoonCol(e.target.checked)}
                className="accent-slate-900"
              />
              <span>Afternoon PMC Column</span>
            </label>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Roster CSV</span>
            </button>

            <button
              type="button"
              onClick={handlePrintPdf}
              className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Attendance Sheet</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg cursor-pointer"
              aria-label="Close attendance sheet"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Paper Sheet */}
        <div className="official-doc-print-scroll flex-1 overflow-y-auto bg-slate-100/80 p-4 sm:p-6">
          <article className="official-doc-print-area bg-white border border-slate-200 rounded-xl p-6 sm:p-8 max-w-4xl mx-auto space-y-5 text-slate-900 shadow-xs">
            {/* Official Header */}
            <header className="border-b-2 border-slate-900 pb-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <MunicipalityLogoBadge municipality={sessionMuni} size="md" />
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    Republic of the Philippines · Province of Iloilo · Municipality of{' '}
                    {sessionMuni?.name || 'LGU'}
                  </p>
                  <h1 className="text-base sm:text-lg font-bold text-slate-950 leading-tight mt-0.5">
                    OFFICIAL PMOC SESSION ATTENDANCE &amp; SIGN-IN SHEET
                  </h1>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Pre-Marriage Orientation (Morning) &amp; Pre-Marriage Counseling (Afternoon — Mandatory ≤25 yrs)
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0 flex flex-col items-end">
                <IupodOfficialLogo className="w-9 h-9" />
                {isSandboxMode && (
                  <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-[10px] font-bold text-amber-950">
                    <FlaskConical className="w-3 h-3" />
                    <span>SANDBOX</span>
                  </span>
                )}
              </div>
            </header>

            {/* Session Metadata Block */}
            <section className="grid grid-cols-2 sm:grid-cols-4 border border-slate-300 rounded-lg overflow-hidden divide-x divide-y divide-slate-200 text-xs">
              <div className="p-2.5">
                <p className="text-[10px] uppercase font-semibold text-slate-500">Session Code</p>
                <p className="font-mono-tabular font-bold text-slate-950 mt-0.5">
                  {session.sessionCode}
                </p>
              </div>
              <div className="p-2.5">
                <p className="text-[10px] uppercase font-semibold text-slate-500 flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> Date
                </p>
                <p className="font-mono-tabular font-bold text-slate-950 mt-0.5">{session.date}</p>
              </div>
              <div className="p-2.5">
                <p className="text-[10px] uppercase font-semibold text-slate-500 flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Time
                </p>
                <p className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                  {session.startTime} – {session.endTime}
                </p>
              </div>
              <div className="p-2.5">
                <p className="text-[10px] uppercase font-semibold text-slate-500 flex items-center gap-1">
                  <Users className="w-3 h-3" /> Roster
                </p>
                <p className="font-mono-tabular font-bold text-slate-950 mt-0.5">
                  {enrolledCouples.length} / {session.maxCapacity} enrolled
                </p>
              </div>
              <div className="p-2.5 col-span-2">
                <p className="text-[10px] uppercase font-semibold text-slate-500 flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> Venue &amp; Track
                </p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {session.venue} · <span className="font-normal text-slate-600">{session.track}</span>
                </p>
              </div>
              <div className="p-2.5 col-span-2">
                <p className="text-[10px] uppercase font-semibold text-slate-500">
                  Assigned Accredited Counselors
                </p>
                <p className="text-[11px] text-slate-900 mt-0.5">
                  <strong>PMO:</strong>{' '}
                  {team.orientation.length > 0
                    ? team.orientation
                        .map((c) => {
                          const cMuni = muniById.get(c.municipalityId);
                          return c.municipalityId !== session.municipalityId && cMuni
                            ? `${c.name} (${cMuni.name})`
                            : c.name;
                        })
                        .join(', ')
                    : 'To be assigned'}
                </p>
                {showAfternoonCol && (
                  <p className="text-[11px] text-slate-900 mt-0.5">
                    <strong>PMC:</strong>{' '}
                    {team.counseling.length > 0
                      ? team.counseling
                          .map((c) => {
                            const cMuni = muniById.get(c.municipalityId);
                            return c.municipalityId !== session.municipalityId && cMuni
                              ? `${c.name} (${cMuni.name})`
                              : c.name;
                          })
                          .join(', ')
                      : 'To be assigned'}
                  </p>
                )}
              </div>
            </section>

            {/* Numbered Couple Sign-In Table */}
            <section className="overflow-x-auto border border-slate-400 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-400 text-[11px] font-bold text-slate-800">
                    <th className="py-2.5 px-2.5 w-9 text-center border-r border-slate-300">#</th>
                    <th className="py-2.5 px-3 border-r border-slate-300">
                      Couple Name (Groom &amp; Bride) / Reg. No.
                    </th>
                    <th className="py-2.5 px-2 w-16 text-center border-r border-slate-300">
                      Ages (G/B)
                    </th>
                    <th className="py-2.5 px-2.5 w-28 border-r border-slate-300">Track</th>
                    <th className="py-2.5 px-3 w-44 border-r border-slate-300">
                      Morning PMO Signature
                      <span className="block text-[9.5px] font-normal text-slate-500">
                        Groom / Bride
                      </span>
                    </th>
                    {showAfternoonCol && (
                      <th className="py-2.5 px-3 w-44">
                        Afternoon PMC Signature
                        <span className="block text-[9.5px] font-normal text-slate-500">
                          Mandatory ≤25 / Assigned
                        </span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300">
                  {enrolledCouples.map((cp, idx) => {
                    const ages = resolveCouplePartnerAges(cp, sessionDateRef);
                    const isMand = isMandatoryCounselingCouple(cp, sessionDateRef);
                    const att = cp.intake.sessionAttendance;
                    const isMovedPmc = !isMand && Boolean(att?.counselingAssigned || att?.counselingAttended);
                    const needsPmc = isMand || isMovedPmc;

                    return (
                      <tr key={cp.id}>
                        <td className="py-3 px-2.5 text-center font-mono-tabular font-semibold text-slate-700 border-r border-slate-300">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3 border-r border-slate-300">
                          <p className="font-bold text-slate-950 leading-snug">
                            {cp.groomLabel} &amp; {cp.brideLabel}
                          </p>
                          <p className="text-[10.5px] font-mono-tabular text-slate-500 mt-0.5">
                            {cp.registrationNo}
                          </p>
                        </td>
                        <td className="py-3 px-2 text-center font-mono-tabular text-slate-800 border-r border-slate-300">
                          {ages.groomAge ?? '—'} / {ages.brideAge ?? '—'}
                        </td>
                        <td className="py-3 px-2.5 text-[11px] border-r border-slate-300">
                          {isMand ? (
                            <span className="font-bold text-amber-900">PMO + PMC (≤25)</span>
                          ) : isMovedPmc ? (
                            <span className="font-semibold text-sky-900">PMO + PMC</span>
                          ) : (
                            <span className="text-slate-700">Morning PMO</span>
                          )}
                        </td>
                        <td className="py-3 px-3 border-r border-slate-300 align-bottom">
                          <div className="space-y-2.5">
                            <div className="border-b border-dotted border-slate-400 h-4" />
                            <div className="border-b border-dotted border-slate-400 h-3" />
                          </div>
                        </td>
                        {showAfternoonCol && (
                          <td className="py-3 px-3 align-bottom">
                            {needsPmc ? (
                              <div className="space-y-2.5">
                                <div className="border-b border-dotted border-slate-400 h-4" />
                                <div className="border-b border-dotted border-slate-400 h-3" />
                              </div>
                            ) : (
                              <span className="text-[10px] text-slate-400 italic">N/A</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}

                  {blankRows.map((rowNum) => (
                    <tr key={`blank-${rowNum}`}>
                      <td className="py-3.5 px-2.5 text-center font-mono-tabular text-slate-400 border-r border-slate-300">
                        {rowNum}
                      </td>
                      <td className="py-3.5 px-3 border-r border-slate-300">
                        <div className="border-b border-dotted border-slate-300 h-4" />
                        <div className="border-b border-dotted border-slate-300 h-3.5 mt-1.5" />
                      </td>
                      <td className="py-3.5 px-2 text-center text-slate-300 border-r border-slate-300">
                        __ / __
                      </td>
                      <td className="py-3.5 px-2.5 text-[10px] text-slate-400 border-r border-slate-300">
                        Walk-In / Late
                      </td>
                      <td className="py-3.5 px-3 border-r border-slate-300">
                        <div className="border-b border-dotted border-slate-300 h-4" />
                        <div className="border-b border-dotted border-slate-300 h-3.5 mt-1.5" />
                      </td>
                      {showAfternoonCol && (
                        <td className="py-3.5 px-3">
                          <div className="border-b border-dotted border-slate-300 h-4" />
                          <div className="border-b border-dotted border-slate-300 h-3.5 mt-1.5" />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {/* Counselor Certification Signatory Footer */}
            <footer className="pt-4 border-t border-slate-300 space-y-4 text-xs">
              <p className="text-[11px] text-slate-600">
                <strong>Certification:</strong> We hereby certify that the couples who affixed their signatures above personally attended and completed the Pre-Marriage Orientation{showAfternoonCol ? ' and/or Counseling' : ''} session conducted on{' '}
                <strong className="font-mono-tabular">{session.date}</strong> at{' '}
                <strong>{session.venue}</strong>.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-2">
                {uniqueSignatoryCounselors.slice(0, 2).map((c) => (
                  <div key={c.id}>
                    <div className="mt-8 border-b border-slate-800 pb-1 font-bold text-slate-950 truncate">
                      {c.name}
                    </div>
                    <p className="text-[10.5px] text-slate-600 mt-0.5 truncate">
                      {c.department}
                      {c.accreditationNumber ? ` · ${c.accreditationNumber}` : ''}
                    </p>
                  </div>
                ))}

                {uniqueSignatoryCounselors.length === 0 && (
                  <div>
                    <div className="mt-8 border-b border-slate-800 pb-1 font-bold text-slate-400">
                      Lead Accredited Counselor
                    </div>
                    <p className="text-[10.5px] text-slate-500 mt-0.5">
                      Signature over Printed Name
                    </p>
                  </div>
                )}

                <div>
                  <div className="mt-8 border-b border-slate-800 pb-1 font-bold text-slate-950">
                    Municipal Population Officer / Encoder
                  </div>
                  <p className="text-[10.5px] text-slate-600 mt-0.5">
                    Municipality of {sessionMuni?.name || 'LGU'} · Attested by
                  </p>
                </div>
              </div>
            </footer>
          </article>
        </div>
      </div>
    </div>,
    document.body
  );
};
