// 학원 소개의 채점 시간 계산과 "우리 학원에 맞나요". 넣은 숫자와 고른 답을 저장하거나 보내지 않습니다.
import { publicPage } from './public-page.js';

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

// 재 본 시간(한 장, 초)이 있을 때만 손으로 채점하는 시간과 비교합니다. 비어 있으면 null입니다.
export function checkTime(input, hand) {
  const raw = String(input.check ?? '').trim(), sec = Number(raw);
  const prep = Number(input.prep ?? 0);
  if (!Number.isFinite(prep) || prep < 0 || prep > 1440) return { bad: 'prep' };
  if (!raw) return null;
  if (!Number.isFinite(sec) || sec < 1 || sec > 3600) return { bad: 'check' };
  // 준비 시간은 학생 수와 무관하게 시험마다 한 번만 더합니다.
  const total = (input.students * sec / 60 + prep) * input.exams;
  const gap = Math.round((hand - total) * 1e6) / 1e6;
  const label = prep ? '준비와 촬영·검수에 드는 시간은' : '찍고 확인하는 시간은';
  const comparison = gap === 0 ? '손으로 채점할 때와 같습니다.' : Math.abs(gap) < 1 ? '손채점과의 차이는 한 달 1분 미만입니다.'
    : `손으로 채점할 때보다 ${duration(Math.abs(gap))} ${gap > 0 ? '적습니다' : '많습니다'}.`;
  return { total, text: `${label} 한 달 ${duration(total)}입니다. ${comparison}` };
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

function compareNote(v, hand, photo) {
  const prep = +v.prep ? `시험당 ${+v.prep}분` : '제외';
  return [
    '수능실전 학원용 · 한 달 채점 시간 예상',
    `${+v.students}명 × 월 ${+v.exams}회 · 손채점 한 장 ${+v.minutes}분`,
    `촬영·검수 한 장 ${+v.check}초 · 추가 준비 ${prep}`,
    `손채점은 ${hand.text}입니다. ${photo.text}`,
    '점수 정리와 상담 시간은 제외했습니다.',
    '전용 객관식 답안지 3장으로 체험하기',
    'https://suneungsiljeon.vercel.app/?demo=scan#acdemo'
  ].join('\n');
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

const HELP = { students: '학생 수는 1부터 5000까지 정수로 넣어 주세요.', exams: '시험 횟수는 1부터 100까지 정수로 넣어 주세요.', minutes: '채점 시간은 0.1부터 120까지 분으로 넣어 주세요.', check: '찍고 확인하는 시간은 1부터 3600까지 초로 넣어 주세요.', prep: '시험당 추가 준비 시간은 0부터 1440까지 분으로 넣어 주세요.' };

export function wireGradeTime(form) {
  const out = form.querySelector('[data-out]'), sum = form.querySelector('[data-sum]'), err = form.querySelector('[data-err]');
  const diff = form.querySelector('[data-diff]');
  const show = () => {
    const boxes = [...form.querySelectorAll('input')], v = Object.fromEntries(boxes.map(b => [b.name, b.validity?.badInput ? NaN : b.value])), r = gradeTime(v), c = r.bad ? null : checkTime(v, r.total);
    for (const b of boxes) {
      const why = b.name === r.bad ? err : b.name === c?.bad ? diff : null;
      if (why) { b.setAttribute('aria-invalid', 'true'); b.setAttribute('aria-describedby', why.id); }
      else { b.removeAttribute('aria-invalid'); b.removeAttribute('aria-describedby'); }
    }
    err.hidden = !r.bad; err.textContent = r.bad ? HELP[r.bad] : '';
    out.textContent = r.bad ? '' : r.text; sum.textContent = r.bad ? '' : r.sum;
    if (diff) {
      const max = !c && !r.bad ? fasterCheck(v) : null;
      diff.textContent = c ? c.text || HELP[c.bad] : r.bad ? '' : max
        ? `한 장 촬영·검수를 ${max.toLocaleString('ko-KR')}초 이내에 마치면 손채점보다 빠릅니다. 걸린 시간을 초로 넣어 비교해 보세요.`
        : '준비 시간을 포함하면 한 장을 1초에 찍고 확인해도 손채점보다 빠르지 않습니다.';
    }
    noteCopy(form.querySelector('[data-compare]'), c && !c.bad ? compareNote(v, r, c) : '');
  };
  form.addEventListener('input', show);
  form.addEventListener('submit', e => e.preventDefault());
  show(); // 뒤로 가기로 돌아와 칸에 숫자가 남아 있을 때
}

// "우리 학원에 맞나요": '아니요'를 고른 질문마다 지금 맞지 않는 까닭을 적습니다.
const FIT = {
  mc: '단답형과 서술형은 손으로 채점해야 하고, 그 점수를 더하는 기능도 없습니다.',
  twice: '시험이 드물면 정답을 넣고 답안지를 인쇄하는 시간이 손으로 채점하는 시간보다 길 수 있습니다.',
  printer: '시험마다 학생 수만큼 인쇄해야 해서 프린터가 없으면 쓰기 어렵습니다.',
};
// v: { mc, twice, printer } 값은 'y', 'n' 또는 빈 값
export function fitAnswer(v) {
  const keys = Object.keys(FIT), no = keys.filter(k => v[k] === 'n');
  if (no.length) return { show: 'no', text: `지금은 맞지 않습니다. ${no.map(k => FIT[k]).join(' ')}` };
  return { show: keys.every(k => v[k] === 'y') ? 'yes' : 'ask' };
}

export function wireFit(form, out) {
  const show = () => {
    const picked = [...form.querySelectorAll('input')].filter(i => i.checked), r = fitAnswer(Object.fromEntries(picked.map(i => [i.name, i.value])));
    for (const s of out.querySelectorAll('[data-fit]')) { s.hidden = s.dataset.fit !== r.show; if (s.dataset.fit === 'no') s.textContent = r.text || ''; }
  };
  form.addEventListener('change', show);
  form.addEventListener('submit', e => e.preventDefault());
  show(); // 뒤로 가기로 돌아와 고른 답이 남아 있을 때
}

if (typeof document !== 'undefined') {
  const fit = document.getElementById('fit-form'), form = document.getElementById('grade-time');
  if (fit) wireFit(fit, document.getElementById('fit-out'));
  if (form) { wireGradeTime(form); publicPage(); } // publicPage: 학원 소개를 열어 두어도 앱이 새 버전으로 바뀔 수 있게 답합니다
}
