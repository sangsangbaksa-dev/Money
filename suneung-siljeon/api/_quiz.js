// 개념 퀴즈 (api/ai.js가 씀): 풀이 먼저 → 값 → 보기 → 정답 차례로 만들고, 한 번 더 따로 풀어서 답이 맞는 문항만 남겨요
// 부르는 차례: 만들기 1번 → 검산 1번(과목 상관없이). 남은 문항이 3개 미만이고 시간이 있을 때만 다시 만들기 1번 + 검산 1번
import { pickCheck, readJson, tidy } from './_answer.js';
import { clip, isMath, line } from './_kinds.js';
import { dropEcho, trimVoice } from './_voice.js';

export const QUIZ_EMPTY = '과목과 단원을 골라 주세요', QUIZ_ERR = '정답이 확실한 문제를 만들지 못했습니다. 단원을 조금 더 구체적으로 적고 다시 눌러 주세요';
export const QUIZ_MIN = 3, QUIZ_MAX = 5;
const LV = { easy: '기초(개념 확인)', mid: '보통(수능 3~4점 수준 개념 적용)', hard: '어려움(개념 여러 개를 엮는 응용)' };
const STR = { type: 'STRING' }, INT = { type: 'INTEGER' }, list = items => ({ type: 'ARRAY', items });
const obj = (properties, required = Object.keys(properties)) => ({ type: 'OBJECT', properties, required });
// AI는 여기 적은 차례대로 써요. 보기를 먼저 쓰면 풀이가 보기에 끌려가서, 풀이와 값을 보기 앞에 둬요
const MAKE = obj({ questions: list(obj({ q: STR, work: STR, value: STR, choices: list(STR), answer: INT, explain: STR })) });
const CHECK = obj({ items: list(obj({ n: INT, work: STR, value: STR, right: list(INT), fit: { type: 'BOOLEAN' } })) });

export function quizJob(p, avoid = []) {
  const subject = line(p.subject, 20), unit = line(p.unit, 40); if (!subject || !unit) return null;
  const math = isMath(subject), n = math ? 7 : 6; // 검산에서 빠질 것까지 넉넉히 만들어요. 화면에는 5개까지
  return {
    parts: [{ text: `과목: ${subject}\n단원·개념: ${unit}\n난이도: ${LV[p.level] || LV.mid}

이 단원을 확인하는 새 객관식 문제 ${n}개를 만들어 주세요. 고등학교 교육과정 안에서, 문제마다 다른 개념이나 관점을 물어요. 문제마다 아래 차례대로 써요.
- q: 문제. 답이 하나로 정해지게 조건을 빠짐없이 적어요. ${math ? '답이 정수나 간단한 분수가 되도록 숫자를 먼저 정해요. 최댓값이 없는 함수의 최댓값처럼 답이 존재하지 않는 것은 묻지 않아요.' : '묻는 것과 보기의 종류가 같아야 해요. 지역을 물으면 보기 다섯 개가 모두 지역 이름, 사건을 물으면 모두 사건 이름이에요.'}
- work: 보기를 만들기 전에 문제를 끝까지 풀어요. ${math ? '식을 써서 2~4줄로 풀고, 범위의 양 끝과 조건을 확인해요.' : '정답인 근거를 쓰고, 다른 후보가 답이 될 수 없는 까닭도 확인해요.'}
- value: work에서 나온 답. 답이 없거나 둘 이상이면 빈 문자열로 둬요.
- choices: 보기 5개. value를 글자 그대로 하나 넣고, 나머지 네 개는 자주 하는 실수에서 나오는 확실히 틀린 답으로 채워요. 번호(①, 1.)는 붙이지 않아요.${math ? '' : ' 맞는 문장이나 설명을 고르는 문제면 나머지 네 개에는 틀린 곳이 분명히 있어야 해요.'}
- answer: value와 같은 보기의 번호(1~5). 정답 번호는 문제마다 고루 섞어요.
- explain: 풀이의 핵심을 먼저 쓰고${math ? '(식과 나온 값까지)' : '(근거가 되는 규칙이나 사실까지)'}, 이어서 헷갈리기 쉬운 오답 하나가 틀린 까닭을 써요. 200자 이내 해요체. 주의하라는 말만 쓰지 않아요.
분수는 4/9처럼 숫자와 /로 써요. 단원 이름을 알 수 없으면 그 과목의 가장 가까운 기본 개념으로 내요. 실제 기출이나 교재 문장을 그대로 베끼지 않고, 확실하지 않은 사실은 쓰지 않아요.${avoid.length ? `\n이미 만든 문제와 다른 것을 물어요:\n${avoid.map(q => `- ${line(q, 80)}`).join('\n')}` : ''}
JSON으로만 답하세요: {"questions":[{"q":"","work":"","value":"","choices":["","","","",""],"answer":1,"explain":""}]}` }],
    max: math ? 5000 : 4000, json: true, schema: MAKE, think: math ? 'low' : '',
  };
}
// 검산: 문제와 보기만 보내요. 앞에서 고른 정답은 알려 주지 않아요
const checkJob = (p, qs) => ({
  parts: [{ text: `과목: ${line(p.subject, 20)}, 단원: ${line(p.unit, 40)}
아래 객관식 문제 ${qs.length}개를 하나씩 처음부터 직접 풀어 주세요. 잘못 만든 문제가 섞여 있어요. 답이 보기에 없거나, 맞는 보기가 둘 이상이거나, 묻는 것과 보기가 어긋난 문제를 찾는 일이에요.

${qs.map((x, i) => `[${i + 1}] ${x.q}\n${x.choices.map((c, k) => `${k + 1}) ${c}`).join('\n')}`).join('\n\n')}

문제마다 아래 차례대로 써요.
- n: 문제 번호
- work: 풀이. 계산 문제는 보기를 보지 말고 식으로 끝까지 풀고, 문법이나 사실을 묻는 문제는 보기 다섯 개를 하나씩 맞는지 따져요.
- value: 풀이에서 나온 답
- right: 맞는 보기의 번호를 모두. 없으면 빈 배열, 둘이 맞으면 둘 다 써요. 가장 가까운 것을 억지로 고르지 않아요.
- fit: 묻는 것과 보기의 종류가 맞고(지역을 물었는데 보기가 사건 이름이면 false), 답이 존재하며, 풀이에 자신이 있으면 true. 하나라도 아니면 false.
JSON으로만 답하세요: {"items":[{"n":1,"work":"","value":"","right":[1],"fit":true}]}` }],
  max: 3200, json: true, schema: CHECK, think: isMath(p.subject) ? 'medium' : 'low',
});

// 'n분의 m'처럼 말로 쓴 분수(가끔 '9지분의 4' 같은 오타도 나와요)를 m/n으로 통일해요
const frac = t => clip(t, 1000).replace(/(\d+)\s*[가-힣]?분의\s*(\d+)/g, '$2/$1');
const choice = c => line(frac(c).replace(/^\s*(?:[①-⑤]|\(?[1-5][).]\s)/, ''), 120);
const bare = s => String(s).toLowerCase().replace(/[\s,'"‘’“”?()·]|\.(?!\d)/g, '');
// 풀이에서 나온 값이 몇 번 보기인지. 0 보기에 없거나 같은 보기가 둘 · -1 글자만으로는 알 수 없음
export function placeOf(value, choices, n) {
  if (!tidy(value)) return 0;
  const c = pickCheck(value, choices, n), v = bare(choice(value));
  if (c.why) return c.why === 'ok' ? n : c.why === 'other' ? c.at : 0;
  const at = f => choices.map((x, i) => (f(bare(x)) ? i + 1 : 0)).filter(Boolean), same = at(x => x === v);
  if (same.length) return same.length === 1 ? same[0] : 0;
  const near = at(x => (x.length >= 4 && v.includes(x)) || (v.length >= 4 && x.includes(v))); // "전주 화약입니다"처럼 말이 덧붙은 값
  return near.length === 1 ? near[0] : -1;
}
// 풀이 도중에 문제를 바꾼 흔적. 앞에 적힌 문제와 풀이가 서로 안 맞아요
const SWAP = /(문제|문항|보기|선택지|숫자|조건|상수|계수)(을|를) (다시 )?(바꿔|바꾸|바꿉|고쳐|고치|고칩|수정|변경|조정)|보기에 없/;
const FORMULA = /[=<>≤≥→⇒]|\d\s*[+×÷*/^-]\s*\d/;
// AI가 준 문제를 다시 확인해요. 값이 보기에 없는 문제, 보기가 겹치는 문제는 버려요
export function cleanQuiz(o, p) {
  const math = isMath(p?.subject), out = [], seen = new Set();
  for (const x of (Array.isArray(o?.questions) ? o.questions : []).slice(0, 12)) {
    const q = frac(x?.q).slice(0, 500).trim(), choices = (Array.isArray(x?.choices) ? x.choices : []).map(choice), work = frac(x?.work).trim(), explain = trimVoice(dropEcho(frac(x?.explain))).slice(0, 500);
    if (!q || !explain || choices.length !== 5 || !choices.every(Boolean) || new Set(choices.map(bare)).size !== 5 || seen.has(bare(q)) || SWAP.test(work)) continue;
    const answer = placeOf(frac(x?.value), choices, Math.round(+x?.answer)); if (answer < 1) continue;
    const said = /정답은?\s*:?\s*([①-⑤]|[1-5]번)/.exec(explain)?.[1], no = said ? '①②③④⑤'.indexOf(said) + 1 || +said[0] : 0; if (no && no !== answer) continue;
    // 계산 과목인데 해설에 식이 하나도 없으면 풀이를 앞에 붙여요
    seen.add(bare(q)); out.push({ q, choices, answer, explain: math && work && !FORMULA.test(explain) ? `${line(work, 400)}\n${explain}` : explain });
  }
  return out;
}
// 검산 답을 읽어 남길 문항만 돌려줘요. 읽을 수 없으면 null
export function passQuiz(qs, o) {
  const by = new Map();
  for (const x of Array.isArray(o?.items) ? o.items : []) {
    const n = Math.round(+x?.n); if (!(n >= 1 && n <= qs.length) || by.has(n)) continue;
    const right = [...new Set((Array.isArray(x?.right) ? x.right : []).map(v => Math.round(+v)))]; let at = right.length === 1 ? right[0] : 0;
    // 풀이의 값이 보기에 없는데 가까운 번호를 고른 것, 번호를 잘못 옮긴 것까지 가려요
    if (at) { const v = placeOf(frac(x?.value), qs[n - 1].choices, at); if (v >= 0 && tidy(x?.value)) at = v; }
    by.set(n, x?.fit === false ? 0 : at);
  }
  return by.size ? qs.filter((x, i) => by.get(i + 1) === x.answer) : null;
}
// first: 처음 받은 답(글자, 잘렸는지). call(job)은 AI를 한 번 더 부르고 { text, end } 또는 null. left()는 남은 시간(밀리초)
export async function runQuiz(p, first, call, left) {
  const read = a => (a?.text ? readJson(a.text, a.end === 'cut') : null), check = async qs => (qs.length && left() > 6000 ? passQuiz(qs, read(await call(checkJob(p, qs)))) : null);
  let made = cleanQuiz(read(first), p), again = '', good = made.length ? await check(made) : [], skip = good === null; // skip 검산을 못 함
  const log = `${skip ? '?' : good.length}/${made.length}`; // 배포 확인용: 남긴 문항/만든 문항
  if (!skip && good.length < QUIZ_MIN && left() > 12000) {
    const old = new Set(made.map(x => bare(x.q))), more = cleanQuiz(read(await call(quizJob(p, made.map(x => x.q)))), p).filter(x => !old.has(bare(x.q))), ok = await check(more); again = `+${ok ? ok.length : '?'}/${more.length}`;
    if (ok) good = [...good, ...ok]; else if (!good.length && more.length) { made = more; skip = true; }
  }
  const questions = (skip ? made : good).slice(0, QUIZ_MAX);
  return { log: log + again, ...(questions.length ? { out: { questions, ...(skip ? { check: 'unchecked' } : {}) } } : { error: QUIZ_ERR }) };
}
