import { NextRequest, NextResponse } from 'next/server';
import { randomInt } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { requireAdmin } from '@/lib/auth';
import { getSeason, withLock } from '@/lib/roulette/store';
import { resolveTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';
import {
  applyTeamDraw, deleteTeamDrawPrep, getPublicTeams, getTeamDraw, getTeamDrawPrep, saveTeamDraw, saveTeamDrawPrep, SEASON_LOCK,
} from '@/lib/team/server';
import { balancedSlots, drawDuration, drawFinished, randomRungs } from '@/lib/team/amida';
import type { AmidaStyle } from '@/lib/team/types';

type Params = { params: { tournamentId: string } };

const random = (max: number) => randomInt(max);

/**
 * あみだくじの操作(管理者のみ)
 * - prepare: くじを用意する(まだ始まらない) / cancel: 準備をやめる
 * - seat   : seat 番目の線に playerId の人を置く(null で空ける。ほかの線にいた人なら入れ替える)
 * - fill   : まだ線を選んでいない人を、空いている線にランダムに置く
 * - start  : 始める(全員の線が決まっているときだけ)。たどり終わったら大会に反映される
 */
export async function POST(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const t = resolveTournament(params.tournamentId);
    const body = await req.json().catch(() => ({}));

    await withLock(SEASON_LOCK(t.id), async () => {
      if (body.action === 'cancel') return deleteTeamDrawPrep(t.id);

      const draw = await getTeamDraw(t.id);
      if (draw && !drawFinished(draw, Date.now())) throw new RouletteError('あみだくじの途中です。終わってからもう一度お試しください', 409);
      await applyTeamDraw(t);

      const season = await getSeason(t);
      if (!season) throw new RouletteError('大会のシーズンがまだありません', 404);
      if (season.mode !== 'team') throw new RouletteError('個人戦に設定されています。大会の管理画面でチーム戦に切り替えてください');
      const { players } = season;
      if (players.length < 2) throw new RouletteError('メンバーが2人以上必要です');

      if (body.action === 'prepare') {
        return saveTeamDrawPrep(t.id, {
          ...randomRungs(players.length, random),
          slots: balancedSlots(players.length, random),
          seats: players.map(() => null),
        });
      }

      const prep = await getTeamDrawPrep(t.id);
      if (!prep) throw new RouletteError('先にあみだくじを準備してください', 409);
      const seats = [...prep.seats];

      if (body.action === 'seat') {
        const { seat, playerId } = body;
        if (!Number.isInteger(seat) || seat < 0 || seat >= seats.length) throw new RouletteError('線を選んでください');
        if (playerId !== null && !players.some(p => p.id === playerId)) throw new RouletteError('メンバーが見つかりません。選び直してください');
        const from = playerId === null ? -1 : seats.indexOf(playerId);
        if (from >= 0) seats[from] = seats[seat];
        seats[seat] = playerId;
        return saveTeamDrawPrep(t.id, { ...prep, seats });
      }
      if (body.action === 'fill') {
        const rest = players.filter(p => !seats.includes(p.id)).map(p => p.id);
        const filled = seats.map(id => id ?? rest.splice(random(rest.length), 1)[0]);
        return saveTeamDrawPrep(t.id, { ...prep, seats: filled });
      }
      if (body.action !== 'start') throw new RouletteError('操作の内容が正しくありません');

      const ordered = seats.map(id => players.find(p => p.id === id));
      if (ordered.length !== players.length || ordered.some(p => !p)) throw new RouletteError('全員の線を選んでからスタートしてください');
      const style: AmidaStyle = body.style === 'each' ? 'each' : 'all';
      await saveTeamDraw(t.id, {
        id: uuidv4(),
        players: ordered.map(p => ({ id: p!.id, name: p!.name })),
        rows: prep.rows,
        rungs: prep.rungs,
        slots: prep.slots,
        style,
        startedAt: Date.now(),
        durationMs: drawDuration(style, players.length),
        applied: false,
      });
      await deleteTeamDrawPrep(t.id);
    });
    return NextResponse.json(await getPublicTeams(t));
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
