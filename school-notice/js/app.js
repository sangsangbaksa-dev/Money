// 앱 화면: 사진 1장 → /api/notice → 번역 + 할 일 목록. 사진은 브라우저에도 저장하지 않아요.
import { T, LANG_NAMES } from './i18n.js';
import { renderResult, esc } from './render.js';

const $ = s => document.querySelector(s);
const form = $('#form'), file = $('#file'), langSel = $('#lang'), out = $('#out'), btn = $('#go'), msg = $('#msg'), preview = $('#preview');

const guess = (navigator.language || '').slice(0, 2);
langSel.innerHTML = Object.entries(LANG_NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
langSel.value = LANG_NAMES[guess] ? guess : 'vi';

function labels() {
  const t = T[langSel.value];
  document.documentElement.lang = langSel.value;
  for (const el of document.querySelectorAll('[data-t]')) {
    const k = el.dataset.t;
    el.innerHTML = `${esc(t[k])}<small>${esc(T.ko[k])}</small>`;
  }
}
langSel.addEventListener('change', labels);
labels();

// 긴 변 1600px JPEG로 줄여서 보내요 (서버 한도 1.5MB 안쪽, 글자는 읽힐 만큼)
async function shrink(f) {
  const bmp = await createImageBitmap(f);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  for (const q of [0.85, 0.7, 0.55]) {
    const url = c.toDataURL('image/jpeg', q);
    const b64 = url.slice(url.indexOf(',') + 1);
    if (b64.length <= 1_900_000) return { mime: 'image/jpeg', image: b64, url };
  }
  throw new Error('사진이 너무 커요');
}

file.addEventListener('change', () => {
  const f = file.files[0];
  preview.hidden = !f;
  if (f) { preview.src = URL.createObjectURL(f); }
  out.innerHTML = ''; msg.textContent = '';
});

form.addEventListener('submit', async e => {
  e.preventDefault();
  const t = T[langSel.value];
  const f = file.files[0];
  if (!f) { msg.textContent = t.noFile; return; }
  btn.disabled = true; msg.textContent = t.busy; out.innerHTML = '';
  try {
    const img = await shrink(f);
    const r = await fetch('api/notice', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang: langSel.value, mime: img.mime, image: img.image }) });
    const data = await r.json().catch(() => ({ error: '서버 답을 읽지 못했어요' }));
    if (!r.ok || data.error) { msg.textContent = data.error || '잠시 뒤에 다시 해 주세요'; return; }
    msg.textContent = '';
    out.innerHTML = renderResult(data);
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    msg.textContent = err?.message || '잠시 뒤에 다시 해 주세요';
  } finally { btn.disabled = false; }
});
