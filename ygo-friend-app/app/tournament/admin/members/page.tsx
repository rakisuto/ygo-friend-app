'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Member } from '@/lib/roulette/types';
import type { DeckImageLibrary } from '@/app/tournament/types';
import PlayerIcon from '@/app/components/PlayerIcon';
import { adminFetch, Button, Card, inputStyle, Message } from '../_components/admin-ui';

const API = '/api/restriction/members';

/** 画像ライブラリから1枚選ぶ */
function IconPicker({ member, library, onPick, onClose }: { member: Member; library: DeckImageLibrary; onPick: (iconId: string | null) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  // 同じ画像が何度も登録されていることがあるので、見た目が同じものは1つにまとめる
  const seen = new Set<string>();
  const shown = library.filter(p => {
    const key = JSON.stringify(p.layers);
    if (p.layers.length === 0 || (seen.has(key) && p.id !== member.iconId)) return false;
    seen.add(key);
    return !q || p.label.toLowerCase().includes(q);
  });
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="icon-title" style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1300, padding: '1rem' }}>
      <Card style={{ maxWidth: '560px', width: '100%', maxHeight: '88vh', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <h2 id="icon-title" style={{ fontSize: '1.0625rem', fontWeight: 700, color: '#1e293b' }}>{member.name}さんのアイコン</h2>
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="🔍 画像の名前で検索" aria-label="画像の名前で検索" style={inputStyle} />
        <div style={{ overflowY: 'auto', minHeight: '120px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: '8px' }}>
          {shown.map(p => (
            <button
              key={p.id}
              type="button"
              aria-pressed={p.id === member.iconId}
              onClick={() => onPick(p.id)}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', padding: '8px 4px', borderRadius: '10px', cursor: 'pointer', fontFamily: 'inherit', background: p.id === member.iconId ? '#eff6ff' : '#fff', border: `2px solid ${p.id === member.iconId ? '#2563eb' : '#e2e8f0'}` }}
            >
              <PlayerIcon name={p.label} layers={p.layers} size={60} />
              <span style={{ fontSize: '0.75rem', color: '#334155', overflowWrap: 'anywhere', lineHeight: 1.3 }}>{p.label}</span>
            </button>
          ))}
          {shown.length === 0 && <p style={{ gridColumn: '1 / -1', fontSize: '0.875rem', color: '#64748b' }}>{library.length === 0 ? '画像ライブラリに画像がありません。' : '見つかりませんでした。'}</p>}
        </div>
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <Button variant="outline" disabled={!member.iconId} onClick={() => onPick(null)}>アイコンなしにする</Button>
          <Button variant="outline" onClick={onClose}>閉じる</Button>
        </div>
      </Card>
    </div>
  );
}

export default function MembersPage() {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [library, setLibrary] = useState<DeckImageLibrary>([]);
  const [newName, setNewName] = useState('');
  const [discordIds, setDiscordIds] = useState<Record<string, string>>({});
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    Promise.all([
      adminFetch<Member[]>(`${API}?all=1`),
      fetch('/api/tournament/202607/deck-image-library', { cache: 'no-store' }).then(r => r.json()),
    ])
      .then(([m, l]) => {
        setMembers(m);
        setLibrary(Array.isArray(l) ? l : []);
      })
      .catch(() => setError('メンバーを読み込めませんでした'));
  }, []);

  const run = async (fn: () => Promise<Member[] | void>, text: string): Promise<boolean> => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const next = await fn();
      if (next) setMembers(next);
      setNotice(text);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const update = (m: Member, patch: Record<string, unknown>, text: string) =>
    run(() => adminFetch<Member[]>(API, { method: 'PUT', body: JSON.stringify({ id: m.id, ...patch }) }), text);
  const add = async () => {
    const name = newName.trim();
    if (name && await run(() => adminFetch<Member[]>(API, { method: 'POST', body: JSON.stringify({ name }) }), `${name}さんを追加しました`)) setNewName('');
  };
  const picking = members?.find(m => m.id === pickingId);

  return (
    <main style={{ maxWidth: '760px', margin: '0 auto', padding: '1.5rem 1rem 4rem' }}>
      <Link href="/tournament/admin" style={{ fontSize: '0.875rem', color: '#2563eb', textDecoration: 'none' }}>◀ 管理画面へ戻る</Link>
      <h1 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: '#1e293b', marginTop: '8px' }}>👥 メンバー設定</h1>
      <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: '4px 0 16px', lineHeight: 1.7 }}>
        全大会共通の設定です。大会のプレイヤー名と<b>同じ名前</b>のメンバーに、アイコンとメンションが使われます。
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div aria-live="polite" style={{ position: 'sticky', top: '60px', zIndex: 10, display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <Message text={error} kind="error" />
          <Message text={notice} kind="success" />
        </div>
        {!members ? <p style={{ color: '#94a3b8' }}>{error ? '' : '読み込み中...'}</p> : members.map(m => {
          const typed = discordIds[m.id] ?? m.discordId ?? '';
          const changed = typed.trim() !== (m.discordId ?? '');
          return (
            <Card key={m.id} style={{ padding: '14px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <PlayerIcon name={m.name} layers={library.find(p => p.id === m.iconId)?.layers} size={56} />
                <span style={{ flex: 1, minWidth: '6em', fontSize: '1.0625rem', fontWeight: 700, color: '#1e293b', overflowWrap: 'anywhere' }}>{m.name}</span>
                <Button variant="outline" disabled={busy} onClick={() => setPickingId(m.id)}>🖼️ アイコン</Button>
                <Button variant="outline" disabled={busy} onClick={() => {
                  const name = prompt('新しい名前', m.name)?.trim();
                  if (name && name !== m.name) update(m, { name }, '名前を変更しました');
                }}>✏️ 名前</Button>
                <Button variant="outline" disabled={busy} style={{ color: '#dc2626' }} onClick={() => {
                  if (confirm(`${m.name}さんをメンバーから外しますか？\n(提出済みのルールはそのまま残ります)`)) {
                    run(() => adminFetch<Member[]>(`${API}?id=${encodeURIComponent(m.id)}`, { method: 'DELETE' }), `${m.name}さんを外しました`);
                  }
                }}>削除</Button>
              </div>
              <label htmlFor={`discord-${m.id}`} style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 700, color: '#374151', margin: '12px 0 4px' }}>Discord のユーザーID(17〜20桁の数字)</label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  id={`discord-${m.id}`}
                  value={typed}
                  onChange={e => setDiscordIds(prev => ({ ...prev, [m.id]: e.target.value }))}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="例: 123456789012345678"
                  style={{ ...inputStyle, flex: '1 1 200px', width: 'auto' }}
                />
                <Button disabled={busy || !changed} onClick={async () => {
                  if (await update(m, { discordId: typed.trim() }, typed.trim() ? `${m.name}さんの Discord を登録しました` : `${m.name}さんの Discord の登録を外しました`)) {
                    setDiscordIds(({ [m.id]: _saved, ...rest }) => rest);
                  }
                }}>保存</Button>
                <Button variant="outline" disabled={busy || changed || !m.discordId} onClick={() => {
                  if (confirm(`Discord に、${m.name}さんへのメンションのテストを投稿しますか？\n(本人に通知が届きます)`)) {
                    run(async () => { await adminFetch(`${API}/test`, { method: 'POST', body: JSON.stringify({ id: m.id }) }); }, 'テストを投稿しました。Discord を確認してください');
                  }
                }}>🔔 テスト</Button>
              </div>
            </Card>
          );
        })}

        {members && (
          <Card>
            <label htmlFor="new-member" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 700, color: '#1e293b', marginBottom: '8px' }}>＋ メンバーを追加</label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input id="new-member" value={newName} onChange={e => setNewName(e.target.value)} maxLength={20} placeholder="名前" style={inputStyle}
                onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add(); }} />
              <Button disabled={busy || !newName.trim()} onClick={add}>追加</Button>
            </div>
          </Card>
        )}

        <Card>
          <h2 style={{ fontSize: '0.9375rem', fontWeight: 700, color: '#1e293b', marginBottom: '6px' }}>Discord のユーザーID の調べ方</h2>
          <ol style={{ paddingLeft: '1.25rem', listStyle: 'decimal', fontSize: '0.875rem', color: '#334155', lineHeight: 1.9 }}>
            <li>Discord の「設定 → 詳細設定」で「開発者モード」をオンにします</li>
            <li>登録したい人のアイコンを右クリック(スマホは長押し、またはプロフィールの「…」)します</li>
            <li>「ユーザーIDをコピー」を選び、上の欄に貼り付けます</li>
          </ol>
          <p style={{ fontSize: '0.8125rem', color: '#64748b', lineHeight: 1.7, marginTop: '6px' }}>表示名やユーザー名では、Discord の仕組み上、通知が届くメンションになりません。</p>
        </Card>
        <Link href="/tournament/admin/202607/deck-images" style={{ fontSize: '0.875rem', color: '#2563eb' }}>🖼️ 画像ライブラリに画像を追加する ▶</Link>
      </div>

      {picking && (
        <IconPicker
          member={picking}
          library={library}
          onClose={() => setPickingId(null)}
          onPick={iconId => { setPickingId(null); update(picking, { iconId }, `${picking.name}さんのアイコンを${iconId ? '変更しました' : '外しました'}`); }}
        />
      )}
    </main>
  );
}
