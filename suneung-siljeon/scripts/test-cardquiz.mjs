// 암기 카드 빠른 퀴즈 테스트: node suneung-siljeon/scripts/test-cardquiz.mjs
import assert from 'node:assert/strict';
import { addRound, cardParts, cardSearchKey, makeQuiz, newRows, plusDays, quizCard, quizLog, quizStillValid, quizStreak, spaceCard, todayCards } from '../public/js/domain/cardquiz.js';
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
t('강조와 거듭제곱 구분, 줄바꿈·꺾쇠 원문 유지', () => {
  assert.deepEqual(cardParts('**강조**와\n「**중요 개념**」 <항목>'), [
    { text: '강조', bold: true }, { text: '와\n「', bold: false },
    { text: '중요 개념', bold: true }, { text: '」 <항목>', bold: false }
  ]);
  for (const text of ['x**2 + y**2', '(x + 1)**2 - (y - 1)**2', 'x ** 2 + y ** 2', '**열린 표시', '한 줄**\n**두 줄']) {
    assert.deepEqual(cardParts(text), [{ text, bold: false }]);
  }
  assert.deepEqual(cardParts(null), []);
});
t('검색어와 카드의 줄바꿈·강조·한글 조합을 같은 기준으로 비교', () => {
  const query = '무엇인가? 직유법';
  assert.equal(cardSearchKey('  무엇인가?\r\n\t**직유법**  '.normalize('NFD')), query);
  assert.equal(cardSearchKey('무엇인\u200B가?\u00A0직유법'), query);
  assert.equal(cardSearchKey('EVIDENCE\n  and  REASON'), 'evidence and reason');
  assert.equal(cardSearchKey('x**2 + y**2'), 'x**2 + y**2');
  assert.notEqual(cardSearchKey('x²'), cardSearchKey('x2'));
  assert.equal(cardSearchKey(null), '');
});
t('눈에 같은 질문은 한 번만, 다른 덱의 맞는 뜻도 오답에서 제외', () => {
  const questions = [mk(40, { front: '**눈**', back: '雪' }), mk(41, { front: ' 눈\u200B ', back: '目' })];
  const pool = [...questions, mk(42, { front: '눈'.normalize('NFD'), back: '시력' }), ...many.slice(0, 3),
    mk(43, { front: '시야', back: '**시력**' }), mk(44, { front: '기관', back: '\u2060目' })];
  for (let i = 1; i <= 24; i++) {
    const list = makeQuiz(questions, { pool, t: T, rnd: rng(i) });
    assert.equal(list.length, 1);
    const [q] = list, original = questions.find(c => c.id === q.id);
    assert.equal(q.ask, original.front); assert.equal(q.opts[q.ans], original.back);
    assert.deepEqual(q.opts.filter((_, k) => k !== q.ans).sort(), ['뜻0', '뜻1', '뜻2']);
  }
});
t('보이는 글자가 같은 보기와 빈 카드는 양방향에서 제외, 원문은 유지', () => {
  for (const dir of ['front', 'back']) {
    const ask = dir === 'front' ? 'back' : 'front';
    const cards = ['산', '산'.normalize('NFD'), '**산**', '\u200b산', '바다', '하늘', '\u200b', '강'].map((v, j) =>
      Object.freeze(mk(j, { [dir]: v, [ask]: j === 7 ? '\uFEFF\u2060' : '질문' + j })));
    assert.deepEqual(makeQuiz(cards, { dir, t: T }), []);
    const extra = mk(11, { [dir]: 'x**2' }), q = makeQuiz([extra], { dir, t: T, pool: cards });
    assert.equal(q.length, 1); assert.equal(q[0].opts[q[0].ans], 'x**2');
  }
  assert.equal(newRows([mk(1, { front: '**word1**' })], [mk(1)], '').length, 1);
});
t('해당 덱에서 보기가 충분하면 다른 덱을 섞지 않음', () => {
  const pool = [...many.slice(0, 4), ...many.slice(4).map(c => ({ ...c, deck: '다른 덱' }))];
  for (const q of makeQuiz(pool.slice(0, 4), { t: T, pool })) assert.deepEqual(q.opts.sort(), ['뜻0', '뜻1', '뜻2', '뜻3']);
});
t('2천 장에서 답이 세 종류뿐이면 보기 조합을 반복하지 않음', () => {
  const cards = Array.from({ length: 2000 }, (_, i) => mk(i, { back: '답' + (i % 3) }));
  let calls = 0;
  assert.deepEqual(makeQuiz(cards, { t: T, rnd: () => (calls++, .5) }), []);
  assert.ok(calls <= cards.length);
});
t('다른 덱과 ID가 겹치는 카드만 채점 대상에서 제외하고 하루 새 카드 한도 보존', () => {
  const a = [mk(0), mk(1), mk(2)], all = [...a, mk(0, { deck: '새 덱', front: '기타' }), ...many.slice(4)];
  const before = JSON.stringify(all), { due, wait, blocked } = todayCards(a, T, 1, all);
  assert.deepEqual([...blocked], ['c0']); assert.deepEqual(due, [a[1]]); assert.equal(wait, 1);
  const quiz = makeQuiz(a, { t: T, pool: all });
  assert.deepEqual(quiz.map(q => q.id).sort(), ['c1', 'c2']); assert.equal(JSON.stringify(all), before);
  assert.equal(makeQuiz([mk(0), mk(0)], { pool: many, t: T }).length, 0);
});
t('문제 출제 뒤 정답이 될 수 있는 보기가 추가됐는지 확인', () => {
  for (const dir of ['front', 'back']) {
    const from = dir === 'front' ? 'back' : 'front';
    const [q] = makeQuiz([many[1]], { dir, pool: many, t: T, rnd: rng(117) });
    const option = q.opts[(q.ans + 1) % 4], other = { deck: '다른 덱', [from]: '**' + q.ask.toUpperCase() + '**' };
    assert.ok(quizStillValid(q, dir, many));
    assert.ok(quizStillValid(q, dir, [...many, mk(40, { ...other, [dir]: '새 뜻' })]));
    assert.ok(quizStillValid(q, dir, [...many, mk(41, { [dir]: option })]));
    assert.equal(quizStillValid(q, dir, [...many, mk(42, { ...other, [dir]: option.normalize('NFD') + '\u200b' })]), false);
    assert.equal(quizStillValid(q, dir, [...many, mk(1)]), false);
    assert.equal(quizStillValid(q, dir, many.filter(c => c.id !== q.id)), false);
    assert.equal(quizStillValid(q, dir, many.map(c => c.id === q.id ? { ...c, [dir]: '새 답' } : c)), false);
  }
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
