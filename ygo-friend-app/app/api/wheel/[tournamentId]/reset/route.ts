import { NextRequest, NextResponse } from 'next/server';
import { withLock } from '@/lib/roulette/store';
import { resolveTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import { getWheel, saveWheel, WHEEL_LOCK } from '@/lib/wheel/store';
import { applySpin, spinFinished, toPublicWheel } from '@/lib/wheel/server';

import { notifyAfterSpin } from '@/lib/roulette/notify';
import type { WheelSpin } from '@/lib/wheel/types';

type Params = { params: { tournamentId: string } };

// 選ばれた項目の記録をリセットする。大会に反映済みの縛りルールはそのまま残る
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    let applied: WheelSpin | undefined;
    const saved = await withLock(WHEEL_LOCK(t.id), async () => {
      let state = await getWheel(t.id);
      if (state.current && !spinFinished(state.current)) throw new RouletteError('まだ回っています。止まってからリセットしてください', 409);
      const before = state;
      state = await applySpin(t, state);
      if (state !== before) applied = state.current;
      return saveWheel({ ...state, picks: [], current: undefined, selection: { ...state.selection, updatedAt: Date.now() } });
    });
    const notifyError = applied && (await notifyAfterSpin(t, applied, req.nextUrl.origin));
    return NextResponse.json({ ...(await toPublicWheel(t, saved)), notifyError });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
