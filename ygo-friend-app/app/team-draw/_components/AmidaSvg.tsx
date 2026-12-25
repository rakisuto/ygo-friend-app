'use client';

import type { TeamKey } from '@/app/tournament/types';
import type { TeamDraw } from '@/lib/team/types';
import { tracePath, traceProgress } from '@/lib/team/amida';
import PlayerIcon, { type PlayerIcons } from '@/app/components/PlayerIcon';
import { TEAM_COLORS } from '@/lib/tournament/team';

const COL_W = 100;
const ROW_H = 26;
const TOP = 58;
const BOTTOM = 56;

/** 人ごとの道筋の色 */
const TRACE_COLORS = ['#f59e0b', '#10b981', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1'];

const short = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** 道筋を progress(0〜1)のところまでで切る */
function cutPath(points: { x: number; y: number }[], progress: number) {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let rest = lengths.reduce((a, b) => a + b, 0) * progress;
  const out = [points[0]];
  for (let i = 0; i < lengths.length && rest > 0; i++) {
    const ratio = Math.min(1, rest / lengths[i]);
    const [a, b] = [points[i], points[i + 1]];
    out.push({ x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio });
    rest -= lengths[i];
  }
  return out;
}

const maxWidth = (n: number) => `${Math.max(440, n * 120)}px`;

/** 線の上に並べるアイコン。下の図と列の幅がそろう。まだ選ばれていない線は空ける */
function IconRow({ names, icons }: { names: (string | null)[]; icons: PlayerIcons }) {
  return (
    <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: `repeat(${names.length}, 1fr)`, justifyItems: 'center', maxWidth: maxWidth(names.length), minHeight: '52px', margin: '0 auto' }}>
      {names.map((name, i) => <span key={i}>{name && <PlayerIcon name={name} layers={icons[name]} size={52} />}</span>)}
    </div>
  );
}

/** 始める前のあみだくじ。選ばれた人だけを線の上に出し、横棒とチームは隠しておく */
export function AmidaPrepSvg({ names, icons }: { names: (string | null)[]; icons: PlayerIcons }) {
  const n = names.length;
  const rows = 12;
  const px = (x: number) => COL_W / 2 + x * COL_W;
  const bottom = TOP + ROW_H * rows;
  return (
    <>
    <IconRow names={names} icons={icons} />
    <svg viewBox={`0 0 ${COL_W * n} ${bottom + BOTTOM}`} style={{ width: '100%', maxWidth: maxWidth(n), display: 'block', margin: '0 auto' }} role="img" aria-label="準備中のあみだくじ">
      {names.map((name, i) => (
        <g key={i}>
          <line x1={px(i)} y1={TOP} x2={px(i)} y2={bottom} stroke="#cbd5e1" strokeWidth={5} strokeLinecap="round" />
          <rect x={px(i) - 46} y={10} width={92} height={32} rx={8} fill={name ? '#fff' : '#f8fafc'} stroke={name ? TRACE_COLORS[i % TRACE_COLORS.length] : '#cbd5e1'} strokeWidth={2.5} strokeDasharray={name ? undefined : '5 4'} />
          <text x={px(i)} y={26} textAnchor="middle" dominantBaseline="central" fontSize={13} fontWeight={700} fill={name ? '#1e293b' : '#64748b'}>{name ? short(name, 6) : `${i + 1}番`}</text>
          <rect x={px(i) - 44} y={bottom + 12} width={88} height={34} rx={8} fill="#f1f5f9" stroke="#cbd5e1" strokeWidth={2} />
          <text x={px(i)} y={bottom + 29} textAnchor="middle" dominantBaseline="central" fontSize={16} fontWeight={800} fill="#64748b">？</text>
        </g>
      ))}
      <rect x={14} y={TOP + ROW_H * 1.5} width={COL_W * n - 28} height={ROW_H * (rows - 3)} rx={12} fill="#334155" />
      <text x={(COL_W * n) / 2} y={TOP + (ROW_H * rows) / 2} textAnchor="middle" dominantBaseline="central" fontSize={16} fontWeight={700} fill="#fff">スタートすると開きます</text>
    </svg>
    </>
  );
}

/** あみだくじ。elapsedMs(始まってからの時間)のところまでたどった状態で描く */
export default function AmidaSvg({ draw, elapsedMs, teamNames, icons }: { draw: TeamDraw; elapsedMs: number; teamNames: Record<TeamKey, string>; icons: PlayerIcons }) {
  const n = draw.players.length;
  const width = COL_W * n;
  const height = TOP + ROW_H * draw.rows + BOTTOM;
  const px = (x: number) => COL_W / 2 + x * COL_W;
  const py = (y: number) => TOP + y * ROW_H;

  const runners = draw.players.map((player, i) => {
    const progress = traceProgress(draw.style, i, elapsedMs);
    // 線が重ならないよう、人ごとに少しだけずらす
    const shift = (i - (n - 1) / 2) * 3;
    const trail = cutPath(tracePath(draw, i), progress).map(p => ({ x: px(p.x) + shift, y: py(p.y) + shift }));
    return { player, progress, trail, color: TRACE_COLORS[i % TRACE_COLORS.length] };
  });

  return (
    <>
    <IconRow names={draw.players.map(p => p.name)} icons={icons} />
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', maxWidth: maxWidth(n), display: 'block', margin: '0 auto' }} role="img" aria-label="あみだくじ">
      {draw.players.map((p, i) => (
        <line key={p.id} x1={px(i)} y1={py(0)} x2={px(i)} y2={py(draw.rows)} stroke="#cbd5e1" strokeWidth={5} strokeLinecap="round" />
      ))}
      {draw.rungs.map(r => (
        <line key={`${r.row}-${r.col}`} x1={px(r.col)} y1={py(r.row + 0.5)} x2={px(r.col + 1)} y2={py(r.row + 0.5)} stroke="#cbd5e1" strokeWidth={5} strokeLinecap="round" />
      ))}
      {draw.slots.map((team, i) => {
        const c = TEAM_COLORS[team];
        return (
          <g key={i}>
            <rect x={px(i) - 44} y={py(draw.rows) + 12} width={88} height={34} rx={8} fill={c.light} stroke={c.border} strokeWidth={2} />
            <text x={px(i)} y={py(draw.rows) + 29} textAnchor="middle" dominantBaseline="central" fontSize={13} fontWeight={800} fill={c.solid}>
              {short(teamNames[team] || `チーム${team}`, 6)}
            </text>
          </g>
        );
      })}
      {runners.map(({ player, trail, color, progress }) => progress > 0 && (
        <polyline key={player.id} points={trail.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke={color} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {runners.map(({ player, trail, color }) => {
        const head = trail[trail.length - 1];
        return <circle key={player.id} cx={head.x} cy={head.y} r={8} fill={color} stroke="#fff" strokeWidth={2.5} />;
      })}
      {runners.map(({ player, color }, i) => (
        <g key={player.id}>
          <rect x={px(i) - 46} y={10} width={92} height={32} rx={8} fill="#fff" stroke={color} strokeWidth={2.5} />
          <text x={px(i)} y={26} textAnchor="middle" dominantBaseline="central" fontSize={13} fontWeight={700} fill="#1e293b">{short(player.name, 6)}</text>
        </g>
      ))}
    </svg>
    </>
  );
}
