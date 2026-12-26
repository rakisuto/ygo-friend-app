import { NextRequest, NextResponse } from 'next/server';
import { withLock } from '@/lib/roulette/store';
import { resolveTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import { getWheel, saveWheel, WHEEL_LOCK } from '@/lib/wheel/store';
import { restartTurn, toPublicWheel } from '@/lib/wheel/server';
import { MAX_SPINS_PER_PLAYER } from '@/lib/wheel/turns';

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

// 管理者の選択(リスト・メンバー・回)と、回す順番・1人の回数・メンバー間の重複を避けるかの設定
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const body = await req.json();
    const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
    if ('order' in body && (!Array.isArray(body.order) || body.order.some((id: unknown) => typeof id !== 'string') || new Set(body.order).size !== body.order.length)) {
      throw new RouletteError('順番の形式が正しくありません');
    }
    if ('spinsPerPlayer' in body && !(Number.isInteger(body.spinsPerPlayer) && body.spinsPerPlayer >= 0 && body.spinsPerPlayer <= MAX_SPINS_PER_PLAYER)) {
      throw new RouletteError(`1人の回数は0〜${MAX_SPINS_PER_PLAYER}回で指定してください`);
    }
    const saved = await withLock(WHEEL_LOCK(t.id), async () => {
      const state = await getWheel(t.id);
      const next = {
        ...state,
        order: 'order' in body ? body.order : state.order,
        spinsPerPlayer: 'spinsPerPlayer' in body ? body.spinsPerPlayer : state.spinsPerPlayer,
        snakeOrder: typeof body.snakeOrder === 'boolean' ? body.snakeOrder : state.snakeOrder,
        avoidCrossDuplicate: typeof body.avoidCrossDuplicate === 'boolean' ? body.avoidCrossDuplicate : state.avoidCrossDuplicate,
        selection: {
          listId: 'listId' in body ? str(body.listId) : state.selection.listId,
          playerId: 'playerId' in body ? str(body.playerId) : state.selection.playerId,
          sessionId: 'sessionId' in body ? str(body.sessionId) : state.selection.sessionId,
          // 人や回を選び直したら、続けて行う抽選のリストは縛りルールで決めたものに戻す
          followUpListId: 'followUpListId' in body
            ? str(body.followUpListId)
            : 'playerId' in body || 'sessionId' in body ? undefined : state.selection.followUpListId,
          updatedAt: Date.now(),
        },
      };
      const restart = !('playerId' in body) && ['order', 'spinsPerPlayer', 'snakeOrder', 'sessionId'].some(k => k in body);
      return saveWheel(restart ? await restartTurn(t, next) : next);
    });
    return NextResponse.json(await toPublicWheel(t, saved));
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
