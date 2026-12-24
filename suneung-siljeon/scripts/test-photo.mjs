// 문제 사진 풀이(#28) 순수 함수·서버 프롬프트 테스트. 실행: suneung-siljeon/ 에서 `node scripts/test-photo.mjs`
import assert from 'node:assert/strict';
const { parsePhoto, cleanPhotoNotes, normPhotoAns, isChoiceAns, NOT_READ } = await import('../public/js/domain/photo.js');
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
// AI가 형식을 조금 어긴 답도 최대한 뽑아요
t('어긋난 형식: 굵게 없음·"정답 :"', () => {
  const r = parsePhoto('문제 : 삼각형 넓이\n1. 단계별 풀이: 밑변×높이÷2\n정답 : ④\n===\n새 문제\n---\n풀이');
  assert.equal(r.title, '삼각형 넓이'); assert.equal(r.k, '4'); assert.ok(r.sim.startsWith('새 문제'));
});
t('어긋난 형식: "답:"·"**답**"·"최종 답은"', () => {
  assert.equal(parsePhoto('문제: a\n풀이 1) 학생이 고른 답: 3이지만\n답: 5\n===\nq').k, '5');
  assert.equal(parsePhoto('**문제**: a\n**답**: ②').k, '2');
  assert.equal(parsePhoto('문제: a\n최종 답은 12').k, '12');
  assert.equal(parsePhoto('문제: a\n정답은 ③번이에요').k, '3');
  assert.equal(parsePhoto('문제: a\n**정답**: (4)').k, '4');
  assert.equal(parsePhoto('문제: a\n## 정답\n**정답**: 3번').k, '3');
});
t('어긋난 형식: 줄 맨 앞 정답을 풀이 속 "정답"보다 먼저', () => {
  assert.equal(parsePhoto('문제: a\n정답: 7\n검산하면 정답 3이 아니라 7이에요').k, '7');
});
t('어긋난 형식: 구분선 길이 차이·앞뒤 공백', () => {
  const r = parsePhoto('  \n문제: a\n정답: 2\n  =====  \n새 문제 ① 1 ② 2\n-----\n정답 ①\n');
  assert.equal(r.k, '2'); assert.ok(!r.solve.includes('='));
  assert.equal(r.sim, '새 문제 ① 1 ② 2\n---\n정답 ①');
  const r2 = parsePhoto('문제: a\n정답: 2\n==\n새 문제\n--\n정답 1');
  assert.equal(r2.sim, '새 문제\n---\n정답 1');
  assert.equal(parsePhoto('문제: a\n정답: 2\n===\n새 문제\n***\n정답 1').sim, '새 문제\n---\n정답 1');
});
t('어긋난 형식: 코드블록으로 감싼 답', () => {
  const r = parsePhoto('```markdown\n문제: 극한\n**정답**: 5\n===\n새 문제\n---\n풀이\n```');
  assert.equal(r.title, '극한'); assert.equal(r.k, '5'); assert.equal(r.sim, '새 문제\n---\n풀이');
  assert.ok(!r.solve.includes('```'));
  assert.equal(parsePhoto('```\n수학 문제를 읽지 못했어요\n```'), null);
});
t('어긋난 형식: === 없이 "비슷한 문제" 제목으로 나누기', () => {
  const r = parsePhoto('문제: a\n풀이…\n**정답**: ①\n---\n**비슷한 연습 문제**\n새 문제 ① 1\n---\n정답 ①');
  assert.equal(r.k, '1'); assert.ok(!r.solve.includes('비슷한')); assert.ok(!r.solve.endsWith('---'));
  assert.equal(r.sim, '새 문제 ① 1\n---\n정답 ①');
  const r2 = parsePhoto('문제: a\n정답: 3\n비슷한 문제: x+1=4일 때 x는?\n---\n3');
  assert.equal(r2.sim, 'x+1=4일 때 x는?\n---\n3');
  assert.equal(parsePhoto('문제: a\n비슷한 문제는 많지만 이건 달라요\n정답: 3').sim, '');
});
t('어긋난 형식: 풀이 속 "정답에" 같은 말은 답이 아님', () => {
  assert.equal(parsePhoto('문제: a\n정답에 가까워지려면 꼭짓점을 봐요').k, '');
});
t('정답 직접 넣기: 모양 맞추기', () => {
  assert.equal(normPhotoAns('③'), '3'); assert.equal(normPhotoAns(' 4번 '), '4'); assert.equal(normPhotoAns('(2)'), '2');
  assert.equal(normPhotoAns('024'), '24'); assert.equal(normPhotoAns('-1.50'), '-1.5'); assert.equal(normPhotoAns('1/2'), '0.5');
  assert.equal(normPhotoAns('모름'), ''); assert.equal(normPhotoAns(''), ''); assert.equal(normPhotoAns('1/0'), '');
});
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

// #37: 구분 줄이 빠지면 연습 문제 정답이 원래 문제 정답으로 저장되던 문제
t('구분 줄 없이 정답이 둘이면 비워요', () => {
  const r = parsePhoto('문제: a\n**1. 단계별 풀이**: …\n**정답**: ③\n새 문제: b를 구하세요\n**정답**: ⑤');
  assert.equal(r.k, '');
});
t('구분 줄이 없어도 "연습 문제" 제목이면 나눠요', () => {
  const r = parsePhoto('문제: a\n**정답**: ③\n**연습 문제**\nb를 구하세요\n---\n**정답**: ⑤');
  assert.equal(r.k, '3'); assert.ok(r.sim.includes('⑤'));
});
t('구분 줄 없이 같은 정답만 여러 번이면 그대로', () => assert.equal(parsePhoto('문제: a\n정답은 4\n**정답**: 4').k, '4'));
t('객관식 여부를 따로 기억해요', () => {
  assert.equal(parsePhoto('문제: a\n**정답**: ③').mc, true);
  assert.equal(parsePhoto('문제: a\n**정답**: 3').mc, false);
  assert.equal(parsePhoto('문제: a\n**정답**: 3번').mc, true);
  assert.equal(isChoiceAns('(2)'), true); assert.equal(isChoiceAns('24'), false);
  const [o] = cleanPhotoNotes([{ id: 'x', k: '3' }], '2026-12-18'), [n] = cleanPhotoNotes([{ id: 'y', k: '3', mc: false }], '2026-12-18');
  assert.equal(o.mc, true); assert.equal(n.mc, false);
});

// 숫자 뒤에 식이 이어지면 앞 숫자만 저장하지 않아요
const kOf = v => parsePhoto(`문제: a\n**정답**: ${v}`).k;
t('정답이 숫자 하나가 아니면 비워요', () => {
  for (const v of ['3√2', '2π', '2^10', '3x', '2a', '1.5π', '1/2π', '3/√2', '3 - √2', '3 또는 5', '3, 5', '3 과 5', '3이나 5', '5분의 3', '2루트3', '3만', '③, ⑤', '③ 또는 ④', '1.414...', '(1) 3 (2) 5', '1,20', '3입니다. 또는 5', '4! × 3', '2 (√3 + 1)', '③, 5'])
    assert.equal(kOf(v), '', v);
  assert.equal(parsePhoto('문제: a\n정답: 3√2\n정답: 5').k, '');
});
t('단위·말끝·천 단위 쉼표는 계속 읽어요', () => {
  for (const [v, k] of [['3개', '3'], ['12cm', '12'], ['12 cm²', '12'], ['30°', '30'], ['50%', '50'], ['4번', '4'], ['③번', '3'], ['7입니다', '7'], ['7입니다.', '7'], ['12이에요', '12'],
    ['1,200', '1200'], ['1,200원', '1200'], ['**24**', '24'], ['1/2', '0.5'], ['-3.', '-3'], ['③ 3√2', '3'], ['12 (단위: cm)', '12'], ['24마리', '24'], ['24(개)', '24'], ['24 ✅', '24'], ['③ (5)', '3'], ['24 (x=1 또는 x=2일 때)', '24'], ['7!', '7']]) assert.equal(kOf(v), k, v);
});
