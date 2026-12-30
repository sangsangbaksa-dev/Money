// 종이 모의고사의 답과 오답 번호는 현재 종료 화면에서만 사용합니다.
import { printSheet, clearPrintSheet } from './print-help.js';
import { renderRetrySheet } from '../js/lib/paper-retry-sheet.js';

const styles = new Map();
function style(name) {
  if (!styles.has(name)) styles.set(name, new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('../css/' + name + '.css', import.meta.url);
    link.onload = () => resolve();
    link.onerror = () => { styles.delete(name); link.remove(); reject(Error()); };
    document.head.append(link);
  }));
  return styles.get(name);
}

export function clockReview(host, subject, current, startWithAnswers = false) {
  const panel = host.closest('details'), limit = Math.min(25, subject.q);
  host.innerHTML = `
    <fieldset id="clock-choice">
      <legend class="vh">오답을 찾는 방법</legend>
      <label><input type="radio" name="clock-method" value="direct" autocomplete="off" checked><span>오답 번호</span></label>
      <label><input type="radio" name="clock-method" value="mark" autocomplete="off"><span>답안 채점</span></label>
    </fieldset>
    <p id="clock-direct">이미 채점했다면 틀린 번호를 고르세요. 정답표와 내 답을 비교하려면 ‘답안 채점’을 누르세요.</p>
    <div id="clock-compare" hidden></div>
    <div id="clock-tools">
      <div class="clock-selection">
        <span id="clock-count" role="status"></span>
        <button type="button" id="clock-clear" class="text">모두 해제</button>
      </div>
      <div id="clock-chunks" hidden>
        <p>한 번에 25문제까지 PDF에서 뽑을 수 있습니다. 두 번으로 나눠 고르세요.</p>
        <button id="clock-first" type="button" class="text">앞 25개</button>
        <button id="clock-last" type="button" class="text"></button>
      </div>
      <div id="clock-numbers" role="group"></div>
      <button id="clock-build" type="button" aria-haspopup="dialog">PDF로 복습지 만들기</button>
      <p class="clock-note">문제지 PDF에서 선택한 문제만 인쇄합니다.</p>
      <button id="clock-sheet" class="text" type="button">오답 연습표 인쇄</button>
      <p class="clock-note" id="clock-sheet-guide">종이 문제지를 보며 다시 풀 번호와 답칸만 인쇄합니다.</p>
      <p id="clock-print-help" hidden>인쇄 창이 열리지 않으면 Safari나 Chrome에서 이 주소를 열어 주세요.</p>
    </div>
    <p id="clock-message" role="status"></p>`;
  const get = name => host.querySelector('#clock-' + name);
  const grid = get('numbers'), clear = get('clear'), build = get('build'), status = get('message');
  const compare = get('compare'), sheet = get('sheet'), modes = get('choice').querySelectorAll('input');
  const direct = new Set(), marked = new Set(), grading = () => modes[1].checked;
  let selected = direct, task, editor, wrong = null, mounting;
  function stop() {
    const previous = task;
    task = null;
    previous?.close?.();
    clearPrintSheet();
    get('print-help').hidden = true;
    status.textContent = '';
    build.disabled = !selected.size;
  }
  function update() {
    stop();
    const auto = grading();
    get('tools').hidden = auto && !wrong?.length;
    get('chunks').hidden = !auto || !wrong || wrong.length <= limit;
    get('last').textContent = '나머지 ' + Math.max(0, (wrong?.length || 0) - limit) + '개';
    get('count').textContent = selected.size + '개 선택 · 최대 ' + limit + '개';
    clear.disabled = !selected.size;
    sheet.disabled = auto ? !wrong?.length : !selected.size;
    sheet.textContent = auto ? '오답 ' + (wrong?.length || 0) + '개 연습표 인쇄' : '고른 번호로 연습표 인쇄';
    get('sheet-guide').textContent = auto ? '틀린 문제와 빈칸의 원문 번호를 모두 인쇄합니다.' : '종이 문제지를 보며 다시 풀 번호와 답칸만 인쇄합니다.';
    for (const btn of grid.children) {
      const number = Number(btn.value), pressed = selected.has(number);
      btn.hidden = auto && !wrong?.includes(number);
      btn.setAttribute('aria-pressed', String(pressed));
      btn.disabled = btn.hidden || (!pressed && selected.size >= limit);
    }
  }
  function choose(numbers) {
    marked.clear();
    for (const n of numbers) marked.add(n);
    update();
  }
  function changed(result) {
    if (!current()) return;
    wrong = result?.wrong?.slice() || null;
    choose(wrong && wrong.length <= limit ? wrong : []);
  }
  modes[0].checked = true;
  get('choice').onchange = async () => {
    if (!current()) return;
    editor?.stopPicker?.();
    selected = grading() ? marked : direct;
    get('direct').hidden = grading();
    compare.hidden = !grading();
    update();
    if (!grading() || editor || mounting) return;
    const job = mounting = {};
    compare.textContent = '채점란을 열고 있습니다.';
    try {
      const { clockCompare } = await import('./clock-compare.js');
      if (mounting === job && current()) editor = clockCompare(compare, subject, { changed, current });
    } catch {
      if (mounting !== job || !current()) return;
      modes[0].checked = true;
      selected = direct;
      compare.hidden = true;
      get('direct').hidden = false;
      update();
      status.textContent = '채점란을 불러오지 못했습니다. 연결을 확인하고 다시 눌러 주세요.';
    } finally {
      if (mounting === job) mounting = null;
    }
  };
  if (startWithAnswers) {
    modes[1].checked = true;
    get('choice').onchange();
  }
  get('first').onclick = () => { if (current() && grading() && wrong) choose(wrong.slice(0, limit)); };
  get('last').onclick = () => { if (current() && grading() && wrong) choose(wrong.slice(limit)); };
  sheet.onclick = () => {
    if (!current() || !panel.open || task || sheet.disabled) return;
    const numbers = grading() ? wrong?.slice() : [...direct].sort((a, b) => a - b);
    if (!numbers?.length) return;
    status.textContent = '';
    try {
      printSheet('paper-retry-sheet', 'paper-retry-print',
        root => renderRetrySheet(root, subject, numbers), get('print-help'));
    } catch { status.textContent = '연습표를 만들지 못했습니다. 고른 번호를 확인해 주세요.'; }
  };
  grid.setAttribute('aria-label', subject.name + ' 틀린 문항 번호');
  for (let n = 1; n <= subject.q; n++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = btn.value = String(n);
    btn.setAttribute('aria-label', n + '번');
    btn.onclick = () => {
      if (!current() || btn.hidden) return;
      if (selected.has(n)) selected.delete(n);
      else if (selected.size < limit) selected.add(n);
      update();
    };
    grid.append(btn);
  }
  clear.onclick = () => {
    selected.clear();
    update();
    grid.querySelector('button:not([hidden])')?.focus({ preventScroll:true });
  };
  build.onclick = async () => {
    if (task || !current() || !panel.open || !selected.size) return;
    const job = task = {};
    const active = () => task === job && current() && panel.open;
    const questions = [...selected].sort((a, b) => a - b).map(number => ({ number }));
    build.disabled = true;
    status.textContent = '복습지 편집기를 열고 있습니다.';
    try {
      const [{ openClipSheet }] = await Promise.all([
        import('../js/lib/clip-sheet.js'), style('clip-sheet'), style('clip-print')
      ]);
      if (!active()) return;
      build.disabled = false;
      status.textContent = '';
      build.focus({ preventScroll:true });
      job.close = openClipSheet({ questions, current:active });
      document.getElementById('clip-sheet')?.addEventListener('close', () => {
        if (task === job) task = null;
      }, { once:true });
    } catch {
      if (!active()) return;
      stop();
      status.textContent = '편집기를 열지 못했습니다. 번호는 그대로 두었습니다. 잠시 후 다시 시도해 주세요.';
    }
  };
  const fold = () => {
    if (!panel.open) { stop(); editor?.stopPicker?.(); }
  };
  panel.addEventListener('toggle', fold);
  update();
  return {
    dirty:() => !!(direct.size || marked.size || editor?.dirty() || task),
    answered:() => !!editor?.dirty(),
    destroy() {
      panel.removeEventListener('toggle', fold);
      mounting = wrong = null;
      editor?.destroy();
      editor = null;
      direct.clear();
      marked.clear();
      stop();
    },
  };
}
