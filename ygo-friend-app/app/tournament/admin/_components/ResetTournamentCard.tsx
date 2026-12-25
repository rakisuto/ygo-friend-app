'use client';

import { useState } from 'react';
import type { Season } from '../../types';
import type { TournamentRoulette } from '@/lib/roulette/types';
import type { PublicWheel } from '@/lib/wheel/types';
import { adminFetch, Button, Card, Message } from './admin-ui';

const listStyle: React.CSSProperties = { margin: '4px 0 14px', paddingLeft: '1.25rem', listStyle: 'disc', fontSize: '0.875rem', color: '#334155', lineHeight: 1.8 };

/** 大会のデータをまとめて消すボタン。押したあとに、消える内容を確認してから実行する */
export default function ResetTournamentCard({ tournamentId, season, onReset }: {
  tournamentId: string;
  season: Season | null;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<{ draws: number; picks: number }>();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const start = async () => {
    setOpen(true);
    setAgreed(false);
    setError('');
    setDone(false);
    setCounts(undefined);
    try {
      const [roulette, wheel] = await Promise.all([
        adminFetch<TournamentRoulette>(`/api/roulette/${tournamentId}?all=1`),
        adminFetch<PublicWheel>(`/api/wheel/${tournamentId}`),
      ]);
      setCounts({ draws: roulette.draws.length, picks: wheel.picks.length });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const reset = async () => {
    setBusy(true);
    setError('');
    try {
      await adminFetch(`/api/tournament/${tournamentId}/reset`, { method: 'POST' });
      setOpen(false);
      setDone(true);
      onReset();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ marginTop: '24px', border: '1px solid #fecaca' }}>
      <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b', marginBottom: '4px' }}>🧹 大会データを初期化</h2>
      <p style={{ fontSize: '0.8125rem', color: '#64748b', lineHeight: 1.7, marginBottom: '12px' }}>
        試しに入れた参加者・試合・チーム分け・縛りの抽選結果・ルーレットの記録を、まとめて消します。縛りルールとルーレットのリストは残ります。
      </p>
      {done && <div style={{ marginBottom: '12px' }}><Message kind="success" text="大会データを初期化しました" /></div>}
      <Button variant="danger" onClick={start}>🧹 大会データを初期化</Button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-title"
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1300, padding: '1rem' }}
        >
          <Card style={{ maxWidth: '440px', width: '100%', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
            <h2 id="reset-title" style={{ fontSize: '1.125rem', fontWeight: 700, color: '#1e293b', marginBottom: '12px' }}>大会データを初期化しますか？</h2>
            <p style={{ fontSize: '0.875rem', fontWeight: 700, color: '#dc2626' }}>消えるもの</p>
            <ul style={listStyle}>
              <li>{season ? `「${season.name}」の参加者${season.players.length}人・全${season.sessions.length}回の試合と点数` : '参加者・試合・点数(今は登録なし)'}</li>
              <li>大会概要・チーム分け・あみだくじ</li>
              <li>縛りの抽選結果と、続けて抽選の結果({counts ? `${counts.draws}件の抽選` : '確認中...'})</li>
              <li>ルーレットで選ばれた項目の記録({counts ? `${counts.picks}件` : '確認中...'})</li>
            </ul>
            <p style={{ fontSize: '0.875rem', fontWeight: 700, color: '#15803d' }}>残るもの</p>
            <ul style={listStyle}>
              <li>縛りルールとメンバー一覧</li>
              <li>ルーレットのリストと、縛りルールへの紐付け</li>
              <li>抽選の設定(対象のプレイヤーだけは選び直し)・画像ライブラリ</li>
            </ul>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '40px', fontSize: '0.875rem', fontWeight: 700, color: '#1e293b', cursor: 'pointer' }}>
              <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} style={{ width: '18px', height: '18px', flexShrink: 0 }} />
              元に戻せないことを確認しました
            </label>
            {error && <div style={{ marginTop: '8px' }}><Message kind="error" text={error} /></div>}
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
              <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>キャンセル</Button>
              <Button variant="danger" onClick={reset} disabled={!agreed || busy}>{busy ? '初期化中...' : '初期化する'}</Button>
            </div>
          </Card>
        </div>
      )}
    </Card>
  );
}
