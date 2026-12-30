// 측정은 DOM 없이, 실제 조판은 별도 브라우저의 합성 이미지로 확인한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { stripLayout } from '../public/js/lib/clip-layout.js';

const row = (seat, ...numbers) => ({ seat, numbers });
const picture = (naturalWidth, naturalHeight) => ({ naturalWidth, naturalHeight, src:'blob:sample', complete:true });
const map = (...images) => new Map([[13, images]]);
const three = [row(5000,13), row(1,13), row(78,13)];
const sample = picture(600, 396);
let checked = 0;

// 가로가 18mm 또는 186mm로 제한되는 범위와 기본 배율의 경계를 픽셀 단위로 대조한다.
for (let w = 1; w <= 2048; w++) {
  const short = w < 99 ? w * 4 : w <= 1023 ? 396 : Math.floor(72 * w / 186);
  const medium = w < 99 ? Math.floor(w * 6.75) : w <= 1023 ? 668 : Math.floor(121.5 * w / 186);
  for (const [h, count] of [[short,1], [short+1,2], [medium,2], [medium+1,0]]) {
    assert.deepEqual(stripLayout(map(picture(w,h)), three, true), Array(count).fill(null), w + '×' + h);
    checked++;
  }
}

function unavailable(groups, selected) {
  assert.deepEqual(stripLayout(groups, selected, true), []);
  assert.deepEqual(stripLayout(groups, selected), []);
}
for (const selected of [
  null, undefined, {}, [], [row(1,13)], Array(2), Array.from({ length:11 }, (_, i) => row(i+1,13)),
  [row(1,13), null], [row(1,13), row(2)], [row(1,13), row(1,13)],
  [row(1,13), row(2,13,13)], [row(1,13), row(2,13,99)], [row(1,13), row(2,99)],
  [row(1,13), { ...row(2,13), name:'가상학생' }], [row(1,13), { seat:2, numbers:'13' }],
  ...[0,5001,1.5,'1',null,NaN].map(seat => [row(seat,13), row(2,13)])
]) unavailable(map(sample), selected);
for (const n of [0,10000,13.5,'13',null,NaN]) {
  unavailable(new Map([[n,[sample]]]), [row(1,n), row(2,n)]);
}
for (const groups of [
  null, {}, new Map(), map(), map(sample, sample), map(null), map(undefined),
  map(picture(0,200)), map(picture(116,0)), map(picture(100,-2)), map(picture(NaN,20)),
  map(picture(1240,811)), map(picture(600,2400)), map({ ...sample, complete:false }), map({ ...sample, src:'' })
]) unavailable(groups, three);
const mixed = new Map([[13,[sample]], [14,[picture(1240,811)]], [15,[sample,sample]]]);
assert.deepEqual(stripLayout(mixed, three, true), [null]);
for (const n of [14,15]) unavailable(mixed, [...three,row(4,n)]);

const pub = fileURLToPath(new URL('../public/', import.meta.url));
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
try {
  const page = await browser.newPage({ serviceWorkers:'block', locale:'ko-KR' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const request = route.request(), u = new URL(request.url());
    if (u.origin === 'http://localhost' && request.method() === 'GET' && !u.search) {
      if (u.protocol === 'blob:' && request.resourceType() === 'image') return route.continue();
      if (u.pathname === '/') return route.fulfill({ contentType:'text/html; charset=utf-8',
        body:'<!doctype html><link rel="stylesheet" href="/css/clip-print.css"><div id="clip-preview" style="width:630px"></div>' });
      if (['/js/lib/clip-layout.js', '/css/clip-print.css'].includes(u.pathname)) return route.fulfill({ path:pub + u.pathname.slice(1) });
    }
    errors.push('예상 밖의 요청');
    return route.abort();
  });
  await page.goto('http://localhost');
  const verified = await page.evaluate(async () => {
    const { stripLayout, layout } = await import('/js/lib/clip-layout.js');
    const host = document.getElementById('clip-preview');
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const near = (actual, expected) => check(Math.abs(actual - expected) < 0.03, actual + ' ≠ ' + expected);
    const groups = new Map();
    const originals = [];
    for (const [number,w,h] of [[13,1240,480], [9999,600,396], [8,80,320], [5,1240,810]]) {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#171d2b';
      ctx.fillRect(0, 0, w, h);
      const img = new Image();
      img.src = URL.createObjectURL(await new Promise(done => canvas.toBlob(done)));
      await img.decode();
      img.alt = '가상학생';
      img.dataset.private = '가상학생';
      groups.set(number, Object.freeze([img]));
      originals.push([img, img.outerHTML]);
    }
    const seats = [5000,1,78,16,23,5,6,7,9,300];
    let total = 0;
    for (const medium of [false,true]) for (let count = 2; count <= 10; count++) {
      // 마지막 학생만 긴 그림을 받을 때도 먼저 나온 구역까지 같은 크기로 배치한다.
      const selected = Object.freeze(seats.slice(0,count).map((seat, i) => Object.freeze({
        seat, numbers:Object.freeze([medium && i === count - 1 ? 5 : [13,9999,8][i % 3]])
      })));
      const slots = medium || count === 2 ? 2 : 3;
      const normal = layout(groups, 'class', { compact:true, selected });
      const pages = stripLayout(groups, selected);
      check(normal.length === count && pages.length === Math.ceil(count / slots), '쪽수');
      const measured = stripLayout(groups, selected, true);
      check(measured.length === pages.length && measured.every(p => p === null), '쪽수 측정');
      host.replaceChildren(...pages);
      await Promise.all([...host.querySelectorAll('img')].map(img => img.decode()));
      check(!host.innerHTML.includes('가상학생'), '원본 부가 정보 노출');
      const strips = [...host.querySelectorAll('.clip-print-page.clip-strip-page > .clip-strip[data-seat]')];
      check(strips.length === count, '학생 수');
      for (const [i, strip] of strips.entries()) {
        const { seat, numbers:[number] } = selected[i], slot = i % slots;
        const sheet = pages[Math.floor(i / slots)];
        check(strip.parentElement === sheet && +strip.dataset.seat === seat, '배부 순서');
        check(strip.classList.contains('clip-strip-last') === (slot === slots - 1), '마지막 재단선');
        check(strip.style.position === 'absolute' && strip.style.overflow === 'hidden', '구역 경계');
        const [head, crop] = strip.children;
        check(head.matches('.clip-strip-head') && crop.matches('.clip-print-crop'), '구역 구조');
        for (const el of [strip, head, crop]) {
          check(el.style.top.endsWith('%') && el.style.height.endsWith('%'), '비율 좌표');
        }
        const [label, title, answer] = head.children;
        check(label.matches('.clip-print-seat') && label.textContent === '배부 번호 ' + seat, '학생 표기');
        check(title.matches('b') && title.textContent === '원문 ' + number + '번', '원문 표기');
        check(answer.matches('span.clip-print-answer') && answer.textContent === '답', '답칸');
        const [original] = groups.get(number), img = crop.firstElementChild;
        check(crop.childElementCount === 1 && img !== original && original.src === img.src, '원문 이미지');
        check(img.alt === title.textContent && img.naturalHeight === original.naturalHeight, '그림과 번호');
        const paper = sheet.getBoundingClientRect(), unit = paper.width / 210;
        const area = strip.getBoundingClientRect(), header = head.getBoundingClientRect();
        const box = crop.getBoundingClientRect(), picture = img.getBoundingClientRect();
        near((area.top - paper.top) / unit, 297 * slot / slots);
        near(area.height / unit, 297 / slots);
        near((header.top - area.top) / unit, 8);
        near((header.left - area.left) / unit, 8);
        near((area.right - header.right) / unit, 8);
        near(header.height / unit, 11);
        near((box.top - area.top) / unit, 19);
        near((box.left - area.left) / unit, 8);
        check((area.bottom - box.bottom) / unit >= 7.97, '아래 여백');
        const standard = normal[i].querySelector('.clip-print-crop');
        near(box.width / unit, parseFloat(standard.style.width) * 2.1);
        near(box.height / unit, parseFloat(standard.style.height) * 2.97);
        for (const prop of ['top','bottom','left','right']) near(box[prop], picture[prop]);
        near(picture.height / unit, picture.width / unit * img.naturalHeight / img.naturalWidth);
        total++;
      }
      strips[0].querySelector('img').alt = '수정';
      check(!!strips[1].querySelector('img:not([alt="수정"])'), '학생별 독립성');
    }
    host.replaceChildren();
    for (const [img, html] of originals) {
      check(img.outerHTML === html && !img.parentElement, '원본 오염');
      URL.revokeObjectURL(img.src);
    }
    return total;
  });
  assert.equal(verified, 108);
  assert.deepEqual(errors, []);
  console.log(engine, '잘라 쓰기 통과 · 경계', checked, '건, 학생 구역', verified, '개, 원문 크기·순서·여백·원본 보존');
} finally {
  await browser.close();
}
