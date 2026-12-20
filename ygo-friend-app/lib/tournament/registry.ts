// ルーレット(縛りルール抽選)を紐付ける大会の一覧。
// 大会を追加するときは、ここに1行足すとルーレットの API・管理画面がその大会で使えるようになる。

export interface RouletteTournament {
  /** 大会ID(URL と KV キーに使う) */
  id: string;
  /** 管理画面などに出す名前 */
  label: string;
  /** Season を保存している KV キー */
  seasonKey: string;
  /** 公開ページのパス(保存後に再描画する) */
  archivePath: string;
}

export const ROULETTE_TOURNAMENTS: RouletteTournament[] = [
  {
    id: '202701',
    label: '次回大会(仮)',
    seasonKey: 'tournament:season:202701',
    archivePath: '/tournamentlist/archive/202701',
  },
];

export function findRouletteTournament(id: string): RouletteTournament | undefined {
  return ROULETTE_TOURNAMENTS.find(t => t.id === id);
}
