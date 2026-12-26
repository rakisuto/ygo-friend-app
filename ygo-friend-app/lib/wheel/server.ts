// ルーレットのサーバー側の処理(サーバー専用)
import { getRoulette, getSeason, saveRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { revalidateTournament } from '@/lib/roulette/api';
import type { RouletteTournament } from '@/lib/tournament/registry';
import type { Draw, FollowUpResult } from '@/lib/roulette/types';
import { getCurrentLists, getWheel, saveWheel, WHEEL_LOCK } from './store';
import { CARD_LIST_ID, CARD_LIST_NAME } from '@/lib/cards/types';
import { cardCount } from '@/lib/cards/source';
import { heldRules, newSessionDraw } from '@/lib/roulette/draws';
import { followUpTasks, isTaskDone } from '@/lib/roulette/followup';
import { DEFAULT_SPINS_PER_PLAYER, firstTurn, orderPlayers, startTurn, turnAfter, turnProgress } from './turns';
import { boardItems, CARD_WHEEL_SIZE, excludedFor, wheelRuleKey } from './logic';
import type { PublicWheel, WheelItem, WheelSpin, WheelState } from './types';

/** 止まり終わったか(画面の演出が終わる少し前から確定扱いにする) */
export function spinFinished(spin: WheelSpin, now = Date.now()): boolean {
  return now >= spin.startedAt + spin.durationMs - 500;
}

/**
 * 止まった結果を、大会の第N回の縛りルールに追加する。
 * 回ごとに「ルーレット」の抽選を1つ作り、そこにメンバーごとの結果を足していく。
 * 続けて行う抽選なら、新しい縛りは足さず、元の縛りに結果を付ける。
 */
export async function applySpin(t: RouletteTournament, state: WheelState): Promise<WheelState> {
  const spin = state.current;
  if (!spin || spin.applied || !spinFinished(spin)) return state;
  const item = spin.items.find(i => i.id === spin.resultItemId)!;
  const key = wheelRuleKey(spin);

  await withLock(ROULETTE_LOCK(t.id), async () => {
    const roulette = await getRoulette(t.id);
    const now = new Date().toISOString();

    const target = spin.followUpFor;
    if (target) {
      const result = { spinId: spin.id, listName: spin.listName, title: item.title, description: item.description, ...(item.card ? { card: item.card } : {}) };
      // 回している間に結果が削除されていたら、付ける先がないので何もしない
      await saveRoulette({
        ...roulette,
        draws: roulette.draws.map(d => (d.id !== target.drawId ? d : {
          ...d,
          assignments: d.assignments.map(a => (a.playerId === target.playerId && a.ruleIds.includes(target.ruleId)
            ? { ...a, followUps: { ...a.followUps, [target.ruleId]: addResult(a.followUps?.[target.ruleId] ?? [], result, spin.replaces?.spinId) } }
            : a)),
          announcedAt: undefined,
          updatedAt: now,
        })),
      });
      return;
    }

    let draw = roulette.draws.find(d => d.sessionId === spin.sessionId);
    const isNew = !draw;
    if (!draw) draw = newSessionDraw({ id: spin.sessionId, label: spin.sessionLabel });
    const assignments = [...draw.assignments];
    const idx = assignments.findIndex(a => a.playerId === spin.playerId || a.playerName === spin.playerName);
    if (idx < 0) assignments.push({ playerId: spin.playerId, playerName: spin.playerName, ruleIds: [key] });
    else if (spin.replaces) {
      // 引き直しは、前の結果と入れ替える
      const { ruleId } = spin.replaces;
      const { ruleIds } = assignments[idx];
      assignments[idx] = { ...assignments[idx], ruleIds: ruleIds.includes(ruleId) ? ruleIds.map(id => (id === ruleId ? key : id)) : [...ruleIds, key] };
    } else if (!assignments[idx].ruleIds.includes(key)) assignments[idx] = { ...assignments[idx], ruleIds: [...assignments[idx].ruleIds, key] };
    const next: Draw = {
      ...draw,
      assignments,
      ruleSnapshots: { ...draw.ruleSnapshots, [key]: { name: item.title, description: item.description, ...(spin.resultFollowUp ? { followUp: spin.resultFollowUp } : {}), ...(item.card ? { card: item.card } : {}) } },
      announcedAt: undefined,
      updatedAt: now,
    };
    await saveRoulette({
      ...roulette,
      draws: isNew ? [...roulette.draws, next] : roulette.draws.map(d => (d.id === next.id ? next : d)),
    });
  });
  revalidateTournament(t);
  return { ...state, current: { ...spin, applied: true } };
}

const turnRule = (state: WheelState) => ({ spinsPerPlayer: state.spinsPerPlayer ?? DEFAULT_SPINS_PER_PLAYER, snakeOrder: state.snakeOrder === true });

/** 結果を足す。引き直しなら、前の結果と入れ替える */
function addResult(results: FollowUpResult[], result: FollowUpResult, replaceSpinId?: string): FollowUpResult[] {
  return results.some(r => r.spinId === replaceSpinId) ? results.map(r => (r.spinId === replaceSpinId ? result : r)) : [...results, result];
}

/**
 * 結果が付いたあとに、その人の回数が終わっていれば、次の人を選んだ状態にする。
 * 回している間に別の人や回が選ばれていたら、そのままにする。
 */
export async function advanceTurn(t: RouletteTournament, state: WheelState, spin: WheelSpin): Promise<WheelState> {
  const spins = state.spinsPerPlayer ?? DEFAULT_SPINS_PER_PLAYER;
  const sel = state.selection;
  // 続けて行う抽選が終わったら、盤面を元のリストに戻す
  const back = spin.followUpFor ? { ...state, selection: { ...sel, followUpListId: undefined, updatedAt: Date.now() } } : state;
  if (spins === 0) return back;
  const [roulette, season] = await Promise.all([getRoulette(t.id), getSeason(t)]);
  if (sel.playerId !== spin.playerId || sel.sessionId !== spin.sessionId) return back;
  const players = orderPlayers(season?.players ?? [], state.order);
  const progress = turnProgress(roulette.draws, spin.sessionId, players, spins);
  const next = turnAfter(players, progress, turnRule(state), spin.playerId);
  // 折り返しでは、同じ人が続けて回すことがある
  return next && next !== spin.playerId ? { ...state, selection: { ...sel, playerId: next, followUpListId: undefined, updatedAt: Date.now() } } : back;
}

/** 順番・回数・回を変えたあとに、回す人を選び直す */
export async function restartTurn(t: RouletteTournament, state: WheelState): Promise<WheelState> {
  const spins = state.spinsPerPlayer ?? DEFAULT_SPINS_PER_PLAYER;
  if (spins === 0) return state;
  const [roulette, season] = await Promise.all([getRoulette(t.id), getSeason(t)]);
  const players = orderPlayers(season?.players ?? [], state.order);
  const progress = turnProgress(roulette.draws, state.selection.sessionId, players, spins);
  return { ...state, selection: { ...state.selection, playerId: startTurn(players, progress, turnRule(state), state.selection.playerId) } };
}

/**
 * 手動で「続けて抽選」の縛りを追加したあとに、順番の最初の人から引けるようにする。
 * まだ回している途中(全員が終わっていない)なら、いまの順番のまま進める。before は追加する前の結果
 */
export async function startPendingTurn(t: RouletteTournament, sessionId: string, before: Draw[]): Promise<void> {
  await withLock(WHEEL_LOCK(t.id), async () => {
    const state = await getWheel(t.id);
    const spins = state.spinsPerPlayer ?? DEFAULT_SPINS_PER_PLAYER;
    if (spins === 0 || state.selection.sessionId !== sessionId || (state.current && !state.current.applied)) return;
    const [roulette, season] = await Promise.all([getRoulette(t.id), getSeason(t)]);
    const players = orderPlayers(season?.players ?? [], state.order);
    if (firstTurn(players, turnProgress(before, sessionId, players, spins), turnRule(state))) return;
    const playerId = firstTurn(players, turnProgress(roulette.draws, sessionId, players, spins), turnRule(state));
    if (playerId) await saveWheel({ ...state, selection: { ...state.selection, playerId, followUpListId: undefined, updatedAt: Date.now() } });
  });
}

/** 止まらないようにする項目。ルーレットの記録に加えて、手動で追加した縛りに当たる項目も除く */
export function blockedItems(
  state: WheelState, draws: Draw[], listId: string, items: WheelItem[], playerId: string | undefined, sessionId: string | undefined
): string[] {
  const held = heldRules(draws.find(d => d.sessionId === sessionId), playerId, state.avoidCrossDuplicate);
  const picked = excludedFor(listId, items, state.picks, playerId, state.avoidCrossDuplicate);
  return items.filter(i => picked.includes(i.id) || held.has(i.title.trim()) || (i.ruleId && held.has(`rule:${i.ruleId}`))).map(i => i.id);
}

/** それぞれの項目を引いた人の名前。ルーレットの記録に加えて、その回に手動で付いた縛りも見る */
function takenBy(state: WheelState, draws: Draw[], boards: { listId: string; items: WheelItem[]; sessionId?: string }[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const { listId, items, sessionId } of boards) {
    const draw = draws.find(d => d.sessionId === sessionId);
    const held = (draw?.assignments ?? []).map(a => ({ name: a.playerName, rules: heldRules(draw, a.playerId, false) }));
    for (const i of items) {
      const names = [
        ...state.picks.filter(p => p.listId === listId && p.itemId === i.id).map(p => p.playerName),
        ...held.filter(h => h.rules.has(i.title.trim()) || (i.ruleId && h.rules.has(`rule:${i.ruleId}`))).map(h => h.name),
      ];
      if (names.length > 0) out[i.id] = Array.from(new Set([...(out[i.id] ?? []), ...names]));
    }
  }
  return out;
}

/** 全カードのルーレットの、回す前の盤面(どのカードが並ぶかは、回すときに決まる) */
const CARD_PLACEHOLDERS = Array.from({ length: CARD_WHEEL_SIZE }, (_, i) => ({ id: `card-placeholder-${i}`, title: '？', description: '' }));

const sameItems = (a: WheelItem[], b: WheelItem[]) =>
  a.length === b.length && a.every((x, i) => x.id === b[i].id && x.title === b[i].title && x.description === b[i].description && x.textColor === b[i].textColor && x.bgColor === b[i].bgColor);

/** 公開用の状態を作る */
export async function toPublicWheel(t: RouletteTournament, state: WheelState): Promise<PublicWheel> {
  const [ownLists, season, roulette] = await Promise.all([getCurrentLists(), getSeason(t), getRoulette(t.id)]);
  const lists = [...ownLists, { id: CARD_LIST_ID, name: CARD_LIST_NAME, items: CARD_PLACEHOLDERS }];
  const now = Date.now();
  const spin = state.current;
  const sel = state.selection;
  const players = orderPlayers(season?.players ?? [], state.order);
  const spinsPerPlayer = state.spinsPerPlayer ?? DEFAULT_SPINS_PER_PLAYER;

  const followUps = followUpTasks(roulette.draws, season?.sessions ?? []);
  const spinningNow = Boolean(spin && !spinFinished(spin, now));
  // 選んでいる人に続けて行う抽選が残っていれば、次に回すのはそれ
  const nextFollowUp = spinningNow ? undefined : followUps.find(f => !isTaskDone(f) && f.playerId === sel.playerId && f.sessionId === sel.sessionId);
  const followUpList = nextFollowUp && lists.find(l => l.id === (sel.followUpListId ?? nextFollowUp.listId));

  // 回し終わったあとにリストが変わっていたら、回したときの盤面ではなく今の内容を出す
  const spunList = spin && !spinningNow && spin.listId !== CARD_LIST_ID ? lists.find(l => l.id === spin.listId) : undefined;
  const listChanged = Boolean(spin && spunList && !spin.followUpFor && !sameItems(boardItems(spunList.items), spin.items));

  let board: PublicWheel['board'];
  if (followUpList) {
    const items = boardItems(followUpList.items);
    board = {
      listId: followUpList.id,
      listName: followUpList.name,
      items,
      excludedItemIds: excludedFor(followUpList.id, items, state.picks, sel.playerId, state.avoidCrossDuplicate),
    };
  // 回転中、または回したあと選び直していない間は、回したときの盤面を出す(続けて行う抽選では、選んでいるリストは変わらない)
  } else if (spin && (spinningNow || (!listChanged && (spin.followUpFor || sel.listId === spin.listId) && sel.updatedAt <= spin.startedAt))) {
    board = {
      listId: spin.listId,
      listName: spin.listName,
      items: spin.items,
      excludedItemIds: spinningNow
        ? spin.excludedItemIds
        : spin.followUpFor
          ? excludedFor(spin.listId, spin.items, state.picks, spin.playerId, state.avoidCrossDuplicate)
          : blockedItems(state, roulette.draws, spin.listId, spin.items, spin.playerId, spin.sessionId),
    };
  } else if (sel.listId) {
    const list = lists.find(l => l.id === sel.listId);
    if (list) {
      const items = boardItems(list.items);
      board = {
        listId: list.id,
        listName: list.name,
        items,
        excludedItemIds: blockedItems(state, roulette.draws, list.id, items, sel.playerId, sel.sessionId),
      };
    }
  }

  return {
    tournamentId: state.tournamentId,
    tournamentName: season?.name.trim() || t.label,
    avoidCrossDuplicate: state.avoidCrossDuplicate,
    selection: sel,
    picks: state.picks,
    current: spin,
    board,
    takenBy: takenBy(state, roulette.draws, [...(board ? [{ ...board, sessionId: sel.sessionId }] : []), ...(spin ? [spin] : [])]),
    followUps,
    nextFollowUp,
    lists: lists.map(l => ({ id: l.id, name: l.name, count: l.id === CARD_LIST_ID ? cardCount() : boardItems(l.items).length })),
    players: players.map(p => ({ id: p.id, name: p.name, team: p.team })),
    spinsPerPlayer,
    snakeOrder: state.snakeOrder === true,
    progress: turnProgress(roulette.draws, sel.sessionId, players, spinsPerPlayer),
    notifyEach: roulette.notifyEach === true,
    mode: season?.mode,
    teamNames: season?.teamNames,
    sessions: (season?.sessions ?? []).map(s => ({ id: s.id, label: s.label, date: s.date })),
    serverNow: now,
    version: state.version,
  };
}
