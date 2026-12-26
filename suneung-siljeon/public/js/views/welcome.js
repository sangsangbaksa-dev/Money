import { store } from '../core/store.js';
import { app } from '../core/util.js';
import { icon } from '../core/ui.js';
import { required, signedIn } from '../lib/account.js';
import { AI_LIMIT, PLUS_AI } from '../services/ai.js';

// ── 소개(랜딩) ──
export function welcome() {
  store.set('seenWelcome', true);
  const member = !required || signedIn();
  const choices = [
    ['setup', 'exam', '실전 연습', '수능 시간표 또는 내신'],
    ['records', 'stats', '성적 분석', '과목별 기록과 점수 변화'],
    ['tools', 'notes', '학습 도구', '진도·복습부터 시간 배분까지'],
  ];
  const list = l => `<ul class="lp-list">${l.map(x => `<li>${x}</li>`).join('')}</ul>`;
  app.innerHTML = `
  <header class="access-nav">
    <a href="intro.html" class="access-name"><img src="icons/logo.svg?v=154" width="34" height="34" alt=""><span class="ss-word">수능실전</span></a>
    ${member ? '<button type="button" class="btn" data-go="home">학습 홈</button>' : '<a class="btn" href="./?auth=login#home">로그인</a>'}
  </header>
  <section class="install-hero" aria-labelledby="install-title">
    <div>
      <p>2028학년도 수능 · 내신</p>
      <h1 id="install-title">수능·내신 시험을<br><span>시간 재고 풀고 채점합니다.</span></h1>
      <a href="./#setup" class="btn pri big">실전 모의고사 시작 ${icon('arrow')}</a>
      <small>OMR 마킹 · 시험장 소리 · 자동 채점 · 오답노트</small>
    </div>
    <img src="img/exam-morning.webp" width="1536" height="1024" alt="고사실 시계와 시험 책상" fetchpriority="high">
  </section>
  <nav class="install-more" aria-label="가입 없이 이용하기">
    <a href="intro.html#room">${icon('sound')}시험장 소리</a>
    <a href="2028.html">${icon('study')}2028 시간표</a>
  </nav>
  <section class="install-choices">
    <h2>${member ? '바로 가기' : '무료 가입 후 시작하기'}</h2>
    <div>${choices.map(([go, ic, title, lead]) => `<button data-go="${go}">${icon(ic)}<span><b>${title}</b><small>${lead}</small></span>${icon('arrow')}</button>`).join('')}</div>
  </section>
  <section class="lp-sec lp-price"><h2>요금</h2>
    <p class="lp-sub">실전 연습과 채점, 오답 정리는 무료입니다. 플러스에서는 실전쌤을 더 자주 쓸 수 있습니다.</p>
    <div class="lp-plans">
      <div class="card"><h3>무료</h3><p class="lp-p">0원</p>${list([
        'OMR 실전 연습 · 자동 채점 · 오답노트',
        '시험장 소리 · 안내방송 · 인쇄 OMR',
        '진도·복습, 백지 복습 등 공부 도구',
        `실전쌤 하루 <b>${AI_LIMIT}번</b>`,
        '종합 성적 리포트는 미리보기까지',
      ])}</div>
      <div class="card on"><h3>플러스</h3><p class="lp-p">출시 예정</p>${list([
        '무료 기능 전부',
        `실전쌤 하루 <b>${PLUS_AI}번</b>`,
        '종합 성적 리포트 PDF 인쇄 · 저장',
      ])}<p class="lp-fine">7일 무료 체험으로 먼저 써 볼 수 있습니다. 체험이 끝나도 기록은 그대로 남습니다.</p><button class="btn pri" data-go="plus">플러스 자세히</button></div>
    </div>
  </section>
  <p class="foot lp-foot">수능실전은 연습용 앱입니다. 실제 시험 기관과 관련이 없습니다. <a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
}
