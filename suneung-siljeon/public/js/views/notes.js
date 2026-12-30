import { workbookEntry } from './workbook-entry.js';
import {memoDrafts,rememberMemoDraft,forgetMemoDraft,memoDraftScope,draftField,noteEditIdentity,noteEditValue,bindUnitDraft} from '../lib/note-memo-recovery.js';
import { accountGuard } from '../lib/account-task.js';
import { store } from '../core/store.js';
import { ask, icon, pageTitle, toast } from '../core/ui.js';
import { $, $$, app, circ, dayDiff, dayText, esc, richQ, today } from '../core/util.js';
import { isObj, photoNotes, readNote, setNote, writeNote, wrongItems, currentWrongItem } from '../domain/model.js';
import { IMG, askAI, shrinkImage } from '../services/ai.js';
import { followBox } from '../services/followup.js';
import { TAGS, cleanTags, renderTagPicker } from '../widgets/stats.js';
import { sameAns } from '../exam/score.js';
import { afterSolved, badPhoto, bindPhotoNotes, bindShot, foldHTML, holdTyped, inkAnswer, logReview, offerUndo, okText, paintSum, photoNoteCard, reviewStep, shotHTML, sumText } from './photo.js';

// ───────── 오답노트 ─────────
const memoValue = w => noteEditValue(w, 'memo'), memoIdentity = noteEditIdentity, currentMemoItem = currentWrongItem;
// 단원이 쌓여도 첫 문항이 화면 밖으로 밀리지 않게 합니다.
function noteFilter(key, title, values, selected, counts) {
  if (!values.length) return '';
  const all = key === 't' ? '' : '전체';
  return `<select data-filter="${key}" aria-label="${title}">${[all, ...values].map(v =>
    `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${v === all ? '전체 ' + title : esc(v)}${counts ? ' ' + counts[v] : ''}</option>`).join('')}</select>`;
}
function emptyNotes(all, open, done, st, photos, td) {
  const action = (title, label, next, detail = '') => `<div class="card empty note-next" tabindex="-1">
    ${detail ? `<p>${detail}</p>` : ''}<h2>${title}</h2><button class="btn pri" data-next="${next}">${label}</button></div>`;
  // 필터 밖에 오늘 풀 문제가 남아 있으면 내일 일정보다 먼저 안내합니다.
  const remaining = all.filter(w => w.status === 'open' && w.due <= td).length;
  if (st !== 'done' && remaining) return action(`오늘 복습 ${remaining}문항`, '전체에서 풀기', 'today', '선택한 조건에 오늘 풀 문항이 없습니다.');
  if (st === 'due' && open.length) {
    const next = open.reduce((d, w) => d < w.due ? d : w.due, open[0].due);
    const group = open.filter(w => w.due === next), subject = group[0].rec.subject;
    const name = group.every(w => w.rec.subject === subject) ? esc(subject) : '오답';
    const date = dayText(next) + (dayDiff(next) === 1 ? ' (내일)' : '');
    return action(`${name} ${group.length}문항`, '미리 풀기', 'open', `다음 복습 · ${date}`);
  }
  if (st === 'done' && open.length) return action('아직 해결한 문항이 없습니다.', '오답 다시 풀기', 'open');
  if (photos.length) {
    const active = photos.filter(w => w.status === 'open').length;
    return action(active ? `사진 풀이 ${active}문항` : `해결한 사진 풀이 ${photos.length}문항`, '사진 풀이 보기', 'photo');
  }
  return action(`해결한 오답 ${done}문항`, '해결 문항 보기', 'done');
}
const PAGE = 30; let shown = PAGE, shownFor = '', acted = -Infinity; // 한 번에 그리는 카드 수. 많으면 휴대폰에서 느려서 나눠 보여 줘요
// 답 버튼에 바로 초점을 주면 스페이스 연타가 다음 문항의 답으로 기록됩니다.
function focusNote(card, preventScroll = true) {
  if (card) { card.tabIndex = -1; card.focus({ preventScroll }); }
}
export function notes(options) {
  const putBack = holdTyped(); acted = -Infinity;
  const all = wrongItems(), byId = new Map(all.map(w => [w.id, (w.tags = cleanTags(w.tags), w)])); // 태그는 여기서 한 번만 읽어요
  const subs = [...new Set(all.map(w => w.rec.subject))];
  const f0 = options?.filter ?? (options?.dueToday ? null : store.get('noteF', null)), f = { s: '전체', u: '전체', st: 'due', ...(isObj(f0) ? f0 : {}) }, td = today();
  const ph = photoNotes(), phOpen = ph.filter(w => w.status === 'open').length;
  if (!['due', 'open', 'done', 'photo'].includes(f.st) || (f.st === 'photo' && !ph.length)) f.st = 'due';
  const fr = f.r == null ? null : all.find(w => String(w.rec.id) === String(f.r))?.rec;
  if (!fr) delete f.r;
  if (fr || !subs.includes(f.s)) f.s = '전체';
  const inSubject = all.filter(w => fr ? w.rec.id === fr.id : f.s === '전체' || w.rec.subject === f.s);
  const subUnits = [...new Set(inSubject.map(w => w.unit).filter(Boolean))];
  if (!subUnits.includes(f.u)) f.u = '전체';
  const inUnit = f.u === '전체' ? inSubject : inSubject.filter(w => w.unit === f.u);
  const tagN = Object.fromEntries(TAGS.map(t => [t, 0]));
  inUnit.forEach(w => w.tags.forEach(t => tagN[t]++));
  const tagList = TAGS.filter(t => tagN[t]);
  if (!tagList.includes(f.t)) delete f.t;
  const scoped = f.t ? inUnit.filter(w => w.tags.includes(f.t)) : inUnit;
  const open = scoped.filter(w => w.status === 'open'), due = open.filter(w => w.due <= td);
  const list = f.st === 'done' ? scoped.filter(w => w.status === 'done').reverse()
    : (f.st === 'due' ? due : open).sort((a, b) => a.due.localeCompare(b.due));
  const fk = JSON.stringify([f.s, f.u, f.t, f.r, f.st]); if (fk !== shownFor) { shownFor = fk; shown = PAGE; }
  const units = [...new Set(all.map(w => w.unit).filter(Boolean))], doneN = scoped.length - open.length;
  const tabs = [['due', '오늘 복습', due.length], ['open', '미해결', open.length], ['done', '해결', doneN]];
  if (ph.length) tabs.push(['photo', '사진 풀이', phOpen]);
  const showSubs = !fr && subs.length > 1;
  const selects = (showSubs && subs.length > 3 ? noteFilter('s', '과목', subs, f.s) : '') +
    (subUnits.length === 1 && inSubject.every(w => w.unit) ? '' : noteFilter('u', '단원', subUnits, f.u)) +
    noteFilter('t', '유형', tagList, f.t, { ...tagN, '': inUnit.length });
  app.innerHTML = pageTitle('오답노트') + workbookEntry('notes') + '<section id="note-memo-recovery" class="card" hidden></section>' +
  (all.length || ph.length ? `
  <div class="seg">${tabs.map(([value, title, count]) => `<button data-st="${value}" class="${f.st === value ? 'on' : ''}" aria-pressed="${f.st === value}">${title} ${count}</button>`).join('')}</div>
  ${f.st === 'photo' ? `<div class="nlist">${[...ph].sort((a, b) => (a.status === b.status ? b.date.localeCompare(a.date) : a.status === 'open' ? -1 : 1)).map(photoNoteCard).join('')}</div>` : `
  ${fr ? `<div class="chips"><button class="chipb on" id="nf-r" aria-label="시험 하나만 보기 해제">${dayText(fr.date)} ${esc(fr.subject)} 시험만 ✕</button></div>` : ''}
  ${showSubs && subs.length <= 3 ? `<div class="chips" role="group" aria-label="과목">${['전체', ...subs].map(s => `<button class="chipb ${s === f.s ? 'on' : ''}" data-s="${esc(s)}" aria-pressed="${s === f.s}">${esc(s)}</button>`).join('')}</div>` : ''}
  ${selects ? `<div class="note-filters">${selects}</div>` : ''}
  ${options?.filter && f.st === 'open' && open.length && open[0].due > td && open[0].due !== open.at(-1).due ? '<p class="muted">복습일이 가까운 문항부터 표시합니다.</p>' : ''}
  <datalist id="units">${units.map(u => `<option value="${esc(u)}">`).join('')}</datalist>
  <div class="nlist">${list.length ? list.slice(0, shown).map(noteCard).join('') + (list.length > shown ? `<button class="btn" id="nmore">${Math.min(PAGE, list.length - shown)}개 더 보기 · 남은 ${list.length - shown}개</button>` : '') : emptyNotes(all, open, doneN, f.st, ph, td)}</div>`}`
  : `<div class="card empty"><div class="emoji" aria-hidden="true">${icon('notes')}</div><p>시험을 치르고 채점하면 틀린 문항이 여기에 모입니다.</p><button class="btn pri" data-go="setup">시험 보러 가기</button></div>`);
  function choose(field, value) {
    if (field === 's') f.u = '전체';
    if (value) f[field] = value; else delete f[field];
    if (options?.dueToday || options?.filter) notes({ filter: f });
    else { store.set('noteF', f); notes(); }
    ($(`[data-filter="${field}"], [data-${field}].on`) || $('[data-st].on'))?.focus({ preventScroll: true });
  }
  $$('[data-st]').forEach(b => b.onclick = () => choose('st', b.dataset.st));
  $$('[data-s]').forEach(b => b.onclick = () => choose('s', b.dataset.s));
  $$('.note-filters select').forEach(s => s.onchange = () => choose(s.dataset.filter, s.value));
  function continueReview(view) {
    notes(view);
    focusNote($('.nlist .note, .note-next'), false);
  }
  const next = $('.note-next button');
  if (next) next.onclick = () => {
    const to = next.dataset.next;
    // 바로가기는 다음 방문의 탭과 필터를 바꾸지 않습니다.
    continueReview({ filter: to === 'today' ? { st: 'due' } : to === 'clear' ? { st: f.st } : { ...f, st: to } });
  };
  const nm = $('#nmore'); if (nm) nm.onclick = () => { const at = shown; shown += PAGE; notes(options); focusNote($$('.nlist .note')[at]); };
  const nfr = $('#nf-r'); if (nfr) nfr.onclick = () => choose('r');
  putBack();
  const recoveryOwner=accountGuard();
  function renderMemoRecovery(){
    const box=$('#note-memo-recovery');if(!box||!recoveryOwner())return;
    const drafts=memoDrafts();box.hidden=!drafts.length;
    box.innerHTML=drafts.length?`<h3>저장하지 못한 ${drafts.some(d=>draftField(d)==='unit')?'메모·단원':'메모'}</h3><p class="muted">다른 화면에서 입력이 바뀌었거나 저장하지 못했습니다. 현재 입력은 덮어쓰지 않았습니다. 복구할 글을 확인해 주세요.</p>${drafts.map(d=>{
      const field=draftField(d),kind=field==='unit'?'단원':'메모',current=currentMemoItem(d.recordId,d.noteId),matches=!!d.identity&&memoIdentity(current)===d.identity,scope=memoDraftScope(d);
      const location=scope==='device'?'이 기기에만 복구 글 저장됨 (계정 동기화 안 됨)':scope==='tab'?'이 탭에만 임시 보관 중입니다. 탭을 닫으면 사라질 수 있으니 닫기 전에 복사하거나 저장을 다시 시도하세요.':'메모리에만 임시 보관 중입니다. 새로고침하거나 탭을 닫기 전에 복사하거나 저장을 다시 시도하세요.';
      return `<div class="card"><b>${esc(d.label)} · ${kind}</b><p class="muted" data-memo-scope="${scope}" ${scope==='device'?'':'role="status"'}>${location}</p><p data-memo-copy-text="${esc(d.id)}" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(d.text||`(${kind} 비우기)`)}</p>${matches?`<p class="muted">현재 저장된 ${kind}: ${esc(noteEditValue(current,field)||'(없음)')}</p>`:'<p class="muted">현재 문항 정보가 바뀌었거나 없어 자동으로 연결할 수 없습니다.</p>'}<div class="row">${matches?`<button class="btn" data-memo-apply="${esc(d.id)}">이 ${kind}${field==='unit'?'으로':'로'} 저장</button>`:''}${d.text?`<button class="btn" data-memo-copy="${esc(d.id)}">복사</button>`:''}<button class="link" data-memo-discard="${esc(d.id)}">복구 글 지우기</button></div></div>`;
    }).join('')}`:'';
    $$('[data-memo-apply],[data-memo-discard],[data-memo-copy]',box).forEach(b=>b.onclick=async()=>{
      const d=memoDrafts().find(x=>x.id===(b.dataset.memoApply||b.dataset.memoDiscard||b.dataset.memoCopy));if(!d||!recoveryOwner())return;
      if(b.dataset.memoCopy){
        try{await navigator.clipboard.writeText(d.text);if(recoveryOwner())toast('복사했습니다. 별도 메모장에 붙여 넣어 보관해 주세요.');}
        catch{if(!recoveryOwner()||!box.isConnected)return;
          const el=$$('[data-memo-copy-text]',box).find(x=>x.dataset.memoCopyText===d.id),selection=window.getSelection();
          if(el&&selection){const range=document.createRange();range.selectNodeContents(el);selection.removeAllRanges();selection.addRange(range);}
          toast('자동 복사를 하지 못했습니다. 복구 글을 직접 선택해 복사해 주세요.');}
        return;
      }
      if(b.dataset.memoDiscard){
        if(await ask('이 복구 글을 지우시겠습니까?','지우기')&&recoveryOwner()){if(!forgetMemoDraft(d))toast('복구 글이 바뀌었습니다. 다시 확인해 주세요.');renderMemoRecovery();}return;
      }
      const field=draftField(d),kind=field==='unit'?'단원':'메모',item=currentMemoItem(d.recordId,d.noteId),before=noteEditValue(item,field);
      if(!d.identity||memoIdentity(item)!==d.identity||before===null)return renderMemoRecovery();
      if(before!==d.text&&!await ask(`현재 저장된 ${kind}: ${before||'(없음)'}\n이 ${kind}${field==='unit'?'을':'를'} 복구 글로 바꾸시겠습니까?`,'바꾸기'))return;
      const current=currentMemoItem(d.recordId,d.noteId);
      if(!recoveryOwner()||!box.isConnected||memoIdentity(current)!==d.identity||noteEditValue(current,field)!==before||JSON.stringify(memoDrafts().find(x=>x.id===d.id))!==JSON.stringify(d)){if(recoveryOwner()&&box.isConnected)renderMemoRecovery();return toast('문항 또는 저장된 글이 그사이 바뀌었습니다. 복구 글은 유지됩니다.');}
      if(!setNote(d.noteId,{[field]:d.text},{durable:true}))return toast(`${kind}${field==='unit'?'을':'를'} 저장하지 못했습니다. 복구 글은 유지됩니다.`);
      forgetMemoDraft(d);notes(options);toast(`${kind}${field==='unit'?'을':'를'} 저장했습니다.`);
    });
  }
  renderMemoRecovery();
  if (f.st === 'photo') return bindPhotoNotes(() => notes(options));
  $$('[data-tags]').forEach(el => renderTagPicker(el, el.dataset.tags, byId.get(el.dataset.tags)?.tags));
  $$('.note').forEach(card => {
    const id = card.dataset.id, it = byId.get(id), noKey = String(it?.k) === '?', ownerCurrent=accountGuard();
    const storedItem=()=>{
      if(!ownerCurrent())return null;
      const records=store.get('records',[]);
      const rec=Array.isArray(records)?records.find(r=>isObj(r)&&String(r.id)===String(it.rec.id)):null;
      return rec?wrongItems([rec]).find(w=>w.id===id):null;
    };
    const freshItem=()=>card.isConnected?storedItem():null;
    const sameQuestion=w=>!!w&&String(w.k)===String(it.k)&&String(w.a)===String(it.a)&&w.short===it.short;
    const sameReview=w=>sameQuestion(w)&&w.status===it.status&&w.tries===it.tries&&w.due===it.due;
    const refreshIfStale=()=>{
      if(ownerCurrent()&&card.isConnected){notes(options);toast('다른 화면에서 복습 기록이 바뀌었습니다. 현재 문항을 다시 확인해 주세요.');}
    };
    let expectedMemo=memoValue(it),activeDraft=null;const identity=memoIdentity(it);
    const unit=$('input[name=unit]',card);if(unit)bindUnitDraft(unit,{item:it,recordId:String(it.rec.id),noteId:id,read:()=>currentWrongItem(String(it.rec.id),id),write:text=>setNote(id,{unit:text},{durable:true}),update:()=>{renderMemoRecovery();paintSum(card,freshItem());},warn:toast});
    card.oninput = e => {
      if(e.target.name!=='memo'||!ownerCurrent()||!card.isConnected)return;
      const text=e.target.value,item=currentMemoItem(String(it.rec.id),id),remote=memoValue(item);
      if(memoIdentity(item)===identity&&remote!==null&&(remote===text||remote===expectedMemo&&setNote(id,{memo:text},{durable:true}))){
        expectedMemo=text;
        if(activeDraft){const saved=memoDrafts().find(d=>d.id===activeDraft);if(saved)forgetMemoDraft(saved);activeDraft=null;renderMemoRecovery();}
        paintSum(card,freshItem());return;
      }
      const was=activeDraft;
      activeDraft=rememberMemoDraft(activeDraft,{identity,noteId:id,recordId:String(it.rec.id),label:`${it.rec.subject} ${it.q}번`,text});
      renderMemoRecovery();if(!was){const pending=memoDrafts().find(d=>d.id===activeDraft);toast(memoDraftScope(pending)==='device'?'메모를 덮어쓰지 않았습니다. 복구 글을 이 기기에 보관했습니다.':'메모를 덮어쓰지 않았습니다. 임시 복구 글을 닫기 전에 복사해 주세요.');}
    };
    $('details.more',card).ontoggle=()=>paintSum(card,freshItem()); // 태그를 고르고 접으면 요약에 반영
    const photo = bindShot(card);
    const ansIn = $('input[name=ans]', card); if (ansIn) ansIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-chk]', card)?.click(); } };
    card.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.try || b.dataset.chk !== undefined || b.dataset.self) {
        if(card.dataset.busy||card.classList.contains('solved'))return;
        const latest=freshItem();
        if(!sameReview(latest))return refreshIfStale();
        const self = b.dataset.self, v = self ?? b.dataset.try ?? $('input[name=ans]', card).value.trim(); if (latest.status === 'done') return; if (!v) return toast('답을 먼저 적어 주세요');
        card.dataset.busy = 1; setTimeout(() => delete card.dataset.busy, 800);
        const ok = self ? self === '1' : sameAns(v, it.k); // 정답을 모르는 문항(틀린 번호만 채점)은 시험지에서 다시 풀고 직접 표시해요
        const was = readNote(id), step = reviewStep(id, latest, ok);
        setNote(id, step.patch);
        offerUndo({ id, ok, was, read: () => readNote(id), write: n => writeNote(id, n), redraw: () => notes(options) });
        it.tries=step.patch.tries;if(step.done)it.status='done';else it.due=step.due;
        inkAnswer(card, b, ok);
        const res = $('.res', card); res.className = `res ${ok ? 'ok' : 'no'}`;
        res.innerHTML = self ? (step.done ? '해결로 옮겼습니다.' : ok ? `${dayText(step.due)}에 한 번 더 맞히면 해결로 옮깁니다.` : `${step.gap}일 뒤에 다시 나옵니다.`) : ok ? okText(step) : `오답입니다. 정답은 ${circ(it.k, it.short)}입니다. ${step.gap}일 뒤에 다시 나옵니다.`;
        if (!ok) {
          const badge = $('.due', card), left = due.filter(w => w.status === 'open' && w.due <= td).length;
          badge.textContent = `${step.gap}일 뒤`; badge.classList.remove('now');
          card.classList.replace('is-due', 'is-open');
          $('[data-st="due"]').textContent = `오늘 복습 ${left}`;
          // 틀린 문항의 답을 바로 가리지 않습니다. 다시 시도하거나 일정으로 넘어갈 수 있습니다.
          if (f.st === 'due' && !left) {
            const schedule = document.createElement('button');
            schedule.className = 'link'; schedule.textContent = '다음 복습 보기';
            schedule.onclick = () => { if (ownerCurrent() && card.isConnected) continueReview(options); };
            res.append(' ', schedule);
          }
        } else {
          card.classList.add('solved');
          const ids = $$(f.st === 'due' ? '.note.is-due' : '.note.is-due, .note.is-open').map(c => c.dataset.id), i = ids.indexOf(id), nid = ids[i + 1] || ids[i - 1];
          afterSolved(card, () => notes(options), ({ on, moved }) => {
            if (on && on !== card) return; // 벌써 다른 문항을 풀고 있으면 커서와 화면을 옮기지 않아요
            const nx = $$('article.note').find(c => c.dataset.id === nid) || $('.note.is-due');
            if (!nx) { if (!moved) focusNote($('.note-next')); return; }
            if (moved) return; // 손으로 다른 곳을 보고 있으면 그대로 둬요
            nx.scrollIntoView({ block: 'center', behavior: 'smooth' });
            focusNote(nx);
          });
        }
      }
      if (b.dataset.toggle) {
        if (e.detail && performance.now() - acted < 400) return; // 두 번 누르면 그 자리에 올라온 다음 문항까지 옮겨져요
        if(!sameReview(freshItem()))return refreshIfStale();
        if (it.status !== 'open') logReview(id, false, true); // 되돌리면 처음부터
        setNote(id, it.status === 'open' ? { status: 'done', solved: today() } : { status: 'open', solved: '' }); notes(options); acted = performance.now();
      }
      const similar = !!b.dataset.sim;
      if ((!similar && !b.dataset.ai) || b.dataset.busy) return;
      b.dataset.busy = '1';
      try {
        const unit = $('[name=unit]', card).value.trim(), current = accountGuard();
        let image = null;
        if (photo.files[0]) { try { image = await shrinkImage(photo.files[0]); } catch { return toast(badPhoto(photo.files[0])); } }
        if (!current() || !sameQuestion(freshItem())) return;
        if (similar && !image && !unit) return toast('문제 사진을 찍거나 단원을 입력해 주세요.');
        const detail = similar ? { short: !!it.short }
          : { mine: noKey && it.a === '-' ? '모름' : String(it.a), answer: noKey ? '모름' : String(it.k), memo: $('[name=memo]', card).value };
        const j = await askAI(similar ? 'similar' : 'explain', { subject: it.rec.subject, choice: it.rec.choice || '', q: it.q, unit, ...detail, ...IMG(image) }, b);
        // 기다리는 동안 다른 문항을 풀면 목록을 다시 그려 이 카드가 떨어져 나가요. 받은 답은 저장하고 새로 그린 카드에 보여 줘요
        if (!j?.text || !current() || !sameQuestion(storedItem())) return;
        setNote(id, { [similar ? 'sim' : 'ai']: j.text });
        const now = card.isConnected ? card : $$('article.note').find(c => c.dataset.id === id), out = now && $(similar ? '.simout' : '.aiout', now);
        if (!out) { if (document.body.dataset.view !== 'exam') toast(`${it.rec.subject} ${it.q}번의 ${similar ? '비슷한 문제' : '실전쌤 해설'}: 오답노트에 저장했습니다.`); return; }
        out.hidden = false; out.innerHTML = richQ(j.text);
        if (!similar) followBox(out, { subject: it.rec.subject, topic: `${it.q}번 문항, 단원 ${unit || '모름'}`, prev: j.text });
      } finally { delete b.dataset.busy; }
    };
  });
}
export function noteCard(w) {
  const noKey = String(w.k) === '?', isNum = w.short || !/^[1-5]$/.test(String(w.k)), dd = dayDiff(w.due), title = String(w.rec.title || '');
  const from = [title.includes(w.rec.date) ? '' : dayText(w.rec.date), `${w.q}번`, w.tries ? `${w.tries}번 다시 풂` : ''].filter(Boolean).join(', ');
  return `<article class="card note ${w.status === 'open' ? (dd <= 0 ? 'is-due' : 'is-open') : 'is-done'}" aria-label="${esc(w.rec.subject)} ${esc(w.q)}번 · ${esc(dayText(w.rec.date))}" data-id="${esc(w.id)}">
    <p class="nfrom"><b>${esc(title || w.rec.subject + ' 시험')}</b> ${esc(from)}</p>
    <div class="nwrap"><div class="nmain"><div class="nh nno"><span class="qn" aria-hidden="true">${esc(w.q)}</span><b>${esc(w.rec.subject)}<i class="vh"> ${esc(w.q)}번</i></b></div>
    ${w.status === 'open' && noKey ? '<div class="retry key nokey"><span class="muted">정답이 입력되지 않은 문항</span><button class="btn" data-self="0">또 틀림</button><button class="btn" data-self="1">다시 맞힘</button></div>'
      : w.status === 'open' ? `<div class="retry">${isNum ? `<input name="ans" inputmode="numeric" placeholder="답 입력" aria-label="답"><button class="btn pri" data-chk="">확인</button>`
      : [1,2,3,4,5].map(v => `<button class="b s" data-try="${v}" aria-label="${v} · 선택">${v}</button>`).join('')}</div>`
      : `<p class="res ok">${noKey ? '해결한 문항' : `정답 ${circ(w.k, w.short)} · 처음 낸 답 ${circ(w.a, w.short)}`}</p>`}
    ${w.status === 'open' ? `<span class="due ${dd <= 0 ? 'now' : ''}">${dd < 0 ? '복습 밀림' : dd === 0 ? '오늘 복습' : `${dd}일 뒤`}</span>` : '<span class="due ok">해결</span>'}</div>
    ${w.status === 'open' ? '<p class="res" role="status"></p>' : ''}
    ${w.status === 'open' ? shotHTML() : ''}
    ${foldHTML('', esc(sumText(w)), `
    <label class="unit">단원 <input name="unit" list="units" value="${esc(w.unit)}" placeholder="예: 수열의 극한" maxlength="30"></label>
    <div class="tagbox" data-tags="${esc(w.id)}"></div>
    <label class="memo">메모 <textarea name="memo" rows="2" placeholder="왜 틀렸는지, 다음엔 어떻게 풀지" maxlength="400">${esc(w.memo)}</textarea></label>
    <div class="airow">${w.status === 'open' ? '' : shotHTML()}<button class="btn ai" data-ai="1" title="문제 사진을 찍으면 단계별 풀이까지 받습니다">실전쌤 해설</button><button class="btn ai" data-sim="1">${icon('spark')}비슷한 문제</button></div>
    <div class="aiout" ${w.ai ? '' : 'hidden'}>${richQ(w.ai)}</div>
    <div class="aiout simout" ${w.sim ? '' : 'hidden'}>${richQ(w.sim)}</div>
    <div class="nfoot"><button class="link" data-toggle="1">${w.status === 'open' ? '풀지 않고 해결로 옮기기' : '다시 풀 문항으로 되돌리기'}</button></div>`)}</div>
  </article>`;
}
