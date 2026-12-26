import { groupByTeam, type TeamSource } from '@/lib/tournament/team';
import type { Assignment, Draw } from './types';

const DISCORD_LIMIT = 1900;

/** 抽選結果を Discord に投稿する文面 */
export function buildDrawAnnouncement(draw: Draw, pageUrl?: string, season?: TeamSource): string {
  const lines: string[] = [`🎰 **${draw.label}** 抽選結果`, ''];
  for (const c of draw.common ?? []) {
    lines.push(`🌐 **全員共通**：${c.rule ? `${c.rule.name} → ` : ''}🃏 **${c.card.name}**`);
  }
  for (const group of groupByTeam(season, draw.assignments, a => ({ id: a.playerId, name: a.playerName }))) {
    if (group.label) lines.push(`【${group.label}】`);
    for (const a of group.items) {
      const names = a.ruleIds.map(id => ruleText(draw, a, id));
      lines.push(`・**${a.playerName}**：${names.join(' / ')}`);
    }
  }
  // ルールの説明(出たルールだけ、1回ずつ)
  const shown = Array.from(new Set(draw.assignments.flatMap(a => a.ruleIds)));
  const details = [...(draw.common ?? []).flatMap(c => c.rule ?? []), ...shown.map(id => draw.ruleSnapshots[id])]
    .filter(Boolean)
    .filter(r => r.description.trim())
    .map(r => `> **${r.name}**：${truncate(r.description.replace(/\s+/g, ' ').trim(), 120)}`);
  if (details.length > 0) lines.push('', '📖 ルールの内容', ...details);
  lines.push('', pageUrl ? `詳細はサイトの「縛りルール」タブへ: ${pageUrl}` : '詳細はサイトの「縛りルール」タブへ');

  const content = lines.join('\n');
  return content.length > DISCORD_LIMIT ? `${content.slice(0, DISCORD_LIMIT)}…` : content;
}

/** 縛りの名前。続けて行う抽選があれば、その結果も付ける */
function ruleText(draw: Draw, a: Assignment, id: string): string {
  const rule = draw.ruleSnapshots[id];
  const result = a.followUps?.[id];
  const suffix = result ? ` → 🎯 **${result.title}**` : rule?.followUp ? '(続けて抽選)' : '';
  return `${rule?.name ?? '(不明なルール)'}${suffix}`;
}

/** 1人の抽選が終わったときに Discord に投稿する文面と、メンションする人 */
export function buildPlayerNotice(draw: Draw, assignments: Assignment[], options: {
  sessionLabel?: string;
  discordIdOf: (playerName: string) => string | undefined;
  /** 前に通知した内容から変わったか */
  isChange: (a: Assignment) => boolean;
  pageUrl: string;
}): { content: string; mentionIds: string[] } {
  const mentionIds: string[] = [];
  const lines: string[] = [];
  for (const a of assignments) {
    const id = options.discordIdOf(a.playerName);
    if (id) mentionIds.push(id);
    lines.push(`${id ? `<@${id}> ` : ''}🎉 **${a.playerName}**さんの${options.sessionLabel ?? draw.label}の縛りが${options.isChange(a) ? '変わりました' : '決まりました'}！`);
    for (const ruleId of a.ruleIds) {
      lines.push(`⛓️ ${ruleText(draw, a, ruleId)}`);
      const description = draw.ruleSnapshots[ruleId]?.description.replace(/\s+/g, ' ').trim();
      if (description) lines.push(`> ${truncate(description, 120)}`);
    }
    lines.push('');
  }
  // 長すぎるときは本文を切り、ページの URL は残す
  return { content: `${truncate(lines.join('\n'), DISCORD_LIMIT - 200)}\n詳細: <${options.pageUrl}>`, mentionIds };
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
