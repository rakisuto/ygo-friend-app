// 縛りルール・ルーレットの KV 読み書き(サーバー専用)
import { kv } from '@/lib/kv';
import type { Season } from '@/app/tournament/types';
import type { RouletteTournament } from '@/lib/tournament/registry';
import type { Member, PublicDraw, PublicRoulette, RestrictionRule, RuleProposal, TournamentRoulette } from './types';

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

export async function getProposals(): Promise<RuleProposal[]> {
  return (await kv.get<RuleProposal[]>(PROPOSALS_KEY)) ?? [];
}

export async function saveProposals(proposals: RuleProposal[]): Promise<void> {
  await kv.set(PROPOSALS_KEY, proposals);
}

export function emptyRoulette(tournamentId: string): TournamentRoulette {
  return {
    tournamentId,
    settings: {
      ruleIds: [],
      targetPlayerIds: [],
      rulesPerPlayer: 2,
      allowCrossPlayerDuplicate: false,
      excludePrevious: 'off',
    },
    draws: [],
    version: 0,
    updatedAt: new Date().toISOString(),
  };
}

export async function getRoulette(tournamentId: string): Promise<TournamentRoulette> {
  return (await kv.get<TournamentRoulette>(rouletteKey(tournamentId))) ?? emptyRoulette(tournamentId);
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

/** 公開用に変換する(まだ発表していない人の結果は外す) */
export function toPublicRoulette(roulette: TournamentRoulette): PublicRoulette {
  return {
    tournamentId: roulette.tournamentId,
    updatedAt: roulette.updatedAt,
    draws: roulette.draws.map((d): PublicDraw => {
      const { settingsSnapshot: _settings, assignments, ...rest } = d;
      void _settings;
      return {
        ...rest,
        assignments: assignments.slice(0, d.revealedCount),
        totalCount: assignments.length,
        pendingPlayerNames: assignments.slice(d.revealedCount).map(a => a.playerName),
      };
    }),
  };
}

export const ROULETTE_LOCK = (tournamentId: string) => `roulette:${tournamentId}`;
export const RULES_LOCK = 'restriction:rules';
export const MEMBERS_LOCK = 'restriction:members';
export const PROPOSALS_LOCK = 'restriction:proposals';
