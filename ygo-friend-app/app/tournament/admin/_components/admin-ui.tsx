'use client';

import { useState } from 'react';

// 縛りルール関連の管理画面で使う共通部品

export function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      style={{
        background: '#fff', borderRadius: '12px', border: '1px solid #e2e8f0',
        boxShadow: '0 1px 6px rgba(0,0,0,0.07)', padding: '20px', ...style,
      }}
    >
      {children}
    </div>
  );
}

type Variant = 'primary' | 'secondary' | 'danger' | 'outline' | 'ghost';

const VARIANTS: Record<Variant, React.CSSProperties> = {
  primary: { background: '#2563eb', color: '#fff', border: '1px solid #2563eb' },
  secondary: { background: '#16a34a', color: '#fff', border: '1px solid #16a34a' },
  danger: { background: '#dc2626', color: '#fff', border: '1px solid #dc2626' },
  outline: { background: '#fff', color: '#334155', border: '1px solid #cbd5e1' },
  ghost: { background: 'transparent', color: '#64748b', border: '1px solid transparent' },
};

export function Button({
  children, onClick, disabled, variant = 'primary', style, type = 'button',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: Variant;
  style?: React.CSSProperties;
  type?: 'button' | 'submit';
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{
        minHeight: '40px', padding: '8px 16px', borderRadius: '8px',
        fontWeight: 700, fontSize: '0.875rem', cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.55 : 1, whiteSpace: 'nowrap', ...VARIANTS[variant], ...style,
      }}
    >
      {children}
    </button>
  );
}

export const inputStyle: React.CSSProperties = {
  width: '100%', minHeight: '40px', padding: '8px 12px', borderRadius: '8px',
  border: '1px solid #d1d5db', fontSize: '0.9375rem', color: '#1e293b', background: '#fff',
  boxSizing: 'border-box',
};

export function Message({ text, kind }: { text: string; kind: 'error' | 'success' | 'info' }) {
  if (!text) return null;
  const colors = {
    error: { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
    success: { bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' },
    info: { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  }[kind];
  return (
    <div style={{ padding: '10px 14px', borderRadius: '8px', background: colors.bg, color: colors.color, border: `1px solid ${colors.border}`, fontSize: '0.875rem', whiteSpace: 'pre-wrap' }}>
      {text}
    </div>
  );
}

/** 管理者 PIN の入力。正しい PIN が入るまで children を出さない */
export function usePinGate() {
  const [pin, setPin] = useState('');
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const submit = async () => {
    const value = input.trim();
    if (!value) return;
    setChecking(true);
    try {
      const res = await fetch('/api/admin/verify', { method: 'POST', headers: { 'x-admin-pin': value } });
      if (res.ok) {
        setPin(value);
        setError('');
      } else if (res.status === 401) {
        setError('PINが正しくありません');
      } else {
        // 500: サーバーに ADMIN_PIN が設定されていない(プレビュー環境で環境変数が無い場合など)
        const data = await res.json().catch(() => ({}));
        setError(
          data?.error === 'ADMIN_PIN is not configured on the server'
            ? 'サーバーに管理者PIN(環境変数 ADMIN_PIN)が設定されていません。Vercel の環境変数の設定を確認してください'
            : `PINを確認できませんでした (HTTP ${res.status})`
        );
      }
    } catch {
      setError('通信に失敗しました');
    } finally {
      setChecking(false);
    }
  };

  const logout = () => {
    setPin('');
    setInput('');
    setError('PINが正しくありません。もう一度入力してください');
  };

  /** PIN 付きで API を呼ぶ。エラー時はメッセージを投げる */
  const adminFetch = async <T,>(url: string, options: RequestInit = {}): Promise<T> => {
    const res = await fetch(url, {
      ...options,
      headers: { 'Content-Type': 'application/json', 'x-admin-pin': pin, ...((options.headers as Record<string, string>) ?? {}) },
      cache: 'no-store',
    });
    if (res.status === 401) {
      logout();
      throw new Error('PINが正しくありません');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error ?? `エラーが発生しました (HTTP ${res.status})`);
    return data as T;
  };

  const gate = (
    <main style={{ maxWidth: '400px', margin: '0 auto', padding: '3rem 1.5rem' }}>
      <Card>
        <h1 style={{ fontSize: '1.125rem', fontWeight: 700, color: '#1e293b', marginBottom: '16px' }}>🔐 管理者PINを入力</h1>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <input
            type="password"
            inputMode="numeric"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && submit()}
            placeholder="PIN"
            style={inputStyle}
            autoFocus
          />
          <Message text={error} kind="error" />
          <Button onClick={submit} disabled={checking || !input.trim()}>{checking ? '確認中...' : 'ログイン'}</Button>
        </div>
      </Card>
    </main>
  );

  return { pin, authed: Boolean(pin), gate, adminFetch };
}
