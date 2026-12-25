import { NextResponse } from 'next/server';
import { kv } from '@/lib/kv';
import { getMembers } from '@/lib/roulette/store';
import { rouletteErrorResponse } from '@/lib/roulette/api';
import { DECK_IMAGE_LIBRARY_KEY } from '@/lib/tournament/deckImages';
import type { DeckImageLayer, DeckImageLibrary } from '@/app/tournament/types';

export const dynamic = 'force-dynamic';

// プレイヤー名 → アイコン(画像ライブラリの画像)。大会の参加者とは名前で結び付ける
export async function GET() {
  try {
    const [members, library] = await Promise.all([getMembers(), kv.get<DeckImageLibrary>(DECK_IMAGE_LIBRARY_KEY)]);
    const icons: Record<string, DeckImageLayer[]> = {};
    for (const m of members) {
      const layers = m.iconId && library?.find(p => p.id === m.iconId)?.layers;
      if (layers && layers.length > 0) icons[m.name] = layers;
    }
    return NextResponse.json(icons, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
