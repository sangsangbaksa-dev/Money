// 운영자용 로컬 문서. 기준일과 링크는 hosting-cost.html에 둔다.
(() => {
'use strict';
const by = id => document.getElementById(id);
const put = (id, text) => { by(id).textContent = text; };
const number = n => n.toLocaleString('ko-KR');
const GB = 1_000_000_000n, UNIT = 10_000n, CREDIT = GB * UNIT;
// 수능실전 v460 묶음판 후보(5019d55), 공개 화면을 한 번 열 때의 본문 기준.
const pages = [
  // ID, 화면, 주소, 첫 방문 요청 수, 원본 B, 텍스트 gzip 추정 B, 한 달 첫 방문 횟수(가상)
  ['intro', '서비스 소개', '/intro.html', 32, 288021, 192116, 1000],
  ['academy', '학원 안내', '/academy.html', 8, 75496, 25432, 500],
  ['demo', '예시 반', '/#acdemo', 21, 1464060, 498348, 300],
  ['scan', '사진 채점 체험', '/?demo=scan#acdemo', 21, 1464060, 498348, 100],
  ['math', '공통수학 문제', '/practice.html', 9, 37641, 15214, 800],
  ['workbook', '개인 문제지', '/#workbook', 21, 1373974, 466243, 100],
  ['year', '2028 수능 시간표', '/2028.html', 21, 118451, 59621, 200],
  ['sound', '수능 타종 소리', '/sound.html', 14, 67158, 26371, 100],
  ['omr', 'OMR 답안지', '/omr.html', 10, 59347, 24265, 300]
];
const rates = [
  ['cap', '월 한도', 300], ['publish', '운영 배포 1회', 15], ['request', '요청 1만 건', 2],
  ['bandwidth', '전송 1GB', 20], ['compute', '함수 1GB·시간', 10]
];
const operation = [
  ['deploys', '월 운영 배포 횟수', 6, true], ['functions', '함수 사용량 (GB·시간)', 0.5],
  ['moreRequests', '추가 요청 (건)', 10000, true], ['moreGB', '추가 전송량 (GB)', 0.25],
  ['other', '기타 사용 (크레딧)', 0], ['reserve', '예비분 (크레딧)', 30]
];
const breakdown = { web: '첫 방문 요청', data: '첫 방문 전송', deploy: '운영 배포', fn: '함수 실행', extra: '추가 트래픽', other: '기타 사용' };
const fields = new Map();
function field(id, label, value, integer = false, group = '') {
  fields.set(id, { label, value: String(value), integer });
  const title = group ? group + ' ' + label : label;
  return `<div class="field"><label for="${id}">${label}</label>
    <input type="text" id="${id}" aria-label="${title}" aria-describedby="${id}-error" inputmode="${integer ? 'numeric' : 'decimal'}" value="${value}" required>
    <span id="${id}-error" class="error"></span></div>`;
}
function build() {
  by('pages').innerHTML = pages.map(([id, label, uri, , , , visits]) =>
    `<div class="row" role="group" aria-label="${label}">
      <div class="name"><strong>${label}</strong><small id="${id}-size"></small></div>
      <div class="unit" role="group" aria-label="1,000회당 크레딧"><span class="mobile">1,000회당 </span><strong id="${id}-unit"></strong>
        <meter min="0" max="100" value="0" aria-hidden="true" id="${id}-bar"></meter></div>
      ${field(id + '-visits', '월 첫 방문 횟수', visits, true, label)}
      <div class="sum" role="group" aria-label="월 크레딧"><span class="mobile">월 크레딧</span><strong id="${id}-sum"></strong></div>
    </div>`).join('');
  for (const [target, items] of [['operation', operation], ['rates', rates]]) {
    by(target).innerHTML = items.map(args => field(...args)).join('');
  }
  by('samples').innerHTML = pages.map(([id, label, uri, count, raw, gzip]) =>
    `<fieldset><legend>${label} <small>${uri}</small></legend><div class="grid">
      ${field(id + '-n', '1회 요청 (건)', count, true, label)}
      ${field(id + '-raw', '원본 (B)', raw, true, label)}
      ${field(id + '-gzip', 'gzip 추정 (B)', gzip, true, label)}
    </div></fieldset>`).join('');
  by('breakdown').innerHTML = Object.entries(breakdown).map(([key, label]) =>
    `<div><dt>${label}</dt><dd id="part-${key}"></dd></div>`).join('');
}

function parse(text, integer) {
  const s = text.trim();
  if (s.length > 22 || !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,4})?$/.test(s)) return null;
  const [whole, part] = s.replaceAll(',', '').split('.');
  if (whole.length > 10 || (integer && part !== undefined)) return null;
  return integer ? BigInt(whole) : BigInt(whole) * UNIT + BigInt((part || '').padEnd(4, '0'));
}
function read() {
  const values = {}, errors = [];
  let edited = false, custom = false;
  for (const [id, { value, integer }] of fields) {
    const input = by(id), n = parse(input.value, integer);
    let error = '';
    if (n === null) error = integer ? '0 이상, 10자리 이내 정수' : '0 이상, 정수부 10자리·소수부 4자리 이내';
    else if (id === 'cap' && n === 0n) error = '월 한도는 0보다 커야 합니다.';
    if (error) errors.push(input);
    input.setAttribute('aria-invalid', String(!!error));
    put(id + '-error', error);
    values[id] = n;
    if (n !== parse(value, integer)) {
      edited = true;
      if (input.closest('#settings')) custom = true;
    }
  }
  const method = by('inputs').elements.method.value;
  put('mode', custom ? '요율·측정값 직접 설정' : edited || method !== 'raw' ? '직접 입력' : '가상 예시');
  return { values, errors, method, custom };
}

// 단가와 소수 입력은 1만 배, 내부 크레딧은 10¹³배 정수로 환산한다. 반올림은 표시할 때만 한다.
function estimate(v, method) {
  const requests = n => n * v.request * (GB / 10000n);
  const bandwidth = bytes => bytes * v.bandwidth;
  const rows = pages.map(([id, label]) => {
    const visits = v[id + '-visits'], n = v[id + '-n'], bytes = v[id + '-' + method];
    const one = requests(n) + bandwidth(bytes);
    return { id, label, visits, n, bytes, one, total: one * visits };
  });
  const count = rows.reduce((s, r) => s + r.n * r.visits, 0n);
  const bytes = rows.reduce((s, r) => s + r.bytes * r.visits, 0n);
  const parts = {
    web: requests(count), data: bandwidth(bytes), deploy: v.deploys * v.publish * GB,
    fn: v.functions * v.compute * (GB / UNIT), extra: requests(v.moreRequests) + bandwidth(v.moreGB * (GB / UNIT)),
    other: v.other * GB
  };
  const used = Object.values(parts).reduce((a, b) => a + b, 0n);
  const cap = v.cap * GB, balance = cap - used, margin = balance - v.reserve * GB;
  return { rows, count, bytes, parts, used, cap, balance, margin };
}
const decimal = n => (Number(n) / Number(UNIT)).toLocaleString('ko-KR', { maximumFractionDigits: 4 });
function credits(value) {
  const n = value < 0n ? -value : value;
  if (n > 0n && n * 100n < CREDIT) return '0.01 미만';
  const hundredths = (n * 100n + CREDIT / 2n) / CREDIT;
  return number(hundredths / 100n) + '.' + String(hundredths % 100n).padStart(2, '0');
}
function size(bytes) {
  if (bytes < 1000n) return number(bytes) + ' B';
  const [unit, divisor] = bytes >= GB ? ['GB', GB] : bytes >= 1000000n ? ['MB', 1000000n] : ['kB', 1000n];
  const scaled = (bytes * 100n + divisor / 2n) / divisor;
  return number(scaled / 100n) + '.' + String(scaled % 100n).padStart(2, '0') + ' ' + unit;
}

// 한도에 아주 가까운 두 값이 같은 숫자로 반올림돼도 소진 여부를 구분한다.
function usage(r, values) {
  if (r.balance !== 0n && credits(r.used) === credits(r.cap)) {
    return decimal(values.cap) + (r.balance > 0n ? ' 미만' : ' 초과');
  }
  return r.balance === 0n && r.cap % (CREDIT / 100n) ? decimal(values.cap) : credits(r.used);
}
const withUnit = text => text.replace(/^[\d.,]+/, n => n + '크레딧');
function nextDeploy(v, r) {
  const fee = v.publish * GB;
  if (r.balance <= 0n || fee === 0n) return '';
  const after = r.balance - fee;
  if (after < 0n) return '운영 배포를 한 번 더 하면 한도를 넘깁니다.';
  if (after === 0n) return '운영 배포를 한 번 더 하면 한도를 모두 씁니다.';
  const note = r.margin < fee ? '예비분이 부족합니다.' : `한도까지 ${withUnit(credits(after))} 남습니다.`;
  return '운영 배포를 한 번 더 하면 ' + note;
}
const methodText = name => name === 'raw' ? '원본' : '텍스트 gzip 추정';
function paper(v, result, method) {
  const value = (id, integer) => integer ? number(v[id]) : decimal(v[id]);
  const lines = items => items.map(([id, label, , integer]) => `<span>${label} <b>${value(id, integer)}</b></span>`).join('');
  const rows = result.rows.map(r => `<tr><th scope="row">${r.label}</th><td>${number(r.n)}</td>
    <td>${number(v[r.id + '-raw'])}</td><td>${number(v[r.id + '-gzip'])}</td>
    <td>${number(r.visits)}</td><td>${credits(r.total)}</td></tr>`).join('');
  by('paper').innerHTML = `<h2>첫 방문 조건 · ${methodText(method)} 기준</h2>
    <table><thead><tr><th scope="col">화면</th><th scope="col">요청 수</th><th scope="col">원본 B</th>
      <th scope="col">gzip 추정 B</th><th scope="col">월 횟수</th><th scope="col">크레딧</th></tr></thead>
    <tbody>${rows}</tbody></table><p>${by('comparison').textContent}</p>
    <h2>운영 조건</h2><p class="conditions">${lines(operation)}</p>
    <h2>월 한도와 단가 · 크레딧</h2><p class="conditions">${lines(rates)}</p>`;
}
function render(values, method, custom) {
  const raw = estimate(values, 'raw'), gzip = estimate(values, 'gzip');
  const r = method === 'raw' ? raw : gzip;
  const status = r.balance < 0n ? '한도 초과' : r.balance === 0n ? '전액 소진' :
    r.margin < 0n ? '예비분 부족' : r.margin === 0n ? '추가 여유 없음' : '예비분 확보 가능';
  by('summary').dataset.risk = r.balance <= 0n ? 'high' : r.margin <= 0n ? 'near' : 'low';
  put('state', status);
  put('basis', `${methodText(method)} 기준 · 월 ${decimal(values.cap)}크레딧${custom ? ' · 별도 가정' : ''}`);
  const total = usage(r, values);
  put('used', total);
  put('balance-name', r.balance < 0n ? '한도 초과분' : '한도까지 잔여');
  put('balance', credits(r.balance));
  put('margin-name', r.margin < 0n ? '예비분 확보에 부족' : '예비분 제외 여유');
  put('margin', credits(r.margin));
  by('meter').value = r.used >= r.cap ? 100 : Number(r.used * 10000n / r.cap) / 100;
  by('meter').setAttribute('aria-valuetext', `${total} 사용, ${status}`);
  const action = r.balance <= 0n ? '배포나 트래픽을 줄인 뒤 다시 계산하세요.' :
    r.margin <= 0n ? '추가 사용이 생기면 예비분을 지키기 어렵습니다.' : '실제 사용량은 팀의 이용 내역과 대조하세요.';
  put('explanation', `예비분 ${decimal(values.reserve)}크레딧은 사용량에서 제외합니다. ${action}`);
  for (const [key, n] of Object.entries(r.parts)) put('part-' + key, credits(n));
  const top = r.rows.reduce((m, row) => row.one > m ? row.one : m, 0n);
  for (const row of r.rows) {
    put(row.id + '-size', `요청 ${number(row.n)}건 · ${size(row.bytes)}`);
    put(row.id + '-unit', credits(row.one * 1000n));
    put(row.id + '-sum', credits(row.total));
    by(row.id + '-bar').value = top ? Number(row.one * 10000n / top) / 100 : 0;
  }
  put('page-total', withUnit(credits(r.parts.web + r.parts.data)));
  put('volume', `한 달 첫 방문에서 요청 ${number(r.count)}건, 전송량 ${size(r.bytes)}로 예상합니다.`);
  put('comparison', `월 예상 사용은 원본 기준 ${withUnit(usage(raw, values))}, 텍스트 gzip 추정 ${withUnit(usage(gzip, values))}입니다.`);
  const overview = `월 예상 사용 ${withUnit(total)} · ${by('margin-name').textContent} ${withUnit(credits(r.margin))}`;
  put('recap', `${overview}. ${nextDeploy(values, r)}`.trim());
  put('announcement', `${status}. ${overview}.`);
  paper(values, r, method);
}

let previous;
function update() {
  const { values, errors, method, custom } = read();
  const invalid = errors.length > 0;
  by('calculator').classList.toggle('invalid', invalid);
  by('print').disabled = invalid;
  by('alert').hidden = !invalid;
  by('back').href = invalid ? '#alert' : '#summary';
  put('back', invalid ? '첫 오류로 이동' : '계산 결과 보기 ↑');
  if (invalid) {
    const first = errors[0];
    put('alert', `입력 ${errors.length}개를 확인하세요. 첫 항목은 ${first.getAttribute('aria-label')}입니다.`);
    put('announcement', '');
    put('recap', by('alert').textContent);
    by('summary').dataset.risk = 'near';
    put('state', '계산 보류');
    put('basis', '');
    put('explanation', '표시된 항목을 고치면 다시 계산합니다.');
    for (const id of ['used', 'balance', 'margin', 'page-total', 'comparison', 'volume']) put(id, '—');
    for (const [id] of pages) for (const part of ['size', 'unit', 'sum']) put(id + '-' + part, '—');
    for (const key of Object.keys(breakdown)) put('part-' + key, '—');
    by('paper').replaceChildren();
    return false;
  }
  render(values, method, custom);
  return true;
}
function change(mode) {
  const snapshot = new Map([...fields.keys()].map(id => [id, by(id).value]));
  const choice = by('inputs').elements.method;
  if (mode === 'undo' && previous) {
    for (const [id, value] of previous.snapshot) by(id).value = value;
    choice.value = previous.method;
    previous = null;
  } else {
    previous = { snapshot, method: choice.value };
    for (const [id, { value }] of fields) {
      if (mode === 'example') by(id).value = value;
      else if (!by(id).closest('#settings') && id !== 'reserve') by(id).value = '0';
    }
    if (mode === 'example') choice.value = 'raw';
  }
  by('undo').hidden = !previous;
  update();
  by('summary').focus();
}
build();
by('inputs').addEventListener('input', update);
by('inputs').addEventListener('submit', event => event.preventDefault());
for (const mode of ['example', 'clear', 'undo']) by(mode).addEventListener('click', () => change(mode));
by('back').addEventListener('click', e => {
  if (update()) return;
  e.preventDefault();
  const first = document.querySelector('[aria-invalid=true]');
  if (first.closest('details')) by('settings').open = true;
  first.focus();
});
by('print').addEventListener('click', () => { if (update()) window.print(); });
window.addEventListener('beforeprint', update);
window.addEventListener('pageshow', update);
update();
by('inactive').hidden = true;
by('calculator').hidden = false;
by('example').disabled = false;
})();
