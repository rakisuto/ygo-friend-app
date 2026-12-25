import { NextRequest, NextResponse } from 'next/server';
import { getRoulette, saveRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { resolveTournament, revalidateTournament, rouletteErrorResponse } from '@/lib/roulette/api';
import { getWheel, saveWheel, WHEEL_LOCK } from '@/lib/wheel/store';

type Params = { params: { tournamentId: string } };

// 抽選のデータだけをまとめて消す(縛りルール抽選・ルーレット・続けて抽選の結果)。
// 発表の途中でも消せる。参加者・試合・チーム分け・抽選の設定・順番は残す。
export async function POST(_req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const saved = await withLock(WHEEL_LOCK(t.id), async () => {
      // 回っている途中の結果があとから付かないように、ルーレットを先に空にする
      const wheel = await getWheel(t.id);
      await saveWheel({ ...wheel, picks: [], current: undefined, selection: { ...wheel.selection, updatedAt: Date.now() } });
      return withLock(ROULETTE_LOCK(t.id), async () => saveRoulette({ ...(await getRoulette(t.id)), draws: [] }));
    });
    revalidateTournament(t);
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
