// 배부 번호와 오답만 편집기로 넘긴다. 원본 입력과 정답표는 저장하거나 URL에 싣지 않는다.
import { publicPage } from './public-page.js';
import { openPrint } from './print-help.js';
import { printSlips, clearSlips } from './packet-print.js';
import { parsePackets } from './packet-input.js';
import { showPacketList } from './packet-list.js';

const el = id => document.getElementById('pk-' + id);
const wrong = el('wrong'), answers = el('answers'), key = el('key'), file = el('file');
const radios = [...el('mode').querySelectorAll('input')];
const sample = '1\t8 18\n2\t8 13\n3\t18\n4\t-';
const mode = () => radios[1].checked ? 'answers' : 'wrong';
const fields = () => ({ mode:mode(), text:mode() === 'wrong' ? wrong.value : answers.value, key:mode() === 'wrong' ? '' : key.value });
const edited = () => !!(wrong.value || answers.value || key.value);
let report, packet, choosing, loading, close, example = false, printing = false;
const check = publicPage(() => !!(edited() || printing || loading || document.getElementById('clip-sheet')));

function controls() {
  const dirty = edited();
  el('distribution').textContent = example ? '영어 예시 배부표' : '배부표';
  el('example').hidden = dirty;
  el('reset').hidden = !dirty;
  el('by-wrong').hidden = mode() !== 'wrong';
  el('by-answers').hidden = mode() === 'wrong';
  const active = !!packet?.personal.length;
  el('open').disabled = el('print').disabled = el('slips').disabled = el('save').disabled = !active || !!loading;
  el('keep').hidden = !active;
  el('sample').hidden = !example || !active;
  el('open').hidden = example;
  el('sample').disabled = !active || !!loading;
  el('status').setAttribute('aria-busy', String(!!loading));
}

function forget() {
  clearSlips();
  choosing = loading = packet = null;
  file.value = '';
  close?.();
  close = null;
  el('status').textContent = '';
  el('help').hidden = true;
  el('paper').replaceChildren();
}
function invalidate() {
  report = null;
  forget();
  el('error').textContent = '';
  for (const node of [wrong, answers, key]) node.removeAttribute('aria-invalid');
  el('output').hidden = true;
  el('list').replaceChildren();
  el('keep').open = false;
  el('blank').hidden = false;
  controls();
}
function reset() {
  wrong.value = answers.value = key.value = '';
  radios[0].checked = true;
  example = printing = false;
  invalidate();
}
function current(run) {
  if (!run || run !== report) return false;
  const now = fields();
  return run.mode === now.mode && run.text === now.text && run.key === now.key;
}

// 인쇄할 때만 연속한 번호를 묶는다. 개인별 원문과 미리보기의 문항 순서는 바꾸지 않는다.
function shortList(numbers) {
  const groups = [];
  for (let i = 0; i < numbers.length;) {
    const start = i++;
    while (i < numbers.length && numbers[i] === numbers[i - 1] + 1) i++;
    if (i - start >= 4) groups.push(numbers[start] + '~' + numbers[i - 1]);
    else groups.push(...numbers.slice(start, i));
  }
  return groups.join(', ');
}

function handout({ personal, questions }) {
  const title = document.createElement('h2'), table = document.createElement('table');
  title.textContent = '복습지 배부표';
  const total = personal.reduce((sum, row) => sum + row.numbers.length, 0);
  table.createCaption().textContent = personal.length + '명 · 원문 ' + questions.length + '문항 · 총 ' + total + '문제 배부';
  const header = table.createTHead().insertRow(), body = table.createTBody();
  function th(tr, text, scope) {
    const cell = document.createElement('th');
    cell.textContent = text;
    cell.scope = scope;
    tr.append(cell);
  }
  th(header, '배부 번호', 'col');
  th(header, '다시 풀 원문 번호', 'col');
  th(header, '배부 확인', 'col');
  for (const { seat, numbers } of personal) {
    const row = body.insertRow();
    th(row, String(seat), 'row');
    row.insertCell().textContent = shortList(numbers);
    row.insertCell().append(document.createElement('span'));
  }
  el('paper').append(title, table);
}

function prepare() {
  invalidate();
  const run = fields();
  let data;
  try { data = parsePackets(run); }
  catch (err) {
    el('error').textContent = err.message;
    const input = run.mode === 'wrong' ? wrong : /정답/.test(err.message) ? key : answers;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }
  report = run;
  el('blank').hidden = true;
  el('output').hidden = false;
  showPacketList(el('list'), data, selected => {
    if (!current(run)) return;
    forget();
    packet = selected;
    if (selected.personal.length) handout(selected);
    controls();
  });
  el('distribution').focus({ preventScroll:true });
  el('distribution').scrollIntoView({ block:matchMedia('(max-width:800px)').matches ? 'start' : 'nearest' });
}

async function open(chosen, pdf) {
  const run = report;
  if (!current(run) || packet !== chosen || !chosen?.personal.length || loading || printing ||
      document.getElementById('clip-sheet')) return;
  const live = () => current(run) && packet === chosen;
  const job = loading = {};
  el('status').textContent = '복습지를 준비하고 있습니다.';
  controls();
  try {
    let end;
    if (example) {
      const { openPacketExample } = await import('../js/lib/clip-example.js');
      if (live()) end = await openPacketExample(chosen.personal, live, true);
    } else {
      const { openClipSheet } = await import('../js/lib/clip-sheet.js');
      if (live() && pdf) end = openClipSheet({ mode:'class', ...chosen, personalFirst:true, file:pdf, current:live });
    }
    if (!live()) return end?.();
    if (!end) throw Error();
    close = end;
    el('status').textContent = '';
  } catch {
    if (live()) el('status').textContent = '복습지를 열지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.';
  } finally {
    if (loading === job) { loading = null; controls(); }
  }
}

for (const node of [wrong, answers, key]) node.oninput = () => { example = false; invalidate(); };
el('mode').onchange = () => {
  if (example) wrong.value = '';
  example = false;
  invalidate();
};
el('apply').onclick = prepare;
el('example').onclick = () => {
  if (edited()) return;
  radios[0].checked = true;
  wrong.value = sample;
  example = true;
  prepare();
};
el('reset').onclick = () => {
  if (edited() && !example && !confirm('입력한 오답 번호와 답안, 배부표를 모두 지울까요?')) return;
  reset();
  wrong.focus();
  check();
};
el('sample').onclick = () => { if (example) open(packet); };
el('open').onclick = () => {
  if (example || !current(report)) return;
  choosing = packet;
  file.click();
};
file.onchange = () => {
  const picked = file.files?.[0], chosen = choosing;
  choosing = null;
  file.value = '';
  if (picked && chosen && !example) open(chosen, picked);
};
el('save').onclick = async () => {
  if (!current(report) || !packet?.personal.length || loading || printing || document.getElementById('clip-sheet')) return;
  const run = report, selected = packet, job = loading = {};
  const live = () => current(run) && packet === selected && loading === job;
  controls();
  el('status').textContent = '배부표를 준비하고 있습니다.';
  try {
    const { saveReturnFile } = await import('../js/lib/packet-return.js');
    if (!live()) return;
    const sent = await saveReturnFile(selected.personal, live);
    if (sent && live()) el('status').textContent = '다운로드한 배부표를 다음 수업에서 열어 주세요.';
  } catch {
    if (live()) el('status').textContent = '배부표를 저장하지 못했습니다. 다시 시도해 주세요.';
  } finally {
    if (loading === job) { loading = null; controls(); }
  }
};
el('slips').onclick = () => {
  if (!current(report) || !packet?.personal.length || loading || printing || document.getElementById('clip-sheet')) return;
  el('status').textContent = '';
  try { printSlips(packet.personal, el('help')); }
  catch { el('status').textContent = '답안 쪽지를 만들지 못했습니다. 배부표를 다시 확인해 주세요.'; }
};
el('print').onclick = () => {
  if (current(report) && packet?.personal.length && !printing && !document.getElementById('clip-sheet')) {
    openPrint(el('help'));
  }
};
window.addEventListener('beforeprint', () => {
  printing = true;
  if (!current(report)) el('paper').replaceChildren();
});
window.addEventListener('afterprint', () => { printing = false; });
for (const name of ['pagehide', 'md-user', 'md-wipe']) window.addEventListener(name, reset);
window.addEventListener('pageshow', event => { if (event.persisted) reset(); });
window.addEventListener('focus', check);
reset();
el('apply').disabled = el('example').disabled = false;
