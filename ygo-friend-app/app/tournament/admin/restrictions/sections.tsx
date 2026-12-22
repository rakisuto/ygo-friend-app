'use client';

import { useState } from 'react';
import type { Member, RuleProposal } from '@/lib/roulette/types';
import { StatusBadge } from '@/app/rules/submit/ProposalRow';
import { Button, Card, inputStyle } from '../_components/admin-ui';

type AdminFetch = <T>(url: string, options?: RequestInit) => Promise<T>;
type Run = (fn: () => Promise<unknown>, successText: string) => Promise<void>;

/** メンバー管理(ルール提出ページの名前の選択肢) */
export function MemberSection({ members, adminFetch, run }: { members: Member[]; adminFetch: AdminFetch; run: Run }) {
  const [newName, setNewName] = useState('');
  return (
    <Card>
      <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b', marginBottom: '4px' }}>👥 メンバー({members.length})</h2>
      <p style={{ fontSize: '0.75rem', color: '#64748b', marginBottom: '12px' }}>ルール提出ページで選べる名前です。</p>
      <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
        <input value={newName} onChange={e => setNewName(e.target.value)} maxLength={20} placeholder="名前" style={inputStyle}
          onKeyDown={e => { if (e.key === 'Enter' && newName.trim()) run(() => adminFetch('/api/restriction/members', { method: 'POST', body: JSON.stringify({ name: newName }) }), `${newName.trim()}さんを追加しました`).then(() => setNewName('')).catch(() => {}); }} />
        <Button
          disabled={!newName.trim()}
          onClick={() => run(() => adminFetch('/api/restriction/members', { method: 'POST', body: JSON.stringify({ name: newName }) }), `${newName.trim()}さんを追加しました`).then(() => setNewName('')).catch(() => {})}
        >
          追加
        </Button>
      </div>
      {members.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {members.map(m => (
            <span key={m.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', padding: '4px 4px 4px 12px', borderRadius: '999px', border: '1px solid #e2e8f0', background: '#f8fafc', fontSize: '0.875rem' }}>
              {m.name}
              <button type="button" aria-label={`${m.name}の名前を変更`} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 6px' }}
                onClick={() => {
                  const name = prompt('新しい名前', m.name);
                  if (name === null || name.trim() === m.name) return;
                  run(() => adminFetch('/api/restriction/members', { method: 'PUT', body: JSON.stringify({ id: m.id, name }) }), '名前を変更しました').catch(() => {});
                }}>✏️</button>
              <button type="button" aria-label={`${m.name}を削除`} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 6px', color: '#dc2626' }}
                onClick={() => {
                  if (!confirm(`${m.name}さんをメンバーから外しますか？\n(提出済みのルールはそのまま残ります)`)) return;
                  run(() => adminFetch(`/api/restriction/members?id=${encodeURIComponent(m.id)}`, { method: 'DELETE' }), `${m.name}さんを外しました`).catch(() => {});
                }}>✕</button>
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}

/** 提出されたルールの承認・却下 */
export function ProposalSection({ proposals, members, adminFetch, run }: { proposals: RuleProposal[]; members: Member[]; adminFetch: AdminFetch; run: Run }) {
  const [showDone, setShowDone] = useState(false);
  const nameOf = (p: RuleProposal) => members.find(m => m.id === p.memberId)?.name ?? p.memberName;
  const byOld = (a: RuleProposal, b: RuleProposal) => a.updatedAt.localeCompare(b.updatedAt);
  const pending = proposals.filter(p => p.status === 'pending').sort(byOld);
  const rejected = proposals.filter(p => p.status === 'rejected').sort(byOld);
  const decide = (p: RuleProposal, action: 'approve' | 'reject') =>
    run(
      () => adminFetch(`/api/restriction/proposals/${p.id}/decision`, { method: 'POST', body: JSON.stringify({ action }) }),
      action === 'approve' ? `「${p.name}」を承認しました(ルール一覧に追加されました)` : `「${p.name}」を却下しました`
    ).catch(() => {});

  const row = (p: RuleProposal) => (
    <li key={p.id} style={{ listStyle: 'none', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
        <StatusBadge status={p.status} />
        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>提出: {nameOf(p)}</span>
      </div>
      <div style={{ fontWeight: 700, color: '#1e293b', overflowWrap: 'anywhere' }}>{p.name}</div>
      {p.description && <div style={{ fontSize: '0.8125rem', color: '#475569', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: '4px', lineHeight: 1.6 }}>{p.description}</div>}
      <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
        <Button variant="secondary" onClick={() => decide(p, 'approve')} style={{ minHeight: '36px', padding: '6px 16px' }}>✅ 承認</Button>
        {p.status === 'pending' && (
          <Button variant="outline" onClick={() => decide(p, 'reject')} style={{ minHeight: '36px', padding: '6px 16px', color: '#dc2626' }}>却下</Button>
        )}
      </div>
    </li>
  );

  return (
    <Card style={{ border: pending.length > 0 ? '2px solid #fcd34d' : undefined }}>
      <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b', marginBottom: '4px' }}>
        📝 提出されたルール <span style={{ fontSize: '0.875rem', color: pending.length > 0 ? '#b45309' : '#64748b' }}>承認待ち {pending.length}件</span>
      </h2>
      <p style={{ fontSize: '0.75rem', color: '#64748b', marginBottom: '12px' }}>
        承認すると、下の「登録済みのルール」に追加されます。却下したルールは、提出した人が直すと承認待ちに戻ります。
      </p>
      {pending.length === 0 ? (
        <p style={{ fontSize: '0.875rem', color: '#94a3b8' }}>承認待ちのルールはありません。</p>
      ) : (
        <ul style={{ padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>{pending.map(row)}</ul>
      )}
      {rejected.length > 0 && (
        <div style={{ marginTop: '12px' }}>
          <button type="button" onClick={() => setShowDone(v => !v)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '0.875rem', fontWeight: 700, color: '#64748b' }}>
            {showDone ? '▼' : '▶'} 却下したルール({rejected.length})
          </button>
          {showDone && <ul style={{ padding: 0, margin: '8px 0 0', display: 'flex', flexDirection: 'column', gap: '8px' }}>{rejected.map(row)}</ul>}
        </div>
      )}
    </Card>
  );
}
