import { store } from '../core/store.js';
import { ask, pageTitle, toast } from '../core/ui.js';
import { $, $$, addDays, app, dayDiff, dayText, esc, rich, today } from '../core/util.js';
import { accountGuard } from '../lib/account-task.js';
import { NEW_LIMITS, newLimit, newRows, spaceCard, studyOrder, todayCards } from '../domain/cardquiz.js';
import { isDay, isObj } from '../domain/model.js';
import { aiBtn, aiLeft, askAI } from '../services/ai.js';
import { bindQuiz, endQuiz, quizTab } from './card-quiz.js';
import { STUDY_SUBS } from './study.js';

// ───────── 암기 카드: 간격 반복 ─────────
export const FC_MAX = 2000, FC_GR = ['다시', '어려움', '보통', '쉬움'];
export const fcData = () => {
  const d = store.get('cards', null), arr = v => (Array.isArray(v) ? v.filter(isObj) : []);
  const decks = arr(d?.decks).filter(x => x.id != null).map(x => ({ ...x, id: String(x.id), name: String(x.name ?? '') }));
  // 이전 전체 백업은 카드 배열 자체를 저장했습니다. 새 카드 추가로 덮어쓰지 않도록 그대로 읽어요.
  const cards = arr(Array.isArray(d) ? d : d?.cards).map((c, i) => ({ ...c, id: c.id != null && c.id !== '' ? String(c.id) : `i${i}`, deck: c.deck == null ? '' : String(c.deck), front: String(c.front ?? ''), back: String(c.back ?? ''), due: isDay(c.due) ? c.due : today() }));
  return { decks, cards };
};
export const fcSave = d => store.set('cards', d);
export let fcN = 0;
export const fcId = () => Date.now().toString(36) + (fcN++).toString(36) + Math.random().toString(36).slice(2, 5);
// 오늘 볼 카드(due)와 하루 장수를 넘어 내일부터 나올 새 카드 수(wait). 공부 화면의 '오늘 N장'도 이 수예요
const fcCap = () => newLimit(store.get('cardNew', null));
const fcToday = (d, deck) => todayCards(deck ? d.cards.filter(c => c.deck === deck) : d.cards, today(), fcCap(), d.cards);
export const fcDue = (deck = '') => fcToday(fcData(), deck).due;
const fcWait = () => { const { wait } = fcToday(fcData(), fc.deck); return wait ? `새 카드 ${wait}장은 내일부터 ${wait > fcCap() ? `하루 ${fcCap()}장씩 ` : ''}나옵니다.` : ''; };
export const fcGrade = (c, g) => spaceCard(c, g, today()); // 0 다시 · 1 어려움 · 2 보통 · 3 쉬움
export function fcAdd(list, deck = '') {
  const d = fcData(), room = FC_MAX - d.cards.length;
  const add = list.map(x => ({ front: String(x.front || '').trim().slice(0, 200), back: String(x.back || '').trim().slice(0, 400) })).filter(x => x.front && x.back);
  if (add.length > room) toast(room > 0 ? `카드는 ${FC_MAX}장까지 저장할 수 있습니다. ${room}장만 추가했습니다.` : `카드는 ${FC_MAX}장까지 저장할 수 있습니다. 카드를 지운 뒤 다시 추가해 주세요.`);
  const ok = add.slice(0, Math.max(0, room));
  d.cards.push(...ok.map(x => ({ id: fcId(), deck, ...x, due: today(), ivl: 0, ease: 2.5, reps: 0, lapses: 0 })));
  fcSave(d); return ok.length;
}
export const fcIvl = n => (n ? `${n}일` : '오늘');
const PAGE = 50;
const blank = () => ({ deck: '', tab: 'study', q: null, day: '', i: 0, show: false, edit: '', ai: null, find: '', page: 0, last: null });
export let fc = blank();
let sameOwner = accountGuard();

// 같은 ID가 여러 개면 편집·삭제할 대상을 특정할 수 없습니다. 편집은 다른 탭에서 바뀐 복습 간격을 그대로 둡니다.
function unchanged(before, after, id, edit = false) {
  const a = before.filter(c => c.id === id), b = after.filter(c => c.id === id);
  if (a.length !== 1 || b.length !== 1) return false;
  return edit ? ['front', 'back', 'deck'].every(k => a[0][k] === b[0][k]) : JSON.stringify(a[0]) === JSON.stringify(b[0]);
}

function cardList(inDeck, row) {
  const q = fc.find.trim().toLowerCase();
  const found = inDeck.filter(c => !q || (c.front + ' ' + c.back).toLowerCase().includes(q)).reverse();
  const n = found.length, pages = Math.ceil(n / PAGE);
  fc.page = Math.max(0, Math.min(fc.page, pages - 1));
  const title = `${q ? '검색 결과' : '카드'} ${n}장`;
  const ranges = pages < 2 ? '' : Array.from({ length: pages }, (_, i) => {
    const a = i * PAGE + 1, b = Math.min(n, (i + 1) * PAGE);
    return `<option value="${i}" ${i === fc.page ? 'selected' : ''}>${a === b ? a : `${a}~${b}`}</option>`;
  }).join('');
  const rows = found.slice(fc.page * PAGE, (fc.page + 1) * PAGE).map(row).join('');
  const footer = !n ? `<p class="muted">${inDeck.length ? '앞면이나 뒷면의 다른 단어로 검색해 주세요.' : '아직 카드가 없습니다.'}</p>`
    : pages < 2 ? '' : `<div class="row"><button class="btn" data-step="-1" ${fc.page ? '' : 'disabled'}>이전</button><button class="btn" data-step="1" ${fc.page + 1 < pages ? '' : 'disabled'}>다음</button></div>`;
  return { title, ranges, rows, footer };
}
// 예전 '단어·개념 암기장'은 기록이 있는 사람에게만 문을 남겨 둬요
const oldWords = () => { const w = store.get('st.words', null), n = isObj(w) && Array.isArray(w.decks) ? w.decks.filter(isObj).length : 0; return n ? `<p class="fcold"><button type="button" class="link" data-go="st-words">예전 암기장 열기 (덱 ${n}개)</button></p>` : ''; };
export function openCards() { fc.q = null; fc.show = false; fc.edit = ''; cards(); }
export function cards() {
  const d = fcData(), current = accountGuard(), switched = !sameOwner(); sameOwner = current;
  if (switched) { endQuiz(); fc = { ...blank(), tab: fc.tab }; }
  if (fc.deck && !d.decks.some(x => x.id === fc.deck)) fc.deck = '';
  const sameDeck = (x, id) => !id || unchanged(d.decks, x.decks, id);
  const active = (el, to) => {
    if (!el.isConnected) return false;
    if (!current()) toast('계정이 변경되었습니다. 암기 카드를 다시 열어 주세요.');
    else if (to && !sameDeck(fcData(), to)) toast('덱이 변경되었습니다. 다른 덱을 선택해 주세요.');
    else return true;
    return false;
  };
  const deck = fc.deck, dn = id => d.decks.find(x => x.id === id)?.name || '기본';
  const inDeck = d.cards.filter(c => !deck || c.deck === deck), { due, wait } = fcToday(d, deck), now = new Set(due.map(c => c.id));
  const deckOpts = sel => `<option value="">기본</option>${d.decks.map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}`;
  const row = c => fc.edit === c.id
    ? `<li class="fcedit"><form class="form" data-sv="${esc(c.id)}"><textarea aria-label="앞면" name="front" rows="2" maxlength="200">${esc(c.front)}</textarea><textarea aria-label="뒷면" name="back" rows="2" maxlength="400">${esc(c.back)}</textarea><div class="row"><select name="deck" aria-label="덱">${deckOpts(c.deck)}</select><button type="button" class="btn" data-cx>취소</button><button class="btn pri">저장</button></div></form></li>`
    : `<li><div><b>${esc(c.front)}</b><span>${esc(c.back)}</span><small class="muted">${esc(dn(c.deck))} · ${c.due > today() ? `다음 복습 ${dayText(c.due)}` : now.has(c.id) ? '오늘 복습' : '새 카드 · 내일부터'}${c.reps ? ` · ${esc(c.ivl)}일 간격` : ''}</small></div><button class="link" data-ed="${esc(c.id)}">고치기</button><button class="link danger" data-del="${esc(c.id)}">지우기</button></li>`;
  let body = '';
  if (fc.tab === 'study') {
    if (!fc.q || fc.day !== today()) { fc.q = studyOrder(due).map(c => c.id); fc.day = today(); fc.i = 0; fc.show = false; fc.last = null; }
    // 지운 카드와, 그사이 다른 기기에서 외워 다음 날로 넘어간 카드는 빼요. 한 번 더 채점하면 간격이 두 번 늘어요
    while (fc.i < fc.q.length && !d.cards.some(c => c.id === fc.q[fc.i] && c.due <= today())) { fc.q.splice(fc.i, 1); fc.show = false; }
    const cur = d.cards.find(c => c.id === fc.q[fc.i]);
    const undo = fc.last ? '<p class="muted center"><button class="link" id="fcundo">방금 채점한 카드로 돌아가기</button></p>' : '';
    if (!inDeck.length) body = `<div class="card empty"><p>${deck ? '이 덱에 카드가 아직 없습니다.' : '암기 카드가 아직 없습니다.'}</p><div class="row center"><button class="btn" data-ft="manage">직접 만들기</button>${aiBtn('fcgoai', '실전쌤으로 만들기').replace('id="fcgoai"', 'data-ft="ai"')}</div></div>`;
    else if (!cur) {
      const next = inDeck.map(c => c.due).filter(x => x > today()).sort()[0];
      body = `<div class="card empty fcdone">${fc.q.length ? `<h3>오늘 복습 완료 ${new Set(fc.q).size}장</h3>` : '<h3>오늘 복습할 카드 없음</h3>'}<p class="muted">${next ? `다음 복습은 ${dayText(next)} (${dayDiff(next)}일 뒤)` : ''}</p>${due.length ? '<button class="btn pri" id="fcagain">남은 카드 다시 보기</button>' : ''}${undo}</div>`;
    } else body = `<div class="card fccard">
      <div class="ch"><span class="muted">${fc.i + 1} / ${fc.q.length}</span><span class="muted">${esc(dn(cur.deck))}${cur.lapses ? ` · 틀린 ${esc(cur.lapses)}번` : ''}</span></div>
      <div class="meter"><i style="width:${Math.round((fc.i / fc.q.length) * 100)}%"></i></div>
      <button class="fcface ${fc.show ? 'on' : ''}" id="fcflip" aria-live="polite"><span class="fcq">${rich(cur.front)}</span>${fc.show ? `<span class="fca">${rich(cur.back)}</span>` : '<span class="muted">눌러서 답 보기 · Space</span>'}</button>
      ${fc.show ? `<div class="fcbtns">${FC_GR.map((l, g) => `<button class="btn ${g === 2 ? 'pri' : ''}" data-g="${g}">${l}<small>${fcIvl(fcGrade(cur, g).ivl)}</small></button>`).join('')}</div><p class="muted center">키보드 1~4로도 선택할 수 있습니다.</p>` : undo}
    </div>`;
    // 하루 장수를 넘은 새 카드는 사라진 것이 아니라 내일부터 나온다고 알려 줘요
    if (wait || inDeck.some(c => c.first === today() || (!c.reps && !c.lapses))) body += `<div class="fcquota"><label for="fcquota">하루에 새로 볼 카드</label><select id="fcquota">${NEW_LIMITS.map(n => `<option value="${n}" ${n === fcCap() ? 'selected' : ''}>${n ? `${n}장` : '제한 없음'}</option>`).join('')}</select>${wait ? `<p class="muted">${fcWait()}</p>` : ''}</div>`;
  } else if (fc.tab === 'quiz') body = quizTab({ cards: inDeck, all: d.cards, load: fcData, save: fcSave, redraw: cards, add: () => { fc.tab = 'manage'; cards(); } });
  else if (fc.tab === 'manage') {
    const { title, ranges, rows, footer } = cardList(inDeck, row);
    body = `<section class="two">
      <form class="card form" id="fcadd"><h3>카드 추가</h3>
        <label>앞면 <textarea name="front" rows="2" maxlength="200" placeholder="예: photosynthesis"></textarea></label>
        <label>뒷면 <textarea name="back" rows="2" maxlength="400" placeholder="예: 광합성 · Plants use photosynthesis."></textarea></label>
        <div class="row"><label>덱 <select name="deck">${deckOpts(deck)}</select></label><button class="btn pri">추가</button></div>
      </form>
      <form class="card form" id="fcbulk"><h3>한 번에 붙여 넣기</h3><p class="muted">한 줄에 한 장씩, "앞 | 뒤" 또는 탭으로 구분해 주세요. 엑셀에서 두 칸을 복사해도 됩니다.</p>
        <textarea name="t" rows="5" maxlength="30000" placeholder="abandon | 버리다&#10;mitochondria | 세포의 에너지 공장"></textarea>
        <div class="row"><label>덱 <select name="deck">${deckOpts(deck)}</select></label><button class="btn">모두 추가</button></div>
      </form>
    </section>
    <section class="card"><div class="ch"><h3 id="fccount" aria-live="polite">${title}</h3>${deck ? '<button class="link danger" id="fcdeldeck">이 덱 지우기</button>' : ''}</div>
      <div class="row">
        ${inDeck.length > 8 || fc.find ? `<input type="search" id="fcfind" placeholder="카드 찾기" value="${esc(fc.find)}" aria-label="카드 찾기">` : ''}
        <select id="fcpage" aria-label="카드 표시 범위" ${ranges ? '' : 'hidden'}>${ranges}</select>
      </div>
      <ul class="fclist" aria-labelledby="fccount">${rows}</ul>
      <div id="fcmore">${footer}</div>
    </section>`;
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
  // 목록 단추(고치기·지우기)를 눌러 다시 그려도 카드 추가 칸에 적던 글은 남겨요
  const kept = switched ? [] : ['fcadd', 'fcbulk'].flatMap(id => $$(`#${id} textarea, #${id} select`).filter(e => (e.options ? !e.options[e.selectedIndex]?.defaultSelected : e.value)).map(e => [id, e.name, e.value]));
  app.innerHTML = pageTitle('암기 카드', `오늘 복습 ${due.length}장 · ${deck ? esc(dn(deck)) + ' ' : '전체 '}${inDeck.length}장`, `<button class="btn" data-go="study">공부로</button>`) + `
  <div class="chips fcdeck"><button class="chipb ${!deck ? 'on' : ''}" data-dk="" aria-pressed="${!deck}">전체</button>${d.decks.map(x => `<button class="chipb ${x.id === deck ? 'on' : ''}" data-dk="${esc(x.id)}" aria-pressed="${x.id === deck}">${esc(x.name)}</button>`).join('')}<button class="chipb" id="fcnew">+ 새 덱</button></div>
  <div class="seg"><button data-ft="study" class="${fc.tab === 'study' ? 'on' : ''}" aria-pressed="${fc.tab === 'study'}">오늘 복습 ${due.length}</button><button data-ft="quiz" class="${fc.tab === 'quiz' ? 'on' : ''}" aria-pressed="${fc.tab === 'quiz'}">빠른 퀴즈</button><button data-ft="manage" class="${fc.tab === 'manage' ? 'on' : ''}" aria-pressed="${fc.tab === 'manage'}">카드 관리</button><button data-ft="ai" class="${fc.tab === 'ai' ? 'on' : ''}" aria-pressed="${fc.tab === 'ai'}">실전쌤</button></div>
  ${body}${oldWords()}`;
  kept.forEach(([id, name, v]) => { const e = $(`#${id} [name=${name}]`); if (e) e.value = v; });
  const reset = () => { endQuiz(); fc.q = null; fc.edit = ''; fc.page = 0; cards(); };
  $$('[data-dk]').forEach(b => b.onclick = () => { fc.deck = b.dataset.dk; reset(); });
  $$('[data-ft]').forEach(b => b.onclick = () => { fc.tab = b.dataset.ft; reset(); });
  $('#fcnew').onclick = event => {
    const trigger = event.currentTarget;
    const dl = document.createElement('div'); dl.className = 'dlg';
    dl.innerHTML = `<form class="dlgbox form" role="dialog" aria-modal="true" aria-labelledby="fcnewh"><h3 id="fcnewh">새 덱 만들기</h3><input name="n" maxlength="20" placeholder="예: 영단어 Day 1" aria-label="덱 이름"><div class="dlgact"><button type="button" class="btn" data-x>취소</button><button class="btn pri">만들기</button></div></form>`;
    document.body.append(dl); $('input', dl).focus(); dl.cancel = () => $('#fcnew')?.focus({ preventScroll: true }); // 닫으면 누르던 단추로
    $('[data-x]', dl).onclick = () => { dl.remove(); dl.cancel(); };
    $('form', dl).onsubmit = e => {
      e.preventDefault(); if (!active(trigger)) return dl.remove();
      const n = e.target.elements.n.value.trim(); if (!n) return toast('덱 이름을 적어 주세요');
      const x = fcData(); if (x.decks.length >= 50) return toast('덱은 50개까지 만들 수 있습니다.');
      const id = fcId(); x.decks.push({ id, name: n.slice(0, 20) }); fcSave(x); dl.remove(); fc.deck = id; reset(); dl.cancel();
    };
  };
  if (fc.tab === 'study') {
    $('#fcflip') && ($('#fcflip').onclick = () => { fc.show = !fc.show; cards(); });
    $('#fcquota') && ($('#fcquota').onchange = () => { store.set('cardNew', newLimit(+$('#fcquota').value)); fc.q = null; cards(); $('#fcquota')?.focus({ preventScroll: true }); });
    $('#fcagain') && ($('#fcagain').onclick = () => { fc.q = null; cards(); });
    // 잘못 누른 채점 되돌리기: 채점하기 전 카드로 돌려놓고 답을 띄워 다시 고르게 해요. 그사이 바뀐 카드는 건드리지 않아요
    $('#fcundo') && ($('#fcundo').onclick = () => {
      const l = fc.last, x = fcData(), k = x.cards.findIndex(c => c.id === l?.was.id); fc.last = null;
      if (!l || !l.current() || fc.day !== today() || k < 0 || JSON.stringify(x.cards[k]) !== l.now) { cards(); return toast('카드가 변경되어 되돌릴 수 없습니다.'); }
      x.cards[k] = l.was; fcSave(x);
      if (l.again && fc.q.at(-1) === l.was.id) fc.q.pop(); // '다시'를 눌러 맨 뒤에 붙인 것
      fc.i = l.i; if (fc.q[l.i] !== l.was.id) fc.q.splice(l.i, 0, l.was.id);
      fc.show = true; cards();
    });
    const reviewed = d.cards.find(c => c.id === fc.q?.[fc.i]), reviewDay = fc.day;
    $$('[data-g]').forEach(b => b.onclick = () => {
      if (!current() || !b.isConnected) return;
      const x = fcData(), k = x.cards.findIndex(c => c.id === reviewed?.id);
      // 답을 띄운 뒤 다른 탭에서 채점·수정·삭제된 카드는 예전 평점으로 덮지 않습니다.
      if (k < 0 || !reviewed || reviewDay !== today() || fc.q?.[fc.i] !== reviewed.id
          || x.cards[k].due > today() || JSON.stringify(x.cards[k]) !== JSON.stringify(reviewed)) {
        fc.show = false; cards(); return toast('카드가 변경되었습니다. 다시 확인해 주세요.');
      }
      const g = +b.dataset.g, was = x.cards[k]; x.cards[k] = fcGrade(was, g); fcSave(x);
      fc.last = { was, now: JSON.stringify(x.cards[k]), i: fc.i, again: g === 0, current };
      if (g === 0) fc.q.push(x.cards[k].id);
      fc.i++; fc.show = false; cards();
      if (fc.i >= fc.q.length) toast('오늘 복습을 모두 마쳤습니다.');
    });
  } else if (fc.tab === 'quiz') bindQuiz();
  else if (fc.tab === 'manage') {
    const conflict = () => { if (!fc.edit) cards(); toast('카드나 덱이 변경되었습니다. 목록을 다시 확인해 주세요.'); };
    $('#fcadd').onsubmit = e => {
      e.preventDefault(); const el = e.target.elements; if (!active(e.target, el.deck.value)) return;
      if (!el.front.value.trim() || !el.back.value.trim()) return toast('앞면과 뒷면을 모두 적어 주세요');
      if (!newRows([{ front: el.front.value, back: el.back.value }], fcData().cards, el.deck.value).length) return toast('이 덱에 같은 카드가 이미 있습니다.');
      if (fcAdd([{ front: el.front.value, back: el.back.value }], el.deck.value)) { toast(`카드를 추가했습니다. ${fcWait()}`.trim()); e.target.reset(); fc.q = null; cards(); $('#fcadd textarea')?.focus(); }
    };
    $('#fcbulk').onsubmit = e => {
      e.preventDefault(); if (!active(e.target, e.target.elements.deck.value)) return; let skip = 0;
      const rows = e.target.elements.t.value.split(/\r?\n/).filter(l => l.trim()).map(l => {
        const m = l.includes('\t') ? l.split('\t') : l.split('|');
        if (m.length < 2) { skip++; return null; }
        return { front: m[0], back: m.slice(1).join(l.includes('\t') ? ' ' : '|') };
      }).filter(Boolean);
      if (!rows.length) return toast('한 줄에 "앞 | 뒤" 형식으로 붙여 넣어 주세요');
      if (!rows.some(x => x.front.trim() && x.back.trim())) return toast('앞면과 뒷면을 모두 적어 주세요');
      // 같은 단어장을 다시 붙여 넣어도 카드가 두 장씩 생기지 않게 겹치는 줄은 빼요
      const to = e.target.elements.deck.value, full = rows.filter(x => x.front.trim() && x.back.trim()), add = newRows(full, fcData().cards, to), dup = full.length - add.length;
      if (!add.length) return toast('붙여 넣은 카드가 모두 이 덱에 이미 있습니다.');
      const n = fcAdd(add, to); if (!n) return; // 가득 차서 못 넣었으면 붙여 넣은 글을 지우지 않아요
      const cut = n < add.length; // 한도 안내는 fcAdd가 이미 띄웠어요
      e.target.reset(); fc.q = null; cards();
      if (!cut) toast(`${n}장 추가했습니다.${dup ? ` 이미 있는 ${dup}장은 제외했습니다.` : ''}${skip ? ` ${skip}줄은 형식이 달라 제외했습니다.` : ''} ${fcWait()}`.trim());
    };
    const ul = $('.fclist'), ff = $('#fcfind'), page = $('#fcpage'), more = $('#fcmore');
    // 한글을 조합하는 검색 칸은 그대로 두고 목록만 바꿉니다.
    const list = () => {
      const keep = $('li.fcedit', ul), { title, ranges, rows, footer } = cardList(inDeck, row);
      $('#fccount').textContent = title;
      page.hidden = !ranges; page.innerHTML = ranges;
      ul.innerHTML = rows; more.innerHTML = footer;
      // 검색 결과나 표시 범위에서 빠진 편집 칸은 맨 앞에 남기고, 결과 수에는 더하지 않습니다.
      if (keep) {
        const slot = $('li.fcedit', ul);
        if (slot) slot.replaceWith(keep); else ul.prepend(keep);
      }
    };
    if (ff) ff.oninput = () => { fc.find = ff.value; fc.page = 0; list(); };
    page.onchange = () => { fc.page = +page.value; list(); };
    more.onclick = e => {
      const b = e.target.closest('[data-step]'); if (!b) return;
      fc.page += +b.dataset.step; list(); page.focus(); page.scrollIntoView({ block: 'center' });
    };
    // 저장 후 검색 결과에서 빠졌거나 덱을 옮겼다면 찾기 칸으로 돌아갑니다.
    const finishEdit = () => {
      const id = fc.edit; fc.edit = ''; cards();
      ($$('.fclist [data-ed]').find(b => b.dataset.ed === id) || $('#fcfind') || $('#fcadd [name=front]'))?.focus();
    };
    // 목록을 다시 그려도 버튼이 살아 있게 목록에 한 번만 걸어요
    ul.onclick = async e => {
      const b = e.target.closest('[data-ed],[data-cx],[data-del]'); if (!b) return;
      if (b.dataset.ed != null) { fc.edit = b.dataset.ed; cards(); return $('.fcedit [name=front]')?.focus(); }
      if (b.dataset.cx != null) return finishEdit();
      if (!(await ask('이 카드를 삭제하시겠습니까?', '지우기')) || !active(b)) return;
      const x = fcData(); if (!unchanged(d.cards, x.cards, b.dataset.del)) return conflict();
      x.cards = x.cards.filter(c => c.id !== b.dataset.del); fcSave(x); cards();
    };
    ul.onsubmit = e => {
      e.preventDefault(); const f = e.target, el = f.elements, fr = el.front.value.trim().slice(0, 200), bk = el.back.value.trim().slice(0, 400);
      if (!fr || !bk) return toast('앞면과 뒷면을 모두 적어 주세요');
      if (!active(f)) return;
      const x = fcData(), c = x.cards.find(c => c.id === f.dataset.sv);
      if (!unchanged(d.cards, x.cards, f.dataset.sv, true) || !sameDeck(x, el.deck.value))
        return toast('카드나 덱이 변경되었습니다. 작성한 내용을 복사한 뒤 취소를 눌러 다시 확인해 주세요.');
      c.front = fr; c.back = bk; c.deck = el.deck.value; fcSave(x);
      finishEdit();
    };
    $('#fcdeldeck') && ($('#fcdeldeck').onclick = async e => {
      const trigger = e.currentTarget;
      const n = inDeck.length; if (!(await ask(`"${dn(deck)}" 덱${n ? `과 카드 ${n}장` : ''}을 삭제하시겠습니까?`, '지우기'))) return;
      if (!active(trigger)) return;
      const x = fcData();
      if (!sameDeck(x, deck) || JSON.stringify(inDeck) !== JSON.stringify(x.cards.filter(c => c.deck === deck))) return conflict();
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
