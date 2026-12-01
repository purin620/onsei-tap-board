/*
  クイズの もんだい（ここを書きかえると問題がかわります）
  ・id      : 問題ごとの固定の名前（並びをかえても、すすみぐあい・動画・設定がずれない）。新しい問題には まだ使っていない名前をつける
  ・shashin : 写真のファイル名（shashin フォルダに入れる）
  ・kotae   : 正解にする答え（ひらがな）。いくつでも書けます 例 ["たなか", "たなかせんせい"]
  ・namae   : 正解のときに画面に出す名前
  ※ いまは仮の問題（自作のイラスト）です。
*/
window.MONDAI = [
  { id: "b0", shashin: "shashin/ringo.svg",  kotae: ["りんご"], namae: "りんご" },
  { id: "b1", shashin: "shashin/sakana.svg", kotae: ["さかな"], namae: "さかな" },
  { id: "b2", shashin: "shashin/neko.svg",   kotae: ["ねこ"],   namae: "ねこ" },
  { id: "b3", shashin: "shashin/banana.svg", kotae: ["ばなな"], namae: "ばなな" }
];
