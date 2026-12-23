import { NOISE_PRESETS, stepRate, SUNEUNG_DAY28, SUBJECTS28 } from '../js/domain/data.js';
// 마킹데이 소개 페이지: 미니 마킹 연습, 과목별 시간표, 옮겨 적기 점검, 시험장 소리
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // 예시 답은 기기에 저장하지 않아요. 다섯 칸을 채운 뒤에도 고칠 수 있어요.
  const trial = $('#trial'), feedback = $('#feedback');
  let answers, picks;
  function startSample() {
    answers = Array.from({ length: 5 }, () => Math.floor(Math.random() * 5) + 1);
    picks = Array(5).fill(0);
    trial.innerHTML = answers.map((a, i) => `<div class="trial-row" role="group" aria-label="${i + 1}번 문항, 시험지 답 ${a}번">
      <span>0${i + 1}</span><b>${a}</b>
      ${[1,2,3,4,5].map(k => `<button type="button" data-row="${i}" data-value="${k}" aria-label="${i+1}번 문항 ${k}번" aria-pressed="false"><i>${k}</i></button>`).join('')}
    </div>`).join('');
    updateSample();
  }
  function updateSample() {
    const count = picks.filter(Boolean).length;
    const wrong = picks.filter((k, i) => k !== answers[i]).length;
    $('#count').textContent = `${count} / 5`;
    $$('.trial-row', trial).forEach((row, i) => {
      row.classList.toggle('miss', count === 5 && picks[i] !== answers[i]);
      $$('button', row).forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.value === picks[i])));
    });
    feedback.textContent = count < 5 ? (count ? `${5 - count}문항 남았어요.` : '5개를 다 칠하면 결과가 나와요.')
      : wrong ? `${wrong}개가 달라요. 다시 칠해 보세요.` : '5개 모두 정확해요!';
  }
  trial.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const i = +b.dataset.row, k = +b.dataset.value;
    picks[i] = picks[i] === k ? 0 : k;
    updateSample();
  };
  $('#reset').onclick = () => { startSample(); $('button', trial).focus(); };
  startSample();

  // 시험 설정과 같은 시간표 사용
  $('#periods').innerHTML = SUNEUNG_DAY28.filter(x => x.key).map(({key, start, end}) => {
    const subject = SUBJECTS28[key];
    return `<a href="./?practice=${key}#setup" data-app>
      <small>${start} – ${end}</small><b>${subject.name}</b>
      <span>${subject.q}문항 · ${subject.min}분</span><i aria-hidden="true">↗</i></a>`;
  }).join('');
  document.addEventListener('click', e => {
    if (e.target.closest('[data-app]')) {
      try { localStorage.setItem('md.seenWelcome', 'true'); } catch {}
    }
  });

  // ── 옮겨 적기 점검: 직접 눌러 보기
  const CHK = [[11, 3, 3], [12, 1, 1], [13, 4, 2], [14, 5, 5], [15, 2, 2], [16, 3, 4], [17, 1, 1]];
  const crows = $('#crows'), lost = $('#lost');
  const dots = (n, on, btn, q) => Array.from({ length: 5 }, (_, k) =>
    btn ? `<button type="button" class="${k + 1 === on ? 'on' : ''}" data-k="${k + 1}" aria-label="${q}번 문항 ${k + 1}번 칠하기" aria-pressed="${k + 1 === on}">${k + 1}</button>`
      : `<i class="${k + 1 === on ? 'on' : ''}">${k + 1}</i>`).join('');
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
  // 앱처럼 소리 크기는 그대로이고 나오는 빈도만 골라요. rate는 소리 사이 간격 배수예요
  let rate = stepRate(NOISE_PRESETS.normal.step), roomOn = false, spike = 0, spikeAt = 60;
  function wave(t) {
    if (roomOn) {
      spike *= 0.93;
      rowsEl.forEach((bars, r) => {
        const tt = t - ROWS[r][2];
        for (let i = 0; i < N; i++) {
          const base = Math.abs(Math.sin(i * 0.31 + tt * 0.0016) * Math.cos(i * 0.09 - tt * 0.0009));
          const bump = spike * Math.exp(-((i - spikeAt) ** 2) / 18) * (r === 2 ? 1 : 0.6);
          const v = clamp(0.05 + base * 0.42 + bump + Math.random() * 0.08, 0.04, 1);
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

  const seg = $('#seg');
  seg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    rate = stepRate(NOISE_PRESETS[b.dataset.noise].step);
    $$('button', seg).forEach(x => x.setAttribute('aria-checked', String(x === b)));
    if (bed) { clearTimeout(fxTimer); nextFx(); }
  });
  // 진짜 녹음 소리 (CC0). 누를 때만 나와요.
  const FX = ['cough1', 'cough2', 'cough3', 'chair1', 'page1', 'page2', 'page3', 'pencil1', 'pencil2', 'pencil3', 'sniff1', 'knock1', 'step5', 'step6', 'click1'];
  let bed = null, fxTimer = 0;
  const listen = $('#listen');
  function playFx() {
    const a = new Audio(`sounds/${FX[Math.floor(Math.random() * FX.length)]}.mp3`);
    a.volume = 0.5; a.play().catch(() => {});
    spike = 0.8; spikeAt = 8 + Math.random() * 48;
    nextFx();
  }
  function nextFx() { fxTimer = setTimeout(playFx, 2600 * rate * (0.6 + Math.random() * 0.8)); }
  function stopSound() {
    if (!bed) return;
    bed.pause(); bed = null; clearTimeout(fxTimer);
    listen.setAttribute('aria-pressed', 'false'); $('span', listen).textContent = '소리 들어 보기';
  }
  listen.addEventListener('click', () => {
    if (bed) return stopSound();
    bed = new Audio('sounds/room1.mp3'); bed.loop = true; bed.volume = 0.4;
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
    if (calm) { el.textContent = to; return; }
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
