import { openClipSheet } from './clip-sheet.js';

// 3주차에 쓴 발췌본의 위치표입니다. 파일이나 좌표가 바뀌면 일반 편집기와 같은 검증에서 중단합니다.
const positions = {
  format: "suneung-clip-map", version: 1,
  pdf: 'd51a1cd55697640e6129691235ba98887765a5a5b3ea69de124e181460a9d576',
  rows: [
    { number: 8, page: 1, rect: { left: 0.066, top: 0.094, right: 0.934, bottom: 0.243 } },
    { number: 13, page: 1, rect: { left: 0.066, top: 0.258, right: 0.934, bottom: 0.49 } },
    { number: 18, page: 1, rect: { left: 0.066, top: 0.504, right: 0.934, bottom: 0.794 } }
  ],
  checksum: '37d79c874903246faa458c5027608f29eaa540e628cdef1ccc311f8defe4bfc6'
};

export async function openPacketExample(personal, current, selectedOnly = false) {
  if (!current()) return;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 15000);
  const cancel = () => stop.abort();
  const events = ['pagehide', 'hashchange', 'popstate', 'md-user', 'md-wipe'];
  events.forEach(name => window.addEventListener(name, cancel));
  try {
    const response = await fetch('/handouts/english-review.pdf', {
      signal: stop.signal, credentials: 'omit', redirect: 'error'
    });
    if (!response.ok) throw Error();
    const buf = await response.arrayBuffer();
    if (!current() || stop.signal.aborted) return;
    const selected = selectedOnly && new Set(personal.flatMap(row => row.numbers));
    const questions = positions.rows.filter(row => !selected || selected.has(row.number))
      .map(({ number, page }) => ({ number, page }));
    if (selected && (!questions.length || questions.length !== selected.size)) throw Error();
    return openClipSheet({
      mode: 'class', questions, personal, current, paper: { kind: 'pdf', buf },
      example: new Blob([JSON.stringify(positions)], { type: 'application/json' })
    });
  } finally {
    clearTimeout(timer);
    events.forEach(name => window.removeEventListener(name, cancel));
  }
}
