// 레인 17: 학원 유형 분석 화면 확인 (브라우저 없이, 가짜 DOM으로). 실행: suneung-siljeon/ 에서 `node scripts/test-lane-17.mjs`
import assert from 'node:assert/strict';

const noop = () => {};
const fakeEl = () => ({ innerHTML: '', textContent: '', value: '', classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, style: {}, dataset: {},
  setAttribute: noop, removeAttribute: noop, appendChild: noop, append: noop, remove: noop, addEventListener: noop, querySelector: () => fakeEl(), querySelectorAll: () => [],
  getContext: () => ({ fillRect: noop, drawImage: noop }), toDataURL: () => 'data:image/jpeg;base64,AAAA' });
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
globalThis.document = { querySelector: () => fakeEl(), querySelectorAll: () => [], getElementById: () => fakeEl(), createElement: fakeEl, addEventListener: noop, body: fakeEl(), documentElement: fakeEl(), head: fakeEl(), visibilityState: 'visible' };
globalThis.window = globalThis;
globalThis.location = { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' };
globalThis.addEventListener = noop; globalThis.removeEventListener = noop;
globalThis.matchMedia = () => ({ matches: false, addEventListener: noop });
globalThis.MK_THINK_MS = 0;
globalThis.createImageBitmap = async () => ({ width: 100, height: 100 });

// 모의 DOM은 수업 자료 전송에 동의한 뒤를 검사합니다. 실제 동의창의 거절·확인은 브라우저 검사에서 다룹니다.
const { aiNotice } = await import('../public/js/services/ai-notice.js');
aiNotice.confirm = async (kind,_,signal) => !signal?.aborted && kind==='qtag';
const T = await import('../public/js/views/academy-types.js');
let pass = 0;
const ok = (name, fn) => Promise.resolve().then(fn).then(() => { pass++; console.log(`  ok   ${name}`); });

// 1) 사진으로 유형 지정: AI를 기다리는 동안 선생님이 고친 유형 칸을 덮어쓰지 않아요
await ok('AI 대기 중 고친 유형 칸 유지', async () => {
  let onChange = null;
  const input = { addEventListener: (ev, fn) => { onChange = fn; } }, msg = { textContent: '' };
  const form = { isConnected: true, elements: { s: { value: '수학' }, tg: { value: '' } }, querySelector: s => (s === '#actagpdf' ? input : s === '#actagmsg' ? msg : null) };
  globalThis.fetch = async () => {
    form.elements.tg.value = '도형: 1'; // 기다리는 동안 1번 유형을 직접 입력
    return { ok: true, status: 200, json: async () => ({ text: '1|이차함수|첫 문항\n2|확률|둘째 문항' }) };
  };
  let texts = null;
  T.wireTagField(form, {}, () => 3, t => { texts = t; });
  await onChange({ target: { files: [{ type: 'image/png' }], value: 'x' } });
  assert.equal(form.elements.tg.value, '도형: 1\n확률: 2');
  assert.match(msg.textContent, /^2\/3문항/);
  assert.deepEqual(texts.slice(0, 2), ['첫 문항', '둘째 문항']);
});

// 2) (과목을 바꿔 AI 저장 답을 피해요) 기다리는 동안 문항 수를 줄이면 넘친 문항 유형은 넣지 않아요
await ok('AI 대기 중 줄인 문항 수 반영', async () => {
  let onChange = null, nq = 3;
  const input = { addEventListener: (ev, fn) => { onChange = fn; } }, msg = { textContent: '' };
  const form = { isConnected: true, elements: { s: { value: '과학' }, tg: { value: '' } }, querySelector: s => (s === '#actagpdf' ? input : s === '#actagmsg' ? msg : null) };
  globalThis.fetch = async () => { nq = 1; return { ok: true, status: 200, json: async () => ({ text: '1|함수A|a\n3|함수C|c' }) }; };
  T.wireTagField(form, {}, () => nq, noop);
  await onChange({ target: { files: [{ type: 'image/png' }], value: 'x' } });
  assert.equal(form.elements.tg.value, '함수A: 1');
  assert.match(msg.textContent, /^1\/1문항/);
});

// 3) 점수가 없는 결과는 0점이 아니라 "-"로 보여요
await ok('점수 없는 학생 0점으로 표시하지 않음', () => {
  const x = { id: 'e1', n: 2, answers: [1, 2], tags: ['함수', '함수'] };
  const st = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }, { id: 'c', name: '다' }];
  const byR = { a: { answers: [1, 2], score: '85.25' }, b: { answers: [3, 3] } };
  const h = T.typeHtml(x, st, byR);
  assert.match(h, /<td>가<\/td><td>85\.3<\/td>/);
  assert.match(h, /<td>나<\/td><td>-<\/td>/);
  assert.match(h, /채점 기록이 없는 학생 1명/);
});

// 4) 유형·정답·채점이 비었을 때 안내 카드
await ok('빈 유형·정답 없음·채점 없음 안내', () => {
  assert.match(T.typeHtml({ id: 'e', n: 3, answers: [1, 1, 1], tags: [] }, [], {}), /아직 문항 유형이 없습니다/);
  assert.match(T.typeHtml({ id: 'e', n: 2, answers: [0, 0], tags: ['A', 'A'] }, [], {}), /정답이 아직 없습니다/);
  assert.match(T.typeHtml({ id: 'e', n: 2, answers: [1, 1], tags: ['A', 'A'] }, [{ id: 'a', name: '가' }], {}), /채점한 학생이 없습니다/);
});

console.log(`\n${pass}개 통과`);
process.exit(0);
