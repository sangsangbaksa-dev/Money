// file://에서는 ES 모듈을 직접 가져올 수 없어 공개 형식 규칙을 이 문서에도 둔다.
// scripts/test-contact-prep.mjs로 public/intro/contact.js의 실제 출력과 대조한다.
(() => {
  'use strict';
  if (location.protocol !== 'file:') return;
  const byId = id => document.getElementById(id);
  const status = byId('status');
  const copy = byId('copy');
  const json = byId('json');
  const panel = byId('json-panel');
  const seller = byId('seller');
  const all = [];
  let issue;
  let revision = 0;

  const invisible = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
  const placeholder = /^(?:미정|미확정|미입력|미등록|준비\s*중|등록\s*예정|추후\s*(?:안내|확정|결정)?|운영자명?|대표자명?|상호명?|사업장\s*주소|없음|tbd|todo|n\/a)$/i;
  function text(value, limit) {
    if (typeof value !== 'string' || invisible.test(value)) return '';
    const v = value.trim();
    return v.length <= limit && /\p{L}/u.test(v) && !placeholder.test(v) && !/[<>\[\]{}]|:\/\/|^[^\s@]+@[^\s@]+$/.test(v) ? v : '';
  }

  function domain(host) {
    if (!host || host.length > 253 || /\.(?:local|localhost|internal|invalid|lan)$/i.test(host)) return false;
    const labels = host.split('.');
    return labels.length >= 2 && /^(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i.test(labels.at(-1))
      && labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
  }

  function publicEmail(value) {
    if (typeof value !== 'string' || invisible.test(value)) return '';
    const v = value.trim();
    const [local, host, extra] = v.split('@');
    return extra === undefined && v.length <= 254 && local.length <= 64 && domain(host)
      && /^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*$/i.test(local) ? v : '';
  }

  // 도입 접수는 고정된 HTTPS 주소만 사용합니다. 주소에 추가 정보나 이동 대상을 싣지 않습니다.
  function academyLink(value) {
    if (typeof value !== 'string' || value.length > 2048 || invisible.test(value)) return '';
    const parts = /^https:\/\/([^/?#\\\s@%:]+)(?::443)?(\/[^?#\\\s]*)?$/i.exec(value);
    if (!parts || parts[2]?.includes('//')) return '';
    try {
      const url = new URL(value);
      if (!domain(url.hostname)) return '';
      // URL 표준화로 지워지기 전의 경로를 검사합니다. 한글 경로도 허용합니다.
      const path = (parts[2] || '').slice(1).replace(/\/$/, '');
      for (const raw of path ? path.split('/') : []) {
        const part = decodeURIComponent(raw);
        if (!/^[\p{L}\p{N}._~-]+$/u.test(part) || part === '.' || part === '..') return '';
      }
      return url.href;
    } catch { return ''; }
  }

  function phone(value) {
    return !invisible.test(value) && /^(?:0(?:2|[1-9]\d|50\d)-?\d{3,4}-?\d{4}|1[568]\d{2}-?\d{4})$/.test(value)
      && !/^0(?:2|[1-9]\d|50\d)0{7,8}$/.test(value.replaceAll('-', '')) ? value : '';
  }
  function business(value) {
    return !invisible.test(value) && /^(?:\d{3}-\d{2}-\d{5}|\d{10})$/.test(value)
      && !/^(\d)\1{9}$/.test(value.replaceAll('-', '')) ? value : '';
  }
  function registration(value) {
    return !invisible.test(value) && /^(?:제 *)?(?:19|20)\d{2}-[가-힣][가-힣\d ]{1,23}-\d{1,8}(?: *호)?$/.test(value) ? value : '';
  }

  function field(group, key, label, validate, error, hint = '', mode = 'text', wide = false) {
    const box = document.createElement('div');
    if (wide) box.className = 'wide';
    const title = document.createElement('label');
    title.htmlFor = key;
    title.textContent = label;
    const input = document.createElement('input');
    input.id = key;
    input.type = 'text';
    input.inputMode = mode;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('autocorrect', 'off');
    box.append(title, input);
    if (hint) {
      const help = document.createElement('span');
      help.id = key + '-hint';
      help.className = 'help';
      help.textContent = hint;
      box.append(help);
    }
    const warning = document.createElement('span');
    warning.id = key + '-error';
    warning.className = 'error';
    warning.hidden = true;
    box.append(warning);
    input.setAttribute('aria-describedby', (hint ? key + '-hint ' : '') + warning.id);
    byId(group + '-fields').append(box);
    all.push({ group, key, input, validate, warning, error, label });
  }

  field('operator', 'operator', '공개 이름', v => text(v, 80), '공개할 이름을 80자 이내로 입력하세요.');
  field('operator', 'email', '업무용 이메일', publicEmail, '공개 이메일의 아이디와 도메인을 확인하세요.', '', 'email');
  // 퍼센트 인코딩으로 2,048자를 넘는 한글 경로도 다시 읽도록 승인한 원문을 유지한다.
  field('academy', 'academyUrl', '문의 페이지 주소', v => academyLink(v) ? v : '',
    '공개 HTTPS 주소와 경로를 확인하세요.', '주소에 로그인 정보, 물음표나 # 뒤의 정보는 넣지 마세요.', 'url', true);
  field('seller', 'company', '상호', v => text(v, 100), '공개 상호를 100자 이내로 입력하세요.');
  field('seller', 'representative', '대표자명', v => text(v, 80), '대표자명을 80자 이내로 입력하세요.');
  field('seller', 'phone', '공개 전화번호', phone, '지역번호나 서비스 번호를 포함해 확인하세요.', '', 'tel');
  field('seller', 'address', '사업장 주소', v => text(v, 200).length >= 5 ? v.trim() : '', '주소는 5~200자로 입력하세요.');
  field('seller', 'businessNumber', '사업자등록번호', business,
    '숫자 10자리 또는 3·2·5자리씩 하이픈으로 구분해 입력하세요.', '', 'tel');
  field('seller', 'mailOrderNumber', '통신판매업 신고번호', registration,
    '연도와 지역명, 일련번호를 확인하세요.', '연도-지역명-일련번호 형식');

  function announce(message, state = '') {
    status.dataset.state = state;
    if (status.textContent !== message) status.textContent = message;
  }
  function put(id, message) {
    const node = byId(id);
    if (node.textContent !== message) node.textContent = message;
  }
  function render() {
    revision++;
    const count = group => all.filter(f => f.group === group && f.input.value !== '').length;
    const sellerCount = count('seller');
    const operatorNeeded = sellerCount > 0 || count('operator') > 0;
    const any = operatorNeeded || count('academy') > 0;
    const data = { operator: '', email: '', academyUrl: '', seller: {} };
    const s = data.seller;
    issue = null;
    let errors = 0;
    for (const f of all) {
      const raw = f.input.value;
      const value = f.validate(raw);
      const required = f.group === 'seller' ? sellerCount > 0 : f.group === 'operator' && operatorNeeded;
      const bad = !value && (raw !== '' || required);
      const target = f.group === 'seller' ? s : data;
      target[f.key] = value;
      f.input.setAttribute('aria-required', String(required));
      f.input.setAttribute('aria-invalid', String(bad));
      f.warning.hidden = !bad;
      f.warning.textContent = !bad ? '' : raw ? f.error : '함께 입력해야 합니다.';
      if (bad) {
        errors++;
        if (!issue) issue = f;
      }
    }
    const display = Boolean(data.operator && data.email);
    const academy = Boolean(data.academyUrl);
    const sellerReady = display && Object.values(s).every(Boolean);
    byId('empty').hidden = display || academy;
    byId('operator-preview').hidden = !display;
    put('operator-line', display ? '운영자 ' + data.operator + ' · ' + data.email : '');
    byId('seller-line').hidden = !sellerReady;
    put('seller-line', sellerReady ? [
      '상호 ' + s.company, '대표자 ' + s.representative, '전화 ' + s.phone, '주소 ' + s.address,
      '사업자등록번호 ' + s.businessNumber, '통신판매업 신고번호 ' + s.mailOrderNumber
    ].join(' · ') : '');
    byId('academy-preview').hidden = !academy;
    put('academy-line', academyLink(data.academyUrl));
    put('seller-count', !sellerCount ? '선택' : sellerReady ? '입력 완료' : sellerCount + ' / 6 입력 · 확인 필요');
    byId('clear-seller').disabled = !sellerCount;
    byId('reset').disabled = !any;
    byId('review').hidden = !issue;
    copy.disabled = !any || Boolean(issue);
    panel.hidden = copy.disabled;
    if (copy.disabled) panel.open = false;
    json.value = copy.disabled ? '' : JSON.stringify(data, null, 2);
    if (!any) announce('운영자 연락처 또는 학원 문의 주소를 입력하세요.');
    else if (issue) {
      const help = sellerCount && !display ? '판매자 정보에는 운영자 이름과 이메일도 필요합니다. ' : '';
      announce(help + '확인할 항목이 ' + errors + '개 있습니다. ‘' + issue.label + '’부터 살펴보세요.', 'error');
    } else announce('입력 형식을 확인했습니다. 복사할 내용을 검토하세요.', 'ready');
  }

  function reset() {
    for (const f of all) f.input.value = '';
    seller.open = false;
    render();
  }
  for (const f of all) {
    f.input.addEventListener('input', render);
    f.input.addEventListener('change', render);
  }
  byId('review').addEventListener('click', () => {
    if (!issue) return;
    if (issue.group === 'seller') seller.open = true;
    issue.input.focus();
  });
  byId('reset').addEventListener('click', () => {
    reset();
    byId('operator').focus();
  });
  byId('clear-seller').addEventListener('click', () => {
    for (const f of all) if (f.group === 'seller') f.input.value = '';
    render();
    seller.querySelector('summary').focus();
  });
  copy.addEventListener('click', async () => {
    render();
    if (copy.disabled) return;
    const current = revision;
    try {
      await navigator.clipboard.writeText(json.value);
      if (revision === current) announce('설정 JSON을 복사했습니다. 게시된 내용은 바뀌지 않았습니다.', 'ready');
    } catch {
      if (revision !== current) return;
      panel.open = true;
      json.focus();
      json.select();
      announce('자동 복사를 사용할 수 없습니다. 선택한 내용을 복사하거나 휴대폰에서 길게 눌러 복사하세요.');
    }
  });

  window.addEventListener('pagehide', reset);
  window.addEventListener('pageshow', reset);
  reset();
  byId('inactive').hidden = true;
  byId('tool').hidden = false;
  byId('reset').hidden = false;
})();
