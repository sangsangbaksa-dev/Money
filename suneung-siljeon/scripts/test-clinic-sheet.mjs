// 두 화면의 인쇄 규칙을 적용해 교사용 표 전체를 검사합니다. 합성 배부표와 메모리 PDF만 사용합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planClinic } from '../public/js/lib/clinic-plan.js';

const sample = Array.from({ length:10 }, (_, i) => ({
  seat:i + 1, numbers:[8, 13, 18, 21, 25, 30, 37, 45].filter((_, n) => (i + n) % 3)
}));
const many = Array.from({ length:300 }, (_, i) => ({
  seat:i + 4701, numbers:Array.from({ length:100 }, (_, n) => 9900 + n)
}));
const lesson = planClinic(sample, 10, 5), full = planClinic(many, 60, 2);
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
try {
  const page = await browser.newPage({ offline:engine === 'chromium', serviceWorkers:'block', colorScheme:'dark',
    viewport:{ width:680, height:1016 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', async route => {
    const request = route.request(), u = new URL(request.url());
    if (u.origin !== base || request.method() !== 'GET' || u.pathname.startsWith('/api/')) {
      errors.push('외부 요청');
      return route.abort();
    }

    const file = path.resolve(root, '.' + u.pathname);
    if (!file.startsWith(root)) return route.abort();
    if (u.pathname === '/index.html' || u.pathname === '/return.html') {
      // 인쇄 CSS는 그대로 두고 앱 실행과 외부 글꼴은 제외합니다.
      const body = (await readFile(file, 'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<link\b[^>]*(?:https:|preload)[^>]*>/gi, '');
      return route.fulfill({ contentType:'text/html', body });
    }
    return route.fulfill({ path:file }).catch(() => route.abort());
  });
  const host = page.locator('#clinic-sheet');
  async function visit(name) {
    await page.goto(base + '/' + name + '.html');
    await page.evaluate(async () => {
      const { renderClinicSheet } = await import('/js/lib/clinic-sheet.js');
      const sheet = document.createElement('div');
      sheet.id = 'clinic-sheet';
      document.body.append(sheet);
      window.render = plan => renderClinicSheet(sheet, plan);
      const other = document.createElement('aside');
      other.textContent = '비공개 이름 010-0000-1234 · 점수 · 정답 · 내 답';
      document.body.append(other);
    });
  }
  const draw = plan => page.evaluate(plan => {
    const before = JSON.stringify(plan);
    window.render(plan);
    if (before !== JSON.stringify(plan)) throw Error('입력 변경');
    document.body.classList.add('clinic-print');
  }, plan);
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
  async function verifyLayout(plan) {
    await draw(plan);
    const result = await host.evaluate(sheet => {
      const mm = 96 / 25.4;
      const rows = [...sheet.querySelectorAll('tbody tr')];
      const visible = [...document.body.children].filter(el => el !== sheet && el.getClientRects().length);
      const overflow = [...sheet.querySelectorAll('td, th, tr, table, p')].filter(el =>
        el.clientWidth && el.scrollWidth > el.clientWidth + 1);
      return {
        visible:visible.map(el => el.id || el.tagName), overflow:overflow.map(el => el.tagName),
        fit:rows.every(row => row.getBoundingClientRect().height < 235 * mm &&
          getComputedStyle(row).breakInside === 'avoid' && row.querySelector('i').getBoundingClientRect().width > 3.9 * mm),
        questions:[...sheet.querySelectorAll('[data-clinic-number]')].map(el => +el.dataset.clinicNumber),
        seats:[...sheet.querySelectorAll('[data-clinic-seat]')].map(el => +el.dataset.clinicSeat),
        lists:rows.map(row => row.cells[row.cells.length - 2].textContent),
        text:sheet.innerText
      };
    });
    assert.deepEqual(result.visible, [], '다른 인쇄 양식과 화면 숨김');
    assert.deepEqual(result.overflow, []);
    assert.ok(result.fit, '학생 한 명의 과제와 수업 한 단계는 각각 한 페이지 안에 들어감');
    assert.deepEqual(result.questions, plan.steps.map(s => s.number));
    assert.deepEqual(result.seats, plan.practice.map(r => r.seat));
    assert.deepEqual(result.lists, [...plan.steps.map(s => s.seats.join(', ')), ...plan.practice.map(r => r.numbers.join(', '))]);
    assert.match(result.text, /보강 순서표/);
    assert.match(result.text, /배부표와.*문제지와 대조/);
    assert.doesNotMatch(result.text, /이름|정답|점수|시험|성적|010-|비공개/);
  }
  async function verifyPdf(plan, short) {
    if (engine !== 'chromium') return;
    const pages = await inspect(await page.pdf({ preferCSSPageSize:true, printBackground:false }));
    if (short) assert.equal(pages.length, 1);
    else assert.ok(pages.length > 1);
    const steps = '진행시간원문다시틀린학생의배부번호확인';
    const practice = '개별연습수업에서다루지않은문제·' + plan.practice.length + '명배부번호원문번호확인';
    const rows = [
      ...plan.steps.map(({ number, seats }, i) =>
        i * plan.per + '~' + (i + 1) * plan.per + '분' + number + '번' + seats.join(',')),
      ...plan.practice.map(({ seat, numbers }) => seat + '번' + numbers.join(','))
    ];
    let row = 0;
    for (const [i, { w, h, clipped, text }] of pages.entries()) {
      assert.ok(Math.abs(w - 595) < 2 && Math.abs(h - 842) < 2 && !clipped, 'A4 세로, 사방에 여백');
      assert.ok(text && !/이름|정답|점수|시험|성적|010-|비공개/.test(text));
      const start = i === 0 ? text.indexOf(plan.steps.length ? steps : practice) : 0;
      assert.ok(start >= 0 && (text.startsWith(steps, start) || text.startsWith(practice, start)), '매 쪽에 표 제목 반복');
      let body = text.slice(start).replaceAll(steps, '').replaceAll(practice, '').replace('개별연습으로남길문항은없습니다.', '');
      assert.ok(body, '빈 쪽 없이 출력');
      while (body) {
        assert.ok(row < rows.length && body.startsWith(rows[row]), (i + 1) + '쪽 ' + (row + 1) + '행의 번호 및 쪽 나눔');
        body = body.slice(rows[row++].length);
      }
    }
    assert.equal(row, rows.length, '전체 배부 번호와 원문 번호 보존');
  }
  async function verifyRejected() {
    const rejected = await page.evaluate(plan => {
      const sheet = document.getElementById('clinic-sheet');
      return [
        p => { p.students++; }, p => { p.count--; }, p => { p.taught++; }, p => { p.reached++; },
        p => { p.steps[0].added++; }, p => { p.per = 0; }, p => { p.minutes = 5; },
        p => { p.steps[0].number = '<i>비공개</i>'; }, p => { p.practice[0].name = '비공개'; },
        p => { p.steps[0].seats[0] = 0; }, p => { p.practice[0].seat = 5001; },
        p => { p.steps[1].number = p.steps[0].number; },
        p => { p.practice[0].numbers[0] = p.steps[0].number; },
        p => { p.practice[0].numbers[0] = 10000; }, p => { delete p.steps[0].seats[1]; },
        p => { p.practice[1].seat = p.practice[0].seat; }, p => { p.practice[1].numbers.reverse(); }
      ].every(alter => {
        window.render(plan);
        const bad = structuredClone(plan);
        alter(bad);
        try { window.render(bad); }
        catch (e) { return !sheet.hasChildNodes() && !e.message.includes('비공개'); }
        return false;
      });
    }, lesson);
    assert.ok(rejected, '잘못 섞인 수업·개별 연습과 부정확한 인원은 인쇄하지 않음');
    await draw(planClinic([], 10, 5));
    assert.equal(await host.locator('table').count(), 0);
  }
  for (const name of ['index', 'return']) {
    await visit(name);
    await verifyRejected();
    await page.setViewportSize({width:320, height:780});
    await draw(lesson);
    assert.equal(await host.isVisible(), false);
    await page.setViewportSize({width:680, height:1016});
    await page.emulateMedia({media:'print'});
    await page.addStyleTag({ content:'html,body{font-size:200%!important}' });
    const partial = planClinic(Array.from({ length:10 }, (_, i) => ({ seat:i + 1, numbers:[i + 1] })), 10, 5);
    for (const plan of [lesson, partial, planClinic(sample, 60, 2), planClinic(sample, 5, 10), full, planClinic(many, 5, 10)]) {
      await verifyLayout(plan);
      await verifyPdf(plan, plan.students === 10);
    }
    await page.evaluate(() => document.body.classList.remove('clinic-print'));
    assert.equal(await host.isVisible(), false, '일반 인쇄에서는 보강표 숨김');
    await page.emulateMedia({media:'screen'});
    assert.equal(await page.locator('body > aside').last().isVisible(), true);
  }
  assert.deepEqual(errors, []);
  console.log('✓ 보강 순서표 · 공개 화면과 앱, 300명 100문항과 30단계, ' +
    (engine === 'chromium' ? '10명 한 쪽 및 다중 페이지 PDF 대조' : engine + ' 인쇄 영역'));
} finally { await browser.close(); }
