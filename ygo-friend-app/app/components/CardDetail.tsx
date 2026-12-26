import { cardPageUrl, type CardRef } from '@/lib/cards/types';

/** 遊戯王カードの画像・カード名・テキスト。文字色は置いた場所に合わせる。showName を false にすると、カード名は画像の説明にだけ使う */
export default function CardDetail({ card, name, text, showName = true, imageWidth = 160 }: { card: CardRef; name: string; text: string; showName?: boolean; imageWidth?: number }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', justifyContent: 'center', alignItems: 'flex-start', textAlign: 'left' }}>
      {card.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={card.cid} src={card.imageUrl} alt={name} style={{ width: imageWidth, maxWidth: '100%', height: 'auto', borderRadius: '6px', flexShrink: 0 }} />
      ) : (
        <div style={{ width: imageWidth, aspectRatio: '59 / 86', borderRadius: '6px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#e2e8f0', color: '#475569', fontSize: '0.8125rem' }}>画像なし</div>
      )}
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
