// 실제 편집기의 조판·인쇄를 사용합니다. 문제 대신 네 모서리에 식별 표식을 그린 합성 이미지만 씁니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const pub = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const rows = (seats, items) => seats.map((seat, i) => ({ seat, numbers:[items[i % items.length]] }));
const thirds = rows([4, 19, 293, 5000], [12, 91, 9999]);
const halves = rows([7, 8, 40, 100, 357], [12, 70, 9999]);
const eleven = rows([1, 8, 11, 42, 90, 507, 810, 940, 1920, 4590, 5000], [9999, 12, 91]);
try {
  const page = await browser.newPage({ offline:engine === 'chromium', serviceWorkers:'block',
    reducedMotion:'reduce', viewport:{ width:360, height:800 } });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/^https?:/, route => {
    const u = new URL(route.request().url());
    if (u.origin !== base || route.request().method() !== 'GET') {
      errors.push('외부 요청');
      return route.abort();
    }
    if (u.pathname === '/') return route.fulfill({ contentType:'text/html; charset=utf-8', body:
      '<!doctype html><html lang="ko"><head><title>PRIVATE</title><meta charset="utf-8">' +
      ['styles.css', 'css/theme.css', 'css/academy.css', 'css/clip-sheet.css', 'css/clip-print.css']
        .map(s => '<link rel="stylesheet" href="/' + s + '">').join('') +
      '</head><body class="clip-active"><main id="app">PRIVATE 학생 이름 · 정답 · 성적</main>' +
      '<dialog id="clip-sheet"><div class="clip-stack"><section id="clip-output">' +
      '<button id="clip-back">문제 다시 고르기</button><div id="clip-preview"></div></section></div></dialog></body></html>' });
    const file = path.resolve(pub, '.' + u.pathname);
    return file.startsWith(pub) ? route.fulfill({ path:file }).catch(() => route.abort()) : route.abort();
  });
  await page.goto(base);
  await page.evaluate(async () => {
    const { composeCuts } = await import('/js/lib/clip-print.js');
    const host = document.getElementById('clip-preview'), cuts = [];
    window.calls = 0;
    window.print = () => { window.calls++; dispatchEvent(new Event('beforeprint')); };
    window.corners = n => [[30 + n % 191, 170 - n % 107, 38 + n % 173], [48, 70, 204], [195, 43, 36], [13, 140, 84]];
    const sizes = [[12,605,320], [91,880,384], [9999,600,396], [70,690,550], [66,820,950], [93,600,171], [93,600,210]];
    for (const [number, width, height] of sizes) {
      const c = document.createElement('canvas');
      c.width = width; c.height = height;
      const ctx = c.getContext('2d');
      ctx.fillStyle = 'white'; ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#111'; ctx.font = '24px sans-serif';
      ctx.fillText(number + '. 두 수의 합을 구하시오.', 58, 40);
      ctx.fillRect(0, height / 2 - 9, width, 18);
      window.corners(number).forEach((rgb, i) => {
        ctx.fillStyle = 'rgb(' + rgb.join(',') + ')';
        ctx.fillRect(i % 2 ? width - 42 : 0, i > 1 ? height - 42 : 0, 42, 42);
      });
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      cuts.push({ number, width, height, page:1, url:URL.createObjectURL(blob) });
    }
    window.cuts = cuts;
    window.mount = ({ personal, mode, personalFirst }) => {
      const dialog = document.getElementById('clip-sheet');
      if (!dialog.open) dialog.showModal();
      window.current = true;
      window.stopPrint = composeCuts(host, cuts, { personal, mode, personalFirst, current:() => window.current });
    };
  });
  const byId = name => page.locator('#clip-' + name);
  const print = byId('print'), toggle = byId('strips'), root = byId('print-root');
  const ready = () => page.waitForSelector('#clip-print:enabled');
  const start = async (personal, personalFirst = true, mode = 'class') => {
    await page.evaluate(opts => window.mount(opts), { personal, mode, personalFirst });
    await ready();
  };
  const select = async (name, value) => { await byId(name).selectOption(value); await ready(); };
  const cut = async () => { await toggle.click(); await ready(); };
  const uncut = async () => {
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('.clip-strip').count(), 0);
  };
  const restore = async () => {
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await page.emulateMedia({ media:'screen' });
    assert.equal(await page.locator('#clip-print-root,body.clip-printing').count(), 0);
    assert.equal(await page.title(), 'PRIVATE');
  };
  async function inspect(selected, slots) {
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('.clip-print-note').innerText(), /단면 인쇄.*점선.*잘라/);
    const count = Math.ceil(selected.length / slots);
    assert.equal(await page.locator('.clip-print-status').innerText(), 'A4 · ' + selected.length + '명 · ' + count + '쪽');
    await print.click();
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('body>:visible:not(#clip-print-root)').count(), 0);
    assert.equal(await page.title(), '개인 복습지 · 잘라 쓰기');
    for (const key of ['kind', 'margin', 'scope', 'range', 'strips', 'print']) assert.ok(await byId(key).isDisabled(), key);
    const groups = await root.evaluate((el, slots) => [...el.children].map(paper => {
      const bounds = paper.getBoundingClientRect();
      if (!paper.matches('.clip-print-page.clip-strip-page')) throw Error('다른 양식 혼입');
      return [...paper.children].map((card, i, all) => {
        const area = card.getBoundingClientRect(), head = card.querySelector('.clip-strip-head');
        const band = head.getBoundingClientRect(), image = card.querySelector('.clip-print-crop img');
        const crop = image.getBoundingClientRect(), cut = window.cuts.find(c => c.url === image.src);
        const before = getComputedStyle(card, '::before').borderTopStyle === 'dashed';
        const after = getComputedStyle(card, '::after').borderTopStyle === 'dashed';
        if (before !== (i > 0) || after !== (i === all.length - 1 && all.length < slots)) throw Error('재단선 위치');
        if (!card.matches('.clip-strip[data-seat]') || card.querySelectorAll('img').length !== 1 ||
            !image.complete || !cut || Math.abs(crop.width / crop.height - cut.width / cut.height) > 0.002 ||
            Math.abs(area.height * slots - bounds.height) > 1 || Math.abs(area.top - bounds.top - i * area.height) > 1 ||
            band.top < area.top + 28 || band.bottom > crop.top + 0.1 || crop.bottom > area.bottom - 28 ||
            crop.left < area.left + 28 || crop.right > area.right - 28) throw Error('문제 누락, 비율, 경계');
        return {
          seat:+card.dataset.seat, number:cut.number, alt:image.alt,
          header:[...head.children].map(x => x.textContent),
          x:(crop.left - bounds.left) / bounds.width, y:(crop.top - bounds.top) / bounds.height,
          width:crop.width / bounds.width, height:crop.height / bounds.height,
          dx:20 / cut.width, dy:20 / cut.height, edge:(area.bottom - bounds.top) / bounds.height
        };
      });
    }), slots);
    assert.equal(groups.length, count);
    for (const [i, group] of groups.entries()) {
      const expected = selected.slice(i * slots, (i + 1) * slots);
      assert.deepEqual(group.map(({seat, number, alt, header}) => [seat, number, alt, header]),
        expected.map(({seat, numbers:[n]}) => [seat, n, '원문 ' + n + '번', ['배부 번호 ' + seat, '원문 ' + n + '번', '답']]));
    }
    return groups;
  }
  async function checkPdf(groups) {
    if (engine !== 'chromium') return;
    const bytes = await page.pdf({preferCSSPageSize:true, printBackground:false});
    const pages = await page.evaluate(async ({ raw, groups }) => {
      const lib = await import('/vendor/pdfjs/pdf.min.mjs');
      lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
      const task = lib.getDocument({ data:Uint8Array.from(atob(raw), c => c.charCodeAt(0)) });
      try {
        const doc = await task.promise, text = [];
        if (doc.numPages !== groups.length) throw Error('인쇄 쪽수');
        const metadata = await doc.getMetadata();
        if (metadata.info?.Title?.includes('PRIVATE')) throw Error('교사용 제목 노출');
        for (const [i, group] of groups.entries()) {
          const sheet = await doc.getPage(i + 1), view = sheet.getViewport({ scale:1 });
          if (Math.abs(view.width - 595) > 2 || Math.abs(view.height - 842) > 2) throw Error('A4 세로');
          text.push((await sheet.getTextContent()).items.map(it => it.str).join('').replace(/\s+/g, ''));
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(view.width); canvas.height = Math.ceil(view.height);
          const ctx = canvas.getContext('2d', {willReadFrequently:true});
          await sheet.render({ canvasContext:ctx, viewport:view }).promise;
          for (const card of group) {
            if (card.edge < 0.99) {
              const y = Math.round(view.height * card.edge);
              const band = ctx.getImageData(40, y - 2, canvas.width - 80, 5).data;
              let ink = 0;
              for (let p = 0; p < band.length; p += 4) if (band[p] < 240 && band[p+3]) ink++;
              if (ink < 60) throw Error('배경 인쇄를 끄면 재단선이 사라짐');
            }
            // 실제 페이지를 다시 그려 원문별 식별색, 끝 모서리와 가운데 획을 확인합니다.
            const pixels = [...window.corners(card.number), [17,17,17]];
            pixels.forEach((rgb, j) => {
              const x = card.x + card.width * (j === 4 ? 0.5 : j % 2 ? 1 - card.dx : card.dx);
              const y = card.y + card.height * (j === 4 ? 0.5 : j > 1 ? 1 - card.dy : card.dy);
              const sample = ctx.getImageData(Math.round(x * view.width), Math.round(y * view.height), 1, 1).data;
              if (rgb.some((v, channel) => Math.abs(v - sample[channel]) > 25)) throw Error('원문 식별색 또는 영역 누락');
            });
          }
        }
        return text;
      } finally { await task.destroy(); }
    }, { raw:bytes.toString('base64'), groups });
    assert.deepEqual(pages, groups.map(g => g.map(c => '배부번호' + c.seat + '원문' + c.number + '번답').join('')),
      '꼬리표 외에 교사용 정보나 다른 학생 내용이 섞이지 않음');
  }
  // 공통·학생·한 명씩 출력과 긴 원문, 원문이 두 조각인 경우는 원래대로 유지합니다.
  for (const invalid of [[thirds[0]], rows([1,2],[66]), rows([1,2],[12,93]),
    [thirds[0], {seat:5,numbers:[12,91]}], [thirds[0],thirds[0]], [{...thirds[0],name:'PRIVATE'},thirds[1]]]) {
    await start(invalid);
    assert.ok(await toggle.isHidden());
    await uncut();
  }
  await start(thirds, true, 'study');
  assert.ok(await toggle.isHidden());
  assert.equal(await byId('kind').count(), 0);
  await start(thirds, false);
  assert.equal(await byId('kind').inputValue(), 'common');
  assert.ok(await toggle.isHidden());
  await select('kind', 'personal');
  assert.equal(await byId('scope').inputValue(), 'one');
  assert.ok(await toggle.isHidden());
  await select('scope', 'batch');
  await uncut();
  assert.match(await toggle.innerText(), /4쪽.*2쪽/);
  assert.equal(await byId('margin').inputValue(), 'normal');
  await cut();
  assert.equal(await byId('margin').inputValue(), 'compact');
  assert.ok(await byId('margin').isDisabled());
  await cut();
  await uncut();
  assert.equal(await byId('margin').inputValue(), 'normal');
  assert.equal(await page.locator('.clip-print-status').innerText(), 'A4 · 4명 · 4쪽');
  await cut();
  await select('kind', 'common');
  await uncut();
  assert.equal(await page.locator('#clip-preview .clip-print-seat').count(), 0);

  for (const [list, slots] of [[thirds,3], [halves,2], [thirds.slice(0,2),2], [eleven,3]]) {
    const selected = list.slice(0,10);
    await start(list);
    await uncut();
    assert.match(await page.locator('.clip-print-note').innerText(), /단면/);
    assert.equal(await page.locator('.clip-print-status').innerText(), 'A4 · ' + selected.length + '명 · ' + selected.length + '쪽');
    await cut();
    const visible = async () => page.locator('#clip-preview .clip-strip').evaluateAll(nodes => nodes.map(n => +n.dataset.seat));
    assert.deepEqual(await visible(), list.slice(0, slots).map(r => r.seat));
    if (list.length > slots) {
      await page.getByRole('button', { name:'다음 쪽' }).click();
      assert.deepEqual(await visible(), list.slice(slots, slots * 2).map(r => r.seat));
    }
    const sheets = await inspect(selected, slots);
    await page.evaluate(() => document.getElementById('clip-strips').click());
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true', '인쇄 중 잘라 쓰기 전환 차단');
    await checkPdf(sheets);
    await restore();
    assert.ok(await toggle.isEnabled());
  }
  await select('range', '2');
  await uncut();
  assert.ok(await toggle.isHidden());
  assert.equal(await page.locator('#clip-preview .clip-print-seat').innerText(), '배부 번호 5000');
  await select('range', '1');
  await uncut();
  await cut();
  await select('scope', 'one');
  await uncut();
  assert.ok(await toggle.isHidden());

  // 늦게 끝난 조판, 렌더링 중 단축키 인쇄, 묶음 변경이 앞 학생의 자료를 되살리지 않아야 합니다.
  await start(eleven);
  await page.evaluate(() => {
    const original = HTMLImageElement.prototype.decode;
    const pending = new Promise(resolve => { window.resume = resolve; });
    HTMLImageElement.prototype.decode = async function() { await original.call(this); await pending; };
    document.getElementById('clip-strips').click();
    HTMLImageElement.prototype.decode = original;
    dispatchEvent(new Event('beforeprint'));
  });
  assert.ok(await print.isDisabled());
  assert.equal(await root.count(), 0);
  await select('range', '2');
  await page.evaluate(() => { window.resume(); return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
  await print.click();
  assert.deepEqual(await root.locator('.clip-print-seat').allTextContents(), ['배부 번호 5000']);
  await restore();
  for (const reason of ['학생 변경', '이전 화면', '중단', '창 닫기']) {
    await start(eleven);
    await cut();
    await print.click();
    await page.evaluate(reason => {
      if (reason === '학생 변경') document.getElementById('clip-range').value = '2';
      if (reason === '이전 화면') window.current = false;
      if (reason === '중단') window.stopPrint();
      if (reason === '창 닫기') return new Promise(resolve => {
        const dialog = document.getElementById('clip-sheet');
        dialog.addEventListener('close', () => resolve(), {once:true});
        dialog.close();
      });
      dispatchEvent(new Event('beforeprint'));
    }, reason);
    assert.equal(await root.count(), 0, reason);
    await restore();
  }
  await start(thirds);
  await cut();
  await page.evaluate(() => { window.print = () => { throw Error('PRIVATE'); }; });
  await print.click();
  assert.equal(await root.count(), 0);
  assert.ok(await print.isEnabled());
  assert.doesNotMatch(await page.locator('.clip-print-status').innerText(), /PRIVATE/);
  // 잘못 연결된 그림이 한 장이라도 있으면 앞 묶음으로 대체하지 않습니다.
  await page.evaluate(personal => {
    window.cuts[0].width++;
    window.mount({ personal, mode:'class', personalFirst:true });
  }, thirds);
  await page.locator('.clip-print-status').filter({ hasText:'다시 골라' }).waitFor();
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  assert.ok(await print.isDisabled());
  assert.equal(await page.locator('.clip-strip,#clip-print-root').count(), 0);
  await page.evaluate(() => { window.stopPrint(); window.cuts.forEach(c => URL.revokeObjectURL(c.url)); });
  assert.deepEqual(errors, []);
  console.log('✓ 잘라 쓰기 · ' + engine + ' 2·3등분과 10+1명, 인쇄 중 잠금·전환·취소, ' +
    (engine === 'chromium' ? 'A4 PDF 글자와 원문 모서리 대조' : '실제 조판 순서'));
} finally { await browser.close(); }
