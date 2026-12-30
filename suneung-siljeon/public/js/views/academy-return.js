// 개인 복습지와 같은 배부 목록만 넘깁니다. 명단과 기존 답안은 저장 함수에서 참조하지 않습니다.
import { icon, printInProgress } from '../core/ui.js';

export function wireAcademyReturn({ host, prefix, current, busy }) {
  const root = document.createElement('div'), id = prefix + '-return';
  root.id = id;
  root.className = 'ac-return';
  root.innerHTML = `<button type="button" class="link" id="${id}-toggle" aria-expanded="false" aria-controls="${id}-body">
      다음 수업용 배부표 ${icon('arrow')}</button>
    <div id="${id}-body" hidden>
      <p>배부 번호와 학생별 오답 번호를 이 기기에 파일로 저장합니다. 선생님만 보관하세요. 원래 점수와 답안은 바뀌지 않습니다.</p>
      <div class="ac-return-actions">
        <button type="button" class="btn" id="${id}-save"></button>
        <a href="/return.html" target="_blank" rel="noopener noreferrer">다음 수업에 배부표 열기</a>
      </div>
      <p class="muted" id="${id}-status" aria-live="polite"></p>
    </div>`;
  host.append(root);
  const toggle = root.firstElementChild, body = root.lastElementChild;
  const save = body.querySelector('button'), status = body.lastElementChild;
  let rows = [], job;
  function stop() {
    job?.abort();
    job = null;
    save.removeAttribute('aria-busy');
    save.disabled = !rows.length || rows.length > 100;
  }
  function fold() {
    stop();
    body.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    status.textContent = '';
  }
  function update(personal) {
    rows = personal;
    stop();
    save.textContent = rows.length > 100 ? '배부표 저장 불가' : `${rows.length}명 배부표 저장`;
    status.textContent = rows.length > 100
      ? `대상은 ${rows.length}명입니다. 배부표는 100명까지만 저장할 수 있습니다. 개인 복습지는 그대로 인쇄할 수 있습니다.` : '';
    root.hidden = !rows.length;
    if (root.hidden) fold();
  }
  toggle.onclick = () => {
    if (!body.hidden) return fold();
    body.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    update(rows);
  };
  const changed = '배부 대상이 달라졌습니다. 성적표를 다시 열어 확인해 주세요.';
  save.onclick = async () => {
    if (job || save.disabled || body.hidden || !rows.length || rows.length > 100) return;
    if (busy?.()) { status.textContent = '진행 중인 작업이 끝나면 배부표를 저장해 주세요.'; return; }
    const request = job = new AbortController();
    const valid = () => request === job && save.isConnected && !body.hidden && !document.hidden &&
      !printInProgress() && !document.getElementById('clip-sheet') && !busy?.() && current();
    for (const event of ['blur', 'hashchange', 'pagehide', 'popstate', 'md-user', 'md-wipe', 'beforeprint'])
      window.addEventListener(event, fold, { signal: request.signal });
    document.addEventListener('visibilitychange', fold, { signal: request.signal });
    const panel = host.closest('details');
    if (panel) {
      const watcher = new MutationObserver(fold);
      watcher.observe(panel, { attributes: true, attributeFilter: ['open'] });
      request.signal.addEventListener('abort', () => watcher.disconnect(), { once: true });
    }
    try {
      if (!valid()) { status.textContent = changed; return; }
      save.disabled = true;
      save.setAttribute('aria-busy', 'true');
      status.textContent = '배부표를 준비하고 있습니다.';
      const personal = rows.map(({ seat, numbers }) => ({ seat, numbers: [...numbers] }));
      const { saveReturnFile } = await import('../lib/packet-return.js');
      const sent = valid() && await saveReturnFile(personal, valid);
      if (job === request) status.textContent = sent ? '다운로드한 배부표를 다음 수업에 열어 주세요.' : changed;
    } catch {
      if (job === request) status.textContent = '배부표를 저장하지 못했습니다. 다시 시도해 주세요.';
    } finally {
      if (job === request) stop();
    }
  };
  return { update, fold, isSaving: () => !!job };
}
