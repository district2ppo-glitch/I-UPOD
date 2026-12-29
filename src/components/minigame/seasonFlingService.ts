import type {
  ActiveSabotageRecord,
  DailyScoreRecord,
  HallOfFameEntry,
  PlayerLeaderboardEntry,
  PlayerUpgradesState,
  SabotageDebuffType,
  SeasonFlingSnapshot,
  UpgradeId,
} from './seasonFlingTypes';
import {
  getManilaDateParts,
  getMonthlyCutoffState,
  UPGRADE_CATALOG,
} from './seasonFlingThemes';
import {
  buildGroupLeaderboard,
  buildMockLeaderboard,
  INITIAL_MOCK_HALL_OF_FAME,
} from './seasonFlingMockData';

const STORAGE_KEY_LIVE = 'iupod_season_fling_v1';
const STORAGE_KEY_SANDBOX = 'iupod_season_fling_sandbox_v1';

interface LocalSeasonStore {
  scores: DailyScoreRecord[];
  upgradesByUserSeason: Record<string, PlayerUpgradesState>;
  sabotages: ActiveSabotageRecord[];
  hallOfFame: HallOfFameEntry[];
}

function getStorageKey(sandbox?: boolean): string {
  return sandbox ? STORAGE_KEY_SANDBOX : STORAGE_KEY_LIVE;
}

function readLocalStore(sandbox?: boolean): LocalSeasonStore {
  if (typeof window === 'undefined') {
    return {
      scores: [],
      upgradesByUserSeason: {},
      sabotages: [],
      hallOfFame: [...INITIAL_MOCK_HALL_OF_FAME],
    };
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey(sandbox));
    if (!raw) {
      return {
        scores: [],
        upgradesByUserSeason: {},
        sabotages: [],
        hallOfFame: [...INITIAL_MOCK_HALL_OF_FAME],
      };
    }
    const parsed = JSON.parse(raw);
    return {
      scores: Array.isArray(parsed.scores) ? parsed.scores : [],
      upgradesByUserSeason:
        parsed.upgradesByUserSeason && typeof parsed.upgradesByUserSeason === 'object'
          ? parsed.upgradesByUserSeason
          : {},
      sabotages: Array.isArray(parsed.sabotages) ? parsed.sabotages : [],
      hallOfFame:
        Array.isArray(parsed.hallOfFame) && parsed.hallOfFame.length > 0
          ? parsed.hallOfFame
          : [...INITIAL_MOCK_HALL_OF_FAME],
    };
  } catch {
    return {
      scores: [],
      upgradesByUserSeason: {},
      sabotages: [],
      hallOfFame: [...INITIAL_MOCK_HALL_OF_FAME],
    };
  }
}

function writeLocalStore(store: LocalSeasonStore, sandbox?: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(sandbox), JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

function mergePlayerIntoLeaderboard(
  baseList: PlayerLeaderboardEntry[],
  userScores: DailyScoreRecord[],
  userId: string,
  playerName: string,
  groupTag: string,
  todayMmDdYyyy: string,
  tomorrowSabotages: ActiveSabotageRecord[]
): PlayerLeaderboardEntry[] {
  const sabTargetIds = new Set(
    tomorrowSabotages.filter((s) => !s.blockedByShield).map((s) => s.targetUserId)
  );
  const filtered = baseList
    .filter((p) => p.userId !== userId)
    .map((p) => ({
      ...p,
      hasSabotageTomorrow: sabTargetIds.has(p.userId),
    }));

  const myPoints = userScores.reduce((s, r) => s + r.totalScore, 0);
  const todayRec = userScores.find((r) => r.dateMmDdYyyy === todayMmDdYyyy);
  const bestDist =
    userScores.length > 0 ? Math.min(...userScores.map((r) => r.distancePx)) : null;

  filtered.push({
    userId,
    playerName,
    groupTag,
    monthlyPoints: myPoints,
    todayScore: todayRec ? todayRec.totalScore : null,
    daysPlayed: userScores.length,
    bestDistancePx: bestDist,
    rank: 0,
    hasSabotageTomorrow: sabTargetIds.has(userId),
  });

  filtered.sort((a, b) => b.monthlyPoints - a.monthlyPoints);
  filtered.forEach((p, idx) => {
    p.rank = idx + 1;
  });
  return filtered;
}

function buildLocalSnapshot(params: {
  userId: string;
  playerName: string;
  groupTag: string;
  now?: Date;
  sandbox?: boolean;
}): SeasonFlingSnapshot {
  const parts = getManilaDateParts(params.now);
  const cutoff = getMonthlyCutoffState(params.now);
  const store = readLocalStore(params.sandbox);

  const seasonScores = store.scores.filter((s) => s.seasonKey === parts.seasonKey);
  const mySeasonScores = seasonScores.filter((s) => s.userId === params.userId);
  const todayShotRecord =
    mySeasonScores.find((s) => s.dateMmDdYyyy === parts.dateMmDdYyyy) || null;

  const upgKey = `${params.userId}::${parts.seasonKey}`;
  const upgrades: PlayerUpgradesState = store.upgradesByUserSeason[upgKey] || {
    seasonKey: parts.seasonKey,
    extendedAim: false,
    heavyCore: false,
    magnetRim: false,
    sabotageShieldCount: 0,
    spentPoints: 0,
  };

  const tomorrowSabotages = store.sabotages.filter(
    (s) => s.targetDateMmDdYyyy === parts.tomorrowMmDdYyyy
  );
  const todaySabotage =
    store.sabotages.find(
      (s) =>
        s.targetUserId === params.userId && s.targetDateMmDdYyyy === parts.dateMmDdYyyy
    ) || null;

  const mockBase = buildMockLeaderboard(parts.seasonKey, parts.dateMmDdYyyy, tomorrowSabotages);
  const leaderboard = mergePlayerIntoLeaderboard(
    mockBase,
    mySeasonScores,
    params.userId,
    params.playerName,
    params.groupTag,
    parts.dateMmDdYyyy,
    tomorrowSabotages
  );
  const groupLeaderboard = buildGroupLeaderboard(leaderboard);

  // Auto-archive Hall of Fame locally if past 10:00 PM cutoff on last day of month
  if (
    cutoff.isScoringLocked &&
    leaderboard.length > 0 &&
    !store.hallOfFame.some((h) => h.seasonKey === parts.seasonKey)
  ) {
    const topPlayer = leaderboard[0];
    const topGroup = groupLeaderboard[0];
    store.hallOfFame.unshift({
      id: `hof_${parts.seasonKey}`,
      seasonKey: parts.seasonKey,
      seasonLabel: parts.seasonLabel,
      seasonEndDateMmDdYyyy: cutoff.cutoffDateMmDdYyyy,
      topPlayerUserId: topPlayer.userId,
      topPlayerName: topPlayer.playerName,
      topPlayerGroup: topPlayer.groupTag,
      topPlayerPoints: topPlayer.monthlyPoints,
      topGroupTag: topGroup?.groupTag || topPlayer.groupTag,
      topGroupPoints: topGroup?.totalPoints || topPlayer.monthlyPoints,
      archivedAt: new Date().toISOString(),
    });
    writeLocalStore(store, params.sandbox);
  }

  // Give starter shop points in local/sandbox mode (+500 in Sandbox, +250 in local mock) so upgrades are testable right away
  const monthlyPoints = mySeasonScores.reduce((sum, r) => sum + r.totalScore, 0);
  const starterBonus = params.sandbox ? 500 : 250;
  const spendablePoints = Math.max(0, monthlyPoints + starterBonus - upgrades.spentPoints);

  return {
    source: 'local_mock',
    seasonKey: parts.seasonKey,
    todayMmDdYyyy: parts.dateMmDdYyyy,
    tomorrowMmDdYyyy: parts.tomorrowMmDdYyyy,
    todayShotRecord,
    upgrades,
    incomingSabotageToday:
      todaySabotage && !todaySabotage.blockedByShield ? todaySabotage : null,
    blockedSabotageToday:
      todaySabotage && todaySabotage.blockedByShield ? todaySabotage : null,
    activeSabotagesForTomorrow: tomorrowSabotages,
    leaderboard,
    groupLeaderboard,
    hallOfFame: store.hallOfFame,
    spendablePoints,
    monthlyPoints,
  };
}

export async function fetchSeasonFlingSnapshot(params: {
  userId: string;
  playerName: string;
  groupTag: string;
  sandbox?: boolean;
}): Promise<SeasonFlingSnapshot> {
  if (params.sandbox) {
    return buildLocalSnapshot(params);
  }
  try {
    const res = await fetch('/api/minigame/season-fling', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success && !json.fallbackMock && json.data) {
        const parts = getManilaDateParts();
        const remoteLb: PlayerLeaderboardEntry[] = json.data.leaderboard || [];
        // If live DB has fewer than 10 players yet, blend in mock players cleanly or keep live leaderboard
        const finalLb =
          remoteLb.length >= 10
            ? remoteLb
            : (() => {
                const mock = buildMockLeaderboard(
                  parts.seasonKey,
                  parts.dateMmDdYyyy,
                  json.data.activeSabotagesForTomorrow || []
                );
                const liveIds = new Set(remoteLb.map((r) => r.userId));
                const combined = [...remoteLb, ...mock.filter((m) => !liveIds.has(m.userId))];
                combined.sort((a, b) => b.monthlyPoints - a.monthlyPoints);
                combined.forEach((p, idx) => {
                  p.rank = idx + 1;
                });
                return combined;
              })();

        return {
          source: 'supabase',
          seasonKey: json.data.seasonKey,
          todayMmDdYyyy: json.data.todayMmDdYyyy,
          tomorrowMmDdYyyy: json.data.tomorrowMmDdYyyy,
          todayShotRecord: json.data.todayShotRecord,
          upgrades: json.data.upgrades,
          incomingSabotageToday: json.data.incomingSabotageToday,
          blockedSabotageToday: json.data.blockedSabotageToday,
          activeSabotagesForTomorrow: json.data.activeSabotagesForTomorrow || [],
          leaderboard: finalLb,
          groupLeaderboard: buildGroupLeaderboard(finalLb),
          hallOfFame:
            json.data.hallOfFame?.length > 0
              ? json.data.hallOfFame
              : INITIAL_MOCK_HALL_OF_FAME,
          spendablePoints: json.data.spendablePoints,
          monthlyPoints: json.data.monthlyPoints,
        };
      }
    }
  } catch {
    // Graceful fallback to local/mock mode
  }

  return buildLocalSnapshot(params);
}

export async function submitFinalOfficialShot(params: {
  userId: string;
  playerName: string;
  groupTag: string;
  distancePx: number;
  bullseyeScore: number;
  coinBonus: number;
  totalScore: number;
  sabotageOrbHit: boolean;
  debuffApplied?: SabotageDebuffType | null;
  sandbox?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const cutoff = getMonthlyCutoffState();
  if (!params.sandbox && cutoff.isScoringLocked) {
    return {
      success: false,
      error: 'Monthly season scoring is locked after the 10:00 PM cutoff.',
    };
  }

  if (!params.sandbox) {
    try {
      const res = await fetch('/api/minigame/season-fling', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_final_shot',
          ...params,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && !json.fallbackMock) {
          return { success: true };
        }
      }
    } catch {
      // fall through to local store
    }
  }

  const parts = getManilaDateParts();
  const store = readLocalStore(params.sandbox);
  const alreadyExists = store.scores.some(
    (s) => s.userId === params.userId && s.dateMmDdYyyy === parts.dateMmDdYyyy
  );
  if (alreadyExists && !params.sandbox) {
    return { success: false, error: 'You already submitted your Final Official Shot today.' };
  }
  if (alreadyExists && params.sandbox) {
    store.scores = store.scores.filter(
      (s) => !(s.userId === params.userId && s.dateMmDdYyyy === parts.dateMmDdYyyy)
    );
  }

  store.scores.push({
    id: `score_${Date.now()}`,
    userId: params.userId,
    playerName: params.playerName,
    groupTag: params.groupTag,
    dateMmDdYyyy: parts.dateMmDdYyyy,
    seasonKey: parts.seasonKey,
    distancePx: params.distancePx,
    bullseyeScore: params.bullseyeScore,
    coinBonus: params.coinBonus,
    totalScore: params.totalScore,
    sabotageOrbHit: params.sabotageOrbHit,
    debuffApplied: params.debuffApplied || null,
    createdAt: new Date().toISOString(),
  });
  writeLocalStore(store, params.sandbox);
  return { success: true };
}

export async function buySeasonUpgrade(params: {
  userId: string;
  upgradeId: UpgradeId;
  spendablePoints: number;
  sandbox?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const item = UPGRADE_CATALOG.find((u) => u.id === params.upgradeId);
  if (!item) return { success: false, error: 'Invalid upgrade.' };
  if (params.spendablePoints < item.cost) {
    return { success: false, error: 'Not enough seasonal points.' };
  }

  if (!params.sandbox) {
    try {
      const res = await fetch('/api/minigame/season-fling', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'buy_upgrade',
          upgradeId: params.upgradeId,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && !json.fallbackMock) return { success: true };
      }
    } catch {
      // fall through to local
    }
  }

  const parts = getManilaDateParts();
  const store = readLocalStore(params.sandbox);
  const key = `${params.userId}::${parts.seasonKey}`;
  const cur: PlayerUpgradesState = store.upgradesByUserSeason[key] || {
    seasonKey: parts.seasonKey,
    extendedAim: false,
    heavyCore: false,
    magnetRim: false,
    sabotageShieldCount: 0,
    spentPoints: 0,
  };

  if (
    (params.upgradeId === 'extended_aim' && cur.extendedAim) ||
    (params.upgradeId === 'heavy_core' && cur.heavyCore) ||
    (params.upgradeId === 'magnet_rim' && cur.magnetRim)
  ) {
    return { success: false, error: 'You already own this seasonal perk.' };
  }

  store.upgradesByUserSeason[key] = {
    ...cur,
    extendedAim: cur.extendedAim || params.upgradeId === 'extended_aim',
    heavyCore: cur.heavyCore || params.upgradeId === 'heavy_core',
    magnetRim: cur.magnetRim || params.upgradeId === 'magnet_rim',
    sabotageShieldCount:
      cur.sabotageShieldCount + (params.upgradeId === 'sabotage_shield' ? 1 : 0),
    spentPoints: cur.spentPoints + item.cost,
  };
  writeLocalStore(store, params.sandbox);
  return { success: true };
}

export async function applyTop5Sabotage(params: {
  attackerUserId: string;
  attackerName: string;
  targetUserId: string;
  targetName: string;
  targetHasMockShield?: boolean;
  debuffType: SabotageDebuffType;
  sandbox?: boolean;
}): Promise<{ success: boolean; blockedByShield?: boolean; error?: string }> {
  if (!params.sandbox) {
    try {
      const res = await fetch('/api/minigame/season-fling', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply_sabotage',
          attackerName: params.attackerName,
          targetUserId: params.targetUserId,
          targetName: params.targetName,
          debuffType: params.debuffType,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && !json.fallbackMock) {
          return { success: true, blockedByShield: Boolean(json.blockedByShield) };
        }
      }
    } catch {
      // fall through to local
    }
  }

  const parts = getManilaDateParts();
  const store = readLocalStore(params.sandbox);
  const alreadyTargeted = store.sabotages.some(
    (s) =>
      s.targetUserId === params.targetUserId &&
      s.targetDateMmDdYyyy === parts.tomorrowMmDdYyyy
  );
  if (alreadyTargeted) {
    return {
      success: false,
      error: `${params.targetName} already has 1 active sabotage for tomorrow (${parts.tomorrowMmDdYyyy}).`,
    };
  }

  // Check if target has a shield in local store or mock roster
  const targetUpgKey = `${params.targetUserId}::${parts.seasonKey}`;
  const targetUpg = store.upgradesByUserSeason[targetUpgKey];
  let blockedByShield = false;
  if (targetUpg && targetUpg.sabotageShieldCount > 0) {
    targetUpg.sabotageShieldCount -= 1;
    blockedByShield = true;
  } else if (params.targetHasMockShield) {
    blockedByShield = true;
  }

  store.sabotages.push({
    id: `sab_${Date.now()}`,
    attackerUserId: params.attackerUserId,
    attackerName: params.attackerName,
    targetUserId: params.targetUserId,
    targetName: params.targetName,
    debuffType: params.debuffType,
    targetDateMmDdYyyy: parts.tomorrowMmDdYyyy,
    blockedByShield,
    createdAt: new Date().toISOString(),
  });
  writeLocalStore(store, params.sandbox);
  return { success: true, blockedByShield };
}

/**
 * Sandbox & Super Admin local testing helpers (never affects Live Supabase)
 */
export function resetLocalTodayShot(userId: string, sandbox?: boolean): void {
  const parts = getManilaDateParts();
  const store = readLocalStore(sandbox);
  store.scores = store.scores.filter(
    (s) => !(s.userId === userId && s.dateMmDdYyyy === parts.dateMmDdYyyy)
  );
  writeLocalStore(store, sandbox);
}

export function simulateIncomingSabotageLocal(
  targetUserId: string,
  targetName: string,
  debuffType: SabotageDebuffType,
  sandbox?: boolean
): { blockedByShield: boolean } {
  const parts = getManilaDateParts();
  const store = readLocalStore(sandbox);
  const key = `${targetUserId}::${parts.seasonKey}`;
  const upg = store.upgradesByUserSeason[key];
  let blockedByShield = false;
  if (upg && upg.sabotageShieldCount > 0) {
    upg.sabotageShieldCount -= 1;
    blockedByShield = true;
  }
  store.sabotages = store.sabotages.filter(
    (s) => !(s.targetUserId === targetUserId && s.targetDateMmDdYyyy === parts.dateMmDdYyyy)
  );
  store.sabotages.push({
    id: `sim_sab_${Date.now()}`,
    attackerUserId: 'mock_p02',
    attackerName: 'Carlo Mendoza (Test)',
    targetUserId,
    targetName,
    debuffType,
    targetDateMmDdYyyy: parts.dateMmDdYyyy,
    blockedByShield,
    createdAt: new Date().toISOString(),
  });
  writeLocalStore(store, sandbox);
  return { blockedByShield };
}
