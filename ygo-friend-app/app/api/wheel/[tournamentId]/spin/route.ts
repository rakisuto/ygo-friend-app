import { NextRequest, NextResponse } from 'next/server';
import { randomInt } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { getRoulette, getRules, getSeason, withLock } from '@/lib/roulette/store';
import { notifyAfterSpin } from '@/lib/roulette/notify';
import { ruleOfItem, followUpTasks, sameTask } from '@/lib/roulette/followup';
import { resolveTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import { getWheel, getWheelLists, saveWheel, WHEEL_LOCK } from '@/lib/wheel/store';
import { applySpin, spinFinished, toPublicWheel } from '@/lib/wheel/server';
import { autoColors, boardItems, CARD_WHEEL_SIZE, excludedFor, WHEEL_MIN_ITEMS, WHEEL_SPIN_MS } from '@/lib/wheel/logic';
import { CARD_LIST_ID, CARD_LIST_NAME } from '@/lib/cards/types';
import { drawCards, withText } from '@/lib/cards/source';
import type { WheelItem, WheelSpin, WheelState } from '@/lib/wheel/types';

type Params = { params: { tournamentId: string } };

/** 全カードから、まだ出ていないカードを選んで盤面を作る。どのカードも同じ確率で出る。テキストは止まるカードの分だけ読み込む */
async function cardBoard({ picks, avoidCrossDuplicate }: WheelState, playerId: string): Promise<{ items: WheelItem[]; resultId: string }> {
  const drawn = picks.filter(p => p.listId === CARD_LIST_ID && (avoidCrossDuplicate || p.playerId === playerId)).map(p => Number(p.itemId));
  const cards = drawCards(CARD_WHEEL_SIZE, new Set(drawn));
  const result = await withText(cards[randomInt(cards.length)]);
  const items = cards.map(({ name, ...card }) => ({ id: String(card.cid), title: name, description: card.cid === result.cid ? result.text : '', card }));
  return { items: autoColors(items), resultId: String(result.cid) };
}

// 回す。結果はここで決め、見ている全員の画面で同じ位置に止まる。
// followUp({ drawId, playerId, ruleId })を渡すと、続けて行う抽選として回し、結果をその縛りに付ける
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const { listId, playerId, sessionId, followUp, redo } = await req.json();
    if (!followUp && !playerId) throw new RouletteError('メンバーを選んでください');
    if (!followUp && !sessionId) throw new RouletteError('反映する回を選んでください');

    const [lists, season, rules] = await Promise.all([getWheelLists(), getSeason(t), getRules()]);
    const isCards = listId === CARD_LIST_ID;
    const list = isCards ? { id: CARD_LIST_ID, name: CARD_LIST_NAME, items: [] } : lists.find(l => l.id === listId);
    if (!list) throw new RouletteError('リストを選んでください');
    // 外部のサイトを待つ間にロックが切れないように、カードはロックの前に決めておく
    const cards = isCards ? await cardBoard(await getWheel(t.id), followUp ? followUp.playerId : playerId) : undefined;
    const items = cards?.items ?? boardItems(list.items);
    if (items.length < WHEEL_MIN_ITEMS) throw new RouletteError(`項目が${WHEEL_MIN_ITEMS}件以上あるリストを選んでください`);

    let applied: WheelSpin | undefined;
    const saved = await withLock(WHEEL_LOCK(t.id), async () => {
      let state = await getWheel(t.id);
      if (state.current && !spinFinished(state.current)) throw new RouletteError('まだ回っています。止まってから回してください', 409);
      // 前の結果をまだ大会に反映していなければ、先に反映する
      const before = state;
      state = await applySpin(t, state);
      if (state !== before) applied = state.current;

      let player: { id: string; name: string } | undefined;
      let session: { id: string; label: string } | undefined;
      const task = followUp && followUpTasks((await getRoulette(t.id)).draws, season?.sessions ?? []).find(x => sameTask(x, followUp));
      if (followUp) {
        if (!task) throw new RouletteError('続けて行う抽選が見つかりません。削除された可能性があります', 404);
        if (task.result && !redo) throw new RouletteError('この抽選はもう終わっています', 409);
        player = { id: task.playerId, name: task.playerName };
        session = { id: task.sessionId ?? '', label: task.sessionLabel };
        // 回し直すときは、前の結果を選ばれた項目から外す
        if (task.result) state = { ...state, picks: state.picks.filter(p => p.spinId !== task.result!.spinId) };
      } else {
        player = season?.players.find(p => p.id === playerId);
        if (!player) throw new RouletteError('メンバーが見つかりません。選び直してください');
        session = season?.sessions.find(s => s.id === sessionId);
        if (!session) throw new RouletteError('回が見つかりません。選び直してください');
      }

      const excluded = excludedFor(list.id, items, state.picks, player.id, state.avoidCrossDuplicate);
      const candidates = items.filter(i => !excluded.includes(i.id));
      if (candidates.length === 0) {
        throw new RouletteError(
          state.avoidCrossDuplicate
            ? 'このリストの項目はすべて選ばれています。リセットするか、別のリストを選んでください'
            : `${player.name}さんには、このリストの項目がすべて付いています。リセットするか、別のリストを選んでください`
        );
      }
      const result = items.find(i => i.id === cards?.resultId) ?? candidates[randomInt(candidates.length)];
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
        ...(task
          ? { followUpFor: { drawId: task.drawId, playerId: task.playerId, ruleId: task.ruleId, ruleName: task.ruleName } }
          : { resultFollowUp: ruleOfItem(rules, result)?.followUp }),
        applied: false,
      };
      return saveWheel({
        ...state,
        current: spin,
        // 続けて行う抽選では、元のルーレットの選択をそのまま残す(戻ったときに続きから回せるように)
        selection: task
          ? state.selection
          : { listId: list.id, playerId: player.id, sessionId: session.id, updatedAt: spin.startedAt - 1 },
        picks: [...state.picks, {
          spinId: spin.id, listId: list.id, itemId: result.id, title: result.title, description: result.description,
          playerId: player.id, playerName: player.name, sessionLabel: session.label, ruleName: task?.ruleName, at: new Date().toISOString(),
        }],
      });
    });
    const notifyError = applied && (await notifyAfterSpin(t, applied, req.nextUrl.origin));
    return NextResponse.json({ ...(await toPublicWheel(t, saved)), notifyError });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
