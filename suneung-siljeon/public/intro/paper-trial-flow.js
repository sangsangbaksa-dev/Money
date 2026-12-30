// 문항 번호와 답은 검증한 숫자로만 보관합니다. PDF의 원문과 파일 이름은 받지 않습니다.
import { practicePicker } from './paper-trial-practice.js';

export function trialAnswers(panel, review, jump, clipMisses) {
  const find = selector => panel.querySelector(selector);
  const all = selector => [...panel.querySelectorAll(selector)];
  let items = [], origin = 0, page = 1, practice, example;
  let readAlong = matchMedia('(max-width:835px)').matches;

  panel.addEventListener('input', () => { find('.error').textContent = ''; });

  function clear() {
    origin = 0;
    items = [];
    practice = example = null;
    panel.replaceChildren();
    review.replaceChildren();
    review.hidden = true;
  }
  function onPage(n) {
    page = n;
    find('[data-page]').textContent = (origin || page) + '쪽';
    find('[data-jump]').hidden = !origin || origin === page;
  }
  function show(title, hint, html, focus = true) {
    review.hidden = true;
    review.replaceChildren();
    panel.innerHTML = `<div class="step-top"><span data-page></span>
      <button type="button" class="text" data-jump>문제 쪽으로</button></div>
      <h2 id="step" tabindex="-1">${title}</h2>
      <p class="hint">${hint}</p>${html}<p class="error" role="alert"></p>`;
    find('[data-jump]').onclick = () => jump(origin);
    onPage(page);
    if (focus) focusStep();
  }
  function focusStep() {
    find('#step').focus({ preventScroll: true });
    panel.scrollIntoView({ block: panel.offsetHeight > innerHeight ? 'start' : 'nearest' });
  }
  function fail(node, text) {
    node.focus();
    find('.error').textContent = text;
    find('.error').scrollIntoView({ block: 'nearest' });
  }

  function select(focus) {
    origin = 0;
    show('문항 번호 선택', '화면에 보이는 문항 번호를 세 개까지 입력하세요. 5지선다형과 숫자 단답형을 풀 수 있습니다.', `
      <form autocomplete="off">
        <div class="numbers">${[0,1,2].map(i => `<label>
          <span class="sr">${i+1}번째 문항 번호</span>
          <input inputmode="numeric" value="${items[i]?.n ?? ''}" placeholder="예) ${7+i}"><span>번</span>
        </label>`).join('')}</div>
        <button class="primary">답안 작성</button>
      </form>`, focus);
    find('form').onsubmit = e => {
      e.preventDefault();
      const list = [];
      for (const node of all('input')) {
        const raw = node.value.trim();
        if (!raw) continue;
        if (!/^\d{1,3}$/.test(raw) || Number(raw) < 1) return fail(node, '문항 번호는 1~999 사이의 숫자로 입력하세요.');
        const n = Number(raw);
        if (list.some(q => q.n === n)) return fail(node, n + '번이 중복되었습니다. 다른 번호를 입력해 주세요.');
        list.push({ n, short: false });
      }
      if (!list.length) return fail(find('input'), '풀 문항 번호를 하나 이상 입력하세요.');
      origin = page;
      items = list;
      mark('first');
    };
  }
  function reset(sample) {
    clear();
    if (!sample) return select(false);
    example = sample;
    origin = page = sample[0].page;
    items = sample.map(q => ({ n:q.n, short:!q.choices.length, key:Number(q.answer) }));
    mark('first', false);
  }

  function input(q, value) {
    if (q.short) return `<input type="text" class="short" inputmode="numeric" aria-label="${q.n}번 단답형" placeholder="0~999" value="${value ?? ''}">`;
    const choices = example?.find(item => item.n === q.n).choices;
    return `<div class="bubbles">${[1,2,3,4,5].map(a => `<label><input type="radio" name="q${q.n}" value="${a}"${value === a ? ' checked':''}><span>${a}</span>${choices ? `<small class="prompt">${choices[a-1]}</small>` : ''}</label>`).join('')}</div>`;
  }

  function mark(mode, focus = true) {
    const key = mode === 'key', retry = mode === 'retry', editing = mode === 'edit';
    const list = retry ? items.filter(wrong) : items;
    const title = key || editing ? '정답 입력' : retry ? '오답 다시 풀기' : '답안 작성';
    const hint = key || editing ? '정답표를 보고 입력하세요. 모르는 정답은 비워 두면 채점하지 않습니다.' :
      retry ? '틀린 문항의 답을 다시 표시하세요. 처음 쓴 답은 그대로 남습니다.' :
      example ? '예시 문제는 답을 표시한 뒤 바로 채점하고 풀이를 볼 수 있습니다.' : '내 답을 먼저 표시하세요. 숫자로 답하는 문제는 단답형으로 바꾸세요.';
    const prev = key ? '내 답 수정' : retry || editing ? '결과 보기' : '문항 다시 선택';
    const next = retry ? '다시 채점' : key || editing || example ? '채점하기' : '정답 입력으로';
    show(title, hint, `<form autocomplete="off">
      ${list.map(q => `<fieldset>
        <legend>${q.n}번</legend>
        ${example ? `<p class="prompt">${example.find(item => item.n === q.n).prompt}</p>` : ''}
        ${retry || example ? '' : `<button type="button" class="option">${key || editing ? '지우기' : q.short ? '선택형으로' : '단답형으로'}</button>`}
        <div data-answer>${input(q, retry ? null : key || editing ? q.key : q.first)}</div>
      </fieldset>`).join('')}
      <button class="primary">${next}</button>
      ${!example || retry ? `<button type="button" class="text back">${prev}</button>` : ''}
    </form>`, focus);
    if (example) {
      const read = document.createElement('button');
      read.type = 'button';
      read.className = 'text read-along';
      const update = () => {
        find('form').classList.toggle('read', readAlong);
        read.textContent = readAlong ? '답안만 보기' : '문제 함께 보기';
        read.setAttribute('aria-expanded', String(readAlong));
      };
      read.onclick = () => { readAlong = !readAlong; update(); };
      find('.step-top').append(read);
      update();
    }
    const rows = all('fieldset');
    if (!retry && !example) rows.forEach((row, i) => {
      const q = list[i], option = row.querySelector('.option');
      option.setAttribute('aria-label', q.n + '번 ' + option.textContent);
      option.onclick = () => {
        if (!(key || editing)) {
          q.short = !q.short;
          option.textContent = q.short ? '선택형으로' : '단답형으로';
          option.setAttribute('aria-label', q.n + '번 ' + option.textContent);
        }
        row.querySelector('[data-answer]').innerHTML = input(q);
        find('.error').textContent = '';
        row.querySelector('input').focus();
      };
    });
    if (find('.back')) find('.back').onclick = () => {
      if (key) mark('first');
      else if (retry || editing) result();
      else if (!find('input:checked') && !all('.short').some(n => n.value) ||
          confirm('문항을 다시 선택하면 지금 쓴 답이 사라집니다. 계속할까요?')) select(true);
    };
    find('form').onsubmit = e => {
      e.preventDefault();
      const values = [];
      for (const [i, q] of list.entries()) {
        const row = rows[i];
        const raw = row.querySelector('input:checked, .short')?.value.trim();
        if (raw && !/^\d{1,3}$/.test(raw)) return fail(row.querySelector('input'), q.n + '번에 0~999 사이의 숫자를 입력하세요.');
        if (!raw && !(key || editing)) return fail(row.querySelector('input'), q.n + '번 답을 표시하세요.');
        values.push(raw ? Number(raw) : null);
      }
      list.forEach((q, i) => {
        if (key || editing) q.key = values[i];
        else if (retry) q.last = values[i];
        else q.first = q.last = values[i];
      });
      if (mode === 'first' && !example) mark('key');
      else result();
    };
  }

  function wrong(q) { return q.key !== null && q.last !== q.key; }
  function result() {
    const misses = items.filter(wrong), skipped = items.filter(q => q.key === null).length;
    const first = items.filter(q => q.key !== null && q.first !== q.key);
    const changed = items.some(q => q.first !== q.last);
    const stats = ['정답 ' + (items.length - misses.length - skipped) + '개', '오답 ' + misses.length + '개'];
    if (skipped) stats.push('미채점 ' + skipped + '개');
    show('채점 결과', stats.join(' · '), `
      <table>
        <caption class="sr">문항별 채점 결과</caption>
        <thead><tr><th>번호</th>${changed ? '<th>첫 답</th>' : ''}<th>${changed ? '최근 답' : '내 답'}</th><th>정답</th><th>결과</th></tr></thead>
        <tbody>${items.map(q => `<tr>
          <th scope="row">${q.n}번</th>${changed ? `<td>${q.first}</td>` : ''}
          <td>${q.last}</td><td>${q.key ?? '–'}</td>
          <td>${q.key === null ? '미채점' : wrong(q) ? '<b class="miss">오답</b>' : '<b class="ok">정답</b>'}</td></tr>`).join('')}</tbody>
      </table>
      ${misses.length ? `<button type="button" class="primary" data-retry>오답 ${misses.length}개 다시 풀기</button>` : ''}
      <div class="other">
        ${example ? '' : `<button type="button" class="text" data-edit>${skipped ? '정답 입력·수정' : '정답 수정'}</button>`}
        <button type="button" class="text" data-again>${example ? (origin === 1 ? '다음 3문제 풀기' : '처음 3문제 풀기') : '다른 문제 풀기'}</button>
      </div>
      ${example ? `<details class="solutions"><summary>해설 보기</summary>
        ${example.map(q => `<p><b>${q.n}번  ·  ${q.concept}</b>${q.explanation}</p>`).join('')}</details>` : ''}
      ${misses.length || first.length ? `<div class="print">
        ${misses.length ? '<button type="button" data-trial-clip>오답 시험지 만들기</button>' : ''}
        ${first.length ? '<button type="button" data-print>복습표 인쇄</button>' : ''}
        <p class="hint">${misses.length ? '틀린 문항을 PDF에서 잘라 시험지로 인쇄합니다. ' : ''}${first.length ? '복습표에는 쪽수와 처음 틀린 번호만 나옵니다.' : ''}</p></div>` : ''}`, false);
    // 정답을 고치거나 오답을 다시 풀어도 고른 과목은 이 결과 안에서 유지한다.
    practice ??= practicePicker(!!example);
    if (practice) panel.append(practice);
    focusStep();
    if (misses.length) {
      const button = find('[data-trial-clip]');
      const questions = misses.map(q => ({number:q.n, page:origin}));
      button.onclick = () => clipMisses(button, questions);
      find('[data-retry]').onclick = () => {
        mark('retry');
        if (page !== origin) jump(origin);
      };
    }
    if (!example) find('[data-edit]').onclick = () => mark('edit');
    find('[data-again]').onclick = () => {
      if (!confirm('지금 본 결과를 닫고 다른 문제를 풀까요? 이 결과는 저장되지 않습니다.')) return;
      if (example) jump(origin === 1 ? 2 : 1);
      else reset();
    };
    if (first.length) {
      review.innerHTML = `<h1>오답 복습표</h1><p>문제지 ${origin}쪽</p>
        <ul>${first.map(q => `<li>${q.n}번</li>`).join('')}</ul>`;
      review.hidden = false;
      find('[data-print]').onclick = () => {
        try { window.print(); } catch { find('.error').textContent = '브라우저 메뉴에서 인쇄를 선택해 주세요.'; }
      };
    }
  }

  return { reset, clear, onPage, started: () => example
    ? items.some(q => q.first !== undefined) || !!find('input:checked') || all('.short').some(i => i.value)
    : !!items.length || all('.numbers input').some(i => i.value) };
}
