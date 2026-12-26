// ルーレットの保存先(サーバー専用)
import { kv } from '@/lib/kv';
import { getRules } from '@/lib/roulette/store';
import { withCurrentRules } from './rule-list';
import type { WheelList, WheelState } from './types';

const LISTS_KEY = 'wheel:lists';
const stateKey = (tournamentId: string) => `tournament:${tournamentId}:wheel`;

export const WHEEL_LISTS_LOCK = 'wheel:lists';
export const WHEEL_LOCK = (tournamentId: string) => `wheel:${tournamentId}`;

/** 保存してあるままのリスト。書き換えるときだけ使い、回す・見せるときは getCurrentLists を使う */
export async function getWheelLists(): Promise<WheelList[]> {
  return (await kv.get<WheelList[]>(LISTS_KEY)) ?? [];
}

/** 縛りルールの今の内容を反映したリスト */
export async function getCurrentLists(): Promise<WheelList[]> {
  const [lists, rules] = await Promise.all([getWheelLists(), getRules()]);
  return lists.map(l => withCurrentRules(l, rules));
}

export async function saveWheelLists(lists: WheelList[]): Promise<void> {
  await kv.set(LISTS_KEY, lists);
}

export function emptyWheel(tournamentId: string): WheelState {
  return {
    tournamentId,
    avoidCrossDuplicate: true,
    selection: { updatedAt: 0 },
    picks: [],
    version: 0,
    updatedAt: new Date().toISOString(),
  };
}

export async function getWheel(tournamentId: string): Promise<WheelState> {
  return (await kv.get<WheelState>(stateKey(tournamentId))) ?? emptyWheel(tournamentId);
}

export async function saveWheel(state: WheelState): Promise<WheelState> {
  const next = { ...state, version: state.version + 1, updatedAt: new Date().toISOString() };
  await kv.set(stateKey(state.tournamentId), next);
  return next;
}
