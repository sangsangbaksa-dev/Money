// 화면에는 실제 표시 폭에 맞춘 그림을, 인쇄에는 고해상도 원본을 사용합니다.
export function clipSurface(zone) {
  let source, width, frame;
  function display() {
    if (!source || !zone.clientWidth) return;
    const target = Math.min(source.width, Math.round(zone.clientWidth * Math.max(1, window.devicePixelRatio || 1)));
    if (target === width) return;
    const canvas = zone.querySelector('canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    canvas.width = width = target;
    canvas.height = Math.max(1, Math.round(source.height * target / source.width));
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  }
  // 같은 관찰 주기 안에서 캔버스 높이를 바꾸면 WebKit은 크기 변경을 재통지합니다.
  const resize = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(display);
  });
  resize.observe(zone);
  function clear() {
    if (source) source.width = source.height = 0;
    width = source = null;
  }
  return {
    show(image) { clear(); source = image; display(); },
    original: () => source,
    dispose() { resize.disconnect(); cancelAnimationFrame(frame); clear(); }
  };
}
