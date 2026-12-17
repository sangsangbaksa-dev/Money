# 왈도 모드 (waldo-mode)

Claude Code 채팅 옆에 "왈도 모드" 패널을 띄우는 모드예요.

패널 카드 4개:
- **한도**: 5시간·7일 사용량과 대화 길이를 막대로 보여 줘요. 50% 아래면 "여유 있어요 · 빠르게", 80% 아래면 "보통", 그 위면 "아껴 쓰기". 1분마다, 그리고 답이 끝날 때마다 새로 읽어요. 상태 줄에도 `왈도 · 한도 NN%`가 떠요.
- **승인 대기**: Money 저장소 `agency`·`products`·`youtube`에서 Waldo 승인이 필요한 항목과 진행 막대. 누르면 체크돼요.
- **원칙**: 사람이 쓴 말투, 한도 아끼기, 레버리지 금지, 월 7~10% 목표, 반복 작업은 스킬, 앱엔 랜딩페이지.
- **메모**: 떠오른 할 일을 적어 두는 칸. 최근 20개까지.

그 밖에:
- 질문에 레버리지·신용·미수·선물 같은 말이 있으면 "레버리지 금지" 알림을 띄워요(막지는 않아요).
- `/waldo`로 패널을 다시 열어요.
- 원칙을 Claude 시스템 프롬프트에도 넣어요(새 대화부터 적용).
- 체크와 메모는 세션이 바뀌어도 남아요.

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
