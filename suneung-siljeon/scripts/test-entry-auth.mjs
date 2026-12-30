// node scripts/test-entry-auth.mjs
// 실제 앱에서 인증 직전·직후의 이동을 확인합니다. 계정 서버, 메일, 외부 요청은 쓰지 않습니다.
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
const practice = '?practice=tam1&omr=transfer#setup';
const sdk = 'https://esm.sh/@supabase/supabase-js@2';
const config = "export const CONFIG = { SUPABASE_URL: 'https://fixture.invalid', SUPABASE_ANON_KEY: 'fake' };";
const script = body => ({ contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': base }, body });

// 저장된 세션, 서버에서 확인된 세션, INITIAL_SESSION 통지 순서를 각각 바꿔 봅니다.
function fixture({ cached, session, eventFirst, login = 'student', pending, worker }) {
  if (worker) {
    const sw = new EventTarget(), reg = { update: async () => {} };
    sw.controller = {};
    sw.register = async () => reg;
    window.upgrade = { req: [], reg, sw };
    Object.defineProperty(navigator, 'serviceWorker', { value: sw });
  }
  const key = 'sb-fixture-auth-token';
  const user = kind => ({ id: 'test-' + kind, email: 'demo@example.invalid', user_metadata: { kind } });
  const saved = kind => kind ? { user: user(kind) } : null;
  if (cached) localStorage.setItem(key, JSON.stringify(saved(cached)));
  let current, listener;
  const calls = [];
  function persist(kind) {
    current = saved(kind);
    if (current) localStorage.setItem(key, JSON.stringify(current));
    else localStorage.removeItem(key);
  }
  function send(event, kind) { persist(kind); listener(event, current); }
  const auth = {
    onAuthStateChange(fn) { listener = fn; },
    async getSession() {
      if (current === undefined) {
        persist(session);
        const notify = () => {
          listener('INITIAL_SESSION', current);
          // 앱이 인증 이벤트 직후 예약한 화면 갱신까지 기다립니다.
          setTimeout(() => { window.mock.ready = true; }, 0);
        };
        if (eventFirst) notify(); else setTimeout(notify, 0);
      }
      return { data: { session: current } };
    },
    async signInWithPassword({ email }) {
      calls.push('login');
      if (email === 'unverified@example.invalid') return { error: { message: 'Email not confirmed' } };
      if (email === 'wrong@example.invalid') return { error: { message: 'Invalid login credentials' } };
      send('SIGNED_IN', login);
      return { data: { session: current } };
    },
    async signUp({ options }) {
      const kind = options.data.kind;
      calls.push('signup:' + kind);
      if (!pending) send('SIGNED_IN', kind);
      return { data: { user: user(kind), session: pending ? null : current } };
    },
    async resend() { calls.push('resend'); return {}; },
    async resetPasswordForEmail() { calls.push('reset'); return {}; },
    async updateUser() { calls.push('update'); return { data: current }; },
    async signOut() { calls.push('logout'); send('SIGNED_OUT'); }
  };
  function from() {
    return { data: [], select() { return this; }, eq() { return this; }, order() { return this; },
      range() { return this; }, maybeSingle() { return { data: null }; }, upsert() { return {}; } };
  }
  window.mock = { client: { auth, from }, send, calls };
}

const browser = await chromium.launch({
  args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND']
});
after(() => browser.close());
const check = (label, route, options, run) => test(label, async () => {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: options.motion ? 'no-preference' : 'reduce' });
  const errors = [];
  ctx.setDefaultTimeout(5000);
  ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  try {
    await ctx.routeWebSocket('**/*', ws => ws.close());
    // 허용한 로컬 정적 파일과 가짜 모듈만 응답합니다. 네트워크로 넘기는 요청은 없습니다.
    await ctx.route('**/*', r => {
      const req = r.request(), get = req.method() === 'GET', { origin, pathname } = new URL(req.url());
      if (get && req.url() === sdk) return r.fulfill(script('export const createClient = () => window.mock.client;'));
      if (get && req.url() === 'https://fixture.invalid/auth/v1/settings') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ external: {} }) });
      if (!get || origin !== base) {
        if (!['stylesheet', 'font'].includes(req.resourceType())) errors.push('차단한 요청 ' + req.method() + ' ' + origin);
        return r.abort();
      }
      if (pathname === '/js/config.js') return r.fulfill(script(config));
      const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
      if (!file.startsWith(root) || !/\.(html|css|js)$/.test(file)) return r.abort();
      if (pathname === '/' && options.build) return r.fulfill({
        contentType: 'text/html', body: entryDocument(readFileSync(file, 'utf8'), options.build)
      });
      return r.fulfill({ path: file });
    });
    const p = await ctx.newPage();
    await p.addInitScript(fixture, options);
    if (options.motion) await p.addInitScript(() => {
      window.rises = [];
      document.addEventListener('animationstart', e => {
        if (e.animationName === 'mdRise' && e.target.parentElement?.id === 'app') window.rises.push(document.body.dataset.view);
      });
    });
    await p.goto(base + '/' + route);
    await p.waitForFunction(() => window.mock?.ready);
    await run(p);
    assert.deepEqual(errors, [], label);
  } finally { await ctx.close(); }
});

const email = 'demo@example.invalid', pw = 'local-test-only';
const calls = p => p.evaluate(() => window.mock.calls);
const signal = (p, event, kind) => p.evaluate(([e, k]) => {
  window.mock.send(e, k);
  return new Promise(resolve => setTimeout(resolve, 0));
}, [event, kind]);
const view = (p, name) => p.waitForFunction(v => document.body.dataset.view === v && location.hash === '#' + v, name);
const selected = p => p.locator('#auth [aria-selected=true]').getAttribute('data-mode');
for (const build of ['web','netlify']) {
  check(build + ' · 가입을 마치지 않았다면 다음 방문에도 공개 체험으로', '#account', { build }, async p => {
    await p.goto(base + '/intro.html');
    await p.click('.actions [href="./#setup"]');
    await view(p, 'account');
    assert.equal(await p.evaluate(() => localStorage.getItem('md.seenWelcome')), null);
    const tab = await p.context().newPage();
    await tab.addInitScript(fixture, {});
    for (const previous of [false, true]) {
      if (previous) await p.evaluate(() => {
        localStorage.setItem('md.seenWelcome', 'true');
        localStorage.setItem('md.records', '[]');
      });
      await tab.goto(base + '/');
      await tab.waitForURL('**/intro.html');
      await tab.waitForSelector('a[href="paper-trial.html"]');
      assert.equal(await tab.locator('#auth').count(), 0);
    }
    await tab.goto(base + '/?practice=kor&omr=pdf#setup');
    await view(tab, 'account');
    assert.equal(new URL(tab.url()).search, '?practice=kor&omr=pdf');
    await tab.goto(base + '/?auth=login#home');
    await view(tab, 'account');
    assert.equal(await selected(tab), 'in');
    await tab.goto(base + '/?code=fixture');
    assert.equal(new URL(tab.url()).pathname, '/');
  });
}
for (const kind of ['student','academy']) {
  check(kind + ' · 체험 클릭 없이도 로그인한 계정은 학습 홈으로 복귀', '#home',
    { build:'web', cached:kind, session:kind }, async p => {
      await p.waitForFunction(() => 'md.owner' in localStorage);
      await p.evaluate(() => {
        localStorage.removeItem('md.seenWelcome');
        localStorage.removeItem('md.records');
      });
      await p.goto(base + '/');
      await p.waitForSelector('body[data-view=' + (kind === 'student' ? 'home' : 'academy') + ']');
      assert.equal(new URL(p.url()).pathname, '/');
    });
}
check('저장된 로그인 확인 전후에 홈을 통째로 숨기지 않음', '#home', {
  cached: 'student', session: 'student', motion: true
}, async p => {
  await view(p, 'home');
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  assert.deepEqual(await p.evaluate(() => window.rises), []);
  assert.equal(await p.locator('#app.enter').count(), 0);
  await p.evaluate(async () => (await import('/js/core/router.js')).render('home'));
  assert.equal(await p.locator('#app.enter').count(), 0);
});

check('느린 로그인에서도 메뉴와 배경이 바뀌지 않고 간편 로그인 추가 시 입력칸이 고정됨', '?auth=login#home', { motion: true, build: 'web' }, async p => {
  p.setDefaultTimeout(15000);
  for (const [width, colorScheme, preference, route] of [
    [360, 'light', 'dark', '?auth=login#home'], [768, 'dark', 'light', '#account'], [1280, 'light', 'auto', '#setup'],
    [360, 'dark', 'auto', '?practice=kor#setup'], [768, 'light', 'auto', '#workbook']
  ]) {
    await p.setViewportSize({ width, height: 850 });
    await p.emulateMedia({ colorScheme });
    await p.evaluate(t => localStorage.setItem('md.theme', JSON.stringify(t)), preference);
    let release, show;
    const start = new Promise(r => { release = r; });
    const social = new Promise(r => { show = r; });
    await p.route('**/js/main.js', async route => { await start; await route.fallback(); }, { times: 1 });
    await p.route('https://fixture.invalid/auth/v1/settings', async route => {
      await social;
      await route.fulfill({ json: { external: { google: true, kakao: true } }, headers: { 'Access-Control-Allow-Origin': base } });
    }, { times: 1 });
    const target = new URL('/' + route, base);
    target.searchParams.set('width', width);
    await p.goto(target.href, { waitUntil: 'commit' });
    try {
      await p.locator('#boot .access-name').waitFor();
      const header = await p.locator('#boot .access-name').boundingBox();
      const color = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
      const initial = await color();
      assert.equal(await p.locator('#tabs').isVisible(), false);
      release();
      await p.waitForSelector('#auth');
      assert.equal(await color(), initial);
      assert.equal(await p.locator('#boot').isVisible(), false);
      const rendered = await p.locator('#app .access-name').boundingBox();
      assert.ok(Math.abs(rendered.x - header.x) <= 1 && Math.abs(rendered.y - header.y) <= 1);
      const email = p.locator('#auth [name=email]');
      const position = await email.boundingBox();
      show();
      await p.waitForSelector('[data-social]');
      assert.ok(Math.abs((await email.boundingBox()).y - position.y) <= 1, width + 'px');
    } finally { release(); show(); }
  }
});
for (const [build, route] of [['web', '#welcome'], ['netlify', '#acdemo'], ['preview', '#setup']]) {
  check(build + ' ' + route + '에서 로그인 로고를 미리 노출하지 않음', route, { build }, async p => {
    assert.equal(await p.locator('html[data-auth-start]').count(), 0);
  });
}
check('같은 기기의 학생이 다시 들어오면 시험 설정이 바로 열림', '#home', {
  build: 'web', cached: 'student', session: 'student'
}, async p => {
  await p.waitForFunction(() => 'md.owner' in localStorage);
  await p.goto(base + '/?practice=kor#setup');
  await view(p, 'setup');
  assert.equal(await p.locator('html[data-auth-start]').count(), 0);
});
async function submit(p, signup = false, address = email) {
  await p.fill('#auth [name=email]', address);
  await p.fill('#auth [name=pw]', pw);
  if (signup) { await p.fill('[name=pw2]', pw); await p.check('[name=agree]'); }
  await p.press('#auth button[type=submit]', 'Enter');
}
async function transfer(p) {
  await view(p, 'setup');
  assert.deepEqual(await p.locator('#f').evaluate(f =>
    ['sys', 'scope', 'subject', 'omr'].map(k => f.elements[k].value)), ['y28', 'one', 'tam1', 'digital']);
  assert.equal(new URL(p.url()).search, '', '사용한 과목과 옮기기 옵션은 주소에서 제거');
}

check('계정 입력 중에는 버전을 유지하고, 이동할 때 대기하던 워커를 먼저 활성화', '#account', { worker: true }, async p => {
  await p.fill('#auth [name=email]', email);
  const allowed = () => p.evaluate(() => new Promise(resolve => {
    const pipe = new MessageChannel();
    pipe.port1.onmessage = e => { pipe.port1.close(); resolve(e.data); };
    window.upgrade.sw.dispatchEvent(new MessageEvent('message', { data: { type: 'md-update-ready' }, ports: [pipe.port2] }));
  }));
  assert.equal(await allowed(), false);
  await p.evaluate(() => {
    const { reg, req, sw } = window.upgrade;
    reg.waiting = { postMessage: e => req.push(e.type) };
    sw.dispatchEvent(new MessageEvent('message', { data: { type: 'md-updated' } }));
  });
  assert.equal(await p.inputValue('#auth [name=email]'), email);
  await p.fill('#auth [name=email]', '');
  assert.equal(await allowed(), true);
  await p.evaluate(() => { location.hash = 'welcome'; });
  await view(p, 'welcome');
  assert.ok(await p.evaluate(() => window.upgrade.req.includes('md-check-update')));
  assert.equal(await p.evaluate(() => sessionStorage.getItem('md.reloadAt')), null);
});

check('공개 소개는 로그인 없이 열림', '#welcome', {}, async p => {
  await view(p, 'welcome');
  assert.equal(await p.locator('#auth').count(), 0);
  await p.locator('#app [data-go=setup]').first().click();
  await view(p, 'account');
  await p.waitForSelector('body.guest #auth');
});
check('가입 폼 오류·초점, 비밀번호 표시, 탭 키보드 이동', '#account', {}, async p => {
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(await selected(p), 'up');
  const invalid = async (field, text) => {
    await p.press('#auth [type=submit]', 'Enter');
    assert.match(await p.innerText('#autherr'), text);
    assert.equal(await p.evaluate(() => document.activeElement.name), field);
  };
  await invalid('email', /이메일/);
  await p.fill('[name=email]', email);
  await invalid('pw', /8자/);
  await p.fill('[name=pw]', pw);
  await invalid('pw2', /확인/);
  await p.fill('[name=pw2]', pw);
  await invalid('agree', /약관/);
  await p.press('[data-password=pw]', 'Enter');
  assert.equal(await p.getAttribute('[name=pw]', 'type'), 'text');
  await p.press('[data-password=pw]', 'Space');
  assert.equal(await p.getAttribute('[data-password=pw]', 'aria-pressed'), 'false');
  await p.press('#tab-up', 'ArrowRight');
  assert.equal(await selected(p), 'in');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'tab-in');
  assert.equal(await p.inputValue('[name=email]'), email);
  assert.equal(await p.inputValue('[name=pw]'), '');
  await p.press('#tab-in', 'Home');
  assert.equal(await selected(p), 'up');
  assert.deepEqual(await calls(p), []);
});
check('로그인 실패 후 재시도와 명시적 로그아웃', '?auth=login#home', {}, async p => {
  assert.equal(await selected(p), 'in');
  await p.click('#reset');
  assert.deepEqual(await calls(p), []);
  await submit(p, false, 'wrong@example.invalid');
  assert.match(await p.innerText('#autherr'), /맞지 않습니다/);
  await submit(p);
  await view(p, 'home');
  await p.evaluate(() => { location.hash = 'account'; });
  await p.click('#logout');
  await p.click('.dlg [data-a="1"]');
  await p.waitForSelector('body.guest #auth');
  assert.equal(await selected(p), 'in');
  assert.deepEqual(await calls(p), ['login', 'login', 'logout']);
});
for (const signup of [false, true]) check((signup ? '즉시 가입' : '로그인') + ' 후 통합사회 옮기기', practice, {}, async p => {
  assert.match(await p.innerText('#auth'), /통합사회/);
  if (!signup) await p.click('#tab-in');
  await submit(p, signup);
  await transfer(p);
  await p.selectOption('[name=omr]', 'digital');
  await signal(p, 'SIGNED_IN', 'student');
  assert.equal(await p.inputValue('[name=omr]'), 'digital', '같은 계정 이벤트가 사용자의 변경을 덮어씀');
});
check('비회원 PDF에서 로그인하면 국어 한 교시와 화면 OMR을 고르고 원본 선택을 요청', '?practice=kor&omr=pdf#setup', {}, async p => {
  assert.match(await p.innerText('#auth'), /2028 국어 PDF 연습/);
  assert.equal(await p.textContent('.access-poster h2'), '국어 모의고사');
  assert.equal(await p.getAttribute('.access-sample','href'), 'paper-trial.html');
  assert.match(await p.textContent('.access-example'), /08:40[\s\S]*10:00[\s\S]*45문항 · 80분/);
  await p.click('#tab-in');
  await submit(p);
  await view(p, 'setup');
  assert.deepEqual(await p.locator('#f').evaluate(f =>
    ['sys', 'scope', 'subject', 'omr'].map(k => f.elements[k].value)), ['y28', 'one', 'kor', 'digital']);
  assert.equal(new URL(p.url()).search, '');
  assert.ok(await p.isVisible('#timed-paper[open] [data-pdf-on]'));
  assert.match(await p.innerText('[data-pdf-prep]'), /PDF를 다시 선택/);
  assert.equal(await p.inputValue('#timed-paper input[type=file]'), '');
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-pdf-pick]')]);
  assert.equal(chooser.isMultiple(), false);
  await chooser.setFiles([]);
  assert.deepEqual(await calls(p), ['login']);
});
check('시계에서 통합과학 채점을 고르면 가입과 로그인 모두 같은 과목 안내', '?practice=tam2&omr=paper28&grade=clock#setup', {}, async p => {
  for (const tab of ['#tab-up', '#tab-in']) {
    await p.click(tab);
    assert.match(await p.innerText('#auth'), /통합과학 답안/);
    assert.equal(await p.textContent('.access-poster h2'), '방금 푼 시험 채점');
    assert.match(await p.textContent('.access-example'), /통합과학[\s\S]*25문항/);
    assert.doesNotMatch(await p.textContent('.access-poster'), /1교시 국어|08:40/);
  }
  assert.deepEqual(await calls(p), []);
});
// 인쇄용 답안지는 같은 체제와 과목으로 한 번만 열고 이 기기의 기존 선택은 바꾸지 않습니다.
for (const [year, key, name, options] of [
  ['27', 'lang2', '제2외국어/한문', { cached: 'student' }],
  ['27', 'tam1', '탐구 제1선택', {}],
  ['28', 'math', '수학', {}],
  ['28', 'tam2', '통합과학', { session: 'student' }],
]) check('인쇄 후 종이 연습 ' + year + ' ' + name, `?practice=${key}&omr=paper${year}#setup`, options, async p => {
  if (!options.session) {
    await p.waitForSelector('body.guest #auth');
    assert.ok((await p.innerText('#auth')).includes('20' + year + ' ' + name + ' 종이 연습'));
    await p.click('#tab-in'); await submit(p);
  }
  await view(p, 'setup');
  assert.deepEqual(await p.locator('#f').evaluate(f =>
    ['sys', 'scope', 'subject', 'omr'].map(k => f.elements[k].value)), ['y' + year, 'one', key, 'paper']);
  if (key === 'math') assert.equal(await p.inputValue('[name=mathLayout]'), 'sample28');
  assert.equal(new URL(p.url()).search, '');
  assert.equal(await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('suneung-siljeon-omr-choice-'))), false);
  await signal(p, 'SIGNED_IN', 'student');
  assert.equal(await p.inputValue('[name=omr]'), 'paper');
  await p.evaluate(() => { location.hash = 'home'; });
  await view(p, 'home');
  await p.evaluate(() => { location.hash = 'setup'; });
  await view(p, 'setup');
  assert.equal(await p.inputValue('[name=omr]'), 'digital');
});
check('여러 과목 시간표에 잘못 붙은 종이 설정은 무시', '?practice=fourth&omr=paper27&start=now#setup', { session: 'student' }, async p => {
  await view(p, 'setup');
  assert.deepEqual(await p.locator('#f').evaluate(f =>
    ['sys', 'scope', 'omr'].map(k => f.elements[k].value)), ['y28', 'fourth', 'digital']);
});
check('공개 시간표의 연습 시각은 로그인 후에도 유지', '?practice=fourth&start=23%3A30#setup', {}, async p => {
  await p.click('#tab-in'); await submit(p); await view(p, 'setup');
  assert.equal(await p.inputValue('[name=scope]'), 'fourth');
  assert.equal(await p.inputValue('[name=real]'), 'custom');
  assert.equal(await p.inputValue('[name=customStart]'), '23:30');
  assert.match(await p.textContent('#exam-schedule'), /다음 날 01:50/);
  assert.equal(new URL(p.url()).search, '');
  await p.selectOption('[name=real]', '0'); assert.ok(await p.isHidden('#custom-start'));
});
check('지금부터 연습은 로그인 후에도 직접 시작', '?practice=fourth&start=now#setup', {}, async p => {
  await p.click('#tab-in'); await submit(p); await view(p, 'setup');
  assert.equal(await p.inputValue('[name=scope]'), 'fourth');
  assert.equal(await p.inputValue('[name=real]'), '0');
  assert.ok(await p.isHidden('#custom-start'));
  assert.match(await p.textContent('#exam-schedule'), /직접 시작/);
  assert.equal(new URL(p.url()).search, '');
});
check('인증 메일 대기·재발송 후 같은 탭 복귀와 외부 로그아웃', practice, { pending: true }, async p => {
  const hasFormStyle = () => p.evaluate(() => document.body.classList.contains('auth-entry'));
  assert.equal(await hasFormStyle(), true);
  await submit(p, true);
  await p.click('#resend');
  assert.equal(await hasFormStyle(), false, '인증 대기 화면에는 가입 폼 전용 스타일을 해제');
  assert.match(await p.innerText('#mail-status'), /다시 보냈습니다/);
  assert.deepEqual(await calls(p), ['signup:student', 'resend']);
  await view(p, 'account');
  await signal(p, 'SIGNED_IN', 'student');
  await transfer(p);
  await signal(p, 'SIGNED_OUT');
  await view(p, 'account');
  assert.equal(await p.locator('#resend').count(), 0, '이전 가입자의 인증 메일 대기가 남음');
  assert.equal(await p.inputValue('body.guest #auth [name=email]'), '');
  assert.equal(await hasFormStyle(), true, '로그아웃하면 비회원 폼 전용 스타일 복원');
  await signal(p, 'SIGNED_IN', 'academy');
  await view(p, 'academy');
  await p.waitForSelector('.achero'); // 학원 화면 모듈은 열 때 받습니다.
});
check('다른 기기에서 메일 확인 후 로그인하면 고른 시험으로 복귀', practice, { pending: true }, async p => {
  await p.setViewportSize({ width: 320, height: 568 });
  await submit(p, true);
  assert.match(await p.innerText('.auth-card'), /2028 통합사회 연습/);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await p.evaluate(() => document.activeElement.tagName), 'H1');
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.deepEqual(await calls(p), ['signup:student']);
  await p.press('#verified-login', 'Enter');
  assert.equal(await selected(p), 'in');
  assert.equal(await p.inputValue('#auth [name=email]'), email);
  assert.equal(await p.inputValue('#auth [name=pw]'), '');
  assert.equal(await p.evaluate(() => document.activeElement.name), 'pw');
  await p.fill('#auth [name=pw]', pw);
  await p.press('#auth [name=pw]', 'Enter');
  await transfer(p);
  assert.deepEqual(await calls(p), ['signup:student', 'login']);
});
check('등록 메일 변경 시 직접 고른 학원 계정만 유지', '#account', { pending: true }, async p => {
  await p.check('[name=kind][value=academy]');
  await submit(p, true);
  assert.match(await p.innerText('.auth-card'), /학원 관리/);
  await p.click('#back');
  assert.equal(await selected(p), 'up');
  assert.ok(await p.isChecked('[name=kind][value=academy]'));
  for (const name of ['email', 'pw', 'pw2']) assert.equal(await p.inputValue('[name=' + name + ']'), '');
  assert.ok(!await p.isChecked('[name=agree]'));
  assert.equal(await p.evaluate(() => document.activeElement.name), 'email');
  assert.deepEqual(await calls(p), ['signup:academy']);
});
check('미인증 로그인에서도 이메일을 바꿀 수 있음', '?auth=login#home', {}, async p => {
  await submit(p, false, 'unverified@example.invalid');
  await p.click('#back');
  assert.equal(await selected(p), 'in');
  assert.equal(await p.inputValue('[name=email]'), '');
  await submit(p);
  await view(p, 'home');
  assert.deepEqual(await calls(p), ['login', 'login']);
});
check('복구는 실전 진입보다 먼저 처리', practice, {}, async p => {
  await p.setViewportSize({ width: 820, height: 1180 });
  await p.click('#tab-in');
  await p.fill('[name=email]', email);
  await p.click('#reset');
  await signal(p, 'PASSWORD_RECOVERY', 'student');
  await p.fill('#newpw [name=pw]', pw);
  await p.fill('#newpw [name=pw2]', pw + '2');
  await p.press('#newpw [name=pw2]', 'Enter');
  assert.match(await p.innerText('#autherr'), /확인/);
  await p.fill('#newpw [name=pw2]', pw);
  await p.press('#newpw [name=pw2]', 'Enter');
  await view(p, 'home');
  assert.deepEqual(await calls(p), ['reset', 'update']);
});
check('복구 중 세션 종료 시 비밀번호 변경 화면 해제', '#account', {}, async p => {
  await signal(p, 'PASSWORD_RECOVERY', 'student');
  await p.waitForSelector('#newpw');
  await signal(p, 'SIGNED_OUT');
  assert.equal(await p.locator('body.guest #auth').count(), 1);
});
check('예시 리포트에서 가입하면 예시 정보 없이 학원용으로 이동', '?demo=parent&ref=lesson#acdemo', {}, async p => {
  await p.locator('[data-pr]').first().click();
  await p.fill('#acnote', '시범 상담문만');
  await p.click('#acdemoback');
  await view(p, 'account');
  assert.ok(await p.isChecked('[name=kind][value=academy]'));
  assert.equal(await p.inputValue('#auth [name=name]'), '');
  assert.equal(new URL(p.url()).search, '?ref=lesson');
  await submit(p, true);
  await view(p, 'academy');
  await p.waitForSelector('.achero');
  assert.deepEqual(await calls(p), ['signup:academy']);
  assert.ok(await p.evaluate(() => !/시범 상담문만|demo-s\d|예시 학원/.test(JSON.stringify([localStorage, sessionStorage]))));
});
check('예시 반 복귀 시 재시도 후에도 같은 계정의 입력만 복원', '#academy', { session: 'academy' }, async p => {
  const fields = ['#acnew [name=n]', '#acnew [name=m]', '#acjoin [name=c]'];
  const draft = ['시범 등록 학원', '시범 강사', 'ABCD2345'];
  const nextList = mode => p.evaluate(mode => {
    const client = window.mock.client, from = client.from;
    client.from = table => {
      const query = from(table);
      if (table === 'ac_members') {
        client.from = from;
        if (mode === 'offline') query.error = { message: 'Failed to fetch' };
        else query.eq = () => new Promise(resolve => { window.finishMembers = resolve; });
      }
      return query;
    };
  }, mode);
  for (const [i, selector] of fields.entries()) await p.fill(selector, draft[i]);
  await p.click('[data-demo]');
  await nextList('offline');
  await p.click('#acdemoback');
  await p.click('#acre');
  for (const [i, selector] of fields.entries()) assert.equal(await p.inputValue(selector), draft[i]);
  assert.ok(await p.evaluate(values => values.every(v => !JSON.stringify([localStorage, sessionStorage]).includes(v)), draft));
  await p.click('[data-demo]');
  await nextList('late');
  await p.click('#acdemoback');
  await p.waitForFunction(() => !!window.finishMembers);
  await signal(p, 'SIGNED_OUT', null);
  await view(p, 'account');
  await signal(p, 'SIGNED_IN', 'academy');
  await p.fill(fields[0], '다시 로그인한 뒤의 입력');
  await p.evaluate(() => { window.finishMembers({ data: [] }); return new Promise(done => setTimeout(done, 0)); });
  assert.equal(await p.inputValue(fields[0]), '다시 로그인한 뒤의 입력');
  assert.notEqual(await p.inputValue(fields[1]), draft[1]);
  assert.equal(await p.inputValue(fields[2]), '');
});
check('학부모 리포트의 늦은 공유 응답이 화면 종료와 재로그인 뒤 남지 않음', '#academy', { session: 'academy' }, async p => {
  await p.waitForSelector('#acnew');
  await p.evaluate(async () => {
    const { demoClass } = await import('/js/domain/academy-demo.js');
    const { parentOne, parentListHtml } = await import('/js/views/academy-parent.js');
    const { org, cls, roster, data } = demoClass();
    // 합성 자료로 실제 반 화면 경로를 검증합니다. 공유 창을 열거나 메시지를 전송하지 않습니다.
    Object.defineProperty(navigator, 'share', { value: () => new Promise(done => { window.endShare = done; }) });
    window.openReport = i => parentOne({ org, cls, teacher: '' }, roster[i], data, () => {
      document.querySelector('#app').innerHTML = parentListHtml(roster, data);
    }, roster);
    window.openedCount = () => {
      const list = document.createElement('div');
      list.innerHTML = parentListHtml(roster, data);
      return list.querySelectorAll('.acsent').length;
    };
  });
  const share = async i => { await p.evaluate(n => window.openReport(n), i); await p.click('#acshare'); };
  const opened = () => p.evaluate(() => window.openedCount());
  await share(0);
  await p.evaluate(() => window.endShare());
  await p.click('#acback');
  assert.equal(await opened(), 1);
  await share(1);
  await p.click('#acback');
  await p.evaluate(() => window.endShare());
  assert.equal(await opened(), 1);
  await share(2);
  await signal(p, 'SIGNED_OUT', null);
  await view(p, 'account');
  assert.equal(await opened(), 0);
  await signal(p, 'SIGNED_IN', 'academy');
  await p.waitForSelector('#acnew');
  await p.evaluate(() => window.endShare());
  assert.equal(await opened(), 0);
});
check('학원 가입 시 학원 계정 선택과 학생 화면 제한', '#academy', {}, async p => {
  assert.ok(await p.isChecked('[name=kind][value=academy]'));
  await submit(p, true);
  await view(p, 'academy');
  await p.waitForSelector('.achero');
  await p.evaluate(() => { location.hash = 'setup'; });
  await view(p, 'academy');
  assert.deepEqual(await calls(p), ['signup:academy']);
});
for (const width of [360, 768, 1280]) check('학원 안내를 다녀와 새로고침해도 학원으로 가입 ' + width, '#academy', {}, async p => {
  await p.setViewportSize({ width, height: 850 });
  const guide = p.locator('.access-demo:visible, .access-sample:visible');
  const verify = async () => {
    await view(p, 'account');
    assert.ok(await p.isChecked('[name=kind][value=academy]'));
    assert.match(await p.innerText('[data-student]'), /학원 계정/);
    assert.equal(await p.getAttribute('[name=name]', 'placeholder'), '학부모 안내문에 쓸 이름');
    assert.equal(await guide.getAttribute('href'), 'academy.html');
    assert.equal(await p.textContent('.access-poster h2'), '우리 반 채점하기');
    assert.equal(p.url(), base + '/#account');
    assert.deepEqual(await p.evaluate(() => history.state), { mdAccess: { view: 'academy', kind: 'academy' } });
  };
  await verify();
  await p.fill('#auth [name=name]', '가상 원장');
  await p.fill('#auth [name=email]', email);
  await p.fill('#auth [name=pw]', pw);
  await verify();
  await guide.click();
  await p.waitForURL(base + '/academy.html');
  await p.goBack();
  await p.waitForFunction(() => window.mock?.ready);
  await verify();
  await p.reload();
  await p.waitForFunction(() => window.mock?.ready);
  await verify();
  await submit(p, true);
  await view(p, 'academy');
  await p.waitForSelector('.achero');
  assert.deepEqual(await calls(p), ['signup:academy']);
  assert.equal(await p.evaluate(() => history.state?.mdAccess), undefined);
});
check('학원에서 학생으로 직접 바꾼 경우 새로고침 후 학생으로 가입', '#academy', {}, async p => {
  await p.check('[name=kind][value=student]');
  await p.reload();
  await p.waitForFunction(() => window.mock?.ready);
  assert.ok(await p.isChecked('[name=kind][value=student]'));
  assert.equal(await p.getAttribute('[name=name]', 'placeholder'), '성적표에 쓸 이름');
  assert.equal(await p.getAttribute('.access-demo', 'href'), '2028.html');
  await submit(p, true);
  await view(p, 'home');
  assert.deepEqual(await calls(p), ['signup:student']);
});
check('브라우저가 이벤트 없이 복원한 계정 종류에 이름 안내와 예시를 맞춤', '#account', {}, async p => {
  await p.evaluate(() => {
    document.querySelector('[name=kind][value=academy]').checked = true;
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await p.waitForFunction(() => document.querySelector('#auth [name=name]').placeholder === '학부모 안내문에 쓸 이름');
  assert.equal(await p.getAttribute('.access-demo', 'href'), 'academy.html');
  assert.match(await p.innerText('[data-student]'), /학원 계정/);
  assert.deepEqual(await calls(p), []);
});
check('가입 복귀는 허용된 목적지와 계정 종류만 읽고 별도 방문 상태를 유지', '#account', {}, async p => {
  await p.evaluate(() => history.replaceState({ other: 1, mdAccess: { view: 'exam', kind: 'academy' } }, ''));
  await p.reload();
  await p.waitForFunction(() => window.mock?.ready);
  assert.ok(await p.isChecked('[name=kind][value=student]'));
  await submit(p, true);
  await view(p, 'home');
  await p.goBack();
  await view(p, 'account');
  assert.deepEqual(await p.evaluate(() => history.state), { other: 1 });
});
for (const [kind, route, target] of [['student', '#academy', 'home'], ['academy', practice, 'academy']]) {
  check(kind + ' 계정은 로그인 후 ' + target + ' 화면으로 이동', route, { login: kind }, async p => {
    await p.click('#tab-in');
    await submit(p);
    await view(p, target);
    if (target === 'academy') await p.waitForSelector('.achero');
  });
}

check('일반 과목 링크는 옮기기를 강제하지 않음', '?practice=tam1#setup', { session: 'student' }, async p => {
  await view(p, 'setup');
  assert.equal(await p.inputValue('[name=subject]'), 'tam1');
  assert.equal(await p.inputValue('[name=omr]'), 'digital');
});
check('기존 사용자가 연 계정 설정은 유지', '#account', { cached: 'student', session: 'student' }, async p => {
  await view(p, 'account');
  await p.waitForSelector('#logout');
});
for (const eventFirst of [true, false]) {
  const order = eventFirst ? '이벤트 우선' : '세션 조회 우선';
  for (const cached of ['student', null]) check(order + (cached ? ' · 저장된 사용자' : ' · 새 세션'), practice,
    { session: 'student', cached, eventFirst }, transfer);
  check(order + ' · 기존 학원 계정의 실전 화면 차단', practice, { session: 'academy', cached: 'academy', eventFirst },
    async p => { await view(p, 'academy'); await p.waitForSelector('.achero'); });
  check(order + ' · 학원 주소에서 기존 학생 계정의 관리 화면 차단', '#academy',
    { session: 'student', cached: 'student', eventFirst }, async p => {
      await p.waitForSelector('#ackind, body[data-view=home] #app');
      assert.equal(await p.locator('.achero').count(), 0);
    });
}
for (const route of ['#account', practice]) check('저장된 세션 만료 ' + route, route, { cached: 'student' }, async p => {
  await view(p, 'account');
  await p.waitForSelector('body.guest #auth');
  if (route === practice) { await p.click('#tab-in'); await submit(p); await transfer(p); }
});
