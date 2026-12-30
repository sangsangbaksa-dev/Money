import { openClipSheet } from '../js/lib/clip-sheet.js';

// 동봉한 원본 전용 위치표입니다. 인쇄 전에 원문 파일과 모든 선택 범위를 편집기에서 재검증합니다.
export const positions = {
  format: 'suneung-clip-map', version: 1,
  pdf: 'bdea119c91373e9ec4809fd48b9807a62770d153038a1c027c558986728d35c3',
  rows: [
    { number: 1, page: 1, rect: { left: 0.060359, top: 0.069009, right: 0.939641, bottom: 0.24341 } },
    { number: 2, page: 1, rect: { left: 0.060359, top: 0.245583, right: 0.939641, bottom: 0.452316 } },
    { number: 3, page: 1, rect: { left: 0.060359, top: 0.454475, right: 0.939641, bottom: 0.612808 } },
    { number: 4, page: 1, rect: { left: 0.060359, top: 0.61498, right: 0.939641, bottom: 0.769358 } },
    { number: 5, page: 1, rect: { left: 0.060359, top: 0.77153, right: 0.939641, bottom: 0.945932 } },
    { number: 6, page: 2, rect: { left: 0.060359, top: 0.074968, right: 0.939641, bottom: 0.260231 } },
    { number: 7, page: 2, rect: { left: 0.060359, top: 0.268363, right: 0.939641, bottom: 0.436067 } },
    { number: 8, page: 2, rect: { left: 0.060359, top: 0.444185, right: 0.939641, bottom: 0.629447 } },
    { number: 9, page: 2, rect: { left: 0.060359, top: 0.637579, right: 0.939641, bottom: 0.802164 } },
    { number: 10, page: 2, rect: { left: 0.060359, top: 0.810282, right: 0.939641, bottom: 0.939972 } },
    { number: 11, page: 3, rect: { left: 0.060359, top: 0.074927, right: 0.939641, bottom: 0.225295 } },
    { number: 12, page: 3, rect: { left: 0.060359, top: 0.233385, right: 0.939641, bottom: 0.401312 } },
    { number: 13, page: 3, rect: { left: 0.060359, top: 0.409402, right: 0.939641, bottom: 0.539092 } },
    { number: 14, page: 3, rect: { left: 0.060359, top: 0.547182, right: 0.939641, bottom: 0.767339 } },
    { number: 15, page: 3, rect: { left: 0.060359, top: 0.775415, right: 0.939641, bottom: 0.94 } },
    { number: 16, page: 4, rect: { left: 0.060359, top: 0.071849, right: 0.939641, bottom: 0.252865 } },
    { number: 17, page: 4, rect: { left: 0.060359, top: 0.257864, right: 0.939641, bottom: 0.438879 } },
    { number: 18, page: 4, rect: { left: 0.060359, top: 0.443878, right: 0.939641, bottom: 0.658786 } },
    { number: 19, page: 4, rect: { left: 0.060359, top: 0.663798, right: 0.939641, bottom: 0.824387 } },
    { number: 20, page: 4, rect: { left: 0.060359, top: 0.829386, right: 0.939641, bottom: 0.943105 } },
    { number: 21, page: 5, rect: { left: 0.060359, top: 0.068521, right: 0.939641, bottom: 0.249537 } },
    { number: 22, page: 5, rect: { left: 0.060359, top: 0.251222, right: 0.939641, bottom: 0.398346 } },
    { number: 23, page: 5, rect: { left: 0.060359, top: 0.400017, right: 0.939641, bottom: 0.581032 } },
    { number: 24, page: 5, rect: { left: 0.060359, top: 0.582717, right: 0.939641, bottom: 0.797625 } },
    { number: 25, page: 5, rect: { left: 0.060359, top: 0.799295, right: 0.939641, bottom: 0.946419 } }
  ],
  checksum: '5d8fbf42c650e312104120a1e31525116ef6d82a4a39e6984520f28c95042c6a'
};

export async function openSocialPaper(numbers, current, signal) {
  if (!current() || signal.aborted) return;
  const target = new Set(numbers);
  const questions = positions.rows.filter(row => target.has(row.number)).map(({ number, page }) => ({ number, page }));
  if (!questions.length || questions.length !== target.size || questions.length !== numbers.length) throw Error();
  const response = await fetch('handouts/social-reading.pdf', { credentials:'omit', signal, redirect:'error' });
  if (!response.ok) throw Error();
  const buf = await response.arrayBuffer();
  if (current() && !signal.aborted) return openClipSheet({
    questions, current, paper: { kind:'pdf', buf },
    example:new Blob([JSON.stringify(positions)], { type:'application/json' })
  });
}
