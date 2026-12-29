// 분석·성적표 회귀 테스트: 성적표 인쇄, 등급 유지, 만점이 섞인 과목, 시간 배분, 퀴즈 새로 만들기, 시험 비교, 옛 기록
// 바깥 요청은 모두 막아요. 실행: suneung-siljeon/ 에서 `node scripts/test-analysis.mjs`
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), errs = [], fails = [], asked = [];
const ok = (name, v, got) => { if (v) console.log(`  ok   ${name}`); else { fails.push(name); console.log(`  FAIL ${name} → ${JSON.stringify(got)}`); } };
const day = n => new Date(Date.now() - n * 864e5).toLocaleDateString('sv');
const rec = (id, ago, subject, score, max, total, used, x = {}) => ({ id, date: day(ago), type: 'suneung', title: subject + id, subject, score, max, right: total - 1, total, wrong: [{ q: 3, a: '2', k: '4' }], used, ...x });
const pace = l => l.map(([s, e, sec]) => ({ s, e, sec }));
async function open(data, view) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  await ctx.route(/\/js\/config\.js$/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/(SUPABASE_(?:URL|ANON_KEY):\s*)'[^']*'/g, "$1''") }); });
  await ctx.route(/\/api\/ai/, r => { if(r.request().method()==='HEAD')return r.fulfill({status:204,headers:{'x-md-ai':'openai-v1'}}); asked.push(r.request().postDataJSON()); r.fulfill({ json: { text: '답변', questions: [{ q: '문제', choices: ['1', '2', '3', '4', '5'], answer: 1, explain: '해설' }] } }); });
  await ctx.addInitScript(s => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); }, { seenWelcome: true, mig: 1, plusTrial: Date.now() + 5 * 864e5, ...data });
  const p = await ctx.newPage(); p.setDefaultTimeout(3000); p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '#' + view); await p.waitForSelector('body[data-view] #app > *');
  return p;
}
const nav = async (p, v) => { await p.evaluate(v => { location.hash = v; }, v); await p.waitForTimeout(150); };
const txt = (p, s) => p.$$eval(s, l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
const step = async (name, f) => { try { await f(); } catch (e) { ok(name, false, e.message.split('\n')[0]); } };

try {
  await step('대량 점수 그래프', async () => {
    const p = await open({ records: Array.from({ length: 600 }, (_, i) => rec('long' + i, 600 - i, '수학', i === 99 ? 3 : i === 201 ? 100 : i === 599 ? 87 : 50, 100, 30, 3000)) }, 'records');
    const v = await p.evaluate(() => {
      const dots = [...document.querySelectorAll('.chart .dot')].map(el => +el.getAttribute('cy'));
      return { count: dots.length, min: Math.min(...dots), max: Math.max(...dots), last: document.querySelector('.chart .val')?.textContent, note: document.querySelector('.chart').previousElementSibling?.textContent, records: document.querySelectorAll('.rec').length };
    });
    ok('600회 기록의 최고·최저와 최신 점수 유지, 표시 점은 120개 이하', v.count <= 120 && v.min === 18 && v.max > 140 && v.last === '87' && v.note.includes('전체 600회') && v.records === 20, v);
    await p.context().close();
  });
  await step('특수 과목 이름과 목표', async () => {
    const names = ['constructor', '__proto__', 'toString'], p = await open({ records: names.map((name, i) => rec('custom' + i, i + 1, name, 50 + i, 100, 30, 1500, { type: 'naesin' })), study: [{ id: 'study', date: day(0), subject: 'constructor', sec: 1800 }] }, 'goals');
    const f = p.locator('#gf');
    await f.waitFor();
    for (const name of names) await f.locator(`input[name="t:${name}"]`).fill('75');
    await f.locator('[type=submit]').click();
    const saved = JSON.parse(await p.evaluate(() => localStorage.getItem('md.goals'))).targets;
    ok('특수 이름도 일반 과목처럼 목표 저장', names.every(name => Object.hasOwn(saved, name) && saved[name] === 75), saved);
    await nav(p, 'records'); await p.locator('.chipb[data-s="constructor"]').click();
    ok('특수 이름 과목의 분석이 열림', (await txt(p, '.flow h3'))[0] === 'constructor 점수 흐름' && (await txt(p, '.rec')).length === 1, await txt(p, '.flow h3'));
    await nav(p, 'st-report');
    ok('특수 이름의 공부시간도 정확히 표시', (await txt(p, '.st-prow')).some(s => s.includes('constructor') && s.includes('30분')), await txt(p, '.st-prow'));
    await p.context().close();
  });
  await step('성적표 인쇄', async () => {
    const p = await open({ name:'가상 옛 응시자', records: [rec('a', 3, '국어', 84, 100, 45, 4500, { grade: 2 })] }, 'records');
    ok('성적표에 시험의 옛 성명이 자동으로 붙지 않음', !(await p.locator('.rchead').textContent()).includes('가상 옛 응시자'),await p.locator('.rchead').textContent());
    await p.locator('.rcname input').fill('가상 성적표 이름');
    ok('이번 성적표에 직접 입력한 이름만 표시', (await p.locator('.rchead').textContent()).includes('가상 성적표 이름'));
    // 비동기로 인쇄 창을 띄우는 브라우저를 재현합니다. print()가 돌아와도
    // 실제 인쇄가 끝나기 전까지 성적표 전용 인쇄 상태를 유지해야 합니다.
    await p.evaluate(()=>{window.print=()=>{};});
    await p.click('#rcpr'); await p.waitForTimeout(750);
    ok('인쇄 대화상자가 닫히기 전에 성적표 전용 양식이 풀리지 않음',await p.evaluate(()=>document.body.classList.contains('printing-report')));
    await p.emulateMedia({ media: 'print' });
    const v = await p.evaluate(() => ({ h: document.querySelector('.rcard').getBoundingClientRect().height, text: document.querySelector('#app').innerText }));
    ok('인쇄에 성적표만 나옴', v.h > 100 && v.text.includes('모의고사 성적표') && v.text.includes('가상 성적표 이름') && !/시험 기록|많이 틀린 곳|백업|성명 입력/.test(v.text), v);
    await p.emulateMedia({ media: 'screen' });
    await p.evaluate(()=>dispatchEvent(new Event('afterprint')));
    ok('인쇄 종료 시 성적표 상태 정리',!(await p.evaluate(()=>document.body.classList.contains('printing-report'))));
    await p.evaluate(()=>{window.print=()=>{throw Error('blocked');};});
    await p.click('#rcpr');
    ok('인쇄를 막은 브라우저도 즉시 일반 화면으로 복구',!(await p.evaluate(()=>document.body.classList.contains('printing-report'))));
    await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('.rcard');
    ok('직접 입력한 성적표 이름도 점수나 저장소에 남기지 않음', !(await p.locator('.rchead').textContent()).includes('가상 성적표 이름')&&!JSON.stringify(await p.evaluate(()=>Object.entries(localStorage))).includes('가상 성적표 이름'));
    await p.click('.rec summary'); await p.fill('.cutf [name=c1]', '92'); await p.click('.cutf [type=submit]');
    const g = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.records'))[0].grade);
    ok('1등급 컷만 저장해도 등급 유지', (await g()) === 2, await g());
    // 등급컷을 저장하면 보던 기록이 펼쳐진 채로 남습니다
    ok('등급컷 저장 뒤 기록이 펼쳐져 있음', await p.locator('.rec[open]').count() === 1);
    const ci=p.locator('.cutf [name=c1]');await ci.focus();await p.keyboard.press('Control+A');await p.keyboard.press('e');
    ok('읽을 수 없는 숫자 입력은 기존 등급컷을 지우지 않음',await ci.evaluate(e=>e.validity.badInput)&&await p.locator('.cutf [type=submit]').isDisabled()&&JSON.parse(await p.evaluate(()=>localStorage.getItem('md.cuts'))).a[0]===92);
    await ci.fill('92');await p.click('.cutf [data-clear]');
    ok('컷 지우기는 그대로 등급을 지움', (await g()) === null, await g());
    await p.context().close();
  });
  await step('만점이 섞인 과목', async () => {
    const n = { type: 'naesin', wrong: [] }, w = { wrong: [] };
    const p = await open({ records: [rec('a', 20, '한국사', 45, 50, 20, 1500, w), rec('b', 15, '한국사', 46, 50, 20, 1500, w), rec('c', 10, '한국사', 70, 100, 25, 2500, n), rec('d', 5, '한국사', 60, 100, 25, 2500, n)], goals: { dday: {}, targets: { 한국사: 48 } } }, 'home');
    const h = await txt(p, '.goalrow'); ok('홈 목표는 50점 기록과 비교', h[0] === '한국사46/48', h);
    ok('지금 할 것도 50점 기록 기준', (await txt(p, '.learn-label span'))[0] === '한국사' && (await txt(p, '#learn-next'))[0] === '목표까지 2점', await txt(p, '.learn-focus'));
    await p.click('#now-go'); await p.waitForSelector('#f');
    ok('목표 연습은 비교한 수능형 한국사로 연결', await p.inputValue('select[name=subject]') === 'hist', await p.inputValue('select[name=subject]'));
    await nav(p, 'records'); const t = await txt(p, '.tile');
    ok('분석 평균·최고는 최근 만점끼리', /평균.*100점 만점.*65$/.test(t[1]) && /70$/.test(t[2]), t);
    ok('다른 만점의 목표는 비교하지 않음', !(await p.$('.chart .tgt')) && !/목표 달성|목표까지/.test((await txt(p, '.trendln')).join()), await txt(p, '.trendln'));
    await nav(p, 'report'); const r = await txt(p, '.rptable tbody td');
    ok('리포트도 최근 만점끼리', r.join() === '4,65,70,60,-10' && /100점 만점/.test((await txt(p, '.rptable tbody th'))[0]), r);
    await nav(p, 'ex-target'); const x = await txt(p, '.ex-trow');
    ok('목표 역산은 다른 만점의 목표를 안 가져옴', x.length === 1 && /목표 점수를 넣어/.test(x[0]), x);
    await p.context().close();
  });
  await step('같은 만점이라도 다른 시험 배열은 성적 비교에서 제외', async () => {
    const sample = { sys: 'y28', mathLayout: 'sample28' };
    const p = await open({ records: [
      rec('sample1', 3, '수학', 71.25, 100, 30, 5000, {...sample,wrong:[{q:22,a:'2',k:'23',s:true},{q:22,a:'2',k:'23',s:true}]}),
      rec('other', 2, '수학', 99, 100, 30, 1000, { sys: 'y28',wrong:[{q:16,a:'2',k:'23',s:true}] }),
      rec('sample2', 1, '수학', 82.5, 100, 30, 5000, {...sample,wrong:[{q:22,a:'2',k:'23',s:true}],mis:[{q:3,s:'4',o:'2',lost:.04}]}),
    ], notes:{'sample1:22':{unit:'가상 통합형 단원'},'sample2:22':{unit:'가상 통합형 단원'},'other:16':{unit:'이전 배열 단원'}} }, 'records');
    const a = await txt(p, '.tile'), row = await txt(p, '.rctbl tbody td');
    ok('성적 카드에서 다른 유형의 점수를 섞어 비교하지 않음', a[1].endsWith('76.88') && a[2].endsWith('82.5') && row[2] === '+11.25' && row[3].includes('최고 82.5'), {a,row});
    const h16=await p.locator('#heat .heat .hc').nth(15).getAttribute('title'),h22=await p.locator('#heat .heat .hc').nth(21).getAttribute('title');
    ok('번호·소요 시간도 새 배열 기준으로 다른 배열 및 중복 오답 제외',h16.includes('2회 중 0회')&&h22.includes('2회 중 2회')&&a[3].endsWith('83:20')&&(await p.locator('.rec-scope').textContent()).includes('2회 기준'),{h16,h22,a});
    ok('단원별 오답 수에서도 같은 번호 중복 제거', (await txt(p,'.two .goalrow')).some(t=>t==='가상 통합형 단원2')&&!(await txt(p,'.two .goalrow')).some(t=>t.includes('이전 배열 단원')));
    const plan=await p.evaluate(async()=>{const {weakplanPayload}=await import('/js/views/records.js');return weakplanPayload(JSON.parse(localStorage.getItem('md.records')));});
    ok('전략의 번호별 오답률과 점수도 같은 체제 기준',plan.bins.수학.join() === '1~10번 0%,11~20번 0%,21~30번 10%' && plan.subjects[0].최근.join()==='71%,83%',plan);
    await nav(p, 'report');
    const r = await txt(p, '.rptable tbody td');
    ok('종합 리포트도 동일 시험의 소수 점수 보존', r.join() === '3,76.88,82.5,82.5,+11.25', r);
    const rp=await p.locator('.rprint').textContent();
    ok('리포트 구간은 최근 배열만, 오답노트 전체 건수는 보존',rp.includes('수학 21~25번')&&!rp.includes('수학 16~20번')&&rp.includes('정리 안 한 오답 3문항'),rp);
    ok('소수 둘째 자리 옮겨 적기 손실도 리포트에 보존', (await p.locator('.rprint').textContent()).includes('옮겨 적기 손실 0.04점'),await p.locator('.rprint').textContent());
    await p.evaluate(()=>{window.print=()=>{};});
    await p.click('#rpprint');await p.waitForTimeout(750);
    ok('종합 리포트도 실제 인쇄 종료 이벤트까지 유지',await p.evaluate(()=>document.body.classList.contains('printing-rp')));
    await p.evaluate(()=>dispatchEvent(new Event('afterprint')));
    ok('종합 리포트 인쇄 종료 후 정리',!(await p.evaluate(()=>document.body.classList.contains('printing-rp'))));

    await p.context().close();
  });
  await step('같은 날짜 다른 수능 체제 성적표 분리', async () => {
    const make=(id,subject,score,max,total,sys)=>rec(id,1,subject,score,max,total,2000,{sys,wrong:[]});
    const p=await open({records:[
      make('a1','국어',85,100,45,'y27'),make('a2','수학',85,100,30,'y27'),make('a3','생활과 윤리',40,50,20,'y27'),make('a4','사회·문화',41,50,20,'y27'),
      make('b1','국어',90,100,45,'y28'),make('b2','수학',90,100,30,'y28'),make('b3','통합사회',45,50,25,'y28'),make('b4','통합과학',46,50,25,'y28')
    ]},'records');
    const subjects=()=>txt(p,'.rctbl tbody th'), total=()=>txt(p,'.rctbl tfoot tr:first-child td:first-of-type');
    ok('2028 성적표에 이전 체제 탐구가 더해지지 않음', (await subjects()).join(',')==='국어,수학,통합사회,통합과학'&&(await total())[0]==='271/300',{subjects:await subjects(),total:await total()});
    await p.locator('.rcpick select').selectOption({label:day(1)+' · 2027학년도'});
    ok('같은 날의 2027 성적표도 따로 선택 가능', (await subjects()).join(',')==='국어,수학,사회·문화,생활과 윤리'&&(await total())[0]==='251/300',{subjects:await subjects(),total:await total()});
    await p.context().close();
  });
  await step('옛 기록과 시간 배분', async () => {
    const old = rec('b', 2, '국어', 80, 100, 25, 0, { type: 'naesin' }); delete old.used; delete old.right;
    const older = { ...old, id: 'c', date: day(8) }; // 구간·시간 통계는 3회부터 보여요
    const p = await open({ records: [rec('a', 5, '국어', 80, 100, 25, 3000, { type: 'naesin' }), old, older] }, 'records');
    const t = await txt(p, '.tile'), m = await txt(p, '.rec p.muted');
    ok('평균 소요는 시간이 있는 기록만', /50:00$/.test(t[3]), t);
    ok('없는 값은 빈칸 없이 뺌', m.every(s => !/^\/|· 0:00|^ *·/.test(s)), m);
    await nav(p, 'ai-pacecoach'); let v = await txt(p, '.ai2-tiles .tile');
    ok('내신에 limit이 없으면 제한 시간 대비를 뺌', !v.join().includes('제한 시간') && /50분$/.test(v[1]), v);
    await p.evaluate(() => { const R = JSON.parse(localStorage.getItem('md.records')); R[0].limit = 6000; localStorage.setItem('md.records', JSON.stringify(R)); });
    await nav(p, 'home'); await nav(p, 'ai-pacecoach'); v = await txt(p, '.ai2-tiles .tile');
    ok('limit이 있으면 그 시간 기준', v.some(s => /제한 시간 대비50%/.test(s)), v);
    await p.context().close();
  });
  await step('퀴즈', async () => {
    const p = await open({}, 'ai-quiz'); asked.length = 0;
    const make = async () => { await nav(p, 'home'); await nav(p, 'ai-quiz'); await p.fill('#qunit', '확률'); const t = Date.now(); await p.click('#qmake'); await p.check('.ai-transfer input'); await p.click('.ai-transfer [data-send]'); await p.waitForFunction(t => JSON.parse(localStorage.getItem('md.ai2.quiz') || '[]')[0]?.at >= t, t, { timeout: 6000 }); };
    await make(); await make();
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('md.ai2.quiz')); localStorage.setItem('md.ai2.quiz', JSON.stringify(s.slice(0, 1))); });
    await make();
    const s = asked.map(a => JSON.stringify(a)); ok('지우고 다시 만들어도 새 요청', new Set(s).size === 3, s);
    await p.context().close();
  });
  await step('시험 비교', async () => {
    const p = await open({ records: [rec('a', 5, '국어', 80, 100, 45, 4800, { pace: pace([[1, 10, 600], [21, 30, 1000]]) }), rec('b', 2, '국어', 80, 100, 25, 3000, { pace: pace([[1, 10, 700], [21, 25, 400]]) })] }, 'ex-compare');
    const r = await txt(p, '.ex-table:not(.ex-cmp) tbody tr');
    ok('끝 번호가 다른 구간은 -', r[0] === '1~10번10:0011:40' && r[1] === '21~30번16:40-', r);
    await p.context().close();
  });
  ok('화면 오류 없음', !errs.length, errs);
} finally { await browser.close(); srv.close(); }
if (fails.length) { console.log('ANALYSIS FAIL: ' + fails.join(', ')); process.exit(1); }
console.log('ANALYSIS OK');
