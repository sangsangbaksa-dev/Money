// 종이로 푼 시험을 명시적으로 확인한 뒤에만 기존 채점 절차로 보냅니다.
import { go, onNavigate } from '../core/router.js';
import { S, setSys } from '../core/state.js';
import { takePractice } from '../core/entry.js';
import { pageTitle } from '../core/ui.js';
import { $, app, esc, pad, ymd } from '../core/util.js';
import { LANG2_28, SUBJECTS28 } from '../domain/data.js';
import { accountGuard } from '../lib/account-task.js';
import { readClock, releaseClock, sameClock } from '../lib/paper-clock.js';
import { beginClockGrade, clockGradeSlot, isCurrent, newRecordId } from './draft.js';
import { resumeState, hasNext } from './resume.js';
import { makeSession } from './session.js';

// 먼저 이전 답안을 처리한 학생이 같은 화면에서 새 시험으로 돌아올 수 있게 합니다.
// 다른 계정으로 전환했거나 탭의 임시 시간이 바뀌면 이 단추는 사용할 수 없습니다.
let waiting;
function waitingForGrade() {
  if (!waiting || !waiting.member() || !sameClock(waiting.row)) {
    waiting = null;
    return false;
  }
  return clockGradeSlot(waiting.row.start) === 'open';
}
export function mountClockReturn(target) {
  if (!target || !waitingForGrade()) return;
  const ticket = waiting, key = ticket.row.key;
  const button = document.createElement('button');
  button.id = 'clock-return';
  button.className = 'btn';
  button.type = 'button';
  button.textContent = '시험 시계에서 끝낸 ' + SUBJECTS28[key].name + ' 채점하기';
  button.onclick = () => {
    if (!button.isConnected || waiting !== ticket || !waitingForGrade()) {
      button.disabled = true;
      button.textContent = '이 시험의 채점 대기 시간이 지났습니다.';
      return;
    }
    history.replaceState(history.state, '', '?practice=' + key + '&omr=paper28&grade=clock#setup');
    go('setup');
  };
  target.after(button);
}

// 확인 도중 새로고침은 허용하되 다른 화면으로 이동하면 다음 시험에 섞지 않습니다.
onNavigate(next => {
  if (next !== 'setup' && next !== 'account' && $('#clock-grade')) takePractice();
});

function options(key) {
  if (key === 'math') return `<label>단답형 문항
    <select name="mathLayout">
      <option value="sample28">22~30번 (2028 예시)</option>
      <option value="practice">16~22번, 29~30번</option>
    </select></label>`;
  if (key === 'lang2') return `<label>선택 과목
    <select name="lang2Choice" required><option value="">과목을 선택하세요</option>
      ${LANG2_28.map(n => `<option>${n}</option>`).join('')}
    </select></label>`;
  return '';
}

export function clockGrade(cfg, reset) {
  const key = cfg.subject, row = readClock(key), spec = SUBJECTS28[key];
  const member = accountGuard(), before = S.run, pending = resumeState(before);
  const slot = row && clockGradeSlot(row.start);
  const stamp = row && new Date(row.start);
  const title = spec.name + ' 채점';
  const info = !row ? '이 탭에서 이어받을 시험 시간이 없습니다. 시험 시계에서 채점을 누른 뒤 30분 안에 열어 주세요.'
    : slot === 'duplicate' ? '이미 채점한 시험입니다. 성적표에서 결과를 확인하세요.'
    : slot === 'unreadable' ? '저장된 성적을 확인할 수 없습니다. 기기 저장 공간을 확인해 주세요.'
    : slot === 'busy' ? pending ? pending.title + '. 먼저 남아 있는 답안부터 확인해 주세요.'
      : '기기에 남은 답안을 확인해야 합니다. 시험 설정에서 이전 답안을 먼저 확인해 주세요.'
    : '문제지에 적은 답과 정답표를 준비하세요. 이미 채점했다면 틀린 번호만 골라도 됩니다.';
  const ready = slot === 'open';
  app.innerHTML = `<section id="clock-grade">
    ${pageTitle(title)}
    <form class="form card" id="clock-form">
      ${row ? `<div class="clock-subject"><b>2028학년도 · ${spec.period}교시</b><span>${spec.q}문항</span></div>
      <dl><div><dt>시험 시작</dt><dd>${ymd(stamp)} ${pad(stamp.getHours())}:${pad(stamp.getMinutes())}</dd></div>
      <div><dt>풀이 시간</dt><dd>${Math.floor(row.used / 60)}분 ${row.used % 60}초</dd></div></dl>` : ''}
      <p>${esc(info)}</p>
      ${ready ? options(key) : ''}
      <p id="clock-issue" role="alert" hidden></p>
      ${ready ? '<button class="btn pri big" type="submit" id="clock-confirm">답안 입력하기</button>' :
        slot === 'duplicate' ? '<button class="btn pri" type="button" data-go="records">성적표 보기</button>' :
        slot === 'busy' && pending ? `<button class="btn pri" type="button" id="clock-resume">${esc(pending.btn)}</button>` : ''}
      <button class="btn" type="button" id="clock-cancel">시험 설정으로 돌아가기</button>
    </form></section>`;
  const form = $('#clock-form');
  const issue = text => {
    const notice = $('#clock-issue', form);
    notice.textContent = text;
    notice.hidden = false;
  };
  const stale = () => !form.isConnected || !member() || before !== S.run;
  $('#clock-cancel').onclick = () => {
    if (stale()) return;
    takePractice();
    releaseClock(row);
    reset();
  };
  const resume = $('#clock-resume');
  if (resume) resume.onclick = () => {
    if (stale() || !before || !isCurrent()) return issue('저장된 답안이 바뀌었습니다. 시험 설정에서 다시 확인하세요.');
    waiting = { row, member };
    setSys(before.cfg.sys);
    go(hasNext(before) ? 'exam' : 'score');
  };
  form.onsubmit = e => {
    e.preventDefault();
    if (!ready || stale()) return issue('시험 설정에서 현재 계정과 답안을 다시 확인해 주세요.');
    if (!sameClock(row)) return issue('시험 시간이 변경되었거나 30분이 지났습니다. 시험 설정으로 돌아가 주세요.');
    const mathLayout = form.elements.mathLayout?.value || 'sample28';
    const lang2Choice = form.elements.lang2Choice?.value || '';
    if (!['sample28','practice'].includes(mathLayout) || (key === 'lang2' && !LANG2_28.includes(lang2Choice))) return;
    const c = { ...cfg, sys:'y28', scope:'one', subject:key, omr:'paper', real:'0', mathLayout, lang2Choice };
    setSys(c.sys);
    const sess = { ...makeSession(key, c), recordId:newRecordId(), t0:row.start, examDay:ymd(stamp),
      used:row.used, endedAt:row.start + row.used * 1000 };
    if (!beginClockGrade(sess, c)) {
      issue('채점할 답안을 저장하지 못했습니다. 다른 탭의 시험과 기기 저장 공간을 확인한 뒤 다시 시도하세요.');
      return;
    }
    releaseClock(row);
    go('score');
  };
}
