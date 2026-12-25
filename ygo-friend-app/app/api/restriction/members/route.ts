import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { ensureSeeded } from '@/lib/roulette/seed';
import { getMembers, getRules, saveMembers, saveRules, withLock, MEMBERS_LOCK, RULES_LOCK } from '@/lib/roulette/store';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { Member } from '@/lib/roulette/types';

const NAME_MAX = 20;
const MAX_MEMBERS = 50;

function validName(name: unknown): string {
  if (typeof name !== 'string' || !name.trim()) throw new RouletteError('名前を入力してください');
  if (name.trim().length > NAME_MAX) throw new RouletteError(`名前は${NAME_MAX}文字以内にしてください`);
  return name.trim();
}

/** Discord のユーザーID。<@123…> の形で貼り付けられても受け付ける。空なら登録を外す */
function validDiscordId(value: unknown): string | undefined {
  if (value === null || value === '') return undefined;
  const id = typeof value === 'string' ? value.trim().replace(/^<@!?(\d+)>$/, '$1') : '';
  if (!/^\d{17,20}$/.test(id)) {
    throw new RouletteError('Discord の「ユーザーID」(17〜20桁の数字)を入力してください。表示名やユーザー名ではメンションできません');
  }
  return id;
}

// メンバー一覧(公開。ルール提出ページの名前の選択肢)。Discord の ID は管理画面用(?all=1)にだけ返す
export async function GET(req: NextRequest) {
  try {
    await ensureSeeded();
    const members = await getMembers();
    const all = req.nextUrl.searchParams.get('all');
    return NextResponse.json(all ? members : members.map(({ id, name, createdAt }) => ({ id, name, createdAt })), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 追加
export async function POST(req: NextRequest) {
  try {
    const name = validName((await req.json()).name);
    const members = await withLock(MEMBERS_LOCK, async () => {
      const list = await getMembers();
      if (list.length >= MAX_MEMBERS) throw new RouletteError(`メンバーは${MAX_MEMBERS}人までです`);
      if (list.some(m => m.name === name)) throw new RouletteError('同じ名前のメンバーがすでにいます');
      const next = [...list, { id: uuidv4(), name, createdAt: new Date().toISOString() }];
      await saveMembers(next);
      return next;
    });
    return NextResponse.json(members);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 名前・アイコン・Discord の ID の変更(送られてきたものだけを変える)
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const patch: Partial<Member> = {};
    if ('name' in body) patch.name = validName(body.name);
    if ('discordId' in body) patch.discordId = validDiscordId(body.discordId);
    if ('iconId' in body) patch.iconId = typeof body.iconId === 'string' && body.iconId ? body.iconId : undefined;
    const { name } = patch;
    const members = await withLock(MEMBERS_LOCK, async () => {
      const list = await getMembers();
      if (!list.some(m => m.id === body.id)) throw new RouletteError('メンバーが見つかりません', 404);
      if (name && list.some(m => m.name === name && m.id !== body.id)) throw new RouletteError('同じ名前のメンバーがすでにいます');
      const next = list.map(m => (m.id === body.id ? { ...m, ...patch } : m));
      await saveMembers(next);
      if (!name) return next;
      // そのメンバーが登録したルールの表示名も新しい名前にする
      await withLock(RULES_LOCK, async () => {
        const rules = await getRules();
        if (!rules.some(r => r.memberId === body.id)) return;
        await saveRules(rules.map(r => (r.memberId === body.id ? { ...r, proposedBy: name } : r)));
      });
      return next;
    });
    return NextResponse.json(members);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 削除。提出済みのルールは、提出時の名前のまま残る
export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id');
    const members = await withLock(MEMBERS_LOCK, async () => {
      const list = await getMembers();
      if (!list.some(m => m.id === id)) throw new RouletteError('メンバーが見つかりません', 404);
      const next = list.filter(m => m.id !== id);
      await saveMembers(next);
      return next;
    });
    return NextResponse.json(members);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
