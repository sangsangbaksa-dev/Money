// 직접 받은 위치표로 같은 PDF의 선택 영역을 다시 찾는다. 원본과 인쇄용 그림은 저장하지 않는다.
import { ClipError, maxBytes } from './clip-document.js';

const format = 'suneung-clip-map', version = 1;
const maxSize = 16 * 1024;
const invalid = () => new ClipError('위치표를 확인할 수 없습니다. 저장한 파일을 다시 선택해 주세요.');
const needPdf = () => new ClipError('원본 PDF를 다시 열어 주세요.');
const integer = (n, max) => Number.isSafeInteger(n) && n >= 1 && n <= max;
const isHash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const fields = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

function copyRows(rows) {
  if (!Array.isArray(rows) || !integer(rows.length, 40)) throw invalid();
  const numbers = new Set(), copy = [];
  for (const row of rows) {
    if (!fields(row, ['number', 'page', 'rect'])) throw invalid();
    const { number, page, rect } = row;
    if (!integer(number, 9999) || !Number.isSafeInteger(page) || page < 1 ||
        !fields(rect, ['left', 'top', 'right', 'bottom'])) throw invalid();
    // 한 문항의 지문과 보기가 다른 쪽에 걸쳐 있어도 선택 순서 그대로 둔다.
    if (numbers.has(number) && copy.at(-1).number !== number) throw invalid();
    numbers.add(number);
    if (numbers.size > 25) throw invalid();
    const { left, top, right, bottom } = rect;
    if (![left, top, right, bottom].every(n => Number.isFinite(n) && n >= 0 && n <= 1) ||
        left >= right || top >= bottom) throw invalid();
    copy.push({ number, page, rect: { left, top, right, bottom } });
  }
  return copy;
}

async function sha256(bytes) {
  try {
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
  } catch {
    throw new ClipError('이 브라우저에서는 파일을 확인할 수 없습니다. 다른 브라우저에서 열어 주세요.');
  }
}

async function pdfId(book) {
  let data;
  try { data = await book.getData(); }
  catch { throw needPdf(); }
  if (!(data instanceof Uint8Array) || !integer(data.byteLength, maxBytes)) throw needPdf();
  return sha256(data);
}

function checkPages(book, rows) {
  let pages;
  try { pages = book?.numPages; }
  catch { throw needPdf(); }
  if (!Number.isSafeInteger(pages) || pages < 1) throw needPdf();
  if (rows.some(row => row.page > pages)) throw new ClipError('위치표의 쪽수가 원본 PDF와 맞지 않습니다.');
}

// 파일 손상 확인용이다. 문항 번호와 인쇄 범위는 인쇄 전에 직접 확인한다.
const checksum = payload => sha256(new TextEncoder().encode(JSON.stringify(payload)));

export async function makeClipMap(book, rows) {
  let copy;
  try { copy = copyRows(rows); }
  catch { throw new ClipError('위치표에 담을 문항 번호와 영역을 확인해 주세요.'); }
  checkPages(book, copy);
  const payload = { format, version, pdf: await pdfId(book), rows: copy };
  const text = JSON.stringify({ ...payload, checksum: await checksum(payload) });
  return new Blob([text], { type: 'application/json' });
}

export async function readClipMap(book, file) {
  if (!(file instanceof Blob) || !integer(file.size, maxSize)) {
    throw new ClipError('16KB 이하의 위치표 파일을 선택해 주세요.');
  }
  let text, map;
  try {
    text = await file.text();
    map = JSON.parse(text);
  } catch { throw invalid(); }
  if (!fields(map, ['format', 'version', 'pdf', 'rows', 'checksum']) || map.format !== format ||
      !isHash(map.pdf) || !isHash(map.checksum)) throw invalid();
  if (map.version !== version) throw new ClipError('지원하지 않는 위치표 버전입니다.');
  const rows = copyRows(map.rows);
  const payload = { format, version, pdf: map.pdf, rows };
  // 중복 키나 덧붙인 내용도 허용하지 않고 앱이 저장한 형식만 읽는다.
  if (text !== JSON.stringify({ ...payload, checksum: map.checksum }) || map.checksum !== await checksum(payload)) {
    throw invalid();
  }
  if (map.pdf !== await pdfId(book)) throw new ClipError('다른 PDF의 위치표입니다. 처음 사용한 PDF를 열어 주세요.');
  checkPages(book, rows);
  return rows;
}
