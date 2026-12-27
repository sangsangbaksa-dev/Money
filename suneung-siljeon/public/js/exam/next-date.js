// 채점 결과 화면의 "다음 시험 날짜 잡기": 날짜만 고르면 시험 일정(views/home.js exams와 같은 목록)에 과목 이름으로 넣어요
import { $, esc, dayText, today } from '../core/util.js';
import { addExam, examList } from '../widgets/stats.js';
import { accountGuard } from '../lib/account-task.js';
import { canAddCal, saveIcs } from '../lib/ics.js';

export const nextDateBtn = '<button class="btn" id="nextday" aria-expanded="false" aria-controls="nextdayf">다음 시험 날짜 잡기</button>';
export const nextDateForm = () => `<form class="rmemo" id="nextdayf" novalidate hidden><label for="nextdayd">다음 시험 날짜</label><input type="date" id="nextdayd" min="${today()}" required><button class="btn">시험 일정에 넣기</button><p class="muted" id="nextdaym" role="status"></p></form>`;

export function bindNextDate(subject) {
  const btn = $('#nextday'), form = $('#nextdayf'); if (!btn || !form) return;
  const name = String(subject || '').trim().slice(0, 20) || '모의고사', input = $('#nextdayd'), msg = $('#nextdaym'), owner=accountGuard();
  btn.onclick = () => { form.hidden = !form.hidden; btn.setAttribute('aria-expanded', String(!form.hidden)); if (!form.hidden) input.focus(); };
  form.onsubmit = e => {
    e.preventDefault();
    if(!owner()||form.isConnected===false){msg.textContent='계정이나 화면이 바뀌었습니다. 기록을 다시 열어 주세요.';return;}
    const date = input.value;
    // 두 번 눌러도 같은 일정이 두 개 생기지 않게 해요
    const why = examList().some(x => x.name === name && x.date === date) ? '이미 시험 일정에 있는 날짜입니다.' : addExam(name, date);
    if (why) { msg.textContent = why; return; }
    msg.innerHTML = `${esc(dayText(date))} ${esc(name)} 시험을 일정에 넣었습니다. <button type="button" class="link" data-go="exams">시험 일정 보기</button>${canAddCal({ name, date }, today()) ? ' <button type="button" class="link" id="nextdaycal">휴대폰 달력에 넣기</button><span id="nextdaycalm"></span>' : ''}`;
    const cal = $('#nextdaycal'); if (cal) cal.onclick = () => { const x = owner() && examList().find(e => e.name === name && e.date === date); $('#nextdaycalm').textContent = ' ' + (x ? saveIcs(x) : '시험 일정에서 찾을 수 없습니다. 시험 일정을 다시 열어 주세요.'); };
  };
}
