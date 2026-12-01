// 効果音（アプリの中で合成して作る。ファイル不要・著作権の心配なし）
const SR = 22050;

function make(sec) { return new Float32Array(Math.ceil(sec * SR)); }

// 音を足しこむ：f は周波数（数値 または 時間→周波数の関数）
function tone(b, t0, dur, f, { amp = 0.5, decay = 5, attack = 0.004, harm = [1], vib = 0 } = {}) {
  const s0 = Math.floor(t0 * SR);
  const n = Math.min(b.length - s0, Math.floor(dur * SR));
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let fr = typeof f === 'function' ? f(t) : f;
    if (vib) fr *= 1 + 0.02 * Math.sin(2 * Math.PI * vib * t);
    ph += 2 * Math.PI * fr / SR;
    let v = 0;
    for (let h = 0; h < harm.length; h++) v += harm[h] * Math.sin(ph * (h + 1));
    const env = Math.min(1, t / attack) * Math.exp(-t * decay) * Math.min(1, (n - i) / (SR * 0.01));
    b[s0 + i] += amp * env * v;
  }
}

// 雑音（手拍子・すずなど）
let seed = 12345;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; }
function noise(b, t0, dur, { amp = 0.5, decay = 30, hp = 0.6 } = {}) {
  const s0 = Math.floor(t0 * SR);
  const n = Math.min(b.length - s0, Math.floor(dur * SR));
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const x = rnd();
    const y = x - hp * prev; prev = x; // 高い音を強める
    b[s0 + i] += amp * y * Math.exp(-t * decay);
  }
}

const note = (m) => 440 * 2 ** ((m - 69) / 12);

export const EFFECTS = [
  { id: 'pinpon', name: 'ピンポン', make() {
    const b = make(1.3);
    tone(b, 0, 1.0, note(79), { amp: 0.5, decay: 3, harm: [1, 0.25] });
    tone(b, 0.32, 1.0, note(76), { amp: 0.5, decay: 3, harm: [1, 0.25] });
    return b;
  } },
  { id: 'kirakira', name: 'キラキラ', make() {
    const b = make(1.2);
    [84, 88, 91, 96, 100, 103].forEach((m, i) => tone(b, i * 0.07, 0.8, note(m), { amp: 0.28, decay: 5, harm: [1, 0.1] }));
    return b;
  } },
  { id: 'poyon', name: 'ぽよん', make() {
    const b = make(0.8);
    tone(b, 0, 0.75, (t) => 170 + 380 * Math.sin(Math.min(1, t / 0.6) * Math.PI) * Math.exp(-t * 1.2), { amp: 0.6, decay: 3.5, harm: [1, 0.2], vib: 9 });
    return b;
  } },
  { id: 'taiko', name: 'たいこ', make() {
    const b = make(1.0);
    for (const t0 of [0, 0.32]) {
      tone(b, t0, 0.6, (t) => 55 + 110 * Math.exp(-t * 18), { amp: 0.9, decay: 7, harm: [1, 0.3] });
      noise(b, t0, 0.05, { amp: 0.2, decay: 60, hp: 0 });
    }
    return b;
  } },
  { id: 'hakushu', name: 'はくしゅ', make() {
    const b = make(1.5);
    seed = 99;
    for (let i = 0; i < 14; i++) noise(b, i * 0.085 + Math.abs(rnd()) * 0.03, 0.08, { amp: 0.5 + Math.abs(rnd()) * 0.3, decay: 45, hp: 0.85 });
    return b;
  } },
  { id: 'fanfare', name: 'ファンファーレ', make() {
    const b = make(1.4);
    const harm = [1, 0.45, 0.3, 0.15, 0.1];
    [[72, 0, 0.15], [76, 0.15, 0.15], [79, 0.3, 0.15], [84, 0.45, 0.9]].forEach(([m, t0, d]) => tone(b, t0, d, note(m), { amp: 0.3, decay: d > 0.5 ? 1.5 : 4, attack: 0.02, harm, vib: d > 0.5 ? 5 : 0 }));
    return b;
  } },
  { id: 'suzu', name: 'すず', make() {
    const b = make(1.4);
    seed = 7;
    for (let k = 0; k < 4; k++) {
      const t0 = k * 0.16;
      for (const f of [2600, 3900, 5200]) tone(b, t0, 0.9, f * (1 + 0.02 * rnd()), { amp: 0.12, decay: 6 });
      noise(b, t0, 0.04, { amp: 0.12, decay: 80, hp: 0.95 });
    }
    return b;
  } },
  { id: 'hyuun', name: 'ひゅーん', make() {
    const b = make(0.9);
    tone(b, 0, 0.85, (t) => 300 * 2 ** (t * 3.2), { amp: 0.4, decay: 1.5, attack: 0.05 });
    return b;
  } },
  { id: 'piyopiyo', name: 'ぴよぴよ', make() {
    const b = make(1.0);
    for (const t0 of [0, 0.16, 0.5, 0.66]) tone(b, t0, 0.11, (t) => 2200 + 1400 * Math.min(1, t / 0.06), { amp: 0.35, decay: 14, attack: 0.01 });
    return b;
  } },
  { id: 'puppu', name: 'ぷっぷー', make() {
    const b = make(1.1);
    const harm = [1, 0.6, 0.4, 0.25, 0.15];
    tone(b, 0, 0.14, 392, { amp: 0.3, decay: 3, attack: 0.01, harm });
    tone(b, 0.2, 0.14, 392, { amp: 0.3, decay: 3, attack: 0.01, harm });
    tone(b, 0.4, 0.65, 392, { amp: 0.3, decay: 1.2, attack: 0.01, harm });
    return b;
  } },
];

const cache = new Map();
// 効果音の音（AudioBuffer）を作る。作ったものは使い回す
export function effectBuffer(ctx, id) {
  if (cache.has(id)) return cache.get(id);
  const def = EFFECTS.find((e) => e.id === id);
  if (!def) return null;
  const data = def.make();
  let peak = 0;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  const g = peak > 0 ? 0.8 / peak : 1;
  const ab = ctx.createBuffer(1, data.length, SR);
  const ch = ab.getChannelData(0);
  for (let i = 0; i < data.length; i++) ch[i] = data[i] * g;
  cache.set(id, ab);
  return ab;
}
