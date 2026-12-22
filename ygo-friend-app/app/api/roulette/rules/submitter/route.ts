import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { getMembers, getRules, saveRules, withLock, RULES_LOCK } from '@/lib/roulette/store';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { RestrictionRule } from '@/lib/roulette/types';

// ルールの登録者の変更(管理者のみ)。memberId を空にすると「登録者なし」になる
export async function POST(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const { ruleId, memberId } = await req.json();
    const member = memberId ? (await getMembers()).find(m => m.id === memberId) : null;
    if (memberId && !member) throw new RouletteError('メンバーが見つかりません', 404);

    const updated = await withLock(RULES_LOCK, async () => {
      const rules = await getRules();
      const rule = rules.find(r => r.id === ruleId);
      if (!rule) throw new RouletteError('ルールが見つかりません', 404);
      const next: RestrictionRule = { ...rule, updatedAt: new Date().toISOString() };
      if (member) {
        next.memberId = member.id;
        next.proposedBy = member.name;
      } else {
        delete next.memberId;
        delete next.proposedBy;
      }
      await saveRules(rules.map(r => (r.id === rule.id ? next : r)));
      return next;
    });
    return NextResponse.json(updated);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
