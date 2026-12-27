import { onNavigate } from '../core/router.js';
import { store } from '../core/store.js';
import { pageTitle } from '../core/ui.js';
import { $, app, esc, today } from '../core/util.js';
import { statRecs } from '../domain/model.js';
import * as acct from '../lib/account.js';
import { accountGuard } from '../lib/account-task.js';
import { AI_LIMIT, PLUS_AI, aiCap, aiUsed, plusState } from '../services/ai.js';

// 현재 이용할 수 있는 기능으로 바로 연결합니다. 구독 확인 후에는 보던 기능을 먼저 둡니다.
function available(first) {
  const n = statRecs().length, limit = aiCap(), used = aiUsed();
  const left = Math.max(0, limit - (Number.isSafeInteger(used) && used >= 0 ? used : 0));
  const rows = [
    ['report', '종합 성적 리포트', n ? `시험 ${n}회의 과목별 점수와 오답 구간을 PDF로 저장할 수 있습니다.` : '시험을 채점하면 과목별 점수와 오답 구간을 확인할 수 있습니다.', n ? 'report' : 'setup', n ? '리포트 보기' : '시험 설정'],
    ['ai', '실전쌤', left ? `하루 ${limit}회 중 오늘 ${left}회 남았습니다.` : `오늘 ${limit}회를 모두 사용했습니다. 내일 다시 이용할 수 있습니다.`, left && 'ai', '질문하기'],
    ['weekly', '주간 공부 리포트', '이번 주와 지난주의 공부 시간을 비교합니다.', 'st-report', '주간 비교'],
  ];
  if (first === 'coach' && n) rows.unshift(['coach', '시험 코치', '시험을 채점한 뒤 결과 화면에서 코칭을 받을 수 있습니다.', 'setup', '시험 설정']);
  const index = rows.findIndex(([key, , , to]) => key === first && to);
  if (index > 0) rows.unshift(...rows.splice(index, 1));
  return rows.map(([, title, note, to, label], i) =>
    `<div class="planitem"><div><h2>${title}</h2><p class="muted">${note}</p></div>
      ${to ? `<button class="btn${i ? '' : ' pri'}" data-go="${to}">${label}</button>` : ''}</div>`).join('');
}

function compare(first) {
  const row = (k, title, free, pro) => `<tr${k === first ? ' class="now"' : ''}><th scope="row">${title}</th><td>${free}</td><td>${pro}</td></tr>`;
  return `<table class="ptable"><thead><tr><th scope="col">기능</th><th scope="col">무료</th><th scope="col">플러스</th></tr></thead><tbody>
      ${row('ai', '실전쌤', `하루 ${AI_LIMIT}회`, `하루 ${PLUS_AI}회`)}
      ${row('coach', '시험 코치', '7일에 1회', '시험마다')}
      ${row('report', '종합 성적 리포트', '미리보기', 'PDF 저장·인쇄')}
      ${row('weekly', '주간 공부 리포트', '이번 주', '지난주 비교')}
    </tbody></table>
    <p class="muted small">시험, 채점, 오답노트와 인쇄용 OMR은 무료입니다. 시험 코치도 실전쌤 횟수에 포함됩니다.</p>`;
}

function billing(pro) {
  if (!pro && !acct.currentUser()) return '<button class="btn pri" id="login" data-go="account">계정 확인</button>';
  let url;
  try { url = new URL(pro ? acct.portalUrl() : acct.checkoutUrl()); } catch {}
  if (url?.protocol !== 'https:') return `<p>${pro ? '구독 관리' : '결제'} 페이지를 열 수 없습니다.</p>`;
  const price = acct.priceLabel();
  return `<div class="planact"><a class="btn${pro ? '' : ' pri'}" id="${pro ? 'portal' : 'buy'}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${pro ? '구독 관리' : '플러스 시작' + (price ? ` (${esc(price)})` : '')}</a>
    ${pro ? '' : '<button class="btn" id="paid">결제 확인</button>'}</div>
    <p class="muted small" role="status">${pro ? '구독 관리에서 해지해도 시험 기록과 오답노트는 남습니다.' : '새 창에서 금액과 결제 주기를 확인하세요. 결제 후 이 화면으로 돌아오면 구독 상태를 확인합니다.'}</p>`;
}

let page, checking;
onNavigate(view => { if (view !== 'plus') page?.abort(); });
export function plus() {
  // 같은 계정의 기록 동기화로 결제 확인 도중 구매 버튼이 새로 생기지 않게 합니다.
  if (checking?.()) return;
  const state = plusState(), open = state === 'open', pro = state === 'pro';
  const { k, at } = store.get('plusAsk', {}), age = Number.isFinite(at) ? Date.now() - at : -1;
  const first = !open && typeof k === 'string' && age >= 0 && age < 30 * 60e3 ? k : '';
  const why = {
    ai: `실전쌤에 하루 최대 ${PLUS_AI}회 질문할 수 있습니다.`, coach: '채점할 때마다 틀린 문항과 시간 배분에 대한 코칭을 받습니다.',
    report: '자주 틀리는 구간과 다음 시험까지 할 일을 PDF로 저장합니다.', weekly: '지난주와 공부 시간을 비교하고 다음 주 할 일을 확인합니다.',
  };
  app.innerHTML = pageTitle(open ? '이용 범위와 요금' : '수능실전 플러스', open ? '지금은 무료입니다. 카드 등록이나 자동 결제가 없습니다.' : pro ? '플러스 이용 중입니다.' : Object.hasOwn(why, first) ? why[first] : '') + `
    <section class="card plan">
      ${open || pro ? available(first) : compare(first)}
      ${open ? '<p class="muted small">시험, 채점, 오답노트와 인쇄용 OMR도 무료입니다.</p>' : billing(pro)}
      ${pro ? `<details><summary>이용 범위 비교</summary>${compare(first)}</details>` : ''}
    </section>
    <p class="planaca"><a class="link" href="#account" data-go="account">계정·설정</a><a class="link" href="academy.html">학원용 단체 채점</a><a class="link" href="terms.html">이용약관</a></p>`;
  watchPlan(state);
}

function watchPlan(state) {
  page?.abort();
  page = new AbortController();
  const { signal } = page;
  const link = $('.planact a'), paid = $('#paid'), status = $('.plan [role=status]');
  const owner = acct.currentUser()?.id, sameAccount = accountGuard(), day = today();
  const current = () => !signal.aborted && owner === acct.currentUser()?.id && sameAccount();
  let pending = false, busy = false, nextClick = 0;
  checking = () => (pending || busy) && current() && state === plusState();
  // 새 창에서 돌아오면 한 번만 확인합니다. 결제 자체는 다시 요청하지 않습니다.
  const check = async () => {
    if (!current() || busy) return;
    pending = false;
    busy = true;
    const initial = status.textContent, restore = document.activeElement === paid;
    if (paid) paid.disabled = true;
    link.setAttribute('aria-disabled', 'true');
    status.textContent = '구독 상태를 확인하고 있습니다.';
    await acct.refreshProfile().catch(() => {});
    if (!current()) return;
    busy = false;
    if (plusState() !== state || day !== today()) { plus(); $('.plan .btn')?.focus(); return; }
    if (paid) paid.disabled = false;
    link.removeAttribute('aria-disabled');
    status.textContent = paid ? '아직 구독을 확인하지 못했습니다. 결제했다면 다시 결제하지 말고 잠시 후 결제 확인을 눌러 주세요.' : initial;
    if (restore && document.activeElement === document.body) paid.focus({ preventScroll: true });
  };
  if (link) link.onclick = e => {
    if (!current() || busy || Date.now() < nextClick) return e.preventDefault();
    nextClick = Date.now() + 1200;
    pending = true;
  };
  if (paid) paid.onclick = check;
  const resume = () => {
    if (document.hidden || !current() || busy) return;
    if (pending) check();
    else if (day !== today()) plus();
  };
  window.addEventListener('focus', resume, { signal });
  document.addEventListener('visibilitychange', resume, { signal });
}
