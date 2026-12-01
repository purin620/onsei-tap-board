// バックアップと復元
// ファイルの形：  "ONGAKUBK1\n" + JSONの長さ(12桁) + "\n" + JSON + 音データを順番につなげたもの
import * as DB from './db.js';
import { VERSION } from './app.js';
import { saveFile } from './ui.js';

const MAGIC = 'ONGAKUBK1\n';

export async function makeBackup(withAudio, progress = () => {}) {
  progress('準備中…');
  const meta = {
    app: 'ongaku-switch', version: VERSION, createdAt: Date.now(), withAudio,
    songs: await DB.getAll('songs'),
    playlists: await DB.getAll('playlists'),
    kv: await DB.getAll('kv'),
    sessions: await DB.getAll('sessions'),
    students: await DB.getAll('students'),
    audio: [],
  };
  const parts = [];
  let offset = 0;
  if (withAudio) {
    let i = 0;
    for (const s of meta.songs) {
      i++;
      progress(`音楽を読み込み中… ${i} / ${meta.songs.length}`);
      const row = await DB.get('audio', s.id);
      if (!row) continue;
      const len = row.data.byteLength;
      meta.audio.push({ id: s.id, offset, length: len });
      parts.push(new Blob([row.data]));
      offset += len;
    }
  }
  const json = new TextEncoder().encode(JSON.stringify(meta));
  const head = MAGIC + String(json.byteLength).padStart(12, '0') + '\n';
  const blob = new Blob([head, json, ...parts], { type: 'application/octet-stream' });
  const d = new Date();
  const name = `おんがくスイッチ_${withAudio ? '全部' : '設定と記録'}_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.ongaku`;
  progress('保存しています…');
  await saveFile(blob, name);
  return name;
}

// バックアップの中身が正しいかを、データを消す前にすべて確かめる
function validate(meta, fileSize, base) {
  if (!meta || meta.app !== 'ongaku-switch') throw new Error('ファイルの形式がちがいます');
  for (const k of ['songs', 'playlists', 'kv', 'sessions', 'students', 'audio']) {
    if (!Array.isArray(meta[k])) throw new Error(`バックアップの中身が足りません（${k}）`);
  }
  for (const s of meta.songs) if (!s || typeof s.id !== 'string') throw new Error('曲の情報がこわれています');
  for (const p of meta.playlists) if (!p || typeof p.id !== 'string' || !Array.isArray(p.songIds)) throw new Error('プレイリストの情報がこわれています');
  for (const r of meta.sessions) if (!r || typeof r.id !== 'string') throw new Error('学習記録の情報がこわれています');
  for (const r of meta.students) if (!r || typeof r.id !== 'string') throw new Error('児童の情報がこわれています');
  for (const r of meta.kv) if (!r || typeof r.key !== 'string') throw new Error('設定の情報がこわれています');
  if (meta.withAudio) {
    for (const a of meta.audio) {
      if (!a || !(a.offset >= 0) || !(a.length > 0) || base + a.offset + a.length > fileSize) {
        throw new Error('音楽のデータが途中で切れています（ファイルが最後まで保存されていない可能性）');
      }
    }
  }
}

const SMALL = ['playlists', 'kv', 'sessions', 'students'];

export async function restoreBackup(file, progress = () => {}) {
  progress('読み込み中…');
  const headLen = MAGIC.length + 13;
  const head = await file.slice(0, headLen).text();
  if (!head.startsWith(MAGIC)) throw new Error('おんがくスイッチのバックアップファイルではありません');
  const jsonLen = Number(head.slice(MAGIC.length, MAGIC.length + 12));
  if (!(jsonLen > 0) || headLen + jsonLen > file.size) throw new Error('ファイルがこわれています');
  let meta;
  try { meta = JSON.parse(await file.slice(headLen, headLen + jsonLen).text()); } catch { throw new Error('ファイルがこわれています'); }
  const base = headLen + jsonLen;
  validate(meta, file.size, base); // ここまでは、いまのデータに一切さわらない

  // 失敗したときにもどせるよう、いまのデータ（音以外）を控えておく
  const snap = {};
  for (const st of [...SMALL, 'songs']) snap[st] = await DB.getAll(st);
  const oldIds = new Set(snap.songs.map((s) => s.id));
  const replaceSongs = !!meta.withAudio; // 「設定と記録だけ」のバックアップのときは今の曲を残す
  const added = [];
  try {
    if (replaceSongs) {
      // 1) 音楽を先に書きこむ（いちばん失敗しやすい：容量不足など）。今の曲はまだ消さない
      const byId = new Map(meta.audio.map((a) => [a.id, a]));
      let i = 0;
      for (const s of meta.songs) {
        i++;
        progress(`音楽をもどしています… ${i} / ${meta.songs.length}`);
        const a = byId.get(s.id);
        if (!a) continue;
        const data = await file.slice(base + a.offset, base + a.offset + a.length).arrayBuffer();
        if (data.byteLength !== a.length) throw new Error('音楽のデータを読みこめませんでした');
        await DB.putSongWithAudio(s, data);
        if (!oldIds.has(s.id)) added.push(s.id);
      }
    }
    // 2) 設定・記録・児童・プレイリストを入れかえる
    progress('設定と記録をもどしています…');
    const keep = new Set(replaceSongs ? meta.songs.map((s) => s.id) : snap.songs.map((s) => s.id));
    for (const st of SMALL) await DB.clear(st);
    for (const p of meta.playlists) { p.songIds = p.songIds.filter((id) => keep.has(id)); await DB.put('playlists', p); }
    for (const r of meta.kv) await DB.put('kv', r);
    for (const r of meta.sessions) await DB.put('sessions', r);
    for (const r of meta.students) await DB.put('students', r);
    // 3) すべてうまくいったら、バックアップにない古い曲を消す
    if (replaceSongs) for (const id of oldIds) if (!keep.has(id)) await DB.deleteSongWithAudio(id);
  } catch (err) {
    // 途中で失敗したら、元のデータにもどす
    progress('うまくいかなかったので、元のデータにもどしています…');
    try {
      for (const st of SMALL) { await DB.clear(st); for (const r of snap[st]) await DB.put(st, r); }
      for (const id of added) await DB.deleteSongWithAudio(id);
      for (const r of snap.songs) await DB.put('songs', r);
    } catch { /* もどすのにも失敗した場合は、元のエラーを伝える */ }
    throw err;
  }
  progress('完了しました');
}
