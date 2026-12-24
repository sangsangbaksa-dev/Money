# 안내방송 음성 출처

이 폴더의 mp3는 모두 **AI 합성 음성**이다. 실제 수능 방송 녹음은 쓰지 않았다.
문구는 `js/broadcast.js`의 대본을 그대로 읽은 것이고, 공식 방송 원고가 아니라 수험생 유의사항을 바탕으로 만든 추정 문구다.

| 항목 | 내용 |
|---|---|
| 모델 | Supertonic 3 (Supertone Inc.), sherpa-onnx용 int8 변환본 `sherpa-onnx-supertonic-3-tts-int8-2026-05-11` |
| 받은 곳 | https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2 |
| 모델 라이선스 | BigScience OpenRAIL-M: https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE (무료, 상업적 사용 가능, 사용 제한 조항 있음. 만든 음성에 대해 라이선스 제공자는 권리를 주장하지 않음, 6조) |
| 코드 라이선스 | Supertonic 예제 코드 MIT: https://github.com/supertone-inc/supertonic |
| 실행 도구 | sherpa-onnx 2.0.4 (Apache-2.0): https://github.com/k2-fsa/sherpa-onnx |
| 후처리 | ffmpeg: 100Hz 고역 통과·9kHz 저역 통과, 짧은 울림(aecho, 교내 스피커 느낌), loudnorm -16 LUFS / -1.5 dBTP, 24kHz 모노 48kbps mp3 |

만든 방법
- 화자 sid 4 (여성 목소리), 언어 `ko`, 속도 0.88, num_steps 10.
- 문장마다 따로 합성하고 문장 사이에 0.55초 쉼을 넣었다 (방송처럼 천천히).
- 숫자는 또박또박 읽도록 합성할 때만 한글로 바꿨다 (예: 4교시 → 사 교시, 제1선택 → 제일 선택, 10분 → 십 분).
- 파일 이름은 `js/broadcast.js`의 `CLIPS`(문구 → 파일 이름)와 같다. 대본 문구를 고치면 그 파일을 다시 만들어야 하고,
  다시 만들기 전까지는 그 줄만 브라우저 음성 읽기로 나온다 (문구가 목록에 없으면 파일을 찾지 않음).
- 검수: SenseVoice(sherpa-onnx) 한국어 음성 인식으로 다시 받아 적어 대본과 맞는지 확인했다.

OpenRAIL-M 사용 제한(부록 A) 중 이 앱에 걸리는 것
- 기계가 만든 콘텐츠를 그렇다고 밝히지 않고 공개하지 말 것 → 화면이나 설정에 "안내방송 음성은 AI 합성 음성"이라고 알려야 한다.
- 실제 인물 사칭 금지 → 실제 방송 아나운서나 평가원 방송이라고 소개하지 않는다.
