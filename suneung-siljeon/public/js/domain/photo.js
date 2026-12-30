import { validDay as isDay } from '../lib/calendar-day.js';
// ───────── 문제 사진 풀이(실전쌤): AI 답을 나누고, 오답노트에 남길 모양으로 바꿔요 ─────────
// 사진은 저장하지 않아요. 여기 오는 건 AI가 쓴 글뿐이에요.
export const PHOTO_SUBJECT = '수학'; // 처음엔 수학 한 과목만 (#28)
export const PHOTO_MAX = 100; // 오답노트에 남기는 사진 풀이 개수 한도
const CIRCLE = { '①': '1', '②': '2', '③': '3', '④': '4', '⑤': '5' };
export const NOT_READ = '수학 문제를 읽지 못했습니다';
// AI가 말끝을 바꿔 써도("못했어요"·"읽을 수 없습니다") 같은 뜻으로 알아들어요
const NOT_READ_RE = /^[\s*"'“]*수학\s*문제를\s*(?:읽지\s*못|읽을\s*수\s*없)/;

// AI 답 형식 (api/ai.js photosolve):
//   문제: 한 줄 요약
//   **1. 단계별 풀이** … **2. 핵심 개념** … **정답**: ③
//   ===
//   비슷한 연습 문제
//   ---
//   그 문제의 정답과 풀이
// AI가 형식을 조금 어겨도(굵게 없음, "답:", 구분선 길이, 코드블록 감싸기) 최대한 뽑아요.
const ANS = String.raw`[①②③④⑤]|\(\s*[1-5]\s*\)|-?(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?(?:\s*\/\s*\d+)?`;
// 숫자 뒤에 붙어도 되는 것: 단위, 말끝, 마침표, 띄어 쓴 괄호 설명. 그 밖(√·π·^·쉼표·"또는"·영문자 등)이 이어지면 안 읽어요
const UNIT = String.raw`(?:(?:cm|mm|km|m|kg|mg|g|mL|L)(?:\s*(?:[²³]|\^[23](?!\d)))?(?![A-Za-z/])|°C?|%|개|번(?!째)|도|원|명|살|세|초|분(?!의)|시간|일|년|가지|자리|장|권|쌍|회|점|배|마리|대|그루|병|잔|층|항)`;
const END = String.raw`(?:입니다|이에요|예요|이야|야|이다|다|[이가]\s*(?:됩니다|돼요|된다|정답))(?![가-힣])`;
const TAIL_OK = new RegExp(String.raw`^\s*(?:${UNIT})?(?:\s*${END})?(?:\s*$|\s*[.。](?![.\d])|\s*!+\s*$|\s*(?<=\s)\([^()√π^×÷*+]*\)|\s*\((?:${UNIT})\)\s*$)`);
const OR_MORE = /또는|혹은|\([2-5]\)/;
const MORE_CHOICE = /^\s*(?:번)?\s*(?:[,·\/]|과|와|및|또는|혹은|이나|or)?\s*(?:[①②③④⑤]|\(\s*[1-5]\s*\)|[1-5]\s*번)|^\s*(?:번)?\s*(?:[,·\/]|과|와|및|또는|혹은|이나|or)\s*[1-5](?!\d)/;
const ANS_LINE = new RegExp(String.raw`^[\s#>*\-·•\[(【]*(?:최종\s*)?(?:정답|답)[\s*\])】]*(?:은|는|[:：=])?[\s*]*(${ANS})`, 'gm');
const ANS_ANY = new RegExp(String.raw`정답[\s*\])】]*(?:은|는|[:：=])?[\s*]*(${ANS})`, 'g');
const SIM_HEAD = /^[ \t#>*]*(?:\d+\.[ \t]*)?\**[ \t]*(?:(?:비슷한|유사한?)[ \t]*(?:연습[ \t]*)?|연습[ \t]*)문제[ \t]*\**[ \t]*(?:[:：][ \t]*\**[ \t]*|$)/m;

// ①~⑤·(3)·"3번"처럼 객관식 보기 번호로 쓴 답인지 (단답형 3과 구별해요)
export const isChoiceAns = v => /^\s*(?:[①②③④⑤]|\(\s*[1-5]\s*\)|[1-5]\s*번)\s*$/.test(String(v ?? ''));

// 사용자가 넣거나 AI가 쓴 답을 "3"·"24" 같은 모양으로 맞춰요. 못 알아보면 ''.
export function normPhotoAns(v) {
  let x = String(v ?? '').trim().replace(/[０-９．／－]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/−/g, '-').replace(/[()\s]/g, '').replace(/번$/, '');
  x = CIRCLE[x] || x;
  if (/^-?\d+\/\d+$/.test(x)) { const [a, b] = x.split('/').map(Number); return b ? String(+(a / b).toFixed(6)) : ''; }
  return /^-?\d+(?:\.\d+)?$/.test(x) ? String(+x) : '';
}

// 찾은 답 뒤를 그 줄 끝까지 보고, 숫자 하나(또는 보기 번호)로 딱 떨어질 때만 돌려줘요. 아니면 ''
const restOf = m => m.input.slice(m.index + m[0].length).split('\n')[0].replace(/[*`$]|\p{Extended_Pictographic}|\uFE0F/gu, '');
function readAns(m) {
  const v = m[1], rest = restOf(m);
  if (/^[①②③④⑤]/.test(v) && /^\s*\(\s*-?[\d.,/]+\s*\)\s*[.。]?\s*$/.test(rest)) return normPhotoAns(v); // "③ (5)": 괄호는 그 보기의 값이에요
  if (/^[①②③④⑤(]/.test(v)) return MORE_CHOICE.test(rest) || OR_MORE.test(rest) ? '' : normPhotoAns(v);
  return TAIL_OK.test(rest) && !OR_MORE.test(rest.replace(/\([^()]*[=가-힣][^()]*\)/g, '')) ? normPhotoAns(v.replace(/,/g, '')) : '';
}

export function parsePhoto(text) {
  let t = String(text || '').replace(/\r/g, '').trim();
  // 코드블록으로 감싸 온 답은 벗겨요
  t = t.replace(/^```[\w-]*[ \t]*\n?/, '').replace(/\n?```\s*$/, '').trim();
  if (!t || NOT_READ_RE.test(t)) return null;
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
  const flat = solve.replace(/−(?=\d)/g, '-'); // AI는 음수를 수학 기호(−)로 자주 써요. 답을 찾을 때만 바꾸고 보이는 풀이는 그대로 둬요
  const lines = [...flat.matchAll(ANS_LINE)], pool = lines.length ? lines : [...flat.matchAll(ANS_ANY)];
  const a = pool.at(-1);
  // 구분 줄도 "비슷한 문제" 제목도 없는데 서로 다른 정답이 여럿 보이면, 뒤엣것이 연습 문제 정답일 수 있어요.
  // 그럴 땐 틀린 정답을 저장하느니 비워 두고 사용자가 넣게 해요.
  const seen = new Set(pool.map(x => readAns(x) || `?${x[1]}${restOf(x)}`)); // 못 읽은 답도 다른 답으로 쳐요
  // 서버가 "확인 필요"를 붙인 풀이(풀이의 값과 정답이 다름)는 정답을 저장하지 않고 사용자가 넣게 해요
  const warn = /^[ \t*]*확인 필요[ \t]*[:：]/m.test(solve);
  const k = a && !warn && (split || seen.size <= 1) ? readAns(a) : '';
  return { title, solve, warn, k, mc: !!k && (isChoiceAns(a[1]) || /^\s*번/.test(a.input.slice(a.index + a[0].length))), sim };
}

// 저장된 사진 풀이를 읽을 때 빠진 칸을 채워요 (옛 데이터·다른 기기에서 온 데이터도 깨지지 않게)
export function cleanPhotoNotes(list, td) {
  return (Array.isArray(list) ? list : []).filter(x => x && typeof x === 'object' && !Array.isArray(x) && x.id).map(x => ({
    id: String(x.id), subject: String(x.subject || PHOTO_SUBJECT), title: String(x.title || ''), date: isDay(x.date) ? x.date : td,
    k: String(x.k ?? ''), mc: typeof x.mc === 'boolean' ? x.mc : /^[1-5]$/.test(String(x.k ?? '')), ai: String(x.ai || ''), sim: String(x.sim || ''), memo: String(x.memo || ''),
    status: x.status === 'done' ? 'done' : 'open', tries: Number.isFinite(+x.tries) ? +x.tries : 0, due: isDay(x.due) ? x.due : td, solved: isDay(x.solved) ? x.solved : '',
  }));
}
