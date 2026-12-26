// 1つの回の結果(Draw)の計算(サーバー・画面の両方で使う)
import type { Assignment, Draw } from './types';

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

/** 縛りが1つも残っていない回を取り除く */
export const withoutEmptyDraws = (draws: Draw[]) => draws.filter(d => d.assignments.length > 0 || (d.common?.length ?? 0) > 0);

const isSpun = (ruleId: string) => ruleId.startsWith('wheel:');

/** ルーレットを回して付いた縛りの数(手動で追加したものは数えない) */
export const spunCount = (a: Assignment | undefined) => a?.ruleIds.filter(isSpun).length ?? 0;

/**
 * すでに付いている縛りの名前と ID。ルーレットで同じ縛りに止まらないようにするために使う。
 * 本人の分はすべて、avoidCross ならほかの人に手動で追加した分も含む(回して付いた分は、ルーレットの記録で管理している)
 */
export function heldRules(draw: Draw | undefined, playerId: string | undefined, avoidCross: boolean): Set<string> {
  return new Set((draw?.assignments ?? []).flatMap(a =>
    a.ruleIds.filter(id => a.playerId === playerId || (avoidCross && !isSpun(id))).flatMap(id => [id, draw!.ruleSnapshots[id]?.name.trim() ?? ''])
  ));
}

/** 通知した内容の控え。結果が変わったかどうかを見分けるために使う */
export const noticeSignature = (a: Assignment) => a.ruleIds.map(id => `${id}=${(a.followUps?.[id] ?? []).map(r => r.spinId).join('+')}`).join(',');
