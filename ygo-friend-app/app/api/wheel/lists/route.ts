import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { getRules, withLock } from '@/lib/roulette/store';
import { ensureSeeded } from '@/lib/roulette/seed';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import { isRuleList, withCurrentRules } from '@/lib/wheel/rule-list';
import { getCurrentLists, getWheelLists, saveWheelLists, WHEEL_LISTS_LOCK } from '@/lib/wheel/store';
import { validateList, WHEEL_MAX_LISTS } from '@/lib/wheel/logic';
import type { WheelList } from '@/lib/wheel/types';

export const dynamic = 'force-dynamic';

// リスト一覧(公開)
export async function GET() {
  try {
    await ensureSeeded();
    return NextResponse.json(await getCurrentLists(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// リストの作成。items を渡すと、その内容で作る(縛りルールからの作成など)
export async function POST(req: NextRequest) {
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
      const list: WheelList = { id: uuidv4(), name: v.name, items: v.items, ...(body.syncRules === true ? { syncRules: true } : {}), createdAt: now, updatedAt: now };
      await saveWheelLists([...lists, list]);
      return list;
    });
    return NextResponse.json(withCurrentRules(created, await getRules()));
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// リストの保存(名前と項目をまるごと置き換える。自動保存で呼ばれる)
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const v = validateList(body.name, body.items);
    if (!v.ok) throw new RouletteError(v.error);
    const saved = await withLock(WHEEL_LISTS_LOCK, async () => {
      const lists = await getWheelLists();
      const target = lists.find(l => l.id === body.id);
      if (!target) throw new RouletteError('リストが見つかりません。削除された可能性があります', 404);
      const next: WheelList = { ...target, name: v.name, items: v.items, syncRules: isRuleList(target), updatedAt: new Date().toISOString() };
      await saveWheelLists(lists.map(l => (l.id === next.id ? next : l)));
      return next;
    });
    return NextResponse.json(withCurrentRules(saved, await getRules()));
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// リストの削除。これまでの結果の表示は、回した時点の内容で残る
export async function DELETE(req: NextRequest) {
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
