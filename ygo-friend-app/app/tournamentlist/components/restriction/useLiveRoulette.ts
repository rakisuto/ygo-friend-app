'use client';

import { useEffect, useRef, useState } from 'react';
import type { PublicRoulette } from '@/lib/roulette/types';

const LIVE_INTERVAL_MS = 3000; // 発表中
const IDLE_INTERVAL_MS = 20000; // 発表中でないとき(新しい抽選が始まったことに気づくため)

/**
 * 公開ページで抽選結果をリアルタイムに更新する。
 * WebSocket は使わず、発表中は約3秒ごと、それ以外は約20秒ごとに最新の状態を取りに行く。
 * タブが裏にある間は取りに行かない。
 */
export function useLiveRoulette(tournamentId: string, initial: PublicRoulette | null): PublicRoulette | null {
  const [data, setData] = useState<PublicRoulette | null>(initial);
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    const schedule = () => {
      const live = dataRef.current?.draws.some(d => d.status === 'live');
      timer = setTimeout(tick, live ? LIVE_INTERVAL_MS : IDLE_INTERVAL_MS);
    };
    const tick = async () => {
      if (cancelled) return;
      if (document.visibilityState === 'visible') {
        try {
          const res = await fetch(`/api/roulette/${tournamentId}`, { cache: 'no-store' });
          if (res.ok) {
            const next = (await res.json()) as PublicRoulette;
            if (!cancelled && next.updatedAt !== dataRef.current?.updatedAt) setData(next);
          }
        } catch {
          // 通信エラー時は次の回に再試行する
        }
      }
      if (!cancelled) schedule();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        clearTimeout(timer);
        tick();
      }
    };

    schedule();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [tournamentId]);

  return data;
}
