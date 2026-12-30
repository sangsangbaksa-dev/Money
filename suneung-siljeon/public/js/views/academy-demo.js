// 학원용 "예시 반 둘러보기": 반을 만들기 전에 누적 성적표와 학부모 리포트가 어떻게 나오는지 가짜 반으로 보여 줘요.
// 서버에 아무것도 묻지도 저장하지도 않아요. 표 그리기는 진짜 반 화면과 같은 함수를 써요.
import { icon } from '../core/ui.js';
import { $, $$, app, CIRCLED, esc } from '../core/util.js';
import { signedIn, kind } from '../lib/account.js';
import { demoClass } from '../domain/academy-demo.js';
import { bookHtml } from './academy-book.js';
import { wireFollowup } from './academy-followup.js';
import { mountRetests } from './academy-retests.js';
import { mountRetestDraft } from './academy-retest-draft.js';
import { parentListHtml, parentOne } from './academy-parent.js';
import { demoScan } from './academy-demoscan.js';
import { demoGrades, mountDemoKey } from './academy-demo-key.js';
import { mountDemoPacket } from './academy-demo-packet.js';

const TABS = [['book', '성적표'], ['parent', '학부모 리포트'], ['scan', '사진 채점']];

// 사진에서 고친 답까지 담은 예시 반 자료만 사용합니다. 빠진 점수를 서버에서 찾지 않습니다.
function demoRetests({ org, cls, roster: st }, data, sheet) {
  const root = $('#acdemo');
  const current = () => root.isConnected && root === $('#acdemo');
  // 예시에서는 번호표 인쇄까지만 가능합니다. 실제 학원의 저장 함수를 넘기지 않습니다.
  mountRetestDraft({ anchor: $('#acbk', root), org, cls, st, exams: data.exams, loaded: data.results, current });
  mountRetests({
    root, st, org, cls, exams: data.exams, loaded: data.results,
    read: () => { throw Error('예시 시험 자료가 없습니다.'); },
    current,
  });
  const panel = $('#acmany', root);
  if (!panel) return;
  if (sheet && sheet.nextElementSibling !== panel) sheet.after(panel);
  // 예시 반은 모두 영어 시험입니다. 휴대폰에서도 주차가 보이도록 긴 날짜를 생략합니다.
  for (const option of $$('#acmany-base option, #acrd-source option', root))
    option.textContent = option.textContent.replace(/^\d{4}-\d{2}-\d{2} · /, '');
  const hint = $(':scope > p', panel);
  if (hint) hint.textContent = '1주차를 본시험으로 고르고 2·3주차를 재시험으로 선택해 보세요. 여러 번 응시한 학생은 마지막 시험만 반영합니다.';
}

// 클릭 직전의 학원 소개에 계산해 둔 검토서가 있을 때만 그 탭의 입력을 복원합니다.
function returnToReview(e) {
  if (e.defaultPrevented || e.button || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
  try {
    const nav = globalThis.navigation;
    if (!nav?.currentEntry) return;
    const previous = nav.entries()[nav.currentEntry.index - 1];
    if (!previous?.url || previous.getState() !== 'md-grade-ready') return;
    const from = new URL(previous.url);
    if (from.origin !== location.origin || from.pathname !== e.currentTarget.pathname) return;
    history.back();
    e.preventDefault();
  } catch { /* 이전 화면을 확실히 알 수 없으면 새 계산기를 엽니다. */ }
}

// back: 둘러보기를 연 화면으로 돌아가는 함수
// start: '내 반 만들러 가기'(없으면 back). 가입 전 손님은 학원용 시작(가입) 화면으로 가요
export function academyDemo(back, start = back) {
  const d = demoClass(), { roster: st } = d;
  let session = {};
  const asked = new URLSearchParams(globalThis.location?.search).get('demo');
  const verify = start !== back && asked === 'key';
  let openKey = verify, answer = null, previous = null;
  const retake = start !== back && asked === 'retake';
  const packet = start !== back && asked === 'packet' && location.hash === '#acdemo';
  const followup = start !== back && asked === 'followup';
  const requested = followup || (start !== back && TABS.some(([k]) => k === asked));
  const enter = () => {
    if (requested || retake || verify || packet) try {
      const url = new URL(location.href);
      url.searchParams.delete('demo');
      history.replaceState(history.state, '', url);
    } catch { /* 주소를 바꿀 수 없어도 다음 화면을 엽니다. */ }
    start();
  };
  const demo = { opened: new Map(), start: signedIn() || start === back ? null : enter };
  const ctx = { org: d.org, cls: d.cls, teacher: '예시', demo };
  const action = start === back || kind() === 'academy' ? '학원 관리' : signedIn() ? '홈으로' : '내 반 만들기';
  const preview = results => {
    if (!session.results) return '';
    const scores = st.filter(s => session.results[s.id]).map(s =>
      `<button class="link" data-graded="${esc(s.id)}">${esc(s.name)} ${results[s.id].score}점</button>`);
    return `<div class="acdemo-summary"><b>사진 채점 결과 · 학생별 리포트</b>
      <div>${scores.join(' ')}</div>예시 반을 나가면 원래 점수로 돌아갑니다.</div>
      ${demo.start ? `<div class="card acdemo-note acnext">
        <p><b>우리 반에서는 얼마나 걸릴까요?</b>예시에는 촬영 시간이 빠져 있습니다. 연습 이름으로 3장을 인쇄해 촬영부터 확인·저장까지 재 보세요.</p>
        <div class="acsendrow">
          <a class="btn pri" href="academy.html#time">채점 시간 비교</a>
          <button type="button" class="btn" data-demo-start>내 반 만들기</button>
        </div>
      </div>` : ''}`;
  };
  const show = (tab, focus, compare = false) => {
    session.leave?.();
    session.leave = null;
    const data = demoGrades(d.data, session.results, answer);
    const pending = session.rows && !session.results ? '사진 채점 중에는 원래 점수를 표시합니다.' : '';
    const applied = answer && !openKey ? ' · 3주차 8번 정답 ' + CIRCLED[answer] + ' 적용' : '';
    const guide = tab === 'scan' ? '가상 답안지 3장입니다. 고친 답은 저장되지 않습니다.'
      : tab === 'parent' ? [pending, '이름을 누르면 한 명씩 인쇄할 수 있습니다.'].filter(Boolean).join(' ')
      : pending || '고2 영어 · 학생 8명 · 시험 3회';
    const content = tab === 'book' ? preview(data.results[data.exams[0].id]) + bookHtml(st, data)
      : tab === 'parent' ? parentListHtml(st, data, demo.opened, { demo: true })
      : '<h2 class="vh">사진 채점</h2><div id="acscanl" aria-live="polite"></div><button class="link" id="acdemoretry">처음부터 다시 읽기</button>';
    app.innerHTML = `<header class="head acdemo-head"><button class="iconbtn" id="acback" aria-label="뒤로">${icon('back')}</button>
      <h1 tabindex="-1">예시 반</h1><button class="btn${tab === 'scan' ? '' : ' pri'}" id="acdemoback">${action}</button></header>
    <p class="muted small acdemo-note">${guide}${applied}</p>
    <div class="actabs acdemo-tabs" role="group" aria-label="보기">${TABS.map(([k, t]) => `<button type="button" data-demotab="${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${t}</button>`).join('')}</div>
    <div id="acdemo">${content}</div>`;
    $('#acback').onclick = back;
    $('#acdemoback').onclick = enter;
    const next = $('[data-demo-start]');
    if (next) {
      next.onclick = enter;
      $('#acdemo .acnext a').onclick = returnToReview;
    }
    $$('[data-demotab]').forEach(b => b.onclick = () => {
      const next = b.dataset.demotab;
      if (next !== tab) show(next, `[data-demotab="${next}"]`);
    });
    ((focus && $(focus)) || $('#app h1'))?.focus();
    if (tab === 'scan') {
      $('#acdemoretry').onclick = () => { session = {}; demo.opened = new Map(); show('scan'); globalThis.scrollTo?.(0, 0); };
      // 판독 대상은 처음 만든 답안지다. 점수는 선생님이 적용한 정답으로 계산한다.
      const sheets = { ...d, data:{ ...d.data, exams:data.exams } };
      return demoScan(sheets, session, () => { show('book'); globalThis.scrollTo?.(0, 0); });
    }
    // 누적 성적표의 파일 저장과 전체 인쇄, 정렬은 실제 반에서만 제공합니다.
    $$('#acbkcsv, #acbkpr, #acdemo .acbk-sort').forEach(el => el.remove());
    if (tab === 'book') {
      const sheet = $('#acfollow');
      if (compare && sheet) {
        // 소개에서 보강 명단을 고른 선생님은 학생별 점수보다 비교표를 먼저 봅니다.
        $('#acdemo').prepend(sheet);
        sheet.open = true;
      }
      wireFollowup(st, data);
      demoRetests(d, data, sheet);
      mountDemoKey({
        root:$('#acdemo'), original:d.data.exams[0], data, size:st.length, open:openKey, previous,
        apply: (value, before = null) => {
          previous = before;
          answer = value;
          openKey = true;
          demo.opened.clear();
          show('book');
          globalThis.scrollTo?.(0, 0);
        }
      });
      if (openKey) {
        openKey = false;
        $('[data-demotab="book"]').onclick = () => show('book', '[data-demotab="book"]');
      }
    }
    $$('[data-pr], [data-bkpr], [data-graded]').forEach(b => b.onclick = () => {
      const key = b.dataset.graded ? 'graded' : b.dataset.pr ? 'pr' : 'bkpr', id = b.dataset[key];
      const again = () => show(tab, `[data-${key}="${id}"]`);
      parentOne(ctx, st.find(s => s.id === id), data, again, st);
    });
  };
  show(requested && !followup ? asked : 'book', null, followup);
  // 원래 예시 반에서 한 번만 엽니다. 정답을 고치거나 다른 탭에서 돌아오면 그때의 성적표를 유지합니다.
  if (packet) {
    session.leave = mountDemoPacket($('#acdemo'), d, d.data);
    $('[data-demotab="book"]').onclick = () => show('book', '[data-demotab="book"]');
  }
  // 재시험 체험 링크로 처음 들어왔을 때만 펼칩니다. 문항 선택과 인쇄는 선생님이 직접 합니다.
  const draft = retake && $('#acrd');
  if (draft) {
    $('#acdemo').prepend(draft);
    draft.open = true;
    ($('#acrd-source', draft) || $('summary', draft)).focus({ preventScroll: true });
    $('[data-demotab="book"]').onclick = () => show('book', '[data-demotab="book"]');
  }
}
