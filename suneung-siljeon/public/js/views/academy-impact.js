// 정답·배점 수정 시 예상되는 변화를 반 전체 숫자로만 보여 줍니다.
import { keyCheck, keyText, looksShortAnswer } from '../domain/academy-key.js';
import { mendExam, parsePoints } from '../domain/academy.js';
import { changesFor, previewGrades, validScale } from '../domain/academy-impact.js';

export const impactHtml = `<section id="ac-impact" aria-label="다시 채점할 답안" hidden>
  <button type="button" class="btn">점수 변화 미리 보기</button>
  <p role="status" class="small"></p><div data-report></div>
</section>`;

const scale = x => [x.n, x.choices, ...x.answers, ...x.points].map(Number).join('/');
// 제목·유형만 바뀐 경우에도 다른 선생님의 편집을 무심코 덮지 않도록 대조합니다.
export function sameExam(x,y) {
  const fresh = mendExam(y);
  return !!x?.id && fresh?.id === x.id && ['org_id','class_id','title','subject','exam_date','n','choices',
    'answers','points','tags'].every(k => JSON.stringify(x[k]) === JSON.stringify(fresh[k]));
}
const digit = x => x == null ? '—' : +x ? String(+x) : '빈칸';
const delta = (a,b) => a === b ? a : a + ' → ' + b;

function proposal(f) {
  const n = +f.n.value, choices = +f.k.value;
  if (!Number.isInteger(n) || n < 1 || n > 100 || ![4,5].includes(choices)) return;
  const text = f.a.value, key = keyCheck(text,n,choices);
  if (key.extra || key.missing || key.over.length || key.blank.length || looksShortAnswer(keyText(text),n)) return;
  const p = parsePoints(f.p.value,n);
  if (!p.ok) return;
  const x = { n, choices, answers:key.a, points:p.points };
  if (validScale(x)) return x;
}

function draw(host, status, result) {
  const { total, next, changes, count, up, down, wrongOnly, short } = result;
  status.textContent = count
    ? (up + down ? `${count}명 중 ${up + down}명의 원점수가 바뀝니다.` : `${count}명 모두 원점수는 그대로입니다.`)
    : '아직 제출된 답안이 없습니다.';
  // 표에는 검증한 숫자와 고정 문구만 넣습니다. 학생 명단과 답안은 표시하지 않습니다.
  const rows = changes.map(q => {
    const key = delta(digit(q.oldKey), digit(q.key));
    const points = delta(q.oldPoints == null ? '—' : +q.oldPoints, q.points == null ? '—' : +q.points);
    const hits = delta(q.oldKey == null ? '—' : q.from, q.key == null ? '—' : q.to);
    return `<tr><th scope="row">${q.n}번</th><td>${key}</td><td>${points}</td><td>${hits}</td></tr>`;
  });
  host.innerHTML = `<p class="small muted">${count ? `상승 ${up}명 · 하락 ${down}명 · ` : ''}만점 ${delta(total,next)}점${total !== next ? ' · 만점이 달라져 원점수만 비교합니다.' : ''}</p>
    ${wrongOnly ? `<p class="small">점수는 같고 틀린 번호만 바뀌는 학생이 ${wrongOnly}명 있습니다.</p>` : ''}
    ${short ? `<p class="small danger">${short}명은 답안이 짧아 남은 문항을 빈칸으로 채점합니다.</p>` : ''}
    <details${rows.length <= 5 ? ' open' : ''}>
      <summary>변경 문항 ${rows.length}개</summary>
      <table class="actable"><thead><tr><th>번호</th><th>정답</th><th>배점</th><th>맞힌 인원</th></tr></thead>
        <tbody>${rows.join('')}</tbody></table>
    </details>
    <p class="muted small">아직 저장하지 않았습니다. 저장할 때까지 받은 답안으로 다시 채점합니다.</p>`;
}

export function wireImpact(form, exam, io, active) {
  const box = form.querySelector('#ac-impact'), f = form.elements;
  const button = box.querySelector('button'), status = box.querySelector('[role=status]');
  const report = box.querySelector('[data-report]');
  let seq = 0;
  function refresh() {
    seq++;
    const before = exam(), next = proposal(f);
    report.replaceChildren();
    status.textContent = '';
    button.disabled = false;
    box.hidden = !validScale(before) || !next || !changesFor(before,next).length;
  }
  form.addEventListener('input', refresh);
  form.addEventListener('change', refresh);
  form.addEventListener('submit', refresh);
  button.onclick = async () => {
    const before = exam(), next = proposal(f);
    if (button.disabled || !active()) return;
    if (!next || box.hidden) return refresh();
    const ticket = ++seq;
    const current = () => ticket === seq && form.isConnected && active();
    report.replaceChildren();
    status.textContent = '제출한 답안을 확인하고 있습니다.';
    button.disabled = true;
    try {
      const [fresh, responses] = await Promise.all([io.exam(before.id),io.results(before.id)]);
      if (!current()) return;
      const now = proposal(f);
      if (!now || scale(next) !== scale(now)) return refresh();
      if (!sameExam(before,fresh)) {
        status.textContent = '다른 곳에서 채점 기준이 바뀌었습니다. 시험을 다시 열어 확인하세요.';
        return;
      }
      draw(report, status, previewGrades(before, next, responses));
    } catch {
      if (current()) status.textContent = '예상 점수를 계산하지 못했습니다. 연결 상태와 제출한 답안을 확인하세요.';
    } finally {
      if (ticket === seq && form.isConnected) {
        button.disabled = false;
        if (!active()) refresh();
      }
    }
  };
  return refresh;
}
