// 학원 도구: 시험지 유형 이름(qtag)·같은 오답 풀이(misread)·맞춤 재시험(retest) (api/ai.js가 씀)
import { SWAP, bare, choice, frac, placeOf, runSet } from './_check.js';
import { deep, piSign } from './_answer.js';
import { allDiffer } from './_item.js';
import { clip, isMath } from './_kinds.js';
import { subjectNote } from './_quiz.js';
import { mimeOf } from './_scan.js';
import { fixEnd } from './_voice.js';

// 오개념 풀이(misread)에 담을 내용. 답에 그대로 옮겨 쓰면 지워요
export const MISREAD = [
  '첫 칸에는 학생이 어떤 개념이나 조건을 잘못 봤을지 한두 가지를 문항의 식이나 낱말을 들어 써요',
  '확실하지 않은 일이니 "~로 본 것 같습니다"처럼 추측으로 써요',
  '둘째 칸에는 선생님이 칠판에 그대로 옮겨 적을 수 있는 식이나 문장을 한두 줄로 써요',
  '셋째 칸에는 같은 오해가 있으면 틀리는 새 객관식 문항 하나를 보기 ①~⑤까지 써요. 원래 문항은 베끼지 않아요',
  '셋째 칸의 문항은 쓰기 전에 직접 풀어서 맞는 보기가 정확히 하나인지 확인해요',
  '풀이 칸에는 셋째 칸 문항의 풀이를 한 줄로 쓰고, 정답 칸에는 맞는 보기 번호를 ①~⑤ 가운데 하나만 써요',
];
const arr = (a, k) => (Array.isArray(a) ? a : []).slice(0, k);
const STR = { type: 'STRING' }, OBJ = (properties, required = Object.keys(properties)) => ({ type: 'OBJECT', properties, required });
// AI는 여기 적은 차례대로 써요. 풀이와 값을 보기보다 먼저 쓰게 해서, 보기에 맞춰 답을 고르는 일을 줄여요
const RETEST = OBJ({ questions: { type: 'ARRAY', items: OBJ({ q: STR, work: STR, value: STR, choices: { type: 'ARRAY', items: STR }, answer: { type: 'INTEGER' } }) } });
// made: 이번 요청에서 이미 만들었다가 모자라서 다시 만들 때, 겹치지 않게 보여 줄 문항들
export function academyJob(kind, p, made = []) {
  // 학원 시험지 분석: 문항 글을 받아 문항마다 유형(단원·개념) 이름을 붙여요. 결과는 "번호|유형" 줄로
  if (kind === 'qtag') {
    const qs = arr(p.qs, 100).map(x => ({ n: Math.max(1, Math.min(100, Math.round(+x?.n || 0))), t: clip(x?.t, 260) })).filter(x => x.t);
    const known = arr(p.known, 20).map(t => clip(t, 16)).filter(Boolean);
    // 스캔한 시험지(글자 없는 PDF): 한 페이지 사진에서 문항 번호·유형·문항 핵심을 읽어요
    if (p.image) return { parts: [{ inline_data: { mime_type: mimeOf(p), data: p.image } }, { text: `과목: ${clip(p.subject, 20) || '모름'}\n첨부한 사진은 학원 자체 시험지의 한 페이지예요. 문제를 풀지 말고, 이 페이지에 보이는 문항마다 유형 이름을 붙여 주세요. 유형은 단원이나 핵심 개념으로 2~10자 한국어(예: 이차함수 최대최소, 관계대명사, 빈칸 추론). 비슷한 문항은 같은 이름을 써요.${known.length ? ` 이미 쓰는 유형: ${known.join(', ')}. 맞으면 이 이름을 그대로 써요.` : ''}\n다른 말 없이 한 줄에 하나씩 "번호|유형|문항 핵심" 형식으로만 써 주세요. 문항 핵심은 문제 글을 60자 안쪽으로 그대로 옮겨요. 번호가 안 보이는 문항은 빼요.` }], max: 2400, temp: 0.2, copy: true };
    if (!qs.length) return null;
    return { parts: [{ text: `과목: ${clip(p.subject, 20) || '모름'}\n학원 자체 시험지의 문항들이에요.\n${qs.map(q => `[${q.n}] ${q.t}`).join('\n')}\n\n문항마다 유형 이름을 하나씩 붙여 주세요. 유형은 단원이나 핵심 개념으로 2~10자 한국어(예: 이차함수 최대최소, 관계대명사, 빈칸 추론). 비슷한 문항은 같은 이름을 써서 유형이 8개를 넘지 않게 해 주세요.${known.length ? ` 이미 쓰는 유형: ${known.join(', ')}. 맞으면 이 이름을 그대로 써요.` : ''}\n다른 말 없이 한 줄에 하나씩 "번호|유형" 형식으로만 써 주세요.` }], max: 2400, temp: 0.2, copy: true };
  }
  // 학원: 반 학생 여럿이 같은 오답을 고른 문항. 왜 그 답에 끌렸을지, 수업에서 짚을 말, 오해를 가려낼 확인 문항 1개
  if (kind === 'misread') {
    const q = clip(p.q, 700).trim(), pick = Math.round(+p.pick), right = Math.round(+p.right), C = '①②③④⑤';
    if (q.length < 8 || !(pick >= 1 && pick <= 5) || !(right >= 1 && right <= 5) || pick === right) return null;
    const n = Math.max(0, Math.min(999, Math.round(+p.n) || 0)), k = Math.max(0, Math.min(n, Math.round(+p.k) || 0));
    return { parts: [{ text: `과목: ${clip(p.subject, 20) || '모름'}, 학년: ${clip(p.grade, 10) || '모름'}${p.type ? `, 유형: ${clip(p.type, 16)}` : ''}\n학원 시험 문항이에요(보기가 잘려 있을 수 있어요).\n${q}\n\n정답은 ${C[right - 1]}번인데 반 ${n}명 중 ${k}명이 ${C[pick - 1]}번을 골랐어요. 선생님이 다음 수업에서 짚어 줄 수 있게 선생님에게 쓰는 글이에요.

담을 내용(이 설명은 답에 옮겨 쓰지 않아요)
${MISREAD.map(t => `- ${t}`).join('\n')}${subjectNote(clip(p.subject, 20)).replace(/\n/g, '\n- ')}${isMath(p.subject) ? '\n- 검산 칸에는 그 풀이에서 나온 값만 써요. 보기 번호는 쓰지 않아요' : ''}

답은 아래 틀에 내용만 채워서 쓰고, 제목은 그대로 둬요. 인사말 없이 1번 제목부터 시작해요. 수식은 LaTeX 없이 글자로(1/9, x^2), 그리스 문자는 α, β 기호로, 굵은 글씨 없이 500자 안팎.
1. 왜 ${C[pick - 1]}번에 끌렸을까:
2. 수업에서 짚을 말:
3. 확인 문항:
---
풀이:
${isMath(p.subject) ? '검산:\n' : ''}정답:` }], max: 1300, temp: 0.4, think: isMath(p.subject) ? 'low' : '' };
  }
  // 학원 학생 맞춤 재시험: 약한 유형의 비슷한 새 문항. 검산에서 빠질 것까지 6개 만들어 5개까지 보내요
  if (kind === 'retest') {
    const types = arr(p.types, 3).map(t => clip(t, 16)).filter(Boolean);
    if (!types.length) return null;
    const samples = arr(p.samples, 4).map(t => clip(t, 260)).filter(Boolean);
    const v = Math.min(9, Math.max(0, parseInt(p.v, 10) || 0)); // 다시 만들기 횟수
    // 앞 세트 문항 첫 줄들. AI는 앞 세트를 기억하지 못해서, 겹치지 않게 하려면 직접 보여 줘야 해요
    const avoid = [...(v ? arr(p.avoid, 10) : []), ...made].map(t => clip(t, 160).replace(/\s+/g, ' ').trim()).filter(Boolean);
    return { parts: [{ text: `과목: ${clip(p.subject, 20) || '모름'}, 학년: ${clip(p.grade, 10) || '모름'}\n학원 선생님이 나눠 줄 재시험지를 만들어요. 학생에게 말을 걸지 말고 시험지 문장(~하시오, ~은?)으로만 써요.\n이 학생이 약했던 유형: ${types.join(', ')}\n${samples.length ? `학생이 틀린 원래 문항(참고만, 그대로 베끼지 말 것):\n${samples.map((t, i) => `${i + 1}) ${t}`).join('\n')}\n` : ''}\n이 유형을 다시 연습할 새 객관식 문항 6개를 만들어 주세요. 원래 문항과 같은 개념·비슷한 난이도로, 숫자와 상황은 바꿔요. 6문항은 서로 다른 상황·물음으로 내요(같은 문장에 숫자만 바꾸지 않기).${v ? ` 이번이 ${v + 1}번째 세트라 앞에 만든 세트와 겹치지 않게 다른 상황·숫자·물음으로 내요.` : ''}${avoid.length ? `\n앞에서 만든 문항(같은 식·같은 물음을 다시 쓰지 말고, 이 유형의 다른 물음으로):\n${avoid.map(t => `- ${t}`).join('\n')}\n\n지킬 것:` : ''}\n- 문항마다 q → work → value → choices → answer 차례로 써요.\n- q는 조건을 빠짐없이 적어 답이 하나로 정해지게 하고, 답이 되는 말은 문항 글에 쓰지 않아요.\n- work에는 보기를 만들기 전에 직접 끝까지 푼 풀이를 2~3줄로 쓰고, value에는 거기서 나온 답만 써요(번호 말고).\n- choices는 보기 5개(①~⑤ 기호 없이 내용만). value를 글자 그대로 하나 넣고 나머지 네 개는 확실히 틀린 답으로 채워요. answer는 value와 같은 보기의 번호(1~5).\n- 수식은 LaTeX($, \\frac) 없이 1/9, x^2 처럼 글자로 써요. 그리스 문자는 α, β처럼 기호로 쓰고 한글로 풀어 쓰지 않아요. 굵은 글씨·꾸밈 말 없이.\n- work에는 고쳐 쓴 흔적이나 혼잣말을 남기지 않고, 보기 번호를 쓰지 않아요.${subjectNote(String(p.subject || '')).replace(/\n/g, '\n- ')}` }], max: 4200, json: true, schema: RETEST, temp: v ? 0.7 : 0.4, think: isMath(p.subject) ? 'low' : '' };
  }

  return null;
}

// ───────── 재시험 만들기 ─────────
export const RETEST_ERR = '정답이 확실한 문항을 만들지 못했습니다. 유형 이름을 조금 더 구체적으로 적고 다시 눌러 주세요';
export function cleanRetest(o, p) {
  const greek = /수학/.test(String(p.subject)) ? t => t.replace(/알파(?!벳)/g, 'α').replace(/베타/g, 'β') : t => t, seen = new Set(), t = (v, n) => greek(clip(v, n).replace(/\\/g, '').trim()); // 한글로 풀어 쓴 알파·베타는 기호로
  return (Array.isArray(o?.questions) ? (isMath(p.subject) ? deep(o.questions, piSign) : o.questions) : []).slice(0, 8).map(x => {
    const choices = (Array.isArray(x?.choices) ? x.choices : []).slice(0, 5).map(c => t(choice(c), 200)), n = Math.round(+x?.answer || 0), at = placeOf(frac(clip(x?.value, 220)), choices, n, x?.q);
    return { q: t(x?.q, 1001), choices, answer: at < 0 ? n : at, explain: fixEnd(t(x?.work, 300).replace(/\s+/g, ' ')) };
  }).filter(x => x.q && x.q.length <= 1000 && x.choices.length === 5 && x.choices.every(Boolean) && allDiffer(x.choices, x.q) && x.answer >= 1 && x.answer <= 5 && !SWAP.test(x.explain) && !seen.has(bare(x.q)) && seen.add(bare(x.q)));
}
const NO = '①②③④⑤', FEW = 3, FULL = 5;
// 학생에게 인쇄해 주는 문항이라, 다시 풀어 답이 맞는 것만 보내요. 화면은 --- 앞을 문항, 뒤를 정답으로 읽어요
export async function runRetest(p, first, call, left) {
  const { list, skip, log } = await runSet({ meta: { subject: p.subject, unit: arr(p.types, 3).map(t => clip(t, 16)).join(', ') }, first, clean: o => cleanRetest(o, p), again: made => academyJob('retest', p, made), min: FEW, max: FULL }, call, left);
  if (list.length < 2) return { log, error: RETEST_ERR };
  const note = skip ? '검산을 마치지 못한 문항입니다. 나눠 주기 전에 직접 풀어 정답을 확인해 주세요.\n' : list.length < FULL ? `다시 풀었을 때 답이 어긋난 문항은 빼고 ${list.length}문항만 넣었습니다.\n` : '';
  const text = list.map((x, i) => `${i + 1}. ${x.q}\n${x.choices.map((c, k) => `${NO[k]} ${c}`).join('\n')}`).join('\n\n') + `\n---\n${note}` + list.map((x, i) => `${i + 1}번 정답 ${NO[x.answer - 1]}  ${x.explain}`).join('\n');
  return { log, out: { text, ...(skip ? { check: 'unchecked' } : {}) } };
}
