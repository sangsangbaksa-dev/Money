// 학원 소개의 채점 시간 계산. 원장이 넣은 숫자만 곱하고, 저장하거나 보내지 않습니다.
import { publicPage } from './public-page.js';

const LIMIT = { students: [1, 5000], exams: [1, 100], minutes: [0.1, 120] };

export const hours = total => {
  const h = Math.floor(total / 60), m = total % 60;
  return h ? `${h.toLocaleString('ko-KR')}시간${m ? ` ${m}분` : ''}` : `${m}분`;
};

// 잘못된 칸이 있으면 그 칸 이름을, 아니면 식과 결과를 돌려줍니다.
export function gradeTime(input) {
  const v = {};
  for (const [k, [lo, hi]] of Object.entries(LIMIT)) {
    const raw = String(input[k] ?? '').trim(), n = Number(raw);
    if (!raw || !Number.isFinite(n) || n < lo || n > hi || (k !== 'minutes' && !Number.isInteger(n))) return { bad: k };
    v[k] = n;
  }
  const total = Math.max(1, Math.round(v.students * v.exams * v.minutes));
  return { total, sum: `${v.students}명 × ${v.exams}회 × ${v.minutes}분 = ${total.toLocaleString('ko-KR')}분`, text: `한 달 ${hours(total)}` };
}

const HELP = { students: '학생 수는 1부터 5000까지 정수로 넣어 주세요.', exams: '시험 횟수는 1부터 100까지 정수로 넣어 주세요.', minutes: '채점 시간은 0.1부터 120까지 분으로 넣어 주세요.' };

export function wireGradeTime(form) {
  const out = form.querySelector('[data-out]'), sum = form.querySelector('[data-sum]'), err = form.querySelector('[data-err]');
  const show = () => {
    const boxes = [...form.querySelectorAll('input')], r = gradeTime(Object.fromEntries(boxes.map(b => [b.name, b.value])));
    for (const b of boxes) {
      if (b.name === r.bad) { b.setAttribute('aria-invalid', 'true'); b.setAttribute('aria-describedby', err.id); }
      else { b.removeAttribute('aria-invalid'); b.removeAttribute('aria-describedby'); }
    }
    err.hidden = !r.bad; err.textContent = r.bad ? HELP[r.bad] : '';
    out.textContent = r.bad ? '' : r.text; sum.textContent = r.bad ? '' : r.sum;
  };
  form.addEventListener('input', show);
  form.addEventListener('submit', e => e.preventDefault());
  show(); // 뒤로 가기로 돌아와 칸에 숫자가 남아 있을 때
}

if (typeof document !== 'undefined') {
  const form = document.getElementById('grade-time');
  if (form) { wireGradeTime(form); publicPage(); } // publicPage: 학원 소개를 열어 두어도 앱이 새 버전으로 바뀔 수 있게 답합니다
}
