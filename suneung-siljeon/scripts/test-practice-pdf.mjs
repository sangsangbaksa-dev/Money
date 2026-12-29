// node scripts/test-practice-pdf.mjs [--build]
// --build 플래그는 검증한 PDF만 새로 생성한다. 기존 파일을 덮어쓰지 않는다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const source = new URL('../docs/math-practice.html', import.meta.url);
const target = new URL('../public/handouts/math-practice.pdf', import.meta.url);
const vendor = new URL('../public/vendor/pdfjs/', import.meta.url);
const build = process.argv.includes('--build');
const key = [4, 3, 2, 5, 17, 7]; // 1~4번은 보기 번호
const marks = '①②③④⑤';

// 보기 번호와 실제 수치가 혼동되지 않도록 서로 다른 방식으로 직접 푼다.
function solve() {
  const integers = (start, end) => Array.from({ length: end - start + 1 }, (_, i) => start + i);
  const one = integers(-20, 20).filter(a => ((2 - 3) * 2 + a) * 2 + 4 === 10);
  const two = integers(100, 999).filter(n => n % 2 === 0 && /^[0-4]+$/.test(n) && new Set(String(n)).size === 3);
  // 세 점을 지나는 이차식을 라그랑주 보간으로 계산한다.
  const points = [[-1, 0], [5, 0], [0, 5]];
  const three = points.reduce((s, [x, y]) => s + points.reduce(
    (v, [t]) => x === t ? v : v * (3 - t) / (x - t), y), 0);
  // 4y = 9 − 3x를 대입하고 16을 곱한 식의 판별식으로 접점을 검사한다.
  const four = integers(-20, 20).filter(k => 190 ** 2 === 4 * 25 * (297 + 16 * k));
  const five = integers(1, 40).filter(n => (n % 3 === 0) !== (n % 5 === 0));
  const f = x => 2 * x - 1, g = x => x * x + 5, h = x => f(g(x)) - g(f(x));
  const c = h(0), a = (h(1) + h(-1)) / 2 - c, b = (h(1) - h(-1)) / 2;
  const roots = [-1, 1].map(sign => (-b + sign * Math.sqrt(b * b - 4 * a * c)) / (2 * a));
  assert.ok(roots[0] !== roots[1] && roots.every(x => Math.abs(h(x)) < 1e-8));
  const six = roots.reduce((sum, x) => sum + x * x, 0);
  assert.ok(Math.abs(six - Math.round(six)) < 1e-8);
  assert.equal(one.length, 1);
  assert.equal(four.length, 1);
  return [one[0], two.length, three, four[0], five.length, Math.round(six)];
}

async function checkGraph(page) {
  // 그림의 원점과 두 축의 눈금으로 SVG 좌표를 수학 좌표로 되돌린다.
  const { intercepts, error } = await page.locator('svg').evaluate(svg => {
    const point = (x, y) => [(x - 80) / 24, (188 - y) / 16];
    const intercepts = [...svg.querySelectorAll('circle')].map(el => point(el.cx.baseVal.value, el.cy.baseVal.value));
    const curve = svg.querySelector('.curve');
    const length = curve.getTotalLength();
    const error = Math.max(...Array.from({ length: 41 }, (_, i) => {
      const p = curve.getPointAtLength(length * i / 40);
      const [x, y] = point(p.x, p.y);
      return Math.abs(y - (9 - (x - 2) ** 2));
    }));
    return { intercepts, error };
  });
  assert.deepEqual(intercepts, [[-1, 0], [5, 0], [0, 5]]);
  assert.ok(error < 0.01, '3번 곡선과 식이 다릅니다.');
}

async function proof(page) {
  await page.goto(source.href);
  assert.equal(await page.locator('script,link,form,input,textarea,button,iframe,a,img').count(), 0);
  assert.equal(await page.locator('svg').count(), 1);
  const items = await page.locator('article').evaluateAll(nodes => nodes.map(node => ({
    number: node.querySelector('.number').textContent,
    prompt: node.querySelector('.prompt').textContent,
    choices: [...node.querySelectorAll('li')].map(li => li.textContent.trim()),
    graph: Boolean(node.querySelector('svg'))
  })));
  await checkGraph(page);
  const terms = [
    ['x³ − 3x² + ax + 4', 'x − 2', '나머지가 10'],
    ['0, 1, 2, 3, 4', '3장을', '세 자리 짝수'],
    ['이차함수', '−1, 5', 'y절편은 5', 'f(3)'],
    ['x² + y² − 4x + 6y + k = 0', '3x + 4y − 9 = 0', '접할 때'],
    ['1부터 40까지', '3의 배수', '5의 배수', '한 집합에만'],
    ['2x − 1', 'x² + 5', 'f(g(x)) = g(f(x))', '제곱의 합']
  ];
  const results = solve();
  assert.equal(items.length, 6);
  items.forEach(({ number, prompt, choices, graph }, i) => {
    for (const term of terms[i]) assert.ok(prompt.includes(term), term);
    assert.equal(number, (i + 1) + '.');
    assert.equal(graph, i === 2);
    assert.equal(choices.length, i < 4 ? 5 : 0);
    const values = choices.map((choice, j) => {
      assert.equal(choice[0], marks[j]);
      return Number(choice.slice(1));
    });
    assert.ok(values.every(Number.isInteger) && new Set(values).size === values.length);
    assert.equal(i < 4 ? values.indexOf(results[i]) + 1 : results[i], key[i], number);
  });
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 780 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + 'px');
  }
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 665, height: 1020 });
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('.paper')].every(paper =>
    paper.scrollHeight <= paper.clientHeight + 1 && paper.scrollWidth <= paper.clientWidth + 1)));
  const generated = await page.pdf({ format: 'A4', preferCSSPageSize: true, tagged: true });
  return { items, generated };
}

// 실제 통신 없이 앱의 종이 시험지 뷰어와 같은 pdf.js 및 워커 파일을 불러온다.
async function openViewer(browser) {
  const origin = 'http://127.0.0.1';
  const viewer = await browser.newPage({ offline: true, serviceWorkers: 'block' });
  const seen = new Set();
  await viewer.context().route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>PDF</title>' });
    if (!/^\/vendor\/pdfjs\/(pdf(\.worker)?\.min\.mjs|(?:cmaps|iccs|standard_fonts|wasm)\/[\w.-]+)$/.test(url.pathname))
      return route.abort();
    const file = url.pathname.slice('/vendor/pdfjs/'.length);
    seen.add(file);
    const type = file.endsWith('.mjs') ? 'text/javascript' : file.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream';
    return route.fulfill({ body: readFileSync(new URL(file, vendor)), contentType: type });
  });
  await viewer.goto(origin);
  return { viewer, seen };
}

async function render(viewer, file, items) {
  assert.ok(file.byteLength < 300 * 1024, file.byteLength + ' bytes');
  assert.ok(!/file:\/\/|[A-Z]:[\\/]Users[\\/]/i.test(file.toString('latin1')), '로컬 경로 노출');
  const pages = await viewer.evaluate(async data => {
    const base = '/vendor/pdfjs/';
    const pdf = await import(base + 'pdf.min.mjs');
    pdf.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
    const task = pdf.getDocument({
      data: Uint8Array.from(atob(data), char => char.charCodeAt(0)),
      cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/',
      wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/', isEvalSupported: false, enableXfa: false
    });
    const pages = [];
    try {
      const doc = await task.promise;
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const viewport = page.getViewport({ scale: 1 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let ink = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i] < 180) ink++;
        const text = (await page.getTextContent({ disableNormalization: true })).items.map(item => item.str).join('');
        const structure = await page.getStructTree();
        const hasTag = (node, role, alt = '') => Boolean(node && (
          (node.role === role && (node.alt || '').includes(alt)) ||
          node.children?.some(child => hasTag(child, role, alt))));
        const heading = hasTag(structure, 'H1');
        const graph = hasTag(structure, 'Figure', 'y축과 5에서 만나는 이차함수');
        pages.push({ text, width: viewport.width, height: viewport.height,
          annotations: (await page.getAnnotations()).length, ink, heading, graph });
        page.cleanup();
      }
      return pages;
    } finally {
      await task.destroy();
    }
  }, file.toString('base64'));
  const compact = text => text.replace(/\s/g, '');
  assert.equal(pages.length, 2);
  pages.forEach(({ text, width, height, annotations, ink, heading, graph }, i) => {
    assert.ok(heading, '문서 제목 태그가 빠졌습니다.');
    assert.equal(graph, i === 0, '그래프 설명 태그를 확인하세요.');
    assert.ok(Math.abs(width - 595) < 2 && Math.abs(height - 842) < 2);
    assert.ok(ink > 4000, '비어 있는 쪽 ' + (i + 1));
    assert.equal(annotations, 0);
    assert.doesNotMatch(text, /정답|해설|힌트|성명|수험번호|연락처|\uFFFD/);
    const body = compact(text);
    let previous = -1;
    items.forEach(({ number, prompt, choices }, j) => {
      const offset = body.indexOf(compact(number + prompt));
      if (Math.floor(j / 3) !== i) return assert.equal(offset, -1);
      assert.ok(offset > previous, number + ' 제시문 누락 또는 순서 뒤바뀜');
      previous = offset;
      if (choices.length) {
        const index = body.indexOf(compact(choices.join('')), offset);
        assert.ok(index > previous, number + ' 보기 불일치');
        previous = index;
      }
    });
  });
  return pages.map(page => compact(page.text));
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true, javaScriptEnabled: false, serviceWorkers: 'block' });
  const { items, generated } = await proof(page);
  const { viewer, seen } = await openViewer(browser);
  const expected = await render(viewer, generated, items);
  assert.ok(seen.has('pdf.min.mjs') && seen.has('pdf.worker.min.mjs'));
  if (build) {
    mkdirSync(new URL('.', target), { recursive: true });
    writeFileSync(target, generated, { flag: 'wx' });
  }
  const file = readFileSync(target);
  assert.deepEqual(await render(viewer, file, items), expected);
  console.log('공통수학 6문항 검산 및 PDF.js A4 2쪽 렌더 통과 · ' + file.length + ' bytes');
} finally {
  await browser.close();
}
