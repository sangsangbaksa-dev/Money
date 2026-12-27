// 수능실전 기능 모듈: ai 두 번째 묶음 (실전쌤 학습 도구)
// 서술형 첨삭 · 개념 요약 노트 · 시험이 불안할 때. 공통 도우미와 위쪽 탭은 ai.js와 같아요.
// 화면 이름은 ai-…, 저장 키는 ai2.… 를 써요. 결과는 계정에 동기화되고, 예전 상담 글(ai2.mental)만 이 기기에 남아요.
export function register(api) {
  const { store, app, $, $$, esc, icon, head, toast, ask, askAI, aiBtn, aiLeft, rich, recs, subjects, fmt, num, go, render, newId: uid } = api;

  // ───────── 공통 ─────────
  const limitNote = () => `<p class="ai2-limit" role="status">오늘 <b><span data-ai-left>${aiLeft()}</span>번</b> 남음</p>`;
  const when = t => { const d = new Date(t); return isNaN(d) ? '' : `${d.getMonth() + 1}월 ${d.getDate()}일`; };
  const arr = v => (Array.isArray(v) ? v : []);
  const keep = (k, list, max) => store.set(k, list.slice(0, max));
  const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };
  const NAV = [['ai-quiz', '개념 퀴즈'], ['ai-vocab', '영단어'], ['ai-pacecoach', '시간 배분'], ['ai-essay', '서술형 첨삭'], ['ai-summary', '요약 노트']];
  const nav = cur => `<nav class="ai2-nav" aria-label="실전쌤 학습 도구">${NAV.map(([v, t]) => `<button class="chipb ${v === cur ? 'on' : ''}" data-go="${v}" ${v === cur ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav>`;
  const frame = (title, cur, body) => { app.innerHTML = head(title, 'tools') + `<div class="ai2">${nav(cur)}${body}</div>`; return $('.ai2', app); };
  const countBox = (el, out, max) => { const f = () => (out.textContent = `${el.value.length}/${max}`); el.addEventListener('input', f); f(); };
  // 답을 기다리는 동안 새 글을 썼을 때: 알리기만 하고, 그 화면에서 글을 쓰는 중이 아니면 목록을 새로 그려요
  const later = (view, arg, msg) => { toast(msg); if (document.body.dataset.view === view && !document.activeElement?.matches('input, textarea')) render(view, arg); };
  const SUBJ_BASE = ['국어', '수학', '영어', '한국사', '통합사회', '통합과학', '물리학', '화학', '생명과학', '지구과학', '사회·문화', '생활과 윤리', '한국지리', '세계사', '경제'];
  const subjList = () => { let s = []; try { s = Object.values(subjects() || {}).map(x => x && x.name).filter(Boolean); } catch {} return [...new Set([...SUBJ_BASE.slice(0, 3), ...s, ...SUBJ_BASE.slice(3)])].slice(0, 20); };
  const subjSelect = (id, cur, any) => `<select id="${id}">${any ? `<option value="">${any}</option>` : ''}${subjList().map(s => `<option ${s === cur ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`;

  api.addIcon('aiheart', '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M9 11.5h1.5l1-2 1.5 4 1-2H15"/>');
  api.addIcon('aiessay', '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h5M8 17h3"/><path d="m14.5 17.5 1.5 1.5 3-3"/>');
  api.addIcon('aisum', '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>');

  api.addView('ai-essay', essayView, 'ai');
  api.addView('ai-summary', summaryView, 'ai');
  api.addView('ai-mental', mentalView, 'ai');
  api.addTool({ id: 'ai-essay', view: 'ai-essay', group: 'ai', icon: 'aiessay', title: '서술형 답안 첨삭', sub: '문제와 내 답안을 넣으면 기준표로 잘한 점·고칠 점을 알려 줍니다' });
  api.addTool({ id: 'ai-summary', view: 'ai-summary', group: 'ai', icon: 'aisum', title: '개념 요약 노트', sub: '교과서·필기를 붙여 넣으면 요점 5개와 함정 3개로 정리합니다' });
  api.addTool({ id: 'ai-mental', view: 'ai-mental', group: 'ai', icon: 'aiheart', title: '시험이 불안할 때', sub: '1분 숨 고르기와 상담 전화' });

  // ───────── 5. 서술형·논술 답안 첨삭 ─────────
  const EK = 'ai2.essay';
  const LVC = { 좋음: 'ok', 보통: 'mid', 부족: 'low' };
  const essayResult = r => `<div class="ai2-tw"><table class="ai2-rubric"><caption class="ai2-sr">채점 기준표</caption><thead><tr><th scope="col">기준</th><th scope="col">평가</th><th scope="col">설명</th></tr></thead><tbody>${arr(r.criteria).map(c => `<tr><th scope="row">${esc(c.name)}</th><td><span class="ai2-lv ${LVC[c.level] || 'mid'}">${esc(c.level)}</span></td><td>${esc(c.comment)}</td></tr>`).join('')}</tbody></table></div>
    ${arr(r.good).length ? `<h4 class="ai2-h">잘한 점</h4><ul class="ai2-ul good">${r.good.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${arr(r.fix).length ? `<h4 class="ai2-h">고칠 점</h4><ul class="ai2-ul fix">${r.fix.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${r.rewrite ? `<h4 class="ai2-h">고쳐 쓴 예시 (일부)</h4><blockquote class="ai2-rw">${rich(r.rewrite)}</blockquote>` : ''}`;
  function essayView(arg) {
    const hist = arr(store.get(EK, [])).filter(x => x && x.id && x.result), open = arg ? hist.find(h => h.id === arg) : null;
    const d = { subject: '', question: '', rubric: '', answer: '', ...(store.get('ai2.essayDraft', {}) || {}) };
    const root = frame('서술형 답안 첨삭', 'ai-essay', `
      ${open ? `<section class="card"><div class="ch"><h3>첨삭 결과</h3><span class="muted">${when(open.at)}${open.subject ? ` · ${esc(open.subject)}` : ''}</span></div>
        <details class="ai2-src"><summary>문제와 내 답안 보기</summary><p class="ai2-quote">${esc(open.question)}</p><p class="ai2-quote">${esc(open.answer)}</p></details>
        ${essayResult(open.result)}
        <div class="ai2-bar sm"><button class="btn" data-load="${esc(open.id)}">이 답안 고쳐서 다시 받기</button></div></section>` : ''}
      <section class="card">
        <div class="ch"><h3>${open ? '새 답안 첨삭' : '답안 첨삭 받기'}</h3></div>
        <div class="ai2-form">
          <label>과목 (선택) <input id="esub" maxlength="20" value="${esc(d.subject)}" placeholder="예: 국어, 생활과 윤리"></label>
          <label>문제 <textarea id="eq" rows="3" maxlength="800" placeholder="서술형·논술 문제를 그대로 적어 주세요.">${esc(d.question)}</textarea></label>
          <details class="ai2-src" ${d.rubric ? 'open' : ''}><summary>채점 기준이 있으면 적기 (선택)</summary><textarea id="erub" rows="2" maxlength="500" aria-label="채점 기준" placeholder="예: 두 사상가의 공통점 1개, 차이점 1개를 근거와 함께">${esc(d.rubric)}</textarea></details>
          <label>내 답안 <span class="muted" id="elen"></span><textarea id="ea" rows="8" maxlength="2500" placeholder="내가 쓴 답안을 붙여 넣어 주세요.">${esc(d.answer)}</textarea></label>
        </div>
        <div class="airow ai2-act">${aiBtn('emake', '첨삭 받기')}</div>
        ${limitNote()}
        <p class="ai2-fine">점수는 매기지 않고 기준별로 피드백합니다. 학교 채점 기준과 다를 수 있으니 참고용으로 써 주세요.</p>
      </section>
      <section class="card"><div class="ch"><h3>지난 첨삭</h3></div>
        ${hist.length ? `<ul class="ai2-list">${hist.map(h => `<li><button class="ai2-item ${open && h.id === open.id ? 'cur' : ''}" data-open="${esc(h.id)}"><b>${esc(cut(h.question, 36))}</b><span>${when(h.at)}${h.subject ? ` · ${esc(h.subject)}` : ''} · 고칠 점 ${arr(h.result.fix).length}개</span></button><button class="link danger" data-del="${esc(h.id)}">지우기</button></li>`).join('')}</ul>`
        : '<p class="ai2-empty">아직 첨삭 기록이 없습니다. 학교 서술형 문제나 연습 답안으로 시작해 보세요.</p>'}</section>`);
    const ea = $('#ea'); countBox(ea, $('#elen'), 2500);
    const draft = () => store.set('ai2.essayDraft', { subject: $('#esub').value, question: $('#eq').value, rubric: $('#erub').value, answer: ea.value });
    ['#esub', '#eq', '#erub', '#ea'].forEach(s => $(s).addEventListener('input', draft));
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.open) return go('ai-essay', t.dataset.open);
      if (t.dataset.del) { if (!(await ask('이 첨삭 기록을 지우시겠습니까?', '지우기', '취소'))) return; store.set(EK, arr(store.get(EK, [])).filter(h => h.id !== t.dataset.del)); return render('ai-essay'); }
      if (t.dataset.load) { const h = hist.find(x => x.id === t.dataset.load); if (!h) return; store.set('ai2.essayDraft', { subject: h.subject || '', question: h.question, rubric: h.rubric || '', answer: h.answer }); go('ai-essay'); setTimeout(() => $('#ea')?.focus(), 50); return; }
      if (t.id === 'emake') {
        const subject = $('#esub').value.trim(), question = $('#eq').value.trim(), rubric = $('#erub').value.trim(), answer = ea.value.trim();
        if (!question) { toast('문제를 적어 주세요'); return $('#eq').focus(); }
        if (answer.length < 10) { toast('답안을 10자 넘게 적어 주세요'); return ea.focus(); }
        const j = await askAI('essay', { subject, question, rubric, answer }, t);
        if (!j || !Array.isArray(j.criteria)) return;
        const h = { id: uid(), at: Date.now(), subject, question, rubric, answer, result: { criteria: j.criteria, good: arr(j.good), fix: arr(j.fix), rewrite: String(j.rewrite || '') } };
        keep(EK, [h, ...arr(store.get(EK, []))], 30);
        const now = store.get('ai2.essayDraft', {}) || {}, sent = { question, rubric, answer };
        if (Object.keys(sent).some(k => String(now[k] || '').trim() !== sent[k])) return later('ai-essay', arg, '첨삭 결과를 "지난 첨삭"에 저장했습니다. 새로 쓴 글은 그대로 두었습니다');
        store.set('ai2.essayDraft', { subject, question: '', rubric: '', answer: '' });
        if (document.body.dataset.view === 'ai-essay') go('ai-essay', h.id);
      }
    };
  }

  // ───────── 6. 개념 요약 노트 ─────────
  const SK = 'ai2.summary';
  const sNotes = () => arr(store.get(SK, [])).filter(n => n && n.id && n.title && Array.isArray(n.points));
  const sumText = n => `${n.title}\n\n[요점]\n${arr(n.points).map((p, i) => `${i + 1}. ${p}`).join('\n')}${arr(n.traps).length ? `\n\n[자주 나오는 함정]\n${n.traps.map(p => `- ${p}`).join('\n')}` : ''}`;
  const sumCard = n => `<section class="card ai2-note"><div class="ch"><h3>${esc(n.title)}</h3><span class="muted">${when(n.at)}${n.subject ? ` · ${esc(n.subject)}` : ''}</span></div>
    <h4 class="ai2-h">요점</h4><ol class="ai2-ul">${arr(n.points).map(p => `<li>${esc(p)}</li>`).join('')}</ol>
    ${arr(n.traps).length ? `<h4 class="ai2-h">자주 나오는 함정</h4><ul class="ai2-ul fix">${n.traps.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
    <div class="ai2-bar sm"><button class="link danger" data-del="${esc(n.id)}">지우기</button><button class="btn" data-copy="${esc(n.id)}">글로 복사</button></div></section>`;
  function summaryView(arg) {
    const notes = sNotes(), open = arg ? notes.find(n => n.id === arg) : null;
    const root = frame('개념 요약 노트', 'ai-summary', `
      ${open ? sumCard(open) : ''}
      <section class="card">
        <div class="ch"><h3>새 요약 만들기</h3><span class="muted" id="slen"></span></div>
        <div class="ai2-form"><label>과목 ${subjSelect('ssub', store.get('ai2.sumSub', ''), '고르지 않음')}</label></div>
        <textarea id="stext" rows="7" maxlength="3000" aria-label="요약할 내용" placeholder="교과서 내용이나 수업 필기를 붙여 넣어 주세요. 붙여 넣은 내용만으로 정리합니다.">${esc(store.get('ai2.sumDraft', ''))}</textarea>
        <div class="airow ai2-act">${aiBtn('smake', '요약 노트 만들기')}</div>
        ${limitNote()}
      </section>
      <section class="card"><div class="ch"><h3>내 요약 노트</h3><span class="muted" id="sumCount" role="status" hidden></span></div>
        <form class="ai2-find" id="sfind" role="search" hidden><input id="sq" type="search" autocomplete="off" placeholder="제목·내용으로 찾기" aria-label="요약 노트 찾기"><button class="btn">찾기</button></form>
        <div class="muted" id="sumSaved" role="status"></div>
        <ul id="sumList" class="ai2-list" hidden></ul>
        <p id="sumEmpty" class="ai2-empty">아직 요약 노트가 없습니다. 오늘 배운 내용을 붙여 넣으면 시험용으로 정리해 드립니다.</p></section>`);
    const ta = $('#stext'); countBox(ta, $('#slen'), 3000); ta.addEventListener('input', () => store.set('ai2.sumDraft', ta.value));
    // 검색어는 이 화면에서만 씁니다. 새 노트가 도착해도 입력칸과 과목은 그대로 둡니다.
    const showNotes = rows => {
      if (!rows.length) return;
      const input = $('#sq'), form = $('#sfind'), list = $('#sumList'), empty = $('#sumEmpty'), count = $('#sumCount');
      const opened = $('.ai2-note [data-copy]')?.dataset.copy;
      const chosen = list.contains(document.activeElement) && document.activeElement.dataset.open;
      const words = rows.map(n => `${n.title} ${n.subject || ''} ${n.points.join(' ')} ${arr(n.traps).join(' ')}`.toLowerCase());
      list.innerHTML = rows.map(n => `<li><button class="ai2-item ${n.id === opened ? 'cur' : ''}" data-open="${esc(n.id)}"><b>${esc(n.title)}</b><span>${when(n.at)}${n.subject ? ` · ${esc(n.subject)}` : ''} · 요점 ${n.points.length}개</span></button></li>`).join('');
      form.hidden = count.hidden = false;
      empty.textContent = '찾는 노트가 없습니다. 다른 낱말로 찾아보세요.';
      const filter = () => {
        $('#sumSaved').textContent = '';
        const q = input.value.trim().toLowerCase();
        let shown = 0;
        words.forEach((text, i) => {
          const item = list.children[i], hide = !text.includes(q);
          if (item.hidden !== hide) item.hidden = hide;
          if (!hide) shown++;
        });
        empty.hidden = shown > 0; list.hidden = !shown;
        const label = (q ? '검색 결과 ' : '') + shown + '개';
        if (count.textContent !== label) count.textContent = label;
      };
      input.oninput = filter;
      form.onsubmit = e => { e.preventDefault(); filter(); };
      filter();
      if (chosen) {
        const item = [...list.querySelectorAll('li:not([hidden]) [data-open]')].find(b => b.dataset.open === chosen);
        (item || input).focus();
      }
    };
    showNotes(notes);
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.open) return go('ai-summary', t.dataset.open);
      if (t.dataset.del) { if (!(await ask('이 요약 노트를 지우시겠습니까?', '지우기', '취소'))) return; store.set(SK, sNotes().filter(n => n.id !== t.dataset.del)); return go('ai-summary'); }
      if (t.dataset.copy) { const n = notes.find(x => x.id === t.dataset.copy); try { await navigator.clipboard.writeText(sumText(n)); toast('요약을 복사했습니다'); } catch { toast('복사하지 못했습니다. 길게 눌러 직접 복사해 주세요'); } return; }
      if (t.id === 'smake') {
        const draft = ta.value, text = draft.trim(), subject = $('#ssub').value; store.set('ai2.sumSub', subject);
        if (text.length < 10) { toast('요약할 내용을 10자 넘게 붙여 주세요'); return ta.focus(); }
        const j = await askAI('summary', { subject, text }, t);
        if (!j || !j.title || !Array.isArray(j.points)) return;
        const n = { id: uid(), at: Date.now(), subject, title: String(j.title), points: j.points.slice(0, 5).map(String), traps: arr(j.traps).slice(0, 3).map(String) };
        keep(SK, [n, ...sNotes()], 60);
        const editing = ta.value !== draft || store.get('ai2.sumDraft', '') !== draft;
        const list = $('#sumList'), searching = list && document.activeElement?.closest('#sfind, #sumList');
        if (editing || searching) {
          if (list) showNotes(sNotes());
          const hidden = list?.firstElementChild?.hidden;
          const message = hidden ? '내 요약 노트에 추가했습니다. 검색어를 지우면 맨 위에 보입니다.' : '내 요약 노트 맨 위에 새 요약을 추가했습니다.';
          if (!searching) return toast(message);
          $('#sumSaved').textContent = message;
          return;
        }
        store.set('ai2.sumDraft', '');
        if (document.body.dataset.view === 'ai-summary') go('ai-summary', n.id);
      }
    };
  }
  // ───────── 4. 시험이 불안할 때 ─────────
  // 걱정을 적은 글은 민감해서 AI로 보내지 않아요. 정해 둔 안내와 상담 전화만 두고, 예전에 받은 답은 이 기기에서 계속 볼 수 있어요
  const MK = 'ai2.mental';
  const HELP = `<aside class="ai2-help" aria-label="도움 받을 곳"><b>혼자 견디기 힘들 때</b><p>청소년상담 <a href="tel:1388">1388</a>, 자살예방상담전화 <a href="tel:109">109</a>에 전화하면 상담 선생님과 바로 이야기할 수 있습니다. 위급하면 <a href="tel:112">112</a>나 <a href="tel:119">119</a>에 연락하고, 곁에 있는 어른에게 알려 주세요.</p></aside>`;
  const BREATH = '4초 동안 코로 들이쉬고, 6초 동안 입으로 천천히 내쉽니다. 여섯 번 하면 1분입니다.';
  let breathT = null;
  const stopBreath = () => { clearInterval(breathT); breathT = null; };
  function mentalView() {
    stopBreath();
    const mh = () => arr(store.get(MK, [])).filter(x => x && x.id && x.reply), hist = mh();
    app.innerHTML = head('시험이 불안할 때', 'tools') + `<div class="ai2">
      <section class="card ai2-breath"><div class="ch"><h3>1분 숨 고르기</h3><button class="btn" id="mbreath">시작</button></div><p class="ai2-bt" id="mbtext" aria-live="polite">${BREATH}</p></section>
      <section class="card"><h3>시험장에서 머리가 하얘지면</h3><ol class="ai2-ul"><li>연필을 놓고 숨을 두 번 천천히 내쉽니다.</li><li>막힌 문항은 번호에 표시하고 다음 문항으로 넘어갑니다.</li><li>확실히 아는 문항 두 개를 먼저 풀고 돌아옵니다.</li></ol>
        <p class="ai2-fine">잠이나 식사가 몇 주째 흔들리면 학교 상담 선생님이나 보호자에게 이야기해 주세요.</p></section>
      ${HELP}
      ${hist.length ? `<section class="card"><div class="ch"><h3>지난 상담</h3><button class="link danger" id="mclear">모두 지우기</button></div>
        <ul class="ai2-list">${hist.map(h => `<li class="ai2-col"><details><summary><b>${when(h.at)}</b> <span>${esc(cut(h.text, 40))}</span></summary><p class="ai2-quote">${esc(h.text)}</p><div class="aiout">${rich(h.reply)}</div></details><button class="link danger" data-del="${esc(h.id)}">지우기</button></li>`).join('')}</ul>
        <p class="ai2-fine">기록은 이 기기에만 남습니다. 계정에 올리지 않으며 로그아웃하면 지워집니다.</p></section>` : ''}</div>`;
    $('.ai2', app).onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.del) { store.set(MK, mh().filter(h => h.id !== t.dataset.del)); return render('ai-mental'); }
      if (t.id === 'mclear') { if (!(await ask('상담 기록을 모두 지우시겠습니까?', '모두 지우기', '취소'))) return; store.set(MK, []); return render('ai-mental'); }
      if (t.id !== 'mbreath') return;
      const p = $('#mbtext');
      if (breathT) { stopBreath(); t.textContent = '시작'; p.textContent = BREATH; return; }
      let s = 0; t.textContent = '멈추기';
      const tick = () => {
        if (!document.body.contains(p)) return stopBreath();
        const c = s % 10, n = Math.floor(s / 10) + 1;
        if (n > 6) { stopBreath(); t.textContent = '다시'; p.textContent = '1분이 지났습니다.'; return; }
        p.textContent = `${n}/6 ${c < 4 ? `들이쉬기 ${4 - c}` : `내쉬기 ${10 - c}`}`; s++;
      };
      tick(); breathT = setInterval(tick, 1000);
    };
  }
}
