import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { requireAdmin } from '@/lib/auth';
import { ensureSeeded } from '@/lib/roulette/seed';
import {
  getMembers, getProposals, getRules, saveMembers, saveProposals, saveRules, withLock, MEMBERS_LOCK, PROPOSALS_LOCK, RULES_LOCK,
} from '@/lib/roulette/store';
import { rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';

const NAME_MAX = 20;
const MAX_MEMBERS = 50;

function validName(name: unknown): string {
  if (typeof name !== 'string' || !name.trim()) throw new RouletteError('名前を入力してください');
  if (name.trim().length > NAME_MAX) throw new RouletteError(`名前は${NAME_MAX}文字以内にしてください`);
  return name.trim();
}

// メンバー一覧(公開。ルール提出ページの名前の選択肢)
export async function GET() {
  try {
    await ensureSeeded();
    return NextResponse.json(await getMembers(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 追加(管理者のみ)
export async function POST(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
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

// 名前の変更(管理者のみ)
export async function PUT(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const body = await req.json();
    const name = validName(body.name);
    const members = await withLock(MEMBERS_LOCK, async () => {
      const list = await getMembers();
      if (!list.some(m => m.id === body.id)) throw new RouletteError('メンバーが見つかりません', 404);
      if (list.some(m => m.name === name && m.id !== body.id)) throw new RouletteError('同じ名前のメンバーがすでにいます');
      const oldName = list.find(m => m.id === body.id)!.name;
      const next = list.map(m => (m.id === body.id ? { ...m, name } : m));
      await saveMembers(next);
      // 提出したルール・採用ルールの提出者の表示も新しい名前にする
      await withLock(PROPOSALS_LOCK, () =>
        withLock(RULES_LOCK, async () => {
          const proposals = await getProposals();
          const ruleIds = new Set(proposals.filter(p => p.memberId === body.id).map(p => p.ruleId).filter(Boolean));
          await saveProposals(proposals.map(p => (p.memberId === body.id ? { ...p, memberName: name } : p)));
          const rules = await getRules();
          await saveRules(rules.map(r => (ruleIds.has(r.id) || r.proposedBy === oldName ? { ...r, proposedBy: name } : r)));
        })
      );
      return next;
    });
    return NextResponse.json(members);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 削除(管理者のみ)。提出済みのルールは、提出時の名前のまま残る
export async function DELETE(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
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
