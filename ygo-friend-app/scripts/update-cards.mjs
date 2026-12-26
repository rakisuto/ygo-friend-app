// 全カードの一覧(data/cards.json)を作り直す。新しいカードが出たら実行してコミットする。
//   node scripts/update-cards.mjs
// カード名は公式カードデータベース、予備の画像・テキストを読むための番号は YGOPRODeck から取る。
// テキストと画像は入れない(引いたときに公式サイトから読み込む)。
import { writeFile } from 'node:fs/promises';

const PAGE_SIZE = 100;
const WORKERS = 3;
const pageUrl = page =>
  `https://www.db.yugioh-card.com/yugiohdb/card_search.action?ope=1&sess=1&rp=${PAGE_SIZE}&page=${page}&mode=1&request_locale=ja`;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
const decode = s =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&(amp|lt|gt|quot|nbsp);/g, (_, n) => ENTITIES[n]).trim();

async function get(url) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      if (i >= 3) throw new Error(`${url}: ${e.message}`);
      await new Promise(r => setTimeout(r, 2000 * (i + 1)));
    }
  }
}

function parsePage(html) {
  return html.split('class="t_row').slice(1).map(row => {
    const name = row.match(/<span class="card_name">([\s\S]*?)<\/span>/)?.[1];
    const cid = row.match(/class="cid" value="(\d+)"/)?.[1];
    if (!name || !cid) throw new Error('公式サイトのページの形が変わっているため、読み取れませんでした');
    return [Number(cid), decode(name)];
  });
}

const deck = JSON.parse(await get('https://db.ygoprodeck.com/api/v7/cardinfo.php?misc=yes')).data;
const imageIds = new Map(deck.flatMap(c => (c.misc_info?.[0]?.konami_id ? [[c.misc_info[0].konami_id, c.card_images[0].id]] : [])));

const first = await get(pageUrl(1));
const total = Number(first.match(/検索結果\s*([\d,]+)件/)?.[1].replace(/,/g, ''));
if (!total) throw new Error('公式サイトの件数を読み取れませんでした');
const names = new Map(parsePage(first));
let next = 2;
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (next <= Math.ceil(total / PAGE_SIZE)) {
    for (const [cid, name] of parsePage(await get(pageUrl(next++)))) names.set(cid, name);
  }
}));
if (names.size !== total) throw new Error(`件数が合いません(公式 ${total} 件、取得 ${names.size} 件)。もう一度実行してください`);

// 1枚につき [cid, カード名, YGOPRODeck の番号]。YGOPRODeck にないカードは番号なし
const cards = [...names].sort((a, b) => a[0] - b[0]).map(([cid, name]) => (imageIds.has(cid) ? [cid, name, imageIds.get(cid)] : [cid, name]));
await writeFile(new URL('../data/cards.json', import.meta.url), `[\n${cards.map(c => JSON.stringify(c)).join(',\n')}\n]\n`);
console.log(`${cards.length}枚を保存しました(YGOPRODeck の番号なし ${cards.filter(c => c.length < 3).length}枚)`);
