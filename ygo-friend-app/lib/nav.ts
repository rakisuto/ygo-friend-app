/** TOP ページとハンバーガーメニューに出すリンク(両方ともこの一覧から作る) */
export const NAV_LINKS: { href: string; label: string; external?: boolean }[] = [
  { href: '/tournamentlist', label: '📋 大会一覧' },
  { href: '/draft', label: '🃏 ドラフト' },
  { href: '/rules/submit', label: '📝 ルール提出' },
  { href: '/wheel/202701', label: '🎡 ルーレット' },
  { href: '/cards', label: '🃏 ランダムカード' },
  { href: '/tournament/admin', label: '⚙️ 管理者画面' },
  { href: 'https://www.masterduelmeta.com/', label: '🔗 MasterDuelMeta', external: true },
];
