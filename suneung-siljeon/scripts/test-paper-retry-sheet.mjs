// 종이 모의고사 연습표를 합성 번호로 출력합니다. 실제 입력과 출력 파일은 남기지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
try {
  const page = await browser.newPage({ offline:engine === 'chromium', serviceWorkers:'block', colorScheme:'dark',
    viewport:{ width:680, height:1016 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const request = route.request(), u = new URL(request.url());
    if (u.origin !== base || request.method() !== 'GET' || u.pathname.startsWith('/api/')) {
      errors.push('외부 요청');
      return route.abort();
    }
    // 실제 페이지의 인쇄 규칙을 함께 불러오되 시계와 답안 입력 흐름은 실행하지 않습니다.
    if (u.pathname === '/intro/timer.js')
      return route.fulfill({ contentType:'text/javascript', body:'' });
    const file = path.resolve(root, '.' + u.pathname);
    return file.startsWith(root) ? route.fulfill({ path:file }).catch(() => route.abort()) : route.abort();
  });

  const host = page.locator('#paper-retry-sheet');
  const numbers = n => Array.from({ length:n }, (_, i) => i + 1);
  await page.goto(base + '/timer.html');
  await page.evaluate(async () => {
    const { renderRetrySheet } = await import('/js/lib/paper-retry-sheet.js');
    const { subjectSpec } = await import('/js/domain/data.js');
    const sheet = document.createElement('div');
    sheet.id = 'paper-retry-sheet';
    document.body.append(sheet);
    window.render = (subject, list) => renderRetrySheet(sheet,
      typeof subject === 'string' ? subjectSpec('y28', subject, 'sample28') : subject, list);
    const other = document.createElement('aside');
    other.textContent = '비공개 학생 이름, 점수, 정답, 내 답 125335';
    document.body.append(other);
  });
  const draw = async (subject, list) => page.evaluate(({ subject, list }) => {
    const before = JSON.stringify(list);
    window.render(subject, list);
    if (before !== JSON.stringify(list)) throw Error('원문 번호 변경');
    document.body.classList.add('paper-retry-print');
  }, { subject, list });
  await page.emulateMedia({ media:'print' });
  async function inspect(data) {
    return page.evaluate(async raw => {
      const lib = await import('/vendor/pdfjs/pdf.min.mjs');
      lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
      const task = lib.getDocument({ data:Uint8Array.from(atob(raw), c => c.charCodeAt(0)) });
      try {
        const doc = await task.promise, pages = [];
        for (let index = 1; index <= doc.numPages; index++) {
          const page = await doc.getPage(index);
          const [, , w, h] = page.view;
          const chars = (await page.getTextContent()).items.filter(c => c.str?.trim());
          const clipped = chars.some(c => c.transform[4] < 36 || c.transform[5] < 36 ||
            c.transform[4] + c.width > w - 36 || c.transform[5] + c.height > h - 36);
          pages.push({ w, h, clipped, text:chars.map(c => c.str).join('').replace(/\s+/g, '') });
        }
        return pages;
      } finally { await task.destroy(); }
    }, data.toString('base64'));
  }
  async function verifyLayout(subject, list) {
    await draw(subject, list);
    const info = await host.evaluate(sheet => {
      const mm = 96 / 25.4, rect = sheet.getBoundingClientRect();
      const rows = [...sheet.querySelectorAll('tbody tr')];
      const visible = [...document.body.children].filter(el => el !== sheet && el.getClientRects().length);
      const overflow = [...sheet.querySelectorAll('*')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.left < rect.left - 1 || r.right > rect.right + 1 || r.bottom > rect.bottom + 1 ||
          el.clientWidth && el.scrollWidth > el.clientWidth + 1;
      });
      return {
        numbers:rows.map(row => +row.querySelector('[data-retry-number]').dataset.retryNumber),
        titles:[...sheet.querySelectorAll('thead tr')].map(tr => [...tr.cells].map(el => el.textContent).join('/')),
        blank:rows.every(row => {
          const [number, answer, check, reason] = row.cells;
          const box = check.querySelector('i').getBoundingClientRect();
          return number.textContent === number.dataset.retryNumber + '번' &&
            [answer, check, reason].every(cell => !cell.textContent.trim()) &&
            row.getBoundingClientRect().height > 9 * mm && answer.getBoundingClientRect().width > 21.5 * mm &&
            reason.getBoundingClientRect().width > 37 * mm && box.height > 3.9 * mm && box.width > 3.9 * mm;
        }),
        overflow:overflow.map(el => el.tagName), visible:visible.map(el => el.id || el.tagName),
        fit:rect.width <= 181 * mm && rect.height <= 268 * mm,
        memo:!!sheet.querySelector('.retry-notes i')
      };
    });
    assert.deepEqual(info.numbers, list);
    assert.deepEqual(info.titles, Array(list.length > 23 ? 2 : 1).fill('원문/두 번째 답/확인/헷갈린 이유'));
    assert.ok(info.blank, '원문 번호 옆 빈 답칸과 확인란, 헷갈린 이유 기록 공간');
    assert.deepEqual(info.overflow, []);
    assert.deepEqual(info.visible, []);
    assert.ok(info.fit, 'A4 인쇄 영역 안에 들어감');
    if (list.length <= 8) assert.ok(info.memo, '남는 공간에 풀이 메모');
  }
  async function verifyPdf(name, list) {
    if (engine !== 'chromium') return;
    const pages = await inspect(await page.pdf({ preferCSSPageSize:true, printBackground:false }));
    assert.equal(pages.length, 1, name + ' ' + list.length + '문항 전체 한 쪽');
    const [{ w, h, clipped, text }] = pages;
    assert.ok(Math.abs(w - 595) < 2 && Math.abs(h - 842) < 2 && !clipped, 'A4 세로, 사방에 여백');
    assert.ok(text.startsWith(name + '오답연습표' + list.length + '문항'));
    assert.deepEqual([...text.matchAll(/(\d+)번/g)].map(match => +match[1]), list, '원문 번호와 순서 보존');
    assert.doesNotMatch(text, /비공개|이름|125335|원점수|점수|정답|내답|나의답|등급/);
  }
  const invalid = await page.evaluate(() => {
    const sheet = document.getElementById('paper-retry-sheet');
    const bad = [undefined, null, '1', [], [0], [-1], [1.2], [1, 1], [4, 2], [1, , 3], [2, '3'], [46],
      [2, '<b>비공개</b>'], Array.from({ length:46 }, (_, i) => i + 1)];
    return [...bad.map(list => ['kor', list]), ['hist', [21]], ['tam1', [26]], ['math', [31]], [null, [1]],
      [{ name:'<i>비공개</i>', q:45 }, [1]], [{ name:'국어', q:99 }, [46]]].every(([subject, list]) => {
      window.render('kor', [1, 2]);
      try { window.render(subject, list); }
      catch (e) { return !sheet.hasChildNodes() && !e.message.includes('비공개'); }
      return false;
    });
  });
  assert.ok(invalid, '잘못된 번호나 과목이면 이전 표까지 제거하고 입력은 노출하지 않음');
  await page.setViewportSize({ width:320, height:750 });
  await page.emulateMedia({ media:'screen' });
  await draw('kor', [1, 5]);
  assert.equal(await host.isVisible(), false, '인쇄 전 화면에서는 숨김');
  await page.emulateMedia({ media:'print' });
  await verifyPdf('국어', [1, 5]);
  await page.setViewportSize({ width:680, height:1016 });
  for (let count = 1; count <= 45; count++) {
    const list = numbers(count);
    await verifyLayout('kor', list);
    await verifyPdf('국어', list);
  }
  await page.addStyleTag({ content:'html,body{font-size:200%!important} #paper-retry-sheet{font-size:15pt!important}' });
  for (const [subject, name, total] of [
    ['eng', '영어', 45], ['math', '수학', 30], ['hist', '한국사', 20], ['tam1', '통합사회', 25],
    ['tam2', '통합과학', 25], ['lang2', '제2외국어/한문', 20], ['kor', '국어', 45]
  ]) {
    for (const list of [[1, 5, total], numbers(total)]) {
      await verifyLayout(subject, list);
      await verifyPdf(name, list);
    }
  }
  await page.evaluate(() => document.body.classList.remove('paper-retry-print'));
  assert.equal(await host.isVisible(), false, '일반 인쇄와 분리');
  await page.emulateMedia({ media:'screen' });
  assert.equal(await page.locator('#main').isVisible(), true);
  assert.deepEqual(errors, []);
  console.log('✓ 종이 오답 연습표 · 7과목, 1~45문항, 답안 분리, 잘못된 번호 거부, ' +
    (engine === 'chromium' ? 'A4 한 쪽 PDF 번호 대조' : engine + ' 인쇄 영역'));
} finally { await browser.close(); }
