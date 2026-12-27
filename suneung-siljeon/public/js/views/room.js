// 스터디방: 초대 코드로 친구와 모여 오늘·이번 주 공부 시간 순위를 봐요.
// 로그인하지 않았으면(또는 계정 없는 로컬 모드면) 방 기능만 막고, 타이머는 공부 탭에서 그대로 써요.
// 순위에는 닉네임만 보여요(실명·학교 없음). 참가비·환급은 만들지 않아요.
import { isOldOrigin, NEW } from '../core/origin-move.js';
import { store } from '../core/store.js';
import { ask, head, I, toast } from '../core/ui.js';
import { $, $$, addDays, app, esc, hm, today } from '../core/util.js';
import { dayTotals, studyCoverage } from '../domain/model.js';
import { configured, signedIn } from '../lib/account.js';
import * as R from '../lib/room.js';
import { badges, checkChallenge } from './challenge.js';

I.room ||= '<circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M2.5 19a5.5 5.5 0 0 1 11 0"/><path d="M14 14.2a4.5 4.5 0 0 1 7.5 3.8"/>';

// 이번 주 월요일
const weekStart = (t = today()) => { const [y, m, d] = t.split('-').map(Number); return addDays(t, -((new Date(y, m - 1, d).getDay() + 6) % 7)); };
let cur = store.get('roomCur', '') || '', mode = 'today', rooms = null, busy = false, pending = '', again = false;

// 앱 어디서든 부르는 내 시간 올리기 (방에 들어가 있을 때만)
export function pushMine(force = false) {
  if (!R.ready() || !store.get('roomOn', false)) return Promise.resolve(false);
  const coverage=studyCoverage(addDays(today(),-7),today());
  const rows=Object.fromEntries(Object.entries(dayTotals(8,{ranked:true})).filter(([d])=>!coverage.unknown(d)));
  if(!Object.keys(rows).length)return Promise.resolve(false);
  return R.pushDays(rows, force).catch(() => false);
}

// 초대 주소(?room=코드)로 들어왔으면 그 코드. 방에 들어간 뒤에는 주소에서 지워요
const invited = () => { const v = new URLSearchParams(location.search).get('room'); return v ? R.cleanCode(v) : ''; };
function usedInvite() {
  const u = new URL(location.href); if (!u.searchParams.has('room')) return;
  u.searchParams.delete('room'); history.replaceState(history.state, '', u);
}

function gateCard() {
  // 로그인은 되어 있는데 아직 계정을 확인하지 못한 때(인터넷이 끊긴 채 앱을 연 경우)
  if (configured && signedIn()) return `<section class="card"><h3>스터디방</h3><p class="muted">계정을 확인하고 있습니다. 인터넷에 연결되면 방과 순위가 표시됩니다. 공부 타이머는 지금도 사용할 수 있고, 시간은 연결된 뒤에 반영됩니다.</p>
    <div class="row"><button class="btn" data-go="study">공부 타이머로</button></div></section>`;
  const msg = !configured
    ? '스터디방은 계정이 있어야 사용할 수 있습니다. 현재는 이 기기에만 저장하는 모드라 방 기능을 쓸 수 없습니다.'
    : '로그인하면 친구와 방을 만들어 공부 시간 순위를 볼 수 있습니다.';
  return `<section class="card"><h3>스터디방</h3><p class="muted">${msg} 공부 타이머는 지금처럼 그대로 사용할 수 있습니다.</p>
    <div class="row">${configured ? '<button class="btn pri" data-go="account">로그인하기</button>' : ''}<button class="btn" data-go="study">공부 타이머로</button></div></section>`;
}

export async function room() {
  app.innerHTML = head('스터디방', 'study') + (R.ready() ? '<p class="muted">방 목록을 불러오는 중이에요…</p>' : gateCard());
  if (!R.ready()) return;
  try { rooms = await R.myRooms(); } catch (e) { rooms = null; if (document.body.dataset.view === 'room') app.innerHTML = head('스터디방', 'study') + `<section class="card"><p class="muted">${esc(R.why(e))}</p><button class="btn" id="sr-retry">다시 불러오기</button></section>`; $('#sr-retry') && ($('#sr-retry').onclick = room); return; }
  if (document.body.dataset.view !== 'room') return;
  store.set('roomOn', rooms.length > 0);
  const code = invited(), joined = code && rooms.find(r => r.code === code);
  if (joined) { cur = joined.id; usedInvite(); }
  if (!rooms.some(r => r.id === cur)) cur = rooms[0]?.id || '';
  store.set('roomCur', cur);
  if (rooms.length) { const m = checkChallenge(); if (m) toast(m); await pushMine(true); R.setBadges(badges().length).catch(() => {}); }
  if (document.body.dataset.view !== 'room') return;
  draw();
  if (code && !joined) $('#sr-join [name=nick]')?.focus();
}

// 순위 카드만 다시 그려요. 화면 전체를 그리면 방 만들기·들어가기 칸에 적던 글이 지워져요
function redrawBoard(list = null) {
  const r = rooms.find(x => x.id === cur), el = $('.sr-board');
  if (!r || !el) return;
  el.outerHTML = boardCard(r, list); bindBoard(r, list);
}

function draw(list = null) {
  const r = rooms.find(x => x.id === cur);
  app.innerHTML = head('스터디방', 'study', r ? '<button class="link" id="sr-ref">새로고침</button>' : '') +
    (rooms.length > 1 ? `<div class="chips">${rooms.map(x => `<button class="chipb ${x.id === cur ? 'on' : ''}" data-room="${esc(x.id)}" aria-pressed="${x.id === cur}">${esc(x.name)}</button>`).join('')}</div>` : '') +
    (r ? boardCard(r, list) : `<section class="card"><h3>친구와 함께 공부하기</h3><p class="muted">방을 만들고 초대 코드를 나눠 주면 최대 20명이 오늘·이번 주 공부 시간 순위를 함께 볼 수 있습니다. 시간은 공부 탭 타이머와 뽀모도로 기록으로 자동 집계됩니다.</p></section>`) +
    `<section class="two">
      <form class="card form" id="sr-new"><h3>방 만들기</h3>
        <label>방 이름 <input name="name" maxlength="30" placeholder="예: 3반 독서실 친구들"></label>
        <label>내 닉네임 <input name="nick" maxlength="12" required placeholder="1~12자"></label>
        <p class="note">순위에는 닉네임만 표시됩니다. 실명이나 학교 이름은 쓰지 마세요.</p>
        <button class="btn pri">만들기</button></form>
      <form class="card form" id="sr-join"><h3>코드로 들어가기</h3>
        <label>초대 코드 <input name="code" maxlength="500" required placeholder="8자" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(invited())}"></label>
        <label>내 닉네임 <input name="nick" maxlength="12" required placeholder="1~12자"></label>
        <p class="note">친구에게 받은 문장을 그대로 붙여 넣어도 됩니다. 한 방은 최대 20명, 한 사람은 최대 5개 방까지 참여할 수 있습니다.</p>
        <button class="btn pri">들어가기</button></form>
    </section>
    <p class="muted sr-foot">순위는 각자의 타이머 기록으로 정해집니다. 앱을 열어 둔 동안 1분에 한 번 내 시간이 반영됩니다. 참가비와 상금은 없습니다.</p>`;
  $$('[data-room]').forEach(b => b.onclick = () => {
    cur = b.dataset.room; store.set('roomCur', cur);
    $$('[data-room]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); redrawBoard();
  });
  $('#sr-new').onsubmit = e => { e.preventDefault(); const f = e.target.elements; act(() => R.createRoom(f.name.value, f.nick.value), '방이 만들어졌습니다. 코드를 친구에게 보내 주세요.'); };
  $('#sr-join').onsubmit = e => { e.preventDefault(); const f = e.target.elements; const c = R.cleanCode(f.code.value); if (c.length !== 8) return toast(f.code.value.trim().length > 9 ? '붙여 넣은 글에서 초대 코드 8자를 찾지 못했습니다. 코드만 입력해 주세요.' : '코드 8자를 입력해 주세요'); act(async () => { const id = await R.joinRoom(c, f.nick.value); usedInvite(); return id; }, '방에 참여했습니다.'); };
  // 문장이나 주소를 붙여 넣으면 찾은 코드만 남겨서 맞는지 볼 수 있게 해요
  $('#sr-join [name=code]').oninput = e => { const v = e.target.value; if (v.length > 9) { const c = R.cleanCode(v); if (c.length === 8) e.target.value = c; } };
  if (r) bindBoard(r, list);
}

async function act(fn, ok) {
  if (busy) return; busy = true;
  try { const id = await fn(); if (typeof id === 'string' && id.length > 8) cur = id; toast(typeof ok === 'function' ? ok() : ok); store.set('roomOn', true); } catch (e) {
    busy = false;
    if (e?.message !== 'timeout') { toast(R.why(e)); return; }
    // 답이 늦었을 뿐 서버에서는 끝났을 수 있어요. 바로 다시 누르면 같은 방이 두 개 생기니 목록부터 다시 불러와 보여 줘요
    toast('응답이 늦어 처리되었는지 확인하지 못했습니다. 다시 불러온 목록에서 먼저 확인해 주세요.');
  }
  busy = false;
  if (document.body.dataset.view === 'room') room();
}

function boardCard(r, list) {
  const key = mode === 'week' ? 'week' : 'today';
  const rows = list ? [...list].sort((a, b) => b[key] - a[key] || a.nick.localeCompare(b.nick)) : null;
  const top = rows ? Math.max(1, ...rows.map(x => x[key])) : 1;
  const mi = rows ? rows.findIndex(x => x.me) : -1, label = key === 'week' ? '이번 주' : '오늘';
  const standing = mi < 0 ? '' : `<p class="sr-standing" id="sr-standing">${label} ${mi + 1}위${mi ? ` · 1위와 ${hm((rows[0][key] || 0) - (rows[mi][key] || 0))} 차이` : ''}</p>`;
  return `<section class="card sr-board"><div class="ch"><h3>${esc(r.name)}</h3><span class="muted">${rows ? rows.length : '-'}/20명</span></div>
    <div class="chips"><button class="chipb ${key === 'today' ? 'on' : ''}" data-mode="today" aria-pressed="${key === 'today'}">오늘</button><button class="chipb ${key === 'week' ? 'on' : ''}" data-mode="week" aria-pressed="${key === 'week'}">이번 주</button></div>
    ${standing}${!rows ? '<p class="muted" id="sr-load">순위를 불러오는 중이에요…</p>' : `<ol class="sr-rank">${rows.map((x, i) => `<li class="goalrow ${x.me ? 'me' : ''}">
      <span><b class="sr-no">${i + 1}</b>${esc(x.nick)}${x.badges ? ` <small title="완주 배지">🏅${x.badges | 0}</small>` : ''}</span>
      <div class="meter"><i style="width:${Math.round((x[key] / top) * 100)}%"></i></div><b>${hm(x[key] || 0)}</b>
      ${r.mine && !x.me ? `<button class="x" data-kick="${esc(x.mid)}" aria-label="내보내기">×</button>` : ''}</li>`).join('')}</ol>`}
    <div class="sr-code"><span>초대 코드 <b>${esc(r.code)}</b></span><button class="btn" id="sr-copy">코드 복사</button>${r.mine ? '<button class="link" id="sr-recode">코드 바꾸기</button>' : ''}</div>
    <div class="row"><button class="link" id="sr-nick">내 닉네임 바꾸기 (${esc(r.nick)})</button><button class="link danger" id="sr-leave">방 나가기</button></div></section>`;
}

async function bindBoard(r, list) {
  $$('[data-mode]').forEach(b => b.onclick = () => { mode = b.dataset.mode; redrawBoard(list); });
  $('#sr-ref').onclick = async () => { if (busy) return; busy = true; try { await pushMine(true); } finally { busy = false; } if (document.body.dataset.view === 'room') redrawBoard(); };
  $('#sr-copy').onclick = async () => { try { await navigator.clipboard.writeText(R.inviteText(r, isOldOrigin(location) ? NEW : location.origin)); toast('초대 코드와 주소가 복사되었습니다. 친구에게 붙여 넣어 보내 주세요.'); } catch { toast(`코드: ${r.code}`); } };
  $('#sr-recode') && ($('#sr-recode').onclick = async () => { if (await ask('코드를 새로 바꾸시겠습니까? 이전 코드로는 더 이상 참여할 수 없습니다. 이미 참여한 사람은 그대로 유지됩니다.', '바꾸기')) act(() => R.newCode(r.id), '코드가 변경되었습니다.'); });
  $('#sr-leave').onclick = async () => { if (await ask(`"${r.name}" 방에서 나가시겠습니까? 내 공부 기록은 그대로 남습니다.`, '나가기')) act(() => R.leave(r.id), '방에서 나왔습니다.'); };
  $('#sr-nick').onclick = () => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<form class="dlgbox form" role="dialog" aria-modal="true" aria-labelledby="srnickh"><h3 id="srnickh">닉네임 바꾸기</h3><label>닉네임 <input name="n" maxlength="12" required></label><p class="note">실명이나 학교 이름은 쓰지 마세요.</p><div class="dlgact"><button type="button" class="btn" data-x>취소</button><button class="btn pri">바꾸기</button></div></form>`;
    document.body.append(d); const inp = $('input', d); inp.value = r.nick; inp.focus(); d.cancel = () => $('#sr-nick')?.focus({ preventScroll: true }); // 그사이 순위를 다시 그렸어도 지금 화면의 단추로
    $('[data-x]', d).onclick = () => { d.remove(); d.cancel(); };
    $('form', d).onsubmit = e => { e.preventDefault(); if (!R.cleanNick(inp.value)) return toast('닉네임은 1~12자로 입력해 주세요'); d.remove(); d.cancel(); act(() => R.setNick(r.id, inp.value), '닉네임이 변경되었습니다.'); };
  };
  $$('[data-kick]').forEach(b => b.onclick = async () => {
    if (!await ask('이 사람을 방에서 내보내시겠습니까? 다시 들어오지 못하게 초대 코드도 새로 바뀝니다.', '내보내기')) return;
    // 서버 버전에 따라 코드가 저절로 바뀌기도, 그대로이기도 해서 앱에서 한 번 더 바꿔요
    let changed = false;
    act(async () => { await R.kick(r.id, b.dataset.kick); changed = await R.newCode(r.id).then(() => true, () => false); }, () => (changed ? '내보냈습니다. 초대 코드도 새로 바뀌었습니다.' : '내보냈습니다. 초대 코드는 바꾸지 못했으니 코드 바꾸기를 눌러 주세요.'));
  });
  // 불러오는 중에 오늘/이번 주를 눌러도 순위를 또 부르지 않아요 (다 오면 고른 쪽으로 그려요).
  // 그사이 방이 바뀌었으면(가입·내보내기·닉네임) 다 온 뒤 한 번 더 불러 최신 순위로 그려요
  if (list) return;
  if (pending === r.id) { again = true; return; }
  pending = r.id;
  try { const l = await R.board(r.id, weekStart(), today()); if (document.body.dataset.view === 'room' && cur === r.id) redrawBoard(l); }
  catch (e) { const s = $('#sr-load'); if (s && cur === r.id) s.textContent = R.why(e); }
  finally { if (pending === r.id) { pending = ''; if (again) { again = false; if (document.body.dataset.view === 'room' && cur === r.id) redrawBoard(); } } }
}
