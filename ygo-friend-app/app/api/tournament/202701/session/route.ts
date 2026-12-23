import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { kv } from '@/lib/kv';
import { requireAdmin } from '@/lib/auth';
import { generateCoinTossSession } from '@/lib/tournament/generator';
import { isTeamBattle } from '@/lib/tournament/team';
import { withLock } from '@/lib/roulette/store';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import { SEASON_LOCK } from '@/lib/team/server';
import type { Season } from '@/app/tournament/types';

const KEY = 'tournament:season:202701';

// 既存の回(試合結果を含む)には触れずに、末尾へ新しい回を1つ追加する。
// 再生成だと全データが作り直されるため、日程の追加はこちらを使う。
export async function POST(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  try {
    const { date } = await req.json();
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json({ error: '日付が正しくありません' }, { status: 400 });
    }

    const session = await withLock(SEASON_LOCK('202701'), async () => {
      const season = await kv.get<Season>(KEY);
      if (!season) throw new RouletteError('Season not found', 404);

      // 回数は既存の session-N の最大値 + 1(id の重複を避ける)
      const maxRound = season.sessions.reduce((max, s) => {
        const n = Number(s.id.replace('session-', ''));
        return Number.isFinite(n) ? Math.max(max, n) : max;
      }, season.sessions.length);
      const added = generateCoinTossSession(season.players, maxRound + 1, date, isTeamBattle(season));
      await kv.set(KEY, { ...season, sessions: [...season.sessions, added] });
      return added;
    });
    revalidatePath('/tournamentlist/archive/202701');
    return NextResponse.json(session);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
