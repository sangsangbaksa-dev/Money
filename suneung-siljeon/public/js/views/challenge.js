// 공부 인증 챌린지: "7일 연속 2시간" 같은 목표를 정하면 타이머 기록으로 하루하루 자동 체크하고, 끝까지 하면 완주 배지를 줘요.
// 저장 키: st.chal(진행 중 챌린지 하나) · st.badges(완주 배지) · st.chalLog(끝난 챌린지 최근 20개). 모두 계정에 동기화돼요.
// 참가비·환급은 만들지 않아요(루트 CLAUDE.md: 돈이 오가는 기능은 Waldo 승인 전 금지).
// 나중에 붙인다면 자리는 start() 바로 앞 "시작 확인" 단계예요. 지금 그 자리는 비워 두었어요.
import { store } from '../core/store.js';
import { ask, head, I, toast } from '../core/ui.js';
import { $, $$, addDays, app, esc, hm, today } from '../core/util.js';
import { dayTotals, studyCoverage, isDay, isObj, num } from '../domain/model.js';

I.medal ||= '<circle cx="12" cy="15" r="6"/><path d="M8.5 3h7l-2 6.5h-3z"/><path d="m12 12.5.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3z"/>';

export const PRESETS = [[7, 120], [3, 60], [14, 90], [30, 30]];
const title = (days, min) => `${days}일 연속 ${hm(min * 60)}`;
const diff = (a, b) => { const p = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(b) - p(a)) / 864e5); };
const md = d => (isDay(d) ? d.slice(5) : '-'); // 날짜가 빠진 옛 배지에 "fined"(undefined) 같은 글자가 보이지 않게
const list = k => { const v = store.get(k, []); return Array.isArray(v) ? v.filter(isObj) : []; };
export const badges = () => list('st.badges');
// 옛 형식·빠진 칸이 있어도 읽히게 기본값을 채워요. 잘못된 값이면 없는 것으로 봐요.
export function active() {
  const c = store.get('st.chal', null); if (!isObj(c) || !isDay(c.start)) return null;
  const days = Math.min(60, Math.max(1, Math.round(num(c.days)))), min = Math.min(900, Math.max(1, Math.round(num(c.min))));
  return { id: String(c.id || c.start), start: c.start, days, min, title: String(c.title || title(days, min)).slice(0, 30) };
}

// 날짜마다 ok(목표 채움) · miss(못 채움) · today(오늘, 진행 중) · future
export function status(c = active(), t = today()) {
  if (!c) return null;
  const m = dayTotals(Math.max(1, diff(c.start, t) + 1)), goal = c.min * 60, cells = [],coverage=studyCoverage(c.start,t);
  let ok = 0, fail = -1;
  for (let i = 0; i < c.days; i++) {
    const d = addDays(c.start, i), sec = m[d] || 0;
    const st = d > t ? 'future' : coverage.unknown(d)?'unknown':sec >= goal ? 'ok' : d === t ? 'today' : 'miss';
    if (st === 'ok') ok++; if (st === 'miss' && fail < 0) fail = i;
    cells.push({ d, sec, st });
  }
  return { c, cells, ok, fail, done: ok === c.days, todaySec: m[t] || 0, goal };
}

const logEnd = (c, ok, reached) => store.set('st.chalLog', [...list('st.chalLog'), { id: c.id, title: c.title, start: c.start, end: ok ? addDays(c.start, c.days - 1) : today(), ok, reached }].slice(-20));
// 공부를 저장할 때마다 불러요: 완주면 배지를 주고 끝내요. 알릴 말을 돌려줘요(없으면 '').
export function checkChallenge() {
  const s = status(); if (!s) return '';
  if (s.done) {
    store.set('st.badges', [...badges(), { id: s.c.id, title: s.c.title, days: s.c.days, min: s.c.min, start: s.c.start, end: addDays(s.c.start, s.c.days - 1), at: Date.now() }].slice(-200));
    logEnd(s.c, true, s.ok); store.set('st.chal', null);
    return `${s.c.title} 완주! 배지를 받았습니다`;
  }
  const t = s.cells.find(x => x.d === today()), key = `${s.c.id}:${today()}`;
  if (s.fail >= 0 || t?.st !== 'ok' || store.get('chalSaid', '') === key) return ''; // 끊긴 챌린지는 화면이 다시 시작을 권해요
  store.set('chalSaid', key); return `챌린지 오늘 목표 달성 (${s.ok}/${s.c.days}일)`;
}
function start(days, min) {
  store.set('st.chal', { id: Date.now().toString(36), start: today(), days, min, title: title(days, min) });
  toast('챌린지를 시작했습니다. 오늘이 1일째입니다');
}

export function challenge() {
  const msg = checkChallenge(); if (msg) toast(msg);
  const s = status(), B = badges();
  app.innerHTML = head('공부 인증 챌린지', 'study') + (s ? runCard(s) : pickCard()) + `
    <section class="card"><div class="ch"><h3>완주 배지 ${B.length}개</h3></div>
      ${B.length ? `<ul class="ch-badges">${B.slice().reverse().slice(0, 30).map(b => `<li><b>🏅 ${esc(b.title)}</b><span>${md(b.start)} ~ ${md(b.end)}</span></li>`).join('')}</ul>` : '<p class="muted">챌린지를 끝까지 하면 배지가 여기 쌓입니다. 스터디방 순위에도 배지 수가 보입니다.</p>'}
    </section>
    <p class="muted sr-foot">공부 탭 타이머·25분 집중·뽀모도로·직접 추가한 시간을 모두 더해서 자동으로 체크합니다. 스터디방 순위에는 직접 추가한 시간이 빠집니다. 참가비나 상금은 없습니다.</p>`;
  bind(s);
}

function pickCard() {
  return `<section class="card"><h3>새 챌린지</h3><p class="muted">하루 목표 시간을 정한 날수만큼 연속으로 채우면 완주입니다. 오늘부터 1일째로 세요.</p>
    <div class="quick">${PRESETS.map(([d, m]) => `<button class="qa" data-pre="${d}:${m}"><b>${esc(title(d, m))}</b><span>하루 ${hm(m * 60)} × ${d}일</span></button>`).join('')}</div>
    <form class="form row" id="ch-own"><label>날수 <input name="d" type="number" min="3" max="30" value="7" inputmode="numeric"></label><label>하루 분 <input name="m" type="number" min="10" max="600" value="120" inputmode="numeric"></label><button class="btn pri">직접 정해서 시작</button></form></section>`;
}

function runCard(s) {
  const { c, cells, ok, fail, todaySec, goal } = s, day = Math.min(c.days, diff(c.start, today()) + 1);
  const pct = Math.min(100, Math.round((todaySec / goal) * 100));
  return `<section class="card"><div class="ch"><h3>${esc(c.title)}</h3><span class="muted">${day}/${c.days}일째</span></div>
    ${fail >= 0 ? `<p class="warn">${fail + 1}일째(${esc(cells[fail].d.slice(5))})에 ${hm(goal)}을 못 채워서 끊겼습니다. 다시 시작해 보세요.</p>`
      : `<div class="goalrow"><span>오늘</span><div class="meter"><i style="width:${pct}%"></i></div><b>${hm(todaySec)} / ${hm(goal)}</b></div>`}
    ${cells.some(x=>x.st==='unknown')?'<p class="muted" role="status">공부 기록 일부 미확인 · 해당 날짜의 목표 달성 판정을 보류합니다.</p>':''}
    <ol class="ch-days">${cells.map((x, i) => `<li class="${x.st}" title="${esc(x.d)} · ${hm(x.sec)}"><small>${i + 1}</small>${x.st === 'ok' ? '✓' : x.st === 'miss' ? '×' : x.st==='unknown'?'?': x.st === 'today' ? `${Math.min(99, Math.round((x.sec / goal) * 100))}%` : ''}</li>`).join('')}</ol>
    <p class="muted">채운 날 ${ok}일 · 남은 날 ${cells.filter(x => x.st === 'future' || x.st === 'today').length}일</p>
    <div class="row">${fail >= 0 ? '<button class="btn pri" id="ch-again">오늘부터 다시</button>' : '<button class="btn pri" data-go="study">타이머 켜기</button>'}<button class="link danger" id="ch-stop">그만두기</button></div></section>`;
}

function bind(s) {
  $$('[data-pre]').forEach(b => b.onclick = () => { const [d, m] = b.dataset.pre.split(':').map(Number); start(d, m); challenge(); });
  $('#ch-own') && ($('#ch-own').onsubmit = e => {
    e.preventDefault(); const f = e.target.elements;
    const d = Math.min(30, Math.max(3, Math.round(num(f.d.value)))), m = Math.min(600, Math.max(10, Math.round(num(f.m.value))));
    const rd = Math.round(num(f.d.value)), rm = Math.round(num(f.m.value));
    start(d, m); challenge();
    if (rd !== d || rm !== m) toast(`챌린지는 3~30일, 하루 10~600분으로 맞춰서 ${d}일·${m}분으로 시작했습니다`);
  });
  $('#ch-again') && ($('#ch-again').onclick = () => { logEnd(s.c, false, s.ok); start(s.c.days, s.c.min); challenge(); });
  $('#ch-stop') && ($('#ch-stop').onclick = async () => { if (await ask('이 챌린지를 그만두시겠습니까? 받은 배지는 그대로입니다.', '그만두기')) { logEnd(s.c, false, s.ok); store.set('st.chal', null); challenge(); } });
}
