import { NextResponse } from 'next/server';
import { kv } from '@/lib/kv';
import { emptyRoulette, getRoulette, saveRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { resolveTournament, revalidateTournament, rouletteErrorResponse } from '@/lib/roulette/api';
import { emptyWheel, getWheel, saveWheel, WHEEL_LOCK } from '@/lib/wheel/store';
import { deleteTeamDraw, SEASON_LOCK } from '@/lib/team/server';

// 大会のデータ(縛りの抽選結果・ルーレットの記録・参加者・試合・チーム分け)をまとめて消す。
// 縛りルール、ルーレットのリスト、メンバー一覧と、抽選・重複の設定は残す。
// 途中で失敗しても、もう一度実行すれば続きから消せる。
export async function POST() {
  try {
    const t = resolveTournament('202701');
    await withLock(WHEEL_LOCK(t.id), async () => {
      // 回っている途中の結果があとから付かないように、ルーレットを先に空にする。
      // version は引き継ぐ(開いたままの画面が、変わったことに気付けるように)
      const wheel = await getWheel(t.id);
      await saveWheel({
        ...emptyWheel(t.id),
        avoidCrossDuplicate: wheel.avoidCrossDuplicate,
        spinsPerPlayer: wheel.spinsPerPlayer,
        selection: { updatedAt: Date.now() },
        version: wheel.version,
      });
      await withLock(ROULETTE_LOCK(t.id), async () => {
        const roulette = await getRoulette(t.id);
        await saveRoulette({
          ...emptyRoulette(t.id),
          notifyEach: roulette.notifyEach,
          settings: { ...roulette.settings, targetPlayerIds: [] },
          version: roulette.version,
        });
      });
    });
    await withLock(SEASON_LOCK(t.id), async () => {
      await kv.del(t.seasonKey);
      await deleteTeamDraw(t.id);
    });
    revalidateTournament(t);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
