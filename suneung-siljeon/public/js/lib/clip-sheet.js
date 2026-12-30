import { clipFinder } from './clip-find.js';
import { clipSurface } from './clip-surface.js';
import { clipDialog } from './clip-ui.js';
import { regionPicker } from './clip-select.js';
import { clipActions } from './clip-batch.js';
import { clipBasket } from './clip-basket.js';
import { readClipPdf, clipJpeg, clipPage, ClipError } from './clip-document.js';

const integer = (n, max) => Number.isInteger(n) && n > 0 && n <= max;
const parse = text => /^\d{1,5}$/.test(text.trim()) ? Number(text) : NaN;
const destroy = task => { try { task?.destroy().catch(() => {}); } catch {} };

// 연결된 시험은 원문 번호와 쪽만 사용합니다. 답·점수·이름은 편집기로 가져오지 않습니다.
export function openClipSheet({ mode = 'study', questions = [], paper, file, personal, personalFirst = false, example, current = () => true } = {}) {
  if (!['study', 'class'].includes(mode) || !Array.isArray(questions) || questions.length > 25 ||
      (mode === 'class' && !questions.length) || questions.some(q => !integer(q?.number, 9999) ||
        (q.page != null && !integer(q.page, 99999))) || new Set(questions.map(q => q.number)).size !== questions.length) {
    throw new ClipError('한 시험지에 서로 다른 원문을 25문제까지 선택할 수 있습니다.');
  }
  if (document.querySelector('#clip-sheet') || !current()) throw new ClipError('이미 열려 있는 편집기를 확인해 주세요.');
  const linked = !!paper, fixed = !!questions.length, dialog = clipDialog(mode, fixed);
  const el = id => dialog.querySelector('#clip-' + id);
  if (mode === 'class' && personal?.length) el('heading').textContent = '재시험지와 개인 복습지';
  const question = el('question'), input = el('page-no');
  const pages = new Map(questions.map(q => [q.number, q.page]));
  const label = n => n + '번' + (pages.get(n) ? ' · ' + pages.get(n) + '쪽' : '');
  for (const n of pages.keys()) question.add(new Option(label(n), n));
  const tab = document.activeElement;
  const clean = new AbortController();
  let alive = true, state = 'gate', last = 'gate', book, page, active, pending, preview, leaving, observer;
  const finder = clipFinder(() => book);
  const surface = clipSurface(el('zone'));
  const picker = regionPicker(dialog, rect => { el('add').disabled = !rect; });
  const basket = clipBasket(dialog, questions, { label, changed() { message(''); } });
  const live = () => {
    if (!alive) return false;
    if (!dialog.isConnected || !current()) { close(); return false; }
    return true;
  };
  function message(text) {
    el('note').textContent = text;
    el('note').hidden = !text;
  }
  function show(screen) {
    for (const key of ['gate', 'edit', 'proof', 'output', 'leave']) el(key).hidden = screen !== key;
    el('close').hidden = screen === 'leave';
    state = screen;
    message('');
    dialog.scrollTop = 0;
  }
  function stop() {
    const job = pending;
    if (!job) return;
    job.cancelled = true;
    job.render?.cancel();
    destroy(job.open);
    complete(job);
    if (page) { input.value = page; if (fixed) question.value = active; }
  }
  function disposePreview() {
    preview?.();
    preview = null;
    el('preview').replaceChildren();
  }
  function close() {
    if (!alive) return;
    alive = false;
    observer?.disconnect();
    clean.abort();
    stop();
    disposePreview();
    actions.dispose();
    basket.dispose();
    const doc = book;
    book = paper = file = null;
    finder.drain().then(() => destroy(doc?.loadingTask ?? doc));
    surface.dispose();
    el('page').width = 0;
    dialog.close();
    dialog.remove();
    document.body.classList.remove('clip-active');
    if (tab?.isConnected) tab.focus({ preventScroll: true });
  }
  function stay() {
    show(last);
    (leaving?.isConnected && !leaving.disabled ? leaving : el('close')).focus({ preventScroll: true });
  }
  function askToClose() {
    if (state === 'leave') { stay(); return; }
    stop();
    if (state !== 'proof' && basket.empty() && (!picker.value() || picker.suggested())) { close(); return; }
    last = state;
    leaving = document.activeElement;
    show('leave');
    el('stay').focus();
  }
  function begin(text) {
    message('');
    const job = { screen: state, focus: document.activeElement };
    pending = job;
    el(state).inert = true;
    job.slow = setTimeout(() => {
      el('progress').textContent = text;
      el('wait').hidden = false;
    }, 350);
    job.limit = setTimeout(() => {
      if (job === pending) { stop(); message('시간이 오래 걸려 멈췄습니다. 다시 시도해 주세요.'); }
    }, 45000);
    return job;
  }
  function complete(job) {
    clearTimeout(job.slow);
    clearTimeout(job.limit);
    if (pending !== job) return;
    pending = null;
    el(job.screen).inert = false;
    el('wait').hidden = true;
    if (alive && state === job.screen && job.focus?.isConnected && dialog.contains(job.focus)) job.focus.focus({ preventScroll: true });
  }
  function fail(e, fallback) { message(e instanceof ClipError ? e.message : fallback); }
  async function draw(n, target, source, proposed) {
    if (!live() || pending) return;
    if (!source && (!book || !integer(n, book.numPages))) {
      input.value = page || '';
      message('1쪽부터 ' + book?.numPages + '쪽 사이에서 골라 주세요.');
      input.focus(); input.select();
      return;
    }
    const job = begin('문제지를 열고 있습니다.');
    try {
      const doc = source ? await readClipPdf(source, job) : book;
      if (pending !== job || !live()) return;
      if (source && [...pages.values()].some(p => p && p > doc.numPages)) throw new ClipError('선택한 문제의 쪽을 찾지 못했습니다. 원본 PDF를 확인해 주세요.');
      const canvas = await clipPage(doc, n, job);
      if (pending !== job || !live()) return;
      if (source) {
        book = doc;
        job.open = null;
        paper = file = null;
      }
      if (state !== 'edit') show('edit');
      surface.show(canvas);
      page = n;
      input.value = page;
      el('total').textContent = '/ ' + book.numPages + '쪽';
      el('prev').disabled = page === 1;
      el('next').disabled = page === book.numPages;
      el('scroll').scrollTop = el('scroll').scrollLeft = 0;
      if (fixed) question.value = active = target;
      picker.reset();
      complete(job);
      el('search-hint').textContent = !pages.get(target) && book.numPages > 32 ? '33쪽 이상인 PDF에서는 현재 쪽만 찾습니다.' : '';
      if (source) el('zone').focus({ preventScroll: true });
      if (source && mode === 'class' && example) {
        const map = example;
        example = null;
        if (await actions.run(map) && live() && basket.ready()) await review(true);
        else if (live() && state === 'edit' && !pending) el('map').open = true;
        return;
      }
      if (proposed) picker.suggest(proposed, target);
      // 한 장에서 한 문항만 뽑을 때는 별도 쪽 정보 없이도 같은 범위 제안을 쓸 수 있다.
      else if (fixed && (pages.get(target) === page || (pages.size === 1 && book.numPages === 1))) offer(target);
    } catch (e) {
      if (pending !== job || !live()) return;
      stop();
      fail(e, source ? '문제지를 열지 못했습니다. 파일과 인터넷 연결을 확인해 주세요.' : '이 쪽을 표시하지 못했습니다. 다시 시도해 주세요.');
    }
  }
  function offer(number) {
    if (picker.value() && !picker.suggested()) return;
    const revision = picker.revision(), start = page;
    const job = { get cancelled() {
      return !alive || pending || state !== 'edit' || active !== number || page !== start || picker.revision() !== revision;
    }};
    finder.locate(page, number, job).then(found => {
      if (found && !job.cancelled && live()) picker.suggest(found.rect, number);
    }).catch(() => {}); // 미리 제안할 수 없어도 직접 선택은 계속할 수 있습니다.
  }
  el('find').onclick = async () => {
    if (pending || !live() || state !== 'edit') return;
    const n = parse(question.value);
    if (!integer(n, 9999)) { message('찾을 원문 번호를 1부터 9999 사이로 입력해 주세요.'); question.focus(); return; }
    const job = begin('문항 번호를 찾고 있습니다.');
    try {
      const found = await finder.find(n, page, pages.get(n), job);
      if (!found || pending !== job || !live()) return;
      complete(job);
      if (found.page !== page) draw(found.page, n, null, found.rect);
      else picker.suggest(found.rect, n);
    } catch (e) {
      if (job === pending && live()) fail(e, '문항 번호를 찾지 못했습니다. 원문에서 직접 선택해 주세요.');
    } finally { complete(job); }
  };
  const step = delta => draw(page + delta, active);
  const jump = () => draw(parse(input.value), active);
  el('prev').onclick = () => step(-1);
  el('next').onclick = () => step(1);
  el('go').onclick = jump;
  input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); jump(); } };
  function select(n) {
    const wanted = pages.get(n);
    if (wanted && page !== wanted) return draw(wanted, n);
    if (picker.suggested()) picker.reset();
    question.value = active = n;
    message('');
    if (wanted) offer(n);
  }
  const actions = clipActions(el, basket, {
    finder, page: () => page, pages, show, reviewing: () => live() && state === 'proof',
    book: () => book, begin, complete, available: () => live() && state === 'edit' && !pending,
    valid: job => live() && pending === job && state === 'edit',
    picker, chooseMissing: fixed ? select : null
  });
  if (fixed) question.onchange = () => select(+question.value);
  else question.oninput = () => { if (picker.suggested()) picker.reset(); message(''); };
  el('add').onclick = async () => {
    if (!live() || pending || !picker.value() || state !== 'edit') return;
    const n = parse(question.value);
    let allowance;
    try { allowance = basket.allowance(n); }
    catch (e) { fail(e, '번호를 확인해 주세요.'); question.focus(); return; }
    const job = begin('선택한 부분을 담고 있습니다.');
    try {
      const rect = { ...picker.value() };
      const image = await clipJpeg(surface.original(), rect, allowance);
      if (!live() || pending !== job) return;
      basket.append([{ number: n, page, image, rect }]);
      picker.reset();
      complete(job);
      const missed = basket.missing();
      if (fixed && missed.length) select(missed[0]);
      if (!fixed && n < 9999) question.value = n + 1;
      if (fixed && !missed.length) el('review').focus({ preventScroll: true });
    } catch (e) {
      if (job === pending && live()) fail(e, '선택 영역을 담지 못했습니다. 다시 시도해 주세요.');
    } finally { complete(job); }
  };
  el('review').onclick = () => review(false);
  async function review(sample) {
    if (!live() || pending || state !== 'edit' || !basket.ready()) return;
    const job = begin('시험지를 준비하고 있습니다.');
    try {
      const { composeCuts } = await import('./clip-print.js');
      if (!live() || job !== pending) return;
      show('output');
      preview = composeCuts(el('preview'), basket.ordered(), {
        mode, example: sample, personalFirst, personal: mode === 'class' ? personal : undefined,
        current: () => live() && state === 'output'
      });
      el('back').focus({ preventScroll: true });
    } catch (e) {
      if (pending === job && live()) {
        disposePreview();
        show('edit');
        fail(e, '미리보기를 열지 못했습니다. 담은 내용은 남아 있으니 다시 시도해 주세요.');
      }
    } finally { complete(job); }
  }
  el('back').onclick = () => {
    disposePreview();
    show('edit');
    el('review').focus({ preventScroll: true });
  };
  el('close').onclick = askToClose;
  el('stay').onclick = stay;
  el('end').onclick = close;
  el('stop').onclick = stop;
  dialog.oncancel = e => { e.preventDefault(); state === 'proof' ? actions.back() : askToClose(); };
  dialog.onclose = close;
  const first = questions[0];
  const read = source => draw(first?.page || 1, first?.number, source);
  el('file').onchange = e => {
    const chosen = e.target.files?.[0];
    e.target.value = '';
    if (chosen && !linked && !book && state === 'gate') read(chosen);
  };
  el('open').onclick = () => {
    if (!book && state === 'gate') linked ? read(paper) : el('file').click();
  };
  el('target').textContent = fixed
    ? '선택한 원문 ' + questions.length + '문제 · ' + questions.map(q => q.number).join(', ') + '번'
    : '문제마다 인쇄할 부분을 고를 수 있습니다.';
  if (paper) el('open').textContent = '원문 다시 열기';
  document.body.append(dialog);
  try { dialog.showModal(); }
  catch (e) { dialog.remove(); throw e; }
  document.body.classList.add('clip-active');
  for (const event of ['md-user', 'md-wipe', 'pagehide', 'hashchange', 'popstate']) {
    window.addEventListener(event, close, { signal: clean.signal });
  }
  const app = document.querySelector('#app');
  if (app) {
    observer = new MutationObserver(live);
    observer.observe(app, { childList: true, subtree: true });
  }
  if (paper || file) read(paper || file);
  else el('open').focus();
  return close;
}
