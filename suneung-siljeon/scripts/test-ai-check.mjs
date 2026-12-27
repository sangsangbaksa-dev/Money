// AI가 만든 문항의 정답 검산(api/_check.js) 테스트: 비슷한 문제·확인 문항·사진 풀이의 연습 문제·재시험·퀴즈, 오타, 하루 몫
// Gemini는 가짜 fetch로 대신하고 바깥 요청은 하지 않아요. 실행: suneung-siljeon/ 에서 `node scripts/test-ai-check.mjs`
import assert from 'node:assert/strict';
import {FIXTURE_AUTH,actorHeaders,fakeAuth} from './fixture-academy-api-auth.mjs';
Object.assign(process.env, { GEMINI_API_KEY: 'test', AI_PER_USER: '10', AI_DAILY_CAP: '300', AI_PER_IP: '900', ...FIXTURE_AUTH }); delete process.env.GEMINI_MODEL;
let queue = [], sent = [], seq = 0, ver = 0;
globalThis.fetch = async (u, o) => { const auth=fakeAuth(u,o);if(auth)return auth; assert.equal(new URL(String(u)).hostname, 'generativelanguage.googleapis.com'); sent.push(JSON.parse(o.body)); const next = queue.shift(); assert.ok(next, 'Gemini를 예상보다 많이 불렀어요'); return next; };
const ok = v => new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: typeof v === 'string' ? v : JSON.stringify(v) }] } }] })), no = status => new Response('{}', { status });
let mod, h; const fresh = async (env = {}) => { Object.assign(process.env, env); mod = await import(`../api/ai.js?c=${++ver}`); h = mod.default; };
const post = async (kind, payload, replies, uid = 'u' + ++seq) => { queue = replies; sent = []; const out = { headers: {} }, res = { setHeader(k, v) { out.headers[k] = v; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } }; await h({ method: 'POST', headers: { ...actorHeaders(uid),'x-forwarded-for': '1.2.3.4' }, body: { kind, payload, uid } }, res); assert.equal(queue.length, 0, '덜 부름'); return out; };
const ask = i => sent[i].contents[0].parts.at(-1).text;
// 검산 답: [맞는 보기 번호들, 값, 더 넣을 것]
const V = (rows, typos = []) => ok({ items: rows.map(([right, value = '', more = {}], i) => ({ n: i + 1, work: '다시 풂', value, right: [].concat(right), fit: true, leak: false, ...more })), typos });
let pass = 0, fail = 0; const t = async (name, fn) => { try { await fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}: ${String(e.message).split('\n').slice(0, 5).join(' ')}`); } };
await fresh();

// ───── 비슷한 문제 ─────
const sim = () => ({ subject: '수학', q: 23, answer: '4', unit: '여사건의 확률', n: ++seq });
// 실제 호출: 답이 1(⑤)인데 ④ 9/10을 답이라고 함. 자기 풀이 안에서는 앞뒤가 맞아 보여서 예전에는 못 잡았어요
const WRONG = '흰 공 2개와 검은 공 3개에서 3개를 꺼낼 때 검은 공이 적어도 1개일 확률은?\n① 3/5 ② 7/10 ③ 4/5 ④ 9/10 ⑤ 1\n---\n1) 모두 흰 공일 확률을 빼요. 10/10=1이에요.\n검산: 9/10\n정답: ④', RIGHT = '동전 2개를 던질 때 앞면이 적어도 1개일 확률은?\n① 1/4 ② 1/2 ③ 3/4 ④ 2/3 ⑤ 1\n---\n1) 1-1/4=3/4이에요.\n검산: 3/4\n정답: ③';
await t('비슷한 문제: 답을 가리고 다시 풀어 어긋나면 한 번 다시 만듦', async () => {
  const r = await post('similar', sim(), [ok(WRONG), V([[5, '1']]), ok(RIGHT), V([[3, '3/4']])]); assert.equal(r.status, 200); assert.match(r.body.text, /^동전 2개[\s\S]*정답: ③ \(3\/4\)$/); assert.equal(r.body.check, undefined); assert.match(r.headers['X-AI'], /calls=4 .*check=0\/1\+1\/1/);
  assert.ok(/검은 공이 적어도 1개일 확률은\?\n1\) 3\/5/.test(ask(1)) && !/정답: ④|검산: 9\/10|모두 흰 공일/.test(ask(1)), ask(1)); assert.match(ask(2), /^앞에서 만든 연습 문제는[^\n]*흰 공 2개와/);
});
await t('비슷한 문제: 두 번 다 어긋나면 틀린 문제를 보여 주지 않고 알림. 횟수는 줄지 않음', async () => {
  for (let i = 0; i < 11; i++) { const r = await post('similar', sim(), [ok(WRONG), V([[5, '1']]), ok(WRONG), V([[5, '1']])], 'same'); assert.equal(r.status, 502); assert.match(r.body.error, /정답이 확실한 문제를 만들지 못했습니다\. 사용 횟수는 줄지 않았으니/); assert.ok(!/9\/10/.test(JSON.stringify(r.body))); }
  const self = await post('similar', sim(), [ok(WRONG.replace('검산: 9/10', '검산: 1')), ok(RIGHT), V([[3, '3/4']])]); assert.equal(self.status, 200); assert.equal(sent.length, 3); // 풀이의 값부터 어긋났으면 검산을 부르지 않고 바로 다시 만들어요
});
await t('비슷한 문제: 검산을 못 했으면 못 했다고 적음. 단답형은 값으로 견줌', async () => {
  const r = await post('similar', sim(), [ok(RIGHT), no(429), no(429)]); assert.equal(r.status, 200); assert.equal(r.body.check, 'unchecked'); assert.match(r.body.text, /^확인 필요: 이 문제는 정답을 검산하지 못했습니다[^\n]*\n\n동전 2개[\s\S]*\n---\n1\) 1-1\/4/);
  const S = a => `x^2=${a * a}을 만족하는 자연수 x는?\n---\n풀이예요.\n검산: ${a}\n정답: ${a}`, s = await post('similar', { ...sim(), short: true }, [ok(S(12)), V([[[], '12']])]); assert.ok(s.body.text.endsWith('정답: 12')); assert.match(ask(1), /보기가 없는 문제는 빈 배열로/);
  assert.equal((await post('similar', { ...sim(), short: true }, [ok(S(12)), V([[[], '13']]), ok(S(12)), V([[[], '14']])])).status, 502);
});

// ───── 같은 오답(확인 문항) ─────
const mis = () => ({ subject: '수학', grade: '고1', type: '이차부등식', q: '이차부등식 x^2-5x+6<0의 해는? ① x<2 ② x>3 ③ 2<x<3 ④ x<2 또는 x>3 ⑤ 해가 없다', right: 3, pick: 4, k: 6, n: 15 + ++seq });
const MIS = (sol, ans = '②') => `1. 왜 ④번에 끌렸을까:\n부등호를 반대로 본 것 같습니다.\n2. 수업에서 짚을 말:\n(x-2)(x-3)<0이면 2<x<3\n3. 확인 문항:\nx^2-x-2<0의 해는?\n① x<-1 ② -1<x<2 ③ x>2 ④ x<-1 또는 x>2 ⑤ 해가 없다\n---\n${sol}검산: -1<x<2\n정답: ${ans}`;
await t('확인 문항: 틀 글자를 요청에서 빼고, 나와도 지움. 검산에는 확인 문항만 보냄', async () => {
  const r = await post('misread', mis(), [ok(MIS('(확인 문항의 한 줄 풀이)\n')), V([[2, '-1<x<2']])]); assert.ok(!/한 줄 풀이|\(나온 값만\)/.test(ask(0))); assert.ok(!/한 줄 풀이|검산/.test(r.body.text), r.body.text); assert.match(r.body.text, /⑤ 해가 없다\n---\n정답: ② \(-1<x<2\)$/);
  assert.ok(/\[1\] x\^2-x-2<0의 해는\?\n1\) x<-1/.test(ask(1)) && !/끌렸을까|부등호를 반대로|수업에서/.test(ask(1)), ask(1));
  for (const s of ['정답은 ①~⑤ 중 하나 고르는 문항이에요.', '숫자 하나 차이로 갈려요.']) assert.equal((await post('ask', { subject: '국어', question: s }, [ok(s)])).body.text, s); // 문장 속 말은 그대로
});
await t('확인 문항: 두 번 다 어긋나면 그 문항만 빼고 나머지는 보여 줌', async () => {
  const r = await post('misread', mis(), [ok(MIS('풀이: 인수분해\n', '④')), ok(MIS('풀이: 인수분해\n')), V([[4, 'x<-1 또는 x>2']])]); assert.equal(r.status, 200); assert.equal(r.body.check, 'dropped');
  assert.ok(/2\. 수업에서 짚을 말:\n\(x-2\)/.test(r.body.text) && !/3\. 확인 문항|정답:|①/.test(r.body.text)); assert.match(r.body.text, /확인 문항은 정답이 확실하지 않아 넣지 않았습니다/);
});

// ───── 사진 풀이·오답 해설의 연습 문제 ─────
const { parsePhoto } = await import('../public/js/domain/photo.js'), img = () => ({ mime: 'image/jpeg', image: '/9j/' + 'a'.repeat(4 * ++seq) });
const PH = '문제: 최솟값\n**1. 단계별 풀이**: 1) 계산\n**2. 핵심 개념**: 꼭짓점\n검산: 12\n보기: ① 8 ② 10 ③ 12 ④ 14 ⑤ 16\n**정답**: ③\n===\n새 문제의 값은?\n① 5 ② 7 ③ 9 ④ 11 ⑤ 13\n---\n1) 계산\n검산: 7\n정답: ②';
await t('사진 풀이: 연습 문제가 어긋나면 풀이는 두고 연습 문제만 뺌. 더 만들지 않음', async () => {
  const good = await post('photosolve', { subject: '수학', ...img() }, [ok(PH), V([[2, '7']])]); assert.match(good.body.text, /===\n새 문제의 값은\?/); assert.deepEqual(sent[1].generationConfig.thinkingConfig, { thinkingLevel: 'low' });
  const r = await post('photosolve', { subject: '수학', ...img() }, [ok(PH), V([[4, '11']])]); assert.equal(r.status, 200); assert.ok(!/새 문제|===/.test(r.body.text)); const p = parsePhoto(r.body.text); assert.deepEqual([p.k, p.sim, p.warn], ['3', '', false]); assert.match(p.solve, /연습 문제는 정답이 확실하지 않아/);
  assert.equal((await post('photosolve', { subject: '수학', ...img() }, [ok('수학 문제를 읽지 못했습니다')])).body.text, '수학 문제를 읽지 못했습니다');
});
await t('오답 해설: 사진이 있을 때만 연습 문제를 검산하고, 어긋나면 그 문제만 뺌', async () => {
  const E = '**1. 단계별 풀이**: 계산\n검산: 12\n보기: ① 8 ② 10 ③ 12 ④ 14 ⑤ 16\n정답: ③\n**2. 핵심 개념**: 꼭짓점\n**3. 함정**: 부호\n**4. 비슷한 연습 문제**: 새 문제의 값은?\n① 5 ② 7 ③ 9 ④ 11 ⑤ 13\n---\n계산이에요.\n정답: ②', p = () => ({ subject: '수학', q: 3, mine: '1', answer: '3', ...img() });
  assert.match((await post('explain', p(), [ok(E), V([[2, '7']])])).body.text, /새 문제의 값은\?[\s\S]*\n---\n계산이에요/); assert.ok(ask(1).includes('[1] 새 문제의 값은?\n1) 5'));
  const r = await post('explain', p(), [ok(E), V([[1, '5']])]); assert.ok(/\*\*3\. 함정\*\*: 부호\n\n비슷한 연습 문제는/.test(r.body.text) && !/새 문제|---/.test(r.body.text), r.body.text);
  const head = await post('explain', p(), [ok(E.replace('4. 비슷한', '비슷한')), V([[1, '5']])]); assert.ok(!/새 문제/.test(head.body.text)); // 제목 번호를 빼먹은 답
  assert.equal((await post('explain', { subject: '수학', q: ++seq, mine: '1', answer: '3' }, [ok('점검할 것이에요.')])).status, 200);
});

// ───── 재시험 ─────
const rt = (i, value = '12', answer = 3) => ({ q: `문제 ${i}의 값은?`, work: '계산이에요', value, choices: ['8', '10', '12', '14', '16'], answer }), types = () => ({ subject: '수학', types: ['이차함수' + ++seq] });
await t('재시험: 다시 풀어 어긋난 문항은 빼고 보냄. 보기보다 풀이를 먼저 쓰게 함', async () => {
  const r = await post('retest', types(), [ok({ questions: [1, 2, 3, 4, 5, 6].map(i => rt(i)) }), V([[3, '12'], [4, '14'], [3, '12'], [[], '13'], [3, '12'], [3, '12']])]); const [q, a] = r.body.text.split('\n---\n'); assert.equal((q.match(/의 값은\?/g) || []).length, 4); assert.ok(!/문제 [24]의/.test(q)); assert.match(a, /^다시 풀었을 때 답이 어긋난 문항은 빼고 4문항만 넣었습니다\.\n1번 정답 ③  계산이에요\n/); assert.match(r.headers['X-AI'], /check=4\/6/);
  assert.deepEqual(Object.keys(sent[0].generationConfig.responseSchema.properties.questions.items.properties), ['q', 'work', 'value', 'choices', 'answer']); assert.ok(!/"answer"|계산이에요/.test(ask(1)));
  const full = await post('retest', types(), [ok({ questions: [1, 2, 3, 4, 5, 6].map(i => rt(i)) }), V(Array(6).fill([3, '12']))]); assert.equal((full.body.text.match(/번 정답/g) || []).length, 5); assert.ok(full.body.text.includes('\n---\n1번 정답'));
});
await t('재시험: 모자라면 한 번 더 만들고, 그래도 확실한 문항이 없으면 만들지 못했다고 알림', async () => {
  const r = await post('retest', types(), [ok({ questions: [rt(1), rt(2), rt(3)] }), V([[3, '12'], [4, '14'], [4, '14']]), ok({ questions: [rt(4), rt(5)] }), V([[3, '12'], [3, '12']])]); assert.equal((r.body.text.match(/번 정답/g) || []).length, 3); assert.match(ask(2), /앞에서 만든 문항[^\n]*\n- 문제 1의/);
  const bad = await post('retest', types(), [ok({ questions: [rt(1), rt(2)] }), V([[4, '14'], [4, '14']]), ok({ questions: [rt(4), rt(5)] }), V([[4, '14'], [4, '14']])]); assert.equal(bad.status, 502); assert.match(bad.body.error, /정답이 확실한 문항을 만들지 못했습니다/);
  const un = await post('retest', types(), [ok({ questions: [rt(1), rt(2), rt(3)] }), no(503), no(503)]); assert.equal(un.body.check, 'unchecked'); assert.match(un.body.text, /\n---\n검산을 마치지 못한 문항입니다\. 나눠 주기 전에/);
});

// ───── 퀴즈: 답이 드러난 문항, 오타 ─────
const K = (q, choices, answer, explain) => ({ q, work: '근거', value: choices[answer - 1], choices, answer, explain }), kr = () => ({ subject: '한국사', unit: '동학 농민 운동', level: 'mid', n: ++seq });
const KQ = [K('농민군이 전라도에 세운 자치 기구는?', ['집강소', '도병마사', '비변사', '통리기무아문', '군국기무처'], 1, '농민군은 집소와 함께 폐정 개혁을 실천했어요.'), K('봉기가 처음 일어난 곳은?', ['고부', '공주', '한성', '평양', '의주'], 1, '반란이 시작된 곳은 고부이에요. 탐오의 수탈이 원인이었어요.'), K('갑신정변을 일으킨 세력이 일으킨 사건은 갑신정변인데, 이 사건은?', ['갑신정변', '임오군란', '을미사변', '아관파천', '갑오개혁'], 1, '급진 개화파가 일으켰어요.'), K('전투에서 진 곳은?', ['우금치', '황토현', '황룡촌', '전주성', '백산'], 1, '공주 우금치에서 졌어요.')];
await t('퀴즈: 글에 답이 드러난 문항은 다른 문항이 넉넉하면 빼고, 모자라면 다시 만들지 않고 둠', async () => {
  const r = await post('quiz', kr(), [ok({ questions: KQ }), V([[1, '집강소'], [1, '고부'], [1, '갑신정변'], [1, '우금치']])]); assert.equal(r.body.questions.length, 3); assert.ok(!r.body.questions.some(x => x.q.startsWith('갑신정변')));
  const told = await post('quiz', kr(), [ok({ questions: KQ }), V([[1, '집강소'], [1, '고부'], [1, '갑신정변'], [1, '우금치', { leak: true }]])]); assert.equal(told.body.questions.length, 4); assert.equal(sent.length, 2); assert.match(ask(0), /답이 되는 말은 이 문제나 다른 문제의 글에 쓰지 않아요/);
});
await t('퀴즈: 이에요·예요는 규칙으로, 글자가 빠진 낱말은 검산이 알려 준 대로 고침. 뜻이 바뀌는 고침은 쓰지 않음', async () => {
  const typos = [{ wrong: '집소와', right: '집강소와' }, { wrong: '탐오', right: '탐관오리' }, { wrong: '공주', right: '전주' }, { wrong: '고부', right: '고부군' }, { wrong: '실천', right: '실천 못' }];
  const r = await post('quiz', kr(), [ok({ questions: KQ }), V([[1, '집강소'], [1, '고부'], [1, '갑신정변'], [1, '우금치']], typos)]), e = r.body.questions.map(x => x.explain); assert.deepEqual(e, ['농민군은 집강소와 함께 폐정 개혁을 실천했어요.', '반란이 시작된 곳은 고부예요. 탐관오리의 수탈이 원인이었어요.', '공주 우금치에서 졌어요.']); assert.equal(r.body.questions[1].choices[r.body.questions[1].answer - 1], '고부');
  const words = /이 낱말들도 함께 봐요: ([^\n]+)/.exec(ask(1))[1]; assert.ok(/집소와/.test(words) && /탐오의/.test(words) && !/우금치|고부/.test(words), words); // 보기나 문제에 있는 말은 답을 짐작하게 해서 빼요
  const { fixEnd } = await import('../api/_voice.js'); for (const [a, b] of [['차이에요', '차이예요'], ['역사이에요', '역사예요'], ['하나이에요', '하나예요'], ['값예요.', '값이에요.'], ['거에요', '거예요'], ['아니예요', '아니에요'], ['고양이에요', '고양이에요'], ['2/11이에요', '2/11이에요'], ["'고부이에요'는 틀린 맞춤법", "'고부이에요'는 틀린 맞춤법"]]) assert.equal(fixEnd(a), b);
});
await t('단어장: 뜻을 두 번 쓰게 해 글자가 빠진 쪽을 고침', async () => {
  const w = (word, meaning, again) => ({ word, meaning, example: 'An example.', exampleKo: '예문이에요.', again }), r = await post('vocab', { text: '태도 ' + ++seq }, [ok({ words: [w('reluctant', '마 내키지 않는', '마음 내키지 않는'), w('admit', '인정하다', '인정하지 않다'), w('possible', '가능한', '불가능한'), w('endorse', '지지하다', '')] })]);
  assert.deepEqual(r.body.words.map(x => x.meaning), ['마음 내키지 않는', '인정하다', '가능한', '지지하다']); assert.deepEqual(Object.keys(r.body.words[0]), ['word', 'meaning', 'example', 'exampleKo']);
});

// ───── 하루 몫 ─────
await t('검산은 학생들의 전체 몫을 쓰지 않음. 검산 몫이 다 차면 검산 없이 답함', async () => {
  await fresh({ AI_DAILY_CAP: '5', AI_MORE_CAP: '2' });
  for (let i = 0; i < 5; i++) { const r = await post('similar', sim(), i < 2 ? [ok(RIGHT), V([[3, '3/4']])] : [ok(RIGHT)]); assert.equal(r.status, 200); assert.equal(r.body.check, i < 2 ? undefined : 'unchecked'); }
  const r = await post('similar', sim(), []); assert.equal(r.status, 429); assert.equal(r.body.reason, 'all'); assert.match(r.body.error, /밤 12시 이후/);
});
console.log(fail ? `AI CHECK 실패 ${fail}` : `AI CHECK OK (${pass})`); if (fail) process.exit(1);
