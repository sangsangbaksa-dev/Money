// 공개 도구는 계정과 학습 기록에 연결하지 않습니다.
import { publicPage } from './public-page.js';
import { openClipSheet } from '../js/lib/clip-sheet.js';

const el = id => document.getElementById('ws-' + id);
const file = el('file'), open = el('open'), example = el('example'), notice = el('notice');
let task;
const check = publicPage(() => !!task || !!document.getElementById('clip-sheet'));

function pending(request) {
  task = request;
  open.disabled = example.disabled = !!request;
  notice.textContent = request ? '예시 문제지를 열고 있습니다.' : '';
}

function start(options) {
  notice.textContent = '';
  try { openClipSheet(options); }
  catch { notice.textContent = '편집기를 열 수 없습니다. Safari나 Chrome에서 다시 열어 주세요.'; }
}

open.onclick = () => file.click();
file.onchange = () => {
  const pdf = file.files?.[0];
  file.value = '';
  if (pdf && !task) start({ file: pdf });
};
example.onclick = async () => {
  if (task) return;
  const job = new AbortController();
  pending(job);
  const timeout = setTimeout(() => job.abort(), 15000);
  try {
    const response = await fetch('handouts/math-practice.pdf', { credentials: 'omit', signal: job.signal });
    if (!response.ok) throw Error();
    const buf = await response.arrayBuffer();
    if (task !== job) return;
    pending(null);
    start({ paper: { kind: 'pdf', buf }, questions: [{ number: 2, page: 1 }, { number: 5, page: 2 }] });
  } catch {
    if (task !== job) return;
    pending(null);
    notice.textContent = '예시를 불러오지 못했습니다. 인터넷 연결을 확인하거나 내 PDF를 선택해 주세요.';
  } finally { clearTimeout(timeout); }
};
window.addEventListener('pagehide', () => { task?.abort(); pending(null); });
window.addEventListener('focus', check);
pending(null);
