import { store } from '../core/store.js';
import { ask, head, icon, toast } from '../core/ui.js';
import { $, app, esc } from '../core/util.js';
import { isObj } from '../domain/model.js';
import { delPaper, prunePapers, temporaryPaperInfo } from '../lib/paper.js';
import { aiOff, askAI } from '../services/ai.js';
import { attachPaper, printSheets } from './paperfiles.js';
import { normAns } from './score.js';
import { startRun } from './session.js';
import { canStart } from './draft.js';
import { bindResume, resumeCard } from './resume.js';
import { accountGuard } from '../lib/account-task.js';
import { customPoints, customSpec } from '../lib/custom-exam.js';
import { pointsTotal, validPoints } from '../lib/exam-record.js';
export { customSpec } from '../lib/custom-exam.js';

// ───────── 시험지로 OMR 만들기 (AI) ─────────
// 저장 형식 store 'customExams' = [{ id, name, min, q, short:[번호], nch:{번호:4}, pts:{번호:점}, key:{번호:'답'}, at }]
export const storedCustomExams = () => { const l = store.get('customExams', []); return Array.isArray(l) ? l.filter(x => isObj(x) && ['string','number'].includes(typeof x.id) && String(x.id) && ['string','number'].includes(typeof x.q) && Number.isInteger(+x.q) && +x.q >= 1 && +x.q <= 100).map(x => ({ ...x, id: String(x.id) })) : []; };
export const customExams = () => storedCustomExams().map(x => { const paper = temporaryPaperInfo(x.id); return paper ? { ...x, paper } : x; });
export const SCAN_MAX = 3_500_000, SCAN_PDF_BYTES = 3_000_000, SCAN_PDF_B64_MAX = 4_000_000, SCAN_BIG = '파일이 너무 큽니다. 페이지나 사진 수를 줄여 다시 올려 주세요.';
// 시험지 사진은 긴 변 1600px 이하 JPEG(품질 0.75)로 줄여요. 서버(Vercel) 요청 한도가 약 4.5MB예요
export async function shrinkScan(file) {
  const BAD = '이 사진을 열 수 없습니다. JPG나 PNG 형식으로 올려 주세요.';
  let img; try { img = await createImageBitmap(file); } catch { throw new Error(BAD); }
  try {
    if (!(img.width > 0 && img.height > 0)) throw new Error(BAD);
    const s = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .75).split(',')[1];
  } finally { img.close?.(); }
}
export const fileB64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(f); });
// 파일은 이 기기에서만 줄이고, 이번 AI 요청에만 실어 보내요. 앱에도 서버에도 저장하지 않아요
export async function packScan(files) {
  const imgs = files.filter(f => /^image\//.test(f.type)), pdfs = files.filter(f => f.type === 'application/pdf');
  if (imgs.length + pdfs.length < files.length) throw new Error('JPG·PNG 사진이나 PDF만 올릴 수 있습니다.');
  if (pdfs.length > 1) throw new Error('시험지와 정답지를 합쳐 PDF는 한 개만 올릴 수 있습니다. 다른 파일은 사진 또는 정답 직접 입력을 이용하세요.');
  if (imgs.length > 6 || pdfs.some(f => f.size >= SCAN_PDF_BYTES)) throw new Error(SCAN_BIG);
  const out = [];
  // 시험지 다음 정답지 순서를 파일 형식에 관계없이 유지합니다.
  for (const f of files) out.push(f.type === 'application/pdf' ? { mime: 'application/pdf', data: await fileB64(f) } : { mime: 'image/jpeg', data: await shrinkScan(f) });
  const limit = out.length === 1 && out[0].mime === 'application/pdf' ? SCAN_PDF_B64_MAX : SCAN_MAX;
  if (out.reduce((a, x) => a + x.data.length, 0) > limit) throw new Error(SCAN_BIG);
  return out;
}
export let scanDraft = null; // 확인 전 검토 중인 결과 (메모리에만)
let scanGeneration = 0; // 더 최근에 시작하거나 취소한 검토를 오래 기다린 응답이 덮지 않도록 합니다.
for (const event of ['md-user', 'md-wipe']) globalThis.addEventListener?.(event, () => {
  scanGeneration++; scanDraft = null;
  for (const id of ['scanq','scank','scant']) { const field = document.getElementById(id); if (field) field.value = ''; }
  const review = document.getElementById('scanrev'); if (review) review.innerHTML = '';
});
// 직접 입력한 정답("1번 3, 2번 5" 또는 "35124 …")을 { 번호: 답 }으로 바꿔요. 조금이라도 애매하면 null이에요. 답이 밀려 들어가면 안 돼요
export function typedKey(text, n) {
  const s = String(text ?? '').replace(/[①-⑤]/g, c => ' ' + ('①②③④⑤'.indexOf(c) + 1) + ' '), key = {};
  if (/^[\s,.]*[1-5][1-5\s,.]*$/.test(s)) { const a = s.match(/[1-5]/g); if (a.length > n || (a.length > 2 && a.length % 2 === 0 && a.every((v, i) => i % 2 || +v === i / 2 + 1))) return null; /* "1 3 2 5 3 1"은 번호와 답일 수 있어요 */ a.forEach((v, i) => { key[i + 1] = v; }); return key; }
  const rest = s.replace(/(?<!\d)(\d{1,3})\s*(?:번|[).:])\s*(\d{1,3})(?!\d)/g, (m, q, v) => { if (+q < 1 || +q > n || key[+q]) return m; key[+q] = String(+v); return ''; });
  return Object.keys(key).length && !/[^\s,./]/.test(rest) ? key : null;
}
export function omrscan() {
  // 직접 만든 시험은 이 화면에서 시작합니다. 시험 중 뒤로 가기로 돌아왔을 때 보던 시험으로 돌아갈 길을 먼저 보여 줍니다.
  app.innerHTML = head('시험지로 OMR 만들기 (실전쌤)', 'setup') + resumeCard() + `
  <div class="card form scanup" id="scanup">
    <p class="muted">내 시험지와 정답을 올리면 실전쌤이 번호·유형·배점·정답을 읽어 OMR을 만들어 줍니다. 저장 전에 반드시 확인하세요.</p>
    <label>시험지 <small class="muted">PDF 1개(3MB 미만) 또는 사진 6장까지</small><input type="file" id="scanq" accept="image/*,application/pdf" multiple></label>
    <label>정답지 (선택) <small class="muted">사진이나 PDF · 두 칸 합쳐 PDF 1개, 사진 6장까지</small><input type="file" id="scank" accept="image/*,application/pdf" multiple></label>
    <label>정답 직접 입력 (선택) <textarea id="scant" rows="2" maxlength="3000" placeholder="1번 3, 2번 5, … 또는 35124…"></textarea></label>
    <p class="scanpriv">"실전쌤으로 읽기"를 누르면 Google의 AI로 보냅니다. 시험지는 이 기기에만 보관하고 수능실전 서버에는 저장하지 않지만, Google은 서비스 개선에 쓰거나 사람이 검토할 수 있습니다. 이름과 수험번호는 가리고 올려 주세요.</p>
    <div class="row scanbtns"><button class="btn ai pri" id="scango">실전쌤으로 읽기</button><span class="scanor">또는</span><label class="scanman">문항 수 <input id="scann" type="number" min="1" max="100" value="20" inputmode="numeric"></label><button class="btn" id="scanman">실전쌤 없이 직접 만들기</button></div>
    <p class="muted" id="scanoff" role="status" hidden>지금은 실전쌤이 시험지를 읽을 수 없습니다. 문항 수를 적고 "실전쌤 없이 직접 만들기"를 누르면 정답을 직접 넣을 수 있습니다. 고른 시험지와 입력한 정답은 그대로 이어집니다.</p>
  </div>
  <div id="scanrev"></div>
  <div id="scanlist"></div>
  <div id="printsheet"></div>`;
  // 답안을 버려도 이 화면을 다시 그리지 않고 안내 카드만 치웁니다. 다시 그리면 골라 둔 시험지와 적던 정답이 사라집니다.
  bindResume(() => $('.resumerun')?.remove());
  if (scanDraft) drawReview();
  renderCustomList();
  // 새 파일이나 답안을 고르면 진행 중인 읽기 결과는 더 이상 이 입력의 결과가 아닙니다.
  const changed = () => { scanGeneration++; };
  $('#scanq').onchange = $('#scank').onchange = $('#scant').oninput = changed;
  $('#scango').onclick = async e => {
    const btn = e.currentTarget; if (btn.dataset.busy) return;
    const qInput = $('#scanq'), kInput = $('#scank'), textInput = $('#scant'), qfiles = [...qInput.files], kfiles = [...kInput.files], files = [...qfiles, ...kfiles], rawText = textInput.value, keyText = rawText.trim();
    const sameFiles = (input, before) => input.files.length === before.length && [...input.files].every((f,i) => f === before[i]);
    const sameInputs = () => sameFiles(qInput,qfiles) && sameFiles(kInput,kfiles) && textInput.value === rawText;
    if (!$('#scanq').files.length) return toast('시험지 파일을 선택하세요.');
    const current = accountGuard(), generation = ++scanGeneration, keyFiles = $('#scank').files.length > 0; btn.dataset.busy = '1';
    try {
    let parts; try { parts = await packScan(files); } catch (err) { return toast(err.message || SCAN_BIG); }
    if (!current() || generation !== scanGeneration || !btn.isConnected || !sameInputs()) return;
    const j = await askAI('omrscan', { files: parts, keyText, keyFiles, questionFileCount: qfiles.length }, btn);
    parts = null;
    if (!current()) return;
    if (generation !== scanGeneration || !sameInputs()) { if (btn.isConnected && j) toast('선택한 파일이나 정답이 바뀌어 이전 읽기 결과는 적용하지 않았습니다.'); return; }
    if (!j && aiOff() && $('#scanoff')) $('#scanoff').hidden = false;
    if (!j || !Array.isArray(j.questions)) return;
    scanDraft = { name: j.subject || '내 시험지', min: j.minutes || 50, rows: j.questions.map(x => ({ ...x, points: x.points ?? '' })), paperFiles: qfiles };
    if (!btn.isConnected) return;
    // 실패한 요청의 파일은 지우지 않아 그대로 재시도할 수 있습니다.
    qInput.value = ''; kInput.value = '';
    drawReview();
    } finally { delete btn.dataset.busy; }
  };
  $('#scanman').onclick = () => {
    scanGeneration++;
    const n = Math.min(100, Math.max(1, Math.round(+$('#scann').value) || 20)), qfiles = [...$('#scanq').files], typed = $('#scant').value.trim();
    const key = typedKey(typed, n) || {};
    if (typed && !Object.keys(key).length) toast('입력한 정답을 표에 옮기지 못했습니다. 문항 수를 확인하거나 아래 표에서 직접 넣어 주세요.');
    scanDraft = { manual: true, name: (qfiles[0]?.name || '').replace(/\.[^.]+$/, '').slice(0, 20) || '내 시험지', min: 50, rows: [...Array(n)].map((_, i) => ({ n: i + 1, type: +key[i + 1] > 5 || key[i + 1] === '0' ? 'short' : 'mc', choices: 5, points: '', answer: key[i + 1] || '', unsure: false })), paperFiles: qfiles };
    $('#scanq').value = ''; drawReview(); try { $('#scanrev').scrollIntoView?.({ block: 'start' }); } catch {}
  };
}
// 목록만 갱신합니다. 다른 파일 선택이나 검토 중 입력은 그대로 남겨요.
function renderCustomList() {
  const host=$('#scanlist'); if (!host) return;
  const list=customExams();
  host.innerHTML = `${list.length ? `<div class="card"><h3>내가 만든 OMR</h3><div class="celist">${list.map(x => `<div class="cerow"><span><b>${esc(x.name)}</b><small class="muted">${+x.q}문항 · ${+x.min}분 · ${customSpec(x).max}점${x.paper ? ` · 시험지 ${+x.paper.pages}쪽` : ''}</small></span><div class="cestarts"><button type="button" class="btn pri sm" data-cstart="${esc(x.id)}">화면 OMR</button><button type="button" class="btn sm" data-cpaperstart="${esc(x.id)}" title="인쇄한 시험지로 풀고 시계만 보기">종이·시계</button><button type="button" class="btn sm" data-cdel="${esc(x.id)}">삭제</button></div>
    <div class="cetools"><label class="link" tabindex="0" role="button">${icon('exam')}${x.paper ? '시험지 바꾸기' : '시험지 PDF 연결'}<input type="file" data-cpaper="${esc(x.id)}" accept="application/pdf,image/*" multiple hidden></label>${x.paper ? `<button type="button" class="link" data-cpr="paper" data-id="${esc(x.id)}">${icon('print')}시험지 인쇄</button>` : ''}<button type="button" class="link" data-cpr="omr" data-id="${esc(x.id)}">${icon('print')}OMR 인쇄</button>${x.paper ? `<button type="button" class="link" data-cpr="both" data-id="${esc(x.id)}">${icon('print')}시험지+OMR</button>` : ''}</div></div>`).join('')}</div></div>` : ''}`;
  const cl = $('.celist'); if (cl) cl.onclick = async e => {
    const current = accountGuard(), st = e.target.closest('[data-cstart],[data-cpaperstart]'), dl = e.target.closest('[data-cdel]');
    if (st) {
      const paperOnly=Object.hasOwn(st.dataset,'cpaperstart'),id=paperOnly?st.dataset.cpaperstart:st.dataset.cstart;
      const ce=customExams().find(x=>x.id===id);if(!ce||!await canStart(st)||!current())return;
      const cfg=store.get('cfg',{});store.set('lastMode','naesin');
      // Explicit per-exam choice, not the saved regular exam preference. A
      // paper-only run uses the printed sheet, not the linked PDF viewer.
      const runCe=paperOnly?{...ce,paper:undefined}:ce;
      startRun('naesin',{sys:'y28',noise:'normal',prep:0,clock:'analog',coach:'off',events:'off',voice:'on',...cfg,ce:runCe,omr:paperOnly?'paper':'digital'});
    }
    if (dl && await ask('이 OMR을 삭제하시겠습니까? 이 기기에 보관한 시험지도 함께 삭제됩니다. 지난 시험 기록은 유지됩니다.', '삭제')) {
      if (!current()) return;
      const id = dl.dataset.cdel, key = 'key.custom.' + id;
      const entries = [['md.customExams', JSON.stringify(storedCustomExams().filter(x => x.id !== id))]];
      const hadKey = store.get(key, null) != null;
      if (hadKey) entries.push(['md.' + key, 'null']);
      const removed = store.restore(entries, { flushMemory: false });
      if (!removed.ok) return toast(removed.rollback ? 'OMR을 삭제하지 못했습니다. 시험지와 정답은 유지했습니다. 저장 공간을 확인하세요.' : '삭제 저장과 일부 복구에 실패했습니다. 시험지 파일은 유지했으니 앱을 닫지 말고 확인하세요.');
      if (hadKey) try { localStorage.removeItem('md.' + key); } catch {}
      delPaper(id).catch(() => {}); renderCustomList();
    }
    const pr = e.target.closest('[data-cpr]'); if (pr) { const ce = customExams().find(x => x.id === pr.dataset.id); if (ce) printSheets(ce, { paper: pr.dataset.cpr !== 'omr', omr: pr.dataset.cpr !== 'paper' }); }
  };
  // 숨긴 파일 칸은 Tab으로 갈 수 없어요. 버튼 모양 label에서 Enter·Space로 파일 창을 열어요
  if (cl) cl.onkeydown = e => {
    const inp = e.target.matches('label[role=button]') && $('[data-cpaper]', e.target);
    if (!inp || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault(); if (!e.repeat) inp.click();
  };
  if (cl) cl.onchange = async e => {
    const inp = e.target.closest('[data-cpaper]'); if (!inp || !inp.files.length) return;
    const current = accountGuard(), id = inp.dataset.cpaper, files = [...inp.files], byKey = document.activeElement === inp.closest('label'); inp.value = '';
    const ok = await attachPaper(id, files); if (!ok || !current()) return;
    toast('시험지가 연결되었습니다 · 시작하면 화면에서 풀 수 있습니다.'); if (!$('#scanup')) return;
    const stay = byKey && document.activeElement?.closest?.('.celist'); renderCustomList();
    // 목록을 다시 그리면 키보드 초점이 사라지므로 같은 시험의 버튼으로 돌려놓아요
    if (stay) [...document.querySelectorAll('[data-cpaper]')].find(x => x.dataset.cpaper === id)?.closest('label').focus({ preventScroll: true });
  };
}
export function drawReview() {
  const d = scanDraft, el = $('#scanrev'); if (!el) return;
  const unsure = d.rows.filter(r => r.unsure).length;
  el.innerHTML = `<div class="card form scanrev">
    <h3>${d.manual ? '문항과 정답 직접 넣기' : '실전쌤이 읽은 결과 확인'}</h3>
    <p class="muted">${d.manual ? '번호마다 유형과 정답을 넣으세요. ' : ''}${unsure ? `<b class="unsuretx">노란 줄 ${unsure}개</b>는 실전쌤이 확실히 읽지 못한 항목입니다. ` : ''}틀린 칸은 고치고, 빠진 문항은 추가하세요. 배점을 비우면 적힌 배점의 평균(하나도 없으면 100점을 똑같이 나눈 값)으로 채워집니다.</p>
    <div class="row"><label>시험 이름 <input id="scname" maxlength="20" value="${esc(d.name)}"></label><label>시험 시간(분) <input id="scmin" type="number" min="5" max="300" inputmode="numeric" value="${esc(d.min)}"></label></div>
    <div class="sctbl" id="sctbl"><div class="sch"><span>번호</span><span>유형</span><span>선지</span><span>배점</span><span>정답</span><span></span></div>
    ${d.rows.map((r, i) => `<div class="scr${r.unsure ? ' unsure' : ''}" data-i="${i}">
      <input data-f="n" value="${esc(r.n)}" inputmode="numeric" aria-label="번호">
      <select data-f="type" aria-label="유형"><option value="mc"${r.type === 'mc' ? ' selected' : ''}>객관식</option><option value="short"${r.type === 'short' ? ' selected' : ''}>단답형</option></select>
      <select data-f="choices" aria-label="선지 수"${r.type === 'short' ? ' disabled' : ''}><option value="5"${r.choices !== 4 ? ' selected' : ''}>5지</option><option value="4"${r.choices === 4 ? ' selected' : ''}>4지</option></select>
      <input data-f="points" value="${esc(r.points)}" inputmode="decimal" placeholder="자동" aria-label="배점">
      <input data-f="answer" value="${esc(r.answer)}" inputmode="numeric" aria-label="정답">
      <button type="button" class="iconbtn scdel" data-rm="${i}" aria-label="${esc(r.n)}번 행 삭제">×</button></div>`).join('')}</div>
    <p class="muted" id="scsum" role="status"></p>
    <div class="row"><button class="btn" id="scadd">문항 추가</button><button class="btn" id="sccancel">다시 올리기</button><button class="btn pri" id="scok">확인</button></div>
  </div>`;
  const keep = () => { d.name = $('#scname').value; d.min = $('#scmin').value; };
  $('#scname').oninput = $('#scmin').oninput = keep;
  const sum = () => {
    const n = d.rows.length, rows = d.rows.map((r,i) => ({n:i+1, points:r.points})), auto = rows.filter(r => r.points === '').length;
    const invalid = rows.some(r => r.points !== '' && !validPoints(r.points));
    $('#scsum').textContent = invalid ? '배점을 확인해 주세요.' : `${n}문항 · 만점 ${pointsTotal(customPoints(rows),n)}점${auto ? ' · 자동 배점 ' + auto + '문항' : ''}`;
  };
  sum();
  $('#sctbl').oninput = $('#sctbl').onchange = e => {
    const t = e.target, row = t.closest('.scr'); if (!row || !t.dataset.f) return;
    const r = d.rows[+row.dataset.i], f = t.dataset.f;
    r[f] = f === 'choices' ? +t.value : f === 'type' ? t.value : t.value.trim(); r.unsure = false; row.classList.remove('unsure');
    if (f === 'points') sum();
    if (f === 'type') {
      const choose = $('[data-f="choices"]', row);
      if (r.type === 'mc') r.choices = +choose.value;
      choose.disabled = r.type === 'short';
    }
  };
  $('#sctbl').onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { keep(); d.rows.splice(+b.dataset.rm, 1); drawReview(); } };
  $('#scadd').onclick = () => { keep(); const n = Math.max(0, ...d.rows.map(r => +r.n || 0)) + 1; if (n > 100) return toast('100문항까지 만들 수 있습니다.'); d.rows.push({ n, type: 'mc', choices: 5, points: '', answer: '', unsure: false }); drawReview(); };
  $('#sccancel').onclick = () => { scanGeneration++; scanDraft = null; el.innerHTML = ''; };
  $('#scok').onclick = async () => {
    const current = accountGuard(); keep();
    const rows = d.rows.map(r => ({ ...r, n: /^\d{1,3}$/.test(String(r.n)) ? +r.n : NaN })).sort((a, b) => a.n - b.n);
    if (!rows.length) return toast('문항이 하나도 없습니다.');
    if (rows.some(r => !Number.isInteger(r.n) || r.n < 1 || r.n > 100)) return toast('번호는 1~100 사이로 입력하세요.');
    const dup = rows.filter((r, i) => i && r.n === rows[i - 1].n).map(r => r.n);
    if (dup.length) return toast(`같은 번호가 두 번 있어요: ${dup.join(', ')}`);
    const q = rows[rows.length - 1].n, miss = []; for (let n = 1; n <= q; n++) if (!rows.some(r => r.n === n)) miss.push(n);
    if (miss.length) return toast(`빠진 번호가 있습니다: ${miss.slice(0, 8).join(', ')} · 문항을 추가하거나 번호를 고치세요.`);
    const badA = rows.filter(r => r.answer !== '' && (r.type === 'mc' ? !new RegExp(`^[1-${r.choices === 4 ? 4 : 5}]$`).test(normAns(r.answer)) : !/^\d{1,3}$/.test(r.answer))).map(r => r.n);
    if (badA.length) return toast(`정답을 확인해 주세요: ${badA.join(', ')}번 · 객관식은 선지 번호, 단답형은 0~999`);
    const badP = rows.filter(r => r.points !== '' && !validPoints(r.points)).map(r => r.n);
    if (badP.length) return toast(`배점은 0~1000점(소수 둘째 자리까지)으로 적어 주세요: ${badP.join(', ')}번`);
    const min = +d.min;
    if (!Number.isInteger(min) || min < 5 || min > 300) { $('#scmin').focus(); return toast('시험 시간은 5~300분의 정수로 입력하세요.'); }
    const pts = customPoints(rows), max = pointsTotal(pts, q);
    if (!(max > 0)) return toast('배점 합계가 0점입니다. 배점을 확인해 주세요.');
    const noKey = rows.filter(r => r.answer === '').map(r => r.n);
    if (noKey.length && !(await ask(`정답이 비어 있는 문항이 있습니다(${noKey.slice(0, 8).join(', ')}번). 빈 문항은 채점할 때 오답으로 처리됩니다. 그대로 저장하시겠습니까?`, '그대로 저장'))) return;
    if (!current() || scanDraft !== d || !el.isConnected) return;
    const ce = { id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: (d.name || '').trim() || '내 시험지', min, q, short: [], nch: {}, pts, key: {}, at: Date.now() };
    for (const r of rows) {
      if (r.type === 'short') ce.short.push(r.n); else if (r.choices === 4) ce.nch[r.n] = 4;
      ce.key[r.n] = r.answer === '' ? '' : r.type === 'mc' ? normAns(r.answer) : String(+r.answer);
    }
    const list = [...storedCustomExams(), ce];
    if (list.length > 30) return toast('OMR은 30개까지 보관합니다. 기존 OMR을 선택해 지운 뒤 다시 저장하세요. 지금 입력한 문항은 유지했습니다.');
    const okBtn = $('#scok'); if (okBtn) okBtn.disabled = true;
    if (!store.set('customExams', list, { durable: true })) { if (okBtn) okBtn.disabled = false; return toast('OMR을 저장하지 못했습니다. 저장 공간을 확보한 뒤 다시 확인을 누르세요.'); }
    const pf = d.paperFiles; scanGeneration++; scanDraft = null;
    el.innerHTML = ''; renderCustomList();
    let withPaper = false;
    if (pf?.length) { try { withPaper = await attachPaper(ce.id, pf, 1800); } catch {} } // 왜 못 붙였는지는 attachPaper가 알려요
    if (!current()) return;
    prunePapers(() => customExams().map(x => x.id)).catch(() => {});
    toast(`"${ce.name}" OMR이 저장되었습니다${withPaper ? ' · 시험지도 화면에서 풀 수 있습니다' : ''} · 시작을 누르면 바로 시험을 볼 수 있습니다.`);
    if ($('#scanup')) renderCustomList();
  };
}
