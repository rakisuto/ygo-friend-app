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
    return [p.id, { count, done: spinsPerPlayer > 0 && count >= spinsPerPlayer && !pending }];
  }));
}

/** currentId の次の、まだ終わっていない人(最後まで行ったら先頭に戻って探す)。全員終わっていれば undefined */
export function nextTurn(ordered: Player[], progress: Record<string, TurnProgress>, currentId?: string): string | undefined {
  const from = ordered.findIndex(p => p.id === currentId) + 1;
  return [...ordered.slice(from), ...ordered.slice(0, from)].find(p => !progress[p.id]?.done)?.id;
}

/** 順番・回数・回を変えたあとに回す人。途中の人がいればその人のまま、いなければ順番の最初の、終わっていない人 */
export function startTurn(ordered: Player[], progress: Record<string, TurnProgress>, currentId?: string): string | undefined {
  const current = currentId ? progress[currentId] : undefined;
  if (current && current.count > 0 && !current.done) return currentId;
  return nextTurn(ordered, progress) ?? currentId;
}
