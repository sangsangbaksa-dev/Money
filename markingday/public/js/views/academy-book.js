// 학원용 누적 성적표 탭: 학생 × 시험 표, 반 평균, 최근 크게 떨어진 학생, 엑셀(CSV) 받기, 인쇄.
// 계산은 domain/academy-book.js가 해요. 데이터는 학부모 리포트와 같은 loadClassResults(채점한 최근 시험 8개).
import { icon, toast } from '../core/ui.js';
import { $, $$, esc, today } from '../core/util.js';
import { saveCsv } from '../core/csv.js';
import { loadClassResults, parentOne } from './academy-parent.js';
import * as A from '../lib/academy.js';
import { mapLimit } from '../core/pool.js';
import { DROP, bookCsvRows, classSummary, gradeBook, sortBook, summaryText, typeTrend } from '../domain/academy-book.js';
import { WEAK } from '../domain/academy.js';

const SORTS = [['name', '이름순'], ['avg', '평균 높은 순'], ['change', '많이 떨어진 순']];
let sortBy = 'name';

// 본 학생 k/m의 m은 그 시험 때 반에 있던 학생(들어오기 전 학생은 빼요). 반에 들어오기 전 시험은 "-", 들어온 뒤 빠진 시험만 "결시"로 보여요
const cell = (v, i, r) => (v != null ? `<td class="${v < 40 ? 'acbk-low' : ''}">${v}</td>` : i < r.from ? '<td class="acbk-miss" title="반에 들어오기 전 시험">-</td>' : '<td class="acbk-miss">결시</td>');
const chg = v => (v == null ? '-' : v > 0 ? `▲${v}` : v < 0 ? `▼${-v}` : '0');

function tableHtml(book) {
  const rows = sortBook(book.rows, sortBy);
  return `<table class="actable acbk"><thead><tr><th>이름</th>${book.exams.map(x => `<th title="${esc(x.title)}">${esc(String(x.exam_date).slice(5))}<br><small>${esc(x.title)}</small></th>`).join('')}<th>평균</th><th>등수</th><th>최근</th></tr></thead>
  <tbody>${rows.map(r => `<tr class="${r.drop ? 'risk' : ''}"><td><button class="link" data-bkpr="${esc(r.s.id)}" title="학부모 리포트 열기"><b>${esc(r.s.name)}</b></button></td>${r.cells.map((v, i) => cell(v, i, r)).join('')}<td><b>${r.avg ?? '-'}</b></td><td>${r.rank ?? '-'}</td><td class="${r.drop ? 'acbk-low' : ''}">${chg(r.change)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><th>반 평균</th>${book.avg.map(v => `<th>${v ?? '-'}</th>`).join('')}<th></th><th></th><th></th></tr>
  <tr><th>본 학생</th>${book.sat.map((k, i) => { const m = book.rows.filter(r => i >= r.from).length; return `<th class="${k < m ? 'acbk-miss' : ''}">${k}/${m}</th>`; }).join('')}<th></th><th></th><th></th></tr></tfoot></table>`;
}

// 유형별 누적 정답률: 여러 시험에 걸쳐 반이 계속 약한 유형. 시험에 문항 유형을 붙였을 때만 보여요
function typesHtml(st, book, data) {
  const T = typeTrend(st, book.exams, data?.results); if (!T.length) return '';
  const flow = t => t.per.filter(v => v != null).slice(-4).join(' → ');
  return `<h3>유형별 누적 정답률 <small>${T.length}개 유형</small></h3>
    <p class="muted small">문항 유형을 지정한 시험만 합산합니다. 정답률이 낮은 유형부터 표시하며, 흐름은 최근 시험 4개까지의 반 정답률입니다.</p>
    <table class="actable"><thead><tr><th>유형</th><th>문항</th><th>나온 시험</th><th>누적 정답률</th><th>흐름</th></tr></thead>
    <tbody>${T.slice(0, 12).map(t => `<tr><td><b>${esc(t.t)}</b></td><td>${t.q}</td><td>${t.exams}</td><td class="${t.rate < WEAK ? 'acbk-low' : ''}">${t.rate}%</td><td>${flow(t)}</td></tr>`).join('')}</tbody></table>`;
}

export function bookHtml(st, data) {
  if (!st.length) return `<div class="card"><p class="muted">학생 명단이 비어 있습니다. 명단을 등록하고 시험을 채점하면 이곳에 정리됩니다.</p></div>`;
  const book = gradeBook(st, data?.exams, data?.results);
  if (!book.exams.length) return `<div class="card"><h2>누적 성적표</h2><p class="muted">채점한 시험이 아직 없습니다. 시험·채점 탭에서 점수를 입력하면 시험별로 정리됩니다.</p></div>`;
  const miss = book.rows.filter(r => r.miss).length;
  return `<div class="card" id="acbk"><div class="acrow2"><h2>누적 성적표 <small>시험 ${book.exams.length}개</small></h2>
    <div><button class="btn" id="acbkcsv">엑셀 저장</button> <button class="btn" id="acbkpr">${icon('print')} 인쇄</button></div></div>
    <p class="muted small">점수는 100점 기준으로 환산하며, 채점한 최근 시험 8개까지 표시합니다. 이름을 누르면 해당 학생의 학부모 리포트가 열립니다.</p>
    ${book.drops.length ? `<p class="acbk-note">바로 앞 시험보다 ${DROP}점 넘게 떨어진 학생 ${book.drops.length}명: ${book.drops.map(r => esc(r.s.name)).join(', ')}. 상담 전에 먼저 확인하세요.</p>` : ''}
    ${miss ? `<p class="muted small">반에 들어온 뒤 한 번 이상 결시한 학생이 ${miss}명 있습니다. 결시한 칸은 "결시", 등록 전 시험은 "-"로 표시됩니다.</p>` : ''}
    <div class="actabs acbk-sort" role="group" aria-label="정렬">${SORTS.map(([k, t]) => `<button class="${k === sortBy ? 'on' : ''}" data-bks="${k}" aria-pressed="${k === sortBy}">${t}</button>`).join('')}</div>
    <div id="acbkt">${tableHtml(book)}</div>${typesHtml(st, book, data)}</div>`;
}

export function wireBook(ctx, st, data, back) {
  const box = $('#acbk'); if (!box) return;
  const book = gradeBook(st, data?.exams, data?.results);
  // 이름을 누르면 그 학생의 학부모 리포트(흐름·4주 계획·문자 글)로 가요
  const wireNames = () => $$('[data-bkpr]').forEach(b => b.onclick = () => { const s = st.find(x => x.id === b.dataset.bkpr); if (s) parentOne(ctx, s, data, back, st); });
  wireNames();
  $$('[data-bks]').forEach(b => b.onclick = () => {
    sortBy = b.dataset.bks;
    $$('[data-bks]').forEach(o => { o.classList.toggle('on', o === b); o.setAttribute('aria-pressed', o === b); });
    $('#acbkt').innerHTML = tableHtml(book); wireNames();
  });
  $('#acbkcsv').onclick = () => {
    if (!saveCsv(bookCsvRows(book), `${ctx.cls.name}_누적성적표_${today()}.csv`)) toast('이 화면에서는 파일을 받을 수 없습니다. 인터넷 브라우저에서 열어 주세요.');
  };
  $('#acbkpr').onclick = () => {
    document.body.classList.add('acprinting'); box.classList.add('acpr');
    const done = () => { document.body.classList.remove('acprinting'); box.classList.remove('acpr'); removeEventListener('afterprint', done); };
    addEventListener('afterprint', done); setTimeout(() => window.print(), 50);
  };
}

// 채점 칸: 최근 채점한 시험을 본 학생 k/명단 m, 그 뒤에 만들어 두고 채점 안 한 시험이 있으면 짧게 알려요
const gradeCell = s => {
  const note = s.pending ? `<br><small class="acbk-low">새 시험${s.pending > 1 ? ` ${s.pending}개` : ''} 채점 전</small>` : '';
  if (!s.last) return '<td>-</td>';
  return `<td><span class="${s.seen < s.students ? 'acbk-low' : ''}">${s.seen}/${s.students}명</span>${note}</td>`;
};

// 원장님 화면의 "반별 현황": 반마다 최근 시험 몇 개만 불러 채점한 최근 2개를 한 줄로 비교해요(누르면 그 반으로)
export async function orgSummaryHtml(cls) {
  // 반이 많은 학원도 요청이 한꺼번에 몰리지 않게 4반씩 불러와요. 한 반이 실패해도 표는 보여요
  const sums = await mapLimit(cls, 4, async c => {
    try {
      const [st, ex] = await Promise.all([A.roster(c.id), A.exams(c.id)]);
      // 채점 전 시험이 앞에 여러 개 있어도 채점한 최근 시험을 찾을 때까지 더 살펴봐요
      const d = await loadClassResults(ex, 2);
      return { c, s: classSummary(st, d.exams, d.results, ex) };
    } catch { return { c, s: null }; }
  });
  const text = [summaryText([], today()), ...sums.map(({ c, s }) => (s ? summaryText([{ name: c.name, s }]).split('\n').slice(1).join('\n') : `${c.name}: 불러오지 못했습니다`))].join('\n');
  return `<table class="actable acbk acorgsum"><thead><tr><th>반</th><th>학생</th><th>최근 시험</th><th>반 평균</th><th>변화</th><th>채점</th><th>살펴볼 학생</th></tr></thead><tbody>${sums.map(({ c, s }) => (!s ? `<tr><td>${esc(c.name)}</td><td colspan="6" class="muted">불러오지 못했습니다</td></tr>` : `<tr>
    <td><button class="link" data-cls="${esc(c.id)}">${esc(c.name)}</button></td><td>${s.students}</td>
    <td>${s.last ? `${esc(String(s.last.date).slice(5))} ${esc(s.last.title)}` : '<span class="muted">채점 전</span>'}</td>
    <td><b>${s.last?.avg ?? '-'}</b></td><td class="${s.change != null && s.change <= -5 ? 'acbk-low' : ''}">${chg(s.change)}</td>${gradeCell(s)}
    <td>${[s.drops.length ? `${s.drops.length}명 떨어짐` : '', s.missedLast ? `${s.missedLast}명 결시` : ''].filter(Boolean).join(' · ') || '-'}</td></tr>`)).join('')}</tbody></table>
    <p><button class="btn" id="acsumcp" data-text="${esc(text)}">글 복사</button></p>
    <p class="muted small">반별로 채점한 최근 시험 2개를 비교합니다. 채점 칸은 최근 시험에 응시한 학생 수와 명단 학생 수입니다. 반 이름을 누르면 해당 반의 누적 성적표로 이동합니다.</p>`;
}
