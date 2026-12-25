// 시험 기록 하나를 이 기기 것(l)과 서버 것(d)에서 합쳐요. 점수·오답은 채점 뒤 바뀌지 않지만
// 메모(memoAt)·등급(editAt)·AI 코칭은 나중에 덧붙어요. 더 최근에 고친 쪽을 쓰고, 이 기기가 이기면 up=true라서 서버에도 올려요.
import {validExamAt} from './exam-record.js';
import {validDay} from './calendar-day.js';
const at = v => +v || 0;
export function mergeRecord(l, d) {
  if (!l || !d) return { rec: d || l, up: false };
  const rec = { ...d }; let up = false;
  if(validExamAt(l.examAt)&&!validExamAt(d.examAt)){rec.examAt=l.examAt;if(validDay(l.date))rec.date=l.date;up=true;}
  const lm = at(l.memoAt), dm = at(d.memoAt);
  if ((l.memo || '') !== (d.memo || '') && (lm > dm || (lm === dm && l.memo && !d.memo))) { rec.memo = l.memo || undefined; rec.memoAt = lm || undefined; up = true; }
  const le = at(l.editAt), de = at(d.editAt);
  if ((l.grade || null) !== (d.grade || null) && (le > de || (le === de && l.grade && !d.grade))) { rec.grade = l.grade || null; rec.editAt = le || undefined; up = true; }
  if (l.coach && !d.coach) { rec.coach = l.coach; up = true; } // 코칭은 한 번 받으면 바뀌지 않아요
  return { rec, up };
}
