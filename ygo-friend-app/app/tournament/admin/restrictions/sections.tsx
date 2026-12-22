'use client';

import { useState } from 'react';
import type { Member } from '@/lib/roulette/types';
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
