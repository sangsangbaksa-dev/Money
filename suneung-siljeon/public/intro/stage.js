// 소개 첫 화면의 모션그래픽: 본령, 마킹, 채점, 성적 기록이 한 그림 안에서 이어집니다.
// 시각 t(초) 하나로 모든 자리를 계산하므로 아무 때나 멈추거나 장면으로 건너뛸 수 있습니다. 숫자는 예시입니다.
import { watchParts } from '../js/widgets/watch.js';
import { signAt, signature, signingHand, signStart, visitSeconds } from '../js/widgets/proctor.js';
import { ac, playVisit, stopPreview } from '../js/lib/noise.js';

const NS = 'http://www.w3.org/2000/svg';
export const SCENES = [['본령', 0], ['마킹', 3.6], ['채점', 15.8], ['성적 기록', 19.4]], END = 24.9, STILL = 19;
const VISIT = 3.6, MARK = 7.65, strokeTime = .21;
// 두 번째 열의 첫 문항까지 팔 전체를 옮길 때는 칸 사이보다 길게 잡습니다.
const markAt = i => MARK + i * .37 + (i >= 10 ? .49 : 0);
const ANS = [3, 1, 4, 2, 5, 3, 2, 4, 1, 5, 2, 3, 4, 1, 3, 5, 2, 4, 1, 2], WRONG = [7, 14, 18], PAST = [62, 71, 78, 84], GOAL = 90;
const clamp = x => Math.max(0, Math.min(1, x)), ease = x => (x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2), out = x => 1 - (1 - x) ** 3;
const part = (t, a, b) => clamp((t - a) / (b - a));
// 시각별 값 사이를 부드럽게 잇습니다. key(t, 0, 10, 2, 50): 0초에 10, 2초에 50
const key = (t, ...k) => {
  if (t <= k[0]) return k[1];
  for (let i = 2; i < k.length; i += 2) if (t < k[i]) return k[i - 1] + (k[i + 1] - k[i - 1]) * ease((t - k[i - 2]) / (k[i] - k[i - 2]));
  return k.at(-1);
};
const el = (tag, at = {}, kids = []) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(at)) k === 'text' ? (n.textContent = v) : n.setAttribute(k, v);
  n.append(...kids); return n;
};
const spot = i => { const c = i < 10 ? 0 : 1, y = 122 + (i % 10) * 43; return { n: [42 + c * 194, y], b: k => [74 + c * 194 + (k - 1) * 30, y] }; };

function sheet() {
  const g = el('g'), marks = [], grades = [], visit = el('g', { transform: 'translate(305 29)' });
  visit.innerHTML = signature() + signingHand();
  g.append(el('rect', { width: 440, height: 560, class: 'st-paper' }),
    el('image', { href: 'img/exam-paper.webp', width: 440, height: 560, preserveAspectRatio: 'none' }),
    el('path', { d: 'M22 13H410M22 80H410M218 24H410V70H218ZM295 24V70', class: 'st-box' }),
    el('text', { x: 256, y: 52, class: 'st-sign-label', text: '감독관 확인' }),
    el('text', { x: 24, y: 46, class: 'st-title', text: '1교시 국어 영역' }), el('text', { x: 24, y: 72, class: 'st-sub', text: '연습용 답안지' }));
  for (const c of [0, 1]) g.append(el('rect', { x: 22 + c * 194, y: 94, width: 188, height: 446, class: 'st-box' }), el('path', { d: `M${60 + c * 194} 94v446`, class: 'st-box' }));
  for (let i = 0; i < 10; i++) g.append(el('rect', { x: 420, y: 117 + i * 43, width: 14, height: 9, class: 'st-ink' })); // 가장자리 타이밍 마크
  ANS.forEach((a, i) => {
    const s = spot(i);
    if (i % 10) g.append(el('path', { d: `M${s.n[0] - 20} ${s.n[1] - 21.5}h188`, class: 'st-rule' }));
    g.append(el('text', { x: s.n[0], y: s.n[1] + 6, class: 'st-no', text: i + 1 }));
    for (let k = 1; k <= 5; k++) { const [x, y] = s.b(k); g.append(el('ellipse', { cx: x, cy: y, rx: 9.5, ry: 13.5, class: 'st-oval' }), el('text', { x, y: y + 4.5, class: 'st-digit', text: k })); }
    const [x, y] = s.b(a);
    const m = el('path', { d: `M${x - 2} ${y - 9}q-5 20 -1 18l5 -18q5 1 1 18`, pathLength: 1, class: 'st-mark' }); marks.push(m); g.append(m);
    const bad = WRONG.includes(i + 1), [nx, ny] = s.n;
    const r = el('path', { d: bad ? `M${nx + 13} ${ny - 17}L${nx - 13} ${ny + 17}` : `M${nx + 4} ${ny - 16}a16 16 0 1 0 5 3`, pathLength: 1, class: 'st-red' }); grades.push(r); g.append(r);
  });
  g.append(visit);
  return { g, marks, grades, visit };
}
function watch() {
  const face = el('g', { transform: 'scale(4.2) translate(-50 -50)' });
  face.innerHTML = watchParts('intro-');
  const g = el('g', { class: 'st-watch' }, [face]);
  return { g, h: g.querySelector('#intro-hh'), m: g.querySelector('#intro-mh'), s: g.querySelector('#intro-sh') };
}
function chart() {
  const g = el('g'), x = i => 90 + i * 165, y = v => 520 - (v - 50) * 8.4, pts = PAST.map((v, i) => [x(i), y(v)]);
  const line = el('path', { d: 'M' + pts.map(p => p.join(' ')).join('L'), pathLength: 1, class: 'st-line' });
  const goal = el('path', { d: `M60 ${y(GOAL)}H660`, class: 'st-goal' }), goalT = el('text', { x: 60, y: y(GOAL) - 16, class: 'st-label', text: `목표 ${GOAL}점` });
  const base = el('path', { d: 'M60 560H660', class: 'st-base' });
  const dots = pts.map(([cx, cy], i) => el('g', {}, [el('circle', { cx, cy, r: 11, class: 'st-dot' }), ...(i < 3 ? [el('text', { x: cx, y: cy - 28, class: 'st-val', text: PAST[i] })] : []), el('text', { x: cx, y: 596, class: 'st-label mid', text: `${i + 1}회` })]));
  g.append(base, goal, goalT, line, ...dots); return { g, line, goal, goalT, dots, last: pts[3] };
}

// 장면을 만들고 { at(t) }를 돌려줍니다
export function buildStage(box) {
  const svg = el('svg', { viewBox: '0 0 720 700', 'aria-hidden': 'true', focusable: 'false' });
  const S = sheet(), W = watch(), C = chart(), rings = [0, 1, 2].map(() => el('circle', { cx: 360, cy: 350, class: 'st-ring' }));
  const pen = el('image', { class: 'st-pen', href: 'img/exam-hand.webp', x: -13, y: -545, width: 1254, height: 1254 });
  const shadow = el('path', { class: 'st-visitor', d: 'M-285 -110Q-275 100 -92 135C-72 270 105 264 117 123Q285 106 295 -110Z' });
  const time = el('text', { class: 'st-time', x: 610, y: 284 }), score = el('text', { class: 'st-score', text: '84' }), unit = el('text', { class: 'st-unit', text: '국어 점수' });
  S.g.append(pen);
  svg.append(...rings, C.g, W.g, time, S.g, shadow, score, unit); box.prepend(svg);
  const set = (n, k, v) => { if (n['_' + k] !== v) { n['_' + k] = v; n.setAttribute(k, v); } };
  const show = (n, v) => set(n, 'opacity', +clamp(v).toFixed(3));
  const draw = (n, v) => { set(n, 'stroke-dashoffset', +(1 - clamp(v)).toFixed(3)); set(n, 'visibility', v > 0 ? 'visible' : 'hidden'); };
  const pose = (n, x, y, k = 1, r = 0) => set(n, 'transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r.toFixed(2)}) scale(${k.toFixed(3)})`);
  const G0 = 9.8, GS = .1;
  const lengths = S.marks.map(m => m.getTotalLength());
  function write(now) {
    const active = now > MARK - .75 && now < 16.1;
    show(pen, active ? 1 : 0);
    if (!active) return;
    const i = Math.max(0, S.marks.findLastIndex((_, n) => markAt(n) <= now));
    const begin = markAt(i), end = begin + strokeTime;
    const p = S.marks[i].getPointAtLength(lengths[i] * part(now, begin, end));
    const next = S.marks[i + 1]?.getPointAtLength(0) || p;
    const move = part(now, end, markAt(i + 1)), u = ease(move);
    const lift = Math.sin(Math.PI * move), reach = 1 - ease(part(now, MARK - .75, MARK)) + ease(part(now, 15.42, 16.1));
    // 손목을 조금씩 돌려 긴 이동을 흡수합니다. 접촉 중에는 펜촉과 잉크가 같은 경로에 있습니다.
    const x = p.x + (next.x - p.x) * u, y = p.y + (next.y - p.y) * u;
    pose(pen, x + reach * 470, y - lift * (i === 9 ? 56 : 6) + reach * 530,
      .555 + lift * .006, 43 - y * .023 - (x - 150) * .025 + lift * 1.1);
  }
  function at(now) {
    // 채점부터는 기존 그래프의 시간축으로 돌아갑니다.
    const t = now <= 4.7 ? now : now < 15.6 ? 4.7 + (now - 4.7) * 4.5 / 10.9 : now - 6.4;
    const min = key(now, .2, 490, 2.3, 520, MARK, 521, 15.6, 600);
    const sec = Math.max(0, Math.floor(now - 2.3)) * 6;
    set(W.h, 'transform', `rotate(${(min / 2).toFixed(2)} 50 50)`);
    set(W.m, 'transform', `rotate(${(min * 6).toFixed(2)} 50 50)`);
    set(W.s, 'transform', `rotate(${sec} 50 50)`);
    const small = part(t, 3.7, 4.7), gone = part(t, 9.2, 10);
    pose(W.g, key(t, 3.7, 360, 4.7, 610), key(t, 3.7, 350, 4.7, 107) - 420 * ease(gone), key(t, 0, 1.04, 2.3, 1, 3.7, 1, 4.7, .405), key(t, 3.7, -7, 4.7, 5));
    show(W.g, gone < 1 ? 1 : 0);
    rings.forEach((r, i) => { const p = part(t, 2.35 + i * .28, 3.75 + i * .28); set(r, 'r', (205 + 190 * out(p)).toFixed(1)); show(r, p > 0 ? .55 * (1 - p) : 0); });
    const hhmm = Math.floor(min / 60) + ':' + String(Math.floor(min % 60)).padStart(2, '0');
    if (time.textContent !== hhmm) time.textContent = hhmm;
    show(time, small * (1 - gone * 2));
    pose(S.g, key(t, 0, 250, 3.7, 236, 4.7, 48, 9.2, 48, 10, 20, 12.7, 20, 13.7, -520), key(t, 0, 820, 3.6, 800, 4.7, 78, 9.2, 78, 10, 70), 1, key(t, 3.6, 12, 4.7, -3.5, 9.2, -3.5, 10, -2, 12.7, -2, 13.7, -14));
    show(S.g, t > 3.5 && t < 13.7 ? 1 : 0);
    const visit = now - VISIT;
    if (visit >= 0 && visit < visitSeconds) {
      const stride = Math.sin(visit * Math.PI / .58);
      pose(shadow, key(visit, 0, -370, 1.65, 337, 3.7, 362, 6, 1090), -92 + 18 * stride + 43 * Math.sin(visit * Math.PI / 6));
      show(shadow, .16);
    } else show(shadow, 0);
    signAt(S.visit.firstElementChild, S.visit.lastElementChild, visit);
    S.marks.forEach((m, i) => draw(m, part(now, markAt(i), markAt(i) + strokeTime)));
    S.grades.forEach((m, i) => draw(m, part(t, G0 + i * GS, G0 + i * GS + .2)));
    write(now);
    // 점수: 채점하는 동안 오르고, 그래프의 마지막 점으로 옮겨 갑니다
    const up = part(t, G0, G0 + 2), go = part(t, 12.8, 13.9), v = String(Math.round(84 * out(up)));
    if (score.textContent !== v) score.textContent = v;
    pose(score, key(t, 12.8, 590, 13.9, C.last[0]), key(t, 12.8, 420, 13.9, C.last[1] - 77), key(t, 9.8, .8, 10.2, 1, 12.8, 1, 13.9, .42)); show(score, part(t, 9.7, 10));
    pose(unit, 590, 470); show(unit, part(t, 10, 10.4) * (1 - go * 2.5));
    // 성적 기록
    show(C.g, part(t, 13, 13.4)); draw(C.line, ease(part(t, 13.7, 15.4))); set(C.goal, 'opacity', +part(t, 15.2, 15.7).toFixed(2)); show(C.goalT, part(t, 15.2, 15.7));
    C.dots.forEach((d, i) => show(d, part(t, 13.6 + i * .5, 13.85 + i * .5)));
    show(svg, 1 - part(now, END - .5, END));
  }
  return { at };
}

export function initStage(box, beforeSound) {
  const { at } = buildStage(box), calm = matchMedia('(prefers-reduced-motion:reduce)'), tabs = [...box.parentElement.querySelectorAll('[data-scene]')], hold = box.parentElement.querySelector('#stage-hold');
  let t = 0, last = 0, raf = 0, stop = calm.matches, seen = true;
  const audio = box.parentElement.querySelector('#stage-sound');
  let enabled = false, sounding = false;
  const syncSound = () => {
    const want = enabled && !stop && seen && !document.hidden && t >= VISIT && t < VISIT + visitSeconds;
    if (want === sounding) return;
    sounding = want;
    if (want) playVisit(.8, 1, signStart, t - VISIT)?.catch(() => {});
    else stopPreview();
  };
  const toggleSound = on => {
    enabled = on;
    audio.setAttribute('aria-pressed', String(on));
    audio.setAttribute('aria-label', '감독관 발소리와 서명 소리 ' + (on ? '끄기' : '켜기'));
    syncSound();
  };
  audio.onclick = () => {
    if (enabled) return toggleSound(false);
    beforeSound?.();
    if (!ac()) return;
    if (stop || t >= VISIT) { stop = false; t = VISIT; label(); paint(); wake(); }
    toggleSound(true);
  };
  const paint = () => {
    syncSound();
    at(t); const n = SCENES.findLastIndex(s => t >= s[1]);
    tabs.forEach((b, i) => { if (b.getAttribute('aria-pressed') !== String(i === n)) b.setAttribute('aria-pressed', String(i === n)); });
  };
  const step = now => { raf = 0; t += Math.max(0, (now - last) / 1000); last = now; t %= END; paint(); run(); };
  const run = () => { if (!raf && !stop && seen && !document.hidden) { raf = requestAnimationFrame(step); } };
  const wake = () => {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    last = performance.now(); syncSound(); run();
  };
  const label = () => { hold.setAttribute('aria-pressed', String(stop)); hold.setAttribute('aria-label', stop ? '움직임 재생' : '움직임 멈춤'); };
  // 장면을 누르면 그 장면으로 갑니다. 멈춰 둔 상태면 그 장면의 끝 모습을 보여 줍니다
  tabs.forEach((b, i) => b.onclick = () => {
    if (sounding) { stopPreview(); sounding = false; }
    t = stop ? [3, 9.2, STILL, 23.4][i] : SCENES[i][1]; paint(); wake();
  });
  hold.onclick = () => { stop = !stop; label(); wake(); };
  calm.addEventListener?.('change', () => { stop = calm.matches; if (stop) { t = STILL; paint(); } label(); wake(); });
  document.addEventListener('visibilitychange', wake);
  if ('IntersectionObserver' in window) new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; wake(); }).observe(box);
  if (stop) t = STILL; label(); paint(); wake();
  return { mute: () => toggleSound(false), seek: x => { t = x; stop = true; label(); paint(); } };
}
