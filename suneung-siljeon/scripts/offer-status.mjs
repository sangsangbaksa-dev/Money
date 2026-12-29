// 저장소에 공개될 설정만 읽습니다. 실제 계정 조회, 결제 요청, 이메일 전송은 하지 않습니다.
import { readFile } from 'node:fs/promises';
import { CONFIG } from '../public/js/config.js';
import { CONTACT, publicContact } from '../public/intro/contact.js';

const filled = v => typeof v === 'string' && !!v.trim();
function https(v) {
  if (!filled(v) || !/^https:\/\/[^/]/i.test(v) || /[\s\\]/.test(v)) return false;
  try {
    const u = new URL(v);
    return !u.username && !u.password;
  } catch { return false; }
}
const contact = publicContact(CONTACT);
const files = await Promise.all(['terms', 'privacy', 'intro', 'academy'].map(name =>
  readFile(new URL(`../public/${name}.html`, import.meta.url), 'utf8')));
const student = {
  '계정 서비스 설정': !!(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY),
  '결제 링크': https(CONFIG.CHECKOUT_URL),
  '가격과 주기 표시': filled(CONFIG.PRICE_LABEL),
  '구독 관리 링크': https(CONFIG.PORTAL_URL),
};
const paid = Object.values(student).every(Boolean);
const copy = files.slice(0, 3).some(text => /유료 상품이 없/.test(text));
const rows = { ...student, '공개 운영자와 이메일': !!contact.email, '학원 도입 문의 링크': !!contact.academy };
console.log('수능실전 공개 설정 · 로컬 파일 기준');
for (const [name, yes] of Object.entries(rows)) console.log(`${name} — ${yes ? '설정 있음' : '미설정 또는 형식 확인 필요'}`);
console.log(`학생 결제 설정 — ${paid ? '공개 항목 입력됨' : '결제 비활성'}`);
console.log(`학생 안내 — ${copy ? '유료 상품 없음 문구 포함' : '요금 안내 직접 확인'}`);
console.log(`학원 안내 — ${/시범 운영/.test(files[3]) ? '시범 운영 문구 포함' : '요금 안내 직접 확인'}`);
if (paid && copy) console.log('주의 — 결제 설정과 공개 무료 안내가 서로 다릅니다.');
console.log('실제 판매 가능 여부, 거래·해지·환불 처리, 서버 상태는 이 결과로 확인할 수 없습니다.');
// 현재 무료 배포를 검증할 때만 호출자가 명시적으로 선택하는 검사입니다.
if (process.argv.includes('--expect-free') && (paid || !copy)) process.exitCode = 1;
