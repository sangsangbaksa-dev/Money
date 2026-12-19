// 앱 화면: 완제품 사진 1장 + 요구사항 → /api/judge → 감점될 수 있는 부분. 사진은 저장하지 않아요.
import { renderResult } from './render.js';

const $ = s => document.querySelector(s);
const form = $('#form'), file = $('#file'), out = $('#out'), btn = $('#go'), msg = $('#msg'), preview = $('#preview');
const item = $('#item'), count = $('#count'), shape = $('#shape');

// 마지막에 적은 품목 요구사항만 기억해요 (사진은 기억하지 않아요)
const KEY = 'bake-coach:last';
try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); item.value = s.item || ''; count.value = s.count || ''; shape.value = s.shape || ''; } catch {}

// 긴 변 1600px JPEG로 줄여서 보내요 (서버 한도 1.5MB 안쪽)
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
    if (b64.length <= 1_900_000) return { mime: 'image/jpeg', image: b64 };
  }
  throw new Error('사진이 너무 커요');
}

file.addEventListener('change', () => {
  const f = file.files[0];
  preview.hidden = !f;
  if (f) preview.src = URL.createObjectURL(f);
  out.innerHTML = ''; msg.textContent = '';
});

form.addEventListener('submit', async e => {
  e.preventDefault();
  const f = file.files[0];
  if (!f) { msg.textContent = '완제품 사진을 골라 주세요'; return; }
  const req = { item: item.value.trim(), count: +count.value, shape: shape.value.trim() };
  try { localStorage.setItem(KEY, JSON.stringify(req)); } catch {}
  btn.disabled = true; msg.textContent = '사진을 보는 중이에요…'; out.innerHTML = '';
  try {
    const img = await shrink(f);
    const r = await fetch('api/judge', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...req, ...img }) });
    const data = await r.json().catch(() => ({ error: '서버 답을 읽지 못했어요' }));
    if (!r.ok || data.error) { msg.textContent = data.error || '잠시 뒤에 다시 해 주세요'; return; }
    msg.textContent = '';
    out.innerHTML = renderResult(data);
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    msg.textContent = err?.message || '잠시 뒤에 다시 해 주세요';
  } finally { btn.disabled = false; }
});
