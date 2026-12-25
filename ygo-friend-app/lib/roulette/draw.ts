// 縛りルールの文字数・件数の上限と、入力の検査(サーバー・画面の両方で使う)

/** 登録できるルールの上限(削除済みを除く) */
export const MAX_RULES = 100;
/** ルール名・説明の文字数の上限 */
export const RULE_NAME_MAX = 40;
export const RULE_DESCRIPTION_MAX = 500;

/** ルール名・説明の検査。問題があればエラーメッセージを返す */
export function validateRuleText(name: unknown, description: unknown): string | null {
  if (typeof name !== 'string' || !name.trim()) return 'ルール名を入力してください';
  if (name.trim().length > RULE_NAME_MAX) return `ルール名は${RULE_NAME_MAX}文字以内にしてください`;
  if (typeof description !== 'string') return '説明の形式が正しくありません';
  if (description.length > RULE_DESCRIPTION_MAX) return `説明は${RULE_DESCRIPTION_MAX}文字以内にしてください`;
  return null;
}
