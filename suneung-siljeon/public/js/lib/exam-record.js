import { subjectSpec } from '../domain/data.js';

// 전체 정답표와 개별 칸은 전각 숫자·소수점처럼 의미가 같은 기호만 ASCII로 맞춥니다.
export const foldNumeric = v => typeof v === 'string' ? v.replace(/[０-９]/g, c => String(c.charCodeAt(0) - 0xff10)).replaceAll('．', '.').replaceAll('－', '-') : v;
// Exact single short-answer token: only ASCII/fullwidth digits, or explicit blank.
// Unlike general answer-table parsing, never extract digits from mixed text.
export const shortAnswerToken = v => typeof v==='string'&&/^[0-9０-９]{0,3}$/.test(v)?foldNumeric(v):null;
export const foldAnswer = v => typeof v === 'string' || typeof v === 'number' ? foldNumeric(String(v)).replace(/[①-⑤]/g, c => '①②③④⑤'.indexOf(c) + 1) : v;
// 둘 다 숫자일 때만 같은 답으로 봐요 (빈 정답 '?'는 늘 틀림)
export const normAns = v => typeof v === 'string' || typeof v === 'number' ? foldAnswer(String(v)).trim() : '';
const decimal = x => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x) && Number.isFinite(+x);
export const sameAns = (a, k) => { a = normAns(a); k = normAns(k); return decimal(a) && decimal(k) && +a === +k; };
export function validMark(value, spec, q) {
  const v = normAns(value);
  if ((spec.short || []).includes(q)) return /^\d{1,3}$/.test(v);
  return /^[1-5]$/.test(v) && +v <= (spec.nch?.[q] === 4 ? 4 : 5);
}

// 내신의 소수 둘째 자리 배점도 합계와 실제 점수에 정확하게 남겨요.
export const validPoints = v => (typeof v === 'number' || typeof v === 'string') && /^\d+(?:\.\d{1,2})?$/.test(String(foldNumeric(v)).trim()) && +foldNumeric(v) >= 0 && +foldNumeric(v) <= 1000;
export const pointCents = v => validPoints(v) ? Math.round(+foldNumeric(v) * 100) : 0;
export const pointsTotal = (pts, n) => Array.from({ length: n }, (_, i) => pointCents(pts[i + 1])).reduce((a, b) => a + b, 0) / 100;
const blankMark = v => v == null || typeof v === 'string' && !v.trim();
export function gradeDraftIssue({ key, mine, pts }, spec, paper) {
  const numbers = Array.from({ length: spec.q }, (_, i) => i + 1);
  const k = numbers.find(q => !blankMark(key[q]) && !validMark(key[q], spec, q));
  const m = paper && numbers.find(q => !blankMark(mine[q]) && !['-', '오류', '중복'].includes(normAns(mine[q])) && !validMark(mine[q], spec, q));
  const p = numbers.find(q => !validPoints(pts[q]));
  return k ? { q: k, field: 'k' } : m ? { q: m, field: 'm' } : p ? { q: p, field: 'p' } : null;
}

// 중복 번호는 어느 쪽도 교정 근거로 쓰지 않습니다. 백업과 동기화 기록에 같은 규칙을 적용합니다.
export const markingByQuestion = (rows, total) => (Array.isArray(rows) ? rows : []).reduce((map, row) => {
  const q = typeof row?.q === 'string' && /^\d{1,3}$/.test(row.q) ? +row.q : row?.q;
  return Number.isInteger(q) && q >= 1 && q <= total ? map.set(q, map.has(q) ? null : row) : map;
}, new Map());
// 시험지에서 맞힌 객관식만 원래 번호로 연습합니다. 수능 수학 단답형은 기록의 분류와 한 번 더 대조합니다.
export function replayFor(r) {
  if (!(typeof r?.id === 'string' && r.id || Number.isSafeInteger(r?.id)) || !Array.isArray(r.mis) || !Array.isArray(r.wrong)) return [];
  if (!Number.isInteger(r.total) || r.total < 1 || r.total > 200) return [];
  const short = r.type === 'suneung' && r.subject === '수학' ? subjectSpec(r.sys === 'y27' ? 'y27' : 'y28', 'math', r.mathLayout).short : [];
  const answer = x => typeof x === 'string' || Number.isInteger(x) ? normAns(x) : '';
  const errors = markingByQuestion(r.wrong, r.total), picks = [];
  for (const [q, m] of markingByQuestion(r.mis, r.total)) {
    if (!m || short.includes(q) || !Number.isFinite(m.lost) || m.lost <= 0) continue;
    const w = errors.get(q), s = answer(m.s), o = answer(m.o);
    if (w?.s !== false || !/^[1-5]$/.test(s) || !/^[1-5-]$/.test(o) || s === o) continue;
    if (answer(w.k) !== s || answer(w.a) !== o) continue;
    picks.push({ q, v: +s });
  }
  return picks.sort((a, b) => a.q - b.q);
}

// 기록의 명시적인 문항 유형을 우선하며, 오래된 수능 수학 기록은 당시 배열을 사용합니다.
export const shortRecord = (r, q, known) => typeof known === 'boolean' ? known : r?.subject === '수학' && r.type !== 'naesin' && subjectSpec(r.sys === 'y27' ? 'y27' : 'y28', 'math', r.mathLayout).short.includes(+q);

// The display reader is intentionally forgiving. Mutating a saved ledger
// must instead preserve its exact rows, including old and unreadable entries.
export function rawRecordLedger(source){
  const unavailable={ok:false,rows:null},key='md.records';
  try{
    const disk=localStorage.getItem(key);
    if(disk!==null&&!Array.isArray(JSON.parse(disk)))return unavailable;
    const snapshot=source.snapshot(k=>k===key);
    if(!Object.hasOwn(snapshot,key))return disk===null?{ok:true,rows:[]}:unavailable;
    const rows=JSON.parse(snapshot[key]);
    return Array.isArray(rows)?{ok:true,rows}:unavailable;
  }catch{return unavailable;}
}

// Numeric grade evidence: a missing historical field is not a fabricated
// zero or 100-point denominator. Explicit impossible values are invalid.
const scoreAbsent=v=>v==null||v==='';
const scoreNumber=v=>['number','string'].includes(typeof v)&&String(v).trim()!==''&&Number.isFinite(+v)?+v:null;
export function recordScoreEvidence(r){
  const scoreMissing=scoreAbsent(r?.score),maxMissing=scoreAbsent(r?.max),score=scoreNumber(r?.score),max=scoreNumber(r?.max);
  const invalid=(!scoreMissing&&(score===null||score<0))||(!maxMissing&&(max===null||max<=0))||(!scoreMissing&&!maxMissing&&score!==null&&max!==null&&score>max);
  return {status:invalid?'invalid':scoreMissing||maxMissing?'unknown':'verified',score,max};
}
export const hasVerifiedScore=r=>recordScoreEvidence(r).status==='verified';
export const invalidRecordScoreCount=rows=>Array.isArray(rows)?rows.filter(r=>r&&typeof r==='object'&&!Array.isArray(r)&&recordScoreEvidence(r).status==='invalid').length:0;
export const SCORE_UNCONFIRMED='점수/만점 확인 필요';

// Count evidence is independent from the score and wrong-note list. Legacy
// records may have no denominator or right count, and zero is a real count.
const countInteger=v=>{
  if(typeof v==='string'&&!/^\d+$/.test(v.trim())||!['number','string'].includes(typeof v))return null;
  const n=Number(v);return Number.isSafeInteger(n)?n:null;
};
export function recordCountEvidence(r){
  const n=countInteger(r?.total),v=countInteger(r?.right),total=n!==null&&n>0&&n<=200?n:null;
  const right=total!==null&&v!==null&&v>=0&&v<=total?v:null;
  return {status:right===null?'unknown':'verified',total,right};
}
export const COUNT_UNCONFIRMED='맞은 문항 수 확인 필요';

export const sameExam = (a, b) => a.type === b.type && a.subject === b.subject && (a.choice || '') === (b.choice || '')
  && (a.sys || '') === (b.sys || '') && (a.mathLayout || '') === (b.mathLayout || '') && a.max === b.max && a.total === b.total;
// A result may be saved much later than the actual exam. Modern records have
// an explicit start timestamp; the earlier 13-digit generated ID prefix is a
// reasonable fallback. Legacy random IDs don't claim a time they never had.
export const validExamAt=v=>Number.isSafeInteger(v)&&v>0&&v<=8640000000000000;
export function recordExamAt(r){
  if(validExamAt(r?.examAt))return r.examAt;
  const m=String(r?.id??'').match(/^(\d{13})(?:[-a-zA-Z]|$)/);
  const n=m?+m[1]:null;
  return validExamAt(n)&&n>=946684800000&&n<4133980800000?n:null;
}
// 날짜를 따로 보여주는 목록에서는 자동으로 붙인 날짜만 한 번 덜어냅니다.
export function recordName(r) {
  const title = typeof r.title === 'string' ? r.title.trim() : '';
  return (title.startsWith(r.date + ' ') ? title.slice(r.date.length).trim() : title) || r.subject || '시험';
}
export function orderedRecords(list){
  const sorted=list.slice().sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  // Sort known times within each date while legacy rows retain their slots.
  // This avoids a non-transitive comparator when unknown times are mixed in.
  for(let from=0;from<sorted.length;){
    let to=from+1;while(to<sorted.length&&String(sorted[to].date)===String(sorted[from].date))to++;
    if(to-from>1){
      const slots=[],known=[];
      for(let i=from;i<to;i++){const at=recordExamAt(sorted[i]);if(at!==null){slots.push(i);known.push({r:sorted[i],at});}}
      known.sort((a,b)=>a.at-b.at);slots.forEach((i,k)=>sorted[i]=known[k].r);
    }
    from=to;
  }
  return sorted;
}
// 바로 앞에 본 같은 조건의 시험. 늦은 채점은 응시 순서를 바꾸지 않습니다.
export function previousExam(list,rec){
  if(!hasVerifiedScore(rec))return undefined;
  const exists=list.some(r=>String(r.id)===String(rec.id));
  const ordered=orderedRecords(exists?list:[...list,rec]);
  const at=ordered.findIndex(r=>String(r.id)===String(rec.id));
  return ordered.slice(0,at).filter(r=>hasVerifiedScore(r)&&sameExam(r,rec)).at(-1);
}
// 번호·시간·원점수를 비교할 때는 최신 시험과 배열/조건이 같은 기록만 사용합니다.
export function latestComparable(list) {
  const sorted=orderedRecords(list.filter(hasVerifiedScore)),last=sorted.at(-1);
  return last?sorted.filter(r=>sameExam(r,last)):[];
}

// 백업의 답은 시험지·OMR에 실제로 남을 수 있는 값만 비교합니다. 배열이나 객체는 답으로 바꾸지 않습니다.
function backupAnswer(value, omr = false) {
  if (typeof value !== 'string' && !Number.isInteger(value)) return null;
  const s = String(value).trim();
  if (omr && (s === '중복' || s === '오류')) return s;
  return /^(?:[①-⑤]|\d{1,3}|-)$/.test(s) ? normAns(s) : null;
}

export function cleanMarking(raw, rec, questionLimit = rec.total) {
  if (raw.transfer === null || (Number.isInteger(raw.transfer) && raw.transfer >= 0 && raw.transfer <= 36000)) rec.transfer = raw.transfer;
  if (!Array.isArray(raw.mis)) return rec;
  const wrong = markingByQuestion(raw.wrong, questionLimit), mis = [];
  for (const [q, m] of markingByQuestion(raw.mis, questionLimit)) {
    if (!m || !Number.isFinite(m.lost) || m.lost < 0 || m.lost > (Number.isFinite(rec.max)&&rec.max>0?Math.min(rec.max,Number.MAX_SAFE_INTEGER):Number.MAX_SAFE_INTEGER)) continue;
    const s = backupAnswer(m.s), o = backupAnswer(m.o, true), w = wrong.get(q);
    if (!s || !o || s === o || sameAns(s, o) || w === null) continue;
    if (w && (o !== backupAnswer(w.a, true) || (w.s != null && typeof w.s !== 'boolean'))) continue;
    if (w?.s === false && (!/^[1-5-]$/.test(s) || !/^(?:[1-5-]|중복)$/.test(o))) continue;
    // 시험지에서 정답을 골랐다는 근거가 있을 때만 놓친 점수를 복원합니다.
    if (m.lost > 0 && (!w || !sameAns(s, backupAnswer(w.k)))) continue;
    mis.push({ q, s, o, lost: m.lost, ...(m.short === true && w?.s !== false ? { short: true } : {}) });
  }
  if (mis.length || !raw.mis.length) rec.mis = mis;
  return rec;
}
