# 왈도 모드 (waldo-mode)

Claude Code 채팅 옆에 "왈도 모드" 패널을 띄우는 모드예요.

- 작업 원칙 6개: 사람이 쓴 말투, 한도 아끼기, 레버리지 금지, 월 7~10% 목표, 반복 작업은 스킬, 앱엔 랜딩페이지
- 승인 대기 체크리스트: Money 저장소 `agency`·`products`·`youtube`에서 Waldo 승인이 필요한 항목. 누르면 체크돼요.
- `/waldo`로 패널을 다시 열어요.
- 같은 원칙을 Claude 시스템 프롬프트에도 넣어요(새 대화부터 적용).

원칙이나 승인 목록을 바꾸려면 `hooks/register.tsx`의 `RULES`, `APPROVALS`를 고치면 돼요.

## 설치

터미널 세션 프롬프트에서:

```
/plugin install waldo-mode --marketplace sangsangbaksa-dev/money
```

셸에서:

```bash
claude plugin install waldo-mode --marketplace sangsangbaksa-dev/money
```
