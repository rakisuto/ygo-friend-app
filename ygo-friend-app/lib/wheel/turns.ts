// ルーレットで回す順番と、次の人への自動の切り替え(サーバー・画面の両方で使う)
import { spunCount } from '@/lib/roulette/draws';
import { isFollowUpPending } from '@/lib/roulette/followup';
import type { Draw } from '@/lib/roulette/types';

/** 1人が回す回数の初期値と上限。0 なら自動では次の人に進めない */
export const DEFAULT_SPINS_PER_PLAYER = 1;
export const MAX_SPINS_PER_PLAYER = 10;

type Player = { id: string; name: string };

export interface TurnProgress {
  /** この回にルーレットで付いた縛りの数 */
  count: number;
  /** 決めた回数を回し、続けて行う抽選も終わったか */
  done: boolean;
  /** 続けて行う抽選が残っているか */
  pending: boolean;
}

/** 決めた順番に並べる(順番に入っていない人は、大会の並びのまま後ろに付ける) */
export function orderPlayers<T extends { id: string }>(players: T[], order: string[] = []): T[] {
  const first = order.flatMap(id => players.find(p => p.id === id) ?? []);
  return [...first, ...players.filter(p => !order.includes(p.id))];
}

/** その回で、それぞれが何回終わったか(ルーレットの結果だけを数える) */
export function turnProgress(draws: Draw[], sessionId: string | undefined, players: Player[], spinsPerPlayer: number): Record<string, TurnProgress> {
  const draw = sessionId ? draws.find(d => d.sessionId === sessionId) : undefined;
  return Object.fromEntries(players.map(p => {
    const a = draw?.assignments.find(x => x.playerId === p.id) ?? draw?.assignments.find(x => x.playerName === p.name);
    const count = spunCount(a);
    const pending = Boolean(a?.ruleIds.some(id => isFollowUpPending(draw!.ruleSnapshots[id], a, id)));
    return [p.id, { count, done: spinsPerPlayer > 0 && count >= spinsPerPlayer && !pending, pending }];
  }));
}

/** currentId の次の、まだ終わっていない人(最後まで行ったら先頭に戻って探す)。全員終わっていれば undefined */
function nextTurn(ordered: Player[], progress: Record<string, TurnProgress>, currentId?: string): string | undefined {
  const from = ordered.findIndex(p => p.id === currentId) + 1;
  return [...ordered.slice(from), ...ordered.slice(0, from)].find(p => !progress[p.id]?.done)?.id;
}

/**
 * 1個ずつ交代し、最後の人まで行ったら折り返すときの、次の人。
 * 回した回数がいちばん少ない人たちの中から、奇数周目は順番どおり、偶数周目は逆の順番で選ぶ
 */
function nextSnakeTurn(ordered: Player[], progress: Record<string, TurnProgress>, spinsPerPlayer: number): string | undefined {
  const rest = ordered.filter(p => (progress[p.id]?.count ?? 0) < spinsPerPlayer);
  // 全員が回し終わっていれば、続けて行う抽選が残っている人
  if (rest.length === 0) return ordered.find(p => !progress[p.id]?.done)?.id;
  const round = Math.min(...rest.map(p => progress[p.id]?.count ?? 0));
  const inRound = rest.filter(p => (progress[p.id]?.count ?? 0) === round);
  return (round % 2 === 0 ? inRound[0] : inRound[inRound.length - 1]).id;
}

export interface TurnRule {
  spinsPerPlayer: number;
  snakeOrder: boolean;
}

/** currentId が1回分を終えたあとに回す人。まだ交代しないなら undefined */
export function turnAfter(ordered: Player[], progress: Record<string, TurnProgress>, rule: TurnRule, currentId: string): string | undefined {
  if (rule.snakeOrder) return progress[currentId]?.pending ? undefined : nextSnakeTurn(ordered, progress, rule.spinsPerPlayer);
  return progress[currentId]?.done ? nextTurn(ordered, progress, currentId) : undefined;
}

/** 順番の最初から見て、次に回す人。全員終わっていれば undefined */
export function firstTurn(ordered: Player[], progress: Record<string, TurnProgress>, rule: TurnRule): string | undefined {
  return rule.snakeOrder ? nextSnakeTurn(ordered, progress, rule.spinsPerPlayer) : nextTurn(ordered, progress);
}

/** 順番・回数・回を変えたあとに回す人。途中の人がいればその人のまま、いなければ順番の最初の、終わっていない人 */
export function startTurn(ordered: Player[], progress: Record<string, TurnProgress>, rule: TurnRule, currentId?: string): string | undefined {
  const current = currentId ? progress[currentId] : undefined;
  if (current && (rule.snakeOrder ? current.pending : current.count > 0 && !current.done)) return currentId;
  return firstTurn(ordered, progress, rule) ?? currentId;
}
