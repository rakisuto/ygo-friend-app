// ルーレット API の共通処理(サーバー専用)
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { findRouletteTournament, type RouletteTournament } from '@/lib/tournament/registry';
import { LockError } from './store';

/** 業務上のエラー(画面にそのまま表示する) */
export class RouletteError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export function resolveTournament(id: string): RouletteTournament {
  const t = findRouletteTournament(id);
  if (!t) throw new RouletteError('ルーレットが紐付いていない大会です', 404);
  return t;
}

export function rouletteErrorResponse(e: unknown) {
  if (e instanceof RouletteError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof LockError) return NextResponse.json({ error: e.message }, { status: 409 });
  const message = e instanceof Error ? e.message : String(e);
  console.error('roulette error:', message);
  return NextResponse.json({ error: message }, { status: 500 });
}

export function revalidateTournament(t: RouletteTournament) {
  revalidatePath(t.archivePath);
}
