'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { findRouletteTournament } from '@/lib/tournament/registry';
import { isTeamBattle, TEAM_COLORS, TEAM_KEYS, teamLabel } from '@/lib/tournament/team';
import { drawFinished, teamOfStart, traceProgress } from '@/lib/team/amida';
import type { AmidaStyle, PublicTeams } from '@/lib/team/types';
import { adminFetch, OperatorPanelButton, useOperatorPanel } from '@/app/tournament/admin/_components/admin-ui';
import { playDecide, playStart, unlockAudio } from '@/app/wheel/_components/sound';
import BgmControl from '@/app/wheel/_components/BgmControl';
import PlayerIcon, { usePlayerIcons } from '@/app/components/PlayerIcon';
import { useConfirm } from '@/app/tournament/admin/_components/useConfirm';
import AmidaSvg, { AmidaPrepSvg } from '../_components/AmidaSvg';

const POLL_MS = 2000;
/** 効果音のオン・オフは、ルーレットの設定と共通 */
const SOUND_KEY = 'ygo:wheelSound';

const card: React.CSSProperties = {
  background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
};

export default function TeamDrawPage({ params }: { params: { tournamentId: string } }) {
  const tournament = findRouletteTournament(params.tournamentId);
  const base = `/api/teams/${params.tournamentId}`;
  const [data, setData] = useState<PublicTeams | null>(null);
  /** サーバーの時計に合わせた現在時刻 */
  const [now, setNow] = useState(0);
  const clockOffset = useRef(0);
  const [loadError, setLoadError] = useState('');
  const [panelOpen, setPanelOpen] = useOperatorPanel();
  const [style, setStyle] = useState<AmidaStyle>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [soundOn, setSoundOn] = useState(true);
  const icons = usePlayerIcons();
  const { ask, dialog } = useConfirm();

  const receive = useCallback((next: PublicTeams) => {
    clockOffset.current = next.serverNow - Date.now();
    setNow(next.serverNow);
    setData(next);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch(base, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? `HTTP ${res.status}`);
      receive(json as PublicTeams);
      setLoadError('');
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '読み込みに失敗しました');
    }
  }, [base, receive]);

  useEffect(() => {
    setSoundOn(localStorage.getItem(SOUND_KEY) !== 'off');
    window.addEventListener('pointerdown', unlockAudio);
    load();
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pointerdown', unlockAudio);
    };
  }, [load]);

  const draw = data?.draw;
  const running = Boolean(draw && !drawFinished(draw, now));

  // たどっている間だけ、画面を動かし続ける。人が着くたびに音を鳴らす
  useEffect(() => {
    if (!draw || !running) return;
    if (soundOn) playStart();
    let raf = 0;
    let arrived = -1;
    const loop = () => {
      const t = Date.now() + clockOffset.current;
      const count = draw.players.filter((_, i) => traceProgress(draw.style, i, t - draw.startedAt) >= 1).length;
      if (soundOn && arrived >= 0 && count > arrived) {
        playDecide(count === draw.players.length);
      }
      arrived = count;
      setNow(t);
      if (drawFinished(draw, t)) load();
      else raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw?.id, running, soundOn]);

  const start = async () => {
    if (data && isTeamBattle(data) && !(await ask('スタートすると、いまのチームは変わり、対戦カードも組み直されます。\n(入力済みの試合は消えません)\nスタートしますか？', { okLabel: 'スタート' }))) return;
    act({ action: 'start', style });
  };

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    try {
      receive(await adminFetch<PublicTeams>(`${base}/shuffle`, { method: 'POST', body: JSON.stringify(body) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!tournament) {
    return <main className="page-main"><p>チーム分けの対象になっていない大会です。</p></main>;
  }

  const prep = data?.prep;
  const nameOf = (id: string | null) => data?.players.find(p => p.id === id)?.name ?? null;
  const waiting = prep && data ? data.players.filter(p => !prep.seats.includes(p.id)) : [];
  const canPrepare = Boolean(data?.ready && data.mode === 'team' && !busy && !running);

  const elapsed = draw ? now - draw.startedAt : 0;
  // くじの途中は、着いた人から順に出す。それ以外は、大会のいまのチーム分けを出す
  const members = running && draw
    ? draw.players.flatMap((p, i) => (traceProgress(draw.style, i, elapsed) >= 1 ? [{ ...p, team: teamOfStart(draw, i) }] : []))
    : data?.players ?? [];
  // 手動で変えたあとなど、くじの結果といまのチーム分けが違うときは知らせる
  const changedAfterDraw = Boolean(draw && data && !running && draw.applied
    && draw.players.some((p, i) => data.players.find(x => x.id === p.id)?.team !== teamOfStart(draw, i)));

  return (
    <main className="page-main" style={{ maxWidth: '720px' }}>
      {dialog}
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 'clamp(1.4rem, 5vw, 1.8rem)', fontWeight: 'bold', color: '#1e293b' }}>🪜 チーム分け</h1>
        <Link href={tournament.archivePath} style={{ fontSize: '0.8125rem', color: '#2563eb' }}>大会ページ ▶</Link>
      </div>
      <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: '4px 0 16px', lineHeight: 1.7 }}>
        {data?.seasonName ?? tournament.label}のチーム分けです。管理者があみだくじを始めると、この画面にも同じように表示されます。
      </p>
      {loadError && <p style={{ color: '#dc2626', fontSize: '0.875rem', marginBottom: '12px' }}>{loadError}</p>}

      {data && data.mode !== 'team' ? (
        <div style={{ ...card, textAlign: 'center', color: '#64748b', fontSize: '0.875rem', marginBottom: '16px' }}>
          この大会は個人戦に設定されています。
        </div>
      ) : data && (
        <>
          <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
            <BgmControl />
            <button
              type="button"
              aria-pressed={soundOn}
              onClick={() => {
                setSoundOn(!soundOn);
                localStorage.setItem(SOUND_KEY, soundOn ? 'off' : 'on');
              }}
              style={{
                border: '1px solid #cbd5e1', borderRadius: '999px', padding: '6px 14px', minHeight: '36px', cursor: 'pointer', fontFamily: 'inherit',
                background: soundOn ? '#eff6ff' : '#fff', color: soundOn ? '#1d4ed8' : '#64748b', fontSize: '0.8125rem', fontWeight: 700,
              }}
            >
              {soundOn ? '🔊 効果音オン' : '🔇 効果音オフ'}
            </button>
          </div>

          <div style={{ ...card, marginBottom: '16px' }}>
            {prep ? (
              <>
                <AmidaPrepSvg names={prep.seats.map(nameOf)} icons={icons} />
                <p aria-live="polite" style={{ textAlign: 'center', fontSize: '0.875rem', fontWeight: 700, color: '#475569', marginTop: '8px', overflowWrap: 'anywhere' }}>
                  {waiting.length > 0 ? `線を選んでいます(まだの人: ${waiting.map(p => p.name).join('・')})` : '全員の線が決まりました。まもなくスタートします'}
                </p>
              </>
            ) : draw ? (
              <AmidaSvg draw={draw} elapsedMs={elapsed} teamNames={data.teamNames} icons={icons} />
            ) : (
              <p style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.875rem', padding: '32px 0' }}>あみだくじはまだ行われていません。</p>
            )}
            {!prep && changedAfterDraw && (
              <p style={{ fontSize: '0.75rem', color: '#b45309', textAlign: 'center', marginTop: '8px' }}>
                くじのあとにチームが変更されています。いまのチームは下のとおりです。
              </p>
            )}
          </div>

          {!prep && <div aria-live="polite" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
            {TEAM_KEYS.map(team => {
              const c = TEAM_COLORS[team];
              const list = members.filter(p => p.team === team);
              return (
                <div key={team} style={{ ...card, background: c.light, border: `2px solid ${c.border}`, minWidth: 0 }}>
                  <div style={{ fontWeight: 800, color: c.solid, marginBottom: '8px', overflowWrap: 'anywhere' }}>{teamLabel(data, team)}</div>
                  {list.length === 0
                    ? <div style={{ color: '#94a3b8', fontSize: '0.875rem' }}>{running ? '抽選中...' : '未定'}</div>
                    : list.map(p => <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0', fontWeight: 700, color: '#1e293b' }}>
                        <PlayerIcon name={p.name} layers={icons[p.name]} size={36} />
                        <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{p.name}</span>
                      </div>)}
                </div>
              );
            })}
          </div>}
        </>
      )}

      {panelOpen && draw && !running && !prep && (
        <Link
          href={`/tournament/admin/${tournament.id}`}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '52px', marginBottom: '16px', borderRadius: '12px', background: '#2563eb', color: '#fff', fontSize: '1.0625rem', fontWeight: 800, textDecoration: 'none' }}
        >
          ◀ 管理画面に戻る
        </Link>
      )}

      <OperatorPanelButton open={panelOpen} onChange={setPanelOpen} />
      {panelOpen && data && (
        <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>操作パネル</h2>
            <Link href={`/tournament/admin/${tournament.id}`} style={{ fontSize: '0.8125rem', color: '#2563eb' }}>⚙️ 個人戦/チーム戦・手動のチーム分け ▶</Link>
          </div>
          {!prep ? (
            <>
              <p style={{ fontSize: '0.8125rem', color: '#64748b', lineHeight: 1.7 }}>準備すると、だれがどの線にするかを選ぶ画面になります。まだ始まりません。</p>
              <button
                type="button"
                disabled={!canPrepare}
                onClick={() => act({ action: 'prepare' })}
                style={{ minHeight: '52px', borderRadius: '12px', border: 'none', fontSize: '1.0625rem', fontWeight: 800, fontFamily: 'inherit', color: '#fff', background: canPrepare ? '#2563eb' : '#cbd5e1', cursor: canPrepare ? 'pointer' : 'not-allowed' }}
              >
                {running ? 'たどっています...' : '🪜 あみだくじを準備する'}
              </button>
            </>
          ) : (
          <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' }}>
            {prep.seats.map((id, seat) => (
              <label key={seat} style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#374151' }}>
                {seat + 1}番の線
                <select
                  value={id ?? ''}
                  disabled={busy}
                  onChange={e => act({ action: 'seat', seat, playerId: e.target.value || null })}
                  style={{ display: 'block', width: '100%', minHeight: '44px', marginTop: '4px', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '1rem', fontFamily: 'inherit', background: '#fff', color: '#1e293b' }}
                >
                  <option value="">選んでください</option>
                  {data.players.map(p => <option key={p.id} value={p.id}>{p.name}{p.id !== id && prep.seats.includes(p.id) ? `(いま${prep.seats.indexOf(p.id) + 1}番)` : ''}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {([['🎲 残りをランダムに選ぶ', 'fill', waiting.length === 0], ['準備をやめる', 'cancel', false]] as const).map(([label, action, off]) => (
              <button key={action} type="button" disabled={busy || off} onClick={() => act({ action })} style={{ minHeight: '40px', padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontSize: '0.8125rem', fontWeight: 700, fontFamily: 'inherit', opacity: busy || off ? 0.5 : 1, cursor: busy || off ? 'default' : 'pointer' }}>
                {label}
              </button>
            ))}
          </div>
          <div role="radiogroup" aria-label="たどり方" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            {([['all', '全員一斉'], ['each', '1人ずつ']] as const).map(([key, label]) => (
              <label key={key} style={{ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '44px', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', border: `1px solid ${style === key ? '#93c5fd' : '#e2e8f0'}`, background: style === key ? '#eff6ff' : '#fff', fontSize: '0.875rem', fontWeight: 600 }}>
                <input type="radio" name="amida-style" checked={style === key} onChange={() => setStyle(key)} />
                {label}
              </label>
            ))}
          </div>
          <button
            type="button"
            disabled={busy || waiting.length > 0}
            onClick={start}
            style={{
              minHeight: '52px', borderRadius: '12px', border: 'none', fontSize: '1.125rem', fontWeight: 800, fontFamily: 'inherit', color: '#fff',
              ...(busy || waiting.length > 0 ? { background: '#cbd5e1', cursor: 'not-allowed' } : { background: '#dc2626', cursor: 'pointer' }),
            }}
          >
            ▶ スタート
          </button>
          {waiting.length > 0 && <p style={{ fontSize: '0.8125rem', color: '#b45309' }}>全員の線を選ぶとスタートできます。</p>}
          </>
          )}
          {!data.ready && <p style={{ fontSize: '0.8125rem', color: '#b45309' }}>先に大会の管理画面でシーズンを作成してください。</p>}
          {error && <p style={{ fontSize: '0.875rem', color: '#dc2626' }}>{error}</p>}
        </div>
      )}
    </main>
  );
}
