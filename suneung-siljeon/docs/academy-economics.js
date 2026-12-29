// 로컬 문서에서만 동작합니다. 예시를 닫으면 작성하던 조건으로 돌아갑니다.
const $ = id => document.getElementById(id);
const inputs = [...document.querySelectorAll('#conditions input')];
const terms = ['price', 'refund', 'fee'];
const rows = ['revenue', 'returned', 'charged', 'labor', 'other', 'contribution'];
const example = { count: '12', free: '0', price: '50,000', refund: '5', fee: '3', minutes: '45',
  hourly: '20,000', variable: '2,000', fixed: '300,000' };
const number = n => n.toLocaleString('ko-KR');
const hint = $('hint').textContent;
let original = null;
let submitted = false;

// 요율은 0.01% 단위, 시간은 분 단위입니다. 원으로 바꾸기 전에는 모두 정수로 계산합니다.
const rate = 10000n;
const won = 60n * rate * rate;
const ceil = (n, d) => (n + d - 1n) / d;

function calculate({ count, free, price, refund, fee, minutes, hourly, variable, fixed }, unpriced) {
  const kept = (rate - refund) * (rate - fee) * 60n;
  const revenue = price * won;
  const returned = revenue * refund / rate;
  const charged = (revenue - returned) * fee / rate;
  const labor = minutes * hourly * rate * rate;
  const other = variable * won;
  const contribution = revenue - returned - charged - labor - other;
  // 무료 학원 수는 고정한 채 필요한 유료 수를 구한다. 무료 지원비는 마지막까지 반올림하지 않는다.
  const total = count + free;
  const freeCost = free * (labor + other);
  const overhead = fixed * won + freeCost;
  const profit = count * contribution - overhead;
  const cost = fixed * won + total * (labor + other);
  let breakEven = null;
  if (contribution > 0n) breakEven = ceil(overhead, contribution);
  else if (!contribution && !overhead) breakEven = 0n;
  let minimum = null;
  if (count && kept) minimum = ceil(cost, count * kept);
  else if (count && !cost) minimum = 0n;
  const totals = { revenue: revenue * count, returned: returned * count, charged: charged * count,
    labor: labor * total, other: other * total, contribution: contribution * count - freeCost };
  return { count, free, freeCost, overhead, totals, unpriced, price, kept, revenue, returned, charged, labor, other,
    contribution, profit, breakEven, minimum };
}

function money(n) {
  const amount = ((n < 0n ? -n : n) + won / 2n) / won;
  if (n && !amount) return n < 0n ? '손실 1원 미만' : '1원 미만';
  return (n < 0n ? '−' : '') + number(amount) + '원';
}

function explain({ count, price, kept, overhead, contribution, profit, breakEven, minimum, unpriced }) {
  if (unpriced) return '유료 학원은 0곳입니다. 이용료와 두 요율을 입력하면 손익분기 유료 수를 계산합니다.';
  if (!count) return '유료 학원이 0곳이라 최소 가격 계산을 보류합니다. 손익분기 수는 입력한 이용료 기준입니다.';
  if (!kept) return '환불률 또는 결제 수수료율이 100%여서 이용료를 높여도 남는 금액이 없습니다.';
  if ((minimum !== null && minimum > BigInt($('price').dataset.max)) ||
      (breakEven !== null && breakEven > BigInt($('count').dataset.max))) {
    return '계산한 손익분기 학원 수나 최소 가격이 이 문서의 입력 한도를 넘습니다. 이용 조건과 비용을 다시 확인하세요.';
  }
  if (contribution < 0n) return '현재 이용료로는 유료 학원이 한 곳 늘 때마다 손실이 ' + money(-contribution) + '만큼 커집니다.';
  if (!contribution) return overhead ? '유료 학원당 기여이익이 0원이라 무료 지원비와 고정비를 충당할 수 없습니다.'
    : '학원당 기여이익과 고정비가 모두 0원이라 학원 수와 관계없이 월 손익은 0원입니다.';
  if (!overhead) return '고정비가 없어 첫 학원부터 흑자입니다.';
  if (profit < 0n) return '적자를 피하려면 같은 이용료로 유료 학원 ' + number(breakEven - count) +
    '곳이 더 필요합니다. 유료 수를 유지한다면 한 곳당 ' + number(minimum - price) + '원이 더 필요합니다.';
  if (!profit) return '이번 달 매출과 비용이 같습니다. 유료 학원이 한 곳 줄면 적자가 됩니다.';
  if (count === breakEven) return '현재 이용료로는 유료 학원이 한 곳만 줄어도 적자가 됩니다.';
  return '현재 이용료로는 유료 학원이 ' + number(count - breakEven) + '곳 줄어도 적자가 나지 않습니다.';
}

function read(input) {
  const raw = input.value.trim();
  if (!raw && input.id === 'free') return { value: 0n, display: '0' };
  if (!raw) return { missing: true, error: '값을 입력하세요.' };
  const percent = input.inputMode === 'decimal';
  const max = BigInt(input.dataset.max);
  const error = percent ? '0부터 100까지 소수 둘째 자리 이내로 입력하세요.'
    : '0부터 ' + number(max) + '까지 정수로 입력하세요.';
  const pattern = percent ? /^\d+(?:\.\d{1,2})?$/ : /^(?:\d+|\d{1,3}(?:,\d{3})+)$/;
  if (raw.length > 16 || !pattern.test(raw)) return { error };
  const [whole, fraction = ''] = raw.replaceAll(',', '').split('.');
  const value = percent ? BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')) : BigInt(whole);
  if (value > (percent ? max * 100n : max)) return { error };
  return { value, display: number(BigInt(whole)) + (fraction ? '.' + fraction : '') };
}

function display(result, message) {
  const dash = '—';
  const loss = result && result.profit < 0n;
  $('profit').toggleAttribute('data-loss', !!loss);
  $('profit').textContent = !result ? dash : loss ? '적자 ' + money(-result.profit)
    : result.profit ? '흑자 ' + money(result.profit) : '0원';
  $('break-even').textContent = !result ? dash : result.unpriced ? '계산 보류' : result.breakEven === null ? '도달 불가'
    : number(result.breakEven) + '곳';
  $('minimum').textContent = !result ? dash : !result.count ? '계산 보류'
    : result.minimum === null ? '도달 불가' : number(result.minimum) + '원';
  for (const key of rows) {
    const known = result && (!result.unpriced || key === 'labor' || key === 'other');
    $(key + '-one').textContent = known ? money(result[key]) : dash;
    $(key + '-total').textContent = result ? money(result.totals[key]) : dash;
  }
  const trial = result?.free ? '무료 시범 ' + number(result.free) + '곳 비용 ' + money(result.freeCost) + ' 포함. ' : '';
  const text = result ? trial + explain(result) : message;
  if ($('guide').textContent !== text) $('guide').textContent = text;
}

// 무료 기본값만 있는 상태는 빈 양식으로 인쇄할 수 있다.
function isBlank() {
  return inputs.every(el => !el.value.trim() || (el.id === 'free' && read(el).value === 0n));
}

function update() {
  const data = {};
  const trialOnly = read($('count')).value === 0n && read($('free')).value > 0n;
  let missing = 0, invalid = 0, unpriced = false;
  for (const el of inputs) {
    const item = read(el);
    if (terms.includes(el.id)) {
      el.required = !trialOnly;
      if (trialOnly && item.missing) {
        // 미정인 이용 조건은 화면에 남기되 매출 없는 달의 비용은 계산한다.
        unpriced = true;
        item.value = 0n;
        item.missing = false;
        item.error = '';
      }
    }
    const unit = $(el.id + '-unit').textContent;
    const error = $(el.id + '-error');
    const show = item.error && (!item.missing || submitted);
    error.hidden = !show;
    error.textContent = show ? item.error : '';
    if (show) el.setAttribute('aria-invalid', 'true');
    else el.removeAttribute('aria-invalid');
    $(el.id + '-value').textContent = (item.display ?? '_____') + unit;
    if (item.missing) missing++;
    else if (item.error) invalid++;
    else data[el.id] = item.value;
  }
  if (missing || invalid) {
    const message = invalid ? '입력 범위를 벗어나거나 형식이 맞지 않는 항목이 있습니다.'
      : isBlank() ? '이용 조건과 운영비를 입력하면 결과가 나옵니다.'
      : '아직 입력하지 않은 항목이 ' + missing + '개 있습니다.';
    display(null, message);
    return isBlank() ? 'blank' : 'incomplete';
  }
  display(calculate(data, unpriced));
  return 'ready';
}

function check(allowBlank) {
  submitted = !allowBlank || !isBlank();
  const state = update();
  if (state === 'ready' || (allowBlank && state === 'blank')) return true;
  document.querySelector('input[aria-invalid=true]').focus();
  return false;
}

$('example').addEventListener('click', () => {
  const entering = !original;
  const values = entering ? example : original;
  original = entering ? Object.fromEntries(inputs.map(el => [el.id, el.value])) : null;
  for (const el of inputs) el.value = values[el.id];
  $('demo-result').hidden = !entering;
  $('example').textContent = entering ? '내 입력으로 복귀' : '가상 예시';
  $('mode').textContent = entering ? '가상 예시' : '직접 입력';
  $('hint').textContent = entering ? '가상의 숫자입니다. ‘내 입력으로 복귀’를 누르면 앞서 작성한 값이 돌아옵니다.' : hint;
  submitted = false;
  update();
});
for (const input of inputs) {
  if (input.inputMode === 'decimal') continue;
  input.addEventListener('focus', () => {
    if (!input.value.includes(',') || read(input).error) return;
    // 표시용 쉼표를 걷어 낸 뒤 기존 숫자를 바로 바꿔 쓸 수 있도록 선택합니다.
    input.value = input.value.replaceAll(',', '');
    input.select();
  });
  input.addEventListener('blur', () => {
    const { display } = read(input);
    if (display) input.value = display;
  });
}
$('conditions').addEventListener('input', update);
$('conditions').addEventListener('submit', event => {
  event.preventDefault();
  if (check(false)) $('summary').focus();
});
$('print').addEventListener('click', () => {
  if (check(true)) window.print();
});
addEventListener('pageshow', update);
addEventListener('beforeprint', update);
update();
$('inactive').hidden = true;
