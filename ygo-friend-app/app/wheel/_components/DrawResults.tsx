'use client';

import { useEffect, useState } from 'react';
import type { Assignment, Draw, FollowUpTask, TournamentRoulette } from '@/lib/roulette/types';
import type { PublicWheel } from '@/lib/wheel/types';
import { isFollowUpPending, isTaskDone } from '@/lib/roulette/followup';
import { newSessionDraw, noticeSignature } from '@/lib/roulette/draws';
import { groupByTeam, TEAM_COLORS } from '@/lib/tournament/team';
import { adminFetch, Button, Card, inputStyle, Message } from '@/app/tournament/admin/_components/admin-ui';
import { CARD_LIST_ID } from '@/lib/cards/types';
import PlayerIcon from '@/app/components/PlayerIcon';
import type { PlayerIcons } from '@/app/components/PlayerIcon';
import AddRestriction from './AddRestriction';

const title: React.CSSProperties = { fontSize: '1rem', fontWeight: 700, color: '#1e293b' };
const small: React.CSSProperties = { padding: '4px 8px', minHeight: '32px', fontSize: '0.75rem' };

function formatDateTime(iso: string) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 大会の各回に反映した結果の管理(縛りの追加・削除・Discord への投稿・回の変更・削除・初期化)。操作する人の画面にだけ出す */
export default function DrawResults({ tournamentId, wheel, icons, disabled, reloadKey, ask, onChanged, onResume, onRedo }: {
  tournamentId: string;
  wheel: PublicWheel;
  icons: PlayerIcons;
  disabled: boolean;
  /** これが変わったら読み込み直す */
  reloadKey: string;
  ask: (text: string, options?: { okLabel?: string; danger?: boolean }) => Promise<boolean>;
  /** 結果を変えたあとに呼ぶ。cleared はルーレットの記録も消したとき */
  onChanged: (cleared: boolean) => void;
  /** 残っている「続けて行う抽選」を回せる状態にする */
  onResume: (task: FollowUpTask) => void;
  /** 引いたカードを引き直す(title はいまのカード名、body は回す API に渡す内容) */
  onRedo: (title: string, body: Record<string, unknown>) => void;
}) {
  const [draws, setDraws] = useState<Draw[] | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const base = `/api/roulette/${tournamentId}`;
  const busy = disabled || working;

  useEffect(() => {
    let cancelled = false;
    adminFetch<TournamentRoulette>(`${base}?all=1`)
      .then(r => !cancelled && setDraws(r.draws))
      .catch(e => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => { cancelled = true; };
  }, [base, reloadKey]);

  const run = async (path: string, init: RequestInit, done: string, cleared = false) => {
    setWorking(true);
    setError('');
    setNotice('');
    try {
      const res = await adminFetch<TournamentRoulette | { roulette: TournamentRoulette }>(`${base}${path}`, init);
      setDraws(('roulette' in res ? res.roulette : res).draws);
      setNotice(done);
      onChanged(cleared);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setWorking(false);
    }
  };

  // 選んでいる回は、まだ結果がなくても手動で追加できるように出しておく
  const selected = wheel.sessions.find(s => s.id === wheel.selection.sessionId);
  const sections = [...(draws ?? [])].reverse();
  if (draws && selected && !draws.some(d => d.sessionId === selected.id)) sections.unshift(newSessionDraw(selected));
  /** その回の全員(まだ縛りがない人も含む)。大会から外れた人の結果も残す */
  const rowsOf = (draw: Draw): Assignment[] => {
    const rows = wheel.players.map(p => draw.assignments.find(a => a.playerId === p.id) ?? draw.assignments.find(a => a.playerName === p.name) ?? { playerId: p.id, playerName: p.name, ruleIds: [] });
    return [...rows, ...draw.assignments.filter(a => !rows.includes(a))];
  };

  const redoButton = (name: string, body: Record<string, unknown>) => (
    <button
      type="button" disabled={busy} aria-label={`${name}を引き直す`} onClick={() => onRedo(name, body)}
      style={{ marginLeft: '6px', padding: '4px 6px', border: 'none', background: 'none', color: '#2563eb', fontSize: '0.75rem', fontFamily: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
    >
      🔄 引き直す
    </button>
  );

  return (
    <>
      {/* 下のほうのボタンを押したときも結果が見えるように、上に貼り付けておく */}
      <div aria-live="polite" style={{ position: 'sticky', top: '60px', zIndex: 10, display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '16px' }}>
        <Message text={error} kind="error" />
        <Message text={notice} kind="success" />
      </div>
      <Card style={{ marginTop: '8px' }}>
        <h2 style={title}>📅 大会に反映した結果・編集</h2>
        <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: '2px 0 12px', lineHeight: 1.6 }}>ルーレットが止まると、その回の縛りとして自動で追加されます。回さなくても、手動で追加したり外したりできます。</p>
        {draws && sections.length === 0 && <p style={{ fontSize: '0.875rem', color: '#94a3b8' }}>まだ結果はありません。手動で追加するには、上の設定で「反映する回」を選んでください。</p>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {sections.map(draw => {
            const saved = draws!.includes(draw);
            const pending = wheel.followUps.filter(f => f.drawId === draw.id && !isTaskDone(f));
            return (
              <section key={draw.sessionId ?? draw.id} aria-label={draw.label} style={{ borderTop: '1px solid #e2e8f0', paddingTop: '14px' }}>
                <h3 style={{ ...title, marginBottom: '8px' }}>{draw.label}</h3>
                {draw.common?.map(c => (
                  <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: '8px 10px', padding: '8px 0', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700, color: '#15803d' }}>🌐 全員共通</span>
                    <span style={{ flex: 1, minWidth: '160px', fontSize: '0.875rem', color: '#1e293b', overflowWrap: 'anywhere' }}>{c.rule && `${c.rule.name} → `}<b>🃏 {c.card.name}</b></span>
                    <Button
                      variant="ghost" disabled={busy} style={{ ...small, color: '#dc2626' }}
                      onClick={async () => {
                        if (!(await ask(`全員共通の縛り「${c.card.name}」を取り消しますか？\n大会ページからも消えます。`, { okLabel: '取り消す', danger: true }))) return;
                        run(`/common?id=${encodeURIComponent(c.id)}`, { method: 'DELETE' }, '全員共通の縛りを取り消しました');
                      }}
                    >
                      🗑️ 取り消す
                    </Button>
                  </div>
                ))}
                {groupByTeam(wheel, rowsOf(draw), a => ({ id: a.playerId, name: a.playerName })).map(group => (
                  <div key={group.label ?? 'all'}>
                    {group.label && <div style={{ fontSize: '0.8125rem', fontWeight: 800, color: group.team ? TEAM_COLORS[group.team].solid : '#64748b' }}>{group.label}</div>}
                    {group.items.map(a => {
                      const sent = draw.notified?.[a.playerId] !== undefined;
                      const changed = sent && draw.notified![a.playerId] !== noticeSignature(a);
                      return (
                        <div key={a.playerId} style={{ display: 'flex', alignItems: 'center', gap: '8px 10px', padding: '8px 0', flexWrap: 'wrap' }}>
                          <PlayerIcon name={a.playerName} layers={icons[a.playerName]} size={32} />
                          <span style={{ fontWeight: 700, color: '#1e293b', minWidth: '80px' }}>{a.playerName}</span>
                          <span style={{ flex: 1, minWidth: '160px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {a.ruleIds.length === 0 && <span style={{ fontSize: '0.8125rem', color: '#94a3b8' }}>まだ縛りはありません</span>}
                            {a.ruleIds.map(id => (
                              <span key={id} title={draw.ruleSnapshots[id]?.description} style={{ fontSize: '0.8125rem', padding: '3px 10px', borderRadius: '14px', background: '#fef9c3', color: '#854d0e', border: '1px solid #fde047' }}>
                                {draw.ruleSnapshots[id]?.name ?? '(不明なルール)'}
                                {draw.ruleSnapshots[id]?.card && redoButton(draw.ruleSnapshots[id].name, { redoCard: { playerId: a.playerId, sessionId: draw.sessionId, ruleId: id } })}
                                {a.followUps?.[id]?.map(r => (
                                  <span key={r.spinId} style={{ display: 'block' }}>
                                    <b>→ 🎯 {r.title}</b>
                                    {r.card && redoButton(r.title, { listId: CARD_LIST_ID, followUp: { drawId: draw.id, playerId: a.playerId, ruleId: id }, redoSpinId: r.spinId })}
                                  </span>
                                ))}
                                {isFollowUpPending(draw.ruleSnapshots[id], a, id) && ' 🎯'}
                                <button
                                  type="button" disabled={busy} aria-label={`${a.playerName}さんの「${draw.ruleSnapshots[id]?.name ?? '不明なルール'}」を外す`}
                                  onClick={async () => {
                                    if (!(await ask(`${a.playerName}さんの「${draw.ruleSnapshots[id]?.name ?? '不明なルール'}」を外しますか？\n大会ページからも消えます。`, { okLabel: '外す', danger: true }))) return;
                                    run('/assignments', { method: 'DELETE', body: JSON.stringify({ drawId: draw.id, playerId: a.playerId, ruleId: id }) }, `${a.playerName}さんの縛りを外しました`);
                                  }}
                                  style={{ marginLeft: '4px', padding: '4px 6px', border: 'none', background: 'none', color: '#dc2626', fontSize: '0.875rem', fontWeight: 800, fontFamily: 'inherit', cursor: 'pointer' }}
                                >
                                  ✕
                                </button>
                              </span>
                            ))}
                          </span>
                          {a.ruleIds.length > 0 && <Button
                            variant="ghost" disabled={busy} style={small}
                            onClick={async () => {
                              if (!(await ask(`${a.playerName}さんの結果を Discord に${sent ? 'もう一度' : ''}通知しますか？`, { okLabel: '通知する' }))) return;
                              run(`/draws/${draw.id}/notify`, { method: 'POST', body: JSON.stringify({ playerIds: [a.playerId], force: true }) }, 'Discord に通知しました');
                            }}
                          >
                            {changed ? '📢 変更を通知する' : sent ? '📨 通知済み' : '📢 通知する'}
                          </Button>}
                        </div>
                      );
                    })}
                  </div>
                ))}
                {draw.sessionId && wheel.sessions.some(s => s.id === draw.sessionId) && (
                  <AddRestriction
                    sessionId={draw.sessionId} label={draw.label} players={wheel.players} disabled={busy}
                    onAdd={(body, done) => run('/assignments', { method: 'POST', body: JSON.stringify(body) }, done)}
                  />
                )}
                {pending.length > 0 && (
                  <Button variant="outline" disabled={busy} onClick={() => onResume(pending[0])} style={{ display: 'block', width: '100%', margin: '4px 0 12px', color: '#9a3412', borderColor: '#fdba74', whiteSpace: 'normal' }}>
                    🎯 続けて行う抽選が{pending.length}件残っています(回す)
                  </Button>
                )}
                {saved && <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <Button
                    variant="secondary" disabled={busy}
                    onClick={async () => {
                      const notes = [
                        pending.length > 0 && 'まだ終わっていない「続けて抽選」があります。',
                        draw.announcedAt && 'この結果は、すでに Discord に投稿しています。',
                      ].filter(Boolean);
                      if (notes.length > 0 && !(await ask(`${notes.join('\n')}\nこのまま投稿しますか？`, { okLabel: '投稿する' }))) return;
                      run(`/draws/${draw.id}/announce`, { method: 'POST' }, 'Discord に投稿しました');
                    }}
                  >
                    📢 全員分を Discord に投稿{draw.announcedAt ? `(投稿済み ${formatDateTime(draw.announcedAt)})` : ''}
                  </Button>
                  <select
                    aria-label={`${draw.label}を反映する回`} value={draw.sessionId ?? ''} disabled={busy}
                    onChange={e => run(`/draws/${draw.id}`, { method: 'PATCH', body: JSON.stringify({ sessionId: e.target.value }) }, '反映する回を変更しました')}
                    style={{ ...inputStyle, width: 'auto' }}
                  >
                    {!wheel.sessions.some(s => s.id === draw.sessionId) && <option value={draw.sessionId ?? ''}>回なし</option>}
                    {wheel.sessions.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                  <Button
                    variant="outline" disabled={busy} style={{ color: '#dc2626' }}
                    onClick={async () => {
                      if (!(await ask(`「${draw.label}」の結果を削除しますか？\n大会ページからも消えます。\n\n出た項目は、上の「これまでの結果」をリセットするまで、もう一度は出ません。`, { okLabel: '削除する', danger: true }))) return;
                      run(`/draws/${draw.id}`, { method: 'DELETE' }, '結果を削除しました');
                    }}
                  >
                    🗑️ この回をすべて削除
                  </Button>
                </div>}
              </section>
            );
          })}
        </div>
      </Card>
      <Card style={{ marginTop: '16px', border: '1px solid #fecaca', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 260px' }}>
          <h2 style={title}>🧹 抽選データの初期化</h2>
          <p style={{ fontSize: '0.8125rem', color: '#64748b', lineHeight: 1.6 }}>すべての回の結果とルーレットの記録を、まとめて消します。参加者・試合・チーム分け・順番・回数は残ります。</p>
        </div>
        <Button
          variant="danger" disabled={busy}
          onClick={async () => {
            if (!(await ask('抽選データをすべて消しますか？\n\n消えるもの: すべての回の抽選結果、続けて抽選の結果、ルーレットの記録\n残るもの: 参加者・試合・チーム分け・縛りルール・リスト・順番・回数\n\n元には戻せません。', { okLabel: 'すべて消す', danger: true }))) return;
            run('/reset', { method: 'POST' }, '抽選データをすべて消しました', true);
          }}
        >
          抽選データをすべて消す
        </Button>
      </Card>
    </>
  );
}
