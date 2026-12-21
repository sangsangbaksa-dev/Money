// 마킹 연습 (답 옮겨 적기): 시험지에 표시한 답을 OMR로 옮기는 속도·정확도 연습
import { onNavigate } from '../core/router.js';
import { store } from '../core/store.js';
import { head, icon, toast } from '../core/ui.js';
import { $, $$, app, CIRCLED, esc, today } from '../core/util.js';
import { isObj, num } from '../domain/model.js';

// 시험 끝 5분, 시험지에 표시한 답을 OMR로 옮기는 연습. 위 "시험지 답"을 보고 아래 답안지에 마킹해요.
// 기록: store 'drill' = { best: { [문항 수]: 초 }, log: [{ d, n, sec, miss }] } (최근 30개)
let drillT = null;
const drillData = () => { const x = store.get('drill', {}); return { best: isObj(x?.best) ? x.best : {}, log: Array.isArray(x?.log) ? x.log.filter(isObj).slice(-30) : [] }; };
const sec1 = s => `${(Math.round(s * 10) / 10).toFixed(1)}초`;
let drillKey = null;
const stopDrill = () => { clearInterval(drillT); drillT = null; if (drillKey) document.removeEventListener('keydown', drillKey); drillKey = null; };
export function drill(arg) {
  stopDrill();
  const D = drillData(), sizes = [[20, '20문항', '탐구·한국사 한 과목'], [30, '30문항', '수학·내신 한 과목'], [45, '45문항', '국어·영어 한 과목']];
  const last = D.log[D.log.length - 1];
  app.innerHTML = head('마킹 연습') + `
  <div class="card drillintro">
    <p class="dlead">시험 끝나기 5분 전, 답 옮기다 손이 떨린 적 있다면.</p>
    <p class="muted">위에 뜨는 <b>시험지 답</b>을 아래 OMR에 그대로 옮깁니다. 다 칠하면 걸린 시간과 실수를 바로 알려 드립니다. 한 문항에 2초 안쪽이면 실전에서 충분합니다.</p>
    <div class="dsizes">${sizes.map(([n, t, s]) => `<button class="dsz" data-dn="${n}"><b>${t}</b><span>${s}</span><em>${num(D.best[n]) > 0 ? `최고 ${sec1(num(D.best[n]))}` : '첫 기록 남기기'}</em></button>`).join('')}</div>
    ${last ? `<p class="dlast">지난 기록 · ${esc(last.n)}문항 ${sec1(num(last.sec))}${last.miss ? ` · 실수 ${esc(last.miss)}개` : ' · 실수 없음'}</p>` : ''}
    ${(r => r.length >= 2 ? `<p class="dlast">최근 ${r.length}번(${esc(last.n)}문항) 평균 ${sec1(r.reduce((a, x) => a + num(x.sec), 0) / r.length)} · 문항당 ${(r.reduce((a, x) => a + num(x.sec), 0) / r.length / num(last.n)).toFixed(2)}초</p>` : '')(last && num(last.n) > 0 ? D.log.filter(x => x.n === last.n).slice(-5) : [])}
  </div>`;
  $$('[data-dn]').forEach(b => b.onclick = () => drillRun(+b.dataset.dn));
}
// o = 틀린 것만 다시 할 때 { key, nums }: 그 문항의 정답과 원래 번호. 이때는 기록을 남기지 않아요.
function drillRun(n, o = {}) {
  stopDrill();
  const key = o.key || Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 5)), marks = {}, nums = o.nums || key.map((_, i) => i + 1), retry = !!o.key;
  let t0 = 0, done = false;
  const perCol = n <= 20 ? 10 : 15, cols = Math.ceil(n / perCol);
  const keyRows = retry ? key.map((v, i) => `<span><i>${nums[i]}</i>${CIRCLED[v]}</span>`).join('') : Array.from({ length: Math.ceil(n / 5) }, (_, i) => `<span><i>${i * 5 + 1}</i>${key.slice(i * 5, i * 5 + 5).map(v => CIRCLED[v]).join('')}</span>`).join('');
  const row = q => `<div class="r ${q % 5 === 0 ? 'five' : ''}"><span class="n">${nums[q - 1]}</span>${[1, 2, 3, 4, 5].map(v => `<button type="button" class="b" data-q="${q}" data-v="${v}" aria-label="${nums[q - 1]}번 ${CIRCLED[v]}">${v}</button>`).join('')}</div>`;
  const col = c => `<div class="col"><div class="colh"><span>문번</span><span>답 란</span></div>${Array.from({ length: Math.min(perCol, n - c * perCol) }, (_, j) => row(c * perCol + j + 1)).join('')}</div>`;
  app.innerHTML = head('마킹 연습', 'drill', `<span class="dclock" id="dclock">0.0초</span>`) + `
  <div class="dkey"><small>시험지 답</small><div>${keyRows}</div></div>
  <div class="omr drillomr"><div class="omrtitle">${retry ? '틀린 것만 다시' : '답안 옮겨 적기'} <em>${n}문항</em></div>
    <div class="cols">${Array.from({ length: cols }, (_, c) => col(c)).join('')}</div>
    <p class="omrfoot">첫 칸을 칠하면 시간 측정 시작 · 다 칠하면 자동 종료 · 잘못 칠한 줄은 다른 칸을 눌러 수정</p></div>
  <div class="drillctl"><button class="btn ghost" id="dquit">그만하기</button></div>`;
  const clock = $('#dclock');
  $('#dquit').onclick = () => drill();
  // 숫자 키 1~5: 아직 안 칠한 가장 앞 문항에 마킹
  drillKey = e => {
    if (done || e.ctrlKey || e.metaKey || e.altKey || !/^[1-5]$/.test(e.key)) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
    const q = Array.from({ length: n }, (_, i) => i + 1).find(i => !marks[i]);
    const b = q && document.querySelector(`.drillomr .b[data-q="${q}"][data-v="${e.key}"]`);
    if (b) { e.preventDefault(); b.click(); }
  };
  document.addEventListener('keydown', drillKey);
  $('.drillomr').addEventListener('click', e => {
    const b = e.target.closest('.b'); if (!b || done) return;
    if (!t0) {
      t0 = performance.now();
      drillT = setInterval(() => { if (!clock.isConnected) return stopDrill(); clock.textContent = sec1((performance.now() - t0) / 1000); }, 100);
    }
    const q = +b.dataset.q, v = +b.dataset.v, off = marks[q] === v;
    $$(`.drillomr .b[data-q="${q}"]`).forEach(x => x.classList.toggle('on', !off && x === b));
    if (off) delete marks[q]; else marks[q] = v;
    if (Object.keys(marks).length === n) { done = true; stopDrill(); drillDone(n, key, marks, (performance.now() - t0) / 1000, nums, retry); }
  });
}
function drillDone(n, key, marks, sec, nums, retry) {
  const miss = key.map((k, i) => (marks[i + 1] === k ? 0 : i + 1)).filter(Boolean), D = drillData();
  const prev = retry ? 0 : num(D.best[n]), best = !retry && !miss.length && (!prev || sec < prev);
  if (!retry) {
    if (best) D.best[n] = Math.round(sec * 10) / 10;
    D.log.push({ d: today(), n, sec: Math.round(sec * 10) / 10, miss: miss.length });
    store.set('drill', { best: D.best, log: D.log.slice(-30) });
  }
  const per = sec / n, verdict = miss.length ? '속도보다 정확도가 먼저입니다. 다섯 문항씩 끊어 확인하면서 옮겨 보세요.'
    : per <= 1.2 ? '매우 빠릅니다. 이 속도면 실전에서 마킹 시간은 걱정하지 않아도 됩니다.' : per <= 2 ? '실전에 충분한 속도입니다.' : '조금만 더 빨라지면 충분합니다. 다섯 문항씩 눈에 담고 한 번에 옮겨 보세요.';
  app.innerHTML = head('마킹 연습 결과', 'drill') + `
  <div class="card drillres">
    <p class="muted">${retry ? `틀린 ${n}문항만 다시 풀기 (기록에는 남지 않음)` : `${n}문항 옮겨 적기`}</p>
    <strong class="dbig">${sec1(sec)}</strong>
    <p class="dper">한 문항에 ${per.toFixed(2)}초 · ${miss.length ? `<span class="dbad">실수 ${miss.length}개</span>` : '<span class="dgood">실수 없음</span>'}${best ? ' · <span class="dgood">최고 기록</span>' : prev ? ` · 최고 ${sec1(prev)}` : ''}</p>
    ${miss.length ? `<p class="dmiss">${miss.map(q => `<span>${nums[q - 1]}번 <s>${marks[q] ? CIRCLED[marks[q]] : '-'}</s> → ${CIRCLED[key[q - 1]]}</span>`).join('')}</p>` : ''}
    <p class="dfull" id="dfull">이 속도면 45문항 마킹에 약 ${(t => `${t >= 60 ? `${Math.floor(t / 60)}분 ` : ''}${t % 60}초`)(Math.round(per * 45))}가 걸립니다.</p>
    <p class="dverdict">${verdict}</p>
    <div class="drillctl">${miss.length ? '<button class="btn" id="dwrong">틀린 것만 다시</button>' : ''}<button class="btn ${miss.length ? 'ghost' : ''}" id="dagain">${retry ? '같은 문항 한 번 더' : '한 번 더'}</button><button class="btn ghost" data-go="drill">문항 수 바꾸기</button></div>
  </div>`;
  $('#dagain').onclick = () => retry ? drillRun(n, { key, nums }) : drillRun(n);
  if (miss.length) $('#dwrong').onclick = () => drillRun(miss.length, { key: miss.map(q => key[q - 1]), nums: miss.map(q => nums[q - 1]) });
}
onNavigate(v => { if (v !== 'drill') stopDrill(); });
