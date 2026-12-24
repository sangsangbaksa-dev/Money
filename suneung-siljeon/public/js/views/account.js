import { runSync, store, syncProblem } from '../core/store.js';
import { S } from '../core/state.js';
import { ask, head, toast } from '../core/ui.js';
import { $, $$, app, esc } from '../core/util.js';
import * as acct from '../lib/account.js';
import { paperCount } from '../lib/paper.js';
import { setTheme, themeOf, THEMES } from '../core/theme.js';
import { hasNext, ungraded } from '../exam/resume.js';
import { accessView, practiceLabel } from '../core/entry.js';
const acadWant = () => accessView() === 'academy';

// ───────── 계정 · 회원가입 · 로그인 ─────────
// 계정 서버가 연결되면 로그인해야 앱을 써요. 기록은 계정에 저장돼서 어느 기기에서 로그인해도 이어져요.
// 탭은 화면을 처음 그릴 때 정합니다(mode가 비어 있을 때). 로그인이 풀린 기기에 회원가입부터 보이면 새 계정을 만들어 기기 사본이 지워질 수 있습니다.
let mode = new URLSearchParams(location.search).get('auth') === 'login' ? 'in' : '', pending = '', unverified = false;
// 인증·재설정 메일의 링크가 만료됐으면 서버가 주소에 오류를 붙여 돌려보냅니다. 아무 말 없이 가입 화면만 보이지 않게 알려 줍니다.
let linkFail = acct.configured && !acct.signedIn() && [location.hash.slice(1), location.search].some(s => /(?:^|[?&])error(?:_code)?=/.test(s));
if (linkFail) try { history.replaceState(history.state, '', location.pathname + '#account'); } catch {}
// 가입 직후 바로 실전으로 이동해도 다음 이용자에게 인증 대기 이메일을 남기지 않습니다.
acct.onAuth(u => { if (u) { pending = mode = ''; unverified = linkFail = false; } });
const terms = '<a href="terms.html" target="_blank" rel="noopener">이용약관</a>과 <a href="privacy.html" target="_blank" rel="noopener">개인정보 처리방침</a>';

const eye = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path class="strike" d="M3 3l18 18"/></svg>';
const field = (name, label, auto, hint = '') => `<div class="access-field">
  <label for="access-${name}">${label}${hint ? ` <small>${hint}</small>` : ''}</label>
  <div class="access-pass"><input id="access-${name}" name="${name}" type="password" autocomplete="${auto}" minlength="8" required>
  <button type="button" aria-pressed="false" aria-label="${label} 표시" data-password="${name}">${eye}</button></div></div>`;
const arrow = '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>';

// 가입하기 전에 체험으로 돌아갈 때도 선택한 과목을 유지합니다. 답안이나 기록은 보내지 않습니다.
function accessGuide(academy) {
  const practice = new URLSearchParams(location.search).get('practice');
  const retry = accessView() === 'setup' && ['kor', 'math', 'hist', 'tam1', 'tam2', 'lang2'].includes(practice);
  const query = retry ? `?subject=${practice}` : '';
  return academy
    ? { href: 'classroom.html', quick: '교실용 체험', title: '교실용 30초 타이머', text: '가입 없이 QR로 한 반이 함께 연습' }
    : { href: `intro.html${query}#trial`, quick: '30초 체험', title: '30초 마킹 도전',
      text: `가입 없이 ${retry ? practiceLabel() + ' ' : ''}10문항 연습` };
}

function authForm() {
  const n = acct.legacyCount(), up = mode === 'up', subject = practiceLabel();
  const next = {
    setup: subject ? `2028 ${subject} 연습` : '시험 설정', drill: '마킹 연습', tools: '도구 모음', print: '인쇄용 OMR',
    ai: '실전쌤', room: '스터디방', challenge: '공부 인증', course: '과목 선택', plus: '플러스', records: '분석', notes: '오답노트',
  }[accessView()];
  const sub = next ? `${up ? '가입' : '로그인'} 후 ${next} 화면으로 이동합니다.` : up ? '시험 기록과 오답을 한곳에 모아 보세요.' : '시험 기록과 오답을 불러옵니다.';
  const pose = up ? 'cheer' : 'base';
  return `<header class="access-nav">
    <a href="intro.html" class="access-name"><img src="icons/logo.svg?v=154" width="34" height="34" alt=""><span class="ss-word">수능실전</span></a>
    <a class="access-demo"><span></span>${arrow}</a>
  </header>
  <section class="access-box">
    <div class="access-poster">
      <div><p class="access-caption">2028학년도 수능 실전 연습</p>
      <h2>마지막 한 칸까지<br><em>내 답을 그대로.</em></h2></div>
      <picture class="access-buddy">
        <source media="(max-width:759px)" srcset="img/mascot/${pose}-128.webp?v=154">
        <img src="img/mascot/${pose}-512.webp?v=154" width="512" height="512" alt="" fetchpriority="high">
      </picture>
      <a class="access-sample">
        <span><b></b><small></small></span>${arrow}
      </a>
    </div>
    <form class="form access-form" id="auth" novalidate>
      <div class="access-tabs" role="tablist" aria-label="회원가입 또는 로그인">
        <button id="tab-up" type="button" role="tab" aria-selected="${up}" tabindex="${up ? 0 : -1}" aria-controls="access-panel" data-mode="up">회원가입</button>
        <button id="tab-in" type="button" role="tab" aria-selected="${!up}" tabindex="${up ? -1 : 0}" aria-controls="access-panel" data-mode="in">로그인</button>
      </div>
      <div id="access-panel" role="tabpanel" aria-labelledby="tab-${mode}">
        <div class="access-intro">
          <div><h1>${up ? '수능실전 시작하기' : '수능실전 로그인'}</h1>
          <p data-student="${esc(sub)}" aria-live="polite"></p></div>
          <img src="img/mascot/${pose}-128.webp?v=154" width="64" height="64" alt="" loading="lazy">
        </div>
        ${n ? `<p class="auth-note">이 기기의 시험 기록 ${n}개가 ${up ? '가입' : '로그인'} 후 내 계정으로 옮겨집니다.</p>` : ''}
        ${acct.leftover() ? '<p class="auth-note">이 기기에 로그인했던 계정의 기록이 남아 있습니다. 같은 계정으로 로그인하면 그대로 이어지고, 다른 계정으로 로그인하면 이 기기에서 지워집니다.</p>' : ''}
        ${up ? `<fieldset class="kindpick"><legend>계정 종류</legend>
          <label><input type="radio" name="kind" value="student" ${acadWant() ? '' : 'checked'}> 학생</label>
          <label><input type="radio" name="kind" value="academy" ${acadWant() ? 'checked' : ''}> 학원 원장·강사</label></fieldset>
          <label class="access-field"><span>이름 <small>선택</small></span><input name="name" autocomplete="nickname" maxlength="20" placeholder="성적표에 쓸 이름"></label>` : ''}
        <label class="access-field"><span>이메일</span><input name="email" type="email" autocomplete="${up ? 'email' : 'username'}" inputmode="email" spellcheck="false" autocapitalize="none" placeholder="name@example.com" required></label>
        ${field('pw', '비밀번호', up ? 'new-password' : 'current-password', up ? '8자 이상' : '')}
        ${up ? `${field('pw2', '비밀번호 확인', 'new-password')}
        <label class="access-agree"><input type="checkbox" name="agree" required> <span>${terms}에 동의합니다.</span></label>` : ''}
        <p class="auth-err" id="autherr" role="alert" hidden></p>
        <button class="btn pri big" type="submit">${up ? '무료로 가입하기' : '로그인'} ${arrow}</button>
        ${up ? '' : '<button class="btn link" type="button" id="reset">비밀번호 찾기</button>'}
      </div>
    </form>
  </section>`;
}

const sent = email => `<section class="auth"><div class="card auth-card">
  <img src="img/mascot/happy-256.webp?v=154" width="96" height="96" alt="">
  <h1>인증 메일 확인</h1>
  <p>${unverified ? `아직 메일 인증을 하지 않은 계정입니다. <b>${esc(email)}</b> 주소로 받은 인증 메일의` : `<b>${esc(email)}</b> 주소로 인증 메일을 보냈습니다. 메일의`} 링크를 누르면 가입이 끝나고 바로 로그인됩니다.</p>
  <p class="muted small">메일이 안 보이면 스팸함도 확인해 주세요.</p>
  <div class="row"><button class="btn pri" id="resend">메일 다시 보내기</button><button class="btn" id="back">${unverified ? '로그인으로 돌아가기' : '다른 이메일로 가입'}</button></div>
</div></section>`;

const recovery = () => `<form class="card form auth-card" id="newpw">
  <h1>새 비밀번호 정하기</h1>
  <label>새 비밀번호 <input name="pw" type="password" autocomplete="new-password" minlength="8" required><small class="muted">8자 이상</small></label>
  <label>새 비밀번호 확인 <input name="pw2" type="password" autocomplete="new-password" minlength="8" required></label>
  <p class="auth-err" id="autherr" role="alert" hidden></p>
  <button class="btn pri" type="submit">비밀번호 바꾸기</button></form>`;

function signedIn(u) {
  const last = +store.get('lastSync', 0) || 0, name = u.user_metadata?.name || '';
  const academy = acct.kind() === 'academy';
  const kind = academy ? '학원 계정' : acct.kind() === 'student' ? '학생 계정' : '계정 종류 미설정';
  return `<section class="card auth-profile">
    <div class="auth-person"><img src="img/mascot/base-128.webp?v=154" alt="" width="64" height="64">
      <div><p>${kind}${academy ? '' : acct.isPro() ? ' · 수능실전 플러스 이용 중' : ' · 무료'}</p>
        <h2>${esc(name || u.email || '로그인 계정')}</h2>${name ? `<p class="muted">${esc(u.email || '')}</p>` : ''}</div>
      <button class="link" id="logout">로그아웃</button></div>
    ${academy ? '<p>반과 명단, 채점 기록은 학원별로 따로 저장됩니다.</p><div class="row"><button class="btn pri" data-go="academy">학원 관리로 가기</button></div>'
      : '<p>시험 기록과 오답은 계정에 저장됩니다.</p>'}
    <div class="row"><button class="btn" id="syncnow">지금 맞추기</button><button class="btn" id="chpw">비밀번호 바꾸기</button><button class="link" id="kindsw">${academy ? '학생 계정으로 바꾸기' : '학원 계정으로 바꾸기'}</button></div>
    <p class="muted small" id="synced">${last ? `마지막 동기화 · ${esc(new Date(last).toLocaleString('ko-KR'))}` : '아직 계정과 맞추지 않았습니다.'}</p></section>`;
}

const local = () => `<div class="card"><h3>이 기기에 저장 중</h3><p class="muted">계정 서버가 아직 연결되지 않아서 기록은 이 브라우저에만 저장됩니다. 다른 기기로 옮길 때는 분석 화면의 백업을 써 주세요.</p><button class="btn" data-go="records">백업하러 가기</button></div>`;

export function account() {
  const u = acct.currentUser();
  const loggedOut = acct.configured && !acct.signedIn();
  document.body.classList.toggle('guest', loggedOut);
  let body;
  if (!loggedOut) pending = '';
  if (loggedOut && !mode) mode = linkFail || acct.leftover() ? 'in' : 'up';
  if (!acct.configured) body = local();
  else if (acct.isRecovering()) body = recovery();
  else if (pending && loggedOut) body = sent(pending);
  else if (loggedOut) body = authForm();
  else if (u) body = signedIn(u);
  else body = '<div class="card"><p class="muted">계정을 확인하고 있습니다. 인터넷이 끊겨 있으면 이 기기에 있는 기록으로 계속 쓸 수 있습니다.</p></div>';
  const cur = themeOf();
  const theme = loggedOut ? '' : `<div class="card"><h3>화면 테마</h3><p class="muted">시스템을 고르면 휴대폰·컴퓨터 설정을 따릅니다. OMR 답안지는 어느 테마에서나 실제 종이처럼 밝게 보입니다.</p>
    <div class="seg" style="margin-bottom:0" role="radiogroup" aria-label="화면 테마">${THEMES.map(([k, n]) => `<button type="button" class="${k === cur ? 'on' : ''}" role="radio" aria-checked="${k === cur}" tabindex="${k === cur ? 0 : -1}" data-theme="${k}">${n}</button>`).join('')}</div></div>`;
  app.innerHTML = (loggedOut ? '' : head('계정·설정')) + body + theme + `<p class="foot"><a href="intro.html">수능실전 소개</a> · <a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
  const radios = $$('.seg [data-theme]');
  radios.forEach((b, i) => {
    b.onclick = () => {
      setTheme(b.dataset.theme);
      radios.forEach(x => { const on = x === b; x.classList.toggle('on', on); x.tabIndex = on ? 0 : -1; x.setAttribute('aria-checked', on); });
    };
    b.onkeydown = e => {
      const delta = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!delta) return;
      e.preventDefault();
      const to = radios[(i + delta + radios.length) % radios.length];
      to.click(); to.focus();
    };
  });
  bindAuth(); bindRecovery(); bindSent(); bindSigned();
}

// 누른 단추가 다시 그려지며 초점이 사라졌을 때만 돌려놓습니다. 제목으로 옮기면 화면낭독기가 바뀐 화면을 읽습니다.
function refocus(sel) {
  const el = $(sel), now = document.activeElement;
  if (!el || (now && now !== document.body)) return;
  if (el.tagName === 'H1') el.tabIndex = -1;
  el.focus({ preventScroll: true });
}

function err(msg, input) {
  const e = $('#autherr');
  if (!e) return;
  const old = $('#auth [aria-invalid=true], #newpw [aria-invalid=true]');
  if (old) { old.removeAttribute('aria-invalid'); old.removeAttribute('aria-describedby'); }
  const row = input?.closest('.access-field, .access-agree, #newpw label');
  if (row) {
    row.after(e);
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', e.id);
  } else $('#auth button[type=submit], #newpw button[type=submit]')?.before(e);
  e.textContent = msg; e.hidden = !msg;
  input?.focus();
}

// 계정 종류를 바꿔도 입력한 내용은 유지하고 체험과 이동 안내만 바꿉니다.
function syncGuide(f) {
  const kind = f.elements.kind?.value || f.dataset.kind;
  const academy = kind ? kind === 'academy' : acadWant();
  const guide = accessGuide(academy), prompt = $('[data-student]', f);
  $('.access-demo').href = $('.access-sample').href = guide.href;
  $('.access-demo span').textContent = guide.quick;
  $('.access-sample b').textContent = guide.title;
  $('.access-sample small').textContent = guide.text;
  prompt.textContent = academy ? '학원 계정으로 반과 채점 기록을 관리합니다.' : prompt.dataset.student;
}

function bindAuth() {
  const f = $('#auth'); if (!f) return;
  syncGuide(f);
  if (linkFail) err('메일의 링크를 확인하지 못했습니다. 시간이 지났거나 이미 누른 링크일 수 있습니다. 먼저 로그인해 보고, 되지 않으면 회원가입이나 비밀번호 찾기로 메일을 다시 받아 주세요.');
  f.onchange = e => { if (e.target.name === 'kind') syncGuide(f); };
  f.oninput = e => { if (e.target.getAttribute('aria-invalid') === 'true') err(''); };
  const tabs = $$('[data-mode]', f);
  for (const tab of tabs) {
    tab.onclick = () => {
      if (mode === tab.dataset.mode || $('button[type=submit]', f).disabled) return;
      const email = f.elements.email.value, kind = f.elements.kind?.value;
      mode = tab.dataset.mode;
      account();
      const next = $('#auth');
      next.elements.email.value = email;
      if (kind) { next.dataset.kind = kind; syncGuide(next); }
      if (next.elements.kind && f.dataset.kind) { next.elements.kind.value = f.dataset.kind; syncGuide(next); }
      $(`[data-mode="${mode}"]`, next).focus({ preventScroll: true });
    };
    tab.onkeydown = e => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      tabs[e.key === 'Home' ? 0 : e.key === 'End' ? 1 : Number(tab === tabs[0])].click();
    };
  }
  for (const button of $$('[data-password]', f)) button.onclick = () => {
    const input = f.elements[button.dataset.password];
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.setAttribute('aria-pressed', String(show));
  };
  f.onsubmit = async e => {
    e.preventDefault(); err(''); linkFail = false;
    const el = f.elements, email = el.email.value.trim(), pw = el.pw.value, btn = $('button[type=submit]', f);
    if (btn.disabled) return;
    if (!/^\S+@\S+\.\S+$/.test(email)) return err('이메일 주소를 확인해 주세요.', el.email);
    if (pw.length < 8) return err('비밀번호는 8자 이상으로 입력해 주세요.', el.pw);
    if (mode === 'up') {
      if (pw !== el.pw2.value) return err('비밀번호 확인이 다릅니다.', el.pw2);
      if (!el.agree.checked) return err('약관에 동의해야 가입할 수 있습니다.', el.agree);
    }
    btn.disabled = true;
    try {
      if (mode === 'up') { if (await acct.signUp(email, pw, el.name.value.trim(), el.kind?.value) && !acct.signedIn()) { pending = email; unverified = false; if (document.body.dataset.view === 'account') { account(); refocus('.auth h1'); } } }
      else await acct.signIn(email, pw);
    } catch (x) {
      // 가입만 하고 인증 메일을 놓친 사람은 여기서 메일을 다시 받을 수 있어야 합니다.
      if (/Email not confirmed/i.test(String(x?.message)) && document.body.dataset.view === 'account') { pending = email; unverified = true; account(); refocus('.auth h1'); }
      else err(authMsg(x));
    } finally { btn.disabled = false; }
  };
  const r = $('#reset');
  if (r) r.onclick = async () => {
    const email = f.elements.email.value.trim();
    if (!email) return err('비밀번호를 찾을 이메일을 먼저 적어 주세요.', f.elements.email);
    if (r.disabled) return;
    r.disabled = true; // 여러 번 눌러 메일이 겹쳐 가거나 요청 한도에 걸리지 않게
    try { await acct.resetPassword(email); toast('비밀번호 재설정 메일을 보냈습니다'); } catch (x) { err(authMsg(x)); } finally { r.disabled = false; }
  };
}

function bindRecovery() {
  const f = $('#newpw'); if (!f) return;
  f.oninput = e => { if (e.target.getAttribute('aria-invalid') === 'true') err(''); };
  f.onsubmit = async e => {
    e.preventDefault(); err('');
    const pw = f.elements.pw.value;
    if (pw.length < 8) return err('비밀번호는 8자 이상으로 입력해 주세요.', f.elements.pw);
    if (pw !== f.elements.pw2.value) return err('비밀번호 확인이 다릅니다.', f.elements.pw2);
    const btn = $('button[type=submit]', f); if (btn.disabled) return;
    btn.disabled = true;
    try { await acct.setPassword(pw); toast('비밀번호를 바꿨습니다'); location.hash = 'home'; } catch (x) { err(authMsg(x)); } finally { btn.disabled = false; }
  };
}

function bindSent() {
  const rs = $('#resend'); if (!rs) return;
  rs.onclick = async () => { rs.disabled = true; try { await acct.resendSignup(pending); toast('인증 메일을 다시 보냈습니다'); } catch (x) { toast(authMsg(x)); } finally { rs.disabled = false; } };
  $('#back').onclick = () => { pending = ''; unverified = false; account(); refocus('#auth h1'); };
}

// 카드 만들기·논술·요약·단어장·백지 복습 칸에 쓰다 만 글이 있는지
const hasDraft = () => Object.keys(localStorage).some(k => { if (!/^md\..+Draft$/.test(k)) return false; const v = store.get(k.slice(3), ''); return [v, v?.text, v?.answer, v?.question].some(x => typeof x === 'string' && x.trim()); });
function bindSigned() {
  const lo = $('#logout');
  if (lo) lo.onclick = async () => {
    if (lo.disabled) return;
    lo.disabled = true; // 두 번 눌러 확인 창이 겹치지 않게
    try {
      const ok = await runSync();
      const msg = ok ? '로그아웃하시겠습니까? 기록은 계정에 저장돼 있고, 이 기기에서는 지워집니다.' : `${syncProblem || '아직 계정에 올리지 못한 기록이 있을 수 있습니다(인터넷 연결 확인).'} 그래도 로그아웃하면 이 기기의 기록이 지워집니다.`;
      // 계정에 없고 이 기기에만 있는 것은 로그아웃하면 되살릴 수 없으니 먼저 알려요
      const only = [hasNext(S.run) ? '보던 시험' : ungraded(S.run).length ? '채점하지 않은 답안' : '', store.get('studyRun', null) || store.get('st.pomoRun', null) ? '저장하지 않은 공부 타이머' : '',
        hasDraft() ? '쓰던 글' : '', await paperCount() ? '넣어 둔 시험지 파일' : '', store.get('ai2.mental', [])?.length ? '시험 불안 상담 기록' : ''].filter(Boolean).join(', ');
      if (await ask(msg + (only ? ` 이 기기에만 있는 ${only}도 지워지며 되돌릴 수 없습니다.` : ''), '로그아웃')) { mode = 'in'; await acct.signOut(); }
    } finally { lo.disabled = false; }
  };
  const sn = $('#syncnow');
  if (sn) sn.onclick = async () => { sn.disabled = true; const ok = await runSync(); toast(ok ? '계정과 맞췄습니다' : syncProblem || '지금은 맞추지 못했습니다. 인터넷 연결을 확인해 주세요'); if (document.body.dataset.view === 'account') { account(); refocus('#syncnow'); } };
  const ks = $('#kindsw');
  if (ks) ks.onclick = async () => {
    const to = acct.kind() === 'academy' ? 'student' : 'academy';
    const msg = to === 'academy' ? '학원 계정으로 바꾸시겠습니까? 학원 관리 화면만 보입니다. 학생 기록은 그대로 남고, 다시 바꾸면 볼 수 있습니다.' : '학생 계정으로 바꾸시겠습니까? 학원 관리 화면은 닫힙니다. 학원 데이터는 그대로 남고, 다시 바꾸면 볼 수 있습니다.';
    if (!await ask(msg, '바꾸기')) return;
    ks.disabled = true;
    try { await acct.setKind(to); toast(to === 'academy' ? '학원 계정으로 바꿨습니다' : '학생 계정으로 바꿨습니다'); if (document.body.dataset.view === 'account') account(); } catch (x) { toast(authMsg(x)); ks.disabled = false; }
  };
  const cp = $('#chpw');
  if (cp) cp.onclick = async () => {
    const email = acct.currentUser()?.email;
    if (email && await ask(`${email}로 비밀번호 바꾸는 메일을 보내시겠습니까?`, '메일 보내기')) { try { await acct.resetPassword(email); toast('메일을 보냈습니다'); } catch (x) { toast(authMsg(x)); } }
  };
}

export function authMsg(err) {
  const m = String(err?.message || err);
  if (/Invalid login/i.test(m)) return '이메일이나 비밀번호가 맞지 않습니다';
  if (/already registered/i.test(m)) return '이미 가입된 이메일입니다. 로그인해 주세요';
  if (/Email not confirmed/i.test(m)) return '아직 메일 인증을 하지 않았습니다. 받은편지함을 확인해 주세요';
  if (/invalid format|email address .*invalid/i.test(m)) return '사용할 수 없는 이메일 주소입니다. 주소를 확인해 주세요';
  if (/should be different/i.test(m)) return '지금 쓰는 비밀번호와 같습니다. 다른 비밀번호를 입력해 주세요';
  if (/longer than 72/i.test(m)) return '비밀번호가 너무 깁니다. 영문·숫자 기준 72자까지 쓸 수 있습니다';
  if (/session missing|session_not_found/i.test(m)) return '비밀번호 재설정 시간이 지났습니다. 로그인 화면에서 메일을 다시 받아 주세요';
  if (/sending .*email/i.test(m)) return '메일을 보내지 못했습니다. 이메일 주소를 확인하고 잠시 뒤 다시 해 주세요';
  if (/Password should|weak/i.test(m)) return '비밀번호는 8자 이상으로, 너무 쉬운 것은 피해 주세요';
  if (/rate limit|too many|security purposes/i.test(m)) return '잠시 뒤 다시 해 주세요. 짧은 시간에 요청이 많았습니다';
  // 아이폰(Safari)은 연결 실패를 'Load failed', 'Importing a module script failed'로 알려 줍니다.
  if (/fetch|network|load failed|importing|dynamically imported/i.test(m) || globalThis.navigator?.onLine === false) return '인터넷 연결을 확인해 주세요';
  return '문제가 생겼습니다. 잠시 뒤 다시 해 주세요';
}
