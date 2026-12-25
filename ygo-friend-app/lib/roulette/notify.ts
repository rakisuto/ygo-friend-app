// 1人の抽選が終わったときの Discord への通知(サーバー専用)
import { postToDiscord } from '@/lib/discord';
import type { RouletteTournament } from '@/lib/tournament/registry';
import { getWheel } from '@/lib/wheel/store';
import { DEFAULT_SPINS_PER_PLAYER } from '@/lib/wheel/turns';
import type { WheelSpin } from '@/lib/wheel/types';
import { buildPlayerNotice } from './announce';
import { isFollowUpPending } from './followup';
import { getMembers, getRoulette, getSeason, saveRoulette, withLock, ROULETTE_LOCK } from './store';
import type { Assignment, TournamentRoulette } from './types';

/** 通知した内容の控え。引き直しなどで結果が変わったら、もう一度通知するために使う */
const signature = (a: Assignment) => a.ruleIds.map(id => `${id}=${a.followUps?.[id]?.spinId ?? ''}`).join(',');

export type NotifyResult = { sent: number; error?: string };

/**
 * 抽選が終わった人の結果を Discord に通知する。
 * 発表前の人、続けて行う抽選が残っている人、同じ内容を通知済みの人には送らない。
 * 先に「通知済み」と控えてから送るので、同時に呼ばれても二重には届かない。送れなければ控えを戻す。
 * force(画面のボタンから送るとき)なら、自動通知がオフでも、通知済みでも送る。
 */
export async function notifyFinished(
  t: RouletteTournament,
  target: { drawId: string; playerIds?: string[]; force?: boolean },
  origin: string
): Promise<NotifyResult> {
  const { drawId, playerIds, force = false } = target;
  const minCount = (await getWheel(t.id)).spinsPerPlayer ?? DEFAULT_SPINS_PER_PLAYER;

  const claimed = await withLock(ROULETTE_LOCK(t.id), async () => {
    const roulette = await getRoulette(t.id);
    const draw = roulette.draws.find(d => d.id === drawId);
    if (!draw || (!force && roulette.notifyEach === false)) return null;
    const notified = draw.notified ?? {};
    const list = draw.assignments.slice(0, draw.revealedCount).filter(a => {
      if (playerIds && !playerIds.includes(a.playerId)) return false;
      if (a.ruleIds.length === 0) return false;
      if (force) return true;
      if (a.ruleIds.some(id => isFollowUpPending(draw.ruleSnapshots[id], a, id))) return false;
      if (draw.source === 'wheel' && (minCount === 0 || a.ruleIds.length < minCount)) return false;
      return notified[a.playerId] !== signature(a);
    });
    if (list.length === 0) return null;
    const marks = Object.fromEntries(list.map(a => [a.playerId, signature(a)]));
    await saveRoulette(withNotified(roulette, drawId, { ...notified, ...marks }));
    return { draw, list, marks, before: notified };
  });
  if (!claimed) return { sent: 0 };

  const { draw, list, marks, before } = claimed;
  const [members, season] = await Promise.all([getMembers(), getSeason(t)]);
  const notice = buildPlayerNotice(draw, list, {
    sessionLabel: season?.sessions.find(s => s.id === draw.sessionId)?.label,
    discordIdOf: name => members.find(m => m.name === name)?.discordId,
    isChange: a => before[a.playerId] !== undefined && before[a.playerId] !== signature(a),
    pageUrl: `${origin}${t.archivePath}?tab=restriction`,
  });
  const posted = await postToDiscord(notice.content, notice.mentionIds);
  if (posted.ok) return { sent: list.length };

  await withLock(ROULETTE_LOCK(t.id), async () => {
    const roulette = await getRoulette(t.id);
    const notified = { ...roulette.draws.find(d => d.id === drawId)?.notified };
    for (const [id, mark] of Object.entries(marks)) {
      if (notified[id] !== mark) continue;
      if (before[id] === undefined) delete notified[id];
      else notified[id] = before[id];
    }
    await saveRoulette(withNotified(roulette, drawId, notified));
  });
  return { sent: 0, error: posted.error };
}

function withNotified(roulette: TournamentRoulette, drawId: string, notified: Record<string, string>): TournamentRoulette {
  return { ...roulette, draws: roulette.draws.map(d => (d.id === drawId ? { ...d, notified } : d)) };
}

/** ルーレットが止まって結果が付いたあとに呼ぶ。その人の抽選が終わっていれば通知する(失敗しても抽選は止めない) */
export async function notifyAfterSpin(t: RouletteTournament, spin: WheelSpin, origin: string): Promise<string | undefined> {
  try {
    const { draws } = await getRoulette(t.id);
    const draw = spin.followUpFor
      ? draws.find(d => d.id === spin.followUpFor!.drawId)
      : draws.find(d => d.source === 'wheel' && d.sessionId === spin.sessionId);
    const a = draw?.assignments.find(x => x.playerId === spin.playerId) ?? draw?.assignments.find(x => x.playerName === spin.playerName);
    if (!draw || !a) return undefined;
    return (await notifyFinished(t, { drawId: draw.id, playerIds: [a.playerId] }, origin)).error;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
