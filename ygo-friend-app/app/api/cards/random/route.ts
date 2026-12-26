import { randomInt } from 'crypto';
import { NextResponse } from 'next/server';
import { drawCards, withText } from '@/lib/cards/source';
import { rouletteErrorResponse } from '@/lib/roulette/api';
import { CARD_WHEEL_SIZE } from '@/lib/wheel/logic';

export const dynamic = 'force-dynamic';

// 全カードから1枚をランダムに返す。cids は抽選中の演出で並べる候補(引いたカードも含む)
export async function GET() {
  try {
    const cards = drawCards(CARD_WHEEL_SIZE);
    return NextResponse.json({ card: await withText(cards[randomInt(cards.length)]), cids: cards.map(c => c.cid) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
