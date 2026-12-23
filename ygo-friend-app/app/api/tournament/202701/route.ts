import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { kv } from '@/lib/kv';
import { requireAdmin } from '@/lib/auth';
import { withLock } from '@/lib/roulette/store';
import { deleteTeamDraw, SEASON_LOCK } from '@/lib/team/server';
import type { Season } from '@/app/tournament/types';

const KEY = 'tournament:season:202701';

export async function GET() {
  try {
    const season = await kv.get<Season>(KEY);
    return NextResponse.json(season ?? null);
  } catch {
    return NextResponse.json(null);
  }
}

export async function POST(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const season: Season = await req.json();
    await withLock(SEASON_LOCK('202701'), async () => {
      await kv.set(KEY, season);
      // メンバーが作り直されるので、前のあみだくじは消す
      await deleteTeamDraw('202701');
    });
    revalidatePath('/tournamentlist/archive/202701');
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('KV save error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const patch: Partial<Season> = await req.json();
    const found = await withLock(SEASON_LOCK('202701'), async () => {
      const season = await kv.get<Season>(KEY);
      if (!season) return false;
      const teamOf = new Map(season.players.map(p => [p.id, p.team]));
      await kv.set(KEY, {
        ...season,
        ...patch,
        // 個人戦/チーム戦・チーム分けは /api/teams だけで変える(開いたままの古い画面からの保存で戻らないように)
        mode: season.mode,
        teamNames: season.teamNames,
        players: (patch.players ?? season.players).map(p => ({ ...p, team: teamOf.get(p.id) })),
      });
      return true;
    });
    if (!found) return NextResponse.json({ error: 'Season not found' }, { status: 404 });
    revalidatePath('/tournamentlist/archive/202701');
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    await withLock(SEASON_LOCK('202701'), async () => {
      await kv.del(KEY);
      await deleteTeamDraw('202701');
    });
    revalidatePath('/tournamentlist/archive/202701');
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
