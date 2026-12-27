import { onNavigate } from '../core/router.js';
import { store } from '../core/store.js';
import { icon, pageTitle } from '../core/ui.js';
import { $, addDays, app, esc, hm, today } from '../core/util.js';
import { dayTotals, recs, statRecs, studyCoverage } from '../domain/model.js';
import * as acct from '../lib/account.js';
import { accountGuard } from '../lib/account-task.js';
import { AI_LIMIT, PLUS_AI, aiCap, aiUsed, plusState } from '../services/ai.js';

// 기존 콕이 그림 뒤에 답안지를 놓습니다. 장식은 이용 정보와 분리합니다.
const paper = `<div class="planart" aria-hidden="true">
  <svg class="planpaper" viewBox="0 0 72 92" fill="none">
    <rect x="1" y="1" width="70" height="90" rx="5" fill="#fffdfa" stroke="#dadff0"/>
    <path d="M8 9h56M8 82h56" stroke="#344269" stroke-width="3" stroke-dasharray="4 3"/>
    <rect x="9" y="17" width="54" height="58" rx="2" stroke="#e698a2"/>
    <path d="M9 26h54" stroke="#f9dfe2" stroke-width="16"/>
    <path d="M16 26h24" stroke="#b95262" stroke-width="3" stroke-linecap="round"/>
    ${[2, 4, 1].map((mark, i) => `<g transform="translate(16 ${43 + i * 12})">${[0,1,2,3,4].map(n =>
      `<ellipse cx="${n * 10}" rx="2.8" ry="3.8" stroke="${mark === n ? '#26334e' : '#de8d9b'}" fill="${mark === n ? '#26334e' : 'none'}"/>`).join('')}</g>`).join('')}
    <path class="planmark" pathLength="1" d="M48 19q3 4 5 10 6-12 14-17" stroke="#335be7" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.4"/>
  </svg>
  <img src="img/mascot/think-256.webp" width="128" height="128" alt="">
</div>`;

// 주간 리포트와 같이 월요일부터 오늘까지, 분 단위로 보여 줍니다.
function weekNote() {
  const monday = addDays(today(), -((new Date().getDay() + 6) % 7));
  if (studyCoverage(monday).incomplete) return '일부 공부 시간을 확인할 수 없습니다.';
  const seconds = Object.entries(dayTotals(7)).reduce((sum, [date, sec]) => date >= monday ? sum + sec : sum, 0);
  return seconds >= 30 ? `이번 주 <b>${hm(seconds)}</b>` : '지난주와 공부 시간 비교';
}

// 이용 횟수는 문장으로 읽을 수 있게 두고 선의 길이로 잔여 비율을 표시합니다.
function quota(left, limit) {
  const note = left ? `<b>오늘 ${left}회 남음</b> <span>하루 ${limit}회</span><span class="plannet">질문을 보내려면 인터넷에 연결하세요.</span>` : `오늘 ${limit}회를 모두 사용했습니다. 밤 12시에 다시 이용할 수 있습니다.`;
  return `${note}<span class="planmeter" aria-hidden="true"><i style="width:${100 * left / limit}%"></i></span>`;
}

function available(first) {
  const n = statRecs().length, limit = aiCap(), used = aiUsed();
  const left = Math.max(0, limit - (Number.isSafeInteger(used) && used >= 0 ? used : 0));
  const report = n ? [`<b>시험 ${n}회</b> 반영 · PDF 저장 가능`, 'report', '리포트 보기']
    : recs().length ? ['점수 집계에 포함된 시험이 없습니다.', 'records', '기록 확인']
    : ['채점 후 점수와 오답 구간을 확인합니다.', 'setup', '시험 설정'];
  const rows = [
    ['report', '종합 성적 리포트', ...report],
    ['ai', '실전쌤', quota(left, limit), left && 'ai', '질문하기'],
    ['weekly', '주간 공부 리포트', weekNote(), 'st-report', '주간 비교'],
  ];
  if (first === 'coach' && n) rows.unshift(['coach', '시험 코치', '시험을 채점한 뒤 결과 화면에서 코칭을 받을 수 있습니다.', 'setup', '시험 설정']);
  const index = rows.findIndex(([key, , , to]) => key === first && to);
  if (index > 0) rows.unshift(...rows.splice(index, 1));
  return rows.map(([key, title, note, to, label], i) =>
    `<div class="planitem"><div><h2 id="plan-${key}">${title}</h2><p class="muted">${note}</p></div>
      ${to ? `<button class="btn${i ? '' : ' pri'}" data-go="${to}" aria-describedby="plan-${key}">${label}</button>` : ''}</div>`).join('');
}

function compare(first) {
  const row = (k, title, free, pro) => `<tr${k === first ? ' class="now"' : ''}><th scope="row">${title}</th><td>${free}</td><td>${pro}</td></tr>`;
  return `<table class="ptable" aria-label="무료와 플러스 이용 범위"><thead><tr><th scope="col">기능</th><th scope="col">무료</th><th scope="col">플러스</th></tr></thead><tbody>
      ${row('ai', '실전쌤', `하루 ${AI_LIMIT}회`, `하루 ${PLUS_AI}회`)}
      ${row('coach', '시험 코치', '7일에 1회', '시험마다')}
      ${row('report', '종합 성적 리포트', '미리보기', 'PDF 저장·인쇄')}
      ${row('weekly', '주간 공부 리포트', '이번 주', '지난주 비교')}
    </tbody></table>
    <p class="muted small">시험, 채점, 오답노트와 인쇄용 OMR은 무료입니다. 시험 코치도 실전쌤 횟수에 포함됩니다.</p>`;
}

// 결제 확인이 늦어져도 같은 탭에서 재결제를 먼저 권하지 않습니다. 계정 정보는 저장하지 않습니다.
const HOLD = 'ss.checkoutWait';
let checkoutPending = false;
try { checkoutPending = sessionStorage.getItem(HOLD) === '1'; } catch {}
function holdCheckout(hold) {
  checkoutPending = hold;
  try { hold ? sessionStorage.setItem(HOLD, '1') : sessionStorage.removeItem(HOLD); } catch {}
}
const clearCheckout = () => { if (checkoutPending) holdCheckout(false); };
acct.onLocalWipe(clearCheckout);
globalThis.addEventListener?.('md-user', clearCheckout);

function billing(pro) {
  if (!pro && !acct.currentUser()) return '<button class="btn pri" id="login" data-go="account">계정 확인</button>';
  const held = !pro && checkoutPending;
  const url = pro ? acct.portalUrl() : held ? null : acct.checkoutUrl();
  if (!url && !pro) return `<div class="planact"><button class="btn" id="paid">구독 다시 확인</button>
    ${held ? '<button class="btn" id="notPaid">결제하지 않음</button>' : ''}</div>
    <p class="muted small" role="status">${held ? '결제가 반영되기까지 시간이 걸릴 수 있습니다.' : '구독 상태를 아직 확인하지 못했습니다. 연결을 확인하고 다시 시도하세요.'} 이미 결제했다면 다시 결제하지 마세요.</p>`;
  if (!url) return '<p>구독 관리 페이지를 열 수 없습니다.</p>';
  return `<div class="planact"><a class="btn${pro ? '' : ' pri'}" id="${pro ? 'portal' : 'buy'}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${pro ? '구독 관리' : `플러스 시작 (${esc(acct.priceLabel())})`}</a>
    ${pro ? '' : '<button class="btn" id="paid">결제 확인</button>'}</div>
    <p class="muted small" role="status">${pro ? '결제 내역 확인과 해지는 새 창에서 진행합니다.' : '새 창에서 금액과 결제 주기를 확인하세요. 결제 후 이 화면으로 돌아오면 구독 상태를 확인합니다.'}</p>`;
}

function focusTitle() {
  const title = $('h1', app);
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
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
  const previous = app.querySelector('.planpage');
  const focused = previous?.contains(document.activeElement) ? document.activeElement : null;
  const expanded = previous?.querySelector('.plancompare')?.open;
  const subtitle = !open && !pro ? (Object.hasOwn(why, first) ? why[first] : '지금은 무료로 이용 중입니다.') : '';
  const intro = open || pro ? `<div class="planintro">
    <div><h2>${open ? '무료 이용 중' : '플러스 이용 중'}</h2>
      <p>${open ? '카드 등록이나 자동 결제가 없습니다.' : '해지해도 시험 기록과 오답노트는 남습니다.'}</p>
    </div>
    ${paper}
  </div>` : '';
  app.innerHTML = `<div class="planpage${previous ? '' : ' arriving'}">
    ${pageTitle(open ? '이용 범위와 요금' : '수능실전 플러스', subtitle)}
    <section class="card plan">
      ${intro}
      <div class="planbody">
        ${open || pro ? available(first) : compare(first)}
        ${open ? '<p class="planbase muted">시험, 채점, 오답노트와 OMR 인쇄도 무료입니다.</p>' : billing(pro)}
        ${pro ? `<details class="plancompare"${expanded ? ' open' : ''}><summary>이용 범위 비교${icon('arrow')}</summary>${compare(first)}</details>` : ''}
      </div>
    </section>
    <nav class="planaca" aria-label="이용 안내"><a class="link" href="#account" data-go="account">계정·설정</a><a class="link" href="academy.html">학원용 단체 채점</a><a class="link" href="terms.html">이용약관</a></nav>
  </div>`;
  if (focused) {
    const next = focused.matches('summary') ? $('.plancompare summary') :
      focused.dataset.go ? [...app.querySelectorAll('[data-go]')].find(b => b.dataset.go === focused.dataset.go) :
      focused.id && document.getElementById(focused.id);
    if (next) next.focus({ preventScroll: true });
    else focusTitle();
  }
  if (pro) clearCheckout();
  watchPlan(state);
}

function watchPlan(state) {
  page?.abort();
  page = new AbortController();
  const { signal } = page;
  const link = $('.planact a'), paid = $('#paid'), status = $('.plan [role=status]');
  const owner = acct.currentUser()?.id, sameAccount = accountGuard(), day = today();
  const current = () => !signal.aborted && owner === acct.currentUser()?.id && sameAccount();
  const notPaid = $('#notPaid');
  const offer = () => checkoutPending ? 'hold' : acct.checkoutUrl() ? 'buy' : 'check';
  const initialOffer = state === 'free' && offer();
  const expiry = state === 'pro' && acct.proUntil();
  const changed = () => state !== plusState() || day !== today() ||
    (state === 'pro' && expiry !== acct.proUntil()) || (initialOffer && initialOffer !== offer());
  let pending = false, busy = false, nextClick = 0;
  let beforeWarning = null;
  const restoreOffer = () => {
    if (beforeWarning === null) return;
    status.textContent = beforeWarning;
    beforeWarning = null;
  };
  if (link?.id === 'buy') window.addEventListener('online', restoreOffer, { signal });
  checking = () => (pending || busy) && current() && state === plusState();
  // 새 창에서 돌아오면 한 번만 확인합니다. 결제 자체는 다시 요청하지 않습니다.
  const check = async (didNotPay = false) => {
    if (!current() || busy) return;
    restoreOffer();
    if (didNotPay) holdCheckout(false);
    pending = false;
    busy = true;
    const initial = status.textContent, restore = document.activeElement === paid;
    if (paid) paid.disabled = true;
    if (notPaid) notPaid.disabled = true;
    link?.setAttribute('aria-disabled', 'true');
    status.textContent = '구독 상태를 확인하고 있습니다.';
    await acct.refreshProfile().catch(() => {});
    if (!current()) return;
    busy = false;
    if (changed()) {
      plus();
      // 결제 후에는 요청했던 기능으로, 해지 후에는 구매 버튼 대신 제목으로 돌아갑니다.
      if (plusState() === 'pro') $('.plan .pri')?.focus();
      else focusTitle();
      return;
    }
    if (paid) paid.disabled = false;
    if (notPaid) notPaid.disabled = false;
    link?.removeAttribute('aria-disabled');
    status.textContent = paid && link ? '아직 구독을 확인하지 못했습니다. 결제했다면 다시 결제하지 말고 잠시 후 결제 확인을 눌러 주세요.' : initial;
    if (restore && document.activeElement === document.body) paid.focus({ preventScroll: true });
  };
  if (link) link.onclick = e => {
    if (!current() || busy || Date.now() < nextClick) return e.preventDefault();
    if (link.id === 'buy') {
      if (pending || checkoutPending) return e.preventDefault();
      if (!acct.checkoutUrl()) { e.preventDefault(); return check(); }
      // 연결 감지는 틀릴 수 있어 다시 누르면 열어요. 구독 관리와 이전 결제 확인은 막지 않습니다.
      if (beforeWarning !== null && e.detail > 1) return e.preventDefault();
      if (navigator.onLine === false && beforeWarning === null) {
        e.preventDefault();
        beforeWarning = status.textContent;
        status.textContent = '브라우저에 오프라인으로 표시되어 결제창을 열지 않았습니다. 이미 연결했다면 플러스 시작을 다시 눌러 주세요.';
        return;
      }
      beforeWarning = null;
      holdCheckout(true);
      link.setAttribute('aria-disabled', 'true');
      status.textContent = '결제 후 이 화면으로 돌아오세요. 결제가 반영되기 전에는 다시 결제하지 마세요.';
    }
    nextClick = Date.now() + 1200;
    pending = true;
  };
  if (paid) paid.onclick = () => check();
  if (notPaid) notPaid.onclick = () => check(true);
  const resume = () => {
    if (document.hidden || !current() || busy) return;
    if (pending) check();
    else if (changed()) plus();
  };
  // 열린 탭에서도 자정과 이용 기한을 반영합니다. 숨겨진 탭과 결제 대기 중에는 복귀 시에만 확인합니다.
  if (state !== 'free') {
    // 다른 탭에서 채점하거나 공부를 마치면 이 화면의 숫자와 버튼도 맞춥니다.
    window.addEventListener('storage', e => {
      if (['md.aiUse', 'md.records', 'md.statSkip', 'md.study', 'md.st.pomo'].includes(e.key) && current()) plus();
    }, { signal });
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const next = expiry && new Date(expiry) < midnight ? new Date(expiry) : midnight;
    const timer = setTimeout(() => { if (!pending) resume(); }, Math.max(0, next - Date.now()) + 50);
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  }
  window.addEventListener('storage', e => { if (e.key === 'md.proCache') resume(); }, { signal });
  window.addEventListener('focus', resume, { signal });
  document.addEventListener('visibilitychange', resume, { signal });
}
