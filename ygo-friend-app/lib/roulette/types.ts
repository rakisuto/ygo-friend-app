// 縛りルール抽選(ルーレット)の型定義

/** 縛りルール(全大会共通のマスタ。どの大会でも使い回せる) */
export interface RestrictionRule {
  id: string;
  name: string;
  description: string;
  /** 削除済み(論理削除)。過去の抽選結果の表示は、抽選時点の内容で残る */
  archived?: boolean;
  /** これが付いた縛りが選ばれたら、続けて別のルーレットを回して中身を決める */
  followUp?: FollowUpSetting;
  /** 登録したメンバーの ID(管理者が登録したルールにはない) */
  memberId?: string;
  /** 登録したメンバーの名前(表示用。メンバーが外れても残る) */
  proposedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FollowUpSetting {
  /** 続けて回すルーレットのリスト。未指定なら回すときに選ぶ */
  listId?: string;
}

/** 続けて回したルーレットの結果(例: 「全種族」のリストで出た「ドラゴン族」) */
export interface FollowUpResult {
  spinId: string;
  listName: string;
  title: string;
  description: string;
}

/** 続けて行う抽選1件(だれの、どの縛りの分か) */
export interface FollowUpTask {
  drawId: string;
  sessionId?: string;
  sessionLabel: string;
  /** 縛り自体もルーレット(円盤)で決めたか。false なら縛りルール抽選 */
  fromWheel: boolean;
  playerId: string;
  playerName: string;
  ruleId: string;
  ruleName: string;
  ruleDescription: string;
  listId?: string;
  result?: FollowUpResult;
}

/** メンバー(全大会共通。管理画面で登録する)。大会の参加者とは名前で結び付ける */
export interface Member {
  id: string;
  name: string;
  /** アイコンにする画像ライブラリの画像 */
  iconId?: string;
  /** Discord のユーザーID(数字)。通知でメンションするために使う */
  discordId?: string;
  createdAt: string;
}

/**
 * 以前の「提出 → 承認」方式で使っていた提出データ。
 * 今はメンバーの登録がそのままルールになるため、移行(lib/roulette/seed.ts)でだけ読む
 */
export interface LegacyRuleProposal {
  id: string;
  memberId: string;
  memberName: string;
  name: string;
  description: string;
  status: 'pending' | 'approved' | 'rejected';
  ruleId?: string;
  createdAt: string;
  updatedAt: string;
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
  followUp?: FollowUpSetting;
}

export interface Assignment {
  playerId: string;
  /** プレイヤーIDが変わったとき(シーズンの再生成など)の照合・表示用 */
  playerName: string;
  ruleIds: string[];
  /** 続けて行った抽選の結果(ルールの ID ごと) */
  followUps?: Record<string, FollowUpResult>;
}

export interface Draw {
  id: string;
  /** 例: 「第1回 縛りルール」 */
  label: string;
  /** 適用する回(Session.id)。未指定なら回に紐付けない */
  sessionId?: string;
  /** wheel = ルーレット(円盤)で1人ずつ決めた結果をまとめたもの。再抽選・発表操作はない */
  source?: 'wheel';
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
  /** 1人ずつの Discord 通知を送った人と、そのときの内容の控え(playerId ごと) */
  notified?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

/** 大会ごとのルーレット(設定と抽選の履歴) */
export interface TournamentRoulette {
  tournamentId: string;
  settings: RouletteSettings;
  /** 抽選の履歴(古い順) */
  draws: Draw[];
  /** 1人の抽選が終わるたびに Discord に通知するか(未設定なら通知しない) */
  notifyEach?: boolean;
  version: number;
  updatedAt: string;
}

/** 公開用の抽選(まだ発表していない人の結果を含まない) */
export interface PublicDraw extends Omit<Draw, 'assignments' | 'settingsSnapshot' | 'notified'> {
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
