import { SUBJECTS, SUNEUNG_DAY, TAMGU, NOISE_PRESETS, NOISE_LABELS, START_AT, naesinSpec } from './data.js';
import * as acct from './account.js';
import { CONFIG } from './config.js';
import { startNoise, stopNoise, setLevel, setMaster, previewSound, bell, meterLevel } from './noise.js';

const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('md.' + k)) ?? d; } catch { return d; } },
  set: (k, v) => {
    try { localStorage.setItem('md.' + k, JSON.stringify(v)); } catch {}
    if (SYNCED.includes(k)) { const st = store.get('kvStamp', {}); st[k] = Date.now(); try { localStorage.setItem('md.kvStamp', JSON.stringify(st)); } catch {} }
    if (k === 'records' || SYNCED.includes(k)) syncSoon();
  },
};
const SYNCED = ['notes', 'goals', 'dday', 'noiseLv'];
// 기록이 바뀌면 잠시 뒤 클라우드와 맞춘다 (Pro + 로그인일 때만)
let syncT = null, syncing = false;
function syncSoon() {
  if (!acct.currentUser() || !acct.isPro() || syncing) return;
  clearTimeout(syncT); syncT = setTimeout(runSync, 1500);
}
async function runSync() {
  syncing = true;
  try { await acct.sync(store); store_meta('lastSync', Date.now()); } catch (e) { console.warn('sync', e); }
  finally { syncing = false; }
}
const store_meta = (k, v) => { try { localStorage.setItem('md.' + k, JSON.stringify(v)); } catch {} };

// ───────── Pro ─────────
const PRO_FEATURES = [
  ['수능 하루 전체 모드', '국어부터 탐구까지 실제 시간표 그대로, 쉬는 시간·점심까지'],
  ['간격 복습 오답노트', '틀린·헷갈린 문항을 1·3·7·14일 뒤 다시, 틀린 이유 패턴까지'],
  ['문항별 풀이 시간', '어느 문항·구간에서 시간을 썼는지, 몰아 마킹 습관까지'],
  ['심화 통계', '자주 틀리는 번호, 과목별 목표 점수와 남은 차이'],
  ['클라우드 동기화', '휴대폰과 노트북에서 같은 기록'],
  ['나만의 소음 믹스 저장', '내가 예민한 소리만 골라 키워서 연습'],
];
async function needPro(what) {
  if (acct.isPro()) return true;
  const go2 = await ask(`「${what}」은 Pro 기능이에요.\n\nPro는 ${CONFIG.PRICE_LABEL}이고 언제든 해지할 수 있어요.`, 'Pro 알아보기', '닫기');
  if (go2) go('account');
  return false;
}
const proBadge = () => `<span class="pro">PRO</span>`;
const CIRCLED = ['', '①', '②', '③', '④', '⑤'];
const fmt = s => { s = Math.max(0, Math.ceil(s)); const m = Math.floor(s / 60); return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// D-day: 목표일까지 남은 날 수 (오늘이면 0)
const dday = iso => Math.round((new Date(iso + 'T00:00') - new Date(today() + 'T00:00')) / 864e5);

// 앱 안 대화상자 (브라우저 confirm/alert 대신)
function ask(msg, ok = '확인', cancel = '취소') {
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div class="dlgbox" role="dialog" aria-modal="true"><p></p><div>${cancel ? `<button class="ghost" data-a="0">${cancel}</button>` : ''}<button class="ghost primary" data-a="1">${ok}</button></div></div>`;
    d.querySelector('p').textContent = msg;
    d.onclick = e => { const b = e.target.closest('[data-a]'); if (b) { d.remove(); res(b.dataset.a === '1'); } };
    document.body.append(d); d.querySelector('[data-a="1"]').focus();
  });
}
const say = msg => ask(msg, '확인', null);

// 화면 테마: auto(기기 설정) / light / dark
function applyTheme() { const t = store.get('theme', 'auto'); document.documentElement.dataset.theme = t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t; }
applyTheme();
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme); } catch {}

let run = null;      // 진행 중인 시험 묶음
let listenUrl = null, listenName = '', listenEl = null; // 영어 듣기 음원 (메모리에만)
let tick = null;

// ───────── 라우터 ─────────
const views = { home, setup, exam, score, records, noise, print, notes, account };
function go(v, arg) { render(v, arg); try { if (location.hash.slice(1) !== v) location.hash = v; } catch {} }
// 화면에 오류를 보여 줘서 '눌러도 안 되는' 상황을 숨기지 않기
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 5000); }
window.addEventListener('error', e => toast('문제가 생겼어요: ' + (e.message || '알 수 없는 오류')));
window.addEventListener('unhandledrejection', e => toast('문제가 생겼어요: ' + (e.reason?.message || e.reason || '')));
function render(v = (location.hash.slice(1) || 'home'), arg) {
  if (v === 'exam' && !run) v = 'home';
  if (v !== 'exam' && v !== 'score' && tick) { clearInterval(tick); tick = null; }
  if (v !== 'exam' && v !== 'noise') { if (focus) endFocus(false, true); stopNoise(); }
  if (v !== 'exam') document.body.classList.remove('locked');
  document.body.dataset.view = v;
  (views[v] || home)(arg);
  try { window.scrollTo(0, 0); } catch {}
  countUp();
}
// 점수·통계 숫자가 0에서 올라가는 연출 (표시만 바꾸고, 모션 줄이기 설정이면 건너뜀)
function countUp() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('.scorebig strong, .quad b').forEach(el => {
    const to = parseFloat(el.textContent); if (!isFinite(to) || to === 0) return;
    const dec = String(el.textContent).includes('.') ? 1 : 0, t0 = performance.now(), dur = 900;
    const step = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = (to * e).toFixed(dec); if (k < 1) requestAnimationFrame(step); else el.textContent = String(to); };
    el.textContent = dec ? '0.0' : '0'; requestAnimationFrame(step);
  });
}
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (v && views[v] && document.body.dataset.view !== v) render(v); });

function top(title, back = 'home') {
  return `<header class="bar"><button class="ghost" data-go="${back}" aria-label="뒤로">‹</button><h1>${title}</h1><span></span></header>`;
}
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go); }
});

// ───────── 홈 ─────────
function home() {
  const recs = store.get('records', []);
  const last = recs[recs.length - 1];
  app.innerHTML = `
  <header class="hometop"><a href="./" class="brand"><img src="icons/logo.svg" alt="">마킹데이</a>${userChip()}</header>
  <section class="hero ${recs.length || focusToday() ? 'mini' : ''}">
    <img src="icons/logo.svg" alt="" class="logo">
    <h1>마킹데이</h1>
    <p>진짜 시험장처럼, 미리 한 번 치러 보기</p>
  </section>
  ${ddayCard()}
  ${streakCard(recs)}
  <nav class="menu">
    <button class="big primary" data-mode="suneung"><b>수능 실전 모의고사</b><small>실제 시간표 · 수능형 OMR · 시험장 소음</small></button>
    <button class="big" data-mode="naesin"><b>내신 시험 연습</b><small>문항 수와 시간을 내 학교에 맞게</small></button>
    <div class="row2">
      <button class="mid" data-go="noise"><i class="ic"><svg viewBox="0 0 24 24"><path d="M4 14v-4M8 17V7M12 20V4M16 16V8M20 13v-2"/></svg></i><b>집중 타이머</b><small>시험장 소음 + 공부 시간 기록</small></button>
      <button class="mid" data-go="records"><i class="ic"><svg viewBox="0 0 24 24"><path d="M4 19h16M6 15l4-4 3 3 5-6"/></svg></i><b>성적 기록</b><small>${recs.length ? `${recs.length}회 기록` : '아직 기록 없음'}</small></button>
    </div>
    <div class="row2">
      <button class="mid" data-go="notes"><i class="ic"><svg viewBox="0 0 24 24"><path d="M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h3"/></svg></i><b>오답노트 ${acct.isPro() ? '' : proBadge()}</b><small>${wrongCount(recs)}</small></button>
      <button class="mid" data-go="print"><i class="ic"><svg viewBox="0 0 24 24"><path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z"/></svg></i><b>인쇄용 OMR</b><small>종이로 풀고 앱으로 채점</small></button>
    </div>
  </nav>
  ${last ? `<p class="last">최근: ${esc(last.subject)} ${last.score}/${last.max}점 · ${esc(last.date)}</p>` : ''}
  <p class="foot">연습용 앱입니다. 실제 시험 기관과 관련이 없습니다.</p>`;
  app.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { store.set('lastMode', b.dataset.mode); go('setup'); });
  const dd = $('#dd-edit'); if (dd) dd.onclick = editDday;
}

function userChip() {
  if (!acct.configured) return `<button class="ghost chip2" data-go="account" aria-label="설정">⚙︎</button>`;
  const u = acct.currentUser();
  if (!u) return `<button class="ghost chip2" data-go="account">로그인</button>`;
  return `<button class="ghost chip2" data-go="account">${acct.isPro() ? proBadge() : ''}${esc(u.email.split('@')[0])}</button>`;
}


// 연속 공부일: 시험을 친 날 기준. 오늘이나 어제까지 이어져 있어야 살아 있다.
function streakOf(recs) {
  const days = new Set([...recs.map(r => r.date), ...store.get('focus', []).map(f => f.date)]);
  const d = new Date(today() + 'T00:00');
  if (!days.has(today())) d.setDate(d.getDate() - 1);
  let n = 0;
  const key = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  while (days.has(key(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
const focusToday = () => store.get('focus', []).filter(f => f.date === today()).reduce((a, f) => a + f.min, 0);
function streakCard(recs) {
  const ft = focusToday();
  if (!recs.length && !ft) return '';
  const n = streakOf(recs), week = recs.filter(r => dday(r.date) >= -6).length;
  return `<div class="streak"><span>🔥 <b>${n}</b>일 연속</span><span>오늘 집중 <b>${ft}</b>분</span><span>이번 주 시험 <b>${week}</b>회</span></div>`;
}

// 최근 12주 히트맵 (하루에 친 시험 수)
function heatmap(recs) {
  const cnt = {}; recs.forEach(r => { cnt[r.date] = (cnt[r.date] || 0) + 1; });
  const end = new Date(today() + 'T00:00'), start = new Date(end); start.setDate(end.getDate() - 7 * 12 + 1 - end.getDay());
  const cells = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, c = cnt[k] || 0;
    cells.push(`<i class="h${Math.min(3, c)}" title="${k} · ${c}회"></i>`);
  }
  return `<div class="card"><h3>공부 기록</h3><div class="heat">${cells.join('')}</div><p class="hint">최근 12주 · 진할수록 시험을 많이 친 날</p></div>`;
}

function ddayCard() {
  const t = store.get('dday', null);
  if (!t) return `<button class="ghost ddset" id="dd-edit">＋ 시험일 등록하고 D-day 보기</button>`;
  const n = dday(t.date);
  const label = n > 0 ? `D-${n}` : n === 0 ? 'D-DAY' : `D+${-n}`;
  return `<button class="dday" id="dd-edit" aria-label="시험일 바꾸기"><span>${esc(t.name)}</span><strong>${label}</strong><small>${esc(t.date)}</small></button>`;
}

function editDday() {
  const t = store.get('dday', { name: '수능', date: '' });
  const d = document.createElement('div'); d.className = 'dlg';
  d.innerHTML = `<div class="dlgbox form" role="dialog" aria-modal="true"><h3>시험일 등록</h3>
    <label>시험 이름 <input id="dn" maxlength="14" value="${esc(t.name)}"></label>
    <label>날짜 <input id="dt" type="date" value="${esc(t.date)}"></label>
    <div>${store.get('dday', null) ? '<button class="ghost danger" data-a="del">지우기</button>' : ''}<button class="ghost" data-a="0">취소</button><button class="ghost primary" data-a="1">저장</button></div></div>`;
  d.onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === '1') { const date = $('#dt', d).value; if (!date) return $('#dt', d).focus(); store.set('dday', { name: $('#dn', d).value.trim() || '시험', date }); }
    if (a === 'del') store.set('dday', null);
    d.remove(); home();
  };
  document.body.append(d); $('#dn', d).focus();
}

// ───────── 시험 설정 ─────────
function setup() {
  const mode = store.get('lastMode', 'suneung');
  const cfg = { ...{ scope: 'day', subject: 'kor', korC: 0, mathC: 1, tam: ['생활과 윤리', '사회·문화'], omr: 'digital', noise: 'normal', prep: 0, nq: 25, nmin: 50, nsub: '수학', clock: 'remain', nlv: '100', coach: 'off', events: 'off', full: 'off' }, ...store.get('cfg', {}) };
  const tamOpts = Object.entries(TAMGU).map(([g, l]) => `<optgroup label="${g}">${l.map(x => `<option>${x}</option>`).join('')}</optgroup>`).join('');
  app.innerHTML = top(mode === 'suneung' ? '수능 실전 설정' : '내신 시험 설정') + `
  <form class="card form" id="f">
    ${mode === 'suneung' ? `
    <label>범위
      <select name="scope"><option value="day">하루 전체 (국어→수학→영어→한국사→탐구)${acct.isPro() ? '' : ' · PRO'}</option><option value="one">한 교시만</option></select></label>
    <label class="one">과목
      <select name="subject">${Object.entries(SUBJECTS).map(([k, s]) => `<option value="${k}">${s.period}교시 ${s.name} (${s.min}분)</option>`).join('')}</select></label>
    <label>국어 선택과목 <select name="korC">${SUBJECTS.kor.choices.map((c, i) => `<option value="${i}">${c}</option>`).join('')}</select></label>
    <label>수학 선택과목 <select name="mathC">${SUBJECTS.math.choices.map((c, i) => `<option value="${i}">${c}</option>`).join('')}</select></label>
    <label>탐구 제1선택 <select name="tam0">${tamOpts}</select></label>
    <label>탐구 제2선택 <select name="tam1">${tamOpts}</select></label>
    ` : `
    <label>과목 이름 <input name="nsub" maxlength="20"></label>
    <label>객관식 문항 수 <input name="nq" type="number" min="5" max="40"></label>
    <label>시험 시간(분) <input name="nmin" type="number" min="10" max="150"></label>`}
    <label>답안지
      <select name="omr"><option value="digital">디지털 OMR에 마킹</option><option value="paper">종이에 풀기 (타이머만, 끝나고 답 입력)</option></select></label>
    <label>시험장 소음
      <select name="noise"><option value="off">끄기</option>${Object.entries(NOISE_PRESETS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join('')}</select></label>
    <label>소음 세기
      <select name="nlv"><option value="60">약하게</option><option value="100">기본</option><option value="150">강하게 (모래주머니 훈련)</option><option value="200">아주 강하게</option></select></label>
    <label>시계
      <select name="clock"><option value="remain">남은 시간 (디지털)</option><option value="analog">시험장 시계 (아날로그 · 실제 수능 시각)</option></select></label>
    <label>진도 코치
      <select name="coach"><option value="off">끄기 (실전처럼)</option><option value="5">켜기 · 검토 5분 남기기</option><option value="10">켜기 · 검토 10분 남기기</option><option value="15">켜기 · 검토 15분 남기기</option></select></label>
    <label>돌발 상황
      <select name="events"><option value="off">끄기</option><option value="on">켜기 (감독관 확인·옆자리 소음이 갑자기)</option></select></label>
    <label>시작 전 예비령
      <select name="prep"><option value="0">바로 시작</option><option value="60">1분 뒤 본령</option><option value="300">5분 뒤 본령 (실제와 같게)</option>${mode === 'suneung' ? '<option value="real">실제 수능 시각에 본령 (국어 8:40 등, 그때까지 대기)</option>' : ''}</select></label>
    ${mode === 'suneung' ? `<label>영어 듣기 음원 (선택)
      <input type="file" name="listen" accept="audio/*"><small class="hint">갖고 있는 듣기 mp3를 넣으면 영어 본령에 맞춰 자동 재생해요. 재생 중엔 소음이 멈춰요. 파일은 이 기기에서만 쓰고 저장하지 않아요.</small></label>` : ''}
    <label>화면
      <select name="full"><option value="off">보통</option><option value="on">시험 중 전체 화면 (다른 창 안 보이게)</option></select></label>
    <button class="big primary" type="submit"><b>시험 시작</b></button>
    <button class="ghost wide" type="button" id="sharecfg">이 설정을 친구에게 보내기 · 같은 조건으로 대결</button>
    <p class="hint">소리를 켜려면 화면을 한 번 눌러야 해서, 시작 버튼을 누르면 바로 준비돼요.</p>
  </form>`;
  const f = $('#f');
  for (const [k, v] of Object.entries(cfg)) if (f.elements[k]) f.elements[k].value = v;
  if (f.elements.tam0) { f.elements.tam0.value = cfg.tam[0]; f.elements.tam1.value = cfg.tam[1]; }
  $('#sharecfg').onclick = () => {
    const d = Object.fromEntries(new FormData(f)); delete d.listen;
    if (d.tam0) { d.tam = [d.tam0, d.tam1]; delete d.tam0; delete d.tam1; }
    const code = btoa(unescape(encodeURIComponent(JSON.stringify({ m: mode, c: d })))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    const url = `${location.origin}${location.pathname}?cfg=${code}#setup`;
    const what = mode === 'suneung' ? (d.scope === 'day' ? '수능 하루 전체' : `수능 ${SUBJECTS[d.subject]?.name || ''}`) : `내신 ${d.nsub || ''}`;
    shareText(`[마킹데이] ${what} 같은 조건으로 시험 쳐 보고 점수 비교하자!\n${url}`, url);
  };
  const sync = () => f.classList.toggle('scope-one', f.elements.scope?.value === 'one');
  f.elements.scope?.addEventListener('change', sync); sync();
  f.onsubmit = e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    const lf = d.listen; delete d.listen;
    if (lf && lf.size) { if (listenUrl) URL.revokeObjectURL(listenUrl); listenUrl = URL.createObjectURL(lf); listenName = lf.name; }
    const c = { ...cfg, ...d, tam: d.tam0 ? [d.tam0, d.tam1] : cfg.tam };
    store.set('cfg', c);
    if (mode === 'suneung' && c.scope === 'day' && !acct.isPro()) { needPro('수능 하루 전체 모드'); return; }
    startRun(mode, c);
  };
}

function makeSession(key, c) {
  const spec = SUBJECTS[key];
  let choice = null;
  if (key === 'kor') choice = spec.choices[c.korC];
  if (key === 'math') choice = spec.choices[c.mathC];
  if (key === 'tam1') choice = c.tam[0];
  if (key === 'tam2') choice = c.tam[1];
  return { key, spec, choice, title: spec.tamgu ? choice : spec.name, marks: {}, edits: 0 };
}

function startRun(mode, c) {
  let queue;
  if (mode === 'naesin') {
    const spec = naesinSpec({ q: c.nq, min: c.nmin, subject: c.nsub });
    queue = [{ key: 'naesin', spec, choice: null, title: spec.name, marks: {}, edits: 0 }];
  } else if (c.scope === 'one') queue = [makeSession(c.subject, c)];
  else queue = SUNEUNG_DAY.map(s => (s.brk ? { brk: s.brk, min: s.min } : makeSession(s.key, c)));
  run = { mode, cfg: c, queue, i: 0, done: [] };
  if (c.noise !== 'off') { const lv = { ...NOISE_PRESETS[c.noise] }; delete lv.name; const m = (+c.nlv || 100) / 100; for (const k in lv) lv[k] = Math.min(1, lv[k] * m); run.noise = lv; }
  bell('ready'); // 사용자 탭 안에서 오디오 잠금 해제
  if (c.full === 'on') document.documentElement.requestFullscreen?.().catch(() => {});
  go('exam');
}

// ───────── 시험 진행 ─────────
function exam() {
  const item = run.queue[run.i];
  if (!item) { stopNoise(); return go('score'); }
  if (item.brk) return breakView(item);
  const sess = item, spec = sess.spec;
  const firstExam = run.queue.findIndex(x => !x.brk) === run.i;
  // '실제 수능 시각': 첫 교시는 오늘(지났으면 내일) 그 시각에 본령. 다음 교시는 쉬는 시간 뒤라 이미 맞음
  let prep = run.cfg.prep === 'real' ? (firstExam && START_AT[sess.key] ? untilClock(START_AT[sess.key]) : 0) : +run.cfg.prep;
  const total = spec.min * 60;
  sess.t0 = Date.now() + prep * 1000;
  const digital = run.cfg.omr === 'digital';
  const analog = run.cfg.clock === 'analog';
  // 아날로그 모드: 수능이면 실제 그 교시 시작 시각, 내신이면 지금 시각 기준으로 시계가 돈다
  const hm = s => { const [h, m] = s.split(':'); return h * 3600 + m * 60; };
  const now0 = new Date(), realSec = now0.getHours() * 3600 + now0.getMinutes() * 60 + now0.getSeconds();
  const base = run.mode === 'suneung' && START_AT[sess.key] ? hm(START_AT[sess.key]) : realSec + prep;
  const hhmm = s => `${Math.floor(s / 3600) % 24}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;
  sess.laps = []; sess.away = { n: 0, sec: 0 }; sess.events = 0;
  const lapGoal = store.get('lapGoals', {})[sess.title];
  const reserve = run.cfg.coach !== 'off' && digital ? +run.cfg.coach : 0;
  sess.reserve = reserve || null;
  // 돌발 상황: 시험 10~85% 구간에 2~4번 무작위로
  const evAt = run.cfg.events === 'on' ? [...Array(2 + Math.floor(Math.random() * 3))].map(() => total * (.1 + Math.random() * .75)).sort((a, b) => a - b) : [];
  app.innerHTML = `
  <div class="examtop">
    <div><small>${run.mode === 'suneung' ? `${spec.period}교시` : '내신'}</small><b>${esc(sess.title)}</b>${sess.choice && !spec.tamgu ? `<small>${esc(sess.choice)}</small>` : ''}</div>
    <div class="clock${analog ? ' analog' : ''}">${analog ? anaClock() : ''}<span id="phase">예비령</span><strong id="remain">${fmt(total)}</strong><small id="now">${analog ? `종료 ${hhmm(base + total)}` : ''}</small>${reserve ? '<small id="pace" class="pace"></small>' : ''}${lapGoal ? '<small id="lapgoal" class="pace"></small>' : ''}</div>
    <div class="examctl"><button class="ghost" id="lap" title="문제 묶음을 끝낼 때마다 눌러 구간 시간을 기록">⏱ 랩</button><button class="ghost" id="mute" title="소음 켜고 끄기">${run.noise ? '🔊' : '🔇'}</button><button class="ghost" id="stop">종료</button></div>
  </div>
  <div id="banner" class="banner" hidden></div>
  ${run.mode === 'suneung' && prep >= 300 ? CHECKLIST : ''}<div id="lockmsg" class="lockmsg" hidden><span>예비령 중이에요. 답안지를 누르거나 지금 시작을 누르면 바로 시작해요.</span><button class="ghost" id="nowstart">지금 시작</button></div>
  ${spec.note ? `<p class="note">${spec.note}</p>` : ''}
  ${digital ? `<div id="omr"></div>` : `<div class="paper"><p>종이 시험지와 답안지(또는 인쇄용 OMR)에 풀어 주세요.<br>시간이 끝나면 답을 입력해 채점해요.</p></div>`}
  <div class="submitrow"><button class="big primary" id="submit"><b>${digital ? '답안지 제출' : '시험 끝내기'}</b></button></div>`;
  if (digital) renderOMR($('#omr'), sess, run.mode);
  if (run.noise && !run.muted) startNoise(run.noise);
  $('#mute').onclick = () => { run.muted = !run.muted; run.muted ? stopNoise() : run.noise && !listenEl && startNoise(run.noise); $('#mute').textContent = run.muted || !run.noise ? '🔇' : '🔊'; };
  $('#stop').onclick = async () => { if (await ask('시험을 그만두고 처음 화면으로 갈까요? 기록은 저장되지 않아요.', '그만두기')) { run = null; stopNoise(); keepAwake(false); stopListening(); exitFull(); go('home'); } };
  $('#submit').onclick = async () => { if (digital && !(await checkSheet(sess))) return; finishSession(); };
  startNow = () => { sess.t0 = Date.now(); document.body.classList.remove('locked'); $('#lockmsg').hidden = true; };
  $('#nowstart').onclick = () => startNow();
  $('#lap').onclick = () => {
    const el = (Date.now() - sess.t0) / 1000; if (el < 0) return toast('본령 뒤에 눌러 주세요');
    sess.laps.push({ t: Math.round(el), q: sess.lastQ || null });
    $('#lap').textContent = `⏱ 랩 ${sess.laps.length}`;
    try { navigator.vibrate?.(15); } catch {}
  };
  keepAwake(true);
  const said = {};
  const banner = (t, k) => { const b = $('#banner'); b.textContent = t; b.hidden = false; b.dataset.k = k; bell(k); setTimeout(() => (b.hidden = true), 6000); };
  if (!prep) said.start = 1;
  if (tick) clearInterval(tick);
  tick = setInterval(() => {
    const now = Date.now(), el = (now - sess.t0) / 1000;
    if (analog) setHands(base + (now - sess.t0) / 1000);
    else $('#now').textContent = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    if (el < 0) {
      $('#phase').textContent = '본령까지'; $('#remain').textContent = -el >= 3600 ? `${Math.floor(-el / 3600)}:${fmt(-el % 3600)}` : fmt(-el);
      document.body.classList.add('locked'); $('#lockmsg').hidden = false;
      if (-el <= 300 && prep > 300 && !said.ready) { said.ready = 1; banner('예비령: 5분 뒤 시험이 시작돼요. 답안지에 이름과 수험번호를 적으세요', 'ready'); }
      return;
    }
    document.body.classList.remove('locked'); $('#lockmsg').hidden = true;
    if (!said.start) { said.start = 1; banner('시험을 시작하세요', 'start'); if (sess.key === 'eng' && listenUrl) playListening(); }
    const left = total - el;
    $('#phase').textContent = '남은 시간'; $('#remain').textContent = fmt(left);
    $('#remain').classList.toggle('hot', left <= 600);
    if (left <= 600 && !said.w10 && total > 900) { said.w10 = 1; banner('종료 10분 전입니다', 'warn'); }
    if (left <= 300 && !said.w5) { said.w5 = 1; banner(run.mode === 'suneung' ? '종료 5분 전입니다. 가채점표는 종료령 전까지만 적을 수 있어요' : '종료 5분 전입니다', 'warn'); }
    if (reserve) {
      const done = Object.keys(sess.tq || {}).length, q = spec.q;
      const goal = Math.min(q, Math.ceil(q * el / Math.max(60, total - reserve * 60)));
      const p = $('#pace'); p.textContent = `진도 ${done}/${q} · 목표 ${goal}`; p.className = 'pace ' + (done >= goal ? 'ahead' : done >= goal - 2 ? 'near' : 'behind');
    }
    if (lapGoal) {
      const k = sess.laps.length, g = $('#lapgoal');
      if (k >= lapGoal.length) g.hidden = true;
      else { const due = lapGoal.slice(0, k + 1).reduce((a, b) => a + b, 0) - el; g.textContent = due >= 0 ? `랩 ${k + 1} 목표까지 ${fmt(due)}` : `랩 ${k + 1} 목표 +${fmt(-due)} 초과`; g.className = 'pace ' + (due >= 60 ? 'ahead' : due >= 0 ? 'near' : 'behind'); }
    }
    if (evAt.length && el >= evAt[0]) { evAt.shift(); suddenEvent(sess); }
    if (left <= 0) { bell('end'); finishSession(); }
  }, 250);
}

// 쉬는 시간에 다음 교시를 준비하는 짧은 루틴
const BREAK_TIPS = {
  math: ['지난 교시 답은 맞춰 보지 않기. 끝난 시험은 잊어요', '물 마시고 화장실 다녀오기', '자주 쓰는 공식 3개만 눈으로 훑기', '쉬운 문항부터, 막히면 표시하고 넘어가기로 다짐'],
  eng: ['점심은 평소 먹던 양의 70%만', '10분 정도 눈 감고 쉬기', '듣기 시작 전에 1~17번 선지를 미리 훑을 준비', '시험 시작 전 화장실 꼭 다녀오기'],
  hist: ['한국사는 30분이라 시간이 짧아요. 빠르게 풀고 검토까지', '시대 순서 흐름만 한 번 떠올리기'],
  tam1: ['탐구는 과목당 30분. 시작하자마자 바로 풀기', '두 과목 사이 답안지 회수가 있으니 마킹을 미리 끝내기'],
  tam2: ['제1선택 결과는 잊고 새로 시작', '마지막 5분은 마킹 확인에만 쓰기'],
};

function breakView(item) {
  stopNoise();
  const end = Date.now() + item.min * 60000;
  const next = run.queue.slice(run.i + 1).find(x => !x.brk);
  app.innerHTML = `<div class="breakv"><p>${esc(item.brk)}</p><strong id="br">${fmt(item.min * 60)}</strong>
    <p>다음: ${next ? `${next.spec.period}교시 ${esc(next.title)}` : '끝'}</p>
    ${next ? `<div class="coach"><b>쉬는 시간 루틴</b><ul>${(BREAK_TIPS[next.key] || BREAK_TIPS.tam1).map(t => `<li>${t}</li>`).join('')}</ul></div>` : ''}
    <button class="big primary" id="skip"><b>바로 다음 교시</b></button><button class="ghost" id="stop">그만하기</button></div>`;
  $('#skip').onclick = () => { run.i++; exam(); };
  $('#stop').onclick = () => { run.i = run.queue.length; go('score'); };
  if (tick) clearInterval(tick);
  tick = setInterval(() => { const l = (end - Date.now()) / 1000; $('#br').textContent = fmt(l); if (l <= 0) { run.i++; exam(); } }, 500);
}

function finishSession() {
  clearInterval(tick); tick = null; stopNoise(); keepAwake(false); stopListening();
  const sess = run.queue[run.i];
  sess.used = Math.min(sess.spec.min * 60, Math.max(0, (Date.now() - sess.t0) / 1000));
  run.done.push(sess); run.i++;
  if (run.queue.slice(run.i).some(x => !x.brk)) exam(); else { exitFull(); go('score'); }
}

// ───────── OMR ─────────
function bubbles(q, n, sess, cls = '') {
  const m = sess.marks[q] || [];
  let h = '';
  for (let v = 1; v <= n; v++) h += `<button type="button" class="b ${cls} ${m.includes(v) ? 'on' : ''}" data-q="${q}" data-v="${v}" aria-label="${q}번 ${v}">${v}</button>`;
  return h;
}
function digitCol(q, sess, label) {
  const m = sess.marks[q] || [];
  return `<div class="dcol"><i>${label}</i>${/^id\d$/.test(q) ? `<span class="wr" id="w${q}">${m.length === 1 ? m[0] : ''}</span>` : ''}${[0,1,2,3,4,5,6,7,8,9].map(d => `<button type="button" class="b d ${m.includes(d) ? 'on' : ''}" data-q="${q}" data-v="${d}">${d}</button>`).join('')}</div>`;
}

const HANDWRITE = '한 칸씩 채우다 보면 끝에 닿는다';
let cur = 1, curSess = null, startNow = () => {};
document.addEventListener('keydown', e => {
  if (document.body.dataset.view !== 'exam' || !curSess || e.target.matches('input,select,textarea')) return;
  const short = curSess.spec.short || [], step = d => { do { cur = Math.min(curSess.spec.q, Math.max(1, cur + d)); } while (short.includes(cur) && cur > 1 && cur < curSess.spec.q); };
  if (/^[1-5]$/.test(e.key) && !short.includes(cur)) { $(`.b[data-q="${cur}"][data-v="${e.key}"]`)?.click(); step(1); }
  else if (e.key === 'ArrowDown' || e.key === 'Enter') step(1);
  else if (e.key === 'ArrowUp') step(-1);
  else if (e.key === '?' || e.key === '/') { $(`[data-cf="${cur}"]`)?.click(); }
  else if (e.key === 'l' || e.key === 'L') { $('#lap')?.click(); }
  else return;
  e.preventDefault(); markCur();
});
function markCur() {
  document.querySelectorAll('.r.cur').forEach(r => r.classList.remove('cur'));
  const r = $(`.b[data-q="${cur}"]`)?.closest('.r'); if (r) { r.classList.add('cur'); r.scrollIntoView?.({ block: 'nearest' }); }
}

export function renderOMR(el, sess, mode) {
  if (el.id === 'omr') { curSess = sess; cur = 1; }
  const spec = sess.spec, short = spec.short || [];
  let head = `<div class="omrhead"><div class="namebox"><i>성명</i><input id="nm" maxlength="10" value="${esc(store.get('name', ''))}"></div>`;
  if (mode === 'suneung') {
    head += `<div class="idbox"><i>수험번호</i><div class="digits">${[...Array(8)].map((_, k) => digitCol(`id${k}`, sess, '')).join('')}</div></div>`;
    if (!spec.tamgu) head += `<div class="formbox"><i>문형</i>${['홀수형', '짝수형'].map((t, k) => `<label class="chip"><button type="button" class="b ${(sess.marks.form || []).includes(k + 1) ? 'on' : ''}" data-q="form" data-v="${k + 1}"></button>${t}</label>`).join('')}</div>`;
    if (spec.choices) head += `<div class="formbox"><i>선택과목</i>${spec.choices.map((t, k) => `<label class="chip"><button type="button" class="b ${(sess.marks.choice || []).includes(k + 1) ? 'on' : ''}" data-q="choice" data-v="${k + 1}"></button>${t}</label>`).join('')}</div>`;
    if (spec.tamgu) head += `<div class="formbox"><i>${sess.key === 'tam2' ? '제2선택' : '제1선택'} 과목</i><b class="tg">${esc(sess.choice || '')}</b></div>`;
    head += `<div class="hwbox"><i>필적확인란</i><small>문제지 표지의 문구를 그대로 적으세요</small><b class="hwq">${HANDWRITE}</b><input id="hw" maxlength="30" aria-label="필적확인 문구" value="${esc(sess.hw || '')}"></div>`;
  } else {
    head += `<div class="idbox"><i>학년 · 반 · 번호</i><div class="digits">${digitCol('g', sess, '학년')}${digitCol('c0', sess, '반')}${digitCol('c1', sess, '')}${digitCol('n0', sess, '번호')}${digitCol('n1', sess, '')}</div></div>`;
  }
  head += `</div>`;
  let cols = '', rows = '';
  for (let q = 1; q <= spec.q; q++) {
    if (short.includes(q)) continue;
    rows += `<div class="r ${q % 5 === 0 ? 'five' : ''}"><button type="button" class="n cf${(sess.conf || {})[q] || 0}" data-cf="${q}" aria-label="${q}번 확신도">${q}</button>${bubbles(q, 5, sess)}</div>`;
    if ((q % 10 === 0) || q === spec.q) { cols += `<div class="col"><div class="ch"><span>번호</span><span>답 란</span></div>${rows}</div>`; rows = ''; }
  }
  if (rows) cols += `<div class="col">${rows}</div>`;
  let shortH = '';
  if (short.length) shortH = `<h3 class="sh">단답형 (백·십·일의 자리)</h3><div class="shorts">${short.map(q => `
    <div class="sq"><span class="n">${q}</span><div class="sd">${['백', '십', '일'].map((l, k) => digitCol(`${q}_${k}`, sess, l)).join('')}</div><output id="o${q}">${shortVal(sess, q) ?? '-'}</output></div>`).join('')}</div>`;
  el.innerHTML = `<div class="omr ${mode}"><div class="omrtitle">${mode === 'suneung' ? '수능형 답안지 · 연습용' : '내신 답안지 · 연습용'} <b>${esc(sess.title)}</b></div>${head}<div class="cols">${cols}</div>${shortH}<p class="omrfoot">검은색 컴퓨터용 사인펜만 사용 · 고칠 때는 흰색 수정테이프 · 답란 외에는 표시하지 말 것</p><p class="cfhint">헷갈리면 <b>문항 번호</b>를 누르세요: 한 번 △ 애매, 두 번 ✕ 찍음. 채점할 때 '운으로 맞은 점수'를 따로 알려 드려요.</p><p class="kbd">노트북: 숫자 1~5로 마킹, ↑↓로 문항 이동, ? 키로 확신도 표시, L 키로 랩</p></div>`;
  setTimeout(markCur);
  $('#nm', el).onchange = e => store.set('name', e.target.value);
  const hw = $('#hw', el); if (hw) hw.oninput = e => (sess.hw = e.target.value);
  el.onclick = e => {
    const cf = e.target.closest('[data-cf]');
    if (cf) { const q = +cf.dataset.cf, c = sess.conf || (sess.conf = {}); c[q] = ((c[q] || 0) + 1) % 3; if (!c[q]) delete c[q]; cf.className = `n cf${c[q] || 0}`; return; }
    const b = e.target.closest('.b'); if (!b) return;
    if (document.body.classList.contains('locked') && el.id === 'omr') { startNow(); toast('본령 전이라 바로 시작했어요'); }
    const q = b.dataset.q, v = +b.dataset.v, m = sess.marks[q] || (sess.marks[q] = []);
    const i = m.indexOf(v);
    if (i >= 0) { m.splice(i, 1); sess.edits++; } else m.push(v);
    const tq = q.split('_')[0];
    if (sess.t0 && /^\d+$/.test(tq)) { const t = sess.tq || (sess.tq = {}); if (t[tq] == null) t[tq] = Math.max(0, Math.round((Date.now() - sess.t0) / 1000)); if (i < 0) { (sess.tl || (sess.tl = {}))[tq] = Math.round((Date.now() - sess.t0) / 1000); sess.lastQ = +tq; } }
    b.classList.toggle('on', i < 0);
    try { navigator.vibrate?.(8); } catch {}
    const sq = q.split('_')[0]; const o = $(`#o${sq}`, el); if (o) o.textContent = shortVal(sess, +sq) ?? '-';
    const wr = $(`#w${q}`, el); if (wr) wr.textContent = m.length === 1 ? m[0] : m.length ? '!' : '';
  };
}

function shortVal(sess, q) {
  let s = '';
  for (let k = 0; k < 3; k++) { const m = sess.marks[`${q}_${k}`] || []; if (m.length > 1) return '중복'; if (m.length) s += m[0]; else if (s) return '오류'; }
  return s === '' ? null : String(+s);
}

function checkSheet(sess) {
  const w = [];
  if (run.mode === 'suneung') {
    if ([...Array(8)].some((_, k) => (sess.marks[`id${k}`] || []).length !== 1)) w.push('수험번호 8자리를 모두 마킹하지 않았어요');
    if (!sess.spec.tamgu && (sess.marks.form || []).length !== 1) w.push('문형(홀수형/짝수형)을 마킹하지 않았어요');
    if (sess.spec.choices && (sess.marks.choice || []).length !== 1) w.push('선택과목을 마킹하지 않았어요');
    if (!(sess.hw || '').trim()) w.push('필적확인란을 적지 않았어요');
  }
  let empty = 0, dup = 0;
  for (let q = 1; q <= sess.spec.q; q++) {
    if ((sess.spec.short || []).includes(q)) { const v = shortVal(sess, q); if (v == null) empty++; else if (isNaN(v)) dup++; continue; }
    const m = sess.marks[q] || []; if (!m.length) empty++; if (m.length > 1) dup++;
  }
  if (empty) w.push(`빈 문항 ${empty}개`);
  if (dup) w.push(`두 개 이상 마킹한 문항 ${dup}개 (실제 시험에서는 오답 처리)`);
  return !w.length || ask('답안지 점검\n\n· ' + w.join('\n· ') + '\n\n그래도 제출할까요?', '제출');
}

// ───────── 채점 ─────────
function myAnswer(sess, q) {
  if ((sess.spec.short || []).includes(q)) return shortVal(sess, q);
  const m = sess.marks[q] || []; return m.length === 1 ? String(m[0]) : m.length ? '중복' : null;
}

function score() {
  if (!run || !run.done.length) return go('records');
  const sess = run.done.find(s => !s.saved);
  if (!sess) { run = null; return go('records'); }
  const spec = sess.spec, short = spec.short || [];
  const keyId = `key.${sess.key}.${sess.choice || ''}`;
  const saved = store.get(keyId, null);
  const paper = run.cfg.omr === 'paper';
  app.innerHTML = top(`채점 · ${esc(sess.title)}`) + `
  <div class="card">
    <p class="hint">정답을 한 번에 붙여 넣거나(예: 13524… / 단답은 쉼표로 구분), 아래 표에서 직접 고르세요. ${paper ? '내 답도 같은 방식으로 입력해요.' : ''}</p>
    <label>정답 한 번에 입력 <input id="paste" placeholder="${short.length ? '3,1,5,... 처럼 쉼표로' : '1352412345…'}"></label>
    ${paper ? `<label>내 답 한 번에 입력 <input id="mine" placeholder="같은 형식"></label>` : ''}
    <div class="keytbl" id="kt"></div>
    <p class="sum" id="sum"></p>
    <label>시험 이름 <input id="ttl" value="${esc(today())} ${esc(sess.title)}" maxlength="30"></label>
    <label>등급 (선택) <input id="grade" type="number" min="1" max="9" placeholder="1~9"></label>
    <label>오늘 컨디션 (선택)
      <select id="cond"><option value="">고르지 않음</option><option value="5">5 · 아주 좋음</option><option value="4">4 · 좋음</option><option value="3">3 · 보통</option><option value="2">2 · 피곤함</option><option value="1">1 · 아주 나쁨</option></select></label>
    <label>한 줄 회고 (선택) <input id="memo" maxlength="80" placeholder="예: 18번에서 시간 너무 씀, 다음엔 넘기기"></label>
    <button class="big primary" id="grade-btn"><b>채점하고 저장</b></button>
  </div>`;
  const kt = $('#kt');
  const key = {}, pts = {}, mine = {};
  for (let q = 1; q <= spec.q; q++) { key[q] = saved?.key?.[q] ?? ''; pts[q] = saved?.pts?.[q] ?? spec.defaultPts(q); mine[q] = paper ? '' : myAnswer(sess, q) ?? ''; }
  const draw = () => {
    kt.innerHTML = `<div class="kh"><span>번호</span><span>정답</span><span>배점</span>${paper ? '<span>내 답</span>' : '<span>내 답</span>'}</div>` +
      [...Array(spec.q)].map((_, k) => { const q = k + 1, isS = short.includes(q);
        return `<div class="kr"><span>${q}</span>${isS ? `<input data-k="${q}" value="${esc(key[q])}" inputmode="numeric" class="ki">` :
          `<span class="kb">${[1,2,3,4,5].map(v => `<button type="button" class="b s ${+key[q] === v ? 'on' : ''}" data-k="${q}" data-v="${v}">${v}</button>`).join('')}</span>`}
          <input data-p="${q}" value="${pts[q]}" inputmode="decimal" class="kp">
          ${paper ? `<input data-m="${q}" value="${esc(mine[q])}" inputmode="numeric" class="ki">` : `<span class="mine">${esc(mine[q]) || '·'}</span>`}</div>`; }).join('');
    sum();
  };
  const sum = () => { const t = Object.values(pts).reduce((a, b) => a + (+b || 0), 0); $('#sum').textContent = `배점 합계 ${Math.round(t * 10) / 10}점 (만점 ${spec.max}점)`; $('#sum').classList.toggle('bad', Math.abs(t - spec.max) > .5); };
  kt.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; key[b.dataset.k] = b.dataset.v; draw(); };
  kt.oninput = e => { const t = e.target; if (t.dataset.k) key[t.dataset.k] = t.value.trim(); if (t.dataset.p) { pts[t.dataset.p] = t.value; sum(); } if (t.dataset.m) mine[t.dataset.m] = t.value.trim(); };
  const parse = s => (/[,\s]/.test(s.trim()) ? s.trim().split(/[,\s]+/) : [...s.trim()]);
  $('#paste').onchange = e => { parse(e.target.value).forEach((v, k) => k < spec.q && (key[k + 1] = v)); draw(); };
  if (paper) $('#mine').onchange = e => { parse(e.target.value).forEach((v, k) => k < spec.q && (mine[k + 1] = v)); draw(); };
  draw();
  $('#grade-btn').onclick = async () => {
    if (Object.values(key).filter(Boolean).length < spec.q && !(await ask('정답이 비어 있는 문항이 있어요. 빈 문항은 틀린 것으로 칠까요?', '그대로 채점'))) return;
    store.set(keyId, { key, pts });
    let got = 0, right = 0; const wrong = [], okList = [];
    for (let q = 1; q <= spec.q; q++) {
      const a = String(mine[q] ?? '').trim(), k = String(key[q] ?? '').trim();
      if (a && k && String(+a) === String(+k)) { got += +pts[q] || 0; right++; okList.push(q); } else wrong.push({ q, a: a || '-', k: k || '?' });
    }
    const rec = { id: Date.now() + '' + Math.random().toString(36).slice(2, 6), date: today(), type: run.mode, title: $('#ttl').value.trim() || sess.title,
      subject: sess.title, choice: sess.choice, score: Math.round(got * 10) / 10, max: spec.max, right, total: spec.q, wrong,
      grade: +$('#grade').value || null, cond: +$('#cond').value || null, memo: $('#memo').value.trim() || null, used: Math.round(sess.used || 0), edits: sess.edits,
      conf: sess.conf || {}, tq: sess.tq || {}, tl: sess.tl || {}, pts: { ...pts }, ok: okList, limit: spec.min * 60, laps: sess.laps || [], away: sess.away?.n ? sess.away : null, events: sess.events || 0, reserve: sess.reserve };
    const recs = store.get('records', []); recs.push(rec); store.set('records', recs);
    sess.saved = true;
    resultView(rec);
  };
}

function resultView(rec) {
  const more = run && run.done.some(s => !s.saved);
  app.innerHTML = top('채점 결과', 'records') + `
  <div class="card result">
    <p>${esc(rec.title)}</p>
    <div class="scorebig"><strong>${rec.score}</strong><span>/ ${rec.max}점</span></div>
    <p>${rec.right} / ${rec.total} 문항 맞음 · 걸린 시간 ${fmt(rec.used)}${rec.grade ? ` · ${rec.grade}등급` : ''}</p>
    ${report(rec)}
    ${rec.wrong.length ? `<h3>틀린 문항</h3><div class="wrong">${rec.wrong.map(w => `<span><b>${w.q}</b> 내 답 ${esc(w.a)} → 정답 ${esc(w.k)}</span>`).join('')}</div>` : '<p class="perfect">만점이에요!</p>'}
    <button class="big" id="share"><b>결과 공유하기</b><small>친구와 점수 비교</small></button>
    <button class="big primary" id="next"><b>${more ? '다음 과목 채점' : '성적 기록 보기'}</b></button>
  </div>`;
  countUp();
  $('#next').onclick = () => (more ? score() : (run = null, go('records')));
  $('#share').onclick = () => shareText(`[마킹데이] ${rec.subject} ${rec.score}/${rec.max}점 (${rec.right}/${rec.total}문항, ${fmt(rec.used)})\n진짜 시험장처럼 미리 치러 보는 모의고사 연습`);
}

async function shareText(text, link) {
  const url = link || location.href.split('#')[0];
  if (link) text = text.replace('\n' + link, '');
  try { if (navigator.share) return await navigator.share({ title: '마킹데이', text, url }); } catch (e) { if (e?.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text + '\n' + url); say('결과를 복사했어요. 메신저에 붙여 넣으세요.'); } catch { say(text); }
}

// ───────── 아날로그 시험장 시계 · 화면 꺼짐 방지 ─────────
function anaClock() {
  const ticks = [...Array(60)].map((_, i) => { const a = i * 6 * Math.PI / 180, r1 = i % 5 ? 44 : 40;
    return `<line x1="${50 + r1 * Math.sin(a)}" y1="${50 - r1 * Math.cos(a)}" x2="${50 + 47 * Math.sin(a)}" y2="${50 - 47 * Math.cos(a)}" stroke-width="${i % 5 ? .6 : 1.6}"/>`; }).join('');
  const nums = [...Array(12)].map((_, i) => { const a = (i + 1) * 30 * Math.PI / 180; return `<text x="${50 + 33 * Math.sin(a)}" y="${50 - 33 * Math.cos(a) + 3.5}">${i + 1}</text>`; }).join('');
  return `<svg class="ana" viewBox="0 0 100 100" aria-label="시험장 시계"><circle cx="50" cy="50" r="48"/>${ticks}${nums}
    <line id="hh" x1="50" y1="50" x2="50" y2="27" stroke-width="3.2"/><line id="mh" x1="50" y1="50" x2="50" y2="14" stroke-width="2"/><line id="sh" class="sec" x1="50" y1="56" x2="50" y2="10" stroke-width=".8"/><circle cx="50" cy="50" r="2" class="pin"/></svg>`;
}
function setHands(sec) {
  const set = (id, deg) => { const e = document.getElementById(id); if (e) e.setAttribute('transform', `rotate(${deg} 50 50)`); };
  set('hh', (sec / 120) % 360); set('mh', (sec / 10) % 360); set('sh', (Math.floor(sec) % 60) * 6);
}
function untilClock(hhmm) {
  const [h, m] = hhmm.split(':').map(Number), d = new Date(), t = new Date(d);
  t.setHours(h, m, 0, 0); if (t <= d) t.setDate(t.getDate() + 1);
  return Math.round((t - d) / 1000);
}
function playListening() {
  stopListening(); stopNoise();
  listenEl = new Audio(listenUrl);
  listenEl.onended = () => { listenEl = null; if (run?.noise && !run.muted && tick) startNoise(run.noise); toast('듣기가 끝났어요. 18번부터 풀어요'); };
  listenEl.play().catch(() => toast('듣기 음원을 재생하지 못했어요. 화면을 한 번 누른 뒤 다시 시도해 주세요'));
  toast(`듣기 재생 중: ${listenName}`);
}
function stopListening() { if (listenEl) { listenEl.onended = null; listenEl.pause(); listenEl = null; } }
// 수능 준비물 (2027학년도 유의사항 기준. 해마다 바뀜)
const CHECKLIST = `<details class="card checklist" open><summary><b>시험 전 체크</b> <small>2027학년도 수능 기준</small></summary>
  ${['수험표·신분증', '순수 아날로그 시계 (통신·결제 기능, LCD·LED 화면 없는 것)', '개인 필기구는 흑색 연필만 (컴퓨터용 사인펜 등은 시험장에서 나눠 줌)', '휴대전화·스마트워치·스마트안경·이어폰 등 전자기기는 두고 오거나 1교시 전에 제출', '시험실 입실 08:10까지', '가채점표(수험표 뒷면)는 종료령 전까지만 작성']
    .map(t => `<label class="ck"><input type="checkbox"> ${t}</label>`).join('')}
  <p class="hint">규정은 해마다 바뀌어요. 시험 전 교육부·평가원 수험생 유의사항을 꼭 확인하세요.</p></details>`;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-lapgoal]'); if (!b) return;
  const rec = store.get('records', []).find(r => r.id === b.dataset.lapgoal); if (!rec?.laps?.length) return;
  const segs = [...rec.laps, { t: rec.used }].map((l, i, a) => l.t - (i ? a[i - 1].t : 0)).filter((d, i, a) => d > 0 || i < a.length - 1);
  const g = store.get('lapGoals', {}); g[rec.subject] = segs; store.set('lapGoals', g);
  b.textContent = '목표로 저장했어요. 다음 시험 중에 랩마다 남은 시간을 보여 드려요'; b.disabled = true;
});
function exitFull() { try { if (document.fullscreenElement) document.exitFullscreen(); } catch {} }
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => (wakeLock = null)); }
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}
document.addEventListener('visibilitychange', () => {
  const s = run && tick && run.queue[run.i]; if (!s || s.brk || !s.away) return;
  if (document.visibilityState === 'hidden') { if (Date.now() > s.t0) s.awayAt = Date.now(); }
  else { keepAwake(true); if (s.awayAt) { s.away.n++; s.away.sec += Math.round((Date.now() - s.awayAt) / 1000); s.awayAt = null; toast('시험 중에 화면을 벗어났어요. 실제 시험장에선 휴대폰을 볼 수 없어요'); } }
});
const EVENTS = [
  { msg: '감독관이 본인 확인을 하고 있어요. 그대로 계속 푸세요', snd: ['steps'] },
  { msg: '옆자리에서 기침이 이어져요', snd: ['cough', 'cough', 'cough'] },
  { msg: '뒷자리에서 의자 끄는 소리가 나요', snd: ['chair', 'chair'] },
  { msg: '앞자리에서 시험지를 크게 넘겨요', snd: ['paper', 'paper', 'paper'] },
  { msg: '감독관이 복도 쪽으로 지나가요', snd: ['steps'] },
];
function suddenEvent(sess) {
  const ev = EVENTS[Math.floor(Math.random() * EVENTS.length)];
  sess.events++;
  if (!run.muted) ev.snd.forEach((n, i) => setTimeout(() => previewSound(n), i * 900));
  const b = $('#banner'); if (!b) return;
  b.textContent = ev.msg; b.hidden = false; b.dataset.k = 'event'; setTimeout(() => (b.hidden = true), 5000);
}

// 집중·시간 관리: 앱 이탈, 돌발 상황, 검토 시간 확보
function focusReport(rec) {
  const out = [];
  if (rec.away) out.push(`시험 중 화면을 <b>${rec.away.n}번</b> 벗어났어요 (모두 ${fmt(rec.away.sec)}). 실제 시험장에선 휴대폰을 볼 수 없으니 끝까지 한 번에 풀어 보세요.`);
  else if (rec.used > 300) out.push('시험 중 한 번도 화면을 벗어나지 않았어요. 실전처럼 집중했어요.');
  if (rec.events) out.push(`돌발 상황 ${rec.events}번 속에서 풀었어요.`);
  if (rec.reserve && rec.tq) {
    const last = Math.max(...Object.values(rec.tq)), spare = rec.limit - last, miss = rec.total - Object.keys(rec.tq).length;
    if (miss > 0) out.push(`${miss}문항을 마킹하지 못하고 끝났어요. 검토 ${rec.reserve}분을 남기려면 진도 코치의 목표 번호를 따라가 보세요.`);
    else out.push(spare >= rec.reserve * 60 ? `마지막 문항까지 ${fmt(last)}에 풀어 검토 시간 <b>${fmt(spare)}</b>를 남겼어요. 목표 ${rec.reserve}분 달성.`
      : `마지막 문항을 ${fmt(last)}에 풀어 검토 시간이 ${fmt(Math.max(0, spare))}뿐이었어요. 목표 ${rec.reserve}분까지 ${fmt(rec.reserve * 60 - spare)} 모자라요.`);
  }
  return out.length ? `<h4>집중·시간 관리</h4>${out.map(s => `<p class="hint">${s}</p>`).join('')}` : '';
}

// 랩타임: 시험 중 ⏱ 버튼을 누른 구간별 시간
function lapReport(rec) {
  const laps = rec.laps || []; if (!laps.length) return '';
  const pts = [...laps, { t: rec.used, q: null, end: true }].filter((l, i, a) => !l.end || l.t > (a[i - 1]?.t ?? 0));
  const segs = pts.map((l, i) => ({ d: l.t - (i ? pts[i - 1].t : 0), to: l.t, q: l.q, end: l.end }));
  const max = Math.max(1, ...segs.map(s => s.d)), long = segs.reduce((a, s) => (s.d > a.d ? s : a), segs[0]);
  // 같은 과목의 바로 앞 랩 기록과 구간별 비교
  const all = store.get('records', []), at = all.findIndex(r => r.id === rec.id);
  const goal = store.get('lapGoals', {})[rec.subject];
  const prevRec = (at < 0 ? all : all.slice(0, at)).filter(r => r.subject === rec.subject && r.id !== rec.id && r.laps?.length).pop();
  const prev = goal ? { date: '목표' } : prevRec;
  const pd = goal ? goal : prevRec ? [...prevRec.laps, { t: prevRec.used }].map((l, i, a) => l.t - (i ? a[i - 1].t : 0)) : [];
  const diff = (d, i) => { if (!prev || pd[i] == null || segs.length !== pd.length) return ''; const x = d - pd[i]; return x ? `<em class="${x > 0 ? 'up' : 'dn'}">${x > 0 ? '+' : '−'}${fmt(Math.abs(x))}</em>` : ''; };
  return `<h4>랩타임${goal ? ' <small>목표와 비교</small>' : prev ? ` <small>지난번(${esc(prev.date)})과 비교</small>` : ''}</h4><div class="bars">${segs.map((s, i) => `<div><span>${s.end ? '마지막' : `랩 ${i + 1}`}${s.q ? ` · ~${s.q}번` : ''}</span><i style="width:${Math.round(s.d / max * 100)}%"></i><b>${fmt(s.d)}${diff(s.d, i)}</b></div>`).join('')}</div>
    ${prev && segs.length !== pd.length ? `<p class="hint">지난번은 랩 ${pd.length - 1}번, 이번엔 ${segs.length - 1}번이라 구간 비교는 같은 개수로 눌렀을 때 보여 드려요.</p>` : ''}
    <button class="ghost wide" data-lapgoal="${esc(rec.id)}">이번 랩을 ${esc(rec.subject)} 목표로 저장</button>
    <p class="hint">가장 오래 걸린 구간: <b>${long.end ? '마지막 구간' : `랩 ${segs.indexOf(long) + 1}`}</b> (${fmt(long.d)}, 시작 후 ${fmt(long.to)}까지). 다음 시험에서 이 구간의 목표 시간을 정해 보세요.</p>`;
}

// ───────── 시험 리포트: 확신도 × 정답, 시간 배분 ─────────
// 확신도 0 확실 / 1 애매 / 2 찍음
function analyze(rec) {
  const conf = rec.conf || {}, ok = new Set(rec.ok || []), pts = rec.pts || {};
  const g = { sure_ok: [], sure_ng: [], luck: [], weak: [] };
  for (let q = 1; q <= rec.total; q++) {
    const c = conf[q] || 0, o = ok.has(q);
    (c ? (o ? g.luck : g.weak) : (o ? g.sure_ok : g.sure_ng)).push(q);
  }
  const luckPts = Math.round(g.luck.reduce((a, q) => a + (+pts[q] || 0), 0) * 10) / 10;
  // 풀이 시간 추정: 처음 마킹한 순서대로 앞 문항과의 간격
  const tq = rec.tq || {}, order = Object.entries(tq).map(([q, t]) => [+q, t]).sort((a, b) => a[1] - b[1]);
  const spent = {}; order.forEach(([q, t], i) => { spent[q] = t - (i ? order[i - 1][1] : 0); });
  const lateN = rec.limit ? Object.values(rec.tl || {}).filter(t => t >= rec.limit - 300).length : 0;
  return { g, luckPts, spent, timed: order.length > 3, lateN };
}

function report(rec) {
  if (!rec.conf && !rec.tq && !rec.laps?.length) return lapReport(rec) + focusReport(rec);
  const { g, luckPts, spent, timed, lateN } = analyze(rec);
  const used = Object.keys(rec.conf || {}).length;
  const real = Math.round((rec.score - luckPts) * 10) / 10;
  let h = `<div class="report"><h3>시험 리포트</h3>`;
  if (used) h += `<div class="stats"><span><small>실력 점수</small><b>${real}</b></span><span><small>운으로 맞은 점수</small><b class="${luckPts ? 'down' : ''}">${luckPts}</b></span><span><small>표시한 문항</small><b>${used}</b></span></div>
    <div class="quad">
      <div class="q1"><b>${g.sure_ok.length}</b><small>확실 · 맞음</small></div>
      <div class="q2"><b>${g.sure_ng.length}</b><small>확실 · 틀림</small><i>개념을 잘못 알고 있을 수 있어요</i></div>
      <div class="q3"><b>${g.luck.length}</b><small>헷갈림 · 맞음</small><i>맞았지만 다시 봐야 해요</i></div>
      <div class="q4"><b>${g.weak.length}</b><small>헷갈림 · 틀림</small></div>
    </div>
    ${g.sure_ng.length ? `<p class="hint">가장 먼저 볼 문항: <b>${g.sure_ng.join(', ')}번</b> (확실하다고 생각했는데 틀림)</p>` : ''}
    ${g.luck.length ? `<p class="hint">맞았지만 오답노트에 넣어 둔 문항: <b>${g.luck.join(', ')}번</b></p>` : ''}`;
  else h += `<p class="hint">다음 시험에서 헷갈리는 문항의 번호를 눌러 표시해 보세요. 실력 점수와 운으로 맞은 점수를 나눠 보여 드려요.</p>`;
  if (timed) {
    if (!acct.isPro()) h += `<button class="ghost wide lockrow" data-go="account">${proBadge()} 문항별 풀이 시간 분석 보기</button>`;
    else {
      const top = Object.entries(spent).sort((a, b) => b[1] - a[1]).slice(0, 5);
      const max = top[0]?.[1] || 1, ng = new Set(rec.wrong.map(w => w.q));
      const blocks = []; for (let s = 1; s <= rec.total; s += 10) { let t = 0; for (let q = s; q < s + 10; q++) t += spent[q] || 0; blocks.push([`${s}~${Math.min(rec.total, s + 9)}`, t]); }
      const bmax = Math.max(1, ...blocks.map(b => b[1]));
      h += `<h4>시간을 가장 많이 쓴 문항</h4><div class="bars">${top.map(([q, t]) => `<div><span>${q}번${ng.has(+q) ? ' <em>틀림</em>' : ''}</span><i style="width:${Math.round(t / max * 100)}%"></i><b>${fmt(t)}</b></div>`).join('')}</div>
        <h4>구간별 시간</h4><div class="bars">${blocks.map(([l, t]) => `<div><span>${l}</span><i style="width:${Math.round(t / bmax * 100)}%"></i><b>${fmt(t)}</b></div>`).join('')}</div>
        ${lateN ? `<p class="hint">마지막 5분에 마킹한 문항이 ${lateN}개예요. 다음엔 종료 10분 전 안내에 맞춰 마킹을 끝내 보세요.</p>` : ''}
        <p class="hint">풀이 시간은 처음 마킹한 순서로 추정한 값이에요.</p>`;
    }
  }
  return h + lapReport(rec) + focusReport(rec) + `</div>`;
}

// ───────── 성적 기록 ─────────
function records() {
  const recs = store.get('records', []);
  const subs = [...new Set(recs.map(r => r.subject))];
  let pick = store.get('recPick', subs[0] || '');
  if (!subs.includes(pick)) pick = subs[0] || '';
  app.innerHTML = top('성적 기록') + (recs.length ? `
  <div class="chips">${subs.map(s => `<button class="chipb ${s === pick ? 'on' : ''}" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  <div class="card"><h3>${esc(pick)} 점수 추이</h3>${chart(recs.filter(r => r.subject === pick), store.get('goals', {})[pick])}${stats(recs.filter(r => r.subject === pick), pick)}</div>
  ${heatmap(recs)}
  <div class="list">${recs.slice().reverse().filter(r => r.subject === pick).map(r => `
    <details class="card rec"><summary><span>${esc(r.date)}</span><b>${esc(r.title)}</b><strong>${r.score}<small>/${r.max}</small></strong></summary>
    <p>${r.right}/${r.total} 맞음 · ${fmt(r.used)}${r.grade ? ` · ${r.grade}등급` : ''}${r.choice ? ` · ${esc(r.choice)}` : ''}</p>
    ${r.wrong.length ? `<p class="wl">틀린 번호: ${r.wrong.map(w => w.q).join(', ')}</p>` : ''}
    ${r.cond || r.memo ? `<p class="wl">${r.cond ? `컨디션 ${r.cond}/5` : ''}${r.cond && r.memo ? ' · ' : ''}${r.memo ? esc(r.memo) : ''}</p>` : ''}
    <button class="ghost danger" data-del="${r.id}">기록 지우기</button></details>`).join('')}</div>` :
    `<div class="card empty"><p>아직 기록이 없어요.<br>모의고사를 한 번 치르면 여기에 쌓여요.</p><button class="big primary" data-go="home"><b>시험 보러 가기</b></button></div>`) + `
  <div class="card tools"><button class="ghost" id="exp">백업 파일 저장</button><button class="ghost" id="cp">백업 복사</button><button class="ghost" id="csv">엑셀(CSV)로 저장</button><label class="ghost file">백업 불러오기<input type="file" id="imp" accept=".json" hidden></label></div>`;
  app.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { store.set('recPick', b.dataset.s); records(); });
  const gb = $('#goal'); if (gb) gb.onclick = async () => {
    if (!(await needPro('목표 점수'))) return;
    const g = store.get('goals', {}), max = recs.find(r => r.subject === pick)?.max || 100;
    const v = await askNum(`${pick} 목표 점수 (만점 ${max})`, g[pick] ?? '', max);
    if (v === null) return;
    if (v === '') delete g[pick]; else g[pick] = v;
    store.set('goals', g); records();
  };
  const un = $('#unlock'); if (un) un.onclick = () => needPro('심화 통계');
  app.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (await ask('이 기록을 지울까요?', '지우기')) { store.set('deleted', [...store.get('deleted', []), b.dataset.del]); store.set('records', recs.filter(r => r.id !== b.dataset.del)); records(); } });
  $('#exp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(recs)], { type: 'application/json' })); a.download = `markingday-${today()}.json`; a.click(); };
  $('#csv').onclick = () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['날짜', '유형', '시험 이름', '과목', '선택과목', '점수', '만점', '맞은 문항', '문항 수', '등급', '걸린 시간(분)', '틀린 번호']]
      .concat(recs.map(r => [r.date, r.type === 'naesin' ? '내신' : '수능', r.title, r.subject, r.choice, r.score, r.max, r.right, r.total, r.grade, Math.round((r.used || 0) / 6) / 10, (r.wrong || []).map(w => w.q).join(' ')]));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = `markingday-${today()}.csv`; a.click();
  };
  $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(JSON.stringify(recs)); say('기록을 복사했어요. 메모장 등에 붙여 넣어 보관하세요.'); } catch { say('복사가 막혀 있어요. 백업 파일 저장을 써 주세요.'); } };
  $('#imp').onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()); if (!Array.isArray(d)) throw 0; const ids = new Set(recs.map(r => r.id)); store.set('records', recs.concat(d.filter(r => r && r.id && !ids.has(r.id)))); records(); } catch { say('백업 파일을 읽지 못했어요.'); } };
}

// 평균·최고·최근 변화, 그리고 여러 번 틀린 번호 (오답 패턴)
function stats(rs, subj) {
  if (!rs.length) return '';
  const goal = store.get('goals', {})[subj];
  const sc = rs.map(r => r.score), avg = Math.round(sc.reduce((a, b) => a + b, 0) / sc.length * 10) / 10;
  const diff = rs.length > 1 ? Math.round((sc[sc.length - 1] - sc[sc.length - 2]) * 10) / 10 : null;
  const cnt = {}; rs.forEach(r => r.wrong.forEach(w => { cnt[w.q] = (cnt[w.q] || 0) + 1; }));
  const often = Object.entries(cnt).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 10);
  const last = sc[sc.length - 1];
  const head = `<div class="stats"><span><small>평균</small><b>${avg}</b></span><span><small>최고</small><b>${Math.max(...sc)}</b></span><span><small>지난번 대비</small><b class="${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}">${diff === null ? '-' : (diff > 0 ? '+' : '') + diff}</b></span></div>`;
  const cg = [['좋을 때', r => r.cond >= 4], ['보통', r => r.cond === 3], ['피곤할 때', r => r.cond && r.cond <= 2]]
    .map(([l, f]) => { const x = rs.filter(f); return x.length ? [l, Math.round(x.reduce((a, r) => a + r.score, 0) / x.length * 10) / 10, x.length] : null; }).filter(Boolean);
  const condH = cg.length >= 2 ? `<p class="hint">컨디션별 평균 점수</p><div class="often">${cg.map(([l, v, n]) => `<span><b>${l}</b> ${v}점 (${n}회)</span>`).join('')}</div>` : '';
  if (!acct.isPro()) return head + condH + `<button class="ghost wide lockrow" id="unlock">${proBadge()} 자주 틀린 번호 · 목표 점수 보기</button>`;
  return head + condH +
    `<button class="ghost wide goalrow" id="goal">${goal != null ? `목표 <b>${goal}</b>점 · ${last >= goal ? '달성! 🎉' : `${Math.round((goal - last) * 10) / 10}점 남음`}` : '＋ 목표 점수 정하기'}</button>` +
    (often.length ? `<p class="hint">자주 틀린 번호 (${rs.length}회 중)</p><div class="often">${often.map(([q, c]) => `<span><b>${q}번</b> ${c}회</span>`).join('')}</div>` : '');
}

function chart(rs, goal) {
  if (rs.length < 2) return `<p class="hint">기록이 두 번 이상 쌓이면 그래프가 그려져요.</p>`;
  const W = 320, H = 150, P = 26, max = rs[0].max;
  const x = i => P + (i * (W - P * 1.5)) / (rs.length - 1), y = v => H - P - (v / max) * (H - P * 1.6);
  const pts = rs.map((r, i) => `${x(i)},${y(r.score)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="점수 추이">
    ${[0, .5, 1].map(f => `<line x1="${P}" x2="${W - 6}" y1="${y(max * f)}" y2="${y(max * f)}" class="grid"/><text x="2" y="${y(max * f) + 4}">${max * f}</text>`).join('')}
    ${goal != null && acct.isPro() ? `<line x1="${P}" x2="${W - 6}" y1="${y(goal)}" y2="${y(goal)}" class="goal"/><text x="${P + 4}" y="${y(goal) + 12}" class="gl">목표 ${goal}</text>` : ''}
    <polyline points="${pts}" class="line" pathLength="1"/>
    ${rs.map((r, i) => `<circle cx="${x(i)}" cy="${y(r.score)}" r="4" class="dot"/><text x="${x(i)}" y="${y(r.score) - 9}" text-anchor="middle" class="val">${r.score}</text>`).join('')}
  </svg>`;
}

// 숫자 입력 대화상자. 취소면 null, 비우면 ''
function askNum(label, val, max) {
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div class="dlgbox form" role="dialog" aria-modal="true"><label>${esc(label)} <input id="nv" type="number" inputmode="decimal" min="0" max="${max}" value="${esc(val)}"></label><div><button class="ghost" data-a="0">취소</button><button class="ghost primary" data-a="1">저장</button></div></div>`;
    d.onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return; const v = $('#nv', d).value.trim(); d.remove(); res(a === '1' ? (v === '' ? '' : Math.min(max, Math.max(0, +v))) : null); };
    document.body.append(d); $('#nv', d).focus();
  });
}

// ───────── 오답노트 (Pro) ─────────
// 틀린 문항 + 헷갈렸는데 맞은 문항을 모아, 1·3·7·14일 간격으로 다시 보게 한다.
const GAPS = [1, 3, 7, 14];
const CAUSES = ['개념', '실수', '시간', '해석'];
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function noteItems(recs, nt) {
  const out = [];
  for (const r of recs) {
    const items = r.wrong.map(w => ({ q: w.q, a: w.a, k: w.k, luck: false }));
    const conf = r.conf || {};
    for (const q of r.ok || []) if (conf[q]) items.push({ q, a: '', k: '', luck: true });
    for (const it of items) {
      const k = `${r.id}:${it.q}`, n = nt[k] || {};
      const stage = n.done ? GAPS.length : n.stage || 0;
      out.push({ ...it, r, key: k, n, stage, due: stage >= GAPS.length ? null : (n.next || addDays(r.date, GAPS[0])) });
    }
  }
  return out;
}
function wrongCount(recs) {
  const due = noteItems(recs, store.get('notes', {})).filter(i => i.due && i.due <= today()).length;
  return due ? `오늘 복습 ${due}문항` : '틀린 문항 모아 보기';
}

function notes() {
  const recs = store.get('records', []).slice().reverse();
  const nt = store.get('notes', {});
  if (!acct.isPro()) {
    app.innerHTML = top('오답노트') + `<div class="card upsell">
      <div class="blur">${[3, 17, 28].map(q => `<div class="note"><b>${q}번</b><span>내 답 2 → 정답 4 · 개념</span><p>조건 하나를 빼먹었다. 다음엔 밑줄 먼저.</p></div>`).join('')}</div>
      <h3>${proBadge()} 틀린 문항을 잊어버릴 때쯤 다시</h3>
      <p class="hint">틀린 문항과 '헷갈렸는데 맞은' 문항이 자동으로 모여요. 왜 틀렸는지 원인을 고르고, 1일·3일·7일·14일 뒤에 다시 풀라고 알려 드려요. 시험 전날엔 이 목록만 보면 돼요.</p>
      <button class="big primary" data-go="account"><b>Pro 시작하기</b><small>${esc(CONFIG.PRICE_LABEL)} · 언제든 해지</small></button></div>`;
    return;
  }
  const all = noteItems(recs, nt), filter = store.get('noteFilter', 'due');
  const dueN = all.filter(i => i.due && i.due <= today()).length;
  const show = filter === 'all' ? all : filter === 'luck' ? all.filter(i => i.luck) : all.filter(i => i.due && i.due <= today());
  const cause = {}; all.forEach(i => { if (i.n.cause) cause[i.n.cause] = (cause[i.n.cause] || 0) + 1; });
  const cTotal = Object.values(cause).reduce((x, y) => x + y, 0);
  const groups = new Map(); show.forEach(i => { if (!groups.has(i.r.id)) groups.set(i.r.id, []); groups.get(i.r.id).push(i); });
  app.innerHTML = top('오답노트') + `
  <div class="chips"><button class="chipb ${filter === 'due' ? 'on' : ''}" data-f="due">오늘 복습 ${dueN}</button><button class="chipb ${filter === 'luck' ? 'on' : ''}" data-f="luck">운으로 맞음 ${all.filter(i => i.luck).length}</button><button class="chipb ${filter === 'all' ? 'on' : ''}" data-f="all">전체 ${all.length}</button></div>
  ${cTotal ? `<div class="card"><h3>내가 틀리는 이유</h3><div class="bars">${CAUSES.filter(c => cause[c]).map(c => `<div><span>${c}</span><i style="width:${Math.round(cause[c] / cTotal * 100)}%"></i><b>${Math.round(cause[c] / cTotal * 100)}%</b></div>`).join('')}</div>${causeTip(cause)}</div>` : ''}
  ${[...groups.values()].map(items => `<div class="card"><h3>${esc(items[0].r.title)} <small class="hint">${esc(items[0].r.date)}</small></h3>${items.map(i => `
    <div class="note ${i.stage >= GAPS.length ? 'done' : ''}">
      <div class="nh"><b>${i.q}번</b>${i.luck ? '<span class="tagl">헷갈렸는데 맞음</span>' : `<span>내 답 ${esc(i.a)} → 정답 ${esc(i.k)}</span>`}</div>
      <div class="causes">${CAUSES.map(c => `<button type="button" class="chipb sm ${i.n.cause === c ? 'on' : ''}" data-cause="${esc(i.key)}" data-c="${c}">${c}</button>`).join('')}</div>
      <textarea data-memo="${esc(i.key)}" rows="2" placeholder="왜 틀렸는지, 다음엔 어떻게 할지 한 줄">${esc(i.n.memo || '')}</textarea>
      <div class="nr">${i.stage >= GAPS.length ? '<small>복습 끝 ✓</small>' : `<small>복습 ${i.stage + 1}/${GAPS.length}회째 · ${i.due <= today() ? '오늘' : esc(i.due.slice(5).replace('-', '/'))}</small><button class="ghost" data-rev="${esc(i.key)}" ${i.due > today() ? 'disabled' : ''}>다시 풀었어요</button>`}</div>
    </div>`).join('')}</div>`).join('') || `<div class="card empty"><p>${filter === 'due' ? (all.length ? '오늘 복습할 문항은 다 했어요. 👍' : '아직 모인 문항이 없어요.<br>채점하면 여기로 모여요.') : '해당하는 문항이 없어요.'}</p></div>`}`;
  const save = fn => { const x = store.get('notes', {}); fn(x); store.set('notes', x); };
  app.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { store.set('noteFilter', b.dataset.f); notes(); });
  app.querySelectorAll('[data-cause]').forEach(b => b.onclick = () => { save(x => { const n = x[b.dataset.cause] || (x[b.dataset.cause] = {}); n.cause = n.cause === b.dataset.c ? null : b.dataset.c; }); notes(); });
  app.querySelectorAll('[data-rev]').forEach(b => b.onclick = () => {
    save(x => { const n = x[b.dataset.rev] || (x[b.dataset.rev] = {}); n.stage = (n.stage || 0) + 1; if (n.stage < GAPS.length) n.next = addDays(today(), GAPS[n.stage]); else n.done = true; });
    toast('좋아요. 다음 복습 날짜에 다시 알려 드릴게요'); notes();
  });
  app.onchange = e => { const k = e.target.dataset.memo; if (k) save(x => { (x[k] || (x[k] = {})).memo = e.target.value.slice(0, 300); }); };
}
function causeTip(c) {
  const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0];
  const tip = { 개념: '개념 문제가 가장 많아요. 틀린 문항의 개념을 교과서에서 찾아 한 줄로 정리해 보세요.', 실수: '실수가 가장 많아요. 검토 시간 5분을 미리 남기고, 계산·부호·조건을 다시 보는 순서를 정해 두세요.', 시간: '시간 부족이 가장 많아요. 리포트의 구간별 시간을 보고, 오래 붙잡는 문항은 표시하고 넘어가 보세요.', 해석: '문제를 잘못 읽은 경우가 많아요. 묻는 것(옳은 것/옳지 않은 것)에 동그라미 치는 습관을 들여 보세요.' }[top];
  return tip ? `<p class="hint">${tip}</p>` : '';
}

// ───────── 계정 · 설정 ─────────
function account() {
  const u = acct.currentUser(), pro = acct.isPro(), theme = store.get('theme', 'auto');
  const settings = `<div class="card form"><h3>화면</h3>
    <label>테마 <select id="theme"><option value="auto">기기 설정 따라가기</option><option value="light">밝게</option><option value="dark">어둡게</option></select></label></div>`;
  const features = `<ul class="feat">${PRO_FEATURES.map(([a, b]) => `<li><b>${a}</b><small>${b}</small></li>`).join('')}</ul>`;
  let body;
  if (!acct.configured) {
    body = `<div class="card"><h3>로컬 모드</h3><p class="hint">이 앱은 계정 서버 없이 돌고 있어서 모든 기능이 열려 있어요. 기록은 이 기기 브라우저에만 저장돼요. 성적 기록 화면의 백업 기능으로 옮길 수 있어요.</p></div>`;
  } else if (!u) {
    body = `<form class="card form" id="auth">
      <h3>로그인</h3>
      <label>이메일 <input name="email" type="email" autocomplete="email" required></label>
      <label>비밀번호 <input name="pw" type="password" autocomplete="current-password" minlength="8" required></label>
      <button class="big primary" type="submit" data-m="in"><b>로그인</b></button>
      <div class="row2"><button class="ghost" type="submit" data-m="up">새로 가입</button><button class="ghost" type="button" id="reset">비밀번호 찾기</button></div>
      <p class="hint">가입은 무료예요. 지금까지 이 기기에 쌓인 기록은 그대로 있어요.</p></form>
      <div class="card"><h3>${proBadge()} 마킹데이 Pro · ${esc(CONFIG.PRICE_LABEL)}</h3>${features}</div>`;
  } else {
    const until = acct.proUntil();
    const buy = acct.checkoutUrl(), portal = acct.portalUrl();
    body = `<div class="card"><p class="hint">로그인 계정</p><h3>${esc(u.email)}</h3>
      <p>${pro ? `${proBadge()} Pro 이용 중${until ? ` · 다음 갱신 ${esc(until.slice(0, 10))}` : ''}` : '무료 플랜'}</p>
      ${pro ? `<button class="ghost wide" id="syncnow">지금 동기화</button><p class="hint" id="synced">${store.get('lastSync', 0) ? `마지막 동기화 ${new Date(store.get('lastSync', 0)).toLocaleString('ko-KR')}` : ''}</p>${portal ? `<a class="ghost wide" href="${esc(portal)}" target="_blank" rel="noopener">구독 관리 · 해지</a>` : ''}` : ''}
      <button class="ghost wide" id="logout">로그아웃</button></div>
      ${pro ? '' : `<div class="card"><h3>${proBadge()} Pro로 업그레이드</h3>${features}
        ${buy ? `<a class="big primary" href="${esc(buy)}" id="buy"><b>${esc(CONFIG.PRICE_LABEL)}로 시작하기</b><small>카드 결제 · 언제든 해지</small></a>` : `<p class="hint">결제가 아직 준비 중이에요.</p>`}
        <button class="ghost wide" id="recheck">결제했는데 그대로예요</button></div>`}`;
  }
  app.innerHTML = top('계정 · 설정') + body + settings + `<p class="foot"><a href="./">마킹데이 소개</a> · <a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
  $('#theme').value = theme;
  $('#theme').onchange = e => { store.set('theme', e.target.value); applyTheme(); };
  const f = $('#auth');
  if (f) {
    let m = 'in';
    f.querySelectorAll('[data-m]').forEach(b => b.onclick = () => (m = b.dataset.m));
    f.onsubmit = async e => {
      e.preventDefault();
      const email = f.elements.email.value.trim(), pw = f.elements.pw.value;
      const btn = f.querySelector(`[data-m="${m}"]`); btn.disabled = true;
      try {
        if (m === 'up') { const verify = await acct.signUp(email, pw); if (verify) say('인증 메일을 보냈어요. 메일의 링크를 누르면 가입이 끝나요.'); }
        else await acct.signIn(email, pw);
      } catch (err) { say(authMsg(err)); } finally { btn.disabled = false; }
    };
    $('#reset').onclick = async () => {
      const email = f.elements.email.value.trim(); if (!email) return f.elements.email.focus();
      try { await acct.resetPassword(email); say('비밀번호 재설정 메일을 보냈어요.'); } catch (err) { say(authMsg(err)); }
    };
  }
  const lo = $('#logout'); if (lo) lo.onclick = async () => { if (await ask('로그아웃할까요? 이 기기의 기록은 남아 있어요.', '로그아웃')) acct.signOut(); };
  const sn = $('#syncnow'); if (sn) sn.onclick = async () => { sn.disabled = true; await runSync(); sn.disabled = false; account(); };
  const rc = $('#recheck'); if (rc) rc.onclick = async () => { const ok = await acct.refreshProfile(); if (ok) { toast('Pro가 켜졌어요!'); syncSoon(); } else say('아직 결제 확인이 안 됐어요. 1~2분 뒤 다시 눌러 주세요. 계속 안 되면 결제 영수증 메일에 답장으로 알려 주세요.'); account(); };
}
function authMsg(err) {
  const m = String(err?.message || err);
  if (/Invalid login/i.test(m)) return '이메일이나 비밀번호가 맞지 않아요.';
  if (/already registered/i.test(m)) return '이미 가입된 이메일이에요. 로그인해 주세요.';
  if (/Email not confirmed/i.test(m)) return '메일 인증이 아직이에요. 받은편지함을 확인해 주세요.';
  if (/Password should/i.test(m)) return '비밀번호는 8자 이상으로 해 주세요.';
  return '문제가 생겼어요: ' + m;
}

// ───────── 소음 믹서 ─────────
// 소리 이름 옆 아이콘 대신 쓰는 짧은 설명
const NOISE_DESC = { hum: '에어컨·환기 바람, 형광등', paper: '앞뒤에서 시험지 넘김', pencil: '여러 명이 동시에 사각사각', cough: '기침·훌쩍임', chair: '삐걱, 끄는 소리', steps: '교실을 가로지르는 감독관', clock: '앞벽 시계 똑딱' };
let focus = null;   // 진행 중인 집중 타이머 { end, min, ramp, lv }
function noise() {
  const lv = store.get('noiseLv', { ...NOISE_PRESETS.normal });
  delete lv.name;
  const fcfg = store.get('focusCfg', { min: 50, ramp: false });
  const on = () => !!focus;
  app.innerHTML = top('집중 타이머') + `
  <div class="card focus">
    <div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="track"/><circle cx="60" cy="60" r="52" class="prog" id="prog"/></svg>
      <div><strong id="ftime">${fmt(fcfg.min * 60)}</strong><small id="fstate">준비</small></div></div>
    <div class="meter" aria-hidden="true">${'<i></i>'.repeat(16)}</div>
    <div class="seg" id="fmin">${[25, 50, 80, 100].map(m => `<button class="${fcfg.min === m ? 'on' : ''}" data-m="${m}">${m}분</button>`).join('')}</div>
    <label class="switch"><input type="checkbox" id="ramp" ${fcfg.ramp ? 'checked' : ''}><span><b>점점 시끄럽게</b><small>소음을 30%에서 시작해 끝날 때 100%까지 올려요. 예민한 소리에 조금씩 익숙해지는 연습</small></span></label>
    <button class="big primary" id="tog"><b>시작</b></button>
    <p class="hint">오늘 집중한 시간 <b>${focusToday()}분</b> · 시간이 끝나면 종료령이 울리고 기록돼요.</p>
  </div>
  <h3 class="sect">고사실 고르기</h3>
  <div class="presets">${Object.entries(NOISE_PRESETS).map(([k, p]) => `<button class="preset" data-p="${k}"><b>${p.name}</b></button>`).join('')}</div>
  <h3 class="sect">소리 하나씩 조절</h3>
  <div class="card mixer">
    ${Object.entries(NOISE_LABELS).map(([k, l]) => `<div class="mixrow"><div><b>${l}</b><small>${NOISE_DESC[k] || ''}</small></div><input type="range" min="0" max="1" step=".05" data-n="${k}" value="${lv[k]}" aria-label="${l} 크기"><button class="ghost play" data-t="${k}" aria-label="${l} 들어보기">▶</button></div>`).join('')}
    <div class="mixrow"><div><b>전체 볼륨</b></div><input type="range" min="0" max="1.5" step=".05" id="mv" value="${store.get('masterVol', .8)}" aria-label="전체 볼륨"><span></span></div>
    <p class="hint">모든 소리는 실제 녹음(CC0 공개 음원)이에요. 가상의 교실에 24자리를 두고, 소리마다 자리와 거리, 교실 울림을 계산해요. 이어폰으로 들으면 방향까지 느껴져요.</p>
  </div>`;
  setMaster(store.get('masterVol', .8));
  const tog = $('#tog'), ring = $('#prog'), C = 2 * Math.PI * 52;
  ring.style.strokeDasharray = C;
  const cur = () => (focus ? focus.lv : lv);
  const draw = () => {
    if (!document.body.contains(tog)) { cancelAnimationFrame(draw.raf); return; }
    const total = (focus?.min || fcfg.min) * 60, left = focus ? Math.max(0, (focus.end - Date.now()) / 1000) : total;
    $('#ftime').textContent = fmt(left); ring.style.strokeDashoffset = C * (1 - left / total);
    $('#fstate').textContent = focus ? (focus.ramp ? `소음 ${Math.round(rampAt(focus) * 100)}%` : '집중 중') : '준비';
    const m = focus ? meterLevel() : 0;
    app.querySelectorAll('.meter i').forEach((el, i) => el.classList.toggle('on', i / 16 < m * (0.7 + Math.random() * .3)));
    if (focus && left <= 0) endFocus(true);
    draw.raf = requestAnimationFrame(draw);
  };
  const ui = () => { tog.innerHTML = `<b>${on() ? '그만하기' : '시작'}</b>`; tog.classList.toggle('stop', on()); $('#fmin').classList.toggle('dis', on()); };
  tog.onclick = () => { if (on()) endFocus(false); else startFocus(fcfg.min, fcfg.ramp, { ...lv }); ui(); };
  $('#fmin').onclick = e => { const b = e.target.closest('[data-m]'); if (!b || on()) return; fcfg.min = +b.dataset.m; store.set('focusCfg', fcfg); noise(); };
  $('#ramp').onchange = e => { fcfg.ramp = e.target.checked; store.set('focusCfg', fcfg); };
  app.oninput = e => {
    const n = e.target.dataset.n;
    if (n) { lv[n] = +e.target.value; if (focus) focus.lv[n] = lv[n]; setLevel(n, focus?.ramp ? lv[n] * rampAt(focus) : lv[n]); if (acct.isPro()) store.set('noiseLv', lv); else if (!noise.warned) { noise.warned = 1; toast('Pro에서는 내 소음 믹스가 저장돼요'); } }
    if (e.target.id === 'mv') { setMaster(+e.target.value); store.set('masterVol', +e.target.value); }
  };
  app.querySelectorAll('[data-t]').forEach(b => b.onclick = () => previewSound(b.dataset.t));
  app.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const p = { ...NOISE_PRESETS[b.dataset.p] }; delete p.name; store.set('noiseLv', p); if (focus) { focus.lv = p; Object.entries(p).forEach(([k, v]) => setLevel(k, focus.ramp ? v * rampAt(focus) : v)); } noise(); toast(`${NOISE_PRESETS[b.dataset.p].name}로 바꿨어요`); });
  ui(); draw();
}
const rampAt = f => Math.min(1, .3 + .7 * (1 - (f.end - Date.now()) / (f.min * 60000)));
function startFocus(min, ramp, lv) {
  focus = { end: Date.now() + min * 60000, start: Date.now(), min, ramp, lv };
  const scaled = Object.fromEntries(Object.entries(lv).map(([k, v]) => [k, ramp ? v * .3 : v]));
  startNoise(scaled); bell('start'); keepAwake(true);
  if (ramp) focus.rampT = setInterval(() => { if (!focus) return; const r = rampAt(focus); Object.entries(focus.lv).forEach(([k, v]) => setLevel(k, v * r)); }, 15000);
}
function endFocus(done, silent) {
  if (!focus) return;
  const mins = Math.round((Date.now() - focus.start) / 60000);
  clearInterval(focus.rampT); focus = null; stopNoise(); keepAwake(false);
  if (done) bell('end');
  if (mins >= 1) { const f = store.get('focus', []); f.push({ date: today(), min: mins }); store.set('focus', f.slice(-500)); }
  if (!silent && document.body.dataset.view === 'noise') { noise(); if (mins >= 1) toast(done ? `${mins}분 집중 끝! 수고했어요` : `${mins}분 기록했어요`); }
}

// ───────── 인쇄용 OMR ─────────
function print() {
  const items = [['kor', '국어'], ['math', '수학 (단답형 포함)'], ['eng', '영어'], ['hist', '한국사'], ['tam1', '탐구 (1과목)'], ['n25', '내신 25문항'], ['n30', '내신 30문항']];
  app.innerHTML = top('인쇄용 OMR 답안지') + `<div class="card"><p class="hint">고르면 빈 답안지가 열리고 인쇄 창이 떠요. 인쇄 창에서 "PDF로 저장"을 고르면 파일로 받을 수 있어요. 종이로 푼 뒤 "답안지: 종이에 풀기"로 시험을 치르면 앱에서 채점돼요.</p>
  <div class="list">${items.map(([k, n]) => `<button class="mid pdf" data-pk="${k}"><b>${n}</b><small>인쇄 / PDF</small></button>`).join('')}</div></div><div id="printsheet"></div>`;
  app.querySelectorAll('[data-pk]').forEach(b => b.onclick = () => {
    const k = b.dataset.pk, nq = k[0] === 'n' ? +k.slice(1) : 0;
    const spec = nq ? naesinSpec({ q: nq, subject: '내신' }) : SUBJECTS[k];
    const sess = { spec, marks: {}, edits: 0, title: k === 'tam1' ? '탐구' : spec.name, choice: k === 'tam1' ? '' : null };
    renderOMR($('#printsheet'), sess, nq ? 'naesin' : 'suneung');
    document.body.classList.add('printing');
    try { window.print(); } catch {}
    setTimeout(() => { if (!matchMedia('print').matches) document.body.classList.remove('printing'); }, 1500);
  });
}

// 친구가 보낸 설정 링크 (?cfg=...)
try {
  const m = location.search.match(/[?&]cfg=([A-Za-z0-9+/_-]+)/);
  if (m) {
    const { m: mode, c } = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))));
    if ((mode === 'suneung' || mode === 'naesin') && c && typeof c === 'object') {
      const keep = ['scope', 'subject', 'korC', 'mathC', 'tam', 'omr', 'noise', 'nlv', 'clock', 'coach', 'events', 'prep', 'nq', 'nmin', 'nsub', 'full'];
      const clean = Object.fromEntries(Object.entries(c).filter(([k]) => keep.includes(k)));
      store.set('cfg', { ...store.get('cfg', {}), ...clean }); store.set('lastMode', mode);
      history.replaceState(null, '', location.pathname + '#setup');
      setTimeout(() => toast('친구가 보낸 시험 설정을 불러왔어요. 시작을 누르면 같은 조건으로 시작해요'), 300);
    }
  }
} catch {}
render();
acct.onAuth(() => { const v = document.body.dataset.view; if (v === 'home' || v === 'account' || v === 'records' || v === 'notes') render(v); syncSoon(); });
if (/[?&]paid=1/.test(location.search)) setTimeout(() => acct.refreshProfile().then(ok => { if (ok) toast('Pro가 켜졌어요! 고마워요.'); render(document.body.dataset.view); }), 2500);
acct.init().then(u => { if (u) { const v = document.body.dataset.view; if (v === 'home' || v === 'account') render(v); syncSoon(); } }).catch(e => console.warn('auth', e));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
