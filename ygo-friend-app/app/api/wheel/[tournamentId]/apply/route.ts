import { NextRequest, NextResponse } from 'next/server';
import { withLock } from '@/lib/roulette/store';
import { resolveTournament, rouletteErrorResponse } from '@/lib/roulette/api';
import { getWheel, saveWheel, WHEEL_LOCK } from '@/lib/wheel/store';
import { notifyAfterSpin } from '@/lib/roulette/notify';
import { advanceTurn, applySpin, toPublicWheel } from '@/lib/wheel/server';

import type { WheelSpin } from '@/lib/wheel/types';

type Params = { params: { tournamentId: string } };

// 止まった結果を大会の縛りルールに反映する(管理者の画面が止まったときに呼ぶ)。
// その人の回数が終わっていれば、次の人に切り替えて、Discord に通知する
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    let applied: WheelSpin | undefined;
    const saved = await withLock(WHEEL_LOCK(t.id), async () => {
      const state = await getWheel(t.id);
      const next = await applySpin(t, state);
      if (next === state) return state;
      applied = next.current!;
      return saveWheel(await advanceTurn(t, next, applied));
    });
    const notifyError = applied && (await notifyAfterSpin(t, applied, req.nextUrl.origin));
    return NextResponse.json({ ...(await toPublicWheel(t, saved)), notifyError });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
