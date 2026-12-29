// 로컬의 공개용 설정·문구만 검사합니다. 원문, 주소, 식별자와 오류 본문은 출력하지 않습니다.
import { readFile } from 'node:fs/promises';

const entered = (obj, key) => Object.hasOwn(obj, key) && obj[key] !== '';
const filled = value => typeof value === 'string' && !!value.trim();
const settings = value => !!value && typeof value === 'object' && !Array.isArray(value);

// 앱에서 결제 설정이 켜지는 조건은 public/js/lib/account.js와 같습니다.
// 실제로 표시될 가격의 금액·주기와 안내 문구는 이 조건과 별도로 확인합니다.
function paymentUrl(value) {
  if (!filled(value) || !/^https:\/\/[^/]/i.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch { return false; }
}

function amounts(text) {
  const won = text.replace(/(?:₩|￦|KRW)\s*([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)/gi, '$1원');
  const pattern = /(?:^|[^\d,.-])([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)\s*(천|만)?\s*원/g;
  return Array.from(won.matchAll(pattern), ([, raw, unit]) =>
    raw.replaceAll(',', '') + (unit === '만' ? '0000' : unit === '천' ? '000' : ''));
}

function period(text) {
  // 환불 기한(예: 7일 이내)과 시행 연도는 결제 주기로 보지 않습니다.
  if (/매달|매월|월간|(?:^|[^\d가-힣])월(?:$|[\s\d₩￦/().]|정액|구독)/.test(text)) return '1개월';
  if (/매년|연간|(?:^|[^\d가-힣])연(?:$|[\s\d₩￦/().]|정액|구독)/.test(text)) return '1년';
  if (/매주|주간/.test(text)) return '1주';
  const term = text.match(/(?:^|[^\d])([1-9]\d{0,2})\s*(개월|년|주|일)(?!\s*(?:이내|내|전|후|까지))(?:마다|간|권|당|분|$|\s)/);
  return term ? term[1] + term[2] : '';
}

const plain = html => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|\s+/g, ' ').trim();

function inspectPage(html) {
  const source = html.replace(/<!--[\s\S]*?-->/g, '');
  const contactScript = (source.match(/<script\b[^>]*>/gi) || []).some(tag =>
    /\stype\s*=\s*["']module["']/i.test(tag) && /\ssrc\s*=\s*["'](?:\.?\/)?intro\/contact\.js(?:\?[^"']*)?["']/i.test(tag));
  const body = source.replace(/<(script|style|template|noscript|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const visible = body.replace(/<([a-z][\w-]*)\b[^>]*\s(?:hidden\b|aria-hidden\s*=\s*["']true["'])[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const text = plain(visible);
  const fees = visible.match(/<h[1-6]\b[^>]*>\s*(?:이용\s*)?요금\s*<\/h[1-6]>([\s\S]*?)(?=<h[1-6]\b|$)/i);
  return {
    text, fees: fees ? plain(fees[1]) : '',
    operator: contactScript && /<[^>]+\sdata-operator(?:\s|=|>)/i.test(visible),
    hardcodedEmail: /\shref\s*=\s*["']mailto:/i.test(visible),
    hardcodedInquiry: /<a\b[^>]*\shref\s*=[^>]*>\s*학원\s*도입\s*문의\s*<\/a>/i.test(visible),
    academy: contactScript && (body.match(/\sdata-academy-contact\s*=/gi) || []).length === 2,
    free: /유료\s*상품이\s*없(?:습니다|으며|어\s)/.test(text),
    price: amounts(text),
  };
}

async function check() {
  const { CONFIG } = await import('../public/js/config.js');
  const { CONTACT, publicContact, sellerText } = await import('../public/intro/contact.js');
  if (!settings(CONFIG) || !settings(CONTACT)) throw new Error('잘못된 공개 설정 형식');
  const pages = {};
  for (const key of ['terms', 'privacy', 'intro', 'academy']) {
    const html = await readFile(new URL('../public/' + key + '.html', import.meta.url), 'utf8');
    pages[key] = inspectPage(html);
  }
  const { terms, privacy, intro, academy } = pages;
  const account = !!(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);
  const checkout = paymentUrl(CONFIG.CHECKOUT_URL), portal = paymentUrl(CONFIG.PORTAL_URL);
  const label = filled(CONFIG.PRICE_LABEL) ? CONFIG.PRICE_LABEL.trim() : '';
  const money = amounts(label), cycle = period(label);
  const priced = money.length === 1 && !!cycle;
  const paid = !!(account && checkout && portal && label);
  const changed = ['CHECKOUT_URL', 'PRICE_LABEL', 'PORTAL_URL'].some(key => entered(CONFIG, key));
  const contact = publicContact(CONTACT), seller = !!sellerText(CONTACT);
  const operator = !!contact.email && terms.operator && privacy.operator;
  const trial = /시범\s*운영(?:\s*중|\s*기간(?:으로|에는|은|동안)?)?\s*무료(?![^.!?]{0,20}(?:아닙|이용할\s*수\s*없|제공하지\s*않))/.test(academy.text);
  const rows = {
    '계정 서비스 설정': account,
    '결제 링크': checkout,
    '가격과 주기 표시': priced,
    '구독 관리 링크': portal,
    '공개 운영자와 이메일': operator,
    '판매자 정보 표시': operator && seller,
    '학원 도입 문의 링크': !!contact.academy && academy.academy,
  };
  const warnings = [];
  if (changed && !paid) warnings.push('결제·가격·구독 관리 중 일부만 입력했거나 앱 설정이 미완성입니다.');
  if (entered(CONFIG, 'PRICE_LABEL') && !priced) warnings.push('가격 문구에서 양수 원화 금액 한 개와 주기를 확인해 주세요.');
  if ((entered(CONTACT, 'operator') || entered(CONTACT, 'email')) && !operator)
    warnings.push('공개 운영자·이메일 한 쌍과 약관·개인정보 처리방침의 표시 위치를 확인해 주세요.');
  if (terms.hardcodedEmail || privacy.hardcodedEmail) warnings.push('정책 문서에 공개 설정 외의 이메일 주소가 포함되어 있습니다.');
  if (academy.hardcodedInquiry || academy.hardcodedEmail) warnings.push('학원 소개에 공개 설정 외의 문의 주소가 포함되어 있습니다.');
  if (entered(CONTACT, 'academyUrl') && (!contact.academy || !academy.academy))
    warnings.push('학원 접수 주소와 두 곳의 문의 링크 표시 위치를 확인해 주세요.');
  if (Object.hasOwn(CONTACT, 'seller') && (!settings(CONTACT.seller)
    || (!seller && Object.values(CONTACT.seller).some(v => v !== ''))))
    warnings.push('판매자 정보가 불완전합니다. 공개 연락처와 판매자 여섯 항목을 함께 확인해 주세요.');

  for (const [name, page] of [['이용약관', terms], ['개인정보 처리방침', privacy], ['학생 소개', intro]]) {
    if (paid && page.free) warnings.push(name + '에 유료 상품이 없다는 문구가 남아 있습니다.');
    if (!paid && !page.free) warnings.push(name + '에 유료 상품이 없다는 안내가 빠졌습니다.');
    if (!paid && page.price.length) warnings.push(name + '에 결제 비활성 상태와 다른 금액이 있습니다.');
    if (paid && priced && page.price.some(value => value !== money[0]))
      warnings.push(name + '과 표시 가격의 금액이 다릅니다.');
  }
  if (!trial || academy.price.length) warnings.push('학원 소개의 무료 시범 운영 안내와 금액 표시를 확인해 주세요.');
  if (paid) {
    const { fees } = terms;
    if (!priced || !amounts(fees).includes(money[0]) || period(fees) !== cycle)
      warnings.push('표시 가격과 약관의 금액·주기를 대조해 주세요.');
    if (!/해지/.test(fees) || !/환불/.test(fees) || !/동의/.test(fees))
      warnings.push('약관 요금 항목의 해지·환불·동의 안내를 확인해 주세요.');
    if (!operator || !seller) warnings.push('학생 결제 설정이 켜져 있으나 판매자와 공개 연락처 표시가 준비되지 않았습니다.');
  }

  console.log('수능실전 공개 설정 · 로컬 파일 기준');
  for (const [name, yes] of Object.entries(rows)) console.log(name + ' — ' + (yes ? '설정 있음' : '미설정 또는 형식 확인 필요'));
  console.log('학생 결제 설정 — ' + (paid ? '앱에서 결제 설정 켜짐' : '결제 비활성'));
  console.log('학생 안내 — ' + (terms.free && privacy.free && intro.free ? '세 문서에 유료 상품 없음 문구 포함' : '요금 안내 직접 확인'));
  console.log('학원 안내 — ' + (trial ? '시범 운영 중 무료 문구 포함' : '요금 안내 직접 확인'));
  for (const message of warnings) console.log('주의 — ' + message);
  if (process.argv.includes('--expect-free')) {
    if (changed) console.log('주의 — 무료 운영 중에는 결제 링크·가격·구독 관리 링크를 모두 비워 두세요.');
    if (changed || warnings.length) process.exitCode = 1;
    console.log('무료 운영 검사 — ' + (process.exitCode ? '확인 필요' : '통과'));
  }
  console.log('실제 서버·거래·환불, 정보의 진위, 판매 가능 여부와 법적 요건은 별도로 확인해야 합니다.');
}

try { await check(); }
catch {
  console.error('공개 설정 또는 안내 파일을 읽을 수 없습니다. 파일과 문법을 확인해 주세요.');
  process.exitCode = 1;
}
