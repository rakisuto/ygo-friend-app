import { PlayerIconsProvider } from '@/app/components/PlayerName';

export default function Admin202701Layout({ children }: { children: React.ReactNode }) {
  return <PlayerIconsProvider>{children}</PlayerIconsProvider>;
}
