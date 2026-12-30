// 학원용 OMR 답안지: 칸 위치(mm)와 사진 읽기. 인쇄와 읽기가 같은 좌표를 써요.
// 사진은 이 기기에서만 읽어요. 서버로 보내지 않아요.
export const SHEET = { W: 190, H: 267, MK: 6, BW: 4.2, BH: 6, CODE: 20, CS: 3.4 };
const MARKS = [[6, 6], [184, 6], [6, 261], [184, 261]]; // 왼위, 오른위, 왼아래, 오른아래 (가운데 좌표)
// 빈칸으로 읽은 문항에 종이보다 뚜렷한 자국이 있는지 보는 값. 더 옅은 것까지 재서(lo~hi) 가장 진한 칸이 다음 칸보다 얼마나 진한지 견줘요.
// 잡음·그늘·흐린 초점·흑백 인쇄를 섞은 답안지에서 빈칸의 차이는 최대 0.09(첫째-둘째), 0.14(둘째-셋째)였고, 검정 25% 진하기 자국은 0.3 넘게 나왔어요
const FAINT = { lo: 12, hi: 48, one: 0.14, two: 0.2 };
const MIN_MARK = 0.3; // 혼자 있으면 답으로 읽을 만한 자국
const SECOND = 0.2; // 진한 답 옆에 이만큼 칠한 칸이 또 있으면 답을 고르지 않고 물어봐요(칸 바로 옆 종이와 견줘서 전보다 조금 낮게 나와요)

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
const NOFIT = '답안지의 칸 위치를 확인할 수 없어 채점하지 않았습니다. 이 시험의 답안지가 맞는지 확인하고, 종이를 평평하게 펴서 네 모서리의 검은 네모가 모두 보이게 밝은 곳에서 다시 촬영해 주세요.';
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
// 후보 4개를 골라 답안지 모양으로 맞춰 보고, 네모 안은 까맣고 바로 바깥은 하얀지로 점수를 매겨요. 점수가 높은 몇 벌을 돌려줘요
function cornerSets(c, at, w, h) {
  c = c.sort((a, b) => b.area - a.area).slice(0, 22);
  const out = [], min = Math.min(w, h) * 0.25;
  for (let a = 0; a < c.length; a++) for (let b = a + 1; b < c.length; b++) for (let e = b + 1; e < c.length; e++) for (let f = e + 1; f < c.length; f++) {
    // 가까이서 비스듬히 찍으면 먼 쪽 네모가 가까운 쪽의 1/4까지 작아져요(넓이 순서로 골랐으니 첫째와 넷째만 견줘요)
    if (c[a].area > c[f].area * 6) break;
    const s4 = [c[a], c[b], c[e], c[f]];
    const pick = g => { let p = s4[0], v = g(p); for (let i = 1; i < 4; i++) { const t = g(s4[i]); if (t > v) { v = t; p = s4[i]; } } return p; };
    let m = [pick(o => -(o.x + o.y)), pick(o => o.x - o.y), pick(o => o.y - o.x), pick(o => o.x + o.y)];
    if (m[0] === m[1] || m[0] === m[2] || m[0] === m[3] || m[1] === m[2] || m[1] === m[3] || m[2] === m[3]) continue;
    // 볼록한 사각형인지(왼위→오른위→오른아래→왼아래)
    const P = [m[0], m[1], m[3], m[2]]; let sgn = 0, ok = true;
    for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i + 1) % 4], r2 = P[(i + 2) % 4], cr = (q.x - p.x) * (r2.y - q.y) - (q.y - p.y) * (r2.x - q.x); if (!sgn) sgn = Math.sign(cr); else if (Math.sign(cr) !== sgn) ok = false; }
    if (!ok) continue;
    // 옆으로 찍은 사진(가로가 더 긴 사각형)은 90도 돌려 맞춰요. 반대쪽 90도·180도는 readSheet가 골라요
    const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    if (d(m[0], m[1]) + d(m[2], m[3]) > d(m[0], m[2]) + d(m[1], m[3])) m = TURN[2].map(i => m[i]);
    const top = d(m[0], m[1]), bot = d(m[2], m[3]), lf = d(m[0], m[2]), rt = d(m[1], m[3]);
    if (Math.min(top, bot) < min || Math.max(top, bot) > Math.min(top, bot) * 2.2 || Math.max(lf, rt) > Math.min(lf, rt) * 2.2) continue;
    let H; try { H = homography(MARKS, m.map(o => [o.x, o.y])); } catch { continue; }
    let inS = 0, inN = 0, outS = 0, outN = 0, aS = 0, weak = 1;
    for (let k2 = 0; k2 < 4; k2++) {
      const [mx, my] = MARKS[k2]; let s = 0, c2 = 0;
      const [u0, v0] = H(mx - 3, my - 3), [u1, v1] = H(mx + 3, my - 3), [u2, v2] = H(mx - 3, my + 3), pa = Math.abs((u1 - u0) * (v2 - v0) - (v1 - v0) * (u2 - u0));
      const ratio = m[k2].area / Math.max(1, pa), fit = Math.min(ratio, 1 / ratio); aS += fit; if (fit < 0.25) { weak = 0; break; }
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const d = at(H, mx + i * 1.1, my + j * 1.1); if (d >= 0) { s += d; c2++; } }
      inS += s; inN += c2;
      for (let t = 0; t < 16; t++) { const an = (t / 16) * 2 * Math.PI, d = at(H, mx + 4.6 * Math.cos(an) / Math.max(Math.abs(Math.cos(an)), Math.abs(Math.sin(an))), my + 4.6 * Math.sin(an) / Math.max(Math.abs(Math.cos(an)), Math.abs(Math.sin(an)))); if (d >= 0) { outS += d; outN++; } }
    }
    if (!weak || inN < 60 || outN < 40) continue;
    const score = inS / inN - 1.5 * (outS / outN) + 0.5 * (aS / 4);
    if (score > 0.2) out.push({ score, m, H });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 6);
}

// ───── 칸 자리 맞추기 ─────
// 모서리만 믿으면 종이가 휘었거나 다른 검은 것을 모서리로 잡았을 때 옆 칸을 읽어요. 그래서 인쇄된 칸 테두리가 정말 그 자리에 있는지 보고,
// 어긋난 만큼 옮겨요. 테두리는 빨강 채널에서 사라지니 초록 채널로 봐요(흑백 인쇄는 어느 채널이든 보여요).
const RING = [[-1.95, -1], [-1.95, 0], [-1.95, 1], [1.95, -1], [1.95, 0], [1.95, 1], [0, -2.85], [0, 2.85], [-1.35, -2.35], [1.35, -2.35], [-1.35, 2.35], [1.35, 2.35]];
const RINGMIN = 0.1; // 테두리가 이보다 옅으면 칸 자리를 확인하지 못한 것으로 봐요(아는 학생·시험 번호가 읽혔으면 0.05까지)
const GAPY = [-2.6, -1.3, 0, 1.3, 2.6];
// 한 문항의 표본점을 사진 픽셀로(문항 가운데에서 반듯하게 펴서). ring은 칸마다 12점, gap은 칸 사이 흰 종이
function spots(H, q) {
  const k = q.b.length, cx = (q.b[0][0] + q.b[k - 1][0]) / 2, cy = q.y, [u, v] = H(cx, cy), [ux, vx] = H(cx + 6, cy), [uy, vy] = H(cx, cy + 6);
  const J = [(ux - u) / 6, (uy - u) / 6, (vx - v) / 6, (vy - v) / 6], ring = [], gap = [];
  const put = (l, x, y) => { const a = x - cx, b = y - cy; l.push(u + J[0] * a + J[1] * b, v + J[2] * a + J[3] * b); };
  for (const [x, y] of q.b) for (const [a, b] of RING) put(ring, x + a, y + b);
  for (let i = 0; i <= k; i++) for (const b of GAPY) put(gap, q.b[0][0] - 3 + i * 6, cy + b);
  return { J, ring, gap };
}
// (dx, dy)mm 옮겼을 때 칸 테두리가 칸 사이 종이보다 얼마나 어두운지. 종이 밝기로 나눠 그늘 속에서도 같은 값이 나와요
function contrast(G, w, h, s, dx, dy) {
  const ox = s.J[0] * dx + s.J[1] * dy + 0.5, oy = s.J[2] * dx + s.J[3] * dy + 0.5; let a = 0, b = 0;
  for (let i = 0; i < s.ring.length; i += 2) { const x = (s.ring[i] + ox) | 0, y = (s.ring[i + 1] + oy) | 0; if (x < 0 || y < 0 || x >= w || y >= h) return -1; a += G[y * w + x]; }
  for (let i = 0; i < s.gap.length; i += 2) { const x = (s.gap[i] + ox) | 0, y = (s.gap[i + 1] + oy) | 0; if (x < 0 || y < 0 || x >= w || y >= h) return -1; b += G[y * w + x]; }
  a /= s.ring.length / 2; b /= s.gap.length / 2; return (b - a) / Math.max(b, 20);
}
function search(G, w, h, s, x0, y0, rx, ry, st) {
  let best = { c: -1, dx: x0, dy: y0 };
  for (let i = -rx; i <= rx; i++) for (let j = -ry; j <= ry; j++) { const dx = x0 + i * st, dy = y0 + j * st, c = contrast(G, w, h, s, dx, dy); if (c > best.c) best = { c, dx, dy }; }
  return best;
}
// 문항마다 어긋난 양을 매끄러운 곡면(이차식)으로 이어요. 혼자 엉뚱한 문항은 힘을 줄여요
function surface(P) {
  const f = (x, y) => { const X = (x - 95) / 95, Y = (y - 133.5) / 133.5; return [1, X, Y, X * X, X * Y, Y * Y]; };
  let cx = [0, 0, 0, 0, 0, 0], cy = cx; const ev = (c, b) => b.reduce((s, v, i) => s + v * c[i], 0);
  for (let it = 0; it < 5; it++) {
    const M = Array.from({ length: 6 }, (_, i) => Array.from({ length: 8 }, (_, j) => (i === j ? 0.05 : 0)));
    for (const p of P) { const b = f(p.x, p.y), e = it ? Math.hypot(ev(cx, b) - p.dx, ev(cy, b) - p.dy) : 0, W = p.w / (1 + (e / 0.7) ** 2); for (let i = 0; i < 6; i++) { for (let j = 0; j < 6; j++) M[i][j] += W * b[i] * b[j]; M[i][6] += W * b[i] * p.dx; M[i][7] += W * b[i] * p.dy; } }
    for (let c = 0; c < 6; c++) { for (let r = 0; r < 6; r++) { if (r === c) continue; const t = M[r][c] / M[c][c]; for (let j = c; j < 8; j++) M[r][j] -= t * M[c][j]; } }
    cx = M.map((r, i) => r[6] / r[i]); cy = M.map((r, i) => r[7] / r[i]);
  }
  return (x, y) => { const b = f(x, y); return [ev(cx, b), ev(cy, b)]; };
}
const mid = l => [...l].sort((a, b) => a - b)[l.length >> 1] ?? 0;
// H로 편 답안지에서 문항마다 옮길 양을 찾아요. quick이면 몇 문항만 봐서 어느 모서리 묶음이 맞는지 견줘요
function align(G, w, h, H, L, quick) {
  const step = quick ? Math.max(1, Math.floor(L.q.length / 9)) : 1, Q = L.q.filter((_, i) => i % step === 0), S = Q.map(q => spots(H, q)), x = q => (q.b[0][0] + q.b.at(-1)[0]) / 2;
  const P = Q.map((q, i) => { const b = search(G, w, h, S[i], 0, 0, 5, 6, 0.55); return { ...b, x: x(q), y: q.y, w: Math.max(0, b.c) ** 2 * 100 }; });
  const at = surface([...P, ...MARKS.map(([x, y]) => ({ x, y, dx: 0, dy: 0, w: 1 }))]);
  const D = Q.map((q, i) => { const [a, b] = at(x(q), q.y); return search(G, w, h, S[i], a, b, 3, 3, 0.3); });
  return { D, S, at, c: D.reduce((a, b) => a + Math.max(0, b.c), 0) / D.length };
}
// 칸 하나의 테두리 12점만 봐요(왼쪽 끝이나 오른쪽 끝 칸이 비어 있으면 한 칸 밀린 거예요)
function ringOf(G, w, h, s, o, v) {
  const ox = s.J[0] * o.dx + s.J[1] * o.dy + 0.5, oy = s.J[2] * o.dx + s.J[3] * o.dy + 0.5, g = (l, i) => { const x = (l[i] + ox) | 0, y = (l[i + 1] + oy) | 0; return x < 0 || y < 0 || x >= w || y >= h ? 0 : G[y * w + x]; };
  let a = 0, b = 0; for (let i = 0; i < 12; i++) a += g(s.ring, (v * 12 + i) * 2); for (let i = 0; i < 10; i++) b += g(s.gap, (v * 5 + i) * 2);
  a /= 12; b /= 10; return (b - a) / Math.max(b, 20);
}

// 학생·시험 번호 20칸. 종이가 휘면 가운데가 어긋나서 조금씩 옮겨 보고, 아는 번호가 나오는 자리나 가장 또렷한 자리를 써요
function readCode(D, w, h, H, L, ex, ey, ok) {
  let id = null;
  const one = (dx, dy) => {
    let v = 0, sure = 0, dim = 0, on = 0;
    for (const [x, y] of L.code) {
      let s = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const [a, b] = H(x + dx + i * 0.9, y + dy + j * 0.9), X = Math.round(a), Y = Math.round(b); if (X >= 0 && Y >= 0 && X < w && Y < h) s += D[Y * w + X] / 2295; }
      let g = 0; for (const e of [-2.6, 2.6]) { const [a, b] = H(x + dx + e, y + dy), X = Math.round(a), Y = Math.round(b); g += X >= 0 && Y >= 0 && X < w && Y < h ? D[Y * w + X] / 510 : 0; }
      s = Math.max(0, (s - g) / Math.max(0.2, 1 - g)); // 그늘 속이면 옆 종이도 어두워요
      v = v * 2 + (s > 0.47 ? 1 : 0); on += s > 0.47; sure += s > 0.47 ? (s - 0.47) * 2 : 0.47 - s; // 네모를 비켜 가서 모두 흰 칸으로 읽히는 자리가 이기지 않게
      if (s > 0.25 && s < 0.7) dim++;
    }
    const good = dim < 4 && !!(ok && ok(v >> 4, v & 15)); // 흐릿한 칸이 많은 자리는 우연히 다른 학생 번호가 될 수 있어요
    if (!id || good > id.good || (good === id.good && sure > id.sure)) id = { v, sure, good, clear: !dim && on >= 3 };
  };
  for (const [x, y] of [[ex, ey], [0, 0]]) for (const dx of [0, -0.7, 0.7, -1.4, 1.4]) for (const dy of [0, -0.8, 0.8, -1.6, 1.6]) one(x + dx, y + dy);
  return id;
}

// img = { width, height, data(RGBA) }. 빨간 줄은 빨강 채널에서 밝아서 사라지고, 검은·파란 펜·연필만 어둡게 남아요.
// ok(sid, xid)는 고를 수 있는 학생·시험 번호인지 알려 주는 함수(없어도 돼요). 빈 답안지를 거꾸로 찍어도 번호를 바로 읽게 해요
export function readSheet(img, n, k, ok) {
  const { width: w, height: h, data } = img, r = new Uint8Array(w * h), G = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { r[i] = data[i * 4]; G[i] = data[i * 4 + 1]; }
  const D = darkness(r, w, h), L = layout(n, k);
  const at = (H, x, y) => { const [u, v] = H(x, y), X = Math.round(u), Y = Math.round(v); return X >= 0 && Y >= 0 && X < w && Y < h ? D[Y * w + X] / 255 : -1; };
  // 모서리 후보 몇 벌 × 두 방향 중에서 인쇄된 칸이 가장 잘 맞는 것을 골라요
  let found = null, any = false; const tried = new Set();
  for (const th of [140, 175, 105, 205]) {
    const c = blobs(D, th, w, h); if (c.length < 4) continue;
    for (const s of cornerSets(c, at, w, h)) {
      const key = s.m.map(o => `${Math.round(o.x / 6)},${Math.round(o.y / 6)}`).join(' '); if (tried.has(key)) continue; tried.add(key); any = true;
      for (const t of [0, 1]) { const c4 = TURN[t].map(i => s.m[i]), H = t ? homography(MARKS, c4.map(o => [o.x, o.y])) : s.H, a = align(G, w, h, H, L, true); if (!found || a.c > found.c) found = { c: a.c, c4, H, score: s.score }; }
    }
    if (found && found.c > 0.16 && found.score > 0.7) break;
  }
  if (!any || !hasSquareEdges(found.H, at)) throw new Error(NOMARK);
  let { H, c4 } = found; const A = align(G, w, h, H, L);
  // 인쇄된 테두리가 모든 문항, 특히 양쪽 끝 칸에 있는지 확인해요. 없으면 한 칸 밀렸거나 엉뚱한 곳이라 읽지 않아요(다른 답으로 읽는 것보다 다시 찍는 게 나아요)
  const rings = A.D.map((o, i) => Array.from({ length: k }, (_, v) => ringOf(G, w, h, A.S[i], o, v))), usual = mid(rings.flat());
  const rowOk = rings.map(l => mid(l) >= usual * 0.45 && Math.min(l[0], l[k - 1]) >= usual * 0.3), col = v => mid(rings.map(l => l[v])) / usual;
  // 칸 간격(가로 6mm, 세로 8mm)의 절반 가까이 어긋나면 어느 칸인지 가릴 수 없어요
  const far = A.D.filter(o => Math.abs(o.dx) > 2.5 || Math.abs(o.dy) > 3.3).length;
  let id = readCode(D, w, h, H, L, ...A.at(95, 257), ok);
  // 보기 4개로 인쇄한 뒤 시험을 5개로 바꾼 답안지: 마지막 칸만 없고 번호가 맞고 첫 칸 왼쪽에 칸이 없으면 자리는 맞아요
  const four = k > 4 && id.good && col(k - 1) < 0.5 && col(k - 2) > 0.5 && mid(A.D.map((o, i) => ringOf(G, w, h, A.S[i], { dx: o.dx - 6, dy: o.dy }, 0))) < usual * 0.5;
  if (four) rings.forEach((l, i) => { rowOk[i] = mid(l) >= usual * 0.45; });
  if (usual < (id.good ? RINGMIN / 2 : RINGMIN) || col(0) < 0.5 || (col(k - 1) < 0.5 && !four) || far || rowOk.filter(v => !v).length > n * 0.3) {
    // 테두리가 아예 안 보이는 사진(아주 연하게 인쇄한 종이)은 네 모서리와 번호 칸이 모두 또렷할 때만 모서리 자리 그대로 읽어요
    // 몇 줄만 테두리가 또렷하면 연한 인쇄가 아니라 칸 자리가 다른 답안지예요(30문항 종이를 100문항 시험에 올린 경우)
    const some = rings.filter(l => mid(l) > RINGMIN).length > n * 0.1, plain = usual < 0.03 && !some && found.score > 1.3 && [found, { c4: TURN[1].map(i => c4[i]) }].map(o => ({ c4: o.c4, H: homography(MARKS, o.c4.map(p => [p.x, p.y])) })).map(o => ({ ...o, id: readCode(D, w, h, o.H, L, 0, 0, ok) })).filter(o => o.id.clear).sort((a, b) => b.id.good - a.id.good)[0];
    if (!plain) throw new Error(NOFIT);
    ({ H, c4, id } = plain); A.S = L.q.map(q => spots(H, q)); A.D.forEach(o => { o.dx = o.dy = 0; }); rowOk.fill(true);
  }
  // 칸 안을 촘촘히 찍어 '얼마나 어두운지'를 부드럽게 셈: 아주 옅은 건 0, 연필 정도면 1.
  // 바탕 밝기는 칸 바로 옆 종이에서 재요(왼쪽과 오른쪽을 이어서). 그림자 끝이 문항을 가로질러도 그늘을 자국으로 세지 않아요
  const px = (l, u, v) => { const x = Math.round(u), y = Math.round(v); return x >= 0 && y >= 0 && x < w && y < h ? l[y * w + x] : 255; };
  const side = (s, o, i) => { const l = []; for (let j = 0; j < 5; j++) for (const e of [-0.3, 0, 0.3]) l.push(px(r, s.gap[(i * 5 + j) * 2] + s.J[0] * (o.dx + e) + s.J[1] * o.dy, s.gap[(i * 5 + j) * 2 + 1] + s.J[2] * (o.dx + e) + s.J[3] * o.dy)); l.sort((a, b) => a - b); return (l[6] + l[7] + l[8] + l[9] + l[10]) / 5; };
  // 칸 사이 밝기가 거의 곧은 선이면 그 선을 바탕으로 써서 사진 잡음을 줄여요. 그림자 끝이 지나가면(선에서 6% 넘게 벗어나면) 잰 값 그대로
  const even = g => { const m = g.reduce((a, b) => a + b) / g.length, c = (g.length - 1) / 2; let t = 0, u = 0; g.forEach((v, i) => { t += (i - c) * (v - m); u += (i - c) ** 2; }); const l = g.map((_, i) => m + (i - c) * t / u); return g.every((v, i) => Math.abs(v - l[i]) < m * 0.06) ? l : g; };
  const answers = [], flags = [], fills = [];
  L.q.forEach((q, qi) => {
    const s = A.S[qi], o = A.D[qi], gaps = even(Array.from({ length: k + 1 }, (_, i) => side(s, o, i)));
    const fill = (v, lo, hi) => { let on = 0, all = 0; const [cx, cy] = q.b[v], l = gaps[v], g = gaps[v + 1];
      for (let i = -4; i <= 4; i++) for (let j = -5; j <= 5; j++) { const dx = i / 4, dy = j / 5; if (dx * dx + dy * dy > 1) continue;
        const [a, b] = H(cx + o.dx + dx * 1.5, cy + o.dy + dy * 2.3), bg = Math.max(30, l + (g - l) * (0.5 + dx * 0.25)), d = (bg - px(r, a, b)) / bg * 255; all++; on += d <= lo ? 0 : d >= hi ? 1 : (d - lo) / (hi - lo); }
      return on / all; };
    const raw = q.b.map((_, v) => fill(v, 40, 110)), base = Math.min(...raw);
    // 한 문항 안에서 가장 옅은 칸을 바탕으로 빼서 번짐·그늘을 지워요(칸이 2개 이상일 때만)
    const f = raw.map(v => Math.round(Math.max(0, raw.length > 2 ? v - base * 0.8 : v) * 1000) / 1000); fills.push(f);
    const l = f.map((v, i) => [v, i + 1]).sort((a, b) => b[0] - a[0]), [top, sec] = [l[0][0], l[1] ? l[1][0] : 0];
    // 전부 칠하면 바탕을 뺀 뒤 모두 옅어져요. 지웠다 덧칠한 칸도 뚜렷하면 답을 고르지 않아요.
    if (sec >= SECOND || (raw.length > 2 && base >= 0.65)) { answers.push(0); flags.push({ q: q.n, why: '두 개 이상' }); }
    else if (top < MIN_MARK) {
      answers.push(0);
      const s = q.b.map((_, v) => fill(v, FAINT.lo, FAINT.hi)).sort((a, b) => b - a);
      if (s[0] - s[1] > FAINT.one || s[1] - s[2] > FAINT.two) flags.push({ q: q.n, why: '흐림' });
    }
    else { answers.push(l[0][1]); if (top < (sec < 0.08 ? 0.4 : 0.5) || !rowOk[qi]) flags.push({ q: q.n, why: '흐림' }); }
  });
  return { answers, flags, fills, sid: id.v >> 4, xid: id.v & 15, corners: c4.map(b => [Math.round(b.x), Math.round(b.y)]) };
}
