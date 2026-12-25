'use client';

import { BAR, noiseBuffer, scheduleBar } from './bgm';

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
  duckBgm(1.6);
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

/**
 * くじで決まったときの音(低い打撃 + 和音の「ジャン!」)。
 * final なら、最後の決定として「ジャ・ジャーン!」と長めに鳴らす
 */
export function playDecide(final = true): void {
  const c = audio();
  if (!c || c.state !== 'running') return;
  duckBgm(final ? 2.2 : 0.8);
  scheduleDecide(c, c.destination, c.currentTime + 0.02, final);
}

export function scheduleDecide(c: BaseAudioContext, out: AudioNode, at: number, final: boolean): void {
  const hits = final ? [{ t: at, length: 0.16, volume: 0.6 }, { t: at + 0.17, length: 1.5, volume: 1 }] : [{ t: at, length: 0.5, volume: 0.6 }];
  for (const { t, length, volume } of hits) {
    const env = (peak: number, seconds: number) => {
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak * volume, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      g.connect(out);
      return g;
    };
    // 打撃
    const boom = c.createOscillator();
    boom.frequency.setValueAtTime(170, t);
    boom.frequency.exponentialRampToValueAtTime(48, t + 0.22);
    boom.connect(env(0.35, 0.45));
    boom.start(t);
    boom.stop(t + 0.5);
    // シンバル
    const crash = c.createBufferSource();
    const high = c.createBiquadFilter();
    crash.buffer = noiseBuffer(c);
    high.type = 'highpass';
    high.frequency.value = 4500;
    crash.connect(high).connect(env(0.12, Math.min(length, 0.95)));
    crash.start(t);
    crash.stop(t + 1);
    // 和音(ニ長調)
    const bright = c.createBiquadFilter();
    bright.type = 'lowpass';
    bright.frequency.setValueAtTime(3200, t);
    bright.frequency.exponentialRampToValueAtTime(900, t + length);
    bright.connect(env(0.09, length));
    for (const freq of [146.83, 293.66, 440, 587.33, 739.99]) {
      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      osc.connect(bright);
      osc.start(t);
      osc.stop(t + length + 0.02);
    }
  }
}

// ── BGM ──
let bgm: { gain: GainNode; duck: GainNode; timer: ReturnType<typeof setInterval> } | null = null;
let bgmVolume = 0.5;
let stopTimer: ReturnType<typeof setTimeout> | undefined;
const bgmGain = () => bgmVolume * 1.4;

export function setBgmVolume(volume: number): void {
  bgmVolume = volume;
  if (bgm && ctx) bgm.gain.gain.setTargetAtTime(bgmGain(), ctx.currentTime, 0.05);
}

export function startBgm(): void {
  clearTimeout(stopTimer);
  const c = audio();
  if (!c || bgm) return;
  const gain = c.createGain();
  const duck = c.createGain();
  gain.gain.value = bgmGain();
  duck.connect(gain).connect(c.destination);
  let bar = 0;
  let next = c.currentTime + 0.1;
  const fill = () => {
    if (next < c.currentTime) next = c.currentTime + 0.1;
    while (next < c.currentTime + 1.5) {
      scheduleBar(c, duck, bar++, next);
      next += BAR;
    }
  };
  fill();
  bgm = { gain, duck, timer: setInterval(fill, 250) };
}

/** 止める。すぐに次の画面(続けて抽選など)で始まるときは、途切れさせずに続ける */
export function stopBgm(): void {
  clearTimeout(stopTimer);
  stopTimer = setTimeout(() => {
    if (!bgm || !ctx) return;
    clearInterval(bgm.timer);
    const { gain } = bgm;
    bgm = null;
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    setTimeout(() => gain.disconnect(), 800);
  }, 400);
}

/** 決まった瞬間の音が目立つように、BGM を少しの間だけ小さくする */
function duckBgm(seconds: number): void {
  if (!bgm || !ctx) return;
  const t = ctx.currentTime;
  bgm.duck.gain.cancelScheduledValues(t);
  bgm.duck.gain.setTargetAtTime(0.15, t, 0.03);
  bgm.duck.gain.setTargetAtTime(1, t + seconds, 0.5);
}
