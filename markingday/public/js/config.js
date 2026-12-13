// 배포 설정. 비워 두면 계정·결제 없이 "로컬 모드"로 동작하고 모든 기능이 열린다.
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
