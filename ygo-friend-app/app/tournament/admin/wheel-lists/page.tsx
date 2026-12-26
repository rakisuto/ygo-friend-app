'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { v4 as uuidv4 } from 'uuid';
import type { RestrictionRule } from '@/lib/roulette/types';
import { ruleOfItem } from '@/lib/roulette/followup';
import { CARD_LIST_ID, CARD_LIST_NAME } from '@/lib/cards/types';
import type { WheelItem, WheelList } from '@/lib/wheel/types';
import {
  autoColors, boardItems, readableTextColor, WHEEL_ITEM_DESCRIPTION_MAX, WHEEL_ITEM_TITLE_MAX, WHEEL_LIST_NAME_MAX, WHEEL_MAX_ITEMS, WHEEL_MIN_ITEMS,
} from '@/lib/wheel/logic';
import { isRuleList, RULE_LIST_NAME } from '@/lib/wheel/rule-list';
import { ROULETTE_TOURNAMENTS } from '@/lib/tournament/registry';
import WheelSvg from '@/app/wheel/_components/WheelSvg';
import { Button, Card, inputStyle, Message, adminFetch } from '../_components/admin-ui';

const AUTOSAVE_DELAY_MS = 800;
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

function ColorPicker({ label, value, onChange }: { label: string; value?: string; onChange: (v: string | undefined) => void }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem', color: '#64748b' }}>
      {label}
      <input
        type="color"
        value={value ?? '#ffffff'}
        onChange={e => onChange(e.target.value)}
        aria-label={`${label}を選ぶ`}
        style={{ width: '32px', height: '28px', padding: 0, border: '1px solid #cbd5e1', borderRadius: '6px', background: 'none', cursor: 'pointer', opacity: value ? 1 : 0.5 }}
      />
      {value ? (
        <button type="button" onClick={() => onChange(undefined)} aria-label={`${label}をなしにする`} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px 4px' }}>✕</button>
      ) : (
        <span style={{ color: '#94a3b8' }}>なし</span>
      )}
    </span>
  );
}

/** この項目に当たる縛りルールの選択。名前が違っていても選んで紐付けられる */
function ItemRuleField({ item, rules, lists, onChange }: { item: WheelItem; rules: RestrictionRule[]; lists: WheelList[]; onChange: (ruleId: string | undefined) => void }) {
  const rule = ruleOfItem(rules, item);
  const sameName = ruleOfItem(rules, { title: item.title });
  const listId = rule?.followUp?.listId;
  const listName = listId === CARD_LIST_ID ? CARD_LIST_NAME : lists.find(l => l.id === listId)?.name;
  return (
    <div style={{ marginTop: '6px', fontSize: '0.75rem', color: '#64748b' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <span style={{ flexShrink: 0 }}>⛓️ 縛りルール</span>
        <select
          value={item.ruleId ?? ''}
          onChange={e => onChange(e.target.value || undefined)}
          style={{ flex: 1, minWidth: 0, minHeight: '32px', padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8125rem', fontFamily: 'inherit', background: '#fff', color: item.ruleId || sameName ? '#1e293b' : '#94a3b8' }}
        >
          <option value="">{sameName ? `自動: ${sameName.name}(同じ名前)` : '紐付けなし'}</option>
          {item.ruleId && !rule && <option value={item.ruleId}>(削除されたルール)</option>}
          {rules.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </label>
      {rule?.followUp && (
        <p style={{ fontWeight: 700, color: '#b45309', marginTop: '4px' }}>🎯 止まったら続けて抽選します({listName ? `「${listName}」${listId === CARD_LIST_ID ? `から${rule.followUp.count ?? 1}枚` : 'のリスト'}` : 'リストは回すときに選ぶ'})</p>
      )}
    </div>
  );
}

export default function WheelListsPage() {
  const [lists, setLists] = useState<WheelList[] | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [name, setName] = useState('');
  const [items, setItems] = useState<WheelItem[]>([]);
  const [rules, setRules] = useState<RestrictionRule[]>([]);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<{ id: string; name: string; items: WheelItem[] } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/wheel/lists', { cache: 'no-store' });
    const data = await res.json();
    setLists(Array.isArray(data) ? data : []);
    return Array.isArray(data) ? (data as WheelList[]) : [];
  }, []);

  useEffect(() => {
    load()
      .then(all => {
        // 縛りルール管理から来たときは、そのリストを開いておく
        const target = all.find(l => l.id === new URLSearchParams(window.location.search).get('list'));
        if (!target) return;
        setSelectedId(target.id);
        setName(target.name);
        setItems(target.items);
      })
      .catch(() => setError('リストを読み込めませんでした'));
    fetch('/api/roulette/rules', { cache: 'no-store' }).then(r => r.json()).then(r => setRules(Array.isArray(r) ? r : [])).catch(() => {});
  }, [load]);

  /** 保存待ちの内容を保存する */
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    setSaveState('saving');
    try {
      const saved = await adminFetch<WheelList>('/api/wheel/lists', { method: 'PUT', body: JSON.stringify(p) });
      setLists(prev => prev?.map(l => (l.id === saved.id ? saved : l)) ?? prev);
      setSaveState(pending.current ? 'saving' : 'saved');
      setError('');
    } catch (e) {
      setSaveState('error');
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  /** 編集した内容を、少し待ってから自動で保存する */
  const change = (nextName: string, nextItems: WheelItem[]) => {
    setName(nextName);
    setItems(nextItems);
    if (!selectedId) return;
    pending.current = { id: selectedId, name: nextName, items: nextItems };
    setSaveState('idle');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, AUTOSAVE_DELAY_MS);
  };

  const open = async (id: string) => {
    await flush();
    const list = lists?.find(l => l.id === id);
    setSelectedId(id);
    setName(list?.name ?? '');
    setItems(list?.items ?? []);
    setSaveState('idle');
    setError('');
  };

  const create = async (listName: string, fromItems: Omit<WheelItem, 'id'>[] = [], syncRules = false) => {
    await flush();
    setError('');
    try {
      const created = await adminFetch<WheelList>('/api/wheel/lists', { method: 'POST', body: JSON.stringify({ name: listName, items: fromItems, syncRules }) });
      setLists(prev => [...(prev ?? []), created]);
      setSelectedId(created.id);
      setName(created.name);
      setItems(created.items);
      setNotice(`「${created.name}」を作成しました`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const updateItem = (id: string, patch: Partial<WheelItem>) =>
    change(name, items.map(i => (i.id === id ? { ...i, ...patch } : i)));

  const current = lists?.find(l => l.id === selectedId);
  const activeRules = rules.filter(r => !r.archived);
  /** 項目がいつも縛りルールと同じになるリスト(ここでは色だけ変えられる) */
  const synced = current ? isRuleList(current) : false;
  const linkedRules = activeRules.filter(r => current && r.followUp?.listId === current.id);

  /** このリストを「続けて回すルーレット」として縛りルールに紐付ける・外す */
  const linkRule = async (rule: RestrictionRule, on: boolean) => {
    const before = lists?.find(l => l.id === rule.followUp?.listId);
    if (on && before && !confirm(`「${rule.name}」は「${before.name}」に紐付いています。このリストに変えますか？`)) return;
    setError('');
    try {
      const saved = await adminFetch<RestrictionRule>('/api/roulette/rules', {
        method: 'PUT',
        body: JSON.stringify({ id: rule.id, followUp: on ? { listId: selectedId } : null }),
      });
      setRules(prev => prev.map(r => (r.id === saved.id ? saved : r)));
      setNotice(on ? `「${rule.name}」が選ばれたら、続けてこのリストを回します` : `「${rule.name}」との紐付けを外しました`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const previewItems = boardItems(items);
  const wheelPath = `/wheel/${ROULETTE_TOURNAMENTS[0]?.id ?? ''}`;

  return (
    <main className="page-main" style={{ maxWidth: '760px', fontFamily: '"Meiryo", "メイリオ", "Hiragino Kaku Gothic ProN", "Hiragino Sans", "Noto Sans JP", sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
        <Link href="/tournament/admin" style={{ fontSize: '0.875rem', color: '#2563eb' }}>◀ 管理画面へ戻る</Link>
        <Link href={wheelPath} style={{ fontSize: '0.875rem', color: '#2563eb' }}>🎡 ルーレットへ ▶</Link>
      </div>
      <h1 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: '#1e293b', marginBottom: '4px' }}>📋 ルーレットのリスト</h1>
      <p style={{ fontSize: '0.8125rem', color: '#64748b', marginBottom: '16px', lineHeight: 1.7 }}>
        ルーレットに出す項目のリストです。回すときに、どのリストを使うかを選びます。編集した内容は自動で保存されます。
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <Message text={error} kind="error" />
        <Message text={notice} kind="success" />

        <Card>
          <label htmlFor="list" style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', marginBottom: '6px' }}>編集するリスト</label>
          <select id="list" value={selectedId} onChange={e => open(e.target.value)} style={{ ...inputStyle, fontFamily: 'inherit' }}>
            <option value="">{lists === null ? '読み込み中...' : `選んでください(${lists.length}個)`}</option>
            {lists?.map(l => <option key={l.id} value={l.id}>{l.name}({boardItems(l.items).length}件)</option>)}
          </select>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
            <Button onClick={() => { const n = prompt('新しいリストの名前', ''); if (n?.trim()) create(n.trim()); }}>＋ 新しいリスト</Button>
            <Button
              variant="outline"
              onClick={() => {
                const existing = lists?.find(isRuleList);
                if (existing) { open(existing.id); return; }
                create(RULE_LIST_NAME, [], true);
              }}
            >
              ⛓️ 縛りルールのリスト
            </Button>
          </div>
        </Card>

        {current && (
          <>
            <Card>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <input
                  value={name}
                  maxLength={WHEEL_LIST_NAME_MAX}
                  onChange={e => change(e.target.value, items)}
                  onBlur={flush}
                  aria-label="リスト名"
                  style={{ ...inputStyle, fontWeight: 700, fontSize: '1.0625rem', fontFamily: 'inherit' }}
                />
                <Button
                  variant="outline"
                  style={{ color: '#dc2626', flexShrink: 0 }}
                  onClick={async () => {
                    if (!confirm(`「${current.name}」を削除しますか？\n(これまでのルーレットの結果は残ります)`)) return;
                    clearTimeout(timer.current);
                    pending.current = null;
                    try {
                      await adminFetch(`/api/wheel/lists?id=${encodeURIComponent(current.id)}`, { method: 'DELETE' });
                      setSelectedId('');
                      setNotice(`「${current.name}」を削除しました`);
                      await load();
                    } catch (e) {
                      setError(e instanceof Error ? e.message : String(e));
                    }
                  }}
                >
                  🗑️ 削除
                </Button>
              </div>
              <div style={{ padding: '12px', borderRadius: '8px', background: '#fff7ed', border: '1px solid #fed7aa', marginBottom: '14px' }}>
                <label htmlFor="link-rule" style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#9a3412' }}>🎯 紐付ける縛りルール</label>
                <p style={{ fontSize: '0.75rem', color: '#64748b', margin: '2px 0 8px', lineHeight: 1.6 }}>ここで選んだ縛りが出たら、続けてこのリストを回します。</p>
                {linkedRules.length > 0 && (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
                    {linkedRules.map(r => (
                      <span key={r.id} style={{ display: 'inline-flex', alignItems: 'center', padding: '2px 4px 2px 12px', borderRadius: '999px', background: '#fff', border: '1px solid #fdba74', fontSize: '0.875rem', fontWeight: 700, overflowWrap: 'anywhere' }}>
                        {r.name}
                        <button type="button" aria-label={`${r.name}との紐付けを外す`} onClick={() => linkRule(r, false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', minWidth: '32px', minHeight: '32px' }}>✕</button>
                      </span>
                    ))}
                  </div>
                )}
                <select
                  id="link-rule"
                  value=""
                  onChange={e => { const r = activeRules.find(x => x.id === e.target.value); if (r) linkRule(r, true); }}
                  style={{ ...inputStyle, fontFamily: 'inherit' }}
                >
                  <option value="">＋ 縛りルールを選んで紐付ける</option>
                  {activeRules.filter(r => !linkedRules.includes(r)).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                <span style={{ fontSize: '0.8125rem', color: previewItems.length < WHEEL_MIN_ITEMS ? '#b45309' : '#64748b' }}>
                  項目 {items.length}/{WHEEL_MAX_ITEMS}
                  {previewItems.length < WHEEL_MIN_ITEMS && `(回すには${WHEEL_MIN_ITEMS}件以上必要です)`}
                </span>
                <span style={{ fontSize: '0.75rem', color: saveState === 'error' ? '#dc2626' : '#94a3b8' }}>
                  {saveState === 'saving' && '保存中...'}
                  {saveState === 'saved' && '✓ 保存しました'}
                  {saveState === 'error' && '保存できませんでした'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
                <Button variant="outline" disabled={items.length === 0} onClick={() => change(name, autoColors(items))}>🎨 色を自動で割り当て</Button>
                <Button variant="outline" disabled={items.length === 0} onClick={() => change(name, items.map(i => ({ ...i, bgColor: undefined, textColor: undefined })))}>色をすべてなしにする</Button>
              </div>

              {synced && (
                <p style={{ fontSize: '0.8125rem', color: '#166534', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '10px 12px', marginBottom: '12px', lineHeight: 1.7 }}>
                  ⛓️ 登録中の縛りルールがそのまま入ります。追加・修正・削除は<Link href="/tournament/admin/restrictions" style={{ color: '#2563eb' }}>縛りルール管理</Link>で行うと、自動で反映されます。ここでは色だけ変えられます。
                </p>
              )}
              <ul style={{ padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {items.map((item, i) => (
                  <li key={item.id} style={{ listStyle: 'none', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px 12px', borderLeft: `6px solid ${item.bgColor ?? '#e2e8f0'}` }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '0.75rem', color: '#94a3b8', minWidth: '1.6em' }}>{i + 1}</span>
                      <input
                        value={item.title}
                        maxLength={WHEEL_ITEM_TITLE_MAX}
                        placeholder="タイトル"
                        readOnly={synced}
                        autoFocus={!item.title && i === items.length - 1}
                        onChange={e => updateItem(item.id, { title: e.target.value })}
                        onBlur={flush}
                        style={{
                          ...inputStyle, fontWeight: 700, fontFamily: 'inherit',
                          background: item.bgColor ?? '#fff', color: item.textColor ?? (item.bgColor ? readableTextColor(item.bgColor) : '#1e293b'),
                        }}
                      />
                      {!synced && <button
                        type="button"
                        aria-label="削除"
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => change(name, items.filter(x => x.id !== item.id))}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1rem', color: '#94a3b8', padding: '4px 6px', minWidth: '32px', minHeight: '32px' }}
                      >
                        🗑️
                      </button>}
                    </div>
                    <textarea
                      value={item.description}
                      maxLength={WHEEL_ITEM_DESCRIPTION_MAX}
                      placeholder={synced ? '' : '詳細(任意)'}
                      readOnly={synced}
                      rows={item.description ? Math.min(5, item.description.split('\n').length + 1) : 1}
                      onChange={e => updateItem(item.id, { description: e.target.value })}
                      onBlur={flush}
                      style={{ ...inputStyle, marginTop: '6px', fontSize: '0.875rem', fontFamily: 'inherit', resize: 'vertical', lineHeight: 1.6 }}
                    />
                    {!synced && <ItemRuleField item={item} rules={activeRules} lists={lists ?? []} onChange={ruleId => updateItem(item.id, { ruleId })} />}
                    <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', marginTop: '6px' }}>
                      <ColorPicker label="文字色" value={item.textColor} onChange={v => updateItem(item.id, { textColor: v })} />
                      <ColorPicker
                        label="背景色"
                        value={item.bgColor}
                        onChange={v => updateItem(item.id, { bgColor: v, ...(v && !item.textColor ? { textColor: readableTextColor(v) } : {}) })}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              {!synced && <button
                type="button"
                disabled={items.length >= WHEEL_MAX_ITEMS}
                onClick={() => change(name, [...items, { id: uuidv4(), title: '', description: '' }])}
                style={{
                  width: '100%', marginTop: '12px', minHeight: '44px', borderRadius: '10px', border: '2px dashed #93c5fd', background: '#eff6ff',
                  color: '#1d4ed8', fontWeight: 700, fontSize: '0.9375rem', fontFamily: 'inherit', cursor: items.length >= WHEEL_MAX_ITEMS ? 'not-allowed' : 'pointer',
                  opacity: items.length >= WHEEL_MAX_ITEMS ? 0.5 : 1,
                }}
              >
                {items.length >= WHEEL_MAX_ITEMS ? `項目は${WHEEL_MAX_ITEMS}個までです` : '＋ 項目を追加'}
              </button>}
            </Card>

            <Card>
              <h2 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b', marginBottom: '10px' }}>プレビュー</h2>
              <WheelSvg items={previewItems} excludedIds={[]} rotation={0} transitionMs={0} />
            </Card>
          </>
        )}
      </div>
    </main>
  );
}
