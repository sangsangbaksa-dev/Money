// AI 답 다듬기(api/_answer.js) 테스트: 수식 글자, 잘린 글·JSON, 풀이와 정답 견주기. 바깥 요청 없음
// 실행: suneung-siljeon/ 에서 `node scripts/test-ai-answer.mjs`
import assert from 'node:assert/strict';
const { plainMath, plainText, readJson, readAnswer, wholeSentences, trimText, pickCheck, toNum, checkSolve, CUT_NOTE, NOTE } = await import('../api/_answer.js');
let pass = 0; const t = (name, fn) => { fn(); pass++; console.log(`  ok   ${name}`); };
const R = String.raw;

t('LaTeX를 보통 글자로', () => {
  for (const [a, b] of [
    [R`$x^{2}+\frac{1}{2}x$`, 'x^2+(1/2)x'], [R`\frac{a+b}{2a}`, '(a+b)/(2a)'], [R`\dfrac{1}{3}`, '1/3'], [R`\frac12`, '1/2'], [R`\frac{\frac{1}{2}}{3}`, '(1/2)/3'],
    [R`\sqrt{12}=2\sqrt{3}`, '√12=2√3'], [R`\sqrt{x+1}`, '√(x+1)'], [R`\sqrt[3]{8}`, '³√8'], [R`$$x=\frac{-b\pm\sqrt{b^2-4ac}}{2a}$$`, 'x=(-b±√(b^2-4ac))/(2a)'],
    [R`{}_{5}\mathrm{C}_{2}=10`, '5C2=10'], [R`\binom{5}{2}`, '5C2'], [R`\int_{0}^{1}x^{2}dx`, '∫_0^1 x^2 dx'], [R`\sum_{k=1}^{n}a_{k}`, 'Σ_(k=1)^n a_k'], [R`\log_{2}8=3`, 'log_2 8=3'],
    [R`90^\circ`, '90°'], [R`90^{\circ}`, '90°'], [R`\sin\theta \le 1`, 'sin θ ≤ 1'], [R`3\times 4`, '3 × 4'], [R`\left(\frac{1}{2}\right)^{n+1}`, '(1/2)^(n+1)'], [R`2^{-x}`, '2^(-x)'],
    [R`A=\{1, 2\}\cup\{3\}`, 'A={1, 2}∪{3}'], [R`\overline{AB}=3`, 'AB=3'], [R`벡터 \vec{a}`, '벡터 a'], [R`\text{최댓값}: 3`, '최댓값: 3'], [R`\(x=3\)`, 'x=3'], [R`\boxed{12}`, '12'],
  ]) assert.equal(plainMath(a), b, a);
});
t('LaTeX가 아닌 글은 그대로', () => {
  for (const s of ['x^2 + 3x - 1/2 = 0', 'A={1, 2, 3}', 'It costs $5 and $10 each.', '$3.5 million', 'a_n = 2n+1', '**굵게** ① 3 ② 4', '1) 식을 세워요.\n2) 정리해요.', 'x < 3 & y > 2', '']) assert.equal(plainMath(s), s, s);
  assert.equal(plainText('### 1. 풀이\n내용'), '**1. 풀이**\n내용');
  assert.ok(!/[\\$]/.test(plainMath(R`$x^2 + \frac{1}{2`)), '잘린 수식도 기호가 남지 않음');
});
t('JSON: \\ 를 한 번만 적은 수식과 코드블록도 읽음', () => {
  assert.equal(readJson('```json\n{"q":"$\\\\frac{1}{2}$"}\n```').q, '1/2');
  assert.equal(readJson(R`{"q":"\frac{1}{2}\times 3"}`).q, '1/2 × 3');
  assert.equal(readJson(R`{"q":"\sqrt{3} \le 2","n":1}`).q, '√3 ≤ 2');
  assert.equal(readJson('{"q":"첫 줄\\n둘째 줄"}').q, '첫 줄\n둘째 줄');
  assert.equal(readJson('답변'), null); assert.equal(readJson('3'), null);
});
t('JSON: 잘렸을 때만 끝까지 적힌 항목을 살림', () => {
  const s = '{"cards":[{"front":"a","back":"1"},{"front":"b } ]","back":"2"},{"front":"c","ba';
  assert.equal(readJson(s), null); assert.deepEqual(readJson(s, true).cards, [{ front: 'a', back: '1' }, { front: 'b } ]', back: '2' }]);
  assert.equal(readJson('{"cards":[{"fro', true), null);
});
t('끝난 이유 나누기', () => {
  const c = (finishReason, text) => ({ candidates: [{ finishReason, content: { parts: text ? [{ text: '생각', thought: true }, { text }] : [] } }] });
  assert.deepEqual(readAnswer(c('STOP', '답')), { text: '답', end: 'ok' }); assert.deepEqual(readAnswer(c('MAX_TOKENS', '답')), { text: '답', end: 'cut' });
  assert.equal(readAnswer(c('MAX_TOKENS')).end, 'cut'); assert.deepEqual(readAnswer(c('SAFETY', '반쯤 쓴 글')), { text: '', end: 'blocked' });
  assert.equal(readAnswer({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }).end, 'blocked'); assert.equal(readAnswer(c('RECITATION')).end, 'copy');
  assert.equal(readAnswer({ candidates: [] }).end, 'empty'); assert.equal(readAnswer(null).end, 'empty');
});
t('잘린 글은 끝난 문장까지만', () => {
  assert.equal(wholeSentences('첫 문장입니다. 둘째 문장입니다. 셋째 문장은 여기서'), '첫 문장입니다. 둘째 문장입니다.');
  assert.equal(wholeSentences('1) 식을 세워요.\n2) x=4를 넣어요.\n3) 그래서 값은 3.'), '1) 식을 세워요.\n2) x=4를 넣어요.');
  assert.equal(wholeSentences('원인을 봤습니다. 다음은 이렇습니다.\n1. '), '원인을 봤습니다. 다음은 이렇습니다.');
  assert.equal(wholeSentences('풀이를 마쳤어요. 답은 12예요.\n**2. 핵심 개념**:\n이차함수'), '풀이를 마쳤어요. 답은 12예요.');
  assert.equal((wholeSentences('**중요** 앞 문장이에요. 뒤는 **잘린 말').match(/\*\*/g) || []).length % 2, 0);
  assert.deepEqual(trimText('짧은 답', 100, false), { text: '짧은 답', cut: false });
  const long = trimText('끝난 문장입니다. '.repeat(50), 100, false); assert.ok(long.cut && long.text.endsWith(CUT_NOTE) && /입니다\.\n\n\(/.test(long.text));
});
t('풀이 값과 보기 견주기', () => {
  const C = ['8', '10', '12', '14', '16'];
  assert.equal(pickCheck('12', C, 3).why, 'ok'); assert.deepEqual(pickCheck('x=14', C, 3), { why: 'other', at: 4 }); assert.equal(pickCheck('13', C, 3).why, 'none');
  assert.equal(pickCheck('1/2', ['0.5', '1', '2', '3', '4'], 1).why, 'ok'); assert.equal(pickCheck('2', ['2', '4/2', '3', '4', '5'], 1).why, 'dup');
  assert.equal(pickCheck('√12', ['2√3', '3', '4', '5', '6'], 1).why, ''); // 같은 값인지 알 수 없으면 트집 잡지 않아요
  assert.equal(pickCheck('', C, 3).why, ''); assert.equal(pickCheck('ㄱ, ㄷ', ['ㄱ', 'ㄴ', 'ㄱ, ㄷ', 'ㄴ, ㄷ', 'ㄱ, ㄴ, ㄷ'], 3).why, 'ok');
  assert.equal(toNum('1,200원'), 1200); assert.equal(toNum('-(3)/(4)'), -.75); assert.ok(Number.isNaN(toNum('3π')));
});
const PH = (v, ans, prac = '검산: 7\n정답: ②') => `문제: 최솟값\n**1. 단계별 풀이**: 1) 계산\n**2. 핵심 개념**: 꼭짓점\n검산: ${v}\n보기: ① 8 ② 10 ③ 12 ④ 14 ⑤ 16\n**정답**: ${ans}\n===\n새 문제 ① 5 ② 7 ③ 9 ④ 11 ⑤ 13\n---\n1) 계산\n${prac}`;
t('사진 풀이: 확인용 줄은 지우고, 어긋나면 알림', async () => {
  const ok = checkSolve('photosolve', PH('12', '③')); assert.equal(ok.why, ''); assert.ok(!/검산|보기:/.test(ok.text)); assert.ok(/\*\*정답\*\*: ③\n===\n새 문제/.test(ok.text) && /정답: ②$/.test(ok.text));
  const bad = checkSolve('photosolve', PH('14', '③')); assert.equal(bad.why, 'other'); assert.ok(bad.text.includes(NOTE.other)); assert.ok(bad.text.indexOf(NOTE.other) < bad.text.indexOf('==='));
  assert.equal(checkSolve('photosolve', PH('13', '③')).why, 'none');
  const p = checkSolve('photosolve', PH('12', '③', '검산: 9\n정답: ②')); assert.equal(p.why, ''); assert.ok(p.text.split('---')[1].includes(NOTE.practice));
  const old = '문제: a\n1) 풀이\n**정답**: 24\n===\n새 문제\n---\n정답 ② · 풀이'; assert.equal(checkSolve('photosolve', old).text, old); // 확인 줄이 없어도 그대로
  assert.ok(!checkSolve('photosolve', '문제: a\n**정답**: 24\n===\n새 문제가 여기서 끊').text.includes('새 문제')); // 정답 없는 연습 문제는 빼요
});
t('오답 해설: 채점에 쓴 정답과 다르면 맨 앞에 알림', () => {
  const s = '**1. 단계별 풀이**: 1) 계산\n검산: 12\n보기: ① 8 ② 10 ③ 12 ④ 14 ⑤ 16\n정답: ③\n**2. 핵심 개념**: 꼭짓점\n---\n정답 ② 풀이';
  assert.deepEqual([checkSolve('explain', s, '3').why, checkSolve('explain', s, '2').why, checkSolve('explain', s, '').why], ['', 'key', '']);
  const r = checkSolve('explain', s, '2').text; assert.ok(r.startsWith('확인 필요: 이 풀이의 답(③)이 채점에 쓴 정답(②)과')); assert.ok(/\n---\n정답 ②/.test(r) && !/검산/.test(r));
  assert.equal(checkSolve('explain', '풀이\n정답: ③\n**4. 비슷한 연습 문제**: 새 문제\n정답: ⑤', '3').why, ''); // 구분 줄이 빠진 답
  assert.equal(checkSolve('explain', '풀이\n정답: 24', '24').why, ''); assert.equal(checkSolve('explain', '풀이\n정답: 24', '42').why, 'key'); assert.equal(checkSolve('explain', s.replace('정답: ③', '정답: 12'), '3').why, ''); assert.equal(checkSolve('explain', '풀이\n정답: 12', '3').why, ''); // 번호 대신 값을 적은 객관식
  assert.equal(checkSolve('explain', '정답이라는 말만 있는 글', '3').why, '');
});
t('비슷한 문제: 정답 부분이 없거나 어긋난 것', () => {
  assert.equal(checkSolve('similar', '문제 ① 1 ② 2 ③ 3 ④ 4 ⑤ 5\n---\n검산: 4\n정답: ④').why, '');
  const b = checkSolve('similar', '문제 ① 1 ② 2 ③ 3 ④ 4 ⑤ 5\n---\n풀이\n검산: 4\n정답: ②'); assert.equal(b.why, 'practice'); assert.ok(b.text.split('\n---\n')[1].startsWith(NOTE.practice));
  assert.equal(checkSolve('similar', '문제만 있음').why, 'open'); assert.equal(checkSolve('similar', '문제\n---\n값이 없으므로 보기를 수정하면 4\n정답: 4').why, 'practice');
});
console.log(`AI ANSWER OK (${pass})`);
