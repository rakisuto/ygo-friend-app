import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { requireAdmin } from '@/lib/auth';
import { getProposals, getRules, saveProposals, saveRules, withLock, PROPOSALS_LOCK, RULES_LOCK } from '@/lib/roulette/store';
import { MAX_RULES } from '@/lib/roulette/draw';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { RestrictionRule, RuleProposal } from '@/lib/roulette/types';

type Params = { params: { id: string } };

// 承認・却下(管理者のみ)。承認すると正式なルール一覧に追加される
export async function POST(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const { action } = await req.json();
    if (action !== 'approve' && action !== 'reject') throw new RouletteError('操作の指定が正しくありません');

    const updated = await withLock(PROPOSALS_LOCK, async () => {
      const proposals = await getProposals();
      const p = proposals.find(x => x.id === params.id);
      if (!p) throw new RouletteError('ルールが見つかりません', 404);
      if (p.status === 'approved') throw new RouletteError('このルールはすでに承認されています', 409);
      const now = new Date().toISOString();

      let next: RuleProposal;
      if (action === 'reject') {
        next = { ...p, status: 'rejected', decidedAt: now, updatedAt: now };
      } else {
        const rule = await withLock(RULES_LOCK, async () => {
          const rules = await getRules();
          const active = rules.filter(r => !r.archived);
          if (active.length >= MAX_RULES) throw new RouletteError(`ルールは${MAX_RULES}個までです。不要なルールを削除してから承認してください`);
          if (active.some(r => r.name === p.name)) throw new RouletteError(`「${p.name}」という名前のルールがすでにあります`);
          const created: RestrictionRule = {
            id: uuidv4(), name: p.name, description: p.description, proposedBy: p.memberName, createdAt: now, updatedAt: now,
          };
          await saveRules([...rules, created]);
          return created;
        });
        next = { ...p, status: 'approved', ruleId: rule.id, decidedAt: now, updatedAt: now };
      }
      await saveProposals(proposals.map(x => (x.id === p.id ? next : x)));
      return next;
    });
    return NextResponse.json(updated);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
