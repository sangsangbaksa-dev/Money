// 학원용 OMR 답안지: 칸 위치(mm)와 사진 읽기. 인쇄와 읽기가 같은 좌표를 써요.
// 사진은 이 기기에서만 읽어요. 서버로 보내지 않아요.
export const SHEET = { W: 190, H: 267, MK: 6, BW: 4.2, BH: 6, CODE: 20, CS: 3.4 };
const MARKS = [[6, 6], [184, 6], [6, 261], [184, 261]]; // 왼위, 오른위, 왼아래, 오른아래 (가운데 좌표)
// 빈칸으로 읽은 문항에 종이보다 뚜렷한 자국이 있는지 보는 값. 더 옅은 것까지 재서(lo~hi) 가장 진한 칸이 다음 칸보다 얼마나 진한지 견줘요.
// 잡음·그늘·흐린 초점·흑백 인쇄를 섞은 답안지에서 빈칸의 차이는 최대 0.09(첫째-둘째), 0.14(둘째-셋째)였고, 검정 25% 진하기 자국은 0.3 넘게 나왔어요
const FAINT = { lo: 12, hi: 48, one: 0.14, two: 0.2 };
const MIN_MARK = 0.3; // 혼자 있으면 답으로 읽을 만한 자국은 더 진한 답 옆에서도 확인해요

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
// 문항 수를 a에서 b로 바꿔도 이미 인쇄한 답안지의 칸 자리가 그대로인지(한 줄에 드는 문항 수가 바뀌면 자리가 달라져요)
export const sameSpots = (a, b) => { const p = layout(a, 1).q, q = layout(b, 1).q; return p.slice(0, Math.min(a, b)).every((o, i) => o.lx === q[i].lx && o.y === q[i].y); };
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
    if (Math.abs(A[c][c]) < 1e-12) throw new Error('모서리 위치를 인식할 수 없습니다');
    for (let r = 0; r < 8; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; for (let j = c; j < 8; j++) A[r][j] -= f * A[c][j]; b[r] -= f * b[c]; }
  }
  const h = b.map((v, i) => v / A[i][i]);
  return (x, y) => { const d = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / d, (h[3] * x + h[4] * y + h[5]) / d]; };
}

// 조명 고르게 하기: 칸마다 밝은 쪽(종이) 밝기를 재서 배경으로 삼고, 배경보다 얼마나 어두운지(0~255)로 바꿔요.
// 그늘·얼룩·어두운 책상이 있어도 종이 위 표시만 어둡게 남아요.
function darkness(r, w, h) {
  const B = Math.max(8, Math.ceil(Math.max(w, h) / 40)), gw = Math.ceil(w / B), gh = Math.ceil(h / B), g = new Float32Array(gw * gh), hist = new Int32Array(256);
  for (let by = 0; by < gh; by++) for (let bx = 0; bx < gw; bx++) {
    hist.fill(0); let cnt = 0; const y1 = Math.min(h, (by + 1) * B), x1 = Math.min(w, (bx + 1) * B);
    for (let y = by * B; y < y1; y += 2) for (let x = bx * B; x < x1; x += 2) { hist[r[y * w + x]]++; cnt++; }
    let need = cnt * 0.05, v = 255; while (v > 0 && need > 0) need -= hist[v--]; g[by * gw + bx] = v + 1;
  }
  const mx = new Float32Array(gw * gh), sm = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let m = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const yy = y + j, xx = x + i; if (yy >= 0 && xx >= 0 && yy < gh && xx < gw && g[yy * gw + xx] > m) m = g[yy * gw + xx]; }
    mx[y * gw + x] = m; }
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let s = 0, c = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const yy = y + j, xx = x + i; if (yy >= 0 && xx >= 0 && yy < gh && xx < gw) { s += mx[yy * gw + xx]; c++; } }
    sm[y * gw + x] = s / c; }
  const D = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) / B - 0.5)), y0 = Math.floor(fy), y1 = Math.min(gh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / B - 0.5)), x0 = Math.floor(fx), x1 = Math.min(gw - 1, x0 + 1), tx = fx - x0;
      const bg = (sm[y0 * gw + x0] * (1 - tx) + sm[y0 * gw + x1] * tx) * (1 - ty) + (sm[y1 * gw + x0] * (1 - tx) + sm[y1 * gw + x1] * tx) * ty;
      const d = (bg - r[y * w + x]) / Math.max(bg, 90); D[y * w + x] = d <= 0 ? 0 : d >= 1 ? 255 : Math.round(d * 255);
    }
  }
  return D;
}
// 검은 네모 후보: 정사각형에 가깝고 꽉 찬 덩어리(사진 가장자리에 닿은 건 빼요)
function blobs(D, th, w, h) {
  const seen = new Uint8Array(w * h), out = [], st = new Int32Array(w * h), lo = (Math.min(w, h) * 0.01) ** 2, hi = (Math.max(w, h) * 0.08) ** 2;
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || D[s] < th) continue;
    let top = 0, area = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; st[top++] = s; seen[s] = 1;
    while (top) { const p = st[--top], x = p % w, y = (p - x) / w; area++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && !seen[p - 1] && D[p - 1] >= th) { seen[p - 1] = 1; st[top++] = p - 1; }
      if (x < w - 1 && !seen[p + 1] && D[p + 1] >= th) { seen[p + 1] = 1; st[top++] = p + 1; }
      if (y > 0 && !seen[p - w] && D[p - w] >= th) { seen[p - w] = 1; st[top++] = p - w; }
      if (y < h - 1 && !seen[p + w] && D[p + w] >= th) { seen[p + w] = 1; st[top++] = p + w; } }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (x0 === 0 || y0 === 0 || x1 === w - 1 || y1 === h - 1) continue;
    if (area >= lo && area <= hi && bw / bh > 0.6 && bw / bh < 1.65 && area / (bw * bh) > 0.6) out.push({ x: sx / area, y: sy / area, area });
  }
  return out;
}
// 사진을 거꾸로·옆으로 찍어도 읽어요: 모서리 네 개를 돌려 맞춰 보고(왼위·오른위·왼아래·오른아래 순서)
const TURN = [[0, 1, 2, 3], [3, 2, 1, 0], [1, 3, 0, 2]]; // 그대로, 180도, 90도
const NOMARK = '답안지 네 모서리의 검은 네모를 찾을 수 없습니다. 답안지 전체가 나오게, 밝은 곳에서 위에서 똑바로 찍어 주세요.';
// 사진 위쪽이 잘리면 색칠한 답을 기준점으로 고를 수 있어요. 네모는 타원과 달리 꼭짓점 안쪽까지
// 검고 각 변 바로 바깥은 밝아요. 어두운 종이도 읽도록 가운데와 비교해요. 거리 단위는 mm예요.
function hasSquareEdges(H, at) {
  for (const [cx, cy] of MARKS) {
    let center = 0, inner = 0, outer = 0, count = 0;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) center += at(H, cx + x, cy + y);
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        const d = 2.25 + i * 0.12, r = 3.7 + i * 0.15;
        inner += at(H, cx + dx * d, cy + dy * d);
        const a = at(H, cx + dx * r, cy + dy * 0.4), b = at(H, cx + dx * 0.4, cy + dy * r);
        if (a >= 0) { outer += a; count++; } // 흰 여백이 사진 밖이면 그 지점만 빼요
        if (b >= 0) { outer += b; count++; }
      }
    }
    if (!count || center <= 0 || inner / 12 - outer / count < 0.35 * (center / 9)) return false;
  }
  return true;
}
// 후보 4개를 골라 답안지 모양으로 맞춰 보고, 네모 안은 까맣고 바로 바깥은 하얀지로 점수를 매겨요
function bestCorners(c, at) {
  c = c.sort((a, b) => b.area - a.area).slice(0, 14);
  let best = null;
  for (let a = 0; a < c.length; a++) for (let b = a + 1; b < c.length; b++) for (let e = b + 1; e < c.length; e++) for (let f = e + 1; f < c.length; f++) {
    const s4 = [c[a], c[b], c[e], c[f]], ar = s4.map(o => o.area);
    if (Math.max(...ar) > Math.min(...ar) * 3) continue;
    const pick = g => s4.reduce((p, q) => (g(q) > g(p) ? q : p));
    let m = [pick(o => -(o.x + o.y)), pick(o => o.x - o.y), pick(o => o.y - o.x), pick(o => o.x + o.y)];
    if (new Set(m).size < 4) continue;
    // 볼록한 사각형인지(왼위→오른위→오른아래→왼아래)
    const P = [m[0], m[1], m[3], m[2]]; let sgn = 0, ok = true;
    for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i + 1) % 4], r2 = P[(i + 2) % 4], cr = (q.x - p.x) * (r2.y - q.y) - (q.y - p.y) * (r2.x - q.x); if (!sgn) sgn = Math.sign(cr); else if (Math.sign(cr) !== sgn) ok = false; }
    if (!ok) continue;
    // 옆으로 찍은 사진(가로가 더 긴 사각형)은 90도 돌려 맞춰요. 반대쪽 90도·180도는 readSheet가 골라요
    const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    if (d(m[0], m[1]) + d(m[2], m[3]) > d(m[0], m[2]) + d(m[1], m[3])) m = TURN[2].map(i => m[i]);
    let H; try { H = homography(MARKS, m.map(o => [o.x, o.y])); } catch { continue; }
    let inS = 0, inN = 0, outS = 0, outN = 0, aS = 0;
    for (let k2 = 0; k2 < 4; k2++) {
      const [mx, my] = MARKS[k2];
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const d = at(H, mx + i * 1.1, my + j * 1.1); if (d >= 0) { inS += d; inN++; } }
      for (let t = 0; t < 16; t++) { const an = (t / 16) * 2 * Math.PI, d = at(H, mx + 4.6 * Math.cos(an) / Math.max(Math.abs(Math.cos(an)), Math.abs(Math.sin(an))), my + 4.6 * Math.sin(an) / Math.max(Math.abs(Math.cos(an)), Math.abs(Math.sin(an)))); if (d >= 0) { outS += d; outN++; } }
      const [u0, v0] = H(mx - 3, my - 3), [u1, v1] = H(mx + 3, my - 3), [u2, v2] = H(mx - 3, my + 3), pa = Math.abs((u1 - u0) * (v2 - v0) - (v1 - v0) * (u2 - u0));
      const ratio = m[k2].area / Math.max(1, pa); aS += Math.min(ratio, 1 / ratio);
    }
    if (inN < 60 || outN < 40) continue;
    const score = inS / inN - 1.5 * (outS / outN) + 0.5 * (aS / 4);
    if (!best || score > best.score) best = { score, m, H };
  }
  return best && best.score > 0.45 ? best : null;
}
// img = { width, height, data(RGBA) }. 빨간 줄은 빨강 채널에서 밝아서 사라지고, 검은·파란 펜·연필만 어둡게 남아요.
// ok(sid, xid)는 고를 수 있는 학생·시험 번호인지 알려 주는 함수(없어도 돼요). 빈 답안지를 거꾸로 찍어도 번호를 바로 읽게 해요
export function readSheet(img, n, k, ok) {
  const { width: w, height: h, data } = img, r = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) r[i] = data[i * 4];
  const D = darkness(r, w, h);
  const at = (H, x, y) => { const [u, v] = H(x, y), X = Math.round(u), Y = Math.round(v); return X >= 0 && Y >= 0 && X < w && Y < h ? D[Y * w + X] / 255 : -1; };
  let found = null;
  for (const th of [140, 175, 105, 205]) { const c = blobs(D, th, w, h); if (c.length >= 4) { const b = bestCorners(c, at); if (b && (!found || b.score > found.score)) found = b; if (found && found.score > 0.7) break; } }
  if (!found || !hasSquareEdges(found.H, at)) throw new Error(NOMARK);
  const { m } = found, L = layout(n, k);
  // 칸 안을 촘촘히 찍어 '얼마나 어두운지'를 부드럽게 셈: 아주 옅은 건 0, 연필 정도면 1
  const read = H => {
    const fill = (cx, cy, rx, ry, lo, hi) => { let on = 0, all = 0;
      for (let i = -4; i <= 4; i++) for (let j = -5; j <= 5; j++) { const dx = i / 4, dy = j / 5; if (dx * dx + dy * dy > 1) continue;
        const [u, v] = H(cx + dx * rx, cy + dy * ry), x = Math.round(u), y = Math.round(v); all++;
        if (x >= 0 && y >= 0 && x < w && y < h) { const d = D[y * w + x]; on += d <= lo ? 0 : d >= hi ? 1 : (d - lo) / (hi - lo); } }
      return on / all; };
    const answers = [], flags = [], fills = []; let sure = 0;
    for (const q of L.q) {
      const raw = q.b.map(([x, y]) => fill(x, y, 1.5, 2.3, 40, 110)), base = Math.min(...raw);
      // 한 문항 안에서 가장 옅은 칸을 바탕으로 빼서 번짐·그늘을 지워요(칸이 2개 이상일 때만)
      const f = raw.map(v => Math.round(Math.max(0, raw.length > 2 ? v - base * 0.8 : v) * 1000) / 1000); fills.push(f);
      const o = f.map((v, i) => [v, i + 1]).sort((a, b) => b[0] - a[0]), [top, sec] = [o[0][0], o[1] ? o[1][0] : 0];
      // 전부 칠하면 바탕을 뺀 뒤 모두 옅어져요. 지웠다 덧칠한 칸도 뚜렷하면 답을 고르지 않아요.
      if (sec >= MIN_MARK || (raw.length > 2 && base >= 0.65)) { answers.push(0); flags.push({ q: q.n, why: '두 개 이상' }); }
      else if (top < MIN_MARK) {
        answers.push(0);
        const s = q.b.map(([x, y]) => fill(x, y, 1.5, 2.3, FAINT.lo, FAINT.hi)).sort((a, b) => b - a);
        if (s[0] - s[1] > FAINT.one || s[1] - s[2] > FAINT.two) flags.push({ q: q.n, why: '흐림' });
      }
      else { answers.push(o[0][1]); if (top < 0.5) flags.push({ q: q.n, why: '흐림' }); else sure++; }
    }
    const bits = L.code.map(([x, y]) => (fill(x, y, 1.1, 1.1, 90, 150) > 0.5 ? 1 : 0));
    return { answers, flags, fills, bits, sure };
  };
  // 그대로와 180도 돌린 것을 둘 다 읽어 골라요(읽기는 몇 ms라 느려지지 않아요)
  // 학생·시험 번호가 한쪽만 맞으면 그쪽, 아니면 또렷하게 칠한 문항이 더 많은 쪽(같으면 그대로)
  const two = [0, 1].map(t => {
    const c4 = TURN[t].map(i => m[i]), res = read(t ? homography(MARKS, c4.map(o => [o.x, o.y])) : found.H), v = res.bits.reduce((a, b) => a * 2 + b, 0);
    return { ...res, c4, sid: v >> 4, xid: v & 15, good: !!(ok && ok(v >> 4, v & 15)) };
  });
  const { answers, flags, fills, sid, xid, c4 } = two[0].good !== two[1].good ? two.find(r => r.good) : two[1].sure > two[0].sure ? two[1] : two[0];
  return { answers, flags, fills, sid, xid, corners: c4.map(b => [Math.round(b.x), Math.round(b.y)]) };
}
