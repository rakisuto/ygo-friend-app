// 縛りルールと、その抽選結果の型定義
import type { CardRef, YgoCardInfo } from '@/lib/cards/types';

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
  /** 続けて回すルーレットのリスト(CARD_LIST_ID なら全カード)。未指定なら回すときに選ぶ */
  listId?: string;
  /** 続けて引く枚数(全カードのとき)。なければ1 */
  count?: number;
}

/** 続けて回したルーレットの結果(例: 「全種族」のリストで出た「ドラゴン族」) */
export interface FollowUpResult {
  spinId: string;
  listName: string;
  title: string;
  description: string;
  /** 全カードから引いたときのカード */
  card?: CardRef;
}

/** 続けて行う抽選1件(だれの、どの縛りの分か) */
export interface FollowUpTask {
  drawId: string;
  sessionId?: string;
  sessionLabel: string;
  playerId: string;
  playerName: string;
  ruleId: string;
  ruleName: string;
  ruleDescription: string;
  listId?: string;
  /** 続けて回す回数 */
  count: number;
  results: FollowUpResult[];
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

export interface RuleSnapshot {
  name: string;
  description: string;
  followUp?: FollowUpSetting;
  card?: CardRef;
}

/** その回の全員に共通の縛り。全カードから引いたカードに、縛りルールを紐付けたもの */
export interface CommonRestriction {
  id: string;
  card: YgoCardInfo;
  /** 紐付けた縛りルール(紐付けた時点の内容)。なければカードだけ */
  rule?: { name: string; description: string };
}

export interface Assignment {
  playerId: string;
  /** プレイヤーIDが変わったとき(シーズンの再生成など)の照合・表示用 */
  playerName: string;
  ruleIds: string[];
  /** 続けて行った抽選の結果(ルールの ID ごと) */
  followUps?: Record<string, FollowUpResult[]>;
}

/** 1つの回の縛りの結果。ルーレットが止まるたびに、その人の縛りを足していく */
export interface Draw {
  id: string;
  /** 例: 「第1回 ルーレット」 */
  label: string;
  /** 反映する回(Session.id) */
  sessionId?: string;
  /** ルーレットの結果を表す印。以前の一括抽選のデータには付いていない(読み込むときに外す) */
  source: 'wheel';
  assignments: Assignment[];
  /** 全員共通の縛り */
  common?: CommonRestriction[];
  /** 抽選した時点のルールの内容(マスタを編集・削除しても表示が変わらないように) */
  ruleSnapshots: Record<string, RuleSnapshot>;
  announcedAt?: string;
  /** 1人ずつの Discord 通知を送った人と、そのときの内容の控え(playerId ごと) */
  notified?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

/** 大会ごとの縛りの結果 */
export interface TournamentRoulette {
  tournamentId: string;
  /** 結果(古い順) */
  draws: Draw[];
  /** 1人の抽選が終わるたびに Discord に通知するか(未設定なら通知しない) */
  notifyEach?: boolean;
  version: number;
  updatedAt: string;
}

/** 公開用の結果 */
export type PublicDraw = Omit<Draw, 'notified'>;

export interface PublicRoulette {
  tournamentId: string;
  draws: PublicDraw[];
  updatedAt: string;
}
