import { NextRequest, NextResponse } from 'next/server';

/**
 * 管理者 PIN の照合。問題があればそのまま返すレスポンスを、問題が無ければ null を返す。
 * 使い方: const denied = requireAdmin(req); if (denied) return denied;
 */
export function requireAdmin(req: NextRequest): NextResponse | null {
  const adminPin = process.env.ADMIN_PIN;
  if (!adminPin) {
    return NextResponse.json({ error: 'ADMIN_PIN is not configured on the server' }, { status: 500 });
  }
  if (req.headers.get('x-admin-pin') !== adminPin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}

export function isAdmin(req: NextRequest): boolean {
  const adminPin = process.env.ADMIN_PIN;
  return Boolean(adminPin) && req.headers.get('x-admin-pin') === adminPin;
}
