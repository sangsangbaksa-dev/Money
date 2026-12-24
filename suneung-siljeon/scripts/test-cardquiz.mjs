// 암기 카드 빠른 퀴즈 테스트: node suneung-siljeon/scripts/test-cardquiz.mjs
import assert from 'node:assert/strict';
import { addRound, makeQuiz, plusDays, quizCard, quizLog, quizStreak, spaceCard } from '../public/js/domain/cardquiz.js';
const t = (n, f) => { f(); console.log('  ok  ', n); };
const T = '2026-12-31';
const rng = s => () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const mk = (i, x = {}) => ({ id: 'c' + i, deck: '', front: 'word' + i, back: '뜻' + i, due: T, ivl: 0, ease: 2.5, reps: 0, lapses: 0, ...x });
const many = Array.from({ length: 30 }, (_, i) => mk(i));

t('10문제, 보기 4개가 서로 다르고 정답이 하나', () => {
  for (let s = 1; s < 60; s++) for (const dir of ['back', 'front']) {
    const q = makeQuiz(many, { t: T, dir, rnd: rng(s) });
    assert.equal(q.length, 10); assert.equal(new Set(q.map(x => x.id)).size, 10);
    for (const x of q) { const c = many.find(k => k.id === x.id); assert.equal(new Set(x.opts).size, 4); assert.equal(x.opts[x.ans], c[dir]); assert.equal(x.ask, dir === 'back' ? c.front : c.back); }
  }
});
t('정답 자리가 한쪽으로 쏠리지 않음', () => {
  const n = [0, 0, 0, 0]; for (let s = 1; s < 200; s++) for (const x of makeQuiz(many, { t: T, rnd: rng(s * 7919) })) n[x.ans]++;
  const sum = n.reduce((a, b) => a + b); n.forEach(v => assert.ok(v / sum > .2 && v / sum < .3, n.join()));
});
t('카드가 모자라면 만들 수 있는 만큼만', () => {
  assert.equal(makeQuiz(many.slice(0, 3), { t: T }).length, 0);
  assert.equal(makeQuiz(many.slice(0, 4), { t: T }).length, 4);
  assert.equal(makeQuiz([], { t: T }).length, 0);
  assert.equal(makeQuiz([mk(1), mk(2), mk(3), mk(4, { back: ' 뜻3 ' })], { t: T }).length, 0, '뜻이 같은 카드는 보기 하나로 셈');
});
t('뜻이 여럿인 단어: 다른 뜻을 오답 보기로 내지 않음', () => {
  const c = [mk(1, { front: 'bank', back: '은행' }), mk(2, { front: 'Bank ', back: '강둑' }), ...many.slice(5, 12)];
  for (let s = 1; s < 80; s++) { const q = makeQuiz(c, { t: T, rnd: rng(s) }); assert.equal(q.filter(x => /bank/i.test(x.ask)).length, 1); for (const x of q) if (/bank/i.test(x.ask)) assert.ok(!(x.opts.includes('은행') && x.opts.includes('강둑'))); }
});
t('틀린 카드가 다음 판에 먼저, 날이 안 된 카드는 마지막', () => {
  const c = many.map((x, i) => (i < 3 ? quizCard(x, false, T) : i < 6 ? { ...x, reps: 2, ivl: 4 } : i < 12 ? { ...x, due: plusDays(T, i), reps: 1 } : x));
  for (let s = 1; s < 40; s++) { const ids = makeQuiz(c, { t: T, rnd: rng(s) }).map(x => x.id); assert.deepEqual(ids.slice(0, 3).sort(), ['c0', 'c1', 'c2']); assert.deepEqual(ids.slice(3, 6).sort(), ['c3', 'c4', 'c5']); assert.ok(ids.every(i => !(+i.slice(1) >= 6 && +i.slice(1) < 12))); }
});
t('간격: 맞히면 늘고 틀리면 처음으로, 같은 날 다시 맞혀도 그대로', () => {
  let c = mk(1), day = T; const got = [];
  for (let i = 0; i < 4; i++) { c = quizCard(c, true, day); got.push(c.ivl); assert.deepEqual(quizCard(c, true, day), c); day = c.due; }
  assert.deepEqual(got, [1, 3, 8, 20]); assert.equal(plusDays(T, 1), '2027-01-01');
  const w = quizCard(c, false, T); assert.equal(w.ivl, 0); assert.equal(w.due, T); assert.equal(w.reps, 0); assert.equal(w.lapses, 1);
  assert.equal(quizCard(w, true, T).ivl, 1);
});
t('옛 카드에 칸이 없어도 동작', () => {
  const old = { id: 'a', front: 'x', back: 'y' };
  assert.equal(quizCard(old, true, T).ivl, 1); assert.equal(quizCard(old, false, T).due, T); assert.equal(spaceCard({ ...old, ivl: 'x', ease: null }, 3, T).ivl, 3);
  assert.equal(makeQuiz(many.map(({ id, front, back }) => ({ id, front, back })), { t: T }).length, 10);
});
t('하루 목표와 연속 일수', () => {
  let v = null; assert.equal(quizStreak(v, T), 0);
  for (const n of [3, 2, 1]) { v = addRound(v, plusDays(T, -n)); v = addRound(v, plusDays(T, -n)); }
  assert.equal(quizStreak(v, T), 3, '오늘 아직이면 어제까지');
  v = addRound(v, T); assert.equal(quizStreak(v, T), 3); v = addRound(v, T); assert.equal(quizStreak(v, T), 4);
  delete v.days[plusDays(T, -2)]; assert.equal(quizStreak(v, T), 2);
  assert.deepEqual(quizLog('x'), { dir: 'back', sec: 0, days: {} }); assert.deepEqual(quizLog({ days: { a: 1, [T]: -3 }, sec: '10', dir: 'front' }), { dir: 'front', sec: 10, days: {} });
  let big = null; for (let i = 0; i < 450; i++) big = addRound(big, plusDays('2025-01-01', i)); assert.equal(Object.keys(big.days).length, 400);
});
console.log('CARDQUIZ OK');
