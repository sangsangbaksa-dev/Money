// node scripts/test-exam-input.mjs
// 새 브라우저에 시험 화면만 열어 본령 전 마킹과 5교시 정답 저장을 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/js/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => {
    const { origin, pathname } = new URL(r.request().url());
    if (origin !== 'http://localhost') return r.abort();
    if (pathname === '/') return r.fulfill({ contentType: 'text/html', body: '<main id="app"></main><nav id="tabs"></nav>' });
    const contentType = 'application/javascript';
    if (pathname === '/config.js') return r.fulfill({ contentType, body: 'export const CONFIG = {};' });
    const file = path.resolve(root, '.' + pathname);
    if (!file.startsWith(root) || !file.endsWith('.js')) return r.abort();
    return r.fulfill({ contentType, path: file });
  });
  await page.goto('http://localhost/');
  await page.evaluate(async () => {
    const { exam, startRun } = await import('/exam/session.js');
    const { restoreRun } = await import('/exam/resume.js');
    const { finishSession } = await import('/exam/guard.js');
    const { score } = await import('/exam/score.js');
    const { go, registerViews } = await import('/core/router.js');
    const { S } = await import('/core/state.js');
    const { store } = await import('/core/store.js');
    const { SYSTEMS } = await import('/domain/data.js');
    const $ = sel => document.querySelector(sel);
    const check = (ok, why) => { if (!ok) throw new Error(why); };
    const at = (h, m) => new Date(2027, 10, 18, h, m).getTime();
    Date.now = () => at(14, 40);
    registerViews({ exam, score, home: () => { $('#app').innerHTML = ''; } });
    const play = (subject, cfg = {}) => startRun(subject === 'naesin' ? 'naesin' : 'suneung', {
      sys: 'y28', scope: 'one', subject, prep: '300', omr: 'digital', voice: 'off', noise: 'off', ...cfg,
    });
    const current = () => S.run.queue[S.run.i];
    const locked = () => document.body.classList.contains('locked');
    const bubble = (q, v) => $('#omr .b[data-q="' + q + '"][data-v="' + v + '"]');
    const press = (node, key, options = {}) => node.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }));
    const restore = () => {
      const snapshot = store.get('examRun');
      go('home'); S.run = restoreRun(snapshot); go('exam');
    };

    play('hist', { scope: 'fourth', real: '1' });
    press(bubble('id0', 0), '7');
    press(bubble('id0', 7), '7', { repeat: true });
    check(bubble('id0',7).tabIndex===0 && bubble('id0',0).tabIndex===-1,'수험번호 숫자 선택 후 Tab 정거장이 갱신되지 않음');
    press(bubble('id0',7),'Backspace');check(current().marks.id0.length===0,'수험번호 자리 지우기 실패');
    press(bubble('id0',7),'7');
    for (const flag of ['ctrlKey', 'metaKey', 'altKey']) {
      check(press(bubble('id0', 7), '1', { [flag]: true }), flag + ' 수험번호 단축키 가로챔');
      check(press(bubble(1, 1), '1', { [flag]: true }), flag + ' 문항 단축키 가로챔');
    }
    check(current().marks.id0[0] === 7 && !current().marks[1]?.length && locked(), '조합키·반복 입력으로 수험번호 또는 답안 변경');
    bubble('id0',8).click();bubble('id0',7).click();check(current().edits===0,'수험번호 정정을 문항 답 수정 횟수에 포함함');
    bubble('form', 2).closest('.chip').click();
    press(bubble('form', 2).closest('.chip'), '1');
    const name = $('.ngrid i');
    press(name, 'ArrowDown'); press(name, '1');
    $('#nm').value = '연습'; $('#nm').dispatchEvent(new Event('input'));
    check(locked() && current().t0 === at(14, 50) && !current().tm && S.cur === 1, '수험번호·성명·문형 입력 중 한국사 본령 변경');
    bubble(1, 3).click();
    check(!locked() && current().t0 === at(14, 40), '첫 문항을 선택해도 대기 상태가 유지됨');
    restore();
    check(current().marks.id0[0] === 7 && current().marks.form[0] === 2 && $('#nm').value === '연습', '기본 정보 복원 실패');
    check(bubble(1, 3).classList.contains('on') && current().tm[1] === 0, '첫 답 또는 풀이 시각 복원 실패');
    check(S.run.queue.find(s => s.key === 'tam1').at === at(15, 35), '한국사를 일찍 시작한 뒤 통합사회 정시 시작 변경');

    play('math', { sys: 'y27', mathC: 1 });
    bubble('choice', 2).click();
    check(locked() && current().marks.choice[0] === 2, '선택과목 마킹 중 본령 변경');
    const q = current().spec.short[0] + '_2';
    press(bubble(q, 0), '8', { ctrlKey: true });
    check(locked() && !current().marks[q]?.length, '단답형에서 조합키가 답안으로 처리됨');
    press(bubble(q, 0), '8');
    press(bubble(q, 8), '8', { repeat: true });
    check(!locked() && current().marks[q][0] === 8, '단답형 숫자 마킹으로 시작 실패');

    play('math', { mathLayout:'sample28' });
    bubble(21,1).focus(); press(bubble(21,1),'3');
    check(S.cur===22 && $('#omr .sq.cur #o22') && document.activeElement.classList.contains('sq'), '객관식 끝에서 첫 단답형으로 이동하지 않음');
    press(document.activeElement,'Enter');
    check(document.activeElement.dataset.q==='22_0','단답형 Enter로 백의 자리 선택 실패');
    press(document.activeElement,'1'); press(document.activeElement,'ArrowRight');
    check(document.activeElement.dataset.q==='22_1','단답형 십의 자리 이동 실패');
    press(document.activeElement,'2'); press(document.activeElement,'ArrowRight');
    press(document.activeElement,'3'); check($('#o22').textContent==='123','키보드 단답형 123 입력 실패');
    press(document.activeElement,'Delete');
    check(current().marks['22_2'].length===0&&current().marks['22_0'][0]===1&&current().marks['22_1'][0]===2,'단답형 일의 자리만 지우기 실패');
    press(document.activeElement,'3');check($('#o22').textContent==='123','지운 자리에 다시 마킹 실패');
    press(document.activeElement,'c'); check(!current().flag?.[22] && !document.querySelector('#omr .fl'),'실전 답안지에 별표가 생성됨');
    press(document.activeElement,'n'); check(S.cur===23 && $('#omr .sq.cur #o23'),'다음 빈 단답형 이동 실패');
    press(document.activeElement,'ArrowDown'); check(S.cur===24 && $('#omr .sq.cur #o24'),'단답형끼리 아래 화살표 이동 실패');
    press(document.activeElement,'ArrowUp'); press(document.activeElement,'ArrowUp');
    check(S.cur===22,'단답형끼리 위 화살표 이동 실패');
    press(document.activeElement,'Backspace'); check($('#o22').textContent==='-','단답형 전체 마킹 지우기 실패');

    play('math', { mathLayout:'sample28', omr:'transfer', prep:'0' });
    const strip = (q,v) => $('#strip .sb[data-q="' + q + '"][data-v="' + v + '"]');
    strip(8,1).focus();check(S.cur===8,'시험지 직접 선택한 문항으로 이동 실패');
    press(strip(8,1),'4');check(current().strip[8]===4 && !current().strip[1] && S.cur===9,'시험지 단축키가 다른 문항을 마킹함');
    check(document.activeElement.dataset.q==='9','다음 시험지 문항으로 포커스 이동 실패');
    strip(21,1).focus();press(strip(21,1),'3');check(S.cur===22 && document.activeElement.matches('#strip .si[data-q="22"]'),'시험지 객관식에서 단답형 이동 실패');
    $('#tstart').click();strip(8,1).focus();press(strip(8,1),'5');check(!current().marks[8]?.length && !current().marks[1]?.length,'옮기기 중 시험지 포커스에서 OMR 답을 기록함');

    play('naesin', { nq: 20, nmin: 40, nsub: '수학' });
    for (const k of ['g', 'c0', 'c1', 'n0', 'n1']) bubble(k, 1).click();
    check(locked() && !current().tm, '내신 학년·반·번호 마킹 중 본령 변경');
    press(document.body, '4');
    check(!locked() && current().marks[1][0] === 4 && S.cur === 2, '일반 숫자 단축키로 첫 문항 마킹 실패');
    const next = bubble(2, 1);
    next.focus();
    press(next, '4', { repeat: true });
    check(!current().marks[2]?.length && S.cur === 2, '숫자를 길게 누르면 다음 문항까지 마킹됨');
    for (const key of ['?', 'Escape', 'click']) {
      press(next, '?');
      const close = $('.keysheet [data-a="1"]');
      check(close && document.activeElement === close, '단축키 창에 포커스가 없음');
      for (const shiftKey of [false, true]) {
        check(!press(close, 'Tab', { shiftKey }) && document.activeElement === close, '단축키 창의 Tab 이동 누락');
      }
      press(close, '?', { repeat: true });
      check(close.isConnected, '물음표를 길게 누르면 단축키 창이 닫힘');
      if (key === 'click') close.click(); else press(close, key);
      check(!$('.keysheet') && document.activeElement === next && S.cur === 2, key + ' 단축키 창 닫기·포커스 복원 실패');
    }
    press(next, '4');
    check(current().marks[2][0] === 4 && S.cur === 3, '같은 번호를 새로 눌러 답하기 실패');

    // 구 버전은 두 체제가 정답과 배점을 한 키에 보관했습니다.
    const grade = sys => { play('lang2', { sys, prep: '0' }); finishSession(); };
    const keys = () => [...document.querySelectorAll('#kt .b.on')].map(b => b.dataset.v).join('');
    // 지난번 정답은 다른 시험일 수 있어 저절로 채우지 않고, 버튼을 눌렀을 때만 불러옵니다.
    const loadOld = () => { check(!keys(), '지난번 정답이 저절로 채워짐'); $('#oldkey')?.click(); };
    const points = () => [...document.querySelectorAll('#kt .kp')].map(b => +b.value);
    for (const [sys, other] of [['y27', 'y28'], ['y28', 'y27']]) {
      const spec = SYSTEMS[sys].SUBJECTS.lang2;
      const key = {}, pts = {};
      for (let n = 1; n <= spec.q; n++) { key[n] = '3'; pts[n] = spec.defaultPts(n); }
      [pts[1], pts[12]] = [pts[12], pts[1]];
      store.set('key.lang2.', { key, pts });
      grade(sys); loadOld();
      check(keys() === '3'.repeat(spec.q) && points()[0] === pts[1], sys + ' 이전 정답·배점 누락');
      grade(other);
      check(!$('#oldkey') && !keys() && points().reduce((a, b) => a + b, 0) === 50, other + '에 다른 체제 정답·배점이 섞임');
    }
    for (const [sys, v] of [['y27', '1'], ['y28', '2']]) {
      grade(sys);
      $('#paste').value = v.repeat(points().length);
      $('#paste').dispatchEvent(new Event('change'));
      $('#grade-btn').click();
      check(store.get('key.lang2.' + sys)?.key[1] === v, sys + ' 정답 저장 실패');
    }
    grade('y27'); loadOld(); check(keys() === '1'.repeat(30), '2028 저장 후 2027 정답 변경');
    grade('y28'); loadOld(); check(keys() === '2'.repeat(20), '2028의 새 정답 대신 과거 정답 사용');
    check(store.get('key.lang2.').key[1] === '3', '과거 정답 덮어씀');
  });
  assert.deepEqual(errors, []);
  console.log('EXAM INPUT OK');
} finally {
  await browser.close();
}
