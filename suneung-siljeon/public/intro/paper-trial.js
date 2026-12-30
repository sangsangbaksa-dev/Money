// PDF는 연습 중인 창에서만 엽니다. 계정과 저장소는 연결하지 않습니다.
import { trialAnswers } from './paper-trial-flow.js';

const $ = id => document.getElementById(id);
const base = new URL('../vendor/pdfjs/', import.meta.url).href;
const start = $('start'), work = $('work'), sheet = $('sheet'), file = $('file');
// 직접 선택한 PDF에는 예시 정답을 적용하지 않습니다. 예시를 누른 경우에만 앱에 포함된 원본을 대조합니다.
const example = Symbol('수학 예시');
const answers = trialAnswers($('answers'), $('review'), jump, clipMisses);
let book, sample, activeTask, pending, image, closeClip, page = 1, zoom = 100;

function notice(text, busy = false) {
  $('message').textContent = text;
  $('cancel').hidden = !busy;
  $('notice').hidden = !text;
  start.inert = work.inert = busy;
  if (busy) $('cancel').focus({ preventScroll: true });
  else if (text) $('notice').scrollIntoView({ block: 'nearest' });
}
function release(job) {
  if (!job) return;
  clearTimeout(job.timer);
  job.request?.abort();
  job.render?.cancel();
  job.open?.destroy().catch(() => {});
}
function cancel() {
  const job = pending;
  pending = null;
  release(job);
  notice('');
  if (book) $('page').value = String(page);
  job?.focus?.focus({ preventScroll: true });
}
function close() {
  closeClip?.();
  closeClip = null;
  cancel();
  activeTask?.destroy().catch(() => {});
  activeTask = null;
  image = null;
  book = sample = null;
  sheet.replaceChildren();
  answers.clear();
  $('page').value = file.value = '';
  $('pages').textContent = '';
  work.hidden = true;
  start.hidden = false;
}

// 사용자가 원문 인쇄를 선택한 경우에만 편집기와 출력 서식을 불러온다.
const styles = new Map();
function clipStyle(name) {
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

async function clipMisses(button, questions) {
  if (!book || pending || !button.isConnected || $('clip-sheet')) return;
  const doc = book, job = pending = { focus: button };
  // 새 결과가 그려지면 버튼도 교체된다. 이전 채점 결과로 편집기를 열지 않는다.
  const current = () => book === doc && button.isConnected && !work.hidden;
  work.inert = true;
  job.timer = setTimeout(() => notice('오답 시험지를 준비하고 있습니다.', true), 300);
  try {
    const [bytes, {openClipSheet}] = await Promise.all([
      doc.getData(), import('../js/lib/clip-sheet.js'), clipStyle('clip-sheet'), clipStyle('clip-print')
    ]);
    if (pending !== job) return;
    if (!current()) return cancel();
    if (!bytes?.byteLength) throw Error();
    clearTimeout(job.timer);
    notice('');
    button.focus({preventScroll:true});
    const paper = {kind:'pdf', buf:new Uint8Array(bytes).buffer};
    const end = closeClip = openClipSheet({mode:'study', questions, paper, current});
    $('clip-sheet')?.addEventListener('close', () => {
      if (closeClip === end) closeClip = null;
    }, {once:true});
    pending = null;
  } catch {
    if (pending !== job) return;
    cancel();
    if (current()) notice('오답 시험지를 열지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
}

// 원본 해상도를 유지하되 현재 화면 크기에 맞춰 축소합니다. 작은 화면의 가는 글씨도 남습니다.
function paint() {
  const canvas = sheet.firstElementChild;
  if (!image || !canvas || !sheet.clientWidth) return;
  const width = Math.min(image.width, Math.round(sheet.clientWidth * zoom / 100 * devicePixelRatio));
  if (canvas.width === width && canvas.height === Math.round(width * image.height / image.width)) return;
  canvas.width = width;
  canvas.height = Math.max(1, Math.round(width * image.height / image.width));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, canvas.height);
}
if ('ResizeObserver' in window) new ResizeObserver(paint).observe(sheet);
function scale(level) {
  const old = zoom, x = sheet.scrollLeft + sheet.clientWidth / 2, y = sheet.scrollTop;
  zoom = Math.max(100, Math.min(300, level));
  sheet.firstElementChild.style.width = zoom + '%';
  paint();
  sheet.scrollTo(x * zoom / old - sheet.clientWidth / 2, y * zoom / old);
  $('fit').textContent = zoom + '%';
  $('smaller').disabled = zoom === 100;
  $('larger').disabled = zoom === 300;
}

function position() {
  $('page').value = String(page);
  $('pages').textContent = '/ ' + book.numPages;
  $('prev').disabled = page === 1;
  $('next').disabled = page === book.numPages;
  $('page').disabled = $('move').disabled = book.numPages === 1;
  $('jump').hidden = !!sample;
  if ($('example-page')) {
    $('example-page').hidden = !sample;
    $('example-page').textContent = sample ? page + ' / ' + book.numPages + '쪽' : '';
  }
  answers.onPage(page);
}

async function openFile(job, pdf) {
  if (pdf === example) {
    job.request = new AbortController();
    const [response, bank] = await Promise.all([
      fetch('handouts/math-practice.pdf', { signal: job.request.signal, credentials: 'omit',
        integrity: 'sha256-qVEPwFGuE0fp6Z7pL/pgJj2ZBCFE/qP/3rWtXzfEPcM=' }),
      import('./practice-items.js')
    ]);
    if (job !== pending) return;
    if (!response.ok) throw Error();
    job.sample = bank.practiceItems;
    if (!job.sample || ![1,2].every(page => job.sample.filter(q => q.page === page).length === 3)) throw Error();
    pdf = response;
  }
  const lib = await import(base + 'pdf.min.mjs');
  if (job !== pending) return;
  lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  const data = new Uint8Array(await pdf.arrayBuffer());
  if (job !== pending) return;
  job.open = lib.getDocument({
    data, isEvalSupported: false, enableXfa: false, cMapPacked: true,
    cMapUrl: base + 'cmaps/', standardFontDataUrl: base + 'standard_fonts/',
    wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/'
  });
  return job.open.promise;
}

// 새 쪽이 실제로 그려지기 전에 화면을 비우면 취소하거나 실패했을 때 이전 답안을 잃게 됩니다.
async function render(n, pdf = null) {
  if (pending) return;
  const job = { focus: document.activeElement };
  pending = job;
  notice('');
  start.inert = work.inert = true;
  job.timer = setTimeout(() => notice(pdf ? '문제지를 열고 있습니다.' : n + '쪽을 불러오고 있습니다.', true), 300);
  try {
    const doc = pdf ? await openFile(job, pdf) : book;
    if (job !== pending) return;
    const part = await doc.getPage(n);
    if (job !== pending) return;
    const canvas = document.createElement('canvas');
    const { width, height } = part.getViewport({ scale: 1 });
    const ratio = Math.min(1900 / width, 4000 / height, Math.sqrt(4200000 / (width * height)));
    const viewport = part.getViewport({ scale: ratio });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    if (!canvas.width || !canvas.height) throw Error();
    job.render = part.render({ canvasContext: canvas.getContext('2d'), viewport });
    await job.render.promise;
    if (job !== pending) return;
    part.cleanup();
    clearTimeout(job.timer);
    notice('');
    if (pdf) {
      activeTask?.destroy().catch(() => {});
      activeTask = job.open;
      book = doc;
      sample = job.sample;
      work.querySelector('h1').textContent = sample ? '공통수학 예시' : '문제지 연습';
      start.hidden = true;
      work.hidden = false;
    }
    page = n;
    if (sample || pdf) answers.reset(sample?.filter(q => q.page === page));
    position();
    image = canvas;
    const visible = document.createElement('canvas');
    visible.width = 0;
    visible.setAttribute('aria-label', '문제지 ' + n + '쪽');
    sheet.replaceChildren(visible);
    scale(pdf ? 100 : zoom);
    sheet.scrollTo(0, 0);
    pending = null;
    if (pdf || sample) {
      work.querySelector('h1').focus({ preventScroll: true });
      work.scrollIntoView({ block: 'start' });
    } else {
      if (job.focus?.isConnected && !job.focus.disabled && !job.focus.hidden) job.focus.focus({ preventScroll: true });
      else sheet.focus({ preventScroll: true });
      $('paper').scrollIntoView({ block: 'nearest' });
    }
  } catch (error) {
    if (job !== pending) return;
    cancel();
    if (book) position();
    notice(error?.name === 'PasswordException' ? '암호가 없는 문제지를 선택해 주세요.' :
      pdf === example ? '수학 예시를 불러오지 못했습니다. 인터넷에 연결한 뒤 다시 시도해 주세요.' :
      pdf ? 'PDF를 열 수 없습니다. 파일을 확인하고 다시 선택해 주세요.' : '이 쪽을 표시할 수 없습니다. 다른 쪽을 선택해 주세요.');
  }
}
function jump(n) {
  if (!book || pending) return;
  if (!Number.isInteger(n) || n < 1 || n > book.numPages) {
    notice('1부터 ' + book.numPages + '까지의 쪽 번호를 입력해 주세요.');
    $('page').select();
  } else if (n !== page) render(n);
  else { notice(''); position(); }
}
function choose(files) {
  if (!files.length || pending) return;
  const pdf = files[0];
  if (files.length !== 1 || !(pdf.type === 'application/pdf' || /\.pdf$/i.test(pdf.name))) {
    return notice('문제지 PDF 한 개를 선택해 주세요.');
  }
  if (pdf.size > 60 * 1024 * 1024) return notice('60MB 이하의 PDF를 선택해 주세요.');
  if (!pdf.size) return notice('빈 파일입니다. 다른 PDF를 선택해 주세요.');
  if (answers.started() && !confirm('파일을 바꾸면 지금까지 입력한 답이 사라집니다. 다른 문제지를 열까요?')) return;
  render(1, pdf);
}

$('choose').disabled = false;
if ($('example')) {
  $('example').disabled = false;
  $('example').onclick = () => { if (!book && !pending) render(1, example); };
}
// 잘못된 파일이나 쪽 번호를 알린 뒤 이전 문제를 계속 풀 때는 안내를 거둡니다.
function resume() {
  if (!pending && !$('notice').hidden) notice('');
}
$('answers').addEventListener('click', resume, true);
work.addEventListener('input', resume);
$('answers').addEventListener('focusin', () => { if (book) $('page').value = String(page); });
$('choose').onclick = $('change').onclick = () => file.click();
file.onchange = () => { choose([...file.files]); file.value = ''; };
$('cancel').onclick = cancel;
$('close').onclick = () => {
  if (answers.started() && !confirm('연습을 끝내면 답안이 사라집니다. 종료할까요?')) return;
  close();
  start.querySelector('h1').focus();
};
$('prev').onclick = () => jump(page - 1);
$('next').onclick = () => jump(page + 1);
$('jump').onsubmit = e => {
  e.preventDefault();
  const value = $('page').value.trim();
  jump(/^\d+$/.test(value) ? Number(value) : 0);
};
$('larger').onclick = () => scale(zoom + 50);
$('smaller').onclick = () => scale(zoom - 50);
$('fit').onclick = () => scale(100);
const drop = $('drop');
document.addEventListener('dragover', e => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  drop.classList.toggle('over', drop.contains(e.target));
});
document.addEventListener('dragleave', () => drop.classList.remove('over'));
document.addEventListener('drop', e => {
  e.preventDefault();
  drop.classList.remove('over');
  if (drop.contains(e.target)) choose([...e.dataTransfer.files]);
});
addEventListener('pagehide', close);
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
  if (e.data?.type === 'md-update-ready') e.ports?.[0]?.postMessage(!book && !pending);
});
