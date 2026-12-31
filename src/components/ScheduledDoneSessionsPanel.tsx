import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  CertificateType,
  Counselor,
  CoupleRecord,
  Municipality,
  PMOCSession,
} from '../types';
import {
  extractPartnerArchiveDetails,
  getActiveCoupleCert,
  parseSessionDateRefManila,
  SessionArchiveEvaluation,
} from '../utils/sessionArchiveUtils';
import { resolveCouplePartnerAges } from '../utils/certificateLayout';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import {
  formatShortTrackLabel,
  formatTime12hLabel,
  getEffectivePmcStartTime,
} from '../utils/sessionScheduleUtils';
import {
  MunicipalityLogoBadge,
  resolveSessionTeamCounselors,
} from './DistrictScheduleCalendar';
import {
  Archive,
  Award,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileBadge2,
  FlaskConical,
  MapPin,
  Printer,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';

export interface ScheduledDoneSessionItem {
  session: PMOCSession;
  evalInfo: SessionArchiveEvaluation;
  municipality: Municipality | null;
  monthKey: string;
  monthLabel: string;
}

interface ScheduledDoneSessionsPanelProps {
  items: ScheduledDoneSessionItem[];
  counselors: Counselor[];
  releasedEntryByCoupleTrack: Map<string, string>;
  canPrintCertInMuni: (municipalityId: string) => boolean;
  onOpenReleasedCert: (entryId: string) => void;
  onPrintUnprintedCert: (
    couple: CoupleRecord,
    certType: CertificateType,
    session: PMOCSession
  ) => void;
  onOpenAttendanceSheet: (session: PMOCSession) => void;
}

function formatAttendanceTimestamp(iso?: string): string {
  if (!iso) return 'Recorded';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const datePart = formatDateMmDdYyyy(iso);
  try {
    const timePart = parsed.toLocaleTimeString('en-PH', {
      timeZone: 'Asia/Manila',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    return `${datePart} · ${timePart}`;
  } catch {
    return datePart;
  }
}

export const ScheduledDoneSessionsPanel: React.FC<ScheduledDoneSessionsPanelProps> = ({
  items,
  counselors,
  releasedEntryByCoupleTrack,
  canPrintCertInMuni,
  onOpenReleasedCert,
  onPrintUnprintedCert,
  onOpenAttendanceSheet,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const availableMonths = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const item of items) {
      const existing = map.get(item.monthKey);
      if (existing) existing.count += 1;
      else {
        map.set(item.monthKey, {
          key: item.monthKey,
          label: item.monthLabel,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [items]);

  useEffect(() => {
    if (selectedMonth === 'all') return;
    if (!availableMonths.some((m) => m.key === selectedMonth)) {
      setSelectedMonth('all');
    }
  }, [availableMonths, selectedMonth]);

  const filteredItems = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedMonth !== 'all' && item.monthKey !== selectedMonth) return false;
      if (!q) return true;
      const { session, municipality, evalInfo } = item;
      const team = resolveSessionTeamCounselors(session, counselors);
      const counselorNames = [...team.orientation, ...team.counseling]
        .map((c) => c.name.toLowerCase())
        .join(' ');

      if (
        session.sessionCode.toLowerCase().includes(q) ||
        session.venue.toLowerCase().includes(q) ||
        formatDateMmDdYyyy(session.date).toLowerCase().includes(q) ||
        (municipality?.name || '').toLowerCase().includes(q) ||
        item.monthLabel.toLowerCase().includes(q) ||
        counselorNames.includes(q)
      ) {
        return true;
      }

      return evalInfo.enrolledCouples.some(
        (cp) =>
          cp.groomLabel.toLowerCase().includes(q) ||
          cp.brideLabel.toLowerCase().includes(q) ||
          cp.registrationNo.toLowerCase().includes(q)
      );
    });
  }, [items, selectedMonth, deferredSearch, counselors]);

  const groupedByMonth = useMemo(() => {
    const groups: Array<{
      monthKey: string;
      monthLabel: string;
      entries: ScheduledDoneSessionItem[];
    }> = [];
    const byKey = new Map<string, ScheduledDoneSessionItem[]>();
    for (const item of filteredItems) {
      let arr = byKey.get(item.monthKey);
      if (!arr) {
        arr = [];
        byKey.set(item.monthKey, arr);
        groups.push({
          monthKey: item.monthKey,
          monthLabel: item.monthLabel,
          entries: arr,
        });
      }
      arr.push(item);
    }
    return groups;
  }, [filteredItems]);

  const kpis = useMemo(() => {
    let attendees = 0;
    let pmoVerified = 0;
    let pmcVerified = 0;
    for (const it of items) {
      attendees += it.evalInfo.enrolledCount;
      pmoVerified += it.evalInfo.pmoAttendedCount;
      pmcVerified += it.evalInfo.pmcAttendedCount;
    }
    return {
      sessionsDone: items.length,
      attendees,
      pmoVerified,
      pmcVerified,
    };
  }, [items]);

  const toggleExpand = (sessionId: string) => {
    setExpandedIds((prev) => ({ ...prev, [sessionId]: !prev[sessionId] }));
  };

  return (
    <div className="no-print space-y-5">
      {/* KPI Strip for Scheduled Done */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200">
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Schedules Completed</p>
            <p className="text-lg font-bold text-slate-900 font-mono-tabular mt-0.5">
              {kpis.sessionsDone}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Total Couples Attended</p>
            <p className="text-lg font-bold text-indigo-700 font-mono-tabular mt-0.5">
              {kpis.attendees}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">PMO Verified</p>
            <p className="text-lg font-bold text-emerald-700 font-mono-tabular mt-0.5">
              {kpis.pmoVerified}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">PMC Verified</p>
            <p className="text-lg font-bold text-sky-700 font-mono-tabular mt-0.5">
              {kpis.pmcVerified}
            </p>
          </div>
        </div>
      </div>

      {/* Filter Toolbar (Month + Search) */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative inline-flex items-center">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
            <select
              aria-label="Filter scheduled done sessions by month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800 cursor-pointer"
            >
              <option value="all">All Months ({items.length})</option>
              {availableMonths.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label} ({m.count})
                </option>
              ))}
            </select>
          </div>

          <span className="text-[11px] text-slate-500">
            Schedules transfer here automatically after 12:00 AM PH once all enrolled couples are settled.
          </span>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search session, venue, counselor, or attendee..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          />
        </div>
      </div>

      {/* Empty State or Month-Grouped Archived Sessions */}
      {groupedByMonth.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 px-6 text-center space-y-2">
          <Archive className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">
            {items.length === 0
              ? 'No completed schedules archived yet'
              : 'No archived schedules match your current filter'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {items.length === 0
              ? 'Once a PMOC schedule date ends (past midnight PH time) and every enrolled couple has confirmed PMO/PMC attendance or been reverted to the waitlist, its full attendee roster and records automatically transfer here.'
              : 'Try selecting All Months or clearing your search query.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByMonth.map((group) => (
            <div key={group.monthKey} className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  <span>{group.monthLabel}</span>
                </h2>
                <span className="text-[11px] font-mono-tabular font-semibold text-slate-500">
                  {group.entries.length}{' '}
                  {group.entries.length === 1 ? 'schedule' : 'schedules'}
                </span>
              </div>

              <div className="space-y-3.5">
                {group.entries.map(({ session, evalInfo, municipality }) => {
                  const isExpanded = Boolean(expandedIds[session.id]);
                  const team = resolveSessionTeamCounselors(session, counselors);
                  const sessionDateRef = parseSessionDateRefManila(session.date);

                  // Count printed vs pending-print certificates across attendees
                  let printedCertsCount = 0;
                  let pendingPrintCertsCount = 0;
                  for (const cp of evalInfo.enrolledCouples) {
                    const att = cp.intake?.sessionAttendance;
                    if (att?.orientationAttended) {
                      const pmoCert = getActiveCoupleCert(cp, 'orientation');
                      if (pmoCert?.printedAt) printedCertsCount += 1;
                      else pendingPrintCertsCount += 1;
                    }
                    if (att?.counselingAttended) {
                      const pmcCert = getActiveCoupleCert(cp, 'counseling');
                      if (pmcCert?.printedAt) printedCertsCount += 1;
                      else pendingPrintCertsCount += 1;
                    }
                  }

                  return (
                    <div
                      key={session.id}
                      className={`bg-white border rounded-2xl overflow-hidden shadow-2xs transition-colors ${
                        isExpanded
                          ? 'border-indigo-300 ring-1 ring-indigo-200/70'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {/* Clickable Schedule Card Header — click anywhere to expand attendees */}
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpand(session.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleExpand(session.id);
                          }
                        }}
                        className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 cursor-pointer select-none hover:bg-slate-50/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <MunicipalityLogoBadge municipality={municipality} size="md" />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-slate-900 font-mono-tabular">
                                {session.sessionCode}
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10.5px] font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Scheduled Done</span>
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[10.5px] font-semibold">
                                {formatShortTrackLabel(session.track)}
                              </span>
                              {session.isSandbox && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                                  <FlaskConical className="w-2.5 h-2.5" />
                                  <span>SANDBOX</span>
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                              <span className="font-semibold text-slate-800">
                                {municipality?.name || 'Municipality'}
                              </span>
                              <span className="inline-flex items-center gap-1 font-mono-tabular">
                                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                <span>{formatDateMmDdYyyy(session.date)}</span>
                              </span>
                              <span className="inline-flex items-center gap-1 font-mono-tabular">
                                <Clock className="w-3.5 h-3.5 text-slate-400" />
                                <span>
                                  {session.startTime} – {session.endTime}
                                </span>
                              </span>
                              {evalInfo.pmcRequiredCount > 0 && (
                                <span className="text-[11px] font-medium text-sky-800">
                                  PMC {formatTime12hLabel(getEffectivePmcStartTime(session))}
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-slate-500 flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{session.venue}</span>
                            </p>
                          </div>
                        </div>

                        {/* Compact Metrics + Expand Chevron */}
                        <div className="flex items-center justify-between lg:justify-end gap-2.5 shrink-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-semibold text-slate-800 font-mono-tabular inline-flex items-center gap-1">
                              <Users className="w-3.5 h-3.5 text-slate-500" />
                              <span>
                                {evalInfo.enrolledCount}{' '}
                                {evalInfo.enrolledCount === 1 ? 'Couple' : 'Couples'}
                              </span>
                            </span>
                            <span className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-semibold text-emerald-800 font-mono-tabular">
                              PMO {evalInfo.pmoAttendedCount}/{evalInfo.enrolledCount}
                            </span>
                            {evalInfo.pmcRequiredCount > 0 && (
                              <span className="px-2 py-1 rounded-lg bg-sky-50 border border-sky-200 font-semibold text-sky-800 font-mono-tabular">
                                PMC {evalInfo.pmcAttendedCount}/{evalInfo.pmcRequiredCount}
                              </span>
                            )}
                            {pendingPrintCertsCount > 0 && (
                              <span className="px-2 py-1 rounded-lg bg-amber-50 border border-amber-300 font-bold text-amber-900 font-mono-tabular">
                                {pendingPrintCertsCount} Pending Print
                              </span>
                            )}
                            {pendingPrintCertsCount === 0 && printedCertsCount > 0 && (
                              <span className="px-2 py-1 rounded-lg bg-indigo-50 border border-indigo-200 font-semibold text-indigo-800 font-mono-tabular">
                                {printedCertsCount} Cert{printedCertsCount === 1 ? '' : 's'} Printed
                              </span>
                            )}
                          </div>

                          <span
                            aria-hidden="true"
                            className={`w-8 h-8 rounded-full border inline-flex items-center justify-center shrink-0 transition-colors ${
                              isExpanded
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-500'
                            }`}
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Expanded Attendee Roster & Session Records */}
                      {isExpanded && (
                        <div className="border-t border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
                          {/* Counselor Team & Session Notes */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                            <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-1.5">
                              <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-800 flex items-center gap-1.5">
                                <Award className="w-3.5 h-3.5" />
                                <span>Morning Orientation (PMO) Counselors</span>
                              </p>
                              {team.orientation.length === 0 ? (
                                <p className="text-slate-500 text-[11px]">No counselors recorded.</p>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {team.orientation.map((c) => (
                                    <span
                                      key={c.id}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-950 text-[11px] font-medium"
                                    >
                                      <span>{c.name}</span>
                                      {c.accreditationNumber && (
                                        <span className="text-[9.5px] font-bold text-emerald-700">
                                          ({c.accreditationLevel === 'Level II - Counselor' ? 'L2' : c.accreditationLevel === 'Master Trainer' ? 'MT' : 'L1'})
                                        </span>
                                      )}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-1.5">
                              <p className="text-[11px] font-bold uppercase tracking-wide text-sky-800 flex items-center gap-1.5">
                                <Award className="w-3.5 h-3.5" />
                                <span>Afternoon Counseling (PMC) Counselors</span>
                              </p>
                              {team.counseling.length === 0 ? (
                                <p className="text-slate-500 text-[11px]">
                                  {evalInfo.pmcRequiredCount > 0
                                    ? 'Same accredited team / no separate PMC list recorded.'
                                    : 'Not applicable (Standard PMO session).'}
                                </p>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {team.counseling.map((c) => (
                                    <span
                                      key={c.id}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-950 text-[11px] font-medium"
                                    >
                                      <span>{c.name}</span>
                                      {c.accreditationNumber && (
                                        <span className="text-[9.5px] font-bold text-sky-700">
                                          ({c.accreditationLevel === 'Level II - Counselor' ? 'L2' : c.accreditationLevel === 'Master Trainer' ? 'MT' : 'L1'})
                                        </span>
                                      )}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          {session.notes && session.notes.trim() && (
                            <div className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700">
                              <span className="font-bold text-slate-900">Session Notes: </span>
                              <span>{session.notes}</span>
                            </div>
                          )}

                          {/* Attendee Roster List */}
                          {evalInfo.enrolledCouples.length === 0 ? (
                            <div className="rounded-xl bg-white border border-slate-200 py-8 px-4 text-center text-xs text-slate-500">
                              All scheduled couples for this session were reverted to the waitlist (0 attendees recorded).
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide flex items-center gap-1.5">
                                  <UserCheck className="w-4 h-4 text-indigo-600" />
                                  <span>
                                    Attendee Roster &amp; Records ({evalInfo.enrolledCouples.length})
                                  </span>
                                </h3>
                                <button
                                  type="button"
                                  onClick={() => onOpenAttendanceSheet(session)}
                                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-2xs"
                                  title="Open Printable Official PMOC Attendance Sheet"
                                >
                                  <Printer className="w-3.5 h-3.5 text-slate-600" />
                                  <span>Attendance Sheet</span>
                                </button>
                              </div>

                              {evalInfo.enrolledCouples.map((cp, idx) => {
                                const ages = resolveCouplePartnerAges(cp, sessionDateRef);
                                const groomMeta = extractPartnerArchiveDetails(
                                  cp.intake?.groomAnswers
                                );
                                const brideMeta = extractPartnerArchiveDetails(
                                  cp.intake?.brideAnswers
                                );
                                const att = cp.intake?.sessionAttendance;
                                const pmoCert = getActiveCoupleCert(cp, 'orientation');
                                const pmcCert = getActiveCoupleCert(cp, 'counseling');
                                const pmoReleasedId = releasedEntryByCoupleTrack.get(
                                  `${cp.id}:orientation`
                                );
                                const pmcReleasedId = releasedEntryByCoupleTrack.get(
                                  `${cp.id}:counseling`
                                );
                                const canPrintThisMuni = canPrintCertInMuni(cp.municipalityId);

                                return (
                                  <div
                                    key={cp.id}
                                    className="rounded-xl bg-white border border-slate-200 p-4 space-y-3"
                                  >
                                    {/* Couple Row Header */}
                                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                                      <div className="flex flex-wrap items-center gap-2 text-xs">
                                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-900 text-white text-[11px] font-bold font-mono-tabular">
                                          {idx + 1}
                                        </span>
                                        <span className="font-mono-tabular font-bold text-slate-800">
                                          {cp.registrationNo}
                                        </span>
                                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10.5px] font-semibold">
                                          {cp.status}
                                        </span>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono-tabular">
                                        {(cp.intake?.groomSubmittedAt || cp.intake?.brideSubmittedAt) && (
                                          <span>
                                            Part 1:{' '}
                                            {formatDateMmDdYyyy(
                                              cp.intake.brideSubmittedAt || cp.intake.groomSubmittedAt
                                            )}
                                          </span>
                                        )}
                                        {(cp.intake?.part2GroomSubmittedAt ||
                                          cp.intake?.part2BrideSubmittedAt) && (
                                          <span>
                                            · Part 2:{' '}
                                            {formatDateMmDdYyyy(
                                              cp.intake.part2BrideSubmittedAt ||
                                                cp.intake.part2GroomSubmittedAt
                                            )}
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    {/* Groom & Bride Details (Full Names, Computed Ages on Session Date, Birthday & Address) */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                      <div className="rounded-lg bg-sky-50/50 border border-sky-200/70 p-3 space-y-1">
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="flex items-center gap-2 min-w-0">
                                            <span className="w-5 h-5 rounded-md bg-sky-600 text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                                              G
                                            </span>
                                            <span className="text-xs font-bold text-slate-900 break-words">
                                              {cp.groomLabel}
                                            </span>
                                          </div>
                                          {ages.groomAge !== null && (
                                            <span
                                              className={`px-1.5 py-0.5 rounded text-[10.5px] font-mono-tabular font-semibold shrink-0 border ${
                                                ages.groomAge <= 25
                                                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                                                  : 'bg-white border-slate-200 text-slate-700'
                                              }`}
                                              title="Age computed on PMOC schedule date"
                                            >
                                              {ages.groomAge} yrs
                                            </span>
                                          )}
                                        </div>
                                        <div className="pl-7 space-y-0.5 text-[11px] text-slate-600">
                                          {groomMeta.birthDateIso && (
                                            <p>
                                              <span className="text-slate-500">Birthday:</span>{' '}
                                              <span className="font-mono-tabular font-medium text-slate-800">
                                                {formatDateMmDdYyyy(groomMeta.birthDateIso)}
                                              </span>
                                            </p>
                                          )}
                                          {groomMeta.addressLabel && (
                                            <p className="break-words">
                                              <span className="text-slate-500">Address:</span>{' '}
                                              <span className="font-medium text-slate-800">
                                                {groomMeta.addressLabel}
                                              </span>
                                            </p>
                                          )}
                                        </div>
                                      </div>

                                      <div className="rounded-lg bg-rose-50/50 border border-rose-200/70 p-3 space-y-1">
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="flex items-center gap-2 min-w-0">
                                            <span className="w-5 h-5 rounded-md bg-rose-600 text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                                              B
                                            </span>
                                            <span className="text-xs font-bold text-slate-900 break-words">
                                              {cp.brideLabel}
                                            </span>
                                          </div>
                                          {ages.brideAge !== null && (
                                            <span
                                              className={`px-1.5 py-0.5 rounded text-[10.5px] font-mono-tabular font-semibold shrink-0 border ${
                                                ages.brideAge <= 25
                                                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                                                  : 'bg-white border-slate-200 text-slate-700'
                                              }`}
                                              title="Age computed on PMOC schedule date"
                                            >
                                              {ages.brideAge} yrs
                                            </span>
                                          )}
                                        </div>
                                        <div className="pl-7 space-y-0.5 text-[11px] text-slate-600">
                                          {brideMeta.birthDateIso && (
                                            <p>
                                              <span className="text-slate-500">Birthday:</span>{' '}
                                              <span className="font-mono-tabular font-medium text-slate-800">
                                                {formatDateMmDdYyyy(brideMeta.birthDateIso)}
                                              </span>
                                            </p>
                                          )}
                                          {brideMeta.addressLabel && (
                                            <p className="break-words">
                                              <span className="text-slate-500">Address:</span>{' '}
                                              <span className="font-medium text-slate-800">
                                                {brideMeta.addressLabel}
                                              </span>
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    {/* Attendance Verification & Certificate Actions */}
                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 pt-1 text-[11px]">
                                      {/* Morning Orientation (PMO) Record */}
                                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/45 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                                        <div className="space-y-0.5 min-w-0">
                                          <p className="font-bold text-emerald-950 flex items-center gap-1.5">
                                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                            <span>PMO Attended</span>
                                            {pmoCert && (
                                              <span className="font-mono-tabular text-[10.5px] font-semibold text-emerald-800">
                                                · {pmoCert.controlNumber}
                                              </span>
                                            )}
                                          </p>
                                          <p className="text-emerald-900/80 font-mono-tabular">
                                            {formatAttendanceTimestamp(att?.orientationAttendedAt)}
                                            {att?.orientationVerifiedBy
                                              ? ` · by ${att.orientationVerifiedBy}`
                                              : ''}
                                          </p>
                                        </div>

                                        {pmoReleasedId ? (
                                          <button
                                            type="button"
                                            onClick={() => onOpenReleasedCert(pmoReleasedId)}
                                            className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                          >
                                            <FileBadge2 className="w-3.5 h-3.5" />
                                            <span>View / Reprint PMO</span>
                                          </button>
                                        ) : canPrintThisMuni ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onPrintUnprintedCert(cp, 'orientation', session)
                                            }
                                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                          >
                                            <Printer className="w-3.5 h-3.5" />
                                            <span>Print PMO Cert</span>
                                          </button>
                                        ) : (
                                          <span className="px-2 py-1 rounded bg-amber-100 text-amber-900 font-semibold">
                                            Pending Print
                                          </span>
                                        )}
                                      </div>

                                      {/* Afternoon Counseling (PMC) Record */}
                                      {att?.counselingAttended ? (
                                        <div className="rounded-lg border border-sky-200 bg-sky-50/45 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                                          <div className="space-y-0.5 min-w-0">
                                            <p className="font-bold text-sky-950 flex items-center gap-1.5">
                                              <CheckCircle2 className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                                              <span>PMC Attended</span>
                                              {pmcCert && (
                                                <span className="font-mono-tabular text-[10.5px] font-semibold text-sky-800">
                                                  · {pmcCert.controlNumber}
                                                </span>
                                              )}
                                            </p>
                                            <p className="text-sky-900/80 font-mono-tabular">
                                              {formatAttendanceTimestamp(att?.counselingAttendedAt)}
                                              {att?.counselingVerifiedBy
                                                ? ` · by ${att.counselingVerifiedBy}`
                                                : ''}
                                            </p>
                                          </div>

                                          {pmcReleasedId ? (
                                            <button
                                              type="button"
                                              onClick={() => onOpenReleasedCert(pmcReleasedId)}
                                              className="px-2.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                            >
                                              <FileBadge2 className="w-3.5 h-3.5" />
                                              <span>View / Reprint PMC</span>
                                            </button>
                                          ) : canPrintThisMuni ? (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onPrintUnprintedCert(cp, 'counseling', session)
                                              }
                                              className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                            >
                                              <Printer className="w-3.5 h-3.5" />
                                              <span>Print PMC Cert</span>
                                            </button>
                                          ) : (
                                            <span className="px-2 py-1 rounded bg-amber-100 text-amber-900 font-semibold">
                                              Pending Print
                                            </span>
                                          )}
                                        </div>
                                      ) : (
                                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 flex items-center justify-between gap-2 text-slate-500">
                                          <span className="font-semibold">
                                            Afternoon PMC: Not Required
                                          </span>
                                          <span className="text-[10.5px]">Standard PMO Track</span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
