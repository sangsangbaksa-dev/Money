import { onNavigate } from '../core/router.js';
import { store } from '../core/store.js';
import { toast } from '../core/ui.js';
import { $, $$, esc, today } from '../core/util.js';
import { addRound, cardParts, cardSearchKey, makeQuiz, QUIZ_N, QUIZ_SEC, quizCard, quizLog, quizStillValid, repeatedIds } from '../domain/cardquiz.js';
import { accountGuard } from '../lib/account-task.js';
import { cardBottom } from './card-forms.js';

// ───────── 암기 카드: 개념 확인 (cards.js의 탭 하나) ─────────
// 카드 앞뒷면과 퀴즈의 문제·보기·결과에서 같은 방식으로 강조와 줄바꿈을 표시합니다.
export function cardFace(value) {
  return cardParts(value).map(({ text, bold }) => {
    const body = esc(text).replace(/\r\n?|\n/g, '<br>');
    return bold ? `<b>${body}</b>` : body;
  }).join('');
}

// box = { cards: 고른 덱, all: 전체 카드, load, save, redraw, add, lostOwner }. 카드 읽기·저장은 cards.js가 넘겨줘요
let z = null, box = null, clock = 0, hop = 0, drawn = -Infinity;
// 화면이 바뀐 직후의 누름은 두 번 누른 것으로 보고 넘겨요. 키보드(detail 0)는 그대로 받아요
const tap = f => e => { if (!e.detail || performance.now() - drawn >= 400) f(); };
const MIN = 4, log = () => quizLog(store.get('cardQuiz', null));
const stop = () => { clearInterval(clock); clearTimeout(hop); clock = hop = 0; };
const resetRound = () => { stop(); z = null; };
export const endQuiz = () => { resetRound(); box = null; };
// 같은 계정에서 동기화로 화면만 다시 그릴 때는 문제와 남은 시간을 유지합니다.
onNavigate(view => { if (view !== 'cards') endQuiz(); });

// 계정 이벤트 처리는 cards.js에서 하고, 예약된 채점 직전에도 소유자를 확인합니다.
function currentQuiz() {
  if (!box) return false;
  if (box.current()) return true;
  box.lostOwner();
  return false;
}

const mistakes = () => z.list.filter((_, i) => !z.log[i]);
const sameCard = (q, c, dir) => q.id === c.id && c[dir] === q.opts[q.ans] && c[dir === 'front' ? 'back' : 'front'] === q.ask;
const goalText = () => `오늘 복습 ${log().days[today()] || 0}회`;
const chips = (k, now, list) => list.map(([v, l]) => `<button type="button" class="chipb ${v === now ? 'on' : ''}" aria-pressed="${v === now}" data-fq="${k}" data-v="${v}">${l}</button>`).join('');

function quizCount(cards, dir, t) {
  if (!cards.length || box.all.length < MIN) return 0;
  return makeQuiz(cards, { dir, t, pool: box.all }).length;
}
function blockedQuizHelp(dir, t) {
  const { cards, all } = box, other = dir === 'back' ? 'front' : 'back';
  const min = `퀴즈는 ${MIN}문제부터 시작합니다.`;
  if (!all.length) return `서로 다른 질문과 답을 카드 ${MIN}장에 한 쌍씩 적으면 시작할 수 있습니다.`;

  // 막힌 경우에만 반대 방향과 전체 카드를 확인합니다. 질문이나 보기가 부족하면 추첨을 생략합니다.
  const blocked = repeatedIds(all);
  const valid = rows => rows.filter(c => !blocked.has(c.id))
    .map(c => ({ front: cardSearchKey(c.front), back: cardSearchKey(c.back) })).filter(c => c.front && c.back);
  const here = valid(cards), pool = cards.length === all.length ? here : valid(all);
  const count = (rows, key) => new Set(rows.map(c => c[key])).size;
  const questions = count(here, other), answers = count(pool, dir);
  const allQuestions = here === pool ? questions : count(pool, other);
  if (answers >= MIN && allQuestions >= MIN) {
    if (here.length >= MIN && (here === pool || count(here, dir) >= MIN)) {
      const n = quizCount(cards, other, t);
      if (n >= MIN) return `${min} ‘${other === 'front' ? '단어 고르기' : '뜻 고르기'}’로 바꾸면 ${n}문제를 풀 수 있습니다.`;
    }
    if (allQuestions > questions) {
      const n = quizCount(all, dir, t);
      if (n >= MIN) return `${cards.length ? min : '이 덱은 비어 있습니다.'} ‘전체’를 고르면 ${n}문제를 풀 수 있습니다.`;
    }
  }

  if (!cards.length) return `이 덱은 비어 있습니다. 질문과 답이 겹치지 않는 카드를 ${MIN}장 이상 추가해 주세요.`;
  const held = cards.filter(c => blocked.has(c.id)).length;
  if (held) return `카드 번호가 중복된 ${held}장은 출제에서 제외했습니다.`;
  if (here.length < cards.length) return '앞면이나 뒷면이 빈 카드는 제외됩니다. 카드 관리에서 내용을 채워 주세요.';
  if (cards.length < MIN && questions === cards.length) {
    const more = answers === cards.length && cards.length === all.length ? ` ${MIN - cards.length}장 더` : '';
    return `${min} 질문과 답이 겹치지 않는 카드를${more} 추가해 주세요.`;
  }
  if (questions < MIN) {
    const side = other === 'front' ? '앞면' : '뒷면';
    return `${side}이 같은 카드는 한 문제로 셉니다. 서로 다른 ${side}이 ${MIN}개 이상 필요합니다.`;
  }
  if (answers < MIN) {
    const side = dir === 'back' ? '뜻' : '단어';
    return `전체 카드에서 보기에 쓸 수 있는 ${side}${dir === 'back' ? '이' : '가'} ${answers}개입니다. 서로 다른 ${side} ${MIN}개가 필요합니다.`;
  }
  return `정답이 여러 개라 오답 보기 3개를 만들 수 없는 질문이 있습니다. 출제 가능한 질문이 ${MIN}개 이상 필요합니다.`;
}
function startHTML() {
  const v = log(), t = today(), n = quizCount(box.cards, v.dir, t);
  const help = n >= MIN ? `한 번에 최대 ${QUIZ_N}문제를 풉니다. 틀린 카드는 오늘 복습에 남습니다.` : blockedQuizHelp(v.dir, t);
  return `<div class="card fqstart"><div class="ch"><h3 tabindex="-1">개념 확인</h3><span class="muted">${goalText()}</span></div>
    <p class="muted">${help}</p>
    <div class="fqset"><b>문제</b><div class="chips">${chips('dir', v.dir, [['back', '뜻 고르기'], ['front', '단어 고르기']])}</div></div>
    <div class="fqset"><b>제한 시간</b><div class="chips">${chips('sec', v.sec, [[0, '없음'], [QUIZ_SEC, `문제당 ${QUIZ_SEC}초`]])}</div></div>
    ${n >= MIN ? `<button class="btn pri big" id="fqgo">${n}문제 시작</button>` : `<p class="muted">출제 가능한 문제 ${n}개</p><button class="btn big" id="fqadd">카드 추가</button>`}</div>`;
}
function resultHTML(q, p) {
  if (p === q.ans) return '<b class="ok">정답입니다.</b>';
  return `<b class="no">${p < 0 ? '시간이 지났습니다.' : '오답입니다.'}</b><span class="muted">정답은 ${q.ans + 1}번입니다.</span>`;
}
function playHTML() {
  const q = z.list[z.i], p = z.pick, open = p == null;
  const cls = i => (open ? '' : i === q.ans ? 'fqok' : i === p ? 'fqno' : 'fqoff');
  return `<div class="card fccard">
    <div class="ch"><span class="muted">${z.retry ? '오답 ' : ''}${z.i + 1} / ${z.list.length} · 맞힘 ${z.log.filter(Boolean).length}</span>${z.log.length < z.list.length ? '<button class="link" id="fqstop">그만하기</button>' : ''}</div>
    <div class="meter"><i style="width:${Math.round((z.log.length / z.list.length) * 100)}%"></i></div>
    <div class="fcface fqask" tabindex="-1"><span class="fcq">${cardFace(q.ask)}</span>${z.sec && open ? `<span class="muted" id="fqleft">${Math.ceil(remaining() / 1000)}초</span>` : ''}</div>
    <div class="fqopts">${q.opts.map((o, i) => `<button class="btn ${cls(i)}" data-pick="${i}" ${open ? '' : 'disabled'}><i>${i + 1}</i><span>${cardFace(o)}</span></button>`).join('')}</div>
    <div class="fqfoot"><div class="fqres" id="fqresult" role="status">${open ? '' : resultHTML(q, p)}</div>
    ${open ? '' : `<button class="btn pri big" id="fqnext" aria-describedby="fqresult">${z.i + 1 < z.list.length ? '다음 문제' : '결과 보기'}</button>`}</div>
  </div>`;
}
function missedCard(q, i) {
  const id = `fqmiss${i}`;
  let picked = '<small class="fqtimeout">시간 초과</small>';
  if (q.chosen >= 0) {
    const text = q.opts[q.chosen], answer = `<p>${cardFace(text)}</p>`;
    picked = text.length > 60 || /[\r\n]/.test(text)
      ? `<details><summary aria-describedby="${id}">고른 답</summary>${answer}</details>`
      : `<small>고른 답</small>${answer}`;
  }
  return `<li><div><b id="${id}">${cardFace(q.ask)}</b>
    <small class="fqright">정답</small><span>${cardFace(q.opts[q.ans])}</span>${picked}</div></li>`;
}
function endHTML() {
  const no = mistakes();
  return `<div class="card fqend"><h3 tabindex="-1">${z.log.length}문제 중 ${z.log.length - no.length}문제 정답</h3>
    <p class="muted">${z.retry ? '오답 연습 · ' : ''}${goalText()}</p>
    ${no.length ? `<button class="btn pri big" id="fqretry" aria-describedby="fqnote">오답 다시 풀기</button>
      <p class="muted" id="fqnote">오답 연습은 복습 일정과 횟수에 반영되지 않습니다.</p>
      <section><h3>틀린 카드 ${no.length}장</h3><ul class="fclist">${no.map(missedCard).join('')}</ul></section>` : ''}
    <div class="row"><button class="btn" id="fqset">처음으로</button><button class="btn${no.length ? '' : ' pri'}" id="fqgo">새 퀴즈</button></div></div>`;
}
const html = () => (!z ? startHTML() : z.end ? endHTML() : playHTML());
// 같은 퀴즈를 동기화로 다시 그릴 때 초점과 읽던 위치를 유지합니다.
function keepQuizPlace() {
  if (!z || (z.end && !$('#fq .fqend'))) return;
  const round = z, { i, pick, end } = z, y = scrollY;
  const controls = '#fq :is(button, summary, [tabindex="-1"])';
  const open = $$('#fq .fqend details').map(el => el.open), focus = $$(controls).indexOf(document.activeElement);
  if (!y && focus < 0 && !open.some(Boolean)) return;
  queueMicrotask(() => {
    if (round !== z || i !== z.i || pick !== z.pick || end !== z.end || !currentQuiz()) return;
    $$('#fq .fqend details').forEach((el, i) => { el.open = open[i]; });
    if (focus >= 0) $$(controls)[focus]?.focus({ preventScroll: true });
    window.scrollTo({ top: y, behavior: 'instant' });
  });
}
export function quizTab(b) {
  if (box && !box.current()) endQuiz();
  else keepQuizPlace();
  box = { ...b, current: accountGuard() };
  return `<div id="fq">${html()}</div>`;
}

function paint(focus, protect = true) {
  const el = $('#fq'); if (!el) return stop();
  el.innerHTML = html(); bindQuiz(); drawn = protect ? performance.now() : -Infinity;
  if (focus) $(focus)?.focus({ preventScroll: true });
}
function begin(retry = false) {
  stop();
  const { dir, sec } = retry ? z : log(), pool = box.load().cards;
  const deck = new Map(box.cards.map(c => [c.id, c.deck])), missed = retry && mistakes();
  // 한 장만 틀려도 나머지 보기는 전체 카드에서 고릅니다. 그사이 바뀐 카드는 제외합니다.
  const cards = pool.filter(c => deck.get(c.id) === c.deck && (!retry || missed.some(q => sameCard(q, c, dir))));
  const list = makeQuiz(cards, { dir, t: today(), pool });
  if (list.length < (retry ? 1 : MIN)) {
    resetRound(); box.redraw(); return toast('카드가 변경되어 문제를 만들 수 없습니다.');
  }
  if (retry && list.length < missed.length) toast('변경된 카드를 제외하고 다시 풉니다.');
  if (!retry) for (const q of list) q.before = JSON.stringify(cards.find(c => sameCard(q, c, dir)));
  z = { list, i: 0, pick: null, log: [], dir, sec, retry, end: false };
  showQuestion();
}
function showQuestion() {
  z.left = z.sec * 1000;
  z.since = document.hidden ? null : performance.now();
  paint('#fq .fqask');
  const el = $('#fq'), rect = el?.getBoundingClientRect();
  if (rect && (rect.top < 0 || rect.bottom > innerHeight - 80)) el.scrollIntoView({ block: 'start' });
  if (z.sec) clock = setInterval(tick, 200);
}
// 화면이 보인 시간만 셉니다. 남은 시간은 표시 시점과 답을 고른 시점에 각각 확인합니다.
function remaining() {
  return Math.max(0, z.left - (z.since === null ? 0 : performance.now() - z.since));
}
function tick() {
  if (!z?.sec || z.end || z.pick != null) return;
  const left = remaining();
  if (!left) return pick(-1);
  const el = $('#fqleft'); if (el) el.textContent = `${Math.ceil(left / 1000)}초`;
}
document.addEventListener('visibilitychange', () => {
  if (!z?.sec || z.end || z.pick != null || !currentQuiz()) return;
  z.left = remaining();
  z.since = document.hidden ? null : performance.now();
  tick();
});
function showResult(nextButton, resize = false) {
  if (!nextButton.isConnected || !currentQuiz()) return;
  const foot = nextButton.closest('.fqfoot'), q = z.list[z.i];
  const limit = cardBottom();
  const shift = r => Math.min(r.top - 10, Math.max(0, r.bottom - limit));
  let area = foot.getBoundingClientRect(), delta = shift(area);
  if (z.pick !== q.ans && !foot.classList.contains('hasanswer')) {
    // 정답과 다음 버튼이 함께 들어가면 보기까지 올려 줍니다. 안 들어가면 채점 안내에 답을 붙입니다.
    const answer = foot.parentElement.querySelector('.fqok span'), top = answer.getBoundingClientRect().top;
    if (q.answerWidth || (top < delta && area.bottom - top > limit - 10)) {
      const copy = answer.cloneNode(true);
      copy.id = 'fqanswer'; copy.setAttribute('aria-hidden', 'true'); // 원래 보기에서 한 번만 읽습니다.
      foot.querySelector('.muted').textContent = `정답 ${q.ans + 1}번`;
      nextButton.before(copy);
      foot.classList.add('hasanswer');
      area = foot.getBoundingClientRect(); delta = shift(area);
    } else if (top < delta) delta = top - 10;
  }
  // 같은 문제를 다시 그려도 답을 접지 않습니다. 회전으로 폭이 바뀌면 첫 줄부터 보입니다.
  const shown = foot.classList.contains('hasanswer'), sameWidth = q.answerWidth === innerWidth;
  if (shown) q.answerWidth = innerWidth;
  const long = shown && area.height > limit - 10;
  foot.classList.toggle('islong', long);
  if (long) foot.style.setProperty('--fq-bottom', `${innerHeight - limit}px`);
  else foot.style.removeProperty('--fq-bottom');
  if (!resize && document.activeElement !== nextButton) nextButton.focus({ preventScroll: true });
  else if (long && sameWidth && area.top < 10) return; // 모바일 주소창이 나타나도 읽던 줄을 유지합니다.
  if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' });
}
for (const event of ['resize', 'online', 'offline']) window.addEventListener(event, () => {
  const nextButton = $('#fqnext');
  if (nextButton) requestAnimationFrame(() => showResult(nextButton, true));
});
function pick(i) {
  if (!z || z.end || z.pick != null || !currentQuiz()) return;
  if (z.sec && !remaining()) i = -1;
  stop(); const q = z.list[z.i], ok = i === q.ans;
  // 오답 연습도 정답이 하나인지 다시 확인합니다. 복습 간격을 쓸 때는 채점 이력까지 비교합니다.
  const d = box.load(), k = d.cards.findIndex(c => c.id === q.id);
  if (!quizStillValid(q, z.dir, d.cards) || (!z.retry && JSON.stringify(d.cards[k]) !== q.before)) {
    resetRound(); box.redraw(); return toast('카드가 변경되어 퀴즈를 중단했습니다.');
  }
  if (!z.retry) {
    const day = today(), graded = quizCard(d.cards[k], ok, day);
    if (graded !== d.cards[k]) { d.cards[k] = graded; box.save(d); }
    if (z.i + 1 === z.list.length) store.set('cardQuiz', addRound(store.get('cardQuiz', null), day));
  }
  if (!ok) q.chosen = i; // 이 문제의 보기 순서에서만 의미가 있어 이번 퀴즈에만 남깁니다.
  z.pick = i; z.log.push(ok);
  paint();
  if (ok) hop = setTimeout(next, 900); // 맞히면 알아서 넘어가고, 틀리면 답을 볼 때까지 기다려요
}
function next() {
  if (!z || z.pick == null || !currentQuiz()) return;
  stop();
  if (z.i + 1 >= z.list.length) {
    z.end = true; drawn = performance.now(); box.redraw();
    return $('#fq .fqend h3')?.focus();
  }
  z.i++; z.pick = null; showQuestion();
}
export function bindQuiz() {
  // 같은 계정의 동기화로 화면이 다시 그려질 때도 라우터의 스크롤 초기화 뒤에 결과를 보여 줍니다.
  const nextButton = $('#fqnext');
  if (nextButton) queueMicrotask(() => showResult(nextButton));
  // 제한 시간이나 자동 이동이 새 덱 대화상자 뒤에서 진행되지 않도록 합니다.
  const newDeck = $('#fcnew');
  if (newDeck) newDeck.disabled = !!z && !z.end;
  const on = (s, f) => {
    const el = typeof s === 'string' ? $(s) : s;
    if (el) el.onclick = e => { if (el.isConnected && currentQuiz()) f(e); };
  };
  $$('[data-fq]').forEach(b => on(b, () => {
    const k = b.dataset.fq, v = b.dataset.v;
    store.set('cardQuiz', { ...log(), [k]: k === 'sec' ? +v : v });
    // 방향이나 시간을 바꾼 직후에는 기다리지 않고 시작할 수 있습니다.
    paint(`[data-fq="${k}"][data-v="${v}"]`, false);
  }));
  $$('[data-pick]').forEach(b => on(b, tap(() => pick(+b.dataset.pick))));
  on('#fqgo', tap(begin)); on('#fqretry', tap(() => begin(true)));
  on('#fqnext', tap(next)); on('#fqadd', () => box.add());
  on('#fqset', () => { resetRound(); paint('.fqstart h3'); });
  on('#fqstop', () => {
    const n = z.log.length, correct = z.log.filter(Boolean).length;
    resetRound(); box.redraw(); $('.fqstart h3')?.focus();
    if (n) toast(`${n}문제 중 ${correct}문제를 맞혔습니다. 오늘 복습 횟수는 그대로입니다.`);
  });
}
document.addEventListener('keydown', e => {
  // Enter를 누른 채 답을 고르면 초점이 옮겨진 ‘다음 문제’도 연달아 눌릴 수 있습니다.
  if (e.repeat && e.key === 'Enter' && e.target.closest?.('#fq button, #fq summary')) return e.preventDefault();
  if (!z || z.end || z.pick != null || document.body.dataset.view !== 'cards' || !$('#fq') || $('.dlg') || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input,select,textarea,[contenteditable]')) return;
  if (/^[1-4]$/.test(e.key)) { e.preventDefault(); if (!e.repeat) pick(+e.key - 1); }
});
