// 학원용 누적 성적표: 한 반의 여러 시험 점수를 학생 × 시험 표 하나로 모아요.
// 월말 성적표, 원장님 보고, 학부모 상담 준비에 쓰는 표예요. DOM 없음, 테스트는 scripts/test-academy.mjs.

const pct = r => (+r?.max > 0 && r.score != null && r.score !== '' && Number.isFinite(+r.score) ? Math.round(100 * +r.score / +r.max) : null);
const mean = a => (a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length) : null);
import { isRight } from './academy-check.js';

export const DROP = 10; // 바로 앞 시험보다 10점(백분율) 넘게 떨어지면 표시해요

// st: 명단, exams: 시험 목록, results: {examId: {rosterId: result}}
// 돌려주는 것: { exams(날짜 오름차순, 채점 결과가 있는 시험만), rows, avg(시험별 반 평균), drops }
// 지금 명단에 있는 학생의 결과가 하나도 없는 시험(지운 학생만 본 시험)은 빈 칸만 생기니 빼요.
export function gradeBook(st, exams, results) {
  const ids = new Set((st || []).map(s => s.id));
  const xs = (exams || []).filter(x => x && Object.keys(results?.[x.id] || {}).some(id => ids.has(id)))
    .sort((a, b) => String(a.exam_date).localeCompare(String(b.exam_date)) || String(a.title).localeCompare(String(b.title), 'ko', { numeric: true }));
  const rows = (st || []).map(s => {
    const cells = xs.map(x => pct(results[x.id]?.[s.id]));
    const took = cells.filter(v => v != null);
    // 처음 본 시험 앞 칸은 반에 들어오기 전이라 결시로 세지 않아요(학부모 리포트와 같은 기준). 한 번도 안 봤으면 모두 결시
    const from = Math.max(0, cells.findIndex(v => v != null));
    // 최근 변화는 반의 마지막 두 시험을 둘 다 본 학생만 계산해요(빠진 시험을 건너뛰어 비교하지 않게)
    const k = cells.length, change = k > 1 && cells[k - 1] != null && cells[k - 2] != null ? cells[k - 1] - cells[k - 2] : null;
    return { s, cells, from, avg: mean(took), took: took.length, miss: cells.length - from - took.length, change, drop: change != null && -change > DROP };
  });
  const ranked = rows.filter(r => r.avg != null).sort((a, b) => b.avg - a.avg);
  for (const r of rows) r.rank = r.avg == null ? null : ranked.findIndex(o => o.avg === r.avg) + 1;
  const avg = xs.map((x, i) => mean(rows.map(r => r.cells[i]).filter(v => v != null)));
  const sat = xs.map((x, i) => rows.filter(r => r.cells[i] != null).length); // 시험마다 본 학생 수
  return { exams: xs, rows, avg, sat, drops: rows.filter(r => r.drop) };
}

// 표 정렬: name(가나다), avg(평균 높은 순, 안 본 학생은 끝), change(많이 떨어진 순)
export function sortBook(rows, by = 'name') {
  const name = (a, b) => String(a.s.name).localeCompare(String(b.s.name), 'ko');
  const last = v => (v == null ? Infinity : v);
  const f = by === 'avg' ? (a, b) => last(a.avg == null ? null : -a.avg) - last(b.avg == null ? null : -b.avg) || name(a, b)
    : by === 'change' ? (a, b) => last(a.change) - last(b.change) || name(a, b) : name;
  return [...rows].sort(f);
}

// 엑셀용 표: 이름, 학년, 시험들(백분율, 안 본 시험은 빈칸), 평균, 등수, 최근 변화, 빠진 시험
export function bookCsvRows(book) {
  const head = ['이름', '학년', ...book.exams.map(x => `${x.exam_date} ${x.title}`), '평균', '등수', '최근 변화', '빠진 시험'];
  const body = book.rows.map(r => [r.s.name, r.s.grade || '', ...r.cells.map(v => (v == null ? '' : v)), r.avg ?? '', r.rank ?? '',
    r.change == null ? '' : (r.change > 0 ? '+' : '') + r.change, r.miss]);
  return [head, ...body, ['반 평균', '', ...book.avg.map(v => v ?? ''), mean(book.avg.filter(v => v != null)) ?? '', '', '', '']];
}

// 원장님용 반 한 줄 요약: 최근 시험 반 평균과 바로 앞 시험 대비 변화, 크게 떨어진 학생, 최근 시험을 빠진 학생 수
// all: 그 반의 시험 전체(채점 전 시험 포함). 주면 채점 현황(seen/pending)도 계산해요
export function classSummary(st, exams, results, all = exams) {
  const bk = gradeBook(st, exams, results), n = bk.exams.length;
  const last = n ? bk.exams[n - 1] : null;
  // 변화는 두 시험을 모두 본 학생끼리만 비교해요(결시·새 학생 때문에 평균이 흔들리지 않게)
  const both = n > 1 ? bk.rows.filter(r => r.cells[n - 1] != null && r.cells[n - 2] != null) : [];
  return {
    students: (st || []).length, graded: n,
    last: last && { title: last.title, date: last.exam_date, avg: bk.avg[n - 1] },
    change: both.length ? mean(both.map(r => r.cells[n - 1] - r.cells[n - 2])) : null,
    drops: bk.drops.map(r => r.s.name),
    missedLast: last ? bk.rows.filter(r => r.cells[n - 1] == null).length : 0,
    ...gradingStatus(bk, results, all),
  };
}

// 채점 현황: 최근 채점한 시험에 결과가 있는 지금 명단 학생 수(seen)와,
// 그보다 날짜가 뒤인데 결과가 하나도 없는 시험 수(pending, 만들어 두고 아직 채점 안 한 시험)
function gradingStatus(bk, results, all) {
  const n = bk.exams.length, last = n ? bk.exams[n - 1] : null;
  if (!last) return { seen: 0, pending: 0 };
  const empty = x => !Object.keys(results?.[x.id] || {}).length;
  const pending = (all || []).filter(x => x && x.id !== last.id && String(x.exam_date) > String(last.exam_date) && empty(x)).length;
  return { seen: bk.sat[n - 1], pending };
}

// 반별 현황을 원장님 단톡·메모에 붙여 넣을 글로: 반마다 한 줄
// sums: [{ name, s: classSummary 결과 }]
export function summaryText(sums, day = '') {
  const sign = v => (v == null ? '' : v > 0 ? ` (▲${v})` : v < 0 ? ` (▼${-v})` : ' (변화 없음)');
  const line = ({ name, s }) => {
    if (!s.last) return `${name}: 채점한 시험 없음 · 학생 ${s.students}명`;
    const bits = [`최근 ${String(s.last.date).slice(5)} ${s.last.title} 평균 ${s.last.avg ?? '-'}점${sign(s.change)}`, `채점 ${s.seen}/${s.students}명`];
    if (s.drops.length) bits.push(`떨어진 학생 ${s.drops.length}명`);
    if (s.missedLast) bits.push(`결시 ${s.missedLast}명`);
    if (s.pending) bits.push(`새 시험 ${s.pending}개 채점 전`);
    return `${name}: ${bits.join(' · ')}`;
  };
  return [`반별 현황${day ? ` (${day})` : ''}`, ...(sums || []).map(line)].join('\n');
}

// 유형별 누적 정답률: 문항 유형을 붙인 시험들을 모아, 유형마다 맞힌 문항 수 ÷ 푼 문항 수(지금 명단 학생만, 정답 빈 문항 제외)
// xs: gradeBook이 돌려준 시험(날짜 오름차순). 돌려주는 것: [{ t, q(문항 수), exams(나온 시험 수), rate, per(시험별 정답률|null) }] 낮은 순
export function typeTrend(st, xs, results) {
  const ids = new Set((st || []).map(s => s.id)), by = new Map();
  (xs || []).forEach((x, e) => {
    const rs = Object.entries(results?.[x.id] || {}).filter(([id]) => ids.has(id)).map(([, r]) => r);
    if (!rs.length) return;
    (x.tags || []).slice(0, x.n).forEach((t, i) => {
      if (!t || !+x.answers?.[i]) return;
      if (!by.has(t)) by.set(t, { t, q: 0, ok: 0, all: 0, per: (xs || []).map(() => null), hit: (xs || []).map(() => [0, 0]) });
      const o = by.get(t), right = rs.filter(r => isRight(x, r, i)).length;
      o.q++; o.ok += right; o.all += rs.length; o.hit[e][0] += right; o.hit[e][1] += rs.length;
    });
  });
  return [...by.values()].map(o => {
    const per = o.hit.map(([a, b]) => (b ? Math.round(100 * a / b) : null));
    return { t: o.t, q: o.q, exams: per.filter(v => v != null).length, rate: Math.round(100 * o.ok / o.all), per };
  }).sort((a, b) => a.rate - b.rate || b.q - a.q);
}
