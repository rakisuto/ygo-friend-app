'use client';

import { useEffect, useState } from 'react';
import { MAX_CARDS_PER_RULE } from '@/lib/cards/types';
import { RULE_DESCRIPTION_MAX, RULE_NAME_MAX } from '@/lib/roulette/draw';
import type { RestrictionRule } from '@/lib/roulette/types';
import { adminFetch, Button, inputStyle } from '@/app/tournament/admin/_components/admin-ui';

const FREE = 'free';
const ALL = 'all';

/** 縛りを手動で追加する欄。登録済みの縛りルールから選ぶか、その場で入力する */
export default function AddRestriction({ sessionId, label, players, disabled, onAdd }: {
  sessionId: string;
  /** 回の名前(読み上げ用) */
  label: string;
  players: { id: string; name: string }[];
  disabled: boolean;
  /** 追加する。できたら true */
  onAdd: (body: Record<string, unknown>, notice: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [rules, setRules] = useState<RestrictionRule[]>([]);
  const [target, setTarget] = useState(ALL);
  const [ruleId, setRuleId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [cards, setCards] = useState(0);

  useEffect(() => {
    if (open) adminFetch<RestrictionRule[]>('/api/roulette/rules').then(r => setRules(r.filter(x => !x.archived))).catch(() => {});
  }, [open]);

  if (!open) {
    return <Button variant="outline" disabled={disabled} onClick={() => setOpen(true)} style={{ width: '100%', margin: '4px 0 12px' }}>＋ 縛りを追加</Button>;
  }

  const free = ruleId === FREE;
  const rule = rules.find(r => r.id === ruleId);
  const add = async () => {
    const playerIds = target === ALL ? players.map(p => p.id) : [target];
    const who = target === ALL ? '全員' : `${players.find(p => p.id === target)?.name}さん`;
    const ok = await onAdd({ sessionId, playerIds, ...(free ? { name, description, cards } : { ruleId }) }, `${who}に「${free ? name.trim() : rule?.name}」を追加しました`);
    if (!ok) return;
    setRuleId('');
    setName('');
    setDescription('');
    setCards(0);
    setOpen(false);
  };

  return (
    <div role="group" aria-label={`${label}に縛りを追加`} style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', margin: '4px 0 12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #cbd5e1' }}>
      <select aria-label="追加するメンバー" value={target} onChange={e => setTarget(e.target.value)} style={inputStyle}>
        <option value={ALL}>全員に追加</option>
        {players.map(p => <option key={p.id} value={p.id}>{p.name}さんに追加</option>)}
      </select>
      <select aria-label="追加する縛り" value={ruleId} onChange={e => setRuleId(e.target.value)} style={inputStyle}>
        <option value="">縛りを選んでください</option>
        <option value={FREE}>✏️ その場で入力する</option>
        <optgroup label="登録済みの縛りルール">
          {rules.map(r => <option key={r.id} value={r.id}>{r.name}{r.followUp ? ' 🎯' : ''}</option>)}
        </optgroup>
      </select>
      {free && (
        <>
          <input aria-label="縛りの名前" placeholder="縛りの名前(例: カード縛り)" value={name} maxLength={RULE_NAME_MAX} onChange={e => setName(e.target.value)} style={inputStyle} />
          <textarea aria-label="縛りの内容" placeholder="内容・説明(任意)" value={description} maxLength={RULE_DESCRIPTION_MAX} rows={2} onChange={e => setDescription(e.target.value)} style={{ ...inputStyle, resize: 'vertical' }} />
          <select aria-label="全カードから引く枚数" value={cards} onChange={e => setCards(Number(e.target.value))} style={inputStyle}>
            <option value={0}>🃏 カードは引かない</option>
            {Array.from({ length: MAX_CARDS_PER_RULE }, (_, i) => i + 1).map(n => <option key={n} value={n}>🃏 続けて全カードから1人{n}枚引く</option>)}
          </select>
        </>
      )}
      {(rule?.followUp || (free && cards > 0)) && <p style={{ fontSize: '0.8125rem', color: '#b45309' }}>🎯 追加したあと、上のボタンで続けて抽選します。</p>}
      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
        <Button variant="ghost" onClick={() => setOpen(false)}>やめる</Button>
        <Button disabled={disabled || (free ? !name.trim() : !rule)} onClick={add}>追加する</Button>
      </div>
    </div>
  );
}
