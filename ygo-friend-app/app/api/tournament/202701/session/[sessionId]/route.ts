import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { kv } from '@/lib/kv';
import { requireAdmin } from '@/lib/auth';
import { pairKey } from '@/lib/tournament/generator';
import { withLock } from '@/lib/roulette/store';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import { SEASON_LOCK } from '@/lib/team/server';
import type { Match, Season } from '@/app/tournament/types';

const KEY = 'tournament:season:202701';

const pairsOf = (matches: Match[]) => matches.map(pairKey).sort().join(',');

export async function PATCH(
  req: NextRequest,
  { params }: { params: { sessionId: string } }
) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  try {
    const patch = await req.json();
    await withLock(SEASON_LOCK('202701'), async () => {
      const season = await kv.get<Season>(KEY);
      if (!season) throw new RouletteError('Season not found', 404);

      // チーム分けで対戦カードが変わったあとに、開いたままの古い画面から上書きされるのを防ぐ
      const target = season.sessions.find(s => s.id === params.sessionId);
      if (target && patch.matches && pairsOf(patch.matches) !== pairsOf(target.matches)) {
        throw new RouletteError('チーム分けなどで対戦カードが変わっています。ページを読み込み直してください', 409);
      }

      season.sessions = season.sessions.map(s =>
        s.id === params.sessionId ? { ...s, ...patch } : s
      );
      await kv.set(KEY, season);
    });
    revalidatePath('/tournamentlist/archive/202701');
    return NextResponse.json({ ok: true });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
