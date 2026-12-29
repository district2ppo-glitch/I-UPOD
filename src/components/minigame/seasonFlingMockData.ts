import type {
  ActiveSabotageRecord,
  GroupLeaderboardEntry,
  HallOfFameEntry,
  PlayerLeaderboardEntry,
} from './seasonFlingTypes';
import { createSeededRng } from './seasonFlingMapGen';

interface MockPlayerSeed {
  id: string;
  name: string;
  groupTag: string;
  skill: number; // 0.5..1.0
  hasShield?: boolean;
}

const ILOILO_MOCK_ROSTER: MockPlayerSeed[] = [
  { id: 'mock_p01', name: 'Marisol Villanueva', groupTag: 'Leganes', skill: 0.98, hasShield: true },
  { id: 'mock_p02', name: 'Carlo Mendoza', groupTag: 'Pavia', skill: 0.96 },
  { id: 'mock_p03', name: 'Grace Anne Soriano', groupTag: 'Santa Barbara', skill: 0.95 },
  { id: 'mock_p04', name: 'Ramoncito Delgado', groupTag: 'Pototan', skill: 0.93 },
  { id: 'mock_p05', name: 'Kristine Joy Espinosa', groupTag: 'Oton', skill: 0.92, hasShield: true },
  { id: 'mock_p06', name: 'Alvin Jay Bautista', groupTag: 'Passi City', skill: 0.9 },
  { id: 'mock_p07', name: 'Lorraine Mae Panganiban', groupTag: 'Dumangas', skill: 0.89 },
  { id: 'mock_p08', name: 'Dennis Paul Alcantara', groupTag: 'Janiuay', skill: 0.88 },
  { id: 'mock_p09', name: 'Shiela Marie Castillon', groupTag: 'Cabatuan', skill: 0.87 },
  { id: 'mock_p10', name: 'Mark Anthony Labiste', groupTag: 'Barotac Nuevo', skill: 0.86 },
  { id: 'mock_p11', name: 'Analiza Gumban', groupTag: 'Miagao', skill: 0.85 },
  { id: 'mock_p12', name: 'Jerome Patrick Sotto', groupTag: 'Tigbauan', skill: 0.84 },
  { id: 'mock_p13', name: 'Clarissa Mae Palma', groupTag: 'Guimbal', skill: 0.83 },
  { id: 'mock_p14', name: 'Noel Christian Ledesma', groupTag: 'Zarraga', skill: 0.82 },
  { id: 'mock_p15', name: 'Evelyn Rose Tolentino', groupTag: 'New Lucena', skill: 0.81 },
  { id: 'mock_p16', name: 'Hector Miguel Jalandoni', groupTag: 'Calinog', skill: 0.8 },
  { id: 'mock_p17', name: 'Jocelyn Faye Araneta', groupTag: 'Lambunao', skill: 0.79 },
  { id: 'mock_p18', name: 'Ryan Dave Locsin', groupTag: 'Estancia', skill: 0.78 },
  { id: 'mock_p19', name: 'Ma. Teresa Defensor', groupTag: 'Sara', skill: 0.77 },
  { id: 'mock_p20', name: 'Patrick Louie Tupas', groupTag: 'Ajuy', skill: 0.76 },
  { id: 'mock_p21', name: 'Rhea Camille Garin', groupTag: 'Concepcion', skill: 0.75 },
  { id: 'mock_p22', name: 'Kenneth Carl Biron', groupTag: 'Barotac Viejo', skill: 0.74 },
  { id: 'mock_p23', name: 'Mylene Grace Gorriceta', groupTag: 'Banate', skill: 0.73 },
  { id: 'mock_p24', name: 'Bryan Joseph Nava', groupTag: 'Anilao', skill: 0.72 },
  { id: 'mock_p25', name: 'Cherryl Ann Suplico', groupTag: 'Dingle', skill: 0.71 },
  { id: 'mock_p26', name: 'Arnelito Palmares', groupTag: 'Dueñas', skill: 0.7 },
  { id: 'mock_p27', name: 'Divine Grace Parcon', groupTag: 'San Enrique', skill: 0.69 },
  { id: 'mock_p28', name: 'Ferdinand Cruzado', groupTag: 'Badiangan', skill: 0.68 },
  { id: 'mock_p29', name: 'Glenda Mae Peñafiel', groupTag: 'Bingawan', skill: 0.67 },
  { id: 'mock_p30', name: 'Rodolfo Jr. Cabalfin', groupTag: 'Mina', skill: 0.66 },
  { id: 'mock_p31', name: 'Jennelyn Faith Tajanlangit', groupTag: 'Maasin', skill: 0.65 },
  { id: 'mock_p32', name: 'Christian Rey Alminaza', groupTag: 'Alimodian', skill: 0.64 },
  { id: 'mock_p33', name: 'Katrina Mae Cabanas', groupTag: 'Leon', skill: 0.63 },
  { id: 'mock_p34', name: 'Dante Luis Espeleta', groupTag: 'San Miguel', skill: 0.62 },
  { id: 'mock_p35', name: 'April Joy Sumagaysay', groupTag: 'Tubungan', skill: 0.61 },
  { id: 'mock_p36', name: 'Rommel Kent Espinosa', groupTag: 'Igbaras', skill: 0.6 },
  { id: 'mock_p37', name: 'Maricris Dawn Geonanga', groupTag: 'San Joaquin', skill: 0.59 },
  { id: 'mock_p38', name: 'Vince Edward Villareal', groupTag: 'Carles', skill: 0.58 },
  { id: 'mock_p39', name: 'Tricia Mae Baldevieso', groupTag: 'Balasan', skill: 0.57 },
  { id: 'mock_p40', name: 'Jayson Rey Celestial', groupTag: 'Batad', skill: 0.56 },
  { id: 'mock_p41', name: 'Karen Rose Demafelis', groupTag: 'Lemery', skill: 0.55 },
  { id: 'mock_p42', name: 'Wilfredo Jr. Pama', groupTag: 'San Dionisio', skill: 0.54 },
  { id: 'mock_p43', name: 'Liza Marie Alonsagay', groupTag: 'San Rafael', skill: 0.53 },
  { id: 'mock_p44', name: 'Marco Paulo Soliva', groupTag: 'PPO Iloilo', skill: 0.85 },
];

export function buildMockLeaderboard(
  seasonKey: string,
  todayMmDdYyyy: string,
  tomorrowSabotages: ActiveSabotageRecord[]
): PlayerLeaderboardEntry[] {
  const rng = createSeededRng(`season_fling_mock_lb|${seasonKey}`);
  const dayOfMonth = Math.max(1, Number(todayMmDdYyyy.split('/')[1]) || 15);
  const sabotagedTargetIds = new Set(
    tomorrowSabotages.filter((s) => !s.blockedByShield).map((s) => s.targetUserId)
  );

  const entries: PlayerLeaderboardEntry[] = ILOILO_MOCK_ROSTER.map((p) => {
    const daysPlayed = Math.max(1, Math.min(dayOfMonth, Math.round(dayOfMonth * (0.55 + p.skill * 0.42))));
    const avgDaily = Math.round(135 + p.skill * 155 + (rng() - 0.5) * 28);
    const monthlyPoints = Math.max(80, daysPlayed * avgDaily);
    const playedToday = rng() < 0.78;
    const todayScore = playedToday ? Math.round(120 + p.skill * 175 + (rng() - 0.5) * 45) : null;
    const bestDistancePx = Math.max(2, Math.round((1 - p.skill) * 44 + rng() * 14));

    return {
      userId: p.id,
      playerName: p.name,
      groupTag: p.groupTag,
      monthlyPoints,
      todayScore,
      daysPlayed,
      bestDistancePx,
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

export function buildGroupLeaderboard(
  players: PlayerLeaderboardEntry[]
): GroupLeaderboardEntry[] {
  const map = new Map<string, { totalPoints: number; playerCount: number }>();
  for (const p of players) {
    const tag = (p.groupTag || 'Unassigned').trim();
    const cur = map.get(tag) || { totalPoints: 0, playerCount: 0 };
    cur.totalPoints += p.monthlyPoints;
    cur.playerCount += 1;
    map.set(tag, cur);
  }
  const rows: GroupLeaderboardEntry[] = Array.from(map.entries())
    .map(([groupTag, v]) => ({
      groupTag,
      totalPoints: v.totalPoints,
      playerCount: v.playerCount,
      avgPoints: Math.round(v.totalPoints / Math.max(1, v.playerCount)),
      rank: 0,
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints);

  rows.forEach((r, idx) => {
    r.rank = idx + 1;
  });
  return rows;
}

export const INITIAL_MOCK_HALL_OF_FAME: HallOfFameEntry[] = [
  {
    id: 'hof_2026_11',
    seasonKey: '2026-11',
    seasonLabel: 'November 2026',
    seasonEndDateMmDdYyyy: '11/30/2026',
    topPlayerUserId: 'mock_p02',
    topPlayerName: 'Carlo Mendoza',
    topPlayerGroup: 'Pavia',
    topPlayerPoints: 7420,
    topGroupTag: 'Pavia',
    topGroupPoints: 7420,
    archivedAt: '2026-11-30T14:00:05.000Z',
  },
  {
    id: 'hof_2026_10',
    seasonKey: '2026-10',
    seasonLabel: 'October 2026',
    seasonEndDateMmDdYyyy: '10/31/2026',
    topPlayerUserId: 'mock_p01',
    topPlayerName: 'Marisol Villanueva',
    topPlayerGroup: 'Leganes',
    topPlayerPoints: 7895,
    topGroupTag: 'Leganes',
    topGroupPoints: 7895,
    archivedAt: '2026-10-31T14:00:04.000Z',
  },
  {
    id: 'hof_2026_09',
    seasonKey: '2026-09',
    seasonLabel: 'September 2026',
    seasonEndDateMmDdYyyy: '09/30/2026',
    topPlayerUserId: 'mock_p03',
    topPlayerName: 'Grace Anne Soriano',
    topPlayerGroup: 'Santa Barbara',
    topPlayerPoints: 7110,
    topGroupTag: 'Santa Barbara',
    topGroupPoints: 7110,
    archivedAt: '2026-09-30T14:00:02.000Z',
  },
];
