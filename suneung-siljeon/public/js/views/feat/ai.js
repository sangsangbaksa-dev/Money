import {hasVerifiedScore,SCORE_UNCONFIRMED} from '../../lib/exam-record.js';
// 수능실전 기능 모듈: ai (실전쌤 학습 도구)
// 개념 퀴즈 · 영단어 학습장 · 시간 배분 코치. 서술형 첨삭·요약 노트·불안 상담은 ai2.js
// 화면 이름은 ai-…, 저장 키는 ai2.… 를 써요. 결과는 계정에 동기화돼요.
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
  const SUBJ_BASE = ['국어', '수학', '영어', '한국사', '통합사회', '통합과학', '물리학', '화학', '생명과학', '지구과학', '사회·문화', '생활과 윤리', '한국지리', '세계사', '경제'];
  const subjList = () => { let s = []; try { s = Object.values(subjects() || {}).map(x => x && x.name).filter(Boolean); } catch {} return [...new Set([...SUBJ_BASE.slice(0, 3), ...s, ...SUBJ_BASE.slice(3)])].slice(0, 20); };
  const subjSelect = (id, cur, any) => `<select id="${id}">${any ? `<option value="">${any}</option>` : ''}${subjList().map(s => `<option ${s === cur ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`;

  api.addIcon('aiquiz', '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.3 2.4c-.5.2-.8.6-.8 1.1v.5"/><path d="M12 16.5v.5"/>');
  api.addIcon('aivocab', '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4"/><path d="m8.5 13 2.5-7 2.5 7M9.3 11h3.4"/>');
  api.addIcon('aipace', '<circle cx="12" cy="13" r="8"/><path d="M12 13V9"/><path d="M12 13l3 2"/><path d="M9 2h6"/><path d="m18.5 5.5 1.5-1.5"/>');

  api.addView('ai-quiz', quizView, 'ai');
  api.addView('ai-vocab', vocabView, 'ai');
  api.addView('ai-pacecoach', paceView, 'ai');
  api.addTool({ id: 'ai-quiz', view: 'ai-quiz', group: 'ai', icon: 'aiquiz', title: '개념 퀴즈', sub: '과목·단원·난이도를 고르면 객관식 문제로 개념을 확인합니다' });
  api.addTool({ id: 'ai-vocab', view: 'ai-vocab', group: 'ai', icon: 'aivocab', title: '영단어 학습장', sub: '주제나 지문에서 수능 핵심 어휘를 10개까지 뽑아 외웁니다' });
  api.addTool({ id: 'ai-pacecoach', view: 'ai-pacecoach', group: 'ai', icon: 'aipace', title: '시간 배분 코치', sub: '내 시험 기록의 시간·오답 분포로 다음 시험 시간 전략을 짭니다' });

  // ───────── 1. 개념 퀴즈 ─────────
  const QK = 'ai2.quiz', QW = 'ai2.quizWrong';
  const LV = [['easy', '기초'], ['mid', '보통'], ['hard', '어려움']];
  const lvName = v => (LV.find(x => x[0] === v) || LV[1])[1];
  const text = v => typeof v === 'string' && !!v.trim();
  const validQuestion = q => q && typeof q === 'object' && !Array.isArray(q) && text(q.q) &&
    Array.isArray(q.choices) && q.choices.length >= 2 && q.choices.length <= 20 && q.choices.every(text) &&
    Number.isInteger(q.answer) && q.answer >= 1 && q.answer <= q.choices.length &&
    (q.explain == null || typeof q.explain === 'string');
  const validPick = (n, q) => n == null || (Number.isInteger(n) && n >= 0 && n <= q.choices.length);
  const validQuiz = s => Array.isArray(s.questions) && s.questions.length >= 1 && s.questions.length <= 20 &&
    s.questions.every(validQuestion) && (s.picks == null || (Array.isArray(s.picks) &&
    s.picks.length <= s.questions.length && s.picks.every((n, i) => validPick(n, s.questions[i]))));
  const qSets = () => arr(store.get(QK, [])).filter(s => s && text(s.id));
  const qRaw = () => arr(store.get(QK, []));
  const wrongRaw = () => arr(store.get(QW, []));
  const qWrong = () => wrongRaw().filter(w => w && text(w.id) && validQuestion(w));
  // "답이 이상함"으로 표시한 문제. 이름이 Draft로 끝나는 키는 계정에 올리지 않아서(lib/account.js) 이 기기에만 남아요. 서버로도 보내지 않아요
  // 표시한 문제는 채점과 틀린 문제 모음에서 빠지고, 새 퀴즈에 또 나와도 걸러요
  const QB = 'ai2.quizBadDraft', badKey = q => String(q ?? '').toLowerCase().replace(/[\s.,?!'\"“”‘’]/g, '').slice(0, 160);
  const badList = () => arr(store.get(QB, [])).filter(v => typeof v === 'string'), isBad = q => badList().includes(badKey(q));
  const setBad = (q, on) => { const k = badKey(q), l = badList().filter(v => v !== k); store.set(QB, (on ? [k, ...l] : l).slice(0, 200)); };
  const tally = s => { const l = s.questions.map((q, i) => ({ q, ok: arr(s.picks)[i] === q.answer })).filter(x => !isBad(x.q.q)); return { n: l.length, right: l.filter(x => x.ok).length }; };
  const wrongOn = () => qWrong().filter(w => !isBad(w.q));
  const choiceBtns = (qi, q, pick, graded) => arr(q.choices).map((c, ci) => {
    const n = ci + 1, cls = graded ? (n === q.answer ? 'ok' : n === pick ? 'bad' : '') : pick === n ? 'on' : '';
    return `<button class="ai2-ch ${cls}" data-qi="${qi}" data-n="${n}" aria-pressed="${pick === n}" ${graded ? 'disabled' : ''}><i>${n}</i><span>${esc(c)}</span></button>`;
  }).join('');
  async function newQuiz(btn, subject, unit, level) {
    const seed = Date.now(); // 지우고 다시 만들어도 저장해 둔 답이 아니라 새 문제를 받도록
    const j = await askAI('quiz', { subject, unit, level, seed }, btn);
    if (!j || !Array.isArray(j.questions) || !j.questions.length) return;
    const safe = j.questions.filter(validQuestion), questions = safe.filter(q => !isBad(q.q)).slice(0, 5); if (!questions.length) return toast(safe.length ? '이상하다고 표시한 문제만 다시 나왔습니다. 단원을 바꿔 다시 눌러 주세요.' : '문항 형식을 확인할 수 없습니다. 다시 만들어 주세요.');
    const set = { id: uid(), at: Date.now(), subject, unit, level, questions, picks: [], graded: false, score: 0, ...(j.check ? { unchecked: true } : {}) }; // unchecked: 서버가 정답 검산을 못 마침
    keep(QK, [set, ...qRaw()], 20);
    if (document.body.dataset.view === 'ai-quiz') go('ai-quiz', set.id); // 기다리는 사이 다른 화면으로 갔으면 끌고 오지 않아요
  }

  function quizView(arg) {
    if (arg === 'wrong') return quizWrongView();
    const sets = qSets(), cur = arg ? sets.find(s => s.id === arg) : null;
    if (cur) return quizPlay(cur);
    const pref = { subject: '수학', unit: '', level: 'mid', ...(store.get('ai2.quizPref', {}) || {}) }, wrongOpen = wrongOn().filter(w => !w.done).length;
    const root = frame('개념 퀴즈', 'ai-quiz', `
      <section class="card">
        <div class="ch"><h3>새 퀴즈 만들기</h3><span class="muted">객관식 최대 5문제</span></div>
        <div class="ai2-form">
          <label>과목 ${subjSelect('qsub', pref.subject)}</label>
          <label>단원·개념 <input id="qunit" maxlength="40" value="${esc(pref.unit)}" placeholder="예: 조건부확률, 광합성, 관계대명사" autocomplete="off"></label>
          <fieldset class="ai2-seg"><legend>난이도</legend>${LV.map(([v, t]) => `<label><input type="radio" name="qlv" value="${v}" ${pref.level === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
        </div>
        <div class="airow ai2-act">${aiBtn('qmake', '퀴즈 만들기')}</div>
        ${limitNote()}
        <p class="ai2-fine">실전쌤이 새로 만든 연습 문제입니다. 만든 뒤 한 번 더 풀어 답이 맞지 않는 문제는 뺍니다. 그래도 틀릴 수 있으니 해설이 이상하면 교과서로 확인해 주세요.</p>
      </section>
      <section class="card">
        <div class="ch"><h3>틀린 문제 다시 보기</h3><button class="link" data-to="wrong">${wrongOpen ? `${wrongOpen}문제 보기` : '열기'}</button></div>
        <p class="muted">${wrongOpen ? `아직 정리하지 않은 틀린 문제가 ${wrongOpen}개 있습니다. 다시 풀어 보고 알게 되면 정리합니다.` : '퀴즈에서 틀린 문제는 여기에 자동으로 모입니다.'}</p>
      </section>
      <section class="card">
        <div class="ch"><h3>지난 퀴즈</h3>${sets.length ? `<span class="muted">${sets.length}개</span>` : ''}</div>
        ${sets.length ? `<ul class="ai2-list">${sets.map(s => `<li><button class="ai2-item" data-to="${esc(s.id)}"><b>${esc(s.subject)} · ${esc(s.unit)}</b><span>${when(s.at)} · ${lvName(s.level)} · ${!validQuiz(s) ? '문항 형식 확인 필요 · 채점 보류' : s.graded ? `${tally(s).right}/${tally(s).n}점` : '푸는 중'}</span></button><button class="link danger" data-del="${esc(s.id)}" aria-label="${esc(s.unit)} 퀴즈 지우기">지우기</button></li>`).join('')}</ul>`
        : '<p class="ai2-empty">아직 만든 퀴즈가 없습니다. 오늘 배운 단원으로 첫 퀴즈를 만들어 보세요.</p>'}
      </section>`);
    $('#qunit').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#qmake').click(); } };
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.to) return go('ai-quiz', t.dataset.to);
      if (t.dataset.del) { if (!(await ask('이 퀴즈를 지우시겠습니까?', '지우기', '취소'))) return; store.set(QK, qRaw().filter(s => s?.id !== t.dataset.del)); return render('ai-quiz'); }
      if (t.id === 'qmake') {
        const subject = $('#qsub').value, unit = $('#qunit').value.trim(), level = ($('[name=qlv]:checked', root) || {}).value || 'mid';
        if (!unit) { toast('단원이나 개념을 적어 주세요'); return $('#qunit').focus(); }
        store.set('ai2.quizPref', { subject, unit, level });
        return newQuiz(t, subject, unit, level);
      }
    };
  }

  function quizPlay(set) {
    if (!validQuiz(set)) return frame('개념 퀴즈', 'ai-quiz', `<section class="card"><h3>문항 형식 확인 필요 · 채점 보류</h3>
      <p>일부 문항이나 답안 형식을 확인할 수 없어서 풀이와 채점을 보류했습니다. 기존 데이터는 그대로 보존했습니다.</p>
      <div class="ai2-bar"><button class="btn" data-go="ai-quiz">퀴즈 목록</button><button class="btn" data-go="lf-backup">백업 열기</button></div></section>`);
    const save = () => keep(QK, qRaw().map(s => (s?.id === set.id ? set : s)), 20);
    const picks = arr(set.picks), g = !!set.graded, N = set.questions.length, T = tally(set);
    const root = frame('개념 퀴즈', 'ai-quiz', `
      <section class="card ai2-quizhead">
        <div><b>${esc(set.subject)} · ${esc(set.unit)}</b><span class="muted">${lvName(set.level)} · ${N}문제</span></div>
        ${g ? `<strong class="ai2-score">${T.right}<small>/${T.n}</small></strong>` : `<span class="muted" id="qprog" aria-live="polite">${picks.filter(Boolean).length}/${N} 풀었습니다</span>`}
      </section>
      ${set.unchecked ? '<p class="warn" role="note"><b>확인 필요</b> 시간이 부족해 정답 검산을 마치지 못한 퀴즈입니다. 정답이나 해설이 이상하면 교과서로 확인해 주세요.</p>' : ''}
      ${set.questions.map((q, i) => { const bad = g && isBad(q.q); return `<section class="card ai2-q ${bad ? 'ai2-done' : g ? (picks[i] === q.answer ? 'right' : 'wrong') : ''}">
        <p class="ai2-qt"><span class="ai2-qn">${i + 1}</span><span>${rich(q.q)}</span></p>
        <div class="ai2-chs" role="group" aria-label="${i + 1}번 보기">${choiceBtns(i, q, picks[i], g)}</div>
        ${g ? `<div class="ai2-exp"><b>${picks[i] === q.answer ? '맞았습니다' : picks[i] ? `내 답 ${esc(picks[i])}번 · 정답 ${esc(q.answer)}번` : `안 풀었습니다 · 정답 ${esc(q.answer)}번`}</b><p>${rich(q.explain)}</p>
          <p class="ai2-badrow"><button class="link" data-bad="${i}">${bad ? '표시 취소' : '답이 이상함'}</button>${bad ? '<span class="muted">채점에서 뺐습니다. 이 기기에서는 다시 나오지 않습니다.</span>' : ''}</p></div>` : ''}
      </section>`; }).join('')}
      <div class="ai2-bar">${g ? `<button class="btn" data-go="ai-quiz">퀴즈 목록</button><button class="btn" data-to="wrong">틀린 문제 모음</button><button class="btn pri" id="qagain">같은 단원 새 문제</button>`
      : `<button class="btn" data-go="ai-quiz">나중에 풀기</button><button class="btn pri" id="qgrade">채점하기</button>`}</div>
      ${g ? limitNote() : ''}`);
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.to) return go('ai-quiz', t.dataset.to);
      if (t.dataset.n && !g) {
        const qi = +t.dataset.qi; picks[qi] = +t.dataset.n; set.picks = picks; save();
        $$(`[data-qi="${qi}"]`, root).forEach(b => { const on = +b.dataset.n === picks[qi]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
        const p = $('#qprog'); if (p) p.textContent = `${picks.filter(Boolean).length}/${N} 풀었습니다`;
        return;
      }
      if (t.id === 'qgrade') {
        const blank = set.questions.filter((_, i) => !picks[i]).length;
        if (blank && !(await ask(`아직 ${blank}문제를 안 풀었습니다. 그래도 채점하시겠습니까?`, '채점하기', '더 풀기'))) return;
        set.graded = true; set.score = set.questions.filter((q, i) => picks[i] === q.answer).length; save();
        const wrong = set.questions.map((q, i) => ({ q, i })).filter(x => picks[x.i] !== x.q.answer)
          .map(x => ({ id: uid(), at: Date.now(), subject: set.subject, unit: set.unit, q: x.q.q, choices: x.q.choices, answer: x.q.answer, explain: x.q.explain, mine: picks[x.i] || 0, done: false, ...(set.unchecked ? { unchecked: true } : {}) }));
        if (wrong.length) keep(QW, [...wrong, ...wrongRaw()], 200);
        toast(wrong.length ? `${set.score}/${N} · 틀린 ${wrong.length}문제는 틀린 문제 모음에 넣었습니다` : '전부 맞았습니다. 잘했습니다');
        return render('ai-quiz', set.id);
      }
      if (t.dataset.bad && g) { const q = set.questions[+t.dataset.bad].q; setBad(q, !isBad(q)); render('ai-quiz', set.id); return $(`[data-bad="${t.dataset.bad}"]`)?.focus({ preventScroll: true }); }
      if (t.id === 'qagain') return newQuiz(t, set.subject, set.unit, set.level);
    };
  }

  function quizWrongView() {
    const all = wrongOn(), showDone = !!store.get('ai2.quizShowDone', false), list = all.filter(w => showDone || !w.done);
    const root = frame('틀린 문제 다시 보기', 'ai-quiz', `
      <section class="card"><p class="muted ai2-mt0">퀴즈에서 틀린 문제입니다. 다시 풀고 확인한 뒤, 알게 되면 <b>정리했습니다</b>를 누릅니다.</p>
        <label class="ai2-check"><input type="checkbox" id="qwdone" ${showDone ? 'checked' : ''}> 정리한 문제도 보기</label></section>
      ${wrongRaw().length > qWrong().length ? '<p class="warn" role="note">문항 형식 확인이 필요한 기록은 풀이를 보류했습니다. 원본은 보존되어 있습니다.</p>' : ''}
      ${list.length ? list.map(w => `<section class="card ai2-q ${w.done ? 'ai2-done' : ''}" data-w="${esc(w.id)}">
        <p class="ai2-tag">${esc(w.subject)} · ${esc(w.unit)} · ${when(w.at)}${w.done ? ' · 정리함' : ''}</p>
        <p class="ai2-qt"><span>${rich(w.q)}</span></p>
        <div class="ai2-chs" role="group" aria-label="보기">${w.choices.map((c, ci) => `<button class="ai2-ch" data-try="${ci + 1}" aria-pressed="false"><i>${ci + 1}</i><span>${esc(c)}</span></button>`).join('')}</div>
        <div class="ai2-exp" hidden><b></b>${w.unchecked ? '<p class="warn">확인 필요: 정답 검산을 마치지 못한 문제입니다.</p>' : ''}<p>${rich(w.explain)}</p><p class="muted">처음 고른 답: ${w.mine ? `${esc(w.mine)}번` : '안 풀었음'}</p></div>
        <div class="ai2-bar sm"><button class="link danger" data-wdel="${esc(w.id)}">지우기</button><button class="link" data-wbad="${esc(w.id)}">답이 이상함</button><button class="btn" data-wdone="${esc(w.id)}">${w.done ? '다시 풀 목록에 넣기' : '정리했습니다'}</button></div>
      </section>`).join('')
      : `<section class="card"><p class="ai2-empty">${all.length ? '틀린 문제를 모두 정리했습니다. 잘했습니다.' : '아직 틀린 문제가 없습니다. 퀴즈를 풀면 틀린 문제가 여기에 모입니다.'}</p><div class="row center"><button class="btn pri" data-go="ai-quiz">퀴즈 풀러 가기</button></div></section>`}`);
    $('#qwdone').onchange = e => { store.set('ai2.quizShowDone', e.target.checked); render('ai-quiz', 'wrong'); };
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      const card = t.closest('[data-w]');
      if (t.dataset.try && card) {
        const w = all.find(x => x.id === card.dataset.w), n = +t.dataset.try; if (!w) return;
        $$('[data-try]', card).forEach(b => { const n2 = +b.dataset.try; b.classList.toggle('ok', n2 === w.answer); b.classList.toggle('bad', n2 === n && n !== w.answer); b.setAttribute('aria-pressed', String(n2 === n)); b.disabled = true; });
        const ex = $('.ai2-exp', card); ex.hidden = false; $('b', ex).textContent = n === w.answer ? '이번엔 맞았습니다' : `정답은 ${w.answer}번입니다`;
        return;
      }
      if (t.dataset.wdone) { store.set(QW, wrongRaw().map(w => (w?.id === t.dataset.wdone ? { ...w, done: !w.done } : w))); return render('ai-quiz', 'wrong'); }
      if (t.dataset.wbad) { const w = all.find(x => x.id === t.dataset.wbad); if (!w) return; setBad(w.q, true); toast('이 문제를 뺐습니다. 이 기기에서는 다시 나오지 않습니다.'); return render('ai-quiz', 'wrong'); }
      if (t.dataset.wdel) { if (!(await ask('이 문제를 지우시겠습니까?', '지우기', '취소'))) return; store.set(QW, wrongRaw().filter(w => w?.id !== t.dataset.wdel)); return render('ai-quiz', 'wrong'); }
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
        <div class="airow ai2-act">${aiBtn('vmake', '핵심 어휘 뽑기')}</div>
        ${limitNote()}
      </section>
      ${total ? `<section class="grid4 ai2-tiles"><div class="tile"><span>단어장</span><b>${lists.length}<small>개</small></b></div><div class="tile"><span>모은 단어</span><b>${total}</b></div><div class="tile"><span>외운 단어</span><b>${known}</b></div><div class="tile"><span>남은 단어</span><b>${total - known}</b></div></section>` : ''}
      <section class="card">
        <div class="ch"><h3>내 단어장</h3></div>
        ${lists.length ? `<ul class="ai2-list">${lists.map(l => { const k = l.words.filter(w => w.known).length; return `<li><button class="ai2-item" data-open="${esc(l.id)}"><b>${esc(l.topic)}</b><span>${when(l.at)} · ${k}/${l.words.length} 외움</span><span class="meter ai2-m"><i style="width:${Math.round((k / Math.max(1, l.words.length)) * 100)}%"></i></span></button><button class="link danger" data-del="${esc(l.id)}" aria-label="${esc(l.topic)} 단어장 지우기">지우기</button></li>`; }).join('')}</ul>`
        : '<p class="ai2-empty">아직 단어장이 없습니다. 오늘 푼 영어 지문을 붙여 넣으면 꼭 알아야 할 단어를 뽑아 드립니다.</p>'}
      </section>`);
    const ta = $('#vtext'); countBox(ta, $('#vlen'), 2000); ta.addEventListener('input', () => store.set('ai2.vocabDraft', ta.value));
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.open) return go('ai-vocab', t.dataset.open);
      if (t.dataset.del) { if (!(await ask('이 단어장을 지우시겠습니까?', '지우기', '취소'))) return; store.set(VK, vLists().filter(l => l.id !== t.dataset.del)); return render('ai-vocab'); }
      if (t.id === 'vmake') {
        const text = ta.value.trim(); if (text.length < 2) { toast('주제나 영어 지문을 적어 주세요'); return ta.focus(); }
        const j = await askAI('vocab', { text }, t);
        if (!j || !Array.isArray(j.words) || !j.words.length) return;
        const l = { id: uid(), at: Date.now(), topic: cut(text.replace(/\s+/g, ' '), 28), words: j.words.slice(0, 10).map(w => ({ ...w, known: false })) };
        keep(VK, [l, ...vLists()], 30); store.set('ai2.vocabDraft', '');
        if (document.body.dataset.view === 'ai-vocab') go('ai-vocab', l.id);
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
          <label class="ai2-check"><input type="checkbox" data-known="${w.i}" ${w.known ? 'checked' : ''}> 외웠습니다</label></div>
        ${hide ? `<button class="ai2-reveal" data-show="${w.i}" aria-expanded="false">뜻 보기</button><div class="ai2-wbody" hidden>` : '<div class="ai2-wbody">'}
          <p class="ai2-mean">${esc(w.meaning)}</p>
          <p class="ai2-ex" lang="en">${esc(w.example)}</p><p class="muted">${esc(w.exampleKo)}</p></div>
      </li>`).join('')}</ul>`
      : '<section class="card"><p class="ai2-empty">이 단어장의 단어를 모두 외웠습니다. 정말 잘했습니다.</p></section>'}
      <div class="ai2-bar"><button class="btn" data-go="ai-vocab">단어장 목록</button><button class="btn" id="vreset">처음부터 다시</button></div>`);
    const save = () => keep(VK, vLists().map(x => (x.id === l.id ? l : x)), 30);
    const meter = () => { const n = l.words.filter(w => w.known).length; $('#vk').textContent = `${n}/${l.words.length} 외움`; $('#vm i').style.width = Math.round((n / Math.max(1, l.words.length)) * 100) + '%'; };
    $('#vhide').onchange = e => { store.set('ai2.vocabHide', e.target.checked); render('ai-vocab', l.id); };
    $('#vonly').onchange = e => { store.set('ai2.vocabOnly', e.target.checked); render('ai-vocab', l.id); };
    $$('[data-known]', root).forEach(c => (c.onchange = () => {
      l.words[+c.dataset.known].known = c.checked; save(); meter(); c.closest('.ai2-word').classList.toggle('known', c.checked);
      if (l.words.every(w => w.known)) toast('이 단어장을 다 외웠습니다. 잘했습니다');
    }));
    root.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.show) { const b = t.nextElementSibling; b.hidden = !b.hidden; t.textContent = b.hidden ? '뜻 보기' : '뜻 가리기'; t.setAttribute('aria-expanded', String(!b.hidden)); return; }
      if (t.dataset.say) { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(l.words[+t.dataset.say].word); u.lang = 'en-US'; u.rate = 0.9; speechSynthesis.speak(u); } catch { toast('이 기기에서는 발음을 들을 수 없습니다'); } return; }
      if (t.id === 'vreset') { if (!(await ask('외운 표시를 모두 지우고 처음부터 다시 외우시겠습니까?', '다시 하기', '취소'))) return; l.words.forEach(w => (w.known = false)); save(); render('ai-vocab', l.id); }
    };
  }

  // ───────── 3. 시간 배분 코치 ─────────
  const PK = 'ai2.pace';
  function paceStats(subject) {
    const all = arr(recs()).filter(r => r && r.subject), R = all.filter(r => !subject || r.subject === subject), last = R.slice(-12), limits = {};
    try { Object.values(subjects() || {}).forEach(s => { if (s && s.name && s.min) limits[s.name] = +s.min; }); } catch {}
    const exams = last.map(r => ({ d: r.date, s: r.subject, sc:hasVerifiedScore(r)?`${r.score}/${r.max}`:SCORE_UNCONFIRMED, min: Math.round(num(r.used) / 60), lim: r.limit > 0 ? Math.round(r.limit / 60) : r.type === 'suneung' ? limits[r.subject] || null : null, w: arr(r.wrong).map(w => +(w && w.q)).filter(Boolean).slice(0, 30) }));
    const bins = {}, paceSum = {}, paceN = {}, maxQ = Math.max(10, ...last.flatMap(r => [num(r.total), ...arr(r.wrong).map(w => num(w && w.q))])); // 45문항 시험이면 마지막 구간은 41~45번
    last.forEach(r => {
      arr(r.wrong).forEach(w => { const q = +(w && w.q); if (!q) return; const b = Math.floor((q - 1) / 10) * 10; const k = `${b + 1}~${Math.min(b + 10, maxQ)}번`; bins[k] = (bins[k] || 0) + 1; });
      arr(r.pace).forEach(p => { if (!p || p.sec == null) return; const k = `${num(p.s)}~${num(p.e)}번`; paceSum[k] = (paceSum[k] || 0) + num(p.sec); paceN[k] = (paceN[k] || 0) + 1; });
    });
    const pace = Object.fromEntries(Object.keys(paceSum).map(k => [k, Math.round(paceSum[k] / paceN[k])]));
    const withLim = exams.filter(x => x.lim && x.min), useRate = withLim.length ? Math.round((withLim.reduce((a, x) => a + x.min / x.lim, 0) / withLim.length) * 100) : null;
    const binTop = Object.entries(bins).sort((a, b) => b[1] - a[1]), worstBin = binTop[1]?.[1] === binTop[0]?.[1] && binTop.length > 1 ? ['여러 구간'] : binTop[0], slowBin = Object.entries(pace).sort((a, b) => b[1] - a[1])[0];
    const timed = exams.filter(x => x.min), avgMin = timed.length ? Math.round(timed.reduce((a, x) => a + x.min, 0) / timed.length) : 0;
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
          ${st.useRate == null ? '' : `<div class="tile"><span>제한 시간 대비</span><b>${st.useRate}<small>%</small></b></div>`}
          <div class="tile txt"><span>많이 틀린 구간</span><b>${st.worstBin ? esc(st.worstBin[0]) : '-'}</b></div></div>
          ${Object.keys(st.bins).length ? `<h4 class="ai2-h">구간별 틀린 문항 수 (최근 ${st.n}번)</h4>${Object.entries(st.bins).sort((a, b) => parseInt(a[0]) - parseInt(b[0])).map(([k, v]) => `<div class="goalrow"><span>${esc(k)}</span><div class="meter"><i style="width:${Math.round((v / maxBin) * 100)}%"></i></div><b>${v}</b></div>`).join('')}` : '<p class="muted">최근 시험에서 틀린 문항이 없습니다.</p>'}
          ${st.slowBin ? `<p class="muted">시간이 가장 오래 걸린 구간은 <b>${esc(st.slowBin[0])}</b>(평균 ${fmt(st.slowBin[1])})입니다. 마킹한 때를 기준으로 어림한 값입니다.</p>` : ''}
          <div class="ai2-form"><label>다음에 볼 과목 ${subjSelect('pnext', sel || store.get('ai2.paceNext', ''), '정하지 않음')}</label></div>
          <div class="airow ai2-act">${aiBtn('pmake', '시간 전략 받기')}</div>${limitNote()}`
        : `<p class="ai2-empty">${sel ? '이 과목의 시험 기록이 없습니다.' : '아직 시험 기록이 없습니다. 모의고사를 한 번 보면 걸린 시간과 틀린 번호로 시간 전략을 짜 드립니다.'}</p><div class="row center"><button class="btn pri" data-go="setup">모의고사 보러 가기</button></div>`}
      </section>
      ${open ? `<section class="card"><div class="ch"><h3>실전쌤 시간 전략</h3><span class="muted">${when(open.at)} · ${esc(open.sub || '전체 과목')}</span></div><div class="aiout">${rich(open.text)}</div></section>` : ''}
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
        keep(PK, [h, ...arr(store.get(PK, []))], 20); if (document.body.dataset.view === 'ai-pacecoach') go('ai-pacecoach', h.id);
      }
    };
  }

}
