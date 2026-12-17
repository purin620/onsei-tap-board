// 録音して曲として追加する（先生の歌・演奏、学校で作った音楽など）
//
// iPad / iPhone の MediaRecorder が作る m4a は、音を鳴らす部分（decodeAudioData）で
// 読み込めないことがあったため、マイクの音を Web Audio でそのまま受け取り、
// どの端末でも確実に読み込める WAV にして保存する。

import { encodeWav } from './samples.js';

export function canRecord() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext));
}

function setSession(type) {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* 未対応 */ }
}

export class Recorder {
  /** @param {() => AudioContext} getCtx 再生と同じ AudioContext を使う（iPadで数の上限があるため） */
  constructor(getCtx) {
    this.getCtx = getCtx;
    this.stream = null;
    this.chunks = [];
    this.startedAt = 0;
    this.level = 0; // いまの音の大きさ（0〜1）
    this.peak = 0; // 録音中でいちばん大きい音
  }

  async start() {
    setSession('play-and-record');
    // 音楽の録音なので、声向けの自動処理（雑音除去・自動音量）は切る
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
    const ctx = this.getCtx();
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* 無視 */ } }
    this.rate = ctx.sampleRate;
    this.src = ctx.createMediaStreamSource(this.stream);
    this.proc = ctx.createScriptProcessor(4096, 1, 1);
    this.mute = ctx.createGain();
    this.mute.gain.value = 0; // 録音中の音はスピーカーから出さない（ハウリング防止）
    this.chunks = []; this.level = 0; this.peak = 0;
    this.proc.onaudioprocess = (e) => {
      if (!this.startedAt) return;
      const d = e.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(d));
      let p = 0;
      for (let i = 0; i < d.length; i += 4) { const a = Math.abs(d[i]); if (a > p) p = a; }
      this.level = p;
      if (p > this.peak) this.peak = p;
    };
    this.src.connect(this.proc);
    this.proc.connect(this.mute);
    this.mute.connect(ctx.destination);
    // 予備として、端末の録音機能（MediaRecorder）でも同時に録る。
    // （ロイロノートの中などで、上の方法に音が届かない場合のため）
    this.mrChunks = []; this.mr = null;
    try {
      if (window.MediaRecorder) {
        const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
        this.mr = type ? new MediaRecorder(this.stream, { mimeType: type }) : new MediaRecorder(this.stream);
        this.mr.ondataavailable = (e) => { if (e.data && e.data.size) this.mrChunks.push(e.data); };
        this.mr.start();
      }
    } catch { this.mr = null; }
    this.startedAt = Date.now();
  }

  stopMediaRecorder() {
    const r = this.mr;
    this.mr = null;
    if (!r || r.state === 'inactive') return Promise.resolve(null);
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 3000);
      r.onstop = () => {
        clearTimeout(t);
        const type = r.mimeType || (this.mrChunks[0] && this.mrChunks[0].type) || 'audio/mp4';
        resolve(this.mrChunks.length ? new Blob(this.mrChunks, { type }) : null);
      };
      try { r.stop(); } catch { clearTimeout(t); resolve(null); }
    });
  }

  get seconds() { return this.startedAt ? (Date.now() - this.startedAt) / 1000 : 0; }

  // 止めて、WAV（Blob）を返す
  async stop() {
    if (!this.startedAt) { this.release(); return null; }
    const peak = this.peak;
    const sec = this.seconds;
    this.startedAt = 0;
    const mrBlob = await this.stopMediaRecorder();
    this.release();
    const len = this.chunks.reduce((a, c) => a + c.length, 0);
    // Web Audio にほとんど音が届かなかったときは、端末の録音機能で録った音を使う
    if ((!len || peak < 0.01) && mrBlob && mrBlob.size > 1000) {
      this.chunks = [];
      return { blob: mrBlob, seconds: sec, type: mrBlob.type || 'audio/mp4', peak, method: 'mediarecorder' };
    }
    if (!len) return null;
    let all = new Float32Array(len);
    let o = 0;
    for (const c of this.chunks) { all.set(c, o); o += c.length; }
    this.chunks = [];
    // 容量を半分にする（44.1kHz / 48kHz → 22.05kHz / 24kHz）。歌や楽器には十分な音質。
    let rate = this.rate;
    if (rate >= 32000) {
      const half = new Float32Array(Math.floor(all.length / 2));
      for (let i = 0; i < half.length; i++) half[i] = (all[2 * i] + all[2 * i + 1]) / 2;
      all = half; rate = Math.round(rate / 2);
    }
    // はじめとおわりのプツッという音を防ぐ
    const f = Math.min(all.length, Math.floor(rate * 0.01));
    for (let i = 0; i < f; i++) { all[i] *= i / f; all[all.length - 1 - i] *= i / f; }
    const blob = new Blob([encodeWav(all, rate, true)], { type: 'audio/wav' });
    return { blob, seconds: all.length / rate, type: 'audio/wav', peak, method: 'webaudio', rate };
  }

  release() {
    try { if (this.mr && this.mr.state !== 'inactive') this.mr.stop(); } catch { /* 無視 */ }
    this.mr = null;
    try { if (this.proc) { this.proc.onaudioprocess = null; this.proc.disconnect(); } } catch { /* 無視 */ }
    try { if (this.src) this.src.disconnect(); } catch { /* 無視 */ }
    try { if (this.mute) this.mute.disconnect(); } catch { /* 無視 */ }
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null; this.proc = null; this.src = null; this.mute = null;
    // 録音が終わったら「再生用」にもどす（iPhoneで音が小さい受話口から出るのを防ぐ）
    setSession('playback');
  }
}

export function extOf(type) {
  if (/wav/.test(type)) return 'wav';
  if (/mp4|aac/.test(type)) return 'm4a';
  if (/webm/.test(type)) return 'webm';
  return 'audio';
}
