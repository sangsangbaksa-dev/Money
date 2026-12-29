// node scripts/test-public-plan.mjs
// 실제 공개 시간표를 로컬에서 엽니다. 클립보드와 인쇄는 브라우저 안에서만 흉내 냅니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { buffer } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost', page = base + '/2028.html';
const browser = await chromium.launch({ args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] });
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Seoul', reducedMotion: 'reduce' });
  ctx.setDefaultTimeout(6000);
  await ctx.routeWebSocket('**/*', ws => ws.close());
  await ctx.route('**/*', r => {
    const { origin, pathname } = new URL(r.request().url()), file = path.resolve(root, '.' + pathname);
    if (origin !== base || r.request().method() !== 'GET') return r.abort();
    if (!file.startsWith(root) || !/\.(css|js|html)$/.test(file)) return r.abort();
    return r.fulfill({ path: file });
  });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-23T13:15:56Z')); // 서울 22:15
  await p.addInitScript(() => {
    window.print = () => { window.printed = true; };
    Object.defineProperty(navigator, 'clipboard', { value: { async writeText(value) {
      if (window.refuseCopy) throw new Error('denied');
      window.copied = value;
    } } });
    const draw = CanvasRenderingContext2D.prototype.fillText;
    window.drawn = [];
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      window.drawn.push(args[0]);
      return draw.apply(this, args);
    };
  });
  const scope = s => p.check('input[name=scope][value=' + s + ']');
  const intervals = () => p.locator('.subject-row .interval').allTextContents();
  async function verify(range, start, end, now = false) {
    assert.equal(await p.inputValue('[name=scope]:checked'), range);
    assert.equal(await p.inputValue('#day-start'), start);
    assert.equal(await p.textContent('#plan-end'), end);
    const duration = { day5: '9시간 25분', day: '8시간 30분', fourth: '2시간 20분' };
    assert.equal(await p.textContent('#duration'), '교시 사이 준비 포함 ' + duration[range]);
    assert.equal((await intervals()).length, { day5: 7, day: 6, fourth: 3 }[range]);
    const params = new URLSearchParams({ practice: range, start: now ? 'now' : start });
    const expected = base + '/?' + params.toString() + '#setup';
    assert.equal(await p.locator('#practice-range').evaluate(a => a.href), expected);
    assert.equal(await p.locator('.topline .compact[data-app]').evaluate(a => a.href), expected);
    assert.equal(await p.isVisible('#lunch-note'), range !== 'fourth');
    assert.equal(await p.locator('.topline nav [data-app]').evaluate(a => a.href), expected);
    assert.equal(await p.getAttribute('#practice-range', 'aria-describedby'), 'jump-account');
    assert.match(await p.innerText('#jump-account'), /응시와 채점에는 무료 학생 계정/);
  }
  async function image(name, height) {
    await p.evaluate(() => { window.drawn = []; });
    const [file] = await Promise.all([p.waitForEvent('download'), p.click('#day-save')]);
    assert.equal(file.suggestedFilename(), 'suneungsiljeon-2028-' + name + '.png');
    const png = await buffer(await file.createReadStream());
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, height]);
    const texts = await p.evaluate(() => window.drawn);
    assert.ok((await intervals()).every(t => texts.includes(t)), '이미지에 교시별 시간이 누락됨');
    assert.ok((await p.locator('.break-row').allTextContents()).every(t=>texts.some(s=>String(s).replace(/\s+/g,'')===t.replace(/\s+/g,''))), '이미지에 교시 사이 준비 표시 누락');
    assert.doesNotMatch(texts.join(' '), /private|source=|localhost/);
  }

  // 연결 직후 보이는 기본 시간표와 앱의 공통 데이터로 계산한 시간이 일치해야 합니다.
  const fallback = await ctx.newPage();
  await fallback.route('**/intro/plan.js', r => r.abort());
  await fallback.goto(page);
  assert.ok(await fallback.locator('.settings[inert]').count());
  const rows = page => page.locator('.subject-row, .break-row, #plan-end, #duration')
    .evaluateAll(elements => elements.map(el => el.textContent.replace(/\s+/g, '')));
  const initial = await rows(fallback);
  await fallback.close();
  await p.goto(page);
  assert.equal(await p.locator('.settings[inert]').count(), 0);
  assert.deepEqual(initial, await rows(p));
  await verify('day5', '08:40', '18:05');
  assert.deepEqual(await p.locator('.subject-row b').allTextContents(),
    ['국어', '수학', '영어', '한국사', '통합사회', '통합과학', '제2외국어/한문']);
  assert.deepEqual(await intervals(), ['08:40 – 10:00', '10:30 – 12:10', '13:10 – 14:20', '14:50 – 15:20',
    '15:35 – 16:15', '16:30 – 17:10', '17:35 – 18:05']);
  assert.deepEqual(await p.locator('.subject-row small').allTextContents(), ['45문항 · 80분', '30문항 · 100분',
    '45문항 · 70분', '20문항 · 30분', '25문항 · 40분', '25문항 · 40분', '20문항 · 30분']);
  assert.deepEqual(await p.locator('.break-row').allTextContents(),[
    '휴식·다음 교시 준비 · 30분','점심·다음 교시 준비 · 60분','휴식·다음 교시 준비 · 30분',
    '한국사 회수·통합사회 배부 · 15분','통합사회 회수·통합과학 배부 · 15분','휴식·다음 교시 준비 · 25분']);
  assert.match(await p.locator('.plan-caption').innerText(),/식사 50분/);
  await image('day5-0840', 1754);
  await p.emulateMedia({ media: 'print' });
  assert.equal(await p.locator('.settings:visible, .jump-in:visible, #guide:visible').count(), 0);
  assert.equal(await p.locator('.subject-row:visible').count(), 7);
  await p.emulateMedia({ media: 'screen' });
  // 기기에서 최소 글꼴 크기를 키워도 시각과 날짜가 버튼에 가려지지 않아야 합니다.
  await p.click('#day-calendar');
  assert.ok(await p.isVisible('#practice-date'));
  const enlarged = await p.addStyleTag({ content: '.settings :is(label,span,.btn,input){font-size:28px!important}' });
  for (const width of [320,360,390,430,768,1024,1280]) {
    await p.setViewportSize({width,height:880});
    const outside = await p.evaluate(() => {
      const area = document.querySelector('.settings').getBoundingClientRect();
      return [...document.querySelectorAll('#day-scope label,.hour-pick input,.hour-pick button')].filter(el=>{
        const r = el.getBoundingClientRect();
        return r.left < area.left || r.right > area.right || (el.matches('input') && (el.clientWidth < 155 || el.scrollWidth > el.clientWidth + 1));
      }).map(e=>e.id||e.textContent);
    });
    assert.deepEqual(outside,[],width+'px 큰 글자');
  }
  await enlarged.evaluate(el=>el.remove());
  await p.click('#day-calendar');
  await p.setViewportSize({ width: 360, height: 740 });
  await p.click('.plan-edit');
  await p.waitForFunction(() => document.activeElement?.id === 'set-title');
  assert.ok((await p.locator('#set-title').boundingBox()).y < 200);
  await p.setViewportSize({ width: 768, height: 1024 });
  assert.equal(await p.isVisible('.plan-edit'), false);
  await scope('day'); await verify('day', '08:40', '17:10');
  await image('day-0840', 1570);
  await scope('fourth'); await verify('fourth', '14:50', '17:10');
  assert.deepEqual(await p.locator('.break-row').allTextContents(),
    ['한국사 회수·통합사회 배부 · 15분', '통합사회 회수·통합과학 배부 · 15분']);
  await p.click('#start-now'); await verify('fourth', '22:15', '다음 날 00:35', true);
  assert.match(await p.textContent('#jump-help'), /직접 시작/);
  assert.doesNotMatch(await p.textContent('#jump-help'), /예약/);
  await scope('day'); await verify('day', '22:15', '다음 날 06:45', true);
  await scope('day5'); await verify('day5', '22:15', '다음 날 07:40', true);
  await p.fill('#day-start', '22:16'); await verify('day5', '22:16', '다음 날 07:41');
  await p.click('#start-now'); await verify('day5', '22:15', '다음 날 07:40', true);
  await p.click('#standard'); await verify('day5', '08:40', '18:05');

  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(page + '?range=fourth&start=19%3A00&source=private#private');
  await verify('fourth', '19:00', '21:20');
  const links = await p.locator('.guide-links a').evaluateAll(list => list.map(a => a.href));
  assert.ok(links.includes(base + '/?practice=fourth#setup'));
  assert.ok(!links.some(x=>x.includes('#trial')||x.includes('omr=transfer')));
  await p.fill('#day-start', '23:30'); await verify('fourth', '23:30', '다음 날 01:50');
  assert.deepEqual(await intervals(), ['23:30 – 다음 날 00:00', '다음 날 00:15 – 00:55', '다음 날 01:10 – 01:50']);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await image('fourth-2330', 1018);
  await p.evaluate(()=>{window.print=()=>{throw Error('fixture public print blocked');};});
  await p.click('#day-print');
  assert.match(await p.textContent('#export-status'),/인쇄.*할 수 없/);assert.deepEqual(errors,[]);
  await p.evaluate(()=>{window.print=()=>{window.printed=true;};});await p.click('#day-print');assert.equal(await p.evaluate(()=>window.printed),true);
  await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  const doublePrint=await p.evaluate(()=>{let calls=0;window.print=()=>calls++;const b=document.querySelector('#day-print');b.click();b.click();return {calls,disabled:b.disabled,startDisabled:document.querySelector('#day-start').disabled};});
  assert.deepEqual(doublePrint,{calls:1,disabled:true,startDisabled:true});
  await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  assert.ok(await p.isEnabled('#day-print')&&await p.isEnabled('#day-start')&&await p.isEnabled('#day-copy'));
  await p.click('#day-copy');
  const copied = await p.evaluate(() => window.copied);
  assert.equal(copied, page + '?range=fourth&start=23%3A30');
  await p.evaluate(() => { window.refuseCopy = true; });
  await p.click('#day-copy'); await p.waitForSelector('#day-url');
  assert.equal(await p.inputValue('#day-url'), copied);
  assert.ok(await p.locator('#day-url').evaluate(b =>
    b === document.activeElement && b.selectionEnd - b.selectionStart === b.value.length));
  await p.goto(copied); await verify('fourth', '23:30', '다음 날 01:50');
  await p.evaluate(() => { HTMLCanvasElement.prototype.toDataURL = () => 'data:,'; });
  await p.click('#day-save');
  // 글꼴을 기다린 뒤 저장할 수도 있으므로 결과 안내가 나올 때까지 봅니다.
  await p.waitForFunction(() => /만들지 못.*인쇄/.test(document.querySelector('#export-status').textContent));
  await p.fill('#day-start', '');
  assert.ok(await p.isVisible('#day-error'));
  assert.equal(await p.getAttribute('#day-start', 'aria-invalid'), 'true');
  assert.equal(await p.getAttribute('#practice-range', 'href'), null);
  assert.equal(await p.getAttribute('#practice-range', 'aria-disabled'), 'true');
  assert.equal(await p.getAttribute('.topline .compact', 'href'), '#day-start');
  assert.equal(await p.getAttribute('.topline .compact', 'data-app'), null);
  assert.deepEqual(await intervals(), []);
  for (const id of ['day-save', 'day-copy', 'day-print', 'day-calendar']) assert.ok(await p.isDisabled('#' + id));
  await p.click('#standard'); await verify('fourth', '14:50', '17:10');
  assert.ok(await p.isEnabled('#day-save'));
  await p.goto(page + '?range=fourth&start=14%3A60'); await verify('fourth', '14:50', '17:10');
  await p.goto(page + '?range=none&start=24%3A00'); await verify('day5', '08:40', '18:05');
  // 날짜는 파일에만, 설정 링크에는 연습 범위와 시각만 담습니다.
  for (const [range, start, minutes] of [['day5', '23:55', 565], ['day', '08:40', 510], ['fourth', '14:50', 140]]) {
    await p.goto(page + '?range=' + range + '&start=' + start + '&ignored=hidden#x');
    await p.click('#day-calendar');
    assert.equal(await p.inputValue('#practice-date'), start === '23:55' ? '2026-12-23' : '2026-12-24');
    assert.equal(await p.getAttribute('#day-calendar', 'aria-expanded'), 'true');
    await p.fill('#practice-date', '2026-12-22');
    assert.equal(await p.locator('#practice-date').evaluate(el => el.validity.rangeUnderflow), true);
    await p.fill('#practice-date', '2028-02-29');
    const [file] = await Promise.all([p.waitForEvent('download'), p.click('#calendar-panel button')]);
    assert.match(file.suggestedFilename(), /^수능실전-2028-02-29-.*\.ics$/);
    const raw = (await buffer(await file.createReadStream())).toString();
    assert.ok(raw.split('\r\n').every(line => Buffer.byteLength(line) <= 75 && !/[\r\n]/.test(line)));
    const lines = raw.replaceAll('\r\n ', '').split('\r\n');
    assert.equal(lines[0], 'BEGIN:VCALENDAR');
    assert.equal(lines.at(-2), 'END:VCALENDAR');
    assert.ok(lines.includes('DTSTART:20280229T' + start.replace(':', '') + '00'));
    assert.ok(lines.includes('DURATION:PT' + minutes + 'M'));
    const link = 'https://suneungsiljeon.vercel.app/?practice=' + range + '&start=' + encodeURIComponent(start) + '#setup';
    assert.ok(lines.includes('URL:' + link));
    assert.ok(lines.includes('DESCRIPTION:시험 설정 열기\\n' + link));
    assert.doesNotMatch(raw, /ignored|hidden|VALARM|ATTENDEE|ORGANIZER/);
    assert.equal(new URL(p.url()).searchParams.has('date'), false);
    await p.click('#day-calendar');
    assert.equal(await p.isVisible('#calendar-panel'), false);
  }
  assert.deepEqual(errors, []);
  console.log('2028 공개 시간표 확인 완료 · 3개 범위, 자정 경과, 초기화, 링크, 인쇄, PNG, 캘린더');
} finally { await browser.close(); }
