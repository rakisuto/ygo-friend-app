'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Season } from '@/app/tournament/types';
import { groupByTeam } from '@/lib/tournament/team';
import type { PublicRoulette } from '@/lib/roulette/types';
import { CommonRestrictions, glass, RuleChip, TeamHeading, useMyPlayerName } from './shared';
import PlayerName from '@/app/components/PlayerName';
import DrawCard, { formatDate } from './DrawCard';

interface Props {
  roulette: PublicRoulette | null;
  season: Season;
}

/** 公開ページの「縛りルール」タブ */
export default function RestrictionTab({ roulette, season }: Props) {
  const { players, sessions } = season;
  const [myName, setMyName] = useMyPlayerName();
  const [view, setView] = useState<'draw' | 'player'>('draw');
  const draws = roulette?.draws ?? [];
  const sessionText = (sessionId?: string) => {
    const s = sessions.find(ss => ss.id === sessionId);
    return s ? `${s.label}${s.date ? `(${formatDate(s.date)})` : ''}` : undefined;
  };

  const latest = draws[draws.length - 1];
  const older = draws.slice(0, -1).reverse();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <Link
        href={`/wheel/${roulette?.tournamentId ?? '202701'}`}
        style={{ ...glass, padding: '12px 16px', display: 'block', textAlign: 'center', color: '#fde68a', fontWeight: 800, textDecoration: 'none' }}
      >
        🎡 ルーレットを見る ▶
      </Link>
      {/* 自分の名前・表示切り替え */}
      <div style={{ ...glass, padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8125rem', color: 'rgba(226,232,240,0.9)' }}>
          あなたの名前
          <select
            value={myName}
            onChange={e => setMyName(e.target.value)}
            style={{ minHeight: '36px', padding: '4px 8px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.25)', background: 'rgba(15,23,42,0.9)', color: '#f1f5f9', fontSize: '0.875rem' }}
          >
            <option value="">選択しない</option>
            {players.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
          </select>
        </label>
        <div style={{ display: 'flex', gap: '4px', background: 'rgba(0,0,0,0.3)', borderRadius: '8px', padding: '3px' }}>
          {([['draw', '回ごと'], ['player', 'プレイヤーごと']] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setView(key)}
              style={{
                minHeight: '34px', padding: '4px 12px', borderRadius: '6px', border: 'none', cursor: 'pointer',
                background: view === key ? 'rgba(255,255,255,0.2)' : 'transparent',
                color: view === key ? '#fff' : 'rgba(255,255,255,0.65)', fontWeight: 700, fontSize: '0.8125rem',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {draws.length === 0 && (
        <div style={{ ...glass, padding: '32px 16px', textAlign: 'center', color: 'rgba(203,213,225,0.85)', fontSize: '0.875rem' }}>
          まだ縛りルールの抽選は行われていません。<br />
          ルーレットで決まると、このページに自動で表示されます。
        </div>
      )}

      {view === 'draw' && latest && (
        <>
          <DrawCard draw={latest} season={season} myName={myName} sessionText={sessionText(latest.sessionId)} highlight />
          {older.length > 0 && (
            <div>
              <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'rgba(255,255,255,0.85)', margin: '8px 0', textShadow: '0 1px 3px rgba(0,0,0,0.6)' }}>
                ほかの回
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {older.map(d => <DrawCard key={d.id} draw={d} season={season} myName={myName} sessionText={sessionText(d.sessionId)} />)}
              </div>
            </div>
          )}
        </>
      )}

      {view === 'player' && draws.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {[...draws].reverse().filter(d => d.common?.length).map(d => (
          <div key={d.id} style={{ ...glass, padding: '14px 14px 0' }}>
            <div style={{ fontSize: '0.75rem', color: 'rgba(148,163,184,0.95)', marginBottom: '6px' }}>{sessionText(d.sessionId) ?? d.label}</div>
            <CommonRestrictions items={d.common} compact />
          </div>
        ))}
        {groupByTeam(season, players, p => p).map(group => (
        <div key={group.label ?? 'all'}>
        <TeamHeading team={group.team} label={group.label} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
          {[...group.items]
            .sort((a, b) => Number(b.name === myName) - Number(a.name === myName))
            .map(p => {
              const rows = [...draws].reverse().flatMap(d => {
                const a = d.assignments.find(x => x.playerId === p.id) ?? d.assignments.find(x => x.playerName === p.name);
                return a ? [{ draw: d, assignment: a }] : [];
              });
              const mine = p.name === myName;
              return (
                <div key={p.id} style={{ ...glass, padding: '14px', border: mine ? '1px solid rgba(96,165,250,0.6)' : glass.border }}>
                  <div style={{ fontSize: '0.9375rem', fontWeight: 800, color: mine ? '#bfdbfe' : '#f1f5f9', marginBottom: '10px', overflowWrap: 'anywhere' }}>
                    <PlayerName name={p.name} size={32} />{mine && <span style={{ fontSize: '0.7rem', marginLeft: '6px', color: '#93c5fd' }}>(あなた)</span>}
                  </div>
                  {rows.length === 0 ? (
                    <div style={{ fontSize: '0.8125rem', color: 'rgba(148,163,184,0.8)' }}>まだ決まった縛りはありません</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {rows.map(({ draw, assignment }) => (
                        <div key={draw.id}>
                          <div style={{ fontSize: '0.75rem', color: 'rgba(148,163,184,0.95)', marginBottom: '6px' }}>
                            {draw.label}{sessionText(draw.sessionId) ? ` / ${sessionText(draw.sessionId)}` : ''}
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            {assignment.ruleIds.map((id, i) => <RuleChip key={`${id}-${i}`} rule={draw.ruleSnapshots[id]} results={assignment.followUps?.[id]} compact />)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
        </div>
        ))}
        </div>
      )}
    </div>
  );
}
