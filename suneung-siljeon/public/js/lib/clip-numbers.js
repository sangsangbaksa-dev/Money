import { ClipError } from './clip-document.js';

// 붙여넣은 순서를 그대로 쓴다. 잘못된 부분을 버리고 일부만 처리하지 않는다.
export function parseClipNumbers(text) {
  if (typeof text === 'string' && text.length > 180) throw new ClipError('문항 번호를 180자 안으로 입력해 주세요.');
  if (typeof text !== 'string' || !text.trim()) throw new ClipError('찾을 문항 번호를 입력해 주세요.');
  const numbers = new Set();
  const limit = () => new ClipError('한 번에 25문제까지 찾을 수 있습니다.');
  const input = text.trim().replace(/(\d)[ \t]+([-~])[ \t]+(?=\d)/g, '$1$2');
  for (const part of input.split(/\s*,\s*|\s+/)) {
    const match = /^(\d{1,4})(?:[-~](\d{1,4}))?$/.exec(part);
    if (!match) throw new ClipError('번호는 2, 5, 8-10처럼 입력해 주세요.');
    const from = Number(match[1]), to = Number(match[2] ?? match[1]);
    if (!from || !to) throw new ClipError('문항 번호는 1번부터 9999번까지 입력할 수 있습니다.');
    if (match[2] && from >= to) throw new ClipError('범위는 5-7처럼 작은 번호부터 입력해 주세요.');
    if (to - from + 1 > 25) throw limit();
    for (let n = from; n <= to; n++) {
      if (numbers.has(n)) throw new ClipError(n + '번이 중복됩니다. 한 번만 입력해 주세요.');
      numbers.add(n);
      if (numbers.size > 25) throw limit();
    }
  }
  return [...numbers];
}
