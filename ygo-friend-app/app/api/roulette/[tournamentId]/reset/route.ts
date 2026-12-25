import { NextRequest, NextResponse } from 'next/server';
import { getRoulette, saveRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { resolveTournament, revalidateTournament, rouletteErrorResponse } from '@/lib/roulette/api';
import { getWheel, saveWheel, WHEEL_LOCK } from '@/lib/wheel/store';
import { restartTurn } from '@/lib/wheel/server';

type Params = { params: { tournamentId: string } };

// 抽選のデータだけをまとめて消す(各回の結果・続けて抽選の結果・ルーレットの記録)。
// 参加者・試合・チーム分けと、順番・回数・重複の設定は残す。
export async function POST(_req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const saved = await withLock(WHEEL_LOCK(t.id), async () => {
      // 回っている途中の結果があとから付かないように、ルーレットを先に空にする
      const wheel = await getWheel(t.id);
      const cleared = await saveWheel({ ...wheel, picks: [], current: undefined, selection: { ...wheel.selection, updatedAt: Date.now() } });
      const roulette = await withLock(ROULETTE_LOCK(t.id), async () => saveRoulette({ ...(await getRoulette(t.id)), draws: [] }));
      // 順番の最初の人からやり直せるようにする
      await saveWheel(await restartTurn(t, cleared));
      return roulette;
    });
    revalidateTournament(t);
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
