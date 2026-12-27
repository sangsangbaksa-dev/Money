import { $, $$, dayText, esc, today } from '../core/util.js';
import { cardSearchKey, newRows } from '../domain/cardquiz.js';
import { isDay, isObj } from '../domain/model.js';
import { applyCardEdit } from '../domain/cardedit.js';
import { bindCardForm, cardBottom, fields, fillDraft } from './card-forms.js';

const PAGE = 50;

export function normalizeCards(d) {
  const arr = v => (Array.isArray(v) ? v.filter(isObj) : []);
  const decks = arr(d?.decks).filter(x => x.id != null).map(x => ({ ...x, id: String(x.id), name: String(x.name ?? '') }));
  // 이전 전체 백업은 카드 배열 자체를 저장했습니다. 새 카드 추가로 덮어쓰지 않도록 그대로 읽어요.
  const cards = arr(Array.isArray(d) ? d : d?.cards).map((c, i) => ({ ...c, id: c.id != null && c.id !== '' ? String(c.id) : `i${i}`, deck: c.deck == null ? '' : String(c.deck), front: String(c.front ?? ''), back: String(c.back ?? ''), due: isDay(c.due) ? c.due : today() }));
  return { ...(isObj(d) ? d : {}), decks, cards };
}

export function bindDeckName(dl, before, submit) {
  const input = $('input', dl), note = $('#fcname-error', dl);
  document.body.append(dl); input.value = before?.name ?? ''; input.focus(); input.select();
  // 한 줄 입력창에서 빠진 예전 이름의 줄바꿈도 수정하지 않으면 보존합니다.
  const initial = input.value;
  const close = () => { dl.remove(); dl.cancel(); };
  $('[data-x]', dl).onclick = close;
  let composing = false;
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; });
  input.oninput = () => { input.removeAttribute('aria-invalid'); note.hidden = true; };
  $('form', dl).onsubmit = e => {
    e.preventDefault(); if (!dl.isConnected || composing) return;
    const error = submit(input.value, initial);
    if (!dl.isConnected) return;
    if (!error) return close();
    note.textContent = error; note.hidden = false; input.setAttribute('aria-invalid', 'true'); input.focus();
  };
}

// 예전 암기장에 덱이 남아 있을 때만 연결합니다.
export function oldWords(words) {
  const n = isObj(words) && Array.isArray(words.decks) ? words.decks.filter(isObj).length : 0;
  return n ? `<p class="fcold"><button type="button" class="link" data-go="st-words">예전 암기장 열기 (덱 ${n}개)</button></p>` : '';
}

// 저장할 값과 입력한 줄을 따로 둡니다. 잘못된 줄은 공백과 탭, 구분자까지 원문 그대로 돌려줍니다.
export function planBulk(text, cards, deck, limit) {
  const lines = text.split(/\r?\n/).filter(line => line.trim() || line.includes('\t'));
  if (!lines.length) return { add: [], rest: text, report: ['앞면과 뒷면을 한 줄에 한 장씩 입력해 주세요.'] };
  if (text.length > 30000) return {
    add: [], rest: text, report: [`0장 추가 · ${lines.length}줄 미저장`, '한 번에 30,000자까지 추가할 수 있습니다. 입력한 글을 나눠 주세요.']
  };
  let invalid = 0, long = 0;
  const rows = lines.map(raw => {
    const tab = raw.includes('\t'), [first, ...tail] = raw.split(tab ? '\t' : '|');
    const front = first.trim(), back = tail.join(tab ? ' ' : '|').trim();
    if (!front || !back) invalid++;
    else if (front.length > 200 || back.length > 400) long++;
    else return { raw, front, back };
    return { raw };
  });
  const valid = rows.filter(r => r.front), unique = newRows(valid, cards, deck);
  const duplicate = valid.length - unique.length;
  const add = unique.slice(0, Math.max(0, limit - cards.length));
  const waiting = new Set(unique.slice(add.length));
  const left = rows.filter(r => !r.front || waiting.has(r));
  const counts = [`${add.length}장 추가`], reasons = [];
  if (duplicate) counts.push(`중복 ${duplicate}줄 제외`);
  if (left.length) counts.push(`${left.length}줄 미저장`);
  if (waiting.size) reasons.push(`저장 한도 초과 ${waiting.size}줄 (최대 ${limit.toLocaleString('ko-KR')}장)`);
  if (long) reasons.push(`길이 초과 ${long}줄 (앞면 200자, 뒷면 400자까지)`);
  if (invalid) reasons.push(`구분자 또는 내용 누락 ${invalid}줄`);
  return { add, rest: left.map(r => r.raw).join('\n'), report: [counts.join(' · '), ...reasons] };
}

export function showBulkResult(lines) {
  const result = $('#fcbulk-result');
  result.hidden = false;
  result.innerHTML = lines.filter(Boolean).map(esc).join('<br>');
  $('#fcbulk button').focus({ preventScroll: true });
  const delta = result.getBoundingClientRect().bottom - cardBottom();
  if (delta > 0) window.scrollBy({ top: delta, behavior: 'instant' });
}

export function deckBar(decks, selected) {
  const all = [{ id: '', name: '전체' }, ...decks];
  const compact = decks.length > 2 || decks.some(d => [...d.name].length > 8);
  const choices = compact
    ? `<select id="fcdecksel" aria-label="덱 선택">${all.map(d => `<option value="${esc(d.id)}" ${d.id === selected ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>`
    : all.map(d => `<button class="chipb ${d.id === selected ? 'on' : ''}" data-dk="${esc(d.id)}" aria-pressed="${d.id === selected}">${esc(d.name)}</button>`).join('');
  return `<div class="chips fcdeck">${choices}<button class="chipb" id="fcnew">+ 새 덱</button></div>`;
}

export function bindCardChoices(fc, reset) {
  const selectDeck = id => {
    if (id === fc.deck) return;
    fc.deck = id; reset();
    ($('#fcdecksel') || $$('[data-dk]').find(b => b.dataset.dk === fc.deck))?.focus({ preventScroll: true });
  };
  const menu = $('#fcdecksel');
  if (menu) menu.onchange = () => selectDeck(menu.value);
  $$('[data-dk]').forEach(b => b.onclick = () => selectDeck(b.dataset.dk));
  $$('[data-ft]').forEach(b => b.onclick = () => {
    if (b.dataset.ft === fc.tab) return;
    fc.tab = b.dataset.ft; reset();
    $$('.seg [data-ft]').find(t => t.dataset.ft === fc.tab)?.focus({ preventScroll: true });
  });
}

// 입력한 글이 있으면 저장할 덱도 함께 보관합니다. 빈 폼은 새로 선택한 덱을 따릅니다.
export function rememberDrafts(fc, leaving = false) {
  for (const id of ['fcadd', 'fcbulk']) {
    const form = $('#' + id);
    if (form) fc.drafts[id] = $$('textarea', form).some(el => el.value) ? fields(form) : null;
  }
  const editor = $('.fcedit [data-sv]');
  if (editor && editor.dataset.sv === fc.edit?.id) fc.edit.values = fields(editor);
  if (leaving && !editingChanged(fc.edit)) fc.edit = null;
}

export function editingChanged(edit) {
  if (!edit) return false;
  const form = document.body.dataset.view === 'cards' && $('.fcedit [data-sv]');
  const values = form && form.dataset.sv === edit.id ? fields(form) : edit.values;
  const before = edit.initial || edit.cards[0];
  return !!values && Object.entries(values).some(([key, value]) => before[key] !== value);
}

// 화면을 옮기는 중에는 이전 입력 칸이 잠시 남습니다. 카드 관리에서만 현재 값을 확인합니다.
export function pendingCardEdits(fc) {
  const open = document.body.dataset.view === 'cards' && $('#fcadd');
  const writing = open ? $$('#fcadd textarea, #fcbulk textarea').some(el => el.value) : Object.values(fc.drafts).some(Boolean);
  return writing || editingChanged(fc.edit);
}

// 다른 화면에서 돌아올 때만 편집 → 단건 → 일괄 순서로 실제 변경한 칸을 찾습니다.
export function resumeCardDraft(fc, current) {
  const page = $('.fcdeck'), before = fc.edit?.initial || fc.edit?.cards[0];
  const edited = before && $$('.fcedit textarea, .fcedit select').find(el => el.value !== before[el.name]);
  const field = edited || $$('#fcadd textarea, #fcbulk textarea').find(el => el.value);
  if (!field) return;
  // 라우터가 화면을 맨 위로 올린 뒤에도 같은 계정과 같은 문서일 때만 이동합니다.
  requestAnimationFrame(() => {
    if (!page?.isConnected || !field.isConnected || !current()) return;
    if (document.activeElement?.closest('input,select,textarea,.dlg')) return;
    field.focus({ preventScroll: true });
    const rect = field.getBoundingClientRect(), limit = cardBottom();
    if (rect.top < 10 || rect.bottom > limit) {
      window.scrollBy({ top: rect.top - Math.max(10, (limit - rect.height) / 2), behavior: 'instant' });
    }
  });
}

function cardList(fc, inDeck, row, keys) {
  const q = cardSearchKey(fc.find);
  const found = inDeck.filter(c => {
    if (!q) return true;
    if (!keys.has(c)) keys.set(c, cardSearchKey(c.front) + ' ' + cardSearchKey(c.back));
    return keys.get(c).includes(q);
  }).reverse();
  const n = found.length, pages = Math.ceil(n / PAGE);
  fc.page = Math.max(0, Math.min(fc.page, pages - 1));
  const title = `${q ? '검색 결과' : '카드'} ${n}장`;
  const ranges = pages < 2 ? '' : Array.from({ length: pages }, (_, i) => {
    const a = i * PAGE + 1, b = Math.min(n, (i + 1) * PAGE);
    return `<option value="${i}" ${i === fc.page ? 'selected' : ''}>${a === b ? a : `${a}~${b}`}</option>`;
  }).join('');
  const visible = found.slice(fc.page * PAGE, (fc.page + 1) * PAGE);
  const pinned = fc.edit && !visible.some(c => c.id === fc.edit.id);
  if (pinned) visible.unshift(fc.edit.cards[0]);
  const rows = visible.map(row).join('');
  const footer = !n ? `<p class="muted">${inDeck.length ? '앞면이나 뒷면의 다른 단어로 검색해 주세요.' : '아직 카드가 없습니다.'}</p>`
    : pages < 2 ? '' : `<div class="row"><button class="btn" data-step="-1" ${fc.page ? '' : 'disabled'}>이전</button><button class="btn" data-step="1" ${fc.page + 1 < pages ? '' : 'disabled'}>다음</button></div>`;
  return { title, ranges, rows, footer, pinned };
}

function focusAt(field, anchor) {
  field.focus({ preventScroll: true });
  window.scrollBy({ top: anchor.getBoundingClientRect().top - 14, behavior: 'instant' });
}

// 전체 화면을 다시 그리더라도 같은 카드를 편집 중이면 입력한 글과 선택한 덱을 함께 옮깁니다.
export function cardLibrary({ fc, inDeck, dn, deckOpts, now, blocked }) {
  const deck = fc.deck, editor = fc.edit && $('.fcedit [data-sv]');
  const row = c => fc.edit?.id === c.id
    ? `<li class="fcedit"><form class="form" data-sv="${esc(c.id)}"><small class="muted" id="fcpinned" hidden>수정 중인 카드</small><textarea aria-label="앞면" name="front" rows="2"></textarea><textarea aria-label="뒷면" name="back" rows="2"></textarea><div class="row"><select name="deck" aria-label="덱">${deckOpts(c.deck)}</select><button type="button" class="btn" data-cx>취소</button><button class="btn pri">저장</button></div></form></li>`
    : `<li><div><b>${esc(c.front)}</b><span>${esc(c.back)}</span><small class="muted">${esc(dn(c.deck))} · ${blocked.has(c.id) ? '번호 중복으로 복습 제외' : c.due > today() ? `다음 복습 ${dayText(c.due)}` : now.has(c.id) ? '오늘 복습' : '새 카드 · 내일부터'}${c.reps ? ` · ${esc(c.ivl)}일 간격` : ''}</small></div><button class="link" data-ed="${esc(c.id)}">고치기</button><button class="link danger" data-del="${esc(c.id)}">지우기</button></li>`;
  // 같은 덱에서 한 글자씩 검색할 때는 앞면과 뒷면을 다시 정리하지 않습니다.
  const keys = new Map(), results = () => cardList(fc, inDeck, row, keys);
  const { title, ranges, rows, footer, pinned } = results();
  const searchable = inDeck.length > 8 || fc.find;
  const hasList = inDeck.length || fc.find || fc.edit;
  const html = `${deck ? `<div class="fcdeckname"><span>${esc(dn(deck))}</span><button type="button" id="fcrename" class="link" aria-label="덱 이름 변경">이름 변경</button></div>` : ''}
  <section class="two">
    <form class="card form" id="fcadd"><div class="ch"><h3>카드 추가</h3>
      ${hasList ? `<button class="link" id="fcjump" type="button">${searchable ? '카드 찾기' : '목록 보기'}</button>` : ''}</div>
      <label>앞면 <textarea name="front" rows="2" placeholder="예: photosynthesis"></textarea></label>
      <label>뒷면 <textarea name="back" rows="2" placeholder="예: 광합성 · Plants use photosynthesis."></textarea></label>
      <div class="row"><label>덱 <select name="deck">${deckOpts(deck)}</select></label><button class="btn pri">추가</button></div>
    </form>
    <form class="card form" id="fcbulk"><h3>한 번에 붙여 넣기</h3><p class="muted">한 줄에 한 장씩, "앞 | 뒤" 또는 탭으로 구분해 주세요. 엑셀에서 두 칸을 복사해도 됩니다.</p>
      <textarea name="t" rows="5" aria-label="카드 여러 장 입력" aria-describedby="fcbulk-result" placeholder="abandon | 버리다&#10;mitochondria | 세포의 에너지 공장"></textarea>
      <div class="row"><label>덱 <select name="deck">${deckOpts(deck)}</select></label><button class="btn">모두 추가</button></div>
      <p class="muted" id="fcbulk-result" role="status" hidden></p>
    </form>
  </section>
  <section class="card"><div class="ch"><h3 id="fccount" tabindex="-1" aria-live="polite">${title}</h3>${deck ? '<button class="link danger" id="fcdeldeck">이 덱 지우기</button>' : ''}</div>
    <div class="row">
      ${hasList ? '<button class="link" id="fcback" type="button" aria-label="카드 추가 입력란으로">카드 추가</button>' : ''}
      ${searchable ? `<input type="search" id="fcfind" placeholder="카드 찾기" value="${esc(fc.find)}" aria-label="카드 찾기">` : ''}
      <select id="fcpage" aria-label="카드 표시 범위" ${ranges ? '' : 'hidden'}>${ranges}</select>
    </div>
    <ul class="fclist" aria-labelledby="fccount">${rows}</ul>
    <div id="fcmore">${footer}</div>
  </section>`;

  function bind() {
    const ul = $('.fclist'), ff = $('#fcfind'), page = $('#fcpage'), more = $('#fcmore');
    for (const id of ['fcadd', 'fcbulk']) fillDraft($('#' + id), fc.drafts[id]);
    bindCardForm($('#fcadd'));
    $('#fcbulk').oninput = () => { const result = $('#fcbulk-result'); result.hidden = true; result.textContent = ''; };
    if (hasList) {
      $('#fcjump').onclick = () => focusAt(ff || $('#fccount'), $('#fccount'));
      $('#fcback').onclick = () => focusAt($('#fcadd [name=front]'), $('#fcadd'));
    }
    // 검색할 때는 편집 중인 입력 칸을 새로 만들지 않고 그대로 옮깁니다.
    const restore = (keep, outside) => {
      if (keep) {
        const slot = $('li.fcedit', ul);
        if (slot) slot.replaceWith(keep); else ul.prepend(keep);
      }
      const note = $('#fcpinned', ul);
      if (note) note.hidden = !outside;
    };
    const current = editor && editor.dataset.sv === fc.edit?.id;
    restore(current ? editor.closest('li') : null, pinned);
    if (current) {
      for (const option of $('select', editor).options) {
        if (option.value && !option.disabled) option.textContent = dn(option.value, option.textContent);
      }
    } else if (fc.edit) {
      const form = $('[data-sv]', ul);
      // 첫 빈 줄은 HTML 파서가 지웁니다. 원문을 직접 채운 뒤 표시값을 따로 기억합니다.
      fillDraft(form, fc.edit.cards[0]);
      fc.edit.initial ??= fields(form);
      fillDraft(form, fc.edit.values);
      bindCardForm(form, fc.edit.initial);
    }
    // 한글을 조합하는 검색 칸은 그대로 두고 목록만 바꿉니다.
    const list = () => {
      const keep = $('li.fcedit', ul), { title, ranges, rows, footer, pinned } = results();
      $('#fccount').textContent = title;
      page.hidden = !ranges; page.innerHTML = ranges;
      ul.innerHTML = rows; more.innerHTML = footer;
      restore(keep, pinned);
    };
    if (ff) ff.oninput = () => { fc.find = ff.value; fc.page = 0; list(); };
    page.onchange = () => { fc.page = +page.value; list(); };
    more.onclick = e => {
      const b = e.target.closest('[data-step]'); if (!b) return;
      fc.page += +b.dataset.step; list(); page.focus(); page.scrollIntoView({ block: 'center' });
    };
    return ul;
  }
  return { html, bind };
}

// 같은 ID가 여러 개면 편집·삭제할 대상을 특정할 수 없습니다. 편집은 다른 탭에서 바뀐 복습 간격을 그대로 둡니다.
export function unchanged(before, after, id, edit = false) {
  const a = before.filter(c => c.id === id), b = after.filter(c => c.id === id);
  if (a.length !== 1 || b.length !== 1) return false;
  return edit ? ['front', 'back', 'deck'].every(k => a[0][k] === b[0][k]) : JSON.stringify(a[0]) === JSON.stringify(b[0]);
}

export function updatedCard(raw, edit, id, values) {
  const x = normalizeCards(raw);
  if (!edit || edit.id !== id || !unchanged(edit.cards, x.cards, id, true)
      || (values.deck && !unchanged(edit.decks, x.decks, values.deck)))
    return { error: '카드나 덱이 변경되었습니다. 작성한 내용을 복사한 뒤 취소를 눌러 다시 확인해 주세요.' };
  return applyCardEdit(raw, x.cards, edit, values);
}

export function focusCardFace() {
  const face = $('#fcflip');
  if (!face) return ($('#fcagain') || $('#fcundo') || $('#fcstatus'))?.focus();
  face.focus({ preventScroll: true });
  if (!face.getBoundingClientRect) return;
  const grades = $('.fcbtns')?.getBoundingClientRect(), limit = cardBottom();
  // 뒤집는 애니메이션 중에는 회전하지 않는 채점 버튼을 기준으로 높이를 잽니다.
  const top = grades ? grades.top - parseFloat(getComputedStyle(face.parentElement).rowGap) - face.offsetHeight : face.getBoundingClientRect().top;
  const bottom = grades?.bottom ?? top + face.offsetHeight;
  const start = top + (grades && bottom - top > limit - 10 ? $('.fca', face).offsetTop : 0);
  const delta = Math.min(start - 10, Math.max(0, bottom - limit));
  if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' });
}
