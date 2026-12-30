import { bindLocalKey, localKeyMarkup } from './key-page.js';
import { $, $$, esc } from '../core/util.js';
import { toast } from '../core/ui.js';
import { askAI } from '../services/ai.js';
import { packScan } from './scan.js';
import { validMark } from '../lib/exam-record.js';
import { hasForm } from './candidate.js';

// 채점: 정답을 직접 적거나, 정답표 사진·PDF를 올려 표를 채웁니다. 읽은 값은 학생이 확인한 뒤에만 채점합니다.
const KINDS = {
  photo: { label: '사진', accept: 'image/*', multiple: true, pick: '정답표 사진 고르기', tip: '번호와 정답이 모두 보이게 찍어 주세요. 6장까지 올릴 수 있습니다.' },
  pdf: { label: 'PDF', accept: 'application/pdf', multiple: false, pick: '스캔 PDF 선택', tip: '정답표가 있는 PDF 한 개, 3MB 미만입니다. 해설까지 든 큰 파일은 정답 쪽만 찍어 사진으로 올려 주세요.' },
};
// 문형은 화면에서만 확인합니다. 수험번호로 추정하거나 파일과 함께 넘기지 않습니다.
export function keySourceMarkup(key, marks) {
  const forms = hasForm({ key });
  const mark = Array.isArray(marks) && marks.length === 1 ? marks[0] : null;
  const kind = forms && (mark === 1 ? '홀수형' : mark === 2 ? '짝수형' : '');
  const even = mark === 1 ? '' : '짝수형은 그 표만 올리거나 직접 입력하세요. ';
  const tip = forms ? even + '두 문형이 함께 있으면 홀수형을 읽도록 요청합니다.' : '';
  return `<div class="keysrc">
    ${kind ? `<p class="muted">OMR에 <b>${kind}</b>으로 표시했습니다. 같은 문형의 정답을 넣으세요.</p>` : ''}
    <div class="seg gradeseg" role="group" aria-label="정답 넣는 방법">
      <button type="button" data-src="type" class="on" aria-pressed="true">직접 입력</button>${Object.entries(KINDS).map(([k, x]) => `<button type="button" data-src="${k}" aria-pressed="false">${x.label}</button>`).join('')}</div>
    <div class="keyfile" id="keyfile" hidden>
      ${localKeyMarkup}
      <div id="key-send">
      <p id="keyfile-guide">${tip ? '<b>' + tip + '</b><br>' : ''}<span class="muted" id="keyfile-tip"></span></p>
      <small class="muted" id="keyfile-use">파일을 고르고 전송에 동의하면 OpenAI로 보냅니다. 정답표를 읽으면 실전쌤 이용 횟수 1회를 씁니다.</small>
      <label class="btn pri keypick"><span></span><input type="file" id="keyfile-in" aria-describedby="keyfile-guide keyfile-use"></label></div></div>
    <p class="keyread" id="keyread" role="status" hidden></p></div>`;
}

// AI가 읽은 문항을 정답표 글로 바꿉니다. 손으로 붙여 넣은 표와 같은 길로 읽혀, 배점과 배열 확인도 똑같이 거칩니다.
// 표에 들어갈 수 없는 답이 하나라도 섞이면 표 전체를 읽지 못하므로 그 문항만 빼고 '못 읽은 번호'로 알립니다.
// other: 수학의 다른 배열. 그 배열이라야 모든 답이 맞으면(swap) 빼지 않고 넘겨 배열을 바꾸게 합니다.
export function keyTable(questions, spec, other = null) {
  const all = (Array.isArray(questions) ? questions : []).filter(x => Number.isInteger(x?.n) && x.n >= 1 && x.n <= spec.q && String(x.answer ?? '') !== '').sort((a, b) => a.n - b.n);
  const fits = sp => all.filter(x => validMark(x.answer, sp, x.n)), mine = fits(spec), swap = !!other && mine.length < all.length && fits(other).length === all.length;
  const rows = swap ? all : mine, top = Math.max(10, (spec.max || 100) / spec.q * 5);
  const points = rows.length > 0 && rows.every(x => x.points > 0 && x.points <= top);
  return {
    text: (points ? '번호 정답 배점\n' : '') + rows.map(x => `${x.n}번 ${x.answer}${points ? ` ${x.points}점` : ''}`).join('\n'),
    count: rows.length, points, swap, few: rows.length < Math.min(6, spec.q),
    missing: Array.from({ length: spec.q }, (_, i) => i + 1).filter(q => !rows.some(x => x.n === q)),
    unsure: rows.filter(x => x.unsure).map(x => x.n),
  };
}
const few = a => a.slice(0, 8).join(', ') + (a.length > 8 ? ` 외 ${a.length - 8}개` : '');

export function bindKeySource({ spec, other, title, choice, form, questionKey, current, fill, guard = () => () => true }) {
  const box = $('#keyfile'), input = $('#keyfile-in'), pick = $('.keypick'), read = $('#keyread');
  if (!box) return;
  let src = 'type', busy = false;
  const local = bindLocalKey({ box, config:{ spec, other, title, form, forms:hasForm({key:questionKey}) }, current, guard,
    apply(text, summary) {
      fill(text);
      show('type');
      read.hidden = false; read.textContent = '기기에서 읽은 정답표 · ' + summary + '. 채점하기 전에 확인하세요.';
      read.scrollIntoView({block:'nearest'});
    }
  });
  const show = next => {
    local(next === 'pdf');
    src = next;
    $$('[data-src]').forEach(b => { const on = b.dataset.src === src; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    const x = KINDS[src]; box.hidden = !x; if (!x) return;
    $('#keyfile-tip').textContent = x.tip; $('span', pick).textContent = x.pick; input.accept = x.accept; input.multiple = x.multiple; input.value = '';
  };
  $$('[data-src]').forEach(b => b.onclick = () => { if (!busy) show(b.dataset.src); });
  input.oninput = e => e.stopPropagation();
  input.onchange = async e => {
    e.stopPropagation();
    const files = [...input.files]; if (!files.length || busy || box.querySelector('#key-send').hidden || !KINDS[src]) return;
    const allowed = guard();
    busy = true; input.disabled = true; $('.k-local', box).inert = true; pick.classList.add('off'); $('span', pick).textContent = '정답을 읽는 중';
    try {
      const parts = await packScan(files);
      if (!allowed()) return;
      const j = await askAI('omrscan', { files: parts, keyOnly: { subject: title, choice: choice || '', q: spec.q, short: spec.short || [] } });
      if (!box.isConnected || !j || !allowed()) return;
      const t = keyTable(j.questions, spec, other);
      if (t.few) return toast(`${t.count ? `정답을 ${t.count}문항만 읽어 표에 넣지 않았습니다.` : '정답을 읽지 못했습니다.'} 정답표가 또렷하게 나온 사진으로 다시 올리거나 직접 입력해 주세요.`);
      const basic = fill(t.text) !== false; show('type');
      read.hidden = false;
      read.innerHTML = `<b>${t.swap ? `${t.count}문항의 정답을 읽었지만 문제지 배열이 달라 아직 표에 넣지 않았습니다. 아래에서 배열을 바꿔 주세요.` : `${t.count}문항의 정답을 표에 넣었습니다.`}</b> ${t.points ? '배점도 읽었습니다. ' : basic ? '배점은 읽지 못해 기본값입니다. ' : '배점은 읽지 못해 먼저 입력한 배점을 그대로 두었습니다. '}${t.missing.length ? `못 읽은 번호: ${esc(few(t.missing))}. ` : ''}${t.unsure.length ? `다시 볼 번호: ${esc(few(t.unsure))}. ` : ''}정답표와 비교한 뒤 채점하세요.`;
      read.scrollIntoView({ block: 'center' });
    } catch (x) { if (box.isConnected) toast(x?.message || '파일을 읽을 수 없습니다. 다른 파일로 다시 해 주세요.'); } finally {
      busy = false; input.disabled = false; $('.k-local', box).inert = false; pick.classList.remove('off'); input.value = '';
      if (KINDS[src]) $('span', pick).textContent = KINDS[src].pick;
    }
  };
}
