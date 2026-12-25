import Link from 'next/link';
import { getTournamentName } from '@/lib/roulette/store';
import { ROULETTE_TOURNAMENTS } from '@/lib/tournament/registry';

// 大会名の変更がすぐに出るように、開くたびに読み込む
export const dynamic = 'force-dynamic';

const PAST_TOURNAMENTS = [
  { id: '202605', label: '2026年5月大会' },
  { id: '202607', label: '2026年7月大会' },
  { id: '202611', label: '2026年11月大会' },
];

export default async function AdminIndexPage() {
  const next = await Promise.all(ROULETTE_TOURNAMENTS.map(async t => ({ id: t.id, label: await getTournamentName(t) })));
  const tournaments = [...PAST_TOURNAMENTS, ...next];
  return (
    <main style={{ maxWidth: '600px', margin: '0 auto', padding: '2rem 1.5rem' }}>
      <h1 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: '#1e293b', marginBottom: '24px' }}>
        🔧 管理画面
      </h1>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0', border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 1px 6px rgba(0,0,0,0.07)' }}>
        {tournaments.map((t, i) => (
          <div
            key={t.id}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              gap: '12px', padding: '18px 20px', background: '#fff',
              borderTop: i > 0 ? '1px solid #f1f5f9' : 'none',
            }}
          >
            <span style={{ fontSize: '1rem', fontWeight: 600, color: '#1e293b', minWidth: 0, overflowWrap: 'anywhere' }}>{t.label}</span>
            <Link
              href={`/tournament/admin/${t.id}`}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0,
                background: '#2563eb', color: '#fff', fontWeight: 600,
                fontSize: '0.875rem', padding: '8px 18px', borderRadius: '8px',
                textDecoration: 'none',
              }}
            >
              設定へ ▶
            </Link>
          </div>
        ))}
      </div>

      <h2 style={{ fontSize: '1.125rem', fontWeight: 'bold', color: '#1e293b', margin: '32px 0 12px' }}>
        👥 メンバー(全大会共通)
      </h2>
      <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 1px 6px rgba(0,0,0,0.07)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '18px 20px', background: '#fff' }}>
          <div>
            <div style={{ fontSize: '1rem', fontWeight: 600, color: '#1e293b' }}>メンバー設定</div>
            <div style={{ fontSize: '0.8125rem', color: '#64748b', marginTop: '2px' }}>名前・アイコン・Discord のメンションを登録します</div>
          </div>
          <Link
            href="/tournament/admin/members"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0,
              background: '#2563eb', color: '#fff', fontWeight: 600,
              fontSize: '0.875rem', padding: '8px 18px', borderRadius: '8px',
              textDecoration: 'none',
            }}
          >
            設定へ ▶
          </Link>
        </div>
      </div>

      <h2 style={{ fontSize: '1.125rem', fontWeight: 'bold', color: '#1e293b', margin: '32px 0 12px' }}>
        🎰 縛りルール
      </h2>
      <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 1px 6px rgba(0,0,0,0.07)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '18px 20px', background: '#fff' }}>
          <div>
            <div style={{ fontSize: '1rem', fontWeight: 600, color: '#1e293b' }}>縛りルール管理</div>
            <div style={{ fontSize: '0.8125rem', color: '#64748b', marginTop: '2px' }}>ルールの整理(編集・削除)と、続けて行う抽選の設定をします</div>
          </div>
          <Link
            href="/tournament/admin/restrictions"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0,
              background: '#2563eb', color: '#fff', fontWeight: 600,
              fontSize: '0.875rem', padding: '8px 18px', borderRadius: '8px',
              textDecoration: 'none',
            }}
          >
            管理へ ▶
          </Link>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '18px 20px', background: '#fff', borderTop: '1px solid #e2e8f0' }}>
          <div>
            <div style={{ fontSize: '1rem', fontWeight: 600, color: '#1e293b' }}>🎡 ルーレットのリスト</div>
            <div style={{ fontSize: '0.8125rem', color: '#64748b', marginTop: '2px' }}>ルーレットに出す項目のリストを作成・編集します</div>
          </div>
          <Link
            href="/tournament/admin/wheel-lists"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0,
              background: '#2563eb', color: '#fff', fontWeight: 600,
              fontSize: '0.875rem', padding: '8px 18px', borderRadius: '8px',
              textDecoration: 'none',
            }}
          >
            編集へ ▶
          </Link>
        </div>
      </div>
    </main>
  );
}
