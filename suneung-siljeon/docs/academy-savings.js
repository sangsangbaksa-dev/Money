// 같은 학원·같은 PDF의 제작 과정을 비교한다. 금액 판정은 표시용 반올림 전에 한다.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const form = document.querySelector('form');
  const fields = [...form.querySelectorAll('input, select')];
  const fmt = n => n.toLocaleString('ko-KR');
  const abs = n => n < 0n ? -n : n;
  const known = (...values) => values.every(v => v != null);
  const periods = ['first', 'again'];
  const hints = {
    count:'1~1,000회 사이의 정수를 입력하세요.',
    cost:'0~100,000,000원 사이의 정수를 입력하세요.',
    hourly:'0~1,000,000원 사이의 정수를 입력하세요.',
    print:'0~1,000,000원 사이의 정수를 입력하세요.',
    time:'0~1,440분으로 입력하세요. 소수 첫째 자리나 분과 초(1:30)로 적을 수 있습니다.'
  };
  const max = { count:1000n, cost:100000000n, hourly:1000000n, print:1000000n };
  let original;

  // 시간은 초 단위로 바꿔 합산한다. 빈칸과 생략한 작업(0)을 구별한다.
  function number(text, kind) {
    if (text.length > 16) return null;
    if (kind === 'time') {
      const match = /^(\d+)(?:\.(\d)|:([0-5]\d))?$/.exec(text);
      if (!match) return null;
      const total = BigInt(match[1]) * 60n + BigInt(match[2] || 0) * 6n + BigInt(match[3] || 0);
      return total <= 86400n ? total : null;
    }
    if (!/^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+)$/.test(text)) return null;
    const n = BigInt(text.replaceAll(',', ''));
    return n <= max[kind] && (kind !== 'count' || n > 0n) ? n : null;
  }

  function duration(seconds) {
    const min = seconds / 60n, sec = seconds % 60n;
    return (min || !sec ? fmt(min) + '분' : '') + (min && sec ? ' ' : '') + (sec ? sec + '초' : '');
  }
  const difference = s => s == null ? '—' : s === 0n ? '차이 없음'
    : duration(abs(s)) + (s > 0n ? ' 단축' : ' 증가');
  function valueText(units) {
    const n = (abs(units) + 1800n) / 3600n;
    return units && !n ? '1원 미만' : fmt(n) + '원';
  }
  function compare(units) {
    return units == null ? '—' : !units ? '비용과 같음' : valueText(units) + (units > 0n ? ' 여유' : ' 부족');
  }
  function total(inputs, key) {
    const times = [0, 1, 2, 3].map(step => inputs[key + '-' + step]);
    return known(...times) ? times.reduce((a, b) => a + b) : null;
  }

  function measure(inputs, run) {
    const old = total(inputs, run + '-old'), current = total(inputs, run + '-new');
    const diff = known(old, current) ? old - current : null;
    $(run + '-old').textContent = old == null ? '—' : duration(old);
    $(run + '-new').textContent = current == null ? '—' : duration(current);
    $(run + '-diff').textContent = diff == null ? '미측정' : difference(diff);
    return diff;
  }

  function monthly({ monthly:n, hourly, fee, extra, start, cancel }, first, again, run) {
    const initial = run === 'first';
    const saved = !n ? null : initial
      ? n === 1n ? first : known(first, again) ? first + (n - 1n) * again : null
      : again == null ? null : n * again;
    const removed = start === 'none' || (initial && start === 'again') ? 0n : cancel;
    const printCost = known(n, extra) ? n * extra : null;
    const outlay = known(fee, printCost, removed) ? fee + printCost - removed : null;
    // 시간 가치는 원 단위로 반올림하지 않고 원×초로 보관한다.
    const worth = known(saved, hourly) ? saved * hourly : null;
    const net = known(worth, outlay) ? worth - outlay * 3600n : null;
    const required = outlay == null ? '—' : outlay <= 0n ? '0분' : hourly == null ? '—'
      : hourly ? fmt((outlay * 60n + hourly - 1n) / hourly) + '분' : '시간으로 충당 불가';
    const set = (id, text) => { $(run + '-' + id).textContent = text; };
    set('saved', difference(saved));
    set('value', worth == null ? '—' : (worth < 0n ? '−' : '') + valueText(worth));
    set('fee', fee == null ? '—' : fmt(fee) + '원');
    set('cancelled', removed == null ? '—' : fmt(removed) + '원');
    set('printCost', printCost == null ? '—' : fmt(printCost) + '원');
    set('outlay', outlay == null ? '—' : !outlay ? '차이 없음' :
      fmt(abs(outlay)) + (outlay > 0n ? '원 증가' : '원 절감'));
    set('breakEven', required);
    set('net', compare(net));
    $(run + '-net').classList.toggle('short', net != null && net < 0n);
    return net;
  }

  function guide(first, again) {
    if (first < 0n && again >= 0n) return '첫 달은 비용에 못 미칩니다. 같은 PDF를 반복해서 쓰는 달부터 시간 가치를 합쳐 비용을 충당합니다.';
    if (again < 0n) return '재사용을 반복해도 시간 가치와 해지 금액을 합한 값이 비용에 못 미칩니다.';
    if (first === 0n || again === 0n) return '시간 가치까지 합했을 때 비용과 같은 달이 있습니다. 다음 제작에서도 시간을 다시 재 보세요.';
    return '두 경우 모두 시간 가치를 더하면 비용을 충당합니다. 실제 지출이 달라지는 금액은 현금 지출 행에서 확인하세요.';
  }

  function render() {
    const inputs = {}, invalid = [], missing = [];
    const off = $('start').value === 'none';
    $('cancel-row').hidden = off;
    $('cancel').disabled = off;
    for (const el of fields) {
      const kind = el.dataset.kind, raw = el.value.trim();
      if (el.tagName === 'SELECT') {
        inputs[el.id] = raw;
        el.nextElementSibling.textContent = el.selectedOptions[0].textContent;
        continue;
      }
      const n = el.disabled ? 0n : number(raw, kind);
      inputs[el.id] = n;
      const error = n == null && raw.length > 0;
      if (error) invalid.push(el);
      else if (n == null) missing.push(el);
      el.setAttribute('aria-invalid', String(error));
      if (error) el.setAttribute('aria-describedby', 'error');
      else el.removeAttribute('aria-describedby');
      el.nextElementSibling.textContent = n == null ? '—' : kind === 'time' ? duration(n) : fmt(n);
    }
    const bad = invalid[0], next = bad || missing[0];
    $('error').hidden = !bad;
    $('error').textContent = bad ? bad.getAttribute('aria-label') + ' · ' + hints[bad.dataset.kind] : '';
    const n = inputs.monthly;
    $('period').textContent = n
      ? '첫 달은 새로 1회' + (n > 1n ? ', 재사용 ' + fmt(n - 1n) + '회' : '') + '로 계산합니다. 이후에는 매달 같은 PDF를 ' + fmt(n) + '회 다시 씁니다.'
      : '첫 달에 한 번 새로 만들고 이후에는 같은 PDF를 다시 쓴다고 가정합니다.';
    const a = measure(inputs, 'first'), b = measure(inputs, 'again');
    const [first, again] = periods.map(p => monthly(inputs, a, b, p));
    const message = bad ? '입력 형식을 확인하세요. 확인 전인 결과는 비워 둡니다.'
      : next && !fields.some(el => el.tagName === 'INPUT' && el.value) ? '월 비용부터 적으면 필요한 단축 시간을 먼저 볼 수 있습니다.'
      : next ? '다음으로 확인할 항목은 ' + next.getAttribute('aria-label') + '입니다.'
        : guide(first, again);
    if ($('guide').textContent !== message) $('guide').textContent = message;
    $('focus').hidden = !next;
    $('focus').onclick = () => next?.focus();
  }

  function sample() {
    const values = { monthly:'6', hourly:'24,000', fee:'60,000', extra:'600', start:'again', cancel:'12,000' };
    const runs = { 'first-old':[6,14,12,6], 'first-new':[12,9,8,6], 'again-old':[5,14,12,6], 'again-new':[2,3,5,3] };
    for (const [key, times] of Object.entries(runs)) times.forEach((t, i) => { values[key + '-' + i] = t; });
    return values;
  }

  $('demo').onclick = () => {
    const values = original || sample();
    original = original ? null : Object.fromEntries(fields.map(el => [el.id, el.value]));
    for (const el of fields) el.value = values[el.id];
    $('mode').textContent = original ? '가상 예시' : '직접 입력';
    $('demo').textContent = original ? '직접 입력으로' : '가상 예시';
    $('sample').hidden = !original;
    document.body.classList.toggle('example', !!original);
    render();
  };
  form.onsubmit = e => e.preventDefault();
  form.oninput = form.onchange = render;
  window.addEventListener('beforeprint', render);
  $('print').onclick = $('print-result').onclick = () => window.print();
  render();
  $('demo').disabled = $('print').disabled = $('print-result').disabled = false;
  $('inactive').hidden = true;
})();
