// 배포 설정. SUPABASE_*가 있으면 계정 방식(로그인해야 쓰고 기록은 계정에 저장). 비우면 로컬 모드.
// anon key는 공개돼도 되는 키다 (데이터는 RLS로 보호).
export const CONFIG = {
  SUPABASE_URL: 'https://oqcousmcmsabxnqigmfo.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_OeLTZ4uK9e0cLfkxTtSzpA_6jFTmHvV', // 공개용 publishable 키 (데이터는 RLS로 보호)
  // Stripe 결제 링크 (월 $5 구독). 앱이 ?client_reference_id=<유저ID>&prefilled_email= 을 붙인다.
  CHECKOUT_URL: '',
  // Stripe 고객 포털 로그인 링크 (구독 해지·카드 변경)
  PORTAL_URL: '',
  PRICE_LABEL: '월 $5',
};
