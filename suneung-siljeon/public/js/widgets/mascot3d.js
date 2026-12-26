// 움직이는 3D 펭귄. 그림이 먼저 보이고, 기기가 감당할 수 있을 때만 3D로 바꿉니다. 시험 화면에서는 쓰지 않습니다.
// 그림을 그대로 두는 경우: 움직임 줄이기, 데이터 절약, 메모리가 적은 기기, WebGL이 없는 브라우저, 내려받기 실패.
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
export const can3d = () => !calm() && !navigator.connection?.saveData && !(navigator.deviceMemory < 3) && !navigator.webdriver;
const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 600));
const ease = (now, to, rate, dt) => now + (to - now) * (1 - Math.exp(-rate * dt));

/** img가 든 상자를 받아 3D로 바꿉니다. 돌려주는 값: act('wave' | 'hop' | 'hide' | 'peek'), stop() */
export function mascot3d(box, { pen = false, pose = 'wave', force = false } = {}) {
  const img = box?.querySelector?.('img'), ctl = { act() {}, stop() { dead = true; } }; let dead = false;
  if (!img || (!force && !can3d())) return ctl;
  idle(async () => {
    try {
      const [T, { buildPenguin }] = await Promise.all([import('../../vendor/three/three.min.js'), import('./penguin.js')]);
      if (!dead && box.isConnected) run(T, buildPenguin);
    } catch { /* 그림을 그대로 둡니다 */ }
  });

  function run(T, buildPenguin) {
    const cv = document.createElement('canvas'), gl = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, powerPreference: 'low-power' });
    cv.className = 'm3d'; cv.setAttribute('aria-hidden', 'true');
    gl.outputColorSpace = T.SRGBColorSpace;
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, .1, 40), pg = buildPenguin(T, { pen });
    cam.position.set(0, 1.66, 8.6); cam.lookAt(0, 1.36, 0);
    scene.add(new T.HemisphereLight(0xffffff, 0xaab6de, 1.75));
    const key = new T.DirectionalLight(0xfff4e6, 1.95); key.position.set(-2.6, 4.2, 5); scene.add(key);
    const rim = new T.DirectionalLight(0xbcd0ff, 1.3); rim.position.set(3, 2.4, -3.5); scene.add(rim);
    // 바닥 그림자는 그림 한 장으로 그려 가볍게 합니다
    const sc = document.createElement('canvas'); sc.width = sc.height = 128; const sg = sc.getContext('2d'), gr = sg.createRadialGradient(64, 64, 6, 64, 64, 62);
    gr.addColorStop(0, 'rgba(20,34,84,.34)'); gr.addColorStop(1, 'rgba(20,34,84,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
    const shade = new T.Mesh(new T.CircleGeometry(1.35, 40), new T.MeshBasicMaterial({ map: new T.CanvasTexture(sc), transparent: true, depthWrite: false })); shade.rotation.x = -Math.PI / 2; shade.position.set(0, -.07, .1); shade.scale.y = .8; scene.add(shade, pg.root);

    const fit = () => { const w = box.clientWidth, h = Math.round(w * (img.naturalHeight / img.naturalWidth || 1)); if (!w) return; gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const sizes = new ResizeObserver(fit); fit();
    let look = { x: 0, y: 0 }, act = '', since = 0, blink = 1.6, last = performance.now(), t = 0, raf = 0, shown = true;
    const st = { yaw: 0, pitch: 0, L: 0, R: 0, Lx: 0, Rx: 0, y: 0, sq: 1, happy: 0, foot: 0 };
    const start = name => { act = name; since = 0; };
    const onMove = e => { const r = cv.getBoundingClientRect(); look = { x: Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / 420)), y: Math.max(-1, Math.min(1, (e.clientY - r.top - r.height * .4) / 420)) }; };

    function frame(now) {
      raf = 0; if (dead || !cv.isConnected) return end();
      const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt; since += dt;
      const hide = act === 'hide' || act === 'peek', k = act === 'hop' ? since / .62 : 0;
      if (act === 'wave' && since > 2.4) act = ''; if (act === 'hop' && since > 1.24) act = '';
      // 팔: 내린 자세가 0, 옆으로 들어 올리면 커집니다
      let L = .2 + Math.sin(t * 1.5) * .03, R = .2 + Math.sin(t * 1.5 + .4) * .03, Lx = 0, Rx = 0, y = 0, sq = 1 + Math.sin(t * 2.1) * .008, happy = 0, foot = 0;
      if (pen) { L = 1.95 + Math.sin(t * 1.3) * .06; }
      if (act === 'wave') { L = 2.15 + Math.sin(since * 9) * .34; happy = since > .5 && since < 1.9 ? 1 : 0; }
      if (act === 'hop' && act) { const p = k % 1; y = Math.sin(p * Math.PI) * .34; sq = 1 + (p < .12 || p > .88 ? -.07 : .035); L = R = 2.2 + Math.sin(since * 18) * .12; happy = 1; foot = Math.sin(p * Math.PI) * .5; }
      if (hide) { L = R = act === 'peek' ? .36 : .56; Lx = Rx = act === 'peek' ? -2.3 : -2.72; }
      const q = act === 'hop' ? 26 : 11;
      st.L = ease(st.L, L, q, dt); st.R = ease(st.R, R, q, dt); st.Lx = ease(st.Lx, Lx, 10, dt); st.Rx = ease(st.Rx, Rx, 10, dt);
      st.y = ease(st.y, y, 30, dt); st.sq = ease(st.sq, sq, 18, dt); st.foot = ease(st.foot, foot, 16, dt); st.happy = happy;
      st.yaw = ease(st.yaw, hide ? 0 : look.x * .5 + Math.sin(t * .6) * .05, 4, dt); st.pitch = ease(st.pitch, hide ? .05 : look.y * .16, 4, dt);
      pg.root.rotation.y = st.yaw; pg.root.position.y = st.y; pg.body.rotation.set(st.pitch, 0, Math.sin(t * 1.1) * .018);
      pg.body.scale.set(1 / Math.sqrt(st.sq), st.sq, 1 / Math.sqrt(st.sq));
      // 눈을 가릴 때는 팔을 앞으로 돌리고 안쪽으로 모읍니다
      pg.arms[0].rotation.set(st.Lx, 0, st.Lx < -.2 ? st.L : -st.L); pg.arms[1].rotation.set(st.Rx, 0, st.Rx < -.2 ? -st.R : st.R);
      pg.arms.forEach((a, i) => { a.position.z = .04 + Math.min(1, -st.Lx / 2.4) * .5; a.position.y = 1.02 + Math.min(1, Math.max(0, -st.Lx / 2.72)) * .2; a.position.x = (i ? 1 : -1) * (.82 - Math.min(1, -st.Lx / 2.4) * .1); });
      pg.feet.forEach(f => { f.rotation.x = -st.foot; });
      pg.tuft.rotation.z = Math.sin(t * 2.3) * .05 - st.y * .5;
      blink -= dt; if (blink < -.13) blink = 1.8 + Math.random() * 3.2;
      pg.eyes.forEach(e => { e.open.visible = !st.happy; e.smile.visible = !!st.happy; e.open.scale.y = blink < 0 ? .12 : 1; });
      pg.jaw.position.y = st.happy ? -.085 : -.035;
      shade.scale.set(1 - st.y * .4, .8 - st.y * .3, 1);
      gl.render(scene, cam); if (shown) raf = requestAnimationFrame(frame);
    }
    const play = () => { if (!raf && !dead && shown && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    const seen = new IntersectionObserver(([e]) => { shown = e.isIntersecting; play(); });
    const wake = () => (document.hidden ? (cancelAnimationFrame(raf), raf = 0) : play());
    function end() {
      dead = true; cancelAnimationFrame(raf); sizes.disconnect(); seen.disconnect(); removeEventListener('pointermove', onMove); document.removeEventListener('visibilitychange', wake);
      pg.dispose(); gl.dispose(); gl.forceContextLoss(); if (cv.isConnected) { cv.remove(); img.style.visibility = ''; }
    }
    cv.addEventListener('webglcontextlost', () => { if (!dead) end(); });
    cv.onclick = () => start('hop');
    gl.render(scene, cam);
    box.classList.add('has-m3d'); img.style.visibility = 'hidden'; box.append(cv);
    sizes.observe(box); seen.observe(cv); addEventListener('pointermove', onMove, { passive: true }); document.addEventListener('visibilitychange', wake);
    ctl.act = start; ctl.stop = end; ctl.debug = { st, get act() { return act; } }; start(pose); play();
  }
  return ctl;
}
