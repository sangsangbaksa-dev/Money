import { SYSTEMS, TAMGU, NOISE_PRESETS, NOISE_LABELS, naesinSpec, stepGain } from './data.js';
let SYSK = 'y28'; // 수능 체제 (y28 = 2028~ 통합형, y27 = ~2027 선택과목)
const setSys = k => (SYSK = SYSTEMS[k] ? k : 'y28'), SUBJ = () => SYSTEMS[SYSK].SUBJECTS, DAY = () => SYSTEMS[SYSK].DAY;
const nzStart = lv => { startNoise(lv); setMaster(stepGain(lv.step)); };
import { renderCutEditor, gradeOf, renderReportCard, renderTagPicker, renderTagStats, renderHeatmap, renderExamCalendar, renderNextExam, exportStats, importStats, cleanTags, tagCounts, nextExam } from './stats.js';
import * as acct from './account.js';
import { startNoise, stopNoise, setLevel, setMaster, previewSound, bell } from './noise.js';
import { scriptFor, offsetOf, speak, hush, CHIME_MS } from './broadcast.js';
import { savePaper, loadPaper, delPaper, prunePapers, readPaperFiles, mountPaper, paperImages } from './paper.js';

// ───────── 기본 도구 ─────────
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('md.' + k)) ?? d; } catch { return mem[k] ?? d; } },
  set: (k, v) => {
    try { localStorage.setItem('md.' + k, JSON.stringify(v)); } catch { mem[k] = v; }
    if (k === 'records' || acct.SYNC_KEYS.includes(k)) {
      if (k !== 'records') { try { const st = JSON.parse(localStorage.getItem('md.kvStamp')) || {}; st[k] = Date.now(); localStorage.setItem('md.kvStamp', JSON.stringify(st)); } catch {} }
      syncSoon();
    }
  },
};
// 로그인 + Pro일 때만 잠시 뒤 클라우드와 맞춰요 (계정 서버를 설정하지 않으면 아무 일도 안 해요)
let syncT = null, syncing = false;
function syncSoon() { if (!acct.configured || !acct.currentUser() || !acct.isPro() || syncing) return; clearTimeout(syncT); syncT = setTimeout(runSync, 1500); }
async function runSync() { syncing = true; try { await acct.sync(store); localStorage.setItem('md.lastSync', JSON.stringify(Date.now())); } catch (e) { console.warn('sync', e); } finally { syncing = false; } }
const mem = {};
const pad = n => String(n).padStart(2, '0');
const fmt = s => { s = Math.max(0, Math.ceil(s)); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
const hm = s => { const m = Math.round(s / 60); return m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`; };
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd();
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
const dayDiff = s => { const [y, m, d] = s.split('-').map(Number); const t = new Date(); return Math.round((new Date(y, m - 1, d) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5); };
const CIRCLED = ['', '①', '②', '③', '④', '⑤'];
const circ = v => (/^[1-5]$/.test(String(v)) ? CIRCLED[v] : esc(v));
const richQ = t => { const [a, ...b] = String(t || '').split(/\n-{3,}\n/); return rich(a) + (b.length ? `<details class="sol"><summary>정답과 풀이 보기</summary>${rich(b.join('\n'))}</details>` : ''); };
const rich = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');

const I = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
  exam: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="9" cy="9" r="1.5"/><circle cx="15" cy="9" r="1.5" fill="currentColor"/><circle cx="9" cy="15" r="1.5" fill="currentColor"/><circle cx="15" cy="15" r="1.5"/>',
  notes: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
  study: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M10 2h4"/>',
  stats: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M8 17v-5M12.5 17V8M17 17v-3"/>',
  sound: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  print: '<path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  pen: '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/><path d="m14.5 5.5 3 3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  arrow: '<path d="m9 18 6-6-6-6"/>',
  spark: '<path d="M10 3.5 11.8 8.2 16.5 10l-4.7 1.8L10 16.5l-1.8-4.7L3.5 10l4.7-1.8z"/><path d="M18.5 14v5M16 16.5h5"/>',
  cards: '<rect x="3" y="7" width="13" height="14" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v12"/><path d="M7 14h5"/>',
  camera: '<path d="M14.5 4h-5L7.5 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.5z"/><circle cx="12" cy="13" r="3.5"/>',
};
const icon = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

function ask(msg, ok = '확인', cancel = '취소') {
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div class="dlgbox" role="dialog" aria-modal="true"><p></p><div class="dlgact">${cancel ? `<button class="btn" data-a="0">${cancel}</button>` : ''}<button class="btn pri" data-a="1">${ok}</button></div></div>`;
    $('p', d).textContent = msg;
    d.onclick = e => { const b = e.target.closest('[data-a]'); if (b) { d.remove(); res(b.dataset.a === '1'); } };
    d.cancel = () => res(false);
    document.body.append(d); $('[data-a="1"]', d).focus();
  });
}
const closeDlg = () => $$('.dlg').forEach(d => { d.remove(); d.cancel?.(); });
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 3500); }
window.addEventListener('error', e => toast('문제가 생겼어요: ' + (e.message || '알 수 없는 오류')));
window.addEventListener('unhandledrejection', e => toast('문제가 생겼어요: ' + (e.reason?.message || e.reason || '')));

let paperView = null, printUrls = [];
let run = null, tick = null, sTick = null, fTick = null;

// ───────── 라우터와 탭 ─────────
const TABS = [['home', '홈', 'home'], ['setup', '시험', 'exam'], ['notes', '오답노트', 'notes'], ['study', '공부', 'study'], ['ai', '마킹쌤', 'spark'], ['records', '분석', 'stats']];
const views = { drill, plus, report, welcome, ai: aiHub, omrscan, home, setup, exam, score, records, noise, print, notes, study, goals, cards: openCards, exams, account };
function go(v, arg) { render(v, arg); try { if (location.hash.slice(1) !== v) location.hash = v; } catch {} }
function render(v = (location.hash.slice(1) || (store.get('seenWelcome', false) || store.get('records', []).length ? 'home' : 'welcome')), arg) {
  if (!views[v] || (v === 'exam' && !run)) v = 'home';
  if (v !== 'exam' && tick) { clearInterval(tick); tick = null; }
  if (v !== 'study' && sTick) { clearInterval(sTick); sTick = null; }
  if (v !== 'exam' && v !== 'noise' && !(store.get('studyNoise', false) && store.get('studyRun', null))) stopNoise();
  if (v !== 'exam') { document.body.classList.remove('locked', 'haspaper'); paperView?.destroy(); paperView = null; }
  if (v !== 'noise' && fTick) { clearInterval(fTick); fTick = null; }
  if (v !== 'exam' && !(v === 'noise' && focusRun())) keepAwake(false);
  focusCheck();
  closeDlg();
  document.body.dataset.view = v;
  const tab = { noise: 'home', drill: 'home', print: 'home', goals: 'home', exams: 'home', account: 'home', plus: 'home', welcome: 'home', report: 'records', score: 'setup', omrscan: 'ai', cards: 'study' }[v] || v;
  $$('#tabs a').forEach(a => { const on = a.dataset.go === tab; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  views[v](arg);
  try { window.scrollTo(0, 0); } catch {}
}
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (v && views[v] && document.body.dataset.view !== v) render(v); });
document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go); } });
$('#tabs').innerHTML = `<div class="brand"><img src="icons/logo.svg" alt=""><b>마킹데이</b></div>` +
  TABS.map(([v, l, ic]) => `<a href="#${v}" data-go="${v}">${icon(ic)}<span>${l}</span></a>`).join('');

const head = (title, back = 'home', right = '') => `<header class="head"><button class="iconbtn" data-go="${back}" aria-label="뒤로">${icon('back')}</button><h1>${title}</h1><div>${right}</div></header>`;
const pageTitle = (title, sub = '', right = '') => `<header class="ptitle"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${right}</header>`;

// ───────── 데이터 도우미 ─────────
const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
const num = v => (v !== '' && v != null && Number.isFinite(+v) ? +v : 0);
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
// 옛 기록·불러온 백업에 빠진 칸이 있어도 화면이 깨지지 않게 기본값을 채워요
const recs = () => { const R = store.get('records', []); return (Array.isArray(R) ? R : []).filter(isObj).map(r => ({ ...r, date: isDay(r.date) ? r.date : today(), wrong: Array.isArray(r.wrong) ? r.wrong.filter(isObj) : [], used: num(r.used), score: num(r.score), max: num(r.max) || 100, total: Math.min(200, Math.max(0, Math.round(num(r.total)))) })); };
const goalsData = () => {
  const g = store.get('goals', null), d = isObj(g) && isObj(g.dday) ? g.dday : {}, t = isObj(g) && isObj(g.targets) ? g.targets : {};
  return { dday: { label: String(d.label ?? '수능').slice(0, 16), date: isDay(d.date) ? d.date : '' }, targets: Object.fromEntries(Object.entries(t).filter(([, v]) => v !== '' && v != null && Number.isFinite(+v)).map(([k, v]) => [k, +v])) };
};
const studyLog = () => { const l = store.get('study', []); return (Array.isArray(l) ? l : []).filter(x => isObj(x) && isDay(x.date) && Number.isFinite(+x.sec)).map(x => ({ ...x, sec: +x.sec })); };
function wrongItems() {
  const st = store.get('notes', {}), out = [];
  for (const r of recs()) for (const w of r.wrong) {
    const id = `${r.id}:${w.q}`, s = isObj(st[id]) ? st[id] : {};
    const short = w.s ?? (r.subject === '수학' && [16, 17, 18, 19, 20, 21, 22, 29, 30].includes(w.q));
    out.push({ id, rec: r, q: w.q, a: w.a, k: w.k, short, status: s.status || 'open', unit: s.unit || '', memo: s.memo || '', tries: num(s.tries), ai: s.ai || '', sim: s.sim || '', due: isDay(s.due) ? s.due : addDays(r.date, 1) });
  }
  return out;
}
function setNote(id, patch) { const st = store.get('notes', {}); st[id] = { ...(st[id] || {}), ...patch }; store.set('notes', st); }
function runningSec() { const r = store.get('studyRun', null); return !r ? 0 : r.paused ? r.acc : r.acc + (Date.now() - r.start) / 1000; }
function studyToday() { const t = today(); return studyLog().filter(x => x.date === t).reduce((a, x) => a + x.sec, 0) + runningSec(); }
function week() {
  const log = studyLog(), out = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const k = ymd(d); out.push({ k, d, sec: log.filter(x => x.date === k).reduce((a, x) => a + x.sec, 0) + (i === 0 ? runningSec() : 0) }); }
  return out;
}
const todos = () => { const t = store.get('todos', {}); return isObj(t) ? t : {}; };
const todayTodos = () => { const l = todos()[today()]; return Array.isArray(l) ? l.filter(isObj) : []; };
function setTodayTodos(list) { const t = todos(); t[today()] = list; const keys = Object.keys(t).sort(); while (keys.length > 60) delete t[keys.shift()]; store.set('todos', t); }

// ───────── AI (구글 Gemini 무료 등급, 배포 버전의 서버 함수가 키를 가짐) ─────────
const AI_LIMIT = 10, PLUS_AI = 40;
// 마킹데이 플러스: 결제 계정이 연결되면 그 구독 상태를, 아직이면(지금) 7일 무료 체험만 써요. 가격·결제는 출시 때 정해요
function plusState() {
  if (acct.configured) return acct.isPro() ? 'pro' : 'free';
  const t = num(store.get('plusTrial', 0));
  return t && Date.now() < t ? 'trial' : 'free';
}
const isPlus = () => plusState() !== 'free';
const aiCap = () => (isPlus() ? PLUS_AI : AI_LIMIT);
const trialDays = () => Math.max(0, Math.ceil((num(store.get('plusTrial', 0)) - Date.now()) / 864e5));
async function paywall(why) {
  if (await ask(`${why} 마킹데이 플러스에서 쓸 수 있어요. 7일 동안 무료로 써 볼 수 있어요.`, '플러스 보기', '닫기')) go('plus');
}
const uid = () => { let u = store.get('uid', ''); if (!u) { u = Math.random().toString(36).slice(2, 12); store.set('uid', u); } return u; };
function aiLeft() { const u = store.get('aiUse', { d: '', n: 0 }); return u.d === today() ? Math.max(0, aiCap() - u.n) : aiCap(); }
// 같은 질문은 저장해 둔 답을 바로 보여 줘요 (7일, 최근 40개). 하루 횟수도 쓰지 않아요.
const hash = str => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
const aiKey = (kind, payload) => kind + ':' + hash(JSON.stringify(payload)) + ':' + String(payload.image?.length || 0);
// 마킹쌤은 답하기 전에 2.5초쯤 생각하는 모습을 보여 줘요. 실제 답이 더 늦으면 그만큼만 기다려요(더 붙이지 않아요)
const THINK_MS = () => (Number.isFinite(globalThis.MK_THINK_MS) ? globalThis.MK_THINK_MS : 2500);
const MK = (pose, size = 256) => `img/mascot/${pose}-${size}.webp`;
function thinkStart() {
  const t0 = Date.now(), d = document.createElement('div');
  d.className = 'mkthink'; d.setAttribute('role', 'status'); d.setAttribute('aria-live', 'polite');
  d.innerHTML = `<img src="${MK('think', 128)}" alt="" width="52" height="52"><p><b>마킹쌤이 생각 중</b><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></p>`;
  document.body.append(d);
  return async () => { const left = THINK_MS() - (Date.now() - t0); if (left > 0) await new Promise(r => setTimeout(r, left)); d.classList.add('out'); setTimeout(() => d.remove(), 220); };
}
async function askAI(kind, payload, btn) {
  const ck = aiKey(kind, payload), cache = store.get('aiCache', {}), hit = cache[ck];
  if (!(hit && Date.now() - hit.at < 7 * 864e5) && !aiLeft()) { isPlus() ? toast(`오늘 마킹쌤은 ${aiCap()}번까지예요. 내일 다시 쓸 수 있어요`) : paywall(`오늘 무료 마킹쌤 ${AI_LIMIT}번을 다 썼어요. 하루 ${PLUS_AI}번까지는`); return null; }
  const label = btn?.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> 마킹쌤이 생각 중'; }
  const thought = thinkStart();
  if (hit && Date.now() - hit.at < 7 * 864e5) { await thought(); if (btn) { btn.disabled = false; btn.innerHTML = label; } return hit.j; }
  let ok = false;
  try {
    const r = await fetch('api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, payload, uid: uid() }) });
    const j = await r.json().catch(() => null);
    if (!j) throw new Error('off');
    if (!r.ok) throw Object.assign(new Error(j.error || '마킹쌤이 답하지 못했어요'), { http: 1 });
    const u = store.get('aiUse', { d: '', n: 0 }); store.set('aiUse', { d: today(), n: (u.d === today() ? u.n : 0) + (j.cached ? 0 : 1) });
    cache[ck] = { at: Date.now(), j }; const ks = Object.keys(cache).sort((a, b) => cache[a].at - cache[b].at); while (ks.length > 40) delete cache[ks.shift()];
    store.set('aiCache', cache);
    ok = true; await thought();
    return j;
  } catch (e) {
    toast(e.http ? e.message : '마킹쌤은 배포한 웹사이트 버전에서 쓸 수 있어요');
    return null;
  } finally { if (!ok) thought(); if (btn) { btn.disabled = false; btn.innerHTML = label; } }
}
// 문제 사진은 긴 변 1024px 이하 JPEG(품질 0.7)로 줄여 보내요. 서버는 JPG·PNG 1.5MB까지만 받아요
async function shrinkImage(file) {
  const img = await createImageBitmap(file), s = Math.min(1, 1024 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .7).split(',')[1];
}
const IMG = image => (image ? { image, mime: 'image/jpeg' } : {});
const aiBtn = (id, text) => `<button class="btn ai" id="${id}">${icon('spark')}${text}</button>`;

// ───────── 홈 ─────────
function home() {
  const R = recs(), g = goalsData(), last = R[R.length - 1];
  const openL = wrongItems().filter(w => w.status === 'open'), open = openL.length, dueN = openL.filter(w => w.due <= today()).length;
  const dd = g.dday.date ? dayDiff(g.dday.date) : null;
  const wk = week(), wsum = wk.reduce((a, x) => a + x.sec, 0), wmax = Math.max(1, ...wk.map(x => x.sec));
  const latest = {}; R.forEach(r => (latest[r.subject] = r));
  const tg = Object.entries(g.targets).filter(([, v]) => v);
  const td = todayTodos(), tdDone = td.filter(x => x.done).length;
  app.innerHTML = `
  <section class="hello">
    <div class="dday">
      <p class="greet">${(h => h < 6 ? '늦은 밤에도 수고 많아요' : h < 12 ? '좋은 아침이에요' : h < 18 ? '오늘도 한 걸음씩' : '오늘 하루도 수고했어요')(new Date().getHours())}</p>
      ${dd === null ? `<p class="lab">목표일을 정하면 남은 날을 세어 드려요</p><button class="btn ghostw" data-go="goals">${icon('target')} 목표와 D-day 정하기</button>`
      : `<p class="lab">${esc(g.dday.label || '목표일')}까지</p><strong>${dd > 0 ? `D-${dd}` : dd === 0 ? 'D-DAY' : `D+${-dd}`}</strong><p class="lab">${esc(g.dday.date)} · <button class="link light" data-go="goals">바꾸기</button></p>`}
    </div>
    <button class="hero" data-mode="suneung">
      <span class="tag">실전 모드</span>
      <b>실전 모의고사 시작</b>
      <span>실제 시간표 · 수능형 OMR · 시험장 소리</span>
      ${icon('arrow', 'go')}
    </button>
  </section>
  <section class="grid4">
    <button class="tile" data-go="study"><span>오늘 순공</span><b>${hm(studyToday())}</b></button>
    <button class="tile" data-go="study"><span>오늘 할 일</span><b>${td.length ? `${tdDone}<small>/${td.length}</small>` : '-'}</b></button>
    <button class="tile" data-go="notes"><span>오늘 복습</span><b>${dueN}<small>${open ? ` / 남은 ${open}` : '문항'}</small></b></button>
    <button class="tile" data-go="records"><span>최근 점수</span><b>${last ? `${esc(last.score)}<small>/${esc(last.max)}</small>` : '-'}</b></button>
  </section>
  <button class="card nextcard" data-go="exams"><div id="nextex"></div><span class="link">시험 일정 ${icon('arrow')}</span></button>
  <section class="two">
    <div class="card">
      <div class="ch"><h3>이번 주 순공 ${hm(wsum)}</h3><button class="link" data-go="study">기록하기</button></div>
      <div class="bars">${wk.map(x => `<div class="barc"><i style="height:${Math.round((x.sec / wmax) * 100)}%"></i><span>${'일월화수목금토'[x.d.getDay()]}</span></div>`).join('')}</div>
    </div>
    <div class="card">
      <div class="ch"><h3>목표 점수</h3><button class="link" data-go="goals">${tg.length ? '바꾸기' : '정하기'}</button></div>
      ${tg.length ? tg.map(([s, v]) => { const l = latest[s]; const p = l ? Math.min(100, (l.score / v) * 100) : 0;
        return `<div class="goalrow"><span>${esc(s)}</span><div class="meter"><i style="width:${p}%"></i></div><b>${l ? esc(l.score) : '-'}<small>/${esc(v)}</small></b></div>`; }).join('')
      : `<p class="muted">과목별 목표를 정하면 최근 점수와 나란히 보여 드려요.</p>`}
    </div>
  </section>
  <section class="quick">
    <button class="qa" data-mode="naesin">${icon('exam')}<b>내신 시험 연습</b><span>문항 수·시간을 학교에 맞게</span></button>
    <button class="qa" data-go="omrscan">${icon('spark')}<b>시험지로 OMR 만들기 (마킹쌤)</b><span>시험지·정답을 올리면 OMR과 자동 채점</span></button>
    <button class="qa" data-go="drill">${icon('pen')}<b>마킹 연습</b><span>시험지 답을 OMR로 빠르고 정확하게</span></button>
    <button class="qa" data-go="noise">${icon('sound')}<b>시험장 소리</b><span>공부할 때 배경으로</span></button>
    <button class="qa" data-go="print">${icon('print')}<b>인쇄용 OMR</b><span>종이로 풀고 앱으로 채점</span></button>
    <button class="qa" data-go="account">${icon('user')}<b>계정·동기화</b><span>${acct.configured ? (acct.currentUser() ? esc(acct.currentUser().email || '로그인됨') : '로그인하면 기기끼리 기록 공유') : '이 기기에 저장 중'}</span></button>
  </section>
  ${isPlus() ? '' : `<button class="plusbar" data-go="plus"><span><b>마킹데이 플러스</b> 마킹쌤 하루 ${PLUS_AI}번 · 성적 리포트 PDF · 광고 없음</span><em>7일 무료</em></button>`}
  <p class="foot"><a href="#welcome" data-go="welcome">마킹데이 소개</a> · 마킹데이는 연습용 앱이에요. 실제 시험 기관과 관련이 없어요. 기록은 이 기기에만 저장돼요.</p>`;
  $$('[data-mode]').forEach(b => b.onclick = () => { store.set('lastMode', b.dataset.mode); go('setup'); });
  const nx = $('#nextex'); renderNextExam(nx); if (!nx.innerHTML) nx.innerHTML = '<div class="nextex"><span class="muted">다가오는 시험</span><b>모의고사·내신 일정을 넣어 두세요</b></div>';
}
function exams() {
  app.innerHTML = head('시험 일정') + `<div class="card"><p class="muted">모의고사·학력평가·내신 날짜를 넣으면 D-day를 세어 드려요. 날짜는 학교·평가원 공지를 확인해 주세요.</p><div id="excal"></div></div>`;
  renderExamCalendar($('#excal'));
}

// ───────── 목표와 D-day ─────────
function goals() {
  const g = goalsData();
  const subs = [...new Set(['국어', '수학', '영어', '한국사', ...recs().map(r => r.subject)])];
  app.innerHTML = head('목표와 D-day') + `
  <form class="card form" id="gf">
    <h3>D-day</h3>
    <div class="row"><label>이름 <input name="label" value="${esc(g.dday.label)}" maxlength="16" placeholder="수능"></label>
    <label>날짜 <input name="date" type="date" value="${esc(g.dday.date)}"></label></div>
    <p class="muted">시험 날짜는 공식 발표를 확인해서 넣어 주세요.</p>
    <h3>과목별 목표 점수</h3>
    <div class="tgrid">${subs.map(s => `<label>${esc(s)} <input name="t:${esc(s)}" type="number" min="0" max="100" inputmode="numeric" value="${esc(g.targets[s])}" placeholder="-"></label>`).join('')}</div>
    <button class="btn pri big" type="submit">저장</button>
  </form>`;
  $('#gf').onsubmit = e => {
    e.preventDefault(); const fd = new FormData(e.target), t = {};
    for (const [k, v] of fd) if (k.startsWith('t:') && v !== '') t[k.slice(2)] = +v;
    store.set('goals', { dday: { label: fd.get('label') || '목표일', date: fd.get('date') || '' }, targets: t });
    toast('저장했어요'); go('home');
  };
}

// ───────── 시험 설정 ─────────
function setup() {
  const mode = store.get('lastMode', 'suneung');
  let cfg = store.get('cfg', { sys: 'y28', nstep: '', scope: 'day', subject: 'kor', korC: 0, mathC: 1, tam: ['생활과 윤리', '사회·문화'], omr: 'digital', noise: 'normal', prep: 0, clock: 'remain', coach: 'off', events: 'off', voice: 'on', nq: 25, nmin: 50, nsub: '수학' });
  setSys(cfg.sys);
  const tamOpts = Object.entries(TAMGU).map(([g, l]) => `<optgroup label="${g}">${l.map(x => `<option>${x}</option>`).join('')}</optgroup>`).join('');
  app.innerHTML = pageTitle('시험 보기', '실제 시험장처럼 시간과 소리까지 맞춰 연습해요') + `
  <div class="seg" role="tablist"><button data-m="suneung" class="${mode === 'suneung' ? 'on' : ''}">수능 실전</button><button data-m="naesin" class="${mode === 'naesin' ? 'on' : ''}">내신</button></div>
  <button class="card scanentry" data-go="omrscan">${icon('spark')}<span><b>시험지로 OMR 만들기 (마킹쌤)</b><small>내 시험지와 정답을 올리면 마킹쌤이 읽어 OMR·자동 채점을 만들어요</small></span>${icon('arrow')}</button>
  <form class="card form" id="f">
    <p class="fsec">시험 범위<small>어떤 시험을 볼지 골라요</small></p>
    ${mode === 'suneung' ? `
    <label>수능 체제 <select name="sys">${Object.entries(SYSTEMS).map(([k, s]) => `<option value="${k}">${s.label}</option>`).join('')}</select></label>
    <label>범위 <select name="scope"><option value="day">하루 전체 · 국어부터 탐구까지</option><option value="one">한 교시만</option></select></label>
    <label class="one">과목 <select name="subject">${Object.entries(SUBJ()).map(([k, s]) => `<option value="${k}">${s.period}교시 ${s.name} · ${s.min}분</option>`).join('')}</select></label>
    ${SUBJ().kor.choices ? `<div class="row"><label>국어 선택 <select name="korC">${SUBJ().kor.choices.map((c, i) => `<option value="${i}">${c}</option>`).join('')}</select></label>
    <label>수학 선택 <select name="mathC">${SUBJ().math.choices.map((c, i) => `<option value="${i}">${c}</option>`).join('')}</select></label></div>
    <div class="row"><label>탐구 제1선택 <select name="tam0">${tamOpts}</select></label><label>탐구 제2선택 <select name="tam1">${tamOpts}</select></label></div>` : `<p class="note">국어·수학 선택과목 없이 모두 공통, 탐구는 통합사회·통합과학 둘 다 봐요. 교시 시각과 문항별 배점 위치는 공식 발표 전이라 어림값이에요.</p>`}
    ` : `
    <label>과목 이름 <input name="nsub" maxlength="20"></label>
    <div class="row"><label>객관식 문항 수 <input name="nq" type="number" min="5" max="40" inputmode="numeric"></label>
    <label>시험 시간(분) <input name="nmin" type="number" min="10" max="150" inputmode="numeric"></label></div>`}
    <p class="fsec">시험장 환경<small>답안지·소리·시계를 실제와 비슷하게</small></p>
    <label>답안지 <select name="omr"><option value="digital">디지털 OMR에 마킹</option><option value="transfer">시험지에 풀고 마지막에 OMR로 옮겨 적기</option><option value="paper">종이에 풀기 · 끝나고 답 입력</option></select></label>
    <div class="row"><label>시험장 소리 <select name="noise"><option value="off">끄기</option>${Object.entries(NOISE_PRESETS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join('')}</select></label>
    <label>소리 세기 <select name="nstep"><option value="">프리셋대로</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}">${n}단계</option>`).join('')}</select></label></div>
    <div class="row"><label>예비령 <select name="prep"><option value="0">바로 시작</option><option value="60">1분 뒤 본령</option><option value="300">5분 뒤 본령 · 실제와 같게</option></select></label>
    <label>시계 <select name="clock"><option value="remain">남은 시간 · 디지털</option><option value="analog">시험장 시계 · 아날로그</option></select></label></div>
    <p class="fsec">연습 도우미<small>필요한 것만 켜 두세요</small></p>
    <div class="row"><label>검토 시간 코치 <select name="coach"><option value="off">끄기 · 실전처럼</option>${[5, 10, 15].map(n => `<option value="${n}">검토 ${n}분 남기기</option>`).join('')}</select></label>
    <label>돌발 상황 <select name="events"><option value="off">끄기</option><option value="on">켜기 · 감독관 확인, 옆자리 소음</option></select></label></div>
    <label>안내방송 음성 <select name="voice"><option value="on">켜기 · AI 합성 음성으로 예비령·준비령·종료 안내를 읽어 줘요 (실제 방송 아님)</option><option value="off">끄기 · 화면 글로만</option></select></label>
    ${mode === 'suneung' ? `<label class="day">시작 시각 <select name="real"><option value="0">시험 시작을 누르면 바로</option><option value="1">실제 시간표대로 · 1교시 08:40 시작</option></select></label>` : ''}
    <div class="cpbox"><div class="row">${mode === 'suneung' ? `<label>구간 목표 과목 <select name="cpk">${Object.entries(SUBJ()).map(([k, s]) => `<option value="${k}">${s.name}</option>`).join('')}</select></label>` : ''}
    <label>구간 목표 (선택) <input name="cpt" maxlength="80" placeholder="15번 30분, 30번 60분"></label></div><small class="muted">정한 시각까지 그 번호를 못 풀었으면 시험 중에 알려 줘요</small></div>
    ${mode === 'suneung' ? `<p class="note enote">영어 1~17번은 듣기 평가예요. 시작 후 25분 동안 시험장 소리를 끄고 "듣기 평가 중"을 띄워요. 듣기 음원은 따로 틀어 주세요.</p>` : ''}
    <div class="fstart"><button class="btn pri big" type="submit">시험 시작</button></div>
  </form>`;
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
  f.elements.scope?.addEventListener('change', sync); sync();
  // 구간 목표는 과목마다 따로 저장해요 (store 'cp' = { kor: '15번 30분, …' })
  const cpKey = () => f.elements.cpk?.value || 'naesin';
  let ck = cpKey(); f.elements.cpt.value = store.get('cp', {})[ck] || '';
  const saveCp = () => { const t = f.elements.cpt.value.trim(), all = store.get('cp', {}); if (t) all[ck] = t; else delete all[ck]; store.set('cp', all); };
  f.elements.cpk?.addEventListener('change', () => { saveCp(); ck = cpKey(); f.elements.cpt.value = store.get('cp', {})[ck] || ''; });
  f.elements.subject?.addEventListener('change', () => { sync(); if (f.elements.cpk.value !== f.elements.subject.value) { f.elements.cpk.value = f.elements.subject.value; f.elements.cpk.dispatchEvent(new Event('change')); } });
  f.onsubmit = e => {
    e.preventDefault(); saveCp();
    if (f.elements.cpt.value.trim() && !parseCP(f.elements.cpt.value, { q: 999, min: 9999 }).length) toast('구간 목표를 읽지 못했어요 · 예: 15번 30분, 30번 60분');
    const d = Object.fromEntries(new FormData(f));
    const c = { ...cfg, ...d, tam: d.tam0 ? [d.tam0, d.tam1] : cfg.tam };
    store.set('cfg', c); startRun(mode, c);
  };
}
// ───────── 시험지로 OMR 만들기 (AI) ─────────
// 저장 형식 store 'customExams' = [{ id, name, min, q, short:[번호], nch:{번호:4}, pts:{번호:점}, key:{번호:'답'}, at }]
const customExams = () => { const l = store.get('customExams', []); return Array.isArray(l) ? l.filter(x => isObj(x) && x.id && +x.q > 0) : []; };
function customSpec(ce) {
  const pts = ce.pts || {}, max = Math.round(Object.values(pts).reduce((a, b) => a + (+b || 0), 0) * 10) / 10;
  return { name: ce.name || '내 시험지', q: +ce.q, min: Math.min(300, Math.max(5, +ce.min || 50)), max: max || 100, naesin: true, custom: true,
           short: (ce.short || []).map(Number), nch: { ...(ce.nch || {}) }, defaultPts: n => +pts[n] || 0 };
}
const SCAN_MAX = 3_500_000, SCAN_BIG = '파일이 너무 커요. 페이지나 사진 수를 줄여서 다시 올려 주세요';
// 시험지 사진은 긴 변 1600px 이하 JPEG(품질 0.75)로 줄여요. 서버(Vercel) 요청 한도가 약 4.5MB예요
async function shrinkScan(file) {
  const img = await createImageBitmap(file), s = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .75).split(',')[1];
}
const fileB64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(f); });
// 파일은 이 기기에서만 줄이고, 이번 AI 요청에만 실어 보내요. 앱에도 서버에도 저장하지 않아요
async function packScan(files) {
  const imgs = files.filter(f => /^image\//.test(f.type)), pdfs = files.filter(f => f.type === 'application/pdf');
  if (imgs.length + pdfs.length < files.length) throw new Error('JPG·PNG 사진이나 PDF만 올릴 수 있어요');
  if (imgs.length > 6 || pdfs.length > 1 || pdfs.some(f => f.size >= 3 * 1024 * 1024)) throw new Error(SCAN_BIG);
  const out = [];
  for (const f of pdfs) out.push({ mime: 'application/pdf', data: await fileB64(f) });
  for (const f of imgs) out.push({ mime: 'image/jpeg', data: await shrinkScan(f) });
  if (out.reduce((a, x) => a + x.data.length, 0) > SCAN_MAX) throw new Error(SCAN_BIG);
  return out;
}
let scanDraft = null; // 확인 전 검토 중인 결과 (메모리에만)
function omrscan() {
  const list = customExams();
  app.innerHTML = head('시험지로 OMR 만들기 (마킹쌤)', 'setup') + `
  <div class="card form scanup" id="scanup">
    <p class="muted">내 시험지와 정답을 올리면 마킹쌤이 번호·유형·배점·정답을 읽어 OMR을 만들어요. 저장 전에 꼭 확인해 주세요.</p>
    <label>시험지 <small class="muted">PDF 1개(3MB 미만) 또는 사진 6장까지</small><input type="file" id="scanq" accept="image/*,application/pdf" multiple></label>
    <label>정답지 (선택) <small class="muted">사진이나 PDF</small><input type="file" id="scank" accept="image/*,application/pdf" multiple></label>
    <label>정답 직접 입력 (선택) <textarea id="scant" rows="2" maxlength="3000" placeholder="1번 3, 2번 5, … 또는 35124…"></textarea></label>
    <p class="scanpriv">${icon('spark')}파일은 서버에 저장하지 않아요. 마킹쌤으로 읽을 때만 보내고, 시험지는 화면에서 풀고 인쇄할 수 있게 이 기기에만 보관해요.</p>
    <div class="row scanbtns"><button class="btn ai pri" id="scango">${icon('spark')}마킹쌤으로 읽기</button><span class="scanor">또는</span><label class="scanman">문항 수 <input id="scann" type="number" min="1" max="100" value="20" inputmode="numeric"></label><button class="btn" id="scanman">마킹쌤 없이 직접 만들기</button></div>
  </div>
  <div id="scanrev"></div>
  ${list.length ? `<div class="card"><h3>내가 만든 OMR</h3><div class="celist">${list.map(x => `<div class="cerow"><span><b>${esc(x.name)}</b><small class="muted">${+x.q}문항 · ${+x.min}분 · ${customSpec(x).max}점${x.paper ? ` · 시험지 ${+x.paper.pages}쪽` : ''}</small></span><button class="btn pri sm" data-cstart="${esc(x.id)}">시작</button><button class="btn sm" data-cdel="${esc(x.id)}">삭제</button>
    <div class="cetools"><label class="link">${icon('exam')}${x.paper ? '시험지 바꾸기' : '시험지 PDF 연결'}<input type="file" data-cpaper="${esc(x.id)}" accept="application/pdf,image/*" multiple hidden></label>${x.paper ? `<button type="button" class="link" data-cpr="paper" data-id="${esc(x.id)}">${icon('print')}시험지 인쇄</button>` : ''}<button type="button" class="link" data-cpr="omr" data-id="${esc(x.id)}">${icon('print')}OMR 인쇄</button>${x.paper ? `<button type="button" class="link" data-cpr="both" data-id="${esc(x.id)}">${icon('print')}시험지+OMR</button>` : ''}</div></div>`).join('')}</div></div>` : ''}
  <div id="printsheet"></div>`;
  if (scanDraft) drawReview();
  $('#scango').onclick = async e => {
    const qfiles = [...$('#scanq').files], files = [...qfiles, ...$('#scank').files], keyText = $('#scant').value.trim();
    if (!$('#scanq').files.length) return toast('시험지 파일을 골라 주세요');
    let parts; try { parts = await packScan(files); } catch (err) { return toast(err.message || SCAN_BIG); }
    const j = await askAI('omrscan', { files: parts, keyText, keyFiles: $('#scank').files.length > 0 }, e.currentTarget);
    parts = null; $('#scanq').value = ''; $('#scank').value = '';
    if (!j || !Array.isArray(j.questions)) return;
    scanDraft = { name: j.subject || '내 시험지', min: j.minutes || 50, rows: j.questions.map(x => ({ ...x, points: x.points ?? '' })), paperFiles: qfiles };
    drawReview();
  };
  $('#scanman').onclick = () => {
    const n = Math.min(100, Math.max(1, Math.round(+$('#scann').value) || 20)), qfiles = [...$('#scanq').files];
    scanDraft = { name: (qfiles[0]?.name || '').replace(/\.[^.]+$/, '').slice(0, 20) || '내 시험지', min: 50, rows: [...Array(n)].map((_, i) => ({ n: i + 1, type: 'mc', choices: 5, points: '', answer: '', unsure: false })), paperFiles: qfiles };
    $('#scanq').value = ''; drawReview(); try { $('#scanrev').scrollIntoView?.({ block: 'start' }); } catch {}
  };
  const cl = $('.celist'); if (cl) cl.onclick = async e => {
    const st = e.target.closest('[data-cstart]'), dl = e.target.closest('[data-cdel]');
    if (st) { const ce = customExams().find(x => x.id === st.dataset.cstart); if (!ce) return; const cfg = store.get('cfg', {}); store.set('lastMode', 'naesin'); startRun('naesin', { sys: 'y28', omr: 'digital', noise: 'normal', prep: 0, clock: 'remain', coach: 'off', events: 'off', voice: 'on', ...cfg, ce }); }
    if (dl && await ask('이 OMR을 지울까요? 이 기기에 보관한 시험지도 함께 지워져요. 지난 시험 기록은 남아요', '삭제')) { store.set('customExams', customExams().filter(x => x.id !== dl.dataset.cdel)); try { localStorage.removeItem('md.key.custom.' + dl.dataset.cdel); } catch {} delPaper(dl.dataset.cdel).catch(() => {}); omrscan(); }
    const pr = e.target.closest('[data-cpr]'); if (pr) { const ce = customExams().find(x => x.id === pr.dataset.id); if (ce) printSheets(ce, { paper: pr.dataset.cpr !== 'omr', omr: pr.dataset.cpr !== 'paper' }); }
  };
  if (cl) cl.onchange = async e => {
    const inp = e.target.closest('[data-cpaper]'); if (!inp || !inp.files.length) return;
    const id = inp.dataset.cpaper, files = [...inp.files]; inp.value = '';
    const ok = await attachPaper(id, files); if (ok) { toast('시험지를 연결했어요 · 시작하면 화면에서 풀 수 있어요'); omrscan(); }
  };
}
function drawReview() {
  const d = scanDraft, el = $('#scanrev'); if (!el) return;
  const unsure = d.rows.filter(r => r.unsure).length;
  el.innerHTML = `<div class="card form scanrev">
    <h3>마킹쌤이 읽은 결과 확인</h3>
    <p class="muted">${unsure ? `<b class="unsuretx">노란 줄 ${unsure}개</b>는 마킹쌤이 확실히 읽지 못했어요. ` : ''}틀린 칸은 고치고, 빠진 문항은 추가해 주세요. 배점을 비우면 적힌 배점의 평균(하나도 없으면 100점을 똑같이 나눈 값)으로 채워요.</p>
    <div class="row"><label>시험 이름 <input id="scname" maxlength="20" value="${esc(d.name)}"></label><label>시험 시간(분) <input id="scmin" type="number" min="5" max="300" inputmode="numeric" value="${esc(d.min)}"></label></div>
    <div class="sctbl" id="sctbl"><div class="sch"><span>번호</span><span>유형</span><span>선지</span><span>배점</span><span>정답</span><span></span></div>
    ${d.rows.map((r, i) => `<div class="scr${r.unsure ? ' unsure' : ''}" data-i="${i}">
      <input data-f="n" value="${esc(r.n)}" inputmode="numeric" aria-label="번호">
      <select data-f="type" aria-label="유형"><option value="mc"${r.type === 'mc' ? ' selected' : ''}>객관식</option><option value="short"${r.type === 'short' ? ' selected' : ''}>단답형</option></select>
      <select data-f="choices" aria-label="선지 수"${r.type === 'short' ? ' disabled' : ''}><option value="5"${r.choices !== 4 ? ' selected' : ''}>5지</option><option value="4"${r.choices === 4 ? ' selected' : ''}>4지</option></select>
      <input data-f="points" value="${esc(r.points)}" inputmode="decimal" placeholder="자동" aria-label="배점">
      <input data-f="answer" value="${esc(r.answer)}" inputmode="numeric" aria-label="정답">
      <button type="button" class="iconbtn scdel" data-rm="${i}" aria-label="${esc(r.n)}번 행 삭제">×</button></div>`).join('')}</div>
    <div class="row"><button class="btn" id="scadd">문항 추가</button><button class="btn" id="sccancel">다시 올리기</button><button class="btn pri" id="scok">확인</button></div>
  </div>`;
  const keep = () => { d.name = $('#scname').value; d.min = $('#scmin').value; };
  $('#sctbl').oninput = $('#sctbl').onchange = e => {
    const t = e.target, row = t.closest('.scr'); if (!row || !t.dataset.f) return;
    const r = d.rows[+row.dataset.i], f = t.dataset.f;
    r[f] = f === 'choices' ? +t.value : f === 'type' ? t.value : t.value.trim(); r.unsure = false; row.classList.remove('unsure');
    if (f === 'type') { r.choices = r.type === 'mc' ? r.choices || 5 : null; $('[data-f="choices"]', row).disabled = r.type === 'short'; }
  };
  $('#sctbl').onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { keep(); d.rows.splice(+b.dataset.rm, 1); drawReview(); } };
  $('#scadd').onclick = () => { keep(); const n = Math.max(0, ...d.rows.map(r => +r.n || 0)) + 1; if (n > 100) return toast('100문항까지 만들 수 있어요'); d.rows.push({ n, type: 'mc', choices: 5, points: '', answer: '', unsure: false }); drawReview(); };
  $('#sccancel').onclick = () => { scanDraft = null; el.innerHTML = ''; };
  $('#scok').onclick = async () => {
    keep();
    const rows = d.rows.map(r => ({ ...r, n: Math.round(+r.n) })).sort((a, b) => a.n - b.n);
    if (!rows.length) return toast('문항이 하나도 없어요');
    if (rows.some(r => !Number.isFinite(r.n) || r.n < 1 || r.n > 100)) return toast('번호는 1~100 사이로 적어 주세요');
    const dup = rows.filter((r, i) => i && r.n === rows[i - 1].n).map(r => r.n);
    if (dup.length) return toast(`같은 번호가 두 번 있어요: ${dup.join(', ')}`);
    const q = rows[rows.length - 1].n, miss = []; for (let n = 1; n <= q; n++) if (!rows.some(r => r.n === n)) miss.push(n);
    if (miss.length) return toast(`빠진 번호가 있어요: ${miss.slice(0, 8).join(', ')} · 문항을 추가하거나 번호를 고쳐 주세요`);
    const badA = rows.filter(r => r.answer !== '' && (r.type === 'mc' ? !new RegExp(`^[1-${r.choices === 4 ? 4 : 5}]$`).test(normAns(r.answer)) : !/^\d{1,3}$/.test(r.answer))).map(r => r.n);
    if (badA.length) return toast(`정답을 확인해 주세요: ${badA.join(', ')}번 · 객관식은 선지 번호, 단답형은 0~999`);
    const badP = rows.filter(r => r.points !== '' && !(+r.points >= 0 && +r.points <= 10)).map(r => r.n);
    if (badP.length) return toast(`배점은 0~10점으로 적어 주세요: ${badP.join(', ')}번`);
    const noKey = rows.filter(r => r.answer === '').map(r => r.n);
    if (noKey.length && !(await ask(`정답이 빈 문항이 있어요(${noKey.slice(0, 8).join(', ')}번). 빈 문항은 채점할 때 틀린 것으로 쳐요. 그대로 저장할까요?`, '그대로 저장'))) return;
    const min = Math.min(300, Math.max(5, Math.round(+d.min) || 50));
    // 빈 배점: 적힌 배점이 있으면 그 평균, 하나도 없으면 100점을 똑같이 나눠요
    const known = rows.filter(r => r.points !== '');
    const share = known.length ? Math.round((known.reduce((a, r) => a + +r.points, 0) / known.length) * 10) / 10 : Math.floor(1000 / rows.length) / 10;
    const ce = { id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: (d.name || '').trim() || '내 시험지', min, q, short: [], nch: {}, pts: {}, key: {}, at: Date.now() };
    for (const r of rows) {
      if (r.type === 'short') ce.short.push(r.n); else if (r.choices === 4) ce.nch[r.n] = 4;
      ce.pts[r.n] = r.points !== '' ? Math.round(+r.points * 10) / 10 : share;
      ce.key[r.n] = r.answer === '' ? '' : r.type === 'mc' ? normAns(r.answer) : String(+r.answer);
    }
    const list = [...customExams(), ce].slice(-30);
    store.set('customExams', list);
    const pf = d.paperFiles; scanDraft = null;
    const withPaper = pf?.length ? await attachPaper(ce.id, pf) : false;
    prunePapers(list.map(x => x.id)).catch(() => {});
    toast(`"${ce.name}" OMR을 저장했어요${withPaper ? ' · 시험지도 화면에서 풀 수 있어요' : ''} · 시작을 누르면 바로 시험을 봐요`); omrscan();
  };
}
function makeSession(key, c) {
  const spec = SUBJ()[key];
  let choice = key === 'kor' ? spec.choices?.[c.korC] : key === 'math' ? spec.choices?.[c.mathC] : spec.tamgu ? c.tam[key === 'tam1' ? 0 : 1] : null;
  if (choice === undefined) choice = null;
  return { key, spec, choice, title: spec.tamgu ? choice : spec.name, marks: {}, edits: 0 };
}
function startRun(mode, c) {
  setSys(c.sys); let queue;
  if (mode === 'naesin' && c.ce) { const spec = customSpec(c.ce); queue = [{ key: 'custom', cid: c.ce.id, ce: c.ce, spec, choice: null, title: spec.name, marks: {}, edits: 0 }]; }
  else if (mode === 'naesin') { const spec = naesinSpec({ q: c.nq, min: c.nmin, subject: c.nsub }); queue = [{ key: 'naesin', spec, choice: null, title: spec.name, marks: {}, edits: 0 }]; }
  else if (c.scope === 'one') queue = [makeSession(c.subject, c)];
  else queue = DAY().map(s => (s.brk ? { brk: s.brk, min: s.min } : makeSession(s.key, c)));
  run = { mode, cfg: c, queue, i: 0, done: [] };
  if (mode === 'suneung' && c.scope !== 'one' && c.real === '1') {
    const at = k => clockAt(DAY().find(s => s.key === k)?.start || REAL[k]), first = queue.find(x => !x.brk);
    if (at(first.key) <= Date.now()) toast(`오늘 1교시 시작(${hhmm(at(first.key))})이 지나서 실제 시간표 대신 바로 시작해요`);
    else { queue.forEach(x => { if (!x.brk) x.at = at(x.key); }); run.real = true; }
  }
  if (c.noise !== 'off') { const lv = { ...NOISE_PRESETS[c.noise] }; delete lv.name; if (+c.nstep) lv.step = +c.nstep; run.noise = lv; }
  bell('ready');
  go('exam');
}

// ───────── 시험 진행 ─────────
let startNow = () => {};
// 실제 수능 시간표 (data.js에 시각이 없는 과목만 여기 값을 써요)
const REAL = { kor: '08:40', math: '10:30', eng: '13:10', hist: '14:50', tam1: '15:35', tam2: '16:07', lang2: '17:05' };
const LISTEN = 25 * 60; // 영어 듣기 평가 (1~17번) 어림 시간
const clockAt = hm2 => { const [h, m] = String(hm2).split(':').map(Number), d = new Date(Date.now()); d.setHours(h, m, 0, 0); return d.getTime(); };
const hhmm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// "15번 30분, 30번까지 60분" 또는 "15:30,30:60" → [{ q: 15, min: 30 }, …]
function parseCP(t, spec) {
  const out = [];
  for (const m of String(t || '').matchAll(/(\d+)\s*(?:번(?:까지)?|:)\s*(\d+)/g)) { const q = +m[1], min = +m[2]; if (q >= 1 && q <= spec.q && min >= 1 && min < spec.min) out.push({ q, min }); }
  return out.sort((a, b) => a.min - b.min);
}
// 지금까지 답을 고른 가장 뒤 문항 번호 (OMR과 시험지 띠 모두)
const reached = sess => Math.max(0, ...Object.entries(sess.marks).filter(([k, v]) => /^\d/.test(k) && v.length).map(([k]) => parseInt(k)),
  ...Object.entries(sess.strip || {}).filter(([, v]) => v !== '' && v != null).map(([k]) => +k));
const flagBtn = (q, sess) => { const on = !!sess.flag?.[q]; return `<button type="button" class="fl ${on ? 'on' : ''}" data-f="${q}" aria-pressed="${on}" aria-label="${q}번 헷갈림 체크">${on ? '★' : '☆'}</button>`; };
function toggleFlag(sess, q) {
  sess.flag ||= {}; const on = !sess.flag[q];
  if (on) sess.flag[q] = true; else delete sess.flag[q];
  $$(`.fl[data-f="${q}"]`).forEach(b => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.textContent = on ? '★' : '☆'; });
}
// 옮겨 적기 모드의 시험지 답 띠 (채점에는 안 써요)
function stripHTML(sess) {
  const short = sess.spec.short || [], s = sess.strip || {};
  return `<div class="strip card" id="strip"><p class="sth"><b>시험지</b> 푼 답을 여기에 표시해요 · 채점은 OMR에 옮겨 적은 답으로만 해요</p><div class="srows">${[...Array(sess.spec.q)].map((_, k) => { const q = k + 1;
    return `<div class="sr" data-r="${q}">${flagBtn(q, sess)}<span class="n">${q}</span>${short.includes(q) ? `<input class="si" data-q="${q}" value="${esc(s[q] || '')}" inputmode="numeric" maxlength="3" aria-label="${q}번 시험지 답">`
      : (sess.spec.nch?.[q] === 4 ? [1, 2, 3, 4] : [1, 2, 3, 4, 5]).map(v => `<button type="button" class="sb ${+s[q] === v ? 'on' : ''}" data-q="${q}" data-v="${v}" aria-label="${q}번 문항 ${CIRCLED[v]}번">${CIRCLED[v]}</button>`).join('')}</div>`; }).join('')}</div></div>`;
}
function bindStrip(el, sess) {
  const set = (q, v) => {
    sess.strip ||= {}; if (v === '' || v == null) delete sess.strip[q]; else sess.strip[q] = v;
    if (sess.t0) { const t = Math.max(0, Math.round((Date.now() - sess.t0) / 1000)); (sess.tm || (sess.tm = {}))[q] = t; if (v !== '' && v != null) (sess.tf || (sess.tf = {}))[q] ??= Math.max(0, t - (sess.away?.sec || 0)); }
    const h = $(`#h${q}`); if (h) h.innerHTML = circ(v ?? '');
  };
  el.onclick = e => {
    const f = e.target.closest('.fl'); if (f) return toggleFlag(sess, f.dataset.f);
    const b = e.target.closest('.sb'); if (!b) return;
    if (document.body.classList.contains('locked')) { startNow(); toast('본령 전이라 바로 시작했어요'); }
    const q = b.dataset.q, v = +b.dataset.v, on = +sess.strip?.[q] === v;
    $$(`.sb[data-q="${q}"]`, el).forEach(x => x.classList.toggle('on', !on && x === b));
    set(q, on ? '' : v);
  };
  el.oninput = e => { const t = e.target; if (t.matches('.si')) set(t.dataset.q, t.value.trim()); };
}
function exam() {
  const sess = run.queue[run.i];
  if (!sess) { stopNoise(); return go('score'); }
  if (sess.brk) return breakView(sess);
  const spec = sess.spec, prep = +run.cfg.prep || 0, total = spec.min * 60, digital = run.cfg.omr !== 'paper';
  const fresh = sess.t0 == null; // 나갔다 돌아와도 시계를 다시 시작하지 않아요
  sess.t0 ??= sess.at ?? Date.now() + prep * 1000;
  sess.tr ??= run.cfg.omr === 'transfer';
  sess.cps ??= parseCP(store.get('cp', {})[sess.key], spec);
  const tr = sess.tr, eng = run.mode === 'suneung' && sess.key === 'eng', paperOn = !!sess.ce?.paper;
  sess.laps ??= []; sess.away ??= { n: 0, sec: 0 }; sess.events ??= 0;
  // 돌발 상황: 시험 10~85% 구간에 2~4번 무작위로 (경과 초)
  sess.evAt ??= run.cfg.events === 'on' ? [...Array(2 + Math.floor(Math.random() * 3))].map(() => Math.round(total * (.1 + Math.random() * .75))).sort((a, b) => a - b) : [];
  const reserve = run.cfg.coach && run.cfg.coach !== 'off' && digital ? +run.cfg.coach || 0 : 0;
  sess.reserve = reserve || null;
  // 시험장 시계: 실제 시간표면 지금 시각, 아니면 그 교시의 수능 시작 시각 + 경과 시간 (내신은 지금 시각)
  const analog = run.cfg.clock === 'analog';
  const st = run.mode === 'suneung' && !sess.at ? (DAY().find(x => x.key === sess.key)?.start || REAL[sess.key]) : null;
  const daySec = el => { if (st) { const [h, m] = st.split(':').map(Number); return h * 3600 + m * 60 + el; } const d = new Date(Date.now()); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000; };
  const hm3 = x => `${pad(Math.floor(x / 3600) % 24)}:${pad(Math.floor(x / 60) % 60)}`;
  app.innerHTML = `
  <div class="examtop">
    <div class="et-sub"><small>${run.mode === 'suneung' ? `${spec.period}교시` : '내신'}${sess.choice && !spec.tamgu ? ` · ${esc(sess.choice)}` : ''}</small><b>${esc(sess.title)}</b>${eng ? `<span class="lchip" id="lchip" hidden>듣기 평가 중 · 1~17번</span>` : ''}</div>
    <div class="clock${analog ? ' analog' : ''}">${analog ? anaClock() : ''}<span id="phase">남은 시간</span><strong id="remain">${fmt(total)}</strong><small id="now"></small><small id="pace" class="pace" hidden></small></div>
    <div class="examctl"><button class="btn darkbtn" id="lap" title="문제 묶음을 끝낼 때마다 눌러 구간 시간을 기록해요 (L 키)">랩${sess.laps.length ? ` ${sess.laps.length}` : ''}</button><button class="btn darkbtn keysbtn" id="keys" aria-label="단축키 보기 (? 키)" title="단축키 (? 키)">단축키</button><button class="iconbtn dark" id="mute" aria-label="소리 켜고 끄기">${icon('sound')}</button><button class="btn darkbtn" id="stop">종료</button></div>
    <div class="prog"><i id="pbar"></i></div>
  </div>
  <div id="banner" class="banner" hidden></div>
  <div id="lockmsg" class="lockmsg" hidden><span>${sess.at ? `실제 시간표대로 ${hhmm(sess.at)}에 시작해요. 지금 시작을 누르면 바로 시작해요.` : '예비령 중이에요. 답안지를 누르거나 지금 시작을 누르면 바로 시작해요.'}</span><button class="btn" id="nowstart">지금 시작</button></div>
  ${spec.note ? `<p class="note">${spec.note}${eng ? ' · 듣기 음원은 따로 틀어 주세요' : ''}</p>` : ''}
  ${paperOn ? `<div class="pvtoggle" role="group" aria-label="보기"><button type="button" data-pane="paper">시험지</button><button type="button" data-pane="ans">답안지</button></div>
  <section class="expaper" aria-label="시험지"><p class="pvlock">본령이 울리면 시험지가 열려요</p><div class="paperv" id="pv"><p class="muted pvload">시험지를 여는 중…</p></div></section>` : ''}
  ${tr ? stripHTML(sess) + `<div id="omrlock" class="omrlock card"${sess.tx ? ' hidden' : ''}><p>OMR 답안지는 마지막에 옮겨 적어요. 위 시험지에 답을 고르고, 다 풀면 옮겨 적기를 시작하세요. 종료 10분 전이 되면 저절로 열려요.</p><button class="btn pri" id="tstart">OMR 옮겨 적기 시작</button></div>` : ''}
  ${digital ? `<div id="omr"${tr && !sess.tx ? ' hidden' : ''}></div>` : `<div class="paper card"><p>종이 시험지와 답안지(또는 인쇄용 OMR)에 풀어 주세요.<br>시간이 끝나면 답을 입력해 채점해요.</p></div>`}
  <div class="submitrow"><button class="btn pri big" id="submit">${digital ? '답안지 제출' : '시험 끝내기'}</button></div>`;
  if (digital && (!tr || sess.tx)) renderOMR($('#omr'), sess, run.mode);
  paperView?.destroy(); paperView = null; document.body.classList.toggle('haspaper', paperOn);
  if (paperOn) {
    const setPane = v => { sess.pane = v; app.dataset.pane = v; $$('.pvtoggle [data-pane]').forEach(b => { b.classList.toggle('on', b.dataset.pane === v); b.setAttribute('aria-pressed', b.dataset.pane === v); }); };
    setPane(sess.pane || 'paper');
    $('.pvtoggle').onclick = e => { const b = e.target.closest('[data-pane]'); if (b) setPane(b.dataset.pane); };
    const pv = $('#pv');
    loadPaper(sess.ce.id).then(rec => {
      if (!pv.isConnected) return;
      if (!rec) { pv.innerHTML = `<p class="muted pvload">${NOPAPER}</p>`; return; }
      return mountPaper(pv, rec, sess.ink ||= {}).then(v => { if (pv.isConnected) paperView = v; else v.destroy(); });
    }).catch(() => { if (pv.isConnected) pv.innerHTML = '<p class="muted pvload">시험지를 열지 못했어요. 인터넷에 연결된 상태에서 다시 열어 주세요. 답안지는 그대로 쓸 수 있어요</p>'; });
  } else delete app.dataset.pane;
  if (tr) { bindStrip($('#strip'), sess); if (!sess.tx) { curSess = sess; cur = 1; setTimeout(markCur); } }
  const startTransfer = () => {
    const o = $('#omr'); if (sess.tx || !o) return;
    sess.tx = Date.now(); $('#omrlock').hidden = true; o.hidden = false; renderOMR(o, sess, run.mode);
    try { o.scrollIntoView?.({ block: 'start' }); } catch {}
  };
  if (tr) $('#tstart').onclick = () => { startTransfer(); toast('시험지 답을 보면서 OMR에 직접 마킹하세요'); };
  // 소리: 듣기 평가 중과 실제 시간표 대기(본령 5분 전까지)에는 꺼 둬요
  const listening = () => eng && Date.now() >= sess.t0 && Date.now() - sess.t0 < LISTEN * 1000;
  const quiet = () => listening() || !!run?.speaking || (!!sess.at && Date.now() < sess.t0 - 300000);
  let nzOn = false;
  const syncNoise = () => {
    const want = !!run?.noise && !run.muted && !quiet();
    if (want !== nzOn) { nzOn = want; want ? nzStart(run.noise) : stopNoise(); }
    $('#mute')?.classList.toggle('off', !nzOn);
  };
  syncNoise();
  $('#keys').onclick = showKeys;
  $('#mute').onclick = () => { if (!run.noise) return toast('시험 설정에서 소리를 고르면 켤 수 있어요'); run.muted = !run.muted; syncNoise(); if (!run.muted && listening()) toast('듣기 평가가 끝나면 시험장 소리가 다시 나요'); };
  $('#stop').onclick = async () => { if (await ask('시험을 그만두고 홈으로 갈까요? 이번 기록은 저장되지 않아요.', '그만두기') && sess === run?.queue[run.i]) { run = null; hush(); stopNoise(); go('home'); } };
  let busy = false;
  $('#submit').onclick = async () => {
    if (busy) return; busy = true;
    try {
      if (tr && !sess.tx) { if (await ask('아직 OMR 답안지에 옮겨 적지 않았어요. 실제 시험에서는 OMR에 적은 답만 채점돼요. 지금 옮겨 적기를 시작할까요?', '옮겨 적기 시작') && sess === run?.queue[run.i]) startTransfer(); return; }
      if (digital && !(await checkSheet(sess))) return; if (sess !== run?.queue[run.i]) return; finishSession();
    } finally { busy = false; }
  };
  startNow = () => { sess.t0 = Date.now(); document.body.classList.remove('locked'); const l = $('#lockmsg'); if (l) l.hidden = true; syncNoise(); };
  $('#nowstart').onclick = () => startNow();
  $('#lap').onclick = () => {
    const el = (Date.now() - sess.t0) / 1000; if (el < 0) return toast('본령 뒤에 눌러 주세요');
    sess.laps.push({ t: Math.round(el), q: reached(sess) || null });
    $('#lap').textContent = `랩 ${sess.laps.length}`; toast(`랩 ${sess.laps.length} · ${fmt(el - (sess.laps.at(-2)?.t || 0))}`);
    try { navigator.vibrate?.(15); } catch {}
  };
  keepAwake(true);
  const said = { start: (!prep && !sess.at) || (!fresh && Date.now() >= sess.t0), pre: Date.now() >= sess.t0 - 300000 };
  const banner = (t, k) => { const b = $('#banner'); if (!b) return; b.textContent = t; b.hidden = false; if (k) bell(k); setTimeout(() => (b.hidden = true), 6000); };
  // 안내방송 (js/broadcast.js): 차임 → 화면 글 → 음성. 음성 중에는 시험장 소리를 잠깐 꺼요
  const voice = run.cfg.voice !== 'off', script = scriptFor(run.mode === 'suneung' ? sess.key : 'naesin');
  const ent = id => script.find(x => x.id === id);
  const say = (x, shown) => {
    banner(shown ?? x.text, x.bell);
    if (voice) speak(x.text, { delay: x.bell ? CHIME_MS[x.bell] || 1700 : 0, onstart: () => { if (run) { run.speaking = true; syncNoise(); } }, onend: () => { if (run) { run.speaking = false; syncNoise(); } } });
  };
  const el0 = (Date.now() - sess.t0) / 1000;
  sess.bc ??= {}; // 이미 지난 방송은 건너뛰어요 (다시 들어와도 반복 안 함)
  for (const x of script) if (x.id !== 'start' && offsetOf(x, total) < Math.min(0, total) && offsetOf(x, total) < el0 - 1) sess.bc[x.id] = 1;
  const txAt = total > 900 ? 600 : total / 4; // 옮겨 적기가 저절로 열리는 남은 시간
  if (tick) clearInterval(tick);
  const step = () => {
    if (!$('#remain')) return;
    if (paperOn) app.style.setProperty('--extop', $('.examtop').offsetHeight + 'px'); // 휴대폰: 시험지/답안지 전환·도구막대가 시계 바로 아래 붙게
    const el = (Date.now() - sess.t0) / 1000;
    syncNoise();
    if (analog) { setHands(daySec(el)); $('#now').textContent = `종료 ${hm3(st ? daySec(total) : daySec(el) + total - el)}`; }
    else $('#now').textContent = new Date().toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
    if (el < 0) {
      for (const x of script) { const o = offsetOf(x, total); if (o < 0 && !sess.bc[x.id] && el >= o) { sess.bc[x.id] = 1; if (el - o < 5) say(x); } }
      $('#phase').textContent = '본령까지'; $('#remain').textContent = fmt(-el); document.body.classList.add('locked'); $('#lockmsg').hidden = false; return;
    }
    document.body.classList.remove('locked'); $('#lockmsg').hidden = true;
    if (!said.start) { said.start = 1; say(ent('start') || { text: '시험을 시작하세요', bell: 'start' }); }
    const left = total - el;
    $('#phase').textContent = '남은 시간'; $('#remain').textContent = fmt(left);
    $('#remain').classList.toggle('hot', left <= 600);
    $('#pbar').style.width = `${Math.min(100, (el / total) * 100)}%`;
    if (eng) {
      const lis = listening(); $('#lchip').hidden = !lis;
      if (lis) said.lis = 1; else if (said.lis && !said.lisEnd) { said.lisEnd = 1; banner('듣기 평가가 끝났어요 · 18번부터 이어서 풀어요', 'ready'); }
    }
    for (const c of sess.cps) if (!c.done && el >= c.min * 60) {
      c.done = 1;
      if (!digital) { toast(`${c.min}분 · 목표는 ${c.q}번까지예요`); continue; }
      c.ok = reached(sess) >= c.q;
      c.ok ? toast(`구간 목표 통과 · ${c.q}번까지 ${c.min}분`) : banner(`목표보다 늦어요: ${c.q}번까지 ${c.min}분`, 'warn');
    }
    const w10 = ent('w10'), w5 = ent('w5');
    if (tr && !sess.tx && left <= txAt) { said.w10 = 1; startTransfer(); const t = `종료 ${Math.round(txAt / 60)}분 전입니다 · 지금 OMR에 옮겨 적으세요`; total > 900 && w10 ? say(w10, t) : say({ text: t, bell: 'warn' }); }
    if (left <= 600 && !said.w10 && total > 900) { said.w10 = 1; say(w10, digital ? w10.text : `${w10.text} · 지금 답안지에 마킹을 시작하세요`); }
    if (left <= 300 && !said.w5) { said.w5 = 1; say(w5); }
    if (reserve) { // 검토 시간을 남기려면 지금쯤 몇 번까지 풀었어야 하는지
      const q = spec.q, done = answered(sess), goal = Math.min(q, Math.ceil(q * el / Math.max(60, total - reserve * 60))), p = $('#pace');
      p.hidden = false; p.textContent = goal >= q && done >= q ? `검토 시간 확보 · ${q}/${q}` : `진도 ${done}/${q} · 목표 ${goal}`;
      p.className = 'pace ' + (done >= goal ? 'ahead' : done >= goal - 2 ? 'near' : 'behind');
    }
    if (sess.evAt.length && el >= sess.evAt[0] && left > 60) { sess.evAt.shift(); suddenEvent(sess, nzOn); }
    if (left <= 0) { const x = ent('end'); bell('end'); if (voice && x) speak(x.text, { delay: CHIME_MS.end }); finishSession(); }
  };
  tick = setInterval(step, 250); step();
}
function breakView(item) {
  stopNoise();
  const next = run.queue.slice(run.i + 1).find(x => !x.brk);
  // 실제 시간표면 다음 교시 예비령(본령 5분 전)까지 쉬어요
  const end = (item.end ??= next?.at ? Math.max(Date.now(), next.at - 300000) : Date.now() + item.min * 60000);
  app.innerHTML = `<div class="breakv card"><p class="lab">${esc(item.brk)}</p><strong id="br">${fmt((end - Date.now()) / 1000)}</strong>
    <p>다음 · ${next ? `${next.spec.period}교시 ${esc(next.title)}${next.at ? ` · ${hhmm(next.at)} 시작` : ''}` : '끝'}</p>
    ${next ? `<div class="coach"><b>쉬는 시간 루틴</b><ul>${(BREAK_TIPS[next.key] || BREAK_TIPS.tam1).map(t => `<li>${t}</li>`).join('')}</ul></div>` : ''}
    <div class="row"><button class="btn" id="stop">그만하고 채점</button><button class="btn pri" id="skip">바로 다음 교시</button></div></div>`;
  $('#skip').onclick = () => { run.i++; exam(); };
  $('#stop').onclick = () => { run.i = run.queue.length; go('score'); };
  if (tick) clearInterval(tick);
  tick = setInterval(() => { const l = (end - Date.now()) / 1000; if ($('#br')) $('#br').textContent = fmt(l); if (l <= 0) { run.i++; exam(); } }, 500);
}
// 쉬는 시간에 다음 교시를 준비하는 짧은 루틴
const BREAK_TIPS = {
  math: ['지난 교시 답은 맞춰 보지 않기. 끝난 시험은 잊어요', '물 마시고 화장실 다녀오기', '자주 쓰는 공식 3개만 눈으로 훑기', '막히면 표시하고 넘어가기로 다짐하기'],
  eng: ['점심은 평소 먹던 양의 70%만', '10분쯤 눈 감고 쉬기', '듣기 시작 전에 1~17번 선지를 훑을 준비', '시험 전에 화장실 꼭 다녀오기'],
  hist: ['한국사는 30분이라 짧아요. 빠르게 풀고 검토까지', '시대 순서 흐름만 한 번 떠올리기'],
  tam1: ['시작하자마자 바로 풀기. 쉬운 문항부터', '마킹은 미리미리. 마지막에 몰아서 하지 않기'],
  tam2: ['앞 과목 결과는 잊고 새로 시작', '마지막 5분은 마킹 확인에만 쓰기'],
  lang2: ['오늘의 마지막 교시예요. 끝까지 집중', '물 한 모금 마시고 어깨 풀기'],
};

// ───────── 시험장 시계 · 화면 꺼짐 방지 · 화면 이탈 · 돌발 상황 ─────────
function anaClock() {
  const r2 = n => Math.round(n * 100) / 100;
  const ticks = [...Array(60)].map((_, i) => { const a = i * 6 * Math.PI / 180, r1 = i % 5 ? 44 : 40;
    return `<line x1="${r2(50 + r1 * Math.sin(a))}" y1="${r2(50 - r1 * Math.cos(a))}" x2="${r2(50 + 47 * Math.sin(a))}" y2="${r2(50 - 47 * Math.cos(a))}" stroke-width="${i % 5 ? .6 : 1.6}"/>`; }).join('');
  const nums = [...Array(12)].map((_, i) => { const a = (i + 1) * 30 * Math.PI / 180; return `<text x="${r2(50 + 33 * Math.sin(a))}" y="${r2(50 - 33 * Math.cos(a) + 3.5)}">${i + 1}</text>`; }).join('');
  return `<svg class="ana" viewBox="0 0 100 100" role="img" aria-label="시험장 시계"><circle cx="50" cy="50" r="48"/>${ticks}${nums}
    <line id="hh" x1="50" y1="50" x2="50" y2="27" stroke-width="3.2"/><line id="mh" x1="50" y1="50" x2="50" y2="14" stroke-width="2"/><line id="sh" class="sec" x1="50" y1="56" x2="50" y2="10" stroke-width=".8"/><circle cx="50" cy="50" r="2" class="pin"/></svg>`;
}
function setHands(sec) {
  const set = (id, deg) => { const e = document.getElementById(id); if (e) e.setAttribute('transform', `rotate(${Math.round(deg * 10) / 10} 50 50)`); };
  set('hh', (sec / 120) % 360); set('mh', (sec / 10) % 360); set('sh', (Math.floor(sec) % 60) * 6);
}
// 답을 고른 문항 수 (옮겨 적기 전에는 시험지 띠 기준)
const answered = sess => { const s = new Set(Object.entries(sess.marks).filter(([k, v]) => /^\d+$/.test(k) && v.length).map(([k]) => k)); Object.entries(sess.strip || {}).forEach(([k, v]) => v !== '' && v != null && s.add(String(k))); return s.size; };
let wakeLock = null, wantAwake = false;
async function keepAwake(on) {
  wantAwake = on;
  try {
    if (on && !wakeLock && navigator.wakeLock && document.visibilityState !== 'hidden') { const l = await navigator.wakeLock.request('screen'); if (!wantAwake || wakeLock) { l.release?.(); return; } wakeLock = l; l.addEventListener?.('release', () => { if (wakeLock === l) wakeLock = null; }); }
    else if (!on && wakeLock) { const l = wakeLock; wakeLock = null; await l.release?.(); }
  } catch {}
}
const examSess = () => { const s = run && tick && document.body.dataset.view === 'exam' && run.queue[run.i]; return s && !s.brk && s.away ? s : null; };
function awayBack(s, quiet) {
  if (!s?.awayAt) return;
  const sec = Math.max(1, Math.round((Date.now() - s.awayAt) / 1000)); s.awayAt = null; s.away.n++; s.away.sec += sec;
  if (!quiet) toast(`시험 중에 화면을 ${fmt(sec)} 벗어났어요 · 실제 시험장에선 휴대폰을 볼 수 없어요`);
}
document.addEventListener('visibilitychange', () => {
  const s = examSess();
  if (document.visibilityState === 'hidden') { wakeLock = null; if (s && Date.now() >= s.t0 && !s.awayAt) s.awayAt = Date.now(); return; } // 숨겨지면 브라우저가 잠금을 풀어요
  if (wantAwake) keepAwake(true);
  awayBack(s);
});
document.addEventListener('keydown', e => {
  if (document.body.dataset.view !== 'exam' || e.target.matches?.('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.dlg')) return;
  if (/^[lLㅣ]$/.test(e.key) && !e.repeat) { e.preventDefault(); $('#lap')?.click(); }
  else if (e.key === '?' && !e.repeat) { e.preventDefault(); showKeys(); }
});
const EXAM_KEYS = [['1 ~ 5', '지금 문항에 마킹하고 다음 문항으로'], ['↓ · Enter', '다음 문항'], ['↑', '이전 문항'], ['C', '헷갈림 체크 ☆ 켜고 끄기'], ['L', '랩 기록 (구간 시간)'], ['?', '이 단축키 표 열기']];
function showKeys() {
  if (document.querySelector('.dlg')) return;
  const d = document.createElement('div'); d.className = 'dlg';
  d.innerHTML = `<div class="dlgbox keysheet" role="dialog" aria-modal="true" aria-labelledby="keysh"><h3 id="keysh">시험 중 단축키</h3><dl class="keys">${EXAM_KEYS.map(([k, t]) => `<dt><kbd>${k}</kbd></dt><dd>${t}</dd>`).join('')}</dl><small class="muted">입력 칸에 글을 쓰는 중에는 단축키가 동작하지 않아요</small><div class="dlgact"><button class="btn pri" data-a="1">닫기</button></div></div>`;
  d.onclick = e => { if (e.target.closest('[data-a]') || e.target === d) d.remove(); };
  d.onkeydown = e => { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); d.remove(); } };
  document.body.append(d); $('[data-a="1"]', d).focus();
}
const EVENTS = [
  { msg: '감독관이 본인 확인을 하고 있어요. 그대로 계속 푸세요', snd: ['steps'] },
  { msg: '옆자리에서 기침이 이어져요', snd: ['cough'] },
  { msg: '뒷자리에서 의자 끄는 소리가 나요', snd: ['chair'] },
  { msg: '앞자리에서 시험지를 크게 넘겨요', snd: ['paper'] },
  { msg: '감독관이 교실 앞을 가로질러 걸어가요', snd: ['steps'] },
];
function suddenEvent(sess, loud) {
  const ev = EVENTS[Math.floor(Math.random() * EVENTS.length)];
  sess.events++;
  const b = $('#banner');
  if (b) { b.textContent = ev.msg; b.hidden = false; b.classList.add('event'); setTimeout(() => { b.hidden = true; b.classList.remove('event'); }, 5000); }
  if (!loud || !run?.noise) return;
  const lv = run.noise; // 잠깐 크게 냈다가 4초 뒤 원래 세기로
  ev.snd.forEach(n => setLevel(n, Math.min(1, (+lv[n] || 0) * 2 + .35)));
  setTimeout(() => { if (run?.noise === lv && !run.muted && run.queue[run.i] === sess && document.body.dataset.view === 'exam') ev.snd.forEach(n => setLevel(n, +lv[n] || 0)); }, 4000);
}

function finishSession() {
  clearInterval(tick); tick = null; stopNoise(); closeDlg();
  const sess = run.queue[run.i]; if (!sess || sess.brk) return;
  awayBack(sess, true);
  sess.used = Math.min(sess.spec.min * 60, Math.max(0, (Date.now() - sess.t0) / 1000));
  if (sess.tr) sess.transfer = sess.tx ? Math.round(Math.max(0, Date.now() - sess.tx) / 1000) : null;
  run.done.push(sess); run.i++;
  if (run.queue.slice(run.i).some(x => !x.brk)) exam(); else go('score');
}

// ───────── OMR ─────────
const HANDWRITE = '한 칸씩 채우다 보면 끝에 닿는다';
function bubbles(q, sess) {
  const m = sess.marks[q] || []; let h = '';
  const nc = sess.spec?.nch?.[q] === 4 ? 4 : 5; // 시험지로 만든 OMR은 문항마다 4지·5지가 달라요
  for (let v = 1; v <= nc; v++) h += `<button type="button" class="b ${m.includes(v) ? 'on' : ''}" data-q="${q}" data-v="${v}" aria-label="${q}번 문항 ${CIRCLED[v]}번">${v}</button>`;
  return h;
}
function digitCol(q, sess, label) {
  const m = sess.marks[q] || [];
  return `<div class="dcol"><i>${label}</i>${/^id\d$/.test(q) ? `<span class="wr" id="w${q}">${m.length === 1 ? m[0] : ''}</span>` : ''}${[0,1,2,3,4,5,6,7,8,9].map(d => `<button type="button" class="b d ${m.includes(d) ? 'on' : ''}" data-q="${q}" data-v="${d}">${d}</button>`).join('')}</div>`;
}
// 칩 전체가 버튼 하나예요 (버튼 안에 버튼을 두지 않음). 동그라미 .b가 data-q/v와 on 표시를 가져요
const chipMark = (q, k, t, sess) => { const on = (sess.marks[q] || []).includes(k); return `<button type="button" class="chip" aria-pressed="${on}"><span class="b ${on ? 'on' : ''}" data-q="${q}" data-v="${k}" aria-hidden="true"></span>${esc(t)}</button>`; };

let cur = 1, curSess = null;
document.addEventListener('keydown', e => {
  if (document.body.dataset.view !== 'exam' || !curSess || e.target.matches('input,select,textarea') || document.querySelector('.dlg')) return; // 확인 창이 떠 있으면 뒤의 답안지를 건드리지 않아요
  const short = curSess.spec.short || [];
  const step = d => { do { cur = Math.min(curSess.spec.q, Math.max(1, cur + d)); } while (short.includes(cur) && cur > 1 && cur < curSess.spec.q); };
  const onStrip = curSess.tr && !curSess.tx;
  if (/^[1-5]$/.test(e.key) && !short.includes(cur)) { $(onStrip ? `#strip .sb[data-q="${cur}"][data-v="${e.key}"]` : `#omr .b[data-q="${cur}"][data-v="${e.key}"]`)?.click(); step(1); }
  else if (/^[cCㅊ]$/.test(e.key)) { toggleFlag(curSess, cur); e.preventDefault(); return; }
  else if (e.key === 'ArrowDown' || e.key === 'Enter') step(1);
  else if (e.key === 'ArrowUp') step(-1);
  else return;
  e.preventDefault(); markCur();
});
function markCur() {
  $$('.r.cur,.sr.cur').forEach(r => r.classList.remove('cur'));
  const r = curSess?.tr && !curSess.tx ? $(`#strip .sr[data-r="${cur}"]`) : $(`#omr .b[data-q="${cur}"]`)?.closest('.r'); if (r) { r.classList.add('cur'); try { r.scrollIntoView?.({ block: 'nearest' }); } catch {} }
}
// 과목마다 답안지 색이 달라요 (국어 초록, 수학 빨강, 영어 파랑, 한국사 보라, 사회탐구 회색, 과학탐구 주황)
const OMR_T = { kor: '국어 영역', math: '수학 영역', eng: '영어 영역', hist: '한국사 영역', soc: '사회탐구 영역', sci: '과학탐구 영역', tam: '탐구 영역', lang: '제2외국어/한문 영역' };
// 사진 좌표(가로 737 단위). slots: [x, y, 너비, 줄 수], shorts: [x, y, 너비, 높이], name·box: [x, y, 너비, 높이], forms·note: [x, y, 너비], tm: [x, 개수]
const OMR_LAY = {
  std: { name: [208, 101, 159, 306], forms: [208, 418, 159], note: [383, 56, 320], slots: [[383, 80, 101, 20], [494, 80, 102, 20], [604, 80, 96, 20]], tm: [[208, 12], [400, 5], [512, 5], [602, 5], [690, 2]] },
  math: { h: 576, rh: 21, name: [235, 281, 162, 275], forms: [446, 210, 98], note: [380, 44, 335], box: [446, 152, 98, 52],
    slots: [[235, 65, 98, 9], [340, 65, 98, 9], [446, 65, 98, 3]],
    shorts: [[566, 65, 46, 238], [614, 65, 46, 238], [662, 65, 46, 238], [407, 316, 47, 240], [461, 316, 47, 240], [515, 316, 47, 240], [566, 316, 47, 240], [617, 316, 47, 240], [663, 316, 47, 240]],
    tm: [[240, 8], [400, 4], [520, 4], [640, 4]] },
  hist: { name: [222, 101, 152, 300], forms: [222, 412, 152], note: [370, 56, 330], slots: [[424, 76, 95, 20]], box: [563, 76, 93, 464], tm: [[208, 12], [400, 5], [512, 5], [602, 5], [690, 2]] },
  soc: { name: [227, 99, 159, 297], forms: [227, 410, 159], note: [380, 56, 330], slots: [[435, 77, 97, 20], [566, 77, 99, 5]], box: [566, 227, 99, 312], tm: [[208, 12], [400, 5], [512, 5], [602, 5], [690, 2]] }
};
OMR_LAY.sci = OMR_LAY.tam = OMR_LAY.soc;
function omrSub(sess) {
  const k = sess.key;
  if (['kor', 'math', 'eng', 'hist'].includes(k)) return k;
  if (k === 'tam1' || k === 'tam2') { const t = sess.choice || sess.spec?.name || ''; return TAMGU['과학탐구'].includes(t) || /과학/.test(t) ? 'sci' : TAMGU['사회탐구'].includes(t) || /사회/.test(t) ? 'soc' : 'tam'; }
  return k === 'lang2' ? 'lang' : 'etc';
}
// 성명 칸: 글자마다 초성·중성·종성 동그라미 (꾸밈용, 채점과 상관없어요)
const JAMO = ['ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', 'ㄱㄲㄴㄷㄹㅁㅂㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
let nameGridH = '';
const nameGrid = () => (nameGridH ||= `<div class="ngrid" aria-hidden="true"><div class="ngh"><b>성&emsp;&emsp;명</b><small>(빈칸 없이 왼쪽부터 붙여 적기)</small></div><div class="ngc">${[0, 1, 2, 3].map(() => `<div class="ngch"><div class="ngw"></div><div class="ngj">${JAMO.map(s => `<span>${[...s].map(j => `<i>${j}</i>`).join('')}</span>`).join('')}</div></div>`).join('')}</div></div>`);
export function renderOMR(el, sess, mode) {
  if (el.id === 'omr') { curSess = sess; cur = 1; }
  const spec = sess.spec, short = spec.short || [], live = el.id === 'omr', hint = live && sess.tr;
  const hintH = (q, v) => (hint ? `<em class="hint" id="h${q}" title="시험지에 고른 답">${circ(v ?? '')}</em>` : '');
  // 답안지 모양: 보내 준 모의평가 답안지 사진의 비율(가로 737 : 세로 576)과 칸 위치를 그대로 따라 코드로 새로 그렸어요.
  // 좌표 단위 u = 답안지 너비의 1/737. 기관 이름·공식 문구는 쓰지 않고 마킹데이 문구로 바꿨어요
  const sub = omrSub(sess), period = spec.period && !spec.naesin ? spec.period : 0, sun = mode === 'suneung';
  const ttl = OMR_T[sub] || esc(sess.title), lay = OMR_LAY[sub] || OMR_LAY.std;
  const at = (x, y, w, h, cls, inner, extra = '') => `<div class="sx ${cls}" style="--x:${x};--y:${y};--w:${w};${h != null ? `--h:${h};` : ''}"${extra}>${inner}</div>`;
  const RH = 22.3, HDR = 22; // 답란 한 줄 높이, 머리 칸 높이
  const mc = [], runs = [];
  for (let q = 1; q <= spec.q; q++) if (!short.includes(q)) mc.push(q);
  // 이어지는 번호끼리 묶고, 한 칸(열)에는 per문항까지
  const per = sub === 'math' ? 9 : 20;
  for (const q of mc) { const r = runs.at(-1); if (r && r.at(-1) === q - 1 && r.length < per) r.push(q); else runs.push([q]); }
  const colH = n => HDR + n * (lay.rh || RH);
  const colHTML = qs => `<div class="colh"><span>문번</span><span>답&emsp;란</span></div>${qs.map(q => `<div class="r ${q % 5 === 0 ? 'five' : ''}">${live ? flagBtn(q, sess) : ''}<span class="n">${q}</span>${bubbles(q, sess)}${hintH(q, sess.strip?.[q])}</div>`).join('')}`;
  const sqHTML = q => `<div class="sqh">${live ? flagBtn(q, sess) : ''}<span class="n">${q}</span><span class="bn">번</span>${hintH(q, sess.strip?.[q])}</div><div class="sd">${['백', '십', '일'].map((l, k) => digitCol(`${q}_${k}`, sess, l)).join('')}</div><output id="o${q}">${shortVal(sess, q) ?? '-'}</output>`;
  let body = '', H = lay.h || 576, showName = true;
  // 답란 자리: 과목별로 사진과 같은 자리에 놓고, 맞지 않으면(맞춤 시험지 등) 오른쪽부터 차례로 채워요
  const cap = (lay.slots || []).reduce((a, sl) => a + sl[3], 0);
  const fixed = mc.length <= cap && short.length <= (lay.shorts?.length || 0);
  if (fixed) {
    let k = 0;
    lay.slots.forEach(([x, y, w, n]) => { const qs = mc.slice(k, k + n); k += n; if (qs.length) body += at(x, y, w, colH(qs.length), 'col', colHTML(qs)); });
    short.forEach((q, i) => { const [x, y, w, h] = lay.shorts[i]; body += at(x, y, w, h, 'sq', sqHTML(q)); });
  } else {
    let x0 = 383; const xMax = 712, need = runs.length * 110 + short.length * 55;
    if (need > xMax - x0 + 10) { x0 = 208; showName = false; }
    let x = x0, y = 80, rowH = 0;
    const place = (w, h, cls, inner) => { if (x + w > xMax + 2 && x > x0) { x = x0; y += rowH + 14; rowH = 0; } body += at(x, y, w, h, cls, inner); x += w + 9; rowH = Math.max(rowH, h); };
    runs.forEach(r => place(101, colH(r.length), 'col', colHTML(r)));
    short.forEach(q => place(47, 213, 'sq', sqHTML(q)));
    H = Math.max(lay.h || 576, Math.ceil(y + rowH + 40));
  }
  if (fixed && lay.box) { const [x, y, w, h] = lay.box; body += at(x, y, w, h, 'sbox ' + (short.length ? 'showto' : sub === 'hist' ? 'blank' : 'tnote'),
    short.length ? `<b>단답형 답란 마킹 방법</b><p>백·십·일의 자리에 맞춰 마킹해요. 한 자리 답은 일의 자리에만 마킹해요.</p>`
    : sub === 'hist' ? '' : `<p>※ ${spec.tamgu ? '탐구는 고른 과목마다 답안지를 한 장씩 써요. 두 과목을 모두 풀어야 끝나요.' : '사회·과학 두 영역을 모두 풀어야 해요.'}</p>`, sub === 'hist' ? ' aria-hidden="true"' : ''); }
  // 왼쪽 칸: 제목, 학교·성명, 필적 확인란, 수험번호, 감독관 확인
  let L = at(30, 34, 330, 62, 'sh1', `<small>마킹데이 실전 답안지</small><div class="sh2">${period ? `<b class="per">${period}</b><em>교시</em>` : ''}<strong class="stt${ttl.length <= 6 ? ' sp' : ''}">${ttl}</strong></div>`);
  L += at(28, 101, 169, 41, 'namebox', `<div class="nr"><i>학교(학원)</i><span></span></div><div class="nr"><i>성&emsp;명</i><input id="nm" maxlength="10" value="${esc(store.get('name', ''))}" aria-label="성명"></div>`);
  if (sun) {
    L += at(28, 146, 176, 24, 'snote', `※ 문제지 표지에 있는 필적 확인 문구를 아래 '필적 확인란'에 또박또박 옮겨 적어요.`);
    L += at(28, 172, 169, 38, 'hwbox', `<i>필&ensp;적<br>확인란</i><div class="hwin"><b class="hwq">${HANDWRITE}</b><input id="hw" maxlength="30" aria-label="필적확인 문구" value="${esc(sess.hw || '')}"></div>`);
    L += at(28, 215, 138, 267, 'idbox', `<i class="bh">수&ensp;험&ensp;번&ensp;호</i><div class="digits">${[...Array(8)].map((_, k) => digitCol(`id${k}`, sess, '') + (k === 3 ? '<span class="dash">-</span>' : '')).join('')}</div>`);
  } else L += at(28, 172, 138, 310, 'idbox', `<i class="bh">학년 · 반 · 번호</i><div class="digits">${digitCol('g', sess, '학년')}${digitCol('c0', sess, '반')}${digitCol('c1', sess, '')}${digitCol('n0', sess, '번호')}${digitCol('n1', sess, '')}</div>`);
  L += at(28, 508, 169, 43, 'sign', `<i>감독관<br>확&ensp;인</i><span>서명<br>또는<br>날인</span><p>수험번호·성명 표기가 맞는지 확인한 뒤 서명해요</p>`);
  // 문형·선택과목은 사진의 빈자리(가운데 아래)에 둬요
  let F = '';
  if (sun && !spec.tamgu) F += `<div class="formbox"><i>문형</i>${chipMark('form', 1, '홀수형', sess)}${chipMark('form', 2, '짝수형', sess)}</div>`;
  if (sun && spec.choices) F += `<div class="formbox"><i>선택과목</i>${spec.choices.map((t, k) => chipMark('choice', k + 1, t, sess)).join('')}</div>`;
  if (sun && spec.tamgu) F += `<div class="formbox"><i>${sess.key === 'tam2' ? '제2선택' : '제1선택'} 과목</i><b class="tg">${esc(sess.choice || '')}</b></div>`;
  const nm = showName ? at(...lay.name, 'ngwrap', nameGrid()) : '';
  const fm = F ? at(...(showName ? lay.forms : [28, 486, 169]), null, 'forms', F) : '';
  const tm = lay.tm.map(([x, k]) => at(x, 18, k * 12, 11, 'tmg', '<i></i>'.repeat(k), ' aria-hidden="true"')).join('');
  el.innerHTML = `<div class="omrscroll"><div class="omr sheet${live ? ' flg' : ''}${hint ? ' tr' : ''}" data-sub="${sub}" style="aspect-ratio:737/${H}">${tm}
    ${L}${nm}${fm}${at(lay.note[0], lay.note[1], lay.note[2], null, 'snote top', '※ 검은색 컴퓨터용 사인펜으로만 마킹하고, 연필·샤프는 쓰지 않아요. 고칠 때는 수정테이프를 써요.')}${body}
    ${at(572, H - 22, 140, 14, 'sfoot', '* 마킹데이 연습용 답안지')}${at(722, H - 64, 6, 22, 'tms', '<i></i><i></i>', ' aria-hidden="true"')}${at(16, H - 40, 6, 12, 'tmb', '', ' aria-hidden="true"')}</div></div><p class="kbd">숫자 1~5로 마킹 · ↑↓로 문항 이동${live ? ' · C로 헷갈림 체크(☆)' : ''}</p>`;
  if (el.id === 'omr') setTimeout(markCur);
  $('#nm', el).onchange = e => store.set('name', e.target.value);
  const hw = $('#hw', el); if (hw) hw.oninput = e => (sess.hw = e.target.value);
  el.onclick = e => {
    const fb = e.target.closest('.fl'); if (fb) return toggleFlag(sess, fb.dataset.f);
    const b = e.target.closest('.b') || e.target.closest('.chip')?.querySelector('.b'); if (!b) return;
    if (document.body.classList.contains('locked') && el.id === 'omr') { startNow(); toast('본령 전이라 바로 시작했어요'); }
    const q = b.dataset.q, v = +b.dataset.v, m = sess.marks[q] || (sess.marks[q] = []);
    const i = m.indexOf(v);
    if (i >= 0) { m.splice(i, 1); sess.edits++; }
    else { if (m.length) { sess.edits++; $$(`.b[data-q="${q}"].on`, el).forEach(x => x.classList.remove('on')); m.length = 0; } m.push(v); }
    b.classList.toggle('on', i < 0);
    $$(`.b[data-q="${q}"]`, el).forEach(x => x.closest('.chip')?.setAttribute('aria-pressed', x.classList.contains('on')));
    if (el.id === 'omr' && !sess.tr && /^\d/.test(q) && sess.t0) { const t = Math.max(0, Math.round((Date.now() - sess.t0) / 1000)), qq = q.split('_')[0]; (sess.tm || (sess.tm = {}))[qq] = t; (sess.tf || (sess.tf = {}))[qq] ??= Math.max(0, t - (sess.away?.sec || 0)); }
    try { navigator.vibrate?.(8); } catch {}
    const sq = q.split('_')[0], o = $(`#o${sq}`, el); if (o) o.textContent = shortVal(sess, +sq) ?? '-';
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
  const empty = [], dup = [], gap = [];
  for (let q = 1; q <= sess.spec.q; q++) {
    if ((sess.spec.short || []).includes(q)) { const v = shortVal(sess, q); if (v == null) empty.push(q); else if (v === '오류') gap.push(q); else if (isNaN(v)) dup.push(q); continue; }
    const m = sess.marks[q] || []; if (!m.length) empty.push(q); if (m.length > 1) dup.push(q);
  }
  const flag = Object.keys(sess.flag || {}).map(Number).filter(q => q >= 1 && q <= sess.spec.q).sort((a, b) => a - b);
  if (gap.length) w.push(`단답형 ${gap.length}문항이 자리를 건너뛰어 마킹됐어요 · 백·십·일 자리를 확인하세요`);
  if (!w.length && !empty.length && !dup.length && !flag.length) return true;
  // 제출 전 점검: 빈 문항 · 중복 마킹 · ☆ 체크 문항을 번호로 보여 주고, 누르면 그 문항으로 가요
  const qs = (t, list, c) => (list.length ? `<div class="pre ${c}"><p>${t} <b>${list.length}</b></p><div class="prej">${list.map(q => `<button type="button" class="prejb" data-j="${q}">${q}</button>`).join('')}</div></div>` : '');
  const sum = [...w, ...(empty.length ? [`빈 문항 ${empty.length}개`] : []), ...(dup.length ? [`두 개 이상 마킹한 문항 ${dup.length}개 · 실제 시험에서는 오답 처리`] : []), ...(flag.length ? [`☆ 체크한 문항 ${flag.length}개 · 한 번 더 보고 내요`] : [])];
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div class="dlgbox precheck" role="dialog" aria-modal="true" aria-labelledby="preh"><h3 id="preh">제출 전 점검</h3><p class="prew">${sum.map(esc).join('<br>')}</p>${qs('빈 문항', empty, 'empty')}${qs('중복 마킹', dup, 'dup')}${qs('☆ 헷갈림 체크', flag, 'flag')}<small class="muted">번호를 누르면 그 문항으로 가요</small><div class="dlgact"><button class="btn" data-a="0">계속 풀기</button><button class="btn pri" data-a="1">그대로 제출</button></div></div>`;
    d.onclick = e => {
      const j = e.target.closest('[data-j]');
      if (j) { d.remove(); res(false); jumpTo(+j.dataset.j); return; }
      const b = e.target.closest('[data-a]'); if (b) { d.remove(); res(b.dataset.a === '1'); }
    };
    d.cancel = () => res(false);
    document.body.append(d); $('[data-a="1"]', d).focus();
  });
}
function jumpTo(q) {
  const r = $(`#omr .b[data-q="${q}"]`)?.closest('.r') || $(`#omr .b[data-q="${q}_0"]`)?.closest('.sq'); if (!r) return;
  if (!(curSess?.spec.short || []).includes(q)) { cur = q; markCur(); }
  $$('.jumped').forEach(x => x.classList.remove('jumped')); r.classList.add('jumped'); setTimeout(() => r.classList.remove('jumped'), 2400);
  try { r.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); } catch {}
}

// ───────── 채점 ─────────
// ①~⑤는 1~5로 바꾸고, 둘 다 숫자일 때만 같은 답으로 봐요 (빈 정답 '?'는 늘 틀림)
const normAns = v => String(v ?? '').trim().replace(/[①-⑤]/g, c => '①②③④⑤'.indexOf(c) + 1);
const sameAns = (a, k) => { a = normAns(a); k = normAns(k); return a !== '' && k !== '' && Number.isFinite(+a) && Number.isFinite(+k) && +a === +k; };
function myAnswer(sess, q) {
  if ((sess.spec.short || []).includes(q)) return shortVal(sess, q);
  const m = sess.marks[q] || []; return m.length === 1 ? String(m[0]) : m.length ? '중복' : null;
}
function score() {
  if (!run || !run.done.length) return go('records');
  const sess = run.done.find(s => !s.saved);
  if (!sess) { run = null; return go('records'); }
  const spec = sess.spec, short = spec.short || [], keyId = sess.cid ? `key.custom.${sess.cid}` : `key.${sess.key}.${sess.choice || (sess.key === 'naesin' ? sess.title : '')}`, saved = sess.ce ? { key: sess.ce.key, pts: sess.ce.pts } : store.get(keyId, null), paper = run.cfg.omr === 'paper';
  app.innerHTML = head(`채점 · ${esc(sess.title)}`, 'home') + `
  <div class="card form">
    <p class="muted">정답을 한 줄로 붙여 넣거나(예: 13524… · 단답형이 있으면 쉼표로 구분) 아래 표에서 고르세요.${paper ? ' 내 답도 같은 방식으로 입력해요.' : ''}</p>
    <label>정답 한 번에 입력 <input id="paste" placeholder="${short.length ? '3,1,5,…' : '1352412345…'}"></label>
    ${paper ? `<label>내 답 한 번에 입력 <input id="mine" placeholder="같은 형식"></label>` : ''}
    <div class="keytbl" id="kt"></div>
    <p class="sum" id="sum"></p>
    <div class="row"><label>시험 이름 <input id="ttl" value="${esc(today())} ${esc(sess.title)}" maxlength="30"></label>
    <label>등급 (선택) <input id="grade" type="number" min="1" max="9" placeholder="1~9" inputmode="numeric"></label></div>
    <button class="btn pri big" id="grade-btn">채점하고 저장</button>
  </div>`;
  const kt = $('#kt'), key = {}, pts = {}, mine = {};
  for (let q = 1; q <= spec.q; q++) { key[q] = saved?.key?.[q] ?? ''; pts[q] = saved?.pts?.[q] ?? spec.defaultPts(q); mine[q] = paper ? '' : myAnswer(sess, q) ?? ''; }
  const sum = () => { const t = Object.values(pts).reduce((a, b) => a + (+b || 0), 0); $('#sum').textContent = `배점 합계 ${Math.round(t * 10) / 10}점 · 만점 ${spec.max}점`; $('#sum').classList.toggle('bad', Math.abs(t - spec.max) > .5); };
  const draw = () => {
    kt.innerHTML = `<div class="kh"><span>번호</span><span>정답</span><span>배점</span><span>내 답</span></div>` +
      [...Array(spec.q)].map((_, k) => { const q = k + 1, isS = short.includes(q);
        return `<div class="kr"><span class="n">${q}</span>${isS ? `<input data-k="${q}" value="${esc(key[q])}" inputmode="numeric" class="ki" aria-label="${q}번 정답">` :
          `<span class="kb">${(spec.nch?.[q] === 4 ? [1,2,3,4] : [1,2,3,4,5]).map(v => `<button type="button" class="b s ${+key[q] === v ? 'on' : ''}" data-k="${q}" data-v="${v}">${v}</button>`).join('')}</span>`}
          <input data-p="${q}" value="${pts[q]}" inputmode="decimal" class="kp" aria-label="${q}번 배점">
          ${paper ? `<input data-m="${q}" value="${esc(mine[q])}" inputmode="numeric" class="ki" aria-label="${q}번 내 답">` : `<span class="mine">${circ(mine[q]) || '·'}</span>`}</div>`; }).join('');
    sum();
  };
  kt.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; key[b.dataset.k] = b.dataset.v; draw(); };
  kt.oninput = e => { const t = e.target; if (t.dataset.k) key[t.dataset.k] = t.value.trim(); if (t.dataset.p) { pts[t.dataset.p] = t.value; sum(); } if (t.dataset.m) mine[t.dataset.m] = t.value.trim(); };
  // 단답형이 없으면 한 글자에 한 문항 ("13524 12345"처럼 띄어 써도 돼요)
  const parse = s => { s = normAns(s); return short.length && /[,\s]/.test(s) ? s.split(/[,\s]+/) : [...s.replace(/[,\s]/g, '')]; };
  $('#paste').onchange = e => { parse(e.target.value).forEach((v, k) => k < spec.q && (key[k + 1] = v)); draw(); };
  if (paper) $('#mine').onchange = e => { parse(e.target.value).forEach((v, k) => k < spec.q && (mine[k + 1] = v)); draw(); };
  draw();
  $('#grade-btn').onclick = async () => {
    if (Object.values(key).filter(Boolean).length < spec.q && !(await ask('정답이 비어 있는 문항이 있어요. 빈 문항은 틀린 것으로 칠까요?', '그대로 채점'))) return;
    store.set(keyId, { key, pts });
    let got = 0, right = 0; const wrong = [];
    for (let q = 1; q <= spec.q; q++) {
      const a = normAns(mine[q]), k = normAns(key[q]);
      if (sameAns(a, k)) { got += +pts[q] || 0; right++; } else wrong.push({ q, a: a || '-', k: k || '?', s: short.includes(q) });
    }
    const rec = { id: Date.now() + Math.random().toString(36).slice(2, 6), date: today(), type: run.mode, title: $('#ttl').value.trim() || sess.title,
      subject: sess.title, choice: sess.choice, score: Math.round(got * 10) / 10, max: spec.max, right, total: spec.q, wrong,
      grade: +$('#grade').value || null, used: Math.round(sess.used || 0), edits: sess.edits, pace: pace(sess.tm, spec.q) };
    const flag = Object.keys(sess.flag || {}).map(Number).filter(q => q >= 1 && q <= spec.q).sort((a, b) => a - b);
    if (flag.length) rec.flag = flag;
    const cp = (sess.cps || []).filter(c => 'ok' in c).map(({ q, min, ok }) => ({ q, min, ok }));
    if (cp.length) rec.cp = cp;
    if (sess.laps?.length) rec.laps = sess.laps.map(({ t, q }) => ({ t, q }));
    if (sess.away?.n) rec.away = { n: sess.away.n, sec: sess.away.sec };
    if (sess.events) rec.events = sess.events;
    const slow = slowest(sess.tf, new Set(wrong.map(w => w.q)));
    if (slow) rec.slow = slow;
    if (sess.reserve) { rec.reserve = sess.reserve; rec.limit = spec.min * 60; }
    if (sess.tr) { // 시험지 답과 OMR 답이 다른 문항 · 시험지 답이 정답이었으면 옮겨 적다 놓친 점수
      rec.transfer = sess.transfer ?? null; rec.mis = [];
      for (let q = 1; q <= spec.q; q++) { const s = normAns(sess.strip?.[q] ?? ''), o = normAns(mine[q]);
        if ((s || o) && s !== o && !sameAns(s, o)) rec.mis.push({ q, s: s || '-', o: o || '-', lost: sameAns(s, key[q]) ? +pts[q] || 0 : 0 }); }
    }
    const R = recs(); R.push(rec); store.set('records', R);
    sess.saved = true; resultView(rec);
  };
  // 시험지로 만든 OMR은 정답·배점이 이미 저장돼 있어서 바로 자동 채점해요
  if (sess.ce && !paper) $('#grade-btn').click();
}
// 10문항씩 마지막 마킹 시각으로 구간별 걸린 시간을 어림해요
function pace(tm, total) {
  if (!tm || Object.keys(tm).length < 3) return null;
  const out = []; let prev = 0;
  for (let s = 1; s <= total; s += 10) {
    const e = Math.min(total, s + 9), ts = Object.entries(tm).filter(([q]) => +q >= s && +q <= e).map(([, t]) => t);
    if (!ts.length) { out.push({ s, e, sec: null }); continue; }
    const end = Math.max(...ts); out.push({ s, e, sec: Math.max(0, end - prev) }); prev = Math.max(prev, end);
  }
  return out;
}
// 문항마다 처음 마킹한 시각의 간격 = 그 문항에 쓴 시간 (어림) · 가장 오래 걸린 5문항
function slowest(tf, wq) {
  const ts = Object.entries(tf || {}).map(([q, t]) => [+q, +t]).filter(([q, t]) => q >= 1 && Number.isFinite(t)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  if (ts.length < 5) return null;
  return ts.map(([q, t], i) => ({ q, sec: Math.max(0, t - (i ? ts[i - 1][1] : 0)), ok: !wq.has(q) })).sort((a, b) => b.sec - a.sec || a.q - b.q).slice(0, 5);
}
// 헷갈림 체크 · OMR 옮겨 적기 · 구간 목표 결과
function examExtras(rec, part) {
  let h = '', t = '';
  const wq = new Set(rec.wrong.map(w => w.q)), L = a => a.map(q => `<b>${q}</b>번`).join(' · ');
  if (Array.isArray(rec.flag) && rec.flag.length) {
    const bad = rec.flag.filter(q => wq.has(q)), good = rec.flag.filter(q => !wq.has(q));
    h += `<div class="xbox flagres"><p class="xh">☆ 체크한 문항 ${rec.flag.length}개 중 ${good.length}개 맞음</p>${bad.length ? `<p>헷갈려서 틀린 문항 · ${L(bad)}</p>` : ''}${good.length ? `<p>찍어서 맞은 문항 · ${L(good)}<small>맞았어도 풀이를 다시 확인해 두세요</small></p>` : ''}</div>`;
  }
  if (Array.isArray(rec.mis)) {
    const lost = Math.round(rec.mis.reduce((a, m) => a + (+m.lost || 0), 0) * 10) / 10;
    h += `<div class="xbox transres"><p class="xh">OMR 옮겨 적기 ${rec.transfer ? fmt(rec.transfer) : '하지 않음'}</p>${rec.mis.length ? `<p class="xwarn">옮겨 적다 틀린 문항 ${rec.mis.length}개${lost ? ` · 놓친 점수 ${lost}점` : ''}</p><div class="wrong">${rec.mis.map(m => `<span><b>${m.q}</b>번 · 시험지 ${circ(m.s)} → OMR ${m.o === '-' ? '빈칸' : circ(m.o)}</span>`).join('')}</div>` : '<p>시험지 답을 OMR에 모두 그대로 옮겼어요</p>'}</div>`;
  }
  if (Array.isArray(rec.slow) && rec.slow.length) {
    const sl = rec.slow.filter(x => isObj(x) && Number.isFinite(+x.q)), mx = Math.max(1, ...sl.map(x => num(x.sec))), bad = sl.filter(x => !x.ok).length;
    t += `<div class="xbox slowres"><p class="xh">오래 걸린 문항 ${sl.length}개${bad ? ` · 그중 ${bad}개 틀림` : ''}</p>${sl.map(x => `<div class="goalrow${x.ok ? '' : ' miss'}"><span><b>${x.q}</b>번${x.ok ? '' : ' <small>틀림</small>'}</span><div class="meter"><i style="width:${Math.round((num(x.sec) / mx) * 100)}%"></i></div><b>${fmt(num(x.sec))}</b></div>`).join('')}<small>직전 마킹부터 이 문항을 처음 마킹할 때까지 어림한 시간이에요. 오래 붙잡은 문항은 넘기는 연습을 해 보세요</small></div>`;
  }
  if (Array.isArray(rec.laps) && rec.laps.length) {
    const used = num(rec.used), pts = [...rec.laps, ...(used > (rec.laps.at(-1)?.t || 0) ? [{ t: used, end: 1 }] : [])];
    const segs = pts.map((l, i) => ({ d: Math.max(0, num(l.t) - num(pts[i - 1]?.t)), q: l.q, end: l.end })), mx = Math.max(1, ...segs.map(x => x.d));
    t += `<div class="xbox lapres"><p class="xh">랩 ${rec.laps.length}개</p>${segs.map((x, i) => `<div class="goalrow"><span>${x.end ? '마지막' : `랩 ${i + 1}`}${x.q ? ` <small>~${esc(x.q)}번</small>` : ''}</span><div class="meter"><i style="width:${Math.round((x.d / mx) * 100)}%"></i></div><b>${fmt(x.d)}</b></div>`).join('')}</div>`;
  }
  const fx = [];
  if (isObj(rec.away) && rec.away.n) fx.push(`<p class="xwarn">화면 이탈 ${rec.away.n}번 · 모두 ${fmt(rec.away.sec)}</p><small>실제 시험장에선 휴대폰을 볼 수 없어요. 다음엔 끝까지 화면을 지켜 보세요</small>`);
  if (rec.events) fx.push(`<p>돌발 상황 ${rec.events}번 속에서 끝까지 풀었어요</p>`);
  if (rec.reserve) { const left = Math.max(0, num(rec.limit) - num(rec.used)); fx.push(`<p>검토 ${rec.reserve}분 목표 · 남긴 시간 ${fmt(left)} ${left >= rec.reserve * 60 ? '<span class="pill up">지킴</span>' : '<span class="pill down">부족</span>'}</p>`); }
  if (fx.length) t += `<div class="xbox focusres"><p class="xh">집중 · 시간 관리</p>${fx.join('')}</div>`;
  if (Array.isArray(rec.cp) && rec.cp.length) t += `<div class="xbox cpres"><p class="xh">구간 목표 ${rec.cp.length}개 중 ${rec.cp.filter(c => c.ok).length}개 지킴</p><div class="pills">${rec.cp.map(c => `<span class="pill ${c.ok ? 'up' : 'down'}">${c.q}번 ${c.min}분 ${c.ok ? '통과' : '늦음'}</span>`).join('')}</div></div>`;
  return part === 'mark' ? h : part === 'time' ? t : h + t;
}
// 결과 화면의 접는 묶음 · 내용이 없으면 그리지 않아요
const fold = (cls, title, note, body, open) => body ? `<details class="rfold ${cls}"${open ? ' open' : ''}><summary><b>${title}</b>${note ? `<small>${note}</small>` : ''}</summary><div class="rfoldb">${body}</div></details>` : '';
function resultView(rec) {
  const more = run && run.done.some(s => !s.saved), tgt = goalsData().targets[rec.subject];
  const prev = recs().filter(r => r.subject === rec.subject && r.id !== rec.id).pop();
  const diff = prev ? Math.round((rec.score - prev.score) * 10) / 10 : null;
  app.innerHTML = head('채점 결과', 'records') + `
  <div class="card result">
    <p class="muted">${esc(rec.title)}</p>
    <div class="scorebig"><strong>${rec.score}</strong><span>/ ${rec.max}점</span></div>
    <div class="pills">${diff !== null ? `<span class="pill ${diff >= 0 ? 'up' : 'down'}">지난번보다 ${diff >= 0 ? '+' : ''}${diff}점</span>` : ''}${tgt ? `<span class="pill">목표 ${tgt}점${rec.score >= tgt ? ' 달성' : `까지 ${Math.round((tgt - rec.score) * 10) / 10}점`}</span>` : ''}${gradeOf(rec) ? `<span class="pill">${gradeOf(rec)}등급</span>` : ''}</div>
    <p class="rsum">${rec.right} / ${rec.total} 문항 맞음 · 걸린 시간 ${fmt(rec.used)}${rec.wrong.length ? ` · 틀린 ${rec.wrong.length}문항` : ''}</p>
    ${rec.wrong.length ? `<p class="muted">틀린 ${rec.wrong.length}문항을 오답노트에 담았어요.</p><div class="wrong">${rec.wrong.map(w => `<span><b>${w.q}</b>번 · 내 답 ${circ(w.a)} → 정답 ${circ(w.k)}</span>`).join('')}</div>
    <details class="whyres"${rec.wrong.length <= 6 ? ' open' : ''}><summary>틀린 이유 바로 고르기 <small>기억날 때 한 번씩 눌러 두면 오답노트에 남아요</small></summary>${rec.wrong.map(w => `<div class="whyrow"><b>${w.q}번</b><div data-why="${esc(`${rec.id}:${w.q}`)}"></div></div>`).join('')}</details>` : '<p class="perfect">만점이에요</p>'}
    ${fold('rf-time', '시간 분석', [rec.slow?.length && '오래 걸린 문항', rec.laps?.length && '랩', rec.pace && '구간별 시간', rec.away?.n && `이탈 ${rec.away.n}번`, rec.cp?.length && '구간 목표'].filter(Boolean).join(' · '), examExtras(rec, 'time') + `${rec.pace ? `<div class="pace"><b>구간별 걸린 시간 (마킹 기준 어림)</b>${rec.pace.map(p => `<div class="goalrow"><span>${p.s}~${p.e}번</span><div class="meter"><i style="width:${p.sec ? Math.min(100, (p.sec / Math.max(...rec.pace.map(x => x.sec || 0))) * 100) : 0}%"></i></div><b>${p.sec == null ? '-' : fmt(p.sec)}</b></div>`).join('')}</div>` : ''}`)}
    ${fold('rf-mark', '체크 · 옮겨 적기 점검', [Array.isArray(rec.flag) && rec.flag.length && `☆ ${rec.flag.length}개`, Array.isArray(rec.mis) && (rec.mis.length ? `옮겨 적기 실수 ${rec.mis.length}개` : '옮겨 적기 실수 없음')].filter(Boolean).join(' · '), examExtras(rec, 'mark'))}
    <details class="rfold rf-cut"><summary><b>등급컷</b><small>${gradeOf(rec) ? `${gradeOf(rec)}등급 · 컷 고치기` : '컷을 넣으면 등급을 알려 드려요'}</small></summary><div class="rfoldb"><div id="cutbox"></div></div></details>
    <label class="rmemo">시험 기록 메모 <input id="rmemo" maxlength="120" placeholder="컨디션, 실수 원인 (예: 잠 부족 · 18번 계산 실수)" value="${esc(rec.memo || '')}"><small class="muted" id="rmemost" aria-live="polite">${rec.memo ? '저장됨' : '분석의 시험 기록에 함께 보여요'}</small></label>
    <div class="airow center">${aiBtn('aireview', '마킹쌤 시험 총평')}${rec.wrong.length ? aiBtn('aireflect', '마킹쌤 복기 질문') : ''}</div><div class="aiout" id="revout" hidden></div><div class="aiout reflect" id="rflout" hidden></div>
    <div class="row">${rec.wrong.length ? `<button class="btn" data-go="notes">오답노트 보기</button>` : ''}<button class="btn pri" id="next">${more ? '다음 과목 채점' : '분석 보기'}</button></div>
  </div>`;
  $('#next').onclick = () => (more ? score() : (run = null, go('records')));
  { const m = $('#rmemo'); let t; const save = () => { clearTimeout(t); const v = m.value.trim().slice(0, 120); if (v === (rec.memo || '')) return; setMemo(rec.id, v); rec.memo = v; $('#rmemost').textContent = v ? '저장됨' : '메모를 지웠어요'; };
    m.oninput = () => { clearTimeout(t); t = setTimeout(save, 500); }; m.onchange = save; m.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); save(); m.blur(); } }; }
  $$('[data-why]', app).forEach(el => renderTagPicker(el, el.dataset.why));
  renderCutEditor($('#cutbox'), rec, g => { setGrade(rec.id, g); rec.grade = g; resultView(rec); const d = $('.rf-cut'); if (d) d.open = true; });
  bindReflect($('#aireflect'), $('#rflout'), rec);
  $('#aireview').onclick = async e => {
    const limit = (run?.done.find(s => s.title === rec.subject)?.spec.min || 0) * 60;
    const j = await askAI('review', { subject: rec.subject, choice: rec.choice || '', score: rec.score, max: rec.max, right: rec.right, total: rec.total, used: fmt(rec.used), limit: limit ? fmt(limit) : '', edits: rec.edits || 0, wrong: rec.wrong.slice(0, 30).map(w => `${w.q}번(내 답 ${w.a}, 정답 ${w.k})`), prev: prev ? `${prev.score}/${prev.max}` : '', target: tgt || '', pace: (rec.pace || []).map(p => `${p.s}~${p.e}번 ${p.sec == null ? '-' : fmt(p.sec)}`) }, e.currentTarget);
    if (j?.text) { const o = $('#revout'); o.hidden = false; o.innerHTML = rich(j.text); }
  };
}

// ───────── AI 복기 질문: 틀린 문항마다 스스로 되돌아보게 묻고, 답은 오답노트 메모에 남겨요 ─────────
function reflectPayload(rec) {
  const st = store.get('notes', {});
  return { subject: rec.subject, choice: rec.choice || '', score: rec.score, max: rec.max,
    wrong: rec.wrong.slice(0, 20).map(w => { const n = isObj(st[`${rec.id}:${w.q}`]) ? st[`${rec.id}:${w.q}`] : {}; return { q: w.q, mine: String(w.a ?? ''), answer: String(w.k ?? ''), why: (Array.isArray(n.tags) ? n.tags : []).join(', ') }; }) };
}
function saveReflect(rec, q, ask, ans) {
  const id = `${rec.id}:${q}`, st = store.get('notes', {}), cur = String((isObj(st[id]) && st[id].memo) || '');
  const line = `[복기] ${ask} → ${ans}`.slice(0, 400);
  const rest = cur.split('\n').filter(l => !(l.startsWith('[복기] ' + ask.slice(0, 20)))).join('\n').trim();
  const all = (rest ? rest + '\n' : '') + line;
  setNote(id, { memo: all.length > 400 ? all.slice(-400) : all });
}
function bindReflect(btn, out, rec) {
  if (!btn || !out) return;
  btn.onclick = async e => {
    const j = await askAI('reflect', reflectPayload(rec), e.currentTarget);
    const qs = (j?.questions || []).filter(x => x && x.ask);
    if (!qs.length) return;
    const wq = new Set(rec.wrong.map(w => +w.q)), used = new Set();
    out.hidden = false;
    out.innerHTML = `<p class="muted">정답을 찾기보다 그때 내 생각을 떠올려 적어 보세요. 적은 답은 그 문항의 오답노트 메모에 저장돼요.</p>` + qs.map((x, i) => {
      const q = wq.has(+x.q) ? +x.q : +(rec.wrong.find(w => !used.has(+w.q)) || rec.wrong[0]).q; used.add(q);
      return `<div class="rfq" data-q="${q}" data-ask="${esc(x.ask)}"><b>${q}번</b><p>${esc(x.ask)}</p><textarea rows="2" maxlength="200" placeholder="내 생각을 짧게" aria-label="${q}번 복기 답"></textarea><div class="rfqr"><button class="btn" data-rsave="1">메모에 저장</button><small class="muted" aria-live="polite"></small></div></div>`;
    }).join('');
    $$('[data-rsave]', out).forEach(b => b.onclick = () => {
      const box = b.closest('.rfq'), v = $('textarea', box).value.trim();
      if (!v) return toast('생각을 한 줄이라도 적어 주세요');
      saveReflect(rec, +box.dataset.q, box.dataset.ask, v);
      $('small', box).textContent = '오답노트 메모에 저장했어요';
    });
  };
}

// 시험 기록 메모 (컨디션·실수 원인) · 빈 글이면 칸을 비워요
function setMemo(id, v) { const R = store.get('records', []); if (!Array.isArray(R)) return; const r = R.find(x => isObj(x) && String(x.id) === String(id)); if (r) { r.memo = v || undefined; r.memoAt = Date.now(); store.set('records', R); } }
function setGrade(id, g) { const R = store.get('records', []); if (!Array.isArray(R)) return; const r = R.find(x => isObj(x) && String(x.id) === String(id)); if (r) { r.grade = g || null; store.set('records', R); } }

// ───────── 오답노트 ─────────
function notes() {
  const all = wrongItems();
  const subs = [...new Set(all.map(w => w.rec.subject))];
  const f = store.get('noteF', { s: '전체', st: 'due' }), td = today();
  if (f.s !== '전체' && !subs.includes(f.s)) f.s = '전체';
  const inSub = w => f.s === '전체' || w.rec.subject === f.s;
  const list = f.st === 'due' ? all.filter(w => inSub(w) && w.status === 'open' && w.due <= td).sort((a, b) => a.due.localeCompare(b.due))
    : f.st === 'open' ? all.filter(w => inSub(w) && w.status === 'open').sort((a, b) => a.due.localeCompare(b.due))
    : all.filter(w => inSub(w) && w.status === 'done').reverse();
  const dueAll = all.filter(w => w.status === 'open' && w.due <= td).length;
  const units = [...new Set(all.map(w => w.unit).filter(Boolean))];
  const openN = all.filter(w => w.status === 'open').length, doneN = all.length - openN;
  app.innerHTML = pageTitle('오답노트', '틀린 문항을 다시 풀고, 단원을 적어 두면 약한 곳이 보여요') +
  (all.length ? `
  <div class="seg"><button data-st="due" class="${f.st === 'due' ? 'on' : ''}">오늘 복습 ${dueAll}</button><button data-st="open" class="${f.st === 'open' ? 'on' : ''}">전체 ${openN}</button><button data-st="done" class="${f.st === 'done' ? 'on' : ''}">해결 ${doneN}</button></div>
  <div class="chips">${['전체', ...subs].map(s => `<button class="chipb ${s === f.s ? 'on' : ''}" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  <datalist id="units">${units.map(u => `<option value="${esc(u)}">`).join('')}</datalist>
  <div class="nlist">${list.length ? list.slice(0, 120).map(noteCard).join('') : `<div class="card empty"><p>${f.st === 'due' ? (openN ? '오늘 복습할 문항은 다 풀었어요. 다음 복습 날에 다시 보여 드릴게요.' : '다시 풀 문항이 없어요. 잘하고 있어요.') : f.st === 'open' ? '다시 풀 문항이 없어요. 잘하고 있어요.' : '아직 해결한 문항이 없어요.'}</p></div>`}</div>`
  : `<div class="card empty"><div class="emoji" aria-hidden="true">${icon('notes')}</div><p>시험을 치르고 채점하면 틀린 문항이 여기에 모여요.</p><button class="btn pri" data-go="setup">시험 보러 가기</button></div>`);
  $$('[data-st]').forEach(b => b.onclick = () => { f.st = b.dataset.st; store.set('noteF', f); notes(); });
  $$('[data-s]').forEach(b => b.onclick = () => { f.s = b.dataset.s; store.set('noteF', f); notes(); });
  $$('[data-tags]').forEach(el => renderTagPicker(el, el.dataset.tags));
  $$('.note').forEach(card => {
    const id = card.dataset.id, it = all.find(w => w.id === id);
    card.oninput = e => { if (e.target.name === 'unit') setNote(id, { unit: e.target.value.trim() }); if (e.target.name === 'memo') setNote(id, { memo: e.target.value }); };
    const photo = $('input[type=file]', card);
    photo.onchange = () => { $('.pname', card).textContent = photo.files[0] ? '사진을 골랐어요' : ''; };
    card.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.try || b.dataset.chk !== undefined) {
        const v = b.dataset.try ?? $('input[name=ans]', card).value.trim(); if (!v) return;
        const ok = sameAns(v, it.k);
        const gap = [1, 2, 4, 7][Math.min(it.tries, 3)];
        setNote(id, { tries: it.tries + 1, ...(ok ? { status: 'done', solved: today() } : { due: addDays(today(), gap) }) }); it.tries++;
        const res = $('.res', card); res.className = `res ${ok ? 'ok' : 'no'}`;
        res.innerHTML = ok ? '맞았어요. 해결로 옮겼어요.' : `아직이에요. 정답은 ${circ(it.k)}예요. 풀이를 메모해 두면 ${gap}일 뒤에 다시 보여 드릴게요.`;
        if (ok) { card.classList.add('solved'); setTimeout(() => document.body.dataset.view === 'notes' && notes(), 1200); }
      }
      if (b.dataset.toggle) { setNote(id, { status: it.status === 'open' ? 'done' : 'open' }); notes(); }
      if (b.dataset.ai) {
        let image = null;
        if (photo.files[0]) { try { image = await shrinkImage(photo.files[0]); } catch { return toast('사진을 읽지 못했어요'); } }
        const j = await askAI('explain', { subject: it.rec.subject, choice: it.rec.choice || '', q: it.q, mine: String(it.a), answer: String(it.k), unit: it.unit, memo: $('[name=memo]', card).value, ...IMG(image) }, b);
        if (j?.text) { setNote(id, { ai: j.text }); const o = $('.aiout', card); o.hidden = false; o.innerHTML = richQ(j.text); }
      }
      if (b.dataset.sim) {
        let image = null;
        if (photo.files[0]) { try { image = await shrinkImage(photo.files[0]); } catch { return toast('사진을 읽지 못했어요'); } }
        if (!image && !it.unit) return toast('문제 사진을 고르거나 단원을 적어 주면 비슷한 문제를 만들어 드려요');
        const j = await askAI('similar', { subject: it.rec.subject, choice: it.rec.choice || '', q: it.q, answer: String(it.k), unit: it.unit, short: !!it.short, ...IMG(image) }, b);
        if (j?.text) { setNote(id, { sim: j.text }); const o = $('.simout', card); o.hidden = false; o.innerHTML = richQ(j.text); }
      }
    };
  });
}
function noteCard(w) {
  const isNum = w.short || !/^[1-5]$/.test(String(w.k)), dd = dayDiff(w.due);
  return `<article class="card note ${w.status === 'open' ? (dd <= 0 ? 'is-due' : 'is-open') : 'is-done'}" data-id="${esc(w.id)}" style="--sc:${['var(--acc)', 'var(--navy)', 'var(--ok)', 'var(--warn)', 'var(--bad)'][[...String(w.rec.subject)].reduce((a, c) => a + c.charCodeAt(0), 0) % 5]}">
    <div class="nh"><span class="qn">${esc(w.q)}</span><div><b><i class="sdot" aria-hidden="true"></i>${esc(w.rec.subject)} ${esc(w.q)}번</b><small>${esc(w.rec.title)} · ${esc(w.rec.date)}${w.tries ? ` · ${w.tries}번 다시 풂` : ''}</small></div>${w.status === 'open' ? `<span class="due ${dd <= 0 ? 'now' : ''}">${dd < 0 ? '복습 밀림' : dd === 0 ? '오늘 복습' : `${dd}일 뒤`}</span>` : '<span class="due ok">해결</span>'}</div>
    ${w.status === 'open' ? `<div class="retry"><span class="muted">다시 풀어 보기</span>${isNum ? `<input name="ans" inputmode="numeric" placeholder="답 입력" aria-label="답"><button class="btn pri" data-chk="">확인</button>`
      : [1,2,3,4,5].map(v => `<button class="b s" data-try="${v}" aria-label="${v}번 선택">${v}</button>`).join('')}</div><p class="res"></p>`
      : `<p class="res ok">정답 ${circ(w.k)} · 처음 낸 답 ${circ(w.a)}</p>`}
    <div class="row"><label>단원 <input name="unit" list="units" value="${esc(w.unit)}" placeholder="예: 수열의 극한" maxlength="30"></label></div>
    <div class="tagbox" data-tags="${esc(w.id)}"></div>
    <label class="memo">메모 <textarea name="memo" rows="2" placeholder="왜 틀렸는지, 다음엔 어떻게 풀지" maxlength="400">${esc(w.memo)}</textarea></label>
    <div class="airow"><label class="btn file">${icon('camera')}문제 사진<input type="file" accept="image/*" capture="environment" hidden></label><span class="pname muted"></span><button class="btn ai" data-ai="1" title="사진을 고르면 단계별 풀이·핵심 개념·함정·연습 문제까지">${icon('spark')}마킹쌤 해설</button><button class="btn ai" data-sim="1">${icon('spark')}비슷한 문제</button></div>
    <div class="aiout" ${w.ai ? '' : 'hidden'}>${richQ(w.ai)}</div>
    <div class="aiout simout" ${w.sim ? '' : 'hidden'}>${richQ(w.sim)}</div>
    <button class="link" data-toggle="1">${w.status === 'open' ? '풀지 않고 해결로 옮기기' : '다시 풀 문항으로 되돌리기'}</button>
  </article>`;
}

// ───────── 공부: 순공 시간 + 오늘 할 일 ─────────
const STUDY_SUBS = ['국어', '수학', '영어', '한국사', '탐구', '기타'];
function askCardHTML() {
  return `<section class="card askcard">
    <div class="ch"><h3 class="mkh"><img src="${MK('base', 128)}" alt="" width="34" height="34">마킹쌤에게 물어보기</h3><select id="asksub" aria-label="과목">${STUDY_SUBS.map(s => `<option ${s === store.get('askSub', '수학') ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
    <textarea id="askq" rows="2" maxlength="600" placeholder="예: 조건부확률이랑 독립사건이 헷갈려요. 사진을 붙이면 그 문제를 풀어 드려요."></textarea>
    <div class="airow"><label class="btn file">${icon('camera')}사진<input type="file" id="askimg" accept="image/*" capture="environment" hidden></label><span class="muted" id="askname"></span><button class="btn ai" id="aiask">${icon('spark')}물어보기</button></div>
    <div class="aiout" id="askout" ${store.get('lastAsk', '') ? '' : 'hidden'}>${rich(store.get('lastAsk', ''))}</div>
  </section>`;
}
async function runPlan(btn) {
    const g = goalsData(), R = recs(), latest = {}; R.forEach(x => (latest[x.subject] = `${x.score}/${x.max}`));
    const weak = {}; wrongItems().filter(w => w.status === 'open').forEach(w => { const k = `${w.rec.subject}${w.unit ? ' · ' + w.unit : ''}`; weak[k] = (weak[k] || 0) + 1; });
    const wkBy = {}; studyLog().filter(x => dayDiff(x.date) > -7).forEach(x => (wkBy[x.subject] = Math.round(((wkBy[x.subject] || 0) + x.sec / 60))));
    const j = await askAI('plan', { dday: g.dday.date ? `${g.dday.label} D-${dayDiff(g.dday.date)}` : '', targets: g.targets, latest, weak: Object.entries(weak).sort((a, b) => b[1] - a[1]).slice(0, 8), week: wkBy, done: todayTodos().map(x => x.t) }, btn);
    if (!j?.items?.length) return 0;
    const items = j.items.slice(0, 8).map(x => ({ t: String(x.t || x.task || '').slice(0, 60), min: +x.min || 0, done: false })).filter(x => x.t);
    setTodayTodos([...todayTodos(), ...items]);
    const p = $('#plannote'); if (p && j.note) { p.hidden = false; p.innerHTML = rich(j.note); }
    return items.length;
}
function bindAsk() {
  $('#askimg').onchange = e => { $('#askname').textContent = e.target.files[0] ? '사진을 골랐어요' : ''; };
  $('#aiask').onclick = async e => {
    const question = $('#askq').value.trim(), f = $('#askimg').files[0], subject = $('#asksub').value; store.set('askSub', subject);
    if (!question && !f) return toast('궁금한 것을 적거나 문제 사진을 골라 주세요');
    let image = null; if (f) { try { image = await shrinkImage(f); } catch { return toast('사진을 읽지 못했어요'); } }
    const j = await askAI('ask', { subject, question, ...IMG(image) }, e.currentTarget);
    if (j?.text) { store.set('lastAsk', j.text); const o = $('#askout'); o.hidden = false; o.innerHTML = rich(j.text); }
  };
}
function study() {
  const r = store.get('studyRun', null), log = studyLog(), t = today();
  const subj = r?.subject || store.get('studySub', '수학');
  const todayBy = {}; log.filter(x => x.date === t).forEach(x => (todayBy[x.subject] = (todayBy[x.subject] || 0) + x.sec));
  const wk = week(), wmax = Math.max(1, ...wk.map(x => x.sec)), td = todayTodos();
  app.innerHTML = pageTitle('공부', '순공 시간을 재고, 오늘 할 일을 지워 나가요') + `
  <section class="two">
    <div class="card timerc">
      <div class="chips center">${STUDY_SUBS.map(s => `<button class="chipb ${s === subj ? 'on' : ''}" data-sub="${s}" ${r ? 'disabled' : ''}>${s}</button>`).join('')}</div>
      <div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="rt"/><circle cx="60" cy="60" r="52" class="rp" id="rp" pathLength="100"/></svg>
        <div><strong id="sw">00:00</strong><small>${r?.focus ? '25분 집중' : '스톱워치'}${r?.paused ? ' · 멈춤' : ''}</small></div></div>
      <div class="row center">
        ${!r ? `<button class="btn" id="focus">25분 집중</button><button class="btn pri" id="go">시작</button>`
        : `<button class="btn" id="pause">${r.paused ? '이어서' : '일시정지'}</button><button class="btn pri" id="save">끝내고 저장</button>`}
      </div>
      <label class="switch"><input type="checkbox" id="snz" ${store.get('studyNoise', false) ? 'checked' : ''}> 공부하는 동안 시험장 소리 켜기</label>
    </div>
    <div class="card">
      <div class="ch"><h3>오늘 할 일</h3>${aiBtn('aiplan', '마킹쌤 계획')}</div>
      <ul class="todo" id="todo">${td.map((x, i) => `<li class="${x.done ? 'done' : ''}"><button class="ck" data-i="${i}" aria-label="완료 표시"></button><span>${esc(x.t)}${x.min ? ` <small>${esc(x.min)}분</small>` : ''}</span><button class="x" data-del="${i}" aria-label="지우기">×</button></li>`).join('')}</ul>
      <form class="addrow" id="addtodo"><input name="t" maxlength="60" placeholder="예: 수학 기출 20문항" aria-label="할 일"><button class="btn">추가</button></form>
      <p class="aiout" id="plannote" hidden></p>
    </div>
  </section>
  <section class="quick fcentry"><button class="qa" data-go="cards">${icon('cards')}<b>암기 카드 · 오늘 ${fcDue().length}장</b><span>${fcData().cards.length ? `전체 ${fcData().cards.length}장 · 잊을 때쯤 다시 보여 드려요` : '단어·개념을 카드로 만들어 간격 반복으로 외워요'}</span></button></section>
  ${askCardHTML()}
  <section class="two">
    <div class="card">
      <div class="ch"><h3>오늘 순공 ${hm(studyToday())}</h3><button class="link" id="add">직접 추가</button></div>
      ${Object.keys(todayBy).length ? Object.entries(todayBy).sort((a, b) => b[1] - a[1]).map(([s, v]) => `<div class="goalrow"><span>${esc(s)}</span><div class="meter"><i style="width:${(v / Math.max(...Object.values(todayBy))) * 100}%"></i></div><b>${hm(v)}</b></div>`).join('') : '<p class="muted">오늘 기록이 아직 없어요.</p>'}
      ${log.length ? `<h3 class="mt">최근 기록</h3><div class="loglist">${log.slice(-5).reverse().map(x => `<div><span>${esc(x.date.slice(5))} · ${esc(x.subject)}</span><b>${hm(x.sec)}</b><button class="link danger" data-dl="${esc(x.id)}">지우기</button></div>`).join('')}</div>` : ''}
    </div>
    <div class="card"><h3>최근 7일</h3>
      <div class="bars">${wk.map(x => `<div class="barc" title="${hm(x.sec)}"><i style="height:${Math.round((x.sec / wmax) * 100)}%"></i><span>${'일월화수목금토'[x.d.getDay()]}</span></div>`).join('')}</div>
    </div>
  </section>`;
  $$('[data-sub]').forEach(b => b.onclick = () => { store.set('studySub', b.dataset.sub); study(); });
  const begin = focus => { if (focusRun()) return toast('시험장 소리의 집중 타이머가 돌고 있어요 · 먼저 끝내 주세요'); store.set('studyRun', { subject: subj, start: Date.now(), acc: 0, paused: false, focus }); bell('ready'); if (store.get('studyNoise', false)) noiseOn(); study(); };
  if (!r) { $('#go').onclick = () => begin(false); $('#focus').onclick = () => begin(true); }
  else {
    $('#pause').onclick = () => { const x = store.get('studyRun'); if (x.paused) { x.paused = false; x.start = Date.now(); } else { x.acc += (Date.now() - x.start) / 1000; x.paused = true; } store.set('studyRun', x); study(); };
    $('#save').onclick = () => saveStudy();
  }
  $('#snz').onchange = e => { store.set('studyNoise', e.target.checked); e.target.checked && r && !r.paused ? noiseOn() : stopNoise(); };
  $('#todo').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const list = todayTodos();
    if (b.dataset.i) list[b.dataset.i].done = !list[b.dataset.i].done; else if (b.dataset.del) list.splice(+b.dataset.del, 1);
    setTodayTodos(list); study();
  };
  $('#addtodo').onsubmit = e => { e.preventDefault(); const v = e.target.elements.t.value.trim(); if (!v) return; setTodayTodos([...todayTodos(), { t: v, done: false }]); study(); };
  $('#aiplan').onclick = async e => { if (await runPlan(e.currentTarget)) { const p0 = $('#plannote'), note = p0.innerHTML, hid = p0.hidden; study(); const p = $('#plannote'); p.hidden = hid; p.innerHTML = note; } };
  bindAsk();
  $('#add').onclick = () => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<form class="dlgbox form"><h3>순공 시간 직접 추가</h3><div class="row"><label>과목 <select name="s">${STUDY_SUBS.map(s => `<option>${s}</option>`).join('')}</select></label><label>분 <input name="m" type="number" min="1" max="720" value="30" inputmode="numeric"></label></div><div class="dlgact"><button type="button" class="btn" data-x>취소</button><button class="btn pri">추가</button></div></form>`;
    document.body.append(d);
    $('[data-x]', d).onclick = () => d.remove();
    $('form', d).onsubmit = e => { e.preventDefault(); const fd = new FormData(e.target); addStudy(fd.get('s'), (+fd.get('m') || 0) * 60); d.remove(); study(); };
  };
  $$('[data-dl]').forEach(b => b.onclick = async () => { if (await ask('이 공부 기록을 지울까요?', '지우기')) { store.set('study', studyLog().filter(x => String(x.id) !== b.dataset.dl)); study(); } });
  const upd = () => {
    const x = store.get('studyRun', null); if (!$('#sw')) return;
    const s = runningSec();
    if (x?.focus) { const left = 1500 - s; $('#sw').textContent = fmt(left); $('#rp').style.strokeDashoffset = 100 - Math.min(100, (s / 1500) * 100); if (left <= 0) { bell('end'); saveStudy(true); } }
    else { $('#sw').textContent = s >= 3600 ? `${Math.floor(s / 3600)}:${fmt(s % 3600)}` : fmt(s); $('#rp').style.strokeDashoffset = 100 - ((s % 3600) / 3600) * 100; }
  };
  if (sTick) clearInterval(sTick);
  sTick = setInterval(upd, 500); upd();
}
function noiseOn() { const lv = { ...(store.get('noiseLv', null) || NOISE_PRESETS.quiet) }; delete lv.name; nzStart(lv); }
function addStudy(subject, sec) { if (sec < 30) return; const l = studyLog(); l.push({ id: Date.now() + Math.random().toString(36).slice(2, 5), date: today(), subject, sec: Math.round(sec) }); store.set('study', l.slice(-2000)); }
function saveStudy(done) {
  const s = runningSec(), r = store.get('studyRun', null); if (!r) return;
  addStudy(r.subject, r.focus ? Math.min(1500, s) : s); store.set('studyRun', null); stopNoise();
  toast(s < 30 ? '30초보다 짧아서 저장하지 않았어요' : done ? '25분 집중 끝. 5분 쉬어 가세요' : `${r.subject} ${hm(s)} 저장했어요`);
  if (document.body.dataset.view === 'study') study();
}

// ───────── 암기 카드: 간격 반복 ─────────
const FC_MAX = 2000, FC_GR = ['다시', '어려움', '보통', '쉬움'];
const fcData = () => { const d = store.get('cards', null) || {}; return { decks: d.decks || [], cards: d.cards || [] }; };
const fcSave = d => store.set('cards', d);
let fcN = 0;
const fcId = () => Date.now().toString(36) + (fcN++).toString(36) + Math.random().toString(36).slice(2, 5);
const fcDue = (deck = '') => fcData().cards.filter(c => c.due <= today() && (!deck || c.deck === deck));
function fcGrade(c, g) { // 0 다시 · 1 어려움 · 2 보통 · 3 쉬움 (SM-2를 단순하게)
  let { ivl = 0, ease = 2.5, reps = 0, lapses = 0 } = c;
  if (g === 0) { ivl = 0; reps = 0; lapses++; ease -= .2; }
  else if (g === 1) { ivl = Math.max(1, Math.round(ivl * 1.2)); ease -= .15; reps++; }
  else if (g === 2) { ivl = !reps ? 1 : reps === 1 ? Math.max(3, ivl + 1) : Math.max(ivl + 1, Math.round(ivl * ease)); reps++; }
  else { ivl = !reps ? 3 : Math.max(ivl + 2, Math.round(ivl * ease * 1.3)); ease += .15; reps++; }
  ease = Math.round(Math.min(2.8, Math.max(1.3, ease)) * 100) / 100; ivl = Math.min(365, ivl);
  return { ...c, ivl, ease, reps, lapses, due: addDays(today(), ivl) };
}
function fcAdd(list, deck = '') {
  const d = fcData(), room = FC_MAX - d.cards.length;
  const add = list.map(x => ({ front: String(x.front || '').trim().slice(0, 200), back: String(x.back || '').trim().slice(0, 400) })).filter(x => x.front && x.back);
  if (add.length > room) toast(`카드는 ${FC_MAX}장까지 저장해요. ${Math.max(0, room)}장만 넣었어요`);
  const ok = add.slice(0, Math.max(0, room));
  d.cards.push(...ok.map(x => ({ id: fcId(), deck, ...x, due: today(), ivl: 0, ease: 2.5, reps: 0, lapses: 0 })));
  fcSave(d); return ok.length;
}
const fcIvl = n => (n ? `${n}일` : '오늘');
let fc = { deck: '', tab: 'study', q: null, i: 0, show: false, edit: '', ai: null, find: '' };
function openCards() { fc.q = null; fc.show = false; fc.edit = ''; cards(); }
function cards() {
  const d = fcData(); if (fc.deck && !d.decks.some(x => x.id === fc.deck)) fc.deck = '';
  const deck = fc.deck, dn = id => d.decks.find(x => x.id === id)?.name || '기본';
  const inDeck = d.cards.filter(c => !deck || c.deck === deck), due = inDeck.filter(c => c.due <= today());
  const deckOpts = sel => `<option value="">기본</option>${d.decks.map(x => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}`;
  let body = '';
  if (fc.tab === 'study') {
    if (!fc.q) { fc.q = due.map(c => c.id); fc.i = 0; fc.show = false; }
    while (fc.i < fc.q.length && !d.cards.some(c => c.id === fc.q[fc.i])) fc.q.splice(fc.i, 1);
    const cur = d.cards.find(c => c.id === fc.q[fc.i]);
    if (!inDeck.length) body = `<div class="card empty"><p>${deck ? '이 덱에 카드가 아직 없어요.' : '암기 카드가 아직 없어요. 외울 것을 카드로 만들면 잊어버릴 때쯤 다시 보여 드려요.'}</p><div class="row center"><button class="btn" data-ft="manage">직접 만들기</button>${aiBtn('fcgoai', '마킹쌤으로 만들기').replace('id="fcgoai"', 'data-ft="ai"')}</div></div>`;
    else if (!cur) {
      const next = inDeck.map(c => c.due).filter(x => x > today()).sort()[0];
      body = `<div class="card empty fcdone">${fc.q.length ? `<h3>오늘 복습 끝! ${new Set(fc.q).size}장</h3>` : '<h3>오늘 복습할 카드가 없어요</h3>'}<p class="muted">${next ? `다음 복습은 ${esc(next.slice(5).replace('-', '/'))} (${dayDiff(next)}일 뒤)` : ''}</p>${due.length ? '<button class="btn pri" id="fcagain">남은 카드 다시 보기</button>' : ''}</div>`;
    } else body = `<div class="card fccard">
      <div class="ch"><span class="muted">${fc.i + 1} / ${fc.q.length}</span><span class="muted">${esc(dn(cur.deck))}${cur.lapses ? ` · 틀린 ${cur.lapses}번` : ''}</span></div>
      <div class="meter"><i style="width:${Math.round((fc.i / fc.q.length) * 100)}%"></i></div>
      <button class="fcface ${fc.show ? 'on' : ''}" id="fcflip" aria-live="polite"><span class="fcq">${rich(cur.front)}</span>${fc.show ? `<span class="fca">${rich(cur.back)}</span>` : '<span class="muted">눌러서 답 보기 · Space</span>'}</button>
      ${fc.show ? `<div class="fcbtns">${FC_GR.map((l, g) => `<button class="btn ${g === 2 ? 'pri' : ''}" data-g="${g}">${l}<small>${fcIvl(fcGrade(cur, g).ivl)}</small></button>`).join('')}</div><p class="muted center">키보드 1~4로도 고를 수 있어요</p>` : ''}
    </div>`;
  } else if (fc.tab === 'manage') {
    const f = fc.find.trim().toLowerCase(), list = inDeck.filter(c => !f || (c.front + ' ' + c.back).toLowerCase().includes(f)).reverse();
    body = `<section class="two">
      <form class="card form" id="fcadd"><h3>카드 추가</h3>
        <label>앞면 <textarea name="front" rows="2" maxlength="200" placeholder="예: photosynthesis"></textarea></label>
        <label>뒷면 <textarea name="back" rows="2" maxlength="400" placeholder="예: 광합성 · Plants use photosynthesis."></textarea></label>
        <div class="row"><label>덱 <select name="deck">${deckOpts(deck)}</select></label><button class="btn pri">추가</button></div>
      </form>
      <form class="card form" id="fcbulk"><h3>한 번에 붙여 넣기</h3><p class="muted">한 줄에 한 장씩, "앞 | 뒤" 또는 탭으로 나눠 주세요. 엑셀에서 두 칸을 복사해도 돼요.</p>
        <textarea name="t" rows="5" maxlength="30000" placeholder="abandon | 버리다&#10;mitochondria | 세포의 에너지 공장"></textarea>
        <div class="row"><label>덱 <select name="deck">${deckOpts(deck)}</select></label><button class="btn">모두 추가</button></div>
      </form>
    </section>
    <section class="card"><div class="ch"><h3>카드 ${inDeck.length}장</h3>${deck ? '<button class="link danger" id="fcdeldeck">이 덱 지우기</button>' : ''}</div>
      ${inDeck.length > 8 ? `<input type="search" id="fcfind" placeholder="카드 찾기" value="${esc(fc.find)}" aria-label="카드 찾기">` : ''}
      <ul class="fclist">${list.slice(0, 200).map(c => fc.edit === c.id
        ? `<li class="fcedit"><form class="form" data-sv="${c.id}"><textarea name="front" rows="2" maxlength="200">${esc(c.front)}</textarea><textarea name="back" rows="2" maxlength="400">${esc(c.back)}</textarea><div class="row"><select name="deck" aria-label="덱">${deckOpts(c.deck)}</select><button type="button" class="btn" data-cx>취소</button><button class="btn pri">저장</button></div></form></li>`
        : `<li><div><b>${esc(c.front)}</b><span>${esc(c.back)}</span><small class="muted">${esc(dn(c.deck))} · 다음 ${c.due <= today() ? '오늘' : esc(c.due.slice(5))}${c.reps ? ` · ${c.ivl}일 간격` : ''}</small></div><button class="link" data-ed="${c.id}">고치기</button><button class="link danger" data-del="${c.id}">지우기</button></li>`).join('')}</ul>
      ${list.length > 200 ? `<p class="muted">최근 200장만 보여요. 찾기로 좁혀 보세요.</p>` : !inDeck.length ? '<p class="muted">아직 카드가 없어요.</p>' : ''}
    </section>`;
  } else {
    body = `<section class="card">
      <div class="ch"><h3>마킹쌤 카드 만들기</h3><span class="muted">오늘 마킹쌤 ${aiLeft()}번 남음</span></div>
      <p class="muted">교과서 정리, 단어장, 필기를 붙여 넣으면 질문과 답 카드로 바꿔 드려요. 한 번에 15장까지, 같은 글은 저장해 둔 결과를 다시 써요.</p>
      <div class="row"><label>과목 <select id="fcsub">${STUDY_SUBS.map(s => `<option ${s === store.get('fcSub', '영어') ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label>넣을 덱 <select id="fcaideck">${deckOpts(deck)}</select></label></div>
      <textarea id="fctext" rows="7" maxlength="1500" placeholder="예: 영어 단어 목록, 한국사 연표, 생명과학 개념 정리">${esc(store.get('fcDraft', ''))}</textarea>
      <div class="airow"><span class="muted" id="fclen">${store.get('fcDraft', '').length}/1500</span>${aiBtn('fcai', '카드 만들기')}</div>
      ${fc.ai ? `<div class="aiout fcprev"><div class="ch"><h3>미리 보기 ${fc.ai.length}장</h3><button class="link" id="fcall">모두 선택/해제</button></div>
        <ul class="fclist">${fc.ai.map((c, i) => `<li><label class="fcpick"><input type="checkbox" data-pk="${i}" checked><span><b>${esc(c.front)}</b><span>${esc(c.back)}</span></span></label></li>`).join('')}</ul>
        <div class="row"><button class="btn" id="fcdrop">버리기</button><button class="btn pri" id="fcput">고른 카드 추가</button></div></div>` : ''}
    </section>`;
  }
  app.innerHTML = pageTitle('암기 카드', `오늘 복습 ${due.length}장 · ${deck ? esc(dn(deck)) + ' ' : '전체 '}${inDeck.length}장`, `<button class="btn" data-go="study">공부로</button>`) + `
  <div class="chips fcdeck"><button class="chipb ${!deck ? 'on' : ''}" data-dk="">전체</button>${d.decks.map(x => `<button class="chipb ${x.id === deck ? 'on' : ''}" data-dk="${x.id}">${esc(x.name)}</button>`).join('')}<button class="chipb" id="fcnew">+ 새 덱</button></div>
  <div class="seg"><button data-ft="study" class="${fc.tab === 'study' ? 'on' : ''}">오늘 복습 ${due.length}</button><button data-ft="manage" class="${fc.tab === 'manage' ? 'on' : ''}">카드 관리</button><button data-ft="ai" class="${fc.tab === 'ai' ? 'on' : ''}">마킹쌤 만들기</button></div>
  ${body}`;
  const reset = () => { fc.q = null; fc.edit = ''; cards(); };
  $$('[data-dk]').forEach(b => b.onclick = () => { fc.deck = b.dataset.dk; reset(); });
  $$('[data-ft]').forEach(b => b.onclick = () => { fc.tab = b.dataset.ft; reset(); });
  $('#fcnew').onclick = () => {
    const dl = document.createElement('div'); dl.className = 'dlg';
    dl.innerHTML = `<form class="dlgbox form"><h3>새 덱 만들기</h3><input name="n" maxlength="20" placeholder="예: 영단어 Day 1" aria-label="덱 이름"><div class="dlgact"><button type="button" class="btn" data-x>취소</button><button class="btn pri">만들기</button></div></form>`;
    document.body.append(dl); $('input', dl).focus();
    $('[data-x]', dl).onclick = () => dl.remove();
    $('form', dl).onsubmit = e => {
      e.preventDefault(); const n = e.target.elements.n.value.trim(); if (!n) return toast('덱 이름을 적어 주세요');
      const x = fcData(); if (x.decks.length >= 50) return toast('덱은 50개까지 만들 수 있어요');
      const id = fcId(); x.decks.push({ id, name: n.slice(0, 20) }); fcSave(x); dl.remove(); fc.deck = id; reset();
    };
  };
  if (fc.tab === 'study') {
    $('#fcflip') && ($('#fcflip').onclick = () => { fc.show = !fc.show; cards(); });
    $('#fcagain') && ($('#fcagain').onclick = () => { fc.q = null; cards(); });
    $$('[data-g]').forEach(b => b.onclick = () => {
      const x = fcData(), k = x.cards.findIndex(c => c.id === fc.q[fc.i]); if (k < 0) return;
      const g = +b.dataset.g; x.cards[k] = fcGrade(x.cards[k], g); fcSave(x);
      if (g === 0) fc.q.push(x.cards[k].id);
      fc.i++; fc.show = false; cards();
      if (fc.i >= fc.q.length) toast('오늘 복습을 다 했어요');
    });
  } else if (fc.tab === 'manage') {
    $('#fcadd').onsubmit = e => {
      e.preventDefault(); const el = e.target.elements;
      if (!el.front.value.trim() || !el.back.value.trim()) return toast('앞면과 뒷면을 모두 적어 주세요');
      if (fcAdd([{ front: el.front.value, back: el.back.value }], el.deck.value)) { toast('카드를 추가했어요'); fc.q = null; cards(); $('#fcadd textarea')?.focus(); }
    };
    $('#fcbulk').onsubmit = e => {
      e.preventDefault(); let skip = 0;
      const rows = e.target.elements.t.value.split(/\r?\n/).filter(l => l.trim()).map(l => {
        const m = l.includes('\t') ? l.split('\t') : l.split('|');
        if (m.length < 2) { skip++; return null; }
        return { front: m[0], back: m.slice(1).join(l.includes('\t') ? ' ' : '|') };
      }).filter(Boolean);
      if (!rows.length) return toast('한 줄에 "앞 | 뒤" 형식으로 붙여 넣어 주세요');
      const n = fcAdd(rows, e.target.elements.deck.value); fc.q = null; cards();
      toast(`${n}장 추가했어요${skip ? ` · ${skip}줄은 형식이 달라 건너뛰었어요` : ''}`);
    };
    const ff = $('#fcfind'); if (ff) ff.oninput = () => { fc.find = ff.value; const p = ff.selectionStart; cards(); const g = $('#fcfind'); g?.focus(); try { g?.setSelectionRange(p, p); } catch {} };
    $$('[data-ed]').forEach(b => b.onclick = () => { fc.edit = b.dataset.ed; cards(); });
    $$('[data-cx]').forEach(b => b.onclick = () => { fc.edit = ''; cards(); });
    $$('[data-sv]').forEach(f => f.onsubmit = e => {
      e.preventDefault(); const el = f.elements, fr = el.front.value.trim().slice(0, 200), bk = el.back.value.trim().slice(0, 400);
      if (!fr || !bk) return toast('앞면과 뒷면을 모두 적어 주세요');
      const x = fcData(), c = x.cards.find(c => c.id === f.dataset.sv); if (c) { c.front = fr; c.back = bk; c.deck = el.deck.value; fcSave(x); }
      fc.edit = ''; cards();
    });
    $$('[data-del]').forEach(b => b.onclick = async () => {
      if (!(await ask('이 카드를 지울까요?', '지우기'))) return;
      const x = fcData(); x.cards = x.cards.filter(c => c.id !== b.dataset.del); fcSave(x); cards();
    });
    $('#fcdeldeck') && ($('#fcdeldeck').onclick = async () => {
      const n = inDeck.length; if (!(await ask(`"${dn(deck)}" 덱${n ? `과 카드 ${n}장` : ''}을 지울까요?`, '지우기'))) return;
      const x = fcData(); x.decks = x.decks.filter(k => k.id !== deck); x.cards = x.cards.filter(c => c.deck !== deck); fcSave(x); fc.deck = ''; reset();
    });
  } else {
    const ta = $('#fctext');
    ta.oninput = () => { store.set('fcDraft', ta.value); $('#fclen').textContent = `${ta.value.length}/1500`; };
    $('#fcai').onclick = async e => {
      const text = ta.value.trim().slice(0, 1500), subject = $('#fcsub').value; store.set('fcSub', subject);
      if (text.length < 10) return toast('카드로 만들 내용을 조금 더 붙여 넣어 주세요');
      const j = await askAI('cards', { subject, text }, e.currentTarget);
      if (j?.cards?.length) { fc.ai = j.cards.slice(0, 15).map(c => ({ front: String(c.front || '').slice(0, 200), back: String(c.back || '').slice(0, 400) })).filter(c => c.front && c.back); cards(); }
      else if (j) toast('마킹쌤이 카드를 만들지 못했어요');
    };
    if (fc.ai) {
      $('#fcall').onclick = () => { const bs = $$('[data-pk]'), on = bs.some(b => !b.checked); bs.forEach(b => (b.checked = on)); };
      $('#fcdrop').onclick = () => { fc.ai = null; cards(); };
      $('#fcput').onclick = () => {
        const pick = $$('[data-pk]').filter(b => b.checked).map(b => fc.ai[+b.dataset.pk]);
        if (!pick.length) return toast('추가할 카드를 골라 주세요');
        const n = fcAdd(pick, $('#fcaideck').value); fc.ai = null; fc.tab = 'study'; fc.q = null; cards(); toast(`마킹쌤 카드 ${n}장을 추가했어요`);
      };
    }
  }
}
document.addEventListener('keydown', e => {
  if (document.body.dataset.view !== 'cards' || fc.tab !== 'study' || e.target.matches?.('input,select,textarea,[contenteditable]') || $('.dlg') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ' && $('#fcflip') && !fc.show) { e.preventDefault(); $('#fcflip').click(); }
  else if (/^[1-4]$/.test(e.key) && fc.show) { const b = $(`[data-g="${+e.key - 1}"]`); if (b) { e.preventDefault(); b.click(); } }
});

// ───────── 분석 ─────────
function records() {
  const R = recs(), subs = [...new Set(R.map(r => r.subject))];
  let pick = store.get('recPick', subs[0] || '');
  if (!subs.includes(pick)) pick = subs[0] || '';
  if (!R.length) {
    app.innerHTML = pageTitle('분석') + `<div class="card empty"><p>시험을 한 번 치르면 점수 흐름과 약한 구간을 분석해 드려요.</p><button class="btn pri" data-go="setup">시험 보러 가기</button></div>` + backupCard();
    return bindBackup();
  }
  const rs = R.filter(r => r.subject === pick), tgt = goalsData().targets[pick];
  const avg = Math.round((rs.reduce((a, r) => a + r.score, 0) / rs.length) * 10) / 10, best = Math.max(...rs.map(r => r.score));
  const total = rs[rs.length - 1].total, bins = [];
  for (let s = 1; s <= total; s += 10) { const e = Math.min(total, s + 9); let wrong = 0; rs.forEach(r => r.wrong.forEach(w => w.q >= s && w.q <= e && wrong++)); bins.push({ s, e, rate: wrong / ((e - s + 1) * rs.length) }); }
  const worst = bins.slice().sort((a, b) => b.rate - a.rate)[0];
  const unitCount = {}; wrongItems().filter(w => w.rec.subject === pick && w.unit).forEach(w => (unitCount[w.unit] = (unitCount[w.unit] || 0) + 1));
  const units = Object.entries(unitCount).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const avgUsed = Math.round(rs.reduce((a, r) => a + (r.used || 0), 0) / rs.length);
  const tip = [worst && worst.rate > 0 ? `${worst.s}~${worst.e}번 구간에서 가장 많이 틀려요 (오답률 ${Math.round(worst.rate * 100)}%).` : '', units[0] ? `오답노트에서 가장 많이 나온 단원은 "${esc(units[0][0])}"예요.` : '틀린 문항에 단원을 적어 두면 약한 단원도 찾아 드려요.'].filter(Boolean).join(' ');
  app.innerHTML = pageTitle('분석', '과목별 점수 흐름과 약한 곳') + `
  <div class="chips">${subs.map(s => `<button class="chipb ${s === pick ? 'on' : ''}" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  <section class="grid4">
    <div class="tile"><span>응시</span><b>${rs.length}<small>회</small></b></div>
    <div class="tile"><span>평균</span><b>${avg}</b></div>
    <div class="tile"><span>최고</span><b>${best}</b></div>
    <div class="tile"><span>평균 소요</span><b>${fmt(avgUsed)}</b></div>
  </section>
  <div class="card insight"><div class="ch"><b>한 줄 진단</b>${aiBtn('aidx', '마킹쌤 진단')}</div><p>${tip}</p><div class="aiout" id="dxout" hidden></div></div>
  <div class="card insight aiwp"><div class="ch"><b>취약 단원 · 다음 시험 전략</b>${aiBtn('aiwp', '마킹쌤 전략 짜기')}</div><p class="muted">과목별 점수 흐름과 구간 오답률로 약한 곳 순위와 시험까지 날짜별 계획을 짜 드려요 · 오늘 마킹쌤 ${aiLeft()}번 남음</p><div class="aiout" id="wpout" hidden></div></div>
  <section class="two">
    <div class="card"><div class="ch"><h3>점수 흐름</h3>${tgt ? `<span class="muted">목표 ${tgt}점</span>` : `<button class="link" data-go="goals">목표 정하기</button>`}</div>${chart(rs, tgt)}</div>
    <div class="card"><h3>문항 구간별 오답률</h3>${bins.map(b => `<div class="goalrow"><span>${b.s}~${b.e}번</span><div class="meter warn"><i style="width:${Math.round(b.rate * 100)}%"></i></div><b>${Math.round(b.rate * 100)}%</b></div>`).join('')}
      <h3 class="mt">약한 단원</h3>${units.length ? units.map(([u, n]) => `<div class="goalrow"><span>${esc(u)}</span><div class="meter warn"><i style="width:${(n / units[0][1]) * 100}%"></i></div><b>${n}</b></div>`).join('') : '<p class="muted">오답노트에서 단원을 적으면 여기에 모여요.</p>'}</div>
  </section>
  <section class="two">
    <div class="card"><h3>번호별 오답 지도</h3><div id="heat"></div></div>
    <div class="card"><div class="ch"><h3>오답 유형</h3>${aiBtn('aimis', '마킹쌤 오답 원인')}</div><div id="tagst"></div><div class="aiout" id="misout" hidden></div></div>
  </section>
  <button class="card rlink" data-go="report"><b>종합 성적 리포트</b><span>과목별 흐름, 자주 틀리는 구간, 옮겨 적기 손실, 다음 시험 할 일을 A4 한 장으로${isPlus() ? '' : ' · 플러스'}</span></button>
  <div class="rcprint"><div class="ch"><h3 class="mt">모의고사 성적표</h3><button class="btn" id="rcpr">${icon('print')}인쇄</button></div><div id="rcard"></div></div>
  <h3 class="mt">시험 기록</h3>
  <div class="nlist">${rs.slice().reverse().map(r => `
    <details class="card rec"><summary><span>${esc(r.date)}</span><b>${esc(r.title)}${typeof r.memo === 'string' && r.memo ? ' <i class="memodot" title="메모 있음" aria-label="메모 있음"></i>' : ''}</b><strong>${esc(r.score)}<small>/${esc(r.max)}</small></strong></summary>
    <p class="muted">${esc(r.right)}/${esc(r.total)} 맞음 · ${fmt(r.used)}${gradeOf(r) ? ` · ${esc(gradeOf(r))}등급` : ''}${r.choice ? ` · ${esc(r.choice)}` : ''}</p>
    ${typeof r.memo === 'string' && r.memo ? `<p class="rmemo-v">메모 · ${esc(r.memo)}</p>` : ''}
    ${r.wrong.length ? `<p class="wl">틀린 번호 ${esc(r.wrong.map(w => w.q).join(', '))}</p><button class="btn ai sm" data-reflect="${esc(r.id)}">${icon('spark')}마킹쌤 복기 질문</button><div class="aiout reflect" data-rflout="${esc(r.id)}" hidden></div>` : ''}
    <div data-cut="${esc(r.id)}"></div>
    <button class="link danger" data-del="${esc(r.id)}">기록 지우기</button></details>`).join('')}</div>` + backupCard();
  renderHeatmap($('#heat'), R, pick); renderTagStats($('#tagst'), pick, R); renderReportCard($('#rcard'), R);
  $('#rcpr').onclick = () => { document.body.classList.add('printing-report'); try { window.print(); } catch { toast('이 화면에서는 인쇄가 막혀 있어요. 웹사이트에서 열어 인쇄해 주세요'); } setTimeout(() => document.body.classList.remove('printing-report'), 500); };
  $$('[data-cut]').forEach(el => { const r = rs.find(x => String(x.id) === el.dataset.cut); if (r) renderCutEditor(el, r, g => { setGrade(r.id, g); records(); }); });
  $$('[data-s]').forEach(b => b.onclick = () => { store.set('recPick', b.dataset.s); records(); });
  $$('[data-reflect]').forEach(b => { const r = rs.find(x => String(x.id) === b.dataset.reflect); if (r) bindReflect(b, [...document.querySelectorAll('[data-rflout]')].find(o => o.dataset.rflout === String(r.id)), r); });
  $$('[data-del]').forEach(b => b.onclick = async () => { if (await ask('이 시험 기록을 지울까요? 이 시험의 오답노트도 함께 사라져요.', '지우기')) { const dl = store.get('deleted', []); store.set('deleted', (Array.isArray(dl) ? dl : []).concat(b.dataset.del).slice(-500)); store.set('records', recs().filter(r => String(r.id) !== b.dataset.del)); records(); } });
  $('#aidx').onclick = async e => {
    const j = await askAI('diagnose', { subject: pick, scores: rs.slice(-10).map(r => `${r.date} ${r.score}/${r.max} (${fmt(r.used)})`), target: tgt || null, bins: bins.map(b => `${b.s}~${b.e}번 ${Math.round(b.rate * 100)}%`), units, study: hm(week().reduce((a, x) => a + x.sec, 0)) }, e.currentTarget);
    if (j?.text) { const o = $('#dxout'); o.hidden = false; o.innerHTML = rich(j.text); }
  };
  $('#aimis').onclick = async e => {
    const j = await askAI('mistakes', mistakesPayload(R), e.currentTarget);
    if (j?.text) { const o = $('#misout'); o.hidden = false; o.innerHTML = rich(j.text); }
  };
  $('#aiwp').onclick = async e => {
    const j = await askAI('weakplan', weakplanPayload(R), e.currentTarget);
    if (j?.text) { const o = $('#wpout'); o.hidden = false; o.innerHTML = rich(j.text); }
  };
  bindBackup();
}
// AI 오답 원인 분석 · 취약 단원 전략에 보낼 기록 (이름·학교 같은 개인 정보는 넣지 않아요)
const pct = r => Math.round(Math.min(100, (r.score / (r.max || 100)) * 100));
const bySubject = R => { const m = {}; R.forEach(r => (m[r.subject] ||= []).push(r)); return m; };
function mistakesPayload(R) {
  const { counts } = tagCounts('전체', R), m = bySubject(R);
  return {
    tags: Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0)),
    wrong: Object.fromEntries(Object.entries(m).slice(0, 8).map(([s, l]) => [s, l.slice(-3).map(r => `${r.date}: ${r.wrong.map(w => w.q).slice(0, 30).join(',') || '없음'}`)])),
    scores: R.slice(-10).map(r => `${r.date} ${r.subject} ${r.score}/${r.max}`),
  };
}
function weakplanPayload(R) {
  const m = bySubject(R), g = goalsData(), nx = nextExam();
  const subjects = Object.entries(m).slice(0, 8).map(([s, l]) => { const last = l.slice(-5).map(pct); return { 과목: s, 최근: last.map(p => p + '%'), 흐름: last.length > 1 ? `${last[last.length - 1] - last[0] >= 0 ? '+' : ''}${last[last.length - 1] - last[0]}%p` : '-', ...(g.targets[s] ? { 목표: g.targets[s] } : {}) }; });
  const bins = Object.fromEntries(Object.entries(m).slice(0, 8).map(([s, l]) => { const rs = l.slice(-10), total = Math.max(...rs.map(r => r.total)), out = [];
    for (let a = 1; a <= total; a += 10) { const b = Math.min(total, a + 9); let w = 0, n = 0; rs.forEach(r => { if (r.total >= a) { n += Math.min(b, r.total) - a + 1; r.wrong.forEach(x => x.q >= a && x.q <= b && w++); } }); out.push(`${a}~${b}번 ${n ? Math.round((w / n) * 100) : 0}%`); }
    return [s, out]; }));
  const days = nx ? nx.dday : g.dday.date && dayDiff(g.dday.date) >= 0 ? dayDiff(g.dday.date) : null;
  return { subjects, bins, days, exam: nx ? String(nx.name).slice(0, 30) : g.dday.date ? g.dday.label : '' };
}
const backupCard = () => `<div class="card tools"><span class="muted">기록은 이 기기에만 있어요.</span><div class="row"><button class="btn" id="exp">백업 파일 저장</button><button class="btn" id="cp">백업 복사</button><label class="btn file">불러오기<input type="file" id="imp" accept=".json,application/json" hidden></label></div></div>`;
function bindBackup() {
  const data = () => JSON.stringify({ v: 2, records: recs(), notes: store.get('notes', {}), study: studyLog(), goals: goalsData(), todos: todos(), ...exportStats() });
  $('#exp').onclick = () => { try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data()], { type: 'application/json' })); a.download = `markingday-${today()}.json`; a.click(); } catch { toast('이 화면에서는 파일 저장이 막혀 있어요. 백업 복사를 써 주세요'); } };
  $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(data()); toast('백업을 복사했어요. 메모 앱에 붙여 넣어 두세요'); } catch { toast('이 화면에서는 복사가 막혀 있어요'); } };
  $('#imp').onchange = async e => {
    try {
      const d = JSON.parse(await e.target.files[0].text()), inR = Array.isArray(d) ? d : d?.records;
      if (!Array.isArray(inR)) throw 0;
      // 백업 파일은 그대로 믿지 않아요: 형식이 맞는 줄만 받고, 숫자·글자로 바꾸고, 길이를 잘라요
      const S = (v, n = 60) => String(v ?? '').slice(0, n), key = v => (typeof v === 'string' || typeof v === 'number') && String(v) !== '';
      const ids = new Set(recs().map(r => String(r.id)));
      const inRecs = inR.filter(r => isObj(r) && key(r.id) && !ids.has(String(r.id)) && ids.add(String(r.id))).map(r => ({
        id: S(r.id, 40), date: isDay(r.date) ? r.date : today(), type: r.type === 'naesin' ? 'naesin' : 'suneung', title: S(r.title, 40), subject: S(r.subject || '기타', 30), choice: key(r.choice) ? S(r.choice, 30) : null,
        score: num(r.score), max: num(r.max) || 100, right: num(r.right), total: Math.min(200, Math.max(0, Math.round(num(r.total)))), grade: Math.round(num(r.grade)) || null, used: num(r.used), edits: num(r.edits),
        wrong: (Array.isArray(r.wrong) ? r.wrong : []).filter(w => isObj(w) && key(w.q) && Number.isInteger(+w.q) && +w.q > 0).slice(0, 200).map(w => ({ q: +w.q, a: S(w.a, 12) || '-', k: S(w.k, 12) || '?', ...(w.s != null ? { s: !!w.s } : {}) })),
        ...(typeof r.memo === 'string' && r.memo.trim() ? { memo: S(r.memo.trim(), 120), ...(num(r.memoAt) > 0 ? { memoAt: num(r.memoAt) } : {}) } : {}),
        pace: Array.isArray(r.pace) ? r.pace.filter(isObj).slice(0, 20).map(p => ({ s: num(p.s), e: num(p.e), sec: p.sec == null ? null : num(p.sec) })) : null }));
      store.set('records', recs().concat(inRecs));
      if (isObj(d.notes)) {
        const add = {}, cur = store.get('notes', {});
        for (const [k, v] of Object.entries(d.notes)) if (isObj(v) && k.length <= 80) add[k] = { status: v.status === 'done' ? 'done' : 'open', unit: S(v.unit, 30), memo: S(v.memo, 400), tries: Math.max(0, Math.round(num(v.tries))), ai: S(v.ai, 6000), sim: S(v.sim, 6000), tags: cleanTags(v.tags), ...(isDay(v.due) ? { due: v.due } : {}), ...(isDay(v.solved) ? { solved: v.solved } : {}) };
        store.set('notes', { ...add, ...(isObj(cur) ? cur : {}) });
      }
      if (Array.isArray(d.study)) {
        const sid = new Set(studyLog().map(x => String(x.id)));
        const add = d.study.filter(x => isObj(x) && isDay(x.date) && num(x.sec) > 0).map(x => ({ id: S(key(x.id) ? x.id : Math.random().toString(36).slice(2), 40), date: x.date, subject: S(x.subject || '기타', 20), sec: Math.min(86400, Math.round(num(x.sec))) })).filter(x => !sid.has(x.id) && sid.add(x.id));
        store.set('study', studyLog().concat(add).slice(-2000));
      }
      if (isObj(d.goals) && !goalsData().dday.date) {
        const dd = isObj(d.goals.dday) ? d.goals.dday : {}, tg = isObj(d.goals.targets) ? d.goals.targets : {};
        store.set('goals', { dday: { label: S(dd.label ?? '수능', 16), date: isDay(dd.date) ? dd.date : '' }, targets: Object.fromEntries(Object.entries(tg).filter(([k, v]) => k.length <= 30 && key(v) && Number.isFinite(+v)).map(([k, v]) => [k, Math.min(1000, Math.max(0, +v))])) });
      }
      if (isObj(d.todos)) {
        const t = todos();
        for (const [k, l] of Object.entries(d.todos)) {
          if (!isDay(k) || !Array.isArray(l) || (Array.isArray(t[k]) && t[k].length)) continue;
          const v = l.filter(x => isObj(x) && String(x.t ?? '').trim()).slice(0, 50).map(x => ({ t: S(x.t).trim(), done: !!x.done, ...(num(x.min) > 0 ? { min: Math.min(600, Math.round(num(x.min))) } : {}) }));
          if (v.length) t[k] = v;
        }
        const keys = Object.keys(t).sort(); while (keys.length > 60) delete t[keys.shift()]; store.set('todos', t);
      }
      try { importStats(d); } catch {}
      toast('불러왔어요'); records();
    } catch { toast('백업 파일을 읽지 못했어요'); }
  };
}
function chart(rs, tgt) {
  if (rs.length < 2) return `<p class="muted">기록이 두 번 이상 쌓이면 그래프가 그려져요.</p>`;
  const W = 340, H = 170, L = 30, T = 18, B = 24, max = rs[0].max, n = rs.length;
  const x = i => L + (i * (W - L - 14)) / (n - 1), y = v => T + (1 - v / max) * (H - T - B);
  const pts = rs.map((r, i) => `${x(i)},${y(r.score)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="점수 흐름">
    ${[0, .5, 1].map(f => `<line x1="${L}" x2="${W - 6}" y1="${y(max * f)}" y2="${y(max * f)}" class="grid"/><text x="${L - 6}" y="${y(max * f) + 4}" text-anchor="end">${max * f}</text>`).join('')}
    ${tgt ? `<line x1="${L}" x2="${W - 6}" y1="${y(tgt)}" y2="${y(tgt)}" class="tgt"/>` : ''}
    <polygon points="${L},${y(0)} ${pts} ${x(n - 1)},${y(0)}" class="area"/>
    <polyline points="${pts}" class="line"/>
    ${rs.map((r, i) => `<circle cx="${x(i)}" cy="${y(r.score)}" r="3.5" class="dot"/>${n <= 8 || i === n - 1 ? `<text x="${x(i)}" y="${y(r.score) - 9}" text-anchor="middle" class="val">${esc(r.score)}</text>` : ''}`).join('')}
  </svg>`;
}

// ───────── 시험장 소리 · 집중 타이머 ─────────
// 진행 중인 집중 타이머는 store 'focus' = { start, end, min, ramp, sub } (다른 화면에 다녀와도 이어져요)
const focusRun = () => { const f = store.get('focus', null); return isObj(f) && Number.isFinite(+f.end) && Number.isFinite(+f.start) ? f : null; };
const rampStep = f => Math.min(5, 1 + Math.floor(((Date.now() - f.start) / Math.max(1, f.end - f.start)) * 5));
function endFocus(done) {
  const f = focusRun(); if (!f) return 0;
  const sec = Math.max(0, (Math.min(Date.now(), f.end) - f.start) / 1000);
  store.set('focus', null); if (fTick) { clearInterval(fTick); fTick = null; }
  addStudy(f.sub || '기타', sec);
  if (done) bell('end');
  if (document.body.dataset.view === 'noise') { stopNoise(); keepAwake(false); }
  toast(sec < 30 ? '30초보다 짧아서 기록하지 않았어요' : done ? `${f.min}분 집중 끝 · 순공 ${hm(sec)} 기록했어요` : `순공 ${hm(sec)} 기록했어요`);
  return sec;
}
// 다른 화면에 있는 동안 시간이 다 됐으면 끝난 것으로 기록해요
function focusCheck() { const f = focusRun(); if (f && Date.now() >= f.end) endFocus(true); }
function noise() {
  const lv = store.get('noiseLv', { ...NOISE_PRESETS.normal }); delete lv.name;
  const fc = { min: 50, ramp: false, sub: '기타', ...store.get('focusCfg', {}) };
  if (![25, 50, 80, 100].includes(fc.min)) fc.min = 50;
  const f = focusRun();
  let on = !!f;
  app.innerHTML = head('시험장 소리') + `
  <div class="card focusc">
    <div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="rt"/><circle cx="60" cy="60" r="52" class="rp" id="frp" pathLength="100"/></svg>
      <div><strong id="ftime">${fmt((f ? f.end - Date.now() : fc.min * 60000) / 1000)}</strong><small id="fstate">${f ? `${esc(f.sub)} · 집중 중` : '집중 타이머'}</small></div></div>
    <div class="seg" id="fmin">${[25, 50, 80, 100].map(m => `<button class="${(f ? f.min : fc.min) === m ? 'on' : ''}" data-fm="${m}" ${f ? 'disabled' : ''}>${m}분</button>`).join('')}</div>
    <div class="chips center" id="fsub">${STUDY_SUBS.map(x => `<button class="chipb ${(f ? f.sub : fc.sub) === x ? 'on' : ''}" data-fs="${x}" ${f ? 'disabled' : ''}>${x}</button>`).join('')}</div>
    <label class="switch"><input type="checkbox" id="framp" ${(f ? f.ramp : fc.ramp) ? 'checked' : ''} ${f ? 'disabled' : ''}> 점점 시끄럽게 · 1단계에서 시작해 끝날 때 5단계까지</label>
    <button class="btn pri big" id="ftog">${f ? '그만하고 기록' : '집중 시작'}</button>
    <p class="muted center">끝나면 종료령이 울리고 순공 시간에 더해져요.</p>
  </div>
  <div class="card">
    <div class="chips">${Object.entries(NOISE_PRESETS).map(([k, p]) => `<button class="chipb" data-p="${k}">${p.name}</button>`).join('')}</div>
    ${Object.entries(NOISE_LABELS).map(([k, l]) => `<div class="slider"><span>${l}</span><input type="range" min="0" max="1" step=".05" data-n="${k}" value="${lv[k]}" aria-label="${l}"><button class="iconbtn sm" data-t="${k}" aria-label="${l} 들어보기">▶</button></div>`).join('')}
    <div class="slider"><span>전체 세기 <b id="mvb">${lv.step || 4}단계</b></span><input type="range" min="1" max="5" step="1" id="mv" value="${lv.step || 4}" aria-label="전체 세기 1~5단계"><span></span></div>
    <button class="btn big" id="tog">${on ? '소리 끄기' : '소리 켜기'}</button>
    <p class="muted center">모든 소리는 앱이 즉석에서 만들어 내는 합성음이에요. 이어폰으로 들으면 방향과 거리가 더 잘 느껴져요.</p>
  </div>`;
  const tog = $('#tog');
  const setOn = v => { on = v; on ? nzStart(lv) : stopNoise(); const r = on && focusRun(); if (r?.ramp) setMaster(stepGain(rampStep(r))); tog.textContent = on ? '소리 끄기' : '소리 켜기'; };
  tog.onclick = () => setOn(!on);
  app.oninput = e => { const n = e.target.dataset.n; if (n) { lv[n] = +e.target.value; setLevel(n, lv[n]); store.set('noiseLv', lv); } if (e.target.id === 'mv') { lv.step = +e.target.value; $('#mvb').textContent = lv.step + '단계'; const r = focusRun(); if (!r?.ramp) setMaster(stepGain(lv.step)); store.set('noiseLv', lv); } };
  $$('[data-t]').forEach(b => b.onclick = () => previewSound(b.dataset.t));
  $$('[data-p]').forEach(b => b.onclick = () => { const p = { ...NOISE_PRESETS[b.dataset.p] }; delete p.name; store.set('noiseLv', p); app.oninput = null; stopNoise(); noise(); });
  // 집중 타이머
  $$('[data-fm]').forEach(b => b.onclick = () => { fc.min = +b.dataset.fm; store.set('focusCfg', fc); $$('[data-fm]').forEach(x => x.classList.toggle('on', x === b)); $('#ftime').textContent = fmt(fc.min * 60); });
  $$('[data-fs]').forEach(b => b.onclick = () => { fc.sub = b.dataset.fs; store.set('focusCfg', fc); $$('[data-fs]').forEach(x => x.classList.toggle('on', x === b)); });
  $('#framp').onchange = e => { fc.ramp = e.target.checked; store.set('focusCfg', fc); };
  $('#ftog').onclick = () => {
    if (focusRun()) { endFocus(false); return noise(); }
    if (store.get('studyRun', null)) return toast('공부 탭의 타이머가 돌고 있어요 · 먼저 저장해 주세요');
    store.set('focus', { start: Date.now(), end: Date.now() + fc.min * 60000, min: fc.min, ramp: !!fc.ramp, sub: fc.sub });
    bell('start'); noise();
  };
  if (f) { // 진행 중: 소리를 켜고 화면을 켜 둬요
    setOn(true);
    if (f.ramp) setMaster(stepGain(rampStep(f)));
    keepAwake(true);
  }
  const upd = () => {
    const x = focusRun(); if (!$('#ftime')) return;
    if (!x) { $('#ftime').textContent = fmt(fc.min * 60); $('#frp').style.strokeDashoffset = 100; return; }
    const left = (x.end - Date.now()) / 1000, tot = (x.end - x.start) / 1000;
    $('#ftime').textContent = fmt(left); $('#frp').style.strokeDashoffset = Math.max(0, 100 * left / tot);
    if (x.ramp) { const st = rampStep(x); if (st !== upd.st) { upd.st = st; setMaster(stepGain(st)); } $('#fstate').textContent = `${x.sub} · 소리 ${st}단계`; }
    if (left <= 0) { endFocus(true); noise(); }
  };
  if (fTick) clearInterval(fTick);
  fTick = f ? setInterval(upd, 500) : null; upd();
}

// ───────── 시험지 파일 (기기에만 보관) ─────────
async function attachPaper(id, files) {
  try {
    const rec = await readPaperFiles(files);
    await savePaper(id, rec);
    store.set('customExams', customExams().map(x => x.id === id ? { ...x, paper: { kind: rec.kind, pages: rec.pages, name: String(rec.name || '').slice(0, 60) } } : x));
    return true;
  } catch (err) { toast(/pdf|import|module|fetch/i.test(err?.message || '') ? '시험지를 열지 못했어요. 인터넷에 연결된 상태에서 다시 해 주세요' : (err?.message || '시험지를 열지 못했어요')); return false; }
}
const NOPAPER = '이 기기에는 시험지 파일이 없어요. 내가 만든 OMR에서 시험지를 다시 연결해 주세요';
async function printSheets(ce, { paper = false, omr = false, ink = null } = {}) {
  let ps = $('#printsheet'); if (!ps) { ps = document.createElement('div'); ps.id = 'printsheet'; app.append(ps); }
  printUrls.forEach(u => u.startsWith('blob:') && URL.revokeObjectURL(u)); printUrls = [];
  ps.innerHTML = `${paper ? '<div class="ppwrap"></div>' : ''}${omr ? '<div class="pomr"></div>' : ''}`;
  if (paper) {
    const rec = await loadPaper(ce.id).catch(() => null); if (!rec) { ps.innerHTML = ''; return toast(NOPAPER); }
    toast('시험지를 인쇄용으로 준비하고 있어요');
    try { printUrls = await paperImages(rec, ink); } catch { ps.innerHTML = ''; return toast('시험지를 열지 못했어요. 인터넷에 연결된 상태에서 다시 해 주세요'); }
    $('.ppwrap', ps).innerHTML = printUrls.map((u, i) => `<img class="ppg" src="${esc(u)}" alt="시험지 ${i + 1}쪽">`).join('');
    await Promise.all($$('img', ps).map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; setTimeout(r, 3000); })));
  }
  if (omr) { const spec = customSpec(ce); renderOMR($('.pomr', ps), { key: 'custom', cid: ce.id, ce, spec, marks: {}, edits: 0, title: spec.name, choice: null }, 'naesin'); }
  // 이름 붙은 쪽(@page paper)을 모르는 브라우저(Safari·iOS 등): 시험지만이면 기본 쪽을 세로로, 함께면 가로 한 쪽에 다 들어가게 줄여요
  let pgfix = null;
  if (paper && !globalThis.CSS?.supports?.('page', 'paper')) {
    pgfix = document.createElement('style');
    pgfix.textContent = omr ? '@media print{#printsheet .ppg{max-height:190mm}}' : '@media print{@page{size:A4 portrait;margin:6mm}#printsheet .ppg{max-height:283mm}}';
    document.head.append(pgfix);
    if (omr) toast('이 브라우저는 시험지를 가로 쪽에 작게 인쇄해요. 시험지만 따로 인쇄하면 크게 나와요');
  }
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); pgfix?.remove(); pgfix = null; };
  window.addEventListener?.('afterprint', done, { once: true });
  try { window.print(); } catch { toast('이 화면에서는 인쇄가 막혀 있어요. 웹사이트에서 열어 인쇄해 주세요'); }
  // iOS Safari는 print()가 바로 돌아와서, 시간으로 지우면 인쇄 미리보기가 앱 화면으로 바뀔 수 있어요. afterprint가 있으면 그것만 기다려요
  if (!('onafterprint' in window)) setTimeout(done, 4000);
}

// ───────── AI 모아 보기 ─────────
// ── 마킹데이 플러스 ──
function plus() {
  const st = plusState(), used = !!store.get('plusTrialUsed', false), wait = store.get('plusWait', '');
  const row = (t, f, p) => `<tr><th>${t}</th><td>${f}</td><td>${p}</td></tr>`;
  app.innerHTML = pageTitle('마킹데이 플러스', '실전 연습은 무료 그대로, 분석과 마킹쌤을 더 많이') + `
  <section class="card plan">
    <p class="planst">${st === 'pro' ? '플러스 이용 중' : st === 'trial' ? `무료 체험 중 · ${trialDays()}일 남음` : '지금은 무료로 쓰고 있어요'}</p>
    <table class="ptable"><thead><tr><th></th><th>무료</th><th>플러스</th></tr></thead><tbody>
      ${row('OMR 실전 연습 · 채점 · 오답노트', '모두', '모두')}
      ${row('시험장 소리 · 안내방송 · 인쇄 OMR', '모두', '모두')}
      ${row('마킹쌤 (해설·진단·계획)', `하루 ${AI_LIMIT}번`, `하루 ${PLUS_AI}번`)}
      ${row('종합 성적 리포트 PDF', '미리보기', '인쇄 · 저장')}
      ${row('기기 간 기록 동기화', '-', '계정 출시 후')}
      ${row('광고', '홈·결과 화면 아래 1개', '없음')}
    </tbody></table>
    <div class="planact">
      ${st === 'free' && !used ? '<button class="btn pri" id="trial">7일 무료 체험 시작</button>' : ''}
      ${st === 'free' && used ? '<p class="muted">무료 체험을 이미 썼어요. 결제는 준비 중이라 출시하면 이 화면에서 바로 시작할 수 있어요.</p>' : ''}
      ${st !== 'pro' ? `<button class="btn" id="pwait">${wait ? '출시 알림 신청됨' : '유료 출시 알림 받기'}</button>` : ''}
    </div>
    <p class="muted small">가격은 출시 때 이 화면에 먼저 알려 드려요. 체험이 끝나도 기록과 오답노트는 그대로 남아요.</p>
  </section>
  <section class="card plan">
    <h3>학원·학교용</h3>
    <p class="muted">선생님이 시험 정답·배점을 코드로 나눠 주면 학생은 코드만 넣고 바로 채점해요. 반별 점수 분포를 볼 수 있어요. 도입 문의는 준비 중이에요.</p>
  </section>`;
  $('#trial')?.addEventListener('click', () => { store.set('plusTrial', Date.now() + 7 * 864e5); store.set('plusTrialUsed', true); toast('7일 무료 체험을 시작했어요'); plus(); });
  $('#pwait')?.addEventListener('click', () => { store.set('plusWait', today()); toast('출시하면 앱에서 먼저 알려 드릴게요'); plus(); });
}

// ── 종합 성적 리포트 (A4 한 장) ──
function report() {
  const R = recs(), on = isPlus();
  if (!R.length) { app.innerHTML = pageTitle('종합 성적 리포트') + `<div class="card empty"><p>시험을 한 번 치르고 채점하면 리포트를 만들어 드려요.</p><button class="btn pri" data-go="setup">시험 보러 가기</button></div>`; return; }
  const subs = [...new Set(R.map(r => r.subject))], tg = goalsData().targets, W = wrongItems();
  const pct = r => Math.round((r.score / (r.max || 100)) * 100);
  const rows = subs.map(sb => {
    const rs = R.filter(r => r.subject === sb), last = rs[rs.length - 1], first = rs[0];
    const avg = Math.round(rs.reduce((a, r) => a + r.score, 0) / rs.length), best = Math.max(...rs.map(r => r.score));
    const d = rs.length > 1 ? last.score - first.score : 0;
    return `<tr><th>${esc(sb)}</th><td>${rs.length}</td><td>${avg}</td><td>${best}</td><td>${last.score}${tg[sb] ? ` / 목표 ${esc(String(tg[sb]))}` : ''}</td><td class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${rs.length > 1 ? (d > 0 ? '+' : '') + d : '-'}</td></tr>`;
  }).join('');
  // 자주 틀리는 구간 (과목별 5문항 단위)
  const zone = {};
  for (const w of W) { const k = `${w.rec.subject} ${Math.floor((w.q - 1) / 5) * 5 + 1}~${Math.floor((w.q - 1) / 5) * 5 + 5}번`; zone[k] = (zone[k] || 0) + 1; }
  const zones = Object.entries(zone).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const lost = R.reduce((a, r) => a + (r.mis || []).reduce((b, m) => b + num(m.lost), 0), 0);
  const over = R.filter(r => r.limit && r.used > r.limit * 0.97).length;
  const open = W.filter(w => w.status === 'open').length;
  const todo = [
    zones[0] && `${zones[0][0]} 구간 오답 다시 풀기 (${zones[0][1]}문항)`,
    open && `오답노트에 남은 ${open}문항 정리하기`,
    lost && `옮겨 적기에서 놓친 ${lost}점: 시험 끝 10분 전에 마킹 마치기`,
    over && `시간이 빠듯했던 시험 ${over}번: 검토 시간 코치 켜고 풀기`,
  ].filter(Boolean);
  app.innerHTML = pageTitle('종합 성적 리포트', `시험 ${R.length}번 · ${esc(R[0].date)} ~ ${esc(R[R.length - 1].date)}`, `<button class="btn${on ? ' pri' : ''}" id="rpprint">${icon('print')}${on ? 'PDF로 저장·인쇄' : '인쇄 (플러스)'}</button>`) + `
  <div class="rprint">
  <section class="card rp"><h3>과목별 점수</h3><table class="ptable rptable"><thead><tr><th>과목</th><th>횟수</th><th>평균</th><th>최고</th><th>최근</th><th>처음 대비</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted small">평균 ${Math.round(R.reduce((a, r) => a + pct(r), 0) / R.length)}% · 만점 대비 백분율 기준</p></section>
  <div class="${on ? '' : 'rplock'}">
  <section class="card rp"><h3>자주 틀리는 구간</h3>${zones.length ? `<ol class="rplist">${zones.map(([k, n]) => `<li><b>${esc(k)}</b><span>${n}문항</span></li>`).join('')}</ol>` : '<p class="muted">아직 틀린 문항이 없어요.</p>'}</section>
  <section class="card rp"><h3>실수로 잃은 점수</h3><p>옮겨 적기 손실 <b>${lost}점</b> · 시간이 빠듯했던 시험 <b>${over}번</b> · 정리 안 한 오답 <b>${open}문항</b></p></section>
  <section class="card rp"><h3>다음 시험까지 할 일</h3>${todo.length ? `<ol class="rplist">${todo.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : '<p class="muted">지금 흐름을 그대로 이어 가면 돼요.</p>'}</section>
  </div>
  ${on ? '' : `<div class="card rpgate"><p><b>나머지 리포트는 플러스에서 보여요.</b> 구간별 약점, 실수 손실, 할 일 목록을 A4 한 장으로 저장해 상담·학원에 가져갈 수 있어요.</p><button class="btn pri" data-go="plus">7일 무료로 보기</button></div>`}
  <p class="muted small rpfoot">마킹데이 종합 성적 리포트 · ${today()} 기준 · 이 기기에 저장된 기록으로 만들었어요</p>
  </div>`;
  $('#rpprint').onclick = () => {
    if (!on) return paywall('종합 성적 리포트 저장·인쇄는');
    document.body.classList.add('printing-rp'); try { window.print(); } catch { toast('이 화면에서는 인쇄가 막혀 있어요. 웹사이트에서 열어 인쇄해 주세요'); } setTimeout(() => document.body.classList.remove('printing-rp'), 500);
  };
}

// ── 소개(랜딩) ──
function welcome() {
  store.set('seenWelcome', true);
  const f = (t, d) => `<li><b>${t}</b><p>${d}</p></li>`;
  app.innerHTML = `
  <section class="lp-hero">
    <div class="lp-copy">
      <p class="lp-eyebrow">수능·내신 실전 연습</p>
      <h1>문제는 풀었는데,<br>마킹에서 점수를 잃지 않게.</h1>
      <p class="lp-lead">실제 답안지와 같은 배치의 OMR, 시험장 소리와 안내방송, 교시별 시간표로 시험 날을 그대로 연습해요. 채점과 오답 정리는 끝나자마자 바로.</p>
      <div class="lp-cta"><button class="btn pri big" data-go="setup">무료로 시험 시작</button><button class="btn big" data-go="home">둘러보기</button></div>
      <p class="muted small">가입 없이 바로 써요 · 기록은 이 기기에 저장</p>
    </div>
    <figure class="lp-art"><img src="img/mascot/cheer-512.webp" width="360" height="360" alt="마킹데이 캐릭터 마킹쌤"><figcaption>마킹쌤</figcaption></figure>
  </section>
  <section class="lp-sec"><h2>시험 날과 같은 조건</h2><ul class="lp-grid">
    ${f('실제와 같은 답안지', '과목별 색과 칸 위치까지 맞춘 OMR. 홀짝형, 선택과목, 단답형 백·십·일 마킹까지.')}
    ${f('시험장 소리 · 안내방송', '녹음한 고사실 소음 3단계와 교시별 안내방송, 종소리를 시간표대로 들려줘요.')}
    ${f('옮겨 적기 점검', '시험지에 고른 답과 OMR 답이 다른 문항, 그래서 잃은 점수를 따로 보여 줘요.')}
    ${f('시험지 PDF 그대로', '받은 시험지를 올리면 화면에서 필기하며 풀고, A4로 인쇄도 돼요.')}
  </ul></section>
  <section class="lp-sec"><h2>끝나면 바로 분석</h2><ul class="lp-grid">
    ${f('자동 채점 · 오답노트', '틀린 문항이 오답노트로 모이고, 날짜에 맞춰 다시 풀게 알려 줘요.')}
    ${f('시간 운영 기록', '문항별 걸린 시간, 오래 붙잡은 문항, 검토 시간이 남았는지까지.')}
    ${f('마킹쌤', '시험지 사진 해설, 약점 진단, 시험까지 날짜별 공부 계획을 짜 줘요.')}
    ${f('성적표 · 리포트', '모의고사 날짜별 성적표와 과목 흐름을 한눈에.')}
  </ul></section>
  <section class="lp-sec lp-price"><h2>요금</h2><div class="lp-plans">
    <div class="card"><h3>무료</h3><p class="lp-p">0원</p><p class="muted">실전 연습, 채점, 오답노트, 시험장 소리, 인쇄 OMR 전부. 마킹쌤 하루 ${AI_LIMIT}번.</p></div>
    <div class="card on"><h3>플러스</h3><p class="lp-p">출시 예정</p><p class="muted">마킹쌤 하루 ${PLUS_AI}번, 종합 성적 리포트 PDF, 광고 없음. 7일 무료 체험.</p><button class="btn pri" data-go="plus">플러스 자세히</button></div>
  </div></section>
  <p class="foot">마킹데이는 연습용 앱이에요. 실제 시험 기관과 관련이 없어요. <a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
}
function aiHub() {
  const R = recs(), open = wrongItems().filter(w => w.status === 'open').length;
  const tile = (go, ic, b, sub) => `<button class="qa" data-go="${go}">${icon(ic)}<b>${b}</b><span>${sub}</span></button>`;
  app.innerHTML = pageTitle('마킹쌤', `시험지 변환부터 오답 분석, 공부 계획까지 한곳에서 · 오늘 ${aiLeft()}번 남음`) + `
  <section class="card mkhero"><img src="${MK('cheer')}" alt="마킹쌤" width="120" height="120"><div><b>안녕하세요, 마킹쌤이에요</b><p>시험지를 OMR로 바꾸고, 틀린 이유를 찾고, 오늘 할 공부를 같이 짜요. 사진만 올려도 풀이를 알려 드려요.</p></div></section>
  <section class="quick aitiles">
    ${tile('omrscan', 'spark', '시험지로 OMR 만들기', '시험지·정답을 올리면 OMR과 자동 채점')}
    ${tile('omrscan', 'exam', 'PDF 시험지로 풀기 · 인쇄', 'PDF를 올리면 화면에서 필기하며 풀고, 시험지와 OMR을 인쇄해요')}
    ${tile('notes', 'camera', '문제 사진 해설', '오답노트에서 사진을 올리면 단계별 풀이와 비슷한 문제')}
    ${tile('records', 'stats', '성적 진단 · 시험 복기', '분석에서 약점 진단, 시험마다 마킹쌤 복기 질문')}
    ${tile('cards', 'cards', '암기 카드 만들기', '적어 둔 내용을 마킹쌤이 카드로 바꿔 줘요')}
  </section>
  <section class="two">
    <div class="card"><div class="ch"><h3>오답 원인 분석</h3>${aiBtn('aimis', '분석하기')}</div><p class="muted">${R.length ? `시험 ${R.length}번과 남은 오답 ${open}개에서 되풀이되는 실수를 찾아요` : '시험을 한 번 보고 나면 쓸 수 있어요'}</p><div class="aiout" id="misout" hidden></div></div>
    <div class="card"><div class="ch"><h3>약점 보완 전략</h3>${aiBtn('aiwp', '전략 짜기')}</div><p class="muted">과목별 점수 흐름으로 약한 곳 순위와 시험까지 날짜별 계획을 짜요</p><div class="aiout" id="wpout" hidden></div></div>
  </section>
  <section class="card"><div class="ch"><h3>오늘 공부 계획</h3>${aiBtn('aiplan', '마킹쌤 계획')}</div><p class="muted">D-day·목표·약점을 보고 오늘 할 일을 짜서 공부 탭 할 일에 넣어요</p><p class="aiout" id="plannote" hidden></p></section>
  ${askCardHTML()}`;
  const need = () => { if (R.length) return true; toast('시험 기록이 아직 없어요. 시험을 한 번 보고 나면 쓸 수 있어요'); return false; };
  $('#aimis').onclick = async e => { if (!need()) return; const j = await askAI('mistakes', mistakesPayload(R), e.currentTarget); if (j?.text) { const o = $('#misout'); o.hidden = false; o.innerHTML = rich(j.text); } };
  $('#aiwp').onclick = async e => { if (!need()) return; const j = await askAI('weakplan', weakplanPayload(R), e.currentTarget); if (j?.text) { const o = $('#wpout'); o.hidden = false; o.innerHTML = rich(j.text); } };
  $('#aiplan').onclick = async e => { const n = await runPlan(e.currentTarget); if (n) toast(`오늘 할 일에 ${n}개를 넣었어요 · 공부 탭에서 볼 수 있어요`); };
  bindAsk();
}

// ───────── 인쇄용 OMR ─────────
// ───────── 마킹 연습 (답 옮겨 적기) ─────────
// 시험 끝 5분, 시험지에 표시한 답을 OMR로 옮기는 연습. 위 "시험지 답"을 보고 아래 답안지에 마킹해요.
// 기록: store 'drill' = { best: { [문항 수]: 초 }, log: [{ d, n, sec, miss }] } (최근 30개)
let drillT = null;
const drillData = () => { const x = store.get('drill', {}); return { best: isObj(x?.best) ? x.best : {}, log: Array.isArray(x?.log) ? x.log.filter(isObj).slice(-30) : [] }; };
const sec1 = s => `${(Math.round(s * 10) / 10).toFixed(1)}초`;
const stopDrill = () => { clearInterval(drillT); drillT = null; };
function drill(arg) {
  stopDrill();
  const D = drillData(), sizes = [[20, '20문항', '탐구·한국사 한 과목'], [30, '30문항', '수학·내신 한 과목'], [45, '45문항', '국어·영어 한 과목']];
  const last = D.log[D.log.length - 1];
  app.innerHTML = head('마킹 연습') + `
  <div class="card drillintro">
    <p class="dlead">시험 끝나기 5분 전, 답 옮기다 손이 떨린 적 있다면.</p>
    <p class="muted">위에 뜨는 <b>시험지 답</b>을 아래 OMR에 그대로 옮겨요. 다 칠하면 걸린 시간과 실수를 바로 알려 드려요. 한 문항에 2초 안쪽이면 실전에서 넉넉해요.</p>
    <div class="dsizes">${sizes.map(([n, t, s]) => `<button class="dsz" data-dn="${n}"><b>${t}</b><span>${s}</span><em>${D.best[n] ? `최고 ${sec1(D.best[n])}` : '첫 기록 남기기'}</em></button>`).join('')}</div>
    ${last ? `<p class="dlast">지난 기록 · ${esc(last.n)}문항 ${sec1(num(last.sec))}${last.miss ? ` · 실수 ${esc(last.miss)}개` : ' · 실수 없음'}</p>` : ''}
  </div>`;
  $$('[data-dn]').forEach(b => b.onclick = () => drillRun(+b.dataset.dn));
}
function drillRun(n) {
  stopDrill();
  const key = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 5)), marks = {};
  let t0 = 0, done = false;
  const perCol = n <= 20 ? 10 : 15, cols = Math.ceil(n / perCol);
  const keyRows = Array.from({ length: Math.ceil(n / 5) }, (_, i) => `<span><i>${i * 5 + 1}</i>${key.slice(i * 5, i * 5 + 5).map(v => CIRCLED[v]).join('')}</span>`).join('');
  const row = q => `<div class="r ${q % 5 === 0 ? 'five' : ''}"><span class="n">${q}</span>${[1, 2, 3, 4, 5].map(v => `<button type="button" class="b" data-q="${q}" data-v="${v}" aria-label="${q}번 ${CIRCLED[v]}">${v}</button>`).join('')}</div>`;
  const col = c => `<div class="col"><div class="colh"><span>문번</span><span>답 란</span></div>${Array.from({ length: Math.min(perCol, n - c * perCol) }, (_, j) => row(c * perCol + j + 1)).join('')}</div>`;
  app.innerHTML = head('마킹 연습', 'drill', `<span class="dclock" id="dclock">0.0초</span>`) + `
  <div class="dkey"><small>시험지 답</small><div>${keyRows}</div></div>
  <div class="omr drillomr"><div class="omrtitle">답안 옮겨 적기 <em>${n}문항</em></div>
    <div class="cols">${Array.from({ length: cols }, (_, c) => col(c)).join('')}</div>
    <p class="omrfoot">첫 칸을 칠하면 시간이 가요 · 다 칠하면 자동으로 끝나요 · 잘못 칠한 줄은 다른 칸을 누르면 고쳐져요</p></div>
  <div class="drillctl"><button class="btn ghost" id="dquit">그만하기</button></div>`;
  const clock = $('#dclock');
  $('#dquit').onclick = () => drill();
  $('.drillomr').addEventListener('click', e => {
    const b = e.target.closest('.b'); if (!b || done) return;
    if (!t0) {
      t0 = performance.now();
      drillT = setInterval(() => { if (!clock.isConnected) return stopDrill(); clock.textContent = sec1((performance.now() - t0) / 1000); }, 100);
    }
    const q = +b.dataset.q, v = +b.dataset.v, off = marks[q] === v;
    $$(`.drillomr .b[data-q="${q}"]`).forEach(x => x.classList.toggle('on', !off && x === b));
    if (off) delete marks[q]; else marks[q] = v;
    if (Object.keys(marks).length === n) { done = true; stopDrill(); drillDone(n, key, marks, (performance.now() - t0) / 1000); }
  });
}
function drillDone(n, key, marks, sec) {
  const miss = key.map((k, i) => (marks[i + 1] === k ? 0 : i + 1)).filter(Boolean), D = drillData();
  const prev = num(D.best[n]), best = !miss.length && (!prev || sec < prev);
  if (best) D.best[n] = Math.round(sec * 10) / 10;
  D.log.push({ d: today(), n, sec: Math.round(sec * 10) / 10, miss: miss.length });
  store.set('drill', { best: D.best, log: D.log.slice(-30) });
  const per = sec / n, verdict = miss.length ? '빠른 것보다 정확한 게 먼저예요. 다섯 문항씩 끊어 확인하면서 옮겨 보세요.'
    : per <= 1.2 ? '아주 빨라요. 이 속도면 실전에서 마킹 걱정은 없어요.' : per <= 2 ? '실전에 충분한 속도예요.' : '조금만 더 빨라지면 돼요. 다섯 문항씩 눈에 담고 한 번에 옮겨 보세요.';
  app.innerHTML = head('마킹 연습 결과', 'drill') + `
  <div class="card drillres">
    <p class="muted">${n}문항 옮겨 적기</p>
    <strong class="dbig">${sec1(sec)}</strong>
    <p class="dper">한 문항에 ${per.toFixed(2)}초 · ${miss.length ? `<span class="dbad">실수 ${miss.length}개</span>` : '<span class="dgood">실수 없음</span>'}${best ? ' · <span class="dgood">최고 기록</span>' : prev ? ` · 최고 ${sec1(prev)}` : ''}</p>
    ${miss.length ? `<p class="dmiss">${miss.map(q => `<span>${q}번 <s>${marks[q] ? CIRCLED[marks[q]] : '-'}</s> → ${CIRCLED[key[q - 1]]}</span>`).join('')}</p>` : ''}
    <p class="dverdict">${verdict}</p>
    <div class="drillctl"><button class="btn" id="dagain">한 번 더</button><button class="btn ghost" data-go="drill">문항 수 바꾸기</button></div>
  </div>`;
  $('#dagain').onclick = () => drillRun(n);
}

function print() {
  const items = [['kor', '국어'], ['math', '수학 · 단답형 포함'], ['eng', '영어'], ['hist', '한국사'], ['tam1', '탐구'], ['n25', '내신 25문항'], ['n30', '내신 30문항']];
  app.innerHTML = head('인쇄용 OMR 답안지') + `<div class="card"><p class="muted">고르면 빈 답안지로 인쇄 창이 열려요. 인쇄 창에서 PDF로 저장할 수도 있어요. 종이로 푼 뒤 시험 설정에서 "종이에 풀기"를 고르면 채점할 수 있어요.</p>
  <div class="plist">${items.map(([k, n]) => `<button class="qa" data-pk="${k}">${icon('print')}<b>${n}</b><span>A4 가로</span></button>`).join('')}</div></div><div id="printsheet"></div>`;
  $$('[data-pk]').forEach(b => b.onclick = () => {
    const k = b.dataset.pk, nq = k[0] === 'n' ? +k.slice(1) : 0;
    const spec = nq ? naesinSpec({ q: nq, subject: '내신' }) : SUBJ()[k];
    renderOMR($('#printsheet'), { key: k, spec, marks: {}, edits: 0, title: k === 'tam1' ? '탐구' : spec.name, choice: k === 'tam1' ? '' : null }, nq ? 'naesin' : 'suneung');
    document.body.classList.add('printing');
    try { window.print(); } catch { toast('이 화면에서는 인쇄가 막혀 있어요'); }
    setTimeout(() => document.body.classList.remove('printing'), 1500);
  });
}

// ───────── 계정 · 동기화 ─────────
function account() {
  const u = acct.currentUser(), pro = acct.isPro();
  let body;
  if (!acct.configured) {
    body = `<div class="card"><h3>이 기기에 저장 중</h3><p class="muted">계정 서버가 아직 연결되지 않아서 모든 기능이 그대로 열려 있고, 기록은 이 브라우저에만 저장돼요. 다른 기기로 옮길 때는 분석 화면의 백업을 써 주세요.</p><button class="btn" data-go="records">백업하러 가기</button></div>`;
  } else if (!u) {
    body = `<form class="card form" id="auth">
      <h3>로그인</h3>
      <label>이메일 <input name="email" type="email" autocomplete="email" required></label>
      <label>비밀번호 <input name="pw" type="password" autocomplete="current-password" minlength="8" required></label>
      <button class="btn pri big" type="submit" data-m="in">로그인</button>
      <div class="row"><button class="btn" type="submit" data-m="up">새로 가입</button><button class="btn" type="button" id="reset">비밀번호 찾기</button></div>
      <p class="muted">가입은 무료예요. 이 기기에 쌓인 기록은 그대로 남아요.</p></form>`;
  } else {
    const until = acct.proUntil(), last = store.get('lastSync', 0);
    body = `<div class="card"><p class="muted">로그인 계정</p><h3>${esc(u.email || '')}</h3>
      <p>${pro ? `Pro 이용 중${until ? ` · 다음 갱신 ${esc(String(until).slice(0, 10))}` : ''}` : '무료 계정'}</p>
      ${pro ? `<button class="btn" id="syncnow">지금 동기화</button><p class="muted" id="synced">${last ? `마지막 동기화 ${esc(new Date(last).toLocaleString('ko-KR'))}` : ''}</p>` : `<p class="muted">클라우드 동기화는 Pro 계정에서 켜져요. 그 밖의 기능은 모두 그대로 쓸 수 있어요.</p>`}
      ${pro && acct.portalUrl() ? `<a class="btn" href="${esc(acct.portalUrl())}" target="_blank" rel="noopener">구독 관리</a>` : ''}
      <button class="btn" id="logout">로그아웃</button></div>`;
  }
  app.innerHTML = head('계정·동기화') + body + `<p class="foot"><a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
  const f = $('#auth');
  if (f) {
    let m = 'in';
    $$('[data-m]', f).forEach(b => b.onclick = () => (m = b.dataset.m));
    f.onsubmit = async e => {
      e.preventDefault();
      const email = f.elements.email.value.trim(), pw = f.elements.pw.value, btn = $(`[data-m="${m}"]`, f); btn.disabled = true;
      try { if (m === 'up') { if (await acct.signUp(email, pw)) toast('인증 메일을 보냈어요. 메일의 링크를 누르면 가입이 끝나요'); } else await acct.signIn(email, pw); }
      catch (err) { toast(authMsg(err)); } finally { btn.disabled = false; }
    };
    $('#reset').onclick = async () => { const email = f.elements.email.value.trim(); if (!email) return f.elements.email.focus(); try { await acct.resetPassword(email); toast('비밀번호 재설정 메일을 보냈어요'); } catch (err) { toast(authMsg(err)); } };
  }
  const lo = $('#logout'); if (lo) lo.onclick = async () => { if (await ask('로그아웃할까요? 이 기기의 기록은 그대로 남아요.', '로그아웃')) await acct.signOut(); };
  const sn = $('#syncnow'); if (sn) sn.onclick = async () => { sn.disabled = true; await runSync(); account(); };
}
function authMsg(err) {
  const m = String(err?.message || err);
  if (/Invalid login/i.test(m)) return '이메일이나 비밀번호가 맞지 않아요';
  if (/already registered/i.test(m)) return '이미 가입된 이메일이에요. 로그인해 주세요';
  if (/Email not confirmed/i.test(m)) return '아직 메일 인증을 하지 않았어요. 받은편지함을 확인해 주세요';
  if (/Password should/i.test(m)) return '비밀번호는 8자 이상으로 해 주세요';
  return '로그인 중에 문제가 생겼어요. 잠시 뒤 다시 해 주세요';
}

// 예전 마킹데이(같은 주소의 이전 버전)에 쌓인 기록을 이 버전 형식으로 한 번만 옮겨요. 원래 값은 지우지 않아요.
function migrateOld() {
  if (store.get('mig', 0) >= 1) return;
  try {
    const dd = store.get('dday', null), g = store.get('goals', null);
    if (isObj(dd) && isDay(dd.date) && !(isObj(g) && isObj(g.dday) && g.dday.date)) {
      store.set('goals', { dday: { label: String(dd.name || '수능').slice(0, 16), date: dd.date }, targets: isObj(g) && isObj(g.targets) ? g.targets : {} });
    }
    const nt = store.get('notes', {});
    if (isObj(nt)) {
      const CAUSE = { '개념': '개념 부족', '계산': '계산 실수', '실수': '계산 실수', '시간': '시간 부족', '마킹': '마킹 실수', '찍음': '찍음', '문제': '문제 잘못 읽음' };
      let ch = false;
      for (const v of Object.values(nt)) {
        if (!isObj(v) || v.status) continue;
        if (!('stage' in v || 'next' in v || 'done' in v || 'cause' in v)) continue;
        v.status = v.done ? 'done' : 'open';
        if (isDay(v.next)) v.due = v.next;
        const c = typeof v.cause === 'string' ? Object.entries(CAUSE).find(([k]) => v.cause.includes(k)) : null;
        if (c && !Array.isArray(v.tags)) v.tags = [c[1]];
        v.tries = Math.max(0, Math.round(+v.stage || 0)); ch = true;
      }
      if (ch) store.set('notes', nt);
    }
    const R = store.get('records', []);
    if (Array.isArray(R)) { let ch = false; for (const r of R) if (isObj(r) && isObj(r.conf) && !Array.isArray(r.flag)) { r.flag = Object.keys(r.conf).filter(q => r.conf[q]).map(Number).filter(Number.isFinite); ch = true; } if (ch) store.set('records', R); }
    const c = store.get('cfg', null);
    if (isObj(c) && c.noise && c.noise !== 'off' && !NOISE_PRESETS[c.noise]) { c.noise = c.noise === 'winter' ? 'loud' : 'normal'; store.set('cfg', c); }
  } catch {}
  store.set('mig', 1);
}
migrateOld();
acct.onAuth(() => { if (document.body.dataset.view === 'account' || document.body.dataset.view === 'home') render(document.body.dataset.view); syncSoon(); });
if (acct.configured) acct.init().then(() => syncSoon()).catch(() => {});
render();
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  // 새 버전: 받자마자 새로고침해요. 시험 중이면 시험이 끝나고 다른 화면으로 갈 때. 30초 안에 두 번은 안 해요(무한 새로고침 방지).
  let pending = false;
  const reloadNow = () => {
    let last = 0; try { last = +sessionStorage.getItem('md.reloadAt') || 0; } catch {}
    if (Date.now() - last < 30000) return;
    try { sessionStorage.setItem('md.reloadAt', String(Date.now())); sessionStorage.setItem('md.updated', '1'); } catch {}
    location.reload();
  };
  const apply = () => { if (document.body.dataset.view === 'exam') { if (!pending) toast('새 버전을 받았어요. 시험이 끝나면 적용돼요'); pending = true; } else reloadNow(); };
  window.addEventListener('hashchange', () => { if (pending && document.body.dataset.view !== 'exam') reloadNow(); });
  try { if (sessionStorage.getItem('md.updated')) { sessionStorage.removeItem('md.updated'); setTimeout(() => toast('새 버전으로 바꿨어요'), 300); } } catch {}
  navigator.serviceWorker.register('sw.js').then(r => {
    const check = () => r.update?.().catch(() => {});
    check(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener?.('controllerchange', () => { if (had) apply(); });
  navigator.serviceWorker.addEventListener?.('message', e => { if (e.data?.type === 'md-updated') apply(); });
}
const net = () => document.body.classList.toggle('offline', navigator.onLine === false);
window.addEventListener('online', net); window.addEventListener('offline', () => { net(); toast('인터넷이 끊겼어요. 시험·공부·오답노트는 그대로 쓸 수 있어요'); }); net();
