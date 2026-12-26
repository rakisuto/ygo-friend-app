// 続けて回すルーレットの最初のリスト(lib/roulette/seed.ts で1回だけ登録する。登録後は管理画面で自由に編集できる)

const typeUrl = (slug: string) => `カード一覧: https://oldyugiohblog.com/blog-entry-list-type-${slug}.html`;
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const TYPES: [string, string][] = [
  ['悪魔族', 'fiend'], ['アンデット族', 'zombie'], ['雷族', 'thunder'], ['海竜族', 'sea-serpent'], ['岩石族', 'rock'],
  ['機械族', 'machine'], ['恐竜族', 'dinosaur'], ['獣族', 'beast'], ['幻想魔族', 'illusion'], ['幻竜族', 'wyrm'],
  ['昆虫族', 'insect'], ['サイキック族', 'psychic'], ['サイバース族', 'cyberse'], ['魚族', 'fish'], ['獣戦士族', 'beast-warrior'],
  ['植物族', 'plant'], ['戦士族', 'warrior'], ['鳥獣族', 'winged-beast'], ['天使族', 'fairy'], ['ドラゴン族', 'dragon'],
  ['爬虫類族', 'reptile'], ['炎族', 'pyro'], ['魔法使い族', 'spellcaster'], ['水族', 'aqua'],
];

/** ruleName は、最初に紐付ける縛りルールの名前(なければ紐付けない) */
export const PRESET_LISTS: { id: string; name: string; ruleName?: string; items: { title: string; description: string }[] }[] = [
  { id: 'preset-type', name: '種族', ruleName: 'モンスターマニア', items: TYPES.map(([title, slug]) => ({ title, description: typeUrl(slug) })) },
  { id: 'preset-level', name: 'レベル', ruleName: 'レベルマニア', items: range(1, 10).map(n => ({ title: `レベル${n}`, description: '' })) },
  { id: 'preset-ex', name: 'EXデッキのカテゴリ', ruleName: 'EX縛り', items: ['融合', 'シンクロ', 'エクシーズ', 'リンク'].map(title => ({ title, description: '' })) },
  { id: 'preset-deck-size', name: 'デッキ枚数', ruleName: 'デッキ枚数ランダム', items: range(40, 60).map(n => ({ title: `${n}枚`, description: '' })) },
  { id: 'preset-ex-size', name: 'EX枚数', items: range(5, 15).map(n => ({ title: `${n}枚`, description: '' })) },
];
