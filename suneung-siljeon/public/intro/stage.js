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

// 로드 중이거나 사진이 없을 땐 원래 도형인 시계판과 종이를 쓰고, 필기구만 같은 위치에 대신 그립니다.
function preparePhotos(svg) {
  const tools = new Map();
  for (const photo of svg.querySelectorAll('image')) {
    photo.style.visibility = 'hidden';
    photo.onload = () => { photo.style.visibility = ''; tools.get(photo)?.remove(); tools.delete(photo); };
    if (!/exam-(hand|proctor)\.webp$/.test(photo.getAttribute('href'))) continue;
    const pen = el('g', { class: 'st-spare' }, [
      el('path', { d: 'M0 0L11 -6H21L37 -16H422Q435 -16 435 0T422 16H37L21 6H11Z', fill: photo.classList.contains('st-pen') ? '#1a2131' : '#184692' }),
      el('path', { d: 'M15 -6H21L37 -16V16L21 6H15ZM67 -16H73V16H67ZM85 -10H410V-7H85Z', fill: '#bdc8d8' })
    ]);
    photo.after(pen);
    tools.set(photo, pen);
  }
  return () => tools.forEach((pen, photo) => {
    const hidden = photo.style.display === 'none' || photo.getAttribute('opacity') === '0';
    pen.style.display = hidden ? 'none' : '';
    if (!hidden) pen.setAttribute('transform', photo.getAttribute('transform') + ' rotate(-18)');
  });
}

// 장면을 만들고 { at(t) }를 돌려줍니다
export function buildStage(box) {
  const svg = el('svg', { viewBox: '0 0 720 700', 'aria-hidden': 'true', focusable: 'false' });
  const S = sheet(), W = watch(), C = chart(), rings = [0, 1, 2].map(() => el('circle', { cx: 360, cy: 350, class: 'st-ring' }));
  const pen = el('image', { class: 'st-pen', href: 'img/exam-hand.webp', x: -13, y: -545, width: 1254, height: 1254 });
  const shadow = el('path', { class: 'st-visitor', d: 'M-285 -110Q-275 100 -92 135C-72 270 105 264 117 123Q285 106 295 -110Z' });
  const time = el('text', { class: 'st-time', x: 610, y: 284 }), score = el('text', { class: 'st-score', text: '84' }), unit = el('text', { class: 'st-unit', text: '국어 점수' });
  S.g.append(pen);
  svg.append(...rings, C.g, W.g, time, S.g, shadow, score, unit);
  const signing = S.visit.lastElementChild, syncPens = preparePhotos(svg);
  box.prepend(svg);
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
  let signedAt;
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
    const cue = Math.max(0, Math.min(visitSeconds, visit));
    if (signedAt !== cue) { signAt(S.visit.firstElementChild, signing, cue); signedAt = cue; }
    S.marks.forEach((m, i) => draw(m, part(now, markAt(i), markAt(i) + strokeTime)));
    S.grades.forEach((m, i) => draw(m, part(t, G0 + i * GS, G0 + i * GS + .2)));
    write(now); syncPens();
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

const stages = new WeakMap(), posters = [3, 9.2, STILL, 23.4];
function controls(wrap) {
  const hold = wrap.querySelector('#stage-hold'), strip = document.createElement('div');
  strip.className = 'stage-controls';
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', '시험 예시 재생');
  strip.innerHTML = `<button type="button" id="stage-replay" aria-label="처음부터 다시 보기" title="처음부터 다시 보기">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11a9 9 0 1 1 2.5 7M3 4v7h7"/></svg></button>
    <input type="range" id="stage-time" min="0" max="${END}" step="0.1" aria-label="재생 위치" title="멈추고 원하는 시점으로 이동">
    <span aria-hidden="true"></span>`;
  hold.parentElement.before(strip);
  strip.prepend(hold);
  const notice = document.createElement('span');
  notice.className = 'stage-notice';
  notice.setAttribute('role', 'status');
  wrap.append(notice);
  return { hold, notice, replay: strip.querySelector('#stage-replay'), range: strip.querySelector('input'), clock: strip.querySelector('span') };
}

export function initStage(box, beforeSound) {
  if (stages.has(box)) return stages.get(box);
  const { at } = buildStage(box), wrap = box.parentElement, calm = matchMedia('(prefers-reduced-motion:reduce)');
  const tabs = [...wrap.querySelectorAll('[data-scene]')], audio = wrap.querySelector('#stage-sound');
  const { hold, notice, replay, range, clock } = controls(wrap);
  let t = calm.matches ? STILL : 0, last = 0, raf = 0, seen = true, away = false;
  // 사용자가 직접 멈춘 화면은 기기 설정이 바뀌어도 그대로 둡니다.
  let pause = calm.matches ? 'poster' : '', scene = -1, shown = -1;
  let enabled = false, visit, messageTimer;
  const visible = () => seen && !away && !document.hidden;
  // 뒤로 가기 직후처럼 방금 화면에 돌아온 경우에는 관찰 알림보다 버튼 입력이 먼저 도착할 수 있습니다.
  const onScreen = () => { const r = box.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
  const label = (button, text, pressed) => {
    button.title = text;
    // 누름 상태는 같은 기능을 가리키고, 설명과 툴팁으로 다음 동작을 알립니다.
    button.setAttribute('aria-label', button === hold ? '시험 예시 일시정지' : '감독관 발소리와 서명 소리');
    button.setAttribute('aria-description', text);
    button.setAttribute('aria-pressed', String(pressed));
  };
  const silence = () => {
    if (visit) { visit = null; stopPreview(); }
  };
  const sound = (on, error = '') => {
    enabled = on;
    if (!on) silence();
    label(audio, on ? '감독관 발소리와 서명 소리 끄기' : '감독관 장면을 소리와 함께 재생', on);
    clearTimeout(messageTimer);
    notice.textContent = error;
    if (error) messageTimer = setTimeout(() => { notice.textContent = ''; }, 4500);
  };
  const syncSound = () => {
    const elapsed = t - VISIT;
    if (!enabled || pause || !visible() || elapsed < 0 || elapsed >= visitSeconds) return silence();
    if (visit) return;
    const playing = visit = playVisit(.8, 1, signStart, elapsed);
    const failed = () => {
      if (visit === playing) sound(false, '효과음을 불러오지 못했습니다. 다시 시도해 주세요.');
    };
    // 뒤늦게 끝난 이전 재생이 새 소리를 끄지 않도록 확인합니다.
    if (!playing) return failed();
    playing.then(ok => { if (ok === false && elapsed < visitSeconds - 1) failed(); }, failed);
  };
  const paint = () => {
    // 끝까지 이동해도 다음 반복 직전의 빈 화면에 멈추지 않습니다.
    at(pause || calm.matches ? Math.min(t, END - .5) : t);
    const n = SCENES.findLastIndex(s => t >= s[1]);
    if (scene !== n) {
      scene = n;
      tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === scene)));
    }
    const point = Math.floor(t * 10) / 10;
    if (shown === point) return;
    shown = point;
    range.value = String(point);
    range.style.setProperty('--played', (point / END * 100).toFixed(1) + '%');
    const seconds = point === END ? Math.round(END) : Math.floor(point);
    range.setAttribute('aria-valuetext', `${SCENES[scene][0]}, 총 ${Math.round(END)}초 중 ${point === END ? seconds : point}초`);
    const readout = `0:${String(seconds).padStart(2, '0')} / 0:${Math.round(END)}`;
    if (clock.textContent !== readout) clock.textContent = readout;
  };
  function step(now) {
    raf = 0;
    if (pause || !visible()) return;
    t += Math.max(0, (now - last) / 1000);
    last = now;
    // 동작 줄이기에서 직접 재생한 예시는 한 번만 보여 줍니다.
    if (calm.matches && t >= END) return move(END, 'end');
    t %= END;
    paint();
    syncSound();
    raf = requestAnimationFrame(step);
  }
  function wake() {
    if (raf) cancelAnimationFrame(raf);
    last = performance.now();
    if (!visible()) sound(false);
    syncSound();
    raf = !pause && visible() ? requestAnimationFrame(step) : 0;
  }
  function move(to, reason = '') {
    silence();
    t = to;
    pause = reason;
    label(hold, pause ? '움직임 재생' : '움직임 멈춤', !!pause);
    paint();
    wake();
  }
  const seek = x => move(Math.max(0, Math.min(Number(x) || 0, END)), x >= END ? 'end' : 'manual');
  range.onpointerdown = e => { if (e.isPrimary && e.button === 0 && !pause) seek(t); };
  range.oninput = () => seek(range.valueAsNumber);
  wrap.addEventListener('keydown', e => {
    if (e.repeat && !e.isComposing && e.key === 'Enter' && e.target.matches('#stage-sound,.stage-controls button,[data-scene]')) e.preventDefault();
  });
  tabs.forEach((b, i) => b.onclick = () => pause ? seek(posters[i]) : move(SCENES[i][1]));
  hold.onclick = () => pause ? move(pause === 'poster' || pause === 'end' ? 0 : t) : seek(t);
  replay.onclick = () => move(0);
  audio.onclick = () => {
    if (enabled) return sound(false);
    seen = onScreen();
    if (!ac()) return sound(false, '이 브라우저에서는 소리를 재생할 수 없습니다.');
    beforeSound?.();
    sound(true);
    move(VISIT);
  };
  calm.addEventListener?.('change', () => {
    if (calm.matches && !pause) move(posters[scene], 'reduced');
    else if (!calm.matches && (pause === 'poster' || pause === 'reduced')) move(pause === 'poster' ? 0 : t);
  });
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pagehide', () => { away = true; wake(); });
  window.addEventListener('pageshow', () => { away = false; wake(); });
  if ('IntersectionObserver' in window) new IntersectionObserver(e => { seen = e.at(-1).isIntersecting || onScreen(); wake(); }).observe(box);
  sound(false);
  move(t, pause);
  const stage = { mute: () => sound(false), pause: () => { sound(false); seek(t); }, seek };
  stages.set(box, stage);
  return stage;
}
