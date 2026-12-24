// 마킹 연습 (답 옮겨 적기): 시험지에 표시한 답을 OMR로 옮기는 속도·정확도 연습
import { onNavigate } from '../core/router.js';
import { store } from '../core/store.js';
import { head, icon, toast } from '../core/ui.js';
import { $, $$, app, CIRCLED, today } from '../core/util.js';
import { num, recs } from '../domain/model.js';
import { replayFor } from '../exam/score.js';
import { drillData, finishReplay, sizes } from './replay.js';

// 시험 끝 5분, 시험지에 표시한 답을 OMR로 옮기는 연습. 위 "시험지 답"을 보고 아래 답안지에 마킹해요.
// 기록: store 'drill' = { best: { [문항 수]: 초 }, log: [{ d, n, sec, miss }] } (최근 30개)
let drillT = null;
const sec1 = s => `${(Math.round(s * 10) / 10).toFixed(1)}초`;
let drillKey = null;
const stopDrill = () => { clearInterval(drillT); drillT = null; if (drillKey) document.removeEventListener('keydown', drillKey); drillKey = null; };
// 두 번 누른 클릭의 두 번째가 방금 바뀐 화면의 칸이나 버튼을 누르지 않게 합니다.
function settle() {
  const shown = performance.now();
  [...app.children].forEach(el => el.addEventListener('click', e => {
    if (e.detail > 1 && performance.now() - shown < 400) { e.preventDefault(); e.stopPropagation(); }
  }, true));
}
// 45문항 예상 시간: 1분 0초 대신 1분으로 씁니다.
const eta = t => { const m = Math.floor(t / 60), s = t % 60; return m && !s ? `${m}분이` : `${m ? `${m}분 ` : ''}${s}초가`; };
// 같은 화면 안에서 연습과 결과를 바꿔도 새 제목부터 읽습니다.
function focusTitle(description) {
  const title = $('.head h1', app);
  title.tabIndex = -1;
  if (description) title.setAttribute('aria-describedby', description);
  window.scrollTo(0, 0);
  title.focus({ preventScroll: true });
}
export function drill(arg) {
  stopDrill();
  if (arg?.replayId != null) {
    // 이동하는 사이에 사라지거나 바뀐 기록은 저장된 최신 내용으로 다시 확인해요.
    const r = recs().filter(x => x.id === arg.replayId), picks = r.length === 1 ? replayFor(r[0]) : [];
    if (picks.length) return drillRun(picks.length, { key: picks.map(p => p.v), nums: picks.map(p => p.q), replayId: arg.replayId });
    toast('다시 마킹할 문항을 찾을 수 없습니다. 시험 기록을 확인하세요.');
  } else if (sizes.some(([n]) => n === arg?.count)) return drillRun(arg.count);
  const D = drillData(), { last } = D;
  const recent = last ? D.log.filter(t => t.n === last.n && num(t.sec) > 0).slice(-5) : [];
  app.innerHTML = head('마킹 연습') + `
  <section class="drillintro">
    <div class="dprompt"><div><h2>답안 옮겨 적기</h2><p>시험지에 표시된 답을 OMR에 옮기세요. 첫 칸을 칠하면 시간 측정이 시작됩니다.</p></div>
      <div class="dexample" aria-hidden="true"><b>②</b>${icon('arrow')}<span><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i></span></div></div>
    ${last ? `<div class="dhistory"><b>지난 기록</b><span>${last.n}칸 · ${sec1(num(last.sec))} · ${last.miss ? `실수 ${last.miss}개` : '실수 없음'}</span>${recent.length > 1 ? `<small>같은 문항 수 최근 ${recent.length}회 평균 ${sec1(recent.reduce((a, x) => a + num(x.sec), 0) / recent.length)}</small>` : ''}</div>` : ''}
    <h2>연습할 문항 수</h2>
    <div class="dsizes">${sizes.map(([n, t, s]) => `<button class="dsz" data-dn="${n}"><strong>${n}<small>칸</small></strong><b>${t}</b><span>${s}</span><em>${num(D.best[n]) > 0 ? `최고 ${sec1(num(D.best[n]))}` : '연습 시작'} ${icon('arrow')}</em></button>`).join('')}</div>
    <p class="muted">2028학년도 수능의 과목별 문항 수를 참고한 5지선다 연습입니다. 수학 단답형은 수능 연습에서 마킹할 수 있습니다. 최고 기록은 실수 없이 옮겼을 때만 반영됩니다.</p>
  </section>`;
  focusTitle();
  settle();
  $$('[data-dn]').forEach(b => b.onclick = () => drillRun(+b.dataset.dn));
}
// 틀린 칸만 다시 옮길 때는 원래 번호와 답을 보여 주고 새 기록을 남기지 않아요.
function drillRun(n, o = {}) {
  stopDrill();
  const key = o.key || Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 5)), marks = {}, nums = o.nums || key.map((_, i) => i + 1), retry = !!o.key;
  const replay = o.replayId != null, label = replay ? '놓친 칸 다시 마킹' : retry ? '틀린 것만 다시' : '답안 옮겨 적기';
  let t0 = 0, done = false;
  const perCol = n <= 20 ? 10 : 15, cols = Math.ceil(n / perCol);
  const group = retry ? 1 : 5;
  const keyRows = Array.from({ length: Math.ceil(n / group) }, (_, i) => {
    const q = i * group, label = retry ? nums[q] + '번' : n === 5 ? '1~5번' : nums[q];
    return `<span><i aria-hidden="true">${label}</i>${key.slice(q, q + group).map((v, j) =>
      `<b role="img" id="dans-${q + j + 1}" aria-label="${nums[q + j]}번 시험지 답 ${v}번">${CIRCLED[v]}</b>`).join('')}</span>`;
  }).join('');
  const row = q => `<div class="r ${q % 5 === 0 ? 'five' : ''}"><span class="n" aria-hidden="true">${nums[q - 1]}</span>
    ${[1, 2, 3, 4, 5].map(v => `<button type="button" class="b" data-q="${q}" data-v="${v}" tabindex="-1"
      aria-pressed="false" aria-label="${v} · ${nums[q - 1]}번 문항 마킹" aria-describedby="dans-${q}">${v}</button>`).join('')}</div>`;
  const col = c => `<div class="col"><div class="colh"><span>문번</span><span>답 란</span></div>${Array.from({ length: Math.min(perCol, n - c * perCol) }, (_, j) => row(c * perCol + j + 1)).join('')}</div>`;
  app.innerHTML = head(retry ? label : '마킹 연습', 'drill', `<span class="dclock" id="dclock">${retry ? '기록 제외' : '0.0초'}</span>`) + `
  <section class="dboard${cols === 1 ? ' dshort' : ''}">
  <p id="dhelp" hidden>${n}문항입니다. ${nums[0]}번 시험지 답은 ${key[0]}번입니다. 숫자 키 1부터 5로 마킹하고 방향키로 이동합니다. 마지막 칸을 채우면 자동으로 끝납니다.</p>
  <div class="dkey">
    <small>시험지 답 <em>숫자 키 1~5로 마킹 · 방향키로 이동</em><strong id="dprogress">0 / ${n}</strong></small>
    <div class="danswers" role="group" aria-label="시험지 답">${keyRows}</div>
    ${cols === 1 ? `<p class="dguide">${retry ? '문항 번호를 확인한 뒤 시험지 답과 같은 칸을 칠하세요.' : '위의 답을 첫 번째 문항부터 순서대로 옮기세요. 첫 칸을 칠하면 시간이 측정됩니다.'}</p>` : ''}
  </div>
  <div class="omr drillomr"><div class="omrtitle">${label} <em>${n}문항</em></div>
    <div class="cols">${Array.from({ length: cols }, (_, c) => col(c)).join('')}</div>
    <p class="omrfoot">${retry ? '원래 번호를 보고 같은 답을 옮기세요. 연습 결과는 기록에 반영되지 않습니다.' : '첫 칸부터 시간 측정 · 다 칠하면 자동 종료 · 다른 칸을 눌러 수정'}</p></div>
  </section><div class="drillctl"><button class="btn ghost" id="dquit">그만하기</button></div>`;
  focusTitle('dhelp');
  settle();
  const clock = $('#dclock'), progress = $('#dprogress'), sheet = $('.danswers'), answers = $$('.dkey b');
  const board = $('.drillomr'), rows = $$('.r', board);
  // 답안지 전체가 한 번의 Tab으로 지나가도록 현재 칸만 탭 순서에 넣습니다.
  let cursor = 0, cell;
  function move(i, keyboard, value = marks[i + 1] || 1) {
    cursor = i;
    if (cell) cell.tabIndex = -1;
    cell = $(`[data-v="${value}"]`, rows[i]);
    cell.tabIndex = 0;
    $('.next', sheet)?.classList.remove('next');
    const group = answers[i].parentElement;
    group.classList.add('next');
    if (group.offsetTop < sheet.scrollTop || group.offsetTop + group.offsetHeight > sheet.scrollTop + sheet.clientHeight) sheet.scrollTop = group.offsetTop;
    if (keyboard) cell.focus({ preventScroll: true });
  }
  // Shift+Tab으로 돌아왔을 때도 고정된 시험지 답이나 아래 메뉴가 칸을 가리지 않게 합니다.
  board.addEventListener('focusin', e => {
    const b = e.target;
    // 화면낭독기가 다른 칸으로 포커스를 옮기면 숫자 키도 그 칸에 마킹합니다.
    if (b.matches('.b') && b !== cell) move(+b.dataset.q - 1, false, +b.dataset.v);
    if (!b.matches('.b:focus-visible')) return;
    const box = b.getBoundingClientRect(), x = box.left + box.width / 2;
    if ([box.top + 2, box.bottom - 2].some(y => document.elementFromPoint(x, y) !== b))
      b.closest('.r').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  move(0, false);
  $('#dquit').onclick = () => drill();
  drillKey = e => {
    if (done || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    // 확인 창이 떠 있으면 바깥을 눌러 포커스가 body로 빠져도 뒤의 답안지를 칠하지 않습니다.
    if (document.querySelector('.dlg, dialog[open]')) return;
    const k = e.key, active = document.activeElement;
    if (active !== document.body && !active.closest('.dboard, .head h1')) return;
    if (/^[1-5]$/.test(k)) {
      e.preventDefault();
      if (!e.repeat) $(`[data-v="${k}"]`, rows[cursor]).click();
    } else if (k === 'ArrowUp' || k === 'ArrowDown') {
      e.preventDefault();
      move(Math.max(0, Math.min(n - 1, cursor + (k === 'ArrowUp' ? -1 : 1))), true);
    } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
      e.preventDefault();
      move(cursor, true, Math.max(1, Math.min(5, +cell.dataset.v + (k === 'ArrowLeft' ? -1 : 1))));
    } else if (k === 'Backspace' || k === 'Delete') {
      e.preventDefault();
      const i = k === 'Backspace' && !marks[cursor + 1] && cursor ? cursor - 1 : cursor;
      if (!e.repeat) $('.b.on', rows[i])?.click();
    }
  };
  document.addEventListener('keydown', drillKey);
  board.addEventListener('click', e => {
    const b = e.target.closest('.b'); if (!b || done) return;
    if (!t0 && !retry) {
      t0 = performance.now();
      drillT = setInterval(() => { if (!clock.isConnected) return stopDrill(); clock.textContent = sec1((performance.now() - t0) / 1000); }, 100);
    }
    const q = +b.dataset.q, v = +b.dataset.v, off = marks[q] === v;
    $$('.b', rows[q - 1]).forEach(x => x.setAttribute('aria-pressed', x.classList.toggle('on', !off && x === b)));
    if (off) delete marks[q]; else marks[q] = v;
    answers[q - 1].classList.toggle('filled', !off);
    const count = Object.keys(marks).length;
    progress.textContent = `${count} / ${n}`;
    if (count === n) { done = true; stopDrill(); drillDone(n, key, marks, t0 ? (performance.now() - t0) / 1000 : 0, nums, retry, o.replayId); }
    else {
      const keyboard = e.detail === 0;
      const next = keyboard ? rows.findIndex((_, i) => i >= q && !marks[i + 1]) : -1;
      move(off ? q - 1 : next >= 0 ? next : rows.findIndex((_, i) => !marks[i + 1]), keyboard);
    }
  });
}
function drillDone(n, key, marks, sec, nums, retry, replayId) {
  const miss = key.map((k, i) => (marks[i + 1] === k ? 0 : i + 1)).filter(Boolean), D = drillData();
  const elapsed = Math.round(sec * 10) / 10, prev = retry ? 0 : num(D.best[n]);
  const best = !retry && !miss.length && elapsed > 0 && (!prev || elapsed < prev);
  const prior = !retry && !miss.length && D.log.slice().reverse().find(t => t.n === n && t.miss === 0 && num(t.sec) > 0);
  if (!retry) {
    if (best) D.best[n] = elapsed;
    D.log.push({ d: today(), n, sec: elapsed, miss: miss.length });
    store.set('drill', { best: D.best, log: D.log.slice(-30) });
  }
  const replay = replayId != null;
  if (replay && !miss.length) finishReplay(replayId);
  const faster = prior && num(prior.sec) > elapsed ? `${n}칸을 실수 없이 옮긴 직전 기록보다 ${sec1(num(prior.sec) - elapsed)} 빨라졌습니다.` : '';
  const per = sec / n, verdict = miss.length ? '다르게 옮긴 칸만 모아 다시 연습하세요.' : retry ? '선택한 문항을 모두 정확하게 옮겼습니다.'
    : faster || (n === 5 ? '이제 통합사회나 통합과학 한 과목 분량을 연습해 보세요.' : '다섯 칸씩 끊어 번호를 맞추며 옮기면 밀려 쓰는 실수를 줄일 수 있습니다.');
  app.innerHTML = head('마킹 연습 결과', 'drill') + `
  <div class="card drillres">
    <p id="dtype" class="muted">${replay ? '놓친 칸 다시 마킹' : retry ? '틀린 칸 다시 마킹' : `${n}문항 옮겨 적기`}</p>
    <strong id="dscore" class="dbig">${retry ? `${n - miss.length} / ${n}칸 일치` : sec1(sec)}</strong>
    ${n >= 5 && n <= 45 ? `<div class="dtrace" role="img" aria-label="${n}칸 중 ${n - miss.length}칸 일치">${key.map((v, i) => `<i${marks[i + 1] === v ? '' : ' class="miss"'}></i>`).join('')}</div>` : ''}
    <p id="dsummary" class="dper">${retry ? '' : `한 문항에 ${per.toFixed(2)}초 · `}${miss.length ? `<span class="dbad">실수 ${miss.length}개</span>` : '<span class="dgood">실수 없음</span>'}${best ? ' · <span class="dgood">최고 기록</span>' : prev ? ` · 최고 ${sec1(prev)}` : ''}</p>
    ${miss.length ? `<p class="dmiss">${miss.map(q => `<span role="img" aria-label="${nums[q - 1]}번 문항, 마킹 ${marks[q]}번, 시험지 답 ${key[q - 1]}번">${nums[q - 1]}번 <s>${CIRCLED[marks[q]]}</s> → ${CIRCLED[key[q - 1]]}</span>`).join('')}</p>` : ''}
    <p class="dfull" id="dfull">${retry ? '시험 점수와 연습 기록은 그대로입니다.' : n === 5 ? '첫 칸을 칠한 순간부터 측정한 시간입니다.' : `이 속도면 45문항 마킹에 약 ${eta(Math.round(per * 45))} 걸립니다.`}</p>
    <p class="dverdict">${verdict}</p>
    <div class="drillctl">${miss.length ? '<button class="btn pri" id="dwrong">틀린 것만 다시</button>' : replay ? '<button class="btn pri" data-go="home">홈으로</button>' : n === 5 && !retry ? '<button class="btn pri" id="dnext">25칸 연습</button>' : ''}<button class="btn ${miss.length || replay || (n === 5 && !retry) ? 'ghost' : 'pri'}" id="dagain">${retry ? '같은 문항 다시' : '한 번 더'}</button><button class="btn ghost" data-go="drill">문항 수 바꾸기</button></div>
  </div>`;
  focusTitle('dtype dscore dsummary');
  settle();
  $('#dnext')?.addEventListener('click', () => drillRun(25));
  $('#dagain').onclick = () => retry ? drillRun(n, { key, nums, replayId }) : drillRun(n);
  if (miss.length) $('#dwrong').onclick = () => drillRun(miss.length, { key: miss.map(q => key[q - 1]), nums: miss.map(q => nums[q - 1]), replayId });
}
onNavigate(v => { if (v !== 'drill') stopDrill(); });
