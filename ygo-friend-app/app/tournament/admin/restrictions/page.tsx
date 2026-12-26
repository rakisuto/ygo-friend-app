'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { FollowUpSetting, Member, RestrictionRule } from '@/lib/roulette/types';
import { CARD_LIST_ID, CARD_LIST_NAME, MAX_CARDS_PER_RULE } from '@/lib/cards/types';
import type { WheelList } from '@/lib/wheel/types';
import { MAX_RULES, RULE_DESCRIPTION_MAX as DESCRIPTION_MAX, RULE_NAME_MAX as NAME_MAX } from '@/lib/roulette/draw';
import { Button, Card, inputStyle, Message, adminFetch } from '../_components/admin-ui';


function RuleForm({
  initial, submitLabel, onSubmit, onCancel,
}: {
  initial?: { name: string; description: string };
  submitLabel: string;
  onSubmit: (name: string, description: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await onSubmit(name, description);
      if (!initial) {
        setName('');
        setDescription('');
      }
    } catch {
      // エラーは画面上部に表示済み。入力内容は残す
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <input
        value={name}
        onChange={e => setName(e.target.value)}
        placeholder="ルール名(例: 魔法カード3枚まで)"
        maxLength={NAME_MAX}
        style={inputStyle}
      />
      <textarea
        value={description}
        onChange={e => setDescription(e.target.value)}
        placeholder="ルールの内容・説明(任意)"
        maxLength={DESCRIPTION_MAX}
        rows={3}
        style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>名前 {name.length}/{NAME_MAX}・説明 {description.length}/{DESCRIPTION_MAX}</span>
        <div style={{ display: 'flex', gap: '8px' }}>
          {onCancel && <Button variant="outline" onClick={onCancel}>キャンセル</Button>}
          <Button onClick={submit} disabled={saving || !name.trim()}>{saving ? '保存中...' : submitLabel}</Button>
        </div>
      </div>
    </div>
  );
}

/** 「続けて抽選する」のチェックと、続けて回すルーレットのリスト */
function FollowUpField({ rule, lists, onChange }: { rule: RestrictionRule; lists: WheelList[]; onChange: (followUp: FollowUpSetting | null, text: string) => void }) {
  const on = Boolean(rule.followUp);
  const listId = rule.followUp?.listId ?? '';
  const isCards = listId === CARD_LIST_ID;
  const options = [{ id: CARD_LIST_ID, name: CARD_LIST_NAME }, ...lists];
  const missing = Boolean(listId) && !options.some(l => l.id === listId);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px 10px', flexWrap: 'wrap', marginTop: '8px', fontSize: '0.8125rem' }}>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', minHeight: '32px', cursor: 'pointer', color: on ? '#b45309' : '#475569', fontWeight: on ? 700 : 400 }}>
        <input
          type="checkbox"
          checked={on}
          onChange={e => onChange(e.target.checked ? {} : null, e.target.checked ? '選ばれたら続けて抽選します。回すルーレットを選んでください' : '続けて抽選しないようにしました')}
          style={{ width: '18px', height: '18px' }}
        />
        🎯 選ばれたら続けて抽選する
      </label>
      {on && (
        <select
          aria-label="続けて回すルーレット"
          value={missing ? '' : listId}
          onChange={e => onChange(e.target.value ? { listId: e.target.value } : {}, `続けて回すルーレットを「${options.find(l => l.id === e.target.value)?.name ?? '回すときに選ぶ'}」にしました`)}
          style={{ minHeight: '32px', padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8125rem', background: '#fff', color: '#1e293b', maxWidth: '100%' }}
        >
          <option value="">{missing ? '(リストが削除されています)' : '回すときに選ぶ'}</option>
          {options.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      )}
      {on && isCards && (
        <select
          aria-label="1人が引く枚数"
          value={rule.followUp?.count ?? 1}
          onChange={e => onChange({ listId, count: Number(e.target.value) }, `1人が引く枚数を${e.target.value}枚にしました`)}
          style={{ minHeight: '32px', padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8125rem', background: '#fff', color: '#1e293b' }}
        >
          {Array.from({ length: MAX_CARDS_PER_RULE }, (_, i) => i + 1).map(n => <option key={n} value={n}>1人{n}枚</option>)}
        </select>
      )}
      {on && listId && !missing && !isCards && (
        <Link href={`/tournament/admin/wheel-lists?list=${encodeURIComponent(listId)}`} style={{ color: '#2563eb' }}>リストを編集 ▶</Link>
      )}
    </div>
  );
}

export default function RestrictionRulesPage() {
  const [rules, setRules] = useState<RestrictionRule[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const [members, setMembers] = useState<Member[]>([]);
  const [lists, setLists] = useState<WheelList[]>([]);

  const load = () =>
    Promise.all([
      fetch('/api/roulette/rules', { cache: 'no-store' }).then(r => r.json()),
      fetch('/api/restriction/members', { cache: 'no-store' }).then(r => r.json()),
      fetch('/api/wheel/lists', { cache: 'no-store' }).then(r => r.json()),
    ])
      .then(([r, m, l]) => {
        setLists(Array.isArray(l) ? l : []);
        setRules(Array.isArray(r) ? r : []);
        setMembers(Array.isArray(m) ? m : []);
      })
      .catch(() => setError('ルールを読み込めませんでした'));

  useEffect(() => {
    load();
  }, []);

  const active = useMemo(() => (rules ?? []).filter(r => !r.archived), [rules]);
  const archived = useMemo(() => (rules ?? []).filter(r => r.archived), [rules]);
  const filter = (list: RestrictionRule[]) => {
    const q = query.trim().toLowerCase();
    return q ? list.filter(r => r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)) : list;
  };

  const run = async (fn: () => Promise<unknown>, successText: string) => {
    setError('');
    setNotice('');
    try {
      await fn();
      setNotice(successText);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e;
    }
  };

  return (
    <main style={{ maxWidth: '760px', margin: '0 auto', padding: '1.5rem 1rem 4rem' }}>
      <div style={{ marginBottom: '16px' }}>
        <Link href="/tournament/admin" style={{ fontSize: '0.875rem', color: '#2563eb', textDecoration: 'none' }}>◀ 管理画面へ戻る</Link>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: '#1e293b', marginTop: '8px' }}>⛓️ 縛りルール管理</h1>
        <p style={{ fontSize: '0.8125rem', color: '#64748b', marginTop: '4px', lineHeight: 1.7 }}>
          ここで登録したルールは全大会共通で使えます。抽選で出したいルールは、<Link href="/tournament/admin/wheel-lists" style={{ color: '#2563eb' }}>「ルーレットのリスト」</Link>に入れてください。
          <br />
          「選ばれた種族の…」のように別の抽選で中身が決まる縛りは、「続けて抽選する」にチェックを入れてください。続けて回すルーレットも「ルーレットのリスト」で作れます。「🃏 全カード」を選ぶと、遊戯王の全カードから、決めた枚数を1枚ずつ引きます。
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <Message text={error} kind="error" />
        <Message text={notice} kind="success" />

        <Card>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b', marginBottom: '12px' }}>
            ＋ ルールを追加 <span style={{ fontSize: '0.8125rem', fontWeight: 500, color: active.length >= MAX_RULES ? '#dc2626' : '#64748b' }}>({active.length}/{MAX_RULES})</span>
          </h2>
          {active.length >= MAX_RULES ? (
            <Message text={`ルールは${MAX_RULES}個までです。追加するには不要なルールを削除してください`} kind="info" />
          ) : (
            <RuleForm
              submitLabel="追加"
              onSubmit={(name, description) =>
                run(() => adminFetch('/api/roulette/rules', { method: 'POST', body: JSON.stringify({ name, description }) }), `「${name.trim()}」を追加しました`)
              }
            />
          )}
        </Card>

        <Card>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' }}>
            <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>登録済みのルール</h2>
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="🔍 検索" style={{ ...inputStyle, width: 'auto', minWidth: '180px', flex: '0 1 240px' }} />
          </div>

          {rules === null ? (
            <p style={{ color: '#94a3b8', fontSize: '0.875rem' }}>読み込み中...</p>
          ) : active.length === 0 ? (
            <p style={{ color: '#94a3b8', fontSize: '0.875rem' }}>まだルールが登録されていません。</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {filter(active).map(rule => (
                <li key={rule.id} style={{ border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px' }}>
                  {editingId === rule.id ? (
                    <RuleForm
                      initial={{ name: rule.name, description: rule.description }}
                      submitLabel="保存"
                      onCancel={() => setEditingId(null)}
                      onSubmit={async (name, description) => {
                        await run(
                          () => adminFetch('/api/roulette/rules', { method: 'PUT', body: JSON.stringify({ id: rule.id, name, description }) }),
                          `「${name.trim()}」を保存しました`
                        );
                        setEditingId(null);
                      }}
                    />
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, color: '#1e293b', overflowWrap: 'anywhere' }}>{rule.name}</div>
                        {rule.description && (
                          <div style={{ fontSize: '0.8125rem', color: '#475569', marginTop: '4px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.6 }}>{rule.description}</div>
                        )}
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginTop: '8px', fontSize: '0.75rem', color: '#64748b' }}>
                          登録者
                          <select
                            value={members.find(m => m.id === rule.memberId)?.id ?? (rule.proposedBy ? 'unknown' : '')}
                            onChange={e => {
                              const memberId = e.target.value;
                              const label = members.find(m => m.id === memberId)?.name ?? 'なし';
                              run(
                                () => adminFetch('/api/roulette/rules/submitter', { method: 'POST', body: JSON.stringify({ ruleId: rule.id, memberId }) }),
                                `「${rule.name}」の登録者を${label}にしました`
                              ).catch(() => {});
                            }}
                            style={{ minHeight: '32px', padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8125rem', background: '#fff', color: '#1e293b' }}
                          >
                            <option value="">なし</option>
                            {rule.proposedBy && !members.some(m => m.id === rule.memberId) && (
                              <option value="unknown" disabled>{rule.proposedBy}(メンバーにいません)</option>
                            )}
                            {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                          </select>
                        </label>
                        <FollowUpField
                          rule={rule}
                          lists={lists}
                          onChange={(followUp, text) =>
                            run(() => adminFetch('/api/roulette/rules', { method: 'PUT', body: JSON.stringify({ id: rule.id, followUp }) }), `「${rule.name}」: ${text}`).catch(() => {})
                          }
                        />
                      </div>
                      <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                        <Button variant="outline" onClick={() => setEditingId(rule.id)} style={{ padding: '6px 10px' }}>✏️</Button>
                        <Button
                          variant="outline"
                          style={{ padding: '6px 10px', color: '#dc2626' }}
                          onClick={() => {
                            if (!confirm(`「${rule.name}」を削除しますか？\n(これまでの抽選結果の表示は残ります)`)) return;
                            run(() => adminFetch(`/api/roulette/rules?id=${encodeURIComponent(rule.id)}`, { method: 'DELETE' }), `「${rule.name}」を削除しました`).catch(() => {});
                          }}
                        >
                          🗑️
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {archived.length > 0 && (
          <Card>
            <button
              type="button"
              onClick={() => setShowArchived(v => !v)}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '0.9375rem', fontWeight: 700, color: '#64748b' }}
            >
              {showArchived ? '▼' : '▶'} 削除したルール({archived.length})
            </button>
            {showArchived && (
              <ul style={{ listStyle: 'none', padding: 0, margin: '12px 0 0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {filter(archived).map(rule => (
                  <li key={rule.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '8px 12px', borderRadius: '8px', background: '#f8fafc' }}>
                    <span style={{ color: '#64748b', overflowWrap: 'anywhere' }}>{rule.name}</span>
                    <Button
                      variant="outline"
                      style={{ padding: '6px 10px' }}
                      onClick={() => run(() => adminFetch('/api/roulette/rules', { method: 'PUT', body: JSON.stringify({ id: rule.id, archived: false }) }), `「${rule.name}」を元に戻しました`).catch(() => {})}
                    >
                      元に戻す
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        <Card>
          <Link href="/tournament/admin/members" style={{ fontSize: '0.9375rem', fontWeight: 700, color: '#2563eb' }}>👥 メンバーの登録・アイコン・Discord の設定 ▶</Link>
        </Card>
      </div>
    </main>
  );
}
