// 2차 레인 17: 학원 맞춤 재시험 요청 순서, 학부모 리포트 문자 길이 안내 (브라우저 없이, 가짜 DOM으로)
// 실행: suneung-siljeon/ 에서 `node scripts/test-r2-17.mjs`
import assert from 'node:assert/strict';

const noop = () => {};
const fakeEl = (o = {}) => ({ innerHTML: '', textContent: '', value: '', isConnected: true, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, style: {}, dataset: {},
  setAttribute: noop, removeAttribute: noop, appendChild: noop, append: noop, remove: noop, addEventListener: noop, scrollIntoView: noop, select: noop,
  querySelector: () => null, querySelectorAll: () => [], ...o });
const els = {}, many = {};
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
globalThis.document = { querySelector: s => els[s] || (s === '#tabs' ? fakeEl() : null), querySelectorAll: s => many[s] || [], getElementById: id => els['#' + id] || null, createElement: () => fakeEl(), addEventListener: noop, body: fakeEl(), documentElement: fakeEl(), head: fakeEl(), visibilityState: 'visible' };
els['#app'] = fakeEl();
globalThis.window = globalThis;
globalThis.location = { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' };
globalThis.addEventListener = noop; globalThis.removeEventListener = noop;
globalThis.matchMedia = () => ({ matches: false, addEventListener: noop });
globalThis.MK_THINK_MS = 0;

// 모의 DOM은 수업 자료 전송에 동의한 뒤를 검사합니다. 실제 동의창의 거절·확인은 브라우저 검사에서 다룹니다.
const { aiNotice } = await import('../public/js/services/ai-notice.js');
aiNotice.confirm = async (kind,_,signal) => !signal?.aborted && kind==='retest';
const T = await import('../public/js/views/academy-types.js');
const P = await import('../public/js/views/academy-parent.js');
let pass = 0;
const ok = (name, fn) => Promise.resolve().then(fn).then(() => { pass++; console.log(`  ok   ${name}`); });

// 1) 아무 일 없이 끝난 재시험 클릭이 앞서 누른 학생의 재시험 결과를 버리지 않아요
await ok('빈 클릭이 앞 재시험 결과를 버리지 않음', async () => {
  const x = { id: 'e1', n: 2, subject: '수학', title: '단원평가', answers: [1, 2], tags: ['함수', '함수'] };
  const st = [{ id: 'a', name: '가' }];
  const byR = { a: { answers: [3, 3], score: 0 } };
  const host = fakeEl(), bA = fakeEl({ dataset: { rt: 'a' } }), bZ = fakeEl({ dataset: { rt: 'zz' } });
  els['#acrt'] = host; els['#acrtp'] = fakeEl(); els['#acrtnew'] = fakeEl(); els['#acrtprint'] = fakeEl();
  many['[data-rt]'] = [bA, bZ];
  let release;
  globalThis.fetch = () => new Promise(r => { release = () => r({ ok: true, status: 200, json: async () => ({ text: '1. 새 문항\n---\n정답 1' }) }); });
  T.wireType({ org: { name: '학원' }, cls: { name: '1반', grade: '' } }, x, st, byR, noop);
  const pA = bA.onclick();
  for (let i=0;i<50&&!release;i++) await new Promise(r => setTimeout(r, 2));
  assert.equal(typeof release,'function','첫 학생 요청이 실제 전송 대기에 들어갔습니다.');
  await bZ.onclick(); // 명단에 없는 학생 버튼: 요청 없이 끝나요
  release(); await pA;
  assert.match(host.innerHTML, /가 맞춤 재시험/);
  assert.match(host.innerHTML, /새 문항/); assert.ok(!host.innerHTML.includes('확인 필요'));
});
// 1-2) 검산을 못 한 재시험은 문항보다 먼저 눈에 띄게 알리고, 그 줄은 학생 종이에 인쇄하지 않아요(css/academy.css)
await ok('검산 못 한 재시험 안내가 문항 위에 나옴', async () => {
  const x = { id: 'e2', n: 2, subject: '영어', title: '단원평가', answers: [1, 2], tags: ['관계사', '관계사'] }, host = els['#acrt'] = fakeEl(), b = fakeEl({ dataset: { rt: 'a' } });
  many['[data-rt]'] = [b]; globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ text: '1. I met a girl _____ sings.\n---\n1번 정답 ①', check: 'unchecked' }) });
  T.wireType({ org: { name: '학원' }, cls: { name: '1반', grade: '' } }, x, [{ id: 'a', name: '가' }], { a: { answers: [3, 3], score: 0 } }, noop); await b.onclick();
  const h = host.innerHTML; assert.match(h, /I met a girl _____ sings/); assert.ok(h.indexOf('acrtcheck') > 0 && h.indexOf('확인 필요') < h.indexOf('acrtq')); assert.match(await import('node:fs').then(f => f.readFileSync(new URL('../public/css/academy.css', import.meta.url), 'utf8')), /@media print\{[^}]*\.acrtcheck/);
});

// 2) 학부모 리포트: 문자 글 길이 안내, 유형 막대 취약 표시
await ok('문자 길이 안내와 취약 유형 표시', () => {
  const s = { id: 's1', name: '가' };
  const exams = [{ id: 'e1', n: 2, answers: [1, 2], tags: ['A', 'B'], exam_date: '2026-12-01', title: 'T1' }];
  const results = { e1: { s1: { roster_id: 's1', answers: [1, 3], score: 5, max: 10 } } };
  const note = fakeEl(), msg = fakeEl(), by = fakeEl(), out = fakeEl();
  Object.assign(els, { '#acnote': note, '#acmsg': msg, '#acmsgb': by, '#acnoteout': out, '#acback': fakeEl(), '#acprp': fakeEl(), '#accopy': fakeEl() });
  let fill = null; note.addEventListener = (ev, fn) => { fill = fn; };
  P.parentOne({ org: { name: '학원' }, cls: { name: '1반' }, teacher: '김' }, s, { exams, results }, noop, [s]);
  const h = els['#app'].innerHTML;
  assert.match(h, /class="actype low"><span>B /);
  assert.match(h, /class="actype "><span>A /);
  assert.match(by.textContent, /^장문 문자 [\d,]+byte$/);
  note.value = '가'.repeat(1100); fill();
  assert.match(by.textContent, /^[\d,]+byte · 장문 문자 한도\(2,000byte\)를 초과했습니다/);
  assert.equal(out.textContent, '가'.repeat(1100));
});

console.log(`\n${pass}개 통과`);
process.exit(0);
