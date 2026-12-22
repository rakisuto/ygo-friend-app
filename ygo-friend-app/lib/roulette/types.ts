// 縛りルール抽選(ルーレット)の型定義

/** 縛りルール(全大会共通のマスタ。どの大会でも使い回せる) */
export interface RestrictionRule {
  id: string;
  name: string;
  description: string;
  /** 削除済み(論理削除)。過去の抽選結果の表示は、抽選時点の内容で残る */
  archived?: boolean;
  /** メンバーの提出から承認されたルールなら、提出したメンバーの名前 */
  proposedBy?: string;
  createdAt: string;
  updatedAt: string;
}

/** ルールを提出するメンバー(管理画面で登録する) */
export interface Member {
  id: string;
  name: string;
  createdAt: string;
}

/**
 * メンバーが提出した縛りルール
 * - pending  : 承認待ち(本人が編集・削除できる)
 * - approved : 承認済み(正式なルール一覧に入る。本人は編集・削除できない)
 * - rejected : 却下(本人が直すと承認待ちに戻る)
 */
export type ProposalStatus = 'pending' | 'approved' | 'rejected';

export interface RuleProposal {
  id: string;
  memberId: string;
  /** 提出時点のメンバー名(メンバーが削除・改名されても表示できるように) */
  memberName: string;
  name: string;
  description: string;
  status: ProposalStatus;
  /** 承認されたときに作られた正式なルールの ID */
  ruleId?: string;
  createdAt: string;
  updatedAt: string;
  decidedAt?: string;
}

/**
 * 前回の抽選で出たルールの除外
 * - off        : 除外しない
 * - samePlayer : 同じプレイヤーが前回引いたルールだけを除外する
 * - all        : 前回だれかが引いたルールを全員分除外する
 */
export type ExcludePrevious = 'off' | 'samePlayer' | 'all';

export interface RouletteSettings {
  /** 抽選に使うルール(最低 MIN_POOL_RULES 個) */
  ruleIds: string[];
  /** 抽選対象のプレイヤー(Season の Player.id) */
  targetPlayerIds: string[];
  /** 1人あたりの付与数(全員共通) */
  rulesPerPlayer: number;
  /** true ならプレイヤー間で同じルールが被ってもよい(同じプレイヤーに同じルールが2つ付くことはない) */
  allowCrossPlayerDuplicate: boolean;
  excludePrevious: ExcludePrevious;
}

export interface RuleSnapshot {
  name: string;
  description: string;
}

export interface Assignment {
  playerId: string;
  /** プレイヤーIDが変わったとき(シーズンの再生成など)の照合・表示用 */
  playerName: string;
  ruleIds: string[];
}

export interface Draw {
  id: string;
  /** 例: 「第1回 縛りルール」 */
  label: string;
  /** 適用する回(Session.id)。未指定なら回に紐付けない */
  sessionId?: string;
  /** live = 発表中 / done = 全員発表済み */
  status: 'live' | 'done';
  /** assignments の先頭から何人目まで発表したか */
  revealedCount: number;
  assignments: Assignment[];
  /** 抽選した時点の設定 */
  settingsSnapshot: RouletteSettings;
  /** 抽選した時点のルールの内容(マスタを編集・削除しても表示が変わらないように) */
  ruleSnapshots: Record<string, RuleSnapshot>;
  announcedAt?: string;
  createdAt: string;
  updatedAt: string;
}

/** 大会ごとのルーレット(設定と抽選の履歴) */
export interface TournamentRoulette {
  tournamentId: string;
  settings: RouletteSettings;
  /** 抽選の履歴(古い順) */
  draws: Draw[];
  version: number;
  updatedAt: string;
}

/** 公開用の抽選(まだ発表していない人の結果を含まない) */
export interface PublicDraw extends Omit<Draw, 'assignments' | 'settingsSnapshot'> {
  /** 発表済みの人だけ */
  assignments: Assignment[];
  /** 抽選対象の人数(未発表の人を含む) */
  totalCount: number;
  /** 演出用: まだ発表していない人の名前(結果は含まない) */
  pendingPlayerNames: string[];
}

export interface PublicRoulette {
  tournamentId: string;
  draws: PublicDraw[];
  updatedAt: string;
}
