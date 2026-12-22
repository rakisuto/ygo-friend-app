'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Member, RestrictionRule } from '@/lib/roulette/types';
import RuleRow from './RuleRow';

const MEMBER_KEY = 'ygo:memberId';
const REFRESH_MS = 30000;

type Tab = 'mine' | 'everyone';
/** 自分のルール一覧の1行。rule がない行は「ルール追加」で増やした、まだ保存していない行 */
type Entry = { key: string; rule?: RestrictionRule; autoFocus?: boolean };

const card: React.CSSProperties = {
  fontFamily: 'inherit',
  background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
};
const byCreated = (a: RestrictionRule, b: RestrictionRule) => a.createdAt.localeCompare(b.createdAt);

export default function RuleSubmitPage() {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [rules, setRules] = useState<RestrictionRule[]>([]);
  const [memberId, setMemberId] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [tab, setTab] = useState<Tab>('mine');
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    try {
      const [m, r] = await Promise.all([
        fetch('/api/restriction/members', { cache: 'no-store' }).then(res => res.json()),
        fetch('/api/roulette/rules', { cache: 'no-store' }).then(res => res.json()),
      ]);
      setMembers(Array.isArray(m) ? m : []);
      setRules(Array.isArray(r) ? r : []);
      setLoadError('');
    } catch {
      setLoadError('読み込みに失敗しました。通信状況を確認してください');
    }
  }, []);

  useEffect(() => {
    setMemberId(localStorage.getItem(MEMBER_KEY) ?? '');
    load();
    // 管理者による整理やほかの人の登録を反映するため、ときどき読み込み直す(編集中の行は上書きしない)
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  const activeRules = useMemo(() => rules.filter(r => !r.archived), [rules]);

  // 選んだメンバーのルールで一覧を作り直す(まだ保存していない空欄の行は最後に残す)
  useEffect(() => {
    const mine = activeRules.filter(r => r.memberId === memberId);
    setEntries(prev => {
      const byId = new Map(mine.map(r => [r.id, r]));
      const prevKey = new Map(prev.filter(e => e.rule).map(e => [e.rule!.id, e.key]));
      const saved: Entry[] = [...mine].sort(byCreated).map(r => ({ key: prevKey.get(r.id) ?? r.id, rule: byId.get(r.id) }));
      return [...saved, ...prev.filter(e => !e.rule)];
    });
  }, [activeRules, memberId]);

  const selectMember = (id: string) => {
    setMemberId(id);
    setEntries([]);
    if (id) localStorage.setItem(MEMBER_KEY, id);
    else localStorage.removeItem(MEMBER_KEY);
  };

  const addRow = () => {
    setEntries(prev => [...prev.map(e => ({ ...e, autoFocus: false })), { key: `draft-${Date.now()}`, autoFocus: true }]);
  };

  const onSaved = (key: string, r: RestrictionRule) => {
    setEntries(prev => prev.map(e => (e.key === key ? { ...e, rule: r } : e)));
    setRules(prev => (prev.some(x => x.id === r.id) ? prev.map(x => (x.id === r.id ? r : x)) : [...prev, r]));
  };
  const onRemove = (key: string) => {
    const removed = entries.find(e => e.key === key)?.rule;
    setEntries(prev => prev.filter(e => e.key !== key));
    if (removed) setRules(prev => prev.filter(x => x.id !== removed.id));
    load();
  };

  const selected = members?.find(m => m.id === memberId);

  // みんなのルール(メンバー一覧の順。外れたメンバー・管理者が登録したルールは最後)
  const groups = useMemo(() => {
    const list = (members ?? []).map(m => ({ key: m.id, name: m.name, items: activeRules.filter(r => r.memberId === m.id) }));
    const known = new Set(list.map(g => g.key));
    const rest = activeRules.filter(r => !r.memberId || !known.has(r.memberId));
    for (const r of rest) {
      const key = r.memberId ?? '';
      let g = list.find(x => x.key === key);
      if (!g) {
        g = { key, name: key ? r.proposedBy ?? '(不明)' : '管理者が登録', items: [] };
        list.push(g);
      }
      g.items.push(r);
    }
    return list.map(g => ({ ...g, items: [...g.items].sort(byCreated) }));
  }, [members, activeRules]);

  return (
    <main className="page-main" style={{ maxWidth: '720px' }}>
      <h1 style={{ fontSize: 'clamp(1.4rem, 5vw, 1.8rem)', fontWeight: 'bold', color: '#1e293b' }}>📝 縛りルール提出</h1>
      <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: '4px 0 16px', lineHeight: 1.7 }}>
        登録したルールは、そのまま抽選に使えるルールになります。自分のルールはいつでも直したり削除したりできます。
      </p>

      {loadError && <p style={{ color: '#dc2626', fontSize: '0.875rem', marginBottom: '12px' }}>{loadError}</p>}

      {/* タブ */}
      <div style={{ display: 'flex', gap: '4px', background: '#e2e8f0', borderRadius: '10px', padding: '4px', marginBottom: '16px' }}>
        {([['mine', '自分のルール'], ['everyone', `みんなのルール(${activeRules.length})`]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            style={{
              flex: 1, minHeight: '40px', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '0.875rem', fontFamily: 'inherit',
              background: tab === key ? '#fff' : 'transparent', color: tab === key ? '#1e293b' : '#64748b',
              boxShadow: tab === key ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'mine' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={card}>
            <label htmlFor="member" style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '6px' }}>プレイヤー名</label>
            {members === null ? (
              <p style={{ color: '#94a3b8', fontSize: '0.875rem' }}>読み込み中...</p>
            ) : members.length === 0 ? (
              <p style={{ color: '#64748b', fontSize: '0.875rem' }}>メンバーがまだ登録されていません。管理者に登録を頼んでください。</p>
            ) : (
              <select
                id="member"
                value={selected ? memberId : ''}
                onChange={e => selectMember(e.target.value)}
                style={{ width: '100%', minHeight: '44px', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '1rem', fontFamily: 'inherit', background: '#fff', color: '#1e293b' }}
              >
                <option value="">名前を選んでください</option>
                {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            )}
          </div>

          {selected && (
            <div style={card}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>{selected.name}さんのルール</h2>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{entries.filter(e => e.rule).length}個</span>
              </div>
              <p style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: '10px' }}>タップするとそのまま編集できます。入力内容は自動で保存されます。</p>
              {entries.length === 0 ? (
                <p style={{ fontSize: '0.875rem', color: '#94a3b8', padding: '12px 0' }}>まだルールがありません。下の「ルール追加」から登録できます。</p>
              ) : (
                <ul style={{ padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {entries.map(e => (
                    <RuleRow
                      key={e.key}
                      rule={e.rule}
                      memberId={memberId}
                      autoFocus={e.autoFocus}
                      onSaved={r => onSaved(e.key, r)}
                      onRemove={() => onRemove(e.key)}
                      onConflict={load}
                    />
                  ))}
                </ul>
              )}
              <button
                type="button"
                onClick={addRow}
                style={{ width: '100%', marginTop: '12px', minHeight: '44px', borderRadius: '10px', border: '2px dashed #93c5fd', background: '#eff6ff', color: '#1d4ed8', fontWeight: 700, fontSize: '0.9375rem', fontFamily: 'inherit', cursor: 'pointer' }}
              >
                ＋ ルール追加
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'everyone' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {groups.length === 0 && <p style={{ color: '#94a3b8', fontSize: '0.875rem' }}>まだルールがありません。</p>}
          {groups.map(g => (
            <div key={g.key || 'admin'} style={card}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: g.items.length ? '10px' : 0 }}>
                <h2 style={{ fontSize: '0.9375rem', fontWeight: 700, color: g.key && g.key === memberId ? '#1d4ed8' : '#1e293b' }}>
                  {g.name}{g.key && g.key === memberId && '(あなた)'}
                </h2>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{g.items.length === 0 ? 'まだ登録なし' : `${g.items.length}個`}</span>
              </div>
              {g.items.length > 0 && (
                <ul style={{ padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {g.items.map(r => (
                    <li key={r.id} style={{ listStyle: 'none', padding: '8px 10px', borderRadius: '8px', background: '#f8fafc' }}>
                      <div style={{ fontSize: '0.875rem', fontWeight: 700, color: '#1e293b', overflowWrap: 'anywhere' }}>⛓️ {r.name}</div>
                      {r.description && <div style={{ fontSize: '0.75rem', color: '#64748b', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: '2px', lineHeight: 1.6 }}>{r.description}</div>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
