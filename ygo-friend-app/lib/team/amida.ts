// あみだくじの計算(サーバー・画面の両方で使う)
import type { TeamKey } from '@/app/tournament/types';
import type { AmidaStyle, Rung, TeamDraw } from './types';

const ROWS = 12;
const LEAD_MS = 1000;
const ALL_TRACE_MS = 7000;
const EACH_TRACE_MS = 3800;
const EACH_STEP_MS = 4600;

/** 0 以上 max 未満の整数を返す乱数(サーバーでは crypto の randomInt を渡す) */
type RandomInt = (max: number) => number;

/** 人数がなるべく同じになるチームの並び(人数が奇数なら、多いほうのチームも抽選) */
export function balancedSlots(count: number, randomInt: RandomInt): TeamKey[] {
  const first: TeamKey = randomInt(2) === 0 ? 'A' : 'B';
  const second: TeamKey = first === 'A' ? 'B' : 'A';
  const slots = Array.from({ length: count }, (_, i) => (i % 2 === 0 ? first : second));
  // 公平さはこのシャッフルで決まる(横棒の形がどう偏っても、どの人も同じ確率になる)
  for (let i = slots.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  return slots;
}

/** 横棒をランダムに引く。同じ段で隣り合う横棒は作らず、どの縦線の間にも2本以上引く */
export function randomRungs(count: number, randomInt: RandomInt): { rows: number; rungs: Rung[] } {
  const gaps = count - 1;
  const rungs: Rung[] = [];
  for (let row = 0; row < ROWS; row++) {
    // どの間にも必ず引かれるよう、段ごとに1か所は順番に決め、残りはランダムに足す
    const cols = [row % gaps];
    for (let col = 0; col < gaps; col++) {
      if (randomInt(100) < 45 && cols.every(c => Math.abs(c - col) > 1)) cols.push(col);
    }
    cols.forEach(col => rungs.push({ row, col }));
  }
  // 段の順番を入れ替えて、規則的に見えないようにする
  const order = Array.from({ length: ROWS }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { rows: ROWS, rungs: rungs.map(r => ({ row: order[r.row], col: r.col })) };
}

/** start 番目の縦線からたどった道筋。x は縦線の番号、y は段(0 が一番上、rows が一番下) */
export function tracePath(draw: Pick<TeamDraw, 'rows' | 'rungs'>, start: number): { x: number; y: number }[] {
  const points = [{ x: start, y: 0 }];
  let col = start;
  for (let row = 0; row < draw.rows; row++) {
    const next = draw.rungs.some(r => r.row === row && r.col === col)
      ? col + 1
      : draw.rungs.some(r => r.row === row && r.col === col - 1)
        ? col - 1
        : col;
    if (next !== col) {
      points.push({ x: col, y: row + 0.5 }, { x: next, y: row + 0.5 });
      col = next;
    }
  }
  points.push({ x: col, y: draw.rows });
  return points;
}

/** start 番目の人が着くチーム */
export function teamOfStart(draw: Pick<TeamDraw, 'rows' | 'rungs' | 'slots'>, start: number): TeamKey {
  return draw.slots[tracePath(draw, start).at(-1)!.x];
}

export function drawDuration(style: AmidaStyle, count: number): number {
  return LEAD_MS + (style === 'all' ? ALL_TRACE_MS : EACH_STEP_MS * (count - 1) + EACH_TRACE_MS);
}

/** index 番目の人が、どこまでたどったか(0〜1) */
export function traceProgress(style: AmidaStyle, index: number, elapsedMs: number): number {
  const start = LEAD_MS + (style === 'all' ? 0 : EACH_STEP_MS * index);
  const length = style === 'all' ? ALL_TRACE_MS : EACH_TRACE_MS;
  return Math.min(1, Math.max(0, (elapsedMs - start) / length));
}

export function drawFinished(draw: TeamDraw, now: number): boolean {
  return now >= draw.startedAt + draw.durationMs;
}
