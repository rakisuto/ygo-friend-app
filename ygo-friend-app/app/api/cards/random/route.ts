import { NextResponse } from 'next/server';
import { drawCards, withText } from '@/lib/cards/source';
import { rouletteErrorResponse } from '@/lib/roulette/api';

export const dynamic = 'force-dynamic';

// 全カードから1枚をランダムに返す
export async function GET() {
  try {
    return NextResponse.json(await withText(drawCards(1)[0]), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
