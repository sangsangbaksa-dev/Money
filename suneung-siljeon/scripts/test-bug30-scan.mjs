// 답안지 사진 채점: 저장 중에 고른 사진, 사진 메모리, 반 전체 연달아 읽기, 다른 시험 답안지, 겹마킹 경계
// 브라우저 없이 가짜 DOM과 합성 답안지로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-bug30-scan.mjs`
import assert from 'node:assert/strict';

const noop = () => {}, els = {}, said = [], mem = {};
const cls = () => { const c = new Set(); return { add: k => c.add(k), remove: k => c.delete(k), toggle: (k, on) => (on ? c.add(k) : c.delete(k)), contains: k => c.has(k) }; };
const fakeEl = (o = {}) => ({ innerHTML: '', textContent: '', value: '', hidden: false, isConnected: true, classList: cls(), style: {}, dataset: {},
  setAttribute: noop, removeAttribute: noop, append: noop, remove: noop, addEventListener: noop, focus: noop, querySelector: () => null, querySelectorAll: () => [], ...o });
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
globalThis.document = { querySelector: s => els[s] || (s === '#tabs' ? fakeEl() : null), querySelectorAll: () => [], getElementById: id => els['#' + id] || null, createElement: () => fakeEl(), addEventListener: noop, body: fakeEl({ append: t => said.push(t.textContent) }), documentElement: fakeEl(), head: fakeEl(), visibilityState: 'visible' };
els['#app'] = fakeEl();
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }) });

const S = await import('../public/js/views/academy-sheet.js'), P = await import('../public/js/views/academy-paste.js');
const { SHEET, layout, codeBits, hash, readSheet } = await import('../public/js/lib/omrsheet.js');
let pass = 0; const test = async (name, f) => { await f(); pass++; console.log('  ok   ' + name); };

// ───── 합성 답안지: 1mm = 6픽셀, 칸 테두리는 인쇄한 빨강 ─────
const PX = 6, M = 10;
function paper(n, k, sid, xid, marks, turn) {
  const { W, H, MK, BW, BH, CS } = SHEET, w = (W + 2 * M) * PX, h = (H + 2 * M) * PX, data = new Uint8ClampedArray(w * h * 4).fill(250), L = layout(n, k), bits = codeBits(sid, xid);
  const put = (x, y, rgb) => { let i = (y * w + x) * 4; if (turn) i = (w * h - 1) * 4 - i; for (let c = 0; c < 3; c++) data[i + c] = rgb[c]; };
  const box = (cx, cy, bw, bh, f) => { for (let y = Math.floor((cy + M - bh / 2) * PX); y < (cy + M + bh / 2) * PX; y++) for (let x = Math.floor((cx + M - bw / 2) * PX); x < (cx + M + bw / 2) * PX; x++) { const c = f((x + .5) / PX - M - cx, (y + .5) / PX - M - cy); if (c) put(x, y, c); } };
  const ink = v => [250 - 225 * v, 250 - 225 * v, 250 - 222 * v].map(Math.round), black = () => [20, 20, 20];
  for (const [x, y] of L.marks) box(x, y, MK, MK, black);
  L.code.forEach(([x, y], i) => bits[i] && box(x, y, CS, CS, black));
  for (const q of L.q) q.b.forEach(([x, y], v) => {
    const got = marks(q.n).find(m => m[0] === v + 1);
    box(x, y, BW, BH, (a, b) => { const d = Math.hypot(a / (BW / 2), b / (BH / 2)); return got && d < .88 ? ink(got[1]) : d <= 1 && d > .86 ? [192, 57, 43] : null; });
  });
  return { width: w, height: h, data };
}
const one = f => q => (f(q) ? [[f(q), 1]] : []);

// ───── 사진 채점 화면 ─────
const st = Array.from({ length: 30 }, (_, i) => ({ id: 'learner-' + i, name: '학생' + i, grade: '' }));
const exam = { id: 'exam-1', org_id: 'o', title: '주간', n: 10, choices: 5, answers: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5], points: [] };
const ans = (s, q) => (s * 3 + q) % 5 + 1, shot = (s, x = exam) => paper(x.n, x.choices, st[s].id, x.id, one(q => ans(s, q)));
function screen(io, onDone = noop) {
  let html = '', save = null, i = 0; const queue = [], canvases = [];
  const inp = els['#acscanf'] = fakeEl({ files: [], disabled: false, closest: () => fakeEl() }), out = els['#acscanl'] = fakeEl({ querySelector: s => (s === 'p' ? fakeEl() : null) });
  Object.defineProperty(out, 'innerHTML', { get: () => html, set: v => { html = v; } });
  const btn = els['#acscansave'] = fakeEl({ addEventListener: (_, f) => { save = () => f({ currentTarget: btn }); } });
  globalThis.createImageBitmap = async () => ({ width: 1260, height: 1722 });
  document.createElement = t => { const c = fakeEl({ width: 0, height: 0, getContext: () => ({ drawImage: noop, createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: noop, getImageData: () => queue[i++] }), toBlob: f => f(null) }); if (t === 'canvas') canvases.push(c); return c; };
  P.keepDraft(exam.id, { scan: [] });
  S.wireScan({}, exam, st, {}, onDone, { io });
  // 진짜 파일 칸처럼 꺼져 있으면 사진을 고를 수 없어요
  const pick = async shots => { if (inp.disabled) return false; queue.push(...shots); inp.files = shots.map((_, k) => ({ name: `${i + k}.jpg` })); await inp.onchange(); return true; };
  return { pick, save: () => save(), html: () => html, inp, canvases };
}
const tick = () => new Promise(ok => setTimeout(ok, 0));

await test('저장하는 동안 고른 사진이 저장이 끝나며 사라지지 않음', async () => {
  let go; const wait = new Promise(ok => { go = ok; }), sent = []; let closed = 0;
  const v = screen({ saveResult: async r => { sent.push(r.roster_id); await wait; return r; } }, () => { closed++; });
  await v.pick([shot(0)]); const saving = v.save(); await tick(); assert.deepEqual(sent, ['learner-0'], '저장 요청이 나가 있어야 함');
  const took = await v.pick([shot(1)]); go(); await saving;
  assert.equal(closed, 1); assert.ok(!took || P.draftOf(exam.id).scan.length === 1, '읽은 답안지 1장이 저장도 보관도 되지 않고 사라졌습니다');
  assert.equal(v.inp.disabled, false, '저장이 끝나면 다시 고를 수 있어야 함');
});
await test('저장에 실패해도 사진을 다시 고를 수 있음', async () => {
  const v = screen({ saveResult: async () => { throw new Error('Failed to fetch'); } });
  await v.pick([shot(0)]); await v.save(); assert.equal(v.inp.disabled, false); assert.equal(await v.pick([shot(1)]), true); assert.equal(P.draftCount(exam.id), 2);
});
await test('반 30명을 연달아 읽어도 답이 섞이지 않고, 사진 크기 캔버스를 붙잡고 있지 않음', async () => {
  const got = {}, v = screen({ saveResult: async r => { got[r.roster_id] = r.answers.join(''); return r; } });
  await v.pick(st.map((_, s) => shot(s))); await v.save();
  for (const [s, p] of st.entries()) assert.equal(got[p.id], Array.from({ length: 10 }, (_, q) => ans(s, q + 1)).join(''), p.name);
  const held = v.canvases.filter(c => c.width * c.height > 1e6); assert.equal(held.length, 0, `사진 크기 캔버스 ${held.length}개가 남아 있습니다`);
});
await test('같은 학생을 두 번 찍으면 두 줄 모두 알림', async () => {
  const v = screen({ saveResult: async r => r }); await v.pick([shot(3), shot(3)]);
  assert.equal((v.html().match(/같은 학생의 답안지가 두 장입니다/g) || []).length, 2);
});

// ───── 읽기 ─────
const known = (s, x) => s === hash('learner-1', 16) && x === hash('exam-1', 4);
await test('보기 옆에 옅게 남은 자국은 답을 고르지 않고 확인하게 함', () => {
  const r = readSheet(paper(20, 5, 'learner-1', 'exam-1', q => (q === 4 ? [[2, 1], [5, .3]] : q === 9 ? [1, 2, 3, 4, 5].map(k => [k, 1]) : q === 12 ? [[1, .08], [3, 1]] : [[q % 5 + 1, 1]])), 20, 5, known);
  assert.equal(r.answers[3], 0); assert.equal(r.answers[8], 0); assert.equal(r.answers[11], 3);
  assert.deepEqual(r.flags, [{ q: 4, why: '두 개 이상' }, { q: 9, why: '두 개 이상' }]);
});
await test('뒤집힌 답안지: 문항 수가 많거나 백지여도 번호와 답이 같음', () => {
  for (const [n, k] of [[100, 5], [100, 4], [76, 5], [50, 4], [1, 5]]) for (const empty of [false, true]) {
    const f = q => (empty ? 0 : (q * 7) % k + 1), r = readSheet(paper(n, k, 'learner-1', 'exam-1', one(f), true), n, k, known);
    assert.ok(known(r.sid, r.xid), `${n}문항 번호`); assert.deepEqual(r.answers, Array.from({ length: n }, (_, i) => f(i + 1))); assert.deepEqual(r.flags, []);
  }
});
await test('칸 자리가 다른 시험의 답안지는 채점하지 않고, 시험을 확인하라고 알림', () => {
  for (const [from, to] of [[25, 45], [45, 80], [30, 100], [100, 60]]) assert.throws(() => readSheet(paper(from, 5, 'learner-1', 'exam-2', one(q => q % 5 + 1)), to, 5, known), /이 시험의 답안지/, `${from}문항 종이를 ${to}문항으로`);
});
console.log(`BUG30 SCAN OK (${pass})`);
process.exit(0);
