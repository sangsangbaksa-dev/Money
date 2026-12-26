// 학원용 2단계: 좌표가 정해진 답안지 인쇄와 사진 채점(이 기기에서만 읽어요)
import { ask, icon, toast } from '../core/ui.js';
import { $, $$, esc } from '../core/util.js';
import * as A from '../lib/academy.js';
import { SHEET, codeBits, hash, layout, readSheet } from '../lib/omrsheet.js';
import { ansStr, blankNote, fullAns, nameLabels, parseAns } from '../domain/academy.js';
import { openSheet, snapshot } from './academy-review.js';
import { fileKeys } from './photo.js';

const mm = v => `${Math.round(v * 100) / 100}mm`;
const box = (x, y, w, h) => `left:${mm(x)};top:${mm(y)};width:${mm(w)};height:${mm(h)}`;

// 화면 미리보기: 답안지(A4 폭)가 화면보다 넓으면 줄여서 오른쪽이 잘리지 않게 해요. 인쇄는 실제 크기 그대로(css의 @media screen에서만 zoom)
export const fitSheets = () => { const b = document.getElementById('acsheets'); if (b) b.style.setProperty('--acz', Math.min(1, b.clientWidth / (SHEET.W * 96 / 25.4)).toFixed(3)); };
addEventListener('resize', fitSheets);

export function sheetHtml(org, cls, x, s) {
  const L = layout(x.n, x.choices), bits = codeBits(s.id || '', x.id), { MK, BW, BH, CS } = SHEET;
  return `<section class="acsheet2" style="width:${mm(SHEET.W)};height:${mm(SHEET.H)}">
    ${L.marks.map(([a, b]) => `<b class="acmk2" style="${box(a - MK / 2, b - MK / 2, MK, MK)}"></b>`).join('')}
    <div class="acsh2" style="${box(14, 9, 162, 34)}"><div><small>${esc(org.name)} · ${esc(cls.name)}</small><h2>${esc(x.title)}</h2><p>${[esc(x.subject), esc(x.exam_date), `${x.n}문항`].filter(Boolean).join(' · ')}</p></div>
      <div class="acname"><small>이름</small><b>${esc(s.name) || '&nbsp;'}</b></div></div>
    ${L.q.map(q => `<span class="acqn" style="${box(q.lx, q.y - 2.5, 9, 5)}">${q.n}</span>${q.b.map(([bx, by], v) => `<i class="acbb" style="${box(bx - BW / 2, by - BH / 2, BW, BH)}">${v + 1}</i>`).join('')}${q.n % 5 === 0 && q.n < x.n ? `<u class="ac5" style="${box(q.lx, q.y + 3.9, 12 + x.choices * 6, 0)}"></u>` : ''}`).join('')}
    ${L.code.map(([a, b], i) => (bits[i] ? `<b class="acbit" style="${box(a - CS / 2, b - CS / 2, CS, CS)}"></b>` : '')).join('')}
    <p class="acfoot2" style="${box(40, 260.5, 110, 4)}">컴퓨터용 사인펜으로 칸을 꽉 채워 칠하세요 · 네 모서리가 모두 나오게 촬영하세요 · 수능실전</p></section>`;
}

export const scanHtml = st => `<div class="card"><h2>사진으로 채점</h2>
  <p class="muted">수능실전에서 인쇄한 답안지를 촬영해 올리면 이름과 답을 인식합니다. 사진은 이 기기에서만 처리되며 외부로 전송되지 않습니다.</p>
  ${st.length ? `<label class="btn pri" tabindex="0" role="button">${icon('camera')} 답안지 사진 선택<input type="file" id="acscanf" accept="image/*" multiple hidden></label>` : '<p class="muted">학생 명단이 비어 있습니다.</p>'}
  <p class="muted acsmall">여러 장을 한 번에 선택할 수 있습니다. 인식 결과를 확인하고 수정한 뒤 저장하세요.</p></div>
  <div id="acscanl" aria-live="polite"></div>`;

async function pixels(file) {
  // HEIC 같은 형식은 브라우저가 못 열어요. 영어 오류 대신 할 일을 알려 줘요
  const img = await createImageBitmap(file).catch(() => { throw new Error('사진 파일을 열 수 없습니다. JPG 또는 PNG 사진으로 올려 주세요.'); }), s = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, c.width, c.height); img.close?.();
  return g.getImageData(0, 0, c.width, c.height);
}

// opt.demo: 예시 반(저장 안 함), opt.shots: 파일 대신 바로 읽을 사진 [{ name, pixels() }]
export function wireScan(ctx, x, st, byR, done, opt = {}) {
  const inp = $('#acscanf'), out = $('#acscanl'); if (!out || (!inp && !opt.shots)) return;
  if (inp) fileKeys(inp);
  // 사진은 저장하기 전까지 이 화면에만 둬요. 목록이 화면에서 사라지면(저장·탭 이동·뒤로) 바로 버려요
  const urls = [];
  if (globalThis.MutationObserver) {
    const mo = new MutationObserver(() => { if (out.isConnected) return; mo.disconnect(); urls.splice(0).forEach(u => URL.revokeObjectURL(u)); });
    mo.observe($('#app'), { childList: true, subtree: true });
  }
  const items = [], had = new Set(Object.keys(byR)); // 이 화면을 열 때 이미 채점돼 있던 학생
  // 종이에 찍힌 이름과 같은 구분(A·B)으로 보여 줘야 손에 든 답안지와 견줄 수 있어요
  const L = nameLabels(st, true), count = t => parseAns(t.ans, 999, x.choices).length; // 고치다 한 칸을 지우거나 더 쳤는지 세요
  // 빈칸이 많은 답안지를 거꾸로 찍어도 이 시험·이 반 학생 번호가 나오는 쪽으로 읽어요
  const xid = hash(x.id, 4), sids = new Set(st.map(p => hash(p.id, 16))), known = (s, e) => e === xid && sids.has(s);
  // 아직 확인하지 않은 의심 문항과 빈칸. 선생님이 답을 고치거나 사진에서 고른 문항(seen)은 빠져요
  const open = t => {
    const a = fullAns(t.ans, x.n, x.choices), same = count(t) === x.n;
    const flags = (t.flags || []).filter(f => !t.seen.has(f.q) && !(same && a[f.q - 1] !== t.read[f.q - 1]));
    const blanks = a.flatMap((v, i) => (v || t.seen.has(i + 1) || flags.some(f => f.q === i + 1) ? [] : [i + 1]));
    return { flags, blanks };
  };
  const look = () => {
    const used = {}; items.forEach(t => { if (t.sid) used[t.sid] = (used[t.sid] || 0) + 1; });
    const notes = t => { const o = open(t); const c = count(t); return [...t.warn, ...o.flags.map(f => `${f.q}번 ${f.why}`), c === x.n ? blankNote(o.blanks) : `답이 ${c}개입니다(${x.n}문항)`].filter(Boolean); };
    const warn = t => !!(notes(t).length || !t.sid || used[t.sid] > 1), need = items.filter(t => t.err || warn(t)).length;
    items.forEach(t => { if (!t.err && notes(t).length) t.had = true; }); // 사진에서 의심한 적이 있는 답안지
    return { warn, sum: need ? `확인이 필요한 답안지가 ${need}장 있습니다. 표시된 줄을 확인해 주세요.` : items.some(t => t.had) ? '확인이 필요한 답안지가 없습니다.' : '모두 정상적으로 인식되었습니다. 추가로 확인할 내용이 없습니다.',
      why: t => [...notes(t), !t.sid ? '이름을 인식하지 못했습니다. 학생을 선택해 주세요' : '', t.sid && used[t.sid] > 1 ? '같은 학생의 답안지가 두 장입니다' : ''].filter(Boolean).join(' · ') || (t.had ? '확인함' : '확인할 내용 없음') };
  };
  // 학생을 고를 때 목록을 통째로 다시 그리면 초점이 사라져 키보드로 이어서 고를 수 없어요. 표시와 안내 글만 고쳐요
  const mark = () => { const v = look(); $('p', out).textContent = v.sum; $$('.acscan[data-k]').forEach(r => { const t = items[+r.dataset.k]; r.classList.toggle('warn', v.warn(t)); r.lastElementChild.textContent = v.why(t); }); };
  let shown = null; // 사진을 펼친 줄은 하나만
  const close = () => { if (!shown) return; shown.panel.remove(); shown.btn.textContent = '답안지 보기'; shown.btn.setAttribute('aria-expanded', 'false'); shown.t.sync = null; shown = null; };
  const draw = () => {
    const v = look();
    out.innerHTML = !items.length ? '' : `<div class="card"><h3>읽은 답안지 ${items.length}장</h3><p class="muted acsmall">${v.sum}</p>${items.map((t, i) => t.err
      ? `<div class="acscan bad"><b>${esc(t.name)}</b><span>${t.err === true ? '이 사진은 인식할 수 없습니다. 네 모서리가 모두 보이도록 다시 촬영해 올려 주세요.' : esc(t.err)}</span></div>`
      : `<div class="acscan${v.warn(t) ? ' warn' : ''}" data-k="${i}">
        <select aria-label="${esc(t.name)} 학생 선택">${['<option value="">학생 선택</option>', ...st.map(s => `<option value="${esc(s.id)}"${s.id === t.sid ? ' selected' : ''}>${esc(L[s.id])}${byR[s.id] ? ' (채점함)' : ''}</option>`)].join('')}</select>
        <input inputmode="numeric" autocomplete="off" value="${esc(t.ans)}" aria-label="${esc(t.name)} 읽은 답">
        <span class="acsc"></span>
        ${t.img ? '<button type="button" class="btn acpeek" aria-expanded="false">답안지 보기</button>' : ''}
        <small>${esc(v.why(t))}</small></div>`).join('')}
      <button class="btn pri" id="acscansave">확인 완료, 모두 저장</button></div>`;
    $$('.acscan[data-k]').forEach(row => {
      const t = items[+row.dataset.k], sel = $('select', row), a = $('input', row);
      const live = () => { const g = A.grade(x, fullAns(a.value, x.n, x.choices)); $('.acsc', row).innerHTML = `${g.score}<small>/${g.max}</small>${count(t) === x.n ? '' : ` <em>${count(t)}/${x.n}</em>`}`; };
      a.oninput = () => { t.ans = a.value; live(); mark(); t.sync?.(); }; sel.onchange = () => { t.sid = sel.value; mark(); }; live();
      const peek = $('.acpeek', row);
      if (peek) peek.onclick = () => {
        const mine = shown?.t === t; close(); if (mine) return;
        const panel = document.createElement('div'); panel.className = 'acview'; row.after(panel);
        shown = { t, panel, btn: peek }; peek.textContent = '답안지 닫기'; peek.setAttribute('aria-expanded', 'true');
        t.sync = openSheet(panel, t, x, open(t), () => { a.value = t.ans; live(); mark(); });
      };
    });
    $('#acscansave')?.addEventListener('click', async e => {
      const btn = e.currentTarget; if (opt.demo) return toast('예시 반에서는 저장되지 않습니다.'); if (btn.disabled) return; btn.disabled = true;
      try {
      const ok = items.filter(t => !t.err && t.sid), off = ok.filter(t => count(t) !== x.n); if (!ok.length) return toast('저장할 답안지가 없습니다. 먼저 학생을 선택해 주세요.');
      // 고치다가 한 칸이 빠지거나 늘면 그 뒤 문항이 모두 밀려요
      if (off.length) return toast(`${off.slice(0, 3).map(t => L[t.sid]).join(', ')}${off.length > 3 ? ` 외 ${off.length - 3}명` : ''} 답이 ${x.n}문항이 아닙니다. 마킹하지 않은 문항은 -로 입력해 주세요.`);
      const miss = items.filter(t => !t.err && !t.sid).length, dup = ok.length - new Set(ok.map(t => t.sid)).size;
      // 손으로 고친 점수를 모르고 덮어쓰지 않게, 이미 채점한 학생이 있으면 알려 줘요
      const over = new Set(ok.filter(t => had.has(t.sid)).map(t => t.sid)).size;
      const other = ok.filter(t => t.other).length;
      const warn = [other ? `다른 시험의 답안지로 보이는 ${other}장도 이 시험의 정답으로 채점됩니다.` : '', miss ? `학생을 선택하지 않은 답안지 ${miss}장은 저장되지 않습니다.` : '', dup ? `같은 학생의 답안지가 ${dup}장 중복되어 나중 것만 저장됩니다.` : '', over ? `이미 채점한 학생 ${over}명은 이 사진의 답으로 변경됩니다.` : ''].filter(Boolean).join(' ');
      if (warn && !await ask(warn + ' 그래도 저장하시겠습니까?', '저장')) return;
      for (const t of ok) { const a = fullAns(t.ans, x.n, x.choices); byR[t.sid] = await A.saveResult({ org_id: x.org_id, exam_id: x.id, roster_id: t.sid, answers: [...a, ...(byR[t.sid]?.answers || []).slice(x.n)], ...A.grade(x, a) }); }
        toast(`${new Set(ok.map(t => t.sid)).size}명이 저장되었습니다.`); if (out.isConnected) done(); // 저장 중에 다른 화면으로 갔으면 덮지 않아요
      } catch (er) { toast('저장하지 못했습니다. ' + A.why(er)); } finally { btn.disabled = false; }
    });
  };
  const readAll = async shots => {
    out.innerHTML = `<div class="card acload">답안지 ${shots.length}장을 인식하는 중…</div>`;
    if (inp) inp.disabled = true; // 읽는 중에 또 고르면 두 묶음이 섞여요
    try { for (const f of shots) {
      try {
        // 답안지 아래 번호는 16칸이라 드물게 두 학생 번호가 같을 수 있어요. 그땐 고르지 않고 선생님께 물어봐요
        const px = await f.pixels(), r = readSheet(px, x.n, x.choices, known), hits = st.filter(p => hash(p.id, 16) === r.sid), s = hits.length === 1 ? hits[0] : null;
        const warn = [];
        if (r.xid !== xid) warn.push('다른 시험의 답안지로 보입니다');
        if (hits.length > 1) warn.push(`${hits.map(p => L[p.id]).join(', ')} 중 누구의 답안지인지 구분하지 못했습니다`);
        const img = await snapshot(px, r.corners).catch(() => null); if (img) urls.push(img);
        items.push({ name: f.name, sid: s ? s.id : '', ans: ansStr(r.answers), read: r.answers, flags: r.flags, seen: new Set(), warn, img, other: r.xid !== xid });
      } catch (er) { items.push({ name: f.name, err: /[가-힣]/.test(er?.message || '') ? er.message : true }); }
      await new Promise(res => setTimeout(res, 0));
      if (!out.isConnected) return urls.splice(0).forEach(u => URL.revokeObjectURL(u)); // 읽는 동안 다른 탭·화면으로 갔어요
    } } finally { if (inp) inp.disabled = false; }
    shown = null; draw();
  };
  if (opt.shots) return readAll(opt.shots);
  inp.onchange = async () => {
    const all = [...inp.files], files = all.slice(0, 60); inp.value = '';
    if (!files.length || !out.isConnected) return;
    if (all.length > 60) toast(`한 번에 60장까지 인식할 수 있습니다. 남은 ${all.length - 60}장은 다시 선택해 주세요.`);
    await readAll(files.map(f => ({ name: f.name, pixels: () => pixels(f) })));
  };
}
