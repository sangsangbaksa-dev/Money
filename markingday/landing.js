/* 마킹데이 랜딩: 시계, OMR, 소음 파형, 스크롤 연출. 외부 의존성 없음. */
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const NS = 'http://www.w3.org/2000/svg';

  /* 1) 아날로그 시계: 실제 수능 1교시 시작 08:40:00부터 실시간으로 흐른다 */
  const clocks = $$('[data-clock]').map(svg => {
    const mk = (tag, attrs, parent = svg) => {
      const e = document.createElementNS(NS, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      parent.appendChild(e); return e;
    };
    mk('circle', { cx: 100, cy: 100, r: 96, class: 'c-face' });
    mk('circle', { cx: 100, cy: 100, r: 90, class: 'c-ring' });
    for (let i = 0; i < 60; i++) {
      const big = i % 5 === 0, a = i * 6 * Math.PI / 180;
      const r1 = big ? 78 : 84, r2 = 88;
      mk('line', { x1: 100 + Math.sin(a) * r1, y1: 100 - Math.cos(a) * r1, x2: 100 + Math.sin(a) * r2, y2: 100 - Math.cos(a) * r2, class: big ? 'c-tick big' : 'c-tick' });
    }
    for (let h = 1; h <= 12; h++) {
      const a = h * 30 * Math.PI / 180;
      const t = mk('text', { x: 100 + Math.sin(a) * 66, y: 100 - Math.cos(a) * 66 + 5, class: 'c-num', 'text-anchor': 'middle' });
      t.textContent = h;
    }
    const hh = mk('line', { x1: 100, y1: 108, x2: 100, y2: 56, class: 'c-hand c-h' });
    const mm = mk('line', { x1: 100, y1: 112, x2: 100, y2: 34, class: 'c-hand c-m' });
    const ss = mk('g', {});
    mk('line', { x1: 100, y1: 118, x2: 100, y2: 24, class: 'c-sec' }, ss);
    mk('circle', { cx: 100, cy: 100, r: 4.5, class: 'c-sec-dot' });
    return { hh, mm, ss };
  });

  const START = 8 * 3600 + 40 * 60; // 08:40:00
  const t0 = performance.now();
  const remainEl = document.querySelector('[data-remain]');
  const fmt = n => String(n).padStart(2, '0');
  function tick(now) {
    const el = reduce.matches ? 0 : (now - t0) / 1000;
    const sec = START + el;
    const s = sec % 60, m = (sec / 60) % 60, h = (sec / 3600) % 12;
    clocks.forEach(c => {
      c.hh.setAttribute('transform', `rotate(${h * 30} 100 100)`);
      c.mm.setAttribute('transform', `rotate(${m * 6} 100 100)`);
      c.ss.setAttribute('transform', `rotate(${Math.floor(s) * 6} 100 100)`);
    });
    if (remainEl) {
      const left = Math.max(0, 80 * 60 - Math.floor(el));
      remainEl.textContent = `${fmt(Math.floor(left / 60))}:${fmt(left % 60)}`;
    }
  }
  tick(t0);
  if (!reduce.matches) {
    let last = -1;
    const loop = now => {
      const s = Math.floor((now - t0) / 1000);
      if (s !== last) { last = s; tick(now); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /* 2) OMR: 마킹이 하나씩 채워지고 다시 지워진다 */
  const ans = [3, 1, 4, 1, 5, 2, 2, 4];
  const omrs = $$('[data-omr]');
  omrs.forEach(el => {
    el.innerHTML = ans.map((a, i) => `<div class="r"><span>${i + 1}</span>${[1, 2, 3, 4, 5].map(v => `<i data-q="${i}" data-v="${v}">${v}</i>`).join('')}</div>`).join('');
  });
  const mark = (el, k, on) => { const b = el.querySelector(`[data-q="${k}"][data-v="${ans[k]}"]`); if (b) b.classList.toggle('on', on); };
  if (reduce.matches) omrs.forEach(el => ans.forEach((_, i) => mark(el, i, true)));
  else {
    let k = 0;
    setInterval(() => {
      if (document.hidden) return;
      if (k === ans.length + 2) { omrs.forEach(el => el.querySelectorAll('.on').forEach(x => x.classList.remove('on'))); k = 0; return; }
      if (k < ans.length) omrs.forEach(el => mark(el, k, true));
      k++;
    }, 620);
  }

  /* 3) 소음 파형: 막대 높이와 지연은 CSS 변수로, 움직임은 transform만 */
  $$('[data-wave]').forEach(el => {
    const n = el.closest('.big') ? 56 : 44;
    let h = '';
    for (let i = 0; i < n; i++) {
      const base = .16 + .18 * Math.abs(Math.sin(i * .9)) + .1 * Math.abs(Math.sin(i * 2.3));
      const spike = (i % 11 === 4) ? .7 : 0;
      h += `<i style="--b:${(base + spike).toFixed(2)};--d:${((i * 0.137) % 1.6).toFixed(2)}s;--t:${(1.1 + (i % 5) * .22).toFixed(2)}s"></i>`;
    }
    el.innerHTML = h;
  });
  const evtNames = ['공조음', '필기 소리', '기침', '의자', '감독관 발소리'];
  const evtEl = document.querySelector('[data-evt]');
  const chips = $$('[data-chips] li');
  let ei = 0;
  const setEvt = () => {
    if (evtEl) evtEl.textContent = evtNames[ei];
    chips.forEach((c, i) => c.classList.toggle('on', i === ei));
  };
  setEvt();
  if (!reduce.matches) setInterval(() => { ei = (ei + 1) % evtNames.length; setEvt(); }, 1900);

  /* 4) 스크롤 등장 */
  const rv = $$('.rv');
  if (reduce.matches || !('IntersectionObserver' in window)) rv.forEach(e => e.classList.add('in'));
  else {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { threshold: .18, rootMargin: '0px 0px -6% 0px' });
    rv.forEach(e => io.observe(e));
  }

  /* 5) 스티키 스토리: 읽고 있는 단계에 맞춰 무대가 바뀐다 */
  const steps = $$('.step'), panes = $$('.pane');
  const show = i => {
    steps.forEach((s, k) => s.classList.toggle('on', k === i));
    panes.forEach((p, k) => p.classList.toggle('on', k === i));
  };
  if ('IntersectionObserver' in window) {
    const so = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) show(+e.target.dataset.step);
    }), { rootMargin: matchMedia('(max-width: 860px)').matches ? '-52% 0px -34% 0px' : '-40% 0px -45% 0px' });
    steps.forEach(s => so.observe(s));
  }

  /* 6) 패럴랙스(히어로) + 내비 그림자: transform만 사용 */
  const layers = $$('.layer');
  const nav = document.getElementById('nav');
  let ticking = false;
  const onScroll = () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      const y = scrollY;
      nav.classList.toggle('stuck', y > 8);
      if (!reduce.matches && y < 1200) layers.forEach(l => { l.style.transform = `translate3d(0,${(y * parseFloat(l.dataset.speed)).toFixed(1)}px,0)`; });
      ticking = false;
    });
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* 7) 히어로 장면: 포인터에 아주 약하게 반응 */
  const scene = document.querySelector('.scene');
  if (scene && !reduce.matches && matchMedia('(pointer:fine)').matches) {
    const room = scene.querySelector('.room');
    scene.addEventListener('pointermove', e => {
      const r = scene.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      room.style.setProperty('--rx', (-y * 4).toFixed(2) + 'deg');
      room.style.setProperty('--ry', (x * 5).toFixed(2) + 'deg');
    });
    scene.addEventListener('pointerleave', () => { room.style.setProperty('--rx', '0deg'); room.style.setProperty('--ry', '0deg'); });
  }
})();
