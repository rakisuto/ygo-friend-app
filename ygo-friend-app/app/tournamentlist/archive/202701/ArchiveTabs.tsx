'use client';

import { useRouter, usePathname } from 'next/navigation';
import type { Season, DeckImageMap, DeckImageLibrary } from '@/app/tournament/types';
import type { PublicRoulette } from '@/lib/roulette/types';
import DescriptionTabContent from '../202607/DescriptionTabContent';
import RoundRobinSessionTabs from '../202611/RoundRobinSessionTabs';
import PlayerStatsContent from '../202611/PlayerStatsContent';
import OverallStatsContent from '../202611/OverallStatsContent';
import TeamScoreboard from '../../components/TeamScoreboard';
import RestrictionTab from '../../components/restriction/RestrictionTab';
import SessionRestrictionCard from '../../components/restriction/SessionRestrictionCard';
import { useLiveRoulette } from '../../components/restriction/useLiveRoulette';
import { useMyPlayerName } from '../../components/restriction/shared';
import { confirmedSeason, maskUnconfirmed } from '@/lib/tournament/points';

export type Tab = 'description' | 'restriction' | 'result' | 'player' | 'overall';

const TOURNAMENT_ID = '202701';

const TABS: { key: Tab; label: string }[] = [
  { key: 'description', label: '大会概要' },
  { key: 'restriction', label: '⛓️ 縛りルール' },
  { key: 'result', label: '大会結果' },
  { key: 'player', label: 'プレイヤー成績' },
  { key: 'overall', label: '総合成績' },
];

interface Props {
  season: Season;
  activeTab: Tab;
  deckImages?: DeckImageMap;
  deckImageLibrary?: DeckImageLibrary;
  roulette: PublicRoulette | null;
}

export default function ArchiveTabs({ season, activeTab, deckImages, deckImageLibrary, roulette: initialRoulette }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  // 縛りルールの抽選結果(発表中はリアルタイムに更新される)
  const roulette = useLiveRoulette(TOURNAMENT_ID, initialRoulette);
  const [myName] = useMyPlayerName();
  /** その回に紐付いた最新の抽選 */
  // その回の縛り(自動抽選・ルーレットの両方)
  const drawsForSession = (sessionId: string) => (roulette?.draws ?? []).filter(d => d.sessionId === sessionId);

  // 確定した試合だけを順位・勝ち点・成績に反映する。
  // 試合表には未確定の試合の対戦カードも出すが、勝者は確定するまで未定として表示する。
  const viewSeason = maskUnconfirmed(season);
  const statSeason = confirmedSeason(season);

  const handleTabChange = (tab: Tab) => {
    router.push(`${pathname}?tab=${tab}`);
  };

  return (
    <div>
      {/* タブバー */}
      <div
        className="tab-scroll"
        style={{
          background: 'rgba(0,0,0,0.45)',
          backdropFilter: 'blur(6px)',
          borderRadius: '10px',
          marginBottom: '20px',
          padding: '4px',
        }}
      >
        <div style={{ display: 'flex', gap: '4px', width: 'max-content', minWidth: '100%' }}>
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => handleTabChange(key)}
              style={{
                padding: '10px 16px',
                background: activeTab === key ? 'rgba(255,255,255,0.2)' : 'transparent',
                border: 'none',
                borderBottom: activeTab === key ? '2px solid #93c5fd' : '2px solid transparent',
                cursor: 'pointer',
                borderRadius: '6px',
                flexShrink: 0,
              }}
            >
              <div style={{
                fontSize: '0.875rem',
                fontWeight: 700,
                color: activeTab === key ? '#fff' : 'rgba(255,255,255,0.7)',
                whiteSpace: 'nowrap',
                textShadow: '0 1px 3px rgba(0,0,0,0.5)',
              }}>
                {label}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* タブコンテンツ */}
      {activeTab === 'description' && <DescriptionTabContent description={season.description} />}
      {activeTab === 'restriction' && <RestrictionTab roulette={roulette} season={season} />}
      {(activeTab === 'result' || activeTab === 'overall') && (
        <TeamScoreboard season={statSeason} tournamentId={TOURNAMENT_ID} showSessions={activeTab === 'overall'} />
      )}
      {activeTab === 'result' && (
        <RoundRobinSessionTabs
          season={viewSeason}
          statSeason={statSeason}
          deckImages={deckImages}
          deckImageLibrary={deckImageLibrary}
          renderSessionExtra={sessionId => {
            const draws = drawsForSession(sessionId);
            return draws.length > 0 ? (
              <>
                {draws.map(draw => (
                  <SessionRestrictionCard key={draw.id} draw={draw} season={season} myName={myName} onOpenTab={() => handleTabChange('restriction')} />
                ))}
              </>
            ) : null;
          }}
        />
      )}
      {activeTab === 'player' && <PlayerStatsContent season={statSeason} />}
      {activeTab === 'overall' && <OverallStatsContent season={statSeason} />}
    </div>
  );
}
