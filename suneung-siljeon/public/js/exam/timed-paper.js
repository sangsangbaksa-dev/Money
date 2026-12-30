import { toast } from '../core/ui.js';
import { store } from '../core/store.js';
import { accountGuard } from '../lib/account-task.js';
import { openWorkbookPdf } from '../lib/workbook-paper.js';
import { availablePdfs, pickStoredPdf, recentPdf, attachTimedPdf, keepTimedPdf, timedOriginal, timedPaperMember } from '../lib/timed-paper.js';
import { selectedCourse } from '../lib/recent-paper.js';
import { required } from '../lib/account.js';
import { rawRecordLedger } from '../lib/exam-record.js';

const readLedger=()=>rawRecordLedger(store);

export const timedPaperHtml = `
  <details class="timed-paper" id="timed-paper">
    <summary><span>문제지 PDF</span><small data-pdf-heading>선택 사항</small></summary>
    <div class="tp-body">
      <div data-pdf-mode hidden>
        <p>한 교시를 골라 화면 OMR로 응시하면 문제지를 함께 볼 수 있습니다.</p>
        <button class="btn" type="button" data-pdf-enable>한 교시 · 화면 OMR로 바꾸기</button>
        <button class="link" type="button" data-pdf-off hidden>PDF 없이 연습</button>
      </div>
      <div data-pdf-on hidden>
        <p data-pdf-prep>문제지를 고르세요. 정답은 시험이 끝난 뒤 입력합니다.</p>
        <input type="file" hidden accept=".pdf,application/pdf" aria-label="문제지 PDF 선택">
        <div class="tp-buttons"><button type="button" class="btn" data-pdf-pick>PDF 선택</button>
          <button type="button" class="btn" data-pdf-recent hidden>최근 실전 PDF 사용</button>
          <button type="button" class="link" data-pdf-skip hidden>PDF 없이 연습</button></div>
        <div class="tp-saved" hidden>
          <select aria-label="기기에 있는 문제지"></select>
          <button type="button" class="btn" data-pdf-use>이 파일 사용</button>
        </div>
        <div class="tp-selection" hidden>
          <strong data-pdf-file></strong>
          <button type="button" class="link" data-pdf-clear>선택 해제</button>
        </div>
        <button type="button" class="btn" hidden data-pdf-confirm>바꾼 과목에 이 파일 사용</button>
        <button type="button" class="link" hidden data-pdf-layout></button>
        <label class="tp-keep" hidden><input type="checkbox" checked data-pdf-keep aria-describedby="pdf-policy"><span>이 기기에 실전 PDF 한 부 보관</span></label>
        <small id="pdf-policy"></small>
      </div>
      <p class="tp-status" role="status" aria-live="polite"></p>
    </div>
  </details>`;

const pick = async file => {
  const doc = await openWorkbookPdf(file);
  return { ...doc, label:'직접 고른 원본 PDF' };
};

// 다른 탭에서 계정을 바꾸면 이미 그린 선택 항목도 바로 비웁니다.
for (const type of ['md-user','md-wipe','storage']) globalThis.addEventListener?.(type,e=>{
  if (type==='storage' && e.key!=null && e.key!=='md.owner') return;
  globalThis.document?.getElementById?.('timed-paper')?.dispatchEvent(new Event('md-reset-paper'));
});

export function setupTimedPaper(form, requested, previous) {
  const panel = form.querySelector('#timed-paper');
  if (!panel) return null;
  const $ = selector => panel.querySelector(selector);
  const same = accountGuard(), live = () => panel.isConnected && same();
  const fields = form.elements, input = $('input[type=file]'), select = $('select'), status = $('.tp-status');
  const keep = $('[data-pdf-keep]'), layout = $('[data-pdf-layout]');
  const eligible = () => fields.scope.value === 'one' && fields.omr.value === 'digital';
  const signature = () => {
    const key = fields.subject.value;
    const choice = {kor:fields.korC, math:fields.mathLayout || fields.mathC,
      tam1:fields.tam0, tam2:fields.tam1, lang2:fields.lang2Choice}[key];
    return [fields.sys.value, key, choice?.value].join('/');
  };
  const prior = previous?.same?.() && !requested ? previous : null;
  keep.checked = prior?.keep !== false;
  let doc = prior?.doc || null, subject = prior?.subject || '', pending = false;
  let sequence = 0, mustPick = !!(requested || prior?.mustPick);
  const quick=$('[data-pdf-recent]'), member=timedPaperMember();
  let menu=[], sources=[], loaded=false, last=null, listed;
  const fits=source=>live() && eligible() && !!source?.course && source.course===selectedCourse(fields);
  const prep=$('[data-pdf-prep]'), initialHint=requested
    ? '체험에서 쓴 PDF를 다시 선택하세요. 답안은 새로 작성합니다.' : prep.textContent;
  function updateMenu() {
    const match=fits(last) && last;
    quick.hidden=!match || !member || member!==timedPaperMember() || !!doc;
    quick.disabled=pending;
    const hint=quick.hidden?initialHint:'보관한 문제지로 다시 풀거나 새 PDF를 선택하세요.';
    if (prep.textContent!==hint) prep.textContent=hint;
    // 계정을 쓰지 않는 로컬 버전은 기존의 직접 고르는 목록만 유지합니다.
    const manual=!required && match;
    if (listed===manual) return;
    listed=manual;
    menu=manual ? [manual,...sources] : sources;
    select.replaceChildren(new Option('기기에 있는 문제지 선택',''));
    menu.forEach((item,i)=>select.add(new Option(item.label,String(i))));
    $('.tp-saved').hidden=!menu.length;
  }
  const show = text => { status.textContent = text; status.hidden = !text; };
  const changed = () => doc && signature() !== subject;
  const notify = () => panel.dispatchEvent(new Event('change', { bubbles:true }));

  function sync() {
    const ready = eligible();
    if (doc?.recent && (!fits(doc.recent) || (required && member!==timedPaperMember()))) {
      sequence++; pending=false; doc=null; subject=''; mustPick=true;
      show('시험 설정이 바뀌어 최근 PDF 선택을 해제했습니다.');
    }
    updateMenu();
    $('[data-pdf-mode]').hidden = ready;
    $('[data-pdf-on]').hidden = !ready;
    $('[data-pdf-prep]').hidden = !!doc;
    $('.tp-selection').hidden = !doc;
    $('.tp-keep').hidden = !doc;
    $('.tp-keep span').textContent=doc?.recent?'이번 회차로 보관본 교체':'이 기기에 실전 PDF 한 부 보관';
    $('#pdf-policy').textContent = !doc ? '최대 60MB · 서버로 보내지 않습니다.' : keep.checked
      ? '시험을 시작하면 보관본이 교체되어 이전 오답에서 PDF를 열 수 없습니다. 공용 기기에서는 해제하세요.'
      : (doc.recent?'이번 탭에서만 풉니다. 이전 오답의 PDF는 그대로 둡니다.':'새 사본을 남기지 않습니다.')+
        ' 새로고침하면 같은 PDF를 다시 선택하세요.';
    layout.hidden = !fields.mathLayout || fields.subject.value !== 'math';
    if (!layout.hidden) layout.textContent = '단답형 ' + (fields.mathLayout.value === 'sample28' ? '22~30번' : '16~22, 29~30번') + ' · 변경';
    $('[data-pdf-off]').hidden = !doc && !mustPick && !pending;
    $('[data-pdf-skip]').hidden = !mustPick || !!doc;
    $('[data-pdf-confirm]').hidden = !changed();
    $('[data-pdf-heading]').textContent = pending ? '확인 중' : doc
      ? (!ready || changed() ? '연결 확인' : doc.rec.pages + '쪽 선택') : mustPick ? '파일 선택' : '선택 사항';
    $('[data-pdf-file]').textContent = doc ? doc.label + ' · ' + doc.rec.pages + '쪽' : '';
    $('[data-pdf-pick]').textContent = doc ? '다른 PDF 선택' : 'PDF 선택';
    $('[data-pdf-use]').disabled = !select.value || pending;
    if (pending) return;
    if (!ready && doc) show('현재 설정에서는 선택한 PDF가 열리지 않습니다.');
    else if (changed()) show('시험 설정이 바뀌었습니다. 이 과목에 맞는 파일인지 확인하세요.');
    else if (doc) show('본령이 울리면 문제지가 열립니다.');
  }
  async function list() {
    if (loaded || !panel.open || !live()) return;
    loaded = true;
    sources=availablePdfs(store);
    last=await recentPdf(readLedger).catch(()=>null);
    if (!live()) return;
    listed=undefined;
    sync();
  }
  async function choose(operation) {
    const task = ++sequence, start = signature();
    pending = true; mustPick = !doc; sync(); show('문제지를 확인하고 있습니다.');
    try {
      const chosen = await operation();
      if (!live() || task !== sequence) return;
      if (!chosen) throw Error('이 기기에 원본이 없거나 파일이 다릅니다. PDF를 직접 선택하세요.');
      if (chosen.recent) {
        if (!fits(chosen.recent) || (required && (!member || member!==timedPaperMember()))) {
          throw Error('설정이 바뀌었습니다. 지금 과목에 맞는 문제지를 선택하세요.');
        }
        keep.checked=false;
      }
      doc = { ...chosen, inTab:!keep.checked }; subject = start; mustPick = false;
      pending = false; select.value = ''; sync(); notify();
    } catch (e) {
      if (!live() || task !== sequence) return;
      pending = false; sync();
      const why = /[가-힣]/.test(e?.message) ? e.message : '문제지를 열지 못했습니다. 암호가 없는 PDF를 선택하세요.';
      show(why + (doc ? ' 먼저 선택한 파일은 그대로입니다.' : ''));
    }
  }
  function reset() {
    sequence++; pending = false; doc = null; subject = ''; mustPick = false;
    input.value = ''; select.value = ''; show(''); sync(); notify();
  }
  $('[data-pdf-clear]').onclick = reset;
  keep.onchange = () => {
    if (doc) doc = { ...doc, inTab:!keep.checked };
    sync();
  };
  layout.onclick = () => {
    fields.mathLayout?.scrollIntoView({block:'center'});
    fields.mathLayout?.focus({preventScroll:true});
  };
  $('[data-pdf-off]').onclick = $('[data-pdf-skip]').onclick = () => { reset(); panel.open = false; $('summary').focus(); };
  $('[data-pdf-confirm]').onclick = () => { subject = signature(); sync(); notify(); };
  $('[data-pdf-pick]').onclick = () => { if (live()) input.click(); };
  $('[data-pdf-enable]').onclick = () => {
    for (const [key,val] of [['scope','one'],['omr','digital']]) {
      if (fields[key].value === val) continue;
      fields[key].value = val;
      fields[key].dispatchEvent(new Event('change', {bubbles:true}));
    }
    sync();
    $('[data-pdf-pick]').focus();
  };
  input.onchange = () => {
    const file = input.files?.[0]; input.value = '';
    if (file && live()) choose(() => pick(file));
  };
  select.onchange = sync;
  function reuse(source) {
    if (!fits(source) || pending || (required && (!member || member!==timedPaperMember()))) return;
    choose(async()=>{
      const found=await pickStoredPdf({...source,verifyPages:true},live,readLedger);
      if (!found) { last=null; return null; }
      return {...found,recent:source,label:'최근 실전 PDF'};
    });
  }
  quick.onclick=()=>{ if (!quick.hidden) reuse(last); };
  $('[data-pdf-use]').onclick = () => {
    if (!select.value || !live()) return;
    const source = menu[Number(select.value)];
    if (!source) return;
    if (source.from==='recent') return reuse(source);
    choose(async () => {
      const found = await pickStoredPdf(source,live);
      return found && {...found, label:source.label};
    });
  };
  panel.addEventListener('md-reset-paper',()=>{
    last=null; sources=[]; listed=undefined;
    reset(); panel.open=false;
  });
  panel.ontoggle = list;
  panel.open = !!(requested || prior?.open || doc || mustPick);
  sync(); list();
  // 연도나 시험 종류를 바꿀 때 현재 설정 화면 안에서만 선택을 이어 갑니다.
  const carry = () => live() ? { same, doc, subject, mustPick:mustPick || pending, open:panel.open, keep:keep.checked } : null;
  // 진행 중인 시험을 바꿀지 확인하는 동안 다른 탭이 새 사본을 저장했을 수도 있습니다.
  async function verify(selected) {
    const current=()=>live() && selected===doc && !pending && fits(selected.recent) &&
      (!required || (!!member && member===timedPaperMember()));
    if (!current()) return false;
    const found=await pickStoredPdf(selected.recent,current,readLedger).catch(()=>null);
    if (!current()) return false;
    if (found) return true;
    doc=null; last=null; mustPick=true; panel.open=true;
    sync(); notify();
    show('보관한 문제지가 바뀌었습니다. PDF를 다시 선택하세요.');
    $('[data-pdf-pick]').focus();
    return false;
  }
  return { sync, carry, verify, ready() {
    if (!live()) return false;
    if (!pending && (doc ? eligible() && !changed() : !mustPick)) return doc;
    panel.open = true; $('summary').focus();
    panel.scrollIntoView({block:'nearest'});
    show(pending ? '문제지를 확인한 뒤 시작하세요.' : !eligible() ? '한 교시와 화면 OMR을 선택하거나 PDF 선택을 해제하세요.'
      : changed() ? '문제지가 바꾼 과목과 맞는지 확인하세요.' : '문제지를 고르거나 ‘PDF 없이 연습’을 누르세요.');
    return false;
  } };
}

// 종이·화면 전환이나 새로고침 후에도 원래 문제지에서만 필기를 되살립니다.
export async function showTimedPaper(host, sess, { current, mount, fallback, save, fresh }) {
  const same = accountGuard();
  const active = () => same() && current() && host.isConnected;
  const keep = async () => {
    if (!active() || sess.pdfInTab) return;
    const stored = save() && await keepTimedPdf(sess,active).catch(() => false);
    if (!stored && active()) {
      sess.pdfInTab=true; save();
      toast('이 탭에서만 문제지를 볼 수 있습니다. 새로고침하면 PDF를 다시 선택하세요.');
    }
  };
  const render = async rec => {
    if (active()) await mount(rec);
  };
  const reconnect = () => {
    if (!active()) return;
    fallback('원래 문제지를 다시 연결해 주세요.', '답안은 남아 있습니다. 시험지 탭에서 원본 PDF를 다시 선택하세요.');
    host.innerHTML = `<div class="tp-reconnect"><p role="status">원래 PDF가 이 기기에 없습니다. 같은 파일을 고르면 필기와 함께 열립니다. 답안지는 계속 사용할 수 있습니다.</p>
      <input type="file" hidden accept=".pdf,application/pdf" aria-label="원래 문제지 다시 선택">
      <button type="button" class="btn">원래 PDF 다시 선택</button></div>`;
    const button = host.querySelector('button'), input = host.querySelector('input'), note = host.querySelector('p');
    button.onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files?.[0]; input.value = '';
      if (!file || !active() || button.disabled) return;
      button.disabled = true; note.textContent = '문제지를 대조하고 있습니다.';
      try {
        const found = await openWorkbookPdf(file);
        if (!active()) return;
        if (found.id !== sess.timedPdf.id || found.rec.pages !== sess.timedPdf.pages) {
          note.textContent = '처음 연 문제지와 다른 파일입니다. 원본 PDF를 다시 선택하세요.';
          return;
        }
        attachTimedPdf(sess,found);
        await render(found.rec);
        void keep();
      } catch {
        if (active()) note.textContent = '파일을 열 수 없습니다. 원본 PDF를 다시 선택하세요.';
      } finally { button.disabled = false; }
    };
  };
  try {
    const rec = await timedOriginal(sess,active);
    if (!active()) return;
    if (!rec) return reconnect();
    if (fresh) void keep();
    await render(rec);
  } catch { reconnect(); }
}
