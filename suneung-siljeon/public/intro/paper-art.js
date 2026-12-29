// 인쇄물은 한 번 그리고 움직이는 잉크와 펜만 갱신합니다. 실제 문제와 성적은 사용하지 않습니다.
const ink = '#203664', blue = '#2651de';
const label = (x, y, size, text, opts = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" ${opts}>${text}</text>`;
const rule = (y, stroke = '#b5c4df', weight = 1) =>
  `<path d="M26 ${y}H326" stroke="${stroke}" stroke-width="${weight}"/>`;
const paint = (id, colors, across = false) =>
  `<linearGradient id="ss-${id}" x2="${across ? 1 : .7}" y2="${across ? 0 : 1}">${colors.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join('')}</linearGradient>`;

function layers() {
  return `<defs>
    ${paint('pages', [[0,'#fff'],[.64,'#fafbff'],[1,'#eef2fc']])}
    ${paint('folder', [[0,'#4c74fa'],[.5,'#2c56e1'],[1,'#1739a7']])}
    ${paint('pencil', [[0,'#0a267a'],[.08,'#1e42bf'],[.23,'#305cf4'],[.32,'#5b83ff'],[.46,'#335fff'],[.87,'#153fce'],[1,'#0c2a9b']], true)}
    ${paint('metal', [[0,'#6d809c'],[.28,'#f4faff'],[.52,'#c3cce0'],[.75,'#7e91b3'],[1,'#65708a']],true)}
    ${paint('note', [[0,'#fff6bb'],[.4,'#fff2ae'],[1,'#ffe38b']])}
    <filter id="ss-pool" x="-60%" y="-60%" width="220%" height="240%"><feGaussianBlur stdDeviation="16"/></filter>
    <filter id="ss-soft" x="-60%" y="-100%" width="220%" height="300%"><feGaussianBlur stdDeviation="4"/></filter>
    <pattern id="ss-groove" width="20" height="4.5" patternUnits="userSpaceOnUse"><path d="M0 0h20" stroke="white" stroke-opacity=".32" stroke-width="1.4"/></pattern>
  </defs>`;
}

function pen() {
  return `<g id="sheet-pen">
    <g id="pen-shadow" opacity=".23"><path fill="#132958" filter="url(#ss-soft)" d="M-10-12V-251h20V-12L0 2Z"/></g>
    <g id="pen-tool">
      <path fill="#111931" d="M-1 0l-2-11h6L1 0Z"/>
      <path d="M-2-6h4l9-24h-22Z" fill="url(#ss-metal)"/>
      <path d="M-11-30h22v-213q0-4-4-4H-7q-4 0-4 4Z" fill="url(#ss-pencil)"/>
      <rect x="-9" y="-104" width="18" height="68" fill="url(#ss-groove)" rx="2"/>
      <path d="M-11-31h22v-5h-22Zm0-72h22v-2h-22ZM-10-245v-2h20v2Z" fill="url(#ss-metal)"/>
      <path d="M-4-251v-5q0-2 2-2h5q3 0 3 3v4Z" fill="#2945a6"/>
      <rect x="-7" y="-254" rx="3" width="14" height="9" fill="url(#ss-metal)"/>
      <path d="M-3-231q0-4 4-4h4v60q0 7-3 7h-5Z" fill="#0b2381" opacity=".48"/>
      <rect x="-4.5" y="-237" width="7" height="66" rx="3.5" fill="url(#ss-metal)"/>
      <g transform="translate(3 -154) rotate(90)" fill="white" opacity=".85">
        ${label(0,0,8,'수능실전','font-weight="750" letter-spacing="1"')}
      </g>
    </g>
  </g>`;
}

export const answers = [3, 1, 5, 2, 4, 2];
export const cx = col => 42 + col * 50;
export const cy = row => 145 + row * 40;

function rowBubbles(row, col) {
  const x = cx(col), y = cy(row);
  return `<ellipse cx="${x}" cy="${y}" rx="12.2" ry="14" fill="none" stroke="#809bc9" stroke-width="1.15"/>
    ${label(x, y+5.2, 15.3, col, 'fill="#5878ad" font-weight="550"')}
    ${answers[row] === col ? `<path class="answer-stroke" pathLength="1" stroke="#1b2645" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 1" d="M${x-3} ${y-6}l-1 12 7-13 -1 14" fill="none"/>` : ''}`;
}

function gridRow(n, row) {
  const y = cy(row);
  return `<g text-anchor="middle">
    ${row%2 === 0 ? `<rect x="26" y="${y-20}" width="300" height="40" fill="#edf2fd"/>` : ''}
    ${label(46, y+6.4, 18, n, 'font-weight="750"')}
    ${[1,2,3,4,5].map(col=>rowBubbles(row,col)).join('')}
    <rect x="340" y="${y-1}" width="9" height="4" fill="#273860"/>
  </g>`;
}

function report() {
  const ring = (x,y) => `M${x+8} ${y-14}c-19-8-34 13-24 24 13 15 37 2 31-15-3-8-10-13-16-13`;
  return `<g fill="none" stroke="#ea5446" stroke-width="3.8" stroke-linecap="round">
    ${answers.map((_,i)=>`<path pathLength="1" stroke-dasharray="1 1" class="grade-stroke" d="${i<5?ring(45 + [0,-1,2,-1,1][i],cy(i)):'M28 362Q47 345 62 328'}"/>`).join('')}
    <path id="correction" d="${ring(cx(4),cy(5))}" pathLength="1" stroke-dasharray="1 1"/>
  </g>
  <g id="paper-note">
    <path d="M8 13H209V134Q135 119 8 127Z" fill="#253569" opacity=".18" filter="url(#ss-soft)"/>
    <path d="M0 0H211V128Q130 116 0 124Z" fill="url(#ss-note)"/>
    <path d="M0 0H211V24H0Z" fill="#ffe072" opacity=".24"/>
    ${label(18, 38, 18, '오답노트','font-weight="720"')}
    <path d="M18 52H192" stroke="#ddc374"/>
    ${label(18,92,24,'6번','font-weight="740"')}
    ${label(79,94,30,'②','fill="#a34b37"')}
    <path d="M116 84h22m-7-7 7 7-7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    ${label(153,94,30,'④','font-weight="740"')}
  </g>`;
}

export function sheetArt() {
  return `<svg viewBox="0 0 620 538" aria-hidden="true" focusable="false" fill="${ink}" color="${ink}" xmlns="http://www.w3.org/2000/svg">
    ${layers()}
    <g transform="translate(106 46)">
      <g transform="rotate(5 176 218)">
        <rect x="34" y="34" width="367" height="425" rx="10" fill="#142967" opacity=".22" filter="url(#ss-pool)"/>
        <rect x="30" y="14" width="368" height="434" rx="7" fill="#153693"/>
        <rect x="30" y="10" width="368" height="434" rx="7" fill="url(#ss-folder)"/>
        <path d="M371 11v432" stroke="#122e8b" opacity=".37"/>
        <path d="M374 11v432" stroke="#fff" opacity=".23"/>
        <path d="M379 30h12m-12 5h12m-12 5h12" stroke="#fff" opacity=".8" stroke-width="1.5"/>
      </g>
      <g transform="rotate(1 175 220)">
        <rect x="11" y="20" width="355" height="429" rx="2" fill="#b4c3e1"/>
        <rect x="11" y="17" width="355" height="428" rx="2" fill="url(#ss-pages)"/>
        <path d="M310 416h41m-32-6h32m-45-6h45" stroke="#adb8d6" stroke-width="1.4"/>
      </g>
      <g id="exercise-paper">
        <rect x="2" y="16" width="352" height="430" rx="6" fill="#11295d" opacity=".25" filter="url(#ss-pool)"/>
        <rect x="2" y="6" width="352" height="434" fill="#213269" opacity=".14" filter="url(#ss-soft)"/>
        <rect width="352" height="434" rx="3" fill="url(#ss-pages)" stroke="#d1daea"/>
        <path d="M26 27h5v12h-5Zm9 0h10v12H35Zm14 0h3v12h-3Z" fill="${blue}"/>
        ${label(60,39,15,'제1교시','fill="#476696" font-weight="640"')}
        ${label(326,39,15,'08:40 – 10:00','text-anchor="end" fill="#476696" font-weight="550"')}
        ${rule(54,'#25458a',2)}
        ${label(25,99,35,'국어 영역','font-weight="800" letter-spacing="-1.8"')}
        ${label(326,98,18,'연습 답안지','text-anchor="end" font-weight="620" fill="#426197"')}
        ${[1,2,3,4,5,6].map(gridRow).join('')}
        ${rule(125,'#5577b6',1.6)}${rule(365,'#5577b6',1.6)}
        <path d="M67 125V365" stroke="#a5b9de"/>
        ${label(26,405,14,'수능실전','font-weight="760" fill="#4b6593"')}
        <g fill="#2c4165">${[1,3,2,5,1,3,1,2,4,1,2,4,2,2,4,1,3,1,4,1,2].map((w,i)=>`<rect x="${220+i*5}" y="392" width="${w}" height="14"/>`).join('')}</g>
        ${report()}${pen()}
      </g>
    </g></svg>`;
}
