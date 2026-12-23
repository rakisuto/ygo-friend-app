// ルーレットの保存先(サーバー専用)
import { kv } from '@/lib/kv';
import type { WheelList, WheelState } from './types';

const LISTS_KEY = 'wheel:lists';
const stateKey = (tournamentId: string) => `tournament:${tournamentId}:wheel`;

export const WHEEL_LISTS_LOCK = 'wheel:lists';
export const WHEEL_LOCK = (tournamentId: string) => `wheel:${tournamentId}`;

export async function getWheelLists(): Promise<WheelList[]> {
  return (await kv.get<WheelList[]>(LISTS_KEY)) ?? [];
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
