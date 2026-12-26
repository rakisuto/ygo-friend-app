import { kv } from '@/lib/kv';
import { getLegacyProposals, getMembers, getRules, saveMembers, saveRules, withLock, MEMBERS_LOCK, RULES_LOCK } from './store';
import { getWheelLists, saveWheelLists, WHEEL_LISTS_LOCK } from '@/lib/wheel/store';
import { autoColors, WHEEL_MAX_LISTS } from '@/lib/wheel/logic';
import { PRESET_LISTS } from '@/lib/wheel/presets';
import type { Member, RestrictionRule } from './types';

/**
 * 縛りルールのデータの初期設定・移行。それぞれ1回だけ実行する(実行済みの印を KV に残す)
 *
 * v1: メンバー(イース・ひろあき・たむさん・わさび)を登録し、それまでのルールをわさびの登録にする
 * v2: 「提出 → 承認」方式をやめたための移行。
 *     承認待ち・却下の提出をそのままルールにし、すべてのルールに登録したメンバーの ID を付ける
 * v3: 続けて回すルーレットのリスト(種族・レベルなど)を登録し、対応する縛りルールに紐付ける
 * v4: EX枚数のリストを追加する
 */
const SEED_LOCK = 'restriction:seed';
const V1_FLAG = 'restriction:seed:v1';
const V2_FLAG = 'restriction:seed:v2';
const V3_FLAG = 'restriction:seed:v3';
const V4_FLAG = 'restriction:seed:v4';
const INITIAL_MEMBERS = ['イース', 'ひろあき', 'たむさん', 'わさび'];
const OWNER_OF_EXISTING_RULES = 'わさび';

let done = false;

async function seedV1(now: string) {
  const members = await withLock(MEMBERS_LOCK, async () => {
    const list = await getMembers();
    const added: Member[] = INITIAL_MEMBERS
      .filter(name => !list.some(m => m.name === name))
      .map((name, i) => ({ id: `member-seed-${i + 1}`, name, createdAt: now }));
    const next = [...list, ...added];
    if (added.length) await saveMembers(next);
    return next;
  });
  const owner = members.find(m => m.name === OWNER_OF_EXISTING_RULES)!;
  await withLock(RULES_LOCK, async () => {
    const rules = await getRules();
    if (!rules.some(r => !r.archived && !r.proposedBy)) return;
    await saveRules(rules.map(r => (!r.archived && !r.proposedBy ? { ...r, memberId: owner.id, proposedBy: owner.name } : r)));
  });
}

async function seedV2(now: string) {
  const members = await getMembers();
  const proposals = await getLegacyProposals();
  await withLock(RULES_LOCK, async () => {
    const rules = await getRules();
    const nameOf = (memberId: string, fallback: string) => members.find(m => m.id === memberId)?.name ?? fallback;

    // 承認済みの提出: 対応するルールに登録者を付ける
    const ownerByRule = new Map(
      proposals.filter(p => p.status === 'approved' && p.ruleId).map(p => [p.ruleId!, p])
    );
    let next: RestrictionRule[] = rules.map(r => {
      if (r.memberId) return r;
      const p = ownerByRule.get(r.id);
      if (p) return { ...r, memberId: p.memberId, proposedBy: nameOf(p.memberId, p.memberName) };
      const m = r.proposedBy ? members.find(x => x.name === r.proposedBy) : undefined;
      return m ? { ...r, memberId: m.id } : r;
    });

    // 承認待ち・却下の提出: そのままルールにする
    const existing = new Set(next.map(r => r.id));
    const converted: RestrictionRule[] = proposals
      .filter(p => p.status !== 'approved' && !existing.has(`rule-from-${p.id}`))
      .map(p => ({
        id: `rule-from-${p.id}`,
        name: p.name,
        description: p.description,
        memberId: p.memberId,
        proposedBy: nameOf(p.memberId, p.memberName),
        createdAt: p.createdAt,
        updatedAt: now,
      }));
    next = [...next, ...converted];
    await saveRules(next);
  });
}

/** 用意したリストのうち、まだないものを登録する */
async function addPresetLists(presets: typeof PRESET_LISTS, now: string) {
  await withLock(WHEEL_LISTS_LOCK, async () => {
    const lists = await getWheelLists();
    const added = presets
      .filter(p => !lists.some(l => l.id === p.id))
      .slice(0, Math.max(0, WHEEL_MAX_LISTS - lists.length))
      .map(p => ({
        id: p.id,
        name: p.name,
        items: autoColors(p.items.map((item, i) => ({ id: `${p.id}-${i + 1}`, ...item }))),
        createdAt: now,
        updatedAt: now,
      }));
    if (added.length) await saveWheelLists([...lists, ...added]);
  });
}

async function seedV3(now: string) {
  await addPresetLists(PRESET_LISTS, now);
  await withLock(RULES_LOCK, async () => {
    const rules = await getRules();
    // すでに「続けて抽選」を設定してあるルールは変えない
    const next = rules.map(r => {
      const preset = !r.archived && !r.followUp && PRESET_LISTS.find(p => p.ruleName === r.name);
      return preset ? { ...r, followUp: { listId: preset.id }, updatedAt: now } : r;
    });
    if (next.some((r, i) => r !== rules[i])) await saveRules(next);
  });
}

export async function ensureSeeded(): Promise<void> {
  if (done) return;
  if (await kv.get(V4_FLAG)) {
    done = true;
    return;
  }
  await withLock(SEED_LOCK, async () => {
    const now = new Date().toISOString();
    if (!(await kv.get(V1_FLAG))) {
      await seedV1(now);
      await kv.set(V1_FLAG, now);
    }
    if (!(await kv.get(V2_FLAG))) {
      await seedV2(now);
      await kv.set(V2_FLAG, now);
    }
    if (!(await kv.get(V3_FLAG))) {
      await seedV3(now);
      await kv.set(V3_FLAG, now);
    }
    if (!(await kv.get(V4_FLAG))) {
      // 使わないので消したリストが戻らないように、今回の分だけを足す
      await addPresetLists(PRESET_LISTS.filter(p => p.id === 'preset-ex-size'), now);
      await kv.set(V4_FLAG, now);
    }
  });
  done = true;
}
