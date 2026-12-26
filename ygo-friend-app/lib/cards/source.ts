// 全カードの一覧と、カードのテキストの読み込み(サーバー専用)。
// 一覧(data/cards.json)は scripts/update-cards.mjs で作る。テキストと画像は引いたカードの分だけ公式サイトから読む
import { randomInt } from 'crypto';
import cardRows from '@/data/cards.json';
import { RouletteError } from '@/lib/roulette/api';
import { cardPageUrl, type YgoCardInfo } from './types';

/** [cid, カード名, YGOPRODeck のカード番号] */
const CARDS = cardRows as unknown as [number, string, number?][];
const TIMEOUT_MS = 4000;

export const cardCount = () => CARDS.length;

type CardName = Omit<YgoCardInfo, 'text'>;

const toCard = ([cid, name]: (typeof CARDS)[number]): CardName => ({ cid, name });

/** YGOPRODeck のカード番号(公式サイトから読めないときの代わりに使う) */
const deckId = (cid: number) => CARDS.find(c => c[0] === cid)?.[2];

export function fallbackImageUrl(cid: number): string | undefined {
  const id = deckId(cid);
  return id ? `https://images.ygoprodeck.com/images/cards/${id}.jpg` : undefined;
}

/** 全カードから、重ならないように n 枚をランダムに選ぶ。excluded の cid は選ばない */
export function drawCards(n: number, excluded: Set<number> = new Set()): CardName[] {
  const drawn = new Map<number, CardName>();
  while (drawn.size < n) {
    const card = toCard(CARDS[randomInt(CARDS.length)]);
    if (!excluded.has(card.cid)) drawn.set(card.cid, card);
  }
  return Array.from(drawn.values());
}

export function findCard(cid: number): CardName | undefined {
  const row = CARDS.find(c => c[0] === cid);
  return row && toCard(row);
}

/** カードにテキストを付ける。公式サイトから読めなければ、英語のテキストで代用する */
export async function withText(card: CardName): Promise<YgoCardInfo> {
  const text = (await officialText(card.cid)) ?? (await englishText(card.cid));
  if (!text) throw new RouletteError(`「${card.name}」のテキストを読み込めませんでした。もう一度お試しください`, 502);
  return { ...card, text };
}

async function officialPage(cid: number): Promise<string | undefined> {
  try {
    const res = await fetch(cardPageUrl(cid), { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    return res.ok ? await res.text() : undefined;
  } catch {
    return undefined;
  }
}

async function officialText(cid: number): Promise<string | undefined> {
  const html = await officialPage(cid);
  return html && parseOfficialText(html);
}

/** 公式サイトの日本語版の画像(PNG)。画像の URL にはカードごとの鍵(enc)が要るので、カードのページから読み取る */
export async function officialImage(cid: number): Promise<ArrayBuffer | undefined> {
  const path = (await officialPage(cid))?.match(new RegExp(`get_image\\.action\\?type=2&cid=${cid}&ciid=\\d+&enc=[\\w-]+`))?.[0];
  if (!path) return undefined;
  try {
    // 言語を指定しないと、英語版の画像が返ってくる
    const res = await fetch(`https://www.db.yugioh-card.com/yugiohdb/${path}&request_locale=ja`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    const data = res.ok ? await res.arrayBuffer() : undefined;
    // エラーのページが返ってきたときに、画像として出さない
    return data && Buffer.from(data).subarray(1, 4).toString() === 'PNG' ? data : undefined;
  } catch {
    return undefined;
  }
}

/** 公式サイトのカードのページから、テキスト(ペンデュラム効果や注意書きがあればそれも)を取り出す */
export function parseOfficialText(html: string): string | undefined {
  const body = html.split('class="cardname"')[1]?.split('class="CardLanguage')[0] ?? '';
  const texts = Array.from(body.matchAll(/<div class="text_linebreak">([\s\S]*?)<\/div>/g), m => decode(m[1]));
  if (texts.length === 0) return undefined;
  if (!body.includes('class="CardText pen"')) return texts.join('\n\n');
  const [pendulum, ...rest] = texts;
  return `【ペンデュラム効果】\n${pendulum}\n\n【カードテキスト】\n${rest.join('\n\n')}`;
}

function decode(s: string): string {
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(amp|lt|gt|quot|nbsp);/g, (_, n) => entities[n])
    .replace(/<br\s*\/?>/gi, '\n')
    .trim();
}

async function englishText(cid: number): Promise<string | undefined> {
  const id = deckId(cid);
  if (!id) return undefined;
  try {
    const res = await fetch(`https://db.ygoprodeck.com/api/v7/cardinfo.php?id=${id}`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return undefined;
    const desc = (await res.json()).data?.[0]?.desc;
    return desc ? `(日本語のテキストを読み込めなかったため、英語で表示しています)\n${desc}` : undefined;
  } catch {
    return undefined;
  }
}
