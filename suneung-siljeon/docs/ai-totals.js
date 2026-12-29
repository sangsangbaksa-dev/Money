// 서버가 남기는 다섯 항목만 받는다. 입력 문자열은 집계 후 보관하지 않는다.
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const source = byId('source'), notice = byId('notice'), clear = byId('clear'), example = byId('example');
  const MAX_LINES = 10000, MAX_SIZE = 1000000;
  const models = new Map([
    ['gpt-6-luna', '판독'], ['gpt-6.2-sol', '풀이·변형'],
    ['gpt-6.1-terra', ''], ['gpt-6.3-astra', '']
  ]);
  // api/ai.js의 build, WORKBOOK과 _kinds.js, _tools.js의 업무 목록.
  const groups = {
    '판독': ['readset', 'paperread', 'omrscan'],
    '풀이·변형': ['tutor', 'variant', 'papertutor', 'papervariant', 'photosolve', 'explain', 'similar'],
    '기타': ['qtag', 'misread', 'retest', 'diagnose', 'review', 'ask', 'plan', 'coach', 'cards', 'reflect',
      'course', 'weakplan', 'mistakes', 'follow', 'lesson', 'quiz', 'vocab', 'pacecoach', 'mental', 'essay', 'summary']
  };
  const kinds = new Map(Object.entries(groups).flatMap(([name, list]) => list.map(kind => [kind, name])));
  const sample = [
    { kind: 'readset', model: 'gpt-6-luna', calls: 4, in: 12000, out: 2400 },
    { kind: 'paperread', model: 'gpt-6-luna', calls: 2, in: 6000, out: 1200 },
    { kind: 'ask', model: 'gpt-6-luna', calls: 1, in: 3000, out: 600 },
    { kind: 'tutor', model: 'gpt-6.2-sol', calls: 2, in: 6400, out: 1800 },
    { kind: 'papervariant', model: 'gpt-6.2-sol', calls: 2, in: 5600, out: 1800 }
  ];

  const field = /^[ \t]*"(kind|model|calls|in|out)"[ \t]*:[ \t]*("[a-z0-9.-]{1,32}"|0|[1-9]\d{0,15})[ \t]*$/;
  function parse(line) {
    const shape = { error: '한 줄에 정해진 다섯 항목만 JSON으로 넣어 주세요.' };
    if (line.length > 256) return { error: '한 줄에 256자까지 넣을 수 있습니다.' };
    if (/[^\x20-\x7e\t]/.test(line)) return shape;
    const text = line.trim();
    if (!text.startsWith('{') || !text.endsWith('}')) return shape;
    const parts = text.slice(1, -1).split(',');
    if (parts.length !== 5) return shape;
    // JSON.parse는 중복 필드를 마지막 값으로 덮으므로 키와 정수 표기를 먼저 검사한다.
    const seen = new Set();
    for (const part of parts) {
      const entry = field.exec(part);
      if (!entry) return shape;
      if (seen.has(entry[1])) return { error: '같은 항목을 두 번 넣었습니다.' };
      seen.add(entry[1]);
    }
    const row = JSON.parse(text);
    if (!kinds.has(row.kind)) return { error: '입력 형식에서 허용하는 업무 코드를 확인하세요.' };
    if (!models.has(row.model)) return { error: '지원하는 모델명 한 개만 적어 주세요.' };
    if (![row.calls, row.in, row.out].every(Number.isSafeInteger) || row.calls < 1) {
      return { error: '호출 수와 토큰 수가 올바른 정수인지 확인하세요.' };
    }
    return { model: row.model, role: kinds.get(row.kind), calls: BigInt(row.calls), in: BigInt(row.in), out: BigInt(row.out) };
  }

  const total = () => ({ calls: 0n, in: 0n, out: 0n });
  function add(sum, row) {
    sum.calls += row.calls;
    sum.in += row.in;
    sum.out += row.out;
  }
  function bucket(map, name) {
    if (!map.has(name)) map.set(name, total());
    return map.get(name);
  }
  function band(row) {
    if (row.in < row.calls) return 'empty';
    if (row.out > 128000n * row.calls || row.in + row.out > 1050000n * row.calls ||
        (row.model === 'gpt-6.2-sol' && row.in > 922000n * row.calls)) return 'limit';
    if (row.in <= 272000n) return 'normal';
    // 여러 호출의 합만으로는 272,000을 초과한 개별 요청을 구분할 수 없다.
    return row.calls === 1n ? 'long' : 'unknown';
  }

  function collect(raw) {
    if (raw.length > MAX_SIZE) {
      let line = 1;
      for (let i = 0; i < MAX_SIZE && line <= MAX_LINES; i++) if (raw[i] === '\n') line++;
      return { error: line + '번째 줄에서 전체 입력 한도를 넘었습니다.' };
    }
    const lines = raw.replace(/\r\n/g, '\n').split('\n', MAX_LINES + 2);
    if (lines.at(-1) === '') lines.pop();
    if (!lines.length) return { error: '1번째 줄에 집계 자료를 붙여넣어 주세요.' };
    if (lines.length > MAX_LINES) return { error: '10001번째 줄에서 줄 수 한도를 넘었습니다.' };
    const sum = total(), totals = new Map();
    for (const [i, line] of lines.entries()) {
      const row = parse(line);
      if (row.error) return { error: (i + 1) + '번째 줄을 확인하세요. ' + row.error };
      const { model, role } = row;
      if (!totals.has(model)) totals.set(model, { sum: total(), roles: new Map(), bands: new Map() });
      const group = totals.get(model);
      add(sum, row);
      add(group.sum, row);
      add(bucket(group.roles, role), row);
      add(bucket(group.bands, band(row)), row);
    }
    return { sum, totals, count: lines.length };
  }

  const format = n => n.toLocaleString('ko-KR');
  function mean(value, calls) {
    const scale = 1000000n;
    const rounded = (value * scale + calls / 2n) / calls;
    const rest = String(rounded % scale).padStart(6, '0').replace(/0+$/, '');
    return String(rounded / scale) + (rest ? '.' + rest : '');
  }
  function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function triplet(title, name, sum) {
    const box = node('div', '', 'group'), list = node('dl');
    box.dataset.band = name;
    const fields = [['월 호출 수', String(sum.calls)], ['평균 입력 토큰', mean(sum.in, sum.calls)],
      ['평균 출력 토큰', mean(sum.out, sum.calls)]];
    for (const [label, value] of fields) {
      const item = node('div');
      item.append(node('dt', label), node('dd', value));
      list.append(item);
    }
    box.append(node('h4', title), list);
    return box;
  }
  const description = s => format(s.calls) + '회 · 입력 ' + format(s.in) + '토큰 · 출력 ' + format(s.out) + '토큰';
  function modelCard(model, { sum, roles, bands }) {
    const box = node('article'), h3 = node('h3', model), target = models.get(model);
    box.dataset.model = model;
    const review = bands.has('empty') || bands.has('limit') || bands.has('unknown');
    const placement = !target ? '계산기 기본 모델에 없음' : review ? '옮기기 전 확인' : '계산기의 ' + target + ' 칸';
    h3.append(node('span', placement));
    box.append(h3, node('p', description(sum), 'sum'));
    if (!target) {
      box.append(triplet('참고용 평균', 'other', sum));
    } else if (review) {
      const message = bands.has('empty') ? '입력 토큰 수가 호출 수보다 적은 줄이 있습니다. 실패한 호출이나 집계 누락이 있는지 확인하세요.' :
        bands.has('limit') ? '계산기의 토큰 한도를 넘은 줄이 있습니다. 기간과 호출 수, 토큰 단위를 확인하세요.' :
        bands.has('normal') && bands.has('long') ? '일반 요청과 긴 요청이 섞여 있습니다. 구간별로 자료를 나눠 다시 집계하세요.' :
        '여러 호출의 합계라 긴 요청을 구분할 수 없습니다. 한 구간의 수치인지 확인한 뒤 옮기세요.';
      box.append(node('p', message, 'alert'), triplet('전체 평균 · 확인 필요', 'check', sum));
    } else {
      for (const [key, label] of [['normal', '일반 요청'], ['long', '긴 요청']]) {
        if (bands.has(key)) box.append(triplet(label, key, bands.get(key)));
      }
    }
    const details = node('details');
    details.append(node('summary', '업무별 합계 보기'));
    for (const name of Object.keys(groups)) {
      if (roles.has(name)) details.append(node('p', name + '　' + description(roles.get(name))));
    }
    box.append(details);
    return box;
  }

  function reset() {
    source.value = '';
    source.removeAttribute('aria-invalid');
    example.textContent = '가상 예시 보기';
    notice.textContent = '';
    notice.classList.remove('error');
    byId('report').hidden = true;
    byId('models').replaceChildren();
    for (const id of ['calls', 'in', 'out']) byId(id).textContent = '';
    byId('mode').textContent = '기기에서만 처리';
    byId('report-title').textContent = '전체 모델 합계';
    example.setAttribute('aria-pressed', 'false');
    example.disabled = false;
    clear.disabled = true;
  }
  function show(raw, demo = false) {
    reset();
    const result = collect(raw);
    if (result.error) {
      clear.disabled = false;
      source.setAttribute('aria-invalid', 'true');
      notice.classList.add('error');
      notice.textContent = result.error + ' 전체 집계를 중단했습니다.';
      return;
    }
    clear.disabled = false;
    example.disabled = !demo;
    if (demo) example.textContent = '가상 예시 닫기';
    example.setAttribute('aria-pressed', String(demo));
    byId('mode').textContent = demo ? '가상 예시' : '직접 입력';
    byId('report-title').textContent = demo ? '가상 예시 합계' : '전체 모델 합계';
    notice.textContent = (demo ? '실제 사용량과 무관한 예시입니다. ' : '') +
      result.count + '줄을 집계했습니다. 같은 내용의 줄도 각각 더했습니다.';
    for (const id of ['calls', 'in', 'out']) byId(id).textContent = format(result.sum[id]);
    for (const model of models.keys()) {
      if (result.totals.has(model)) byId('models').append(modelCard(model, result.totals.get(model)));
    }
    byId('report').hidden = false;
  }
  source.addEventListener('paste', e => {
    if (!e.clipboardData) return;
    e.preventDefault();
    show(e.clipboardData.getData('text/plain'));
  });
  source.addEventListener('input', () => show(source.value));
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => {
    e.preventDefault();
    reset();
    clear.disabled = false;
    notice.textContent = '파일은 열 수 없습니다. 정리한 다섯 항목만 붙여넣어 주세요.';
    notice.classList.add('error');
  });
  clear.onclick = () => { reset(); source.focus(); };
  example.onclick = () => {
    if (example.getAttribute('aria-pressed') === 'true') reset();
    else show(sample.map(row => JSON.stringify(row)).join('\n'), true);
  };
  for (const [name, codes] of Object.entries(groups)) {
    const list = node('p');
    list.append(node('strong', name), node('br'), codes.join(', '));
    byId('known').append(list);
  }
  window.addEventListener('pagehide', reset);
  byId('offline').hidden = true;
  source.disabled = false;
  reset();
})();
