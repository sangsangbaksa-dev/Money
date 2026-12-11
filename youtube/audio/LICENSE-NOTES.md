# 내레이션 음성 라이선스

- 음성 모델: Kokoro-82M v1.0, 음성 `af_heart` (미국 영어 여성)
  - 가중치 라이선스: Apache 2.0, 상업적 이용 허용 → https://huggingface.co/hexgrad/Kokoro-82M
- 실행 도구: kokoro-onnx (MIT) → https://github.com/thewh1teagle/kokoro-onnx (모델 파일은 이 저장소 릴리스 `model-files-v1.0`)
- 발음 변환: espeak-ng (GPL-3, 도구로만 사용. 생성된 음성 파일에는 적용되지 않음)
- 비용·계정·약관 동의 없음. 로컬에서 생성.
- YouTube 업로드 시: 실제 사람처럼 보이는 합성 영상이 아니라 AI 음성 내레이션만 쓰므로 "변경·합성 콘텐츠" 표시는 보통 필요 없음(정책 확인 권장).

## 생성 방식
srt 자막을 문장 단위로 묶어 문장마다 합성하고, 첫 자막 시작 시각에 배치. 구간보다 길면 최대 1.2배까지 속도를 올림. 128kbps mp3, 24kHz.
