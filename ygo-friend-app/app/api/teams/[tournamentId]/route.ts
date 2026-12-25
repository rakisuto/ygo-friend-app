import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { getSeason, withLock } from '@/lib/roulette/store';
import { resolveTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import { applyTeamDraw, deleteTeamDrawPrep, getPublicTeams, getTeamDraw, saveSeason, SEASON_LOCK } from '@/lib/team/server';
import { drawFinished } from '@/lib/team/amida';
import { rebuildMatches, TEAM_KEYS, TEAM_NAME_MAX } from '@/lib/tournament/team';
import type { Season, TeamKey } from '@/app/tournament/types';

type Params = { params: { tournamentId: string } };

// チーム分けの状態(公開。あみだくじを見ている人の画面は、これを数秒おきに読み込む)
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const t = resolveTournament(params.tournamentId);
    const draw = await getTeamDraw(t.id);
    // たどり終わっていれば、ここで大会に反映する(管理者が画面を閉じても反映されるように)
    if (draw && !draw.applied && drawFinished(draw, Date.now())) {
      await withLock(SEASON_LOCK(t.id), () => applyTeamDraw(t));
    }
    return NextResponse.json(await getPublicTeams(t), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}

// 個人戦/チーム戦の切り替え・チーム名・手動のチーム分け(管理者のみ)。対戦カードも合わせて組み直す
export async function PUT(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const t = resolveTournament(params.tournamentId);
    const body = await req.json();
    if (body.mode !== 'individual' && body.mode !== 'team') throw new RouletteError('個人戦かチーム戦かを選んでください');

    const season = await withLock(SEASON_LOCK(t.id), async () => {
      const draw = await getTeamDraw(t.id);
      if (draw && !drawFinished(draw, Date.now())) throw new RouletteError('あみだくじの途中です。終わってから変更してください', 409);
      await applyTeamDraw(t);

      const current = await getSeason(t);
      if (!current) throw new RouletteError('大会のシーズンがまだありません', 404);
      const next: Season = { ...current, mode: body.mode };

      if (body.teamNames) {
        const names = Object.fromEntries(TEAM_KEYS.map(k => [k, String(body.teamNames[k] ?? '').trim()])) as Record<TeamKey, string>;
        if (TEAM_KEYS.some(k => names[k].length > TEAM_NAME_MAX)) throw new RouletteError(`チーム名は${TEAM_NAME_MAX}文字以内にしてください`);
        next.teamNames = names;
      }
      if (body.teams) {
        const teams = body.teams as Record<string, unknown>;
        next.players = current.players.map(p => {
          const team = TEAM_KEYS.find(k => k === teams[p.id]);
          if (!team) throw new RouletteError(`${p.name}さんのチームを選んでください`);
          return { ...p, team };
        });
        if (TEAM_KEYS.some(k => !next.players.some(p => p.team === k))) throw new RouletteError('どちらのチームにも1人以上入れてください');
      }
      const rebuilt = rebuildMatches(next);
      await saveSeason(t, rebuilt);
      if (rebuilt.mode !== 'team') await deleteTeamDrawPrep(t.id);
      return rebuilt;
    });
    return NextResponse.json(season);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
