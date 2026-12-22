'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Member, RestrictionRule, RuleProposal } from '@/lib/roulette/types';
import ProposalRow, { StatusBadge } from './ProposalRow';

const MEMBER_KEY = 'ygo:memberId';
const REFRESH_MS = 30000;

type Tab = 'mine' | 'everyone' | 'rules';
/** 自分のルール一覧の1行。draft は「ルール追加」で増やした、まだ保存していない行 */
type Entry = { key: string; proposal?: RuleProposal; autoFocus?: boolean };

const card: React.CSSProperties = {
  fontFamily: 'inherit',
  background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
};

export default function RuleSubmitPage() {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [proposals, setProposals] = useState<RuleProposal[]>([]);
  const [rules, setRules] = useState<RestrictionRule[]>([]);
  const [memberId, setMemberId] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [tab, setTab] = useState<Tab>('mine');
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    try {
      const [m, p, r] = await Promise.all([
        fetch('/api/restriction/members', { cache: 'no-store' }).then(res => res.json()),
        fetch('/api/restriction/proposals', { cache: 'no-store' }).then(res => res.json()),
        fetch('/api/roulette/rules', { cache: 'no-store' }).then(res => res.json()),
      ]);
      setMembers(Array.isArray(m) ? m : []);
      setProposals(Array.isArray(p) ? p : []);
      setRules(Array.isArray(r) ? r : []);
      setLoadError('');
    } catch {
      setLoadError('読み込みに失敗しました。通信状況を確認してください');
    }
  }, []);

  useEffect(() => {
    setMemberId(localStorage.getItem(MEMBER_KEY) ?? '');
    load();
    // 承認・却下やほかの人の提出を反映するため、ときどき読み込み直す(編集中の行は上書きしない)
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  // 選んだメンバーのルールで一覧を作り直す(まだ保存していない空欄の行は残す)
  useEffect(() => {
    const mine = proposals.filter(p => p.memberId === memberId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    setEntries(prev => {
      const byId = new Map(mine.map(p => [p.id, p]));
      const kept: Entry[] = [];
      for (const e of prev) {
        if (!e.proposal) kept.push(e);
        else if (byId.has(e.proposal.id)) {
          kept.push({ ...e, proposal: byId.get(e.proposal.id) });
          byId.delete(e.proposal.id);
        }
      }
      const added = Array.from(byId.values()).map(p => ({ key: p.id, proposal: p }));
      // 保存済みの行を先に、空欄の行を最後に
      const saved = [...kept.filter(e => e.proposal), ...added].sort((a, b) => a.proposal!.createdAt.localeCompare(b.proposal!.createdAt));
      return [...saved, ...kept.filter(e => !e.proposal)];
    });
  }, [proposals, memberId]);

  const selectMember = (id: string) => {
    setMemberId(id);
    setEntries([]);
    if (id) localStorage.setItem(MEMBER_KEY, id);
    else localStorage.removeItem(MEMBER_KEY);
  };

  const addRow = () => {
    setEntries(prev => [...prev.map(e => ({ ...e, autoFocus: false })), { key: `draft-${Date.now()}`, autoFocus: true }]);
  };

  const onSaved = (key: string, p: RuleProposal) => {
    setEntries(prev => prev.map(e => (e.key === key ? { ...e, proposal: p } : e)));
    setProposals(prev => (prev.some(x => x.id === p.id) ? prev.map(x => (x.id === p.id ? p : x)) : [...prev, p]));
  };
  const onRemove = (key: string) => {
    const removed = entries.find(e => e.key === key)?.proposal;
    setEntries(prev => prev.filter(e => e.key !== key));
    if (removed) setProposals(prev => prev.filter(x => x.id !== removed.id));
  };

  const memberName = (id: string, fallback: string) => members?.find(m => m.id === id)?.name ?? fallback;
  const selected = members?.find(m => m.id === memberId);
  const activeRules = useMemo(() => rules.filter(r => !r.archived), [rules]);
  const counts = (list: RuleProposal[]) => ({
    pending: list.filter(p => p.status === 'pending').length,
    approved: list.filter(p => p.status === 'approved').length,
    rejected: list.filter(p => p.status === 'rejected').length,
  });

  // みんなの提出状況(メンバー一覧の順。削除されたメンバーの提出も最後に出す)
  const groups = useMemo(() => {
    const list = (members ?? []).map(m => ({ id: m.id, name: m.name, items: proposals.filter(p => p.memberId === m.id) }));
    const known = new Set(list.map(g => g.id));
    const orphans = proposals.filter(p => !known.has(p.memberId));
    const orphanIds = Array.from(new Set(orphans.map(p => p.memberId)));
    for (const id of orphanIds) {
      const items = orphans.filter(p => p.memberId === id);
      list.push({ id, name: items[0].memberName, items });
    }
    return list;
  }, [members, proposals]);

  return (
    <main className="page-main" style={{ maxWidth: '720px' }}>
      <h1 style={{ fontSize: 'clamp(1.4rem, 5vw, 1.8rem)', fontWeight: 'bold', color: '#1e293b' }}>📝 縛りルール提出</h1>
      <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: '4px 0 16px', lineHeight: 1.7 }}>
        提出したルールは、管理者が承認すると正式なルールになり、抽選に使われるようになります。承認されるまでは自由に直したり削除したりできます。
      </p>

      {loadError && <p style={{ color: '#dc2626', fontSize: '0.875rem', marginBottom: '12px' }}>{loadError}</p>}

      {/* タブ */}
      <div style={{ display: 'flex', gap: '4px', background: '#e2e8f0', borderRadius: '10px', padding: '4px', marginBottom: '16px' }}>
        {([['mine', '自分のルール'], ['everyone', 'みんなの提出'], ['rules', `採用ルール(${activeRules.length})`]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            style={{
              flex: 1, minHeight: '40px', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '0.8125rem', fontFamily: 'inherit',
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
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  {(() => { const c = counts(proposals.filter(p => p.memberId === memberId)); return `承認待ち${c.pending}・承認済み${c.approved}・却下${c.rejected}`; })()}
                </span>
              </div>
              <p style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: '10px' }}>タップするとそのまま編集できます。入力内容は自動で保存されます。</p>
              {entries.length === 0 ? (
                <p style={{ fontSize: '0.875rem', color: '#94a3b8', padding: '12px 0' }}>まだルールがありません。下の「ルール追加」から提出できます。</p>
              ) : (
                <ul style={{ padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {entries.map(e => (
                    <ProposalRow
                      key={e.key}
                      proposal={e.proposal}
                      memberId={memberId}
                      autoFocus={e.autoFocus}
                      onSaved={p => onSaved(e.key, p)}
                      onRemove={() => {
                        onRemove(e.key);
                        load();
                      }}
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
          {groups.length === 0 && <p style={{ color: '#94a3b8', fontSize: '0.875rem' }}>まだメンバーが登録されていません。</p>}
          {groups.map(g => {
            const c = counts(g.items);
            const items = [...g.items].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
            return (
              <div key={g.id} style={card}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: items.length ? '10px' : 0 }}>
                  <h2 style={{ fontSize: '0.9375rem', fontWeight: 700, color: g.id === memberId ? '#1d4ed8' : '#1e293b' }}>
                    {memberName(g.id, g.name)}{g.id === memberId && '(あなた)'}
                  </h2>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    {items.length === 0 ? 'まだ提出なし' : `承認待ち${c.pending}・承認済み${c.approved}・却下${c.rejected}`}
                  </span>
                </div>
                {items.length > 0 && (
                  <ul style={{ padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {items.map(p => (
                      <li key={p.id} style={{ listStyle: 'none', display: 'flex', gap: '8px', alignItems: 'flex-start', padding: '8px 10px', borderRadius: '8px', background: '#f8fafc' }}>
                        <StatusBadge status={p.status} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.875rem', fontWeight: 700, color: '#1e293b', overflowWrap: 'anywhere' }}>{p.name}</div>
                          {p.description && <div style={{ fontSize: '0.75rem', color: '#64748b', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: '2px' }}>{p.description}</div>}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'rules' && (
        <div style={card}>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b', marginBottom: '4px' }}>採用されているルール</h2>
          <p style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: '10px' }}>抽選に使えるルールの一覧です(大会ごとに、この中から使うルールが選ばれます)。</p>
          {activeRules.length === 0 ? (
            <p style={{ fontSize: '0.875rem', color: '#94a3b8' }}>まだルールがありません。</p>
          ) : (
            <ul style={{ padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {activeRules.map(r => (
                <li key={r.id} style={{ listStyle: 'none', padding: '10px 12px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'baseline' }}>
                    <span style={{ fontSize: '0.9375rem', fontWeight: 700, color: '#1e293b', overflowWrap: 'anywhere' }}>⛓️ {r.name}</span>
                    {r.proposedBy && <span style={{ fontSize: '0.7rem', color: '#94a3b8', whiteSpace: 'nowrap' }}>提出: {r.proposedBy}</span>}
                  </div>
                  {r.description && <div style={{ fontSize: '0.8125rem', color: '#475569', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: '4px', lineHeight: 1.6 }}>{r.description}</div>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </main>
  );
}
