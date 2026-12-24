// node scripts/test-exam-tape.mjs
// '답 고치기: 수정테이프 시간 넣기'를 켜면 칠한 답을 바꾸거나 지울 때 6초 동안 그 문항이 잠기는지 확인합니다.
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
    const { exam, startRun } = await import('/exam/session.js'); const { restoreRun } = await import('/exam/resume.js');
    const { checkSheet } = await import('/exam/omr.js');
    const { finishSession } = await import('/exam/guard.js');
    const { score } = await import('/exam/score.js');
    const { go, registerViews } = await import('/core/router.js');
    const { S } = await import('/core/state.js');
    const { store } = await import('/core/store.js');
    const { SYSTEMS } = await import('/domain/data.js');
    const $ = sel => document.querySelector(sel);
    const check = (ok, why) => { if (!ok) throw new Error(why); };
    const at = (h, m) => new Date(2027, 10, 18, h, m).getTime();
    let now = at(14, 40); Date.now = () => now;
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

    const wait = async ms => { now += ms; await new Promise(r => setTimeout(r, 350)); };
    const row = q => bubble(q, 1).closest('.r');
    play('kor', { prep: '0', fix: 'tape' });
    bubble(1, 2).click();
    check(current().marks[1].join() === '2' && !row(1).classList.contains('taping'), '빈 문항 첫 마킹이 바로 칠해지지 않음');
    bubble(1, 4).click();
    check(row(1).classList.contains('taping') && current().marks[1].join() === '2', '답을 바꿀 때 잠기지 않음');
    check(await checkSheet(current()) === false && !document.querySelector('.dlg'), '수정 중 제출을 막지 못함');
    bubble(1, 5).click();
    bubble(1,1).focus(); press(bubble(1, 1), '3');
    check(S.cur===1 && document.activeElement===bubble(1,1),'수정 중 마킹이 거절됐지만 단축키가 다음 문항으로 넘어감: '+S.cur);
    check(current().marks[1].join() === '2', '잠긴 동안 다른 칸이 칠해짐');
    bubble(2, 3).click();
    check(current().marks[2].join() === '3', '다른 문항까지 잠김');
    restore();
    check(row(1).classList.contains('taping') && current().marks[1].join() === '2', '복구 후 수정 진행이 사라짐');
    await wait(6300);
    check(!row(1).classList.contains('taping') && current().marks[1].join() === '4' && bubble(1, 4).classList.contains('on') && !bubble(1, 2).classList.contains('on'), '6초 뒤 새 답이 칠해지지 않음');
    check(current().edits === 1, '수정 횟수 ' + current().edits);
    bubble(1, 4).click();
    await wait(6300);
    check(!current().marks[1].length && !bubble(1, 4).classList.contains('on'), '지우기가 6초 뒤 끝나지 않음');
    bubble(1, 3).click(); bubble(1, 4).click(); now += 7000;
    restore();
    check(current().marks[1].join() === '4' && !row(1).classList.contains('taping'), '닫힌 동안 완료된 수정 복구 실패');
    now = current().t0 + current().spec.min * 60000 - 1000;
    bubble(1, 5).click(); await wait(8000);
    check(S.run.done[0].marks[1].join() === '4' && !S.run.done[0].tapes, '종료 이후 수정이 채점에 반영됨');
    play('kor', { prep: '0', fix: 'tape', omr: 'transfer' });
    $('#strip .sb[data-q="1"][data-v="2"]').click();
    const recorded = current().tm[1];
    $('#tstart').click(); bubble(1, 2).click(); bubble(1, 4).click();
    check(row(1).classList.contains('taping') && current().marks[1][0]===2,'옮기기 모드 OMR 수정테이프 제외됨');
    await wait(6300);
    check(current().marks[1][0]===4 && current().tm[1]===recorded,'옮기기 OMR 수정으로 시험지 답 풀이시각 변경');
    play('math',{mathLayout:'sample28',prep:'0',fix:'tape'});
    bubble('22_2',5).click();bubble('22_2',0).click();
    check(bubble('22_2',5).closest('.dcol').classList.contains('taping') && current().marks['22_2'][0]===5,'단답형 0 수정이 시작되지 않음');
    bubble('22_2',5).focus();press(bubble('22_2',5),'7');
    check(document.activeElement===bubble('22_2',5),'수정 중 거절된 숫자에 포커스가 이동함');
    bubble('22_1',2).click();restore();await wait(6300);
    check($('#o22').textContent==='20' && current().marks['22_2'][0]===0,'단답형 0 마킹과 복원 오류');
    bubble('22_2',0).focus();press(bubble('22_2',0),'Backspace');
    check(current().tapes['22_2']?.erase===true && current().marks['22_2'][0]===0,'단답형 키보드 지우기에 수정테이프 시간 미적용');
    await wait(6300);
    check(!current().marks['22_2'].length && $('#o22').textContent==='오류','단답형 자리 지우기 오류');
    play('kor', { prep: '0', fix: 'free' });
    bubble(1, 2).click(); bubble(1, 3).click();
    check(current().marks[1].join() === '3' && !row(1).classList.contains('taping'), '바로 고치기에서 잠김');
    // 사파리처럼 눌러도 포커스가 옮겨지지 않는 브라우저: 누른 문항이 현재 문항이 되어 이어 누른 숫자가 그 문항에 칠해져요
    document.activeElement?.blur?.(); bubble(7, 2).click();
    check(S.cur === 7 && row(7).classList.contains('cur'), '누른 문항이 현재 문항이 되지 않음: ' + S.cur);
    press(document.body, '4');
    check(current().marks[7].join() === '4' && current().marks[1].join() === '3' && S.cur === 8, '누른 뒤 숫자 키가 다른 문항에 칠해짐');
  });
  assert.deepEqual(errors, []);
  console.log('tape OK');
} finally { await browser.close(); }
