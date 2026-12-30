// 사용법: node scripts/verify-sales-kit.mjs <압축을 푼 학원 키트 폴더>
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

if (!process.argv[2]) throw new Error('검사할 학원 키트 폴더가 필요합니다.');
const root = resolve(process.argv[2]), files = new Map(), issues = new Set();
for (const item of readdirSync(root, { recursive:true, withFileTypes:true })) {
  const file = join(item.parentPath ?? item.path, item.name);
  const name = relative(root, file).split(sep).join('/');
  if (item.isSymbolicLink()) issues.add(name + ' · 바로가기');
  else if (item.isFile()) files.set(name, file);
}
const demos = ['학원체험.html','수학체험.html'];
const pdfs = [...files.keys()].filter(n => /\.pdf$/i.test(n));
for (const name of ['시작.html', ...demos, 'docs/academy-trial.pdf','docs/academy-week.pdf',
  'public/handouts/english-review.pdf','docs/academy-review.pdf',
  'docs/academy-savings.html','docs/academy-savings.css','docs/academy-savings.js',
  'docs/academy-pilot-check.html','docs/academy-pilot-check.css','docs/academy-pilot-check.js',
  'docs/academy-tracker.html','docs/academy-tracker.css','docs/academy-tracker.js',
  'public/handouts/math-key.pdf','public/handouts/math-practice.pdf']) {
  if (!files.has(name)) issues.add(name + ' · 누락');
}
if (pdfs.length !== 6) issues.add('인쇄물 6종 필요');

// 운영 문서의 외부 참고 링크는 열지 않는다. 시연 파일은 자체 내용과 문서 내 이동만 허용한다.
function references(source) {
  const template = document.createElement('template');
  if (source != null) template.innerHTML = source;
  const doc = source == null ? document : template.content, urls = [];
  for (const el of doc.querySelectorAll('*')) {
    for (const attr of ['href','xlink:href','src','poster','action','formaction','background']) {
      if (el.hasAttribute(attr)) urls.push(el.getAttribute(attr));
    }
    if (el.matches('object[data]')) urls.push(el.getAttribute('data'));
    if (el.hasAttribute('srcset')) {
      for (const m of el.getAttribute('srcset').matchAll(/(?:^|,)\s*(data:[^\s]+|[^,\s]+)[^,]*/gi)) urls.push(m[1]);
    }
    if (el.matches('meta[http-equiv="refresh" i]')) urls.push(el.content.replace(/^.*?url\s*=\s*/i,''));
    const css = el.matches('style') ? el.textContent : el.getAttribute('style') || '';
    for (const m of css.matchAll(/(?:url\(\s*|@import\s+)["']?([^"')\s]+)/gi)) urls.push(m[1]);
  }
  return urls.filter(Boolean).map(s => s.trim()).filter(s => !/^(?:#|data:|blob:)/i.test(s));
}

async function inspectHtml(browser, parser, name, file) {
  const demo = demos.includes(name), base = pathToFileURL(file).href;
  const source = readFileSync(file,'utf8');
  const refs = await parser.evaluate(references, /\.css$/i.test(name) ? '<style>'+source+'</style>' : source);
  if (demo) {
    const page = await browser.newPage({ offline:true, serviceWorkers:'block', acceptDownloads:false });
    await page.context().route('**/*', route => {
      if (route.request().url() === base && route.request().isNavigationRequest()) return route.continue();
      issues.add(name + ' · 다른 파일 또는 네트워크 요청');
      return route.abort();
    });
    page.on('pageerror', () => issues.add(name + ' · 실행 오류'));
    try {
      await page.goto(base, { timeout:10000 });
      refs.push(...await page.evaluate(references));
      if (!(await page.locator('body').innerText()).trim()) issues.add(name + ' · 빈 시연 화면');
    } finally { await page.close(); }
  }
  for (const ref of new Set(refs)) {
    try {
      const target = new URL(ref,base);
      if (demo) {
        if (target.href.split('#')[0] !== base) issues.add(name + ' · 자체 실행 범위 밖의 참조');
      } else if (target.protocol === 'file:') {
        const local = relative(root,fileURLToPath(target)).split(sep).join('/');
        if (!files.has(local)) issues.add(name + ' · 없는 상대 경로 ' + local);
      }
    } catch { issues.add(name + ' · 경로 해석 실패'); }
  }
}

// PDF의 벡터·이미지 QR을 모두 확인한다. 가로·세로 1:1:3:1:1 표지 세 개가 직각을 이루는지 검사한다.
async function inspectPdf(encoded) {
  function hasQr({ data, width:w, height:h }) {
    const dark = (x,y) => { const i=(y*w+x)*4; return data[i]+2*data[i+1]+data[i+2] < 560; };
    const match = a => a.length === 5 && a.every((v,i) =>
      Math.abs(v - (i === 2 ? 3 : 1)*a[2]/3) <= a[2]/6 + 0.2);
    const points = [];
    for (let y = 0; y < h; y += 2) {
      const runs = [];
      for (let x = 0, start = 0; x < w; start = x) {
        const ink = dark(x,y);
        while (x < w && dark(x,y) === ink) x++;
        runs.push(x-start);
        if (runs.length > 5) runs.shift();
        if (!ink || runs[2] < 5 || !match(runs)) continue;
        const cx = x-runs[4]-runs[3]-Math.ceil(runs[2]/2), m = runs[2]/3;
        const vertical = [0,0,0,0,0];
        for (const step of [-1,1]) {
          let r = y + (step > 0 ? 1 : 0);
          for (let i=0; i<3; i++) {
            while (r >= 0 && r < h && dark(cx,r) === (i !== 1)) { vertical[2+i*step]++; r+=step; }
          }
        }
        if (!match(vertical) || Math.abs(vertical[2] - runs[2]) > m) continue;
        if (!points.some(p => Math.abs(cx-p.x)<m && Math.abs(y-p.y)<4*m)) points.push({x:cx,y,m});
      }
    }
    return points.some(p => points.some(a => Math.abs(p.y-a.y)<4*p.m && Math.abs(p.x-a.x)>9*p.m) &&
      points.some(b => Math.abs(p.x-b.x)<4*p.m && Math.abs(p.y-b.y)>9*p.m));
  }

  const lib = await import('/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const task = lib.getDocument({ data:Uint8Array.from(atob(encoded),s => s.charCodeAt(0)), isEvalSupported:false });
  const problems = [];
  try {
    const doc = await task.promise;
    const { info } = await doc.getMetadata();
    if (info.Author?.trim()) problems.push('문서 작성자 정보');
    for (let n=1; n<=doc.numPages; n++) {
      const page = await doc.getPage(n), flag = reason => problems.push(n+'쪽 '+reason);
      const body = (await page.getTextContent()).items.map(i => i.str).join(' ');
      if (!body.trim()) flag('검사할 문자 없음');
      const notes = await page.getAnnotations();
      if (notes.some(a => a.subtype === 'Link' || a.url || a.dest)) flag('링크');
      const text = [body, ...notes.flatMap(a => [a.contentsObj?.str, a.fieldValue]),
        ...(n === 1 ? [info.Title,info.Keywords,info.Subject] : [])].join(' ').normalize('NFKC');
      if (/https?:\/\/|www\.|[a-z0-9-]+\.(?:com|net|org|kr|edu|app|io|invalid)\b|suneung-?siljeon\.|markingday\.|localhost:/i.test(text.replace(/\s/g,''))) flag('서비스 주소');
      const contact = /[\w.+%-]+\s*@\s*[\w.-]+\.[a-z]{2,}|(?<!\d)(?:01[016789]|02|0[3-6]\d)[. -]?\d{3,4}[. -]?\d{4}(?!\d)/i;
      const identity = /(?<!\d)\d{6}[- ]?[1-8]\d{6}(?!\d)|(?:학생명|이름|성명|연락처)\s*:\s*[가-힣]{2,4}/;
      if (contact.test(text) || identity.test(text)) flag('개인정보 의심');
      const viewport = page.getViewport({ scale:2.5 }), canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext:ctx, viewport }).promise;
      if (hasQr(ctx.getImageData(0,0,canvas.width,canvas.height))) flag('QR 표지');
      canvas.width = 0;
    }
    return { pages:doc.numPages, problems };
  } finally { await task.destroy(); }
}

const browser = await createRequire(import.meta.url)('playwright').chromium.launch();
let htmlCount = 0, pageCount = 0;
try {
  // 로컬 라이브러리 두 개만 가상 주소로 제공한다. 서버·CDN은 사용하지 않는다.
  const parser = await browser.newPage({ offline:true, serviceWorkers:'block' });
  await parser.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://localhost') return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType:'text/html', body:'<!doctype html>' });
    if (!/^\/pdf(?:\.worker)?\.min\.mjs$/.test(url.pathname)) return route.abort();
    const path = fileURLToPath(new URL('../public/vendor/pdfjs'+url.pathname,import.meta.url));
    return route.fulfill({ path, contentType:'text/javascript' });
  });
  await parser.goto('http://localhost/');
  for (const [name,file] of files) {
    if (!/\.(?:html?|css)$/i.test(name)) continue;
    await inspectHtml(browser, parser, name, file);
    if (/\.html?$/i.test(name)) htmlCount++;
  }
  for (const name of pdfs) {
    const result = await parser.evaluate(inspectPdf, readFileSync(files.get(name)).toString('base64'));
    for (const reason of result.problems) issues.add(name + ' · ' + reason);
    pageCount += result.pages;
  }
} finally { await browser.close(); }
for (const issue of issues) console.error(issue);
console.log('SALES KIT ' + (issues.size ? 'FAIL' : 'OK') + ' · HTML ' + htmlCount + '개 · PDF ' + pdfs.length + '종 ' + pageCount + '쪽');
if (issues.size) process.exitCode = 1;
