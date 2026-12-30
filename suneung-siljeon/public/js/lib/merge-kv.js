// 두 기기에서 따로 바꾼 데이터 합치기 (account.js의 동기화가 써요)
// 마지막으로 맞췄을 때의 모양(base)을 항목마다 짧은 값으로 기억해 두고, 그 뒤에 바뀐 쪽을 골라요.
//  · 한쪽만 바꾼 항목 → 바꾼 쪽 (지운 것도 바꾼 것)
//  · 양쪽 다 바꾼 항목 → 더 나중에 저장한 기기 쪽. 한쪽이 지웠으면 고친 쪽을 남겨요
// 여기 없는 키(설정 등)는 합치지 않고 나중에 저장한 쪽을 통째로 써요
const LIST = { list: null }, MAP = { map: null }, NOTE = { note: true }; // 아이디 있는 줄 목록 · 날짜나 번호로 찾는 묶음
// 할 일에는 아이디가 없어요. 글이 이름이고, 같은 글이 여러 개면 몇 번째인지로 갈라요. 완료 표시는 이름에 넣지 않아야 한쪽에서 끝낸 일이 두 개로 늘지 않아요
const TODO = { list: null, by: 't' };
// 차례가 뜻을 갖는 목록은 합친 뒤 sort 칸으로 다시 늘어놓아요. 마지막 줄을 최근 기록으로 읽고, 개수를 넘으면 오래된 쪽부터 잘라요
// 풀이·복습 기록의 id는 줄이 아니라 문항의 이름이라, 줄 내용 전체가 이름이에요. id로 묶으면 다른 날 복습한 기록이 하나로 줄어요
const LOG = { list: null, log: true, sort: 'd' }, NEWEST = { list: null, sort: 'at', down: true };
export const SPEC = {
  study: LIST, 'st.pomo': LIST, exams: LIST, photoNotes: LIST, customExams: LIST, workbook: LIST, blank: LIST,
  notes: { map: NOTE }, todos: { map: TODO }, cuts: MAP, statSkip: MAP, reflect: MAP, 'st.review': MAP, 'lf.mood': MAP, 'lf.diary': MAP,
  cards: { in: { decks: LIST, cards: LIST } }, 'st.words': { in: { decks: { list: { in: { cards: LIST } } } } },
  syllabus: { in: { books: { list: { in: { units: LIST } } } } }, psets: { in: { sets: { list: { in: { logs: LOG } } } } },
  // 실전쌤으로 만든 자료와 챌린지·성적 계산 자료도 항목이 쌓여요. 빠지면 두 기기에서 만든 것 중 한쪽이 통째로 사라져요
  'ai2.quiz': NEWEST, 'ai2.quizWrong': NEWEST, 'ai2.vocab': NEWEST, 'ai2.essay': NEWEST, 'ai2.summary': NEWEST, 'ai2.pace': NEWEST,
  'st.badges': { list: null, sort: 'at' }, 'st.chalLog': { list: null, sort: 'end' }, 'st.reviewLog': LOG, 'st.plan': { in: { t: { map: MAP } } }, cp: MAP, acq: MAP, 'lf.breath': { in: { log: MAP } },
  'ex.grade': { in: { sems: { list: { in: { rows: LIST } } } } }, 'ex.pace': { in: { plans: LIST } }, 'ex.target': { in: { goals: MAP, pts: MAP } }, 'ex.mistake': { in: { tags: { map: MAP } } },
  goals: { in: { targets: MAP } }, cardQuiz: { in: { days: MAP } }, 'lf.sleep': { in: { log: MAP } },
};
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : undefined);
// 복습 상태·다음 날짜·시도 횟수·해결일은 한 차례 복습의 결과로 함께 움직입니다.
const REVIEW = new Set(['status','due','tries','solved']);
// 서버(jsonb)는 칸 순서를 바꿔 돌려주므로 이름순으로 늘어놓고 비교해요
const canon = v => (Array.isArray(v) ? `[${v.map(x => canon(x === undefined ? null : x)).join()}]` : isObj(v) ? `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join()}}` : JSON.stringify(v) ?? 'null');
export function hash(v) {
  const s = canon(v); let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
// 값을 [이름, 항목, 항목의 규칙] 목록으로. 규칙과 모양이 다르면 null(통째로 비교)
function parts(spec, v) {
  if (!spec) return null;
  if ('list' in spec) {
    if (!Array.isArray(v)) return null;
    const seen = {};
    return v.map(x => { const k = spec.by && isObj(x) && typeof x[spec.by] === 'string' ? 't' + hash(x[spec.by]) : !spec.log && isObj(x) && x.id != null && x.id !== '' ? 'i' + x.id : 'h' + hash(x), n = (seen[k] = (own(seen, k) || 0) + 1); return [n > 1 ? `${k}#${n}` : k, x, spec.list]; });
  }
  if (!isObj(v)) return null;
  if (spec.note) {
    const keys = Object.keys(v).filter(k => v[k] !== undefined), fields = keys.filter(k => !REVIEW.has(k)).map(k => ['f:'+k, v[k], null]);
    const review = keys.filter(k => REVIEW.has(k));
    if (review.length) fields.push(['r:',Object.fromEntries(review.map(k => [k,v[k]])),null]);
    return fields;
  }
  return Object.keys(v).filter(k => v[k] !== undefined).map(k => [k, v[k], spec.in ? own(spec.in, k) : spec.map ?? null]);
}
// 모든 줄에 같은 종류의 값이 있을 때만 늘어놓고, 아니면(옛 형식) 합친 차례 그대로 둬요
const sorted = ({ sort: k, down }, l) => (k && l.every(x => isObj(x) && /^(number|string)$/.test(typeof x[k]) && typeof x[k] === typeof l[0][k])
  ? l.sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * (down ? -1 : 1)) : l);
// 다음에 비교할 때 쓸 모양: 끝 항목은 짧은 글자, 묶음은 { 이름: … }
export function shape(spec, v) {
  const p = parts(spec, v); if (!p) return hash(v);
  return Object.fromEntries(p.map(([k, x, s]) => [k, shape(s, x)]));
}
// Older clients stored a single note hash. No per-field common ancestor can
// be reconstructed from it; use the previous exact whole-note comparison once.
// When either side equals that hash we still preserve the edited other side.
// 할 일·문제집처럼 나중에 더 잘게 나눈 자료도 옛 기준은 짧은 값 하나예요. 같은 방법으로 견줘요
export function shapeForBase(spec,v,base) {
  if(spec && typeof base === 'string')return hash(v);
  const p=parts(spec,v);if(!p)return hash(v);
  return Object.fromEntries(p.map(([k,x,s])=>[k,shapeForBase(s,x,own(base,k))]));
}
export function merge3(spec, mine, theirs, base, mineNewer) {
  if(spec&&typeof base==='string'){
    if(spec.note||hash(mine)===base||hash(theirs)===base)return merge3(null,mine,theirs,base,mineNewer);
    base=undefined; // 양쪽 다 바꿨는데 무엇이 바뀌었는지는 모르니, 지우지 않고 모두 남겨요
  }
  const m = parts(spec, mine), t = parts(spec, theirs);
  if (!m || !t) {
    const h = hash(mine), g = hash(theirs);
    return h === g || g === base ? mine : h === base ? theirs : mineNewer ? mine : theirs;
  }
  const M = new Map(m.map(x => [x[0], x])), T = new Map(t.map(x => [x[0], x])), out = new Map();
  const keep = (k, [, v, s], b) => b === undefined || hash(shapeForBase(s,v,b)) !== hash(b); // 상대가 지운 항목: 새것이거나 고친 것이면 남겨요
  for (const [k, x] of M) {
    const b = isObj(base) ? own(base, k) : undefined, y = T.get(k);
    if (y) out.set(k, merge3(x[2], x[1], y[1], b, mineNewer)); else if (keep(k, x, b)) out.set(k, x[1]);
  }
  // 상대에게만 있는 항목은 상대 목록에서 바로 앞에 있던 항목 뒤에 끼워요
  const order = [...out.keys()]; let prev = null;
  for (const [k, y] of T) {
    if (!M.has(k) && keep(k, y, isObj(base) ? own(base, k) : undefined)) { out.set(k, y[1]); order.splice(prev === null ? 0 : order.indexOf(prev) + 1, 0, k); }
    if (out.has(k)) prev = k;
  }
  if(spec.note)return Object.fromEntries(order.flatMap(k=>k==='r:'?Object.entries(out.get(k)??{}):[[k.slice(2),out.get(k)]]));
  return 'list' in spec ? sorted(spec, order.map(k => out.get(k))) : Object.fromEntries(order.map(k => [k, out.get(k)]));
}
