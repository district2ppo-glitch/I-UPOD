import type {
  GliderGroupLeaderboardEntry,
  GliderHallOfFameEntry,
  GliderLeaderboardEntry,
  GliderSabotageRecord,
} from './paperGliderTypes';
import { createSeededRng } from './paperGliderWorldGen';

interface MockGliderPilot {
  id: string;
  name: string;
  groupTag: string;
  skill: number;
  hasShield?: boolean;
}

const ILOILO_PILOT_ROSTER: MockGliderPilot[] = [
  { id: 'pilot_01', name: 'Marisol Villanueva', groupTag: 'Leganes', skill: 0.98, hasShield: true },
  { id: 'pilot_02', name: 'Carlo Mendoza', groupTag: 'Pavia', skill: 0.96 },
  { id: 'pilot_03', name: 'Grace Anne Soriano', groupTag: 'Santa Barbara', skill: 0.95 },
  { id: 'pilot_04', name: 'Ramoncito Delgado', groupTag: 'Pototan', skill: 0.93 },
  { id: 'pilot_05', name: 'Kristine Joy Espinosa', groupTag: 'Oton', skill: 0.92, hasShield: true },
  { id: 'pilot_06', name: 'Alvin Jay Bautista', groupTag: 'Passi City', skill: 0.9 },
  { id: 'pilot_07', name: 'Lorraine Mae Panganiban', groupTag: 'Dumangas', skill: 0.89 },
  { id: 'pilot_08', name: 'Dennis Paul Alcantara', groupTag: 'Janiuay', skill: 0.88 },
  { id: 'pilot_09', name: 'Shiela Marie Castillon', groupTag: 'Cabatuan', skill: 0.87 },
  { id: 'pilot_10', name: 'Mark Anthony Labiste', groupTag: 'Barotac Nuevo', skill: 0.86 },
  { id: 'pilot_11', name: 'Analiza Gumban', groupTag: 'Miagao', skill: 0.85 },
  { id: 'pilot_12', name: 'Jerome Patrick Sotto', groupTag: 'Tigbauan', skill: 0.84 },
  { id: 'pilot_13', name: 'Clarissa Mae Palma', groupTag: 'Guimbal', skill: 0.83 },
  { id: 'pilot_14', name: 'Noel Christian Ledesma', groupTag: 'Zarraga', skill: 0.82 },
  { id: 'pilot_15', name: 'Evelyn Rose Tolentino', groupTag: 'New Lucena', skill: 0.81 },
  { id: 'pilot_16', name: 'Hector Miguel Jalandoni', groupTag: 'Calinog', skill: 0.8 },
  { id: 'pilot_17', name: 'Jocelyn Faye Araneta', groupTag: 'Lambunao', skill: 0.79 },
  { id: 'pilot_18', name: 'Ryan Dave Locsin', groupTag: 'Estancia', skill: 0.78 },
  { id: 'pilot_19', name: 'Ma. Teresa Defensor', groupTag: 'Sara', skill: 0.77 },
  { id: 'pilot_20', name: 'Patrick Louie Tupas', groupTag: 'Ajuy', skill: 0.76 },
  { id: 'pilot_21', name: 'Rhea Camille Garin', groupTag: 'Concepcion', skill: 0.75 },
  { id: 'pilot_22', name: 'Kenneth Carl Biron', groupTag: 'Barotac Viejo', skill: 0.74 },
  { id: 'pilot_23', name: 'Mylene Grace Gorriceta', groupTag: 'Banate', skill: 0.73 },
  { id: 'pilot_24', name: 'Bryan Joseph Nava', groupTag: 'Anilao', skill: 0.72 },
  { id: 'pilot_25', name: 'Cherryl Ann Suplico', groupTag: 'Dingle', skill: 0.71 },
  { id: 'pilot_26', name: 'Arnelito Palmares', groupTag: 'Dueñas', skill: 0.7 },
  { id: 'pilot_27', name: 'Divine Grace Parcon', groupTag: 'San Enrique', skill: 0.69 },
  { id: 'pilot_28', name: 'Ferdinand Cruzado', groupTag: 'Badiangan', skill: 0.68 },
  { id: 'pilot_29', name: 'Glenda Mae Peñafiel', groupTag: 'Bingawan', skill: 0.67 },
  { id: 'pilot_30', name: 'Rodolfo Jr. Cabalfin', groupTag: 'Mina', skill: 0.66 },
  { id: 'pilot_31', name: 'Jennelyn Faith Tajanlangit', groupTag: 'Maasin', skill: 0.65 },
  { id: 'pilot_32', name: 'Christian Rey Alminaza', groupTag: 'Alimodian', skill: 0.64 },
  { id: 'pilot_33', name: 'Katrina Mae Cabanas', groupTag: 'Leon', skill: 0.63 },
  { id: 'pilot_34', name: 'Dante Luis Espeleta', groupTag: 'San Miguel', skill: 0.62 },
  { id: 'pilot_35', name: 'April Joy Sumagaysay', groupTag: 'Tubungan', skill: 0.61 },
  { id: 'pilot_36', name: 'Rommel Kent Espinosa', groupTag: 'Igbaras', skill: 0.6 },
  { id: 'pilot_37', name: 'Maricris Dawn Geonanga', groupTag: 'San Joaquin', skill: 0.59 },
  { id: 'pilot_38', name: 'Vince Edward Villareal', groupTag: 'Carles', skill: 0.58 },
  { id: 'pilot_39', name: 'Tricia Mae Baldevieso', groupTag: 'Balasan', skill: 0.57 },
  { id: 'pilot_40', name: 'Jayson Rey Celestial', groupTag: 'Batad', skill: 0.56 },
  { id: 'pilot_41', name: 'Karen Rose Demafelis', groupTag: 'Lemery', skill: 0.55 },
  { id: 'pilot_42', name: 'Wilfredo Jr. Pama', groupTag: 'San Dionisio', skill: 0.54 },
  { id: 'pilot_43', name: 'Liza Marie Alonsagay', groupTag: 'San Rafael', skill: 0.53 },
  { id: 'pilot_44', name: 'Marco Paulo Soliva', groupTag: 'PPO Iloilo', skill: 0.85 },
];

export function buildMockGliderLeaderboard(
  seasonKey: string,
  todayMmDdYyyy: string,
  tomorrowSabotages: GliderSabotageRecord[]
): GliderLeaderboardEntry[] {
  const rng = createSeededRng(`paper_glider_mock_lb|${seasonKey}`);
  const dayOfMonth = Math.max(1, Number(todayMmDdYyyy.split('/')[1]) || 15);
  const sabotagedTargetIds = new Set(
    tomorrowSabotages.filter((s) => !s.blockedByShield).map((s) => s.targetUserId)
  );

  const entries: GliderLeaderboardEntry[] = ILOILO_PILOT_ROSTER.map((p) => {
    const daysPlayed = Math.max(
      1,
      Math.min(dayOfMonth, Math.round(dayOfMonth * (0.55 + p.skill * 0.42)))
    );
    const bestDistanceMeters = Math.round(280 + p.skill * 760 + (rng() - 0.5) * 90);
    const avgDailyScore = Math.round(bestDistanceMeters * 0.45 + p.skill * 65 + (rng() - 0.5) * 35);
    const monthlyPoints = Math.max(110, daysPlayed * avgDailyScore);
    const playedToday = rng() < 0.78;
    const todayDistanceMeters = playedToday
      ? Math.max(95, Math.round(bestDistanceMeters * (0.76 + rng() * 0.28)))
      : null;
    const todayScore = todayDistanceMeters
      ? Math.round(todayDistanceMeters * 0.5 + Math.floor(rng() * 4) * 20)
      : null;

    return {
      userId: p.id,
      playerName: p.name,
      groupTag: p.groupTag,
      monthlyPoints,
      bestDistanceMeters,
      todayDistanceMeters,
      todayScore,
      daysPlayed,
      rank: 0,
      hasSabotageTomorrow: sabotagedTargetIds.has(p.id),
      hasShield: p.hasShield,
    };
  });

  entries.sort((a, b) => b.monthlyPoints - a.monthlyPoints);
  entries.forEach((e, idx) => {
    e.rank = idx + 1;
  });
  return entries;
}

export function buildGliderGroupLeaderboard(
  players: GliderLeaderboardEntry[]
): GliderGroupLeaderboardEntry[] {
  const map = new Map<string, { totalPoints: number; playerCount: number; bestDist: number }>();
  for (const p of players) {
    const tag = (p.groupTag || 'Unassigned').trim();
    const cur = map.get(tag) || { totalPoints: 0, playerCount: 0, bestDist: 0 };
    cur.totalPoints += p.monthlyPoints;
    cur.playerCount += 1;
    cur.bestDist = Math.max(cur.bestDist, p.bestDistanceMeters);
    map.set(tag, cur);
  }

  const rows: GliderGroupLeaderboardEntry[] = Array.from(map.entries())
    .map(([groupTag, v]) => ({
      groupTag,
      totalPoints: v.totalPoints,
      avgPoints: Math.round(v.totalPoints / Math.max(1, v.playerCount)),
      bestDistanceMeters: v.bestDist,
      playerCount: v.playerCount,
      rank: 0,
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints);

  rows.forEach((r, idx) => {
    r.rank = idx + 1;
  });
  return rows;
}

export const INITIAL_GLIDER_HALL_OF_FAME: GliderHallOfFameEntry[] = [
  {
    id: 'ghof_2026_11',
    seasonKey: '2026-11',
    seasonLabel: 'November 2026',
    seasonEndDateMmDdYyyy: '11/30/2026',
    topPlayerUserId: 'pilot_02',
    topPlayerName: 'Carlo Mendoza',
    topPlayerGroup: 'Pavia',
    topPlayerPoints: 8940,
    topPlayerBestMeters: 1084,
    topGroupTag: 'Pavia',
    topGroupPoints: 8940,
    archivedAt: '2026-11-30T14:00:05.000Z',
  },
  {
    id: 'ghof_2026_10',
    seasonKey: '2026-10',
    seasonLabel: 'October 2026',
    seasonEndDateMmDdYyyy: '10/31/2026',
    topPlayerUserId: 'pilot_01',
    topPlayerName: 'Marisol Villanueva',
    topPlayerGroup: 'Leganes',
    topPlayerPoints: 9410,
    topPlayerBestMeters: 1142,
    topGroupTag: 'Leganes',
    topGroupPoints: 9410,
    archivedAt: '2026-10-31T14:00:04.000Z',
  },
  {
    id: 'ghof_2026_09',
    seasonKey: '2026-09',
    seasonLabel: 'September 2026',
    seasonEndDateMmDdYyyy: '09/30/2026',
    topPlayerUserId: 'pilot_03',
    topPlayerName: 'Grace Anne Soriano',
    topPlayerGroup: 'Santa Barbara',
    topPlayerPoints: 8320,
    topPlayerBestMeters: 1018,
    topGroupTag: 'Santa Barbara',
    topGroupPoints: 8320,
    archivedAt: '2026-09-30T14:00:02.000Z',
  },
];
