// 판정 결과 → HTML. 서버(cleanJudge)가 정리한 값만 받아요.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const COUNT = { ok: '개수가 맞아요', over: '개수가 많아요. 수량 초과도 감점될 수 있어요', under: '개수가 모자라요', unsure: '개수를 확실히 세지 못했어요' };
const SHAPE = { ok: '요구한 모양과 같아 보여요', mismatch: '요구한 모양과 달라 보여요', unsure: '모양은 사진으로 판단하지 못했어요' };
const COLOR = { even: '굽기 색이 고르게 보여요', uneven: '굽기 색이 얼룩져 보여요', burnt: '탄 곳이 보여요', pale: '덜 구워진 것 같아요', unsure: '굽기 색은 판단하지 못했어요' };
const SIZE = { even: '크기가 고르게 보여요', uneven: '크기 차이가 커 보여요', unsure: '크기는 판단하지 못했어요' };
const GOOD = new Set(['ok', 'even']);

const row = (label, val, text) => `<li class="row ${GOOD.has(val) ? 'good' : val === 'unsure' ? 'unsure' : 'bad'}"><span class="when">${esc(label)}</span><span>${esc(text)}</span></li>`;

export function renderResult(o) {
  const c = o.count || {};
  const seen = c.seen == null ? '?' : c.seen;
  const rows = [
    row('개수', c.result, `${COUNT[c.result] || COUNT.unsure} (보인 수 ${seen} / 요구 ${c.need})`),
    row('모양', o.shape, SHAPE[o.shape] || SHAPE.unsure),
    row('굽기 색', o.color, COLOR[o.color] || COLOR.unsure),
    row('크기', o.size, SIZE[o.size] || SIZE.unsure),
    row('터짐·찌그러짐', o.defects ? 'bad' : 'ok', o.defects ? `${o.defects}개 보여요` : '안 보여요'),
  ].join('');
  const tips = (o.tips || []).length ? `<h3>다음 연습에서 해 볼 것</h3><ul class="tips">${o.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
  const retake = o.retake ? '<p class="check">사진으로 판단하기 어려운 부분이 있어요. 제품이 다 보이게 위에서 밝게 다시 찍어 보세요.</p>' : '';
  return `<div class="card"><h2>사진으로 본 결과</h2>${retake}<ul class="rows">${rows}</ul>${tips}
<p><small>점수나 합격 여부는 알려 주지 않아요. 반죽 온도·발효·계량·위생·시간은 사진으로 볼 수 없으니 직접 확인하세요.</small></p></div>`;
}
