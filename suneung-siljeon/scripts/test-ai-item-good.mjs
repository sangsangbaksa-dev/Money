// 멀쩡한 문항이 규칙에 걸려 버려지거나 망가지지 않는지 봐요 (api/_item.js·_check.js·_quiz.js·_academy.js)
// 과목마다 있을 법한 문항을 넣고, 검산이 맞게 답했을 때 문항·보기·정답·풀이가 그대로 남는지 하나씩 견줘요. AI는 부르지 않아요
// 실행: suneung-siljeon/ 에서 `node scripts/test-ai-item-good.mjs`
import assert from 'node:assert/strict';
Object.assign(process.env, { SUPABASE_URL: '', SUPABASE_ANON_KEY: '' });
const { runQuiz } = await import('../api/_quiz.js'), { runRetest } = await import('../api/_academy.js'), I = await import('../api/_item.js'), { placeOf } = await import('../api/_check.js'), { sameValue } = await import('../api/_answer.js');
let pass = 0, fail = 0; const t = async (name, fn) => { try { await fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}: ${String(e.message).split('\n').slice(0, 8).join(' | ')}`); } };
// [과목, 단원, 문제, 보기 5개, 정답 번호, 풀이]
const GOOD = [
  // 국어
  ['국어', '문법', '다음 중 띄어쓰기가 바른 문장은?', ['할 수 있다.', '할수 있다.', '할 수있다.', '할수있다.', '할 수 있 다.'], 1, '의존 명사 "수"는 앞말과 띄어 써요.'],
  ['국어', '음운의 변동', '‘국물’이 [궁물]로 발음되는 까닭으로 알맞은 것은?', ['비음화', '유음화', '구개음화', '된소리되기', '거센소리되기'], 1, '받침 ㄱ이 비음 ㅁ 앞에서 ㅇ으로 바뀌어요. 유음화는 ㄴ이 ㄹ로 바뀌는 현상이라 달라요.'],
  ['국어', '품사', '밑줄 친 낱말의 품사가 나머지와 다른 것은?', ['새 책을 샀다.', '헌 옷을 입었다.', '그는 매우 빠르다.', '온갖 꽃이 피었다.', '여러 사람이 왔다.'], 3, '"매우"는 부사이고, 나머지는 뒤의 체언을 꾸미는 관형사예요.'],
  ['국어', '문장 성분', '"바람이 잠깐 불었다."에서 "잠깐"의 문장 성분은?', ['주어', '목적어', '부사어', '관형어', '서술어'], 3, '"잠깐 불었다"에서 잠깐은 서술어를 꾸미므로 부사어예요.'],
  ['화법과 작문', '토론', '다음 토론의 쟁점으로 알맞은 것은? 사회자: 토론을 시작하겠습니다. (중략) 찬성 측: 교복은 비용을 줄입니다. 반대 측: 교복은 개성을 막습니다.', ['교복 착용이 필요한가', '교실 청소를 해야 하는가', '급식을 바꿔야 하는가', '축제를 열어야 하는가', '도서관을 늘려야 하는가'], 1, '양측 모두 교복의 장단점을 말하고 있어요.'],
  // 영어
  ['영어', '대명사', 'The dog wagged _____ tail. 빈칸에 알맞은 것은?', ["it's", 'its', 'it', 'itself', 'them'], 2, 'its는 소유격이에요. it’s는 it is의 줄임말이라 tail 앞에 올 수 없어요.'],
  ['영어', '사역동사', '다음 빈칸에 알맞은 것은? Please let me _____ the result.', ['know', 'knowing', 'to know', 'known', 'knew'], 1, 'let me know처럼 let은 목적어 뒤에 동사원형을 써요.'],
  ['영어', '동사와 전치사', '다음 빈칸에 알맞은 것은? We had to _____ for the bus.', ['wait', 'meet', 'visit', 'reach', 'take'], 1, 'wait for는 "~을 기다리다"라는 뜻이고, 나머지는 for와 함께 쓰지 않아요.'],
  ['영어', '글의 순서', '주어진 글 다음에 이어질 글의 순서로 가장 적절한 것은? Tom lost his key. (A) He found it there. (B) So he went back to school. (C) First, he checked his bag.', ['(A)-(B)-(C)', '(A)-(C)-(B)', '(B)-(A)-(C)', '(C)-(B)-(A)', '(C)-(A)-(B)'], 4, '가방을 먼저 살핀 뒤 학교로 돌아가 찾았으므로 (C)-(B)-(A)예요.'],
  ['영어', '빈칸 추론', '다음 글의 빈칸에 들어갈 말로 가장 적절한 것은? Good habits are built slowly. The key is _____, not talent. A small step every day beats one big effort.', ['repetition', 'luck', 'talent', 'speed', 'money'], 1, '매일 조금씩 한다는 내용이므로 repetition이 알맞아요.'],
  ['영어', '어법', '다음 괄호 안에서 어법에 맞는 것은? The number of students ( is / are ) growing.', ['is', 'are', 'were', 'have', 'be'], 1, 'The number of는 단수 취급해요. a number of와 헷갈리지 않아요.'],
  ['영어', '시제', 'She has lived here _____ 2010. 알맞은 것은?', ['since', 'for', 'during', 'until', 'by'], 1, '시작한 때 앞에는 since를 써요. for 뒤에는 기간이 와요.'],
  ['영어', '빈칸 추론', '다음 빈칸 A에 들어갈 말로 알맞은 것은? He studied hard, A he passed the exam.', ['so', 'but', 'or', 'nor', 'though'], 1, '앞이 원인이고 뒤가 결과라서 so를 써요.'],
  // 수학
  ['수학', '이차함수', '이차함수 y=x^2-4x+7의 최솟값은?', ['1', '2', '3', '4', '7'], 3, 'y=(x-2)^2+3이므로 x=2에서 최솟값 3이에요.'],
  ['수학', '도함수의 활용', "f(x)=x^3-3x의 증가와 감소에 대한 설명으로 옳은 것은?", ['x=1에서 극소이다', 'x=1에서 극대이다', 'x=0에서 극소이다', '극값이 없다고 할 수 있는 함수이다', '항상 증가한다'], 1, "f'(x)=3(x-1)(x+1)이고 부호가 양, 음, 양으로 바뀌므로 x=1에서 극소예요."],
  ['수학', '인수분해', '2x+2를 바르게 묶은 것은?', ['2(x+1)', '2x+1', '2(x+2)', 'x(2+1)', '(x+1)^2'], 1, '2x+2=2(x+1)이에요.'],
  ['수학', '지수법칙', 'e^x에 e를 곱한 것은?', ['e^x+1', 'e^(x+1)', 'e^(2x)', 'xe^x', '(e+1)^x'], 2, 'e^x×e=e^(x+1)이에요. 지수끼리 더해요.'],
  ['수학', '근호', '√12를 간단히 한 것은?', ['2√3', '3√2', '4√3', '6', '√6'], 1, '√12=√(4×3)=2√3이에요.'],
  ['수학', '삼각함수', '0≤x<2π에서 sin x=1/2인 x의 값의 합은?', ['π', 'π/2', '2π', '3π/2', 'π/6'], 1, 'x=π/6, 5π/6이므로 합은 π예요.'],
  ['수학', '정수와 유리수', '(-2)^3+5를 계산한 값은?', ['-3', '-1', '1', '3', '13'], 1, '(-2)^3=-8이고 -8+5=-3이에요. 부호를 잘못 계산했을 때 13이 나와요.'],
  ['수학', '확률', '주사위를 한 번 던질 때 3의 배수가 나올 확률은?', ['1/6', '1/3', '1/2', '2/3', '5/6'], 2, '3, 6의 두 가지이므로 2/6=1/3이에요.'],
  ['수학', '함수의 극한', '<보기>에서 옳은 것만을 있는 대로 고른 것은? ㄱ. 1+1=2 ㄴ. 2+2=5 ㄷ. 3>1', ['ㄱ', 'ㄴ', 'ㄱ, ㄷ', 'ㄴ, ㄷ', 'ㄱ, ㄴ, ㄷ'], 3, 'ㄴ은 2+2=4이므로 옳지 않아요.'],
  ['수학', '집합', '집합 {1, 2, 3}의 부분집합의 개수는?', ['3', '6', '7', '8', '9'], 4, '원소가 3개이므로 2^3=8이에요.'],
  ['수학', '무리수', '1/3을 소수로 어림한 값은?', ['0.3', '0.5', '0.6', '0.7', '0.9'], 1, '1/3=0.33이고 소수 첫째 자리까지 쓰면 0.3이에요.'],
  // 한국사·사회
  ['한국사', '흥선 대원군', '"병인양요"와 "신미양요"를 겪은 뒤 흥선 대원군이 종로와 전국 각지에 세워 서양과 화친하는 것은 나라를 파는 것이라고 알린 비석은? "척화비"처럼 이름을 쓰시오.', ['척화비라고 부르는 비석', '진흥왕 순수비', '광개토 대왕릉비', '사택지적비', '충주 고구려비'], 1, '신미양요 뒤인 1871년에 전국에 세웠어요.'],
  ['한국사', '개항기', '갑신정변에 대한 설명으로 옳은 것은?', ['급진 개화파가 일으켰다', '흥선 대원군이 주도하였다', '농민군이 집강소를 두었다', '을사늑약에 반발하여 일어났다', '아관파천 뒤에 일어났다'], 1, '갑신정변은 1882년이 아니라 1884년에 일어났고, 온건 개화파가 아니라 급진 개화파가 이끌었어요.'],
  ['한국사', '일제 강점기', '1919년에 전국에서 만세 시위가 일어난 운동은?', ['3·1 운동', '6·10 만세 운동', '물산 장려 운동', '형평 운동', '국채 보상 운동'], 1, '1919년 3월 1일에 시작되어 전국으로 퍼졌어요. 6·10 만세 운동은 1926년이에요.'],
  ['한국사', '현대사', '이승만 대통령이 물러나는 계기가 된 사건은?', ['4. 19 혁명', '5. 18 민주화 운동', '6월 민주 항쟁', '부마 민주 항쟁', '10월 유신'], 1, '1960년 3·15 부정 선거에 맞서 일어났어요.'],
  ['정치와 법', '기본권', '국가에 어떤 행위를 요구할 수 있는 권리는?', ['청구권', '자유권', '평등권', '참정권', '사회권'], 1, '청구권은 다른 기본권을 지키기 위한 수단이 되는 권리예요.'],
  ['경제', '수요와 공급', '어떤 재화의 공급이 늘 때 균형 가격과 거래량의 변화로 옳은 것은?', ['가격 하락, 거래량 증가', '가격 하락, 거래량 감소', '가격 상승, 거래량 증가', '가격 상승, 거래량 감소', '가격 그대로, 거래량 증가'], 1, '공급 곡선이 오른쪽으로 움직이면 가격은 내리고 거래량은 늘어요.'],
  // 과학
  ['화학', '화학 반응식', '수소와 산소가 반응하여 물이 생기는 반응식으로 옳은 것은?', ['2H2 + O2 → 2H2O', 'H2 + O2 → H2O', 'H2 + O2 → 2H2O', '2H2 + O2 → H2O', 'H2 + 2O2 → 2H2O'], 1, '양쪽의 H는 4개, O는 2개로 같아야 해요. 2×2=4예요.'],
  ['화학', '이온', '구리 이온을 바르게 나타낸 것은?', ['Cu^2+', 'Cu^+2', 'Cu2+', 'Cu^2-', '2Cu+'], 1, '전자 2개를 잃어 Cu^2+가 돼요.'],
  ['물리학', '등가속도 운동', '정지한 물체가 2 m/s^2로 3초 동안 움직인 거리는?', ['3 m', '6 m', '9 m', '12 m', '18 m'], 3, 's=1/2×2×3^2=9이므로 9 m예요. 물체는 처음에 잠깐 멈춰 있던 상태예요.'],
  ['물리학', '질량', '다음 중 가장 무거운 것은?', ['5 g', '50 g', '5 kg', '50 mg', '500 mg'], 3, '5 kg=5000 g이므로 가장 무거워요.'],
  ['생명과학', '세포 호흡', '포도당이 산소와 반응하여 에너지를 내는 과정은?', ['세포 호흡', '광합성', '삼투', '능동 수송', '확산'], 1, '미토콘드리아에서 주로 일어나요. 광합성은 에너지를 저장하는 과정이에요.'],
  ['지구과학', '별의 진화', '태양과 질량이 비슷한 별의 마지막 단계는?', ['백색 왜성', '중성자별', '블랙홀', '초신성', '원시별'], 1, '적색 거성을 지나 백색 왜성이 돼요.'],
];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 검산이 맞게 풀었다고 보고, 보내온 문제 글 차례대로 정답 번호와 값을 돌려줘요
const checker = items => async job => {
  const txt = job.parts[0].text, out = []; let n = 0;
  for (const m of txt.matchAll(/^\[(\d+)\] ([\s\S]*?)(?=\n\n\[\d+\] |\n\n문제마다)/gm)) { n++; const it = items.find(x => m[2].includes(x.choices.map((c, k) => `${k + 1}) ${c}`).join('\n'))); assert.ok(it, '검산에 보낸 보기가 처음과 달라요: ' + m[2].slice(-160)); out.push({ n: +m[1], work: '', value: it.choices[it.answer - 1], right: [it.answer], fit: true, leak: false }); }
  assert.ok(n, '검산 요청에 문항이 없어요'); return { text: JSON.stringify({ items: out, doubt: [], typos: [] }), end: 'ok' };
};
const asItem = ([, , q, choices, answer, explain]) => ({ q, work: explain, value: choices[answer - 1], choices, answer, explain });
const J = list => ({ text: JSON.stringify({ questions: list }), end: 'ok' });
for (const row of GOOD) {
  const [subject, unit, q, choices, answer, explain] = row, it = asItem(row), left = () => 20000, name = `${subject} · ${q.slice(0, 24)}`;
  await t(`퀴즈: ${name}`, async () => {
    const call = checker([it]); let calls = 0; const r = await runQuiz({ subject, unit }, J([it]), async job => (calls++ ? null : call(job)), left);
    const g = r.out?.questions?.[0]; assert.ok(g, `버려짐 (${r.log})`); assert.equal(g.q, q); assert.ok(same([...g.choices].sort(), [...choices].sort()), '보기가 달라짐: ' + g.choices.join(' / '));
    assert.equal(g.choices[g.answer - 1], choices[answer - 1], '정답이 바뀜'); assert.equal(g.explain.includes(explain), true, '풀이가 달라짐: ' + g.explain);
  });
}
await t('재시험: 다섯 문항씩 섞어도 정답 번호와 풀이가 짝이 맞음', async () => {
  for (let k = 0; k + 5 <= GOOD.length; k += 5) {
    const rows = GOOD.slice(k, k + 5), items = rows.map(asItem), s = rows[0][0]; let n = 0;
    const r = await runRetest({ subject: s, types: [rows[0][1]] }, J(items), async job => (n++ ? null : checker(items)(job)), () => 20000); assert.ok(r.out, `${s}: ${r.error} ${r.log}`);
    const [body, key] = r.out.text.split('\n---\n'), qs = body.split(/\n\n(?=\d+\. )/), keys = [...key.matchAll(/^(\d+)번 정답 ([①-⑤]) {2}(.*)$/gm)]; assert.equal(qs.length, 5, `${s}부터 5문항 중 ${qs.length}개만 남음 ${r.log}`);
    qs.forEach((x, i) => { const it = items.find(y => x.includes(y.q)); assert.ok(it, x); assert.equal(x.split('\n').find(l => l.startsWith(keys[i][2])).slice(2), it.choices[it.answer - 1]); assert.equal(keys[i][3], it.explain); });
  }
});
// 비슷한 문제·확인 문항처럼 글로 받는 문항도 같은 규칙을 거쳐요
const { settle } = await import('../api/ai.js'), { prove, practiceJob } = await import('../api/_practice.js'), { academyJob } = await import('../api/_academy.js'), N = '①②③④⑤';
for (const row of GOOD) {
  const [subject, unit, q, choices, answer, explain] = row, it = asItem(row), body = `${q}\n${choices.map((c, i) => `${N[i]} ${c}`).join(' ')}`, sol = m => `풀이: ${explain}\n${m ? `검산: ${choices[answer - 1]}\n` : ''}정답: ${N[answer - 1]}`;
  const run = async (kind, text, p, job) => prove(kind, p, settle(kind, { text, end: 'ok' }, p, job), null, checker([it]), () => 20000);
  await t(`비슷한 문제: ${subject} · ${q.slice(0, 24)}`, async () => {
    const p = { subject, unit, q: 3, answer: '2' }, r = await run('similar', `${body}\n---\n${sol(/수학|과학|화학|물리/.test(subject))}`, p, practiceJob('similar', p)); assert.ok(r.out, `버려짐 ${r.log}`); assert.equal(r.out.check, undefined, r.out.text);
    assert.ok(r.out.text.startsWith(body), '문제가 달라짐: ' + r.out.text.slice(0, 200)); assert.ok(r.out.text.includes(explain), '풀이가 달라짐: ' + r.out.text.split('---')[1]); assert.match(r.out.text, new RegExp(`정답: ${N[answer - 1]}`));
  });
  await t(`확인 문항: ${subject} · ${q.slice(0, 24)}`, async () => {
    const p = { subject, type: unit, grade: '고2', q: '원래 문항 글이에요. 고르시오.', pick: 1, right: 2, n: 20, k: 8 }, r = await run('misread', `1. 왜 ①번에 끌렸을까: 조건을 놓친 것 같습니다.\n2. 수업에서 짚을 말: 조건부터 표시합니다.\n3. 확인 문항:\n${body}\n---\n${sol(/수학|과학|화학|물리/.test(subject))}`, p, academyJob('misread', p)); assert.ok(r.out, r.log); assert.equal(r.out.check, undefined, `${r.log} ${r.out.text}`);
    assert.ok(r.out.text.includes(body), '문항이 달라짐: ' + r.out.text); assert.ok(r.out.text.includes(explain), '풀이가 달라짐: ' + r.out.text.split('---')[1]); assert.match(r.out.text, new RegExp(`정답: ${N[answer - 1]}`));
  });
}
await t('빈칸: 이미 표시가 있는 글은 그대로 두고, 표시가 없는 것만 고치거나 버림', () => {
  const f = q => I.fixBlank({ q, choices: ['바람', '구름', '하늘', '바다', '들판'], answer: 1 })?.q ?? null;
  for (const q of ['빈칸에 들어갈 말은? 조선 후기에 (빈칸)이 시행되었다.', '빈칸에 들어갈 말은? 나는 (?)을 보았다.', '다음 ( ? )에 들어갈 말은? 나는 ( ? )을 보았다.', '빈칸에 들어갈 말은? 나는 〈   〉을 보았다.', '빈칸에 들어갈 말은? 나는 ‘   ’을 보았다.', '빈칸 A에 들어갈 말은? A는 차갑다.', '빈칸 ①에 들어갈 말은? 나는 ①을 보았다.', '빈칸 (1)에 들어갈 말은? 나는 (1)을 보았다.', '빈칸 ㉠, ㉡에 들어갈 말은? ㉠은 희고 ㉡은 검다.', '빈칸 (가)에 들어갈 말은? (가)는 희다.']) assert.equal(f(q), q);
  assert.equal(f('빈칸에 들어갈 말은? 나는 바람을 맞았다.'), '빈칸에 들어갈 말은? 나는 _____을 맞았다.'); assert.equal(f('빈칸 (A)에 들어갈 말은? 나는 바람을 맞았다.'), '빈칸 (A)에 들어갈 말은? 나는 _____을 맞았다.'); assert.equal(f('빈칸에 들어갈 말은? 나는 산에 갔다.'), null);
});
await t('풀이: 바른 계산과 설명은 그대로, 혼잣말과 틀린 계산만 잡음', () => {
  for (const s of ['5C2=10이에요', '5!=120', 'log_2 8=3', 'sin 30°=1/2이고 cos 60°=1/2', '1+2+…+10=55', '1/3+1/6=1/2', '10분=600초, 60×10=600', '1.6×10^-19×2=3.2×10^-19', '40%는 0.4×50=20명', '3^2+4^2=5^2', '−2×−3=6']) assert.ok(I.sumsOk(s), s); for (const s of ['2×3+1=8', '5+3=9이므로']) assert.ok(!I.sumsOk(s), s);
  for (const s of ['1882년이 아니라 1884년이고, 온건 개화파가 아니라 급진 개화파예요', '물체가 잠깐 멈춰요', '부호가 양, 음, 양이에요', '부호를 잘못 계산했을 때 나와요', 'let me know의 let은 사역동사예요', 'wait for는 기다리다예요', '"나는 누구인가?"라는 물음이에요', 'actually는 부사예요']) assert.ok(!I.talky(s), s);
  for (const s of ['아니, 다시 계산해 보면 5예요', '잠깐, 부호가 달라요', '3이 아니라 4가 아니라 5예요', 'Wait, that is wrong', '계산이 틀렸네요', '음, 다시 볼게요', '잘못 계산했네요', '착각했어요', 'Let me check again']) assert.ok(I.talky(s), s);
});
await t('풀이의 값으로 정답 찾기: 단위·부호·띄어쓰기가 다른 보기를 헷갈리지 않고, 같은 값이 둘이면 버림', () => {
  const P = (v, c, n, want, q) => assert.equal(placeOf(v, c, n, q), want, `${v} / ${c.join(' ')}`), kg = ['5 kg', '5 g', '50 g', '1 kg', '2 g'];
  P('5 kg', kg, 1, 1); P('5g', kg, 1, 2); P('5', kg, 1, -1); P("it's", ['its', "it's", 'it', 'they', 'them'], 1, 2); P('CO', ['Co', 'CO', 'C', 'O', 'Cu'], 2, 2); P('2(x+1)', ['2x+1', '2(x+1)', 'x+2', 'x', '2'], 2, 2);
  P('할 수 있다', ['할수있다', '할 수있다', '할 수 있다', '할수 있다', '할 수 있 다'], 3, 3, '띄어쓰기가 바른 것은?'); P('who(that은 안 됨)', ['which', 'who', 'that', 'what', 'whose'], 2, -1); P('0.5', ['1/2', '0.5', '1', '2', '3'], 1, 0); P('x=3', ['1', '2', '3', '4', '5'], 1, 3);
  // 값 자리에 보기 번호("3번")를 적어 온 것. 보기 가운데 숫자 3이 있어도 그 보기로 바꾸지 않아요
  const nums = ['5', '3', '7', '1', '2']; P('3번', nums, 3, 3); P('(3)번', nums, 3, 3); P('3번', nums, 2, 0); P('3', nums, 2, 2); P('③', nums, 3, -1); P('3번', ['1번', '2번', '3번', '4번', '5번'], 3, 3); P('3번', ['5번', '3번', '7번', '1번', '2번'], 1, 2);
  assert.ok(!sameValue('5 g', '5 kg')); assert.ok(sameValue('5 g', '5')); assert.ok(sameValue('30도', '30°'));
});
await t('보기 섞기: 풀이가 보기를 번호로 가리키면 자리를 그대로 둠', () => {
  const c = ['바람', '구름', '하늘', '바다', '들판'], m = explain => I.movable({ q: '고르면?', choices: c, answer: 1, explain });
  assert.ok(m('바람은 움직이는 공기예요.')); for (const s of ['①은 공기예요', '2번은 물방울이에요', '보기 3은 색이에요', '(4)는 물이에요', '두 번째 보기는 물방울이에요']) assert.ok(!m(s), s);
});
await t('긴 영어 지문과 긴 보기가 중간에 잘리지 않음', async () => {
  const q = '다음 글의 빈칸에 들어갈 말로 가장 적절한 것은? ' + 'People often believe that memory works like a camera. '.repeat(12) + 'In fact, memory is _____.', c = ['a reconstruction that changes a little each time we recall an event from the past', 'a perfect record', 'a kind of camera', 'a book', 'a map'], it = { q, work: '기억은 떠올릴 때마다 달라져요.', value: c[0], choices: c, answer: 1, explain: '기억은 떠올릴 때마다 달라져요.' };
  const r = await runRetest({ subject: '영어', types: ['빈칸 추론'] }, J([it, { ...it, q: q.replace('People', 'Students') }]), checker([it]), () => 11000); assert.ok(r.out.text.includes(q), '지문이 잘림'); assert.ok(r.out.text.includes(c[0]), '보기가 잘림');
});
console.log(`\n${pass} ok, ${fail} fail`); process.exit(fail ? 1 : 0);
