# 수능 방송과 시험장 소리

## 두 가지 방송

처음 사용하는 기기에는 교시별 **연습 방송**이 나옵니다. 앱의 표시는 `연습 방송 · 합성 음성`입니다. 국어, 수학, 영어, 한국사, 통합사회, 통합과학과 5교시 안내를 구분합니다. 2027학년도 체제의 탐구는 선택 과목용 안내를 씁니다.

실제 성우 녹음은 **시험 보기 → 시험장 소리 → 실제 수능 방송 불러오기 → 파일 선택**에서 등록합니다. [경남대입정보센터의 2021학년도 수능 방송 자료](https://jinhak.gne.go.kr/board.do?act=read&bbsid=notice&bbsidx=414&page=1) 중 1~4교시와 추가 5교시 ZIP을 압축을 풀지 않고 선택합니다. 새로 추가한 입실 안내가 없다면 같은 파일을 다시 선택합니다.

- ZIP 크기와 SHA-256을 대조한 뒤 기기에서 압축을 풉니다. 재생에 필요한 MP3 앞부분만 해당 브라우저의 IndexedDB에 저장합니다. 앱의 계정 동기화나 서버 업로드를 거치지 않습니다.
- 원래 성우의 목소리와 타종은 한 파일에 들어 있습니다. 재생 속도와 음높이를 유지합니다. 옛 시험 시간표와 선택과목 지시가 섞이지 않도록 구간을 지정했습니다.
- 4교시 실제 녹음은 탐구 영역의 첫 번째·두 번째 시험으로 안내합니다. 연습 방송은 통합사회·통합과학 과목명을 읽습니다. 등록한 교시의 녹음에 없는 안내는 화면으로 제공합니다.
- `교육청 녹음 사용`을 끄면 저장한 녹음은 유지하면서 연습 방송으로 돌아갑니다. 삭제는 기기에 저장한 방송 사본에만 적용됩니다.
- 2028학년도 시간표 및 문항 수는 [교육부 발표](https://www.korea.kr/news/policyNewsView.do?newsId=148938778)에 맞췄습니다. 입실·예비·준비 안내는 본령 전 연습을 위한 구성입니다. 이 앱의 방송을 실제 2028학년도 시험일 대본으로 사용하지 마세요.

## 연습 음원과 믹싱

`public/sounds/practice/`에 배포하는 45개 MP3는 [Supertonic 3](https://huggingface.co/Supertone/supertonic-3/tree/3cadd1ee6394adea1bd021217a0e650ede09a323)의 기본 한국어 지원 음색 F1을 사용해 로컬에서 합성했습니다. 모델은 [BigScience Open RAIL-M](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE)로 공개되어 있습니다. 성우 녹음은 모델 학습이나 음색 복제에 사용하지 않았습니다. 원본 ZIP, 성우 음원, 모델 가중치를 배포 파일에 포함하지 않습니다.

- 생성 환경은 Python `supertonic 1.3.1`, 한국어, 12~14스텝입니다. 짧은 교시명과 긴 유의사항은 속도를 다르게 조절했습니다. 문장 앞뒤 여백, 음량과 가장 큰 자음을 정리한 후 24 kHz 모노, 64 kbps MP3로 인코딩했습니다.
- `lib/practice-voice.js`가 과목과 방송 시점을 음원 파일로 연결하고 타종을 합성합니다. `lib/exam-audio.js`에서 앞쪽 스피커의 음역, 벽 반사음과 짧은 잔향을 적용합니다.
- `lib/noise-effects.js`가 본령에 맞춰 22개 자리의 첫 장 넘김을 예약합니다. 방송 음량과 주변음은 각각 조절합니다. 시험 화면의 전체 음소거는 둘을 함께 멈춥니다.
- 영어는 본령과 첫 장 넘김을 생략하고 듣기 연습 구간 25분 동안 주변음을 멈춥니다. 듣기 문제 음원은 별도로 재생해야 합니다.
- 음원을 추가하거나 이름을 바꾸면 서비스 워커의 `BCAST`와 버전도 갱신합니다. 같은 경로의 파일을 교체할 때는 별도 음원 캐시 `SND`도 갱신합니다.

## 변경 후 확인

`markingday`에서 아래 검사를 실행합니다. 브라우저 검사는 Playwright와 Chromium을 사용합니다.

```sh
node scripts/check.mjs
node scripts/test-sound.mjs
node scripts/test-audio-fallback.mjs
node scripts/test-ambience.mjs
node scripts/test-exam-input.mjs
node scripts/test-exam-timing.mjs
node scripts/test-exam-recovery.mjs
node scripts/smoke.mjs
```

실제 녹음은 원본 ZIP이 있는 기기에서 별도로 확인합니다. 국어 입실부터 본령까지, 4교시 두 본령, 5교시 종료, 영어 안내 전환을 순서대로 듣습니다. 방송과 타종이 겹치거나 발음이 중간에 끊기지 않는지 확인합니다. 설치 완료 후 오프라인에서 다시 열어 음량과 녹음 사용 설정이 유지되는지도 확인합니다.
