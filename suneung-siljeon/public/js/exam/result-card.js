import { $ } from '../core/util.js';
import { onNavigate } from '../core/router.js';
import { accountGuard } from '../lib/account-task.js';
import { recordScoreEvidence } from '../lib/exam-record.js';
import { makeResultCard } from '../lib/sharecard.js';

// 화면을 떠나거나 계정이 바뀌면 진행 중인 그림과 파일도 함께 버립니다.
let active;
const dismiss = () => active?.close();
onNavigate(dismiss);
for (const event of ['md-user', 'md-wipe']) window.addEventListener(event, dismiss);

export function resultCard(rec) {
  if (active?.open) return;
  const current = accountGuard(), dialog = document.createElement('dialog');
  const valid = recordScoreEvidence(rec).status === 'verified';
  const standard = rec.type === 'suneung' && (!rec.title || rec.title === rec.subject);
  const subjectLabel = String(rec.choice ?? '').trim() ? '과목·선택과목·시험명' : '과목과 시험명';
  dialog.className = 'result-pop';
  dialog.setAttribute('aria-labelledby', 'result-title');
  dialog.innerHTML = `<header><h2 id="result-title">결과 카드</h2><button class="link" autofocus>닫기</button></header>
    <div class="result-preview" aria-busy="true"></div>
    <div class="result-options">
      ${valid ? '<label><input type="checkbox" name="score">점수와 정답 수</label>' : ''}
      <label><input type="checkbox" name="title" ${standard ? 'checked' : ''}>${subjectLabel}</label>
      <label><input type="checkbox" name="timing" checked>날짜와 걸린 시간</label>
    </div>
    <p class="muted small">QR로 수능실전 소개가 열립니다.</p>
    <p role="status" class="small"></p>
    <footer><button class="btn" id="save-result" disabled>이미지 저장</button><button class="btn pri" id="send-result" hidden>공유</button></footer>`;
  document.body.append(dialog);
  active = dialog;
  const preview = $('.result-preview', dialog), note = $('[role=status]', dialog);
  const save = $('#save-result', dialog), share = $('#send-result', dialog);
  const score = $('[name=score]', dialog), title = $('[name=title]', dialog);
  const timing = $('[name=timing]', dialog);
  let serial = 0, ready = null;
  const visible = () => dialog.open && current();
  $('header button', dialog).onclick = dismiss;
  dialog.onclose = () => {
    if (active === dialog) active = null;
    ready = null; dialog.remove();
  };
  dialog.showModal();
  async function paint() {
    const request = ++serial;
    ready = null;
    save.disabled = share.disabled = true;
    preview.replaceChildren(); preview.setAttribute('aria-busy', 'true');
    note.textContent = '';
    const data = { showTiming: timing.checked, showScore: !!score?.checked };
    if (timing.checked) Object.assign(data, { date: rec.date, used: rec.used });
    if (title.checked) Object.assign(data, { subject: rec.subject, title: rec.title, choice: rec.choice });
    if (data.showScore) Object.assign(data, { score: rec.score, max: rec.max, right: rec.right, total: rec.total });
    const card = await makeResultCard(data, (canvas, description) => {
      if (!visible() || request !== serial) return false;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', description);
      preview.replaceChildren(canvas);
      return true;
    });
    if (!visible() || request !== serial) return;
    preview.setAttribute('aria-busy', 'false');
    if (!card) { note.textContent = '카드를 만들지 못했습니다. 창을 닫고 다시 시도해 주세요.'; return; }
    ready = card;
    save.disabled = share.disabled = false;
    try { share.hidden = !(card.file && navigator.share && navigator.canShare?.({ files: [card.file] })); } catch { share.hidden = true; }
    save.classList.toggle('pri', share.hidden);
  }
  dialog.onchange = paint;
  save.onclick = () => {
    if (!visible() || !ready) return;
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(ready.blob);
      a.download = ready.name;
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      a.click();
      note.textContent = '저장을 시작했습니다. 다운로드 목록을 확인하세요.';
    } catch { note.textContent = '이미지를 저장하지 못했습니다.'; }
  };
  share.onclick = async () => {
    if (!visible() || !ready?.file || share.disabled) return;
    const card = ready;
    share.disabled = true; note.textContent = '';
    try {
      await navigator.share({ files: [card.file], title: '수능실전 연습 기록' });
    } catch (error) {
      if (error?.name !== 'AbortError' && visible() && card === ready) note.textContent = '공유 창이 열리지 않으면 이미지를 저장해 주세요.';
    } finally { share.disabled = false; }
  };
  paint();
}
