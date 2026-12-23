import { DAY } from '../js/core/state.js';
import { SUBJECTS28 } from '../js/domain/data.js';
import { publicPage } from './public-page.js';
import { savePlan } from './plan-image.js';

const $ = selector => document.querySelector(selector);
const labels = { day5: '1~5교시', day: '1~4교시', fourth: '4교시' };
const input = $('#day-start'), status = $('#export-status'), copy = $('#day-copy');
const scopes = [...document.querySelectorAll('input[name=scope]')];
const params = new URL(location.href).searchParams;
const supplied = params.get('range');
let scope = Object.hasOwn(labels, supplied) ? supplied : 'day5';
const period = () => DAY(scope);
const standard = () => period()[0].start;
// 브라우저나 공유 주소가 초까지 붙여도("08:40:00") 시와 분만 씁니다.
const valid = time => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,3})?)?$/.test(time);
const hm = time => time.slice(0, 5);
const toMinutes = time => +time.slice(0, 2) * 60 + +time.slice(3, 5);
const pad = k => String(k).padStart(2, '0');
const clock = m => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
const display = m => (m >= 1440 ? '다음 날 ' : '') + clock(m);
const span = m => Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + (m % 60) + '분' : '');

// 자정을 건너는 연습도 시작한 날의 0시부터 분으로 계산합니다. 시험과 쉬는 시간은 앱의 시간표 한 곳에서 가져옵니다.
function schedule() {
  const start = toMinutes(input.value);
  let cursor = start;
  const rows = period().map(item => {
    const spec = item.key ? SUBJECTS28[item.key] : null;
    const min = spec ? spec.min : item.min;
    const a = cursor, b = cursor += min;
    const interval = display(a) + ' – ' + (a < 1440 ? display(b) : clock(b));
    return { spec, min, interval, brk: item.brk };
  });
  return {
    rows, scope, label: labels[scope], start: clock(start), end: display(cursor),
    duration: span(cursor - start), custom: hm(input.value) !== standard(),
  };
}

let plan = null;
function render() {
  const ok = valid(input.value);
  status.textContent = '';
  $('#day-url').hidden = true;
  $('#day-error').hidden = ok;
  input.setAttribute('aria-invalid', String(!ok));
  // 숨긴 오류 문구도 설명으로 읽히므로, 시각이 틀렸을 때만 입력란에 연결합니다.
  if (ok) input.removeAttribute('aria-describedby'); else input.setAttribute('aria-describedby', 'day-error');
  for (const b of [copy, $('#day-save'), $('#day-print')]) b.disabled = !ok;
  $('#start-title').textContent = SUBJECTS28[period()[0].key].name + ' 시작 시각';
  $('#practice-range').href = './?practice=' + scope + '#setup';
  $('#jump-title').textContent = labels[scope] + ' 실전 연습';
  if (!ok) {
    plan = null;
    $('#plan-end').textContent = '–';
    $('#duration').textContent = '';
    $('#agenda-list').textContent = '시작 시각을 고르면 시간표가 표시됩니다.';
    $('#origin').textContent = '';
    return;
  }
  plan = schedule();
  $('#plan-end').textContent = plan.end;
  $('#duration').textContent = '쉬는 시간 포함 ' + plan.duration;
  $('#origin').textContent = plan.custom ? '내 연습 시각 기준' : '일반 수험생 기준';
  $('#agenda-list').innerHTML = plan.rows.map(({ spec, brk, min, interval }) => spec ?
    `<div class="subject-row"><span>${spec.period}교시</span><b>${spec.name}</b>
      <span class="interval">${interval}</span><small>${spec.q}문항 · ${spec.min}분</small></div>` :
    `<div class="break-row"><span>${brk} · ${min}분</span></div>`).join('');
}

for (const radio of scopes) {
  radio.checked = radio.value === scope;
  radio.onchange = () => {
    const original = hm(input.value) === standard() || !valid(input.value);
    scope = radio.value;
    if (original) input.value = standard();
    render();
  };
}
input.value = valid(params.get('start')) ? params.get('start') : standard();
input.addEventListener('input', render);
input.addEventListener('change', render);
$('#standard').onclick = () => { input.value = standard(); render(); };
$('#start-now').onclick = () => {
  const now = new Date();
  input.value = clock(now.getHours() * 60 + now.getMinutes());
  render();
};
$('#day-print').onclick = () => { if (plan) window.print(); };
// 글꼴을 기다려야 하면 savePlan이 성공 여부를 Promise로 돌려줍니다. 결과가 나온 뒤에 안내합니다.
let saving = false;
$('#day-save').onclick = async () => {
  if (!plan || saving) return;
  const current = plan, done = '이미지 저장이 시작되지 않으면 인쇄를 선택하세요.';
  const failed = '이미지를 만들지 못했습니다. 인쇄를 선택하세요.';
  let ok = true;
  saving = true;
  try {
    const result = savePlan(current);
    if (result && typeof result.then === 'function') {
      status.textContent = '이미지를 만들고 있습니다.';
      ok = (await result) !== false;
    }
  } catch { ok = false; }
  saving = false;
  if (plan === current) status.textContent = ok ? done : failed;
};
copy.onclick = async () => {
  if (!plan) return;
  const current = plan;
  // 주소에는 선택한 범위와 시각만 넣습니다. 기존 주소의 나머지 쿼리나 해시는 복사하지 않습니다.
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('range', scope);
  url.searchParams.set('start', plan.start);
  try {
    await navigator.clipboard.writeText(url.href);
    if (plan === current) status.textContent = '범위와 시작 시각이 담긴 링크를 복사했습니다.';
  } catch {
    if (plan !== current) return;
    const box = $('#day-url');
    box.hidden = false;
    box.value = url.href;
    box.focus(); box.select();
    box.scrollIntoView({ block: 'nearest' });
    status.textContent = '선택한 주소를 복사하세요.';
  }
};

render();
$('.settings').removeAttribute('inert');
publicPage();
