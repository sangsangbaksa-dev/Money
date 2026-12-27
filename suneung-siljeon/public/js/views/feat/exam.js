// 수능실전 기능 모듈: exam (실전·성적)
// 화면: ex-pace 시간 배분표, ex-grade 내신 성적 계산기 (나머지 ex-target·ex-mistake·ex-dday·ex-compare는 exam2.js)
// 아이콘과 exam 도구 목록(6개 전부)은 목록 순서를 지키려고 여기서 한꺼번에 등록해요.
// 저장 키: ex.pace, ex.grade
export function register(api) {
  const { store, app, $, $$, esc, icon, head, toast, ask, fmt, num, isObj, printInProgress, printPageOnly } = api;
  const uid = api.newId; // api.uid는 기기 아이디(항상 같은 값)라 기록 아이디로 쓰면 안 돼요
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (isObj(v) ? v : {});
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const r1 = v => Math.round(v * 10) / 10;
  const r2 = v => Math.round(v * 100) / 100;
  const has = v => v !== '' && v != null && Number.isFinite(+v);
  const has0 = v => has(v) && +v >= 0; // 원점수·평균처럼 음수가 될 수 없는 값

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
  api.addTool({ id: 'ex-pace', view: 'ex-pace', group: 'exam', icon: 'exPace', title: '시간 배분표', sub: '몇 분까지 몇 번' });
  api.addTool({ id: 'ex-dday', view: 'ex-dday', group: 'exam', icon: 'exBag', title: '시험 전날·당일 체크', sub: '준비물과 당일 시간표' });
  api.addTool({ id: 'ex-target', view: 'ex-target', group: 'exam', icon: 'target', title: '목표까지 몇 문항', sub: '과목별로 더 맞혀야 할 문항' });
  api.addTool({ id: 'ex-mistake', view: 'ex-mistake', group: 'exam', icon: 'exFlag', title: '실수 유형 체크', sub: '틀린 이유 모아 보고 체크리스트로' });
  api.addTool({ id: 'ex-compare', view: 'ex-compare', group: 'exam', icon: 'exCompare', title: '시험 비교', sub: '두 시험을 나란히 놓고 봅니다' });
  api.addTool({ id: 'ex-grade', view: 'ex-grade', group: 'exam', icon: 'exCalc', title: '내신 성적 계산기', sub: 'Z점수와 단위수 가중 평균' });

  // ───────── 공통: 과목별 기록 ─────────
  const lastOf = l => l[l.length - 1];

  // ═════════ 1. 시간 배분 플래너 ═════════
  // 휴지통을 빠르게 두 번 눌러도 하나만 지우고, 되돌리기 알림을 붙여요
  let lastDel = -1e9;
  // open()은 [목록, 저장하고 다시 그리기]예요. 되돌릴 때 새로 읽어서 그 사이에 고친 것은 남겨요
  const removeAt = (open, i) => {
    if (performance.now() - lastDel < 400) return;
    lastDel = performance.now();
    const [list, done] = open(), [gone] = list.splice(i, 1); done();
    const view = document.body.dataset.view;
    toast('삭제했습니다', '', () => {
      if (document.body.dataset.view !== view) return toast('화면이 바뀌어 되돌리지 않았습니다');
      const [now, redo] = open(); now.splice(Math.min(i, now.length), 0, gone); redo();
    });
  };
  const PACE_KEY = 'ex.pace';
  let paceDraft = null, paceBase, paceOwner;
  const clearPlan = () => { paceDraft = null; paceBase = paceOwner = undefined; };
  for (const event of ['md-user', 'md-wipe']) globalThis.addEventListener?.(event, clearPlan);
  // 같은 학생의 첫 계정 확인은 화면을 연 뒤에 끝날 수 있습니다.
  const syncPlanOwner = () => {
    const owner = store.get('owner', null);
    const same = paceOwner == null || paceOwner === owner;
    if (!same) clearPlan();
    paceOwner = owner;
    return same;
  };
  // 동기화로 속성 순서만 달라진 계획은 같은 내용입니다.
  const planText = plan => JSON.stringify(plan, (_, value) =>
    isObj(value) ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
  const readPlans = () => {
    const state = store.get(PACE_KEY, { plans: [] });
    return Array.isArray(state?.plans) && state.plans.every(isObj) ? state : null;
  };
  const writePlans = state => {
    if (store.set(PACE_KEY, state, { durable: true }) !== false) return true;
    toast('계획을 저장하지 못했습니다. 저장 공간을 확인한 뒤 다시 시도해 주세요.');
    return false;
  };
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
      const to = Math.min(200, Math.round(num(s.to))), min = Math.max(0, num(s.min));
      if (!(to >= from)) continue; // 문항 수가 0 이하인 구간은 건너뛰어요
      el += min;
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
      <div class="ex-tablewrap"><table class="ex-table"><thead><tr><th>#</th><th>경과${st ? '·시각' : ''}</th><th>끝낼 번호</th><th class="ex-num">문항당</th></tr></thead><tbody>${body}${bufRow}</tbody></table></div>`;
  }
  function paceView() {
    syncPlanOwner();
    const state = readPlans(), plans = state?.plans || [];
    if (api.fixIds(plans)) writePlans(state);
    if (!paceDraft) paceDraft = newPlan();
    const d = paceDraft, P = presets();
    app.innerHTML = head('시간 배분표', 'tools') + `
      <div class="card"><div class="ch"><h3>시험 정하기</h3></div>
        ${P.length ? `<div class="ex-chiprow" aria-label="과목 빠르게 고르기">${P.map((p, i) => `<button type="button" class="chipb ${p.name === d.subj ? 'on' : ''}" data-pre="${i}">${esc(p.name)} ${p.min}분</button>`).join('')}</div>` : ''}
        <div class="ex-form">
          <label class="ex-wide">계획 이름<input id="exp-name" maxlength="40" value="${esc(d.name)}"></label>
          <label>과목<input id="exp-subj" maxlength="20" value="${esc(d.subj)}"></label>
          <label>시험 시간(분)<input id="exp-total" type="number" inputmode="numeric" min="5" max="300" value="${num(d.total)}"></label>
          <label>문항 수<input id="exp-q" type="number" inputmode="numeric" min="1" max="200" value="${num(d.q)}"></label>
          <label>마킹·검토(분)<input id="exp-buf" type="number" inputmode="numeric" min="0" max="60" value="${num(d.buf)}"></label>
          <label>시작 시각 (선택)<input id="exp-start" type="time" value="${esc(d.start || '')}"></label>
          <label>구간 수<input id="exp-parts" type="number" inputmode="numeric" min="1" max="10" value="${num(d.parts) || 4}"></label>
          <label class="ex-wide">나누는 방식<select id="exp-mode"><option value="even" ${d.mode === 'even' ? 'selected' : ''}>문항 수대로 고르게</option><option value="back" ${d.mode !== 'even' ? 'selected' : ''}>뒤로 갈수록 시간 더 (어려운 문항이 뒤에 있을 때)</option></select></label>
        </div>
        <button type="button" class="btn ex-full" id="exp-auto">이 설정으로 구간 다시 나누기</button>
      </div>
      <div class="card"><div class="ch"><h3>구간별 목표 시간</h3><button type="button" class="link" id="exp-add">구간 추가</button></div>
        <p class="muted">구간이 끝나는 번호와 쓸 시간을 고치면 아래 표가 바뀝니다.</p>
        <div id="exp-segs" class="ex-segs"></div>
        <p id="exp-sum" class="ex-note" aria-live="polite"></p>
      </div>
      <div class="card"><div class="ch"><h3>몇 분까지 몇 번</h3></div>
        <div id="exp-table"></div>
        <div class="ex-actions"><button type="button" class="btn pri" id="exp-save">${d.id ? '계획 덮어쓰기' : '계획 저장'}</button><button type="button" class="btn" id="exp-print">${icon('print')}인쇄</button>${d.id ? '<button type="button" class="btn" id="exp-new">새 계획</button>' : ''}</div>
      </div>
      <div class="card"><div class="ch"><h3>저장한 계획</h3></div>
        ${plans.length ? `<ul class="ex-list" id="exp-plans">${plans.map(p => `<li class="${p.id === d.id ? 'ex-cur' : ''}"><div><b>${esc(p.name)}</b><span class="muted">${esc(p.subj)} · ${num(p.total)}분 · ${num(p.q)}문항 · 구간 ${arr(p.segs).length}개</span></div><div class="ex-rowbtn"><button type="button" class="btn" data-load="${esc(p.id)}">불러오기</button><button type="button" class="iconbtn" data-pdel="${esc(p.id)}" aria-label="${esc(p.name)} 삭제">${icon('exTrash')}</button></div></li>`).join('')}</ul>` : `<p class="muted">${state ? '아직 저장한 계획이 없습니다.' : '저장한 계획을 확인할 수 없습니다.'}</p>`}
      </div>
      <div class="ex-print" id="exp-print-area"></div>`;

    const segBox = $('#exp-segs');
    const current = () => paceDraft === d && syncPlanOwner() && segBox === $('#exp-segs');
    const drawSegs = () => {
      let from = 1;
      segBox.innerHTML = d.segs.map((s, i) => { const f = from; from = Math.max(from, Math.min(200, Math.round(num(s.to))) + 1); return `<div class="ex-segrow"><span class="ex-range">${f}번 ~</span><label><span class="ex-sr">${i + 1}구간 끝 번호</span><input type="number" inputmode="numeric" min="1" max="200" data-si="${i}" data-sf="to" value="${num(s.to)}"><span>번</span></label><label><span class="ex-sr">${i + 1}구간 시간(분)</span><input type="number" inputmode="numeric" min="0" max="300" data-si="${i}" data-sf="min" value="${num(s.min)}"><span>분</span></label><button type="button" class="iconbtn sm" data-sdel="${i}" aria-label="${i + 1}구간 지우기" ${d.segs.length < 2 ? 'disabled' : ''}>${icon('exTrash')}</button></div>`; }).join('');
    };
    const refresh = () => {
      const rows = paceRows(d), buf = num(d.buf), segSum = rows.reduce((a, r) => a + r.min, 0), used = segSum + buf, total = num(d.total);
      const lastTo = rows.length ? lastOf(rows).to : 0; const msgs = [`구간 합 ${segSum}분 + 검토 ${buf}분 = <b>${used}분</b> / 시험 ${total}분`];
      if (used > total) msgs.push(`<span class="ex-bad">${used - total}분 넘칩니다. 어느 구간을 줄여 주세요.</span>`);
      else if (used < total) msgs.push(`<span class="ex-warnt">${total - used}분이 남습니다. 어려운 구간이나 검토에 더 써도 됩니다.</span>`);
      if (rows.length && lastTo !== num(d.q)) msgs.push(`<span class="ex-warnt">마지막 구간이 ${lastTo}번에서 끝납니다. 문항 수는 ${num(d.q)}개입니다.</span>`);
      const sum = $('#exp-sum'), sh = msgs.join('<br>'); if (sum.innerHTML !== sh) sum.innerHTML = sh; // 같은 안내를 입력마다 다시 읽지 않게
      $('#exp-table').innerHTML = rows.length ? paceTable(d) : '<p class="muted">구간을 하나 이상 만들어 주세요.</p>';
    };
    if (!Array.isArray(d.segs)) d.segs = [];
    drawSegs(); refresh();

    const field = (id, k, isNum) => $(id).addEventListener('input', e => { d[k] = isNum ? num(e.target.value) : e.target.value; refresh(); });
    field('#exp-name', 'name'); field('#exp-subj', 'subj');
    // 저장한 계획을 연 채 과목을 바꾸면 새 계획이에요. 원래 계획을 덮어쓰지 않아요
    $('#exp-subj').addEventListener('change', () => {
      const saved = plans.find(p => p.id === d.id);
      if (!saved || saved.subj === d.subj) return;
      d.id = ''; if (d.name === saved.name) $('#exp-name').value = d.name = (d.subj || '시험') + ' 시간 배분';
      // 화면을 다시 그리면 바로 누른 저장 버튼이 바뀌어 첫 클릭이 사라져요. 달라진 곳만 고쳐요
      $('#exp-save').textContent = '계획 저장'; $('.ex-cur')?.classList.remove('ex-cur');
      $$('[data-pre]').forEach(b => b.classList.toggle('on', P[+b.dataset.pre].name === d.subj));
    }); field('#exp-total', 'total', 1); field('#exp-q', 'q', 1); field('#exp-buf', 'buf', 1); field('#exp-start', 'start'); field('#exp-parts', 'parts', 1);
    $('#exp-mode').onchange = e => { d.mode = e.target.value; };
    segBox.addEventListener('input', e => { const t = e.target; if (!t.dataset.si) return; d.segs[+t.dataset.si][t.dataset.sf] = num(t.value); refresh(); });
    segBox.addEventListener('change', e => { const t = e.target; if (t.dataset.sf !== 'to') return; const ri = $$('[data-sf="to"]', segBox).indexOf(t); drawSegs(); $$('[data-sf="min"]', segBox)[ri]?.focus(); });
    segBox.addEventListener('click', e => { const b = e.target.closest('[data-sdel]'); if (!b || d.segs.length < 2) return; const at = +b.dataset.sdel; removeAt(() => [d.segs, () => { if (paceDraft !== d) return; drawSegs(); refresh(); $$('[data-sdel]', segBox)[Math.min(at, d.segs.length - 1)]?.focus(); }], at); });
    $('#exp-add').onclick = () => { const last = lastOf(d.segs); if (num(last?.to) >= 200) return toast('200번까지만 나눌 수 있습니다'); d.segs.push({ to: Math.min(200, Math.max(num(last?.to) + 5, num(d.q))), min: 10 }); drawSegs(); refresh(); $$('[data-sf="to"]', segBox).pop()?.focus(); };
    $('#exp-auto').onclick = () => { d.segs = autoSegs(num(d.q), Math.max(1, num(d.total) - num(d.buf)), num(d.parts) || 4, d.mode); drawSegs(); refresh(); toast('구간을 새로 나눴습니다'); };
    $$('[data-pre]').forEach(b => (b.onclick = () => { const p = P[+b.dataset.pre]; const keep = p.name === d.subj ? d.id : ''; paceDraft = { ...newPlan(p), start: d.start, id: keep, name: keep ? d.name : p.name + ' 시간 배분' }; paceView(); $$('[data-pre]')[+b.dataset.pre]?.focus(); }));
    $('#exp-save').onclick = () => {
      if (!current()) return;
      if (!d.segs.length) return toast('구간을 먼저 만들어 주세요');
      if (d.segs.some(s => num(s.min) < 0)) return toast('구간 시간은 0분 이상으로 입력해 주세요');
      const saved = plans.find(p => p.id === d.id);
      if (saved && saved.subj !== d.subj) d.id = '';
      const fresh = readPlans();
      if (!fresh) return toast('기존 계획을 확인하지 못해 저장하지 않았습니다.');
      const all = fresh.plans, i = d.id ? all.findIndex(p => p.id === d.id) : -1;
      // 다른 탭에서 고치거나 지운 계획은 건드리지 않고 작성한 내용을 사본으로 남깁니다.
      const conflict = d.id && (i < 0 || planText(all[i]) !== paceBase);
      if ((i < 0 || conflict) && all.length >= 30) return toast('계획은 30개까지 저장할 수 있습니다. 저장한 계획을 먼저 정리해 주세요.');
      const copy = JSON.parse(JSON.stringify(d));
      if (i < 0 || conflict) copy.id = uid();
      copy.name = String(d.name || '').trim().slice(0, 40) || (d.subj || '시험') + ' 시간 배분';
      const cl = (k, lo, hi) => { copy[k] = Math.min(hi, Math.max(lo, Math.round(num(d[k])) || lo)); };
      cl('total', 5, 300); cl('q', 1, 200); cl('buf', 0, 60); cl('parts', 1, 10);
      if (i >= 0 && !conflict) all[i] = copy; else all.unshift(copy);
      if (!writePlans(fresh)) return;
      paceBase = planText(copy); paceDraft = copy;
      toast(conflict ? '기존 계획이 바뀌어 새 계획으로 저장했습니다.' : '계획을 저장했습니다'); paceView();
    };
    $('#exp-new') && ($('#exp-new').onclick = () => { paceDraft = newPlan(); paceView(); });
    $('#exp-print').onclick = () => {
      if (printInProgress()) return toast('인쇄 미리보기를 닫은 뒤 다시 시도해 주세요.');
      if (!d.segs.length) return toast('구간을 먼저 만들어 주세요');
      $('#exp-print-area').innerHTML = paceTable(d, true) + '<p class="ex-printnote">수능실전 시간 배분표</p>';
      printPageOnly('ex-printing');
    };
    $('#exp-plans')?.addEventListener('click', e => {
      const l = e.target.closest('[data-load]'), x = e.target.closest('[data-pdel]');
      if (!current()) return;
      if (l) {
        const p = readPlans()?.plans.find(q => q.id === l.dataset.load);
        if (!p) { paceView(); return toast('계획을 찾을 수 없습니다. 목록을 확인해 주세요.'); }
        paceBase = planText(p); paceDraft = JSON.parse(paceBase);
        paceDraft.segs = arr(paceDraft.segs).filter(isObj);
        paceView(); toast('계획을 불러왔습니다'); window.scrollTo?.(0, 0);
      }
      if (x) {
        const p = plans.find(q => q.id === x.dataset.pdel); if (!p) return;
        ask(`'${p.name}' 계획을 지우시겠습니까?`, '지우기').then(ok => {
          if (!ok || !current()) return;
          const fresh = readPlans(), i = fresh?.plans.findIndex(q => q.id === p.id) ?? -1;
          if (i < 0 || planText(fresh.plans[i]) !== planText(p)) { paceView(); return toast('계획이 바뀌어 지우지 않았습니다.'); }
          fresh.plans.splice(i, 1);
          if (!writePlans(fresh)) return;
          if (d.id === p.id) d.id = '';
          paceView();
        });
      }
    });
  }

  // ═════════ 2. 내신 성적 계산기 ═════════
  const GRADE_KEY = 'ex.grade';
  const gradeState = () => {
    const g = obj(store.get(GRADE_KEY, {}));
    g.sems = arr(g.sems).filter(isObj); g.cuts = obj(g.cuts); g.cuts.n = g.cuts.n === 9 ? 9 : 5; g.cuts.pct = arr(g.cuts.pct);
    let fixed = false;
    if (!g.sems.length) g.sems.push({ id: 'sem1', name: '1학년 1학기', rows: [] }); // 저장 전 기본 학기: 다시 읽어도 같은 아이디여야 edit가 찾아요
    else fixed = api.fixIds(g.sems); // 예전 버전에서 모든 학기가 같은 아이디를 가졌던 것 고침
    if (!g.sems.find(s => s.id === g.cur)) g.cur = lastOf(g.sems).id;
    for (const s of g.sems) { s.rows = arr(s.rows).filter(isObj); s.name = String(s.name || '학기'); if (api.fixIds(s.rows)) fixed = true; }
    if (fixed) store.set(GRADE_KEY, g);
    return g;
  };
  // 상대평가 누적 비율 기본값(%). 5등급은 2025학년도 고1부터, 9등급은 그 전 입학생
  const STD5 = [10, 34, 66, 90], STD9 = [4, 11, 23, 40, 60, 77, 89, 96];
  const blankRow = () => ({ id: uid(), subj: '', unit: '', raw: '', avg: '', sd: '', rank: '', n: '' });
  const cutsValid = c => { const p = c.pct.slice(0, c.n - 1); return p.length === c.n - 1 && p.every((x, i) => has(x) && +x > 0 && +x < 100 && (i === 0 || +x > +p[i - 1])); };
  const calcRow = (r, cuts) => {
    const o = {};
    if (has0(r.raw) && has0(r.avg) && has(r.sd) && +r.sd > 0) o.z = (+r.raw - +r.avg) / +r.sd;
    if (has(r.rank) && has(r.n) && +r.n > 0 && +r.rank > 0 && +r.rank <= +r.n) {
      o.pct = (+r.rank / +r.n) * 100;
      // 등급별 누적 인원은 수강자 수 × 누적 비율을 반올림한 수예요(학생부 기재요령). 178명의 10%는 17.8명이라 18등까지 1등급
      if (cutsValid(cuts)) { const p = cuts.pct.slice(0, cuts.n - 1).map(Number); const i = p.findIndex(x => +r.rank <= Math.round(+r.n * x / 100 + 1e-9)); o.grade = i < 0 ? cuts.n : i + 1; }
    }
    return o;
  };
  const semSummary = (s, cuts) => {
    let u = 0, zu = 0, zw = 0, ru = 0, rw = 0, gu = 0, gw = 0;
    for (const r of s.rows) {
      const unit = has(r.unit) && +r.unit > 0 ? +r.unit : 0; if (!unit) continue; u += unit; const c = calcRow(r, cuts);
      if (c.z != null) { zu += unit; zw += c.z * unit; }
      if (has0(r.raw)) { ru += unit; rw += +r.raw * unit; }
      if (c.grade != null) { gu += unit; gw += c.grade * unit; }
    }
    return { unit: r2(u), z: zu ? zw / zu : null, raw: ru ? rw / ru : null, grade: gu ? gw / gu : null };
  };
  const fmtZ = z => { if (z == null) return '-'; const v = r2(z); return v === 0 ? '0.00' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(2); };
  function gradeView() {
    const g = gradeState(); const sem = g.sems.find(s => s.id === g.cur); const cuts = g.cuts;
    // 화면을 그린 뒤 다른 기기에서 받아 온 내용을 덮지 않도록, 저장할 때마다 저장소에서 다시 읽어 바꿀 곳만 고쳐 씁니다.
    // fn이 false를 돌려주면(고칠 학기·과목이 사라짐) 저장하지 않아요.
    const edit = fn => { const g2 = gradeState(), s2 = g2.sems.find(x => x.id === sem.id); if (fn(g2, s2) === false) return false; store.set(GRADE_KEY, g2); return true; };
    const rowHtml = (r, i) => `<div class="ex-grow" data-ri="${i}">
        <div class="ex-gtop"><label class="ex-grow1"><span class="ex-sr">과목 이름</span><input data-f="subj" maxlength="20" placeholder="과목 이름 (예: 국어)" value="${esc(r.subj)}"></label><button type="button" class="iconbtn sm" data-rdel="${i}" aria-label="${esc(r.subj || (i + 1) + '번째 과목')} 지우기">${icon('exTrash')}</button></div>
        <div class="ex-gin">
          <label>단위수<input data-f="unit" type="number" inputmode="decimal" min="0" max="10" value="${esc(r.unit)}"></label>
          <label>원점수<input data-f="raw" type="number" inputmode="decimal" min="0" max="200" value="${esc(r.raw)}"></label>
          <label>평균<input data-f="avg" type="number" inputmode="decimal" min="0" max="200" value="${esc(r.avg)}"></label>
          <label>표준편차<input data-f="sd" type="number" inputmode="decimal" min="0" max="100" value="${esc(r.sd)}"></label>
          <label>석차 (선택)<input data-f="rank" type="number" inputmode="numeric" min="1" value="${esc(r.rank)}"></label>
          <label>수강자 수 (선택)<input data-f="n" type="number" inputmode="numeric" min="1" value="${esc(r.n)}"></label>
        </div>
        <p class="ex-gres" data-res="${i}" aria-live="polite"></p></div>`;
    app.innerHTML = head('내신 성적 계산기', 'tools') + `
      <div class="ex-chiprow" aria-label="학기">${g.sems.map(s => `<button type="button" class="chipb ${s.id === g.cur ? 'on' : ''}" data-sem="${esc(s.id)}" aria-pressed="${s.id === g.cur}">${esc(s.name)}</button>`).join('')}<button type="button" class="chipb ex-addchip" id="exg-addsem">${icon('exPlus')}학기 추가</button></div>
      <div class="grid4 ex-tiles" id="exg-sum"></div>
      <div class="card"><div class="ch" id="exg-semhead"><h3>${esc(sem.name)} 과목</h3><div class="ex-rowbtn"><button type="button" class="link" id="exg-ren">이름 바꾸기</button>${g.sems.length > 1 ? '<button type="button" class="link danger" id="exg-delsem">학기 지우기</button>' : ''}</div></div>
        ${sem.rows.length ? '' : '<p class="muted">성적표의 단위수, 원점수, 평균, 표준편차를 넣으면 Z점수를 계산합니다.</p>'}
        <div id="exg-rows" class="ex-grows">${sem.rows.map(rowHtml).join('')}</div>
        <button type="button" class="btn ex-full" id="exg-addrow">${icon('exPlus')}과목 추가</button>
      </div>
      <div class="card"><div class="ch"><h3>등급 기준 (직접 입력)</h3></div>
        <p class="muted">등급은 여기 넣은 누적 비율로만 계산하며, 등급별 누적 인원은 수강자 수에 비율을 곱해 반올림합니다. 2025학년도 고1부터는 5등급(10·34·66·90%), 그 전 입학생은 9등급(4·11·23·40·60·77·89·96%)이 기본입니다. 학교 안내와 다르면 직접 고쳐 주세요. 비워 두면 등급은 계산하지 않습니다. 동점자 처리는 학교 기준을 따라 주세요.</p>
        <label class="ex-inline">등급 수<select id="exg-n"><option value="5" ${cuts.n === 5 ? 'selected' : ''}>5등급</option><option value="9" ${cuts.n === 9 ? 'selected' : ''}>9등급</option></select></label>
        <button type="button" class="link" id="exg-std">${cuts.n}등급 기본 비율로 채우기</button>
        <div class="ex-cuts">${Array.from({ length: cuts.n - 1 }, (_, i) => `<label>${i + 1}등급: 상위<span class="ex-pin"><input type="number" inputmode="decimal" min="0" max="100" step="0.1" data-cut="${i}" value="${esc(cuts.pct[i] ?? '')}" aria-label="${i + 1}등급 누적 비율(%)"><span>%까지</span></span></label>`).join('')}</div>
        <p class="ex-note" id="exg-cutmsg" aria-live="polite"></p>
      </div>
      ${g.sems.length > 1 ? `<div class="card"><div class="ch"><h3>학기별 평균</h3></div><div class="ex-tablewrap"><table class="ex-table"><thead><tr><th>학기</th><th class="ex-num">단위수</th><th class="ex-num">평균 Z</th><th class="ex-num">평균 원점수</th><th class="ex-num">평균 등급</th></tr></thead><tbody id="exg-all"></tbody></table></div></div>` : ''}
      <p class="muted ex-foot">Z점수 = (원점수 − 평균) ÷ 표준편차입니다. 0이면 평균, +1이면 평균보다 표준편차 하나만큼 높습니다. 평균 Z·원점수·등급은 단위수로 가중한 값입니다.</p>`;

    const box = $('#exg-rows');
    const update = () => {
      sem.rows.forEach((r, i) => {
        const c = calcRow(r, cuts), el = $(`[data-res="${i}"]`, box); if (!el) return;
        const parts = [c.z != null ? `Z점수 <b>${fmtZ(c.z)}</b>` : '<span class="muted">원점수·평균·표준편차를 넣으면 Z점수가 나옵니다</span>'];
        if (c.pct != null) parts.push(`상위 <b>${r1(c.pct)}%</b>`);
        if (c.grade != null) parts.push(`<b>${c.grade}등급</b> <span class="ex-sub">입력한 기준</span>`);
        const h = parts.join(' · '); if (el.innerHTML !== h) el.innerHTML = h; // 바뀐 줄만 고쳐 써야 화면낭독기가 모든 과목 결과를 다시 읽지 않아요
      });
      const s = semSummary(sem, cuts);
      $('#exg-sum').hidden = !s.unit; // 넣은 과목이 없으면 '-'만 있는 칸을 감춰요
      $('#exg-sum').innerHTML = !s.unit ? '' : `<div class="tile"><span>단위수 합</span><b>${s.unit}</b></div><div class="tile"><span>가중 평균 Z</span><b>${fmtZ(s.z)}</b></div><div class="tile"><span>가중 평균 원점수</span><b>${s.raw == null ? '-' : r1(s.raw)}</b></div><div class="tile"><span>가중 평균 등급</span><b>${s.grade == null ? '-' : r2(s.grade).toFixed(2)}</b></div>`;
      const any = cuts.pct.slice(0, cuts.n - 1).some(has);
      const cm = $('#exg-cutmsg'), cmh = cutsValid(cuts) ? `입력한 ${cuts.n}등급 기준으로 계산하고 있습니다.` : any ? '<span class="ex-warnt">비율은 0보다 크고 100보다 작게, 1등급부터 커지는 순서로 모두 채워 주세요.</span>' : ''; if (cm.innerHTML !== cmh) cm.innerHTML = cmh;
      const all = $('#exg-all'); if (all) all.innerHTML = g.sems.map(x => { const m = semSummary(x, cuts); return `<tr class="${x.id === sem.id ? 'ex-cur' : ''}"><td>${esc(x.name)}</td><td class="ex-num">${m.unit || '-'}</td><td class="ex-num">${fmtZ(m.z)}</td><td class="ex-num">${m.raw == null ? '-' : r1(m.raw)}</td><td class="ex-num">${m.grade == null ? '-' : r2(m.grade).toFixed(2)}</td></tr>`; }).join('');
    };
    update();
    box.addEventListener('input', e => {
      const t = e.target, w = t.closest('[data-ri]'), f = t.dataset.f; if (!w || !f) return;
      const r = sem.rows[+w.dataset.ri], v = f === 'subj' ? t.value.slice(0, 20) : t.value; r[f] = v;
      if (!edit((g2, s2) => { const x = s2?.rows.find(q => q.id === r.id); if (!x) return false; x[f] = v; })) return gradeView(); // 다른 기기에서 지운 줄
      update();
    });
    box.addEventListener('click', e => { const b = e.target.closest('[data-rdel]'); if (!b) return; const i = +b.dataset.rdel, r = sem.rows[i]; const del = () => { const g2 = gradeState(), s2 = g2.sems.find(x => x.id === sem.id), j = s2 ? s2.rows.findIndex(x => x.id === r.id) : -1; if (j >= 0) { s2.rows.splice(j, 1); store.set(GRADE_KEY, g2); } gradeView(); ($$('[data-rdel]')[i] || $('#exg-addrow'))?.focus(); }; if (r.subj || has(r.raw)) ask(`${r.subj || '이 과목'} 줄을 지우시겠습니까?`, '지우기').then(ok => ok && del()); else del(); });
    $('#exg-addrow').onclick = () => { edit((g2, s2) => (s2 ? void s2.rows.push(blankRow()) : false)); gradeView(); $$('[data-f="subj"]').pop()?.focus(); };
    $$('[data-sem]').forEach(b => (b.onclick = () => { edit(g2 => (g2.sems.some(x => x.id === b.dataset.sem) ? void (g2.cur = b.dataset.sem) : false)); gradeView(); $$('[data-sem]').find(x => x.dataset.sem === b.dataset.sem)?.focus(); }));
    $('#exg-addsem').onclick = () => { edit(g2 => { const n = g2.sems.length; const base = `${Math.min(3, Math.floor(n / 2) + 1)}학년 ${(n % 2) + 1}학기`; const taken = new Set(g2.sems.map(x => x.name)); let name = base; for (let k = 2; taken.has(name); k++) name = `${base} (${k})`; const s = { id: uid(), name, rows: [] }; g2.sems.push(s); g2.cur = s.id; }); gradeView(); $$('[data-sem]').pop()?.focus(); };
    $('#exg-ren').onclick = () => {
      const h = $('#exg-semhead'); h.innerHTML = `<label class="ex-grow1"><span class="ex-sr">학기 이름</span><input id="exg-renin" maxlength="20" value="${esc(sem.name)}"></label><button type="button" class="btn pri" id="exg-renok">확인</button>`;
      const inp = $('#exg-renin'); inp.focus(); inp.select();
      const back = () => { gradeView(); $('#exg-ren')?.focus(); }, ok = () => { const nm = inp.value.trim().slice(0, 20); if (nm) edit((g2, s2) => (s2 ? void (s2.name = nm) : false)); back(); };
      $('#exg-renok').onclick = ok; inp.onkeydown = e => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') back(); };
    };
    $('#exg-delsem') && ($('#exg-delsem').onclick = () => ask(`'${sem.name}'와 안의 과목을 모두 지우시겠습니까?`, '지우기').then(ok => { if (!ok) return; const g2 = gradeState(); if (g2.sems.length < 2) return gradeView(); g2.sems = g2.sems.filter(s => s.id !== sem.id); g2.cur = g2.sems[0]?.id; store.set(GRADE_KEY, g2); gradeView(); $$('[data-sem]')[0]?.focus(); }));
    $('#exg-n').onchange = e => { const n = +e.target.value === 9 ? 9 : 5; edit(g2 => { g2.cuts.n = n; g2.cuts.pct = []; }); gradeView(); $('#exg-n')?.focus(); };
    $('#exg-std').onclick = () => { const n = cuts.n; edit(g2 => { g2.cuts.n = n; g2.cuts.pct = (n === 9 ? STD9 : STD5).map(String); }); gradeView(); $('#exg-std')?.focus(); };
    $$('[data-cut]').forEach(inp => inp.addEventListener('input', () => {
      const i = +inp.dataset.cut; cuts.pct[i] = inp.value;
      if (!edit(g2 => { if (g2.cuts.n !== cuts.n) return false; g2.cuts.pct[i] = inp.value; })) return gradeView(); // 다른 기기에서 등급 수를 바꿈
      update();
    }));
  }
}
