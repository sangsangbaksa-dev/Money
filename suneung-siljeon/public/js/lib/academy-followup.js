// 두 시험의 같은 유형을 비교합니다. 학생 이름, 연락처, 원답은 결과에 담지 않습니다.
import { validDay } from './calendar-day.js';

const label = value => typeof value === 'string' ? value.trim() : '';

export function canCompare(first, next) {
  return !!(first?.id && next?.id && first.id !== next.id &&
    first.class_id && first.class_id === next.class_id && first.org_id === next.org_id &&
    label(first.subject) && label(first.subject) === label(next.subject) &&
    validDay(first.exam_date) && validDay(next.exam_date) &&
    first.exam_date <= next.exam_date);
}

// 과목마다 시행일이 다릅니다. 성적표 순서(날짜 오름차순)에서 가장 최근 두 회를 먼저 제시합니다.
export function followupPairs(exams) {
  const recent = [...exams].reverse();
  return recent.flatMap(next => recent.filter(first => canCompare(first, next)).map(first => ({ first, next })));
}

const choice = (v, max) => (typeof v === 'number' || typeof v === 'string') && /^[0-5]$/.test(v) && +v <= max ? +v : null;
function keyedTags(exam) {
  const tags = new Map();
  if (![4, 5].includes(+exam.choices) || !Number.isInteger(+exam.n) || !Array.isArray(exam.tags) || !Array.isArray(exam.answers)) return tags;
  for (let i = 0; i < Math.min(+exam.n, exam.tags.length, 500); i++) {
    const tag = label(exam.tags[i]);
    if (!tag || !choice(exam.answers[i], exam.choices)) continue;
    if (!tags.has(tag)) tags.set(tag, []);
    tags.get(tag).push(i);
  }
  return tags;
}

function answersFor(s, exam, results) {
  const row = results?.[exam.id]?.[s.id];
  if (!Array.isArray(row?.answers) || (row.roster_id != null && row.roster_id !== s.id) ||
      (row.exam_id != null && row.exam_id !== exam.id) ||
      [s, row].some(r => (r.class_id != null && r.class_id !== exam.class_id) || (r.org_id != null && r.org_id !== exam.org_id))) return null;
  return row.answers;
}

// 명시한 무응답(0)은 오답입니다. 해당 유형의 원답이 누락된 학생은 그 유형에서만 제외합니다.
function missed(exam, answers, indices) {
  const wrong = [];
  for (const i of indices) {
    const v = choice(answers[i], exam.choices);
    if (v == null) return null;
    if (v !== +exam.answers[i]) wrong.push(i + 1);
  }
  return wrong;
}

export function compareFollowup(st, results, first, next) {
  const groups = [], compared = new Set(), repeat = new Set();
  if (!canCompare(first, next)) return { groups, compared: 0, repeat: 0 };
  const before = keyedTags(first), after = keyedTags(next);
  const students = [], ids = new Set();
  st.forEach((s, i) => {
    if (!s?.id || ids.has(s.id)) return;
    ids.add(s.id);
    const a = answersFor(s, first, results), b = answersFor(s, next, results);
    if (a && b) students.push({ seat: i + 1, a, b });
  });
  for (const [tag, bi] of after) {
    const ai = before.get(tag);
    if (!ai) continue;
    const group = { tag, firstTotal: ai.length, nextTotal: bi.length, rows: [], repeat: 0, cleared: 0 };
    for (const { seat, a, b } of students) {
      const prev = missed(first, a, ai), wrong = missed(next, b, bi);
      if (!prev || !wrong) continue;
      compared.add(seat);
      const again = !!(prev.length && wrong.length);
      if (again) { group.repeat++; repeat.add(seat); }
      else if (prev.length) group.cleared++;
      group.rows.push({ seat, firstRight: ai.length - prev.length, nextRight: bi.length - wrong.length, wrong, again });
    }
    group.rows.sort((a, b) => Number(b.again) - Number(a.again));
    groups.push(group);
  }
  groups.sort((a, b) => b.repeat - a.repeat || b.rows.length - a.rows.length);
  return { groups, compared: compared.size, repeat: repeat.size };
}
