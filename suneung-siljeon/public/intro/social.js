import { publicPage } from './public-page.js';
import { questions } from './social-data.js';
import { showQuestion } from './social-question.js';
import { startReview, nextReview } from './retry-round.js';

const get = id => document.getElementById('ss-' + id);
const exam = get('exam'), result = get('result'), list = get('numbers'), status = get('notice');
const original = questions.map((_, i) => i + 1);
const spec = { name:'통합사회', q:questions.length };
let round, review, task;
const check = publicPage(() => !!(review || task || round?.answers.some(value => value !== null)));

function add(parent, tag, text) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  parent.append(node);
  return node;
}

function focus(node) {
  node.focus({ preventScroll:true });
  if (node === status) { node.scrollIntoView({block:'nearest'}); return; }
  const y = node === get('score') || innerWidth > 820 ? 0
    : Math.max(0, window.scrollY + get('work').getBoundingClientRect().top - 8);
  window.scrollTo({ top:y, behavior:'instant' });
}

function start(numbers, move = true) {
  const view = round = { numbers, index:0, answers:numbers.map(() => null) };
  result.hidden = true;
  get('explain').open = false;
  get('solutions').replaceChildren();
  get('list').replaceChildren();
  get('round').textContent = review ? '다시 풀기 ' + (review.round + 1) + '회 · ' + numbers.length + '문항' : '25문항 · 40분';
  get('pad').hidden = false;
  status.textContent = '';
  list.replaceChildren();
  numbers.forEach((number, i) => {
    const entry = add(list, 'button');
    entry.type = 'button';
    entry.value = String(number);
    add(entry, 'span', number + '번');
    add(entry, 'b');
    entry.onclick = () => { if (round === view && !task) select(i); };
  });
  exam.hidden = false;
  select(0, move);
}

function update() {
  const { numbers, index, answers } = round;
  const filled = answers.filter(Boolean).length;
  get('count').textContent = filled + ' / ' + numbers.length + ' 표시';
  get('progress').textContent = (index + 1) + ' / ' + numbers.length;
  get('progress').setAttribute('aria-label', '답안지로 이동, ' + numbers.length + '문항 중 ' + (index + 1) + '번째');
  get('prev').disabled = !index;
  const last = index === numbers.length - 1;
  get('next').textContent = last ? '채점하기' : '다음';
  get('next').className = last ? 'ss-primary' : 'ss-border';
  get('grade').disabled = task != null;
  for (const [i, button] of [...list.children].entries()) {
    if (index === i) button.setAttribute('aria-current','true');
    else button.removeAttribute('aria-current');
    button.lastElementChild.textContent = answers[i] || '·';
    button.setAttribute('aria-label', numbers[i] + '번, ' + (answers[i] ? '내 답 ' + answers[i] : '빈칸'));
  }
}

function select(index, move = true) {
  const view = round, number = view.numbers[index], item = questions[number-1];
  view.index = index;
  showQuestion(get('question'), {
    item, number, answer:view.answers[index] || '',
    choose(value) {
      if (round !== view || index !== view.index || task || !/^[1-5]?$/.test(value)) return;
      // 원문에서 지운 답은 입력 대기 상태로, 답안지에서 직접 표시한 빈칸은 그대로 둔다.
      view.answers[index] = value || null;
      status.textContent = '';
      update();
    }
  });
  status.textContent = '';
  update();
  if (move) focus(document.getElementById('sq-title'));
}

function showResult() {
  round = null;
  const { rows, remaining, round:attempt, wrong } = review;
  const score = rows.length - wrong.length;
  const blanks = rows.filter(row => !row.answer).length;
  exam.hidden = true;
  get('pad').hidden = true;
  result.hidden = false;
  status.textContent = '';
  get('round').textContent = attempt ? '다시 풀기 ' + attempt + '회 완료' : '채점 결과';
  get('score').textContent = '처음 맞힌 문항 ' + score + '개 · ' + (score * 2) + '점';
  get('summary').textContent = attempt
    ? '다시 맞힌 문항 ' + (wrong.length - remaining.length) + '개 · 남은 문항 ' + remaining.length + '개'
    : '25문항 중 오답 ' + (wrong.length - blanks) + '개 · 빈칸 ' + blanks + '개';
  get('retry').hidden = !remaining.length;
  get('print').hidden = !remaining.length;
  get('focus').textContent = remaining.length ? '다시 풀 문제 ' + remaining.length + '개'
    : attempt ? '처음 틀렸거나 비워 둔 문제를 모두 다시 맞혔습니다.' : '25문항을 모두 맞혔습니다.';
  get('list').replaceChildren();
  get('solutions').replaceChildren();
  for (const row of rows) {
    const item = questions[row.number-1];
    if (row.solved === null) {
      const li = add(get('list'), 'li');
      add(li, 'strong', row.number + '번');
      add(li, 'span', item.topic);
      add(li, 'span', row.last ? '내 답 ' + row.last : '빈칸');
    }
    const section = add(get('solutions'), 'div');
    add(section, 'h3', row.number + '. ' + item.stem);
    const extra = row.solved > 0 ? ' · ' + row.solved + '회차에 다시 맞힘' : '';
    add(section, 'p', '정답 ' + row.correct + ' · 처음 쓴 답 ' + (row.answer || '빈칸') + extra).className = 'ss-answers';
    add(section, 'p', item.explanation);
  }
  focus(get('score'));
}

function grade() {
  const view = round;
  if (!view || task) return;
  const answers = view.answers.map(mark => mark || '');
  const empty = answers.filter(mark => !mark).length;
  if (!review && empty === answers.length) {
    status.textContent = '답을 하나 이상 표시한 뒤 채점하세요.';
    focus(status);
    return;
  }
  if (empty && !confirm('답을 쓰지 않은 ' + empty + '개는 빈칸으로 남습니다. 채점할까요?')) return;
  if (round !== view || task) return;
  review = review ? nextReview(review, answers) : startReview(questions.map((item, i) =>
    ({ number:i+1, correct:item.correct, answer:answers[i] })));
  showResult();
}

get('prev').onclick = () => { if (round && !task && round.index) select(round.index - 1); };
get('next').onclick = () => {
  if (!round || task) return;
  if (round.index === round.numbers.length - 1) grade();
  else select(round.index + 1);
};
get('grade').onclick = grade;
get('progress').onclick = () => {
  if (!round || task) return;
  list.children[round.index].focus({preventScroll:true});
  get('sheet').scrollIntoView({block:'nearest'});
};
get('retry').onclick = () => { if (review?.remaining.length && !round && !task) start(review.remaining); };
get('reset').onclick = () => {
  if (!round && review && !task && confirm('지금까지 푼 답과 채점 결과를 지우고 처음부터 풀까요?')) reset();
};

function stop() {
  const job = task;
  if (!job) return;
  task = null;
  clearTimeout(job.timer);
  job.request.abort();
  job.close?.();
  job.button.removeAttribute('aria-busy');
  exam.inert = false;
  get('grade').disabled = false;
}

async function popup(print) {
  if (task || (print ? round || !review?.remaining.length : !round) || document.querySelector('dialog[open]')) return;
  const trigger = get(print ? 'print' : 'pad'), view = round, state = review;
  const job = task = { button:trigger, request:new AbortController() };
  const live = () => task === job && view === round && review === state && trigger.isConnected;
  trigger.setAttribute('aria-busy','true');
  status.textContent = '';
  exam.inert = true;
  function failed() {
    if (!live()) return;
    stop();
    status.textContent = print
      ? '복습지를 열지 못했습니다. 문제지 PDF를 다시 열거나 인터넷 연결을 확인하세요.'
      : '답안지를 열지 못했습니다. 문제 아래에서 직접 답을 선택하세요.';
    trigger.focus();
  }
  job.timer = setTimeout(failed, 25000);
  try {
    if (print) {
      const { openSocialPaper } = await import('./social-paper.js');
      if (!live()) return;
      job.close = await openSocialPaper(state.remaining, live, job.request.signal);
    } else {
      const { openAnswerPad } = await import('./clock-pad.js');
      if (!live()) return;
      exam.inert = false;
      job.close = openAnswerPad({
        spec, trigger, field:'mine', answers:view.answers.slice(), numbers:view.numbers, current:live,
        apply(answers) {
          if (!live() || answers.length !== view.numbers.length || [...answers].some(v => typeof v !== 'string' || !/^[1-5]?$/.test(v))) return false;
          view.answers = answers.slice();
          select(view.index, false);
          return true;
        }
      });
    }
    if (!live()) { job.close?.(); return; }
    const dialog = document.getElementById(print ? 'clip-sheet' : 'cp-dialog');
    if (!dialog) { failed(); return; }
    clearTimeout(job.timer);
    dialog.addEventListener('close', () => {
      if (task !== job) return;
      stop();
      check();
    }, { once:true });
  } catch { failed(); }
}

get('pad').onclick = () => popup(false);
get('print').onclick = () => popup(true);
function reset() {
  stop();
  review = null;
  start(original);
  check();
}
for (const name of ['md-user','md-wipe']) window.addEventListener(name, reset);
for (const name of ['pagehide','popstate','hashchange']) window.addEventListener(name, stop);
start(original, false);
