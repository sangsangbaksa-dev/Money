// 월 합계와 배분액은 중간 반올림을 피하도록 소수 6자리 고정소수점으로 계산한다.
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const form = byId('calculator'), long = byId('long'), example = byId('example');
  const SCALE = 1_000_000n, USD = SCALE ** 3n, KRW = USD * SCALE;
  const models = [
    { id: 'read', title: '판독', model: 'gpt-6-luna', rates: ['0.10', '0.50', '0.20', '0.75'] },
    { id: 'solve', title: '풀이·변형', model: 'gpt-6.2-sol', rates: ['2.00', '10.00', '4.00', '15.00'] }
  ];
  const usage = [], rates = [];
  const show = (id, text) => { byId(id).textContent = text; };
  function make(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function columnNames(container, labels) {
    const head = make('div', 'matrix-head');
    head.setAttribute('aria-hidden', 'true');
    for (const name of labels) head.append(make('span', '', name));
    container.append(head);
  }

  function field(row, id, title, description, digits, value = '') {
    const label = make('label', 'field');
    const input = make('input');
    input.type = 'text';
    input.id = id;
    input.inputMode = digits ? 'decimal' : 'numeric';
    input.defaultValue = value;
    input.setAttribute('aria-label', description + ' ' + title);
    input.setAttribute('aria-describedby', 'notice');
    label.append(make('span', 'field-name', title), input);
    row.append(label);
    return input;
  }

  function usageRows(container, isLong) {
    columnNames(container, ['업무', '월 호출 수', '평균 입력 토큰', '평균 출력 토큰', '월 비용']);
    for (const m of models) {
      const key = m.id + (isLong ? '-long' : ''), title = m.title + (isLong ? ' 긴 요청' : '');
      const row = make('div', 'matrix-row'), label = make('div', 'model');
      label.append(make('strong', '', m.title), make('small', '', m.model));
      row.append(label);
      const calls = field(row, key + '-calls', '월 호출 수', title, false);
      const input = field(row, key + '-in', '평균 입력 토큰', title, true);
      const output = field(row, key + '-out', '평균 출력 토큰', title, true);
      const cost = make('div', 'subtotal'), amount = make('strong', '', '—');
      amount.id = key + '-amount';
      cost.append(make('span', 'field-name', '월 비용'), amount);
      row.append(cost);
      container.append(row);
      usage.push({ title, m, key, isLong, calls, input, output, amount });
    }
  }

  usageRows(byId('short-block'), false);
  usageRows(byId('long-rows'), true);
  const columns = ['일반 입력', '일반 출력', '긴 요청 입력', '긴 요청 출력'];
  const grid = byId('price-grid');
  columnNames(grid, ['모델별 공식 문서', ...columns]);
  for (const m of models) {
    const row = make('div', 'matrix-row');
    const link = make('a', '', m.model);
    link.href = 'https://developers.openai.com/api/docs/models/' + m.model;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    row.append(link);
    m.prices = columns.map((title, i) => {
      const input = field(row, m.id + '-rate-' + i, title, m.title + ' 단가', true, m.rates[i]);
      rates.push(input);
      return input;
    });
    grid.append(row);
  }

  const fields = [...form.querySelectorAll('input[type=text]')];
  for (const input of fields) {
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.parentElement.classList.add('field');
    const problem = make('span', 'problem');
    problem.id = input.id + '-issue';
    input.insertAdjacentElement('afterend', problem);
  }

  const decimal = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,6})?$/;
  function number(input) {
    const raw = input.value.trim();
    if (!raw || !decimal.test(raw)) return null;
    const [whole, fraction = ''] = raw.replace(/,/g, '').split('.');
    if (input.inputMode === 'numeric') return raw.includes('.') ? null : BigInt(whole);
    return BigInt(whole) * SCALE + BigInt(fraction.padEnd(6, '0'));
  }

  function money(n, unit) {
    if (n == null) return '—';
    if (unit !== USD) {
      if (n > 0n && n < unit) return '1원 미만';
      return ((n + unit / 2n) / unit).toLocaleString('ko-KR') + '원';
    }
    if (n > 0n && n * SCALE < unit) return '$0.000001 미만';
    const rounded = (n * SCALE + unit / 2n) / unit;
    const cents = String(rounded % SCALE).padStart(6, '0').replace(/0+$/, '').padEnd(2, '0');
    return '$' + (rounded / SCALE).toLocaleString('ko-KR') + '.' + cents;
  }

  let preview = null;
  function render() {
    const errors = [], missing = [], prices = new Map();
    const fail = (input, message) => {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', input.id + '-issue');
      show(input.id + '-issue', message);
      errors.push(message);
      return null;
    };
    for (const input of fields) {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
      show(input.id + '-issue', '');
      input.parentElement.dataset.print = input.value || '—';
    }
    function read(input, title, required = true, positive = false) {
      const key = input.getAttribute('aria-label') || title;
      if (!input.value.trim() && !input.dataset.bad) {
        if (required) missing.push(key);
        return null;
      }
      const n = number(input);
      if (n === null) return fail(input, key + (input.inputMode === 'numeric' ?
        ' 항목에는 정수를 입력하세요.' : ' 항목에는 소수점 아래 여섯 자리까지 입력할 수 있습니다.'));
      if (positive && !n) return fail(input, key + ' 항목에는 0보다 큰 수를 입력하세요.');
      return n;
    }
    byId('long-block').hidden = !long.checked;
    long.setAttribute('aria-expanded', String(long.checked));
    for (const input of rates) prices.set(input, read(input, '', true, true));
    const changed = rates.some(input => input.value !== input.defaultValue);
    byId('defaults').disabled = !!preview || !changed;
    show('price-state', changed ? '직접 수정한 단가' : '공식 단가 기준');
    show('mode', preview ? '가상 예시 · 실제 사용량 아님' : '직접 입력');

    let total = 0n, reading = 0n, ready = true;
    for (const r of usage) {
      r.amount.textContent = '—';
      if (r.isLong && !long.checked) continue;
      const count = read(r.calls);
      const required = count !== null && count > 0n;
      let input = read(r.input, '', required), output = read(r.output, '', required);
      if (count === 0n && (input || output)) {
        fail(r.calls, r.title + ' 호출 수가 0이면 평균 토큰도 비우거나 0으로 바꾸세요.');
      }
      if (required && input !== null) {
        if (!r.isLong && (input === 0n || input > 272000n * SCALE)) {
          input = fail(r.input, '일반 요청의 평균 입력은 0보다 크고 272,000 이하여야 합니다. 긴 요청은 따로 넣으세요.');
        } else if (r.isLong && input <= 272000n * SCALE) {
          input = fail(r.input, '긴 요청에는 입력이 272,000토큰을 초과한 호출만 넣으세요.');
        }
      }
      if (required && input !== null && output !== null) {
        if (output > 128000n * SCALE) output = fail(r.output, '평균 출력이 모델의 최대 출력 128,000토큰을 넘었습니다.');
        else if (input + output > 1050000n * SCALE || (r.m.id === 'solve' && input > 922000n * SCALE)) {
          input = fail(r.input, '한 번에 처리할 수 있는 토큰 수를 넘었습니다. 월 합계를 호출 수로 나누었는지 확인하세요.');
        }
      }
      const offset = r.isLong ? 2 : 0;
      const inRate = prices.get(r.m.prices[offset]), outRate = prices.get(r.m.prices[offset + 1]);
      if (count === null || (required && (input === null || output === null)) ||
          [r.calls, r.input, r.output].some(f => f.hasAttribute('aria-invalid')) || !inRate || !outRate) {
        ready = false;
        continue;
      }
      const subtotal = count === 0n ? 0n : count * (input * inRate + output * outRate);
      r.amount.textContent = money(subtotal, USD);
      total += subtotal;
      if (r.m.id === 'read') reading += subtotal;
    }

    const fx = read(byId('fx'), '환율', false, true);
    const schools = read(byId('schools'), '학원 수', false, true);
    const students = read(byId('students'), '수강생 수', false, true);
    const won = ready && fx ? total * fx : null;
    show('dollars', money(ready ? total : null, USD));
    show('total', money(won, KRW));
    show('jump-total', won !== null ? money(won, KRW) : ready ? money(total, USD) : '');
    show('per-school', money(schools ? won : null, schools ? KRW * schools : KRW));
    show('per-student', money(students ? won : null, students ? KRW * students : KRW));
    byId('mix').hidden = !ready || !total;
    if (ready && total) {
      const part = Number((reading * 1000n + total / 2n) / total);
      byId('split').value = part / 10;
      show('read-share', '판독 ' + part / 10 + '%');
      show('solve-share', '풀이·변형 ' + (1000 - part) / 10 + '%');
    }
    const excluded = !long.checked && usage.some(r => r.isLong && number(r.calls));
    byId('notice').classList.toggle('ready', !errors.length && !missing.length && !!fx && !!schools && !!students && !excluded);
    const message = errors[0] || (preview ? '계산을 보여 주기 위한 가상 수치입니다. 내 입력으로 돌아가면 이전 값이 복원됩니다.' :
      missing.length ? missing[0] + (missing[0].endsWith('수') ? '를' : '을') + ' 입력하세요. 사용하지 않은 업무는 호출 수에 0을 넣으세요.' :
      !fx ? '원화로 보려면 적용할 환율을 입력하세요.' :
      !schools || !students ? '학원 수와 수강생 수를 입력하면 각각의 평균 원가를 볼 수 있습니다.' :
      excluded ? '긴 요청의 입력값을 제외했습니다. 포함하려면 긴 요청을 다시 선택하세요.' :
      '입력한 값으로 계산했습니다. 결과는 크레딧을 적용하기 전 예상 원가입니다.');
    show('notice', message);
    byId('notice').classList.toggle('error', !!errors.length);
  }

  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', event => {
    const input = event.target;
    if (input.type === 'text') {
      if (input.value.length > 24 || /[^\d.,eE+ -]/.test(input.value)) {
        input.value = '';
        input.dataset.bad = '1';
      } else delete input.dataset.bad;
    }
    render();
  });
  function defaults() {
    for (const input of rates) { input.value = input.defaultValue; delete input.dataset.bad; }
  }
  byId('defaults').onclick = () => { defaults(); render(); };
  example.onclick = () => {
    if (preview) {
      for (const [input, value, bad] of preview.fields) {
        input.value = value;
        if (bad) input.dataset.bad = '1'; else delete input.dataset.bad;
      }
      long.checked = preview.long;
      preview = null;
    } else {
      preview = { long: long.checked, fields: fields.map(f => [f, f.value, f.dataset.bad]) };
      const sample = {
        'read-calls': '1200', 'read-in': '5000', 'read-out': '1000',
        'solve-calls': '400', 'solve-in': '3000', 'solve-out': '900',
        fx: '1400', schools: '4', students: '120'
      };
      long.checked = false;
      for (const f of fields) { f.value = sample[f.id] || ''; delete f.dataset.bad; }
      defaults();
    }
    for (const f of fields) f.readOnly = !!preview;
    long.disabled = !!preview;
    example.setAttribute('aria-pressed', String(!!preview));
    example.textContent = preview ? '내 입력으로 돌아가기' : '가상 예시 보기';
    render();
  };
  byId('print').onclick = () => window.print();
  byId('offline').hidden = true;
  byId('print').disabled = example.disabled = false;
  render();
})();
