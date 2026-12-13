# 소음 녹음 출처

모든 파일은 CC0 1.0(퍼블릭 도메인)이라 상업적으로 써도 되고 표기 의무도 없다. 그래도 출처를 남긴다.
웹용으로 모노 mp3 변환, 앞뒤 무음 자르기, 음량 맞추기만 했다. 방 소음은 고음 쉿 소리를 줄이려고 4.5kHz 저역 통과를 걸었다.

2026-12 다시 손봄(이슈 #8): 같은 종류끼리 음량이 고르게 ffmpeg loudnorm 2-pass(선형)로 종류별 평균에 맞췄다.
계속 깔리는 소리(방 소음·시계·필기)는 통합 음량(LUFS), 한 번 나는 소리는 최대 순간 음량(400ms) 기준.
0.4초보다 짧거나 피크가 넘치는 파일은 같은 게인을 volume으로 주고 피크만 리미터로 -1.5dBFS 아래로 눌렀다.
인코딩: 모노 mp3 VBR(LAME -V6, 약 45~105kbps), 방 소음만 22.05kHz 40kbps(4.5kHz 저역 통과가 걸려 있어 충분).

| 파일 | 원본 | 만든 사람 / 모음 | 라이선스 |
|---|---|---|---|
| room1 | Freesound #329533 "room tone in an apartment living room" | leonelmail | CC0 |
| room2 | Freesound #426767 "apartment room tone" | cMilan | CC0 |
| pencil1~4, click1~2 | "bb - Books, Paper, Writing" 팩: Mech Pencil Writing 1·2, Lines 1, Scribbles, Click 1·2 | Ben Burnes | CC0 |
| pencil5 | 같은 팩: Pen Writing 2 | Ben Burnes | CC0 |
| page1~3 | 같은 팩: Page Turn 1·2·3 | Ben Burnes | CC0 |
| knock1~2 | 같은 팩: Hardcover Tap 1, Softcover Taps 1 | Ben Burnes | CC0 |
| chair1 | "Micro Pack - Chairmat": Chair Roll 1 | Ben Burnes | CC0 |
| step5~8 | "100 CC0 SFX #2": footstep_wood_01~04 | rubberduck (OpenGameArt) | CC0 |
| page4, cough1~3, sniff1, step1~4, clock1 | "Sound Effects Pack": pageturn1, cough1~3, sniff, hard-footstep1~4, loopable-ticking-clock | Owlish (OpenGameArt) | CC0 |

가져온 곳
- Ben Burnes, rubberduck, Freesound 파일: https://github.com/Robj1925/free-sfx-library (파일별 라이선스 확인 기록이 `LICENSE-NOTES.md`에 있음)
- Owlish 파일: https://github.com/EternityForest/Free-SFX (저장소 전체 CC0), 원 배포처 https://opengameart.org/content/sound-effects-pack

## 안내방송·듣기평가 음원 (2026-12-13)
- 실제 수능 방송·듣기평가 녹음은 재배포 허락(공공누리 등)이 명시된 공개본을 확인하지 못해 앱에 넣지 않았어요.
- 대신 "시험장 소리" 화면의 "내 안내방송 음원"에서 학생이 가진 파일을 올리면 그 기기(IndexedDB)에만 저장해 재생해요. 서버로 보내지 않아요.
