// node scripts/verify-transfer-links.mjs <preview-public 경로>
// 실제 묶음을 읽되 외부 글꼴, 클립보드, 인쇄와 네트워크는 기기 안에서 대체한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';
import path from 'node:path';

const dir = process.argv[2];
assert.ok(dir && !/^(?:[\\/]{2}|[a-z][a-z\d+.-]*:\/\/)/i.test(dir), '로컬 preview-public 폴더를 지정하세요.');
const root = await realpath(dir);
assert.ok((await stat(root)).isDirectory());
const { chromium } = createRequire(import.meta.url)('playwright');
const host = 'practice.invalid', base = 'https://' + host;
const old = /(?:suneungsiljeon|markingday)\.vercel\.app/i;

async function offline(ctx) {
  const errors = [];
  await ctx.routeWebSocket('**/*', ws => { errors.push('웹소켓'); return ws.close(); });
  await ctx.route('**/*', async route => {
    const req = route.request(), { origin, pathname } = new URL(req.url());
    const deny = () => { errors.push('허용되지 않은 요청 ' + req.resourceType()); return route.abort(); };
    if (req.method() !== 'GET') return deny();
    if (origin === 'https://cdn.jsdelivr.net' && req.resourceType() === 'stylesheet' && pathname.includes('/pretendard@')) {
      return route.fulfill({ contentType: 'text/css', body: '' });
    }
    if (origin === base && pathname === '/js/config.js') {
      return route.fulfill({ contentType: 'application/javascript', body: 'export const CONFIG = {};' });
    }
    if (origin !== base || !/\.(?:html|css|m?js|png|jpe?g|webp|svg|ico|woff2?|avif)$/i.test(pathname)) return deny();
    const file = await realpath(path.join(root, decodeURIComponent(pathname))).catch(() => '');
    if (!file || !file.startsWith(root + path.sep)) {
      errors.push('빌드 파일 누락 ' + pathname);
      return route.abort();
    }
    return route.fulfill({ path: file });
  });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.name + ': ' + e.message.slice(0, 130)));
  p.setDefaultTimeout(7000);
  await p.clock.setFixedTime(new Date('2026-12-23T13:15:56Z'));
  await p.addInitScript(() => {
    window.print = () => { throw Error('모의 인쇄 차단'); };
    Object.defineProperty(navigator, 'clipboard', { value: { async writeText(text) { window.copied = text; } } });
    const draw = CanvasRenderingContext2D.prototype.fillText;
    window.written = [];
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      window.written.push(String(args[0]));
      return draw.apply(this, args);
    };
  });
  return { p, errors };
}

async function open(p, name, suffix = '') {
  const address = base + '/' + name + '.html';
  await p.goto(address + suffix);
  assert.equal(p.url(), address + suffix);
  if (name !== 'handout') {
    assert.equal(await p.getAttribute('link[rel=canonical]', 'href'), address);
    assert.equal(await p.getAttribute('meta[property="og:url"]', 'content'), address);
    assert.equal(new URL(await p.getAttribute('meta[property="og:image"]', 'content')).origin, base);
  }
  const metadata = await p.locator('script[type="application/ld+json"]').allTextContents();
  assert.doesNotMatch(metadata.join(' '), old, name + ' 검색용 주소');
  const text = await p.locator('body').innerText();
  assert.doesNotMatch(text, old);
  const links = await p.locator('a[data-app]').evaluateAll(a => a.map(el => el.href));
  assert.ok(links.every(link => link.startsWith(base + '/')), name + ' 앱 이동');
}

// 실제 출력 픽셀을 읽는다. 프로젝트 QR은 버전 5-M, 마스크 0, 바이트 모드 두 블록이다.
// 이 검사는 깨끗한 출력의 주소만 대조한다. 카메라 판독이나 오류 복원 검사는 별도다.
function readCode(pixels) {
  const bits = [], reserved = (x, y) => x === 6 || y === 6 || (x < 9 && (y < 9 || y >= 29)) ||
    (x >= 29 && y < 9) || (x >= 28 && x <= 32 && y >= 28 && y <= 32);
  for (let y = 0; y < 45; y++) for (let x = 0; x < 45; x++) {
    if (x < 4 || y < 4 || x > 40 || y > 40) assert.ok(!pixels[y][x], 'QR 흰 테두리');
  }
  for (const [cx, cy] of [[7, 7], [37, 7], [7, 37]]) {
    for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
      const ring = Math.max(Math.abs(x), Math.abs(y));
      assert.equal(pixels[cy + y][cx + x], ring !== 2, 'QR 모서리 위치 표시');
    }
  }
  let up = true;
  for (let right = 36; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let r = 0; r < 37; r++) {
      const y = up ? 36 - r : r;
      for (const x of [right, right - 1]) if (!reserved(x, y))
        bits.push(Number(pixels[y + 4][x + 4] !== ((x + y) % 2 === 0)));
    }
    up = !up;
  }
  assert.equal(bits.length, 1079);
  const bytes = Array.from({ length: 86 }, (_, i) => {
    const at = 8 * (2 * (i % 43) + Number(i >= 43));
    return Number.parseInt(bits.slice(at, at + 8).join(''), 2);
  });
  assert.equal(bytes[0] >> 4, 4, 'QR 바이트 모드');
  const length = (bytes[0] & 15) * 16 + (bytes[1] >> 4);
  assert.ok(length > 0 && length <= 84);
  return Buffer.from(bytes.slice(1, length + 1).map((value, i) => (value & 15) * 16 + (bytes[i + 2] >> 4))).toString();
}

async function qr(p, kind, expected, png) {
  const pixels = await p.evaluate(async ({ kind, data }) => {
    let image, left = 0, top = 0, scale = 5;
    if (kind === '안내지') {
      const svg = document.querySelector('#h-qr svg').cloneNode(true);
      svg.setAttribute('width', '225');
      svg.setAttribute('height', '225');
      image = new Image();
      image.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
      await image.decode();
    } else {
      image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'image/png' }));
      if (kind === '시간표') { left = 795; top = 54; }
      else { left = 685; top = 1017; scale = 7; }
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 45 * scale;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, -left, -top);
    image.close?.();
    const { data: rgba } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const mid = i => i * scale + Math.floor(scale / 2);
    return Array.from({ length: 45 }, (_, y) => Array.from({ length: 45 }, (_, x) =>
      rgba[4 * (mid(y) * canvas.width + mid(x))] < 128));
  }, { kind, data: png?.toString('base64') });
  assert.equal(readCode(pixels), expected, kind + ' QR 실제 주소');
}

async function download(p, selector) {
  const [file] = await Promise.all([p.waitForEvent('download'), p.click(selector)]);
  return buffer(await file.createReadStream());
}

// 입력과 표시 글꼴을 함께 28px 이상으로 키운 실제 Chromium에서 검사한다.
async function large(p, where, errors) {
  const sizes = [320, 360, 390, 430, 768, 1280];
  for (const width of sizes) {
    await p.setViewportSize({ width, height: 860 });
    const issues = await p.evaluate(() => {
      const problem = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) problem.push('가로 넘침');
      const area = document.querySelector('.settings,#make-form').getBoundingClientRect();
      const nodes = document.querySelectorAll('#day-scope span,.hour-pick input,.hour-pick button,' +
        '.pick:not([hidden]),#make-copies,.subject-row .interval');
      if (!nodes.length || parseFloat(getComputedStyle(nodes[0]).fontSize) < 28) problem.push('확대 누락');
      const boxes = [];
      for (const e of nodes) {
        const box = e.getBoundingClientRect();
        if (boxes.some(b => Math.min(b.bottom, box.bottom) - Math.max(b.top, box.top) > 1 &&
          Math.min(b.right, box.right) - Math.max(b.left, box.left) > 1)) problem.push('선택지 겹침');
        boxes.push(box);
        const outside = !e.matches('.interval') && (box.left < area.left - 1 || box.right > area.right + 1);
        const clipped = e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1;
        if (outside || clipped || (e.matches('input') && e.clientWidth < 155))
          problem.push((e.id || e.innerText.split('\n')[0]) + ' ' + e.clientWidth + '/' + e.scrollWidth);
      }
      return problem;
    });
    if (issues.length) errors.push(where + ' ' + width + 'px ' + issues.join(', '));
  }
  await p.setViewportSize({ width: 360, height: 820 });
}

async function timetable(p, errors) {
  await open(p, '2028', '?range=fourth&start=23%3A30&source=fixture#discard');
  const shared = base + '/2028.html?range=fourth&start=23%3A30';
  const setup = base + '/?practice=fourth&start=23%3A30#setup';
  assert.equal(await p.locator('#practice-range').evaluate(a => a.href), setup);
  assert.equal(await p.textContent('#plan-end'), '다음 날 01:50');
  await p.click('#day-calendar');
  await p.fill('#practice-date', '2028-02-29');
  await large(p, '시간표', errors);
  await p.click('#day-copy');
  assert.equal(await p.evaluate(() => window.copied), shared);
  const ics = (await download(p, '#calendar-panel button')).toString().replaceAll('\r\n ', '');
  const lines = ics.split('\r\n');
  for (const line of ['DTSTART:20280229T233000', 'DURATION:PT140M', 'UID:20280229T233000-fourth@' + host,
    'URL:' + setup, 'DESCRIPTION:시험 설정 열기\\n' + setup]) assert.ok(lines.includes(line), line);
  assert.doesNotMatch(ics, /vercel\.app|fixture|discard/);
  await qr(p, '시간표', shared, await download(p, '#day-save'));
  assert.ok((await p.evaluate(() => window.written)).includes(host + '/2028.html'));
  await p.emulateMedia({ media: 'print' });
  const footer = await p.locator('.legal b').first().evaluate(el => getComputedStyle(el, '::after').content);
  assert.ok(footer.includes(host + '/2028.html'));
  await p.emulateMedia({ media: 'screen' });
  for (const range of ['day5', 'day', 'fourth']) {
    await p.locator('#day-scope label:has([value=' + range + '])').click();
    assert.equal(await p.inputValue('[name=scope]:checked'), range);
    const link = new URL(await p.locator('#practice-range').evaluate(el => el.href));
    assert.equal(link.origin, base);
    assert.equal(link.searchParams.get('practice'), range);
  }
}

async function fallback(p, button, name) {
  await p.click(button);
  await p.click('#print-help button');
  assert.equal(await p.evaluate(() => window.copied), base + '/' + name + '.html');
}

async function printables(p, errors) {
  await open(p, 'handout');
  await p.fill('#h-academy', '가상 학원');
  await p.fill('#h-say', '합성 안내');
  assert.equal(await p.innerText('#h-word-text'), '합성 안내');
  assert.ok((await p.innerText('main')).includes(host + '/omr.html'));
  await qr(p, '안내지', base + '/#setup');
  await fallback(p, '#handout-form button[type=submit]', 'handout');

  await open(p, 'omr');
  const app = () => p.locator('#make-app').evaluate(a => a.href);
  assert.equal(await app(), base + '/?practice=kor&omr=paper28#setup');
  await large(p, 'OMR', errors);
  await p.check('[name=year][value=y27]');
  await p.check('[name=subject][value=math]');
  await p.selectOption('#make-copies', '2');
  assert.equal(await app(), base + '/?practice=math&omr=paper27#setup');
  const address = host + '/omr.html';
  assert.ok((await p.textContent('#preview svg')).includes(address));
  const sheets = await p.locator('#sheets svg').allTextContents();
  assert.equal(sheets.length, 4);
  assert.ok(sheets.every(t => t.includes(address) && !old.test(t)));
  await fallback(p, '#make-print', 'omr');
}

async function intro(p) {
  await open(p, 'intro');
  const keys = ['kor', 'math', 'eng', 'hist', 'tam1', 'tam2', 'lang2'];
  assert.deepEqual(await p.locator('#periods a').evaluateAll(a => a.map(el => el.href)),
    keys.map(key => base + '/?practice=' + key + '#setup'));
  // 묶이기 전 모듈 대신 배포 폴더의 실제 지연 로드 결과 카드를 호출한다.
  const app = path.join(root, 'js/app');
  const modules = [];
  for (const name of await readdir(app)) {
    if (!/^part-[\w-]+\.js$/.test(name)) continue;
    const chunk = await realpath(path.join(app, name));
    assert.ok(chunk.startsWith(app + path.sep), '빌드 외 공유 모듈');
    const code = await readFile(chunk, 'utf8');
    if (/\bas resultCard\b/.test(code)) modules.push(name);
  }
  assert.equal(modules.length, 1, '배포용 결과 카드 모듈');
  await p.setContent('<!doctype html><html lang="ko"><body><main id="app"></main><nav id="tabs"></nav></body></html>');
  await p.evaluate(async name => {
    const { resultCard } = await import('/js/app/' + name);
    resultCard({ subject: '수학', title: '합성 시험', date: '2026-12-23' });
  }, modules[0]);
  await qr(p, '공유 카드', base + '/intro.html', await download(p, '#save-result'));
  assert.ok((await p.evaluate(() => window.written)).includes(host));
}

const browser = await chromium.launch({ args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND', '--mute-audio', '--blink-settings=minimumFontSize=28'] });
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', offline: true, timezoneId: 'Asia/Seoul', locale: 'ko-KR',
    viewport: { width: 320, height: 780 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  const { p, errors } = await offline(ctx);
  await timetable(p, errors);
  await printables(p, errors);
  await intro(p);
  assert.deepEqual(errors, [], '전환 링크, 요청, 큰 글자 표시');
  console.log('새 주소 · 시간표와 달력, 안내지, OMR, 소개, 출력 QR 3개, 28px 글자 6개 폭 통과');
} finally { await browser.close(); }
