// AI 2차(실제 호출에서 나온 문제) 테스트: 퀴즈 검산, 말투, 문항 영역, 분 표기, 날짜별 계획, 오개념 풀이의 지시문, 지문 단어
// Gemini는 가짜 fetch로 대신하고 바깥 요청은 하지 않아요. 실행: suneung-siljeon/ 에서 `node scripts/test-ai-quiz.mjs`
import assert from 'node:assert/strict';
import {FIXTURE_AUTH,actorHeaders,fakeAuth} from './fixture-academy-api-auth.mjs';
Object.assign(process.env, { GEMINI_API_KEY: 'test', AI_PER_USER: '50', AI_DAILY_CAP: '900', AI_PER_IP: '900', ...FIXTURE_AUTH }); delete process.env.GEMINI_MODEL;
let queue = [], sent = [], seq = 0;
globalThis.fetch = async (u, o) => { const auth=fakeAuth(u,o);if(auth)return auth; assert.equal(new URL(String(u)).hostname, 'generativelanguage.googleapis.com'); sent.push(JSON.parse(o.body)); const next = queue.shift(); assert.ok(next, 'Gemini를 예상보다 많이 불렀어요'); return typeof next === 'function' ? next() : next; };
const ok = (v, finishReason = 'STOP') => new Response(JSON.stringify({ candidates: [{ finishReason, content: { parts: [{ text: typeof v === 'string' ? v : JSON.stringify(v) }] } }] })), no = status => new Response('{}', { status });
const { default: h, build } = await import('../api/ai.js');
const post = async (kind, payload, replies) => { queue = replies; sent = []; const out = { headers: {} }, res = { setHeader(k, v) { out.headers[k] = v; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } }; await h({ method: 'POST', headers: { 'x-forwarded-for': '1.2.3.4',...(kind==='misread'?actorHeaders('quiz-misread-fixture'):{}) }, body: { kind, payload, uid: 'u' + ++seq } }, res); out.left = queue.length; return out; };
const ask = i => sent[i].contents[0].parts.at(-1).text, text = (kind, p, ...reply) => post(kind, { ...p, seq: ++seq }, reply.map(x => ok(x))).then(r => r.body.text);
let pass = 0, fail = 0; const t = async (name, fn) => { try { await fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}: ${String(e.message).split('\n').slice(0, 4).join(' ')}`); } };

// ───── 1. 개념 퀴즈 ─────
const M = (q, choices, value, answer, work = 't로 놓고 정리', explain = '2^x=t로 놓으면 t^2-2t+3이라서 값이 나와요.') => ({ q, work, value, choices, answer, explain });
const V = (n, right, value = '', fit = true) => ({ n, work: '다시 풂', value, right, fit });
const good = i => M(`2^x=${2 ** (i + 1)}일 때 x의 값은?`, ['1', '2', '3', '4', '5'], String(i + 1), i + 1), math = () => ({ subject: '수학', unit: '지수함수와 로그함수', level: 'hard', seed: ++seq });
// 실제 호출에서 나온 문항
const SUM13 = v => M('4^x-2^(x+1)+3, 0<=x<=2 의 최댓값과 최솟값의 합은?', ['5', '6', '7', '8', '9'], v, 3), MOVE5 = M('a^x를 y축 대칭 후 m 평행이동하면 (1/3)^(x-2)일 때 a+m은?', ['4/3', '5/3', '2', '7/3', '8/3'], '5', 3), PQ = M('log_2 x와 log_2(8-x)의 그래프에서 PQ의 최댓값은?', ['1', '2', '3', '4', '6'], '3', 3);
await t('풀이 → 값 → 보기 → 정답 차례로 쓰게 하고, 검산에는 정답을 알려 주지 않음', async () => {
  const r = await post('quiz', math(), [ok({ questions: [0, 1, 2, 3, 4].map(good) }), ok({ items: [1, 2, 3, 4, 5].map(n => V(n, [n], String(n))) })]);
  assert.equal(r.body.questions.length, 5); assert.equal(r.body.check, undefined); assert.equal(sent.length, 2); assert.match(r.headers['X-AI'], /calls=2 .*check=5\/5/);
  assert.deepEqual(Object.keys(sent[0].generationConfig.responseSchema.properties.questions.items.properties), ['q', 'work', 'value', 'choices', 'answer', 'explain']);
  assert.ok(/2\^x=8일 때/.test(ask(1)) && !/"answer"|explain|정답은|t로 놓고/.test(ask(1))); assert.deepEqual(sent[1].generationConfig.thinkingConfig, { thinkingLevel: 'medium' });
  assert.deepEqual(Object.keys(r.body.questions[0]), ['q', 'choices', 'answer', 'explain']);
});
await t('실제로 틀렸던 수학 문항: 값이 보기에 없거나, 다시 풀면 답이 없거나 다른 문항은 뺌', async () => {
  // 합 13(보기 5~9)과 a+m=5는 값을 바르게 썼으면 바로 빠지고, 값을 보기에 맞춰 썼으면 검산에서 빠져요
  const made = [SUM13('13'), MOVE5, SUM13('7'), PQ, good(0), good(1), good(2)];
  const r = await post('quiz', math(), [ok({ questions: made }), ok({ items: [V(1, [], '13'), V(2, [], '', false), V(3, [1], '1'), V(4, [2], '2'), V(5, [3], '3')] })]);
  assert.deepEqual(r.body.questions.map(x => x.q), [good(0), good(1), good(2)].map(x => x.q)); assert.ok(!/13|a\+m/.test(JSON.stringify(r.body))); assert.ok(!ask(1).includes('a+m')); assert.equal(sent.length, 2);
  // 검산이 값은 13으로 풀고 가까운 보기를 억지로 고른 경우도 빼요
  const forced = await post('quiz', math(), [ok({ questions: [SUM13('7'), good(0), good(1), good(2)] }), ok({ items: [V(1, [3], '13'), V(2, [1], '1'), V(3, [2], '2'), V(4, [3], '3')] })]); assert.equal(forced.body.questions.length, 3);
});
await t('영어: 맞는 보기가 둘인 문항을 뺌. 한국사: 묻는 것과 보기가 어긋난 문항을 뺌', async () => {
  const REL = ['He has two sons, who became doctors.', 'I like the book, that you gave me.', 'We stayed at the hotel, which we booked online.', 'She is the girl, whom sings well.', 'This is the park, where I visited.'];
  const en = [M('계속적 용법으로 올바른 문장은?', REL, REL[0], 1, '선행사 뒤 쉼표', '쉼표 뒤 who는 두 아들을 보충해서 설명해요.'), ...[1, 2, 3].map(i => M(`빈칸에 알맞은 것은? He passed ${i} tests, _____ surprised us.`, ['whose', 'which', 'what', 'that', 'whom'], 'which', 2, '앞 문장 전체를 받음', '앞 문장 전체를 받을 때는 which를 써요.'))];
  const r = await post('quiz', { subject: '영어', unit: '관계대명사', level: 'mid', seed: ++seq }, [ok({ questions: en }), ok({ items: [V(1, [1, 3], REL[0]), V(2, [2], 'which'), V(3, [2], 'which'), V(4, [2], '')] })]); assert.equal(r.body.questions.length, 3); assert.ok(!JSON.stringify(r.body).includes('two sons')); assert.deepEqual(sent[1].generationConfig.thinkingConfig, { thinkingLevel: 'low' });
  const kr = [M('동학 농민군이 정부와 화약을 맺은 지역은 어디인가?', ['전주 화약', '황토현 전투', '우금치 전투', '집강소 설치', '고부 봉기'], '전주 화약', 1, '전주에서 맺음', '1894년 전주에서 화약을 맺었어요.'), ...[1, 2, 3].map(i => M(`사건 ${i}은?`, ['갑신정변', '갑오개혁', '을미사변', '아관파천', '임오군란'], '갑오개혁', 2, '1894년', '1894년에 시작한 개혁이에요.'))];
  const k = await post('quiz', { subject: '한국사', unit: '동학 농민 운동', level: 'mid', seed: ++seq }, [ok({ questions: kr }), ok({ items: [V(1, [1], '전주 화약', false), V(2, [2]), V(3, [2]), V(4, [2])] })]); assert.equal(k.body.questions.length, 3); assert.ok(!/지역은 어디/.test(JSON.stringify(k.body)));
  assert.match(ask(0), /지역을 물으면 보기 다섯 개가 모두 지역 이름/);
});
await t('남은 문항이 3개 미만일 때만 한 번 더 만들고, 만들었던 문제는 빼고 합침', async () => {
  const again = [good(0), good(3), good(4)]; const r = await post('quiz', math(), [ok({ questions: [SUM13('7'), PQ, good(0)] }), ok({ items: [V(1, []), V(2, []), V(3, [1])] }), ok({ questions: again }), ok({ items: [V(1, [4]), V(2, [5])] })]);
  assert.deepEqual(r.body.questions.map(x => x.answer), [1, 4, 5]); assert.equal(sent.length, 4); assert.match(ask(2), /이미 만든 문제와 다른 것을 물어요:\n- 4\^x/); assert.ok(!ask(3).includes('2^x=2일 때'));
  const two = await post('quiz', math(), [ok({ questions: [good(0), good(1), PQ] }), ok({ items: [V(1, [1]), V(2, [2]), V(3, [])] }), no(503), no(503)]); assert.equal(two.body.questions.length, 2); assert.equal(two.body.check, undefined); // 남은 만큼 보여 줘요
  const zero = await post('quiz', math(), [ok({ questions: [PQ, SUM13('7')] }), ok({ items: [V(1, []), V(2, [])] }), ok({ questions: [SUM13('9')] }), ok({ items: [V(1, [])] })]); assert.equal(zero.status, 502); assert.match(zero.body.error, /정답이 확실한 문제를 만들지 못했습니다/);
});
await t('검산을 못 하면 만든 문항을 보여 주되 검산 못 했다고 표시', async () => {
  const r = await post('quiz', math(), [ok({ questions: [good(0), good(1), good(2)] }), no(429), no(429)]); assert.equal(r.status, 200); assert.equal(r.body.questions.length, 3); assert.equal(r.body.check, 'unchecked');
  const real = Date.now, t0 = real(); let late = 0; Date.now = () => t0 + late; // 만들기가 23초 걸려 남은 시간이 없으면 검산을 부르지 않아요
  try { const slow = await post('quiz', math(), [() => { late = 23000; return ok({ questions: [good(0), good(1), good(2)] }); }]); assert.equal(sent.length, 1); assert.equal(slow.body.check, 'unchecked'); } finally { Date.now = real; }
});
await t('해설에 풀이가 없으면 풀이를 붙이고, 번호가 어긋난 해설·겹친 보기·바꾼 문제는 버림', async () => {
  const lazy = { ...good(1), work: '2^x=4=2^2이므로 x=2', explain: '부호 실수를 주의해야 합니다.' }, off = { ...good(2), explain: '정답은 ④예요. 2^3=8이라서요.' }, dup = M('겹친 보기', ['1/2', '2/4', '3', '4', '5'], '1/2', 1), swap = { ...good(4), work: '값이 안 나오므로 보기를 수정하면 5' };
  const r = await post('quiz', math(), [ok({ questions: [lazy, off, dup, swap, good(0), good(3)] }), ok({ items: [V(1, [2]), V(2, [1]), V(3, [4])] })]); assert.equal(r.body.questions.length, 3); assert.match(r.body.questions[0].explain, /^2\^x=4=2\^2이므로 x=2\n부호 실수/); assert.equal(r.body.questions[1].explain, good(0).explain);
});

// ───── 2·7. 비슷한 문제, 오개념 풀이 ─────
await t('비슷한 문제: "정답: 3"이 보기 번호면 확인 필요를 붙이지 않고 다시 만들지 않음', async () => {
  const r = await post('similar', { subject: '수학', q: ++seq, answer: '2', unit: '여사건의 확률' }, [ok('흰 공이 나올 확률은?\n① 7/11 ② 8/11 ③ 9/11 ④ 10/11 ⑤ 1\n---\n1) 1-2/11=9/11이에요.\n검산: 9/11\n정답: 3'), ok({ items: [V(1, [3], '9/11')] })]); assert.equal(sent.length, 2); assert.equal(r.body.check, undefined); assert.ok(r.body.text.endsWith('정답: ③ (9/11)') && !r.body.text.includes('확인 필요'));
});
const MIS = { subject: '수학', grade: '고1', type: '이차부등식', q: '이차부등식 x^2-5x+6<0의 해는? ① x<2 ② x>3 ③ 2<x<3 ④ x<2 또는 x>3 ⑤ 해가 없다', right: 3, pick: 4, k: 6, n: 15 };
await t('오개념 풀이: 지시문을 틀과 나누고, 옮겨 쓴 지시문은 지움', async () => {
  const p = build('misread', MIS).parts[0].text; assert.match(p, /1\. 왜 ④번에 끌렸을까:\n2\. 수업에서 짚을 말:\n3\. 확인 문항:\n---/); assert.ok(!/칠판에 쓸 한두 줄|드러내요/.test(p));
  const copied = p.split('\n').find(l => l.startsWith('- 확실하지')).slice(2), r = await text('misread', MIS, `1. 왜 ④번에 끌렸을까: 가장 그럴듯한 오해 1~2개. 추측이라는 걸 드러내요.\n부등호를 반대로 본 것 같아요. ${copied}.\n2. 수업에서 짚을 말: 칠판에 쓸 한두 줄.\n(x-2)(x-3)<0이면 2<x<3\n3. 확인 문항: x^2-x-2<0의 해는? ① x<-1 ② -1<x<2 ③ x>2 ④ x<-1 또는 x>2 ⑤ 해가 없다\n---\n(x-2)(x+1)<0이에요.\n검산: -1<x<2\n정답: 2`, { items: [V(1, [2], '-1<x<2')] });
  assert.ok(!/그럴듯한 오해|드러내요|칠판에 쓸|추측으로 써요/.test(r), r); assert.match(r, /끌렸을까:\n부등호를 반대로 본 것 같아요\.\n2\. 수업에서 짚을 말:\n\(x-2\)/); assert.match(r, /정답: ② \(-1<x<2\)$/);
});

// ───── 3. 말투 ─────
await t('말투 규칙은 존댓말로 쓰고, 맨 앞 인사와 맨 끝 응원만 뺌', async () => {
  const r = await text('ask', { subject: '수학', question: '지수함수' }, '안녕! 지수함수는 밑이 1보다 크면 증가해요.\n예를 들어 2^x가 그래요.\n화이팅!'); assert.equal(r, '지수함수는 밑이 1보다 크면 증가해요.\n예를 들어 2^x가 그래요.');
  const sys = sent[0].system_instruction.parts[0].text; assert.ok(!/(이야|써도 돼|지 마|거절해|안내해|써)\.?$/m.test(sys), sys); assert.match(sys, /해요체/); assert.match(sys, /109/);
  assert.equal(await text('follow', { prev: '앞에서 준 답이에요. 값은 3이에요.', q: '왜 3이에요?' }, '안녕하세요! 좋은 질문이에요. 2)에서 양변을 2로 나눴어요. 궁금한 점은 잘 해낼 수 있을 거예요! 응원할게요!'), '2)에서 양변을 2로 나눴어요.');
  for (const s of ['이렇게 하면 답을 구할 수 있어요.', '힘내라는 뜻의 관용어예요.', '안녕은 인사말이에요.', '정답: ③']) assert.equal(await text('ask', { subject: '국어', question: s }, `본문이에요.\n${s}`), `본문이에요.\n${s}`);
  assert.equal(await text('mental', { text: '시험이 걱정돼요' }, '걱정되는 마음이 커 보여요.\n응원할게요.'), '걱정되는 마음이 커 보여요.\n응원할게요.');
  const plan = await post('plan', { dday: '', seed: ++seq }, [ok({ items: [{ t: '미적분 오답 5문항 다시 풀기', min: 40 }], note: '약한 단원을 먼저 넣었어요. 화이팅!' })]); assert.equal(plan.body.note, '약한 단원을 먼저 넣었어요.');
});

// ───── 4·5·6. 총평, 코치, 약점 계획 ─────
const REV = { subject: '국어', choice: '', score: 88, max: 100, right: 40, total: 45, used: '78:20', limit: '80:00', wrong: ['8번(내 답 1, 정답 3)', '15번(내 답 2, 정답 4)', '39번(내 답 2, 정답 5)', '42번(내 답 1, 정답 2)', '44번(내 답 3, 정답 1)'], pace: ['1~10번 15:00'] };
await t('총평: 앱이 아는 구간만 보내고, 모르면 영역 이름을 말하지 말라고 함', () => {
  const p = build('review', REV).parts[0].text; assert.match(p, /어떤 영역인지는 알 수 없어요\. 문학, 독서/); assert.match(p, /"31~40번":1,"41~45번":2/);
  assert.match(build('review', { ...REV, choice: '언어와 매체' }).parts[0].text, /35~45번 선택과목\(언어와 매체\)/); assert.match(build('review', { ...REV, subject: '영어' }).parts[0].text, /1~17번 듣기, 18~45번 읽기/);
  assert.match(build('review', { ...REV, subject: '영어', total: 25 }).parts[0].text, /알 수 없어요/); // 내신 시험은 배열이 달라요
});
const COACH = { subject: '수학', score: 72, max: 100, grade: 3, used: 6000, limit: 6000, median: 150, wrong: [15, 21], trap: [{ q: 21, sec: 540 }], slow: [{ q: 15, sec: 95, ok: false }], pace: [{ s: 1, e: 10, sec: 1200 }, { s: 11, e: 20, sec: 2700 }], tags: ['계산 실수'] };
await t('코치: 초를 분으로 바꿔 보내고, 초로 쓴 답도 분으로 고침', async () => {
  const p = build('coach', COACH).parts[0].text; assert.ok(/"used":"100분"/.test(p) && /"time":"45분"/.test(p) && /"time":"1분 35초"/.test(p)); assert.ok(!/6000|2700|Sec|"sec"/.test(p));
  assert.equal(await text('coach', COACH, '1) 11~20번에서 2700초를 2100초로 줄여요. 15번은 95초가 걸렸어요. 60초 안에 3th 문항까지 봐요.'), '1) 11~20번에서 45분을 35분으로 줄여요. 15번은 1분 35초가 걸렸어요. 1분 안에 3번째 문항까지 봐요.');
  assert.match(build('pacecoach', { exams: [{ s: '수학' }], pace: { '1~10번': 1200 } }).parts[0].text, /"1~10번":"20분"/);
  assert.match(await text('ask', { subject: '과학', question: '속력' }, '물체가 120초 동안 움직여요.'), /120초/); // 문제 속 시간은 그대로
});
const WP = days => ({ subjects: [{ 과목: '수학', 최근: ['72%'] }], bins: { 수학: ['1~10번 5%', '21~30번 60%'], 영어: ['41~45번 40%'] }, days, exam: '모의고사' });
await t('약점 계획: 9일 남았으면 7일차는 D-3이고 시험 전날이 아님', async () => {
  const p = build('weakplan', WP(9)).parts[0].text; assert.match(p, /1일차\(D-9\), 2일차\(D-8\)/); assert.match(p, /7일차\(D-3\)까지라 시험 전날이 들어 있지 않아요/); assert.match(p, /영어 문항 구간\(이것만 확인된 사실이에요\): 1~17번 듣기/);
  assert.equal(await text('weakplan', WP(9), '1) 3th 수학\n2)\n1일차: 21번 다시 풀기\n7일차(시험 전날): 시험 전날이므로 가볍게 정리'), '1) 3번째 수학\n2)\n1일차(D-9): 21번 다시 풀기\n7일차(D-3): 계획 마지막 날이므로 가볍게 정리');
  assert.match(build('weakplan', WP(3)).parts[0].text, /3일차\(D-1\)가 시험 전날이에요/); assert.match(await text('weakplan', WP(3), '3일차: 시험 전날이라 가볍게'), /3일차\(D-1\): 시험 전날이라/);
  assert.match(build('weakplan', WP(null)).parts[0].text, /날짜가 정해지지 않았어요/); assert.match(build('weakplan', WP(0)).parts[0].text, /오늘이 시험 날이에요/);
});

// ───── 9. 영단어 ─────
await t('영단어: 지문에 없는 파생어는 빼고 활용형은 둠. 주제만 적었으면 거르지 않음', async () => {
  const P = 'Celebrities who endorse products are often reluctant to admit they were paid, and the studies carried out last year undermined public trust.', w = word => ({ word, meaning: '뜻', example: 'An example.', exampleKo: '예문' });
  const r = await post('vocab', { text: P }, [ok({ words: ['endorsement', 'endorse', 'reluctant', 'admit', 'study', 'carry out', 'undermine', 'credibility'].map(w) })]); assert.deepEqual(r.body.words.map(x => x.word), ['endorse', 'reluctant', 'admit', 'study', 'carry out', 'undermine']); assert.match(ask(0), /지문에 없는 낱말은 넣지 않아요/);
  assert.equal((await post('vocab', { text: '환경 문제' }, [ok({ words: ['emission', 'sustainable', 'habitat'].map(w) })])).body.words.length, 3);
});
console.log(fail ? `AI QUIZ 실패 ${fail}` : `AI QUIZ OK (${pass})`); if (fail) process.exit(1);
