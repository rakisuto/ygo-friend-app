import { groupByTeam, type TeamSource } from '@/lib/tournament/team';
import type { Draw } from './types';

const DISCORD_LIMIT = 1900;

/** 抽選結果を Discord に投稿する文面(全員発表済みの抽選だけ) */
export function buildDrawAnnouncement(draw: Draw, pageUrl?: string, season?: TeamSource): string {
  const lines: string[] = [`🎰 **${draw.label}** 抽選結果`, ''];
  for (const group of groupByTeam(season, draw.assignments, a => ({ id: a.playerId, name: a.playerName }))) {
    if (group.label) lines.push(`【${group.label}】`);
    for (const a of group.items) {
      const names = a.ruleIds.map(id => {
        const rule = draw.ruleSnapshots[id];
        const result = a.followUps?.[id];
        const suffix = result ? ` → 🎯 **${result.title}**` : rule?.followUp ? '(続けて抽選)' : '';
        return `${rule?.name ?? '(不明なルール)'}${suffix}`;
      });
      lines.push(`・**${a.playerName}**：${names.join(' / ')}`);
    }
  }
  // ルールの説明(出たルールだけ、1回ずつ)
  const shown = Array.from(new Set(draw.assignments.flatMap(a => a.ruleIds)));
  const details = shown
    .map(id => draw.ruleSnapshots[id])
    .filter(Boolean)
    .filter(r => r.description.trim())
    .map(r => `> **${r.name}**：${truncate(r.description.replace(/\s+/g, ' ').trim(), 120)}`);
  if (details.length > 0) lines.push('', '📖 ルールの内容', ...details);
  lines.push('', pageUrl ? `詳細はサイトの「縛りルール」タブへ: ${pageUrl}` : '詳細はサイトの「縛りルール」タブへ');

  const content = lines.join('\n');
  return content.length > DISCORD_LIMIT ? `${content.slice(0, DISCORD_LIMIT)}…` : content;
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
