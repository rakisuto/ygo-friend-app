'use client';

import Link from 'next/link';
import type { Season } from '@/app/tournament/types';
import { computeTeamStandings, TEAM_COLORS, TEAM_KEYS } from '@/lib/tournament/team';
import PlayerName from '@/app/components/PlayerName';
import { glass } from './restriction/shared';

/** チーム戦の得点表。season は確定済みの試合だけでなくてもよい(集計側で絞る)。個人戦なら何も出さない */
export default function TeamScoreboard({ season, tournamentId, showSessions = false }: { season: Season; tournamentId: string; showSessions?: boolean }) {
  if (season.mode !== 'team') return null;
  const drawLink = (
    <Link href={`/team-draw/${tournamentId}`} style={{ color: '#93c5fd', fontSize: '0.75rem', fontWeight: 700, textDecoration: 'none' }}>🪜 チーム分けを見る ▶</Link>
  );
  const standings = computeTeamStandings(season);
  if (!standings) {
    return (
      <div style={{ ...glass, padding: '16px', marginBottom: '20px', textAlign: 'center', color: 'rgba(226,232,240,0.9)', fontSize: '0.875rem' }}>
        チーム分けはまだ決まっていません。<div style={{ marginTop: '8px' }}>{drawLink}</div>
      </div>
    );
  }
  const teams = TEAM_KEYS.map(k => standings.teams.find(t => t.team === k)!);
  const played = standings.sessions.filter(s => s.played);

  return (
    <div style={{ ...glass, padding: '16px', marginBottom: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <h2 style={{ fontSize: '0.9375rem', fontWeight: 700, color: '#f1f5f9', margin: 0 }}>🤝 チーム得点</h2>
        {drawLink}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        {teams.map(t => {
          const { accent } = TEAM_COLORS[t.team];
          return (
            <div key={t.team} style={{ minWidth: 0, padding: '14px 12px', borderRadius: '12px', background: `${accent}1f`, border: `1px solid ${accent}${standings.leader === t.team ? 'cc' : '40'}` }}>
              <div style={{ textAlign: 'center', fontSize: '0.875rem', fontWeight: 800, color: accent, overflowWrap: 'anywhere' }}>
                {standings.leader === t.team && '👑 '}{t.label}
              </div>
              <div style={{ textAlign: 'center', fontSize: '2.25rem', fontWeight: 900, color: '#fff', lineHeight: 1.2 }}>
                {t.points}<span style={{ fontSize: '0.875rem', marginLeft: '3px', color: accent }}>点</span>
              </div>
              <div style={{ textAlign: 'center', fontSize: '0.75rem', color: 'rgba(203,213,225,0.9)', marginBottom: '10px' }}>{t.wins}勝{t.losses}敗</div>
              {t.members.map(m => (
                <div key={m.playerId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', fontSize: '0.8125rem', color: 'rgba(226,232,240,0.95)', padding: '4px 0', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><PlayerName name={m.playerName} size={24} /></span>
                  <span style={{ fontWeight: 700, flexShrink: 0 }}>{m.points}点</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {showSessions && played.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '14px', fontSize: '0.8125rem', color: 'rgba(226,232,240,0.95)' }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: '6px 4px', color: 'rgba(148,163,184,0.9)' }}>回</th>
              {teams.map(t => <th key={t.team} style={{ textAlign: 'center', padding: '6px 4px', color: TEAM_COLORS[t.team].accent, overflowWrap: 'anywhere' }}>{t.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {played.map(s => (
              <tr key={s.id} style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                <td style={{ padding: '6px 4px' }}>{s.label}</td>
                {teams.map(t => {
                  const other = t.team === 'A' ? 'B' : 'A';
                  return <td key={t.team} style={{ textAlign: 'center', padding: '6px 4px', fontWeight: s.points[t.team] > s.points[other] ? 800 : 400 }}>{s.points[t.team]}点</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
