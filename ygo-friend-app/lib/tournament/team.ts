// チーム戦の判定・集計・表示用のまとめ(サーバー・画面の両方で使う)
import type { Match, Player, Season, TeamKey } from '@/app/tournament/types';
import { computePointStandings, isConfirmed, matchPoints, type PointRow } from './points';
import { rebuildSessionMatches } from './generator';

export const TEAM_KEYS: TeamKey[] = ['A', 'B'];
export const TEAM_NAME_MAX = 20;

/** チームの色。accent = 暗い背景用 / solid = 明るい背景用 */
export const TEAM_COLORS: Record<TeamKey, { accent: string; solid: string; light: string; border: string }> = {
  A: { accent: '#60a5fa', solid: '#1d4ed8', light: '#eff6ff', border: '#93c5fd' },
  B: { accent: '#f87171', solid: '#b91c1c', light: '#fef2f2', border: '#fca5a5' },
};

/** チームの判定・表示に必要な部分だけ(ルーレットの公開データなどでも使えるように) */
export interface TeamSource {
  mode?: Season['mode'];
  teamNames?: Season['teamNames'];
  players: Pick<Player, 'id' | 'name' | 'team'>[];
}

export function teamLabel(source: Pick<TeamSource, 'teamNames'>, team: TeamKey): string {
  return source.teamNames?.[team]?.trim() || `チーム${team}`;
}

/** チーム戦で、全員のチームが決まっているか(どちらのチームにも1人以上いる) */
export function isTeamBattle(source: TeamSource): boolean {
  return source.mode === 'team'
    && source.players.every(p => p.team)
    && TEAM_KEYS.every(k => source.players.some(p => p.team === k));
}

/**
 * 個人戦/チーム戦とチーム分けに合わせて、全部の回の対戦カードを組み直す。
 * チーム戦でまだチームが決まっていない間は、いまの対戦カードのままにする。
 */
export function rebuildMatches(season: Season): Season {
  const team = isTeamBattle(season);
  if (season.mode === 'team' && !team) return season;
  return { ...season, sessions: season.sessions.map(s => rebuildSessionMatches(s, season.players, team)) };
}

/** 同じチーム同士の試合か(チーム分けの前に行った試合など。チームの点数には入れない) */
export function isSameTeamMatch(season: TeamSource, m: Match): boolean {
  const teamOf = (id: string) => season.players.find(p => p.id === id)?.team;
  return teamOf(m.firstPlayerId) === teamOf(m.secondPlayerId);
}

export interface TeamScore {
  team: TeamKey;
  label: string;
  points: number;
  wins: number;
  losses: number;
  members: PointRow[];
}

export interface TeamStandings {
  /** 点数の高い順(同点なら A → B) */
  teams: TeamScore[];
  /** 回ごとの点数 */
  sessions: { id: string; label: string; points: Record<TeamKey, number>; played: boolean }[];
  /** 点数が上のチーム(同点なら null) */
  leader: TeamKey | null;
}

/**
 * チームごとの点数。メンバーが相手チームとの試合で得た勝ち点(先攻勝利+1/後攻勝利+2)の合計。確定済みの試合だけを数える。
 * チーム戦でない・チームが決まっていないときは null。
 */
export function computeTeamStandings(season: Season): TeamStandings | null {
  if (!isTeamBattle(season)) return null;
  const counted: Season = {
    ...season,
    sessions: season.sessions.map(s => ({ ...s, matches: s.matches.filter(m => isConfirmed(m) && m.winnerId && !isSameTeamMatch(season, m)) })),
  };
  const teamOf = new Map(season.players.map(p => [p.id, p.team!]));
  const rows = computePointStandings(counted);
  const teams = TEAM_KEYS.map((team): TeamScore => {
    const members = rows.filter(r => teamOf.get(r.playerId) === team);
    const sum = (key: 'points' | 'wins' | 'losses') => members.reduce((n, r) => n + r[key], 0);
    return { team, label: teamLabel(season, team), points: sum('points'), wins: sum('wins'), losses: sum('losses'), members };
  }).sort((a, b) => b.points - a.points);
  return {
    teams,
    sessions: counted.sessions.map(s => {
      const points: Record<TeamKey, number> = { A: 0, B: 0 };
      s.matches.forEach(m => {
        const team = teamOf.get(m.winnerId!);
        if (team) points[team] += matchPoints(m);
      });
      return { id: s.id, label: s.label, points, played: s.matches.length > 0 };
    }),
    leader: teams[0].points === teams[1].points ? null : teams[0].team,
  };
}

export interface TeamGroup<T> {
  /** null は、個人戦のとき・どちらのチームにもいない人(メンバーから外れた人など) */
  team: TeamKey | null;
  label: string | null;
  items: T[];
}

/**
 * 人ごとのデータをチーム別にまとめる。個人戦なら見出しなしの1つにまとめて返す。
 * ID が見つからなければ名前で照合する(シーズンの再生成で ID が変わることがあるため)。
 */
export function groupByTeam<T>(source: TeamSource | undefined, items: T[], who: (item: T) => { id?: string; name: string }): TeamGroup<T>[] {
  if (!source || !isTeamBattle(source)) return [{ team: null, label: null, items }];
  const teamOf = (item: T) => {
    const { id, name } = who(item);
    return (source.players.find(p => p.id === id) ?? source.players.find(p => p.name === name))?.team;
  };
  const groups: TeamGroup<T>[] = TEAM_KEYS.map(team => ({ team, label: teamLabel(source, team), items: items.filter(i => teamOf(i) === team) }));
  groups.push({ team: null, label: 'その他', items: items.filter(i => !teamOf(i)) });
  return groups.filter(g => g.items.length > 0);
}
