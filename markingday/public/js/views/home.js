import { go } from '../core/router.js';
import { store } from '../core/store.js';
import { head, icon, toast } from '../core/ui.js';
import { S, setSys } from '../core/state.js';
import { $, $$, app, dayDiff, esc, hm, today } from '../core/util.js';
import { carryTodos, goalsData, recs, setTodayTodos, studyToday, todayTodos, week, wrongItems } from '../domain/model.js';
import * as acct from '../lib/account.js';
import { AI_LIMIT, PLUS_AI, canTrial, capHits, plusState, trialDays, trialUsed } from '../services/ai.js';
import { renderExamCalendar, renderNextExam } from '../widgets/stats.js';
import { toolCount } from './tools.js';
import { SYSTEMS, TAMGU } from '../domain/data.js';
import { isCurrent, pendingRun } from '../exam/draft.js';
import { drillData, drillStep, replayStep } from './replay.js';

// ───────── 홈 ─────────
export function home() {
  const R = recs().sort((a, b) => a.date.localeCompare(b.date)), g = goalsData(), last = R[R.length - 1], history = drillData();
  const openL = wrongItems().filter(w => w.status === 'open'), dueN = openL.filter(w => w.due <= today()).length;
  const dd = g.dday.date ? dayDiff(g.dday.date) : null;
  const wk = week(), wsum = wk.reduce((a, x) => a + x.sec, 0), wmax = Math.max(1, ...wk.map(x => x.sec));
  const latest = Object.create(null); R.forEach(r => (latest[r.subject] = r));
  const tg = Object.entries(g.targets).filter(([, v]) => v);
  const now = new Date(), dayName = d => '일월화수목금토'[d.getDay()];
  const label = dd === null ? '목표일 정하기' : `${esc(g.dday.label || '목표일')} · ${dd > 0 ? 'D-' + dd : dd === 0 ? 'D-DAY' : 'D+' + -dd}`;
  const next = homeStep(R, g.targets, dueN, history), active = history.last;
  const fresh = !last && !active, study = studyToday(), sys = store.get('cfg', {})?.sys === 'y27' ? '2027 선택형' : '2028 통합형';
  app.innerHTML = `
  <header class="dash-head">
    <div><p>${now.getMonth()+1}월 ${now.getDate()}일 ${dayName(now)}요일</p><h1>오늘의 학습</h1></div>
    <button class="dash-goal" data-go="goals">${icon('target')}<span>${label}</span>${icon('arrow')}</button>
    <button class="dash-account" data-go="account" aria-label="계정과 설정">${icon('user')}</button>
  </header>
  <section class="learn-launch" aria-label="오늘의 연습">
    <article class="learn-focus" aria-labelledby="learn-next">
      <div class="learn-copy">
        <p class="learn-label">${icon(next.kind === 'review' ? 'notes' : next.kind === 'goal' ? 'target' : 'pen')}<span>${esc(next.label)}</span></p>
        <h2 id="learn-next">${esc(next.title)}</h2>
        <p class="learn-detail">${esc(next.detail)}</p>
        <button type="button" id="now-go">${esc(next.btn)} ${icon('arrow')}</button>
      </div>
      ${sampleSheet()}
    </article>
    <div class="learn-modes">
      <div class="learn-cap"><h2>실전 모의고사</h2><button data-go="noise">${icon('sound')}시험장 소리</button></div>
      <div class="learn-picks">
        <button data-mode="suneung">${icon('exam')}<span><b>수능 연습</b><small>${sys}</small></span>${icon('arrow')}</button>
        <button data-mode="naesin">${icon('cards')}<span><b>내신 연습</b><small>문항 수 · 시간</small></span>${icon('arrow')}</button>
      </div>
    </div>
  </section>
  <section class="dash-stats" aria-label="학습 요약">
    <button data-go="study">${icon('study')}<span>오늘 순공</span><b>${fresh && !study ? '시간 측정' : hm(study)}</b></button>
    <button data-go="drill">${icon('pen')}<span>${active ? `최근 마킹 · ${active.n}칸` : '마킹 연습'}</span><b>${active ? `${Number(active.sec).toFixed(1)}<small>초</small>` : '문항 수 선택'}</b></button>
    <button id="review-today">${icon('notes')}<span>오늘 복습</span><b>${!last ? '오답노트' : `${dueN}<small>문항</small>`}</b></button>
    <button data-go="records">${icon('stats')}<span>최근 점수</span><b>${last ? `${esc(last.score)}<small>/${esc(last.max)}</small>` : '기록 보기'}</b></button>
  </section>
  <section class="dash-grid">
    <div class="card">
      <div class="dash-title"><h2>오늘 할 일 <small id="task-count" aria-live="polite"></small></h2><button class="link" data-go="study">관리</button></div>
      <form id="task-add"><input name="task" maxlength="60" placeholder="예) 영어 듣기 15분" aria-label="새 할 일" required><button aria-label="할 일 추가">+</button></form>
      <div id="task-list"></div>
    </div>
    <div class="card">
      <div class="dash-title"><h2>최근 7일 순공</h2><button class="link" data-go="study">기록하기</button></div>
      <div class="dash-total${wsum ? '' : ' learn-empty'}"><b>${wsum ? hm(wsum) : '아직 공부 기록이 없습니다.'}</b><span id="day-info" aria-live="polite"></span></div>
      <div class="dash-week${wsum ? '' : ' learn-empty'}">${wk.map((x,i) => `<button data-day="${i}" aria-pressed="${i === 6}" aria-label="${x.d.getMonth()+1}월 ${x.d.getDate()}일 ${hm(x.sec)}">
        <i><span style="height:${Math.max(0, Math.round(x.sec / wmax * 100))}%"></span></i><small>${i === 6 ? '오늘' : dayName(x.d)}</small>
      </button>`).join('')}</div>
    </div>
  </section>
  <section class="dash-grid">
    <button class="card nextcard" data-go="exams"><div id="nextex"></div><span class="link">일정 ${icon('arrow')}</span></button>
    <div class="card">
      <div class="dash-title"><h2>목표 점수</h2><button class="link" data-go="goals">${tg.length ? '바꾸기' : '정하기'}</button></div>
      ${tg.length ? tg.map(([s, v]) => { const l = latest[s]; const p = l ? (+v > 0 ? Math.max(0, Math.min(100, ((+l.score || 0) / +v) * 100)) : 0) : 0;
        return `<div class="goalrow"><span>${esc(s)}</span><div class="meter"><i style="width:${p}%"></i></div><b>${l ? esc(l.score) : '-'}<small>/${esc(v)}</small></b></div>`; }).join('')
      : `<p class="muted">목표를 정하면 최근 점수와 비교할 수 있습니다.</p>`}
    </div>
  </section>
  <div class="dash-title"><h2>학습 도구</h2><button class="link" data-go="tools">전체 ${toolCount() || 24}개 보기</button></div>
  <section class="quick homequick">
    <button class="qa" data-go="omrscan">${icon('exam')}<b>시험지로 OMR 만들기</b><span>시험지 파일과 정답으로 자동 채점</span></button>
    <a class="qa" href="2028.html">${icon('study')}<b>2028 수능 시간표</b><span>쉬는 시간을 포함한 종료 시각 계산</span></a>
    <button class="qa" data-go="cards">${icon('cards')}<b>암기 카드</b><span>헷갈리는 내용을 반복해서 복습</span></button>
    ${acct.kind() === 'student' ? '' : `<button class="qa" data-go="academy">${icon('grid')}<b>학원용</b><span>반 명단·답안지 인쇄·채점·성적표</span></button>`}
    <button class="qa" data-go="print">${icon('print')}<b>인쇄용 OMR</b><span>종이로 풀고 앱으로 채점</span></button>
  </section>
  ${plusBar()}
  <p class="foot"><a href="intro.html">마킹데이 소개</a> · 마킹데이는 연습용 앱입니다. 실제 시험 기관과 관련이 없습니다. ${acct.configured ? '기록은 내 계정에 저장됩니다.' : '기록은 이 기기에 저장됩니다.'}</p>`;
  $$('[data-mode]').forEach(b => b.onclick = () => { store.set('lastMode', b.dataset.mode); go('setup'); });
  const pb = $('#plusbar'); if (pb) pb.onclick = () => { if (pb.dataset.wait) { store.set('plusWait', today()); toast('출시하면 앱에서 먼저 알려 드리겠습니다'); home(); } else go('plus'); };
  const nx = $('#nextex'); renderNextExam(nx); if (!nx.innerHTML) nx.innerHTML = '<div class="nextex"><span class="muted">다가오는 시험</span><b>시험 날짜 등록</b></div>';
  $('#now-go').onclick = () => runNext(next, latest[next.sub]);
  $('#review-today').onclick = () => go('notes', { dueToday: true });
  bindTasks();
  const selectDay = i => {
    const {d, sec} = wk[i];
    $('#day-info').textContent = `${i === 6 ? '오늘' : (d.getMonth()+1) + '월 ' + d.getDate() + '일'}${wsum ? ' · ' + hm(sec) : ''}`;
    $$('.dash-week button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.day === i)));
  };
  $$('.dash-week button').forEach(b => b.onclick = () => selectDay(+b.dataset.day));
  selectDay(6);
}

// 지금 할 것 한 가지를 골라요. 순서: 복습 기한 지난 오답 → 목표와 가장 먼 과목 → 오래 안 푼 과목.
export function nextStep({ recs = [], targets = {}, dueN = 0, subjKey = {}, day }) {
  if (dueN > 0) return { kind: 'review', text: '복습 기한이 지난 오답이 있습니다', btn: `복습할 오답 ${dueN}개` };
  const latest = Object.create(null);
  recs.forEach(r => { if (r && r.subject) latest[r.subject] = r; });
  let best = null;
  for (const [sub, t] of Object.entries(targets || {})) {
    const r = latest[sub], gap = r ? Math.round((+t - (+r.score || 0)) * 10) / 10 : 0;
    if (r && Number.isFinite(gap) && gap > 0 && (!best || gap > best.gap)) best = { sub, gap };
  }
  if (best) return { kind: 'goal', ...best, text: `${best.sub} 목표까지 ${best.gap}점`, btn: '한 교시 연습' };
  let old = null;
  for (const [sub, r] of Object.entries(latest)) {
    const n = Math.round((new Date(day) - new Date(r.date)) / 864e5);
    if (Number.isFinite(n) && n > 7 && (!old || n > old.n)) old = { sub, n };
  }
  if (old) return { kind: 'stale', ...old, text: `${old.sub} 시험 본 지 ${old.n}일`, btn: '한 번 풀어 보기' };
  return null;
}

function homeStep(records, targets, dueN, history) {
  if (pendingRun() && isCurrent()) {
    const exam = S.run.queue.slice(S.run.i).some(q => q && !q.brk);
    return { kind: 'resume', label: '이어서 하기', title: exam ? '보던 시험으로' : '채점할 답안',
      detail: exam ? '시험 시간은 계속 흐르고 있습니다.' : '제출한 답안의 채점을 마치면 시험 기록에 저장됩니다.', btn: exam ? '시험 이어 보기' : '채점 이어 하기' };
  }
  const day = today(), step = nextStep({ recs: records, targets, dueN, day });
  if (step?.kind === 'review') return { ...step, label: '오답노트', title: `오늘 복습 ${dueN}문항`, detail: '복습할 날짜가 된 문항을 다시 풀고 틀린 이유를 확인하세요.', btn: '복습 시작' };
  const replay = replayStep(records, day);
  if (replay) return replay;
  if (step?.kind === 'goal') return { ...step, label: step.sub, title: `목표까지 ${step.gap}점`, detail: '한 과목에 집중해서 실전처럼 연습하세요.', btn: '한 과목 연습' };
  if (step?.kind === 'stale') return { ...step, label: step.sub, title: `${step.n}일 만의 연습`, detail: '지난 시험과 같은 과목으로 다시 시작하세요.', btn: '한 과목 연습' };
  return drillStep(history);
}

function runNext(n, rec) {
  if (n.kind === 'resume') {
    if (!pendingRun() || !isCurrent()) return go('setup');
    setSys(S.run.cfg?.sys);
    return go(S.run.queue.slice(S.run.i).some(q => q && !q.brk) ? 'exam' : 'score');
  }
  if (n.kind === 'review') return go('notes', { dueToday: true });
  if (n.kind === 'replay') return go('drill', { replayId: n.id });
  if (n.kind === 'drill') return go('drill', { count: n.count });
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
    store.set('cfg', { ...cfg, nsub: n.sub }); store.set('lastMode', 'naesin');
  } else {
    const choice = subjects[k]?.choices?.indexOf(rec?.choice);
    if (choice >= 0) cfg[k + 'C'] = choice;
    if (k) store.set('cfg', { ...cfg, sys, scope: 'one', subject: k, cpk: k });
    store.set('lastMode', 'suneung');
  }
  go('setup');
}

function sampleSheet() {
  // 홈의 예시 답안지에는 개인 답안과 무관한 고정 무늬만 그려요.
  const rows = [2, 4, 1, 3, 5, 2, 4, 1].map((v, i) => `<g transform="translate(0 ${80 + 24 * i})">
    <rect x="6" y="-3" width="8" height="5" fill="#142343"/>
    <text x="32" y="4" font-weight="700">${i + 1}</text>
    ${[1, 2, 3, 4, 5].map(k => `<g transform="translate(${39 + k * 24} 0)">
      <ellipse rx="7" ry="9" stroke="${v === k ? '#142343' : '#ed786b'}" stroke-width="1.4" fill="${v === k ? '#142343' : 'white'}"/>
      ${v === k ? '' : `<text y="3.5">${k}</text>`}</g>`).join('')}
    <path d="M20 12H178" stroke="#f2a199" stroke-width="${i === 4 ? 1.8 : .6}"/>
  </g>`).join('');
  return `<div class="learn-art" aria-hidden="true">
    <svg viewBox="0 0 300 276" focusable="false">
      <defs><linearGradient id="learn-ink" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#192547"/><stop offset=".22" stop-color="#4a5e84"/><stop offset=".32" stop-color="#253658"/><stop offset=".78" stop-color="#101c38"/><stop offset="1" stop-color="#09132d"/></linearGradient></defs>
      <rect x="28" y="38" width="194" height="286" rx="7" fill="#b9d7ff" transform="rotate(-7 125 145)"/>
      <g transform="translate(40 28) rotate(10 98 139)">
        <rect width="196" height="285" y="7" rx="6" fill="#15309c" opacity=".22"/>
        <rect width="196" height="285" rx="6" fill="#fffdf9"/>
        <text x="20" y="34" font-weight="900" fill="#142343" font-size="18">OMR 답안지</text>
        <path d="M132 17v18m5-18v18m8-18v18m5-18v18m5-18v18m9-18v18m5-18v18m5-18v18" stroke="#142343" stroke-width="2.5"/>
        <path d="M140 17v18m20-18v18m17-18v18" stroke="#142343"/>
        <path d="M20 265V49H178V265M45 49V265" stroke="#ef796e" fill="none" stroke-width="1.4"/>
        <rect x="20" y="48" width="158" height="20" fill="#e96860"/>
        <g text-anchor="middle" font-size="10" font-weight="600" fill="#db5b53">
          <text fill="white" y="61" x="32">번호</text><text fill="white" y="61" x="111">답 란</text>${rows}
        </g>
      </g>
      <g transform="translate(178 221) rotate(-59)">
        <rect x="9" y="-18" width="186" height="24" rx="10" fill="#0b1e54" opacity=".14"/>
        <path d="M0 0l18-7V7z" fill="#0f1830"/><path d="M11-6l21-6v24L11 6z" fill="#344765"/>
        <rect x="27" y="-12" width="176" height="24" rx="5" fill="url(#learn-ink)"/>
        <path d="M31-11v22m6-22v22m103-22v22" stroke="#7691be" stroke-width="2"/>
        <path d="M147-12v24" stroke="#fa8c76" stroke-width="6"/>
        <text x="51" y="3.8" font-size="9.3" font-weight="800" fill="#f9fcff" letter-spacing="1.2">MARKING DAY</text>
        <rect x="155" y="-10" width="44" height="4" rx="2" fill="#7990b5"/>
      </g>
    </svg>
  </div>`;
}

// 공부 탭과 같은 목록을 써요. 입력할 때 홈 전체를 다시 그리지 않아요.
function bindTasks() {
  const list = $('#task-list'), form = $('#task-add');
  function paint() {
    const items = todayTodos(), day = today();
    $('#task-count').textContent = items.length ? `${items.filter(x => x.done).length} / ${items.length}` : '';
    list.innerHTML = items.map((x, i) => `<label><input type="checkbox" data-i="${i}" ${x.done ? 'checked' : ''}>
      <span>${esc(x.t)}${x.min ? ' · ' + esc(x.min) + '분' : ''}</span></label>`).join('') ||
      '<p class="muted">오늘 끝낼 일 한 가지를 적어 보세요.</p>';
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
// 플러스 안내 한 줄: 상태(무료·체험 중·체험 끝)에 따라 문구가 바뀌어요. 플러스 이용 중이면 안 보여요
function plusBar() {
  const st = plusState(); if (st === 'pro') return '';
  const bar = (t, sub, em, cls = '', wait = false) => `<button class="plusbar${cls}" id="plusbar"${wait ? ' data-wait="1"' : ''}><span><b>${t}</b> ${sub}</span><em>${em}</em></button>`;
  const u = store.get('aiUse', { d: '', n: 0 }), usedToday = u.d === today() ? u.n : 0, waiting = !!store.get('plusWait', '');
  if (st === 'trial') {
    const d = trialDays();
    if (d <= 1) return bar('무료 체험이 곧 끝납니다', '끝나도 기록과 오답노트는 그대로 남습니다', waiting ? '1일 남음' : '출시 알림 받기', ' end', !waiting);
    return bar(`무료 체험 ${d}일 남음`, `오늘 마킹쌤 ${usedToday}/${PLUS_AI}번 · 성적 리포트 PDF 저장 가능`, '플러스 보기');
  }
  if (trialUsed() && !acct.hasCheckout()) return waiting ? bar('체험이 끝났습니다', '출시 알림을 신청해 두었습니다', '플러스 보기', ' end')
    : bar('체험이 끝났습니다', '기록은 그대로입니다. 정식 출시 때 알려 드리겠습니다.', '출시 알림 받기', ' end', true);
  const hit = capHits().total;
  const sub = hit ? `마킹쌤 한도(하루 ${AI_LIMIT}번)에 ${hit}번 막혔습니다 · 플러스는 하루 ${PLUS_AI}번` : `마킹쌤 하루 ${PLUS_AI}번 · 성적 리포트 PDF`;
  return bar('마킹데이 플러스', sub, canTrial() ? '7일 무료' : '자세히');
}
export function exams() {
  app.innerHTML = head('시험 일정') + `<div class="card"><p class="muted">모의고사·학력평가·내신 날짜를 넣으면 D-day를 세어 드립니다. 날짜는 학교·평가원 공지를 확인해 주세요.</p><div id="excal"></div></div>`;
  renderExamCalendar($('#excal'));
}
