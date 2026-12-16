// 학원용 순수 함수 테스트 (의존성 없음). 실행: markingday/ 에서 `node scripts/test-academy.mjs`
// omrsheet.js 는 내보낸 API와 동작만 확인해요(내부 구현은 보지 않아요).
import assert from 'node:assert/strict';

let pass = 0, fail = 0, skip = 0;
const fails = [];
async function test(name, fn) {
  try { await fn(); pass++; console.log(`  ok   ${name}`); }
  catch (e) { fail++; fails.push(name); console.log(`  FAIL ${name}\n       ${String(e && e.message || e).split('\n').join('\n       ')}`); }
}
const skipped = (name, why) => { skip++; console.log(`  skip ${name} (${why})`); };

const O = await import('../public/js/lib/omrsheet.js');
const { SHEET, layout, hash, codeBits, homography, readSheet } = O;
const W = SHEET?.W ?? 190, Hh = SHEET?.H ?? 267;

console.log('omrsheet.js');
const NS = [5, 25, 26, 60, 100], KS = [4, 5];
const BW = SHEET?.BW ?? 4.2, BH = SHEET?.BH ?? 6;

for (const n of NS) for (const k of KS) {
  await test(`layout(${n},${k}) shape`, () => {
    const L = layout(n, k);
    assert.equal(L.q.length, n, 'question count');
    L.q.forEach((q, i) => {
      assert.equal(q.n, i + 1, 'question numbering');
      assert.equal(q.b.length, k, `q${q.n} bubble count`);
      for (const [x, y] of q.b) {
        assert.ok(x - BW / 2 >= 0 && x + BW / 2 <= W, `q${q.n} bubble x=${x} outside sheet`);
        assert.ok(y - BH / 2 >= 0 && y + BH / 2 <= Hh, `q${q.n} bubble y=${y} outside sheet`);
      }
      for (let v = 1; v < k; v++) assert.ok(q.b[v][0] - q.b[v - 1][0] >= BW, `q${q.n} bubbles overlap`);
    });
    assert.equal(L.code.length, 20, 'code squares count');
    for (const [x, y] of L.code) assert.ok(x > 0 && x < W && y > 0 && y < Hh, 'code square outside sheet');
    assert.equal(L.marks.length, 4, 'four corner marks');
    // 열끼리 겹치지 않기: 다음 열의 첫 칸 왼쪽이 앞 열 마지막 칸 오른쪽보다 오른쪽
    const colOf = new Map();
    for (const q of L.q) {
      const key = q.lx ?? q.b[0][0];
      if (!colOf.has(key)) colOf.set(key, []);
      colOf.get(key).push(q);
    }
    const cols = [...colOf.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]);
    for (let c = 1; c < cols.length; c++) {
      const prevR = Math.max(...cols[c - 1].flatMap(q => q.b.map(([x]) => x + BW / 2)));
      const curL = Math.min(...cols[c].flatMap(q => [q.lx ?? Infinity, ...q.b.map(([x]) => x - BW / 2)]));
      assert.ok(curL > prevR, `column ${c} (left ${curL}) overlaps column ${c - 1} (right ${prevR})`);
    }
    // 같은 열 안에서 위아래 칸이 겹치지 않기
    for (const col of cols) for (let i = 1; i < col.length; i++) assert.ok(col[i].y - col[i - 1].y >= BH, 'rows overlap');
    // 문항 칸이 아래 코드 줄과 겹치지 않기
    const codeTop = Math.min(...L.code.map(([, y]) => y)) - (SHEET?.CS ?? 3.4) / 2;
    const qBottom = Math.max(...L.q.flatMap(q => q.b.map(([, y]) => y + BH / 2)));
    assert.ok(qBottom < codeTop, `bubbles (bottom ${qBottom}) run into code row (top ${codeTop})`);
  });
}

await test('codeBits/hash round trip', () => {
  for (const [r, x] of [['r-1', 'x-1'], ['3f2a9c', 'exam-42'], ['학생', '시험'], ['', '']]) {
    const bits = codeBits(r, x);
    assert.equal(bits.length, 20);
    assert.ok(bits.every(b => b === 0 || b === 1), 'bits are 0/1');
    const v = bits.reduce((a, b) => a * 2 + b, 0);
    assert.equal(v >> 4, hash(r, 16), 'student part');
    assert.equal(v & 15, hash(x, 4), 'exam part');
  }
  assert.equal(hash('abc', 16), hash('abc', 16), 'deterministic');
  assert.ok(hash('abc', 4) < 16 && hash('abc', 16) < 65536, 'bit width');
});

await test('homography maps 4 points exactly', () => {
  const src = [[6, 6], [184, 6], [6, 261], [184, 261]];
  for (const dst of [[[10, 20], [700, 40], [30, 1000], [690, 1050]], [[0, 0], [190, 0], [0, 267], [190, 267]], [[100, 50], [800, 120], [60, 980], [900, 1100]]]) {
    const H = homography(src, dst);
    src.forEach(([x, y], i) => {
      const [u, v] = H(x, y);
      assert.ok(Math.abs(u - dst[i][0]) < 1e-6 && Math.abs(v - dst[i][1]) < 1e-6, `point ${i}: got ${u},${v}`);
    });
  }
  assert.throws(() => homography(src, [[0, 0], [0, 0], [0, 0], [0, 0]]), 'degenerate corners throw');
});

// ---- 합성 답안지 그리기 ----
const RES = 10; // mm 래스터: 1mm = 10칸
function paintSheet(n, k, { marks, bits, filled }) {
  const L = layout(n, k), GW = W * RES, GH = Hh * RES, g = new Uint8Array(GW * GH); // 0 흰, 1 검정, 2 빨강
  const rect = (cx, cy, s, val) => {
    for (let y = Math.max(0, Math.round((cy - s / 2) * RES)); y < Math.min(GH, Math.round((cy + s / 2) * RES)); y++)
      for (let x = Math.max(0, Math.round((cx - s / 2) * RES)); x < Math.min(GW, Math.round((cx + s / 2) * RES)); x++) g[y * GW + x] = val;
  };
  const ell = (cx, cy, rx, ry, solid) => {
    for (let y = Math.floor((cy - ry - 0.3) * RES); y <= Math.ceil((cy + ry + 0.3) * RES); y++)
      for (let x = Math.floor((cx - rx - 0.3) * RES); x <= Math.ceil((cx + rx + 0.3) * RES); x++) {
        if (x < 0 || y < 0 || x >= GW || y >= GH) continue;
        const dx = (x / RES - cx) / rx, dy = (y / RES - cy) / ry, d = Math.sqrt(dx * dx + dy * dy);
        if (solid ? d <= 1 : Math.abs(d - 1) < 0.07) g[y * GW + x] = solid ? 1 : 2;
      }
  };
  for (const [x, y] of marks) rect(x, y, SHEET?.MK ?? 6, 1);
  L.code.forEach(([x, y], i) => { if (bits[i]) rect(x, y, SHEET?.CS ?? 3.4, 1); });
  for (const q of L.q) q.b.forEach(([x, y], v) => {
    const on = (filled[q.n] || []).includes(v + 1);
    ell(x, y, BW / 2, BH / 2, on);
  });
  return { g, GW, GH };
}
// 종이 네 모서리(mm) → 사진 픽셀. 사진 = 종이 밖은 회색 책상.
function photo(sheet, w, h, corners) {
  const Hinv = homography(corners, [[0, 0], [W, 0], [0, Hh], [W, Hh]]);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const [mx, my] = Hinv(px + 0.5, py + 0.5), o = (py * w + px) * 4;
    let rgb = [150, 140, 130];
    if (mx >= 0 && my >= 0 && mx < W && my < Hh) {
      const c = sheet.g[Math.floor(my * RES) * sheet.GW + Math.floor(mx * RES)];
      rgb = c === 1 ? [25, 25, 30] : c === 2 ? [192, 57, 43] : [250, 250, 248];
    }
    data[o] = rgb[0]; data[o + 1] = rgb[1]; data[o + 2] = rgb[2]; data[o + 3] = 255;
  }
  return { width: w, height: h, data };
}

const CASES = [
  { n: 20, k: 5, name: 'affine (rotated 4deg, 3.6px/mm)', w: 900, h: 1200,
    corners: (() => { const a = 4 * Math.PI / 180, s = 3.6, ox = 120, oy = 80;
      return [[0, 0], [W, 0], [0, Hh], [W, Hh]].map(([x, y]) => [ox + s * (x * Math.cos(a) - y * Math.sin(a)), oy + s * (x * Math.sin(a) + y * Math.cos(a))]); })() },
  { n: 45, k: 4, name: 'perspective (keystone)', w: 1000, h: 1300, corners: [[140, 60], [860, 110], [70, 1220], [930, 1180]] },
  { n: 100, k: 5, name: 'perspective, 100 questions', w: 1100, h: 1450, corners: [[60, 40], [1040, 70], [90, 1420], [1010, 1390]] },
];

for (const C of CASES) {
  await test(`readSheet ${C.name} n=${C.n} k=${C.k}`, () => {
    const rid = 'roster-' + C.n, xid = 'exam-' + C.k;
    const bits = codeBits(rid, xid), L = layout(C.n, C.k);
    const filled = {}, expect = [];
    for (let i = 1; i <= C.n; i++) {
      if (i % 7 === 0) { expect.push(0); continue; } // 빈칸
      const a = ((i * 3) % C.k) + 1; filled[i] = [a]; expect.push(a);
    }
    const dbl = 2; filled[dbl] = [1, C.k]; expect[dbl - 1] = 0; // 두 개 칠함
    const img = photo(paintSheet(C.n, C.k, { marks: L.marks, bits, filled }), C.w, C.h, C.corners);
    const r = readSheet(img, C.n, C.k);
    assert.equal(r.answers.length, C.n);
    const bad = r.answers.map((v, i) => [i + 1, v, expect[i]]).filter(([, v, e]) => v !== e);
    assert.equal(bad.length, 0, `wrong answers [q, got, want]: ${JSON.stringify(bad.slice(0, 10))}`);
    assert.ok(r.flags.some(f => f.q === dbl), `double-mark flag on q${dbl}; flags=${JSON.stringify(r.flags)}`);
    const blanks = expect.map((e, i) => (e === 0 && i + 1 !== dbl ? i + 1 : 0)).filter(Boolean);
    for (const q of blanks) assert.ok(!r.flags.some(f => f.q === q), `blank q${q} should not be flagged`);
    assert.equal(r.sid, hash(rid, 16), 'sid');
    assert.equal(r.xid, hash(xid, 4), 'xid');
  });
}

await test('readSheet on blank image throws', () => {
  const w = 300, h = 400, data = new Uint8ClampedArray(w * h * 4).fill(255);
  assert.throws(() => readSheet({ width: w, height: h, data }, 10, 5));
});

console.log('academy.js grade');
let A = null;
try { A = await import('../public/js/lib/academy.js'); } catch (e) { skipped('lib/academy.js import', String(e.message).slice(0, 80)); }
if (A && typeof A.grade === 'function') {
  const { grade } = A;
  await test('grade with points array', () => {
    const x = { n: 5, answers: [1, 2, 3, 4, 5], points: [2, 2, 3, 3, 4.5] };
    const r = grade(x, [1, 2, 4, 4, 5]);
    assert.equal(r.score, 11.5); assert.equal(r.max, 14.5); assert.deepEqual(r.wrong, [3]);
  });
  await test('grade blanks count as wrong', () => {
    const x = { n: 4, answers: [1, 2, 3, 4], points: [1, 1, 1, 1] };
    const r = grade(x, [0, 2, 0, 4]);
    assert.equal(r.score, 2); assert.equal(r.max, 4); assert.deepEqual(r.wrong, [1, 3]);
  });
  await test('grade short answer array / string answers', () => {
    const x = { n: 3, answers: ['1', '2', '3'], points: ['2', '2', '2'] };
    const r = grade(x, ['1', '2']);
    assert.equal(r.score, 4); assert.equal(r.max, 6); assert.deepEqual(r.wrong, [3]);
  });
  await test('grade rounds to 0.1', () => {
    const x = { n: 3, answers: [1, 1, 1], points: [0.1, 0.2, 0.3] };
    const r = grade(x, [1, 1, 1]);
    assert.equal(r.score, 0.6); assert.equal(r.max, 0.6); assert.deepEqual(r.wrong, []);
  });
} else if (A) skipped('grade', 'not exported');

console.log('views parsers');
let V2 = null, V1 = null;
try { V2 = await import('../public/js/views/academy2.js'); } catch (e) { skipped('views/academy2.js parseAns', 'import failed in node: ' + String(e.message).slice(0, 70)); }
try { V1 = await import('../public/js/views/academy.js'); } catch (e) { skipped('views/academy.js parseRoster', 'import failed in node: ' + String(e.message).slice(0, 70)); }
if (V2?.parseAns) {
  const { parseAns } = V2;
  await test('parseAns', () => {
    assert.deepEqual(parseAns('13524', 5), [1, 3, 5, 2, 4]);
    assert.deepEqual(parseAns('1 3-5.2', 10), [1, 3, 0, 5, 0, 2]);
    assert.deepEqual(parseAns('16', 2, 5), [1, 0], 'over k becomes blank');
    assert.deepEqual(parseAns('123456', 3), [1, 2, 3], 'stops at n');
    assert.deepEqual(parseAns(null, 3), []);
  });
}
if (V1?.parseRoster) {
  const { parseRoster } = V1;
  await test('parseRoster', () => {
    const r = parseRoster('김철수, 고2, 010-1111-2222\n\n이영희\t고1\n ,x\n박민수');
    assert.equal(r.length, 3);
    assert.deepEqual(r[0], { name: '김철수', grade: '고2', contact: '010-1111-2222' });
    assert.deepEqual(r[1], { name: '이영희', grade: '고1', contact: '' });
    assert.deepEqual(r[2], { name: '박민수', grade: '', contact: '' });
    assert.equal(parseRoster('가'.repeat(40))[0].name.length, 30);
    assert.deepEqual(parseRoster(''), []);
  });
}

console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped`);
if (fail) { console.log('failed: ' + fails.join('; ')); process.exit(1); }
