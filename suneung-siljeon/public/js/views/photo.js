import { ask, icon, toast } from '../core/ui.js';
import { $, $$, addDays, circ, dayDiff, dayText, esc, rich, richQ, today } from '../core/util.js';
import { store } from '../core/store.js';
import { addPhotoNote, delPhotoNote, isObj, photoNotes, setPhotoNote } from '../domain/model.js';
import { NOT_READ, PHOTO_SUBJECT, isChoiceAns, normPhotoAns, parsePhoto } from '../domain/photo.js';
import { MK, IMG, aiKey, aiOff, askAI, hash, shrinkImage } from '../services/ai.js';
import { followBox } from '../services/followup.js';
import { sameAns } from '../exam/score.js';
import { accountGuard } from '../lib/account-task.js';

// ── 복습 날짜 (오답노트 하나로) ──
// 채점 기록(st.reviewLog)의 마지막이 '맞음'이면 한 번 맞힌 문항이에요. 다음 복습일에 또 맞혀야 해결이에요
const GAPS = [1, 2, 4, 7];
const reviewLog = () => { const v = store.get('st.reviewLog', []); return Array.isArray(v) ? v.filter(isObj) : []; };
// back: 해결한 문항을 되돌린 표시. 복습 횟수에는 넣지 않아요
export const logReview = (id, ok, back) => store.set('st.reviewLog', [...reviewLog(), { d: today(), ok, id, ...(back ? { back: 1 } : {}) }].slice(-1000));
// { done, gap, due, patch }: 답을 확인한 뒤 무엇을 저장할지. patch는 오답노트 항목에 덮어써요
export function reviewStep(id, w, ok) {
  const tries = Math.max(0, Math.floor(w.tries) || 0), td = today(), gap = GAPS[Math.min(tries, 3)];
  // 기록이 1000개를 넘어 지워졌으면 예전 '오답 복습 큐'(st.review)에서 맞힌 단계를 이어받아요
  const queue = store.get('st.review', {}), old = isObj(queue) && isObj(queue[id]) ? queue[id] : null;
  const last = reviewLog().filter(x => x.id === id).pop() || (old && { ok: +old.s > 0, d: old.last || '' }), had = !!last?.ok;
  const done = ok && had && last.d < td && w.due <= td;
  const due = done || (ok && had) ? w.due : addDays(td, gap);
  logReview(id, ok);
  return { done, gap, due, patch: { tries: tries + 1, ...(done ? { status: 'done', solved: td } : { due }) } };
}
// 잘못 누른 결과 되돌리기: 이 문항의 복습 상태와 방금 남긴 기록을 누르기 전으로 돌려놔요. 그사이 다른 화면에서 바뀌었으면 그대로 둬요
// was: 누르기 전 상태, read·write: 저장된 항목 읽기·쓰기
const STEP = ['status', 'due', 'tries', 'solved', 'own'], stepOf = n => JSON.stringify(STEP.map(k => n?.[k] ?? null));
export function offerUndo({ id, ok, was, read, write, redraw }) {
  const now = stepOf(read()), same = accountGuard(), view = document.body.dataset.view;
  toast(ok ? '맞힘으로 기록했습니다.' : '틀림으로 기록했습니다.', 'noteundo', () => {
    const cur = same() && read(); if (!cur || stepOf(cur) !== now) return toast('복습 결과가 그사이 바뀌어 되돌릴 수 없습니다.');
    const next = { ...cur }; for (const k of STEP) if (was?.[k] === undefined) delete next[k]; else next[k] = was[k];
    write(next);
    const L = reviewLog(), k = L.findLastIndex(x => x.id === id && !x.back && !!x.ok === ok); if (k >= 0) L.splice(k, 1); store.set('st.reviewLog', L);
    if (document.body.dataset.view === view) redraw(); // 그사이 시험이나 다른 화면으로 옮겼으면 그 화면을 덮지 않아요
  });
}
export const okText = s => (s.done ? '정답입니다. 해결로 옮겼습니다.' : `정답입니다. ${dayText(s.due)}에 한 번 더 맞히면 해결로 옮깁니다.`);

// 문제를 보면서 풀 수 있게 사진을 바로 찍어요. 사진은 화면에만 보이고 저장하지 않아요
export const shotHTML = () => `<div class="shot"><label class="btn file" tabindex="0" role="button">${icon('camera')}문제 사진 찍기<input type="file" accept="image/*" hidden></label><span class="pname muted"></span><img class="shotimg" alt="찍은 문제 사진" hidden></div>`;
export function bindShot(card) {
  const inp = $('.shot input[type=file]', card); if (!inp) return null;
  fileKeys(inp);
  inp.onchange = () => {
    const img = $('.shotimg', card), f = inp.files[0];
    if (img.src) URL.revokeObjectURL(img.src);
    img.hidden = !f; if (f) img.src = URL.createObjectURL(f); else img.removeAttribute('src');
    img.onerror = () => { img.hidden = true; };
    $('.pname', card).textContent = f ? '사진 선택 완료' : '';
  };
  return inp;
}

// 사진 고르기 단추는 label이라 키보드로 눌리지 않아요. Enter·Space로도 파일 창을 열어요 (academy-types.js와 같은 방식)
export const fileKeys = inp => {
  const l = inp?.closest('label'); if (!l) return;
  l.onkeydown = e => { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); if (!e.repeat) inp.click(); };
};
// 사진을 못 읽었을 때 다음에 무엇을 하면 되는지까지 알려요 (아이폰 HEIC는 컴퓨터 브라우저가 못 읽는 일이 많아요). 크기 한도는 services/ai.js의 shrinkImage와 같아요
export const badPhoto = f => (f?.size > 30e6 ? '사진이 너무 큽니다. 30MB보다 작은 사진으로 다시 선택해 주세요.' : '사진을 읽을 수 없습니다. JPG나 PNG 사진으로 다시 선택해 주세요.');
// 문항 하나를 끝내 목록을 다시 그려도 다른 문항에 적던 답·고른 사진·커서는 그대로 돌려놔요. 다시 그린 뒤에 부를 함수를 돌려줘요
const cardKey = c => c.dataset.id || c.dataset.pid;
// 접힌 '정리하기' 한 줄. 첫 줄은 어느 시험의 문항인지, 둘째 줄은 이미 적어 둔 것
export const foldHTML = (meta, sum, body) => `<details class="more"><summary><span class="nsum"><small ${meta ? '' : 'hidden'}>${meta}</small><em ${sum ? '' : 'hidden'}>${sum}</em></span><span class="nmore">정리하기</span></summary><div class="nbody">${body}</div></details>`;
export const sumText = w => [w.unit, ...(w.tags || []), w.memo && `메모: ${w.memo}`, w.ai && !w.pid && '해설', w.sim && '비슷한 문제'].filter(Boolean).join(' · ');
export function paintSum(card, w) { const el = $('.nsum em', card); if (!el || !w) return; el.textContent = sumText(w); el.hidden = !el.textContent; }
export function holdTyped() {
  const a = document.activeElement, ac = a?.closest?.('.note');
  const opened = new Set($$('.note').filter(c => $('details.more', c)?.open).map(cardKey)); // 펼쳐 둔 문항은 다시 그려도 그대로
  const held = $$('.note').filter(c => !$('.res', c)?.textContent).map(c => ({ k: cardKey(c), n: $('.retry input', c)?.name, v: $('.retry input', c)?.value, f:$('input[type=file]', c)?.files })).filter(x => x.v || x.f?.length);
  const at = ac && a.name ? { k: cardKey(ac), n: a.name, s: a.selectionStart, e: a.selectionEnd } : null;
  return () => {
    const now = new Map($$('.note').map(c => [cardKey(c), c]));
    for (const k of opened) { const d = now.has(k) && $('details.more', now.get(k)); if (d) d.open = true; }
    if (!held.length && !at) return;
    for (const { k, n, v, f } of held) {
      const c = now.get(k); if (!c) continue;
      const i = $('.retry input', c), p = $('input[type=file]', c);
      if (v && i?.name === n) i.value = v; // 정답을 넣은 카드는 칸이 '답 입력'으로 바뀌어요
      if (f?.length && p) { p.files = f; p.onchange ? p.onchange() : ($('.pname', c).textContent = '사진 선택 완료'); }
    }
    const el = at && now.has(at.k) && $(`[name="${at.n}"]`, now.get(at.k)); if (!el) return;
    el.focus({ preventScroll: true }); try { el.setSelectionRange(at.s, at.e); } catch {}
  };
}

// ───────── 실전쌤: 문제 사진으로 풀이 받기 (수학부터) ─────────
// 사진은 풀이를 만들 때 서버로 한 번 보내고 끝이에요. 오답노트에는 실전쌤이 쓴 글만 남겨요.
export function photoCardHTML() {
  return `<section class="card photocard" id="photocard">
    <div class="ch"><h3 class="mkh"><img src="${MK('base', 128)}" alt="" width="34" height="34">문제 사진으로 풀이 받기</h3><span class="muted">${PHOTO_SUBJECT}만 됩니다</span></div>
    <p class="muted">${PHOTO_SUBJECT} 문제 사진 1장을 올리면 단계별 풀이, 핵심 개념, 비슷한 문제 1개를 받습니다. "풀이 받기"를 누르면 사진을 Google의 AI로 보냅니다. 수능실전에는 저장하지 않지만, Google은 서비스 개선에 쓰거나 사람이 검토할 수 있습니다.</p>
    <div class="airow"><label class="btn file" tabindex="0" role="button">${icon('camera')}문제 사진<input type="file" id="phimg" accept="image/*" hidden></label><span class="muted" id="phname"></span>
      <input id="phmine" inputmode="numeric" maxlength="5" placeholder="내 답(선택)" aria-label="내가 고른 답" style="width:110px">
      <button class="btn ai" id="aiphoto">풀이 받기</button></div>
    <p class="muted" id="phoff" role="status" hidden>지금은 사진 풀이를 받을 수 없습니다. 고른 사진은 그대로 두었습니다. 시험에서 틀린 문항은 채점 화면에서 내 답과 정답을 직접 입력하면 오답노트에 모입니다.</p>
    <div class="aiout" id="phout" hidden></div>
    <div class="aiout simout" id="phsim" hidden></div>
    <div class="airow" id="phbad" hidden><button class="link" id="phbadb">답이 이상함</button><span class="muted" id="phbadn" role="status"></span></div>
    <div class="airow" id="phsave" hidden><span class="muted" id="phnokey" hidden>풀이에서 정답을 못 찾았습니다. 정답을 넣으면 다시 풀기가 켜집니다.</span>
      <input id="phkey" inputmode="decimal" maxlength="8" placeholder="정답(①~⑤·숫자)" aria-label="정답 직접 넣기" style="width:140px" hidden><button class="btn pri" id="phkeep">${icon('notes')}오답노트에 저장</button></div>
  </section>`;
}

// "답이 이상함": 저장해 둔 답을 지우고, 같은 사진을 다시 보낼 때 몇 번째인지(again)를 붙여 서버도 새로 풀게 해요
// 이름이 Draft로 끝나는 키는 계정에 올리지 않아요(lib/account.js). 사진은 남기지 않고 짧은 표시만 둬요
const BAD = 'ai2.photoBadDraft', badMap = () => { const o = store.get(BAD, {}); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; };
const shotKey = image => `${hash(image)}:${image.length}`;
export const photoPayload = (image, mine = '') => { const again = Math.min(9, +badMap()[shotKey(image)] || 0); return { subject: PHOTO_SUBJECT, ...(mine ? { mine } : {}), ...(again ? { again } : {}), ...IMG(image) }; };
export function markPhotoBad(payload) {
  const all = badMap(), k = shotKey(payload.image), cache = store.get('aiCache', {}); all[k] = (+all[k] || 0) + 1;
  const ks = Object.keys(all); while (ks.length > 50) delete all[ks.shift()];
  store.set(BAD, all); delete cache[aiKey('photosolve', payload)]; store.set('aiCache', cache);
}

// 고른 사진 이름·크기 안내. 이름은 textContent로만 넣어서 특수문자가 있어도 안전해요
const photoLabel = f => {
  const chars = Array.from(f.name || '');
  const name = chars.length > 20 ? `${chars.slice(0, 20).join('')}…` : chars.join('');
  const size = f.size < 1048576 ? `${Math.max(1, Math.round(f.size / 1024))}KB` : `${(f.size / 1048576).toFixed(1)}MB`;
  return `${name} (${size}) · 다른 사진을 고르려면 다시 누르세요`;
};

// 이어 물은 것과 답은 풀이 끝에 붙여 같이 남겨요. 너무 길어지면 더 붙이지 않아요
export const addFollow = (ai, q, a) => { const t = `${ai}\n\n**이어서 물은 것**: ${q}\n${a}`; return t.length > 9000 ? ai : t; };
// 풀이를 받는 중에 다른 탭에 다녀오면 화면이 새로 그려져서, 마지막 풀이는 바깥에 둬요
let last = null;
for (const event of ['md-user', 'md-wipe']) addEventListener(event, () => { last = null; });
export function bindPhoto() {
  fileKeys($('#phimg'));
  $('#phimg').onchange = e => { const f = e.target.files[0]; $('#phname').textContent = f ? photoLabel(f) : ''; };
  $('#aiphoto').onclick = async e => {
    const current = accountGuard(), f = $('#phimg').files[0], mine = ($('#phmine')?.value || '').trim();
    if (!f) return toast(`${PHOTO_SUBJECT} 문제 사진을 먼저 골라 주세요`);
    const btn = e.currentTarget; if (btn.dataset.busy) return; btn.dataset.busy = '1'; // 사진 줄이는 동안 연타 막기
    let image; try { image = await shrinkImage(f); } catch { delete btn.dataset.busy; return toast(badPhoto(f)); }
    if (!current() || !btn.isConnected) { delete btn.dataset.busy; return; }
    const sentAs = photoPayload(image, mine), j = await askAI('photosolve', sentAs, btn);
    delete btn.dataset.busy;
    if (current() && $('#phoff')) $('#phoff').hidden = !!j || !aiOff();
    if (!current() || !j?.text || !$('#phout')) return;
    const out = $('#phout'), sim = $('#phsim'), save = $('#phsave'), bad = $('#phbad'), badb = $('#phbadb');
    last = parsePhoto(j.text);
    out.hidden = false; bad.hidden = !last; badb.disabled = false; $('#phbadn').textContent = '';
    badb.onclick = () => { markPhotoBad(sentAs); badb.disabled = true; $('#phbadn').textContent = '표시했습니다. 같은 사진으로 풀이 받기를 다시 누르면 새로 풉니다. 표시는 이 기기에만 저장합니다.'; };
    if (!last) { out.innerHTML = rich(j.text.startsWith(NOT_READ) ? `${NOT_READ}. 문제가 잘 보이게 다시 찍어 주세요.` : j.text); sim.hidden = save.hidden = true; followBox(out, null); return; }
    out.innerHTML = (last.title ? `<b>${esc(last.title)}</b><br>` : '') + rich(last.solve);
    sim.hidden = !last.sim; sim.innerHTML = last.sim ? `<b>비슷한 문제</b><br>${richQ(last.sim)}` : '';
    const cur = last; // 저장한 뒤에 이어 물은 답도 오답노트에 같이 남겨요
    followBox(out, { subject: PHOTO_SUBJECT, topic: cur.title, prev: cur.solve }, (q, a) => { cur.solve = addFollow(cur.solve, q, a); if (cur.id) setPhotoNote(cur.id, { ai: cur.solve }); });
    $('#phnokey').textContent = last.warn ? '풀이의 값과 정답이 서로 다릅니다. 직접 확인한 정답을 넣으면 다시 풀기가 켜집니다.' : '풀이에서 정답을 못 찾았습니다. 정답을 넣으면 다시 풀기가 켜집니다.';
    save.hidden = false; $('#phnokey').hidden = $('#phkey').hidden = !!last.k; $('#phkey').value = ''; const k = $('#phkeep'); k.disabled = false; k.innerHTML = `${icon('notes')}오답노트에 저장`;
  };
  $('#phkeep').onclick = e => {
    if (!last) return;
    const typed = last.k ? '' : $('#phkey').value.trim(), k = last.k || normPhotoAns(typed);
    if (typed && !k) return toast('정답은 ①~⑤나 숫자로 넣어 주세요');
    const id = addPhotoNote({ subject: PHOTO_SUBJECT, title: last.title, k, mc: last.k ? last.mc : isChoiceAns(typed), ai: last.solve, sim: last.sim });
    if (!id) return toast('사진 풀이는 100개까지 보관합니다. 오답노트에서 해결하거나 지운 뒤 다시 저장해 주세요');
    last.id = id; last = null; e.currentTarget.disabled = true; e.currentTarget.textContent = '저장했습니다';
    toast('오답노트의 "사진 풀이"에 넣었습니다');
  };
}

// 오답노트 "사진 풀이" 칸
export function photoNoteCard(w) {
  const dd = dayDiff(w.due), isNum = !(w.mc && /^[1-5]$/.test(w.k)), show = v => (isNum ? esc(v) : circ(v));
  const retry = w.status === 'open' && w.k ? `<div class="retry">${isNum ? `<input name="ans" inputmode="numeric" placeholder="답 입력" aria-label="답"><button class="btn pri" data-chk="">확인</button>`
      : [1, 2, 3, 4, 5].map(v => `<button class="b s" data-try="${v}" aria-label="${v} · 선택">${v}</button>`).join('')}</div>` : w.k ? `<p class="res ok">정답 ${show(w.k)}</p>`
      : w.status === 'open' ? `<div class="retry key"><span class="muted">정답을 넣으면 다시 풀기가 켜집니다</span><input name="key" inputmode="decimal" maxlength="8" placeholder="정답(①~⑤·숫자)" aria-label="정답 넣기"><button class="btn" data-key="">넣기</button></div>` : '<p class="res"></p>';
  return `<article class="card note ${w.status === 'open' ? (dd <= 0 ? 'is-due' : 'is-open') : 'is-done'}" data-pid="${esc(w.id)}">
    <p class="nfrom"><b>${esc(w.title || '실전쌤 풀이')}</b> ${dayText(w.date)} 사진 문제${w.tries ? `, ${w.tries}번 다시 풂` : ''}</p>
    <div class="nwrap"><div class="nmain"><div class="nh nno"><span class="qn">${icon('camera')}</span><b>${esc(w.subject)}<i class="vh"> 사진 문제</i></b></div>${retry}${w.status === 'open' ? `<span class="due ${dd <= 0 ? 'now' : ''}">${dd < 0 ? '복습 밀림' : dd === 0 ? '오늘 복습' : `${dd}일 뒤`}</span>` : '<span class="due ok">해결</span>'}</div>
    ${w.status === 'open' ? '<p class="res" role="status"></p>' + shotHTML() : ''}
    ${foldHTML('', esc(sumText({ ...w, pid: 1 })), `
    <details class="sol"><summary>실전쌤 풀이 보기</summary><div class="aiout">${rich(w.ai)}</div></details>
    ${w.sim ? `<div class="aiout simout"><b>비슷한 문제</b><br>${richQ(w.sim)}</div>` : ''}
    <label class="memo">메모 <textarea name="memo" rows="2" placeholder="어디서 막혔는지, 다음엔 어떻게 풀지" maxlength="400">${esc(w.memo)}</textarea></label>
    <div class="row nfoot"><button class="link" data-toggle="1">${w.status === 'open' ? '풀지 않고 해결로 옮기기' : '다시 풀 문항으로 되돌리기'}</button><button class="link danger" data-del="1">지우기</button></div>`)}</div>
  </article>`;
}

// 누른 버블을 사인펜으로 칠하거나(정답), 빨갛게 흔들어요(오답)
export function inkAnswer(card, b, ok) {
  if (b.dataset.try === undefined) return;
  $$('[data-try]', card).forEach(x => x.classList.remove('on', 'miss'));
  void b.offsetWidth; b.classList.add(ok ? 'on' : 'miss');
}

// 맞힌 카드는 잠깐 뒤에 목록에서 정리해요. 그 카드에 글을 적는 중이면 다 적고 나올 때까지 기다리고,
// 다시 그린 뒤에도 보고 있던 카드가 같은 자리에 있게 맞춰요. then에는 그사이 손으로 스크롤했는지와 쓰던 카드를 알려 줘요
export function afterSolved(card, rerender, then) {
  const y0 = scrollY;
  setTimeout(function run() {
    if (!card.isConnected) return;
    const a = document.activeElement;
    if (a?.matches?.('.note.solved input, .note.solved textarea')) return a.addEventListener('blur', () => setTimeout(run, 300), { once: true });
    const on = a?.closest?.('.note'), moved = Math.abs(scrollY - y0) > 4;
    const anchor = on && !on.classList.contains('solved') ? on : $$('.note:not(.solved)').find(c => c.getBoundingClientRect().top >= 0);
    const key = anchor && cardKey(anchor), top = anchor?.getBoundingClientRect().top;
    rerender();
    const kept = key && $$('.note').find(c => cardKey(c) === key);
    if (kept) scrollBy({ top: kept.getBoundingClientRect().top - top, behavior: 'instant' });
    then?.({ on, moved });
  }, 1200);
}

let acted = -Infinity;
export function bindPhotoNotes(rerender) {
  const all = photoNotes(); acted = -Infinity;
  $$('[data-pid]').forEach(card => {
    const id = card.dataset.pid, it = all.find(w => w.id === id); if (!it) return;
    bindShot(card);
    // 다른 탭이나 기기에서 먼저 복습한 문제를 한 번 더 세면 간격이 두 단계 뛰어요
    const read = () => photoNotes().find(w => w.id === id), changed = () => {
      const n = read(); if (n && n.status === it.status && n.tries === it.tries && n.due === it.due && n.k === it.k) return false;
      if (card.isConnected) { rerender(); toast('다른 화면에서 복습 기록이 바뀌었습니다. 현재 문항을 다시 확인해 주세요.'); } return true;
    };
    card.oninput = e => { if (e.target.name === 'memo') { setPhotoNote(id, { memo: e.target.value }); paintSum(card, { ...it, memo: e.target.value, pid: 1 }); } };
    // 저장해 둔 풀이를 펼치면 그 아래에서도 이어 물을 수 있어요
    const sol = $('details.sol', card), solOut = sol && $('.aiout', sol);
    if (sol) sol.ontoggle = () => { if (sol.open && it.ai && !$('.aifollow', sol)) followBox(solOut, { subject: it.subject, topic: it.title, prev: it.ai }, (q, a) => { it.ai = addFollow(it.ai, q, a); setPhotoNote(id, { ai: it.ai }); }); };
    card.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.try || b.dataset.chk !== undefined) {
        if (card.dataset.busy || card.classList.contains('solved')) return;
        const raw = b.dataset.try ?? $('input[name=ans]', card).value.trim(), v = normPhotoAns(raw) || raw;
        if (!v) { const r0 = $('.res', card); r0.className = 'res no'; r0.textContent = '답을 넣어 주세요.'; return; }
        if (changed()) return;
        const was = read();
        card.dataset.busy = '1'; setTimeout(() => { delete card.dataset.busy; }, 800);
        const ok = sameAns(v, it.k);
        inkAnswer(card, b, ok);
        const step = reviewStep(id, it, ok);
        setPhotoNote(id, step.patch); it.tries = step.patch.tries; if (step.done) it.status = 'done'; else it.due = step.due;
        offerUndo({ id, ok, was, read, write: n => setPhotoNote(id, { ...n, solved: n.solved ?? '' }), redraw: rerender });
        const res = $('.res', card); res.className = `res ${ok ? 'ok' : 'no'}`;
        res.innerHTML = ok ? okText(step) : `오답입니다. 정답은 ${it.mc && /^[1-5]$/.test(it.k) ? circ(it.k) : esc(it.k)}입니다. ${step.gap}일 뒤에 다시 나옵니다.`;
        if (ok) { card.classList.add('solved'); afterSolved(card, rerender); }
      }
      if (b.dataset.key !== undefined) {
        const raw = $('input[name=key]', card).value, k = normPhotoAns(raw);
        if (!k) { const res = $('.res', card); res.className = 'res no'; res.textContent = '정답은 ①~⑤나 숫자로 넣어 주세요.'; return; }
        setPhotoNote(id, { k, mc: isChoiceAns(raw) }); rerender(); return;
      }
      if (b.dataset.toggle) {
        if (e.detail && performance.now() - acted < 400) return; // 두 번 누르면 그 자리에 올라온 다음 문제까지 옮겨져요
        if (changed()) return;
        if (it.status !== 'open') logReview(id, false, true); // 되돌리면 처음부터
        setPhotoNote(id, it.status === 'open' ? { status: 'done', solved: today() } : { status: 'open', solved: '' }); rerender(); acted = performance.now();
      }
      if (b.dataset.del && await ask('이 사진 풀이를 오답노트에서 지우시겠습니까?', '지우기')) { delPhotoNote(id); rerender(); }
    };
  });
}
