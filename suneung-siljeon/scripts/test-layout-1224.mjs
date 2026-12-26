// node scripts/test-layout-1224.mjs [스크린샷 폴더]
// 학생 화면 디자인 점검: 폭 6개 × 밝은/어두운 모드에서 가로 넘침·화면 밖 요소·어두운 모드에 남은 흰 바탕,
// 노트북 낮은 화면(1280×720)에서 시험 시계·답안지, 2028 수학 답안지(1~21 객관식, 22~30 단답형) 칸 겹침,
// 인쇄(A4 한 쪽·어두운 모드 글자색). 학원 화면과 공개 페이지는 다른 검사가 맡아요
import { declineFill } from './candidate-fixture.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile, mkdir } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { localMode } from './mobile.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url)), shots = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.resolve(root, '.' + (u === '/' ? '/index.html' : u)); if (!f.startsWith(root + path.sep)) throw Error(); const b = await readFile(f); r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
if (shots) await mkdir(shots, { recursive: true });
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), errs = [], fails = [];
let n = 0; const ok = (name, v, more = '') => { n++; if (v) console.log('  ok  ', name); else { console.log('  FAIL', name, more); fails.push(name + ' ' + more); } };
const d = k => { const x = new Date(); x.setDate(x.getDate() - k); return x.toISOString().slice(0, 10); };
const recs = [[62, 20], [71, 13], [78, 9], [84, 4]].map(([s, ago], i) => ({ id: 'r' + i, date: d(ago), type: 'suneung', title: `${d(ago)} 국어`, subject: '국어', choice: '화법과 작문', score: s, max: 100, right: 40 + i, total: 45, wrong: [{ q: 7 + i, a: '2', k: '4' }, { q: 18, a: '1', k: '3' }], used: 4500 + i * 60, edits: 3, pace: [10, 22, 35, 48, 60] }));
recs.push({ id: 'm0', date: d(5), type: 'suneung', sys: 'y28', title: `${d(5)} 수학`, subject: '수학', score: 68, max: 100, right: 20, total: 30, wrong: [{ q: 14, a: '3', k: '5' }, { q: 22, a: '12', k: '128', s: true }], used: 5800, short: [22, 23, 24, 25, 26, 27, 28, 29, 30] });
const FONT = '@font-face{font-family:"Pretendard Variable";font-weight:100 550;src:local("NotoSansCJKkr-Regular"),local("Noto Sans CJK KR")}@font-face{font-family:"Pretendard Variable";font-weight:551 900;src:local("NotoSansCJKkr-Bold"),local("Noto Sans CJK KR Bold")}';
const cfg = { sys: 'y28', nstep: '', scope: 'day', subject: 'kor', omr: 'digital', noise: 'off', prep: '0', clock: 'remain', coach: 'off', events: 'off' };
const seedOf = c => ({ seenWelcome: true, mig: 1, records: recs, cfg: { ...cfg, ...c }, lastMode: 'suneung', goals: { dday: { label: '수능', date: d(-330) }, targets: { '국어': 90 } } });
const context = async (o, c = {}) => {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce', ...o });
  // 글꼴 CDN이 막힌 환경에선 Pretendard 대신 설치된 한글 글꼴로 그려요(엉뚱한 대체 글꼴이 'ss06'으로 숫자를 네모로 그리는 것 방지)
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => /pretendard/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'text/css', body: FONT }) : r.abort()); await localMode(ctx);
  await ctx.route(/\/api\/ai/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ text: '점검용 응답입니다.' }) }));
  await ctx.addInitScript(s => { window.print = () => {}; if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); }, seedOf(c));
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '#home', { waitUntil: 'domcontentloaded', timeout: 120000 }); await p.waitForSelector('body[data-view] #app > *', { timeout: 60000 });
  return { ctx, p };
};
const go = (p, v) => p.evaluate(async v => { (await import('/js/core/router.js')).go(v); await new Promise(r => setTimeout(r, 120)); }, v);
// 학원·체험·시험 진행 화면은 다른 검사가 맡아요
const SKIP = /^(exam|score|academy|acdemo|acct-|welcome|trial|invite)/;
try {
  // 1) 모든 학생 화면 × 폭 × 테마
  // 폭·테마 조합 12개를 넷씩 동시에 돌려요 (test.mjs의 3분 제한 안에 끝나게)
  const combos = [360, 390, 768, 1024, 1280, 1440].flatMap(width => ['light', 'dark'].map(colorScheme => [width, colorScheme])), results = [];
  const sweep = async ([width, colorScheme]) => {
    const { ctx, p } = await context({ viewport: { width, height: width < 700 ? 760 : width <= 1024 ? 900 : 720 }, colorScheme });
    const views = (await p.evaluate(async () => (await import('/js/core/router.js')).viewNames())).filter(v => !SKIP.test(v));
    const wide = [], out = [], white = [];
    for (const v of views) {
      await go(p, v);
      const r = await p.evaluate(dark => {
        const iw = innerWidth, name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList.length ? '.' + [...el.classList].join('.') : '');
        const res = { over: document.documentElement.scrollWidth - iw, out: [], white: [] };
        // 고른 칩·탭·실전쌤 단추는 테마가 일부러 글자색(--ink) 바탕으로 뒤집어 칠해요(css/theme.css .btn.ai, .seg button.on, .chipb.on). 그 색은 흰 바탕 경고에서 빼요
        const ink = (() => { const t = document.createElement('i'); t.style.background = 'var(--ink)'; document.body.append(t); const c = getComputedStyle(t).backgroundColor; t.remove(); return c; })();
        // 가로로 스크롤되는 칸(표·답안지 등) 안쪽은 넘쳐도 돼요
        const inScroller = el => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (/auto|scroll|hidden|clip/.test(s.overflowX)) return true; } return false; };
        for (const el of document.querySelectorAll('#app *')) {
          const b = el.getBoundingClientRect(); if (b.width * b.height <= 4 || getComputedStyle(el).visibility === 'hidden') continue; // 화면낭독기용 1px 글자는 빼요
          if ((b.right > iw + 1 || b.left < -1) && !inScroller(el) && getComputedStyle(el).position !== 'fixed') res.out.push(name(el) + ` ${Math.round(b.left)}~${Math.round(b.right)}`);
          // 그림 바탕(그라데이션 배너) 위의 흰 단추는 일부러 그런 거라 빼요
          const onArt = () => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).backgroundImage !== 'none') return true; return false; };
          if (dark && b.width * b.height > 2500 && !el.closest('.omr,.sheet,.pp,.paperv,.dash-art,.dexample,[aria-hidden=true],img,svg,canvas,video')) {
            const bg = getComputedStyle(el).backgroundColor, m = bg === ink ? null : bg.match(/[\d.]+/g)?.map(Number);
            if (m && (m[3] ?? 1) > .6 && m[0] > 225 && m[1] > 225 && m[2] > 225 && !onArt()) res.white.push(name(el));
          }
        }
        res.out = res.out.slice(0, 3); res.white = res.white.slice(0, 3); return res;
      }, colorScheme === 'dark');
      if (r.over > 0) wide.push(`${v}(+${r.over})`);
      if (r.out.length) out.push(`${v}: ${r.out.join(', ')}`);
      if (r.white.length) white.push(`${v}: ${r.white.join(', ')}`);
      if (shots) await p.screenshot({ path: `${shots}/${v}-${width}-${colorScheme}.png`, fullPage: true });
    }
    results.push([width, colorScheme, views.length, wide, out, white]);
    await ctx.close();
  };
  const queue = [...combos]; await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await sweep(queue.shift()); }));
  for (const [width, colorScheme, count, wide, out, white] of results.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]))) {
    ok(`${width} ${colorScheme}: 가로 넘침 없음 (${count}화면)`, !wide.length, wide.join(' '));
    ok(`${width} ${colorScheme}: 화면 밖으로 나간 요소 없음`, !out.length, out.join(' | '));
    if (colorScheme === 'dark') ok(`${width} 어두운 모드에 흰 바탕이 남지 않음`, !white.length, white.join(' | '));
  }

  // 2) 노트북 낮은 화면: 시계와 답안지가 가려지지 않아요
  for (const [width, height] of [[1280, 720], [1366, 680], [1024, 640], [740, 360]]) {
    const { ctx, p } = await context({ viewport: { width, height } });
    await go(p, 'setup'); await p.click('#f button[type=submit]'); await p.waitForSelector('body[data-view=exam] #omr .b');
    const seen = sel => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) return 'none'; const b = e.getBoundingClientRect(); if (b.top < 0 || b.bottom > innerHeight || b.left < 0 || b.right > innerWidth) return `밖 ${Math.round(b.top)}~${Math.round(b.bottom)}`; const h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e.contains(h) || h?.contains(e) ? '' : '덮임 ' + (h?.className || h?.tagName); }, sel);
    let s = await seen('#watch-face'); ok(`${width}×${height} 시험 시작: 손목시계가 보임`, !s, s);
    // 좁은 화면은 수험생 정보부터 보여 주므로 1번 문항으로 내려가서 확인해요
    if (width < 1000) await p.evaluate(() => document.querySelector('#omr .b[data-q="1"]')?.scrollIntoView({ block: 'center' }));
    s = await seen('#omr .b[data-q="1"]'); ok(`${width}×${height} 시험 시작: 1번 답란이 보임`, !s, s);
    await p.evaluate(() => document.querySelector('#omr .b[data-q="45"]')?.scrollIntoView({ block: 'center' }));
    s = await seen('#watch-face'); ok(`${width}×${height} 끝 문항으로 내려도 손목시계가 보임`, !s, s);
    s = await seen('#omr .b[data-q="45"]'); ok(`${width}×${height} 45번 답란이 보임`, !s, s);
    ok(`${width}×${height} 시험 화면 가로 넘침 없음`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    // 시계 막대가 화면 높이의 1/3을 넘지 않고(휴대폰 가로), 제출 전 점검 창은 제목부터 보여요
    ok(`${width}×${height} 시계 막대 높이`, await p.evaluate(() => document.querySelector('.examtop').offsetHeight < innerHeight / 3 || innerWidth >= 1000));
    if (shots) await p.screenshot({ path: `${shots}/exam-${width}x${height}.png` });
    await p.click('#submit'); await declineFill(p); await p.waitForSelector('.precheck');
    ok(`${width}×${height} 제출 전 점검 제목이 보임`, await p.evaluate(() => { const b = document.querySelector('#preh').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }));
    await ctx.close();
  }

  // 3) 2028 수학 답안지: 1~21 객관식, 22~30 단답형(백·십·일), 칸이 서로 겹치지 않음
  for (const width of [390, 1280]) {
    const { ctx, p } = await context({ viewport: { width, height: width < 700 ? 760 : 800 } }, { scope: 'one', subject: 'math' });
    await go(p, 'setup'); await p.click('#f button[type=submit]'); await p.waitForSelector('body[data-view=exam] #omr .b');
    const m = await p.evaluate(() => {
      const qs = [...document.querySelectorAll('#omr .r .b')].map(b => +b.dataset.q), sq = [...document.querySelectorAll('#omr .sq')].map(e => +e.querySelector('.b').dataset.q.split('_')[0]);
      const digits = [...document.querySelectorAll('#omr .sq')].map(e => e.querySelectorAll('.dcol').length);
      const boxes = [...document.querySelectorAll('#omr .sx:is(.col,.sq,.sbox,.forms,.ngwrap,.namebox,.idbox,.sign,.hwbox,.sfoot,.sh1)')].map(e => ({ c: e.className, b: e.getBoundingClientRect() }));
      const hit = [];
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i].b, b = boxes[j].b; const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (w > 1 && h > 1) hit.push(boxes[i].c + ' / ' + boxes[j].c); }
      // 단답형 칸 안 동그라미가 칸 밖으로 나가지 않음
      const spill = [...document.querySelectorAll('#omr .sq')].filter(e => { const o = e.getBoundingClientRect(); return [...e.querySelectorAll('.b')].some(b => { const r = b.getBoundingClientRect(); return r.bottom > o.bottom + 1 || r.right > o.right + 1 || r.left < o.left - 1; }); }).length;
      return { mc: [...new Set(qs)], sq, digits, hit: hit.slice(0, 4), spill };
    });
    ok(`${width} 2028 수학: 객관식 1~21`, m.mc.length === 21 && m.mc[0] === 1 && m.mc.at(-1) === 21, JSON.stringify(m.mc));
    ok(`${width} 2028 수학: 단답형 22~30, 칸마다 백·십·일`, JSON.stringify(m.sq) === JSON.stringify([22, 23, 24, 25, 26, 27, 28, 29, 30]) && m.digits.every(k => k === 3), JSON.stringify(m.sq));
    ok(`${width} 2028 수학: 답안지 칸끼리 겹치지 않음`, !m.hit.length, m.hit.join(' | '));
    ok(`${width} 2028 수학: 단답형 동그라미가 칸 안에 있음`, !m.spill, String(m.spill));
    // 객관식 끝(21번)에서 숫자로 마킹하면 21번이 칠해지고 현재 문항은 단답형 22번으로 넘어가요
    await p.focus('#omr .b[data-q="21"][data-v="1"]'); await p.keyboard.press('3');
    ok(`${width} 2028 수학: 21번 마킹 뒤 현재 문항이 22번`, await p.evaluate(() => document.querySelector('#omr .b[data-q="21"].on')?.dataset.v === '3' && !!document.querySelector('#omr .sq.cur #o22')));
    if (shots) await p.screenshot({ path: `${shots}/math28-${width}.png`, fullPage: true });
    await ctx.close();
  }

  // 4) 인쇄: 빈 답안지는 A4 가로 한 쪽, 어두운 모드에서도 글자는 어두운 색
  for (const colorScheme of ['light', 'dark']) {
    const { ctx, p } = await context({ viewport: { width: 1280, height: 900 }, colorScheme });
    await go(p, 'print');
    for (const k of ['kor', 'math', 'eng', 'hist', 'tam1', 'n25', 'n30']) {
      await p.click(`[data-pk="${k}"]`);
      const pdf = (await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
      const pages = (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length || +(pdf.match(/\/Type\s*\/Pages[^>]*?\/Count\s+(\d+)/)?.[1] || 0);
      ok(`${colorScheme} 인쇄 OMR ${k}: A4 한 쪽`, pages === 1, pages + '쪽');
      if (shots && k === 'math') await p.screenshot({ path: `${shots}/print-math-${colorScheme}.png` });
      await p.evaluate(() => document.body.classList.remove('printing'));
    }
    // 리포트·성적표 인쇄 상태의 글자색 (밝은 바탕에 어두운 글자)
    for (const [v, cls, sel] of [['report', 'printing-rp', '.rprint'], ['records', 'printing-report', '#rcard .rcard']]) {
      await go(p, v); if (!(await p.$(sel))) continue;
      await p.emulateMedia({ media: 'print', colorScheme });
      const lum = await p.evaluate(([cls, sel]) => { document.body.classList.add(cls); const c = getComputedStyle(document.querySelector(sel)).color.match(/[\d.]+/g).slice(0, 3).map(Number); document.body.classList.remove(cls); return (c[0] * .2126 + c[1] * .7152 + c[2] * .0722) / 255; }, [cls, sel]);
      ok(`${colorScheme} ${v} 인쇄 글자가 어두운 색`, lum < .45, lum.toFixed(2));
      await p.emulateMedia({ media: null, colorScheme });
    }
    await ctx.close();
  }
  ok('페이지 오류 없음', !errs.length, errs.slice(0, 3).join(' | '));
  assert.deepEqual(fails, []); console.log(`LAYOUT OK (${n})`);
} catch (e) { console.log('FAIL', e.message); process.exitCode = 1; } finally { await browser.close(); srv.close(); }
