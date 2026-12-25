'use client';

import { useCallback, useState } from 'react';
import { Button, Card } from './admin-ui';

type Request = { text: string; okLabel: string; danger: boolean; resolve: (ok: boolean) => void };

/**
 * 画面の中に出す確認。ブラウザの confirm() は、「ダイアログを表示しない」にされていたり
 * アプリ内ブラウザだったりすると何も出ずに中止されるため、大事な操作ではこちらを使う。
 */
export function useConfirm() {
  const [request, setRequest] = useState<Request | null>(null);
  const ask = useCallback((text: string, { okLabel = 'OK', danger = false } = {}) =>
    new Promise<boolean>(resolve => setRequest({ text, okLabel, danger, resolve })), []);
  const answer = (ok: boolean) => {
    request?.resolve(ok);
    setRequest(null);
  };
  const dialog = request && (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="確認"
      onKeyDown={e => e.key === 'Escape' && answer(false)}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1300, padding: '1rem' }}
    >
      <Card style={{ maxWidth: '440px', width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
        <p style={{ fontSize: '0.9375rem', color: '#1e293b', lineHeight: 1.8, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{request.text}</p>
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
          <Button variant="outline" onClick={() => answer(false)}>キャンセル</Button>
          <Button variant={request.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>{request.okLabel}</Button>
        </div>
      </Card>
    </div>
  );
  return { ask, dialog };
}
