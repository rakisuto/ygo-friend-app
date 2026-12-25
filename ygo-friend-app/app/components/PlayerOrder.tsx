'use client';

import PlayerIcon, { type PlayerIcons } from './PlayerIcon';

const buttonStyle: React.CSSProperties = {
  minWidth: '40px', minHeight: '40px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontFamily: 'inherit', fontSize: '0.875rem',
};

/** 抽選する順番の並べ替え(▲▼とシャッフル) */
export default function PlayerOrder({ players, icons, disabled, onChange, note, currentId }: {
  players: { id: string; name: string }[];
  icons: PlayerIcons;
  disabled?: boolean;
  onChange: (ids: string[]) => void;
  /** 名前の横に出す補足(進み具合など) */
  note?: (id: string) => React.ReactNode;
  currentId?: string;
}) {
  const ids = players.map(p => p.id);
  const move = (from: number, to: number) => {
    const next = [...ids];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  const shuffle = () => {
    const next = [...ids];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    onChange(next);
  };
  const cursor = (off: boolean): React.CSSProperties => ({ ...buttonStyle, cursor: off ? 'default' : 'pointer', opacity: off ? 0.4 : 1 });

  return (
    <div>
      <ol style={{ listStyle: 'none', padding: 0, margin: '0 0 8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {players.map((p, i) => (
          <li key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 6px 4px 10px', borderRadius: '8px', border: `1px solid ${p.id === currentId ? '#93c5fd' : '#e2e8f0'}`, background: p.id === currentId ? '#eff6ff' : '#fff' }}>
            <span style={{ width: '1.25em', fontWeight: 800, color: '#64748b', fontSize: '0.875rem' }}>{i + 1}</span>
            <PlayerIcon name={p.name} layers={icons[p.name]} size={30} />
            <span style={{ flex: 1, minWidth: 0, fontSize: '0.9375rem', fontWeight: 700, color: '#1e293b', overflowWrap: 'anywhere' }}>
              {p.name}
              {note && <span style={{ marginLeft: '8px', fontSize: '0.75rem', fontWeight: 400, color: '#64748b' }}>{note(p.id)}</span>}
            </span>
            <button type="button" aria-label={`${p.name}を前にする`} disabled={disabled || i === 0} onClick={() => move(i, i - 1)} style={cursor(disabled || i === 0)}>▲</button>
            <button type="button" aria-label={`${p.name}を後ろにする`} disabled={disabled || i === players.length - 1} onClick={() => move(i, i + 1)} style={cursor(disabled || i === players.length - 1)}>▼</button>
          </li>
        ))}
      </ol>
      <button type="button" disabled={disabled || players.length < 2} onClick={shuffle} style={{ ...cursor(Boolean(disabled) || players.length < 2), padding: '0 14px', fontWeight: 700 }}>🔀 順番をシャッフル</button>
    </div>
  );
}
