// 소개 첫 화면의 모션그래픽: 본령, 마킹, 채점, 성적 기록이 한 그림 안에서 이어집니다.
// 시각 t(초) 하나로 모든 자리를 계산하므로 아무 때나 멈추거나 장면으로 건너뛸 수 있습니다. 숫자는 예시입니다.
const NS = 'http://www.w3.org/2000/svg';
export const SCENES = [['본령', 0], ['마킹', 3.9], ['채점', 9.4], ['성적 기록', 13]], END = 18.5, STILL = 12.6;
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
  const g = el('g'), marks = [], grades = [];
  g.append(el('rect', { x: 0, y: 0, width: 440, height: 560, rx: 5, class: 'st-paper' }),
    el('text', { x: 24, y: 46, class: 'st-title', text: '1교시 국어 영역' }), el('text', { x: 24, y: 72, class: 'st-sub', text: '연습용 답안지' }));
  for (const c of [0, 1]) g.append(el('rect', { x: 22 + c * 194, y: 94, width: 188, height: 446, class: 'st-box' }), el('path', { d: `M${60 + c * 194} 94v446`, class: 'st-box' }));
  for (let i = 0; i < 10; i++) g.append(el('rect', { x: 420, y: 117 + i * 43, width: 14, height: 9, class: 'st-ink' })); // 가장자리 타이밍 마크
  ANS.forEach((a, i) => {
    const s = spot(i);
    if (i % 10) g.append(el('path', { d: `M${s.n[0] - 20} ${s.n[1] - 21.5}h188`, class: 'st-rule' }));
    g.append(el('text', { x: s.n[0], y: s.n[1] + 6, class: 'st-no', text: i + 1 }));
    for (let k = 1; k <= 5; k++) { const [x, y] = s.b(k); g.append(el('ellipse', { cx: x, cy: y, rx: 9.5, ry: 13.5, class: 'st-oval' }), el('text', { x, y: y + 4.5, class: 'st-digit', text: k })); }
    const [x, y] = s.b(a);
    const m = el('path', { d: `M${x - 5} ${y - 9}l9 1-10 5 11 1-11 5 10 1-7 4`, pathLength: 1, class: 'st-mark' }); marks.push(m); g.append(m);
    const bad = WRONG.includes(i + 1), [nx, ny] = s.n;
    const r = el('path', { d: bad ? `M${nx + 13} ${ny - 17}L${nx - 13} ${ny + 17}` : `M${nx + 4} ${ny - 16}a16 16 0 1 0 5 3`, pathLength: 1, class: 'st-red' }); grades.push(r); g.append(r);
  });
  return { g, marks, grades };
}
function watch() {
  const g = el('g', { class: 'st-watch' }), hand = (d, c) => el('path', { d, class: c });
  g.append(el('rect', { x: -78, y: -560, width: 156, height: 1120, rx: 14, class: 'st-strap' }), el('rect', { x: 192, y: -17, width: 22, height: 34, rx: 6, class: 'st-case' }),
    el('circle', { r: 200, class: 'st-case' }), el('circle', { r: 178, class: 'st-face' }));
  for (let i = 0; i < 60; i++) g.append(el('path', { d: `M0 -168v${i % 5 ? 9 : 20}`, transform: `rotate(${i * 6})`, class: i % 5 ? 'st-min' : 'st-hour' }));
  for (let i = 1; i <= 12; i++) { const a = i * Math.PI / 6; g.append(el('text', { x: 126 * Math.sin(a), y: -126 * Math.cos(a) + 11, class: 'st-num', text: i })); }
  const h = hand('M0 22V-88', 'st-h'), m = hand('M0 28V-138', 'st-m'), s = hand('M0 36V-150', 'st-s');
  g.append(h, m, s, el('circle', { r: 9, class: 'st-pin' }));
  return { g, h, m, s };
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
  const pen = el('g', { class: 'st-pen' }, [el('path', { d: 'M0 0l9-20h14l9 20z', transform: 'translate(-16 0) scale(1 -1) translate(0 0)', class: 'st-nib' }), el('rect', { x: -20, y: 20, width: 40, height: 230, rx: 9, class: 'st-body' }), el('rect', { x: -20, y: 74, width: 40, height: 10, class: 'st-band' })]);
  const time = el('text', { class: 'st-time', x: 610, y: 262 }), score = el('text', { class: 'st-score', text: '84' }), unit = el('text', { class: 'st-unit', text: '국어 점수' });
  svg.append(...rings, C.g, S.g, pen, W.g, time, score, unit); box.prepend(svg);
  const set = (n, k, v) => { if (n['_' + k] !== v) { n['_' + k] = v; n.setAttribute(k, v); } };
  const show = (n, v) => set(n, 'opacity', +clamp(v).toFixed(3));
  const draw = (n, v) => { set(n, 'stroke-dashoffset', +(1 - clamp(v)).toFixed(3)); set(n, 'visibility', v > 0 ? 'visible' : 'hidden'); };
  const pose = (n, x, y, k = 1, r = 0) => set(n, 'transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r.toFixed(2)}) scale(${k.toFixed(3)})`);
  const M0 = 4.9, STEP = .2, G0 = 9.8, GS = .1;
  function at(t) {
    // 시계: 08:10에서 빠르게 돌아 08:40에 멈추고, 마킹하는 동안 10:00까지 갑니다
    const min = key(t, .2, 490, 2.3, 520, 4.7, 521, 9.2, 600), sec = t < 2.4 ? 0 : Math.floor((t - 2.4) * 2) * 6;
    set(W.h, 'transform', `rotate(${(min / 2).toFixed(2)})`); set(W.m, 'transform', `rotate(${(min * 6).toFixed(2)})`); set(W.s, 'transform', `rotate(${sec})`);
    const small = part(t, 3.7, 4.7), gone = part(t, 9.2, 10);
    pose(W.g, key(t, 3.7, 360, 4.7, 610), key(t, 3.7, 350, 4.7, 130) - 420 * ease(gone), key(t, 0, 1.04, 2.3, 1, 3.7, 1, 4.7, .41), key(t, 3.7, -7, 4.7, 5));
    show(W.g, gone < 1 ? 1 : 0);
    rings.forEach((r, i) => { const p = part(t, 2.35 + i * .28, 3.75 + i * .28); set(r, 'r', (205 + 190 * out(p)).toFixed(1)); show(r, p > 0 ? .55 * (1 - p) : 0); });
    const hhmm = Math.floor(min / 60) + ':' + String(Math.floor(min % 60)).padStart(2, '0');
    if (time.textContent !== hhmm) time.textContent = hhmm; show(time, small * (1 - gone * 2));
    // 답안지
    pose(S.g, key(t, 0, 250, 3.7, 236, 4.7, 60, 9.2, 60, 10, 20, 12.7, 20, 13.7, -520), key(t, 0, 820, 3.6, 800, 4.7, 78, 9.2, 78, 10, 70), 1, key(t, 3.6, 12, 4.7, -3.5, 9.2, -3.5, 10, -2, 12.7, -2, 13.7, -14));
    show(S.g, t > 3.5 ? 1 : 0); // 그림 칸 밖으로 답안지 끝이 비치지 않게
    S.marks.forEach((m, i) => draw(m, part(t, M0 + i * STEP, M0 + i * STEP + .15)));
    S.grades.forEach((m, i) => draw(m, part(t, G0 + i * GS, G0 + i * GS + .2)));
    // 사인펜: 다음 칸으로 옮겨 가며 살짝 듭니다
    const k = Math.max(0, Math.min(ANS.length - 1, Math.floor((t - M0) / STEP))), f = clamp((t - M0 - k * STEP) / STEP), a = spot(k).b(ANS[k]), b = k + 1 < ANS.length ? spot(k + 1).b(ANS[k + 1]) : a;
    const mv = ease(part(f, .72, 1)), rot = -3.5 * Math.PI / 180, lx = a[0] + (b[0] - a[0]) * mv + (f < .72 ? Math.sin(f * 40) * 4 : 0), ly = a[1] + (b[1] - a[1]) * mv - 7 * Math.sin(mv * Math.PI);
    const away = 1 - ease(part(t, 4.3, M0)) + ease(part(t, 9, 9.6));
    pose(pen, 60 + lx * Math.cos(rot) - ly * Math.sin(rot) + away * 380, 78 + lx * Math.sin(rot) + ly * Math.cos(rot) + away * 420, 1, -38); show(pen, t > 4.2 && t < 9.7 ? 1 : 0);
    // 점수: 채점하는 동안 오르고, 그래프의 마지막 점으로 옮겨 갑니다
    const up = part(t, G0, G0 + 2), go = part(t, 12.8, 13.9), v = String(Math.round(84 * out(up)));
    if (score.textContent !== v) score.textContent = v;
    pose(score, key(t, 12.8, 590, 13.9, C.last[0]), key(t, 12.8, 420, 13.9, C.last[1] - 32), key(t, 9.8, .8, 10.2, 1, 12.8, 1, 13.9, .42)); show(score, part(t, 9.7, 10));
    pose(unit, 590, 470); show(unit, part(t, 10, 10.4) * (1 - go * 2.5));
    // 성적 기록
    show(C.g, part(t, 13, 13.4)); draw(C.line, ease(part(t, 13.7, 15.4))); set(C.goal, 'opacity', +part(t, 15.2, 15.7).toFixed(2)); show(C.goalT, part(t, 15.2, 15.7));
    C.dots.forEach((d, i) => show(d, part(t, 13.6 + i * .5, 13.85 + i * .5)));
    show(svg, 1 - part(t, END - .5, END));
  }
  return { at };
}

export function initStage(box) {
  const { at } = buildStage(box), calm = matchMedia('(prefers-reduced-motion:reduce)'), tabs = [...box.parentElement.querySelectorAll('[data-scene]')], hold = box.parentElement.querySelector('#stage-hold');
  let t = 0, last = 0, raf = 0, stop = calm.matches, seen = true;
  const paint = () => {
    at(t); const n = SCENES.findLastIndex(s => t >= s[1]);
    tabs.forEach((b, i) => { if (b.getAttribute('aria-pressed') !== String(i === n)) b.setAttribute('aria-pressed', String(i === n)); });
  };
  const step = now => { raf = 0; t += Math.min(.05, (now - last) / 1000); last = now; if (t >= END) t = 0; paint(); run(); };
  const run = () => { if (!raf && !stop && seen && !document.hidden) { raf = requestAnimationFrame(step); } };
  const wake = () => { last = performance.now(); run(); };
  const label = () => { hold.setAttribute('aria-pressed', String(stop)); hold.setAttribute('aria-label', stop ? '움직임 재생' : '움직임 멈춤'); };
  // 장면을 누르면 그 장면으로 갑니다. 멈춰 둔 상태면 그 장면의 끝 모습을 보여 줍니다
  tabs.forEach((b, i) => b.onclick = () => { t = stop ? [3, 9, STILL, 17][i] : SCENES[i][1]; paint(); wake(); });
  hold.onclick = () => { stop = !stop; label(); wake(); };
  calm.addEventListener?.('change', () => { stop = calm.matches; if (stop) { t = STILL; paint(); } label(); wake(); });
  document.addEventListener('visibilitychange', wake);
  if ('IntersectionObserver' in window) new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; wake(); }).observe(box);
  if (stop) t = STILL; label(); paint(); wake();
  return { seek: x => { t = x; stop = true; label(); paint(); } };
}
