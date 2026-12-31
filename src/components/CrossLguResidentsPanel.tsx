import React, { useMemo, useState } from 'react';
import {
  CrossLguResidencyStatus,
  CrossLguResidentReferral,
} from '../types';
import { formatDateMmDdYyyy } from '../utils/dateFormat';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FlaskConical,
  Loader2,
  MapPin,
  QrCode,
  RotateCcw,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';

type StatusFilter = 'all' | 'pending' | 'approved' | 'declined';

interface CrossLguResidentsPanelProps {
  referrals: CrossLguResidentReferral[];
  canApproveInMuni: (municipalityId: string) => boolean;
  onDecide: (
    referral: CrossLguResidentReferral,
    status: CrossLguResidencyStatus,
    note?: string
  ) => Promise<{ success: boolean; error?: string }>;
  onOpenVerifyCertificate?: (controlNo: string, hash?: string | null) => void;
  showHomeMuniBadge?: boolean;
}

function getMonthKeyAndLabel(isoDate?: string): { key: string; label: string } {
  if (!isoDate) return { key: 'unknown', label: 'Unknown Month' };
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return { key: 'unknown', label: 'Unknown Month' };
  const year = parsed.getFullYear();
  const monthIdx = parsed.getMonth();
  const key = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
  const label = parsed.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  return { key, label };
}

export const CrossLguResidentsPanel: React.FC<CrossLguResidentsPanelProps> = ({
  referrals,
  canApproveInMuni,
  onDecide,
  onOpenVerifyCertificate,
  showHomeMuniBadge = false,
}) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState<string>('');
  const [editingDecisionId, setEditingDecisionId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let declined = 0;
    for (const r of referrals) {
      if (r.decisionStatus === 'approved') approved += 1;
      else if (r.decisionStatus === 'declined') declined += 1;
      else pending += 1;
    }
    return { total: referrals.length, pending, approved, declined };
  }, [referrals]);

  const monthOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of referrals) {
      const refIso = r.completedAt || (r.sessionDate ? `${r.sessionDate}T12:00:00+08:00` : undefined);
      const { key, label } = getMonthKeyAndLabel(refIso);
      if (key !== 'unknown' && !map.has(key)) {
        map.set(key, label);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, label]) => ({ key, label }));
  }, [referrals]);

  const filteredReferrals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = referrals.filter((r) => {
      if (statusFilter !== 'all' && r.decisionStatus !== statusFilter) return false;
      if (selectedMonth !== 'all') {
        const refIso = r.completedAt || (r.sessionDate ? `${r.sessionDate}T12:00:00+08:00` : undefined);
        if (getMonthKeyAndLabel(refIso).key !== selectedMonth) return false;
      }
      if (!q) return true;
      return (
        r.residentName.toLowerCase().includes(q) ||
        r.partnerName.toLowerCase().includes(q) ||
        r.residentBarangay.toLowerCase().includes(q) ||
        r.homeMunicipalityName.toLowerCase().includes(q) ||
        r.applyingMunicipalityName.toLowerCase().includes(q) ||
        r.registrationNo.toLowerCase().includes(q) ||
        (r.sessionCode || '').toLowerCase().includes(q) ||
        (r.pmoControlNumber || '').toLowerCase().includes(q) ||
        (r.pmcControlNumber || '').toLowerCase().includes(q)
      );
    });

    // Pending first so encoders see actionable verifications immediately, then newest completedAt
    const orderRank: Record<CrossLguResidencyStatus, number> = {
      pending: 0,
      approved: 1,
      declined: 2,
    };
    return [...list].sort((a, b) => {
      if (statusFilter === 'all' && orderRank[a.decisionStatus] !== orderRank[b.decisionStatus]) {
        return orderRank[a.decisionStatus] - orderRank[b.decisionStatus];
      }
      return (b.completedAt || '').localeCompare(a.completedAt || '');
    });
  }, [referrals, statusFilter, selectedMonth, searchQuery]);

  const handleApprove = async (ref: CrossLguResidentReferral) => {
    setBusyId(ref.id);
    setFeedback(null);
    const res = await onDecide(ref, 'approved');
    setBusyId(null);
    if (!res.success) {
      setFeedback({
        type: 'warn',
        text: res.error || 'Unable to save residency approval right now.',
      });
      return;
    }
    setEditingDecisionId(null);
    setDecliningId(null);
    setDeclineReason('');
    setFeedback({
      type: 'ok',
      text: `${ref.residentName} has been approved as a verified Cross-LGU Resident of ${ref.homeMunicipalityName} (Brgy. ${ref.residentBarangay || 'Unspecified'}).`,
    });
  };

  const handleConfirmDecline = async (ref: CrossLguResidentReferral) => {
    const cleanReason = declineReason.trim();
    if (cleanReason.length < 3) {
      setFeedback({
        type: 'warn',
        text: 'Please provide a brief reason before declining residency (e.g., Not found in barangay registry).',
      });
      return;
    }
    setBusyId(ref.id);
    setFeedback(null);
    const res = await onDecide(ref, 'declined', cleanReason);
    setBusyId(null);
    if (!res.success) {
      setFeedback({
        type: 'warn',
        text: res.error || 'Unable to save residency decline right now.',
      });
      return;
    }
    setEditingDecisionId(null);
    setDecliningId(null);
    setDeclineReason('');
    setFeedback({
      type: 'ok',
      text: `Marked ${ref.residentName} as Not a Resident of ${ref.homeMunicipalityName}.`,
    });
  };

  return (
    <div className="space-y-4">
      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`no-print rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'warn'
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'warn' ? (
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            )}
            <span className="font-semibold leading-snug">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200">
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Pending Verification</p>
            <p className="text-lg font-bold text-amber-700 font-mono-tabular mt-0.5">
              {counts.pending}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Approved Residents</p>
            <p className="text-lg font-bold text-emerald-700 font-mono-tabular mt-0.5">
              {counts.approved}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Declined (Not Resident)</p>
            <p className="text-lg font-bold text-rose-700 font-mono-tabular mt-0.5">
              {counts.declined}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Total Cross-LGU Referrals</p>
            <p className="text-lg font-bold text-slate-900 font-mono-tabular mt-0.5">
              {counts.total}
            </p>
          </div>
        </div>
      </div>

      {/* Policy & Privacy Notice */}
      <div className="no-print rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs text-teal-950 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <span className="font-bold">Cross-Municipality Residency Registry:</span>{' '}
          Applicants who declare a home address in your municipality while completing PMOC in another Iloilo LGU appear here{' '}
          <span className="font-semibold">only after completing their full required schedule</span>{' '}
          (Morning PMO for ages 26+, or both Morning PMO and Afternoon PMC for ages ≤25 / PMC-assigned).
          Approving a resident archives them under your municipality and lets you optionally include them on your{' '}
          <span className="font-semibold">Barangay Heat Map</span> without double-counting Provincial or Consolidated Reports.
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200 text-xs flex-wrap">
            {(
              [
                { id: 'all' as const, label: `All (${counts.total})` },
                { id: 'pending' as const, label: `Pending (${counts.pending})` },
                { id: 'approved' as const, label: `Approved (${counts.approved})` },
                { id: 'declined' as const, label: `Declined (${counts.declined})` },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`px-2.5 py-1.5 rounded-md font-semibold cursor-pointer whitespace-nowrap transition ${
                  statusFilter === pill.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              aria-label="Filter cross-LGU residents by month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="bg-transparent text-slate-700 font-semibold focus:outline-none cursor-pointer"
            >
              <option value="all">All Months</option>
              {monthOptions.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search resident, barangay, applying LGU..."
            className="w-full pl-8 pr-8 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Empty State or Resident Cards */}
      {filteredReferrals.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 mx-auto flex items-center justify-center">
            <UserCheck className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-slate-800">
            {referrals.length === 0
              ? 'No Cross-LGU Resident Referrals Yet'
              : 'No Matching Cross-LGU Residents'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            {referrals.length === 0
              ? 'When a resident of your municipality completes their required scheduled PMOC (including Afternoon PMC if required) in another Iloilo municipality, they will appear here automatically for residency approval.'
              : 'Try switching the status filter, selecting All Months, or clearing your search text.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredReferrals.map((ref) => {
            const isGroom = ref.partnerRole === 'groom';
            const canApprove = canApproveInMuni(ref.homeMunicipalityId);
            const isBusy = busyId === ref.id;
            const isEditing = editingDecisionId === ref.id;
            const isDeclining = decliningId === ref.id;
            const showDecisionControls =
              canApprove && (ref.decisionStatus === 'pending' || isEditing);

            const statusBorderClass =
              ref.decisionStatus === 'pending'
                ? 'border-amber-300 ring-1 ring-amber-200/70'
                : ref.decisionStatus === 'approved'
                ? 'border-emerald-200'
                : 'border-rose-200 bg-rose-50/20';

            return (
              <div
                key={ref.id}
                className={`bg-white border rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-2xs transition ${statusBorderClass}`}
              >
                {/* Top Identity & Status Row */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center justify-center px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide ${
                            isGroom
                              ? 'bg-sky-100 text-sky-900 border border-sky-200'
                              : 'bg-rose-100 text-rose-900 border border-rose-200'
                          }`}
                        >
                          {isGroom ? 'Groom' : 'Bride'}
                        </span>
                        <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                          {ref.residentName}
                        </h3>
                        {ref.isSandbox && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                            <FlaskConical className="w-2.5 h-2.5" />
                            <span>Sandbox</span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1 font-semibold text-teal-800">
                          <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                          <span>
                            {ref.residentBarangay ? `Brgy. ${ref.residentBarangay}, ` : ''}
                            {ref.homeMunicipalityName}
                          </span>
                        </span>
                        {ref.residentAgeOnSession !== null && (
                          <span className="font-mono-tabular text-slate-600">
                            Age {ref.residentAgeOnSession}
                          </span>
                        )}
                        {ref.residentBirthdayIso && (
                          <span className="font-mono-tabular text-slate-500">
                            DOB: {formatDateMmDdYyyy(ref.residentBirthdayIso)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Status Pill */}
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      {ref.decisionStatus === 'pending' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-950 border border-amber-300">
                          <Clock className="w-3 h-3" />
                          <span>Awaiting Approval</span>
                        </span>
                      ) : ref.decisionStatus === 'approved' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Approved Resident</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-900 border border-rose-300">
                          <UserX className="w-3 h-3" />
                          <span>Declined</span>
                        </span>
                      )}
                      {showHomeMuniBadge && (
                        <span className="text-[10px] font-semibold text-slate-500">
                          Home: {ref.homeMunicipalityName}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* PMOC Completion Details Box */}
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-slate-700">
                        <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span>
                          Completed PMOC in{' '}
                          <strong className="text-slate-900">{ref.applyingMunicipalityName}</strong>
                        </span>
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-500">
                        Reg: {ref.registrationNo}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        Partner: <strong className="text-slate-800">{ref.partnerName}</strong>
                      </span>
                      {ref.sessionDate && (
                        <span className="font-mono-tabular">
                          Schedule: <strong>{formatDateMmDdYyyy(ref.sessionDate)}</strong>
                          {ref.sessionCode ? ` (${ref.sessionCode})` : ''}
                        </span>
                      )}
                    </div>

                    {/* Verified Attendance & Certificate Badges */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-800">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>
                          PMO Attended
                          {ref.pmoAttendedAt ? ` · ${formatDateMmDdYyyy(ref.pmoAttendedAt)}` : ''}
                        </span>
                      </span>
                      {ref.pmcRequired && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-[10px] font-bold text-sky-800">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>
                            PMC Attended
                            {ref.pmcAttendedAt ? ` · ${formatDateMmDdYyyy(ref.pmcAttendedAt)}` : ''}
                          </span>
                        </span>
                      )}
                      {ref.pmoControlNumber && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenVerifyCertificate?.(
                              ref.pmoControlNumber!,
                              ref.pmoVerificationHash
                            )
                          }
                          disabled={!onOpenVerifyCertificate}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-emerald-400 text-[10px] font-mono-tabular font-semibold text-slate-700 cursor-pointer transition disabled:cursor-default"
                          title="Verify Orientation (PMO) Certificate"
                        >
                          <QrCode className="w-3 h-3 text-emerald-700" />
                          <span>PMO: {ref.pmoControlNumber}</span>
                        </button>
                      )}
                      {ref.pmcControlNumber && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenVerifyCertificate?.(
                              ref.pmcControlNumber!,
                              ref.pmcVerificationHash
                            )
                          }
                          disabled={!onOpenVerifyCertificate}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-sky-400 text-[10px] font-mono-tabular font-semibold text-slate-700 cursor-pointer transition disabled:cursor-default"
                          title="Verify Counseling (PMC) Certificate"
                        >
                          <QrCode className="w-3 h-3 text-sky-700" />
                          <span>PMC: {ref.pmcControlNumber}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Decision / Action Footer */}
                <div className="pt-2 border-t border-slate-100 space-y-2.5">
                  {showDecisionControls ? (
                    <>
                      {isDeclining ? (
                        <div className="space-y-2 bg-rose-50/70 border border-rose-200 rounded-xl p-3">
                          <label className="block text-[11px] font-bold text-rose-900">
                            Reason for Declining Residency (required for audit log):
                          </label>
                          <input
                            type="text"
                            value={declineReason}
                            onChange={(e) => setDeclineReason(e.target.value)}
                            placeholder="e.g., Not listed in barangay registry / wrong municipality selected"
                            className="w-full px-3 py-1.5 text-xs border border-rose-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                            disabled={isBusy}
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setDecliningId(null);
                                setDeclineReason('');
                              }}
                              disabled={isBusy}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConfirmDecline(ref)}
                              disabled={isBusy}
                              className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <UserX className="w-3.5 h-3.5" />
                              )}
                              <span>Confirm Decline</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleApprove(ref)}
                              disabled={isBusy}
                              className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition disabled:opacity-60"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <UserCheck className="w-3.5 h-3.5" />
                              )}
                              <span>Approve as Resident</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDecliningId(ref.id);
                                setDeclineReason(ref.decisionNote || '');
                              }}
                              disabled={isBusy}
                              className="px-3 py-2 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 text-rose-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-60"
                            >
                              <UserX className="w-3.5 h-3.5" />
                              <span>Not a Resident</span>
                            </button>
                          </div>
                          {isEditing && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDecisionId(null);
                                setDecliningId(null);
                                setDeclineReason('');
                              }}
                              className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      {ref.decisionStatus === 'pending' ? (
                        <span className="inline-flex items-center gap-1.5 text-slate-500 font-medium">
                          <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            View-Only — Municipal Encoder ({ref.homeMunicipalityName}) or Super Admin approval required
                          </span>
                        </span>
                      ) : (
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-slate-600">
                            {ref.decisionStatus === 'approved' ? 'Verified' : 'Declined'} by{' '}
                            <strong className="text-slate-800">
                              {ref.decidedBy || 'Municipal Encoder'}
                            </strong>
                            {ref.decidedAt ? ` on ${formatDateMmDdYyyy(ref.decidedAt)}` : ''}
                          </p>
                          {ref.decisionNote && (
                            <p className="text-rose-800 bg-rose-50 border border-rose-200 rounded-md px-2 py-1 mt-1">
                              Reason: {ref.decisionNote}
                            </p>
                          )}
                        </div>
                      )}

                      {canApprove && ref.decisionStatus !== 'pending' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDecisionId(ref.id);
                            setDecliningId(null);
                            setDeclineReason(ref.decisionNote || '');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Change Decision</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
