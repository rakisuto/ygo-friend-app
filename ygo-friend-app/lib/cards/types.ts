// 遊戯王の全カードから引くときの型(サーバー・画面の両方で使う)

/** カードを見分ける情報。cid は公式カードデータベースのカード番号 */
export interface CardRef {
  cid: number;
  imageUrl?: string;
}

export interface YgoCardInfo extends CardRef {
  name: string;
  text: string;
}

/** ルーレットで「全カード」を選んだときのリストの ID(保存したリストではなく、回すたびにカードを選ぶ) */
export const CARD_LIST_ID = 'cards:all';
export const CARD_LIST_NAME = '🃏 全カード';

/** 1つの縛りで、1人が続けて引ける枚数の上限 */
export const MAX_CARDS_PER_RULE = 5;

export const cardPageUrl = (cid: number) =>
  `https://www.db.yugioh-card.com/yugiohdb/card_search.action?ope=2&cid=${cid}&request_locale=ja`;
