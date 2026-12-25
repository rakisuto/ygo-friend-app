// チーム分けのサーバー側の処理(サーバー専用)
import { kv } from '@/lib/kv';
import { getSeason } from '@/lib/roulette/store';
import { revalidateTournament } from '@/lib/roulette/api';
import type { RouletteTournament } from '@/lib/tournament/registry';
import type { Season } from '@/app/tournament/types';
import { rebuildMatches } from '@/lib/tournament/team';
import { drawFinished, teamOfStart } from './amida';
import type { PublicTeams, TeamDraw, TeamDrawPrep } from './types';

const drawKey = (tournamentId: string) => `tournament:${tournamentId}:teamDraw`;

const prepKey = (tournamentId: string) => `tournament:${tournamentId}:teamDrawPrep`;

/** シーズンとチーム分けの更新で使うロック */
export const SEASON_LOCK = (tournamentId: string) => `season:${tournamentId}`;

export const getTeamDraw = (tournamentId: string) => kv.get<TeamDraw>(drawKey(tournamentId));
export const saveTeamDraw = (tournamentId: string, draw: TeamDraw) => kv.set(drawKey(tournamentId), draw);
export const getTeamDrawPrep = (tournamentId: string) => kv.get<TeamDrawPrep>(prepKey(tournamentId));
export const saveTeamDrawPrep = (tournamentId: string, prep: TeamDrawPrep) => kv.set(prepKey(tournamentId), prep);
export const deleteTeamDrawPrep = (tournamentId: string) => kv.del(prepKey(tournamentId));
/** 終わったくじと準備中のくじの両方を消す */
export async function deleteTeamDraw(tournamentId: string): Promise<void> {
  await Promise.all([kv.del(drawKey(tournamentId)), deleteTeamDrawPrep(tournamentId)]);
}

export async function saveSeason(t: RouletteTournament, season: Season): Promise<void> {
  await kv.set(t.seasonKey, season);
  revalidateTournament(t);
}

/**
 * たどり終わったあみだくじの結果を、大会のチーム分けに反映する(SEASON_LOCK の中で呼ぶこと)。
 * 結果はサーバーで決まっているので、だれの画面から呼ばれても同じ内容になる。
 */
export async function applyTeamDraw(t: RouletteTournament): Promise<void> {
  const draw = await getTeamDraw(t.id);
  if (!draw || draw.applied || !drawFinished(draw, Date.now())) return;
  const season = await getSeason(t);
  const teams = new Map(draw.players.map((p, i) => [p.id, teamOfStart(draw, i)]));
  // くじのあとにメンバーが変わっていたら反映しない
  if (season?.mode === 'team' && season.players.length === teams.size && season.players.every(p => teams.has(p.id))) {
    await saveSeason(t, rebuildMatches({ ...season, players: season.players.map(p => ({ ...p, team: teams.get(p.id) })) }));
  }
  await saveTeamDraw(t.id, { ...draw, applied: true });
}

export async function getPublicTeams(t: RouletteTournament): Promise<PublicTeams> {
  const [season, draw, prep] = await Promise.all([getSeason(t), getTeamDraw(t.id), getTeamDrawPrep(t.id)]);
  return {
    tournamentId: t.id,
    ready: Boolean(season),
    seasonName: season?.name ?? t.label,
    mode: season?.mode ?? 'individual',
    teamNames: season?.teamNames ?? { A: '', B: '' },
    players: (season?.players ?? []).map(p => ({ id: p.id, name: p.name, team: p.team })),
    draw: draw ?? undefined,
    // 横棒とチームの並びは、始めるまで見せない
    prep: prep ? { seats: prep.seats } : undefined,
    serverNow: Date.now(),
  };
}
