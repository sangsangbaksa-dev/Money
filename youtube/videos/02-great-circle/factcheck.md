# 02 팩트체크 — 비행기는 왜 지도에서 곡선으로 날까

웹 검색 사용: 2회 (standard). 거리·위도 수치는 make_visuals.py로 직접 계산(구면, 반지름 6,371km).

| # | 대본 속 주장 | 장면 | 판정 | 근거 |
|---|---|---|---|---|
| 1 | 기내 지도에서 인천–뉴욕 경로가 위로 휘어 보인다 | 1 | 사실 | [Flightradar24: Why are great circles the shortest flight path?](https://www.flightradar24.com/blog/aviation-explainer-series/flight-paths-and-great-circles-why-are-great-circles-the-shortest-flight-path/), [OAG: Great Circle Routes](https://www.oag.com/blog/great-circle-routes-flight-paths) |
| 2 | 바람·공역은 실제 경로에 영향을 준다 | 2, 7 | 사실 | [OAG](https://www.oag.com/blog/great-circle-routes-flight-paths), [AeroCorner: Why Planes Don't Fly Straight Over the Pacific](https://aerocorner.com/blog/great-circle-pacific-routes/) |
| 3 | 지구 자전 때문에 경로가 크게 휘는 것은 아니다(비행기는 함께 도는 대기 속을 난다) | 2 | 사실 | 일반 교과 지식. 코리올리 효과는 바람 패턴에 영향을 주지만, 항로 모양의 주원인은 대권 |
| 4 | 휘어 보이는 선이 최단 경로(대권) | 2–3 | 사실 | [Flightradar24](https://www.flightradar24.com/blog/aviation-explainer-series/flight-paths-and-great-circles-why-are-great-circles-the-shortest-flight-path/), [Transport Geography: Great Circle Distance](https://transportgeography.org/wp-content/uploads/Map-Great-Circle-Distance.pdf) |
| 5 | 인천–뉴욕: 지도 직선 약 13,800km, 대권 약 11,100km, 차이 약 2,700km | 3 | 계산값 | 공항 좌표(ICN 37.46N 126.44E, JFK 40.64N 73.78W)로 계산: 13,798 / 11,090 / 2,708km. 실제 비행거리는 항로에 따라 다름 |
| 6 | 그 차이는 서울–부산 직선거리의 여덟 배쯤 | 3 | 대략 사실 | 서울–부산 직선거리 약 325km(일반 지식) × 8 = 2,600km. **녹음 전 한 번 더 확인 권장** |
| 7 | 인천–런던 1,200km 넘게, 인천–LA 700km 넘게 차이 | 3 | 계산값 | 1,255km / 775km (make_visuals.py 출력) |
| 7-1 | 마드리드–뉴욕: 최단 경로가 북위 46°까지 올라가고, 위도 따라가는 길과 차이 약 170km | 3 | 계산값 | 대권 5,763km / 항정선 5,932km / 최고위도 46.3° (make_visuals.py 출력). 엄밀히는 같은 위도선이 아니라 메르카토르 직선과의 비교 — 두 도시 위도가 거의 같아 대본 표현 허용 범위 |
| 8 | 대권 = 두 점과 지구 중심을 지나는 평면이 만든 원. 적도와 모든 경선은 대권 | 4 | 사실 | 일반 교과 지식(구면기하) |
| 9 | 같은 위도를 따라가는 선(적도 제외)은 작은 원이라 최단거리가 아니다 | 4 | 사실 | 일반 교과 지식. 마드리드–뉴욕(둘 다 북위 40° 부근)도 대권은 북위 46°까지 올라감(계산값) |
| 10 | 인천–뉴욕 대권은 북위 78° 가까이 올라간다 | 4, 7 | 계산값 | 77.8°N. 실제 운항 경로는 이보다 남쪽으로 잡히는 날도 많음 → 대본은 '대권은'으로 한정 |
| 11 | 메르카토르 도법은 1569년 메르카토르가 발표 | 5 | 사실 | [Oxford History of Science Museum: Mercator's world map of 1569](https://www.cabinet.ox.ac.uk/node/7682), [Esri: Mercator's 500th birthday](https://www.esri.com/arcgis-blog/products/product/mapping/mercators-500th-birthday) |
| 12 | 원래 목적은 항해. 지도 위 직선 = 나침반 방향이 일정한 항정선 | 5 | 사실 | [Université de Lausanne: Wind roses and rhumb lines](https://www2.unil.ch/mercator/en/wind-roses-and-rhumb-lines/index.html), [Penn State: Map projections](https://courseware.e-education.psu.edu/projection/chapter10.html) |
| 13 | 북위 60°에서 면적 4배, 70°에서 8배 넘게 확대 | 5 | 계산값 | 메르카토르 면적 확대율 = sec²(위도): 60°→4.0, 70°→8.5 |
| 14 | 실제로 아프리카는 그린란드의 약 14배 | 5 | 사실 | 아프리카 약 3,037만 km², 그린란드 약 217만 km²(일반 지리 지식) → 약 14배 |
| 15 | 심사도법에서는 모든 대권이 직선 | 6 | 사실 | 일반 교과 지식(지도 투영). [Penn State](https://courseware.e-education.psu.edu/projection/chapter10.html) |
| 16 | 항해사들이 심사도법으로 최단 경로를 긋고 메르카토르 지도로 옮겨 구간별 방향을 정했다 | 6 | 사실 | 일반 항해술 지식. "~하기도 했습니다"로 표현해 일반화 피함 |
| 17 | 고도 10km 근처에 제트기류(강한 서풍)가 있고 항공사는 바람을 보고 매일 경로를 짠다 | 7 | 사실 | [OAG](https://www.oag.com/blog/great-circle-routes-flight-paths), [The Points Guy: flying polar route](https://thepointsguy.com/news/flying-polar-route) |
| 18 | 엔진 고장 시 일정 시간 안에 내릴 공항이 있어야 하는 규정(ETOPS 등)이 경로에 영향 | 7 | 사실 | [AeroCorner](https://aerocorner.com/blog/great-circle-pacific-routes/) — 대본에선 규정 이름을 말하지 않고 내용만 설명 |
| 19 | 같은 노선도 날마다 선이 조금씩 다르다 | 7 | 사실 | [OAG](https://www.oag.com/blog/great-circle-routes-flight-paths) |

| 20 | 지도는 각도와 넓이를 동시에 지킬 수 없다(무언가를 포기한다) | 8 | 사실 | 일반 교과 지식(가우스의 정리: 구면을 왜곡 없이 평면에 펼 수 없음) |

## 화면 관련 고지
- `m02_globe.png`의 옅은 경로 후보 선들은 **설명용 도식**이며 실제 항적 데이터가 아님. 화면에도 "설명용 도식"이라고 적혀 있음.
- 모든 지도는 해안선 없이 경위선만 그림(외부 지도 데이터·타일 미사용).

## 검색 기록
1. `great circle route Seoul New York flight path over Arctic Mercator projection` (standard)
2. `Mercator 1569 rhumb line loxodrome gnomonic projection great circles straight lines` (standard)
