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
  function add(number, page, { width, height, blob }) {
    dropUndo();
    items.push({ number, page, width, height, url: URL.createObjectURL(blob) });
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
  return { draw, add, allowance, ready, ordered, missing, dispose, empty: () => !items.length };
}
