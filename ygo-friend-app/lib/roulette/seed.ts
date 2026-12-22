import { kv } from '@/lib/kv';
import {
  getMembers, getProposals, getRules, saveMembers, saveProposals, saveRules,
  withLock, MEMBERS_LOCK, PROPOSALS_LOCK, RULES_LOCK,
} from './store';
import type { Member, RuleProposal } from './types';

/**
 * ルール提出機能の初期データ(1回だけ実行する)
 * - メンバーに イース・ひろあき・たむさん・わさび を登録する
 * - それまでに登録されていたルール(提出者なし)を、わさびが提出して承認済みのものとして紐付ける
 */
const SEED_FLAG = 'restriction:seed:v1';
const SEED_LOCK = 'restriction:seed';
const INITIAL_MEMBERS = ['イース', 'ひろあき', 'たむさん', 'わさび'];
const OWNER_OF_EXISTING_RULES = 'わさび';

let seeded = false;

export async function ensureSeeded(): Promise<void> {
  if (seeded) return;
  if (await kv.get(SEED_FLAG)) {
    seeded = true;
    return;
  }
  await withLock(SEED_LOCK, async () => {
    if (await kv.get(SEED_FLAG)) return;
    const now = new Date().toISOString();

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

    // 承認処理と同じ順(提出 → ルール)でロックを取る
    await withLock(PROPOSALS_LOCK, () =>
      withLock(RULES_LOCK, async () => {
        const rules = await getRules();
        const proposals = await getProposals();
        const linked = new Set(proposals.map(p => p.ruleId).filter(Boolean));
        const targets = rules.filter(r => !r.archived && !r.proposedBy && !linked.has(r.id));
        if (!targets.length) return;
        const ids = new Set(targets.map(r => r.id));
        await saveRules(rules.map(r => (ids.has(r.id) ? { ...r, proposedBy: owner.name } : r)));
        const created: RuleProposal[] = targets.map(r => ({
          id: `proposal-seed-${r.id}`,
          memberId: owner.id,
          memberName: owner.name,
          name: r.name,
          description: r.description,
          status: 'approved',
          ruleId: r.id,
          createdAt: r.createdAt,
          updatedAt: now,
          decidedAt: now,
        }));
        await saveProposals([...proposals, ...created]);
      })
    );

    await kv.set(SEED_FLAG, now);
  });
  seeded = true;
}
