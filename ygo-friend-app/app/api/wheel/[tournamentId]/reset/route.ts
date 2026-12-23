import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { withLock } from '@/lib/roulette/store';
import { resolveTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import { getWheel, saveWheel, WHEEL_LOCK } from '@/lib/wheel/store';
import { applySpin, spinFinished, toPublicWheel } from '@/lib/wheel/server';

type Params = { params: { tournamentId: string } };

// 選ばれた項目の記録をリセットする(管理者のみ)。大会に反映済みの縛りルールはそのまま残る
export async function POST(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const t = resolveTournament(params.tournamentId);
    const saved = await withLock(WHEEL_LOCK(t.id), async () => {
      let state = await getWheel(t.id);
      if (state.current && !spinFinished(state.current)) throw new RouletteError('まだ回っています。止まってからリセットしてください', 409);
      state = await applySpin(t, state);
      return saveWheel({ ...state, picks: [], current: undefined, selection: { ...state.selection, updatedAt: Date.now() } });
    });
    return NextResponse.json(await toPublicWheel(t, saved));
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
