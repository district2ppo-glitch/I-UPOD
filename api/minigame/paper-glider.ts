import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js';
import { verifySameOriginRequest, verifySessionFromRequest } from '../_lib/session.js';
import {
  computeRepairCost,
  getManilaDateParts,
  getMonthlyCutoffState,
  GLIDER_UPGRADE_CATALOG,
  PAPER_MATERIALS,
} from '../../src/components/minigame/paperGliderThemes.js';
import type {
  GliderSabotageDebuffType,
  GliderUpgradeId,
  PaperMaterialTier,
  PlaneDamageCondition,
} from '../../src/components/minigame/paperGliderTypes';

function isMissingRelationError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('column')
  );
}

export default async function handler(req: any, res: any) {
  const sessionCheck = verifySessionFromRequest(req);
  if (!sessionCheck.valid || !sessionCheck.payload) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return res.status(200).json({ success: true, fallbackMock: true });
  }

  const parts = getManilaDateParts();
  const cutoff = getMonthlyCutoffState();
  const userId = sessionCheck.payload.uid;

  if (req.method === 'GET') {
    try {
      const [scoresRes, upgRes, planeRes, sabTodayRes, sabTomorrowRes, hofRes] = await Promise.all([
        supabase
          .from('daily_scores')
          .select('*')
          .eq('season_key', parts.seasonKey),
        supabase
          .from('player_upgrades')
          .select('*')
          .eq('user_id', userId)
          .eq('season_key', parts.seasonKey)
          .maybeSingle(),
        supabase
          .from('plane_status_repairs')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle(),
        supabase
          .from('active_sabotages')
          .select('*')
          .eq('target_user_id', userId)
          .eq('target_date_mmddyyyy', parts.dateMmDdYyyy)
          .maybeSingle(),
        supabase
          .from('active_sabotages')
          .select('*')
          .eq('target_date_mmddyyyy', parts.tomorrowMmDdYyyy),
        supabase
          .from('monthly_hall_of_fame')
          .select('*')
          .order('archived_at', { ascending: false })
          .limit(24),
      ]);

      if (
        (scoresRes.error && isMissingRelationError(scoresRes.error)) ||
        (upgRes.error && isMissingRelationError(upgRes.error)) ||
        (planeRes.error && isMissingRelationError(planeRes.error))
      ) {
        return res.status(200).json({ success: true, fallbackMock: true });
      }

      const scores = scoresRes.data || [];
      const byUser = new Map<
        string,
        {
          userId: string;
          playerName: string;
          groupTag: string;
          monthlyPoints: number;
          bestDistanceMeters: number;
          todayDistanceMeters: number | null;
          todayScore: number | null;
          daysPlayed: number;
        }
      >();

      let todayScoreRecord: any = null;
      let myMonthlyPoints = 0;

      for (const row of scores) {
        const uid = String(row.user_id);
        const pts = Number(row.total_score || 0);
        const dist = Number(row.distance_meters || 0);
        const isToday = row.date_mmddyyyy === parts.dateMmDdYyyy;

        if (uid === userId) {
          myMonthlyPoints += pts;
          if (isToday) {
            todayScoreRecord = {
              id: row.id,
              userId: uid,
              playerName: row.player_name,
              groupTag: row.group_tag,
              dateMmDdYyyy: row.date_mmddyyyy,
              seasonKey: row.season_key,
              distanceMeters: dist,
              starsCollected: Number(row.stars_collected || 0),
              distancePoints: Number(row.distance_points || 0),
              starPoints: Number(row.star_points || 0),
              totalScore: pts,
              endingCondition: row.ending_condition || 'intact',
              damageCause: row.damage_cause || 'Clean Grass Landing',
              sabotageOrbHit: Boolean(row.sabotage_orb_hit),
              debuffApplied: row.debuff_applied || null,
              createdAt: row.created_at,
            };
          }
        }

        const cur = byUser.get(uid) || {
          userId: uid,
          playerName: row.player_name,
          groupTag: row.group_tag || 'PPO Iloilo',
          monthlyPoints: 0,
          bestDistanceMeters: 0,
          todayDistanceMeters: null,
          todayScore: null,
          daysPlayed: 0,
        };
        cur.monthlyPoints += pts;
        cur.daysPlayed += 1;
        cur.bestDistanceMeters = Math.max(cur.bestDistanceMeters, dist);
        if (isToday) {
          cur.todayDistanceMeters = dist;
          cur.todayScore = pts;
        }
        byUser.set(uid, cur);
      }

      const tomorrowSabotages = (sabTomorrowRes.data || []).map((r: any) => ({
        id: r.id,
        attackerUserId: r.attacker_user_id,
        attackerName: r.attacker_name,
        targetUserId: r.target_user_id,
        targetName: r.target_name,
        debuffType: r.debuff_type,
        targetDateMmDdYyyy: r.target_date_mmddyyyy,
        blockedByShield: Boolean(r.blocked_by_shield),
        createdAt: r.created_at,
      }));
      const sabSet = new Set(
        tomorrowSabotages.filter((s: any) => !s.blockedByShield).map((s: any) => s.targetUserId)
      );

      const leaderboard = Array.from(byUser.values())
        .sort((a, b) => b.monthlyPoints - a.monthlyPoints)
        .map((p, idx) => ({
          ...p,
          rank: idx + 1,
          hasSabotageTomorrow: sabSet.has(p.userId),
        }));

      // Auto-archive Hall of Fame once 10:00 PM Asia/Manila last-day cutoff passes
      const hofRows = hofRes.data || [];
      if (
        cutoff.isScoringLocked &&
        leaderboard.length > 0 &&
        !hofRows.some((h: any) => h.season_key === parts.seasonKey)
      ) {
        const topPlayer = leaderboard[0];
        const grpTotals = new Map<string, number>();
        for (const p of leaderboard) {
          grpTotals.set(p.groupTag, (grpTotals.get(p.groupTag) || 0) + p.monthlyPoints);
        }
        const topGroup = Array.from(grpTotals.entries()).sort((a, b) => b[1] - a[1])[0];
        await supabase.from('monthly_hall_of_fame').upsert(
          {
            season_key: parts.seasonKey,
            season_label: parts.seasonLabel,
            season_end_date_mmddyyyy: cutoff.cutoffDateMmDdYyyy,
            top_player_user_id: topPlayer.userId,
            top_player_name: topPlayer.playerName,
            top_player_group: topPlayer.groupTag,
            top_player_points: topPlayer.monthlyPoints,
            top_player_best_meters: topPlayer.bestDistanceMeters,
            top_group_tag: topGroup?.[0] || topPlayer.groupTag,
            top_group_points: topGroup?.[1] || topPlayer.monthlyPoints,
          },
          { onConflict: 'season_key' }
        );
      }

      const upgRow = upgRes.data;
      const upgrades = {
        seasonKey: parts.seasonKey,
        materialTier: (Number(upgRow?.material_tier || 0) as PaperMaterialTier),
        widerWingspan: Boolean(upgRow?.wider_wingspan),
        strongerArm: Boolean(upgRow?.stronger_arm),
        tailFin: Boolean(upgRow?.tail_fin),
        thermalDetector: Boolean(upgRow?.thermal_detector),
        protectiveCoatingCount: Number(upgRow?.protective_coating_count || 0),
        spentPoints: Number(upgRow?.spent_points || 0),
      };

      const pRow = planeRes.data;
      const planeStatus = {
        activePlaneMode: pRow?.active_plane_mode === 'custom' ? 'custom' : 'free_fold',
        condition: (pRow?.condition || 'intact') as PlaneDamageCondition,
        lastDamageCause: pRow?.last_damage_cause || 'Fresh Free Fold Notebook Plane',
        updatedAt: pRow?.updated_at || new Date().toISOString(),
      };

      const sabRow = sabTodayRes.data;
      const mappedSabToday = sabRow
        ? {
            id: sabRow.id,
            attackerUserId: sabRow.attacker_user_id,
            attackerName: sabRow.attacker_name,
            targetUserId: sabRow.target_user_id,
            targetName: sabRow.target_name,
            debuffType: sabRow.debuff_type,
            targetDateMmDdYyyy: sabRow.target_date_mmddyyyy,
            blockedByShield: Boolean(sabRow.blocked_by_shield),
            createdAt: sabRow.created_at,
          }
        : null;

      return res.status(200).json({
        success: true,
        data: {
          seasonKey: parts.seasonKey,
          todayMmDdYyyy: parts.dateMmDdYyyy,
          tomorrowMmDdYyyy: parts.tomorrowMmDdYyyy,
          todayScoreRecord,
          upgrades,
          planeStatus,
          incomingSabotageToday:
            mappedSabToday && !mappedSabToday.blockedByShield ? mappedSabToday : null,
          blockedSabotageToday:
            mappedSabToday && mappedSabToday.blockedByShield ? mappedSabToday : null,
          activeSabotagesForTomorrow: tomorrowSabotages,
          leaderboard,
          hallOfFame: hofRows.map((h: any) => ({
            id: h.id,
            seasonKey: h.season_key,
            seasonLabel: h.season_label,
            seasonEndDateMmDdYyyy: h.season_end_date_mmddyyyy,
            topPlayerUserId: h.top_player_user_id,
            topPlayerName: h.top_player_name,
            topPlayerGroup: h.top_player_group,
            topPlayerPoints: Number(h.top_player_points || 0),
            topPlayerBestMeters: Number(h.top_player_best_meters || 0),
            topGroupTag: h.top_group_tag,
            topGroupPoints: Number(h.top_group_points || 0),
            archivedAt: h.archived_at,
          })),
          monthlyPoints: myMonthlyPoints,
          spendablePoints: Math.max(0, myMonthlyPoints - upgrades.spentPoints),
        },
      });
    } catch (err: any) {
      if (isMissingRelationError(err)) {
        return res.status(200).json({ success: true, fallbackMock: true });
      }
      return res.status(500).json({ success: false, error: err?.message || 'Glider GET failed.' });
    }
  }

  if (req.method === 'POST') {
    if (!verifySameOriginRequest(req)) {
      return res.status(403).json({ success: false, error: 'Invalid request origin.' });
    }
    const body = req.body || {};
    const action = String(body.action || '');

    try {
      if (action === 'submit_final_throw') {
        if (cutoff.isScoringLocked) {
          return res.status(400).json({
            success: false,
            error: 'Monthly season scoring is locked after 10:00 PM cutoff.',
          });
        }
        const distanceMeters = Math.max(0, Math.min(2500, Math.round(Number(body.distanceMeters || 0))));
        const starsCollected = Math.max(0, Math.min(20, Math.round(Number(body.starsCollected || 0))));
        const distancePoints = Math.round(distanceMeters * 0.5);
        const starPoints = starsCollected * 20;
        const totalScore = distancePoints + starPoints;
        const endingCondition = String(body.endingCondition || 'intact') as PlaneDamageCondition;

        const { error: insErr } = await supabase.from('daily_scores').insert({
          user_id: userId,
          player_name: String(body.playerName || 'Pilot').slice(0, 100),
          group_tag: String(body.groupTag || 'PPO Iloilo').slice(0, 80),
          date_mmddyyyy: parts.dateMmDdYyyy,
          season_key: parts.seasonKey,
          distance_meters: distanceMeters,
          stars_collected: starsCollected,
          distance_points: distancePoints,
          star_points: starPoints,
          total_score: totalScore,
          ending_condition: endingCondition,
          damage_cause: String(body.damageCause || 'Clean Grass Landing').slice(0, 120),
          sabotage_orb_hit: Boolean(body.sabotageOrbHit),
          debuff_applied: body.debuffApplied || null,
        });

        if (insErr) {
          if (isMissingRelationError(insErr)) {
            return res.status(200).json({ success: true, fallbackMock: true });
          }
          return res.status(400).json({ success: false, error: insErr.message });
        }

        // Update plane status & optionally consume protective coating if it saved waterlogging
        const [{ data: pRow }, { data: uRow }] = await Promise.all([
          supabase.from('plane_status_repairs').select('*').eq('user_id', userId).maybeSingle(),
          supabase
            .from('player_upgrades')
            .select('*')
            .eq('user_id', userId)
            .eq('season_key', parts.seasonKey)
            .maybeSingle(),
        ]);

        if (body.coatingUsedForWaterlog && uRow && Number(uRow.protective_coating_count || 0) > 0) {
          await supabase
            .from('player_upgrades')
            .update({
              protective_coating_count: Number(uRow.protective_coating_count) - 1,
              updated_at: new Date().toISOString(),
            })
            .eq('user_id', userId)
            .eq('season_key', parts.seasonKey);
        }

        const isUpgradedCustom =
          pRow?.active_plane_mode === 'custom' && Number(uRow?.material_tier || 0) > 0;
        await supabase.from('plane_status_repairs').upsert(
          {
            user_id: userId,
            active_plane_mode: isUpgradedCustom ? 'custom' : 'free_fold',
            condition: isUpgradedCustom ? endingCondition : 'intact',
            last_damage_cause: String(body.damageCause || 'Clean Grass Landing').slice(0, 120),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        );

        return res.status(200).json({ success: true });
      }

      if (action === 'plane_repair_mode') {
        const resolution = String(body.resolution || '');
        const [{ data: pRow }, { data: uRow }, { data: myScores }] = await Promise.all([
          supabase.from('plane_status_repairs').select('*').eq('user_id', userId).maybeSingle(),
          supabase
            .from('player_upgrades')
            .select('*')
            .eq('user_id', userId)
            .eq('season_key', parts.seasonKey)
            .maybeSingle(),
          supabase
            .from('daily_scores')
            .select('total_score')
            .eq('user_id', userId)
            .eq('season_key', parts.seasonKey),
        ]);

        const matTier = Number(uRow?.material_tier || 0) as PaperMaterialTier;
        const curMode = pRow?.active_plane_mode === 'custom' ? 'custom' : 'free_fold';
        const curCond = (pRow?.condition || 'intact') as PlaneDamageCondition;

        if (resolution === 'switch_free_fold') {
          await supabase.from('plane_status_repairs').upsert(
            {
              user_id: userId,
              active_plane_mode: 'free_fold',
              condition: curCond,
              last_damage_cause: pRow?.last_damage_cause || 'Switched to Base Free Fold',
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' }
          );
          return res.status(200).json({ success: true, costPaid: 0 });
        }

        if (resolution === 'equip_custom') {
          if (matTier === 0) {
            return res.status(400).json({ success: false, error: 'Upgrade Paper Material first.' });
          }
          await supabase.from('plane_status_repairs').upsert(
            {
              user_id: userId,
              active_plane_mode: 'custom',
              condition: curCond,
              last_damage_cause: pRow?.last_damage_cause || 'Custom Fold Equipped',
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' }
          );
          return res.status(200).json({ success: true, costPaid: 0 });
        }

        if (resolution === 'repair_now') {
          const cost = computeRepairCost(curCond, matTier, curMode);
          const earned = (myScores || []).reduce((s: number, r: any) => s + Number(r.total_score || 0), 0);
          const spent = Number(uRow?.spent_points || 0);
          if (earned - spent < cost) {
            return res.status(400).json({ success: false, error: `Need ${cost} pts to repair.` });
          }
          await supabase.from('player_upgrades').upsert(
            {
              user_id: userId,
              season_key: parts.seasonKey,
              material_tier: matTier,
              wider_wingspan: Boolean(uRow?.wider_wingspan),
              stronger_arm: Boolean(uRow?.stronger_arm),
              tail_fin: Boolean(uRow?.tail_fin),
              thermal_detector: Boolean(uRow?.thermal_detector),
              protective_coating_count: Number(uRow?.protective_coating_count || 0),
              spent_points: spent + cost,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id,season_key' }
          );
          await supabase.from('plane_status_repairs').upsert(
            {
              user_id: userId,
              active_plane_mode: curMode,
              condition: 'intact',
              last_damage_cause: 'Freshly Repaired & Pressed',
              total_repairs_paid: Number(pRow?.total_repairs_paid || 0) + cost,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' }
          );
          return res.status(200).json({ success: true, costPaid: cost });
        }

        return res.status(200).json({ success: true, costPaid: 0 });
      }

      if (action === 'buy_upgrade') {
        const upgradeId = String(body.upgradeId || '') as GliderUpgradeId;
        const [{ data: uRow }, { data: myScores }] = await Promise.all([
          supabase
            .from('player_upgrades')
            .select('*')
            .eq('user_id', userId)
            .eq('season_key', parts.seasonKey)
            .maybeSingle(),
          supabase
            .from('daily_scores')
            .select('total_score')
            .eq('user_id', userId)
            .eq('season_key', parts.seasonKey),
        ]);

        const earned = (myScores || []).reduce((s: number, r: any) => s + Number(r.total_score || 0), 0);
        const spent = Number(uRow?.spent_points || 0);
        const balance = earned - spent;
        const curTier = Number(uRow?.material_tier || 0) as PaperMaterialTier;

        let cost = 0;
        let nextTier = curTier;
        if (upgradeId === 'paper_material') {
          if (curTier >= 3) {
            return res.status(400).json({ success: false, error: 'Already max paper tier.' });
          }
          nextTier = (curTier + 1) as PaperMaterialTier;
          cost = PAPER_MATERIALS[nextTier].cost;
        } else {
          const item = GLIDER_UPGRADE_CATALOG.find((u) => u.id === upgradeId);
          if (!item) return res.status(400).json({ success: false, error: 'Invalid upgrade.' });
          cost = item.cost;
        }

        if (balance < cost) {
          return res.status(400).json({ success: false, error: 'Insufficient seasonal points.' });
        }

        await supabase.from('player_upgrades').upsert(
          {
            user_id: userId,
            season_key: parts.seasonKey,
            material_tier: nextTier,
            wider_wingspan: Boolean(uRow?.wider_wingspan) || upgradeId === 'wider_wingspan',
            stronger_arm: Boolean(uRow?.stronger_arm) || upgradeId === 'stronger_arm',
            tail_fin: Boolean(uRow?.tail_fin) || upgradeId === 'tail_fin',
            thermal_detector: Boolean(uRow?.thermal_detector) || upgradeId === 'thermal_detector',
            protective_coating_count:
              Number(uRow?.protective_coating_count || 0) +
              (upgradeId === 'protective_coating' ? 1 : 0),
            spent_points: spent + cost,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,season_key' }
        );

        if (upgradeId === 'paper_material') {
          await supabase.from('plane_status_repairs').upsert(
            {
              user_id: userId,
              active_plane_mode: 'custom',
              condition: 'intact',
              last_damage_cause: `Folded ${PAPER_MATERIALS[nextTier].name}`,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' }
          );
        }

        return res.status(200).json({ success: true });
      }

      if (action === 'apply_sabotage') {
        const targetUserId = String(body.targetUserId || '');
        const targetName = String(body.targetName || 'Top 5 Pilot').slice(0, 100);
        const debuffType = String(body.debuffType || 'soggy_paper') as GliderSabotageDebuffType;

        const { data: targetUpg } = await supabase
          .from('player_upgrades')
          .select('*')
          .eq('user_id', targetUserId)
          .eq('season_key', parts.seasonKey)
          .maybeSingle();

        let blockedByShield = false;
        if (targetUpg && Number(targetUpg.protective_coating_count || 0) > 0) {
          blockedByShield = true;
          await supabase
            .from('player_upgrades')
            .update({
              protective_coating_count: Number(targetUpg.protective_coating_count) - 1,
              updated_at: new Date().toISOString(),
            })
            .eq('user_id', targetUserId)
            .eq('season_key', parts.seasonKey);
        }

        const { error: sabErr } = await supabase.from('active_sabotages').insert({
          attacker_user_id: userId,
          attacker_name: String(body.attackerName || 'Pilot').slice(0, 100),
          target_user_id: targetUserId,
          target_name: targetName,
          debuff_type: debuffType,
          target_date_mmddyyyy: parts.tomorrowMmDdYyyy,
          blocked_by_shield: blockedByShield,
        });

        if (sabErr) {
          if (isMissingRelationError(sabErr)) {
            return res.status(200).json({ success: true, fallbackMock: true });
          }
          return res.status(400).json({
            success: false,
            error: `${targetName} already has 1 active sabotage for tomorrow (${parts.tomorrowMmDdYyyy}).`,
          });
        }
        return res.status(200).json({ success: true, blockedByShield });
      }

      return res.status(400).json({ success: false, error: 'Unsupported action.' });
    } catch (err: any) {
      if (isMissingRelationError(err)) {
        return res.status(200).json({ success: true, fallbackMock: true });
      }
      return res.status(500).json({ success: false, error: err?.message || 'Glider POST failed.' });
    }
  }

  return res.status(405).json({ success: false, error: 'Method not allowed.' });
}
