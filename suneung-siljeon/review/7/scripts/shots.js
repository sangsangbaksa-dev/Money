// usage: node shots.js <baseURL> <outdir>
// 쓰는 법: python3 -m http.server 로 suneung-siljeon/public 을 띄운 뒤 node shots.js http://localhost:8000/ <저장 폴더>  (A11Y=1 이면 axe-core 대비 검사도)
const { chromium } = require('playwright');
const fs = require('fs');
const [base, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const today = new Date(); const d = n => { const x = new Date(today); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
const recs = [];
[[62, 20], [71, 13], [78, 9], [84, 4]].forEach(([s, ago], i) => recs.push({ id: 'r' + i, date: d(ago), type: 'suneung', title: `${d(ago)} 국어`, subject: '국어', choice: '화법과 작문', score: s, max: 100, right: 45 - 5 + i, total: 45, wrong: [{ q: 7 + i, a: '2', k: '4' }, { q: 18, a: '1', k: '3' }, { q: 33 + i, a: '5', k: '2' }], used: 4500 + i * 60, edits: 3, pace: [10, 22, 35, 48, 60] }));
[[55, 12], [68, 5]].forEach(([s, ago], i) => recs.push({ id: 'm' + i, date: d(ago), type: 'suneung', title: `${d(ago)} 수학`, subject: '수학', score: s, max: 100, right: 20, total: 30, wrong: [{ q: 14, a: '3', k: '5' }, { q: 21, a: '12', k: '128', s: true }], used: 5800 }));
const seed = { records: recs, cfg: { sys: 'y28', nstep: '', scope: 'day', subject: 'kor', korC: 0, mathC: 1, tam: ['생활과 윤리', '사회·문화'], omr: 'digital', noise: 'off', prep: '0', clock: 'remain', coach: 'off', events: 'off', nq: 25, nmin: 50, nsub: '수학' }, lastMode: 'suneung', goals: { dday: { label: '수능', date: d(-340) }, targets: { '국어': 90 } } };
const W = [360, 768, 1280], T = ['light', 'dark'];
const report = [];
const AXE = process.env.A11Y && fs.readFileSync(process.env.AXE_PATH || require.resolve('axe-core/axe.min.js'), 'utf8');
const A11Y = process.env.A11Y;
(async () => {
  const browser = await chromium.launch();
  for (const w of W) for (const t of T) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 760 : 900 }, colorScheme: t, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await ctx.route(/supabase|googleapis|gstatic/, r => r.abort());
    // CDN(jsdelivr)이 이 환경에서 막혀 있어 Pretendard 대신 설치된 한글 글꼴로 대신 그려요 (전/후 동일 조건)
    await ctx.route(/jsdelivr/, r => r.fulfill({ contentType: 'text/css', body: '@font-face{font-family:"Pretendard Variable";src:local("NanumBarunGothic");font-weight:100 500}@font-face{font-family:"Pretendard Variable";src:local("NanumBarunGothic Bold"),local("NanumBarunGothicBold");font-weight:600 900}' }));
    await ctx.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); sessionStorage.setItem('seeded', '1'); } }, seed);
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    const shot = async name => {
      await page.waitForTimeout(350);
      const o = await page.evaluate(() => { const sw = document.documentElement.scrollWidth, iw = innerWidth; const bad = []; if (sw > iw) { for (const el of document.querySelectorAll('body *')) { const r = el.getBoundingClientRect(); if (r.right > iw + 1 && r.width > 0) bad.push((el.id ? '#' + el.id : el.tagName.toLowerCase()) + '.' + [...el.classList].join('.') + ' ' + Math.round(r.right)); } } return { sw, iw, bad: bad.slice(0, 6), h: document.documentElement.scrollHeight }; });
      let ax = [];
      if (A11Y) { await page.evaluate(AXE); ax = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => ({ id: v.id, n: v.nodes.length, ex: v.nodes.slice(0, 3).map(n => n.target.join(' ') + ' | ' + (n.any[0]?.message || '').slice(0, 90)) }))); }
      report.push({ w, t, name, over: o.sw > o.iw, sw: o.sw, bad: o.bad, ax });
      const h = Math.min(o.h, w < 700 ? 2600 : 2000);
      const vh = w < 700 ? 760 : 900;
      await page.setViewportSize({ width: w, height: Math.max(vh, h) }); await page.waitForTimeout(150);
      await page.screenshot({ path: `${out}/${name}-${w}-${t}.png` });
      await page.setViewportSize({ width: w, height: vh });
    };
    const nav = async v => { await page.evaluate(v => { location.hash = v; }, v); await page.waitForTimeout(250); };
    await page.goto(base + '#home', { waitUntil: 'load' }); await page.waitForTimeout(600);
    await shot('01-home');
    await nav('setup'); await shot('02-setup');
    await nav('records'); await shot('07-records');
    await nav('notes'); await shot('08-notes');
    await nav('noise'); await shot('09-noise');
    await nav('account'); await shot('10-account');
    // 시험
    await nav('setup'); await page.click('#f button[type=submit]'); await page.waitForTimeout(800);
    for (const q of [1, 2, 3, 5]) { const b = await page.$(`#omr .b[data-q="${q}"]`); if (b) await b.click().catch(() => {}); }
    await page.evaluate(() => scrollTo(0, 0));
    await shot('03-exam');
    await page.click('#submit'); await page.waitForTimeout(400);
    await shot('04-precheck');
    await page.click('.dlg [data-a="1"]'); await page.waitForTimeout(600);
    await shot('05-break');
    await page.click('#stop'); await page.waitForTimeout(600);
    await shot('06a-score');
    await page.fill('#paste', '13524135241352413524135241352413524135241352413524'); await page.dispatchEvent('#paste', 'change');
    await page.click('#grade-btn'); await page.waitForTimeout(400);
    if (await page.$('.dlg [data-a="1"]')) { await page.click('.dlg [data-a="1"]'); await page.waitForTimeout(500); }
    await shot('06b-result');
    if (errs.length) report.push({ w, t, errors: errs });
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(`${out}/overflow.json`, JSON.stringify(report, null, 1));
  for (const r of report) if (r.over || r.errors || (r.ax && r.ax.length)) console.log(JSON.stringify(r));
  console.log('shots', report.length);
})();
