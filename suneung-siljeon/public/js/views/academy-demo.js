// 학원용 "예시 반 둘러보기": 반을 만들기 전에 누적 성적표와 학부모 리포트가 어떻게 나오는지 가짜 반으로 보여 줘요.
// 서버에 아무것도 묻지도 저장하지도 않아요. 표 그리기는 진짜 반 화면과 같은 함수를 써요.
import { icon, toast } from '../core/ui.js';
import { $, $$, app } from '../core/util.js';
import { demoClass } from '../domain/academy-demo.js';
import { bookHtml } from './academy-book.js';
import { parentListHtml, parentOne } from './academy-parent.js';
import { demoScan } from './academy-demoscan.js';

const TABS = [['book', '누적 성적표'], ['parent', '학부모 리포트'], ['scan', '사진 채점']];
const asked = new URLSearchParams(globalThis.location?.search || '').get('demo'); let tab = TABS.some(([k]) => k === asked) ? asked : 'book'; // 소개 페이지에서 '사진 채점'을 바로 열 때(?demo=scan)

// back: 둘러보기를 연 화면으로 돌아가는 함수
// start: '내 반 만들러 가기'(없으면 back). 가입 전 손님은 학원용 시작(가입) 화면으로 가요
// focus: 다시 그린 뒤 초점을 둘 곳의 선택자(없으면 제목)
export function academyDemo(back, start = back, focus) {
  const d = demoClass(), { roster: st, data } = d;
  const ctx = { org: d.org, cls: d.cls, teacher: '예시' };
  // 리포트에서 돌아오면 그 리포트를 연 이름 버튼에 초점을 돌려줘요
  const again = id => () => academyDemo(back, start, `[data-pr="${id}"], [data-bkpr="${id}"]`);
  app.innerHTML = `<header class="head"><button class="iconbtn" id="acback" aria-label="뒤로">${icon('back')}</button><h1 tabindex="-1">예시 반 (가짜 데이터)</h1><div></div></header>
  <div class="card acnext"><p><b>둘러보기용 예시 반입니다.</b> 학생 8명이 3주 동안 시험 3회를 응시한 예시이며, 이 화면에서는 어떤 버튼을 눌러도 저장되지 않습니다.</p>
    <p class="muted small">${tab === 'scan' ? '앱이 화면에 그린 가상 답안지 3장을 사진 채점과 같은 방식으로 지금 읽습니다.' : '이름을 누르면 해당 학생의 학부모 리포트를 볼 수 있습니다. 한예린은 2주차에 등록한 학생, 정우진은 마지막 시험의 점수 기록이 없는 학생입니다.'}</p></div>
  <div class="actabs" role="group" aria-label="보기">${TABS.map(([k, t]) => `<button type="button" data-demotab="${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${t}</button>`).join('')}</div>
  <div id="acdemo">${tab === 'book' ? bookHtml(st, data) : tab === 'parent' ? parentListHtml(st, data) : '<div id="acscanl" aria-live="polite"></div>'}</div>
  <div class="card"><p>내 반도 이렇게 확인하려면 반을 만들고 명단을 붙여 넣은 뒤 시험을 채점하세요.</p><button class="btn pri" id="acdemoback">내 반 만들기</button></div>`;
  $('#acback').onclick = back;
  $('#acdemoback').onclick = start;
  $$('[data-demotab]').forEach(b => b.onclick = () => { tab = b.dataset.demotab; academyDemo(back, start, `[data-demotab="${tab}"]`); });
  // 탭을 바꾸면 누른 탭에, 리포트에서 돌아오면 이름에, 처음 열면 제목에 초점을 둬요
  ((focus && $(focus)) || $('#app h1'))?.focus();
  // 표 안의 버튼은 이름(학부모 리포트 열기)만 움직여요. 나머지(엑셀·인쇄·정렬·문자 파일)는 막고 알려 줘요
  // 사진 채점 탭은 진짜 확인 화면을 그대로 써 봐요(저장만 막혀 있어요)
  if (tab === 'scan') return demoScan(d);
  $('#acdemo').addEventListener('click', e => {
    const b = e.target.closest('button, a, input, select'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const id = b.dataset.pr || b.dataset.bkpr;
    if (id) return parentOne(ctx, st.find(s => s.id === id), data, again(id), st);
    toast('예시 화면에서는 둘러보기만 가능합니다. 내 반에서는 이 버튼을 사용할 수 있습니다.');
  }, true);
}
