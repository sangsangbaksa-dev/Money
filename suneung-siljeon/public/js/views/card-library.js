import { $, dayText, esc, today } from '../core/util.js';

const PAGE = 50;

function cardList(fc, inDeck, row) {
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

// 전체 화면을 다시 그리더라도 같은 카드를 편집 중이면 입력한 글과 선택한 덱을 함께 옮깁니다.
export function cardLibrary({ fc, inDeck, dn, deckOpts, now }) {
  const deck = fc.deck, editor = fc.edit && $('.fcedit [data-sv]');
  const row = c => fc.edit?.id === c.id
    ? `<li class="fcedit"><form class="form" data-sv="${esc(c.id)}"><textarea aria-label="앞면" name="front" rows="2" maxlength="200">${esc(c.front)}</textarea><textarea aria-label="뒷면" name="back" rows="2" maxlength="400">${esc(c.back)}</textarea><div class="row"><select name="deck" aria-label="덱">${deckOpts(c.deck)}</select><button type="button" class="btn" data-cx>취소</button><button class="btn pri">저장</button></div></form></li>`
    : `<li><div><b>${esc(c.front)}</b><span>${esc(c.back)}</span><small class="muted">${esc(dn(c.deck))} · ${c.due > today() ? `다음 복습 ${dayText(c.due)}` : now.has(c.id) ? '오늘 복습' : '새 카드 · 내일부터'}${c.reps ? ` · ${esc(c.ivl)}일 간격` : ''}</small></div><button class="link" data-ed="${esc(c.id)}">고치기</button><button class="link danger" data-del="${esc(c.id)}">지우기</button></li>`;
  const { title, ranges, rows, footer } = cardList(fc, inDeck, row);
  const html = `<section class="two">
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

  function bind() {
    const ul = $('.fclist'), ff = $('#fcfind'), page = $('#fcpage'), more = $('#fcmore');
    // 목록 밖으로 밀린 편집 칸은 맨 앞에 두고, 검색 결과 수에는 더하지 않습니다.
    const restore = keep => {
      if (!keep) return;
      const slot = $('li.fcedit', ul);
      if (slot) slot.replaceWith(keep); else ul.prepend(keep);
    };
    if (editor && editor.dataset.sv === fc.edit?.id) restore(editor.closest('li'));
    // 한글을 조합하는 검색 칸은 그대로 두고 목록만 바꿉니다.
    const list = () => {
      const keep = $('li.fcedit', ul), { title, ranges, rows, footer } = cardList(fc, inDeck, row);
      $('#fccount').textContent = title;
      page.hidden = !ranges; page.innerHTML = ranges;
      ul.innerHTML = rows; more.innerHTML = footer;
      restore(keep);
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
