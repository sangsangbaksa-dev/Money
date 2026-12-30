import { clipJpeg, clipPage, ClipError } from './clip-document.js';
import { makeClipMap, readClipMap } from './clip-map.js';

// 쪽은 한 장씩만 그립니다. 인쇄 순서와 한 문항에 여러 부분을 담은 순서는 바꾸지 않습니다.
export async function collect(book, plan, job, valid) {
  const pages = new Map(), batch = Array(plan.rows.length);
  plan.rows.forEach((row, i) => {
    if (!pages.has(row.page)) pages.set(row.page, []);
    pages.get(row.page).push(i);
  });
  let room = plan.room, left = batch.length + plan.reserve;
  for (const [page, indexes] of pages) {
    const canvas = await clipPage(book, page, job);
    try {
      if (!valid(job)) return;
      for (const i of indexes) {
        const row = plan.rows[i];
        const image = await clipJpeg(canvas, row.rect, Math.floor(room / left));
        if (!valid(job)) return;
        room -= image.width * image.height;
        left--;
        batch[i] = { ...row, image };
      }
    } finally {
      if (canvas) canvas.width = canvas.height = 0;
    }
  }
  return batch;
}

function download(blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '수능실전-문제위치표.json';
  try { a.click(); }
  finally { setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
}

export function clipTransfer(el, basket, { book, begin, complete, available, valid, picker, chooseMissing }) {
  const status = el('map-status'), file = el('map-file');
  function note(text, error = false) {
    status.toggleAttribute('data-error', error);
    status.textContent = text;
    if (text) status.scrollIntoView({ block: 'nearest' });
  }
  function received() {
    // 아직 담지 않은 수동 선택이 있으면 사용자가 작업하던 쪽과 번호를 그대로 둡니다.
    if (picker.value() && !picker.suggested()) return;
    picker.reset();
    if (chooseMissing) {
      const next = basket.missing()[0];
      if (next) chooseMissing(next);
      return;
    }
    const used = new Set(basket.positions().map(row => row.number));
    const question = el('question');
    let n = /^\d{1,4}$/.test(question.value) ? Number(question.value) || 1 : 1;
    while (used.has(n)) n = n === 9999 ? 1 : n + 1;
    question.value = n;
  }
  async function run(source) {
    if (!available() || !book()) return;
    const doc = book();
    note('');
    const job = begin(source ? '위치표에서 문제를 찾고 있습니다.' : '위치표를 만들고 있습니다.');
    try {
      if (!source) {
        const blob = await makeClipMap(doc, basket.positions());
        if (!valid(job)) return;
        download(blob);
        note('다운로드한 위치표를 다음에 같은 PDF와 함께 열어 주세요.');
        return;
      }
      const rows = await readClipMap(doc, source);
      if (!valid(job)) return;
      const plan = basket.plan(rows);
      const batch = await collect(doc, plan, job, valid);
      if (!batch || !valid(job)) return;
      basket.append(batch);
      complete(job);
      received();
      note(plan.count + '문제를 담았습니다. ' +
        (plan.skipped ? '새로 담지 않은 번호는 ' + plan.skipped + '개입니다. ' : '') +
        '인쇄 전에 원문 번호와 범위를 확인하세요.');
      return true;
    } catch (e) {
      if (valid(job)) note(e instanceof ClipError ? e.message : '위치표를 처리하지 못했습니다. 다시 시도해 주세요.', true);
    } finally { complete(job); }
  }
  el('map-save').onclick = () => { if (!basket.empty()) run(); };
  el('map-load').onclick = () => { if (available()) file.click(); };
  file.onchange = () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (chosen) run(chosen);
  };
  return { run, received };
}
