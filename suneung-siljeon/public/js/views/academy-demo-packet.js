// 3주차 예시 반의 첫 성적표에서만 사용합니다. 원문은 미리보기를 요청한 뒤 엽니다.
import { esc } from '../core/util.js';
import { printInProgress } from '../core/ui.js';
import { personalReview, watchSubmissions } from '../domain/academy-personal.js';

const questions = [8, 13, 18];
const entry = () => location.hash === '#acdemo' && new URLSearchParams(location.search).get('demo') === 'packet';
const waiting = '복습지를 준비하고 있습니다.';

export function mountDemoPacket(root, demo, data) {
  const { roster, org, cls } = demo, exam = data?.exams?.[0];
  if (!root?.isConnected || !entry() || root.id !== 'acdemo' || data !== demo.data || org.id !== 'demo-o' ||
      cls.id !== 'demo-c' || exam?.id !== 'demo-x3' || exam.org_id !== org.id || exam.class_id !== cls.id ||
      root.querySelector('#acdemo-packet')) return;
  const records = data.results[exam.id];
  const { personal, correct, missing, invalid } = personalReview(exam, roster, records, questions, true);
  if (!personal.length || invalid) return;
  const unchanged = watchSubmissions(roster, records), key = exam.answers.slice();
  const section = document.createElement('section');
  section.id = 'acdemo-packet';
  section.setAttribute('aria-labelledby', 'acdemo-packet-title');
  section.innerHTML = `<div class="acpacket-head"><h2 id="acdemo-packet-title">3주차 영어 복습지</h2>
    <span>${personal.length + correct}명 제출 · <b>${personal.length}명 배부</b></span></div>
    <table aria-label="학생별로 다시 풀 문항"><thead><tr><th scope="col">배부 번호</th><th scope="col">학생</th>
      <th scope="col">다시 풀 원문 번호</th></tr></thead>
    <tbody>${personal.map(({ seat, numbers }) => `<tr><td>${seat}</td>
      <th scope="row">${esc(roster[seat - 1].name)}</th><td>${numbers.join(', ')}번</td></tr>`).join('')}</tbody></table>
    <p>${questions.join('·')}번 모두 정답 ${correct}명 · 미제출 ${missing}명</p>
    <div class="acpacket-actions"><button type="button" id="acdemo-packet-open" class="btn pri" aria-haspopup="dialog">개인 복습지 미리보기</button>
      <a href="/handouts/english-review.pdf" target="_blank" rel="noopener noreferrer">원문 PDF 보기<span class="vh"> (새 창)</span></a>
      <a href="/packets.html">우리 반 자료로 만들기</a></div>
    <p class="acpacket-status" role="status"></p>
    <p>위치표를 저장해 두면 같은 PDF에서 문항 범위를 한 번만 고르면 됩니다.</p>`;
  root.prepend(section);
  const open = section.querySelector('button'), status = section.querySelector('[role=status]');
  const cleanup = new AbortController();
  let pending = false, close, attempt = 0;
  const current = () => !cleanup.signal.aborted && section.isConnected && section.parentNode === root &&
    document.getElementById('acdemo') === root && entry() && demo.data === data && demo.roster === roster &&
    data.exams?.[0] === exam && exam.answers?.length === key.length && key.every((v, i) => v === exam.answers[i]) &&
    unchanged(data.results?.[exam.id]);
  function leave() {
    if (cleanup.signal.aborted) return;
    cleanup.abort();
    observer.disconnect();
    section.remove();
    close?.();
    close = null;
  }
  const observer = new MutationObserver(() => { if (!current()) leave(); });
  observer.observe(root.parentNode, { childList: true });
  observer.observe(root, { childList: true });
  for (const event of ['hashchange', 'popstate', 'pagehide', 'md-user', 'md-wipe'])
    window.addEventListener(event, leave, { signal: cleanup.signal });

  open.onclick = async () => {
    if (!current()) return leave();
    if (pending || printInProgress() || document.getElementById('clip-sheet')) return;
    const run = ++attempt, live = () => run === attempt && current();
    pending = true;
    open.setAttribute('aria-busy', 'true');
    open.setAttribute('aria-disabled', 'true');
    status.textContent = waiting;
    try {
      const { openPacketExample } = await import('../lib/clip-example.js');
      if (!live() || printInProgress() || document.getElementById('clip-sheet')) return;
      open.focus({ preventScroll: true });
      const stop = await openPacketExample(personal, live);
      if (!live()) return stop?.();
      if (typeof stop !== 'function') throw Error();
      close = stop;
    } catch {
      if (live()) status.textContent = '복습지를 열지 못했습니다. 잠시 후 다시 시도해 주세요.';
    } finally {
      pending = false;
      open.removeAttribute('aria-busy');
      open.removeAttribute('aria-disabled');
      if (!current()) leave();
      else if (status.textContent === waiting) status.textContent = '';
    }
  };
  return leave;
}
