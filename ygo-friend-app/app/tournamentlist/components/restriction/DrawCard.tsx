'use client';

import type { PublicDraw } from '@/lib/roulette/types';
import { groupByTeam, type TeamSource } from '@/lib/tournament/team';
import { CommonRestrictions, glass, RuleChip, TeamHeading } from './shared';
import PlayerIcon, { usePlayerIcons } from '@/app/components/PlayerIcon';

export function formatDate(dateStr?: string) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  return `${y}/${parseInt(m)}/${parseInt(d)}`;
}

export default function DrawCard({
  draw, season, myName, sessionText, highlight = false,
}: {
  draw: PublicDraw;
  season?: TeamSource;
  myName: string;
  sessionText?: string;
  highlight?: boolean;
}) {
  const icons = usePlayerIcons();

  // 自分の結果を一番上に
  const assignments = [...draw.assignments].sort((a, b) => Number(b.playerName === myName) - Number(a.playerName === myName));
  const groups = groupByTeam(season, assignments, a => ({ id: a.playerId, name: a.playerName }));

  return (
    <div style={{ ...glass, padding: '16px', border: highlight ? '1px solid rgba(250,204,21,0.45)' : glass.border }}>
      <div style={{ marginBottom: '12px' }}>
        <div style={{ fontSize: '1rem', fontWeight: 800, color: '#f8fafc', overflowWrap: 'anywhere' }}>🎡 {draw.label}</div>
        {sessionText && <div style={{ fontSize: '0.75rem', color: 'rgba(148,163,184,0.9)', marginTop: '2px' }}>適用: {sessionText}</div>}
      </div>

      <CommonRestrictions items={draw.common} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {groups.map(group => (
      <div key={group.label ?? 'all'}>
      <TeamHeading team={group.team} label={group.label} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
        {group.items.map(a => {
          const mine = a.playerName === myName;
          return (
            <div
              key={a.playerId}
              style={{
                padding: '12px', borderRadius: '10px',
                background: mine ? 'rgba(59,130,246,0.16)' : 'rgba(255,255,255,0.04)',
                border: mine ? '1px solid rgba(96,165,250,0.6)' : '1px solid rgba(255,255,255,0.08)',
              }}
            >
              <div style={{ fontSize: '0.875rem', fontWeight: 700, color: mine ? '#bfdbfe' : '#e2e8f0', marginBottom: '8px', overflowWrap: 'anywhere', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <PlayerIcon name={a.playerName} layers={icons[a.playerName]} size={36} />
                {a.playerName}{mine && <span style={{ fontSize: '0.7rem', marginLeft: '6px', color: '#93c5fd' }}>(あなた)</span>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {a.ruleIds.map((id, i) => <RuleChip key={`${id}-${i}`} rule={draw.ruleSnapshots[id]} results={a.followUps?.[id]} />)}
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
