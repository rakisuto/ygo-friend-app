import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { kv } from '@/lib/kv';
import { requireAdmin } from '@/lib/auth';
import type { Season } from '@/app/tournament/types';

const KEY = 'tournament:season:202701';

export async function PATCH(
  req: NextRequest,
  { params }: { params: { sessionId: string } }
) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  try {
    const season = await kv.get<Season>(KEY);
    if (!season) {
      return NextResponse.json({ error: 'Season not found' }, { status: 404 });
    }

    const patch = await req.json();
    season.sessions = season.sessions.map(s =>
      s.id === params.sessionId ? { ...s, ...patch } : s
    );
    await kv.set(KEY, season);
    revalidatePath('/tournamentlist/archive/202701');
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
