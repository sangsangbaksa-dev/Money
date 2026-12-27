import { addDays, today } from '../js/core/util.js';
import { DAY } from '../js/core/state.js';
import { SUBJECTS28, validClock, clockMinutes, breakLabel } from '../js/domain/data.js';
import { publicPage } from './public-page.js';
import { savePlan } from './plan-image.js';

const $ = selector => document.querySelector(selector);
const labels = { day5: '1~5교시', day: '1~4교시', fourth: '4교시' };
const input = $('#day-start'), status = $('#export-status'), copy = $('#day-copy');
const quickStart = $('.topline .compact'), practiceMenu = $('.topline nav [data-app]');
const scopes = [...document.querySelectorAll('input[name=scope]')];
const params = new URL(location.href).searchParams;
const supplied = params.get('range');
let scope = Object.hasOwn(labels, supplied) ? supplied : 'day5';
let relativeNow = params.get('start') === 'now';
const period = () => DAY(scope);
const standard = () => period()[0].start;
// 브라우저나 공유 주소가 초까지 붙여도("08:40:00") 시와 분만 씁니다.
const hm = time => /^\d\d:\d\d(:[0-5]\d(\.\d{1,3})?)?$/.test(time) ? time.slice(0, 5) : '';
const valid = time => validClock(hm(time));
const toMinutes = time => clockMinutes(hm(time));
const pad = k => String(k).padStart(2, '0');
const clock = m => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
const nowClock = () => { const now = new Date(); return clock(now.getHours() * 60 + now.getMinutes()); };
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
    return { spec, min, interval, brk: breakLabel(item.brk) };
  });
  return {
    rows, scope, label: labels[scope], start: clock(start), end: display(cursor),
    minutes: cursor - start, duration: span(cursor - start), custom: hm(input.value) !== standard(),
  };
}

let plan = null, printActive = false;
function render() {
  if (printActive) return;
  const ok = valid(input.value);
  status.textContent = '';
  $('#day-url').hidden = true;
  $('#day-error').hidden = ok;
  input.setAttribute('aria-invalid', String(!ok));
  // 숨긴 오류 문구도 설명으로 읽히므로, 시각이 틀렸을 때만 입력란에 연결합니다.
  if (ok) input.removeAttribute('aria-describedby'); else input.setAttribute('aria-describedby', 'day-error');
  for (const b of actions) b.disabled = !ok;
  $('#start-title').textContent = SUBJECTS28[period()[0].key].name + ' 시작 시각';
  const practice = new URLSearchParams({ practice: scope });
  const launch = $('#practice-range');
  // 이 계획의 시작 시각은 표준 시각과 같더라도 명시적으로 전달해야 합니다.
  if (ok) {
    practice.set('start', relativeNow ? 'now' : hm(input.value));
    launch.href = './?' + practice.toString() + '#setup';
    launch.removeAttribute('aria-disabled');
  } else {
    launch.removeAttribute('href');
    launch.setAttribute('aria-disabled', 'true');
  }
  // 공유한 시간표를 열고 맨 위에서 바로 눌러도 아래 연습 설정과 같은 범위와 시각을 전달합니다.
  for (const link of [quickStart, practiceMenu]) {
    link.href = ok ? launch.href : '#day-start';
    link.toggleAttribute('data-app', ok);
    if (ok) link.setAttribute('aria-describedby', 'jump-account');
    else link.removeAttribute('aria-describedby');
  }
  quickStart.textContent = ok ? labels[scope] + ' 실전 연습' : '시작 시각 입력';
  practiceMenu.textContent = ok ? '시험 보기' : '시작 시각 입력';
  $('#lunch-note')?.toggleAttribute('hidden', scope === 'fourth');
  $('#jump-title').textContent = labels[scope] + ' 실전 연습';
  $('#jump-help').textContent = relativeNow
    ? '예상 시간표는 지금 시각을 기준으로 계산합니다. 실전 설정은 직접 시작으로 열리며, 시험 시작을 눌러야 진행됩니다.'
    : '선택한 오늘의 시작 시각이 실전 설정에 들어갑니다. 시각이 이미 지났으면 직접 시작하며, 시험 시작을 눌러야 진행됩니다.';
  if (!ok) {
    plan = null;
    $('#plan-end').textContent = '–';
    $('#duration').textContent = '';
    $('#agenda-list').textContent = '시작 시각을 고르면 시간표가 표시됩니다.';
    $('#origin').textContent = '';
    return;
  }
  plan = schedule();
  if (!panel.hidden) calendarDate();
  $('#plan-end').textContent = plan.end;
  $('#duration').textContent = '교시 사이 준비 포함 ' + plan.duration;
  $('#origin').textContent = relativeNow ? '지금 시각 기준 · 직접 시작' : plan.custom ? '내 연습 시각 기준' : '시간표(안) · 일반 수험생';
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
    if (relativeNow) input.value = nowClock();
    else if (original) input.value = standard();
    render();
  };
}
input.value = relativeNow ? nowClock() : valid(params.get('start')) ? hm(params.get('start')) : standard();
const explicitInput = () => { relativeNow = false; render(); };
input.addEventListener('input', explicitInput);
input.addEventListener('change', explicitInput);
$('#standard').onclick = () => { relativeNow = false; input.value = standard(); render(); };
$('#start-now').onclick = () => { relativeNow = true; input.value = nowClock(); render(); };
$('#day-print').onclick = () => {
  if (!plan || printActive) return;
  printActive = true;
  const controls = [...scopes, input, $('#standard'), $('#start-now'), ...actions];
  const disabled = controls.map(el => el.disabled), focused = document.activeElement;
  controls.forEach(el => { el.disabled = true; });
  const media = globalThis.matchMedia?.('print'); let sawPrint = !!media?.matches;
  const changed = e => { if (e.matches) sawPrint = true; else if (sawPrint) done(); };
  function done() {
    if (!printActive) return;
    printActive = false;
    window.removeEventListener('afterprint', done);
    media?.removeEventListener?.('change', changed);
    controls.forEach((el, i) => { el.disabled = disabled[i]; });
    status.textContent = '';
    if (focused?.isConnected && document.activeElement === document.body) focused.focus({ preventScroll: true });
  }
  window.addEventListener('afterprint', done, { once: true });
  media?.addEventListener?.('change', changed);
  status.textContent = '인쇄 미리보기를 닫으면 시간표를 다시 편집할 수 있습니다.';
  try { window.print(); }
  catch { done(); status.textContent = '이 브라우저에서는 인쇄할 수 없습니다. 이미지 저장을 이용하세요.'; return; }
  if (!('onafterprint' in window)) setTimeout(() => { if (!media?.matches) done(); }, 4000);
};
// 글꼴을 기다려야 하면 savePlan이 성공 여부를 Promise로 돌려줍니다. 결과가 나온 뒤에 안내합니다.
// 빠르게 두 번 누른 두 번째(detail 2)는 버려 같은 파일이 두 번 받아지지 않게 합니다.
let saving = false;
$('#day-save').onclick = async e => {
  if (!plan || printActive || saving || e?.detail > 1) return;
  const current = plan;
  let ok = true;
  saving = true;
  try {
    const result = savePlan(current);
    if (typeof result?.then === 'function') {
      status.textContent = '이미지를 만들고 있습니다.';
      ok = (await result) !== false;
    }
  } catch { ok = false; }
  saving = false;
  if (plan !== current || printActive) return;
  status.textContent = ok ? '이미지 저장이 시작되지 않으면 인쇄를 선택하세요.' : '이미지를 만들지 못했습니다. 인쇄를 선택하세요.';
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

// 파일을 연 기기의 시각을 그대로 쓰는 일정입니다. 날짜는 링크나 연습 기록에 남기지 않습니다.
const date = $('#practice-date'), panel = $('#calendar-panel'), toggle = $('#day-calendar');
function calendarDate() {
  const first = plan.start > nowClock() ? today() : addDays(today(), 1);
  if (!date.dataset.chosen) date.value = first;
  date.min = first;
}
toggle.onclick = () => {
  panel.hidden = !panel.hidden;
  toggle.setAttribute('aria-expanded', String(!panel.hidden));
  if (!panel.hidden) { calendarDate(); date.focus({ preventScroll: true }); }
};
date.oninput = () => { date.dataset.chosen = '1'; status.textContent = ''; };
panel.onsubmit = e => {
  e.preventDefault();
  if (!plan || printActive) return;
  // 열어 둔 사이에 시작 시각이 지났으면 날짜를 확인받고, 지난 일정은 만들지 않습니다.
  const chosen = date.value;
  calendarDate();
  if (date.value !== chosen || !date.reportValidity()) {
    status.textContent = '시작 시각이 지났습니다. 연습 날짜를 다시 확인하세요.';
    return;
  }
  const { scope, label, start, minutes } = plan;
  const at = chosen.replaceAll('-', '') + 'T' + start.replace(':', '') + '00';
  const link = 'https://suneungsiljeon.vercel.app/?' + new URLSearchParams({ practice: scope, start }) + '#setup';
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  // RFC 5545. 설명의 링크는 공백으로 이어 한 줄을 75바이트 안에 둡니다.
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SuneungSiljeon//Practice//KO',
    'BEGIN:VEVENT', 'UID:' + at + '-' + scope + '@suneungsiljeon.vercel.app', 'DTSTAMP:' + stamp,
    'DTSTART:' + at, 'DURATION:PT' + minutes + 'M', 'SUMMARY:수능실전 ' + label + ' 모의고사',
    'DESCRIPTION:시험 설정 열기\\n', ' ' + link, 'URL:' + link, 'CLASS:PRIVATE',
    'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    a.download = '수능실전-' + chosen + '-' + label + '.ics';
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    a.click();
    status.textContent = '내려받은 .ics 파일을 캘린더에서 여세요. 일정에 시험 설정 링크가 들어 있습니다.';
  } catch { status.textContent = '일정 파일을 만들지 못했습니다. 시간표 링크를 복사해 보세요.'; }
};
const actions = [copy, $('#day-save'), $('#day-print'), toggle, date, panel.querySelector('button')];

render();
$('.settings').removeAttribute('inert');
$('.plan-edit')?.removeAttribute('hidden');
publicPage();
