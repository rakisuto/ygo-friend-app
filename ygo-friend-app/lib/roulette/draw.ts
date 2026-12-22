// 縛りルールの抽選ロジック(画面や DB に依存しない関数だけを置く)
import type { Assignment, Draw, ExcludePrevious, RouletteSettings } from './types';

/** 抽選に使うルールの最低数 */
export const MIN_POOL_RULES = 8;
/** 登録できるルールの上限(削除済みを除く) */
export const MAX_RULES = 100;
/** 1人あたりの付与数の上限 */
export const MAX_RULES_PER_PLAYER = 5;
/** ルール名・説明の文字数の上限 */
export const RULE_NAME_MAX = 40;
export const RULE_DESCRIPTION_MAX = 500;

/** ルール名・説明の検査。問題があればエラーメッセージを返す */
export function validateRuleText(name: unknown, description: unknown): string | null {
  if (typeof name !== 'string' || !name.trim()) return 'ルール名を入力してください';
  if (name.trim().length > RULE_NAME_MAX) return `ルール名は${RULE_NAME_MAX}文字以内にしてください`;
  if (typeof description !== 'string') return '説明の形式が正しくありません';
  if (description.length > RULE_DESCRIPTION_MAX) return `説明は${RULE_DESCRIPTION_MAX}文字以内にしてください`;
  return null;
}

export const EXCLUDE_PREVIOUS_LABELS: Record<ExcludePrevious, string> = {
  off: '除外しない',
  samePlayer: '同じプレイヤーの前回分を除外',
  all: '前回の全員分を除外',
};

/** 0 以上 max 未満の整数を返す乱数(サーバーでは crypto.randomInt を渡す) */
export type RandomInt = (max: number) => number;

export interface DrawPlayer {
  id: string;
  name: string;
}

export type DrawResult = { ok: true; assignments: Assignment[] } | { ok: false; error: string };

function shuffle<T>(arr: T[], rand: RandomInt): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 前回の抽選で、そのプレイヤーに割り当てられたもの(ID が変わっていれば名前で照合する) */
function previousAssignmentOf(previous: Draw | undefined, player: DrawPlayer): Assignment | undefined {
  if (!previous) return undefined;
  return (
    previous.assignments.find(a => a.playerId === player.id) ??
    previous.assignments.find(a => a.playerName === player.name)
  );
}

/** 前回分の除外設定に従って、そのプレイヤーに出してはいけないルール */
export function excludedRuleIds(
  mode: ExcludePrevious,
  previous: Draw | undefined,
  player: DrawPlayer
): Set<string> {
  if (!previous || mode === 'off') return new Set();
  if (mode === 'samePlayer') return new Set(previousAssignmentOf(previous, player)?.ruleIds ?? []);
  return new Set(previous.assignments.flatMap(a => a.ruleIds));
}

/** 設定の検査。問題があればエラーメッセージを返す */
export function validateSettings(
  settings: RouletteSettings,
  activeRuleIds: string[],
  seasonPlayerIds: string[]
): string | null {
  const { ruleIds, targetPlayerIds, rulesPerPlayer, allowCrossPlayerDuplicate, excludePrevious } = settings;
  if (!Array.isArray(ruleIds) || !Array.isArray(targetPlayerIds)) return '設定の形式が正しくありません';
  if (new Set(ruleIds).size !== ruleIds.length) return '同じルールが2回選ばれています';
  const active = new Set(activeRuleIds);
  if (ruleIds.some(id => !active.has(id))) return '削除済み、または存在しないルールが含まれています';
  if (ruleIds.length < MIN_POOL_RULES) return `抽選に使うルールは最低${MIN_POOL_RULES}個必要です(現在${ruleIds.length}個)`;
  if (ruleIds.length > MAX_RULES) return `抽選に使うルールは${MAX_RULES}個までです`;
  if (!Number.isInteger(rulesPerPlayer) || rulesPerPlayer < 1 || rulesPerPlayer > MAX_RULES_PER_PLAYER) {
    return `1人あたりの付与数は1〜${MAX_RULES_PER_PLAYER}個で指定してください`;
  }
  if (targetPlayerIds.length === 0) return '抽選対象のプレイヤーを1人以上選んでください';
  if (new Set(targetPlayerIds).size !== targetPlayerIds.length) return '同じプレイヤーが2回選ばれています';
  const players = new Set(seasonPlayerIds);
  if (targetPlayerIds.some(id => !players.has(id))) return '大会に参加していないプレイヤーが含まれています';
  if (typeof allowCrossPlayerDuplicate !== 'boolean') return '被りの設定が正しくありません';
  if (!['off', 'samePlayer', 'all'].includes(excludePrevious)) return '前回分の除外の設定が正しくありません';
  if (!allowCrossPlayerDuplicate && ruleIds.length < targetPlayerIds.length * rulesPerPlayer) {
    return `プレイヤー間で被らないようにするには、ルールが${targetPlayerIds.length * rulesPerPlayer}個以上必要です(人数 × 付与数)`;
  }
  return null;
}

/**
 * プレイヤーごとにルールを引く。
 * - 同じプレイヤーに同じルールは付かない
 * - allowCrossPlayerDuplicate が false なら、プレイヤー間でも被らない(fixed の人に出たルールも避ける)
 * - excludePrevious に従って、前回の抽選で出たルールを除く
 * fixed には、引き直さない人の割り当てを渡す(1人だけ再抽選するとき)。
 */
export function drawAssignments(params: {
  players: DrawPlayer[];
  pool: string[];
  settings: Pick<RouletteSettings, 'rulesPerPlayer' | 'allowCrossPlayerDuplicate' | 'excludePrevious'>;
  previous?: Draw;
  fixed?: Assignment[];
  rand: RandomInt;
}): DrawResult {
  const { players, pool, settings, previous, fixed = [], rand } = params;
  const n = settings.rulesPerPlayer;
  const noCross = !settings.allowCrossPlayerDuplicate;

  if (pool.length < MIN_POOL_RULES) {
    return { ok: false, error: `抽選に使うルールは最低${MIN_POOL_RULES}個必要です(現在${pool.length}個)` };
  }

  const fixedUsed = new Set(noCross ? fixed.flatMap(a => a.ruleIds) : []);
  const candidates = new Map<string, string[]>();
  for (const p of players) {
    const excluded = excludedRuleIds(settings.excludePrevious, previous, p);
    const list = pool.filter(id => !excluded.has(id) && !fixedUsed.has(id));
    if (list.length < n) {
      return {
        ok: false,
        error: `${p.name}さんに使えるルールが${list.length}個しかありません(${n}個必要)。ルールを増やすか、除外・被りの設定を見直してください`,
      };
    }
    candidates.set(p.id, list);
  }
  if (noCross) {
    const union = new Set(players.flatMap(p => candidates.get(p.id)!));
    if (union.size < players.length * n) {
      return {
        ok: false,
        error: `プレイヤー間で被らないように引くには、使えるルールが足りません(${union.size}個 / ${players.length * n}個必要)`,
      };
    }
  }

  // プレイヤーの順番を変えながら何度か試す(除外の条件によっては、引く順番で行き詰まることがあるため)
  for (let attempt = 0; attempt < 300; attempt++) {
    const used = new Set<string>();
    const result = new Map<string, string[]>();
    let failed = false;
    for (const p of shuffle(players, rand)) {
      const avail = candidates.get(p.id)!.filter(id => !(noCross && used.has(id)));
      if (avail.length < n) {
        failed = true;
        break;
      }
      const picked = shuffle(avail, rand).slice(0, n);
      picked.forEach(id => used.add(id));
      result.set(p.id, picked);
    }
    if (!failed) {
      return {
        ok: true,
        assignments: players.map(p => ({ playerId: p.id, playerName: p.name, ruleIds: result.get(p.id)! })),
      };
    }
  }
  return { ok: false, error: '条件を満たす組み合わせが見つかりませんでした。ルールを増やすか、除外・被りの設定を見直してください' };
}
