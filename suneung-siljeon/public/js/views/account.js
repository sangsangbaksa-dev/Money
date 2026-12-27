import {gradeRecoveries} from '../exam/draft.js';
import {memoDrafts} from '../lib/note-memo-recovery.js';
import { runSync, store, syncProblem } from '../core/store.js';
import { S } from '../core/state.js';
import { onNavigate } from '../core/router.js';
import { ask, head, toast } from '../core/ui.js';
import { $, $$, app, esc } from '../core/util.js';
import * as acct from '../lib/account.js';
import { plusState } from '../services/ai.js';
import { paperCount } from '../lib/paper.js';
import { setTheme, themeOf, THEMES } from '../core/theme.js';
import { hasNext, ungraded } from '../exam/resume.js';
import { accessView, practiceLabel } from '../core/entry.js';
import { mascot3d } from '../widgets/mascot3d.js';
const acadWant = () => accessView() === 'academy';
const formKind = f => f.elements.kind?.value || f.dataset.kind || (acadWant() ? 'academy' : 'student');

// ───────── 계정 · 회원가입 · 로그인 ─────────
// 계정 서버가 연결되면 로그인해야 앱을 써요. 기록은 계정에 저장돼서 어느 기기에서 로그인해도 이어져요.
// 탭은 화면을 처음 그릴 때 정합니다(mode가 비어 있을 때). 로그인이 풀린 기기에 회원가입부터 보이면 새 계정을 만들어 기기 사본이 지워질 수 있습니다.
let mode = new URLSearchParams(location.search).get('auth') === 'login' ? 'in' : '', pending = '', unverified = false;
// 인증·재설정 메일의 링크가 만료됐으면 서버가 주소에 오류를 붙여 돌려보냅니다. 아무 말 없이 가입 화면만 보이지 않게 알려 줍니다.
let linkFail = acct.configured && !acct.signedIn() && [location.hash.slice(1), location.search].some(s => /(?:^|[?&])error(?:_code)?=/.test(s));
if (linkFail) try { history.replaceState(history.state, '', location.pathname + '#account'); } catch {}
// 가입 직후 바로 실전으로 이동해도 다음 이용자에게 인증 대기 이메일을 남기지 않습니다.
// 간편 로그인은 다른 사이트를 다녀오므로, 고른 계정 종류를 이 탭에만 잠깐 적어 둡니다.
const SOCIAL_KEY = 'ss-social';
const socialTrip = () => { try { return JSON.parse(sessionStorage.getItem(SOCIAL_KEY)); } catch { return null; } };
const endTrip = () => { try { sessionStorage.removeItem(SOCIAL_KEY); } catch {} };
const socialFail = linkFail && !!socialTrip(); if (linkFail) endTrip();
acct.onAuth(u => {
  if (!u) return;
  pending = mode = ''; unverified = linkFail = false; stopWaiting();
  const trip = socialTrip(); endTrip();
  if (trip && !acct.kind()) acct.setKind(trip.kind === 'academy' ? 'academy' : 'student').then(() => { if (trip.kind === 'academy') location.hash = 'academy'; }).catch(() => {});
});
// 인증 메일을 다른 기기에서 눌러도 이 화면이 스스로 로그인하도록 가끔 다시 확인합니다.
// 비밀번호는 이 화면이 떠 있는 동안 메모리에만 두고, 로그인하거나 화면을 떠나거나 10분이 지나면 지웁니다.
let waiting = null;
function stopWaiting() { if (waiting) clearInterval(waiting.timer); waiting = null; }
async function checkVerified() {
  const w = waiting;
  if (!w || w.busy || document.visibilityState !== 'visible') return;
  if (Date.now() > w.until || document.body.dataset.view !== 'account' || !pending || acct.signedIn()) return stopWaiting();
  w.busy = true;
  try { await acct.signIn(w.email, w.pw); } catch (x) { if (!/not confirmed|fetch|network|rate limit|too many/i.test(String(x?.message))) stopWaiting(); } finally { w.busy = false; }
}
function startWaiting(email, pw) {
  stopWaiting();
  waiting = { email, pw, until: Date.now() + 6e5, busy: false, timer: setInterval(checkVerified, 20000) };
}
document.addEventListener('visibilitychange', checkVerified);
const terms = '<a href="terms.html" target="_blank" rel="noopener">이용약관</a>과 <a href="privacy.html" target="_blank" rel="noopener">개인정보 처리방침</a>';

const eye = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path class="strike" d="M3 3l18 18"/></svg>';
const field = (name, label, auto, hint = '') => `<div class="access-field">
  <label for="access-${name}">${label}${hint ? ` <small>${hint}</small>` : ''}</label>
  <div class="access-pass"><input id="access-${name}" name="${name}" type="password" autocomplete="${auto}" minlength="8" required>
  <button type="button" aria-pressed="false" aria-label="${label} 표시" data-password="${name}">${eye}</button></div></div>`;
const LOGO = {
  google: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.5 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.8h3.5c2.1-1.9 3.3-4.8 3.3-8.1Z"/><path fill="#34A853" d="M12 23c3 0 5.400-1 7.200-2.600l-3.500-2.800c-1 .7-2.200 1.100-3.700 1.100-2.900 0-5.300-1.900-6.200-4.500H2.200V17A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.800 14.200a6.600 6.600 0 0 1 0-4.300V7H2.200a11 11 0 0 0 0 10l3.600-2.800Z"/><path fill="#EA4335" d="M12 5.400c1.600 0 3.100.6 4.200 1.600l3.100-3.100A11 11 0 0 0 2.200 7l3.600 2.900C6.700 7.300 9.100 5.400 12 5.400Z"/></svg>',
  kakao: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3.500C6.500 3.500 2 7 2 11.300c0 2.800 1.900 5.200 4.700 6.600l-1 3.500c-.1.400.300.700.600.500l4.200-2.800 1.500.1c5.500 0 10-3.500 10-7.900S17.500 3.500 12 3.500Z"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.700 22v-8.200h2.900l.5-3.400h-3.400V8.200c0-1 .5-1.900 2-1.900h1.500V3.400S15.800 3.200 14.500 3.200c-2.800 0-4.500 1.700-4.500 4.700v2.500H6.900v3.400H10V22h3.700Z"/></svg>',
};
const arrow = '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>';

function accessGuide(academy) {
  return academy ? { href: 'academy.html', title: '학원용 안내', text: '가입 없이 예시 반 둘러보기', feature: '반별 채점과 성적표' }
    : { href: '2028.html', title: '2028 시간표', text: '가입 없이 과목별 종료 시각 확인', feature: 'OMR 채점과 오답노트' };
}
function authForm() {
  const n = acct.legacyCount(), up = mode === 'up', subject = practiceLabel();
  const next = {
    setup: subject || '시험 설정', tools: '도구 모음', print: '인쇄용 OMR',
    ai: '실전쌤', course: '과목 선택', plus: '플러스', records: '분석', notes: '오답노트',
  }[accessView()];
  const sub = next ? `${up ? '가입' : '로그인'} 후 ${next} 화면이 열립니다.` : up ? '시험 기록과 오답을 계정에 저장합니다.' : '시험 기록과 오답을 불러옵니다.';
  const pose = up ? 'cheer' : 'base';
  return `<header class="access-nav">
    <a href="intro.html" class="access-name"><img src="icons/logo.svg?v=154" width="34" height="34" alt=""><span class="ss-word">수능실전</span></a>
    <a class="access-demo"><span></span>${arrow}</a>
  </header>
  <section class="access-box">
    <div class="access-poster">
      <h2></h2>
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
          <div><h1>${up ? '무료 회원가입' : '수능실전 로그인'}</h1>
          <p data-student="${esc(sub)}" aria-live="polite"></p></div>
          <span class="access-mini"><img src="img/mascot/${pose}-128.webp?v=154" width="64" height="64" alt="" loading="lazy"></span>
        </div>
        ${n ? `<p class="auth-note">이 기기의 시험 기록 ${n}개가 ${up ? '가입' : '로그인'} 후 내 계정으로 옮겨집니다.</p>` : ''}
        ${acct.leftover() ? '<p class="auth-note">이 기기에 로그인했던 계정의 기록이 남아 있습니다. 같은 계정으로 로그인하면 그대로 이어지고, 다른 계정으로 로그인하면 이 기기에서 지워집니다.</p>' : ''}
        ${up ? `<fieldset class="kindpick"><legend>계정 종류</legend>
          <label><input type="radio" name="kind" value="student" ${acadWant() ? '' : 'checked'}> 학생</label>
          <label><input type="radio" name="kind" value="academy" ${acadWant() ? 'checked' : ''}> 학원 원장·강사</label></fieldset>` : ''}
        <label class="access-field"><span>이메일</span><input name="email" type="email" autocomplete="${up ? 'email' : 'username'}" inputmode="email" spellcheck="false" autocapitalize="none" placeholder="name@example.com" required></label>
        ${field('pw', '비밀번호', up ? 'new-password' : 'current-password', up ? '8자 이상' : '')}
        ${up ? `${field('pw2', '비밀번호 확인', 'new-password')}
        <label class="access-field access-name-field"><span>이름 <small>선택</small></span><input name="name" autocomplete="nickname" maxlength="20" placeholder="성적표에 쓸 이름"></label>
        <label class="access-agree"><input type="checkbox" name="agree" required> <span>만 14세 이상이며, ${terms}에 동의합니다.</span></label>` : ''}
        <p class="auth-err" id="autherr" role="alert" hidden></p>
        <button class="btn pri big" type="submit">${up ? '무료로 가입하기' : '로그인'} ${arrow}</button>
        ${up ? '' : '<button class="btn link" type="button" id="reset">비밀번호 찾기</button>'}
        <section class="access-social" aria-labelledby="social-title" hidden>
          <h2 id="social-title">간편 로그인</h2>
          <div></div>
          <p>${up ? '위의 약관에 동의한 뒤 누르면 가입과 로그인이 함께 됩니다.' : `처음 누르면 가입까지 되며, 만 14세 이상이고 ${terms}에 동의한 것으로 봅니다.`}</p>
        </section>
      </div>
    </form>
  </section>`;
}

const sent = email => `<section class="auth"><div class="card auth-card">
  <img src="img/mascot/happy-256.webp?v=154" width="96" height="96" alt="">
  <h1>인증 메일 확인</h1>
  <p>${unverified ? `아직 메일 인증을 하지 않은 계정입니다. <b>${esc(email)}</b> 주소로 받은 인증 메일의` : `<b>${esc(email)}</b> 주소로 인증 메일을 보냈습니다. 메일의`} 링크를 누르면 가입이 끝나고, 이 화면도 로그인된 첫 화면으로 바뀝니다.</p>
  <p class="muted small">메일이 안 보이면 스팸함도 확인해 주세요.</p>
  <div class="row"><button class="btn pri" id="resend">메일 다시 보내기</button><button class="btn" id="back">${unverified ? '로그인으로 돌아가기' : '다른 이메일로 가입'}</button></div>
</div></section>`;

const recovery = () => `<form class="card form auth-card" id="newpw">
  <h1>새 비밀번호 정하기</h1>
  <label>새 비밀번호 <input name="pw" type="password" autocomplete="new-password" minlength="8" required><small class="muted">8자 이상</small></label>
  <label>새 비밀번호 확인 <input name="pw2" type="password" autocomplete="new-password" minlength="8" required></label>
  <p class="auth-err" id="autherr" role="alert" hidden></p>
  <button class="btn pri" type="submit">비밀번호 바꾸기</button></form>`;

const accessLink = '<a class="link" id="account-access" href="#plus" data-go="plus">이용 범위</a>';
let expiryTimer;
onNavigate(() => clearTimeout(expiryTimer));
document.addEventListener('visibilitychange', updateAccess);
window.addEventListener('storage', e => { if (e.key === 'md.proCache') updateAccess(); });

// 이전 캐시는 구독 기한을 알 수 없습니다. 관리 링크는 남기고 이용 중이라고 단정하지 않습니다.
// 이용 기간이 끝나도 열린 대화상자와 키보드 초점을 유지합니다.
function updateAccess() {
  clearTimeout(expiryTimer);
  const link = $('#account-access');
  if (!link) return;
  const state = plusState(), end = Date.parse(acct.proUntil());
  const active = state === 'pro' && Number.isFinite(end) && end > Date.now();
  const badge = $('#account-pro');
  if (badge) badge.textContent = active ? ' · 플러스 이용 중' : '';
  if (state === 'open') link.textContent = '무료 이용 범위';
  else if (state === 'free') link.textContent = '무료·플러스 비교';
  else if (state === 'pro' && acct.portalUrl()) link.textContent = active ? '이용 범위·구독 관리' : '플러스·구독 관리';
  else link.textContent = '플러스 이용 범위';
  if (active) expiryTimer = setTimeout(updateAccess, Math.min(2 ** 31 - 1, Math.max(1, end - Date.now())));
}

function signedIn(u) {
  const last = +store.get('lastSync', 0) || 0, name = acct.userName();
  const academy = acct.kind() === 'academy';
  const kind = academy ? '학원 계정' : acct.kind() === 'student' ? '학생 계정' : '계정 종류 미설정';
  return `<section class="card auth-profile">
    <div class="auth-person"><img src="img/mascot/base-128.webp?v=154" alt="" width="64" height="64">
      <div><p>${kind}${academy ? '' : '<span id="account-pro"></span>'}</p>
        <h2>${esc(name || u.email || '로그인 계정')}</h2>${name ? `<p class="muted">${esc(u.email || '')}</p>` : ''}</div>
      <button class="link" id="logout">로그아웃</button></div>
    ${academy ? '<p>반과 명단, 채점 기록은 학원별로 따로 저장됩니다.</p><div class="row"><button class="btn pri" data-go="academy">학원 관리로 가기</button></div>'
      : '<p>시험 기록과 오답은 계정에 저장됩니다.</p>' + accessLink}
    <div class="row"><button class="btn" id="syncnow">지금 맞추기</button><button class="btn" id="chpw">비밀번호 바꾸기</button><button class="link" id="kindsw">${academy ? '학생 계정으로 바꾸기' : '학원 계정으로 바꾸기'}</button></div>
    <p class="muted small" id="synced">${last ? `마지막 동기화 · ${esc(new Date(last).toLocaleString('ko-KR'))}` : '아직 계정과 맞추지 않았습니다.'}</p></section>`;
}

const local = () => `<div class="card auth-profile"><h3>이 기기에 저장 중</h3><p class="muted">계정 서버가 아직 연결되지 않아서 기록은 이 브라우저에만 저장됩니다. 다른 기기로 옮길 때는 분석 화면의 백업을 써 주세요.</p><div class="row"><button class="btn" data-go="records">백업하러 가기</button>${accessLink}</div></div>`;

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
  bindAuth(); bindRecovery(); bindSent(); bindSigned(); updateAccess();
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
  const academy = formKind(f) === 'academy';
  const guide = accessGuide(academy), prompt = $('[data-student]', f);
  $('.access-poster h2').textContent = guide.feature;
  $('.access-demo').href = $('.access-sample').href = guide.href;
  $('.access-demo span').textContent = $('.access-sample b').textContent = guide.title;
  $('.access-sample small').textContent = guide.text;
  prompt.textContent = academy ? '학원 계정으로 반과 채점 기록을 관리합니다.' : prompt.dataset.student;
}

function bindAuth() {
  const f = $('#auth'); if (!f) return;
  syncGuide(f);
  bindSocial(f);
  // 비밀번호를 적는 동안 펭귄이 눈을 가립니다. 글자를 보이게 하면 살짝 내다봅니다.
  const buddy = mascot3d($$('.access-buddy,.access-mini').find(x => x.offsetWidth), { pose: 'wave' });
  const eyes = () => { const a = document.activeElement; buddy.act(/^pw2?$/.test(a?.name || '') ? (a.type === 'text' ? 'peek' : 'hide') : ''); };
  f.addEventListener('focusin', eyes); f.addEventListener('focusout', () => setTimeout(eyes));
  if (linkFail) err(socialFail ? '간편 로그인을 마치지 못했습니다. 다시 누르거나 이메일로 로그인해 주세요.' : '메일의 링크를 확인하지 못했습니다. 시간이 지났거나 이미 누른 링크일 수 있습니다. 먼저 로그인해 보고, 되지 않으면 회원가입이나 비밀번호 찾기로 메일을 다시 받아 주세요.');
  f.onchange = e => { if (e.target.name === 'kind') syncGuide(f); };
  f.oninput = e => { if (e.target.getAttribute('aria-invalid') === 'true') err(''); };
  const tabs = $$('[data-mode]', f);
  for (const tab of tabs) {
    tab.onclick = () => {
      if (mode === tab.dataset.mode || $('button[type=submit]', f).disabled) return;
      const email = f.elements.email.value, kind = formKind(f);
      mode = tab.dataset.mode;
      account();
      const next = $('#auth');
      next.elements.email.value = email;
      if (next.elements.kind) next.elements.kind.value = kind;
      else next.dataset.kind = kind;
      syncGuide(next);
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
    if (show) buddy.act('peek');
  };
  f.onsubmit = async e => {
    e.preventDefault(); err(''); linkFail = false;
    const el = f.elements, email = el.email.value.trim(), pw = el.pw.value, btn = $('button[type=submit]', f);
    if (btn.disabled) return;
    if (!/^\S+@\S+\.\S+$/.test(email)) return err('이메일 주소를 확인해 주세요.', el.email);
    if (pw.length < 8) return err('비밀번호는 8자 이상으로 입력해 주세요.', el.pw);
    if (mode === 'up') {
      if (pw !== el.pw2.value) return err('비밀번호 확인이 다릅니다.', el.pw2);
      if (!el.agree.checked) return err('만 14세 이상이고 약관에 동의해야 가입할 수 있습니다.', el.agree);
    }
    btn.disabled = true;
    try {
      if (mode === 'up') { if (await acct.signUp(email, pw, el.name.value.trim(), el.kind?.value) && !acct.signedIn()) { pending = email; unverified = false; startWaiting(email, pw); if (document.body.dataset.view === 'account') { account(); refocus('.auth h1'); } } }
      else await acct.signIn(email, pw);
    } catch (x) {
      // 가입만 하고 인증 메일을 놓친 사람은 여기서 메일을 다시 받을 수 있어야 합니다.
      if (/Email not confirmed/i.test(String(x?.message)) && document.body.dataset.view === 'account') { pending = email; unverified = true; startWaiting(email, pw); account(); refocus('.auth h1'); }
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

async function bindSocial(f) {
  const on = await acct.socialOn(), providers = Object.keys(acct.SOCIAL).filter(k => on[k]);
  if (!f.isConnected || !providers.length) return;
  const section = $('.access-social', f);
  $('div', section).innerHTML = providers.map(k => `<button type="button" data-social="${k}">${LOGO[k]}${acct.SOCIAL[k]}</button>`).join('');
  section.hidden = false;
  const buttons = $$('[data-social]', section);
  for (const b of buttons) b.onclick = async () => {
    const agree = f.elements.agree;
    if (agree && !agree.checked) return err('만 14세 이상이고 약관에 동의해야 가입할 수 있습니다.', agree);
    buttons.forEach(x => { x.disabled = true; });
    try {
      sessionStorage.setItem(SOCIAL_KEY, JSON.stringify({ kind: formKind(f) }));
      await acct.signInSocial(b.dataset.social);
    } catch (x) { endTrip(); err(authMsg(x)); buttons.forEach(x => { x.disabled = false; }); }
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
  $('#back').onclick = () => { stopWaiting(); pending = ''; unverified = false; account(); refocus('#auth h1'); };
}

// 카드 만들기·논술·요약·단어장·백지 복습·하루 돌아보기·한 줄 회고 칸에 쓰다 만 글이 있는지. 과목·날짜 같은 값은 세지 않아요
const DRAFT_TEXT = ['text', 'answer', 'question', 'miss', 'learn', 'stuck', 'next', 'p', 'r'];
const written = v => typeof v === 'string' ? !!v.trim() : !!v && typeof v === 'object' && Object.entries(v).some(([k, x]) => x && typeof x === 'object' ? written(x) : DRAFT_TEXT.includes(k) && written(x));
const hasDraft = () => Object.keys(localStorage).some(k => /^md\..+Draft$/.test(k) && written(store.get(k.slice(3), '')));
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
        hasDraft()||memoDrafts().length ? '쓰던 글' : '', gradeRecoveries().length ? '임시 채점 복구 글' : '', await paperCount() ? '넣어 둔 시험지 파일' : '', store.get('ai2.mental', [])?.length ? '시험 불안 상담 기록' : ''].filter(Boolean).join(', ');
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
