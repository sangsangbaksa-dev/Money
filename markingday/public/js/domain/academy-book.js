// 학원용 누적 성적표: 한 반의 여러 시험 점수를 학생 × 시험 표 하나로 모아요.
// 월말 성적표, 원장님 보고, 학부모 상담 준비에 쓰는 표예요. DOM 없음, 테스트는 scripts/test-academy.mjs.

const pct = r => (+r?.max > 0 ? Math.round(100 * +r.score / +r.max) : null);
const mean = a => (a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length) : null);
export const DROP = 10; // 바로 앞 시험보다 10점(백분율) 넘게 떨어지면 표시해요

// st: 명단, exams: 시험 목록, results: {examId: {rosterId: result}}
// 돌려주는 것: { exams(날짜 오름차순, 채점 결과가 있는 시험만), rows, avg(시험별 반 평균), drops }
export function gradeBook(st, exams, results) {
  const xs = (exams || []).filter(x => x && Object.keys(results?.[x.id] || {}).length)
    .sort((a, b) => String(a.exam_date).localeCompare(String(b.exam_date)) || String(a.title).localeCompare(String(b.title), 'ko', { numeric: true }));
  const rows = (st || []).map(s => {
    const cells = xs.map(x => pct(results[x.id]?.[s.id]));
    const took = cells.filter(v => v != null);
    // 최근 변화는 반의 마지막 두 시험을 둘 다 본 학생만 계산해요(빠진 시험을 건너뛰어 비교하지 않게)
    const k = cells.length, change = k > 1 && cells[k - 1] != null && cells[k - 2] != null ? cells[k - 1] - cells[k - 2] : null;
    return { s, cells, avg: mean(took), took: took.length, miss: cells.length - took.length, change, drop: change != null && -change > DROP };
  });
  const ranked = rows.filter(r => r.avg != null).sort((a, b) => b.avg - a.avg);
  for (const r of rows) r.rank = r.avg == null ? null : ranked.findIndex(o => o.avg === r.avg) + 1;
  const avg = xs.map((x, i) => mean(rows.map(r => r.cells[i]).filter(v => v != null)));
  return { exams: xs, rows, avg, drops: rows.filter(r => r.drop) };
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
export function classSummary(st, exams, results) {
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
  };
}
