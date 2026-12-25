'use client';

import { useEffect, useState } from 'react';
import LinkText from '@/app/components/LinkText';
import type { TeamKey } from '@/app/tournament/types';
import { TEAM_COLORS } from '@/lib/tournament/team';
import type { FollowUpResult, RuleSnapshot } from '@/lib/roulette/types';

export const glass: React.CSSProperties = {
  background: 'rgba(10, 15, 35, 0.65)',
  backdropFilter: 'blur(16px)',
  WebkitBackdropFilter: 'blur(16px)',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: '14px',
  boxShadow: '0 8px 32px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.08)',
};

/** チーム別にまとめたときの見出し(個人戦では何も出さない) */
export function TeamHeading({ team, label }: { team: TeamKey | null; label: string | null }) {
  if (!label) return null;
  const color = team ? TEAM_COLORS[team].accent : 'rgba(148,163,184,0.9)';
  return (
    <div style={{ fontSize: '0.8125rem', fontWeight: 800, color, borderLeft: `4px solid ${color}`, paddingLeft: '8px', marginBottom: '8px', overflowWrap: 'anywhere' }}>
      {label}
    </div>
  );
}

const MY_NAME_KEY = 'ygo:myPlayerName';

/** 「自分の名前」(この端末に保存。ログインが無いので選択式) */
export function useMyPlayerName(): [string, (name: string) => void] {
  const [name, setName] = useState('');
  useEffect(() => {
    setName(localStorage.getItem(MY_NAME_KEY) ?? '');
  }, []);
  const update = (next: string) => {
    setName(next);
    if (next) localStorage.setItem(MY_NAME_KEY, next);
    else localStorage.removeItem(MY_NAME_KEY);
  };
  return [name, update];
}

/** ルール名のチップ。続けて行った抽選の結果があれば一緒に出す。タップで説明を開閉する */
export function RuleChip({ rule, result, compact = false }: { rule: RuleSnapshot | undefined; result?: FollowUpResult; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const name = rule?.name ?? '(不明なルール)';
  const description = [rule?.description, result?.description && `🎯 ${result.title}\n${result.description}`].filter(d => d?.trim()).join('\n\n');
  const hasDescription = Boolean(description);
  return (
    <div style={{ width: '100%' }}>
      <button
        type="button"
        onClick={() => hasDescription && setOpen(v => !v)}
        aria-expanded={hasDescription ? open : undefined}
        style={{
          width: '100%', textAlign: 'left',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px',
          padding: compact ? '6px 10px' : '9px 12px', minHeight: compact ? '32px' : '40px',
          background: 'rgba(250,204,21,0.12)', border: '1px solid rgba(250,204,21,0.4)', borderRadius: '8px',
          color: '#fde68a', fontWeight: 700, fontSize: compact ? '0.75rem' : '0.875rem',
          cursor: hasDescription ? 'pointer' : 'default', lineHeight: 1.35,
        }}
      >
        <span style={{ overflowWrap: 'anywhere' }}>
          ⛓️ {name}
          {result ? (
            <span style={{ display: 'block', marginTop: '3px', color: '#fff', fontWeight: 800 }}>🎯 {result.title}</span>
          ) : rule?.followUp && (
            <span style={{ display: 'block', marginTop: '3px', color: '#fca5a5', fontSize: '0.75rem' }}>🎯 続けて抽選します</span>
          )}
        </span>
        {hasDescription && <span style={{ fontSize: '0.7rem', color: 'rgba(253,230,138,0.8)', flexShrink: 0 }}>{open ? '▲' : '▼'}</span>}
      </button>
      {open && hasDescription && (
        <div
          style={{
            margin: '4px 2px 2px', padding: '8px 10px', borderRadius: '6px',
            background: 'rgba(255,255,255,0.06)', color: 'rgba(226,232,240,0.95)',
            fontSize: compact ? '0.75rem' : '0.8125rem', lineHeight: 1.7, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
          }}
        >
          <LinkText text={description} />
        </div>
      )}
    </div>
  );
}
