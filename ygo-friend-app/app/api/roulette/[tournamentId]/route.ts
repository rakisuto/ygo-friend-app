import { NextRequest, NextResponse } from 'next/server';
import { getRoulette, saveRoulette, toPublicRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { resolveTournament, revalidateTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';

type Params = { params: { tournamentId: string } };

export const dynamic = 'force-dynamic';

// 大会に反映した結果を返す。?all=1 を付けると、操作パネル用に通知の設定・控えも返す。
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const roulette = await getRoulette(t.id);
    if (req.nextUrl.searchParams.get('all')) return NextResponse.json(roulette);
    return NextResponse.json(toPublicRoulette(roulette), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 1人の抽選が終わるたびに Discord に通知するかの切り替え
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const { notifyEach } = await req.json();
    if (typeof notifyEach !== 'boolean') throw new RouletteError('通知の設定が正しくありません');
    const saved = await withLock(ROULETTE_LOCK(t.id), async () => saveRoulette({ ...(await getRoulette(t.id)), notifyEach }));
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
