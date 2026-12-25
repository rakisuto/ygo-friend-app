// チーム分け(あみだくじ)の型
import type { SeasonMode, TeamKey } from '@/app/tournament/types';

/** 横棒。row 段目で、col 番目と col+1 番目の縦線をつなぐ */
export interface Rung {
  row: number;
  col: number;
}

/** all = 全員一斉 / each = 1人ずつ */
export type AmidaStyle = 'all' | 'each';

/** 1回分のあみだくじ。サーバーが形を決め、見ている全員の画面で同じようにたどる */
export interface TeamDraw {
  id: string;
  /** 縦線の上に並ぶ人(左から) */
  players: { id: string; name: string }[];
  rows: number;
  rungs: Rung[];
  /** 縦線の下に並ぶチーム(左から) */
  slots: TeamKey[];
  style: AmidaStyle;
  startedAt: number;
  durationMs: number;
  /** 大会のチーム分けに反映したか */
  applied: boolean;
}

/**
 * 始める前のあみだくじ。だれがどの線にするかを選んでいる段階。
 * 横棒とチームの並びは準備した時点で決めておき(線の選び方で結果が変わる)、始めるまで画面には送らない
 */
export interface TeamDrawPrep {
  rows: number;
  rungs: Rung[];
  slots: TeamKey[];
  /** 線ごとの人の ID(左から)。まだ選ばれていない線は null */
  seats: (string | null)[];
}

/** チーム分けの画面に出す状態(誰でも見られる) */
export interface PublicTeams {
  tournamentId: string;
  /** 大会のシーズンが作られているか */
  ready: boolean;
  seasonName: string;
  mode: SeasonMode;
  teamNames: Record<TeamKey, string>;
  players: { id: string; name: string; team?: TeamKey }[];
  draw?: TeamDraw;
  /** 準備中のくじ。あれば draw より優先して出す */
  prep?: Pick<TeamDrawPrep, 'seats'>;
  /** サーバーの現在時刻(ミリ秒)。端末の時計に左右されずに経過時間を計算するため */
  serverNow: number;
}
