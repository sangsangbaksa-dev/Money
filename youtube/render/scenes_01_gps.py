"""01-gps 장면. 번호는 대본의 [VISUAL] 순서 (timeline.py 출력 참고)."""
import math

from engine import (ACC, BAD, BG, DIM, FG, GOOD, H, W, WARM, clamp, ease, lerp)


def s01(k, t, d):
    # 휴대폰 지도, 파란 점이 멈췄다가 도시를 가로질러 미끄러짐. "~10 km per day"
    k.bg()
    sx, sy, sw, sh = k.phone(W / 2, H / 2 + 20, 1.5)
    slide = ease(t, d * 0.35, d * 0.9)
    k.map_grid(sx, sy, sw, sh, off=(-slide * 900, -slide * 400))
    k.c.save()
    k.c.rectangle(sx, sy, sw, sh)
    k.c.clip()
    k.blue_dot(sx + sw / 2 + slide * 140, sy + sh / 2 + slide * 60, t)
    k.c.restore()
    p = ease(t, d * 0.55, d * 0.65)
    k.label("~10 km per day", W / 2 + 470, H / 2 - 120, size=56, col=WARM, a=p, bold=True)
    k.text("if relativity were ignored", W / 2 + 470, H / 2 - 40, size=30, col=DIM, a=p)


def s02(k, t, d):
    # 제목 카드 + 휴대폰에서 우주로 줌아웃, 위성 고리
    q = ease(t, 2, d)
    k.bg(mix_bg(q), BG)
    k.stars(200, t=t, a=q)
    r = lerp(2400, 260, q)
    k.globe(W / 2, H / 2 + 60, r, rot=t * 0.05)
    if q > 0.6:
        a = ease(q, 0.6, 1)
        for i in range(6):
            ang = t * 0.25 + i * math.pi / 3
            x, y = k.orbit_point(W / 2, H / 2 + 60, 420, 130, -0.35 + i * 0.12, ang)
            k.satellite(x, y, 0.8, a=a)
    p = clamp(1 - ease(t, d * 0.45, d * 0.6))
    k.card("Why GPS Would Break Without Einstein", p=ease(t, 0.2, 1.6) * p, y=H / 2 - 260)


def mix_bg(q):
    return tuple(lerp(a, b, q) for a, b in zip((0.45, 0.65, 0.9), BG))


def s03(k, t, d):
    # 6개 궤도면 + 위성. "~20,200 km up, 2 orbits per day"
    k.bg()
    k.stars(160, t=t, a=0.7)
    cx, cy = W / 2 - 120, H / 2 + 20
    k.globe(cx, cy, 190, rot=t * 0.08)
    for i in range(6):
        p = ease(t, 0.5 + i * 0.6, 1.5 + i * 0.6)
        tilt = -0.9 + i * 0.36
        k.orbit(cx, cy, 430, 120, tilt, a=0.5 * p)
        for j in range(2):
            ang = t * 0.35 + j * math.pi + i * 0.7
            x, y = k.orbit_point(cx, cy, 430, 120, tilt, ang)
            behind = math.sin(ang) < 0 and math.hypot(x - cx, y - cy) < 190
            if not behind:
                k.satellite(x, y, 0.55, rot=ang, a=p)
    p = ease(t, 5, 6.5)
    k.label("~20,200 km up", 1560, 420, size=48, bold=True, a=p)
    k.label("2 orbits per day", 1560, 520, size=48, col=ACC, a=p)
    k.text("6 orbital planes", 1560, 620, size=32, col=DIM, a=ease(t, 7, 8))


def s04(k, t, d):
    # 위성이 펄스를 반복 송신, 펄스마다 시각·위치 태그
    k.bg()
    k.stars(120, t=t, a=0.5)
    sx, sy = 420, 300
    k.satellite(sx, sy, 2.2, rot=0.2)
    for i in range(4):
        ph = ((t - i * 1.4) % 5.6) / 5.6
        if t < i * 1.4:
            continue
        x, y = lerp(sx + 60, 1500, ph), lerp(sy + 40, 820, ph)
        a = 1 - ease(ph, 0.8, 1)
        k.circle(x, y, 14, fill=ACC, a=a)
        k.glow(x, y, 60, ACC, 0.5 * a)
        ms = int(t * 1000 + i * 1400) % 1000
        k.label(f"My time: 12:00:{int(t + i) % 60:02d}.{ms:03d}000000", x + 30, y - 70, size=26, a=a, align="left")
        k.label("My position: x, y, z", x + 30, y - 22, size=26, col=ACC, a=a, align="left")
    k.text("Atomic clocks on board", sx, sy + 140, size=34, col=DIM, a=ease(t, 1, 2))


def s05(k, t, d):
    # 위성 → 휴대폰·배·차 (아래 방향만), 위로 가는 화살표는 X
    k.bg()
    k.stars(100, t=t, a=0.4)
    sats = [(500, 170), (960, 130), (1420, 170)]
    for x, y in sats:
        k.satellite(x, y, 1.2)
    targets = [(420, 820, "phone"), (960, 860, "ship"), (1500, 820, "car")]
    for i, (x, y, name) in enumerate(targets):
        p = ease(t, 0.8 + i * 0.7, 2.0 + i * 0.7)
        for sx, sy in sats:
            k.arrow(sx, sy + 40, lerp(sx, x, 0.92), lerp(sy + 40, y - 70, 0.92), ACC, 3, 0.7, p=p, head=14)
        draw_target(k, x, y, name, p)
    p = ease(t, 6, 7)
    k.arrow(1700, 700, 1700, 380, BAD, 6, p, p=p)
    k.cross(1700, 540, 60, p=ease(t, 7, 8))
    k.text("One-way: receivers only listen", W / 2, 1010, size=38, bold=True, a=ease(t, 8, 9))


def draw_target(k, x, y, name, a):
    if name == "phone":
        k.rect(x - 35, y - 60, 70, 120, fill=(0.1, 0.1, 0.14), stroke=FG, lw=3, a=a, r=12)
    elif name == "ship":
        k.poly([(x - 90, y - 10), (x + 90, y - 10), (x + 60, y + 40), (x - 60, y + 40)], FG, 3, a, fill=(0.3, 0.35, 0.45), close=True)
        k.rect(x - 30, y - 60, 60, 50, fill=(0.6, 0.62, 0.68), a=a)
    else:
        k.rect(x - 80, y - 20, 160, 50, fill=(0.75, 0.25, 0.25), a=a, r=12)
        k.rect(x - 45, y - 55, 90, 40, fill=(0.75, 0.25, 0.25), a=a, r=10)
        for wx in (-45, 45):
            k.circle(x + wx, y + 32, 18, fill=(0.1, 0.1, 0.1), a=a)
    k.text(name, x, y + 95, size=30, col=DIM, a=a)


def s06(k, t, d):
    # 펄스가 위성→휴대폰 이동, 스톱워치, 공식
    k.bg()
    sx, sy, px, py = 300, 250, 1500, 760
    k.satellite(sx, sy, 1.6)
    k.rect(px - 40, py - 75, 80, 150, fill=(0.1, 0.1, 0.14), stroke=FG, lw=3, r=14)
    ph = (t % 4) / 3.2
    if ph <= 1:
        x, y = lerp(sx, px, ph), lerp(sy, py, ph)
        k.line(sx, sy, x, y, ACC, 3, 0.5, dash=[10, 10])
        k.circle(x, y, 12, fill=ACC)
        k.glow(x, y, 50, ACC)
    k.clock(1600, 300, 110, (t % 4) * 15)
    k.text("travel time", 1600, 450, size=30, col=DIM)
    p = ease(t, 3, 4.5)
    k.label("distance = speed of light × travel time", W / 2, 960, size=46, bold=True, a=p)


def s07(k, t, d):
    # 번개와 천둥 → 손가락으로 세기 → 같은 원리의 전파 + 훨씬 빠른 스톱워치
    half = d * 0.6
    if t < half:
        k.bg((0.05, 0.06, 0.1), (0.12, 0.16, 0.12))
        k.rect(0, 820, W, 260, fill=(0.12, 0.25, 0.14))
        flash = ease(t % 6, 0, 0.1) * (1 - ease(t % 6, 0.1, 0.5))
        k.rect(0, 0, W, H, fill=(1, 1, 1), a=0.25 * flash)
        k.poly([(1450, 0), (1400, 220), (1470, 250), (1380, 520), (1440, 540), (1360, 820)], (1, 1, 0.8), 8, 0.4 + 0.6 * flash)
        k.pulse_rings(1360, 820, max(t % 6 - 0.5, 0), speed=0.2, maxr=1100, n=1, col=FG, a=0.6)
        # 사람(단순 실루엣) + 세는 숫자
        x, y = 420, 820
        k.circle(x, y - 210, 40, fill=FG)
        k.line(x, y - 170, x, y - 60, FG, 14)
        k.line(x, y - 60, x - 40, y, FG, 12)
        k.line(x, y - 60, x + 40, y, FG, 12)
        k.line(x, y - 140, x + 70, y - 190, FG, 10)
        n = int(min(t % 6, 5))
        k.text(f"{n} s" if n else "", x + 130, y - 230, size=64, bold=True, col=WARM)
        k.text("sound: ~343 m/s", W / 2, 120, size=40, col=DIM, a=ease(t, 2, 3))
    else:
        u = t - half
        k.bg()
        k.satellite(300, 250, 1.4)
        k.pulse_rings(300, 250, u, speed=0.7, maxr=1500, n=3, col=ACC)
        k.clock(1500, 500, 150, u * 900)
        k.text("radio: ~300,000 km/s", W / 2, 120, size=40, col=ACC, a=ease(u, 0.3, 1.2))
        k.text("~a million times faster than sound", W / 2, 960, size=40, bold=True, a=ease(u, 1.5, 2.5))


def s08(k, t, d):
    # 자: 1 ns ≈ 30 cm, 1 µs ≈ 300 m (경기장 위로 핀이 점프)
    k.bg()
    p = ease(t, 0.5, 2)
    x0, y0 = 360, 380
    k.rect(x0, y0, 1200 * p, 90, fill=(0.9, 0.78, 0.45), a=1, r=6)
    for i in range(31):
        if i / 30 <= p:
            hh = 50 if i % 10 == 0 else 25
            k.line(x0 + i * 40, y0, x0 + i * 40, y0 + hh, (0.2, 0.15, 0.1), 3)
    k.label("1 nanosecond ≈ 30 cm", W / 2, 250, size=54, bold=True, a=ease(t, 1.5, 2.5))
    q = ease(t, d * 0.45, d * 0.55)
    if q > 0:
        # 경기장(위에서 본 트랙)
        cx, cy = W / 2, 820
        k.rect(cx - 560, cy - 150, 1120, 300, fill=(0.75, 0.35, 0.28), a=q, r=150)
        k.rect(cx - 470, cy - 90, 940, 180, fill=(0.25, 0.55, 0.3), a=q, r=90)
        hop = ease(t, d * 0.55, d * 0.85)
        px = lerp(cx - 500, cx + 500, hop)
        py = cy - 40 - 160 * math.sin(math.pi * hop)
        k.circle(px, py - 40, 26, fill=BAD, a=q)
        k.poly([(px - 20, py - 30), (px, py), (px + 20, py - 30)], BAD, 3, q, fill=BAD, close=True)
        k.label("1 microsecond ≈ 300 m", W / 2, 600, size=54, bold=True, col=WARM, a=q)


def s09(k, t, d):
    k.bg()
    k.text("triangulation", W / 2, 440, size=110, bold=True, col=DIM)
    p = ease(t, 1, 2)
    k.line(W / 2 - 420, 440, W / 2 + 420, 440, BAD, 10, p=p)
    k.text("trilateration", W / 2, 640, size=110, bold=True, col=ACC, a=ease(t, 2.5, 3.5))
    k.text("distances, not angles", W / 2, 780, size=40, col=FG, a=ease(t, 4, 5))


def s10(k, t, d):
    # 구 1개 → 2개(교차 원) → 3개(두 점) → 한 점 사라짐
    k.bg()
    cs = [(760, 500, 330), (1160, 500, 330), (960, 760, 330)]
    cols = [ACC, WARM, GOOD]
    stage = [ease(t, 0.5, 2), ease(t, d * 0.3, d * 0.3 + 1.5), ease(t, d * 0.6, d * 0.6 + 1.5)]
    for (x, y, r), col, p in zip(cs, cols, stage):
        if p > 0:
            k.circle(x, y, r * p, fill=col, stroke=col, lw=3, a=0.18)
            k.circle(x, y, r * p, stroke=col, lw=3, a=0.8)
    if stage[1] >= 1:
        # 두 구의 교차 = 원(정면에서 보면 세로 타원)
        k.c.save()
        k.c.translate(960, 500)
        k.c.scale(0.25, 1)
        k.circle(0, 0, math.sqrt(330 ** 2 - 200 ** 2), stroke=(1, 1, 1), lw=10, a=0.9 * (1 - stage[2] * 0.6))
        k.c.restore()
    if stage[2] >= 1:
        y1, y2 = 500 - 264, 500 + 264
        fade = 1 - ease(t, d * 0.85, d * 0.95)
        k.glow(960, y2, 70, (1, 1, 1), 0.9)
        k.circle(960, y2, 14, fill=(1, 1, 1))
        k.glow(960, y1, 70, (1, 1, 1), 0.9 * fade)
        k.circle(960, y1, 14, fill=(1, 1, 1), a=fade)
        k.text("2nd point is far out in space: rejected", 960, 1020, size=34, col=DIM, a=1 - fade)
    labels = ["1 satellite: a sphere", "2: a circle", "3: two points"]
    i = sum(1 for p in stage if p >= 1)
    if i:
        k.label(labels[i - 1], 1600, 120, size=40, bold=True)


SCENES = {i: f for i, f in enumerate([s01, s02, s03, s04, s05, s06, s07, s08, s09, s10], start=1)}
