// 분석·성적표 회귀 테스트: 성적표 인쇄, 등급 유지, 만점이 섞인 과목, 시간 배분, 퀴즈 새로 만들기, 시험 비교, 옛 기록
// 바깥 요청은 모두 막아요. 실행: markingday/ 에서 `node scripts/test-analysis.mjs`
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
  await ctx.route(/\/api\/ai/, r => { asked.push(r.request().postDataJSON()); r.fulfill({ json: { text: '답변', questions: [{ q: '문제', choices: ['1', '2', '3', '4', '5'], answer: 1, explain: '해설' }] } }); });
  await ctx.addInitScript(s => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); }, { seenWelcome: true, mig: 1, plusTrial: Date.now() + 5 * 864e5, ...data });
  const p = await ctx.newPage(); p.setDefaultTimeout(3000); p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '#' + view); await p.waitForSelector('body[data-view] #app > *');
  return p;
}
const nav = async (p, v) => { await p.evaluate(v => { location.hash = v; }, v); await p.waitForTimeout(150); };
const txt = (p, s) => p.$$eval(s, l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
const step = async (name, f) => { try { await f(); } catch (e) { ok(name, false, e.message.split('\n')[0]); } };

try {
  await step('성적표 인쇄', async () => {
    const p = await open({ records: [rec('a', 3, '국어', 84, 100, 45, 4500, { grade: 2 })] }, 'records');
    await p.emulateMedia({ media: 'print' }); await p.evaluate(() => document.body.classList.add('printing-report'));
    const v = await p.evaluate(() => ({ h: document.querySelector('.rcard').getBoundingClientRect().height, text: document.querySelector('#app').innerText }));
    ok('인쇄에 성적표만 나옴', v.h > 100 && v.text.includes('모의고사 성적표') && !/시험 기록|한 줄 진단|백업/.test(v.text), v);
    await p.emulateMedia({ media: 'screen' }); await p.evaluate(() => document.body.classList.remove('printing-report'));
    await p.click('.rec summary'); await p.fill('.cutf [name=c1]', '92'); await p.click('.cutf [type=submit]');
    const g = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.records'))[0].grade);
    ok('1등급 컷만 저장해도 등급 유지', (await g()) === 2, await g());
    await p.click('.rec summary'); await p.click('.cutf [data-clear]');
    ok('컷 지우기는 그대로 등급을 지움', (await g()) === null, await g());
    await p.context().close();
  });
  await step('만점이 섞인 과목', async () => {
    const n = { type: 'naesin', wrong: [] }, w = { wrong: [] };
    const p = await open({ records: [rec('a', 20, '한국사', 45, 50, 20, 1500, w), rec('b', 15, '한국사', 46, 50, 20, 1500, w), rec('c', 10, '한국사', 70, 100, 25, 2500, n), rec('d', 5, '한국사', 60, 100, 25, 2500, n)], goals: { dday: {}, targets: { 한국사: 48 } } }, 'home');
    const h = await txt(p, '.goalrow'); ok('홈 목표는 50점 기록과 비교', h[0] === '한국사46/48', h);
    ok('지금 할 것도 50점 기록 기준', /한국사.*목표까지 2점/s.test((await txt(p, '.learn-copy')).join()), await txt(p, '.learn-copy'));
    await nav(p, 'records'); const t = await txt(p, '.tile');
    ok('분석 평균·최고는 최근 만점끼리', /평균.*100점 만점.*65$/.test(t[1]) && /70$/.test(t[2]), t);
    ok('다른 만점의 목표는 비교하지 않음', !(await p.$('.chart .tgt')) && !/목표 달성|목표까지/.test((await txt(p, '.trendln')).join()), await txt(p, '.trendln'));
    await nav(p, 'report'); const r = await txt(p, '.rptable tbody td');
    ok('리포트도 최근 만점끼리', r.join() === '4,65,70,60,-10' && /100점 만점/.test((await txt(p, '.rptable tbody th'))[0]), r);
    await nav(p, 'ex-target'); const x = await txt(p, '.ex-trow');
    ok('목표 역산은 다른 만점의 목표를 안 가져옴', x.length === 1 && /목표 점수를 넣어/.test(x[0]), x);
    await p.context().close();
  });
  await step('옛 기록과 시간 배분', async () => {
    const old = rec('b', 2, '국어', 80, 100, 25, 0, { type: 'naesin' }); delete old.used; delete old.right;
    const p = await open({ records: [rec('a', 5, '국어', 80, 100, 25, 3000, { type: 'naesin' }), old] }, 'records');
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
    const make = async () => { await nav(p, 'home'); await nav(p, 'ai-quiz'); await p.fill('#qunit', '확률'); const t = Date.now(); await p.click('#qmake'); await p.waitForFunction(t => JSON.parse(localStorage.getItem('md.ai2.quiz') || '[]')[0]?.at >= t, t, { timeout: 6000 }); };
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
