import type { Draw } from './types';

/** 1つの回の結果の入れ物。回ごとに1つだけ作り、そこに縛りを足していく */
export function newSessionDraw(session: { id: string; label: string }): Draw {
  const now = new Date().toISOString();
  return {
    id: `wheel-${session.id}-${Date.now()}`,
    label: `${session.label} ルーレット`,
    sessionId: session.id,
    source: 'wheel',
    assignments: [],
    ruleSnapshots: {},
    createdAt: now,
    updatedAt: now,
  };
}
