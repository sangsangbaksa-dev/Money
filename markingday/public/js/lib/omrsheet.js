// 학원용 OMR 답안지: 칸 위치(mm)와 사진 읽기. 인쇄와 읽기가 같은 좌표를 써요.
// 사진은 이 기기에서만 읽어요. 서버로 보내지 않아요.
export const SHEET = { W: 190, H: 267, MK: 6, BW: 4.2, BH: 6, CODE: 20, CS: 3.4 };
const MARKS = [[6, 6], [184, 6], [6, 261], [184, 261]]; // 왼위, 오른위, 왼아래, 오른아래 (가운데 좌표)

export function layout(n, k) {
  const cols = Math.min(4, Math.ceil(n / 25)), per = Math.ceil(n / cols), colW = 176 / cols;
  const q = [];
  for (let i = 0; i < n; i++) {
    const c = Math.floor(i / per), r = i % per, x0 = 10 + c * colW, y = 54 + r * 8;
    q.push({ n: i + 1, lx: x0, y, b: Array.from({ length: k }, (_, v) => [x0 + 12 + v * 6, y]) });
  }
  const code = Array.from({ length: SHEET.CODE }, (_, i) => [42 + i * 5.2, 257]);
  return { q, code, marks: MARKS, cols, per };
}
// 학생·시험 번호를 답안지 아래 검은 네모 20개(학생 16칸 + 시험 4칸)로 찍어요
export const hash = (s, bits) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h & ((1 << bits) - 1); };
export const codeBits = (rosterId, examId) => { const v = hash(rosterId, 16) * 16 + hash(examId, 4); return Array.from({ length: SHEET.CODE }, (_, i) => (v >> (SHEET.CODE - 1 - i)) & 1); };

// 4점 대응으로 mm → 사진 픽셀 변환(호모그래피)
export function homography(src, dst) {
  const A = [], b = [];
  src.forEach(([x, y], i) => { const [u, v] = dst[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v); });
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    if (Math.abs(A[c][c]) < 1e-12) throw new Error('모서리 위치가 이상해요');
    for (let r = 0; r < 8; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; for (let j = c; j < 8; j++) A[r][j] -= f * A[c][j]; b[r] -= f * b[c]; }
  }
  const h = b.map((v, i) => v / A[i][i]);
  return (x, y) => { const d = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / d, (h[3] * x + h[4] * y + h[5]) / d]; };
}

function otsu(r) {
  const hist = new Array(256).fill(0); for (let i = 0; i < r.length; i += 3) hist[r[i]]++;
  const tot = hist.reduce((a, b) => a + b, 0); let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sB = 0, wB = 0, best = 0, t = 128;
  for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = tot - wB; if (!wF) break; sB += i * hist[i];
    const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; t = i; } }
  return Math.max(50, Math.min(200, t));
}
// 검은 네모 후보: 정사각형에 가깝고 꽉 찬 덩어리
function blobs(dark, w, h) {
  const seen = new Uint8Array(w * h), out = [], st = new Int32Array(w * h), lo = (Math.min(w, h) * 0.012) ** 2, hi = (Math.min(w, h) * 0.09) ** 2;
  for (let s = 0; s < w * h; s++) {
    if (!dark[s] || seen[s]) continue;
    let top = 0, area = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; st[top++] = s; seen[s] = 1;
    while (top) { const p = st[--top], x = p % w, y = (p - x) / w; area++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const q of [p - 1, p + 1, p - w, p + w]) { if (q < 0 || q >= w * h || seen[q] || !dark[q]) continue; if ((q === p - 1 && x === 0) || (q === p + 1 && x === w - 1)) continue; seen[q] = 1; st[top++] = q; } }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (area >= lo && area <= hi && bw / bh > 0.7 && bw / bh < 1.4 && area / (bw * bh) > 0.7) out.push({ x: sx / area, y: sy / area, area });
  }
  return out;
}
const NOMARK = '답안지 네 모서리의 검은 네모를 찾지 못했어요. 답안지 전체가 나오게, 밝은 곳에서 위에서 똑바로 찍어 주세요.';
// img = { width, height, data(RGBA) }. 빨간 줄은 빨강 채널에서 밝아서 사라지고, 검은·파란 펜만 어둡게 남아요.
export function readSheet(img, n, k) {
  const { width: w, height: h, data } = img, r = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) r[i] = data[i * 4];
  const t = otsu(r), dark = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) dark[i] = r[i] < t ? 1 : 0;
  let c = blobs(dark, w, h); if (c.length < 4) throw new Error(NOMARK);
  const big = Math.max(...c.map(b => b.area)); c = c.filter(b => b.area > big * 0.35);
  const pick = f => c.reduce((a, b) => (f(b) > f(a) ? b : a));
  const m = [pick(b => -(b.x + b.y)), pick(b => b.x - b.y), pick(b => b.y - b.x), pick(b => b.x + b.y)];
  if (new Set(m).size < 4) throw new Error(NOMARK);
  const H = homography(MARKS, m.map(b => [b.x, b.y])), L = layout(n, k);
  const fill = (cx, cy, rx, ry) => { let on = 0, all = 0;
    for (let i = -3; i <= 3; i++) for (let j = -4; j <= 4; j++) { const dx = i / 3, dy = j / 4; if (dx * dx + dy * dy > 1) continue;
      const [u, v] = H(cx + dx * rx, cy + dy * ry), x = Math.round(u), y = Math.round(v); all++; if (x >= 0 && y >= 0 && x < w && y < h && dark[y * w + x]) on++; }
    return on / all; };
  const answers = [], flags = [], fills = [];
  for (const q of L.q) {
    const f = q.b.map(([x, y]) => fill(x, y, 1.5, 2.3)); fills.push(f);
    const o = f.map((v, i) => [v, i + 1]).sort((a, b) => b[0] - a[0]), [top, sec] = [o[0][0], o[1] ? o[1][0] : 0];
    if (top < 0.3) answers.push(0);
    else if (sec >= 0.3 && sec > top * 0.6) { answers.push(0); flags.push({ q: q.n, why: '두 개 이상' }); }
    else { answers.push(o[0][1]); if (top < 0.5) flags.push({ q: q.n, why: '흐림' }); }
  }
  const bits = L.code.map(([x, y]) => (fill(x, y, 1.1, 1.1) > 0.5 ? 1 : 0)), v = bits.reduce((a, b) => a * 2 + b, 0);
  return { answers, flags, fills, sid: v >> 4, xid: v & 15, corners: m.map(b => [Math.round(b.x), Math.round(b.y)]) };
}
