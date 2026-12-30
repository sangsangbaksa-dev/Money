// 보강 순서표는 수업 전체, 묶음별 연습지·쪽지·배부표는 수업에서 다루지 않는 문항만 사용합니다.
import { printInProgress, printPageOnly } from '../core/ui.js';
import { mountClinic } from '../lib/clinic-panel.js';
import { renderClinicSheet } from '../lib/clinic-sheet.js';
import { renderPacketSlips } from '../lib/packet-slip.js';

// 작업 중에만 상위 화면을 감시합니다. 접었다 바로 열어도 앞 요청은 재사용하지 않습니다.
function watch(host, valid, saving, clear) {
  const controller = new AbortController(), { signal } = controller;
  const cancel = () => controller.abort();
  const check = () => { if (!valid()) cancel(); };
  const details = new Set([host.querySelector('details.clinic')]);
  for (let el = host.parentElement; el; el = el.parentElement) if (el.tagName === 'DETAILS') details.add(el);
  const changes = new MutationObserver(records => {
    if (records.some(r => r.attributeName === 'open' && details.has(r.target))) cancel();
    else check();
  });
  signal.addEventListener('abort', () => { changes.disconnect(); clear(); }, { once:true });
  changes.observe(document.body, { childList:true, subtree:true, attributes:true, attributeFilter:['open', 'hidden', 'aria-busy'] });
  for (const event of ['hashchange', 'pagehide', 'popstate', 'md-user', 'md-wipe'])
    window.addEventListener(event, cancel, { signal });
  window.addEventListener('beforeprint', saving ? cancel : check, { signal });
  if (saving) {
    window.addEventListener('blur', cancel, { signal });
    document.addEventListener('visibilitychange', cancel, { signal });
  }
  host.addEventListener('change', cancel, { signal, capture:true });
  return cancel;
}

function paper(host, valid, id, mode, render) {
  if (document.getElementById(id)) return;
  const sheet = document.createElement('div');
  sheet.id = id;
  sheet.setAttribute('aria-hidden', 'true');
  render(sheet);
  if (!sheet.childElementCount || !valid()) return;
  document.body.append(sheet);
  const live = () => sheet.isConnected && valid();
  const remove = watch(host, live, false, () => sheet.remove());
  if (!printPageOnly(mode, remove, 0, live)) remove();
}

export function wireAcademyClinic({ host, personal, current, openPaper, busy }) {
  const help = document.createElement('p');
  help.hidden = true;
  help.dataset.clinicReturn = '';
  help.innerHTML = `배부표에는 배부 번호와 학생별 문항 번호만 담깁니다. 선생님만 보관하세요.
    <a class="link" href="/return.html" target="_blank" rel="noopener noreferrer">다음 수업에 배부표 열기</a>
    <span aria-live="polite"></span>`;
  const status = help.lastElementChild;
  let saving, saveButton;
  const available = valid => host.isConnected && valid() && !busy() && !printInProgress() &&
    !document.getElementById('clip-sheet') && !document.hidden;
  const ready = valid => !saving && available(valid);
  const panel = mountClinic(host, personal, {
    current,
    onPrint(plan, valid) {
      if (ready(valid)) paper(host, valid, 'clinic-sheet', 'clinic-print', sheet => renderClinicSheet(sheet, plan));
    },
    onPaper(plan, valid, group) {
      const button = host.querySelector('[data-clinic-paper]');
      if (group && button && !button.disabled && ready(valid)) return openPaper(group, valid, button);
    },
    onPractice(plan, valid, group) {
      if (group && ready(valid)) paper(host, valid, 'packet-slips', 'packet-slip-print',
        sheet => renderPacketSlips(sheet, group.personal));
    },
    async onSave(plan, valid, group, batch) {
      if (!group || !ready(valid)) return;
      host.dataset.clinicSaving = 'true';
      const live = () => saving === cancel && available(valid);
      const cancel = saving = watch(host, live, true, () => {
        saving = null;
        delete host.dataset.clinicSaving;
        status.textContent = '';
      });
      status.textContent = ' 배부표를 준비하고 있습니다.';
      let message = '';
      try {
        const { saveReturnFile } = await import('../lib/packet-return.js');
        if (!live()) return;
        const sent = await saveReturnFile(group.personal, live, batch);
        if (live() && sent) message = ' ' + group.personal.length + '명분의 배부표 다운로드를 요청했습니다.';
      } catch {
        if (live()) message = ' 배부표를 저장하지 못했습니다. 다시 시도해 주세요.';
      } finally {
        if (saving === cancel) {
          cancel();
          status.textContent = message;
        }
      }
    },
  });
  const content = host.querySelector('.clinic-content') || host;
  content.append(help);
  const update = () => {
    const button = host.querySelector('[data-clinic-save]');
    if (saveButton !== button) status.textContent = '';
    saveButton = button;
    help.hidden = !button;
  };
  const observer = new MutationObserver(update);
  observer.observe(content, { childList:true, subtree:true });
  update();
  return { destroy() { observer.disconnect(); saving?.(); panel.destroy(); help.remove(); } };
}
