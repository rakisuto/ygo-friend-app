import { NextRequest, NextResponse } from 'next/server';
import { getRoulette, getRules, getSeason, saveRoulette, toPublicRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { validateSettings } from '@/lib/roulette/draw';
import { resolveTournament, revalidateTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { RouletteSettings } from '@/lib/roulette/types';

type Params = { params: { tournamentId: string } };

export const dynamic = 'force-dynamic';

// 発表済みの結果だけを返す。?all=1 を付けると、管理画面用に設定と全結果(未発表を含む)を返す。
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const roulette = await getRoulette(t.id);
    if (req.nextUrl.searchParams.get('all')) return NextResponse.json(roulette);
    return NextResponse.json(toPublicRoulette(roulette), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 抽選設定の保存。設定はこれからの抽選に使われ、過去の抽選結果は変わらない。
export async function PUT(req: NextRequest, { params }: Params) {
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

// 1人の抽選が終わるたびに Discord に通知するかの切り替え
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const { notifyEach } = await req.json();
    if (typeof notifyEach !== 'boolean') throw new RouletteError('通知の設定が正しくありません');
    const saved = await withLock(ROULETTE_LOCK(t.id), async () => saveRoulette({ ...(await getRoulette(t.id)), notifyEach }));
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
