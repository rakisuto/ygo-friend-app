import { kv } from '@/lib/kv';
import type { Season, DeckImageMap, DeckImageLibrary } from '@/app/tournament/types';
import { getRoulette, toPublicRoulette } from '@/lib/roulette/store';
import type { PublicRoulette } from '@/lib/roulette/types';
import { isTeamBattle, TEAM_KEYS, teamLabel } from '@/lib/tournament/team';
import PlayerName from '@/app/components/PlayerName';
import ArchiveTabs, { type Tab } from './ArchiveTabs';

export const revalidate = 0;

const VALID_TABS: Tab[] = ['description', 'restriction', 'result', 'player', 'overall'];

function parseTab(raw: string | undefined): Tab {
  if (raw && (VALID_TABS as string[]).includes(raw)) return raw as Tab;
  return 'result';
}

interface PageProps {
  searchParams: Promise<{ tab?: string }>;
}

export default async function Archive202701Page({ searchParams }: PageProps) {
  const { tab: rawTab } = await searchParams;
  const activeTab = parseTab(rawTab);

  let season: Season | null = null;
  let deckImages: DeckImageMap = {};
  let deckImageLibrary: DeckImageLibrary = [];
  let roulette: PublicRoulette | null = null;
  let connectionError = false;
  try {
    season = await kv.get<Season>('tournament:season:202701');
  } catch {
    // 「データが無い」と区別するため、接続エラーとして表示する
    connectionError = true;
  }
  // デッキ画像は2026年7月大会で登録したものを読み取り専用で共有する(同名デッキなら画像が出る)
  try {
    deckImages = (await kv.get<DeckImageMap>('tournament:202607:deckImages')) ?? {};
  } catch {
    // KV接続エラー時は空として扱う
  }
  try {
    deckImageLibrary = (await kv.get<DeckImageLibrary>('tournament:202607:deckImageLibrary')) ?? [];
  } catch {
    // KV接続エラー時は空として扱う
  }

  // 縛りルールの抽選結果(まだ発表していない人の結果は含めない)
  try {
    roulette = toPublicRoulette(await getRoulette('202701'));
  } catch {
    // KV接続エラー時は抽選なしとして扱う
  }

  return (
    <main className="page-main">
      <div style={{ marginBottom: '1.25rem' }}>
        <h1 className="reisho" style={{ fontSize: 'clamp(1.4rem, 5vw, 1.8rem)', fontWeight: 'bold', color: '#fff', textShadow: '0 2px 8px rgba(0,0,0,0.7)' }}>
          {season?.name || '次回大会(仮)'}
        </h1>
        {season && (
          <div style={{ color: 'rgba(255,255,255,0.9)', fontSize: '0.875rem', marginTop: '0.5rem', textShadow: '0 1px 4px rgba(0,0,0,0.6)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {(isTeamBattle(season)
              ? TEAM_KEYS.map(k => ({ label: teamLabel(season!, k), players: season!.players.filter(p => p.team === k) }))
              : [{ label: '参加プレイヤー', players: season.players }]
            ).map(group => (
              <div key={group.label} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 14px' }}>
                <span>{group.label}:</span>
                {group.players.map(p => <PlayerName key={p.id} name={p.name} size={28} />)}
              </div>
            ))}
          </div>
        )}
      </div>

      {season ? (
        <ArchiveTabs season={season} activeTab={activeTab} deckImages={deckImages} deckImageLibrary={deckImageLibrary} roulette={roulette} />
      ) : (
        <p style={{ color: 'rgba(255,255,255,0.85)', textShadow: '0 1px 4px rgba(0,0,0,0.6)' }}>
          {connectionError
            ? 'データベースに接続できません。しばらくしてからもう一度お試しください。'
            : 'スケジュールはまだ生成されていません。'}
        </p>
      )}
    </main>
  );
}
