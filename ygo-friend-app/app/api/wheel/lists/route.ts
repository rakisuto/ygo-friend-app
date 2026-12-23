import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { requireAdmin } from '@/lib/auth';
import { withLock } from '@/lib/roulette/store';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import { getWheelLists, saveWheelLists, WHEEL_LISTS_LOCK } from '@/lib/wheel/store';
import { validateList, WHEEL_MAX_LISTS } from '@/lib/wheel/logic';
import type { WheelList } from '@/lib/wheel/types';

// リスト一覧(公開)
export async function GET() {
  try {
    return NextResponse.json(await getWheelLists(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// リストの作成(管理者のみ)。items を渡すと、その内容で作る(縛りルールからの作成など)
export async function POST(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const body = await req.json();
    const items = Array.isArray(body.items)
      ? body.items.map((i: Record<string, unknown>) => ({ ...i, id: uuidv4() }))
      : [];
    const v = validateList(body.name, items);
    if (!v.ok) throw new RouletteError(v.error);
    const created = await withLock(WHEEL_LISTS_LOCK, async () => {
      const lists = await getWheelLists();
      if (lists.length >= WHEEL_MAX_LISTS) throw new RouletteError(`リストは${WHEEL_MAX_LISTS}個までです`);
      const now = new Date().toISOString();
      const list: WheelList = { id: uuidv4(), name: v.name, items: v.items, createdAt: now, updatedAt: now };
      await saveWheelLists([...lists, list]);
      return list;
    });
    return NextResponse.json(created);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// リストの保存(管理者のみ。名前と項目をまるごと置き換える。自動保存で呼ばれる)
export async function PUT(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const body = await req.json();
    const v = validateList(body.name, body.items);
    if (!v.ok) throw new RouletteError(v.error);
    const saved = await withLock(WHEEL_LISTS_LOCK, async () => {
      const lists = await getWheelLists();
      const target = lists.find(l => l.id === body.id);
      if (!target) throw new RouletteError('リストが見つかりません。削除された可能性があります', 404);
      const next: WheelList = { ...target, name: v.name, items: v.items, updatedAt: new Date().toISOString() };
      await saveWheelLists(lists.map(l => (l.id === next.id ? next : l)));
      return next;
    });
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// リストの削除(管理者のみ)。これまでの結果の表示は、回した時点の内容で残る
export async function DELETE(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const id = req.nextUrl.searchParams.get('id');
    await withLock(WHEEL_LISTS_LOCK, async () => {
      const lists = await getWheelLists();
      if (!lists.some(l => l.id === id)) throw new RouletteError('リストが見つかりません', 404);
      await saveWheelLists(lists.filter(l => l.id !== id));
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
