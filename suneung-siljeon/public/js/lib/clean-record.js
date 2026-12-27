import { cleanDiagnostics } from './record-diagnostics.js';
import { cleanMarking, validExamAt, recordScoreEvidence, recordCountEvidence } from './exam-record.js';
// 백업 파일에서 읽은 시험 기록 하나를 믿을 수 있는 모양으로 바꿔요.
// 파일은 그대로 믿지 않아요: 아는 칸만 받고, 숫자·글자로 바꾸고, 길이를 잘라요. 새 칸을 기록에 더하면 여기에도 더해요
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const num = v => (v !== '' && v != null && typeof v !== 'object' && Number.isFinite(+v) ? +v : 0);
const pos = (v, max = 36000) => Math.min(max, Math.max(0, num(v)));
const S = (v, n = 60) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v).slice(0, n) : '';
export const RECORD_ID_MAX = 64; // 시간+UUID의 길이도 온전히 보존합니다. 오답노트 키의 최대 길이(80) 이내입니다.
export const isKey = v => (typeof v === 'string' || typeof v === 'number') && String(v) !== '';
const isQ = q => isKey(q) && Number.isInteger(+q) && +q >= 1 && +q <= 200;
const rows = (v, n, ok, f) => (Array.isArray(v) ? v.filter(x => isObj(x) && ok(x)).slice(0, n).map(f) : []);
const text = v => typeof v === 'string' && v.trim();

export function cleanRecord(r) {
  // Old backups can omit the question count. Retain bounded evidence without
  // inventing a denominator; the wrong-note reader already accepts 1..200.
  const count=recordCountEvidence(r),total=count.total??0;
  const questionLimit=total||200,score=recordScoreEvidence(r);
  const o = {
    id: S(r.id, RECORD_ID_MAX), date: r.date, type: r.type === 'naesin' ? 'naesin' : 'suneung', title: S(r.title, 40), subject: S(r.subject || '기타', 30), choice: isKey(r.choice) ? S(r.choice, 30) : null,
    score:score.score,max:score.max, right:count.right, total, grade: Number.isInteger(num(r.grade)) && num(r.grade) >= 1 && num(r.grade) <= 9 ? num(r.grade) : null, used: num(r.used), edits: num(r.edits),
    wrong: rows(r.wrong, 200, w => isQ(w.q) && +w.q <= questionLimit, w => ({ q: +w.q, a: S(w.a, 12) || '-', k: S(w.k, 12) || '?', ...(w.s != null ? { s: !!w.s } : {}) })),
    pace: Array.isArray(r.pace) ? rows(r.pace, 20, () => true, p => ({ s: num(p.s), e: num(p.e), sec: p.sec == null ? null : num(p.sec) })) : null,
  };
  if(validExamAt(r.examAt))o.examAt=r.examAt;
  if (o.type === 'suneung' && ['y27', 'y28'].includes(r.sys)) o.sys = r.sys;
  if (o.sys === 'y28' && o.subject === '수학' && r.mathLayout === 'sample28') o.mathLayout = r.mathLayout;
  const put = (k, v) => { if (Array.isArray(v) ? v.length : v) o[k] = v; };
  if (text(r.memo)) o.memo = S(r.memo.trim(), 120);
  for (const k of ['memoAt', 'editAt']) put(k, Math.max(0, num(r[k])));
  if (text(r.coach)) o.coach = S(r.coach, 2000);
  if (isObj(r.qt)) { const qt = Object.entries(r.qt).filter(([q, v]) => isQ(q) && +q <= questionLimit && isKey(v) && Number.isFinite(+v)).slice(0, 200).map(([q, v]) => [q, Math.round(pos(v))]); if (qt.length) o.qt = Object.fromEntries(qt); }
  Object.assign(o, cleanDiagnostics(r, questionLimit, o.wrong));
  cleanMarking(r, o, questionLimit);
  return o;
}
