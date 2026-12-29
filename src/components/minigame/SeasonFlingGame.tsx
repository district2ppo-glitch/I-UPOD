import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  DailyShotPhase,
  SabotageDebuffType,
  SeasonFlingSnapshot,
  ShotOutcome,
  UpgradeId,
} from './seasonFlingTypes';
import {
  getDebuffMeta,
  getManilaDateParts,
  getMonthlyCutoffState,
  getSeasonTheme,
  SABOTAGE_DEBUFFS,
  UPGRADE_CATALOG,
} from './seasonFlingThemes';
import { generateDailyMap } from './seasonFlingMapGen';
import {
  applyTop5Sabotage,
  buySeasonUpgrade,
  fetchSeasonFlingSnapshot,
  resetLocalTodayShot,
  simulateIncomingSabotageLocal,
  submitFinalOfficialShot,
} from './seasonFlingService';
import { SeasonFlingCanvas } from './SeasonFlingCanvas';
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
  RotateCcw,
  Shield,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Target,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';

export interface SeasonFlingGameProps {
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

export const SeasonFlingGame: React.FC<SeasonFlingGameProps> = ({
  userId,
  playerName,
  groupTag,
  isSuperAdmin = false,
  isSandboxMode = false,
  asModal = true,
  onClose,
}) => {
  const [snapshot, setSnapshot] = useState<SeasonFlingSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [phase, setPhase] = useState<DailyShotPhase>('practice_1');
  const [shotNonce, setShotNonce] = useState(0);
  const [isFlying, setIsFlying] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<ShotOutcome | null>(null);
  const [sideTab, setSideTab] = useState<SideTab>('leaderboard');
  const [lbMode, setLbMode] = useState<'players' | 'groups'>('players');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Super Admin-only month preview override (null = live Manila month)
  const [previewMonthOverride, setPreviewMonthOverride] = useState<number | null>(null);

  // Live 10:00 PM cutoff clock (ticks every second)
  const [cutoff, setCutoff] = useState(() => getMonthlyCutoffState());
  useEffect(() => {
    const id = window.setInterval(() => setCutoff(getMonthlyCutoffState()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Top 5 Sabotage Target Modal state
  const [sabotageModalOpen, setSabotageModalOpen] = useState(false);
  const [selectedTargetUserId, setSelectedTargetUserId] = useState<string>('');
  const [selectedDebuff, setSelectedDebuff] = useState<SabotageDebuffType>('foggy_screen');
  const [sabotageSubmitting, setSabotageSubmitting] = useState(false);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    const data = await fetchSeasonFlingSnapshot({
      userId,
      playerName,
      groupTag,
      sandbox: isSandboxMode,
    });
    setSnapshot(data);
    if (data.todayShotRecord && !isSandboxMode) {
      setPhase('completed');
    } else if (!data.todayShotRecord && phase === 'completed') {
      setPhase('practice_1');
    }
    setLoading(false);
  }, [userId, playerName, groupTag, isSandboxMode]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const manila = useMemo(() => getManilaDateParts(), []);
  const activeMonth = previewMonthOverride || manila.month;
  const theme = useMemo(() => getSeasonTheme(activeMonth), [activeMonth]);
  const todayDateStr = snapshot?.todayMmDdYyyy || manila.dateMmDdYyyy;

  const dailyMap = useMemo(
    () => generateDailyMap(todayDateStr, previewMonthOverride || undefined),
    [todayDateStr, previewMonthOverride]
  );

  const activeDebuff: SabotageDebuffType | null =
    snapshot?.incomingSabotageToday?.debuffType || null;

  const top5Players = useMemo(
    () => (snapshot?.leaderboard || []).slice(0, 5),
    [snapshot?.leaderboard]
  );

  const handleShotComplete = useCallback(
    async (outcome: ShotOutcome) => {
      setIsFlying(false);
      setLastOutcome(outcome);

      if (outcome.isPractice) {
        return;
      }

      // Final Official Shot! Record to backend/store
      setPhase('completed');
      setBusyMsg('Saving Official Daily Score...');
      const res = await submitFinalOfficialShot({
        userId,
        playerName,
        groupTag,
        distancePx: outcome.distancePx,
        bullseyeScore: outcome.bullseyeScore,
        coinBonus: outcome.coinBonus,
        totalScore: outcome.totalScore,
        sabotageOrbHit: outcome.sabotageOrbsHit > 0,
        debuffApplied: activeDebuff,
        sandbox: isSandboxMode,
      });
      setBusyMsg(null);

      if (!res.success) {
        setToast({ type: 'err', text: res.error || 'Could not save official shot.' });
      } else {
        setToast({
          type: 'ok',
          text: `Official Shot Recorded! +${outcome.totalScore} pts (${outcome.landedRing})`,
        });
        await loadSnapshot();
        if (outcome.sabotageOrbsHit > 0) {
          setSabotageModalOpen(true);
        }
      }
    },
    [userId, playerName, groupTag, activeDebuff, isSandboxMode, loadSnapshot]
  );

  const handleAdvancePhase = () => {
    setLastOutcome(null);
    if (phase === 'practice_1') {
      setPhase('practice_2');
      setShotNonce((n) => n + 1);
    } else if (phase === 'practice_2') {
      setPhase('final_official');
      setShotNonce((n) => n + 1);
    }
  };

  const handleSkipToFinal = () => {
    if (isFlying || phase === 'final_official' || phase === 'completed') return;
    setLastOutcome(null);
    setPhase('final_official');
    setShotNonce((n) => n + 1);
  };

  const handleBuyUpgrade = async (upgradeId: UpgradeId) => {
    if (!snapshot) return;
    setToast(null);
    setBusyMsg('Unlocking perk...');
    const res = await buySeasonUpgrade({
      userId,
      upgradeId,
      spendablePoints: snapshot.spendablePoints,
      sandbox: isSandboxMode,
    });
    setBusyMsg(null);
    if (res.success) {
      setToast({ type: 'ok', text: 'Upgrade unlocked for this season!' });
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
    const res = await applyTop5Sabotage({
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
      setToast({ type: 'err', text: res.error || 'Sabotage could not be applied.' });
      return;
    }

    setSabotageModalOpen(false);
    setSelectedTargetUserId('');
    const debMeta = getDebuffMeta(selectedDebuff);
    setToast({
      type: 'ok',
      text: res.blockedByShield
        ? `${target.playerName}'s Sabotage Shield blocked your ${debMeta.name} — their shield has been shattered!`
        : `Sabotage armed! ${target.playerName} will face ${debMeta.name} tomorrow (${snapshot?.tomorrowMmDdYyyy}).`,
    });
    await loadSnapshot();
  };

  const handleSuperAdminResetToday = async () => {
    resetLocalTodayShot(userId, isSandboxMode);
    setLastOutcome(null);
    setPhase('practice_1');
    setShotNonce((n) => n + 1);
    setToast({
      type: 'ok',
      text: isSandboxMode
        ? 'Sandbox Reset: Ready for a fresh slingshot run!'
        : 'Super Admin Test: Reset today’s local shots to Practice 1/2.',
    });
    await loadSnapshot();
  };

  const handleSuperAdminSimulateDebuff = async (debuff: SabotageDebuffType) => {
    const res = simulateIncomingSabotageLocal(userId, playerName, debuff, isSandboxMode);
    setToast({
      type: 'ok',
      text: res.blockedByShield
        ? `Your Sabotage Shield automatically blocked simulated ${getDebuffMeta(debuff).name}!`
        : `Simulated incoming ${getDebuffMeta(debuff).name} active for today’s map.`,
    });
    await loadSnapshot();
  };

  const shotBadgeInfo =
    phase === 'practice_1'
      ? { label: 'PRACTICE 1 / 2', cls: 'bg-sky-500/20 border-sky-400/50 text-sky-200' }
      : phase === 'practice_2'
      ? { label: 'PRACTICE 2 / 2', cls: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200' }
      : phase === 'final_official'
      ? { label: 'FINAL OFFICIAL SHOT', cls: 'bg-amber-500/25 border-amber-400 text-amber-200 animate-pulse' }
      : { label: 'OFFICIAL RUN COMPLETE', cls: 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200' };

  const content = (
    <div
      className="bg-slate-950 text-white rounded-2xl border border-white/15 shadow-2xl w-full max-w-6xl max-h-[95vh] flex flex-col overflow-hidden"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Seasonal Header Bar */}
      <div
        className="px-4 sm:px-5 py-3.5 border-b border-white/15 flex flex-col md:flex-row md:items-center justify-between gap-3"
        style={{
          background: `linear-gradient(120deg, ${theme.bgGradient[0]}, ${theme.bgGradient[1]})`,
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/25 shadow-inner"
            style={{ backgroundColor: theme.badgeBg }}
          >
            <Target className="w-5 h-5" style={{ color: theme.accentPrimary }} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold tracking-tight text-white">
                Season Fling 3D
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
              <span className="px-2 py-0.5 rounded-full bg-black/30 text-slate-200 text-[10.5px] font-mono-tabular">
                Daily Seed: {todayDateStr}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5 truncate">
              {theme.tagline} · Playing as <strong>{playerName}</strong> ({groupTag})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* 10:00 PM Monthly Season Cutoff Countdown */}
          <div className="px-3 py-1.5 rounded-xl bg-black/35 border border-white/15 text-right">
            <p className="text-[9.5px] uppercase tracking-wider text-slate-300 font-semibold flex items-center justify-end gap-1">
              <Clock className="w-3 h-3 text-amber-300" />
              <span>Season Cutoff ({cutoff.cutoffDateMmDdYyyy} · 10:00 PM)</span>
            </p>
            <p className="text-xs font-mono-tabular font-bold text-amber-300">
              {cutoff.formattedCountdown}
            </p>
          </div>

          {/* Spendable Points */}
          <div className="px-3 py-1.5 rounded-xl bg-black/35 border border-amber-400/35 text-right">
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
              aria-label="Close Season Fling"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Sandbox & Super Admin Testing Toolbar */}
      {(isSandboxMode || isSuperAdmin) && (
        <div className="px-4 py-2 bg-amber-950/50 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-bold text-amber-300 mr-1">
              <FlaskConical className="w-3.5 h-3.5" />
              <span>{isSandboxMode ? 'Sandbox Slingshot Lab:' : 'Super Admin Test:'}</span>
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
                  {idx + 1}. {m} Theme
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleSuperAdminResetToday}
              className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-white/20 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{isSandboxMode ? 'New Sandbox Shot' : 'Reset Today’s Shots'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSuperAdminSimulateDebuff('foggy_screen')}
              className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-white/20 text-slate-200 cursor-pointer"
            >
              Test Fog Weather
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
              ? 'Sandbox Isolated · Live Score Safe'
              : `Data: ${snapshot?.source === 'supabase' ? 'Supabase Live' : '44-Player Local Mock'}`}
          </span>
        </div>
      )}

      {/* Main Content Split: Left Arena + Right Leaderboard/Shop/Hall of Fame */}
      <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT COLUMN: Shot Tracker + Canvas + Result Bar */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          {/* Shot Tracker & Skip Practice Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-1 rounded-lg border text-xs font-extrabold tracking-wide ${shotBadgeInfo.cls}`}
              >
                {shotBadgeInfo.label}
              </span>
              <span className="text-[11px] text-slate-400">
                {phase === 'final_official'
                  ? 'Scores count toward leaderboard & Sabotage Orbs are LIVE!'
                  : phase === 'completed'
                  ? `Official score logged for ${todayDateStr}. Come back tomorrow!`
                  : 'Test wind & bounces freely (no points or sabotage orbs yet).'}
              </span>
            </div>

            {(phase === 'practice_1' || phase === 'practice_2') && !isFlying && (
              <button
                type="button"
                onClick={handleSkipToFinal}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>Skip Practice → Final Shot</span>
              </button>
            )}
          </div>

          {/* Incoming Sabotage / Shield Notice Banner */}
          {snapshot?.incomingSabotageToday && (
            <div className="px-3.5 py-2 rounded-xl bg-rose-950/70 border border-rose-500/50 flex items-center gap-2.5 text-xs text-rose-100">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              <div>
                <strong className="text-rose-200">
                  Active Sabotage Today: {getDebuffMeta(snapshot.incomingSabotageToday.debuffType).name}
                </strong>{' '}
                (sent by {snapshot.incomingSabotageToday.attackerName}) —{' '}
                {getDebuffMeta(snapshot.incomingSabotageToday.debuffType).shortDesc}
              </div>
            </div>
          )}

          {snapshot?.blockedSabotageToday && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-950/70 border border-emerald-500/50 flex items-center gap-2.5 text-xs text-emerald-100">
              <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <strong>Sabotage Blocked!</strong> Your Sabotage Shield deflected{' '}
                <strong>{getDebuffMeta(snapshot.blockedSabotageToday.debuffType).name}</strong> from{' '}
                {snapshot.blockedSabotageToday.attackerName}.
              </div>
            </div>
          )}

          {cutoff.isScoringLocked && (
            <div className="px-3.5 py-2 rounded-xl bg-amber-950/80 border border-amber-400/50 flex items-center gap-2 text-xs text-amber-100">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>10:00 PM Cutoff Reached!</strong> Official scoring is locked while this month’s champions are archived to the Hall of Fame.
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
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-white/60 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Active Perks Strip */}
          {snapshot && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
              <span className="px-2 py-0.5 rounded bg-white/10 text-slate-300 font-semibold">
                Mechanic: {theme.mechanicLabel}
              </span>
              {snapshot.upgrades.extendedAim && (
                <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200 font-semibold">
                  Extended 3D Trajectory
                </span>
              )}
              {snapshot.upgrades.heavyCore && (
                <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 font-semibold">
                  Aerodynamic Core (-75% Wind)
                </span>
              )}
              {snapshot.upgrades.magnetRim && (
                <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-semibold">
                  Target Magnet Active
                </span>
              )}
              {snapshot.upgrades.sabotageShieldCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-semibold inline-flex items-center gap-1">
                  <Shield className="w-3 h-3" />
                  Shield ×{snapshot.upgrades.sabotageShieldCount}
                </span>
              )}
            </div>
          )}

          {/* 60 FPS Three.js 3D Arena */}
          <div className="relative flex flex-col items-center">
            {loading || !snapshot ? (
              <div className="w-full max-w-[680px] aspect-[720/500] rounded-2xl bg-slate-900 border border-white/10 flex flex-col items-center justify-center gap-2 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
                <span className="text-xs font-medium">Loading Three.js 3D arena ({todayDateStr})...</span>
              </div>
            ) : (
              <SeasonFlingCanvas
                map={dailyMap}
                theme={theme}
                phase={phase}
                upgrades={snapshot.upgrades}
                activeDebuff={activeDebuff}
                locked={cutoff.isScoringLocked && phase === 'final_official'}
                shotNonce={shotNonce}
                onShotStart={() => {
                  setIsFlying(true);
                  setLastOutcome(null);
                }}
                onShotComplete={handleShotComplete}
              />
            )}

            {/* Post-Shot Summary Action Card */}
            {lastOutcome && !isFlying && (
              <div className="mt-3 w-full max-w-[680px] p-3.5 rounded-xl bg-slate-900 border border-white/15 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {lastOutcome.isPractice
                        ? `Practice Result: ${lastOutcome.landedRing} (${lastOutcome.distancePx}px from target center)`
                        : `Official Score: +${lastOutcome.totalScore} pts (${lastOutcome.landedRing})`}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {lastOutcome.isPractice
                      ? `Mid-air rings flown through: ${lastOutcome.coinsCollected} · Dial in your yaw, arc & wind before the Final Official Shot!`
                      : `Target Platform: ${lastOutcome.bullseyeScore} pts + 3D Rings: +${lastOutcome.coinBonus} pts (${lastOutcome.coinsCollected} cleared)`}
                  </p>
                </div>

                {lastOutcome.isPractice ? (
                  <button
                    type="button"
                    onClick={handleAdvancePhase}
                    className="px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
                  >
                    {phase === 'practice_1' ? 'Next: Practice 2/2' : 'Start FINAL Official Shot'}
                  </button>
                ) : isSandboxMode ? (
                  <button
                    type="button"
                    onClick={handleSuperAdminResetToday}
                    className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
                  >
                    Play Another Sandbox Run
                  </button>
                ) : null}
              </div>
            )}

            {/* Already Completed Today Summary */}
            {phase === 'completed' && !lastOutcome && snapshot?.todayShotRecord && (
              <div className="mt-3 w-full max-w-[680px] p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-500/35 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-emerald-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Official Run Logged for {todayDateStr}</span>
                  </p>
                  <p className="text-[11px] text-emerald-100/80 mt-0.5">
                    Score: <strong>+{snapshot.todayShotRecord.totalScore} pts</strong> · Distance:{' '}
                    {snapshot.todayShotRecord.distancePx}px · New daily map drops at midnight!
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Leaderboard / Upgrade Shop / Hall of Fame */}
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
              <span>Shop</span>
            </button>
            <button
              type="button"
              onClick={() => setSideTab('hall_of_fame')}
              className={`py-3 px-2 flex items-center justify-center gap-1.5 cursor-pointer border-b-2 transition ${
                sideTab === 'hall_of_fame'
                  ? 'border-emerald-400 text-emerald-300 bg-white/5'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <Crown className="w-3.5 h-3.5" />
              <span>Hall of Fame</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 max-h-[680px]">
            {/* TAB 1: LEADERBOARD */}
            {sideTab === 'leaderboard' && snapshot && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-white/10 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setLbMode('players')}
                      className={`px-2.5 py-1 rounded-md cursor-pointer ${
                        lbMode === 'players' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
                      }`}
                    >
                      Players ({snapshot.leaderboard.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLbMode('groups')}
                      className={`px-2.5 py-1 rounded-md cursor-pointer inline-flex items-center gap-1 ${
                        lbMode === 'groups' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
                      }`}
                    >
                      <Users className="w-3 h-3" />
                      <span>LGUs ({snapshot.groupLeaderboard.length})</span>
                    </button>
                  </div>
                  <span className="text-[10.5px] text-slate-400">
                    Top 5 = Sabotage Targets
                  </span>
                </div>

                {lbMode === 'players' ? (
                  <div className="space-y-1.5">
                    {snapshot.leaderboard.map((p) => {
                      const isMe = p.userId === userId;
                      const isTop5 = p.rank <= 5;
                      return (
                        <div
                          key={p.userId}
                          className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                            isMe
                              ? 'bg-sky-950/70 border-sky-400/60'
                              : isTop5
                              ? 'bg-amber-950/25 border-amber-500/25'
                              : 'bg-slate-950/60 border-white/10'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-lg font-mono-tabular font-extrabold text-[11px] flex items-center justify-center shrink-0 ${
                                p.rank === 1
                                  ? 'bg-amber-400 text-slate-950'
                                  : p.rank <= 3
                                  ? 'bg-slate-700 text-white'
                                  : isTop5
                                  ? 'bg-fuchsia-900/70 text-fuchsia-200 border border-fuchsia-500/40'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {p.rank}
                            </span>
                            <div className="min-w-0">
                              <p className="font-bold text-white truncate flex items-center gap-1.5">
                                <span className="truncate">{p.playerName}</span>
                                {isMe && (
                                  <span className="px-1.5 py-0.2 rounded bg-sky-500/30 text-sky-200 text-[9.5px]">
                                    YOU
                                  </span>
                                )}
                                {p.hasSabotageTomorrow && (
                                  <span
                                    title="Already targeted by 1 sabotage for tomorrow"
                                    className="px-1.5 py-0.2 rounded bg-fuchsia-500/30 text-fuchsia-200 text-[9.5px]"
                                  >
                                    ⚡ Sabotaged
                                  </span>
                                )}
                              </p>
                              <p className="text-[10.5px] text-slate-400 truncate">
                                {p.groupTag} · {p.daysPlayed}d played
                                {p.todayScore !== null ? ` · Today: +${p.todayScore}` : ''}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono-tabular font-extrabold text-amber-300">
                              {p.monthlyPoints.toLocaleString()}
                            </p>
                            <p className="text-[9.5px] text-slate-500">pts</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {snapshot.groupLeaderboard.map((g) => (
                      <div
                        key={g.groupTag}
                        className="px-3 py-2 rounded-xl bg-slate-950/60 border border-white/10 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-lg font-mono-tabular font-extrabold text-[11px] flex items-center justify-center shrink-0 ${
                              g.rank === 1
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {g.rank}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">{g.groupTag}</p>
                            <p className="text-[10.5px] text-slate-400">
                              {g.playerCount} player{g.playerCount === 1 ? '' : 's'} · Avg{' '}
                              {g.avgPoints.toLocaleString()} pts
                            </p>
                          </div>
                        </div>
                        <p className="font-mono-tabular font-extrabold text-emerald-300 shrink-0">
                          {g.totalPoints.toLocaleString()} pts
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* TAB 2: SEASONAL UPGRADE SHOP */}
            {sideTab === 'shop' && snapshot && (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-950 border border-amber-500/30 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-amber-200">Available Shop Balance</p>
                    <p className="text-[10.5px] text-slate-400">
                      Seasonal perks reset at 10:00 PM month-end cutoff; Shields auto-block 1 attack.
                    </p>
                  </div>
                  <span className="text-lg font-mono-tabular font-extrabold text-amber-300">
                    {snapshot.spendablePoints} pts
                  </span>
                </div>

                {UPGRADE_CATALOG.map((item) => {
                  const owned =
                    (item.id === 'extended_aim' && snapshot.upgrades.extendedAim) ||
                    (item.id === 'heavy_core' && snapshot.upgrades.heavyCore) ||
                    (item.id === 'magnet_rim' && snapshot.upgrades.magnetRim);
                  const canAfford = snapshot.spendablePoints >= item.cost;

                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-slate-950/70 border border-white/10 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-extrabold text-white">{item.name}</p>
                            <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9.5px] text-slate-300 font-semibold">
                              {item.badge}
                            </span>
                            {item.id === 'sabotage_shield' &&
                              snapshot.upgrades.sabotageShieldCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-200 text-[9.5px] font-bold">
                                  Owned ×{snapshot.upgrades.sabotageShieldCount}
                                </span>
                              )}
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                            {item.description}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-mono-tabular font-bold text-amber-300">
                          {item.cost} pts
                        </span>
                        <button
                          type="button"
                          disabled={owned || !canAfford || Boolean(busyMsg)}
                          onClick={() => handleBuyUpgrade(item.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                            owned
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 cursor-default'
                              : canAfford
                              ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {owned ? 'Unlocked' : canAfford ? 'Purchase' : 'Need More Pts'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* TAB 3: PERMANENT HALL OF FAME */}
            {sideTab === 'hall_of_fame' && snapshot && (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30 text-[11px] text-slate-300">
                  Every month at <strong className="text-amber-300">10:00 PM (UTC+8)</strong> on
                  the final day, the #1 Individual Player and #1 Municipality/Group are permanently
                  immortalized here before points reset.
                </div>

                {snapshot.hallOfFame.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3.5 rounded-xl bg-gradient-to-br from-slate-950 to-slate-900 border border-amber-400/30 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
                        <Award className="w-4 h-4" />
                        <span>{entry.seasonLabel}</span>
                      </span>
                      <span className="text-[10px] font-mono-tabular px-2 py-0.5 rounded bg-white/10 text-slate-300">
                        Ended {entry.seasonEndDateMmDdYyyy}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2 rounded-lg bg-white/5 border border-white/10">
                        <p className="text-[9.5px] uppercase text-slate-400 font-semibold">
                          #1 Champion
                        </p>
                        <p className="font-bold text-white truncate mt-0.5">
                          {entry.topPlayerName}
                        </p>
                        <p className="text-[10.5px] text-amber-300 font-mono-tabular">
                          {entry.topPlayerGroup} · {entry.topPlayerPoints.toLocaleString()} pts
                        </p>
                      </div>
                      <div className="p-2 rounded-lg bg-white/5 border border-white/10">
                        <p className="text-[9.5px] uppercase text-slate-400 font-semibold">
                          #1 LGU / Group
                        </p>
                        <p className="font-bold text-emerald-300 truncate mt-0.5">
                          {entry.topGroupTag}
                        </p>
                        <p className="text-[10.5px] text-slate-300 font-mono-tabular">
                          {entry.topGroupPoints.toLocaleString()} total pts
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* TOP 5 SABOTAGE TARGET POPUP MODAL */}
      {sabotageModalOpen && (
        <div
          className="fixed inset-0 z-[10000] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !sabotageSubmitting && setSabotageModalOpen(false)}
        >
          <div
            className="bg-slate-900 border-2 border-fuchsia-500/60 rounded-2xl max-w-md w-full p-5 space-y-4 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-fuchsia-300 flex items-center gap-2">
                  <Flame className="w-5 h-5" />
                  <span>Sabotage Orb Triggered!</span>
                </h3>
                <p className="text-xs text-slate-300 mt-1">
                  Pick <strong>1 Top 5 leaderboard rival</strong> to receive a debuff for tomorrow’s
                  run (<strong>{snapshot?.tomorrowMmDdYyyy}</strong>). Max 1 debuff per player/day.
                </p>
              </div>
              <button
                type="button"
                disabled={sabotageSubmitting}
                onClick={() => setSabotageModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Step 1: Pick Top 5 Target */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                1. Choose Top 5 Target
              </p>
              {top5Players.map((p) => {
                const disabled = p.userId === userId || p.hasSabotageTomorrow;
                const selected = selectedTargetUserId === p.userId;
                return (
                  <button
                    key={p.userId}
                    type="button"
                    disabled={disabled}
                    onClick={() => setSelectedTargetUserId(p.userId)}
                    className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between text-xs transition ${
                      disabled
                        ? 'bg-slate-950/50 border-white/5 text-slate-500 cursor-not-allowed'
                        : selected
                        ? 'bg-fuchsia-950/70 border-fuchsia-400 text-white cursor-pointer'
                        : 'bg-slate-950 border-white/15 hover:border-fuchsia-400/50 text-slate-200 cursor-pointer'
                    }`}
                  >
                    <span>
                      <strong>#{p.rank}</strong> {p.playerName}{' '}
                      <span className="text-slate-400">({p.groupTag})</span>
                    </span>
                    <span className="text-[10.5px] font-mono-tabular">
                      {p.userId === userId
                        ? 'You'
                        : p.hasSabotageTomorrow
                        ? 'Capped (1/1)'
                        : `${p.monthlyPoints.toLocaleString()} pts`}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Step 2: Pick Debuff */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                2. Choose Debuff for Tomorrow
              </p>
              <div className="grid grid-cols-2 gap-2">
                {SABOTAGE_DEBUFFS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDebuff(d.id)}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
                      selectedDebuff === d.id
                        ? 'bg-fuchsia-950/80 border-fuchsia-400 text-white'
                        : 'bg-slate-950 border-white/15 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    <p className="text-xs font-bold">{d.name}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5 leading-snug">{d.shortDesc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={sabotageSubmitting}
                onClick={() => setSabotageModalOpen(false)}
                className="px-3 py-2 rounded-lg border border-white/20 text-xs font-semibold text-slate-300 hover:bg-white/5 cursor-pointer"
              >
                Skip
              </button>
              <button
                type="button"
                disabled={!selectedTargetUserId || sabotageSubmitting}
                onClick={handleSubmitSabotage}
                className="px-4 py-2 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {sabotageSubmitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Zap className="w-3.5 h-3.5" />
                )}
                <span>Launch Sabotage</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (!asModal || typeof document === 'undefined') {
    return content;
  }

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[9990] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      {content}
    </div>,
    document.body
  );
};
