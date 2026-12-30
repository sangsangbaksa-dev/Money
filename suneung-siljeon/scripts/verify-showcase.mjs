// 사용법: node suneung-siljeon/scripts/verify-showcase.mjs <학원 전달용 폴더>
// 배포 폴더의 파일은 읽기만 합니다. 검사에 필요한 Playwright와 PDF.js는 개발 환경의 것을 씁니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

assert.equal(process.argv.length, 3, '압축을 푼 학원 전달용 폴더 하나를 지정하세요.');
const root = realpathSync(process.argv[2]);
const start = '시작.html';
const links = new Map([
  ['학원체험.html', /학원|사진채점|학부모/],
  ['수학체험.html', /수학|6문제/],
  ['영어원문.pdf', /영어원문/],
  ['개인복습지.pdf', /오답복습지/],
  ['채점비교표.pdf', /비교표|일주일/],
  ['시범안내.pdf', /시범|한달/],
  ['수학문제지.pdf', /문제지|시험지/],
  ['수학정답과해설.pdf', /정답|해설/]
]);
const pages = new Map([
  ['영어원문.pdf', [/3주차영어독해.*8\..*13\..*18\./]],
  ['개인복습지.pdf', [/배부번호1원문18번/, /배부번호2원문13번.*원문18번/, /배부번호3원문8번/,
    /배부번호4원문8번.*원문13번.*원문18번/, /배부번호6원문8번.*원문13번.*원문18번/, /배부번호8원문13번.*원문18번/]],
  ['채점비교표.pdf', [/일주일채점비교표/]],
  ['시범안내.pdf', [/시범운영안내/, /한달기록표/]],
  ['수학문제지.pdf', [/공통수학미니모의고사.*1번부터4번까지/, /5번과6번은정수/]],
  ['수학정답과해설.pdf', [/공통수학미니모의고사정답과해설.*나머지정리/]]
]);
const expected = [start, ...links.keys()];
const entries = readdirSync(root, { withFileTypes: true });
assert.deepEqual(entries.map(e => e.name).sort(), [...expected].sort(), '전달용 폴더에는 지정 파일 9개만 허용');
assert.ok(entries.every(e => e.isFile() && !e.isSymbolicLink()), '바로가기나 하위 디렉터리 포함');
const address = name => pathToFileURL(join(root, name)).href;
const allowed = new Map(expected.map(name => [address(name), name]));
const compact = text => text.normalize('NFKC').replace(/[\s\u200b]/g, '');
const issues = new Set();
const flag = (name, reason) => issues.add(name + ' · ' + reason);
function checkText(name, text) {
  const normalized = compact(text);
  // 무료 안내에 결제 불필요·동의 아님을 명시한 문장은 허용합니다.
  const rest = normalized.replace(/결제수단을등록할필요가없(?:습니다|으며)|구매신청이나결제동의로쓰지않습니다|결제나계약이이뤄지지않습니다/g, '');
  if (/결제|구매신청|카드등록|입금계좌|정기구독|설치(?:하기|하세요|해주세요|해야|한후|하고|권장)/.test(rest)) flag(name, '결제·설치 유도 또는 안내 문구 확인');
  if (/내부용|내부지표|운영자용|영업용|원가|손익|마진|전환율|과금|매출|호스팅|토큰비용|ai-cost|academy-economics/i.test(rest))
    flag(name, '운영 지표 노출');
  if (/https?:\/\/|www\.|localhost:|(?:markingday|suneungsiljeon)\./i.test(normalized)) flag(name, '외부 주소 노출');
}

async function pdfSummary(encoded) {
  const lib = await import('/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const task = lib.getDocument({ data: Uint8Array.from(atob(encoded), c => c.charCodeAt(0)), isEvalSupported: false });
  try {
    const doc = await task.promise;
    const { info } = await doc.getMetadata();
    const out = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const p = await doc.getPage(n);
      const text = (await p.getTextContent()).items.map(i => i.str).join(' ');
      const notes = await p.getAnnotations();
      const canvas = document.createElement('canvas'), viewport = p.getViewport({ scale: 1 });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      await p.render({ canvasContext: ctx, viewport }).promise;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] + data[i+1] + data[i+2] < 610 && data[i+3] > 100) ink++;
      out.push({ text, ink, linked: notes.some(a => a.url || a.dest || a.subtype === 'Link') });
    }
    return { title: [info.Title, info.Keywords, info.Subject].join(' '), author: info.Author,
      attached: Object.keys(await doc.getAttachments() || {}).length, out };
  } finally { await task.destroy(); }
}

async function inspectPrint(browser) {
  const parser = await browser.newPage({ offline: true, serviceWorkers: 'block' });
  await parser.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== 'http://localhost') return route.abort();
    if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    if (!/^\/pdf(?:\.worker)?\.min\.mjs$/.test(u.pathname)) return route.abort();
    const path = fileURLToPath(new URL('../public/vendor/pdfjs' + u.pathname, import.meta.url));
    return route.fulfill({ path, contentType: 'text/javascript' });
  });
  await parser.goto('http://localhost/');
  for (const [name, patterns] of pages) {
    const bytes = readFileSync(join(root, name));
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-', name + ' · PDF 형식 오류');
    const { title, author, attached, out } = await parser.evaluate(pdfSummary, bytes.toString('base64'));
    if (author?.trim()) flag(name, '작성자 정보');
    if (attached) flag(name, 'PDF 안에 별도 파일 포함');
    checkText(name, title);
    if (out.length !== patterns.length) flag(name, '쪽수 불일치');
    out.forEach(({ text, ink, linked }, i) => {
      const label = name + ' ' + (i + 1) + '쪽';
      if (!patterns[i]?.test(compact(text))) flag(label, '문서 제목·내용 불일치');
      if (ink < 1000 || linked) flag(label, '백지 또는 링크 포함');
      checkText(label, text);
    });
  }
  await parser.close();
}

// 실제 파일 주소로 열고 첫 화면에 남은 참조도 검사합니다.
function inspectPage() {
  const refs = [];
  for (const el of document.querySelectorAll('*')) {
    for (const key of ['src', 'href', 'xlink:href', 'poster', 'action', 'formaction', 'background', 'srcset']) {
      if (el.hasAttribute(key)) refs.push([el.tagName, key, el.getAttribute(key).trim()]);
    }
    if (el.matches('object[data]')) refs.push(['OBJECT', 'data', el.getAttribute('data')]);
    const css = el.matches('style') ? el.textContent : el.getAttribute('style') || '';
    for (const m of css.matchAll(/(?:url\(\s*|@import\s+)["']?([^"')\s]+)/gi)) refs.push(['STYLE', 'url', m[1]]);
  }
  return {
    refs, h1: document.querySelector('h1')?.innerText, text: document.body.innerText, title: document.title,
    lang: document.documentElement.lang, redirect: !!document.querySelector('base,meta[http-equiv="refresh" i]')
  };
}
function checkStandalone(name) {
  const source = readFileSync(join(root, name), 'utf8');
  checkText(name, source);
  if (/\b(?:fetch|sendBeacon|import|open)\s*\(|\b(?:XMLHttpRequest|WebSocket|EventSource|serviceWorker)\b/.test(source))
    flag(name, '추가 연결을 시도하는 코드 확인');
}

async function examine(page, name) {
  const { refs, h1, text, title, lang, redirect } = await page.evaluate(inspectPage);
  if (!title || !h1 || lang !== 'ko' || redirect) flag(name, '문서 제목·주제·언어·주소 확인');
  checkText(name, title + ' ' + text);
  for (const [tag, key, ref] of refs) {
    if (/^(?:#|data:)/i.test(ref)) continue;
    if (name === start && tag === 'A' && key === 'href' && links.has(ref.replace(/^\.\//, ''))) continue;
    flag(name, '허용되지 않은 파일 또는 외부 참조 ' + tag + '.' + key);
  }
  const expectedText = {
    '시작.html': /오프라인.*사진채점.*촬영과저장.*7일차면담.*채점비교표.*수학.*실제학생정보/,
    '학원체험.html': /예시반.*가상답안지3장.*학부모리포트.*사진채점/,
    '수학체험.html': /공통수학.*객관식4문항.*단답형2문항.*1번.*다항식/
  };
  if (!expectedText[name].test(compact(text))) flag(name, '첫 화면 내용 불일치');
}

async function checkLinks(page) {
  const anchors = page.getByRole('link');
  assert.equal(await anchors.count(), links.size, '접근 가능한 링크 여덟 개 필요');
  const seen = new Set();
  for (const a of await anchors.all()) {
    const name = allowed.get(await a.evaluate(el => el.href));
    assert.ok(name && links.has(name) && !seen.has(name), '링크 중복 또는 대상 불일치');
    seen.add(name);
    const label = compact(await a.innerText());
    if (!links.get(name).test(label) || !links.get(name).test(compact(await a.ariaSnapshot())))
      flag(name, '링크 이름과 실제 자료 불일치');
    if (pages.has(name) && !label.includes('PDF·' + pages.get(name).length + '쪽')) flag(name, 'PDF 쪽수 표기 불일치');
  }
  const tabbed = new Set();
  for (let i = 0; i < links.size + 2 && tabbed.size < links.size; i++) {
    await page.keyboard.press('Tab');
    const url = await page.evaluate(() => document.activeElement.href);
    if (url) tabbed.add(allowed.get(url));
  }
  assert.deepEqual(tabbed, seen, '키보드 Tab으로 이동할 수 없는 링크');
}

async function layout(page, name, font) {
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 840 });
    const result = await page.evaluate(async landing => {
      await document.fonts.ready;
      const bad = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('가로 넘침');
      const list = landing ? 'h1,h2,p,footer,a[href]' : 'h1';
      for (const el of document.querySelectorAll(list)) {
        const r = el.getBoundingClientRect();
        if (!r.width || r.left < -1 || r.right > innerWidth + 1 ||
            el.clientWidth && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2))
          bad.push(el.tagName + ' 표시 영역');
        if (landing && el.matches('a[href]')) {
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          const box = el.getBoundingClientRect();
          if (box.height < 24 || box.width < 24 || !el.contains(document.elementFromPoint(
            box.left + box.width / 2, box.top + box.height / 2))) bad.push('링크 가림');
        }
      }
      return { bad, px: getComputedStyle(document.documentElement).fontSize };
    }, name === start);
    if (result.px !== font + 'px') flag(name, '기본 글자 크기 적용 실패');
    for (const reason of result.bad) flag(name, `${width}px / 글꼴 ${font}px · ${reason}`);
  }
}

async function inspectScreens(browser, font) {
  const ctx = await browser.newContext({ offline: true, serviceWorkers: 'block', acceptDownloads: false, reducedMotion: 'reduce' });
  ctx.setDefaultTimeout(6000);
  await ctx.routeWebSocket('**/*', socket => { flag(start, '외부 연결'); return socket.close(); });
  await ctx.route('**/*', route => {
    const r = route.request(), filename = allowed.get(r.url());
    if (r.isNavigationRequest() && filename?.endsWith('.html') && !r.frame().parentFrame()) return route.continue();
    flag(start, '다른 파일 또는 네트워크 요청');
    return route.abort();
  });
  const page = await ctx.newPage();
  page.on('pageerror', () => flag('HTML', '실행 오류'));
  page.on('popup', () => flag('HTML', '별도 창 열림'));
  page.on('download', () => flag('HTML', '자동 다운로드'));
  const session = await ctx.newCDPSession(page);
  await session.send('Page.setFontSizes', { fontSizes: { standard: font } });
  await page.goto(address(start));
  await examine(page, start);
  await checkLinks(page);
  await layout(page, start, font);
  for (const name of links.keys()) {
    if (pages.has(name)) continue;
    if (page.url() !== address(start)) await page.goto(address(start));
    const a = page.locator(`a[href="${name}"],a[href="./${name}"]`);
    await a.press('Enter');
    await page.waitForURL(address(name));
    await examine(page, name);
    await layout(page, name, font);
  }
  await ctx.close();
}
const browser = await createRequire(import.meta.url)('playwright').chromium.launch({
  args: ['--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-background-networking']
});
try {
  for (const name of expected) if (name.endsWith('.html')) checkStandalone(name);
  await inspectScreens(browser, 16);
  await inspectScreens(browser, 28);
  await inspectPrint(browser);
  assert.deepEqual([...issues], [], '학원 전달용 자료 확인 필요');
  console.log('SHOWCASE OK · 단독 파일 9개 · 상대 링크 8개 · 오프라인 화면 3종 × 너비 4종 × 글자 2종 · PDF 6종 13쪽');
} finally { await browser.close(); }
