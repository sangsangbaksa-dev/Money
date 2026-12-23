import { S } from '../core/state.js';
import { store } from '../core/store.js';
import { toast } from '../core/ui.js';
import { $, $$, CIRCLED, circ, esc } from '../core/util.js';
import { TAMGU } from '../domain/data.js';
import { initName, nameGrid } from './namegrid.js';
import { flagBtn, startNow, toggleFlag } from './session.js';

// ───────── OMR ─────────
const TAPE_MS = 6000; // 수정테이프로 한 칸을 지우고 다시 칠하는 데 드는 어림 시간
export const HANDWRITE = '한 칸씩 채우다 보면 끝에 닿는다';
export function bubbles(q, sess) {
  const m = sess.marks[q] || []; let h = '';
  const nc = sess.spec?.nch?.[q] === 4 ? 4 : 5; // 시험지로 만든 OMR은 문항마다 4지·5지가 달라요
  for (let v = 1; v <= nc; v++) h += `<button type="button" class="b ${m.includes(v) ? 'on' : ''}" data-q="${q}" data-v="${v}" aria-pressed="${m.includes(v)}" aria-label="${q}번 문항 ${CIRCLED[v]}번">${v}</button>`;
  return h;
}
// 숫자 칸 버튼을 화면낭독기가 읽을 이름 (예: 수험번호 3번째 자리)
const digitName = (q, label) => /^id(\d)$/.test(q) ? `수험번호 ${+q[2] + 1}번째 자리` : /^(\d+)_(\d)$/.test(q) ? `${q.split('_')[0]}번 ${['백', '십', '일'][+q.split('_')[1]]}의 자리` : ({ g: '학년', c0: '반 십의 자리', c1: '반 일의 자리', n0: '번호 십의 자리', n1: '번호 일의 자리' })[q] || label || '숫자';
export function digitCol(q, sess, label) {
  const m = sess.marks[q] || [];
  return `<div class="dcol"><i>${label}</i>${/^id\d$/.test(q) ? `<span class="wr" id="w${q}">${m.length === 1 ? m[0] : ''}</span>` : ''}${[0,1,2,3,4,5,6,7,8,9].map(d => `<button type="button" class="b d ${m.includes(d) ? 'on' : ''}" data-q="${q}" data-v="${d}" aria-pressed="${m.includes(d)}" aria-label="${digitName(q, label)} ${d}">${d}</button>`).join('')}</div>`;
}
// 칩 전체가 버튼 하나예요 (버튼 안에 버튼을 두지 않음). 동그라미 .b가 data-q/v와 on 표시를 가져요
export const chipMark = (q, k, t, sess) => { const on = (sess.marks[q] || []).includes(k); return `<button type="button" class="chip" aria-pressed="${on}"><span class="b ${on ? 'on' : ''}" data-q="${q}" data-v="${k}" aria-hidden="true"></span>${esc(t)}</button>`; };
// 브라우저 단축키와 길게 누른 숫자는 답안·수험번호에 반영하지 않습니다.
const skipMarkKey = e => e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || (e.repeat && /^[0-9]$/.test(e.key));
document.addEventListener('keydown', e => {
  if (skipMarkKey(e)) return;
  if (document.body.dataset.view !== 'exam' || !S.curSess || e.target.matches('input,select,textarea') || document.querySelector('.dlg') || e.target.closest?.('.dcol,.formbox,.ngrid')) return;
  const short = S.curSess.spec.short || [];
  // 단답형 칸은 건너뛰어요. 그 방향에 객관식이 더 없으면(2028 수학 21번 다음은 22~30번 단답형) 지금 문항에 머물러요
  const step = d => { for (let q = S.cur + d; q >= 1 && q <= S.curSess.spec.q; q += d) if (!short.includes(q)) { S.cur = q; return; } };
  const onStrip = S.curSess.tr && !S.curSess.tx;
  if (/^[1-5]$/.test(e.key) && !short.includes(S.cur)) {
    // 4지선다 문항에서 5를 누르면 칠할 칸이 없어요. 넘어가 버리면 칠한 줄 알고 지나가니 그 문항에 머물러요
    const b = $(onStrip ? `#strip .sb[data-q="${S.cur}"][data-v="${e.key}"]` : `#omr .b[data-q="${S.cur}"][data-v="${e.key}"]`);
    if (b) { b.click(); step(1); } else if (S.curSess.spec.nch?.[S.cur] === 4) toast(`${S.cur}번은 ${CIRCLED[4]}번까지만 있습니다`); else return;
  }
  else if (/^(Backspace|Delete|0)$/.test(e.key)) {
    // 지금 문항에 칠한 칸을 눌러서 지워요 (클릭으로 해제할 때와 같은 처리)
    if (short.includes(S.cur)) return;
    const on = $$(onStrip ? `#strip .sb.on[data-q="${S.cur}"]` : `#omr .b.on[data-q="${S.cur}"]`);
    if (!on.length) return;
    on.forEach(b => b.click()); e.preventDefault(); return;
  }
  else if (/^[nNㅜ]$/.test(e.key)) {
    const n = S.curSess.spec.q, s = S.curSess, empty = q => !short.includes(q) && (onStrip ? (s.strip?.[q] ?? '') === '' : !(s.marks[q] || []).length);
    let hit = 0;
    for (let k = 1; k <= n && !hit; k++) { const q = (S.cur - 1 + k) % n + 1; if (empty(q)) hit = q; }
    e.preventDefault();
    if (!hit) toast('빈 문항이 없습니다.');
    else if (onStrip) { S.cur = hit; markCur(); } // 옮겨 적기 전에는 OMR이 없어 시험지 답 띠에서 옮겨요
    else jumpTo(hit);
    return;
  }
  else if (/^[cCㅊ]$/.test(e.key)) { toggleFlag(S.curSess, S.cur); e.preventDefault(); return; }
  else if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.target.closest('button,a,label,[role=button]'))) step(1); // 버튼 위 Enter는 그 버튼을 눌러요
  else if (e.key === 'ArrowUp') step(-1);
  else return;
  e.preventDefault(); markCur();
  // OMR 칸에 포커스가 있었으면 포커스도 새 현재 문항 줄로 옮겨요
  if (/^(Arrow(Up|Down)|Enter|[1-5])$/.test(e.key) && e.target.closest?.('#omr .r')) $(`#omr .r.cur button.b[tabindex="0"]`)?.focus();
});
document.addEventListener('focusin', e => {
  if (document.body.dataset.view !== 'exam' || !S.curSess || !e.target.matches?.('#omr .r button.b')) return;
  const q = +e.target.dataset.q; if (!Number.isInteger(q) || q === S.cur || (S.curSess.spec.short || []).includes(q)) return;
  S.cur = q; markCur(); // Tab으로 옮긴 줄이 숫자 키를 받는 현재 문항이 돼요
});
export function markCur() {
  $$('.r.cur,.sr.cur').forEach(r => r.classList.remove('cur'));
  const r = S.curSess?.tr && !S.curSess.tx ? $(`#strip .sr[data-r="${S.cur}"]`) : $(`#omr .b[data-q="${S.cur}"]`)?.closest('.r'); if (r) { r.classList.add('cur'); try { r.scrollIntoView?.({ block: 'nearest' }); } catch {} }
}
// 과목마다 답안지 색이 달라요 (국어 초록, 수학 빨강, 영어 파랑, 한국사 보라, 사회탐구 회색, 과학탐구 주황)
export const OMR_T = { kor: '국어 영역', math: '수학 영역', eng: '영어 영역', hist: '한국사 영역', soc: '사회탐구 영역', sci: '과학탐구 영역', tam: '탐구 영역', lang: '제2외국어/한문 영역' };
// 사진 좌표(가로 737 단위). slots: [x, y, 너비, 줄 수], shorts: [x, y, 너비, 높이], name·box: [x, y, 너비, 높이], forms·note: [x, y, 너비], tm: [x, 개수]
export const OMR_LAY = {
  std: { name: [208, 101, 159, 306], forms: [208, 418, 159], note: [383, 56, 320], slots: [[383, 80, 101, 20], [494, 80, 102, 20], [604, 80, 96, 20]], tm: [[208, 12], [400, 5], [512, 5], [602, 5], [690, 2]] },
  math: { h: 576, rh: 21, name: [235, 281, 162, 275], forms: [446, 210, 98], note: [380, 44, 335], box: [446, 152, 98, 52],
    slots: [[235, 65, 98, 9], [340, 65, 98, 9], [446, 65, 98, 3]],
    // 아래 줄 여섯 칸은 같은 간격(51)으로. 예전 663은 옆 칸(617~664)과 겹쳤고, 높이 240은 아래 '연습용 답안지' 줄(554~)에 닿았어요
    shorts: [[566, 65, 46, 238], [614, 65, 46, 238], [662, 65, 46, 238], [407, 316, 47, 236], [458, 316, 47, 236], [509, 316, 47, 236], [560, 316, 47, 236], [611, 316, 47, 236], [662, 316, 47, 236]],
    tm: [[240, 8], [400, 4], [520, 4], [640, 4]] },
  hist: { name: [222, 101, 152, 300], forms: [222, 412, 152], note: [370, 56, 330], slots: [[424, 76, 95, 20]], box: [563, 76, 93, 464], tm: [[208, 12], [400, 5], [512, 5], [602, 5], [690, 2]] },
  soc: { name: [227, 99, 159, 297], forms: [227, 410, 159], note: [380, 56, 330], slots: [[435, 77, 97, 20], [566, 77, 99, 5]], box: [566, 227, 99, 312], tm: [[208, 12], [400, 5], [512, 5], [602, 5], [690, 2]] }
};
OMR_LAY.sci = OMR_LAY.tam = OMR_LAY.soc;
export function omrSub(sess) {
  const k = sess.key;
  if (['kor', 'math', 'eng', 'hist'].includes(k)) return k;
  if (k === 'tam1' || k === 'tam2') { const t = sess.choice || sess.spec?.name || ''; return TAMGU['과학탐구'].includes(t) || /과학/.test(t) ? 'sci' : TAMGU['사회탐구'].includes(t) || /사회/.test(t) ? 'soc' : 'tam'; }
  return k === 'lang2' ? 'lang' : 'etc';
}
export function renderOMR(el, sess, mode) {
  if (el.id === 'omr') { S.curSess = sess; S.cur = 1; }
  const spec = sess.spec, short = spec.short || [], live = el.id === 'omr', hint = live && sess.tr;
  const hintH = (q, v) => (hint ? `<em class="hint" id="h${q}" title="시험지에 고른 답">${circ(v ?? '')}</em>` : '');
  // 답안지 모양: 보내 준 모의평가 답안지 사진의 비율(가로 737 : 세로 576)과 칸 위치를 그대로 따라 코드로 새로 그렸어요.
  // 좌표 단위 u = 답안지 너비의 1/737. 기관 이름·공식 문구는 쓰지 않고 수능실전 문구로 바꿨어요
  const sub = omrSub(sess), period = spec.period && !spec.naesin ? spec.period : 0, sun = mode === 'suneung';
  const ttl = OMR_T[sub] || esc(sess.title), lay = OMR_LAY[sub] || OMR_LAY.std;
  const at = (x, y, w, h, cls, inner, extra = '') => `<div class="sx ${cls}" style="--x:${x};--y:${y};--w:${w};${h != null ? `--h:${h};` : ''}"${extra}>${inner}</div>`;
  const RH = 22.3, HDR = 22; // 답란 한 줄 높이, 머리 칸 높이
  const mc = [], runs = [];
  for (let q = 1; q <= spec.q; q++) if (!short.includes(q)) mc.push(q);
  // 이어지는 번호끼리 묶고, 한 칸(열)에는 per문항까지
  const per = sub === 'math' ? 9 : 20;
  for (const q of mc) { const r = runs.at(-1); if (r && r.at(-1) === q - 1 && r.length < per) r.push(q); else runs.push([q]); }
  const colH = n => HDR + n * (lay.rh || RH);
  const colHTML = qs => `<div class="colh"><span>문번</span><span>답&emsp;란</span></div>${qs.map(q => `<div class="r ${q % 5 === 0 ? 'five' : ''}">${live ? flagBtn(q, sess) : ''}<span class="n">${q}</span>${bubbles(q, sess)}${hintH(q, sess.strip?.[q])}</div>`).join('')}`;
  const sqHTML = q => `<div class="sqh">${live ? flagBtn(q, sess) : ''}<span class="n">${q}</span><span class="bn">번</span>${hintH(q, sess.strip?.[q])}</div><div class="sd">${['백', '십', '일'].map((l, k) => digitCol(`${q}_${k}`, sess, l)).join('')}</div><output id="o${q}">${shortVal(sess, q) ?? '-'}</output>`;
  let body = '', H = lay.h || 576, showName = true, left = 383; // left: 위쪽 줄 답란이 시작하는 x
  // 답란 자리: 과목별로 사진과 같은 자리에 놓고, 맞지 않으면(맞춤 시험지 등) 오른쪽부터 차례로 채워요
  const cap = (lay.slots || []).reduce((a, sl) => a + sl[3], 0);
  const fixed = mc.length <= cap && short.length <= (lay.shorts?.length || 0);
  if (fixed) {
    let k = 0;
    lay.slots.forEach(([x, y, w, n]) => { const qs = mc.slice(k, k + n); k += n; if (qs.length) body += at(x, y, w, colH(qs.length), 'col', colHTML(qs)); });
    short.forEach((q, i) => { const [x, y, w, h] = lay.shorts[i]; body += at(x, y, w, h, 'sq', sqHTML(q)); });
  } else {
    let x0 = 383; const xMax = 712, need = runs.length * 110 + short.length * 55;
    if (need > xMax - x0 + 10) { x0 = 208; showName = false; }
    left = x0;
    let x = x0, y = 80, rowH = 0;
    const place = (w, h, cls, inner) => { if (x + w > xMax + 2 && x > x0) { x = x0; y += rowH + 14; rowH = 0; } body += at(x, y, w, h, cls, inner); x += w + 9; rowH = Math.max(rowH, h); };
    runs.forEach(r => place(101, colH(r.length), 'col', colHTML(r)));
    short.forEach(q => place(47, 213, 'sq', sqHTML(q)));
    H = Math.max(lay.h || 576, Math.ceil(y + rowH + 40));
  }
  if (fixed && lay.box) { const [x, y, w, h] = lay.box; body += at(x, y, w, h, 'sbox ' + (short.length ? 'showto' : sub === 'hist' ? 'blank' : 'tnote'),
    short.length ? `<b>단답형 답란 마킹 방법</b><p>백·십·일의 자리에 맞춰 마킹합니다. 한 자리 답은 일의 자리에만 마킹합니다.</p>`
    : sub === 'hist' ? '' : `<p>※ ${spec.tamgu ? '탐구는 고른 과목마다 답안지를 한 장씩 사용합니다. 두 과목을 모두 풀어야 끝납니다.' : '사회·과학 두 영역을 모두 풀어야 합니다.'}</p>`, sub === 'hist' ? ' aria-hidden="true"' : ''); }
  // 왼쪽 칸: 제목, 학교·성명, 필적 확인란, 수험번호, 감독관 확인
  // 제목 칸은 답란이 위쪽(y<96)에서 시작하는 답안지(수학)에선 그 답란 앞까지만 차지해요
  const shW = Math.min(330, left - 36, ...(fixed ? lay.slots : []).filter(s => s[1] < 96).map(s => s[0] - 36));
  let L = at(30, 34, shW, 62, 'sh1', `<small>수능실전 실전 답안지</small><div class="sh2">${period ? `<b class="per">${period}</b><em>교시</em>` : ''}<strong class="stt${ttl.length <= 6 ? ' sp' : ''}">${ttl}</strong></div>`);
  L += at(28, 101, 169, 41, 'namebox', `<div class="nr"><i>학교(학원)</i><span></span></div><div class="nr"><i>성&emsp;명</i><input id="nm" maxlength="10" value="${esc(store.get('name', ''))}" aria-label="성명"></div>`);
  if (sun) {
    L += at(28, 146, 176, 24, 'snote', `※ 문제지 표지에 있는 필적 확인 문구를 아래 '필적 확인란'에 또박또박 옮겨 적으세요.`);
    L += at(28, 172, 169, 38, 'hwbox', `<i>필&ensp;적<br>확인란</i><div class="hwin"><b class="hwq">${HANDWRITE}</b><input id="hw" maxlength="30" aria-label="필적확인 문구" value="${esc(sess.hw || '')}"></div>`);
    L += at(28, 215, 138, 267, 'idbox', `<i class="bh">수&ensp;험&ensp;번&ensp;호</i><div class="digits">${[...Array(8)].map((_, k) => digitCol(`id${k}`, sess, '') + (k === 3 ? '<span class="dash">-</span>' : '')).join('')}</div>`);
  } else L += at(28, 172, 138, 310, 'idbox', `<i class="bh">학년 · 반 · 번호</i><div class="digits">${digitCol('g', sess, '학년')}${digitCol('c0', sess, '반')}${digitCol('c1', sess, '')}${digitCol('n0', sess, '번호')}${digitCol('n1', sess, '')}</div>`);
  L += at(28, 508, 169, 43, 'sign', `<i>감독관<br>확&ensp;인</i><span>서명<br>또는<br>날인</span><p>수험번호·성명 표기를 확인한 뒤 서명</p>`);
  // 문형·선택과목은 사진의 빈자리(가운데 아래)에 둬요
  let F = '';
  if (sun && !spec.tamgu) F += `<div class="formbox"><i>문형</i>${chipMark('form', 1, '홀수형', sess)}${chipMark('form', 2, '짝수형', sess)}</div>`;
  if (sun && spec.choices) F += `<div class="formbox"><i>선택과목</i>${spec.choices.map((t, k) => chipMark('choice', k + 1, t, sess)).join('')}</div>`;
  if (sun && spec.tamgu) F += `<div class="formbox"><i>${sess.key === 'tam2' ? '제2선택' : '제1선택'} 과목</i><b class="tg">${esc(sess.choice || '')}</b></div>`;
  const nm = showName ? at(...lay.name, 'ngwrap', nameGrid()) : '';
  const fm = F ? at(...(showName ? lay.forms : [28, 486, 169]), null, 'forms', F) : '';
  const tm = lay.tm.map(([x, k]) => at(x, 18, k * 12, 11, 'tmg', '<i></i>'.repeat(k), ' aria-hidden="true"')).join('');
  el.innerHTML = `<div class="omrscroll"><div class="omr sheet${live ? ' flg' : ''}${hint ? ' tr' : ''}" data-sub="${sub}" style="aspect-ratio:737/${H};--H:${H}">${tm}
    ${L}${nm}${fm}${at(lay.note[0], lay.note[1], lay.note[2], null, 'snote top', '※ 검은색 컴퓨터용 사인펜으로만 마킹하고, 연필·샤프는 사용하지 않습니다. 고칠 때는 수정테이프를 사용합니다.')}${body}
    ${at(572, H - 22, 140, 14, 'sfoot', '* 수능실전 연습용 답안지')}${at(722, H - 64, 6, 22, 'tms', '<i></i><i></i>', ' aria-hidden="true"')}${at(16, H - 40, 6, 12, 'tmb', '', ' aria-hidden="true"')}</div></div><p class="kbd">숫자 1~5로 마킹 · ↑↓로 문항 이동${live ? ' · C로 헷갈림 체크(☆)' : ''}</p>${live ? '<p class="swipehint">성명·수험번호 칸은 답안지를 오른쪽으로 밀면 나옵니다</p>' : ''}`;
  if (live) { const sc = $('.omrscroll', el); sc.scrollLeft = sc.scrollWidth; } // 화면보다 넓으면 답란부터 보여요
  if (el.id === 'omr') setTimeout(markCur);
  initName(el);
  const hw = $('#hw', el); if (hw) hw.oninput = e => (sess.hw = e.target.value);
  // Tab은 문항(또는 자리) 줄마다 한 번만 서고, 줄 안에서는 ←→로 옮겨요 (Home·End도 돼요)
  $$('.r,.dcol', el).forEach(r => $$('button.b', r).forEach((b, i) => b.tabIndex = i ? -1 : 0));
  el.onkeydown = e => { // onkeydown이라 renderOMR를 다시 불러도 한 번만 붙어요
    if (skipMarkKey(e)) return;
    const row = e.target.closest?.('.r,.dcol'); if (!row || !e.target.matches('button.b')) return;
    const bs = $$('button.b', row), at = bs.indexOf(e.target), col = row.classList.contains('dcol');
    // 세로 숫자 칸(수험번호 등)은 ↑↓로 칸 안을 움직이고, 0~9는 그 칸의 숫자를 눌러요
    if (col && /^[0-9]$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); bs[+e.key]?.click(); bs[+e.key]?.focus(); return; }
    const nx = col ? 'ArrowDown' : 'ArrowRight', pv = col ? 'ArrowUp' : 'ArrowLeft';
    const to = e.key === nx ? at + 1 : e.key === pv ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : -1;
    if (col && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); }
    if (to < 0 || to >= bs.length) return;
    e.preventDefault(); e.stopPropagation(); bs.forEach((b, i) => b.tabIndex = i === to ? 0 : -1); bs[to].focus();
  };
  el.onclick = e => {
    const fb = e.target.closest('.fl'); if (fb) return toggleFlag(sess, fb.dataset.f);
    const b = e.target.closest('.b') || e.target.closest('.chip')?.querySelector('.b'); if (!b) return;
    const q = b.dataset.q, answer = /^\d+(_\d)?$/.test(q), v = +b.dataset.v, m = sess.marks[q] || (sess.marks[q] = []);
    const i = m.indexOf(v), row = b.closest('.r');
    if (row?.classList.contains('taping')) return;
    // 실전에서는 칠한 답을 수정테이프로 지우고 다시 칠합니다. 이 옵션을 켜면 그동안 그 문항을 건드릴 수 없습니다
    if (live && !sess.tr && /^\d+$/.test(q) && m.length && S.run?.cfg?.fix === 'tape' && row) {
      row.classList.add('taping'); row.setAttribute('aria-busy', 'true');
      if (!sess.taped) { sess.taped = 1; toast('수정테이프로 고치는 중입니다. 6초 뒤에 새 답이 칠해집니다.'); }
      setTimeout(() => {
        row.classList.remove('taping'); row.removeAttribute('aria-busy');
        if (S.curSess !== sess || document.body.dataset.view !== 'exam' || !row.isConnected) return;
        sess.edits++; $$(`.b[data-q="${q}"].on`, el).forEach(x => x.classList.remove('on'));
        m.length = 0; if (i < 0) { m.push(v); b.classList.add('on'); }
        after(b, q, answer, m);
      }, TAPE_MS);
      return;
    }
    if (i >= 0) { m.splice(i, 1); sess.edits++; }
    else { if (m.length) { sess.edits++; $$(`.b[data-q="${q}"].on`, el).forEach(x => x.classList.remove('on')); m.length = 0; } m.push(v); }
    b.classList.toggle('on', i < 0);
    after(b, q, answer, m);
  };
  function after(b, q, answer, m) {
    $$(`.b[data-q="${q}"]`, el).forEach(x => (x.closest('.chip') || x).setAttribute('aria-pressed', x.classList.contains('on')));
    if (live && !sess.tr && answer && sess.t0 && m.length) { const t = Math.max(0, Math.round((Date.now() - sess.t0) / 1000)), qq = q.split('_')[0]; (sess.tm || (sess.tm = {}))[qq] = t; (sess.tf || (sess.tf = {}))[qq] ??= Math.max(0, t - (sess.away?.sec || 0)); }
    // 예비령 뒤에는 수험번호와 문형을 먼저 작성합니다. 첫 답까지 저장되도록 마킹 후 시작합니다.
    if (live && answer && document.body.classList.contains('locked')) { startNow(); toast('본령 전이므로 바로 시작했습니다.'); }
    try { navigator.vibrate?.(8); } catch {}
    const sq = q.split('_')[0], o = $(`#o${sq}`, el); if (o) o.textContent = shortVal(sess, +sq) ?? '-';
    const wr = $(`#w${q}`, el); if (wr) wr.textContent = m.length === 1 ? m[0] : m.length ? '!' : '';
  }
}
export function shortVal(sess, q) {
  let s = '';
  for (let k = 0; k < 3; k++) { const m = sess.marks[`${q}_${k}`] || []; if (m.length > 1) return '중복'; if (m.length) s += m[0]; else if (s) return '오류'; }
  return s === '' ? null : String(+s);
}
export function checkSheet(sess) {
  const w = [];
  if (S.run.mode === 'suneung') {
    if ([...Array(8)].some((_, k) => (sess.marks[`id${k}`] || []).length !== 1)) w.push('수험번호 8자리를 모두 마킹하지 않았습니다');
    if (!sess.spec.tamgu && (sess.marks.form || []).length !== 1) w.push('문형(홀수형/짝수형)을 마킹하지 않았습니다');
    if (sess.spec.choices && (sess.marks.choice || []).length !== 1) w.push('선택과목을 마킹하지 않았습니다');
    if (!(sess.hw || '').trim()) w.push('필적확인란을 적지 않았습니다');
  }
  const empty = [], dup = [], gap = [];
  for (let q = 1; q <= sess.spec.q; q++) {
    if ((sess.spec.short || []).includes(q)) { const v = shortVal(sess, q); if (v == null) empty.push(q); else if (v === '오류') gap.push(q); else if (isNaN(v)) dup.push(q); continue; }
    const m = sess.marks[q] || []; if (!m.length) empty.push(q); if (m.length > 1) dup.push(q);
  }
  const flag = Object.keys(sess.flag || {}).map(Number).filter(q => q >= 1 && q <= sess.spec.q).sort((a, b) => a - b);
  if (gap.length) w.push(`단답형 ${gap.length}문항이 자리를 건너뛰어 마킹되었습니다 · 백·십·일 자리를 확인하세요`);
  if (!w.length && !empty.length && !dup.length && !flag.length) return true;
  // 제출 전 점검: 빈 문항 · 중복 마킹 · ☆ 체크 문항을 번호로 보여 주고, 누르면 해당 문항으로 이동
  const qs = (t, list, c) => (list.length ? `<div class="pre ${c}"><p>${t} <b>${list.length}</b></p><div class="prej">${list.map(q => `<button type="button" class="prejb" data-j="${q}">${q}</button>`).join('')}</div></div>` : '');
  const sum = [...w, ...(empty.length ? [`빈 문항 ${empty.length}개`] : []), ...(dup.length ? [`두 개 이상 마킹한 문항 ${dup.length}개 · 실제 시험에서는 오답 처리`] : []), ...(flag.length ? [`☆ 체크한 문항 ${flag.length}개 · 한 번 더 확인하고 제출`] : [])];
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div class="dlgbox precheck" role="dialog" aria-modal="true" aria-labelledby="preh"><h3 id="preh">제출 전 점검</h3><p class="prew">${sum.map(esc).join('<br>')}</p>${qs('빈 문항', empty, 'empty')}${qs('중복 마킹', dup, 'dup')}${qs('☆ 헷갈림 체크', flag, 'flag')}<small class="muted">번호를 누르면 해당 문항으로 이동</small><div class="dlgact"><button class="btn" data-a="0">계속 풀기</button><button class="btn pri" data-a="1">그대로 제출</button></div></div>`;
    d.onclick = e => {
      const j = e.target.closest('[data-j]');
      if (j) { d.remove(); res(false); jumpTo(+j.dataset.j); return; }
      const b = e.target.closest('[data-a]'); if (b) { d.remove(); res(b.dataset.a === '1'); }
    };
    d.cancel = () => res(false);
    document.body.append(d); $('[data-a="1"]', d).focus({ preventScroll: true }); // 낮은 화면에서도 제목부터 보이게
  });
}
export function jumpTo(q) {
  const r = $(`#omr .b[data-q="${q}"]`)?.closest('.r') || $(`#omr .b[data-q="${q}_0"]`)?.closest('.sq'); if (!r) return;
  if (!(S.curSess?.spec.short || []).includes(q)) { S.cur = q; markCur(); }
  $$('.jumped').forEach(x => x.classList.remove('jumped')); r.classList.add('jumped'); setTimeout(() => r.classList.remove('jumped'), 2400);
  try { r.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); } catch {}
}
