// 도구 모음: 기능 모듈(views/feat/*.js)이 addTool로 올린 도구와 기본 화면을, 학생이 하려는 일별로 한곳에 보여 줘요
import { store } from '../core/store.js';
import { I, icon, pageTitle } from '../core/ui.js';
import { $, app, esc } from '../core/util.js';

// 묶음과 순서. 여기에 없는 도구는 '계획과 기록'에 붙고, 데이터 관리는 맨 아래에 따로 둬요
const GROUPS = [
  ['시험 준비', ['omrscan', 'noise', 'print', 'ex-pace', 'ai-pacecoach', 'ex-dday', 'ai-mental']],
  ['복습과 암기', ['cards', 'syllabus', 'st-blank', 'ai-quiz', 'ai-vocab', 'ai-summary', 'ai-essay']],
  ['계획과 기록', ['goals', 'exams', 'st-plan', 'st-report', 'st-sets', 'st-pomo']],
  ['성적 분석', ['report', 'ex-compare', 'ex-mistake', 'ex-target', 'ex-grade']],
];
const DATA = 'lf-backup';
// 기능 모듈이 아닌 기본 화면. k는 찾기에만 쓰는 말이에요
const tool = ([view, icon, title, sub, k]) => ({ id: view, view, icon, title, sub, k });
const TOOLS = [
  ['omrscan', 'exam', '시험지로 OMR 만들기', '시험지 파일과 정답으로 자동 채점', '채점 답안지 pdf'],
  ['noise', 'sound', '시험장 소리', '주변 소리와 안내방송 조절', '소음 본령 방송 백색소음 타이머'],
  ['print', 'print', '인쇄용 OMR', '종이로 풀고 앱으로 채점', '답안지 출력'],
  ['cards', 'cards', '암기 카드', '헷갈리는 내용을 반복해서 복습', '단어장 퀴즈'],
  ['goals', 'target', '목표와 D-day', '과목별 목표 점수와 시험 날짜', '디데이'],
  ['exams', 'calweek', '시험 일정', '모의고사와 내신 날짜 등록', '날짜 디데이 달력'],
  ['report', 'stats', '종합 성적 리포트', '과목별 흐름과 할 일을 A4 한 장으로', '성적표 인쇄 pdf'],
].map(tool);
// 찾기에서만 나오는 큰 화면 (메뉴에 이미 있어요)
const MAIN = [
  ['setup', 'exam', '시험 보기', '수능 시간표대로 실전 연습', '모의고사 내신 시작 omr 시계'],
  ['notes', 'notes', '오답노트', '틀린 문항 다시 풀기', '복습'],
  ['study', 'study', '공부', '집중 타이머와 오늘 할 일', '순공 스톱워치 투두'],
  ['ai', 'spark', '실전쌤', '문제 풀이와 질문', 'ai 해설 사진'],
  ['records', 'stats', '분석', '점수 흐름과 시험 기록', '성적 등급 통계'],
  ['account', 'user', '계정·설정', '로그인, 화면 테마', '다크 모드 비밀번호 탈퇴'],
].map(tool);
// 다른 화면과 겹치거나 가끔만 쓰는 도구는 접어 둬요. 옛 단어장(st-words)은 암기 카드로 합쳐져서 목록에 없어요
const RARE = new Set(['lf-mood', 'lf-sleep', 'lf-breath', 'lf-diary', 'lf-share', 'st-reflect', 'st-streak', 'course']);
const GONE = new Set(['st-words']);
export const addTool = t => {
  if (t?.view && !GONE.has(t.view) && ![...MAIN, ...TOOLS].some(x => x.id === t.id || x.view === t.view)) TOOLS.push(t);
};

// 공부 화면의 타이머와 겹치는 도구예요. 남긴 기록이 있는 학생에게만 앞에 보이고, 아니면 접어 둬요
const filled = v => !!v && typeof v === 'object' && Object.keys(v).length > 0;
const rare = t => RARE.has(t.view) || (t.view === 'st-pomo' && !filled(store.get('st.pomo', null)));
const row = t => `<button class="qa" data-go="${esc(t.view)}" data-tool="${esc(t.id)}">${icon(t.icon in I ? t.icon : 'grid')}<b>${esc(t.title)}</b><span>${esc(t.sub || '')}</span></button>`;
const squash = s => String(s).toLowerCase().replace(/[\s·]/g, '');
export function findTools(q) {
  const words = String(q).split(/\s+/).map(squash).filter(Boolean);
  if (!words.length) return [];
  // Enter로 첫 결과가 열리므로 제목과 일치하는 도구를 설명·키워드보다 먼저 보여 줍니다.
  const exact = [], titles = [], others = [], query = words.join('');
  for (const t of [...MAIN, ...TOOLS]) {
    const title = squash(t.title), text = title + squash(t.sub || '') + squash(t.k || '');
    if (title === query) exact.push(t);
    else if (words.every(w => title.includes(w))) titles.push(t);
    else if (words.every(w => text.includes(w))) others.push(t);
  }
  return [...exact, ...titles, ...others];
}

// 예전 기기 전용 목록과 같은 ID 배열입니다. 검색어와 공부 내용은 남기지 않습니다.
const RECENT_LIMIT = 8;
const recentTool = id => TOOLS.find(t => t.id === id && t.view !== DATA);
function recentTools() {
  const ids = store.get('toolsRecent', []);
  if (!Array.isArray(ids)) return [];
  return [...new Set(ids)].map(recentTool).filter(Boolean).slice(0, RECENT_LIMIT);
}

function rememberTool(e) {
  const id = e.target.closest('[data-tool]')?.dataset.tool;
  if (!id || !recentTool(id)) return;
  const ids = recentTools().map(t => t.id);
  if (ids[0] !== id) store.set('toolsRecent', [id, ...ids.filter(x => x !== id)].slice(0, RECENT_LIMIT), { durable: true });
}

export function tools() {
  const shown = [], extra = [];
  for (const t of TOOLS) (rare(t) ? extra : shown).push(t);
  const recent = recentTools().slice(0, 3);
  const known = new Set(GROUPS.flatMap(g => g[1]).concat(DATA));
  const data = shown.find(t => t.view === DATA);
  app.innerHTML = pageTitle('도구 모음') + `<label class="toolfind">${icon('find')}<input type="search" id="toolq" placeholder="기능 찾기 (예: 채점, 소음, 단어)"
    aria-label="기능 찾기" aria-description="Enter 키로 첫 번째 검색 결과를 엽니다." aria-controls="toolhits" enterkeyhint="go" autocomplete="off" maxlength="30"></label>
  <section class="toolsec" id="toolhits" hidden><div class="dash-title"><h2 role="status"></h2><button class="link" id="toolclear">검색어 지우기</button></div><div class="quick tools"></div></section>
  <div id="toolall">${recent.length ? `<section class="toolsec" id="toolrecent">
    <div class="dash-title"><h2>최근에 연 도구</h2><button class="link" id="toolforget" aria-label="최근에 연 도구 목록 지우기">목록 지우기</button></div>
    <div class="chips">${recent.map(t => `<button class="chipb" data-go="${esc(t.view)}" data-tool="${esc(t.id)}">${esc(t.title)}</button>`).join('')}</div>
  </section>` : ''}` + GROUPS.map(([label, ids], i) => {
    const l = ids.map(id => shown.find(t => t.view === id)).filter(Boolean).concat(i === 2 ? shown.filter(t => !known.has(t.view)) : []);
    return l.length ? `<section class="toolsec"><h2>${label}</h2><div class="quick tools">${l.map(row).join('')}</div></section>` : '';
  }).join('') + (extra.length ? `<details class="toolsec toolrare"><summary>가끔 쓰는 도구 ${extra.length}개</summary><div class="quick tools">${extra.map(row).join('')}</div></details>` : '')
    + (data ? `<section class="toolsec tooldata"><div class="quick tools">${row(data)}</div></section>` : '') + '</div>';
  const q = $('#toolq'), hits = $('#toolhits'), all = $('#toolall'), results = $('.quick', hits);
  hits.onclick = all.onclick = rememberTool;
  if (recent.length) $('#toolforget').onclick = () => {
    store.set('toolsRecent', []);
    $('#toolrecent').remove();
    q.focus();
  };
  const search = () => {
    const on = !!q.value.trim(), matches = findTools(q.value);
    hits.hidden = !on;
    all.hidden = on;
    $('h2', hits).textContent = !on ? '' : matches.length ? `찾은 기능 ${matches.length}개` : '찾는 기능이 없습니다.';
    results.hidden = !matches.length;
    results.innerHTML = matches.map(row).join('');
  };
  q.oninput = search;
  $('#toolclear').onclick = () => { q.value = ''; search(); q.focus(); };
  q.onkeydown = e => {
    if (e.isComposing || hits.hidden || !q.value.trim()) return;
    if (e.key === 'Enter') { e.preventDefault(); $('.qa', hits)?.click(); }
    else if (e.key === 'Escape') { e.preventDefault(); $('#toolclear').click(); }
  };
}
