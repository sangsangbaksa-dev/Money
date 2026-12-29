// 승인된 공개 정보만 입력합니다. 학원 도입 문의는 별도 접수 페이지가 있을 때만 표시합니다.
// 이 파일은 브라우저에 공개됩니다. 내부 주소, 비밀번호, API 키를 넣지 마세요.
export const CONTACT = {
  operator: '',
  email: '',
  academyUrl: '',
};

export function publicContact({ operator = '', email = '', academyUrl = '' } = {}) {
  const name = typeof operator === 'string' ? operator.trim() : '';
  const address = typeof email === 'string' ? email.trim() : '';
  const ok = name.length > 0 && name.length <= 80 && !/[\x00-\x1f<>\[\]]/.test(name)
    && /^[a-z0-9._+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(address);
  let academy = '';
  if (typeof academyUrl === 'string' && /^https:\/\/[^/\s?#\\]+(?:\/[^\s?#\\]*)?$/i.test(academyUrl)) {
    try {
      const url = new URL(academyUrl);
      if (url.hostname.includes('.') && !url.username && !url.password) academy = url.href;
    } catch { /* 잘못된 주소는 공개하지 않습니다. */ }
  }
  return { name: ok ? name : '', email: ok ? address : '', academy };
}

export function showContact(doc, source) {
  const { name, email, academy } = publicContact(source);
  const info = doc.querySelector('[data-operator]');
  if (info && email) {
    const link = doc.createElement('a');
    link.href = 'mailto:' + email;
    link.textContent = email;
    info.replaceChildren(`운영자 ${name} · `, link);
  }
  if (!academy) return;
  // 계산값·학원명·계정·체험 답안은 접수 링크에 붙이지 않습니다.
  for (const target of doc.querySelectorAll('[data-academy-contact]')) {
    const link = doc.createElement('a');
    link.className = target.dataset.academyContact;
    link.href = academy;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = '학원 도입 문의';
    link.setAttribute('aria-label', '학원 도입 문의 (새 창)');
    target.replaceWith(link);
  }
}

if (typeof document !== 'undefined') showContact(document, CONTACT);
