'use client';

import { useId } from 'react';
import type { DeckImageLayer } from '@/app/tournament/types';
import type { PlayerIcons } from '@/app/components/PlayerIcon';
import { segmentColors } from '@/lib/wheel/logic';
import type { WheelItem } from '@/lib/wheel/types';

const SIZE = 400;
const R = 190;
const C = SIZE / 2;

function point(angleDeg: number, r: number) {
  const a = ((angleDeg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}

function slicePath(start: number, end: number) {
  const [x1, y1] = point(start, R);
  const [x2, y2] = point(end, R);
  const large = end - start > 180 ? 1 : 0;
  return `M ${C} ${C} L ${x1} ${y1} A ${R} ${R} 0 ${large} 1 ${x2} ${y2} Z`;
}

function labelStyle(n: number): { fontSize: number; maxChars: number } {
  if (n <= 6) return { fontSize: 17, maxChars: 9 };
  if (n <= 12) return { fontSize: 14, maxChars: 9 };
  if (n <= 24) return { fontSize: 11, maxChars: 9 };
  if (n <= 48) return { fontSize: 8, maxChars: 10 };
  return { fontSize: 6, maxChars: 11 };
}

export type TakenLabel = 'both' | 'icon' | 'name' | 'off';

/** 1つの区画に並べるアイコンの数(同じ項目を何人かが引いているとき) */
const MAX_ICONS = 2;
const short = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** 盤面に描く丸いアイコン。回る SVG の中でも崩れないように、HTML ではなく SVG で描く(見た目は PlayerIcon と同じ) */
function SvgIcon({ name, layers, x, size }: { name: string; layers?: DeckImageLayer[]; x: number; size: number }) {
  const clip = useId();
  const w = size / (layers?.length || 1);
  return (
    <g transform={`translate(${x} ${C - size / 2})`}>
      <clipPath id={clip}><circle cx={size / 2} cy={size / 2} r={size / 2} /></clipPath>
      <circle cx={size / 2} cy={size / 2} r={size / 2} fill={layers ? '#0f172a' : '#e2e8f0'} />
      {layers ? (
        <g clipPath={`url(#${clip})`}>
          {layers.map((l, i) => {
            const h = (size * l.scale) / 100;
            return (
              <svg key={i} x={i * w} y={0} width={w} height={size} overflow="hidden">
                <image href={l.imageUrl} x={(w * l.offsetX) / 100 - h * 2} y={(size * l.offsetY) / 100 - h / 2} width={h * 4} height={h} />
              </svg>
            );
          })}
        </g>
      ) : (
        <text x={size / 2} y={size / 2} textAnchor="middle" dominantBaseline="central" fontSize={size * 0.5} fontWeight={800} fill="#475569">{Array.from(name.trim())[0] ?? '?'}</text>
      )}
      <circle cx={size / 2} cy={size / 2} r={size / 2} fill="none" stroke="#fff" strokeWidth={size > 16 ? 1.5 : 0.5} />
    </g>
  );
}

/** 引かれた項目の表示。外側から、引いた人のアイコン、名前と項目名の順に並べる */
function TakenItem({ title, names, icons, mode, n }: { title: string; names: string[]; icons: PlayerIcons; mode: TakenLabel; n: number }) {
  const { fontSize, maxChars } = labelStyle(n);
  const edge = C + R - 8;
  const shown = mode === 'name' ? [] : names.slice(0, MAX_ICONS);
  const size = Math.min(34, 2 * (R - 30) * Math.sin(Math.PI / Math.max(n, 2)) * 0.62);
  const step = size * 0.7;
  const textX = shown.length > 0 ? edge - size - step * (shown.length - 1) - 4 : edge - 4;
  const who = names.length > 1 ? `${short(names[0], 5)}+${names.length - 1}` : short(names[0], 7);
  // 項目が多いと2行は入らないので、名前だけにする
  const twoLines = mode !== 'icon' && n <= 24;
  const text = { x: textX, textAnchor: 'end', dominantBaseline: 'central', fontWeight: 700 } as const;
  return (
    <>
      {shown.map((name, i) => <SvgIcon key={name} name={name} layers={icons[name]} x={edge - size - step * i} size={size} />).reverse()}
      {mode !== 'icon' && <text {...text} y={twoLines ? C - fontSize * 0.55 : C} fontSize={fontSize} fontWeight={800} fill="#ffffff">{who}</text>}
      {(mode === 'icon' || twoLines) && (
        <text {...text} y={twoLines ? C + fontSize * 0.55 : C} fontSize={twoLines ? fontSize * 0.8 : fontSize} fill="#cbd5e1" textDecoration="line-through">
          {short(title, twoLines ? (n > 12 ? 7 : 9) : maxChars - 2)}
        </text>
      )}
    </>
  );
}

/**
 * ルーレットの盤面。rotation(度)だけ時計回りに回した状態で描く。針は真上に固定。
 * 項目 i は真上から時計回りに i 番目の区画になる。
 */
export default function WheelSvg({
  items, excludedIds, rotation, transitionMs, highlightId, rotorRef, takenBy = {}, takenLabel = 'off', icons = {},
}: {
  items: WheelItem[];
  excludedIds: string[];
  rotation: number;
  transitionMs: number;
  /** 止まった項目(強調する) */
  highlightId?: string;
  /** 回る部分。効果音のために、いまの角度を読み取る */
  rotorRef?: React.Ref<SVGGElement>;
  /** 項目の ID → 引いた人の名前。グレーの項目に出す */
  takenBy?: Record<string, string[]>;
  takenLabel?: TakenLabel;
  icons?: PlayerIcons;
}) {
  const n = items.length;
  const seg = n > 0 ? 360 / n : 360;
  const { fontSize, maxChars } = labelStyle(n);
  // 止まった項目は、選ばれた扱い(グレー)になっていても色を残して見せる
  const excluded = new Set(excludedIds.filter(id => id !== highlightId));

  return (
    <div className="wheel-board" style={{ position: 'relative', aspectRatio: '1 / 1', margin: '0 auto' }}>
      {/* 針 */}
      <svg viewBox="0 0 40 40" style={{ position: 'absolute', left: '50%', top: '-6px', width: '40px', transform: 'translateX(-50%)', zIndex: 2, filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.35))' }} aria-hidden>
        <path d="M20 38 L6 6 Q20 0 34 6 Z" fill="#dc2626" stroke="#fff" strokeWidth="2" />
      </svg>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ width: '100%', height: '100%', display: 'block' }} role="img" aria-label="ルーレット">
        <circle cx={C} cy={C} r={R + 6} fill="#1e293b" />
        <g
          ref={rotorRef}
          style={{
            transform: `rotate(${rotation}deg)`,
            transformOrigin: `${C}px ${C}px`,
            transition: transitionMs > 0 ? `transform ${transitionMs}ms cubic-bezier(0.12, 0.7, 0.12, 1)` : 'none',
          }}
        >
          {n === 0 ? (
            <circle cx={C} cy={C} r={R} fill="#f1f5f9" />
          ) : n === 1 ? (
            <circle cx={C} cy={C} r={R} fill={segmentColors(items[0], 0).bg} />
          ) : (
            items.map((item, i) => {
              const { bg } = segmentColors(item, i);
              const off = excluded.has(item.id);
              return (
                <g key={item.id}>
                  <path d={slicePath(i * seg, (i + 1) * seg)} fill={off ? '#94a3b8' : bg} stroke="#ffffff" strokeWidth={n > 48 ? 0.5 : 1.5} opacity={off ? 0.45 : 1} />
                  {highlightId === item.id && (
                    <path d={slicePath(i * seg, (i + 1) * seg)} fill="none" stroke="#facc15" strokeWidth={4} />
                  )}
                </g>
              );
            })
          )}
          {items.map((item, i) => {
            const { text } = segmentColors(item, i);
            const off = excluded.has(item.id);
            const mid = (i + 0.5) * seg;
            const label = short(item.title, maxChars);
            const names = off && takenLabel !== 'off' ? takenBy[item.id] : undefined;
            if (names?.length) {
              return (
                <g key={`t-${item.id}`} transform={`rotate(${mid - 90} ${C} ${C})`}>
                  <title>{`${item.title}(${names.join('、')})`}</title>
                  <TakenItem title={item.title} names={names} icons={icons} mode={takenLabel} n={n} />
                </g>
              );
            }
            return (
              <text
                key={`t-${item.id}`}
                x={C + R - 12}
                y={C}
                transform={`rotate(${mid - 90} ${C} ${C})`}
                textAnchor="end"
                dominantBaseline="central"
                fontSize={fontSize}
                fontWeight={700}
                fill={off ? '#cbd5e1' : text}
                textDecoration={off ? 'line-through' : undefined}
                style={{ fontFamily: 'inherit' }}
              >
                {label}
              </text>
            );
          })}
        </g>
        <circle cx={C} cy={C} r={22} fill="#1e293b" stroke="#fff" strokeWidth={3} />
        <text x={C} y={C} textAnchor="middle" dominantBaseline="central" fontSize={16} fill="#fff">🎡</text>
      </svg>
    </div>
  );
}
