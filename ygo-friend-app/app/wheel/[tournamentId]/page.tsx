'use client';

import { useEffect, useMemo } from 'react';
import Link from 'next/link';
import { findRouletteTournament } from '@/lib/tournament/registry';
import { segmentColors, WHEEL_MIN_ITEMS, wheelRuleKey } from '@/lib/wheel/logic';
import { isTaskDone } from '@/lib/roulette/followup';
import { groupByTeam, TEAM_COLORS } from '@/lib/tournament/team';
import type { FollowUpTask } from '@/lib/roulette/types';
import type { PublicWheel } from '@/lib/wheel/types';
import { adminFetch, OperatorPanelButton, useOperatorPanel } from '@/app/tournament/admin/_components/admin-ui';
import PlayerIcon, { usePlayerIcons } from '@/app/components/PlayerIcon';
import PlayerOrder from '@/app/components/PlayerOrder';
import { MAX_SPINS_PER_PLAYER } from '@/lib/wheel/turns';
import LinkText from '@/app/components/LinkText';
import { useConfirm } from '@/app/tournament/admin/_components/useConfirm';
import { CARD_LIST_ID } from '@/lib/cards/types';
import CardStage from '@/app/components/CardStage';
import CardDetail from '@/app/components/CardDetail';
import DrawResults from '../_components/DrawResults';
import WheelSvg from '../_components/WheelSvg';
import { playTick } from '../_components/sound';
import { SoundToggle, TakenLabelSelect, useTakenLabel, useWheel } from '../_components/useWheel';

/** 止まってからこの時間がたっても反映されていなければ、手で反映できるようにする */
const APPLY_LATE_MS = 4000;

const card: React.CSSProperties = {
  background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
};
const selectStyle: React.CSSProperties = {
  width: '100%', minHeight: '44px', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1',
  fontSize: '1rem', fontFamily: 'inherit', background: '#fff', color: '#1e293b',
};
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '4px' };

/** これから行われる回(今日以降で最初の回。なければ最後の回) */
function defaultSessionId(sessions: PublicWheel['sessions']): string | undefined {
  const today = new Date().toISOString().slice(0, 10);
  return (sessions.find(s => s.date >= today) ?? sessions.at(-1))?.id;
}

export default function WheelPage({ params }: { params: { tournamentId: string } }) {
  const tournament = findRouletteTournament(params.tournamentId);
  const [panelOpen, setPanelOpen] = useOperatorPanel();
  const wheel = useWheel(params.tournamentId, panelOpen);
  const { base, data, loadError, rotation, transitionMs, rotorRef, spinning, shownSpin, setShownSpin, holding, busy, error, call, apply } = wheel;
  const icons = usePlayerIcons();
  const [takenLabel, setTakenLabel] = useTakenLabel();
  const { ask, dialog } = useConfirm();
  const select = (patch: Record<string, unknown>) =>
    call(() => adminFetch<PublicWheel>(base, { method: 'PUT', body: JSON.stringify(patch) }));

  // 操作パネルを開いたとき、回が未選択なら、これから行われる回を選んでおく
  useEffect(() => {
    if (panelOpen && data && !data.selection.sessionId && data.sessions.length > 0) {
      select({ sessionId: defaultSessionId(data.sessions) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelOpen, data?.sessions.length]);

  // 回っている間と、止まって結果を見せている間は、回したときの盤面と人を出す(先に次の人へ切り替わっていても)
  const activeSpin = spinning ? data?.current : holding ? shownSpin ?? undefined : undefined;
  const board: PublicWheel['board'] = activeSpin ?? data?.board;
  const sel = data?.selection;
  const playerName = data?.players.find(p => p.id === sel?.playerId)?.name;
  const bannerId = activeSpin?.playerId ?? sel?.playerId;
  const bannerName = activeSpin?.playerName ?? playerName;
  const sessionLabel = activeSpin?.sessionLabel ?? data?.sessions.find(s => s.id === sel?.sessionId)?.label;
  const spins = data?.spinsPerPlayer ?? 0;
  const progress = data?.progress ?? {};
  const allDone = spins > 0 && data !== null && data.players.length > 0 && data.players.every(p => progress[p.id]?.done);
  const progressText = (id: string) => (spins > 0 ? `${progress[id]?.count ?? 0}/${spins}回${progress[id]?.done ? ' ✓' : ''}` : `${progress[id]?.count ?? 0}回`);
  // 続けて行う抽選の盤面を出している間は、選んでいるリストの残りは分からない(回すときにサーバーで確かめる)
  const ownBoard = board && board.listId === sel?.listId ? board : undefined;
  const candidates = ownBoard ? ownBoard.items.filter(i => !ownBoard.excludedItemIds.includes(i.id)).length : 1;
  const listCount = data?.lists.find(l => l.id === sel?.listId)?.count;
  const shownItem = shownSpin?.items.find(i => i.id === shownSpin.resultItemId);
  const shownIndex = shownSpin ? shownSpin.items.findIndex(i => i.id === shownSpin.resultItemId) : -1;

  // 全カードの演出に出す当たり(抽選中は、最後に光を止める場所として使う)
  const stageSpin = spinning ? data?.current : shownSpin;
  const stageItem = stageSpin?.listId === CARD_LIST_ID ? stageSpin.items.find(i => i.id === stageSpin.resultItemId) : undefined;

  // いま選んでいる人に続けて行う抽選が残っていれば、次に回すのはそれ
  const task = spinning ? undefined : data?.nextFollowUp;
  const taskListId = task && (sel?.followUpListId ?? task.listId);
  const taskList = data?.lists.find(l => l.id === taskListId);
  const otherTask = task ? undefined : data?.followUps.find(f => !isTaskDone(f));
  const resume = (f: FollowUpTask) => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    select({ playerId: f.playerId, sessionId: f.sessionId });
  };

  // 止まってから大会に反映されるまでは、次に回すものが決まらないので待つ
  const current = data?.current;
  const applying = Boolean(current && !current.applied && !spinning);
  const applyLate = Boolean(applying && data && data.serverNow > current!.startedAt + current!.durationMs + APPLY_LATE_MS);

  const taskBlocker = !taskList
    ? '続けて回すルーレットを選んでください'
    : taskList.count < WHEEL_MIN_ITEMS
      ? `このリストは項目が${WHEEL_MIN_ITEMS}件以上ないため回せません`
      : board && board.items.length > 0 && board.listId === taskList.id && board.excludedItemIds.length >= board.items.length
        ? '止まれる項目がありません(リセットするか別のリストを選んでください)'
        : null;
  const spinBlocker = task ? taskBlocker : listCount === undefined
    ? 'リストを選んでください'
    : listCount < WHEEL_MIN_ITEMS
      ? `項目が${WHEEL_MIN_ITEMS}件以上必要です`
      : !sel?.playerId
        ? 'メンバーを選んでください'
        : !sel.sessionId
          ? '反映する回を選んでください'
          : candidates === 0
            ? '止まれる項目がありません(リセットするか別のリストを選んでください)'
            : null;

  const spin = () => {
    if (applying) return apply();
    const body = task
      ? { listId: taskListId, followUp: { drawId: task.drawId, playerId: task.playerId, ruleId: task.ruleId } }
      : { listId: sel?.listId, playerId: sel?.playerId, sessionId: sel?.sessionId };
    call(() => adminFetch<PublicWheel>(`${base}/spin`, { method: 'POST', body: JSON.stringify(body) }));
  };
  const redo = async (title: string, body: Record<string, unknown>) => {
    if (!(await ask(`いまの結果「${title}」を取り消して、回し直しますか？`, { okLabel: '回し直す' }))) return;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    call(() => adminFetch<PublicWheel>(`${base}/spin`, { method: 'POST', body: JSON.stringify(body) }));
  };
  const redoShown = () => {
    if (!shownSpin || !shownItem) return;
    redo(shownItem.title, shownSpin.followUpFor
      ? { listId: shownSpin.listId, followUp: shownSpin.followUpFor, redoSpinId: shownSpin.id }
      : { redoCard: { playerId: shownSpin.playerId, sessionId: shownSpin.sessionId, ruleId: wheelRuleKey(shownSpin) } });
  };
  const spinDisabled = busy || spinning || (applying ? !applyLate : !!spinBlocker);
  const spinLabel = spinning
    ? '回転中...'
    : applying
      ? (applyLate ? '結果を反映する' : '反映しています...')
      : task
        ? `🎯 続けて「${taskList?.name ?? '?'}」を回す${task.count > 1 ? `(${task.results.length + 1}/${task.count}枚目)` : ''}`
        : playerName ? `🎡 ${playerName}さんの分を${allDone ? '追加で' : ''}回す` : '🎡 回す';
  const spinColor = spinDisabled ? '#cbd5e1' : allDone && !task ? '#64748b' : task ? '#d97706' : '#dc2626';

  // 盤面の上に出す、いまの状況
  const activeRule = activeSpin?.followUpFor?.ruleName ?? (activeSpin ? undefined : task?.ruleName);
  const status = spinning
    ? '🎡 抽選中'
    : holding ? '🎉 決まりました' : task ? '🎯 続けて抽選' : allDone ? '✅ 全員の抽選が終わりました' : '次に回す人';

  // 選ばれた項目(リセットするまで)をメンバーごとに
  const picksByPlayer = useMemo(() => {
    const map = new Map<string, { id: string; name: string; titles: string[] }>();
    for (const p of data?.picks ?? []) {
      // 回転中の結果は、止まるまで出さない
      if (spinning && p.spinId === data?.current?.id) continue;
      const g = map.get(p.playerId) ?? { id: p.playerId, name: p.playerName, titles: [] };
      g.titles.push(p.ruleName ? `${p.ruleName} → 🎯 ${p.title}` : p.title);
      map.set(p.playerId, g);
    }
    return Array.from(map.values());
  }, [data, spinning]);

  if (!tournament) {
    return <main className="page-main"><p>ルーレットが紐付いていない大会です。</p></main>;
  }

  return (
    <main className="page-main" style={{ maxWidth: '720px' }}>
      {dialog}
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: '1.25rem', fontWeight: 'bold', color: '#1e293b' }}>🎡 ルーレット</h1>
        <Link href={`${tournament.archivePath}?tab=restriction`} style={{ fontSize: '0.8125rem', color: '#2563eb' }}>
          {data ? `${data.tournamentName}の縛りルール` : '縛りルール'} ▶
        </Link>
      </div>
      {loadError && <p style={{ color: '#dc2626', fontSize: '0.875rem', margin: '4px 0' }}>{loadError}</p>}

      {/* いま回す人と、その結果。止まっても下の盤面やボタンが動かないように、高さをそろえておく */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '14px', minHeight: '92px', margin: '4px 0' }}>
        {bannerName ? (
          <>
            <PlayerIcon name={bannerName} layers={icons[bannerName]} size={64} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: spinning ? '#dc2626' : '#64748b' }}>
                {status}{sessionLabel && ` ・ ${sessionLabel}`}
              </div>
              <div style={{ fontSize: '1.375rem', fontWeight: 800, color: '#1e293b', lineHeight: 1.3, overflowWrap: 'anywhere' }}>{bannerName}</div>
              <div style={{ fontSize: '0.875rem', fontWeight: 700, color: '#b45309', lineHeight: 1.4, overflowWrap: 'anywhere' }}>
                {activeRule && `${activeRule} → `}
                {holding && shownItem ? <span style={{ background: '#fef08a', borderRadius: '6px', padding: '1px 8px', color: '#854d0e', fontSize: '1rem' }}>{shownItem.title}</span> : `📋 ${board?.listName ?? 'リスト未選択'}`}
              </div>
            </div>
          </>
        ) : <span style={{ color: '#94a3b8', fontSize: '0.9375rem' }}>👤 メンバー未選択</span>}
      </div>

      {board?.listId === CARD_LIST_ID ? (
        <CardStage
          cids={(!spinning && shownSpin?.listId === CARD_LIST_ID ? shownSpin.items : board.items).flatMap(i => i.card?.cid ?? [])}
          drawing={spinning}
          remainingMs={spinning ? transitionMs : undefined}
          winner={stageItem?.card && { cid: stageItem.card.cid, name: stageItem.title }}
          onStep={wheel.soundOn ? playTick : undefined}
        />
      ) : <WheelSvg
        items={board?.items ?? []}
        excludedIds={board?.excludedItemIds ?? []}
        rotation={rotation}
        transitionMs={transitionMs}
        rotorRef={rotorRef}
        takenBy={data?.takenBy}
        takenLabel={takenLabel}
        icons={icons}
        highlightId={!spinning && shownSpin && board?.listId === shownSpin.listId ? shownSpin.resultItemId : undefined}
      />}
      {board && board.items.length === 0 && (
        <p style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.875rem', marginTop: '8px' }}>このリストには項目がありません</p>
      )}

      {/* 回すボタン。盤面のすぐ下に置き、続けて行う抽選もここから回す */}
      {panelOpen && data && (
        <div style={{ maxWidth: '440px', margin: '10px auto 0', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {task && !holding && (!task.listId || !taskList) && (
            <select aria-label="続けて回すルーレット" value={taskList?.id ?? ''} disabled={busy} onChange={e => select({ followUpListId: e.target.value })} style={selectStyle}>
              <option value="">続けて回すルーレットを選んでください</option>
              {data.lists.map(l => <option key={l.id} value={l.id}>{l.name}({l.count}件)</option>)}
            </select>
          )}
          <button
            type="button"
            disabled={spinDisabled}
            onClick={spin}
            style={{
              width: '100%', minHeight: '56px', padding: '8px 12px', borderRadius: '12px', border: 'none', fontSize: '1.125rem', fontWeight: 800, fontFamily: 'inherit',
              background: spinColor, color: '#fff', cursor: spinDisabled ? 'not-allowed' : 'pointer', overflowWrap: 'anywhere',
            }}
          >
            {spinLabel}
          </button>
          {spinBlocker && !spinning && !applying && <p style={{ fontSize: '0.8125rem', color: '#b45309', textAlign: 'center' }}>{spinBlocker}</p>}
          {error && <p role="alert" style={{ fontSize: '0.875rem', color: '#dc2626', textAlign: 'center' }}>{error}</p>}
          {otherTask && !spinning && !applying && (
            <button type="button" disabled={busy} onClick={() => resume(otherTask)} style={{ minHeight: '40px', padding: '8px 12px', borderRadius: '8px', background: '#fff7ed', border: '1px solid #fdba74', color: '#9a3412', fontSize: '0.8125rem', fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>
              🎯 {otherTask.playerName}さん({otherTask.sessionLabel})の「{otherTask.ruleName}」の続きが残っています
            </button>
          )}
        </div>
      )}

      {/* 結果 */}
      <div style={{ margin: '12px 0 16px' }} aria-live="polite">
        {!spinning && shownSpin && shownItem && (() => {
          const { bg, text } = segmentColors(shownItem, shownIndex);
          const plain = bg === '#ffffff' || bg === '#e2e8f0';
          return (
            <div style={{ ...card, border: '2px solid #facc15', textAlign: 'center' }}>
              <div style={{ fontSize: '0.8125rem', color: '#64748b', marginBottom: '6px' }}>
                <span style={{ display: 'inline-block', verticalAlign: 'middle', marginRight: '6px' }}><PlayerIcon name={shownSpin.playerName} layers={icons[shownSpin.playerName]} size={28} /></span>
                {shownSpin.playerName}さん・{shownSpin.sessionLabel}
                {shownSpin.followUpFor && <span style={{ display: 'block', fontWeight: 700, color: '#b45309', marginTop: '4px', overflowWrap: 'anywhere' }}>🎯 「{shownSpin.followUpFor.ruleName}」の続き</span>}
              </div>
              <div style={{ display: 'inline-block', padding: '6px 18px', borderRadius: '10px', background: plain ? '#fef9c3' : bg, color: plain ? '#854d0e' : text, fontSize: '1.375rem', fontWeight: 800, overflowWrap: 'anywhere' }}>
                {shownItem.title}
              </div>
              {shownItem.card ? (
                <div style={{ marginTop: '12px', fontSize: '0.9375rem', color: '#334155' }}>
                  <CardDetail card={shownItem.card} name={shownItem.title} text={shownItem.description} showName={false} />
                </div>
              ) : shownItem.description && (
                <p style={{ fontSize: '0.9375rem', color: '#334155', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.7, marginTop: '10px', textAlign: 'left' }}>
                  <LinkText text={shownItem.description} />
                </p>
              )}
              <p style={{ fontSize: '0.75rem', color: '#15803d', marginTop: '10px' }}>
                {shownSpin.applied || data?.current?.applied ? `✓ ${shownSpin.playerName}さんの${shownSpin.sessionLabel}の縛りルールに${shownSpin.followUpFor ? '反映' : '追加'}しました` : '縛りルールに追加しています...'}
              </p>
              {panelOpen && (shownSpin.followUpFor || shownItem.card) && !applying && (
                <button type="button" disabled={busy} onClick={redoShown} style={{ marginTop: '8px', background: 'none', border: 'none', color: '#64748b', fontSize: '0.8125rem', textDecoration: 'underline', fontFamily: 'inherit', cursor: 'pointer', padding: '6px' }}>
                  🔄 この結果を取り消して回し直す
                </button>
              )}
            </div>
          );
        })()}
      </div>

      {/* 順番 */}
      {data && data.players.length > 1 && (
        <ol aria-label="抽選する順番" style={{ listStyle: 'none', padding: 0, margin: '0 0 12px', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '6px' }}>
          {data.players.map((p, i) => {
            const current = p.id === bannerId;
            return (
              <li key={p.id} aria-current={current || undefined} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 10px 4px 5px', borderRadius: '999px', fontSize: '0.8125rem', color: '#1e293b', background: current ? '#fef9c3' : '#fff', border: `1px solid ${current ? '#eab308' : '#e2e8f0'}`, fontWeight: current ? 800 : 400 }}>
                <PlayerIcon name={p.name} layers={icons[p.name]} size={24} />
                <span>{i + 1}. {p.name}</span>
                <span style={{ color: progress[p.id]?.done ? '#15803d' : '#64748b', fontSize: '0.75rem' }}>{progressText(p.id)}</span>
              </li>
            );
          })}
        </ol>
      )}

      {board && board.listId !== CARD_LIST_ID && <TakenLabelSelect value={takenLabel} onChange={setTakenLabel} />}
      <SoundToggle wheel={wheel} />

      {/* 操作パネル */}
      <div style={{ marginBottom: '16px' }}><OperatorPanelButton open={panelOpen} onChange={setPanelOpen} /></div>
      {panelOpen && data && (
        <div style={{ ...card, marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>設定</h2>
            <span style={{ display: 'flex', gap: '4px 14px', flexWrap: 'wrap', justifyContent: 'flex-end', fontSize: '0.8125rem' }}>
              <Link href={`/tournament/admin/${tournament.id}`} style={{ color: '#2563eb' }}>⚙️ 大会の管理画面 ▶</Link>
              <Link href="/tournament/admin/wheel-lists" style={{ color: '#2563eb' }}>📋 リストを編集 ▶</Link>
            </span>
          </div>
          <div>
            <label htmlFor="w-list" style={labelStyle}>リスト</label>
            <select id="w-list" value={sel?.listId ?? ''} disabled={busy || spinning} onChange={e => select({ listId: e.target.value })} style={selectStyle}>
              <option value="">選んでください</option>
              {data.lists.map(l => <option key={l.id} value={l.id}>{l.name}({l.count}件)</option>)}
            </select>
          </div>
          {task && (
            <div>
              <label htmlFor="w-follow" style={labelStyle}>「{task.ruleName}」の続きで回すリスト</label>
              <select id="w-follow" value={taskList?.id ?? ''} disabled={busy || spinning} onChange={e => select({ followUpListId: e.target.value })} style={selectStyle}>
                {!taskList && <option value="">選んでください</option>}
                {data.lists.map(l => <option key={l.id} value={l.id}>{l.name}({l.count}件)</option>)}
              </select>
            </div>
          )}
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

          <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
            <span style={labelStyle}>抽選する順番</span>
            <PlayerOrder
              players={data.players}
              icons={icons}
              disabled={busy || spinning}
              currentId={sel?.playerId}
              note={progressText}
              onChange={order => select({ order })}
            />
          </div>
          <div>
            <label htmlFor="w-spins" style={labelStyle}>1人が回す回数</label>
            <select id="w-spins" value={spins} disabled={busy || spinning} onChange={e => select({ spinsPerPlayer: Number(e.target.value) })} style={selectStyle}>
              {Array.from({ length: MAX_SPINS_PER_PLAYER }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}回{data.snakeOrder && n > 1 ? '' : '(終わったら次の人へ)'}</option>)}
              <option value={0}>決めない(自動で次の人に進めない)</option>
            </select>
          </div>
          {spins > 1 && (
            <div>
              <label htmlFor="w-snake" style={labelStyle}>交代のしかた</label>
              <select id="w-snake" value={data.snakeOrder ? 'snake' : 'all'} disabled={busy || spinning} onChange={e => select({ snakeOrder: e.target.value === 'snake' })} style={selectStyle}>
                <option value="all">1人が{spins}回続けて回してから交代</option>
                <option value="snake">1回ずつ交代し、最後の人で折り返す</option>
              </select>
              {data.snakeOrder && <p style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>1周目は順番どおり、2周目は逆の順番…と進みます。折り返しの人は続けて2回回します。</p>}
            </div>
          )}
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.875rem', color: '#334155', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={data.notifyEach}
              disabled={busy || spinning}
              onChange={e => {
                const notifyEach = e.target.checked;
                call(async () => {
                  await adminFetch(`/api/roulette/${params.tournamentId}`, { method: 'PATCH', body: JSON.stringify({ notifyEach }) });
                  return adminFetch<PublicWheel>(base);
                });
              }}
              style={{ width: '18px', height: '18px' }}
            />
            📢 1人の抽選が終わるたびに Discord に通知する
          </label>
          <p style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '-6px', lineHeight: 1.6 }}>
            {spins === 0 && data.notifyEach && <span style={{ color: '#b45309' }}>回数を決めていないと、自動では通知されません。</span>}
            メンションするには、<Link href="/tournament/admin/members" style={{ color: '#2563eb' }}>メンバー設定</Link>で Discord のユーザーID を登録してください。
          </p>
        </div>
      )}

      {/* これまでの結果(リセットするまで) */}
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>これまでの結果</h2>
          {panelOpen && (data?.picks.length ?? 0) > 0 && (
            <button
              type="button"
              disabled={busy || spinning}
              onClick={async () => {
                if (!(await ask('これまでの結果をリセットしますか？\n選ばれた項目に、また止まるようになります。\n(大会の縛りルールに追加した結果は消えません)', { okLabel: 'リセット', danger: true }))) return;
                call(() => adminFetch<PublicWheel>(`${base}/reset`, { method: 'POST' })).then(() => setShownSpin(null));
              }}
              style={{ background: 'none', border: '1px solid #fca5a5', borderRadius: '8px', padding: '6px 12px', color: '#dc2626', fontSize: '0.8125rem', fontFamily: 'inherit', cursor: 'pointer' }}
            >
              🔄 リセット
            </button>
          )}
        </div>
        {picksByPlayer.length > 0 && (
          <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: '-6px 0 10px' }}>
            {data?.avoidCrossDuplicate ? 'ここにある項目は、リセットするまでもう出ません。' : 'ここにある項目は、リセットするまで同じ人にはもう出ません。'}
          </p>
        )}
        {picksByPlayer.length === 0 ? (
          <p style={{ fontSize: '0.875rem', color: '#94a3b8' }}>まだ結果はありません。</p>
        ) : (
          groupByTeam(data ?? undefined, picksByPlayer, g => g).map(group => (
          <div key={group.label ?? 'all'} style={{ marginBottom: group.label ? '14px' : 0 }}>
          {group.label && <div style={{ fontSize: '0.8125rem', fontWeight: 800, marginBottom: '6px', color: group.team ? TEAM_COLORS[group.team].solid : '#64748b' }}>{group.label}</div>}
          <ul style={{ padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {group.items.map(g => (
              <li key={g.name} style={{ listStyle: 'none', display: 'flex', gap: '10px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700, color: '#1e293b', minWidth: '5em', display: 'inline-flex', alignItems: 'center', gap: '6px' }}><PlayerIcon name={g.name} layers={icons[g.name]} size={26} />{g.name}</span>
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

      {panelOpen && data && (
        <DrawResults
          tournamentId={tournament.id}
          wheel={data}
          icons={icons}
          disabled={busy || spinning}
          reloadKey={`${data.version}:${holding}`}
          ask={ask}
          onResume={resume}
          onRedo={redo}
          onChanged={cleared => {
            call(() => adminFetch<PublicWheel>(base)).then(() => cleared && setShownSpin(null));
          }}
        />
      )}
    </main>
  );
}
