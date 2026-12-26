// node scripts/test-exam-flow.mjs
// 시험 흐름: 지난 교시 건너뛰기 · 종이 답안지 끝내기 확인 · 옮겨 적기 전 N 키
// 실제 화면에서 브라우저 시계와 소리만 대체합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/js/', import.meta.url));
const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 844 }, serviceWorkers: 'block' });
  page.on('pageerror', e => errors.push(e.message));
  // 실제 계정, 외부 CDN과 분리합니다.
  await page.route('**/*', r => {
    const url = new URL(r.request().url());
    if (url.origin !== 'http://localhost') return r.abort();
    if (url.pathname === '/') return r.fulfill({ contentType: 'text/html', body: '<main id="app"></main><nav id="tabs"></nav>' });
    if (url.pathname === '/config.js') return r.fulfill({ contentType: 'application/javascript', body: 'export const CONFIG = {};' });
    const file = path.resolve(root, '.' + url.pathname);
    if (!file.startsWith(root) || !file.endsWith('.js')) return r.abort();
    return r.fulfill({ path: file, contentType: 'application/javascript' });
  });
  await page.goto('http://localhost/');
  const failures = await page.evaluate(async () => {
    let now = new Date(2027, 10, 18, 8, 0).getTime(), seq = 0;
    const timers = new Map(), failed = [];
    Date.now = () => now;
    window.setInterval = fn => { timers.set(++seq, fn); return seq; };
    window.clearInterval = id => timers.delete(id);
    const { exam, startRun } = await import('/exam/session.js');
    const { restoreRun } = await import('/exam/resume.js');
    const { go, registerViews } = await import('/core/router.js');
    const { S } = await import('/core/state.js');
    const $ = sel => document.querySelector(sel);
    const reset = () => { document.querySelector('#app').innerHTML = ''; };
    registerViews({ exam, home: reset, score: reset, setup: reset });
    const check = (ok, msg) => { if (!ok) failed.push(msg); };
    const settle = () => new Promise(r => setTimeout(r, 30));
    const view = () => document.body.dataset.view;
    const current = () => S.run?.queue[S.run.i];
    const pulse = () => timers.get(S.tick)?.();
    const advance = sec => { now += sec * 1000; pulse(); };
    const toasts = () => [...document.querySelectorAll('.toast,#exam-notice:not([hidden])')].map(x => x.textContent).join(' | ');
    const done = () => (S.run?.done || []).map(x => x.key).join(',');
    const yes = async () => { $('.dlg [data-a="1"]')?.click(); await settle(); };
    const play = async (cfg = {}, mode = 'suneung') => {
      go('home'); await settle();
      now = new Date(2027, 10, 18, 8, 0).getTime();
      document.querySelectorAll('.toast,.dlg').forEach(x => x.remove());
      startRun(mode, { subject: 'kor', sys: 'y28', omr: 'paper', noise: 'off', voice: 'off', scope: 'day', prep: '0', ...cfg });
      await settle();
    };
    const leave = async () => { go('home'); await settle(); };
    const back = async () => { S.run = restoreRun(JSON.parse(localStorage.getItem('md.examRun'))); go('exam'); await settle(); };
    const submit = async () => {
      if ($('#hw')) { const fill=(el,v)=>{if(el){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));}}; fill($('#nm'),'가상수험생');fill($('#hw'),'가상 필적');for(let i=0;i<8;i++){const d='12345618'[i];fill($('#wid'+i),d);const b=$(`#omr .b[data-q="id${i}"][data-v="${d}"]`);if(b&&!b.classList.contains('on'))b.click();} $('#omr .b[data-q="form"][data-v="2"]')?.click(); }
      $('#submit').click(); await settle(); if ($('.dlg')) await yes(); };

    // 1. 국어만 내고 쉬는 시간에 나갔다가 5시간 뒤에 돌아옵니다.
    await play({ omr: 'digital' });
    await submit();
    check(!!$('#br'), '국어 제출 뒤 쉬는 시간이 아님');
    await leave(); now += 5 * 3600e3; await back(); advance(1); await settle();
    check(done() === 'kor', '보지 않은 교시가 채점 목록에 들어감: ' + done());
    check(/지난 \d개 교시는 건너뛰었습니다/.test(toasts()), '건너뛴 교시 안내 없음: ' + toasts());
    const seen = S.run.queue.slice(0, S.run.i).filter(x => !x.brk).map(x => x.key).join(',');
    check(seen === 'kor', '지나온 교시와 채점 목록이 어긋남: ' + seen);

    // 손상된 설정·문항 자료를 되살리려다 앱 전체가 멈추지 않도록 검사합니다.
    const saved = JSON.parse(localStorage.getItem('md.examRun'));
    const invalid = fn => { const x=structuredClone(saved);fn(x.run);return x; };
    const recovered=restoreRun(invalid(r=>{r.cfg.sys='constructor';}));
    check(recovered?.cfg.sys==='y28','손상된 수능 체제 기본값 복구 실패');
    check(!restoreRun(invalid(r=>{r.queue.find(q=>!q.brk).key='constructor';})),'잘못된 과목 복원');
    check(!restoreRun(invalid(r=>{r.cfg=null;})),'설정 없는 시험 복원');
    check(!restoreRun(invalid(r=>{r.queue.find(q=>!q.brk).spec.q=-1;})),'잘못된 문항 수 복원');
    check(!restoreRun(invalid(r=>{r.queue.find(q=>!q.brk).marks={1:'잘못된 마킹'};})),'손상된 답 데이터 복원');
    // 2. 시험 중에 기기가 잠들면, 보던 교시만 채점하고 아직 안 지난 교시부터 이어 갑니다.
    await play({ omr: 'digital' });
    now += 5 * 3600e3; pulse(); await settle();
    check(done() === 'kor', '절전 뒤 보지 않은 교시가 채점 목록에 들어감: ' + done());
    check(!!current() && !current().brk && current().key !== 'math', '절전 뒤 지난 교시에 머묾: ' + current()?.key);
    check(current()?.t0 == null || current().t0 + current().spec.min * 60000 > now, '이미 끝난 교시를 엶');
    // 새로고침해도 채점 목록이 그대로입니다.
    await leave(); await back();
    check(done() === 'kor', '되살린 뒤 채점 목록 오류: ' + done());

    // 3. 모든 교시가 지났으면 채점 화면으로 갑니다.
    await play({ omr: 'digital' });
    await submit(); await leave(); now += 10 * 3600e3;
    go('exam'); await settle(); advance(1); await settle();
    check(view() === 'score' && done() === 'kor', `모든 교시 종료 뒤 채점 화면이 아님: ${view()} ${done()}`);
    check(location.hash === '#score', '채점 화면 주소 오류: ' + location.hash);

    // 4. 채점할 교시가 하나도 없으면 안내와 함께 시험 설정으로 갑니다.
    await play({ scope: 'one', omr: 'digital' });
    await leave(); current().t0 = null; current().at = now - 5 * 3600e3; document.querySelectorAll('.toast').forEach(x => x.remove());
    go('exam'); await settle();
    check(view() === 'setup' && location.hash === '#setup' && !S.run, `빈 시험이 설정 화면으로 가지 않음: ${view()} ${location.hash}`);
    check(/시험 시간이 모두 지나/.test(toasts()), '시험이 끝났다는 안내 없음: ' + toasts());
    check(!timers.has(S.tick), '끝난 시험의 시계가 남음');

    // 종이 답안지는 휴대폰이 잠든 사이에도 풀었을 수 있어서, 지난 교시도 채점할 수 있게 남겨 둡니다.
    await play(); await submit(); await leave(); now += 5 * 3600e3; await back(); advance(1); await settle();
    check(done().startsWith('kor,math'), '종이로 본 교시를 채점할 수 없음: ' + done());

    // 5. 본 적 있는 교시는 마킹이 없어도 지금처럼 채점할 수 있습니다.
    await play({ scope: 'one' });
    await leave(); now += 5 * 3600e3; await back(); advance(1); await settle();
    check(view() === 'score' && done() === 'kor', '보던 교시가 채점 목록에서 빠짐');

    // 6. 본령 전 제출은 막고, 실제 응시 뒤 종이 답안지는 확인을 받고 끝냅니다.
    for (const prep of ['0', '300']) {
      await play({ scope: 'one', prep });
      if (+prep) {
        check($('#submit').disabled, '본령 전 제출 버튼이 활성화됨');
        $('#submit').click(); await settle();
        check(!$('.dlg') && view() === 'exam' && !S.run.done.length, '본령 전 제출 확인 또는 완료 발생');
        advance(+prep); await settle();
      }
      $('#submit').click(); await settle();
      check(!!$('.dlg') && view() === 'exam' && !S.run.done.length, `확인 없이 끝남 (준비 ${prep}초)`);
      $('.dlg [data-a="0"]')?.click(); await settle();
      check(view() === 'exam' && S.run?.done.length === 0, '취소했는데 끝남');
      $('#submit')?.click(); await settle(); await yes();
      check(view() === 'score' && S.run.done.length === 1, '확인 뒤 끝나지 않음');
    }
    // 묻는 동안 시간이 다 되면 창이 닫히고 한 번만 끝납니다. 시간 종료는 묻지 않습니다.
    await play({ scope: 'one' });
    $('#submit').click(); await settle();
    const ok = $('.dlg [data-a="1"]');
    advance(81 * 60); await settle(); ok?.click(); await settle();
    check(!$('.dlg') && view() === 'score' && S.run.done.length === 1, '자동 종료와 확인창이 겹침');
    await play();
    $('#submit').click(); await settle(); const old = $('.dlg [data-a="1"]');
    advance(80 * 60); await settle(); old?.click(); await settle();
    check(S.run.done.length === 1 && !!$('#br'), '다음 교시까지 두 번 끝남');

    // 7. 옮겨 적기 전에도 N 키가 시험지 답 띠의 다음 빈 문항으로 갑니다.
    const key = k => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    const cur = () => +$('#strip .sr.cur')?.dataset.r;
    await play({ scope: 'one', omr: 'transfer' });
    key('1'); key('2'); key('ArrowUp'); key('ArrowUp');
    check(cur() === 1, '문항 이동 준비 오류: ' + cur());
    key('n');
    check(cur() === 3, 'N 키가 빈 문항으로 가지 않음: ' + cur());
    key('4');
    check(current().strip[3] === 4, '옮긴 문항에 답이 안 들어감');

    // 8. 채점 화면에서 휴대폰 뒤로 가기를 누르면 채점 화면에 머물고, 한 번 더 누르면 시험 앞 화면으로 나갑니다.
    const goBack = async () => { history.back(); await new Promise(r => setTimeout(r, 200)); };
    await play({ scope: 'one' });
    advance(81 * 60); await settle();
    check(view() === 'score' && location.hash === '#score', '뒤로 가기 준비 오류: ' + view() + location.hash);
    await goBack();
    check(view() === 'score' && location.hash === '#score' && S.run?.done.length === 1, '뒤로 간 채점 화면 오류: ' + view() + location.hash);
    await goBack();
    check(view() === 'home', '채점 화면에서 뒤로 나갈 수 없음: ' + view() + location.hash);
    return failed;
  });
  assert.deepEqual([...errors, ...failures], []);
  console.log('EXAMFLOW OK');
} finally {
  await browser.close();
}
