// 마킹데이 소개 페이지: 3D 답안지, 시간표 원통, 옮겨 적기 점검, 시험장 소리
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wide = matchMedia('(min-width: 961px)');
  const fine = matchMedia('(pointer: fine)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // 앱으로 들어가면 다음부터는 바로 앱이 열려요
  $$('[data-app]').forEach(a => a.addEventListener('click', () => { try { localStorage.setItem('md.seenWelcome', 'true'); } catch {} }));

  // ── 상단 메뉴: 내려가면 숨고, 올리면 나와요
  const nav = $('#nav'); let lastY = 0;
  const onNav = y => {
    nav.classList.toggle('solid', y > 40);
    nav.classList.toggle('hide', y > 600 && y > lastY);
    lastY = y;
  };

  // ── 히어로: 답안지 만들기
  const hero = $('#hero'), scene = $('#scene'), omr = $('#omr');
  const ANS = [3, 1, 4, 4, 2, 5, 1, 3, 2, 2, 4, 1, 5, 3, 3, 2, 1, 4, 5, 2, 3, 1, 4, 2, 5, 3, 1, 2, 4, 3];
  const rows = [];
  for (let c = 0; c < 2; c++) {
    const col = document.createElement('div');
    for (let r = 0; r < 15; r++) {
      const q = c * 15 + r, row = document.createElement('div');
      row.className = 'orow';
      row.innerHTML = `<b>${q + 1}</b>` + '<i></i>'.repeat(5);
      col.appendChild(row); rows.push(row);
    }
    omr.appendChild(col);
  }
  $('.ids').innerHTML = '20280412'.split('').map(d => `<i>${d}</i>`).join('');
  requestAnimationFrame(() => hero.classList.add('in'));

  // 연필이 한 칸씩 칠해요
  const pencil = $('.pencil');
  pencil.style.transformOrigin = '50% calc(100% + 16px)';
  const posOf = el => { let x = 0, y = 0; for (let n = el; n && n !== scene; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } return [x, y]; };
  let qi = 0;
  function markNext() {
    if (qi >= ANS.length) { rows.forEach(r => $$('i', r).forEach(b => b.classList.remove('on'))); qi = 0; }
    const b = rows[qi].children[ANS[qi]];
    const [x, y] = posOf(b);
    pencil.style.left = x + b.offsetWidth / 2 - 5 + 'px';
    pencil.style.top = y + b.offsetHeight / 2 - 196 + 'px';
    setTimeout(() => b.classList.add('on'), 260);
    qi++;
  }
  if (calm) { for (let i = 0; i < 19; i++) rows[i].children[ANS[i]].classList.add('on'); pencil.hidden = true; }
  else { markNext(); setInterval(() => { if (!document.hidden && heroOn) markNext(); }, 620); }

  // 실제로 줄어드는 시계
  let left = 47 * 60 + 12;
  const clock = $('#clock'), cbar = $('#clockbar');
  const tick = () => {
    clock.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    cbar.style.width = (left / (80 * 60)) * 100 + '%';
    left = left > 0 ? left - 1 : 80 * 60;
  };
  tick(); setInterval(tick, 1000);

  // 마우스·스크롤에 따라 3D로 기울어요
  let mx = 0, my = 0, heroOn = true;
  if (fine && !calm) hero.addEventListener('pointermove', e => {
    const r = hero.getBoundingClientRect();
    mx = (e.clientX - r.left) / r.width - 0.5; my = (e.clientY - r.top) / r.height - 0.5;
    paintHero();
  });
  function paintHero() {
    const p = clamp(scrollY / innerHeight, 0, 1);
    const s = scene.style;
    s.setProperty('--rx', `${18 + p * 30 - my * 14}deg`);
    s.setProperty('--ry', `${-24 + p * 18 + mx * 22}deg`);
    s.setProperty('--rz', `${6 - p * 10}deg`);
    s.setProperty('--sc', `${1 - p * 0.12}`);
  }

  // ── 흐르는 시간표 띠: 스크롤 속도만큼 기울어요
  const mq = $('#mq');
  const items = [['08:40', '1교시 국어'], ['10:30', '2교시 수학'], ['13:10', '3교시 영어'], ['14:50', '4교시 한국사'], ['15:35', '탐구 1'], ['16:30', '탐구 2'], ['17:10', '시험 끝']];
  mq.innerHTML = [...items, ...items].map(([t, l]) => `<span><b>${t}</b>${l}</span>`).join('');
  let skew = 0;

  // ── 시간표 원통
  const PANELS = [
    ['08:40', '1교시 · 국어 80분', '실제와 같은 답안지', '과목별 색과 칸 위치까지 맞춘 OMR. 홀짝형, 선택과목 표시까지 그대로.'],
    ['10:30', '2교시 · 수학 100분', '단답형 백·십·일 마킹', '주관식 숫자 마킹을 손에 익혀요. 실수하기 쉬운 자리를 미리 겪어 봐요.'],
    ['13:10', '3교시 · 영어 70분', '듣기 안내방송', '교시마다 안내방송과 종소리를 시간표에 맞춰 들려줘요.'],
    ['14:50', '4교시 · 한국사·탐구', '회수·배부 시간까지', '탐구 사이 답안지 회수 시간까지 실제 순서대로 흘러가요.'],
    ['16:30', '탐구 2 · 40분', '시험지 PDF 그대로', '받은 시험지를 올리면 화면에서 필기하며 풀고, A4로 인쇄도 돼요.'],
    ['17:10', '시험 끝', '끝나면 바로 채점', '자동 채점, 오답노트, 문항별 걸린 시간까지 한 번에.'],
  ];
  const ring = $('#ring'), day = $('#day'), dayclock = $('#dayclock'), dayprog = $('#dayprog');
  ring.innerHTML = PANELS.map(([t, l, h, d], i) => `<article class="panel p${i}"><div><div class="tm">${t}</div><div class="lb">${l}</div></div><div><h3>${h}</h3><p>${d}</p></div></article>`).join('');
  const panels = $$('.panel', ring), STEP = 360 / PANELS.length, R = 420;
  function paintRing() {
    if (!wide.matches) { panels.forEach(p => { p.style.transform = ''; p.style.opacity = ''; }); ring.style.transform = ''; return; }
    const r = day.getBoundingClientRect();
    const p = clamp(-r.top / (r.height - innerHeight), 0, 1);
    const rot = p * STEP * (PANELS.length - 1);
    ring.style.transform = `translateZ(${-R}px) rotateY(${-rot}deg)`;
    panels.forEach((el, i) => {
      const a = i * STEP;
      el.style.transform = `rotateY(${a}deg) translateZ(${R}px)`;
      el.style.opacity = (0.25 + 0.75 * Math.max(0, Math.cos(((a - rot) * Math.PI) / 180))).toFixed(3);
    });
    const f = p * (PANELS.length - 1), k = Math.min(Math.floor(f), PANELS.length - 2);
    const mins = PANELS.map(([t]) => +t.slice(0, 2) * 60 + +t.slice(3));
    const m = Math.round(mins[k] + (mins[k + 1] - mins[k]) * clamp((f - k - 0.35) / 0.3, 0, 1));
    dayclock.textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    dayprog.style.width = p * 100 + '%';
  }

  // ── 스크롤 한 번에 묶어서 그려요
  let ticking = false, prevY = scrollY;
  addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      const y = scrollY;
      onNav(y);
      skew = clamp((y - prevY) * 0.25, -12, 12); prevY = y;
      mq.style.setProperty('--skew', skew.toFixed(2) + 'deg');
      if (!calm) paintHero();
      paintRing();
      ticking = false;
    });
  }, { passive: true });
  addEventListener('resize', paintRing);
  setInterval(() => { if (Math.abs(skew) > 0.1) { skew *= 0.8; mq.style.setProperty('--skew', skew.toFixed(2) + 'deg'); } }, 60);
  paintHero(); paintRing(); onNav(scrollY);

  // ── 옮겨 적기 점검: 직접 눌러 보기
  const CHK = [[11, 3, 3], [12, 1, 1], [13, 4, 2], [14, 5, 5], [15, 2, 2], [16, 3, 4], [17, 1, 1]];
  const crows = $('#crows'), lost = $('#lost');
  const dots = (n, on, btn, q) => Array.from({ length: 5 }, (_, k) =>
    btn ? `<button type="button" class="${k + 1 === on ? 'on' : ''}" data-k="${k + 1}" aria-label="${q}번 문항 ${k + 1}번 칠하기" aria-pressed="${k + 1 === on}">${k + 1}</button>`
      : `<i class="${k + 1 === on ? 'on' : ''}"></i>`).join('');
  function drawCheck() {
    crows.innerHTML = CHK.map(([q, a, b], i) => `<div class="crow ${a !== b ? 'bad' : ''}" data-i="${i}"><b>${q}번</b><span class="paper" aria-label="시험지 답 ${a}번">${dots(5, a)}</span><span class="pick">${dots(5, b, 1, q)}</span><span class="tag">−2점</span></div>`).join('');
    const n = CHK.filter(([, a, b]) => a !== b).length * 2;
    lost.textContent = n ? '−' + n : '0';
  }
  crows.addEventListener('click', e => {
    const btn = e.target.closest('button[data-k]'); if (!btn) return;
    CHK[+btn.closest('.crow').dataset.i][2] = +btn.dataset.k; drawCheck();
    crows.querySelector(`.crow[data-i="${btn.closest('.crow').dataset.i}"] button[data-k="${btn.dataset.k}"]`)?.focus();
  });
  drawCheck();

  // ── 시험장 소리: 3D 파형 바닥
  const floor = $('#floor'), N = 64, ROWS = [[8, 0.35, 900], [36, 0.6, 450], [64, 1, 0]];
  floor.innerHTML = ROWS.map(([top, op]) => `<div class="frow" style="top:${top}%;opacity:${op}">${'<i></i>'.repeat(N)}</div>`).join('');
  const rowsEl = [...floor.children].map(r => [...r.children]);
  let level = 1, roomOn = false, spike = 0, spikeAt = 60;
  const AMP = [0.14, 0.42, 0.82];
  function wave(t) {
    if (roomOn) {
      spike *= 0.93;
      rowsEl.forEach((bars, r) => {
        const tt = t - ROWS[r][2];
        for (let i = 0; i < N; i++) {
          const base = Math.abs(Math.sin(i * 0.31 + tt * 0.0016) * Math.cos(i * 0.09 - tt * 0.0009));
          const bump = spike * Math.exp(-((i - spikeAt) ** 2) / 18) * (r === 2 ? 1 : 0.6);
          const v = clamp(0.05 + base * AMP[level] + bump + Math.random() * 0.04 * (level + 1), 0.04, 1);
          bars[i].style.transform = `rotateX(-90deg) scaleY(${v.toFixed(3)})`;
          bars[i].classList.toggle('hot', bump > 0.25);
        }
      });
    }
    requestAnimationFrame(wave);
  }
  if (!calm) requestAnimationFrame(wave); else rowsEl.flat().forEach((b, i) => { b.style.transform = `rotateX(-90deg) scaleY(${0.1 + Math.abs(Math.sin(i * 0.3)) * 0.5})`; });
  const room = $('#room');
  new IntersectionObserver(([e]) => { roomOn = e.isIntersecting; if (!roomOn) stopSound(); }).observe(room);
  new IntersectionObserver(([e]) => { heroOn = e.isIntersecting; }).observe(hero);

  const seg = $('#seg');
  seg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    level = +b.dataset.lv;
    $$('button', seg).forEach(x => x.setAttribute('aria-checked', String(x === b)));
    if (bed) bed.volume = [0.18, 0.4, 0.7][level];
  });
  // 진짜 녹음 소리 (CC0). 누를 때만 나와요.
  const FX = ['cough1', 'cough2', 'cough3', 'chair1', 'page1', 'page2', 'page3', 'pencil1', 'pencil2', 'pencil3', 'sniff1', 'knock1', 'step5', 'step6', 'click1'];
  let bed = null, fxTimer = 0;
  const listen = $('#listen');
  function playFx() {
    const a = new Audio(`sounds/${FX[Math.floor(Math.random() * FX.length)]}.mp3`);
    a.volume = [0.25, 0.5, 0.85][level]; a.play().catch(() => {});
    spike = 0.6 + level * 0.2; spikeAt = 8 + Math.random() * 48;
    fxTimer = setTimeout(playFx, [6000, 2600, 1100][level] * (0.6 + Math.random() * 0.8));
  }
  function stopSound() {
    if (!bed) return;
    bed.pause(); bed = null; clearTimeout(fxTimer);
    listen.setAttribute('aria-pressed', 'false'); $('span', listen).textContent = '소리 들어 보기';
  }
  listen.addEventListener('click', () => {
    if (bed) return stopSound();
    bed = new Audio('sounds/room1.mp3'); bed.loop = true; bed.volume = [0.18, 0.4, 0.7][level];
    bed.play().catch(() => {});
    listen.setAttribute('aria-pressed', 'true'); $('span', listen).textContent = '소리 끄기';
    playFx();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopSound(); });

  // ── 분석 카드 내용
  const H = [120, 150, 132, 176, 168, 204, 228, 262];
  $('#bars').innerHTML = H.map((h, i) => `<i style="height:${(h / 262) * 100}%;transition-delay:${i * 70}ms"></i>`).join('');
  $('#heat').innerHTML = Array.from({ length: 45 }, (_, i) => {
    const v = (Math.sin(i * 1.7) + 1) / 2;
    return `<i class="${v > 0.93 ? 'hot' : ''}" style="--a:${(0.06 + v * 0.42).toFixed(2)};--d:${i * 14}ms"></i>`;
  }).join('');

  const countUp = el => {
    const to = +el.dataset.count, t = performance.now();
    const step = n => { const p = clamp((n - t) / 1400, 0, 1); el.textContent = Math.round(to * (1 - (1 - p) ** 3)); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  const typeIn = el => {
    const s = el.dataset.text; let i = 0;
    if (calm) { el.textContent = s; return; }
    const go = () => { el.textContent = s.slice(0, ++i); if (i < s.length) setTimeout(go, 34); };
    go();
  };

  // ── 화면에 들어오면 나타나요
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const el = e.target; el.classList.add('in'); io.unobserve(el);
    $$('[data-count]', el).forEach(countUp);
    const q = $('#quote', el) || (el.id === 'quote' ? el : null); if (q) typeIn(q);
  }), { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
  $$('.reveal, .h-final').forEach((el, i) => { el.style.transitionDelay = el.classList.contains('reveal') ? `${(i % 3) * 80}ms` : ''; io.observe(el); });

  // ── 카드가 손끝 따라 기울어요
  if (fine && !calm) {
    $$('.tilt').forEach(el => {
      el.addEventListener('pointermove', e => {
        if (!el.classList.contains('in')) return;
        const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.style.transitionDelay = '0ms';
        el.style.transform = `perspective(1000px) rotateX(${(0.5 - y) * 7}deg) rotateY(${(x - 0.5) * 9}deg) translateZ(0)`;
        el.style.setProperty('--gx', x * 100 + '%'); el.style.setProperty('--gy', y * 100 + '%');
      });
      el.addEventListener('pointerleave', () => { el.style.transform = ''; });
    });
    $$('[data-magnet]').forEach(el => {
      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px, ${(e.clientY - r.top - r.height / 2) * 0.3}px)`;
      });
      el.addEventListener('pointerleave', () => { el.style.transform = ''; });
    });
  }
})();
