// 이어 묻기(follow)와 학원 수업 계획(lesson)의 요청 글을 만들어요 (api/ai.js가 씀)
import { plainMath } from './_answer.js';
export const clip = (s, n) => (['string', 'number', 'boolean'].includes(typeof s) ? String(s).slice(0, n) : '');
export const line = (v, n) => clip(v, n).replace(/\s+/g, ' ').trim();
export const j = v => clip(JSON.stringify(v ?? null), 1500);
const arr = (a, k) => (Array.isArray(a) ? a : []).slice(0, k).filter(x => x && typeof x === 'object');
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v) || 0));
// 학생이 질문에 적은 전화번호·메일은 AI에 보내기 전에 가려요
export const hide = s => String(s ?? '').replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '(메일)').replace(/(?<!\d)01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g, '(전화번호)');
// 학생과 선생님이 줄여 적는 이름(수1·수Ⅱ·수상·확통·물1·생1·과탐·통과)도 수학·과학으로 봐요. 다른 낱말의 일부(점수1, 분수)는 빼요
export const isMath = s => /수학|물리|화학|생명|지구|과학|과탐|확률|통계|확통|미적|기하|대수(?!능)|(?<![가-힣])(?:[수물화생지]\s?[12ⅠⅡ](?!\d)|(?:수[상하]|통과)(?![가-힣]))/.test(String(s ?? ''));

export const FOLLOW_Q = 300, FOLLOW_PREV = 2400;
export const MORE_EMPTY = { follow: '이어서 물을 내용을 적어 주세요', lesson: '시험지 문항 글이 있어야 AI 메모를 쓸 수 있습니다. 시험 수정에서 시험지를 올려 주세요' };
// 앞에서 준 답 하나와 그 뒤로 주고받은 것 두 번까지를 함께 보내요. 사진은 다시 보내지 않아요
function follow(p) {
  const q = hide(clip(p.q, FOLLOW_Q)).trim(), prev = hide(clip(p.prev, FOLLOW_PREV)).trim();
  if (q.length < 2 || prev.length < 10) return null;
  const subject = line(p.subject, 20), topic = hide(clip(p.topic, 400)).trim();
  const hist = arr(p.hist, 9).slice(-2).map(x => ({ q: hide(line(x.q, 200)), a: hide(clip(x.a, 700)).trim() })).filter(x => x.q && x.a);
  return {
    parts: [{ text: `${subject ? `과목: ${subject}\n` : ''}${topic ? `학생이 처음 물은 것:\n"""\n${topic}\n"""\n` : ''}선생님이 앞에서 준 답:\n"""\n${prev}\n"""\n${hist.map(x => `이어서 물은 것: ${x.q}\n그때 준 답: ${x.a}\n`).join('')}\n학생이 이어서 묻는 말:\n"""\n${q}\n"""

이어서 묻는 말에만 해요체로 답해 주세요. 앞의 답이 반말이어도 따라 하지 않아요.
- 앞 답의 어느 단계나 문장을 묻는지 먼저 짚고, 그 부분만 더 잘게 나눠 설명해요. 앞 답을 통째로 되풀이하지 않아요.
- 답하기 전에 앞 답의 계산을 다시 해 봐요. 앞 답이 틀렸으면 "앞의 답에서 고칠 곳이 있어요"라고 먼저 말하고 고쳐요. 맞으면 학생이 의심해도 답을 바꾸지 말고 까닭을 설명해요.
- 문제 사진은 지금 볼 수 없어요. 앞 글에 없는 조건은 지어내지 말고, 꼭 필요하면 무엇을 적어 달라고 말해요.
- 수식은 LaTeX 말고 x^2, √, 1/2 같은 보통 글자로 써요.
350자 안팎.` }],
    max: 900, think: isMath(subject) ? 'low' : '',
  };
}

// 학원 수업 계획: 순서·시간은 화면이 이미 정했어요. AI는 문항마다 짚을 말만 붙여요. 문항 글(260자까지)·숫자·유형 이름만 받아요(학생 이름 없음).
// 문항 글이 없는 문항은 "개념을 다시 점검" 같은 빈말만 나와서 보내지 않아요
const LESSON_SCHEMA = { type: 'OBJECT', properties: { open: { type: 'STRING' }, items: { type: 'ARRAY', items: { type: 'OBJECT', properties: { q: { type: 'INTEGER' }, say: { type: 'STRING' } }, required: ['q', 'say'] } }, home: { type: 'STRING' } }, required: ['open', 'items', 'home'] };
const C = ['', '①', '②', '③', '④', '⑤'];
const lessonRows = p => arr(p.items, 20).map(x => ({ q: int(x.q, 0, 200), t: hide(line(x.t, 260)), rate: int(x.rate, 0, 100), min: int(x.min, 0, 60), type: line(x.type, 16), ans: int(x.ans, 0, 5), pick: int(x.pick, 0, 5), share: int(x.share, 0, 100) })).filter(x => x.q && x.t.length >= 8);
function lesson(p) {
  const rows = lessonRows(p); if (!rows.length) return null;
  const home = arr(p.home, 20).map(x => ({ q: int(x.q, 0, 200), rate: int(x.rate, 0, 100), type: line(x.type, 16) })).filter(x => x.q);
  return {
    parts: [{ text: `과목: ${line(p.subject, 20) || '모름'}, 학년: ${line(p.grade, 10) || '모름'}, 응시 ${int(p.n, 0, 999)}명, 다음 수업 ${int(p.min, 0, 300)}분 (개인 정보 없음)
수업에서 짚을 문항. 순서와 시간은 이미 정했으니 바꾸지 마세요. 문항 글은 뒤가 잘려 있을 수 있어요.
${rows.map(x => `[${x.q}번] 유형 ${x.type || '모름'}, 정답률 ${x.rate}%${x.pick && x.ans && x.pick !== x.ans ? `, 정답 ${C[x.ans]}, ${C[x.pick]}를 고른 학생 ${x.share}%` : ''}, ${x.min}분\n문항 글: ${x.t}`).join('\n')}
숙제로 넘길 문항: ${home.length ? home.map(x => `${x.q}번(${x.type || '유형 모름'}, ${x.rate}%)`).join(', ') : '없음'}

선생님이 수업 준비에 쓸 짧은 메모를 써 주세요. 문항 글에 있는 것만 근거로 쓰고, 잘린 뒷부분은 짐작하지 않아요.
- open: 수업을 여는 말이나 활동 한 문장(60자 안쪽). 위 문항 가운데 하나의 식이나 낱말을 써서 시작해요.
- items: 위 문항마다 q(번호)와 say. say는 그 문항에서 학생이 놓치기 쉬운 조건이나 첫 단계를 문항에 나온 식, 숫자, 낱말을 넣어 한 문장으로 써요(55자 안쪽). "개념을 다시 점검"처럼 어느 문항에나 맞는 말은 쓰지 않아요. 정답률 숫자는 되풀이하지 않아요.
- home: 숙제를 낼 때 덧붙일 안내 한 문장(60자 안쪽). 숙제가 없으면 빈 문자열.
모두 '~합니다'나 명사형으로 끝내요(해요체도 반말도 아님). LaTeX와 굵은 글씨는 쓰지 않아요.
JSON으로만 답하세요: {"open":"","items":[{"q":1,"say":""}],"home":""}` }],
    max: 1800, json: true, schema: LESSON_SCHEMA, think: isMath(p.subject) ? 'low' : '',
  };
}
// 어느 문항에나 붙일 수 있는 빈말. 이런 메모는 빼고 화면의 기본 말을 그대로 둬요
const VAGUE = /^[가-힣 ]{0,14}(?:개념|풀이|풀이 과정|유형|기본기|공식|내용)(?:을|를)?\s*(?:다시|한 번 더|먼저|함께)?\s*(?:점검|확인|정리|복습)(?:합니다|하기|해요|하세요)?[.]?$/;
// 보낸 문항 번호에 붙은 말만 남겨요
export function cleanLesson(o, p) {
  const want = new Set(lessonRows(p).map(x => x.q)), items = [], t = (v, n) => line(plainMath(v).replace(/\*\*/g, ''), n);
  for (const x of arr(o?.items, 40)) { const q = int(x.q, 0, 200), say = t(x.say, 90); if (say && !VAGUE.test(say) && want.delete(q)) items.push({ q, say }); }
  return items.length ? { out: { open: t(o.open, 120), items, home: t(o.home, 120) } } : { error: 'AI가 수업 메모를 만들지 못했습니다. 다시 눌러 주세요' };
}
export const buildMore = (kind, p) => (kind === 'follow' ? follow(p) : kind === 'lesson' ? lesson(p) : null);
