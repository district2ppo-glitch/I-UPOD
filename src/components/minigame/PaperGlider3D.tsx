import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  DailyThrowPhase,
  FlightOutcome,
  GliderSabotageDebuffType,
  GliderUpgradeId,
  PaperGliderSnapshot,
  PaperMaterialTier,
  PlaneDamageCondition,
} from './paperGliderTypes';
import {
  computeRepairCost,
  DAMAGE_TIERS,
  getGliderDebuffMeta,
  getGliderSeasonTheme,
  getManilaDateParts,
  getMonthlyCutoffState,
  GLIDER_SABOTAGE_DEBUFFS,
  GLIDER_UPGRADE_CATALOG,
  PAPER_MATERIALS,
} from './paperGliderThemes';
import { generateDailyValleyCourse } from './paperGliderWorldGen';
import {
  applyGliderSabotage,
  buyGliderUpgrade,
  fetchPaperGliderSnapshot,
  resetLocalGliderToday,
  resolvePlaneRepairOrMode,
  simulateGliderSabotageLocal,
  submitFinalGliderThrow,
} from './paperGliderService';
import { PaperGliderCanvas } from './PaperGliderCanvas';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  FastForward,
  Flame,
  FlaskConical,
  Loader2,
  Plane,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Star,
  Trophy,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react';

export interface PaperGlider3DProps {
  userId: string;
  playerName: string;
  groupTag: string;
  isSuperAdmin?: boolean;
  isSandboxMode?: boolean;
  asModal?: boolean;
  onClose?: () => void;
}

type SideTab = 'leaderboard' | 'shop' | 'hall_of_fame';

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/**
 * Clean visual SVG damage diagram of the Paper Glider shown inside the Post-Throw Repair Modal.
 */
const PlaneDamageDiagram: React.FC<{
  condition: PlaneDamageCondition;
  materialTier: PaperMaterialTier;
  isFreeFold: boolean;
}> = ({ condition, materialTier, isFreeFold }) => {
  const mat = PAPER_MATERIALS[isFreeFold ? 0 : materialTier];
  const isWater = condition === 'waterlogged';
  const isTorn = condition === 'torn_wing';
  const isCrumpled = condition === 'minor_crumple';
  const isShredded = condition === 'shredded';

  return (
    <div className="relative w-full h-36 rounded-xl bg-slate-950/90 border border-white/10 flex items-center justify-center overflow-hidden">
      <svg viewBox="0 0 260 120" className="w-56 h-28" aria-label={`Plane condition: ${condition}`}>
        {/* Soft highlight glow */}
        <ellipse
          cx="130"
          cy="68"
          rx="85"
          ry="34"
          fill={DAMAGE_TIERS[condition].badgeColor}
          fillOpacity="0.12"
        />

        {isShredded ? (
          /* Shredded scattered paper fragments */
          <g stroke="#ef4444" strokeWidth="1.5">
            <polygon points="78,42 118,32 108,68" fill={mat.bodyColor} opacity="0.85" />
            <polygon points="134,26 178,48 144,64" fill={mat.bodyColor} opacity="0.85" />
            <polygon points="94,76 138,70 124,96" fill={mat.accentStripe} opacity="0.8" />
            <polygon points="152,72 192,84 160,96" fill={mat.bodyColor} opacity="0.75" />
            <path d="M116 36 L142 82 M152 38 L108 80" stroke="#ef4444" strokeWidth="2.5" strokeDasharray="4 3" />
          </g>
        ) : (
          <g>
            {/* Left Wing */}
            <polygon
              points={isCrumpled ? '136,22 52,86 120,82' : '130,18 46,88 120,82'}
              fill={isWater ? '#94a3b8' : mat.bodyColor}
              stroke="#334155"
              strokeWidth="1.6"
            />
            {/* Right Wing (jagged tear notch if Torn Wing!) */}
            <polygon
              points={
                isTorn
                  ? '130,18 140,82 178,86 168,66 196,60 170,46'
                  : '130,18 140,82 214,88'
              }
              fill={isWater ? '#94a3b8' : mat.bodyColor}
              stroke={isTorn ? '#f97316' : '#334155'}
              strokeWidth={isTorn ? '2.2' : '1.6'}
            />
            {/* Center Keel Fold */}
            <polygon
              points="130,18 120,82 130,98 140,82"
              fill={mat.accentStripe}
              opacity="0.9"
            />

            {/* Condition Overlays */}
            {isCrumpled && (
              <g>
                <circle cx="132" cy="22" r="10" fill="#facc15" fillOpacity="0.28" stroke="#facc15" strokeWidth="1.8" strokeDasharray="3 2" />
                <text x="164" y="25" fill="#fde047" fontSize="9" fontWeight="bold">
                  CRUMPLED NOSE
                </text>
              </g>
            )}
            {isWater && (
              <g fill="#38bdf8">
                <circle cx="88" cy="76" r="4" opacity="0.85" />
                <circle cx="164" cy="72" r="5" opacity="0.85" />
                <circle cx="122" cy="54" r="3.5" opacity="0.85" />
                <text x="130" y="112" textAnchor="middle" fill="#7dd3fc" fontSize="9.5" fontWeight="bold">
                  SOAKED &amp; HEAVY
                </text>
              </g>
            )}
            {isTorn && (
              <g>
                <path d="M168 48 L194 60 L168 68" stroke="#f97316" strokeWidth="2.4" fill="none" />
                <text x="195" y="42" textAnchor="middle" fill="#fb923c" fontSize="9" fontWeight="bold">
                  WING TEAR
                </text>
              </g>
            )}
          </g>
        )}
      </svg>

      <span
        className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold border"
        style={{
          color: DAMAGE_TIERS[condition].badgeColor,
          borderColor: `${DAMAGE_TIERS[condition].badgeColor}66`,
          backgroundColor: `${DAMAGE_TIERS[condition].badgeColor}1a`,
        }}
      >
        {DAMAGE_TIERS[condition].label}
      </span>
    </div>
  );
};

export const PaperGlider3D: React.FC<PaperGlider3DProps> = ({
  userId,
  playerName,
  groupTag,
  isSuperAdmin = false,
  isSandboxMode = false,
  asModal = true,
  onClose,
}) => {
  const [snapshot, setSnapshot] = useState<PaperGliderSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [phase, setPhase] = useState<DailyThrowPhase>('practice_1');
  const [throwNonce, setThrowNonce] = useState(0);
  const [isFlying, setIsFlying] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<FlightOutcome | null>(null);
  const [sideTab, setSideTab] = useState<SideTab>('leaderboard');
  const [lbMode, setLbMode] = useState<'players' | 'groups'>('players');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Sandbox / Super Admin month preview
  const [previewMonthOverride, setPreviewMonthOverride] = useState<number | null>(null);

  // Live 10:00 PM Asia/Manila cutoff countdown
  const [cutoff, setCutoff] = useState(() => getMonthlyCutoffState());
  useEffect(() => {
    const id = window.setInterval(() => setCutoff(getMonthlyCutoffState()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Immediate Post-Throw Flight Summary & Repair Modal
  const [repairModalOutcome, setRepairModalOutcome] = useState<FlightOutcome | null>(null);
  const [pendingSabotageAfterRepair, setPendingSabotageAfterRepair] = useState(false);

  // Top 5 Sabotage Modal
  const [sabotageModalOpen, setSabotageModalOpen] = useState(false);
  const [selectedTargetUserId, setSelectedTargetUserId] = useState('');
  const [selectedDebuff, setSelectedDebuff] = useState<GliderSabotageDebuffType>('soggy_paper');
  const [sabotageSubmitting, setSabotageSubmitting] = useState(false);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    const data = await fetchPaperGliderSnapshot({
      userId,
      playerName,
      groupTag,
      sandbox: isSandboxMode,
    });
    setSnapshot(data);
    if (data.todayScoreRecord && !isSandboxMode) {
      setPhase('completed');
    } else if (!data.todayScoreRecord && phase === 'completed') {
      setPhase('practice_1');
    }
    setLoading(false);
  }, [userId, playerName, groupTag, isSandboxMode]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const manila = useMemo(() => getManilaDateParts(), []);
  const activeMonth = previewMonthOverride || manila.month;
  const theme = useMemo(() => getGliderSeasonTheme(activeMonth), [activeMonth]);
  const todayDateStr = snapshot?.todayMmDdYyyy || manila.dateMmDdYyyy;

  const dailyCourse = useMemo(
    () => generateDailyValleyCourse(todayDateStr, previewMonthOverride || undefined),
    [todayDateStr, previewMonthOverride]
  );

  const activeDebuff: GliderSabotageDebuffType | null =
    snapshot?.incomingSabotageToday?.debuffType || null;

  const top5Players = useMemo(
    () => (snapshot?.leaderboard || []).slice(0, 5),
    [snapshot?.leaderboard]
  );

  const isCustomActive = Boolean(
    snapshot && snapshot.planeStatus.activePlaneMode === 'custom' && snapshot.upgrades.materialTier > 0
  );
  const blockedByShredded = Boolean(
    snapshot && isCustomActive && snapshot.planeStatus.condition === 'shredded'
  );
  const currentRepairCost = snapshot
    ? computeRepairCost(
        snapshot.planeStatus.condition,
        snapshot.upgrades.materialTier,
        snapshot.planeStatus.activePlaneMode
      )
    : 0;

  const handleThrowComplete = useCallback(
    async (outcome: FlightOutcome) => {
      setIsFlying(false);
      setLastOutcome(outcome);

      if (outcome.isPractice) {
        return;
      }

      // Final Official Throw! Record score & damage, then open Flight Summary & Repair Modal!
      setPhase('completed');
      setBusyMsg('Saving Official Flight Distance & Score...');
      const res = await submitFinalGliderThrow({
        userId,
        playerName,
        groupTag,
        distanceMeters: outcome.distanceMeters,
        starsCollected: outcome.starsCollected,
        distancePoints: outcome.distancePoints,
        starPoints: outcome.starPoints,
        totalScore: outcome.totalScore,
        endingCondition: outcome.endingCondition,
        damageCause: outcome.damageCause,
        sabotageOrbHit: outcome.sabotageOrbsHit > 0,
        coatingUsedForWaterlog: outcome.coatingSavedWaterlog,
        debuffApplied: activeDebuff,
        sandbox: isSandboxMode,
      });
      setBusyMsg(null);

      if (!res.success) {
        setToast({ type: 'err', text: res.error || 'Could not record official flight.' });
        return;
      }

      await loadSnapshot();
      setRepairModalOutcome(outcome);
      if (outcome.sabotageOrbsHit > 0) {
        setPendingSabotageAfterRepair(true);
      }
    },
    [userId, playerName, groupTag, activeDebuff, isSandboxMode, loadSnapshot]
  );

  const handleCloseRepairModal = () => {
    setRepairModalOutcome(null);
    if (pendingSabotageAfterRepair) {
      setPendingSabotageAfterRepair(false);
      setSabotageModalOpen(true);
    }
  };

  const handlePlaneResolution = async (
    resolution: 'repair_now' | 'fly_damaged' | 'switch_free_fold' | 'equip_custom',
    closeModal = false
  ) => {
    if (!snapshot) return;
    setBusyMsg('Updating glider status...');
    const res = await resolvePlaneRepairOrMode({
      userId,
      resolution,
      spendablePoints: snapshot.spendablePoints,
      sandbox: isSandboxMode,
    });
    setBusyMsg(null);

    if (!res.success) {
      setToast({ type: 'err', text: res.error || 'Could not update plane status.' });
      return;
    }

    const msgMap: Record<typeof resolution, string> = {
      repair_now: `Plane repaired & crisp! (-${res.costPaid || 0} pts)`,
      fly_damaged: 'Plane kept as-is for tomorrow’s throw.',
      switch_free_fold: 'Switched to Base Free Fold Notebook Plane (0 pts — always ready!).',
      equip_custom: 'Equipped your Custom Upgraded Paper Glider!',
    };
    setToast({ type: 'ok', text: msgMap[resolution] });
    await loadSnapshot();
    if (closeModal) {
      handleCloseRepairModal();
    }
  };

  const handleAdvancePhase = () => {
    setLastOutcome(null);
    if (phase === 'practice_1') {
      setPhase('practice_2');
      setThrowNonce((n) => n + 1);
    } else if (phase === 'practice_2') {
      setPhase('final_official');
      setThrowNonce((n) => n + 1);
    }
  };

  const handleSkipToFinal = () => {
    if (isFlying || phase === 'final_official' || phase === 'completed') return;
    setLastOutcome(null);
    setPhase('final_official');
    setThrowNonce((n) => n + 1);
  };

  const handleBuyUpgrade = async (upgradeId: GliderUpgradeId) => {
    if (!snapshot) return;
    setToast(null);
    setBusyMsg('Crafting glider upgrade...');
    const res = await buyGliderUpgrade({
      userId,
      upgradeId,
      spendablePoints: snapshot.spendablePoints,
      sandbox: isSandboxMode,
    });
    setBusyMsg(null);
    if (res.success) {
      setToast({ type: 'ok', text: 'Upgrade installed on your 3D Paper Glider!' });
      await loadSnapshot();
    } else {
      setToast({ type: 'err', text: res.error || 'Upgrade purchase failed.' });
    }
  };

  const handleSubmitSabotage = async () => {
    if (!selectedTargetUserId) return;
    const target = top5Players.find((p) => p.userId === selectedTargetUserId);
    if (!target) return;
    setSabotageSubmitting(true);
    const res = await applyGliderSabotage({
      attackerUserId: userId,
      attackerName: playerName,
      targetUserId: target.userId,
      targetName: target.playerName,
      targetHasMockShield: target.hasShield,
      debuffType: selectedDebuff,
      sandbox: isSandboxMode,
    });
    setSabotageSubmitting(false);

    if (!res.success) {
      setToast({ type: 'err', text: res.error || 'Sabotage failed.' });
      return;
    }

    setSabotageModalOpen(false);
    setSelectedTargetUserId('');
    const meta = getGliderDebuffMeta(selectedDebuff);
    setToast({
      type: 'ok',
      text: res.blockedByShield
        ? `${target.playerName}'s Protective Coating blocked your ${meta.name}!`
        : `Sabotage armed! ${target.playerName} will face ${meta.name} tomorrow (${snapshot?.tomorrowMmDdYyyy}).`,
    });
    await loadSnapshot();
  };

  const handleLabResetToday = async () => {
    resetLocalGliderToday(userId, isSandboxMode);
    setLastOutcome(null);
    setRepairModalOutcome(null);
    setPhase('practice_1');
    setThrowNonce((n) => n + 1);
    setToast({
      type: 'ok',
      text: isSandboxMode
        ? 'Sandbox Reset: Ready for a fresh 3D flight!'
        : 'Super Admin Test: Reset today’s local throw to Practice 1/2.',
    });
    await loadSnapshot();
  };

  const handleLabSimulateDebuff = async (debuff: GliderSabotageDebuffType) => {
    const res = simulateGliderSabotageLocal(userId, playerName, debuff, isSandboxMode);
    setToast({
      type: 'ok',
      text: res.blockedByShield
        ? `Protective Coating blocked simulated ${getGliderDebuffMeta(debuff).name}!`
        : `Simulated ${getGliderDebuffMeta(debuff).name} active for today’s valley.`,
    });
    await loadSnapshot();
  };

  const shotBadgeInfo =
    phase === 'practice_1'
      ? { label: 'PRACTICE 1 / 2', cls: 'bg-sky-500/20 border-sky-400/50 text-sky-200' }
      : phase === 'practice_2'
      ? { label: 'PRACTICE 2 / 2', cls: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200' }
      : phase === 'final_official'
      ? { label: 'FINAL OFFICIAL THROW', cls: 'bg-amber-500/25 border-amber-400 text-amber-200 animate-pulse' }
      : { label: 'OFFICIAL FLIGHT LOGGED', cls: 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200' };

  const activeMaterial = PAPER_MATERIALS[isCustomActive ? snapshot!.upgrades.materialTier : 0];
  const modalRepairCost =
    repairModalOutcome && snapshot
      ? computeRepairCost(
          repairModalOutcome.endingCondition,
          snapshot.upgrades.materialTier,
          snapshot.planeStatus.activePlaneMode
        )
      : 0;

  const content = (
    <div
      className="bg-slate-950 text-white rounded-2xl border border-white/15 shadow-2xl w-full max-w-6xl max-h-[95vh] flex flex-col overflow-hidden"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Season Header */}
      <div
        className="px-4 sm:px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3"
        style={{ background: `linear-gradient(120deg, ${theme.skyTop}, ${theme.skyHorizon})` }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/25 shadow-inner"
            style={{ backgroundColor: theme.badgeBg }}
          >
            <Plane className="w-5 h-5" style={{ color: theme.accentPrimary }} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold tracking-tight text-white">
                Paper Glider 3D
              </h2>
              {isSandboxMode && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/60 text-amber-200 text-[10.5px] font-extrabold inline-flex items-center gap-1">
                  <FlaskConical className="w-3 h-3" />
                  SANDBOX
                </span>
              )}
              <span
                className="px-2 py-0.5 rounded-full text-[10.5px] font-bold border border-white/20"
                style={{ backgroundColor: theme.badgeBg, color: theme.badgeText }}
              >
                {theme.seasonName}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-black/35 text-slate-200 text-[10.5px] font-mono-tabular">
                Daily Seed: {todayDateStr}
              </span>
            </div>
            <p className="text-[11px] text-slate-200/90 mt-0.5 truncate">
              {theme.tagline} · Pilot: <strong>{playerName}</strong> ({groupTag})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="px-3 py-1.5 rounded-xl bg-black/40 border border-white/15 text-right">
            <p className="text-[9.5px] uppercase tracking-wider text-slate-300 font-semibold flex items-center justify-end gap-1">
              <Clock className="w-3 h-3 text-amber-300" />
              <span>Season Cutoff ({cutoff.cutoffDateMmDdYyyy} · 10:00 PM)</span>
            </p>
            <p className="text-xs font-mono-tabular font-bold text-amber-300">
              {cutoff.formattedCountdown}
            </p>
          </div>

          <div className="px-3 py-1.5 rounded-xl bg-black/40 border border-amber-400/35 text-right">
            <p className="text-[9.5px] uppercase tracking-wider text-amber-200 font-semibold flex items-center justify-end gap-1">
              <Coins className="w-3 h-3 text-amber-300" />
              <span>Shop Points</span>
            </p>
            <p className="text-xs font-mono-tabular font-bold text-white">
              {snapshot?.spendablePoints ?? 0} pts
            </p>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              aria-label="Close Paper Glider 3D"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Sandbox / Super Admin Testing Toolbar */}
      {(isSandboxMode || isSuperAdmin) && (
        <div className="px-4 py-2 bg-amber-950/50 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-bold text-amber-300 mr-1">
              <FlaskConical className="w-3.5 h-3.5" />
              <span>{isSandboxMode ? 'Sandbox Flight Lab:' : 'Super Admin Lab:'}</span>
            </span>
            <select
              value={previewMonthOverride ?? ''}
              onChange={(e) =>
                setPreviewMonthOverride(e.target.value ? Number(e.target.value) : null)
              }
              className="px-2 py-0.5 rounded bg-slate-900 border border-amber-400/40 text-amber-100 text-[11px]"
              aria-label="Preview season month"
            >
              <option value="">Live Month ({MONTH_SHORT[manila.month - 1]})</option>
              {MONTH_SHORT.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {idx + 1}. {m} Valley
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleLabResetToday}
              className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-white/20 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{isSandboxMode ? 'New Sandbox Flight' : 'Reset Today’s Throw'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleLabSimulateDebuff('dense_fog')}
              className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-white/20 text-slate-200 cursor-pointer"
            >
              Test Dense Fog
            </button>
            <button
              type="button"
              onClick={() => setSabotageModalOpen(true)}
              className="px-2 py-0.5 rounded bg-fuchsia-900/60 hover:bg-fuchsia-800/70 border border-fuchsia-400/40 text-fuchsia-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Zap className="w-3 h-3" />
              <span>Test Sabotage Modal</span>
            </button>
          </div>
          <span className="text-[10px] text-amber-200/80 font-mono-tabular">
            {isSandboxMode
              ? 'Sandbox Isolated · Live Flights Safe'
              : `Data: ${snapshot?.source === 'supabase' ? 'Supabase Live' : '44-Player Local Mock'}`}
          </span>
        </div>
      )}

      {/* Main Split: Left 3D Flight Deck + Right Leaderboard / Upgrade Hangar / Hall of Fame */}
      <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT COLUMN */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          {/* Throw Phase Tracker & Skip Practice */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2.5 py-1 rounded-lg border text-xs font-extrabold tracking-wide ${shotBadgeInfo.cls}`}>
                {shotBadgeInfo.label}
              </span>
              <span className="text-[11px] text-slate-400">
                {phase === 'final_official'
                  ? 'Distance & stars count! Sabotage Orbs & real plane damage are LIVE.'
                  : phase === 'completed'
                  ? `Official flight logged for ${todayDateStr}.`
                  : 'Test launch pitch, thermals & winds freely (zero repair cost!).'}
              </span>
            </div>

            {(phase === 'practice_1' || phase === 'practice_2') && !isFlying && (
              <button
                type="button"
                onClick={handleSkipToFinal}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>Skip Practice → Final Throw</span>
              </button>
            )}
          </div>

          {/* Active Glider & Condition Bar (Free Fold vs Custom Plane + Quick Repair) */}
          {snapshot && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 border border-white/10 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-white/10 text-white font-bold">
                  Plane: {activeMaterial.name}
                </span>
                <span
                  className="px-2 py-0.5 rounded-md font-bold border"
                  style={{
                    color: DAMAGE_TIERS[isCustomActive ? snapshot.planeStatus.condition : 'intact'].badgeColor,
                    borderColor: `${DAMAGE_TIERS[isCustomActive ? snapshot.planeStatus.condition : 'intact'].badgeColor}55`,
                    backgroundColor: `${DAMAGE_TIERS[isCustomActive ? snapshot.planeStatus.condition : 'intact'].badgeColor}18`,
                  }}
                >
                  {isCustomActive
                    ? DAMAGE_TIERS[snapshot.planeStatus.condition].label
                    : 'Intact (Always Free Re-Fold)'}
                </span>
                {snapshot.upgrades.protectiveCoatingCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-semibold inline-flex items-center gap-1">
                    <Shield className="w-3 h-3" />
                    Coating ×{snapshot.upgrades.protectiveCoatingCount}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {isCustomActive && snapshot.planeStatus.condition !== 'intact' && (
                  <button
                    type="button"
                    onClick={() => handlePlaneResolution('repair_now')}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Wrench className="w-3 h-3" />
                    <span>Repair ({currentRepairCost} pts)</span>
                  </button>
                )}
                {snapshot.upgrades.materialTier > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      handlePlaneResolution(isCustomActive ? 'switch_free_fold' : 'equip_custom')
                    }
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 font-semibold cursor-pointer"
                  >
                    {isCustomActive ? 'Use Free Fold (0 pts)' : 'Equip Custom Plane'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Incoming Sabotage / Shield Notice */}
          {snapshot?.blockedSabotageToday && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                <strong>Protective Coating Triggered!</strong> Blocked{' '}
                <strong>{getGliderDebuffMeta(snapshot.blockedSabotageToday.debuffType).name}</strong>{' '}
                from {snapshot.blockedSabotageToday.attackerName}.
              </span>
            </div>
          )}
          {activeDebuff && snapshot?.incomingSabotageToday && (
            <div className="px-3.5 py-2 rounded-xl bg-rose-950/70 border border-rose-500/50 text-rose-100 text-xs flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                <strong>Sabotage Active:</strong>{' '}
                {getGliderDebuffMeta(activeDebuff).name} (sent by{' '}
                {snapshot.incomingSabotageToday.attackerName}) —{' '}
                {getGliderDebuffMeta(activeDebuff).shortDesc}
              </span>
            </div>
          )}

          {toast && (
            <div
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                toast.type === 'ok'
                  ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
                  : 'bg-rose-950/70 border-rose-500/50 text-rose-200'
              }`}
            >
              <span>{toast.text}</span>
              <button type="button" onClick={() => setToast(null)} className="text-white/60 hover:text-white cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Three.js 3D Paper Glider Viewport */}
          <div className="relative flex flex-col items-center">
            {loading || !snapshot ? (
              <div className="w-full max-w-[700px] aspect-[720/480] rounded-2xl bg-slate-900 border border-white/10 flex flex-col items-center justify-center gap-2 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
                <span className="text-xs font-medium">
                  Generating 3D valley for {todayDateStr}...
                </span>
              </div>
            ) : (
              <PaperGliderCanvas
                course={dailyCourse}
                theme={theme}
                phase={phase}
                upgrades={snapshot.upgrades}
                planeStatus={snapshot.planeStatus}
                activeDebuff={activeDebuff}
                locked={cutoff.isScoringLocked && phase === 'final_official' && !isSandboxMode}
                blockedByShredded={blockedByShredded}
                throwNonce={throwNonce}
                onThrowStart={() => {
                  setIsFlying(true);
                  setLastOutcome(null);
                }}
                onThrowComplete={handleThrowComplete}
              />
            )}

            {/* Practice Post-Throw Banner (with Practice Damage — Free Reset protection!) */}
            {lastOutcome && lastOutcome.isPractice && !isFlying && (
              <div className="mt-3 w-full max-w-[700px] p-3.5 rounded-xl bg-slate-900 border border-sky-500/35 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold text-sky-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      Practice Flight: {lastOutcome.distanceMeters}m (Peak {lastOutcome.maxAltitudeMeters}m · ★{' '}
                      {lastOutcome.starsCollected})
                    </span>
                  </p>
                  {lastOutcome.endingCondition !== 'intact' ? (
                    <p className="text-[11px] text-emerald-300 font-semibold mt-0.5">
                      Practice Damage ({DAMAGE_TIERS[lastOutcome.endingCondition].label}: {lastOutcome.damageCause}) — Free Reset! Zero repair cost.
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Clean landing! Adjust throw pitch & bank into thermals for your Final Official Throw.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleAdvancePhase}
                  className="px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
                >
                  {phase === 'practice_1' ? 'Next: Practice 2/2' : 'Start FINAL Official Throw'}
                </button>
              </div>
            )}

            {/* Completed Today Summary */}
            {phase === 'completed' && !isFlying && snapshot?.todayScoreRecord && (
              <div className="mt-3 w-full max-w-[700px] p-3.5 rounded-xl bg-emerald-950/45 border border-emerald-500/35 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-emerald-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Official Flight Logged ({todayDateStr})</span>
                  </p>
                  <p className="text-[11px] text-emerald-100/80 mt-0.5">
                    Distance: <strong>{snapshot.todayScoreRecord.distanceMeters}m</strong> · Stars:{' '}
                    <strong>★ {snapshot.todayScoreRecord.starsCollected}</strong> · Earned:{' '}
                    <strong>+{snapshot.todayScoreRecord.totalScore} pts</strong>
                  </p>
                </div>
                {isSandboxMode && (
                  <button
                    type="button"
                    onClick={handleLabResetToday}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Fly Again (Sandbox)
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Leaderboard / Upgrade Hangar / Hall of Fame */}
        <div className="lg:col-span-5 bg-slate-900 border border-white/10 rounded-2xl flex flex-col overflow-hidden">
          <div className="grid grid-cols-3 border-b border-white/10 text-xs font-bold">
            <button
              type="button"
              onClick={() => setSideTab('leaderboard')}
              className={`py-3 px-2 flex items-center justify-center gap-1.5 cursor-pointer border-b-2 transition ${
                sideTab === 'leaderboard'
                  ? 'border-amber-400 text-amber-300 bg-white/5'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Leaderboard</span>
            </button>
            <button
              type="button"
              onClick={() => setSideTab('shop')}
              className={`py-3 px-2 flex items-center justify-center gap-1.5 cursor-pointer border-b-2 transition ${
                sideTab === 'shop'
                  ? 'border-sky-400 text-sky-300 bg-white/5'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Hangar Shop</span>
            </button>
            <button
              type="button"
              onClick={() => setSideTab('hall_of_fame')}
              className={`py-3 px-2 flex items-center justify-center gap-1.5 cursor-pointer border-b-2 transition ${
                sideTab === 'hall_of_fame'
                  ? 'border-fuchsia-400 text-fuchsia-300 bg-white/5'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <Crown className="w-3.5 h-3.5" />
              <span>Hall of Fame</span>
            </button>
          </div>

          {/* LEADERBOARD TAB */}
          {sideTab === 'leaderboard' && (
            <div className="p-3.5 flex-1 flex flex-col gap-2.5 overflow-hidden">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-white/10 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setLbMode('players')}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${
                      lbMode === 'players' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Pilots ({snapshot?.leaderboard.length ?? 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLbMode('groups')}
                    className={`px-2.5 py-1 rounded-md cursor-pointer inline-flex items-center gap-1 ${
                      lbMode === 'groups' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Users className="w-3 h-3" />
                    <span>LGU Groups</span>
                  </button>
                </div>
                <span className="text-[10.5px] text-slate-400">Top 5 = Sabotage Targets</span>
              </div>

              <div className="overflow-y-auto max-h-[500px] space-y-1.5 pr-1">
                {lbMode === 'players'
                  ? (snapshot?.leaderboard || []).map((p) => {
                      const isMe = p.userId === userId;
                      const isTop5 = p.rank <= 5;
                      return (
                        <div
                          key={p.userId}
                          className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                            isMe
                              ? 'bg-sky-500/15 border-sky-400/50'
                              : isTop5
                              ? 'bg-amber-500/8 border-amber-500/25'
                              : 'bg-slate-950/60 border-white/5'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-extrabold shrink-0 ${
                                p.rank === 1
                                  ? 'bg-amber-400 text-slate-950'
                                  : p.rank <= 3
                                  ? 'bg-slate-200 text-slate-900'
                                  : isTop5
                                  ? 'bg-amber-500/25 text-amber-300'
                                  : 'bg-white/10 text-slate-300'
                              }`}
                            >
                              {p.rank}
                            </span>
                            <div className="min-w-0">
                              <p className="font-bold text-white truncate flex items-center gap-1.5">
                                <span className="truncate">{p.playerName}</span>
                                {isMe && (
                                  <span className="px-1.5 py-0.2 rounded bg-sky-400/25 text-sky-200 text-[9.5px]">
                                    YOU
                                  </span>
                                )}
                                {p.hasSabotageTomorrow && (
                                  <span className="px-1.5 py-0.2 rounded bg-fuchsia-500/25 text-fuchsia-200 text-[9px] font-bold">
                                    TARGETED
                                  </span>
                                )}
                              </p>
                              <p className="text-[10.5px] text-slate-400 truncate">
                                {p.groupTag} · Best {p.bestDistanceMeters}m · {p.daysPlayed}d
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono-tabular font-extrabold text-amber-300">
                              {p.monthlyPoints.toLocaleString()} pts
                            </p>
                            {p.todayDistanceMeters !== null && (
                              <p className="text-[10px] text-emerald-300 font-mono-tabular">
                                Today {p.todayDistanceMeters}m
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })
                  : (snapshot?.groupLeaderboard || []).map((g) => (
                      <div
                        key={g.groupTag}
                        className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                          g.rank === 1
                            ? 'bg-amber-500/15 border-amber-400/45'
                            : 'bg-slate-950/60 border-white/5'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-extrabold shrink-0 ${
                              g.rank === 1 ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-300'
                            }`}
                          >
                            {g.rank}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">{g.groupTag}</p>
                            <p className="text-[10.5px] text-slate-400">
                              {g.playerCount} pilot{g.playerCount > 1 ? 's' : ''} · Best {g.bestDistanceMeters}m
                            </p>
                          </div>
                        </div>
                        <span className="font-mono-tabular font-extrabold text-amber-300 shrink-0">
                          {g.totalPoints.toLocaleString()} pts
                        </span>
                      </div>
                    ))}
              </div>
            </div>
          )}

          {/* HANGAR UPGRADE SHOP TAB */}
          {sideTab === 'shop' && snapshot && (
            <div className="p-3.5 flex-1 flex flex-col gap-2.5 overflow-y-auto max-h-[540px]">
              <div className="p-3 rounded-xl bg-slate-950 border border-amber-400/30 flex items-center justify-between">
                <div>
                  <p className="text-[10.5px] uppercase tracking-wider text-amber-300 font-bold">
                    Available Points
                  </p>
                  <p className="text-lg font-extrabold font-mono-tabular text-white">
                    {snapshot.spendablePoints} pts
                  </p>
                </div>
                <p className="text-[10.5px] text-slate-400 text-right max-w-[190px]">
                  Base <strong>Free Fold</strong> is always 0 pts. Upgrades transform your 3D plane!
                </p>
              </div>

              {/* Paper Material Tier Card */}
              {(() => {
                const curTier = snapshot.upgrades.materialTier;
                const maxed = curTier >= 3;
                const nextTier = (Math.min(3, curTier + 1)) as PaperMaterialTier;
                const nextMeta = PAPER_MATERIALS[nextTier];
                const canAfford = !maxed && snapshot.spendablePoints >= nextMeta.cost;
                return (
                  <div className="p-3 rounded-xl bg-slate-950/90 border border-sky-500/35 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-white flex items-center gap-1.5">
                          <span>Paper Material: {PAPER_MATERIALS[curTier].name}</span>
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 text-[9.5px]">
                            Tier {curTier}/3
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {maxed
                            ? PAPER_MATERIALS[3].description
                            : `Next → ${nextMeta.name}: ${nextMeta.description}`}
                        </p>
                      </div>
                      {maxed ? (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold shrink-0">
                          Max Tier
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canAfford || Boolean(busyMsg)}
                          onClick={() => handleBuyUpgrade('paper_material')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-extrabold shrink-0 cursor-pointer transition ${
                            canAfford
                              ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                              : 'bg-white/10 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {nextMeta.cost} pts
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Flight Upgrades & Protective Coating */}
              {GLIDER_UPGRADE_CATALOG.filter((u) => u.id !== 'paper_material').map((item) => {
                const owned =
                  (item.id === 'wider_wingspan' && snapshot.upgrades.widerWingspan) ||
                  (item.id === 'stronger_arm' && snapshot.upgrades.strongerArm) ||
                  (item.id === 'tail_fin' && snapshot.upgrades.tailFin) ||
                  (item.id === 'thermal_detector' && snapshot.upgrades.thermalDetector);
                const canAfford = snapshot.spendablePoints >= item.cost;

                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-slate-950/80 border border-white/10 flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-white flex items-center gap-1.5">
                          <span>{item.name}</span>
                          <span className="px-1.5 py-0.5 rounded bg-white/10 text-slate-300 text-[9.5px] font-semibold">
                            {item.badge}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                          {item.description}
                        </p>
                      </div>
                      {owned ? (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold shrink-0">
                          Equipped
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canAfford || Boolean(busyMsg)}
                          onClick={() => handleBuyUpgrade(item.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-extrabold shrink-0 cursor-pointer transition ${
                            canAfford
                              ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                              : 'bg-white/10 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {item.cost} pts
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* HALL OF FAME TAB */}
          {sideTab === 'hall_of_fame' && (
            <div className="p-3.5 flex-1 flex flex-col gap-2.5 overflow-y-auto max-h-[540px]">
              <p className="text-[11px] text-slate-400">
                Archived automatically at <strong>10:00 PM (Asia/Manila)</strong> on the last day of every month.
              </p>
              {(snapshot?.hallOfFame || []).map((entry) => (
                <div
                  key={entry.id}
                  className="p-3.5 rounded-xl bg-gradient-to-br from-slate-950 to-slate-900 border border-amber-400/30 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                    <span className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
                      <Award className="w-4 h-4" />
                      <span>{entry.seasonLabel}</span>
                    </span>
                    <span className="text-[10px] font-mono-tabular px-2 py-0.5 rounded bg-white/10 text-slate-300">
                      Ended {entry.seasonEndDateMmDdYyyy}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2 rounded-lg bg-white/5">
                      <p className="text-[9.5px] uppercase text-slate-400 font-bold">#1 Ace Pilot</p>
                      <p className="font-bold text-white truncate mt-0.5">{entry.topPlayerName}</p>
                      <p className="text-[10.5px] text-amber-300 font-mono-tabular">
                        {entry.topPlayerPoints.toLocaleString()} pts · {entry.topPlayerBestMeters}m
                      </p>
                    </div>
                    <div className="p-2 rounded-lg bg-white/5">
                      <p className="text-[9.5px] uppercase text-slate-400 font-bold">#1 LGU / Group</p>
                      <p className="font-bold text-white truncate mt-0.5">{entry.topGroupTag}</p>
                      <p className="text-[10.5px] text-sky-300 font-mono-tabular">
                        {entry.topGroupPoints.toLocaleString()} pts
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* IMMEDIATE POST-THROW FLIGHT SUMMARY & REPAIR CONFIRMATION MODAL */}
      {repairModalOutcome && snapshot && (
        <div
          className="fixed inset-0 z-[92] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={handleCloseRepairModal}
        >
          <div
            className="bg-slate-900 border border-sky-400/40 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-sky-200 flex items-center gap-1.5">
                  <Plane className="w-4 h-4 text-sky-400" />
                  <span>Flight Summary &amp; Hangar Check</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {repairModalOutcome.damageCause}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseRepairModal}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Distance, Stars & Earned Points */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-slate-950 border border-white/10">
                <p className="text-[9.5px] uppercase text-slate-400 font-bold">Distance</p>
                <p className="text-base font-black text-white font-mono-tabular">
                  {repairModalOutcome.distanceMeters}m
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-white/10">
                <p className="text-[9.5px] uppercase text-slate-400 font-bold">Stars</p>
                <p className="text-base font-black text-amber-300 font-mono-tabular flex items-center justify-center gap-1">
                  <Star className="w-3.5 h-3.5 fill-amber-300" />
                  {repairModalOutcome.starsCollected}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-emerald-400/35">
                <p className="text-[9.5px] uppercase text-emerald-300 font-bold">Earned</p>
                <p className="text-base font-black text-emerald-300 font-mono-tabular">
                  +{repairModalOutcome.totalScore}
                </p>
              </div>
            </div>

            {/* Visual Damage Diagram */}
            <PlaneDamageDiagram
              condition={isCustomActive ? repairModalOutcome.endingCondition : 'intact'}
              materialTier={snapshot.upgrades.materialTier}
              isFreeFold={!isCustomActive}
            />

            <p className="text-[11px] text-slate-300 leading-relaxed">
              {isCustomActive
                ? DAMAGE_TIERS[repairModalOutcome.endingCondition].flightPenalty
                : 'You flew the Base Free Fold Notebook Plane — always 0 pts to re-fold fresh for tomorrow!'}
              <span className="block text-amber-300 font-semibold mt-1">
                Updated Balance: {snapshot.spendablePoints} pts
              </span>
            </p>

            {/* Immediate Repair / Fallback Actions */}
            <div className="flex flex-col gap-2">
              {isCustomActive && repairModalOutcome.endingCondition !== 'intact' ? (
                <>
                  <button
                    type="button"
                    disabled={snapshot.spendablePoints < modalRepairCost || Boolean(busyMsg)}
                    onClick={() => handlePlaneResolution('repair_now', true)}
                    className={`w-full py-2.5 px-4 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      snapshot.spendablePoints >= modalRepairCost
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                        : 'bg-white/10 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>
                      Repair Now — {DAMAGE_TIERS[repairModalOutcome.endingCondition].repairActionLabel} (
                      {modalRepairCost} pts)
                    </span>
                  </button>

                  {repairModalOutcome.endingCondition !== 'shredded' && (
                    <button
                      type="button"
                      onClick={() => handlePlaneResolution('fly_damaged', true)}
                      className="w-full py-2 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-bold cursor-pointer"
                    >
                      Fly Damaged Tomorrow (Save Points)
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handlePlaneResolution('switch_free_fold', true)}
                    className="w-full py-2 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-sky-200 text-xs font-bold cursor-pointer"
                  >
                    Switch to Base Free Fold (0 pts)
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleCloseRepairModal}
                  className="w-full py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  {pendingSabotageAfterRepair ? 'Continue to Top 5 Sabotage →' : 'Done — Ready for Tomorrow'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOP 5 SABOTAGE TARGET MODAL */}
      {sabotageModalOpen && (
        <div
          className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSabotageModalOpen(false)}
        >
          <div
            className="bg-slate-900 border border-fuchsia-500/50 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-fuchsia-200 flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-fuchsia-400" />
                  <span>Sabotage Orb Hit! Pick a Top 5 Target</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Apply 1 flight debuff for tomorrow ({snapshot?.tomorrowMmDdYyyy}). Max 1 sabotage per Top 5 pilot per day.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSabotageModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                1. Choose Top 5 Pilot
              </p>
              {top5Players.map((p) => {
                const disabled = p.hasSabotageTomorrow || p.userId === userId;
                const active = selectedTargetUserId === p.userId;
                return (
                  <button
                    key={p.userId}
                    type="button"
                    disabled={disabled}
                    onClick={() => setSelectedTargetUserId(p.userId)}
                    className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between text-xs transition ${
                      disabled
                        ? 'opacity-45 border-white/10 bg-slate-950 cursor-not-allowed'
                        : active
                        ? 'border-fuchsia-400 bg-fuchsia-500/20 cursor-pointer'
                        : 'border-white/10 bg-slate-950 hover:bg-white/5 cursor-pointer'
                    }`}
                  >
                    <span className="font-bold">
                      #{p.rank} {p.playerName}{' '}
                      <span className="font-normal text-slate-400">({p.groupTag})</span>
                    </span>
                    <span className="text-[10.5px] font-mono-tabular text-amber-300">
                      {p.hasSabotageTomorrow ? 'Already Targeted' : `${p.monthlyPoints} pts`}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                2. Choose Tomorrow’s Flight Debuff
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {GLIDER_SABOTAGE_DEBUFFS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDebuff(d.id)}
                    className={`p-2 rounded-xl border text-left text-[11px] cursor-pointer transition ${
                      selectedDebuff === d.id
                        ? 'border-fuchsia-400 bg-fuchsia-500/20 text-white'
                        : 'border-white/10 bg-slate-950 text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <p className="font-bold">{d.name}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">{d.shortDesc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setSabotageModalOpen(false)}
                className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                Skip
              </button>
              <button
                type="button"
                disabled={!selectedTargetUserId || sabotageSubmitting}
                onClick={handleSubmitSabotage}
                className="px-4 py-2 rounded-lg bg-fuchsia-500 hover:bg-fuchsia-400 disabled:opacity-40 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {sabotageSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Arm Sabotage</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {busyMsg && (
        <div className="fixed bottom-5 right-5 z-[98] px-3.5 py-2 rounded-xl bg-slate-900 border border-sky-400/40 text-xs text-sky-200 flex items-center gap-2 shadow-xl">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{busyMsg}</span>
        </div>
      )}
    </div>
  );

  if (!asModal) {
    return content;
  }

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Paper Glider 3D Daily Mini-Game"
    >
      {content}
    </div>,
    document.body
  );
};

export default PaperGlider3D;
