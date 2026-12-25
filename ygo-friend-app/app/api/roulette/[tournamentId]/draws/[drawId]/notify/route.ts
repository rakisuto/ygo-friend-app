import { NextRequest, NextResponse } from 'next/server';
import { getRoulette } from '@/lib/roulette/store';
import { notifyFinished } from '@/lib/roulette/notify';
import { resolveTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';

type Params = { params: { tournamentId: string; drawId: string } };

// 抽選が終わった人を Discord に通知する。force なら通知済みでももう一度送る
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const { playerIds, force } = await req.json();
    if (!Array.isArray(playerIds) || playerIds.some(id => typeof id !== 'string')) throw new RouletteError('通知するプレイヤーの指定が正しくありません');
    const { sent, error } = await notifyFinished(t, { drawId: params.drawId, playerIds, force: force === true }, req.nextUrl.origin);
    if (error) throw new RouletteError(error, 502);
    return NextResponse.json({ sent, roulette: await getRoulette(t.id) });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
