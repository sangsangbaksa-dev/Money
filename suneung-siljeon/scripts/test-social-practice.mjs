// 공개 연습 25문항을 교재와 대조하고, 남은 문제만 재도전하고 인쇄하는 흐름을 확인한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { questions } from '../public/intro/social-data.js';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost', target = base + '/social.html';
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const key = '3252454153432411532315124';
const all = Array.from({length:25}, (_,i) => i+1);
const missed = [3,13,25];
const marks = [...key];
marks[2] = marks[24] = '1';
marks[12] = '';

// 인쇄용 위치표를 참조하지 않고, PDF의 문항 번호 기준선과 실제 인쇄 그림을 대조한다.
async function materials(page) {
  const { papers, errors } = await page.evaluate(async ids => {
    const { readClipPdf } = await import('/js/lib/clip-document.js');
    const papers = {}, images = [...document.querySelectorAll('#clip-print-root img')];
    const originals = [], errors = [];
    // JPEG의 가장자리 흰 여백을 제외하고 본문의 진한 획 분포를 비교한다.
    function ink(source, top=0, bottom=source.naturalHeight) {
      const canvas = document.createElement('canvas');
      const w = canvas.width = source.naturalWidth || source.width;
      const h = canvas.height = bottom-top;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(source,0,-top);
      const px = ctx.getImageData(0,0,w,h).data;
      let x0=w, y0=h, x1=0, y1=0;
      const points = [], bins = Array(16*12).fill(0);
      for (let p=0; p<w*h; p++) {
        if (px[p*4] > 145 || !px[p*4+3]) continue;
        const x=p%w, y=Math.floor(p/w);
        x0=Math.min(x0,x); x1=Math.max(x1,x);
        y0=Math.min(y0,y); y1=Math.max(y1,y);
        points.push(p);
      }
      if (points.length < 500) throw Error('빈 문제 그림');
      for (const p of points) {
        const x = Math.floor((p%w-x0)*16/(x1-x0+1));
        const y = Math.floor((Math.floor(p/w)-y0)*12/(y1-y0+1));
        bins[y*16+x]++;
      }
      return bins.map(n => n/points.length);
    }
    for (const name of ['reading','sheet','key','solutions']) {
      const pdf = await fetch('/handouts/social-'+name+'.pdf', { credentials:'omit' });
      const job = {};
      papers[name] = [];
      try {
        const book = await readClipPdf(await pdf.blob(),job);
        for (let i=1; i<=book.numPages; i++) {
          const sheet = await book.getPage(i);
          const view = sheet.getViewport({scale:2});
          if (Math.abs(view.width-1190)>4 || Math.abs(view.height-1684)>4) throw Error('A4 크기가 아닙니다.');
          const {items} = await sheet.getTextContent({disableNormalization:true});
          papers[name].push(items.map(t => t.str).join('').replace(/\s/g,''));
          if (name === 'reading') {
            const labels = items.filter(t => /^\d+\.$/.test(t.str.trim()) && t.transform[4]<50);
            const y = t => Math.round(view.height - t.transform[5]*2);
            for (const [j,mark] of labels.entries()) {
              const n = parseInt(mark.str,10);
              if (!ids.includes(n)) continue;
              const canvas = document.createElement('canvas');
              canvas.width = Math.ceil(view.width);
              canvas.height = Math.ceil(view.height);
              await sheet.render({canvasContext:canvas.getContext('2d'),viewport:view}).promise;
              const bottom = labels[j+1] ? y(labels[j+1])-34 : canvas.height-94;
              originals[ids.indexOf(n)] = ink(canvas, y(mark)-30,bottom);
            }
          }
          sheet.cleanup();
        }
      } finally { await job.open?.destroy(); }
    }
    for (const img of images) {
      await img.decode();
      const actual = ink(img);
      errors.push(originals.map(bins => bins.reduce((sum,v,i) => sum+Math.abs(actual[i]-v),0)));
    }
    return {papers,errors};
  },missed);
  assert.deepEqual(Object.values(papers).map(p=>p.length),[5,1,1,3]);
  for (const [i,row] of errors.entries()) {
    assert.equal(row.length,3);
    assert.ok(row[i]<0.3 && row.every((v,j) => i===j || v>row[i]+0.1), missed[i]+'번 원문이 다릅니다.');
  }
  const printedKey = [...papers.key[0].matchAll(/(\d+)([①-⑤])2/g)].sort((a,b)=>+a[1]-b[1]);
  assert.deepEqual(printedKey.map(m => +m[1]),all);
  assert.equal(printedKey.map(m => '⓪①②③④⑤'.indexOf(m[2])).join(''), key);
  const compact = text => text.replace(/\s/g,'');
  for (const [i,q] of questions.entries()) {
    const prompt = q.stem + q.passage + (q.table?.flat().join('') || '') +
      q.choices.map((s,j) => '①②③④⑤'[j]+s).join('');
    assert.ok(papers.reading[Math.floor(i/5)].includes(compact(prompt)), (i+1)+'번 지문 또는 선택지');
    assert.ok(papers.sheet[0].includes((i+1)+'12345'));
    const note = (i+1)+'번'+q.topic+'정답'+'⓪①②③④⑤'[key[i]]+q.explanation;
    assert.ok(papers.solutions.some(p=>p.includes(compact(note))), (i+1)+'번 해설');
  }
}

async function verify(width) {
  const touch = width === 360;
  const ctx = await browser.newContext({
    viewport:{width, height:820}, locale:'ko-KR', hasTouch:touch, reducedMotion:'reduce',
    colorScheme:touch ? 'light' : 'dark', serviceWorkers:'block', offline:engine !== 'firefox',
  });
  const page = await ctx.newPage(), errors = [], requested = [];
  page.setDefaultTimeout(16000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('download', () => errors.push('파일 저장'));
  await ctx.routeWebSocket('**/*', ws => { errors.push('소켓'); return ws.close(); });
  await ctx.route('**/*', route => {
    const req = route.request(), url = new URL(req.url()), name = url.pathname;
    if (url.protocol === 'blob:' && url.origin === base && req.method() === 'GET' && req.resourceType() === 'image') return route.continue();
    const source = path.resolve(root, '.' + name);
    if (url.origin !== base || url.search || req.method() !== 'GET' || !source.startsWith(root) ||
        !/\.(?:html|svg|webp|css|m?js|woff2|bcmap|ttf|pfb|wasm|pdf)$/.test(name) ||
        /\/(?:account|store|config|exam-recordings)\.js$|zip/i.test(name)) {
      errors.push('예상 밖의 요청 ' + req.resourceType());
      return route.abort();
    }
    requested.push(name);
    return route.fulfill({path:source});
  });
  await page.addInitScript(() => {
    window.used = [];
    for (const key of ['localStorage','sessionStorage','indexedDB','caches']) {
      Object.defineProperty(window,key,{ get() { window.used.push(key); throw Error(key); } });
    }
    window.print = () => dispatchEvent(new Event('beforeprint'));
  });

  const el = selector => page.locator(selector);
  const click = selector => touch ? el(selector).tap() : el(selector).click();
  const numbers = selector => el(selector).evaluateAll(nodes => nodes.map(n => +n.value));
  const chosen = () => numbers('#sq-choices [aria-pressed=true]');
  const answer = value => click('#sq-choices button[value="' + value + '"]');
  const go = n => click('#ss-numbers button[value="' + n + '"]');
  const fit = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1));
  async function confirm(selector, accept, reason) {
    const prompt = page.waitForEvent('dialog').then(async dialog => {
      const message = dialog.message();
      if (accept) await dialog.accept();
      else await dialog.dismiss();
      return message;
    });
    const [message] = await Promise.all([prompt, click(selector)]);
    assert.match(message, reason);
  }
  async function question(n) {
    const item = questions[n-1];
    assert.deepEqual(await numbers('#ss-numbers [aria-current=true]'),[n]);
    assert.equal(await el('#sq-title').textContent(), n+'번 '+item.stem);
    assert.deepEqual(await el('#sq-choices button span:last-child').allTextContents(),item.choices);
    assert.deepEqual(await el('#ss-question tr').evaluateAll(rows =>
      rows.map(row => Array.from(row.cells, cell => cell.textContent))),item.table || []);
    assert.deepEqual(await el('#sq-passage').allTextContents(),item.passage ? [item.passage] : []);
    assert.ok(await el('#ss-result').isHidden());
    await fit();
  }
  async function pad(ids, answers) {
    await click('#ss-pad');
    await el('#cp-dialog[open]').waitFor();
    assert.deepEqual(await numbers('#cp-numbers button'),ids);
    for (const [i,value] of answers.entries()) {
      assert.deepEqual(await numbers('#cp-numbers [aria-current=true]'),[ids[i]]);
      await click(value ? '#cp-choices button[value="'+value+'"]' : '#cp-blank');
    }
    await click('#cp-apply');
    await el('#cp-dialog').waitFor({state:'detached'});
    await el('#ss-grade:enabled').waitFor();
    assert.deepEqual(await el('#ss-numbers b').allTextContents(), answers.map(v => v || '·'));
  }
  async function result(left, round) {
    await el('#ss-result').waitFor();
    assert.equal(await el('#ss-score').textContent(), '처음 맞힌 문항 22개 · 44점');
    assert.equal(await el('#ss-summary').textContent(), round
      ? '다시 맞힌 문항 '+(3-left.length)+'개 · 남은 문항 '+left.length+'개' : '25문항 중 오답 2개 · 빈칸 1개');
    assert.deepEqual(await el('#ss-list li strong').allTextContents(),left.map(n => n+'번'));
    for (const id of ['retry','print']) assert.equal(await el('#ss-'+id).isVisible(), !!left.length);
    assert.ok(await el('#ss-solutions').isHidden());
    assert.ok(await el('#ss-pad').isHidden());
    await fit();
  }
  async function retry(ids) {
    await click('#ss-retry');
    assert.deepEqual(await numbers('#ss-numbers button'),ids);
    assert.deepEqual(await el('#ss-numbers b').allTextContents(),ids.map(() => '·'));
    assert.deepEqual(await chosen(),[]);
    assert.equal(await el('#ss-solutions h3').count(),0);
    await question(ids[0]);
  }
  async function print(ids, first) {
    await click('#ss-print');
    await el('#clip-print:enabled').waitFor();
    await click('#clip-print');
    await page.emulateMedia({media:'print'});
    const sheet = el('#clip-print-root');
    await sheet.waitFor();
    assert.equal(await sheet.locator('.clip-print-page').count(),1);
    assert.deepEqual(await sheet.locator('img').evaluateAll(imgs => imgs.map(img=>img.alt)), ids.map(n=>'원문 '+n+'번'));
    assert.equal(await sheet.locator('.clip-print-answer').count(),ids.length);
    assert.ok(await el('#ss-main').isHidden());
    if (first && !touch) await materials(page);
    if (engine === 'chromium') {
      const file = await page.pdf({preferCSSPageSize:true});
      const output = file.toString('latin1');
      assert.equal((output.match(/\/Type\s*\/Page\b/g) || []).length,1);
      const size = output.match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/);
      assert.ok(size && Math.abs(+size[1]-595)<2 && Math.abs(+size[2]-842)<2);
    }
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await page.emulateMedia({media:'screen'});
    await click('#clip-close');
    if (await el('#clip-end').isVisible()) await click('#clip-end');
    await el('#clip-sheet').waitFor({state:'detached'});
    assert.equal(await el('#clip-print-root').count(),0);
  }

  try {
    await page.goto(target);
    await el('#sq-title').waitFor();
    const initial = await page.evaluate(() => history.state);
    await question(1);
    assert.deepEqual(await numbers('#ss-numbers button'),all);
    assert.ok(await el('#ss-prev').isDisabled());
    assert.equal(await el('#ss-solutions h3').count(),0);
    await click('#ss-grade');
    assert.match(await el('#ss-notice').textContent(),/하나 이상|한 문항/);
    await answer(3);
    await answer(3);
    assert.deepEqual(await chosen(),[3]);
    await click('#ss-next');
    await question(2);
    await click('#ss-prev');
    assert.deepEqual(await chosen(),[3]);
    await click('#sq-clear');
    assert.deepEqual(await chosen(),[]);
    // 문제 아래서 답을 지우면 미입력으로 돌아간다. 답안지에서 지정한 빈칸과 구별한다.
    await click('#ss-pad');
    await el('#cp-dialog[open]').waitFor();
    assert.deepEqual(await numbers('#cp-numbers [aria-current=true]'),[1]);
    await click('#cp-close');
    await el('#ss-grade:enabled').waitFor();
    if (touch) {
      await click('#ss-progress');
      assert.deepEqual(await numbers('#ss-numbers button:focus'),[1]);
    }
    await go(25);
    await question(25);
    await go(1);

    // 휴대폰에서는 한 문제씩, 큰 화면에서는 종이에 풀었다고 가정해 번호별로 입력한다.
    if (touch) {
      for (const n of all) {
        await question(n);
        const value = marks[n-1];
        if (value) await answer(value);
        assert.deepEqual(await chosen(),value ? [+value] : []);
        if (n < 25) await click('#ss-next');
      }
    } else {
      await pad(all,marks);
      await click('#ss-pad');
      await el('#cp-dialog[open]').waitFor();
      assert.equal(await el('#cp-numbers button[value="13"] b').textContent(),'빈칸');
      assert.ok(await el('#cp-apply').isEnabled());
      await click('#cp-close');
      await el('#ss-grade:enabled').waitFor();
    }
    await confirm('#ss-grade',false,/1개.*빈칸/);
    assert.equal(await el('#ss-count').textContent(),'24 / 25 표시');
    await confirm('#ss-grade',true,/1개.*빈칸/);
    await result(missed,0);
    assert.deepEqual(await el('#ss-list li span:last-child').allTextContents(),['내 답 1','빈칸','내 답 1']);
    assert.ok(!requested.some(url => url.endsWith('.pdf')));
    await print(missed,true);
    await retry(missed);

    // 재시험의 1·2·3번을 원문 번호로 오인하지 않도록 원래의 3·13·25번만 보여 준다.
    await pad(missed,['5','1','4']);
    await click('#ss-grade');
    await result([13],1);
    await print([13],false);
    await retry([13]);
    await answer(5);
    await click('#ss-next');
    await result([13],2);
    await retry([13]);
    await answer(2);
    await click('#ss-grade');
    await result([],3);

    await click('#ss-explain summary');
    assert.deepEqual(await el('#ss-solutions > div > p:last-child').allTextContents(),questions.map(q=>q.explanation));
    const notes = await el('#ss-solutions .ss-answers').allTextContents();
    assert.equal(notes.length,25);
    for (const [i,line] of notes.entries()) {
      assert.equal(line, '정답 '+key[i]+' · 처음 쓴 답 '+(marks[i] || '빈칸') +
        (missed.includes(i+1) ? ' · '+(i===12 ? 3 : 1)+'회차에 다시 맞힘' : ''));
    }
    await confirm('#ss-reset',false,/처음/);
    assert.ok(await el('#ss-result').isVisible());
    await confirm('#ss-reset',true,/처음/);
    await question(1);
    assert.deepEqual(await el('#ss-numbers b').allTextContents(),all.map(() => '·'));
    assert.equal(await el('#ss-solutions h3,#ss-list li').count(),0);
    assert.deepEqual(await page.evaluate(() => [window.used,history.state]),[[],initial]);
    assert.equal(page.url(),target);
    assert.deepEqual(errors,[]);
    console.log(engine,width,'통합사회 25문항·44점 보존·반복 오답·원문 인쇄·초기화 통과');
  } finally { await ctx.close(); }
}

try {
  await Promise.all([verify(360),verify(1280)]);
} finally { await browser.close(); }
