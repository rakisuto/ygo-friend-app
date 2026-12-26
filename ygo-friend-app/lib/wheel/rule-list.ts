// 縛りルールのリスト。登録中の縛りルールをいつもそのまま使う(サーバー・画面の両方で使う)
import type { RestrictionRule } from '@/lib/roulette/types';
import { WHEEL_MAX_ITEMS } from './logic';
import type { WheelList } from './types';

export const RULE_LIST_NAME = '縛りルール';

/** 縛りルールに合わせるリストか。印を付ける前に作ったリストは、名前で見分ける */
export const isRuleList = (list: Pick<WheelList, 'name' | 'syncRules'>) => list.syncRules ?? list.name.trim() === RULE_LIST_NAME;

/** 縛りルールに合わせるリストの項目を、いま登録されている縛りルールにする。リスト側で決めた色だけは残す */
export function withCurrentRules(list: WheelList, rules: RestrictionRule[]): WheelList {
  if (!isRuleList(list)) return list;
  const items = rules.filter(r => !r.archived).slice(0, WHEEL_MAX_ITEMS).map(r => {
    const saved = list.items.find(i => i.ruleId === r.id) ?? list.items.find(i => !i.ruleId && i.title.trim() === r.name.trim());
    // ID はルールごとに決めておく(名前を変えても、選ばれた項目の記録とずれないように)
    return { id: `rule-${r.id}`, title: r.name, description: r.description, ruleId: r.id, textColor: saved?.textColor, bgColor: saved?.bgColor };
  });
  return { ...list, syncRules: true, items };
}
