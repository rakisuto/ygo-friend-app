import { NextRequest, NextResponse } from 'next/server';
import { randomInt } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { requireAdmin } from '@/lib/auth';
import { getSeason, withLock } from '@/lib/roulette/store';
import { resolveTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import { applyTeamDraw, getPublicTeams, getTeamDraw, saveTeamDraw, SEASON_LOCK } from '@/lib/team/server';
import { balancedSlots, drawDuration, drawFinished, randomRungs } from '@/lib/team/amida';
import type { AmidaStyle } from '@/lib/team/types';

type Params = { params: { tournamentId: string } };

// あみだくじを始める(管理者のみ)。形と結果はここで決め、たどり終わったら大会に反映される
export async function POST(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const t = resolveTournament(params.tournamentId);
    const body = await req.json().catch(() => ({}));
    const style: AmidaStyle = body.style === 'each' ? 'each' : 'all';

    await withLock(SEASON_LOCK(t.id), async () => {
      const draw = await getTeamDraw(t.id);
      if (draw && !drawFinished(draw, Date.now())) throw new RouletteError('あみだくじの途中です。終わってからもう一度お試しください', 409);
      await applyTeamDraw(t);

      const season = await getSeason(t);
      if (!season) throw new RouletteError('大会のシーズンがまだありません', 404);
      if (season.mode !== 'team') throw new RouletteError('個人戦に設定されています。大会の管理画面でチーム戦に切り替えてください');
      const players = season.players.map(p => ({ id: p.id, name: p.name }));
      if (players.length < 2) throw new RouletteError('メンバーが2人以上必要です');

      await saveTeamDraw(t.id, {
        id: uuidv4(),
        players,
        ...randomRungs(players.length, max => randomInt(max)),
        slots: balancedSlots(players.length, max => randomInt(max)),
        style,
        startedAt: Date.now(),
        durationMs: drawDuration(style, players.length),
        applied: false,
      });
    });
    return NextResponse.json(await getPublicTeams(t));
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
