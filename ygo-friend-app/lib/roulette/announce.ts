import { groupByTeam, type TeamSource } from '@/lib/tournament/team';
import { cardPageUrl, type CardRef } from '@/lib/cards/types';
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

/** 引いたカードの名前(公式カードデータベースへのリンク)とテキスト */
function cardLines(card: CardRef, name: string, text: string): string[] {
  return [`🃏 [${name}](<${cardPageUrl(card.cid)}>)`, `> ${truncate(text.replace(/\s+/g, ' ').trim(), 120)}`];
}

/** 縛りの名前。続けて行う抽選があれば、その結果も付ける */
function ruleText(draw: Draw, a: Assignment, id: string): string {
  const rule = draw.ruleSnapshots[id];
  const results = a.followUps?.[id] ?? [];
  const suffix = results.length > 0 ? ` → 🎯 ${results.map(r => `**${r.title}**`).join('、')}` : rule?.followUp ? '(続けて抽選)' : '';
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
      const rule = draw.ruleSnapshots[ruleId];
      if (rule?.card) {
        lines.push(...cardLines(rule.card, rule.name, rule.description));
        continue;
      }
      lines.push(`⛓️ ${ruleText(draw, a, ruleId)}`);
      const description = rule?.description.replace(/\s+/g, ' ').trim();
      if (description) lines.push(`> ${truncate(description, 120)}`);
      for (const r of a.followUps?.[ruleId] ?? []) if (r.card) lines.push(...cardLines(r.card, r.title, r.description));
    }
    lines.push('');
  }
  if (draw.common?.length) {
    lines.push('🌐 **全員共通の縛り**');
    for (const { card, rule } of draw.common) {
      if (rule) {
        lines.push(`⛓️ ${rule.name}`);
        if (rule.description.trim()) lines.push(`> ${truncate(rule.description.replace(/\s+/g, ' ').trim(), 120)}`);
      }
      lines.push(...cardLines(card, card.name, card.text));
    }
  }
  // 長すぎるときは説明文を省き、縛りとカードの名前・ページの URL は残す
  const max = DISCORD_LIMIT - 200;
  const full = lines.join('\n');
  const body = full.length > max ? lines.filter(l => !l.startsWith('> ')).join('\n') : full;
  return { content: `${truncate(body, max)}\n詳細: <${options.pageUrl}>`, mentionIds };
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
