import { NextRequest, NextResponse } from 'next/server';

/**
 * 縛りルール関連の管理画面・API の PIN。
 * 環境変数ではなく、ここに固定で書いている(プレビュー環境でもそのまま使えるように)。
 * 次回大会(202701)の API もこの PIN を使う。既存の大会(5月・7月・11月)は、これまでどおり環境変数 ADMIN_PIN を使う。
 */
export const ROULETTE_ADMIN_PIN = '1111';

/**
 * 管理者 PIN の照合。問題があればそのまま返すレスポンスを、問題が無ければ null を返す。
 * 使い方: const denied = requireAdmin(req); if (denied) return denied;
 */
export function requireAdmin(req: NextRequest): NextResponse | null {
  if (!isAdmin(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}

export function isAdmin(req: NextRequest): boolean {
  return req.headers.get('x-admin-pin') === ROULETTE_ADMIN_PIN;
}
