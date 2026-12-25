// 続けて行う抽選(「全種族から選ばれた種族の…」のように、別のルーレットの結果で内容が決まる縛り)の計算
import type { Assignment, Draw, FollowUpTask, RestrictionRule, RuleSnapshot } from './types';

/** 抽選した時点のルールの内容を控える */
export function snapshotOf(rule: RestrictionRule): RuleSnapshot {
  return { name: rule.name, description: rule.description, ...(rule.followUp ? { followUp: rule.followUp } : {}) };
}

/** ルーレットの項目に当たる縛りルール。選んで紐付けたものを優先し、なければ同じ名前のもの */
export function ruleOfItem(rules: RestrictionRule[], item: { title: string; ruleId?: string }): RestrictionRule | undefined {
  return rules.find(r => !r.archived && (item.ruleId ? r.id === item.ruleId : r.name.trim() === item.title.trim()));
}

/** 続けて行う抽選がまだ終わっていない縛りか */
export const isFollowUpPending = (rule: RuleSnapshot | undefined, a: Assignment, ruleId: string) =>
  Boolean(rule?.followUp && !a.followUps?.[ruleId]);

/** 続けて行う抽選の一覧(発表済みの人の分だけ。終わったものは result が入る)。新しい抽選が先 */
export function followUpTasks(draws: Draw[], sessions: { id: string; label: string }[]): FollowUpTask[] {
  return [...draws].reverse().flatMap(draw =>
    draw.assignments.slice(0, draw.revealedCount).flatMap(a =>
      a.ruleIds.flatMap((ruleId): FollowUpTask[] => {
        const rule = draw.ruleSnapshots[ruleId];
        if (!rule?.followUp) return [];
        return [{
          drawId: draw.id,
          sessionId: draw.sessionId,
          sessionLabel: sessions.find(s => s.id === draw.sessionId)?.label ?? draw.label,
          fromWheel: draw.source === 'wheel',
          playerId: a.playerId,
          playerName: a.playerName,
          ruleId,
          ruleName: rule.name,
          ruleDescription: rule.description,
          listId: rule.followUp.listId,
          result: a.followUps?.[ruleId],
        }];
      })
    )
  );
}

export const sameTask = (
  a: Pick<FollowUpTask, 'drawId' | 'playerId' | 'ruleId'>,
  b: Pick<FollowUpTask, 'drawId' | 'playerId' | 'ruleId'>
) => a.drawId === b.drawId && a.playerId === b.playerId && a.ruleId === b.ruleId;

/** 続けて行う抽選のページの URL。task を渡すと、その抽選を選んだ状態で開く */
export function followUpPath(tournamentId: string, task?: Pick<FollowUpTask, 'drawId' | 'playerId' | 'ruleId'>): string {
  const base = `/wheel/${tournamentId}/followup`;
  return task ? `${base}?${new URLSearchParams({ draw: task.drawId, player: task.playerId, rule: task.ruleId })}` : base;
}
