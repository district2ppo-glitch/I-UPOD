import React, { useMemo, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { StickyTabHeader } from './StickyTabHeader';
import {
  BannerNoticeScopeMode,
  BannerNoticeSeverity,
  BannerNoticeTargetRole,
  Municipality,
  StaffBannerNotice,
} from '../types';
import { ALL_PROVINCE_SCOPE, parseStaffScopes } from '../utils/staffScopeUtils';
import {
  canUserManageNotice,
  formatNoticeCountdown,
  formatNoticeExpiryDateTime,
  formatNoticeTargetCoverage,
  formatNoticeTargetRoles,
  isNoticeActive,
  NOTICE_ROLE_LABELS,
  toLocalDateTimeInputValue,
} from '../utils/bannerNoticeUtils';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  BellRing,
  CheckCircle2,
  Clock,
  Loader2,
  Megaphone,
  Pencil,
  RotateCcw,
  Search,
  StopCircle,
  Trash2,
  X,
} from 'lucide-react';

const AUTHOR_ROLE_LABELS: Record<StaffBannerNotice['createdByRole'], string> = {
  super_admin: 'Super Admin',
  province_manager: 'Province Manager',
  district_supervisor: 'District Supervisor',
};

function getDefaultExpiryLocalValue(): string {
  const d = new Date();
  d.setDate(d.getDate() + 3);
  d.setHours(17, 0, 0, 0);
  return toLocalDateTimeInputValue(d);
}

export const StaffRemindersConsole: React.FC = () => {
  const {
    currentUser,
    isSuperAdmin,
    isProvinceManager,
    isEffectiveDistrictSupervisor,
    supervisedDistricts,
    municipalities,
    visibleMunicipalities,
    bannerNotices,
    bannerNoticeClockMs,
    canManageBannerNotices,
    createBannerNotice,
    updateBannerNotice,
    expireBannerNoticeNow,
    deleteBannerNotice,
  } = useIUPOD();

  const isSupervisorOnly =
    !isSuperAdmin && !isProvinceManager && isEffectiveDistrictSupervisor;

  const hasWholeProvinceAuthority = useMemo(() => {
    if (isSuperAdmin) return true;
    if (isProvinceManager && currentUser) {
      return parseStaffScopes(currentUser.municipalityId).includes(ALL_PROVINCE_SCOPE);
    }
    return false;
  }, [isSuperAdmin, isProvinceManager, currentUser]);

  // Authorized municipalities and districts for the composer's multi-choice pickers
  const authorizedMunicipalities = useMemo(() => {
    if (isSuperAdmin) return municipalities;
    if (isSupervisorOnly) {
      const distSet = new Set(supervisedDistricts);
      return municipalities.filter((m) => distSet.has(m.district));
    }
    return visibleMunicipalities;
  }, [isSuperAdmin, isSupervisorOnly, municipalities, supervisedDistricts, visibleMunicipalities]);

  const authorizedDistricts = useMemo(() => {
    if (isSupervisorOnly) {
      return [...supervisedDistricts].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      );
    }
    return Array.from(
      new Set(authorizedMunicipalities.map((m) => m.district).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [isSupervisorOnly, supervisedDistricts, authorizedMunicipalities]);

  const municipalitiesByDistrict = useMemo(() => {
    const groups = new Map<string, Municipality[]>();
    for (const d of authorizedDistricts) {
      groups.set(d, []);
    }
    for (const m of authorizedMunicipalities) {
      const key = m.district || 'Unassigned District';
      const arr = groups.get(key) || [];
      arr.push(m);
      groups.set(key, arr);
    }
    for (const [, list] of groups.entries()) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }
    return groups;
  }, [authorizedDistricts, authorizedMunicipalities]);

  const availableRoleOptions: BannerNoticeTargetRole[] = useMemo(
    () =>
      isSupervisorOnly
        ? ['municipal_encoder', 'municipal_assistant']
        : ['district_supervisor', 'municipal_encoder', 'municipal_assistant'],
    [isSupervisorOnly]
  );

  // Composer form state
  const [editingNoticeId, setEditingNoticeId] = useState<string | null>(null);
  const [repostingFromExpired, setRepostingFromExpired] = useState(false);
  const [severity, setSeverity] = useState<BannerNoticeSeverity>('reminder');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [targetRoles, setTargetRoles] = useState<BannerNoticeTargetRole[]>(() =>
    isSupervisorOnly ? ['municipal_encoder'] : ['district_supervisor', 'municipal_encoder']
  );
  const [scopeChoice, setScopeChoice] = useState<'all' | 'custom'>('all');
  const [selectedDistricts, setSelectedDistricts] = useState<string[]>([]);
  const [selectedMuniIds, setSelectedMuniIds] = useState<string[]>([]);
  const [muniSearch, setMuniSearch] = useState('');
  const [expiresAtLocal, setExpiresAtLocal] = useState<string>(() => getDefaultExpiryLocalValue());
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // List filter state
  const [listView, setListView] = useState<'active' | 'expired'>('active');
  const [listSearch, setListSearch] = useState('');

  const { activeNotices, expiredNotices } = useMemo(() => {
    const active: StaffBannerNotice[] = [];
    const expired: StaffBannerNotice[] = [];
    for (const n of bannerNotices) {
      if (isNoticeActive(n, bannerNoticeClockMs)) active.push(n);
      else expired.push(n);
    }
    active.sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
    expired.sort((a, b) => {
      const aEnd = Date.parse(a.manuallyExpiredAt || a.expiresAt);
      const bEnd = Date.parse(b.manuallyExpiredAt || b.expiresAt);
      return bEnd - aEnd;
    });
    return { activeNotices: active, expiredNotices: expired };
  }, [bannerNotices, bannerNoticeClockMs]);

  const filteredList = useMemo(() => {
    const base = listView === 'active' ? activeNotices : expiredNotices;
    const q = listSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((n) => {
      const cov = formatNoticeTargetCoverage(n, municipalities).toLowerCase();
      const roles = formatNoticeTargetRoles(n.targetRoles).toLowerCase();
      return (
        n.title.toLowerCase().includes(q) ||
        n.message.toLowerCase().includes(q) ||
        n.createdByName.toLowerCase().includes(q) ||
        cov.includes(q) ||
        roles.includes(q)
      );
    });
  }, [listView, activeNotices, expiredNotices, listSearch, municipalities]);

  const resetForm = () => {
    setEditingNoticeId(null);
    setRepostingFromExpired(false);
    setSeverity('reminder');
    setTitle('');
    setMessage('');
    setTargetRoles(
      isSupervisorOnly ? ['municipal_encoder'] : ['district_supervisor', 'municipal_encoder']
    );
    setScopeChoice('all');
    setSelectedDistricts([]);
    setSelectedMuniIds([]);
    setMuniSearch('');
    setExpiresAtLocal(getDefaultExpiryLocalValue());
  };

  const loadNoticeIntoComposer = (notice: StaffBannerNotice, asRepost: boolean) => {
    setEditingNoticeId(notice.id);
    setRepostingFromExpired(asRepost);
    setSeverity(notice.severity);
    setTitle(notice.title);
    setMessage(notice.message);
    setTargetRoles(notice.targetRoles.filter((r) => availableRoleOptions.includes(r)));
    if (notice.scopeMode === 'all_authorized') {
      setScopeChoice('all');
      setSelectedDistricts([]);
      setSelectedMuniIds([]);
    } else {
      setScopeChoice('custom');
      setSelectedDistricts(notice.targetDistricts || []);
      setSelectedMuniIds(notice.targetMunicipalityIds || []);
    }
    if (asRepost || Date.parse(notice.expiresAt) <= Date.now()) {
      setExpiresAtLocal(getDefaultExpiryLocalValue());
    } else {
      setExpiresAtLocal(toLocalDateTimeInputValue(new Date(notice.expiresAt)));
    }
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleRole = (role: BannerNoticeTargetRole) => {
    setTargetRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const toggleDistrict = (district: string) => {
    setSelectedDistricts((prev) =>
      prev.includes(district) ? prev.filter((d) => d !== district) : [...prev, district]
    );
  };

  const toggleMunicipality = (muniId: string) => {
    setSelectedMuniIds((prev) =>
      prev.includes(muniId) ? prev.filter((id) => id !== muniId) : [...prev, muniId]
    );
  };

  const selectAllMunisInDistrict = (district: string) => {
    const ids = (municipalitiesByDistrict.get(district) || []).map((m) => m.id);
    setSelectedMuniIds((prev) => Array.from(new Set([...prev, ...ids])));
  };

  const clearMunisInDistrict = (district: string) => {
    const idSet = new Set((municipalitiesByDistrict.get(district) || []).map((m) => m.id));
    setSelectedMuniIds((prev) => prev.filter((id) => !idSet.has(id)));
  };

  const applyExpiryPreset = (preset: 'eod' | 'tomorrow' | '3d' | '7d' | 'eom') => {
    const d = new Date();
    if (preset === 'eod') {
      d.setHours(17, 0, 0, 0);
      if (d.getTime() <= Date.now() + 5 * 60 * 1000) {
        d.setHours(23, 59, 0, 0);
      }
    } else if (preset === 'tomorrow') {
      d.setDate(d.getDate() + 1);
      d.setHours(17, 0, 0, 0);
    } else if (preset === '3d') {
      d.setDate(d.getDate() + 3);
      d.setHours(17, 0, 0, 0);
    } else if (preset === '7d') {
      d.setDate(d.getDate() + 7);
      d.setHours(17, 0, 0, 0);
    } else {
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0, 17, 0, 0, 0);
      setExpiresAtLocal(toLocalDateTimeInputValue(lastDay));
      return;
    }
    setExpiresAtLocal(toLocalDateTimeInputValue(d));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!title.trim()) {
      setFeedback({ type: 'err', text: 'Please enter a short headline.' });
      return;
    }
    if (!message.trim()) {
      setFeedback({ type: 'err', text: 'Please enter the reminder or warning details.' });
      return;
    }
    if (targetRoles.length === 0) {
      setFeedback({ type: 'err', text: 'Choose at least one recipient role.' });
      return;
    }
    if (!expiresAtLocal) {
      setFeedback({
        type: 'err',
        text: 'A specific expiration date and time is mandatory.',
      });
      return;
    }
    const parsedExp = new Date(expiresAtLocal);
    if (Number.isNaN(parsedExp.getTime()) || parsedExp.getTime() <= Date.now()) {
      setFeedback({
        type: 'err',
        text: 'Expiration date and time must be in the future.',
      });
      return;
    }

    let scopeMode: BannerNoticeScopeMode = 'all_authorized';
    let distTargets: string[] = [];
    let muniTargets: string[] = [];

    if (scopeChoice === 'custom') {
      distTargets = selectedDistricts;
      muniTargets = selectedMuniIds;
      if (distTargets.length === 0 && muniTargets.length === 0) {
        setFeedback({
          type: 'err',
          text: isSupervisorOnly
            ? 'Select at least one municipality within your district, or choose Entire Supervised District.'
            : 'Select at least one district or municipality, or choose Whole Authorized Scope.',
        });
        return;
      }
      scopeMode =
        distTargets.length > 0 && muniTargets.length > 0
          ? 'mixed'
          : distTargets.length > 0
          ? 'districts'
          : 'municipalities';
    }

    setSaving(true);
    const payload = {
      severity,
      title: title.trim(),
      message: message.trim(),
      targetRoles,
      scopeMode,
      targetDistricts: distTargets,
      targetMunicipalityIds: muniTargets,
      expiresAt: parsedExp.toISOString(),
    };

    const res = editingNoticeId
      ? await updateBannerNotice(editingNoticeId, {
          ...payload,
          clearManualExpiry: repostingFromExpired,
        })
      : await createBannerNotice(payload);

    setSaving(false);

    if (!res.success) {
      setFeedback({ type: 'err', text: res.error || 'Could not save notice.' });
      return;
    }

    setFeedback({
      type: 'ok',
      text: editingNoticeId
        ? repostingFromExpired
          ? 'Notice re-posted to the live Facts & News banner.'
          : 'Notice updated on the live Facts & News banner.'
        : 'Red reminder/warning published to the Facts & News banner.',
    });
    resetForm();
    setListView('active');
  };

  const handleExpireNow = async (noticeId: string) => {
    setBusyId(noticeId);
    setFeedback(null);
    const res = await expireBannerNoticeNow(noticeId);
    setBusyId(null);
    if (!res.success) {
      setFeedback({ type: 'err', text: res.error || 'Could not end notice.' });
    } else {
      setFeedback({ type: 'ok', text: 'Notice ended and moved to the Expired Archive.' });
      if (editingNoticeId === noticeId) resetForm();
    }
  };

  const handleDelete = async (notice: StaffBannerNotice) => {
    if (!window.confirm(`Permanently delete "${notice.title}"?`)) return;
    setBusyId(notice.id);
    setFeedback(null);
    const res = await deleteBannerNotice(notice.id);
    setBusyId(null);
    if (!res.success) {
      setFeedback({ type: 'err', text: res.error || 'Could not delete notice.' });
    } else {
      setFeedback({ type: 'ok', text: 'Notice permanently deleted.' });
      if (editingNoticeId === notice.id) resetForm();
    }
  };

  if (!canManageBannerNotices) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-600">
        Only Province Managers, District Supervisors, and Super Admins can publish or manage staff
        reminders.
      </div>
    );
  }

  const parsedPreviewExp = expiresAtLocal ? new Date(expiresAtLocal) : null;
  const previewCountdown =
    parsedPreviewExp && !Number.isNaN(parsedPreviewExp.getTime())
      ? formatNoticeCountdown(parsedPreviewExp.toISOString(), bannerNoticeClockMs)
      : 'Set expiry';

  return (
    <div className="space-y-6">
      {/* Frozen Page Header */}
      <StickyTabHeader
        mobileTitle="Reminders & Warnings"
        mobileBadge={
          <span className="px-1.5 py-0.5 rounded-full bg-red-50 border border-red-200 text-[10px] font-mono-tabular font-bold text-red-700">
            {activeNotices.length} Active
          </span>
        }
      >
      <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-red-700" />
            <span>Reminders &amp; Warnings Banner</span>
          </h1>
          <p className="text-xs text-slate-600 mt-0.5 max-w-2xl hidden md:block">
            {isSupervisorOnly
              ? `Post red-highlighted reminders or warnings directly into the Facts & News ticker for your supervised district (${authorizedDistricts
                  .map((d) => d.replace(' Congressional District', ' District'))
                  .join(', ')}). Notices automatically expire and move to archive at the set cutoff.`
              : 'Broadcast red-highlighted warnings or reminders directly into the workspace Facts & News ticker for selected roles, districts, and municipalities with mandatory automatic expiration.'}
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-600 font-mono-tabular shrink-0">
          <span>
            <strong className="text-red-700">{activeNotices.length}</strong> Active
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>
            <strong className="text-slate-900">{expiredNotices.length}</strong> Archived
          </span>
        </div>
      </div>
      </StickyTabHeader>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-xs border flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Split: Composer (Left 5 cols) + Active & Expired Archive List (Right 7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Composer Card */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {editingNoticeId
                  ? repostingFromExpired
                    ? 'Re-post Archived Notice'
                    : 'Edit Active Notice'
                  : 'Post New Warning or Reminder'}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Displays in red font inside the logged-in workspace Facts &amp; News banner.
              </p>
            </div>
            {editingNoticeId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>

          {/* Notice Type Toggle */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">Notice Type</label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setSeverity('reminder')}
                className={`py-2 px-3 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  severity === 'reminder'
                    ? 'bg-white text-red-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>Reminder</span>
              </button>
              <button
                type="button"
                onClick={() => setSeverity('warning')}
                className={`py-2 px-3 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  severity === 'warning'
                    ? 'bg-white text-red-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Urgent Warning</span>
              </button>
            </div>
          </div>

          {/* Headline */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="notice-headline" className="font-semibold text-slate-700">
                Headline *
              </label>
              <span className="text-[11px] text-slate-400 font-mono-tabular">
                {title.length}/120
              </span>
            </div>
            <input
              id="notice-headline"
              type="text"
              maxLength={120}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                severity === 'warning'
                  ? 'e.g. Monthly Report Submission Cutoff'
                  : 'e.g. Verify Part 2 Attendance Before Printing'
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-red-600"
            />
          </div>

          {/* Message Body */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="notice-message" className="font-semibold text-slate-700">
                Message Details *
              </label>
              <span className="text-[11px] text-slate-400 font-mono-tabular">
                {message.length}/400
              </span>
            </div>
            <textarea
              id="notice-message"
              rows={3}
              maxLength={400}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write the clear operational instruction, deadline, or warning for recipients..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-red-600 resize-y"
            />
          </div>

          {/* Target Roles (Multi-Choice) */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Show To Roles (Multi-Choice) *
            </label>
            <div className="space-y-1.5 border border-slate-200 rounded-xl p-3 bg-slate-50/60">
              {availableRoleOptions.map((role) => {
                const checked = targetRoles.includes(role);
                return (
                  <label
                    key={role}
                    className="flex items-center gap-2.5 text-xs text-slate-800 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRole(role)}
                      className="rounded border-slate-300 text-red-700 focus:ring-red-600"
                    />
                    <span className="font-medium">{NOTICE_ROLE_LABELS[role]}</span>
                  </label>
                );
              })}
              {isSupervisorOnly && (
                <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-200/80">
                  District Supervisor notices are strictly visible only to selected roles inside
                  your supervised district.
                </p>
              )}
            </div>
          </div>

          {/* Target Geographic Scope (Multi-Choice Districts & Municipalities) */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Target Municipalities / Districts *
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setScopeChoice('all')}
                className={`py-1.5 px-2.5 rounded-md text-xs font-semibold cursor-pointer transition ${
                  scopeChoice === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isSupervisorOnly
                  ? 'Entire Supervised District'
                  : hasWholeProvinceAuthority
                  ? 'Whole Province'
                  : 'All Assigned LGUs'}
              </button>
              <button
                type="button"
                onClick={() => setScopeChoice('custom')}
                className={`py-1.5 px-2.5 rounded-md text-xs font-semibold cursor-pointer transition ${
                  scopeChoice === 'custom'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Choose Specific LGUs / Districts
              </button>
            </div>

            {scopeChoice === 'custom' && (
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/50 space-y-3">
                {/* Multi-select Districts (when user has 2+ authorized districts or is Manager/Admin) */}
                {!isSupervisorOnly && authorizedDistricts.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-700">
                        Specific Congressional Districts ({selectedDistricts.length} selected)
                      </span>
                      {selectedDistricts.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedDistricts([])}
                          className="text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {authorizedDistricts.map((dist) => {
                        const checked = selectedDistricts.includes(dist);
                        const countInDist = (municipalitiesByDistrict.get(dist) || []).length;
                        return (
                          <label
                            key={dist}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition ${
                              checked
                                ? 'bg-red-50 border-red-300 text-red-900 font-semibold'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleDistrict(dist)}
                                className="rounded border-slate-300 text-red-700 focus:ring-red-600"
                              />
                              <span className="truncate">
                                {dist.replace(' Congressional District', ' District')}
                              </span>
                            </span>
                            <span className="text-[11px] font-mono-tabular text-slate-500 shrink-0">
                              {countInDist}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Multi-select Specific Municipalities grouped by District */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-slate-700">
                      Specific Municipalities ({selectedMuniIds.length} selected)
                    </span>
                    {selectedMuniIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedMuniIds([])}
                        className="text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        Clear LGUs
                      </button>
                    )}
                  </div>

                  {authorizedMunicipalities.length > 8 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={muniSearch}
                        onChange={(e) => setMuniSearch(e.target.value)}
                        placeholder="Filter municipalities..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  )}

                  <div className="max-h-52 overflow-y-auto space-y-2.5 pr-1">
                    {authorizedDistricts.map((dist) => {
                      const list = (municipalitiesByDistrict.get(dist) || []).filter(
                        (m) =>
                          !muniSearch.trim() ||
                          m.name.toLowerCase().includes(muniSearch.trim().toLowerCase())
                      );
                      if (list.length === 0) return null;
                      const distAlreadySelected = selectedDistricts.includes(dist);

                      return (
                        <div key={dist} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span className="font-semibold text-slate-700">
                              {dist.replace(' Congressional District', ' District')}
                              {distAlreadySelected ? ' (Whole district included)' : ''}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => selectAllMunisInDistrict(dist)}
                                className="text-teal-700 hover:underline cursor-pointer"
                              >
                                All
                              </button>
                              <button
                                type="button"
                                onClick={() => clearMunisInDistrict(dist)}
                                className="text-slate-500 hover:underline cursor-pointer"
                              >
                                None
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            {list.map((m) => {
                              const checked = selectedMuniIds.includes(m.id);
                              return (
                                <label
                                  key={m.id}
                                  className={`flex items-center gap-2 px-2 py-1 rounded-md border text-xs cursor-pointer transition ${
                                    checked || distAlreadySelected
                                      ? 'bg-red-50/75 border-red-200 text-red-900 font-medium'
                                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked || distAlreadySelected}
                                    disabled={distAlreadySelected}
                                    onChange={() => toggleMunicipality(m.id)}
                                    className="rounded border-slate-300 text-red-700 focus:ring-red-600 disabled:opacity-60"
                                  />
                                  <span className="truncate">{m.name}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Mandatory Expiration Date & Time */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="notice-expires" className="font-semibold text-slate-700">
                Mandatory Expiration Date &amp; Time *
              </label>
              <span className="text-[11px] text-red-700 font-mono-tabular font-semibold">
                {previewCountdown}
              </span>
            </div>
            <input
              id="notice-expires"
              type="datetime-local"
              required
              min={toLocalDateTimeInputValue(new Date())}
              value={expiresAtLocal}
              onChange={(e) => setExpiresAtLocal(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-red-600"
            />
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'eod', label: 'Today 5 PM' },
                  { id: 'tomorrow', label: 'Tomorrow 5 PM' },
                  { id: '3d', label: '+3 Days' },
                  { id: '7d', label: '+7 Days' },
                  { id: 'eom', label: 'End of Month' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyExpiryPreset(preset.id)}
                  className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-md cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Live Ticker Preview */}
          <div className="border border-red-200 bg-red-50/70 rounded-xl px-3.5 py-2.5 space-y-1">
            <p className="text-[11px] font-semibold text-slate-600">Live Red-Font Banner Preview</p>
            <p className="text-sm text-red-700 leading-snug break-words">
              <strong className="font-bold">
                {severity === 'warning' ? 'WARNING:' : 'REMINDER:'}{' '}
                {title.trim() || 'Headline preview'}
              </strong>{' '}
              — {message.trim() || 'Your reminder or warning message will scroll here in red font.'}{' '}
              <span className="text-xs font-mono-tabular text-red-600/85">
                ({currentUser?.name || 'Staff'} · {previewCountdown})
              </span>
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-4 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Megaphone className="w-4 h-4" />
            )}
            <span>
              {saving
                ? 'Saving...'
                : editingNoticeId
                ? repostingFromExpired
                  ? 'Re-post to Live Banner'
                  : 'Save Updated Notice'
                : 'Publish to Facts & News Banner'}
            </span>
          </button>
        </form>

        {/* Right Panel: Active Notices & Expired Archive */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              <button
                type="button"
                onClick={() => setListView('active')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition whitespace-nowrap ${
                  listView === 'active'
                    ? 'bg-white text-red-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Active Notices ({activeNotices.length})
              </button>
              <button
                type="button"
                onClick={() => setListView('expired')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                  listView === 'expired'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Expired Archive ({expiredNotices.length})</span>
              </button>
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                placeholder="Search notices..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          {filteredList.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                {listView === 'active'
                  ? 'No active warnings or reminders right now'
                  : 'No expired notices in archive'}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {listView === 'active'
                  ? 'Publish a notice using the form on the left and it will appear immediately in red font inside the Facts & News banner for your selected roles and LGUs.'
                  : 'Notices automatically move here once their exact expiration date and time passes or when ended early.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredList.map((notice) => {
                const active = isNoticeActive(notice, bannerNoticeClockMs);
                const canManage = canUserManageNotice({
                  notice,
                  viewer: currentUser,
                  viewerSupervisedDistricts: supervisedDistricts,
                });
                const isBusy = busyId === notice.id;

                return (
                  <div key={notice.id} className="p-4 sm:p-5 space-y-2.5 hover:bg-slate-50/60">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span
                            className={`font-bold inline-flex items-center gap-1 ${
                              active ? 'text-red-700' : 'text-slate-600'
                            }`}
                          >
                            {notice.severity === 'warning' ? (
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <BellRing className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{notice.severity === 'warning' ? 'WARNING' : 'REMINDER'}</span>
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono-tabular text-slate-600">
                            {active
                              ? formatNoticeCountdown(notice.expiresAt, bannerNoticeClockMs)
                              : notice.manuallyExpiredAt
                              ? `Ended early ${formatNoticeExpiryDateTime(notice.manuallyExpiredAt)}`
                              : `Expired ${formatNoticeExpiryDateTime(notice.expiresAt)}`}
                          </span>
                        </div>

                        <h3
                          className={`text-sm font-bold leading-snug ${
                            active ? 'text-red-700' : 'text-slate-800'
                          }`}
                        >
                          {notice.title}
                        </h3>
                        <p
                          className={`text-xs leading-relaxed whitespace-pre-wrap ${
                            active ? 'text-red-800/90' : 'text-slate-600'
                          }`}
                        >
                          {notice.message}
                        </p>
                      </div>

                      {canManage && (
                        <div className="flex items-center gap-1.5 shrink-0 self-start">
                          {active ? (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => loadNoticeIntoComposer(notice, false)}
                                title="Edit notice"
                                className="px-2.5 py-1.5 border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleExpireNow(notice.id)}
                                title="End notice now and move to archive"
                                className="px-2.5 py-1.5 border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <StopCircle className="w-3.5 h-3.5" />
                                )}
                                <span>End Now</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => loadNoticeIntoComposer(notice, true)}
                              title="Re-post with a new expiration date and time"
                              className="px-2.5 py-1.5 border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Re-post</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(notice)}
                            title="Delete notice permanently"
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Clean Unboxed Metadata Footer */}
                    <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                      <span>
                        <strong className="text-slate-700 font-semibold">Roles:</strong>{' '}
                        {formatNoticeTargetRoles(notice.targetRoles)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        <strong className="text-slate-700 font-semibold">Coverage:</strong>{' '}
                        {formatNoticeTargetCoverage(notice, municipalities)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        <strong className="text-slate-700 font-semibold">By:</strong>{' '}
                        {notice.createdByName} ({AUTHOR_ROLE_LABELS[notice.createdByRole]})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        <span>Cutoff: {formatNoticeExpiryDateTime(notice.expiresAt)}</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
