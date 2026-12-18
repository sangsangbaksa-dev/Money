// 랜딩페이지 사용 예시(samples/example-vi.json)를 가짜 AI 응답 1번에서 다시 만들어요.
// 실행: node school-notice/scripts/make-example.mjs
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { cleanNotice } from '../api/notice.js';
import { ROOT, mockText } from './mock.mjs';

export function example() {
  const { out } = cleanNotice(JSON.parse(mockText('notice-1.vi.json')), 'vi');
  return { _note: '가상 자료: 가상 통신문 1번을 가짜 AI 응답으로 정리한 예시입니다(실제 AI 결과 아님).', ...out };
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  writeFileSync(path.join(ROOT, 'samples/example-vi.json'), JSON.stringify(example(), null, 2) + '\n');
  console.log('wrote samples/example-vi.json');
}
