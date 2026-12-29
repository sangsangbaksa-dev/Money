// 공개 승인된 정보만 한 번에 입력합니다. 미완성 값도 이 파일 원문에는 보입니다.
// 내부 주소, 비밀번호, API 키를 넣지 마세요. 학원 접수 주소는 별도 승인 후에만 넣습니다.
export const CONTACT = {
  operator: '',
  email: '',
  academyUrl: '',
  seller: {
    company: '',           // 상호
    representative: '',    // 대표자명
    phone: '',             // 공개 전화번호
    address: '',           // 사업장 주소
    businessNumber: '',    // 사업자등록번호
    mailOrderNumber: '',   // 통신판매업 신고번호
  },
};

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

export function publicContact(source) {
  const name = text(source?.operator, 80);
  const email = publicEmail(source?.email);
  const academy = academyLink(source?.academyUrl);
  return name && email ? { name, email, academy } : { name:'', email:'', academy };
}

// 형식만 점검합니다. 등록 사실이나 판매에 필요한 요건은 별도로 확인합니다.
export function sellerText(source) {
  const s = source?.seller;
  if (!s || !publicContact(source).email) return '';
  const company = text(s.company, 100), representative = text(s.representative, 80), address = text(s.address, 200);
  const { phone, businessNumber, mailOrderNumber } = s;
  if (!company || !representative || address.length < 5) return '';
  if (![phone, businessNumber, mailOrderNumber].every(v => typeof v === 'string' && !invisible.test(v))) return '';
  if (!/^(?:0(?:2|[1-9]\d|50\d)-?\d{3,4}-?\d{4}|1[568]\d{2}-?\d{4})$/.test(phone)) return '';
  if (/^0(?:2|[1-9]\d|50\d)0{7,8}$/.test(phone.replaceAll('-', ''))) return '';
  if (!/^(?:\d{3}-\d{2}-\d{5}|\d{10})$/.test(businessNumber) || /^(\d)\1{9}$/.test(businessNumber.replaceAll('-', ''))) return '';
  if (!/^(?:제 *)?(?:19|20)\d{2}-[가-힣][가-힣\d ]{1,23}-\d{1,8}(?: *호)?$/.test(mailOrderNumber)) return '';
  return ['상호 ' + company, '대표자 ' + representative, '전화 ' + phone, '주소 ' + address,
    '사업자등록번호 ' + businessNumber, '통신판매업 신고번호 ' + mailOrderNumber].join(' · ');
}

export function showContact(doc, source) {
  const { name, email, academy } = publicContact(source);
  const info = doc.querySelector('[data-operator]');
  if (info && email) {
    const link = doc.createElement('a');
    link.href = 'mailto:' + email;
    link.textContent = email;
    info.replaceChildren('운영자 ' + name + ' · ', link);
    const seller = sellerText(source);
    if (seller) {
      const detail = doc.createElement('span');
      detail.textContent = seller;
      info.append(doc.createElement('br'), detail);
    }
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
