// 2차 레인 6 확인: 공개 페이지의 "오프라인 연습 준비"가 느린 음원 재다운로드를 기다리는지 봅니다.
// 실행: node suneung-siljeon/scripts/test-r2-6.mjs
let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log('실패:', msg); } };

// 가짜 시계: 이 파일의 타이머만 움직입니다.
let now = 0, timers = [], seq = 0;
globalThis.setTimeout = (fn, ms = 0) => { const id = ++seq; timers.push({ id, at: now + ms, fn }); return id; };
globalThis.clearTimeout = id => { timers = timers.filter(t => t.id !== id); };
const tick = () => new Promise(r => setImmediate(r));
async function advance(to) {
  for (;;) {
    await tick(); await tick();
    const due = timers.filter(t => t.at <= to).sort((a, b) => a.at - b.at)[0];
    if (!due) break;
    timers = timers.filter(t => t !== due);
    now = due.at; due.fn();
  }
  now = to;
  await tick(); await tick();
}

function setup({ online, answerAt, audio = true }) {
  const msg = { textContent: '' }, btn = { disabled: false, textContent: '' };
  const node = { hidden: true, innerHTML: '', querySelector: s => (s === 'button' ? btn : msg) };
  let registered = 0;
  const active = {
    postMessage(data, [port]) {
      if (data.type !== 'md-public-cache' || answerAt == null) return;
      setTimeout(() => port.postMessage({ core: true, audio }), answerAt);
    },
  };
  const reg = Object.assign(new EventTarget(), { active, waiting: null });
  const sw = {
    addEventListener() {},
    getRegistration: async () => reg,
    register: async () => { registered++; return reg; },
    ready: Promise.resolve(reg),
  };
  Object.defineProperty(globalThis, 'navigator', { value: { serviceWorker: sw, onLine: online }, configurable: true });
  globalThis.document = { addEventListener() {}, getElementById: id => (id === 'offline' ? node : null) };
  globalThis.window = { caches: {}, addEventListener() {} };
  return { msg, btn, node, count: () => registered };
}

const { publicPage } = await import('../public/intro/public-page.js');

// 1) 연결된 상태에서 워커가 빠진 소리를 8초 동안 받은 뒤 답합니다.
{
  now = 0; timers = [];
  const t = setup({ online: true, answerAt: 8000 });
  publicPage();
  ok(t.node.hidden === false, '안내가 보임');
  ok(/시간표는 로그인 없이/.test(t.node.innerHTML) && /학생 계정으로 로그인/.test(t.node.innerHTML), '저장 전 시간표와 시험의 로그인 조건 구분');
  t.btn.onclick();
  await advance(6000);
  ok(t.btn.disabled, '6초에는 아직 기다리는 중');
  await advance(9000);
  ok(t.msg.textContent.startsWith('준비됐습니다'), '늦은 답도 받아 완료 표시: ' + t.msg.textContent);
  ok(/학생 계정.*실전 설정/.test(t.msg.textContent), '파일 저장과 로그인 상태를 구분');
  ok(!t.btn.disabled, '버튼 다시 사용 가능');
  ok(t.count() === 1, '연결되어 있으면 워커를 등록(갱신 확인)');
}

// 2) 오프라인이고 이전 워커가 답하지 못하면 5초 뒤 다른 창 안내를 보여 줍니다.
{
  now = 0; timers = [];
  const t = setup({ online: false, answerAt: null });
  publicPage();
  t.btn.onclick();
  await advance(5100);
  ok(t.msg.textContent.includes('다른 수능실전 창'), '오프라인 무응답 안내: ' + t.msg.textContent);
  ok(t.count() === 0, '오프라인이고 활성 워커가 있으면 다시 등록하지 않음');
  ok(timers.length === 0, '남은 타이머 없음');
}

// 방송 일부가 빠져도 화면 저장만으로 로그인까지 됐다고 안내하지 않습니다.
{
  now = 0; timers = [];
  const t = setup({ online: true, answerAt: 100, audio: false });
  publicPage();
  t.btn.onclick();
  await advance(1000);
  ok(/일부 소리.*학생 계정.*로그인/.test(t.msg.textContent), '일부 방송과 로그인 안내');
  ok(!t.btn.disabled && t.btn.textContent.includes('다시 받기'), '소리 다시 받기 가능');
}

console.log(fail ? `실패 ${fail}건` : '공개 페이지 오프라인 준비 확인 통과');
process.exit(fail ? 1 : 0);
