import { onNavigate } from '../core/router.js';
import { toast } from '../core/ui.js';
import { $, $$, app, esc } from '../core/util.js';
import * as acct from '../lib/account.js';
import { accessKind, accessView, practiceLabel, practiceSubject, rememberAccessKind } from '../core/entry.js';
import { mascot3d } from '../widgets/mascot3d.js';
import { settings, bindSettings } from './account-settings.js';

const acadWant = () => accessKind() === 'academy';
const formKind = f => f.elements.kind?.value || f.dataset.kind || (acadWant() ? 'academy' : 'student');

// ───────── 계정 · 회원가입 · 로그인 ─────────
// 계정 서버가 연결되면 로그인해야 앱을 써요. 기록은 계정에 저장돼서 어느 기기에서 로그인해도 이어져요.
// 탭은 화면을 처음 그릴 때 정합니다(mode가 비어 있을 때). 로그인이 풀린 기기에 회원가입부터 보이면 새 계정을 만들어 기기 사본이 지워질 수 있습니다.
let mode = new URLSearchParams(location.search).get('auth') === 'login' ? 'in' : '', pending;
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
  pending = null; mode = ''; linkFail = false;
  const trip = socialTrip(); endTrip();
  if (trip && !acct.kind()) acct.setKind(trip.kind === 'academy' ? 'academy' : 'student').then(() => { if (trip.kind === 'academy') location.hash = 'academy'; }).catch(() => {});
});
// 인증을 기다리는 동안 비밀번호를 보관하거나 대신 로그인을 반복하지 않습니다.
// 같은 브라우저는 인증 이벤트로 이어지고 다른 기기에서 인증한 경우 이메일만 다시 채웁니다.
onNavigate(to => { if (to !== 'account') pending = null; });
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

// 로그인 전 안내는 고정 예시만 사용한다. 학생의 지난 기록이나 입력값은 읽지 않는다.
function accessMarks(label, fill = [], faint = false) {
  const cells = [1,2,3,4,5].map(n =>
    `<i class="${fill.includes(n) ? faint ? 'faint' : 'ink' : ''}">${n}</i>`).join('');
  return `<span class="access-mark" role="img" aria-label="${esc(label)}">${cells}</span>`;
}
function accessGuide(academy) {
  if (academy) return {
    href: 'academy.html', title: '학원용 안내', text: '가입 없이 예시 반 둘러보기',
    feature: '우리 반 채점하기', desc: '학원용 답안지를 찍어 표시가 애매한 문항을 확인하세요. 채점한 뒤에는 학생별 상담 자료를 인쇄할 수 있습니다.',
    sample: `<p class="access-caption">고2 A반 영어 <span>답안지 3장 예시</span></p>
      <dl class="access-check">
        <div><dt>8번</dt><dd>${accessMarks('1번에 옅은 표시',[1],true)}흐림</dd></div>
        <div><dt>15번</dt><dd>${accessMarks('표시 없음')}빈칸</dd></div>
        <div><dt>12번</dt><dd>${accessMarks('3번과 4번에 표시',[3,4])}중복</dd></div>
      </dl>`
  };
  const target = accessView() === 'setup' && practiceSubject();
  if (target?.clock) return {
    href: '2028.html', title: '2028 시간표', text: '과목별 문항 수와 시험 시간',
    feature: '방금 푼 시험 채점', desc: '정답표를 준비하세요. 이미 채점했다면 틀린 번호만 골라도 오답노트에 남길 수 있습니다.',
    sample: `<p class="access-caption">${esc(target.subject.name)} <span>${target.subject.q}문항</span></p>
      <dl class="access-check">
        <div><dt>시간</dt><dd>시험 시계에서 확인</dd></div>
        <div><dt>답안</dt><dd>직접 입력하거나 오답 선택</dd></div>
        <div><dt>복습</dt><dd>틀린 문제 다시 풀기</dd></div>
      </dl>`
  };
  if (target?.start && target.end) {
    const { subject, pdf, paper } = target;
    return {
      href: pdf ? 'paper-trial.html' : target.sys === 'y28' ? '2028.html' : 'omr.html',
      title: pdf ? '내 PDF로 3문제 풀기' : target.sys === 'y28' ? '2028 시간표' : 'OMR 답안지 인쇄',
      text: pdf ? '가입 없이 마킹과 채점 체험' : target.sys === 'y28' ? '과목별 시간표 확인' : '종이로 풀 때 쓸 답안지',
      feature: subject.name + ' 모의고사',
      desc: pdf ? '문제지 PDF를 열고 화면의 OMR에 답을 표시하세요. 시험이 끝나면 틀린 문제를 다시 풀 수 있습니다.'
        : paper ? '인쇄한 답안지와 필기구를 준비하세요. 시험이 끝나면 답을 입력해 채점할 수 있습니다.'
        : '안내 방송과 시계에 맞춰 풀고 채점하세요. 틀린 문제는 오답노트에서 다시 볼 수 있습니다.',
      sample: `<p class="access-caption">${subject.period}교시 <span>${target.sys === 'y28' ? '2028 예시' : '2027'} 시간표</span></p>
        <dl class="access-check">
          <div><dt>시작</dt><dd>${target.start}</dd></div>
          <div><dt>종료</dt><dd>${target.end}</dd></div>
          <div><dt>구성</dt><dd>${subject.q}문항 · ${subject.min}분</dd></div>
        </dl>`
    };
  }
  if (accessView() === 'workbook') return {
    href: 'paper-trial.html', title: '내 PDF로 3문제 풀기', text: '가입 없이 마킹하고 오답 다시 풀기',
    feature: '내 문제지로 연습하기', desc: '문제지 PDF를 올리고 문항과 정답을 확인하세요. 틀린 문제는 다시 풀거나 변형 문제로 연습할 수 있습니다.',
    sample: `<p class="access-caption">공통수학 <span>오답 복습 예시</span></p>
      <p class="access-problem">x² − 4x + 3 = 0의 두 근의 합은?</p>
      <p class="access-answer">내 답 <s>3</s><span>정답 <b>4</b></span></p>
      <p class="access-reason">두 근이 1과 3이므로 합은 4입니다.</p>`
  };
  return {
    href: '2028.html', title: '2028 시간표', text: '가입 없이 과목별 종료 시각 확인',
    feature: '실제 수험장처럼', desc: '안내 방송에 맞춰 모의고사를 풀어 보세요. 채점하면 틀린 문제가 오답노트에 남습니다.',
    sample: `<p class="access-caption">1교시 국어 <span>연습 예시 · 80분</span></p>
      <dl class="access-check">
        <div><dt>08:40</dt><dd>본령</dd></div>
        <div><dt>09:50</dt><dd>종료 10분 전 안내</dd></div>
        <div><dt>10:00</dt><dd>종료령</dd></div>
      </dl>`
  };
}
function destination() {
  return {
    setup: practiceLabel() || '시험 설정', tools: '도구 모음', print: '인쇄용 OMR',
    ai: '실전쌤', course: '과목 선택', plus: '플러스', records: '분석', notes: '오답노트', workbook: '내 문제집',
    omrscan: '시험지로 OMR 만들기', cards: '암기 카드', study: '공부',
    goals: '목표와 D-day', exams: '시험 일정', report: '종합 성적표',
  }[accessView()];
}

function authForm() {
  const n = acct.legacyCount(), up = mode === 'up', next = destination();
  const target = accessView() === 'setup' && practiceSubject();
  const sub = target?.clock ? `${up ? '가입' : '로그인'} 후 ${target.subject.name} 답안을 입력해 주세요.`
    : next ? `${up ? '가입' : '로그인'} 후 ${next} 화면이 열립니다.` : up ? '시험 기록과 오답을 계정에 저장합니다.' : '시험 기록과 오답을 불러옵니다.';
  const pose = up ? 'cheer' : 'base';
  return `<header class="access-nav">
    <a href="intro.html" class="access-name"><img src="icons/logo.svg?v=154" width="34" height="34" alt=""><span class="ss-word">수능실전</span></a>
    <a class="access-demo"><span></span>${arrow}</a>
  </header>
  <section class="access-box">
    <div class="access-poster">
      <div class="access-heading">
        <div><h2></h2>
          <span class="access-buddy"><img src="img/mascot/${pose}-128.webp?v=154" width="80" height="80" alt=""></span>
        </div>
        <p></p>
      </div>
      <div class="access-example"></div>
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

function sent({ email, kind }) {
  const next = kind === 'academy' ? '학원 관리' : destination();
  return `<section class="auth"><div class="card auth-card">
    <img src="img/mascot/happy-256.webp?v=154" width="80" height="80" alt="">
    <h1>인증 메일 확인</h1>
    <p><b>${esc(email)}</b><br>받은 메일에서 인증 링크를 눌러 주세요.</p>
    <p class="muted small" id="mail-status" role="status">메일이 안 보이면 스팸함도 확인해 주세요.</p>
    <div class="row">
      <button class="link" id="resend">메일 다시 받기</button>
      <button class="link" id="back">이메일 변경</button>
    </div>
    <p class="small">다른 기기에서 인증을 마쳤나요?<br>${next ? `로그인하면 ${esc(next)} 화면이 열립니다.` : '여기서 로그인해 주세요.'}</p>
    <button class="btn pri" id="verified-login">인증 후 로그인</button>
  </div></section>`;
}

const recovery = () => `<form class="card form auth-card" id="newpw">
  <h1>새 비밀번호 정하기</h1>
  <label>새 비밀번호 <input name="pw" type="password" autocomplete="new-password" minlength="8" required><small class="muted">8자 이상</small></label>
  <label>새 비밀번호 확인 <input name="pw2" type="password" autocomplete="new-password" minlength="8" required></label>
  <p class="auth-err" id="autherr" role="alert" hidden></p>
  <button class="btn pri" type="submit">비밀번호 바꾸기</button></form>`;

export function account() {
  const loggedOut = acct.configured && !acct.signedIn();
  document.body.classList.toggle('guest', loggedOut);
  if (!loggedOut) pending = null;
  if (loggedOut && !mode) mode = linkFail || acct.leftover() ? 'in' : 'up';
  const reset = acct.configured && acct.isRecovering();
  // 인증 폼 여부를 본문에서 찾는 CSS는 시험 시계가 바뀔 때도 큰 답안지를 다시 검사합니다.
  document.body.classList.toggle('auth-entry', loggedOut && !reset && !pending);
  const body = reset ? recovery() : !loggedOut ? '' : pending ? sent(pending) : authForm();
  app.innerHTML = (loggedOut ? body : settings(body)) + `<p class="foot"><a href="intro.html">수능실전 소개</a> · <a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
  if (!loggedOut) bindSettings({
    onLogout() { mode = 'in'; return acct.signOut(); },
    refresh(selector) { account(); if (selector) refocus(selector); },
    authMsg,
  });
  if (reset) bindRecovery();
  else if (loggedOut) pending ? bindSent() : bindAuth();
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
  const role = formKind(f), academy = role === 'academy';
  f.dataset.kind = role;
  rememberAccessKind(role);
  const guide = accessGuide(academy), prompt = $('[data-student]', f);
  $('.access-poster h2').textContent = guide.feature;
  $('.access-heading p').textContent = guide.desc;
  $('.access-example').innerHTML = guide.sample;
  $('.access-demo').href = $('.access-sample').href = guide.href;
  $('.access-demo span').textContent = $('.access-sample b').textContent = guide.title;
  $('.access-sample small').textContent = guide.text;
  const name = f.elements.namedItem('name');
  if (name) name.placeholder = academy ? '학부모 안내문에 쓸 이름' : '성적표에 쓸 이름';
  prompt.textContent = academy ? '학원 계정으로 반과 채점 기록을 관리합니다.' : prompt.dataset.student;
}

// 브라우저의 뒤로 가기 복원은 change 이벤트 없이 라디오 선택만 바꾸기도 한다.
window.addEventListener('pageshow', () => requestAnimationFrame(() => {
  const form = $('#auth');
  if (form && form.dataset.kind !== formKind(form)) syncGuide(form);
}));

function switchForm(next, kind, email, focus) {
  mode = next; pending = null;
  account();
  const form = $('#auth');
  if (!form) return;
  form.elements.email.value = email;
  if (form.elements.kind) form.elements.kind.value = kind;
  else form.dataset.kind = kind;
  syncGuide(form);
  $(focus, form)?.focus();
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
      switchForm(tab.dataset.mode, formKind(f), f.elements.email.value, '[aria-selected=true]');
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
      if (mode === 'up') {
        if (!await acct.signUp(email, pw, el.name.value.trim(), el.kind?.value)) return;
      } else return await acct.signIn(email, pw);
    } catch (x) {
      if (!/Email not confirmed/i.test(String(x?.message))) {
        if (f.isConnected) err(authMsg(x));
        return;
      }
    } finally { btn.disabled = false; }
    if (!f.isConnected || acct.signedIn()) return;
    pending = { email, kind: formKind(f) };
    account(); window.scrollTo(0, 0); refocus('.auth h1');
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
  const { email, kind } = pending;
  const rs = $('#resend'), status = $('#mail-status');
  rs.onclick = async () => {
    if (rs.disabled) return;
    rs.disabled = true;
    try { await acct.resendSignup(email); status.textContent = '인증 메일을 다시 보냈습니다. 가장 최근에 온 메일을 열어 주세요.'; }
    catch (x) { status.textContent = authMsg(x); }
    finally { rs.disabled = false; }
  };
  $('#verified-login').onclick = () => switchForm('in', kind, email, '[name=pw]');
  $('#back').onclick = () => switchForm(mode, kind, '', '[name=email]');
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
