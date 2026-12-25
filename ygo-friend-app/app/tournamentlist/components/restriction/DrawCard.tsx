'use client';

import { useEffect, useRef, useState } from 'react';
import type { Assignment, PublicDraw } from '@/lib/roulette/types';
import { groupByTeam, type TeamSource } from '@/lib/tournament/team';
import { glass, RuleChip, TeamHeading } from './shared';
import PlayerIcon, { usePlayerIcons } from '@/app/components/PlayerIcon';
import SpinningReel from './SpinningReel';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

const keyOf = (drawId: string, a: Assignment) => `${drawId}:${a.playerId}`;
const sigOf = (a: Assignment) => a.ruleIds.join(',');

/**
 * 新しく発表された人(または1人だけ引き直された人)を検知して、演出の対象にする。
 * ページを開いた時点で発表済みの人には演出をかけない。
 */
function useNewlyRevealed(draw: PublicDraw): Set<string> {
  const seen = useRef<Map<string, string> | null>(null);
  const [animating, setAnimating] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (seen.current === null) {
      seen.current = new Map(draw.assignments.map(a => [keyOf(draw.id, a), sigOf(a)]));
      return;
    }
    const fresh: string[] = [];
    const nextSeen = new Map<string, string>();
    for (const a of draw.assignments) {
      const k = keyOf(draw.id, a);
      if (seen.current.get(k) !== sigOf(a)) fresh.push(k);
      nextSeen.set(k, sigOf(a));
    }
    seen.current = nextSeen;
    if (fresh.length > 0) setAnimating(prev => new Set([...Array.from(prev), ...fresh]));
  }, [draw]);

  return animating;
}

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
  const animating = useNewlyRevealed(draw);
  const [finished, setFinished] = useState<Set<string>>(new Set());
  const poolNames = Object.values(draw.ruleSnapshots).map(r => r.name);
  const reduced = prefersReducedMotion();

  // 自分の結果を一番上に
  const assignments = [...draw.assignments].sort((a, b) => Number(b.playerName === myName) - Number(a.playerName === myName));
  const live = draw.status === 'live';
  // 発表済み・未発表の人を合わせて、チーム戦ならチーム別に並べる
  const groups = groupByTeam(
    season,
    [
      ...assignments.map(a => ({ id: a.playerId, name: a.playerName, assignment: a, pendingIndex: -1 })),
      ...draw.pendingPlayerNames.map((name, i) => ({ id: undefined, name, assignment: undefined, pendingIndex: i })),
    ],
    e => e
  );

  return (
    <div style={{ ...glass, padding: '16px', border: highlight ? '1px solid rgba(250,204,21,0.45)' : glass.border }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <div>
          <div style={{ fontSize: '1rem', fontWeight: 800, color: '#f8fafc', overflowWrap: 'anywhere' }}>🎰 {draw.label}</div>
          {sessionText && <div style={{ fontSize: '0.75rem', color: 'rgba(148,163,184,0.9)', marginTop: '2px' }}>適用: {sessionText}</div>}
        </div>
        {live ? (
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#fecaca', background: 'rgba(239,68,68,0.2)', border: '1px solid rgba(239,68,68,0.5)', borderRadius: '999px', padding: '3px 10px', whiteSpace: 'nowrap' }}>
            🔴 発表中 {draw.assignments.length}/{draw.totalCount}人
          </span>
        ) : (
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#bbf7d0', background: 'rgba(34,197,94,0.18)', border: '1px solid rgba(34,197,94,0.45)', borderRadius: '999px', padding: '3px 10px', whiteSpace: 'nowrap' }}>
            ✅ 発表済み
          </span>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {groups.map(group => (
      <div key={group.label ?? 'all'}>
      <TeamHeading team={group.team} label={group.label} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
        {group.items.map(({ assignment: a }) => {
          if (!a) return null;
          const k = keyOf(draw.id, a);
          const spinning = animating.has(k) && !finished.has(k);
          const mine = a.playerName === myName;
          return (
            <div
              key={k}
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
                {a.ruleIds.map((id, i) =>
                  spinning ? (
                    <SpinningReel
                      key={`${id}-${i}`}
                      names={poolNames}
                      final={draw.ruleSnapshots[id]?.name ?? '(不明なルール)'}
                      duration={reduced ? 300 : 2200 + i * 700}
                      onDone={i === a.ruleIds.length - 1 ? () => setFinished(prev => new Set([...Array.from(prev), k])) : undefined}
                    />
                  ) : (
                    <RuleChip key={`${id}-${i}`} rule={draw.ruleSnapshots[id]} result={a.followUps?.[id]} />
                  )
                )}
              </div>
            </div>
          );
        })}

        {group.items.filter(e => !e.assignment).map(({ name, pendingIndex: i }) => (
          <div
            key={`pending-${name}-${i}`}
            style={{
              padding: '12px', borderRadius: '10px',
              background: 'rgba(255,255,255,0.02)', border: '1px dashed rgba(255,255,255,0.18)',
            }}
          >
            <div style={{ fontSize: '0.875rem', fontWeight: 700, color: 'rgba(226,232,240,0.75)', marginBottom: '8px', overflowWrap: 'anywhere', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <PlayerIcon name={name} layers={icons[name]} size={36} />
              {name}
              {i === 0 && <span style={{ fontSize: '0.7rem', marginLeft: '6px', color: '#fca5a5' }}>次の発表</span>}
            </div>
            <div style={{ minHeight: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', color: 'rgba(148,163,184,0.8)', fontWeight: 700, letterSpacing: '0.2em' }}>
              ？？？
            </div>
          </div>
        ))}
      </div>
      </div>
      ))}
      </div>
    </div>
  );
}
