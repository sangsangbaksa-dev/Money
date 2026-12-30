// 교재에서 붙인 내용은 미리보기에만 둡니다. 적용 후에도 기존 시험 만들기 단추로 저장합니다.
import { $, esc } from '../core/util.js';
import { askDiscard } from '../core/ui.js';
import { looksLikeKeyTable, parseKeyTable } from '../domain/academy-key-table.js';

export const keyTableHtml = `<details id="ackeytab">
  <summary>교재 정답표 붙여넣기</summary>
  <label>번호 · 정답 · 배점 · 유형
    <small class="muted" id="ackey-help">엑셀에서 네 열을 함께 복사하세요. 첫 줄에 열 이름이 있어도 됩니다.</small>
    <textarea name="keyRows" rows="4" autocomplete="off" spellcheck="false" aria-describedby="ackey-help ackey-info"
      placeholder="1&#9;③&#9;2&#9;독해&#10;2&#9;⑤&#9;3&#9;어법&#10;3&#9;②&#9;5&#9;독해"></textarea>
  </label>
  <p id="ackey-info" class="small" role="status"></p>
  <div id="ackey-rows" tabindex="0" role="region" aria-label="정답표 미리보기" hidden></div>
  <div class="acsendrow" id="ackey-act" hidden>
    <button type="button" class="btn" id="ackey-apply" disabled>표 적용</button>
    <button type="button" class="link" id="ackey-clear">표 지우기</button>
  </div>
</details><p class="small muted" id="ackey-done" role="status" hidden></p>`;

const names = { n: '문항 수', a: '정답', p: '배점', tg: '문항 유형' };
function preview(rows) {
  return `<table class="actable"><thead><tr><th>번호</th><th>정답</th><th>배점</th><th>유형</th></tr></thead>
    <tbody>${rows.map(r => `<tr><th scope="row">${r.number}</th><td>${r.answer}</td><td>${r.points}</td><td>${esc(r.tag || '미지정')}</td></tr>`).join('')}</tbody></table>`;
}

export function wireKeyTable(form, { preset, saving, tagging, hasTexts, applied }) {
  const panel = $('#ackeytab', form), fields = form.elements, raw = fields.keyRows;
  const info = $('#ackey-info', panel), rows = $('#ackey-rows', panel), done = $('#ackey-done', form);
  const actions = $('#ackey-act', panel), apply = $('#ackey-apply', panel);
  let busy = false, previewed = '';
  const notice = (text, error = false) => {
    info.textContent = text;
    info.classList.toggle('danger', error);
  };
  const read = () => parseKeyTable(raw.value, +fields.k.value);
  const source = () => JSON.stringify([raw.value, fields.k.value]);
  const snapshot = () => JSON.stringify([raw.value, ...['t', 'd', 's', 'k', ...Object.keys(names)].map(k => fields[k].value), hasTexts()]);
  const focus = () => { panel.open = true; raw.focus(); };
  const refresh = () => {
    done.hidden = true;
    previewed = source();
    const result = raw.value.trim() ? read() : null;
    rows.hidden = !result?.rows;
    rows.innerHTML = result?.rows ? preview(result.rows) : '';
    rows.scrollTop = 0;
    actions.hidden = !raw.value;
    apply.disabled = busy || !result?.rows;
    apply.textContent = '표 적용';
    if (!result) return notice('');
    if (result.error) return notice(result.error, true);
    const n = result.rows.length, tagged = result.rows.filter(r => r.tag).length;
    apply.textContent = `${n}문항 적용`;
    notice(`${n}문항 · 총 ${result.total}점 · 유형 지정 ${tagged}문항`);
  };
  raw.oninput = refresh;
  fields.k.addEventListener('change', refresh);
  const receive = (e, text) => {
    if (!text || !looksLikeKeyTable(text)) return;
    e.preventDefault();
    if (busy || saving()) return;
    if (raw.value.trim() && raw.value !== text.replace(/\r\n?/g, '\n')) {
      notice('먼저 붙인 표를 적용하거나 지운 뒤 다시 붙여 넣어 주세요.', true);
    } else {
      raw.value = text;
      refresh();
    }
    focus();
  };
  fields.a.addEventListener('paste', e => receive(e, e.clipboardData?.getData('text/plain')));
  fields.a.addEventListener('drop', e => receive(e, e.dataTransfer?.getData('text/plain')));
  fields.a.addEventListener('beforeinput', e => {
    if (e.cancelable && e.data?.includes('\t')) receive(e, e.data);
  });
  $('#ackey-clear', panel).onclick = () => {
    if (busy || saving()) return;
    raw.value = '';
    refresh();
    focus();
  };
  apply.onclick = async () => {
    if (busy || saving()) return;
    if (previewed !== source()) { refresh(); return; }
    const result = read();
    if (!result.rows) return refresh();
    const before = snapshot(), next = result.values;
    const changes = Object.keys(names).filter(k => fields[k].value.trim() && fields[k].value !== next[k] &&
      (k !== 'n' || preset || fields.n.value !== fields.n.defaultValue));
    const wait = () => notice('시험지 유형 지정을 마친 뒤 다시 적용해 주세요.', true);
    if (tagging()) return wait();
    busy = true;
    apply.disabled = true;
    try {
      const question = changes.length ? `입력한 ${changes.map(k => names[k]).join('·')} 값을 표에 맞게 바꿀까요?` : '';
      const texts = hasTexts() ? '시험지에서 읽은 문항 내용은 함께 저장되지 않습니다.' : '';
      if ((question || texts) && !await askDiscard([question, texts].filter(Boolean).join(' '), '표 적용')) return;
      if (!form.isConnected || saving()) return;
      if (tagging()) return wait();
      if (snapshot() !== before) {
        refresh();
        return notice('확인하는 동안 입력이 바뀌었습니다. 표를 다시 확인해 주세요.', true);
      }
      for (const [key, value] of Object.entries(next)) fields[key].value = value;
      raw.value = '';
      refresh();
      applied();
      panel.open = false;
      done.textContent = `${next.n}문항을 옮겼습니다. 아래에서 정답과 배점, 유형을 수정할 수 있습니다.`;
      done.hidden = false;
      $('summary', panel).focus();
    } finally {
      busy = false;
      apply.disabled = !raw.value.trim() || !read().rows;
    }
  };

  form.addEventListener('input', () => { done.hidden = true; });
  return {
    ready() {
      if (busy) return false;
      if (looksLikeKeyTable(fields.a.value)) {
        focus();
        notice('정답 칸에 표가 섞여 있습니다. 이곳에 표를 다시 붙여 넣거나 정답 칸에 답만 남겨 주세요.', true);
        return false;
      }
      if (!raw.value.trim()) return true;
      focus();
      if (read().error) refresh();
      else notice('표를 적용하거나 지운 뒤 시험을 만들어 주세요.', true);
      return false;
    },
    refresh,
  };
}
