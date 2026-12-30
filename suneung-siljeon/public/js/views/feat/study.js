import {rawStudyLedger,appendStudyLedger} from '../../lib/study-ledger.js';
import { pomoLeft, pomoId, pausePomo, resumePomo, pomoRows } from '../../lib/pomo-clock.js';
import { accountGuard } from '../../lib/account-task.js';
// 수능실전 기능 모듈: study (공부 관리 1)
// 화면: st-streak 연속 공부 · st-pomo 뽀모도로 · st-plan 주간 계획표 (암기장·주간 리포트는 study3.js)
// 저장 키: st.streak st.pomoSet st.pomoRun st.pomoNext st.pomo st.plan
export function register(api) {
  const { store, app, $, $$, esc, icon, head, toast, ask } = api;
  const { studyLog, studyToday, today, addDays, hm, fmt, num, isObj, isDay, shortDay } = api;

  const SUBS = ['국어', '수학', '영어', '한국사', '탐구', '기타'];
  const DOW = '일월화수목금토';
  const newId = api.newId;
  const dObj = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const arr = k => { const v = store.get(k, []); return Array.isArray(v) ? v.filter(isObj) : []; };
  const obj = k => { const v = store.get(k, {}); return isObj(v) ? v : {}; };
  const subjOf = x => String(x.subject || x.subj || '기타');
  const curView = () => document.body.dataset.view;
  const quietExam = () => ['exam','score'].includes(curView());

  // ── 아이콘 ──
  api.addIcon('flame', '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.8.3 1.6 1 2.6 2 3.1C11 8.8 11 6 12 3z"/>');
  api.addIcon('tomato', '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 6V3.5M9 6.5l3 1.5 3-1.5"/><path d="M12 10v3.5l2 2"/>');
  api.addIcon('calweek', '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 3v3M16 3v3"/><path d="M7 14h2M11 14h2M15 14h2M7 17h2M11 17h2"/>');

  // ── 공통: 공부 기록 (공부 탭 기록 + 뽀모도로 기록) ──
  const pomoLog = () => api.studyEvidence?api.studyEvidence()[1].rows:arr('st.pomo').filter(x => isDay(x.date) && Number.isFinite(+x.sec)).map(x => ({ ...x, sec: +x.sec }));
  const allLog = () => api.studyActivityRows?api.studyActivityRows():studyLog().map(x => ({ date: x.date, sec: x.sec, subject: subjOf(x) }))
    .concat(pomoLog().map(x => ({ date: x.date, sec: x.sec, subject: subjOf(x) })), api.liveStudyRows());
  function byDay(log = allLog()) { const m = {}; log.forEach(x => (m[x.date] = (m[x.date] || 0) + x.sec)); return m; }
  const todaySec = () => studyToday(); // 뽀모도로 포함
  // 주는 월요일부터 시작해요
  const weekStart = (s = today()) => addDays(s, -((dObj(s).getDay() + 6) % 7));

  api.addTool({ id: 'st-streak', view: 'st-streak', group: 'study', icon: 'flame', title: '연속 공부 기록', sub: '연속일·잔디·오늘 목표' });
  api.addTool({ id: 'st-pomo', view: 'st-pomo', group: 'study', icon: 'tomato', title: '뽀모도로', sub: '집중과 쉬는 시간 반복' });
  api.addTool({ id: 'st-plan', view: 'st-plan', group: 'study', icon: 'calweek', title: '주간 공부 계획표', sub: '요일별 목표와 실제 비교' });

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
    return { m, cur, best: Math.max(best, cur), todayOk: ok(t), total: days.length,gap:d };
  }
  api.addView('st-streak', streakView, 'study');
  function streakView() {
    const { goal } = streakSet(), { m, cur, best, todayOk, total, gap } = streakCalc(), t = today(), ts = m[t] || 0, gs = goal * 60;
    const coverage=api.studyCoverage?.('',t),unknown=d=>d<=t&&!!coverage?.unknown(d),todayUnknown=unknown(t),currentUnknown=(todayUnknown&&!todayOk)||unknown(gap);
    const count=(n,incomplete)=>incomplete?(n?`확인 ${n}<small>일</small>`:'미확인'):`${n}<small>일</small>`;
    const pct = Math.min(100, Math.round((ts / gs) * 100));
    // 최근 12주: 이번 주 월요일에서 11주 전 월요일부터
    const start = addDays(weekStart(t), -77), cells = [];
    for (let i = 0; i < 84; i++) cells.push(addDays(start, i));
    const lv = s => (!s ? 0 : s < gs * 0.34 ? 1 : s < gs * 0.67 ? 2 : s < gs ? 3 : 4);
    const monthDays=Array.from({length:30},(_,i)=>addDays(t,-i)),met30=monthDays.filter(d=>(m[d]||0)>=gs).length,monthUnknown=monthDays.some(d=>unknown(d)&&(m[d]||0)<gs);
    const months = [];
    for (let w = 0; w < 12; w++) { const d = cells[w * 7], p = w ? cells[(w - 1) * 7] : ''; months.push(!p || p.slice(5, 7) !== d.slice(5, 7) ? `${+d.slice(5, 7)}월` : ''); }
    const none = !total && !ts&&!coverage?.incomplete; // 기록이 없으면 0만 있는 칸과 빈 잔디는 그리지 않아요
    app.innerHTML = head('연속 공부 기록', 'tools') + `
    ${none ? '' : `<section class="grid4">
      <div class="tile"><span>연속 공부</span><b>${count(cur,currentUnknown)}</b></div>
      <div class="tile"><span>최장 기록</span><b>${count(best,coverage?.incomplete)}</b></div>
      <div class="tile"><span>공부한 날</span><b>${count(total,coverage?.incomplete)}</b></div>
      <div class="tile"><span>30일 중 목표 달성</span><b>${count(met30,monthUnknown)}</b></div>
    </section>`}
    ${coverage?.incomplete?'<p class="muted" role="status">공부 기록 일부 미확인 · 확인된 연속일과 시간만 표시합니다. <button class="link" data-go="lf-backup">원본 확인</button></p>':''}
    <section class="two">
      <div class="card">
        <div class="ch"><h3>오늘 목표</h3><span class="st-badge ${ts >= gs ? 'ok' : ''}">${ts>=gs?'달성':todayUnknown?'미확인':`${pct}%`}</span></div>
        <p class="st-big">${todayUnknown?(ts?'확인 '+hm(ts):'시간 미확인'):hm(ts)} <small>/ ${hm(gs)}</small></p>
        <div class="meter st-meter"><i style="width:${pct}%"></i></div>
        <p class="muted st-note">${ts >= gs ? '오늘 목표를 달성했습니다.' : todayUnknown||currentUnknown?'공부 기록 일부를 확인할 때까지 남은 시간과 연속일 예측을 보류합니다.':todayOk ? `목표까지 ${hm(gs - ts)} 남았습니다.` : cur ? `오늘 10분만 공부해도 연속 ${cur + 1}일이 됩니다.` : '오늘 10분 이상 공부하면 연속 기록이 시작됩니다.'}</p>
        <form class="st-goalf" id="st-goalf">
          <label for="st-goal">하루 목표(분)</label>
          <div class="st-inl"><input id="st-goal" type="number" min="10" max="960" step="1" inputmode="numeric" value="${goal}"><button class="btn">저장</button></div>
          <div class="st-presets">${[60, 120, 180, 300, 480].map(v => `<button type="button" class="chipb ${v === goal ? 'on' : ''}" data-g="${v}" aria-pressed="${v === goal}">${hm(v * 60)}</button>`).join('')}</div>
        </form>
      </div>
      ${none ? '<div class="card st-empty"><p>아직 공부 기록이 없습니다.</p><div class="row"><button class="btn pri" data-go="study">공부 타이머 열기</button></div></div>' : `<div class="card">
        <div class="ch"><h3>최근 12주</h3><span class="muted st-sm">진할수록 목표에 가까움</span></div>
        <div class="st-grass-wrap">
          <div class="st-gdays" aria-hidden="true">${['월', '', '수', '', '금', '', '일'].map(x => `<span>${x}</span>`).join('')}</div>
          <div class="st-gmain">
            <div class="st-gmonths" aria-hidden="true">${months.map(x => `<span>${x}</span>`).join('')}</div>
            <div class="st-grass" aria-label="최근 12주 공부 잔디">${cells.map(d => {
              const s = m[d] || 0, fut = d > t;
              return `<button type="button" class="st-g l${fut ? 'x' : lv(s)} ${d === t ? 'now' : ''}" data-d="${d}" ${fut ? 'disabled tabindex="-1"' : ''} aria-label="${shortDay(d)} ${unknown(d)?(s?'확인 '+hm(s):'시간 미확인'):s ? hm(s) : '기록 없음'}">${unknown(d)?'?':''}</button>`;
            }).join('')}</div>
          </div>
        </div>
        <div class="st-legend" aria-hidden="true"><span>적음</span>${[0, 1, 2, 3, 4].map(i => `<i class="st-g l${i}"></i>`).join('')}<span>목표 달성</span></div>
        <p class="st-gpick muted" id="st-gpick" aria-live="polite">칸을 누르면 그날 공부 시간이 보입니다.</p>
      </div>`}
    </section>
    <p class="muted st-foot">10분 이상 공부한 날을 공부한 날로 계산합니다.</p>`;
    const save = v => { store.set('st.streak', { goal: Math.min(960, Math.max(10, Math.round(num(v)) || 180)) }); streakView(); toast('하루 목표를 바꿨습니다.'); };
    $('#st-goalf').onsubmit = e => { e.preventDefault(); save($('#st-goal').value); };
    $$('[data-g]').forEach(b => b.onclick = () => save(b.dataset.g));
    $$('.st-grass [data-d]').forEach(b => b.onclick = () => {
      $$('.st-grass .sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel');
      const d = b.dataset.d, s = m[d] || 0;
      $('#st-gpick').textContent = `${shortDay(d)}(${DOW[dObj(d).getDay()]}) · ${unknown(d)?(s?'확인 '+hm(s):'시간 미확인'):s?hm(s):'공부 기록 없음'}${s >= gs ? ' · 목표 달성' : ''}`;
    });
  }

  // ═════════ 2. 뽀모도로 타이머 ═════════
  // 뽀모도로 기록에는 지우기 단추가 없어서 한도에 닿으면 타이머가 '저장 대기'에서 풀리지 않아요.
  // 5000개면 하루 10번씩 1년 넘게 들어가고, 계정의 한 항목 한도(1MB) 안이에요
  const POMO_MAX = 5000;
  const pset = () => { const s = obj('st.pomoSet'); return { focus: Math.min(120, Math.max(5, num(s.focus) || 25)), brk: Math.min(60, Math.max(1, num(s.brk) || 5)), long: Math.min(60, Math.max(5, num(s.long) || 15)), every: Math.min(8, Math.max(2, num(s.every) || 4)), subject: SUBS.includes(s.subject) ? s.subject : '수학', auto: !!s.auto }; };
  const prun = () => { const r = store.get('st.pomoRun', null); return isObj(r) && num(r.start) && num(r.dur) ? r : null; };
  const leftOf = r => pomoLeft(r);
  const PNAME = { focus: '집중', brk: '짧은 휴식', long: '긴 휴식' };
  let pTick = null, pDone = null;
  const studying = () => { const m = api.otherTimer('pomo'); if (m) toast(m); return !!m; };
  const newRun = (phase, cycle) => {
    const s = pset(), dur = (phase === 'focus' ? s.focus : phase === 'long' ? s.long : s.brk) * 60;
    return { sid: newId(), phase, subject: s.subject, start: Date.now(), dur, days: {}, paused: false, left: dur, cycle: cycle || 1 };
  };
  function pomoStart(phase, cycle) {
    const result = store.restore([['md.st.pomoRun', JSON.stringify(newRun(phase, cycle))], ['md.st.pomoNext', 'null']], { flushMemory: false });
    if (!result.ok) toast('타이머를 시작하지 못했습니다. 저장 공간을 확보해 주세요.');
    return result.ok;
  }
  function transition(pending) {
    if (pending.stop) return { run: null, next: null };
    if (pending.auto && !quietExam() && !(pending.phase === 'focus' && studying())) return { run: newRun(pending.phase, pending.cycle), next: null };
    return { run: null, next: { phase: pending.phase, cycle: pending.cycle } };
  }
  // 순공 기록과 다음 단계가 모두 기기에 남은 경우에만 타이머를 넘겨요.
  function finishPomo(r, pending) {
    const frozen = pausePomo(r, pending.at), rows = r.phase === 'focus' ? pomoRows(frozen, pending.full, pending.at) : [];
    const { run, next } = transition(pending), entries = [['md.st.pomoRun', JSON.stringify(run)], ['md.st.pomoNext', JSON.stringify(next)]];
    const raw=rows.length?rawStudyLedger(store,'st.pomo'):[],nextRows=appendStudyLedger(raw,rows,POMO_MAX);
    if(nextRows&&nextRows.length!==raw.length)entries.unshift(['md.st.pomo',JSON.stringify(nextRows)]);
    if (!nextRows||!store.restore(entries, { flushMemory: false }).ok) {
      store.set('st.pomoRun', { ...frozen, pendingSave: pending });
      if (!quietExam()) toast('집중 기록을 아직 저장하지 못했습니다. 집중 기록 원본과 기록 한도·저장 공간을 확인한 뒤 다시 저장해 주세요.');
      if (curView() === 'st-pomo') pomoView();
      return false;
    }
    if (pending.stop) { pDone = null; if (rows.length && !quietExam()) toast(`${r.subject} ${hm(rows.reduce((s,x)=>s+x.sec,0))} 기록했습니다.`); }
    else {
      const s = pset();
      pDone = r.phase === 'focus' ? { t: `${r.subject} 집중 ${Math.round(r.dur / 60)}분을 마쳤습니다.`, s: pending.phase === 'long' ? `${s.long}분 길게 쉬세요.` : `${s.brk}분 쉬세요.` } : { t: '쉬는 시간이 끝났습니다.', s: '다음 집중을 시작하세요.' };
      if (!quietExam()) {
        flashTitle(pDone.t);
        if (curView() !== 'st-pomo') toast(`${pDone.t} 뽀모도로에서 이어서 진행합니다.`);
      }
    }
    if (curView() === 'st-pomo') pomoView();
    return true;
  }
  function pomoCheck() {
    const r = prun(); if (!r || r.paused || leftOf(r) > 0) return false;
    const s = pset(), focus = r.phase === 'focus';
    finishPomo(r, { at: Date.now(), full: focus, phase: focus ? r.cycle % s.every === 0 ? 'long' : 'brk' : 'focus', cycle: focus ? r.cycle : r.cycle + 1, auto: s.auto });
    return true;
  }
  let titleT = null, titleOrig = '';
  function flashTitle(msg) {
    if (!titleT) titleOrig = document.title;
    let n = 0; clearInterval(titleT);
    titleT = setInterval(() => { if (quietExam()) { clearInterval(titleT); titleT = null; return; } document.title = n % 2 ? titleOrig : `${msg} · ${titleOrig}`; if (++n > 11) { clearInterval(titleT); titleT = null; document.title = titleOrig; } }, 1000);
  }
  for (const event of ['md-user','md-wipe']) addEventListener(event, () => {
    pDone = null; clearInterval(pTick); pTick = null;
    if (titleT) { clearInterval(titleT); titleT = null; document.title = titleOrig; }
  });
  setInterval(() => { try { pomoCheck(); } catch {} }, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) try { pomoCheck(); } catch {} });

  api.addView('st-pomo', pomoView, 'study');
  function pomoView() {
    if (pomoCheck()) return; // 방금 끝났으면 pomoCheck가 이 화면을 다시 그렸어요
    const r = prun(), s = pset(), nx = store.get('st.pomoNext', null), t = today(),screenOwner=accountGuard();
    const snapshot=JSON.stringify([r,nx]);
    const stillShown=()=>screenOwner()&&curView()==='st-pomo'&&JSON.stringify([prun(),store.get('st.pomoNext',null)])===snapshot;
    const refreshTimer=()=>{if(screenOwner()&&curView()==='st-pomo'){pomoView();toast('다른 화면에서 타이머가 바뀌었습니다. 현재 타이머를 확인해 주세요.');}};
    const evidence=api.studyEvidence?.()[1],pomoUnknown=!!evidence&&(evidence.allUnknown||evidence.unknownDays.has(t));
    const tl = (evidence?evidence.rows:pomoLog()).filter(x => x.date === t), tSec = tl.reduce((a, x) => a + x.sec, 0), tCnt = tl.filter(x => x.full).length;
    const phase = r ? r.phase : (isObj(nx) && PNAME[nx.phase] ? nx.phase : 'focus'), cycle = r ? r.cycle : (isObj(nx) && num(nx.cycle)) || 1;
    const pname = PNAME[phase];
    const total = r ? r.dur : (phase === 'focus' ? s.focus : phase === 'long' ? s.long : s.brk) * 60;
    const subj = r?.subject || s.subject;
    app.innerHTML = head('뽀모도로', 'tools') + `
    ${pDone ? `<div class="st-alert" role="status"><div><b>${esc(pDone.t)}</b><span>${esc(pDone.s)}</span></div><button class="link" id="st-pdx">닫기</button></div>` : ''}
    <section class="two">
      <div class="card st-pomo ${phase !== 'focus' ? 'rest' : ''}">
        <div class="st-ptop"><span class="st-badge ${phase !== 'focus' ? 'ok' : ''}">${pname}</span><span class="muted st-sm">${esc(cycle)}번째 · ${s.every}번마다 긴 휴식</span></div>
        <div class="chips center st-psub" role="group" aria-label="과목">${SUBS.map(x => `<button class="chipb ${x === subj ? 'on' : ''}" data-ps="${x}" ${r ? 'disabled' : ''} aria-pressed="${x === subj}">${x}</button>`).join('')}</div>
        <div class="ring st-ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="rt"/><circle cx="60" cy="60" r="52" class="rp" id="st-prp" pathLength="100"/></svg>
          <div><strong id="st-pt">${fmt(Math.ceil(r ? Math.max(0, leftOf(r)) : total))}</strong><small>${r?.pendingSave ? '저장 대기' : r?.paused ? '멈춤' : r ? `${esc(r.subject)} ${pname} 중` : '시작을 누르세요.'}</small></div></div>
        <div class="row center st-pbtns">
          ${!r ? `${phase !== 'focus' ? '<button class="btn" id="st-pskip">휴식 건너뛰기</button>' : ''}<button class="btn pri" id="st-pgo">${phase === 'focus' ? '집중 시작' : '휴식 시작'}</button>`
          : `<button class="btn" id="st-pstop">${r.pendingSave ? '다시 저장' : '그만하기'}</button><button class="btn pri" id="st-ppause" ${r.pendingSave ? 'disabled' : ''}>${r.paused ? '이어서' : '일시정지'}</button>`}
        </div>
      </div>
      <div class="card">
        <div class="ch"><h3>오늘 뽀모도로</h3></div>
        ${pomoUnknown?'<p class="muted" role="status">집중 기록 일부 미확인 · 확인된 기록만 표시합니다. <button class="link" data-go="lf-backup">원본 확인</button></p>':''}
        ${tl.length ? `<div class="st-kv"><div><span>완료</span><b>${pomoUnknown?'확인 ':''}${tCnt}회</b></div><div><span>집중 시간</span><b>${pomoUnknown?'확인 ':''}${hm(tSec)}</b></div></div>
        <div class="st-dots" aria-label="오늘 ${pomoUnknown?'확인된 ':''}완료 ${tCnt}회">${Array.from({ length: Math.min(tCnt, 24) }, () => '<i></i>').join('')}</div>` :pomoUnknown?'':'<p class="muted st-sm">오늘 기록이 아직 없습니다.</p>'}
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
    <p class="muted st-foot">소리 없이 화면으로만 알립니다. 폰을 잠가도 시간은 계속 흐릅니다.</p>`;
    pDone && ($('#st-pdx').onclick = () => { pDone = null; pomoView(); });
    $$('[data-ps]').forEach(b => b.onclick = () => { store.set('st.pomoSet', { ...pset(), subject: b.dataset.ps }); pomoView(); });
    if (!r) {
      $('#st-pgo').onclick = () => { if(!stillShown()||prun())return refreshTimer();if(phase==='focus'&&studying())return;if(!stillShown())return refreshTimer();pDone = null; if (pomoStart(phase, cycle)) pomoView(); };
      $('#st-pskip') && ($('#st-pskip').onclick = () => { if(!stillShown()||prun())return refreshTimer();pDone = null; store.set('st.pomoNext', { phase: 'focus', cycle: cycle + 1 }); pomoView(); });
    } else {
      $('#st-ppause').onclick = () => {
        if(!stillShown())return refreshTimer();const x = prun(); if (!x) return refreshTimer(); if (x.pendingSave || x.paused && x.phase === 'focus' && studying()) return;if(!stillShown())return refreshTimer();
        store.set('st.pomoRun', x.paused ? resumePomo(x) : pausePomo(x)); pomoView();
      };
      $('#st-pstop').onclick = async () => {
        if(!stillShown())return refreshTimer();const current = accountGuard(), x = prun(); if (!x) return refreshTimer();
        if (x.pendingSave) return finishPomo(x, x.pendingSave);
        const at = Date.now(), done = x.dur - leftOf(x);
        if (x.phase === 'focus' && done >= 60) {
          if (!(await ask(`${hm(done)} 집중했습니다. 여기까지 기록하고 멈추시겠습니까?`, '기록하고 멈추기', '계속하기'))) return;
        } else if (!(await ask('타이머를 멈추시겠습니까?', '멈추기', '계속하기'))) return;
        // 묻는 사이 완료됐거나 다른 계정·단계로 옮겨졌으면 제출하지 않습니다.
        const latest = prun(); if (!current() || !latest || pomoId(latest) !== pomoId(x) || latest.start !== x.start||!stillShown())return refreshTimer();
        finishPomo(x, { at, full:false, stop:true });
      };
    }
    $$('[data-pp]').forEach(b => b.onclick = () => { const [f, k] = b.dataset.pp.split(','); const fm = $('#st-pset'); fm.elements.focus.value = f; fm.elements.brk.value = k; });
    $('#st-pset').onsubmit = e => {
      e.preventDefault(); const f = e.target.elements;
      store.set('st.pomoSet', { ...pset(), focus: num(f.focus.value), brk: num(f.brk.value), long: num(f.long.value), every: num(f.every.value), auto: f.auto.checked });
      toast(r ? '설정을 저장했습니다. 다음 단계부터 적용됩니다.' : '설정을 저장했습니다.'); pomoView();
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
  // Read the unprojected plan: malformed or unavailable storage is not an
  // empty plan. Unknown fields and other weekdays are never normalized away.
  const validPlan=p=>isObj(p)&&(!Object.hasOwn(p,'t')||isObj(p.t));
  function rawPlan(){
    try{
      if(typeof localStorage!=='undefined'){const raw=localStorage.getItem('md.st.plan');if(raw!==null&&!validPlan(JSON.parse(raw)))return null;}
      if(typeof store.snapshot==='function'){const snap=store.snapshot(k=>k==='md.st.plan');if(Object.hasOwn(snap,'md.st.plan')){const p=JSON.parse(snap['md.st.plan']);return validPlan(p)?p:null;}}
      const p=store.get('st.plan',{});return validPlan(p)?p:null;
    }catch{return null;}
  }
  function planField(p,d,s){
    if(!p)return null;const days=p.t||{},row=Object.hasOwn(days,d)?days[d]:{};
    if(!isObj(row))return null;
    if(!Object.hasOwn(row,s))return {value:0,stamp:'absent'};
    const raw=row[s];if(!(typeof raw==='number'||typeof raw==='string'&&raw.trim()))return null;
    const v=Number(raw);return Number.isInteger(v)&&v>=0&&v<=900?{value:v,stamp:JSON.stringify([raw])}:null;
  }
  const planT = p=>Object.fromEntries(Array.from({length:7},(_,i)=>[i,Object.fromEntries(SUBS.map(s=>[s,planField(p,i,s)?.value||0]).filter(([,v])=>v>0))]));
  let planDay = (dObj(today()).getDay() + 6) % 7, planOff = 0;
  const dName = i => DOW[(i + 1) % 7];
  api.addView('st-plan', planView, 'study');
  function planView() {
    const opening=rawPlan(),T=planT(opening),shownDay=planDay,shownOff=planOff,owner=accountGuard(), ws = addDays(weekStart(), planOff * 7), t = today(), log = allLog();
    const act = {}; // act[i][과목] = 초
    for (let i = 0; i < 7; i++) act[i] = {};
    log.forEach(x => { const i = Math.round((dObj(x.date) - dObj(ws)) / 864e5); if (i >= 0 && i < 7) { const s = SUBS.includes(x.subject) ? x.subject : '기타'; act[i][s] = (act[i][s] || 0) + x.sec; } });
    const sum = o => Object.values(o).reduce((a, v) => a + v, 0);
    const tgtW = s => Object.values(T).reduce((a, d) => a + (d[s] || 0), 0) * 60;
    const actW = s => Object.values(act).reduce((a, d) => a + (d[s] || 0), 0);
    const totT = SUBS.reduce((a, s) => a + tgtW(s), 0), totA = SUBS.reduce((a, s) => a + actW(s), 0);
    const hasPlan = totT > 0, pctOf = (a, b) => (b ? Math.round((a / b) * 100) : 0);
    const D = T[shownDay],damaged=!opening||Array.from({length:7},(_,i)=>i).some(i=>SUBS.some(s=>!planField(opening,i,s)));
    app.innerHTML = head('주간 공부 계획표', 'tools') + `
    <section class="card">
      <div class="st-wkh"><button class="iconbtn" id="st-wprev" aria-label="지난주">${icon('back')}</button><h3>${[shortDay(ws) + ' ~', shortDay(addDays(ws, 6))].map(t => t.replace(/ /g, '\u00a0')).join(' ')}${planOff === 0 ? ' · 이번\u00a0주' : ''}</h3><button class="iconbtn" id="st-wnext" aria-label="다음 주" ${planOff >= 0 ? 'disabled' : ''}>${icon('arrow')}</button></div>
      ${damaged?'<p class="muted" role="status">일부 계획 원본을 확인할 수 없습니다. 손상된 항목은 덮어쓰지 않습니다.</p>':''}
      ${hasPlan ? `<p class="st-big">${pctOf(totA, totT)}% <small>달성 · ${hm(totA)} / ${hm(totT)}</small></p><div class="meter st-meter"><i style="width:${Math.min(100, pctOf(totA, totT))}%"></i></div>` : damaged?'':'<p class="muted">아직 계획이 없습니다. 요일을 고르고 과목별 목표 시간을 적어 주세요.</p>'}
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
        <form id="st-pf" class="st-pf">${SUBS.map(s => `<label><span>${s}</span><input type="number" name="${s}" min="0" max="900" step="1" inputmode="numeric" value="${D[s] || ''}" placeholder="0" aria-label="${s} 목표 분"><em>${act[planDay][s] ? `실제 ${hm(act[planDay][s])}` : ''}</em></label>`).join('')}
          <div class="row"><button type="button" class="btn" id="st-pcopy">평일 모두에 복사</button><button class="btn pri">저장</button></div>
        </form>
        <p id="st-plan-status" class="muted" role="status" hidden></p>
      </div>
      <div class="card">
        <div class="ch"><h3>과목별 달성률</h3></div>
        ${hasPlan || totA ? SUBS.filter(s => tgtW(s) || actW(s)).map(s => {
          const tg = tgtW(s), ac = actW(s), p = pctOf(ac, tg);
          return `<div class="st-prow"><span>${s}</span><div class="meter st-meter ${tg && p < 50 && planOff < 0 ? 'warn' : ''}"><i style="width:${tg ? Math.min(100, p) : 100}%"></i></div><b>${tg ? `${p}%` : '계획 밖'}<small>${hm(ac)} / ${tg ? hm(tg) : '-'}</small></b></div>`;
        }).join('') : '<p class="muted">아직 달성률이 없습니다.</p>'}
        ${hasPlan ? `<p class="muted st-note">${planNote(T, act, ws)}</p>` : ''}
      </div>
    </section>`;
    const form=$('#st-pf'),status=$('#st-plan-status');
    const current=()=>owner()&&form.isConnected&&curView()==='st-plan'&&planDay===shownDay&&planOff===shownOff;
    let dirty=false,busy=false;form.oninput=()=>{dirty=true;};
    const fail=msg=>{if(current()){status.hidden=false;status.textContent=msg;toast(msg);}return false;};
    const readF=()=>Object.fromEntries(SUBS.map(s=>[s,Math.round(num(form.elements[s].value))]).filter(([,v])=>v>0));
    const fingerprint=()=>JSON.stringify(SUBS.map(s=>form.elements[s].value));
    const observed=(p,intents)=>intents.map(x=>planField(p,x.day,x.sub)?.stamp??null);
    const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    const guardAction=async work=>{if(busy||!current())return;busy=true;form.setAttribute('aria-busy','true');try{await work();}finally{busy=false;if(form.isConnected)form.removeAttribute('aria-busy');}};
    // Serialize writes from participating tabs when Web Locks exists. Re-read
    // only the touched fields; unrelated fields can change without blocking.
    const commit=async(intents,seen,typed)=>{
      const write=()=>{
        if(!current()||fingerprint()!==typed)return fail('입력한 목표가 바뀌었습니다. 다시 확인해 주세요.');
        const latest=rawPlan(),stamps=observed(latest,intents);
        if(!latest||stamps.includes(null))return fail('계획 원본 확인이 필요합니다. 입력한 목표는 화면에 남겨 두었습니다.');
        if(!equal(stamps,seen))return fail('다른 화면에서 목표가 다시 바뀌었습니다. 입력한 값은 그대로 두었습니다.');
        const next={...latest,t:{...(latest.t||{})}};let changed=false;
        for(const x of intents){
          if(planField(latest,x.day,x.sub).value===x.value)continue;
          const row={...(next.t[x.day]||{})};if(x.value)row[x.sub]=x.value;else delete row[x.sub];next.t[x.day]=row;changed=true;
        }
        if(changed&&!store.set('st.plan',next,{durable:true}))return fail('목표를 저장하지 못했습니다. 이 화면에서 다시 저장해 주세요.');
        const saved=rawPlan();
        if(!saved||intents.some(x=>planField(saved,x.day,x.sub)?.value!==x.value))return fail('저장된 목표를 확인하지 못했습니다. 입력한 값은 그대로 두었습니다.');
        return true;
      };
      try{return globalThis.navigator?.locks?.request?await navigator.locks.request('md-weekly-plan-write',write):write();}
      catch{return fail('목표를 저장하지 못했습니다. 입력한 값은 화면에 남겨 두었습니다.');}
    };
    const save=async()=>{
      if(!current()||!form.checkValidity())return fail('저장할 수 없는 값이 있습니다. 0~900분의 정수로 입력해 주세요.');
      const input=readF(),typed=fingerprint(),intents=SUBS.filter(s=>(input[s]||0)!==(D[s]||0)).map(sub=>({day:shownDay,sub,value:input[sub]||0}));
      if(!intents.length){if(!opening)return fail('계획 원본 확인이 필요합니다. 입력한 목표는 화면에 남겨 두었습니다.');return true;}
      const base=observed(opening,intents),latest=rawPlan(),seen=observed(latest,intents);
      if(!latest||base.includes(null)||seen.includes(null))return fail('계획 원본 확인이 필요합니다. 입력한 목표는 화면에 남겨 두었습니다.');
      const conflicts=intents.filter((x,i)=>seen[i]!==base[i]&&planField(latest,x.day,x.sub).value!==x.value);
      if(conflicts.length){
        const details=conflicts.map(x=>`${x.sub} 현재 ${planField(latest,x.day,x.sub).value}분 → 입력 ${x.value}분`).join(', ');
        if(!await ask(`다른 화면에서 목표가 바뀌었습니다. ${details}. 입력한 값으로 바꾸시겠습니까?`,'바꾸기'))return false;
      }
      if(!await commit(intents,seen,typed))return false;
      dirty=false;toast(`${dName(shownDay)}요일 목표를 저장했습니다.`);return true;
    };
    const leave=async go=>{
      const typed=fingerprint();
      if(dirty&&!form.checkValidity()){
        if(!await ask('저장할 수 없는 값이 있습니다. 버리고 넘어가시겠습니까?','버리기'))return;
        if(!current()||fingerprint()!==typed)return;
      }else if(dirty&&!await save())return;
      if(current()){go();planView();}
    };
    $('#st-wprev').onclick=()=>guardAction(()=>leave(()=>planOff--));$('#st-wnext').onclick=()=>{if(shownOff<0)guardAction(()=>leave(()=>planOff++));};
    $$('[data-pd]').forEach(b=>b.onclick=()=>guardAction(()=>leave(()=>planDay=+b.dataset.pd)));
    form.onsubmit=e=>{e.preventDefault();guardAction(async()=>{if(await save()&&current())planView();});};
    $('#st-pcopy').onclick=()=>guardAction(async()=>{
      if(!form.checkValidity())return fail('저장할 수 없는 값이 있습니다. 0~900분의 정수로 입력해 주세요.');
      const input=readF(),typed=fingerprint(),days=[...new Set([0,1,2,3,4,shownDay])],intents=days.flatMap(day=>SUBS.map(sub=>({day,sub,value:input[sub]||0})));
      const base=observed(opening,intents),latest=rawPlan(),seen=observed(latest,intents);
      if(!latest||base.includes(null)||seen.includes(null))return fail('복사할 계획 원본을 확인할 수 없습니다. 입력한 값은 화면에 남겨 두었습니다.');
      if(!equal(base,seen))return fail('다른 화면에서 복사 대상 목표가 바뀌었습니다. 입력값을 저장하거나 현재 계획을 다시 확인해 주세요.');
      if(!await ask('지금 적은 목표를 월~금 모두에 똑같이 넣으시겠습니까?','복사하기'))return;
      if(await commit(intents,seen,typed)&&current()){dirty=false;toast('평일 목표를 똑같이 맞췄습니다.');planView();}
    }); // 주말에 적은 값도 그날에 남겨요

  }
  function planNote(T, act, ws) {
    const t = today(); let lag = null, lagV = 0;
    SUBS.forEach(s => { let tg = 0, ac = 0; for (let i = 0; i < 7; i++) if (addDays(ws, i) <= t) { tg += (T[i][s] || 0) * 60; ac += act[i][s] || 0; } if (tg - ac > lagV) { lagV = tg - ac; lag = s; } });
    return lag ? `오늘까지 기준으로 ${lag} 공부가 ${hm(lagV)} 밀려 있습니다.` : '오늘까지 계획한 만큼 잘 지키고 있습니다.';
  }
}
