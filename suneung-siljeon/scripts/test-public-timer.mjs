// 비회원 시험 시계. 가상 시각과 기기 안의 합성 타종만 사용한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const origin = 'http://localhost';
const slots = {
  kor: ['국어', '08:40', '10:00', 80], math: ['수학', '10:30', '12:10', 100],
  eng: ['영어', '13:10', '14:20', 70], hist: ['한국사', '14:50', '15:20', 30],
  tam1: ['통합사회', '15:35', '16:15', 40], tam2: ['통합과학', '16:30', '17:10', 40],
  lang2: ['제2외국어/한문', '17:35', '18:05', 30]
};
// practice-voice.signal의 초 단위 길이로 본령, 경고 두 번, 종료령을 구분한다.
const begin = 3.47, warning = .74, end = 4.88;
const errors = [];
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const context = await browser.newContext({
    offline: true, serviceWorkers: 'block', reducedMotion: 'reduce',
    viewport: { width: 360, height: 780 }, locale: 'ko-KR'
  });
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), file = path.resolve(root, '.' + url.pathname);
    if (url.origin !== origin || req.method() !== 'GET' || !file.startsWith(root) ||
        !['document', 'stylesheet', 'script', 'image', 'font'].includes(req.resourceType()) ||
        /\/(?:config|account|store|exam-recordings)\.js$/.test(url.pathname)) {
      errors.push('허용하지 않은 요청 ' + req.resourceType());
      return route.abort();
    }
    if (url.pathname === '/away.html') return route.fulfill({ contentType: 'text/html', body: '<title>다른 화면</title>' });
    return route.fulfill({ path: file });
  });

  // 실제 계정·녹음·환경설정 접근은 실패시킨다. 재생 요청만 관찰하고 기기 볼륨은 건드리지 않는다.
  await context.addInitScript(() => {
    const trace = window.trace = { access: [], sounds: [], stops: 0, locks: 0 };
    for (const key of ['localStorage', 'sessionStorage', 'indexedDB']) {
      Object.defineProperty(window, key, { get() { trace.access.push(key); throw new Error(key); } });
    }
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { async request() {
      trace.locks++;
      const lock = new EventTarget();
      lock.released = false;
      lock.release = async () => {
        if (!lock.released) { trace.locks--; lock.released = true; lock.dispatchEvent(new Event('release')); }
      };
      return lock;
    } } });
    // 실제 생성한 버퍼의 길이를 확인하되 스피커 출력 대신 가상 시계로 재생 종료를 전달한다.
    const proto = AudioBufferSourceNode.prototype, active = new WeakMap();
    proto.start = function () {
      const duration = this.buffer.duration;
      trace.sounds.push(Number(duration.toFixed(2)));
      active.set(this, setTimeout(() => {
        active.delete(this);
        this.dispatchEvent(new Event('ended'));
      }, Math.ceil(duration * 1000)));
    };
    proto.stop = function () {
      if (active.has(this)) { clearTimeout(active.get(this)); active.delete(this); trace.stops++; }
    };
  });

  async function tab(noAudio = false) {
    const p = await context.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => errors.push(e.message));
    if (noAudio) await p.addInitScript(() => { window.AudioContext = window.webkitAudioContext = undefined; });
    await p.clock.install({ time: new Date('2026-12-30T01:00:00Z') });
    await p.clock.pauseAt(new Date('2026-12-30T01:00:10Z'));
    return p;
  }
  const phase = async (p, name) => {
    assert.equal(await p.getAttribute('body', 'data-phase'), name);
    assert.deepEqual(await p.evaluate(() => trace.access), []);
  };
  const layout = async p => {
    const overflow = await p.evaluate(() => {
      const outside = [...document.querySelectorAll('button,select,dialog[open],#watch,#remaining')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width && (r.left < -1 || r.right > innerWidth + 1);
      }).map(el => el.id);
      if (document.documentElement.scrollWidth > innerWidth + 1) outside.push('문서');
      return outside;
    });
    assert.deepEqual(overflow, []);
  };
  const plan = async (p, key = '') => {
    await p.goto(origin + '/timer.html' + (key ? '?subject=' + key : ''));
    await phase(p, 'plan');
    assert.equal(await p.evaluate(() => navigator.onLine), false);
    assert.equal(await p.inputValue('#subject'), Object.hasOwn(slots, key) ? key : 'kor');
    assert.equal(await p.isChecked('#sound'), true);
    assert.deepEqual(await p.evaluate(() => trace.sounds), []);
  };
  const start = async p => {
    await p.click('#start');
    await phase(p, 'running');
    assert.equal(await p.isVisible('#watch'), true);
    const saved = await p.evaluate(() => history.state?.paperClock);
    assert.deepEqual(Object.keys(saved).sort(), ['key', 'started']);
    assert.equal(saved.started, await p.evaluate(() => Date.now()));
    assert.equal(saved.key, await p.inputValue('#subject'));
    assert.equal(await p.isHidden('#remaining'), true);
    assert.equal(await p.getAttribute('#toggle-time', 'aria-expanded'), 'false');
  };
  const remaining = async (p, expected) => {
    if (await p.isHidden('#remaining')) await p.click('#toggle-time');
    assert.ok(await p.isVisible('#remaining'));
    assert.equal(await p.getAttribute('#toggle-time', 'aria-expanded'), 'true');
    const text = await p.innerText('#remaining');
    const m = text.match(/(?:(\d+):)?(\d+):(\d\d)/);
    assert.ok(m, text);
    assert.equal((Number(m[1]) || 0) * 3600 + +m[2] * 60 + +m[3], expected, text);
  };
  const hands = async (p, initial, elapsed) => {
    const [h, m] = initial.split(':').map(Number), seconds = h * 3600 + m * 60 + elapsed;
    for (const [hand, angle] of [['hh', seconds / 120], ['mh', seconds / 10], ['sh', seconds * 6]]) {
      const value = await p.getAttribute('#watch #guest-' + hand, 'transform');
      const actual = Number(value?.match(/rotate\(([-\d.]+)/)?.[1]);
      assert.ok(Math.abs((actual - angle % 360 + 540) % 360 - 180) < .11, [hand, value, initial, elapsed].join(' '));
    }
  };
  const sound = async (p, wanted) => assert.deepEqual(await p.evaluate(() => trace.sounds), wanted);

  const p = await tab();
  await plan(p);
  assert.deepEqual((await p.locator('#subject option').evaluateAll(nodes => nodes.map(n => n.value))).sort(), Object.keys(slots).sort());
  await p.click('#preview');
  assert.equal(await p.getAttribute('#preview', 'aria-pressed'), 'true');
  await p.click('#preview');
  assert.equal(await p.getAttribute('#preview', 'aria-pressed'), 'false');
  assert.ok(await p.evaluate(() => trace.sounds.length === 1 && trace.stops >= 1));
  await p.click('#preview');
  await p.clock.fastForward(1000);
  assert.equal(await p.getAttribute('#preview', 'aria-pressed'), 'false');
  await plan(p, 'constructor');
  for (const [key, [name, from, to, minutes]] of Object.entries(slots)) {
    await plan(p, key);
    const slot = await p.innerText('#slot');
    assert.ok(slot.includes(from) && slot.includes(to), slot);
    assert.ok((await p.innerText('#subject option:checked')).includes(name), key);
    assert.equal(await p.isVisible('#english'), key === 'eng');
    await start(p);
    const total = minutes * 60, heard = key === 'eng' ? [] : [begin];
    await sound(p, heard);
    await remaining(p, total);
    await hands(p, from, 0);
    await p.clock.fastForward(61000);
    await hands(p, from, 61);
    await remaining(p, total - 61);
    await p.clock.fastForward((total - 662) * 1000);
    await remaining(p, 601);
    await sound(p, heard);
    for (const [delay, left, length] of [[1, 600, warning], [300, 300, warning], [300, 0, end]]) {
      await p.clock.fastForward(delay * 1000);
      if (left) await remaining(p, left);
      else await phase(p, 'done');
      heard.push(length);
      await sound(p, heard);
    }
    await p.clock.fastForward(12000);
    await sound(p, heard);
    assert.equal(await p.evaluate(() => history.state?.paperClock), null);
    const setup = new URL(await p.getAttribute('#setup', 'href'), origin);
    assert.equal(setup.origin, origin);
    assert.equal(setup.searchParams.get('practice'), key);
    assert.equal(setup.hash, '#setup');
    assert.equal(await p.evaluate(() => trace.locks), 0);
  }

  for (const [width, height, colorScheme] of [[320, 690, 'light'], [360, 780, 'dark'], [780, 360, 'dark'], [1280, 800, 'light']]) {
    await p.setViewportSize({ width, height });
    await p.emulateMedia({ colorScheme });
    await plan(p);
    await p.selectOption('#subject', 'tam2');
    await p.uncheck('#sound');
    await layout(p);
    await start(p);
    await sound(p, []);
    await remaining(p, 2400);
    await layout(p);
    assert.equal(await p.innerText('#mute'), '종소리 켜기');
    await p.click('#toggle-time');
    assert.ok(await p.isHidden('#remaining'));
    await layout(p);
    await p.click('#stop');
    assert.ok(await p.isVisible('#finish'));
    await layout(p);
    await p.clock.fastForward(10000);
    await p.click('#back');
    await phase(p, 'running');
    await remaining(p, 2390);
    await p.click('#stop');
    await p.click('#confirm-stop');
    await p.waitForSelector('body[data-phase=done]');
    await phase(p, 'done');
    assert.match(await p.innerText('#result'), /0분 10초/);
    await layout(p);
    await p.clock.fastForward(2400000);
    await sound(p, []);
    await p.click('#again');
    await phase(p, 'plan');
    await p.reload();
    await phase(p, 'plan');
  }

  await plan(p, 'hist');
  await start(p);
  await p.click('#mute');
  assert.equal(await p.innerText('#mute'), '종소리 켜기');
  assert.ok(await p.evaluate(() => trace.stops >= 1));
  await p.clock.fastForward(1200000);
  await sound(p, [begin]);
  await p.click('#mute');
  assert.equal(await p.innerText('#mute'), '종소리 끄기');
  await p.clock.fastForward(300000);
  await sound(p, [begin, warning]);
  await p.click('#stop');
  await p.clock.fastForward(300000);
  await phase(p, 'done');
  assert.ok(await p.isHidden('#finish'));
  assert.ok(await p.isVisible('#quiet'));
  await p.click('#quiet');
  assert.ok(await p.isHidden('#quiet'));
  await sound(p, [begin, warning, end]);

  // 복귀 경로를 바꾸어도 본령 시각은 같고, 새 문서가 소리를 자동으로 다시 켜지 않는다.
  await plan(p, 'math');
  await start(p);
  await p.clock.fastForward(66000);
  await p.reload();
  await phase(p, 'running');
  await remaining(p, 6000 - 66);
  assert.equal(await p.innerText('#mute'), '종소리 켜기');
  await sound(p, []);
  await p.goto(origin + '/away.html');
  await p.clock.fastForward(30000);
  await p.goBack();
  await phase(p, 'running');
  await remaining(p, 6000 - 96);
  assert.equal(await p.innerText('#mute'), '종소리 켜기');
  await p.clock.fastForward((6000 - 96 - 600) * 1000);
  await remaining(p, 600);
  await sound(p, []);
  await p.clock.fastForward(607000);
  await phase(p, 'done');
  await sound(p, []);

  // 화면이 사라지면 예약을 취소하고, 브라우저가 보관하던 문서로 복귀할 때 경과를 한 번만 반영한다.
  await plan(p, 'eng');
  await start(p);
  await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await p.clock.fastForward(180000);
  assert.equal(await p.evaluate(() => trace.locks), 0);
  await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await remaining(p, 4020);
  assert.equal(await p.evaluate(() => trace.locks), 1);
  await p.clock.fastForward(3420000);
  await sound(p, [warning]);
  await p.clock.fastForward(1000);
  await sound(p, [warning]);

  // 브라우저가 오디오 컨텍스트를 멈추면 무음 상태로 바꾸고 사용자가 다시 켰을 때만 다음 타종을 재생한다.
  await plan(p, 'hist');
  await start(p);
  await p.evaluate(() => Object.defineProperty(AudioContext.prototype, 'state', {
    configurable: true, get: () => 'suspended'
  }));
  await p.clock.fastForward(3000);
  assert.equal(await p.innerText('#mute'), '종소리 켜기');
  assert.match(await p.innerText('#status'), /소리/);
  await p.clock.fastForward(1197000);
  await sound(p, [begin]);
  await p.evaluate(() => { delete AudioContext.prototype.state; });
  await p.click('#mute');
  await p.clock.fastForward(300000);
  await sound(p, [begin, warning]);
  await p.clock.fastForward(300000);
  await phase(p, 'done');
  await sound(p, [begin, warning, end]);
  await p.click('#again');
  await phase(p, 'plan');
  assert.equal(await p.isHidden('#quiet'), true);

  const quiet = await tab(true);
  await plan(quiet, 'kor');
  await quiet.evaluate(() => Object.defineProperty(navigator, 'wakeLock', { value: undefined }));
  await start(quiet);
  assert.match(await quiet.innerText('#awake'), /설정/);
  assert.match(await quiet.innerText('#status'), /소리/);
  await quiet.clock.fastForward(4200000);
  await remaining(quiet, 600);
  await quiet.clock.fastForward(600000);
  await phase(quiet, 'done');
  await sound(quiet, []);

  // cueClock과 같은 5초 유예. 직후의 긴 한 번은 허용하되 뒤늦은 경고·타종은 건너뛴다.
  for (const lag of [4, 5, 60]) {
    await plan(p, 'hist');
    await start(p);
    await p.clock.fastForward((1200 + lag) * 1000);
    await remaining(p, 600 - lag);
    await sound(p, lag < 5 ? [begin, warning] : [begin]);
    await p.clock.fastForward(600000);
    await phase(p, 'done');
    await sound(p, lag < 5 ? [begin, warning, end] : [begin]);
    await hands(p, '14:50', 1800);
  }
  // 음소거 중 지난 알림을 켜는 순간에 재생하지 않는다. 다시 꺼도 진행 시각은 유지한다.
  await plan(p, 'hist');
  await p.uncheck('#sound');
  await start(p);
  await p.clock.fastForward(1200000);
  await p.click('#mute');
  await p.clock.fastForward(1000);
  await sound(p, []);
  await p.click('#mute');
  await p.clock.fastForward(599000);
  await phase(p, 'done');
  await sound(p, []);

  // 새로고침이 종료 시각에 걸려도 복구한 탭은 소리 없이 종료한다.
  await plan(p, 'hist');
  await start(p);
  await p.clock.fastForward(1799000);
  await p.reload();
  await p.clock.fastForward(1000);
  await phase(p, 'done');
  await sound(p, []);
  assert.equal(await p.isHidden('#quiet'), true);
  await p.reload();
  await phase(p, 'plan');
  await sound(p, []);

  const visible = async on => p.evaluate(on => {
    Object.defineProperties(document, {
      hidden: { value: !on, configurable: true },
      visibilityState: { value: on ? 'visible' : 'hidden', configurable: true }
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, on);
  // 백그라운드에서 정상적으로 종료한 경우와, 타이머가 중단된 채 종료 시각을 넘긴 경우.
  for (const frozen of [false, true]) {
    await plan(p, 'hist');
    await start(p);
    await p.clock.fastForward(1799000);
    await visible(false);
    if (frozen) await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    await p.clock.fastForward(3000);
    await visible(true);
    if (frozen) await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await phase(p, 'done');
    await sound(p, [begin]);
    assert.equal(await p.evaluate(() => trace.locks), 0);
    assert.equal(await p.isHidden('#quiet'), true);
  }

  assert.deepEqual(errors, []);
  console.log('PASS 비회원 실전 시계 · 7과목 시각과 타종 · 조기 종료 · 새로고침·뒤로 가기 · 경과 초과 · 무음·오프라인 · 화면 4종');
} finally { await browser.close(); }
