import { NextRequest, NextResponse } from 'next/server';
import { randomInt } from 'crypto';
import { requireAdmin } from '@/lib/auth';
import { getRoulette, getRules, getSeason, saveRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { drawAssignments, validateSettings } from '@/lib/roulette/draw';
import { resolveTournament, revalidateTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { Draw, RuleSnapshot, TournamentRoulette } from '@/lib/roulette/types';

type Params = { params: { tournamentId: string; drawId: string } };

type Action =
  | { action: 'revealNext' }
  | { action: 'revealAll' }
  | { action: 'redraw' }
  | { action: 'redrawPlayer'; playerId: string }
  | { action: 'update'; label?: string; sessionId?: string | null };

function findDraw(roulette: TournamentRoulette, drawId: string): { draw: Draw; index: number } {
  const index = roulette.draws.findIndex(d => d.id === drawId);
  if (index < 0) throw new RouletteError('抽選が見つかりません', 404);
  return { draw: roulette.draws[index], index };
}

/**
 * 再抽選・削除は最新の抽選だけ。
 * 「前回分を除外」の設定があるため、古い抽選を変えると、その後の抽選の前提が崩れてしまう。
 */
function assertLatest(roulette: TournamentRoulette, index: number) {
  // ルーレット(円盤)の結果は数えない
  const latest = roulette.draws.reduce((last, d, i) => (d.source === 'wheel' ? last : i), -1);
  if (index !== latest) throw new RouletteError('再抽選・削除ができるのは最新の抽選だけです');
}

/** その抽選より前の、最後の抽選(ルーレットの結果を除く) */
function previousDraw(roulette: TournamentRoulette, index: number): Draw | undefined {
  return roulette.draws.slice(0, index).filter(d => d.source !== 'wheel').at(-1);
}

// 発表・再抽選・ラベル変更(管理者のみ)
export async function PATCH(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const t = resolveTournament(params.tournamentId);
    const body = (await req.json()) as Action;

    const saved = await withLock(ROULETTE_LOCK(t.id), async () => {
      const roulette = await getRoulette(t.id);
      const { draw, index } = findDraw(roulette, params.drawId);
      const now = new Date().toISOString();
      let next: Draw;

      switch (body.action) {
        case 'revealNext': {
          const revealedCount = Math.min(draw.revealedCount + 1, draw.assignments.length);
          next = { ...draw, revealedCount, status: revealedCount >= draw.assignments.length ? 'done' : 'live' };
          break;
        }
        case 'revealAll':
          next = { ...draw, revealedCount: draw.assignments.length, status: 'done' };
          break;
        case 'redraw':
        case 'redrawPlayer': {
          if (draw.source === 'wheel') throw new RouletteError('ルーレットの結果は再抽選できません。ルーレット画面で回し直してください');
          assertLatest(roulette, index);
          const [rules, season] = await Promise.all([getRules(), getSeason(t)]);
          if (!season) throw new RouletteError('大会のシーズンが見つかりません');
          const activeRules = rules.filter(r => !r.archived);
          // 設定のあとで削除されたルールは、抽選の対象から外す
          const activeIds = new Set(activeRules.map(r => r.id));
          const settings = { ...roulette.settings, ruleIds: roulette.settings.ruleIds.filter(id => activeIds.has(id)) };
          const invalid = validateSettings(settings, activeRules.map(r => r.id), season.players.map(p => p.id));
          if (invalid) throw new RouletteError(`抽選設定を見直してください: ${invalid}`);
          const previous = previousDraw(roulette, index);
          const ruleSnapshots: Record<string, RuleSnapshot> = { ...draw.ruleSnapshots };
          for (const id of settings.ruleIds) {
            const r = activeRules.find(ar => ar.id === id)!;
            ruleSnapshots[id] = { name: r.name, description: r.description };
          }

          if (body.action === 'redraw') {
            // 全員を引き直す(現在の設定で)。発表もやり直す。
            const players = settings.targetPlayerIds.map(id => {
              const p = season.players.find(sp => sp.id === id)!;
              return { id: p.id, name: p.name };
            });
            const result = drawAssignments({ players, pool: settings.ruleIds, settings, previous, rand: randomInt });
            if (!result.ok) throw new RouletteError(result.error);
            next = {
              ...draw, assignments: result.assignments, settingsSnapshot: settings, ruleSnapshots,
              revealedCount: 0, status: 'live', announcedAt: undefined,
            };
          } else {
            // 1人だけ引き直す(ほかの人の結果はそのまま)。発表の状態もそのまま。
            const target = draw.assignments.find(a => a.playerId === body.playerId);
            if (!target) throw new RouletteError('この抽選の対象ではないプレイヤーです');
            const fixed = draw.assignments.filter(a => a.playerId !== body.playerId);
            const result = drawAssignments({
              players: [{ id: target.playerId, name: target.playerName }],
              pool: settings.ruleIds, settings, previous, fixed, rand: randomInt,
            });
            if (!result.ok) throw new RouletteError(result.error);
            next = {
              ...draw,
              assignments: draw.assignments.map(a => (a.playerId === body.playerId ? result.assignments[0] : a)),
              ruleSnapshots, announcedAt: undefined,
            };
          }
          break;
        }
        case 'update': {
          let sessionId = draw.sessionId;
          if (body.sessionId !== undefined) {
            if (body.sessionId) {
              const season = await getSeason(t);
              if (!season?.sessions.some(s => s.id === body.sessionId)) throw new RouletteError('指定した回が見つかりません');
            }
            sessionId = body.sessionId || undefined;
          }
          const label = typeof body.label === 'string' && body.label.trim() ? body.label.trim().slice(0, 40) : draw.label;
          next = { ...draw, label, sessionId };
          break;
        }
        default:
          throw new RouletteError('操作の指定が正しくありません');
      }

      next = { ...next, updatedAt: now };
      return saveRoulette({ ...roulette, draws: roulette.draws.map((d, i) => (i === index ? next : d)) });
    });
    revalidateTournament(t);
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 抽選の削除(管理者のみ・最新の抽選だけ)
export async function DELETE(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const t = resolveTournament(params.tournamentId);
    const saved = await withLock(ROULETTE_LOCK(t.id), async () => {
      const roulette = await getRoulette(t.id);
      const { draw, index } = findDraw(roulette, params.drawId);
      // ルーレットの結果はいつでも削除できる
      if (draw.source !== 'wheel') assertLatest(roulette, index);
      return saveRoulette({ ...roulette, draws: roulette.draws.filter((_, i) => i !== index) });
    });
    revalidateTournament(t);
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
