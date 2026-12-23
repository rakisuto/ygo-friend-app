import { NextRequest, NextResponse } from 'next/server';
import { randomInt } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { requireAdmin } from '@/lib/auth';
import { getRoulette, getRules, getSeason, saveRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { drawAssignments, validateSettings } from '@/lib/roulette/draw';
import { resolveTournament, revalidateTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { Draw, RuleSnapshot } from '@/lib/roulette/types';

type Params = { params: { tournamentId: string } };

// 新しい抽選を作る(管理者のみ)。結果はこの時点でサーバーが決めて保存し、発表は1人ずつ/まとめて行う。
export async function POST(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const t = resolveTournament(params.tournamentId);
    const body = await req.json().catch(() => ({}));
    const label = typeof body.label === 'string' && body.label.trim() ? body.label.trim().slice(0, 40) : '';
    const sessionId = typeof body.sessionId === 'string' && body.sessionId ? body.sessionId : undefined;

    const [rules, season] = await Promise.all([getRules(), getSeason(t)]);
    if (!season) throw new RouletteError('先に大会のシーズンを生成してください');
    if (sessionId && !season.sessions.some(s => s.id === sessionId)) throw new RouletteError('指定した回が見つかりません');

    const created = await withLock(ROULETTE_LOCK(t.id), async () => {
      const roulette = await getRoulette(t.id);
      const activeRules = rules.filter(r => !r.archived);
      // 設定のあとで削除されたルールは、抽選の対象から外す
      const activeIds = new Set(activeRules.map(r => r.id));
      const settings = { ...roulette.settings, ruleIds: roulette.settings.ruleIds.filter(id => activeIds.has(id)) };
      const invalid = validateSettings(settings, activeRules.map(r => r.id), season.players.map(p => p.id));
      if (invalid) throw new RouletteError(`抽選設定を見直してください: ${invalid}`);

      // ルーレット(円盤)の結果は「前回の抽選」として扱わない
      const previous = roulette.draws.filter(d => d.source !== 'wheel').at(-1);
      if (previous && previous.status === 'live') {
        throw new RouletteError('前の抽選の発表が終わっていません。先に全員を発表してください');
      }

      const players = settings.targetPlayerIds.map(id => {
        const p = season.players.find(sp => sp.id === id)!;
        return { id: p.id, name: p.name };
      });
      const result = drawAssignments({ players, pool: settings.ruleIds, settings, previous, rand: randomInt });
      if (!result.ok) throw new RouletteError(result.error);

      const ruleSnapshots: Record<string, RuleSnapshot> = {};
      for (const id of settings.ruleIds) {
        const r = activeRules.find(ar => ar.id === id)!;
        ruleSnapshots[id] = { name: r.name, description: r.description };
      }
      const sessionLabel = sessionId ? season.sessions.find(s => s.id === sessionId)?.label : undefined;
      const now = new Date().toISOString();
      const draw: Draw = {
        id: uuidv4(),
        label: label || `${sessionLabel ?? `抽選${roulette.draws.length + 1}`} 縛りルール`,
        sessionId,
        status: 'live',
        revealedCount: 0,
        assignments: result.assignments,
        settingsSnapshot: settings,
        ruleSnapshots,
        createdAt: now,
        updatedAt: now,
      };
      return saveRoulette({ ...roulette, draws: [...roulette.draws, draw] });
    });
    revalidateTournament(t);
    return NextResponse.json(created);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
