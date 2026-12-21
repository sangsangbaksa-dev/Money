import { go } from '../core/router.js';
import { S, SUBJ, setSys } from '../core/state.js';
import { store } from '../core/store.js';
import { icon, pageTitle, toast } from '../core/ui.js';
import { $, $$, app, esc } from '../core/util.js';
import { NOISE_PRESETS, SYSTEMS, TAMGU } from '../domain/data.js';
import { goalsData, lastPace, recs } from '../domain/model.js';
import { parseCP, startRun } from './session.js';

// ───────── 시험 설정 ─────────
export function setup() {
  let mode = store.get('lastMode', 'suneung');
  const CFG0 = { sys: 'y28', nstep: '', scope: 'day', subject: 'kor', korC: 0, mathC: 1, tam: ['생활과 윤리', '사회·문화'], omr: 'digital', noise: 'normal', prep: 0, clock: 'remain', coach: 'off', events: 'off', skipHint: 'off', voice: 'on', nq: 25, nmin: 50, nsub: '수학' };
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
  let cfg = obj(store.get('cfg', CFG0)) || { ...CFG0 };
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
  app.innerHTML = pageTitle('시험 보기', '실제 시험장과 같은 시간과 소리로 연습합니다.') + resume + `
  <div class="seg" role="tablist"><button data-m="suneung" class="${mode === 'suneung' ? 'on' : ''}">수능 실전</button><button data-m="naesin" class="${mode === 'naesin' ? 'on' : ''}">내신</button></div>
  <button class="card scanentry" data-go="omrscan">${icon('spark')}<span><b>시험지로 OMR 만들기 (마킹쌤)</b><small>내 시험지와 정답을 올리면 마킹쌤이 읽어 OMR·자동 채점 생성</small></span>${icon('arrow')}</button>
  <form class="card form" id="f">
    <p class="lastline" id="lastline" hidden></p>
    <p class="fsec">시험 범위<small>응시할 시험 선택</small></p>
    ${mode === 'suneung' ? `
    <label>수능 체제 <select name="sys">${Object.entries(SYSTEMS).map(([k, s]) => `<option value="${k}">${s.label}</option>`).join('')}</select></label>
    <label>범위 <select name="scope"><option value="day">하루 전체 · 국어부터 탐구까지</option><option value="one">한 교시만</option></select></label>
    <label class="one">과목 <select name="subject">${Object.entries(SUBJ()).map(([k, s]) => `<option value="${k}">${s.period}교시 ${s.name} · ${s.min}분</option>`).join('')}</select></label>
    ${SUBJ().kor.choices ? `<div class="row"><label>국어 선택 <select name="korC">${SUBJ().kor.choices.map((c, i) => `<option value="${i}">${c}</option>`).join('')}</select></label>
    <label>수학 선택 <select name="mathC">${SUBJ().math.choices.map((c, i) => `<option value="${i}">${c}</option>`).join('')}</select></label></div>
    <div class="row"><label>탐구 제1선택 <select name="tam0">${tamOpts}</select></label><label>탐구 제2선택 <select name="tam1">${tamOpts}</select></label></div>` : `<p class="note">국어·수학 선택과목 없이 모두 공통, 탐구는 통합사회·통합과학 두 과목을 모두 봅니다. 교시 시각과 문항별 배점 위치는 공식 발표 전 어림값입니다.</p>`}
    ` : `
    <label>과목 이름 <input name="nsub" maxlength="20"></label>
    <div class="row"><label>객관식 문항 수 <input name="nq" type="number" min="5" max="40" inputmode="numeric"></label>
    <label>시험 시간(분) <input name="nmin" type="number" min="10" max="150" inputmode="numeric"></label></div>`}
    <p class="fsec">시험장 환경<small>답안지·소리·시계를 실제와 비슷하게</small></p>
    <label>답안지 <select name="omr"><option value="digital">디지털 OMR에 마킹</option><option value="transfer">시험지에 풀고 마지막에 OMR로 옮겨 적기</option><option value="paper">종이에 풀기 · 끝나고 답 입력</option></select></label>
    <div class="row"><label>시험장 소리 <select name="noise"><option value="off">끄기</option>${Object.entries(NOISE_PRESETS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join('')}</select></label>
    <label>소음 빈도 <select name="nstep"><option value="">프리셋대로</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}">${n}단계</option>`).join('')}</select></label></div>
    <div class="row"><label>예비령 <select name="prep"><option value="0">바로 시작</option><option value="60">1분 뒤 본령</option><option value="300">5분 뒤 본령 · 실제와 같게</option></select></label>
    <label>시계 <select name="clock"><option value="remain">남은 시간 · 디지털</option><option value="analog">시험장 시계 · 아날로그</option></select></label></div>
    <p class="fsec">연습 도우미<small>필요한 항목만 선택</small></p>
    <div class="row"><label>검토 시간 코치 <select name="coach"><option value="off">끄기 · 실전처럼</option>${[5, 10, 15].map(n => `<option value="${n}">검토 ${n}분 남기기</option>`).join('')}</select></label>
    <label>돌발 상황 <select name="events"><option value="off">끄기</option><option value="on">켜기 · 감독관 확인, 옆자리 소음</option></select></label></div>
    <label>오래 붙잡은 문항 알림 <select name="skipHint"><option value="off">끄기 · 실전처럼</option><option value="on">켜기 · 한 문항에 오래 머물면 넘기기 알림</option></select></label>
    <label>안내방송 음성 <select name="voice"><option value="on">켜기 · AI 합성 음성으로 예비령·준비령·종료 안내를 읽어 줍니다 (실제 방송 아님)</option><option value="off">끄기 · 화면 글로만</option></select></label>
    ${mode === 'suneung' ? `<label class="day">시작 시각 <select name="real"><option value="0">시험 시작을 누르면 바로</option><option value="1">실제 시간표대로 · 1교시 08:40 시작</option></select></label>` : ''}
    <div class="cpbox"><div class="row">${mode === 'suneung' ? `<label>구간 목표 과목 <select name="cpk">${Object.entries(SUBJ()).map(([k, s]) => `<option value="${k}">${s.name}</option>`).join('')}</select></label>` : ''}
    <label>구간 목표 (선택) <input name="cpt" maxlength="80" placeholder="15번 30분, 30번 60분"></label></div><button type="button" class="btn cpfill" id="cpfill" hidden>지난번 페이스로 채우기</button><small class="muted">정한 시각까지 그 번호를 못 풀었으면 시험 중 알림</small></div>
    ${mode === 'suneung' ? `<p class="note enote">영어 1~17번은 듣기 평가입니다. 시작 후 25분 동안 시험장 소리를 끄고 "듣기 평가 중"을 표시합니다. 듣기 음원은 따로 재생하세요.</p>` : ''}
    <div class="fstart"><button class="btn pri big" type="submit">시험 시작</button></div>
  </form>`;
  $('#resume')?.addEventListener('click', () => { if (S.run) { setSys(S.run.cfg.sys); go('exam'); } else setup(); });
  $$('.seg button').forEach(b => b.onclick = () => { store.set('lastMode', b.dataset.m); setup(); });
  const f = $('#f');
  f.elements.sys?.addEventListener('change', () => { const d = Object.fromEntries(new FormData(f)); store.set('cfg', { ...cfg, ...d, tam: d.tam0 ? [d.tam0, d.tam1] : cfg.tam }); setup(); });
  for (const [k, v] of Object.entries(cfg)) if (f.elements[k] && typeof v !== 'object') f.elements[k].value = v;
  if (f.elements.tam0) { f.elements.tam0.value = cfg.tam[0]; f.elements.tam1.value = cfg.tam[1]; }
  const sync = () => {
    const one = f.elements.scope?.value === 'one'; f.classList.toggle('scope-one', one);
    $$('.day', f).forEach(x => (x.style.display = one ? 'none' : ''));
    const en = $('.enote', f); if (en) en.hidden = one && f.elements.subject.value !== 'eng';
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
  f.elements.scope?.addEventListener('change', sync); sync();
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
