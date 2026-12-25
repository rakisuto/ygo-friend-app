'use client';

import { useEffect, useState } from 'react';
import type { DeckImageLayer } from '@/app/tournament/types';

export type PlayerIcons = Record<string, DeckImageLayer[]>;

/** プレイヤー名 → アイコン(メンバー設定で選んだ画像)。画面を開いたときに1回だけ読み込む */
export function usePlayerIcons(): PlayerIcons {
  const [icons, setIcons] = useState<PlayerIcons>({});
  useEffect(() => {
    fetch('/api/restriction/members/icons', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : {}))
      .then(setIcons)
      .catch(() => {});
  }, []);
  return icons;
}

/** 丸いアイコン。画像を選んでいなければ名前の頭文字を出す。名前は必ずそばに文字でも出すこと */
export default function PlayerIcon({ name, layers, size = 32 }: { name: string; layers?: DeckImageLayer[]; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size, height: size, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        background: layers ? '#0f172a' : '#e2e8f0', color: '#475569', fontSize: size * 0.45, fontWeight: 800, lineHeight: 1, border: '1px solid rgba(148,163,184,0.6)', boxSizing: 'border-box',
      }}
    >
      {layers
        ? layers.map((layer, i) => (
            <span key={i} style={{ position: 'relative', flex: 1, height: '100%', overflow: 'hidden' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={layer.imageUrl}
                alt=""
                style={{ position: 'absolute', height: `${layer.scale}%`, width: 'auto', maxWidth: 'none', maxHeight: 'none', left: `${layer.offsetX}%`, top: `${layer.offsetY}%`, transform: 'translate(-50%, -50%)' }}
              />
            </span>
          ))
        : Array.from(name.trim())[0] ?? '?'}
    </span>
  );
}
