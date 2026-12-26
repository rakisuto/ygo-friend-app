import { NextRequest, NextResponse } from 'next/server';
import { fallbackImageUrl, findCard, officialImage } from '@/lib/cards/source';

type Params = { params: { cid: string } };

export const dynamic = 'force-dynamic';

// 公式サイトの日本語版の画像を返す。読めないときだけ、YGOPRODeck の画像(英語版)に回す
export async function GET(_req: NextRequest, { params }: Params) {
  const card = findCard(Number(params.cid));
  if (!card) return new NextResponse(null, { status: 404 });
  const image = await officialImage(card.cid);
  if (image) {
    // 画像は変わらないので、公式サイトに何度も読みに行かないように長く残す
    return new NextResponse(image, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=2592000, s-maxage=31536000' } });
  }
  const fallback = fallbackImageUrl(card.cid);
  return fallback
    ? NextResponse.redirect(fallback, { headers: { 'Cache-Control': 'no-store' } })
    : new NextResponse(null, { status: 502, headers: { 'Cache-Control': 'no-store' } });
}
