(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const number = value => value.toLocaleString('ko-KR');
  const form = $('record');
  const fields = [...form.elements].filter(el => el.matches('input, select'));
  const hint = $('hint').textContent;
  let actual = null;

  // 인쇄할 때는 검증한 값과 단위만 표시한다.
  const paper = {};
  for (const el of fields) {
    const span = document.createElement('span');
    span.className = 'paper';
    el.parentElement.append(span);
    paper[el.id] = span;

    if (!el.closest('.number') && el.id !== 'date') continue;
    const message = document.createElement('p');
    message.className = 'invalid';
    message.id = el.id + '-error';
    message.hidden = true;
    el.closest('.row').after(message);
    const unit = el.closest('.number') && el.nextElementSibling;
    if (unit) unit.id = el.id + '-unit';
    el.setAttribute('aria-describedby', [unit?.id, el.getAttribute('aria-describedby'), message.id].filter(Boolean).join(' '));
  }

  function validate(el, issue) {
    const message = $(el.id + '-error');
    message.textContent = issue;
    message.hidden = !issue;
    el.setAttribute('aria-invalid', String(!!issue));
  }

  function count(el) {
    const raw = el.value.trim();
    const unit = el.nextElementSibling.textContent;
    const min = el.id === 'classes' || (unit === '초' && el.id !== 'setup') ? 1 : 0;
    const max = el.id === 'classes' ? 999 : el.id === 'cap' ? 10000000 : 999999999;
    const value = /^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/.test(raw)
      ? Number(raw.replaceAll(',', '')) : NaN;
    const valid = Number.isInteger(value) && value >= min && value <= max;
    const issue = raw && !valid ? min + '부터 ' + number(max) + '까지 정수로 입력하세요.' : '';
    validate(el, issue);
    paper[el.id].textContent = valid ? number(value) + unit : issue ? '입력 오류' : '미확인';
    return valid ? value : null;
  }

  function read() {
    const data = {};
    for (const el of fields) {
      const id = el.id;
      if (el.closest('.number')) {
        data[id] = count(el);
      } else if (id === 'date') {
        const issue = el.validity.badInput || (el.value && !/^\d{4}-\d\d-\d\d$/.test(el.value));
        validate(el, issue ? '연도 네 자리와 월, 일을 모두 확인하세요.' : '');
        data.date = issue ? '' : el.value;
        paper.date.textContent = issue ? '입력 오류' : data.date || '미정';
      } else if (id === 'known') {
        el.disabled = !!budgetIssue(data) || data.minimum === null || !data.profit;
        if (el.disabled) el.checked = false;
        data.known = el.checked;
        paper.known.textContent = el.checked ? '비용 확인 및 손익 계산 완료' : '비용 확인 또는 손익 계산 필요';
      } else {
        data[id] = el.value;
        paper[id].textContent = el.selectedOptions[0].textContent;
      }
    }
    return data;
  }

  // 한 반의 예산과 세금 포함액은 손익표의 학원당 이용료로 환산하지 않는다.
  function budgetIssue(d) {
    if (!d.scope) return ['기록지의 금액이 한 반 예산인지 학원 전체 예산인지 확인하세요.', 'scope'];
    if (d.scope !== 'academy') return ['한 반 예산만으로는 비교할 수 없습니다. 학원 전체 월 상한을 확인한 뒤 범위와 금액을 다시 입력하세요.', 'scope'];
    if (!d.classes) return ['학원 전체 예산으로 이용할 반이 몇 개인지 확인하세요.', 'classes'];
    if (!d.tax) return ['예산에 세금이 포함됐는지 확인하세요.', 'tax'];
    if (d.tax !== 'excluded') return ['세금을 제외한 월 상한을 다시 확인하고, 세금 별도와 해당 금액을 입력하세요.', 'tax'];
    if (!d.cap) return ['예산 결정자가 확인한 월 상한이 0원보다 커야 합니다.', 'cap'];
    return null;
  }

  function decision(d, a, b, net) {
    const stages = { accuracy: '미확인', reuse: '대기', price: '대기' };
    const result = (title, reason, next, stop = false) => ({ ...stages, title, reason, next, stop });

    if (d.errors === null) return result('정확성 확인 필요', '검수 후 두 묶음에 남은 오류가 모두 몇 건인지 입력하세요.', 'errors');
    if (d.errors > 0) {
      stages.accuracy = number(d.errors) + '건 남음';
      return result('검증 중단', '채점 기록을 대조해 오류 원인을 해결한 뒤 처음부터 다시 확인하세요.', 'errors', true);
    }
    stages.accuracy = '오류 없음';

    stages.reuse = '확대 중단';
    if ((a !== null && a <= 0) || (b !== null && b <= 0)) {
      const first = a !== null && a <= 0;
      return result('확대 중단', (first ? 'A' : 'B') + ' 묶음에서 시간이 줄지 않았습니다. 준비·채점·상담 중 어느 단계가 오래 걸렸는지 살펴보세요.', first ? 'newA' : 'newB', true);
    }
    if (net !== null && d.goal !== null && net < d.goal) {
      return result('확대 중단', '첫 설정과 연습을 포함하면 사전에 정한 목표까지 ' + number(d.goal - net) + '초가 더 필요합니다.', 'setup', true);
    }
    if (d.solo === 'help') return result('확대 중단', '교사가 B 묶음을 혼자 마치기 어려웠던 단계를 확인하세요.', 'solo', true);
    if (d.step === 'none') return result('확대 중단', '다음 시험에서 다시 쓸 계획이 없습니다. 이유를 먼저 확인하세요.', 'step', true);

    stages.reuse = '확인 필요';
    const missing = ['goal', 'setup', 'oldA', 'newA', 'newB', 'oldB'].find(id => d[id] === null);
    if (missing) return result('재사용 판단 보류', '목표와 첫 설정 시간, 두 묶음의 측정값을 초 단위로 모두 입력하세요.', missing);
    if (!d.solo) return result('재사용 판단 보류', '교사가 B 묶음을 혼자 마쳤는지 확인하세요.', 'solo');
    if (!d.date || !d.step) return result('재사용 판단 보류', '다음 시험일과 다시 쓸 단계를 교사와 정하세요.', d.date ? 'step' : 'date');
    stages.reuse = '조건 충족';

    stages.price = '보류';
    const issue = budgetIssue(d);
    if (issue) return result('가격 검토 보류', ...issue);
    if (d.minimum === null) return result('가격 검토 보류', '한 달 손익표에서 유료 학원 1곳의 최소 가격을 확인하세요.', 'minimum');
    if (!d.profit) return result('가격 검토 보류', '월 상한으로 계산한 학원당 기여이익을 확인하세요.', 'profit');
    if (!d.known) return result('가격 검토 보류', '지원 비용과 수수료를 확인한 뒤, 입력한 월 상한으로 계산했는지 표시하세요.', 'known');
    if (d.cap < d.minimum) return result('가격 검토 보류', '월 상한이 최소 가격보다 ' + number(d.minimum - d.cap) + '원 낮습니다. 지원 비용과 제공 범위를 다시 검토하세요.', 'minimum');
    if (d.profit !== 'positive') return result('가격 검토 보류', '기여이익이 0원 이하입니다. 학원 한 곳을 추가할 때 드는 비용을 다시 확인하세요.', 'profit');

    stages.price = '조건 충족';
    return result('다른 학원에서 재검증', '같은 조건으로 한 번 더 측정하세요. 채점 정확성부터 예산까지 모두 다시 확인합니다.');
  }

  function render() {
    const d = read();
    const calc = (fn, ...values) => values.includes(null) ? null : fn(...values);
    const sum = (x, y) => x + y;
    const diff = (x, y) => x - y;
    const a = calc(diff, d.oldA, d.newA);
    const b = calc(diff, d.oldB, d.newB);
    const net = calc((x, y, setup) => x + y - setup, a, b, d.setup);
    const seconds = n => n === null ? '미측정' : number(n) + '초';
    const delta = n => n === null ? '미측정' : n === 0 ? '변화 없음' : seconds(Math.abs(n)) + (n > 0 ? ' 단축' : ' 더 걸림');
    $('usual').textContent = seconds(calc(sum, d.oldA, d.oldB));
    $('trial').textContent = seconds(calc(sum, d.newA, d.newB));
    $('practice').textContent = seconds(d.setup);
    $('diffA').textContent = delta(a);
    $('diffB').textContent = delta(b);
    $('net').textContent = delta(net);

    const state = decision(d, a, b, net);
    $('decision').textContent = actual ? '검토 결과 · 가상 예시' : '검토 결과';
    $('decision').parentElement.toggleAttribute('data-stop', state.stop);
    for (const id of ['accuracy', 'reuse', 'price', 'reason']) {
      if ($(id).textContent !== state[id]) $(id).textContent = state[id];
    }
    if ($('result').textContent !== state.title) $('result').textContent = state.title;
    $('focus').hidden = !state.next;
    $('focus').onclick = () => $(state.next).focus();
  }

  $('demo').onclick = () => {
    const example = {
      errors: '0', goal: '120', setup: '60', oldA: '420', newA: '300', newB: '300', oldB: '390',
      solo: 'alone', date: '2027-04-17', step: 'grade', scope: 'academy', classes: '3',
      tax: 'excluded', cap: '49,000', minimum: '41,000',
      profit: 'positive', known: true
    };
    const values = actual || example;
    actual = actual ? null : Object.fromEntries(fields.map(el => [el.id, el.id === 'known' ? el.checked : el.value]));
    for (const el of fields) {
      if (el.id === 'known') el.checked = values.known;
      else el.value = values[el.id];
    }
    document.body.classList.toggle('example', !!actual);
    $('demo').textContent = actual ? '직접 입력으로' : '가상 예시';
    $('mode').textContent = actual ? '가상 예시' : '직접 입력';
    $('hint').textContent = actual ? '계산 방법을 보여 주는 가상 예시입니다. 직접 입력으로 돌아가면 작성하던 값이 그대로 남아 있습니다.' : hint;
    render();
  };
  form.onsubmit = event => event.preventDefault();
  form.oninput = event => {
    const changed = event.target.id;
    if (['scope', 'classes', 'tax', 'cap'].includes(changed)) $('profit').value = '';
    if (changed === 'profit' || changed === 'minimum') $('known').checked = false;
    render();
  };
  window.addEventListener('beforeprint', render);
  $('print').onclick = () => window.print();
  render();
  $('demo').disabled = $('print').disabled = false;
  $('inactive').hidden = true;
})();
