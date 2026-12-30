// 학원용 누적 성적표: 한 반의 여러 시험 점수를 학생 × 시험 표 하나로 모아요.
// 월말 성적표, 원장님 보고, 학부모 상담 준비에 쓰는 표예요. DOM 없음, 테스트는 scripts/test-academy.mjs.

import { grade } from '../lib/academy.js';

const tenth = v => Math.round(v * 10) / 10;
// 100점을 0.1점 단위로 나누고, 남는 0.1점은 끝 문항부터 하나씩 얹어요
export const evenPoints = n => Array.from({ length: n }, (_, i) => (Math.floor(1000 / n) + (i >= n - (1000 % n) ? 1 : 0)) / 10);
// 예전 방식으로 나눠 끝 배점이 0 이하로 저장된 시험은 읽을 때 다시 나누고, 점수도 틀린 문항으로 다시 더해요
export function mendExam(x) {
  const n = +x?.n, p = x?.points;
  if (!(n > 1) || !Array.isArray(p) || p.length !== n) return x;
  const b = tenth(100 / n), last = tenth(100 - b * (n - 1));
  return last <= 0 && p.every((v, i) => +v === (i < n - 1 ? b : last)) ? { ...x, points: evenPoints(n) } : x;
}
export function mendResult(x, r) {
  const m = mendExam(x);
  if (m === x || !Array.isArray(r?.wrong) || r.score == null || r.score === '' || !Number.isFinite(+r.score)) return r;
  const w = new Set(r.wrong.map(Number));
  return { ...r, score: tenth(m.points.reduce((a, v, i) => (w.has(i + 1) ? a : a + v), 0)), max: 100 };
}
// 여러 시험을 모으는 표(누적 성적표·학부모 리포트·문자)에서 읽을 때: 정답을 고친 뒤 다시 채점이 절반만 저장됐으면
// 어떤 학생은 옛 정답 점수, 어떤 학생은 새 정답 점수라 평균과 등수가 섞여요. 학생이 고른 답이 남아 있으니 지금 정답으로 다시 세요.
// 답이 남아 있지 않은 옛 기록이나 정답을 아직 넣지 않은 시험은 저장된 점수 그대로예요
const lived = new WeakMap(); // 결과 하나를 학생 수만큼 되풀이해 세지 않게 적어 둬요(반 300명이면 수만 번)
export function liveResult(x, r) {
  if (!r || typeof r !== 'object') return r;
  const was = lived.get(r); if (was && was.x === x) return was.out;
  const m = mendExam(x), keyed = Array.isArray(m?.answers) && m.answers.some(v => +v > 0) && Array.isArray(m?.points) && m.points.length >= +m.n;
  const out = keyed && Array.isArray(r.answers) && r.answers.length ? { ...r, ...grade(m, r.answers) } : mendResult(x, r);
  lived.set(r, { x, out }); return out;
}
// 정답을 넣기 전에 사진으로 먼저 저장한 답은 모두 0점이에요. 진짜 0점이 아니라 채점 전이니 평균·흐름·학부모 글에서 빼요
export const beforeKey = (x, r) => Array.isArray(x?.answers) && !x.answers.some(v => +v > 0) && r?.answers?.length > 0 && !(+r.score > 0);
// 시험 순서는 어디서나 같아야 해요: 날짜 → 시험 이름 → 만든 때 → 번호
export const byExam = (a, b) => String(a.exam_date).localeCompare(String(b.exam_date)) || String(a.title).localeCompare(String(b.title), 'ko', { numeric: true })
  || String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id).localeCompare(String(b.id));

const pct = r => (+r?.max > 0 && r.score != null && r.score !== '' && Number.isFinite(+r.score) ? Math.round(100 * +r.score / +r.max) : null);
const mean = a => (a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length) : null);
export const DROP = 10; // 바로 앞 시험보다 10점(백분율) 넘게 떨어지면 표시해요

// st: 명단, exams: 시험 목록, results: {examId: {rosterId: result}}
// 돌려주는 것: { exams(날짜 오름차순, 채점 결과가 있는 시험만), rows, avg(시험별 반 평균), drops }
// 지금 명단에 있는 학생의 결과가 하나도 없는 시험(지운 학생만 본 시험)은 빈 칸만 생기니 빼요.
export function gradeBook(st, exams, results) {
  const ids = new Set((st || []).map(s => s.id));
  const xs = (exams || []).filter(x => x && Object.entries(results?.[x.id] || {}).some(([id, r]) => ids.has(id) && !beforeKey(x, r)))
    .sort(byExam);
  const rows = (st || []).map(s => {
    const cells = xs.map(x => { const r = results[x.id]?.[s.id]; return beforeKey(x, r) ? null : pct(liveResult(x, r)); });
    const took = cells.filter(v => v != null);
    // 결과가 없는 칸은 안 본 것인지 아직 채점하지 않은 것인지 알 수 없어요. 결시라고 쓰지 않고 '기록 없음'으로만 세요.
    // 첫 기록 앞 칸은 늦게 들어온 학생일 수 있어 세지 않아요(학부모 리포트와 같은 기준). 기록이 하나도 없으면 모두 기록 없음
    const from = Math.max(0, cells.findIndex(v => v != null));
    // 최근 변화는 반의 마지막 두 시험을 둘 다 본 학생만 계산해요(기록이 없는 시험을 건너뛰어 비교하지 않게)
    const k = cells.length, change = k > 1 && cells[k - 1] != null && cells[k - 2] != null ? cells[k - 1] - cells[k - 2] : null;
    return { s, cells, from, avg: mean(took), took: took.length, miss: cells.length - from - took.length, change, drop: change != null && -change > DROP };
  });
  const ranked = rows.filter(r => r.avg != null).sort((a, b) => b.avg - a.avg);
  for (const r of rows) r.rank = r.avg == null ? null : ranked.findIndex(o => o.avg === r.avg) + 1;
  const avg = xs.map((x, i) => mean(rows.map(r => r.cells[i]).filter(v => v != null)));
  const sat = xs.map((x, i) => rows.filter(r => r.cells[i] != null).length); // 시험마다 채점한 학생 수
  return { exams: xs, rows, avg, sat, drops: rows.filter(r => r.drop) };
}

// 아직 한 명도 채점하지 않은 시험(오래된 순). exams는 결과를 불러온 시험이라, 그중 가장 오래된 것보다 뒤의 시험만 알 수 있어요
export function ungraded(all, exams, results) {
  const since = [...(exams || [])].filter(Boolean).sort(byExam)[0]; if (!since) return [];
  // 사진만 먼저 저장하고 정답을 넣지 않은 시험도 표에서 빠지니, 여기서 채점 전 시험으로 알려 줘요
  return (all || []).filter(x => { const rs = Object.values(results?.[x?.id] || {}); return x && (rs.length ? rs.every(r => beforeKey(x, r)) : String(x.exam_date) > String(since.exam_date)); }).sort(byExam);
}

// 표 정렬: name(가나다), avg(평균 높은 순, 안 본 학생은 끝), change(많이 떨어진 순)
export function sortBook(rows, by = 'name') {
  const name = (a, b) => String(a.s.name).localeCompare(String(b.s.name), 'ko');
  const last = v => (v == null ? Infinity : v);
  const f = by === 'avg' ? (a, b) => last(a.avg == null ? null : -a.avg) - last(b.avg == null ? null : -b.avg) || name(a, b)
    : by === 'change' ? (a, b) => last(a.change) - last(b.change) || name(a, b) : name;
  return [...rows].sort(f);
}

// 엑셀용 표: 이름, 학년, 시험들(백분율, 기록이 없으면 빈칸), 평균, 등수, 최근 변화, 기록 없는 시험 수
export function bookCsvRows(book) {
  const head = ['이름', '학년', ...book.exams.map(x => `${x.exam_date} ${x.title}`), '평균', '등수', '최근 변화', '기록 없는 시험'];
  const body = book.rows.map(r => [r.s.name, r.s.grade || '', ...r.cells.map(v => (v == null ? '' : v)), r.avg ?? '', r.rank ?? '',
    r.change ?? '', r.miss]); // 숫자로 넣어야 엑셀에서 '+5처럼 따옴표가 붙지 않고 정렬돼요
  return [head, ...body, ['반 평균', '', ...book.avg.map(v => v ?? ''), mean(book.avg.filter(v => v != null)) ?? '', '', '', '']];
}

// 원장님용 반 한 줄 요약: 최근 시험 반 평균과 바로 앞 시험 대비 변화, 크게 떨어진 학생, 최근 시험 기록이 없는 학생 수
// all: 그 반의 시험 전체(채점 전 시험 포함). 주면 채점 현황(seen/pending)도 계산해요
export function classSummary(st, exams, results, all = exams) {
  const bk = gradeBook(st, exams, results), n = bk.exams.length;
  const last = n ? bk.exams[n - 1] : null;
  // 변화는 두 시험을 모두 본 학생끼리만 비교해요(기록이 없는 학생·새 학생 때문에 평균이 흔들리지 않게)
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
  const empty = x => Object.values(results?.[x.id] || {}).every(r => beforeKey(x, r)); // 정답을 넣기 전 답안만 있으면 채점 전이에요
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
    if (s.missedLast) bits.push(`기록 없음 ${s.missedLast}명`);
    if (s.pending) bits.push(`새 시험 ${s.pending}개 채점 전`);
    return `${name}: ${bits.join(' · ')}`;
  };
  return [`반별 현황${day ? ` (${day})` : ''}`, ...(sums || []).map(line)].join('\n');
}
