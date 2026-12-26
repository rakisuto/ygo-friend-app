'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './CardStage.module.css';

const ROWS = 3;
/** つなぎ目なく流し続けるために、同じ列を並べる数 */
const COPIES = 3;
/** 終わりの何ミリ秒を、候補を並べて選ぶ演出にするか */
const FINAL_MS = 3500;
/** 光が当たりのカードで止まってから、大きく出すまでの時間 */
const LOCK_MS = 700;

/** カード1枚。画像を読み込むまでは裏面を出す */
function CardFace({ cid, name = '', className = '' }: { cid?: number; name?: string; className?: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <span className={`${styles.card} ${className}`}>
      {cid !== undefined && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/cards/${cid}/image`} alt={name} onLoad={() => setLoaded(true)} style={{ opacity: loaded ? 1 : 0 }} />
      )}
    </span>
  );
}

/**
 * 全カードから引くときの演出。カードが斜めに流れたあと、候補をすべて並べ、
 * 光が候補の間を移って当たりで止まり、その1枚が中央に大きく出る。
 * cids を渡さなければ、裏向きのカードを流す
 */
export default function CardStage({ cids, drawing, remainingMs, winner, onStep }: {
  /** 候補のカード(当たりも含む) */
  cids: number[];
  drawing: boolean;
  /** 抽選が終わるまでの時間。まだ決まっていなければ渡さない(流し続ける) */
  remainingMs?: number;
  /** 当たりのカード。抽選が終わるまでは大きく出さない */
  winner?: { cid: number; name: string };
  /** 光が次の候補に移るたびに呼ぶ(効果音用) */
  onStep?: () => void;
}) {
  const cards: (number | undefined)[] = cids.length >= ROWS ? cids : Array.from({ length: 12 }, () => undefined);
  const perRow = Math.floor(cards.length / ROWS);
  const winnerIndex = winner ? cids.indexOf(winner.cid) : -1;

  /** 光っている候補。null なら、まだ流している */
  const [lit, setLit] = useState<number | null>(null);
  const stepRef = useRef(onStep);
  stepRef.current = onStep;
  useEffect(() => {
    setLit(null);
    if (!drawing || remainingMs === undefined || winnerIndex < 0) return;
    const endAt = performance.now() + remainingMs - LOCK_MS;
    const duration = Math.max(1, Math.min(FINAL_MS, remainingMs) - LOCK_MS);
    // 2周してから、当たりの位置で止まる。だんだん遅くなる
    const steps = cids.length * 2 + winnerIndex;
    let last = -1;
    const timer = setInterval(() => {
      const t = 1 - (endAt - performance.now()) / duration;
      if (t < 0) return;
      const step = t >= 1 ? steps : Math.floor((1 - (1 - t) ** 2) * steps);
      if (step !== last) {
        last = step;
        setLit(step % cids.length);
        stepRef.current?.();
      }
      if (t >= 1) clearInterval(timer);
    }, 30);
    return () => clearInterval(timer);
    // cids は winnerIndex と一緒に変わる
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing, remainingMs, winner?.cid, winnerIndex]);

  const shown = drawing ? undefined : winner;
  const lineUp = shown !== undefined || (drawing && lit !== null);
  const from = { '--x': `${((winnerIndex % perRow) - (perRow - 1) / 2) * 24}%`, '--y': `${(Math.floor(winnerIndex / perRow) - (ROWS - 1) / 2) * 32}%` };

  return (
    <div className={`wheel-board ${styles.stage}`} role="img" aria-label={shown ? shown.name : drawing ? 'カードを抽選中' : '全カードの抽選'}>
      {lineUp ? (
        <div className={`${styles.finalists} ${shown ? styles.dim : ''}`} style={{ gridTemplateColumns: `repeat(${perRow}, 22%)` }} aria-hidden="true">
          {cards.map((cid, i) => <CardFace key={`${i}-${cid}`} cid={cid} className={shown || lit === i ? styles.lit : styles.unlit} />)}
        </div>
      ) : (
        <div className={`${styles.rows} ${drawing ? styles.fast : ''}`} aria-hidden="true">
          {Array.from({ length: ROWS }, (_, r) => {
            const row = cards.slice(r * perRow, (r + 1) * perRow);
            return (
              <div key={r} className={styles.row}>
                {Array.from({ length: COPIES }, (_, c) => row.map((cid, i) => <CardFace key={`${c}-${i}-${cid}`} cid={cid} />))}
              </div>
            );
          })}
        </div>
      )}
      {shown && (
        <div key={shown.cid} className={styles.result} style={from as React.CSSProperties}>
          <CardFace cid={shown.cid} name={shown.name} />
        </div>
      )}
    </div>
  );
}
