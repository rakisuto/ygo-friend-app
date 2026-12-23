import type { Theme } from '@/app/types/draft';

export type TeamKey = 'A' | 'B';

/** individual = 個人戦 / team = チーム戦 */
export type SeasonMode = 'individual' | 'team';

export interface Player {
  id: string;
  name: string;
  team?: TeamKey;
  teamPlayerName?: string;
  deckThemes?: Theme[];
  iconPath?: string;
}

export interface Match {
  matchNumber: number;
  firstPlayerId: string;
  firstPlayerDeck: string | null;
  secondPlayerId: string;
  secondPlayerDeck: string | null;
  winnerId: string | null;
  /** true の間は先攻/後攻が未決定(当日のコイントスで管理画面から決める)。未指定は決定済み扱い。 */
  firstUndecided?: boolean;
  /**
   * 結果の確定。確定した試合だけが公開ページの順位・勝ち点・成績に反映される(11月大会〜)。
   * 未指定は、勝者が入っていれば確定済み(確定機能の導入前に入力した結果をそのまま公開するため)。
   * 勝者を変更すると false になる。
   */
  confirmed?: boolean;
}

export interface Session {
  id: string;
  date: string;
  label: string;
  firstPlayerCounts?: Record<string, number>;
  matches: Match[];
}

export interface Season {
  id: string;
  name: string;
  description?: string;
  players: Player[];
  sessions: Session[];
  createdAt: string;
  teamNames?: { A: string; B: string };
  /** 個人戦かチーム戦か(次回大会〜)。未指定は個人戦 */
  mode?: SeasonMode;
}

/** 1枚分の画像レイヤー。位置・拡大率で簡易クロップする。 */
export interface DeckImageLayer {
  imageUrl: string;
  offsetX: number; // 0-100 (%)
  offsetY: number; // 0-100 (%)
  scale: number; // 100-300 (%)
}

/** 複数テーマの掛け合わせは枚数分割で並べて表示する、合成済み画像1件分。 */
export type DeckImageMapping = DeckImageLayer[];

/** 保存済みの合成画像プリセット。ラベルを付けて使い回す。 */
export interface DeckImagePreset {
  id: string;
  label: string;
  layers: DeckImageLayer[];
}

export type DeckImageLibrary = DeckImagePreset[];

/** デッキテーマ名 → 使用するプリセットID の紐づけ。 */
export type DeckImageMap = Record<string, string>;
