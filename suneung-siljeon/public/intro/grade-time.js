// 학원 소개의 채점 시간 계산과 "우리 학원에 맞나요". 넣은 숫자와 고른 답을 저장하거나 보내지 않습니다.
import { publicPage } from './public-page.js';
import { openPrint } from './print-help.js';

const LIMIT = { students: [1, 5000], exams: [1, 100], minutes: [0.1, 120] };

export const hours = total => {
  const h = Math.floor(total / 60), m = total % 60;
  return h ? `${h.toLocaleString('ko-KR')}시간${m ? ` ${m}분` : ''}` : `${m}분`;
};

// 월 합계끼리 뺀 뒤 표시할 때만 반올림합니다.
const duration = minutes => minutes < 1 ? '1분 미만' : hours(Math.round(minutes));

// 잘못된 칸이 있으면 그 칸 이름을, 아니면 식과 결과를 돌려줍니다.
export function gradeTime(input) {
  const v = {};
  for (const [k, [lo, hi]] of Object.entries(LIMIT)) {
    const raw = String(input[k] ?? '').trim(), n = Number(raw);
    if (!raw || !Number.isFinite(n) || n < lo || n > hi || (k !== 'minutes' && !Number.isInteger(n))) return { bad: k };
    v[k] = n;
  }
  const total = v.students * v.exams * v.minutes;
  const result = total < 1 ? '< 1분' : `${Number.isInteger(total) ? '=' : '≈'} ${Math.round(total).toLocaleString('ko-KR')}분`;
  return { total, sum: `${v.students}명 × ${v.exams}회 × ${v.minutes}분 ${result}`, text: `한 달 ${duration(total)}` };
}

// 재 본 시간(한 장, 초)이 있을 때만 직접 채점하는 시간과 비교합니다. 비어 있으면 null입니다.
export function checkTime(input, hand) {
  const raw = String(input.check ?? '').trim(), sec = Number(raw);
  const prep = Number(input.prep ?? 0);
  if (!Number.isFinite(prep) || prep < 0 || prep > 1440) return { bad: 'prep' };
  if (!raw) return null;
  if (!Number.isFinite(sec) || sec < 1 || sec > 3600) return { bad: 'check' };
  // 준비 시간은 학생 수와 무관하게 시험마다 한 번만 더합니다.
  const total = (input.students * sec / 60 + prep) * input.exams;
  const label = prep ? '준비와 촬영·검수에 드는 시간은' : '찍고 확인하는 시간은';
  return { total, text: `${label} 한 달 ${duration(total)}입니다. ${difference(hand, total)}` };
}

function difference(hand, total) {
  const gap = Math.round((hand - total) * 1e6) / 1e6;
  if (!gap) return '직접 채점할 때와 같습니다.';
  if (Math.abs(gap) < 1) return `직접 채점과의 차이는 한 달 1분 미만입니다. 사진 채점이 조금 더 ${gap > 0 ? '빠릅니다' : '느립니다'}.`;
  return `직접 채점할 때보다 ${duration(Math.abs(gap))} ${gap > 0 ? '덜 걸립니다' : '더 걸립니다'}.`;
}

// 1초 단위로 입력할 때 더 빨라지는 마지막 값입니다. 같은 시간이면 제외합니다.
export function fasterCheck({ students, exams, minutes, prep = 0 }) {
  const limit = (+minutes - prep / students) * 60;
  const whole = Math.min(Math.floor(limit), 3600);
  if (whole < 1) return 0;
  // 월 합계의 비교와 같은 반올림을 적용합니다. 경계에서 같은 시간이라고 나오는 값을 피합니다.
  const hand = students * exams * minutes;
  return Math.round((hand - (students * whole / 60 + +prep) * exams) * 1e6) > 0 ? whole : whole - 1;
}

// 세 장을 직접 잰 경우 합계를 그대로 나누고, 표시할 때만 한 장 평균을 반올림합니다.
function renderReview(form, v, hand, photo) {
  const review = form.querySelector('[data-review]');
  if (!review) return;
  const ready = !!photo && !photo.bad;
  review.classList.toggle('ready', ready);
  for (const key of ['summary', 'limits', 'share']) form.querySelector(`[data-${key}]`).hidden = !ready;
  const box = form.querySelector('[data-compare]');
  if (!ready) return noteCopy(box, '');
  const average = Number(Number(v.check).toFixed(1));
  const measure = v.basis === 'sample'
    ? `세 장 실측 ${+v.seconds}초 · 한 장 평균 ${average === v.check ? '' : '약 '}${average}초`
    : `촬영·검수 예상 한 장 ${+v.check}초`;
  const prep = v.prep === '' ? '미입력으로 제외' : `시험당 ${+v.prep}분`;
  const plan = `${+v.students}명 × 월 ${+v.exams}회 · 직접 채점 한 장 ${+v.minutes}분`;
  const method = `${measure} · 추가 준비 ${prep}`;
  for (const [key, text] of Object.entries({ plan, method, hand: duration(hand.total), photo: duration(photo.total) }))
    review.querySelector(`[data-${key}]`).textContent = text;
  noteCopy(box, [
    review.querySelector('h3').textContent, plan, method,
    `한 달 예상 · 직접 채점 ${duration(hand.total)} · 사진 채점 ${duration(photo.total)}`,
    difference(hand.total, photo.total),
    ...[...review.querySelectorAll('[data-limits] p')].map(el => el.textContent)
  ].join('\n'));
}

function wirePrint(form) {
  const button = form.querySelector('[data-print]');
  if (!button) return;
  const doc = form.ownerDocument, win = doc.defaultView;
  const help = form.querySelector('[data-print-help]');
  const onlyReview = () => doc.body.classList.add('review-only');
  const done = () => doc.body.classList.remove('review-only');
  win.addEventListener('afterprint', done);
  form.addEventListener('input', () => { done(); help.hidden = true; });
  button.onclick = () => {
    if (button.parentElement.hidden) return;
    win.addEventListener('beforeprint', onlyReview, { once: true });
    openPrint(help);
    win.setTimeout(() => win.removeEventListener('beforeprint', onlyReview), 1600);
  };
}

// 탭을 옮겨 직접 채점하는 동안에도 경과 시간은 시작 시각을 기준으로 합니다.
function wireClock(form, show, checkUpdate) {
  const button = form.querySelector('[data-clock]');
  if (!button) return () => false;
  const basis = form.querySelector('[data-basis]'), field = form.elements.seconds;
  const demo = form.querySelector('.try');
  const clock = form.querySelector('[data-elapsed]'), cancel = form.querySelector('[data-cancel]');
  let start = null, timer;
  const elapsed = () => Math.max(0, Date.now() - start) / 1000;
  const paint = () => {
    const sec = Math.floor(elapsed());
    clock.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  };
  const finish = keep => {
    if (keep) field.value = String(Number(elapsed().toFixed(1)));
    clearInterval(timer);
    start = null;
    basis.disabled = field.readOnly = demo.hidden = false;
    clock.hidden = cancel.hidden = true;
    button.textContent = '측정 시작';
    button.focus();
    show();
    checkUpdate?.();
  };
  button.onclick = () => {
    if (start !== null) return finish(true);
    start = Date.now();
    basis.disabled = field.readOnly = demo.hidden = true;
    clock.hidden = cancel.hidden = false;
    button.textContent = '측정 마치기';
    paint();
    timer = setInterval(paint, 1000);
    show();
  };
  cancel.onclick = () => finish(false);
  return () => start !== null;
}

function noteCopy(box, text) {
  if (!box) return;
  const button = box.querySelector('button'), status = box.querySelector('span'), field = box.querySelector('textarea');
  box.hidden = !text;
  status.textContent = field.value = '';
  field.hidden = true;
  if (!text) { button.onclick = null; return; }
  button.onclick = async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      if (button.onclick !== copy) return;
      field.hidden = true;
      status.textContent = '복사했습니다.';
    } catch {
      if (button.onclick !== copy) return;
      field.value = text;
      field.hidden = false;
      status.textContent = '아래 글을 선택해 복사하세요.';
      field.focus(); field.select(); field.scrollTop = 0;
    }
  };
}

const HELP = { students: '학생 수는 1부터 5000까지 정수로 넣어 주세요.', exams: '시험 횟수는 1부터 100까지 정수로 넣어 주세요.', minutes: '채점 시간은 0.1부터 120까지 분으로 넣어 주세요.', seconds: '세 장 합계는 3부터 10800까지 초로 넣어 주세요.', check: '찍고 확인하는 시간은 1부터 3600까지 초로 넣어 주세요.', prep: '시험당 추가 준비 시간은 0부터 1440까지 분으로 넣어 주세요.' };

export function wireGradeTime(form, checkUpdate) {
  const out = form.querySelector('[data-out]'), sum = form.querySelector('[data-sum]'), err = form.querySelector('[data-err]');
  const diff = form.querySelector('[data-diff]');
  const show = () => {
    const boxes = [...form.querySelectorAll('input')];
    const v = Object.fromEntries(boxes.filter(b => b.type !== 'radio' || b.checked)
      .map(b => [b.name, b.validity?.badInput ? NaN : b.value]));
    const sample = v.basis === 'sample';
    if (sample) v.check = v.seconds === '' ? '' : v.seconds / 3;
    for (const key of ['measure', 'sample', 'estimate']) {
      const node = form.querySelector(`[data-${key}]`);
      if (node) node.hidden = key === 'estimate' ? sample : !sample;
    }
    const r = gradeTime(v), c = r.bad || running() ? null : checkTime(v, r.total);
    const bad = sample && c?.bad === 'check' ? 'seconds' : c?.bad;
    for (const b of boxes) {
      const why = b.name === r.bad ? err : b.name === bad ? diff : null;
      if (why) { b.setAttribute('aria-invalid', 'true'); b.setAttribute('aria-describedby', why.id); }
      else { b.removeAttribute('aria-invalid'); b.removeAttribute('aria-describedby'); }
    }
    err.hidden = !r.bad; err.textContent = r.bad ? HELP[r.bad] : '';
    out.textContent = r.bad ? '' : r.text; sum.textContent = r.bad ? '' : r.sum;
    if (diff) {
      const max = !c && !r.bad ? fasterCheck(v) : null;
      diff.textContent = running() ? '측정을 마치면 세 장의 평균으로 비교합니다.'
        : bad ? HELP[bad] : c ? difference(r.total, c.total) : r.bad ? ''
        : sample ? '세 장을 찍고 확인하는 데 걸린 총 시간을 초로 넣어 주세요.'
        : max ? `한 장 촬영·검수를 ${max.toLocaleString('ko-KR')}초 이내에 마치면 직접 채점보다 빠릅니다. 걸린 시간을 초로 넣어 비교해 보세요.`
        : '준비 시간을 포함하면 한 장을 1초에 찍고 확인해도 직접 채점보다 빠르지 않습니다.';
    }
    renderReview(form, v, r, c);
  };
  const running = wireClock(form, show, checkUpdate);
  wirePrint(form);
  form.addEventListener('input', show);
  form.addEventListener('submit', e => e.preventDefault());
  form.ownerDocument?.defaultView.addEventListener('pageshow', show);
  show();
  return running;
}

// 시험 횟수는 필수 조건이 아닙니다. 준비까지 포함한 시간으로 판단합니다.
const FIT = {
  mc: '단답형과 서술형은 직접 채점해야 하고, 그 점수를 더하는 기능도 없습니다.',
  printer: '시험마다 학생 수만큼 인쇄해야 해서 프린터가 없으면 쓰기 어렵습니다.',
};
// v: { mc, twice, printer } 값은 'y', 'n' 또는 빈 값
export function fitAnswer(v) {
  const keys = Object.keys(FIT), no = keys.filter(k => v[k] === 'n');
  if (no.length) return { show: 'no', text: `지금은 맞지 않습니다. ${no.map(k => FIT[k]).join(' ')}` };
  if (!keys.every(k => v[k] === 'y') || !v.twice) return { show: 'ask' };
  return { show: v.twice === 'y' ? 'yes' : 'compare' };
}

export function wireFit(form, out) {
  const show = () => {
    const picked = [...form.querySelectorAll('input')].filter(i => i.checked), r = fitAnswer(Object.fromEntries(picked.map(i => [i.name, i.value])));
    for (const s of out.querySelectorAll('[data-fit]')) { s.hidden = s.dataset.fit !== r.show; if (s.dataset.fit === 'no') s.textContent = r.text || ''; }
  };
  const once = out.querySelector?.('[data-once]');
  if (once) once.onclick = () => {
    const exams = form.ownerDocument.getElementById('grade-time').elements.exams;
    exams.value = '1';
    exams.dispatchEvent(new Event('input', { bubbles: true }));
    exams.focus();
  };
  form.addEventListener('change', show);
  form.addEventListener('submit', e => e.preventDefault());
  form.ownerDocument?.defaultView.addEventListener('pageshow', show);
  show();
}

if (typeof document !== 'undefined') {
  const fit = document.getElementById('fit-form'), form = document.getElementById('grade-time');
  if (fit) wireFit(fit, document.getElementById('fit-out'));
  if (form) {
    let checkUpdate;
    const running = wireGradeTime(form, () => checkUpdate?.());
    checkUpdate = publicPage(running);
  }
}
