// 音を鳴らす部分（Web Audio API）
// ・曲は前もって「デコード（音に戻す）」しておき、スイッチを押した瞬間に鳴らせるようにする。
// ・開始位置・終了位置が設定されている曲は、その部分だけを切り出して持っておく。
// ・iPad Safari では <audio> の音量変更が効かないため、音量は GainNode で調整する。

const CACHE_LIMIT = 3; // メモリに置いておく曲の数（いまの曲・つぎの曲＋予備）

export class Player {
  constructor(loadAudio) {
    this.loadAudio = loadAudio; // (songId) => Promise<ArrayBuffer>
    this.ctx = null;
    this.master = null;
    this.cache = new Map(); // key -> Promise<AudioBuffer>
    this.cur = null; // { src, gain, song, key, startCtx, offset, duration }
    this.gen = 0; // 再生/停止の世代番号（押す・離すが速いときの取り違え防止）
    this.onEnded = null;
    this.masterVolume = 1;
    this.elementOnly = new Set(); // Web Audio で読みこめなかった曲
    this.el = null; this.elUnlocked = false;
  }

  ensureContext() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch { this.ctx = new AC(); }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.masterVolume;
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  // 「学習スタート」やスイッチ入力のたびに呼ぶ（iPadの自動再生制限の解除）
  unlock() {
    const ctx = this.ensureContext();
    try {
      // iPadのサイレント（消音）設定でも鳴るように（Safari 16.4 以降）
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback';
    } catch { /* 未対応 */ }
    if (ctx.state !== 'running') {
      try { ctx.resume(); } catch { /* 無視 */ }
    }
    // 予備の鳴らし方（<audio>）も、押したときに一度鳴らして使えるようにしておく
    this.unlockElement();
    // 無音を一瞬鳴らして音声出力を起こしておく
    try {
      const b = ctx.createBuffer(1, 1, 22050);
      const s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
    } catch { /* 無視 */ }
  }

  get running() { return !!(this.ctx && this.ctx.state === 'running'); }

  setMasterVolume(v) {
    this.masterVolume = v;
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    if (this.cur && this.cur.el) this.cur.el.volume = Math.max(0, Math.min(1, (this.cur.song.volume ?? 1) * v));
  }

  keyOf(song) { return `${song.id}:${song.start || 0}:${song.end || 0}:${song.rev || 0}`; }

  // 曲を音のデータに戻して（必要なら部分を切り出して）キャッシュする
  prepare(song) {
    if (!song) return Promise.resolve(null);
    const key = this.keyOf(song);
    if (this.cache.has(key)) {
      const p = this.cache.get(key);
      this.cache.delete(key); this.cache.set(key, p); // 最近使った順に
      return p;
    }
    const ctx = this.ensureContext();
    const p = (async () => {
      const data = await this.loadAudio(song.id);
      if (!data) throw new Error('音のデータが見つかりません');
      const full = await decode(ctx, data.slice(0));
      return trim(ctx, full, song.start || 0, song.end || 0);
    })();
    p.catch(() => this.cache.delete(key));
    this.cache.set(key, p);
    // 古いものから捨てる（いま鳴っている曲・いま準備した曲は残す）
    for (const k of [...this.cache.keys()]) {
      if (this.cache.size <= CACHE_LIMIT) break;
      if (k === key || (this.cur && this.cur.key === k)) continue;
      this.cache.delete(k);
    }
    return p;
  }

  forget(songId) {
    for (const k of [...this.cache.keys()]) if (k.startsWith(songId + ':')) this.cache.delete(k);
  }

  // offset 秒から再生。戻り値：実際に鳴り始めたら true
  async play(song, offset = 0, fadeIn = 0.012) {
    const my = ++this.gen;
    this.stopNow();
    const ctx = this.ensureContext();
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* 無視 */ } }
    let buffer = null;
    if (!this.elementOnly.has(song.id)) {
      try { buffer = await this.prepare(song); } catch (e) {
        // この端末の Web Audio で読みこめない音（録音した m4a など）は、<audio> で鳴らす
        this.elementOnly.add(song.id);
      }
    }
    if (my !== this.gen) return false; // 待っている間に「止める」が来た
    if (!buffer) {
      const data = await this.loadAudio(song.id);
      if (!data) throw new Error('音のデータが見つかりません');
      return this.playElement(new Blob([data], { type: song.type || '' }), song, offset, my);
    }
    if (offset >= buffer.duration - 0.05) offset = 0;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    const vol = song.volume == null ? 1 : song.volume;
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol, t + fadeIn);
    src.connect(gain); gain.connect(this.master);
    const cur = { src, gain, song, key: this.keyOf(song), startCtx: t, offset, duration: buffer.duration, vol };
    src.onended = () => {
      if (this.cur === cur) {
        this.cur = null;
        if (this.onEnded) this.onEnded(song);
      }
    };
    src.start(t, offset);
    this.cur = cur;
    return true;
  }

  // ---- 予備の鳴らし方：<audio> 要素 ----
  // iPad では、一度「押したとき」に鳴らした <audio> は、そのあと自由に鳴らせる。
  // そのため1つの <audio> を使い回す。
  unlockElement() {
    if (!this.el) {
      this.el = new Audio();
      this.el.preload = 'auto';
      this.el.setAttribute('playsinline', '');
    }
    if (this.cur && this.cur.el) return; // 鳴っている最中はさわらない
    if (!this.elUnlocked) {
      try {
        this.el.src = silentWavUrl();
        const p = this.el.play();
        if (p && p.then) p.then(() => { this.elUnlocked = true; }, () => {});
      } catch { /* 無視 */ }
    }
  }

  // Blob を <audio> で鳴らす。song は開始・終了位置・音量に使う
  async playElement(blob, song, offset, my) {
    this.unlockElement();
    const a = this.el;
    const url = URL.createObjectURL(blob);
    a.onended = null; a.ontimeupdate = null;
    a.src = url;
    await new Promise((ok, ng) => {
      const t = setTimeout(ok, 5000);
      a.onloadedmetadata = () => { clearTimeout(t); ok(); };
      a.onerror = () => { clearTimeout(t); ng(new Error('この音声ファイルは再生できません')); };
    }).catch((e) => { URL.revokeObjectURL(url); throw e; });
    if (my !== this.gen) { URL.revokeObjectURL(url); return false; }
    const start = song.start || 0;
    const full = isFinite(a.duration) && a.duration > 0 ? a.duration : (song.duration || 0);
    const end = song.end > 0 ? Math.min(song.end, full || song.end) : full;
    const duration = Math.max(0.2, (end || start + 1) - start);
    if (offset >= duration - 0.05) offset = 0;
    try { a.currentTime = start + offset; } catch { /* 無視 */ }
    a.volume = Math.max(0, Math.min(1, (song.volume ?? 1) * this.masterVolume));
    await a.play();
    if (my !== this.gen) { a.pause(); URL.revokeObjectURL(url); return false; }
    const cur = { el: a, url, song, key: this.keyOf(song), start, duration, offset };
    const finish = () => {
      if (this.cur !== cur) return;
      this.cur = null;
      a.pause(); URL.revokeObjectURL(url);
      if (this.onEnded && song.id !== 'blob') this.onEnded(song);
    };
    a.onended = finish;
    a.ontimeupdate = () => { if (song.end > 0 && a.currentTime >= end - 0.03) finish(); };
    this.cur = cur;
    return true;
  }

  // 保存していない音（録音の直後など）を鳴らす。Web Audio でだめなら <audio>
  async playBlob(blob) {
    const my = ++this.gen;
    this.stopNow();
    const ctx = this.ensureContext();
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* 無視 */ } }
    const temp = { id: 'blob', start: 0, end: 0, volume: 1, rev: Date.now() };
    try {
      const buf = await decode(ctx, await blob.arrayBuffer());
      if (my !== this.gen) return 'stopped';
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      src.connect(gain); gain.connect(this.master);
      const cur = { src, gain, song: temp, key: 'blob', startCtx: ctx.currentTime, offset: 0, duration: buf.duration, vol: 1 };
      src.onended = () => { if (this.cur === cur) this.cur = null; };
      src.start();
      this.cur = cur;
      return 'webaudio';
    } catch {
      await this.playElement(blob, temp, 0, my);
      return 'element';
    }
  }

  get playing() { return !!this.cur; }

  get position() {
    const c = this.cur;
    if (!c) return 0;
    if (c.el) return Math.max(0, Math.min(c.duration, c.el.currentTime - c.start));
    return Math.min(c.duration, c.offset + (this.ctx.currentTime - c.startCtx));
  }

  // 止める。戻り値：止めた位置（秒）
  stop(fade = 0.05) {
    this.gen++;
    const c = this.cur;
    if (!c) return 0;
    const pos = this.position;
    this.cur = null;
    if (c.el) { c.el.pause(); URL.revokeObjectURL(c.url); return pos >= c.duration - 0.05 ? 0 : pos; }
    const t = this.ctx.currentTime;
    try {
      c.gain.gain.cancelScheduledValues(t);
      c.gain.gain.setValueAtTime(c.gain.gain.value, t);
      c.gain.gain.linearRampToValueAtTime(0, t + Math.max(0.01, fade));
      c.src.stop(t + Math.max(0.01, fade) + 0.02);
    } catch { /* すでに止まっている */ }
    return pos >= c.duration - 0.05 ? 0 : pos;
  }

  // 効果音を鳴らす（音楽とは別に鳴る）。戻り値：長さ（秒）
  playEffect(buffer, vol = 1) {
    const ctx = this.ensureContext();
    if (ctx.state !== 'running') { try { ctx.resume(); } catch { /* 無視 */ } }
    this.stopEffect();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g); g.connect(this.master);
    src.start();
    this.fx = { src, g };
    src.onended = () => { if (this.fx && this.fx.src === src) this.fx = null; };
    return buffer.duration;
  }

  stopEffect() {
    const f = this.fx;
    if (!f) return;
    this.fx = null;
    try {
      const t = this.ctx.currentTime;
      f.g.gain.setValueAtTime(f.g.gain.value, t);
      f.g.gain.linearRampToValueAtTime(0, t + 0.03);
      f.src.stop(t + 0.04);
    } catch { /* 無視 */ }
  }

  stopNow() {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    if (c.el) { c.el.pause(); URL.revokeObjectURL(c.url); return; }
    try { c.src.stop(); } catch { /* 無視 */ }
  }
}

function decode(ctx, data) {
  return new Promise((resolve, reject) => {
    // 古いSafari向けにコールバック形式にも対応
    const p = ctx.decodeAudioData(data, resolve, (e) => reject(e || new Error('この音声ファイルは再生できません')));
    if (p && p.then) p.then(resolve, reject);
  });
}

function trim(ctx, buf, start, end) {
  const sr = buf.sampleRate;
  const s = Math.max(0, Math.floor(start * sr));
  const e = end > 0 ? Math.min(buf.length, Math.floor(end * sr)) : buf.length;
  if (s === 0 && e === buf.length) return buf;
  if (e - s < sr * 0.2) return buf; // 範囲が短すぎる設定は無視
  const out = ctx.createBuffer(buf.numberOfChannels, e - s, sr);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    out.getChannelData(ch).set(buf.getChannelData(ch).subarray(s, e));
  }
  return out;
}

// 0.05秒の無音（<audio> を使えるようにするため）
let silentUrl = null;
function silentWavUrl() {
  if (silentUrl) return silentUrl;
  const n = 1100; const b = new Uint8Array(44 + n * 2); const v = new DataView(b.buffer);
  const w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 22050, true);
  v.setUint32(28, 44100, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  let bin = ''; for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
  silentUrl = 'data:audio/wav;base64,' + btoa(bin);
  return silentUrl;
}
