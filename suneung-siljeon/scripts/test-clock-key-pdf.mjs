// 정답표는 모두 메모리에서 합성한다. 실제 PDF.js 판독과 지연·취소·권한 처리 검사를 나눈다.
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { SUBJECTS28, subjectSpec } from '../public/js/domain/data.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const range = n => Array.from({ length:n }, (_, i) => i + 1);
const sample = key => subjectSpec('y28', key, 'sample28');
const specs = [...Object.keys(SUBJECTS28).map(sample), subjectSpec('y28', 'math')];
const keys = specs.map((spec, i) => ({
  subject:spec.name === '제2외국어/한문' ? '' : spec.name,
  form:i % 3 === 0 ? '홀수형' : i % 3 === 1 ? '짝수형' : '',
  answers:range(spec.q).map(n => String(spec.short?.includes(n) ?
    (n === spec.short[0] ? 0 : n * 3) : (n + i) % 5 + 1))
}));

function table({ subject, form, answers }, issue) {
  const columns = answers.length === 45 ? 3 : 5, lines = answers.length / columns;
  const title = (subject ? subject + ' 영역 ' : '') + '정답표' + (form ? ' (' + form + ')' : '');
  let out = '<h3>' + title + '</h3><table>';
  for (let i = 0; i <= lines; i++) {
    if (issue === 'missing' && i === 2) continue;
    out += '<tr>';
    for (let col = 0; col < columns; col++) {
      const n = col * lines + i;
      const answer = answers[n - 1];
      const text = issue === 'multi' && n === 2 ? '①②' : '①②③④⑤'[+answer - 1] || answer;
      const cells = i ? [issue === 'duplicate' && n === 2 ? 1 : n, text, 2] : ['문항','정답','배점'];
      if (issue === 'points' && col === 0) cells.pop();
      out += cells.map(s => '<td>' + s + '</td>').join('');
    }
    out += '</tr>';
  }
  return out + '</table>';
}

const browser = await chromium.launch();
const errors = [];
try {
  const generator = await browser.newPage({ offline:true, serviceWorkers:'block' });
  const pages = [...keys.map(k => table(k)), ...['missing','duplicate','multi','points'].map(t => table(keys[0], t)),
    '<img alt="">', '<p>PRIVATE_9876</p>' + table(keys[0])];
  await generator.setContent('<meta charset="utf-8"><style>@page{size:A4;margin:10mm}section{break-after:page}' +
    'section:last-child{break-after:auto}table{border-collapse:collapse}td{border:1px solid;width:38px;' +
    'text-align:center;padding:4px 2px}body{font:14px/1.3 Arial,sans-serif}</style>' +
    pages.map(content => '<section>' + content + '</section>').join(''));
  await generator.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.getContext('2d').fillText('1:2 2:3 3:4 4:5', 0, 24);
    const img = document.querySelector('img');
    img.src = canvas.toDataURL();
    await img.decode();
    await document.fonts.ready;
  });
  const pdf = await generator.pdf({ preferCSSPageSize:true });
  await generator.close();

  async function setup(mock = false) {
    const page = await browser.newPage({ serviceWorkers:'block' });
    page.on('pageerror', error => errors.push(error.message));
    await page.context().route('**/*', route => {
      const req = route.request(), u = new URL(req.url()), file = path.resolve(root, '.' + u.pathname);
      if (req.method() === 'GET' && !req.postData() && u.origin === origin && !u.search) {
        if (u.pathname === '/') return route.fulfill({ contentType:'text/html', body:'<!doctype html><meta charset="utf-8">' });
        if (mock && u.pathname === '/vendor/pdfjs/pdf.min.mjs') return route.fulfill({ contentType:'text/javascript',
          body:'export const GlobalWorkerOptions={}, PermissionFlag={PRINT:4,COPY:16}, getDocument=()=>window.testDocument();' });
        if (file.startsWith(root) && /^\/(?:intro\/clock-key-pdf\.js|js\/(?:lib|domain|exam)\/[\w-]+\.js|vendor\/pdfjs\/[\w./-]+)$/.test(u.pathname)) {
          return route.fulfill({ path:file, ...(file.endsWith('.mjs') ? { contentType:'text/javascript' } : {}) });
        }
      }
      errors.push('허용하지 않은 요청');
      return route.abort();
    });
    await page.goto(origin);
    await page.evaluate(async () => {
      const { openKeyPdf } = await import('/intro/clock-key-pdf.js');
      const { SUBJECTS28, subjectSpec } = await import('/js/domain/data.js');
      window.openKey = openKeyPdf;
      window.specs = [...Object.keys(SUBJECTS28).map(key => subjectSpec('y28', key, 'sample28')), subjectSpec('y28','math')];
      window.rejected = async (pending, pattern, name = 'ClockKeyError') => {
        try { await pending; } catch (e) {
          if (e.name === name && (!pattern || pattern.test(e.message)) &&
              !/PRIVATE|9876|\.pdf|http:|TypeError|NaN/.test(e.message) && e.message.length < 100) return;
          throw Error('허용하지 않은 오류 · ' + name + ' ' + pattern);
        }
        throw Error('판독을 거부해야 합니다 · ' + pattern);
      };
    });
    return page;
  }
  const page = await setup();
  const output = await page.evaluate(async base64 => {
    const file = new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], 'PRIVATE_9876.pdf', { type:'application/pdf' });
    const api = openKey(file), results = [];
    const total = await api.pages;
    const read = i => api.read(i + 1, specs[i], i === 1 ? specs[7] : i === 7 ? specs[1] : undefined);
    for (let i = 0; i < specs.length; i++) results.push(await read(i));
    for (const n of [0, 1.5, total + 1, '1', NaN]) await rejected(api.read(n, specs[0]), /쪽 번호/);
    await rejected(api.read(1, specs[2]), /과목/);
    await rejected(api.read(2, specs[7], specs[1]), /단답형/);
    await rejected(api.read(8, specs[1], specs[7]), /단답형/);
    for (const [i, pattern] of [/빠진/, /중복/, /복수/, /배점/, /글자/, /문항/].entries()) {
      await rejected(api.read(9 + i, specs[0]), pattern);
    }
    const early = rejected(read(0), null, 'AbortError');
    const last = await read(1);
    await early;
    const again = await read(0);
    api.destroy();
    api.destroy();
    await rejected(read(0), null, 'AbortError');
    const closed = openKey(file);
    closed.destroy();
    await rejected(closed.pages, null, 'AbortError');
    for (const bad of [null, new File([], 'empty.pdf'), new File(['PRIVATE'], 'test.txt'), new File(['PRIVATE'], 'test.pdf')]) {
      const broken = openKey(bad);
      await rejected(broken.pages, /PDF/);
      broken.destroy();
    }
    return { total, results, last, again, local:localStorage.length, session:sessionStorage.length };
  }, pdf.toString('base64'));
  assert.deepEqual(output, { total:pages.length, results:keys, last:keys[1], again:keys[0], local:0, session:0 });
  await page.close();
  // 브라우저별 타이밍에 기대지 않고 PDF.js의 열기·쪽 가져오기·읽기 단계를 각각 멈춰 본다.
  const delayed = await setup(true);
  const counts = await delayed.evaluate(async () => {
    const fake = () => new File(['x'], 'PRIVATE_9876.PDF');
    const forever = () => new Promise(() => {});
    const invalid = () => Object.assign(Error('PRIVATE_9876'), { name:'ClockKeyError' });
    const items = Array.from({ length:45 }, (_, i) => ({
      str:(i+1) + ':' + (i%5 + 1), transform:[10,0,0,10,10,800-i*14]
    }));
    const limit = [...items, ...Array(7999 - items.length).fill({ str:'    ' })];
    limit.push({ str:' '.repeat(32000 - limit.reduce((sum, item) => sum + item.str.length, 0)) });
    const data = { 1:limit, 2:[...limit, { str:'' }], 3:[...limit.slice(0,-1), { str:limit[7999].str + ' ' }],
      4:[{ str:' '.repeat(4097) }] };
    let pause, started, mode = '', created = 0, destroyed = 0, streams = 0, releases = 0;
    let acquired = 0, cleaned = 0, cancelled = 0, valid = true;
    const reset = () => { pause = new Promise(resolve => { started = resolve; }); };
    window.testDocument = () => {
      created++;
      const doc = {
        numPages:mode === 'invalid' ? 0 : 8,
        getPermissions() { return mode === 'copy' ? [4] : mode === 'print' ? [16] : null; },
        getPage(number) {
          if (number === 7) { started(); return forever(); }
          acquired++;
          return {
            cleanup() { cleaned++; },
            streamTextContent() {
              streams++;
              let index = 0;
              const parts = data[number] || items;
              return { getReader:() => ({
                read() {
                  if (number === 5) throw invalid();
                  if (number === 6) { started(); return forever(); }
                  if (index >= parts.length) return { done:true };
                  const batch = parts.slice(index, index + 411);
                  index += batch.length;
                  return { value:{ items:batch }, done:false };
                },
                cancel(reason) {
                  valid &&= reason instanceof Error;
                  cancelled++;
                  return forever();
                },
                releaseLock() { releases++; }
              }) };
            }
          };
        }
      };
      let promise = Promise.resolve(doc);
      if (mode === 'password') promise = Promise.reject(Object.assign(invalid(), { name:'PasswordException' }));
      if (mode === 'pending') { started(); promise = forever(); }
      return { promise, destroy() { destroyed++; return Promise.reject(invalid()); } };
    };
    async function check() {
      const large = Object.defineProperty(fake(), 'size', { value:60 * 1024 * 1024 + 1 });
      await rejected(openKey(large).pages, /60MB/);
      for (const [issue, pattern] of [['print',/제한/], ['copy',/제한/], ['password',/암호/], ['invalid',/PDF/]]) {
        mode = issue;
        const doc = openKey(fake());
        await rejected(doc.pages, pattern);
        doc.destroy();
        doc.destroy();
      }
      for (mode of ['file','pending']) {
        reset();
        const file = fake();
        if (mode === 'file') file.arrayBuffer = () => { started(); return forever(); };
        const doc = openKey(file);
        await pause;
        doc.destroy();
        await rejected(doc.pages, null, 'AbortError');
      }
      mode = '';
      const doc = openKey(fake()), read = n => doc.read(n, specs[0]);
      const limitResult = await read(1);
      for (const n of [2,3,4]) await rejected(read(n), /글자가 너무/);
      await rejected(read(5), /읽지 못했습니다/);
      for (const n of [6,7]) {
        reset();
        const prior = rejected(read(n), null, 'AbortError');
        await pause;
        await read(8);
        await prior;
      }
      reset();
      const last = rejected(read(6), null, 'AbortError');
      await pause;
      doc.destroy();
      doc.destroy();
      await last;
      return { created, destroyed, streams, releases, acquired, cleaned, cancelled, valid, limitResult };
    }
    return Promise.race([check(), new Promise((_, reject) => setTimeout(() => reject(Error('취소 지연')), 6000))]);
  });
  assert.deepEqual(counts.limitResult, { subject:'', form:'', answers:range(45).map(n => String((n-1)%5+1)) });
  assert.equal(counts.created, 6);
  assert.equal(counts.destroyed, counts.created);
  assert.equal(counts.releases, counts.streams);
  assert.equal(counts.cleaned, counts.acquired);
  assert.equal(counts.cancelled, 6);
  assert.equal(counts.valid, true);
  await delayed.close();
  assert.deepEqual(errors, []);
  console.log('정답표 PDF 통과 · 7과목, 수학 두 배열과 0, 쪽 전환, 오류 복구, 미표기와 문형');
} finally { await browser.close(); }
