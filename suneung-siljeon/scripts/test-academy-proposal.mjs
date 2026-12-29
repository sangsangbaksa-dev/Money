// node suneung-siljeon/scripts/test-academy-proposal.mjs
// 브라우저의 실제 인쇄물을 메모리에서만 읽습니다. 서버, 계정, 결제는 사용하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const target = new URL('docs/academy-proposal.html', root).href;
const local = new Set(['docs/academy-proposal.html','docs/academy-proposal.css','docs/academy-proposal.js',
  'public/icons/lockup.svg'].map(file => new URL(file, root).href));

// 번들에 들어 있는 PDF.js와 워커만 별도 탭에 올립니다.
async function pdfReader(browser) {
  const reader = await browser.newPage();
  await reader.route('**/*', route => route.abort());
  const files = await Promise.all(['pdf.min.mjs', 'pdf.worker.min.mjs']
    .map(file => readFile(new URL('public/vendor/pdfjs/' + file, root), 'utf8')));
  await reader.evaluate(async ([api, worker]) => {
    const url = source => URL.createObjectURL(new Blob([source], {type:'text/javascript'}));
    const lib = await import(url(api));
    lib.GlobalWorkerOptions.workerSrc = url(worker);
    window.readPdf = async bytes => {
      const task = lib.getDocument({data:Uint8Array.from(atob(bytes), c => c.charCodeAt(0))});
      try {
        const doc = await task.promise;
        const first = await doc.getPage(1), text = await first.getTextContent();
        return {count:doc.numPages, size:first.view, text:text.items.map(item => item.str).join('')};
      } finally {await task.destroy();}
    };
  }, files);
  return data => reader.evaluate(bytes => window.readPdf(bytes), data.toString('base64'));
}

async function verify(minimum) {
  const browser = await chromium.launch({args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND',
    '--blink-settings=minimumFontSize=' + minimum]});
  try {
    const inspect = await pdfReader(browser);
    const page = await browser.newPage({locale:'ko-KR',offline:true,serviceWorkers:'block'});
    const errors = [], requests = new Set();
    page.on('request', request => requests.add(request.url()));
    page.on('console', message => {if (message.type() === 'error') errors.push(message.text());});
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      if (local.has(route.request().url())) return route.continue();
      errors.push('허용되지 않은 요청');
      return route.abort();
    });
    const $ = selector => page.locator(selector);
    const field = name => $('#' + name);
    const topics = $('[name=topic]');
    const fill = async values => {
      for (const [id, value] of Object.entries(values)) await field(id).fill(String(value));
    };
    const check = async values => {
      for (const [id, value] of Object.entries(values)) assert.equal(await field('out-' + id).textContent(), value, id);
    };
    const compact = text => text.replace(/[\s•]/g,'');
    async function printCase(label) {
      await page.emulateMedia({media:'print'});
      assert.equal(await $('input:visible,select:visible,button:visible,a:visible,form:visible').count(), 0, label);
      const pdf = await page.pdf({format:'A4',preferCSSPageSize:true,printBackground:false});
      const {count,size,text} = await inspect(pdf);
      assert.equal(count, 1, label + ' 한 장');
      assert.ok(Math.abs(size[2]-595)<2 && Math.abs(size[3]-842)<2, label + ' A4 세로');
      assert.doesNotMatch(pdf.toString('latin1'), /\/(?:AcroForm|JavaScript|Annots)\b/);
      assert.equal(compact(text), compact(await $('body').innerText()), label + ' 본문 누락 또는 추가 문구');
      assert.doesNotMatch(compact(text), /입력값수정|인쇄·PDF|예시|작성도구|원가|수익금|서명|견적서/);
      await page.emulateMedia({media:'screen'});
      return compact(text);
    }

    await page.goto(target);
    assert.ok(await $('#paper').isVisible());
    assert.ok(await $('#paper img').evaluate(e => e.naturalWidth > 0));
    const blank = () => page.evaluate(() => [...document.querySelectorAll('input,select')].every(e =>
      e.type === 'checkbox' ? !e.checked : e.value === ''));
    assert.ok(await blank());
    await check({manual:'미측정',photo:'미측정',review:'미측정',delta:'비교 전',month:'미산정',
      total:'미정',budget:'미정',price:'미정',gap:'비교 전',tax:'미정',meeting:'미정'});
    const empty = await printCase('공란');
    assert.match(empty,/공통세금기준미정/);
    assert.match(empty,/시범운영은무료이며정식요금은미정/);
    assert.match(empty,/계약이나결제가이루어지지않습니다/);
    assert.doesNotMatch(empty,/월제안가|승인전에/);
    assert.doesNotMatch(empty,/\d원|덜걸림|더걸림|차이없음/);

    await fill({classes:3,exams:2,manual:600,photo:480,review:180,budget:'170,000',price:195000,meeting:'2099-08-09'});
    const tax = page.getByRole('combobox', {name:'공통 세금 기준'});
    await check({tax:'미정',gap:'세금 기준 확인 후 비교'});
    const pending = await printCase('세금 기준 미정');
    assert.match(pending,/세금기준확인후비교/);
    assert.doesNotMatch(pending,/예산과같음|원높음|원낮음/);
    await page.setViewportSize({width:390,height:844});
    await field('price').focus();
    await page.keyboard.press('Tab');
    assert.ok(await tax.evaluate(e => e.matches(':focus-visible')));
    await page.keyboard.press('ArrowDown');
    await check({tax:'세금 포함',gap:'25,000원 높음'});
    assert.ok(await $('#out-gap').evaluate(e => e.hasAttribute('data-higher')));
    await page.keyboard.press('Home');
    await check({tax:'미정',gap:'세금 기준 확인 후 비교'});
    assert.equal(await $('#out-gap[data-higher]').count(),0);
    await tax.selectOption('excluded');
    await check({tax:'세금 별도',gap:'25,000원 높음'});
    await topics.nth(1).check();
    await topics.nth(3).check();
    await check({total:'6회',delta:'1분 더 걸림',month:'6분 더 걸림',price:'195,000원',
      gap:'25,000원 높음',meeting:'2099년 8월 9일'});
    const slower = await printCase('검수 포함 시 더 걸림');
    assert.match(slower,/한달예상차이6분더걸림/);
    assert.match(slower,/공통세금기준세금별도/);
    assert.match(slower,/검토용월예상액195,000원/);
    assert.match(slower,/답안자료의보관기간/);
    assert.doesNotMatch(slower,/사용할답안지양식|덜걸림/);
    await fill({review:'',price:''});
    await check({review:'미측정',delta:'2분 덜 걸림',price:'미정',gap:'비교 전'});
    assert.match(await printCase('검수 미측정'),/검수전한달예상차이12분덜걸림/);
    await fill({review:0,budget:0,price:0});
    await tax.selectOption('');
    await check({review:'0초',budget:'0원',price:'0원',gap:'세금 기준 확인 후 비교'});
    await tax.selectOption('included');
    await check({tax:'세금 포함',gap:'예산과 같음'});
    assert.doesNotMatch(await $('#paper').innerText(),/검수 전/);
    await fill({review:120});
    await check({delta:'차이 없음',month:'차이 없음'});
    await fill({manual:610,photo:9,review:1,budget:1000,price:500});
    await check({delta:'10분 덜 걸림',month:'1시간 덜 걸림',gap:'500원 낮음'});
    await fill({exams:''});
    await check({month:'미산정',total:'미정'});
    await fill({manual:''});
    await check({manual:'미측정',delta:'비교 전'});

    await fill({classes:0,exams:'1e2',manual:'1.2',photo:-1,review:'미입력',budget:'1,00',price:'99999999999',meeting:'2000-01-01'});
    assert.equal(await $('input[aria-invalid=true]').count(),8);
    assert.ok(await $('#print').isDisabled());
    assert.match(await printCase('잘못된 값'),/^잘못입력한값/);
    await fill({classes:999,exams:999,manual:1,photo:999999,review:999999,
      budget:9999999999,price:0,meeting:'9999-12-31'});
    for (const topic of await topics.all()) await topic.check();
    assert.ok(await $('#print').isEnabled());
    await check({total:'998,001회',gap:'9,999,999,999원 낮음'});
    for (const width of [240,320,360,390,550,680,731,768,1024,1101,1280,1440]) {
      await page.setViewportSize({width,height:795});
      const overflow = await page.evaluate(() => {
        const nodes = [document.documentElement,...document.querySelectorAll('article,form,section,dl,dd,.line,legend,select,input[inputmode=numeric]')];
        return nodes.filter(n => n.scrollWidth > n.clientWidth+1).map(n => n.id || n.tagName);
      });
      assert.deepEqual(overflow,[],width + 'px 넘침');
      const wrapped = await $('label[for=budget],label[for=price],label[for=tax]').evaluateAll(labels =>
        labels.filter(e => e.clientHeight > parseFloat(getComputedStyle(e).lineHeight)*2 + 1).map(e => e.htmlFor));
      assert.deepEqual(wrapped,[],width + 'px 금액 항목이 세 줄 이상으로 나뉨');
    }
    const large = await printCase('긴 숫자와 모든 확인 항목');
    assert.match(large,/9,999,999,999원낮음/);
    assert.match(large,/9999년12월31일/);
    assert.match(large,/공통세금기준세금포함/);
    await tax.selectOption('');
    const unknown = await printCase('최대 금액 비교 보류');
    assert.match(unknown,/세금기준확인후비교/);
    assert.doesNotMatch(unknown,/9,999,999,999원낮음/);
    await page.evaluate(() => {window.calls = 0;window.print = () => {window.calls++;};});
    await $('#print').click();
    await page.setViewportSize({width:360,height:740});
    await $('#print-bottom').click();
    assert.equal(await page.evaluate(() => window.calls),2);
    assert.deepEqual(await page.evaluate(() => [localStorage.length,sessionStorage.length]),[0,0]);
    await page.reload();
    assert.ok(await blank(),'다시 열 때 공란');
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests,local,'HTML·CSS·JS와 로고만 사용');
    console.log('학원 도입안 통과 · 최소 글자 '+minimum+'px, 시간·예산·세금 기준, 키보드, 오류 차단, 화면 12종, A4 인쇄 7종');
  } finally {await browser.close();}
}

for (const minimum of [0,18,28]) await verify(minimum);
