import { esc } from '../core/util.js';
import { printInProgress, printPageOnly, toast } from '../core/ui.js';
import { workbookData } from '../domain/workbook.js';
import { needsRetry } from '../lib/workbook.js';
import { bindMark, draftCode } from './workbook-mark.js';
import { bindWorkbookClip } from './workbook-clip.js';

const marks = '①②③④⑤';
function source(q, papers) {
  const label = q.paper && papers.size>1 ? '원본 '+papers.get(q.paper.id).no+' ·' : '원본';
  const ref = q.paper ? `${label} ${q.paper.page}쪽 ${q.paper.n}번` : '';
  return [q.subject, q.parentId ? '변형' : '', ref].filter(Boolean).join(' · ');
}
const choices = q => q.choices.map((c,i) => `<div><span>${marks[i]}</span> <span>${esc(c)}</span></div>`).join('');

function preview(q, index, checked, papers) {
  return `<li>
    <label><input type="checkbox" data-pick="${index}" ${checked?'checked':''}>
      <span><small>${esc(source(q,papers))}${q.misses ? ' · 오답 '+q.misses+'회' : ''}</small>
      <span class="wb-retest-text">${esc(q.prompt)}</span></span>
    </label>
    ${q.choices.length?`<details><summary>보기 ${q.choices.length}개</summary>${choices(q)}</details>`:''}
  </li>`;
}

// 두 인쇄물은 별도로 만듭니다. 시험지에는 저장한 정답, 해설, 메모나 다른 풀이 기록을 넣지 않습니다.
function problem(q, i, papers) {
  return `<section class="wb-retest-problem">
    <div class="wb-retest-ref">${esc(source(q,papers))}</div>
    <div class="wb-retest-text"><b>${i+1}.</b> ${esc(q.prompt)}</div>
    ${q.choices.length?`<div class="wb-retest-choices">${choices(q)}</div>`:''}
    <div class="wb-retest-blank">답</div>
  </section>`;
}

function answer(q, i, show) {
  const value = q.choices.length ? marks[Number(q.answer)-1] : q.answer;
  return `<section class="wb-retest-answer">
    <b>${i+1}.</b><div>${esc(value)}${show&&q.explanation?`<div class="wb-retest-text">${esc(q.explanation)}</div>`:''}</div>
  </section>`;
}

function unchanged(rows) {
  const {items,invalid} = workbookData();
  const byId = new Map(items.map(q=>[q.id,q]));
  return !invalid && rows.every(q=>JSON.stringify(byId.get(q.id))===JSON.stringify(q));
}

function printSheet(host, active, rows, {key, show, code, papers}) {
  if (printInProgress()) return toast('인쇄 미리보기를 닫은 뒤 다시 시도해 주세요.');
  const current = () => active() && host.isConnected && unchanged(rows);
  if (!rows.length || !current()) return toast('문제집이 바뀌었습니다. 목록에서 다시 열어 주세요.');
  const sheet = document.createElement('div');
  sheet.className = 'wb-retest-sheet';
  sheet.innerHTML = `<div class="wb-retest-title">
      <strong>${key?'재시험 정답표':'재시험지'}</strong>
      <span>수능실전 · ${rows.length}문항 · ${code}</span>
    </div>
    ${key?'':'<div class="wb-retest-name"><span>날짜</span><span>이름</span></div>'}
    ${rows.map((q,i)=>key?answer(q,i,show):problem(q,i,papers)).join('')}`;
  host.append(sheet);
  const check = () => { if (!current()) sheet.remove(); };
  const events = ['beforeprint','md-user','md-wipe','storage'];
  const cleanup = () => {
    events.forEach(e=>window.removeEventListener(e,check));
    sheet.remove();
  };
  events.forEach(e=>window.addEventListener(e,check));
  if (!printPageOnly('printing-wb-retest', cleanup, 0, () => sheet.isConnected && current())) cleanup();
  else return true;
}

export function retestWorkbook(host, {active,kind,items,selected,pending,missed,back}) {
  const repeated = items.filter(q=>q.misses>=2).sort((a,b)=>+needsRetry(b)-+needsRetry(a)||b.misses-a.misses);
  const groups = [
    ['repeat','반복 오답',repeated,'두 번 이상 틀린 문제입니다. 다시 맞힌 문제도 포함합니다.'],
    ['wrong','최근 오답',missed,'마지막으로 풀 때 틀린 문제입니다.'],
    ['due','오늘 복습',pending,'오늘까지 복습할 문제와 새 문제입니다.'],
    ['list',kind==='variant'?'변형 문제':'현재 목록',selected,'문제집에서 보고 있던 순서입니다.']
  ].filter(([id])=>id!=='list'||!['due','wrong'].includes(kind));
  const initial = groups.find(([id,,rows])=>id===(kind==='variant'?'list':kind)&&rows.length) || groups.find(g=>g[2].length);
  if (!initial) return back();
  // 서로 다른 문제지의 쪽과 번호가 겹쳐도 찾을 수 있게 합니다. 파일명은 화면에서만 확인합니다.
  const papers = new Map();
  for (const {paper} of items) {
    if (paper&&!papers.has(paper.id)) papers.set(paper.id,{no:papers.size+1,title:paper.title});
  }
  host.innerHTML = `<section class="wb-views wb-retest" data-pinned>
    <div class="wb-section-title"><h2 tabindex="-1">재시험지 만들기</h2><button class="link" data-back>문제집으로</button></div>
    <button class="btn" data-mark-resume hidden></button>
    <div><select aria-label="문제 범위" data-scope>
      ${groups.map(([id,label,rows])=>`<option value="${id}" ${!rows.length?'disabled':''}>${label} · ${rows.length}문제</option>`).join('')}
    </select><p data-hint></p></div>
    <div>
      <div class="wb-retest-tools">
        <label><input type="checkbox" data-all>전체 선택</label>
        <button class="link" data-ten>앞에서 10문제</button>
        <strong aria-live="polite" data-count></strong>
      </div>
      <ul class="wb-retest-list" aria-label="재시험에 넣을 문제"></ul>
    </div>
    <div data-paper-note hidden>
      <div class="wb-clip"></div>
      ${papers.size>1?`<details><summary>원본 번호 확인</summary>${[...papers.values()].map(p=>`<p>원본 ${p.no} · ${esc(p.title)}</p>`).join('')}</details>`:''}
    </div>
    <div>
      <div class="wb-retest-print">
        <strong data-print-code></strong>
        <label data-explain-label><input type="checkbox" data-explain>정답표에 풀이 포함</label>
      </div>
      <div class="wb-buttons">
        <button class="btn pri" data-print-test>문제지 인쇄</button>
        <button class="btn" data-print-key>정답표 인쇄</button>
        <button class="btn" data-mark-open>답안 입력</button>
      </div>
      <p data-print-note>인쇄 창에서 PDF로 저장할 수 있습니다. 같은 번호로 채점하려면 이 탭을 열어 두세요.</p>
    </div>
  </section>`;
  const find = selector => host.querySelector(selector);
  const scope=find('[data-scope]'), list=find('.wb-retest-list'), all=find('[data-all]'), ten=find('[data-ten]');
  const explain=find('[data-explain]'), test=find('[data-print-test]'), key=find('[data-print-key]');
  const updateClip=bindWorkbookClip(find('.wb-clip'),{active,unchanged});
  const saved = new Map(), codes = new Map();
  let nextCode = 1000+Math.floor(Math.random()*9000);
  let rows, picked, code;
  const refresh = () => {
    picked = [...list.querySelectorAll('input:checked')].map(input=>rows[+input.dataset.pick]);
    // 같은 문항을 같은 순서로 골랐을 때만 앞서 출력한 정답표의 번호를 유지합니다.
    const order = picked.map(q=>q.id).join(',');
    const previous = draftCode(picked);
    if (previous) codes.set(order,previous);
    if (!codes.has(order)) {
      if (nextCode===draftCode()) nextCode=nextCode===9999?1000:nextCode+1;
      codes.set(order,nextCode);
      nextCode=nextCode===9999?1000:nextCode+1;
    }
    code = codes.get(order);
    saved.set(scope.value,new Set(picked));
    all.checked=picked.length===rows.length;
    all.indeterminate=!!picked.length&&!all.checked;
    test.disabled=key.disabled=!picked.length;
    find('[data-count]').textContent=`${picked.length}문제 선택`;
    find('[data-print-code]').textContent=picked.length?'시험지 '+code:'';
    find('[data-paper-note]').hidden=!picked.some(q=>q.paper);
    updateClip(picked);
    find('[data-explain-label]').hidden=!picked.some(q=>q.explanation);
    mark.update(picked,code);
  };
  const draw = () => {
    const group=groups.find(([id])=>id===scope.value);
    rows=group[2];
    find('[data-hint]').textContent=group[3];
    ten.hidden=rows.length<=10;
    const last=saved.get(scope.value);
    list.innerHTML=rows.map((q,i)=>preview(q,i,last?last.has(q):i<10,papers)).join('');
    list.scrollTop=0;
    refresh();
  };
  const pick = n => {
    list.querySelectorAll('input').forEach((input,i)=>{ input.checked=i<n; });
    refresh();
  };
  find('[data-back]').onclick=()=>{ if (active()) back(); };
  scope.value=initial[0];
  scope.onchange=draw;
  list.onchange=refresh;
  all.onchange=()=>pick(all.checked?rows.length:0);
  ten.onclick=()=>pick(10);
  const mark=bindMark(host,{active,back,refresh});
  test.onclick=()=>{
    if(printSheet(host,active,picked,{code,papers}) && active())mark.printed(picked,code);
  };
  key.onclick=()=>printSheet(host,active,picked,{key:true,show:explain.checked,code});
  draw();
  find('h2').focus();
}
