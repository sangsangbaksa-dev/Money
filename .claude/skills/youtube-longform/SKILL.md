---
name: youtube-longform
description: 한국어 "왜 그런가" 롱폼 해설 영상 1편을 주제 선정부터 업로드 직전 패키지까지 만든다. youtube/ 작업 때 사용.
---
# 롱폼 해설 영상 1편 만들기

기준 문서: `youtube/channel-plan.md`(포맷 규칙표), `youtube/policy-check.md`, `youtube/topics.md`.

1. **주제**: topics.md에서 다음 주제를 고르고 검색 수요를 확인한다. 금지: 주식·금융·코인·건강·정치·법률, AI 가상 전문가.
2. **포맷 정하기**: 직전 2편과 구조·시각화·오프닝 조합이 겹치지 않게 channel-plan 규칙표에서 고른다 (inauthentic content 회피).
3. **대본** `videos/NN-slug/script.md`: 내레이션 1,800~2,600자, 장면 번호·화면 지시 포함. 통설이 틀리면 바로잡는다.
4. **사실 확인** `factcheck.md`: 주장마다 출처 또는 `미확인`. 미확인이 남으면 대본에서 단정하지 않는다.
5. **시각자료**: `make_visuals.py`로 PNG 1920x1080 4~6장 직접 생성. 외부 이미지·음악·영상·지도 타일 금지.
6. **편집안** `edit-plan.md`: 장면별 시간·화면·효과, 음성 톤·속도.
7. **메타** `meta.md`: 제목 A/B, 썸네일 A/B(png 1280x720), 설명, 태그, 챕터, 합성 콘텐츠 표시 여부.
8. **미리보기**: ffmpeg로 무음 `preview.mp4`(1080p 30fps).
9. **멈춤**: 음성 녹음·업로드·공개는 Waldo 승인 후. 첫 5편은 한 편씩 승인받는다.
10. 업로드 후: 성과(CTR, 평균 시청 지속, 유입 검색어)를 `youtube/analytics.md`에 적고 다음 주제 선정에 반영.
