# 03 팩트체크 — 키보드는 왜 QWERTY 배열일까

웹 검색 사용: 2회 (standard). 줄별 비율은 make_visuals.py로 직접 계산.
이 주제는 통설과 반론이 섞여 있어서, 대본에서는 **확정·가설·미확인을 말로 구분**하도록 썼다.

| # | 대본 속 주장 | 장면 | 판정 | 근거 |
|---|---|---|---|---|
| 1 | 숄스와 동료들이 만든 타자기가 1868년 미국에서 특허를 받았다(밀워키) | 3 | 사실 | [Smithsonian: Fact of Fiction? The Legend of the QWERTY Keyboard](https://www.smithsonianmag.com/arts-culture/fact-of-fiction-the-legend-of-the-qwerty-keyboard-49863249/), [Yasuoka & Yasuoka(2011), On the Prehistory of QWERTY, Zinbun 42](https://repository.kulib.kyoto-u.ac.jp/dspace/bitstream/2433/139379/1/42_161.pdf) |
| 2 | 1868년 건반은 피아노식 두 줄, 알파벳 순서에 가까웠다 | 3 | 사실 | 같은 출처(Smithsonian, Yasuoka). **`t02` 그림의 1868 배치는 숫자·기호를 뺀 개략도**이며 화면에 '개략도'로 명시 |
| 3 | QWERTY는 이후 몇 년간 고쳐진 결과 | 3 | 사실 | [Yasuoka & Yasuoka(2011)](https://repository.kulib.kyoto-u.ac.jp/server/api/core/bitstreams/dc434be9-80cd-499b-a984-f9fa35954c3b/content) |
| 4 | 초기 타자기는 반원형 활자대가 한 점을 때리는 구조, 이웃 활자대를 빠르게 연달아 치면 엉켰다 | 4 | 사실 | [Smithsonian](https://www.smithsonianmag.com/history/fact-of-fiction-the-legend-of-the-qwerty-keyboard-49863249/) (엉킴 설명 및 통설 소개). `t04`는 개략도 |
| 5 | 숄스 초기 타자기는 종이 아랫면을 때리는 방식이라 쓴 글자를 바로 보기 어려웠다 | 4 | 사실 | 일반 타자기사 지식(업스트라이크·블라인드 라이팅). Smithsonian 기사에서도 구조 설명 |
| 6 | 엉킴이 배열 변화의 유일한 이유였다는 기록은 확실하지 않다 | 4, 6 | 사실(논쟁 상태를 정확히 표현) | [Smithsonian](https://www.smithsonianmag.com/innovation/fact-of-fiction-the-legend-of-the-qwerty-keyboard-49863249/), [UW-Madison wi101: Was QWERTY designed to slow down the typist...](https://wi101.wisc.edu/qwerty-keyboard-and-morse-code/) |
| 7 | 야스오카 연구팀(2011)은 전신 기사(모스 부호 받아쓰기) 영향을 제시 | 5 | 사실 | [Yasuoka & Yasuoka(2011)](https://repository.kulib.kyoto-u.ac.jp/dspace/bitstream/2433/139379/1/42_161.pdf), [Smithsonian](https://www.smithsonianmag.com/history/the-qwerty-keyboard-will-never-die-where-did-the-150-year-old-design-come-from-49863249/) |
| 8 | 미국식 모스 부호에는 헷갈리기 쉬운 신호 조합이 있었다 | 5 | 사실 | 같은 출처(예: Z와 'SE'의 혼동 사례가 논문에 제시됨). 대본은 구체 예시를 말하지 않음 |
| 9 | 전신 기사 가설은 확정 정설이 아니라 유력 가설 | 5, 6 | 판단(보수적 표현) | [wi101](https://wi101.wisc.edu/?p=6663)에서도 논쟁 중으로 다룸 |
| 10 | 1874년 레밍턴 첫 판매 모델은 지금과 거의 같지만 R이 맨 아랫줄 등 차이 | 5 | 사실 | [Yasuoka & Yasuoka(2011)](https://repository.kulib.kyoto-u.ac.jp/dspace/bitstream/2433/139379/1/42_161.pdf). `t02`의 1874 배열은 이 논문 서술을 바탕으로 한 재구성 — **편집 전 논문 그림과 한 번 더 대조 권장** |
| 11 | 1873년 레밍턴과 생산 계약 | 연표 | 사실 | [Smithsonian](https://www.smithsonianmag.com/arts-culture/fact-of-fiction-the-legend-of-the-qwerty-keyboard-49863249/) |
| 12 | 1878년 무렵 오늘과 거의 같은 배열이 자리잡음(시프트 키 모델 포함) | 5, 연표 | 사실 | 같은 출처. 레밍턴 No.2(1878, 대소문자 시프트)는 일반 타자기사 지식 |
| 13 | 1893년 대형 제조사 연합(유니언 타자기 회사)이 QWERTY를 표준으로 | 연표 | 사실 | [Smithsonian](https://www.smithsonianmag.com/innovation/why-do-keyboards-have-the-qwerty-layout-49863249/) — 대본 내레이션에는 연표 화면으로만 나옴 |
| 14 | '일부러 느리게 치게 했다'는 근거 없음 | 6 | 사실 | [wi101](https://wi101.wisc.edu/qwerty-keyboard-and-morse-code/), [Smithsonian](https://www.smithsonianmag.com/history/fact-of-fiction-the-legend-of-the-qwerty-keyboard-49863249/) |
| 15 | TYPEWRITER는 맨 윗줄만으로 칠 수 있다 | 6 | 사실 | 직접 확인: T,Y,P,E,W,R,I 모두 QWERTYUIOP 줄에 있음(make_visuals.py 작성 중 확인) |
| 16 | 그게 판매용으로 의도됐다는 증거는 없다 | 6 | 미확인(통설) | 널리 퍼진 이야기지만 당시 1차 기록을 확인하지 못함 → 대본에서 '확인 안 됨'으로 판정 |
| 17 | 드보락 배열은 1936년 오거스트 드보락이 특허 | 7 | 사실 | [Liebowitz & Margolis, The Fable of the Keys](https://personal.utdallas.edu/~liebowit/keys1.html) |
| 18 | 가운데 줄 비율: QWERTY 약 1/3(34%), 드보락 약 70%(71%) | 7 | 계산값 | 영어 문자 빈도 근사표(일반 지식)로 계산. 빈도표에 따라 몇 %p 달라질 수 있음 |
| 19 | 1940년대 해군 연구는 드보락이 관여했다는 지적 | 7 | 사실 | [Liebowitz & Margolis](https://personal.utdallas.edu/~liebowit/keys1.html), [Reason: Typing Errors](https://reason.com/1996/06/01/typing-errors/) |
| 20 | 1950년대 미 정부 연구(스트롱, 1956)에서 재훈련 이득이 없다는 결과 | 7 | 사실 | [Liebowitz & Margolis](https://personal.utdallas.edu/~liebowit/keys1.html) |
| 21 | 경제학계: 경로 의존성(데이비드, 1985) vs 반론(리보위츠·마골리스, 1990) | 7 | 사실 | [Liebowitz & Margolis](https://personal.utdallas.edu/~liebowit/keys1.html), [JSTOR Daily: The QWERTY Truth](https://daily.jstor.org/the-qwerty-truth), [Language Log: QWERTY forever](https://languagelog.ldc.upenn.edu/nll/?p=68794) |
| 22 | 학원–타자수–회사–제조사 고착 고리 | 7 | 해석(설명 모델) | 경로 의존성 논의의 일반적 설명. 사실 주장이 아니라 구조 설명으로 제시 |

## 의도적으로 뺀 내용
- 1888년 신시내티 타자 대회 일화: 경로 의존성 논쟁에서 자주 인용되지만 세부(참가자·조건)에 대한 반론이 있어 제외.
- 한글 두벌식 배열 이야기: 검색 한도 안에서 표준 제정 연도를 확인하지 못해 제외(후속 영상 소재).

## 검색 기록
1. `QWERTY typewriter jam myth Yasuoka telegraph Sholes 1868 patent 1878` (standard)
2. `Liebowitz Margolis "Fable of the Keys" Dvorak Navy study Paul David 1985 QWERTY path dependence` (standard)
