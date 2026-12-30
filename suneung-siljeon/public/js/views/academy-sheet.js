// 학원용 종이와 사진: 좌표가 정해진 답안지·개인 성적표 인쇄, 사진 채점(이 기기에서만 읽어요)
import { ask, askDiscard, icon, printElementOnly, toast } from '../core/ui.js';
import { $, $$, CIRCLED, esc } from '../core/util.js';
import * as A from '../lib/academy.js';
import { SHEET, codeBits, hash, layout, readSheet } from '../lib/omrsheet.js';
import { ansStr, AVG_MIN, blankNote, fullAns, missOf, nameLabels, noKeyOf, PENDING_KEY, parseAns, r1, rankOf, span, typeAnalysis } from '../domain/academy.js';
import { draftOf, keepDraft } from './academy-paste.js';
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

// ───── 답안지 인쇄 ─────
// 학생마다 한 장. 네 모서리 표시(사진 채점에서 반듯하게 펴는 기준)와 시험·학생 이름이 찍혀 있어요.
// who: ''(모두) · 'todo'(아직 채점하지 않은 학생) · 'blank'(이름 없는 여분) · 학생 id(한 명)
export function sheetsFor(st, byR = {}, who = '') {
  const L = nameLabels(st, true), all = st.map(s => ({ ...s, name: L[s.id] }));
  if (who === 'blank' || !all.length) return [{ id: '', name: '' }];
  return who === 'todo' ? all.filter(s => !byR[s.id]) : who ? all.filter(s => String(s.id) === who) : all;
}
const sheetsHtml = (org, cls, x, list) => list.map(s => sheetHtml(org, cls, x, s)).join('');
export function printHtml(org, cls, x, st, byR = {}) {
  const L = nameLabels(st, true), own = nameLabels(st), todo = st.filter(s => !byR[s.id]).length;
  // 명단에서는 연락처 뒤 4자리로 구분하는 학생이 답안지에는 A·B로 찍혀요. 바꿔 나눠 주지 않게 누가 A인지 화면에서만 알려 줘요
  const twins = st.filter(s => /\([A-Z]\)(?: · 구분 \d+(?:-\d+)?)?$/.test(L[s.id]) && own[s.id] !== L[s.id]);
  return `<div class="card"><p class="muted">학생 ${st.length}명의 이름이 한 장씩 인쇄됩니다.${st.length ? '' : ' 명단이 비어 있어 이름 칸이 빈 답안지 한 장만 인쇄됩니다.'} 인쇄 배율은 100%(실제 크기)로 설정해 주세요. 사진 채점은 이 답안지를 인식합니다.</p>
    ${st.length ? `<label class="acsel"><span>인쇄할 답안지</span><select id="acwho"><option value="">모든 학생 ${st.length}명</option>${todo && todo < st.length ? `<option value="todo">채점 전 학생 ${todo}명</option>` : ''}<option value="blank">이름 없는 여분 한 장</option>${st.map(s => `<option value="${esc(s.id)}">${esc(L[s.id])}</option>`).join('')}</select></label>` : ''}
    ${twins.length ? `<p class="acwarn acscr">이름이 같은 학생은 답안지에 A·B로 인쇄됩니다. 배부할 때 확인해 주세요. ${twins.map(s => `${esc(L[s.id])}: 명단의 ${esc(own[s.id])}`).join(' · ')}</p>` : ''}
    <button class="btn pri" id="acdoprint">${icon('print')} 답안지 인쇄</button></div>
  <div id="acsheets" class="acsheets">${sheetsHtml(org, cls, x, sheetsFor(st, byR))}</div>`;
}
export function wirePrint(org, cls, x, st, byR) {
  fitSheets();
  const who = $('#acwho');
  if (who) who.onchange = () => { $('#acsheets').innerHTML = sheetsHtml(org, cls, x, sheetsFor(st, byR, who.value)); };
  $('#acdoprint')?.addEventListener('click', () => printElementOnly($('#acsheets'), 'acprinting', 'acpr', 50));
}

// ───── 개인 성적표 ─────
// 다시 볼 유형: 유형을 붙인 시험에서 이 학생이 60% 아래인 유형(반 정답률과 같이)
const weakTypes = (me, many) => (me?.weak.length ? `<h3>다시 볼 유형</h3><p>${me.weak.map(T => `<b>${esc(T.t)}</b> ${T.mine}%${many ? ` <small class="muted">(반 ${T.rate}%)</small>` : ''}`).join(' · ')}</p>` : '');
// S: classStats 결과, me: typeAnalysis가 만든 이 학생 줄(유형을 붙이지 않은 시험이면 없음)
function oneHtml({ org, cls, exam: x, roster }, s, r, S, me) {
  const W = missOf(x, r), none = noKeyOf(x), keyed = x.n - none.length;
  if (!keyed && none.length) return `<div class="card acone"><small>${esc(org.name)} · ${esc(cls.name)}</small>
    <h2>${esc(s.name)}</h2><p>${esc(x.title)}</p><p>${PENDING_KEY}</p></div>`;
  // 채점한 학생이 1~2명이면 반 숫자로 다른 학생의 점수를 알 수 있어 이 학생 것만 적어요(문자·학부모 리포트와 같은 기준)
  const many = S.got.length >= AVG_MIN;
  return `<div class="card acone">
    <div class="aconeh"><div><small>${esc(org.name)} · ${esc(cls.name)}</small><h2>${esc(s.name)}</h2><p>${[x.title, x.subject, x.exam_date].filter(Boolean).map(esc).join(' · ')}</p></div>
      <div class="aconesc"><b>${r1(r.score)}</b><small>/${r1(r.max)}점</small></div></div>
    <div class="acstats">${[...(many ? [['반 평균', `${S.avg}점`], ['반 최고', `${S.hi}점`], ['등수', `${rankOf(S.got, r.score) || '-'}/${S.got.length}`]] : []), ['맞힌 문항', `${keyed - W.length}/${keyed}`]].map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
    ${!many ? `<p class="muted small">채점한 학생이 ${AVG_MIN}명보다 적어 반 평균, 반 최고, 등수, 반 정답률은 표시하지 않습니다.</p>` : (roster || []).length > S.got.length ? `<p class="muted small">반 평균, 반 최고, 등수는 채점한 학생 ${S.got.length}명으로 계산했습니다.</p>` : ''}
    <h3>틀린 문항</h3>
    ${W.length ? `<table class="actable"><thead><tr><th>문항</th><th>고른 답</th><th>정답</th>${many ? '<th>반 정답률</th>' : ''}</tr></thead><tbody>${W.map(q => `<tr><td>${q}번</td><td>${+r.answers?.[q - 1] ? CIRCLED[r.answers[q - 1]] : r.answers?.length ? '미마킹' : '-'}</td><td>${CIRCLED[x.answers[q - 1]] || '-'}</td>${many ? `<td>${S.rate[q - 1]}%</td>` : ''}</tr>`).join('')}</tbody></table>` : `<p>${none.length ? '정답이 입력된 문항은 모두 맞혔습니다.' : '모두 맞혔습니다.'}</p>`}
    ${none.length ? `<p class="muted small">${span(none)}번은 정답이 입력되지 않아 맞힌 문항과 틀린 문항에서 제외했습니다.</p>` : ''}
    ${weakTypes(me, many)}
    <p class="muted small">수능실전으로 채점한 성적표입니다. 오답 복습은 수능실전 앱에서 할 수 있습니다.</p>
  </div>`;
}
// list의 학생마다 한 장씩. 나눠 주는 종이라 같은 이름 학생은 연락처 숫자 없이 구분해요
export function onesHtml(ctx, list, byR, S) {
  const { exam: x, roster: st } = ctx, L = nameLabels(st, true), people = (x.tags || []).some(Boolean) ? typeAnalysis(x, st, byR).people : [];
  return list.map(s => oneHtml(ctx, { ...s, name: L[s.id] ?? s.name }, byR[s.id], S, people.find(p => p.s.id === s.id))).join('');
}

// ───── 사진 채점 ─────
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
  const px = g.getImageData(0, 0, c.width, c.height); c.width = c.height = 0; return px; // 반 전체를 올리면 캔버스가 쌓여 휴대폰에서 탭이 꺼질 수 있어요
}

// 칠한 칸을 하나도 못 찾은 답안지. 백지일 수도 있지만 흐리게 찍힌 사진일 때가 많아요
const NONE = '칠한 칸을 찾지 못했습니다. 백지가 아니면 밝은 곳에서 다시 촬영해 주세요';

// 첫 사진을 고른 때부터 저장까지 걸린 시간. 저장 알림에만 적고 어디에도 남기지 않아요
export const tookText = ms => { const s = Math.max(1, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return [h && `${h}시간`, m && `${m}분`, !h && s % 60 && `${s % 60}초`].filter(Boolean).join(' ') + ' 걸렸습니다.'; };

// opt.demo: 예시 반(저장 안 함), opt.shots: 파일 대신 바로 읽을 사진 [{ name, pixels() }], opt.io: 저장(테스트에서 바꿔 넣어요)
export function wireScan(ctx, x, st, byR, done, opt = {}) {
  const inp = $('#acscanf'), out = $('#acscanl'), io = opt.io || A; if (!out || (!inp && !opt.shots)) return;
  if (inp) fileKeys(inp);
  // 사진은 저장하기 전까지 이 화면에만 둬요. 목록이 화면에서 사라지면(저장·탭 이동·뒤로) 바로 버려요
  const urls = [];
  if (globalThis.MutationObserver) {
    const mo = new MutationObserver(() => {
      if (out.isConnected) return;
      mo.disconnect();
      urls.splice(0).forEach(u => URL.revokeObjectURL(u));
      if (opt.demo) document.querySelectorAll('.toast[data-toast-key^="acdemo-"]').forEach(t => t.remove());
    });
    mo.observe($('#app'), { childList: true, subtree: true });
  }
  const items = [], had = new Set(Object.keys(byR)); // 이 화면을 열 때 이미 채점돼 있던 학생
  let from = 0; // 첫 사진을 고른 때
  // 종이에 찍힌 이름과 같은 구분(A·B)으로 보여 줘야 손에 든 답안지와 견줄 수 있어요
  const L = nameLabels(st, true), count = t => parseAns(t.ans, 999, x.choices).length; // 고치다 한 칸을 지우거나 더 쳤는지 세요
  const none = t => !fullAns(t.ans, x.n, x.choices).some(Boolean);
  // 빈칸이 많은 답안지를 거꾸로 찍어도 이 시험·이 반 학생 번호가 나오는 쪽으로 읽어요
  const xid = hash(x.id, 4), sids = new Set(st.map(p => hash(p.id, 16))), known = (s, e) => e === xid && sids.has(s);
  // 읽은 답은 저장할 때까지 이 기기에 적어 둬요(academy-paste.js). 사진은 남기지 않아요
  const keep = () => { if (!opt.demo) keepDraft(x.id, { scan: items.filter(t => !t.err).map(t => ({ name: t.name, sid: t.sid, ans: t.ans, warn: t.warn, other: t.other, read: t.read, flags: t.flags, seen: [...t.seen] })) }); };
  // 아직 확인하지 않은 의심 문항과 빈칸. 선생님이 답을 고치거나 사진에서 고른 문항(seen)은 빠져요
  const open = t => {
    const a = fullAns(t.ans, x.n, x.choices), same = count(t) === x.n;
    const flags = (t.flags || []).filter(f => !t.seen.has(f.q) && !(same && a[f.q - 1] !== t.read[f.q - 1]));
    const blanks = a.flatMap((v, i) => (v || t.seen.has(i + 1) || flags.some(f => f.q === i + 1) ? [] : [i + 1]));
    return { flags, blanks };
  };
  const look = () => {
    const used = {}; items.forEach(t => { if (t.sid) used[t.sid] = (used[t.sid] || 0) + 1; });
    const notes = t => { const o = open(t), c = count(t); return [...t.warn, ...o.flags.map(f => `${f.q}번 ${f.why}`), c !== x.n ? `답이 ${c}개입니다(${x.n}문항)` : o.blanks.length >= x.n ? NONE : blankNote(o.blanks)].filter(Boolean); };
    const warn = t => !!(notes(t).length || !t.sid || used[t.sid] > 1), need = items.filter(t => t.err || warn(t)).length;
    items.forEach(t => { if (!t.err && notes(t).length) t.had = true; }); // 사진에서 의심한 적이 있는 답안지
    const rest = st.filter(s => !byR[s.id] && !used[s.id]).map(s => L[s.id]);
    return { warn, sum: need ? `확인이 필요한 답안지가 ${need}장 있습니다. 표시된 줄을 확인해 주세요.` : items.some(t => t.had) ? '확인이 필요한 답안지가 없습니다.' : '모두 정상적으로 인식되었습니다. 추가로 확인할 내용이 없습니다.',
      rest: rest.length ? `답안지가 아직 없는 학생 ${rest.length}명: ${rest.slice(0, 12).join(', ')}${rest.length > 12 ? ` 외 ${rest.length - 12}명` : ''}` : '',
      why: t => [...notes(t), !t.sid ? '이름을 인식하지 못했습니다. 학생을 선택해 주세요' : '', t.sid && used[t.sid] > 1 ? '같은 학생의 답안지가 두 장입니다' : ''].filter(Boolean).join(' · ') || (t.had ? '확인함' : '확인할 내용 없음') };
  };
  // 학생을 고를 때 목록을 통째로 다시 그리면 초점이 사라져 키보드로 이어서 고를 수 없어요. 표시와 안내 글만 고쳐요
  const mark = () => {
    const v = look(), rest = $('#acscanrest'); $('p', out).textContent = v.sum; if (rest) rest.textContent = v.rest;
    $$('.acscan[data-k]').forEach(r => { const t = items[+r.dataset.k]; r.classList.toggle('warn', v.warn(t)); r.lastElementChild.textContent = v.why(t); });
  };
  const rm = i => `<button type="button" class="link acrm" data-rmi="${i}" aria-label="${esc(items[i].name)} 목록에서 빼기">빼기</button>`;
  let shown = null; // 사진을 펼친 줄은 하나만
  const close = () => { if (!shown) return; shown.panel.remove(); shown.btn.textContent = '답안지 보기'; shown.btn.setAttribute('aria-expanded', 'false'); shown.t.sync = null; shown = null; };
  // 저장할 줄만 셉니다. 사진에서 확인한 답과 직접 고친 답은 open에서 빠집니다.
  const saveReview = rows => {
    let first, blank = 0, marked = 0, multi = 0, faint = 0, unmarked = 0;
    for (const t of rows) {
      const { flags, blanks } = open(t), a = fullAns(t.ans, x.n, x.choices);
      if (!flags.length && !a.some(Boolean)) continue; // 백지는 기존 0점 경고로 안내합니다.
      const todo = new Map(flags.map(f => [+f.q, f.why]));
      for (const q of blanks) {
        if (t.read[q - 1] && t.ans.length === x.n && /[-.0０]/.test(t.ans[q - 1])) continue;
        if (!todo.has(q)) todo.set(q, '');
      }
      for (const [q, why] of todo) {
        if (!first || (why && !first.why)) first = { t, q, why };
        if (why === '두 개 이상') multi++;
        if (why === '흐림') faint++;
        if (!why) unmarked++;
        if (a[q - 1]) marked++; else blank++;
      }
    }
    if (!first) return null;
    const why = [multi && `겹마킹 ${multi}개`, faint && `흐림 ${faint}개`, unmarked && `미마킹 ${unmarked}개`].filter(Boolean).join(', ');
    const how = [blank && `${blank}개는 빈칸으로`, marked && `${marked}개는 읽은 답으로`].filter(Boolean).join(', ');
    return { first, text: `아직 확인하지 않은 문항이 ${blank + marked}개 있습니다${why ? `(${why})` : ''}.\n${how} 저장됩니다.` };
  };
  const backToReview = ({ t, q }) => {
    const row = $(`.acscan[data-k="${items.indexOf(t)}"]`, out);
    if (!row || !out.isConnected) return;
    if (shown?.t !== t) $('.acpeek', row)?.click();
    const check = shown?.t === t && $(`[data-set="${q}"]`, shown.panel)?.closest('.accheck');
    if (check) { check.tabIndex = -1; check.focus(); return; }
    // 보관한 답에는 사진이 없으므로 해당 문항의 입력 위치로 돌아갑니다.
    const input = $('input', row);
    input.focus();
    if (input.value.length === x.n) input.setSelectionRange(q - 1, q);
  };
  const draw = () => {
    if (shown) { shown.t.sync = null; shown = null; } // 목록을 다시 그리면 펼친 사진도 같이 사라져요
    const v = look();
    out.innerHTML = !items.length ? '' : `<div class="card"><h3>읽은 답안지 ${items.length}장</h3><p class="muted acsmall">${v.sum}</p>${items.map((t, i) => t.err
      ? `<div class="acscan bad"><b>${esc(t.name)}</b>${rm(i)}<span>${t.err === true ? '이 사진은 인식할 수 없습니다. 네 모서리가 모두 보이도록 다시 촬영해 올려 주세요.' : esc(t.err)}</span></div>`
      : `<div class="acscan${v.warn(t) ? ' warn' : ''}" data-k="${i}">
        <select aria-label="${esc(t.name)} 학생 선택">${['<option value="">학생 선택</option>', ...st.map(s => `<option value="${esc(s.id)}"${s.id === t.sid ? ' selected' : ''}>${esc(L[s.id])}${byR[s.id] ? ' (채점함)' : ''}</option>`)].join('')}</select>
        <input inputmode="numeric" autocomplete="off" value="${esc(t.ans)}" aria-label="${esc(t.name)} 읽은 답">
        <span class="acsc"></span>
        ${t.img ? '<button type="button" class="btn acpeek" aria-expanded="false">답안지 보기</button>' : ''}${rm(i)}
        <small>${esc(v.why(t))}</small></div>`).join('')}
      <p class="muted acsmall" id="acscanrest">${esc(v.rest)}</p>
      <button class="btn pri" id="acscansave">${opt.demo ? '예시 성적표 보기' : '확인 완료, 모두 저장'}</button></div>`;
    $$('.acscan[data-k]').forEach(row => {
      const t = items[+row.dataset.k], sel = $('select', row), a = $('input', row);
      const live = () => { const g = A.grade(x, fullAns(a.value, x.n, x.choices)); $('.acsc', row).innerHTML = `${g.score}<small>/${g.max}</small>${count(t) === x.n ? '' : ` <em>${count(t)}/${x.n}</em>`}`; };
      a.oninput = () => { t.ans = a.value; live(); mark(); keep(); t.sync?.(); }; sel.onchange = () => { t.sid = sel.value; mark(); keep(); }; live();
      const peek = $('.acpeek', row);
      if (peek) peek.onclick = () => {
        const mine = shown?.t === t; close(); if (mine) return;
        const panel = document.createElement('div'); panel.className = 'acview'; row.after(panel);
        shown = { t, panel, btn: peek }; peek.textContent = '답안지 닫기'; peek.setAttribute('aria-expanded', 'true');
        t.sync = openSheet(panel, t, x, open(t), () => { a.value = t.ans; live(); mark(); keep(); });
      };
    });
    // 다시 찍은 사진이나 두 번 올린 답안지는 목록에서 빼요. 잘못 뺐으면 되돌릴 수 있어요
    $$('[data-rmi]').forEach(b => b.onclick = () => {
      const i = +b.dataset.rmi, [t] = items.splice(i, 1); draw(); keep();
      const next = $$('[data-rmi]');
      (next[i] || next.at(-1) || (opt.demo ? $('#acdemoretry') : inp?.closest('label')))?.focus?.();
      toast('답안지를 목록에서 뺐습니다.', opt.demo ? 'acdemo-remove' : 'acscanrm', () => {
        if (!out.isConnected) return;
        items.splice(i, 0, t); draw(); keep();
        if (opt.demo) $$('[data-rmi]')[i]?.focus();
      });
    });
    // 가상 답안지는 화면에서만 검토합니다. 실제 저장 경로에는 연결하지 않습니다.
    if (opt.demo && opt.preview) return opt.preview(out, items, () => {
      const { warn } = look();
      return items.findIndex(t => t.err || warn(t));
    });
    $('#acscansave')?.addEventListener('click', async e => {
      const btn = e.currentTarget; if (opt.demo) return toast('예시 반에서는 저장되지 않습니다.'); if (btn.disabled) return; btn.disabled = true;
      try {
      const ok = items.filter(t => !t.err && t.sid), off = ok.filter(t => count(t) !== x.n); if (!ok.length) return toast('저장할 답안지가 없습니다. 먼저 학생을 선택해 주세요.');
      // 고치다가 한 칸이 빠지거나 늘면 그 뒤 문항이 모두 밀려요
      if (off.length) return toast(`${off.slice(0, 3).map(t => L[t.sid]).join(', ')}${off.length > 3 ? ` 외 ${off.length - 3}명` : ''} 답이 ${x.n}문항이 아닙니다. 마킹하지 않은 문항은 -로 입력해 주세요.`);
      const miss = items.filter(t => !t.err && !t.sid).length, lost = items.filter(t => t.err).length, dup = ok.length - new Set(ok.map(t => t.sid)).size;
      // 손으로 고친 점수를 모르고 덮어쓰지 않게, 이미 채점한 학생이 있으면 알려 줘요
      const over = new Set(ok.filter(t => had.has(t.sid)).map(t => t.sid)).size;
      const other = ok.filter(t => t.other).length, empty = ok.filter(none).length;
      const warn = [other ? `다른 시험의 답안지로 보이는 ${other}장도 이 시험의 정답으로 채점됩니다.` : '', empty ? `칠한 칸을 찾지 못한 ${empty}장은 0점으로 저장됩니다.` : '', miss ? `학생을 선택하지 않은 답안지 ${miss}장은 저장되지 않습니다.` : '', lost ? `인식하지 못한 사진 ${lost}장은 저장되지 않습니다.` : '', dup ? `같은 학생의 답안지가 ${dup}장 중복되어 나중 것만 저장됩니다.` : '', over ? `이미 채점한 학생 ${over}명은 이 사진의 답으로 변경됩니다.` : ''].filter(Boolean).join(' ');
      const review = saveReview(ok);
      if (review || warn) $('.toast[data-toast-key="acscan-restore"]')?.remove();
      if (review) {
        const proceed = askDiscard([review.text, warn].filter(Boolean).join('\n'), '그대로 저장', '다시 검토');
        // 큰 글자로 경고가 길어지면 화면 밖 단추 대신 설명부터 읽고 Tab으로 검토 단추로 갑니다.
        const msg = $('#askm'), box = msg?.parentElement;
        if (box && box.scrollHeight > box.clientHeight) { msg.tabIndex = -1; msg.focus({ preventScroll: true }); }
        if (!await proceed) return backToReview(review.first);
      } else if (warn && !await ask(warn + ' 그래도 저장하시겠습니까?', '저장')) return;
      // 한 장이 실패해도(그사이 명단에서 지운 학생 등) 나머지는 저장하고, 저장한 답안지는 목록에서 빼요. 연결이 끊겼으면 거기서 멈춰요
      const sent = new Set(), bad = []; let err = null;
      if (inp) inp.disabled = true; // 저장이 끝나면 목록을 비우므로, 그사이 고른 사진이 함께 사라지지 않게 해요
      for (const t of ok) {
        const a = fullAns(t.ans, x.n, x.choices);
        try { byR[t.sid] = await io.saveResult({ org_id: x.org_id, exam_id: x.id, roster_id: t.sid, answers: [...a, ...(byR[t.sid]?.answers || []).slice(x.n)], ...A.grade(x, a) }); sent.add(t); }
        catch (er) { err = er; if (A.offline(er)) break; bad.push(L[t.sid]); }
      }
      const people = new Set([...sent].map(t => t.sid)).size;
      if (err) {
        sent.forEach(t => had.add(t.sid)); items.splice(0, items.length, ...items.filter(t => !sent.has(t))); keep(); if (out.isConnected) draw();
        return toast(`${people ? `${people}명을 저장했습니다. ` : ''}답안지 ${ok.length - sent.size}장은 저장하지 못했습니다${bad.length ? `(${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ' 등' : ''})` : ''}. ${A.why(err)}`);
      }
      keepDraft(x.id, { scan: [] }); toast(`${people}명이 저장되었습니다.${from && ok.some(t => t.shot) ? ' ' + tookText(Date.now() - from) : ''}`); if (out.isConnected) done(); // 저장 중에 다른 화면으로 갔으면 덮지 않아요
      } catch (er) { toast('저장하지 못했습니다. ' + A.why(er)); } finally { btn.disabled = false; if (inp) inp.disabled = false; }
    });
  };
  const readAll = async shots => {
    out.innerHTML = `<div class="card acload">답안지 ${shots.length}장을 인식하는 중…</div>`;
    if (inp) inp.disabled = true; // 읽는 중에 또 고르면 두 묶음이 섞여요
    try { for (const [i, f] of shots.entries()) {
      const bar = i && i % 5 === 0 && $('.acload', out); if (bar) bar.textContent = `답안지 ${shots.length}장을 인식하는 중… ${i}장 완료`;
      try {
        // 답안지 아래 번호는 16칸이라 드물게 두 학생 번호가 같을 수 있어요. 그땐 고르지 않고 선생님께 물어봐요
        const px = await f.pixels(), r = readSheet(px, x.n, x.choices, known), hits = st.filter(p => hash(p.id, 16) === r.sid), s = hits.length === 1 ? hits[0] : null;
        const warn = [];
        if (r.xid !== xid) warn.push('다른 시험의 답안지로 보입니다');
        if (hits.length > 1) warn.push(`${hits.map(p => L[p.id]).join(', ')} 중 누구의 답안지인지 구분하지 못했습니다`);
        const img = await snapshot(px, r.corners).catch(() => null); if (img) urls.push(img);
        items.push({ name: f.name, sid: s ? s.id : '', ans: ansStr(r.answers), read: r.answers, flags: r.flags, seen: new Set(), warn, img, other: r.xid !== xid, shot: true }); keep();
      } catch (er) { items.push({ name: f.name, err: /[가-힣]/.test(er?.message || '') ? er.message : true }); }
      await new Promise(res => setTimeout(res, 0));
      if (!out.isConnected) return urls.splice(0).forEach(u => URL.revokeObjectURL(u)); // 읽는 동안 다른 탭·화면으로 갔어요
    } } finally { if (inp) inp.disabled = false; }
    if (opt.demo) opt.restore?.(items);
    draw();
  };
  if (opt.shots) return readAll(opt.shots);
  // 저장하지 않고 닫힌 답안지를 다시 불러와요. 사진은 없어도 의심한 문항은 남아 있어요. 그사이 명단에서 지운 학생의 것은 학생을 다시 고르게 해요
  const list = v => (Array.isArray(v) ? v : []), left = draftOf(x.id).scan.filter(t => typeof t.ans === 'string');
  if (left.length) {
    items.push(...left.map(t => ({ name: String(t.name || ''), sid: st.some(s => s.id === t.sid) ? t.sid : '', ans: t.ans, warn: list(t.warn).map(String), other: !!t.other,
      read: list(t.read).length ? t.read : fullAns(t.ans, x.n, x.choices), flags: list(t.flags).filter(f => f && +f.q >= 1 && +f.q <= x.n), seen: new Set(list(t.seen)) })));
    draw(); toast(`저장하지 않은 답안지 ${left.length}장을 다시 불러왔습니다.`, 'acscan-restore');
  }
  inp.onchange = async () => {
    const all = [...inp.files], files = all.slice(0, 60); inp.value = '';
    if (!files.length || !out.isConnected) return;
    from ||= Date.now(); // 되살린 답안지만 저장하면 0이라 시간을 적지 않아요
    if (all.length > 60) toast(`한 번에 60장까지 인식할 수 있습니다. 남은 ${all.length - 60}장은 다시 선택해 주세요.`);
    await readAll(files.map(f => ({ name: f.name, pixels: () => pixels(f) })));
  };
}
