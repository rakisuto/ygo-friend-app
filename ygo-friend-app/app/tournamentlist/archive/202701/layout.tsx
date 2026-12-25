import CardBackground from '@/app/components/CardBackground';
import { PlayerIconsProvider } from '@/app/components/PlayerName';

export default function Tournament202701Layout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ position: 'relative', minHeight: '100vh' }}>
      <CardBackground />
      <div style={{ position: 'relative', zIndex: 2 }}>
        <PlayerIconsProvider>{children}</PlayerIconsProvider>
      </div>
    </div>
  );
}
