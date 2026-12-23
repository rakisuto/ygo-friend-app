import { NextRequest, NextResponse } from 'next/server';
import { randomInt } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { requireAdmin } from '@/lib/auth';
import { getSeason, withLock } from '@/lib/roulette/store';
import { resolveTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import { getWheel, getWheelLists, saveWheel, WHEEL_LOCK } from '@/lib/wheel/store';
import { applySpin, spinFinished, toPublicWheel } from '@/lib/wheel/server';
import { boardItems, excludedFor, WHEEL_MIN_ITEMS, WHEEL_SPIN_MS } from '@/lib/wheel/logic';
import type { WheelSpin } from '@/lib/wheel/types';

type Params = { params: { tournamentId: string } };

// 回す(管理者のみ)。結果はここで決め、見ている全員の画面で同じ位置に止まる
export async function POST(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const t = resolveTournament(params.tournamentId);
    const { listId, playerId, sessionId } = await req.json();
    if (!playerId) throw new RouletteError('メンバーを選んでください');
    if (!sessionId) throw new RouletteError('反映する回を選んでください');

    const [lists, season] = await Promise.all([getWheelLists(), getSeason(t)]);
    const list = lists.find(l => l.id === listId);
    if (!list) throw new RouletteError('リストを選んでください');
    const items = boardItems(list.items);
    if (items.length < WHEEL_MIN_ITEMS) throw new RouletteError(`項目が${WHEEL_MIN_ITEMS}件以上あるリストを選んでください`);
    const player = season?.players.find(p => p.id === playerId);
    if (!player) throw new RouletteError('メンバーが見つかりません。選び直してください');
    const session = season?.sessions.find(s => s.id === sessionId);
    if (!session) throw new RouletteError('回が見つかりません。選び直してください');

    const saved = await withLock(WHEEL_LOCK(t.id), async () => {
      let state = await getWheel(t.id);
      if (state.current && !spinFinished(state.current)) throw new RouletteError('まだ回っています。止まってから回してください', 409);
      // 前の結果をまだ大会に反映していなければ、先に反映する
      state = await applySpin(t, state);

      const excluded = excludedFor(list.id, items, state.picks, player.id, state.avoidCrossDuplicate);
      const candidates = items.filter(i => !excluded.includes(i.id));
      if (candidates.length === 0) {
        throw new RouletteError(
          state.avoidCrossDuplicate
            ? 'このリストの項目はすべて選ばれています。リセットするか、別のリストを選んでください'
            : `${player.name}さんには、このリストの項目がすべて付いています。リセットするか、別のリストを選んでください`
        );
      }
      const result = candidates[randomInt(candidates.length)];
      const spin: WheelSpin = {
        id: uuidv4(),
        listId: list.id,
        listName: list.name,
        items,
        excludedItemIds: excluded,
        resultItemId: result.id,
        playerId: player.id,
        playerName: player.name,
        sessionId: session.id,
        sessionLabel: session.label,
        startedAt: Date.now(),
        durationMs: WHEEL_SPIN_MS,
        offset: 0.2 + randomInt(600) / 1000,
        turns: 5 + randomInt(3),
        applied: false,
      };
      return saveWheel({
        ...state,
        current: spin,
        selection: { listId: list.id, playerId: player.id, sessionId: session.id, updatedAt: spin.startedAt - 1 },
        picks: [...state.picks, {
          spinId: spin.id, listId: list.id, itemId: result.id, title: result.title, description: result.description,
          playerId: player.id, playerName: player.name, sessionLabel: session.label, at: new Date().toISOString(),
        }],
      });
    });
    return NextResponse.json(await toPublicWheel(t, saved));
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
