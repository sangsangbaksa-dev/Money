// 운영자 자료가 섞이지 않도록, 파일을 선별해서 새 폴더를 만든다.
import { copyFile, mkdir, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const input = process.argv[2], target = process.argv[3];
if (!input || !target) throw Error('운영 키트 경로와 새 학원용 폴더를 차례로 지정하세요.');
const files = [
  ['학원체험.html','학원체험.html'], ['수학체험.html','수학체험.html'],
  ['docs/academy-trial.pdf','시범안내.pdf'], ['docs/academy-week.pdf','채점비교표.pdf'],
  ['public/handouts/english-review.pdf','영어원문.pdf'], ['docs/academy-review.pdf','개인복습지.pdf'],
  ['public/handouts/math-practice.pdf','수학문제지.pdf'], ['public/handouts/math-key.pdf','수학정답과해설.pdf'],
];
const dest = resolve(target);
for (const [src] of files) if (!(await stat(join(input,src))).isFile()) throw Error(src);
await mkdir(dest);
for (const [src,name] of files) await copyFile(join(input,src),join(dest,name),constants.COPYFILE_EXCL);
await copyFile(fileURLToPath(new URL('../docs/academy-showcase.html',import.meta.url)),join(dest,'시작.html'),constants.COPYFILE_EXCL);
console.log('학원 전달용 폴더 · 시작 화면, 단독 체험 2종, 인쇄용 자료 6종');
