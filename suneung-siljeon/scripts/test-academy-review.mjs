// 학원 사진 채점 확인: 못 읽은 칸을 정상이라 하지 않기, 사진 보며 고치기, 객관식만 받기, 학부모 글의 약속, 강사 권한 문구.
// 실행: suneung-siljeon/ 에서 `node scripts/test-academy-review.mjs`
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public', import.meta.url)), text = f => readFile(path.join(pub, f), 'utf8');
let pass = 0; const ok = async (name, fn) => { await fn(); pass++; console.log(`  ok   ${name}`); };

// ───── 계산 ─────
const D = await import('../public/js/domain/academy.js'), K = await import('../public/js/domain/academy-key.js');
await ok('빈칸 문구: 하나, 여럿, 이어진 뒤쪽', () => {
  assert.equal(D.blankNote([]), ''); assert.equal(D.blankNote([8]), '8번 빈칸'); assert.equal(D.blankNote([2, 3, 9]), '2, 3, 9번 빈칸');
  assert.equal(D.blankNote([5, ...Array.from({ length: 10 }, (_, i) => 21 + i)]), '5, 21~30번 빈칸');
});
await ok('단답형 정답은 알아채고, 끊어 쓴 객관식 정답은 그대로 받음', () => {
  for (const [s, n] of [['135242135413524213541 12 24 162', 30], ['12 24 162', 30], ['12 24 35', 3], ['1352421354 12 7 105', 25]]) assert.ok(K.looksShortAnswer(s, n), s);
  for (const [s, n] of [['13524 21354', 10], ['13524 21354 13', 20], ['1,3,5,2,4', 5], ['13524213541352421354', 20], ['①③⑤ ②④①', 6], ['1 2 - 4', 4], ['', 5]]) assert.ok(!K.looksShortAnswer(s, n), s);
});
await ok('4주 계획은 문항 수나 맞춤 재시험을 약속하지 않음', () => {
  for (const weak of [[{ t: '확률' }], [{ t: '확률' }, { t: '함수' }], []]) assert.doesNotMatch(D.planWeeks(weak).map(p => p.todo).join(' '), /문항 5개|맞춤 재시험/);
  assert.match(D.planWeeks([{ t: '확률' }])[1].todo, /비슷한 문항을 다시 풀/);
});
await ok("'선생님'이 두 번 붙지 않음", () => {
  const rep = { student: { name: '가' }, tries: [{ x: { title: 'T' }, r: { score: 1, max: 1 }, avg: 1, pct: 100 }], strong: [], weak: [], plan: [] };
  for (const teacher of ['예시 선생님', '예시', '김선생님']) assert.doesNotMatch(D.parentText(rep, { teacher }), /선생님 ?선생님/);
});
await ok('강사 권한 문구가 화면과 소개에서 같고 권한 정책(맡은 반)과 맞음', async () => {
  const view = await text('js/views/academy.js'), page = await text('academy.html');
  assert.match(view, /강사는 맡은 반만 볼 수 있습니다/); assert.doesNotMatch(view, /본인이 만든 반/); assert.match(page, /강사는 맡은 반만/);
  const sql = await readFile(new URL('../supabase/migrations/004_academy.sql', import.meta.url), 'utf8');
  assert.match(sql, /'teacher' and teacher_id = \(select auth\.uid\(\)\)/);
});
await ok('소개에 객관식만, AI 하루 10번, 서버에 저장하는 것, 시험지 안내', async () => {
  const page = await text('academy.html'), types = await text('js/views/academy-types.js');
  for (const re of [/객관식\(보기 4개, 5개\)만/, /계정당 하루 10번/, /서버에 저장하는 것/, /학부모 연락처/, /답안지 사진/, /Google AI/, /학생 이름이 있는 쪽은 빼고/]) assert.match(page, re);
  assert.match(types, /Google의 AI[^<]*학생 이름이 있는 쪽은 빼고/);
  assert.match(await text('js/views/academy-exam.js'), /객관식\(보기 4개, 5개\)만 채점/);
});

// ───── 브라우저 ─────
const { chromium } = createRequire(import.meta.url)('playwright');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(pub, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), errs = [];
const open = async (w = 390, h = 844) => {
  const c = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  await c.addInitScript(() => { localStorage.setItem('md.seenWelcome', 'true'); window.__shared = []; navigator.share = async d => { window.__shared.push(d.text); }; });
  const p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '#acdemo'); await p.waitForSelector('[data-demotab=scan]'); return p;
};

// 인쇄하는 답안지를 그대로 화면에 그려 사진처럼 흔든 뒤 읽어요
async function noise() {
  const p = await open(900, 1200), N = 40, key = Array.from({ length: N }, (_, i) => (i * 7 + 2) % 5 + 1);
  await p.evaluate(async N => {
    const S = await import('/js/views/academy-sheet.js'), box = document.createElement('div');
    box.id = 'box'; box.style.cssText = 'position:absolute;left:0;top:0;z-index:999;padding:30px;background:#777;width:max-content';
    box.innerHTML = S.sheetHtml({ name: '학원' }, { name: '반' }, { id: 'e1', n: N, choices: 5, title: '시험', subject: '', exam_date: '2026-12-26' }, { id: 's1', name: '가' });
    document.body.append(box); box.firstElementChild.style.zoom = 1; document.querySelector('#tabs').hidden = true; document.querySelector('#tabs').style.display = 'none';
  }, N);
  const shot = async (gray, faint) => {
    await p.evaluate(({ key, gray, faint }) => {
      const s = document.querySelector('#box>section'), bb = [...s.querySelectorAll('.acbb')]; s.style.filter = gray ? 'grayscale(1)' : ''; s.querySelectorAll('.zz').forEach(z => z.remove());
      // 4문항마다 빈칸 하나, 빈칸 다음 문항은 옅은 자국(faint가 0이면 그것도 빈칸), 나머지는 진하게
      key.forEach((v, i) => { const a = i % 4 === 0 ? 0 : i % 4 === 1 ? faint : .9; if (!a) return; const z = document.createElement('i'); z.className = 'zz'; z.style.cssText = bb[i * 5 + v - 1].style.cssText + `;position:absolute;border-radius:45%;background:rgba(20,20,24,${a})`; s.append(z); });
    }, { key, gray, faint });
    return (await p.locator('#box').screenshot()).toString('base64');
  };
  const read = (png, v) => p.evaluate(async ({ png, v, N }) => {
    const { readSheet } = await import('/js/lib/omrsheet.js'), img = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob());
    const s = (v.long || 1600) / Math.max(img.width, img.height), c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    const g = c.getContext('2d', { willReadFrequently: true }); if (v.blur) g.filter = `blur(${v.blur}px)`; g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height); let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; d.data[i] = d.data[i] * (v.gain || 1) * (1 - (v.shadow || 0) * Math.max(0, x / c.width + y / c.height - .7)) + (v.noise ? Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd()) * v.noise : 0); }
    const r = readSheet(d, N, 5); return { answers: r.answers, flags: r.flags };
  }, { png, v, N });
  const VARS = [{}, { noise: 12 }, { blur: 1.6, noise: 4 }, { shadow: .45, noise: 6 }, { gain: .6, noise: 6 }, { long: 1100, noise: 6 }, { gain: 1.18, noise: 4 }];
  const want = key.map((v, i) => (i % 4 < 2 ? 0 : v));
  await ok('깨끗한 답안지의 빈칸에는 흐림이 뜨지 않음 (잡음·그늘·흑백 인쇄 14가지)', async () => {
    for (const gray of [false, true]) { const png = await shot(gray, 0); for (const v of VARS) { const r = await read(png, v); assert.deepEqual(r.answers, want, JSON.stringify(v)); assert.deepEqual(r.flags, [], JSON.stringify({ gray, v, f: r.flags })); } }
  });
  await ok('0.3에 못 미치는 옅은 자국은 빈칸으로 두고 흐림으로 알림', async () => {
    const r = await read(await shot(false, .18), { noise: 6 });
    assert.deepEqual(r.answers, want); assert.deepEqual(r.flags.map(f => `${f.q}${f.why}`), key.map((_, i) => i).filter(i => i % 4 === 1).map(i => `${i + 1}흐림`));
  });
  // 인쇄 모양(글꼴·테두리)은 진짜 그대로 두고 종이를 기울이고 그늘을 드리워요. 다른 답으로 읽는 일은 없어야 해요
  await ok('비스듬히 찍거나 그늘이 가로질러도 다른 답으로 읽지 않음 (컬러·흑백 10가지)', async () => {
    const POSE = { '앞으로 기울임': ['rotateX(22deg)'], '옆으로 기울임': ['rotateY(20deg) rotateZ(-6deg)'], '비뚤게': ['rotateZ(14deg)'], '그림자 끝': ['rotateX(10deg) rotateZ(5deg)', 'linear-gradient(115deg,rgba(0,0,0,.5) 46%,transparent 50%)'], '거꾸로': ['rotateZ(180deg) rotateX(12deg)', 'linear-gradient(10deg,rgba(60,30,0,.35),transparent)'] };
    for (const gray of [false, true]) for (const [name, [turn, shade]] of Object.entries(POSE)) {
      await p.evaluate(({ turn, shade }) => {
        const b = document.querySelector('#box'); b.style.padding = '150px'; b.style.perspective = '1700px'; b.firstElementChild.style.transform = turn; b.querySelector('.shade')?.remove();
        const d = document.createElement('div'); d.className = 'shade'; d.style.cssText = `position:absolute;inset:0;background:${shade || 'none'}`; b.append(d);
      }, { turn, shade });
      const r = await read(await shot(gray, 0), { noise: 5, blur: .5 }), odd = new Set(r.flags.map(f => f.q)), tag = JSON.stringify({ name, gray, f: r.flags });
      assert.deepEqual(r.answers.filter((_, i) => !odd.has(i + 1)), want.filter((_, i) => !odd.has(i + 1)), tag); assert.ok(odd.size <= 4, tag);
    }
  });
  await p.context().close();
}

// 예시 반의 사진 채점: 실제 readSheet로 읽고, 사진을 보며 고쳐요
async function review() {
  const p = await open(); await p.click('[data-demotab=scan]'); await p.waitForSelector('#acscansave');
  const notes = () => p.$$eval('.acscan>small', s => s.map(x => x.textContent));
  await ok('가상 답안지 3장: 정상, 흐림과 빈칸, 두 칸 마킹', async () => {
    assert.deepEqual(await notes(), ['확인할 내용 없음', '8번 흐림 · 15번 빈칸', '12번 두 개 이상']);
    assert.match(await p.textContent('#acscanl p'), /확인이 필요한 답안지가 2장/);
  });
  await ok('답안지 보기: 편 사진, 읽은 답 표시, 의심 줄 확대, 문항 번호 칸', async () => {
    await p.locator('.acpeek').nth(1).click();
    assert.equal(await p.locator('.accheck').count(), 2); assert.equal(await p.locator('.accells input').count(), 20); assert.ok(await p.locator('.acshot rect.got').count() >= 18);
    assert.match(await p.getAttribute('.acshot image', 'href'), /^blob:/);
    assert.deepEqual(await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll('.acscan input')].filter(i => i.scrollWidth > i.clientWidth).length,
      [...document.querySelectorAll('.acview button, .acview input, .acscan button')].filter(e => e.getBoundingClientRect().height < 43.5).length]), [0, 0, 0]);
  });
  await ok('사진을 보고 고치면 답과 확인 목록이 함께 바뀌고, 다 확인해야 목록에서 빠짐', async () => {
    await p.click('[data-set="8"][data-v="3"]'); assert.equal((await p.inputValue('.acscan[data-k="1"] input'))[7], '3'); assert.equal((await notes())[1], '15번 빈칸');
    await p.click('[data-set="15"][data-v="0"]'); assert.equal((await notes())[1], '확인함');
    await p.fill('[data-cell="1"]', '5'); assert.equal((await p.inputValue('.acscan[data-k="1"] input'))[0], '5');
  });
  await ok('답 개수가 모자라면 사진 화면에서 고칠 수 없고, 저장 전에 계속 걸림', async () => {
    const inp = '.acscan[data-k="1"] input', was = await p.inputValue(inp), short = was.slice(0, 4) + was.slice(5);
    await p.fill(inp, short);
    assert.match((await notes())[1], /답이 19개입니다\(20문항\)/); assert.match(await p.textContent('.acshift'), /19개/);
    assert.equal(await p.locator('.acview [data-set]:enabled, .acview [data-cell]:enabled').count(), 0);
    await p.evaluate(() => { const i = document.querySelector('[data-cell="1"]'); i.value = '2'; i.dispatchEvent(new Event('input')); });
    assert.equal(await p.inputValue(inp), short, '뒤를 채워 20개로 만들지 않음');
    await p.fill(inp, was); assert.equal(await p.locator('.acshift').isHidden(), true); assert.equal(await p.locator('[data-cell="1"]').isEnabled(), true);
  });
  await ok('예시에서는 저장하지 않고, 화면을 떠나면 사진 주소를 버림', async () => {
    await p.click('#acscansave'); assert.match(await p.locator('.toast').last().textContent(), /저장되지 않습니다/);
    await p.evaluate(() => { window.__gone = 0; const f = URL.revokeObjectURL; URL.revokeObjectURL = u => { window.__gone++; f(u); }; });
    await p.click('[data-demotab=book]'); await p.waitForFunction(() => window.__gone === 3);
  });
  await p.context().close();
}

// 학부모 전달과 시험 만들기
async function send() {
  const p = await open();
  await p.evaluate(async () => {
    const P = await import('/js/views/academy-parent.js'), { demoClass } = await import('/js/domain/academy-demo.js'), d = demoClass();
    d.roster.forEach(s => { s.parent_contact = '010-1234-5678 (엄마)'; }); window.__d = d;
    P.parentOne({ org: d.org, cls: d.cls, teacher: '김선생님' }, d.roster[5] /* 상담 순서 맨 앞 */, d.data, () => {}, d.roster);
  });
  await ok('공유, 문자 앱 열기, 다음 학생, 열었다는 표시', async () => {
    const href = await p.getAttribute('#acsmsgo', 'href');
    assert.ok(href.startsWith('sms:01012345678?&body='), href); assert.match(decodeURIComponent(href), /학습 리포트[\s\S]*김 선생님$/);
    assert.equal(await p.textContent('#acsentnow'), '');
    await p.evaluate(() => document.querySelector('#acsmsgo').addEventListener('click', e => e.preventDefault())); await p.click('#acsmsgo');
    assert.equal(await p.textContent('#acsentnow'), '문자 앱을 열었음');
    const first = await p.textContent('#app h1'); await p.click('#acnext'); assert.notEqual(await p.textContent('#app h1'), first);
    await p.click('#acshare'); await p.waitForFunction(() => document.querySelector('#acsentnow').textContent === '공유 창을 열었음');
    assert.equal(await p.evaluate(() => window.__shared.length), 1);
    const list = await p.evaluate(async () => (await import('/js/views/academy-parent.js')).parentListHtml(window.__d.roster, window.__d.data));
    assert.match(list, /문자 앱을 열었음/); assert.doesNotMatch(list, /발송 완료|보냈음/);
  });
  await ok('연락처에 번호가 두 개면 첫 번호만', async () => {
    for (const [raw, want] of [['010-1234-5678 (02-123-4567)', '01012345678'], ['010 1234 5678 010 9999 8888', '01012345678'], ['(02) 123-4567, 010-9999-8888', '021234567'], ['+82 10-1234-5678', '01012345678'], ['1012345678', '01012345678']]) {
      await p.evaluate(async raw => { const P = await import('/js/views/academy-parent.js'), d = window.__d; P.parentOne({ org: d.org, cls: d.cls }, { ...d.roster[0], parent_contact: raw }, d.data, () => {}, d.roster); }, raw);
      assert.equal((await p.getAttribute('#acsmsgo', 'href')).split('?')[0], 'sms:' + want, raw);
    }
  });
  await ok('연락처가 없으면 문자 단추도 없음', async () => {
    await p.evaluate(async () => { const P = await import('/js/views/academy-parent.js'), d = window.__d; P.parentOne({ org: d.org, cls: d.cls }, { ...d.roster[0], parent_contact: '' }, d.data, () => {}, d.roster); });
    assert.equal(await p.locator('#acsmsgo').count(), 0);
  });
  await ok('시험 만들기에 단답형 정답을 넣으면 저장하지 않고 알림', async () => {
    await p.evaluate(async () => { (await import('/js/views/academy-exam.js')).examEdit({ org: window.__d.org, cls: window.__d.cls, back: () => {} }); });
    await p.fill('#acx [name=t]', '단원평가'); await p.fill('#acx [name=n]', '30'); await p.fill('#acx [name=a]', '135242135413524213541 12 24 162');
    assert.match(await p.textContent('#acxw'), /단답형/); await p.click('#acx button.pri');
    assert.match(await p.locator('.toast').last().textContent(), /단답형/); assert.equal(await p.locator('#acx').count(), 1); assert.equal(await p.locator('.dlg').count(), 0);
  });
  await p.context().close();
}

try {
  await Promise.all([noise(), review(), send()]);
  assert.deepEqual(errs, []); console.log(`ACREVIEW OK (${pass})`);
} finally { await browser.close(); srv.close(); }
