// ルーレットの計算(サーバー・画面の両方で使う)
import { RULE_DESCRIPTION_MAX, RULE_NAME_MAX } from '@/lib/roulette/draw';
import type { WheelItem, WheelPick, WheelSpin } from './types';

/** 縛りルールの抽選の中で、ルーレットの結果を入れる項目の ID */
export const wheelRuleKey = (spin: Pick<WheelSpin, 'listId' | 'resultItemId'>) => `wheel:${spin.listId}:${spin.resultItemId}`;

export const WHEEL_MAX_ITEMS = 100;
export const WHEEL_MIN_ITEMS = 2;
export const WHEEL_MAX_LISTS = 50;
export const WHEEL_LIST_NAME_MAX = 30;
export const WHEEL_ITEM_TITLE_MAX = RULE_NAME_MAX;
export const WHEEL_ITEM_DESCRIPTION_MAX = RULE_DESCRIPTION_MAX;
export const WHEEL_SPIN_MS = 6500;
/** 全カードのルーレットで、1回ごとに盤面に並べる枚数 */
export const CARD_WHEEL_SIZE = 12;

const HEX = /^#[0-9a-fA-F]{6}$/;

/** 自動で割り当てる背景色 */
export const AUTO_PALETTE = [
  '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#22c55e', '#14b8a6',
  '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899',
];

/** 背景色に対して読みやすい文字色(白か濃い紺) */
export function readableTextColor(bg: string): string {
  const n = parseInt(bg.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? '#1e293b' : '#ffffff';
}

/** 全項目に色を割り当てる(隣どうし、最後と最初が同じ色にならないように) */
export function autoColors(items: WheelItem[]): WheelItem[] {
  const n = items.length;
  return items.map((item, i) => {
    let idx = i % AUTO_PALETTE.length;
    if (n > 1 && i === n - 1 && idx === 0) idx = 1 % AUTO_PALETTE.length;
    const bg = AUTO_PALETTE[idx];
    return { ...item, bgColor: bg, textColor: readableTextColor(bg) };
  });
}

/** 盤面に出す項目(タイトルが空の行は除く) */
export function boardItems(items: WheelItem[]): WheelItem[] {
  return items.filter(i => i.title.trim());
}

/** 盤面の既定の色 */
export function segmentColors(item: WheelItem, index: number): { bg: string; text: string } {
  return {
    bg: item.bgColor ?? (index % 2 === 0 ? '#ffffff' : '#e2e8f0'),
    text: item.textColor ?? '#1e293b',
  };
}

/** このメンバーに対して止まらないようにする項目 */
export function excludedFor(
  listId: string,
  items: WheelItem[],
  picks: WheelPick[],
  playerId: string | undefined,
  avoidCrossDuplicate: boolean
): string[] {
  const ids = new Set(items.map(i => i.id));
  const out = new Set<string>();
  for (const p of picks) {
    if (p.listId !== listId || !ids.has(p.itemId)) continue;
    if (avoidCrossDuplicate || (playerId && p.playerId === playerId)) out.add(p.itemId);
  }
  return Array.from(out);
}

/** 止まる角度(盤面の回転角。0 は1番目の項目の始まりが真上) */
export function landingAngle(itemCount: number, index: number, offset: number): number {
  const seg = 360 / itemCount;
  return -(index + offset) * seg;
}

function sanitizeColor(v: unknown): string | undefined {
  return typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : undefined;
}

/** リストの検査と整形。問題があればエラーメッセージを返す */
export function validateList(name: unknown, items: unknown): { ok: true; name: string; items: WheelItem[] } | { ok: false; error: string } {
  if (typeof name !== 'string' || !name.trim()) return { ok: false, error: 'リスト名を入力してください' };
  if (name.trim().length > WHEEL_LIST_NAME_MAX) return { ok: false, error: `リスト名は${WHEEL_LIST_NAME_MAX}文字以内にしてください` };
  if (!Array.isArray(items)) return { ok: false, error: '項目の形式が正しくありません' };
  if (items.length > WHEEL_MAX_ITEMS) return { ok: false, error: `項目は${WHEEL_MAX_ITEMS}個までです` };
  const seen = new Set<string>();
  const out: WheelItem[] = [];
  for (const [i, raw] of items.entries()) {
    const it = raw as Partial<WheelItem>;
    if (typeof it?.id !== 'string' || !it.id || seen.has(it.id)) return { ok: false, error: `${i + 1}行目の項目の形式が正しくありません` };
    seen.add(it.id);
    const title = typeof it.title === 'string' ? it.title : '';
    const description = typeof it.description === 'string' ? it.description : '';
    if (title.trim().length > WHEEL_ITEM_TITLE_MAX) return { ok: false, error: `${i + 1}行目: タイトルは${WHEEL_ITEM_TITLE_MAX}文字以内にしてください` };
    if (description.length > WHEEL_ITEM_DESCRIPTION_MAX) return { ok: false, error: `${i + 1}行目: 詳細は${WHEEL_ITEM_DESCRIPTION_MAX}文字以内にしてください` };
    out.push({ id: it.id, title, description, ruleId: typeof it.ruleId === 'string' && it.ruleId ? it.ruleId.slice(0, 100) : undefined, textColor: sanitizeColor(it.textColor), bgColor: sanitizeColor(it.bgColor) });
  }
  return { ok: true, name: name.trim(), items: out };
}
