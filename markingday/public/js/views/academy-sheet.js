// 학원용 2단계: 좌표가 정해진 답안지 인쇄와 사진 채점(이 기기에서만 읽어요)
import { ask, icon, toast } from '../core/ui.js';
import { $, $$, esc } from '../core/util.js';
import * as A from '../lib/academy.js';
import { SHEET, codeBits, hash, layout, readSheet } from '../lib/omrsheet.js';
import { ansStr, fullAns } from '../domain/academy.js';

const mm = v => `${Math.round(v * 100) / 100}mm`;
const box = (x, y, w, h) => `left:${mm(x)};top:${mm(y)};width:${mm(w)};height:${mm(h)}`;

export function sheetHtml(org, cls, x, s) {
  const L = layout(x.n, x.choices), bits = codeBits(s.id || '', x.id), { MK, BW, BH, CS } = SHEET;
  return `<section class="acsheet2" style="width:${mm(SHEET.W)};height:${mm(SHEET.H)}">
    ${L.marks.map(([a, b]) => `<b class="acmk2" style="${box(a - MK / 2, b - MK / 2, MK, MK)}"></b>`).join('')}
    <div class="acsh2" style="${box(14, 9, 162, 34)}"><div><small>${esc(org.name)} · ${esc(cls.name)}</small><h2>${esc(x.title)}</h2><p>${[esc(x.subject), esc(x.exam_date), `${x.n}문항`].filter(Boolean).join(' · ')}</p></div>
      <div class="acname"><small>이름</small><b>${esc(s.name) || '&nbsp;'}</b></div></div>
    ${L.q.map(q => `<span class="acqn" style="${box(q.lx, q.y - 2.5, 9, 5)}">${q.n}</span>${q.b.map(([bx, by], v) => `<i class="acbb" style="${box(bx - BW / 2, by - BH / 2, BW, BH)}">${v + 1}</i>`).join('')}${q.n % 5 === 0 && q.n < x.n ? `<u class="ac5" style="${box(q.lx, q.y + 3.9, 12 + x.choices * 6, 0)}"></u>` : ''}`).join('')}
    ${L.code.map(([a, b], i) => (bits[i] ? `<b class="acbit" style="${box(a - CS / 2, b - CS / 2, CS, CS)}"></b>` : '')).join('')}
    <p class="acfoot2" style="${box(40, 260.5, 110, 4)}">컴퓨터용 사인펜으로 칸을 꽉 채워 칠해요 · 네 모서리가 다 나오게 찍어 주세요 · 마킹데이</p></section>`;
}

export const scanHtml = st => `<div class="card"><h2>사진으로 채점</h2>
  <p class="muted">마킹데이에서 인쇄한 답안지를 찍어 올리면 이름과 답을 읽어요. 사진은 이 기기에서만 읽고 어디에도 보내지 않아요.</p>
  ${st.length ? `<label class="btn pri">${icon('camera')} 답안지 사진 고르기<input type="file" id="acscanf" accept="image/*" multiple hidden></label>` : '<p class="muted">학생 명단이 비어 있어요.</p>'}
  <p class="muted acsmall">한 번에 여러 장 골라도 돼요. 읽은 결과를 확인하고 고친 뒤 저장해요.</p></div>
  <div id="acscanl" aria-live="polite"></div>`;

async function pixels(file) {
  // HEIC 같은 형식은 브라우저가 못 열어요. 영어 오류 대신 할 일을 알려 줘요
  const img = await createImageBitmap(file).catch(() => { throw new Error('사진 파일을 열지 못했어요. JPG나 PNG 사진으로 올려 주세요'); }), s = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, c.width, c.height); img.close?.();
  return g.getImageData(0, 0, c.width, c.height);
}

export function wireScan(ctx, x, st, byR, done) {
  const inp = $('#acscanf'), out = $('#acscanl'); if (!inp || !out) return;
  const items = [], had = new Set(Object.keys(byR)); // 이 화면을 열 때 이미 채점돼 있던 학생
  const draw = () => {
    const used = {}; items.forEach(t => { if (t.sid) used[t.sid] = (used[t.sid] || 0) + 1; });
    const need = items.filter(t => t.err || t.warn.length || !t.sid || used[t.sid] > 1).length;
    out.innerHTML = !items.length ? '' : `<div class="card"><h3>읽은 답안지 ${items.length}장</h3><p class="muted acsmall">${need ? `확인이 필요한 답안지가 ${need}장 있어요. 표시된 줄을 봐 주세요.` : '모두 잘 읽었어요. 확인할 것이 없어요.'}</p>${items.map((t, i) => t.err
      ? `<div class="acscan bad"><b>${esc(t.name)}</b><span>${t.err === true ? '이 사진은 읽지 못했어요. 네 모서리가 다 보이게 다시 찍어 올려 주세요.' : esc(t.err)}</span></div>`
      : `<div class="acscan${t.warn.length || !t.sid || used[t.sid] > 1 ? ' warn' : ''}" data-k="${i}">
        <select aria-label="${esc(t.name)} 학생 고르기">${['<option value="">학생 고르기</option>', ...st.map(s => `<option value="${esc(s.id)}"${s.id === t.sid ? ' selected' : ''}>${esc(s.name)}${byR[s.id] ? ' (채점함)' : ''}</option>`)].join('')}</select>
        <input inputmode="numeric" autocomplete="off" value="${esc(t.ans)}" aria-label="${esc(t.name)} 읽은 답">
        <span class="acsc"></span>
        <small>${[...t.warn, !t.sid ? '이름을 못 읽었어요. 학생을 골라 주세요' : '', t.sid && used[t.sid] > 1 ? '같은 학생 답안지가 두 장이에요' : ''].filter(Boolean).map(esc).join(' · ') || '확인할 것 없어요'}</small></div>`).join('')}
      <button class="btn pri" id="acscansave">확인했어요, 모두 저장</button></div>`;
    $$('.acscan[data-k]').forEach(row => {
      const t = items[+row.dataset.k], sel = $('select', row), a = $('input', row);
      const live = () => { const g = A.grade(x, fullAns(a.value, x.n, x.choices)); $('.acsc', row).innerHTML = `${g.score}<small>/${g.max}</small>`; };
      a.oninput = () => { t.ans = a.value; live(); }; sel.onchange = () => { t.sid = sel.value; draw(); }; live();
    });
    $('#acscansave')?.addEventListener('click', async e => {
      const btn = e.currentTarget; if (btn.disabled) return; btn.disabled = true;
      try {
      const ok = items.filter(t => !t.err && t.sid); if (!ok.length) return toast('저장할 답안지가 없어요. 먼저 학생을 골라 주세요');
      const miss = items.filter(t => !t.err && !t.sid).length, dup = ok.length - new Set(ok.map(t => t.sid)).size;
      // 손으로 고친 점수를 모르고 덮어쓰지 않게, 이미 채점한 학생이 있으면 알려 줘요
      const over = new Set(ok.filter(t => had.has(t.sid)).map(t => t.sid)).size;
      const warn = [miss ? `학생을 고르지 않은 답안지 ${miss}장은 저장되지 않아요.` : '', dup ? `같은 학생 답안지가 ${dup}장 겹쳐서 나중 것만 남아요.` : '', over ? `이미 채점한 학생 ${over}명은 이 사진의 답으로 바뀌어요.` : ''].filter(Boolean).join(' ');
      if (warn && !await ask(warn + ' 그래도 저장할까요?', '저장')) return;
      for (const t of ok) { const a = fullAns(t.ans, x.n, x.choices); byR[t.sid] = await A.saveResult({ org_id: x.org_id, exam_id: x.id, roster_id: t.sid, answers: a, ...A.grade(x, a) }); }
        toast(`${new Set(ok.map(t => t.sid)).size}명 저장했어요`); if (out.isConnected) done(); // 저장 중에 다른 화면으로 갔으면 덮지 않아요
      } catch (er) { toast('저장하지 못했어요. ' + (/[가-힣]/.test(er?.message || '') ? er.message : '인터넷 연결을 확인해 주세요')); } finally { btn.disabled = false; }
    });
  };
  inp.onchange = async () => {
    const all = [...inp.files], files = all.slice(0, 60); inp.value = '';
    if (!files.length || !out.isConnected) return;
    if (all.length > 60) toast(`한 번에 60장까지 읽어요. 남은 ${all.length - 60}장은 다시 골라 주세요`);
    out.innerHTML = `<div class="card acload">답안지 ${files.length}장을 읽고 있어요…</div>`;
    inp.disabled = true; // 읽는 중에 또 고르면 두 묶음이 섞여요
    try { for (const f of files) {
      try {
        // 답안지 아래 번호는 16칸이라 드물게 두 학생 번호가 같을 수 있어요. 그땐 고르지 않고 선생님께 물어봐요
        const r = readSheet(await pixels(f), x.n, x.choices), hits = st.filter(p => hash(p.id, 16) === r.sid), s = hits.length === 1 ? hits[0] : null;
        const warn = r.flags.map(g => `${g.q}번 ${g.why}`);
        if (hits.length > 1) warn.unshift(`${hits.map(p => p.name).join('·')} 중 누구인지 못 가렸어요`);
        if (r.xid !== hash(x.id, 4)) warn.unshift('다른 시험 답안지 같아요');
        items.push({ name: f.name, sid: s ? s.id : '', ans: ansStr(r.answers), warn });
      } catch (er) { items.push({ name: f.name, err: /[가-힣]/.test(er?.message || '') ? er.message : true }); }
      await new Promise(res => setTimeout(res, 0));
      if (!out.isConnected) return; // 읽는 동안 다른 탭·화면으로 갔어요
    } } finally { inp.disabled = false; }
    draw();
  };
}
