# 수능실전 배포본 만들기

원본은 `suneung-siljeon/public`입니다. 이 문서의 명령은 `suneung-siljeon`에서 Node.js 22 이상으로 실행합니다. 앱 자체에는 패키지를 추가하지 않습니다. 배포 단계에만 고정한 esbuild 버전을 씁니다. [빌드 도구 문서](https://esbuild.github.io/api/#splitting).

## 로컬에서 확인하기

```sh
npm ci --prefix hosting --ignore-scripts --no-audit --no-fund
node hosting/build.mjs preview netlify-public
node scripts/test-hosting-release.mjs
node scripts/test-netlify-ai.mjs
```

출력은 새 경로에만 만듭니다. 이미 폴더가 있다면 다른 이름을 선택하세요. `preview`는 공개 계정 설정을 비우고 링크에 `practice.invalid`를 사용하므로 공개 서버로 올리지 않습니다. 테스트 계정 생성, 결제, AI 호출은 필요 없습니다.

- `pack.mjs`가 앱의 스타일 순서를 유지하며 묶고, 진입점과 동적 모듈을 나눕니다. 시험 상태, 계정, 화면 경로, 채점과 메모는 기존 모듈 경로에서도 같은 객체를 참조합니다. 원본 PDF와 소리의 상대 경로를 보존합니다.
- 서비스 워커에는 묶음 전체, 별도로 열리는 페이지의 의존 파일과 공용 진입점을 함께 남깁니다. 새로 만든 앱 캐시 버전에는 원본 번호 뒤에 빌드 식별 숫자가 붙습니다. 이전 탭에서 시험 중이거나 미저장 답이 있으면 기존 업데이트 대기 절차를 따릅니다.
- 실제 배포 전에는 원본 구조 검사, 스모크와 전체 검사를 실행합니다. 별도 디렉터리에 묶은 결과를 `public`으로 두고 스모크, `test-sw-lifecycle`, `test-sw-local-memory`, `test-motion-offline`, `test-workbook-recovery`, `test-academy-first-trial` 등 실제 브라우저 검사를 다시 실행합니다. 원본의 코드 목록을 검사하는 `check.mjs`는 묶기 전에 실행합니다.

## 기존 Vercel

`markingday`를 루트로 유지합니다. `markingday/vercel.json`은 모델 접근 가능 여부를 확인하고, 빌드 패키지를 설치해 `markingday/public`을 생성합니다. 기존의 공개 계정 설정과 정적 페이지 주소를 유지합니다. 원본 `suneung-siljeon/vercel.json`과 출력 경로·헤더·리디렉션은 같습니다. 이전 배포의 복원은 운영 주소를 이전 정상 빌드로 되돌리는 방식으로 진행합니다. 저장소의 원본이나 학생 브라우저 저장소를 비우지 않습니다.

## 별도 Netlify 후보

현재 서비스 주소는 유지합니다. 새 주소로 전환하려면 계정 소유자가 서비스 조건, 인증 메일 복귀 주소, 국외 처리와 기록 이전을 먼저 확인해야 합니다. [기존 기록 이전 점검표](../docs/hosting-kr.md)와 [함수 환경 설정](https://docs.netlify.com/build/functions/environment-variables/)을 확인하세요. 국내 학원 판매 준비와 결제는 별도입니다.

1. 프로젝트 기준 디렉터리는 이 폴더의 상위 `suneung-siljeon`입니다. [netlify.toml](../netlify.toml)에 빌드 명령과 `netlify-public` 출력 폴더, 함수 경로를 지정했습니다. 공개 파일만 수동으로 올리면 AI 함수가 배포되지 않습니다.
2. **승인된 상업용 주소가 있을 때만** 해당 프로젝트의 주 주소를 확정합니다. [Netlify가 제공하는 URL](https://docs.netlify.com/build/configure-builds/environment-variables/#read-only-variables)을 기준으로 대표 주소, 공유·인쇄·QR과 일정 링크를 바꿉니다. 시간표 QR 한도는 84바이트입니다. 주소가 너무 길면 빌드를 멈춥니다. 실제 주소의 로그인 복귀 경로도 Supabase에서 확인합니다.
3. 프로젝트 소유자가 Netlify 관리 화면에서 `SUPABASE_URL`과 브라우저용 `SUPABASE_ANON_KEY`를 빌드와 함수에 각각 제공합니다. 서버 비밀키나 관리자 키는 여기에 쓰지 않습니다. 서버 AI를 사용할 경우에만 함수 런타임에 `OPENAI_API_KEY`를 별도로 설정하고 [공통 집계](../docs/ai-budget.md)와 `AI_SHARED_BUDGET=1`을 확인합니다. 키의 실제 값은 채팅·문서·저장소에 남기지 않습니다.
4. 공개 운영에 동의한 뒤 프로덕션 빌드에만 `MD_NETLIFY_RELEASE=1`을 지정합니다. 기본값과 미리보기 브랜치는 빌드가 중단됩니다. 새 호스팅을 선택해도 결제는 닫혀 있습니다.
5. 새 프로필에서 대표 주소·QR·인증 복귀·앱 설치·오프라인 시험·학원 예시 반을 확인합니다. 기존 사용자에게 전환을 알리기 전에 합성 기록으로 두 주소 간 백업 복구를 검증합니다. 기기 보관 PDF, 녹음과 미저장 답안은 주소만 바꿔서 이전되지 않습니다.
