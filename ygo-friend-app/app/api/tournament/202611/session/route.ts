import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { kv } from '@/lib/kv';
import { generateCoinTossSession } from '@/lib/tournament/generator';
import type { Season } from '@/app/tournament/types';

const KEY = 'tournament:season:202611';

// 既存の回(試合結果を含む)には触れずに、末尾へ新しい回を1つ追加する。
// 再生成だと全データが作り直されるため、日程の追加はこちらを使う。
export async function POST(req: NextRequest) {
  const adminPin = process.env.ADMIN_PIN;
  if (!adminPin) {
    return NextResponse.json({ error: 'ADMIN_PIN is not configured on the server' }, { status: 500 });
  }
  if (req.headers.get('x-admin-pin') !== adminPin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { date } = await req.json();
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json({ error: '日付が正しくありません' }, { status: 400 });
    }

    const season = await kv.get<Season>(KEY);
    if (!season) return NextResponse.json({ error: 'Season not found' }, { status: 404 });

    // 回数は既存の session-N の最大値 + 1(id の重複を避ける)
    const maxRound = season.sessions.reduce((max, s) => {
      const n = Number(s.id.replace('session-', ''));
      return Number.isFinite(n) ? Math.max(max, n) : max;
    }, season.sessions.length);
    const session = generateCoinTossSession(season.players, maxRound + 1, date);

    const updated: Season = { ...season, sessions: [...season.sessions, session] };
    await kv.set(KEY, updated);
    revalidatePath('/tournamentlist/archive/202611');
    return NextResponse.json(session);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
