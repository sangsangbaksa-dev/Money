import { store } from '../core/store.js';
import { $, app, esc, fmt, today } from '../core/util.js';
import { icon, printElementOnly, printInProgress, toast } from '../core/ui.js';
import { SUBJECTS, SUBJECTS28, TAMGU, LANG2_28 } from '../domain/data.js';
import { isDay, statRecs, wrongItems } from '../domain/model.js';
import { accountGuard } from '../lib/account-task.js';
import { consultData, sampleConsult } from '../lib/consult-data.js';
import { rawRecordLedger } from '../lib/exam-record.js';
import { isPlus } from '../services/ai.js';

// 직접 정한 과목명이 학생 이름이나 학원명일 수도 있어 인쇄물에는 표준 과목명만 씁니다.
const known = new Set([
  ...[...Object.values(SUBJECTS), ...Object.values(SUBJECTS28)].map(s => s.name),
  ...Object.values(TAMGU).flat(), ...LANG2_28,
]);

function sources() {
  const ledger = rawRecordLedger(store);
  if (!ledger.ok) return [];
  const dates = new Map();
  for (const row of ledger.rows) {
    const id = row?.id;
    if (typeof id === 'string' ? !id.trim() : !Number.isFinite(id)) continue;
    const key = String(id);
    dates.set(key, dates.has(key) || !isDay(row.date) ? null : row.date);
  }
  return statRecs().filter(r => r.total && dates.get(String(r.id)) === r.date);
}

const num = value => Math.round(value * 100) / 100;
const short = date => date.slice(5).replace('-', '.');
function review({ exams, focus, repeat }) {
  if (!focus) {
    const incomplete = exams.some(e => !e.complete);
    return `<h4>다음 연습</h4><p>${incomplete ? '오답 정보가 부족해 비교할 번호를 정하지 못했습니다. 채점할 때 틀린 문항도 표시하세요.' :
      '복습할 오답이 남아 있지 않습니다. 다음 시험에서는 검토에 쓸 시간을 미리 정해 보세요.'}</p>`;
  }
  const { from, to, times, count } = focus;
  const label = from === to ? `${from}번` : `${from}~${to}번`;
  const title = times > 1 ? `${times}회에 걸쳐 오답이 남은 구간` : '먼저 다시 풀 구간';
  return `<h4>${title}</h4>
    <p class="cs-zone"><strong>${label}</strong><span>복습할 문항 ${count}개</span></p>
    <ul>${repeat.map(({ i, qs }) =>
      `<li><span>${exams[i].date.replaceAll('-', '.')} · ${i + 1}회차</span><b>${qs.join('번, ')}번</b></li>`).join('')}</ul>
    <p>${times > 1 ? '각 시험에서 풀이가 막힌 이유를 비교해 보세요. 번호가 같아도 문제 유형은 다를 수 있습니다.' :
      '답을 보기 전에 다시 풀고, 처음에 놓친 조건을 문제지에 표시해 보세요.'}</p>`;
}

// 만점 기준의 같은 세로축을 사용합니다. 구체적인 수치는 바로 아래 표에서 읽을 수 있습니다.
function scores(exams, max) {
  if (exams.length < 2) return '';
  const dots = exams.map((e, i) => [7 + (140 * i / (exams.length - 1)), 55 - 48 * (e.score / max)]);
  return `<svg class="cs-curve" viewBox="0 0 154 62" aria-hidden="true" fill="none">
    <path d="M7 7H147M7 31H147M7 55H147" stroke="currentColor" opacity=".23" stroke-dasharray="3 3"/>
    <polyline points="${dots.join(' ')}" stroke="currentColor" stroke-width="2.5"/>
    ${dots.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="4" stroke="currentColor" stroke-width="2"
      fill="${i === dots.length - 1 ? 'currentColor' : 'var(--card)'}"/>`).join('')}
  </svg>`;
}

function sheet(subject, data, sample = false) {
  const { exams, total, max } = data, n = exams.length, last = exams.at(-1);
  const change = num(last.score - exams[0].score);
  const delta = n < 2 ? '첫 기록' : !change ? '첫 회와 같은 점수' : `첫 회보다 ${Math.abs(change)}점 ${change > 0 ? '높음' : '낮음'}`;
  const uniqueYear = exams[0].date.slice(0, 4) === last.date.slice(0, 4);
  const range = [exams[0].date, ...(n > 1 ? [last.date] : [])].map(d => d.replaceAll('-', '.')).join(' ~ ');
  const name = known.has(subject) ? subject : '선택 과목';
  const missing = exams.some(row => !row.complete || !row.used);
  return `<article class="cs-sheet" aria-label="${esc(name)} ${sample ? '상담표 예시' : '상담표'}">
    <header><div><h3>${esc(name)} 상담표${sample ? ' 예시' : ''}</h3><p>${range}</p></div>
      <span>${sample ? '가상 기록' : '수능실전'}</span></header>
    <div class="cs-result">
      <div><p>최근 점수</p><strong>${last.score}<small> / ${max}점</small></strong></div>
      ${scores(exams, max)}
      <div><b>${delta}</b><p>${total}문항 · 같은 구성 ${n}회</p></div>
    </div>
    <table><caption class="vh">응시일별 점수, 소요 시간과 복습할 문항 수</caption>
      <thead><tr><th scope="col">응시일</th><th scope="col">점수</th><th scope="col">분:초</th><th scope="col">남은 오답</th></tr></thead>
      <tbody>${exams.map((row, index) => `<tr>
        <th scope="row"><span class="vh">${index + 1}회차 </span><time datetime="${row.date}">${uniqueYear ? short(row.date) : row.date.replaceAll('-', '.')}</time></th>
        <td>${row.score}</td><td>${row.used ? fmt(row.used) : '—'}</td>
        <td>${row.complete ? row.left.length + '개' : row.left.length ? row.left.length + '개 이상' : '—'}</td>
      </tr>`).join('')}</tbody>
    </table>
    <p class="cs-note">해결한 오답은 뺐습니다.${missing ? ' 기록이 부족한 항목은 —로 표시합니다.' : ''}</p>
    <section class="cs-review">${review(data)}</section>
    <section class="cs-write"><h4>다음 시험 전까지</h4><p>다시 풀 날짜</p><p>바꿔 볼 풀이 습관</p><p>선생님께 물어볼 점</p></section>
    <footer>${sample ? '설명용 예시입니다. 내 기록에 저장되지 않습니다.' : `${today().replaceAll('-', '.')} 기준 · 연습용 기록`}</footer>
  </article>`;
}

export function consultPreview(open = false) {
  return `<details id="cs-example" class="cs-example"${open ? ' open' : ''}>
    <summary>과목별 상담표 예시 보기${icon('arrow')}</summary>
    ${sheet('국어', sampleConsult(), true)}
  </details>`;
}

export function consultPanel(subjects) {
  const custom = subjects.some(name => !known.has(name));
  return `<section id="cs-panel" class="card" aria-label="과목별 상담표">
    <div class="cs-offer"><div><h2>과목별 상담표</h2>
      <p>${custom ? '직접 입력한 과목명은 종합 리포트에 그대로 인쇄됩니다. 상담표에서는 ‘선택 과목’으로 표시합니다.' :
        '최근 성적과 다시 풀 문항을 한 장에 정리합니다.'}</p></div>
      <button class="btn" id="cs-open" aria-expanded="false" aria-controls="cs-content">상담표 보기</button></div>
    <div id="cs-content" hidden></div>
  </section>`;
}

export function bindConsult(reload) {
  const box = $('#cs-content', app), open = $('#cs-open', app), same = accountGuard();
  if (!box || !open) return;
  const allowed = () => {
    if (same() && isPlus()) return true;
    reload();
    toast('이용 상태가 바뀌었습니다. 리포트를 다시 확인해 주세요.');
    return false;
  };
  function render() {
    if (!allowed()) return;
    const rows = sources();
    const subjects = [...new Set([...rows].reverse().map(r => r.subject))];
    if (!subjects.length) {
      box.innerHTML = '<p role="status">응시일과 문항 수, 점수, 만점을 확인할 수 있는 시험이 필요합니다.</p>';
      return;
    }
    box.innerHTML = `<div class="cs-controls">
      <label for="cs-subject">과목</label><select id="cs-subject">${subjects.map((s, i) =>
        `<option value="${i}">${esc(s)}</option>`).join('')}</select>
      <button class="btn pri" id="cs-print">${icon('print')}PDF 저장·인쇄</button></div>
      <p class="cs-policy">최근 시험과 문항 구성·만점이 같은 기록을 최대 4회까지 표시합니다. 시험 제목과 메모는 인쇄하지 않습니다.</p>
      <div id="cs-paper" aria-live="polite"></div>`;
    const select = $('#cs-subject'), paper = $('#cs-paper'), print = $('#cs-print');
    let current, markup;
    const refresh = () => {
      if (printInProgress()) {
        select.selectedIndex = subjects.indexOf(current);
        return;
      }
      if (!allowed()) return;
      current = subjects[select.selectedIndex];
      markup = contents(current);
      print.disabled = !markup;
      paper.innerHTML = markup || '<p>이 과목의 시험 기록이 바뀌었습니다. 상담표를 다시 열어 주세요.</p>';
    };
    function contents(subject) {
      const data = consultData(sources(), subject, r => wrongItems([r]));
      return data ? sheet(subject, data) : '';
    }
    select.onchange = refresh;
    print.onclick = () => {
      if (!allowed()) return;
      if (!markup || current !== subjects[select.selectedIndex] || markup !== contents(current)) {
        refresh();
        return toast('기록이 바뀌었습니다. 새 상담표를 확인한 뒤 다시 눌러 주세요.');
      }
      printElementOnly($('#cs-panel'), 'printing-consult', 'cs-selected');
    };
    refresh();
  }
  open.onclick = () => {
    if (printInProgress()) return toast('인쇄 미리보기를 닫은 뒤 다시 시도해 주세요.');
    const show = box.hidden;
    box.hidden = !show;
    open.setAttribute('aria-expanded', String(show));
    open.textContent = show ? '접기' : '상담표 보기';
    if (show) render();
    else box.replaceChildren();
  };
}
