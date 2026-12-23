import { runSync, store } from '../core/store.js';
import { S } from '../core/state.js';
import { ask, head, toast } from '../core/ui.js';
import { $, $$, app, esc } from '../core/util.js';
import * as acct from '../lib/account.js';
import { paperCount } from '../lib/paper.js';
import { setTheme, themeOf, THEMES } from '../core/theme.js';
import { hasNext, ungraded } from '../exam/resume.js';
// 학원용 소개·예시 반에서 왔으면(#academy) 가입 종류를 '학원'으로 미리 골라 둬요
const acadWant = () => /^#(academy|acdemo)\b/.test(location.hash || '');

// ───────── 계정 · 회원가입 · 로그인 ─────────
// 계정 서버가 연결되면 로그인해야 앱을 써요. 기록은 계정에 저장돼서 어느 기기에서 로그인해도 이어져요.
let mode = 'up', pending = '';
const terms = '<a href="terms.html" target="_blank" rel="noopener">이용약관</a>과 <a href="privacy.html" target="_blank" rel="noopener">개인정보 처리방침</a>';

function authForm() {
  const n = acct.legacyCount(), up = mode === 'up';
  return `<section class="auth">
    <div class="auth-side">
      <img src="img/mascot/cheer-256.webp" width="120" height="120" alt="">
      <h2>${up ? '마킹데이 시작하기' : '다시 만나서 반갑습니다'}</h2>
      <p class="muted">${up ? '가입은 무료입니다. 시험 기록과 오답노트가 계정에 저장돼서 휴대폰과 컴퓨터 어디서든 이어서 볼 수 있습니다.' : '로그인하면 계정에 저장된 기록을 바로 불러옵니다.'}</p>
      ${n ? `<p class="auth-note">이 기기에 있던 시험 기록 ${n}개는 ${up ? '가입' : '로그인'}하면 내 계정으로 옮겨집니다.</p>` : ''}
    </div>
    <form class="card form auth-card" id="auth" novalidate>
      <div class="seg" role="tablist" aria-label="로그인 또는 회원가입">
        <button type="button" role="tab" aria-selected="${up}" class="${up ? 'on' : ''}" data-mode="up">회원가입</button>
        <button type="button" role="tab" aria-selected="${!up}" class="${up ? '' : 'on'}" data-mode="in">로그인</button>
      </div>
      ${up ? `<fieldset class="kindpick"><legend>어떤 계정으로 가입하시겠습니까?</legend>
        <label class="chk"><input type="radio" name="kind" value="student" ${acadWant() ? '' : 'checked'}> <span>학생</span></label>
        <label class="chk"><input type="radio" name="kind" value="academy" ${acadWant() ? 'checked' : ''}> <span>학원 (원장·강사)</span></label></fieldset>` : ''}
      ${up ? '<label>이름 (선택) <input name="name" autocomplete="nickname" maxlength="20" placeholder="성적표에 쓸 이름"></label>' : ''}
      <label>이메일 <input name="email" type="email" autocomplete="email" inputmode="email" required></label>
      <label>비밀번호 <input name="pw" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" minlength="8" required>${up ? '<small class="muted">8자 이상</small>' : ''}</label>
      ${up ? `<label>비밀번호 확인 <input name="pw2" type="password" autocomplete="new-password" minlength="8" required></label>
      <label class="chk"><input type="checkbox" name="agree" required> <span>${terms}에 동의합니다</span></label>` : ''}
      <p class="auth-err" id="autherr" role="alert" hidden></p>
      <button class="btn pri big" type="submit">${up ? '무료로 가입하기' : '로그인'}</button>
      ${up ? '' : '<button class="btn link" type="button" id="reset">비밀번호를 잊었습니다</button>'}
    </form>
  </section>`;
}

const sent = email => `<section class="auth"><div class="card auth-card">
  <img src="img/mascot/base-256.webp" width="96" height="96" alt="">
  <h2>메일함을 확인해 주세요</h2>
  <p><b>${esc(email)}</b>(으)로 인증 메일을 보냈습니다. 메일의 링크를 누르면 가입이 끝나고 바로 로그인됩니다.</p>
  <p class="muted small">메일이 안 보이면 스팸함도 확인해 주세요.</p>
  <div class="row"><button class="btn" id="resend">메일 다시 보내기</button><button class="btn" id="back">다른 이메일로 가입</button></div>
</div></section>`;

const recovery = () => `<form class="card form auth-card" id="newpw">
  <h3>새 비밀번호 정하기</h3>
  <label>새 비밀번호 <input name="pw" type="password" autocomplete="new-password" minlength="8" required><small class="muted">8자 이상</small></label>
  <label>새 비밀번호 확인 <input name="pw2" type="password" autocomplete="new-password" minlength="8" required></label>
  <p class="auth-err" id="autherr" role="alert" hidden></p>
  <button class="btn pri" type="submit">비밀번호 바꾸기</button></form>`;

function signedIn(u) {
  const last = +store.get('lastSync', 0) || 0, name = u.user_metadata?.name || '';
  return `<div class="card"><p class="muted">로그인 계정</p><h3>${esc(name || u.email || '')}</h3>${name ? `<p class="muted">${esc(u.email || '')}</p>` : ''}
    ${acct.kind() === 'academy' ? '<p>학원 계정 · 반·명단·채점 기록은 학원별로 따로 저장됩니다</p><div class="row"><button class="btn pri" data-go="academy">학원 관리로 가기</button></div>'
      : `<p>${acct.isPro() ? '마킹데이 플러스 이용 중' : '무료 계정'} · 기록은 계정에 저장됩니다</p>`}
    <p class="muted small">계정 종류: ${acct.kind() === 'academy' ? '학원' : acct.kind() === 'student' ? '학생' : '정하지 않음'} <button class="link" id="kindsw">${acct.kind() === 'academy' ? '학생 계정으로 바꾸기' : '학원 계정으로 바꾸기'}</button></p>
    <div class="row"><button class="btn" id="syncnow">지금 맞추기</button><button class="btn" id="chpw">비밀번호 바꾸기</button><button class="btn" id="logout">로그아웃</button></div>
    <p class="muted small" id="synced">${last ? `마지막으로 맞춘 때 ${esc(new Date(last).toLocaleString('ko-KR'))}` : '아직 맞추지 않았습니다'}</p></div>`;
}

const local = () => `<div class="card"><h3>이 기기에 저장 중</h3><p class="muted">계정 서버가 아직 연결되지 않아서 기록은 이 브라우저에만 저장됩니다. 다른 기기로 옮길 때는 분석 화면의 백업을 써 주세요.</p><button class="btn" data-go="records">백업하러 가기</button></div>`;

export function account() {
  const u = acct.currentUser();
  const loggedOut = acct.configured && !acct.signedIn();
  document.body.classList.toggle('guest', loggedOut);
  let body;
  if (!acct.configured) body = local();
  else if (acct.isRecovering()) body = recovery();
  else if (pending && loggedOut) body = sent(pending);
  else if (loggedOut) body = authForm();
  else if (u) body = signedIn(u);
  else body = '<div class="card"><p class="muted">계정을 확인하고 있습니다. 인터넷이 끊겨 있으면 이 기기에 있는 기록으로 계속 쓸 수 있습니다.</p></div>';
  const cur = themeOf();
  const theme = loggedOut ? '' : `<div class="card"><h3>화면 테마</h3><p class="muted">시스템을 고르면 휴대폰·컴퓨터 설정을 따릅니다. OMR 답안지는 어느 테마에서나 실제 종이처럼 밝게 보입니다.</p>
    <div class="seg" style="margin-bottom:0" role="radiogroup" aria-label="화면 테마">${THEMES.map(([k, n]) => `<button type="button" class="${k === cur ? 'on' : ''}" role="radio" aria-checked="${k === cur}" data-theme="${k}">${n}</button>`).join('')}</div></div>`;
  app.innerHTML = (loggedOut ? '' : head('계정·설정')) + body + theme + `<p class="foot"><a href="intro.html">마킹데이 소개</a> · <a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
  $$('.seg [data-theme]').forEach(b => b.onclick = () => { setTheme(b.dataset.theme); $$('.seg [data-theme]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }); });
  bindAuth(); bindRecovery(); bindSent(); bindSigned();
}

const err = msg => { const e = $('#autherr'); if (e) { e.textContent = msg; e.hidden = !msg; } };

function bindAuth() {
  const f = $('#auth'); if (!f) return;
  $$('[data-mode]', f).forEach(b => b.onclick = () => { mode = b.dataset.mode; const email = f.elements.email.value; account(); if (email) $('#auth').elements.email.value = email; });
  f.onsubmit = async e => {
    e.preventDefault(); err('');
    const el = f.elements, email = el.email.value.trim(), pw = el.pw.value, btn = $('button[type=submit]', f);
    if (!/^\S+@\S+\.\S+$/.test(email)) return err('이메일 주소를 확인해 주세요'), el.email.focus();
    if (pw.length < 8) return err('비밀번호는 8자 이상으로 해 주세요'), el.pw.focus();
    if (mode === 'up') {
      if (pw !== el.pw2.value) return err('비밀번호 확인이 다릅니다'), el.pw2.focus();
      if (!el.agree.checked) return err('약관에 동의해야 가입할 수 있습니다');
    }
    btn.disabled = true;
    try {
      if (mode === 'up') { if (await acct.signUp(email, pw, el.name.value.trim(), el.kind?.value)) { pending = email; if (document.body.dataset.view === 'account') account(); } }
      else await acct.signIn(email, pw);
    } catch (x) { err(authMsg(x)); } finally { btn.disabled = false; }
  };
  const r = $('#reset');
  if (r) r.onclick = async () => {
    const email = f.elements.email.value.trim();
    if (!email) return err('비밀번호를 찾을 이메일을 먼저 적어 주세요'), f.elements.email.focus();
    if (r.disabled) return;
    r.disabled = true; // 여러 번 눌러 메일이 겹쳐 가거나 요청 한도에 걸리지 않게
    try { await acct.resetPassword(email); toast('비밀번호 재설정 메일을 보냈습니다'); } catch (x) { err(authMsg(x)); } finally { r.disabled = false; }
  };
}

function bindRecovery() {
  const f = $('#newpw'); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault(); err('');
    const pw = f.elements.pw.value;
    if (pw.length < 8) return err('비밀번호는 8자 이상으로 해 주세요');
    if (pw !== f.elements.pw2.value) return err('비밀번호 확인이 다릅니다');
    const btn = $('button[type=submit]', f); if (btn.disabled) return;
    btn.disabled = true;
    try { await acct.setPassword(pw); toast('비밀번호를 바꿨습니다'); location.hash = 'home'; } catch (x) { err(authMsg(x)); } finally { btn.disabled = false; }
  };
}

function bindSent() {
  const rs = $('#resend'); if (!rs) return;
  rs.onclick = async () => { rs.disabled = true; try { await acct.resendSignup(pending); toast('인증 메일을 다시 보냈습니다'); } catch (x) { toast(authMsg(x)); } finally { rs.disabled = false; } };
  $('#back').onclick = () => { pending = ''; account(); };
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
      const msg = ok ? '로그아웃하시겠습니까? 기록은 계정에 저장돼 있고, 이 기기에서는 지워집니다.' : '아직 계정에 올리지 못한 기록이 있을 수 있습니다(인터넷 연결 확인). 그래도 로그아웃하면 이 기기의 기록이 지워집니다.';
      // 계정에 없고 이 기기에만 있는 것은 로그아웃하면 되살릴 수 없으니 먼저 알려요
      const only = [hasNext(S.run) ? '보던 시험' : ungraded(S.run).length ? '채점하지 않은 답안' : '', store.get('studyRun', null) || store.get('st.pomoRun', null) ? '저장하지 않은 공부 타이머' : '',
        hasDraft() ? '쓰던 글' : '', await paperCount() ? '넣어 둔 시험지 파일' : '', store.get('ai2.mental', [])?.length ? '시험 불안 상담 기록' : ''].filter(Boolean).join(', ');
      if (await ask(msg + (only ? ` 이 기기에만 있는 ${only}도 지워지며 되돌릴 수 없습니다.` : ''), '로그아웃')) { mode = 'in'; await acct.signOut(); }
    } finally { lo.disabled = false; }
  };
  const sn = $('#syncnow');
  if (sn) sn.onclick = async () => { sn.disabled = true; const ok = await runSync(); toast(ok ? '계정과 맞췄습니다' : '지금은 맞추지 못했습니다. 인터넷 연결을 확인해 주세요'); if (document.body.dataset.view === 'account') account(); };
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
  if (/Password should|weak/i.test(m)) return '비밀번호는 8자 이상으로, 너무 쉬운 것은 피해 주세요';
  if (/rate limit|too many|security purposes/i.test(m)) return '잠시 뒤 다시 해 주세요. 짧은 시간에 요청이 많았습니다';
  if (/fetch|network/i.test(m)) return '인터넷 연결을 확인해 주세요';
  return '문제가 생겼습니다. 잠시 뒤 다시 해 주세요';
}
