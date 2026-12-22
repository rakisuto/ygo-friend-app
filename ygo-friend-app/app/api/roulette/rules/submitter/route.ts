import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import {
  getMembers, getProposals, getRules, saveProposals, saveRules, withLock, PROPOSALS_LOCK, RULES_LOCK,
} from '@/lib/roulette/store';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { RestrictionRule, RuleProposal } from '@/lib/roulette/types';

// ルールの提出者の変更(管理者のみ)。memberId を空にすると「提出者なし」になる
export async function POST(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const { ruleId, memberId } = await req.json();
    const member = memberId ? (await getMembers()).find(m => m.id === memberId) : null;
    if (memberId && !member) throw new RouletteError('メンバーが見つかりません', 404);

    // 承認処理と同じ順(提出 → ルール)でロックを取る
    const updated = await withLock(PROPOSALS_LOCK, () =>
      withLock(RULES_LOCK, async () => {
        const rules = await getRules();
        const rule = rules.find(r => r.id === ruleId);
        if (!rule) throw new RouletteError('ルールが見つかりません', 404);
        const now = new Date().toISOString();

        const nextRule: RestrictionRule = { ...rule, updatedAt: now };
        if (member) nextRule.proposedBy = member.name;
        else delete nextRule.proposedBy;

        const proposals = await getProposals();
        const linked = proposals.find(p => p.ruleId === rule.id);
        let nextProposals: RuleProposal[];
        if (!member) {
          nextProposals = proposals.filter(p => p.ruleId !== rule.id);
        } else if (linked) {
          nextProposals = proposals.map(p =>
            p.id === linked.id ? { ...p, memberId: member.id, memberName: member.name, name: rule.name, description: rule.description, updatedAt: now } : p
          );
        } else {
          nextProposals = [...proposals, {
            id: `proposal-rule-${rule.id}`, memberId: member.id, memberName: member.name, name: rule.name, description: rule.description,
            status: 'approved', ruleId: rule.id, createdAt: rule.createdAt, updatedAt: now, decidedAt: now,
          }];
        }
        await saveRules(rules.map(r => (r.id === rule.id ? nextRule : r)));
        await saveProposals(nextProposals);
        return nextRule;
      })
    );
    return NextResponse.json(updated);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
