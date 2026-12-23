'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { findRouletteTournament } from '@/lib/tournament/registry';
import { landingAngle, segmentColors, WHEEL_MIN_ITEMS } from '@/lib/wheel/logic';
import { groupByTeam, TEAM_COLORS } from '@/lib/tournament/team';
import type { PublicWheel, WheelSpin } from '@/lib/wheel/types';
import { usePinGate } from '@/app/tournament/admin/_components/admin-ui';
import WheelSvg from '../_components/WheelSvg';
import { audioReady, playFanfare, playStart, playTick, unlockAudio } from '../_components/sound';

const SOUND_KEY = 'ygo:wheelSound';

const POLL_MS = 2000;

const card: React.CSSProperties = {
  background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
};
const selectStyle: React.CSSProperties = {
  width: '100%', minHeight: '44px', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1',
  fontSize: '1rem', fontFamily: 'inherit', background: '#fff', color: '#1e293b',
};
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '4px' };

const mod = (a: number, m: number) => ((a % m) + m) % m;

/** これから行われる回(今日以降で最初の回。なければ最後の回) */
function defaultSessionId(sessions: PublicWheel['sessions']): string | undefined {
  const today = new Date().toISOString().slice(0, 10);
  return (sessions.find(s => s.date >= today) ?? sessions.at(-1))?.id;
}

export default function WheelPage({ params }: { params: { tournamentId: string } }) {
  const tournament = findRouletteTournament(params.tournamentId);
  const [data, setData] = useState<PublicWheel | null>(null);
  const [loadError, setLoadError] = useState('');
  const [rotation, setRotation] = useState(0);
  const [transitionMs, setTransitionMs] = useState(0);
  const [spinning, setSpinning] = useState(false);
  /** 止まって結果を見せている回転 */
  const [shownSpin, setShownSpin] = useState<WheelSpin | null>(null);
  const [adminMode, setAdminMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const seenSpinId = useRef<string | null | undefined>(undefined);
  const rotationRef = useRef(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { pin, gate, adminFetch } = usePinGate();
  const isAdmin = adminMode && !!pin;
  const isAdminRef = useRef(false);
  isAdminRef.current = isAdmin;

  const base = `/api/wheel/${params.tournamentId}`;

  // 効果音(端末ごとにオン・オフを覚える。ブラウザの決まりで、画面を一度タップするまでは鳴らせない)
  const [soundOn, setSoundOn] = useState(true);
  const [audioOk, setAudioOk] = useState(false);
  const soundRef = useRef(true);
  soundRef.current = soundOn;
  const rotorRef = useRef<SVGGElement>(null);

  useEffect(() => {
    setSoundOn(localStorage.getItem(SOUND_KEY) !== 'off');
    const onTap = () => {
      if (!soundRef.current) return;
      unlockAudio();
      setTimeout(() => setAudioOk(audioReady()), 150);
    };
    window.addEventListener('pointerdown', onTap);
    return () => window.removeEventListener('pointerdown', onTap);
  }, []);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    if (next) {
      unlockAudio();
      setTimeout(() => setAudioOk(audioReady()), 150);
    }
  };

  /** 新しい回転が来たら、残り時間で回して止める。読み込んだ時点で止まっていれば、その位置に置くだけ */
  const handleData = useCallback((next: PublicWheel) => {
    setData(next);
    const spin = next.current;
    const firstLoad = seenSpinId.current === undefined;
    if (!spin) {
      seenSpinId.current = null;
      return;
    }
    if (spin.id === seenSpinId.current) return;
    seenSpinId.current = spin.id;

    const index = spin.items.findIndex(i => i.id === spin.resultItemId);
    const target = landingAngle(spin.items.length, index, spin.offset);
    const remaining = spin.startedAt + spin.durationMs - next.serverNow;
    clearTimeout(stopTimer.current);

    if (firstLoad || remaining < 400) {
      rotationRef.current = target;
      setTransitionMs(0);
      setRotation(target);
      setSpinning(false);
      setShownSpin(spin);
      return;
    }
    if (soundRef.current) playStart();
    const current = rotationRef.current;
    const to = current + spin.turns * 360 + mod(target - current, 360);
    rotationRef.current = to;
    setShownSpin(null);
    setSpinning(true);
    setTransitionMs(remaining);
    // 遷移の設定を先に反映してから回す
    requestAnimationFrame(() => requestAnimationFrame(() => setRotation(to)));
    stopTimer.current = setTimeout(() => {
      setSpinning(false);
      setShownSpin(spin);
      if (soundRef.current) playFanfare();
      // 管理者の画面が止まったら、結果を大会の縛りルールに反映する
      if (isAdminRef.current) {
        adminFetchRef.current<PublicWheel>(`${base}/apply`, { method: 'POST' }).then(d => setData(d)).catch(() => {});
      }
    }, remaining);
  }, [base]);

  const adminFetchRef = useRef(adminFetch);
  adminFetchRef.current = adminFetch;

  const load = useCallback(async () => {
    try {
      const res = await fetch(base, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? `HTTP ${res.status}`);
      handleData(json as PublicWheel);
      setLoadError('');
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '読み込みに失敗しました');
    }
  }, [base, handleData]);

  useEffect(() => {
    load();
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(stopTimer.current);
    };
  }, [load]);

  // 回転中: 区切りが針を通過するたびに「カチッ」と鳴らす(盤面の実際の角度を読み取るので、減速に合わせて間隔が広がる)
  const spinItemCount = data?.current?.items.length ?? 0;
  useEffect(() => {
    if (!spinning || !soundOn || spinItemCount < 2) return;
    const seg = 360 / spinItemCount;
    let total = 0;
    let prev: number | null = null;
    let lastSlot: number | null = null;
    let lastTickAt = 0;
    let raf = 0;
    const loop = () => {
      const el = rotorRef.current;
      if (el) {
        const m = getComputedStyle(el).transform.match(/matrix\(([^,]+),\s*([^,]+)/);
        if (m) {
          const angle = (Math.atan2(parseFloat(m[2]), parseFloat(m[1])) * 180) / Math.PI;
          if (prev !== null) {
            let d = angle - prev;
            if (d > 180) d -= 360;
            if (d < -180) d += 360;
            total += d;
          }
          prev = angle;
          const slot = Math.floor(total / seg);
          const now = performance.now();
          // 速いときは鳴らしすぎないように間引く
          if (lastSlot !== null && slot !== lastSlot && now - lastTickAt > 35) {
            playTick();
            lastTickAt = now;
          }
          lastSlot = slot;
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [spinning, soundOn, spinItemCount]);

  const call = async (fn: () => Promise<PublicWheel>) => {
    setBusy(true);
    setError('');
    try {
      handleData(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const select = (patch: Record<string, unknown>) =>
    call(() => adminFetch<PublicWheel>(base, { method: 'PUT', body: JSON.stringify(patch) }));

  // 管理者になったとき、回が未選択なら、これから行われる回を選んでおく
  useEffect(() => {
    if (isAdmin && data && !data.selection.sessionId && data.sessions.length > 0) {
      select({ sessionId: defaultSessionId(data.sessions) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, data?.sessions.length]);

  const board = data?.board;
  const sel = data?.selection;
  const playerName = data?.players.find(p => p.id === sel?.playerId)?.name;
  const sessionLabel = data?.sessions.find(s => s.id === sel?.sessionId)?.label;
  const candidates = board ? board.items.filter(i => !board.excludedItemIds.includes(i.id)).length : 0;
  const shownItem = shownSpin?.items.find(i => i.id === shownSpin.resultItemId);
  const shownIndex = shownSpin ? shownSpin.items.findIndex(i => i.id === shownSpin.resultItemId) : -1;

  const spinBlocker = !board
    ? 'リストを選んでください'
    : board.items.length < WHEEL_MIN_ITEMS
      ? `項目が${WHEEL_MIN_ITEMS}件以上必要です`
      : !sel?.playerId
        ? 'メンバーを選んでください'
        : !sel.sessionId
          ? '反映する回を選んでください'
          : candidates === 0
            ? '止まれる項目がありません(リセットするか別のリストを選んでください)'
            : null;

  // 選ばれた項目(リセットするまで)をメンバーごとに
  const picksByPlayer = useMemo(() => {
    const map = new Map<string, { id: string; name: string; titles: string[] }>();
    for (const p of data?.picks ?? []) {
      // 回転中の結果は、止まるまで出さない
      if (spinning && p.spinId === data?.current?.id) continue;
      const g = map.get(p.playerId) ?? { id: p.playerId, name: p.playerName, titles: [] };
      g.titles.push(p.title);
      map.set(p.playerId, g);
    }
    return Array.from(map.values());
  }, [data, spinning]);

  if (!tournament) {
    return <main className="page-main"><p>ルーレットが紐付いていない大会です。</p></main>;
  }

  return (
    <main className="page-main" style={{ maxWidth: '720px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 'clamp(1.4rem, 5vw, 1.8rem)', fontWeight: 'bold', color: '#1e293b' }}>🎡 ルーレット</h1>
        <Link href={`${tournament.archivePath}?tab=restriction`} style={{ fontSize: '0.8125rem', color: '#2563eb' }}>
          {tournament.label}の縛りルール ▶
        </Link>
      </div>
      <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: '4px 0 16px', lineHeight: 1.7 }}>
        管理者が回すと、この画面にも同じように回って表示されます。止まった項目は、そのメンバーのその回の縛りルールになります。
      </p>

      {loadError && <p style={{ color: '#dc2626', fontSize: '0.875rem', marginBottom: '12px' }}>{loadError}</p>}

      {/* いま回す対象 */}
      <div style={{ ...card, marginBottom: '12px', display: 'flex', gap: '8px 16px', flexWrap: 'wrap', fontSize: '0.875rem', color: '#334155' }}>
        <span>📋 {board?.listName ?? 'リスト未選択'}</span>
        <span>👤 {spinning && data?.current ? data.current.playerName : playerName ?? 'メンバー未選択'}</span>
        <span>📅 {spinning && data?.current ? data.current.sessionLabel : sessionLabel ?? '回 未選択'}</span>
        <span style={{ color: '#64748b' }}>{data?.avoidCrossDuplicate ? 'メンバー間の重複なし' : 'メンバー間の重複あり'}</span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
        {soundOn && !audioOk && <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>画面をタップすると音が出ます</span>}
        <button
          type="button"
          onClick={toggleSound}
          aria-pressed={soundOn}
          style={{
            border: '1px solid #cbd5e1', borderRadius: '999px', padding: '6px 14px', minHeight: '36px', cursor: 'pointer',
            background: soundOn ? '#eff6ff' : '#fff', color: soundOn ? '#1d4ed8' : '#64748b', fontSize: '0.8125rem', fontWeight: 700, fontFamily: 'inherit',
          }}
        >
          {soundOn ? '🔊 効果音オン' : '🔇 効果音オフ'}
        </button>
      </div>

      <WheelSvg
        items={board?.items ?? []}
        excludedIds={board?.excludedItemIds ?? []}
        rotation={rotation}
        transitionMs={transitionMs}
        rotorRef={rotorRef}
        highlightId={!spinning && shownSpin && board?.listId === shownSpin.listId ? shownSpin.resultItemId : undefined}
      />
      {board && board.items.length === 0 && (
        <p style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.875rem', marginTop: '8px' }}>このリストには項目がありません</p>
      )}

      {/* 結果 */}
      <div style={{ minHeight: '24px', margin: '16px 0' }} aria-live="polite">
        {spinning && <p style={{ textAlign: 'center', fontWeight: 700, color: '#475569' }}>回転中...</p>}
        {!spinning && shownSpin && shownItem && (() => {
          const { bg, text } = segmentColors(shownItem, shownIndex);
          const plain = bg === '#ffffff' || bg === '#e2e8f0';
          return (
            <div style={{ ...card, border: '2px solid #facc15', textAlign: 'center' }}>
              <div style={{ fontSize: '0.8125rem', color: '#64748b', marginBottom: '6px' }}>
                {shownSpin.playerName}さん・{shownSpin.sessionLabel}
              </div>
              <div style={{ display: 'inline-block', padding: '6px 18px', borderRadius: '10px', background: plain ? '#fef9c3' : bg, color: plain ? '#854d0e' : text, fontSize: '1.375rem', fontWeight: 800, overflowWrap: 'anywhere' }}>
                {shownItem.title}
              </div>
              {shownItem.description && (
                <p style={{ fontSize: '0.9375rem', color: '#334155', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.7, marginTop: '10px', textAlign: 'left' }}>
                  {shownItem.description}
                </p>
              )}
              <p style={{ fontSize: '0.75rem', color: '#15803d', marginTop: '10px' }}>
                {shownSpin.applied || data?.current?.applied ? `✓ ${shownSpin.playerName}さんの${shownSpin.sessionLabel}の縛りルールに追加しました` : '縛りルールに追加しています...'}
              </p>
            </div>
          );
        })()}
      </div>

      {/* 管理者の操作 */}
      {!adminMode ? (
        <div style={{ textAlign: 'center', marginBottom: '16px' }}>
          <button
            type="button"
            onClick={() => setAdminMode(true)}
            style={{ background: 'none', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '8px 16px', color: '#475569', fontSize: '0.8125rem', fontFamily: 'inherit', cursor: 'pointer' }}
          >
            🔐 管理者として操作する
          </button>
        </div>
      ) : !pin ? (
        gate
      ) : data && (
        <div style={{ ...card, marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>管理者の操作</h2>
            <Link href="/tournament/admin/wheel-lists" style={{ fontSize: '0.8125rem', color: '#2563eb' }}>📋 リストを編集 ▶</Link>
          </div>
          <div>
            <label htmlFor="w-list" style={labelStyle}>リスト</label>
            <select id="w-list" value={sel?.listId ?? ''} disabled={busy || spinning} onChange={e => select({ listId: e.target.value })} style={selectStyle}>
              <option value="">選んでください</option>
              {data.lists.map(l => <option key={l.id} value={l.id}>{l.name}({l.count}件)</option>)}
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <div>
              <label htmlFor="w-player" style={labelStyle}>メンバー</label>
              <select id="w-player" value={sel?.playerId ?? ''} disabled={busy || spinning} onChange={e => select({ playerId: e.target.value })} style={selectStyle}>
                <option value="">選んでください</option>
                {groupByTeam(data, data.players, p => p).map(g => {
                  const options = g.items.map(p => <option key={p.id} value={p.id}>{p.name}</option>);
                  return g.label ? <optgroup key={g.label} label={g.label}>{options}</optgroup> : options;
                })}
              </select>
            </div>
            <div>
              <label htmlFor="w-session" style={labelStyle}>反映する回</label>
              <select id="w-session" value={sel?.sessionId ?? ''} disabled={busy || spinning} onChange={e => select({ sessionId: e.target.value })} style={selectStyle}>
                <option value="">選んでください</option>
                {data.sessions.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </div>
          </div>
          {data.players.length === 0 && <p style={{ fontSize: '0.75rem', color: '#b45309' }}>大会のメンバーがまだいません。大会の管理画面でシーズンを作成してください。</p>}
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.875rem', color: '#334155', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={data.avoidCrossDuplicate}
              disabled={busy || spinning}
              onChange={e => select({ avoidCrossDuplicate: e.target.checked })}
              style={{ width: '18px', height: '18px' }}
            />
            メンバー間でも同じ項目にしない
          </label>
          <p style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '-6px' }}>同じメンバーに同じ項目が付くことは、この設定にかかわらずありません。</p>

          <button
            type="button"
            disabled={busy || spinning || !!spinBlocker}
            onClick={() => call(() => adminFetch<PublicWheel>(`${base}/spin`, { method: 'POST', body: JSON.stringify({ listId: sel?.listId, playerId: sel?.playerId, sessionId: sel?.sessionId }) }))}
            style={{
              minHeight: '52px', borderRadius: '12px', border: 'none', fontSize: '1.125rem', fontWeight: 800, fontFamily: 'inherit',
              background: busy || spinning || spinBlocker ? '#cbd5e1' : '#dc2626', color: '#fff', cursor: busy || spinning || spinBlocker ? 'not-allowed' : 'pointer',
            }}
          >
            {spinning ? '回転中...' : '🎡 回す'}
          </button>
          {spinBlocker && !spinning && <p style={{ fontSize: '0.8125rem', color: '#b45309', marginTop: '-4px' }}>{spinBlocker}</p>}
          {error && <p style={{ fontSize: '0.875rem', color: '#dc2626' }}>{error}</p>}
        </div>
      )}

      {/* これまでの結果(リセットするまで) */}
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>これまでの結果</h2>
          {isAdmin && (data?.picks.length ?? 0) > 0 && (
            <button
              type="button"
              disabled={busy || spinning}
              onClick={() => {
                if (!confirm('これまでの結果をリセットしますか？\n選ばれた項目に、また止まるようになります。\n(大会の縛りルールに追加した結果は消えません)')) return;
                call(() => adminFetch<PublicWheel>(`${base}/reset`, { method: 'POST' })).then(() => setShownSpin(null));
              }}
              style={{ background: 'none', border: '1px solid #fca5a5', borderRadius: '8px', padding: '6px 12px', color: '#dc2626', fontSize: '0.8125rem', fontFamily: 'inherit', cursor: 'pointer' }}
            >
              🔄 リセット
            </button>
          )}
        </div>
        {picksByPlayer.length === 0 ? (
          <p style={{ fontSize: '0.875rem', color: '#94a3b8' }}>まだ結果はありません。</p>
        ) : (
          groupByTeam(data ?? undefined, picksByPlayer, g => g).map(group => (
          <div key={group.label ?? 'all'} style={{ marginBottom: group.label ? '14px' : 0 }}>
          {group.label && <div style={{ fontSize: '0.8125rem', fontWeight: 800, marginBottom: '6px', color: group.team ? TEAM_COLORS[group.team].solid : '#64748b' }}>{group.label}</div>}
          <ul style={{ padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {group.items.map(g => (
              <li key={g.name} style={{ listStyle: 'none', display: 'flex', gap: '10px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700, color: '#1e293b', minWidth: '5em' }}>{g.name}</span>
                <span style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', flex: 1 }}>
                  {g.titles.map((t, i) => (
                    <span key={`${t}-${i}`} style={{ fontSize: '0.8125rem', padding: '3px 10px', borderRadius: '999px', background: '#fef9c3', color: '#854d0e', border: '1px solid #fde047' }}>{t}</span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
          </div>
          ))
        )}
      </div>
    </main>
  );
}
