// 레인 11: 시험 시간 계산(timing.js)·AI 복기 메모(reflect.js)·시험 코치 자료(coach.js) 확인 (브라우저 없이)
// node suneung-siljeon/scripts/test-lane-11.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = new URL('../public/js/', import.meta.url);
const { cueClock, eventDue, breakTimes } = await import(new URL('exam/timing.js', js));
const { scriptFor } = await import(new URL('lib/broadcast.js', js));
const { breakLabel } = await import(new URL('domain/data.js', js));

// ── 방송 시각: 본령·10분 전·5분 전·종료령, 늦게 깨어나면 지난 방송은 건너뜀 ──
{
  const sess = {}, total = 3000, cue = cueClock(sess, scriptFor('naesin'), total);
  assert.equal(cue(-300)?.id, 'ready');
  assert.equal(cue(-299), undefined, '같은 방송은 한 번만');
  assert.equal(cue(0)?.id, 'start', '0초 정각에 본령');
  assert.equal(cue(total - 600)?.id, 'w10');
  assert.equal(cue(total - 200), undefined, '5분 전을 100초 넘게 지나 깨어나면 울리지 않음');
  assert.equal(cue(total + 1)?.id, 'end', '종료령은 마지막 순간에 울림');
  assert.equal(cue(total + 2), undefined);
}
{
  // 짧은 시험: 10분 시험에는 10분 전 안내가 없고, 5분 시험에는 5분 전 안내도 없음
  const ids = total => { const sess = {}, cue = cueClock(sess, scriptFor('naesin'), total), out = []; for (let t = -400; t <= total + 1; t += 0.5) { const c = cue(t); if (c) out.push(c.id); } return out; };
  assert.deepEqual(ids(600), ['ready', 'start', 'w5', 'end']);
  assert.deepEqual(ids(300), ['ready', 'start', 'end']);
}
// ── 돌발 상황: 지나간 것은 건너뛰고, 제때 온 것만 ──
{
  const sess = { evAt: [100, 200, 300] };
  assert.equal(eventDue(sess, 99), false);
  assert.equal(eventDue(sess, 100), true);
  assert.equal(eventDue(sess, 250), false, '200초 돌발은 50초 늦어서 건너뜀');
  assert.equal(eventDue(sess, 302), true);
  assert.deepEqual(sess.evAt, []);
}
// ── 쉬는 시간: 일찍 제출하면 제출 시각부터, 시간이 다 되면 종료령부터 ──
{
  const real = Date.now, now = 10_000_000;
  Date.now = () => now;
  try {
    const cfg = { prep: 'pre', sys: 'y28' }, next = { key: 'math' };
    const early = { queue: [{ t0: now - 10 * 60000, spec: { min: 80 } }, {}], i: 1, cfg };
    const b1 = breakTimes(early, { min: 20 }, next);
    assert.equal(b1.nextStart - now, 20 * 60000, '일찍 제출: 지금부터 20분 뒤 본령');
    const late = { queue: [{ t0: now - 90 * 60000, spec: { min: 80 } }, {}], i: 1, cfg };
    const b2 = breakTimes(late, { min: 20 }, next);
    assert.equal(b2.nextStart - now, 10 * 60000, '종료령 10분 뒤에 깨어남: 남은 10분');
    const item = { min: 20 }; breakTimes(early, item, next); Date.now = () => now + 5 * 60000;
    assert.equal(breakTimes(early, item, next).end, item.end, '한 번 정한 쉬는 시간 끝은 다시 계산하지 않음');
  } finally { Date.now = real; }
}

// 아래 두 함수는 document·localStorage를 쓰는 모듈을 거치므로, 함수 본문만 꺼내 가짜 저장소로 실행합니다.
const fn = (file, name, deps) => {
  const src = readFileSync(new URL(file, js), 'utf8');
  const start = src.indexOf(`export function ${name}(`), end = src.indexOf('\nexport ', start + 1);
  const body = src.slice(start, end < 0 ? undefined : end).replace('export function', 'return function');
  return new Function(...Object.keys(deps), body)(...Object.values(deps));
};
const num = v => (v !== '' && v != null && Number.isFinite(+v) ? +v : 0);
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const mem = {};
const store = { get: (k, d) => (k in mem ? mem[k] : d), set: (k, v) => { mem[k] = v; } };
const setNote = (id, patch) => { const st = isObj(mem.notes) ? mem.notes : {}; st[id] = { ...(st[id] || {}), ...patch }; mem.notes = st; };

// ── 복기 답 저장: 직접 쓴 메모(빈 줄 포함)는 그대로, 같은 질문의 복기 줄만 바뀜 ──
{
  const saveReflect = fn('exam/reflect.js', 'saveReflect', { setNote, readNote: id => mem.notes?.[id] || {} });
  const rec = { id: 'r1' };
  mem.notes = { 'r1:3': { memo: '부호 실수\n\n다음엔 검산' } };
  assert.equal(saveReflect(rec, 3, '왜 ②를 골랐나요?', '그래프를 거꾸로 읽음'), true);
  assert.equal(mem.notes['r1:3'].memo, '부호 실수\n\n다음엔 검산\n[복기] 왜 ②를 골랐나요? → 그래프를 거꾸로 읽음');
  saveReflect(rec, 3, '왜 ②를 골랐나요?', '조건을 놓침');
  assert.equal(mem.notes['r1:3'].memo, '부호 실수\n\n다음엔 검산\n[복기] 왜 ②를 골랐나요? → 조건을 놓침');
  const prefix='이 문제를 처음 읽었을 때 어떤 조건을 먼저 확인했나요? ';
  mem.notes={};
  saveReflect(rec,3,prefix+'그래프', '기울기');
  saveReflect(rec,3,prefix+'선택지', '부호');
  assert.match(mem.notes['r1:3'].memo,/그래프 → 기울기/,'서로 다른 질문이 같은 앞부분을 공유해도 이전 복기 보존');
  assert.match(mem.notes['r1:3'].memo,/선택지 → 부호/);
  saveReflect(rec,3,prefix+'그래프','절편');
  assert.match(mem.notes['r1:3'].memo,/그래프 → 절편/);assert.doesNotMatch(mem.notes['r1:3'].memo,/그래프 → 기울기/);
  assert.match(mem.notes['r1:3'].memo,/선택지 → 부호/);
  mem.notes = {};
  saveReflect(rec, 4, '첫 질문', '답');
  assert.equal(mem.notes['r1:4'].memo, '[복기] 첫 질문 → 답', '빈 메모에서 시작하면 앞에 빈 줄이 없음');
  mem.notes = null; // 망가진 저장값
  assert.equal(saveReflect(rec, 5, '질문', '답'), true);
  assert.equal(mem.notes['r1:5'].memo, '[복기] 질문 → 답');
  mem.notes = { 'r1:6': { memo: 'x'.repeat(395) } };
  assert.equal(saveReflect(rec, 6, '질문', '답'), false, '메모가 가득 차면 저장하지 않음');
  mem.notes = { 'r1:8': { memo: 'x'.repeat(350) } };
  assert.equal(saveReflect(rec, 8, '질문', '답'.repeat(100)), false, '답을 자르면서 저장했다고 말하지 않음');
  assert.equal(mem.notes['r1:8'].memo, 'x'.repeat(350));
}
// ── 코치 자료: 0초 문항은 시간 함정에서 빠짐, 잘못된 번호는 무시 ──
{
  const coachPayload = fn('exam/coach.js', 'coachPayload', { S: {}, isObj, num });
  const rec = { subject: '수학', score: 80, max: 100, used: 4000, wrong: [{ q: 1 }, { q: 2 }, { q: 3 }], qt: { 1: 0, 2: 120, 3: 30, 4: 60, abc: 999 } };
  const p = coachPayload(rec);
  assert.deepEqual(p.trap, [{ q: 2, sec: 120 }, { q: 3, sec: 30 }]);
  assert.equal(p.median, 60);
  assert.equal(p.limit, 0);
  assert.deepEqual(coachPayload({ subject: '국어', wrong: [] }).trap, []);
  // 시험 시간: 기록의 limit을 먼저, 없으면 진행 중인 회차에서 찾음
  const run = { run: { done: [{ title: '수학', spec: { min: 100 } }] } };
  assert.equal(fn('exam/coach.js', 'coachPayload', { S: run, isObj, num })({ ...rec, limit: 3000 }).limit, 3000);
  assert.equal(fn('exam/coach.js', 'coachPayload', { S: run, isObj, num })(rec).limit, 6000);
  assert.equal(fn('exam/coach.js', 'coachPayload', { S: { run: {} }, isObj, num })(rec).limit, 0, 'done이 없는 진행 정보에도 멈추지 않음');
}
// ── 채점 화면에서 뒤로 가기: 방문 기록을 또 쌓지 않고 주소만 채점으로 바꿈 ──
{
  const run = (hash, saved = false) => {
    const log = [];
    const location = { hash }, history = { state: null, replaceState: (s, t, u) => { log.push('replace ' + u); location.hash = u; } };
    const app = { dataset: { omrHidden: 'true' } };
    fn('exam/session.js', 'exam', { app, S: { run: { queue: [{}], i: 1, done: [{ saved }] } }, ungraded: r => r.done.filter(s => !s.saved), stopNoise: () => log.push('quiet'), go: v => log.push(`go ${v} ${location.hash}`), location, history })();
    assert.equal(app.dataset.omrHidden, undefined, '종료된 시험의 OMR 숨김 상태를 비웁니다');
    return log;
  };
  assert.deepEqual(run('#exam'), ['quiet', 'replace #score', 'go score #score']);
  assert.deepEqual(run('#exam', true), ['quiet', 'replace #records', 'go score #records'], '채점을 마친 결과에서 뒤로 가면 분석으로 갑니다. #score를 남기면 분석에서 뒤로 나갈 수 없음');
  assert.deepEqual(run('#setup'), ['quiet', 'go score #setup'], '다른 주소는 건드리지 않음');
}
// ── 쉬는 시간 화면: 새로고침 뒤 바로 열려도 화면이 꺼지지 않게 함 ──
{
  const awake = [], bindings = [], app = { innerHTML: '' }, next = { key: 'tam1', title: '통합사회', spec: { period: 4 } };
  const show = brk => {
    const item = { brk, min: 15 }, now = Date.now();
    fn('exam/session.js', 'breakView', { S: { run: { queue: [item, next], i: 0 } }, stopNoise() {}, keepAwake: on => awake.push(on), document: { body: { classList: { remove() {} } } },
      breakTimes: () => ({ end: now + 60000, nextStart: now + 60000 }), app, fmt: String, esc: String, hhmm: String, breakLabel, BREAK_TIPS: { tam1: ['준비'] }, $: () => ({}), runClock() {},
      draftWarningMarkup: () => '<p id="draft-warning" hidden></p>', bindDraftWarning: () => bindings.push(brk) })(item);
    return app.innerHTML;
  };
  assert.match(show('쉬는 시간'), /<b>쉬는 시간 루틴<\/b>/);
  assert.match(show('한국사 회수·통합사회 배부'), /<b>다음 과목 준비<\/b>/, '문·답지 교체 시간을 쉬는 시간이라고 적지 않음');
  assert.deepEqual(awake, [true, true]);
  assert.deepEqual(bindings, ['쉬는 시간','한국사 회수·통합사회 배부']);
  assert.match(app.innerHTML, /id="draft-warning"/);
}
// ── 이어보기: 시각을 정한 시간표는 6시간 넘게 닫아도 남은 교시를 이어 봄 ──
{
  const { subjectSpec } = await import(new URL('domain/data.js', js));
  const { gradeCommitState } = await import(new URL('exam/grade-commit.js', js));
  const { validDay } = await import(new URL('lib/calendar-day.js', js));
  // The extracted resume helper has an empty account ledger in this fixture;
  // use the real commit-state resolver, and model its verified empty ledger.
  const fixtureLedger = {ok:true,rows:[]};
  const validStamp = v => Number.isFinite(v) && v >= 0, now = Date.now(), H = 3600e3;
  const hasNext = r => r.queue.slice(r.i).some(x => !x.brk), ungraded = r => r.done.filter(s => !s.saved);
  const restore = fn('exam/resume.js', 'restoreRun', { stamp: v => v, validStamp, object: isObj, ownRun: () => true, rawRecordLedger: () => fixtureLedger, gradeCommitState, validDay, KEEP_MS: 14 * 24 * H, LIVE_MS: 6 * H, store: { get: (k, d) => d },
    hasExamWork: () => false, hasNext, ungraded, setSys: k => k, S: { SYSK: 'y28' }, subjectSpec, customSpec: null, naesinSpec: null, inspectCandidate() {}, cleanTapes() {}, inspectInk() {}, normAns: String, startOwner: () => '' });
  const make = (fixed, lastStart) => {
    const kor = { key: 'kor', recordId: 'a', spec: { min: 80 }, t0: now - 9 * H, marks: { 1: [2] } }, tam2 = { key: 'tam2', recordId: 'b', spec: { min: 40 }, marks: {} };
    if (fixed) { kor.at = kor.t0; tam2.at = lastStart; }
    return { at: now - 7 * H, run: { mode: 'suneung', cfg: { sys: 'y28', omr: 'digital' }, i: 1, done: [kor], queue: [kor, { brk: '쉬는 시간', min: 30 }, tam2] } };
  };
  const live = restore(make(true, now + 10 * 60000));
  assert.equal(live.i, 1, '10분 뒤 시작할 교시가 남음'); assert.equal(hasNext(live), true); assert.equal(live.done.length, 1);
  assert.equal(hasNext(restore(make(true, now - 10 * 60000))), true, '시작했지만 아직 안 끝난 교시도 이어 봄');
  const over = restore(make(true, now - 2 * H));
  assert.equal(hasNext(over), false, '모든 교시가 끝났으면 본 답안만 채점'); assert.equal(ungraded(over).length, 1);
  assert.equal(hasNext(restore(make(false))), false, '직접 시작한 시험은 지금처럼 6시간까지만 이어 봄');
}
// ── 시험 화면 진도 알약은 흰 글자 유지 (밝은 하늘색 덮어쓰기 금지) ──
{
  const css = readFileSync(new URL('../css/exam-stage.css', js), 'utf8');
  assert.match(css, /\.examtop \.clock small:not\(\.pace\)\{color:#c0d1f1\}/);
}
console.log('레인 11 통과');
