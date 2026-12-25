'use client';

import { useEffect, useState } from 'react';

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

/** API を呼ぶ。エラー時はメッセージを投げる */
export async function adminFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...((options.headers as Record<string, string>) ?? {}) },
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? `エラーが発生しました (HTTP ${res.status})`);
  return data as T;
}

const OPERATOR_KEY = 'ygo:operator';

/** ルーレット・チーム分けの画面で、操作パネルを開いているか(端末ごとに覚える) */
export function useOperatorPanel(): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(false);
  // 大会の管理画面から来たとき(?operate=1)は、最初から開いておく
  useEffect(() => setOpen(localStorage.getItem(OPERATOR_KEY) === 'open' || new URLSearchParams(window.location.search).has('operate')), []);
  const update = (next: boolean) => {
    setOpen(next);
    if (next) localStorage.setItem(OPERATOR_KEY, 'open');
    else localStorage.removeItem(OPERATOR_KEY);
  };
  return [open, update];
}

export function OperatorPanelButton({ open, onChange }: { open: boolean; onChange: (open: boolean) => void }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <button
        type="button"
        onClick={() => onChange(!open)}
        aria-expanded={open}
        style={{ background: 'none', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '8px 16px', color: '#475569', fontSize: '0.8125rem', fontFamily: 'inherit', cursor: 'pointer' }}
      >
        {open ? '▲ 操作パネルを閉じる' : '🎛️ 操作パネルを開く'}
      </button>
    </div>
  );
}
