// 수능까지 남은 날, 지금이 수능 시간표의 어디쯤인지, 하루 길이 띠. 모두 한국 시간 기준입니다.
import { SUNEUNG_DAY28, SUBJECTS28 } from '../js/domain/data.js';
const DAY = '2027-11-18', $ = s => document.querySelector(s), m = s => { const [h, x] = s.split(':'); return h * 60 + +x; };
const SHORT = { kor: '국어', math: '수학', eng: '영어', hist: '한국사' };
// 5교시는 선택 과목이라 정규 일과에 따로 잇습니다. 시간표와 현재 시각 표시가 같은 목록을 씁니다.
export const periods = [...SUNEUNG_DAY28.filter(x => x.key), { key: 'lang2', ...SUBJECTS28.lang2 }];
const list = periods.map(({key, start, end}) => ({ key, name: SUBJECTS28[key].name, a: m(start), b: m(end) }));
export const kst = (d = new Date()) => { const k = new Date(d.getTime() + 9 * 36e5); return { day: k.toISOString().slice(0, 10), min: k.getUTCHours() * 60 + k.getUTCMinutes(), hm: k.toISOString().slice(11, 16) }; };
export const daysLeft = day => Math.round((Date.parse(DAY) - Date.parse(day)) / 864e5);
export function whereNow(min) {
  const on = list.find(x => min >= x.a && min < x.b); if (on) return `수능 시간표 기준 · ${on.name} ${min - on.a + 1}분째`;
  const next = list.find(x => min < x.a);
  if (!next) return '수능 마지막 교시는 18:05에 끝납니다';
  if (next === list[0]) return min >= 490 ? `수능 1교시 시작 ${next.a - min}분 전` : '수능 1교시는 08:40에 시작합니다';
  return min >= 730 && min < 780 ? '수능 시간표 기준 · 점심시간' : `수능 ${next.name} 시작 ${next.a - min}분 전`;
}
export function initToday() {
  const a = list[0].a, b = list.at(-1).b; let html = '', at = a, n = 0;
  for (const x of list) {
    if (x.a > at) html += `<li style="--w:${x.a - at};--n:${n++}" aria-hidden="true"></li>`;
    html += `<li data-k="${x.key}" style="--w:${x.b - x.a};--n:${n++}">${x.b - x.a >= 60 ? SHORT[x.key] || x.name : `<span aria-hidden="true">${{ hist: '한', tam1: '사', tam2: '과', lang2: '외' }[x.key] || x.name[0]}</span><span class="sr">${x.name}</span>`}</li>`; at = x.b;
  }
  $('#dayband').innerHTML = `<ol aria-label="수능 하루를 실제 길이대로 그린 띠">${html}</ol><div class="ends"><span>08:40</span><span>18:05</span></div>`;
  // 큰 글자 설정에서도 칸의 시간 비율을 유지합니다. 넘칠 때만 키보드로 이동합니다.
  const track = $('#dayband'), viewport = $('.day-window'), guide = $('#day-guide');
  if (viewport && guide) {
    const fit = () => {
      const scrollable = viewport.scrollWidth > viewport.clientWidth + 1;
      guide.hidden = !scrollable;
      if (scrollable) {
        viewport.tabIndex = 0;
        viewport.setAttribute('aria-describedby',guide.id);
      } else {
        viewport.removeAttribute('tabindex');
        viewport.removeAttribute('aria-describedby');
      }
    };
    fit();
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(fit);
      observer.observe(track);
      observer.observe(viewport);
    } else window.addEventListener('resize', fit);
  }
  const paint = () => {
    const k = kst(), left = daysLeft(k.day);
    $('#dday').textContent = left > 0 ? `D-${left}` : left ? `D+${-left}` : 'D-DAY';
    $('#nowline').innerHTML = `<strong>지금 ${k.hm}</strong> ${whereNow(k.min)}`;
    const band = $('#dayband'), inside = k.min >= a && k.min <= b; band.querySelector('.hand')?.remove();
    band.querySelectorAll('[data-k]').forEach((li, i) => li.classList.toggle('now', k.min >= list[i].a && k.min < list[i].b));
    if (inside) { const p = (k.min - a) / (b - a) * 100; band.insertAdjacentHTML('beforeend', `<i class="hand" aria-hidden="true" style="--at:${p}%;--lean:${-p}"><span>지금 ${k.hm}</span></i>`); }
  };
  paint(); setInterval(paint, 20000);
  // 화면에 들어온 구역만 한 번 그립니다. 관찰을 못 하는 브라우저와 동작 줄이기에서는 처음부터 다 보입니다
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); e.target.classList.add('play-in'); e.target.classList.remove('wait-in'); } }), { threshold: .25 });
    document.querySelectorAll('[data-play]').forEach(x => { x.classList.add('wait-in'); io.observe(x); });
  }
  const dock = $('.dock'), first = $('.hero .actions'), end = $('#final');
  if (dock && 'IntersectionObserver' in window) {
    const seen = new Map([[first, true], [end, false]]);
    const io = new IntersectionObserver(es => { es.forEach(e => seen.set(e.target, e.isIntersecting || (e.target === end && e.boundingClientRect.top < 0))); dock.classList.toggle('on', !seen.get(first) && !seen.get(end)); });
    io.observe(first); io.observe(end);
  }
}
