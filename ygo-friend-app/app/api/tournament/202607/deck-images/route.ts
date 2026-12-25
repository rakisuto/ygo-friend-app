import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { kv } from '@/lib/kv';
import type { DeckImageMap } from '@/app/tournament/types';

const KEY = 'tournament:202607:deckImages';

export async function GET() {
  try {
    const map = await kv.get<DeckImageMap>(KEY);
    return NextResponse.json(map ?? {});
  } catch {
    return NextResponse.json({});
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { deckName, presetId } = await req.json() as { deckName: string; presetId: string | null };
    const current = (await kv.get<DeckImageMap>(KEY)) ?? {};
    if (presetId) {
      current[deckName] = presetId;
    } else {
      delete current[deckName];
    }
    await kv.set(KEY, current);
    revalidatePath('/tournamentlist/archive/202607');
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
