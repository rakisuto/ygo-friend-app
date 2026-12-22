import { kv } from '@/lib/kv';
import { getLegacyProposals, getMembers, getRules, saveMembers, saveRules, withLock, MEMBERS_LOCK, RULES_LOCK } from './store';
import type { Member, RestrictionRule } from './types';

/**
 * 縛りルールのデータの初期設定・移行。それぞれ1回だけ実行する(実行済みの印を KV に残す)
 *
 * v1: メンバー(イース・ひろあき・たむさん・わさび)を登録し、それまでのルールをわさびの登録にする
 * v2: 「提出 → 承認」方式をやめたための移行。
 *     承認待ち・却下の提出をそのままルールにし、すべてのルールに登録したメンバーの ID を付ける
 */
const SEED_LOCK = 'restriction:seed';
const V1_FLAG = 'restriction:seed:v1';
const V2_FLAG = 'restriction:seed:v2';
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

export async function ensureSeeded(): Promise<void> {
  if (done) return;
  if (await kv.get(V2_FLAG)) {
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
  });
  done = true;
}
