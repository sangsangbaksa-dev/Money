// 학원용 순수 함수 테스트 (의존성 없음). 실행: suneung-siljeon/ 에서 `node scripts/test-academy.mjs`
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
// 계산은 화면 밖 domain/academy.js에 있어서 node에서 바로 불러져요
const D = await import('../public/js/domain/academy.js');
V2 = D; V1 = D;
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

console.log('domain/academy.js');
await test('parsePoints: 빈칸은 합이 딱 100', () => {
  for (const n of [1, 3, 7, 20, 23]) { const { ok, points } = D.parsePoints('', n); assert.ok(ok); assert.equal(points.length, n); assert.equal(Math.round(points.reduce((a, b) => a + b, 0) * 10) / 10, 100, `n=${n}`); }
});
await test('parsePoints: 한 숫자·목록·잘못된 개수', () => {
  assert.deepEqual(D.parsePoints('4', 3).points, [4, 4, 4]);
  assert.deepEqual(D.parsePoints('2, 3,5', 3).points, [2, 3, 5]);
  assert.equal(D.parsePoints('5,4', 3).ok, false);
  assert.equal(D.parsePoints('5,,5', 3).ok, false);
  assert.equal(D.parsePoints('a', 2).ok, false);
});
await test('parseTags: 띄어 쓴 범위와 긴 이름', () => {
  assert.deepEqual(D.parseTags('함수: 1 - 3, 5\n도형 ~ 넓이: 4', 5), ['함수', '함수', '함수', '도형 ~ 넓이', '함수']);
  assert.deepEqual(D.parseTags('확률: 1번, 3~4번\n함수: 2번 – 2번', 4), ['확률', '함수', '확률', '확률']);
  assert.deepEqual(D.parseTags('이차함수의 최대 최소와 그래프 해석: 1~2', 2), ['이차함수의 최대 최소와 그래프 해석', '이차함수의 최대 최소와 그래프 해석']);
  assert.equal(D.tagsText(D.parseTags('a: 1-3, 5\nb: 4', 5)), 'a: 1-3, 5\nb: 4');
});
await test('wrongOf: 숫자만 남겨요', () => {
  assert.deepEqual(D.wrongOf({ wrong: [3, '<img src=x>', '7', -1, 2.5] }), [3, 7]);
  assert.deepEqual(D.wrongOf(null), []);
});
const X = (id, d, answers, tags) => ({ id, exam_date: d, title: 'T' + id, n: answers.length, answers, points: answers.map(() => 10), tags });
const ex = [X('b', '2026-12-10', [1, 2, 3, 4, 5], ['함수', '함수', '확률', '확률', '도형']), X('a', '2026-12-03', [1, 1, 1, 1, 1], ['함수', '함수', '확률', '확률', '도형'])];
const res = (ans, x) => ({ answers: ans, ...D.grade(x, ans) });
const results = { a: { s1: res([1, 1, 2, 2, 1], ex[1]), s2: res([1, 1, 1, 1, 1], ex[1]) }, b: { s1: res([1, 2, 1, 1, 5], ex[0]), s2: res([1, 2, 3, 4, 5], ex[0]) } };
await test('parentReport: 흐름·약한 유형·4주 계획', () => {
  const r = D.parentReport({ id: 's1', name: '김' }, ex, results);
  assert.equal(r.tries.length, 2); assert.equal(r.tries[0].x.id, 'a', '날짜 순');
  assert.equal(r.weak[0].t, '확률'); assert.equal(r.weak[0].rate, 0);
  assert.equal(r.plan.length, 4); assert.ok(r.plan[0].todo.includes('확률'));
  assert.equal(r.now, 60); assert.equal(r.floor, false); assert.equal(r.trend, 'flat');
  const t = D.parentText(r, { org: '바른학원', cls: '중2A', teacher: '박' });
  assert.ok(t.startsWith('[바른학원] 김 학생')); assert.ok(t.includes('1주:')); assert.ok(t.includes('박 선생님'));
});
await test('parentReport: 시험 없음·40% 아래·약한 유형 없음', () => {
  const none = D.parentReport({ id: 'zz' }, ex, results);
  assert.equal(none.tries.length, 0); assert.equal(none.now, null); assert.ok(D.parentText(none).includes('아직'));
  const low = D.parentReport({ id: 's9' }, ex, { a: { s9: res([2, 2, 2, 2, 2], ex[1]) } });
  assert.equal(low.floor, true);
  const top = D.parentReport({ id: 's2' }, ex, results);
  assert.equal(top.weak.length, 0); assert.equal(top.plan.length, 4);
});
await test('classReports: 300명 반도 시험별 반 평균을 한 번만 세고, 한 명씩 본 결과와 같음', () => {
  let reads = 0; const st = Array.from({ length: 300 }, (_, i) => ({ id: 's' + i, name: '가상' + i })), xs = [1, 2, 3].map(k => X('m' + k, `2026-11-0${k}`, Array.from({ length: 20 }, (_, i) => (i * k) % 5 + 1), Array(20).fill('함수')));
  const all = Object.fromEntries(xs.map(x => [x.id, Object.fromEntries(st.filter((_, i) => i % 7).map((s, i) => [s.id, res(x.answers.map((v, q) => (i % 11 === 0 && q > 14 ? 3 : (i + q) % 4 ? v : v % 5 + 1)), x)]))]));
  const some = [st[1], st[12], st[299]]; const one = some.map(s => D.parentReport(s, xs, all, st)), rows = D.classReports(st, xs, all);
  assert.deepEqual(some.map(s => rows.find(r => r.s === s).rep), one); assert.equal(rows.length, 300);
  const spy = { ...all, m1: new Proxy(all.m1, { ownKeys: t => { reads++; return Reflect.ownKeys(t); } }) }; D.classReports(st, xs, spy);
  assert.ok(reads <= 45, `반 전체를 ${reads}번 훑음`); // 결시 학생마다 결과가 있는지 보는 것만 남아요(학생마다 다시 세면 300번 가까이)
});
await test('classStats·typeAnalysis', () => {
  const st = [{ id: 's1' }, { id: 's2' }, { id: 's3' }], S = D.classStats(ex[0], st, results.b);
  assert.equal(S.got.length, 2); assert.equal(S.avg, 40); assert.deepEqual(S.rate, [100, 100, 50, 50, 100]); assert.equal(D.rankOf(S.got, 30), 2);
  const T = D.typeAnalysis(ex[0], st, results.b);
  assert.equal(T.types[0].t, '확률'); assert.equal(T.types[0].low, 1); assert.equal(T.people.find(p => p.s.id === 's1').weak[0].t, '확률');
});

await test('consultOrder·consultWhy: 상담 먼저 할 학생 순서', () => {
  const r = (now, floor, trend, weak = []) => ({ now, floor, trend, weak });
  const rows = [
    { s: { id: 'a' }, rep: r(90, false, 'up') }, { s: { id: 'b' }, rep: r(null, false, 'flat') },
    { s: { id: 'c' }, rep: r(30, true, 'down') }, { s: { id: 'd' }, rep: r(70, false, 'down', [{ t: '함수' }]) },
    { s: { id: 'e' }, rep: r(60, false, 'flat', [{ t: '확률' }]) }];
  assert.deepEqual(D.consultOrder(rows).map(x => x.s.id), ['c', 'd', 'e', 'a', 'b']);
  assert.equal(rows[0].s.id, 'a', '원본 배열은 그대로');
  assert.ok(D.consultWhy(rows[2].rep).includes('40%'));
  assert.equal(D.consultWhy(rows[3].rep), '점수가 내려가는 중');
  assert.equal(D.consultWhy(rows[4].rep), '확률 보완');
  assert.equal(D.consultWhy(rows[0].rep), '오르는 중, 칭찬');
  assert.equal(D.consultWhy(rows[1].rep), '');
});

await test('parentSmsRows·csv: 문자 일괄 파일', async () => {
  const st = [{ id: 's1', name: '김', parent_contact: '010-1' }, { id: 's2', name: '=이', parent_contact: '01098765432' }, { id: 'zz', name: '없음' }];
  const rows = D.parentSmsRows(st, ex, results, { org: '바른학원' });
  assert.deepEqual(rows[0], ['이름', '학부모 연락처', '상담 이유', '문자 내용', '문자 길이']);
  assert.match(rows[1][4], /^(단문|장문) \d+byte$/);
  assert.equal(D.smsBytes('가a1'), 4); assert.equal(D.smsKind(90), '단문'); assert.equal(D.smsKind(91), '장문'); assert.equal(D.smsKind(2001), '너무 김');
  assert.equal(rows.length, 3, '시험 없는 학생은 빠져요');
  assert.equal(rows.find(r => r[0] === '=이')[1], '010-9876-5432'); assert.equal(rows.find(r => r[0] === '김')[1], '010-1');
  assert.equal(D.parentSmsRows([{ id: 's1', name: 'a', parent_contact: '0212345678' }], ex, results)[1][1], '02-1234-5678');
  assert.ok(rows.find(r => r[0] === '김')[3].startsWith('[바른학원] 김 학생'));
  const C = await import('../public/js/core/csv.js');
  const t = C.csvText(rows);
  assert.ok(t.startsWith('\ufeff이름,')); assert.ok(t.includes("'=이"), '수식 막기'); assert.equal(C.csvCell('\t=1'), '"\'\t=1"'); assert.ok(t.includes('"[바른학원]'), '줄바꿈 칸은 따옴표');
  assert.equal(C.safeName('중2 A/반.csv'), '중2_A_반.csv');
});

await test('consultPoints: 칭찬 먼저, 3개까지', () => {
  const base = { tries: [1, 2], weak: [{ t: '확률', rate: 20 }], strong: [{ t: '함수', rate: 90 }], now: 30, floor: true, trend: 'down' };
  const p = D.consultPoints(base);
  assert.equal(p.length, 3); assert.ok(p[0].startsWith('함수 유형은')); assert.ok(p[1].includes('30%')); assert.ok(p[2].startsWith('확률'));
  assert.ok(D.consultPoints({ ...base, trend: 'up', floor: false })[0].includes('오른'));
  assert.ok(D.consultPoints({ ...base, floor: false })[1].includes('내려간'));
  assert.deepEqual(D.consultPoints({ tries: [] }), []);
});
await test('classConsult: 반 상담 요약', () => {
  const r = (now, floor, trend, weak) => ({ rep: { now, floor, trend, weak: weak.map(t => ({ t })) } });
  const c = D.classConsult([r(30, true, 'down', ['확률', '함수']), r(70, false, 'up', ['확률']), r(null, false, 'one', [])]);
  assert.equal(c.n, 2); assert.equal(c.avg, 50); assert.equal(c.floor, 1); assert.equal(c.down, 1); assert.equal(c.up, 1);
  assert.deepEqual(c.weak[0], { t: '확률', k: 2 });
  assert.equal(D.classConsult([]).avg, null);
});
await test('parentReport.missed: 첫 응시 뒤 기록이 없는 시험만, 안 봤다고 단정하지 않음', () => {
  const X = (id, d) => ({ id, title: id, exam_date: d, n: 1, answers: [1], tags: [''] });
  const ex = [X('a', '2026-11-01'), X('b', '2026-11-08'), X('c', '2026-11-15'), X('d', '2026-11-22')];
  const R = { answers: [1], score: 100, max: 100 };
  const res = { a: { o: R }, b: { s: R, o: R }, c: { o: R }, d: { s: R, o: R } };
  const rep = D.parentReport({ id: 's' }, ex, res);
  assert.deepEqual(rep.missed.map(x => x.id), ['c']);
  assert.ok(D.consultPoints(rep).some(t => t.includes('시험 1번의 채점 기록이 없습니다'))); assert.ok(!D.consultPoints(rep).some(t => /응시하지 않|결시/.test(t)));
  assert.deepEqual(D.parentReport({ id: 'z' }, ex, res).missed, []);
});
await test('classConsultText: 원장님 보고 글', () => {
  const c = { n: 3, avg: 52, floor: 1, down: 1, up: 0, weak: [{ t: '확률', k: 2 }, { t: '함수', k: 1 }] };
  const t = D.classConsultText(c, { cls: '중2A', date: '2026-12-17', names: ['가', '나', '다', '라', '마', '바'] });
  assert.ok(t.startsWith('[중2A] 학부모 상담 요약 (2026-12-17)'));
  assert.ok(t.includes('확률 2명') && !t.includes('함수 1명'));
  assert.ok(t.includes('먼저 상담할 학생: 가, 나, 다, 라, 마 외 1명'));
  assert.equal(D.classConsultText({ n: 0 }), '');
});
await test('parseRoster: 엑셀 머리글 줄은 빼요', () => {
  const r = D.parseRoster('이름\t학년\t연락처\n김민준\t중2\t010-1');
  assert.equal(r.length, 1); assert.equal(r[0].name, '김민준');
  assert.equal(D.parseRoster('이름, 중2').length, 0, '첫 줄 이름 칸이 머리글이면 빠져요');
  assert.equal(D.parseRoster('김민준\n이름').length, 2, '둘째 줄부터는 그대로');
});

await test('wrongCrowd: 같은 오답에 몰린 문항', () => {
  const x = { n: 3, answers: [1, 2, 3] };
  const r = a => ({ answers: a });
  const got = [['a', [1, 4, 3]], ['b', [2, 4, 3]], ['c', [3, 4, 0]], ['d', [1, 2, 5]], ['e', [1, 1, 4]]].map(([id, a]) => ({ s: { id, name: id }, r: r(a) }));
  const C = D.wrongCrowd(x, got);
  assert.equal(C.length, 1, '2번만 몰림(1번은 오답이 갈림, 3번은 1명씩)');
  assert.deepEqual([C[0].q, C[0].ans, C[0].pick, C[0].k, C[0].share], [2, 2, 4, 3, 60]);
  assert.deepEqual(C[0].who.map(s => s.id), ['a', 'b', 'c']);
  assert.equal(D.wrongCrowd(x, got.slice(0, 2)).length, 0, '응시 3명 미만이면 보지 않아요');
  assert.equal(D.wrongCrowd({ n: 3, answers: [0, 0, 0] }, got).length, 0, '정답 없는 문항은 빼요');
});

await test('keyCheck: 상위권이 더 틀린 문항(정답 입력 실수 의심)', () => {
  const x = { n: 4, answers: [1, 2, 3, 4] };
  const rows = [
    [90, [1, 3, 3, 4]], [85, [1, 3, 3, 4]], [80, [1, 3, 3, 1]], // 상위 3명: 2번에서 모두 ③
    [70, [1, 2, 3, 1]], [60, [2, 2, 3, 1]], [55, [1, 5, 1, 4]], [50, [2, 2, 3, 2]],
    [40, [2, 2, 1, 1]], [30, [3, 2, 2, 2]], [20, [4, 2, 1, 1]], // 하위 3명: 2번은 다 맞힘
  ];
  const got = rows.map(([score, a], i) => ({ s: { id: 's' + i, name: 's' + i }, r: { score, answers: a } }));
  const K = D.keyCheck(x, got);
  assert.equal(K.length, 1, '2번만 걸려요(4번은 상위가 2/3 맞혀 하위보다 높음)');
  assert.deepEqual([K[0].q, K[0].ans, K[0].hi, K[0].lo, K[0].m, K[0].pick, K[0].k], [2, 2, 0, 100, 3, 3, 3]);
  assert.equal(D.keyCheck(x, got.slice(0, 9)).length, 0, '응시 10명 미만이면 보지 않아요');
  assert.equal(D.keyCheck(x, got.map(g => ({ ...g, r: { ...g.r, score: 50 } }))).length, 0, '모두 동점이면 나눌 수 없어요');
  const mk = arr => arr.map((a, i) => ({ s: { id: 't' + i, name: 't' + i }, r: { score: 100 - i, answers: [a] } }));
  const y = { n: 1, answers: [2] };
  assert.equal(D.keyCheck(y, mk([2, 2, 3, 3, 1, 1, 4, 1, 5, 4, 1, 4, 5, 1, 4])).length, 0, '상위권이 더 잘했으면(50% 대 0%) 같은 오답이 있어도 알리지 않아요');
  assert.equal(D.keyCheck(y, mk([3, 3, 3, 3, 3, 3, 3, 3])).length, 0, '모두 같은 오답(흔한 함정)은 정답 점검이 아니라 오답 쏠림에서 보여요');
  assert.equal(D.keyCheck(y, mk([3, 1, 4, 5, 1, 4, 2, 1])).length, 0, '하위권 한 명만 맞힌 건 우연일 수 있어요');
  assert.equal(D.keyCheck({ n: 4, answers: [0, 0, 0, 0] }, got).length, 0, '정답 없는 문항은 빼요');
});

await test('rushTail: 끝 문항을 한 번호로 몰았거나 비운 학생', () => {
  const x = { n: 20, answers: [1,2,3,4,5,1,2,3,4,5,1,2,3,4,5,1,2,3,4,5] };
  const mk = (id, a) => ({ s: { id, name: id }, r: { answers: a } });
  const base = x.answers.slice(0, 15);
  const got = [mk('찍음', [...base, 3, 3, 3, 3, 3]), mk('비움', [...base, 0, 0, 0, 0, 0]), mk('정상', x.answers), mk('정상2', x.answers), mk('정상3', x.answers)];
  const R = D.rushTail(x, got);
  assert.deepEqual(R.map(r => [r.s.id, r.from, r.len, r.v]), [['찍음', 16, 5, 3], ['비움', 16, 5, 0]]);
  const y = { n: 10, answers: [1, 2, 3, 4, 5, 1, 3, 3, 3, 3] };
  assert.equal(D.rushTail(y, [mk('a', [1, 2, 3, 4, 5, 1, 3, 3, 3, 3])]).length, 0, '정답이 원래 같은 번호면 빼요');
  assert.equal(D.rushTail({ n: 8, answers: [] }, [mk('b', [1, 1, 1, 1, 1, 1, 1, 1])]).length, 0, '10문항 미만 시험은 보지 않아요');
  const z = { n: 20, answers: [...x.answers.slice(0, 15), 0, 0, 0, 0, 0] };
  assert.equal(D.rushTail(z, [mk('서술형 비움', [...base, 0, 0, 0, 0, 0]), mk('정상', x.answers), mk('정상2', x.answers)]).length, 0, '정답 없는 끝 문항(서술형)을 비운 건 빼요');
  const all = ['a', 'b', 'c'].map(id => mk(id, [...base, 0, 0, 0, 0, 0]));
  assert.equal(D.rushTail(x, all).length, 0, '반 절반 넘게 같은 자리부터 비었으면 입력 문제라 알리지 않아요');
});

await test('parentReport: 끝부분 몰아 칠한 시험 수와 상담 거리', () => {
  const key = [1,2,3,4,5,1,2,3,4,5,1,2,3,4,5,1,2,3,4,5];
  const ex = [{ id: 'e1', n: 20, answers: key, exam_date: '2026-12-01', title: '1차' }, { id: 'e2', n: 20, answers: key, exam_date: '2026-12-08', title: '2차' }];
  const st = { id: 's', name: '가' };
  const res = { e1: { s: { score: 75, max: 100, answers: [...key.slice(0, 15), 3, 3, 3, 3, 3] } }, e2: { s: { score: 100, max: 100, answers: key } } };
  const rep = D.parentReport(st, ex, res);
  assert.equal(rep.rush, 1);
  assert.ok(D.consultPoints(rep).some(l => l.includes('시험 1번에서 끝 문항들을')));
  // 문항 수를 늘리고 다시 채점해 반 모두가 같은 자리부터 비었으면, 반 카드처럼 학부모 리포트에서도 세지 않아요
  const blank = { score: 75, max: 100, answers: [...key.slice(0, 15), 0, 0, 0, 0, 0] };
  assert.equal(D.parentReport(st, ex, { e1: { s: blank, t: blank, u: blank }, e2: res.e2 }).rush, 0);
});

await test('rushTail·keyCheck: 문항 수·점수가 비어 있어도 엉뚱하게 알리지 않아요', () => {
  assert.equal(D.rushTail({ answers: [] }, [{ s: { id: 'a' }, r: { answers: [1] } }]).length, 0);
  const got = Array.from({ length: 10 }, (_, i) => ({ s: { id: 'k' + i }, r: { answers: [1] } }));
  assert.equal(D.keyCheck({ n: 1, answers: [1] }, got).length, 0);
});

const BK = await import('../public/js/domain/academy-book.js');
await test('gradeBook: 날짜순 시험, 기록 없음·평균·등수·최근 변화·크게 떨어짐', () => {
  const st = [{ id: 'a', name: '나윤' }, { id: 'b', name: '가람' }, { id: 'c', name: '다솜' }];
  const ex = [{ id: 'x2', title: '2차', exam_date: '2026-12-10' }, { id: 'x1', title: '1차', exam_date: '2026-12-01' }, { id: 'x3', title: '빈 시험', exam_date: '2026-12-15' }];
  const res = { x1: { a: { score: 80, max: 100 }, b: { score: 9, max: 10 } }, x2: { a: { score: 60, max: 100 }, b: { score: 95, max: 100 } }, x3: {} };
  const bk = BK.gradeBook(st, ex, res);
  assert.deepEqual(bk.exams.map(x => x.id), ['x1', 'x2']);
  const [a, b, c] = bk.rows;
  assert.deepEqual(a.cells, [80, 60]); assert.equal(a.change, -20); assert.equal(a.drop, true);
  assert.equal(b.avg, 93); assert.equal(b.rank, 1); assert.equal(a.rank, 2);
  assert.equal(c.avg, null); assert.equal(c.rank, null); assert.equal(c.miss, 2); assert.equal(c.change, null);
  assert.deepEqual(bk.avg, [85, 78]); assert.deepEqual(bk.drops.map(r => r.s.id), ['a']);
  assert.deepEqual(BK.sortBook(bk.rows, 'name').map(r => r.s.id), ['b', 'a', 'c']);
  assert.deepEqual(BK.sortBook(bk.rows, 'avg').map(r => r.s.id), ['b', 'a', 'c']);
  assert.deepEqual(BK.sortBook(bk.rows, 'change').map(r => r.s.id), ['a', 'b', 'c']);
  const csv = BK.bookCsvRows(bk);
  assert.equal(csv[0].length, csv[1].length); assert.equal(csv.at(-1)[0], '반 평균'); assert.equal(csv[3][2], '');
});
await test('gradeBook: 명단·시험이 비어도 깨지지 않아요', () => {
  const bk = BK.gradeBook([], null, null); assert.equal(bk.exams.length, 0); assert.equal(bk.rows.length, 0);
  assert.equal(BK.bookCsvRows(bk).length, 2);
});

await test('classSummary: 최근 시험 평균과 앞 시험 대비 변화, 기록 없는 학생', () => {
  const st = [{ id: 'a', name: '나윤' }, { id: 'b', name: '가람' }];
  const ex = [{ id: 'x2', title: '2차', exam_date: '2026-12-10' }, { id: 'x1', title: '1차', exam_date: '2026-12-01' }];
  const s = BK.classSummary(st, ex, { x1: { a: { score: 80, max: 100 }, b: { score: 90, max: 100 } }, x2: { a: { score: 60, max: 100 } } });
  assert.equal(s.students, 2); assert.equal(s.last.title, '2차'); assert.equal(s.last.avg, 60); assert.equal(s.change, -20); // 두 시험을 모두 본 나윤만 비교 (80 → 60)
  assert.deepEqual(s.drops, ['나윤']); assert.equal(s.missedLast, 1);
  const e = BK.classSummary(st, [], {}); assert.equal(e.last, null); assert.equal(e.change, null); assert.equal(e.missedLast, 0);
});

await test('gradeBook: 마지막 시험을 빠진 학생은 최근 변화를 계산하지 않아요', () => {
  const st = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }];
  const ex = [{ id: 'x1', exam_date: '2026-12-01' }, { id: 'x2', exam_date: '2026-12-05' }, { id: 'x3', exam_date: '2026-12-09' }];
  const bk = BK.gradeBook(st, ex, { x1: { a: { score: 90, max: 100 } }, x2: { a: { score: 50, max: 100 }, b: { score: 70, max: 100 } }, x3: { b: { score: 40, max: 100 } } });
  assert.equal(bk.rows[0].change, null); assert.equal(bk.rows[0].drop, false); assert.equal(bk.rows[1].change, -30);
  assert.deepEqual(bk.drops.map(r => r.s.id), ['b']);
});

// academy-book 12-20
await test('gradeBook: 늦게 들어온 학생은 처음 기록 전 시험을 기록 없음으로 세지 않아요', () => {
  const st = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }];
  const ex = [{ id: 'x1', exam_date: '2026-12-01' }, { id: 'x2', exam_date: '2026-12-05' }, { id: 'x3', exam_date: '2026-12-09' }];
  const bk = BK.gradeBook(st, ex, { x1: { a: { score: 90, max: 100 } }, x2: { a: { score: 80, max: 100 } }, x3: { a: { score: 70, max: 100 }, b: { score: 60, max: 100 } } });
  assert.equal(bk.rows[1].from, 2); assert.equal(bk.rows[1].miss, 0); assert.equal(bk.rows[0].miss, 0);
  assert.deepEqual(bk.sat, [1, 1, 2]);
});
await test('gradeBook: 지운 학생만 본 시험은 칸을 만들지 않아요', () => {
  const st = [{ id: 'a', name: '가' }];
  const ex = [{ id: 'x1', exam_date: '2026-12-01' }, { id: 'x2', exam_date: '2026-12-05' }];
  const bk = BK.gradeBook(st, ex, { x1: { a: { score: 50, max: 100 }, gone: { score: 90, max: 100 } }, x2: { gone: { score: 80, max: 100 } } });
  assert.deepEqual(bk.exams.map(x => x.id), ['x1']); assert.deepEqual(bk.avg, [50]); assert.equal(bk.rows[0].miss, 0);
  const s = BK.classSummary(st, ex, { x2: { gone: { score: 80, max: 100 } } }); assert.equal(s.graded, 0); assert.equal(s.last, null);
});

// domain/academy 12-20
await test('parseRoster 12-20: 엑셀 번호 칸·탭 안 쉼표·따옴표·전화번호 자리', () => {
  const r = D.parseRoster('번호\t이름\t학년\t연락처\n1\t김 민준\t중2, 3반\t1012345678\n2\t이서연\t중2\t010 1234 5678');
  assert.equal(r.length, 2, '번호·이름 머리글 줄은 빠져요');
  assert.deepEqual(r[0], { name: '김 민준', grade: '중2, 3반', contact: '010-1234-5678' });
  assert.equal(r[1].contact, '010-1234-5678');
  assert.deepEqual(D.parseRoster('"박지우","고1","010-2222-3333"')[0], { name: '박지우', grade: '고1', contact: '010-2222-3333' });
  assert.deepEqual(D.parseRoster('최하늘, 01055556666')[0], { name: '최하늘', grade: '', contact: '010-5555-6666' });
  assert.equal(D.parseRoster('김민준, 중2, 010-1')[0].contact, '010-1', '모르는 형식은 그대로');
  assert.equal(D.tidyTel('0212345678'), '02-1234-5678'); assert.equal(D.tidyTel(''), '');
  assert.equal(D.tidyTel('+82 10-1234-5678'), '010-1234-5678'); assert.equal(D.tidyTel('+821012345678'), '010-1234-5678');
});
await test('parseRoster: 머리글로 칸을 찾고, 학생 연락처와 학부모 연락처를 바꿔 넣지 않아요', () => {
  const one = t => Object.values(D.parseRoster(t)[0]).join('/');
  assert.equal(one('학년\t이름\t연락처\n중2\t김민준\t010-1234-5678'), '김민준/중2/010-1234-5678');
  assert.equal(one('번호\t이름\t학교\t학년\t학생 연락처\t학부모 연락처\n1\t김민준\t한빛중\t중2\t010-1111-1111\t010-2222-2222'), '김민준/중2/010-2222-2222');
  assert.equal(one('이름\t학년\t학생 연락처\n김민준\t중2\t010-1111-1111'), '김민준/중2/');
  assert.equal(one('원생 명단\n반\t이름\t"학부모\n연락처"\nA\t김민준\t01022222222'), '김민준//010-2222-2222');
  // 머리글이 없으면 하나뿐인 전화번호를 찾아 써요
  assert.equal(one('김민준\t중2\t3반\t010-1234-5678'), '김민준/중2/010-1234-5678'); assert.equal(one('김민준\t중2\t\t010-1234-5678'), '김민준/중2/010-1234-5678');
  assert.equal(one('김민준,"중2, 3반",010-1234-5678'), '김민준/중2, 3반/010-1234-5678');
  assert.equal(D.parseRoster('김민준\t학생\t한빛중학교\n이서연\t학생\t한빛중학교').length, 2, '학생 줄을 머리글로 보지 않아요');
});
await test('typeAnalysis 12-20: 정답 없는 문항은 빼고, 정답 없는 유형은 목록에서 빠져요', () => {
  const x = { n: 4, answers: [1, 2, 0, 0], tags: ['함수', '함수', '함수', '확률'] };
  const T = D.typeAnalysis(x, [{ id: 'a' }], { a: { answers: [1, 2, 0, 0], score: 50 } });
  assert.deepEqual(T.types.map(t => t.t), ['함수']); assert.equal(T.types[0].rate, 100); assert.equal(T.nokey, 2);
  assert.equal(T.people[0].weak.length, 0);
  const E = D.typeAnalysis({ n: 2, answers: [0, 0], tags: ['a', 'b'] }, [], {});
  assert.equal(E.types.length, 0); assert.equal(E.names.length, 2);
  assert.ok(D.typeAnalysis({ n: 2, answers: [1, 1], tags: ['a'] }, [{ id: 'a' }], { a: { answers: [] } }).types.every(t => Number.isFinite(t.rate)));
});

// domain 12-20 2차
await test('rankOf 12-20 2차: "85"와 85는 같은 등수, 점수 없으면 빈칸', () => {
  const got = [{ r: { score: 90 } }, { r: { score: '85' } }, { r: { score: 85 } }, { r: { score: 70.5 } }, { r: {} }];
  assert.equal(D.rankOf(got, 85), 2); assert.equal(D.rankOf(got, '85'), 2); assert.equal(D.rankOf(got, '70.5'), 4);
  assert.equal(D.rankOf(got, undefined), ''); assert.equal(D.rankOf(got, NaN), ''); assert.equal(D.rankOf(got, 'abc'), '');
  assert.equal(D.rankOf(got, 50), '', '목록에 없는 점수는 1등이 아니에요');
});
await test('classStats 12-20 2차: 문자열 점수도 숫자 순, 점수 없는 결과는 끝·평균에서 빠져요', () => {
  const x = { n: 1, answers: [1] }, st = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const S = D.classStats(x, st, { a: { score: '9', answers: [1] }, b: { score: '10', answers: [1] }, c: { answers: [] }, d: { score: 100, answers: [1] } });
  assert.deepEqual(S.got.map(g => g.s.id), ['d', 'b', 'a', 'c']);
  assert.equal(S.avg, 39.7); assert.equal(S.hi, 100); assert.equal(S.lo, 9);
  assert.equal(D.rankOf(S.got, S.got[3].r.score), '');
});
await test('parentReport 12-20 2차: 명단을 주면 반 평균은 지금 명단 학생만(누적 성적표와 같게)', () => {
  const st = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }, { id: 'c', name: '다' }]; // 2명이면 반 평균을 문자에 넣지 않아요
  const ex = [{ id: 'x1', exam_date: '2026-12-01', title: '1차', n: 1, answers: [1] }];
  const res = { x1: { a: { score: 80, max: 100 }, b: { score: 60, max: 100 }, c: { score: 70, max: 100 }, gone: { score: 10, max: 100 } } };
  assert.equal(D.parentReport(st[0], ex, res).tries[0].avg, 55, '명단을 안 주면 예전처럼 모두');
  const rep = D.parentReport(st[0], ex, res, st);
  assert.equal(rep.tries[0].avg, 70); assert.equal(rep.tries[0].avg, BK.gradeBook(st, ex, res).avg[0]);
  assert.equal(D.parentReport(st[0], ex, res, []).tries[0].avg, 80, '빈 명단이어도 본인 점수는 들어가요');
  assert.ok(D.parentSmsRows(st, ex, res)[1][3].includes('반 평균 70%'));
});
await test('점수 없는 결과 12-20 2차: 학부모 리포트·누적 성적표에 NaN이 안 생겨요', () => {
  const st = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }];
  const ex = [{ id: 'x1', exam_date: '2026-12-01', title: '1차', n: 1, answers: [1] }];
  const res = { x1: { a: { score: 80, max: 100 }, b: { max: 100 } } };
  const rep = D.parentReport(st[1], ex, res, st);
  assert.equal(rep.tries.length, 0, '점수 없는 결과는 0%로 치지 않고 빼요'); assert.equal(rep.now, null);
  const repA = D.parentReport(st[0], ex, res, st); assert.equal(repA.tries[0].avg, 80); assert.ok(Number.isFinite(repA.now));
  const bk = BK.gradeBook(st, ex, res);
  assert.equal(bk.rows[1].avg, null); assert.equal(bk.avg[0], 80); assert.equal(bk.rows[0].rank, 1); assert.equal(bk.rows[1].rank, null);
  const bk2 = BK.gradeBook(st, ex, { x1: { a: { score: '80', max: 100 }, b: { score: 80, max: '100' } } });
  assert.deepEqual(bk2.rows.map(r => r.rank), [1, 1], '문자열 점수도 같은 평균이면 공동 등수');
});

// 답 붙여넣기 12-20
console.log('academy-paste.js');
const PA = await import('../public/js/domain/academy-paste.js');
const pst = [{ id: 'a', name: '김민준' }, { id: 'b', name: '이 서연' }, { id: 'c', name: '박지호' }, { id: 'd', name: '박지호' }, { id: 'e', name: '최유나' }];
await test('붙여넣기: 탭·쉼표, 한 칸 숫자·칸마다 한 문항, 이름 띄어쓰기 무시', () => {
  const p = PA.parsePasted('김민준\t13245\n이서연,1,3,,2,-\n', pst, 5);
  assert.deepEqual(p.rows.map(r => [r.sid, r.ans.join('')]), [['a', '13245'], ['b', '13020']]);
});
await test('붙여넣기: 탭 없이 "이름 1 3 2 4 5"처럼 띄어 쓴 답도 이름과 나눠요', () => {
  const p = PA.parsePasted('김민준 1 3 2 4 5\n이 서연 1 3 - 4 5\n최유나 21345', pst, 5);
  assert.deepEqual(p.rows.map(r => [r.sid, r.ans.join('')]), [['a', '13245'], ['b', '13045'], ['e', '21345']]);
  assert.deepEqual(p.unknown, []);
});
await test('붙여넣기: 명단에 없는 이름·같은 이름 둘은 넣지 않고 따로 알려요', () => {
  const p = PA.parsePasted('박지호\t11111\n홍길동\t22222\n정답\t12345', pst, 5);
  assert.equal(p.rows.length, 0); assert.deepEqual(p.dup, ['박지호']); assert.deepEqual(p.unknown, ['홍길동']);
});
await test('붙여넣기: 앞 번호 칸, 줄 끝 빈 칸, 문항 수 넘는 답은 밀렸을 수 있어 채우지 않고 알려요', () => {
  const p = PA.parsePasted('1\t김민준\t1\t2\t3\t\t\n2\t최유나\t1234512345', pst, 5);
  assert.deepEqual(p.rows.map(r => r.ans.join('')), ['123']); assert.deepEqual(p.over, ['최유나']);
  assert.match(PA.pasteSummary(p, PA.planFill(p, {}, 5)), /답이 문항 수보다 많아 채우지 않는 줄: 최유나/);
  // 머리글 없이 한 글자짜리 반 칸이 끼면 예전엔 반 번호가 1번 답이 되고 모두 한 칸씩 밀렸어요
  const q = PA.parsePasted('김민준\t2\t1\t3\t2\t4\t5', pst, 5); assert.equal(q.rows.length, 0); assert.deepEqual(q.over, ['김민준']);
});
await test('붙여넣기: "1번 답"·"문1"·"Q1"·"답" 머리글도 그 칸대로 읽어요', () => {
  for (const h of ['1번 답\t2번 답\t3번 답', '문1\t문2\t문3', 'Q1\tQ2\tQ3']) assert.deepEqual(PA.parsePasted(`이름\t반\t${h}\n김민준\t2\t1\t3\t4`, pst, 3).rows.map(r => r.ans), [[1, 3, 4]], h);
  assert.deepEqual(PA.parsePasted('이름\t점수\t답\n김민준\t85\t134', pst, 3).rows.map(r => r.ans), [[1, 3, 4]]);
});
await test('nameLabels: 같은 이름은 학년, 연락처 뒤 4자리, A·B 순서로 구분하고 그 이름으로 붙여 넣을 수 있어요', () => {
  const L = l => Object.values(D.nameLabels(l));
  assert.deepEqual(L([{ id: 'a', name: '김민준', grade: '중1' }, { id: 'b', name: '김민준', grade: '중2' }, { id: 'c', name: '이서연' }]), ['김민준 (중1)', '김민준 (중2)', '이서연']);
  const two = [{ id: 'b', name: '김민준', grade: '중2', parent_contact: '010-1111-2222' }, { id: 'a', name: '김 민준', grade: '중2', parent_contact: '010-3333-4444' }];
  assert.deepEqual(L(two), ['김민준 (2222)', '김 민준 (4444)']);
  assert.deepEqual(Object.values(D.nameLabels(two, true)), ['김민준 (B)', '김 민준 (A)']); // 인쇄해 나눠 주는 답안지
  assert.deepEqual(D.nameLabels(two.map(s => ({ ...s, parent_contact: '' }))), { b: '김민준 (B)', a: '김 민준 (A)' });
  const p = PA.parsePasted('김민준 (4444)\t123\n김민준\t111', two, 3);
  assert.deepEqual(p.rows.map(r => [r.sid, r.ans.join('')]), [['a', '123']]); assert.deepEqual(p.dup, ['김민준']);
});
await test('sameSpots: 문항 수를 바꾸면 인쇄한 답안지를 다시 써도 되는지', () => {
  assert.equal(O.sameSpots(20, 25), true); assert.equal(O.sameSpots(25, 26), false); assert.equal(O.sameSpots(30, 32), false); assert.equal(O.sameSpots(29, 30), true);
});
await test('붙여넣기: 머리글(이름, 1번…)이 있으면 그 칸대로 읽어요(성적 CSV)', () => {
  const p = PA.parsePasted('등수,이름,점수,만점,틀린 문항,1번,2번,3번\n1,김민준,90,100,3,2,4,\n,정답,,,,2,4,1', pst, 3);
  assert.deepEqual(p.rows.map(r => [r.sid, r.ans]), [['a', [2, 4, 0]]]);
});
await test('붙여넣기: 같은 답은 건드리지 않고, 다른 답은 바뀌는 학생으로 세요', () => {
  const p = PA.parsePasted('김민준\t12345\n이서연\t11111\n최유나\t5', pst, 5);
  const plan = PA.planFill(p, { a: '1 2 3 4 5', b: '22222', e: '' }, 5);
  assert.deepEqual(plan.fill, [{ sid: 'b', value: '11111' }, { sid: 'e', value: '5----' }]);
  assert.equal(plan.changed, 1); assert.equal(plan.same, 1);
  assert.match(PA.pasteSummary(p, plan), /^2명 입력 예정 · 바뀌는 학생 1명/);
});
await test('붙여넣기: 답 없는 줄·두 번 나온 이름·보기 수 넘는 숫자', () => {
  const p = PA.parsePasted('김민준\t\t\n최유나\t11\n최유나\t15', pst, 2, 4);
  assert.deepEqual(p.noAns, ['김민준']); assert.deepEqual(p.twice, ['최유나']); assert.deepEqual(p.rows[0].ans, [1, 0]);
  assert.match(PA.pasteSummary(p, PA.planFill(p, {}, 2, 4)), /답이 없는 줄: 김민준/);
});

// 반별 현황 채점 12-20
await test('classSummary 채점: 최근 채점 시험 본 학생 k/m, 그 뒤 채점 안 한 새 시험', () => {
  const st = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }, { id: 'c', name: '다' }];
  const all = [{ id: 'x4', exam_date: '2026-12-15' }, { id: 'x3', exam_date: '2026-12-12' }, { id: 'x2', exam_date: '2026-12-10' }, { id: 'x1', exam_date: '2026-12-01' }];
  const res = { x2: { a: { score: 70, max: 100 }, b: { score: 60, max: 100 }, gone: { score: 50, max: 100 } }, x1: { a: { score: 80, max: 100 }, b: { score: 90, max: 100 }, c: { score: 40, max: 100 } } };
  const s = BK.classSummary(st, [all[2], all[3]], res, all);
  assert.equal(s.seen, 2); assert.equal(s.students, 3); assert.equal(s.pending, 2); // 지운 학생 결과는 세지 않아요
  assert.equal(s.last.title, undefined); assert.equal(s.last.avg, 65); assert.equal(s.missedLast, 1); // 예전 필드도 그대로
  const full = { ...res, x2: { ...res.x2, c: { score: 55, max: 100 } } };
  const t = BK.classSummary(st, [all[2], all[3]], full, [all[2], all[3]]); assert.equal(t.seen, 3); assert.equal(t.pending, 0);
  const old = BK.classSummary(st, [all[2], all[3]], res); assert.equal(old.pending, 0); // all을 안 주면 새 시험을 모르니 0
  const none = BK.classSummary(st, [], {}, all); assert.equal(none.seen, 0); assert.equal(none.pending, 0);
});
await test('classSummary 채점: 같은 날이거나 앞선 빈 시험은 새 시험으로 세지 않아요', () => {
  const st = [{ id: 'a', name: '가' }];
  const all = [{ id: 'y2', exam_date: '2026-12-10' }, { id: 'y1', exam_date: '2026-12-10' }, { id: 'y0', exam_date: '2026-12-01' }];
  const s = BK.classSummary(st, [all[1]], { y1: { a: { score: 90, max: 100 } }, y2: {} }, all);
  assert.equal(s.seen, 1); assert.equal(s.pending, 0);
});

// 답 붙여넣기 밀림 12-20 3차
{
  const P = await import('../public/js/domain/academy-paste.js');
  await test('붙여넣기 3차: 학년·점수 칸이 앞에 있어도 답이 밀리지 않아요', () => {
    assert.deepEqual(P.cellsToAns(['중2', '1', '2', '3', '4'], 4), [1, 2, 3, 4]);
    assert.deepEqual(P.cellsToAns(['85', '1', '2', '3', '4', '5'], 5), [1, 2, 3, 4, 5]);
    assert.deepEqual(P.cellsToAns(['중2', '13245'], 5), [1, 3, 2, 4, 5]);
    assert.deepEqual(P.cellsToAns(['13245'], 5), [1, 3, 2, 4, 5]);
    assert.deepEqual(P.cellsToAns(['1', '3,4', '2'], 3), [], '애매한 줄은 비워 둬요');
    assert.deepEqual(P.cellsToAns(['1', '', '2', ''], 3), [1, 0, 2]);
    const r = P.parsePasted('김민준 13245', [{ id: 'a', name: '김민준' }], 5);
    assert.ok(JSON.stringify(r).includes('[1,3,2,4,5]'), '구분자 없이 띄어쓰기만 있어도 읽어요');
  });
}

// 명단 복사 12-20
{
  const M = await import('../public/js/domain/academy-move.js');
  await test('명단 복사: 그 반에 있는 이름·고른 것끼리 겹치는 이름은 빼고 센다', () => {
    const picked = [
      { id: '1', name: '김민준', grade: '중2', parent_contact: '010-1111-2222' },
      { id: '2', name: '이 서연', grade: '', parent_contact: '' },
      { id: '3', name: '박지호', grade: '중2', parent_contact: null },
      { id: '4', name: '박 지호', grade: '중3', parent_contact: '' },
      { id: '5', name: '  ', grade: '', parent_contact: '' },
    ];
    const r = M.moveList(picked, [{ name: '이서연' }, { name: 'X' }]);
    assert.deepEqual(r.list, [
      { name: '김민준', grade: '중2', contact: '010-1111-2222' },
      { name: '박지호', grade: '중2', contact: '' },
    ]);
    assert.equal(r.skipped, 2);
    assert.deepEqual(M.moveList([], []), { list: [], skipped: 0 });
    assert.equal(M.moveList(picked.slice(0, 1), null).list.length, 1, '빈 반이어도 돼요');
  });
}

// 반별 현황 글 12-20
{
  const B = await import('../public/js/domain/academy-book.js');
  await test('반별 현황 글: 반마다 한 줄, 채점 전 반도 빠지지 않아요', () => {
    const t = B.summaryText([
      { name: '중2 A반', s: { students: 20, last: { date: '2026-12-18', title: '단원평가', avg: 72 }, change: 3, seen: 18, drops: ['가', '나'], missedLast: 2, pending: 1 } },
      { name: '중3 B반', s: { students: 5, last: null } },
    ], '2026-12-20');
    const L = t.split('\n');
    assert.equal(L.length, 3);
    assert.equal(L[1], '중2 A반: 최근 12-18 단원평가 평균 72점 (▲3) · 채점 18/20명 · 떨어진 학생 2명 · 기록 없음 2명 · 새 시험 1개 채점 전');
    assert.equal(L[2], '중3 B반: 채점한 시험 없음 · 학생 5명');
  });
}

// 정답·배점 입력 12-20
{
  const D2 = await import('../public/js/domain/academy.js');
  await test('정답 ①②③, 배점 탭·띄어쓰기 구분', () => {
    assert.deepEqual(D2.parseAns('①③②', 3), [1, 3, 2]);
    assert.deepEqual(D2.parseAns('1\t3\t2', 3), [1, 3, 2]);
    assert.deepEqual(D2.parsePoints('3\t3\t4', 3).points, [3, 3, 4]);
    assert.deepEqual(D2.parsePoints('3 3 4', 3).points, [3, 3, 4]);
    assert.deepEqual(D2.parsePoints('2, 3, 5', 3).points, [2, 3, 5]);
    assert.equal(D2.parsePoints('a,b,c', 3).ok, false);
  });
}

// 반 공지 글 12-20
{
  const D3 = await import('../public/js/domain/academy.js');
  await test('반 공지 글: 이름 없이 평균과 많이 틀린 문항만', () => {
    const x = { title: '단원평가', n: 4, answers: [1, 2, 0, 4] };
    const t = D3.classNotice(x, { got: [{}, {}, {}], avg: 62.5, max: 100, rate: [90, 30, 0, 55] });
    assert.ok(t.includes('[단원평가] 결과 안내') && t.includes('채점한 학생 3명 · 반 평균 62.5점'));
    assert.ok(!D3.classNotice(x, { got: [{}, {}], avg: 70, max: 100, rate: [90, 30, 0, 55] }).includes('평균'), '2명이면 평균 빼요');
    assert.ok(t.includes('많이 틀린 문항: 2번, 4번'), t);
    assert.ok(!t.includes('3번'), '정답 없는 문항은 빼요');
  });
}

// 시험 결과 학부모 문자 12-20
{
  const M = await import('../public/js/domain/academy-sms.js');
  await test('시험 결과 문자: 점수·반 평균·틀린 문항, 연락처 정리, 채점한 학생만', () => {
    const x = { title: '단원평가' }, st = [{ id: 'a', name: '김민준', parent_contact: '1012345678' }, { id: 'b', name: '이서연', parent_contact: '' }, { id: 'c', name: '박지훈' }];
    const byR = { a: { score: 85, max: 100, wrong: [3, 7] }, b: { score: 100, max: 100, wrong: [] } };
    const S = { got: [{}, {}, {}], avg: 72 };
    const rows = M.examSmsRows(x, st, byR, S, { org: '바른학원' });
    assert.equal(rows.length, 3);
    assert.equal(rows[1][1], '010-1234-5678');
    assert.ok(rows[1][2].startsWith('[바른학원] 김민준 학생 단원평가 결과입니다.') && rows[1][2].includes('점수 85점 / 100점 (반 평균 72점)') && rows[1][2].includes('틀린 문항: 3, 7번'));
    assert.ok(rows[2][2].includes('모두 맞혔습니다') && rows[2][3].includes('연락처 없음'));
    assert.ok(!M.examSmsText(x, st[0], byR.a, { got: [{}], avg: 85 }).includes('반 평균'), '응시 적으면 평균 빼요');
  });
}

// 동시 요청 제한 12-20
{
  const P = await import('../public/js/core/pool.js');
  await test('mapLimit: 한 번에 limit개까지만, 결과는 입력 순서대로', async () => {
    let now = 0, peak = 0;
    const out = await P.mapLimit([5, 1, 4, 2, 3, 1, 2], 3, async (v, i) => {
      now++; peak = Math.max(peak, now);
      await new Promise(r => setTimeout(r, v * 3));
      now--;
      return `${i}:${v}`;
    });
    assert.deepEqual(out, ['0:5', '1:1', '2:4', '3:2', '4:3', '5:1', '6:2']);
    assert.equal(peak, 3);
    assert.deepEqual(await P.mapLimit([], 4, async () => 1), []);
    assert.deepEqual(await P.mapLimit([1, 2], 0, async v => v * 2), [2, 4], 'limit 0이어도 1개씩 돌아요');
  });
}

// 정답 미리보기 12-20
{
  console.log('domain/academy-key.js');
  const K = await import('../public/js/domain/academy-key.js');
  const D3 = await import('../public/js/domain/academy.js');
  await test('keyGroups: 5문항씩, 빈칸은 _', () => {
    assert.equal(K.keyGroups([1, 3, 2, 4, 5, 2, 0, 4]), '1-5: 1 3 2 4 5 · 6-8: 2 _ 4');
    assert.equal(K.keyGroups([1, 2, 3, 4, 5, 1]), '1-5: 1 2 3 4 5 · 6: 1');
    assert.equal(K.keyGroups([]), '');
  });
  await test('keyCheck: 넘친 개수·보기보다 큰 숫자·빈칸', () => {
    const c = K.keyCheck('1 2 6 0 3 4 1', 5, 5);
    assert.deepEqual(c.a, [1, 2, 0, 0, 3]);
    assert.deepEqual(c.over, [3]); assert.deepEqual(c.blank, [4]);
    assert.equal(c.extra, 2); assert.equal(c.missing, 0); assert.equal(c.typed, 5);
    const w = K.keyWarnings(c, 5);
    assert.ok(w.some(t => t.includes('2개 더')), w.join('|'));
    assert.ok(w.some(t => t.startsWith('3번') && t.includes('5개')), w.join('|'));
    assert.ok(w.some(t => t.includes('빈칸 1문항') && t.includes('4번')), w.join('|'));
  });
  await test('keyCheck: 4지선다에서 5는 빈칸, ①②도 숫자로', () => {
    const c = K.keyCheck('①②5④', 6, 4);
    assert.deepEqual(c.a, [1, 2, 0, 4, 0, 0]); assert.deepEqual(c.over, [3]); assert.equal(c.missing, 2);
    assert.deepEqual(c.a, D3.fullAns('①②5④', 6, 4)); // 저장 규칙과 같아요
  });
  await test('keyWarnings: 문제 없으면 빈 배열, 아무것도 안 쳤으면 경고 없음', () => {
    assert.deepEqual(K.keyWarnings(K.keyCheck('12345', 5, 5), 5), []);
    assert.deepEqual(K.keyWarnings(K.keyCheck('', 20, 5), 5), []);
    assert.equal(K.keyCheck('12', 0, 5).extra, 2);
  });
}

// 학생이 앱을 열 때 학원용 모듈까지 받지 않아야 해요. main.js에서 바로(static) import로 이어지는 파일을 모두 따라가 봐요
{
  console.log('첫 화면에서 받는 모듈');
  const { existsSync, readFileSync } = await import('node:fs');
  const js = new URL('../public/js/', import.meta.url), seen = new Set(), walk = url => {
    if (seen.has(url.href)) return; seen.add(url.href);
    for (const m of readFileSync(url, 'utf8').matchAll(/^\s*(?:(?:import|export)\b[^'"\n;]*?from|import)\s*['"](\.[^'"]+\.js)['"]/gm)) walk(new URL(m[1], url));
  };
  walk(new URL('main.js', js));
  await test('학생 화면은 학원용 모듈을 가져다 쓰지 않음', () => {
    assert.ok(seen.size > 50, `${seen.size}개만 찾음`);
    assert.deepEqual([...seen].filter(u => /\/academy/.test(u)).map(u => u.slice(js.href.length)), []);
  });
  await test('학원 화면은 열 때 받고, 받을 파일이 실제로 있음', () => {
    const lazy = [...readFileSync(new URL('main.js', js), 'utf8').matchAll(/(\w+): lazy\(.*?import\('(\.[^']+)'\)/g)].map(m => [m[1], m[2]]);
    assert.deepEqual(lazy.map(x => x[0]).sort(), ['academy', 'acdemo']);
    for (const [, f] of lazy) assert.ok(existsSync(new URL(f, js)), f);
  });
}

console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped`);
if (fail) { console.log('failed: ' + fails.join('; ')); process.exit(1); }
