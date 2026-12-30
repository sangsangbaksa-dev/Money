import { ClipError } from './clip-document.js';

// 오래 남기는 것은 좌표뿐입니다. 스캔본이나 모호한 번호는 사람이 직접 선택합니다.
export function clipFinder(getBook) {
  // 편집 취소와 PDF 스트림 종료는 따로 처리합니다. 한 쪽을 이미 읽고 있다면
  // 같은 쪽을 찾는 요청은 공유하고, 끝나기 전에 파일을 닫지 않습니다.
  const indices = new Map(), running = new Map();
  async function read(page) {
    const source = await getBook().getPage(page);
    if (!getBook()) return;
    const { locateQuestions } = await import('./clip-locate.js');
    if (!getBook()) return;
    const result = await locateQuestions(source);
    if (getBook()) indices.set(page, result);
  }
  async function drain() {
    indices.clear();
    await Promise.allSettled([...running.values()]);
    indices.clear();
    running.clear();
  }
  const cancelled = job => job.cancelled || !getBook();

  async function locate(page, number, job) {
    if (!indices.has(page)) {
      if (cancelled(job)) return;
      if (!running.has(page)) running.set(page, read(page).finally(() => running.delete(page)));
      await running.get(page);
      if (cancelled(job)) return;
    }
    const rect = indices.get(page)?.get(number);
    if (rect && rect.left >= 0 && rect.right <= 1 && rect.top >= 0 && rect.bottom <= 1 &&
        rect.left < rect.right && rect.top < rect.bottom) return { page, rect };
  }

  async function find(number, page, known, job) {
    const count = getBook().numPages;
    const single = !!known || count > 32;
    let match;
    for (let i = 0; i < (single ? 1 : count); i++) {
      if (cancelled(job)) return;
      const found = await locate(single ? known || page : i + 1, number, job);
      if (!found) continue;
      if (match) throw new ClipError('같은 번호가 다른 쪽에도 있습니다. 원하는 쪽을 열고 직접 범위를 선택해 주세요.');
      match = found;
    }
    if (!match) throw new ClipError((single ? '이 쪽에서 ' : '') + number + '번 범위를 구분하기 어렵습니다. 원문에서 대각선 양 끝을 눌러 주세요.');
    return match;
  }
  return { find, locate, drain };
}
