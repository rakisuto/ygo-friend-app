import { cardPageUrl, type CardRef } from '@/lib/cards/types';

/** 遊戯王カードの画像・カード名・テキスト。文字色は置いた場所に合わせる。showName を false にすると、カード名は画像の説明にだけ使う。imageWidth を 0 にすると画像を出さない */
export default function CardDetail({ card, name, text, showName = true, imageWidth = 160 }: { card: CardRef; name: string; text: string; showName?: boolean; imageWidth?: number }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', justifyContent: 'center', alignItems: 'flex-start', textAlign: 'left' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {imageWidth > 0 && <img
        key={card.cid}
        src={`/api/cards/${card.cid}/image`}
        alt={name}
        style={{ width: imageWidth, maxWidth: '100%', aspectRatio: '200 / 290', objectFit: 'contain', borderRadius: '6px', flexShrink: 0, background: '#e2e8f0', color: '#475569', fontSize: '0.8125rem' }}
      />}
      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
        {showName && <div style={{ fontSize: '1.25rem', fontWeight: 800, lineHeight: 1.4, overflowWrap: 'anywhere', marginBottom: '8px' }}>{name}</div>}
        <p style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.7 }}>{text}</p>
        <a href={cardPageUrl(card.cid)} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: '8px', fontSize: '0.75rem', color: 'inherit', textDecoration: 'underline' }}>
          公式カードデータベースで見る
        </a>
      </div>
    </div>
  );
}
