// 가상 예시: DEMO 안의 학교("푸른들초등학교")와 통신문은 모두 지어낸 것입니다.
const $ = id => document.getElementById(id);
const demo = new URLSearchParams(location.search).get('demo') === '1';
const MAX_B64 = 4_000_000;
const LABEL = {
  vi: { due: 'Hạn', items: 'Chuẩn bị', cost: 'Chi phí', reply: 'Phải nộp lại', noreply: 'Không cần nộp lại', none: '—' },
  zh: { due: '截止日期', items: '准备物品', cost: '费用', reply: '需要回执', noreply: '无需回执', none: '—' },
  en: { due: 'Due', items: 'Bring', cost: 'Cost', reply: 'Reply needed', noreply: 'No reply needed', none: '—' },
};
const DEMO = {
  vi: { isNotice: true, summary: 'Ngày 31/10 (thứ Sáu), học sinh lớp 3 đi học tập trải nghiệm. Cần nộp giấy đồng ý và đóng phí trước ngày 24/10.', tasks: [
    { title: 'Nộp giấy đồng ý tham gia', due: '24/10 (thứ Sáu)', items: [], cost: null, reply: true },
    { title: 'Đóng phí trải nghiệm', due: '24/10 (thứ Sáu)', items: [], cost: '12.000 won', reply: false },
    { title: 'Chuẩn bị đồ cho ngày đi', due: '31/10 (thứ Sáu)', items: ['Cơm hộp', 'Bình nước', 'Giày thể thao', 'Tấm trải'], cost: null, reply: false } ] },
  zh: { isNotice: true, summary: '10月31日（周五）三年级学生去校外体验学习。请在10月24日前交参加同意书并缴费。', tasks: [
    { title: '提交参加同意书', due: '10月24日（周五）', items: [], cost: null, reply: true },
    { title: '缴纳体验学习费', due: '10月24日（周五）', items: [], cost: '12,000韩元', reply: false },
    { title: '准备当天物品', due: '10月31日（周五）', items: ['便当', '水壶', '运动鞋', '野餐垫'], cost: null, reply: false } ] },
  en: { isNotice: true, summary: 'Grade 3 goes on a field trip on Friday, October 31. Please send the consent form and pay the fee by October 24.', tasks: [
    { title: 'Submit the consent form', due: 'Fri, Oct 24', items: [], cost: null, reply: true },
    { title: 'Pay the field trip fee', due: 'Fri, Oct 24', items: [], cost: '12,000 KRW', reply: false },
    { title: 'Prepare for the day', due: 'Fri, Oct 31', items: ['Lunch box', 'Water bottle', 'Sneakers', 'Picnic mat'], cost: null, reply: false } ] },
};

let photo = null; // { b64, mime }
if (demo) $('demoBar').hidden = false;

const status = (html, cls) => { $('status').innerHTML = html ? `<div class="${cls || ''}">${html}</div>` : ''; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 사진을 읽어 base64로. 큰 사진은 캔버스로 줄여서 4MB 안으로 맞춰요
function readPhoto(file) {
  return new Promise((ok, fail) => {
    if (!/^image\/(jpeg|png)$/.test(file.type)) return fail(new Error('JPG나 PNG 사진만 고를 수 있어요'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error('사진을 읽을 수 없어요')); };
    img.onload = () => {
      let w = img.naturalWidth, h = img.naturalHeight; const side = Math.max(w, h);
      if (side > 2000) { w = Math.round(w * 2000 / side); h = Math.round(h * 2000 / side); }
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      const data = c.toDataURL('image/jpeg', 0.85);
      URL.revokeObjectURL(url);
      const b64 = data.split(',')[1];
      if (b64.length > MAX_B64) return fail(new Error('사진이 너무 커요. 더 작은 사진을 골라 주세요'));
      $('preview').src = data; $('preview').style.display = 'block';
      ok({ b64, mime: 'image/jpeg' });
    };
    img.src = url;
  });
}

$('photo').addEventListener('change', async e => {
  photo = null; $('preview').style.display = 'none'; status('');
  const f = e.target.files[0]; if (!f) return;
  try { photo = await readPhoto(f); } catch (err) { status(esc(err.message), 'err'); }
});

function render(data, lang) {
  const L = LABEL[lang];
  $('summary').textContent = data.summary || '';
  const box = $('tasks'); box.innerHTML = '';
  if (!data.isNotice || !data.tasks.length) {
    box.innerHTML = '<div class="card">할 일을 찾지 못했어요. 가정통신문이 맞는지, 글씨가 잘 보이는지 확인하고 다시 올려 주세요.</div>';
  }
  for (const t of data.tasks || []) {
    const el = document.createElement('div'); el.className = 'card task';
    el.innerHTML = `<h3>${esc(t.title)}</h3><dl>
      <dt>${L.due}</dt><dd>${esc(t.due || L.none)}</dd>
      <dt>${L.items}</dt><dd>${t.items && t.items.length ? esc(t.items.join(', ')) : L.none}</dd>
      <dt>${L.cost}</dt><dd>${esc(t.cost || L.none)}</dd></dl>
      <p style="margin:8px 0 0"><span class="tag${t.reply ? ' warn' : ''}">${t.reply ? L.reply : L.noreply}</span></p>`;
    box.appendChild(el);
  }
  $('result').hidden = false;
}

$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const lang = document.querySelector('input[name=lang]:checked').value;
  $('result').hidden = true;
  if (!demo && !photo) return status('통신문 사진을 먼저 골라 주세요', 'err');
  $('go').disabled = true;
  status('<span class="spin"></span>통신문을 읽고 있어요. 10~20초 걸릴 수 있어요');
  try {
    let data;
    if (demo) { await new Promise(r => setTimeout(r, 600)); data = DEMO[lang]; }
    else {
      const r = await fetch('/api/notice', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image: photo.b64, mime: photo.mime, lang }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || '문제가 생겼어요. 잠시 뒤에 다시 해 주세요');
      data = j;
    }
    status(''); render(data, lang);
    $('result').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    status(esc(err.message || '인터넷 연결을 확인하고 다시 해 주세요'), 'err');
  } finally { $('go').disabled = false; }
});
