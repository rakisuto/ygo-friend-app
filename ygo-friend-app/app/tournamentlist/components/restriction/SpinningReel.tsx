'use client';

import { useEffect, useState } from 'react';

/**
 * スロット風の演出。duration の間ルール名を高速で切り替え、最後に final を表示する。
 * 円形のホイールはルール名が長い・数が多いとスマホで読めないため、縦に流れるリール型にしている。
 */
export default function SpinningReel({
  names, final, duration, onDone,
}: {
  names: string[];
  final: string;
  duration: number;
  onDone?: () => void;
}) {
  const [current, setCurrent] = useState(names[0] ?? final);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (names.length === 0 || duration <= 0) {
      setDone(true);
      onDone?.();
      return;
    }
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const elapsed = Date.now() - start;
      if (elapsed >= duration) {
        setCurrent(final);
        setDone(true);
        onDone?.();
        return;
      }
      setCurrent(names[Math.floor(Math.random() * names.length)]);
      // 終わりに近づくほどゆっくりにする
      const progress = elapsed / duration;
      timer = setTimeout(step, 50 + progress * progress * 250);
    };
    step();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      style={{
        width: '100%', minHeight: '40px', padding: '9px 12px', borderRadius: '8px',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: done ? 'rgba(250,204,21,0.12)' : 'rgba(255,255,255,0.08)',
        border: `1px solid ${done ? 'rgba(250,204,21,0.4)' : 'rgba(255,255,255,0.2)'}`,
        color: done ? '#fde68a' : '#e2e8f0', fontWeight: 700, fontSize: '0.875rem',
        textAlign: 'center', overflow: 'hidden', overflowWrap: 'anywhere',
        transition: 'background 0.3s, border-color 0.3s',
      }}
      aria-live="polite"
    >
      {done ? `⛓️ ${current}` : `🎰 ${current}`}
    </div>
  );
}
