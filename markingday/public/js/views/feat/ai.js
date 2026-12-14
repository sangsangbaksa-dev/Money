// 마킹데이 기능 모듈: ai (마킹쌤 학습 도구)
// 개념 퀴즈 · 영단어 학습장 · 시간 배분 코치 · 시험 불안 상담 · 서술형 첨삭 · 개념 요약 노트
// 화면 이름은 ai-…, 저장 키는 ai2.… 를 써요. 결과는 모두 이 기기(localStorage)에만 저장돼요.
export function register(api) {
  const { store, app, $, $$, esc, icon, head, toast, ask, askAI, aiBtn, rich, recs, subjects, isPlus, today, fmt, num, go, render } = api;

  // ───────── 공통 ─────────
  const AI_LIMIT = 10, PLUS_AI = 40; // app.js와 같은 하루 횟수(표시용). 실제 제한은 askAI와 서버가 해요
  const left = () => { const cap = isPlus() ? PLUS_AI : AI_LIMIT, u = store.get('aiUse', { d: '', n: 0 }); return u && u.d === today() ? Math.max(0, cap - num(u.n)) : cap; };
  const limitNote = () => `<p class="ai2-limit">${icon('spark')}<span>마킹쌤은 하루에 쓸 수 있는 횟수가 정해져 있어요. 오늘 <b>${left()}번</b> 남았어요. 똑같은 요청은 횟수를 쓰지 않아요.</span></p>`;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const when = t => { const d = new Date(t); return isNaN(d) ? '' : `${d.getMonth() + 1}월 ${d.getDate()}일`; };
  const arr = v => (Array.isArray(v) ? v : []);
  const keep = (k, list, max) => store.set(k, list.slice(0, max));
  const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };
  const NAV = [['ai-quiz', '개념 퀴즈'], ['ai-vocab', '영단어'], ['ai-pacecoach', '시간 배분'], ['ai-essay', '서술형 첨삭'], ['ai-summary', '요약 노트'], ['ai-mental', '불안 상담']];
  const nav = cur => `<nav class="ai2-nav" aria-label="마킹쌤 학습 도구">${NAV.map(([v, t]) => `<button class="chipb ${v === cur ? 'on' : ''}" data-go="${v}" ${v === cur ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav>`;
  const frame = (title, cur, body) => { app.innerHTML = head(title, 'tools') + `<div class="ai2">${nav(cur)}${body}</div>`; return $('.ai2', app); };
  const countBox = (el, out, max) => { const f = () => (out.textContent = `${el.value.length}/${max}`); el.addEventListener('input', f); f(); };
  const SUBJ_BASE = ['국어', '수학', '영어', '한국사', '통합사회', '통합과학', '물리학', '화학', '생명과학', '지구과학', '사회·문화', '생활과 윤리', '한국지리', '세계사', '경제'];
  const subjList = () => { let s = []; try { s = Object.values(subjects() || {}).map(x => x && x.name).filter(Boolean); } catch {} return [...new Set([...SUBJ_BASE.slice(0, 3), ...s, ...SUBJ_BASE.slice(3)])].slice(0, 20); };
  const subjSelect = (id, cur, any) => `<select id="${id}">${any ? `<option value="">${any}</option>` : ''}${subjList().map(s => `<option ${s === cur ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`;

  api.addIcon('aiquiz', '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.3 2.4c-.5.2-.8.6-.8 1.1v.5"/><path d="M12 16.5v.5"/>');
  api.addIcon('aivocab', '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4"/><path d="m8.5 13 2.5-7 2.5 7M9.3 11h3.4"/>');
  api.addIcon('aipace', '<circle cx="12" cy="13" r="8"/><path d="M12 13V9"/><path d="M12 13l3 2"/><path d="M9 2h6"/><path d="m18.5 5.5 1.5-1.5"/>');
  api.addIcon('aiheart', '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M9 11.5h1.5l1-2 1.5 4 1-2H15"/>');
  api.addIcon('aiessay', '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h5M8 17h3"/><path d="m14.5 17.5 1.5 1.5 3-3"/>');
  api.addIcon('aisum', '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>');

  api.addView('ai-quiz', quizView, 'ai');
  api.addView('ai-vocab', vocabView, 'ai');
  api.addView('ai-pacecoach', paceView, 'ai');
  api.addView('ai-essay', essayView, 'ai');
  api.addView('ai-summary', summaryView, 'ai');
  api.addView('ai-mental', mentalView, 'ai');
  api.addTool({ id: 'ai-quiz', view: 'ai-quiz', group: 'ai', icon: 'aiquiz', title: '개념 퀴즈', sub: '과목·단원·난이도를 고르면 객관식 5문제로 개념을 확인해요' });
  api.addTool({ id: 'ai-vocab', view: 'ai-vocab', group: 'ai', icon: 'aivocab', title: '영단어 학습장', sub: '주제나 지문에서 수능 핵심 어휘 10개를 뽑아 외워요' });
  api.addTool({ id: 'ai-pacecoach', view: 'ai-pacecoach', group: 'ai', icon: 'aipace', title: '시간 배분 코치', sub: '내 시험 기록의 시간·오답 분포로 다음 시험 시간 전략을 짜요' });
  api.addTool({ id: 'ai-essay', view: 'ai-essay', group: 'ai', icon: 'aiessay', title: '서술형 답안 첨삭', sub: '문제와 내 답안을 넣으면 기준표로 잘한 점·고칠 점을 알려 줘요' });
  api.addTool({ id: 'ai-summary', view: 'ai-summary', group: 'ai', icon: 'aisum', title: '개념 요약 노트', sub: '교과서·필기를 붙여 넣으면 요점 5개와 함정 3개로 정리해요' });
  api.addTool({ id: 'ai-mental', view: 'ai-mental', group: 'ai', icon: 'aiheart', title: '시험 불안 상담', sub: '걱정을 적으면 마킹쌤이 공감하고 바로 해 볼 대처법을 알려 줘요' });

  // ───────── 1. 개념 퀴즈 ─────────
  const QK = 'ai2.quiz', QW = 'ai2.quizWrong';
  const LV = [['easy', '기초'], ['mid', '보통'], ['hard', '어려움']];
  const lvName = v => (LV.find(x => x[0] === v) || LV[1])[1];
  const qSets = () => arr(store.get(QK, [])).filter(s => s && s.id && Array.isArray(s.questions));
  const qWrong = () => arr(store.get(QW, [])).filter(w => w && w.id && w.q && Array.isArray(w.choices));
  const choiceBtns = (qi, q, pick, graded) => arr(q.choices).map((c, ci) => {
    const n = ci + 1, cls = graded ? (n === q.answer ? 'ok' : n === pick ? 'bad' : '') : pick === n ? 'on' : '';
    return `<button class="ai2-ch ${cls}" data-qi="${qi}" data-n="${n}" aria-pressed="${pick === n}" ${graded ? 'disabled' : ''}><i>${n}</i><span>${esc(c)}</span></button>`;
  }).join('');
  async function newQuiz(btn, subject, unit, level) {
    const seed = qSets().filter(s => s.subject === subject && s.unit === unit && s.level === level).length; // 같은 단원도 매번 새 문제를 받도록
    const j = await askAI('quiz', { subject, unit, level, seed }, btn);
    if (!j || !Array.isArray(j.questions) || !j.questions.length) return;
    const set = { id: uid(), at: Date.now(), subject, unit, level, questions: j.questions.slice(0, 5), picks: [], graded: false, score: 0 };
    keep(QK, [set, ...qSets()], 20);
    go('ai-quiz', set.id);
  }

  function quizView(arg) {
    if (arg === 'wrong') return quizWrongView();
    const sets = qSets(), cur = arg ? sets.find(s => s.id === arg) : null;
    if (cur) return quizPlay(cur);
    const pref = { subject: '수학', unit: '', level: 'mid', ...(store.get('ai2.quizPref', {}) || {}) }, wrongOpen = qWrong().filter(w => !w.done).length;
    const root = frame('개념 퀴즈', 'ai-quiz', `
      <section class="card">
        <div class="ch"><h3>새 퀴즈 만들기</h3><span class="muted">객관식 5문제</span></div>
        <div class="ai2-form">
          <label>과목 ${subjSelect('qsub', pref.subject)}</label>
          <label>단원·개념 <input id="qunit" maxlength="40" value="${esc(pref.unit)}" placeholder="예: 조건부확률, 광합성, 관계대명사" autocomplete="off"></label>
          <fieldset class="ai2-seg"><legend>난이도</legend>${LV.map(([v, t]) => `<label><input type="radio" name="qlv" value="${v}" ${pref.level === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
        </div>
        <div class="airow ai2-act">${aiBtn('qmake', '퀴즈 만들기')}</div>
        ${limitNote()}
        <p class="ai2-fine">마킹쌤이 새로 만든 연습 문제예요. 실제 기출과 다르고 가끔 틀릴 수 있으니, 해설이 이상하면 교과서로 확인해 주세요.</p>
      </section>
      <section class="card">
        <div class="ch"><h3>틀린 문제 다시 보기</h3><button class="link" data-to="wrong">${wrongOpen ? `${wrongOpen}문제 보기` : '열기'}</button></div>
        <p class="muted">${wrongOpen ? `아직 정리하지 않은 틀린 문제가 ${wrongOpen}개 있어요. 다시 풀어 보고 알게 되면 정리해요.` : '퀴즈에서 틀린 문제는 여기에 자동으로 모여요.'}</p>
      </section>
      <section class="card">
        <div class="ch"><h3>지난 퀴즈</h3>${sets.length ? `<span class="muted">${sets.length}개</span>` : ''}</div>
        ${sets.length ? `<ul class="ai2-list">${sets.map(s => `<li><button class="ai2-item" data-to="${esc(s.id)}"><b>${esc(s.subject)} · ${esc(s.unit)}</b><span>${when(s.at)} · ${lvName(s.level)} · ${s.graded ? `${num(s.score)}/${s.questions.length}점` : '푸는 중'}</span></button><button class="link danger" data-del="${esc(s.id)}" aria-label="${esc(s.unit)} 퀴즈 지우기">지우기</button></li>`).join('')}</ul>`
        : '<p class="ai2-empty">아직 만든 퀴즈가 없어요. 오늘 배운 단원으로 첫 퀴즈를 만들어 보세요.</p>'}
      </section>`);
    $('#qunit').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#qmake').click(); } };
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.to) return go('ai-quiz', t.dataset.to);
      if (t.dataset.del) { if (!(await ask('이 퀴즈를 지울까요?', '지우기', '취소'))) return; store.set(QK, qSets().filter(s => s.id !== t.dataset.del)); return render('ai-quiz'); }
      if (t.id === 'qmake') {
        const subject = $('#qsub').value, unit = $('#qunit').value.trim(), level = ($('[name=qlv]:checked', root) || {}).value || 'mid';
        if (!unit) { toast('단원이나 개념을 적어 주세요'); return $('#qunit').focus(); }
        store.set('ai2.quizPref', { subject, unit, level });
        return newQuiz(t, subject, unit, level);
      }
    };
  }

  function quizPlay(set) {
    const save = () => keep(QK, qSets().map(s => (s.id === set.id ? set : s)), 20);
    const picks = arr(set.picks), g = !!set.graded, N = set.questions.length;
    const root = frame('개념 퀴즈', 'ai-quiz', `
      <section class="card ai2-quizhead">
        <div><b>${esc(set.subject)} · ${esc(set.unit)}</b><span class="muted">${lvName(set.level)} · ${N}문제</span></div>
        ${g ? `<strong class="ai2-score">${num(set.score)}<small>/${N}</small></strong>` : `<span class="muted" id="qprog" aria-live="polite">${picks.filter(Boolean).length}/${N} 풀었어요</span>`}
      </section>
      ${set.questions.map((q, i) => `<section class="card ai2-q ${g ? (picks[i] === q.answer ? 'right' : 'wrong') : ''}">
        <p class="ai2-qt"><span class="ai2-qn">${i + 1}</span><span>${rich(q.q)}</span></p>
        <div class="ai2-chs" role="group" aria-label="${i + 1}번 보기">${choiceBtns(i, q, picks[i], g)}</div>
        ${g ? `<div class="ai2-exp"><b>${picks[i] === q.answer ? '맞았어요' : picks[i] ? `내 답 ${picks[i]}번 · 정답 ${q.answer}번` : `안 풀었어요 · 정답 ${q.answer}번`}</b><p>${rich(q.explain)}</p></div>` : ''}
      </section>`).join('')}
      <div class="ai2-bar">${g ? `<button class="btn" data-go="ai-quiz">퀴즈 목록</button><button class="btn" data-to="wrong">틀린 문제 모음</button><button class="btn pri" id="qagain">같은 단원 새 문제</button>`
      : `<button class="btn" data-go="ai-quiz">나중에 풀기</button><button class="btn pri" id="qgrade">채점하기</button>`}</div>
      ${g ? limitNote() : ''}`);
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.to) return go('ai-quiz', t.dataset.to);
      if (t.dataset.n && !g) {
        const qi = +t.dataset.qi; picks[qi] = +t.dataset.n; set.picks = picks; save();
        $$(`[data-qi="${qi}"]`, root).forEach(b => { const on = +b.dataset.n === picks[qi]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
        const p = $('#qprog'); if (p) p.textContent = `${picks.filter(Boolean).length}/${N} 풀었어요`;
        return;
      }
      if (t.id === 'qgrade') {
        const blank = set.questions.filter((_, i) => !picks[i]).length;
        if (blank && !(await ask(`아직 ${blank}문제를 안 풀었어요. 그래도 채점할까요?`, '채점하기', '더 풀기'))) return;
        set.graded = true; set.score = set.questions.filter((q, i) => picks[i] === q.answer).length; save();
        const wrong = set.questions.map((q, i) => ({ q, i })).filter(x => picks[x.i] !== x.q.answer)
          .map(x => ({ id: uid(), at: Date.now(), subject: set.subject, unit: set.unit, q: x.q.q, choices: x.q.choices, answer: x.q.answer, explain: x.q.explain, mine: picks[x.i] || 0, done: false }));
        if (wrong.length) keep(QW, [...wrong, ...qWrong()], 200);
        toast(wrong.length ? `${set.score}/${N} · 틀린 ${wrong.length}문제는 틀린 문제 모음에 넣었어요` : '전부 맞았어요. 잘했어요');
        return render('ai-quiz', set.id);
      }
      if (t.id === 'qagain') return newQuiz(t, set.subject, set.unit, set.level);
    };
  }

  function quizWrongView() {
    const all = qWrong(), showDone = !!store.get('ai2.quizShowDone', false), list = all.filter(w => showDone || !w.done);
    const root = frame('틀린 문제 다시 보기', 'ai-quiz', `
      <section class="card"><p class="muted ai2-mt0">퀴즈에서 틀린 문제예요. 다시 풀고 확인한 뒤, 알게 되면 <b>정리했어요</b>를 눌러요.</p>
        <label class="ai2-check"><input type="checkbox" id="qwdone" ${showDone ? 'checked' : ''}> 정리한 문제도 보기</label></section>
      ${list.length ? list.map(w => `<section class="card ai2-q ${w.done ? 'ai2-done' : ''}" data-w="${esc(w.id)}">
        <p class="ai2-tag">${esc(w.subject)} · ${esc(w.unit)} · ${when(w.at)}${w.done ? ' · 정리함' : ''}</p>
        <p class="ai2-qt"><span>${rich(w.q)}</span></p>
        <div class="ai2-chs" role="group" aria-label="보기">${w.choices.map((c, ci) => `<button class="ai2-ch" data-try="${ci + 1}" aria-pressed="false"><i>${ci + 1}</i><span>${esc(c)}</span></button>`).join('')}</div>
        <div class="ai2-exp" hidden><b></b><p>${rich(w.explain)}</p><p class="muted">처음 고른 답: ${w.mine ? `${esc(w.mine)}번` : '안 풀었음'}</p></div>
        <div class="ai2-bar sm"><button class="link danger" data-wdel="${esc(w.id)}">지우기</button><button class="btn" data-wdone="${esc(w.id)}">${w.done ? '다시 풀 목록에 넣기' : '정리했어요'}</button></div>
      </section>`).join('')
      : `<section class="card"><p class="ai2-empty">${all.length ? '틀린 문제를 모두 정리했어요. 잘했어요.' : '아직 틀린 문제가 없어요. 퀴즈를 풀면 틀린 문제가 여기에 모여요.'}</p><div class="row center"><button class="btn pri" data-go="ai-quiz">퀴즈 풀러 가기</button></div></section>`}`);
    $('#qwdone').onchange = e => { store.set('ai2.quizShowDone', e.target.checked); render('ai-quiz', 'wrong'); };
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      const card = t.closest('[data-w]');
      if (t.dataset.try && card) {
        const w = all.find(x => x.id === card.dataset.w), n = +t.dataset.try; if (!w) return;
        $$('[data-try]', card).forEach(b => { const n2 = +b.dataset.try; b.classList.toggle('ok', n2 === w.answer); b.classList.toggle('bad', n2 === n && n !== w.answer); b.setAttribute('aria-pressed', String(n2 === n)); b.disabled = true; });
        const ex = $('.ai2-exp', card); ex.hidden = false; $('b', ex).textContent = n === w.answer ? '이번엔 맞았어요' : `정답은 ${w.answer}번이에요`;
        return;
      }
      if (t.dataset.wdone) { store.set(QW, qWrong().map(w => (w.id === t.dataset.wdone ? { ...w, done: !w.done } : w))); return render('ai-quiz', 'wrong'); }
      if (t.dataset.wdel) { if (!(await ask('이 문제를 지울까요?', '지우기', '취소'))) return; store.set(QW, qWrong().filter(w => w.id !== t.dataset.wdel)); return render('ai-quiz', 'wrong'); }
    };
  }

  // ───────── 2. 영단어 학습장 ─────────
  const VK = 'ai2.vocab';
  const vLists = () => arr(store.get(VK, [])).filter(l => l && l.id && Array.isArray(l.words)).map(l => ({ ...l, words: l.words.filter(w => w && w.word) }));
  const canSpeak = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
  function vocabView(arg) {
    const lists = vLists(), cur = arg ? lists.find(l => l.id === arg) : null;
    if (cur) return vocabList(cur);
    const total = lists.reduce((a, l) => a + l.words.length, 0), known = lists.reduce((a, l) => a + l.words.filter(w => w.known).length, 0);
    const root = frame('영단어 학습장', 'ai-vocab', `
      <section class="card">
        <div class="ch"><h3>단어 뽑기</h3><span class="muted" id="vlen"></span></div>
        <textarea id="vtext" rows="5" maxlength="2000" aria-label="주제나 영어 지문" placeholder="주제(예: 환경, 행동경제학)를 적거나 영어 지문을 붙여 넣어 주세요.">${esc(store.get('ai2.vocabDraft', ''))}</textarea>
        <div class="airow ai2-act">${aiBtn('vmake', '핵심 어휘 10개 뽑기')}</div>
        ${limitNote()}
      </section>
      ${total ? `<section class="grid4 ai2-tiles"><div class="tile"><span>단어장</span><b>${lists.length}<small>개</small></b></div><div class="tile"><span>모은 단어</span><b>${total}</b></div><div class="tile"><span>외운 단어</span><b>${known}</b></div><div class="tile"><span>남은 단어</span><b>${total - known}</b></div></section>` : ''}
      <section class="card">
        <div class="ch"><h3>내 단어장</h3></div>
        ${lists.length ? `<ul class="ai2-list">${lists.map(l => { const k = l.words.filter(w => w.known).length; return `<li><button class="ai2-item" data-open="${esc(l.id)}"><b>${esc(l.topic)}</b><span>${when(l.at)} · ${k}/${l.words.length} 외움</span><span class="meter ai2-m"><i style="width:${Math.round((k / Math.max(1, l.words.length)) * 100)}%"></i></span></button><button class="link danger" data-del="${esc(l.id)}" aria-label="${esc(l.topic)} 단어장 지우기">지우기</button></li>`; }).join('')}</ul>`
        : '<p class="ai2-empty">아직 단어장이 없어요. 오늘 푼 영어 지문을 붙여 넣으면 꼭 알아야 할 단어를 뽑아 드려요.</p>'}
      </section>`);
    const ta = $('#vtext'); countBox(ta, $('#vlen'), 2000); ta.addEventListener('input', () => store.set('ai2.vocabDraft', ta.value));
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.open) return go('ai-vocab', t.dataset.open);
      if (t.dataset.del) { if (!(await ask('이 단어장을 지울까요?', '지우기', '취소'))) return; store.set(VK, vLists().filter(l => l.id !== t.dataset.del)); return render('ai-vocab'); }
      if (t.id === 'vmake') {
        const text = ta.value.trim(); if (text.length < 2) { toast('주제나 영어 지문을 적어 주세요'); return ta.focus(); }
        const j = await askAI('vocab', { text }, t);
        if (!j || !Array.isArray(j.words) || !j.words.length) return;
        const l = { id: uid(), at: Date.now(), topic: cut(text.replace(/\s+/g, ' '), 28), words: j.words.slice(0, 10).map(w => ({ ...w, known: false })) };
        keep(VK, [l, ...vLists()], 30); store.set('ai2.vocabDraft', '');
        go('ai-vocab', l.id);
      }
    };
  }
  function vocabList(l) {
    const hide = !!store.get('ai2.vocabHide', false), only = !!store.get('ai2.vocabOnly', false);
    const ws = l.words.map((w, i) => ({ ...w, i })).filter(w => !only || !w.known), k = l.words.filter(w => w.known).length;
    const root = frame('영단어 학습장', 'ai-vocab', `
      <section class="card">
        <div class="ch"><h3>${esc(l.topic)}</h3><span class="muted" id="vk">${k}/${l.words.length} 외움</span></div>
        <div class="meter" id="vm"><i style="width:${Math.round((k / Math.max(1, l.words.length)) * 100)}%"></i></div>
        <div class="ai2-opts"><label class="ai2-check"><input type="checkbox" id="vhide" ${hide ? 'checked' : ''}> 뜻 가리고 외우기</label><label class="ai2-check"><input type="checkbox" id="vonly" ${only ? 'checked' : ''}> 못 외운 단어만</label></div>
      </section>
      ${ws.length ? `<ul class="ai2-words">${ws.map(w => `<li class="card ai2-word ${w.known ? 'known' : ''}">
        <div class="ai2-wtop"><b lang="en">${esc(w.word)}</b>${canSpeak() ? `<button class="link" data-say="${w.i}" aria-label="${esc(w.word)} 발음 듣기">발음</button>` : ''}
          <label class="ai2-check"><input type="checkbox" data-known="${w.i}" ${w.known ? 'checked' : ''}> 외웠어요</label></div>
        ${hide ? `<button class="ai2-reveal" data-show="${w.i}" aria-expanded="false">뜻 보기</button><div class="ai2-wbody" hidden>` : '<div class="ai2-wbody">'}
          <p class="ai2-mean">${esc(w.meaning)}</p>
          <p class="ai2-ex" lang="en">${esc(w.example)}</p><p class="muted">${esc(w.exampleKo)}</p></div>
      </li>`).join('')}</ul>`
      : '<section class="card"><p class="ai2-empty">이 단어장의 단어를 모두 외웠어요. 정말 잘했어요.</p></section>'}
      <div class="ai2-bar"><button class="btn" data-go="ai-vocab">단어장 목록</button><button class="btn" id="vreset">처음부터 다시</button></div>`);
    const save = () => keep(VK, vLists().map(x => (x.id === l.id ? l : x)), 30);
    const meter = () => { const n = l.words.filter(w => w.known).length; $('#vk').textContent = `${n}/${l.words.length} 외움`; $('#vm i').style.width = Math.round((n / Math.max(1, l.words.length)) * 100) + '%'; };
    $('#vhide').onchange = e => { store.set('ai2.vocabHide', e.target.checked); render('ai-vocab', l.id); };
    $('#vonly').onchange = e => { store.set('ai2.vocabOnly', e.target.checked); render('ai-vocab', l.id); };
    $$('[data-known]', root).forEach(c => (c.onchange = () => {
      l.words[+c.dataset.known].known = c.checked; save(); meter(); c.closest('.ai2-word').classList.toggle('known', c.checked);
      if (l.words.every(w => w.known)) toast('이 단어장을 다 외웠어요. 잘했어요');
    }));
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.show) { const b = t.nextElementSibling; b.hidden = !b.hidden; t.textContent = b.hidden ? '뜻 보기' : '뜻 가리기'; t.setAttribute('aria-expanded', String(!b.hidden)); return; }
      if (t.dataset.say) { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(l.words[+t.dataset.say].word); u.lang = 'en-US'; u.rate = 0.9; speechSynthesis.speak(u); } catch { toast('이 기기에서는 발음을 들을 수 없어요'); } return; }
      if (t.id === 'vreset') { if (!(await ask('외운 표시를 모두 지우고 처음부터 다시 외울까요?', '다시 하기', '취소'))) return; l.words.forEach(w => (w.known = false)); save(); render('ai-vocab', l.id); }
    };
  }

  // ───────── 3. 시간 배분 코치 ─────────
  const PK = 'ai2.pace';
  function paceStats(subject) {
    const all = arr(recs()).filter(r => r && r.subject), R = all.filter(r => !subject || r.subject === subject), last = R.slice(-12), limits = {};
    try { Object.values(subjects() || {}).forEach(s => { if (s && s.name && s.min) limits[s.name] = +s.min; }); } catch {}
    const exams = last.map(r => ({ d: r.date, s: r.subject, sc: `${num(r.score)}/${num(r.max)}`, min: Math.round(num(r.used) / 60), lim: limits[r.subject] || null, w: arr(r.wrong).map(w => +(w && w.q)).filter(Boolean).slice(0, 30) }));
    const bins = {}, paceSum = {}, paceN = {};
    last.forEach(r => {
      arr(r.wrong).forEach(w => { const q = +(w && w.q); if (!q) return; const b = Math.floor((q - 1) / 10) * 10; const k = `${b + 1}~${b + 10}번`; bins[k] = (bins[k] || 0) + 1; });
      arr(r.pace).forEach(p => { if (!p || p.sec == null) return; const k = `${num(p.s)}~${num(p.e)}번`; paceSum[k] = (paceSum[k] || 0) + num(p.sec); paceN[k] = (paceN[k] || 0) + 1; });
    });
    const pace = Object.fromEntries(Object.keys(paceSum).map(k => [k, Math.round(paceSum[k] / paceN[k])]));
    const withLim = exams.filter(x => x.lim && x.min), useRate = withLim.length ? Math.round((withLim.reduce((a, x) => a + x.min / x.lim, 0) / withLim.length) * 100) : null;
    const worstBin = Object.entries(bins).sort((a, b) => b[1] - a[1])[0], slowBin = Object.entries(pace).sort((a, b) => b[1] - a[1])[0];
    const avgMin = exams.length ? Math.round(exams.reduce((a, x) => a + x.min, 0) / exams.length) : 0;
    return { n: last.length, exams, bins, pace, useRate, worstBin, slowBin, avgMin, subjects: [...new Set(all.map(r => r.subject))] };
  }
  function paceView(arg) {
    const hist = arr(store.get(PK, [])).filter(x => x && x.id && x.text);
    let sel = store.get('ai2.paceSub', '') || '';
    let st = paceStats(sel);
    if (sel && !st.subjects.includes(sel)) { sel = ''; store.set('ai2.paceSub', ''); st = paceStats(''); }
    const open = arg ? hist.find(h => h.id === arg) : hist[0];
    const maxBin = Math.max(1, ...Object.values(st.bins));
    const root = frame('시간 배분 코치', 'ai-pacecoach', `
      <section class="card">
        <div class="ch"><h3>내 시간 기록</h3>${st.subjects.length ? `<label class="ai2-inline">과목 <select id="psub"><option value="">전체</option>${st.subjects.map(s => `<option ${s === sel ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>` : ''}</div>
        ${st.n ? `<div class="grid4 ai2-tiles">
          <div class="tile"><span>분석할 시험</span><b>${st.n}<small>번</small></b></div>
          <div class="tile"><span>평균 걸린 시간</span><b>${st.avgMin}<small>분</small></b></div>
          <div class="tile"><span>제한 시간 대비</span><b>${st.useRate == null ? '-' : `${st.useRate}<small>%</small>`}</b></div>
          <div class="tile"><span>많이 틀린 구간</span><b>${st.worstBin ? esc(st.worstBin[0]) : '-'}</b></div></div>
          ${Object.keys(st.bins).length ? `<h4 class="ai2-h">구간별 틀린 문항 수 (최근 ${st.n}번)</h4>${Object.entries(st.bins).sort((a, b) => parseInt(a[0]) - parseInt(b[0])).map(([k, v]) => `<div class="goalrow"><span>${esc(k)}</span><div class="meter"><i style="width:${Math.round((v / maxBin) * 100)}%"></i></div><b>${v}</b></div>`).join('')}` : '<p class="muted">최근 시험에서 틀린 문항이 없어요.</p>'}
          ${st.slowBin ? `<p class="muted">시간이 가장 오래 걸린 구간은 <b>${esc(st.slowBin[0])}</b>(평균 ${fmt(st.slowBin[1])})이에요. 마킹한 때를 기준으로 어림한 값이에요.</p>` : ''}
          <div class="ai2-form"><label>다음에 볼 과목 ${subjSelect('pnext', sel || store.get('ai2.paceNext', ''), '정하지 않음')}</label></div>
          <div class="airow ai2-act">${aiBtn('pmake', '시간 전략 받기')}</div>${limitNote()}`
        : `<p class="ai2-empty">${sel ? '이 과목의 시험 기록이 없어요.' : '아직 시험 기록이 없어요. 모의고사를 한 번 보면 걸린 시간과 틀린 번호로 시간 전략을 짜 드려요.'}</p><div class="row center"><button class="btn pri" data-go="setup">모의고사 보러 가기</button></div>`}
      </section>
      ${open ? `<section class="card"><div class="ch"><h3>마킹쌤 시간 전략</h3><span class="muted">${when(open.at)} · ${esc(open.sub || '전체 과목')}</span></div><div class="aiout">${rich(open.text)}</div></section>` : ''}
      ${hist.length > 1 ? `<section class="card"><div class="ch"><h3>지난 전략</h3></div><ul class="ai2-list">${hist.map(h => `<li><button class="ai2-item ${open && h.id === open.id ? 'cur' : ''}" data-open="${esc(h.id)}"><b>${when(h.at)} 전략</b><span>${esc(h.sub || '전체 과목')} · 시험 ${num(h.n)}번 기준</span></button><button class="link danger" data-del="${esc(h.id)}">지우기</button></li>`).join('')}</ul></section>` : ''}`);
    const ps = $('#psub'); if (ps) ps.onchange = () => { store.set('ai2.paceSub', ps.value); render('ai-pacecoach'); };
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.open) return go('ai-pacecoach', t.dataset.open);
      if (t.dataset.del) { store.set(PK, arr(store.get(PK, [])).filter(h => h && h.id !== t.dataset.del)); return render('ai-pacecoach'); }
      if (t.id === 'pmake') {
        const next = $('#pnext').value; store.set('ai2.paceNext', next);
        const j = await askAI('pacecoach', { exams: st.exams, bins: st.bins, pace: st.pace, next }, t);
        if (!j || !j.text) return;
        const h = { id: uid(), at: Date.now(), sub: sel || '', next, n: st.n, text: String(j.text) };
        keep(PK, [h, ...arr(store.get(PK, []))], 20); go('ai-pacecoach', h.id);
      }
    };
  }

  // ───────── 4. 시험 불안 상담 ─────────
  const MK = 'ai2.mental';
  const HELP = `<aside class="ai2-help" aria-label="도움 받을 곳"><b>혼자 견디기 힘들 때</b><p>자살예방상담전화 <a href="tel:109">109</a> · 청소년상담 <a href="tel:1388">1388</a>에 전화하면 상담 선생님과 바로 이야기할 수 있어요. 위급하면 <a href="tel:112">112</a>·<a href="tel:119">119</a>에 연락하고, 곁에 있는 어른에게 꼭 알려 주세요.</p></aside>`;
  let breathT = null;
  function mentalView() {
    if (breathT) { clearInterval(breathT); breathT = null; }
    const mh = () => arr(store.get(MK, [])).filter(x => x && x.id && x.reply), hist = mh(), save = store.get('ai2.mentalSave', true) !== false;
    const root = frame('시험 불안 상담', 'ai-mental', `
      <section class="card">
        <div class="ch"><h3>마음 털어놓기</h3><span class="muted" id="mlen"></span></div>
        <p class="muted ai2-mt0">시험 걱정, 공부가 손에 안 잡히는 마음을 편하게 적어 보세요. 이름이나 학교 같은 개인 정보는 적지 않아도 돼요.</p>
        <textarea id="mtext" rows="5" maxlength="800" aria-label="걱정되는 마음" placeholder="예: 모의고사만 보면 머리가 하얘지고 시간이 부족해요. 이번에도 망칠까 봐 걱정돼요."></textarea>
        <label class="ai2-check"><input type="checkbox" id="msave" ${save ? 'checked' : ''}> 이 기기에 상담 기록 남기기</label>
        <div class="airow ai2-act">${aiBtn('mmake', '마킹쌤에게 털어놓기')}</div>
        ${limitNote()}
        <p class="ai2-fine">마킹쌤은 공부를 돕는 AI예요. 의학적인 진단이나 치료를 대신할 수 없어요. 걱정이 오래가면 학교 상담 선생님과 꼭 이야기해 보세요.</p>
      </section>
      <div id="mout" aria-live="polite"></div>
      ${HELP}
      <section class="card ai2-breath"><div class="ch"><h3>지금 1분 숨 고르기</h3><button class="btn" id="mbreath">시작</button></div><p class="ai2-bt" id="mbtext" aria-live="polite">4초 동안 코로 들이쉬고, 6초 동안 입으로 천천히 내쉬어요. 여섯 번 하면 1분이에요.</p></section>
      <section class="card"><div class="ch"><h3>지난 상담</h3>${hist.length ? '<button class="link danger" id="mclear">모두 지우기</button>' : ''}</div>
        ${hist.length ? `<ul class="ai2-list">${hist.map(h => `<li class="ai2-col"><details><summary><b>${when(h.at)}</b> <span>${esc(cut(h.text, 40))}</span></summary><p class="ai2-quote">${esc(h.text)}</p><div class="aiout">${rich(h.reply)}</div></details><button class="link danger" data-del="${esc(h.id)}">지우기</button></li>`).join('')}</ul>`
        : '<p class="ai2-empty">아직 상담 기록이 없어요. 기록은 이 기기에만 남아요.</p>'}</section>`);
    const ta = $('#mtext'); countBox(ta, $('#mlen'), 800);
    $('#msave').onchange = e => store.set('ai2.mentalSave', e.target.checked);
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.del) { store.set(MK, mh().filter(h => h.id !== t.dataset.del)); return render('ai-mental'); }
      if (t.id === 'mclear') { if (!(await ask('상담 기록을 모두 지울까요?', '모두 지우기', '취소'))) return; store.set(MK, []); return render('ai-mental'); }
      if (t.id === 'mbreath') {
        const p = $('#mbtext');
        if (breathT) { clearInterval(breathT); breathT = null; t.textContent = '시작'; p.textContent = '좋아요. 필요할 때 언제든 다시 해 보세요.'; return; }
        let s = 0; t.textContent = '멈추기';
        const tick = () => {
          if (!document.body.contains(p)) { clearInterval(breathT); breathT = null; return; }
          const c = s % 10, n = Math.floor(s / 10) + 1;
          if (n > 6) { clearInterval(breathT); breathT = null; t.textContent = '다시'; p.textContent = '1분 동안 잘 해냈어요. 어깨에 힘을 빼고 다시 시작해 봐요.'; return; }
          p.textContent = c < 4 ? `${n}/6 · 들이쉬기 ${4 - c}` : `${n}/6 · 내쉬기 ${10 - c}`; s++;
        };
        tick(); breathT = setInterval(tick, 1000); return;
      }
      if (t.id === 'mmake') {
        const text = ta.value.trim(); if (!text) { toast('걱정되는 마음을 조금 적어 주세요'); return ta.focus(); }
        const j = await askAI('mental', { text }, t);
        if (!j || !j.text) return;
        $('#mout').innerHTML = `<section class="card ${j.crisis ? 'ai2-crisis' : ''}"><div class="ch"><h3>마킹쌤의 답</h3></div><div class="aiout">${rich(j.text)}</div></section>`;
        if ($('#msave').checked) keep(MK, [{ id: uid(), at: Date.now(), text, reply: String(j.text) }, ...mh()], 30);
        ta.value = ''; ta.dispatchEvent(new Event('input'));
        $('#mout').scrollIntoView?.({ block: 'start' });
      }
    };
  }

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
        <p class="ai2-fine">점수는 매기지 않고 기준별로 피드백해요. 학교 채점 기준과 다를 수 있으니 참고용으로 써 주세요.</p>
      </section>
      <section class="card"><div class="ch"><h3>지난 첨삭</h3></div>
        ${hist.length ? `<ul class="ai2-list">${hist.map(h => `<li><button class="ai2-item ${open && h.id === open.id ? 'cur' : ''}" data-open="${esc(h.id)}"><b>${esc(cut(h.question, 36))}</b><span>${when(h.at)}${h.subject ? ` · ${esc(h.subject)}` : ''} · 고칠 점 ${arr(h.result.fix).length}개</span></button><button class="link danger" data-del="${esc(h.id)}">지우기</button></li>`).join('')}</ul>`
        : '<p class="ai2-empty">아직 첨삭 기록이 없어요. 학교 서술형 문제나 연습 답안으로 시작해 보세요.</p>'}</section>`);
    const ea = $('#ea'); countBox(ea, $('#elen'), 2500);
    const draft = () => store.set('ai2.essayDraft', { subject: $('#esub').value, question: $('#eq').value, rubric: $('#erub').value, answer: ea.value });
    ['#esub', '#eq', '#erub', '#ea'].forEach(s => $(s).addEventListener('input', draft));
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.open) return go('ai-essay', t.dataset.open);
      if (t.dataset.del) { if (!(await ask('이 첨삭 기록을 지울까요?', '지우기', '취소'))) return; store.set(EK, hist.filter(h => h.id !== t.dataset.del)); return render('ai-essay'); }
      if (t.dataset.load) { const h = hist.find(x => x.id === t.dataset.load); if (!h) return; store.set('ai2.essayDraft', { subject: h.subject || '', question: h.question, rubric: h.rubric || '', answer: h.answer }); go('ai-essay'); setTimeout(() => $('#ea')?.focus(), 50); return; }
      if (t.id === 'emake') {
        const subject = $('#esub').value.trim(), question = $('#eq').value.trim(), rubric = $('#erub').value.trim(), answer = ea.value.trim();
        if (!question) { toast('문제를 적어 주세요'); return $('#eq').focus(); }
        if (answer.length < 10) { toast('답안을 10자 넘게 적어 주세요'); return ea.focus(); }
        const j = await askAI('essay', { subject, question, rubric, answer }, t);
        if (!j || !Array.isArray(j.criteria)) return;
        const h = { id: uid(), at: Date.now(), subject, question, rubric, answer, result: { criteria: j.criteria, good: arr(j.good), fix: arr(j.fix), rewrite: String(j.rewrite || '') } };
        keep(EK, [h, ...arr(store.get(EK, []))], 30); store.set('ai2.essayDraft', { subject, question: '', rubric: '', answer: '' });
        go('ai-essay', h.id);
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
    const notes = sNotes(), q = String(store.get('ai2.sumQ', '') || ''), open = arg ? notes.find(n => n.id === arg) : null;
    const shown = notes.filter(n => !q || `${n.title} ${n.subject || ''} ${n.points.join(' ')} ${arr(n.traps).join(' ')}`.toLowerCase().includes(q.toLowerCase()));
    const root = frame('개념 요약 노트', 'ai-summary', `
      ${open ? sumCard(open) : ''}
      <section class="card">
        <div class="ch"><h3>새 요약 만들기</h3><span class="muted" id="slen"></span></div>
        <div class="ai2-form"><label>과목 ${subjSelect('ssub', store.get('ai2.sumSub', ''), '고르지 않음')}</label></div>
        <textarea id="stext" rows="7" maxlength="3000" aria-label="요약할 내용" placeholder="교과서 내용이나 수업 필기를 붙여 넣어 주세요. 붙여 넣은 내용만으로 정리해요.">${esc(store.get('ai2.sumDraft', ''))}</textarea>
        <div class="airow ai2-act">${aiBtn('smake', '요약 노트 만들기')}</div>
        ${limitNote()}
      </section>
      <section class="card"><div class="ch"><h3>내 요약 노트</h3>${notes.length ? `<span class="muted">${notes.length}개</span>` : ''}</div>
        ${notes.length ? `<form class="ai2-find" id="sfind" role="search"><input id="sq" type="search" value="${esc(q)}" placeholder="제목·내용으로 찾기" aria-label="요약 노트 찾기"><button class="btn">찾기</button></form>
          ${shown.length ? `<ul class="ai2-list">${shown.map(n => `<li><button class="ai2-item ${open && n.id === open.id ? 'cur' : ''}" data-open="${esc(n.id)}"><b>${esc(n.title)}</b><span>${when(n.at)}${n.subject ? ` · ${esc(n.subject)}` : ''} · 요점 ${n.points.length}개</span></button></li>`).join('')}</ul>` : '<p class="ai2-empty">찾는 노트가 없어요. 다른 낱말로 찾아보세요.</p>'}`
        : '<p class="ai2-empty">아직 요약 노트가 없어요. 오늘 배운 내용을 붙여 넣으면 시험용으로 정리해 드려요.</p>'}</section>`);
    const ta = $('#stext'); countBox(ta, $('#slen'), 3000); ta.addEventListener('input', () => store.set('ai2.sumDraft', ta.value));
    const f = $('#sfind'); if (f) f.onsubmit = e => { e.preventDefault(); store.set('ai2.sumQ', $('#sq').value.trim()); render('ai-summary', open?.id); };
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.open) return go('ai-summary', t.dataset.open);
      if (t.dataset.del) { if (!(await ask('이 요약 노트를 지울까요?', '지우기', '취소'))) return; store.set(SK, sNotes().filter(n => n.id !== t.dataset.del)); return go('ai-summary'); }
      if (t.dataset.copy) { const n = notes.find(x => x.id === t.dataset.copy); try { await navigator.clipboard.writeText(sumText(n)); toast('요약을 복사했어요'); } catch { toast('복사하지 못했어요. 길게 눌러 직접 복사해 주세요'); } return; }
      if (t.id === 'smake') {
        const text = ta.value.trim(), subject = $('#ssub').value; store.set('ai2.sumSub', subject);
        if (text.length < 10) { toast('요약할 내용을 10자 넘게 붙여 주세요'); return ta.focus(); }
        const j = await askAI('summary', { subject, text }, t);
        if (!j || !j.title || !Array.isArray(j.points)) return;
        const n = { id: uid(), at: Date.now(), subject, title: String(j.title), points: j.points.slice(0, 5).map(String), traps: arr(j.traps).slice(0, 3).map(String) };
        keep(SK, [n, ...sNotes()], 60); store.set('ai2.sumDraft', '');
        go('ai-summary', n.id);
      }
    };
  }
}
