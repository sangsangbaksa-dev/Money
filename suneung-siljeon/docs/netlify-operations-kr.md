# 수능실전 · Netlify Free 전환 전 운영 점검

2026년 12월 30일 한국 시간 확인 · 신규 크레딧 요금제 기준. 공개 문서와 로컬 후보만 대조했다. 실제 가입·약관 수락·배포·결제는 진행하지 않았다.

**상업용 교육 앱을 운영할 수 있다. 시험일에 중단을 감당하기 어렵다면 Free 단독 운영을 보류한다.** [Netlify 공식 FAQ](https://www.netlify.com/solutions/web-applications/)는 한도 내 상업 이용을 허용한다. [셀프서비스 약관](https://www.netlify.com/pdf/self-serve-subscription-agreement.pdf) 제2.5·2.6·4.1절에 따라 호스팅 자체를 재판매하거나 계정을 공유하지 않는다. 기존 [Vercel Hobby](https://vercel.com/legal/terms)에서는 판매를 열지 않는다.

## 한도와 중단에 대비하기

- **월 300크레딧을 팀이 함께 쓴다.** [운영 배포](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/)는 성공한 건당 15크레딧이 든다. 월 4회면 60을 쓰고 웹 요청·전송량·함수 실행 등에 최대 240이 남는다. GitHub에 자주 올리더라도 운영 반영은 검증한 버전으로 묶는다. 실제 수용 인원과 비용은 사용량에 따라 달라진다. 도메인·Supabase·외부 AI·결제대행료는 별도다.
- **소진 시 같은 팀의 모든 프로젝트가 웹 요청을 받지 못한다.** [Free](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/credit-based-pricing-plans/)에서는 추가 크레딧을 살 수 없고 자동 충전이나 유료 자동 전환도 없다. 운영자가 요금제를 올리지 않으면 [다음 결제 주기에 재개](https://docs.netlify.com/manage/billing/resume-paused-projects/)된다. 시험 전 [사용량 알림](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/billing-faq-for-credit-based-plans/)과 팀 전체 잔량을 확인한다. 여유가 적으면 배포를 미루고 별도 연락망으로 대체 자료를 안내한다.

## 누가 무엇을 배포할 수 있나

- Free에는 팀 소유자 1명 외에 추가 운영 좌석이 없다. 개인 소유 비공개 GitHub 저장소를 연결할 때는 본인 계정 연동과 커밋 작성자 인식을 확인한다. [조직 소유 비공개 저장소 연결](https://www.netlify.com/guides/netlify-pro-no-more-workarounds/)과 비공개 저장소의 추가 Git 기여자 권한은 Free에서 지원하지 않는다. [작성자를 인식하지 못한 배포](https://docs.netlify.com/deploy/deploy-overview/)는 보류될 수 있다.
- [CLI 수동 배포](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/)로 로컬에서 만든 파일을 Git 연동과 Netlify 원격 빌드 없이 올릴 수 있다. 실제 배포에는 계정 인증과 산출물 업로드가 필요하다. 공개 파일과 `/api/ai` 함수 묶음을 분리하고 원본 저장소·학생 자료·비밀 키는 공개 폴더에서 뺀다. 출시 전 프로젝트 공개 범위와 함수 응답을 확인한다.
- [동기 함수](https://docs.netlify.com/build/functions/configuration/)의 기본 메모리는 1,024MB, 실행 한도는 60초다. 버퍼 방식의 요청과 응답은 각각 최대 6MB다. 바이너리를 직접 올리면 인코딩 때문에 원본 기준 약 4.5MB로 줄어든다. 앱은 [스캔용 PDF](../api/_scan.js) 원본을 3,000,000바이트 미만으로 제한하고 JSON에 담아 보낸다. 합성 파일로 용량 경계와 지연 시 복구를 확인한다. [Netlify 함수](../hosting/netlify/functions/ai.mjs)는 공유 예산 설정이 빠지면 AI를 중지한다.

## 학생 자료와 결제

1. 신규 함수의 [기본 실행 지역](https://docs.netlify.com/build/functions/configuration/)은 미국 오하이오(`cmh`)다. 지역 선택은 Pro·Enterprise에서 지원한다. 접속 IP·로그, 로그인과 학원 기록, AI에 보내는 문항·사진을 구분해 Netlify·Supabase·AI 제공사별 처리 국가와 보관·삭제 절차를 확인한다. 원문·인증 토큰은 운영 로그에 남기지 않는다.
2. 개인정보 처리를 맡긴다면 [개인정보 보호법 제26조](https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1029335181)에 따라 [처리 계약](https://www.netlify.com/pdf/netlify-dpa.pdf)과 [재수탁자](https://www.netlify.com/legal/subprocessors/)를 대조하고 업무·수탁자 공개, 재위탁 동의와 감독 절차를 확인한다.
3. 국외 조회·위탁·보관은 [제28조의8](https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1029334869)에 따른 근거와 보호조치를 확인한다. 별도 동의가 필요한지, 계약 체결·이행에 필요한 위탁·보관으로서 법정 공개 또는 통지 요건을 충족하는지 등을 검토한다. 이전 항목·국가·시기·방법, 수령자·연락처, 목적·기간, 거부 방법·절차와 영향을 안내한다. 확인 전에는 해당 전송을 열지 않는다.
4. [이용 정책 제13항](https://www.netlify.com/legal/acceptable-use-policy/)에 따라 카드번호와 카드 인증정보는 PCI DSS를 준수하는 결제대행사가 직접 받는다. 함수·폼·빌드·저장소·로그를 거치지 않도록 반환 주소와 결제 알림까지 점검한다.

## 주소를 바꾸는 순서

1. **기존 주소를 유지한다.** 프로토콜·호스트명·포트 중 하나라도 바뀌면 [브라우저 저장소](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy)가 분리된다. [기존 이동 코드](../public/js/core/origin-move.js)는 옛 Vercel 주소에서 현재 Vercel 주소로의 이동만 지원한다. 시험·저장·채점을 마치고 같은 계정의 동기화를 확인한 뒤 [학습 기록 JSON과 기기 전용 원본](hosting-kr.md)을 따로 보관한다. 진행 중 시험·시험지 PDF·녹음은 JSON만으로 복구되지 않는다. 앱은 가져온 파일의 소유자를 판별할 수 없다. 본인이 내보낸 파일만 사용하고 복원 전 자동 사본도 따로 보관한다. 전체 복원은 항목 단위로 적용되며 이전 사본에 없는 항목까지 지우지는 않는다.
2. **인증 경로를 먼저 맞춘다.** [Supabase](https://supabase.com/docs/guides/auth/redirect-urls)의 Site URL과 Redirect URLs에 새 기본 주소 및 [앱이 보내는 정확한 복귀 경로](../public/js/lib/account.js)를 각각 반영한다. 전환 중에는 운영자가 관리하는 옛 복귀 경로도 유지한다. 인증 코드나 토큰을 다른 주소로 넘기지 않는다.
3. **확인 후 전환한다.** 합성 자료로 재로그인·가입 메일·비밀번호 재설정·학원 초대와 권한·백업 복원·오프라인 재개를 점검한다. 인쇄물의 QR과 공유 링크도 확인한다. 누락이나 권한 오류가 있으면 전환을 멈추고 양쪽 기록을 보존한다. 전체 사용자를 강제로 이동시키거나 브라우저 데이터를 지우지 않는다.
## 전환 전 재현 검사

기존 빌드와 계정 정보를 비운 로컬 미리보기를 각각 새 폴더에 만든다. Playwright Chromium을 준비하고 `suneung-siljeon`에서 실행한다. 두 폴더 모두 합성 자료만 쓴다.

```sh
npm ci --prefix hosting --ignore-scripts --no-audit --no-fund
node hosting/build.mjs vercel 기존폴더
node hosting/build.mjs preview 이전후폴더
node scripts/verify-transfer-links.mjs 이전후폴더
node scripts/verify-transfer-study.mjs 기존폴더 이전후폴더
node scripts/verify-transfer-study.mjs 이전후폴더 기존폴더
```

화면과 QR에서 새 공개 주소를 확인하고, 두 방향에서 기록 내려받기와 복원, 이어 풀기, 사용자 변경 시 중단을 검사한다. 실제 메일 인증과 계정 동기화, 실물 인쇄·카메라, 새 호스트의 운영 한도는 별도 확인 대상이다.
