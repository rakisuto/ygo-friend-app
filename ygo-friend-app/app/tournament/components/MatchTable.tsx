'use client';

import { useState, useEffect } from 'react';
import type { Match, Player, Session, DeckImageMap, DeckImageLibrary, DeckImageLayer } from '../types';
import PlayerName from '@/app/components/PlayerName';
import DeckImageFrame from './DeckImageFrame';
import DeckImagePicker from './DeckImagePicker';
import { isConfirmed } from '@/lib/tournament/points';
import { matchIssues } from '@/lib/tournament/readiness';

interface Props {
  session: Session;
  players: Player[];
  isAdmin?: boolean;
  /**
   * 11月大会の運用モード(管理画面)。
   * - 先攻をコイントスの結果に応じて試合ごとに切り替えられる(先攻未定にも戻せる)
   * - 試合ごとに「確定」できる。確定した試合だけ公開ページの順位・勝ち点・成績に反映される。確定中は編集不可。
   *   確定・アナウンスには条件がある(先攻/後攻が決定・両デッキ名・両デッキ画像・勝者)。
   */
  firstSelectable?: boolean;
  onSave?: (matches: Match[]) => Promise<void>;
  /**
   * 「アナウンス」ボタン用。結果を保存してから Discord に投稿する(失敗時は throw)。
   * kind: 'start' = N戦目の開始案内 / 'result' = N戦目の結果 + 次の試合の案内(最終試合は本日の結果と順位)
   */
  onAnnounce?: (matches: Match[], matchNumber: number, kind: 'start' | 'result') => Promise<void>;
  deckImages?: DeckImageMap;
  deckImageLibrary?: DeckImageLibrary;
  onDeckImageBind?: (deckName: string, presetId: string | null) => Promise<void>;
  onDeckImageCreate?: (deckName: string, label: string, layers: DeckImageLayer[]) => Promise<void>;
}

const COL = {
  firstHeader:  { background: '#1d4ed8', color: '#ffffff', padding: '8px 10px', textAlign: 'center' as const },
  firstDeckH:   { background: '#dbeafe', color: '#1e40af', padding: '8px 10px', textAlign: 'left' as const },
  secondHeader: { background: '#b91c1c', color: '#ffffff', padding: '8px 10px', textAlign: 'center' as const },
  secondDeckH:  { background: '#fee2e2', color: '#991b1b', padding: '8px 10px', textAlign: 'left' as const },
  winnerHeader: { background: '#fef9c3', color: '#92400e', padding: '8px 10px', textAlign: 'center' as const },
  numHeader:    { background: '#374151', color: '#ffffff', padding: '8px 10px', textAlign: 'center' as const, width: '40px' },
};

export default function MatchTable({ session, players, isAdmin, firstSelectable, onSave, onAnnounce, deckImages, deckImageLibrary, onDeckImageBind, onDeckImageCreate }: Props) {
  const [edited, setEdited] = useState<Match[]>(session.matches);
  const [saving, setSaving] = useState(false);
  const [toastState, setToastState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [pickerDeckName, setPickerDeckName] = useState<string | null>(null);
  // アナウンスの投稿状況(キー: `${kind}-${対戦番号}`)。ページを開き直すと消える。
  const [announceStatus, setAnnounceStatus] = useState<Record<string, { state: 'sending' | 'done' | 'error'; message?: string }>>({});

  const resolveLayers = (deckName: string | null | undefined) => {
    if (!deckName) return undefined;
    const presetId = deckImages?.[deckName.trim()];
    if (!presetId) return undefined;
    return deckImageLibrary?.find(p => p.id === presetId)?.layers;
  };

  useEffect(() => {
    if (toastState === 'saved' || toastState === 'error') {
      const t = setTimeout(() => setToastState('idle'), 2500);
      return () => clearTimeout(t);
    }
  }, [toastState]);

  const playerMap = Object.fromEntries(players.map(p => [p.id, p.name]));
  const playerIconMap = Object.fromEntries(players.map(p => [p.id, p.iconPath]));

  const update = (index: number, field: keyof Match, value: string | null) => {
    setEdited(prev =>
      prev.map((m, i) => (
        i === index
          // 勝者を変えたら、確定は解除する(確定するまで公開ページには反映されない)
          ? { ...m, [field]: value || null, ...(field === 'winnerId' && firstSelectable ? { confirmed: false } : {}) }
          : m
      ))
    );
    if (toastState === 'saved') setToastState('idle');
  };

  // 先攻/後攻の入れ替え。デッキは選手に付いたまま入れ替わる。
  // 先攻未定の試合を入れ替えたときは、その結果で先攻が決まったものとして扱う。
  const swapSides = (index: number) => {
    setEdited(prev =>
      prev.map((m, i) => i === index ? {
        ...m,
        firstPlayerId: m.secondPlayerId,
        secondPlayerId: m.firstPlayerId,
        firstPlayerDeck: m.secondPlayerDeck,
        secondPlayerDeck: m.firstPlayerDeck,
        ...(m.firstUndecided ? { firstUndecided: false } : {}),
      } : m)
    );
    if (toastState === 'saved') setToastState('idle');
  };

  // 先攻決定済みの試合を「先攻未定」に戻す(コイントス前の状態)
  const resetFirst = (index: number) => {
    setEdited(prev => prev.map((m, i) => i === index ? { ...m, firstUndecided: true } : m));
    if (toastState === 'saved') setToastState('idle');
  };

  // 確定 ⇔ 未確定の切り替え。確定する前に条件をチェックし、「データ反映しますか？」と確認してから保存する。
  const [confirmingNo, setConfirmingNo] = useState<number | null>(null);
  const toggleConfirm = async (index: number) => {
    if (!onSave) return;
    const target = edited[index];
    const no = target.matchNumber;
    const toConfirm = !isConfirmed(target);
    if (toConfirm) {
      const issues = matchIssues(target, deckImages ?? {}, deckImageLibrary ?? []);
      if (issues.length > 0) return; // ボタンは無効になっているが、念のため
    }
    const ok = window.confirm(
      toConfirm
        ? `${no}戦目を確定して、データを反映しますか？\n（公開ページの順位・勝ち点・成績に反映されます）`
        : `${no}戦目を未確定に戻して、データを反映しますか？\n（公開ページの順位・勝ち点・成績から外れます）`
    );
    if (!ok) return;
    const next = edited.map((m, i) => (i === index ? { ...m, confirmed: toConfirm } : m));
    setConfirmingNo(no);
    setToastState('saving');
    try {
      await onSave(next);
      setEdited(next);
      setToastState('saved');
    } catch {
      setToastState('error');
    } finally {
      setConfirmingNo(null);
    }
  };

  // 結果を確定・保存してから Discord に投稿する。押し間違い・二重投稿を防ぐため、必ず確認を挟む。
  const handleAnnounce = async (matchNumber: number, kind: 'start' | 'result') => {
    if (!onAnnounce) return;
    const key = `${kind}-${matchNumber}`;
    const label = kind === 'start' ? `${matchNumber}戦目の開始案内` : `${matchNumber}戦目の結果`;
    const already = announceStatus[key]?.state === 'done';
    const ok = window.confirm(
      already
        ? `${label}は投稿済みです。もう一度 Discord に投稿しますか？`
        : kind === 'result'
        ? `${label}を確定して保存し、Discord に投稿しますか？`
        : `保存して、${label}を Discord に投稿しますか？`
    );
    if (!ok) return;
    // 結果のアナウンスは、その試合を確定してから投稿する(順位・勝ち点に反映させるため)
    const next = kind === 'result'
      ? edited.map(m => (m.matchNumber === matchNumber ? { ...m, confirmed: true } : m))
      : edited;
    setAnnounceStatus(prev => ({ ...prev, [key]: { state: 'sending' } }));
    try {
      await onAnnounce(next, matchNumber, kind);
      if (kind === 'result') setEdited(next);
      setAnnounceStatus(prev => ({ ...prev, [key]: { state: 'done' } }));
      setToastState('idle');
    } catch (e) {
      const message = e instanceof Error ? e.message : '投稿に失敗しました';
      setAnnounceStatus(prev => ({ ...prev, [key]: { state: 'error', message } }));
    }
  };

  const shuffleOrder = () => {
    setAnnounceStatus({}); // 対戦順が変わるので、投稿済みの記録は引き継がない
    setEdited(prev => {
      const arr = [...prev];
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr.map((m, i) => ({ ...m, matchNumber: i + 1 }));
    });
    if (toastState === 'saved') setToastState('idle');
  };

  // 先攻/後攻の入れ替えボタンの列。先攻をコイントスで決める大会(firstSelectable)では、
  // 画面が狭くても横スクロールで隠れないよう、R番号の右隣(左端)に置く。
  const swapAtFront = !!firstSelectable;
  const renderSwapCell = (match: Match, i: number) => {
    const undecided = !!firstSelectable && !!match.firstUndecided;
    const locked = !!firstSelectable && isConfirmed(match); // 確定中は編集不可
    return (
      <td style={{ padding: '6px 8px', textAlign: 'center', borderRight: '1px solid #f1f5f9' }}>
        <button
          type="button"
          onClick={() => swapSides(i)}
          disabled={locked}
          title={locked ? '確定中は変更できません（未確定に戻すと編集できます）' : undecided ? '先攻・後攻を入れ替えて決定' : '先攻・後攻を入れ替え'}
          style={{
            border: '1px solid #e2e8f0', borderRadius: '6px',
            background: '#fff', cursor: locked ? 'default' : 'pointer', opacity: locked ? 0.5 : 1,
            padding: '4px 8px', fontSize: firstSelectable ? '1.0625rem' : '0.875rem', lineHeight: 1.2, color: '#64748b',
          }}
        >
          {firstSelectable ? '🔄' : '⇄'}
        </button>
        {firstSelectable && (
          undecided ? (
            <div style={{ marginTop: '3px', fontSize: '0.6875rem', fontWeight: 700, color: '#b45309', whiteSpace: 'nowrap' }}>先攻未定</div>
          ) : (
            <button
              type="button"
              onClick={() => resetFirst(i)}
              disabled={locked}
              title="先攻を未定に戻す"
              style={{
                display: 'block', margin: '3px auto 0', border: 'none', background: 'none',
                cursor: locked ? 'default' : 'pointer', opacity: locked ? 0.4 : 1,
                fontSize: '0.6875rem', color: '#94a3b8', textDecoration: 'underline',
                whiteSpace: 'nowrap',
              }}
            >
              未定に戻す
            </button>
          )
        )}
      </td>
    );
  };

  const handleSave = async () => {
    if (!onSave) return;
    setSaving(true);
    setToastState('saving');
    try {
      await onSave(edited);
      setToastState('saved');
    } catch {
      setToastState('error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {isAdmin && (
        <div style={{ marginBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {onAnnounce && edited.length > 0 ? (() => {
            const firstNo = [...edited].sort((a, b) => a.matchNumber - b.matchNumber)[0].matchNumber;
            const st = announceStatus[`start-${firstNo}`];
            return (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => handleAnnounce(firstNo, 'start')}
                  disabled={st?.state === 'sending'}
                  style={{
                    padding: '5px 14px', fontSize: '0.8125rem', fontWeight: 600,
                    background: '#eef2ff', color: '#4338ca', border: '1px solid #c7d2fe',
                    borderRadius: '999px', cursor: st?.state === 'sending' ? 'default' : 'pointer',
                  }}
                >
                  📢 {firstNo}戦目の開始アナウンス
                </button>
                {st?.state === 'sending' && <span style={{ fontSize: '0.75rem', color: '#6366f1' }}>⏳ 投稿中...</span>}
                {st?.state === 'done' && <span style={{ fontSize: '0.75rem', color: '#16a34a' }}>✅ 投稿済み</span>}
                {st?.state === 'error' && <span style={{ fontSize: '0.75rem', color: '#dc2626' }}>❌ {st.message}</span>}
              </span>
            );
          })() : <span />}
          <button
            type="button"
            onClick={shuffleOrder}
            style={{
              padding: '5px 14px', fontSize: '0.8125rem', fontWeight: 600,
              background: '#f1f5f9', color: '#475569', border: '1px solid #e2e8f0',
              borderRadius: '999px', cursor: 'pointer',
            }}
          >
            🎲 対戦順をシャッフル
          </button>
        </div>
      )}

      <div style={{ overflowX: 'auto', borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }} className="gothic">
          <thead>
            <tr>
              <th style={COL.numHeader}>R</th>
              {isAdmin && swapAtFront && <th style={{ ...COL.numHeader, width: '72px' }}>先後</th>}
              <th style={COL.firstHeader}>先攻</th>
              <th style={{ ...COL.firstDeckH, minWidth: '130px' }}>先攻デッキ</th>
              <th style={COL.secondHeader}>後攻</th>
              <th style={{ ...COL.secondDeckH, minWidth: '130px' }}>後攻デッキ</th>
              <th style={{ ...COL.winnerHeader, minWidth: firstSelectable ? '150px' : '120px' }}>勝者</th>
              {isAdmin && !swapAtFront && <th style={{ ...COL.numHeader, width: '48px' }}>入替</th>}
            </tr>
          </thead>
          <tbody>
            {edited.map((match, i) => {
              const firstWon = match.winnerId === match.firstPlayerId;
              const secondWon = match.winnerId === match.secondPlayerId;
              // 確定済み(11月大会): 緑の背景。確定中は編集不可
              const locked = !!firstSelectable && isConfirmed(match);
              const rowBg = locked ? '#f0fdf4' : firstWon || secondWon ? '#fefce8' : i % 2 === 0 ? '#ffffff' : '#f8fafc';
              // 先攻未定(コイントス前): 名前は表示するが、先攻/後攻の並びは仮なのでグレーにする
              const undecided = !!firstSelectable && !!match.firstUndecided;
              // 確定・アナウンスできない理由(空なら可)
              const issues = firstSelectable ? matchIssues(match, deckImages ?? {}, deckImageLibrary ?? []) : [];
              return (
                <tr key={match.matchNumber} style={{ background: rowBg, borderTop: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '8px', textAlign: 'center', color: '#94a3b8', fontFamily: 'monospace', borderRight: '1px solid #f1f5f9', whiteSpace: 'nowrap' }}>
                    第{match.matchNumber}R
                  </td>

                  {isAdmin && swapAtFront && renderSwapCell(match, i)}

                  {/* 先攻 */}
                  <td style={{
                    padding: '8px 10px', textAlign: 'center', fontWeight: 600,
                    background: undecided ? '#f1f5f9' : '#eff6ff',
                    color: undecided ? '#94a3b8' : firstWon ? '#d97706' : '#1d4ed8',
                    borderRight: '1px solid #dbeafe',
                    whiteSpace: 'nowrap',
                  }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', justifyContent: 'center' }}>
                      {playerIconMap[match.firstPlayerId] && (
                        <img src={playerIconMap[match.firstPlayerId]} alt="" style={{ width: '20px', height: '20px', borderRadius: '4px', objectFit: 'cover', flexShrink: 0 }} />
                      )}
                      {firstWon && '🏆 '}<PlayerName name={playerMap[match.firstPlayerId] ?? ''} />
                    </span>
                  </td>

                  {/* 先攻デッキ */}
                  <td style={{ padding: '6px 8px', borderRight: '1px solid #f1f5f9' }}>
                    {isAdmin ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {resolveLayers(match.firstPlayerDeck) && (
                          <DeckImageFrame
                            deckName={match.firstPlayerDeck}
                            mapping={resolveLayers(match.firstPlayerDeck)}
                            width={44} height={28}
                          />
                        )}
                        <input
                          style={{ flex: 1, minWidth: 0, border: '1px solid #e2e8f0', borderRadius: '4px', padding: '4px 6px', fontSize: '0.875rem', background: '#fff', color: '#1e293b' }}
                          value={match.firstPlayerDeck ?? ''}
                          onChange={e => update(i, 'firstPlayerDeck', e.target.value)}
                          disabled={locked}
                          placeholder="デッキテーマ"
                          autoComplete="off"
                        />
                        <button
                          type="button"
                          disabled={!match.firstPlayerDeck?.trim()}
                          onClick={() => setPickerDeckName(match.firstPlayerDeck!.trim())}
                          title="表示画像を設定"
                          style={{
                            border: '1px solid #e2e8f0', borderRadius: '4px', background: '#fff',
                            cursor: match.firstPlayerDeck?.trim() ? 'pointer' : 'default',
                            padding: '4px 6px', fontSize: '0.875rem', flexShrink: 0,
                            opacity: match.firstPlayerDeck?.trim() ? 1 : 0.4,
                          }}
                        >
                          🖼️
                        </button>
                      </div>
                    ) : (
                      <span style={{ color: match.firstPlayerDeck ? '#475569' : '#cbd5e1' }}>
                        {match.firstPlayerDeck ?? '—'}
                      </span>
                    )}
                  </td>

                  {/* 後攻 */}
                  <td style={{
                    padding: '8px 10px', textAlign: 'center', fontWeight: 600,
                    background: undecided ? '#f1f5f9' : '#fff1f2',
                    color: undecided ? '#94a3b8' : secondWon ? '#d97706' : '#b91c1c',
                    borderRight: '1px solid #fee2e2',
                    whiteSpace: 'nowrap',
                  }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', justifyContent: 'center' }}>
                      {playerIconMap[match.secondPlayerId] && (
                        <img src={playerIconMap[match.secondPlayerId]} alt="" style={{ width: '20px', height: '20px', borderRadius: '4px', objectFit: 'cover', flexShrink: 0 }} />
                      )}
                      {secondWon && '🏆 '}<PlayerName name={playerMap[match.secondPlayerId] ?? ''} />
                    </span>
                  </td>

                  {/* 後攻デッキ */}
                  <td style={{ padding: '6px 8px', borderRight: '1px solid #f1f5f9' }}>
                    {isAdmin ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {resolveLayers(match.secondPlayerDeck) && (
                          <DeckImageFrame
                            deckName={match.secondPlayerDeck}
                            mapping={resolveLayers(match.secondPlayerDeck)}
                            width={44} height={28}
                          />
                        )}
                        <input
                          style={{ flex: 1, minWidth: 0, border: '1px solid #e2e8f0', borderRadius: '4px', padding: '4px 6px', fontSize: '0.875rem', background: '#fff', color: '#1e293b' }}
                          value={match.secondPlayerDeck ?? ''}
                          onChange={e => update(i, 'secondPlayerDeck', e.target.value)}
                          disabled={locked}
                          placeholder="デッキテーマ"
                          autoComplete="off"
                        />
                        <button
                          type="button"
                          disabled={!match.secondPlayerDeck?.trim()}
                          onClick={() => setPickerDeckName(match.secondPlayerDeck!.trim())}
                          title="表示画像を設定"
                          style={{
                            border: '1px solid #e2e8f0', borderRadius: '4px', background: '#fff',
                            cursor: match.secondPlayerDeck?.trim() ? 'pointer' : 'default',
                            padding: '4px 6px', fontSize: '0.875rem', flexShrink: 0,
                            opacity: match.secondPlayerDeck?.trim() ? 1 : 0.4,
                          }}
                        >
                          🖼️
                        </button>
                      </div>
                    ) : (
                      <span style={{ color: match.secondPlayerDeck ? '#475569' : '#cbd5e1' }}>
                        {match.secondPlayerDeck ?? '—'}
                      </span>
                    )}
                  </td>

                  {/* 勝者 */}
                  <td style={{ padding: '6px 8px', textAlign: 'center' }}>
                    {isAdmin ? (
                      <>
                      <select
                        style={{
                          width: '100%', border: '1px solid #e2e8f0', borderRadius: '4px',
                          padding: '4px 4px', fontSize: '0.875rem', background: '#fff', color: '#1e293b',
                          minWidth: '110px',
                        }}
                        value={match.winnerId ?? ''}
                        onChange={e => update(i, 'winnerId', e.target.value)}
                        disabled={locked}
                      >
                        <option value="">未定</option>
                        <option value={match.firstPlayerId}>{playerMap[match.firstPlayerId]}</option>
                        <option value={match.secondPlayerId}>{playerMap[match.secondPlayerId]}</option>
                      </select>
                      {firstSelectable && onSave && (
                        // 確定 ⇔ 未確定。確定できるのは条件(先攻/後攻・デッキ名・デッキ画像・勝者)を満たす試合だけ。
                        // 未確定に戻すのは、条件に関係なくいつでも可能
                        <div style={{ marginTop: '5px' }}>
                          <button
                            type="button"
                            onClick={() => toggleConfirm(i)}
                            disabled={confirmingNo !== null || (!locked && issues.length > 0)}
                            title={locked ? '未確定に戻す' : issues.length > 0 ? `確定できません: ${issues.join('・')}` : '確定して、データを反映'}
                            style={{
                              width: '100%', padding: '4px 8px', fontSize: '0.8125rem', fontWeight: 700,
                              background: locked ? '#dcfce7' : issues.length > 0 ? '#f1f5f9' : '#16a34a',
                              color: locked ? '#166534' : issues.length > 0 ? '#94a3b8' : '#fff',
                              border: `1px solid ${locked ? '#86efac' : issues.length > 0 ? '#e2e8f0' : '#15803d'}`,
                              borderRadius: '6px', whiteSpace: 'nowrap',
                              cursor: confirmingNo !== null || (!locked && issues.length > 0) ? 'default' : 'pointer',
                            }}
                          >
                            {locked ? '✅ 確定済み（解除）' : '確定する'}
                          </button>
                        </div>
                      )}
                      {onAnnounce && (() => {
                        const st = announceStatus[`result-${match.matchNumber}`];
                        const blocked = issues.length > 0; // 確定と同じ条件を満たさないとアナウンスできない
                        const sending = st?.state === 'sending';
                        return (
                          <div style={{ marginTop: '5px' }}>
                            <button
                              type="button"
                              onClick={() => handleAnnounce(match.matchNumber, 'result')}
                              disabled={blocked || sending}
                              title={blocked ? `アナウンスできません: ${issues.join('・')}` : '確定して保存し、Discord に投稿'}
                              style={{
                                width: '100%', padding: '4px 8px', fontSize: '0.8125rem', fontWeight: 600,
                                background: blocked ? '#f1f5f9' : '#eef2ff', color: blocked ? '#94a3b8' : '#4338ca',
                                border: `1px solid ${blocked ? '#e2e8f0' : '#c7d2fe'}`, borderRadius: '6px',
                                cursor: blocked || sending ? 'default' : 'pointer', whiteSpace: 'nowrap',
                              }}
                            >
                              📢 アナウンス
                            </button>
                            {sending && <div style={{ fontSize: '0.6875rem', color: '#6366f1', marginTop: '2px' }}>⏳ 投稿中...</div>}
                            {st?.state === 'done' && <div style={{ fontSize: '0.6875rem', color: '#16a34a', marginTop: '2px' }}>✅ 投稿済み</div>}
                            {st?.state === 'error' && <div style={{ fontSize: '0.6875rem', color: '#dc2626', marginTop: '2px', whiteSpace: 'normal' }}>❌ {st.message}</div>}
                          </div>
                        );
                      })()}
                      {firstSelectable && !locked && issues.length > 0 && (
                        <div style={{ marginTop: '5px', fontSize: '0.6875rem', color: '#b45309', textAlign: 'left', lineHeight: 1.4, whiteSpace: 'normal' }}>
                          ⚠ {issues.join('・')}
                        </div>
                      )}
                      </>
                    ) : match.winnerId ? (
                      <span style={{ fontWeight: 700, color: '#d97706' }}>{playerMap[match.winnerId]}</span>
                    ) : (
                      <span style={{ color: '#cbd5e1', fontSize: '0.75rem' }}>未定</span>
                    )}
                  </td>

                  {/* 先攻/後攻 入替 */}
                  {isAdmin && !swapAtFront && renderSwapCell(match, i)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {isAdmin && onSave && (
        <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: '6px 20px',
              background: saving ? '#93c5fd' : '#2563eb',
              color: '#fff', border: 'none', borderRadius: '20px',
              fontSize: '0.875rem', cursor: saving ? 'default' : 'pointer',
              transition: 'background 0.2s',
            }}
          >
            {saving ? '保存中...' : '保存'}
          </button>

          {/* Toast */}
          {toastState !== 'idle' && (
            <span
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '5px 14px', borderRadius: '20px', fontSize: '0.8125rem', fontWeight: 600,
                ...(toastState === 'saving'
                  ? { background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe' }
                  : toastState === 'saved'
                  ? { background: '#f0fdf4', color: '#16a34a', border: '1px solid #bbf7d0' }
                  : { background: '#fff1f2', color: '#dc2626', border: '1px solid #fecdd3' }),
              }}
            >
              {toastState === 'saving' && '⏳ 保存中...'}
              {toastState === 'saved'  && '✅ 保存しました'}
              {toastState === 'error'  && '❌ 保存に失敗しました'}
            </span>
          )}
        </div>
      )}

      {pickerDeckName && onDeckImageBind && onDeckImageCreate && (
        <DeckImagePicker
          deckName={pickerDeckName}
          library={deckImageLibrary ?? []}
          currentPresetId={deckImages?.[pickerDeckName]}
          onBindExisting={presetId => onDeckImageBind(pickerDeckName, presetId)}
          onCreateNew={(label, layers) => onDeckImageCreate(pickerDeckName, label, layers)}
          onClose={() => setPickerDeckName(null)}
        />
      )}
    </div>
  );
}
