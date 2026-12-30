// 학원용: 학원 만들기·강사 초대·반·학생 명단. 시험·채점·성적표·답안지는 academy-exam.js
import { store } from '../core/store.js';
import { ask, head, icon, toast } from '../core/ui.js';
import { $, $$, app, esc, today } from '../core/util.js';
import * as A from '../lib/academy.js';
import { configured, currentUser, kind, setKind } from '../lib/account.js';
import { examEdit, examPage } from './academy-exam.js';
import { confirmDups, dupNames, dupText, fillTel, rosterPlan, rosterTable, wireRoster } from './academy-roster.js';
import { draftCount } from './academy-paste.js';
import { moveHtml, wireMove } from './academy-move.js';
import { loadClassResults, parentListHtml, wireParent } from './academy-parent.js';
import { bookHtml, orgSummaryHtml, wireBook } from './academy-book.js';
import { mountRetests } from './academy-retests.js';
import { mountRetestDraft } from './academy-retest-draft.js';
import { byExam, oddNames, parseRoster } from '../domain/academy.js';
import { academyDemo } from './academy-demo.js';

export { parseRoster }; // 예전 테스트가 여기서 가져가요

// 지금 보는 곳: { org, cls } (학원·반 객체). 화면을 다시 그려도 유지돼요
const at = { org: null, cls: null, tab: 'roster', draft: null };
// 아직 등록하지 않은 명단: 화면을 다시 그려도 살려 두고, 나가기 전에 물어봐요
const draftOf = id => (at.draft?.id === id ? at.draft.text : '');
const unsaved = () => !!at.draft?.text.trim();
const leave = f => async () => { if (unsaved() && !await ask('붙여 넣은 명단을 아직 등록하지 않았습니다. 이동하면 사라집니다.', '지우고 이동')) return; at.draft = null; f(); };
addEventListener('beforeunload', e => { if (unsaved()) e.preventDefault(); });
// 로그아웃·다른 계정 로그인 때 앞사람의 학원·반이 남지 않게 비워요
export const resetAcademy = () => { at.org = at.cls = at.draft = null; at.tab = 'roster'; academy.listed = false; seq++; };
// 늦게 온 응답이 다른 화면을 덮지 않게: 그릴 때마다 번호를 올리고, 기다린 뒤 번호가 그대로인지 봐요
let seq = 0;
const stale = my => my !== seq || !location.hash.startsWith('#academy');
// 불러오기 실패: 저장 실패 문구 대신 다시 시도 버튼을 '불러오는 중' 자리에 둬요
const loadFail = (e, retry) => { const box = $('.acload'); if (!box) return toast('불러오지 못했습니다.'); box.classList.remove('acload'); box.innerHTML = `<p>불러오지 못했습니다. ${esc(A.why(e))}</p><button class="btn" id="acre">다시 시도</button>`; $('#acre').onclick = retry; };
const busy = (b, on) => { if (b) { b.disabled = on; b.classList.toggle('busy', on); } };
const fail = e => toast('저장하지 못했습니다. ' + A.why(e));
// 이름을 생략한 계정은 학생 명단이나 학부모 안내문에 이메일 앞부분을 대신 쓰지 않는다.
const myName = () => {
  const name = currentUser()?.user_metadata?.name;
  return typeof name === 'string' ? name.trim() : '';
};
// 처음 온 원장님이 순서를 헤매지 않게: 반이 없을 때 학원 화면 맨 위에 보여요
const STEPS = ['반 만들기', '학생 명단 붙여 넣기', '시험 만들기·정답 입력', '답안지 인쇄·채점'];
const startHtml = () => `<div class="card acstart"><h3>시작 순서</h3><p class="muted small">아래 순서대로 진행하면 첫 채점까지 빠르게 마칠 수 있습니다.</p>
  <ol class="acsteps">${STEPS.map((t, i) => `<li${i ? '' : ' class="on" aria-current="step"'}><b>${i + 1}</b><span>${t}</span>${i ? '' : '<em>지금</em>'}</li>`).join('')}</ol>${demoBtn}</div>`;
// 반을 만들기 전에 성적표가 어떻게 나오는지 가짜 반으로 먼저 봐요(저장 없음)
const demoBtn = `<p class="muted small">채점 결과가 어떻게 표시되는지 예시 반으로 미리 확인할 수 있습니다.</p><button class="btn" data-demo>예시 반 둘러보기</button>`;
const wireDemo = back => $$('[data-demo]').forEach(b => b.onclick = () => {
  // 아직 제출하지 않은 입력은 이 탭의 같은 계정·학원으로 복귀할 때만 돌려놓습니다.
  const sameAccount = A.rosterCopyActorGuard(), org = at.org, trial = ++seq;
  const draft = $$('#acnew input, #acjoin input, #acnewc input')
    .filter(i => i.type === 'text' && i.value !== i.defaultValue && !i.form.querySelector('.busy'))
    .map(i => [i.form.id, i.name, i.value]);
  if (!draft.length) return academyDemo(back);
  const resume = async last => {
    if (stale(last)) return;
    const reload = back(), turn = seq;
    await reload;
    if (stale(turn) || at.org !== org || !sameAccount()) return;
    const retry = $('#acre');
    if (retry) { retry.onclick = () => resume(turn); return; }
    for (const [id, name, value] of draft) {
      const input = $('#' + id)?.elements.namedItem(name);
      if (input && input.value === input.defaultValue) input.value = value;
    }
    $('[data-demo]')?.focus();
  };
  academyDemo(() => resume(trial));
});
export const SAMPLE = '김연습, 고2\n이연습, 고2\n박연습, 고2'; // 빈 반의 '연습 이름 3명 넣기'
// 반 화면에서 다음에 할 일 한 줄. 학생과 시험이 다 있으면 안 보여요
const nextHtml = (st, ex) => !st.length ? `<div class="card acnext"><p><b>다음 할 일</b> 학생 명단을 붙여 넣어 주세요.</p><button class="btn" id="acgonext">명단 등록</button></div>`
  : !ex.length ? `<div class="card acnext"><p><b>다음 할 일</b> 시험을 만들고 정답을 입력하면 이름이 인쇄된 답안지를 출력할 수 있습니다.</p><button class="btn pri" id="acgonext">새 시험 만들기</button></div>` : '';

// 학생 계정으로는 학원 데이터를 열지 않아요. 원장·강사라면 계정 종류를 바꿔서 써요
function studentOnly() {
  app.innerHTML = head('학원용') + `<div class="card"><h3>학생 계정으로 로그인됨</h3>
    <p>학원 관리(반·명단·채점·성적표)는 학원 계정에서 이용할 수 있습니다. 원장님이나 강사님이라면 이 계정을 학원 계정으로 전환하거나, 학원용 이메일로 새로 가입해 주세요.</p>
    <div class="row"><button class="btn pri" id="ackind">학원 계정으로 전환</button><button class="btn" data-go="home">학생 홈</button></div></div>`;
  const b = $('#ackind');
  b.onclick = async () => {
    if (!await ask('이 계정을 학원 계정으로 전환하시겠습니까? 학생 화면은 닫히고 학원 관리만 표시됩니다. 학생 기록은 그대로 유지됩니다.', '전환')) return;
    busy(b, true);
    try { await setKind('academy'); academy(); } catch (e) { fail(e); busy(b, false); }
  };
}

export async function academy() {
  if (!configured) { app.innerHTML = head('학원용') + `<div class="card"><p>학원용은 계정이 연결된 버전에서만 이용할 수 있습니다.</p></div>`; return; }
  if (kind() === 'student') return studentOnly();
  if (at.cls) return classPage();
  if (at.org) return orgPage();
  app.innerHTML = head('학원용') + `<div class="card acload">불러오는 중…</div>`;
  let orgs = []; const my = ++seq;
  try { orgs = await A.myOrgs(); } catch (e) { if (stale(my)) return; app.innerHTML = head('학원용') + `<div class="card"><p>학원 정보를 불러오지 못했습니다. ${esc(A.why(e))}</p><button class="btn" id="acre">다시 시도</button></div>`; $('#acre').onclick = academy; return; }
  if (stale(my)) return;
  const last = store.get('acOrg', ''), pick = orgs.find(o => o.id === last);
  if (pick && !academy.listed) { at.org = pick; return orgPage(); }
  app.innerHTML = head('학원용') + `
  <div class="card achero">
    <h2>채점과 성적표를 한 번에</h2>
    <p class="muted">반을 만들고 학생 명단을 붙여 넣으면 이름이 인쇄된 OMR 답안지를 출력할 수 있습니다. 답을 입력하면 채점과 반 성적표가 바로 생성됩니다.</p>
    ${kind() === 'academy' ? '<p><button class="link" data-go="account">내 계정 · 로그아웃</button></p>' : ''}
  </div>
  ${orgs.length ? `<div class="card"><h3>내 학원</h3><div class="aclist">${orgs.map(o => `<button class="acrow" data-org="${esc(o.id)}"><b>${esc(o.name)}</b><span>${o.role === 'owner' ? '원장' : '강사'}</span>${icon('arrow')}</button>`).join('')}</div></div>` : ''}
  <div class="card"><h3>새 학원 만들기</h3>
    <form id="acnew" class="acform"><label>학원 이름<input name="n" maxlength="60" required placeholder="예: 바른영어학원"></label>
    <label>내 이름(학생·강사에게 표시됨)<input name="m" maxlength="40" value="${esc(myName())}"></label>
    <button class="btn pri">만들기</button></form>${demoBtn}</div>
  <div class="card"><h3>초대 코드로 참여</h3><p class="muted">원장님께 받은 8자리 코드를 입력하면 강사로 참여할 수 있습니다.</p>
    <form id="acjoin" class="acform row"><input name="c" aria-label="초대 코드" maxlength="8" required placeholder="ABCD2345" autocapitalize="characters" style="text-transform:uppercase"><button class="btn">참여</button></form></div>`;
  $$('[data-org]').forEach(b => b.onclick = () => { at.org = orgs.find(o => o.id === b.dataset.org); store.set('acOrg', at.org.id); orgPage(); });
  wireDemo(() => { academy.listed = true; return academy(); });
  $('#acnew').onsubmit = async e => {
    e.preventDefault(); const f = e.target, b = $('button', f); if (b.disabled) return;
    if (!f.elements.n.value.trim()) return toast('학원 이름을 입력해 주세요.');
    busy(b, true);
    try { const id = await A.createOrg(f.elements.n.value.trim(), f.elements.m.value.trim()); store.set('acOrg', id); academy.listed = false; toast('학원이 생성되었습니다.'); at.org = null; await academy(); }
    catch (er) { fail(er); busy(b, false); }
  };
  $('#acjoin').onsubmit = async e => {
    e.preventDefault(); const f = e.target, b = $('button', f); if (b.disabled) return; busy(b, true);
    try { const id = await A.joinOrg(f.elements.c.value, myName()); store.set('acOrg', id); academy.listed = false; toast('학원에 참여했습니다.'); await academy(); }
    catch (er) { toast('참여하지 못했습니다. ' + A.why(er)); busy(b, false); }
  };
}

const inviteHtml = rows => rows.filter(i => !i.used_by && new Date(i.expires_at) > new Date()).map(i =>
  `<p class="accode"><b>${esc(i.code)}</b> <span class="muted">${new Date(i.expires_at).toLocaleDateString('ko-KR')}까지 · 1회만 사용 가능</span></p>`).join('');

async function orgPage() {
  if (!location.hash.startsWith('#academy')) return;
  const o = at.org, owner = o.role === 'owner';
  app.innerHTML = head(esc(o.name), 'home', `<button class="link" id="acswitch">학원 바꾸기</button>`) + `<div class="card acload">불러오는 중…</div>`;
  $('#acswitch').onclick = () => { at.org = null; academy.listed = true; academy(); };
  let cls = [], mem = [], inv = []; const my = ++seq;
  try { [cls, mem, inv] = await Promise.all([A.classes(o.id), A.members(o.id), owner ? A.invites(o.id) : []]); } catch (e) { if (!stale(my)) loadFail(e, orgPage); return; }
  if (stale(my)) return;
  const nameOf = uid => mem.find(m => m.user_id === uid)?.name || '이름 없음';
  app.innerHTML = head(esc(o.name), 'home', `<button class="link" id="acswitch">학원 바꾸기</button>`) + `${cls.length ? '' : startHtml()}
  <div class="card"><div class="dash-title"><h2>반 <small>${cls.length}개</small></h2></div>
    ${cls.length ? `<div class="aclist">${cls.map(c => `<button class="acrow" data-cls="${esc(c.id)}"><b>${esc(c.name)}</b><span>${[c.grade, owner ? nameOf(c.teacher_id) : ''].filter(Boolean).map(esc).join(' · ')}</span>${icon('arrow')}</button>`).join('')}</div>` : `<p class="muted">아직 반이 없습니다. 첫 반을 만들어 보세요.</p>`}
    <form id="acnewc" class="acform row"><input name="n" aria-label="반 이름" maxlength="40" required placeholder="반 이름 (예: 고2 A반)"><input name="g" aria-label="학년" maxlength="20" placeholder="학년" class="short"><button class="btn pri">반 만들기</button></form>
  </div>
  ${cls.length ? `<div class="card" id="acsum"><div class="acrow2"><h3>반별 현황</h3><button class="btn" id="acsumb">불러오기</button></div><p class="muted small">반별 최근 시험 평균과 점수가 하락한 학생 수를 한 표로 확인합니다.</p><div id="acsumt"></div></div>` : ''}
  <div class="card"><h3>선생님 <small>${mem.length}명</small></h3>
    <div class="aclist">${mem.map(m => `<div class="acrow static"><b>${esc(m.name || '이름 없음')}</b><span>${m.role === 'owner' ? '원장' : '강사'}${m.user_id === currentUser()?.id ? ' · 나' : ''}</span>${owner && m.role !== 'owner' ? `<button class="link danger" data-rm="${esc(m.user_id)}">내보내기</button>` : ''}</div>`).join('')}</div>
    ${owner ? `<button class="btn" id="acinv">강사 초대 코드 만들고 복사</button>
    <div id="acinvites">${inviteHtml(inv)}</div>
    <p class="muted small">강사는 수능실전 계정으로 가입한 뒤 학원용 화면에서 이 코드를 입력합니다. 강사는 맡은 반만 볼 수 있습니다.</p>` : ''}
  </div>
  ${owner && cls.length && mem.length > 1 ? `<div class="card"><h3>반 담당 변경</h3>${cls.map(c => `<label class="acsel"><span>${esc(c.name)}</span><select data-tc="${esc(c.id)}">${mem.map(m => `<option value="${esc(m.user_id)}" ${m.user_id === c.teacher_id ? 'selected' : ''}>${esc(m.name || '이름 없음')}</option>`).join('')}</select></label>`).join('')}</div>` : ''}`;
  $('#acswitch').onclick = () => { at.org = null; academy.listed = true; academy(); };
  $$('[data-cls]').forEach(b => b.onclick = () => { at.cls = cls.find(c => c.id === b.dataset.cls); at.tab = 'roster'; classPage(); });
  wireDemo(orgPage);
  $('#acsumb')?.addEventListener('click', async e => {
    const b = e.currentTarget; if (b.disabled) return; busy(b, true); const my2 = seq;
    try {
      const html = await orgSummaryHtml(cls); if (stale(my2) || !$('#acsumt')) return;
      $('#acsumt').innerHTML = html; b.hidden = true;
      $$('#acsumt [data-cls]').forEach(x => x.onclick = () => { at.cls = cls.find(c => c.id === x.dataset.cls); at.tab = 'book'; classPage(); });
      $('#acsumcp')?.addEventListener('click', async ev => { try { await navigator.clipboard.writeText(ev.currentTarget.dataset.text); toast('반별 현황이 복사되었습니다. 원장님 메모나 단체 대화방에 붙여 넣으세요.'); } catch { toast('복사하지 못했습니다. 표를 직접 선택해 복사해 주세요.'); } });
    } catch { if (!stale(my2)) { toast('반별 현황을 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.'); busy(b, false); } }
  });
  let again = false; // 응답만 끊겨 실패로 보여도 반은 만들어졌을 수 있어, 다시 누르면 반 목록을 새로 받아 같은 이름을 확인해요
  $('#acnewc').onsubmit = async e => {
    e.preventDefault(); const f = e.target, b = $('button', f); if (b.disabled) return;
    const name = f.elements.n.value.trim().replace(/\s+/g, ' '), grade = f.elements.g.value.trim();
    if (!name) return toast('반 이름을 입력해 주세요.');
    busy(b, true);
    if (again) try { cls = await A.classes(o.id); } catch (er) { fail(er); return busy(b, false); }
    // 같은 이름 반이 이미 있으면 한 번 물어봐요 (답안지·성적표에서 헷갈려요)
    if (cls.some(c => c.name.replace(/\s+/g, ' ').trim() === name) && !await ask(`${name}이(가) 이미 있습니다. 같은 이름으로 또 만드시겠습니까?`, '만들기')) return busy(b, false);
    try { at.cls = await A.addClass(o.id, name, grade); at.tab = 'roster'; classPage(); } catch (er) { again = true; fail(er); busy(b, false); } // 적은 이름은 그대로 둬요
  };
  $('#acinv')?.addEventListener('click', async e => {
    const b = e.currentTarget, sameAccount = A.rosterCopyActorGuard();
    const current = () => !stale(my) && at.org === o && b.isConnected && sameAccount();
    if (b.disabled || !current()) return;
    const keyboard = b.matches(':focus-visible');
    busy(b, true);
    try {
      const code = await A.makeInvite(o.id);
      if (!current()) return;
      const list = $('#acinvites');
      list.insertAdjacentHTML('afterbegin', `<p class="accode"><b>${esc(code)}</b> <span class="muted">유효기간 확인 중…</span></p>`);
      let copied = false;
      try { await navigator.clipboard.writeText(code); copied = true; } catch { /* 아래 코드에서 직접 복사 */ }
      if (!current()) return;
      toast(copied ? '초대 코드를 복사했습니다.' : '초대 코드를 복사하지 못했습니다. 아래에서 직접 복사해 주세요.');
      // 작성 중인 반 정보와 초점을 유지하도록 초대 목록만 새로 읽습니다.
      try {
        const rows = await A.invites(o.id);
        if (current()) list.innerHTML = inviteHtml(rows);
      } catch {
        if (current()) $('span', list).textContent = '학원을 다시 열어 유효기간을 확인해 주세요.';
      }
    } catch (er) { if (current()) fail(er); }
    finally {
      busy(b, false);
      if (keyboard && current() && document.activeElement === document.body) b.focus({ preventScroll: true });
    }
  });
  $$('[data-rm]').forEach(b => b.onclick = async () => { if (await ask('이 선생님을 학원에서 내보내시겠습니까? 담당 반은 원장님이 계속 볼 수 있습니다.', '내보내기')) { try { await A.removeMember(o.id, b.dataset.rm); orgPage(); } catch (er) { fail(er); } } });
  $$('[data-tc]').forEach(s => s.onchange = async () => {
    s.disabled = true;
    try {
      await A.setTeacher(s.dataset.tc, s.value); toast('담당이 변경되었습니다.');
      // 위쪽 반 목록의 담당 이름도 바로 바꿔요 (예전엔 다시 들어와야 바뀌었어요)
      const c = cls.find(x => x.id === s.dataset.tc), row = $$('#app .acrow[data-cls]').find(x => x.dataset.cls === s.dataset.tc);
      if (c) c.teacher_id = s.value;
      if (c && row) $('span', row).textContent = `${c.grade} · ${nameOf(s.value)}`;
    } catch (er) { fail(er); orgPage(); } finally { s.disabled = false; }
  });
}

async function classPage() {
  if (!location.hash.startsWith('#academy')) return;
  const o = at.org, c = at.cls,copyActor=A.rosterCopyActorGuard();
  const back = `<button class="iconbtn" id="acback" aria-label="뒤로">${icon('back')}</button>`;
  const top = `<header class="head">${back}<h1>${esc(c.name)}</h1><div><button class="link danger" id="acdelc">반 삭제</button></div></header>
  <div class="actabs"><button data-tab="roster" class="${at.tab === 'roster' ? 'on' : ''}" aria-pressed="${at.tab === 'roster'}">학생 명단</button><button data-tab="exams" class="${at.tab === 'exams' ? 'on' : ''}" aria-pressed="${at.tab === 'exams'}">시험·채점</button><button data-tab="parent" class="${at.tab === 'parent' ? 'on' : ''}" aria-pressed="${at.tab === 'parent'}">학부모 리포트</button><button data-tab="book" class="${at.tab === 'book' ? 'on' : ''}" aria-pressed="${at.tab === 'book'}">누적 성적표</button></div>`;
  app.innerHTML = top + `<div class="card acload">불러오는 중…</div>`;
  const wireNav = () => {
    $('#acback').onclick = leave(() => { at.cls = null; orgPage(); });
    $$('[data-tab]').forEach(b => { const go = () => { at.tab = b.dataset.tab; classPage(); }; b.onclick = b.dataset.tab === at.tab ? go : leave(go); });
  };
  wireNav();
  let st = [], ex = [], pr = null; const my = ++seq;
  try {
    [st, ex] = await Promise.all([A.roster(c.id), A.exams(c.id)]);
    if (at.tab === 'parent' || at.tab === 'book') pr = await loadClassResults(ex);
  } catch (e) { if (!stale(my)) loadFail(e, classPage); return; }
  if (stale(my)||!copyActor()) return;
  ex = [...ex].sort((a, b) => byExam(b, a)); // 최신 시험이 위로
  const body = at.tab === 'parent' ? parentListHtml(st, pr) : at.tab === 'book' ? bookHtml(st, pr, ex) : at.tab === 'roster' ? `
  <div class="card"><div class="dash-title"><h2>학생 <small>${st.length}명</small></h2></div>
    ${rosterTable(st)}
  </div>
  ${moveHtml(st)}
  <div class="card"><h3>명단 일괄 등록</h3><p class="muted">한 줄에 한 명씩 <b>이름, 학년, 학부모 연락처</b>를 입력하세요. 엑셀에서 세 칸을 복사해 붙여 넣어도 됩니다.</p>
    <textarea id="acpaste" rows="6" placeholder="김민준, 고2, 010-0000-0000&#10;이서연, 고2"></textarea>
    <p class="muted small" id="acprev"></p><button class="btn pri" id="acadd">명단 등록</button>${st.length ? '' : ' <button class="btn" id="acsample">연습 이름 3명 넣기</button>'} <button class="btn" id="acaddnew" hidden></button> <button class="btn" id="acfilltel" hidden></button></div>` : `
  <div class="card"><div class="dash-title acrow2"><h2>시험 <small>${ex.length}개</small></h2><div><a class="btn" href="handout.html" target="_blank" rel="noopener">학생 안내지</a> <button class="btn pri" id="acnewx">새 시험</button></div></div>
    ${ex.length ? `<div class="aclist">${ex.map(x => `<button class="acrow" data-x="${esc(x.id)}"><b>${esc(x.title)}</b><span>${[x.subject, `${x.n}문항`, x.exam_date, draftCount(x.id) && `저장하지 않은 답 ${draftCount(x.id)}명`].filter(Boolean).map(esc).join(' · ')}</span>${icon('arrow')}</button>`).join('')}</div>` : `<p class="muted">시험을 만들고 정답을 입력하면 답안지 인쇄와 채점을 할 수 있습니다.</p>`}
  </div>`;
  app.innerHTML = top + (at.tab === 'roster' || at.tab === 'exams' ? nextHtml(st, ex) : '') + body;
  wireNav();
  $('#acdelc').onclick = async () => { if (await ask(`${c.name}을(를) 삭제하시겠습니까? 학생 명단과 시험, 채점 결과가 모두 삭제되며 되돌릴 수 없습니다.`, '삭제')) { try { await A.delClass(c.id); at.cls = at.draft = null; orgPage(); } catch (e) { fail(e); } } };
  const currentRoster = () => copyActor() && !stale(my) && at.tab === 'roster' && at.org?.id === o.id && at.cls?.id === c.id;
  if (at.tab === 'roster') wireRoster(st, { reload: classPage, fail, current: currentRoster });
  if (at.tab === 'roster') wireMove({org:o, cls:c, st, current:currentRoster});
  if (at.tab === 'parent') wireParent({ org: o, cls: c, teacher: myName() }, st, pr, classPage);
  if (at.tab === 'book') {
    wireBook({ org: o, cls: c, teacher: myName() }, st, pr, classPage);
    const current = () => copyActor() && !stale(my) && at.tab === 'book' && at.org?.id === o.id && at.cls?.id === c.id;
    mountRetestDraft({ anchor: $('#acbk'), org: o, cls: c, st, exams: ex, loaded: pr.results, current,
      open: exam => examPage({ org: o, cls: c, exam, tab: 'print', back: classPage }) }, A);
    mountRetests({ root: app, st, org: o, cls: c, exams: ex, loaded: pr.results, read: A.results, current });
  }
  const ta = $('#acpaste');
  if (ta) {
    ta.value = draftOf(c.id);
    // 이름 칸이 빈 줄(예: ", 중2")은 들어가지 않아요. 몇 줄인지 미리 알려 줘요
    const skipped = (txt, n) => Math.max(0, txt.split(/\r?\n/).filter(l => l.trim()).length - n);
    ta.oninput = () => { at.draft = { id: c.id, text: ta.value }; const l = parseRoster(ta.value), d = dupNames(st, l), sk = skipped(ta.value, l.length); $('#acprev').textContent = l.length || sk ? `${l.length}명을 등록합니다` + (l.length ? ` · 첫 학생: ${l[0].name} / ${l[0].grade || '학년 없음'} / ${l[0].contact || '연락처 없음'}` : '') + (sk ? ` · 이름이 없거나 제목인 ${sk}줄은 제외합니다` : '') + (d.any ? ` · 확인해 주세요: ${dupText(d)}` : '') + (oddNames(l).length ? ` · 숫자가 많거나 너무 긴 이름 ${oddNames(l).length}명(${oddNames(l).slice(0, 3).join(', ')})이 있습니다` : '') : '';
      // 이미 있는 학생이 섞인 명단이면, 새 학생만 넣거나 빈 연락처만 채울 수 있게 단추를 보여 줘요
      const P = rosterPlan(st, l), nb = $('#acaddnew'), fb = $('#acfilltel');
      nb.hidden = !(P.some && P.fresh.length); nb.textContent = `반에 없는 ${P.fresh.length}명만 등록`;
      fb.hidden = !P.fill.length; fb.textContent = `비어 있는 연락처 ${P.fill.length}명 채우기`; };
    if (ta.value) ta.oninput();
    // 명단 파일이 없어도 답안지 인쇄와 채점을 먼저 해 볼 수 있게 칸만 채워요. 등록은 선생님이 눌러요
    $('#acsample')?.addEventListener('click', () => {
      if (ta.value.trim()) return toast('명단 칸에 입력한 내용이 있습니다. 지운 뒤 다시 눌러 주세요.');
      ta.value = SAMPLE; ta.oninput(); toast('연습 이름을 넣었습니다. 명단 등록을 누르면 반에 추가되며, 나중에 명단에서 삭제할 수 있습니다.');
    });
    $('#acfilltel').onclick = async e => {
      const btn = e.currentTarget; if (btn.disabled) return; btn.disabled = true;
      const text = ta.value, list = parseRoster(text), planned = rosterPlan(st, list).fill;
      const current = () => currentRoster() && btn.isConnected && ta.value === text;
      try {
        if (!planned.length || !current()) return;
        const latest = await A.roster(c.id);
        if (!current()) return;
        const valid = rosterPlan(latest, list).fill;
        // 명단을 연 뒤 동명이인이 추가되거나 연락처·학년이 바뀐 학생은 자동으로 채우지 않습니다.
        const fill = planned.filter(f => valid.some(v => v.id === f.id && v.name === f.name && v.parent_contact === f.parent_contact) &&
          latest.find(s => s.id === f.id).grade === st.find(s => s.id === f.id).grade);
        const { done } = await fillTel(fill, current);
        if (!currentRoster() || !btn.isConnected) return;
        const left = planned.length - done;
        toast(left ? `연락처 ${done}명을 채웠습니다. 나머지 ${left}명은 명단과 연락처를 다시 확인해 주세요.` : `학부모 연락처 ${done}명을 채웠습니다.`);
        classPage(); // 붙여 넣은 글은 남겨 새 학생도 이어서 등록할 수 있게 해요
      } catch (er) { if (currentRoster()) fail(er); }
      finally { if (btn.isConnected) btn.disabled = false; }
    };
    let again = false; // 응답이 끊겨 실패로 보여도 서버에는 들어갔을 수 있어, 다시 누르면 명단을 새로 받아 겹치는지 봐요
    $('#acadd').onclick = $('#acaddnew').onclick = async e => {
      const btn = e.currentTarget, only = btn.id === 'acaddnew'; if (btn.disabled) return; btn.disabled = true;
      try {
      if (again) st = await A.roster(c.id);
      const all = parseRoster(ta.value), list = only ? rosterPlan(st, all).fresh : all; if (!list.length) return toast('등록할 학생이 없습니다.');
      if (st.length + list.length > 300) return toast('한 반에는 300명까지 등록할 수 있습니다.');
      if (!await confirmDups(st, list)) return;
      const sent = ta.value, r = await A.addStudents(o.id, c.id, list); if (draftOf(c.id) === sent) at.draft = null; toast(r.cut ? `${r.added}명을 등록했습니다. 한 번에 300명까지만 등록할 수 있어 ${r.cut}명은 제외되었습니다. 나누어 다시 등록해 주세요.` : r.added ? `${r.added}명이 등록되었습니다.` : '이름이 있는 학생이 없습니다.'); if (at.cls?.id === c.id) classPage();
      } catch (er) { again = true; fail(er); } finally { btn.disabled = false; }
    };
  }
  const newExam = from => examEdit({ org: o, cls: c, previous: ex, from, back: classPage });
  $('#acnewx')?.addEventListener('click', () => newExam());
  $('#acgonext')?.addEventListener('click', async () => {
    if (st.length) return newExam();
    if (at.tab !== 'roster') { at.tab = 'roster'; await classPage(); }
    const t = $('#acpaste'); if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.focus({ preventScroll: true }); }
  });
  $$('[data-x]').forEach(b => b.onclick = () => examPage({ org: o, cls: c, exam: ex.find(x => x.id === b.dataset.x), roster: st, back: classPage }));
  // 명단 탭에서는 가장 최근 시험만 봐요(반을 열면 먼저 보이는 탭이라 '다음 시험 만들기'가 여기서도 보여야 해요)
  if ((at.tab === 'exams' || at.tab === 'roster') && st.length) gradedCounts(ex.slice(0, at.tab === 'exams' ? 12 : 1), st, my, {
    open: x => examPage({ org: o, cls: c, exam: x, roster: st, back: classPage }),
    next: x => leave(() => newExam(x))(),
  });
}

// 가장 최근 시험 x의 채점이 끝났으면 '다음 시험 만들기' 안내. 결석한 학생이 있어도 시험 다음 날부터는 끝난 것으로 봐요
export const nextExamHtml = (x, graded, total, day = today()) => (!(graded > 0) || (graded < total && !(x.exam_date < day)) ? '' :
  `<div class="card acnext"><p><b>다음 할 일</b> ${esc(x.title)} 채점이 끝났습니다. 과목, 문항 수, 보기 수, 배점은 이 시험과 같게 채워 둡니다.</p><button class="btn pri" id="acgonew">다음 시험 만들기</button></div>`);

// 시험 목록에 "채점 몇 명/몇 명"을 나중에 붙여요. 앞 12개만, 못 불러온 시험은 그냥 비워 둬요
// '다음 할 일': 아직 한 시험도 채점하지 않았으면 가장 최근 시험 채점(open), 가장 최근 시험의 채점이 끝났으면 다음 시험 만들기(next)
async function gradedCounts(list, st, my, { open, next }) {
  const ids = new Set(st.map(s => s.id));
  const got = await Promise.all(list.map(x => A.results(x.id).then(rs => rs.filter(r => ids.has(r.roster_id)).length).catch(() => null)));
  if (stale(my)) return;
  list.forEach((x, i) => {
    const row = $$('#app .acrow[data-x]').find(b => b.dataset.x === x.id), sp = row && $('span', row);
    if (sp && got[i] !== null && !sp.dataset.got) { sp.dataset.got = '1'; sp.textContent += ` · 채점 ${got[i]}/${st.length}명`; }
  });
  if (!list.length || $('#app .acnext')) return;
  const nextExam = nextExamHtml(list[0], got[0], st.length);
  if (nextExam) {
    $('#app .actabs')?.insertAdjacentHTML('afterend', nextExam);
    $('#acgonew')?.addEventListener('click', () => next(list[0]));
  } else if (at.tab === 'exams' && got.every(g => g === 0)) {
    $('#app .actabs')?.insertAdjacentHTML('afterend', `<div class="card acnext"><p><b>다음 할 일</b> 이름이 인쇄된 답안지로 시험을 본 뒤 학생 답을 입력하면 채점과 성적표가 생성됩니다.</p><button class="btn pri" id="acgograde">채점하기</button></div>`);
    $('#acgograde')?.addEventListener('click', () => open(list[0]));
  }
}
