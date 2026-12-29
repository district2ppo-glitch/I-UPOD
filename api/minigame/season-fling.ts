import { getSupabaseAdmin, apiNotConfiguredResponse } from '../_lib/supabaseAdmin.js';
import {
  verifySameOriginRequest,
  verifySessionFromRequest,
} from '../_lib/session.js';
import {
  getManilaDateParts,
  getMonthlyCutoffState,
  UPGRADE_CATALOG,
} from '../../src/components/minigame/seasonFlingThemes.js';
import type {
  ActiveSabotageRecord,
  DailyScoreRecord,
  HallOfFameEntry,
  PlayerLeaderboardEntry,
  PlayerUpgradesState,
  SabotageDebuffType,
  UpgradeId,
} from '../../src/components/minigame/seasonFlingTypes.js';

const VALID_DEBUFFS = new Set<SabotageDebuffType>([
  'foggy_screen',
  'heavy_puck',
  'reverse_wind',
  'shrunk_target',
]);

function isMissingTableError(err: any): boolean {
  const msg = String(err?.message || err?.code || '').toLowerCase();
  return (
    err?.code === '42P01' ||
    err?.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

function mapScoreRow(row: any): DailyScoreRecord {
  return {
    id: row.id,
    userId: row.user_id,
    playerName: row.player_name,
    groupTag: row.group_tag,
    dateMmDdYyyy: row.play_date,
    seasonKey: row.season_key,
    distancePx: Number(row.distance_px) || 0,
    bullseyeScore: Number(row.bullseye_score) || 0,
    coinBonus: Number(row.coin_bonus) || 0,
    totalScore: Number(row.total_score) || 0,
    sabotageOrbHit: Boolean(row.sabotage_orb_hit),
    debuffApplied: row.debuff_applied || null,
    createdAt: row.created_at,
  };
}

function mapSabotageRow(row: any): ActiveSabotageRecord {
  return {
    id: row.id,
    attackerUserId: row.attacker_user_id,
    attackerName: row.attacker_name,
    targetUserId: row.target_user_id,
    targetName: row.target_name,
    debuffType: row.debuff_type,
    targetDateMmDdYyyy: row.target_date,
    blockedByShield: Boolean(row.blocked_by_shield),
    createdAt: row.created_at,
  };
}

function mapHofRow(row: any): HallOfFameEntry {
  return {
    id: row.id,
    seasonKey: row.season_key,
    seasonLabel: row.season_label,
    seasonEndDateMmDdYyyy: row.season_end_date,
    topPlayerUserId: row.top_player_user_id,
    topPlayerName: row.top_player_name,
    topPlayerGroup: row.top_player_group,
    topPlayerPoints: Number(row.top_player_points) || 0,
    topGroupTag: row.top_group_tag,
    topGroupPoints: Number(row.top_group_points) || 0,
    archivedAt: row.archived_at,
  };
}

function buildLeaderboardFromScores(
  scores: DailyScoreRecord[],
  todayMmDdYyyy: string,
  tomorrowSabotages: ActiveSabotageRecord[]
): PlayerLeaderboardEntry[] {
  const sabSet = new Set(
    tomorrowSabotages.filter((s) => !s.blockedByShield).map((s) => s.targetUserId)
  );
  const byUser = new Map<
    string,
    {
      userId: string;
      playerName: string;
      groupTag: string;
      monthlyPoints: number;
      todayScore: number | null;
      daysPlayed: number;
      bestDistancePx: number | null;
    }
  >();

  for (const s of scores) {
    const cur = byUser.get(s.userId) || {
      userId: s.userId,
      playerName: s.playerName,
      groupTag: s.groupTag,
      monthlyPoints: 0,
      todayScore: null,
      daysPlayed: 0,
      bestDistancePx: null,
    };
    cur.monthlyPoints += s.totalScore;
    cur.daysPlayed += 1;
    if (s.dateMmDdYyyy === todayMmDdYyyy) cur.todayScore = s.totalScore;
    if (cur.bestDistancePx === null || s.distancePx < cur.bestDistancePx) {
      cur.bestDistancePx = s.distancePx;
    }
    byUser.set(s.userId, cur);
  }

  const list: PlayerLeaderboardEntry[] = Array.from(byUser.values())
    .sort((a, b) => b.monthlyPoints - a.monthlyPoints)
    .map((e, idx) => ({
      ...e,
      rank: idx + 1,
      hasSabotageTomorrow: sabSet.has(e.userId),
    }));

  return list;
}

export async function GET(request: Request): Promise<Response> {
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  const verification = verifySessionFromRequest(request);
  if (!verification.valid || !verification.payload) {
    return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const uid = verification.payload.uid;

  const parts = getManilaDateParts();
  const cutoff = getMonthlyCutoffState();

  try {
    const [scoresRes, upgRes, sabTodayRes, sabTomorrowRes, hofRes] = await Promise.all([
      admin.from('daily_scores').select('*').eq('season_key', parts.seasonKey),
      admin
        .from('player_upgrades')
        .select('*')
        .eq('user_id', uid)
        .eq('season_key', parts.seasonKey)
        .maybeSingle(),
      admin
        .from('active_sabotages')
        .select('*')
        .eq('target_user_id', uid)
        .eq('target_date', parts.dateMmDdYyyy)
        .maybeSingle(),
      admin
        .from('active_sabotages')
        .select('*')
        .eq('target_date', parts.tomorrowMmDdYyyy),
      admin
        .from('monthly_hall_of_fame')
        .select('*')
        .order('season_key', { ascending: false })
        .limit(24),
    ]);

    const firstErr =
      scoresRes.error || upgRes.error || sabTodayRes.error || sabTomorrowRes.error || hofRes.error;
    if (firstErr) {
      if (isMissingTableError(firstErr)) {
        return Response.json({ success: true, fallbackMock: true });
      }
      return Response.json({ success: false, error: firstErr.message }, { status: 500 });
    }

    const scores = (scoresRes.data || []).map(mapScoreRow);
    const tomorrowSabotages = (sabTomorrowRes.data || []).map(mapSabotageRow);
    const leaderboard = buildLeaderboardFromScores(scores, parts.dateMmDdYyyy, tomorrowSabotages);
    let hallOfFame = (hofRes.data || []).map(mapHofRow);

    // Auto-archive Hall of Fame strictly at/after 10:00 PM on the final day of the month!
    if (
      cutoff.isScoringLocked &&
      leaderboard.length > 0 &&
      !hallOfFame.some((h) => h.seasonKey === parts.seasonKey)
    ) {
      const topPlayer = leaderboard[0];
      const grpMap = new Map<string, number>();
      for (const p of leaderboard) {
        grpMap.set(p.groupTag, (grpMap.get(p.groupTag) || 0) + p.monthlyPoints);
      }
      const sortedGroups = Array.from(grpMap.entries()).sort((a, b) => b[1] - a[1]);
      const [topGroupTag, topGroupPoints] = sortedGroups[0] || [
        topPlayer.groupTag,
        topPlayer.monthlyPoints,
      ];

      const { data: insertedHof } = await admin
        .from('monthly_hall_of_fame')
        .upsert(
          {
            season_key: parts.seasonKey,
            season_label: parts.seasonLabel,
            season_end_date: cutoff.cutoffDateMmDdYyyy,
            top_player_user_id: topPlayer.userId,
            top_player_name: topPlayer.playerName,
            top_player_group: topPlayer.groupTag,
            top_player_points: topPlayer.monthlyPoints,
            top_group_tag: topGroupTag,
            top_group_points: topGroupPoints,
          },
          { onConflict: 'season_key' }
        )
        .select('*')
        .maybeSingle();

      if (insertedHof) {
        hallOfFame = [mapHofRow(insertedHof), ...hallOfFame];
      }
    }

    const upgrades: PlayerUpgradesState = upgRes.data
      ? {
          seasonKey: parts.seasonKey,
          extendedAim: Boolean(upgRes.data.extended_aim),
          heavyCore: Boolean(upgRes.data.heavy_core),
          magnetRim: Boolean(upgRes.data.magnet_rim),
          sabotageShieldCount: Number(upgRes.data.sabotage_shield_count) || 0,
          spentPoints: Number(upgRes.data.spent_points) || 0,
        }
      : {
          seasonKey: parts.seasonKey,
          extendedAim: false,
          heavyCore: false,
          magnetRim: false,
          sabotageShieldCount: 0,
          spentPoints: 0,
        };

    const todayShotRecord =
      scores.find((s) => s.userId === uid && s.dateMmDdYyyy === parts.dateMmDdYyyy) || null;
    const myMonthlyPoints = scores
      .filter((s) => s.userId === uid)
      .reduce((sum, s) => sum + s.totalScore, 0);

    const sabToday = sabTodayRes.data ? mapSabotageRow(sabTodayRes.data) : null;

    return Response.json({
      success: true,
      fallbackMock: false,
      data: {
        seasonKey: parts.seasonKey,
        todayMmDdYyyy: parts.dateMmDdYyyy,
        tomorrowMmDdYyyy: parts.tomorrowMmDdYyyy,
        todayShotRecord,
        upgrades,
        incomingSabotageToday: sabToday && !sabToday.blockedByShield ? sabToday : null,
        blockedSabotageToday: sabToday && sabToday.blockedByShield ? sabToday : null,
        activeSabotagesForTomorrow: tomorrowSabotages,
        leaderboard,
        hallOfFame,
        monthlyPoints: myMonthlyPoints,
        spendablePoints: Math.max(0, myMonthlyPoints - upgrades.spentPoints),
      },
    });
  } catch (err: any) {
    if (isMissingTableError(err)) {
      return Response.json({ success: true, fallbackMock: true });
    }
    return Response.json({ success: false, error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  const admin = getSupabaseAdmin();
  if (!admin) return apiNotConfiguredResponse();

  const csrfError = verifySameOriginRequest(request);
  if (csrfError) {
    return Response.json({ success: false, error: csrfError }, { status: 403 });
  }

  const verification = verifySessionFromRequest(request);
  if (!verification.valid || !verification.payload) {
    return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const uid = verification.payload.uid;
  const parts = getManilaDateParts();
  const cutoff = getMonthlyCutoffState();

  try {
    const body = await request.json();
    const action = body?.action;

    if (action === 'submit_final_shot') {
      if (cutoff.isScoringLocked) {
        return Response.json(
          { success: false, error: 'Monthly season scoring is locked after 10:00 PM cutoff.' },
          { status: 409 }
        );
      }
      const distancePx = Math.max(0, Math.min(2000, Math.round(Number(body.distancePx) || 0)));
      const bullseyeScore = Math.max(0, Math.min(250, Math.round(Number(body.bullseyeScore) || 0)));
      const coinBonus = Math.max(0, Math.min(100, Math.round(Number(body.coinBonus) || 0)));
      const totalScore = bullseyeScore + coinBonus;

      const { data, error } = await admin
        .from('daily_scores')
        .insert({
          user_id: uid,
          player_name: String(body.playerName || 'Staff Player').slice(0, 80),
          group_tag: String(body.groupTag || 'Province of Iloilo').slice(0, 80),
          play_date: parts.dateMmDdYyyy,
          season_key: parts.seasonKey,
          distance_px: distancePx,
          bullseye_score: bullseyeScore,
          coin_bonus: coinBonus,
          total_score: totalScore,
          sabotage_orb_hit: Boolean(body.sabotageOrbHit),
          debuff_applied: body.debuffApplied || null,
        })
        .select('*')
        .single();

      if (error) {
        if (isMissingTableError(error)) return Response.json({ success: true, fallbackMock: true });
        return Response.json({ success: false, error: error.message }, { status: 400 });
      }
      return Response.json({ success: true, record: mapScoreRow(data) });
    }

    if (action === 'buy_upgrade') {
      const upgradeId = body.upgradeId as UpgradeId;
      const item = UPGRADE_CATALOG.find((u) => u.id === upgradeId);
      if (!item) return Response.json({ success: false, error: 'Unknown upgrade.' }, { status: 400 });

      const [scoresRes, upgRes] = await Promise.all([
        admin.from('daily_scores').select('total_score').eq('user_id', uid).eq('season_key', parts.seasonKey),
        admin.from('player_upgrades').select('*').eq('user_id', uid).eq('season_key', parts.seasonKey).maybeSingle(),
      ]);
      if (scoresRes.error && isMissingTableError(scoresRes.error)) {
        return Response.json({ success: true, fallbackMock: true });
      }
      const earned = (scoresRes.data || []).reduce((sum: number, r: any) => sum + (Number(r.total_score) || 0), 0);
      const curSpent = Number(upgRes.data?.spent_points) || 0;
      const spendable = earned - curSpent;
      if (spendable < item.cost) {
        return Response.json({ success: false, error: 'Not enough seasonal points.' }, { status: 400 });
      }

      const nextRow = {
        user_id: uid,
        season_key: parts.seasonKey,
        extended_aim: Boolean(upgRes.data?.extended_aim) || upgradeId === 'extended_aim',
        heavy_core: Boolean(upgRes.data?.heavy_core) || upgradeId === 'heavy_core',
        magnet_rim: Boolean(upgRes.data?.magnet_rim) || upgradeId === 'magnet_rim',
        sabotage_shield_count:
          (Number(upgRes.data?.sabotage_shield_count) || 0) + (upgradeId === 'sabotage_shield' ? 1 : 0),
        spent_points: curSpent + item.cost,
        updated_at: new Date().toISOString(),
      };

      const { error } = await admin
        .from('player_upgrades')
        .upsert(nextRow, { onConflict: 'user_id,season_key' });

      if (error) return Response.json({ success: false, error: error.message }, { status: 500 });
      return Response.json({ success: true });
    }

    if (action === 'apply_sabotage') {
      const targetUserId = String(body.targetUserId || '');
      const targetName = String(body.targetName || 'Top Player').slice(0, 80);
      const attackerName = String(body.attackerName || 'Staff Player').slice(0, 80);
      const debuffType = body.debuffType as SabotageDebuffType;

      if (!targetUserId || targetUserId === uid || !VALID_DEBUFFS.has(debuffType)) {
        return Response.json({ success: false, error: 'Invalid sabotage target or debuff.' }, { status: 400 });
      }

      // Check if target holds a Sabotage Shield -> auto-consume & block!
      const { data: targetUpg, error: upgErr } = await admin
        .from('player_upgrades')
        .select('*')
        .eq('user_id', targetUserId)
        .eq('season_key', parts.seasonKey)
        .maybeSingle();

      if (upgErr && isMissingTableError(upgErr)) {
        return Response.json({ success: true, fallbackMock: true });
      }

      const shieldCount = Number(targetUpg?.sabotage_shield_count) || 0;
      const blockedByShield = shieldCount > 0;

      if (blockedByShield) {
        await admin
          .from('player_upgrades')
          .update({
            sabotage_shield_count: shieldCount - 1,
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', targetUserId)
          .eq('season_key', parts.seasonKey);
      }

      const { error } = await admin.from('active_sabotages').insert({
        attacker_user_id: uid,
        attacker_name: attackerName,
        target_user_id: targetUserId,
        target_name: targetName,
        debuff_type: debuffType,
        target_date: parts.tomorrowMmDdYyyy,
        blocked_by_shield: blockedByShield,
      });

      if (error) {
        if (error.code === '23505') {
          return Response.json(
            { success: false, error: 'This Top 5 player already has an active sabotage for tomorrow.' },
            { status: 409 }
          );
        }
        return Response.json({ success: false, error: error.message }, { status: 500 });
      }

      return Response.json({ success: true, blockedByShield });
    }

    return Response.json({ success: false, error: 'Unknown action.' }, { status: 400 });
  } catch (err: any) {
    if (isMissingTableError(err)) return Response.json({ success: true, fallbackMock: true });
    return Response.json({ success: false, error: err?.message || 'Request failed.' }, { status: 500 });
  }
}
