import { NextRequest, NextResponse } from 'next/server';
import { postToDiscord } from '@/lib/discord';
import { getMembers } from '@/lib/roulette/store';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';

// メンションが届くかを確かめるための、試しの投稿
export async function POST(req: NextRequest) {
  try {
    const { id } = await req.json();
    const member = (await getMembers()).find(m => m.id === id);
    if (!member) throw new RouletteError('メンバーが見つかりません', 404);
    if (!member.discordId) throw new RouletteError('先に Discord のユーザーID を登録してください');
    const posted = await postToDiscord(`🔔 <@${member.discordId}> ${member.name}さんへのメンションのテストです`, [member.discordId]);
    if (!posted.ok) throw new RouletteError(posted.error, 502);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
