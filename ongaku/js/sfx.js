// 効果音（アプリの中で合成して作る。ファイル不要・著作権の心配なし）
// name：先生用の名前　label：児童の画面のボタンに出す短い言葉　cat：分類
const SR = 22050;

function make(sec) { return new Float32Array(Math.ceil(sec * SR)); }

// 音を足しこむ
//  f    … 周波数（数値 または 時間→周波数の関数）
//  env  … 'decay'（たたいた音のように消える）／ 'arch'（ふくらんで消える：鳴き声・汽笛など）
function tone(b, t0, dur, f, { amp = 0.5, decay = 5, attack = 0.004, harm = [1], vib = 0, vibDepth = 0.02, env = 'decay' } = {}) {
  const s0 = Math.floor(t0 * SR);
  const n = Math.min(b.length - s0, Math.floor(dur * SR));
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let fr = typeof f === 'function' ? f(t) : f;
    if (vib) fr *= 1 + vibDepth * Math.sin(2 * Math.PI * vib * t);
    ph += 2 * Math.PI * fr / SR;
    let v = 0;
    for (let h = 0; h < harm.length; h++) v += harm[h] * Math.sin(ph * (h + 1));
    let e;
    if (env === 'arch') e = Math.pow(Math.sin(Math.PI * Math.min(1, t / dur)), 0.5);
    else e = Math.min(1, t / attack) * Math.exp(-t * decay);
    e *= Math.min(1, (n - i) / (SR * 0.01));
    b[s0 + i] += amp * e * v;
  }
}

// 雑音（手拍子・すず・電車・飛行機など）
let seed = 12345;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; }
function noise(b, t0, dur, { amp = 0.5, decay = 30, hp = 0.6, lp = 0, env = 'decay' } = {}) {
  const s0 = Math.floor(t0 * SR);
  const n = Math.min(b.length - s0, Math.floor(dur * SR));
  let prev = 0; let low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let x = rnd();
    if (lp) { low += (x - low) * lp; x = low * 3; } // 低い音だけにする
    const y = x - hp * prev; prev = x; // 高い音を強める
    const e = env === 'arch' ? Math.sin(Math.PI * t / dur) : Math.exp(-t * decay);
    b[s0 + i] += amp * y * e;
  }
}

const note = (m) => 440 * 2 ** ((m - 69) / 12);
const BRASS = [1, 0.6, 0.45, 0.3, 0.2, 0.12];
const VOICE = [1, 0.7, 0.5, 0.35, 0.25, 0.15, 0.1];

export const CATS = { basic: 'いろいろな音', animal: 'どうぶつの鳴き声', vehicle: 'のりものの音' };

export const EFFECTS = [
  // ---- いろいろな音 ----
  { id: 'pinpon', cat: 'basic', name: 'ピンポン', label: 'ピンポン', make() {
    const b = make(1.3);
    tone(b, 0, 1.0, note(79), { amp: 0.5, decay: 3, harm: [1, 0.25] });
    tone(b, 0.32, 1.0, note(76), { amp: 0.5, decay: 3, harm: [1, 0.25] });
    return b;
  } },
  { id: 'kirakira', cat: 'basic', name: 'キラキラ', label: 'キラキラ', make() {
    const b = make(1.2);
    [84, 88, 91, 96, 100, 103].forEach((m, i) => tone(b, i * 0.07, 0.8, note(m), { amp: 0.28, decay: 5, harm: [1, 0.1] }));
    return b;
  } },
  { id: 'poyon', cat: 'basic', name: 'ぽよん', label: 'ぽよん', make() {
    const b = make(0.8);
    tone(b, 0, 0.75, (t) => 170 + 380 * Math.sin(Math.min(1, t / 0.6) * Math.PI) * Math.exp(-t * 1.2), { amp: 0.6, decay: 3.5, harm: [1, 0.2], vib: 9 });
    return b;
  } },
  { id: 'taiko', cat: 'basic', name: 'たいこ', label: 'ドンドン', make() {
    const b = make(1.0);
    for (const t0 of [0, 0.32]) {
      tone(b, t0, 0.6, (t) => 55 + 110 * Math.exp(-t * 18), { amp: 0.9, decay: 7, harm: [1, 0.3] });
      noise(b, t0, 0.05, { amp: 0.2, decay: 60, hp: 0 });
    }
    return b;
  } },
  { id: 'hakushu', cat: 'basic', name: 'はくしゅ', label: 'パチパチ', make() {
    const b = make(1.5);
    seed = 99;
    for (let i = 0; i < 14; i++) noise(b, i * 0.085 + Math.abs(rnd()) * 0.03, 0.08, { amp: 0.5 + Math.abs(rnd()) * 0.3, decay: 45, hp: 0.85 });
    return b;
  } },
  { id: 'fanfare', cat: 'basic', name: 'ファンファーレ', label: 'パンパカパーン', make() {
    const b = make(1.4);
    [[72, 0, 0.15], [76, 0.15, 0.15], [79, 0.3, 0.15], [84, 0.45, 0.9]].forEach(([m, t0, d]) => tone(b, t0, d, note(m), { amp: 0.3, decay: d > 0.5 ? 1.5 : 4, attack: 0.02, harm: BRASS, vib: d > 0.5 ? 5 : 0 }));
    return b;
  } },
  { id: 'suzu', cat: 'basic', name: 'すず', label: 'シャンシャン', make() {
    const b = make(1.4);
    seed = 7;
    for (let k = 0; k < 4; k++) {
      const t0 = k * 0.16;
      for (const f of [2600, 3900, 5200]) tone(b, t0, 0.9, f * (1 + 0.02 * rnd()), { amp: 0.12, decay: 6 });
      noise(b, t0, 0.04, { amp: 0.12, decay: 80, hp: 0.95 });
    }
    return b;
  } },
  { id: 'hyuun', cat: 'basic', name: 'ひゅーん', label: 'ひゅーん', make() {
    const b = make(0.9);
    tone(b, 0, 0.85, (t) => 300 * 2 ** (t * 3.2), { amp: 0.4, decay: 1.5, attack: 0.05 });
    return b;
  } },

  // ---- どうぶつの鳴き声（鳴き声に似せて合成した音） ----
  { id: 'inu', cat: 'animal', name: 'いぬ（ワンワン）', label: 'ワンワン', make() {
    const b = make(0.9);
    seed = 3;
    for (const t0 of [0, 0.34]) {
      tone(b, t0, 0.2, (t) => 330 + 260 * Math.exp(-t * 14), { amp: 0.5, decay: 9, attack: 0.008, harm: VOICE });
      noise(b, t0, 0.08, { amp: 0.15, decay: 40, hp: 0.3 });
    }
    return b;
  } },
  { id: 'neko', cat: 'animal', name: 'ねこ（ニャー）', label: 'ニャー', make() {
    const b = make(0.9);
    tone(b, 0, 0.8, (t) => 520 + 300 * Math.sin(Math.PI * Math.min(1, t / 0.55)) - 120 * Math.max(0, t - 0.55), { amp: 0.5, env: 'arch', harm: [1, 0.5, 0.35, 0.2, 0.1], vib: 6, vibDepth: 0.015 });
    return b;
  } },
  { id: 'ushi', cat: 'animal', name: 'うし（モー）', label: 'モー', make() {
    const b = make(1.4);
    tone(b, 0, 1.3, (t) => 125 - 15 * t, { amp: 0.55, env: 'arch', harm: [1, 0.9, 0.7, 0.5, 0.4, 0.3, 0.2, 0.15], vib: 4.5, vibDepth: 0.01 });
    return b;
  } },
  { id: 'zou', cat: 'animal', name: 'ぞう（パオーン）', label: 'パオーン', make() {
    const b = make(1.3);
    tone(b, 0, 1.2, (t) => 380 + 380 * Math.sin(Math.PI * Math.min(1, t / 0.5)) * (t < 0.5 ? 1 : 0.75) + (t >= 0.5 ? 260 : 0), { amp: 0.4, env: 'arch', harm: BRASS, vib: 7, vibDepth: 0.03 });
    return b;
  } },
  { id: 'kaeru', cat: 'animal', name: 'かえる（ゲロゲロ）', label: 'ゲロゲロ', make() {
    const b = make(1.0);
    for (const g of [0, 0.45]) for (let k = 0; k < 2; k++) {
      const t0 = g + k * 0.17;
      for (let p = 0; p < 5; p++) tone(b, t0 + p * 0.025, 0.03, 190, { amp: 0.5, decay: 60, attack: 0.002, harm: VOICE });
    }
    return b;
  } },
  { id: 'hitsuji', cat: 'animal', name: 'ひつじ（メェー）', label: 'メェー', make() {
    const b = make(1.0);
    tone(b, 0, 0.9, (t) => 360 - 40 * t, { amp: 0.5, env: 'arch', harm: VOICE, vib: 8, vibDepth: 0.06 });
    return b;
  } },
  { id: 'niwatori', cat: 'animal', name: 'にわとり（コケコッコー）', label: 'コケコッコー', make() {
    const b = make(1.5);
    [[0, 0.12, 520], [0.16, 0.12, 640], [0.32, 0.1, 560], [0.46, 0.75, 760]].forEach(([t0, d, f]) =>
      tone(b, t0, d, (t) => f * (d > 0.5 ? 1 - 0.35 * (t / d) : 1), { amp: 0.4, env: 'arch', harm: [1, 0.7, 0.5, 0.3, 0.2] }));
    return b;
  } },
  { id: 'piyopiyo', cat: 'animal', name: 'ひよこ（ぴよぴよ）', label: 'ぴよぴよ', make() {
    const b = make(1.0);
    for (const t0 of [0, 0.16, 0.5, 0.66]) tone(b, t0, 0.11, (t) => 2200 + 1400 * Math.min(1, t / 0.06), { amp: 0.35, decay: 14, attack: 0.01 });
    return b;
  } },

  // ---- のりものの音 ----
  { id: 'puppu', cat: 'vehicle', name: 'くるま（ブッブー）', label: 'ブッブー', make() {
    const b = make(1.1);
    tone(b, 0, 0.16, 392, { amp: 0.3, decay: 3, attack: 0.01, harm: BRASS });
    tone(b, 0.22, 0.65, 392, { amp: 0.3, decay: 1.2, attack: 0.01, harm: BRASS });
    return b;
  } },
  { id: 'kyukyusha', cat: 'vehicle', name: 'きゅうきゅうしゃ（ピーポー）', label: 'ピーポー', make() {
    const b = make(1.9);
    [[0, 960], [0.45, 770], [0.9, 960], [1.35, 770]].forEach(([t0, f]) => tone(b, t0, 0.45, f, { amp: 0.3, decay: 0.5, attack: 0.02, harm: [1, 0.3, 0.15] }));
    return b;
  } },
  { id: 'shobosha', cat: 'vehicle', name: 'しょうぼうしゃ（ウーウー）', label: 'ウーウー', make() {
    const b = make(2.0);
    tone(b, 0, 1.95, (t) => 550 + 450 * Math.sin(Math.PI * ((t % 0.97) / 0.97)), { amp: 0.35, env: 'arch', harm: [1, 0.4, 0.2] });
    return b;
  } },
  { id: 'densha', cat: 'vehicle', name: 'でんしゃ（ガタンゴトン）', label: 'ガタンゴトン', make() {
    const b = make(1.4);
    seed = 21;
    [[0, 1], [0.16, 0.8], [0.6, 1], [0.76, 0.8]].forEach(([t0, a]) => {
      noise(b, t0, 0.12, { amp: 0.6 * a, decay: 30, hp: 0, lp: 0.08 });
      tone(b, t0, 0.15, 90, { amp: 0.4 * a, decay: 25 });
    });
    noise(b, 0, 1.35, { amp: 0.06, env: 'arch', hp: 0, lp: 0.05 });
    return b;
  } },
  { id: 'kisha', cat: 'vehicle', name: 'きしゃ（ポッポー）', label: 'ポッポー', make() {
    const b = make(1.5);
    [[0, 0.2], [0.28, 1.0]].forEach(([t0, d]) => {
      for (const f of [523, 659, 784]) tone(b, t0, d, f, { amp: 0.18, env: 'arch', harm: [1, 0.3] });
      noise(b, t0, d, { amp: 0.05, env: 'arch', hp: 0.9 });
    });
    return b;
  } },
  { id: 'hikoki', cat: 'vehicle', name: 'ひこうき（ゴー）', label: 'ゴー', make() {
    const b = make(2.0);
    seed = 5;
    noise(b, 0, 1.95, { amp: 0.6, env: 'arch', hp: 0, lp: 0.04 });
    tone(b, 0, 1.95, (t) => 180 + 60 * t, { amp: 0.08, env: 'arch', harm: [1, 0.5] });
    return b;
  } },
  { id: 'fune', cat: 'vehicle', name: 'ふね（ボー）', label: 'ボー', make() {
    const b = make(1.5);
    tone(b, 0, 1.4, 98, { amp: 0.5, env: 'arch', harm: [1, 0.9, 0.7, 0.5, 0.35, 0.25, 0.15] });
    return b;
  } },
];

// 効果音の長さ：くり返して、決めた長さに近づける
export const LENGTHS = { normal: 0, long: 2.5, longer: 4 };

function lengthen(data, target) {
  let peak = 0;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  // 音の終わり（ほとんど聞こえなくなったところ）を探す
  let last = data.length - 1;
  while (last > 0 && Math.abs(data[last]) < peak * 0.02) last--;
  const motif = last / SR + 0.18; // 1回分＋少しの間
  const n = Math.max(1, Math.round(target / motif));
  if (n <= 1) return data;
  const step = Math.floor(motif * SR);
  const out = new Float32Array(step * (n - 1) + data.length);
  for (let k = 0; k < n; k++) out.set(data.map((v, i) => v + out[k * step + i]), k * step);
  return out;
}

const cache = new Map();
// 効果音の音（AudioBuffer）を作る。作ったものは使い回す
export function effectBuffer(ctx, id, length = 'long') {
  const key = id + ':' + length;
  if (cache.has(key)) return cache.get(key);
  const def = EFFECTS.find((e) => e.id === id);
  if (!def) return null;
  let data = def.make();
  const target = LENGTHS[length] ?? LENGTHS.long;
  if (target) data = lengthen(data, target);
  let peak = 0;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  const g = peak > 0 ? 0.8 / peak : 1;
  const ab = ctx.createBuffer(1, data.length, SR);
  const ch = ab.getChannelData(0);
  for (let i = 0; i < data.length; i++) ch[i] = data[i] * g;
  cache.set(key, ab);
  return ab;
}
