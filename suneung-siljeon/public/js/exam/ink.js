// 답안지에 직접 쓰는 글씨(성명 · 필적 확인란). 획은 시험 중 임시 답안에만 두고 점수 기록이나 AI에 보내지 않습니다.
import { $$ } from '../core/util.js';

const SIZE = { hw: [266, 72], nm: [165, 42] }, MAX = 6000; // 칸 크기(답안지 좌표)와 한 칸에 담는 점의 수
const path = pts => { let d = `M${pts[0]} ${pts[1]}`; if (pts.length === 2) return d + 'h.1'; for (let i = 2; i < pts.length; i += 2) d += `L${pts[i]} ${pts[i + 1]}`; return d; };
const strokes = (sess, k) => (Array.isArray(sess.idInk?.[k]) ? sess.idInk[k] : []);
const paint = (svg, list) => { svg.innerHTML = list.map(p => `<path d="${path(p)}"/>`).join(''); };

export function clearInk(el, sess, save) {
  delete sess.idInk; $$('.ink-layer', el).forEach(svg => { svg.dispatchEvent(new Event('md-ink-clear')); paint(svg, []); }); save();
}
export function bindInk(el, sess, save) {
  $$('[data-ink]', el).forEach(box => {
    const k = box.dataset.ink, [w, h] = SIZE[k];
    box.insertAdjacentHTML('beforeend', `<svg class="ink-layer" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"></svg>`);
    const svg = box.lastElementChild; let now = null, line = null, surface = null, pointer = null;
    paint(svg, strokes(sess, k));
    const add = e => {
      // 현재 획은 처음 닿은 화면 좌표계에 맞춰요. 새 긴급 안내가 시계 높이를
      // 바꾸더라도 안내를 늦추거나 펜의 세로 좌표를 왜곡하지 않습니다.
      const r = surface, clamp = (v, m) => Math.round(Math.max(0, Math.min(m, v)) * 10) / 10;
      const x = clamp((e.clientX - r.left) / r.width * w, w), y = clamp((e.clientY - r.top) / r.height * h, h), n = now.length;
      if (n && Math.hypot(x - now[n - 2], y - now[n - 1]) < .8) return;
      now.push(x, y); line.setAttribute('d', path(now));
    };
    svg.onpointerdown = e => {
      if (now || strokes(sess, k).reduce((n, p) => n + p.length, 0) > MAX) return;
      const initial = svg.getBoundingClientRect(); if (!initial.width || !initial.height) return;
      e.preventDefault(); try { svg.setPointerCapture(e.pointerId); } catch {}
      surface = initial; pointer = e.pointerId; now = []; svg.setAttribute('data-ink-active', ''); line = document.createElementNS('http://www.w3.org/2000/svg', 'path'); svg.append(line); add(e);
    };
    // A second finger (or palm) must not add points or end the pen's stroke.
    svg.onpointermove = e => {
      if (!now || e.pointerId !== pointer) return;
      const samples = e.getCoalescedEvents?.(); for (const p of samples?.length ? samples : [e]) add(p);
    };
    svg.onpointerup = svg.onpointercancel = svg.onlostpointercapture = e => {
      if (!now || e.pointerId !== pointer) return;
      const ink = sess.idInk ||= {}; (ink[k] = strokes(sess, k)).push(now); now = null; line = null; surface = null; pointer = null; svg.removeAttribute('data-ink-active'); save();
    };
    svg.addEventListener('md-ink-clear', () => {
      // Erasing while another finger is still down cancels that unfinished stroke.
      const active = pointer; now = null; line = null; surface = null; pointer = null; svg.removeAttribute('data-ink-active');
      if(active!==null)try{if(svg.hasPointerCapture(active))svg.releasePointerCapture(active);}catch{}
    });
  });
}
