import Navbar from '@/app/components/Navbar';

/** ルーレットのページの文字(Windows はメイリオ、iPhone・Mac はヒラギノ角ゴ、Android は Noto Sans JP) */
const RULES_FONT = '"Meiryo", "メイリオ", "Hiragino Kaku Gothic ProN", "Hiragino Sans", "Noto Sans JP", sans-serif';

export default function WheelLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontFamily: RULES_FONT, colorScheme: 'only light', backgroundColor: '#f8fafc', minHeight: '100vh', color: '#0f172a' }}>
      <Navbar />
      {children}
    </div>
  );
}
