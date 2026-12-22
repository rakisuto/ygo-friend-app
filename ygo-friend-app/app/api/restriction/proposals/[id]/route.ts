import { NextRequest, NextResponse } from 'next/server';
import { getProposals, saveProposals, withLock, PROPOSALS_LOCK } from '@/lib/roulette/store';
import { validateRuleText } from '@/lib/roulette/draw';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { RuleProposal } from '@/lib/roulette/types';

type Params = { params: { id: string } };

/** 本人の提出か(選んだメンバーと違う人のルールを、うっかり書き換えないための確認) */
function findOwn(proposals: RuleProposal[], id: string, memberId: unknown): RuleProposal {
  const p = proposals.find(x => x.id === id);
  if (!p) throw new RouletteError('ルールが見つかりません。ページを読み込み直してください', 404);
  if (p.memberId !== memberId) throw new RouletteError('ほかのメンバーのルールは変更できません', 403);
  if (p.status === 'approved') throw new RouletteError('承認済みのルールは変更・削除できません', 409);
  return p;
}

// 編集(PIN 不要・承認前のみ)。自動保存で呼ばれる。却下されたルールは、直すと承認待ちに戻る
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const body = await req.json();
    const updated = await withLock(PROPOSALS_LOCK, async () => {
      const proposals = await getProposals();
      const p = findOwn(proposals, params.id, body.memberId);
      const name = typeof body.name === 'string' ? body.name : p.name;
      const description = typeof body.description === 'string' ? body.description : p.description;
      const invalid = validateRuleText(name, description);
      if (invalid) throw new RouletteError(invalid);
      const next: RuleProposal = {
        ...p,
        name: name.trim(),
        description: description.trim(),
        status: 'pending',
        decidedAt: undefined,
        updatedAt: new Date().toISOString(),
      };
      await saveProposals(proposals.map(x => (x.id === p.id ? next : x)));
      return next;
    });
    return NextResponse.json(updated);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 削除(PIN 不要・承認前のみ)
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const memberId = req.nextUrl.searchParams.get('memberId');
    await withLock(PROPOSALS_LOCK, async () => {
      const proposals = await getProposals();
      const p = findOwn(proposals, params.id, memberId);
      await saveProposals(proposals.filter(x => x.id !== p.id));
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
