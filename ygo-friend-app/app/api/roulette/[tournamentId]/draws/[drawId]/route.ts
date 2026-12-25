import { NextRequest, NextResponse } from 'next/server';
import { getRoulette, getSeason, saveRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { resolveTournament, revalidateTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { TournamentRoulette } from '@/lib/roulette/types';

type Params = { params: { tournamentId: string; drawId: string } };

function assertDraw(roulette: TournamentRoulette, drawId: string) {
  if (!roulette.draws.some(d => d.id === drawId)) throw new RouletteError('抽選結果が見つかりません', 404);
}

// 反映先の回を変える
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const { sessionId } = await req.json();
    const session = (await getSeason(t))?.sessions.find(s => s.id === sessionId);
    if (!session) throw new RouletteError('指定した回が見つかりません');

    const saved = await withLock(ROULETTE_LOCK(t.id), async () => {
      const roulette = await getRoulette(t.id);
      assertDraw(roulette, params.drawId);
      // 結果は回ごとに1つにまとめているので、2つにはしない
      if (roulette.draws.some(d => d.id !== params.drawId && d.sessionId === sessionId)) {
        throw new RouletteError(`${session.label}には、すでに別の結果があります。先にそちらを削除してください`);
      }
      return saveRoulette({
        ...roulette,
        draws: roulette.draws.map(d => (d.id === params.drawId
          ? { ...d, sessionId, label: `${session.label} ルーレット`, updatedAt: new Date().toISOString() }
          : d)),
      });
    });
    revalidateTournament(t);
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 結果の削除
export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const saved = await withLock(ROULETTE_LOCK(t.id), async () => {
      const roulette = await getRoulette(t.id);
      assertDraw(roulette, params.drawId);
      return saveRoulette({ ...roulette, draws: roulette.draws.filter(d => d.id !== params.drawId) });
    });
    revalidateTournament(t);
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
