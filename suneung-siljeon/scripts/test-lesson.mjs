// 학원 "다음 수업 계획"(domain/academy-lesson.js · views/academy-lesson.js) 테스트. 의존성·바깥 요청 없음
// 실행: suneung-siljeon/ 에서 `node scripts/test-lesson.mjs`
import assert from 'node:assert/strict';
const noop = () => {}, fakeEl = () => ({ innerHTML: '', textContent: '', value: '', classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, style: {}, dataset: {}, setAttribute: noop, removeAttribute: noop, append: noop, remove: noop, addEventListener: noop, querySelector: () => fakeEl(), querySelectorAll: () => [] });
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop, key: () => null, length: 0 };
globalThis.document = { querySelector: () => fakeEl(), querySelectorAll: () => [], createElement: fakeEl, addEventListener: noop, body: fakeEl(), documentElement: fakeEl(), head: fakeEl() };
globalThis.window = globalThis; globalThis.location = { hash: '', origin: 'http://x' }; globalThis.addEventListener = noop; globalThis.removeEventListener = noop; globalThis.matchMedia = () => ({ matches: false, addEventListener: noop });
const { EASY, lessonPlan, lessonPayload, lessonText, withMemo } = await import('../public/js/domain/academy-lesson.js');
const { classStats } = await import('../public/js/domain/academy.js');
let pass = 0; const t = (name, fn) => { fn(); pass++; console.log(`  ok   ${name}`); };

// 정답은 모두 1. rates[i]는 그 문항을 맞힌 학생 수(10명 중), wrong[i]는 틀린 학생들이 고른 답
function fixture(rights, { tags = [], wrong = {}, n = 10 } = {}) {
  const x = { id: 'x', title: '가상 <시험>', subject: '수학', n: rights.length, choices: 5, answers: rights.map(() => 1), points: rights.map(() => 1), tags };
  const st = Array.from({ length: n }, (_, k) => ({ id: 's' + k, name: '가상학생' + k }));
  // 앞 번호 학생일수록 잘하게 해서 정답 확인(keyCheck)에 걸리지 않게 해요
  const byR = Object.fromEntries(st.map((s, k) => [s.id, { answers: rights.map((r, i) => (k < r ? 1 : wrong[i] ? wrong[i] : 2 + (k + i) % 4)) }]));
  for (const id in byR) { byR[id].score = byR[id].answers.filter(v => v === 1).length; byR[id].max = rights.length; }
  return { x, S: classStats(x, st, byR) };
}
t('정답률 낮은 문항부터, 같은 유형은 이어서, 80% 이상은 뺌', () => {
  const { x, S } = fixture([9, 2, 6, 4, 10, 7], { tags: ['집합', '함수', '확률', '확률', '집합', '함수'] }), P = lessonPlan(x, S, 100);
  assert.deepEqual(P.items.map(o => o.q), [2, 6, 4, 3]); assert.deepEqual(P.solo.map(o => o.q), [1]); assert.deepEqual(P.home, []); assert.ok(P.items.every(o => o.rate < EASY));
  assert.equal(P.used + P.close, 100); assert.equal(P.items.reduce((a, o) => a + o.min, 0), P.used);
});
t('시간이 모자라면 정답률이 높은 쪽부터 숙제로 넘기고, 마무리 5분은 남김', () => {
  const { x, S } = fixture([1, 2, 3, 4, 5, 6, 7, 3, 2, 1, 4, 5]), P = lessonPlan(x, S, 30);
  assert.ok(P.used <= 25 && P.close >= 5); assert.ok(P.items.length && P.home.length); assert.ok(Math.max(...P.items.map(o => o.rate)) <= Math.min(...P.home.map(o => o.rate)));
  assert.ok(lessonPlan(x, S, 100).items.length > P.items.length);
});
t('같은 오답에 몰린 문항은 까닭부터 확인하고 1분을 더 줌', () => {
  const { x, S } = fixture([4, 4], { wrong: { 0: 3 } }), [a, b] = lessonPlan(x, S, 50).items;
  assert.deepEqual([a.q, a.pick, a.share], [1, 3, 60]); assert.match(a.say, /③번을 고른 이유/); assert.equal(a.min, b.min + 1); assert.equal(b.pick, 0);
});
t('정답이 의심스러운 문항·정답 없는 문항·모두 맞힌 문항은 넣지 않음', () => {
  const { x, S } = fixture([5, 6, 7, 6, 5, 4]); x.answers[5] = 0;
  for (const g of S.got) g.r = { ...g.r, answers: g.r.answers.slice() }; S.got.forEach((g, i) => { g.r.answers[0] = i < 5 ? 2 : 1; }); // 1번은 점수 높은 학생만 틀림
  const P = lessonPlan(x, S, 50); assert.deepEqual(P.check.map(o => o.q), [1]); assert.ok(!P.items.some(o => o.q === 1 || o.q === 6));
  const all = fixture([10, 10]), Q = lessonPlan(all.x, all.S); assert.deepEqual([Q.items, Q.home, Q.solo, Q.check], [[], [], [], []]);
  assert.deepEqual(lessonPlan(x, { got: [], rate: [] }).items, []); assert.deepEqual(lessonPlan(x, { got: S.got.slice(0, 1), rate: S.rate }).check, []);
});
t('AI에 보내는 것에는 학생 이름이 없고 문항 글이 있는 문항만 들어감. 메모는 번호가 맞는 문항에만 붙음', () => {
  const { x, S } = fixture([4, 5, 9], { wrong: { 0: 3 }, tags: ['함수', '', '집합'] }), P = lessonPlan(x, S), p = lessonPayload(P, x, '고1', ['1. 함수 f(x)의 최솟값은?\n① 1' + '가'.repeat(400), '짧은 글']);
  assert.ok(!/가상학생|시험/.test(JSON.stringify(p))); assert.equal(p.items.length, 1); /* 글이 없거나 8자보다 짧은 문항은 보내지 않아요 */ assert.equal(p.items[0].t.length, 260); assert.deepEqual({ ...p.items[0], t: '' }, { q: 1, t: '', rate: 40, type: '함수', min: 6, ans: 1, pick: 3, share: 60 }); assert.deepEqual(lessonPayload(P, x).items, []);
  const M = withMemo(P, { open: '여는 말', items: [{ q: 1, say: '함수의 뜻' }, { q: 77, say: '없음' }, null, { q: 2 }], home: '' }); assert.equal(M.items[0].say, '함수의 뜻'); assert.equal(M.items[1].say, P.items[1].say); assert.equal(P.items[0].say.includes('이유'), true); assert.equal(withMemo(P, null).items.length, P.items.length);
  const s = lessonText(M, x.title); assert.match(s, /^가상 <시험> 다음 수업 계획 \(50분\)\n여는 말\n1\. 1번 함수, 정답률 40%, 6분: 함수의 뜻/); assert.match(s, /마무리와 질문 \d+분/); assert.match(s, /틀린 학생만 개별 확인: 3번/);
});
const { crowdHtml } = await import('../public/js/views/academy-crowd.js');
t('성적표: 오답이 몰린 문항이 없어도 계획 카드가 나오고, 글자는 안전하게 바꿈', () => {
  const { x, S } = fixture([4, 5], { tags: ['<b>함수', ''] }), h = crowdHtml(x, S); assert.ok(h.includes('id="acles"') && h.includes('다음 수업 계획')); assert.ok(h.includes('&lt;b&gt;함수') && !h.includes('<b>함수'));
  assert.equal(crowdHtml({ ...x, answers: [0, 0] }, S).includes('acles'), false); assert.equal((crowdHtml(x, S).match(/id="acles"/g) || []).length, 1);
});
console.log(`LESSON OK (${pass})`);
process.exit(0); // 화면 모듈의 타이머가 남아 있어 끝나면 바로 닫아요
