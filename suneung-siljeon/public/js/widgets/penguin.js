// 수능실전 펭귄의 3D 모형. 그림(img/mascot)과 같은 비율로 깎고, 관절(팔·발·눈·머리깃)만 따로 움직입니다.
// 길이 단위는 그림 512px 기준 100px = 1. 앞쪽이 +z, 바닥이 y = 0입니다.
const BLUE = 0x2448d4, ORANGE = 0xf28a1f, INK = 0x14161c;
// 몸의 옆모습: [높이, 반지름]. 머리와 배가 목에서 살짝 들어갑니다.
const PROFILE = [[0, 0], [.012, .32], [.07, .62], [.24, .89], [.5, 1.01], [.74, .985], [.96, .9], [1.1, .865], [1.26, .895], [1.5, .975], [1.76, .975], [2.02, .86], [2.24, .63], [2.38, .34], [2.425, 0]];
const DEPTH = .9;
const mix = (a, b, t) => a + (b - a) * t, clamp = v => Math.max(0, Math.min(1, v)), step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export function buildPenguin(T, { pen = false } = {}) {
  const root = new T.Group(), body = new T.Group(); root.add(body);
  const mat = (color, roughness = .72) => new T.MeshStandardMaterial({ color, roughness });
  const blue = mat(BLUE), orange = mat(ORANGE, .6), ink = mat(INK, .28);
  const mesh = (geo, material, parent, x = 0, y = 0, z = 0) => { const m = new T.Mesh(geo, material); m.position.set(x, y, z); parent.add(m); return m; };
  const ball = (r, material, parent, [x, y, z], [sx, sy, sz]) => { const m = mesh(new T.SphereGeometry(r, 32, 24), material, parent, x, y, z); m.scale.set(sx, sy, sz); return m; };

  // 몸통 한 덩이. 얼굴·배의 흰 부분과 볼은 그림을 입힙니다.
  const line = new T.CatmullRomCurve3(PROFILE.map(([y, r]) => new T.Vector3(r, y, 0)), false, 'centripetal').getPoints(110).map(p => new T.Vector2(Math.max(0, p.x), p.y));
  const radius = y => { for (let i = 1; i < line.length; i++) if (line[i].y >= y) { const a = line[i - 1], b = line[i], t = (y - a.y) / (b.y - a.y || 1); return mix(a.x, b.x, t); } return 0; };
  const front = (x, y, out = 0) => { const r = radius(y); return Math.sqrt(Math.max(0, r * r - x * x)) * DEPTH + out; };
  const top = line.at(-1).y, geo = new T.LatheGeometry(line, 72, -Math.PI, Math.PI * 2);
  { const p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, uv.getX(i), p.getY(i) / top); }
  const skin = new T.CanvasTexture(paintSkin(radius, top)); skin.colorSpace = T.SRGBColorSpace; skin.anisotropy = 4;
  mesh(geo, new T.MeshStandardMaterial({ map: skin, roughness: .74 }), body).scale.z = DEPTH;

  // 끝으로 갈수록 가늘어지는 관
  const taper = (pts, r0, r1, material, parent) => {
    const curve = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), n = 26, g = new T.TubeGeometry(curve, n, 1, 12), p = g.attributes.position;
    for (let i = 0; i <= n; i++) { const c = curve.getPointAt(i / n), t = i / n, r = mix(r0, r1, t) * Math.sqrt(1 - Math.pow(t, 10) * .98); for (let j = 0; j <= 12; j++) { const k = i * 13 + j; p.setXYZ(k, c.x + (p.getX(k) - c.x) * r, c.y + (p.getY(k) - c.y) * r, c.z + (p.getZ(k) - c.z) * r); } }
    g.computeVertexNormals(); return mesh(g, material, parent);
  };
  const tuft = new T.Group(); tuft.position.set(.02, 2.36, .02); body.add(tuft);
  taper([[0, -.08, 0], [.04, .1, 0], [.2, .24, 0], [.46, .31, 0]], .1, .035, blue, tuft);
  taper([[0, -.06, 0], [-.05, .08, .01], [-.17, .17, .01]], .085, .045, blue, tuft);

  const face = new T.Group(); body.add(face);
  const eyes = [-.37, .37].map(x => {
    const g = new T.Group(); g.position.set(x, 1.62, front(x, 1.62, -.012)); g.rotation.y = x * 1.05; face.add(g);
    const open = new T.Group(); g.add(open);
    ball(1, ink, open, [0, 0, 0], [.074, .102, .045]);
    ball(1, new T.MeshBasicMaterial({ color: 0xffffff }), open, [-.018, .043, .04], [.021, .024, .01]);
    const smile = mesh(new T.TorusGeometry(.115, .02, 10, 24, Math.PI * .86), ink, g, 0, -.05, .025); smile.rotation.z = Math.PI * .07; smile.visible = false;
    return { open, smile };
  });
  const beak = new T.Group(); beak.position.set(0, 1.49, front(0, 1.49, .02)); face.add(beak);
  const upper = ball(1, mat(0xf6a21c, .5), beak, [0, .015, .02], [.165, .078, .13]);
  const jaw = ball(1, mat(0xe8851a, .5), beak, [0, -.035, .005], [.125, .055, .1]);

  // 팔: 어깨가 회전축
  const arms = [-1, 1].map(s => {
    const g = new T.Group(); g.position.set(s * .82, 1.02, .04); body.add(g);
    const c = new T.CapsuleGeometry(.2, .42, 10, 24), p = c.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = clamp((p.getY(i) + .41) / .82), w = mix(1.12, .8, t); p.setX(i, p.getX(i) * w); p.setZ(i, p.getZ(i) * w * .72); }
    c.computeVertexNormals(); mesh(c, blue, g, 0, -.33, 0); return g;
  });
  if (pen) {
    const g = new T.Group(); g.position.set(-.03, -.6, .15); g.rotation.set(.12, 0, 2.2); arms[0].add(g);
    mesh(new T.CylinderGeometry(.068, .068, .52, 20), mat(0x23262e, .45), g, 0, .1, 0); mesh(new T.CylinderGeometry(.03, .062, .12, 20), mat(0x3a3f4a, .5), g, 0, .42, 0); mesh(new T.CylinderGeometry(.012, .024, .07, 12), ink, g, 0, .51, 0);
  }
  const feet = [-1, 1].map(s => { const f = ball(1, orange, root, [s * .43, .035, .3], [.29, .1, .36]); f.rotation.y = s * .22; return f; });

  // 가방: 끈은 몸을 비스듬히 한 바퀴 돕니다.
  const strapY = x => .82 - .5 * x, pts = [];
  for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; let x = Math.sin(a) * .9, y = strapY(x); const r = radius(y) + .012; x = Math.sin(a) * r; pts.push(new T.Vector3(x, strapY(x / 1), Math.cos(a) * r * DEPTH)); }
  mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 120, .046, 10, true), orange, body);
  const bag = new T.Group(); bag.position.set(.56, .47, front(.56, .47, .06)); bag.rotation.set(-.04, .52, -.05); body.add(bag);
  mesh(new T.RoundedBoxGeometry(.54, .44, .2, 5, .09), orange, bag);
  mesh(new T.RoundedBoxGeometry(.56, .25, .23, 5, .085), mat(0xf79a35, .6), bag, 0, .115, .012);

  return { root, body, face, tuft, eyes, arms, feet, upper, jaw, dispose() { root.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); } };
}

// 앞에서 본 모양 그대로 흰 얼굴과 배를 그립니다. 가로축은 몸을 도는 각도, 세로축은 높이입니다.
function paintSkin(radius, top) {
  const W = 1024, H = 768, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), im = g.createImageData(W, H), d = im.data;
  const oval = (x, y, cx, cy, rx, ry) => 1 - Math.hypot((x - cx) / rx, (y - cy) / ry), soft = (a, b, k) => { const h = clamp(.5 + .5 * (a - b) / k); return mix(b, a, h) + k * h * (1 - h); };
  const B = [36, 72, 212], P = [250, 247, 243], C = [255, 168, 150];
  for (let j = 0; j < H; j++) {
    const y = (1 - (j + .5) / H) * top, r = radius(y);
    for (let i = 0; i < W; i++) {
      const a = ((i + .5) / W * 2 - 1) * Math.PI, z = Math.cos(a), x = r * Math.sin(a), k = (j * W + i) * 4;
      let v = 0, cheek = 0;
      if (z > 0) {
        const ax = Math.abs(x), lobes = oval(ax, y, .41, 1.67, .44, .46), low = oval(x, y, 0, 1.45, .87, .44), belly = oval(x, y, 0, .5, .87, .74);
        v = step(-.012, .012, Math.max(soft(lobes, low, .12), belly)) * step(.0, .12, z);
        cheek = step(0, .75, oval(ax, y, .61, 1.42, .2, .15)) * .62;
      }
      for (let n = 0; n < 3; n++) d[k + n] = mix(B[n], mix(P[n], C[n], cheek), v); d[k + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0); return c;
}
