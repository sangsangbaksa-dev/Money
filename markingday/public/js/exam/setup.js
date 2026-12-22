import { go } from '../core/router.js';
import { DAY, S, SUBJ, setSys } from '../core/state.js';
import { store } from '../core/store.js';
import { icon, pageTitle, toast } from '../core/ui.js';
import { $, $$, app, esc } from '../core/util.js';
import { NOISE_PRESETS, SYSTEMS, TAMGU } from '../domain/data.js';
import { goalsData, lastPace, recs } from '../domain/model.js';
import { mountBroadcast } from '../services/broadcast-panel.js';
import { parseCP, startRun } from './session.js';

// ───────── 시험 설정 ─────────
export function setup() {
  let mode = store.get('lastMode', 'suneung');
  const CFG0 = { sys: 'y28', nstep: '', scope: 'day', subject: 'kor', korC: 0, mathC: 1, tam: ['생활과 윤리', '사회·문화'], omr: 'digital', noise: 'normal', prep: 0, clock: 'remain', coach: 'off', events: 'off', skipHint: 'off', voice: 'on', nq: 25, nmin: 50, nsub: '수학' };
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
  let cfg = { ...CFG0, ...obj(store.get('cfg', CFG0)) };
  const cpAll = () => obj(store.get('cp', {})) || {};
  // 옛 설정에 빠진 칸은 기본값으로 채워요
  if (!Array.isArray(cfg.tam) || cfg.tam.length < 2) cfg.tam = ['생활과 윤리', '사회·문화'];
  if (!(+cfg.nq > 0)) cfg.nq = 25;
  if (!(+cfg.nmin > 0)) cfg.nmin = 50;
  cfg.nsub ??= '수학';
  cfg.skipHint ??= 'off';
  // 소개에서 고른 교시를 한 번만 적용해요. 시작하기 전에는 이전 설정을 유지해요.
  const url = new URL(location.href), pick = url.searchParams.get('practice');
  if (pick === 'day' || SYSTEMS.y28.DAY.some(x => x.key === pick)) {
    mode = 'suneung';
    const subject = pick === 'day' ? 'kor' : pick;
    cfg = { ...cfg, sys: 'y28', scope: pick === 'day' ? 'day' : 'one', subject, cpk: subject, real: '0' };
    url.searchParams.delete('practice');
    history.replaceState(history.state, '', url);
  }
  setSys(cfg.sys);
  const tamOpts = Object.entries(TAMGU).map(([g, l]) => `<optgroup label="${g}">${l.map(x => `<option>${x}</option>`).join('')}</optgroup>`).join('');
  // 시험 중에 뒤로 가기를 누르면 여기로 와요. 보던 시험으로 돌아갈 길을 둬요 (시험 시계는 그대로 가고 있어요)
  const cur = S.run && S.run.queue.slice(S.run.i).some(x => !x.brk) ? S.run.queue[S.run.i] : null;
  const resume = cur ? `<div class="card resumerun"><p><b>보던 시험이 있습니다</b><small>${esc(cur.brk || cur.title)} · 시험 시간은 계속 흐르고 있습니다</small></p><button class="btn pri" id="resume">시험으로 돌아가기</button></div>` : '';
  const scan = `<button class="btn scanentry" data-go="omrscan" title="마킹쌤이 시험지와 정답을 읽어 OMR을 만듭니다.">${icon('spark')}시험지로 OMR 만들기</button>`;
  app.innerHTML = pageTitle('시험 보기', '', scan) + resume + `
  <div class="seg stage-mode" role="group" aria-label="시험 종류">${[['suneung', '수능 실전'], ['naesin', '내신']].map(([key, label]) =>
    `<button data-m="${key}" class="${mode === key ? 'on' : ''}" aria-pressed="${mode === key}">${label}</button>`).join('')}</div>
  <form class="form stage-form" id="f">
    <div class="stage-layout">
    <section class="card stage-options" aria-labelledby="scope-title">
    <h2 id="scope-title">${icon('exam')}시험 설정</h2>
    ${mode === 'suneung' ? `
    <label>수능 체제 <select name="sys">${Object.entries(SYSTEMS).map(([k, s]) => `<option value="${k}">${s.label}</option>`).join('')}</select></label>
    <div class="row"><label>시험 범위 <select name="scope"><option value="day">하루 전체</option><option value="one">한 교시만</option></select></label>
    <label class="one">과목 <select name="subject">${Object.entries(SUBJ()).map(([k, s]) => `<option value="${k}">${s.period}교시 ${s.name}</option>`).join('')}</select></label>
    <label class="day">시작 시각 <select name="real"><option value="0">직접 시작</option><option value="1">실제 시간표대로</option></select></label></div>
    ${SUBJ().kor.choices ? `<div class="row"><label>국어 선택 <select name="korC">${SUBJ().kor.choices.map((c, i) => `<option value="${i}">${c}</option>`).join('')}</select></label>
    <label>수학 선택 <select name="mathC">${SUBJ().math.choices.map((c, i) => `<option value="${i}">${c}</option>`).join('')}</select></label></div>
    <div class="row"><label>탐구 제1선택 <select name="tam0">${tamOpts}</select></label><label>탐구 제2선택 <select name="tam1">${tamOpts}</select></label></div>` : ''}
    <div class="stage-schedule" id="exam-schedule"></div>
    ` : `
    <label>과목 이름 <input name="nsub" maxlength="20"></label>
    <div class="row"><label>객관식 문항 수 <input name="nq" type="number" min="5" max="40" inputmode="numeric"></label>
    <label>시험 시간(분) <input name="nmin" type="number" min="10" max="150" inputmode="numeric"></label></div>`}
    <div class="row"><label>답안지 <select name="omr"><option value="digital">디지털 OMR</option><option value="transfer">OMR로 옮겨 적기</option><option value="paper">종이 답안지</option></select></label>
    <label>시계 <select name="clock"><option value="remain">남은 시간</option><option value="analog">아날로그 시계</option></select></label></div>
    <p class="stage-hint" id="omr-hint" hidden></p>
    <p class="lastline" id="lastline" hidden></p>
    </section>
    <section class="card stage-options" aria-labelledby="audio-title">
    <h2 id="audio-title">${icon('sound')}시험장 소리</h2>
    <div id="setup-broadcast"></div>
    <div class="row"><label>안내방송 <select name="voice"><option value="on">방송과 타종</option><option value="bell">타종만</option><option value="off">화면 안내만</option></select></label>
    <label>본령 전 대기 <select name="prep"><option value="0">바로 시작</option><option value="60">1분</option><option value="300">5분</option>${mode === 'suneung' ? '<option value="pre">예비령부터</option>' : ''}</select></label></div>
    <div class="row"><label>주변 소리 <select name="noise"><option value="off">끄기</option>${Object.entries(NOISE_PRESETS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join('')}<option value="custom">내 소리 설정</option></select></label>
    <label>소음 빈도 <select name="nstep"><option value="">설정대로</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}">${n}단계</option>`).join('')}</select></label></div>
    ${mode === 'suneung' ? `<p class="stage-hint enote">영어 듣기 25분 동안에는 주변 소리가 멈춥니다. 듣기 음원은 따로 재생하세요.</p>` : ''}
    </section>
    </div>
    <details class="card stage-aid">
    <summary>${icon('target')}연습 도우미<small>검토 시간 · 돌발 상황 · 구간 목표</small>${icon('arrow')}</summary>
    <div class="stage-options">
    <div class="row"><label>검토 시간 코치 <select name="coach"><option value="off">끄기 · 실전처럼</option>${[5, 10, 15].map(n => `<option value="${n}">검토 ${n}분 남기기</option>`).join('')}</select></label>
    <label>돌발 상황 <select name="events"><option value="off">끄기</option><option value="on">켜기 · 감독관 확인, 옆자리 소음</option></select></label></div>
    <label>오래 붙잡은 문항 알림 <select name="skipHint"><option value="off">끄기 · 실전처럼</option><option value="on">켜기 · 한 문항에 오래 머물면 넘기기 알림</option></select></label>
    <div class="cpbox"><div class="row">${mode === 'suneung' ? `<label>구간 목표 과목 <select name="cpk">${Object.entries(SUBJ()).map(([k, s]) => `<option value="${k}">${s.name}</option>`).join('')}</select></label>` : ''}
    <label>구간 목표 (선택) <input name="cpt" maxlength="80" placeholder="15번 30분, 30번 60분"></label></div><button type="button" class="btn cpfill" id="cpfill" hidden>지난번 페이스로 채우기</button><small class="muted">정한 시각까지 그 번호를 못 풀었으면 시험 중 알림</small></div>
    </div></details>
    <div class="fstart"><div id="exam-summary" aria-live="polite"></div><button class="btn pri big" type="submit">시험 시작${icon('arrow')}</button></div>
  </form>`;
  $('#resume')?.addEventListener('click', () => { if (S.run) { setSys(S.run.cfg.sys); go('exam'); } else setup(); });
  $$('.stage-mode [data-m]').forEach(b => b.onclick = () => { if (mode !== b.dataset.m) { store.set('lastMode', b.dataset.m); setup(); } });
  const f = $('#f');
  f.elements.sys?.addEventListener('change', () => { const d = Object.fromEntries(new FormData(f)); store.set('cfg', { ...cfg, ...d, tam: d.tam0 ? [d.tam0, d.tam1] : cfg.tam }); setup(); });
  for (const [k, v] of Object.entries(cfg)) {
    const field = f.elements.namedItem(k);
    if (field && typeof v !== 'object' && (!field.options || [...field.options].some(o => o.value === String(v)))) field.value = v;
  }
  if (f.elements.tam0) { f.elements.tam0.value = cfg.tam[0]; f.elements.tam1.value = cfg.tam[1]; }
  const sync = () => {
    const fields = f.elements, hint = $('#omr-hint');
    hint.textContent = { paper: '종이에 풀고 시험이 끝나면 답을 입력합니다.', transfer: '시험지에 먼저 풀고 마무리할 때 OMR로 옮겨 적습니다.' }[fields.omr.value] || '';
    hint.hidden = !hint.textContent;
    fields.nstep.disabled = fields.noise.value === 'off';
    if (mode === 'naesin') {
      $('#exam-summary').textContent = `${fields.nsub.value.trim() || '내신'} · ${fields.nq.value || 25}문항 · ${fields.nmin.value || 50}분`;
      return;
    }
    const one = fields.scope.value === 'one'; f.classList.toggle('scope-one', one);
    $$('.day', f).forEach(x => (x.style.display = one ? 'none' : ''));
    $('.enote', f).hidden = one && fields.subject.value !== 'eng';
    const key = fields.subject.value, spec = SUBJ()[key], day = DAY().filter(x => x.key);
    const slot = day.find(x => x.key === key) || spec;
    const start = one ? slot.start : day[0].start, end = one ? slot.end : day.at(-1).end;
    const name = one ? `${spec.period}교시 ${spec.name}` : '1~4교시';
    const desc = one ? `${spec.q}문항 · ${spec.min}분` : fields.sys.value === 'y28' ? '국어부터 통합과학까지' : '국어부터 탐구까지';
    $('#exam-summary').textContent = `${name} · ${one ? desc : day.length + '과목'}`;
    $('#exam-schedule').innerHTML = `<strong>${start && end ? start + ' – ' + end : name}</strong><span>${desc}</span>
      ${!one && fields.sys.value === 'y28' ? '<small>통합사회·통합과학 각 25문항, 40분 · 문·답지 교체 15분</small>' : ''}`;
  };
  // 고른 과목의 지난 점수·목표를 한 줄로 (하루 전체는 과목이 여러 개라 안 보여요)
  const subName = () => mode === 'naesin' ? (f.elements.nsub.value.trim() || '내신') : f.elements.scope.value === 'one' ? SUBJ()[f.elements.subject.value]?.name : '';
  const paintLast = () => {
    const n = subName(), el = $('#lastline'), r = n ? recs().filter(x => x.subject === n).pop() : null;
    el.hidden = !r; if (!r) return;
    const tg = +goalsData().targets[n] || 0, gap = tg ? Math.round((tg - r.score) * 10) / 10 : null;
    el.innerHTML = `<b>지난번 ${esc(n)}</b> ${r.date.slice(5).replace('-', '/')} · ${r.score}/${r.max}점 · 틀린 ${r.wrong.length}문항${tg ? ` · 목표 ${tg}점${gap > 0 ? `까지 ${gap}점` : ' 달성'}` : ''}`;
  };
  const paintPace = () => { const n = mode === 'naesin' ? subName() : SUBJ()[cpKey()]?.name; $('#cpfill').hidden = !n || !lastPace(n); };
  for (const k of ['scope', 'omr', 'noise']) f.elements[k]?.addEventListener('change', sync);
  for (const k of ['nsub', 'nq', 'nmin']) f.elements[k]?.addEventListener('input', sync);
  sync();
  mountBroadcast($('#setup-broadcast'), { form: f, mode });
  ['scope', 'subject', 'nsub'].forEach(k => f.elements[k]?.addEventListener(k === 'nsub' ? 'input' : 'change', paintLast)); paintLast();
  // 구간 목표는 과목마다 따로 저장해요 (store 'cp' = { kor: '15번 30분, …' })
  const cpKey = () => f.elements.cpk?.value || 'naesin';
  let ck = cpKey(); f.elements.cpt.value = cpAll()[ck] || '';
  const saveCp = () => { const t = f.elements.cpt.value.trim(), all = cpAll(); if (t) all[ck] = t; else delete all[ck]; store.set('cp', all); };
  f.elements.cpk?.addEventListener('change', () => { saveCp(); ck = cpKey(); f.elements.cpt.value = cpAll()[ck] || ''; paintPace(); });
  f.elements.nsub?.addEventListener('input', paintPace); paintPace();
  $('#cpfill').onclick = () => { const p = lastPace(mode === 'naesin' ? subName() : SUBJ()[cpKey()]?.name); if (p) { f.elements.cpt.value = p; saveCp(); toast('지난 기록 페이스로 채웠습니다 · 수정할 수 있습니다.'); } };
  f.elements.subject?.addEventListener('change', () => { sync(); if (f.elements.cpk.value !== f.elements.subject.value) { f.elements.cpk.value = f.elements.subject.value; f.elements.cpk.dispatchEvent(new Event('change')); } });
  let starting = false;
  f.onsubmit = e => {
    e.preventDefault(); if (starting) return; starting = true; saveCp();
    if (f.elements.cpt.value.trim() && !parseCP(f.elements.cpt.value, { q: 999, min: 9999 }).length) toast('구간 목표를 읽을 수 없습니다 · 예: 15번 30분, 30번 60분');
    const d = Object.fromEntries(new FormData(f));
    if (mode === 'naesin') {
      const fill = (k, def, lo, hi) => { const n = Math.round(+d[k]); if (d[k] !== '' && n >= lo && n <= hi) { d[k] = n; return false; } d[k] = def; return true; };
      const a = fill('nq', 25, 5, 40), b = fill('nmin', 50, 10, 150);
      if (a || b) toast(`${a ? '문항 수는 25문항' : ''}${a && b ? ', ' : ''}${b ? '시험 시간은 50분' : ''}으로 입력했습니다.`);
    }
    const c = { ...cfg, ...d, tam: d.tam0 ? [d.tam0, d.tam1] : cfg.tam };
    store.set('lastMode', mode); store.set('cfg', c); startRun(mode, c);
  };
}
