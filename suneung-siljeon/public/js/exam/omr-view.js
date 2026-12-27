// 답안지를 화면에 놓는 방법. 배치는 바꾸지 않습니다.
// 태블릿·컴퓨터는 답안지 한 장을 창에 맞추고, 휴대폰은 위에 답안지 전체, 아래에 같은 답안지를 크게 보여 줍니다.
import { S } from '../core/state.js';
import { onNavigate } from '../core/router.js';
import { $, $$ } from '../core/util.js';
import { saveRun } from './draft.js';
import { bindInk, clearInk } from './ink.js';

let release, pin; // pin: 방금 눌러 이동한 자리의 이름
onNavigate(() => release?.());
export const releaseView = () => release?.();
const scroller = () => $('#exam-sheet-scroll');
export const isLoupe = () => document.body.classList.contains('loupe');
// Printed bubbles are only ~25 reference units apart. On touch screens the
// interactive paper needs enough physical CSS pixels, not only the viewport width.
const narrow = matchMedia('(max-width:999px),(max-height:500px),(pointer:coarse) and (max-width:1599px),(pointer:coarse) and (max-height:1150px)');
const box = (sc, t) => { const a = sc.getBoundingClientRect(), b = t.getBoundingClientRect(); return { l: b.left - a.left + sc.scrollLeft, t: b.top - a.top + sc.scrollTop, w: b.width, h: b.height }; };
const show = (sc, t, smooth) => { const b = box(sc, t); sc.scrollTo({ left: Math.max(0, b.l - 10), top: Math.max(0, b.t - 6), behavior: smooth ? 'smooth' : 'instant' }); };
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const cell = q => $(`#omr .b[data-q="${q}"]`)?.closest('.r') || $(`#omr .b[data-q="${q}_2"]`)?.closest('.sq');

// 크게 보는 화면에서 다음 문항이 가려지면 그 문항이 위로 오게 넘깁니다. 한 줄씩 자꾸 움직이지 않습니다.
export function followNext(q) {
  const sc = scroller(), next = isLoupe() && cell(q + 1); if (!next) return;
  const b = box(sc, next), inside = b.l >= sc.scrollLeft - 2 && b.l + b.w <= sc.scrollLeft + sc.clientWidth + 2 && b.t + Math.min(b.h, 60) <= sc.scrollTop + sc.clientHeight;
  if (!inside) { pin = null; show(sc, next, !calm()); }
}
const chipsOf = el => {
  const list = [['id', '수험생 정보', $('.namebox', el)]];
  $$('.sx.col:not(.side)', el).forEach(c => { const n = $$('.n', c).map(x => x.textContent); if (n.length) list.push(['q' + n[0], n.length > 1 ? `${n[0]}~${n.at(-1)}` : n[0], c]); });
  const rows = new Map(); // 단답형은 같은 줄에 이어진 번호끼리 묶습니다
  $$('.sx.sq', el).forEach(c => { const n = +$('.sqh .n', c).textContent, y = c.style.getPropertyValue('--y'), g = rows.get(y)?.at(-1); if (g && g.to === n - 1) g.to = n; else rows.set(y, [...(rows.get(y) || []), { from: n, to: n, c }]); });
  for (const g of [...rows.values()].flat()) list.push(['q' + g.from, `단답 ${g.from === g.to ? g.from : g.from + '~' + g.to}`, g.c]);
  return list;
};

export const penButtons = '<button type="button" class="btn" id="omr-pen" aria-pressed="false">손글씨 쓰기</button><button type="button" class="btn" id="omr-wipe" hidden>글씨 지우기</button>';
export function wirePen(el, sess, reveal) {
  const save = () => saveRun(true), pen = $('#omr-pen', el), wipe = $('#omr-wipe', el);
  bindInk(el, sess, save);
  pen.onclick = () => {
    const on = pen.getAttribute('aria-pressed') !== 'true';
    pen.setAttribute('aria-pressed', String(on)); el.toggleAttribute('data-pen', on); wipe.hidden = !on; pen.textContent = on ? '쓰기 끝내기' : '손글씨 쓰기';
    if (on) reveal?.();
  };
  wipe.onclick = () => clearInk(el, sess, save);
}

export function mountView(el, sess, { phrase, keep }) {
  el.removeAttribute('data-pen');
  pin = null;
  const sc = $('.omrscroll', el), sheet = $('.omr.sheet', el), run = S.run, save = () => saveRun(true);
  sc.id = 'exam-sheet-scroll';
  const chips = chipsOf(el), ink = !!$('[data-ink]', el);
  sc.insertAdjacentHTML('beforebegin', `<div class="omr-map" aria-hidden="true"><i class="omr-here"></i></div><div class="omr-jump" role="group" aria-label="답안지 위치">${chips.map(([k, t]) => `<button type="button" data-jump="${k}">${t}</button>`).join('')}</div>
    <div class="omr-size"><button type="button" class="btn" id="omr-size" aria-pressed="false" aria-controls="exam-sheet-scroll">답안지 확대</button>${ink ? penButtons : ''}
    <span id="omr-size-hint"></span>${phrase ? `<p class="omr-phrase">필적 확인 문구 <b>${phrase}</b></p>` : ''}<div class="omr-pan" hidden role="group" aria-label="답안지 가로 이동"><button type="button" class="btn" id="omr-left" aria-controls="exam-sheet-scroll">← 왼쪽</button><button type="button" class="btn" id="omr-right" aria-controls="exam-sheet-scroll">오른쪽 →</button></div></div>`);
  const map = $('.omr-map', el), here = $('.omr-here', map), toggle = $('#omr-size', el), pan = $('.omr-pan', el), left = $('#omr-left', el), right = $('#omr-right', el);

  // 위쪽 전체 모습: 실제 답안지를 복사해 그리고, 문항 찾기나 채점에 섞이지 않게 분리해 둡니다.
  const host = document.createElement('div'); map.prepend(host);
  const shade = host.attachShadow({ mode: 'closed' }), view = document.createElement('div');
  shade.innerHTML = '<link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="css/exam.css"><link rel="stylesheet" href="css/omr-form.css"><style>:host{display:block}.omr.sheet{width:100%!important;pointer-events:none;box-shadow:none;border-radius:0}input,textarea{pointer-events:none}</style>';
  shade.append(view);
  // 축소본보다 먼저 손으로 쓸 수 있게 원본과 같은 가로세로 비율로 자리를 잡습니다.
  map.style.aspectRatio = sheet.style.aspectRatio;
  let frame = 0, firstDraw = 0;
  // 처음 그리거나 필기 획을 더하고 지울 때만 구조가 달라집니다.
  // 마킹·지우개·필기 중에는 바뀐 칸만 복사하고, 입력값은 자동으로 채워진 다른 자리까지 맞춥니다.
  const dirty = new Set(), fields = ['class', 'd', 'aria-pressed', 'aria-busy'];
  let copies;
  const draw = () => {
    frame = 0; if (!sheet.isConnected || !isLoupe()) return;
    if (!copies) {
      const c = sheet.cloneNode(true), nodes = $$('*', c);
      copies = new WeakMap([[sheet, c]]);
      $$('*', sheet).forEach((x, i) => copies.set(x, nodes[i]));
      $$('[id]', c).forEach(x => x.removeAttribute('id'));
      $$('button,input,textarea', c).forEach(x => x.tabIndex = -1);
      $$('.cur', c).forEach(x => x.classList.remove('cur'));
      view.replaceChildren(c);
    } else {
      for (const x of dirty) {
        const clone = copies.get(x);
        if (!clone) continue;
        for (const name of fields) {
          const value = x.getAttribute(name);
          if (value === null) clone.removeAttribute(name);
          else if (clone.getAttribute(name) !== value) clone.setAttribute(name, value);
        }
        clone.classList.remove('cur');
      }
    }
    dirty.clear();
    for (const x of $$('input,textarea', sheet)) {
      const clone = copies.get(x);
      if (clone && clone.value !== x.value) clone.value = x.value;
    }
  };
  const later = () => {
    if (frame || firstDraw || !isLoupe()) return;
    if (view.firstChild) frame = requestAnimationFrame(draw);
    else {
      // 수백 개의 답란을 한 번 더 그리기 전에 첫 화면과 본령 직후의 소리·입력을 처리합니다.
      frame = requestAnimationFrame(() => {
        frame = 0;
        firstDraw = setTimeout(() => { firstDraw = 0; draw(); }, 80);
      });
    }
  };
  const watch = new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'childList') { copies = null; break; }
      if (copies) dirty.add(change.target);
    }
    later();
  });
  watch.observe(sheet, { subtree: true, childList: true, attributes: true, attributeFilter: fields });
  sheet.addEventListener('input', later);

  const sync = () => {
    const max = sc.scrollWidth - sc.clientWidth;
    pan.hidden = isLoupe() || !sc.classList.contains('omr-zoom') || max <= 1;
    left.disabled = sc.scrollLeft <= 1; right.disabled = sc.scrollLeft >= max - 1;
    if (!isLoupe()) return;
    const W = sheet.offsetWidth || 1, H = sheet.offsetHeight || 1, pc = v => (v * 100).toFixed(2) + '%';
    here.style.cssText = `left:${pc(sc.scrollLeft / W)};top:${pc(sc.scrollTop / H)};width:${pc(Math.min(1, sc.clientWidth / W))};height:${pc(Math.min(1, sc.clientHeight / H))}`;
    const near = pin || chips.map(([k, , t]) => { const b = box(sc, t); return [k, Math.abs(b.l - sc.scrollLeft - 10) + 2 * Math.max(0, b.t - sc.scrollTop - sc.clientHeight * .6, sc.scrollTop - b.t - b.h + 60)]; }).sort((a, b) => a[1] - b[1])[0]?.[0];
    $$('.omr-jump button', el).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.jump === near)));
    el.dataset.at = near === 'id' ? 'id' : 'q';
  };
  const jump = (k, smooth = !calm()) => { const t = chips.find(c => c[0] === k)?.[2]; if (t) { pin = k; show(sc, k === 'id' ? $('.hwbox', el) || t : t, smooth); sync(); } };
  $('.omr-jump', el).onclick = e => { const b = e.target.closest('[data-jump]'); if (b) jump(b.dataset.jump); };
  const free = () => { pin = null; };
  sc.addEventListener('wheel', free, { passive: true }); sc.addEventListener('touchmove', free, { passive: true }); sc.addEventListener('pointerdown', e => { if (!e.target.closest('.b,.chip')) free(); });
  const drag = e => { free(); const r = map.getBoundingClientRect(); sc.scrollTo({ left: (e.clientX - r.left) / r.width * sheet.offsetWidth - sc.clientWidth / 2, top: (e.clientY - r.top) / r.height * sheet.offsetHeight - sc.clientHeight / 2, behavior: 'instant' }); };
  map.onpointerdown = e => { e.preventDefault(); try { map.setPointerCapture(e.pointerId); } catch {} drag(e); map.onpointermove = drag; };
  map.onpointerup = map.onpointercancel = () => { map.onpointermove = null; };

  const step = d => { sc.scrollLeft += d * Math.max(160, sc.clientWidth * .65); sync(); };
  left.onclick = () => step(-1); right.onclick = () => step(1);
  const setZoom = on => {
    sc.classList.toggle('omr-zoom', on); toggle.setAttribute('aria-pressed', String(on));
    toggle.textContent = on ? '한 장으로 보기' : '답안지 확대';
    $('#omr-size-hint', el).textContent = on ? '답안지를 확대했습니다. 가로로 이동할 수 있습니다.' : '답안지 한 장이 모두 보입니다.';
    sync();
  };
  // 처음에는 답안지 한 장이 모두 보입니다. 직접 확대한 크기는 이어 보기에도 유지합니다.
  const resize = () => {
    if (!sc.isConnected || S.run !== run) return release?.();
    const was = isLoupe(), body = document.body, now = narrow.matches || body.classList.contains('haspaper');
    if (was !== now) body.classList.toggle('loupe', now);
    setZoom(!now && run?.omrZoom === true); later();
  };
  const paper = new MutationObserver(() => { if (isLoupe() !== (narrow.matches || document.body.classList.contains('haspaper'))) resize(); });
  paper.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  toggle.onclick = () => { const on = toggle.getAttribute('aria-pressed') !== 'true'; setZoom(on); if (run && S.run === run) { run.omrZoom = on; save(); } };

  if (ink) wirePen(el, sess, () => isLoupe() ? jump('id') : $('.hwbox', el).scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  const off = () => { watch.disconnect(); paper.disconnect(); document.body.classList.remove('loupe'); cancelAnimationFrame(frame); clearTimeout(firstDraw); window.removeEventListener('resize', resize); sc.removeEventListener('scroll', sync); if (release === off) release = null; };
  release = off;
  window.addEventListener('resize', resize); sc.addEventListener('scroll', sync, { passive: true });
  resize();
  if (keep) sc.scrollTo({ ...keep, behavior: 'instant' });
  else if (isLoupe()) jump(ink && document.body.classList.contains('locked') ? 'id' : chips[1]?.[0], false);
  sync();
}
