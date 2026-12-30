(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const format = n => n.toLocaleString('ko-KR');
  const fields = [
    ['reuse', '두 번째 시험', { solo:'혼자 완료', help:'도움받음', no:'사용 안 함' }],
    ['review', '오류 검수', { clear:'이상 없음', issue:'오류 남음' }],
    ['budget', '월 예산', { none:'0원', some:'0원 초과' }],
    ['decision', '도입 결정', { interest:'구두 의향', wait:'검토 중', yes:'승인', no:'거절' }],
    ['payment', '첫 달 수납', { free:'무료 체험', wait:'미입금', paid:'입금 확인' }],
    ['gross', '입금액'], ['refund', '환불액'],
    ['renewal', '다음 달 수납', {
      early:'기한 전', unknown:'입금 미확인', wait:'미입금', free:'무료 연장',
      paid:'입금 확인', partial:'일부 환불', full:'전액 환불'
    }]
  ];
  const samples = [
    ['solo','clear','some','yes','paid','60,000','10,000','partial'],
    ['help','clear','some','interest','free'],
    ['no','issue','none','no','free'],
    ['solo','clear','some','yes','wait'],
    ['solo','clear','some','yes','paid','40,000','40,000'],
    ['','','','wait','']
  ];
  const rows = $('rows');
  let serial = 0, direct = null, removing = null, target = null;

  function element(name, cls, text) {
    const node = document.createElement(name);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function append(values = []) {
    const code = 'A' + String(++serial).padStart(2, '0');
    const row = rows.insertRow();
    row.id = code;
    const title = element('th', '', code);
    title.scope = 'row';
    row.append(title);
    fields.forEach(([key, label, choices], i) => {
      const cell = row.insertCell();
      const input = element(choices ? 'select' : 'input');
      input.id = code + '-' + key;
      input.dataset.key = key;
      input.setAttribute('aria-label', code + ' ' + label + (choices ? '' : ' 원'));
      if (choices) {
        input.add(new Option('미확인', ''));
        for (const [value, text] of Object.entries(choices)) input.add(new Option(text, value));
        if (key === 'renewal') input.setAttribute('aria-describedby', 'basis');
      } else {
        input.inputMode = 'numeric';
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.setAttribute('aria-describedby', input.id + '-error');
      }
      input.value = values[i] || '';
      const mobile = element('label', '', label + (choices ? '' : '(원)'));
      mobile.htmlFor = input.id;
      cell.append(mobile, input, element('span', 'paper'));
      if (!choices) {
        const err = element('small', 'issue');
        err.id = input.id + '-error';
        err.hidden = true;
        cell.append(err);
      }
    });
    const edit = row.insertCell();
    edit.className = 'screen edit';
    const remove = element('button', '', '삭제');
    remove.type = 'button';
    remove.setAttribute('aria-label', code + ' 삭제');
    remove.onclick = () => {
      removing = row;
      $('question').textContent = code + ' 행을 지울까요?';
      $('discard').returnValue = '';
      $('discard').showModal();
    };
    edit.append(remove);
    return row;
  }

  function amount(input, active, isRefund, gross) {
    input.disabled = !active;
    const raw = input.value.trim();
    // 비어 있는 환불액은 0원으로 가정하지 않는다. 구분 쉼표는 세 자리씩만 허용한다.
    const valid = /^(?:0|[1-9]\d{0,8}|[1-9]\d{0,2}(?:,\d{3}){1,2})$/.test(raw);
    const value = valid ? Number(raw.replaceAll(',', '')) : null;
    let error = '';
    if (active) {
      if (!raw) error = isRefund ? '없으면 0 입력' : '입금액 입력';
      else if (!valid) error = '숫자 9자리 이내';
      else if (!isRefund && !value) error = '1원 이상 입력';
      else if (isRefund && gross !== null && value > gross) error = '입금액 초과';
    }
    const msg = $(input.id + '-error');
    msg.textContent = error;
    msg.hidden = !error;
    input.setAttribute('aria-invalid', String(!!error));
    input.nextElementSibling.textContent = !active ? '—' : error ? '재확인' : format(value);
    return active && !error ? value : null;
  }

  function read(row) {
    const r = { id:row.id };
    row.querySelectorAll('select:not([data-key="renewal"])').forEach(select => {
      r[select.dataset.key] = select.value;
      select.nextElementSibling.textContent = select.selectedOptions[0].text;
    });
    const active = r.payment === 'paid';
    r.gross = amount($(r.id + '-gross'), active, false);
    r.refund = amount($(r.id + '-refund'), active, true, r.gross);
    r.invalid = active && (r.gross === null || r.refund === null);
    const next = $(r.id + '-renewal');
    next.disabled = !active || r.invalid || r.gross === r.refund;
    next.options[0].text = !r.payment || r.invalid ? '첫 달 미확인' : next.disabled ? '대상 아님' : '기한 미확인';
    // 첫 달 금액을 고쳐 쓰는 동안에는 다음 달 선택을 잃지 않는다.
    if (next.disabled && !r.invalid) next.value = '';
    next.nextElementSibling.textContent = r.invalid ? '첫 달 미확인' : next.selectedOptions[0].text;
    r.renewal = next.disabled ? null : next.value;
    row.classList.toggle('problem', r.review === 'issue' || r.invalid);
    return r;
  }

  // 기한이 지났지만 입금을 확인하지 못한 곳은 분모에 포함한다.
  // 시범 후 두 번째 사용과 첫 유료 이용기간 이후 재결제를 구분한다.
  function renewals(group, invalid) {
    const paid = group.filter(r => r.renewal !== null);
    const count = status => paid.filter(r => r.renewal === status).length;
    const early = count('early'), missing = count('');
    const due = paid.length - early - missing;
    const confirmed = count('paid') + count('partial');
    $('renewed').textContent = invalid ? '확인 중' : due ? confirmed + ' / ' + due + '곳' : '미측정';
    $('eligible').textContent = invalid ? '첫 달 금액을 대조한 뒤 다시 확인하세요.' :
      '첫 달 유료 ' + paid.length + '곳 · 기한 전 ' + early + '곳 · 기한 미확인 ' + missing + '곳';
    $('follow-up').textContent = invalid || !due ? '' :
      '환불 없음 ' + count('paid') + '곳 · 일부 환불 ' + count('partial') + '곳 · 전액 환불 ' + count('full') +
      '곳 · 무료 연장 ' + count('free') + '곳 · 미입금 ' + count('wait') + '곳 · 입금 미확인 ' + count('unknown') + '곳';
  }

  function update() {
    const group = Array.from(rows.rows, read);
    const n = group.length;
    const count = (k, v) => group.filter(r => r[k] === v).length;
    const missing = k => '미확인 ' + count(k, '') + '곳';
    $('count').textContent = n + '곳';
    $('empty').hidden = !!n;
    for (const id of ['register', 'overview', 'money', 'go']) $(id).hidden = !n;
    $('more').hidden = n < 4;
    $('print').disabled = !n;
    const mode = direct ? '가상 예시 · 실제 실적과 무관' : '직접 입력';
    $('mode').textContent = mode;
    $('caption').textContent = '학원별 확인 내역 · ' + mode;
    document.querySelector('.sheet-label').textContent = '수능실전 운영자용 · ' + mode;
    const paid = group.filter(r => r.payment === 'paid' && !r.invalid);
    const invalid = group.filter(r => r.invalid);
    renewals(group, invalid.length);
    const full = paid.filter(r => r.gross === r.refund).length;
    const solo = count('reuse', 'solo'), help = count('reuse', 'help');
    const issues = count('review', 'issue'), zero = count('budget', 'none');
    $('measures').replaceChildren();
    function metric(id, title, total, extra) {
      const item = element('div');
      const figure = element('dd', '', total === null ? '확인 중' : n ? total + ' / ' + n + '곳' : '—');
      figure.id = id;
      item.append(element('dt', '', title), figure, element('dd', 'detail', n ? extra : '미집계'));
      $('measures').append(item);
    }
    metric('reuse', '두 번째 시험 사용', solo + help, '혼자 ' + solo + '곳 · 도움 ' + help + '곳\n미사용 ' + count('reuse', 'no') + '곳 · ' + missing('reuse'));
    metric('clear', '검수 후 이상 없음', count('review', 'clear'), '오류 남음 ' + issues + '곳\n' + missing('review'));
    metric('known', '월 예산 확인', n - count('budget', ''), '0원 ' + zero + '곳 포함\n' + missing('budget'));
    metric('approved', '도입 승인', count('decision', 'yes'), '구두 ' + count('decision', 'interest') + '곳 · 검토 중 ' + count('decision', 'wait') + '곳\n거절 ' + count('decision', 'no') + '곳 · ' + missing('decision'));
    metric('retained', '입금 후 잔액 있음', invalid.length ? null : paid.length - full, '전액 환불 ' + full + '곳\n' + missing('payment'));
    const gross = paid.reduce((sum, r) => sum + r.gross, 0);
    const refund = paid.reduce((sum, r) => sum + r.refund, 0);
    const pending = count('payment', '');
    const money = value => invalid.length ? '합계 보류' : pending === n ? '—' : format(value) + '원';
    $('received').textContent = money(gross);
    $('returned').textContent = money(refund);
    $('balance').textContent = money(gross - refund);
    $('cash-note').textContent = n ? '입금 확인 ' + paid.length + '곳 · 금액 재확인 ' + invalid.length +
      '곳 · 무료 ' + count('payment', 'free') + '곳 · 미입금 ' + count('payment', 'wait') + '곳 · ' + missing('payment') : '';

    target = null;
    let notice = '';
    const issue = group.find(r => r.review === 'issue');
    const conflict = paid.find(r => r.decision !== 'yes');
    if (issue) {
      target = issue.id + '-review';
      notice = issue.id + (issues === 1 ? '' : ' 등 ' + issues + '곳') +
        '에 검수 오류가 남았습니다. 원인을 확인하기 전까지 해당 학원의 도입을 보류하세요.';
    } else if (invalid.length) {
      const r = invalid[0];
      target = r.id + (r.gross === null ? '-gross' : '-refund');
      notice = r.id + '의 입금액과 환불액을 대조하세요. 확인을 마칠 때까지 합계를 표시하지 않습니다.';
    } else if (conflict) {
      target = conflict.id + '-decision';
      notice = conflict.id + '의 입금을 확인했습니다. 도입 승인을 따로 확인하세요.';
    } else if (n) {
      notice = '첫 시범 이후 혼자 다시 사용하고, 검수 오류가 없으며, 0원보다 큰 예산을 확인한 학원은 ' +
        group.filter(r => r.reuse === 'solo' && r.review === 'clear' && r.budget === 'some').length +
        '곳입니다. 가격과 비용은 학원별 실측표에서 대조하세요.';
    }
    $('attention').textContent = notice;
    $('attention').classList.toggle('warning', !!target);
    $('locate').hidden = !target;
  }

  function add() {
    const row = append();
    update();
    row.querySelector('select').focus();
  }
  $('add').onclick = $('more').onclick = add;
  $('locate').onclick = () => $(target)?.focus();
  $('discard').onclose = () => {
    if ($('discard').returnValue === 'remove' && removing?.isConnected) {
      const next = removing.nextElementSibling || removing.previousElementSibling;
      removing.remove();
      update();
      (next?.querySelector('select') || $('add')).focus();
    }
    removing = null;
  };
  $('register').onsubmit = e => e.preventDefault();
  $('register').oninput = update;
  $('register').onchange = update;
  $('demo').onclick = () => {
    // 예시로 전환해도 원래 입력값과 순번은 이 창에서만 유지한다.
    if (direct) {
      rows.replaceChildren(...direct.rows);
      serial = direct.serial;
      direct = null;
    } else {
      direct = { rows:[...rows.rows], serial };
      rows.replaceChildren();
      serial = 0;
      samples.forEach(append);
    }
    $('demo').textContent = direct ? '내 입력으로 돌아가기' : '가상 예시 보기';
    document.body.classList.toggle('demo', !!direct);
    update();
  };
  $('print').onclick = () => window.print();
  window.addEventListener('beforeprint', update);
  $('unavailable').hidden = true;
  $('add').disabled = $('demo').disabled = false;
  update();
})();
