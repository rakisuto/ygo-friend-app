import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { CARD_LIST_ID, MAX_CARDS_PER_RULE } from '@/lib/cards/types';
import { validateRuleText } from '@/lib/roulette/draw';
import { newSessionDraw, withoutEmptyDraws } from '@/lib/roulette/draws';
import { getRoulette, getRules, getSeason, saveRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { resolveTournament, revalidateTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import { startPendingTurn } from '@/lib/wheel/server';
import type { Assignment, RuleSnapshot } from '@/lib/roulette/types';

type Params = { params: { tournamentId: string } };

/** 追加する縛り。ruleId なら登録済みの縛りルール、なければその場で入力した内容(cards はそのあと全カードから引く枚数) */
async function ruleToAdd(body: { ruleId?: unknown; name?: unknown; description?: unknown; cards?: unknown }): Promise<{ key: string; snapshot: RuleSnapshot }> {
  if (body.ruleId) {
    const rule = (await getRules()).find(r => r.id === body.ruleId && !r.archived);
    if (!rule) throw new RouletteError('縛りルールが見つかりません。削除された可能性があります', 404);
    return { key: `rule:${rule.id}`, snapshot: { name: rule.name, description: rule.description, ...(rule.followUp ? { followUp: rule.followUp } : {}) } };
  }
  const { name, description = '' } = body;
  const invalid = validateRuleText(name, description);
  if (invalid) throw new RouletteError(invalid);
  const cards = Number(body.cards ?? 0);
  if (!Number.isInteger(cards) || cards < 0 || cards > MAX_CARDS_PER_RULE) throw new RouletteError(`カードは${MAX_CARDS_PER_RULE}枚までです`);
  return {
    key: `manual:${uuidv4()}`,
    snapshot: { name: String(name).trim(), description: String(description).trim(), ...(cards > 0 ? { followUp: { listId: CARD_LIST_ID, count: cards } } : {}) },
  };
}

// 縛りを手動で追加する(回していなくてもよい)。playerIds の全員に同じ縛りを付ける。すでに同じ名前の縛りがある人には付けない
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const body = await req.json();
    const season = await getSeason(t);
    const session = season?.sessions.find(s => s.id === body.sessionId);
    if (!session) throw new RouletteError('回が見つかりません。選び直してください');
    const players = (season?.players ?? []).filter(p => Array.isArray(body.playerIds) && body.playerIds.includes(p.id));
    if (players.length === 0) throw new RouletteError('メンバーを選んでください');
    const { key, snapshot } = await ruleToAdd(body);

    const before = await getRoulette(t.id);
    const saved = await withLock(ROULETTE_LOCK(t.id), async () => {
      const roulette = await getRoulette(t.id);
      const existing = roulette.draws.find(d => d.sessionId === session.id);
      const draw = existing ?? newSessionDraw(session);
      const assignments: Assignment[] = [...draw.assignments];
      let added = 0;
      for (const p of players) {
        const idx = assignments.findIndex(a => a.playerId === p.id || a.playerName === p.name);
        const a = assignments[idx] ?? { playerId: p.id, playerName: p.name, ruleIds: [] };
        if (a.ruleIds.some(id => id === key || draw.ruleSnapshots[id]?.name === snapshot.name)) continue;
        const next = { ...a, ruleIds: [...a.ruleIds, key] };
        if (idx < 0) assignments.push(next);
        else assignments[idx] = next;
        added++;
      }
      if (added === 0) throw new RouletteError(`「${snapshot.name}」は、すでに付いています`);
      const next = { ...draw, assignments, ruleSnapshots: { ...draw.ruleSnapshots, [key]: snapshot }, announcedAt: undefined, updatedAt: new Date().toISOString() };
      return saveRoulette({ ...roulette, draws: existing ? roulette.draws.map(d => (d.id === next.id ? next : d)) : [...roulette.draws, next] });
    });
    if (snapshot.followUp) await startPendingTurn(t, session.id, before.draws);
    revalidateTournament(t);
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 1人の縛りを1つ外す(続けて行った抽選の結果も一緒に外れる)
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const { drawId, playerId, ruleId } = await req.json();
    const saved = await withLock(ROULETTE_LOCK(t.id), async () => {
      const roulette = await getRoulette(t.id);
      const draw = roulette.draws.find(d => d.id === drawId);
      if (!draw?.assignments.some(a => a.playerId === playerId && a.ruleIds.includes(ruleId))) throw new RouletteError('縛りが見つかりません。もう外されている可能性があります', 404);
      const assignments = draw.assignments.map(a => {
        if (a.playerId !== playerId) return a;
        const { [ruleId]: _removed, ...followUps } = a.followUps ?? {};
        return { ...a, ruleIds: a.ruleIds.filter(id => id !== ruleId), followUps };
      }).filter(a => a.ruleIds.length > 0);
      const next = { ...draw, assignments, announcedAt: undefined, updatedAt: new Date().toISOString() };
      return saveRoulette({ ...roulette, draws: withoutEmptyDraws(roulette.draws.map(d => (d.id === drawId ? next : d))) });
    });
    revalidateTournament(t);
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
