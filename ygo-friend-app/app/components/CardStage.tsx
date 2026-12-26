'use client';

import { useState } from 'react';
import styles from './CardStage.module.css';

const ROWS = 3;
/** つなぎ目なく流し続けるために、同じ列を並べる数 */
const COPIES = 3;

/** カード1枚。画像を読み込むまでは裏面を出す */
function CardFace({ cid, name = '' }: { cid?: number; name?: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <span className={styles.card}>
      {cid !== undefined && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/cards/${cid}/image`} alt={name} onLoad={() => setLoaded(true)} style={{ opacity: loaded ? 1 : 0 }} />
      )}
    </span>
  );
}

/**
 * 全カードから引くときの演出。カードが斜めに流れ続け、決まったら1枚が中央に大きく出る。
 * cids を渡さなければ、裏向きのカードを流す
 */
export default function CardStage({ cids, drawing, result }: {
  cids: number[];
  /** 抽選中(速く流す) */
  drawing: boolean;
  result?: { cid: number; name: string };
}) {
  const cards: (number | undefined)[] = cids.length >= ROWS ? cids : Array.from({ length: 12 }, () => undefined);
  const perRow = Math.floor(cards.length / ROWS);
  const shown = drawing ? undefined : result;
  return (
    <div className={`wheel-board ${styles.stage}`} role="img" aria-label={shown ? shown.name : drawing ? 'カードを抽選中' : '全カードの抽選'}>
      <div className={`${styles.rows} ${drawing ? styles.fast : ''} ${shown ? styles.dim : ''}`} aria-hidden="true">
        {Array.from({ length: ROWS }, (_, r) => {
          const row = cards.slice(r * perRow, (r + 1) * perRow);
          return (
            <div key={r} className={styles.row}>
              {Array.from({ length: COPIES }, (_, c) => row.map((cid, i) => <CardFace key={`${c}-${i}-${cid}`} cid={cid} />))}
            </div>
          );
        })}
      </div>
      {shown && (
        <div key={shown.cid} className={styles.result}>
          <CardFace cid={shown.cid} name={shown.name} />
        </div>
      )}
    </div>
  );
}
