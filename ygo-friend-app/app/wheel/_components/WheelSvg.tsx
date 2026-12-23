'use client';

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

/**
 * ルーレットの盤面。rotation(度)だけ時計回りに回した状態で描く。針は真上に固定。
 * 項目 i は真上から時計回りに i 番目の区画になる。
 */
export default function WheelSvg({
  items, excludedIds, rotation, transitionMs, highlightId, rotorRef,
}: {
  items: WheelItem[];
  excludedIds: string[];
  rotation: number;
  transitionMs: number;
  /** 止まった項目(強調する) */
  highlightId?: string;
  /** 回る部分。効果音のために、いまの角度を読み取る */
  rotorRef?: React.Ref<SVGGElement>;
}) {
  const n = items.length;
  const seg = n > 0 ? 360 / n : 360;
  const { fontSize, maxChars } = labelStyle(n);
  // 止まった項目は、選ばれた扱い(グレー)になっていても色を残して見せる
  const excluded = new Set(excludedIds.filter(id => id !== highlightId));

  return (
    <div style={{ position: 'relative', width: 'min(92vw, 440px)', aspectRatio: '1 / 1', margin: '0 auto' }}>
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
            const label = item.title.length > maxChars ? `${item.title.slice(0, maxChars - 1)}…` : item.title;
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
                fill={off ? '#475569' : text}
                opacity={off ? 0.6 : 1}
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
