// 종이 시험 한 과목에 쓰는 공개 시계입니다. 회원 기록이나 개인 방송은 읽지 않습니다.
import { subjectSpec, SUBJECTS28, SUNEUNG_DAY28, clockMinutes } from '../js/domain/data.js';
import { offerClock } from '../js/lib/paper-clock.js';
import { watchParts } from '../js/widgets/watch.js';
import { ac } from '../js/lib/noise.js';
import { scriptFor } from '../js/lib/broadcast.js';
import { signal } from '../js/lib/practice-voice.js';
import { cueClock } from '../js/exam/timing.js';
import { keepAwake, wakeLockState } from '../js/services/device.js';
import { hasRoom, playRoom, stopRoom, roomActive, checkRoom } from './timer-room.js';
import { publicPage } from './public-page.js';

const el = id => document.getElementById(id);
const valid = key => typeof key === 'string' && Object.hasOwn(SUBJECTS28, key);
const subject = el('subject'), watch = el('watch'), dialog = el('finish');
const review = el('clock-review');
const times = key => SUNEUNG_DAY28.find(item => item.key === key) || SUBJECTS28[key];
const two = n => String(n).padStart(2, '0');
const span = sec => Math.floor(sec / 60) + ':' + two(sec % 60);
const status = text => { el('status').textContent = text; };
let run, tick, source, gain, ctx, reviewJob, sound = false;
const checkUpdate = publicPage(() => !!(run || source || roomActive() || review?.open || reviewJob?.tool?.dirty()));
watch.innerHTML = watchParts('guest-');
for (const [key, spec] of Object.entries(SUBJECTS28)) {
  subject.add(new Option(spec.period + '교시  ' + spec.name, key));
}

function paint(time) {
  const rotate = (part, degrees) => el('guest-' + part).setAttribute('transform', 'rotate(' + degrees % 360 + ' 50 50)');
  rotate('hh', time / 120);
  rotate('mh', time / 10);
  rotate('sh', (time % 60) * 6);
  watch.setAttribute('aria-label', '시험 시각 ' + Math.floor(time / 3600) + '시 ' + Math.floor(time / 60) % 60 + '분');
}
function phase(name, title, focus = true) {
  clearReview();
  if (review) review.hidden = true;
  document.body.dataset.phase = name;
  el('title').textContent = title;
  el('plan').hidden = el('options').hidden = name !== 'plan';
  el('running').hidden = name !== 'running';
  el('done').hidden = name !== 'done';
  const key = subject.value, spec = SUBJECTS28[key], slot = times(key);
  el('course').textContent = name === 'plan' ? '2028학년도 · 종이 모의고사' : spec.period + '교시' + (name === 'done' ? ' · ' + spec.name : '');
  el('slot').textContent = slot.start + ' ~ ' + slot.end;
  el('duration').textContent = spec.q + '문항 · ' + spec.min + '분';
  el('english').hidden = name !== 'plan' || key !== 'eng';
  el('bell-hint').textContent = key === 'eng'
    ? '종료 10분 전과 5분 전, 시험이 끝날 때 종이 울립니다.'
    : '본령과 종료령이 울립니다. 종료 10분 전과 5분 전에는 짧은 종으로 알려 드립니다.';
  if (focus) {
    el('title').focus({preventScroll:true});
    window.scrollTo(0, 0);
  }
}

// 시계와 채점은 복습지 기능을 불러오지 못해도 그대로 쓸 수 있어야 합니다.
function clearReview() {
  if (!review) return;
  const job = reviewJob;
  reviewJob = null;
  job?.tool?.destroy();
  review.open = false;
  el('clock-picker').replaceChildren();
}
if (review) {
  review.ontoggle = async () => {
    if (!review.open) return checkUpdate();
    if (review.hidden || reviewJob || run || el('grade-clock').disabled) return;
    const key = subject.value, picker = el('clock-picker'), job = reviewJob = {};
    const current = () => reviewJob === job && subject.value === key && !run &&
      document.body.dataset.phase === 'done' && !el('grade-clock').disabled;
    try {
      picker.textContent = '복습 화면을 열고 있습니다.';
      const { clockReview } = await import('./timer-review.js');
      if (current()) job.tool = clockReview(picker, subjectSpec('y28', key, 'sample28'), current, el('grade-clock').hidden);
    } catch {
      if (!current()) return;
      reviewJob = null;
      picker.textContent = '채점란을 열지 못했습니다. 인터넷 연결을 확인하고 다시 열어 주세요.';
    }
  };
  for (const name of ['pagehide', 'md-user', 'md-wipe']) addEventListener(name, clearReview);
  addEventListener('storage', e => { if (e.key === null || e.key === 'md.owner') clearReview(); });
}
function stopBell() {
  if (source) {
    source.onended = null;
    try { source.stop(); } catch {}
    source.disconnect();
    gain.disconnect();
    source = gain = null;
  }
  el('quiet').hidden = true;
  el('preview').setAttribute('aria-pressed', 'false');
  el('preview').textContent = '미리 듣기';
  el('preview').setAttribute('aria-label', '종소리 미리 듣기');
}
function enable(on) {
  stopBell();
  if (on) ctx = ac();
  sound = !!(on && ctx && ctx.state !== 'closed');
  el('mute').textContent = sound ? '종소리 끄기' : '종소리 켜기';
  status(on && !sound ? '소리를 켤 수 없습니다. 기기의 소리 설정을 확인하세요.' : '');
}
function ring(entry) {
  if (!sound || !entry?.bell || document.hidden) return;
  stopBell();
  try {
    const buffer = signal(ctx, entry, true);
    if (!buffer) return;
    const speaker = ctx.createGain();
    speaker.gain.value = .42;
    speaker.connect(ctx.destination);
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(speaker);
    source = node;
    gain = speaker;
    node.onended = () => {
      if (node !== source) return;
      stopBell();
      if (!run) checkUpdate();
    };
    node.start();
  } catch {
    enable(false);
    status('종소리를 재생하지 못했습니다. 기기의 소리 설정을 확인하세요.');
  }
}
function plan(focus = true) {
  stopRoom();
  stopBell();
  status('');
  phase('plan', '수능 시험 시계', focus);
  paint(clockMinutes(times(subject.value).start) * 60);
}
function showRemaining(on) {
  el('remaining').hidden = !on;
  el('toggle-time').setAttribute('aria-expanded', String(on));
  el('toggle-time').textContent = on ? '남은 시간 숨기기' : '남은 시간 보기';
}

// 시작 시각과 과목만 이 방문 기록에 둡니다. 새로고침으로 시험 시간이 늘어나지 않습니다.
function remember(value) {
  try { history.replaceState({ ...history.state, paperClock:value }, ''); }
  catch { if (value) status('이 브라우저에서는 새로고침하면 연습이 끝납니다.'); }
}
// 시험 시간 없이 채점만 할 때는 시험을 생성하거나 로그인용 시간 기록을 남기지 않습니다.
if (review && el('paper-check')) {
  const button = el('paper-check');
  button.disabled = false;
  button.onclick = () => {
    if (run || document.body.dataset.phase !== 'plan' || !valid(subject.value)) return;
    stopRoom();
    stopBell();
    status('');
    phase('done', '종이 시험 채점');
    el('result').textContent = '입력한 답은 이 화면을 나가면 사라집니다.';
    el('setup').href = './?practice=' + subject.value + '#setup';
    el('again').textContent = '과목 다시 고르기';
    const grade = el('grade-clock');
    grade.disabled = false;
    grade.hidden = el('grade-hint').hidden = true;
    grade.onclick = null;
    review.hidden = false;
    review.open = true;
  };
}
function finish(early) {
  if (!run) return;
  const { elapsed, key, start: started } = run;
  subject.value = key;
  run = null;
  stopRoom();
  clearInterval(tick);
  if (dialog.open) dialog.close();
  keepAwake(false);
  remember(null);
  if (early) stopBell();
  phase('done', early ? '연습 종료' : '시험 종료');
  el('again').textContent = '다시 연습';
  el('result').textContent = early ? '풀이 시간 ' + Math.floor(elapsed / 60) + '분 ' + elapsed % 60 + '초' : '필기구를 내려놓으세요.';
  el('quiet').hidden = !source;
  el('setup').href = './?practice=' + subject.value + '#setup';
  const grade = el('grade-clock');
  grade.disabled = false;
  grade.hidden = el('grade-hint').hidden = elapsed < 1;
  if (review) review.hidden = elapsed < 1;
  grade.textContent = '채점하고 성적 저장하기';
  grade.onclick = () => {
    if (run || grade.disabled || document.body.dataset.phase !== 'done') return;
    if (reviewJob?.tool?.answered() && !confirm('채점 기록에는 과목과 풀이 시간만 이어집니다. 여기 적은 답은 사라지고 다시 입력해야 합니다. 이동할까요?')) return;
    if (!offerClock(key, started, elapsed)) {
      status('시험 시간을 이어받지 못했습니다. 이 탭의 저장 설정과 기기 시각을 확인해 주세요.');
      return;
    }
    stopBell();
    grade.disabled = true;
    clearReview();
    grade.textContent = '채점 화면으로 보냈습니다';
    location.assign('./?practice=' + key + '&omr=paper28&grade=clock#setup');
  };
  status('');
  if (!source) checkUpdate();
}
function update(silent = false) {
  if (!run) return;
  // 지연된 종료령도 cueClock의 유예 시간을 적용합니다. 표시할 시각만 종료에 맞춥니다.
  const passed = Math.floor(Math.max(Date.now() - run.start, performance.now() - run.base, 0) / 1000);
  const elapsed = Math.min(run.total, passed);
  const wake = wakeLockState();
  if (wake !== run.lock) {
    run.lock = wake;
    el('awake').textContent = wake === 'active' ? '이 탭을 열어 두면 화면이 꺼지지 않습니다.' : '화면이 꺼지지 않도록 설정하고 이 탭을 열어 두세요.';
  }
  if (elapsed <= run.elapsed) return;
  run.elapsed = elapsed;
  paint(run.zero + elapsed);
  el('remaining').textContent = span(run.total - elapsed);
  const entry = run.cue(passed);
  if (elapsed > 1) checkRoom();
  if (sound && elapsed > 1 && ctx?.state && ctx.state !== 'running' && !document.hidden) {
    enable(false);
    status('브라우저에서 소리가 멈췄습니다. 종소리 켜기를 눌러 주세요.');
  }
  // 숨겨 둔 사이 지나간 종은 표시만 갱신하고 뒤늦게 울리지 않습니다.
  if (entry && !silent) ring(entry);
  if (elapsed === run.total) return finish(false);
  const left = run.total - elapsed;
  el('notice').textContent = left <= 300 && left > 290 ? '종료 5분 전' : left <= 600 && left > 590 ? '종료 10분 전' : '시험 중';
}
function start(key, started, restore) {
  clearInterval(tick);
  subject.value = key;
  const total = SUBJECTS28[key].min * 60, zero = clockMinutes(times(key).start) * 60;
  const script = scriptFor(key, 'y28').filter(c => ['start','w10','w5','end'].includes(c.id));
  run = { key, total, zero, start:started, elapsed:-1, base:performance.now() - (Date.now() - started), cue:cueClock({},script,total) };
  phase('running', SUBJECTS28[key].name);
  showRemaining(false);
  stopRoom();
  enable(!restore && el('sound').checked);
  if (hasRoom && !restore && el('room').checked) playRoom({ open:key !== 'eng' });
  if (restore) status('시계를 이어서 표시합니다. 종소리가 필요하면 다시 켜 주세요.');
  remember({ key, started });
  keepAwake(true);
  tick = setInterval(update, 200);
  update();
}
subject.onchange = () => plan(false);
el('start').onclick = () => { if (!run && valid(subject.value)) start(subject.value, Date.now(), false); };
if (hasRoom) el('room-preview').onclick = () => {
  if (run) return;
  stopBell();
  if (roomActive()) stopRoom();
  else playRoom({ preview:true, onEnd:checkUpdate });
};
if (hasRoom) el('room-toggle').onchange = e => {
  update();
  if (run && e.target.checked) playRoom();
  else stopRoom();
};
el('preview').onclick = () => {
  if (run) return;
  stopRoom();
  if (source) return stopBell();
  enable(true);
  ring({id:'warn', bell:'warn'});
  if (source) {
    el('preview').setAttribute('aria-pressed','true');
    el('preview').textContent = '듣기 중지';
    el('preview').setAttribute('aria-label', '종소리 듣기 중지');
  }
};
el('toggle-time').onclick = () => showRemaining(el('remaining').hidden);
el('mute').onclick = () => enable(!sound);
el('stop').onclick = () => {
  update();
  if (run) { dialog.returnValue = ''; dialog.showModal(); }
};
dialog.onclose = () => { if (dialog.returnValue === 'stop') { update(); finish(true); } };
el('quiet').onclick = stopBell;
el('again').onclick = () => {
  if (reviewJob?.tool?.answered() && !confirm('여기 적은 정답표와 내 답안을 지우고 과목 선택으로 돌아갈까요?')) return;
  plan();
};
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopBell(); if (!run) stopRoom(); } else update(true); });
window.addEventListener('pagehide', () => { clearInterval(tick); stopBell(); stopRoom(); keepAwake(false); });
window.addEventListener('pageshow', e => {
  if (!run || !e.persisted) return;
  clearInterval(tick);
  keepAwake(true);
  tick = setInterval(update, 200);
  update(true);
});
el('start').disabled = false;
const saved = history.state?.paperClock, initial = new URLSearchParams(location.search).get('subject');
if (valid(saved?.key) && Number.isSafeInteger(saved.started) && saved.started > 0 && saved.started <= Date.now())
  start(saved.key, saved.started, true);
else {
  subject.value = valid(initial) ? initial : 'kor';
  plan(false);
}
