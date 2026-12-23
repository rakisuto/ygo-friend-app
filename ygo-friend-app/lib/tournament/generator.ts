import { v4 as uuidv4 } from 'uuid';
import type { Player, Match, Session, Season, TeamKey } from '@/app/tournament/types';

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ラテン方陣を生成する。square[player][session] = 先攻回数(0〜n-1)
// 各プレイヤーが各セッションで異なる先攻回数を持ち、
// 全セッションの合計が均等になることを保証する。
function makeLatinSquare(n: number): number[][] {
  const base: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i + j) % n)
  );
  const rows = shuffle(Array.from({ length: n }, (_, i) => i));
  const cols = shuffle(Array.from({ length: n }, (_, i) => i));
  return rows.map(r => cols.map(c => base[r][c]));
}

// 先攻回数が多いプレイヤーが先攻になるようにペアを組む
function makeMatches(players: Player[], counts: number[]): Match[] {
  const matches: Match[] = [];
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const iFirst = counts[i] > counts[j];
      matches.push({
        matchNumber: 0,
        firstPlayerId: iFirst ? players[i].id : players[j].id,
        firstPlayerDeck: null,
        secondPlayerId: iFirst ? players[j].id : players[i].id,
        secondPlayerDeck: null,
        winnerId: null,
      });
    }
  }
  return shuffle(matches).map((m, i) => ({ ...m, matchNumber: i + 1 }));
}

export function generateSeason(
  playerNames: string[],
  dates: string[],
  seasonName: string
): Season {
  const players: Player[] = playerNames.map(name => ({ id: uuidv4(), name }));
  const square = makeLatinSquare(players.length);

  const sessions: Session[] = dates.map((date, si) => {
    const counts = players.map((_, pi) => square[pi][si]);
    const firstPlayerCounts: Record<string, number> = {};
    players.forEach((p, i) => { firstPlayerCounts[p.id] = counts[i]; });

    return {
      id: `session-${si + 1}`,
      date,
      label: `第${si + 1}回`,
      firstPlayerCounts,
      matches: makeMatches(players, counts),
    };
  });

  return {
    id: uuidv4(),
    name: seasonName,
    players,
    sessions,
    createdAt: new Date().toISOString(),
  };
}

/** 対戦する2人の組。チーム戦(チーム分け済み)なら相手チームの人とだけ、それ以外は総当たり */
function matchPairs(players: Player[], teamBattle: boolean): [Player, Player][] {
  const pairs: [Player, Player][] = [];
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      if (teamBattle && players[i].team === players[j].team) continue;
      pairs.push([players[i], players[j]]);
    }
  }
  return pairs;
}

// 先攻/後攻は当日のコイントスで決めるため生成時には割り当てず、「先攻未定」(firstUndecided)にする。
// 先攻は管理画面で試合ごとに選ぶ。
// (firstPlayerId/secondPlayerId は未定の間は便宜上の並びで、画面上は先攻・後攻として扱わない)
function coinTossMatch([a, b]: [Player, Player]): Match {
  return {
    matchNumber: 0,
    firstPlayerId: a.id,
    firstPlayerDeck: null,
    secondPlayerId: b.id,
    secondPlayerDeck: null,
    winnerId: null,
    firstUndecided: true,
    confirmed: false,
  };
}

const renumber = (matches: Match[]) => matches.map((m, i) => ({ ...m, matchNumber: i + 1 }));

// コイントス方式の1回分(先攻未定)を作る。round は 1 始まりの回数。
// 既存シーズンに回を後から追加するときにも使う。
export function generateCoinTossSession(players: Player[], round: number, date: string, teamBattle = false): Session {
  return {
    id: `session-${round}`,
    date,
    label: `第${round}回`,
    matches: renumber(shuffle(matchPairs(players, teamBattle).map(coinTossMatch))),
  };
}

/** 対戦する2人の組を表すキー(先攻・後攻の並びによらない) */
export const pairKey = (m: Pick<Match, 'firstPlayerId' | 'secondPlayerId'>) => [m.firstPlayerId, m.secondPlayerId].sort().join('|');

/** 何か入力されている試合か(先攻の決定・デッキ・勝者のどれか) */
const hasInput = (m: Match) => !m.firstUndecided || Boolean(m.firstPlayerDeck || m.secondPlayerDeck || m.winnerId || m.confirmed);

/**
 * 個人戦/チーム戦の切り替えやチーム分けに合わせて、1回分の対戦カードを組み直す。
 * 入力のある試合は、組み合わせが合わなくなっても消さずに残す。
 */
export function rebuildSessionMatches(session: Session, players: Player[], teamBattle: boolean): Session {
  const fresh = matchPairs(players, teamBattle).map(coinTossMatch);
  const wanted = new Set(fresh.map(pairKey));
  const kept = session.matches.filter(m => wanted.has(pairKey(m)) || hasInput(m));
  const existing = new Set(kept.map(pairKey));
  const missing = fresh.filter(m => !existing.has(pairKey(m)));
  if (kept.length === session.matches.length && missing.length === 0) return session;

  const matches = kept.some(hasInput)
    ? [...kept.sort((a, b) => a.matchNumber - b.matchNumber), ...shuffle(missing)]
    : shuffle(fresh);
  return { ...session, matches: renumber(matches) };
}

export function generateCoinTossSeason(
  playerNames: string[],
  dates: string[],
  seasonName: string
): Season {
  const players: Player[] = playerNames.map(name => ({ id: uuidv4(), name }));

  const sessions: Session[] = dates.map((date, si) => generateCoinTossSession(players, si + 1, date));

  return {
    id: uuidv4(),
    name: seasonName,
    players,
    sessions,
    createdAt: new Date().toISOString(),
  };
}

// チーム同士(A vs B)の総当たりのみを組む。先攻/後攻はコイントスで決めるため生成時には割り当てない。
function makeTeamMatches(teamA: Player[], teamB: Player[]): Match[] {
  const matches: Match[] = [];
  for (const a of teamA) {
    for (const b of teamB) {
      matches.push({
        matchNumber: 0,
        firstPlayerId: a.id,
        firstPlayerDeck: null,
        secondPlayerId: b.id,
        secondPlayerDeck: null,
        winnerId: null,
      });
    }
  }
  return shuffle(matches).map((m, i) => ({ ...m, matchNumber: i + 1 }));
}

export function generateTeamSeason(
  playerNames: string[],
  playerTeams: TeamKey[],
  dates: string[],
  seasonName: string
): Season {
  const players: Player[] = playerNames.map((name, i) => ({ id: uuidv4(), name, team: playerTeams[i] }));
  const teamA = players.filter(p => p.team === 'A');
  const teamB = players.filter(p => p.team === 'B');

  const sessions: Session[] = dates.map((date, si) => ({
    id: `session-${si + 1}`,
    date,
    label: `第${si + 1}回`,
    matches: makeTeamMatches(teamA, teamB),
  }));

  return {
    id: uuidv4(),
    name: seasonName,
    players,
    sessions,
    createdAt: new Date().toISOString(),
  };
}
