// 마킹데이 기능 모듈: exam (실전·성적)
// 화면: ex-pace 시간 배분 플래너, ex-grade 내신 성적 계산기, ex-target 목표 점수 역산,
//       ex-mistake 실수 유형 체크, ex-dday 시험 전날·당일 체크리스트, ex-compare 시험 비교
// 저장 키: ex.pace, ex.grade, ex.target, ex.mistake, ex.dday
export function register(api) {
  const { store, app, $, $$, esc, icon, head, toast, ask, recs, goalsData, today, fmt, num, isObj } = api;
  const uid = () => (typeof api.uid === 'function' ? api.uid() : Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (isObj(v) ? v : {});
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const r1 = v => Math.round(v * 10) / 10;
  const r2 = v => Math.round(v * 100) / 100;
  const has = v => v !== '' && v != null && Number.isFinite(+v);
  const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(r1(v));
  const cssq = s => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'));
  const empty = (msg, btn = '') => `<div class="card ex-empty"><p>${msg}</p>${btn}</div>`;
  const seg = (name, list, cur) => `<div class="seg ex-seg" role="tablist">${list.map(([k, l]) => `<button type="button" role="tab" data-${name}="${k}" aria-selected="${k === cur}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;

  api.addIcon('exPace', '<circle cx="12" cy="13" r="8"/><path d="M12 13V9"/><path d="M12 13l3 2"/><path d="M9 2h6"/><path d="M19 5l1.5 1.5"/>');
  api.addIcon('exCalc', '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8"/><path d="M8 11h2M12 11h2M8 15h2M12 15h2M8 18h2M12 18h2"/><path d="M16 11v8"/>');
  api.addIcon('exFlag', '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>');
  api.addIcon('exCheck', '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/>');
  api.addIcon('exBag', '<path d="M5 8h14l-1 12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="m9.5 13.5 1.8 1.8 3.2-3.3"/>');
  api.addIcon('exCompare', '<path d="M7 4v16"/><path d="M17 4v16"/><path d="M3 8h8"/><path d="M3 13h8"/><path d="M13 11h8"/><path d="M13 16h8"/>');
  api.addIcon('exTrash', '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>');
  api.addIcon('exPlus', '<path d="M12 5v14M5 12h14"/>');

  api.addView('ex-pace', paceView, 'setup');
  api.addView('ex-grade', gradeView, 'records');
  api.addView('ex-target', targetView, 'records');
  api.addView('ex-mistake', mistakeView, 'notes');
  api.addView('ex-dday', ddayView, 'setup');
  api.addView('ex-compare', compareView, 'records');
  api.addTool({ id: 'ex-pace', view: 'ex-pace', group: 'exam', icon: 'exPace', title: '시간 배분 플래너', sub: '몇 분까지 몇 번, 체크포인트 표' });
  api.addTool({ id: 'ex-dday', view: 'ex-dday', group: 'exam', icon: 'exBag', title: '시험 전날·당일 체크', sub: '준비물과 당일 시간표' });
  api.addTool({ id: 'ex-target', view: 'ex-target', group: 'exam', icon: 'target', title: '목표 점수 역산', sub: '몇 문항 더 맞히면 될까요' });
  api.addTool({ id: 'ex-mistake', view: 'ex-mistake', group: 'exam', icon: 'exFlag', title: '실수 유형 체크', sub: '틀린 이유 모아 보고 체크리스트로' });
  api.addTool({ id: 'ex-compare', view: 'ex-compare', group: 'exam', icon: 'exCompare', title: '시험 비교', sub: '두 시험을 나란히 놓고 봐요' });
  api.addTool({ id: 'ex-grade', view: 'ex-grade', group: 'exam', icon: 'exCalc', title: '내신 성적 계산기', sub: 'Z점수와 단위수 가중 평균' });

  // ───────── 공통: 과목별 기록 ─────────
  const bySubject = () => {
    const m = {};
    for (const r of recs()) { const s = String(r.subject || '기타'); (m[s] = m[s] || []).push(r); }
    for (const s in m) m[s].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return m;
  };
  const lastOf = l => l[l.length - 1];
  const recLabel = r => `${r.date.slice(2).replace(/-/g, '.')} ${r.title || r.subject || '시험'}${r.choice ? ' (' + r.choice + ')' : ''}`;

  // ═════════ 1. 시간 배분 플래너 ═════════
  const PACE_KEY = 'ex.pace';
  let paceDraft = null;
  const presets = () => {
    let S = {}; try { S = obj(api.subjects()); } catch {}
    const l = Object.values(S).filter(v => isObj(v) && v.name && v.q && v.min).map(v => ({ name: v.tamgu ? '탐구' : String(v.name), q: +v.q, min: +v.min }));
    const seen = new Set(); return l.filter(p => (seen.has(p.name) ? false : (seen.add(p.name), true)));
  };
  const autoSegs = (q, mins, parts, mode) => {
    q = clamp(Math.round(q) || 1, 1, 200); parts = clamp(Math.round(parts) || 1, 1, Math.min(10, q));
    const size = Array.from({ length: parts }, (_, i) => Math.round(q * (i + 1) / parts) - Math.round(q * i / parts));
    const wt = size.map((s, i) => s * (mode === 'back' ? 1 + i * 0.35 : 1)); const sum = wt.reduce((a, b) => a + b, 0);
    let acc = 0, to = 0, cum = 0;
    return size.map((s, i) => {
      to += s; cum += wt[i]; const prev = acc; acc = Math.round(mins * cum / sum);
      return { to, min: Math.max(1, acc - prev) };
    });
  };
  const newPlan = p => {
    const pr = p || presets()[0] || { name: '국어', q: 45, min: 80 };
    const buf = pr.min >= 60 ? 10 : 5, parts = pr.q >= 30 ? 5 : 3;
    return { id: '', name: pr.name + ' 시간 배분', subj: pr.name, total: pr.min, q: pr.q, start: '', buf, parts, mode: 'back', segs: autoSegs(pr.q, pr.min - buf, parts, 'back') };
  };
  const clock = (start, addMin) => {
    if (!/^\d\d:\d\d$/.test(start || '')) return '';
    const [h, m] = start.split(':').map(Number); const t = (h * 60 + m + Math.round(addMin)) % 1440;
    return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
  };
  const paceRows = d => {
    const out = []; let el = 0, from = 1;
    for (const s of arr(d.segs)) {
      const to = clamp(Math.round(num(s.to)), from, 200), min = Math.max(0, num(s.min)); el += min;
      out.push({ from, to, min, el, per: (min * 60) / (to - from + 1) }); from = to + 1;
    }
    return out;
  };
  function paceTable(d, forPrint) {
    const rows = paceRows(d), st = d.start;
    const body = rows.map((r, i) => `<tr><td>${i + 1}</td><td><b>${r.el}분</b>${st ? `<span class="ex-sub">${clock(st, r.el)}</span>` : ''}</td><td><b>${r.to}번</b>까지 끝내기<span class="ex-sub">${r.from}~${r.to}번 · ${r.min}분</span></td><td class="ex-num">${r.per ? fmt(Math.round(r.per)) : '-'}</td></tr>`).join('');
    const last = rows.length ? lastOf(rows).el : 0, buf = num(d.buf);
    const bufRow = buf > 0 ? `<tr class="ex-buf"><td>-</td><td><b>${last + buf}분</b>${st ? `<span class="ex-sub">${clock(st, last + buf)}</span>` : ''}</td><td>마킹·검토 ${buf}분<span class="ex-sub">${last}분부터 답안지 옮기기와 다시 보기</span></td><td class="ex-num">-</td></tr>` : '';
    return `${forPrint ? `<h2>${esc(d.name || '시간 배분')}</h2><p>${esc(d.subj || '')} · 시험 ${num(d.total)}분 · ${num(d.q)}문항${st ? ' · 시작 ' + esc(st) : ''}</p>` : ''}
      <div class="ex-tablewrap"><table class="ex-table"><thead><tr><th>#</th><th>경과${st ? '·시각' : ''}</th><th>체크포인트</th><th class="ex-num">문항당</th></tr></thead><tbody>${body}${bufRow}</tbody></table></div>`;
  }
  function paceView() {
    const plans = arr(obj(store.get(PACE_KEY, {})).plans).filter(isObj);
    if (!paceDraft) paceDraft = newPlan();
    const d = paceDraft, P = presets();
    app.innerHTML = head('시간 배분 플래너', 'tools') + `
      <div class="card"><div class="ch"><h3>시험 정하기</h3></div>
        ${P.length ? `<div class="ex-chiprow" aria-label="과목 빠르게 고르기">${P.map((p, i) => `<button type="button" class="chipb ${p.name === d.subj ? 'on' : ''}" data-pre="${i}">${esc(p.name)} ${p.min}분</button>`).join('')}</div>` : ''}
        <div class="ex-form">
          <label class="ex-wide">계획 이름<input id="exp-name" maxlength="40" value="${esc(d.name)}"></label>
          <label>과목<input id="exp-subj" maxlength="20" value="${esc(d.subj)}"></label>
          <label>시험 시간(분)<input id="exp-total" type="number" inputmode="numeric" min="5" max="300" value="${num(d.total)}"></label>
          <label>문항 수<input id="exp-q" type="number" inputmode="numeric" min="1" max="200" value="${num(d.q)}"></label>
          <label>마킹·검토(분)<input id="exp-buf" type="number" inputmode="numeric" min="0" max="60" value="${num(d.buf)}"></label>
          <label>시작 시각 <span class="ex-opt">선택</span><input id="exp-start" type="time" value="${esc(d.start || '')}"></label>
          <label>구간 수<input id="exp-parts" type="number" inputmode="numeric" min="1" max="10" value="${num(d.parts) || 4}"></label>
          <label class="ex-wide">나누는 방식<select id="exp-mode"><option value="even" ${d.mode === 'even' ? 'selected' : ''}>문항 수대로 고르게</option><option value="back" ${d.mode !== 'even' ? 'selected' : ''}>뒤로 갈수록 시간 더 (어려운 문항이 뒤에 있을 때)</option></select></label>
        </div>
        <button type="button" class="btn ex-full" id="exp-auto">이 설정으로 구간 다시 나누기</button>
      </div>
      <div class="card"><div class="ch"><h3>구간별 목표 시간</h3><button type="button" class="link" id="exp-add">구간 추가</button></div>
        <p class="muted">각 구간이 끝나는 번호와 쓸 시간을 고쳐 보세요. 아래 표가 바로 바뀌어요.</p>
        <div id="exp-segs" class="ex-segs"></div>
        <p id="exp-sum" class="ex-note" aria-live="polite"></p>
      </div>
      <div class="card"><div class="ch"><h3>체크포인트 표</h3></div>
        <div id="exp-table"></div>
        <div class="ex-actions"><button type="button" class="btn pri" id="exp-save">${d.id ? '계획 덮어쓰기' : '계획 저장'}</button><button type="button" class="btn" id="exp-print">${icon('print')}인쇄</button>${d.id ? '<button type="button" class="btn" id="exp-new">새 계획</button>' : ''}</div>
      </div>
      <div class="card"><div class="ch"><h3>저장한 계획</h3></div>
        ${plans.length ? `<ul class="ex-list" id="exp-plans">${plans.map(p => `<li class="${p.id === d.id ? 'ex-cur' : ''}"><div><b>${esc(p.name)}</b><span class="muted">${esc(p.subj)} · ${num(p.total)}분 · ${num(p.q)}문항 · 구간 ${arr(p.segs).length}개</span></div><div class="ex-rowbtn"><button type="button" class="btn" data-load="${esc(p.id)}">불러오기</button><button type="button" class="iconbtn" data-pdel="${esc(p.id)}" aria-label="${esc(p.name)} 삭제">${icon('exTrash')}</button></div></li>`).join('')}</ul>` : '<p class="muted">아직 저장한 계획이 없어요. 과목별로 하나씩 만들어 두면 시험 전에 바로 꺼내 볼 수 있어요.</p>'}
      </div>
      <div class="ex-print" id="exp-print-area"></div>`;

    const segBox = $('#exp-segs');
    const drawSegs = () => {
      let from = 1;
      segBox.innerHTML = d.segs.map((s, i) => { const f = from; from = Math.max(from, num(s.to) + 1); return `<div class="ex-segrow"><span class="ex-range">${f}번 ~</span><label><span class="ex-sr">${i + 1}구간 끝 번호</span><input type="number" inputmode="numeric" min="1" max="200" data-si="${i}" data-sf="to" value="${num(s.to)}"><span>번</span></label><label><span class="ex-sr">${i + 1}구간 시간(분)</span><input type="number" inputmode="numeric" min="0" max="300" data-si="${i}" data-sf="min" value="${num(s.min)}"><span>분</span></label><button type="button" class="iconbtn sm" data-sdel="${i}" aria-label="${i + 1}구간 지우기" ${d.segs.length < 2 ? 'disabled' : ''}>${icon('exTrash')}</button></div>`; }).join('');
    };
    const refresh = () => {
      const rows = paceRows(d), buf = num(d.buf), segSum = rows.reduce((a, r) => a + r.min, 0), used = segSum + buf, total = num(d.total);
      const lastTo = rows.length ? lastOf(rows).to : 0; const msgs = [`구간 합 ${segSum}분 + 검토 ${buf}분 = <b>${used}분</b> / 시험 ${total}분`];
      if (used > total) msgs.push(`<span class="ex-bad">${used - total}분 넘쳐요. 어느 구간을 줄여 보세요.</span>`);
      else if (used < total) msgs.push(`<span class="ex-warnt">${total - used}분이 남아요. 어려운 구간이나 검토에 더 써도 돼요.</span>`);
      if (rows.length && lastTo !== num(d.q)) msgs.push(`<span class="ex-warnt">마지막 구간이 ${lastTo}번에서 끝나요. 문항 수는 ${num(d.q)}개예요.</span>`);
      $('#exp-sum').innerHTML = msgs.join('<br>');
      $('#exp-table').innerHTML = rows.length ? paceTable(d) : '<p class="muted">구간을 하나 이상 만들어 주세요.</p>';
    };
    if (!Array.isArray(d.segs)) d.segs = [];
    drawSegs(); refresh();

    const field = (id, k, isNum) => $(id).addEventListener('input', e => { d[k] = isNum ? num(e.target.value) : e.target.value; refresh(); });
    field('#exp-name', 'name'); field('#exp-subj', 'subj'); field('#exp-total', 'total', 1); field('#exp-q', 'q', 1); field('#exp-buf', 'buf', 1); field('#exp-start', 'start'); field('#exp-parts', 'parts', 1);
    $('#exp-mode').onchange = e => { d.mode = e.target.value; };
    segBox.addEventListener('input', e => { const t = e.target; if (!t.dataset.si) return; d.segs[+t.dataset.si][t.dataset.sf] = num(t.value); refresh(); });
    segBox.addEventListener('change', e => { const t = e.target; if (t.dataset.sf !== 'to') return; const ri = $$('[data-sf="to"]', segBox).indexOf(t); drawSegs(); $$('[data-sf="min"]', segBox)[ri]?.focus(); });
    segBox.addEventListener('click', e => { const b = e.target.closest('[data-sdel]'); if (!b || d.segs.length < 2) return; d.segs.splice(+b.dataset.sdel, 1); drawSegs(); refresh(); });
    $('#exp-add').onclick = () => { const last = lastOf(d.segs); d.segs.push({ to: Math.min(200, Math.max(num(last?.to) + 5, num(d.q))), min: 10 }); drawSegs(); refresh(); $$('[data-sf="to"]', segBox).pop()?.focus(); };
    $('#exp-auto').onclick = () => { d.segs = autoSegs(num(d.q), Math.max(1, num(d.total) - num(d.buf)), num(d.parts) || 4, d.mode); drawSegs(); refresh(); toast('구간을 새로 나눴어요'); };
    $$('[data-pre]').forEach(b => (b.onclick = () => { const p = P[+b.dataset.pre]; const keep = d.id; paceDraft = { ...newPlan(p), start: d.start, id: keep, name: keep ? d.name : p.name + ' 시간 배분' }; paceView(); }));
    $('#exp-save').onclick = () => {
      if (!d.segs.length) return toast('구간을 먼저 만들어 주세요');
      const all = arr(obj(store.get(PACE_KEY, {})).plans).filter(isObj);
      if (!d.id) d.id = uid();
      d.name = String(d.name || '').trim().slice(0, 40) || (d.subj || '시험') + ' 시간 배분';
      const copy = JSON.parse(JSON.stringify(d));
      const i = all.findIndex(p => p.id === d.id); if (i >= 0) all[i] = copy; else all.unshift(copy);
      store.set(PACE_KEY, { plans: all.slice(0, 30) }); toast('계획을 저장했어요'); paceView();
    };
    $('#exp-new') && ($('#exp-new').onclick = () => { paceDraft = newPlan(); paceView(); });
    $('#exp-print').onclick = () => {
      if (!d.segs.length) return toast('구간을 먼저 만들어 주세요');
      $('#exp-print-area').innerHTML = paceTable(d, true) + '<p class="ex-printnote">마킹데이 시간 배분 플래너로 만든 표예요.</p>';
      printOnly();
    };
    $('#exp-plans')?.addEventListener('click', e => {
      const l = e.target.closest('[data-load]'), x = e.target.closest('[data-pdel]');
      if (l) { const p = plans.find(q => q.id === l.dataset.load); if (p) { paceDraft = JSON.parse(JSON.stringify(p)); paceDraft.segs = arr(paceDraft.segs).filter(isObj); paceView(); toast('계획을 불러왔어요'); window.scrollTo?.(0, 0); } }
      if (x) { const p = plans.find(q => q.id === x.dataset.pdel); if (!p) return; ask(`'${p.name}' 계획을 지울까요?`, '지우기').then(ok => { if (!ok) return; store.set(PACE_KEY, { plans: plans.filter(q => q.id !== p.id) }); if (paceDraft?.id === p.id) paceDraft.id = ''; paceView(); }); }
    });
  }
  function printOnly() {
    document.body.classList.add('ex-printing');
    const done = () => { document.body.classList.remove('ex-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => { try { window.print(); } catch {} setTimeout(done, 1500); }, 50);
  }

  // ═════════ 2. 내신 성적 계산기 ═════════
  const GRADE_KEY = 'ex.grade';
  const gradeState = () => {
    const g = obj(store.get(GRADE_KEY, {}));
    g.sems = arr(g.sems).filter(isObj); g.cuts = obj(g.cuts); g.cuts.n = g.cuts.n === 9 ? 9 : 5; g.cuts.pct = arr(g.cuts.pct);
    if (!g.sems.length) g.sems.push({ id: uid(), name: '1학년 1학기', rows: [] });
    if (!g.sems.find(s => s.id === g.cur)) g.cur = lastOf(g.sems).id;
    for (const s of g.sems) { s.rows = arr(s.rows).filter(isObj); s.name = String(s.name || '학기'); }
    return g;
  };
  const blankRow = () => ({ id: uid(), subj: '', unit: '', raw: '', avg: '', sd: '', rank: '', n: '' });
  const cutsValid = c => { const p = c.pct.slice(0, c.n - 1); return p.length === c.n - 1 && p.every((x, i) => has(x) && +x > 0 && +x < 100 && (i === 0 || +x > +p[i - 1])); };
  const calcRow = (r, cuts) => {
    const o = {};
    if (has(r.raw) && has(r.avg) && has(r.sd) && +r.sd > 0) o.z = (+r.raw - +r.avg) / +r.sd;
    if (has(r.rank) && has(r.n) && +r.n > 0 && +r.rank > 0 && +r.rank <= +r.n) {
      o.pct = (+r.rank / +r.n) * 100;
      if (cutsValid(cuts)) { const p = cuts.pct.slice(0, cuts.n - 1).map(Number); const i = p.findIndex(x => o.pct <= x + 1e-9); o.grade = i < 0 ? cuts.n : i + 1; }
    }
    return o;
  };
  const semSummary = (s, cuts) => {
    let u = 0, zu = 0, zw = 0, ru = 0, rw = 0, gu = 0, gw = 0;
    for (const r of s.rows) {
      const unit = has(r.unit) && +r.unit > 0 ? +r.unit : 0; if (!unit) continue; u += unit; const c = calcRow(r, cuts);
      if (c.z != null) { zu += unit; zw += c.z * unit; }
      if (has(r.raw)) { ru += unit; rw += +r.raw * unit; }
      if (c.grade != null) { gu += unit; gw += c.grade * unit; }
    }
    return { unit: u, z: zu ? zw / zu : null, raw: ru ? rw / ru : null, grade: gu ? gw / gu : null };
  };
  const fmtZ = z => (z == null ? '-' : (z >= 0 ? '+' : '−') + Math.abs(r2(z)).toFixed(2));
  function gradeView() {
    const g = gradeState(); const sem = g.sems.find(s => s.id === g.cur); const cuts = g.cuts;
    const save = () => store.set(GRADE_KEY, g);
    const rowHtml = (r, i) => `<div class="ex-grow" data-ri="${i}">
        <div class="ex-gtop"><label class="ex-grow1"><span class="ex-sr">과목 이름</span><input data-f="subj" maxlength="20" placeholder="과목 이름 (예: 국어)" value="${esc(r.subj)}"></label><button type="button" class="iconbtn sm" data-rdel="${i}" aria-label="${esc(r.subj || (i + 1) + '번째 과목')} 지우기">${icon('exTrash')}</button></div>
        <div class="ex-gin">
          <label>단위수<input data-f="unit" type="number" inputmode="decimal" min="0" max="10" value="${esc(r.unit)}"></label>
          <label>원점수<input data-f="raw" type="number" inputmode="decimal" min="0" max="200" value="${esc(r.raw)}"></label>
          <label>평균<input data-f="avg" type="number" inputmode="decimal" min="0" max="200" value="${esc(r.avg)}"></label>
          <label>표준편차<input data-f="sd" type="number" inputmode="decimal" min="0" max="100" value="${esc(r.sd)}"></label>
          <label>석차 <span class="ex-opt">선택</span><input data-f="rank" type="number" inputmode="numeric" min="1" value="${esc(r.rank)}"></label>
          <label>수강자 수 <span class="ex-opt">선택</span><input data-f="n" type="number" inputmode="numeric" min="1" value="${esc(r.n)}"></label>
        </div>
        <p class="ex-gres" data-res="${i}" aria-live="polite"></p></div>`;
    app.innerHTML = head('내신 성적 계산기', 'tools') + `
      <div class="ex-chiprow" aria-label="학기">${g.sems.map(s => `<button type="button" class="chipb ${s.id === g.cur ? 'on' : ''}" data-sem="${esc(s.id)}" aria-pressed="${s.id === g.cur}">${esc(s.name)}</button>`).join('')}<button type="button" class="chipb ex-addchip" id="exg-addsem">${icon('exPlus')}학기 추가</button></div>
      <div class="grid4 ex-tiles" id="exg-sum"></div>
      <div class="card"><div class="ch" id="exg-semhead"><h3>${esc(sem.name)} 과목</h3><div class="ex-rowbtn"><button type="button" class="link" id="exg-ren">이름 바꾸기</button>${g.sems.length > 1 ? '<button type="button" class="link danger" id="exg-delsem">학기 지우기</button>' : ''}</div></div>
        ${sem.rows.length ? '' : '<p class="muted">성적표에 나온 단위수, 원점수, 과목 평균, 표준편차를 넣으면 Z점수를 계산해요. 석차와 수강자 수를 넣으면 상위 몇 %인지도 알려 드려요.</p>'}
        <div id="exg-rows" class="ex-grows">${sem.rows.map(rowHtml).join('')}</div>
        <button type="button" class="btn ex-full" id="exg-addrow">${icon('exPlus')}과목 추가</button>
      </div>
      <div class="card"><div class="ch"><h3>등급 기준 (직접 입력)</h3></div>
        <p class="muted">등급은 여기 넣은 누적 비율로만 계산해요. 학교나 교육청 안내에 나온 비율을 확인해서 넣어 주세요. 비워 두면 등급은 계산하지 않아요. 동점자 처리는 학교 기준을 따라 주세요.</p>
        <label class="ex-inline">등급 수<select id="exg-n"><option value="5" ${cuts.n === 5 ? 'selected' : ''}>5등급</option><option value="9" ${cuts.n === 9 ? 'selected' : ''}>9등급</option></select></label>
        <div class="ex-cuts">${Array.from({ length: cuts.n - 1 }, (_, i) => `<label>${i + 1}등급: 상위<span class="ex-pin"><input type="number" inputmode="decimal" min="0" max="100" step="0.1" data-cut="${i}" value="${esc(cuts.pct[i] ?? '')}" aria-label="${i + 1}등급 누적 비율(%)"><span>%까지</span></span></label>`).join('')}</div>
        <p class="ex-note" id="exg-cutmsg" aria-live="polite"></p>
      </div>
      ${g.sems.length > 1 ? `<div class="card"><div class="ch"><h3>학기별 한눈에</h3></div><div class="ex-tablewrap"><table class="ex-table"><thead><tr><th>학기</th><th class="ex-num">단위수</th><th class="ex-num">평균 Z</th><th class="ex-num">평균 원점수</th><th class="ex-num">평균 등급</th></tr></thead><tbody id="exg-all"></tbody></table></div></div>` : ''}
      <p class="muted ex-foot">Z점수 = (원점수 − 평균) ÷ 표준편차예요. 0이면 평균, +1이면 평균보다 표준편차 하나만큼 높아요. 평균 Z·원점수·등급은 단위수로 가중한 값이에요.</p>`;

    const box = $('#exg-rows');
    const update = () => {
      sem.rows.forEach((r, i) => {
        const c = calcRow(r, cuts), el = $(`[data-res="${i}"]`, box); if (!el) return;
        const parts = [c.z != null ? `Z점수 <b>${fmtZ(c.z)}</b>` : '<span class="muted">원점수·평균·표준편차를 넣으면 Z점수가 나와요</span>'];
        if (c.pct != null) parts.push(`상위 <b>${r1(c.pct)}%</b>`);
        if (c.grade != null) parts.push(`<b>${c.grade}등급</b> <span class="ex-sub">입력한 기준</span>`);
        el.innerHTML = parts.join(' · ');
      });
      const s = semSummary(sem, cuts);
      $('#exg-sum').innerHTML = `<div class="tile"><span>단위수 합</span><b>${s.unit || '-'}</b></div><div class="tile"><span>가중 평균 Z</span><b>${fmtZ(s.z)}</b></div><div class="tile"><span>가중 평균 원점수</span><b>${s.raw == null ? '-' : r1(s.raw)}</b></div><div class="tile"><span>가중 평균 등급</span><b>${s.grade == null ? '-' : r2(s.grade).toFixed(2)}</b></div>`;
      const any = cuts.pct.slice(0, cuts.n - 1).some(has);
      $('#exg-cutmsg').innerHTML = cutsValid(cuts) ? `입력한 ${cuts.n}등급 기준으로 계산하고 있어요.` : any ? '<span class="ex-warnt">비율은 0보다 크고 100보다 작게, 1등급부터 커지는 순서로 모두 채워 주세요.</span>' : '';
      const all = $('#exg-all'); if (all) all.innerHTML = g.sems.map(x => { const m = semSummary(x, cuts); return `<tr class="${x.id === sem.id ? 'ex-cur' : ''}"><td>${esc(x.name)}</td><td class="ex-num">${m.unit || '-'}</td><td class="ex-num">${fmtZ(m.z)}</td><td class="ex-num">${m.raw == null ? '-' : r1(m.raw)}</td><td class="ex-num">${m.grade == null ? '-' : r2(m.grade).toFixed(2)}</td></tr>`; }).join('');
    };
    update();
    box.addEventListener('input', e => { const t = e.target, w = t.closest('[data-ri]'); if (!w || !t.dataset.f) return; sem.rows[+w.dataset.ri][t.dataset.f] = t.dataset.f === 'subj' ? t.value.slice(0, 20) : t.value; save(); update(); });
    box.addEventListener('click', e => { const b = e.target.closest('[data-rdel]'); if (!b) return; const i = +b.dataset.rdel, r = sem.rows[i]; const del = () => { sem.rows.splice(i, 1); save(); gradeView(); }; if (r.subj || has(r.raw)) ask(`${r.subj || '이 과목'} 줄을 지울까요?`, '지우기').then(ok => ok && del()); else del(); });
    $('#exg-addrow').onclick = () => { sem.rows.push(blankRow()); save(); gradeView(); $$('[data-f="subj"]').pop()?.focus(); };
    $$('[data-sem]').forEach(b => (b.onclick = () => { g.cur = b.dataset.sem; save(); gradeView(); }));
    $('#exg-addsem').onclick = () => { const n = g.sems.length; const s = { id: uid(), name: `${Math.min(3, Math.floor(n / 2) + 1)}학년 ${(n % 2) + 1}학기`, rows: [] }; g.sems.push(s); g.cur = s.id; save(); gradeView(); };
    $('#exg-ren').onclick = () => {
      const h = $('#exg-semhead'); h.innerHTML = `<label class="ex-grow1"><span class="ex-sr">학기 이름</span><input id="exg-renin" maxlength="20" value="${esc(sem.name)}"></label><button type="button" class="btn pri" id="exg-renok">확인</button>`;
      const inp = $('#exg-renin'); inp.focus(); inp.select();
      const ok = () => { sem.name = inp.value.trim().slice(0, 20) || sem.name; save(); gradeView(); };
      $('#exg-renok').onclick = ok; inp.onkeydown = e => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') gradeView(); };
    };
    $('#exg-delsem') && ($('#exg-delsem').onclick = () => ask(`'${sem.name}'와 안의 과목을 모두 지울까요?`, '지우기').then(ok => { if (!ok) return; g.sems = g.sems.filter(s => s.id !== sem.id); g.cur = g.sems[0]?.id; save(); gradeView(); }));
    $('#exg-n').onchange = e => { cuts.n = +e.target.value === 9 ? 9 : 5; cuts.pct = []; save(); gradeView(); };
    $$('[data-cut]').forEach(inp => inp.addEventListener('input', () => { cuts.pct[+inp.dataset.cut] = inp.value; save(); update(); }));
  }

  // ═════════ 3. 목표 점수 역산 ═════════
  const TARGET_KEY = 'ex.target';
  function targetView() {
    const T = obj(store.get(TARGET_KEY, {})); T.goals = obj(T.goals); T.pts = obj(T.pts); T.basis = T.basis === 'avg3' ? 'avg3' : 'last';
    const save = () => store.set(TARGET_KEY, T);
    const M = bySubject(); const subs = Object.keys(M).sort((a, b) => (lastOf(M[b]).date > lastOf(M[a]).date ? 1 : -1));
    let gt = {}; try { gt = obj(obj(goalsData()).targets); } catch {}
    if (!subs.length) {
      app.innerHTML = head('목표 점수 역산', 'tools') + empty('아직 시험 기록이 없어요. 한 번 풀고 채점하면 과목별로 목표까지 몇 문항이 남았는지 계산해 드려요.', '<button type="button" class="btn pri" data-go="setup">시험 보러 가기</button>');
      return;
    }
    const info = s => {
      const l = M[s], last = lastOf(l), three = l.slice(-3);
      const base = T.basis === 'avg3' ? three.reduce((a, r) => a + (r.score / (r.max || 100)) * last.max, 0) / three.length : last.score;
      const goal = has(T.goals[s]) ? +T.goals[s] : has(gt[s]) ? +gt[s] : '';
      const pts = [2, 3, 4].includes(+T.pts[s]) ? +T.pts[s] : 3;
      const gap = goal === '' ? null : goal - base;
      return { s, last, n: l.length, base, goal, pts, gap, max: last.max, need: gap == null || gap <= 0 ? 0 : Math.ceil(gap / pts - 1e-9) };
    };
    app.innerHTML = head('목표 점수 역산', 'tools') + `
      ${seg('basis', [['last', '최근 1회 기준'], ['avg3', '최근 3회 평균 기준']], T.basis)}
      <div class="card"><div class="ch"><h3>먼저 챙길 과목</h3></div><div id="ext-pri"></div></div>
      <div class="card"><div class="ch"><h3>과목별 목표</h3></div><ul class="ex-tlist" id="ext-list"></ul>
        <p class="muted ex-foot">배점은 내가 주로 틀리는 문항의 점수로 골라 주세요. 실제 시험 배점과 다를 수 있어요. 막대 위 세로선이 목표예요. 목표는 '목표' 화면에 넣은 점수가 있으면 먼저 채워 둬요.</p></div>`;
    const list = $('#ext-list');
    const draw = () => {
      const L = subs.map(info);
      const todo = L.filter(x => x.gap != null && x.gap > 0 && x.goal <= x.max).sort((a, b) => a.need - b.need || a.gap - b.gap);
      const rank = Object.fromEntries(todo.map((x, i) => [x.s, i + 1]));
      list.innerHTML = L.map(x => {
        const pct = clamp((x.base / x.max) * 100, 0, 100), gp = x.goal === '' ? null : clamp((x.goal / x.max) * 100, 0, 100);
        let res;
        if (x.goal === '') res = '<span class="muted">목표 점수를 넣어 주세요</span>';
        else if (x.goal > x.max) res = `<span class="ex-warnt">만점(${x.max}점)보다 높아요</span>`;
        else if (x.gap <= 0) res = `<span class="ex-okt"><b>목표 도달</b> · ${r1(-x.gap)}점 여유가 있어요</span>`;
        else res = `<b class="ex-big">${x.need}문항</b> 더 맞히면 돼요<span class="ex-sub">${r1(x.gap)}점 차이 · 2점짜리면 ${Math.ceil(x.gap / 2)}개, 3점 ${Math.ceil(x.gap / 3)}개, 4점 ${Math.ceil(x.gap / 4)}개${x.last.wrong.length ? ` · 지난번 틀린 ${x.last.wrong.length}문항 중에서 찾아보세요` : ''}</span>`;
        return `<li class="ex-trow">
          <div class="ex-thead">${rank[x.s] ? `<span class="ex-rank">${rank[x.s]}순위</span>` : ''}<b>${esc(x.s)}</b><span class="muted">${T.basis === 'avg3' ? `최근 ${Math.min(3, x.n)}회 평균` : '최근'} ${r1(x.base)}/${x.max}점</span></div>
          <div class="ex-bar" aria-hidden="true"><i style="width:${pct}%"></i>${gp != null ? `<em style="left:${gp}%"></em>` : ''}</div>
          <div class="ex-tin"><label>목표 점수<input type="number" inputmode="numeric" min="0" max="${x.max}" data-goal="${esc(x.s)}" value="${x.goal === '' ? '' : x.goal}"></label>
            <label>주로 놓치는 배점<select data-pts="${esc(x.s)}">${[2, 3, 4].map(p => `<option value="${p}" ${p === x.pts ? 'selected' : ''}>${p}점</option>`).join('')}</select></label></div>
          <p class="ex-tres">${res}</p></li>`;
      }).join('');
      $('#ext-pri').innerHTML = todo.length ? `<ol class="ex-pri">${todo.map(x => `<li><b>${esc(x.s)}</b> ${x.pts}점짜리 ${x.need}문항 <span class="muted">(${r1(x.gap)}점)</span></li>`).join('')}</ol><p class="muted">적은 문항으로 목표에 닿는 과목부터 보여 드려요. 이 과목들의 틀린 문항을 오답노트에서 먼저 다시 풀어 보세요.</p>`
        : L.some(x => x.goal !== '' && x.gap <= 0) && !L.some(x => x.goal === '') ? '<p class="ex-okt">넣은 목표를 모두 넘었어요. 목표를 조금 올려 봐도 좋아요.</p>' : '<p class="muted">목표를 넣으면 몇 문항만 더 맞히면 되는 과목부터 순서대로 보여 드려요.</p>';
    };
    draw();
    $$('[data-basis]').forEach(b => (b.onclick = () => { T.basis = b.dataset.basis; save(); targetView(); }));
    list.addEventListener('change', e => {
      const t = e.target; let key;
      if (t.dataset.goal != null) { T.goals[t.dataset.goal] = t.value === '' ? '' : clamp(num(t.value), 0, 1000); key = `[data-pts="${cssq(t.dataset.goal)}"]`; }
      else if (t.dataset.pts != null) { T.pts[t.dataset.pts] = +t.value; key = `[data-pts="${cssq(t.dataset.pts)}"]`; }
      else return;
      save(); draw(); $(key, list)?.focus();
    });
  }

  // ═════════ 4. 실수 유형 체크 ═════════
  const MIS_KEY = 'ex.mistake';
  const TYPES = [['calc', '계산 실수'], ['read', '문제 잘못 읽음'], ['mark', '마킹 실수'], ['time', '시간 부족'], ['concept', '개념 부족']];
  const TLABEL = Object.fromEntries(TYPES);
  const TSHORT = { calc: '계산', read: '잘못 읽음', mark: '마킹', time: '시간', concept: '개념' };
  const CHECKS = {
    calc: ['계산한 줄마다 부호와 단위를 한 번 더 보기', '답을 고르기 전 대입하거나 어림셈으로 확인하기'],
    read: ['발문의 "옳은 것 / 옳지 않은 것"에 동그라미 치기', '조건과 숫자에 밑줄 긋고 읽기', '선지를 끝까지 다 읽고 고르기'],
    mark: ['한 페이지 끝날 때마다 바로 마킹하기', '마킹 시간 따로 남겨 두기', '마지막에 답안지 번호와 시험지 번호 맞춰 보기'],
    time: ['시간 배분 체크포인트 표 미리 정하기', '정한 시간 넘으면 표시하고 넘어가기', '쉬운 문항부터 먼저 확보하기'],
    concept: ['틀린 문항 개념을 오답노트에서 다시 풀기', '헷갈린 개념을 한 줄로 정리해 시험 전에 읽기'],
  };
  let misTab = 'tag', misRec = '';
  const misState = () => { const m = obj(store.get(MIS_KEY, {})); m.tags = obj(m.tags); m.check = obj(m.check); m.check.items = arr(m.check.items).filter(isObj); return m; };
  function mistakeView() {
    const m = misState(); const save = () => store.set(MIS_KEY, m);
    const notes = obj(store.get('notes', {}));
    const noteType = (recId, q) => { const tags = arr(obj(notes[`${recId}:${q}`]).tags); const hit = TYPES.find(([, l]) => tags.includes(l)); return hit ? hit[0] : ''; };
    const typeOf = (recId, q) => { const t = obj(m.tags[recId])[q]; return t === '-' ? '' : t && TLABEL[t] ? t : noteType(recId, q); };
    const tally = list => { const c = Object.fromEntries(TYPES.map(([k]) => [k, 0])); let tagged = 0, all = 0; for (const r of list) for (const w of r.wrong) { all++; const t = typeOf(r.id, w.q); if (t) { c[t]++; tagged++; } } return { c, tagged, all }; };
    const R = recs().filter(r => r.wrong.length).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const top = head('실수 유형 체크', 'tools') + seg('mt', [['tag', '기록별 체크'], ['stat', '유형 통계'], ['list', '체크리스트']], misTab);
    const bindTabs = () => $$('[data-mt]').forEach(b => (b.onclick = () => { misTab = b.dataset.mt; mistakeView(); }));
    if (!R.length && misTab !== 'list') { app.innerHTML = top + empty('틀린 문항이 있는 시험 기록이 아직 없어요. 시험을 보고 채점하면 여기서 틀린 이유를 붙일 수 있어요.', '<button type="button" class="btn pri" data-go="setup">시험 보러 가기</button>'); bindTabs(); return; }
    if (misTab === 'tag') {
      const rec = R.find(r => r.id === misRec) || R[0]; misRec = rec.id; const cnt = () => { const t = tally([rec]); return `${t.all}문항 중 ${t.tagged}문항에 이유를 붙였어요.`; };
      app.innerHTML = top + `<div class="card"><label class="ex-block">시험 기록<select id="exm-rec">${R.map(r => `<option value="${esc(r.id)}" ${r.id === rec.id ? 'selected' : ''}>${esc(recLabel(r))} · 틀림 ${r.wrong.length}</option>`).join('')}</select></label>
        <p class="muted" id="exm-cnt" aria-live="polite">${cnt()}</p></div>
        <div class="card"><p class="muted">문항마다 가장 큰 이유 하나를 골라 주세요. 다시 누르면 선택이 풀려요.</p><ul class="ex-mlist" id="exm-list">${rec.wrong.map(w => { const cur = typeOf(rec.id, w.q); return `<li><div class="ex-mq"><b>${esc(w.q)}번</b><span class="muted">내 답 ${esc(w.a)} · 정답 ${esc(w.k)}</span></div><div class="ex-mchips" role="radiogroup" aria-label="${esc(w.q)}번 실수 유형">${TYPES.map(([k, l]) => `<button type="button" class="chipb ${cur === k ? 'on' : ''}" role="radio" aria-checked="${cur === k}" data-q="${esc(w.q)}" data-t="${k}">${l}</button>`).join('')}</div></li>`; }).join('')}</ul>
        <p class="muted ex-foot">오답노트에 같은 이름의 태그가 있으면 미리 채워 둬요.</p></div>`;
      $('#exm-rec').onchange = e => { misRec = e.target.value; mistakeView(); };
      $('#exm-list').addEventListener('click', e => {
        const b = e.target.closest('[data-t]'); if (!b) return;
        const q = b.dataset.q, k = b.dataset.t; const cur = typeOf(rec.id, q);
        m.tags[rec.id] = obj(m.tags[rec.id]); m.tags[rec.id][q] = cur === k ? '-' : k; save();
        $$(`[data-q="${cssq(q)}"]`, $('#exm-list')).forEach(x => { const on = x.dataset.t === m.tags[rec.id][q]; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); });
        $('#exm-cnt').textContent = cnt();
      });
    } else if (misTab === 'stat') {
      const t = tally(R); const mx = Math.max(1, ...Object.values(t.c));
      const topType = Object.entries(t.c).sort((a, b) => b[1] - a[1])[0][0];
      app.innerHTML = top + (t.tagged ? `<div class="card"><div class="ch"><h3>쌓인 실수 유형</h3><span class="muted">${t.tagged}/${t.all}문항</span></div>
          <ul class="ex-hbars">${TYPES.map(([k, l]) => `<li><span>${l}</span><div class="ex-hbar" role="img" aria-label="${l} ${t.c[k]}문항"><i style="width:${(t.c[k] / mx) * 100}%"></i></div><b>${t.c[k]}</b><span class="ex-sub">${Math.round((t.c[k] / t.tagged) * 100)}%</span></li>`).join('')}</ul>
          <p class="ex-note">가장 많은 건 <b>${TLABEL[topType]}</b>예요. 체크리스트 탭에서 이걸 막는 습관 목록을 만들 수 있어요.</p>
          <button type="button" class="btn" data-mt="list">체크리스트 만들러 가기</button></div>
        <div class="card"><div class="ch"><h3>최근 시험별</h3></div><div class="ex-tablewrap"><table class="ex-table ex-small"><thead><tr><th>시험</th>${TYPES.map(([k]) => `<th class="ex-num">${TSHORT[k]}</th>`).join('')}</tr></thead><tbody>${R.slice(0, 8).map(r => { const c = tally([r]).c; return `<tr><td>${esc(recLabel(r))}</td>${TYPES.map(([k]) => `<td class="ex-num">${c[k] || '·'}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div></div>`
        : empty('아직 이유를 붙인 문항이 없어요. 기록별 체크 탭에서 틀린 문항마다 이유를 골라 주세요.', '<button type="button" class="btn pri" data-mt="tag">이유 붙이러 가기</button>'));
    } else {
      const items = m.check.items; const done = items.filter(i => i.done).length;
      app.innerHTML = top + `<div class="card"><div class="ch"><h3>다음 시험 전 체크리스트</h3>${items.length ? `<span class="muted">${done}/${items.length}</span>` : ''}</div>
        ${items.length ? `<div class="meter ex-meter"><i style="width:${(done / items.length) * 100}%"></i></div><ul class="ex-checks" id="exm-checks">${items.map((it, i) => `<li><button type="button" class="ex-cb ${it.done ? 'on' : ''}" role="checkbox" aria-checked="${!!it.done}" data-ci="${i}">${icon('exCheck')}<span>${esc(it.t)}</span>${it.type && TLABEL[it.type] ? `<em>${TLABEL[it.type]}</em>` : ''}</button><button type="button" class="iconbtn sm" data-cdel="${i}" aria-label="${esc(it.t)} 지우기">${icon('exTrash')}</button></li>`).join('')}</ul>${m.check.made ? `<p class="muted">${esc(m.check.made)}에 만든 목록이에요.</p>` : ''}`
        : `<p class="muted">${R.length ? '많이 나온 실수 유형을 바탕으로 시험 전에 확인할 습관 목록을 만들어 드려요.' : '시험 기록이 쌓이면 실수 유형에 맞춰 목록을 만들어 드려요. 지금은 직접 항목을 넣어도 돼요.'}</p>`}
        <form class="ex-addform" id="exm-add"><label class="ex-grow1"><span class="ex-sr">새 항목</span><input maxlength="60" placeholder="직접 추가 (예: 수학 22번은 마지막에)"></label><button class="btn" type="submit">추가</button></form>
        <div class="ex-actions">${R.length ? `<button type="button" class="btn pri" id="exm-make">${items.some(i => i.type) ? '내 실수로 다시 만들기' : '내 실수로 만들기'}</button>` : ''}${done ? '<button type="button" class="btn" id="exm-uncheck">체크 모두 풀기</button>' : ''}</div></div>`;
      $('#exm-make') && ($('#exm-make').onclick = async () => {
        if (items.some(i => i.type) && !(await ask('지금 목록을 새로 만든 목록으로 바꿀까요? 직접 넣은 항목은 남겨 둘게요.', '바꾸기'))) return;
        const t = tally(R); const order = Object.entries(t.c).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
        const use = order.length ? order : ['read', 'mark', 'time'];
        m.check.items = [...use.flatMap(k => CHECKS[k].map(x => ({ t: x, type: k, done: false }))), ...items.filter(i => !i.type)];
        m.check.made = today(); save(); toast(order.length ? '많이 나온 실수 유형으로 목록을 만들었어요' : '이유를 붙인 문항이 없어서 기본 목록으로 만들었어요'); mistakeView();
      });
      $('#exm-uncheck') && ($('#exm-uncheck').onclick = () => { items.forEach(i => (i.done = false)); save(); mistakeView(); });
      $('#exm-add').onsubmit = e => { e.preventDefault(); const v = $('input', e.target).value.trim(); if (!v) return; items.push({ t: v.slice(0, 60), done: false }); m.check.items = items; save(); mistakeView(); $('#exm-add input')?.focus(); };
      $('#exm-checks')?.addEventListener('click', e => {
        const c = e.target.closest('[data-ci]'), d = e.target.closest('[data-cdel]');
        if (c) { const i = c.dataset.ci; items[+i].done = !items[+i].done; save(); mistakeView(); $(`[data-ci="${i}"]`)?.focus(); }
        if (d) { items.splice(+d.dataset.cdel, 1); save(); mistakeView(); }
      });
    }
    bindTabs();
  }

  // ═════════ 5. 시험 전날·당일 체크리스트 ═════════
  const DD_KEY = 'ex.dday';
  const DEF = {
    eve: ['수험표', '신분증', '컴퓨터용 사인펜', '수정테이프', '아날로그 시계', '샤프·연필과 지우개', '도시락과 물', '따뜻한 겉옷', '시험장 위치와 가는 길 확인', '알람 두 개 맞추기', '평소 시간에 잠들기'],
    day: ['아침 가볍게 먹기', '수험표·신분증 다시 확인', '반입 금지 물품은 공식 안내대로 정리', '여유 있게 출발하기', '시험 전 화장실 다녀오기', '쉬는 시간에 다음 과목 체크포인트 보기', '과목 끝날 때 마킹 다시 확인'],
  };
  const DEF_TT = [['06:30', '일어나기'], ['07:20', '집에서 출발'], ['08:40', '1교시 국어'], ['10:30', '2교시 수학'], ['12:10', '점심 시간'], ['13:10', '3교시 영어'], ['14:50', '4교시 한국사'], ['15:35', '4교시 탐구']].map(([time, label]) => ({ time, label }));
  let ddTab = 'eve';
  const ddState = () => {
    const s = obj(store.get(DD_KEY, {}));
    for (const k of ['eve', 'day']) s[k] = Array.isArray(s[k]) ? s[k].filter(isObj) : DEF[k].map(t => ({ t, done: false }));
    s.tt = Array.isArray(s.tt) ? s.tt.filter(isObj) : DEF_TT.map(x => ({ ...x }));
    return s;
  };
  const nowHM = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const toMin = s => (/^\d\d:\d\d$/.test(s || '') ? +s.slice(0, 2) * 60 + +s.slice(3) : null);
  function ddayView() {
    const s = ddState(); const save = () => store.set(DD_KEY, s);
    const top = head('시험 전날·당일 체크', 'tools') + seg('dt', [['eve', '전날 준비물'], ['day', '당일 아침'], ['tt', '당일 시간표']], ddTab);
    if (ddTab !== 'tt') {
      const L = s[ddTab]; const done = L.filter(i => i.done).length;
      app.innerHTML = top + `<div class="card"><div class="ch"><h3>${ddTab === 'eve' ? '전날 밤에 챙길 것' : '당일 아침에 할 것'}</h3><span class="muted">${done}/${L.length}</span></div>
        <div class="meter ex-meter"><i style="width:${L.length ? (done / L.length) * 100 : 0}%"></i></div>
        ${L.length ? `<ul class="ex-checks" id="exd-list">${L.map((it, i) => `<li><button type="button" class="ex-cb ${it.done ? 'on' : ''}" role="checkbox" aria-checked="${!!it.done}" data-ci="${i}">${icon('exCheck')}<span>${esc(it.t)}</span>${it.c ? '<em>내 항목</em>' : ''}</button><button type="button" class="iconbtn sm" data-cdel="${i}" aria-label="${esc(it.t)} 지우기">${icon('exTrash')}</button></li>`).join('')}</ul>` : '<p class="muted">항목이 없어요. 아래에서 추가하거나 기본 목록을 되돌려 주세요.</p>'}
        ${L.length && done === L.length ? `<p class="ex-note ex-okt">${ddTab === 'eve' ? '다 챙겼어요. 이제 푹 자요.' : '준비 끝이에요. 연습한 대로만 하면 돼요.'}</p>` : ''}
        <form class="ex-addform" id="exd-add"><label class="ex-grow1"><span class="ex-sr">새 항목</span><input maxlength="40" placeholder="내 항목 추가 (예: 안경, 상비약)"></label><button class="btn" type="submit">추가</button></form>
        <div class="ex-actions"><button type="button" class="btn" id="exd-reset">체크 초기화</button><button type="button" class="btn" id="exd-def">기본 목록 되돌리기</button></div>
        <p class="muted ex-foot">반입할 수 있는 물품과 규칙은 해마다 바뀔 수 있어요. 시험 전에 수험표와 공식 안내를 꼭 확인해 주세요.</p></div>`;
      $('#exd-list')?.addEventListener('click', e => {
        const c = e.target.closest('[data-ci]'), d = e.target.closest('[data-cdel]');
        if (c) { const i = c.dataset.ci; L[+i].done = !L[+i].done; save(); ddayView(); $(`[data-ci="${i}"]`)?.focus(); }
        if (d) { const i = +d.dataset.cdel, it = L[i]; ask(`'${it.t}' 항목을 지울까요?`, '지우기').then(ok => { if (ok) { L.splice(i, 1); save(); ddayView(); } }); }
      });
      $('#exd-add').onsubmit = e => { e.preventDefault(); const v = $('input', e.target).value.trim(); if (!v) return; L.push({ t: v.slice(0, 40), done: false, c: 1 }); save(); ddayView(); $('#exd-add input')?.focus(); };
      $('#exd-reset').onclick = () => ask('체크 표시를 모두 풀까요? 항목은 그대로 남아요.', '초기화').then(ok => { if (ok) { L.forEach(i => (i.done = false)); save(); ddayView(); toast('체크를 초기화했어요'); } });
      $('#exd-def').onclick = () => ask('기본 항목을 되돌릴까요? 내가 넣은 항목은 남기고 체크는 모두 풀어요.', '되돌리기').then(ok => { if (ok) { s[ddTab] = [...DEF[ddTab].map(t => ({ t, done: false })), ...L.filter(i => i.c).map(i => ({ ...i, done: false }))]; save(); ddayView(); } });
    } else {
      const T = s.tt.slice().sort((a, b) => (toMin(a.time) ?? 9999) - (toMin(b.time) ?? 9999));
      const now = toMin(nowHM()); const next = T.find(r => toMin(r.time) != null && toMin(r.time) > now);
      const left = next ? toMin(next.time) - now : 0;
      app.innerHTML = top + `<div class="card ex-nextc">${next ? `<span class="muted">지금 ${nowHM()} · 다음 일정</span><b>${esc(next.time)} ${esc(next.label || '일정')}</b><span class="ex-sub">${left >= 60 ? Math.floor(left / 60) + '시간 ' : ''}${left % 60}분 남았어요</span>` : `<span class="muted">지금 ${nowHM()}</span><b>오늘 일정이 모두 지났어요</b>`}</div>
        <div class="card"><div class="ch"><h3>당일 시간표 (앱 기준)</h3></div>
          <p class="muted">앱이 쓰는 기준으로 넣어 둔 예시예요. 실제 입실·시험 시각은 수험표와 공식 안내로 꼭 확인하고 고쳐 주세요.</p>
          ${T.length ? `<ul class="ex-tt" id="exd-tt">${T.map(r => { const i = s.tt.indexOf(r); const past = toMin(r.time) != null && toMin(r.time) <= now; return `<li class="${r === next ? 'ex-now' : past ? 'ex-past' : ''}"><label><span class="ex-sr">시각</span><input type="time" data-ti="${i}" data-tf="time" value="${esc(r.time)}"></label><label class="ex-grow1"><span class="ex-sr">할 일</span><input maxlength="30" data-ti="${i}" data-tf="label" placeholder="할 일" value="${esc(r.label)}"></label><button type="button" class="iconbtn sm" data-tdel="${i}" aria-label="${esc(r.label || '일정')} 지우기">${icon('exTrash')}</button></li>`; }).join('')}</ul>` : '<p class="muted">일정이 없어요. 추가하거나 예시 시간표를 되돌려 주세요.</p>'}
          <div class="ex-actions"><button type="button" class="btn" id="exd-tadd">${icon('exPlus')}일정 추가</button><button type="button" class="btn" id="exd-tdef">예시 시간표로 되돌리기</button></div></div>`;
      const box = $('#exd-tt');
      box?.addEventListener('change', e => { const t = e.target; if (t.dataset.ti == null) return; s.tt[+t.dataset.ti][t.dataset.tf] = t.value.slice(0, 30); save(); if (t.dataset.tf === 'time') ddayView(); });
      box?.addEventListener('click', e => { const d = e.target.closest('[data-tdel]'); if (!d) return; s.tt.splice(+d.dataset.tdel, 1); save(); ddayView(); });
      $('#exd-tadd').onclick = () => { s.tt.push({ time: '', label: '' }); save(); ddayView(); $$('#exd-tt input[data-tf="time"]').pop()?.focus(); };
      $('#exd-tdef').onclick = () => ask('시간표를 예시로 되돌릴까요? 고친 내용은 사라져요.', '되돌리기').then(ok => { if (ok) { s.tt = DEF_TT.map(x => ({ ...x })); save(); ddayView(); } });
    }
    $$('[data-dt]').forEach(b => (b.onclick = () => { ddTab = b.dataset.dt; ddayView(); }));
  }

  // ═════════ 6. 시험 비교 ═════════
  let cmp = { s: '', a: '', b: '' };
  function compareView() {
    const M = bySubject(); const subs = Object.keys(M).filter(s => M[s].length >= 2).sort((x, y) => (lastOf(M[y]).date > lastOf(M[x]).date ? 1 : -1));
    if (!subs.length) {
      app.innerHTML = head('시험 비교', 'tools') + empty('같은 과목 시험 기록이 두 개 이상 있어야 비교할 수 있어요. 한 번 더 풀어 보고 와 주세요.', '<button type="button" class="btn pri" data-go="setup">시험 보러 가기</button>');
      return;
    }
    if (!subs.includes(cmp.s)) cmp = { s: subs[0], a: '', b: '' };
    const L = M[cmp.s];
    if (!L.find(r => r.id === cmp.a)) cmp.a = L[L.length - 2].id;
    if (!L.find(r => r.id === cmp.b) || cmp.b === cmp.a) cmp.b = (lastOf(L).id !== cmp.a ? lastOf(L) : L.find(r => r.id !== cmp.a)).id;
    const A = L.find(r => r.id === cmp.a), B = L.find(r => r.id === cmp.b);
    const opt = sel => L.slice().reverse().map(r => `<option value="${esc(r.id)}" ${r.id === sel ? 'selected' : ''}>${esc(recLabel(r))} · ${r.score}점</option>`).join('');
    const pct = r => (r.max ? (r.score / r.max) * 100 : 0);
    const row = (label, a, b, d, good, unit = '') => `<tr><th scope="row">${label}</th><td class="ex-num">${a}</td><td class="ex-num">${b}</td><td class="ex-num ${d == null || Math.abs(d) < 0.05 ? '' : (d > 0) === good ? 'ex-okt' : 'ex-bad'}">${d == null ? '-' : sign(d) + unit}</td></tr>`;
    const wa = new Set(A.wrong.map(w => String(w.q))), wb = new Set(B.wrong.map(w => String(w.q)));
    const both = [...wa].filter(q => wb.has(q)), onlyA = [...wa].filter(q => !wb.has(q)), onlyB = [...wb].filter(q => !wa.has(q));
    const qs = l => (l.length ? `<div class="ex-qs">${l.sort((x, y) => x - y).map(q => `<span>${esc(q)}</span>`).join('')}</div>` : '<p class="muted">없어요</p>');
    const sameMax = A.max === B.max;
    const paceOk = Array.isArray(A.pace) && Array.isArray(B.pace) && A.pace.length && B.pace.length;
    app.innerHTML = head('시험 비교', 'tools') + `
      <div class="ex-chiprow" aria-label="과목">${subs.map(s => `<button type="button" class="chipb ${s === cmp.s ? 'on' : ''}" data-cs="${esc(s)}" aria-pressed="${s === cmp.s}">${esc(s)} <span class="ex-cnt">${M[s].length}</span></button>`).join('')}</div>
      <div class="card"><div class="ex-pick"><label>A 시험<select id="exc-a">${opt(cmp.a)}</select></label><button type="button" class="iconbtn ex-swap" id="exc-swap" aria-label="A와 B 바꾸기">${icon('exCompare')}</button><label>B 시험<select id="exc-b">${opt(cmp.b)}</select></label></div></div>
      <div class="card"><div class="ch"><h3>나란히 보기</h3></div><div class="ex-tablewrap"><table class="ex-table ex-cmp"><thead><tr><th></th><th class="ex-num">A</th><th class="ex-num">B</th><th class="ex-num">B − A</th></tr></thead><tbody>
        ${row('날짜', esc(A.date.slice(2).replace(/-/g, '.')), esc(B.date.slice(2).replace(/-/g, '.')), null)}
        ${row('점수', `${A.score}/${A.max}`, `${B.score}/${B.max}`, sameMax ? B.score - A.score : null, true)}
        ${row('득점률', r1(pct(A)) + '%', r1(pct(B)) + '%', pct(B) - pct(A), true, '%p')}
        ${row('맞은 수', `${num(A.right)}/${A.total}`, `${num(B.right)}/${B.total}`, num(B.right) - num(A.right), true)}
        ${row('틀린 수', A.wrong.length, B.wrong.length, B.wrong.length - A.wrong.length, false)}
        ${row('걸린 시간', A.used ? fmt(A.used) : '-', B.used ? fmt(B.used) : '-', A.used && B.used ? (B.used - A.used) / 60 : null, false, '분')}
      </tbody></table></div>${sameMax ? '' : '<p class="muted">만점이 달라서 점수 차이 대신 득점률로 비교해 주세요.</p>'}</div>
      <div class="card"><div class="ch"><h3>틀린 문항 겹침</h3></div>
        <div class="ex-ov"><div><h4>둘 다 틀림 <span class="ex-cnt">${both.length}</span></h4>${qs(both)}</div><div><h4>A에서만 <span class="ex-cnt">${onlyA.length}</span></h4>${qs(onlyA)}</div><div><h4>B에서만 <span class="ex-cnt">${onlyB.length}</span></h4>${qs(onlyB)}</div></div>
        <p class="muted ex-foot">번호가 같아도 시험지가 다르면 다른 문제예요. 같은 번호대에서 계속 틀린다면 그 자리에 자주 나오는 유형을 따로 연습해 보세요.</p></div>
      ${paceOk ? `<div class="card"><div class="ch"><h3>구간별 걸린 시간</h3></div><div class="ex-tablewrap"><table class="ex-table"><thead><tr><th>구간</th><th class="ex-num">A</th><th class="ex-num">B</th></tr></thead><tbody>${A.pace.map((p, i) => { const q = B.pace[i]; return isObj(p) ? `<tr><td>${esc(p.s)}~${esc(p.e)}번</td><td class="ex-num">${p.sec == null ? '-' : fmt(p.sec)}</td><td class="ex-num">${isObj(q) && q.sec != null ? fmt(q.sec) : '-'}</td></tr>` : ''; }).join('')}</tbody></table></div></div>` : ''}`;
    $$('[data-cs]').forEach(b => (b.onclick = () => { cmp = { s: b.dataset.cs, a: '', b: '' }; compareView(); }));
    $('#exc-a').onchange = e => { if (e.target.value === cmp.b) { cmp = { s: cmp.s, a: cmp.b, b: cmp.a }; } else cmp.a = e.target.value; compareView(); };
    $('#exc-b').onchange = e => { if (e.target.value === cmp.a) { cmp = { s: cmp.s, a: cmp.b, b: cmp.a }; } else cmp.b = e.target.value; compareView(); };
    $('#exc-swap').onclick = () => { cmp = { s: cmp.s, a: cmp.b, b: cmp.a }; compareView(); $('#exc-swap')?.focus(); };
  }
}
