'use client';

import { useEffect, useState } from 'react';
import { setBgmVolume, startBgm, stopBgm, unlockAudio } from './sound';

const ON_KEY = 'ygo:bgm';
const VOLUME_KEY = 'ygo:bgmVolume';

/** BGM のオン・オフと音量(端末ごとに覚える)。何人もの端末で同時に鳴らないよう、最初はオフ */
export default function BgmControl() {
  const [on, setOn] = useState(false);
  const [volume, setVolume] = useState(50);

  useEffect(() => {
    setOn(localStorage.getItem(ON_KEY) === 'on');
    const saved = Number(localStorage.getItem(VOLUME_KEY) ?? 50);
    if (saved >= 0 && saved <= 100) setVolume(saved);
  }, []);
  useEffect(() => setBgmVolume(volume / 100), [volume]);
  useEffect(() => {
    if (!on) return;
    startBgm();
    // ページを開き直したときは、画面を一度タップするまで鳴らせない
    window.addEventListener('pointerdown', unlockAudio);
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      stopBgm();
    };
  }, [on]);

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
      {on && (
        <input
          type="range" min={0} max={100} step={5} value={volume} aria-label="BGMの音量"
          onChange={e => {
            setVolume(Number(e.target.value));
            localStorage.setItem(VOLUME_KEY, e.target.value);
          }}
          style={{ width: '90px' }}
        />
      )}
      <button
        type="button"
        aria-pressed={on}
        onClick={() => {
          unlockAudio();
          setOn(!on);
          localStorage.setItem(ON_KEY, on ? 'off' : 'on');
        }}
        style={{
          border: '1px solid #cbd5e1', borderRadius: '999px', padding: '6px 14px', minHeight: '36px', cursor: 'pointer', fontFamily: 'inherit',
          background: on ? '#eff6ff' : '#fff', color: on ? '#1d4ed8' : '#64748b', fontSize: '0.8125rem', fontWeight: 700,
        }}
      >
        {on ? '🎵 BGMオン' : '🎵 BGMオフ'}
      </button>
    </span>
  );
}
