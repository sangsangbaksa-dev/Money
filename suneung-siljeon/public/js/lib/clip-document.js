// 편집 중인 PDF와 선택한 부분만 메모리에 둡니다. 파일명과 문서 내용은 주소에 넣지 않습니다.
const base = new URL('../../vendor/pdfjs/', import.meta.url).href;
export const maxBytes = 60 * 1024 * 1024;
export const maxPixels = 36_000_000;

export class ClipError extends Error {}
const invalid = () => new ClipError('PDF를 열지 못했습니다. 다른 문제지 파일을 선택해 주세요.');

export async function readClipPdf(source, job) {
  const linked = source?.kind === 'pdf' && source.buf instanceof ArrayBuffer;
  if (!linked && (!(source instanceof Blob) || !(source.type === 'application/pdf' || /\.pdf$/i.test(source.name)))) {
    throw new ClipError('문제지 PDF 한 개를 선택해 주세요.');
  }
  const size = linked ? source.buf.byteLength : source.size;
  if (!size) throw invalid();
  if (size > maxBytes) throw new ClipError('60MB 이하인 PDF를 선택해 주세요.');
  const lib = await import(base + 'pdf.min.mjs');
  if (job.cancelled) return;
  lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  // PDF.js가 버퍼 소유권을 가져가므로 연결된 원본은 꼭 복사합니다.
  const data = new Uint8Array(linked ? source.buf.slice(0) : await source.arrayBuffer());
  if (job.cancelled) return;
  job.open = lib.getDocument({
    data, isEvalSupported: false, enableXfa: false, cMapPacked: true,
    cMapUrl: base + 'cmaps/', standardFontDataUrl: base + 'standard_fonts/',
    wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/'
  });
  let book;
  try { book = await job.open.promise; }
  catch (error) {
    if (error.name === 'PasswordException') throw new ClipError('암호가 걸린 PDF입니다. 열 수 있는 다른 파일을 선택해 주세요.');
    throw invalid();
  }
  if (job.cancelled) return;
  const allowed = await book.getPermissions();
  if (allowed && (!allowed.includes(lib.PermissionFlag.PRINT) || !allowed.includes(lib.PermissionFlag.COPY))) {
    throw new ClipError('인쇄 또는 복사가 제한된 PDF입니다. 사용 권한이 있는 다른 파일을 선택해 주세요.');
  }
  if (!Number.isInteger(book.numPages) || book.numPages < 1) throw invalid();
  return book;
}

export async function clipPage(book, n, job) {
  if (!Number.isInteger(n) || n < 1 || n > book.numPages) throw new ClipError('쪽 번호를 확인해 주세요.');
  const page = await book.getPage(n);
  if (job.cancelled) return;
  const { width, height } = page.getViewport({ scale: 1 });
  if (![width, height].every(d => Number.isFinite(d) && d > 0) || Math.max(width / height, height / width) > 12) {
    throw new ClipError('이 쪽은 크기를 맞추기 어렵습니다. 다른 쪽을 선택해 주세요.');
  }
  const scale = Math.min(2600 / width, 3200 / height, Math.sqrt(5_500_000 / width / height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new ClipError('메모리가 부족합니다. 다른 탭을 닫고 다시 열어 주세요.');
  job.render = page.render({ canvas, canvasContext: ctx, viewport, background: '#fff' });
  try { await job.render.promise; }
  finally { page.cleanup(); }
  return canvas;
}

// 옆 문제나 답이 딸려 나오지 않도록 화면에 표시한 사각형 안쪽만 읽습니다.
export async function clipJpeg(canvas, rect, remaining) {
  const x = Math.ceil(canvas.width * rect.left), y = Math.ceil(canvas.height * rect.top);
  const w = Math.floor(canvas.width * rect.right) - x, h = Math.floor(canvas.height * rect.bottom) - y;
  if (w < 60 || h < 48) throw new ClipError('선택한 곳이 너무 좁습니다. 문제를 조금 더 크게 잡아 주세요.');
  const scale = Math.min(1, 1780 / w, 2400 / h, Math.sqrt(remaining / w / h));
  const width = Math.floor(w * scale), height = Math.floor(h * scale);
  if (width < 48 || height < 32 || (scale < 0.35 && remaining < 400_000)) throw new ClipError('그림을 더 담으면 흐릿해집니다. 앞에서 담은 큰 영역을 줄여 주세요.');
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  try {
    const ctx = out.getContext('2d', { alpha: false });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, x, y, w, h, 0, 0, width, height);
    const blob = await new Promise(done => out.toBlob(done, 'image/jpeg', 0.96));
    if (!blob) throw new ClipError('그림을 만들지 못했습니다. 더 작은 영역을 선택해 주세요.');
    return { width, height, blob };
  } finally {
    out.width = out.height = 0;
  }
}
