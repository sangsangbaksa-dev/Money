// node scripts/test-exam-timing.mjs
// 실제 화면에서 브라우저 시계와 스피커만 대체합니다. 8시간 분량의 시험을 소리 없이 검증합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/js/', import.meta.url));
const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  page.on('pageerror', e => errors.push(e.message));
  // 실제 계정, 파일 업로드, 외부 CDN과 분리합니다.
  await page.route('**/*', r => {
    const url = new URL(r.request().url());
    if (url.origin !== 'http://localhost') return r.abort();
    if (url.pathname === '/') return r.fulfill({ contentType: 'text/html', body: '<main id="app"></main><nav id="tabs"></nav>' });
    if (url.pathname === '/config.js') return r.fulfill({ contentType: 'application/javascript', body: 'export const CONFIG = {};' });
    const file = path.resolve(root, '.' + url.pathname);
    if (!file.startsWith(root) || !file.endsWith('.js')) return r.abort();
    const js = body => r.fulfill({ contentType: 'application/javascript', body });
    if (!url.search && url.pathname === '/lib/exam-audio.js') return js([
      "export * from './exam-audio.js?original';",
      "export function silence() { audio.active = ''; }",
      "export function warmAnnouncement(k, e, voice) { audio.warm.push([k, e.id, voice].join('.')); }",
      "export async function announce(k, entry, opts) { audio.active = k + '.' + entry.id; audio.cues.push(audio.active); audio.last = opts; }",
    ].join('\n'));
    if (!url.search && url.pathname === '/lib/noise.js') return js([
      "export * from './noise.js?original';",
      "export function ac() { audio.wakes++; return {state: 'running'}; }",
      'export function startNoise() { audio.ambient = true; }',
      'export function stopNoise() { audio.ambient = false; }',
      'export function warmPages() {} export function setMaster() {}',
      'export function bell() { audio.bells++; audio.tone = true; }',
      'export function stopBell() { audio.tone = false; }',
      'export async function previewSound() { audio.events++; }',
    ].join('\n'));
    return r.fulfill({ path: file, contentType: 'application/javascript' });
  });
  await page.goto('http://localhost/');
  const failures = await page.evaluate(async () => {
    let now = Date.now(), seq = 0;
    const timers = new Map(), failed = [];
    Date.now = () => now;
    window.setInterval = fn => { timers.set(++seq, fn); return seq; };
    window.clearInterval = id => timers.delete(id);
    window.audio = {};
    const { exam, startRun } = await import('/exam/session.js');
    const { restoreRun } = await import('/exam/resume.js');
    const { go, registerViews } = await import('/core/router.js');
    const { S } = await import('/core/state.js');
    const $ = sel => document.querySelector(sel);
    const reset = () => { $('#app').innerHTML = ''; };
    registerViews({ exam, home: reset, score: reset });
    const check = (ok, msg) => { if (!ok) failed.push(msg); };
    const current = () => S.run.queue[S.run.i];
    const pulse = () => timers.get(S.tick)?.();
    const advance = sec => { now += sec * 1000; pulse(); };
    const at = (h, m, s = 0) => new Date(2027, 10, 18, h, m, s).getTime();
    const to = (h, m, s) => { now = at(h, m, s); pulse(); };
    const play = (subject, cfg = {}, mode = 'suneung') => {
      now = at(8, 0);
      window.audio = { cues: [], warm: [], ambient: false, bells: 0, events: 0, wakes: 0 };
      startRun(mode, { subject, sys: 'y28', omr: 'paper', noise: 'normal', scope: 'one', prep: '0', voice: 'on', ...cfg });
    };
    const restore = () => {
      go('home');
      S.run = restoreRun(JSON.parse(localStorage.getItem('md.examRun')));
      go('exam');
    };
    const event = state => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const cues = expected => check(audio.cues.join(',') === expected, [expected, audio.cues.join(',')].join(' / 실제 '));
    play('kor');
    check(audio.last.paper > 0, '본령에서 첫 장 넘김 누락');
    advance(1);
    restore();
    advance(.5);
    cues('kor.start');
    $('#mute').click();
    check(!audio.active && !audio.ambient, '음소거 후 방송·배경음 남음');
    restore();
    check($('#mute').getAttribute('aria-pressed') === 'true' && !audio.ambient, '음소거 복원 실패');
    advance(4200);
    $('#mute').click();
    check(audio.ambient && !audio.active, '음소거 해제 시 지난 방송 재생');
    cues('kor.start');
    // 실제 70분 장시간 검증에서 정각 안내가 울리는 구간의 마지막 저장이 2초 제한으로 늦었습니다.
    // 바로 새로고침해도 방금 재생한 안내 상태가 저장되어 있어야 합니다.
    play('kor');
    advance(4199.5);
    advance(.6);
    cues('kor.start,kor.w10');
    check(JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].said.w10===1, '10분 전 방송 직후 상태가 저장 제한에 걸림');
    restore(); advance(.1); cues('kor.start,kor.w10');
    play('kor', { prep: 'pre' });
    advance(600);
    advance(300);
    advance(4200);
    check($('#banner').textContent.includes('시험 종료 10분 전') && !$('#banner').textContent.includes('마킹을 시작'), '종이 시험 종료 안내가 임의의 마킹 지시를 추가함');
    advance(300);
    advance(300);
    cues('kor.pre,kor.ready,kor.start,kor.w10,kor.w5,kor.end');
    check(audio.active === 'kor.end' && document.body.dataset.view === 'score', '채점 화면에서 종료 방송 끊김');
    check(!timers.has(S.tick) && !audio.ambient, '종료 후 시험 시계·배경음 남음');
    play('kor', { prep: 'pre' });
    advance(1);
    $('#nowstart').click();
    check(audio.active === 'kor.start', '지금 시작 후 예비령이 즉시 바뀌지 않음');
    advance(.25);
    restore();
    cues('kor.pre,kor.start');
    check(!document.body.classList.contains('locked'), '지금 시작 후 다시 잠김');
    play('eng', { prep: '300' });
    advance(120);
    advance(180);
    current().evAt = [20];
    advance(20);
    check(!audio.ambient && !audio.active && !audio.bells && !audio.events, '영어 듣기와 소리가 겹침');
    check(!$('#lchip').hidden, '듣기 구간 표시 누락');
    advance(1479);
    check(!audio.ambient, '25분 전 배경음 재개');
    advance(1);
    check(audio.ambient && $('#lchip').hidden, '25분 후 배경음 미복원');
    check(JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].said.lisEnd===1, '영어 듣기 종료 상태가 저장 제한에 걸림');
    restore(); advance(.1);
    check(!$('#banner').textContent.includes('듣기 평가가 끝났습니다') || $('#banner').hidden, '듣기 종료 안내를 새로고침 시 반복');
    cues('eng.ready,eng.lis');
    play('eng');
    check(!audio.active && !audio.ambient, '영어 바로 시작에서 안내 겹침');
    cues('');
    play('math', { omr: 'transfer' });
    current().evAt = [900, 1690, 3600];
    event('hidden');
    now += (100 * 60 - 120) * 1000;
    event('visible');
    check($('#remain').textContent === '02:00', '절전 복귀 시 시계 갱신 지연');
    advance(.25); advance(.25); advance(.25);
    cues('math.start');
    check(!$('#omr').hidden, '절전 복귀 후 OMR 미개방');
    check(!audio.events && current().events === 0, '지나간 돌발 상황 연달아 재생');
    check(current().away.sec === 5880, '이탈 시간 누락');
    play('kor', { scope: 'day', prep: 'in' });
    check($('#remain').textContent === '30:00', '국어 입실 안내 시각');
    advance(900); advance(600); advance(300); advance(4800);
    advance(900);
    check($('#remain').textContent === '15:00', '수학 입실 안내 시각');
    advance(300); advance(300); advance(300);
    cues('kor.in,kor.pre,kor.ready,kor.start,kor.end,math.in,math.pre,math.ready,math.start');
    play('kor', { scope: 'day', real: '1' });
    to(8, 25); to(8, 35); to(8, 40); to(10, 0);
    check(audio.active === 'kor.end' && !audio.ambient, '쉬는 시간에 종료 방송 끊김');
    to(10, 20); to(10, 25); to(10, 30); to(12, 10);
    to(13, 0); to(13, 5); to(13, 7); to(13, 10);
    check(!audio.active && !audio.ambient, '실제 시간표에서 영어 지시가 듣기와 겹침');
    to(14, 20); to(14, 40); to(14, 45); to(14, 50); to(15, 20);
    to(15, 25); to(15, 30); to(15, 35); to(16, 15);
    check(audio.active === 'tam1.end' && $('#br').textContent === '15:00', '통합사회 종료 방송 또는 준비 대기 시간 오류');
    to(16, 20);
    check($('#remain').textContent === '10:00', '본령까지 남은 시간 표시가 이어지지 않음');
    to(16, 25); to(16, 30);
    check(current().t0 === at(16, 30) && $('#remain').textContent === '40:00', '통합과학 본령 및 시험 시간 오류');
    to(17, 10);
    check(S.run.done.length === 6 && audio.active === 'tam2.end', '4교시 종료 오류');
    cues('kor.pre,kor.ready,kor.start,kor.end,math.pre,math.ready,math.start,math.end,eng.pre,eng.ready,eng.lis,eng.end,hist.pre,hist.ready,hist.start,hist.end,tam1.pre,tam1.ready,tam1.start,tam1.end,tam2.pre,tam2.ready,tam2.start,tam2.end');

    // 쉬는 시간이나 시험 중에 기기가 멈춰도 다음 교시를 미루지 않습니다.
    play('kor', { scope: 'day' });
    advance(80 * 60);
    advance(35 * 60);
    check(current().key === 'math' && $('#remain')?.textContent === '95:00', '쉬는 시간 절전으로 수학 본령이 밀림');
    cues('kor.start,kor.end');
    play('kor', { scope: 'day', prep: 'pre' });
    advance(15 * 60);
    advance((80 + 30 + 7) * 60);
    check(current().key === 'math' && $('#remain')?.textContent === '93:00', '절전 동안 지난 교시를 따라잡지 못함');
    cues('kor.pre,kor.start');
    play('kor', { scope: 'day' });
    advance(80 * 60); $('#skip').click();
    check(current().key === 'math' && $('#remain').textContent === '100:00', '수동으로 쉬는 시간을 건너뛰지 못함');
    cues('kor.start,kor.end,math.start');
    check(timers.size === 1, '교시 전환 후 중복 시계');
    play('kor', { scope: 'day', real: '1' });
    to(8, 10); to(8, 25); $('#nowstart').click(); to(9, 45);
    check($('#br')?.textContent === '45:00', '실제 시간표에서 현재 과목만 앞당기지 못함');
    to(10, 20); to(10, 30);
    check(current().t0 === at(10, 30), '지금 시작 후 다음 교시 정시 시작 실패');
    cues('kor.in,kor.pre,kor.start,kor.end,math.pre,math.start');
    play('kor', { scope: 'day', prep: 'pre' });
    advance(120); restore(); advance(780);
    advance(80 * 60); advance(1199);
    $('#stop').click();
    check(!!$('.dlg'), '쉬는 시간 종료 확인창 누락');
    advance(1);
    check(!$('.dlg') && $('#remain').textContent === '10:00', '지난 확인창이 다음 교시를 가림');
    advance(600);
    cues('kor.pre,kor.start,kor.end,math.pre,math.start');
    play('kor', { scope: 'day' });
    advance(80 * 60); restore();
    now += 31 * 60 * 1000;
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    check(current().key === 'math' && $('#remain')?.textContent === '99:00', '브라우저 캐시 복귀 시 시험 시간 밀림');
    cues('kor.start,kor.end');
    play('eng', { prep: 'pre' });
    advance(420); event('hidden'); now += 205000; event('visible');
    check(!audio.active && !audio.ambient, '듣기 중 복귀하면 이전 안내가 다시 들림');
    $('#mute').click(); $('#mute').click();
    check(!audio.ambient, '음소거 해제 시 듣기 중 배경음이 켜짐');
    advance(1475);
    check(audio.ambient, '음소거 해제 후 25분에 배경음이 켜지지 않음');
    cues('eng.pre,eng.lis');
    play('kor', { voice: 'off', noise: 'off' });
    check($('#mute').disabled && !audio.wakes && !audio.ambient, '소리 끈 시험에서 오디오 사용');
    play('tam1', { voice: 'off', noise: 'off', omr: 'digital', clock: 'analog' });
    advance(1800);
    check($('.et-sub small.time-cue')?.textContent === '종료 10분 전', '무음 시험 10분 전 고정 안내 누락');
    advance(300);
    check($('.et-sub small.time-cue')?.textContent === '종료 5분 전', '무음 시험 5분 전 고정 안내 누락');
    cues('');
    play('kor', { voice: 'off' });
    check(audio.last.voice === 'off' && audio.last.paper > 0, '방송만 끄면 첫 장 넘김 누락');
    advance(4200); advance(300); advance(300);
    cues('kor.start');
    play('kor', { omr: 'digital' });
    current().cps = [{ min: 3, q: 7 }, { min: 4, q: 9 }];
    advance(180);
    check(audio.tone, '구간 알림 미재생');
    $('#mute').click();
    check(!audio.tone, '음소거 뒤 구간 알림 남음');
    $('#mute').click(); advance(60); go('home');
    check(!audio.tone && !audio.ambient, '시험을 나와도 알림이 남음');
    play('math', { omr: 'transfer' });
    $('#nm').focus();
    advance(5400);
    check(document.activeElement?.id==='nm','자동 옮겨 적기 시작이 수험생 기재 포커스를 잃게 함');
    check($('#skipsub')?.nextElementSibling?.id==='omr','제출 건너뛰기 버튼이 전체 답안지 뒤로 이동함'); advance(300); advance(700);
    check(S.run.done[0].transfer === 600, 'OMR 옮겨 적기 시간이 종료 시각을 초과');
    cues('math.start,math.w10,math.w5');

    // 2027 선택과목 체제와 짧은 내신 시험도 기존 설정으로 연습할 수 있어야 합니다.
    play('kor', { scope: 'day', sys: 'y27', real: '1', tam: ['생활과 윤리', '사회·문화'] });
    to(16, 5); to(16, 6); to(16, 7);
    check(current().key === 'tam2' && $('#remain')?.textContent === '30:00', '2027 탐구 2분 교체 오류');
    cues('tam1.end,tam2.ready,tam2.start');
    play('custom', { nmin: 10, nsub: '수학', nq: 20, omr: 'transfer' }, 'naesin');
    check($('#omrlock').textContent.includes('2분 30초'), '짧은 내신에서 OMR 자동 열림 시각 설명 불일치');
    advance(300); advance(150);
    check($('#banner').textContent.includes('2분 30초'), '10분 시험의 마지막 4분의 1 구간을 반올림함');
    advance(150);
    cues('naesin.start,naesin.w5,naesin.transfer,naesin.end');

    // 4교시 연속과 제2외국어·한문 포함 연습은 각자의 시작 시각과 교시를 유지합니다.
    const subjects = () => S.run.queue.filter(x => !x.brk).map(x => x.key).join(',');
    play('kor', { scope: 'fourth', real: '1', clock: 'analog' });
    check(subjects() === 'hist,tam1,tam2' && current().t0 === at(14, 50), '4교시 연속 시작 오류');
    to(14, 40); to(14, 45); to(14, 50); restore();
    to(15, 20); restore();
    check($('#br')?.textContent === '15:00' && S.run.done.length === 1, '한국사 종료 후 교체 구간 복원 실패');
    to(15, 25); to(15, 30); to(15, 35); to(16, 15); to(16, 20); restore();
    to(16, 25); to(16, 30); to(17, 10);
    check(document.body.dataset.view === 'score' && S.run.done.length === 3, '4교시 연속 제출 오류');
    cues('hist.pre,hist.ready,hist.start,hist.end,tam1.pre,tam1.ready,tam1.start,tam1.end,tam2.pre,tam2.ready,tam2.start,tam2.end');
    play('kor', { scope: 'fourth', clock: 'analog' });
    check($('#now').textContent === '종료 15:20', '한국사 모의 시계 오류');
    advance(1800); advance(900); restore();
    check($('#now').textContent === '종료 16:15', '통합사회 모의 시계 복원 오류');
    advance(2400); advance(900); advance(2400);
    cues('hist.start,hist.end,tam1.start,tam1.end,tam2.start,tam2.end');
    // 사용자가 지정한 시작 시각으로 교시를 옮기고 자정을 건너도 실제 간격을 유지합니다.
    play('kor', { scope: 'fourth', real: 'custom', customStart: '23:30', clock: 'analog' });
    check(S.run.real && S.run.queue.filter(x => !x.brk).map(x => x.at).join(',') === [at(23,30), at(24,15), at(25,10)].join(','), '지정 시간표 자정 경과 오류');
    to(23,30); to(24,0); restore();
    check($('#br')?.textContent === '15:00' && S.run.done.length === 1, '지정 시간표 한국사 뒤 교체 복원 오류');
    to(24,15); restore(); check(current().key === 'tam1' && current().t0 === at(24,15), '지정 시간표 통합사회 시작 오류');
    to(24,55); to(25,10); to(25,50);
    check(document.body.dataset.view === 'score' && S.run.done.length === 3, '지정 시간표 종료 오류');
    play('kor', { scope: 'fourth', real: 'custom', customStart: '07:00' });
    check(!S.run.real && current().t0 === at(8,0), '지난 연습 시각은 직접 시작으로 전환');
    play('kor', { scope: 'day5', real: '1', clock: 'analog' });
    check(subjects() === 'kor,math,eng,hist,tam1,tam2,lang2', '5교시 포함 순서 오류');
    to(17, 10); restore();
    check($('#br')?.textContent === '25:00' && S.run.done.length === 6, '5교시 전 25분 휴식 누락');
    to(17, 25); to(17, 30); to(17, 35); restore();
    check(current().t0 === at(17, 35) && current().spec.q === 20 && $('#remain').textContent === '30:00', '5교시 본령 복원 오류');
    to(17, 55); to(18, 0); to(18, 5);
    check(S.run.done.length === 7 && document.body.dataset.view === 'score', '5교시 종료 오류');
    cues('tam2.end,lang2.pre,lang2.ready,lang2.start,lang2.w10,lang2.w5,lang2.end');
    play('kor', { scope: 'day5', clock: 'analog' });
    advance((8 * 60 + 55) * 60); restore();
    check(current().key === 'lang2' && $('#now').textContent === '종료 18:05', '5교시 모의 시계 오류');
    cues('kor.start,lang2.start');
    play('kor', { prep: '60' });
    advance(39);
    check(!audio.warm.length, '20초보다 이른 준비');
    advance(1); pulse(); advance(1);
    check(audio.warm.join(',') === 'kor.start.on', '본령 파일을 20초 전 한 번만 준비해야 함');
    advance(19); $('#mute').click(); advance(4180);
    check(audio.warm.length === 1, '음소거 중 사전 로드');
    $('#mute').click(); advance(2); advance(18); advance(300); advance(280);
    check(audio.warm.join(',') === 'kor.start.on,kor.w10.on,kor.end.on', '이미 지난 방송을 로드하거나 다음 방송을 놓침');
    play('kor', { prep: '60', voice: 'off' }); advance(40);
    check(!audio.warm.length, '화면 안내만 설정 중 사전 로드');
    play('eng', { prep: '60' }); advance(40); advance(20); advance(30);
    check(!audio.warm.length, '영어 듣기 시작 시 사전 로드');
    play('kor', { prep: '60' });
    event('hidden'); now += 30000; event('visible');
    check(current().away.n === 0, '본령 전 이탈을 시험 시간에 포함함');
    event('hidden'); now += 41000; event('visible');
    check(current().away.n === 1 && current().away.sec === 11, '본령을 가로지른 이탈 시간 오류');
    play('kor', { scope: 'day' });
    advance(79 * 60); event('hidden'); now += 33 * 60000; event('visible');
    check(S.run.done[0].away.sec === 60 && current().away.sec === 120, '교시 전환 중 휴식·이탈 시간 분리 오류');
    return failed;
  });
  assert.deepEqual([...errors, ...failures], []);
  console.log('EXAM TIMING OK');
} finally {
  await browser.close();
}
