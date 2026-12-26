// ルーレット(円盤)の型。縛りルールの「自動抽選」とは別に、管理者がメンバーごとに1回ずつ回す

import type { SeasonMode, TeamKey } from '@/app/tournament/types';
import type { TurnProgress } from './turns';
import type { FollowUpSetting, FollowUpTask } from '@/lib/roulette/types';
import type { CardRef } from '@/lib/cards/types';

/** リストの1項目 */
export interface WheelItem {
  id: string;
  title: string;
  description: string;
  /** 紐付けた縛りルール。なければ、同じ名前の縛りルールに紐付いているものとして扱う */
  ruleId?: string;
  /** 文字色(#rrggbb)。なければ既定の色 */
  textColor?: string;
  /** 背景色(#rrggbb)。なければ既定の色(白・グレーの交互) */
  bgColor?: string;
  /** 全カードから引いたカードのとき(title はカード名、description はテキスト) */
  card?: CardRef;
}

/** 保存しておく項目のリスト。回すときにどれか1つを選んでルーレットに反映する */
export interface WheelList {
  id: string;
  name: string;
  items: WheelItem[];
  /** true なら、項目はいつも登録中の縛りルールと同じになる(保存してある項目は色だけ使う) */
  syncRules?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** 1回分の回転。サーバーが結果を決め、見ている全員の画面で同じように回って止まる */
export interface WheelSpin {
  id: string;
  listId: string;
  listName: string;
  /** 回した時点の盤面(タイトルが空の項目は除く) */
  items: WheelItem[];
  /** 回した時点で止まらないようにしていた項目(グレー表示) */
  excludedItemIds: string[];
  resultItemId: string;
  playerId: string;
  playerName: string;
  sessionId: string;
  sessionLabel: string;
  /** 回し始めた時刻(ミリ秒) */
  startedAt: number;
  durationMs: number;
  /** 止まる位置(項目の幅の中の割合 0〜1)。全員の画面で同じ位置に止めるため */
  offset: number;
  /** 余分に回る回数 */
  turns: number;
  /** 止まった項目が「続けて抽選」の付いた縛りなら、その設定 */
  resultFollowUp?: FollowUpSetting;
  /** 続けて行う抽選として回したとき、どの縛りの分か */
  followUpFor?: Pick<FollowUpTask, 'drawId' | 'playerId' | 'ruleId' | 'ruleName'>;
  /** 引き直しのとき、置き換える前の結果。spinId は続けて行う抽選の結果、なければ縛りそのものを置き換える */
  replaces?: { ruleId: string; spinId?: string };
  /** 大会の縛りルール(第N回)に反映したか */
  applied: boolean;
}

/** リセットするまで覚えておく、選ばれた項目 */
export interface WheelPick {
  spinId: string;
  listId: string;
  itemId: string;
  title: string;
  description: string;
  playerId: string;
  playerName: string;
  sessionLabel: string;
  /** 続けて行う抽選なら、元の縛りの名前 */
  ruleName?: string;
  at: string;
}

/** 管理者が選んでいるもの(見ている人の画面にも同じ盤面を出すため保存する) */
export interface WheelSelection {
  listId?: string;
  playerId?: string;
  sessionId?: string;
  /** 続けて行う抽選で回すリスト。縛りルールで決めたものから変えるときだけ入る */
  followUpListId?: string;
  updatedAt: number;
}

export interface WheelState {
  tournamentId: string;
  /** true ならメンバー間でも同じ項目に止まらない(同じメンバーへの重複は常に不可) */
  avoidCrossDuplicate: boolean;
  selection: WheelSelection;
  picks: WheelPick[];
  current?: WheelSpin;
  /** 回す順番(大会のプレイヤーの ID) */
  order?: string[];
  /** 1人が回す回数。終わったら自動で次の人に切り替える。0 なら切り替えない */
  spinsPerPlayer?: number;
  /** true なら1個ずつ交代し、最後の人まで行ったら折り返す(1→4、4→1、…) */
  snakeOrder?: boolean;
  version: number;
  updatedAt: string;
}

/** 画面に出す盤面 */
export interface WheelBoard {
  listId: string;
  listName: string;
  items: WheelItem[];
  excludedItemIds: string[];
}

/** 公開用の状態(誰でも見られる) */
export interface PublicWheel {
  /** 管理画面で付けた大会名 */
  tournamentName: string;
  tournamentId: string;
  avoidCrossDuplicate: boolean;
  selection: WheelSelection;
  picks: WheelPick[];
  current?: WheelSpin;
  board?: WheelBoard;
  /** 項目の ID → 引いた人(手動で付いた人も含む)の名前。盤面と、いま回している盤面の分 */
  takenBy: Record<string, string[]>;
  /** 続けて行う抽選(終わったものも含む) */
  followUps: FollowUpTask[];
  /** いま選んでいる人の、次に回す「続けて行う抽選」。あれば盤面もそのリストになる */
  nextFollowUp?: FollowUpTask;
  lists: { id: string; name: string; count: number }[];
  players: { id: string; name: string; team?: TeamKey }[];
  /** 決めた順番に並んでいる。progress は選んでいる回での進み具合 */
  spinsPerPlayer: number;
  snakeOrder: boolean;
  progress: Record<string, TurnProgress>;
  /** 1人の抽選が終わるたびに Discord に通知するか */
  notifyEach: boolean;
  /** 直前の操作で送ろうとした通知の失敗(操作した画面にだけ返す) */
  notifyError?: string;
  mode?: SeasonMode;
  teamNames?: Record<TeamKey, string>;
  sessions: { id: string; label: string; date: string }[];
  /** サーバーの現在時刻(ミリ秒)。回転の経過時間を端末の時計に左右されずに計算するため */
  serverNow: number;
  version: number;
}
