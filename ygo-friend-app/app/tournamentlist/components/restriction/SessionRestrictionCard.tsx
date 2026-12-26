'use client';

import type { PublicDraw } from '@/lib/roulette/types';
import { groupByTeam, type TeamSource } from '@/lib/tournament/team';
import PlayerName from '@/app/components/PlayerName';
import { CommonRestrictions, RuleChip, TeamHeading } from './shared';

/** 「大会結果」タブで、その回に適用する縛りを試合表の上に出すカード */
export default function SessionRestrictionCard({ draw, season, myName, onOpenTab }: { draw: PublicDraw; season?: TeamSource; myName: string; onOpenTab?: () => void }) {
  const assignments = [...draw.assignments].sort((a, b) => Number(b.playerName === myName) - Number(a.playerName === myName));
  return (
    <div
      style={{
        background: 'rgba(30, 20, 5, 0.6)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
        border: '1px solid rgba(250,204,21,0.35)', borderRadius: '14px', padding: '12px 14px', marginBottom: '12px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
        <div style={{ fontSize: '0.875rem', fontWeight: 800, color: '#fde68a' }}>
          🎡 この回の縛りルール
        </div>
        {onOpenTab && (
          <button
            type="button"
            onClick={onOpenTab}
            style={{ background: 'none', border: 'none', color: '#93c5fd', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', padding: '4px 0' }}
          >
            詳しく見る ▶
          </button>
        )}
      </div>
        <CommonRestrictions items={draw.common} compact />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {groupByTeam(season, assignments, a => ({ id: a.playerId, name: a.playerName })).map(group => (
        <div key={group.label ?? 'all'}>
        <TeamHeading team={group.team} label={group.label} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px' }}>
          {group.items.map(a => {
            const mine = a.playerName === myName;
            return (
              <div key={a.playerId}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: mine ? '#bfdbfe' : 'rgba(226,232,240,0.9)', marginBottom: '4px', overflowWrap: 'anywhere' }}>
                  <PlayerName name={a.playerName} size={24} />{mine && '(あなた)'}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {a.ruleIds.map((id, i) => <RuleChip key={`${id}-${i}`} rule={draw.ruleSnapshots[id]} results={a.followUps?.[id]} compact />)}
                </div>
              </div>
            );
          })}
        </div>
        </div>
        ))}
        </div>
    </div>
  );
}
