import { S } from '../core/state.js';
import { onNavigate } from '../core/router.js';
import { store } from '../core/store.js';
import { toast, examFocusCover } from '../core/ui.js';
import { $, $$, CIRCLED, circ, esc } from '../core/util.js';
import { TAMGU } from '../domain/data.js';
import { initName, nameGrid } from './namegrid.js';
import { startNow } from './session.js';
import { candidateIssues, writtenDigits, bindWrittenId, hasForm } from './candidate.js';
import { saveRun } from './draft.js';

// ───────── OMR ─────────
const TAPE_MS = 6000; // 수정테이프로 한 칸을 지우고 다시 칠하는 데 드는 어림 시간
// 수정 중인 답안은 DOM이 아닌 시험 임시저장본에 보관합니다.
export function settleTapes(sess, until = Date.now(), finish = false) {
  if (!sess.tapes) return false;
  let changed = false;
  for (const [q, t] of Object.entries(sess.tapes)) {
    if (Number.isFinite(t?.at) && t.at <= until) {
      const match = q.match(/^([1-9]\d*)(?:_([0-2]))?$/), n = Number(match?.[1]), digit = match?.[2] != null;
      const short = (sess.spec.short || []).includes(n), v = Number(t.value), max = digit ? 9 : sess.spec.nch?.[n] === 4 ? 4 : 5;
      const erase = t.erase === true || (!digit && t.value === 0);
      if (match && n <= sess.spec.q && short === digit && (erase || (t.value !== null && Number.isInteger(v) && v >= (digit ? 0 : 1) && v <= max))) {
        sess.marks[q] = erase ? [] : [v]; sess.edits++;
        if (!erase && sess.t0 && !sess.tr) { const sec = Math.max(0, Math.round((t.at - sess.t0) / 1000)); (sess.tm ||= {})[n] = sec; (sess.tf ||= {})[n] ??= Math.max(0, sec - (sess.away?.sec || 0)); }
      }
      delete sess.tapes[q]; changed = true;
    } else if (finish) { delete sess.tapes[q]; changed = true; }
    else continue;
    const row = S.curSess === sess && $(`#omr .b[data-q="${CSS.escape(q)}"]`)?.closest(".r,.dcol");
    if (row) {
      row.classList.remove('taping'); row.removeAttribute('aria-busy');
      $$('button.b', row).forEach(b => { const on = (sess.marks[q] || []).includes(+b.dataset.v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      if (q.includes('_')) { const n = Number(q.split('_')[0]), o = $(`#o${n}`); if (o) o.textContent = shortVal(sess, n) ?? '-'; }
    }
  }
  if (!Object.keys(sess.tapes).length) delete sess.tapes;
  if (changed) saveRun(true);
  return changed;
}
export const HANDWRITE = '한 칸씩 채우다 보면 끝에 닿는다';
export function bubbles(q, sess) {
  const m = sess.marks[q] || []; let h = '';
  const nc = sess.spec?.nch?.[q] === 4 ? 4 : 5; // 시험지로 만든 OMR은 문항마다 4지·5지가 달라요
  for (let v = 1; v <= nc; v++) h += `<button type="button" class="b ${m.includes(v) ? 'on' : ''}" data-q="${q}" data-v="${v}" aria-pressed="${m.includes(v)}" aria-label="${v} · ${q}번 문항 답">${v}</button>`;
  return h;
}
// 숫자 칸 버튼을 화면낭독기가 읽을 이름 (예: 수험번호 3번째 자리)
const digitName = (q, label) => /^id(\d)$/.test(q) ? `수험번호 ${+q[2] + 1}번째 자리` : /^(\d+)_(\d)$/.test(q) ? `${q.split('_')[0]}번 ${['백', '십', '일'][+q.split('_')[1]]}의 자리` : ({ g: '학년', c0: '반 십의 자리', c1: '반 일의 자리', n0: '번호 십의 자리', n1: '번호 일의 자리' })[q] || label || '숫자';
export function digitCol(q, sess, label) {
  const m = sess.marks[q] || [];
  return `<div class="dcol"><i>${label}</i>${/^id\d$/.test(q) ? `<input class="wr" id="w${q}" data-id-text="${q.slice(2)}" inputmode="numeric" maxlength="8" value="${writtenDigits(sess)[+q.slice(2)]}" aria-label="수험번호 ${+q.slice(2) + 1}번째 숫자 기재">` : ''}${[0,1,2,3,4,5,6,7,8,9].map(d => `<button type="button" class="b d ${m.includes(d) ? 'on' : ''}" data-q="${q}" data-v="${d}" aria-pressed="${m.includes(d)}" aria-label="${digitName(q, label)} ${d}">${d}</button>`).join('')}</div>`;
}
// 칩 전체가 버튼 하나예요 (버튼 안에 버튼을 두지 않음). 동그라미 .b가 data-q/v와 on 표시를 가져요
export const chipMark = (q, k, t, sess) => { const on = (sess.marks[q] || []).includes(k); return `<button type="button" class="chip" aria-pressed="${on}"><span class="b ${on ? 'on' : ''}" data-q="${q}" data-v="${k}" aria-hidden="true"></span>${esc(t)}</button>`; };
// 브라우저 단축키와 길게 누른 숫자는 답안·수험번호에 반영하지 않습니다.
const skipMarkKey = e => e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || (e.repeat && /^[0-9]$/.test(e.key));
document.addEventListener('keydown', e => {
  if (skipMarkKey(e)) return;
  if (document.body.dataset.view !== 'exam' || !S.curSess || document.querySelector('#app[data-omr-hidden]') || e.target.matches('input,select,textarea') || document.querySelector('.dlg')) return;
  // 제출·시계·도움말 등 다른 컨트롤에 포커스가 있을 때는 Enter/숫자를 답란 단축키로 가로채지 않아요.
  if (e.target.closest?.('button,a,summary,[role=button],[contenteditable=true]') && !e.target.closest?.('#omr .r,#omr .sq,#strip .sr')) return;
  const area = e.target.closest?.('.dcol,.formbox,.ngrid');
  // 수험번호 같은 개인정보 숫자 칸은 시험 문항 단축키에 반응하지 않습니다.
  if (area && !(area.closest('#omr .sq') && /^[nNㅜ]$/.test(e.key))) return;
  const short = S.curSess.spec.short || [];
  const step = d => { S.cur = Math.min(S.curSess.spec.q, Math.max(1, S.cur + d)); };
  const onStrip = S.curSess.tr && !S.curSess.tx;
  if (!onStrip && e.target.closest?.('#strip')) return; // 열린 OMR과 시험지의 단축키를 섞지 않아요.
  if (/^[1-5]$/.test(e.key) && !short.includes(S.cur)) {
    // 4지선다 문항에서 5를 누르면 칠할 칸이 없어요. 넘어가 버리면 칠한 줄 알고 지나가니 그 문항에 머물러요
    const b = $(onStrip ? `#strip .sb[data-q="${S.cur}"][data-v="${e.key}"]` : `#omr .b[data-q="${S.cur}"][data-v="${e.key}"]`);
    if (b) {
      // 수정 중인 문항은 누른 답이 반영되지 않으므로 다음 문항으로 건너뛰지 않습니다.
      if (!onStrip && (S.curSess.tapes?.[S.cur] || b.closest('.r')?.classList.contains('taping'))) { e.preventDefault(); return; }
      b.click(); step(1);
    } else if (S.curSess.spec.nch?.[S.cur] === 4) toast(`${S.cur}번은 ${CIRCLED[4]}번까지만 있습니다`); else return;
  }
  else if (/^(Backspace|Delete|0)$/.test(e.key)) {
    // 지금 문항에 칠한 칸을 눌러서 지워요 (클릭으로 해제할 때와 같은 처리)
    if (short.includes(S.cur) && (onStrip || e.key === '0')) return;
    const on = $$(onStrip ? `#strip .sb.on[data-q="${S.cur}"]` : short.includes(S.cur) ? `#omr .b.on[data-q^="${S.cur}_"]` : `#omr .b.on[data-q="${S.cur}"]`);
    if (!on.length) return;
    on.forEach(b => b.click()); e.preventDefault(); return;
  }
  else if (/^[nNㅜ]$/.test(e.key)) {
    const n = S.curSess.spec.q, s = S.curSess, empty = q => onStrip ? (s.strip?.[q] ?? '') === '' : short.includes(q) ? shortVal(s, q) == null : !(s.marks[q] || []).length;
    let hit = 0;
    for (let k = 1; k <= n && !hit; k++) { const q = (S.cur - 1 + k) % n + 1; if (empty(q)) hit = q; }
    e.preventDefault();
    if (!hit) toast('빈 문항이 없습니다.');
    else if (onStrip) { S.cur = hit; markCur(); if (e.target.closest?.('#strip')) focusCurrent(); } // 옮겨 적기 전에는 OMR이 없어 시험지 답 띠에서 옮겨요
    else jumpTo(hit);
    return;
  }
  else if (e.key === 'Enter' && short.includes(S.cur) && !onStrip && !e.target.closest('button,a,label,[role=button]')) {
    e.preventDefault(); $('#omr .sq.cur .dcol button.b[tabindex="0"]')?.focus(); return;
  }
  else if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.target.closest('button,a,label,[role=button]'))) step(1); // 버튼 위 Enter는 그 버튼을 눌러요
  else if (e.key === 'ArrowUp') step(-1);
  else return;
  e.preventDefault(); markCur();
  // OMR 칸에 포커스가 있었으면 포커스도 새 현재 문항 줄로 옮겨요
  if (/^(Arrow(Up|Down)|Enter|[1-5])$/.test(e.key) && e.target.closest?.('#omr .r,#omr .sq,#strip .sr')) focusCurrent();
});
document.addEventListener('focusin', e => {
  if (document.body.dataset.view !== 'exam' || !S.curSess) return;
  // 기본 Tab 이동은 고정된 시계 뒤에 가려진 칸도 보이는 것으로 판단합니다.
  // 브라우저가 포커스의 스크롤을 끝낸 뒤 실제 가림을 확인해 시계 아래로 옮겨요.
  const target = e.target;
  if (target.closest?.('#app') && !target.closest('.examtop')) {
    requestAnimationFrame(() => {
      if (document.activeElement !== target || document.body.dataset.view !== 'exam') return;
      const h = examFocusCover(target), r = target.getBoundingClientRect();
      if (h && r.width && r.height && r.right > h.left && r.left < h.right && r.top < h.bottom + 8 && r.bottom > h.top)
        window.scrollBy({ top: r.top - h.bottom - 8, behavior: 'instant' });
    });
  }
  const onStrip = S.curSess.tr && !S.curSess.tx;
  if (!e.target.matches?.(onStrip ? '#strip .sb,#strip .si' : '#omr .r button.b,#omr .sq button.b')) return;
  const q = +(e.target.dataset.q || '').split('_')[0]; if (!Number.isInteger(q) || q === S.cur) return;
  S.cur = q; markCur(false); // 포커스가 먼저 이동한 뒤 클릭이 끝나기 전에 화면을 또 움직이지 않아요
});
function focusCurrent() {
  const row = S.curSess?.tr && !S.curSess.tx ? $('#strip .sr.cur :is(.sb,.si)') : $('#omr .sq.cur') || $('#omr .r.cur button.b[tabindex="0"]');
  row?.focus({ preventScroll: true });
}
export function markCur(scroll = true) {
  $$('.r.cur,.sr.cur,.sq.cur').forEach(r => r.classList.remove('cur'));
  const r = S.curSess?.tr && !S.curSess.tx ? $(`#strip .sr[data-r="${S.cur}"]`) : $(`#omr .b[data-q="${S.cur}"]`)?.closest('.r') || $(`#o${S.cur}`)?.closest('.sq');
  if (r) {
    r.classList.add('cur');
    if (scroll) try {
      // 상단에 고정된 손목시계(확대·알림 포함)가 실제로 답란을 덮는 화면에서만
      // 스크롤 여유를 확보합니다. 왼쪽에 시계가 있는 넓은 화면은 그대로 둡니다.
      const header = $('.examtop'), h = header?.getBoundingClientRect(), b = r.getBoundingClientRect();
      if (h && !document.body.classList.contains('haspaper') && getComputedStyle(header).position === 'sticky' && h.right > b.left && h.left < b.right)
        r.style.scrollMarginTop = Math.ceil(h.height + 14) + 'px';
      else r.style.removeProperty('scroll-margin-top');
      r.scrollIntoView?.({ block: 'nearest' });
    } catch {}
  }
}
// 과목마다 답안지 색이 달라요 (국어 초록, 수학 빨강, 영어 파랑, 한국사 보라, 사회탐구 회색, 과학탐구 주황)
export const OMR_T = { kor: '국어 영역', math: '수학 영역', eng: '영어 영역', hist: '한국사 영역', soc: '사회탐구 영역', sci: '과학탐구 영역', tam: '탐구 영역', lang: '제2외국어/한문 영역' };
// 사진 좌표(가로 737 단위). slots: [x, y, 너비, 줄 수], shorts: [x, y, 너비, 높이], name·box: [x, y, 너비, 높이], forms·note: [x, y, 너비], tm: [x, 개수]
export const OMR_LAY = {
  std: { name: [208, 101, 159, 306], forms: [208, 418, 159], note: [383, 56, 320], slots: [[383, 80, 101, 20], [494, 80, 102, 20], [604, 80, 96, 20]], tm: [[208, 12], [400, 5], [512, 5], [602, 5], [690, 2]] },
  math: { h: 576, rh: 21, name: [235, 281, 162, 275], forms: [446, 210, 98], note: [380, 44, 335], box: [446, 152, 98, 52],
    slots: [[235, 65, 98, 9], [340, 65, 98, 9], [446, 65, 98, 3]],
    shorts: [[566, 65, 46, 238], [614, 65, 46, 238], [662, 65, 46, 238], [407, 316, 47, 240], [461, 316, 47, 240], [515, 316, 47, 240], [566, 316, 47, 240], [617, 316, 47, 240], [663, 316, 47, 240]],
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
let releaseOmrZoom;
onNavigate(() => releaseOmrZoom?.());
export function renderOMR(el, sess, mode) {
  if (el.id === 'omr') { releaseOmrZoom?.(); S.curSess = sess; S.cur = 1; }
  const spec = sess.spec, short = spec.short || [], live = el.id === 'omr', hint = live && sess.tr;
  const hintH = (q, v) => (hint ? `<em class="hint" id="h${q}" title="시험지에 고른 답">${short.includes(q) ? esc(v ?? '') : circ(v ?? '')}</em>` : '');
  // 답안지 모양: 보내 준 모의평가 답안지 사진의 비율(가로 737 : 세로 576)과 칸 위치를 그대로 따라 코드로 새로 그렸어요.
  // 좌표 단위 u = 답안지 너비의 1/737. 기관 이름·공식 문구는 쓰지 않고 수능실전 문구로 바꿨어요
  const sub = omrSub(sess), period = spec.period && !spec.naesin ? spec.period : 0, sun = mode === 'suneung';
  const sys = sess.sys || (live ? S.run?.cfg?.sys : null), is28 = sun && sys === 'y28';
  const identityOnly = live && sun && sess.tr && !sess.tx;
  const ttl = is28 && ['tam1','tam2'].includes(sess.key) ? esc(spec.name + ' 영역') : OMR_T[sub] || esc(sess.title), baseLay = OMR_LAY[sub] || OMR_LAY.std;
  // 평가원 2027 실시요강 견본(38~43쪽)의 공통 인적사항 영역과 과목별 답란 배치를 참고했습니다.
  // 통합형 2028은 공식 확정 답안지가 아닌 해당 문항 수에 맞춘 연습 양식입니다.
  const lay = !sun ? baseLay : {
    ...baseLay, note: [249, 38, 459], forms: [174, 245, 51],
    slots: sub === 'math' ? [[235, 69, 101, 10], [345, 69, 101, 5], [503, 323, 95, 6]]
      : sub === 'kor' && spec.choices ? [[270, 69, 102, 20], [381, 69, 102, 14], [534, 69, 102, 11]]
      : sub === 'hist' ? [[275, 69, 102, 20]]
      : ['tam','soc','sci'].includes(sub) ? [[270, 69, 102, 20], [577, 69, 102, 5]]
      : sub === 'lang' ? [[270, 69, 102, 20], [420, 69, 102, 10]]
      : [[270, 69, 102, 20], [420, 69, 102, 20], [570, 69, 102, 20]],
    ...(sub === 'math' ? { h: 600, rh: 21, box: [451, 69, 112, 236], shorts: [[575, 69, 55, 236], [640, 69, 55, 236], [235, 323, 45, 238], [288, 323, 45, 238], [341, 323, 45, 238], [394, 323, 45, 238], [447, 323, 45, 238], [611, 323, 45, 238], [665, 323, 45, 238]] }
      : sub === 'hist' ? { box: [436, 69, 200, 464] } : ['tam','soc','sci'].includes(sub) ? { box: [403, 69, 149, 464] } : {}),
  };
  if (sun && spec.mathLayout === 'sample28') {
    // 공개 예시의 1~21번 객관식, 22~30번 단답형 순서에 맞춘 자체 연습 양식.
    lay.slots = [[235, 69, 140, 7], [391, 69, 140, 7], [547, 69, 140, 7]];
    lay.box = [235, 255, 452, 52];
    lay.shorts = Array.from({ length: 9 }, (_, i) => [235 + 52 * i, 323, 47, 238]);
  }
  const at = (x, y, w, h, cls, inner, extra = '') => `<div class="sx ${cls}" style="--x:${x};--y:${y};--w:${w};${h != null ? `--h:${h};` : ''}"${extra}>${inner}</div>`;
  const RH = 22.3, HDR = sun && (spec.choices || ['tam1','tam2'].includes(sess.key)) ? 29 : 22; // 답란 한 줄 높이, 머리 칸 높이
  const mc = [], runs = [];
  for (let q = 1; q <= spec.q; q++) if (!short.includes(q)) mc.push(q);
  // 이어지는 번호끼리 묶고, 한 칸(열)에는 per문항까지
  const per = sub === 'math' ? 9 : 20;
  for (const q of mc) { const r = runs.at(-1); if (r && r.at(-1) === q - 1 && r.length < per) r.push(q); else runs.push([q]); }
  const colH = n => HDR + n * (lay.rh || RH);
  const colGroup = qs => sun && spec.choices ? (qs[0] >= (spec.choiceFrom || Infinity) ? '선 택 과 목' : '공 통 과 목') : sun && ['tam1','tam2'].includes(sess.key) ? (spec.tamgu ? (sess.key === 'tam2' ? '제 2 선 택' : '제 1 선 택') : esc(sess.title)) : '';
  const colHTML = qs => `<div class="colh${colGroup(qs) ? ' grouped' : ''}">${colGroup(qs) ? `<b class="colgroup">${colGroup(qs)}</b>` : ''}<span>문번</span><span>답&emsp;란</span></div>${qs.map(q => `<div class="r ${q % 5 === 0 ? 'five' : ''}"><span class="n">${q}</span>${bubbles(q, sess)}${hintH(q, sess.strip?.[q])}</div>`).join('')}`;
  const sqHTML = q => `<div class="sqh"><span class="n">${q}</span><span class="bn">번</span>${hintH(q, sess.strip?.[q])}</div><div class="sd">${['백', '십', '일'].map((l, k) => digitCol(`${q}_${k}`, sess, l)).join('')}</div><output id="o${q}">${shortVal(sess, q) ?? '-'}</output>`;
  let body = '', H = lay.h || 576, showName = true;
  const TITLE = { x: 28, y: 30, w: 210, h: 62 };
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
    let x = x0, y = x0 < TITLE.x + TITLE.w ? TITLE.y + TITLE.h + 4 : 80, rowH = 0; // 답란이 왼쪽까지 넓어지면 제목 칸 아래에서 시작해요
    const place = (w, h, cls, inner) => { if (x + w > xMax + 2 && x > x0) { x = x0; y += rowH + 14; rowH = 0; } body += at(x, y, w, h, cls, inner); x += w + 9; rowH = Math.max(rowH, h); };
    runs.forEach(r => place(101, colH(r.length), 'col', colHTML(r)));
    short.forEach(q => place(47, 213, 'sq', sqHTML(q)));
    H = Math.max(lay.h || 576, Math.ceil(y + rowH + 40));
  }
  if (fixed && lay.box) { const [x, y, w, h] = lay.box; body += at(x, y, w, h, 'sbox ' + (short.length ? 'showto' : sub === 'hist' ? 'blank' : 'tnote'),
    short.length ? `<b>단답형 답란 마킹 방법</b><p>백·십·일의 자리에 맞춰 마킹합니다. 한 자리 답은 일의 자리에 마킹합니다. 십의 자리에 0을 함께 마킹해도 같은 답으로 채점합니다.</p>`
    : sub === 'hist' ? '' : `<p>※ ${spec.tamgu ? '이 연습은 과목마다 답안지를 나눕니다. 실제 2027학년도 답안지는 한 장에 제1선택·제2선택 답란이 함께 있습니다.' : '통합사회와 통합과학은 답안지를 따로 사용합니다. 두 과목을 모두 풀어야 합니다.'}</p>`, sub === 'hist' ? ' aria-hidden="true"' : ''); }
  // 왼쪽 칸: 감독관 전용 공간과 수험생 기재란을 분리하고 수험번호 기재·마킹을 모두 제공해요.
  // 수학은 답란이 제목 옆(x 235)에서 시작하므로 제목 칸을 그 앞에서 끝내요
  const titleW = Math.min(TITLE.w, ...(fixed ? lay.slots : []).filter(s => s[1] < TITLE.y + TITLE.h).map(s => s[0] - 4 - TITLE.x));
  let L = at(TITLE.x, TITLE.y, titleW, TITLE.h, 'sh1', `<small>${is28 ? "2028학년도 연습용 답안지" : "수능실전 연습용 답안지"}</small><div class="sh2">${period ? `<b class="per">${period}</b><em>교시</em>` : ''}<strong class="stt${ttl.length <= 6 ? ' sp' : ''}">${ttl}</strong></div>`);
  const name = `<div class="nr"><i>성&emsp;명</i><input id="nm" maxlength="10" value="${esc(sess.name ?? '')}" aria-label="성명"${sun ? ' aria-required="true"' : ''}></div>`;
  if (sun) {
    L += at(28, 101, 169, 41, 'sbox supervisor', '<b>결시자 확인 · 감독관용</b><p>수험생은 이 칸을 표기하지 않습니다.</p>');
    L += at(28, 146, 176, 24, 'snote', '※ 문제지에 안내된 필적 확인 문구를 아래 칸에 옮겨 적습니다.');
    L += at(28, 172, 169, 38, 'hwbox', `<i>필&ensp;적<br>확인란</i><div class="hwin"><b class="hwq">연습 문구: ${HANDWRITE}</b><input id="hw" maxlength="60" aria-label="필적확인 문구" aria-required="true" value="${esc(sess.hw || '')}"></div>`);
    L += at(28, 214, 138, 23, 'namebox candidate-name', name);
    L += at(28, 237, 138, 257, 'idbox', `<i class="bh">수&ensp;험&ensp;번&ensp;호</i><div class="digits">${[...Array(8)].map((_, k) => digitCol(`id${k}`, sess, '') + (k === 3 ? '<span class="dash">-</span>' : '')).join('')}</div>`);
  } else {
    L += at(28, 101, 169, 41, 'namebox', `<div class="nr"><i>학교(학원)</i><input id="school" maxlength="30" aria-label="학교 또는 학원" value="${esc(sess.school ?? '')}"></div>${name}`);
    L += at(28, 172, 138, 310, 'idbox', `<i class="bh">학년 · 반 · 번호</i><div class="digits">${digitCol('g', sess, '학년')}${digitCol('c0', sess, '반')}${digitCol('c1', sess, '')}${digitCol('n0', sess, '번호')}${digitCol('n1', sess, '')}</div>`);
  }
  L += at(28, 508, 169, 43, 'sign', `<i>감독관<br>확&ensp;인</i><span>서명<br>또는<br>날인</span><p>감독관이 기재 사항을 확인하는 칸입니다.</p>`);
  // 문형·선택과목은 사진의 빈자리(가운데 아래)에 둬요
  let F = '';
  if (sun && hasForm(sess)) F += `<div class="formbox"><i>문형</i>${chipMark('form', 1, '홀수형', sess)}${chipMark('form', 2, '짝수형', sess)}</div>`;
  if (sun && spec.choices) F += `<div class="formbox"><i>선택과목</i>${spec.choices.map((t, k) => chipMark('choice', k + 1, t, sess)).join('')}</div>`;
  if (sun && spec.tamgu) F += `<div class="formbox"><i>${sess.key === 'tam2' ? '제2선택' : '제1선택'} 과목</i><b class="tg">${esc(sess.choice || '')}</b></div>`;
  const nm = !sun && showName ? at(...lay.name, 'ngwrap', nameGrid()) : '';
  const helper = live && sun ? `<details class="omr-name-assist"><summary>성명 자모 입력 연습 · 선택</summary><div class="sheet name-assist-grid">${nameGrid()}</div></details>` : '';
  const fm = F ? at(...(sun || showName ? lay.forms : [28, 486, 169]), null, 'forms', F) : '';
  const tm = lay.tm.map(([x, k]) => at(x, 18, k * 12, 11, 'tmg', '<i></i>'.repeat(k), ' aria-hidden="true"')).join('');
  // 옮기기 연습도 실제 시험처럼 본령 전에 인적사항을 작성할 수 있게 합니다.
  // 답란은 옮기기 시작 시까지 DOM에 만들지 않으므로 미리 마킹할 수 없습니다.
  el.innerHTML = identityOnly ? `<details class="candidate-fold" open><summary>수험생 정보 먼저 작성</summary><div class="omrscroll"><div class="omr sheet identity-only" data-sub="${sub}">${L}${fm}</div></div>${helper}</details>`
    : `<div class="omrscroll"><div class="omr sheet${hint ? ' tr' : ''}" data-sub="${sub}" style="aspect-ratio:737/${H};--print-width:${Math.min(246, 190*737/H).toFixed(2)}mm">${tm}
    ${L}${nm}${fm}${at(lay.note[0], lay.note[1], lay.note[2], null, 'snote top', '※ 검은색 컴퓨터용 사인펜으로만 마킹하고, 연필·샤프는 사용하지 않습니다. 고칠 때는 수정테이프를 사용합니다.')}${body}
    ${at(572, H - 22, 140, 14, 'sfoot', '수능실전 연습용 답안지')}${at(722, H - 64, 6, 22, 'tms', '<i></i><i></i>', ' aria-hidden="true"')}${at(16, H - 40, 6, 12, 'tmb', '', ' aria-hidden="true"')}</div></div><p class="kbd">숫자 1~5로 객관식 마킹 · ↑↓로 문항 이동${short.length ? ' · 단답형은 Enter로 자리 선택' : ''}</p>${live ? '<p class="swipehint">성명·수험번호 기재와 마킹·필적확인란을 먼저 확인하세요.</p>' : ''}${helper}`;
  if (live && !identityOnly && !sess.ce?.paper) {
    const sc = $('.omrscroll', el);
    sc.id = 'exam-sheet-scroll';
    sc.insertAdjacentHTML('beforebegin', '<div class="omr-size"><button type="button" class="btn" id="omr-size" aria-pressed="false" aria-controls="exam-sheet-scroll">답안지 확대</button><span id="omr-size-hint">작은 마킹 칸을 크게 볼 수 있습니다.</span><div class="omr-pan" hidden role="group" aria-label="답안지 가로 이동"><button type="button" class="btn" id="omr-left" aria-controls="exam-sheet-scroll">← 왼쪽</button><button type="button" class="btn" id="omr-right" aria-controls="exam-sheet-scroll">오른쪽 →</button></div></div>');
    const toggle = $('#omr-size', el), label = $('#omr-size-hint', el), run = S.run;
    const pan = $('.omr-pan', el), left = $('#omr-left', el), right = $('#omr-right', el);
    const syncPan = () => {
      const max = sc.scrollWidth - sc.clientWidth;
      pan.hidden = !sc.classList.contains('omr-zoom') || max <= 1;
      left.disabled = sc.scrollLeft <= 1;
      right.disabled = sc.scrollLeft >= max - 1;
    };
    const move = direction => { sc.scrollLeft += direction * Math.max(160, sc.clientWidth * .65); syncPan(); };
    left.onclick = () => move(-1); right.onclick = () => move(1);
    sc.addEventListener('scroll', syncPan);
    const setZoom = on => {
      sc.classList.toggle('omr-zoom', on);
      toggle.setAttribute('aria-pressed', String(on));
      label.textContent = on ? '확대 중 · 가로로 이동할 수 있습니다. 다시 누르면 답안지 전체가 보입니다.' : '작은 마킹 칸을 크게 볼 수 있습니다.';
      syncPan();
    };
    // 작은 데스크톱에서는 실제 답안지의 비율은 그대로 두고 터치·마우스 표기 칸을
    // 충분히 크게 보여줍니다. 사용자가 직접 선택한 크기는 이어 보기에도 유지합니다.
    const auto = () => matchMedia('(min-width:1000px)').matches && !matchMedia('(pointer:coarse)').matches && sc.clientWidth < 1280;
    const syncZoom = () => {
      if (!sc.isConnected || S.run !== run) { releaseOmrZoom?.(); return; }
      setZoom(typeof run?.omrZoom === 'boolean' ? run.omrZoom : auto());
    };
    const release = () => { window.removeEventListener('resize', syncZoom); sc.removeEventListener('scroll', syncPan); if (releaseOmrZoom === release) releaseOmrZoom = null; };
    releaseOmrZoom = release;
    window.addEventListener('resize', syncZoom);
    syncZoom();
    toggle.onclick = () => {
      const on = toggle.getAttribute('aria-pressed') !== 'true';
      // 이미 칠한 답안과 입력 요소를 그대로 둔 채 용지 크기만 바꿉니다.
      setZoom(on);
      if (run && S.run === run) { run.omrZoom = on; saveRun(true); }
    };
  }
  if (live) { for (const q of Object.keys(sess.tapes || {})) { const r = $(`.b[data-q="${CSS.escape(q)}"]`, el)?.closest(".r,.dcol"); if (r) { r.classList.add('taping'); r.setAttribute('aria-busy', 'true'); } } const sc = $('.omrscroll', el); sc.scrollLeft = sun ? 0 : sc.scrollWidth;
    $$('.sq', el).forEach(r => { r.tabIndex = -1; r.setAttribute('aria-label', $('.sqh .n', r).textContent + '번 단답형'); });
  } // 화면보다 넓으면 답란부터 보여요
  if (el.id === 'omr') setTimeout(() => markCur(false)); // 첫 문항 강조만 하고 인적사항을 건너뛰지 않아요.
  const saveIdentity = () => { if (live) saveRun(true); };
  initName(el, name => { sess.name = name; saveIdentity(); });
  bindWrittenId(el, sess, saveIdentity, toast);
  const hw = $('#hw', el); if (hw) hw.oninput = e => { sess.hw = e.target.value; saveIdentity(); };
  const school = $('#school', el); if (school) school.oninput = e => { sess.school = e.target.value; saveIdentity(); };
  // Tab은 문항(또는 자리) 줄마다 한 번만 서고, 줄 안에서는 ←→로 옮겨요 (Home·End도 돼요)
  const markTab = (row, target) => $$('button.b', row).forEach(b => b.tabIndex = b === target ? 0 : -1);
  $$('.r,.dcol', el).forEach(r => markTab(r, $('button.b.on', r) || $('button.b', r)));
  el.onkeydown = e => { // onkeydown이라 renderOMR를 다시 불러도 한 번만 붙어요
    if (skipMarkKey(e)) return;
    const row = e.target.closest?.('.r,.dcol'); if (!row || !e.target.matches('button.b')) return;
    const bs = $$('button.b', row), at = bs.indexOf(e.target), col = row.classList.contains('dcol');
    if (col && row.closest('.sq') && /^Arrow(Left|Right)$/.test(e.key)) {
      const cols = $$('.dcol', row.closest('.sq')), next = cols[cols.indexOf(row) + (e.key === 'ArrowRight' ? 1 : -1)];
      e.preventDefault(); e.stopPropagation(); next?.querySelector('button.b[tabindex="0"]')?.focus(); return;
    }
    // 세로 숫자 칸(수험번호 등)은 ↑↓로 칸 안을 움직이고, 0~9는 그 칸의 숫자를 눌러요
    if (col && /^[0-9]$/.test(e.key)) {
      e.preventDefault(); e.stopPropagation();
      if (row.classList.contains('taping') || sess.tapes?.[e.target.dataset.q]) return;
      bs[+e.key]?.click(); bs[+e.key]?.focus(); return;
    }
    if (col && /^(Backspace|Delete)$/.test(e.key)) {
      e.preventDefault(); e.stopPropagation();
      if (row.classList.contains('taping') || sess.tapes?.[e.target.dataset.q]) return;
      // 숫자 0은 답 자체입니다. 지우기는 별도 키로 지금 자리만, 수정테이프 규칙도 그대로 적용합니다.
      bs.filter(b => b.classList.contains('on')).forEach(b => b.click());
      markTab(row, e.target); return;
    }
    const nx = col ? 'ArrowDown' : 'ArrowRight', pv = col ? 'ArrowUp' : 'ArrowLeft';
    const to = e.key === nx ? at + 1 : e.key === pv ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : -1;
    if (col && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); }
    if (to < 0 || to >= bs.length) return;
    e.preventDefault(); e.stopPropagation(); bs.forEach((b, i) => b.tabIndex = i === to ? 0 : -1); bs[to].focus();
  };
  el.onclick = e => {
    const b = e.target.closest('.b') || e.target.closest('.chip')?.querySelector('.b'); if (!b || (live && sess.t0 != null && Date.now() >= sess.t0 + sess.spec.min * 60000)) return;
    const q = b.dataset.q, answer = /^\d+(_\d)?$/.test(q), v = +b.dataset.v, m = sess.marks[q] || (sess.marks[q] = []);
    const group = b.closest('.r,.dcol'); if (group && b.matches('button.b')) markTab(group, b);
    // 아이폰·아이패드·맥 사파리는 버튼을 눌러도 포커스가 옮겨지지 않아요. 누른 문항을 현재 문항으로 맞춰야 이어서 누른 숫자 키가 다른 문항에 칠해지지 않아요
    if (live && answer && S.cur !== parseInt(q, 10)) { S.cur = parseInt(q, 10); markCur(false); }
    const i = m.indexOf(v), row = b.closest('.r') || (answer && q.includes('_') ? b.closest('.dcol') : null);
    if (sess.tapes?.[q] || row?.classList.contains('taping')) return;
    // 실전에서는 칠한 답을 수정테이프로 지우고 다시 칠합니다. 이 옵션을 켜면 그동안 그 문항을 건드릴 수 없습니다
    if (live && answer && m.length && S.run?.cfg?.fix === 'tape' && row) {
      row.classList.add('taping'); row.setAttribute('aria-busy', 'true');
      if (!sess.taped) { sess.taped = 1; toast('수정테이프로 고치는 중입니다. 6초 뒤에 새 답이 칠해집니다.'); }
      (sess.tapes ||= {})[q] = { value: i < 0 ? v : null, erase: i >= 0, at: Date.now() + TAPE_MS };
      saveRun(true);
      return;
    }
    if (i >= 0) { m.splice(i, 1); if (answer) sess.edits++; }
    else { if (m.length) { if (answer) sess.edits++; $$(`.b[data-q="${q}"].on`, el).forEach(x => x.classList.remove('on')); m.length = 0; } m.push(v); }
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
    if (live) saveRun(true);
  }
}
export function shortVal(sess, q) {
  let s = '';
  for (let k = 0; k < 3; k++) { const m = sess.marks[`${q}_${k}`] || []; if (m.length > 1) return '중복'; if (m.length) { if (!Number.isInteger(m[0]) || m[0] < 0 || m[0] > 9) return '오류'; s += m[0]; } else if (s) return '오류'; }
  return s === '' ? null : String(+s);
}
export function checkSheet(sess) {
  settleTapes(sess, Math.min(Date.now(), sess.t0 + sess.spec.min * 60000));
  if (Object.keys(sess.tapes || {}).length) { toast('수정테이프로 지우는 중인 문항이 있습니다. 수정이 끝난 뒤 제출하세요.'); return false; }
  const w = [], required = S.run.mode === 'suneung' ? candidateIssues(sess) : [];
  if (S.run.mode === 'suneung') {
    if (hasForm(sess) && ((sess.marks.form || []).length !== 1 || ![1,2].includes(sess.marks.form?.[0]))) w.push('문형(홀수형/짝수형)을 마킹하지 않았습니다');
  }
  const empty = [], dup = [], gap = [], invalid = [];
  for (let q = 1; q <= sess.spec.q; q++) {
    if ((sess.spec.short || []).includes(q)) { const v = shortVal(sess, q); if (v == null) empty.push(q); else if (v === '오류') gap.push(q); else if (isNaN(v)) dup.push(q); continue; }
    const m = sess.marks[q] || [];
    if (!m.length) empty.push(q);
    else if (m.length > 1) dup.push(q);
    else if (!Number.isInteger(m[0]) || m[0] < 1 || m[0] > (sess.spec.nch?.[q] === 4 ? 4 : 5)) invalid.push(q);
  }
  if (gap.length) w.push(`단답형 ${gap.length}문항의 마킹 자리 또는 숫자를 확인하세요`);
  if (invalid.length) w.push(`객관식 ${invalid.length}문항의 잘못된 마킹을 확인하세요`);
  if (!required.length && !w.length && !empty.length && !dup.length) return true;
  // 제출 전 점검: 빈 문항 · 중복 마킹을 번호로 보여 주고, 누르면 해당 문항으로 이동
  const qs = (t, list, c) => (list.length ? `<div class="pre ${c}"><p>${t} <b>${list.length}</b></p><div class="prej">${list.map(q => `<button type="button" class="prejb" data-j="${q}">${q}</button>`).join('')}</div></div>` : '');
  const noForm = w[0]?.startsWith('문형');
  const sum = [...w, ...(empty.length ? [`빈 문항 ${empty.length}개`] : []), ...(dup.length ? [`두 개 이상 마킹한 문항 ${dup.length}개 · 실제 시험에서는 오답 처리`] : [])];
  return new Promise(res => {
    const previous = document.activeElement === document.body ? $('#submit') : document.activeElement;
    const back = () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div class="dlgbox precheck" role="dialog" aria-modal="true" aria-labelledby="preh"><h3 id="preh">제출 전 점검</h3>${required.length ? `<div class="pre required"><p>필수 기재 사항</p>${required.map(r => `<button type="button" class="btn" data-field="${r.field}">${esc(r.text)} · 이동</button>`).join('')}</div>` : ''}<p class="prew">${sum.map(esc).join('<br>')}</p>${noForm ? '<div class="pre"><div class="prej"><button type="button" class="btn" data-form>문형 마킹 · 이동</button></div></div>' : ''}${qs('빈 문항', empty, 'empty')}${qs('중복 마킹', dup, 'dup')}${qs('잘못된 마킹', invalid, 'dup')}${qs('단답형 자리 오류', gap, 'dup')}${empty.length || dup.length || invalid.length || gap.length ? '<small class="muted">번호를 누르면 해당 문항으로 이동</small>' : ''}<div class="dlgact"><button class="btn" data-a="0">계속 풀기</button>${required.length ? '<button class="btn pri" disabled aria-disabled="true">필수 사항을 먼저 입력</button>' : '<button class="btn pri" data-a="1">그대로 제출</button>'}</div></div>`;
    d.onclick = e => {
      const f = e.target.closest('[data-field]'); if (f) { const k=f.dataset.field; const target=k==='choice'?($(`#omr .b[data-q="choice"][data-v="${sess.spec.choices?.indexOf(sess.choice)+1}"]`)||$('#omr .b[data-q="choice"]'))?.closest('.chip'):/^id\d$/.test(k)?$(`#omr .b[data-q="${k}"]`):$(`#${k}`); d.remove(); res(false); target?.scrollIntoView({block:'center'}); target?.focus(); return; }
      if (e.target.closest('[data-form]')) { const chip = $('#omr .b[data-q="form"]')?.closest('.chip'); d.remove(); res(false); chip?.scrollIntoView({ block: 'center' }); chip?.focus(); return; }
      const j = e.target.closest('[data-j]');
      if (j) { d.remove(); res(false); jumpTo(+j.dataset.j); return; }
      const b = e.target.closest('[data-a]'); if (b) { d.remove(); if (b.dataset.a !== '1') back(); res(b.dataset.a === '1'); }
    };
    d.cancel = () => { back(); res(false); };
    document.body.append(d); ($('.required [data-field]', d) || $('[data-a="1"]', d))?.focus({ preventScroll: true });
  });
}
export function jumpTo(q) {
  const r = $(`#omr .b[data-q="${q}"]`)?.closest('.r') || $(`#omr .b[data-q="${q}_0"]`)?.closest('.sq'); if (!r) return;
  S.cur = q; markCur(); focusCurrent();
  $$('.jumped').forEach(x => x.classList.remove('jumped')); r.classList.add('jumped'); setTimeout(() => r.classList.remove('jumped'), 2400);
  try { r.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); } catch {}
}
