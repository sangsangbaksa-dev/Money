// 펜 끝의 위치와 잉크를 같은 시각에서 계산해 저사양 기기에서도 어긋나지 않게 합니다.
import { answers, cx, cy, sheetArt } from './paper-art.js';

export const PERIOD = 13.4, STILL = 9.8;
const motion = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const ease = p => p * p * p * (10 + p * (-15 + 6 * p));
const step = (t, a, b) => ease(motion(t, a, b));
const between = (from, to, part) => from + (to - from) * part;
const markAt = i => i * .94 - .62;
const rest = [400, 350, 21];

// 펜을 들 때 원호를 그리며 가속하고, 종이에 닿은 뒤에만 짧게 세 번 칠합니다.
function position(t) {
  const tip = i => [cx(answers[i]), cy(i), 54 - 3 * i];
  function move(a, b, from, to) {
    const p = step(t, a, b), arc = Math.sin(Math.PI * p);
    return [between(from[0], to[0], p) + arc * 7, between(from[1], to[1], p) - arc * 22,
      between(from[2], to[2], p) + arc * 3, arc];
  }
  const begin = i => [tip(i)[0]-3, tip(i)[1]-6, tip(i)[2]];
  const finish = i => [tip(i)[0]+2, tip(i)[1]+7, tip(i)[2]];
  if (t > 11.9) return move(12.04,13.28,rest,begin(1));
  for (let i=1;i<answers.length;i++) {
    const a = markAt(i), end = a + .34;
    if (t < a) return i === 1 ? [...begin(i),0] : move(markAt(i-1)+.34, a, finish(i-1), begin(i));
    if (t <= end) {
      const phase = motion(t,a,end)*3, k = Math.min(2,Math.floor(phase)), p = phase-k;
      const [x,y,angle] = tip(i), dx = [-3,-4,3,2], dy = [-6,6,-7,7];
      return [x+between(dx[k],dx[k+1],p),y+between(dy[k],dy[k+1],p),angle,0];
    }
  }
  return move(markAt(5)+.34, 5.68, finish(5), rest);
}

export function drawSheet(container) {
  container.innerHTML = sheetArt();
  const find = name => container.querySelector('#' + name);
  const paper = find('exercise-paper'), pen = find('sheet-pen'), shade = find('pen-shadow');
  const note = find('paper-note'), circle = find('correction');
  const marks = [...container.querySelectorAll('.answer-stroke')], grades = [...container.querySelectorAll('.grade-stroke')];
  function attr(el, key, value) {
    if (el.getAttribute(key) !== String(value)) el.setAttribute(key,value);
  }
  const trace = (el,p) => attr(el,'stroke-dashoffset',(1-p).toFixed(3));
  return elapsed => {
    const t = elapsed % PERIOD;
    const review = step(t, 6.9, 8.1) - step(t, 11.05, 12.4);
    const fresh = step(t,11.5,12.7);
    const [x,y,angle,lift] = position(t);
    attr(paper,'transform',`rotate(${(-7+5*review).toFixed(2)} 176 217) translate(${(-22*review).toFixed(2)} 0)`);
    attr(pen,'transform',`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${angle.toFixed(2)})`);
    attr(shade,'transform',`translate(${(1.5+lift*4).toFixed(2)} ${(4+lift*8).toFixed(2)})`);
    attr(shade,'opacity',(.23-.1*lift).toFixed(2));
    marks.forEach((el,i) => trace(el, i ? motion(t,markAt(i),markAt(i)+.34)*(1-fresh) : 1));
    grades.forEach((el,i) => trace(el, motion(t,5.78+.22*i,6.04+.22*i)*(1-fresh)));
    trace(circle, motion(t,7.16,7.59)*(1-fresh));
    const reveal = step(t,7.56,8.42)-step(t,10.88,11.76);
    attr(note,'opacity',reveal.toFixed(3));
    attr(note,'transform',`translate(${(300+12*(1-reveal)).toFixed(1)} ${(249-48*(1-reveal)).toFixed(1)}) rotate(${(6+8*(1-reveal)).toFixed(1)})`);
    attr(pen,'opacity',(1-review).toFixed(3));
  };
}

export function initStage(el) {
  const draw = drawSheet(el), toggle = document.getElementById('stage-hold');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let held = reduced.matches, visible = !('IntersectionObserver' in window), hidden = false;
  let t = held ? STILL : 0, frame, last = 0;
  const tick = now => {
    if (last) t = (t + Math.min(.08,(now-last)/1000)) % PERIOD;
    last = now;
    draw(t);
    frame = requestAnimationFrame(tick);
  };
  function update() {
    cancelAnimationFrame(frame);
    last = 0;
    toggle.hidden = false;
    toggle.setAttribute('aria-label', held ? '답안지 움직임 재생' : '답안지 움직임 멈춤');
    toggle.dataset.action = held ? 'play' : 'pause';
    draw(t);
    if (!held && visible && !document.hidden && !hidden) frame = requestAnimationFrame(tick);
  }
  toggle.onclick = () => { held = !held; update(); };
  const change = () => { held = reduced.matches; if (held) t = STILL; update(); };
  if (reduced.addEventListener) reduced.addEventListener('change',change);
  else reduced.addListener(change);
  if ('IntersectionObserver' in window) new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting; update();
  }).observe(el);
  document.addEventListener('visibilitychange',update);
  addEventListener('pagehide', () => { hidden = true; update(); });
  addEventListener('pageshow', () => { hidden = false; update(); });
  update();
}
