// PDF 좌표는 쪽 너비·높이의 비율입니다. 확대하거나 창을 돌려도 선택 위치가 유지됩니다.
const clamp = (n, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
const percent = n => (n * 100) + '%';
const bounds = (a, b) => ({
  left: Math.min(a.x, b.x), top: Math.min(a.y, b.y),
  right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y)
});

export function regionPicker(dialog, change) {
  const at = name => dialog.querySelector('#clip-' + name);
  const zone = at('zone'), box = at('outline'), pin = at('pin'), scroll = at('scroll');
  let rect, corner, pressed, suggested, changes = 0;
  function show(value, anchor = null) {
    changes++;
    suggested = false;
    rect = value;
    corner = anchor;
    pin.hidden = !corner;
    box.hidden = !rect;
    if (corner) Object.assign(pin.style, { left: percent(corner.x), top: percent(corner.y) });
    if (rect) Object.assign(box.style, {
      left: percent(rect.left), top: percent(rect.top),
      width: percent(rect.right - rect.left), height: percent(rect.bottom - rect.top)
    });
    at('clear').disabled = !rect && !corner;
    at('hint').textContent = corner ? '반대쪽 모서리를 눌러 주세요.' : rect
      ? '다시 드래그하거나 모서리 두 곳을 누르면 범위가 바뀝니다.'
      : '드래그하거나 대각선 양 끝을 차례로 누르세요.';
    change(rect);
  }
  function point(e) {
    const r = zone.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  }
  function release() {
    const id = pressed?.id;
    pressed = null;
    if (id != null && zone.hasPointerCapture(id)) zone.releasePointerCapture(id);
  }
  function cancel() {
    if (!pressed) return;
    const previous = pressed;
    release();
    show(previous.rect, previous.corner);
  }
  function reset() { release(); show(null); }
  const dragged = e => Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 6;
  zone.onpointerdown = e => {
    if (!e.isPrimary || pressed || e.button !== 0 || zone.closest('[inert]')) return;
    pressed = { id: e.pointerId, x: e.clientX, y: e.clientY, start: point(e), rect, corner };
    zone.setPointerCapture(e.pointerId);
    zone.focus({ preventScroll: true });
  };
  zone.onpointermove = e => {
    if (pressed?.id === e.pointerId && dragged(e)) show(bounds(pressed.start, point(e)));
  };
  zone.onpointerup = e => {
    if (pressed?.id !== e.pointerId) return;
    const end = point(e), from = dragged(e) ? pressed.start : pressed.corner;
    release();
    if (from && Math.abs(end.x - from.x) * zone.clientWidth > 4 && Math.abs(end.y - from.y) * zone.clientHeight > 4) {
      show(bounds(from, end));
    } else show(null, end);
  };
  zone.onlostpointercapture = zone.onpointercancel = cancel;
  zone.onkeydown = e => {
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); reset(); return; }
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!Array.isArray(dir) || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    const r = { ...(rect || { left: .04, right: .48, top: .08, bottom: .35 }) };
    const [dx, dy] = dir.map(x => x / 100);
    if (e.shiftKey) {
      r.right = clamp(r.right + dx, Math.min(1, r.left + .04));
      r.bottom = clamp(r.bottom + dy, Math.min(1, r.top + .03));
    } else {
      const x = clamp(dx, -r.left, 1 - r.right), y = clamp(dy, -r.top, 1 - r.bottom);
      r.left += x; r.right += x; r.top += y; r.bottom += y;
    }
    show(r);
  };
  at('clear').onclick = reset;
  at('whole').onclick = () => show({ left: 0, top: 0, right: 1, bottom: 1 });
  at('zoom').onclick = () => {
    const expanded = scroll.classList.toggle('clip-zoomed');
    at('zoom').setAttribute('aria-pressed', String(expanded));
    at('zoom').textContent = expanded ? '폭에 맞추기' : '확대';
    const x = rect ? (rect.left + rect.right) / 2 : .25;
    const y = rect ? (rect.top + rect.bottom) / 2 : .25;
    scroll.scrollLeft = zone.clientWidth * x - scroll.clientWidth / 2;
    scroll.scrollTop = zone.clientHeight * y - scroll.clientHeight / 2;
  };
  function suggest(area, n) {
    if (pressed) return;
    show(area);
    suggested = true;
    at('hint').textContent = n + '번 예상 범위입니다. 빠진 곳이 없는지 확인하세요.';
    scroll.scrollTop = Math.max(0, zone.clientHeight * area.top - 16);
    scroll.scrollLeft = Math.max(0, zone.clientWidth * area.left - 12);
  }
  return { reset, value: () => rect, suggest, suggested: () => suggested, revision: () => changes };
}
