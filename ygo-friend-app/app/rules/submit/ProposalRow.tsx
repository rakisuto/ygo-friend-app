'use client';

import { useEffect, useRef, useState } from 'react';
import type { ProposalStatus, RuleProposal } from '@/lib/roulette/types';
import { RULE_DESCRIPTION_MAX, RULE_NAME_MAX } from '@/lib/roulette/draw';

const AUTOSAVE_DELAY_MS = 800;

export const STATUS_STYLE: Record<ProposalStatus | 'draft', { label: string; bg: string; color: string; border: string }> = {
  draft: { label: '未保存', bg: '#f1f5f9', color: '#64748b', border: '#cbd5e1' },
  pending: { label: '承認待ち', bg: '#fffbeb', color: '#b45309', border: '#fcd34d' },
  approved: { label: '承認済み', bg: '#f0fdf4', color: '#15803d', border: '#86efac' },
  rejected: { label: '却下', bg: '#fef2f2', color: '#b91c1c', border: '#fca5a5' },
};

export function StatusBadge({ status }: { status: ProposalStatus | 'draft' }) {
  const s = STATUS_STYLE[status];
  return (
    <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '2px 10px', borderRadius: '999px', background: s.bg, color: s.color, border: `1px solid ${s.border}`, whiteSpace: 'nowrap' }}>
      {s.label}
    </span>
  );
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const fieldBase: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', borderRadius: '8px', color: '#1e293b',
  fontFamily: 'inherit', outline: 'none', transition: 'border-color 0.15s, background 0.15s',
};

/**
 * 自分のルール1行分。タップするとそのまま編集でき、入力が止まってから約0.8秒後(またはフォーカスが外れたとき)に自動で保存する。
 * まだ保存していない行(ルール追加で増えた空欄)は、ルール名を入れた時点で提出される。
 */
export default function ProposalRow({
  proposal, memberId, autoFocus, onSaved, onRemove, onConflict,
}: {
  proposal?: RuleProposal;
  memberId: string;
  autoFocus?: boolean;
  onSaved: (p: RuleProposal) => void;
  onRemove: () => void;
  /** 承認済みになっていた・消えていたなど、サーバーの状態と食い違ったとき */
  onConflict: () => void;
}) {
  const [name, setName] = useState(proposal?.name ?? '');
  const [description, setDescription] = useState(proposal?.description ?? '');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [message, setMessage] = useState('');
  const [focused, setFocused] = useState<'name' | 'description' | null>(null);

  const latest = useRef({ name, description });
  const idRef = useRef(proposal?.id);
  const dirty = useRef(false);
  const saving = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** 削除ボタンを押した後(削除ボタンを押すとフォーカスが外れて保存が走るため、その保存を打ち消す) */
  const removed = useRef(false);

  const status: ProposalStatus | 'draft' = proposal?.status ?? 'draft';
  const locked = status === 'approved';

  // 編集中でなければ、サーバーの最新の内容(承認・却下など)を反映する
  useEffect(() => {
    if (!proposal || dirty.current || saving.current) return;
    idRef.current = proposal.id;
    setName(proposal.name);
    setDescription(proposal.description);
    latest.current = { name: proposal.name, description: proposal.description };
  }, [proposal]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const save = async () => {
    clearTimeout(timer.current);
    if (removed.current || !dirty.current) return;
    if (saving.current) {
      again.current = true;
      return;
    }
    const { name: n, description: d } = latest.current;
    if (!n.trim()) {
      setSaveState('idle');
      setMessage(idRef.current ? 'ルール名が空のため保存していません' : 'ルール名を入れると自動で保存されます');
      return;
    }
    saving.current = true;
    dirty.current = false;
    setSaveState('saving');
    setMessage('');
    try {
      const isNew = !idRef.current;
      const res = await fetch(isNew ? '/api/restriction/proposals' : `/api/restriction/proposals/${idRef.current}`, {
        method: isNew ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, name: n, description: d }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        dirty.current = true;
        setSaveState('error');
        setMessage(data?.error ?? `保存できませんでした (HTTP ${res.status})`);
        if (res.status === 404 || res.status === 409) onConflict();
        return;
      }
      idRef.current = (data as RuleProposal).id;
      if (removed.current) {
        // 保存中に削除された行: 保存できてしまった分を消す
        await fetch(`/api/restriction/proposals/${idRef.current}?memberId=${encodeURIComponent(memberId)}`, { method: 'DELETE' }).catch(() => {});
        return;
      }
      setSaveState('saved');
      onSaved(data as RuleProposal);
    } catch {
      dirty.current = true;
      setSaveState('error');
      setMessage('通信に失敗しました。入力はそのまま残っているので、もう一度編集すると再保存します');
    } finally {
      saving.current = false;
      if (again.current) {
        again.current = false;
        save();
      }
    }
  };

  const change = (field: 'name' | 'description', value: string) => {
    if (field === 'name') setName(value);
    else setDescription(value);
    latest.current = { ...latest.current, [field]: value };
    dirty.current = true;
    setSaveState('idle');
    clearTimeout(timer.current);
    timer.current = setTimeout(save, AUTOSAVE_DELAY_MS);
  };

  const remove = async () => {
    clearTimeout(timer.current);
    if (!idRef.current) {
      removed.current = true;
      onRemove();
      return;
    }
    if (!confirm(`「${latest.current.name || '(名前なし)'}」を削除しますか？`)) return;
    removed.current = true;
    try {
      const res = await fetch(`/api/restriction/proposals/${idRef.current}?memberId=${encodeURIComponent(memberId)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 404) {
        removed.current = false;
        setSaveState('error');
        setMessage(data?.error ?? '削除できませんでした');
        if (res.status === 409) onConflict();
        return;
      }
      onRemove();
    } catch {
      removed.current = false;
      setSaveState('error');
      setMessage('通信に失敗しました');
    }
  };

  const fieldStyle = (which: 'name' | 'description'): React.CSSProperties => ({
    ...fieldBase,
    border: `1px solid ${focused === which ? '#93c5fd' : 'transparent'}`,
    background: focused === which ? '#fff' : locked ? 'transparent' : '#f8fafc',
    cursor: locked ? 'default' : 'text',
  });

  return (
    <li
      style={{
        listStyle: 'none', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px 12px', background: '#fff',
        borderLeft: `4px solid ${STATUS_STYLE[status].border}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
        <StatusBadge status={status} />
        <span style={{ fontSize: '0.75rem', color: saveState === 'error' ? '#dc2626' : '#94a3b8', flex: 1, minWidth: 0 }}>
          {saveState === 'saving' && '保存中...'}
          {saveState === 'saved' && '✓ 保存しました'}
          {saveState !== 'saving' && saveState !== 'saved' && message}
          {status === 'rejected' && saveState === 'idle' && !message && '却下されました。直すと承認待ちに戻ります'}
          {locked && '承認済みのルールは変更できません'}
        </span>
        {!locked && (
          <button
            type="button"
            onClick={remove}
            aria-label="削除"
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1rem', padding: '4px 6px', color: '#94a3b8', minWidth: '32px', minHeight: '32px' }}
          >
            🗑️
          </button>
        )}
      </div>
      <input
        value={name}
        readOnly={locked}
        autoFocus={autoFocus}
        maxLength={RULE_NAME_MAX}
        placeholder="ルール名(例: 魔法カード3枚まで)"
        onChange={e => change('name', e.target.value)}
        onFocus={() => !locked && setFocused('name')}
        onBlur={() => { setFocused(null); save(); }}
        style={{ ...fieldStyle('name'), padding: '8px 10px', fontSize: '1rem', fontWeight: 700, minHeight: '40px' }}
      />
      <textarea
        value={description}
        readOnly={locked}
        maxLength={RULE_DESCRIPTION_MAX}
        rows={description ? Math.min(6, description.split('\n').length + 1) : 2}
        placeholder={locked ? '' : 'ルールの内容・説明(任意)'}
        onChange={e => change('description', e.target.value)}
        onFocus={() => !locked && setFocused('description')}
        onBlur={() => { setFocused(null); save(); }}
        style={{ ...fieldStyle('description'), padding: '6px 10px', fontSize: '0.875rem', lineHeight: 1.6, marginTop: '4px', resize: 'vertical', color: '#475569' }}
      />
    </li>
  );
}
