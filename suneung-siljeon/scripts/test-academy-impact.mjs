// 가상 반에서 미리 본 수치와 실제 재채점 함수를 대조합니다. 계정·서버 없이 실행합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== base || route.request().method() !== 'GET') return route.abort();
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, url.pathname === '/' ? 'index.html' : '.' + url.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await page.goto(base + '/?demo=followup#acdemo');
  await page.locator('#acf-next').waitFor();

  const draw = async () => page.evaluate(async () => {
    const { examEdit } = await import('/js/views/academy-exam.js');
    const { grade } = await import('/js/domain/academy.js');
    const org = {id:'o'}, cls = {id:'c',org_id:'o'};
    const x = { id:'a',org_id:'o',class_id:'c', title:'1주차',subject:'국어',exam_date:'2026-11-20',
      choices:5, n:4, answers:[1,2,3,4], points:[25,25,25,25], tags:[] };
    const data = window.test = {
      x, reads:0, saved:[], results:[], current:true, mode:'ok',
      rows:[[1,2,3,4],[2,1,3,4],[5,2,0,1],[1,1,3,4]].map((answers,i)=>({
        ...grade(x,answers),answers,roster_id:'student-private-' + i,exam_id:'a',org_id:'o'
      }))
    };
    const io = {
      current: () => data.current,
      exam: async () => {
        if (data.mode === 'slow-exam') await new Promise(resolve => {data.resume=resolve;});
        if (data.mode === 'title') return {...data.x, title:'다른 곳에서 저장'};
        return data.mode === 'stale' ? {...data.x, answers:[5,2,3,4]} : data.x;
      },
      results: async () => {
        data.reads++;
        if (data.mode === 'pending') await new Promise(resolve => {data.finish=resolve;});
        if (data.mode === 'error') throw Error('지연');
        if (data.mode === 'duplicate') return [...data.rows,data.rows[0]];
        return data.mode === 'empty' ? [] : data.rows;
      },
      saveExam: async values => {
        data.saved.push(values);
        return data.x = {...data.x,...values};
      },
      saveResult: async r => data.results.push(r)
    };
    examEdit({org,cls,exam:x,back(){}},io);
  });
  const $ = sel => page.locator(sel);
  const input = name => $('#acx [name='+name+']');
  const a = input('a'), p = input('p'), box = $('#ac-impact');
  const preview = box.locator('button'), status = box.locator('[role=status]');
  const see = async () => { await preview.click();await box.locator('table').waitFor({state:'attached'}); };
  const model = mode => page.evaluate(m=>{window.test.mode=m;},mode);
  const calls = () => page.evaluate(()=>[test.reads,test.saved.length,test.results.length]);
  for (const [width,colorScheme] of [[320,'light'],[360,'dark'],[768,'light'],[1280,'dark']]) {
    await page.setViewportSize({width,height:815});
    await page.emulateMedia({colorScheme});
    await draw();
    assert.ok(await box.isHidden());
    await input('t').fill('새 이름');
    assert.ok(await box.isHidden());
    for (const invalid of ['1234','143','1624','12345','0034']) {
      await a.fill(invalid);
      assert.ok(await box.isHidden(),invalid);
    }
    await a.fill('②①③④');
    assert.ok(await box.isVisible());
    assert.deepEqual(await calls(),[0,0,0]);
    await see();
    assert.match(await box.innerText(),/4명 중 3명.*\s+상승 1명 · 하락 2명/);
    assert.match(await box.innerText(),/틀린 번호만 바뀌는 학생이 1명/);
    assert.ok(!(await box.innerHTML()).includes('student-private'));
    assert.equal(await box.locator('tbody tr').count(),2);
    assert.deepEqual(await box.locator('tbody tr').first().locator('td').allTextContents(),['1 → 2','25','2 → 1']);
    assert.deepEqual(await calls(),[1,0,0]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if (process.env.SS_SHOT_PATH) {
      await box.scrollIntoViewIfNeeded();
      await page.screenshot({path:path.join(process.env.SS_SHOT_PATH,'impact-' + width + '.png')});
    }
    await p.fill('0.5,1.5,2,3');
    assert.equal(await box.locator('table').count(),0);
    await see();
    assert.match(await box.innerText(),/만점 100 → 7점/);
    await p.fill('3,2');
    assert.ok(await box.isHidden());
    await p.fill('25');
    await a.fill('2234');
    await see();
    assert.match(await box.innerText(),/4명 중 3명.*\s+상승 1명 · 하락 2명/);
    await page.locator('#acx button.pri').click();
    await page.waitForFunction(()=>test.results.length===3);
    const values = await page.evaluate(()=>[test.saved[0].answers,test.results.map(r=>r.score),test.results.map(r=>r.answers)]);
    assert.deepEqual(values,[[2,2,3,4],[75,75,50],[[1,2,3,4],[2,1,3,4],[1,1,3,4]]]);
    assert.deepEqual(await calls(),[4,1,3]);
    assert.ok(await box.isHidden());
  }
  await draw();
  await a.fill('2234');
  for (const [type,rx] of [['stale',/바뀌었/],['error',/못했/],['duplicate',/못했/]]) {
    await model(type);
    await preview.click();
    assert.match(await status.innerText(),rx);
    assert.equal(await box.locator('table').count(),0);
  }
  for (const type of ['stale','title']) {
    await model(type);
    await page.locator('#acx button.pri').click();
    assert.deepEqual(await calls(),[3,0,0]);
    assert.equal(await a.inputValue(),'2234');
  }
  await model('slow-exam');
  await page.locator('#acx button.pri').click();
  await page.waitForFunction(()=>!!test.resume);
  await p.fill('10');
  await page.evaluate(()=>test.resume());
  assert.deepEqual(await calls(),[3,0,0]);
  assert.equal(await p.inputValue(),'10');
  await p.fill('25');
  await model('empty');
  await see();
  assert.match(await status.innerText(),/아직 제출/);
  await model('pending');
  await preview.click();
  await page.waitForFunction(()=>!!test.finish);
  await a.fill('3234');
  await page.evaluate(()=>{test.finish();test.finish=null;});
  assert.equal(await box.locator('table').count(),0);
  await preview.click();
  await page.waitForFunction(()=>!!test.finish);
  await page.evaluate(()=>{test.current=false;test.finish();test.finish=null;});
  assert.equal(await box.locator('table').count(),0);
  assert.deepEqual(await calls(),[6,0,0]);
  await draw();
  await input('n').fill('5'); await a.fill('22345'); await see();
  assert.match(await box.innerText(),/4명은 답안이 짧아/);
  await model('pending');
  await preview.click();
  await page.waitForFunction(()=>!!test.finish);
  await page.evaluate(()=>{document.querySelector('#acx').remove();test.finish();});
  assert.equal(await box.count(),0);
  assert.deepEqual(await calls(),[2,0,0]);
  assert.deepEqual(errors,[]);
  console.log('OK 재채점 미리보기·배점·오답 이동·조회 오류·도중 변경·실제 저장 결과 대조');
} finally {await browser.close();}
