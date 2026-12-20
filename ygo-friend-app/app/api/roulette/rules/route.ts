import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { requireAdmin } from '@/lib/auth';
import { getRules, saveRules, withLock, LockError, RULES_LOCK } from '@/lib/roulette/store';
import { MAX_RULES } from '@/lib/roulette/draw';
import type { RestrictionRule } from '@/lib/roulette/types';

const NAME_MAX = 40;
const DESCRIPTION_MAX = 500;

function errorResponse(e: unknown) {
  if (e instanceof LockError) return NextResponse.json({ error: e.message }, { status: 409 });
  const message = e instanceof Error ? e.message : String(e);
  return NextResponse.json({ error: message }, { status: 500 });
}

function validateText(name: unknown, description: unknown): string | null {
  if (typeof name !== 'string' || !name.trim()) return 'ルール名を入力してください';
  if (name.trim().length > NAME_MAX) return `ルール名は${NAME_MAX}文字以内にしてください`;
  if (typeof description !== 'string') return '説明の形式が正しくありません';
  if (description.length > DESCRIPTION_MAX) return `説明は${DESCRIPTION_MAX}文字以内にしてください`;
  return null;
}

// ルール一覧(公開。名前と説明だけなので誰でも読める)
export async function GET() {
  try {
    return NextResponse.json(await getRules());
  } catch (e) {
    return errorResponse(e);
  }
}

// 追加
export async function POST(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const { name, description = '' } = await req.json();
    const invalid = validateText(name, description);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

    const created = await withLock(RULES_LOCK, async () => {
      const rules = await getRules();
      if (rules.filter(r => !r.archived).length >= MAX_RULES) {
        throw new RangeError(`ルールは${MAX_RULES}個までです。不要なルールを削除してください`);
      }
      const now = new Date().toISOString();
      const rule: RestrictionRule = { id: uuidv4(), name: name.trim(), description: description.trim(), createdAt: now, updatedAt: now };
      await saveRules([...rules, rule]);
      return rule;
    });
    return NextResponse.json(created);
  } catch (e) {
    if (e instanceof RangeError) return NextResponse.json({ error: e.message }, { status: 400 });
    return errorResponse(e);
  }
}

// 編集・削除の取り消し
export async function PUT(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const body = await req.json();
    const { id, name, description, archived } = body as Partial<RestrictionRule>;
    if (typeof id !== 'string') return NextResponse.json({ error: 'id がありません' }, { status: 400 });
    if (name !== undefined || description !== undefined) {
      const invalid = validateText(name, description ?? '');
      if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
    }

    const updated = await withLock(RULES_LOCK, async () => {
      const rules = await getRules();
      const target = rules.find(r => r.id === id);
      if (!target) throw new ReferenceError('ルールが見つかりません');
      if (archived === false && target.archived && rules.filter(r => !r.archived).length >= MAX_RULES) {
        throw new RangeError(`ルールは${MAX_RULES}個までです。不要なルールを削除してください`);
      }
      const next: RestrictionRule = {
        ...target,
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(description !== undefined ? { description: description.trim() } : {}),
        ...(archived !== undefined ? { archived: Boolean(archived) } : {}),
        updatedAt: new Date().toISOString(),
      };
      await saveRules(rules.map(r => (r.id === id ? next : r)));
      return next;
    });
    return NextResponse.json(updated);
  } catch (e) {
    if (e instanceof RangeError) return NextResponse.json({ error: e.message }, { status: 400 });
    if (e instanceof ReferenceError) return NextResponse.json({ error: e.message }, { status: 404 });
    return errorResponse(e);
  }
}

// 削除(論理削除。過去の抽選結果は抽選時点の内容で表示され続ける)
export async function DELETE(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id がありません' }, { status: 400 });
  try {
    await withLock(RULES_LOCK, async () => {
      const rules = await getRules();
      if (!rules.some(r => r.id === id)) throw new ReferenceError('ルールが見つかりません');
      const now = new Date().toISOString();
      await saveRules(rules.map(r => (r.id === id ? { ...r, archived: true, updatedAt: now } : r)));
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ReferenceError) return NextResponse.json({ error: e.message }, { status: 404 });
    return errorResponse(e);
  }
}
