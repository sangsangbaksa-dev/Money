import { SUBJECTS28 } from '../js/domain/data.js';
import { preparePdfKey } from '../js/exam/local-key.js';
import { ClipError, readClipPdf } from '../js/lib/clip-document.js';

// 문서의 원문, 파일명, PDF.js 오류는 화면으로 넘기지 않는다.
class ClockKeyError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ClockKeyError';
  }
}
// PDF.js의 텍스트 스트림은 취소 사유로 Error 인스턴스를 요구한다.
const abort = () => Object.assign(new Error('정답표 읽기를 취소했습니다.'), { name:'AbortError' });
const tooLarge = '한 쪽에 글자가 너무 많습니다. 정답표만 있는 쪽을 선택해 주세요.';
const incomplete = '빠진 문항이 있습니다. 모든 문항의 정답이 한 쪽에 있는지 확인해 주세요.';
const wrongSubject = '선택한 과목과 다른 정답표입니다. 과목과 쪽 번호를 확인해 주세요.';

function fileError(error) {
  if (error instanceof ClipError) {
    if (error.message.startsWith('60MB')) return '60MB 이하인 정답표 PDF를 선택해 주세요.';
    if (error.message.startsWith('암호')) return '암호가 걸린 PDF입니다. 다른 정답표를 선택해 주세요.';
    if (error.message.startsWith('인쇄')) return '인쇄 또는 복사가 제한된 PDF입니다. 사용 가능한 다른 파일을 선택해 주세요.';
    if (error.message.startsWith('문제지 PDF')) return '정답표 PDF 한 개를 선택해 주세요.';
  }
  return '정답표 PDF를 열지 못했습니다. 파일을 확인한 뒤 다시 선택해 주세요.';
}

function tableError(reason) {
  if (/이 쪽의 과목|없는 문항 번호/.test(reason)) return wrongSubject;
  if (/단답형 번호/.test(reason)) return '수학 단답형 번호가 다릅니다. 시험지에 맞는 단답형 위치를 선택해 주세요.';
  if (/같은 문항 번호/.test(reason)) return '문항 번호가 중복됩니다. 한 과목과 한 문형만 있는 쪽을 선택해 주세요.';
  if (/배점/.test(reason)) return '정답과 배점을 구분하기 어렵습니다. 다른 쪽을 선택하거나 직접 입력해 주세요.';
  if (/글자가 너무/.test(reason)) return tooLarge;
  if (/충분히/.test(reason)) return incomplete;
  if (/읽을 수 있는 정답표/.test(reason)) return '글자를 읽지 못했습니다. 글자를 선택할 수 있는 정답표 PDF를 사용해 주세요.';
  if (/답의 범위/.test(reason)) return '답의 범위가 맞지 않습니다. 과목과 단답형 번호를 확인해 주세요.';
  return '문항 번호와 정답을 짝짓기 어렵습니다. 복수 정답이나 빈칸이 있는지 확인해 주세요.';
}

function answersFor(items, spec, other) {
  if (!Object.values(SUBJECTS28).some(s => s.name === spec?.name && s.q === spec.q)) {
    throw new ClockKeyError(wrongSubject);
  }
  const result = preparePdfKey(items, { spec, title:spec.name, other });
  if (result.error) throw new ClockKeyError(tableError(result.error));
  const { rows, subject, form } = result;
  if (subject && subject !== spec.name) throw new ClockKeyError(wrongSubject);
  if (!['', '홀수형', '짝수형'].includes(form)) throw new ClockKeyError('정답표의 문형을 확인해 주세요.');
  if (result.missing.length || rows.length !== spec.q || rows.some((r, i) => r.n !== i + 1)) {
    throw new ClockKeyError(incomplete);
  }
  return { answers:rows.map(r => r.answer), subject, form };
}

// 파일 읽기나 워커의 응답이 지연돼도 취소한 요청은 바로 끝낸다.
function request() {
  let stop;
  const cancelled = new Promise((_, reject) => { stop = () => reject(abort()); });
  return { stop, wait:work => Promise.race([work, cancelled]) };
}

function cleanup(fn) {
  try { Promise.resolve(fn()).catch(() => {}); } catch {}
}

function cancelStream(task) {
  const reader = task?.reader;
  if (reader) {
    task.reader = null;
    cleanup(() => reader.cancel(abort()));
  }
}

async function textItems(page, task) {
  const reader = task.reader = page.streamTextContent().getReader();
  const items = [];
  let chars = 0;
  try {
    for (;;) {
      const { done, value } = await task.wait(reader.read());
      if (done) {
        task.reader = null;
        return items;
      }
      for (const part of value.items) {
        chars += part.str?.length || 0;
        if (items.length >= 8000 || chars > 32000 || part.str?.length > 4096) throw new ClockKeyError(tooLarge);
        items.push(part);
      }
    }
  } finally {
    cancelStream(task);
    cleanup(() => reader.releaseLock());
  }
}

export function openKeyPdf(file) {
  const job = { cancelled:false }, opening = request();
  let book, active;
  function closeBook() {
    const owner = job.open || book?.loadingTask || book;
    job.open = book = null;
    if (owner) cleanup(() => owner.destroy());
  }
  const pages = opening.wait(readClipPdf(file instanceof Blob ? file : null, job)).then(pdf => {
    if (job.cancelled) throw abort();
    book = pdf;
    return book.numPages;
  }).catch(error => {
    closeBook();
    if (job.cancelled) throw abort();
    throw new ClockKeyError(fileError(error));
  });
  // 선택 직후 창을 닫아도 아직 연결되지 않은 pages의 거절이 전역에 남지 않는다.
  pages.catch(() => {});

  function stopRead() {
    if (!active) return;
    active.stop();
    cancelStream(active);
    active = null;
  }
  async function read(number, spec, other) {
    if (job.cancelled) throw abort();
    stopRead();
    const task = active = request();
    let page;
    try {
      const total = await task.wait(pages);
      if (active !== task) throw abort();
      if (!Number.isInteger(number) || number < 1 || number > total) throw new ClockKeyError('쪽 번호를 확인해 주세요.');
      page = await task.wait(book.getPage(number));
      if (active !== task) throw abort();
      const items = await textItems(page, task);
      if (active !== task) throw abort();
      return answersFor(items, spec, other);
    } catch (error) {
      if (active !== task) throw abort();
      if (error instanceof ClockKeyError) throw error;
      throw new ClockKeyError('이 쪽의 정답을 읽지 못했습니다. 다른 쪽을 선택하거나 직접 입력해 주세요.');
    } finally {
      if (page) cleanup(() => page.cleanup());
      if (active === task) active = null;
    }
  }
  function destroy() {
    if (job.cancelled) return;
    job.cancelled = true;
    stopRead();
    opening.stop();
    closeBook();
  }
  return { pages, read, destroy };
}
