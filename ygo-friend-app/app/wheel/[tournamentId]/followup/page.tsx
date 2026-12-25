'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { findRouletteTournament } from '@/lib/tournament/registry';
import { boardItems, excludedFor, WHEEL_MIN_ITEMS } from '@/lib/wheel/logic';
import { sameTask } from '@/lib/roulette/followup';
import type { FollowUpTask } from '@/lib/roulette/types';
import type { PublicWheel, WheelList } from '@/lib/wheel/types';
import { adminFetch, Button, Card, inputStyle, Message } from '@/app/tournament/admin/_components/admin-ui';
import PlayerIcon, { usePlayerIcons } from '@/app/components/PlayerIcon';
import LinkText from '@/app/components/LinkText';
import WheelSvg from '../../_components/WheelSvg';
import { SoundToggle, useWheel } from '../../_components/useWheel';

/** 結果を見せてから、次の抽選や元の画面へ自動で移るまでの時間 */
const AUTO_NEXT_MS = 6000;

type TaskRef = Pick<FollowUpTask, 'drawId' | 'playerId' | 'ruleId'>;
const refOf = ({ drawId, playerId, ruleId }: TaskRef): TaskRef => ({ drawId, playerId, ruleId });

/**
 * 続けて行う抽選のページ。
 * 「全種族から選ばれた種族の…」のような縛りが出たときにここへ移り、別のルーレットを回して、結果をその縛りに付ける。
 */
export default function FollowUpPage({ params }: { params: { tournamentId: string } }) {
  const tournament = findRouletteTournament(params.tournamentId);
  const query = useSearchParams();
  const router = useRouter();
  const icons = usePlayerIcons();
  /** 自動で移らず、この画面にとどまる */
  const [stay, setStay] = useState(false);
  const wheel = useWheel(params.tournamentId, true);
  const { base, data, loadError, rotation, transitionMs, rotorRef, spinning, shownSpin, busy, error, call } = wheel;
  const [lists, setLists] = useState<WheelList[] | null>(null);
  const [selected, setSelected] = useState<TaskRef | null>(() => {
    const [drawId, playerId, ruleId] = ['draw', 'player', 'rule'].map(k => query.get(k));
    return drawId && playerId && ruleId ? { drawId, playerId, ruleId } : null;
  });
  /** 縛りルールで決めたリストから変えたとき、または決まっていないときに選んだリスト */
  const [pickedListId, setPickedListId] = useState('');

  useEffect(() => {
    fetch('/api/wheel/lists', { cache: 'no-store' }).then(r => r.json()).then(l => setLists(Array.isArray(l) ? l : [])).catch(() => setLists([]));
  }, []);

  const tasks = data?.followUps ?? [];
  // 選んだ抽選がなければ(直接開いたときや、引き直しで消えたとき)、まだ終わっていない最初のもの
  const task = tasks.find(t => selected && sameTask(t, selected)) ?? tasks.find(t => !t.result);
  const pending = tasks.filter(t => !t.result);
  const others = pending.filter(t => !task || !sameTask(t, task));

  const spin = data?.current?.followUpFor && task && sameTask(data.current.followUpFor, task) ? data.current : undefined;
  const shown = !spinning && spin && shownSpin?.id === spin.id ? spin : undefined;
  const presetId = lists?.find(l => l.id === task?.listId)?.id ?? '';
  const list = lists?.find(l => l.id === (pickedListId || presetId));
  // 回している間と止まったあとは回したときの盤面、それ以外は選んでいるリスト
  const useSpinBoard = spin && (spinning || !list || spin.listId === list.id);
  const items = useSpinBoard ? spin.items : list ? boardItems(list.items) : [];
  const excludedIds = useSpinBoard
    ? spin.excludedItemIds
    : list && task ? excludedFor(list.id, items, (data?.picks ?? []).filter(p => p.spinId !== task.result?.spinId), task.playerId, Boolean(data?.avoidCrossDuplicate)) : [];
  // 止まってから反映が終わるまでは、前の結果(回し直しの場合)を出さない
  const result = spinning || (spin && !spin.applied) ? undefined : task?.result;
  const otherSpinning = spinning && !spin;

  const blocker = !list
    ? '回すルーレットを選んでください'
    : boardItems(list.items).length < WHEEL_MIN_ITEMS
      ? `このリストは項目が${WHEEL_MIN_ITEMS}件以上ないため回せません`
      : null;

  const selectTask = (t: FollowUpTask) => {
    setSelected(refOf(t));
    setPickedListId('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const start = () => {
    if (!task || !list) return;
    if (task.result && !confirm(`いまの結果「${task.result.title}」を取り消して、回し直しますか？`)) return;
    setSelected(refOf(task));
    call(() => adminFetch<PublicWheel>(`${base}/spin`, { method: 'POST', body: JSON.stringify({ listId: list.id, followUp: refOf(task), redo: Boolean(task.result) }) }));
  };

  const backHref = task && !task.fromWheel ? `/tournament/admin/roulette/${params.tournamentId}` : `/wheel/${params.tournamentId}`;
  const backLabel = task && !task.fromWheel ? '縛りルール抽選に戻る' : 'ルーレットに戻る';

  // 自分の画面で止まったのを見届けたら、同じ人の残り(まとめて発表したときは同じ抽選の残り)か、元の画面へ移る
  const autoNext = task && others.find(t => t.drawId === task.drawId && (!task.fromWheel || t.playerId === task.playerId));
  const autoReady = Boolean(result && shown && transitionMs > 0 && !stay && !error);
  const autoKey = autoReady ? `${spin?.id}:${autoNext ? `${autoNext.playerId}:${autoNext.ruleId}` : 'back'}` : '';
  useEffect(() => {
    if (!autoKey) return;
    const timer = setTimeout(() => (autoNext ? selectTask(autoNext) : router.push(backHref)), AUTO_NEXT_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoKey]);

  if (!tournament) return <main className="page-main"><p>ルーレットが紐付いていない大会です。</p></main>;

  return (
    <main className="page-main" style={{ maxWidth: '720px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 'clamp(1.4rem, 5vw, 1.8rem)', fontWeight: 'bold', color: '#1e293b' }}>🎯 続けて抽選</h1>
        <Link href={backHref} style={{ fontSize: '0.8125rem', color: '#2563eb' }}>◀ {backLabel}</Link>
      </div>
      <Message text={loadError || error} kind="error" />

      {!data || !lists ? (
        <p style={{ color: '#94a3b8' }}>読み込み中...</p>
      ) : !task ? (
        <Card><p style={{ fontSize: '0.9375rem', color: '#475569' }}>続けて行う抽選はありません。</p></Card>
      ) : (
        <>
          <Card style={{ borderLeft: '6px solid #f59e0b' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '0.875rem', color: '#475569' }}>
              <PlayerIcon name={task.playerName} layers={icons[task.playerName]} size={60} />
              <span><b style={{ fontSize: '1.375rem', color: '#1e293b', overflowWrap: 'anywhere' }}>{task.playerName}</b>さん・{task.sessionLabel}</span>
            </div>
            <div style={{ fontSize: '1.0625rem', fontWeight: 800, color: '#1e293b', marginTop: '6px', overflowWrap: 'anywhere' }}>⛓️ {task.ruleName}</div>
            {task.ruleDescription && <p style={{ fontSize: '0.875rem', color: '#475569', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.7, marginTop: '4px' }}>{task.ruleDescription}</p>}
            <div aria-live="polite">
              {result && (
                <div style={{ marginTop: '12px', padding: '12px', borderRadius: '10px', background: '#fef9c3', border: '2px solid #facc15', textAlign: 'center' }}>
                  <div style={{ fontSize: '1.375rem', fontWeight: 800, color: '#854d0e', overflowWrap: 'anywhere' }}>🎯 {result.title}</div>
                  {result.description && <p style={{ fontSize: '0.875rem', color: '#334155', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.7, marginTop: '6px', textAlign: 'left' }}><LinkText text={result.description} /></p>}
                  <p style={{ fontSize: '0.75rem', color: '#15803d', marginTop: '6px' }}>✓ {task.playerName}さんのこの縛りに反映しました</p>
                </div>
              )}
            </div>
          </Card>

          {result && (
            others.length > 0 ? (
              <Button onClick={() => selectTask(others[0])} style={{ minHeight: '48px', whiteSpace: 'normal' }}>次の抽選へ({others[0].playerName}さん) ▶</Button>
            ) : (
              <Link href={backHref} style={{ display: 'block', textAlign: 'center', padding: '13px', borderRadius: '8px', background: '#2563eb', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>{backLabel} ▶</Link>
            )
          )}

          {autoReady && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', flexWrap: 'wrap', fontSize: '0.8125rem', color: '#475569' }}>
              <span>まもなく{autoNext ? '次の抽選' : '元の画面'}に移ります</span>
              <Button variant="outline" onClick={() => setStay(true)}>この画面にとどまる</Button>
            </div>
          )}

          <SoundToggle wheel={wheel} />
          <WheelSvg
            items={items}
            excludedIds={excludedIds}
            rotation={rotation}
            transitionMs={transitionMs}
            rotorRef={rotorRef}
            highlightId={shown && useSpinBoard ? shown.resultItemId : undefined}
          />

          <Card style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <label htmlFor="f-list" style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '4px' }}>回すルーレット</label>
              <select id="f-list" value={list?.id ?? ''} disabled={busy || spinning} onChange={e => setPickedListId(e.target.value)} style={{ ...inputStyle, minHeight: '44px', fontFamily: 'inherit' }}>
                {!list && <option value="">選んでください</option>}
                {lists.map(l => <option key={l.id} value={l.id}>{l.name}({boardItems(l.items).length}件)</option>)}
              </select>
            </div>
            <Button
              variant={result ? 'outline' : 'danger'}
              disabled={busy || spinning || Boolean(blocker)}
              onClick={start}
              style={{ minHeight: '52px', fontSize: result ? '0.9375rem' : '1.125rem' }}
            >
              {otherSpinning ? 'ほかのルーレットが回っています...' : spinning ? '回転中...' : result ? '🔄 回し直す' : '🎯 回す'}
            </Button>
            {blocker && !spinning && <p style={{ fontSize: '0.8125rem', color: '#b45309' }}>{blocker}</p>}
            <p style={{ fontSize: '0.75rem', color: '#64748b' }}>見ている人の「ルーレット」のページにも、同じように回って表示されます。</p>
          </Card>

          {others.length > 0 && !spinning && (
            <Card>
              <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b', marginBottom: '10px' }}>ほかに残っている抽選({others.length}件)</h2>
              <ul style={{ padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {others.map(t => (
                  <li key={`${t.drawId}-${t.playerId}-${t.ruleId}`} style={{ listStyle: 'none' }}>
                    <Button variant="outline" onClick={() => selectTask(t)} style={{ width: '100%', textAlign: 'left', whiteSpace: 'normal' }}>
                      {t.playerName}さん・{t.sessionLabel}「{t.ruleName}」
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </main>
  );
}
