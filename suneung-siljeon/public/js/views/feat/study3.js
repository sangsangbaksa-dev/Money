import { accountGuard } from '../../lib/account-task.js';
// 수능실전 기능 모듈: study3 (공부 관리 2, study.js에서 나눔)
// 화면: st-wrongq 오답 복습 큐 · st-words 암기장 · st-report 주간 리포트
// 저장 키: st.review st.reviewLog st.words (읽기: st.pomo)
export function register(api) {
  const { store, app, $, $$, esc, icon, head, toast, ask } = api;
  const { recs, wrongItems, studyLog, studyToday, today, addDays, dayDiff, hm, num, isObj, isDay, CIRCLED, md } = api;

  const DOW = '일월화수목금토';
  const newId = api.newId;
  const circ = (v, short = false) => (v === '' || v == null ? '-' : !short && /^[1-5]$/.test(String(v)) ? CIRCLED[v] : esc(v));
  const dObj = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const arr = k => { const v = store.get(k, []); return Array.isArray(v) ? v.filter(isObj) : []; };
  const obj = k => { const v = store.get(k, {}); return isObj(v) ? v : {}; };
  const subjOf = x => String(x.subject || x.subj || '기타');
  const norm = t => String(t ?? '').trim().toLowerCase();
  const curView = () => document.body.dataset.view;

  // ── 아이콘 ──
  api.addIcon('repeat', '<path d="M17 2.5 20 5.5l-3 3"/><path d="M4 11.5v-1a5 5 0 0 1 5-5h11"/><path d="M7 21.5 4 18.5l3-3"/><path d="M20 12.5v1a5 5 0 0 1-5 5H4"/>');
  api.addIcon('book', '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/><path d="M9 7.5h7M9 11h5"/>');
  api.addIcon('chart2', '<path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6" rx="1"/><rect x="10.5" y="6" width="3" height="11" rx="1"/><rect x="15.5" y="13" width="3" height="4" rx="1"/>');

  // ── 공통: 공부 기록 (공부 탭 기록 + 뽀모도로 기록, study.js와 같은 계산) ──
  const pomoLog = () => arr('st.pomo').filter(x => isDay(x.date) && Number.isFinite(+x.sec)).map(x => ({ ...x, sec: +x.sec }));
  const allLog = () => studyLog().map(x => ({ date: x.date, sec: x.sec, subject: subjOf(x) }))
    .concat(pomoLog().map(x => ({ date: x.date, sec: x.sec, subject: subjOf(x) })));
  function byDay(log = allLog()) { const m = {}; log.forEach(x => (m[x.date] = (m[x.date] || 0) + x.sec)); return m; }
  // 아직 저장하지 않은 타이머의 날짜별 시간(자정을 넘겼으면 어제 몫도)
  const runningLog = () => api.liveStudyRows();
  const STREAK_MIN = 600; // 10분 이상 공부한 날을 공부한 날로 쳐요

  api.addTool({ id: 'st-wrongq', view: 'st-wrongq', group: 'study', icon: 'repeat', title: '오답 복습 큐', sub: '오늘 다시 볼 오답만 선택' });
  api.addTool({ id: 'st-words', view: 'st-words', group: 'study', icon: 'book', title: '단어·개념 암기장', sub: '덱별 카드로 암기' });
  api.addTool({ id: 'st-report', view: 'st-report', group: 'study', icon: 'chart2', title: '주간 공부 리포트', sub: '지난 7일 돌아보기, 지난주와 비교, 다음 주 할 일' });

  // ═════════ 4. 오답 복습 큐 ═════════
  // st.review = { [오답 id]: { s: 단계(0~5), next: 'YYYY-MM-DD', n: 본 횟수, last, v } }, st.reviewLog = [{ d, ok, id }]
  const INT = [1, 3, 7, 14];
  // v: 2가 있는 4단계는 14일 복습이 남았어요. v 없는 4단계는 예전에 졸업한 기록이에요
  const grad = r => num(r.s) > INT.length || (num(r.s) === INT.length && r.v !== 2);
  const rv = () => obj('st.review');
  let wqSk = { d: today(), ids: [] }; // 넘긴 문제는 그날만 기억해요
  const skipIds = () => { if (wqSk.d !== today()) wqSk = { d: today(), ids: [] }; return wqSk.ids; };
  function wqData() {
    const R = rv(), t = today();
    const open = wrongItems().filter(w => w.status === 'open');
    const items = open.map(w => { const r = isObj(R[w.id]) ? R[w.id] : null; return { w, r, s: r ? num(r.s) : 0, next: r && isDay(r.next) ? r.next : t, done: !!r && grad(r) }; });
    const due = items.filter(x => !x.done && x.next <= t && !skipIds().includes(x.w.id)).sort((a, b) => (a.next < b.next ? -1 : a.next > b.next ? 1 : a.s - b.s));
    return { open, items, due, mastered: items.filter(x => x.done).length, soon: items.filter(x => !x.done && x.next > t && dayDiff(x.next) <= 7).length };
  }
  api.addView('st-wrongq', wqView, 'study');
  function wqView() {
    const { open, items, due, mastered, soon } = wqData(), t = today();
    const lg = arr('st.reviewLog').filter(x => x.d === t), okN = lg.filter(x => x.ok).length;
    const cur = due[0];
    let body;
    if (!open.length) body = `<div class="card st-empty"><p>복습할 오답이 아직 없습니다. 시험을 보고 채점하면 틀린 문제가 오답노트에 모이고, 여기서 간격을 두고 다시 볼 수 있습니다.</p><div class="row"><button class="btn pri" data-go="setup">시험 보러 가기</button></div></div>`;
    else if (!cur) body = `<div class="card st-empty"><p><b>오늘 볼 오답을 모두 확인했습니다.</b></p><p class="muted">${soon ? `앞으로 7일 안에 ${soon}문제가 다시 나옵니다.` : '당분간 다시 볼 문제가 없습니다.'}${skipIds().length ? ` 넘긴 문제가 ${skipIds().length}개 있습니다.` : ''}</p><div class="row"><button class="btn" data-go="notes">오답노트 열기</button>${skipIds().length ? '<button class="btn pri" id="st-wqback">넘긴 문제 다시 보기</button>' : ''}</div></div>`;
    else {
      const w = cur.w, rec = w.rec;
      body = `<article class="card st-wq">
        <div class="st-wqh"><span class="st-badge">${esc(rec.subject || '')}</span><span class="muted st-sm">${esc(rec.title || '')} · ${esc(rec.date)}</span></div>
        <p class="st-wqq">${esc(w.q)}번 문제</p>
        ${w.unit ? `<p class="muted st-sm">단원: ${esc(w.unit)}</p>` : ''}
        <p class="st-wqtip">시험지나 문제집에서 이 문제를 다시 풀어 보고, 정답을 확인하세요.</p>
        <details class="st-det"><summary>정답 확인</summary>
          <div class="st-kv"><div><span>그때 내 답</span><b>${circ(w.a, w.short)}</b></div><div><span>정답</span><b class="st-okc">${circ(w.k, w.short)}</b></div></div>
          ${w.memo ? `<p class="st-memo">${esc(w.memo).replace(/\n/g, '<br>')}</p>` : ''}
        </details>
        <p class="muted st-sm">${cur.r ? `${cur.s + 1}번째 복습 · 이번에 맞히면 ${cur.s < INT.length ? `${INT[cur.s]}일 뒤에 다시 봅니다` : '복습을 졸업합니다'}.` : '처음 하는 복습입니다 · 맞히면 1일 뒤에 다시 봅니다.'}</p>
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
    <p class="muted st-foot">맞히면 1일 → 3일 → 7일 → 14일 간격으로 다시 보여 드립니다. 14일 뒤에도 맞히면 복습을 졸업합니다. 틀리면 내일 처음부터 다시 봅니다. 오답노트 기록은 그대로 두고 복습 일정만 따로 저장합니다.</p>`;
    $('#st-wqback') && ($('#st-wqback').onclick = () => { wqSk = { d: today(), ids: [] }; wqView(); });
    if (cur) {
      // 두 번 누르면 새로 나온 다음 문제까지 처리돼요. 방금 그린 문제는 잠깐 누름을 받지 않아요
      const drawn = performance.now(), tap = f => e => { if (!e.detail || performance.now() - drawn >= 400) f(); };
      const mark = ok => {
        const id = cur.w.id, R = rv(), was = isObj(R[id]) ? R[id] : null, prev = was || { s: 0, n: 0 };
        // 다른 탭이나 기기에서 이미 복습한 문제를 한 번 더 세면 간격이 두 단계 뛰어요
        if (JSON.stringify(was) !== JSON.stringify(cur.r)) { wqView(); return toast('다른 화면에서 복습 결과가 바뀌었습니다. 현재 복습 일정을 확인해 주세요.'); }
        const s = ok ? Math.min(num(prev.s), INT.length) : 0, ns = ok ? s + 1 : 0, gap = ok ? INT[Math.min(s, INT.length - 1)] : 1;
        const now = R[id] = { s: ns, next: addDays(today(), gap), n: num(prev.n) + 1, last: today(), v: 2 }, same = accountGuard();
        store.set('st.review', R);
        const L = arr('st.reviewLog'); L.push({ d: today(), ok, id }); store.set('st.reviewLog', L.slice(-1000));
        toast(ok ? (ns > INT.length ? '이 문제는 복습을 졸업했습니다.' : `${gap}일 뒤에 다시 보여 드립니다.`) : '내일 다시 보여 드립니다.', 'wqundo', () => {
          // 잘못 눌렀을 때: 이 문제의 복습 단계와 오늘 기록을 누르기 전으로 돌려놔요
          const R2 = rv(); if (!same() || JSON.stringify(R2[id]) !== JSON.stringify(now)) return toast('복습 결과가 그사이 바뀌어 되돌릴 수 없습니다.');
          if (was) R2[id] = was; else delete R2[id]; store.set('st.review', R2);
          const L2 = arr('st.reviewLog'), k = L2.findLastIndex(x => x.id === id && x.ok === ok); if (k >= 0) L2.splice(k, 1); store.set('st.reviewLog', L2);
          if (curView() === 'st-wrongq') wqView();
        });
        wqView(); $('#st-wqok')?.focus();
      };
      $('#st-wqok').onclick = tap(() => mark(true));
      $('#st-wqno').onclick = tap(() => mark(false));
      $('#st-wqskip').onclick = tap(() => { skipIds().push(cur.w.id); wqView(); });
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
        : '<p class="muted">아직 덱이 없습니다. 과목이나 주제별로 덱을 만들어 보세요. 예: 영어 단어 1주차, 한국사 연도, 화학 개념.</p>'}
      <form class="st-inl st-mt" id="st-dnew"><input name="n" maxlength="30" placeholder="새 덱 이름" aria-label="새 덱 이름" required><button class="btn pri">덱 만들기</button></form>
    </section>
    <p class="muted st-foot">맞힌 카드는 뒤로 보내고, 모르는 카드는 몇 장 뒤에 다시 보여 드립니다. 세 번 연속 맞히면 외운 카드로 칩니다. 공부 탭의 암기 카드와는 따로 저장됩니다.</p>`;
    $$('[data-dk]').forEach(b => b.onclick = () => { const d = W(); d.cur = b.dataset.dk; saveW(d); wMode = 'deck'; wordsView(); });
    $('#st-dnew').onsubmit = e => { e.preventDefault(); const n = e.target.elements.n.value.trim(); if (!n) return; const d = W(); if (d.decks.length >= 50) return toast('덱은 50개까지 만들 수 있습니다.'); const id = newId(); d.decks.push({ id, name: n.slice(0, 30), cards: [] }); d.cur = id; saveW(d); wMode = 'deck'; wordsView(); };
  }
  function wordsDeck(deck) {
    // 카드를 지워 다시 그려도 추가 칸에 적던 글은 남겨요
    const kept = ['#st-cadd', '#st-cbulk'].flatMap(s => ($(s) && $(s).dataset.dk === deck.id ? [...new FormData($(s))].map(([k, v]) => [s, k, v]) : []));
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
        <form id="st-cadd" class="st-cadd" data-dk="${esc(deck.id)}"><label>앞면<input name="f" maxlength="120" placeholder="예: abandon" required></label><label>뒷면<textarea name="b" maxlength="400" rows="2" placeholder="예: 버리다, 포기하다" required></textarea></label><button class="btn pri">추가</button></form>
        <details class="st-det"><summary>여러 장 한 번에 넣기</summary>
          <form id="st-cbulk" data-dk="${esc(deck.id)}"><textarea name="t" rows="5" aria-label="여러 장 넣기" placeholder="한 줄에 하나씩, 앞과 뒤를 - 또는 탭으로 나눠 적어 주세요.&#10;abandon - 버리다&#10;임진왜란 - 1592년"></textarea><button class="btn st-mt">한 번에 추가</button></form>
        </details>
      </div>
      <div class="card">
        <div class="ch"><h3>카드 목록</h3><button class="link danger" id="st-ddel">덱 지우기</button></div>
        ${n ? `<input id="st-cfind" type="search" placeholder="카드 찾기" aria-label="카드 찾기"><ul class="st-clist" id="st-clist">${deck.cards.slice().reverse().map(c => `<li data-txt="${esc((c.f + ' ' + c.b).toLowerCase())}"><div><b>${esc(c.f)}</b><span>${esc(c.b)}</span></div><em class="${known(c) ? 'ok' : ''}">${known(c) ? '외움' : `${num(c.box)}/3`}</em><button class="st-x" data-cdel="${esc(c.id)}" aria-label="${esc(c.f)} 카드 지우기">×</button></li>`).join('')}</ul>` : '<p class="muted">카드가 없습니다. 앞면과 뒷면을 적어 추가해 보세요.</p>'}
      </div>
    </section>`;
    kept.forEach(([s, k, v]) => { const form = $(s); form.elements[k].value = v; if (v && s === '#st-cbulk') form.closest('details').open = true; });
    const upd = fn => { const d = W(), dk = d.decks.find(x => x.id === deck.id); if (!dk) return; fn(dk); saveW(d); wordsDeck(dk); };
    $('#st-wl').onclick = () => { wMode = 'list'; wordsView(); };
    const begin = onlyLeft => { const cs = (W().decks.find(x => x.id === deck.id)?.cards || []).filter(c => !onlyLeft || !known(c)); wQueue = cs.sort((a, b) => num(a.box) - num(b.box) || num(a.seen) - num(b.seen)).map(c => c.id); wFlip = false; wStat = { ok: 0, no: 0 }; wMode = 'study'; wordsView(); };
    $('#st-wgo').onclick = () => begin(false);
    $('#st-wgo2') && ($('#st-wgo2').onclick = () => begin(true));
    $('#st-cadd').onsubmit = e => {
      e.preventDefault(); const f = e.target.elements.f.value.trim(), b = e.target.elements.b.value.trim(); if (!f || !b) return;
      if (n >= 2000) return toast('한 덱에 2000장까지 넣을 수 있습니다.');
      if (deck.cards.some(c => norm(c.f) === norm(f))) return toast('이미 있는 단어입니다.');
      e.target.reset(); upd(dk => dk.cards.push({ id: newId(), f, b, box: 0, ok: 0, no: 0, seen: 0 })); $('#st-cadd [name=f]').focus(); toast('카드를 추가했습니다.');
    };
    $('#st-cbulk').onsubmit = e => {
      e.preventDefault();
      const lines = e.target.elements.t.value.split('\n').map(l => { const m = l.match(/^(.+?)\t(.+)$/) || l.match(/^(.+?)\s[-–]\s(.+)$/) || l.match(/^(.+?)-(.+)$/); return m ? [m[1].trim(), m[2].trim()] : null; }).filter(p => p && p[0] && p[1]);
      if (!lines.length) return toast('앞과 뒤를 - 로 나눈 줄이 없습니다.');
      const seen = new Set(deck.cards.map(c => norm(c.f))), fresh = lines.filter(p => { const k = norm(p[0]); if (seen.has(k)) return false; seen.add(k); return true; });
      const dup = lines.length - fresh.length;
      if (!fresh.length) return toast('이미 있는 단어입니다.');
      const room = Math.max(0, 2000 - n), add = fresh.slice(0, room);
      e.target.reset(); upd(dk => add.forEach(p => dk.cards.push({ id: newId(), f: p[0].slice(0, 120), b: p[1].slice(0, 400), box: 0, ok: 0, no: 0, seen: 0 })));
      toast((fresh.length > add.length ? `${add.length}장을 추가했습니다. ${fresh.length - add.length}줄은 한 묶음 2000장 한도를 넘어서 빠졌습니다.` : `${add.length}장을 추가했습니다.`) + (dup ? ` 겹치는 ${dup}줄은 뺐습니다.` : ''));
    };
    $('#st-ddel').onclick = async () => { if (!(await ask(`'${deck.name}' 덱과 카드 ${n}장을 모두 삭제하시겠습니까?`, '지우기'))) return; const d = W(); d.decks = d.decks.filter(x => x.id !== deck.id); d.cur = ''; saveW(d); wMode = 'list'; wordsView(); };
    $('#st-clist') && ($('#st-clist').onclick = async e => { const b = e.target.closest('[data-cdel]'); if (!b) return; if (!(await ask('이 카드를 삭제하시겠습니까?', '지우기'))) return; upd(dk => (dk.cards = dk.cards.filter(c => c.id !== b.dataset.cdel))); });
    $('#st-cfind') && ($('#st-cfind').oninput = e => { const q = e.target.value.trim().toLowerCase(); $$('#st-clist li').forEach(li => (li.hidden = !!q && !li.dataset.txt.includes(q))); });
  }
  function wordsStudy(deck) {
    const byId = Object.fromEntries(deck.cards.map(c => [c.id, c]));
    wQueue = wQueue.filter(id => byId[id]);
    const total = wStat.ok + wStat.no;
    if (!wQueue.length) {
      app.innerHTML = head(esc(deck.name), 'tools') + `<section class="card st-empty"><p><b>한 바퀴 끝났습니다.</b></p><div class="st-kv"><div><span>맞힘</span><b>${wStat.ok}</b></div><div><span>모름</span><b>${wStat.no}</b></div><div><span>외운 카드</span><b>${deck.cards.filter(known).length}/${deck.cards.length}</b></div></div><div class="row st-mt"><button class="btn" id="st-wback">덱으로</button><button class="btn pri" id="st-wagain">한 번 더</button></div></section>`;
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
    // '뒷면 보기'를 두 번 누르면 같은 자리에 나온 '맞힘'까지 눌려요. 방금 그린 화면은 잠깐 누름을 받지 않아요
    const drawn = performance.now(), tap = f => e => { if (!e.detail || performance.now() - drawn >= 400) f(); };
    const mark = ok => {
      const d = W(), dk = d.decks.find(x => x.id === deck.id), cc = dk?.cards.find(x => x.id === c.id); if (!cc) return;
      cc.seen = Date.now(); wQueue.shift();
      if (ok) { cc.ok = num(cc.ok) + 1; cc.box = Math.min(5, num(cc.box) + 1); wStat.ok++; }
      else { cc.no = num(cc.no) + 1; cc.box = 0; wStat.no++; wQueue.splice(Math.min(3, wQueue.length), 0, cc.id); }
      saveW(d); wFlip = false; wordsView(); $('#st-flip')?.focus();
    };
    $('#st-flip').onclick = flip;
    $('#st-wshow') && ($('#st-wshow').onclick = flip);
    $('#st-wok') && ($('#st-wok').onclick = tap(() => mark(true)));
    $('#st-wno') && ($('#st-wno').onclick = tap(() => mark(false)));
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
    const inR = (d, s, e) => d >= s && d <= e, log = [...allLog(), ...runningLog()];
    const L1 = log.filter(x => inR(x.date, a0, t)), L0 = log.filter(x => inR(x.date, b0, b1));
    const s1 = L1.reduce((a, x) => a + x.sec, 0), s0 = L0.reduce((a, x) => a + x.sec, 0);
    const bySub = Object.create(null); L1.forEach(x => (bySub[x.subject] = (bySub[x.subject] || 0) + x.sec));
    const subs = Object.entries(bySub).sort((a, b) => b[1] - a[1]);
    const R = recs(), e1 = R.filter(r => inR(r.date, a0, t)), e0 = R.filter(r => inR(r.date, b0, b1));
    const notes = obj('notes'), solved = (s, e) => Object.values(notes).filter(n => isObj(n) && n.status === 'done' && isDay(n.solved) && inR(n.solved, s, e)).length;
    const rl = arr('st.reviewLog'), rev = (s, e) => rl.filter(x => isDay(x.d) && inR(x.d, s, e)).length;
    const o1 = solved(a0, t), o0 = solved(b0, b1), r1 = rev(a0, t), r0 = rev(b0, b1);
    const days = Array.from({ length: 7 }, (_, i) => addDays(a0, i)), dm = byDay(L1), dmax = Math.max(1, ...days.map(d => dm[d] || 0));
    const studied = days.filter(d => (dm[d] || 0) >= STREAK_MIN).length;
    const diff = s1 - s0, top = subs[0]?.[0];
    let line;
    if (!s1 && !s0 && !e1.length) line = '지난 7일 동안 기록이 없습니다. 오늘 25분부터 시작해 보세요.';
    else if (!s0) line = `지난 7일 동안 ${hm(s1)} 공부했습니다. 다음 주부터는 지난주와 비교해 드립니다.`;
    else if (Math.abs(diff) < 600) line = `지난주와 비슷하게 ${hm(s1)} 공부했습니다. 꾸준히 이어 가고 있습니다.`;
    else if (diff > 0) line = `지난주보다 ${hm(diff)} 더 공부했습니다. ${Math.round((diff / s0) * 100)}% 늘었습니다.`;
    else line = `지난주보다 ${hm(-diff)} 덜 공부했습니다.${top ? ` 이번 주는 ${top}에 가장 많이 썼습니다.` : ''} 계획을 다시 세워 보세요.`;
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
        ${subs.length ? subs.map(([s, v]) => { const p = Math.round((v / Math.max(1, s1)) * 100); return `<div class="st-prow"><span>${esc(s)}</span><div class="meter st-meter"><i style="width:${p}%"></i></div><b>${p}%<small>${hm(v)}</small></b></div>`; }).join('') : '<p class="muted">지난 7일 공부 기록이 없습니다. 공부 탭 타이머나 뽀모도로로 시간을 재 보세요.</p>'}
      </div>
      <div class="card">
        <div class="ch"><h3>날짜별 공부 시간</h3></div>
        <div class="bars st-bars">${days.map(d => `<div class="barc" title="${md(d)} ${hm(dm[d] || 0)}" aria-label="${md(d)} ${hm(dm[d] || 0)}"><i style="height:${Math.round(((dm[d] || 0) / dmax) * 100)}%"></i><span>${DOW[dObj(d).getDay()]}</span></div>`).join('')}</div>
        ${e1.length ? `<h3 class="st-mt">본 시험</h3><div class="st-plist">${e1.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 6).map(r => `<div><span>${esc(String(r.title || '').includes(r.date) ? r.title : `${r.date.slice(5)} · ${r.subject || ''} ${r.title || ''}`)}</span><b>${num(r.score)}<small>/${num(r.max)}</small></b></div>`).join('')}</div>` : ''}
      </div>
    </section>
    ${(() => { const w = typeof api.weeklyParts === 'function' ? api.weeklyParts() : null; return w ? w.table + w.next : ''; })()}
    <section class="quick st-next">
      <button class="qa" data-go="st-plan">${icon('calweek')}<b>이번 주 계획 세우기</b><span>요일별 목표 시간 설정</span></button>
      <button class="qa" data-go="st-wrongq">${icon('repeat')}<b>오답 복습</b><span>오늘 다시 볼 문제 풀기</span></button>
      <button class="qa" data-go="st-pomo">${icon('tomato')}<b>뽀모도로 시작</b><span>25분만 집중합니다.</span></button>
    </section>
    <p class="muted st-foot">공부 시간은 공부 탭 기록과 뽀모도로 기록을 합친 값입니다. 오답 정리는 오답노트에서 해결로 바꾼 문제 수, 복습은 오답 복습 큐에서 본 횟수입니다.</p>`;
  }
}
