// 고립된 임시 디렉터리에서 CLI의 실제 종료 코드와 값 비노출을 검사합니다.
// 계정·결제·메일 서비스는 사용하지 않고 공개 항목도 테스트 값으로 대체합니다.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = await mkdtemp(join(tmpdir(), 'ss-free-offer-'));
const entry = join(dir, 'scripts/offer-status.mjs');
const moduleUrl = new URL('../public/intro/contact.js', import.meta.url).href;
const fake = 'synthetic-value-never-print';
const account = { SUPABASE_URL:'https://account.test', SUPABASE_ANON_KEY:fake };
const payment = {
  CHECKOUT_URL:'https://buy.test/' + fake,
  PORTAL_URL:'https://manage.test/' + fake,
  PRICE_LABEL:'월 12,345원',
};
const contact = { operator:'가상운영팀', email:'desk@contact.test', academyUrl:'https://apply.contact.test/form' };
const seller = {
  company:'가상연습상점', representative:'가상담당자', phone:'02-0000-0001', address:'가상시 시험로 0',
  businessNumber:'000-00-00001', mailOrderNumber:'제 2026-가상구-0001호',
};
const script = '<script type="module" src="intro/contact.js"></script>';
const box = '<p data-operator>현재 공개된 문의처가 없습니다.</p>' + script;
const slot = '<span data-academy-contact="btn line" hidden></span>';
const free = '<p>지금은 유료 상품이 없습니다.</p>';
const pages = {
  terms:'<h2>요금</h2>' + free + box, privacy:free + box, intro:free,
  academy:'<p>시범 운영 중 무료</p>' + slot.repeat(2) + script,
};
const paid = {
  terms:'<h2>요금</h2><p>매월 12,345원. 결제 동의, 해지 및 환불 안내.</p>' + box,
  privacy:'결제 처리 안내' + box, intro:'월 12,345원',
};
let count = 0;
async function run({ config = {}, info = {}, html = {}, checkFree = true, expected = 1, broken = false } = {}) {
  const cfg = broken ? 'export const CONFIG = "' + fake : 'export const CONFIG = ' + JSON.stringify({ ...account, ...config });
  await writeFile(join(dir, 'public/js/config.js'), cfg);
  await writeFile(join(dir, 'public/intro/contact.js'), 'export {publicContact,sellerText} from ' + JSON.stringify(moduleUrl)
    + '; export const CONTACT = ' + JSON.stringify(info));
  for (const [key, body] of Object.entries({ ...pages, ...html }))
    await writeFile(join(dir, 'public', key + '.html'), '<!doctype html><body>' + body + '</body>');
  const result = spawnSync(process.execPath, [entry, ...(checkFree ? ['--expect-free'] : [])],
    { cwd:dir, encoding:'utf8', timeout:10000, windowsHide:true });
  const output = result.stdout + result.stderr;
  count++;
  const hidden = [fake, ...Object.values(payment), ...Object.values(contact), ...Object.values(seller)];
  assert.equal(hidden.some(value => output.includes(value)), false, '설정값 출력 ' + count);
  assert.equal(result.status, expected, '종료 코드 ' + count);
  return output;
}

try {
  for (const dirName of ['scripts', 'public/js', 'public/intro']) await mkdir(join(dir, dirName), { recursive:true });
  await writeFile(join(dir, 'package.json'), '{"type":"module"}');
  await copyFile(new URL('./offer-status.mjs', import.meta.url), entry);
  assert.match(await run({ expected:0 }), /무료 운영 검사 — 통과/);
  assert.match(await run({ config:{ CHECKOUT_URL:'', PRICE_LABEL:'', PORTAL_URL:'' }, expected:0 }), /결제 비활성/);
  for (const [key, value] of Object.entries(payment)) {
    for (const item of [value, ' ', fake, null, false, 123]) {
      assert.match(await run({ config:{ [key]:item } }), /일부만 입력|미완성/);
    }
  }
  for (const [key, name] of [['terms','이용약관'], ['privacy','개인정보 처리방침'], ['intro','학생 소개']]) {
    const hidden = '<!--' + free + '--><script>' + free + '</script><div hidden>' + free + '</div>' + box;
    assert.ok((await run({ html:{ [key]:hidden } })).includes(name));
    assert.ok((await run({ html:{ [key]:pages[key] + '<p>월 12,345원</p>' } })).includes(name));
  }
  await run({ html:{ academy:pages.academy.replace('중 무료', '중입니다') } });
  await run({ html:{ academy:pages.academy.replace('중 무료', '중 무료로 이용할 수 없습니다') } });
  await run({ html:{ academy:pages.academy + '<a href="https://apply.contact.test/form">학원 도입 문의</a>' } });
  await run({ info:[] });
  await run({ info:{ ...contact, seller:null } });
  await run({ info:{ ...contact, seller:[] } });
  for (const price of ['월 12,345원', '월 ₩12,345', '월 KRW 12,345', '월 1만 원'])
    await run({ html:{ academy:pages.academy + '<p>' + price + '</p>' } });
  await run({ html:{ privacy:free + '<a href="mailto:desk@contact.test">문의</a>' } });
  await run({ info:{ operator:contact.operator } });
  await run({ info:{ email:contact.email } });
  await run({ info:{ ...contact, academyUrl:'https://apply.contact.test/?q=' + fake } });
  await run({ info:contact, html:{ terms:free + box.replace('data-operator','data-old') } });
  await run({ info:contact, html:{ privacy:free + box.replace(script,'') } });
  await run({ info:contact, html:{ academy:pages.academy.replace(slot, '') } });
  await run({ info:{ seller } });
  for (const field of Object.keys(seller)) await run({ info:{ ...contact, seller:{ ...seller, [field]:'' } } });
  await run({ info:{ academyUrl:contact.academyUrl }, expected:0 });
  await run({ info:{ operator:contact.operator, email:contact.email }, expected:0 });
  const info = { ...contact, seller };
  assert.match(await run({ info, expected:0 }), /판매자 정보 표시 — 설정 있음/);
  assert.match(await run({ config:payment }), /켜져 있으나 판매자/);
  assert.match(await run({ config:{ ...payment, SUPABASE_URL:'' } }), /결제 비활성/);
  assert.match(await run({ config:{ ...payment, PORTAL_URL:'http://manage.test' } }), /결제 비활성/);
  assert.match(await run({ config:{ ...payment, CHECKOUT_URL:'https://name@buy.test/pay' } }), /결제 비활성/);
  assert.match(await run({ config:{ ...payment, PRICE_LABEL:'월 0원' } }), /양수 원화/);
  const args = { config:payment, info, html:paid, checkFree:false, expected:0 };
  assert.doesNotMatch(await run(args), /주의/);
  assert.doesNotMatch(await run({ ...args, config:{ ...payment, PRICE_LABEL:'₩12,345 / 월' } }), /주의/);
  assert.doesNotMatch(await run({ ...args, html:{ ...paid, terms:paid.terms.replace('매월','2026년 이후 매월') } }), /주의/);
  assert.doesNotMatch(await run({ ...args, html:{ ...paid, terms:paid.terms.replace('환불','7일 이내 환불') } }), /주의/);
  assert.match(await run({ ...args, html:{ ...paid, terms:paid.terms.replace('매월','').replace('환불','7일 이내 환불') } }), /금액·주기/);
  await run({ ...args, checkFree:true, expected:1 });
  assert.match(await run({ ...args, html:{ ...paid, terms:paid.terms.replace('매월','매년') } }), /금액·주기/);
  assert.match(await run({ ...args, html:{ ...paid, intro:'월 99,999원' } }), /금액이 다릅니다/);
  assert.match(await run({ ...args, html:{ ...paid, terms:paid.terms.replace('환불','') } }), /해지·환불·동의/);
  assert.match(await run({ broken:true }), /읽을 수 없습니다/);
  console.log('OFFER OK · ' + count + '개 합성 구성, 단일 오입력·무료 문서·표시 위치·가격 대조·값 비노출');
} finally {
  await rm(dir, { recursive:true, force:true });
}
