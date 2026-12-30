import { S } from './state.js';
import { store } from './store.js';
import { playScreen } from './motion.js';
import { closeDlg, icon } from './ui.js';
import { $, $$ } from './util.js';
import { stopNoise } from '../lib/noise.js';
import { silence } from '../lib/exam-audio.js';

// ───────── 라우터와 탭 ─────────
// 화면 목록은 main.js가 registerViews로 채워요 (라우터가 화면 모듈을 직접 import하면 순환이 커져서)
// 주소의 constructor, __proto__ 등은 등록된 화면이 아닙니다.
const views = Object.create(null);
export const registerViews = o => Object.assign(views, o);
// 화면을 옮길 때마다 부르는 정리 함수 (화면 모듈이 등록). 라우터가 화면 모듈을 import하지 않게 해요
const leaveHooks = [];
export const onNavigate = f => leaveHooks.push(f);
// 기능 모듈이 더한 화면이 어느 탭에 속하는지 (main.js의 addView가 채워요)
export const tabOf = Object.create(null);
export const hasView = v => !!views[v];
export const viewNames = () => Object.keys(views); // 검사(smoke)가 전 화면을 빠짐없이 열 때 써요
// 들어가기 전에 화면을 바꿔야 할 때(로그인 전 등) main.js가 정해 줘요. 바꿀 화면 이름을 돌려주면 그 화면으로 가요
let gate = null;
export const setGate = f => { gate = f; };
export const TABS = [['home', '홈', 'home'], ['setup', '시험', 'exam'], ['notes', '오답노트', 'notes'], ['study', '공부', 'study'], ['ai', '실전쌤', 'spark'], ['records', '분석', 'stats']];
// 주소가 먼저 바뀐 뒤(뒤로 가기, 주소로 열기) 그 화면을 그리는 중인지.
// 이때 화면이 다른 곳으로 다시 보내면 방문 기록을 쌓지 않고 주소만 바꿔요. 쌓으면 뒤로 가기가 두 화면 사이를 맴돌아요
let arrived = false;
// 넓은 화면의 왼쪽 메뉴에만 더 보이는 곳. 패드는 자리가 좁아 앞의 둘만 (css/tidy.css)
const SIDE = [['tools', '도구 모음', 'grid'], ['account', '계정·설정', 'user'], ['cards', '암기 카드', 'cards'], ['omrscan', '시험지 OMR', 'exam']];
const sideOf = v => { const w = globalThis.innerWidth, at = SIDE.findIndex(t => t[0] === v); return at >= 0 && (w >= 1000 || (w >= 700 && at < 2)); };
const retired = { drill: 'setup', room: 'study', challenge: 'study' };
// 주소에 #이 없는 첫 화면(설치한 앱은 늘 이렇게 열려요). 뒤로 가기로 그 주소에 돌아오면 이 화면을 다시 그려요
let bare = '';
export function go(v, arg) {
  const replace = arrived;
  if (!location.hash) bare = document.body.dataset.view || '';
  render(v, arg);
  // 인증 등으로 화면이 바뀌었을 때, 원래 주소로 다시 덮어쓰지 않습니다.
  const to = document.body.dataset.view;
  try { if (to && location.hash.slice(1) !== to) { if (replace) history.replaceState(history.state, '', '#' + to); else location.hash = to; } } catch {}
}
let entering = 0, lastArg;
// 고른 탭 뒤에 칠한 표시를 옮겨요 (css/theme.css의 #tabs[data-i])
function markTab(tab) {
  const bar = $('#tabs'), i = TABS.concat(SIDE).findIndex(t => t[0] === tab); if (!bar?.style?.setProperty) return;
  if (i < 0) { delete bar.dataset.i; return; }
  bar.dataset.i = i; bar.style.setProperty('--i', i);
}
export function render(v = (location.hash.slice(1) || (store.get('seenWelcome', false) || store.get('records', []).length ? 'home' : 'welcome')), arg, keepPosition = false) {
  if (Object.hasOwn(retired, v)) { v = retired[v]; try { history.replaceState(history.state, '', '#' + v); } catch {} }
  const was = arrived, here = was || location.hash.slice(1) === v;
  // 없는 화면이나 끝난 시험 주소면 홈으로. 주소도 같이 맞춰야 뒤로 가기가 한 번 헛돌지 않아요 (로그인 확인용 주소는 그대로 둬요)
  if (!views[v] || (v === 'exam' && !S.run)) { if (v === 'exam' && location.hash.slice(1) === v) try { history.replaceState(history.state, '', '#home'); } catch {} v = 'home'; }
  const g = gate?.(v); if (g && g !== v && views[g]) { v = g; try { if (location.hash.slice(1) !== v && !location.hash.includes('=')) history.replaceState(null, '', '#' + v); } catch {} }
  if (v !== 'exam' && S.tick) { clearInterval(S.tick); S.tick = null; }
  if (v !== 'study' && S.sTick) { clearInterval(S.sTick); S.sTick = null; }
  const from = document.body.dataset.view, leftExam = from === 'exam' && v !== 'exam';
  // 시험 화면을 떠나면 시험장 소리는 무조건 끄고, 채점 화면이 아니면 안내방송도 멈춰요 (종료 방송은 채점 화면에서 끝까지)
  if (leftExam) { if (v !== 'score') silence(); stopNoise(); }
  else if (document.body.dataset.view === 'score' && v !== 'score') silence();
  else if (v !== 'exam' && v !== 'noise' && !(store.get('studyNoise', false) && store.get('studyRun', null))) stopNoise();
  if (v !== 'exam') { document.body.classList.remove('locked', 'haspaper'); S.paperView?.destroy(); S.paperView = null; }
  if (v !== 'noise' && S.fTick) { clearInterval(S.fTick); S.fTick = null; }
  leaveHooks.forEach(f => f(v));
  closeDlg();
  document.body.dataset.view = v;
  const tab = sideOf(v) ? v : tabOf[v] || { academy: 'home', course: 'home', noise: 'home', drill: 'home', tools: 'home', print: 'home', goals: 'home', exams: 'home', account: 'home', plus: 'home', welcome: 'home', report: 'records', score: 'setup', omrscan: 'ai', cards: 'study' }[v] || v;
  $$('#tabs a').forEach(a => { const on = a.dataset.go === tab; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  markTab(tab);
  // 시험 화면에는 진입 모션이 없습니다. 답안지를 만든 뒤 .enter를 바꾸면 축소본까지 다시 계산합니다.
  const app = $('#app');
  clearTimeout(entering);
  app?.classList.remove('enter');
  lastArg = arg;
  arrived = here; try { views[v](arg); } finally { arrived = was; }
  // 옆으로 미는 메뉴 줄은 지금 메뉴가 보이는 자리에서 시작해요
  $$('#app .ai2-nav,#app .ex-chiprow,#app .actabs').forEach(r => { const on = r.querySelector('.on'); if (on && r.scrollWidth > r.clientWidth) r.scrollLeft += on.getBoundingClientRect().left - r.getBoundingClientRect().left - (r.clientWidth - on.offsetWidth) / 2; });
  // 화면을 옮길 때만 카드가 차례로 올라오게 (같은 화면 다시 그릴 땐 조용히)
  if (app && from && from !== v && v !== 'exam') {
    void app.offsetWidth;
    app.classList.add('enter');
    playScreen(app);
    entering = setTimeout(() => app.classList.remove('enter'), 1600);
  }
  if (!keepPosition || from !== v) try { window.scrollTo(0, 0); } catch {}
  nameScreen(from && v !== from); if (from && v !== from) setTimeout(() => { if (document.body.dataset.view === v) nameScreen(true); }, 400); // 자료를 받아 한 번 더 그리는 화면도 있어요
}
// 동기화나 날짜 때문에 보던 화면을 다시 그립니다. 열어 둔 퀴즈·오답 조건(arg), 보던 위치, 펼친 상자, 초점을 지킵니다.
const folds = () => {
  const seen = {};
  return $$('#app details').map(d => { const k = d.id || d.querySelector('summary')?.textContent.trim() || ''; seen[k] = (seen[k] || 0) + 1; return [d, k + '#' + seen[k]]; });
};
export function refresh() {
  const v = document.body.dataset.view; if (!v) return;
  const y = window.scrollY || 0, focus = document.activeElement?.id, open = new Map(folds().map(([d, k]) => [k, d.open]));
  render(v, lastArg, true);
  if (document.body.dataset.view !== v) return; // 로그인 확인 등으로 다른 화면이 열렸습니다.
  for (const [d, k] of folds()) if (open.has(k) && d.open !== open.get(k)) d.open = open.get(k);
  if (focus) document.getElementById(focus)?.focus?.({ preventScroll: true });
  try { window.scrollTo({ top: y, behavior: 'instant' }); } catch {}
}
// 화면을 옮기면 창 제목을 바꾸고, 초점이 사라졌으면 새 화면 제목에 둬요 (키보드·화면낭독기가 처음부터 다시 헤매지 않게)
const APP_NAME = document.title;
function nameScreen(moved) {
  const h = $('#app h1') || $('#app .et-sub b'), t = h?.textContent.trim(); document.title = t && document.body.dataset.view !== 'home' ? `${t} · 수능실전` : APP_NAME;
  const a = document.activeElement; if (moved && h && (!a || a === document.body)) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
}
window.addEventListener('hashchange', e => {
  let v = location.hash.slice(1);
  // 로그인 링크를 읽은 뒤 주소에서 토큰만 지운 때도 #이 비어요. 앱 화면에서 돌아온 때만 첫 화면을 그려요
  if (!v && views[String(e?.oldURL || '').split('#')[1]]) v = bare || 'home';
  if (v && (views[v] || Object.hasOwn(retired, v)) && document.body.dataset.view !== v) render(v);
});
document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); if (g.dataset.plusk) store.set('plusAsk', { k: g.dataset.plusk, at: Date.now() }); go(g.dataset.go); } });
$('#tabs').innerHTML = `<button type="button" class="brand" data-go="home" aria-label="수능실전 홈"><img src="icons/logo.svg?v=154" alt="" width="36" height="36"><span class="ss-word">수능실전</span></button>` +
  TABS.map(([v, l, ic]) => `<a href="#${v}" data-go="${v}">${icon(ic)}<span>${l}</span></a>`).join('') +
  SIDE.map(([v, l, ic], i) => `<a href="#${v}" data-go="${v}" class="side${i > 1 ? ' far' : ''}">${icon(ic)}<span>${l}</span></a>`).join('');
