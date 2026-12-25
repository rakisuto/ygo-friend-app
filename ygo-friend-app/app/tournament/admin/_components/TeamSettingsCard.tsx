'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Season, SeasonMode, TeamKey } from '../../types';
import { computeTeamStandings, isSameTeamMatch, isTeamBattle, TEAM_COLORS, TEAM_KEYS, TEAM_NAME_MAX, teamLabel } from '@/lib/tournament/team';
import PlayerName from '@/app/components/PlayerName';
import { Button, Card, inputStyle, Message } from './admin-ui';

const label: React.CSSProperties = { display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '8px' };

/** 個人戦/チーム戦の切り替えと、チーム名・手動のチーム分け */
export default function TeamSettingsCard({ tournamentId, season, onSave }: {
  tournamentId: string;
  season: Season;
  /** 保存する。失敗時は throw */
  onSave: (body: { mode: SeasonMode; teamNames: Record<TeamKey, string>; teams?: Record<string, TeamKey> }) => Promise<void>;
}) {
  const [mode, setMode] = useState<SeasonMode>('individual');
  const [names, setNames] = useState<Record<TeamKey, string>>({ A: '', B: '' });
  const [teams, setTeams] = useState<Record<string, TeamKey | undefined>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const saved = { mode: season.mode ?? 'individual', names: season.teamNames ?? { A: '', B: '' }, teams: Object.fromEntries(season.players.map(p => [p.id, p.team])) };
  const savedKey = JSON.stringify(saved);
  useEffect(() => {
    const s = JSON.parse(savedKey) as typeof saved;
    setMode(s.mode);
    setNames(s.names);
    setTeams(s.teams);
  }, [savedKey]);

  const dirty = mode !== saved.mode || (mode === 'team' && (
    TEAM_KEYS.some(k => names[k] !== saved.names[k]) || season.players.some(p => teams[p.id] !== p.team)
  ));
  const assigned = season.players.filter(p => teams[p.id]);
  const allAssigned = assigned.length === season.players.length;
  const problem = mode !== 'team' || assigned.length === 0
    ? ''
    : !allAssigned
      ? '全員のチームを選んでください'
      : TEAM_KEYS.some(k => !assigned.some(p => teams[p.id] === k))
        ? 'どちらのチームにも1人以上入れてください'
        : '';

  const save = async () => {
    const changesCards = mode !== saved.mode || (mode === 'team' && season.players.some(p => teams[p.id] !== p.team));
    if (changesCards && !confirm('対戦カードを組み直します。よろしいですか？\n(入力済みの試合は消えません。試合表に保存していない入力があれば、先に保存してください)')) return;
    setBusy(true);
    setMessage(null);
    try {
      await onSave({ mode, teamNames: names, teams: mode === 'team' && allAssigned ? (teams as Record<string, TeamKey>) : undefined });
      setMessage({ kind: 'success', text: '保存しました' });
    } catch (e) {
      setMessage({ kind: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const standings = computeTeamStandings(season);
  const sameTeam = isTeamBattle(season) ? season.sessions.reduce((n, s) => n + s.matches.filter(m => isSameTeamMatch(season, m)).length, 0) : 0;

  return (
    <Card style={{ marginBottom: '24px', padding: '24px' }}>
      <span style={label}>🤝 個人戦 / チーム戦</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px', marginBottom: '16px' }}>
        {([['individual', '個人戦', '全員の総当たり'], ['team', 'チーム戦', '相手チームの人とだけ対戦']] as const).map(([key, title, sub]) => (
          <label key={key} style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', padding: '10px 12px', borderRadius: '8px', cursor: 'pointer', border: `1px solid ${mode === key ? '#93c5fd' : '#e2e8f0'}`, background: mode === key ? '#eff6ff' : '#fff' }}>
            <input type="radio" name="season-mode" checked={mode === key} onChange={() => setMode(key)} style={{ marginTop: '4px' }} />
            <span>
              <span style={{ fontSize: '0.875rem', fontWeight: 700, color: '#1e293b' }}>{title}</span>
              <span style={{ display: 'block', fontSize: '0.75rem', color: '#64748b' }}>{sub}</span>
            </span>
          </label>
        ))}
      </div>

      {mode === 'team' && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '16px' }}>
            {TEAM_KEYS.map(team => (
              <label key={team}>
                <span style={{ ...label, color: TEAM_COLORS[team].solid, marginBottom: '4px' }}>チーム{team}の名前</span>
                <input value={names[team]} maxLength={TEAM_NAME_MAX} placeholder={`チーム${team}`} onChange={e => setNames({ ...names, [team]: e.target.value })} style={inputStyle} />
              </label>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
            <span style={{ ...label, marginBottom: 0 }}>チーム分け(手動)</span>
            {saved.mode === 'team' ? (
              <Link href={`/team-draw/${tournamentId}`} style={{ fontSize: '0.875rem', fontWeight: 700, color: '#2563eb' }}>🪜 あみだくじで決める ▶</Link>
            ) : (
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>あみだくじは、チーム戦で保存すると使えます</span>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
            {season.players.map(p => (
              <div key={p.id} role="radiogroup" aria-label={`${p.name}のチーム`} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ flex: '1 1 110px', fontSize: '0.9375rem', fontWeight: 600, color: '#1e293b', overflowWrap: 'anywhere' }}><PlayerName name={p.name} size={30} /></span>
                {TEAM_KEYS.map(team => {
                  const on = teams[p.id] === team;
                  const c = TEAM_COLORS[team];
                  return (
                    <button
                      key={team}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setTeams({ ...teams, [p.id]: team })}
                      style={{ minHeight: '40px', minWidth: '96px', maxWidth: '180px', padding: '6px 12px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '0.8125rem', overflowWrap: 'anywhere', border: `1px solid ${on ? c.solid : '#cbd5e1'}`, background: on ? c.solid : '#fff', color: on ? '#fff' : '#64748b' }}
                    >
                      {teamLabel({ teamNames: names }, team)}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </>
      )}

      {problem && <p style={{ fontSize: '0.8125rem', color: '#b45309', marginBottom: '8px' }}>{problem}</p>}
      {message && !dirty && <Message text={message.text} kind={message.kind} />}
      {message?.kind === 'error' && dirty && <Message text={message.text} kind="error" />}
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '10px', marginTop: '8px' }}>
        {dirty && <span style={{ fontSize: '0.8125rem', color: '#d97706' }}>未保存の変更があります</span>}
        <Button onClick={save} disabled={busy || !dirty || Boolean(problem)}>{busy ? '保存中...' : '保存'}</Button>
      </div>

      {saved.mode === 'team' && (
        <div style={{ borderTop: '1px solid #f1f5f9', marginTop: '16px', paddingTop: '16px' }}>
          <span style={label}>📊 チームの点数(確定済みの試合の合計)</span>
          {standings ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
              {TEAM_KEYS.map(k => standings.teams.find(t => t.team === k)!).map(t => (
                <div key={t.team} style={{ padding: '12px', borderRadius: '8px', background: TEAM_COLORS[t.team].light, border: `1px solid ${TEAM_COLORS[t.team].border}` }}>
                  <div style={{ fontWeight: 800, color: TEAM_COLORS[t.team].solid, overflowWrap: 'anywhere' }}>{t.label}　{t.points}点</div>
                  <div style={{ fontSize: '0.8125rem', color: '#475569', marginTop: '4px' }}>{t.members.map(m => `${m.playerName} ${m.points}点`).join(' / ')}</div>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: '0.8125rem', color: '#64748b' }}>チームが決まると表示されます。それまで対戦カードは総当たりのままです。</p>
          )}
          {sameTeam > 0 && (
            <p style={{ fontSize: '0.75rem', color: '#b45309', marginTop: '8px' }}>
              同じチーム同士の試合が{sameTeam}件残っています(入力済みのため消していません)。チームの点数には入りません。
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
