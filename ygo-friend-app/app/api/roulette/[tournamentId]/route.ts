import { NextRequest, NextResponse } from 'next/server';
import { isAdmin, requireAdmin } from '@/lib/auth';
import { getRoulette, getRules, getSeason, saveRoulette, toPublicRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { validateSettings } from '@/lib/roulette/draw';
import { resolveTournament, revalidateTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { RouletteSettings } from '@/lib/roulette/types';

type Params = { params: { tournamentId: string } };

export const dynamic = 'force-dynamic';

// 公開: 発表済みの結果だけを返す。管理者(PIN付き): 設定と全結果を返す。
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const roulette = await getRoulette(t.id);
    if (isAdmin(req)) return NextResponse.json(roulette);
    return NextResponse.json(toPublicRoulette(roulette), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 抽選設定の保存(管理者のみ)。設定はこれからの抽選に使われ、過去の抽選結果は変わらない。
export async function PUT(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const t = resolveTournament(params.tournamentId);
    const body = await req.json();
    const settings: RouletteSettings = {
      ruleIds: body.ruleIds,
      targetPlayerIds: body.targetPlayerIds,
      rulesPerPlayer: Number(body.rulesPerPlayer),
      allowCrossPlayerDuplicate: body.allowCrossPlayerDuplicate,
      excludePrevious: body.excludePrevious,
    };
    const [rules, season] = await Promise.all([getRules(), getSeason(t)]);
    if (!season) throw new RouletteError('先に大会のシーズンを生成してください');
    const invalid = validateSettings(settings, rules.filter(r => !r.archived).map(r => r.id), season.players.map(p => p.id));
    if (invalid) throw new RouletteError(invalid);

    const saved = await withLock(ROULETTE_LOCK(t.id), async () => {
      const roulette = await getRoulette(t.id);
      return saveRoulette({ ...roulette, settings });
    });
    revalidateTournament(t);
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
