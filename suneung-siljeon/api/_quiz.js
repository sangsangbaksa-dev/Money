// 개념 퀴즈 (api/ai.js가 씀): 풀이 먼저 → 값 → 보기 → 정답 차례로 만들고, 한 번 더 따로 풀어서 답이 맞는 문항만 남겨요
// 부르는 차례: 만들기 1번 → 검산 1번(과목 상관없이). 남은 문항이 3개 미만이고 시간이 있을 때만 다시 만들기 1번 + 검산 1번
import { SWAP, bare, choice, frac, placeOf, runSet } from './_check.js';
import { deep, piSign } from './_answer.js';
import { FACT, FORMULA, alike, allDiffer, isFact } from './_item.js';
import { isMath, line } from './_kinds.js';
import { dropEcho, fixEnd, trimVoice } from './_voice.js';

export const QUIZ_EMPTY = '과목과 단원을 골라 주세요', QUIZ_ERR = '정답이 확실한 문제를 만들지 못했습니다. 단원을 조금 더 구체적으로 적고 다시 눌러 주세요';
export const QUIZ_MIN = 3, QUIZ_MAX = 5;
const LV = { easy: '기초(개념 확인)', mid: '보통(수능 3~4점 수준 개념 적용)', hard: '어려움(개념 여러 개를 엮는 응용)' };
const STR = { type: 'STRING' }, INT = { type: 'INTEGER' }, list = items => ({ type: 'ARRAY', items });
const obj = (properties, required = Object.keys(properties)) => ({ type: 'OBJECT', properties, required });
// AI는 여기 적은 차례대로 써요. 보기를 먼저 쓰면 풀이가 보기에 끌려가서, 풀이와 값을 보기 앞에 둬요
const MAKE = obj({ questions: list(obj({ q: STR, work: STR, value: STR, choices: list(STR), answer: INT, explain: STR })) });

// 과목마다 더 붙이는 주의. 학원 재시험(_academy.js)도 함께 써요
export const subjectNote = subject => (isFact(subject) ? `\n${FACT}` : '') + (/영어/.test(subject) ? '\n빈칸 문제는 빈칸을 _____ 로 표시하고, 문장에 답을 그대로 적어 두지 않아요. 보기 다섯 개를 하나씩 빈칸에 넣어 보고 둘 이상 맞으면 보기를 바꿔요. 관계대명사 who·whom·which와 that은 둘 다 맞을 때가 많아서 한 문제의 보기에 함께 넣지 않아요.' : '\n빈칸 문제는 빈칸을 _____ 로 표시하고, 답이 되는 말을 글에 적어 두지 않아요.');
export function quizJob(p, avoid = []) {
  const subject = line(p.subject, 20), unit = line(p.unit, 40); if (!subject || !unit) return null;
  const math = isMath(subject), n = math ? 7 : 6; // 검산에서 빠질 것까지 넉넉히 만들어요. 화면에는 5개까지
  return {
    parts: [{ text: `과목: ${subject}\n단원·개념: ${unit}\n난이도: ${LV[p.level] || LV.mid}

이 단원을 확인하는 새 객관식 문제 ${n}개를 만들어 주세요. 고등학교 교육과정 안에서, 문제마다 다른 개념이나 관점을 물어요. 문제마다 아래 차례대로 써요.
- q: 문제. 답이 하나로 정해지게 조건을 빠짐없이 적어요. 답이 되는 말은 이 문제나 다른 문제의 글에 쓰지 않아요. ${math ? '답이 정수나 간단한 분수가 되도록 숫자를 먼저 정해요. 최댓값이 없는 함수의 최댓값처럼 답이 존재하지 않는 것은 묻지 않아요.' : '묻는 것과 보기의 종류가 같아야 해요. 지역을 물으면 보기 다섯 개가 모두 지역 이름, 사건을 물으면 모두 사건 이름이에요.'}
- work: 보기를 만들기 전에 문제를 끝까지 풀어요. ${math ? '식을 써서 2~4줄로 풀고, 범위의 양 끝과 조건을 확인해요.' : '정답인 근거를 쓰고, 다른 후보가 답이 될 수 없는 까닭도 확인해요.'}
- value: work에서 나온 답. 답이 없거나 둘 이상이면 빈 문자열로 둬요.
- choices: 보기 5개. value를 글자 그대로 하나 넣고, 나머지 네 개는 자주 하는 실수에서 나오는 확실히 틀린 답으로 채워요. 번호(①, 1.)는 붙이지 않아요.${math ? '' : ' 맞는 문장이나 설명을 고르는 문제면 나머지 네 개에는 틀린 곳이 분명히 있어야 해요.'}
- answer: value와 같은 보기의 번호(1~5). 정답 번호는 문제마다 고루 섞어요.
- explain: 풀이의 핵심을 먼저 쓰고${math ? '(식과 나온 값까지)' : '(근거가 되는 규칙이나 사실까지)'}, ${math ? '이어서 실수하기 쉬운 단계 하나를 써요. 다른 보기의 수가 어떻게 나온 값인지는 쓰지 않아요.' : '이어서 헷갈리기 쉬운 오답 하나가 틀린 까닭을 써요.'} 200자 이내 해요체. 보기를 가리킬 때는 번호 말고 보기에 적힌 말로 써요. 같은 말을 되풀이하지 않고, 고쳐 쓴 흔적이나 혼잣말, 주의하라는 말만 남기지 않아요. 다 쓴 뒤 숫자와 빠진 글자를 다시 읽어요.
분수는 4/9처럼 숫자와 /로 써요. 단원 이름을 알 수 없으면 그 과목의 가장 가까운 기본 개념으로 내요. 실제 기출이나 교재 문장을 그대로 베끼지 않고, 확실하지 않은 사실은 쓰지 않아요.${subjectNote(subject)}${avoid.length ? `\n이미 만든 문제와 다른 것을 물어요:\n${avoid.map(q => `- ${line(q, 80)}`).join('\n')}` : ''}
JSON으로만 답하세요: {"questions":[{"q":"","work":"","value":"","choices":["","","","",""],"answer":1,"explain":""}]}` }],
    max: math ? 5000 : 4000, json: true, schema: MAKE, think: math ? 'low' : '',
  };
}
// AI가 준 문제를 다시 확인해요. 값이 보기에 없는 문제, 보기가 겹치는 문제는 버려요
export function cleanQuiz(o, p) {
  const math = isMath(p?.subject), out = [], seen = new Set();
  for (const x of (Array.isArray(o?.questions) ? (math ? deep(o.questions, piSign) : o.questions) : []).slice(0, 12)) {
    const q = frac(x?.q).trim(), choices = (Array.isArray(x?.choices) ? x.choices : []).map(choice), work = frac(x?.work).trim(), explain = fixEnd(trimVoice(dropEcho(frac(x?.explain)))).slice(0, 500);
    if (!q || q.length >= 995 || !explain || choices.length !== 5 || !choices.every(Boolean) || !allDiffer(choices, q) || seen.has(bare(q)) || SWAP.test(work)) continue;
    const answer = placeOf(frac(x?.value), choices, Math.round(+x?.answer), q); if (answer < 1) continue;
    const said = /정답은?\s*:?\s*([①-⑤]|[1-5]번)/.exec(explain)?.[1], no = said ? '①②③④⑤'.indexOf(said) + 1 || +said[0] : 0; if (no && no !== answer) continue;
    // 계산 과목인데 해설에 식이 하나도 없으면 풀이를 앞에 붙이고, 둘이 같은 말이면 풀이만 써요. 흠이 있는 풀이는 _item.js의 bestExplain이 다른 것(more)으로 바꿔요
    const w = fixEnd(line(work, 400)), add = math && FORMULA.test(w) && !FORMULA.test(explain), first = !add ? explain : alike(w, explain) ? w : `${w}\n${explain}`;
    seen.add(bare(q)); out.push({ q, choices, answer, explain: first, more: [explain, w].filter(t => t && t !== first) });
  }
  return out;
}
// first: 처음 받은 답(글자, 잘렸는지). 검산과 다시 만들기는 _check.js가 해요
export async function runQuiz(p, first, call, left) {
  const { list, skip, log } = await runSet({ meta: p, first, clean: o => cleanQuiz(o, p), again: made => quizJob(p, made), min: QUIZ_MIN, max: QUIZ_MAX }, call, left);
  return { log, ...(list.length ? { out: { questions: list, ...(skip ? { check: 'unchecked' } : {}) } } : { error: QUIZ_ERR }) };
}
