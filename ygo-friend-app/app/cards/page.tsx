'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import CardDetail from '@/app/components/CardDetail';
import CardStage from '@/app/components/CardStage';
import { adminFetch, Button, Card, inputStyle, Message, OperatorPanelButton, useOperatorPanel } from '@/app/tournament/admin/_components/admin-ui';
import { ROULETTE_TOURNAMENTS } from '@/lib/tournament/registry';
import type { YgoCardInfo } from '@/lib/cards/types';
import type { RestrictionRule } from '@/lib/roulette/types';
import type { PublicWheel } from '@/lib/wheel/types';

const tournament = ROULETTE_TOURNAMENTS[ROULETTE_TOURNAMENTS.length - 1];
/** 画像がそろってから、当たりのカードを出すまでの時間 */
const DRAW_MS = 5000;
/** 画像がそろうのを待つ時間の上限 */
const LOAD_MAX_MS = 3000;

/** 流すカードの画像を読み込む。裏向きのまま終わらないように、そろうまで少し待つ */
function preload(cids: number[]): Promise<unknown> {
  const load = (cid: number) => new Promise<void>(done => {
    const img = new Image();
    img.onload = img.onerror = () => done();
    img.src = `/api/cards/${cid}/image`;
  });
  return Promise.race([Promise.all(cids.map(load)), new Promise(done => setTimeout(done, LOAD_MAX_MS))]);
}

const label: React.CSSProperties = { display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '4px' };

/** 引いたカードを、大会の全員共通の縛りにする */
function CommonRuleForm({ card }: { card: YgoCardInfo }) {
  const [wheel, setWheel] = useState<PublicWheel | null>(null);
  const [rules, setRules] = useState<RestrictionRule[]>([]);
  const [sessionId, setSessionId] = useState('');
  const [ruleId, setRuleId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [addedCid, setAddedCid] = useState<number>();

  useEffect(() => {
    Promise.all([
      adminFetch<PublicWheel>(`/api/wheel/${tournament.id}`),
      adminFetch<RestrictionRule[]>('/api/roulette/rules'),
    ]).then(([w, r]) => {
      setWheel(w);
      setRules(r.filter(x => !x.archived));
      setSessionId(w.selection.sessionId ?? '');
    }).catch(e => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const added = addedCid === card.cid;
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await adminFetch(`/api/roulette/${tournament.id}/common`, { method: 'POST', body: JSON.stringify({ sessionId, cid: card.cid, ruleId: ruleId || undefined }) });
      setAddedCid(card.cid);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <h2 style={{ fontSize: '1rem', fontWeight: 700 }}>🌐 全員共通の縛りにする{wheel && <span style={{ fontSize: '0.8125rem', fontWeight: 400, color: '#64748b' }}> {wheel.tournamentName}</span>}</h2>
      <div>
        <label htmlFor="c-session" style={label}>反映する回</label>
        <select id="c-session" value={sessionId} onChange={e => { setSessionId(e.target.value); setAddedCid(undefined); }} style={inputStyle}>
          <option value="">選んでください</option>
          {wheel?.sessions.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="c-rule" style={label}>紐付ける縛りルール</label>
        <select id="c-rule" value={ruleId} onChange={e => { setRuleId(e.target.value); setAddedCid(undefined); }} style={inputStyle}>
          <option value="">なし(カードだけ)</option>
          {rules.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </div>
      <Message text={error} kind="error" />
      {added ? (
        <>
          <Message text={`「${card.name}」を全員共通の縛りにしました`} kind="success" />
          <div style={{ display: 'flex', gap: '6px 16px', flexWrap: 'wrap', fontSize: '0.8125rem' }}>
            <Link href={`${tournament.archivePath}?tab=restriction`} style={{ color: '#2563eb' }}>大会の縛りルールを見る ▶</Link>
            <Link href={`/wheel/${tournament.id}?operate=1`} style={{ color: '#2563eb' }}>取り消し・Discord への投稿はルーレットの画面へ ▶</Link>
          </div>
        </>
      ) : (
        <Button disabled={busy || !sessionId} onClick={submit}>{busy ? '反映しています...' : 'このカードを全員共通の縛りにする'}</Button>
      )}
    </Card>
  );
}

export default function RandomCardPage() {
  const [card, setCard] = useState<YgoCardInfo | null>(null);
  const [cids, setCids] = useState<number[]>([]);
  /** 当たりのカード。結果(card)として出すのは、演出が終わってから */
  const [winner, setWinner] = useState<YgoCardInfo>();
  const [remainingMs, setRemainingMs] = useState<number>();
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const [error, setError] = useState('');
  const [panelOpen, setPanelOpen] = useOperatorPanel();

  const draw = async () => {
    setBusy(true);
    setError('');
    setRemainingMs(undefined);
    try {
      const next = await adminFetch<{ card: YgoCardInfo; cids: number[] }>('/api/cards/random');
      setCids(next.cids);
      setWinner(next.card);
      await preload(next.cids);
      setRemainingMs(DRAW_MS);
      timer.current = setTimeout(() => {
        setCard(next.card);
        setBusy(false);
      }, DRAW_MS);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <main className="page-main" style={{ maxWidth: '720px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <h1 style={{ fontSize: '1.25rem', fontWeight: 'bold', color: '#1e293b' }}>🃏 ランダムカード</h1>
      {/* 引くたびにボタンが動かないように、カードの上に置く */}
      <Button variant="danger" disabled={busy} onClick={draw} style={{ minHeight: '56px', fontSize: '1.125rem' }}>
        {busy ? '引いています...' : card ? '🃏 もう1枚引く' : '🃏 全カードから1枚引く'}
      </Button>
      <Message text={error} kind="error" />
      <CardStage cids={cids} drawing={busy} remainingMs={remainingMs} winner={winner} />
      <div aria-live="polite">
        {card && !busy && <Card><CardDetail card={card} name={card.name} text={card.text} imageWidth={0} /></Card>}
      </div>
      {card && !busy && <OperatorPanelButton open={panelOpen} onChange={setPanelOpen} />}
      {card && !busy && panelOpen && <CommonRuleForm card={card} />}
    </main>
  );
}
