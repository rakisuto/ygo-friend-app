import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { ensureSeeded } from '@/lib/roulette/seed';
import { getMembers, getProposals, saveProposals, withLock, PROPOSALS_LOCK } from '@/lib/roulette/store';
import { validateRuleText } from '@/lib/roulette/draw';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { RuleProposal } from '@/lib/roulette/types';

/** 1人あたりの、まだ承認されていない提出の上限 */
const MAX_OPEN_PER_MEMBER = 30;

// 提出されたルールの一覧(公開。ほかのメンバーの提出状況も見られる)
export async function GET() {
  try {
    await ensureSeeded();
    return NextResponse.json(await getProposals(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 提出(PIN 不要)。メンバー一覧から選んだ人として提出する
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const description = typeof body.description === 'string' ? body.description : '';
    const invalid = validateRuleText(body.name, description);
    if (invalid) throw new RouletteError(invalid);
    const member = (await getMembers()).find(m => m.id === body.memberId);
    if (!member) throw new RouletteError('メンバーが見つかりません。名前を選び直してください', 404);

    const created = await withLock(PROPOSALS_LOCK, async () => {
      const proposals = await getProposals();
      const open = proposals.filter(p => p.memberId === member.id && p.status !== 'approved').length;
      if (open >= MAX_OPEN_PER_MEMBER) {
        throw new RouletteError(`承認前のルールは1人${MAX_OPEN_PER_MEMBER}個までです`);
      }
      const now = new Date().toISOString();
      const proposal: RuleProposal = {
        id: uuidv4(),
        memberId: member.id,
        memberName: member.name,
        name: body.name.trim(),
        description: description.trim(),
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };
      await saveProposals([...proposals, proposal]);
      return proposal;
    });
    return NextResponse.json(created);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
