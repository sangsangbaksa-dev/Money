import { workbookEntry } from './workbook-entry.js';
import {hasVerifiedScore,SCORE_UNCONFIRMED,sameExam} from '../lib/exam-record.js';
import { go } from '../core/router.js';
import { store } from '../core/store.js';
import { head, icon, toast } from '../core/ui.js';
import { S, setSys } from '../core/state.js';
import { $, $$, app, dayDiff, esc, hm, today } from '../core/util.js';
import { carryTodos, goalsData, isDay, isSkipped, naesinOpen, recs, setTodayTodos, studyLog, studyCoverage, studyToday, todayTodos, week, wrongSummary } from '../domain/model.js';
import { hasNext, resumeState } from '../exam/resume.js';
import * as acct from '../lib/account.js';
import { renderExamCalendar, goalRecs, goalScope, nextMock, renderNextExam } from '../widgets/stats.js';
import { SYSTEMS, TAMGU } from '../domain/data.js';
import { isCurrent, pendingRun } from '../exam/draft.js';
import { quickPicks, quickStart } from '../exam/setup.js';
import { mascot3d } from '../widgets/mascot3d.js';

// ───────── 홈 ─────────
// 목표일을 정하지 않은 학생에게 보여 줄 2028학년도 수능일(교육부 2025년 6월 발표). 저장하지 않고 화면에만 씁니다.
const SUNEUNG28 = { label: '2028 수능', date: '2027-11-18' };
export function home(options) {
  const R = recs().sort((a, b) => a.date.localeCompare(b.date)), g = goalsData(), last = R[R.length - 1];
  const scores=R.filter(r=>!isSkipped(r)&&hasVerifiedScore(r));
  const dueN = wrongSummary(R).due;
  const goal = g.dday.date ? g.dday : dayDiff(SUNEUNG28.date) >= 0 ? SUNEUNG28 : null, dd = goal ? dayDiff(goal.date) : null;
  const wk = week(), wsum = wk.reduce((a, x) => a + x.sec, 0), wmax = Math.max(1, ...wk.map(x => x.sec));
  const coverage=studyCoverage(wk[0].k,wk.at(-1).k),todayUnknown=coverage.unknown(wk.at(-1).k);
  const latest = Object.create(null); R.forEach(r => (latest[r.subject] = r));
  const tg = Object.entries(g.targets).filter(([, v]) => v);
  const now = new Date(), dayName = d => '일월화수목금토'[d.getDay()];
  const dateText = goal && isDay(goal.date) ? (([y, m, d]) => `${y}. ${+m}. ${+d}. (${dayName(new Date(y, m - 1, d))})`)(goal.date.split('-')) : '목표 시험 날짜를 넣으면 남은 날을 셉니다';
  const label = dd === null ? '목표일 정하기' : esc(goal.label || '목표일');
  const left = dd === null ? '' : dd > 0 ? 'D-' + dd : dd === 0 ? 'D-DAY' : 'D+' + -dd;
  const scope = goalScope(g.dday, store.get('cfg', {}));
  const picks = quickPicks(), mock = nextMock(), shortDay = d => { const [y, m, n] = d.split('-').map(Number); return `${m}. ${n}. (${dayName(new Date(y, m - 1, n))})`; };
  const paperLabel = picks.voice === 'off' ? '시계만' : picks.voice === 'bell' ? '시계·타종만' : '시계·방송만';
  const next = homeStep(R,scores,g.targets,dueN,scope);
  // 시험·공부·목표 기록이 하나도 없으면 0만 가득한 칸은 감추고 시험 시작만 또렷하게 보여 줘요
  const study = studyToday(), fresh = !coverage.incomplete && !last && !wsum && !study && !tg.length && !studyLog().length;
  const taskCard = `<div class="card">
      <div class="dash-title"><h2>오늘 할 일 <small id="task-count" aria-live="polite"></small></h2><button class="link" data-go="study">관리</button></div>
      <form id="task-add"><input name="task" maxlength="60" placeholder="예) 영어 듣기 15분" aria-label="새 할 일" required><button aria-label="할 일 추가">+</button></form>
      <div id="task-list"></div>
    </div>`;
  const nextCard = `<button class="card nextcard" data-go="exams"><div id="nextex"></div><span class="link">일정</span></button>`;
  app.innerHTML = `
  <header class="dash-head">
    <div><p>${now.getMonth()+1}월 ${now.getDate()}일 ${dayName(now)}요일<span class="dash-offline">오프라인</span></p><h1>오늘의 실전 연습</h1></div>
    <div class="start-buddy" aria-hidden="true"><img src="img/mascot/mark-256.webp" width="256" height="256" alt=""></div>
    <div class="dash-days"><button class="dash-goal" data-go="goals" data-date="${esc(dateText)}">${icon('target')}<span>${label}</span>${left ? `<b>${left}</b>` : icon('arrow')}</button>
    ${mock ? `<button class="dash-mock" data-go="exams"><span>${esc(mock.name)}</span><small>${esc(shortDay(mock.date))}${mock.plan ? ' 예정' : ''}</small><b>${mock.dday ? 'D-' + mock.dday : 'D-DAY'}</b></button>` : ''}</div>
    <button class="dash-account" data-go="account" aria-label="계정과 설정">${icon('user')}</button>
  </header>
  ${next.kind === 'exam' ? '' : `<section class="next-row" aria-labelledby="learn-next">
    <div><p class="learn-label">${icon(next.kind === 'review' ? 'notes' : next.kind === 'goal' ? 'target' : 'study')}<span>${esc(next.label)}</span></p>
      <h2 id="learn-next">${esc(next.title)}</h2><p class="learn-detail">${esc(next.detail)}</p></div>
    <button type="button" id="now-go">${esc(next.btn)}</button>
  </section>`}
  <section class="start-panel" aria-labelledby="start-title">
    <div class="start-cap"><h2 id="start-title">실전 모의고사</h2><p>${picks.sys === 'y27' ? '2027 수능까지의 선택형' : '2028 수능 통합형'}</p></div>
    <div class="start-picks" role="group" aria-labelledby="start-title">
      <button type="button" data-pick="day" aria-pressed="false"><i aria-hidden="true">전</i><span><b>전과목</b><small>1~4교시</small></span></button>
      ${picks.subjects.map(x => `<button type="button" data-pick="${x.key}" aria-pressed="false"><i aria-hidden="true">${x.period}</i><span><b>${esc(x.name)}</b><small>${x.q}문항 ${x.min}분</small></span></button>`).join('')}
    </div>
    <div class="start-go">
      <div class="start-mode" role="radiogroup" aria-label="시험 화면">
        <label><input type="radio" name="quick-omr" value="digital" ${picks.omr === 'digital' ? 'checked' : ''}>화면 OMR</label>
        <label><input type="radio" name="quick-omr" value="paper" ${picks.omr === 'paper' ? 'checked' : ''}>${paperLabel}</label>
      </div>
      <button type="button" aria-describedby="start-sum" id="quick-go">시험 시작</button>
      <p id="start-sum" role="status"></p>
      <button type="button" class="link" data-go="setup">자세한 설정</button><button type="button" class="link" data-go="noise">시험장 소리</button></div>
  </section>
  ${workbookEntry()}
  ${fresh ? `<section class="dash-grid">${taskCard}${nextCard}</section>` : `
  ${coverage.incomplete?'<p class="muted" role="status">공부 기록 일부를 확인할 수 없어 확인된 시간만 표시합니다. <button class="link" data-go="lf-backup">기록 확인</button></p>':''}
  <section class="dash-stats" aria-label="학습 요약">
    <button data-go="study">${icon('study')}<span>오늘 순공</span><b>${todayUnknown?(study?'확인 '+hm(study):'시간 미확인'):hm(study)}</b></button>
    <button id="review-today">${icon('notes')}<span>오늘 복습</span><b>${dueN}<small>문항</small></b></button>
    <button data-go="records">${icon('stats')}<span>최근 점수</span><b>${last?hasVerifiedScore(last)?`${esc(last.score)}<small>/${esc(last.max)}</small>${isSkipped(last)?'<small>통계 제외</small>':''}`:`<small>${SCORE_UNCONFIRMED}</small>`:'-'}</b></button>
  </section>
  <section class="dash-grid">
    ${taskCard}
    <div class="card">
      <div class="dash-title"><h2>최근 7일 순공</h2><button class="link" data-go="study">기록하기</button></div>
      <div class="dash-total${wsum ? '' : ' learn-empty'}"><b>${coverage.incomplete?(wsum?'확인 '+hm(wsum):'시간 미확인'):wsum ? hm(wsum) : '아직 공부 기록이 없습니다.'}</b><span id="day-info" aria-live="polite"></span></div>
      <div class="dash-week${wsum ? '' : ' learn-empty'}">${wk.map((x,i) => `<button data-day="${i}" aria-pressed="${i === 6}" aria-label="${i === 6 ? '오늘' : dayName(x.d) + '요일'} · ${x.d.getMonth()+1}월 ${x.d.getDate()}일 ${coverage.unknown(x.k)?(x.sec?'확인 '+hm(x.sec):'시간 미확인'):hm(x.sec)}">
        <i><span style="height:${Math.max(0, Math.round(x.sec / wmax * 100))}%"></span></i><small>${i === 6 ? '오늘' : dayName(x.d)}</small>
      </button>`).join('')}</div>
    </div>
  </section>
  <section class="dash-grid">
    ${nextCard}
    <div class="card">
      <div class="dash-title"><h2>목표 점수</h2><button class="link" data-go="goals">${tg.length ? '바꾸기' : '정하기'}</button></div>
      ${tg.length ? tg.map(([s, v]) => { const l = goalRecs(s, scores.filter(r => r.subject === s), v, scope).at(-1); const p = l ? (+v > 0 ? Math.max(0, Math.min(100, ((+l.score || 0) / +v) * 100)) : 0) : 0;
        const noEvidence=!l&&R.some(r=>r.subject===s);
        return `<div class="goalrow"><span>${esc(s)}</span><div class="meter"><i style="width:${p}%"></i></div><b>${l ? esc(l.score) : '-'}<small>/${esc(v)}</small></b></div>${noEvidence?'<p class="muted small">목표와 비교할 확인된 성적이 없습니다. 통계 제외·미확인 또는 다른 시험 구성의 기록은 반영하지 않습니다.</p>':''}`; }).join('')
      : `<p class="muted">목표를 정하면 최근 점수와 비교할 수 있습니다.</p>`}
    </div>
  </section>`}
  <div class="dash-title"><h2>학습 도구</h2><button class="link" data-go="tools">도구 모음</button></div>
  <section class="quick homequick">
    <button class="qa" data-go="omrscan">${icon('exam')}<b>시험지로 OMR 만들기</b><span>시험지 파일과 정답으로 자동 채점</span></button>
    <a class="qa" href="2028.html">${icon('study')}<b>2028 수능 시간표</b><span>쉬는 시간을 포함한 종료 시각 계산</span></a>
    <button class="qa" data-go="cards">${icon('cards')}<b>암기 카드</b><span>헷갈리는 내용을 반복해서 복습</span></button>
    ${acct.kind() === 'student' ? '' : `<button class="qa" data-go="academy">${icon('grid')}<b>학원용</b><span>반 명단·답안지 인쇄·채점·성적표</span></button>`}
    <button class="qa" data-go="print">${icon('print')}<b>인쇄용 OMR</b><span>종이로 풀고 앱으로 채점</span></button>
  </section>
  <p class="foot"><a href="intro.html">수능실전 소개</a> · 수능실전은 연습용 앱입니다. 실제 시험 기관과 관련이 없습니다. ${acct.configured ? '기록은 내 계정에 저장됩니다.' : '기록은 이 기기에 저장됩니다.'}</p>`;
  let pick = options?.reselectExam ? '' : picks.pick, omr = picks.omr;
  const paintPick = () => {
    $$('[data-pick]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pick === pick)));
    const x = picks.subjects.find(s => s.key === pick);
    $('#quick-go').disabled = !pick;
    if (!pick) { $('#start-sum').textContent = '설정이 바뀌었습니다. 과목을 다시 선택해 주세요.'; return; }
    const scope = x ? `${x.period}교시 ${x.name}` : '1~4교시 연속 · 쉬는 시간 포함';
    $('#start-sum').textContent = `${scope} · ${omr === 'paper' ? 'OMR 없음' : '화면 OMR'}${picks.voice === 'off' ? ' · 방송 꺼짐' : ''}`;
  };
  $$('[data-pick]').forEach(b => b.onclick = () => { pick = b.dataset.pick; paintPick(); });
  $$('.start-mode input').forEach(input => input.onchange = () => {
    omr = input.value;
    picks.rememberMode(omr);
    paintPick();
  });
  paintPick();
  mascot3d($('.start-buddy'), { pen: true, pose: '' });
  $('#quick-go').onclick = async e => {
    if (await quickStart(pick, e.currentTarget, omr, picks.matches) !== 'changed') return;
    go('home', { reselectExam: true });
    $$('[data-pick]').find(b => b.dataset.pick === pick)?.focus();
  };
  const nx = $('#nextex'); renderNextExam(nx); if (!nx.innerHTML) nx.innerHTML = '<div class="nextex"><span class="muted">다가오는 시험</span><b>시험 날짜 등록</b></div>';
  const nowGo = $('#now-go'); if (nowGo) nowGo.onclick = () => runNext(next, next.kind === 'goal' ? goalRecs(next.sub, scores.filter(r => r.subject === next.sub), g.targets[next.sub], scope).at(-1) : next.kind==='more'?scores.find(r=>r.id===next.recordId):latest[next.sub]);
  const rv = $('#review-today'); if (rv) rv.onclick = () => go('notes', { dueToday: true });
  bindTasks();
  if (fresh) return;
  const selectDay = i => {
    const {d, sec,k} = wk[i];
    $('#day-info').textContent = `${i === 6 ? '오늘' : (d.getMonth()+1) + '월 ' + d.getDate() + '일'}${coverage.unknown(k)?' · '+(sec?'확인 '+hm(sec):'시간 미확인'):wsum ? ' · ' + hm(sec) : ''}`;
    $$('.dash-week button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.day === i)));
  };
  $$('.dash-week button').forEach(b => b.onclick = () => selectDay(+b.dataset.day));
  selectDay(6);
}

// 지금 할 것 한 가지를 골라요. 순서: 채점 안 한 답안 → 복습 기한 지난 오답 → 목표와 가장 먼 과목 → 오래 안 푼 과목 → 시험 본 날이 이틀까지면 같은 과목 한 번 더.
export function nextStep({ recs = [], scoreRecords = recs.filter(hasVerifiedScore), targets = {}, dueN = 0, subjKey = {}, day, wait = [], scope = null }) {
  if (wait.length) return { kind: 'grade', text: `채점하지 않은 답안이 있습니다 (${wait.slice(0, 2).join(', ')}${wait.length > 2 ? ` 외 ${wait.length - 2}과목` : ''})`, btn: '이어서 채점' };
  if (dueN > 0) return { kind: 'review', text: '복습 기한이 지난 오답이 있습니다', btn: `복습할 오답 ${dueN}개` };
  const latest = Object.create(null);
  recs.forEach(r => { if (r && r.subject) latest[r.subject] = r; });
  let best = null;
  for (const [sub, t] of Object.entries(targets || {})) {
    const r = goalRecs(sub, scoreRecords.filter(x => x && x.subject === sub), t, scope).at(-1), gap = r ? Math.round((+t - (+r.score || 0)) * 10) / 10 : 0;
    if (r && Number.isFinite(gap) && gap > 0 && (!best || gap > best.gap)) best = { sub, gap };
  }
  if (best) return { kind: 'goal', ...best, text: `${best.sub} 목표까지 ${best.gap}점`, btn: '한 교시 연습' };
  let old = null;
  for (const [sub, r] of Object.entries(latest)) {
    const n = Math.round((new Date(day) - new Date(r.date)) / 864e5);
    if (Number.isFinite(n) && n > 7 && (!old || n > old.n)) old = { sub, n };
  }
  if (old) return { kind: 'stale', ...old, text: `${old.sub} 시험 본 지 ${old.n}일`, btn: '한 번 풀어 보기' };
  // 막 시작한 학생: 방금 본 과목을 한 번 더. 분석은 같은 과목 3번째 기록부터 구간을 보여 줘요(records.js의 thin)
  const verified=scoreRecords.filter(r=>r?.subject&&hasVerifiedScore(r)),last=verified.at(-1);
  const n=last?verified.filter(r=>sameExam(r,last)).length:0;
  // 실제 응시 이력은 남기되, 같은 조건의 확인된 점수만 비교 횟수로 셉니다.
  // 하루 전 과목을 보면 기록이 한꺼번에 여러 개 생겨서, 첫 이틀만 권합니다.
  if(last&&n<=2&&new Set(recs.map(r=>r?.date)).size<=2){
    const mixed=recs.filter(r=>r?.subject===last.subject).length!==n;
    return {kind:'more',sub:last.subject,n,mixed,recordId:last.id,text:mixed?`${last.subject} 비교할 시험 더 보기`:`${last.subject} ${n+1}번째 시험`,btn:'한 과목 연습'};
  }
  return null;
}

function homeStep(records, scores, targets, dueN, scope) {
  // 시간이 남았는지, 쉬는 시간인지, 채점만 남았는지는 시험 탭과 같은 판정을 써요
  const run = pendingRun() && isCurrent() ? resumeState(S.run) : null;
  if (run) return { kind: 'resume', label: '이어서 하기', title: run.title, detail: run.detail, btn: run.btn };
  const day = today(), step = nextStep({ recs: records, scoreRecords:scores, targets, dueN, day, scope });
  if (step?.kind === 'review') return { ...step, label: '오답노트', title: `오늘 복습 ${dueN}문항`, detail: '다시 풀고 틀린 이유를 확인하세요.', btn: '복습 시작' };
  if (step?.kind === 'goal') return { ...step, label: step.sub, title: `목표까지 ${step.gap}점`, detail: '한 과목에 집중해서 실전처럼 연습하세요.', btn: '한 과목 연습' };
  if (step?.kind === 'stale') return { ...step, label: step.sub, title: `${step.n}일 만의 연습`, detail: '지난 시험과 같은 과목으로 다시 시작하세요.', btn: '한 과목 연습' };
  if(step?.kind==='more')return {...step,label:step.sub,title:step.mixed?'비교할 시험 더 보기':step.n>1?'세 번째 시험':'두 번째 시험',detail:step.mixed?`같은 구성의 확인된 점수 ${step.n}회 · 3회부터 분석에서 자주 틀리는 구간을 볼 수 있습니다.`:'같은 구성의 시험 3회부터 분석에서 자주 틀리는 구간을 볼 수 있습니다.'};
  return { kind: 'exam' };
}

function runNext(n, rec) {
  if (n.kind === 'resume') {
    if (!pendingRun() || !isCurrent()) return go('setup');
    setSys(S.run.cfg?.sys);
    return go(hasNext(S.run) ? 'exam' : 'score');
  }
  if (n.kind === 'review') return go('notes', { dueToday: true });
  // 내신과 수능에 이름이 같은 과목이 있어요. 마지막 시험의 종류와 체제를 먼저 확인해요.
  const c = store.get('cfg', {}), cfg = c && typeof c === 'object' && !Array.isArray(c) ? { ...c } : {};
  const elective = Object.values(TAMGU).flat().includes(n.sub);
  const lang = SYSTEMS.y27.SUBJECTS.lang2;
  const oldLang = rec?.type === 'suneung' && n.sub === lang.name && rec.total === lang.q;
  const sys = rec?.sys === 'y27' || (!rec?.sys && (elective || rec?.choice || oldLang)) ? 'y27' : 'y28';
  const subjects = SYSTEMS[sys].SUBJECTS;
  let k = Object.keys(subjects).find(k => subjects[k].name === n.sub);
  if (sys === 'y27' && elective && rec?.type === 'suneung') {
    const tam = Array.isArray(cfg.tam) && cfg.tam.length === 2 ? [...cfg.tam] : ['생활과 윤리', '사회·문화'];
    const i = tam[1] === n.sub ? 1 : 0;
    tam[i] = n.sub; cfg.tam = tam; k = i === 1 ? 'tam2' : 'tam1';
  }
  if (rec?.type === 'naesin' || (!k && rec?.type !== 'suneung')) {
    // 내신 메뉴를 숨긴 동안에는 내 시험지로 만든 OMR 목록으로 보냅니다.
    if (!naesinOpen()) return go('omrscan');
    store.set('cfg', { ...cfg, nsub: n.sub }); store.set('lastMode', 'naesin');
  } else {
    const choice = subjects[k]?.choices?.indexOf(rec?.choice);
    if (choice >= 0) cfg[k + 'C'] = choice;
    // 수학 배열은 건드리지 않아요. 배열이 안 적힌 기록(옛 기록·기출 배열)에 맞추면 그 뒤 새 시험까지 모두 옛 배열로 시작해요
    if (k) store.set('cfg', { ...cfg, sys, scope: 'one', subject: k, cpk: k });
    store.set('lastMode', 'suneung');
  }
  go('setup');
}

// 공부 탭과 같은 목록을 써요. 입력할 때 홈 전체를 다시 그리지 않아요.
function bindTasks() {
  const list = $('#task-list'), form = $('#task-add');
  function paint() {
    const items = todayTodos(), day = today();
    $('#task-count').textContent = items.length ? `${items.filter(x => x.done).length} / ${items.length}` : '';
    list.innerHTML = items.map((x, i) => `<label><input type="checkbox" data-i="${i}" ${x.done ? 'checked' : ''}>
      <span>${esc(x.t)}${x.min ? ' · ' + esc(x.min) + '분' : ''}</span></label>`).join('') ||
      '<p class="muted">아직 할 일이 없습니다.</p>';
    const c = carryTodos();
    if (c.items.length) list.insertAdjacentHTML('beforeend', `<button type="button" class="btn carry" id="carry">${c.day.slice(5).replace('-', '/')}에 못 한 ${c.items.length}개 가져오기</button>`);
    $('#carry')?.addEventListener('click', () => { setTodayTodos([...todayTodos(), ...carryTodos().items]); paint(); toast('가져왔습니다'); });
    list.onchange = e => {
      const i = +e.target.dataset.i, fresh = todayTodos();
      if (day !== today() || !fresh[i] || fresh[i].t !== items[i].t) {
        paint(); toast('할 일 목록이 바뀌었습니다. 다시 확인해 주세요'); return;
      }
      fresh[i].done = e.target.checked;
      setTodayTodos(fresh);
      paint();
      list.querySelectorAll('input')[i]?.focus({ preventScroll: true });
    };
  }
  form.onsubmit = e => {
    e.preventDefault();
    const field = form.elements.task, t = field.value.trim();
    if (!t) { field.focus(); return; }
    setTodayTodos([...todayTodos(), { t, done: false }]);
    field.value = '';
    paint(); list.scrollTop = list.scrollHeight; field.focus();
  };
  paint();
}
export function exams() {
  app.innerHTML = head('시험 일정') + `<div class="card"><p class="muted">날짜는 학교나 평가원 공지로 확인하세요.</p><div id="excal"></div></div>`;
  renderExamCalendar($('#excal'));
}
