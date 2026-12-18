// ───────── 문제 사진 풀이(마킹쌤): AI 답을 나누고, 오답노트에 남길 모양으로 바꿔요 ─────────
// 사진은 저장하지 않아요. 여기 오는 건 AI가 쓴 글뿐이에요.
export const PHOTO_SUBJECT = '수학'; // 처음엔 수학 한 과목만 (#28)
export const PHOTO_MAX = 100; // 오답노트에 남기는 사진 풀이 개수 한도
const CIRCLE = { '①': '1', '②': '2', '③': '3', '④': '4', '⑤': '5' };
export const NOT_READ = '수학 문제를 읽지 못했어요';

// AI 답 형식 (api/ai.js photosolve):
//   문제: 한 줄 요약
//   **1. 단계별 풀이** … **2. 핵심 개념** … **정답**: ③
//   ===
//   비슷한 연습 문제
//   ---
//   그 문제의 정답과 풀이
export function parsePhoto(text) {
  const t = String(text || '').replace(/\r/g, '').trim();
  if (!t || t.startsWith(NOT_READ)) return null;
  const [head, ...rest] = t.split(/\n={3,}\s*\n/);
  const sim = rest.join('\n').trim();
  const m = head.match(/^\s*문제\s*[:：]\s*(.+)$/m);
  const title = m ? m[1].replace(/\*\*/g, '').trim().slice(0, 60) : '';
  const solve = (m ? head.replace(m[0], '') : head).trim();
  // 풀이 중간에도 "정답"이 나올 수 있어서 마지막 것을 써요
  const a = [...solve.matchAll(/정답\s*\**\s*[:：]?\s*\**\s*([①②③④⑤]|-?\d+(?:\.\d+)?)/g)].pop();
  const k = a ? CIRCLE[a[1]] || a[1] : '';
  return { title, solve, k, sim };
}

// 저장된 사진 풀이를 읽을 때 빠진 칸을 채워요 (옛 데이터·다른 기기에서 온 데이터도 깨지지 않게)
const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
export function cleanPhotoNotes(list, td) {
  return (Array.isArray(list) ? list : []).filter(x => x && typeof x === 'object' && !Array.isArray(x) && x.id).map(x => ({
    id: String(x.id), subject: String(x.subject || PHOTO_SUBJECT), title: String(x.title || ''), date: isDay(x.date) ? x.date : td,
    k: String(x.k ?? ''), ai: String(x.ai || ''), sim: String(x.sim || ''), memo: String(x.memo || ''),
    status: x.status === 'done' ? 'done' : 'open', tries: Number.isFinite(+x.tries) ? +x.tries : 0, due: isDay(x.due) ? x.due : td, solved: isDay(x.solved) ? x.solved : '',
  }));
}
