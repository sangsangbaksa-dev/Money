// 정답 붙여넣기의 흔한 모양, 2027까지 수학 기본 배점, 옛 저장본 되살리기, 시험 중 사이트 자료가 지워졌을 때의 답안 보존
// 브라우저 없이 봅니다. 실행: suneung-siljeon/ 에서 `node scripts/test-bug30-r2-exam.mjs`
import assert from 'node:assert/strict';

const mem = {}, listeners = {}; let now = Date.parse('2026-12-30T09:00:00+09:00');
Date.now = () => now;
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, key: () => null, length: 0 };
globalThis.addEventListener = (n, f) => { (listeners[n] ||= []).push(f); };
const fire = (n, e) => (listeners[n] || []).forEach(f => f(e));
const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, append() {}, remove() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.document = Object.assign(new EventTarget(), { querySelector: () => el(), querySelectorAll: () => [], getElementById: () => null, createElement: el, createElementNS: el, body: el(), head: el(), documentElement: el(), activeElement: null });
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, history: { replaceState() {}, pushState() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame() {} });
const { CONFIG } = await import('../public/js/config.js'); CONFIG.SUPABASE_URL = CONFIG.SUPABASE_ANON_KEY = '';
const { parseKey } = await import('../public/js/domain/answer-key.js'), { subjectSpec, currentPts } = await import('../public/js/domain/data.js');
const { S } = await import('../public/js/core/state.js'), D = await import('../public/js/exam/draft.js'), { restoreRun } = await import('../public/js/exam/resume.js');
let pass = 0; const test = (name, f) => { f(); pass++; console.log('  ok   ' + name); };

const C = '①②③④⑤', group = (a, n) => a.reduce((o, x, i) => (i % n ? o.at(-1).push(x) : o.push([x]), o), []);
const make = (q, short = []) => Array.from({ length: q }, (_, i) => { const n = i + 1, s = short.includes(n), d = String(s ? 7 + i * 13 % 200 : 1 + (i * 7 + i % 3) % 5); return { n, d, c: s ? d : C[d - 1] }; });
const same = (text, a, spec, name) => { const r = parseKey(text, spec); assert.equal(r.why, undefined, name + ': ' + r.why); assert.equal(r.extra, 0, name); for (const x of a) assert.equal(r.key[x.n], x.d === '-' ? '' : x.d, `${name} ${x.n}번`); };
const SHORT = [16, 17, 18, 19, 20, 21, 22, 29, 30], EXAMS = [{ q: 45, max: 100 }, { q: 30, max: 100, short: SHORT }, { q: 20, max: 50 }, { q: 25, max: 50 }];
const SHAPES = {
  '1. ① 2. ③': (a, g) => a.map(x => `${x.n}. ${g(x)}`).join(' '), '1번 ③, 2번 ①': (a, g) => a.map(x => `${x.n}번 ${g(x)}`).join(', '), '1-3, 2-5': (a, g) => a.map(x => `${x.n}-${g(x)}`).join(', '),
  '3 1 4 5 2 | 2 3': (a, g) => group(a, 5).map(r => r.map(g).join(' ')).join(' | '), '다섯 개씩 한 줄': (a, g) => group(a, 5).map(r => r.map(g).join(' ')).join('\n'), '한 줄에 하나': (a, g) => a.map(g).join('\r\n') + '\r\n',
  '엑셀 두 열': (a, g) => '번호\t정답\r\n' + a.map(x => `${x.n}\t${g(x)}`).join('\r\n'), '엑셀 가로 표': (a, g) => `번호\t${a.map(x => x.n).join('\t')}\n정답\t${a.map(g).join('\t')}`, '엑셀 답 한 행': (a, g) => a.map(g).join('\t'),
  '홀수형 제목': (a, g) => '2027학년도 6월 모의평가 국어영역\n홀수형\n' + a.map(x => `${x.n} ${g(x)}`).join('\n'), '짝수형 한 줄': (a, g) => '짝수형 정답\n' + a.map(g).join(' '), '1~5 범위': (a, g) => group(a, 5).map(r => `${r[0].n}~${r.at(-1).n}번: ${r.map(g).join(' ')}`).join('\n'),
};
test('흔히 붙여 넣는 정답 모양은 과목마다 그대로 읽힘', () => {
  for (const spec of EXAMS) for (const [name, f] of Object.entries(SHAPES)) for (const g of [x => x.c, x => x.d]) { const a = make(spec.q, spec.short); same(f(a, g), a, spec, `${name} ${spec.q}문항`); }
});
test('답 다섯 개를 적은 줄이 "1-454"여도 제목으로 보고 지우지 않음', () => {
  const a = make(45); a[36].d = '-'; a[35].d = '1';
  same(group(a, 5).map(r => r.map(x => x.d).join('')).join('\n'), a, { q: 45, max: 100 }, '묶음 줄');
  const b = make(45); same('1-45번 정답\n' + b.map(x => x.d).join(' '), b, { q: 45, max: 100 }, '제목 줄');
});
test('열 개씩 두세 묶음을 줄표·점으로 나눈 답은 밀리지 않음', () => {
  for (const q of [20, 25]) for (const j of ['-', '.', '·']) { const a = make(q); same(group(a, 10).map(r => r.map(x => x.d).join('')).join(j), a, { q, max: 50 }, `${q}문항 ${j}`); }
  // 문항 수가 모자라면 줄표는 지금처럼 비운 문항이에요
  assert.equal(parseKey('13524-1352', { q: 10 }).key[6], '');
  assert.equal(parseKey('- 1 3 5 2 4', { q: 5 }).extra, 1); // 앞뒤에 홀로 있는 줄표는 묶음을 나눈 기호가 아니에요
});
test('수학 단답형 자리에 줄표로 붙은 숫자는 비우고 넘어가지 않고 다시 적도록 안내함', () => {
  const r = parseKey('4455255452-33225 1 36 68 102 95-1 98 524251 8 933', { q: 30, short: SHORT, max: 100 });
  assert.match(r.why, /하나씩 띄어서/); assert.deepEqual(r.key, {});
  assert.equal(parseKey('13524 13524 13524 12 - 24 7 8 9 10 13524 1 11 12', { q: 30, short: SHORT, max: 100 }).key[17], '');
});
test('2027까지 수학 기본 배점은 합 100점, 선택과목 23~30번은 2·3·3·3·3·4·4·4', () => {
  const p = subjectSpec('y27', 'math').defaultPts, all = Array.from({ length: 30 }, (_, i) => p(i + 1));
  assert.equal(all.reduce((a, b) => a + b), 100); assert.deepEqual(all.slice(22), [2, 3, 3, 3, 3, 4, 4, 4]);
});
test('지난번 정답에 손대지 않은 옛 기본 배점이 있으면 지금 기본 배점으로, 직접 넣은 배점은 그대로 읽음', () => {
  const y27 = subjectSpec('y27', 'math'), y28 = subjectSpec('y28', 'math'), all = Array.from({ length: 30 }, (_, i) => i + 1), old = Object.fromEntries(all.map(n => [n, String({ 24: 2, 27: 4 }[n] ?? y27.defaultPts(n))]));
  assert.ok(all.every(n => +currentPts(y27, old)[n] === y27.defaultPts(n)));
  const own = { ...old, 9: '3', 3: '4' }, now28 = Object.fromEntries(all.map(n => [n, y28.defaultPts(n)]));
  assert.equal(currentPts(y27, own), own); assert.equal(currentPts(y28, now28), now28); assert.equal(currentPts(y27, undefined), undefined);
});

const run = (over = {}) => { const spec = subjectSpec('y27', 'kor'); const q = (key, id) => ({ key, title: '국어', recordId: id, spec, marks: { 1: [3], 2: [5] }, t0: now - 60000, used: 0 });
  return { mode: 'suneung', cfg: { sys: 'y27', scope: 'day', omr: 'digital' }, queue: [q('kor', 'a'), q('kor', 'b')], i: 1, done: [], ...over }; };
const begin = () => { for (const k in mem) delete mem[k]; D.startOwner(); S.run = run(); S.run.done = [S.run.queue[0]]; D.saveRun(true); };
test('옛 저장본(done에 답안 전체·done 없음)과 줄인 저장본(done에 ID만)이 같은 답안으로 되살아남', () => {
  begin(); const old = JSON.parse(mem['md.examRun']);
  for (const done of [old.run.done, [{ recordId: 'a' }], undefined]) {
    const x = structuredClone(old); x.run.done = done; mem['md.examRun'] = JSON.stringify(x);
    const r = restoreRun(D.readDraft()); assert.equal(r.done.length, 1); assert.deepEqual(r.done[0].marks, { 1: [3], 2: [5] }); assert.equal(r.done[0], r.queue[0]);
  }
});
test('시험 중 사이트 자료가 지워지면 화면의 답안을 다시 저장하고 제출할 수 있음', () => {
  begin(); S.run.queue[1].marks[3] = [4]; delete mem['md.examRun'];
  now += 2000; assert.equal(D.saveRun(true), false, '다른 탭의 로그아웃일 수 있어 바로 되살리지 않음');
  now += 5000; assert.equal(D.saveRun(true), true); assert.deepEqual(JSON.parse(mem['md.examRun']).run.queue[1].marks[3], [4]); assert.equal(D.isCurrent(), true);
  begin(); delete mem['md.examRun']; fire('storage', { key: null, newValue: null }); assert.equal(D.isCurrent(), true); assert.equal(D.saveRun(true), true);
});
test('다른 탭의 로그아웃·새 시험·종료 뒤에는 이 탭의 답안을 다시 쓰지 않음', () => {
  for (const key of ['md.owner', 'md.examRun']) { begin(); delete mem['md.examRun']; fire('storage', { key, newValue: null }); now += 60000; assert.equal(D.saveRun(true), false); now += 60000; assert.equal(D.isCurrent(), false); assert.equal(mem['md.examRun'], undefined); }
  begin(); delete mem['md.examRun']; fire('pageshow', { persisted: true }); D.saveRun(true); now += 60000; assert.equal(D.saveRun(true), false);
  for (const v of ['null', '{"at":1,"run":{}}']) { begin(); mem['md.examRun'] = v; now += 60000; assert.equal(D.saveRun(true), false); now += 60000; assert.equal(D.isCurrent(), false); assert.equal(mem['md.examRun'], v); }
});
console.log(`test-bug30-r2-exam ${pass}개 통과`); process.exit(0);
