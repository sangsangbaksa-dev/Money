// 문제 사진 풀이(#28) 순수 함수·서버 프롬프트 테스트. 실행: markingday/ 에서 `node scripts/test-photo.mjs`
import assert from 'node:assert/strict';
const { parsePhoto, cleanPhotoNotes, NOT_READ } = await import('../public/js/domain/photo.js');
const { build } = await import('../api/ai.js');
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log(`  ok   ${name}`); };

const sample = `문제: 이차함수 y=x^2-4x+3의 최솟값
**1. 단계별 풀이**: 1) 완전제곱식으로 바꿔요. 정답에 가까워지려면 꼭짓점을 봐요.
2) y=(x-2)^2-1
**2. 핵심 개념**: 꼭짓점이 최솟값이에요.
**정답**: ②
===
y=x^2-6x+10의 최솟값은? ① 0 ② 1 ③ 2 ④ 3 ⑤ 4
---
정답 ② · (x-3)^2+1`;

t('나누기: 제목·풀이·정답·비슷한 문제', () => {
  const r = parsePhoto(sample);
  assert.equal(r.title, '이차함수 y=x^2-4x+3의 최솟값');
  assert.equal(r.k, '2');
  assert.ok(r.solve.startsWith('**1. 단계별 풀이**'));
  assert.ok(!r.solve.includes('==='));
  assert.ok(r.sim.includes('\n---\n'));
});
t('단답형 숫자 정답', () => assert.equal(parsePhoto('문제: a\n**정답**: 24\n===\n새 문제\n---\n풀이').k, '24'));
t('정답이 없으면 빈 값', () => assert.equal(parsePhoto('**1. 단계별 풀이**: 모름').k, ''));
t('못 읽은 사진은 null', () => assert.equal(parsePhoto(NOT_READ), null));
t('빈 답은 null', () => assert.equal(parsePhoto(''), null));
t('저장 데이터 기본값 채우기', () => {
  const L = cleanPhotoNotes([{ id: 'a' }, null, [1], { id: 'b', status: 'done', date: 'x', tries: 'z' }], '2026-12-18');
  assert.equal(L.length, 2);
  assert.equal(L[0].subject, '수학'); assert.equal(L[0].status, 'open'); assert.equal(L[0].due, '2026-12-18');
  assert.equal(L[1].status, 'done'); assert.equal(L[1].date, '2026-12-18'); assert.equal(L[1].tries, 0);
  assert.deepEqual(cleanPhotoNotes('bad', '2026-12-18'), []);
});
t('서버: 사진 없으면 거절', () => assert.equal(build('photosolve', { subject: '수학' }), null));
t('서버: 사진은 inline_data로, 프롬프트는 수학·형식 지시', () => {
  const j = build('photosolve', { image: '/9j/abc', mime: 'image/jpeg', mine: '3' });
  assert.equal(j.parts[0].inline_data.mime_type, 'image/jpeg');
  assert.equal(j.parts[0].inline_data.data, '/9j/abc');
  const p = j.parts[1].text;
  for (const w of ['수학', '문제:', '**정답**', '===', '---', NOT_READ, '학생이 고른 답: 3']) assert.ok(p.includes(w), w);
});
console.log(`\n${pass} passed`);
