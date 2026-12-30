// 시험을 수정해도 이미 받은 학생 답안은 그대로입니다. 같은 답을 두 정답표로 채점합니다.
import { grade } from './academy.js';

const number = v => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? +v : NaN;
const answer = v => Number.isInteger(number(v)) && +v >= 0 && +v <= 5;

export function validScale(x) {
  const n = +x?.n;
  return Number.isInteger(n) && n > 0 && n <= 100 && [4,5].includes(+x.choices) &&
    Array.isArray(x.answers) && x.answers.length === n && Array.from(x.answers).every(answer) &&
    Array.isArray(x.points) && x.points.length === n && Array.from(x.points).every(p => number(p) >= 0) &&
    Number.isFinite(grade(x, []).max);
}

export function changesFor(before, after) {
  const changes = [];
  for (let i = 0; i < Math.max(before.n, after.n); i++) {
    if (+before.answers[i] === +after.answers[i] && +before.points[i] === +after.points[i]) continue;
    changes.push({ n:i + 1, oldKey:before.answers[i], key:after.answers[i],
      oldPoints:before.points[i], points:after.points[i], from:0, to:0 });
  }
  return changes;
}

export function previewGrades(before, after, responses) {
  if (!validScale(before) || !validScale(after) || !Array.isArray(responses))
    throw Error('채점 기준을 확인할 수 없습니다.');
  const changes = changesFor(before, after), ids = new Set();
  const total = grade(before, []).max, next = grade(after, []).max;
  let up = 0, down = 0, wrongOnly = 0, short = 0;
  for (const r of responses) {
    const a = r?.answers;
    if (!r?.roster_id || ids.has(r.roster_id) || (r.exam_id != null && r.exam_id !== before.id) ||
        (r.org_id != null && r.org_id !== before.org_id) || !Array.isArray(a) ||
        !a.length || !Array.from(a).every(answer)) throw Error('답안 구분 불가');
    ids.add(r.roster_id);
    if (a.length < after.n) short++;
    const from = grade(before, a), to = grade(after, a);
    if (to.score > from.score) up++;
    else if (to.score < from.score) down++;
    else if (String(to.wrong) !== String(from.wrong)) wrongOnly++;
    for (const q of changes) {
      const marked = +a[q.n - 1];
      if (marked && marked === +q.oldKey) q.from++;
      if (marked && marked === +q.key) q.to++;
    }
  }
  return { total, next, changes, count:ids.size, up, down, wrongOnly, short };
}
