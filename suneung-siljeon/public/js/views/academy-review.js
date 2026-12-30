// 사진 채점 확인: 편 답안지 사진 위에 읽은 답을 표시하고, 의심스러운 줄은 크게 잘라 보여 주며 바로 고쳐요.
// 사진은 이 기기 메모리에만 있어요. 서버로 보내지 않아요.
import { esc } from '../core/util.js';
import { SHEET, homography, layout } from '../lib/omrsheet.js';
import { ansStr, fullAns, parseAns } from '../domain/academy.js';

const PX = 4; // 1mm당 픽셀. 답안지 한 장이 760×1068이라 사진 40장도 몇 MB예요

// 읽은 사진(ImageData)을 네 모서리에 맞춰 편 JPEG 주소로. 원본은 여기서 놓아 줘요
export async function snapshot(img, corners) {
  const w = SHEET.W * PX, h = SHEET.H * PX, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), out = g.createImageData(w, h), H = homography(layout(1, 4).marks, corners);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [u, v] = H(x / PX, y / PX), X = Math.round(u), Y = Math.round(v), i = (y * w + x) * 4, j = (Y * img.width + X) * 4;
    const inside = X >= 0 && Y >= 0 && X < img.width && Y < img.height;
    for (let k = 0; k < 3; k++) out.data[i + k] = inside ? img.data[j + k] : 255;
    out.data[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.82));
  c.width = c.height = 0; // 그림을 만든 뒤 캔버스 메모리를 바로 비워요
  return blob ? URL.createObjectURL(blob) : null;
}

const rect = (x, y, w, h, cls) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="1.4"/>`;

// host에 그려요. t: 읽은 답안지({ img, ans, seen }), o: 확인할 문항({ flags, blanks }), changed: 답을 고친 뒤 부를 함수.
// 돌려주는 함수는 밖(답 입력 칸)에서 t.ans가 바뀌었을 때 화면을 맞춰요
export function openSheet(host, t, x, o, changed) {
  const n = x.n, k = x.choices, L = layout(n, k), rowW = 12 + k * 6 - 1;
  const why = new Map([...o.blanks.map(q => [q, '빈칸']), ...o.flags.map(f => [f.q, f.why])]);
  const check = [...why.keys()].sort((a, b) => a - b);
  const pic = `<image href="${esc(t.img)}" width="${SHEET.W}" height="${SHEET.H}" preserveAspectRatio="none"/>`;
  const svg = (box, label, q) => `<svg viewBox="${box}" role="img" aria-label="${label}" data-q="${q}">${pic}<g></g></svg>`;
  // 답 개수가 문항 수와 다르면 어디서 밀렸는지 몰라요. 여기서 고치면 모자란 칸이 뒤에 채워져 그대로 저장되므로 막아요
  const count = () => parseAns(t.ans, 999, k).length;
  host.innerHTML = `<p class="acwarn acshift" role="alert" hidden></p>${check.length ? `<h4>확인할 문항 ${check.length}개</h4><div class="acchecks">${check.map(q => {
    const p = L.q[q - 1];
    return `<div class="accheck"><b>${q}번 ${why.get(q)}</b>${svg(`${p.lx} ${p.y - 4} ${rowW} 8`, `${q}번 줄 사진`, q)}
      <div class="acpick" role="group" aria-label="${q}번 답">${[...Array(k)].map((_, v) => `<button type="button" data-set="${q}" data-v="${v + 1}">${v + 1}</button>`).join('')}<button type="button" data-set="${q}" data-v="0">빈칸</button></div></div>`;
  }).join('')}</div>` : ''}
    <h4>답안지 사진</h4><div class="acshot">${svg(`0 0 ${SHEET.W} ${SHEET.H}`, '편 답안지 사진과 읽은 답', 0)}</div>
    <h4>전체 답</h4><div class="accells">${[...Array(n)].map((_, i) => `<label class="${why.has(i + 1) ? 'on' : ''}"><small>${i + 1}</small><input inputmode="numeric" autocomplete="off" maxlength="1" aria-label="${i + 1}번 답" data-cell="${i + 1}"></label>`).join('')}</div>`;
  const sync = () => {
    const a = fullAns(t.ans, n, k), c = count(), off = c !== n, note = host.querySelector('.acshift');
    note.hidden = !off; note.textContent = off ? `이 학생의 답이 ${c}개입니다(${n}문항). 위의 답 칸에서 ${c < n ? '빠진 문항 자리에 -나 답을 넣어' : '더 들어간 답을 지워'} ${n}개를 맞춘 뒤 여기서 고칠 수 있습니다.` : '';
    host.querySelectorAll('[data-set], [data-cell]').forEach(e => { e.disabled = off; });
    const ring = q => { const v = a[q - 1], p = L.q[q - 1]; return v ? rect(p.b[v - 1][0] - 2.6, p.y - 3.5, 5.2, 7, 'got') : ''; };
    host.querySelectorAll('svg').forEach(s => {
      const q = +s.dataset.q;
      s.lastElementChild.innerHTML = q ? ring(q) : L.q.map(p => ring(p.n) + (why.has(p.n) && !t.seen.has(p.n) ? rect(p.lx + 1, p.y - 3.8, rowW - 1, 7.6, 'ask') : '')).join('');
    });
    host.querySelectorAll('[data-set]').forEach(b => b.setAttribute('aria-pressed', String(a[+b.dataset.set - 1] === +b.dataset.v && (+b.dataset.v > 0 || t.seen.has(+b.dataset.set)))));
    host.querySelectorAll('[data-cell]').forEach(i => { if (i !== document.activeElement) i.value = a[+i.dataset.cell - 1] || ''; });
  };
  const set = (q, v) => { if (count() !== n) return sync(); const a = fullAns(t.ans, n, k); a[q - 1] = v; t.ans = ansStr(a); t.seen.add(q); changed(); sync(); };
  host.querySelectorAll('[data-set]').forEach(b => b.onclick = () => set(+b.dataset.set, +b.dataset.v));
  host.querySelectorAll('[data-cell]').forEach(i => {
    i.onfocus = () => i.select();
    // 칸에 새로 친 숫자만 받아요. 보기에 없는 글자는 빈칸이 돼요
    i.oninput = () => { const d = +i.value.slice(-1); const v = d >= 1 && d <= k ? d : 0; i.value = v || ''; set(+i.dataset.cell, v); };
  });
  sync();
  return sync;
}
