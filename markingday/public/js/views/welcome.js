import { store } from '../core/store.js';
import { app } from '../core/util.js';
import { icon } from '../core/ui.js';
import { signedIn } from '../lib/account.js';
import { AI_LIMIT, PLUS_AI } from '../services/ai.js';

// ── 소개(랜딩) ──
export function welcome() {
  store.set('seenWelcome', true);
  const member = signedIn();
  const choices = [
    ['setup', 'exam', '실전 연습', '수능 시간표 또는 내신'],
    ['drill', 'pen', '마킹만 연습', '5칸부터 시작하는 OMR'],
    ['tools', 'notes', '학습 도구', '오답노트와 학습 기록'],
  ];
  const list = l => `<ul class="lp-list">${l.map(x => `<li>${x}</li>`).join('')}</ul>`;
  app.innerHTML = `
  <header class="access-nav">
    <a href="intro.html" class="access-name"><img src="icons/logo.svg" width="34" height="34" alt="">마킹데이</a>
    ${member ? '<button type="button" class="btn" data-go="home">학습 홈</button>' : '<a class="btn" href="./?auth=login#home">로그인</a>'}
  </header>
  <section class="install-hero">
    <img src="img/exam-morning.webp" width="1536" height="1024" alt="">
    <p>2028학년도 수능 · 내신</p>
    <h1>본령이 울릴 때부터<br>마지막 한 칸까지.</h1>
    <a href="intro.html#trial" class="btn big">30초 마킹 도전 ${icon('arrow')}</a>
    <small>가입 없이 10문항을 옮겨 보세요.</small>
  </section>
  <section class="install-choices">
    <h2>${member ? '오늘의 연습' : '무료 가입 후 이용할 수 있습니다'}</h2>
    <div>${choices.map(([go, ic, title, lead]) => `<button data-go="${go}">${icon(ic)}<span><b>${title}</b><small>${lead}</small></span>${icon('arrow')}</button>`).join('')}</div>
  </section>
  <p class="install-more"><a href="2028.html">2028 시간표</a><a href="intro.html#room">시험장 소리</a><a href="intro.html#check">마킹 점검</a></p>
  <section class="lp-sec lp-price"><h2>요금</h2>
    <p class="lp-sub">실전 연습과 채점, 오답 정리는 무료입니다. 플러스에서는 마킹쌤을 더 자주 쓸 수 있습니다.</p>
    <div class="lp-plans">
      <div class="card"><h3>무료</h3><p class="lp-p">0원</p>${list([
        'OMR 실전 연습 · 자동 채점 · 오답노트',
        '시험장 소리 · 안내방송 · 인쇄 OMR',
        '진도·복습, 백지 복습 등 공부 도구',
        `마킹쌤 하루 <b>${AI_LIMIT}번</b>`,
        '종합 성적 리포트는 미리보기까지',
      ])}</div>
      <div class="card on"><h3>플러스</h3><p class="lp-p">출시 예정</p>${list([
        '무료 기능 전부',
        `마킹쌤 하루 <b>${PLUS_AI}번</b>`,
        '종합 성적 리포트 PDF 인쇄 · 저장',
      ])}<p class="lp-fine">7일 무료 체험으로 먼저 써 볼 수 있습니다. 체험이 끝나도 기록은 그대로 남습니다.</p><button class="btn pri" data-go="plus">플러스 자세히</button></div>
    </div>
  </section>
  <p class="foot lp-foot">마킹데이는 연습용 앱입니다. 실제 시험 기관과 관련이 없습니다. <a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
}
