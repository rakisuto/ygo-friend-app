// ルーレットのサーバー側の処理(サーバー専用)
import { getRoulette, getSeason, saveRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { revalidateTournament } from '@/lib/roulette/api';
import type { RouletteTournament } from '@/lib/tournament/registry';
import type { Draw, RouletteSettings } from '@/lib/roulette/types';
import { getWheelLists } from './store';
import { followUpTasks } from '@/lib/roulette/followup';
import { boardItems, excludedFor, wheelRuleKey } from './logic';
import type { PublicWheel, WheelSpin, WheelState } from './types';

/** 止まり終わったか(画面の演出が終わる少し前から確定扱いにする) */
export function spinFinished(spin: WheelSpin, now = Date.now()): boolean {
  return now >= spin.startedAt + spin.durationMs - 500;
}

const EMPTY_SETTINGS: RouletteSettings = {
  ruleIds: [], targetPlayerIds: [], rulesPerPlayer: 1, allowCrossPlayerDuplicate: true, excludePrevious: 'off',
};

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
      const result = { spinId: spin.id, listName: spin.listName, title: item.title, description: item.description };
      // 回している間に抽選が削除・再抽選されていたら、付ける先がないので何もしない
      await saveRoulette({
        ...roulette,
        draws: roulette.draws.map(d => (d.id !== target.drawId ? d : {
          ...d,
          assignments: d.assignments.map(a => (a.playerId === target.playerId && a.ruleIds.includes(target.ruleId)
            ? { ...a, followUps: { ...a.followUps, [target.ruleId]: result } }
            : a)),
          announcedAt: undefined,
          updatedAt: now,
        })),
      });
      return;
    }

    let draw = roulette.draws.find(d => d.source === 'wheel' && d.sessionId === spin.sessionId);
    const isNew = !draw;
    if (!draw) {
      draw = {
        id: `wheel-${spin.sessionId}-${Date.now()}`,
        label: `${spin.sessionLabel} ルーレット`,
        sessionId: spin.sessionId,
        source: 'wheel',
        status: 'done',
        revealedCount: 0,
        assignments: [],
        settingsSnapshot: EMPTY_SETTINGS,
        ruleSnapshots: {},
        createdAt: now,
        updatedAt: now,
      };
    }
    const assignments = [...draw.assignments];
    const idx = assignments.findIndex(a => a.playerId === spin.playerId || a.playerName === spin.playerName);
    if (idx < 0) assignments.push({ playerId: spin.playerId, playerName: spin.playerName, ruleIds: [key] });
    else if (!assignments[idx].ruleIds.includes(key)) assignments[idx] = { ...assignments[idx], ruleIds: [...assignments[idx].ruleIds, key] };
    const next: Draw = {
      ...draw,
      assignments,
      revealedCount: assignments.length,
      status: 'done',
      ruleSnapshots: { ...draw.ruleSnapshots, [key]: { name: item.title, description: item.description, ...(spin.resultFollowUp ? { followUp: spin.resultFollowUp } : {}) } },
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

/** 公開用の状態を作る */
export async function toPublicWheel(t: RouletteTournament, state: WheelState): Promise<PublicWheel> {
  const [lists, season, roulette] = await Promise.all([getWheelLists(), getSeason(t), getRoulette(t.id)]);
  const now = Date.now();
  const spin = state.current;
  const sel = state.selection;

  let board: PublicWheel['board'];
  // 回転中、または回したあと選び直していない間は、回したときの盤面を出す(続けて行う抽選では、選んでいるリストは変わらない)
  if (spin && (!spinFinished(spin, now) || ((spin.followUpFor || sel.listId === spin.listId) && sel.updatedAt <= spin.startedAt))) {
    board = {
      listId: spin.listId,
      listName: spin.listName,
      items: spin.items,
      excludedItemIds: spinFinished(spin, now)
        ? excludedFor(spin.listId, spin.items, state.picks, spin.playerId, state.avoidCrossDuplicate)
        : spin.excludedItemIds,
    };
  } else if (sel.listId) {
    const list = lists.find(l => l.id === sel.listId);
    if (list) {
      const items = boardItems(list.items);
      board = {
        listId: list.id,
        listName: list.name,
        items,
        excludedItemIds: excludedFor(list.id, items, state.picks, sel.playerId, state.avoidCrossDuplicate),
      };
    }
  }

  return {
    tournamentId: state.tournamentId,
    avoidCrossDuplicate: state.avoidCrossDuplicate,
    selection: sel,
    picks: state.picks,
    current: spin,
    board,
    followUps: followUpTasks(roulette.draws, season?.sessions ?? []),
    lists: lists.map(l => ({ id: l.id, name: l.name, count: boardItems(l.items).length })),
    players: (season?.players ?? []).map(p => ({ id: p.id, name: p.name, team: p.team })),
    mode: season?.mode,
    teamNames: season?.teamNames,
    sessions: (season?.sessions ?? []).map(s => ({ id: s.id, label: s.label, date: s.date })),
    serverNow: now,
    version: state.version,
  };
}
