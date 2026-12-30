// 공개 시계에서 학생의 종이 채점으로 이어지는 실제 모바일·데스크톱 동선.
// 별도 Chromium 프로필과 가짜 로그인만 쓴다. 요청은 모두 가로채서 로컬 앱 또는 합성 응답만 제공한다.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { entryDocument } from '../hosting/pack.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost';
const html = entryDocument(readFileSync(path.join(root, 'index.html'), 'utf8'), 'web');
const handoff = 'md.paperClockGrade';
const clockUrl = key => base + '/?practice=' + key + '&omr=paper28&grade=clock#setup';
const start = Date.parse('2026-12-30T23:10:00+09:00');
const korea = { key: 'kor', start, used: 4800, sent: start + 4800000 };
const student = 'student-clock';
const browser = await chromium.launch({
  args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND']
});
after(() => browser.close());

function mockAccount({ id, kind, expired }) {
  if (location.pathname !== '/') return;
  window.addEventListener('storage', e => {
    if (window.delayDraftEvent && e.key === 'md.examRun') {
      window.changedElsewhere = true;
      e.stopImmediatePropagation();
    }
  });
  const key = 'sb-fixture-auth-token';
  const session = { user: { id, email: 'clock@example.invalid', user_metadata: { kind } } };
  const cached = JSON.parse(localStorage.getItem(key));
  let current = cached, notify;
  if (expired && !cached && !sessionStorage.getItem('fixture-expired')) {
    localStorage.setItem(key, JSON.stringify(session));
    sessionStorage.setItem('fixture-expired', '1');
  }
  function signIn() {
    current = session;
    localStorage.setItem(key, JSON.stringify(current));
    notify('SIGNED_IN', current);
    return { data: { user: current.user, session: current } };
  }
  const auth = {
    onAuthStateChange(fn) { notify = fn; },
    async getSession() {
      if (!current) localStorage.removeItem(key);
      notify('INITIAL_SESSION', current);
      return { data: { session: current } };
    },
    async signInWithPassword() { return signIn(); },
    async signUp({ options }) {
      if (options.data.kind !== kind) throw new Error('가입 종류가 다릅니다.');
      return signIn();
    }
  };
  window.clockClient = {
    auth,
    from() {
      return { data: [], select() { return this; }, eq() { return this; }, order() { return this; },
        range() { return this; }, maybeSingle() { return { data: null }; }, upsert() { return {}; } };
    }
  };
}

const check = (name, run, { width = 360, expired = false, kind = 'student' } = {}) => test(name, async () => {
  const ctx = await browser.newContext({
    viewport: { width, height: 820 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul',
    reducedMotion: 'reduce', serviceWorkers: 'block', hasTouch: width < 700
  });
  ctx.setDefaultTimeout(8000);
  const errors = [];
  try {
    ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
    await ctx.routeWebSocket('**/*', ws => { errors.push('예상하지 않은 소켓'); ws.close(); });
    const headers = { 'Access-Control-Allow-Origin': base };
    const js = body => ({ contentType: 'application/javascript', headers, body });
    await ctx.route('**/*', route => {
      const req = route.request(), url = new URL(req.url()), name = url.pathname;
      if (req.method() === 'GET') {
        if (url.href === 'https://esm.sh/@supabase/supabase-js@2')
          return route.fulfill(js('export const createClient = () => window.clockClient;'));
        if (url.href === 'https://fixture.invalid/auth/v1/settings')
          return route.fulfill({ headers, json: { external: {} } });
        if (url.origin === base) {
          if (name === '/js/config.js')
            return route.fulfill(js("export const CONFIG = { SUPABASE_URL:'https://fixture.invalid', SUPABASE_ANON_KEY:'fixture' };"));
          if (name === '/') return route.fulfill({ contentType: 'text/html', body: html });
          if (name === '/fixture.html') return route.fulfill({ contentType: 'text/html', body: '<title>검사용 빈 화면</title>' });
          // 일반 설정의 소리 미리 받기는 파일을 열지 않고 오프라인처럼 응답한다.
          if (/^\/sounds\/(page[1-4]|practice\/[\w-]+)\.mp3$/.test(name))
            return route.fulfill({ status:404, body:'' });
          const file = path.resolve(root, '.' + name);
          if (file.startsWith(root) && /\.(html|js|css|svg|webp|png|woff2)$/.test(file))
            return route.fulfill({ path: file });
        }
      }
      if (!['font', 'stylesheet', 'image'].includes(req.resourceType())) errors.push('허용되지 않은 요청 ' + req.method() + ' ' + url.origin);
      return route.abort();
    });
    await ctx.addInitScript(mockAccount, { id: student, kind, expired });
    const p = await ctx.newPage();
    await p.clock.setFixedTime(new Date(korea.sent + 600000));
    await run(p);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

const raw = (p, key) => p.evaluate(k => localStorage.getItem(k), key);
const draft = async p => JSON.parse(await raw(p, 'md.examRun'))?.run;
const records = async p => JSON.parse(await raw(p, 'md.records')) || [];
const transfer = p => p.evaluate(k => JSON.parse(sessionStorage.getItem(k)), handoff);
const view = (p, name) => p.waitForFunction(v => document.body.dataset.view === v && location.hash === '#' + v, name);
const ready = p => p.locator('#clock-grade').waitFor();

async function login(p, signup = false) {
  await view(p, 'account');
  await p.click(signup ? '#tab-up' : '#tab-in');
  await p.fill('#auth [name=email]', 'clock@example.invalid');
  await p.fill('#auth [name=pw]', 'fixture-only-123');
  if (signup) {
    await p.fill('#auth [name=pw2]', 'fixture-only-123');
    await p.check('#auth [name=agree]');
  }
  await p.press('#auth button[type=submit]', 'Enter');
}

// 나머지 검사는 타이머를 다시 돌리지 않고 사용자가 보낸 한 건만 같은 탭에 재현한다.
async function offer(p, key = 'kor', previous = null) {
  await p.goto(base + '/fixture.html');
  const used = ({ kor: 4800, math: 6000, lang2: 1800 })[key];
  const data = { key, start: korea.sent - used * 1000, used, sent: korea.sent };
  await p.evaluate(({ handoff, data, previous }) => {
    sessionStorage.setItem(handoff, JSON.stringify(data));
    if (previous !== null) localStorage.setItem('md.examRun', previous);
  }, { handoff, data, previous });
  await p.goto(clockUrl(key));
}

async function confirmPaper(p, key = 'kor') {
  await ready(p);
  await p.click('#clock-confirm');
  await view(p, 'score');
  await p.waitForSelector('#mine');
  const r = await draft(p);
  assert.equal(r.owner, student);
  assert.equal(r.mode, 'suneung');
  assert.equal(r.cfg.sys, 'y28');
  assert.equal(r.cfg.omr, 'paper');
  assert.equal(r.i, 1);
  assert.equal(r.queue.length, 1);
  assert.deepEqual(r.done, r.queue);
  assert.equal(r.done[0].key, key);
  assert.ok(r.done[0].recordId);
  assert.equal(await transfer(p), null);
  return r.done[0];
}

async function blockWrites(p, key) {
  await p.evaluate(k => {
    const put = Storage.prototype.setItem;
    window.deniedWrites = 0;
    window.allowWrites = () => { Storage.prototype.setItem = put; };
    Storage.prototype.setItem = function(name, value) {
      if (this === localStorage && name === k) {
        window.deniedWrites++;
        throw new DOMException('검사용 저장 실패', 'QuotaExceededError');
      }
      return put.call(this, name, value);
    };
  }, key);
}
async function restoreWrites(p) {
  await p.waitForFunction(() => window.deniedWrites > 0);
  await p.evaluate(() => window.allowWrites());
}

check('실제 시계 → 로그인 → 이튿날 이어 채점 → 오답은 1개, 원래 시험 시각은 그대로', async p => {
  await p.clock.setFixedTime(new Date(start));
  await p.goto(base + '/timer.html?subject=kor');
  await p.uncheck('#sound');
  await p.click('#start');
  await p.clock.setFixedTime(new Date(korea.sent));
  await p.waitForSelector('body[data-phase=done] #grade-clock');
  assert.equal(await transfer(p), null);
  await p.click('#grade-clock');
  await view(p, 'account');
  assert.equal(new URL(p.url()).search, '?practice=kor&omr=paper28&grade=clock');
  assert.deepEqual(await transfer(p), korea);
  assert.equal(await raw(p, handoff), null);
  await p.clock.setFixedTime(new Date(korea.sent + 600000));
  await p.reload();
  await login(p);
  await ready(p);
  const text = await p.innerText('#clock-grade');
  assert.match(text, /국어/);
  assert.match(text, /2026-12-30 23:10/);
  assert.match(text, /80분 0초/);
  assert.equal(await draft(p), undefined);
  assert.deepEqual(await records(p), []);
  const sess = await confirmPaper(p);
  assert.equal(sess.t0, start);
  assert.equal(sess.used, 4800);
  assert.equal(sess.endedAt, korea.sent);
  assert.equal(sess.examDay, '2026-12-30');
  assert.equal(new URL(p.url()).search, '');
  const answers = '2'.repeat(16) + '4' + '2'.repeat(28), key = '2'.repeat(45);
  await p.fill('#mine', answers);
  await p.fill('#paste', key);
  await p.fill('#ttl', '국어 연습');
  await p.click('#grade-later');
  await view(p, 'home');
  assert.deepEqual(await records(p), []);
  await p.clock.setFixedTime(new Date(korea.sent + 900000));
  await p.goto(base + '/#setup');
  await p.reload();
  await p.click('#resume');
  await p.waitForSelector('#grade-btn');
  assert.equal(await p.inputValue('#mine'), answers);
  assert.equal(await p.inputValue('#paste'), key);
  assert.equal(await p.inputValue('#ttl'), '국어 연습');
  assert.equal((await draft(p)).done[0].recordId, sess.recordId);

  // 성적표 기록에 실패해도 답안은 계속 입력할 수 있으며 같은 ID로 한 번만 남는다.
  await blockWrites(p, 'md.records');
  await p.click('#grade-btn');
  await restoreWrites(p);
  assert.deepEqual(await records(p), []);
  assert.equal((await draft(p)).done[0].recordId, sess.recordId);
  assert.equal(await p.inputValue('#mine'), answers);
  await p.click('#grade-btn');
  await p.waitForSelector('.scorebig');
  const rows = await records(p);
  assert.equal(rows.length, 1);
  const [r] = rows;
  assert.equal(r.id, sess.recordId);
  assert.equal(r.date, '2026-12-30');
  assert.equal(r.examAt, start);
  assert.equal(r.subject, '국어');
  assert.equal(r.title, '국어 연습');
  assert.equal(r.used, 4800);
  assert.equal(r.limit, 4800);
  assert.equal(r.right, 44);
  assert.equal(r.total, 45);
  assert.deepEqual(r.wrong, [{ q:17, a:'4', k:'2', s:false }]);
  assert.equal(r.qt, undefined);
  assert.equal(r.slow, undefined);
  assert.equal(await draft(p), undefined);
  await p.goto(base + '/#notes');
  await p.click('[data-st="open"]');
  const wrong = p.locator('.nlist .note');
  assert.equal(await wrong.count(), 1);
  assert.match(await wrong.getAttribute('aria-label'), /국어 17번/);

  // 과거 완료 버튼을 다시 눌렀을 때 같은 응시 시각을 중복으로 가져오지 않는다.
  await offer(p);
  await ready(p);
  assert.match(await p.innerText('#clock-grade'), /이미 채점/);
  assert.equal(await p.locator('#clock-confirm').count(), 0);
  await p.click('#clock-grade [data-go=records]');
  await view(p, 'records');
  assert.deepEqual(await records(p), rows);
});

check('답안 저장 공간 부족 시 같은 화면에서 재시도 · 수학 기출 단답형 복구', async p => {
  await offer(p, 'math');
  await login(p, true);
  await ready(p);
  const layout = '#clock-grade [name=mathLayout]';
  assert.equal(await p.inputValue(layout), 'sample28');
  await p.selectOption(layout, 'practice');
  const pending = await transfer(p), old = await raw(p, 'md.examRun');
  await blockWrites(p, 'md.examRun');
  await p.click('#clock-confirm');
  await p.waitForSelector('#clock-issue');
  await restoreWrites(p);
  assert.match(await p.innerText('#clock-issue'), /저장/);
  assert.equal(await raw(p, 'md.examRun'), old);
  assert.deepEqual(await transfer(p), pending);
  assert.equal(await p.inputValue(layout), 'practice');
  assert.deepEqual(await records(p), []);
  const s = await confirmPaper(p, 'math');
  assert.deepEqual(s.spec.short, [16,17,18,19,20,21,22,29,30]);
  await p.fill('#ttl', '수학 기출문제');
  await p.reload();
  await p.waitForSelector('#mine');
  assert.equal(await p.inputValue('#ttl'), '수학 기출문제');
  assert.deepEqual((await draft(p)).done[0].spec.short, s.spec.short);
}, { width:1280 });

check('만료된 로그인에서 학생 복귀 · 5교시 과목을 골라야 채점 가능', async p => {
  await offer(p, 'lang2');
  await login(p);
  await ready(p);
  await p.click('#clock-confirm');
  assert.equal(await draft(p), undefined);
  assert.equal((await transfer(p)).key, 'lang2');
  await p.selectOption('#clock-grade [name=lang2Choice]', '한문');
  assert.equal((await confirmPaper(p, 'lang2')).choice, '한문');
}, { expired:true });

check('이전 채점을 마치면 대기 중인 시험도 같은 탭에서 이어받을 수 있음', async p => {
  await offer(p);
  await login(p);
  const first = await confirmPaper(p);
  await p.fill('#mine', '2'.repeat(45));
  await p.fill('#paste', '2'.repeat(45));
  await p.click('#grade-later');
  await view(p, 'home');
  await offer(p, 'math');
  await p.click('#clock-resume');
  await p.click('#grade-btn');
  await p.waitForSelector('.scorebig');
  await p.click('#clock-return');
  const second = await confirmPaper(p, 'math');
  assert.notEqual(second.recordId, first.recordId);
  const rows = await records(p);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, first.recordId);
  assert.equal(rows[0].right, 45);
});

check('기존 미완료 종이 답안과 제목을 보존하고 해당 시험으로 복귀', async p => {
  await offer(p, 'math');
  await login(p);
  const first = await confirmPaper(p, 'math');
  assert.deepEqual(first.spec.short, [22,23,24,25,26,27,28,29,30]);
  await p.fill('#ttl', '기존 답안');
  await p.fill('#kt [data-m="22"]', '173');
  await p.click('#grade-later');
  await view(p, 'home');
  const previous = await raw(p, 'md.examRun');
  await offer(p);
  await ready(p);
  assert.equal(await p.locator('#clock-confirm').count(), 0);
  assert.equal(await raw(p, 'md.examRun'), previous);
  await p.click('#clock-resume');
  await p.waitForSelector('#mine');
  assert.equal(await p.inputValue('#ttl'), '기존 답안');
  assert.equal(await p.inputValue('#kt [data-m="22"]'), '173');
  assert.equal((await draft(p)).done[0].recordId, first.recordId);
  assert.deepEqual(await records(p), []);
});

check('현재 시험의 화면 OMR과 수학 단답형 답안을 우선 보존', async p => {
  const t0 = korea.sent + 1000;
  const active = {
    mode:'suneung', owner:student, i:0, done:[],
    cfg:{ sys:'y28', scope:'one', subject:'math', omr:'digital', mathLayout:'sample28', voice:'off', noise:'off' },
    queue:[{ key:'math', title:'수학', t0, recordId:'active-math', marks:{ 1:[3], '22_0':[1], '22_1':[7], '22_2':[3] } }]
  };
  const previous = JSON.stringify({ at:t0 + 60000, run:active });
  await offer(p, 'kor', previous);
  await login(p);
  await p.waitForSelector('#clock-resume');
  assert.equal(await p.locator('#clock-confirm').count(), 0);
  assert.equal(await raw(p, 'md.examRun'), previous);
  await p.click('#clock-cancel');
  await p.waitForSelector('#resume');
  assert.equal(await raw(p, 'md.examRun'), previous);
  assert.equal(await transfer(p), null);
  await p.click('#resume');
  await view(p, 'exam');
  for (const [q, [v]] of Object.entries(active.queue[0].marks)) {
    const bubble = p.locator('#omr .b[data-q="' + q + '"][data-v="' + v + '"]');
    assert.equal(await bubble.getAttribute('aria-pressed'), 'true');
  }
  assert.equal((await draft(p)).queue[0].t0, t0);
  assert.deepEqual(await records(p), []);
});

check('다른 탭이 먼저 답안을 쓴 뒤 알림이 늦어도 새 답안을 덮지 않음', async p => {
  await offer(p);
  await login(p);
  await ready(p);
  // 이벤트가 아직 전달되지 않은 순간을 재현한다. 저장소 자체는 두 탭이 공유한다.
  await p.evaluate(() => { window.delayDraftEvent = true; });
  const other = await p.context().newPage();
  await other.clock.setFixedTime(new Date(korea.sent + 600000));
  await offer(other, 'math');
  const first = await confirmPaper(other, 'math');
  await other.fill('#ttl', '먼저 입력한 시험');
  await p.waitForFunction(() => window.changedElsewhere);
  const previous = await raw(other, 'md.examRun');
  await p.click('#clock-confirm');
  await p.waitForSelector('#clock-issue');
  assert.equal(await raw(p, 'md.examRun'), previous);
  assert.deepEqual(await transfer(p), korea);
  assert.deepEqual(await records(p), []);
  await p.reload();
  await p.waitForSelector('#clock-resume');
  assert.equal(await p.locator('#clock-confirm').count(), 0);
  assert.equal((await draft(p)).done[0].recordId, first.recordId);
  assert.equal(await other.inputValue('#ttl'), '먼저 입력한 시험');
}, { width:1280 });

check('읽을 수 없는 이전 답안은 교체하지 않음 · 취소 후 일반 시험 설정', async p => {
  const broken = '{"at":1,"run":';
  await offer(p, 'kor', broken);
  await login(p);
  await ready(p);
  assert.equal(await p.locator('#clock-confirm').count(), 0);
  assert.equal(await raw(p, 'md.examRun'), broken);
  await p.click('#clock-cancel');
  await p.waitForSelector('#f');
  assert.equal(await transfer(p), null);
  assert.equal(await raw(p, 'md.examRun'), broken);
  assert.equal(new URL(p.url()).search, '');
  assert.deepEqual(await records(p), []);
});

check('확인 중 성적 원본을 읽지 못하면 채점 초안으로 넘어가지 않음', async p => {
  await offer(p);
  await login(p);
  await ready(p);
  const unreadable = '[{"id":"미완성"';
  await p.evaluate(row => localStorage.setItem('md.records', row), unreadable);
  await p.click('#clock-confirm');
  await p.waitForSelector('#clock-issue');
  assert.equal(await draft(p), undefined);
  assert.equal(await raw(p, 'md.records'), unreadable);
  assert.deepEqual(await transfer(p), korea);
});

check('학원 계정은 학생의 성적과 채점 초안을 만들지 않음', async p => {
  await offer(p);
  await login(p);
  await view(p, 'academy');
  assert.equal(await p.locator('#clock-grade').count(), 0);
  assert.equal(await draft(p), undefined);
  assert.deepEqual(await records(p), []);
}, { kind:'academy' });
