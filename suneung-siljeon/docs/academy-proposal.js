// 한 반의 시험 1회가 기준입니다. 빈칸은 입력된 0과 구분합니다.
(() => {
  'use strict';
  const find = id => document.getElementById(id);
  const form = document.querySelector('form');
  const buttons = [find('print'), find('print-bottom')];
  const date = find('meeting');
  const group = new Intl.NumberFormat('ko-KR');
  const number = n => group.format(n);
  const bounds = {
    classes: [1, 999], exams: [1, 999],
    manual: [1, 999999], photo: [1, 999999], review: [0, 999999],
    budget: [0, 9999999999], price: [0, 9999999999]
  };

  function duration(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor(seconds / 60) % 60;
    const s = seconds % 60;
    return [h && number(h) + '시간', m && m + '분', s && s + '초'].filter(Boolean).join(' ') || '0초';
  }

  function difference(seconds) {
    if (seconds === 0) return '차이 없음';
    return duration(Math.abs(seconds)) + (seconds > 0 ? ' 더 걸림' : ' 덜 걸림');
  }

  function show(id, text, blank = '미정') {
    const output = find('out-' + id);
    output.toggleAttribute('data-empty', text == null);
    const next = text ?? blank;
    if (output.textContent !== next) output.textContent = next;
  }

  function error(input, message) {
    find(input.id + '-error').textContent = message;
    input.setAttribute('aria-invalid', String(!!message));
  }

  function read(id, [min, max]) {
    const input = find(id);
    const value = input.value.trim();
    error(input, '');
    if (!value) return null;
    const n = Number(value.replaceAll(',', ''));
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value) || !Number.isSafeInteger(n) || n < min || n > max) {
      error(input, number(min) + '부터 ' + number(max) + ' 사이의 정수로 적어 주세요.');
      return null;
    }
    return n;
  }

  function meeting() {
    const today = new Date();
    date.min = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map(n => String(n).padStart(2, '0')).join('-');
    date.max = '9999-12-31';
    error(date, date.validity.valid ? '' : '오늘 또는 그 이후의 날짜를 선택해 주세요.');
    if (!date.value || !date.validity.valid) return null;
    const [year, month, day] = date.value.split('-').map(Number);
    return year + '년 ' + month + '월 ' + day + '일';
  }

  function update() {
    const values = {};
    for (const [id, range] of Object.entries(bounds)) values[id] = read(id, range);
    const { classes, exams, manual, photo, review, budget, price } = values;
    const total = classes !== null && exams !== null ? classes * exams : null;
    show('classes', classes === null ? null : number(classes) + '개 반');
    show('exams', exams === null ? null : number(exams) + '회');
    show('total', total === null ? null : number(total) + '회');

    for (const id of ['manual', 'photo', 'review']) {
      show(id, values[id] === null ? null : duration(values[id]), '미측정');
    }
    const invalidTime = ['manual', 'photo', 'review'].some(id => find(id).getAttribute('aria-invalid') === 'true');
    const compared = !invalidTime && manual !== null && photo !== null;
    const extraUnknown = compared && review === null;
    const delta = compared ? photo + (review ?? 0) - manual : null;
    find('out-delta').previousElementSibling.textContent = extraUnknown ? '검수 전 1회 차이' : '사진 채점 1회 차이';
    find('out-month').previousElementSibling.textContent = extraUnknown ? '검수 전 한 달 예상 차이' : '한 달 예상 차이';
    document.querySelector('.comparison').toggleAttribute('data-longer', compared && delta > 0);
    show('delta', compared ? difference(delta) : null, '비교 전');
    show('month', compared && total !== null ? difference(delta * total) : null, '미산정');
    const basis = invalidTime ? '입력한 시간을 확인해 주세요.'
      : !compared ? '두 방식의 시간이 모두 있어야 비교할 수 있습니다.'
      : extraUnknown ? '추가 검수 시간이 빠져 있어 실제로는 더 걸릴 수 있습니다.'
      : review ? '사진 채점과 검수에 든 시간은 총 ' + duration(photo + review) + '입니다.'
      : '별도로 더할 검수 시간은 없습니다.';
    find('basis').textContent = basis + (compared && total !== null
      ? ' 한 달 예상 차이는 1회 차이에 전체 시험 횟수를 곱한 값입니다.' : '');

    show('budget', budget === null ? null : number(budget) + '원');
    show('price', price === null ? null : number(price) + '원');
    const tax = find('tax');
    const bothAmounts = budget !== null && price !== null;
    show('tax', tax.value ? tax.selectedOptions[0].textContent : null);
    const gap = bothAmounts && tax.value ? price - budget : null;
    find('out-gap').toggleAttribute('data-higher', gap !== null && gap > 0);
    show('gap', gap === null ? null : gap === 0 ? '예산과 같음'
      : number(Math.abs(gap)) + (gap > 0 ? '원 높음' : '원 낮음'),
      bothAmounts ? '세금 기준 확인 후 비교' : '비교 전');

    const topics = [...form.querySelectorAll('[name=topic]:checked')].map(box => box.labels[0].textContent.trim());
    const list = find('out-topics');
    list.toggleAttribute('data-empty', topics.length === 0);
    if (!topics.length) topics.push('확인할 항목 미정');
    list.replaceChildren(...topics.map(text => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }));
    show('meeting', meeting());
    const errors = form.querySelectorAll('[aria-invalid=true]').length;
    document.body.toggleAttribute('data-invalid', errors > 0);
    for (const button of buttons) button.disabled = errors > 0;
    find('status').textContent = errors ? '표시된 ' + errors + '개 항목을 고친 뒤 인쇄할 수 있습니다.' : '';
  }

  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  window.addEventListener('beforeprint', update);
  for (const button of buttons) button.addEventListener('click', () => {
    update();
    if (!button.disabled) window.print();
  });
  update();
  find('inactive').hidden = true;
  find('paper').hidden = false;
})();
