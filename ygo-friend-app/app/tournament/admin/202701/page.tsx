'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { generateCoinTossSeason } from '@/lib/tournament/generator';
import type { Match, Season, SeasonMode, TeamKey, DeckImageMap, DeckImageLibrary, DeckImageLayer } from '../../types';
import SessionTabs from '../../components/SessionTabs';
import TeamSettingsCard from '../_components/TeamSettingsCard';
import { isTeamBattle, TEAM_KEYS, teamLabel } from '@/lib/tournament/team';

type Mode = 'view' | 'generate';

// ── DateInput sub-component ──────────────────────────────────────────────────
function DateInput({ value, label, onChange }: { value: string; label: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
      <span style={{ fontSize: '0.8125rem', color: '#64748b', width: '36px', flexShrink: 0 }}>{label}</span>
      <div
        style={{
          display: 'flex', alignItems: 'center',
          border: '1px solid #d1d5db', borderRadius: '8px',
          background: '#fff', overflow: 'hidden',
        }}
      >
        <input
          ref={ref}
          type="date"
          value={value}
          onChange={e => onChange(e.target.value)}
          style={{ padding: '8px 12px', border: 'none', outline: 'none', background: 'transparent', fontSize: '0.9375rem', color: '#1e293b', cursor: 'pointer' }}
        />
        <button
          type="button"
          onClick={() => ref.current?.showPicker?.()}
          tabIndex={-1}
          title="カレンダーを開く"
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '6px 10px', color: '#94a3b8', fontSize: '1rem' }}
        >
          📅
        </button>
      </div>
    </div>
  );
}

// ── HoverButton ──────────────────────────────────────────────────────────────
function HoverButton({
  onClick, disabled, children, variant = 'primary', style: extraStyle,
}: {
  onClick?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'outline-danger' | 'ghost';
  style?: React.CSSProperties;
}) {
  const [hover, setHover] = useState(false);

  const base: React.CSSProperties = {
    border: 'none', borderRadius: '8px', cursor: disabled ? 'default' : 'pointer',
    fontWeight: 600, fontSize: '0.875rem', padding: '9px 20px',
    transition: 'background 0.15s, box-shadow 0.15s, transform 0.1s',
    transform: hover && !disabled ? 'translateY(-1px)' : 'none',
    opacity: disabled ? 0.6 : 1,
  };

  const variants: Record<string, React.CSSProperties> = {
    primary: {
      background: hover && !disabled ? '#1d4ed8' : '#2563eb',
      color: '#fff',
      boxShadow: hover && !disabled ? '0 4px 12px rgba(37,99,235,0.35)' : '0 1px 3px rgba(0,0,0,0.1)',
    },
    secondary: {
      background: hover && !disabled ? '#16a34a' : '#22c55e',
      color: '#fff',
      boxShadow: hover && !disabled ? '0 4px 12px rgba(34,197,94,0.35)' : '0 1px 3px rgba(0,0,0,0.1)',
    },
    danger: {
      background: hover && !disabled ? '#b91c1c' : '#dc2626',
      color: '#fff',
      boxShadow: hover && !disabled ? '0 4px 12px rgba(220,38,38,0.35)' : '0 1px 3px rgba(0,0,0,0.1)',
    },
    'outline-danger': {
      background: hover && !disabled ? '#fee2e2' : 'transparent',
      color: '#dc2626',
      border: '1px solid #fca5a5',
      boxShadow: 'none',
    },
    ghost: {
      background: hover && !disabled ? '#f1f5f9' : 'transparent',
      color: '#64748b',
      boxShadow: 'none',
    },
  };

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ ...base, ...variants[variant], ...extraStyle }}
    >
      {children}
    </button>
  );
}

// ── Card component ───────────────────────────────────────────────────────────
function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      style={{
        background: '#fff', borderRadius: '12px',
        border: '1px solid #e2e8f0',
        boxShadow: '0 1px 6px rgba(0,0,0,0.07)',
        padding: '24px',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

// ── Main page ────────────────────────────────────────────────────────────────
export default function AdminPage() {
  const [pin, setPin] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [season, setSeason] = useState<Season | null | undefined>(undefined);
  const [mode, setMode] = useState<Mode>('view');

  // チーム分けで対戦カードが組み直されたら、試合表を作り直す(古い対戦カードの入力欄を残さない)
  const [matchesVersion, setMatchesVersion] = useState(0);
  const [genMode, setGenMode] = useState<SeasonMode>('individual');

  const [seasonName, setSeasonName] = useState('次回大会(仮)');
  const [playerNames, setPlayerNames] = useState(['プレイヤー1', 'プレイヤー2', 'プレイヤー3', 'プレイヤー4']);
  const [dates, setDates] = useState(['2027-01-16', '2027-01-23', '2027-01-30', '2027-02-06']);

  // 既存シーズンに回を追加する(既存の回の結果はそのまま)
  const [newSessionDate, setNewSessionDate] = useState('2027-02-13');
  const [addingSession, setAddingSession] = useState(false);
  const [addSessionError, setAddSessionError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');

  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // デッキ画像(紐づけ・ライブラリ)は2026年7月大会と共有する。公開ページも同じデータを読む。
  const [deckImages, setDeckImages] = useState<DeckImageMap>({});
  const [deckImageLibrary, setDeckImageLibrary] = useState<DeckImageLibrary>([]);

  const [description, setDescription] = useState('');
  const [descToast, setDescToast] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const [editingInfo, setEditingInfo] = useState(false);
  const [editSeasonName, setEditSeasonName] = useState('');
  const [editPlayerNames, setEditPlayerNames] = useState<string[]>([]);
  const [infoToast, setInfoToast] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  useEffect(() => {
    if (season) setDescription(season.description ?? '');
  }, [season]);

  useEffect(() => {
    fetch('/api/tournament/202701')
      .then(r => r.json())
      .then(data => setSeason(data ?? null))
      .catch(() => setSeason(null));
  }, []);

  useEffect(() => {
    fetch('/api/tournament/202607/deck-images')
      .then(r => r.json())
      .then(data => setDeckImages(data ?? {}))
      .catch(() => setDeckImages({}));
  }, []);

  useEffect(() => {
    fetch('/api/tournament/202607/deck-image-library')
      .then(r => r.json())
      .then(data => setDeckImageLibrary(Array.isArray(data) ? data : []))
      .catch(() => setDeckImageLibrary([]));
  }, []);

  const handlePinSubmit = () => {
    if (!pinInput.trim()) return;
    setPin(pinInput.trim());
    setPinError('');
  };

  const handleUnauthorized = () => {
    setPinError('PINが正しくありません');
    setPin('');
    setPinInput('');
  };

  const adminFetch = (url: string, options: RequestInit) =>
    fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'x-admin-pin': pin,
        ...((options.headers as Record<string, string>) ?? {}),
      },
    });

  // 結果を保存してから Discord に投稿する。保存に失敗したときは投稿しない(古いデータでアナウンスしないため)。
  const handleAnnounce = async (sessionId: string, matches: Match[], matchNumber: number, kind: 'start' | 'result') => {
    const saveRes = await adminFetch(`/api/tournament/202701/session/${sessionId}`, { method: 'PATCH', body: JSON.stringify({ matches }) });
    if (saveRes.status === 401) { handleUnauthorized(); throw new Error('PINが正しくありません'); }
    if (!saveRes.ok) throw new Error('保存に失敗したため、投稿していません');
    setSeason(prev => prev ? { ...prev, sessions: prev.sessions.map(s => s.id === sessionId ? { ...s, matches } : s) } : prev);

    const res = await adminFetch('/api/tournament/202701/announce', {
      method: 'POST',
      body: JSON.stringify({ sessionId, matchNumber, kind }),
    });
    if (res.status === 401) { handleUnauthorized(); throw new Error('PINが正しくありません'); }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(`結果は保存済み。投稿に失敗: ${body.error ?? res.status}`);
    }
  };

  const handleDeckImageBind = async (deckName: string, presetId: string | null) => {
    const res = await adminFetch('/api/tournament/202607/deck-images', {
      method: 'PATCH',
      body: JSON.stringify({ deckName, presetId }),
    });
    if (res.status === 401) { handleUnauthorized(); return; }
    if (!res.ok) return;
    setDeckImages(prev => {
      const next = { ...prev };
      if (presetId) next[deckName] = presetId; else delete next[deckName];
      return next;
    });
  };

  const handleDeckImageCreate = async (deckName: string, label: string, layers: DeckImageLayer[]) => {
    const res = await adminFetch('/api/tournament/202607/deck-image-library', {
      method: 'POST',
      body: JSON.stringify({ label, layers }),
    });
    if (res.status === 401) { handleUnauthorized(); return; }
    if (!res.ok) return;
    const preset = await res.json();
    setDeckImageLibrary(prev => [...prev, preset]);
    await handleDeckImageBind(deckName, preset.id);
  };

  const handleGenerate = async () => {
    setGenError('');
    if (!seasonName.trim()) { setGenError('シーズン名を入力してください'); return; }
    if (playerNames.some(n => !n.trim())) { setGenError('プレイヤー名を4人分入力してください'); return; }
    if (dates.some(d => !d)) { setGenError(`日程を${dates.length}つ選択してください`); return; }

    setGenerating(true);
    try {
      // 先攻/後攻は当日のコイントスで決めるため、全試合「先攻未定」で生成する
      // チーム戦のチーム分けは生成後に行う(それまでは総当たり。決まった時点で対戦カードを組み直す)
      const newSeason: Season = {
        ...generateCoinTossSeason(playerNames.map(n => n.trim()), dates, seasonName.trim()),
        mode: genMode,
        teamNames: season?.teamNames,
      };
      const res = await adminFetch('/api/tournament/202701', { method: 'POST', body: JSON.stringify(newSeason) });
      if (res.status === 401) { handleUnauthorized(); return; }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setGenError(`保存に失敗しました: ${body.error ?? res.status}`);
        return;
      }
      setSeason(newSeason);
      setMode('view');
    } catch (e) {
      setGenError(`通信エラー: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setGenerating(false);
    }
  };

  const handleSessionSave = async (sessionId: string, matches: Match[]) => {
    const res = await adminFetch(`/api/tournament/202701/session/${sessionId}`, { method: 'PATCH', body: JSON.stringify({ matches }) });
    // 失敗は呼び出し元(試合表)に伝える。確定やアナウンスが「保存できていないのに成功」にならないようにする
    if (res.status === 401) { handleUnauthorized(); throw new Error('PINが正しくありません'); }
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({}));
      if (res.status === 409 && error) window.alert(error);
      throw new Error('保存に失敗しました');
    }
    setSeason(prev => prev ? { ...prev, sessions: prev.sessions.map(s => s.id === sessionId ? { ...s, matches } : s) } : prev);
  };

  const handleTeamSave = async (body: { mode: SeasonMode; teamNames: Record<TeamKey, string>; teams?: Record<string, TeamKey> }) => {
    const res = await adminFetch('/api/teams/202701', { method: 'PUT', body: JSON.stringify(body) });
    if (res.status === 401) { handleUnauthorized(); throw new Error('PINが正しくありません'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? `保存に失敗しました (HTTP ${res.status})`);
    setSeason(data as Season);
    setMatchesVersion(v => v + 1);
  };

  const handleDateChange = async (sessionId: string, date: string) => {
    const res = await adminFetch(`/api/tournament/202701/session/${sessionId}`, { method: 'PATCH', body: JSON.stringify({ date }) });
    if (res.status === 401) { handleUnauthorized(); return; }
    if (!res.ok) return;
    setSeason(prev => prev ? { ...prev, sessions: prev.sessions.map(s => s.id === sessionId ? { ...s, date } : s) } : prev);
  };

  const handleAddSession = async () => {
    if (!newSessionDate) { setAddSessionError('日付を選択してください'); return; }
    setAddSessionError('');
    setAddingSession(true);
    try {
      const res = await adminFetch('/api/tournament/202701/session', { method: 'POST', body: JSON.stringify({ date: newSessionDate }) });
      if (res.status === 401) { handleUnauthorized(); return; }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setAddSessionError(`追加に失敗しました: ${body.error ?? res.status}`);
        return;
      }
      const session = await res.json();
      setSeason(prev => prev ? { ...prev, sessions: [...prev.sessions, session] } : prev);
    } catch (e) {
      setAddSessionError(`通信エラー: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setAddingSession(false);
    }
  };

  const handleInfoEdit = () => {
    if (!season) return;
    setEditSeasonName(season.name);
    setEditPlayerNames(season.players.map(p => p.name));
    setInfoToast('idle');
    setEditingInfo(true);
  };

  const handleInfoSave = async () => {
    if (!season) return;
    if (!editSeasonName.trim()) return;
    if (editPlayerNames.some(n => !n.trim())) return;
    setInfoToast('saving');
    try {
      const updatedPlayers = season.players.map((p, i) => ({ ...p, name: editPlayerNames[i].trim() }));
      const res = await adminFetch('/api/tournament/202701', {
        method: 'PATCH',
        body: JSON.stringify({ name: editSeasonName.trim(), players: updatedPlayers }),
      });
      if (res.status === 401) { handleUnauthorized(); return; }
      if (!res.ok) { setInfoToast('error'); return; }
      setSeason(prev => prev ? { ...prev, name: editSeasonName.trim(), players: updatedPlayers } : prev);
      setInfoToast('saved');
      setTimeout(() => { setInfoToast('idle'); setEditingInfo(false); }, 1200);
    } catch {
      setInfoToast('error');
    }
  };

  const handleDescriptionSave = async () => {
    setDescToast('saving');
    try {
      const res = await adminFetch('/api/tournament/202701', { method: 'PATCH', body: JSON.stringify({ description: description.trim() }) });
      if (res.status === 401) { handleUnauthorized(); return; }
      if (!res.ok) { setDescToast('error'); return; }
      setSeason(prev => prev ? { ...prev, description: description.trim() } : prev);
      setDescToast('saved');
    } catch {
      setDescToast('error');
    } finally {
      setTimeout(() => setDescToast('idle'), 2500);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await adminFetch('/api/tournament/202701', { method: 'DELETE' });
      if (res.status === 401) { handleUnauthorized(); return; }
      if (!res.ok) return;
      setSeason(null);
      setMode('view');
      setShowDeleteConfirm(false);
    } finally {
      setDeleting(false);
    }
  };

  // ── Loading ──
  if (season === undefined) {
    return (
      <main style={{ maxWidth: '960px', margin: '0 auto', padding: '2rem 1.5rem' }}>
        <p style={{ color: '#94a3b8' }}>読み込み中...</p>
      </main>
    );
  }

  // ── PIN screen ──
  if (!pin) {
    return (
      <main style={{ maxWidth: '400px', margin: '5rem auto 0', padding: '0 1.5rem' }}>
        <Card>
          <h1 style={{ fontSize: '1.375rem', fontWeight: 'bold', marginBottom: '1.5rem', color: '#1e293b' }}>
            ⚙️ 管理者ページ
          </h1>
          {pinError && (
            <div style={{ background: '#fee2e2', border: '1px solid #fecaca', borderRadius: '8px', padding: '10px 14px', marginBottom: '16px', color: '#dc2626', fontSize: '0.875rem' }}>
              {pinError}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <input
              type="password"
              value={pinInput}
              onChange={e => setPinInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handlePinSubmit()}
              placeholder="管理者PIN"
              autoFocus
              style={{ border: '1px solid #d1d5db', borderRadius: '8px', padding: '10px 14px', fontSize: '1rem', outline: 'none', color: '#1e293b' }}
            />
            <HoverButton onClick={handlePinSubmit} variant="primary" style={{ padding: '10px', fontSize: '0.9375rem' }}>
              ログイン
            </HoverButton>
          </div>
        </Card>
      </main>
    );
  }

  // ── Generate form ──
  if (mode === 'generate' || !season) {
    return (
      <main style={{ maxWidth: '560px', margin: '0 auto', padding: '2rem 1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: '#1e293b' }}>スケジュール生成</h1>
          {season && (
            <HoverButton onClick={() => setMode('view')} variant="ghost">
              ← キャンセル
            </HoverButton>
          )}
        </div>

        {genError && (
          <div style={{ background: '#fee2e2', border: '1px solid #fecaca', borderRadius: '8px', padding: '12px 16px', marginBottom: '20px', color: '#dc2626', fontSize: '0.875rem' }}>
            {genError}
          </div>
        )}

        <Card style={{ marginBottom: '16px' }}>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            シーズン名
          </label>
          <input
            value={seasonName}
            onChange={e => setSeasonName(e.target.value)}
            placeholder="例: 2027年1月大会"
            style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: '8px', padding: '10px 14px', fontSize: '0.9375rem', outline: 'none', color: '#1e293b', boxSizing: 'border-box' }}
          />
        </Card>

        <Card style={{ marginBottom: '16px' }}>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            プレイヤー名（4人）
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {playerNames.map((name, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '0.8125rem', color: '#64748b', width: '24px', textAlign: 'right', flexShrink: 0 }}>{i + 1}</span>
                <input
                  value={name}
                  onChange={e => setPlayerNames(prev => prev.map((n, j) => j === i ? e.target.value : n))}
                  placeholder={`プレイヤー${i + 1}`}
                  style={{ flex: 1, border: '1px solid #d1d5db', borderRadius: '8px', padding: '9px 12px', fontSize: '0.9375rem', outline: 'none', color: '#1e293b' }}
                />
              </div>
            ))}
          </div>
        </Card>

        <Card style={{ marginBottom: '16px' }}>
          <span style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '12px' }}>
            個人戦 / チーム戦
          </span>
          <div style={{ display: 'flex', gap: '20px' }}>
            {([['individual', '個人戦'], ['team', 'チーム戦']] as const).map(([key, label]) => (
              <label key={key} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.9375rem', color: '#1e293b', cursor: 'pointer' }}>
                <input type="radio" name="gen-mode" checked={genMode === key} onChange={() => setGenMode(key)} />
                {label}
              </label>
            ))}
          </div>
          <p style={{ color: '#94a3b8', fontSize: '0.75rem', marginTop: '10px' }}>あとから変更できます。チーム戦のチーム分けは、生成したあとに行います。</p>
        </Card>

        <Card style={{ marginBottom: '24px' }}>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            開催日（{dates.length}日程）
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {dates.map((date, i) => (
              <DateInput
                key={i}
                label={`第${i + 1}回`}
                value={date}
                onChange={v => setDates(prev => prev.map((d, j) => j === i ? v : d))}
              />
            ))}
          </div>
        </Card>

        <HoverButton
          onClick={handleGenerate}
          disabled={generating}
          variant="secondary"
          style={{ width: '100%', padding: '12px', fontSize: '1rem' }}
        >
          {generating ? '生成中...' : '🎯 スケジュールを生成・保存'}
        </HoverButton>
      </main>
    );
  }

  // ── View mode ──
  return (
    <main style={{ maxWidth: '980px', margin: '0 auto', padding: '2rem 1.5rem' }}>
      {/* Header card */}
      <Card style={{ marginBottom: '24px' }}>
        {editingInfo ? (
          /* ── 編集モード ── */
          <div style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                ✏️ 基本情報を編集
              </span>
              <HoverButton onClick={() => setEditingInfo(false)} variant="ghost" style={{ padding: '5px 12px', fontSize: '0.8125rem' }}>
                キャンセル
              </HoverButton>
            </div>

            {/* シーズン名 */}
            <div style={{ marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', marginBottom: '6px' }}>
                シーズン名
              </label>
              <input
                value={editSeasonName}
                onChange={e => setEditSeasonName(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #d1d5db', borderRadius: '8px', padding: '9px 12px', fontSize: '0.9375rem', outline: 'none', color: '#1e293b' }}
              />
            </div>

            {/* プレイヤー名 */}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', marginBottom: '8px' }}>
                プレイヤー名
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {editPlayerNames.map((name, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontSize: '0.8125rem', color: '#94a3b8', width: '20px', textAlign: 'right', flexShrink: 0 }}>{i + 1}</span>
                    <input
                      value={name}
                      onChange={e => setEditPlayerNames(prev => prev.map((n, j) => j === i ? e.target.value : n))}
                      style={{ flex: 1, border: '1px solid #d1d5db', borderRadius: '8px', padding: '8px 12px', fontSize: '0.9375rem', outline: 'none', color: '#1e293b' }}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px' }}>
              {infoToast !== 'idle' && (
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: '5px',
                  padding: '4px 12px', borderRadius: '20px', fontSize: '0.8125rem', fontWeight: 600,
                  ...(infoToast === 'saving'
                    ? { background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe' }
                    : infoToast === 'saved'
                    ? { background: '#f0fdf4', color: '#16a34a', border: '1px solid #bbf7d0' }
                    : { background: '#fff1f2', color: '#dc2626', border: '1px solid #fecdd3' }),
                }}>
                  {infoToast === 'saving' && '⏳ 保存中...'}
                  {infoToast === 'saved'  && '✅ 保存しました'}
                  {infoToast === 'error'  && '❌ 保存に失敗しました'}
                </span>
              )}
              <HoverButton
                onClick={handleInfoSave}
                disabled={infoToast === 'saving' || !editSeasonName.trim() || editPlayerNames.some(n => !n.trim())}
                variant="primary"
                style={{ padding: '8px 24px' }}
              >
                保存
              </HoverButton>
            </div>
          </div>
        ) : (
          /* ── 表示モード ── */
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '20px' }}>
            <div>
              <h1 className="reisho" style={{ fontSize: '1.75rem', fontWeight: 'bold', color: '#1e293b' }}>
                {season.name}
              </h1>
              <p style={{ color: '#64748b', fontSize: '0.875rem', marginTop: '4px' }}>
                {isTeamBattle(season)
                  ? TEAM_KEYS.map(k => `${teamLabel(season, k)}: ${season.players.filter(p => p.team === k).map(p => p.name).join('・')}`).join(' / ')
                  : `参加プレイヤー: ${season.players.map(p => p.name).join('・')}`}
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 }}>
              <Link href="/tournament/admin/202607/deck-images?from=202701" style={{ textDecoration: 'none' }}>
                <HoverButton variant="ghost">
                  🖼️ 画像ライブラリ
                </HoverButton>
              </Link>
              <Link href="/tournament/admin/roulette/202701" style={{ textDecoration: 'none' }}>
                <HoverButton variant="ghost">
                  🎰 縛りルール抽選
                </HoverButton>
              </Link>
              <HoverButton onClick={handleInfoEdit} variant="ghost">
                ✏️ 編集
              </HoverButton>
              <HoverButton onClick={() => { setGenMode(season.mode ?? 'individual'); setMode('generate'); }} variant="outline-danger">
                🔄 再生成
              </HoverButton>
              <HoverButton onClick={() => setShowDeleteConfirm(true)} variant="danger">
                🗑️ 削除
              </HoverButton>
            </div>
          </div>
        )}

        {/* 大会概要 */}
        <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: '18px' }}>
          <label style={{
            display: 'block', fontSize: '0.8125rem', fontWeight: 700,
            color: '#374151', marginBottom: '10px',
            textTransform: 'uppercase', letterSpacing: '0.04em',
          }}>
            📝 大会概要
          </label>
          <textarea
            value={description}
            onChange={e => {
              if (e.target.value.length <= 1000) setDescription(e.target.value);
            }}
            placeholder="大会のルール・使用禁止カード・その他メモなどを入力（1000文字以内）"
            rows={5}
            style={{
              width: '100%', boxSizing: 'border-box',
              border: '1px solid #d1d5db', borderRadius: '8px',
              padding: '10px 14px', fontSize: '0.9375rem', lineHeight: '1.7',
              color: '#1e293b', background: '#f8fafc',
              resize: 'vertical', outline: 'none',
              fontFamily: '"Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif',
            }}
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px' }}>
            <span style={{ fontSize: '0.75rem', color: description.length >= 900 ? '#d97706' : '#94a3b8' }}>
              {description.length} / 1000 文字
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {descToast !== 'idle' && (
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: '5px',
                  padding: '4px 12px', borderRadius: '20px', fontSize: '0.8125rem', fontWeight: 600,
                  ...(descToast === 'saving'
                    ? { background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe' }
                    : descToast === 'saved'
                    ? { background: '#f0fdf4', color: '#16a34a', border: '1px solid #bbf7d0' }
                    : { background: '#fff1f2', color: '#dc2626', border: '1px solid #fecdd3' }),
                }}>
                  {descToast === 'saving' && '⏳ 保存中...'}
                  {descToast === 'saved'  && '✅ 保存しました'}
                  {descToast === 'error'  && '❌ 保存に失敗しました'}
                </span>
              )}
              <HoverButton
                onClick={handleDescriptionSave}
                disabled={descToast === 'saving'}
                variant="primary"
                style={{ padding: '7px 20px' }}
              >
                保存
              </HoverButton>
            </div>
          </div>
        </div>
      </Card>

      <TeamSettingsCard tournamentId="202701" season={season} onSave={handleTeamSave} />

      {/* Session tabs card */}
      <Card>
        <SessionTabs
          key={matchesVersion}
          season={season}
          isAdmin
          firstSelectable
          onSessionSave={handleSessionSave}
          onAnnounce={handleAnnounce}
          onDateChange={handleDateChange}
          deckImages={deckImages}
          deckImageLibrary={deckImageLibrary}
          onDeckImageBind={handleDeckImageBind}
          onDeckImageCreate={handleDeckImageCreate}
        />
      </Card>

      {/* 回の追加(既存の回の結果は変更しない) */}
      <Card style={{ marginTop: '24px' }}>
        <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          ➕ 回を追加
        </label>
        {addSessionError && (
          <div style={{ background: '#fee2e2', border: '1px solid #fecaca', borderRadius: '8px', padding: '10px 14px', marginBottom: '12px', color: '#dc2626', fontSize: '0.875rem' }}>
            {addSessionError}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <DateInput label={`第${season.sessions.length + 1}回`} value={newSessionDate} onChange={setNewSessionDate} />
          <HoverButton onClick={handleAddSession} disabled={addingSession} variant="secondary">
            {addingSession ? '追加中...' : `第${season.sessions.length + 1}回を追加`}
          </HoverButton>
        </div>
        <p style={{ color: '#94a3b8', fontSize: '0.75rem', marginTop: '10px' }}>
          既存の回の試合結果はそのままで、{isTeamBattle(season) ? 'チーム対抗の試合' : '総当たりの試合'}(先攻未定)の回が末尾に追加されます。
        </p>
      </Card>

      {/* Delete confirmation modal */}
      {showDeleteConfirm && (
        <div
          style={{
            position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 500, padding: '1rem',
          }}
        >
          <Card style={{ maxWidth: '400px', width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
            <h2 style={{ fontSize: '1.125rem', fontWeight: 700, color: '#1e293b', marginBottom: '12px' }}>
              🗑️ スケジュールを削除
            </h2>
            <p style={{ color: '#475569', fontSize: '0.9375rem', marginBottom: '8px' }}>
              <strong>{season.name}</strong> のすべてのデータを削除します。
            </p>
            <p style={{ color: '#ef4444', fontSize: '0.875rem', marginBottom: '24px' }}>
              この操作は取り消せません。
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <HoverButton onClick={() => setShowDeleteConfirm(false)} variant="ghost">
                キャンセル
              </HoverButton>
              <HoverButton onClick={handleDelete} disabled={deleting} variant="danger">
                {deleting ? '削除中...' : '削除する'}
              </HoverButton>
            </div>
          </Card>
        </div>
      )}
    </main>
  );
}
