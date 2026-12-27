import { store } from '../core/store.js';
import { $, app } from '../core/util.js';
import { icon } from '../core/ui.js';
import { SUBJECTS28 } from '../domain/data.js';
import { required, signedIn } from '../lib/account.js';
import { aiCap, plusState } from '../services/ai.js';

// ── 소개(랜딩) ──
export function welcome() {
  store.set('seenWelcome', true);
  const member = !required || signedIn();
  app.innerHTML = `
  <header class="access-nav">
    <a href="${member ? './#home' : 'intro.html'}" class="access-name"><img src="icons/logo.svg?v=154" width="34" height="34" alt=""><span class="ss-word">수능실전</span></a>
    ${member ? '<button type="button" class="btn" data-go="home">학습 홈</button>' : '<a class="btn" id="install-login" href="./?auth=login#home">로그인</a>'}
  </header>
  <section class="install-hero" aria-labelledby="install-title">
    <div>
      <h1 id="install-title">2028 수능 모의고사</h1>
      <p>준비한 문제지를 방송에 맞춰 풀고 종이 또는 화면 OMR에 답을 표시합니다.</p>
      <label for="install-subject">연습 과목 <span id="install-spec" aria-live="polite"></span></label>
      <select id="install-subject">
        <option value="">시험 설정에서 선택</option>
        ${Object.entries(SUBJECTS28).map(([k, s]) => `<option value="${k}">${s.period}교시 ${s.name}</option>`).join('')}
        <option value="day">1~4교시 연속</option>
        <option value="day5">1~5교시 연속</option>
        <option value="fourth">4교시 연속</option>
      </select>
      <a id="install-setup" href="./#setup" data-go="setup" class="btn pri big">${member ? '시험 설정' : '무료 가입 후 연습'} ${icon('arrow')}</a>
    </div>
    <img src="img/exam-morning.webp" width="1536" height="1024" alt="고사실 시계와 시험 책상" fetchpriority="high">
  </section>
  <h2 class="install-heading">${member ? '시험 준비' : '가입 없이 이용하기'}</h2>
  <nav class="install-more" aria-label="가입 없이 이용하기">
    <a href="sound.html">${icon('sound')}수능 타종 소리</a>
    <a href="omr.html">${icon('print')}OMR 답안지 인쇄</a>
    <a href="2028.html">${icon('study')}2028 시간표</a>
    <a href="academy.html">${icon('grid')}학원용 안내</a>
  </nav>
  <h2 class="install-heading">${member ? '학습 기록' : '무료 가입 후 이용하기'}</h2>
  <nav class="install-tools" aria-label="학습 도구">
    <button data-go="records">${icon('stats')}성적 분석</button>
    <button data-go="notes">${icon('notes')}오답노트</button>
    <button data-go="tools">${icon('grid')}학습 도구</button>
  </nav>
  <p class="install-fee">${plusState() === 'open' ? '지금은 무료이며 결제 정보를 받지 않습니다.' : '모의고사 응시와 채점은 무료입니다.'} 실전쌤은 하루 ${aiCap()}회까지 이용할 수 있습니다.</p>
  <p class="foot lp-foot">수능실전은 연습용 앱입니다. 실제 시험 기관과 관련이 없습니다. <a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
  const pick = $('#install-subject'), setup = $('#install-setup'), login = $('#install-login');
  const syncSubject = () => {
    const key = pick.value, subject = SUBJECTS28[key];
    $('#install-spec').textContent = subject ? `${subject.q}문항 · ${subject.min}분` : '';
    // 공개 시간표와 같은 과목 주소를 사용합니다. 선택하지 않으면 이전 설정을 유지합니다.
    if (key) delete setup.dataset.go;
    else setup.dataset.go = 'setup';
    setup.href = key ? `./?practice=${key}#setup` : './#setup';
    if (login) login.href = key ? `./?auth=login&practice=${key}#setup` : './?auth=login#home';
  };
  pick.onchange = syncSubject;
  syncSubject();
  // 뒤로 가면 브라우저가 선택만 뒤늦게 복구할 수 있습니다. 링크와 과목 정보를 다시 맞춥니다.
  const restore = () => requestAnimationFrame(() => { if (pick.isConnected) syncSubject(); });
  if (document.readyState === 'complete') restore();
  else window.addEventListener('pageshow', restore, { once: true });
}
