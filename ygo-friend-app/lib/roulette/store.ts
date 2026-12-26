// 縛りルール・ルーレットの KV 読み書き(サーバー専用)
import { kv } from '@/lib/kv';
import type { Season } from '@/app/tournament/types';
import type { RouletteTournament } from '@/lib/tournament/registry';
import type { Assignment, FollowUpResult, LegacyRuleProposal, Member, PublicDraw, PublicRoulette, RestrictionRule, TournamentRoulette } from './types';

export const RULES_KEY = 'restriction:rules';
const MEMBERS_KEY = 'restriction:members';
const PROPOSALS_KEY = 'restriction:proposals';
const rouletteKey = (tournamentId: string) => `tournament:${tournamentId}:roulette`;
const lockKey = (name: string) => `lock:${name}`;

export class LockError extends Error {
  constructor() {
    super('ほかの操作の処理中です。少し待ってからもう一度お試しください');
  }
}

/** 同じデータへの同時更新(読み込み→書き込みの間の割り込み)を防ぐ簡易ロック */
export async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const key = lockKey(name);
  const token = `${Date.now()}-${Math.random()}`;
  let acquired = false;
  for (let i = 0; i < 10 && !acquired; i++) {
    acquired = await kv.setIfAbsent(key, token, 5000);
    if (!acquired) await new Promise(r => setTimeout(r, 200));
  }
  if (!acquired) throw new LockError();
  try {
    return await fn();
  } finally {
    await kv.del(key).catch(() => {});
  }
}

export async function getRules(): Promise<RestrictionRule[]> {
  return (await kv.get<RestrictionRule[]>(RULES_KEY)) ?? [];
}

export async function saveRules(rules: RestrictionRule[]): Promise<void> {
  await kv.set(RULES_KEY, rules);
}

export async function getMembers(): Promise<Member[]> {
  return (await kv.get<Member[]>(MEMBERS_KEY)) ?? [];
}

export async function saveMembers(members: Member[]): Promise<void> {
  await kv.set(MEMBERS_KEY, members);
}

/** 以前の提出データ(移行でだけ使う) */
export async function getLegacyProposals(): Promise<LegacyRuleProposal[]> {
  return (await kv.get<LegacyRuleProposal[]>(PROPOSALS_KEY)) ?? [];
}

export function emptyRoulette(tournamentId: string): TournamentRoulette {
  return {
    tournamentId,
    draws: [],
    version: 0,
    updatedAt: new Date().toISOString(),
  };
}

export async function getRoulette(tournamentId: string): Promise<TournamentRoulette> {
  const stored = await kv.get<TournamentRoulette>(rouletteKey(tournamentId));
  if (!stored) return emptyRoulette(tournamentId);
  // 以前の一括抽選の結果は使わない(次に保存したときにデータからも消える)
  return {
    ...stored,
    draws: stored.draws.filter(d => d.source === 'wheel').map(d => ({ ...d, assignments: d.assignments.map(withResultLists) })),
  };
}

/** 続けて行った抽選の結果は、以前は縛り1つにつき1件だけだったので、配列にそろえる */
function withResultLists(a: Assignment): Assignment {
  if (!a.followUps) return a;
  const entries = Object.entries(a.followUps as Record<string, FollowUpResult | FollowUpResult[]>);
  return { ...a, followUps: Object.fromEntries(entries.map(([id, r]) => [id, Array.isArray(r) ? r : [r]])) };
}

/** version を1つ進めて保存する(ロックの中で呼ぶこと) */
export async function saveRoulette(roulette: TournamentRoulette): Promise<TournamentRoulette> {
  const next = { ...roulette, version: roulette.version + 1, updatedAt: new Date().toISOString() };
  await kv.set(rouletteKey(roulette.tournamentId), next);
  return next;
}

export async function getSeason(tournament: RouletteTournament): Promise<Season | null> {
  return kv.get<Season>(tournament.seasonKey);
}

/** 管理画面で付けた大会名(まだ大会を作っていないときや、読み込めないときは仮の名前) */
export async function getTournamentName(tournament: RouletteTournament): Promise<string> {
  const season = await getSeason(tournament).catch(() => null);
  return season?.name.trim() || tournament.label;
}

/** 公開用に変換する(通知の控えは出さない) */
export function toPublicRoulette({ tournamentId, updatedAt, draws }: TournamentRoulette): PublicRoulette {
  return { tournamentId, updatedAt, draws: draws.map(({ notified: _notified, ...rest }): PublicDraw => rest) };
}

export const ROULETTE_LOCK = (tournamentId: string) => `roulette:${tournamentId}`;
export const RULES_LOCK = 'restriction:rules';
export const MEMBERS_LOCK = 'restriction:members';
