'use client';

// ルーレットの効果音(音源ファイルは使わず、Web Audio でその場で鳴らす)

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

/** 音を出せる状態にする(ブラウザの決まりで、画面をタップしたときなどに呼ぶ必要がある) */
export function unlockAudio(): void {
  const c = audio();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

export function audioReady(): boolean {
  return ctx?.state === 'running';
}

function tone(c: AudioContext, { freq, start, length, type, volume }: { freq: number; start: number; length: number; type: OscillatorType; volume: number }) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(c.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

/** 区切りが針を通過したときの「カチッ」 */
export function playTick(): void {
  const c = audio();
  if (!c || c.state !== 'running') return;
  tone(c, { freq: 1500, start: c.currentTime, length: 0.035, type: 'square', volume: 0.06 });
}

/** 止まったときのファンファーレ */
export function playFanfare(): void {
  const c = audio();
  if (!c || c.state !== 'running') return;
  const t = c.currentTime + 0.02;
  // ド・ミ・ソ・(高い)ド と和音
  [523.25, 659.25, 783.99].forEach((f, i) => tone(c, { freq: f, start: t + i * 0.11, length: 0.18, type: 'triangle', volume: 0.18 }));
  [1046.5, 783.99, 659.25].forEach(f => tone(c, { freq: f, start: t + 0.36, length: 0.9, type: 'triangle', volume: 0.12 }));
  tone(c, { freq: 2093, start: t + 0.36, length: 0.6, type: 'sine', volume: 0.05 });
}

/** 回し始めの音 */
export function playStart(): void {
  const c = audio();
  if (!c || c.state !== 'running') return;
  const t = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(220, t);
  osc.frequency.exponentialRampToValueAtTime(880, t + 0.25);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.06, t + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + 0.32);
}
