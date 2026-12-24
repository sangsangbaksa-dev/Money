// 수능실전 아이콘 세트: 손으로 그린 SVG → Playwright로 PNG 렌더
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2];
// 128 격자 위의 OMR 마크: 2×3 버블, 가운데 아래 하나만 칠해진 모습
const mark = (sw = 5) => `
  <g fill="none" stroke="#f4f1ea" stroke-width="${sw}">
    <ellipse cx="37" cy="44" rx="10.5" ry="13.5"/><ellipse cx="64" cy="44" rx="10.5" ry="13.5"/><ellipse cx="91" cy="44" rx="10.5" ry="13.5"/>
    <ellipse cx="37" cy="86" rx="10.5" ry="13.5"/><ellipse cx="91" cy="86" rx="10.5" ry="13.5"/>
  </g>
  <ellipse cx="64" cy="86" rx="12.5" ry="15.5" fill="url(#o)"/>
  <ellipse cx="60" cy="79.5" rx="3.6" ry="5" fill="#fff" opacity=".28"/>`;
const defs = `<defs>
  <linearGradient id="n" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#26385f"/><stop offset="1" stop-color="#16213e"/></linearGradient>
  <linearGradient id="o" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7d4d"/><stop offset="1" stop-color="#e9541f"/></linearGradient>
</defs>`;
// any: 둥근 사각형(투명 모서리) · full: 꽉 찬 사각형(maskable/apple) · scale: 안전 영역 맞춤
const svg = ({ full = false, scale = 1, sw = 5 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${defs}
  ${full ? '<rect width="128" height="128" fill="url(#n)"/>' : '<rect width="128" height="128" rx="28" fill="url(#n)"/>'}
  <g transform="translate(64 65) scale(${scale}) translate(-64 -65)">${mark(sw)}</g></svg>`;
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(`${OUT}/logo.svg`, svg() + '\n');
const jobs = [
  ['icon-192.png', 192, svg()], ['icon-512.png', 512, svg()],
  ['icon-maskable-512.png', 512, svg({ full: true, scale: .74 })], ['icon-maskable-192.png', 192, svg({ full: true, scale: .74 })],
  ['apple-touch-icon.png', 180, svg({ full: true, scale: .86 })],
  ['favicon-32.png', 32, svg({ sw: 7 })], ['favicon-16.png', 16, svg({ sw: 8 })], ['favicon-48.png', 48, svg({ sw: 6 })],
];
const og = () => `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;font-family:"NanumBarunGothic","NanumGothic",sans-serif;background:#f5f6fa;color:#121a2e;position:relative}
.bg{position:absolute;inset:0;background:radial-gradient(600px 400px at 100% 0,#ffe7dc 0,transparent 70%),radial-gradient(500px 400px at 0 100%,#e4e9f7 0,transparent 70%)}
.l{position:absolute;left:72px;top:70px;width:560px}
.brand{display:flex;align-items:center;gap:14px;font-size:30px;font-weight:700;letter-spacing:-.02em}
.brand svg{width:56px;height:56px}
h1{margin-top:44px;font-size:72px;line-height:1.14;font-weight:800;word-break:keep-all;letter-spacing:-.045em}
h1 em{font-style:normal;color:#d14516}
p{margin-top:26px;font-size:24px;line-height:1.5;color:#4a5368;letter-spacing:-.02em}
.r{position:absolute;right:64px;top:70px;width:430px;height:490px;border-radius:34px;background:linear-gradient(160deg,#26385f,#16213e);box-shadow:0 30px 60px -30px rgba(22,33,62,.7);padding:34px 36px;color:#fff}
.r small{display:block;font-size:18px;color:rgba(255,255,255,.62);letter-spacing:.02em}
.r strong{display:block;font-size:84px;font-weight:700;letter-spacing:-.02em;line-height:1.05;margin-top:6px;font-family:"NanumBarunGothic",sans-serif;font-weight:700;font-variant-numeric:tabular-nums}
.bar{height:6px;border-radius:6px;background:rgba(255,255,255,.12);margin:22px 0 28px;overflow:hidden}.bar i{display:block;width:38%;height:100%;background:linear-gradient(90deg,#ff6a3d,#ff8a5c)}
.omr{background:#fff8f9;border:2px solid #c63852;border-radius:16px;padding:16px 18px;display:grid;gap:12px}
.row{display:grid;grid-template-columns:34px repeat(5,1fr);align-items:center;gap:8px;color:#c63852;font-weight:700;font-size:18px}
.b{width:30px;height:38px;border:2px solid #c63852;border-radius:50%;display:grid;place-items:center;font-size:14px;justify-self:center}
.b.on{background:#151515;border-color:#151515;color:transparent}
</style></head><body><div class="bg"></div>
<div class="l"><div class="brand">${svg()}수능실전</div>
<h1>시험 날을<br>미리 한 번<br><em>살아 보기</em></h1>
<p>실제 수능 시간표 · 수능형 OMR 답안지 · 시험장 소리<br>채점과 오답노트까지 한 번에</p></div>
<div class="r"><small>1교시 국어 · 남은 시간</small><strong>79:58</strong><div class="bar"><i></i></div>
<div class="omr">${[[1, 3], [2, 1], [3, 4], [4, 2]].map(([q, on]) => `<div class="row"><span>${q}</span>${[1, 2, 3, 4, 5].map(n => `<span class="b${n === on ? ' on' : ''}">${n}</span>`).join('')}</div>`).join('')}</div></div>
</body></html>`;
(async () => {
  const b = await chromium.launch();
  for (const [name, size, s] of jobs) {
    const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await p.setContent(`<html><body style="margin:0;background:transparent">${s.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
    await p.screenshot({ path: `${OUT}/${name}`, omitBackground: true }); await p.close();
  }
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await p.setContent(og()); await p.waitForTimeout(200);
  await p.screenshot({ path: `${OUT}/og.png` });
  await b.close();
})();
