// AI가 만든 문항을 규칙으로 다듬는 일(api/_item.js) 테스트: 빈칸, 맞는 보기 둘, 지어낸 사실, 풀이 고르기, 정답 자리, 머리말·π
// Gemini는 가짜 fetch로 대신하고 바깥 요청은 하지 않아요. 실행: suneung-siljeon/ 에서 `node scripts/test-ai-item.mjs`
import assert from 'node:assert/strict';
import {FIXTURE_AUTH,actorHeaders,fakeAuth} from './fixture-academy-api-auth.mjs';
Object.assign(process.env, { GEMINI_API_KEY: 'test', AI_PER_USER: '90', AI_DAILY_CAP: '900', AI_PER_IP: '900', ...FIXTURE_AUTH }); delete process.env.GEMINI_MODEL;
let queue = [], sent = [], seq = 0;
globalThis.fetch = async (u, o) => { const auth=fakeAuth(u,o);if(auth)return auth; assert.equal(new URL(String(u)).hostname, 'generativelanguage.googleapis.com'); sent.push(JSON.parse(o.body)); const next = queue.shift(); assert.ok(next, 'Gemini를 예상보다 많이 불렀어요'); return next; };
const ok = v => new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: typeof v === 'string' ? v : JSON.stringify(v) }] } }] })), no = status => new Response('{}', { status });
const { default: h } = await import('../api/ai.js'), I = await import('../api/_item.js').catch(() => ({})), A = await import('../api/_answer.js');
const post = async (kind, payload, replies) => { queue = replies; sent = []; const out = { headers: {} }, res = { setHeader(k, v) { out.headers[k] = v; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } }; await h({ method: 'POST', headers: { ...actorHeaders('u'+(seq+1)),'x-forwarded-for': '1.2.3.4' }, body: { kind, payload: { ...payload, seq: ++seq }, uid: 'u' + seq } }, res); assert.equal(queue.length, 0, '덜 부름'); return out; };
const ask = i => sent[i].contents[0].parts.at(-1).text;
// 검산 답: [맞는 보기 번호들, 값, 더 넣을 것(work 등)]
const V = (rows, top = {}) => ok({ items: rows.map(([right, value = '', more = {}], i) => ({ n: i + 1, work: '다시 풂', value, right: [].concat(right), fit: true, leak: false, ...more })), typos: [], ...top });
const M = (q, choices, answer, work = '근거예요', explain = '근거가 되는 규칙이에요.') => ({ q, work, value: choices[answer - 1], choices, answer, explain });
let pass = 0, fail = 0; const t = async (name, fn) => { try { await fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}: ${String(e.message).split('\n').slice(0, 6).join(' ')}`); } };

// ───── 1. 빈칸 ─────
const REL = ['which', 'who', 'whose', 'whom', 'what'], blankQ = [
  M('다음 빈칸에 알맞은 관계대명사를 고르시오. I met a woman who can speak three languages.', REL, 2),
  M('다음 빈칸에 알맞은 관계대명사를 고르시오. This is the book which I bought yesterday.', REL, 1),
  M('다음 빈칸에 알맞은 관계대명사를 고르시오. I have a friend whose father is a pilot.', REL, 3),
  M('다음 빈칸에 알맞은 관계대명사를 고르시오. Tell me _____ you want.', REL, 5),
  M('다음 빈칸에 알맞은 관계대명사를 고르시오. The man who lives here knows who I am.', REL, 2)]; // 정답이 두 번 나와서 어디가 빈칸인지 알 수 없음
await t('재시험(영어): 빈칸이 없으면 정답 자리를 비우고, 어디인지 알 수 없으면 버림. 고친 글로 검산함', async () => {
  const r = await post('retest', { subject: '영어', types: ['관계대명사'] }, [ok({ questions: blankQ }), V([[2, 'who'], [1, 'which'], [3, 'whose'], [5, 'what']])]), [q] = r.body.text.split('\n---\n');
  assert.match(q, /I met a woman _____ can speak three/); assert.match(q, /the book _____ I bought/); assert.match(q, /a friend _____ father/); assert.match(q, /Tell me _____ you want/); assert.ok(!/The man/.test(q)); assert.equal((q.match(/_____/g) || []).length, 4);
  assert.match(ask(1), /I met a woman _____ can speak/); assert.ok(!/a woman who can/.test(ask(1))); assert.match(ask(0), /빈칸을 _____ 로 표시/); assert.equal(sent.length, 2); assert.match(r.headers['X-AI'], /check=4\/4 rule=-1/);
});
await t('빈칸: 이미 있는 표시(괄호, 네모, 기호, LaTeX 밑줄)는 그대로 두고, 한국어 조사가 붙은 낱말도 찾음', async () => {
  const f = (q, a = 'who') => I.fixBlank({ q, choices: [a, 'x1', 'x2', 'x3', 'x4'], answer: 1 })?.q ?? null;
  for (const q of ['빈칸에 알맞은 말은? I know (   ) he is.', '빈칸에 알맞은 수는? 3+□=5', '빈칸 (A)에 들어갈 말은? He is a man (A) lives here.', '빈칸 ㉠에 알맞은 것은? 농민군은 ㉠을 세웠다.', '이 문장의 주어는? The man who lives here.', '밑줄 친 who의 쓰임은? I know who he is.']) assert.equal(f(q), q);
  assert.equal(f('빈칸 (A)에 들어갈 말은? He is a man who lives here.'), '빈칸 (A)에 들어갈 말은? He is a man _____ lives here.'); // (A)는 이름이고 빈칸이 아님
  assert.equal(f('농민군은 전라도 각지에 집강소를 설치하였다. 빈칸에 알맞은 말은?', '집강소'), '농민군은 전라도 각지에 _____를 설치하였다. 빈칸에 알맞은 말은?');
  assert.equal(f('빈칸에 들어갈 집강소의 역할은?', '집강소'), null); assert.equal(f('빈칸에 알맞은 수는? 3+2=5', '2'), null); assert.equal(f('빈칸에 알맞은 말은? The whole team won.', 'who'), null);
  assert.equal(f('다음 문장에 들어갈 알맞은 말은? I met a girl who sings.'), '다음 문장에 들어갈 알맞은 말은? I met a girl _____ sings.');
  assert.equal(f('괄호에 알맞은 말은? I met a girl who sings.'), '괄호에 알맞은 말은? I met a girl _____ sings.'); const pick = '괄호 안에서 알맞은 것은? I met a girl (who / which) sings.'; assert.equal(f(pick), pick); assert.equal(f('빈칸에 알맞은 것은? I met a girl (who / which) sings.'), null);
  assert.equal(I.fixBlank({ q: '빈칸에 알맞은 문장은?', choices: ['A ____ b', 'c', 'd', 'e', 'f'], answer: 2 }).q, '빈칸에 알맞은 문장은?');
  for (const [a, b] of [['a \\_\\_\\_\\_ b', 'a ____ b'], ['a \\underline{\\hspace{1cm}} b', 'a ____ b'], ['a $\\underline{\\quad\\quad}$ b', 'a ____ b'], ['a <u>   </u> b', 'a ____ b'], ['a_1, x_{12}', 'a_1, x_12']]) assert.equal(A.plainMath(a), b);
});
await t('비슷한 문제·확인 문항·사진 풀이의 연습 문제에도 빈칸 규칙을 씀', async () => {
  const S = q => `${q}\n① which ② who ③ whose ④ whom ⑤ what\n---\n선행사가 사람이고 주어 자리예요.\n정답: ②`, p = { subject: '영어', q: 3, answer: '2', unit: '관계대명사' };
  const r = await post('similar', p, [ok(S('다음 빈칸에 알맞은 말은?\nI met a woman who can swim.')), V([[2, 'who']])]); assert.match(r.body.text, /^다음 빈칸에 알맞은 말은\?\nI met a woman _____ can swim\.\n①/); assert.match(ask(1), /a woman _____ can/);
  const again = await post('similar', p, [ok(S('다음 빈칸에 알맞은 말은?\nThe man who came knows who I am.')), ok(S('다음 빈칸에 알맞은 말은?\nI like the boy _____ sings.')), V([[2, 'who']])]); assert.match(again.body.text, /the boy _____ sings/); assert.equal(sent.length, 3); // 못 고치는 문항은 검산을 부르지 않고 바로 다시 만듦
  const mis = await post('misread', { subject: '영어', grade: '고1', type: '관계대명사', q: 'I know the girl ( ) sings. ① which ② who ③ whose ④ whom ⑤ what', right: 2, pick: 1, k: 5, n: 20 }, [ok('1. 왜 ①번에 끌렸을까:\n사물로 본 것 같습니다.\n2. 수업에서 짚을 말:\n사람은 who\n3. 확인 문항:\n빈칸에 알맞은 말은? The boy who runs is Tom.\n① which ② who ③ whose ④ whom ⑤ what\n---\n풀이: 사람이고 주어예요.\n정답: ②'), V([[2, 'who']])]); assert.match(mis.body.text, /The boy _____ runs is Tom/);
});

// ───── 2. 맞는 보기가 둘 ─────
await t('관계대명사: who와 that이 둘 다 맞는 문항은 검산 전에 빼고, 검산에는 하나씩 넣어 보라고 함', async () => {
  const T = ['who', 'which', 'that', 'whose', 'what'], two = [M('빈칸에 알맞은 것은? She is the only person _____ understood me.', T, 1), M('빈칸에 알맞은 것은? She is the only person _____ understood me well.', T, 3), M('빈칸에 알맞은 것은? This is the pen _____ I lost.', T, 2)];
  const good = [M('빈칸에 알맞은 것은? He failed, _____ made us sad.', T, 2), M('빈칸에 알맞은 것은? This is the house in _____ I live.', T, 2), M('빈칸에 알맞은 것은? Everything _____ he said is true.', T, 3)];
  const r = await post('quiz', { subject: '영어', unit: '관계대명사', level: 'mid' }, [ok({ questions: [...two, ...good] }), V([[2, 'which'], [2, 'which'], [3, 'that']])]); assert.deepEqual(r.body.questions.map(x => x.q), good.map(x => x.q)); assert.match(ask(1), /하나씩 빈칸에 넣어 읽어 보고/);
  assert.equal(I.twoRight(M('The man _____ I met is kind. 알맞은 것은?', ['whom', 'who', 'which', 'whose', 'what'], 1), '관계대명사'), true); assert.equal(I.twoRight(M('I know _____ he is. 알맞은 것은?', ['who', 'that', 'a', 'b', 'c'], 1), '의문사'), false);
});

// ───── 3. 한국사·사회 ─────
const kr = () => ({ subject: '한국사', unit: '동학 농민 운동', level: 'mid' }), KC = ['고부', '공주', '한성', '평양', '의주'], K = (i, q, explain) => M(q || `농민군이 ${i}차로 모인 곳은?`, KC, 1, '전라도 고을', explain || `${i}차 봉기가 시작된 고을이에요.`);
await t('한국사: 지어낸 이름과 인용, 단원 밖 문항을 뺌', async () => {
  const qs = [K(1, '', '농민군은 안현 전투에서 관군을 대파했어요.'), K(2, '“우리가 의를 들어 이에 이른 것은 그 뜻이 다른 데 있지 않고 창생을 건지고자 함이라. (중략)” 이 글이 나온 곳은?'), K(3, '을미의병이 처음 일어난 곳은?'), K(4), K(5), K(6)];
  const r = await post('quiz', kr(), [ok({ questions: qs }), V([[1, '고부'], [1, '고부', { off: true }], [1, '고부'], [1, '고부'], [1, '고부']], { doubt: ['안현 전투', '전투'] })]), out = JSON.stringify(r.body); assert.equal(r.body.questions.length, 3, out); assert.ok(!/안현|중략|을미의병/.test(out));
  assert.ok(!/중략/.test(ask(1).split('문제마다')[0])); assert.match(ask(1), /이름들: 안현 전투/); assert.match(ask(1), /off: 묻는 것이 단원 "동학 농민 운동"/); assert.match(ask(0), /사료, 선언문, 신문 기사를 옮겨 적은 것처럼 지어내지 않아요/); assert.ok('doubt' in sent[1].generationConfig.responseSchema.properties);
  const few = await post('quiz', kr(), [ok({ questions: qs.slice(2, 5) }), V([[1, '고부', { off: true }], [1, '고부'], [1, '고부']])]); assert.equal(few.body.questions.length, 3); // 모자라면 단원 밖 문항도 둠
  await post('quiz', { subject: '수학', unit: '함수', level: 'mid' }, [ok({ questions: [1, 2, 3].map(i => M(`x=${i}일 때 x+1은?`, ['1', '2', '3', '4', '5'], i + 1, '', `${i}+1=${i + 1}이에요.`)) }), V([[2, '2'], [3, '3'], [4, '4']])]); assert.ok(!/doubt|off:/.test(ask(1)) && !/사료/.test(ask(0)));
});

// ───── 4. 풀이 ─────
await t('풀이: 같은 말을 두 번 하지 않고, 혼잣말이나 틀린 계산이 있으면 다른 풀이를 씀', async () => {
  const N = ['12', '13', '14', '15', '16'], q = (i, work, explain) => M(`서로 다른 공 ${i}개를 나누는 방법의 수는?`, N, 4, work, explain);
  const r = await post('quiz', { subject: '수학', unit: '집합의 분할', level: 'hard' }, [ok({ questions: [
    q(1, 'S(5,2)=2^4-1=15이므로 방법은 15가지', '방법은 15가지이므로 S(5,2)는 15예요'), // 겹치는 말
    q(2, '2^4-1=15가 나와요.', 'S(5,2) = (2^4-1)이 아니라 2^5이 아니라 15이에요. 다시 계산하면 15예요.'), // 혼잣말
    q(3, 'f(3)=5이고 f(5)=15이므로 15', 'f(3)=5이고 f(5)=15이에요.'), // 중간 값이 검산과 다름
    q(4, '음, 2×7+1=16', '2×7+1=16이에요.')] }), // 틀린 계산뿐
  V([[4, '15'], [4, '15'], [4, '15', { work: 'f(3)=2, f(5)=15' }], [4, '15', { work: '2×7+1=15' }]])]), e = r.body.questions.map(x => x.explain);
  assert.equal(e[0], 'S(5,2)=2^4-1=15이므로 방법은 15가지'); assert.equal(e[1], '2^4-1=15가 나와요.'); assert.equal(e[2], 'f(3)=2, f(5)=15'); assert.equal(e[3], '2×7+1=15'); assert.deepEqual(Object.keys(r.body.questions[0]), ['q', 'choices', 'answer', 'explain']);
  const s = await post('similar', { subject: '수학', q: 1, answer: '3', unit: '함수' }, [ok('f(2)의 값은?\n① 1 ② 2 ③ 7 ④ 4 ⑤ 5\n---\nf(2)=2×3+1=8, 잠깐 다시 계산하면 7이에요.\n검산: 7\n정답: ③'), V([[3, '7', { work: 'f(2)=2×3+1=7' }]])]); assert.match(s.body.text, /\n---\nf\(2\)=2×3\+1=7\n정답: ③ \(7\)$/);
});
await t('풀이: 숫자 계산 검사는 확실히 틀린 것만, 혼잣말 검사는 오답 설명을 건드리지 않음', async () => {
  for (const s of ['1) 2×3 = 6. 3+4 = 7.', '2^3=8이고 -2^2=-4, (-3)^2=9', '1,000×3=3,000', 'log_2 8+1=4', '5C2×3=30', '√2×3=3√2', '1/3=0.33', '7÷2=3, 나머지 1', '2a+3=7', '가로 3 × 세로 4 = 12', '10/10=1이에요', '1-2/11=9/11', '1+2+…+10=55', '2×(3+1)/4=2', '3!×2=12', '2:3 = 4:6', '1/2×6=3, 3×2=6', '5×4/2×1=10', '밑변 - 3×2 = 4', 'D/4 = 3^2 - 2·4 = 1', 'x^2-5x+6 = 0', '√(9+16) = 5', '10^-3 = 0.001', 'S_10 = 10(2+20)/2 = 110', '100×0.3 = 30%', '(-2)^2 - 4·1·3 = -8', '|2-5| = 3', 'P = 3/10 + 1/5 = 1/2']) assert.equal(I.sumsOk(s), true, s);
  for (const s of ['2×3+1=8', '값은 2^4-1=16이에요', 'f(3)=9-4=6', '1/2+1/3=2/5']) assert.equal(I.sumsOk(s), false, s);
  for (const s of ['부호를 잘못 계산하면 5가 나와요.', '실수하기 쉬워요.', '음수가 아니라 양수예요.', '정답이 아니다.', '흠집이 난 물건이에요.', '다시 확인해요.', '식을 다시 정리하면 x=2예요.']) assert.equal(I.talky(s), false, s);
  for (const s of ['A가 아니라 B가 아니라 C예요', '음, 15예요', '다시 계산하면 7이에요', '맞나?', '계산이 틀렸네요']) assert.equal(I.talky(s), true, s);
});

// ───── 5. 정답 자리 ─────
await t('정답 자리: 다섯 문항의 정답이 모두 ②여도 고르게 나눔. 보기 내용과 정답은 그대로', async () => {
  const sets = [['산화', '환원', '중화', '연소', '용해'], ['세포막', '핵', '리보솜', '액포', '엽록체'], ['질소', '산소', '수소', '헬륨', '탄소'], ['관성', '중력', '마찰력', '탄성력', '부력'], ['맨틀', '지각', '외핵', '내핵', '대기']], qs = sets.map((c, i) => M(`${i + 1}째 현상과 관계있는 것은?`, c, 2));
  const run = () => post('quiz', { subject: '통합과학', unit: '화학 변화', level: 'mid' }, [ok({ questions: qs }), V(sets.map(c => [2, c[1]]))]), r = await run(), out = r.body.questions;
  assert.deepEqual(out.map(x => x.answer).sort(), [1, 2, 3, 4, 5]); out.forEach((x, i) => { assert.equal(x.choices[x.answer - 1], sets[i][1]); assert.deepEqual([...x.choices].sort(), [...sets[i]].sort()); });
  assert.deepEqual((await run()).body.questions, out); assert.notDeepEqual(I.spread(qs, 1).map(x => x.answer), I.spread(qs, 7).map(x => x.answer)); // 씨앗이 같으면 같은 자리
});
await t('정답 자리: 크기 순 숫자, ㄱ·ㄴ 조합, 모두·없다, 번호를 가리키는 글은 그대로 둠', async () => {
  const W = ['고부', '공주', '한성', '평양', '의주'], keep = [M('값은?', ['1', '2', '3', '4', '5'], 2), M('연도는?', ['1884년', '1894년', '1895년', '1896년', '1897년'], 2), M('옳은 것은?', ['ㄱ', 'ㄴ', 'ㄱ, ㄴ', 'ㄴ, ㄷ', 'ㄱ, ㄴ, ㄷ'], 2), M('옳은 것은?', ['고부', '공주', '한성', '평양', '모두 맞다'], 2), M('해는?', ['x<2', 'x>3', '2<x<3', 'x≥4', '해가 없다'], 3), M('곳은?', W, 2, '', '③은 다른 사건이에요.'), M('곳은?', W, 2, '', '4번은 다른 사건이에요.')];
  for (const x of keep) { assert.equal(I.movable(x), false, x.choices.join()); for (const s of [1, 2, 3, 4]) assert.deepEqual(I.spread([x], s), [x]); }
  assert.equal(I.movable(M('곳은?', W, 2)), true); const mix = I.spread([keep[0], keep[1], M('곳은?', W, 2)], 3); assert.equal(mix[2].choices[mix[2].answer - 1], '공주'); assert.notEqual(mix[2].answer, 2);
});

// ───── 6. 머리말과 π ─────
await t('비슷한 문제: 머리말과 제목 줄을 지우고 pi·파이는 π로', async () => {
  const S = lead => `${lead}함수 y=sin 2x의 주기는?\n① pi/2 ② pi ③ 3pi/2 ④ 2pi ⑤ 3파이\n---\n주기는 2pi / 2 = 파이/1이에요.\n검산: 파이\n정답: ②`;
  for (const lead of ['삼각함수의 주기를 묻는 새로운 연습 문제를 만들어요.\n\n', '**연습 문제**\n', '문제: ', '주기 개념을 묻는 비슷한 문제를 만들었어요. ', '[연습 문제]\n\n']) { const r = await post('similar', { subject: '수학', q: 5, answer: '2', unit: '삼각함수' }, [ok(S(lead)), V([[2, 'π']])]); assert.match(r.body.text, /^함수 y=sin 2x의 주기는\?\n① π\/2 ② π ③ 3π\/2 ④ 2π ⑤ 3π\n---\n주기는 2π \/ 2 = π\/1이에요\.\n정답: ②/, r.body.text); }
  for (const s of ['파이 3개를 2명이 나눠 먹어요', '파이프의 길이', 'spin', '애플파이 2개', '사과 3개, 파이 2개']) assert.equal(A.piSign(s), s);
  const q = '문제를 만드는 기계가 3개 있다. 고르는 경우의 수는?', r = await post('similar', { subject: '수학', q: 5, answer: '2', unit: '경우의 수', short: true }, [ok(`${q}\n---\n3개예요.\n검산: 3\n정답: 3`), V([[[], '3']])]); assert.ok(r.body.text.startsWith(q)); // 문제 글은 지우지 않음
});

// ───── 검산을 못 했다는 표시 자리 ─────
await t('검산을 못 하면 접힌 풀이 속이 아니라 문제 바로 위에 적음. 확인 문항은 인쇄되는 부분 밖(맨 위)에 적음', async () => {
  const warn = '확인 필요: 이 문제는 정답을 검산하지 못했습니다', down = [no(503), no(503)], { parsePhoto } = await import('../public/js/domain/photo.js');
  const s = await post('similar', { subject: '수학', q: 1, answer: '3', unit: '함수' }, [ok('f(2)의 값은?\n① 1 ② 2 ③ 7 ④ 4 ⑤ 5\n---\n2×3+1=7\n검산: 7\n정답: ③'), ...down]); assert.equal(s.body.check, 'unchecked'); assert.ok(s.body.text.startsWith(warn)); assert.ok(!s.body.text.split('\n---\n')[1].includes(warn));
  // 검산도 못 했는데 풀이가 헤맨 글이면 표시를 붙여 보여 주지 않고 실패로 알려요
  const lost = await post('similar', { subject: '수학', q: 1, answer: '3', unit: '주기' }, [ok('실근의 합이 2π일 때 k의 값은?\n① 1 ② 2 ③ 3 ④ 4 ⑤ 5\n---\nk = 1이어야 해요. 조건에 맞지 않아요. 다시 계산하면, k = 2일 때를 확인해요.\n검산: 3\n정답: ③'), ...down]); assert.equal(lost.status, 502); assert.match(lost.body.error, /정답이 확실한 문제를 만들지 못했습니다/);
  const p = parsePhoto((await post('photosolve', { subject: '수학', mime: 'image/jpeg', image: '/9j/AAAA' }, [ok('문제: 최솟값\n**1. 단계별 풀이**: 1) 계산\n**2. 핵심 개념**: 꼭짓점\n검산: 12\n보기: ① 8 ② 10 ③ 12 ④ 14 ⑤ 16\n**정답**: ③\n===\n새 문제의 값은?\n① 5 ② 7 ③ 9 ④ 11 ⑤ 13\n---\n1) 계산\n검산: 7\n정답: ②'), ...down])).body.text); assert.ok(p.sim.startsWith(warn), p.sim); assert.match(p.sim, /\n새 문제의 값은\?/); assert.deepEqual([p.k, p.warn], ['3', false]);
  const m = await post('misread', { subject: '수학', grade: '고1', type: '이차부등식', q: '이차부등식 x^2-5x+6<0의 해는? ① x<2 ② x>3 ③ 2<x<3', right: 3, pick: 2, k: 6, n: 15 }, [ok('1. 왜 ②번에 끌렸을까:\n부호를 반대로 본 것 같습니다.\n2. 수업에서 짚을 말:\n2<x<3\n3. 확인 문항:\nx^2-x-2<0의 해는?\n① x<-1 ② -1<x<2 ③ x>2 ④ x<-1 또는 x>2 ⑤ 해가 없다\n---\n풀이: 인수분해해요.\n검산: -1<x<2\n정답: ②'), ...down]); assert.ok(m.body.text.startsWith(warn)); assert.ok(!m.body.text.split(/^\s*3\.\s*확인 문항\s*:?\s*/m)[1].includes('확인 필요')); // academy-crowd.js가 인쇄하는 부분
});

// ───── 7. 정답표만 읽기 ─────
await t('정답표 읽기: 유형을 잘못 적어도 단답형 답을 버리지 않고, 앱이 보낸 문항 수까지만 받음', async () => {
  const f = { files: [{ mime: 'image/jpeg', data: '/9j/' + 'A'.repeat(8) }], keyOnly: { subject: '수학', choice: '기하', q: 4, short: [3, 4] } }, x = (n, type, answer) => ({ n, type, choices: 5, points: 2, answer, unsure: false });
  const r = await post('omrscan', f, [ok({ questions: [x(1, 'mc', '3'), x(2, 'short', '④'), x(3, 'mc', '12'), x(4, 'short', '007'), x(5, 'mc', '1')] })]); assert.deepEqual(r.body.questions.map(q => [q.n, q.type, q.answer, q.unsure]), [[1, 'mc', '3', false], [2, 'short', '4', false], [3, 'short', '12', false], [4, 'short', '7', false]]); assert.match(ask(0), /선택과목: 기하[\s\S]*단답형은 3, 4번/);
  // 화면(exam/score-file.js)이 읽는 모양. 배열을 잘못 골랐어도 적힌 답이 남아서 layoutCheck가 알아채요
  const w = await post('omrscan', { files: [{ mime: 'image/jpeg', data: '/9j/' + 'B'.repeat(8) }], keyOnly: { subject: '수학', choice: '', q: 3, short: [3] } }, [ok({ questions: [x(1, 'mc', '3'), x(2, 'mc', '24'), x(3, 'short', '')] })]); assert.deepEqual(w.body.questions.map(q => q.answer), ['3', '24', '']); assert.equal(w.body.questions[2].unsure, true);
});
await t('이름 가운데가 로마자로 깨진 문항과 ㄱ·ㄴ 목록이 없는 "모두 고른 것" 문항은 버림. 영어·수학의 붙여 쓴 말은 그대로', async () => {
  const c = ['한성 조약', '텐진 조약', '시몬oseki 조약', '전주 화약', '강화도 조약'], q = '폐정 개혁을 합의한 조약은?', r = (x, subject) => I.ready({ answer: 4, ...x }, { subject, unit: '' });
  assert.equal(r({ q, choices: c }, '한국사'), null); assert.ok(r({ q, choices: c.map(v => v.replace('oseki', '')) }, '한국사')); assert.equal(r({ q: '시장 경제의 특징으로 옳은 것을 보기에서 모두 고른 것은?', choices: c }, '통합사회'), null);
  assert.equal(r({ q: '위험을 관리하는 방법 중 하나인 _____ 에 대한 설명으로 옳은 것은?', choices: c }, '통합사회'), null); assert.ok(r({ q: '_____ 에 들어갈 말로 옳은 것은?', choices: c.slice(0, 2).concat('가', '나', '다') }, '통합사회')); assert.ok(r({ q: 'I met a man _____ lives here.', choices: ['who', 'which', 'whose', 'whom', 'what'] }, '영어'));
  assert.ok(r({ q: '옳은 것을 보기에서 모두 고른 것은?\nㄱ. 가격이 오른다. ㄴ. 수요가 준다.', choices: ['ㄱ', 'ㄴ', 'ㄱ, ㄴ', 'ㄷ', 'ㄹ'] }, '통합사회')); assert.ok(r({ q: '동사run의 과거형은?', choices: ['ran', 'run', 'runs', 'runned', 'running'] }, '영어')); assert.ok(r({ q: '함수sin의 주기는?', choices: ['1', '2', '3', '4', '5'] }, '수학'));
});
console.log(fail ? `AI ITEM 실패 ${fail}` : `AI ITEM OK (${pass})`); if (fail) process.exit(1);
