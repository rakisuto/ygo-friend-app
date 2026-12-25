'use client';

// 緊張感のある BGM(音源ファイルは使わず、Web Audio でその場で演奏する)
// ニ短調・112BPM・8小節の繰り返し。低音の刻み、心臓の鼓動のような打音、半音で揺れる高音でできている。

const BPM = 112;
const BEAT = 60 / BPM;
export const BAR = BEAT * 4;
export const LOOP_BARS = 8;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** 小節ごとの低音と和音(MIDI の音番号)。最後は Dm に戻りたくなる A7 */
const CHORDS: { bass: number; pad: number[] }[] = [
  { bass: 38, pad: [62, 65, 69] }, // Dm
  { bass: 38, pad: [62, 65, 69] },
  { bass: 34, pad: [62, 65, 70] }, // B♭
  { bass: 33, pad: [61, 64, 69] }, // A
  { bass: 38, pad: [62, 65, 69] }, // Dm
  { bass: 31, pad: [62, 67, 70] }, // Gm
  { bass: 34, pad: [62, 65, 70] }, // B♭
  { bass: 33, pad: [61, 67, 69] }, // A7
];

let noise: AudioBuffer | null = null;
export function noiseBuffer(c: BaseAudioContext): AudioBuffer {
  if (noise && noise.sampleRate === c.sampleRate) return noise;
  noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

function note(c: BaseAudioContext, out: AudioNode, o: { freq: number; at: number; length: number; type: OscillatorType; volume: number; attack?: number; bendTo?: number }) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.freq, o.at);
  if (o.bendTo) osc.frequency.exponentialRampToValueAtTime(o.bendTo, o.at + o.length * 0.6);
  gain.gain.setValueAtTime(0.0001, o.at);
  gain.gain.exponentialRampToValueAtTime(o.volume, o.at + (o.attack ?? 0.006));
  gain.gain.exponentialRampToValueAtTime(0.0001, o.at + o.length);
  osc.connect(gain).connect(out);
  osc.start(o.at);
  osc.stop(o.at + o.length + 0.02);
}

/** bar 小節目を at の時刻から演奏する */
export function scheduleBar(c: BaseAudioContext, out: AudioNode, bar: number, at: number) {
  const { bass, pad } = CHORDS[bar % LOOP_BARS];
  const soft = c.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.setValueAtTime(420, at);
  soft.frequency.linearRampToValueAtTime(bar % 4 === 3 ? 1300 : 750, at + BAR);
  soft.connect(out);

  for (let i = 0; i < 8; i++) {
    const t = at + (i * BEAT) / 2;
    // 低音の刻み(スマホの小さなスピーカーでも聞こえるよう、1オクターブ上も重ねる)
    note(c, soft, { freq: hz(bass), at: t, length: 0.24, type: 'sawtooth', volume: i % 4 === 0 ? 0.32 : 0.2 });
    note(c, soft, { freq: hz(bass + 12), at: t, length: 0.2, type: 'square', volume: 0.08 });
    // 時計のような細かい音
    const src = c.createBufferSource();
    const high = c.createBiquadFilter();
    const gain = c.createGain();
    src.buffer = noiseBuffer(c);
    high.type = 'highpass';
    high.frequency.value = 7000;
    gain.gain.setValueAtTime(i % 2 ? 0.05 : 0.025, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    src.connect(high).connect(gain).connect(out);
    src.start(t, (i * 0.11) % 0.9, 0.05);
  }
  // 鼓動(ドドッ、ドドッ)
  for (const beat of [0, 0.5, 2, 2.5]) {
    note(c, out, { freq: 120, bendTo: 48, at: at + beat * BEAT, length: 0.28, type: 'sine', volume: beat % 2 === 0 ? 0.34 : 0.2 });
  }
  // 和音は薄く伸ばす
  for (const p of pad) note(c, soft, { freq: hz(p), at, length: BAR * 1.02, type: 'sawtooth', volume: 0.035, attack: 0.5 });
  // 半音で揺れる高い音。後半の4小節だけ
  if (bar % LOOP_BARS >= 4) {
    [81, 82, 81, 77].forEach((m, i) => note(c, out, { freq: hz(m), at: at + i * BEAT, length: BEAT * 0.9, type: 'triangle', volume: 0.05 }));
  }
}
