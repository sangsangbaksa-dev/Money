// 사진 풀이·오답 해설·비슷한 문제의 요청 글 (api/ai.js가 씀). 새로 만드는 연습 문제는 모두 "문제 → --- → 풀이·검산·정답" 차례예요
import { NOTE, PRAC } from './_answer.js';
import { verify } from './_check.js';
import { mendSolution, ready, talky } from './_item.js';
import { clip, isMath, line } from './_kinds.js';
import { subjectNote } from './_quiz.js';
import { mimeOf } from './_scan.js';

// 풀이를 다 쓴 뒤 나온 값을 적고, 그다음 정답을 고르게 해요. 검산·보기 줄은 서버가 견준 뒤 지워요(_answer.js의 checkSolve)
const CHECK = '검산: (풀이 끝에 나온 값이나 답의 내용만. 보기 번호는 쓰지 말아요)';
const SHOWN = '보기: (객관식이면 사진의 보기를 ① … ② … ③ … ④ … ⑤ … 한 줄로 그대로. 단답형이면 이 줄은 빼요)';
const FORM = { mc: '①~⑤ 중 하나', short: '숫자 하나' };
const NEWQ = (m, form = '', subject = '') => `연습 문제의 풀이를 짧게 먼저 쓰고, ${m ? '"검산: (나온 값만)" 줄을 쓴 다음, ' : ''}맨 끝 줄에 "정답: (${FORM[form] || '객관식이면 ①~⑤ 중 하나, 단답형이면 숫자 하나'})"를 써요. 풀이에는 식이나 근거를 써요. 연습 문제는 쓰기 전에 끝까지 풀어 보고 답이 보기에 정확히 하나 있는지 확인한 것만 내요. 풀이 도중에 문제나 보기를 바꾸지 않아요. 연습 문제 글에는 답이 되는 말을 쓰지 않고, 풀이에는 고쳐 쓴 흔적이나 혼잣말을 남기지 않아요.${subjectNote(subject)}`;
export function practiceJob(kind, p) {
  if (kind === 'explain') {
    const m = isMath(p.subject);
    const t = `${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''} ${+p.q || '?'}번 문항을 틀렸어요.
내 답: ${clip(p.mine, 10)} / 정답: ${clip(p.answer, 10)}${p.unit ? ` / 단원: ${clip(p.unit, 30)}` : ''}${p.memo ? `\n내 메모: ${clip(p.memo, 400)}` : ''}
${p.image ? `첨부한 사진이 그 문제예요. 먼저 직접 풀어 보고 아래 순서와 제목 그대로 써 주세요. 풀이에서 나온 답이 위의 정답과 다르면 억지로 맞추지 말고 나온 그대로 써요.
**1. 단계별 풀이**: 풀이를 1), 2), 3)… 단계로.
${m ? `${CHECK}\n${SHOWN}\n` : ''}정답: (객관식이면 ①~⑤ 중 하나, 단답형이면 숫자 하나만)
**2. 핵심 개념**: 이 문제가 묻는 개념 한두 줄.
**3. 함정**: 내 답(${clip(p.mine, 10)})이 나오기 쉬운 이유와 출제자가 판 함정.
**4. 비슷한 연습 문제**: 같은 개념, 숫자와 상황을 바꾼 새 문제 1개(기출 베끼기 금지).
그다음 줄에 --- 만 쓰고, 그 아래에 ${NEWQ(false, '', clip(p.subject, 20))} 800자 안팎.` : '문제 사진은 없어요. 이 정보로 틀린 이유로 흔한 경우와, 다시 풀 때 점검할 것을 알려 주세요.\n마지막에 비슷한 실수를 막는 습관 한 가지를 적어 주세요. 400자 안팎.'}`;
    const parts = [{ text: t }];
    if (p.image) parts.unshift({ inline_data: { mime_type: mimeOf(p), data: p.image } });
    return { parts, max: p.image ? 1800 : 900, think: p.image && m ? 'low' : '' };
  }
  if (kind === 'similar') {
    const t = `${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''}${p.unit ? ` · 단원 ${clip(p.unit, 30)}` : ''}에서 ${+p.q || '?'}번을 틀렸어요(정답 ${clip(p.answer, 10)}).
${p.image ? '첨부한 사진의 문제와 같은 개념·비슷한 난이도로' : '이 단원의 수능형으로'} 새 연습 문제 1개를 만들어 주세요. 실제 기출을 그대로 베끼지 말고 숫자와 상황을 바꿔 주세요.
${p.short ? '답이 자연수 하나인 단답형으로.' : '①~⑤ 다섯 선택지 객관식으로.'}
형식: 머리말이나 제목 없이 첫 줄부터 문제만 쓰고, 그다음 줄에 --- 만 쓰고, 그 아래에 ${NEWQ(isMath(p.subject), p.short ? 'short' : 'mc', clip(p.subject, 20))}`;
    const parts = [{ text: t }];
    if (p.image) parts.unshift({ inline_data: { mime_type: mimeOf(p), data: p.image } });
    return { parts, max: 1100, think: isMath(p.subject) ? 'low' : '' };
  }
  // 문제 사진 풀이 (#28): 처음엔 수학 한 과목만. 사진은 이 요청에만 쓰고 어디에도 남기지 않아요(캐시 키도 해시만)
  // 비슷한 문제는 similar와 같은 형식(문제 → --- → 정답과 풀이)이라 오답노트에서 같은 모양으로 보여요
  if (kind === 'photosolve') {
    if (!p.image) return null;
    const t = `첨부한 사진은 학생이 찍은 고등 수학 문제예요(수능·내신 범위).${p.mine ? ` 학생이 고른 답: ${clip(p.mine, 10)}` : ''}
아래 형식과 제목 그대로 써 주세요. 수식은 LaTeX 말고 x^2, √, ∫, ≤ 같은 보통 글자로 써요. 학생이 고른 답이 있어도 그 답에 맞추지 말고 직접 풀어요.
문제: (사진 속 문제의 핵심을 40자 안쪽 한 줄로)
**1. 단계별 풀이**: 1), 2), 3)… 단계로. 계산을 건너뛰지 말아요.
**2. 핵심 개념**: 이 문제가 묻는 개념 한두 줄.
${CHECK}
${SHOWN}
**정답**: 객관식이면 ①~⑤ 중 하나, 단답형이면 숫자 하나만.
그다음 줄에 === 만 쓰고, 그 아래에 같은 개념·비슷한 난이도의 새 연습 문제 1개를 써요. 기출을 그대로 베끼지 말고 숫자와 상황을 바꿔요. 원래 문제가 객관식이면 ①~⑤ 다섯 선택지 객관식, 단답형이면 답이 자연수 하나인 단답형으로.
연습 문제 다음 줄에 --- 만 쓰고, 그 아래에 ${NEWQ(true)}
사진이 수학 문제가 아니거나 문제를 읽을 수 없으면 다른 말 없이 "수학 문제를 읽지 못했습니다" 한 줄만 써요. 모두 합쳐 1000자 안쪽.`;
    return { parts: [{ inline_data: { mime_type: mimeOf(p), data: p.image } }, { text: t }], max: 2200, temp: 0.3, think: 'low' };
  }
  return null;
}

// ───────── 연습 문제 하나의 검산 ─────────
export const SIM_ERR = '정답이 확실한 문제를 만들지 못했습니다. 사용 횟수는 줄지 않았으니 단원을 구체적으로 적거나 문제 사진을 넣고 다시 눌러 주세요';
// 연습 문제가 답의 알맹이인 것. 어긋나면 다시 만들어요
export const LONE = new Set(['similar', 'misread']);
// 다시 만들 때 요청 앞에 붙이는 말
export const redo = q => `앞에서 만든 연습 문제는 다시 풀어 보니 정답이 맞지 않았어요.${q ? ` 이 문제는 다시 쓰지 않아요: ${line(q, 160)}` : ''}\n이번에는 답이 간단하게 나오는 숫자나 분명한 사실로 새로 만들고, 보기를 쓰기 전에 끝까지 풀어요.\n\n`;
const cut = (t, re) => { const at = t.search(re); return (at < 0 ? t : t.slice(0, at)).trimEnd(); };
// 답이 확인되지 않은 연습 문제를 글에서 빼요. 비슷한 문제(similar)는 그 문제가 전부라 실패로 알려요
const without = {
  similar: () => null,
  misread: t => cut(t, /\n[ \t*#]*3\.[ \t*]*확인 문항|\n-{3,}\n/) + '\n\n확인 문항은 정답이 확실하지 않아 넣지 않았습니다. 다시 누르면 새로 만듭니다.',
  photosolve: t => cut(t, /\n={2,}\n/) + '\n\n비슷한 연습 문제는 정답이 확실하지 않아 넣지 않았어요.',
  explain: t => cut(t, PRAC) + '\n\n비슷한 연습 문제는 정답이 확실하지 않아 넣지 않았어요.',
};
// 검산을 못 했다는 말은 접힌 풀이 속이 아니라 문제 바로 위에 둬요. 확인 문항(misread)은 그 부분만 인쇄해 나눠 주므로 선생님이 보는 맨 위에 적어요
function warned(kind, text, q) {
  const at = kind === 'misread' ? 0 : text.lastIndexOf(q); if (at <= 0) return `${NOTE.unsure}\n\n${text}`;
  return `${text.slice(0, at).trimEnd()}\n${NOTE.unsure}\n${text.slice(at)}`;
}
// r: 정리한 답(settle). r.item 은 검산할 문제 — 없음(undefined)이면 연습 문제가 없는 답, null이면 풀이와 정답이 이미 어긋났거나 읽을 수 없는 문제
// remake(어긋난 문제)로 한 번만 다시 만들어요. 다시 만들 수 없으면(null) 바로 빼요
export async function prove(kind, p, r, remake, call, left) {
  if (!r.out || r.item === undefined) return { ...r, log: '' };
  const meta = { subject: p.subject || (kind === 'photosolve' ? '수학' : ''), unit: line(p.unit || p.type, 40), quick: !LONE.has(kind) };
  // true 맞음 · false 어긋남 · null 검산 못 함
  const look = async x => {
    const y = x.item && ready(x.item, meta); if (!y) return false; // 빈칸이 없는 빈칸 문제처럼 규칙으로 걸러지는 것은 검산을 부르지 않아요
    if (y.q !== x.item.q) { const at = x.out.text.lastIndexOf(x.item.q); if (at < 0) return false; x.out.text = x.out.text.slice(0, at) + y.q + x.out.text.slice(at + x.item.q.length); }
    const v = await verify(meta, [y], call, left); if (v) x.out.text = mendSolution(v.mend(x.out.text), v.works[0], isMath(meta.subject)); return v && v.marks[0] !== 'bad';
  };
  let ok = await look(r), log = ok === null ? '?/1' : `${+ok}/1`;
  if (ok === false && remake && left() > 12000) {
    const s = await remake(r.item?.q || '');
    if (s?.out && s.item !== undefined) { r = s; ok = await look(s); log += ok === null ? '+?/1' : `+${+ok}/1`; }
  }
  if (ok) return { ...r, log };
  const main = LONE.has(kind); // 표시(check)를 붙인 답은 저장하지 않아서, 다시 누르면 새로 만들어요
  // 검산도 못 했는데 풀이가 '다시 계산하면'처럼 헤맨 글이면 표시를 붙여도 보여 줄 수 없어요. 어긋난 문제와 똑같이 빼요
  const lost = ok === null && talky(r.out.text.slice(Math.max(0, r.out.text.lastIndexOf(r.item.q))));
  if (ok === null && !lost) return { ...r, log, out: { ...r.out, text: warned(kind, r.out.text, r.item.q), ...(main ? { check: 'unchecked' } : {}) } };
  const text = without[kind](r.out.text);
  return text === null ? { log, error: SIM_ERR, code: 502 } : { ...r, log, out: { ...r.out, text, ...(main ? { check: 'dropped' } : {}) } };
}
