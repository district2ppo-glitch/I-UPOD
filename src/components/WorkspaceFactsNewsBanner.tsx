import React, { useMemo, useState } from 'react';
import { useIUPOD } from '../context/IUPODContext';
import { StaffBannerNotice } from '../types';
import {
  formatNoticeCountdown,
  formatNoticeExpiryDateTime,
  formatNoticeTargetCoverage,
  formatNoticeTargetRoles,
} from '../utils/bannerNoticeUtils';
import {
  AlertTriangle,
  BellRing,
  Cake,
  Clock,
  Megaphone,
  Pause,
  Play,
  X,
} from 'lucide-react';

interface WorkspaceFactsNewsBannerProps {
  onOpenRemindersTab: () => void;
}

const AUTHOR_ROLE_LABELS: Record<StaffBannerNotice['createdByRole'], string> = {
  super_admin: 'Super Admin',
  province_manager: 'Province Manager',
  district_supervisor: 'District Supervisor',
};

/**
 * Signed-in workspace notice & birthday bar: renders active official staff warnings/reminders
 * and today's PMOC team birthday highlights (Encoders, Assistants, Counselors, Supervisors, Managers).
 * Public Facts & Almanac items stay on the public AuthPortal and are not shown in the dashboard.
 */
export const WorkspaceFactsNewsBanner: React.FC<WorkspaceFactsNewsBannerProps> = ({
  onOpenRemindersTab,
}) => {
  const {
    currentUser,
    municipalities,
    activeBannerNoticesForUser,
    todayBirthdays,
    bannerNoticeClockMs,
    canManageBannerNotices,
    activeTheme,
  } = useIUPOD();

  const [paused, setPaused] = useState(false);
  const [selectedNotice, setSelectedNotice] = useState<StaffBannerNotice | null>(null);
  const [showBirthdayModal, setShowBirthdayModal] = useState(false);

  const hasNotices = activeBannerNoticesForUser.length > 0;
  const hasBirthdays = todayBirthdays.length > 0;
  const isDark = activeTheme.isDark;

  const durationSeconds = useMemo(() => {
    const totalItems = activeBannerNoticesForUser.length + todayBirthdays.length;
    return Math.max(36, Math.min(130, totalItems * 22));
  }, [activeBannerNoticesForUser.length, todayBirthdays.length]);

  if (!currentUser || (!hasNotices && !hasBirthdays)) return null;

  const isBirthdayOnly = hasBirthdays && !hasNotices;

  return (
    <>
      <div
        role="region"
        aria-label={
          isBirthdayOnly
            ? 'Today PMOC Team Birthdays'
            : 'Official Staff Warnings, Reminders, and Birthday Highlights'
        }
        className={`no-print w-full border-b transition-colors ${
          isBirthdayOnly
            ? isDark
              ? 'bg-pink-950/35 border-pink-800/70'
              : 'bg-pink-50/80 border-pink-200'
            : isDark
            ? 'bg-red-950/35 border-red-800/70'
            : 'bg-red-50/70 border-red-200'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center gap-3.5">
          {/* Left Context Label */}
          <div
            className={`inline-flex items-center gap-2 text-xs sm:text-[13px] font-bold whitespace-nowrap shrink-0 pr-3 border-r ${
              isBirthdayOnly
                ? isDark
                  ? 'border-pink-800/80 text-pink-300'
                  : 'border-pink-300 text-pink-700'
                : isDark
                ? 'border-red-800/80 text-red-300'
                : 'border-red-300 text-red-700'
            }`}
          >
            {isBirthdayOnly ? (
              <Cake className={`w-4 h-4 shrink-0 ${isDark ? 'text-pink-400' : 'text-pink-600'}`} />
            ) : (
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${isDark ? 'text-red-400' : 'text-red-600'}`}
              />
            )}
            <span className="font-mono-tabular">
              {isBirthdayOnly
                ? `${todayBirthdays.length} ${
                    todayBirthdays.length === 1 ? 'Birthday' : 'Birthdays'
                  } Today`
                : `${activeBannerNoticesForUser.length} ${
                    activeBannerNoticesForUser.length === 1 ? 'Notice' : 'Notices'
                  }${hasBirthdays ? ` · ${todayBirthdays.length} 🎂` : ''}`}
            </span>
          </div>

          {/* Scrolling Birthday Highlights + Official Warnings & Reminders */}
          <div className="iupod-marquee-wrap flex-1 min-w-0 overflow-hidden">
            <div
              className="iupod-marquee-track text-sm flex items-center gap-10"
              style={{
                animationDuration: `${durationSeconds}s`,
                animationPlayState: paused ? 'paused' : undefined,
              }}
            >
              {[0, 1].map((dup) => (
                <div key={dup} className="flex items-center gap-10 shrink-0 pr-10">
                  {todayBirthdays.map((b) => (
                    <button
                      key={`${dup}-bday-${b.id}`}
                      type="button"
                      onClick={() => setShowBirthdayModal(true)}
                      title="Click to view today's birthday celebrants"
                      className={`inline-flex items-center gap-2 whitespace-nowrap cursor-pointer text-left hover:underline rounded ${
                        isDark ? 'text-pink-300' : 'text-pink-800'
                      }`}
                    >
                      <Cake className="w-4 h-4 shrink-0 text-pink-600" />
                      <strong className="font-bold tracking-tight">
                        HAPPY BIRTHDAY, {b.name}!
                      </strong>
                      <span className={isDark ? 'text-pink-200 font-medium' : 'text-pink-700 font-medium'}>
                        ({b.roleLabel} · {b.scopeLabel}) — Warm greetings from the Iloilo PMOC family!
                      </span>
                    </button>
                  ))}

                  {activeBannerNoticesForUser.map((notice) => {
                    const isWarning = notice.severity === 'warning';
                    const countdown = formatNoticeCountdown(notice.expiresAt, bannerNoticeClockMs);
                    return (
                      <button
                        key={`${dup}-notice-${notice.id}`}
                        type="button"
                        onClick={() => setSelectedNotice(notice)}
                        title="Click to read full notice details"
                        className={`inline-flex items-center gap-2 whitespace-nowrap cursor-pointer text-left hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 rounded ${
                          isDark ? 'text-red-400' : 'text-red-700'
                        }`}
                      >
                        {isWarning ? (
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                        ) : (
                          <BellRing className="w-4 h-4 shrink-0" />
                        )}
                        <strong className="font-bold tracking-tight">
                          {isWarning ? 'WARNING:' : 'REMINDER:'} {notice.title}
                        </strong>
                        <span className={isDark ? 'text-red-300 font-medium' : 'text-red-700 font-medium'}>
                          — {notice.message}
                        </span>
                        <span
                          className={`text-xs font-mono-tabular ${
                            isDark ? 'text-red-300/80' : 'text-red-600/85'
                          }`}
                        >
                          ({notice.createdByName} · {countdown})
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              title={paused ? 'Resume scrolling banner' : 'Pause scrolling banner'}
              aria-label={paused ? 'Resume scrolling banner' : 'Pause scrolling banner'}
              className={`p-1.5 rounded-lg border transition cursor-pointer ${
                isDark
                  ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>

            {canManageBannerNotices && (
              <button
                type="button"
                onClick={onOpenRemindersTab}
                className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
              >
                <Megaphone className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Post / Manage</span>
                <span className="sm:hidden">Notices</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Click-to-Read Notice Details Modal */}
      {selectedNotice && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedNotice(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-red-200 rounded-2xl max-w-lg w-full shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-red-200 bg-red-50/75 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-red-700 flex items-center gap-1.5">
                  {selectedNotice.severity === 'warning' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  ) : (
                    <BellRing className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {selectedNotice.severity === 'warning'
                      ? 'Official Warning'
                      : 'Official Reminder'}
                  </span>
                </p>
                <h2 className="text-base font-bold text-red-900 mt-1">{selectedNotice.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNotice(null)}
                aria-label="Close notice details"
                className="p-1 text-red-700 hover:text-red-950 rounded cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-sm font-medium text-red-800 leading-relaxed whitespace-pre-wrap">
                {selectedNotice.message}
              </p>

              <div className="border-t border-slate-200 pt-3.5 space-y-2 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-slate-800">Posted by:</span>
                  <span>
                    {selectedNotice.createdByName} (
                    {AUTHOR_ROLE_LABELS[selectedNotice.createdByRole]})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-slate-800">Visible to:</span>
                  <span>{formatNoticeTargetRoles(selectedNotice.targetRoles)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-slate-800">Coverage:</span>
                  <span>{formatNoticeTargetCoverage(selectedNotice, municipalities)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono-tabular">
                  <Clock className="w-3.5 h-3.5 text-red-700 shrink-0" />
                  <span className="font-semibold text-slate-800">Expires:</span>
                  <span className="text-red-700 font-semibold">
                    {formatNoticeExpiryDateTime(selectedNotice.expiresAt)}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span>{formatNoticeCountdown(selectedNotice.expiresAt, bannerNoticeClockMs)}</span>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              {canManageBannerNotices && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedNotice(null);
                    onOpenRemindersTab();
                  }}
                  className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Open Reminders Manager
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedNotice(null)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Click-to-Read Birthday Celebrants Modal */}
      {showBirthdayModal && todayBirthdays.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowBirthdayModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-pink-200 rounded-2xl max-w-md w-full shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-pink-200 bg-pink-50/85 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-pink-700 flex items-center gap-1.5">
                  <Cake className="w-4 h-4 shrink-0" />
                  <span>Today&apos;s Birthday Highlights</span>
                </p>
                <h2 className="text-base font-bold text-pink-950 mt-1">
                  Happy Birthday from the i-UPOD Iloilo PMOC Team!
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowBirthdayModal(false)}
                aria-label="Close birthday highlights"
                className="p-1 text-pink-700 hover:text-pink-950 rounded cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-2.5">
              {todayBirthdays.map((b) => (
                <div
                  key={b.id}
                  className="p-3 rounded-xl bg-pink-50/60 border border-pink-200 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{b.name}</p>
                    <p className="text-xs text-pink-800">
                      {b.roleLabel} · {b.scopeLabel}
                    </p>
                  </div>
                  <Cake className="w-5 h-5 text-pink-600 shrink-0" />
                </div>
              ))}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setShowBirthdayModal(false)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
