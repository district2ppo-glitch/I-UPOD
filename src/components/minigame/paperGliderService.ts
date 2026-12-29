import type {
  GliderDailyScoreRecord,
  GliderHallOfFameEntry,
  GliderLeaderboardEntry,
  GliderSabotageDebuffType,
  GliderSabotageRecord,
  GliderUpgradeId,
  GliderUpgradesState,
  PaperGliderSnapshot,
  PaperMaterialTier,
  PlaneDamageCondition,
  PlaneStatusState,
} from './paperGliderTypes';
import {
  computeRepairCost,
  getManilaDateParts,
  getMonthlyCutoffState,
  GLIDER_UPGRADE_CATALOG,
  PAPER_MATERIALS,
} from './paperGliderThemes';
import {
  buildGliderGroupLeaderboard,
  buildMockGliderLeaderboard,
  INITIAL_GLIDER_HALL_OF_FAME,
} from './paperGliderMockData';

const STORAGE_KEY_LIVE = 'iupod_paper_glider_v1';
const STORAGE_KEY_SANDBOX = 'iupod_paper_glider_sandbox_v1';

interface LocalGliderStore {
  scores: GliderDailyScoreRecord[];
  upgradesByUserSeason: Record<string, GliderUpgradesState>;
  planeStatusByUser: Record<string, PlaneStatusState>;
  sabotages: GliderSabotageRecord[];
  hallOfFame: GliderHallOfFameEntry[];
}

function getStorageKey(sandbox?: boolean): string {
  return sandbox ? STORAGE_KEY_SANDBOX : STORAGE_KEY_LIVE;
}

function defaultUpgrades(seasonKey: string): GliderUpgradesState {
  return {
    seasonKey,
    materialTier: 0,
    widerWingspan: false,
    strongerArm: false,
    tailFin: false,
    thermalDetector: false,
    protectiveCoatingCount: 0,
    spentPoints: 0,
  };
}

function defaultPlaneStatus(): PlaneStatusState {
  return {
    activePlaneMode: 'free_fold',
    condition: 'intact',
    lastDamageCause: 'Fresh Free Fold Notebook Plane',
    updatedAt: new Date().toISOString(),
  };
}

function readLocalStore(sandbox?: boolean): LocalGliderStore {
  const empty: LocalGliderStore = {
    scores: [],
    upgradesByUserSeason: {},
    planeStatusByUser: {},
    sabotages: [],
    hallOfFame: [...INITIAL_GLIDER_HALL_OF_FAME],
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(getStorageKey(sandbox));
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    return {
      scores: Array.isArray(parsed.scores) ? parsed.scores : [],
      upgradesByUserSeason:
        parsed.upgradesByUserSeason && typeof parsed.upgradesByUserSeason === 'object'
          ? parsed.upgradesByUserSeason
          : {},
      planeStatusByUser:
        parsed.planeStatusByUser && typeof parsed.planeStatusByUser === 'object'
          ? parsed.planeStatusByUser
          : {},
      sabotages: Array.isArray(parsed.sabotages) ? parsed.sabotages : [],
      hallOfFame:
        Array.isArray(parsed.hallOfFame) && parsed.hallOfFame.length > 0
          ? parsed.hallOfFame
          : [...INITIAL_GLIDER_HALL_OF_FAME],
    };
  } catch {
    return empty;
  }
}

function writeLocalStore(store: LocalGliderStore, sandbox?: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(sandbox), JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
}

function mergePlayerIntoLeaderboard(
  baseList: GliderLeaderboardEntry[],
  userScores: GliderDailyScoreRecord[],
  userId: string,
  playerName: string,
  groupTag: string,
  todayMmDdYyyy: string,
  tomorrowSabotages: GliderSabotageRecord[]
): GliderLeaderboardEntry[] {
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
    userScores.length > 0 ? Math.max(...userScores.map((r) => r.distanceMeters)) : 0;

  filtered.push({
    userId,
    playerName,
    groupTag,
    monthlyPoints: myPoints,
    bestDistanceMeters: bestDist,
    todayDistanceMeters: todayRec ? todayRec.distanceMeters : null,
    todayScore: todayRec ? todayRec.totalScore : null,
    daysPlayed: userScores.length,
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
  sandbox?: boolean;
}): PaperGliderSnapshot {
  const parts = getManilaDateParts();
  const cutoff = getMonthlyCutoffState();
  const store = readLocalStore(params.sandbox);

  const seasonScores = store.scores.filter((s) => s.seasonKey === parts.seasonKey);
  const mySeasonScores = seasonScores.filter((s) => s.userId === params.userId);
  const todayScoreRecord =
    mySeasonScores.find((s) => s.dateMmDdYyyy === parts.dateMmDdYyyy) || null;

  const upgKey = `${params.userId}::${parts.seasonKey}`;
  const upgrades = store.upgradesByUserSeason[upgKey] || defaultUpgrades(parts.seasonKey);
  const planeStatus = store.planeStatusByUser[params.userId] || defaultPlaneStatus();

  const tomorrowSabotages = store.sabotages.filter(
    (s) => s.targetDateMmDdYyyy === parts.tomorrowMmDdYyyy
  );
  const todaySabotage =
    store.sabotages.find(
      (s) => s.targetUserId === params.userId && s.targetDateMmDdYyyy === parts.dateMmDdYyyy
    ) || null;

  const mockBase = buildMockGliderLeaderboard(parts.seasonKey, parts.dateMmDdYyyy, tomorrowSabotages);
  const leaderboard = mergePlayerIntoLeaderboard(
    mockBase,
    mySeasonScores,
    params.userId,
    params.playerName,
    params.groupTag,
    parts.dateMmDdYyyy,
    tomorrowSabotages
  );
  const groupLeaderboard = buildGliderGroupLeaderboard(leaderboard);

  // Auto-archive Hall of Fame once 10:00 PM last-day cutoff passes
  if (cutoff.isScoringLocked && !store.hallOfFame.some((h) => h.seasonKey === parts.seasonKey)) {
    const topP = leaderboard[0];
    const topG = groupLeaderboard[0];
    if (topP && topG) {
      store.hallOfFame.unshift({
        id: `ghof_${parts.seasonKey}`,
        seasonKey: parts.seasonKey,
        seasonLabel: parts.seasonLabel,
        seasonEndDateMmDdYyyy: cutoff.cutoffDateMmDdYyyy,
        topPlayerUserId: topP.userId,
        topPlayerName: topP.playerName,
        topPlayerGroup: topP.groupTag,
        topPlayerPoints: topP.monthlyPoints,
        topPlayerBestMeters: topP.bestDistanceMeters,
        topGroupTag: topG.groupTag,
        topGroupPoints: topG.totalPoints,
        archivedAt: new Date().toISOString(),
      });
      writeLocalStore(store, params.sandbox);
    }
  }

  const monthlyPoints = mySeasonScores.reduce((sum, r) => sum + r.totalScore, 0);
  const starterBonus = params.sandbox ? 650 : 260;
  const spendablePoints = Math.max(0, monthlyPoints + starterBonus - upgrades.spentPoints);

  return {
    source: 'local_mock',
    seasonKey: parts.seasonKey,
    todayMmDdYyyy: parts.dateMmDdYyyy,
    tomorrowMmDdYyyy: parts.tomorrowMmDdYyyy,
    todayScoreRecord,
    upgrades,
    planeStatus,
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

export async function fetchPaperGliderSnapshot(params: {
  userId: string;
  playerName: string;
  groupTag: string;
  sandbox?: boolean;
}): Promise<PaperGliderSnapshot> {
  if (params.sandbox) return buildLocalSnapshot(params);
  try {
    const res = await fetch('/api/minigame/paper-glider', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success && !json.fallbackMock && json.data) {
        const parts = getManilaDateParts();
        const remoteLb: GliderLeaderboardEntry[] = json.data.leaderboard || [];
        const finalLb =
          remoteLb.length >= 10
            ? remoteLb
            : (() => {
                const mock = buildMockGliderLeaderboard(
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
          todayScoreRecord: json.data.todayScoreRecord,
          upgrades: json.data.upgrades,
          planeStatus: json.data.planeStatus || defaultPlaneStatus(),
          incomingSabotageToday: json.data.incomingSabotageToday,
          blockedSabotageToday: json.data.blockedSabotageToday,
          activeSabotagesForTomorrow: json.data.activeSabotagesForTomorrow || [],
          leaderboard: finalLb,
          groupLeaderboard: buildGliderGroupLeaderboard(finalLb),
          hallOfFame:
            json.data.hallOfFame?.length > 0 ? json.data.hallOfFame : INITIAL_GLIDER_HALL_OF_FAME,
          spendablePoints: json.data.spendablePoints,
          monthlyPoints: json.data.monthlyPoints,
        };
      }
    }
  } catch {
    // Graceful local/mock fallback
  }
  return buildLocalSnapshot(params);
}

export async function submitFinalGliderThrow(params: {
  userId: string;
  playerName: string;
  groupTag: string;
  distanceMeters: number;
  starsCollected: number;
  distancePoints: number;
  starPoints: number;
  totalScore: number;
  endingCondition: PlaneDamageCondition;
  damageCause: string;
  sabotageOrbHit: boolean;
  coatingUsedForWaterlog: boolean;
  debuffApplied?: GliderSabotageDebuffType | null;
  sandbox?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const cutoff = getMonthlyCutoffState();
  if (!params.sandbox && cutoff.isScoringLocked) {
    return { success: false, error: 'Monthly season scoring is locked after 10:00 PM cutoff.' };
  }

  if (!params.sandbox) {
    try {
      const res = await fetch('/api/minigame/paper-glider', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'submit_final_throw', ...params }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && !json.fallbackMock) return { success: true };
      }
    } catch {
      // fall through
    }
  }

  const parts = getManilaDateParts();
  const store = readLocalStore(params.sandbox);
  const exists = store.scores.some(
    (s) => s.userId === params.userId && s.dateMmDdYyyy === parts.dateMmDdYyyy
  );
  if (exists && !params.sandbox) {
    return { success: false, error: 'Final Official Throw already logged today.' };
  }
  if (exists && params.sandbox) {
    store.scores = store.scores.filter(
      (s) => !(s.userId === params.userId && s.dateMmDdYyyy === parts.dateMmDdYyyy)
    );
  }

  store.scores.push({
    id: `gscore_${Date.now()}`,
    userId: params.userId,
    playerName: params.playerName,
    groupTag: params.groupTag,
    dateMmDdYyyy: parts.dateMmDdYyyy,
    seasonKey: parts.seasonKey,
    distanceMeters: params.distanceMeters,
    starsCollected: params.starsCollected,
    distancePoints: params.distancePoints,
    starPoints: params.starPoints,
    totalScore: params.totalScore,
    endingCondition: params.endingCondition,
    damageCause: params.damageCause,
    sabotageOrbHit: params.sabotageOrbHit,
    debuffApplied: params.debuffApplied || null,
    createdAt: new Date().toISOString(),
  });

  // Persist post-flight damage on custom plane (Free Fold always stays intact for 0 pts)
  const curStatus = store.planeStatusByUser[params.userId] || defaultPlaneStatus();
  const upgKey = `${params.userId}::${parts.seasonKey}`;
  const upg = store.upgradesByUserSeason[upgKey] || defaultUpgrades(parts.seasonKey);
  if (params.coatingUsedForWaterlog && upg.protectiveCoatingCount > 0) {
    upg.protectiveCoatingCount -= 1;
    store.upgradesByUserSeason[upgKey] = upg;
  }

  const isUpgradedCustom = curStatus.activePlaneMode === 'custom' && upg.materialTier > 0;
  store.planeStatusByUser[params.userId] = {
    activePlaneMode: isUpgradedCustom ? 'custom' : 'free_fold',
    condition: isUpgradedCustom ? params.endingCondition : 'intact',
    lastDamageCause: params.damageCause,
    updatedAt: new Date().toISOString(),
  };

  writeLocalStore(store, params.sandbox);
  return { success: true };
}

export async function resolvePlaneRepairOrMode(params: {
  userId: string;
  resolution: 'repair_now' | 'fly_damaged' | 'switch_free_fold' | 'equip_custom';
  spendablePoints: number;
  sandbox?: boolean;
}): Promise<{ success: boolean; costPaid?: number; error?: string }> {
  if (!params.sandbox) {
    try {
      const res = await fetch('/api/minigame/paper-glider', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'plane_repair_mode', resolution: params.resolution }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && !json.fallbackMock) {
          return { success: true, costPaid: json.costPaid || 0 };
        }
      }
    } catch {
      // fall through
    }
  }

  const parts = getManilaDateParts();
  const store = readLocalStore(params.sandbox);
  const upgKey = `${params.userId}::${parts.seasonKey}`;
  const upg = store.upgradesByUserSeason[upgKey] || defaultUpgrades(parts.seasonKey);
  const curStatus = store.planeStatusByUser[params.userId] || defaultPlaneStatus();

  if (params.resolution === 'switch_free_fold') {
    store.planeStatusByUser[params.userId] = {
      ...curStatus,
      activePlaneMode: 'free_fold',
      updatedAt: new Date().toISOString(),
    };
    writeLocalStore(store, params.sandbox);
    return { success: true, costPaid: 0 };
  }

  if (params.resolution === 'equip_custom') {
    if (upg.materialTier === 0) {
      return { success: false, error: 'Upgrade Paper Material first to equip a Custom Fold.' };
    }
    store.planeStatusByUser[params.userId] = {
      ...curStatus,
      activePlaneMode: 'custom',
      updatedAt: new Date().toISOString(),
    };
    writeLocalStore(store, params.sandbox);
    return { success: true, costPaid: 0 };
  }

  if (params.resolution === 'fly_damaged') {
    if (curStatus.condition === 'shredded' && curStatus.activePlaneMode === 'custom') {
      return {
        success: false,
        error: 'Shredded custom planes cannot fly — rebuild it or switch to Base Free Fold (0 pts).',
      };
    }
    return { success: true, costPaid: 0 };
  }

  // repair_now
  const cost = computeRepairCost(curStatus.condition, upg.materialTier, curStatus.activePlaneMode);
  if (params.spendablePoints < cost) {
    return { success: false, error: `Need ${cost} pts to repair right now.` };
  }
  upg.spentPoints += cost;
  store.upgradesByUserSeason[upgKey] = upg;
  store.planeStatusByUser[params.userId] = {
    ...curStatus,
    condition: 'intact',
    lastDamageCause: 'Freshly Repaired & Pressed',
    updatedAt: new Date().toISOString(),
  };
  writeLocalStore(store, params.sandbox);
  return { success: true, costPaid: cost };
}

export async function buyGliderUpgrade(params: {
  userId: string;
  upgradeId: GliderUpgradeId;
  spendablePoints: number;
  sandbox?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const parts = getManilaDateParts();
  if (!params.sandbox) {
    try {
      const res = await fetch('/api/minigame/paper-glider', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'buy_upgrade', upgradeId: params.upgradeId }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && !json.fallbackMock) return { success: true };
      }
    } catch {
      // fall through
    }
  }

  const store = readLocalStore(params.sandbox);
  const upgKey = `${params.userId}::${parts.seasonKey}`;
  const cur = store.upgradesByUserSeason[upgKey] || defaultUpgrades(parts.seasonKey);

  let cost = 0;
  if (params.upgradeId === 'paper_material') {
    if (cur.materialTier >= 3) {
      return { success: false, error: 'Already at max Carbon-Fiber Foil tier!' };
    }
    const nextTier = (cur.materialTier + 1) as PaperMaterialTier;
    cost = PAPER_MATERIALS[nextTier].cost;
    if (params.spendablePoints < cost) {
      return { success: false, error: `Need ${cost} pts for ${PAPER_MATERIALS[nextTier].name}.` };
    }
    cur.materialTier = nextTier;
    cur.spentPoints += cost;
    store.upgradesByUserSeason[upgKey] = cur;
    store.planeStatusByUser[params.userId] = {
      activePlaneMode: 'custom',
      condition: 'intact',
      lastDamageCause: `Freshly folded ${PAPER_MATERIALS[nextTier].name}`,
      updatedAt: new Date().toISOString(),
    };
    writeLocalStore(store, params.sandbox);
    return { success: true };
  }

  const item = GLIDER_UPGRADE_CATALOG.find((u) => u.id === params.upgradeId);
  if (!item) return { success: false, error: 'Invalid upgrade.' };
  cost = item.cost;
  if (params.spendablePoints < cost) {
    return { success: false, error: `Not enough points (${cost} pts required).` };
  }
  if (
    (params.upgradeId === 'wider_wingspan' && cur.widerWingspan) ||
    (params.upgradeId === 'stronger_arm' && cur.strongerArm) ||
    (params.upgradeId === 'tail_fin' && cur.tailFin) ||
    (params.upgradeId === 'thermal_detector' && cur.thermalDetector)
  ) {
    return { success: false, error: 'Upgrade already unlocked for this season.' };
  }

  store.upgradesByUserSeason[upgKey] = {
    ...cur,
    widerWingspan: cur.widerWingspan || params.upgradeId === 'wider_wingspan',
    strongerArm: cur.strongerArm || params.upgradeId === 'stronger_arm',
    tailFin: cur.tailFin || params.upgradeId === 'tail_fin',
    thermalDetector: cur.thermalDetector || params.upgradeId === 'thermal_detector',
    protectiveCoatingCount:
      cur.protectiveCoatingCount + (params.upgradeId === 'protective_coating' ? 1 : 0),
    spentPoints: cur.spentPoints + cost,
  };
  writeLocalStore(store, params.sandbox);
  return { success: true };
}

export async function applyGliderSabotage(params: {
  attackerUserId: string;
  attackerName: string;
  targetUserId: string;
  targetName: string;
  targetHasMockShield?: boolean;
  debuffType: GliderSabotageDebuffType;
  sandbox?: boolean;
}): Promise<{ success: boolean; blockedByShield?: boolean; error?: string }> {
  if (!params.sandbox) {
    try {
      const res = await fetch('/api/minigame/paper-glider', {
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
      // fall through
    }
  }

  const parts = getManilaDateParts();
  const store = readLocalStore(params.sandbox);
  const alreadyTargeted = store.sabotages.some(
    (s) =>
      s.targetUserId === params.targetUserId && s.targetDateMmDdYyyy === parts.tomorrowMmDdYyyy
  );
  if (alreadyTargeted) {
    return {
      success: false,
      error: `${params.targetName} already has 1 active sabotage for tomorrow (${parts.tomorrowMmDdYyyy}).`,
    };
  }

  const targetUpgKey = `${params.targetUserId}::${parts.seasonKey}`;
  const targetUpg = store.upgradesByUserSeason[targetUpgKey];
  let blockedByShield = false;
  if (targetUpg && targetUpg.protectiveCoatingCount > 0) {
    targetUpg.protectiveCoatingCount -= 1;
    blockedByShield = true;
  } else if (params.targetHasMockShield) {
    blockedByShield = true;
  }

  store.sabotages.push({
    id: `gsab_${Date.now()}`,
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

export function resetLocalGliderToday(userId: string, sandbox?: boolean): void {
  const parts = getManilaDateParts();
  const store = readLocalStore(sandbox);
  store.scores = store.scores.filter(
    (s) => !(s.userId === userId && s.dateMmDdYyyy === parts.dateMmDdYyyy)
  );
  writeLocalStore(store, sandbox);
}

export function simulateGliderSabotageLocal(
  targetUserId: string,
  targetName: string,
  debuffType: GliderSabotageDebuffType,
  sandbox?: boolean
): { blockedByShield: boolean } {
  const parts = getManilaDateParts();
  const store = readLocalStore(sandbox);
  const key = `${targetUserId}::${parts.seasonKey}`;
  const upg = store.upgradesByUserSeason[key];
  let blockedByShield = false;
  if (upg && upg.protectiveCoatingCount > 0) {
    upg.protectiveCoatingCount -= 1;
    blockedByShield = true;
  }
  store.sabotages = store.sabotages.filter(
    (s) => !(s.targetUserId === targetUserId && s.targetDateMmDdYyyy === parts.dateMmDdYyyy)
  );
  store.sabotages.push({
    id: `gsim_${Date.now()}`,
    attackerUserId: 'pilot_02',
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
