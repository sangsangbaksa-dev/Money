# 01 팩트체크 — 하늘은 왜 파랗고 노을은 왜 붉을까

웹 검색 사용: 1회 (standard). 나머지는 교과서 수준 지식이거나 make_visuals.py로 직접 계산한 값.

| # | 대본 속 주장 | 장면 | 판정 | 근거 |
|---|---|---|---|---|
| 1 | "하늘이 파란 건 바다가 비쳐서"는 틀린 설명이다. 사막 위 하늘도 파랗다 | 2 | 사실 | 일반 교과 지식. 하늘색은 대기 분자 산란으로 생김 → [Physics FAQ: Why is the sky blue?](https://math.ucr.edu/home/baez/physics/General/BlueSky/blue_sky.html) |
| 2 | 바다가 파랗게 보이는 데에는 하늘빛 반사가 한몫한다 | 2 | 사실(단, 물 자체의 흡수도 원인) | 일반 교과 지식. 대본에서 '한몫'이라고만 표현해 단정 피함 |
| 3 | 우유 탄 물 + 손전등 실험: 옆은 푸르스름, 끝은 주황 | 3 | 사실(잘 알려진 교실 실험) | 일반 교과 지식. 우유가 너무 많으면 흰색이 됨 — 대본에 경고 포함. **촬영 전 직접 해 보고 농도 확인할 것** |
| 4 | 공기 분자는 빛의 파장보다 훨씬 작다 | 4 | 사실 | 일반 교과 지식 (분자 크기 ~0.3nm, 가시광 400~700nm) |
| 5 | 산란 세기는 파장의 네제곱에 반비례(레일리 산란) | 4 | 사실 | [Physics FAQ](https://math.ucr.edu/home/baez/physics/General/BlueSky/blue_sky.html), [Atmospheric Optics: Why is the sky blue?](https://atoptics.co.uk/atoptics/blsky.htm) |
| 6 | 1871년 영국 물리학자 레일리가 정리 | 4 | 사실 | 일반 교과 지식(레일리 경, 1871년 하늘빛 논문). Physics FAQ에도 레일리의 산란 이론으로 소개 |
| 7 | 450nm 대 700nm → 파란빛이 약 6배 더 흩어진다 | 4 | 계산값 | (700/450)⁴ = 5.86. make_visuals.py `s03_rayleigh_curve` |
| 8 | 지표에 닿는 햇빛엔 보라가 파랑보다 적다 | 5 | 사실 | [Physics FAQ](https://math.ucr.edu/home/baez/physics/General/BlueSky/blue_sky.html) (태양 스펙트럼·상층 대기 흡수 언급) |
| 9 | 사람 눈은 보라에 둔하다 | 5 | 사실 | [Live Science: Blue Skies Only In the Eye of the Beholder](https://www.livescience.com/320-blue-skies-eye-beholder.html), CIE 명소시 감도 곡선(일반 교과 지식) |
| 10 | 하늘빛은 보라·파랑·초록이 섞인 빛이고 눈이 이를 하늘색으로 읽는다 | 5 | 사실 | [Atmospheric Optics](https://www.atoptics.co.uk/blog/why-is-the-sky-blue/) |
| 11 | 노을은 빛이 대기를 길게 통과하며 파랑을 잃기 때문 | 6 | 사실 | [NOAA SPC: The Colors of Sunset and Twilight](https://www.spc.noaa.gov/publications/corfidi/sunset) |
| 12 | 지평선 근처에선 머리 위보다 공기를 "서른 배 넘게" 통과 | 6 | 계산값(근사식) | Kasten & Young(1989) 공기질량 근사식으로 고도 0°에서 약 38. 대본은 보수적으로 "서른 배 넘게"라고만 말함. 굴절·지형에 따라 달라짐 |
| 13 | 낮에도 해 자체는 약간 노랗게 보인다 | 6 | 사실 | 일반 교과 지식. 계산 결과(고도 30°의 해 색)와도 일치 |
| 14 | 애니메이션의 색은 레일리 식과 통과 거리만으로 계산한 값 | 7 | 사실(제작 방식) | make_visuals.py: 5778K 흑체 근사 × exp(−τ·공기질량), CIE 등색함수 근사 → sRGB. 오존·에어로졸 미포함이라 실제 하늘과 다를 수 있음 — 자막으로 고지 |
| 15 | 실제 노을이 더 진하고 다채로운 건 먼지·연기·수증기 등 영향 | 7 | 사실 | [NOAA SPC](https://spc.noaa.gov/publications/corfidi/sunset.html) (에어로졸·구름의 역할 설명) |
| 16 | 구름은 물방울이 커서 모든 색을 비슷하게 흩으므로 흰색 | 8 | 사실 | 일반 교과 지식(미 산란). [Atmospheric Optics](https://atoptics.co.uk/blog/opod-why-is-the-sky-blue/) |
| 17 | 미세먼지 많은 날 하늘이 희뿌연 것도 큰 입자 때문 | 8 | 대체로 사실 | 일반 교과 지식. 단, 황사·연무의 색은 성분에 따라 누렇게도 보임 → 대본은 "비슷한 이유"로만 표현 |

## 의도적으로 뺀 내용
- 화성의 푸른 노을: 흥미롭지만 이번 검색 한도 안에서 출처를 따로 확인하지 않아 제외.
- "틴들이 처음 발견" 같은 발견사 서술: 우선권 논쟁이 있어 제외. 레일리 연도만 언급.

## 검색 기록
1. `Rayleigh scattering why sky not violet eye sensitivity sunset path length` (standard)
