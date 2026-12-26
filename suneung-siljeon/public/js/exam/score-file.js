import { $, $$, esc } from '../core/util.js';
import { toast } from '../core/ui.js';
import { askAI } from '../services/ai.js';
import { packScan } from './scan.js';

// 채점: 정답을 직접 적거나, 정답표 사진·PDF를 올려 표를 채웁니다. 읽은 값은 학생이 확인한 뒤에만 채점합니다.
const KINDS = {
  photo: { label: '사진', accept: 'image/*', multiple: true, pick: '정답표 사진 고르기', tip: '정답표 전체가 보이게 바로 위에서 찍어 주세요. 6장까지 올릴 수 있습니다.' },
  pdf: { label: 'PDF', accept: 'application/pdf', multiple: false, pick: '정답 PDF 고르기', tip: '정답표가 있는 PDF 한 개, 3MB 미만입니다. 해설까지 든 큰 파일은 정답 쪽만 찍어 사진으로 올려 주세요.' },
};
export const keySourceMarkup = () => `<div class="keysrc"><div class="seg gradeseg" role="group" aria-label="정답 넣는 방법">
    <button type="button" data-src="type" class="on" aria-pressed="true">직접 입력</button>${Object.entries(KINDS).map(([k, x]) => `<button type="button" data-src="${k}" aria-pressed="false">${x.label}</button>`).join('')}</div>
    <div class="keyfile" id="keyfile" hidden><p class="muted" id="keyfile-tip"></p>
      <label class="btn pri keypick"><span></span><input type="file" id="keyfile-in"></label>
      <small class="muted">읽는 동안만 Google의 AI로 보내고 서버에는 저장하지 않습니다. 실전쌤 이용 횟수 1회를 씁니다.</small></div>
    <p class="keyread" id="keyread" role="status" hidden></p></div>`;

// AI가 읽은 문항을 정답표 글로 바꿉니다. 손으로 붙여 넣은 표와 같은 길로 읽혀, 배점과 배열 확인도 똑같이 거칩니다.
export function keyTable(questions, spec) {
  const rows = (Array.isArray(questions) ? questions : []).filter(x => Number.isInteger(x?.n) && x.n >= 1 && x.n <= spec.q && String(x.answer ?? '') !== '').sort((a, b) => a.n - b.n);
  const points = rows.length > 0 && rows.every(x => x.points > 0);
  return {
    text: rows.map(x => `${x.n}번 ${x.answer}${points ? ` ${x.points}점` : ''}`).join('\n'),
    count: rows.length, points,
    missing: Array.from({ length: spec.q }, (_, i) => i + 1).filter(q => !rows.some(x => x.n === q)),
    unsure: rows.filter(x => x.unsure).map(x => x.n),
  };
}
const few = a => a.slice(0, 8).join(', ') + (a.length > 8 ? ` 외 ${a.length - 8}개` : '');

export function bindKeySource({ spec, title, choice, fill }) {
  const box = $('#keyfile'), input = $('#keyfile-in'), pick = $('.keypick'), read = $('#keyread');
  if (!box) return;
  let src = 'type', busy = false;
  const show = next => {
    src = next;
    $$('[data-src]').forEach(b => { const on = b.dataset.src === src; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    const x = KINDS[src]; box.hidden = !x; if (!x) return;
    $('#keyfile-tip').textContent = x.tip; $('span', pick).textContent = x.pick; input.accept = x.accept; input.multiple = x.multiple; input.value = '';
  };
  $$('[data-src]').forEach(b => b.onclick = () => { if (!busy) show(b.dataset.src); });
  input.oninput = e => e.stopPropagation();
  input.onchange = async e => {
    e.stopPropagation();
    const files = [...input.files]; if (!files.length || busy) return;
    busy = true; input.disabled = true; pick.classList.add('off'); $('span', pick).textContent = '정답을 읽는 중';
    try {
      const parts = await packScan(files);
      const j = await askAI('omrscan', { files: parts, keyOnly: { subject: title, choice: choice || '', q: spec.q, short: spec.short || [] } });
      if (!box.isConnected || !j) return;
      const t = keyTable(j.questions, spec);
      if (!t.count) return toast('정답을 읽지 못했습니다. 정답표가 또렷하게 나온 사진으로 다시 올리거나 직접 입력해 주세요.');
      fill(t.text); show('type');
      read.hidden = false;
      read.innerHTML = `<b>${t.count}문항의 정답을 표에 넣었습니다.</b> ${t.points ? '배점도 읽었습니다. ' : '배점은 읽지 못해 기본값입니다. '}${t.missing.length ? `못 읽은 번호: ${esc(few(t.missing))}. ` : ''}${t.unsure.length ? `다시 볼 번호: ${esc(few(t.unsure))}. ` : ''}정답표와 비교한 뒤 채점하세요.`;
      read.scrollIntoView({ block: 'center' });
    } catch (x) { if (box.isConnected) toast(x?.message || '파일을 읽을 수 없습니다. 다른 파일로 다시 해 주세요.'); } finally {
      busy = false; input.disabled = false; pick.classList.remove('off'); input.value = '';
      if (KINDS[src]) $('span', pick).textContent = KINDS[src].pick;
    }
  };
}
