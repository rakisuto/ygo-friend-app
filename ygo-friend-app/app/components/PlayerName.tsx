'use client';

import { createContext, useContext } from 'react';
import PlayerIcon, { usePlayerIcons, type PlayerIcons } from './PlayerIcon';

const IconsContext = createContext<PlayerIcons | null>(null);

/** この中の PlayerName にアイコンを付ける。過去の大会と共通の部品を使うため、付けたい大会のページだけを囲む */
export function PlayerIconsProvider({ children }: { children: React.ReactNode }) {
  return <IconsContext.Provider value={usePlayerIcons()}>{children}</IconsContext.Provider>;
}

/** プレイヤー名。PlayerIconsProvider の中ではアイコンも付ける(外では名前の文字だけ) */
export default function PlayerName({ name, size = 22, stacked = false, children }: {
  name: string;
  size?: number;
  /** アイコンを名前の上に置く */
  stacked?: boolean;
  /** 名前の代わりに出す内容 */
  children?: React.ReactNode;
}) {
  const icons = useContext(IconsContext);
  if (!icons) return <>{children ?? name}</>;
  return (
    <span style={{ display: 'inline-flex', flexDirection: stacked ? 'column' : 'row', alignItems: 'center', gap: stacked ? '4px' : '6px', verticalAlign: 'middle', minWidth: 0, maxWidth: '100%' }}>
      <PlayerIcon name={name} layers={icons[name]} size={size} />
      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{children ?? name}</span>
    </span>
  );
}
