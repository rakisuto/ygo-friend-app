'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { landingAngle } from '@/lib/wheel/logic';
import type { PublicWheel, WheelSpin } from '@/lib/wheel/types';
import { adminFetch } from '@/app/tournament/admin/_components/admin-ui';
import BgmControl from './BgmControl';
import type { TakenLabel } from './WheelSvg';
import { audioReady, playFanfare, playStart, playTick, unlockAudio } from './sound';

const SOUND_KEY = 'ygo:wheelSound';
const TAKEN_KEY = 'ygo:wheelTakenLabel';
const POLL_MS = 2000;
/** 止まったあと、次の人に切り替えずに結果を見せておく時間 */
const HOLD_MS = 5000;
const mod = (a: number, m: number) => ((a % m) + m) % m;

/**
 * ルーレットの状態の読み込みと、回転・効果音。
 * operating が true の画面(操作している人)が、止まったときに結果を大会へ反映する。
 */
export function useWheel(tournamentId: string, operating: boolean) {
  const [data, setData] = useState<PublicWheel | null>(null);
  const [loadError, setLoadError] = useState('');
  const [rotation, setRotation] = useState(0);
  const [transitionMs, setTransitionMs] = useState(0);
  const [spinning, setSpinning] = useState(false);
  /** 止まって結果を見せている回転 */
  const [shownSpin, setShownSpin] = useState<WheelSpin | null>(null);
  /** 自分の画面で止まった直後で、結果を見せている間 */
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const seenSpinId = useRef<string | null | undefined>(undefined);
  const rotationRef = useRef(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const operatingRef = useRef(false);
  operatingRef.current = operating;

  const base = `/api/wheel/${tournamentId}`;

  // 効果音(端末ごとにオン・オフを覚える。ブラウザの決まりで、画面を一度タップするまでは鳴らせない)
  const [soundOn, setSoundOn] = useState(true);
  const [audioOk, setAudioOk] = useState(false);
  const soundRef = useRef(true);
  soundRef.current = soundOn;
  const rotorRef = useRef<SVGGElement>(null);

  useEffect(() => {
    setSoundOn(localStorage.getItem(SOUND_KEY) !== 'off');
    const onTap = () => {
      if (!soundRef.current) return;
      unlockAudio();
      setTimeout(() => setAudioOk(audioReady()), 150);
    };
    window.addEventListener('pointerdown', onTap);
    return () => window.removeEventListener('pointerdown', onTap);
  }, []);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    if (next) {
      unlockAudio();
      setTimeout(() => setAudioOk(audioReady()), 150);
    }
  };

  const apply = useCallback(() => {
    adminFetch<PublicWheel>(`${base}/apply`, { method: 'POST' }).then(d => {
      setData(d);
      if (d.notifyError) setError(`Discord に通知できませんでした: ${d.notifyError}`);
    }).catch(e => setError(`結果を反映できませんでした: ${e instanceof Error ? e.message : String(e)}`));
  }, [base]);

  /** 新しい回転が来たら、残り時間で回して止める。読み込んだ時点で止まっていれば、その位置に置くだけ */
  const handleData = useCallback((next: PublicWheel) => {
    setData(next);
    const spin = next.current;
    const firstLoad = seenSpinId.current === undefined;
    if (!spin) {
      seenSpinId.current = null;
      return;
    }
    if (spin.id === seenSpinId.current) return;
    seenSpinId.current = spin.id;

    const index = spin.items.findIndex(i => i.id === spin.resultItemId);
    const target = landingAngle(spin.items.length, index, spin.offset);
    const remaining = spin.startedAt + spin.durationMs - next.serverNow;
    clearTimeout(stopTimer.current);
    clearTimeout(holdTimer.current);
    setHolding(false);

    if (firstLoad || remaining < 400) {
      rotationRef.current = target;
      setTransitionMs(0);
      setRotation(target);
      setSpinning(false);
      setShownSpin(spin);
      // 回している途中で画面を閉じたなどで、まだ反映されていなければここで反映する
      if (operatingRef.current && !spin.applied) setTimeout(apply, Math.max(0, remaining));
      return;
    }
    if (soundRef.current) playStart();
    const current = rotationRef.current;
    const to = current + spin.turns * 360 + mod(target - current, 360);
    rotationRef.current = to;
    setShownSpin(null);
    setSpinning(true);
    setTransitionMs(remaining);
    // 遷移の設定を先に反映してから回す
    requestAnimationFrame(() => requestAnimationFrame(() => setRotation(to)));
    stopTimer.current = setTimeout(() => {
      setSpinning(false);
      setShownSpin(spin);
      setHolding(true);
      holdTimer.current = setTimeout(() => setHolding(false), HOLD_MS);
      if (soundRef.current) playFanfare();
      // 操作している人の画面が止まったら、結果を大会の縛りルールに反映する
      if (operatingRef.current) apply();
    }, remaining);
  }, [apply]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(base, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? `HTTP ${res.status}`);
      handleData(json as PublicWheel);
      setLoadError('');
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '読み込みに失敗しました');
    }
  }, [base, handleData]);

  useEffect(() => {
    load();
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(stopTimer.current);
      clearTimeout(holdTimer.current);
    };
  }, [load]);

  // 回転中: 区切りが針を通過するたびに「カチッ」と鳴らす(盤面の実際の角度を読み取るので、減速に合わせて間隔が広がる)
  const spinItemCount = data?.current?.items.length ?? 0;
  useEffect(() => {
    if (!spinning || !soundOn || spinItemCount < 2) return;
    const seg = 360 / spinItemCount;
    let total = 0;
    let prev: number | null = null;
    let lastSlot: number | null = null;
    let lastTickAt = 0;
    let raf = 0;
    const loop = () => {
      const el = rotorRef.current;
      if (el) {
        const m = getComputedStyle(el).transform.match(/matrix\(([^,]+),\s*([^,]+)/);
        if (m) {
          const angle = (Math.atan2(parseFloat(m[2]), parseFloat(m[1])) * 180) / Math.PI;
          if (prev !== null) {
            let d = angle - prev;
            if (d > 180) d -= 360;
            if (d < -180) d += 360;
            total += d;
          }
          prev = angle;
          const slot = Math.floor(total / seg);
          const now = performance.now();
          // 速いときは鳴らしすぎないように間引く
          if (lastSlot !== null && slot !== lastSlot && now - lastTickAt > 35) {
            playTick();
            lastTickAt = now;
          }
          lastSlot = slot;
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [spinning, soundOn, spinItemCount]);

  const call = async (fn: () => Promise<PublicWheel>) => {
    setBusy(true);
    setError('');
    try {
      handleData(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return {
    base, data, loadError, rotation, transitionMs, rotorRef, spinning, shownSpin, setShownSpin, holding,
    busy, error, call, apply, soundOn, audioOk, toggleSound,
  };
}

const TAKEN_LABELS: Record<TakenLabel, string> = { both: 'アイコンと名前', icon: 'アイコンだけ', name: '名前だけ', off: '出さない' };

/** 引いた項目に、引いた人をどう出すか(端末ごとに覚える) */
export function useTakenLabel() {
  const [label, setLabel] = useState<TakenLabel>('both');
  useEffect(() => {
    const saved = localStorage.getItem(TAKEN_KEY);
    if (saved && saved in TAKEN_LABELS) setLabel(saved as TakenLabel);
  }, []);
  const change = (next: TakenLabel) => {
    setLabel(next);
    localStorage.setItem(TAKEN_KEY, next);
  };
  return [label, change] as const;
}

export function TakenLabelSelect({ value, onChange }: { value: TakenLabel; onChange: (v: TakenLabel) => void }) {
  return (
    <label style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', marginBottom: '10px', fontSize: '0.8125rem', color: '#64748b' }}>
      引いた人の表示
      <select value={value} onChange={e => onChange(e.target.value as TakenLabel)} style={{ minHeight: '36px', padding: '4px 10px', borderRadius: '999px', border: '1px solid #cbd5e1', background: '#fff', color: '#1e293b', fontSize: '0.8125rem', fontWeight: 700, fontFamily: 'inherit' }}>
        {Object.entries(TAKEN_LABELS).map(([k, text]) => <option key={k} value={k}>{text}</option>)}
      </select>
    </label>
  );
}

export function SoundToggle({ wheel }: { wheel: ReturnType<typeof useWheel> }) {
  const { soundOn, audioOk, toggleSound } = wheel;
  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
      {soundOn && !audioOk && <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>画面をタップすると音が出ます</span>}
      <BgmControl />
      <button
        type="button"
        onClick={toggleSound}
        aria-pressed={soundOn}
        style={{
          border: '1px solid #cbd5e1', borderRadius: '999px', padding: '6px 14px', minHeight: '36px', cursor: 'pointer',
          background: soundOn ? '#eff6ff' : '#fff', color: soundOn ? '#1d4ed8' : '#64748b', fontSize: '0.8125rem', fontWeight: 700, fontFamily: 'inherit',
        }}
      >
        {soundOn ? '🔊 効果音オン' : '🔇 効果音オフ'}
      </button>
    </div>
  );
}
