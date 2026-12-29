import { ok } from './response-fixture.mjs';
process.env.AI_ALLOW_GUEST = '1';
// OpenAI 요청 흐름. 한도·출력 잘림·안전 기준·다시 풀기·이어 묻기·수업 메모.
// OpenAI는 가짜 fetch로 대신하고 바깥 요청은 하지 않아요. 실행: suneung-siljeon/ 에서 `node scripts/test-ai-flow.mjs`
import assert from 'node:assert/strict';
import {FIXTURE_AUTH,actorHeaders,fakeAuth} from './fixture-academy-api-auth.mjs';
Object.assign(process.env, { OPENAI_API_KEY: 'test', AI_PER_USER: '10', AI_DAILY_CAP: '300', AI_PER_IP: '60', ...FIXTURE_AUTH }); delete process.env.OPENAI_MODEL;
const MAIN = 'gpt-5.4-mini', IMG = { image: '/9j/abcd', mime: 'image/jpeg' };
let queue = [], sent = [], seq = 0, ver = 0;
globalThis.fetch = async (u, o) => { const auth=fakeAuth(u,o);if(auth)return auth;
  assert.equal(String(u), 'https://api.openai.com/v1/responses');
  sent.push(JSON.parse(o.body));
  const next = queue.shift(); assert.ok(next, 'OpenAI를 예상보다 많이 불렀어요'); return typeof next === 'function' ? next() : next;
};
const no = (status, body = {}) => new Response(JSON.stringify(body), { status });
let mod, h; const fresh = async () => { mod = await import(`../api/${process.env.AI_FILE || 'ai.js'}?f=${++ver}`); h = mod.default; };
const post = async (kind, payload, replies, uid = 'u' + ++seq) => {
  queue = replies; sent = []; const out = { headers: {} }, res = { setHeader(k, v) { out.headers[k] = v; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
  await h({ method: 'POST', headers: { 'x-md-ai':'openai-v1', ...actorHeaders(uid),'x-forwarded-for': uid === 'same' ? '9.9.9.9' : '1.2.3.' + (seq % 200) }, body: { kind, payload, uid } }, res); assert.equal(queue.length, 0, '덜 부름'); return out;
};
let pass = 0, fail = 0; const t = async (name, fn) => { await fresh(); try { await fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); } };
const Q = () => ({ subject: '국어', question: '질문 ' + ++seq });

await t('크레딧이나 요청 한도를 넘으면 다른 모델을 호출하지 않음', async () => {
  for (const code of ['credit_balance_exhausted','insufficient_quota','billing_hard_limit_reached']) {
    const r = await post('ask', Q(), [no(429, { error: { code } })]);
    assert.equal(r.status, 429); assert.equal(r.body.reason, 'all'); assert.match(r.body.error, /사용 한도/);
    assert.deepEqual(sent.map(x => x.model), [MAIN]);
  }
  const limited = await post('ask', Q(), [no(429)]); assert.match(limited.body.error, /잠시 뒤에/);
  for (const status of [404, 500, 503]) assert.equal((await post('ask', Q(), [no(status)])).status, 502);
});
await t('한도·고장으로 못 받은 답은 하루 횟수를 쓰지 않음', async () => {
  for (let i = 0; i < 12; i++) assert.equal((await post('ask', Q(), [no(429)], 'same')).status, 429);
  for (let i = 0; i < 10; i++) assert.equal((await post('ask', Q(), [ok('답')], 'same')).status, 200);
  assert.equal((await post('ask', Q(), [], 'same')).body.reason, 'user');
});
await t('풀이에 필요한 추론 단계와 출력 한도, 오류 시 재요청 금지', async () => {
  await post('ask', { ...Q(), subject: '수학' }, [ok('답')]); const g = sent[0];
  assert.equal(g.temperature, undefined); assert.deepEqual(g.reasoning, { effort: 'low' }); assert.ok(g.max_output_tokens >= 4000);
  await post('ask', Q(), [ok('답')]); assert.equal(sent[0].reasoning.effort, 'none');
  const r = await post('ask', { ...Q(), subject: '수학' }, [no(400)]); assert.equal(r.status, 502);
});
await t('잘린 글은 끝난 문장까지만 보이고 잘렸다고 알림. 서버에 저장하지 않음', async () => {
  const p = Q(), r = await post('ask', p, [ok('첫 문장입니다. 둘째 문장입니다. 셋째는 여기', 'max_output_tokens')]);
  assert.equal(r.body.text, '첫 문장입니다. 둘째 문장입니다.\n\n(답변이 길어 여기까지만 표시합니다.)'); assert.equal(r.body.cut, true);
  assert.equal((await post('ask', p, [ok('다시 받은 답')])).body.text, '다시 받은 답');
  const long = await post('ask', Q(), [ok('끝난 문장입니다. '.repeat(400))]); assert.ok(long.body.text.length < 2500 && long.body.text.endsWith('표시합니다.)') && !/끝난\n|문장\n/.test(long.body.text));
});
await t('안전 기준·거절·빈 답의 안내 구분', async () => {
  const a = await post('ask', Q(), [ok('쓰다 만 글', 'content_filter')]); assert.equal(a.status, 422); assert.match(a.body.error, /안전 기준/);
  assert.equal((await post('ask', Q(), [ok('', 'refusal')])).status, 422);
  assert.equal((await post('ask', Q(), [no(400, { error: { code: 'content_policy_violation' } })])).status, 422);
  assert.match((await post('ask', Q(), [ok('')])).body.error, /빈 답변/); assert.match((await post('ask', Q(), [ok('', 'max_output_tokens'), ok('', 'max_output_tokens')])).body.error, /길어 끝까지/);
  const m = await post('mental', { text: '모의고사가 걱정돼요' }, [ok('', 'content_filter')]); assert.equal(m.status, 200); assert.ok(m.body.crisis && /109/.test(m.body.text));
});
await t('JSON이 잘리면: 카드는 끝까지 적힌 것만, 시험지 OMR은 다시 부르고 그래도 잘리면 실패로 알림', async () => {
  const cut = '{"cards":[{"front":"가","back":"1"},{"front":"나","back":"2"},{"front":"다';
  assert.equal((await post('cards', { subject: '국어', text: '내용' + ++seq }, [ok(cut, 'max_output_tokens')])).body.cards.length, 2);
  const f = { files: [{ mime: 'image/jpeg', data: '/9j/AAA=' }] }, half = '{"questions":[{"n":1,"type":"mc","answer":"3"},{"n":2,"ty', all = '{"questions":[{"n":1,"type":"mc","answer":"3"},{"n":2,"type":"mc","answer":"1"}]}';
  const r = await post('omrscan', f, [ok(half, 'max_output_tokens'), ok(all)]); assert.equal(r.body.questions.length, 2); assert.ok(sent[1].max_output_tokens > sent[0].max_output_tokens); assert.equal(sent[0].text.format.type, 'json_schema');
  const bad = await post('omrscan', { files: [{ mime: 'image/jpeg', data: '/9j/BBBB' }] }, [ok(half, 'max_output_tokens'), ok(half, 'max_output_tokens')]); assert.equal(bad.status, 502); assert.match(bad.body.error, /길어/);
});
const solve = (v, ans) => `문제: 최솟값\n**1. 단계별 풀이**: 1) 계산\n**2. 핵심 개념**: 꼭짓점\n검산: ${v}\n보기: ① 8 ② 10 ③ 12 ④ 14 ⑤ 16\n**정답**: ${ans}\n===\n새 문제 ① 5 ② 7 ③ 9 ④ 11 ⑤ 13\n---\n1) 계산\n검산: 7\n정답: ②`;
// 검산 답: 문항마다 맞는 보기 번호와 값
const V = (...a) => ok(JSON.stringify({ items: a.map(([right, value], i) => ({ n: i + 1, work: '다시 풂', value, right: [right], fit: true })) }));
await t('사진 풀이: 풀이와 정답이 어긋나면 한 번만 다시 풀고, 그래도 어긋나면 확인 안내', async () => {
  const p = () => ({ subject: '수학', mime: 'image/jpeg', image: '/9j/' + 'a'.repeat(4 * ++seq) });
  const one = await post('photosolve', p(), [ok(solve('12', '③')), V([2, '7'])]); assert.equal(one.body.check, undefined); assert.ok(!/검산|보기:/.test(one.body.text));
  const two = await post('photosolve', p(), [ok(solve('14', '③')), ok(solve('14', '④')), V([2, '7'])]); assert.equal(two.body.check, undefined); assert.match(two.body.text, /\*\*정답\*\*: ④ \(14\)/); assert.deepEqual(sent[1].reasoning, { effort: 'medium' });
  const three = await post('photosolve', p(), [ok(solve('13', '③')), ok(solve('13', '③')), V([2, '7'])]); assert.equal(three.body.check, 'none'); assert.match(three.body.text, /확인 필요/);
  const four = await post('photosolve', p(), [ok(solve('14', '③')), no(503)]); assert.equal(four.status, 200); assert.equal(four.body.check, 'other'); // 다시 부르기가 안 되면 먼저 받은 답에 안내를 붙여요
});
await t('오답 해설: 채점에 쓴 정답과 두 번 다 다르면 정답표를 확인하라고 알림', async () => {
  const s = n => `**1. 단계별 풀이**: 계산\n검산: 12\n보기: ① 8 ② 10 ③ 12 ④ 14 ⑤ 16\n정답: ${n}\n---\n정답: ①`, p = a => ({ subject: '수학', q: 3, mine: '1', answer: a, ...IMG, memo: 'm' + ++seq });
  const r = await post('explain', p('2'), [ok(s('③')), ok(s('③'))]); assert.equal(r.body.check, 'key'); assert.match(r.body.text, /^확인 필요: 이 풀이의 답\(③\)이 채점에 쓴 정답\(②\)과 다릅니다\. 다시 풀어도 같은 답이 나왔습니다/);
  assert.equal((await post('explain', p('3'), [ok(s('③'))])).body.check, undefined);
  assert.equal((await post('explain', { subject: '수학', q: 3, mine: '1', answer: '3' }, [ok('흔한 실수입니다. 정답: ②를 고르는 경우')])).body.check, undefined); // 사진이 없으면 견주지 않아요
});
const item = (value, answer, n = ++seq) => ({ q: `문제 ${n}`, choices: ['8', '10', '12', '14', '16'], work: '계산', value, answer, explain: '해설' });
await t('재시험: 번호를 잘못 옮긴 정답은 고치고, 보기에 없는 값은 버림', async () => {
  const qs = [item('12', 3), item('14', 3), item('13', 3), item('$10$', 2), item('8', 1)];
  const s = await post('retest', { subject: '수학', types: ['함수' + ++seq] }, [ok(JSON.stringify({ questions: qs })), V([3, '12'], [4, '14'], [2, '10'], [1, '8'])]); assert.match(s.body.text, /2번 정답 ④/); assert.equal((s.body.text.match(/번 정답/g) || []).length, 4);
  const bad = [item('13', 3), item('15', 3), item('12', 3)], again = await post('retest', { subject: '수학', types: ['함수' + ++seq] }, [ok(JSON.stringify({ questions: bad })), V([3, '12']), ok(JSON.stringify({ questions: qs })), V([3, '12'], [4, '14'], [2, '10'], [1, '8'])]); assert.equal(again.status, 200);
  const en = [1, 2, 3].map(i => ({ q: `She paid $5 for the ___. (${i})`, choices: ['book', 'books', 'booked', 'booking', 'to book'], work: '단수 명사', value: 'book', answer: 1 })); assert.match((await post('retest', { subject: '영어', types: ['명사' + ++seq] }, [ok(JSON.stringify({ questions: en })), V([1, 'book'], [1, 'book'], [1, 'book'])])).body.text, /paid \$5 for/);
});
await t('비슷한 문제: 정답 부분이 없으면 다시 부르고, 그래도 없으면 실패로 알림', async () => {
  const p = () => ({ subject: '수학', q: ++seq, answer: '3', unit: '함수' });
  assert.equal((await post('similar', p(), [ok('문제만 있음'), ok('문제 ① 1 ② 2 ③ 3 ④ 4 ⑤ 5\n---\n풀이\n검산: 4\n정답: ④'), V([4, '4'])])).body.text, '문제 ① 1 ② 2 ③ 3 ④ 4 ⑤ 5\n---\n풀이\n정답: ④ (4)');
  assert.equal((await post('similar', p(), [ok('문제만'), ok('문제만')])).status, 502);
});
await t('이어 묻기: 직전 질문·답과 이번 질문만 보내고, 연락처는 가림', async () => {
  const r = await post('follow', { subject: '수학', topic: '이차함수 최솟값', prev: '1) 식을 세워요. 2) 완전제곱식으로 바꿔요. ' + '가'.repeat(5000), q: '2)번이 이해가 안 돼요. 010-1234-5678 a.b@test.com', hist: [{ q: 'q1', a: 'a1' }, { q: 'q2', a: 'a2' }, { q: 'q3', a: 'a3' }] }, [ok('2)번은 $x^{2}$ 이야기예요.')]);
  assert.equal(r.body.text, '2)번은 x^2 이야기예요.'); const s = sent[0].input[0].content[0].text; assert.ok(/2\)번이 이해가 안 돼요/.test(s) && /이차함수 최솟값/.test(s)); assert.ok(!/1234|test\.com/.test(s)); assert.ok(!/q1/.test(s) && /q2/.test(s) && /q3/.test(s)); assert.ok(s.length < 5000);
  for (const bad of [{ q: '왜요?' }, { prev: '앞에서 준 긴 답입니다.' }, {}]) { const e = await post('follow', bad, []); assert.equal(e.status, 400); assert.match(e.body.error, /이어서 물을/); }
});
await t('수업 메모: 보낸 문항 번호에 붙은 말만 받고, 빈 요청은 부르지 않음', async () => {
  const p = { subject: '수학', grade: '고1', n: 20, min: 50, items: [{ q: 12, t: '이차함수 y=x^2-4x+3의 최솟값은?', rate: 25, type: '이차함수', ans: 3, pick: 4, share: 45, min: 6, name: '홍길동' }, { q: 7, t: '주사위를 두 번 던질 때 합이 7일 확률은?', rate: 40, type: '확률', min: 5 }, { q: 8, rate: 30, type: '글 없는 문항', min: 5 }], home: [{ q: 3, rate: 60, type: '집합' }] };
  const r = await post('lesson', p, [ok(JSON.stringify({ open: '오답을 고른 까닭부터 묻습니다.', items: [{ q: 12, say: '꼭짓점의 뜻' }, { q: 99, say: '없는 문항' }, { q: 12, say: '중복' }, { q: 7, say: '$\\frac{1}{2}$의 뜻' }], home: '3번은 풀이까지 적어 옵니다.' }))]);
  assert.deepEqual(r.body.items, [{ q: 12, say: '꼭짓점의 뜻' }, { q: 7, say: '1/2의 뜻' }]); const s = sent[0].input[0].content[0].text; assert.ok(/\[12번\] 유형 이차함수, 정답률 25%, 정답 ③, ④를 고른 학생 45%, 6분\n문항 글: 이차함수 y=x\^2-4x\+3의 최솟값은\?/.test(s) && !/홍길동|글 없는 문항/.test(s));
  const vague = await post('lesson', { ...p, min: 80 }, [ok(JSON.stringify({ open: '', items: [{ q: 12, say: '이차함수 개념을 다시 점검' }, { q: 7, say: '합이 7인 순서쌍을 빠짐없이 세는지 확인' }], home: '' }))]); assert.deepEqual(vague.body.items.map(x => x.q), [7]); // 어느 문항에나 맞는 빈말은 빼요
  const none = await post('lesson', { ...p, items: [{ q: 12, rate: 25, type: '이차함수', min: 6 }] }, []); assert.equal(none.status, 400); assert.match(none.body.error, /문항 글이 있어야/);
  assert.equal((await post('lesson', { items: [] }, [])).status, 400);
});
console.log(fail ? `AI FLOW 실패 ${fail}` : `AI FLOW OK (${pass})`); if (fail) process.exit(1);
