import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';

// 管理者 PIN が正しいかだけを確認する(縛りルール関連の管理画面のログイン用)
export async function POST(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  return NextResponse.json({ ok: true });
}
