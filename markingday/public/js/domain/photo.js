// ───────── 문제 사진 풀이(실전쌤): AI 답을 나누고, 오답노트에 남길 모양으로 바꿔요 ─────────
// 사진은 저장하지 않아요. 여기 오는 건 AI가 쓴 글뿐이에요.
export const PHOTO_SUBJECT = '수학'; // 처음엔 수학 한 과목만 (#28)
export const PHOTO_MAX = 100; // 오답노트에 남기는 사진 풀이 개수 한도
const CIRCLE = { '①': '1', '②': '2', '③': '3', '④': '4', '⑤': '5' };
export const NOT_READ = '수학 문제를 읽지 못했습니다';

// AI 답 형식 (api/ai.js photosolve):
//   문제: 한 줄 요약
//   **1. 단계별 풀이** … **2. 핵심 개념** … **정답**: ③
//   ===
//   비슷한 연습 문제
//   ---
//   그 문제의 정답과 풀이
// AI가 형식을 조금 어겨도(굵게 없음, "답:", 구분선 길이, 코드블록 감싸기) 최대한 뽑아요.
const ANS = String.raw`[①②③④⑤]|\(\s*[1-5]\s*\)|-?\d+(?:\.\d+)?(?:\s*\/\s*\d+)?`;
const ANS_LINE = new RegExp(String.raw`^[\s#>*\-·•\[(【]*(?:최종\s*)?(?:정답|답)[\s*\])】]*(?:은|는|[:：=])?[\s*]*(${ANS})`, 'gm');
const ANS_ANY = new RegExp(String.raw`정답[\s*\])】]*(?:은|는|[:：=])?[\s*]*(${ANS})`, 'g');
const SIM_HEAD = /^[ \t#>*]*(?:\d+\.[ \t]*)?\**[ \t]*(?:(?:비슷한|유사한?)[ \t]*(?:연습[ \t]*)?|연습[ \t]*)문제[ \t]*\**[ \t]*(?:[:：][ \t]*\**[ \t]*|$)/m;

// ①~⑤·(3)·"3번"처럼 객관식 보기 번호로 쓴 답인지 (단답형 3과 구별해요)
export const isChoiceAns = v => /^\s*(?:[①②③④⑤]|\(\s*[1-5]\s*\)|[1-5]\s*번)\s*$/.test(String(v ?? ''));

// 사용자가 넣거나 AI가 쓴 답을 "3"·"24" 같은 모양으로 맞춰요. 못 알아보면 ''.
export function normPhotoAns(v) {
  let x = String(v ?? '').trim().replace(/[()\s]/g, '').replace(/번$/, '');
  x = CIRCLE[x] || x;
  if (/^-?\d+\/\d+$/.test(x)) { const [a, b] = x.split('/').map(Number); return b ? String(+(a / b).toFixed(6)) : ''; }
  return /^-?\d+(?:\.\d+)?$/.test(x) ? String(+x) : '';
}

export function parsePhoto(text) {
  let t = String(text || '').replace(/\r/g, '').trim();
  // 코드블록으로 감싸 온 답은 벗겨요
  t = t.replace(/^```[\w-]*[ \t]*\n?/, '').replace(/\n?```\s*$/, '').trim();
  // 이전 응답에 쓰던 해요체도 판독 실패 안내로 처리합니다.
  const lead = t.replace(/^[\s*"'“]+/, '');
  if (!lead || lead.startsWith(NOT_READ) || lead.startsWith('수학 문제를 읽지 못했어요')) return null;
  // 구분선: === 줄(길이 상관없이 2개 이상)이 없으면 "비슷한 문제" 제목 줄에서 나눠요
  let [head, ...rest] = t.split(/\n[ \t]*={2,}[ \t]*(?:\n|$)/);
  if (!rest.length) {
    const h = t.match(SIM_HEAD);
    if (h && h.index > 0) { head = t.slice(0, h.index); rest = [t.slice(h.index + h[0].length)]; }
  }
  const split = rest.length > 0;
  // 비슷한 문제 안의 정답 구분선(--, ----, ***, ___, —)은 --- 로 맞춰요
  const sim = rest.join('\n').trim().replace(/^\s*(?:-{2,}|\*{3,}|_{3,}|[—–]{1,})\s*$/gm, '---').replace(/^---\n/, '').trim();
  const m = head.match(/^[ \t#>*]*\**\s*문제\s*\**\s*[:：]\s*\**\s*(.+)$/m);
  const title = m ? m[1].replace(/\*\*/g, '').trim().slice(0, 60) : '';
  const solve = (m ? head.replace(m[0], '') : head).trim().replace(/\n[ \t]*(?:-{2,}|\*{3,}|_{3,})[ \t]*$/, '').trim();
  // 풀이 중간에도 "정답"이 나올 수 있어서, 줄 맨 앞 "정답/답" 중 마지막 → 없으면 아무 데나 "정답" 중 마지막
  const lines = [...solve.matchAll(ANS_LINE)], pool = lines.length ? lines : [...solve.matchAll(ANS_ANY)];
  const a = pool.at(-1);
  // 구분 줄도 "비슷한 문제" 제목도 없는데 서로 다른 정답이 여럿 보이면, 뒤엣것이 연습 문제 정답일 수 있어요.
  // 그럴 땐 틀린 정답을 저장하느니 비워 두고 사용자가 넣게 해요.
  const seen = new Set(pool.map(x => normPhotoAns(x[1])).filter(Boolean));
  const k = a && (split || seen.size <= 1) ? normPhotoAns(a[1]) : '';
  return { title, solve, k, mc: !!k && (isChoiceAns(a[1]) || /^\s*번/.test(a.input.slice(a.index + a[0].length))), sim };
}

// 저장된 사진 풀이를 읽을 때 빠진 칸을 채워요 (옛 데이터·다른 기기에서 온 데이터도 깨지지 않게)
const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
export function cleanPhotoNotes(list, td) {
  return (Array.isArray(list) ? list : []).filter(x => x && typeof x === 'object' && !Array.isArray(x) && x.id).map(x => ({
    id: String(x.id), subject: String(x.subject || PHOTO_SUBJECT), title: String(x.title || ''), date: isDay(x.date) ? x.date : td,
    k: String(x.k ?? ''), mc: typeof x.mc === 'boolean' ? x.mc : /^[1-5]$/.test(String(x.k ?? '')), ai: String(x.ai || ''), sim: String(x.sim || ''), memo: String(x.memo || ''),
    status: x.status === 'done' ? 'done' : 'open', tries: Number.isFinite(+x.tries) ? +x.tries : 0, due: isDay(x.due) ? x.due : td, solved: isDay(x.solved) ? x.solved : '',
  }));
}
