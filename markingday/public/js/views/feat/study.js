// 마킹데이 기능 모듈: study (공부 관리)
// 화면: st-streak 연속 공부 · st-pomo 뽀모도로 · st-plan 주간 계획표 · st-wrongq 오답 복습 큐 · st-words 암기장 · st-report 주간 리포트
// 저장 키: st.streak st.pomoSet st.pomoRun st.pomoNext st.pomo st.plan st.review st.reviewLog st.words
export function register(api) {
  const { store, app, $, $$, esc, icon, head, toast, ask } = api;
  const { recs, wrongItems, studyLog, studyToday, today, addDays, dayDiff, hm, fmt, num, isObj, isDay, CIRCLED } = api;

  const SUBS = ['국어', '수학', '영어', '한국사', '탐구', '기타'];
  const DOW = '일월화수목금토';
  const uidS = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const circ = v => (v === '' || v == null ? '-' : /^[1-5]$/.test(String(v)) ? CIRCLED[v] : esc(v));
  const dObj = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const md = s => `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일`;
  const arr = k => { const v = store.get(k, []); return Array.isArray(v) ? v.filter(isObj) : []; };
  const obj = k => { const v = store.get(k, {}); return isObj(v) ? v : {}; };
  const subjOf = x => String(x.subject || x.subj || '기타');
  const curView = () => document.body.dataset.view;

  // ── 아이콘 ──
  api.addIcon('flame', '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.8.3 1.6 1 2.6 2 3.1C11 8.8 11 6 12 3z"/>');
  api.addIcon('tomato', '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 6V3.5M9 6.5l3 1.5 3-1.5"/><path d="M12 10v3.5l2 2"/>');
  api.addIcon('calweek', '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 3v3M16 3v3"/><path d="M7 14h2M11 14h2M15 14h2M7 17h2M11 17h2"/>');
  api.addIcon('repeat', '<path d="M17 2.5 20 5.5l-3 3"/><path d="M4 11.5v-1a5 5 0 0 1 5-5h11"/><path d="M7 21.5 4 18.5l3-3"/><path d="M20 12.5v1a5 5 0 0 1-5 5H4"/>');
  api.addIcon('book', '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/><path d="M9 7.5h7M9 11h5"/>');
  api.addIcon('chart2', '<path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6" rx="1"/><rect x="10.5" y="6" width="3" height="11" rx="1"/><rect x="15.5" y="13" width="3" height="4" rx="1"/>');

  // ── 공통: 공부 기록 (공부 탭 기록 + 뽀모도로 기록) ──
  const pomoLog = () => arr('st.pomo').filter(x => isDay(x.date) && Number.isFinite(+x.sec)).map(x => ({ ...x, sec: +x.sec }));
  const allLog = () => studyLog().map(x => ({ date: x.date, sec: x.sec, subject: subjOf(x) }))
    .concat(pomoLog().map(x => ({ date: x.date, sec: x.sec, subject: subjOf(x) })));
  function byDay(log = allLog()) { const m = {}; log.forEach(x => (m[x.date] = (m[x.date] || 0) + x.sec)); return m; }
  const todaySec = () => studyToday() + pomoLog().filter(x => x.date === today()).reduce((a, x) => a + x.sec, 0);
  const runningExtra = () => Math.max(0, studyToday() - studyLog().filter(x => x.date === today()).reduce((a, x) => a + x.sec, 0));
  // 주는 월요일부터 시작해요
  const weekStart = (s = today()) => addDays(s, -((dObj(s).getDay() + 6) % 7));

  api.addTool({ id: 'st-streak', view: 'st-streak', group: 'study', icon: 'flame', title: '연속 공부 기록', sub: '연속일·잔디·오늘 목표' });
  api.addTool({ id: 'st-pomo', view: 'st-pomo', group: 'study', icon: 'tomato', title: '뽀모도로 타이머', sub: '집중 25분, 쉬기 5분' });
  api.addTool({ id: 'st-plan', view: 'st-plan', group: 'study', icon: 'calweek', title: '주간 공부 계획표', sub: '요일별 목표와 실제 비교' });
  api.addTool({ id: 'st-wrongq', view: 'st-wrongq', group: 'study', icon: 'repeat', title: '오답 복습 큐', sub: '오늘 다시 볼 오답만 골라요' });
  api.addTool({ id: 'st-words', view: 'st-words', group: 'study', icon: 'book', title: '단어·개념 암기장', sub: '덱별 카드로 외워요' });
  api.addTool({ id: 'st-report', view: 'st-report', group: 'study', icon: 'chart2', title: '주간 공부 리포트', sub: '지난 7일 돌아보기' });

  // ═════════ 1. 연속 공부 기록 ═════════
  const STREAK_MIN = 600; // 10분 이상 공부한 날을 공부한 날로 쳐요
  const streakSet = () => { const s = obj('st.streak'); return { goal: Math.min(960, Math.max(10, num(s.goal) || 180)) }; };
  function streakCalc() {
    const m = byDay(), t = today();
    m[t] = todaySec();
    const ok = d => (m[d] || 0) >= STREAK_MIN;
    let cur = 0, d = ok(t) ? t : addDays(t, -1);
    while (ok(d)) { cur++; d = addDays(d, -1); }
    const days = Object.keys(m).filter(ok).sort();
    let best = 0, run = 0, prev = '';
    days.forEach(x => { run = prev && addDays(prev, 1) === x ? run + 1 : 1; best = Math.max(best, run); prev = x; });
    return { m, cur, best: Math.max(best, cur), todayOk: ok(t), total: days.length };
  }
  api.addView('st-streak', streakView, 'study');
  function streakView() {
    const { goal } = streakSet(), { m, cur, best, todayOk, total } = streakCalc(), t = today(), ts = m[t] || 0, gs = goal * 60;
    const pct = Math.min(100, Math.round((ts / gs) * 100));
    // 최근 12주: 이번 주 월요일에서 11주 전 월요일부터
    const start = addDays(weekStart(t), -77), cells = [];
    for (let i = 0; i < 84; i++) cells.push(addDays(start, i));
    const lv = s => (!s ? 0 : s < gs * 0.34 ? 1 : s < gs * 0.67 ? 2 : s < gs ? 3 : 4);
    const met30 = Array.from({ length: 30 }, (_, i) => addDays(t, -i)).filter(d => (m[d] || 0) >= gs).length;
    const months = [];
    for (let w = 0; w < 12; w++) { const d = cells[w * 7], p = w ? cells[(w - 1) * 7] : ''; months.push(!p || p.slice(5, 7) !== d.slice(5, 7) ? `${+d.slice(5, 7)}월` : ''); }
    app.innerHTML = head('연속 공부 기록', 'tools') + `
    <section class="grid4">
      <div class="tile"><span>연속 공부</span><b>${cur}<small>일</small></b></div>
      <div class="tile"><span>최장 기록</span><b>${best}<small>일</small></b></div>
      <div class="tile"><span>공부한 날</span><b>${total}<small>일</small></b></div>
      <div class="tile"><span>30일 중 목표 달성</span><b>${met30}<small>일</small></b></div>
    </section>
    <section class="two">
      <div class="card">
        <div class="ch"><h3>오늘 목표</h3><span class="st-badge ${ts >= gs ? 'ok' : ''}">${ts >= gs ? '달성' : `${pct}%`}</span></div>
        <p class="st-big">${hm(ts)} <small>/ ${hm(gs)}</small></p>
        <div class="meter st-meter"><i style="width:${pct}%"></i></div>
        <p class="muted st-note">${ts >= gs ? '오늘 목표를 채웠어요. 수고했어요.' : todayOk ? `목표까지 ${hm(gs - ts)} 남았어요.` : cur ? `오늘 10분만 공부해도 연속 ${cur + 1}일이 돼요.` : '오늘 10분 이상 공부하면 연속 기록이 시작돼요.'}</p>
        <form class="st-goalf" id="st-goalf">
          <label for="st-goal">하루 목표(분)</label>
          <div class="st-inl"><input id="st-goal" type="number" min="10" max="960" step="10" inputmode="numeric" value="${goal}"><button class="btn">저장</button></div>
          <div class="st-presets">${[60, 120, 180, 300, 480].map(v => `<button type="button" class="chipb ${v === goal ? 'on' : ''}" data-g="${v}" aria-pressed="${v === goal}">${hm(v * 60)}</button>`).join('')}</div>
        </form>
      </div>
      <div class="card">
        <div class="ch"><h3>최근 12주</h3><span class="muted st-sm">진할수록 목표에 가까워요</span></div>
        <div class="st-grass-wrap">
          <div class="st-gdays" aria-hidden="true">${['월', '', '수', '', '금', '', '일'].map(x => `<span>${x}</span>`).join('')}</div>
          <div class="st-gmain">
            <div class="st-gmonths" aria-hidden="true">${months.map(x => `<span>${x}</span>`).join('')}</div>
            <div class="st-grass" aria-label="최근 12주 공부 잔디">${cells.map(d => {
              const s = m[d] || 0, fut = d > t;
              return `<button type="button" class="st-g l${fut ? 'x' : lv(s)} ${d === t ? 'now' : ''}" data-d="${d}" ${fut ? 'disabled tabindex="-1"' : ''} aria-label="${md(d)} ${s ? hm(s) : '기록 없음'}"></button>`;
            }).join('')}</div>
          </div>
        </div>
        <div class="st-legend" aria-hidden="true"><span>적음</span>${[0, 1, 2, 3, 4].map(i => `<i class="st-g l${i}"></i>`).join('')}<span>목표 달성</span></div>
        <p class="st-gpick muted" id="st-gpick" aria-live="polite">칸을 누르면 그날 공부 시간이 보여요.</p>
      </div>
    </section>
    ${!total && !ts ? `<div class="card st-empty"><p>아직 공부 기록이 없어요. 공부 탭의 타이머나 뽀모도로로 시간을 재면 여기에 쌓여요.</p><div class="row"><button class="btn" data-go="study">공부 타이머</button><button class="btn pri" data-go="st-pomo">뽀모도로 시작</button></div></div>` : ''}
    <p class="muted st-foot">10분 이상 공부한 날을 공부한 날로 세요. 공부 탭 기록과 뽀모도로 기록을 합쳐서 계산해요.</p>`;
    const save = v => { store.set('st.streak', { goal: Math.min(960, Math.max(10, Math.round(num(v)) || 180)) }); streakView(); toast('하루 목표를 바꿨어요'); };
    $('#st-goalf').onsubmit = e => { e.preventDefault(); save($('#st-goal').value); };
    $$('[data-g]').forEach(b => b.onclick = () => save(b.dataset.g));
    $$('.st-grass [data-d]').forEach(b => b.onclick = () => {
      $$('.st-grass .sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel');
      const d = b.dataset.d, s = m[d] || 0;
      $('#st-gpick').textContent = `${md(d)}(${DOW[dObj(d).getDay()]}) · ${s ? hm(s) : '공부 기록 없음'}${s >= gs ? ' · 목표 달성' : ''}`;
    });
  }

  // ═════════ 2. 뽀모도로 타이머 ═════════
  const pset = () => { const s = obj('st.pomoSet'); return { focus: Math.min(120, Math.max(5, num(s.focus) || 25)), brk: Math.min(60, Math.max(1, num(s.brk) || 5)), long: Math.min(60, Math.max(5, num(s.long) || 15)), every: Math.min(8, Math.max(2, num(s.every) || 4)), subject: SUBS.includes(s.subject) ? s.subject : '수학', auto: !!s.auto }; };
  const prun = () => { const r = store.get('st.pomoRun', null); return isObj(r) && num(r.start) && num(r.dur) ? r : null; };
  const leftOf = r => (r.paused ? num(r.left) : r.dur - (Date.now() - r.start) / 1000);
  const PNAME = { focus: '집중', brk: '짧은 휴식', long: '긴 휴식' };
  let pTick = null, pDone = null; // pDone: 방금 끝난 단계 안내
  function pomoAdd(subject, sec, full) {
    if (sec < 60) return false;
    const l = arr('st.pomo'); l.push({ id: uidS(), date: today(), subject, sec: Math.round(sec), full: !!full, at: Date.now() });
    store.set('st.pomo', l.slice(-1500)); return true;
  }
  function pomoStart(phase, cycle) {
    const s = pset(), dur = (phase === 'focus' ? s.focus : phase === 'long' ? s.long : s.brk) * 60;
    store.set('st.pomoRun', { phase, subject: s.subject, start: Date.now(), dur, paused: false, left: dur, cycle: cycle || 1 });
  }
  function pomoQueue(phase, cycle, auto) {
    if (auto) pomoStart(phase, cycle);
    else { store.set('st.pomoRun', null); store.set('st.pomoNext', { phase, cycle }); }
  }
  // 타이머가 끝났는지 확인해요. 다른 화면에 있어도 3초마다 확인해서 알려 줘요.
  function pomoCheck() {
    const r = prun(); if (!r || r.paused || leftOf(r) > 0) return false;
    const s = pset();
    if (r.phase === 'focus') {
      pomoAdd(r.subject, r.dur, true);
      const nextPhase = r.cycle % s.every === 0 ? 'long' : 'brk';
      pDone = { t: `${r.subject} 집중 ${Math.round(r.dur / 60)}분을 마쳤어요`, s: nextPhase === 'long' ? `${s.long}분 길게 쉬어요.` : `${s.brk}분 쉬어요.` };
      pomoQueue(nextPhase, r.cycle, s.auto);
    } else {
      pDone = { t: '쉬는 시간이 끝났어요', s: '다음 집중을 시작해 볼까요?' };
      pomoQueue('focus', r.cycle + 1, s.auto);
    }
    flashTitle(pDone.t);
    if (curView() === 'st-pomo') pomoView(); else toast(`${pDone.t}. 뽀모도로에서 이어 가요`);
    return true;
  }
  let titleT = null, titleOrig = '';
  function flashTitle(msg) {
    if (!titleT) titleOrig = document.title;
    let n = 0; clearInterval(titleT);
    titleT = setInterval(() => { document.title = n % 2 ? titleOrig : `${msg} · ${titleOrig}`; if (++n > 11) { clearInterval(titleT); titleT = null; document.title = titleOrig; } }, 1000);
  }
  setInterval(() => { try { pomoCheck(); } catch {} }, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) try { pomoCheck(); } catch {} });

  api.addView('st-pomo', pomoView, 'study');
  function pomoView() {
    if (pomoCheck()) return; // 방금 끝났으면 pomoCheck가 이 화면을 다시 그렸어요
    const r = prun(), s = pset(), nx = store.get('st.pomoNext', null), t = today();
    const tl = pomoLog().filter(x => x.date === t), tSec = tl.reduce((a, x) => a + x.sec, 0), tCnt = tl.filter(x => x.full).length;
    const phase = r ? r.phase : (isObj(nx) && PNAME[nx.phase] ? nx.phase : 'focus'), cycle = r ? r.cycle : (isObj(nx) && num(nx.cycle)) || 1;
    const pname = PNAME[phase];
    const total = r ? r.dur : (phase === 'focus' ? s.focus : phase === 'long' ? s.long : s.brk) * 60;
    const subj = r?.subject || s.subject;
    app.innerHTML = head('뽀모도로', 'tools') + `
    ${pDone ? `<div class="st-alert" role="status"><div><b>${esc(pDone.t)}</b><span>${esc(pDone.s)}</span></div><button class="link" id="st-pdx">닫기</button></div>` : ''}
    <section class="two">
      <div class="card st-pomo ${phase !== 'focus' ? 'rest' : ''}">
        <div class="st-ptop"><span class="st-badge ${phase !== 'focus' ? 'ok' : ''}">${pname}</span><span class="muted st-sm">${cycle}번째 · ${s.every}번마다 긴 휴식</span></div>
        <div class="chips center st-psub" role="group" aria-label="과목">${SUBS.map(x => `<button class="chipb ${x === subj ? 'on' : ''}" data-ps="${x}" ${r ? 'disabled' : ''} aria-pressed="${x === subj}">${x}</button>`).join('')}</div>
        <div class="ring st-ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="rt"/><circle cx="60" cy="60" r="52" class="rp" id="st-prp" pathLength="100"/></svg>
          <div><strong id="st-pt">${fmt(Math.ceil(r ? Math.max(0, leftOf(r)) : total))}</strong><small>${r?.paused ? '멈춤' : r ? `${esc(r.subject)} ${pname} 중` : '시작을 눌러요'}</small></div></div>
        <div class="row center st-pbtns">
          ${!r ? `${phase !== 'focus' ? '<button class="btn" id="st-pskip">휴식 건너뛰기</button>' : ''}<button class="btn pri" id="st-pgo">${phase === 'focus' ? '집중 시작' : '휴식 시작'}</button>`
          : `<button class="btn" id="st-pstop">그만하기</button><button class="btn pri" id="st-ppause">${r.paused ? '이어서' : '일시정지'}</button>`}
        </div>
      </div>
      <div class="card">
        <div class="ch"><h3>오늘 뽀모도로</h3></div>
        <div class="st-kv"><div><span>완료</span><b>${tCnt}회</b></div><div><span>집중 시간</span><b>${hm(tSec)}</b></div></div>
        <div class="st-dots" aria-label="오늘 완료 ${tCnt}회">${tCnt ? Array.from({ length: Math.min(tCnt, 24) }, () => '<i></i>').join('') : '<span class="muted st-sm">아직 없어요. 첫 집중을 시작해 볼까요?</span>'}</div>
        ${tl.length ? `<div class="st-plist">${tl.slice(-6).reverse().map(x => `<div><span>${new Date(num(x.at) || Date.now()).toTimeString().slice(0, 5)} · ${esc(subjOf(x))}</span><b>${hm(x.sec)}${x.full ? '' : ' <small>중간 저장</small>'}</b></div>`).join('')}</div>` : ''}
        <details class="st-det" ${r ? '' : 'open'}><summary>시간 설정</summary>
          <form id="st-pset" class="st-psetf">
            <label>집중(분)<input name="focus" type="number" min="5" max="120" inputmode="numeric" value="${s.focus}"></label>
            <label>휴식(분)<input name="brk" type="number" min="1" max="60" inputmode="numeric" value="${s.brk}"></label>
            <label>긴 휴식(분)<input name="long" type="number" min="5" max="60" inputmode="numeric" value="${s.long}"></label>
            <label>긴 휴식 간격(회)<input name="every" type="number" min="2" max="8" inputmode="numeric" value="${s.every}"></label>
            <label class="st-chk"><input type="checkbox" name="auto" ${s.auto ? 'checked' : ''}> 끝나면 다음 단계 자동 시작</label>
            <div class="st-presets"><button type="button" class="chipb" data-pp="25,5">25 / 5</button><button type="button" class="chipb" data-pp="50,10">50 / 10</button><button type="button" class="chipb" data-pp="80,15">80 / 15</button></div>
            <button class="btn">설정 저장</button>
          </form>
        </details>
      </div>
    </section>
    <p class="muted st-foot">소리 없이 화면으로만 알려요. 다른 화면에 가거나 폰을 잠가도 시작한 시각 기준으로 시간이 맞게 흘러요. 뽀모도로 기록은 연속 공부·계획표·리포트에 함께 들어가요.</p>`;
    pDone && ($('#st-pdx').onclick = () => { pDone = null; pomoView(); });
    $$('[data-ps]').forEach(b => b.onclick = () => { store.set('st.pomoSet', { ...pset(), subject: b.dataset.ps }); pomoView(); });
    if (!r) {
      $('#st-pgo').onclick = () => { pDone = null; store.set('st.pomoNext', null); pomoStart(phase, cycle); pomoView(); };
      $('#st-pskip') && ($('#st-pskip').onclick = () => { pDone = null; store.set('st.pomoNext', { phase: 'focus', cycle: cycle + 1 }); pomoView(); });
    } else {
      $('#st-ppause').onclick = () => {
        const x = prun(); if (!x) return pomoView();
        if (x.paused) { x.start = Date.now() - (x.dur - num(x.left)) * 1000; x.paused = false; } else { x.left = Math.max(0, leftOf(x)); x.paused = true; }
        store.set('st.pomoRun', x); pomoView();
      };
      $('#st-pstop').onclick = async () => {
        const x = prun(); if (!x) return pomoView();
        const done = x.dur - Math.max(0, leftOf(x));
        if (x.phase === 'focus' && done >= 60) {
          if (!(await ask(`${hm(done)} 집중했어요. 여기까지 기록하고 멈출까요?`, '기록하고 멈추기', '계속하기'))) return;
          pomoAdd(x.subject, done, false); toast(`${x.subject} ${hm(done)} 기록했어요`);
        } else if (!(await ask('타이머를 멈출까요?', '멈추기', '계속하기'))) return;
        store.set('st.pomoRun', null); store.set('st.pomoNext', null); pDone = null; pomoView();
      };
    }
    $$('[data-pp]').forEach(b => b.onclick = () => { const [f, k] = b.dataset.pp.split(','); const fm = $('#st-pset'); fm.elements.focus.value = f; fm.elements.brk.value = k; });
    $('#st-pset').onsubmit = e => {
      e.preventDefault(); const f = e.target.elements;
      store.set('st.pomoSet', { ...pset(), focus: num(f.focus.value), brk: num(f.brk.value), long: num(f.long.value), every: num(f.every.value), auto: f.auto.checked });
      toast(r ? '설정을 저장했어요. 다음 단계부터 적용돼요' : '설정을 저장했어요'); pomoView();
    };
    const upd = () => {
      if (curView() !== 'st-pomo' || !$('#st-pt')) { clearInterval(pTick); pTick = null; return; }
      const x = prun(); if (!x) return;
      const left = Math.max(0, leftOf(x));
      $('#st-pt').textContent = fmt(Math.ceil(left));
      $('#st-prp').style.strokeDashoffset = String(100 - Math.min(100, ((x.dur - left) / x.dur) * 100));
      if (left <= 0) pomoCheck();
    };
    clearInterval(pTick); pTick = null;
    if (r) { pTick = setInterval(upd, 500); upd(); } else $('#st-prp').style.strokeDashoffset = '100';
  }

  // ═════════ 3. 주간 공부 계획표 ═════════
  // st.plan = { t: { 0(월)~6(일): { 과목: 분 } } } 매주 반복되는 계획이에요
  const planT = () => { const p = obj('st.plan'), t = isObj(p.t) ? p.t : {}, o = {}; for (let i = 0; i < 7; i++) { const d = isObj(t[i]) ? t[i] : {}; o[i] = {}; SUBS.forEach(s => { const v = Math.round(num(d[s])); if (v > 0) o[i][s] = Math.min(900, v); }); } return o; };
  let planDay = (dObj(today()).getDay() + 6) % 7, planOff = 0;
  const dName = i => DOW[(i + 1) % 7];
  api.addView('st-plan', planView, 'study');
  function planView() {
    const T = planT(), ws = addDays(weekStart(), planOff * 7), t = today(), log = allLog();
    const act = {}; // act[i][과목] = 초
    for (let i = 0; i < 7; i++) act[i] = {};
    log.forEach(x => { const i = Math.round((dObj(x.date) - dObj(ws)) / 864e5); if (i >= 0 && i < 7) { const s = SUBS.includes(x.subject) ? x.subject : '기타'; act[i][s] = (act[i][s] || 0) + x.sec; } });
    const sum = o => Object.values(o).reduce((a, v) => a + v, 0);
    const tgtW = s => Object.values(T).reduce((a, d) => a + (d[s] || 0), 0) * 60;
    const actW = s => Object.values(act).reduce((a, d) => a + (d[s] || 0), 0);
    const totT = SUBS.reduce((a, s) => a + tgtW(s), 0), totA = SUBS.reduce((a, s) => a + actW(s), 0);
    const hasPlan = totT > 0, pctOf = (a, b) => (b ? Math.round((a / b) * 100) : 0);
    const D = T[planDay];
    app.innerHTML = head('주간 공부 계획표', 'tools') + `
    <section class="card">
      <div class="st-wkh"><button class="iconbtn" id="st-wprev" aria-label="지난주">${icon('back')}</button><h3>${md(ws)} ~ ${md(addDays(ws, 6))}${planOff === 0 ? ' · 이번 주' : ''}</h3><button class="iconbtn" id="st-wnext" aria-label="다음 주" ${planOff >= 0 ? 'disabled' : ''}>${icon('arrow')}</button></div>
      ${hasPlan ? `<p class="st-big">${pctOf(totA, totT)}% <small>달성 · ${hm(totA)} / ${hm(totT)}</small></p><div class="meter st-meter"><i style="width:${Math.min(100, pctOf(totA, totT))}%"></i></div>` : '<p class="muted">아직 계획이 없어요. 아래에서 요일을 고르고 과목별 목표 시간을 적어 보세요.</p>'}
      <div class="st-week">${Array.from({ length: 7 }, (_, i) => {
        const d = addDays(ws, i), tg = sum(T[i]) * 60, ac = sum(act[i]), p = pctOf(ac, tg), fut = d > t;
        return `<button class="st-wd ${i === planDay ? 'on' : ''} ${d === t ? 'now' : ''}" data-pd="${i}" aria-pressed="${i === planDay}" aria-label="${dName(i)}요일, 목표 ${hm(tg)}, 실제 ${hm(ac)}">
          <span>${dName(i)}</span><em>${+d.slice(8)}</em>
          <div class="st-vbar"><i class="${tg && ac >= tg ? 'ok' : ''}" style="height:${tg ? Math.min(100, p) : ac ? 100 : 0}%"></i></div>
          <small>${tg ? (fut && !ac ? `${Math.round(tg / 60)}분` : `${p}%`) : ac ? '추가' : '-'}</small></button>`;
      }).join('')}</div>
    </section>
    <section class="two">
      <div class="card">
        <div class="ch"><h3>${dName(planDay)}요일 목표</h3><span class="muted st-sm">분 단위 · 매주 반복</span></div>
        <form id="st-pf" class="st-pf">${SUBS.map(s => `<label><span>${s}</span><input type="number" name="${s}" min="0" max="900" step="10" inputmode="numeric" value="${D[s] || ''}" placeholder="0" aria-label="${s} 목표 분"><em>${act[planDay][s] ? `실제 ${hm(act[planDay][s])}` : ''}</em></label>`).join('')}
          <div class="row"><button type="button" class="btn" id="st-pcopy">평일 모두에 복사</button><button class="btn pri">저장</button></div>
        </form>
      </div>
      <div class="card">
        <div class="ch"><h3>과목별 달성률</h3></div>
        ${hasPlan || totA ? SUBS.filter(s => tgtW(s) || actW(s)).map(s => {
          const tg = tgtW(s), ac = actW(s), p = pctOf(ac, tg);
          return `<div class="st-prow"><span>${s}</span><div class="meter st-meter ${tg && p < 50 && planOff < 0 ? 'warn' : ''}"><i style="width:${tg ? Math.min(100, p) : 100}%"></i></div><b>${tg ? `${p}%` : '계획 밖'}<small>${hm(ac)} / ${tg ? hm(tg) : '-'}</small></b></div>`;
        }).join('') : '<p class="muted">계획을 세우고 공부하면 과목별 달성률이 여기에 보여요.</p>'}
        ${hasPlan ? `<p class="muted st-note">${planNote(T, act, ws)}</p>` : ''}
      </div>
    </section>
    <p class="muted st-foot">실제 시간은 공부 탭 기록과 뽀모도로 기록을 합쳐서 계산해요. 지금 돌고 있는 공부 타이머는 저장한 뒤에 들어가요.</p>`;
    $('#st-wprev').onclick = () => { planOff--; planView(); };
    $('#st-wnext').onclick = () => { if (planOff < 0) { planOff++; planView(); } };
    $$('[data-pd]').forEach(b => b.onclick = () => { planDay = +b.dataset.pd; planView(); });
    const readF = () => { const f = $('#st-pf').elements, o = {}; SUBS.forEach(s => { const v = Math.round(num(f[s].value)); if (v > 0) o[s] = Math.min(900, v); }); return o; };
    const saveT = nt => store.set('st.plan', { t: nt });
    $('#st-pf').onsubmit = e => { e.preventDefault(); const nt = planT(); nt[planDay] = readF(); saveT(nt); toast(`${dName(planDay)}요일 목표를 저장했어요`); planView(); };
    $('#st-pcopy').onclick = async () => { const o = readF(); if (!(await ask('지금 적은 목표를 월~금 모두에 똑같이 넣을까요?', '복사하기'))) return; const nt = planT(); for (let i = 0; i < 5; i++) nt[i] = { ...o }; saveT(nt); toast('평일 목표를 똑같이 맞췄어요'); planView(); };
  }
  function planNote(T, act, ws) {
    const t = today(); let lag = null, lagV = 0;
    SUBS.forEach(s => { let tg = 0, ac = 0; for (let i = 0; i < 7; i++) if (addDays(ws, i) <= t) { tg += (T[i][s] || 0) * 60; ac += act[i][s] || 0; } if (tg - ac > lagV) { lagV = tg - ac; lag = s; } });
    return lag ? `오늘까지 기준으로 ${lag} 공부가 ${hm(lagV)} 밀려 있어요.` : '오늘까지 계획한 만큼 잘 지키고 있어요.';
  }

  // ═════════ 4. 오답 복습 큐 ═════════
  // st.review = { [오답 id]: { s: 단계(0~4), next: 'YYYY-MM-DD', n: 본 횟수, last } }, st.reviewLog = [{ d, ok, id }]
  const INT = [1, 3, 7, 14];
  const rv = () => obj('st.review');
  let wqSkip = [];
  function wqData() {
    const R = rv(), t = today();
    const open = wrongItems().filter(w => w.status === 'open');
    const items = open.map(w => { const r = isObj(R[w.id]) ? R[w.id] : null; return { w, r, s: r ? num(r.s) : 0, next: r && isDay(r.next) ? r.next : t, done: !!r && num(r.s) >= INT.length }; });
    const due = items.filter(x => !x.done && x.next <= t && !wqSkip.includes(x.w.id)).sort((a, b) => (a.next < b.next ? -1 : a.next > b.next ? 1 : a.s - b.s));
    return { open, items, due, mastered: items.filter(x => x.done).length, soon: items.filter(x => !x.done && x.next > t && dayDiff(x.next) <= 7).length };
  }
  api.addView('st-wrongq', wqView, 'study');
  function wqView() {
    const { open, items, due, mastered, soon } = wqData(), t = today();
    const lg = arr('st.reviewLog').filter(x => x.d === t), okN = lg.filter(x => x.ok).length;
    const cur = due[0];
    let body;
    if (!open.length) body = `<div class="card st-empty"><p>복습할 오답이 아직 없어요. 시험을 보고 채점하면 틀린 문제가 오답노트에 모이고, 여기서 간격을 두고 다시 볼 수 있어요.</p><div class="row"><button class="btn pri" data-go="setup">시험 보러 가기</button></div></div>`;
    else if (!cur) body = `<div class="card st-empty"><p><b>오늘 볼 오답을 다 봤어요.</b></p><p class="muted">${soon ? `앞으로 7일 안에 ${soon}문제가 다시 나와요.` : '당분간 다시 볼 문제가 없어요.'}${wqSkip.length ? ` 넘긴 문제가 ${wqSkip.length}개 있어요.` : ''}</p><div class="row"><button class="btn" data-go="notes">오답노트 열기</button>${wqSkip.length ? '<button class="btn pri" id="st-wqback">넘긴 문제 다시 보기</button>' : ''}</div></div>`;
    else {
      const w = cur.w, rec = w.rec;
      body = `<article class="card st-wq">
        <div class="st-wqh"><span class="st-badge">${esc(rec.subject || '')}</span><span class="muted st-sm">${esc(rec.title || '')} · ${esc(rec.date)}</span></div>
        <p class="st-wqq">${esc(w.q)}번 문제</p>
        ${w.unit ? `<p class="muted st-sm">단원: ${esc(w.unit)}</p>` : ''}
        <p class="st-wqtip">시험지나 문제집에서 이 문제를 다시 풀어 보고, 정답을 확인하세요.</p>
        <details class="st-det"><summary>정답 확인</summary>
          <div class="st-kv"><div><span>그때 내 답</span><b>${circ(w.a)}</b></div><div><span>정답</span><b class="st-okc">${circ(w.k)}</b></div></div>
          ${w.memo ? `<p class="st-memo">${esc(w.memo).replace(/\n/g, '<br>')}</p>` : ''}
        </details>
        <p class="muted st-sm">${cur.r ? `${cur.s + 1}번째 복습 · 이번에 맞히면 ${INT[cur.s] || 14}일 뒤에 다시 봐요` : '처음 하는 복습이에요 · 맞히면 1일 뒤에 다시 봐요'}</p>
        <div class="row st-wqbtn"><button class="btn st-bad" id="st-wqno">또 틀림</button><button class="btn pri" id="st-wqok">다시 맞힘</button></div>
        <button class="link st-skip" id="st-wqskip">오늘은 넘기기</button>
      </article>`;
    }
    app.innerHTML = head('오답 복습 큐', 'tools', `<button class="link" data-go="notes">오답노트</button>`) + `
    <section class="grid4">
      <div class="tile"><span>오늘 남은 복습</span><b>${due.length}<small>문제</small></b></div>
      <div class="tile"><span>오늘 복습함</span><b>${lg.length}<small>번 · 맞힘 ${okN}</small></b></div>
      <div class="tile"><span>7일 안에 다시</span><b>${soon}<small>문제</small></b></div>
      <div class="tile"><span>복습 졸업</span><b>${mastered}<small>/ ${items.length}</small></b></div>
    </section>
    <div aria-live="polite">${body}</div>
    <p class="muted st-foot">맞히면 1일 → 3일 → 7일 → 14일 간격으로 다시 보여 드려요. 14일 뒤에도 맞히면 복습을 졸업해요. 틀리면 내일 처음부터 다시 봐요. 오답노트 기록은 그대로 두고 복습 일정만 따로 저장해요.</p>`;
    $('#st-wqback') && ($('#st-wqback').onclick = () => { wqSkip = []; wqView(); });
    if (cur) {
      const mark = ok => {
        const R = rv(), prev = isObj(R[cur.w.id]) ? R[cur.w.id] : { s: 0, n: 0 };
        const s = ok ? Math.min(num(prev.s), INT.length - 1) : 0, ns = ok ? s + 1 : 0, gap = ok ? INT[s] : 1;
        R[cur.w.id] = { s: ns, next: addDays(today(), gap), n: num(prev.n) + 1, last: today() };
        store.set('st.review', R);
        const L = arr('st.reviewLog'); L.push({ d: today(), ok, id: cur.w.id }); store.set('st.reviewLog', L.slice(-1000));
        toast(ok ? (ns >= INT.length ? '이 문제는 복습을 졸업했어요' : `${gap}일 뒤에 다시 볼게요`) : '내일 다시 볼게요');
        wqView(); $('#st-wqok')?.focus();
      };
      $('#st-wqok').onclick = () => mark(true);
      $('#st-wqno').onclick = () => mark(false);
      $('#st-wqskip').onclick = () => { wqSkip.push(cur.w.id); wqView(); };
    }
  }

  // ═════════ 5. 단어·개념 암기장 ═════════
  // st.words = { decks: [{ id, name, cards: [{ id, f, b, box(0~5), ok, no, seen }] }], cur }
  const W = () => { const d = obj('st.words'); return { decks: Array.isArray(d.decks) ? d.decks.filter(x => isObj(x) && Array.isArray(x.cards)).map(x => ({ ...x, cards: x.cards.filter(isObj) })) : [], cur: String(d.cur || '') }; };
  const saveW = d => store.set('st.words', d);
  const known = c => num(c.box) >= 3;
  let wMode = 'list', wQueue = [], wFlip = false, wStat = { ok: 0, no: 0 }, keyAct = null;
  api.addView('st-words', wordsView, 'study');
  function wordsView() {
    keyAct = null;
    const data = W(), deck = data.decks.find(x => x.id === data.cur);
    if (!deck) wMode = 'list';
    if (wMode === 'study') return wordsStudy(deck);
    if (wMode === 'deck') return wordsDeck(deck);
    app.innerHTML = head('단어·개념 암기장', 'tools') + `
    <section class="card">
      <div class="ch"><h3>내 덱</h3><span class="muted st-sm">${data.decks.length}개</span></div>
      ${data.decks.length ? `<div class="st-decks">${data.decks.map(d => { const n = d.cards.length, k = d.cards.filter(known).length; return `<button class="st-deck" data-dk="${esc(d.id)}"><b>${esc(d.name)}</b><span>${n}장 · 외움 ${k}장</span><div class="meter st-meter"><i style="width:${n ? Math.round((k / n) * 100) : 0}%"></i></div></button>`; }).join('')}</div>`
        : '<p class="muted">아직 덱이 없어요. 과목이나 주제별로 덱을 만들어 보세요. 예: 영어 단어 1주차, 한국사 연도, 화학 개념.</p>'}
      <form class="st-inl st-mt" id="st-dnew"><input name="n" maxlength="30" placeholder="새 덱 이름" aria-label="새 덱 이름" required><button class="btn pri">덱 만들기</button></form>
    </section>
    <p class="muted st-foot">맞힌 카드는 뒤로 보내고, 모르는 카드는 몇 장 뒤에 다시 보여 드려요. 세 번 연속 맞히면 외운 카드로 쳐요. 공부 탭의 암기 카드와는 따로 저장돼요.</p>`;
    $$('[data-dk]').forEach(b => b.onclick = () => { const d = W(); d.cur = b.dataset.dk; saveW(d); wMode = 'deck'; wordsView(); });
    $('#st-dnew').onsubmit = e => { e.preventDefault(); const n = e.target.elements.n.value.trim(); if (!n) return; const d = W(); if (d.decks.length >= 50) return toast('덱은 50개까지 만들 수 있어요'); const id = uidS(); d.decks.push({ id, name: n.slice(0, 30), cards: [] }); d.cur = id; saveW(d); wMode = 'deck'; wordsView(); };
  }
  function wordsDeck(deck) {
    const n = deck.cards.length, k = deck.cards.filter(known).length, p = n ? Math.round((k / n) * 100) : 0;
    app.innerHTML = head(esc(deck.name), 'tools', `<button class="link" id="st-wl">덱 목록</button>`) + `
    <section class="card">
      <div class="st-kv"><div><span>카드</span><b>${n}장</b></div><div><span>외움</span><b>${k}장</b></div><div><span>진도</span><b>${p}%</b></div></div>
      <div class="meter st-meter"><i style="width:${p}%"></i></div>
      <div class="row st-mt"><button class="btn pri" id="st-wgo" ${n ? '' : 'disabled'}>외우기 시작</button>${n && k < n && k ? `<button class="btn" id="st-wgo2">아직 못 외운 것만 (${n - k})</button>` : ''}</div>
    </section>
    <section class="two">
      <div class="card">
        <div class="ch"><h3>카드 추가</h3></div>
        <form id="st-cadd" class="st-cadd"><label>앞면<input name="f" maxlength="120" placeholder="예: abandon" required></label><label>뒷면<textarea name="b" maxlength="400" rows="2" placeholder="예: 버리다, 포기하다" required></textarea></label><button class="btn pri">추가</button></form>
        <details class="st-det"><summary>여러 장 한 번에 넣기</summary>
          <form id="st-cbulk"><textarea name="t" rows="5" aria-label="여러 장 넣기" placeholder="한 줄에 하나씩, 앞과 뒤를 - 또는 탭으로 나눠요&#10;abandon - 버리다&#10;임진왜란 - 1592년"></textarea><button class="btn st-mt">한 번에 추가</button></form>
        </details>
      </div>
      <div class="card">
        <div class="ch"><h3>카드 목록</h3><button class="link danger" id="st-ddel">덱 지우기</button></div>
        ${n ? `<input id="st-cfind" type="search" placeholder="카드 찾기" aria-label="카드 찾기"><ul class="st-clist" id="st-clist">${deck.cards.slice().reverse().map(c => `<li data-txt="${esc((c.f + ' ' + c.b).toLowerCase())}"><div><b>${esc(c.f)}</b><span>${esc(c.b)}</span></div><em class="${known(c) ? 'ok' : ''}">${known(c) ? '외움' : `${num(c.box)}/3`}</em><button class="st-x" data-cdel="${esc(c.id)}" aria-label="${esc(c.f)} 카드 지우기">×</button></li>`).join('')}</ul>` : '<p class="muted">카드가 없어요. 앞면과 뒷면을 적어 추가해 보세요.</p>'}
      </div>
    </section>`;
    const upd = fn => { const d = W(), dk = d.decks.find(x => x.id === deck.id); if (!dk) return; fn(dk); saveW(d); wordsDeck(dk); };
    $('#st-wl').onclick = () => { wMode = 'list'; wordsView(); };
    const begin = onlyLeft => { const cs = (W().decks.find(x => x.id === deck.id)?.cards || []).filter(c => !onlyLeft || !known(c)); wQueue = cs.sort((a, b) => num(a.box) - num(b.box) || num(a.seen) - num(b.seen)).map(c => c.id); wFlip = false; wStat = { ok: 0, no: 0 }; wMode = 'study'; wordsView(); };
    $('#st-wgo').onclick = () => begin(false);
    $('#st-wgo2') && ($('#st-wgo2').onclick = () => begin(true));
    $('#st-cadd').onsubmit = e => {
      e.preventDefault(); const f = e.target.elements.f.value.trim(), b = e.target.elements.b.value.trim(); if (!f || !b) return;
      if (n >= 2000) return toast('한 덱에 2000장까지 넣을 수 있어요');
      upd(dk => dk.cards.push({ id: uidS(), f, b, box: 0, ok: 0, no: 0, seen: 0 })); $('#st-cadd [name=f]').focus(); toast('카드를 추가했어요');
    };
    $('#st-cbulk').onsubmit = e => {
      e.preventDefault();
      const lines = e.target.elements.t.value.split('\n').map(l => { const m = l.match(/^(.+?)(?:\t| - | – |-)(.+)$/); return m ? [m[1].trim(), m[2].trim()] : null; }).filter(p => p && p[0] && p[1]);
      if (!lines.length) return toast('앞과 뒤를 - 로 나눈 줄이 없어요');
      const room = Math.max(0, 2000 - n), add = lines.slice(0, room);
      upd(dk => add.forEach(p => dk.cards.push({ id: uidS(), f: p[0].slice(0, 120), b: p[1].slice(0, 400), box: 0, ok: 0, no: 0, seen: 0 })));
      toast(`${add.length}장을 추가했어요`);
    };
    $('#st-ddel').onclick = async () => { if (!(await ask(`'${deck.name}' 덱과 카드 ${n}장을 모두 지울까요?`, '지우기'))) return; const d = W(); d.decks = d.decks.filter(x => x.id !== deck.id); d.cur = ''; saveW(d); wMode = 'list'; wordsView(); };
    $('#st-clist') && ($('#st-clist').onclick = async e => { const b = e.target.closest('[data-cdel]'); if (!b) return; if (!(await ask('이 카드를 지울까요?', '지우기'))) return; upd(dk => (dk.cards = dk.cards.filter(c => c.id !== b.dataset.cdel))); });
    $('#st-cfind') && ($('#st-cfind').oninput = e => { const q = e.target.value.trim().toLowerCase(); $$('#st-clist li').forEach(li => (li.hidden = !!q && !li.dataset.txt.includes(q))); });
  }
  function wordsStudy(deck) {
    const byId = Object.fromEntries(deck.cards.map(c => [c.id, c]));
    wQueue = wQueue.filter(id => byId[id]);
    const total = wStat.ok + wStat.no;
    if (!wQueue.length) {
      app.innerHTML = head(esc(deck.name), 'tools') + `<section class="card st-empty"><p><b>한 바퀴 끝났어요.</b></p><div class="st-kv"><div><span>맞힘</span><b>${wStat.ok}</b></div><div><span>모름</span><b>${wStat.no}</b></div><div><span>외운 카드</span><b>${deck.cards.filter(known).length}/${deck.cards.length}</b></div></div><div class="row st-mt"><button class="btn" id="st-wback">덱으로</button><button class="btn pri" id="st-wagain">한 번 더</button></div></section>`;
      $('#st-wback').onclick = () => { wMode = 'deck'; wordsView(); };
      $('#st-wagain').onclick = () => { wQueue = deck.cards.slice().sort((a, b) => num(a.box) - num(b.box)).map(c => c.id); wStat = { ok: 0, no: 0 }; wFlip = false; wordsView(); };
      return;
    }
    const c = byId[wQueue[0]], all = deck.cards.length, k = deck.cards.filter(known).length;
    app.innerHTML = head(esc(deck.name), 'tools', `<button class="link" id="st-wend">그만하기</button>`) + `
    <div class="st-wprog"><span class="muted st-sm">남은 카드 ${wQueue.length}장 · 이번에 ${total}장 중 ${wStat.ok}장 맞힘</span><span class="muted st-sm">외움 ${k}/${all}</span></div>
    <div class="meter st-meter"><i style="width:${all ? Math.round((k / all) * 100) : 0}%"></i></div>
    <button class="card st-flash ${wFlip ? 'back' : ''}" id="st-flip" aria-live="polite">
      <span class="muted st-sm">${wFlip ? '뒷면' : '앞면'}</span>
      <b>${esc(wFlip ? c.b : c.f).replace(/\n/g, '<br>')}</b>
      ${wFlip ? `<small class="muted">${esc(c.f)}</small>` : '<small class="muted">눌러서 뒤집기</small>'}
    </button>
    <div class="row st-wqbtn">${wFlip ? '<button class="btn st-bad" id="st-wno">모름</button><button class="btn pri" id="st-wok">맞힘</button>' : '<button class="btn pri" id="st-wshow">뒷면 보기</button>'}</div>
    <p class="muted st-foot st-kbd">키보드: 스페이스로 뒤집기, ← 모름, → 맞힘</p>`;
    const flip = () => { wFlip = !wFlip; wordsView(); $('#st-flip')?.focus(); };
    const mark = ok => {
      const d = W(), dk = d.decks.find(x => x.id === deck.id), cc = dk?.cards.find(x => x.id === c.id); if (!cc) return;
      cc.seen = Date.now(); wQueue.shift();
      if (ok) { cc.ok = num(cc.ok) + 1; cc.box = Math.min(5, num(cc.box) + 1); wStat.ok++; }
      else { cc.no = num(cc.no) + 1; cc.box = 0; wStat.no++; wQueue.splice(Math.min(3, wQueue.length), 0, cc.id); }
      saveW(d); wFlip = false; wordsView(); $('#st-flip')?.focus();
    };
    $('#st-flip').onclick = flip;
    $('#st-wshow') && ($('#st-wshow').onclick = flip);
    $('#st-wok') && ($('#st-wok').onclick = () => mark(true));
    $('#st-wno') && ($('#st-wno').onclick = () => mark(false));
    $('#st-wend').onclick = () => { wMode = 'deck'; wordsView(); };
    keyAct = { flip, mark };
  }
  document.addEventListener('keydown', e => {
    if (curView() !== 'st-words' || wMode !== 'study' || !keyAct || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(input|textarea|select)$/i.test(e.target?.tagName || '') || document.querySelector('.dlg')) return;
    if (e.key === ' ' && e.target?.tagName !== 'BUTTON') { e.preventDefault(); keyAct.flip(); }
    else if (e.key === 'ArrowRight' && wFlip) { e.preventDefault(); keyAct.mark(true); }
    else if (e.key === 'ArrowLeft' && wFlip) { e.preventDefault(); keyAct.mark(false); }
  });

  // ═════════ 6. 주간 공부 리포트 ═════════
  api.addView('st-report', reportView, 'study');
  function reportView() {
    const t = today(), a0 = addDays(t, -6), b0 = addDays(t, -13), b1 = addDays(t, -7);
    const inR = (d, s, e) => d >= s && d <= e, log = allLog();
    const L1 = log.filter(x => inR(x.date, a0, t)), L0 = log.filter(x => inR(x.date, b0, b1));
    const run = runningExtra();
    if (run >= 30) L1.push({ date: t, sec: run, subject: store.get('studyRun', null)?.subject || '기타' });
    const s1 = L1.reduce((a, x) => a + x.sec, 0), s0 = L0.reduce((a, x) => a + x.sec, 0);
    const bySub = {}; L1.forEach(x => (bySub[x.subject] = (bySub[x.subject] || 0) + x.sec));
    const subs = Object.entries(bySub).sort((a, b) => b[1] - a[1]);
    const R = recs(), e1 = R.filter(r => inR(r.date, a0, t)), e0 = R.filter(r => inR(r.date, b0, b1));
    const notes = obj('notes'), solved = (s, e) => Object.values(notes).filter(n => isObj(n) && isDay(n.solved) && inR(n.solved, s, e)).length;
    const rl = arr('st.reviewLog'), rev = (s, e) => rl.filter(x => isDay(x.d) && inR(x.d, s, e)).length;
    const o1 = solved(a0, t), o0 = solved(b0, b1), r1 = rev(a0, t), r0 = rev(b0, b1);
    const days = Array.from({ length: 7 }, (_, i) => addDays(a0, i)), dm = byDay(L1), dmax = Math.max(1, ...days.map(d => dm[d] || 0));
    const studied = days.filter(d => (dm[d] || 0) >= STREAK_MIN).length;
    const diff = s1 - s0, top = subs[0]?.[0];
    let line;
    if (!s1 && !s0 && !e1.length) line = '지난 7일 동안 기록이 없어요. 오늘 25분부터 시작해 볼까요?';
    else if (!s0) line = `지난 7일 동안 ${hm(s1)} 공부했어요. 다음 주부터는 지난주와 비교해 드릴게요.`;
    else if (Math.abs(diff) < 600) line = `지난주와 비슷하게 ${hm(s1)} 공부했어요. 꾸준히 이어 가고 있어요.`;
    else if (diff > 0) line = `지난주보다 ${hm(diff)} 더 공부했어요. ${Math.round((diff / s0) * 100)}% 늘었어요.`;
    else line = `지난주보다 ${hm(-diff)} 덜 공부했어요.${top ? ` 이번 주는 ${top}에 가장 많이 썼어요.` : ''} 계획을 다시 세워 볼까요?`;
    const cmpN = (a, b, u) => `<small class="st-cmp ${a > b ? 'up' : a < b ? 'down' : ''}">${a === b ? '지난주와 같음' : `지난주 ${b}${u}`}</small>`;
    app.innerHTML = head('주간 공부 리포트', 'tools') + `
    <section class="card st-sum"><span class="muted st-sm">${md(a0)} ~ ${md(t)} · 지난 7일</span><p>${esc(line)}</p></section>
    <section class="grid4 st-rtiles">
      <div class="tile"><span>공부 시간</span><b>${hm(s1)}</b><small class="st-cmp ${s1 > s0 ? 'up' : s1 < s0 ? 'down' : ''}">지난주 ${hm(s0)}</small></div>
      <div class="tile"><span>공부한 날</span><b>${studied}<small>/ 7일</small></b><small class="st-cmp">10분 이상 공부한 날</small></div>
      <div class="tile"><span>본 시험</span><b>${e1.length}<small>회</small></b>${cmpN(e1.length, e0.length, '회')}</div>
      <div class="tile"><span>오답 정리 · 복습</span><b>${o1}<small>개 · ${r1}번</small></b><small class="st-cmp">지난주 ${o0}개 · ${r0}번</small></div>
    </section>
    <section class="two">
      <div class="card">
        <div class="ch"><h3>과목 비율</h3></div>
        ${subs.length ? subs.map(([s, v]) => { const p = Math.round((v / Math.max(1, s1)) * 100); return `<div class="st-prow"><span>${esc(s)}</span><div class="meter st-meter"><i style="width:${p}%"></i></div><b>${p}%<small>${hm(v)}</small></b></div>`; }).join('') : '<p class="muted">지난 7일 공부 기록이 없어요. 공부 탭 타이머나 뽀모도로로 시간을 재 보세요.</p>'}
      </div>
      <div class="card">
        <div class="ch"><h3>날짜별 공부 시간</h3></div>
        <div class="bars st-bars">${days.map(d => `<div class="barc" title="${md(d)} ${hm(dm[d] || 0)}" aria-label="${md(d)} ${hm(dm[d] || 0)}"><i style="height:${Math.round(((dm[d] || 0) / dmax) * 100)}%"></i><span>${DOW[dObj(d).getDay()]}</span></div>`).join('')}</div>
        ${e1.length ? `<h3 class="st-mt">본 시험</h3><div class="st-plist">${e1.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 6).map(r => `<div><span>${esc(r.date.slice(5))} · ${esc(r.subject || '')} ${esc(r.title || '')}</span><b>${num(r.score)}<small>/${num(r.max)}</small></b></div>`).join('')}</div>` : ''}
      </div>
    </section>
    <section class="quick st-next">
      <button class="qa" data-go="st-plan">${icon('calweek')}<b>이번 주 계획 세우기</b><span>요일별 목표 시간을 정해요</span></button>
      <button class="qa" data-go="st-wrongq">${icon('repeat')}<b>오답 복습</b><span>오늘 다시 볼 문제를 풀어요</span></button>
      <button class="qa" data-go="st-pomo">${icon('tomato')}<b>뽀모도로 시작</b><span>25분만 집중해요</span></button>
    </section>
    <p class="muted st-foot">공부 시간은 공부 탭 기록과 뽀모도로 기록을 합친 값이에요. 오답 정리는 오답노트에서 해결로 바꾼 문제 수, 복습은 오답 복습 큐에서 본 횟수예요.</p>`;
  }
}
