import { store } from '../core/store.js';
import { app } from '../core/util.js';
import { icon } from '../core/ui.js';
import { required, signedIn } from '../lib/account.js';
import { AI_LIMIT } from '../services/ai.js';

// ── 소개(랜딩) ──
export function welcome() {
  store.set('seenWelcome', true);
  const member = !required || signedIn();
  const choices = [
    ['setup', 'exam', '실전 연습', '전과목 또는 한 과목'],
    ['records', 'stats', '성적 분석', '과목별 기록과 점수 변화'],
    ['tools', 'notes', '학습 도구', '진도 관리와 시간 배분표'],
  ];
  app.innerHTML = `
  <header class="access-nav">
    <a href="${member ? './#home' : 'intro.html'}" class="access-name"><img src="icons/logo.svg?v=154" width="34" height="34" alt=""><span class="ss-word">수능실전</span></a>
    ${member ? '<button type="button" class="btn" data-go="home">학습 홈</button>' : '<a class="btn" href="./?auth=login#home">로그인</a>'}
  </header>
  <section class="install-hero" aria-labelledby="install-title">
    <div>
      <p>2028학년도 수능</p>
      <h1 id="install-title">수능 시간표대로<br>푸는 모의고사</h1>
      <a href="./#setup" class="btn pri big">실전 모의고사 시작 ${icon('arrow')}</a>
      <small>OMR에 마킹하고 정답표 사진이나 번호 입력으로 채점합니다.</small>
    </div>
    <img src="img/exam-morning.webp" width="1536" height="1024" alt="고사실 시계와 시험 책상" fetchpriority="high">
  </section>
  <nav class="install-more" aria-label="가입 없이 이용하기">
    <a href="sound.html">${icon('sound')}수능 타종 소리</a>
    <a href="omr.html">${icon('print')}OMR 답안지 인쇄</a>
    <a href="2028.html">${icon('study')}2028 시간표</a>
    <a href="academy.html">${icon('grid')}학원용 안내</a>
  </nav>
  <section class="install-choices">
    <h2>${member ? '바로 가기' : '무료 가입 후 시작하기'}</h2>
    <div>${choices.map(([go, ic, title, lead]) => `<button data-go="${go}">${icon(ic)}<span><b>${title}</b><small>${lead}</small></span>${icon('arrow')}</button>`).join('')}</div>
  </section>
  <section class="lp-sec lp-price"><h2>요금</h2>
    <p class="lp-sub">지금은 무료이고 결제 정보를 받지 않습니다. 실전쌤은 하루 ${AI_LIMIT}번까지 쓸 수 있습니다.</p>
  </section>
  <p class="foot lp-foot">수능실전은 연습용 앱입니다. 실제 시험 기관과 관련이 없습니다. <a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
}
