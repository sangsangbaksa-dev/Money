import { accountGuard } from '../lib/account-task.js';
import { pager, readPaperFiles } from '../lib/paper.js';
import { onNavigate } from '../core/router.js';
import { esc } from '../core/util.js';
import { preparePdfKey } from './local-key.js';

export const localKeyMarkup = `
  <section class="k-local" aria-label="기기에서 정답표 읽기" hidden>
    <p>글자를 선택할 수 있는 PDF는 이 기기에서 읽습니다. 서버 전송이 없고 실전쌤 횟수도 차감되지 않습니다.</p>
    <input type="file" accept=".pdf,application/pdf" data-kl-file hidden>
    <button class="btn pri" type="button" data-kl-pick>정답표 PDF 열기</button>
    <div class="kl-pages" hidden>
      <label>정답표 <input inputmode="numeric" autocomplete="off" maxlength="4" aria-label="정답표 쪽 번호" data-kl-page> <span></span></label>
      <button class="btn" type="button" data-kl-read>이 쪽 읽기</button>
    </div>
    <p class="kl-info" tabindex="-1" role="status" aria-live="polite" hidden></p>
    <div class="kl-check" hidden></div>
    <button class="link" type="button" data-kl-ai aria-expanded="false" aria-controls="key-send">스캔한 PDF를 실전쌤으로 읽기</button>
  </section>`;

let leave;
onNavigate(() => leave?.());
for (const name of ['md-user','md-wipe']) globalThis.addEventListener?.(name, () => leave?.());

export function bindLocalKey({ box, config, guard, apply, current }) {
  leave?.();
  const el = box.querySelector('.k-local');
  const $ = selector => el.querySelector(selector);
  const input = $('[data-kl-file]'), pick = $('[data-kl-pick]'), pages = $('.kl-pages');
  const page = $('[data-kl-page]'), read = $('[data-kl-read]'), send = box.querySelector('#key-send');
  const ai = $('[data-kl-ai]'), check = $('.kl-check'), info = $('.kl-info');
  const owner = accountGuard();
  let seq = 0, doc = null;
  const live = token => owner() && token === seq && box.isConnected && !box.hidden && !el.hidden;
  const message = text => { info.hidden = !text; info.textContent = text; };
  const dismiss = () => { seq++; if (doc) pages.hidden = false; check.hidden = true; check.replaceChildren(); read.disabled = false; message(''); };
  const clear = () => {
    dismiss();
    doc?.destroy(); doc = null;
    input.value = ''; page.value = ''; pages.hidden = true;
    pick.classList.add('btn','pri'); pick.classList.remove('link'); pick.textContent = '정답표 PDF 열기';
  };
  const showAi = visible => {
    send.hidden = !visible;
    ai.setAttribute('aria-expanded',String(visible));
    ai.textContent = visible ? '실전쌤으로 읽기 닫기' : '스캔한 PDF를 실전쌤으로 읽기';
  };
  leave = () => {
    clear();
    el.hidden = true;
    leave = null;
  };
  const change = local => {
    clear();
    el.hidden = !local;
    showAi(!local);
  };
  ai.onclick = () => { clear(); showAi(send.hidden); };
  pick.onclick = () => { if (owner()) input.click(); };
  input.oninput = event => event.stopPropagation();
  input.onchange = async event => {
    event.stopPropagation();
    const file = input.files?.[0]; input.value = '';
    if (!file || !owner()) return;
    clear(); showAi(false);
    const token = seq, allowed = guard();
    if (!(file.type === 'application/pdf' || /\.pdf$/i.test(file.name))) return message('PDF 파일 한 개를 선택하세요.');
    message('정답표를 여는 중입니다.');
    try {
      const rec = await readPaperFiles([file]);
      if (!live(token)) return;
      const view = await pager(rec);
      if (!live(token) || !allowed()) {
        view.destroy();
        if (live(token)) message('작성한 내용이 바뀌었습니다. 다시 선택하세요.');
        return;
      }
      doc = view;
      pick.classList.remove('btn','pri'); pick.classList.add('link'); pick.textContent = '다른 PDF 선택';
      page.value = '1'; pages.hidden = false;
      $('.kl-pages span').textContent = '/ ' + view.n + '쪽';
      if (view.n === 1) return void readPage();
      message('정답표가 있는 쪽을 골라 주세요.');
      page.focus(); page.select();
    } catch {
      if (live(token)) message('글자를 선택할 수 있는 60MB 이하의 PDF를 확인해 주세요.');
    }
  };
  page.oninput = event => { event.stopPropagation(); dismiss(); };
  page.onchange = event => event.stopPropagation();
  page.onkeydown = event => { if (event.key === 'Enter') {event.preventDefault(); if (!read.disabled) readPage();} };
  read.onclick = readPage;

  async function readPage() {
    if (!doc || !owner()) return;
    dismiss();
    const token = seq, allowed = guard(), n = Number(page.value);
    if (!/^\d{1,4}$/.test(page.value) || n < 1 || n > doc.n) {
      message('정답표가 있는 쪽 번호를 확인하세요.');
      page.focus();
      return;
    }
    message(n+'쪽을 읽고 있습니다.'); read.disabled = true;
    try {
      const parts = await doc.textItems(n-1);
      if (!live(token)) return;
      if (!allowed()) return message('채점표가 바뀌어 읽기를 멈췄습니다. 이 쪽을 다시 읽어 주세요.');
      const sheet = preparePdfKey(parts, config);
      if (sheet.error) return message(sheet.error);
      const {rows, points, total, missing, subject, form, expected} = sheet;
      const {key, pts} = current();
      const diff = rows.filter(r => key[r.n] && String(key[r.n]) !== r.answer);
      const scores = points ? rows.filter(r => Number(pts[r.n]) !== r.points) : [];
      const target = [config.title,expected].filter(Boolean).join(' · ');
      const found = [subject||'과목 미표기', form||((expected||config.forms)?'문형 미표기':'')].filter(Boolean).join(' · ');
      const summary = rows.length+'문항' + (points?' · '+(missing.length?'배점 합계 ':'총 ')+total+'점':' · 기존 배점 유지');
      const extra = missing.length ? '빠진 '+missing.length+'문항은 원래 칸을 유지합니다. ' : '';
      const changes = [diff.length && '정답 '+diff.length+'개',scores.length && '배점 '+scores.length+'개'].filter(Boolean);
      const changed = changes.length ? '기존 표에서 '+changes.join(', ')+'가 바뀝니다.' : '';
      const grid = rows.map(r => `<li class="${diff.includes(r)||scores.includes(r)?'kl-changed':''}"><small>${r.n}번</small>
        <b>${diff.includes(r) ? esc(key[r.n])+' → ' : ''}${r.answer}</b>${points?'<small>'+(scores.includes(r)&&pts[r.n]!=null?esc(pts[r.n])+'→':'')+r.points+'점</small>':''}</li>`).join('');
      if (doc?.n === 1) pages.hidden = true;
      message(n+'쪽 · '+summary);
      check.innerHTML = `<p>내 답안지 · ${esc(target)}<br>이 정답표 · ${esc(found)}</p>
        ${extra||changed?'<p class="kl-notice">'+extra+changed+'</p>':''}
        <details open><summary>번호별 확인</summary><ol aria-label="읽은 정답과 배점">${grid}</ol></details>
        <label class="kl-ok"><input type="checkbox" autocomplete="off">문제지와 정답표를 대조했습니다.</label>
        <div><button type="button" class="btn pri" data-kl-apply disabled>${rows.length}문항 반영</button>
          <button type="button" class="link" data-kl-stop>취소</button></div>`;
      check.hidden = false;
      const ok = $('.kl-ok input'), add = $('[data-kl-apply]');
      ok.onchange = e => { e.stopPropagation(); add.disabled = !ok.checked; };
      $('[data-kl-stop]').onclick = () => { clear(); pick.focus(); };
      add.onclick = () => {
        if (!live(token) || !ok.checked) return;
        if (Number(page.value) !== n || !allowed()) {
          dismiss();
          return message('쪽 번호나 채점표가 바뀌었습니다. 이 쪽을 다시 읽어 주세요.');
        }
        add.disabled = true;
        apply(sheet.text, summary+(missing.length?' · 나머지 '+missing.length+'문항 유지':''));
      };
      info.focus({preventScroll:true});
      info.scrollIntoView({block:'start'});
    } catch {
      if (live(token)) message('이 쪽에서 정답표를 읽지 못했습니다. 번호와 정답을 확인해 직접 입력해 주세요.');
    } finally { if (live(token)) read.disabled = false; }
  }
  return change;
}
