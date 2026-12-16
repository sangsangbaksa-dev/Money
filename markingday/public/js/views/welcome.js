import { store } from '../core/store.js';
import { app } from '../core/util.js';
import { AI_LIMIT, PLUS_AI } from '../services/ai.js';

// ── 소개(랜딩) ──
export function welcome() {
  store.set('seenWelcome', true);
  const f = (t, d) => `<li><b>${t}</b><p>${d}</p></li>`;
  const sec = (h, items, extra = '') => `<section class="lp-sec"><h2>${h}</h2><ul class="lp-grid">${items.join('')}</ul>${extra}</section>`;
  const list = l => `<ul class="lp-list">${l.map(x => `<li>${x}</li>`).join('')}</ul>`;
  app.innerHTML = `
  <section class="lp-hero">
    <div class="lp-copy">
      <p class="lp-eyebrow">수능·내신 실전 연습</p>
      <h1>문제는 풀었는데,<br>마킹에서 점수를 잃지 않게.</h1>
      <p class="lp-lead">실제 답안지와 같은 배치의 OMR, 시험장 소리와 안내방송, 교시별 시간표로 시험 날을 그대로 연습해요. 채점과 오답 정리는 끝나자마자 바로.</p>
      <div class="lp-cta"><button class="btn pri big" data-go="setup">무료로 시험 시작</button><button class="btn big" data-go="home">둘러보기</button></div>
      <p class="lp-note">무료 가입 · 기록은 계정에 저장돼 휴대폰·컴퓨터에서 이어져요</p>
    </div>
    <figure class="lp-art"><img src="img/mascot/cheer-512.webp" width="360" height="360" alt="마킹데이 캐릭터 마킹쌤"><figcaption>마킹쌤</figcaption></figure>
  </section>
  ${sec('시험 날과 같은 조건', [
    f('실제와 같은 답안지', '과목별 색과 칸 위치까지 맞춘 OMR. 홀짝형, 선택과목, 단답형 백·십·일 마킹까지.'),
    f('시험장 소리 · 안내방송', '종이 넘기는 소리, 기침, 의자 끄는 소리를 드물게·보통·자주 중 고른 빈도로 들려줘요. 크기는 그대로, 나오는 횟수만 달라요. 교시별 안내방송과 종소리도 시간표대로.'),
    f('옮겨 적기 점검', '시험지에 고른 답과 OMR 답이 다른 문항, 그래서 잃은 점수를 따로 보여 줘요.'),
    f('시험지 PDF 그대로', '받은 시험지를 올리면 화면에서 필기하며 풀고, A4로 인쇄도 돼요.'),
  ])}
  ${sec('끝나면 바로 분석', [
    f('자동 채점 · 오답노트', '틀린 문항이 오답노트로 모이고, 날짜에 맞춰 다시 풀게 알려 줘요.'),
    f('시간 운영 기록', '문항별 걸린 시간, 오래 붙잡은 문항, 검토 시간이 남았는지까지.'),
    f('마킹쌤', '시험지 사진 해설, 약점 진단, 시험까지 날짜별 공부 계획을 짜 줘요.'),
    f('성적표 · 리포트', '모의고사 날짜별 성적표와 과목 흐름을 한눈에.'),
  ])}
  ${sec('시험 사이 공부도 한곳에서', [
    f('진도·복습과 백지 복습', '교재 단원별 진도표와 1·3·7·14·30일 간격 복습. 교재를 덮고 아는 만큼 써 본 뒤 빠뜨린 것을 채워요.'),
    f('문제집 풀이 기록과 하루 돌아보기', '문제집별로 푼 문항과 정답률 흐름을 남기고, 하루를 알게 된 것·헷갈린 것·내일 할 것 세 줄로 정리해요.'),
  ], '<p class="lp-more"><button class="btn" data-go="tools">도구 모음 보기</button></p>')}
  <section class="lp-sec lp-price"><h2>요금</h2>
    <p class="lp-sub">시험 연습과 공부 도구는 무료로 계속 써요. 플러스는 마킹쌤과 분석을 더 많이 쓰고 싶을 때 고르면 돼요.</p>
    <div class="lp-plans">
      <div class="card"><h3>무료</h3><p class="lp-p">0원</p>${list([
        'OMR 실전 연습 · 자동 채점 · 오답노트',
        '시험장 소리 · 안내방송 · 인쇄 OMR',
        '진도·복습, 백지 복습 등 공부 도구',
        `마킹쌤 하루 <b>${AI_LIMIT}번</b>`,
        '종합 성적 리포트는 미리보기까지',
      ])}<p class="lp-fine">홈·결과 화면 아래에 광고가 1개 나와요.</p></div>
      <div class="card on"><h3>플러스</h3><p class="lp-p">출시 예정</p>${list([
        '무료 기능 전부',
        `마킹쌤 하루 <b>${PLUS_AI}번</b>`,
        '종합 성적 리포트 PDF 인쇄 · 저장',
        '광고 없음',
      ])}<p class="lp-fine">7일 무료 체험으로 먼저 써 볼 수 있어요. 체험이 끝나도 기록은 그대로 남아요.</p><button class="btn pri" data-go="plus">플러스 자세히</button></div>
    </div>
  </section>
  <p class="foot lp-foot">마킹데이는 연습용 앱이에요. 실제 시험 기관과 관련이 없어요. <a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
}
