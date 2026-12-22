import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { getMembers, getRules, saveRules, withLock, RULES_LOCK } from '@/lib/roulette/store';
import { ensureSeeded } from '@/lib/roulette/seed';
import { MAX_RULES, validateRuleText } from '@/lib/roulette/draw';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import type { RestrictionRule } from '@/lib/roulette/types';

// メンバーによるルールの登録(PIN 不要)。登録したらそのまま正式なルールになる
export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    const body = await req.json();
    const description = typeof body.description === 'string' ? body.description : '';
    const invalid = validateRuleText(body.name, description);
    if (invalid) throw new RouletteError(invalid);
    const member = (await getMembers()).find(m => m.id === body.memberId);
    if (!member) throw new RouletteError('メンバーが見つかりません。名前を選び直してください', 404);

    const created = await withLock(RULES_LOCK, async () => {
      const rules = await getRules();
      if (rules.filter(r => !r.archived).length >= MAX_RULES) {
        throw new RouletteError(`ルールは全部で${MAX_RULES}個までです。不要なルールを整理してから登録してください`);
      }
      const now = new Date().toISOString();
      const rule: RestrictionRule = {
        id: uuidv4(),
        name: body.name.trim(),
        description: description.trim(),
        memberId: member.id,
        proposedBy: member.name,
        createdAt: now,
        updatedAt: now,
      };
      await saveRules([...rules, rule]);
      return rule;
    });
    return NextResponse.json(created);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
