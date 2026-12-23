// 이미지의 QR은 기기 안에서 생성합니다. 공개 주소 외에 계정·점수·답·추적 정보를 넣지 않습니다.
// QR Model 2, 버전 5-M. 바이트 모드 84바이트, 43바이트씩 두 블록에 오류 정정 24바이트씩.
const SIDE = 37;
const BASE = 'https://suneungsiljeon.vercel.app/';

function multiply(a, b) {
  let value = 0;
  for (; b; b >>= 1) {
    if (b & 1) value ^= a;
    a = (a << 1) ^ (a & 128 ? 0x11d : 0);
  }
  return value;
}

function parity(data) {
  let coefficients = [1], factor = 1;
  for (let i = 0; i < 24; i++) {
    const next = [...coefficients, 0];
    coefficients.forEach((n, j) => { next[j + 1] ^= multiply(n, factor); });
    coefficients = next;
    factor = multiply(factor, 2);
  }
  const work = [...data, ...Array(24).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const n = work[i];
    coefficients.forEach((k, j) => { work[i + j] ^= multiply(n, k); });
  }
  return work.slice(data.length);
}

function encode(url) {
  const data = new TextEncoder().encode(url);
  if (data.length > 84) throw new RangeError('공유 주소가 너무 깁니다.');
  // 모드 4비트 + 길이 8비트 + 본문 + 종료 4비트.
  const bytes = [0x40 | data.length >> 4, (data.length & 15) << 4];
  for (const ch of data) {
    bytes[bytes.length - 1] |= ch >> 4;
    bytes.push((ch & 15) << 4);
  }
  for (let i = 0; bytes.length < 86; i++) bytes.push(i % 2 ? 0x11 : 0xec);
  const a = bytes.slice(0, 43), b = bytes.slice(43);
  a.push(...parity(a));
  b.push(...parity(b));
  return a.flatMap((n, i) => [n, b[i]]);
}

function pattern() {
  const grid = Array.from({ length: SIDE }, () => Array(SIDE).fill(null));
  const square = (x, y, size, margin = 0) => {
    const edge = size + margin;
    for (let j = -edge; j <= edge; j++) for (let i = -edge; i <= edge; i++) {
      const r = Math.max(Math.abs(i), Math.abs(j));
      if (grid[y + j]?.[x + i] === null) grid[y + j][x + i] = r === size || r < size - 1;
    }
  };
  square(3, 3, 3, 1);
  square(33, 3, 3, 1);
  square(3, 33, 3, 1);
  square(30, 30, 2);
  for (let i = 8; i < 29; i++) grid[6][i] = grid[i][6] = i % 2 === 0;
  // 오류 정정 M · 마스크 0의 형식 정보 15비트 두 사본.
  const format = 0b101010000010010;
  for (let i = 0; i < 15; i++) {
    const dark = !!(format & 1 << i);
    if (i < 8) {
      grid[i < 6 ? i : i + 1][8] = dark;
      grid[8][36 - i] = dark;
    } else {
      grid[8][i === 8 ? 7 : 14 - i] = dark;
      grid[22 + i][8] = dark;
    }
  }
  grid[29][8] = true;
  return grid;
}

function matrix(url) {
  const grid = pattern(), bytes = encode(url);
  let bit = 0, up = true;
  for (let right = 36; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let i = 0; i < SIDE; i++) {
      const y = up ? 36 - i : i;
      for (let x = right; x >= right - 1; x--) {
        if (grid[y][x] !== null) continue;
        const dark = !!(bytes[bit >> 3] & 128 >> (bit % 8));
        grid[y][x] = dark !== ((x + y) % 2 === 0);
        bit++;
      }
    }
    up = !up;
  }
  return grid;
}

// 4칸 여백을 포함해 가로·세로가 각각 45 × scale 픽셀입니다.
export function drawCode(ctx, x, y, scale, route) {
  const grid = matrix(BASE + route);
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, 45 * scale, 45 * scale);
  ctx.fillStyle = '#101c38';
  grid.forEach((row, j) => row.forEach((dark, i) => {
    if (dark) ctx.fillRect(x + (4 + i) * scale, y + (4 + j) * scale, scale, scale);
  }));
}
