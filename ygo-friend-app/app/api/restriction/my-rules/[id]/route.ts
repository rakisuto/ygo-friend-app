import { NextRequest, NextResponse } from 'next/server';
import { getRules, saveRules, withLock, RULES_LOCK } from '@/lib/roulette/store';
import { validateRuleText } from '@/lib/roulette/draw';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { RestrictionRule } from '@/lib/roulette/types';

type Params = { params: { id: string } };

/** 本人が登録したルールか(選んだメンバーと違う人のルールを、うっかり書き換えないための確認) */
function findOwn(rules: RestrictionRule[], id: string, memberId: unknown): RestrictionRule {
  const rule = rules.find(r => r.id === id && !r.archived);
  if (!rule) throw new RouletteError('ルールが見つかりません。削除された可能性があります', 404);
  if (!rule.memberId || rule.memberId !== memberId) throw new RouletteError('ほかのメンバーのルールは変更できません', 403);
  return rule;
}

// 編集(PIN 不要)。自動保存で呼ばれる
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const body = await req.json();
    const updated = await withLock(RULES_LOCK, async () => {
      const rules = await getRules();
      const rule = findOwn(rules, params.id, body.memberId);
      const name = typeof body.name === 'string' ? body.name : rule.name;
      const description = typeof body.description === 'string' ? body.description : rule.description;
      const invalid = validateRuleText(name, description);
      if (invalid) throw new RouletteError(invalid);
      const next: RestrictionRule = { ...rule, name: name.trim(), description: description.trim(), updatedAt: new Date().toISOString() };
      await saveRules(rules.map(r => (r.id === rule.id ? next : r)));
      return next;
    });
    return NextResponse.json(updated);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 削除(PIN 不要)。管理者画面の「削除したルール」に移り、そこから元に戻せる。過去の抽選結果の表示は残る
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const memberId = req.nextUrl.searchParams.get('memberId');
    await withLock(RULES_LOCK, async () => {
      const rules = await getRules();
      const rule = findOwn(rules, params.id, memberId);
      const now = new Date().toISOString();
      await saveRules(rules.map(r => (r.id === rule.id ? { ...r, archived: true, updatedAt: now } : r)));
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
