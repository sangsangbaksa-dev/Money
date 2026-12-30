// 직접 채점한 문항 번호만 현재 종료 화면에 둔다. 편집기는 PDF를 직접 고르게 한다.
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

export function clockReview(host, subject, current) {
  const panel = host.closest('details'), limit = Math.min(25, subject.q);
  host.innerHTML = `
    <p>직접 채점한 뒤 틀린 번호를 고르세요. 문제지 PDF는 이 기기에서만 열립니다.</p>
    <div class="clock-selection">
      <span id="clock-count" role="status"></span>
      <button type="button" id="clock-clear" class="text">모두 해제</button>
    </div>
    <div id="clock-numbers" role="group"></div>
    <button id="clock-build" type="button" aria-haspopup="dialog">PDF로 복습지 만들기</button>
    <p id="clock-message" role="status"></p>`;
  const get = name => host.querySelector('#clock-' + name);
  const grid = get('numbers'), clear = get('clear'), build = get('build'), status = get('message');
  const selected = new Set();
  let task;
  function stop() {
    const previous = task;
    task = null;
    previous?.close?.();
    status.textContent = '';
    build.disabled = !selected.size;
  }
  function update() {
    stop();
    get('count').textContent = selected.size + '개 선택 · 최대 ' + limit + '개';
    clear.disabled = !selected.size;
    for (const btn of grid.children) {
      const pressed = selected.has(Number(btn.value));
      btn.setAttribute('aria-pressed', String(pressed));
      btn.disabled = !pressed && selected.size >= limit;
    }
  }
  grid.setAttribute('aria-label', subject.name + ' 틀린 문항 번호');
  for (let n = 1; n <= subject.q; n++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = btn.value = String(n);
    btn.setAttribute('aria-label', n + '번');
    btn.onclick = () => {
      if (!current()) return;
      if (selected.has(n)) selected.delete(n);
      else if (selected.size < limit) selected.add(n);
      update();
    };
    grid.append(btn);
  }
  clear.onclick = () => {
    selected.clear();
    update();
    grid.firstElementChild.focus({ preventScroll:true });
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
  const fold = () => { if (!panel.open) stop(); };
  panel.addEventListener('toggle', fold);
  update();
  return () => {
    panel.removeEventListener('toggle', fold);
    selected.clear();
    stop();
  };
}
