// ロイロ版（合いことばつき）を作る。写真と名前は暗号にしてから書き出す。何も表示しない。
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const [src, dbdir, out, pwfile] = process.argv.slice(2);
let html = fs.readFileSync(src, "utf8");
const lines = html.split("\n");
const i = lines.findIndex(l => l.startsWith("<script>window.MONDAI = "));
if (i < 0) throw new Error("MONDAI line not found");
const mline = lines[i];
const base = JSON.parse(mline.slice("<script>window.MONDAI = ".length, mline.lastIndexOf("];</script>") + 1));
const mine = fs.readdirSync(path.join(dbdir, "mondai")).map(f => {
  const id = f.replace(/\.json$/, ""), v = JSON.parse(fs.readFileSync(path.join(dbdir, "mondai", f), "utf8"));
  if (!v.img || !v.img.startsWith("data:")) throw new Error("no inline img: " + id);
  return { id: "m" + id, shashin: v.img, kotae: v.kotae, namae: v.namae, t: v.t || 0 };
}).sort((a, b) => a.t - b.t).map(({ t, ...m }) => m);
const rd = n => { try { return JSON.parse(fs.readFileSync(path.join(dbdir, "settings", n + ".json"), "utf8")).list || []; } catch (e) { return []; } };
const data = { mondai: base.concat(mine), settei: { kakusu: rd("kakusu"), sensei: rd("sensei"), san: rd("san") } };
let pw = fs.existsSync(pwfile) ? fs.readFileSync(pwfile, "utf8").trim() : "";
if (!pw) {
  const al = "abcdefghjkmnpqrstuvwxyz23456789"; pw = "";
  for (let k = 0; k < 12; k++) pw += al[crypto.randomInt(al.length)];
  fs.writeFileSync(pwfile, pw + "\n", { mode: 0o600 });
}
const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), iter = 300000;
const key = crypto.pbkdf2Sync(Buffer.from(pw.normalize("NFKC")), salt, iter, 32, "sha256");
const c = crypto.createCipheriv("aes-256-gcm", key, iv);
const ct = Buffer.concat([c.update(Buffer.from(JSON.stringify(data), "utf8")), c.final(), c.getAuthTag()]);
const ango = `<script>window.ANGO = ${JSON.stringify({ v: 1, iter, salt: salt.toString("base64"), iv: iv.toString("base64"), ct: ct.toString("base64") })};</script>`;
const lock = fs.readFileSync(path.join(__dirname, "lock.html"), "utf8");
if (lines[i + 1] !== "<script>") throw new Error("main script tag not where expected");
lines[i] = ango; lines[i + 1] = '<script type="text/plain" id="hontai">';
// 本体の終わり（最後の </script>）のあとに鍵あけの画面とプログラム
let j = lines.length - 1; while (!lines[j].startsWith("</script>")) j--;
lines.splice(j + 1, 0, lock);
html = lines.join("\n");
const rep = (a, b) => { if (html.split(a).length !== 2) throw new Error("replace target not unique: " + a.slice(0, 40)); html = html.replace(a, () => b); };
rep('    done(rd("quiz.hidden"), rd("quiz.sensei"), rd("quiz.san"));',
    '    // ロイロ版：この iPad で まだ変えていなければ、claude.ai 版の設定（けした問題・よびかた）を使う\n' +
    '    var S = window.SETTEI || {};\n' +
    '    function rd2(k, d) { var v = store(k); if (v == null && d) return d.slice(); try { return JSON.parse(v || "[]"); } catch (e) { return []; } }\n' +
    '    done(rd2("quiz.hidden", S.kakusu), rd2("quiz.sensei", S.sensei), rd2("quiz.san", S.san));');
rep('<title>だれかな クイズ</title>', '<title>だれかな クイズ</title>\n<meta name="robots" content="noindex,nofollow,noarchive">');
let leak = 0; for (const m of data.mondai) if ([m.namae].concat(m.kotae).some(x => x && x.length > 2 && html.includes(x))) leak++;
if (/data:image\/(jpeg|png|webp)/.test(html.replace(/data:image\/svg/g, ""))) throw new Error("photo left in plain text");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log("problems:", base.length, "+", mine.length, "bytes:", html.length, "hidden:", data.settei.kakusu.length, "sensei:", data.settei.sensei.length, "san:", data.settei.san.length, "names-found-in-plain:", leak);
