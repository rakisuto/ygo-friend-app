import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { withLock } from '@/lib/roulette/store';
import { resolveTournament, rouletteErrorResponse } from '@/lib/roulette/api';
import { getWheel, saveWheel, WHEEL_LOCK } from '@/lib/wheel/store';
import { applySpin, toPublicWheel } from '@/lib/wheel/server';

type Params = { params: { tournamentId: string } };

// 止まった結果を大会の縛りルールに反映する(管理者のみ。管理者の画面が止まったときに呼ぶ)
export async function POST(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const t = resolveTournament(params.tournamentId);
    const saved = await withLock(WHEEL_LOCK(t.id), async () => {
      const state = await getWheel(t.id);
      const next = await applySpin(t, state);
      return next === state ? state : saveWheel(next);
    });
    return NextResponse.json(await toPublicWheel(t, saved));
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
