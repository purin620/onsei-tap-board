// 起動
import { boot, S, player } from './app.js';
import { openPanel, initPanel } from './panel.js';

initPanel();
// 動作確認（自動テスト）用の入り口
window.__ongaku = { S, player };
boot({ openPanel });

// オフラインで使えるようにする（https または localhost のときだけ動く）
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => reg.update()).catch(() => { /* オフライン機能なしで動作 */ });
    // 新しい版が届いたら、学習中でなければ自動で読み込み直す（古い画面のまま使わないように）
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || S.started) return;
      try { if (sessionStorage.getItem('ongaku-reloaded')) return; sessionStorage.setItem('ongaku-reloaded', '1'); } catch { /* 無視 */ }
      location.reload();
    });
  });
}
