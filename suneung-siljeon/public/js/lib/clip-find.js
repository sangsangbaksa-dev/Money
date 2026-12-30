import { ClipError } from './clip-document.js';

const integer = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
function rectangle(index, number) {
  const rect = index?.rects.get(number);
  if (rect && rect.left >= 0 && rect.right <= 1 && rect.top >= 0 && rect.bottom <= 1 &&
      rect.left < rect.right && rect.top < rect.bottom) return { ...rect };
}

// 오래 남기는 것은 좌표뿐입니다. 스캔본이나 모호한 번호는 사람이 직접 선택합니다.
export function clipFinder(getBook) {
  // 편집 취소와 PDF 스트림 종료는 따로 처리합니다. 한 쪽을 이미 읽고 있다면
  // 같은 쪽을 찾는 요청은 공유하고, 끝나기 전에 파일을 닫지 않습니다.
  const running = new Set();
  let indices = new WeakMap();
  async function read(book, page) {
    const source = await book.getPage(page);
    if (getBook() !== book) return;
    const { questionIndex } = await import('./clip-locate.js');
    if (getBook() === book) return questionIndex(source);
  }
  function index(book, page) {
    if (!indices.has(book)) indices.set(book, new Map());
    const cache = indices.get(book);
    if (cache.has(page)) return cache.get(page);
    const task = read(book, page).then(result => {
      if (result) cache.set(page, result);
      return result;
    }).finally(() => {
      running.delete(task);
      if (cache.get(page) === task) cache.delete(page);
    });
    running.add(task);
    cache.set(page, task);
    return task;
  }
  async function drain() {
    indices = new WeakMap();
    await Promise.allSettled([...running]);
  }
  function request(job) {
    const book = getBook(), cache = indices;
    return { book, stopped: () => job?.cancelled || !book || getBook() !== book || cache !== indices };
  }

  async function locate(page, number, job) {
    const { book, stopped } = request(job);
    if (stopped()) return;
    const rect = rectangle(await index(book, page), number);
    if (!stopped() && rect) return { page, rect };
  }

  async function find(number, page, known, job) {
    const { book, stopped } = request(job);
    if (stopped()) return;
    const count = book.numPages;
    const single = !!known || count > 32;
    let match;
    for (let i = 0; i < (single ? 1 : count); i++) {
      if (stopped()) return;
      const found = await locate(single ? known || page : i + 1, number, job);
      if (stopped()) return;
      if (!found) continue;
      if (match) throw new ClipError('같은 번호가 다른 쪽에도 있습니다. 원하는 쪽을 열고 직접 범위를 선택해 주세요.');
      match = found;
    }
    if (!match) throw new ClipError((single ? '이 쪽에서 ' : '') + number + '번 범위를 구분하기 어렵습니다. 원문에서 대각선 양 끝을 눌러 주세요.');
    return match;
  }

  // 번호마다 파일 전체를 읽지 않는다. 필요한 쪽만 한 장씩 읽고 입력 순서대로 돌려준다.
  async function many(questions, page, job) {
    const { book, stopped } = request(job);
    if (stopped()) return;
    const count = book.numPages;
    if (!Number.isSafeInteger(count) || count < 1) throw new ClipError('문제지 PDF를 다시 열어 주세요.');
    if (!Array.isArray(questions) || !integer(questions.length, 25)) throw new ClipError('1~25문제를 선택해 주세요.');
    const targets = new Map(), selected = new Map();
    let limited = false;
    function need(n, item) {
      if (!integer(n, count)) return;
      if (!targets.has(n)) targets.set(n, []);
      targets.get(n).push(item);
    }
    for (const q of questions) {
      const number = q?.number;
      if (!integer(number, 9999) || selected.has(number)) throw new ClipError('문항 번호가 맞는지 확인해 주세요.');
      const item = { number };
      selected.set(number, item);
      if (q.page != null) need(q.page, item);
      else if (count > 32) { limited = true; need(page, item); }
      else for (let n = 1; n <= count; n++) need(n, item);
    }
    for (const [n, list] of targets) {
      if (stopped()) return;
      let result;
      try { result = await index(book, n); }
      catch { /* 읽지 못한 쪽에 같은 번호가 있을 수도 있다. */ }
      if (stopped()) return;
      for (const item of list) {
        const { number } = item;
        if (!result || result.groups.some(([a,b]) => a <= number && number <= b)) {
          item.uncertain = true;
        } else if (result.seen.has(number)) {
          const rect = rectangle(result, number);
          if (!rect || item.row) item.uncertain = true;
          else item.row = { number, page:n, rect };
        }
      }
    }
    const rows = [], skipped = [];
    for (const item of selected.values()) {
      if (item.row && !item.uncertain) rows.push(item.row);
      else skipped.push(item.number);
    }
    if (!stopped()) return { rows, skipped, limited };
  }
  return { find, locate, many, drain };
}
