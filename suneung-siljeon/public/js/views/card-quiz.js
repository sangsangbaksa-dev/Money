import { onNavigate } from '../core/router.js';
import { store } from '../core/store.js';
import { toast } from '../core/ui.js';
import { $, $$, esc, rich, today } from '../core/util.js';
import { addRound, makeQuiz, QUIZ_N, QUIZ_SEC, quizCard, quizLog } from '../domain/cardquiz.js';
import { accountGuard } from '../lib/account-task.js';

// ───────── 암기 카드: 개념 확인 (cards.js의 탭 하나) ─────────
// box = { cards: 고른 덱, all: 전체 카드, load, save, redraw, add }. 카드 읽기·저장은 cards.js가 넘겨줘요
let z = null, box = null, clock = 0, hop = 0, drawn = -Infinity;
// 화면이 바뀐 직후의 누름은 두 번 누른 것으로 보고 넘겨요. 키보드(detail 0)는 그대로 받아요
const tap = f => e => { if (!e.detail || performance.now() - drawn >= 400) f(); };
const MIN = 4, log = () => quizLog(store.get('cardQuiz', null));
const stop = () => { clearInterval(clock); clearTimeout(hop); clock = hop = 0; };
const resetRound = () => { stop(); z = null; };
export const endQuiz = () => { resetRound(); box = null; };
onNavigate(endQuiz); // 다른 화면으로 가면 시계를 멈추고 그 판은 끝. 이미 푼 문제는 저장돼 있어요

// 화면을 다시 그리기 전에 계정이 바뀌어도 이전 문제와 예약된 채점은 남기지 않습니다.
function currentQuiz() {
  if (!box) return false;
  if (box.current()) return true;
  endQuiz();
  const el = $('#fq');
  if (el) el.innerHTML = '<p class="muted" role="status">계정이 변경되었습니다. 암기 카드를 다시 열어 주세요.</p>';
  return false;
}
for (const name of ['md-user', 'md-wipe']) addEventListener(name, currentQuiz);
addEventListener('storage', e => { if (e.key === 'md.owner' || e.key === null) currentQuiz(); });

const mistakes = () => z.list.filter((_, i) => !z.log[i]);
const sameCard = (q, c, dir) => q.id === c.id && c[dir] === q.opts[q.ans] && c[dir === 'front' ? 'back' : 'front'] === q.ask;
const goalText = () => `오늘 복습 ${log().days[today()] || 0}회`;
const chips = (k, now, list) => list.map(([v, l]) => `<button type="button" class="chipb ${v === now ? 'on' : ''}" aria-pressed="${v === now}" data-fq="${k}" data-v="${v}">${l}</button>`).join('');

function startHTML() {
  const v = log(), n = makeQuiz(box.cards, { dir: v.dir, t: today(), pool: box.all }).length;
  return `<div class="card fqstart"><div class="ch"><h3>개념 확인</h3><span class="muted">${goalText()}</span></div>
    <p class="muted">한 번에 최대 ${QUIZ_N}문제를 풉니다. 틀린 카드는 오늘 복습에 남습니다.</p>
    <div class="fqset"><b>문제</b><div class="chips">${chips('dir', v.dir, [['back', '뜻 고르기'], ['front', '단어 고르기']])}</div></div>
    <div class="fqset"><b>제한 시간</b><div class="chips">${chips('sec', v.sec, [[0, '없음'], [QUIZ_SEC, `문제당 ${QUIZ_SEC}초`]])}</div></div>
    ${n >= MIN ? `<button class="btn pri big" id="fqgo">${n}문제 시작</button>` : `<p class="muted">답이 서로 다른 카드가 ${MIN}장 이상 있어야 시작할 수 있습니다.</p><button class="btn big" id="fqadd">카드 추가</button>`}</div>`;
}
function resultHTML(q, p) {
  if (p === q.ans) return '<b class="ok">정답입니다.</b>';
  return `<b class="no">${p < 0 ? '시간이 지났습니다.' : '오답입니다.'}</b><span class="muted">정답은 ${q.ans + 1}번입니다.</span>`;
}
function playHTML() {
  const q = z.list[z.i], p = z.pick, open = p == null;
  const cls = i => (open ? '' : i === q.ans ? 'fqok' : i === p ? 'fqno' : 'fqoff');
  return `<div class="card fccard">
    <div class="ch"><span class="muted">${z.retry ? '오답 ' : ''}${z.i + 1} / ${z.list.length} · 맞힘 ${z.log.filter(Boolean).length}</span><button class="link" id="fqstop">그만하기</button></div>
    <div class="meter"><i style="width:${Math.round((z.log.length / z.list.length) * 100)}%"></i></div>
    <div class="fcface fqask" tabindex="-1"><span class="fcq">${rich(q.ask)}</span>${z.sec && open ? `<span class="muted" id="fqleft">${z.sec}초</span>` : ''}</div>
    <div class="fqopts">${q.opts.map((o, i) => `<button class="btn ${cls(i)}" data-pick="${i}" ${open ? '' : 'disabled'}><i>${i + 1}</i><span>${rich(o)}</span></button>`).join('')}</div>
    <div class="fqfoot"><div class="fqres" role="status">${open ? '' : resultHTML(q, p)}</div>
    ${open ? '' : `<button class="btn pri big" id="fqnext">${z.i + 1 < z.list.length ? '다음 문제' : '결과 보기'}</button>`}</div>
  </div>`;
}
function endHTML() {
  const no = mistakes();
  return `<div class="card fqend"><h3 tabindex="-1">${z.log.length}문제 중 ${z.log.length - no.length}문제 정답</h3>
    <p class="muted">${z.retry ? '오답 연습 · ' : ''}${goalText()}</p>
    ${no.length ? `<button class="btn pri big" id="fqretry" aria-describedby="fqnote">오답 다시 풀기</button>
      <p class="muted" id="fqnote">오답 연습은 복습 일정과 횟수에 반영되지 않습니다.</p>
      <section><h3>틀린 카드 ${no.length}장</h3><ul class="fclist">${no.map(q => `<li><div><b>${esc(q.ask)}</b><span>${esc(q.opts[q.ans])}</span></div></li>`).join('')}</ul></section>` : ''}
    <div class="row"><button class="btn" id="fqset">처음으로</button><button class="btn${no.length ? '' : ' pri'}" id="fqgo">새 퀴즈</button></div></div>`;
}
const html = () => (!z ? startHTML() : z.end ? endHTML() : playHTML());
export function quizTab(b) {
  if (box && !box.current()) endQuiz();
  box = { ...b, current: accountGuard() };
  return `<div id="fq">${html()}</div>`;
}

function paint(focus) {
  const el = $('#fq'); if (!el) return stop();
  el.innerHTML = html(); bindQuiz(); drawn = performance.now();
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
  paint('#fq .fqask');
  const el = $('#fq'), rect = el?.getBoundingClientRect();
  if (rect && (rect.top < 0 || rect.bottom > innerHeight - 80)) el.scrollIntoView({ block: 'start' });
  run();
}
// 제한 시간: 화면을 가렸다 돌아오면 그동안은 빼고 세요
function run() {
  stop(); if (!z?.sec) return;
  let left = z.sec * 1000, last = Date.now();
  clock = setInterval(() => {
    const now = Date.now(), d = now - last; last = now;
    if (!document.hidden && d < 1500) left -= d;
    if (left <= 0) return pick(-1);
    const el = $('#fqleft'); if (el) el.textContent = `${Math.ceil(left / 1000)}초`;
  }, 200);
}
function pick(i) {
  if (!z || z.end || z.pick != null || !currentQuiz()) return;
  stop(); const q = z.list[z.i], ok = i === q.ans;
  if (!z.retry) {
    // 다른 탭에서 채점하거나 고친 카드를 이전 문제의 답으로 덮어쓰지 않습니다.
    const d = box.load(), k = d.cards.findIndex(c => c.id === q.id);
    if (k < 0 || JSON.stringify(d.cards[k]) !== q.before || d.cards.some((c, j) => j !== k && c.id === q.id)) {
      resetRound(); box.redraw(); return toast('카드가 변경되어 퀴즈를 중단했습니다.');
    }
    d.cards[k] = quizCard(d.cards[k], ok, today()); box.save(d);
    if (z.i + 1 === z.list.length) store.set('cardQuiz', addRound(store.get('cardQuiz', null), today()));
  }
  z.pick = i; z.log.push(ok);
  paint('#fqnext');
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
  const on = (s, f) => {
    const el = typeof s === 'string' ? $(s) : s;
    if (el) el.onclick = e => { if (el.isConnected && currentQuiz()) f(e); };
  };
  $$('[data-fq]').forEach(b => on(b, () => {
    const k = b.dataset.fq, v = b.dataset.v;
    store.set('cardQuiz', { ...log(), [k]: k === 'sec' ? +v : v }); paint(`[data-fq="${k}"][data-v="${v}"]`);
  }));
  $$('[data-pick]').forEach(b => on(b, tap(() => pick(+b.dataset.pick))));
  on('#fqgo', tap(begin)); on('#fqretry', tap(() => begin(true)));
  on('#fqnext', tap(next)); on('#fqadd', () => box.add());
  on('#fqset', () => { resetRound(); paint(); });
  on('#fqstop', () => { const n = z.retry ? 0 : z.log.length; resetRound(); box.redraw(); if (n) toast(`푼 ${n}문제까지 복습 날짜에 반영했습니다.`); });
}
document.addEventListener('keydown', e => {
  if (!z || z.end || z.pick != null || document.body.dataset.view !== 'cards' || !$('#fq') || $('.dlg') || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input,select,textarea')) return;
  if (/^[1-4]$/.test(e.key)) { e.preventDefault(); if (!e.repeat) pick(+e.key - 1); }
});
