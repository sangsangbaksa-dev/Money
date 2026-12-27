import { onNavigate } from '../core/router.js';
import { store } from '../core/store.js';
import { ask, closeDlg, pageTitle, toast } from '../core/ui.js';
import { $, $$, app, dayDiff, dayText, esc, today } from '../core/util.js';
import { accountGuard, accountOwnerTag } from '../lib/account-task.js';
import { required, userId } from '../lib/account.js';
import { NEW_LIMITS, newLimit, newRows, quizLog, spaceCard, studyOrder, todayCards } from '../domain/cardquiz.js';
import { deckChange, namedDecks } from '../domain/carddecks.js';
import { isObj } from '../domain/model.js';
import { aiBtn, aiLeft, askAI } from '../services/ai.js';
import { bindCardChoices, bindDeckName, cardLibrary, deckBar, editingChanged, focusCardFace, normalizeCards, oldWords, pendingCardEdits, planBulk, rememberDrafts, resumeCardDraft, showBulkResult, unchanged, updatedCard } from './card-library.js';
import { cardEditSource } from '../domain/cardedit.js';
import { cardFormError, readCardForm } from './card-forms.js';
import { bindQuiz, cardFace, endQuiz, quizTab } from './card-quiz.js';
import { STUDY_SUBS } from './study.js';

// ───────── 암기 카드: 간격 반복 ─────────
export const FC_MAX = 2000, FC_GR = ['다시', '어려움', '보통', '쉬움'];
export const fcData = () => normalizeCards(store.get('cards', null));
export const fcSave = d => store.set('cards', d);
export let fcN = 0;
export const fcId = () => Date.now().toString(36) + (fcN++).toString(36) + Math.random().toString(36).slice(2, 5);
// 오늘 볼 카드(due)와 하루 장수를 넘어 내일부터 나올 새 카드 수(wait). 공부 화면의 '오늘 N장'도 이 수예요
const fcCap = () => newLimit(store.get('cardNew', null));
const fcToday = (d, deck) => todayCards(deck ? d.cards.filter(c => c.deck === deck) : d.cards, today(), fcCap(), d.cards);
export const fcDue = (deck = '') => fcToday(fcData(), deck).due;
const fcWait = (deck = fc.deck) => { const { wait } = fcToday(fcData(), deck); return wait ? `새 카드 ${wait}장은 내일부터 ${wait > fcCap() ? `하루 ${fcCap()}장씩 ` : ''}나옵니다.` : ''; };
export const fcGrade = (c, g) => spaceCard(c, g, today()); // 0 다시 · 1 어려움 · 2 보통 · 3 쉬움
export function fcAdd(list, deck = '', d = fcData()) {
  const room = FC_MAX - d.cards.length;
  const add = list.map(x => ({ front: String(x.front || '').trim().slice(0, 200), back: String(x.back || '').trim().slice(0, 400) })).filter(x => x.front && x.back);
  if (add.length > room) toast(room > 0 ? `카드는 ${FC_MAX}장까지 저장할 수 있습니다. ${room}장만 추가했습니다.` : `카드는 ${FC_MAX}장까지 저장할 수 있습니다. 카드를 지운 뒤 다시 추가해 주세요.`);
  const ok = add.slice(0, Math.max(0, room));
  if (!ok.length) return 0;
  d.cards.push(...ok.map(x => ({ id: fcId(), deck, ...x, due: today(), ivl: 0, ease: 2.5, reps: 0, lapses: 0 })));
  fcSave(d); return ok.length;
}
export const fcIvl = n => (n ? `${n}일` : '오늘');
const blank = () => ({ deck: '', tab: 'study', q: null, day: '', i: 0, show: false, edit: null, drafts: {}, ai: null, find: '', page: 0, last: null });
export let fc = blank();
let sameOwner = accountGuard();

export function cardEntry() {
  const data = fcData(), count = data.cards.length, due = fcToday(data).due.length;
  const draft = sameOwner?.() && pendingCardEdits(fc);
  const hint = draft ? '작성하던 카드 이어 쓰기' : count ? `전체 ${count}장 · 오늘 복습 ${quizLog(store.get('cardQuiz', null)).days[today()] || 0}회` : '단어와 개념을 카드로 만들기';
  return `<b>암기 카드 · 오늘 ${due}장</b><span${draft ? ' id="fcresume"' : ''}>${hint}</span>`;
}

// 이전 계정의 화면과 입력을 비웁니다. 다른 탭의 로그인 처리가 끝나기 전에는 여기서 자료를 다시 읽지 않습니다.
function clearCards() {
  sameOwner = null; fc = blank(); endQuiz();
  $('#fcresume')?.remove();
  if (document.body.dataset.view !== 'cards') return;
  closeDlg();
  app.innerHTML = pageTitle('암기 카드') + `<section class="card empty" id="fc-account-changed">
    <p role="status">계정이 변경되었습니다. 암기 카드를 다시 열어 주세요.</p>
    <button class="btn" id="fc-reload">다시 열기</button></section>`;
  $('#fc-reload').onclick = () => location.reload();
}
function cardReady() {
  if (sameOwner?.()) return true;
  if (sameOwner) clearCards();
  return false;
}
for (const event of ['md-user', 'md-wipe']) addEventListener(event, clearCards);
addEventListener('storage', e => {
  if (e.key === null || (e.key === 'md.owner' && (!sameOwner?.() || e.newValue !== accountOwnerTag()))) clearCards();
});
for (const event of ['pageshow', 'focus']) addEventListener(event, cardReady);
document.addEventListener('visibilitychange', cardReady);
for (const event of ['click', 'submit', 'input', 'change', 'keydown']) document.addEventListener(event, e => {
  if (document.body.dataset.view === 'cards' && sameOwner && !cardReady()) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);

// 수기 초안은 이 탭의 메모리에만 남깁니다. 고치지 않은 편집창은 다음 방문에 다시 열지 않습니다.
onNavigate(next => {
  if (next !== 'cards' && document.body.dataset.view === 'cards' && cardReady()) rememberDrafts(fc, true);
});

export function openCards() {
  const owner = accountOwnerTag();
  if (required && owner && owner !== JSON.stringify(userId())) return clearCards();
  if (!cardReady()) sameOwner = accountGuard();
  fc.q = null; fc.show = false;
  const resume = !$('.fcdeck') && pendingCardEdits(fc);
  if (resume) fc.tab = 'manage';
  cards();
  if (resume) resumeCardDraft(fc, sameOwner);
}
function showFace() { cards(); focusCardFace(); }
export function cards() {
  if (!cardReady()) return;
  rememberDrafts(fc);
  const rawCards = store.get('cards', null), d = normalizeCards(rawCards), current = sameOwner;
  if (fc.deck && !d.decks.some(x => x.id === fc.deck)) { fc.deck = ''; fc.q = null; }
  const sameDeck = (x, id) => !id || unchanged(d.decks, x.decks, id);
  const active = (el, to) => {
    if (!el.isConnected) return false;
    if (!current()) clearCards();
    else if (to && !sameDeck(fcData(), to)) toast('덱이 변경되었습니다. 다른 덱을 선택해 주세요.');
    else return true;
    return false;
  };
  const deck = fc.deck, labels = namedDecks(d.decks), dn = (id, fallback = '기본') => labels.find(x => x.id === id)?.name || fallback;
  const inDeck = d.cards.filter(c => !deck || c.deck === deck), { due, wait, blocked } = fcToday(d, deck), now = new Set(due.map(c => c.id));
  const deckOpts = sel => `<option value="">기본</option>${labels.map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}`;
  let body = '', library;
  if (fc.tab === 'study') {
    if (!fc.q || fc.day !== today()) { fc.q = studyOrder(due).map(c => c.id); fc.day = today(); fc.i = 0; fc.show = false; fc.last = null; }
    // 다른 탭의 채점이나 덱 이동으로 오늘 순서에서 빠진 카드는 건너뜁니다. 앞서 채점한 순서는 되돌리기에 씁니다.
    const pending = fc.q.slice(fc.i).filter(id => now.has(id));
    if (fc.q[fc.i] !== pending[0]) fc.show = false;
    fc.q = fc.q.slice(0, fc.i).concat(pending);
    const cur = due.find(c => c.id === pending[0]);
    const undo = fc.last ? '<p class="muted center"><button class="link" id="fcundo">방금 채점한 카드로 돌아가기</button></p>' : '';
    if (!inDeck.length) body = `<div class="card empty"><p id="fcstatus" tabindex="-1">${deck ? '이 덱에 카드가 아직 없습니다.' : '암기 카드가 아직 없습니다.'}</p><div class="row center"><button class="btn" data-ft="manage">직접 만들기</button>${aiBtn('fcgoai', '실전쌤으로 만들기').replace('id="fcgoai"', 'data-ft="ai"')}</div></div>`;
    else if (!cur) {
      const next = !wait && !due.length && inDeck.filter(c => !blocked.has(c.id) && c.due > today()).map(c => c.due).sort()[0];
      const title = due.length ? `오늘 복습 ${due.length}장 남음` : fc.q.length ? `오늘 복습 완료 ${new Set(fc.q).size}장` : '오늘 복습할 카드 없음';
      body = `<div class="card empty fcdone"><h3 id="fcstatus" tabindex="-1">${title}</h3>
        ${next ? `<p class="muted">다음 복습은 ${dayText(next)} (${dayDiff(next)}일 뒤)</p>` : ''}
        ${due.length ? '<button class="btn pri" id="fcagain">남은 카드 다시 보기</button>' : ''}${undo}</div>`;
    } else body = `<div class="card fccard">
      <div class="ch"><span class="muted">${fc.i + 1} / ${fc.q.length}</span><span class="muted">${esc(dn(cur.deck))}${cur.lapses ? ` · 틀린 ${esc(cur.lapses)}번` : ''}</span></div>
      <div class="meter"><i style="width:${Math.round((fc.i / fc.q.length) * 100)}%"></i></div>
      <button class="fcface ${fc.show ? 'on' : ''}" id="fcflip" aria-live="polite" aria-expanded="${fc.show}"><span class="fcq">${cardFace(cur.front)}</span>${fc.show ? `<span class="fca">${cardFace(cur.back)}</span>` : '<span class="muted">답 보기<span class="fckey"> · Space</span></span>'}</button>
      ${fc.show ? `<div class="fcbtns">${FC_GR.map((l, g) => `<button class="btn ${g === 2 ? 'pri' : ''}" data-g="${g}">${l}<small>${fcIvl(fcGrade(cur, g).ivl)}</small></button>`).join('')}</div><p class="muted center fckey">키보드 1~4로도 선택할 수 있습니다.</p>` : undo}
    </div>`;
    const held = inDeck.filter(c => blocked.has(c.id)).length;
    if (held) body = `<p class="muted" role="status" id="fcblocked">카드 번호가 중복된 ${held}장은 복습에서 제외했습니다.</p>` + body;
    if (wait || inDeck.some(c => !blocked.has(c.id) && (c.first === today() || (!c.reps && !c.lapses)))) body += `<div class="fcquota"><label for="fcquota">하루에 새로 볼 카드</label><select id="fcquota">${NEW_LIMITS.map(n => `<option value="${n}" ${n === fcCap() ? 'selected' : ''}>${n ? `${n}장` : '제한 없음'}</option>`).join('')}</select>${wait ? `<p class="muted">${fcWait()}</p>` : ''}</div>`;
  } else if (fc.tab === 'quiz') body = quizTab({ cards: inDeck, all: d.cards, load: fcData, save: fcSave, redraw: cards, lostOwner: clearCards, add: () => { fc.tab = 'manage'; cards(); } });
  else if (fc.tab === 'manage') {
    library = cardLibrary({ fc, inDeck, dn, deckOpts, now, blocked });
    body = library.html;
  } else {
    const d0 = store.get('fcDraft', ''), draft = typeof d0 === 'string' ? d0 : '';
    body = `<section class="card">
      <div class="ch"><h3>실전쌤 카드 만들기</h3><span class="muted">오늘 실전쌤 ${aiLeft()}번 남음</span></div>
      <p class="muted">교과서 정리, 단어장, 필기를 붙여 넣으면 질문과 답 카드로 바꿉니다. 한 번에 15장까지 만들 수 있으며, 같은 글은 저장해 둔 결과를 다시 사용합니다.</p>
      <div class="row"><label>과목 <select id="fcsub">${STUDY_SUBS.map(s => `<option ${s === store.get('fcSub', '영어') ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label>넣을 덱 <select id="fcaideck">${deckOpts(deck)}</select></label></div>
      <textarea id="fctext" rows="7" maxlength="1500" placeholder="예: 영어 단어 목록, 한국사 연표, 생명과학 개념 정리">${esc(draft)}</textarea>
      <div class="airow"><span class="muted" id="fclen">${draft.length}/1500</span>${aiBtn('fcai', '카드 만들기')}</div>
      ${fc.ai ? `<div class="aiout fcprev"><div class="ch"><h3>미리 보기 ${fc.ai.length}장</h3><button class="link" id="fcall">모두 선택/해제</button></div>
        <ul class="fclist">${fc.ai.map((c, i) => `<li><label class="fcpick"><input type="checkbox" data-pk="${i}" checked><span><b>${esc(c.front)}</b><span>${esc(c.back)}</span></span></label></li>`).join('')}</ul>
        <div class="row"><button class="btn" id="fcdrop">버리기</button><button class="btn pri" id="fcput">고른 카드 추가</button></div></div>` : ''}
    </section>`;
  }
  app.innerHTML = pageTitle('암기 카드', `오늘 복습 ${due.length}장 · ${deck ? '총' : '전체'} ${inDeck.length}장`, `<button class="btn" data-go="study">공부로</button>`) + `
  ${deckBar(labels, deck)}
  <div class="seg"><button data-ft="study" class="${fc.tab === 'study' ? 'on' : ''}" aria-pressed="${fc.tab === 'study'}">오늘 복습</button><button data-ft="quiz" class="${fc.tab === 'quiz' ? 'on' : ''}" aria-pressed="${fc.tab === 'quiz'}">빠른 퀴즈</button><button data-ft="manage" class="${fc.tab === 'manage' ? 'on' : ''}" aria-pressed="${fc.tab === 'manage'}">카드 관리</button><button data-ft="ai" class="${fc.tab === 'ai' ? 'on' : ''}" aria-pressed="${fc.tab === 'ai'}">실전쌤</button></div>
  ${body}${oldWords(store.get('st.words', null))}`;
  const reset = () => { endQuiz(); fc.q = null; fc.page = 0; cards(); };
  bindCardChoices(fc, reset);
  for (const trigger of $$('#fcnew, #fcrename')) trigger.onclick = () => {
    const before = trigger.id === 'fcrename' ? d.decks.find(x => x.id === deck) : null;
    if (trigger.disabled || trigger.hidden || !active(trigger, before?.id)) return;
    const dl = document.createElement('div'); dl.className = 'dlg';
    dl.innerHTML = `<form class="dlgbox form" role="dialog" aria-modal="true" aria-labelledby="fcnewh"><h3 id="fcnewh">${before ? '덱 이름 변경' : '새 덱 만들기'}</h3><input name="n" placeholder="예: 영단어 Day 1" aria-label="덱 이름" aria-describedby="fcname-error"><p id="fcname-error" role="alert" hidden></p><div class="dlgact"><button type="button" class="btn" data-x>취소</button><button class="btn pri">${before ? '저장' : '만들기'}</button></div></form>`;
    if (before) dl.cancel = () => $('#fcrename')?.focus({ preventScroll: true });
    else dl.cancel = () => $('#fcnew')?.focus({ preventScroll: true });
    bindDeckName(dl, before, (input, initial) => {
      if (!active(trigger)) return dl.remove();
      if (before && input === initial) return;
      const result = deckChange(store.get('cards', null), input, before?.id ?? fcId(), before);
      if (result.error) return result.error;
      fcSave(result.data);
      if (before) {
        if (fc.edit && unchanged(fc.edit.decks, d.decks, deck)) fc.edit.decks = fc.edit.decks.map(x => x.id === deck ? result.deck : x);
        cards();
      } else { fc.deck = result.deck.id; reset(); }
    });
  };
  if (fc.tab === 'study') {
    $('#fcquota') && ($('#fcquota').onchange = () => { store.set('cardNew', newLimit(+$('#fcquota').value)); fc.q = null; cards(); $('#fcquota')?.focus({ preventScroll: true }); });
    $('#fcagain') && ($('#fcagain').onclick = () => { fc.q = null; showFace(); });
    // 잘못 누른 채점 되돌리기: 채점하기 전 카드로 돌려놓고 답을 띄워 다시 고르게 해요. 그사이 바뀐 카드는 건드리지 않아요
    $('#fcundo') && ($('#fcundo').onclick = () => {
      const l = fc.last, x = fcData(), k = x.cards.findIndex(c => c.id === l?.was.id); fc.last = null;
      if (!l || !l.current() || fc.day !== today() || k < 0 || fcToday(x, deck).blocked.has(l.was.id)
          || JSON.stringify(x.cards[k]) !== l.now) { showFace(); return toast('카드가 변경되어 되돌릴 수 없습니다.'); }
      x.cards[k] = l.was; fcSave(x);
      if (l.again && fc.q.at(-1) === l.was.id) fc.q.pop(); // '다시'를 눌러 맨 뒤에 붙인 것
      fc.i = l.i; if (fc.q[l.i] !== l.was.id) fc.q.splice(l.i, 0, l.was.id);
      fc.show = true; showFace();
    });
    const flip = $('#fcflip'), reviewed = due.find(c => c.id === fc.q[fc.i]), reviewDay = fc.day;
    // 답을 열 때도 채점할 때도 모든 덱에서 오늘 처음 본 카드 수와 지금 복습할 대상을 다시 확인합니다.
    const review = b => {
      if (!active(b)) return;
      const x = fcData(), k = x.cards.findIndex(c => c.id === reviewed?.id);
      if (!reviewed || k < 0 || reviewDay !== today() || fc.q?.[fc.i] !== reviewed.id || deck !== fc.deck
          || (deck && !x.decks.some(d => d.id === deck)) || !fcToday(x, deck).due.includes(x.cards[k])
          || JSON.stringify(x.cards[k]) !== JSON.stringify(reviewed)) {
        fc.show = false; showFace(); return toast('복습할 카드가 변경되었습니다. 다시 확인해 주세요.');
      }
      if (b === flip) { fc.show = !fc.show; showFace(); return; }
      if (!fc.show) return;
      const g = +b.dataset.g, was = x.cards[k]; x.cards[k] = fcGrade(was, g); fcSave(x);
      fc.last = { was, now: JSON.stringify(x.cards[k]), i: fc.i, again: g === 0, current };
      if (g === 0) fc.q.push(x.cards[k].id);
      fc.i++; fc.show = false; showFace();
      if (fc.i >= fc.q.length && !$('#fcagain')) toast('오늘 복습을 모두 마쳤습니다.');
    };
    if (flip) flip.onclick = () => review(flip);
    $$('[data-g]').forEach(b => b.onclick = () => review(b));
  } else if (fc.tab === 'quiz') bindQuiz();
  else if (fc.tab === 'manage') {
    const conflict = () => { if (!fc.edit) cards(); toast('카드나 덱이 변경되었습니다. 목록을 다시 확인해 주세요.'); };
    $('#fcadd').onsubmit = e => {
      e.preventDefault(); const el = e.target.elements; if (!active(e.target, el.deck.value)) return;
      const values = readCardForm(e.target); if (!values) return;
      if (!newRows([values], fcData().cards, values.deck).length) return toast('이 덱에 같은 카드가 이미 있습니다.');
      if (fcAdd([values], values.deck)) { toast(`카드를 추가했습니다. ${fcWait()}`.trim()); e.target.reset(); fc.q = null; cards(); $('#fcadd textarea')?.focus(); }
    };
    $('#fcbulk').onsubmit = e => {
      e.preventDefault();
      const el = e.target.elements, to = el.deck.value;
      if (!active(e.target, to)) return;
      const data = fcData(), { add, rest, report } = planBulk(el.t.value, data.cards, to, FC_MAX);
      if (add.length) {
        fcAdd(add, to, data);
        el.t.value = rest; fc.q = null; cards();
        report.push(fcWait(to));
      }
      showBulkResult(report);
    };
    const ul = library.bind();
    // 저장 후 검색 결과에서 빠졌거나 덱을 옮겼다면 찾기 칸으로 돌아갑니다.
    const finishEdit = () => {
      const id = fc.edit.id; fc.edit = null; cards();
      ($$('.fclist [data-ed]').find(b => b.dataset.ed === id) || $('#fcfind') || $('#fcadd [name=front]'))?.focus();
    };
    // 목록을 다시 그려도 버튼이 살아 있게 목록에 한 번만 걸어요
    ul.onclick = async e => {
      const b = e.target.closest('[data-ed],[data-cx],[data-del]'); if (!b) return;
      if (b.dataset.ed != null) {
        const id = b.dataset.ed;
        if (editingChanged(fc.edit) && (!(await ask('수정 중인 내용을 버리고 다른 카드를 고치시겠습니까?', '버리기', '계속 수정')) || !active(b))) return;
        const latest = store.get('cards', null), source = cardEditSource(rawCards, id);
        if (source !== cardEditSource(latest, id) || !unchanged(d.cards, normalizeCards(latest).cards, id, true)) return conflict();
        // 다른 카드를 추가하거나 지워도 비교 기준은 편집 시작 시점입니다.
        fc.edit = { id, cards: d.cards.filter(c => c.id === id), decks: d.decks, source };
        cards(); return $('.fcedit [name=front]')?.focus();
      }
      if (b.dataset.cx != null) return finishEdit();
      if (!(await ask('이 카드를 삭제하시겠습니까?', '지우기')) || !active(b)) return;
      const x = fcData(); if (!unchanged(d.cards, x.cards, b.dataset.del)) return conflict();
      x.cards = x.cards.filter(c => c.id !== b.dataset.del); fcSave(x); cards();
    };
    ul.onsubmit = e => {
      e.preventDefault(); const form = e.target; if (!active(form)) return;
      const values = readCardForm(form); if (!values) return;
      const result = updatedCard(store.get('cards', null), fc.edit, form.dataset.sv, values);
      if (result.error) return cardFormError(form, result);
      if (result.data) fcSave(result.data);
      finishEdit();
    };
    $('#fcdeldeck') && ($('#fcdeldeck').onclick = async e => {
      const trigger = e.currentTarget;
      const n = inDeck.length; if (!(await ask(`"${dn(deck)}" 덱${n ? `과 카드 ${n}장` : ''}을 삭제하시겠습니까?`, '지우기'))) return;
      if (!active(trigger)) return;
      const x = fcData();
      if (!sameDeck(x, deck) || JSON.stringify(inDeck) !== JSON.stringify(x.cards.filter(c => c.deck === deck))) return conflict();
      if (fc.edit?.cards[0].deck === deck) fc.edit = null;
      x.decks = x.decks.filter(k => k.id !== deck); x.cards = x.cards.filter(c => c.deck !== deck); fcSave(x); fc.deck = ''; reset();
    });
  } else {
    const ta = $('#fctext');
    ta.oninput = () => { if (!current()) return; store.set('fcDraft', ta.value); $('#fclen').textContent = `${ta.value.length}/1500`; };
    $('#fcai').onclick = async e => {
      const trigger = e.currentTarget; if (!active(trigger)) return;
      const text = ta.value.trim().slice(0, 1500), subject = $('#fcsub').value; store.set('fcSub', subject);
      if (text.length < 10) return toast('카드로 만들 내용을 조금 더 붙여 넣어 주세요');
      const j = await askAI('cards', { subject, text }, trigger);
      if (!active(trigger)) return;
      const got = Array.isArray(j?.cards) ? j.cards.filter(isObj).slice(0, 15).map(c => ({ front: String(c.front || '').slice(0, 200), back: String(c.back || '').slice(0, 400) })).filter(c => c.front && c.back) : [];
      if (got.length) { fc.ai = got; cards(); }
      else if (j) toast('실전쌤이 카드를 만들지 못했습니다.');
    };
    if (fc.ai) {
      $('#fcall').onclick = () => { const bs = $$('[data-pk]'), on = bs.some(b => !b.checked); bs.forEach(b => (b.checked = on)); };
      $('#fcdrop').onclick = () => { fc.ai = null; cards(); };
      $('#fcput').onclick = e => {
        if (!active(e.currentTarget, $('#fcaideck').value)) return;
        const pick = $$('[data-pk]').filter(b => b.checked).map(b => fc.ai[+b.dataset.pk]);
        if (!pick.length) return toast('추가할 카드를 골라 주세요');
        const n = fcAdd(pick, $('#fcaideck').value); if (!n) return; // 가득 차서 못 넣었으면 미리 보기를 그대로 둬요
        fc.ai = null; fc.tab = 'study'; fc.q = null; cards(); if (n === pick.length) toast(`실전쌤 카드 ${n}장을 추가했습니다. ${fcWait()}`.trim());
      };
    }
  }
}
document.addEventListener('keydown', e => {
  if (document.body.dataset.view !== 'cards' || fc.tab !== 'study' || e.target.matches?.('input,select,textarea,[contenteditable]') || $('.dlg') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ' && $('#fcflip') && !fc.show && !e.target.closest?.('button:not(#fcflip)')) { e.preventDefault(); $('#fcflip').click(); }
  else if (/^[1-4]$/.test(e.key) && fc.show) { const b = $(`[data-g="${+e.key - 1}"]`); if (b) { e.preventDefault(); b.click(); } }
});
