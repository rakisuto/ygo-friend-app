import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { withLock } from '@/lib/roulette/store';
import { resolveTournament, rouletteErrorResponse } from '@/lib/roulette/api';
import { getWheel, saveWheel, WHEEL_LOCK } from '@/lib/wheel/store';
import { toPublicWheel } from '@/lib/wheel/server';

type Params = { params: { tournamentId: string } };

// ルーレットの状態(公開。見ている人の画面はこれを数秒おきに読み込む)
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const state = await getWheel(t.id);
    return NextResponse.json(await toPublicWheel(t, state), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 管理者の選択(リスト・メンバー・回)と、メンバー間の重複を避けるかの切り替え
export async function PUT(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const t = resolveTournament(params.tournamentId);
    const body = await req.json();
    const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
    const saved = await withLock(WHEEL_LOCK(t.id), async () => {
      const state = await getWheel(t.id);
      return saveWheel({
        ...state,
        avoidCrossDuplicate: typeof body.avoidCrossDuplicate === 'boolean' ? body.avoidCrossDuplicate : state.avoidCrossDuplicate,
        selection: {
          listId: 'listId' in body ? str(body.listId) : state.selection.listId,
          playerId: 'playerId' in body ? str(body.playerId) : state.selection.playerId,
          sessionId: 'sessionId' in body ? str(body.sessionId) : state.selection.sessionId,
          updatedAt: Date.now(),
        },
      });
    });
    return NextResponse.json(await toPublicWheel(t, saved));
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
