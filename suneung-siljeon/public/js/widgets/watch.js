// 실사 시계의 문자판 중심(478, 749)을 시험 시계의 회전축(50, 50)에 맞춥니다.
// 소개와 시험 화면에서 같은 부품을 쓰되 바늘의 회전은 각 화면 시각으로 정합니다.
export function watchParts(prefix = '') {
  const ticks = Array.from({ length: 60 }, (_, i) =>
    `<path d="M50 10v${i % 5 ? 2.4 : 5.1}" stroke-width="${i % 5 ? .48 : 1.35}" transform="rotate(${i * 6} 50 50)"/>`).join('');
  const numbers = Array.from({ length: 12 }, (_, i) => {
    const a = i * Math.PI / 6;
    return `<text x="${(50 + 30.7 * Math.sin(a)).toFixed(2)}" y="${(53 - 30.7 * Math.cos(a)).toFixed(2)}">${i || 12}</text>`;
  }).join('');
  return `<g aria-hidden="true">
    <circle cx="50" cy="50" r="44" fill="#fffdf7"/>
    <g transform="translate(50 50) scale(.105) translate(-478 -749)">
      <clipPath id="${prefix}case">
        <ellipse cx="478" cy="749" rx="455" ry="459"/>
        <path d="M259 0H710L723 234 760 256Q811 420 850 490H104L212 255 249 234ZM110 1002H852Q789 1110 755 1265L717 1290 716 1536H246L249 1290 206 1266Z"/>
        <rect x="905" y="682" width="91" height="131" rx="25"/>
      </clipPath>
      <image href="img/exam-watch.webp" width="1024" height="1536" clip-path="url(#${prefix}case)"/>
    </g>
    <g stroke="#161a21">${ticks}</g>
    <g font-family="Arial, sans-serif" font-size="8.5" font-weight="700" text-anchor="middle" fill="#181c25">${numbers}</g>
    <g fill="#121821" stroke="#121821" stroke-linejoin="round">
      <path id="${prefix}hh" d="M48.9 53.5L49.2 30 50 26.5 50.8 30 51.1 53.5Z"><title>시침</title></path>
      <path id="${prefix}mh" d="M49.45 55L49.65 16 50 12.5 50.35 16 50.55 55Z"/>
      <path id="${prefix}sh" d="M50 59V11.6" stroke="#be301c" stroke-width=".48"/>
    </g>
    <circle cx="50" cy="50" r="1.8" fill="#d43824" class="pin"/>
    <path d="M49.25 50a.75 .75 0 1 1 1.5 0a.75 .75 0 1 1-1.5 0" fill="#eee2c8"/>
  </g>`;
}
