import { cutRow } from './clip-ui.js';
import { ClipError, maxPixels } from './clip-document.js';

// 새 시험의 순서는 호출자가 넘긴 번호 순서입니다. 자유 선택일 때만 처음 담은 순서를 따릅니다.
export function clipBasket(dialog, questions, { changed, label }) {
  const at = id => dialog.querySelector('#clip-' + id);
  const list = at('list'), fixed = questions.map(q => q.number), predefined = fixed.length > 0;
  const items = [];
  let removed;
  const numbers = () => [...new Set(items.map(x => x.number))];
  const missing = () => fixed.filter(n => !items.some(x => x.number === n));
  const pixels = () => items.reduce((sum, item) => sum + item.width * item.height, 0);
  const ordered = () => (predefined ? fixed : numbers()).flatMap(n => items.filter(x => x.number === n));
  const ready = () => items.length > 0 && !missing().length;
  function dropUndo() {
    if (removed) URL.revokeObjectURL(removed.item.url);
    removed = null;
  }
  function draw() {
    const done = numbers().length, todo = missing(), repeats = new Map();
    at('count').textContent = predefined ? done + ' / ' + fixed.length + '문제' : '담은 문제 ' + done + '개';
    at('restore').hidden = !removed;
    at('review').disabled = !ready();
    if (predefined) {
      at('many').hidden = todo.length < 2;
      at('many').textContent = '남은 ' + todo.length + '문제 같이 찾기';
    }
    at('many-status').textContent = '';
    at('map-save').disabled = !items.length;
    at('map-status').textContent = '';
    at('todo').textContent = todo.length ? '남은 문제 ' + todo.slice(0, 4).join(', ') + '번' + (todo.length > 4 ? ' 외 ' + (todo.length - 4) + '개' : '')
      : items.length ? '선택한 영역 ' + items.length + '개' : '25문제까지 담을 수 있습니다.';
    list.replaceChildren();
    for (const item of ordered()) {
      const count = (repeats.get(item.number) || 0) + 1;
      repeats.set(item.number, count);
      list.append(cutRow(item, count, () => {
        const index = items.indexOf(item);
        if (index < 0) return;
        dropUndo();
        removed = { item, index };
        items.splice(index, 1);
        draw();
        at('restore').focus({ preventScroll: true });
      }));
    }
    if (predefined) for (const el of at('question').options) {
      const n = +el.value;
      el.textContent = label(n) + (todo.includes(n) ? '' : ' · 담음');
    }
    changed();
  }
  at('restore').onclick = () => {
    if (!removed) return;
    items.splice(removed.index, 0, removed.item);
    removed = null;
    draw();
    list.querySelector('button')?.focus({ preventScroll: true });
  };
  function allowance(number) {
    if (!Number.isInteger(number) || number < 1 || number > 9999 || (predefined && !fixed.includes(number))) {
      throw new ClipError('원문 번호를 1부터 9999 사이로 입력해 주세요.');
    }
    if (!numbers().includes(number) && numbers().length === 25) throw new ClipError('한 시험지에 25문제까지 담을 수 있습니다.');
    const reserve = missing().filter(n => n !== number).length;
    if (items.length + reserve >= 40) throw new ClipError(reserve
      ? '아직 담지 않은 문제를 먼저 선택해 주세요. 한 시험지에 40곳까지 담을 수 있습니다.'
      : '한 시험지에 40곳까지 담을 수 있습니다.');
    return Math.floor((maxPixels - pixels()) / (reserve + 1));
  }
  const positions = () => ordered().map(({ number, page, rect }) => ({ number, page, rect }));
  // 한 번호에 지문과 여러 문항이 묶여 있을 수 있어 이미 담은 번호는 통째로 보존합니다.
  function plan(rows) {
    const existing = numbers(), requested = [...new Set(rows.map(r => r.number))];
    const needed = (predefined ? missing() : requested.filter(n => !existing.includes(n))).filter(n => requested.includes(n));
    const fresh = needed.flatMap(n => rows.filter(r => r.number === n));
    if (!fresh.length) throw new ClipError(predefined
      ? '위치표에 남은 문제와 일치하는 번호가 없습니다.' : '위치표의 번호가 모두 담겨 있습니다.');
    const reserve = missing().length - (predefined ? needed.length : 0);
    if (existing.length + needed.length > 25 || items.length + fresh.length + reserve > 40) {
      throw new ClipError('모두 담으면 한도를 넘습니다. 한 시험지에 25문제, 40곳까지 담을 수 있습니다.');
    }
    return { rows: fresh, count: needed.length, skipped: requested.length - needed.length, reserve, room: maxPixels - pixels() };
  }
  // 모든 그림이 준비된 뒤에만 목록과 직전 삭제 내역을 바꿉니다.
  function append(batch) {
    const group = [];
    try {
      for (const { number, page, rect, image: { width, height, blob } } of batch) {
        group.push({ number, page, rect, width, height, url: URL.createObjectURL(blob) });
      }
    } catch (err) {
      for (const item of group) URL.revokeObjectURL(item.url);
      throw err;
    }
    dropUndo();
    items.push(...group);
    draw();
    list.scrollTop = list.scrollHeight;
  }
  function dispose() {
    dropUndo();
    for (const item of items) URL.revokeObjectURL(item.url);
    list.replaceChildren();
    items.length = 0;
  }
  draw();
  return { append, positions, plan, allowance, ready, ordered, missing, dispose, empty: () => !items.length };
}
