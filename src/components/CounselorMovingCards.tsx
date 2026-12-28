import React, { useMemo, useState } from 'react';
import { Counselor } from '../types';
import { isSafeImageUrl } from '../utils/pmocUtils';
import {
  evaluateAccreditationStatus,
  formatAccreditationDate,
} from '../utils/counselorAccreditation';
import {
  AlertTriangle,
  Camera,
  Check,
  GripVertical,
  Search,
  UserCheck,
  X,
} from 'lucide-react';

function getInitials(name: string): string {
  const parts = (name || '')
    .replace(/\b(dr|mr|ms|mrs|engr|atty|hon|rev|ptr|fr)\.?\s+/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'PC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const AVATAR_TONES = [
  'from-sky-100 to-cyan-200 text-sky-900 border-sky-300/80',
  'from-emerald-100 to-teal-200 text-emerald-900 border-emerald-300/80',
  'from-amber-100 to-orange-200 text-amber-900 border-amber-300/80',
  'from-indigo-100 to-blue-200 text-indigo-900 border-indigo-300/80',
  'from-rose-100 to-pink-200 text-rose-900 border-rose-300/80',
];

function getToneForCounselor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export const CounselorFaceFrame: React.FC<{
  counselor: Counselor;
  size?: 'sm' | 'md' | 'lg';
  showPhotoSlotBadge?: boolean;
}> = ({ counselor, size = 'md', showPhotoSlotBadge = false }) => {
  const hasPhoto = Boolean(counselor.photoUrl && isSafeImageUrl(counselor.photoUrl));
  const dims =
    size === 'sm'
      ? 'w-9 h-9 text-[11px]'
      : size === 'lg'
      ? 'w-14 h-14 text-sm'
      : 'w-11 h-11 text-xs';
  const tone = getToneForCounselor(counselor.id || counselor.name);

  return (
    <div className="relative shrink-0">
      <div
        className={`${dims} rounded-full overflow-hidden border-2 flex items-center justify-center relative select-none ${
          hasPhoto
            ? 'border-white shadow-sm bg-slate-100'
            : `bg-gradient-to-br ${tone} shadow-2xs`
        }`}
      >
        {hasPhoto ? (
          <img
            src={counselor.photoUrl}
            alt={counselor.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center justify-center leading-none">
            <span className="font-bold tracking-tight">{getInitials(counselor.name)}</span>
          </div>
        )}
      </div>
      {showPhotoSlotBadge && !hasPhoto && (
        <span
          title="Face photo slot ready"
          className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-white border border-slate-300 text-slate-500 flex items-center justify-center shadow-2xs"
        >
          <Camera className="w-2.5 h-2.5" />
        </span>
      )}
    </div>
  );
};

interface CounselorAssignmentBoardProps {
  availableCounselors: Counselor[];
  allDistrictCounselors?: Counselor[];
  orientationCounselorIds: string[];
  counselingCounselorIds: string[];
  busyOnSameDateMap?: Record<string, string>; // counselorId -> municipality name where already scheduled that day
  onChangeOrientation: (ids: string[]) => void;
  onChangeCounseling: (ids: string[]) => void;
}

export const CounselorAssignmentBoard: React.FC<CounselorAssignmentBoardProps> = ({
  availableCounselors,
  allDistrictCounselors = [],
  orientationCounselorIds,
  counselingCounselorIds,
  busyOnSameDateMap = {},
  onChangeOrientation,
  onChangeCounseling,
}) => {
  const [search, setSearch] = useState('');
  const [includeDistrictPool, setIncludeDistrictPool] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [activeDropZone, setActiveDropZone] = useState<'pmo' | 'pmc' | null>(null);

  const pool = useMemo(() => {
    const base =
      includeDistrictPool && allDistrictCounselors.length > 0
        ? allDistrictCounselors
        : availableCounselors;
    const seen = new Set<string>();
    const unique: Counselor[] = [];
    for (const c of base) {
      if (c.status !== 'Active' || seen.has(c.id)) continue;
      seen.add(c.id);
      unique.push(c);
    }
    const q = search.trim().toLowerCase();
    return unique
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.department.toLowerCase().includes(q) ||
          (c.accreditationNumber || '').toLowerCase().includes(q)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [availableCounselors, allDistrictCounselors, includeDistrictPool, search]);

  const byId = useMemo(() => {
    const map = new Map<string, Counselor>();
    for (const c of [...availableCounselors, ...allDistrictCounselors]) {
      map.set(c.id, c);
    }
    return map;
  }, [availableCounselors, allDistrictCounselors]);

  const addToLane = (lane: 'pmo' | 'pmc', counselorId: string) => {
    if (lane === 'pmo') {
      if (!orientationCounselorIds.includes(counselorId)) {
        onChangeOrientation([...orientationCounselorIds, counselorId]);
      }
    } else {
      if (!counselingCounselorIds.includes(counselorId)) {
        onChangeCounseling([...counselingCounselorIds, counselorId]);
      }
    }
  };

  const removeFromLane = (lane: 'pmo' | 'pmc', counselorId: string) => {
    if (lane === 'pmo') {
      onChangeOrientation(orientationCounselorIds.filter((id) => id !== counselorId));
    } else {
      onChangeCounseling(counselingCounselorIds.filter((id) => id !== counselorId));
    }
  };

  const handleDropOnLane = (e: React.DragEvent, lane: 'pmo' | 'pmc') => {
    e.preventDefault();
    const cid = e.dataTransfer.getData('text/plain') || draggingId;
    setActiveDropZone(null);
    setDraggingId(null);
    if (cid) addToLane(lane, cid);
  };

  const renderAssignedCard = (counselorId: string, lane: 'pmo' | 'pmc') => {
    const c = byId.get(counselorId);
    if (!c) return null;
    const st = evaluateAccreditationStatus(c.accreditationValidUntil);
    const conflictMuni = busyOnSameDateMap[c.id];

    return (
      <div
        key={`${lane}-${c.id}`}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', c.id);
          setDraggingId(c.id);
        }}
        onDragEnd={() => {
          setDraggingId(null);
          setActiveDropZone(null);
        }}
        className="counselor-card-enter group bg-white border border-slate-200 hover:border-sky-400 rounded-xl p-2.5 flex items-center justify-between gap-2.5 shadow-2xs hover:-translate-y-0.5 transition-all duration-150 cursor-grab active:cursor-grabbing"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <CounselorFaceFrame counselor={c} size="sm" showPhotoSlotBadge />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 truncate">{c.name}</p>
            <p className="text-[10px] text-slate-500 truncate">
              {c.title} · {c.department}
            </p>
            {c.accreditationNumber && (
              <p className="text-[10px] font-mono-tabular text-slate-600 truncate">
                Accred. {c.accreditationNumber}
              </p>
            )}
            {(st.state === 'expired' || st.state === 'expiring_soon') && (
              <p
                className={`text-[10px] font-semibold flex items-center gap-1 mt-0.5 ${
                  st.state === 'expired' ? 'text-rose-700' : 'text-amber-700'
                }`}
              >
                <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                <span>
                  {st.state === 'expired' ? 'Expired' : st.detail} (
                  {formatAccreditationDate(c.accreditationValidUntil)})
                </span>
              </p>
            )}
            {conflictMuni && (
              <p className="text-[10px] font-semibold text-amber-800 flex items-center gap-1 mt-0.5">
                <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                <span>Also plotted in {conflictMuni} on this date</span>
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => removeFromLane(lane, c.id)}
          className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
          title="Remove counselor from this role"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-3.5 pt-3 border-t border-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 text-sky-700" />
            <span>Assign Orientation (PMO) &amp; Counseling (PMC) Counselors</span>
          </h3>
          <p className="text-[11px] text-slate-500">
            Drag counselor cards into the Orientation or Counseling lanes below (or click + PMO / + PMC). Portrait frames are ready for face photos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allDistrictCounselors.length > availableCounselors.length && (
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={includeDistrictPool}
                onChange={(e) => setIncludeDistrictPool(e.target.checked)}
                className="accent-slate-900"
              />
              <span>Include District Guest Counselors</span>
            </label>
          )}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter counselors..."
              className="pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-44"
            />
          </div>
        </div>
      </div>

      {/* Horizontal Moving Deck of Available Counselors */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-slate-600">
          Partner Counselors Deck ({pool.length} active) — Drag a card or click a role button
        </p>

        {pool.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center text-xs text-slate-500">
            No active counselors found for this municipality. Add partner counselors in the Counselors directory first.
          </div>
        ) : (
          <div className="flex gap-2.5 overflow-x-auto pb-2 pt-1 snap-x">
            {pool.map((c) => {
              const inPmo = orientationCounselorIds.includes(c.id);
              const inPmc = counselingCounselorIds.includes(c.id);
              const st = evaluateAccreditationStatus(c.accreditationValidUntil);
              const busyMuni = busyOnSameDateMap[c.id];

              return (
                <div
                  key={c.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', c.id);
                    setDraggingId(c.id);
                  }}
                  onDragEnd={() => {
                    setDraggingId(null);
                    setActiveDropZone(null);
                  }}
                  className={`snap-start w-56 shrink-0 rounded-xl border p-3 bg-white transition-all duration-150 cursor-grab active:cursor-grabbing hover:-translate-y-1 hover:shadow-md flex flex-col justify-between gap-2.5 ${
                    draggingId === c.id
                      ? 'opacity-50 scale-95 border-sky-500'
                      : inPmo || inPmc
                      ? 'border-sky-300 bg-sky-50/30'
                      : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <CounselorFaceFrame counselor={c} size="md" showPhotoSlotBadge />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-1">
                        <p className="text-xs font-bold text-slate-900 leading-snug truncate">
                          {c.name}
                        </p>
                        <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      </div>
                      <p className="text-[10px] text-slate-500 truncate">{c.title}</p>
                      <p className="text-[10px] text-slate-500 truncate">{c.department}</p>
                      {c.accreditationNumber && (
                        <p className="text-[10px] font-mono-tabular text-slate-600 truncate mt-0.5">
                          {c.accreditationNumber}
                        </p>
                      )}
                    </div>
                  </div>

                  {(st.state === 'expired' || st.state === 'expiring_soon' || busyMuni) && (
                    <div className="text-[10px] space-y-0.5">
                      {(st.state === 'expired' || st.state === 'expiring_soon') && (
                        <p
                          className={`font-semibold truncate ${
                            st.state === 'expired' ? 'text-rose-700' : 'text-amber-700'
                          }`}
                        >
                          {st.state === 'expired' ? 'Accreditation Expired' : st.detail}
                        </p>
                      )}
                      {busyMuni && (
                        <p className="font-semibold text-amber-800 truncate">
                          Booked in {busyMuni} on date
                        </p>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() =>
                        inPmo ? removeFromLane('pmo', c.id) : addToLane('pmo', c.id)
                      }
                      className={`py-1 px-2 rounded-md text-[10px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition ${
                        inPmo
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800'
                      }`}
                    >
                      {inPmo && <Check className="w-3 h-3" />}
                      <span>{inPmo ? 'PMO Set' : '+ PMO'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        inPmc ? removeFromLane('pmc', c.id) : addToLane('pmc', c.id)
                      }
                      className={`py-1 px-2 rounded-md text-[10px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition ${
                        inPmc
                          ? 'bg-sky-700 text-white'
                          : 'bg-slate-100 hover:bg-sky-50 text-slate-700 hover:text-sky-800'
                      }`}
                    >
                      {inPmc && <Check className="w-3 h-3" />}
                      <span>{inPmc ? 'PMC Set' : '+ PMC'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Two Drop Lanes: Orientation (PMO) & Counseling (PMC) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Orientation (PMO) Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setActiveDropZone('pmo');
          }}
          onDragLeave={() => setActiveDropZone((z) => (z === 'pmo' ? null : z))}
          onDrop={(e) => handleDropOnLane(e, 'pmo')}
          className={`rounded-xl border-2 border-dashed p-3.5 space-y-2.5 transition-colors min-h-[124px] ${
            activeDropZone === 'pmo'
              ? 'border-emerald-500 bg-emerald-50/70'
              : 'border-slate-200 bg-slate-50/60'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-900">Orientation Team (PMO)</p>
              <p className="text-[10px] text-slate-500">
                Auto-fills PMO Certificate · Min. 2 counselors recommended
              </p>
            </div>
            <span
              className={`font-mono-tabular text-[11px] font-bold ${
                orientationCounselorIds.length >= 2 ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {orientationCounselorIds.length}/2+
            </span>
          </div>

          {orientationCounselorIds.length === 0 ? (
            <div className="py-5 text-center text-[11px] text-slate-400">
              Drop counselor cards here for Orientation (PMO)
            </div>
          ) : (
            <div className="space-y-2">
              {orientationCounselorIds.map((id) => renderAssignedCard(id, 'pmo'))}
            </div>
          )}
        </div>

        {/* Counseling (PMC) Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setActiveDropZone('pmc');
          }}
          onDragLeave={() => setActiveDropZone((z) => (z === 'pmc' ? null : z))}
          onDrop={(e) => handleDropOnLane(e, 'pmc')}
          className={`rounded-xl border-2 border-dashed p-3.5 space-y-2.5 transition-colors min-h-[124px] ${
            activeDropZone === 'pmc'
              ? 'border-sky-500 bg-sky-50/70'
              : 'border-slate-200 bg-slate-50/60'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-900">Counseling Team (PMC)</p>
              <p className="text-[10px] text-slate-500">
                Auto-fills PMC Certificate · Min. 1 counselor recommended
              </p>
            </div>
            <span
              className={`font-mono-tabular text-[11px] font-bold ${
                counselingCounselorIds.length >= 1 ? 'text-sky-700' : 'text-amber-700'
              }`}
            >
              {counselingCounselorIds.length}/1+
            </span>
          </div>

          {counselingCounselorIds.length === 0 ? (
            <div className="py-5 text-center text-[11px] text-slate-400">
              Drop counselor cards here for Counseling (PMC)
            </div>
          ) : (
            <div className="space-y-2">
              {counselingCounselorIds.map((id) => renderAssignedCard(id, 'pmc'))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface SessionCounselorMovingStripProps {
  orientationCounselors: Counselor[];
  counselingCounselors: Counselor[];
}

/**
 * Compact moving portrait card showcase displayed on each schedule card & calendar detail popup.
 * Smoothly glides when 3+ counselor cards are assigned (pausing on hover/focus) and displays
 * face-photo-ready circular portrait frames with PMO / PMC role labels.
 */
export const SessionCounselorMovingStrip: React.FC<SessionCounselorMovingStripProps> = ({
  orientationCounselors,
  counselingCounselors,
}) => {
  const entries = useMemo(() => {
    const map = new Map<
      string,
      { counselor: Counselor; doesPmo: boolean; doesPmc: boolean }
    >();
    for (const c of orientationCounselors) {
      map.set(c.id, { counselor: c, doesPmo: true, doesPmc: false });
    }
    for (const c of counselingCounselors) {
      const existing = map.get(c.id);
      if (existing) {
        existing.doesPmc = true;
      } else {
        map.set(c.id, { counselor: c, doesPmo: false, doesPmc: true });
      }
    }
    return Array.from(map.values());
  }, [orientationCounselors, counselingCounselors]);

  if (entries.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-500">
        No Orientation or Counseling counselors assigned yet.
      </div>
    );
  }

  const shouldGlide = entries.length >= 3;
  const displayList = shouldGlide ? [...entries, ...entries] : entries;

  return (
    <div className="counselor-strip-wrap overflow-hidden rounded-lg bg-slate-50/80 border border-slate-200/80 p-1.5">
      <div
        className={
          shouldGlide
            ? 'counselor-strip-track flex items-stretch gap-2'
            : 'flex items-stretch gap-2 overflow-x-auto'
        }
      >
        {displayList.map((item, idx) => {
          const roleText =
            item.doesPmo && item.doesPmc
              ? 'PMO & PMC'
              : item.doesPmo
              ? 'Orientation (PMO)'
              : 'Counseling (PMC)';
          const roleColor =
            item.doesPmo && item.doesPmc
              ? 'text-indigo-700'
              : item.doesPmo
              ? 'text-emerald-700'
              : 'text-sky-700';

          return (
            <div
              key={`${item.counselor.id}-${idx}`}
              className="w-44 shrink-0 bg-white border border-slate-200 rounded-lg px-2.5 py-2 flex items-center gap-2 shadow-2xs hover:-translate-y-0.5 hover:border-sky-300 transition-transform duration-150"
            >
              <CounselorFaceFrame counselor={item.counselor} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-slate-900 truncate leading-tight">
                  {item.counselor.name}
                </p>
                <p className={`text-[10px] font-semibold truncate ${roleColor}`}>
                  {roleText}
                </p>
                <p className="text-[9.5px] text-slate-500 truncate">
                  {item.counselor.department}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
