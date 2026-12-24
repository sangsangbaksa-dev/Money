// 레인 6 확인: intro/qr.js 가 만든 QR을 규격대로 따로 읽어 원래 주소가 나오는지 봅니다.
// 실행: node suneung-siljeon/scripts/test-lane-6.mjs
import fs from 'node:fs';
import { drawCode } from '../public/intro/qr.js';

const BASE = 'https://suneungsiljeon.vercel.app/';
const N = 37;
let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log('실패:', msg); } };

// 가짜 캔버스로 그려 모듈 격자를 되살립니다.
function grab(route) {
  const g = Array.from({ length: N }, () => Array(N).fill(false));
  let style = '';
  const ctx = {
    set fillStyle(v) { style = v; }, get fillStyle() { return style; },
    fillRect(x, y, w, h) {
      if (style === '#fff') { ok(w === 45 && h === 45, '여백 포함 45칸'); return; }
      g[y - 4][x - 4] = true;
    },
  };
  drawCode(ctx, 0, 0, 1, route);
  return g;
}

// GF(256) 곱셈 (표 방식, qr.js 와 다른 구현)
const EXP = [], LOG = [];
for (let i = 0, v = 1; i < 255; i++) { EXP[i] = v; LOG[v] = i; v <<= 1; if (v & 256) v ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function reserved() {
  const r = Array.from({ length: N }, () => Array(N).fill(false));
  const box = (x0, y0, w, h) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < N && y < N) r[y][x] = true; };
  box(0, 0, 9, 9); box(N - 8, 0, 8, 9); box(0, N - 8, 9, 8);
  box(28, 28, 5, 5);
  for (let i = 0; i < N; i++) { r[6][i] = true; r[i][6] = true; }
  return r;
}

function checkPatterns(g) {
  const finder = (cx, cy) => {
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
      const x = cx + i, y = cy + j;
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const r = Math.max(Math.abs(i), Math.abs(j));
      ok(g[y][x] === (r <= 1 || r === 3), `위치 찾기 무늬 (${x},${y})`);
    }
  };
  finder(3, 3); finder(N - 4, 3); finder(3, N - 4);
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const r = Math.max(Math.abs(i), Math.abs(j));
    ok(g[30 + j][30 + i] === (r !== 1), '정렬 무늬');
  }
  for (let i = 8; i < N - 8; i++) {
    ok(g[6][i] === (i % 2 === 0), '가로 타이밍');
    ok(g[i][6] === (i % 2 === 0), '세로 타이밍');
  }
  ok(g[N - 8][8], '어두운 고정 모듈');
}

function format(g) {
  // 규격 그림 순서: 첫 사본은 비트 14→0 을 왼쪽 위 L자로, 두 번째는 왼쪽 아래와 오른쪽 위로.
  let a = 0, b = 0;
  const first = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  first.forEach(([x, y], i) => { if (g[y][x]) a |= 1 << i; });
  for (let i = 0; i < 8; i++) if (g[8][N - 1 - i]) b |= 1 << i;
  for (let i = 8; i < 15; i++) if (g[N - 15 + i][8]) b |= 1 << i;
  ok(a === b, '형식 정보 두 사본이 같음');
  const raw = a ^ 0x5412;
  let rem = raw;
  for (let i = 14; i >= 10; i--) if (rem & 1 << i) rem ^= 0x537 << (i - 10);
  ok(rem === 0, 'BCH 검사');
  return { level: raw >> 13, mask: (raw >> 10) & 7 };
}

function decode(route) {
  const g = grab(route);
  checkPatterns(g);
  const f = format(g);
  ok(f.level === 0 && f.mask === 0, '오류 정정 M(00), 마스크 0');
  const res = reserved();
  const bits = [];
  let up = true;
  for (let col = N - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let k = 0; k < N; k++) {
      const y = up ? N - 1 - k : k;
      for (const x of [col, col - 1]) if (!res[y][x]) bits.push(g[y][x] !== ((x + y) % 2 === 0));
    }
    up = !up;
  }
  ok(bits.length === 134 * 8 + 7, '데이터 모듈 수 ' + bits.length);
  const words = [];
  for (let i = 0; i < 134; i++) words.push(bits.slice(i * 8, i * 8 + 8).reduce((v, b) => v * 2 + b, 0));
  const blocks = [[], []];
  words.forEach((w, i) => blocks[i % 2].push(w));
  for (const blk of blocks) {
    for (let p = 0; p < 24; p++) {
      let s = 0;
      for (const w of blk) s = mul(s, EXP[p]) ^ w;
      ok(s === 0, '리드솔로몬 신드롬 ' + p);
    }
  }
  const data = [...blocks[0].slice(0, 43), ...blocks[1].slice(0, 43)];
  const stream = data.flatMap(w => [...Array(8)].map((_, i) => (w >> (7 - i)) & 1));
  const read = (pos, n) => stream.slice(pos, pos + n).reduce((v, b) => v * 2 + b, 0);
  ok(read(0, 4) === 4, '바이트 모드');
  const len = read(4, 8);
  const body = Uint8Array.from({ length: len }, (_, i) => read(12 + i * 8, 8));
  return new TextDecoder('utf-8', { fatal: true }).decode(body);
}

const routes = [
  '2028.html?range=all&start=08%3A40',
  'intro.html?set=20281119&subject=tam2#trial',
  'intro.html?set=202801&subject=kor#trial',
  'intro.html?과목=국어',
  '시간표',
  '',
  'a'.repeat(84 - BASE.length),
  'x'.repeat(84 - BASE.length - 3) + '한',
];
for (const r of routes) {
  let got;
  try { got = decode(r); } catch (e) { got = '오류 ' + e.message; }
  ok(got === BASE + r, `주소 ${JSON.stringify(r)} → ${JSON.stringify(got)}`);
}
let threw = false;
try { grab('a'.repeat(85 - BASE.length)); } catch (e) { threw = e instanceof RangeError; }
ok(threw, '84바이트를 넘으면 RangeError');

// 공개 페이지: 검색·공유 주소가 새 주소이고, 공유 이미지가 실제로 있으며, 이름 뒤 조사가 맞는지 봅니다.
const pub = new URL('../public/', import.meta.url), read = f => fs.readFileSync(new URL(f, pub), 'utf8');
const sitemap = read('sitemap.xml');
for (const f of ['intro.html', '2028.html', 'classroom.html', 'invite.html', 'academy.html', 'privacy.html', 'terms.html']) {
  const html = read(f);
  ok(html.includes(`rel="canonical" href="${BASE}${f}"`), f + ' 대표 주소');
  ok(/name="description"\s+content="[^"]{20,}"/.test(html), f + ' 설명');
  ok(sitemap.includes(`<loc>${BASE}${f}</loc>`), f + ' sitemap');
  ok(!/수능실전(?:는|가|를|와|로)(?![가-힣])/.test(html), f + ' 이름 뒤 조사');
  const image = html.match(/property="og:image" content="([^"]+)"/)?.[1];
  if (image) ok(image.startsWith(BASE) && fs.existsSync(new URL(image.slice(BASE.length).split('?')[0], pub)), f + ' 공유 이미지');
}
// 인쇄용 연습지의 링크도 새 주소입니다(PDF 링크 글자는 8진수로 적힐 수 있습니다).
const pdf = fs.readFileSync(new URL('intro/30s-omr.pdf', pub), 'latin1').replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
ok(pdf.includes(BASE + 'intro.html?set=202801&subject=kor#trial') && !pdf.includes('markingday'), '연습지 링크');

console.log(fail ? `실패 ${fail}건` : `QR과 공개 주소 확인 통과 (${routes.length}개 주소)`);
process.exit(fail ? 1 : 0);
