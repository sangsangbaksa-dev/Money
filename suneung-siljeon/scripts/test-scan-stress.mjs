// 학원 답안지 사진 채점을 실제로 찍은 사진과 비슷한 조건에서 시험해요(합성 사진이에요. 진짜 사진은 아니에요).
// 실행: suneung-siljeon/ 에서 `node scripts/test-scan-stress.mjs` (20초 안쪽) · 자세한 표: `--full [장수] [씨앗]`
// 가장 나쁜 결과는 '표시 없이 다른 답'이라 따로 세요. 다시 봐 달라고 표시하거나 빈칸으로 알리는 것은 그다음이에요.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
const lib = process.env.OMR || '../public/js/lib/omrsheet.js', { SHEET, layout, codeBits, hash, readSheet } = await import(lib);

// ───── 난수(씨앗이 같으면 늘 같은 사진) ─────
const rng = seed => { let a = seed >>> 0; const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.in = (lo, hi) => lo + (hi - lo) * f(); f.int = (lo, hi) => Math.floor(f.in(lo, hi + 1)); f.pick = l => l[Math.floor(f() * l.length)]; return f; };

// ───── 인쇄한 종이(A4, 1mm = 8칸) ─────
const R = 8, PW = 210 * R, PH = 297 * R, OX = (210 - SHEET.W) / 2, OY = (297 - SHEET.H) / 2, PAPER = 246;
// 숫자 모양(가로 0~1, 세로 0~1의 꺾은선). 칸 번호와 문항 번호가 읽기에 주는 영향을 보려고 넣어요
const DIG = ['M.5,0 .1,.25 .1,.75 .5,1 .9,.75 .9,.25 .5,0', 'M.2,.2 .55,0 .55,1', 'M.1,.2 .5,0 .9,.25 .1,1 .9,1', 'M.1,.1 .6,0 .9,.25 .45,.48 .9,.75 .5,1 .1,.88', 'M.7,1 .7,0 .1,.7 .95,.7', 'M.85,0 .2,0 .15,.45 .6,.4 .9,.7 .5,1 .1,.9',
  'M.8,.05 .3,.3 .1,.7 .5,1 .9,.7 .5,.45 .12,.65', 'M.1,0 .9,0 .4,1', 'M.5,.45 .15,.25 .5,0 .85,.25 .5,.45 .1,.75 .5,1 .9,.75 .5,.45', 'M.85,.35 .5,.55 .1,.3 .5,0 .88,.3 .7,1'].map(s => s.slice(1).split(' ').map(p => p.split(',').map(Number)));
function canvas() {
  const g = new Uint8Array(PW * PH * 3).fill(PAPER);
  const dot = (i, rgb, a) => { for (let c = 0; c < 3; c++) g[i + c] += (rgb[c] - g[i + c]) * a; };
  // 답안지 mm 좌표로 그려요(종이 여백만큼 옮겨요). f(x, y)는 진하기 0~1
  const area = (x0, y0, x1, y1, rgb, f) => { for (let y = Math.max(0, Math.floor((y0 + OY) * R)); y < Math.min(PH, Math.ceil((y1 + OY) * R)); y++) for (let x = Math.max(0, Math.floor((x0 + OX) * R)); x < Math.min(PW, Math.ceil((x1 + OX) * R)); x++) { const a = f((x + 0.5) / R - OX, (y + 0.5) / R - OY); if (a > 0) dot((y * PW + x) * 3, rgb, Math.min(1, a)); } };
  const rect = (x0, y0, x1, y1, rgb) => area(x0, y0, x1, y1, rgb, (x, y) => (x >= x0 && x < x1 && y >= y0 && y < y1 ? 1 : 0));
  const line = (x0, y0, x1, y1, t, rgb, a = 1) => { const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1e-9; area(Math.min(x0, x1) - t, Math.min(y0, y1) - t, Math.max(x0, x1) + t, Math.max(y0, y1) + t, rgb, (x, y) => { const s = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2)); return Math.hypot(x - x0 - s * dx, y - y0 - s * dy) <= t / 2 ? a : 0; }); };
  const num = (s, cx, cy, size, t, rgb) => { const ch = size * 0.72, cw = size * 0.46, gap = size * 0.56; [...String(s)].forEach((d, i, all) => { const x0 = cx + (i - (all.length - 1) / 2) * gap - cw / 2, y0 = cy - ch / 2, P = DIG[+d]; for (let j = 1; j < P.length; j++) line(x0 + P[j - 1][0] * cw, y0 + P[j - 1][1] * ch, x0 + P[j][0] * cw, y0 + P[j][1] * ch, t, rgb); }); };
  return { g, area, rect, line, num };
}
function printed(n, k, bits, mono, r, pale) {
  const c = canvas(), L = layout(n, k), RED = pale ? [226, 150, 142] : mono ? [112, 112, 112] : [192, 57, 43], PINK = mono ? [185, 185, 185] : [230, 163, 154], BLK = mono ? [38, 38, 38] : [28, 28, 30], { MK, CS, BW, BH } = SHEET;
  for (const [x, y] of L.marks) c.rect(x - MK / 2, y - MK / 2, x + MK / 2, y + MK / 2, BLK);
  L.code.forEach(([x, y], i) => bits[i] && c.rect(x - CS / 2, y - CS / 2, x + CS / 2, y + CS / 2, BLK));
  // 머리글: 시험 이름과 이름 칸(글자 대신 획)
  const text = (x, y, size, count, rgb) => { for (let i = 0; i < count; i++) for (let j = 0; j < 4; j++) { const x0 = x + i * size, a = r.in(0, 0.8) * size, b = r.in(0, 0.9) * size; c.line(x0 + a, y + b, x0 + (j % 2 ? a : r.in(0, 0.8) * size), y + (j % 2 ? r.in(0, 0.9) * size : b), size * 0.11, rgb); } };
  text(14, 12, 3.2, 12, [68, 68, 68]); text(14, 18, 5.5, r.int(6, 14), BLK); text(14, 27, 3.2, 14, [68, 68, 68]);
  c.rect(14, 42.5, 176, 43, BLK); for (const [x0, y0, x1, y1] of [[131, 11, 176, 11.4], [131, 30.6, 176, 31], [131, 11, 131.4, 31], [175.6, 11, 176, 31]]) c.rect(x0, y0, x1, y1, BLK);
  text(135, 20, 6, 3, BLK);
  for (const q of L.q) {
    c.num(q.n, q.lx + 6.2, q.y, 3.2, 0.5, RED);
    q.b.forEach(([x, y], v) => { // 둥근 네모 테두리(.3mm)와 번호
      const hx = BW / 2, hy = BH / 2, rr = 2.1; c.area(x - hx, y - hy, x + hx, y + hy, RED, (a, b) => { const dy = Math.max(0, Math.abs(b - y) - (hy - rr)), d = Math.hypot(a - x, dy); return d <= rr && d > rr - 0.3 ? 1 : 0; });
      c.num(v + 1, x, y, 2.6, 0.26, RED); });
    if (q.n % 5 === 0 && q.n < n) for (let x = q.lx; x < q.lx + 12 + k * 6; x += 1.5) c.rect(x, q.y + 3.9, x + 0.75, q.y + 4.15, PINK);
  }
  text(45, 261, 2.6, 36, RED); return { c, L };
}
// ───── 학생이 칠한 자국 ─────
const PEN = [30, 30, 36], PENCIL = [112, 112, 116];
function mark(c, r, x, y, how) {
  const soft = how.pencil, rgb = soft ? PENCIL.map(v => v + (how.light ? 38 : r.int(-14, 14))) : PEN, off = how.off ?? 0.25, ang = r.in(0, 6.3);
  const cx = x + Math.cos(ang) * off, cy = y + Math.sin(ang) * off, rx = r.in(1.55, 1.95), ry = r.in(2.3, 2.85), wob = r.in(0, 6.3);
  if (how.line) { const t = r.in(0.7, 1.1), s = r() < 0.5 ? 1 : -1; if (how.line === 'v') { c.line(x - 1.6, y - 0.4, x - 0.3, y + 1.8, t, rgb, 0.95); c.line(x - 0.3, y + 1.8, x + 1.9, y - 2.4, t, rgb, 0.95); } else c.line(x - 1.2 * s, y + 2.1, x + 1.2 * s, y - 2.1, t, rgb, 0.95); return; }
  const cut = how.part ? r.in(0.42, 0.7) : 1; // 덜 칠한 칸: 위나 아래쪽만
  const top = r() < 0.5, ph = r.in(0, 6.3), tilt = r.in(-0.6, 0.6);
  c.area(cx - 2.4, cy - 3.3, cx + 2.4, cy + 3.3, rgb, (a, b) => {
    const dx = (a - cx) / rx, dy = (b - cy) / ry, d = Math.hypot(dx, dy), e = 1 + 0.07 * Math.sin(3 * Math.atan2(dy, dx) + wob); if (d > e) return 0;
    if (cut < 1) { const f = (dy + 1) / 2; if (top ? f > cut : f < 1 - cut) return 0; }
    return soft ? Math.max(0.35, Math.min(1, 0.85 + 0.25 * Math.sin((a * Math.cos(tilt) + b * Math.sin(tilt)) * 9 + ph))) : 0.97; });
}
const erased = (c, r, x, y) => { const s = r.in(0.1, 0.2); c.area(x - 3, y - 3.4, x + 3, y + 3.4, [90, 90, 94], (a, b) => { const d = Math.hypot((a - x) / 2.6, (b - y) / 3.2); return d < 0.7 ? s : d < 1 ? s * 0.45 : 0; }); };

// ───── 사진 찍기: 기울인 카메라, 휜 종이, 조명, 초점, 잡음, JPEG ─────
const clamp = v => (v < 0 ? 0 : v > 255 ? 255 : v);
function shoot(paper, r, o) {
  const [w, h] = o.land ? [o.long, Math.round(o.long * 0.75)] : [Math.round(o.long * 0.75), o.long], f = 0.74 * o.long;
  const t = o.tilt * Math.PI / 180, ax = r.in(0, 6.3), ro = o.roll * Math.PI / 180, [ux, uy] = [Math.cos(ax), Math.sin(ax)], C = Math.cos(t), S = Math.sin(t);
  // 종이 → 카메라 회전(기울기 축은 종이 위의 아무 방향, 그다음 화면 안에서 돌리기)
  const T = [[C + ux * ux * (1 - C), ux * uy * (1 - C), uy * S], [ux * uy * (1 - C), C + uy * uy * (1 - C), -ux * S], [-uy * S, ux * S, C]], c = Math.cos(ro), s = Math.sin(ro);
  const M = [[0, 1, 2].map(i => c * T[0][i] - s * T[1][i]), [0, 1, 2].map(i => s * T[0][i] + c * T[1][i]), T[2]];
  const proj = (X, Y, Z, d) => { const p = M.map(m => m[0] * X + m[1] * Y + m[2] * Z); return [f * p[0] / (p[2] + d), f * p[1] / (p[2] + d)]; };
  const box = d => { const P = [[-105, -148.5], [105, -148.5], [-105, 148.5], [105, 148.5]].map(([X, Y]) => proj(X, Y, 0, d)), xs = P.map(p => p[0]), ys = P.map(p => p[1]); return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; };
  let lo = 150, hi = 5000; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2, b = box(m); if (Math.max((b[1] - b[0]) / w, (b[3] - b[2]) / h) > o.fill) lo = m; else hi = m; }
  const d = hi, b = box(d), room = [w - (b[1] - b[0]), h - (b[3] - b[2])], cx = -b[0] + room[0] * (0.5 + r.in(-0.35, 0.35)) + (o.shift?.[0] || 0) * w, cy = -b[2] + room[1] * (0.5 + r.in(-0.35, 0.35)) + (o.shift?.[1] || 0) * h;
  const A = o.curl || 0, ca = r.in(0, 6.3), kx = Math.cos(ca) * Math.PI / 260, ky = Math.sin(ca) * Math.PI / 260, cp = r.in(-0.6, 0.6), Zf = (X, Y) => A * Math.cos(X * kx + Y * ky + cp);
  // 책상
  const desk = { dark: [58, 52, 48], light: [222, 220, 214], wood: [176, 134, 92] }[o.desk], items = o.desk === 'light' ? 1 : 3;
  const things = Array.from({ length: items }, () => ({ x: r.in(0, w), y: r.in(0, h), s: r.in(8, 40) * w / 1200, v: r.in(20, 60) }));
  // 빛: 비스듬한 밝기 차이와 손·휴대폰 그림자(부드러운 가장자리)
  const la = r.in(0, 6.3), lx = Math.cos(la) / w, ly = Math.sin(la) / h, grad = o.grad || 0, sa = r.in(0, 6.3), sx = Math.cos(sa), sy = Math.sin(sa), sp = r.in(-0.22, 0.22) * h, edge = r.in(6, 45) * w / 1200, sh = o.shadow || 0, wb = o.warm ? [1.04, 0.9, 0.68] : [1, 1, 0.98], ex = o.expo ?? 0.95;
  const buf = new Float32Array(w * h * 3), g = paper;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x + 0.5 - cx) / f, dy = (y + 0.5 - cy) / f; // 화면 가운데를 종이 가운데에 맞춘 근사
    const vx = M[0][0] * dx + M[1][0] * dy + M[2][0], vy = M[0][1] * dx + M[1][1] * dy + M[2][1], vz = M[0][2] * dx + M[1][2] * dy + M[2][2], tx = -M[2][0] * d, ty = -M[2][1] * d, tz = -M[2][2] * d;
    let Z = 0, X = 0, Y = 0; for (let i = 0; i < (A ? 3 : 1); i++) { const q = (Z - tz) / vz; X = q * vx + tx; Y = q * vy + ty; if (A) Z = Zf(X, Y); }
    const px = (X + 105) * R - 0.5, py = (Y + 148.5) * R - 0.5, i3 = (y * w + x) * 3; let c0, c1, c2;
    if (px >= 0 && py >= 0 && px < PW - 1 && py < PH - 1) {
      const xi = px | 0, yi = py | 0, fx = px - xi, fy = py - yi, j = (yi * PW + xi) * 3, dn = PW * 3, w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
      c0 = g[j] * w0 + g[j + 3] * w1 + g[j + dn] * w2 + g[j + dn + 3] * w3; c1 = g[j + 1] * w0 + g[j + 4] * w1 + g[j + dn + 1] * w2 + g[j + dn + 4] * w3; c2 = g[j + 2] * w0 + g[j + 5] * w1 + g[j + dn + 2] * w2 + g[j + dn + 5] * w3;
    } else { let m = 1; if (o.desk === 'wood') m = 0.9 + 0.13 * Math.sin(y * 0.11 + 3 * Math.sin(x * 0.004)); [c0, c1, c2] = desk; for (const q of things) if (Math.abs(x - q.x) < q.s && Math.abs(y - q.y) < q.s) c0 = c1 = c2 = q.v; c0 *= m; c1 *= m; c2 *= m; }
    let L = ex * (1 + grad * ((x - w / 2) * lx + (y - h / 2) * ly));
    if (sh) { const q = ((x - w / 2) * sx + (y - h / 2) * sy - sp) / edge; L *= q > 1 ? 1 - sh : q < -1 ? 1 : 1 - sh * (q + 1) / 2; }
    buf[i3] = c0 * L * wb[0]; buf[i3 + 1] = c1 * L * wb[1]; buf[i3 + 2] = c2 * L * wb[2];
  }
  // 손가락으로 가린 모서리(표시 몇 번째, 얼마나)
  if (o.thumb) { const [X, Y] = layout(1, 4).marks[r.int(0, 3)], sgx = X < 95 ? -1 : 1, sgy = Y < 130 ? -1 : 1, [u, v] = proj(X + sgx * o.thumb + OX - 105, Y + sgy * o.thumb + OY - 148.5, 0, d), rad = 9 * f / d;
    for (let y = Math.max(0, Math.floor(v + cy - rad)); y < Math.min(h, v + cy + rad); y++) for (let x = Math.max(0, Math.floor(u + cx - rad)); x < Math.min(w, u + cx + rad); x++) if (Math.hypot(x - u - cx, y - v - cy) < rad) { const i = (y * w + x) * 3; buf[i] = 205 * ex; buf[i + 1] = 150 * ex; buf[i + 2] = 128 * ex; } }
  if (o.blur) for (let pass = 0; pass < 3; pass++) box3(buf, w, h, o.blur); // 세 번 고르게 = 초점이 흐린 것과 비슷
  if (o.shake) box3(buf, w, h, o.shake, true);
  const noise = o.noise ?? 2, data = new Uint8ClampedArray(w * h * 4), Y = new Float32Array(w * h);
  // JPEG: 밝기는 8×8 덩어리로 거칠게, 색은 2×2로 뭉쳐요
  const tab = new Float32Array(4096); for (let i = 0; i < 4096; i++) tab[i] = (r() + r() + r() + r() - 2) * 1.73;
  let ni = 0; for (let i = 0; i < buf.length; i++) { ni = (Math.imul(ni, 1103515245) + 12345) >>> 0; buf[i] = clamp(buf[i] + tab[ni >>> 20] * noise); }
  for (let i = 0; i < w * h; i++) Y[i] = 0.299 * buf[i * 3] + 0.587 * buf[i * 3 + 1] + 0.114 * buf[i * 3 + 2];
  const Cr = new Float32Array(w * h), Cb = new Float32Array(w * h);
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { let cr = 0, cb = 0, m = 0; for (const i of [y * w + x, y * w + Math.min(w - 1, x + 1), Math.min(h - 1, y + 1) * w + x, Math.min(h - 1, y + 1) * w + Math.min(w - 1, x + 1)]) { cr += buf[i * 3] - Y[i]; cb += buf[i * 3 + 2] - Y[i]; m++; } for (const i of [y * w + x, y * w + Math.min(w - 1, x + 1), Math.min(h - 1, y + 1) * w + x, Math.min(h - 1, y + 1) * w + Math.min(w - 1, x + 1)]) { Cr[i] = cr / m; Cb[i] = cb / m; } }
  if (o.jpeg) jpeg(Y, w, h, o.jpeg);
  for (let i = 0; i < w * h; i++) { const y = Y[i], a = Cr[i], e = Cb[i]; data[i * 4] = y + a; data[i * 4 + 1] = y - 0.509 * a - 0.194 * e; data[i * 4 + 2] = y + e; data[i * 4 + 3] = 255; }
  const at = (X, Y) => { const a = X + OX - 105, b = Y + OY - 148.5, [u, v] = proj(a, b, Zf(a, b), d); return [u + cx, v + cy]; };
  return { width: w, height: h, data, at }; // at: 답안지 mm → 사진 자리(정답지)
}
function box3(b, w, h, rad, onlyX) { // 반지름 rad(소수 가능)만큼 고르게
  const k = Math.floor(rad), fr = rad - k, n = 2 * rad + 1, go = (len, cnt, step, jump) => { const t = new Float32Array(len); for (let l = 0; l < cnt; l++) for (let c = 0; c < 3; c++) { const o = l * jump + c; for (let i = 0; i < len; i++) t[i] = b[o + i * step]; const at = i => t[i < 0 ? 0 : i >= len ? len - 1 : i]; let s = 0; for (let i = -k; i <= k; i++) s += at(i); for (let i = 0; i < len; i++) { b[o + i * step] = (s + fr * (at(i - k - 1) + at(i + k + 1))) / n; s += at(i + k + 1) - at(i - k); } } };
  go(w, h, 3, w * 3); if (!onlyX) go(h, w, w * 3, 3);
}
const COS = Array.from({ length: 8 }, (_, u) => Array.from({ length: 8 }, (_, x) => Math.cos((2 * x + 1) * u * Math.PI / 16) * (u ? 0.5 : Math.SQRT1_2 / 1)));
COS[0] = COS[0].map(() => Math.sqrt(1 / 8));
function jpeg(Y, w, h, q) {
  const a = new Float32Array(64), t = new Float32Array(64);
  for (let by = 0; by + 8 <= h; by += 8) for (let bx = 0; bx + 8 <= w; bx += 8) {
    for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { let s = 0; for (let x = 0; x < 8; x++) s += Y[(by + v) * w + bx + x] * COS[u][x]; t[v * 8 + u] = s; }
    for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) { let s = 0; for (let y = 0; y < 8; y++) s += t[y * 8 + u] * COS[v][y]; const st = q * (1 + (u + v) * 0.9); a[v * 8 + u] = Math.round(s / st) * st; }
    for (let v = 0; v < 8; v++) for (let x = 0; x < 8; x++) { let s = 0; for (let u = 0; u < 8; u++) if (a[v * 8 + u]) s += a[v * 8 + u] * COS[u][x]; t[v * 8 + x] = s; }
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) { let s = 0; for (let v = 0; v < 8; v++) s += t[v * 8 + x] * COS[v][y]; Y[(by + y) * w + bx + x] = s; }
  }
}

// ───── 조건 ─────
const base = r => ({ long: 1600, tilt: r.in(0, 8), roll: r.in(-5, 5), fill: r.in(0.78, 0.95), desk: r.pick(['dark', 'light', 'wood']), grad: r.in(0, 0.25), blur: r.in(0.2, 0.5), noise: 2, jpeg: 2, curl: r.in(0, 1) });
const S = {
  '보통 사진': () => ({}),
  '기울기 15~25도': r => ({ tilt: r.in(15, 25) }),
  '옆으로·거꾸로': r => ({ roll: r.pick([90, 180, 270]) + r.in(-8, 8), land: r() < 0.6 }),
  '비뚤게 10~25도': r => ({ roll: r.pick([-1, 1]) * r.in(10, 25), fill: 0.92 }),
  '멀리서(55~65%)': r => ({ fill: r.in(0.55, 0.65) }),
  '그림자·밝기 차이': r => ({ grad: r.in(0.5, 0.9), shadow: r.in(0.4, 0.65) }),
  '어둡고 누런 빛': r => ({ warm: 1, expo: r.in(0.4, 0.55), noise: 6, blur: 0.6 }),
  '초점 흐림': r => ({ blur: r.in(1.1, 1.8) }),
  '손 떨림': r => ({ shake: r.in(2, 4) }),
  '낮은 해상도': r => ({ long: r.pick([800, 960]), blur: 0.3, jpeg: 5, noise: 3 }),
  '휜 종이 3~6mm': r => ({ curl: r.pick([-1, 1]) * r.in(3, 6), tilt: r.in(5, 18) }),
  '많이 휜 종이 8~14mm': r => ({ curl: r.pick([-1, 1]) * r.in(8, 14), tilt: r.in(5, 20) }),
  '흑백 인쇄': () => ({ mono: 1 }),
  '흑백+휨·기울기': r => ({ mono: 1, curl: r.pick([-1, 1]) * r.in(3, 8), tilt: r.in(8, 20) }),
  '연필': () => ({ how: { pencil: 1 } }),
  '흐린 연필+그림자': r => ({ how: { pencil: 1, light: 1 }, shadow: r.in(0.3, 0.6), noise: 4 }),
  '작거나 비뚤게 칠함': r => ({ how: { off: r.in(0.6, 1.1) } }),
  '덜 칠한 칸': () => ({ how: { part: 1 } }),
  '체크·빗금': r => ({ how: { line: r.pick(['v', '/']) } }),
  '지운 자국': r => ({ how: { pencil: 1 }, erase: 0.4, mono: r() < 0.4 }),
  '두 칸·빈칸 많음': r => ({ dbl: 0.2, blank: 0.25, how: r() < 0.5 ? { pencil: 1 } : {} }),
  '모서리 살짝 가림': r => ({ thumb: r.in(8.2, 9.5) }),
  '모서리 많이 가림': r => ({ thumb: r.in(4, 6.5) }),
  '모서리 잘림': r => ({ fill: 1.0, shift: [r.pick([-1, 1]) * r.in(0.07, 0.12), 0] }),
  '연한 인쇄': () => ({ pale: 1 }),
  '흐림+낮은 해상도': r => ({ long: 960, blur: r.in(0.9, 1.4), jpeg: 6 }),
  '백지': () => ({ blank: 1, dbl: 0 }),
  '100문항': r => ({ form: [100, r.pick([4, 5])], tilt: r.in(5, 15) }),
  '겹친 나쁜 조건': r => ({ tilt: r.in(10, 22), roll: r.in(-12, 12), curl: r.pick([-1, 1]) * r.in(2, 6), shadow: r.in(0.3, 0.55), grad: 0.5, blur: r.in(0.6, 1.1), noise: 5, jpeg: 4, warm: r() < 0.5, mono: r() < 0.5, how: r() < 0.5 ? { pencil: 1 } : { off: 0.6 } }),
};
// 자주 틀리던 조건은 여러 장, 읽지 못하면 다시 찍어 달라고 해야 하는 조건은 REFUSE
const HARD = /^(기울기|그림자|흑백\+|많이 휜|모서리 (많이|잘림)|겹친)/, REFUSE = /^(많이 휜|모서리 (많이|잘림))/, FAINTLY = /^(덜 칠한|체크)/;
const FORMS = [[20, 5], [25, 4], [25, 5], [30, 5], [45, 5], [30, 4], [45, 4], [20, 4]];
export function one(name, seed) {
  const r = rng(hash(name, 24) * 1009 + seed), o = { ...base(r), ...S[name](r) }, [n, k] = o.form || FORMS[seed % FORMS.length], sid = 'st' + seed, xid = 'ex' + seed;
  const { c, L } = printed(n, k, codeBits(sid, xid), o.mono, r, o.pale), want = [], kind = [];
  for (const q of L.q) {
    const v = r.int(1, k), u = r(), how = o.how || {}, at = i => q.b[i - 1];
    if (u < (o.blank ?? 0.06)) { want.push(0); kind.push('blank'); if (o.erase && r() < o.erase) erased(c, r, ...at(v)); continue; }
    if (u > 1 - (o.dbl ?? 0.03)) { want.push(0); kind.push('double'); mark(c, r, ...at(v), how); mark(c, r, ...at(v % k + 1), how); continue; }
    if (o.erase && r() < o.erase) erased(c, r, ...at(v % k + 1));
    mark(c, r, ...at(v), how); want.push(v); kind.push('one');
  }
  const img = shoot(c.g, r, o), T = performance.now(); let res, err = '';
  try { res = readSheet(img, n, k, (a, b) => a === hash(sid, 16) && b === hash(xid, 4)); } catch (e) { err = e.message; }
  const out = { name, seed, ms: performance.now() - T, n, err, right: 0, flag: 0, blank: 0, wrong: 0, extra: 0, id: 0, off: 0, two: kind.filter(v => v === 'double').length, list: [] };
  if (!res) return out;
  out.off = Math.round(Math.max(...L.marks.map(([x, y], i) => Math.hypot(res.corners[i][0] - img.at(x, y)[0], res.corners[i][1] - img.at(x, y)[1])))); // 모서리를 얼마나 잘못 잡았는지(픽셀)
  out.id = +(res.sid !== hash(sid, 16) || res.xid !== hash(xid, 4));
  res.answers.forEach((a, i) => { const f = res.flags.some(q => q.q === i + 1), w = want[i];
    if (a === w && !f && kind[i] !== 'double') out.right++; else if (f) { out.flag++; if (kind[i] !== 'double') out.extra++; } else if (!a) out.blank++; else { out.wrong++; out.list.push([i + 1, kind[i], w, a, res.fills[i].join(' ')]); } });
  return out;
}

// ───── 여러 장 돌리기 ─────
if (!isMainThread) { const { jobs, base: b, cnt } = workerData; for (;;) { const j = Atomics.add(cnt, 0, 1); if (j >= jobs.length) break; parentPort.postMessage(one(jobs[j][0], b + jobs[j][1])); } }
else {
  const full = process.argv.includes('--full'), nums = process.argv.slice(2).filter(a => /^\d+$/.test(a)).map(Number), per = full ? nums[0] || 16 : 3, seed0 = nums[1] ?? 7000, only = process.env.ONLY;
  const jobs = []; for (let s = 0; s < per; s++) for (const k of Object.keys(S)) if ((!only || new RegExp(only).test(k)) && (full || !s || HARD.test(k))) jobs.push([k, s * (full ? 1 : 3) + (full ? 0 : Object.keys(S).indexOf(k))]);
  const cnt = new Int32Array(new SharedArrayBuffer(4)), rows = [], t0 = Date.now(), nw = Math.min(4, os.availableParallelism?.() || 2);
  await Promise.all(Array.from({ length: nw }, () => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { jobs, base: seed0, cnt } }); w.on('message', m => rows.push(m)); w.on('error', no); w.on('exit', ok); })));
  const sum = (l, k) => l.reduce((a, b) => a + b[k], 0), pad = (s, n) => { const L = [...String(s)].reduce((a, ch) => a + (ch > '\u1100' ? 2 : 1), 0); return ' '.repeat(Math.max(0, n - L)) + s; };
  const line = (k, l) => { const read = l.filter(x => !x.err), q = sum(read, 'n'); return `${k}${pad('', 22 - pad(k, 0).split('').reduce((a, ch) => a + (ch > '\u1100' ? 2 : 1), 0))}${pad(`${read.length}/${l.length}`, 8)}${pad(q ? (sum(read, 'right') / q * 100).toFixed(1) : '-', 8)}${pad(sum(read, 'flag'), 7)}${pad(sum(read, 'blank'), 7)}${pad(sum(read, 'wrong'), 7)}${pad(read.filter(x => x.id).length, 7)}`; };
  console.log(`조건${pad('읽음', 26)}${pad('맞음%', 8)}${pad('표시', 7)}${pad('빈칸', 7)}${pad('틀림', 7)}${pad('번호x', 7)}`);
  for (const k of Object.keys(S)) { const l = rows.filter(x => x.name === k); if (l.length) console.log(line(k, l)); }
  console.log(line('모두', rows)); const ms = rows.map(x => x.ms).sort((a, b) => a - b); console.log(`한 장 읽기 가운데값 ${ms[ms.length >> 1].toFixed(0)}ms, 가장 오래 ${ms.at(-1).toFixed(0)}ms · 전체 ${((Date.now() - t0) / 1000).toFixed(1)}초`);
  if (process.env.LIST) for (const x of rows.filter(x => x.wrong || x.err)) console.log(x.name, x.seed, `모서리 ${x.off}px`, x.err.slice(0, 30), JSON.stringify(x.list.slice(0, 4)));
  if (!full && !only) { // 회귀 검사: 이 선을 넘으면 실패
    const bad = [], must = rows.filter(x => !REFUSE.test(x.name)), clear = must.filter(x => !x.err && !FAINTLY.test(x.name)), need = (ok, msg) => { if (!ok) bad.push(msg); };
    need(rows.length === jobs.length, '돌지 않은 사진이 있음');
    need(!sum(rows, 'wrong'), `표시 없이 다른 답 ${sum(rows, 'wrong')}개: ${rows.filter(x => x.wrong).map(x => `${x.name} ${x.seed} ${JSON.stringify(x.list[0])}`).join(' / ')}`);
    need(must.filter(x => x.err).length <= 1, `읽어야 할 사진을 거절함: ${must.filter(x => x.err).map(x => `${x.name} ${x.seed}`).join(', ')}`);
    need(must.filter(x => x.id).length <= 1, `학생·시험 번호를 잘못 읽음: ${must.filter(x => x.id).map(x => `${x.name} ${x.seed}`).join(', ')}`);
    const q = sum(clear, 'n') - sum(clear, 'two'), rate = sum(clear, 'right') / q; need(rate >= 0.98, `한 칸만 칠했거나 비운 문항을 바로 읽은 비율 ${(rate * 100).toFixed(1)}% (98% 이상이어야 함)`);
    need(sum(must, 'blank') <= 2, `칠했는데 빈칸으로 읽은 문항 ${sum(must, 'blank')}개`);
    need(rows.every(x => !x.err || /촬영해 주세요|찍어 주세요/.test(x.err)), '거절할 때 무엇을 하면 되는지 알려 주지 않음');
    if (bad.length) { console.error('SCAN STRESS 실패\n- ' + bad.join('\n- ')); process.exitCode = 1; } else console.log(`SCAN STRESS OK (${rows.length}장, 바로 읽음 ${(rate * 100).toFixed(1)}%)`);
  }
}
