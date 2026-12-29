# DB 출시 전 로컬 검사

`001~008`과 공통 AI 호출 한도 SQL을 실제 서비스에 적용하기 전에 별도 임시 메모리 PostgreSQL에서 실행합니다. 가상 계정 네 개만 사용하며 실제 Supabase URL, 환경 변수, 사용자 정보, 결제 키를 읽지 않습니다. 실제 DB에는 접속하지 않습니다.

## 실행

PGlite 0.6.4를 앱과 분리한 임시 폴더에 설치합니다. 예를 들어 Windows PowerShell에서 `suneung-siljeon` 폴더를 연 다음:

```powershell
$dir = Join-Path $env:TEMP 'suneung-siljeon-db-check'
npm install --prefix $dir --save-exact --no-audit --no-fund @electric-sql/pglite@0.6.4
$env:PGLITE_DIR = $dir
node scripts/db-smoke.mjs
```

macOS/Linux에서는 `npm install --prefix /tmp/suneung-siljeon-db-check --save-exact @electric-sql/pglite@0.6.4` 후 `PGLITE_DIR=/tmp/suneung-siljeon-db-check node scripts/db-smoke.mjs`를 실행합니다. 앱의 실행 의존성은 추가하지 않습니다.

## 검증 범위

- 001부터 008까지 순서대로 적용, 가입 시 프로필 생성
- 사용자 데이터 키 1,000개·시험 기록 20,000개·저장 크기 20MB 한도, 초과 묶음 저장의 취소와 줄이기
- 다른 계정의 직접 읽기·쓰기 제한, 내부 용량 확인 함수 실행 제한
- 최신 클라이언트의 변경 시각 조건부 UPDATE와 중복 무시 INSERT가 이전 값을 덮지 않는지 확인 (기존 DB 스키마 사용)
- 학원 초대 코드 일회성·활성 코드 20개 한도, 사용 계정 삭제 후 재사용 차단
- 스터디방 닉네임 제한, 방장만 내보내기, 코드 자동 갱신과 이전 코드 재입장 차단

이 테스트는 단일 연결의 로컬 PostgreSQL(PGlite)에서 검증한 결과입니다. 두 브라우저가 같은 값을 동시에 읽은 뒤 올리는 상황은 별도의 가짜 서버 테스트(test-sync.mjs)에서 재현합니다. 실제 운영 PostgreSQL 버전, 서비스 권한·RLS 설정, 실제 여러 DB 연결의 동시 요청, Stripe 웹훅 또는 서버 환경 변수는 별도 승인된 환경에서 점검해야 합니다. 이전 버전 클라이언트의 무조건 upsert까지 동시 수정 보호가 보장되는 것은 아닙니다. 운영 마이그레이션이나 배포를 이 스크립트로 실행하지 않습니다.

2026-12-30에 PGlite 검사 54개를 통과했습니다. [공통 AI 호출 한도](ai-budget.md)는 익명 호출 제외, 권한 분리, 한국 날짜 일치, 최초 호출과 추가 검산 구분, 집계 상한, 다음 사용일의 식별값 교체를 확인합니다. 실제 DB 마이그레이션이나 결제 기능을 운영 환경에서 실행한 결과가 아닙니다.
