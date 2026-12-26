import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { findCard, withText } from '@/lib/cards/source';
import { getRoulette, getRules, getSeason, saveRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { newSessionDraw } from '@/lib/roulette/draws';
import { resolveTournament, revalidateTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { CommonRestriction } from '@/lib/roulette/types';

type Params = { params: { tournamentId: string } };

/** 1つの回に付けられる、全員共通の縛りの数 */
const MAX_COMMON = 10;

// 引いたカードを、その回の全員共通の縛りにする。ruleId を渡すと、その縛りルールに紐付ける
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const { sessionId, cid, ruleId } = await req.json();
    const found = findCard(Number(cid));
    if (!found) throw new RouletteError('カードが見つかりません', 404);
    const session = (await getSeason(t))?.sessions.find(s => s.id === sessionId);
    if (!session) throw new RouletteError('反映する回を選んでください');
    const rule = ruleId ? (await getRules()).find(r => r.id === ruleId && !r.archived) : undefined;
    if (ruleId && !rule) throw new RouletteError('縛りルールが見つかりません。削除された可能性があります', 404);
    const common: CommonRestriction = { id: uuidv4(), card: await withText(found), ...(rule ? { rule: { name: rule.name, description: rule.description } } : {}) };

    const saved = await withLock(ROULETTE_LOCK(t.id), async () => {
      const roulette = await getRoulette(t.id);
      const existing = roulette.draws.find(d => d.sessionId === session.id);
      const draw = existing ?? newSessionDraw(session);
      if ((draw.common?.length ?? 0) >= MAX_COMMON) throw new RouletteError(`全員共通の縛りは、1つの回に${MAX_COMMON}個までです`);
      const next = { ...draw, common: [...(draw.common ?? []), common], announcedAt: undefined, updatedAt: new Date().toISOString() };
      return saveRoulette({ ...roulette, draws: existing ? roulette.draws.map(d => (d.id === next.id ? next : d)) : [...roulette.draws, next] });
    });
    revalidateTournament(t);
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 全員共通の縛りを外す
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const id = req.nextUrl.searchParams.get('id');
    const saved = await withLock(ROULETTE_LOCK(t.id), async () => {
      const roulette = await getRoulette(t.id);
      if (!roulette.draws.some(d => d.common?.some(c => c.id === id))) throw new RouletteError('全員共通の縛りが見つかりません', 404);
      return saveRoulette({
        ...roulette,
        draws: roulette.draws
          .map(d => (d.common?.some(c => c.id === id)
            ? { ...d, common: d.common.filter(c => c.id !== id), announcedAt: undefined, updatedAt: new Date().toISOString() }
            : d))
          // 何も残らない回は、結果ごと消す
          .filter(d => d.assignments.length > 0 || (d.common?.length ?? 0) > 0),
      });
    });
    revalidateTournament(t);
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
