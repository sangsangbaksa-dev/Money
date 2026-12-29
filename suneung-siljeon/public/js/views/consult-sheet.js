import { store } from '../core/store.js';
import { $, app, esc } from '../core/util.js';
import { icon, printElementOnly, printInProgress, toast } from '../core/ui.js';
import { sheet, sampleSheet, standardSubject } from './consult-paper.js';
import { isDay, statRecs, wrongItems } from '../domain/model.js';
import { accountGuard } from '../lib/account-task.js';
import { consultData } from '../lib/consult-data.js';
import { rawRecordLedger } from '../lib/exam-record.js';
import { isPlus } from '../services/ai.js';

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

export function consultPreview(open = false) {
  return `<details id="cs-example" class="cs-example"${open ? ' open' : ''}>
    <summary>과목별 상담표 예시 보기${icon('arrow')}</summary>
    ${sampleSheet()}
  </details>`;
}

export function consultPanel(subjects) {
  const custom = subjects.some(name => !standardSubject(name));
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
