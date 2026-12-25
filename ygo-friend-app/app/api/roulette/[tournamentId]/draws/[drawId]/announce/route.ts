import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { postToDiscord } from '@/lib/discord';
import { getRoulette, getSeason, saveRoulette, withLock, ROULETTE_LOCK } from '@/lib/roulette/store';
import { buildDrawAnnouncement } from '@/lib/roulette/announce';
import { resolveTournament, rouletteErrorResponse, RouletteError } from '@/lib/roulette/api';

type Params = { params: { tournamentId: string; drawId: string } };

// 抽選結果を Discord に投稿する(管理者のみ・全員発表済みの抽選だけ)
export async function POST(req: NextRequest, { params }: Params) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const t = resolveTournament(params.tournamentId);
    const roulette = await getRoulette(t.id);
    const draw = roulette.draws.find(d => d.id === params.drawId);
    if (!draw) throw new RouletteError('抽選が見つかりません', 404);
    if (draw.status !== 'done') throw new RouletteError('全員の発表が終わってから投稿してください');

    const pageUrl = `${req.nextUrl.origin}${t.archivePath}?tab=restriction`;
    const posted = await postToDiscord(buildDrawAnnouncement(draw, pageUrl, (await getSeason(t)) ?? undefined));
    if (!posted.ok) throw new RouletteError(posted.error, 502);

    const saved = await withLock(ROULETTE_LOCK(t.id), async () => {
      const latest = await getRoulette(t.id);
      const now = new Date().toISOString();
      return saveRoulette({
        ...latest,
        draws: latest.draws.map(d => (d.id === draw.id ? { ...d, announcedAt: now } : d)),
      });
    });
    return NextResponse.json(saved);
  } catch (e) {
    return rouletteErrorResponse(e);
  }
}
