import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { requireAdmin } from '@/lib/auth';
import { ensureSeeded } from '@/lib/roulette/seed';
import { getProposals, getRules, saveProposals, saveRules, withLock, LockError, PROPOSALS_LOCK, RULES_LOCK } from '@/lib/roulette/store';
import { MAX_RULES, validateRuleText as validateText } from '@/lib/roulette/draw';
import type { RestrictionRule } from '@/lib/roulette/types';

function errorResponse(e: unknown) {
  if (e instanceof LockError) return NextResponse.json({ error: e.message }, { status: 409 });
  const message = e instanceof Error ? e.message : String(e);
  return NextResponse.json({ error: message }, { status: 500 });
}

// ルール一覧(公開。名前と説明だけなので誰でも読める)
export async function GET() {
  try {
    await ensureSeeded();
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
    // 提出から承認されたルールなら、「みんなの提出」の表示もルールの名前・説明に合わせる
    if (name !== undefined || description !== undefined) {
      await withLock(PROPOSALS_LOCK, async () => {
        const proposals = await getProposals();
        if (!proposals.some(p => p.ruleId === id)) return;
        await saveProposals(proposals.map(p => (p.ruleId === id ? { ...p, name: updated.name, description: updated.description } : p)));
      });
    }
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
