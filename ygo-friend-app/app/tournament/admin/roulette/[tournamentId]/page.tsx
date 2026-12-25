'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { followUpPath, followUpTasks, isFollowUpPending } from '@/lib/roulette/followup';
import type { Season } from '@/app/tournament/types';
import type { Draw, ExcludePrevious, RestrictionRule, RouletteSettings, TournamentRoulette } from '@/lib/roulette/types';
import { EXCLUDE_PREVIOUS_LABELS, MAX_RULES_PER_PLAYER, MIN_POOL_RULES } from '@/lib/roulette/draw';
import { groupByTeam, TEAM_COLORS } from '@/lib/tournament/team';
import { findRouletteTournament } from '@/lib/tournament/registry';
import { useConfirm } from '../../_components/useConfirm';
import PlayerIcon, { usePlayerIcons } from '@/app/components/PlayerIcon';
import PlayerOrder from '@/app/components/PlayerOrder';
import { Button, Card, inputStyle, Message, adminFetch } from '../../_components/admin-ui';

/** 発表してから Discord に通知するまでの時間(見ている人の画面の演出より先に結果が届かないように) */
const NOTIFY_DELAY_MS = 8000;

const sectionTitle: React.CSSProperties = { fontSize: '1rem', fontWeight: 700, color: '#1e293b', marginBottom: '12px' };
const fieldLabel: React.CSSProperties = { fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '6px', display: 'block' };

function formatDate(dateStr?: string) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  return `${y}/${parseInt(m)}/${parseInt(d)}`;
}

function formatDateTime(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** チーム別にまとめたときの見出し(個人戦では何も出さない) */
function GroupLabel({ group }: { group: { team: 'A' | 'B' | null; label: string | null } }) {
  if (!group.label) return null;
  return <div style={{ fontSize: '0.8125rem', fontWeight: 800, color: group.team ? TEAM_COLORS[group.team].solid : '#64748b' }}>{group.label}</div>;
}

function Radio({ checked, onChange, label, sub }: { checked: boolean; onChange: () => void; label: string; sub?: string }) {
  return (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', padding: '8px 10px', borderRadius: '8px', border: `1px solid ${checked ? '#93c5fd' : '#e2e8f0'}`, background: checked ? '#eff6ff' : '#fff', cursor: 'pointer' }}>
      <input type="radio" checked={checked} onChange={onChange} style={{ marginTop: '3px' }} />
      <span>
        <span style={{ fontSize: '0.875rem', fontWeight: 600, color: '#1e293b' }}>{label}</span>
        {sub && <span style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>{sub}</span>}
      </span>
    </label>
  );
}

export default function RouletteAdminPage() {
  const { tournamentId } = useParams<{ tournamentId: string }>();
  const tournament = findRouletteTournament(tournamentId);
  const router = useRouter();
  const icons = usePlayerIcons();
  const { ask, dialog } = useConfirm();

  const [roulette, setRoulette] = useState<TournamentRoulette | null>(null);
  const [season, setSeason] = useState<Season | null | undefined>(undefined);
  const [rules, setRules] = useState<RestrictionRule[]>([]);
  const [settings, setSettings] = useState<RouletteSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newSessionId, setNewSessionId] = useState('');
  const [ruleQuery, setRuleQuery] = useState('');

  const activeRules = useMemo(() => rules.filter(r => !r.archived), [rules]);

  const applyRoulette = useCallback((r: TournamentRoulette, activeIds?: Set<string>) => {
    setRoulette(r);
    // 削除済みのルールは設定から外して表示する(保存すると反映される)
    setSettings({ ...r.settings, ruleIds: activeIds ? r.settings.ruleIds.filter(id => activeIds.has(id)) : r.settings.ruleIds });
  }, []);

  const loadAll = useCallback(async () => {
    if (!tournament) return;
    try {
      const [r, s, rl] = await Promise.all([
        adminFetch<TournamentRoulette>(`/api/roulette/${tournament.id}?all=1`),
        fetch(`/api/tournament/${tournament.id}`, { cache: 'no-store' }).then(res => res.json() as Promise<Season | null>),
        fetch('/api/roulette/rules', { cache: 'no-store' }).then(res => res.json() as Promise<RestrictionRule[]>),
      ]);
      const ruleList = Array.isArray(rl) ? rl : [];
      setRules(ruleList);
      setSeason(s ?? null);
      const activeIds = new Set(ruleList.filter(x => !x.archived).map(x => x.id));
      // 対象が決まっていないとき(初回・大会データの初期化のあと)は、全員を選んだ状態から始める。ルールも未設定なら全部選ぶ
      if (r.settings.targetPlayerIds.length === 0 && s) {
        const ruleIds = r.settings.ruleIds.filter(id => activeIds.has(id));
        setRoulette(r);
        setSettings({ ...r.settings, targetPlayerIds: s.players.map(p => p.id), ruleIds: ruleIds.length ? ruleIds : Array.from(activeIds) });
      } else {
        applyRoulette(r, activeIds);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournament?.id, applyRoulette]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // 新しい抽選の「適用する回」の初期値: まだ抽選が紐付いていない最初の回
  useEffect(() => {
    if (!season || !roulette || newSessionId) return;
    const used = new Set(roulette.draws.map(d => d.sessionId));
    const next = season.sessions.find(s => !used.has(s.id)) ?? season.sessions[season.sessions.length - 1];
    if (next) setNewSessionId(next.id);
  }, [season, roulette, newSessionId]);

  const run = async (fn: () => Promise<TournamentRoulette>, successText: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fn();
      applyRoulette(r, new Set(activeRules.map(x => x.id)));
      setNotice(successText);
      return r;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!tournament) {
    return <main style={{ maxWidth: '600px', margin: '0 auto', padding: '2rem 1rem' }}><Message text="ルーレットが紐付いていない大会です" kind="error" /></main>;
  }
  if (season === undefined || !roulette || !settings) {
    return (
      <main style={{ maxWidth: '760px', margin: '0 auto', padding: '2rem 1rem' }}>
        {error ? <Message text={error} kind="error" /> : <p style={{ color: '#94a3b8' }}>読み込み中...</p>}
      </main>
    );
  }

  const players = season?.players ?? [];
  const sessions = season?.sessions ?? [];
  const sessionText = (id?: string) => {
    const s = sessions.find(x => x.id === id);
    return s ? `${s.label}(${formatDate(s.date)})` : '回に紐付けない';
  };
  // ルーレット(円盤)の結果は「最新の抽選」に数えない
  const latest = roulette.draws.filter(d => d.source !== 'wheel').at(-1);
  const live = latest?.status === 'live';
  const needForNoCross = settings.targetPlayerIds.length * settings.rulesPerPlayer;
  const savedJson = JSON.stringify(roulette.settings);
  const dirty = JSON.stringify(settings) !== savedJson;
  const q = ruleQuery.trim().toLowerCase();
  const visibleRules = q ? activeRules.filter(r => r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)) : activeRules;

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
  const base = `/api/roulette/${tournament.id}`;

  const drawAction = (draw: Draw, body: object, successText: string) =>
    run(() => adminFetch<TournamentRoulette>(`${base}/draws/${draw.id}`, { method: 'PATCH', body: JSON.stringify(body) }), successText);

  const pendingOf = (draw: Draw) => followUpTasks([draw], sessions).filter(x => !x.result);

  /** 1人ずつの結果を Discord に通知する。画面を移っていても送る */
  const notify = async (drawId: string, playerIds: string[], force = false) => {
    const { sent, roulette: latestRoulette } = await adminFetch<{ sent: number; roulette: TournamentRoulette }>(`${base}/draws/${drawId}/notify`, { method: 'POST', body: JSON.stringify({ playerIds, force }) });
    // 編集中の設定を消さないように、抽選の履歴だけを新しくする
    setRoulette(prev => (prev && latestRoulette.version > prev.version ? latestRoulette : prev));
    return sent;
  };
  const notifyLater = (drawId: string, playerIds: string[]) => {
    if (!roulette.notifyEach || playerIds.length === 0) return;
    setTimeout(() => {
      notify(drawId, playerIds)
        .then(sent => sent > 0 && setNotice('Discord に通知しました'))
        .catch(e => setError(`Discord に通知できませんでした: ${e instanceof Error ? e.message : String(e)}`));
    }, NOTIFY_DELAY_MS);
  };

  /** 発表する。発表した人に「続けて抽選」の縛りがあれば、そのままその抽選へ移る */
  const reveal = async (draw: Draw, action: 'revealNext' | 'revealAll', successText: string) => {
    const next = await drawAction(draw, { action }, successText);
    const before = pendingOf(draw).length;
    const updated = next?.draws.find(d => d.id === draw.id);
    if (updated) notifyLater(draw.id, updated.assignments.slice(draw.revealedCount, updated.revealedCount).map(a => a.playerId));
    const task = updated && pendingOf(updated)[before];
    if (task) router.push(followUpPath(tournament.id, task));
  };

  const resetAll = async () => {
    const ok = await ask(
      `抽選データをすべて消しますか？\n\n消えるもの: ${roulette.draws.length}件の抽選結果(発表の途中のものも含む)、続けて抽選の結果、ルーレットの記録\n残るもの: 参加者・試合・チーム分け・縛りルール・抽選設定\n\n元には戻せません。`,
      { okLabel: 'すべて消す', danger: true }
    );
    if (ok) run(() => adminFetch<TournamentRoulette>(`${base}/reset`, { method: 'POST' }), '抽選データをすべて消しました');
  };
  const resetCard = (
    <Card style={{ border: '1px solid #fecaca', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 260px' }}>
        <h2 style={{ ...sectionTitle, marginBottom: '2px' }}>🧹 抽選データの初期化</h2>
        <p style={{ fontSize: '0.8125rem', color: '#64748b', lineHeight: 1.6 }}>抽選の結果とルーレットの記録だけを、まとめて消します。参加者・試合・チーム分けは残ります。</p>
      </div>
      <Button variant="danger" disabled={busy} onClick={resetAll}>抽選データをすべて消す</Button>
    </Card>
  );

  return (
    <main style={{ maxWidth: '820px', margin: '0 auto', padding: '1.5rem 1rem 4rem' }}>
      <div style={{ marginBottom: '16px' }}>
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          <Link href={`/tournament/admin/${tournament.id}`} style={{ fontSize: '0.875rem', color: '#2563eb', textDecoration: 'none' }}>◀ 大会の管理画面へ</Link>
          <Link href="/tournament/admin/restrictions" style={{ fontSize: '0.875rem', color: '#2563eb', textDecoration: 'none' }}>⛓️ 縛りルール管理</Link>
          <Link href={`${tournament.archivePath}?tab=restriction`} target="_blank" style={{ fontSize: '0.875rem', color: '#2563eb', textDecoration: 'none' }}>🌐 公開ページを開く</Link>
        </div>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: '#1e293b', marginTop: '8px' }}>🎰 縛りルール抽選</h1>
        <p style={{ fontSize: '0.875rem', color: '#64748b', marginTop: '2px' }}>{season?.name ?? tournament.label}</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {dialog}
        {/* 下のほうのボタンを押したときも結果が見えるように、上に貼り付けておく */}
        <div aria-live="polite" style={{ position: 'sticky', top: '60px', zIndex: 10, display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <Message text={error} kind="error" />
          <Message text={notice} kind="success" />
        </div>

        {!season ? (
          <>
          <Card>
            <Message text="先に大会のシーズンを生成してください(抽選対象のプレイヤーは、大会の参加プレイヤーから選びます)" kind="info" />
            <div style={{ marginTop: '12px' }}>
              <Link href={`/tournament/admin/${tournament.id}`}><Button>大会の管理画面へ</Button></Link>
            </div>
          </Card>
          {roulette.draws.length > 0 && resetCard}
          </>
        ) : (
          <>
            {/* ── 抽選設定 ── */}
            <Card>
              <h2 style={sectionTitle}>⚙️ 抽選設定 <span style={{ fontSize: '0.75rem', fontWeight: 500, color: '#64748b' }}>(これからの抽選に使われます。これまでの結果は変わりません)</span></h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <div>
                  <span style={fieldLabel}>抽選対象のプレイヤー</span>
                  {groupByTeam(season, players, p => p).map(group => (
                  <div key={group.label ?? 'all'} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '8px' }}>
                    <GroupLabel group={group} />
                    {group.items.map(p => (
                      <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '8px', border: '1px solid #e2e8f0', cursor: 'pointer', minHeight: '40px' }}>
                        <input
                          type="checkbox"
                          checked={settings.targetPlayerIds.includes(p.id)}
                          onChange={() => setSettings({ ...settings, targetPlayerIds: toggle(settings.targetPlayerIds, p.id) })}
                        />
                        <PlayerIcon name={p.name} layers={icons[p.name]} size={24} />
                        <span style={{ fontSize: '0.875rem' }}>{p.name}</span>
                      </label>
                    ))}
                  </div>
                  ))}
                  {settings.targetPlayerIds.some(id => !players.some(p => p.id === id)) && (
                    <p style={{ fontSize: '0.75rem', color: '#d97706', marginTop: '6px' }}>シーズンの再生成などで見つからなくなったプレイヤーが含まれています。選び直して保存してください。</p>
                  )}
                </div>

                {settings.targetPlayerIds.length > 1 && (
                  <div>
                    <span style={fieldLabel}>抽選(発表)する順番</span>
                    <div style={{ maxWidth: '420px' }}>
                      <PlayerOrder
                        players={settings.targetPlayerIds.flatMap(id => players.find(p => p.id === id) ?? [])}
                        icons={icons}
                        disabled={busy}
                        onChange={ids => setSettings({ ...settings, targetPlayerIds: ids })}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label style={fieldLabel} htmlFor="rules-per-player">1人あたりの付与数</label>
                  <select
                    id="rules-per-player"
                    value={settings.rulesPerPlayer}
                    onChange={e => setSettings({ ...settings, rulesPerPlayer: Number(e.target.value) })}
                    style={{ ...inputStyle, width: 'auto', minWidth: '120px' }}
                  >
                    {Array.from({ length: MAX_RULES_PER_PLAYER }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}個</option>)}
                  </select>
                </div>

                <div>
                  <span style={fieldLabel}>プレイヤー間の被り</span>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
                    <Radio checked={!settings.allowCrossPlayerDuplicate} onChange={() => setSettings({ ...settings, allowCrossPlayerDuplicate: false })} label="被りなし" sub={`全員が別々のルールになります(ルールが${needForNoCross}個以上必要)`} />
                    <Radio checked={settings.allowCrossPlayerDuplicate} onChange={() => setSettings({ ...settings, allowCrossPlayerDuplicate: true })} label="被りあり" sub="ほかのプレイヤーと同じルールが出ることがあります" />
                  </div>
                </div>

                <div>
                  <span style={fieldLabel}>前回の抽選で出たルール</span>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
                    {(Object.keys(EXCLUDE_PREVIOUS_LABELS) as ExcludePrevious[]).map(mode => (
                      <Radio
                        key={mode}
                        checked={settings.excludePrevious === mode}
                        onChange={() => setSettings({ ...settings, excludePrevious: mode })}
                        label={EXCLUDE_PREVIOUS_LABELS[mode]}
                        sub={{ off: '前回の結果に関係なく抽選します', samePlayer: '自分が前回引いたルールは出ません(ほかの人には出ます)', all: '前回だれかが引いたルールは、全員に出ません' }[mode]}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                    <span style={{ ...fieldLabel, marginBottom: 0 }}>
                      抽選に使うルール <span style={{ color: settings.ruleIds.length < MIN_POOL_RULES ? '#dc2626' : '#16a34a' }}>{settings.ruleIds.length}個選択中</span>
                      <span style={{ fontWeight: 400, color: '#64748b' }}>(最低{MIN_POOL_RULES}個)</span>
                    </span>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <Button variant="outline" style={{ padding: '4px 10px', minHeight: '32px' }} onClick={() => setSettings({ ...settings, ruleIds: activeRules.map(r => r.id) })}>全て選択</Button>
                      <Button variant="outline" style={{ padding: '4px 10px', minHeight: '32px' }} onClick={() => setSettings({ ...settings, ruleIds: [] })}>全て解除</Button>
                    </div>
                  </div>
                  {activeRules.length === 0 ? (
                    <Message text="縛りルールがまだ登録されていません。「縛りルール管理」から登録してください" kind="info" />
                  ) : (
                    <>
                      <input value={ruleQuery} onChange={e => setRuleQuery(e.target.value)} placeholder="🔍 ルールを検索" style={{ ...inputStyle, marginBottom: '8px' }} />
                      <div style={{ maxHeight: '320px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
                        {visibleRules.map((r, i) => (
                          <label key={r.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', padding: '10px 12px', borderTop: i > 0 ? '1px solid #f1f5f9' : 'none', cursor: 'pointer' }}>
                            <input type="checkbox" checked={settings.ruleIds.includes(r.id)} onChange={() => setSettings({ ...settings, ruleIds: toggle(settings.ruleIds, r.id) })} style={{ marginTop: '3px' }} />
                            <span style={{ minWidth: 0 }}>
                              <span style={{ fontSize: '0.875rem', fontWeight: 600, color: '#1e293b', overflowWrap: 'anywhere' }}>{r.name}</span>
                              {r.description && <span style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', overflowWrap: 'anywhere' }}>{r.description}</span>}
                            </span>
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.875rem', color: '#1e293b', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={roulette.notifyEach === true}
                      disabled={busy}
                      onChange={async e => {
                        const notifyEach = e.target.checked;
                        setError('');
                        try {
                          setRoulette(await adminFetch<TournamentRoulette>(base, { method: 'PATCH', body: JSON.stringify({ notifyEach }) }));
                          setNotice(notifyEach ? '1人の抽選が終わるたびに通知します' : '1人ずつの通知をオフにしました');
                        } catch (err) {
                          setError(err instanceof Error ? err.message : String(err));
                        }
                      }}
                      style={{ width: '18px', height: '18px' }}
                    />
                    📢 1人の抽選が終わるたびに Discord に通知する
                  </label>
                  <p style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px', lineHeight: 1.6 }}>
                    切り替えるとすぐに保存されます(「ルーレット」と共通)。発表の約{NOTIFY_DELAY_MS / 1000}秒後に送るので、それまでこのタブを閉じないでください。メンションの登録は<Link href="/tournament/admin/members" style={{ color: '#2563eb' }}>メンバー設定</Link>で行います。
                  </p>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  {dirty && <span style={{ fontSize: '0.8125rem', color: '#d97706' }}>未保存の変更があります</span>}
                  <Button
                    disabled={busy || !dirty}
                    onClick={() => run(() => adminFetch<TournamentRoulette>(base, { method: 'PUT', body: JSON.stringify(settings) }), '抽選設定を保存しました')}
                  >
                    設定を保存
                  </Button>
                </div>
              </div>
            </Card>

            {/* ── 新しい抽選 ── */}
            <Card>
              <h2 style={sectionTitle}>🎰 新しい抽選</h2>
              {roulette.version === 0 || roulette.settings.ruleIds.length === 0 ? (
                <Message text="先に抽選設定を保存してください" kind="info" />
              ) : live ? (
                <Message text="発表中の抽選があります。全員を発表してから、次の抽選を始めてください" kind="info" />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                    <div>
                      <label style={fieldLabel} htmlFor="new-session">適用する回</label>
                      <select id="new-session" value={newSessionId} onChange={e => setNewSessionId(e.target.value)} style={inputStyle}>
                        {sessions.map(s => <option key={s.id} value={s.id}>{s.label}({formatDate(s.date)})</option>)}
                        <option value="">回に紐付けない</option>
                      </select>
                    </div>
                    <div>
                      <label style={fieldLabel} htmlFor="new-label">名前(空欄なら「第N回 縛りルール」)</label>
                      <input id="new-label" value={newLabel} onChange={e => setNewLabel(e.target.value)} maxLength={40} placeholder="例: 第1回 縛りルール" style={inputStyle} />
                    </div>
                  </div>
                  {dirty && <Message text="抽選設定に未保存の変更があります。抽選は保存済みの設定で行われます" kind="info" />}
                  <p style={{ fontSize: '0.75rem', color: '#64748b', lineHeight: 1.6 }}>
                    「抽選開始」を押すと全員分の結果が決まり、保存されます。公開ページには、下の「発表」ボタンを押した人から順に表示されます。
                  </p>
                  <div>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const r = await adminFetch<TournamentRoulette>(`${base}/draws`, { method: 'POST', body: JSON.stringify({ label: newLabel, sessionId: newSessionId }) });
                          setNewLabel('');
                          setNewSessionId('');
                          return r;
                        }, '抽選しました。「発表」ボタンで公開してください')
                      }
                    >
                      🎰 抽選開始
                    </Button>
                  </div>
                </div>
              )}
            </Card>

            {resetCard}

            {/* ── 抽選の履歴 ── */}
            {[...roulette.draws].reverse().map(draw => {
              const isLatest = draw.id === latest?.id;
              const isWheel = draw.source === 'wheel';
              return (
                <Card key={draw.id} style={{ border: draw.status === 'live' ? '2px solid #f87171' : undefined }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' }}>
                    <div>
                      <h2 style={{ ...sectionTitle, marginBottom: '2px' }}>{draw.label}</h2>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', lineHeight: 1.6 }}>
                        適用: {sessionText(draw.sessionId)}・抽選 {formatDateTime(draw.createdAt)}
                        <br />
                        {isWheel
                          ? '🎡 ルーレットで1人ずつ決めた結果です(回すたびに追加されます)'
                          : <>設定: {draw.settingsSnapshot.rulesPerPlayer}個ずつ・{draw.settingsSnapshot.allowCrossPlayerDuplicate ? '被りあり' : '被りなし'}・{EXCLUDE_PREVIOUS_LABELS[draw.settingsSnapshot.excludePrevious]}</>}
                      </div>
                    </div>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '3px 10px', borderRadius: '999px', ...(draw.status === 'live' ? { background: '#fef2f2', color: '#b91c1c' } : { background: '#f0fdf4', color: '#15803d' }) }}>
                      {draw.status === 'live' ? `🔴 発表中 ${draw.revealedCount}/${draw.assignments.length}人` : '✅ 発表済み'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' }}>
                    {groupByTeam(season, draw.assignments.map((a, i) => ({ a, i })), ({ a }) => ({ id: a.playerId, name: a.playerName })).map(group => (
                    <div key={group.label ?? 'all'} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <GroupLabel group={group} />
                    {group.items.map(({ a, i }) => {
                      const revealed = i < draw.revealedCount;
                      return (
                        <div key={a.playerId} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '8px', background: revealed ? '#f8fafc' : '#fffbeb', border: `1px solid ${revealed ? '#e2e8f0' : '#fde68a'}`, flexWrap: 'wrap' }}>
                          <PlayerIcon name={a.playerName} layers={icons[a.playerName]} size={32} />
                          <span style={{ fontWeight: 700, color: '#1e293b', minWidth: '90px' }}>
                            {!isWheel && `${i + 1}. `}{a.playerName}
                            {!revealed && <span style={{ display: 'block', fontSize: '0.6875rem', color: '#b45309' }}>{i === draw.revealedCount ? '次に発表' : '未発表'}</span>}
                          </span>
                          <span style={{ flex: 1, minWidth: '160px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {a.ruleIds.map((id, j) => (
                              <span key={`${id}-${j}`} title={draw.ruleSnapshots[id]?.description} style={{ fontSize: '0.8125rem', padding: '3px 10px', borderRadius: '999px', background: '#fef9c3', color: '#854d0e', border: '1px solid #fde047' }}>
                                {draw.ruleSnapshots[id]?.name ?? '(不明なルール)'}
                                {a.followUps?.[id] ? <b> → 🎯 {a.followUps[id].title}</b> : isFollowUpPending(draw.ruleSnapshots[id], a, id) && ' 🎯'}
                              </span>
                            ))}
                          </span>
                          {revealed && (
                            <Button
                              variant="ghost"
                              disabled={busy}
                              style={{ padding: '4px 8px', minHeight: '32px', fontSize: '0.75rem' }}
                              onClick={async () => {
                                if (!(await ask(`${a.playerName}さんの結果を Discord に${draw.notified?.[a.playerId] !== undefined ? 'もう一度' : ''}通知しますか？`))) return;
                                setBusy(true);
                                setError('');
                                try {
                                  await notify(draw.id, [a.playerId], true);
                                  setNotice('Discord に通知しました');
                                } catch (e) {
                                  setError(e instanceof Error ? e.message : String(e));
                                } finally {
                                  setBusy(false);
                                }
                              }}
                            >
                              {draw.notified?.[a.playerId] !== undefined ? '📨 通知済み' : '📢 通知する'}
                            </Button>
                          )}
                          {isLatest && (
                            <Button
                              variant="ghost"
                              disabled={busy}
                              style={{ padding: '4px 8px', minHeight: '32px', fontSize: '0.75rem' }}
                              onClick={async () => {
                                if (!(await ask(`${a.playerName}さんの縛りだけを引き直しますか？`))) return;
                                drawAction(draw, { action: 'redrawPlayer', playerId: a.playerId }, `${a.playerName}さんを引き直しました`)
                                  .then(r => r && revealed && notifyLater(draw.id, [a.playerId]));
                              }}
                            >
                              🔄 引き直す
                            </Button>
                          )}
                        </div>
                      );
                    })}
                    </div>
                    ))}
                    {draw.assignments.some(a => !players.some(p => p.id === a.playerId)) && (
                      <p style={{ fontSize: '0.75rem', color: '#d97706' }}>シーズンの再生成などで、今のプレイヤー一覧に見つからない人が含まれています(公開ページでは名前で照合して表示します)。</p>
                    )}
                  </div>

                  {pendingOf(draw).length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px', padding: '12px', borderRadius: '8px', background: '#fff7ed', border: '1px solid #fdba74' }}>
                      <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#9a3412' }}>🎯 続けて抽選が必要な縛りがあります</span>
                      {pendingOf(draw).map(task => (
                        <Link key={`${task.playerId}-${task.ruleId}`} href={followUpPath(tournament.id, task)} style={{ fontSize: '0.875rem', fontWeight: 700, color: '#2563eb', overflowWrap: 'anywhere' }}>
                          {task.playerName}さん「{task.ruleName}」を抽選する ▶
                        </Link>
                      ))}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {draw.status === 'live' && (
                      <>
                        <Button disabled={busy} onClick={() => reveal(draw, 'revealNext', `${draw.assignments[draw.revealedCount]?.playerName ?? ''}さんを発表しました`)}>
                          📣 次のプレイヤーを発表({draw.assignments[draw.revealedCount]?.playerName})
                        </Button>
                        <Button variant="outline" disabled={busy} onClick={() => reveal(draw, 'revealAll', '全員を発表しました')}>
                          全員まとめて発表
                        </Button>
                      </>
                    )}
                    {draw.status === 'done' && (
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={async () => {
                          if (pendingOf(draw).length > 0 && !(await ask('まだ終わっていない「続けて抽選」があります。このまま投稿しますか？'))) return;
                          if (draw.announcedAt && !(await ask('この抽選結果はすでに Discord に投稿しています。もう一度投稿しますか？'))) return;
                          run(() => adminFetch<TournamentRoulette>(`${base}/draws/${draw.id}/announce`, { method: 'POST' }), 'Discord に投稿しました');
                        }}
                      >
                        📢 Discord に投稿{draw.announcedAt ? `(投稿済み ${formatDateTime(draw.announcedAt)})` : ''}
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        const label = prompt('抽選の名前', draw.label);
                        if (label === null) return;
                        drawAction(draw, { action: 'update', label }, '名前を変更しました');
                      }}
                    >
                      ✏️ 名前
                    </Button>
                    <select
                      aria-label="適用する回"
                      value={draw.sessionId ?? ''}
                      disabled={busy}
                      onChange={e => drawAction(draw, { action: 'update', sessionId: e.target.value || null }, '適用する回を変更しました')}
                      style={{ ...inputStyle, width: 'auto' }}
                    >
                      {sessions.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                      <option value="">回に紐付けない</option>
                    </select>
                    {(isLatest || isWheel) && (
                      <>
                        {!isWheel && <Button
                          variant="outline"
                          disabled={busy}
                          style={{ color: '#b45309' }}
                          onClick={async () => {
                            if (!(await ask('全員の縛りを、現在の抽選設定で引き直しますか？\n発表もはじめからやり直しになります。'))) return;
                            drawAction(draw, { action: 'redraw' }, '全員を引き直しました。「発表」ボタンで公開してください');
                          }}
                        >
                          🔄 全員を再抽選
                        </Button>}
                        <Button
                          variant="outline"
                          disabled={busy}
                          style={{ color: '#dc2626' }}
                          onClick={async () => {
                            if (!(await ask(`「${draw.label}」を削除しますか？\n公開ページからも消えます。`, { okLabel: '削除する', danger: true }))) return;
                            run(() => adminFetch<TournamentRoulette>(`${base}/draws/${draw.id}`, { method: 'DELETE' }), '抽選を削除しました');
                          }}
                        >
                          🗑️ 削除
                        </Button>
                      </>
                    )}
                  </div>
                  {!isLatest && !isWheel && <p style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '8px' }}>再抽選・削除ができるのは最新の抽選だけです(「前回分を除外」の前提が崩れないようにするため)。</p>}
                </Card>
              );
            })}
          </>
        )}
      </div>
    </main>
  );
}
