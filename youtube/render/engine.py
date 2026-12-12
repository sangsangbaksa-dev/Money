"""장면 그리기 도구 + 렌더 루프 (cairo → ffmpeg).

장면 함수 규칙: def sNN(k, t, d): ...
  k = Kit (그리기 도구), t = 장면 안 경과 초, d = 장면 길이(초).
  화면은 항상 1920x1080 좌표. 모든 장면은 시간에 따라 무언가 움직여야 한다
  (YouTube 'inauthentic content' 정책: 정지 이미지 슬라이드쇼 금지).
  외부 사진·영상·음악·로고·실존 인물 초상 금지. 전부 코드로 그린다.
"""
import math
import os
import random
import subprocess

import cairocffi as cairo

W, H = 1920, 1080
BG = (0.043, 0.063, 0.125)      # #0b1020
FG = (0.91, 0.925, 0.96)        # #e8ecf5
DIM = (0.54, 0.576, 0.659)      # #8a93a8
ACC = (0.36, 0.78, 1.0)         # #5cc8ff 파랑
WARM = (1.0, 0.604, 0.235)      # #ff9a3c 주황
GOOD = (0.42, 0.85, 0.5)        # 초록
BAD = (1.0, 0.36, 0.36)         # 빨강
EARTH = (0.16, 0.42, 0.75)
LAND = (0.25, 0.55, 0.35)
FONT = "Inter"


def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def ease(t, t0, t1):
    """t0~t1 사이를 0→1로 부드럽게 (smoothstep)."""
    if t1 <= t0:
        return 1.0 if t >= t1 else 0.0
    x = clamp((t - t0) / (t1 - t0))
    return x * x * (3 - 2 * x)


def lerp(a, b, x):
    return a + (b - a) * x


def mix(c1, c2, x):
    return tuple(lerp(a, b, x) for a, b in zip(c1, c2))


class Kit:
    """cairo 컨텍스트를 감싼 그리기 도구 모음."""

    def __init__(self, ctx):
        self.c = ctx
        self.rng = random.Random(1)

    # ---- 기본
    def color(self, col, a=1.0):
        if len(col) == 4:
            a *= col[3]
            col = col[:3]
        self.c.set_source_rgba(*col, a)

    def bg(self, col=BG, col2=None):
        if col2 is None:
            self.color(col)
            self.c.paint()
            return
        g = cairo.LinearGradient(0, 0, 0, H)
        g.add_color_stop_rgb(0, *col)
        g.add_color_stop_rgb(1, *col2)
        self.c.set_source(g)
        self.c.paint()

    def stars(self, n=220, seed=7, a=1.0, t=0.0, twinkle=True):
        r = random.Random(seed)
        for i in range(n):
            x, y, s = r.random() * W, r.random() * H, r.random()
            tw = 0.6 + 0.4 * math.sin(t * (0.5 + s) + i) if twinkle else 1
            self.circle(x, y, 0.6 + 1.6 * s * s, fill=FG, a=a * (0.25 + 0.6 * s) * tw)

    def text(self, s, x, y, size=48, col=FG, a=1.0, bold=False, align="center", italic=False):
        c = self.c
        c.select_font_face(FONT, cairo.FONT_SLANT_ITALIC if italic else cairo.FONT_SLANT_NORMAL,
                           cairo.FONT_WEIGHT_BOLD if bold else cairo.FONT_WEIGHT_NORMAL)
        c.set_font_size(size)
        ext = c.text_extents(s)
        w = ext[4]
        dx = {"center": -w / 2, "left": 0, "right": -w}[align]
        c.move_to(x + dx, y + size * 0.35)
        self.color(col, a)
        c.show_text(s)
        return w

    def typed(self, s, x, y, p, **kw):
        """p(0~1)만큼 글자가 타이핑되듯 나타남."""
        n = int(round(len(s) * clamp(p)))
        if n:
            kw.setdefault("align", "left")
            self.text(s[:n], x, y, **kw)

    def text_width(self, s, size=48, bold=False):
        self.c.select_font_face(FONT, cairo.FONT_SLANT_NORMAL,
                                cairo.FONT_WEIGHT_BOLD if bold else cairo.FONT_WEIGHT_NORMAL)
        self.c.set_font_size(size)
        return self.c.text_extents(s)[4]

    def fit_text(self, s, x, y, max_w, size=48, **kw):
        """max_w 안에 들어가도록 글자 크기를 줄여서 그린다."""
        while size > 14 and self.text_width(s, size, kw.get("bold", False)) > max_w:
            size -= 2
        return self.text(s, x, y, size=size, **kw)

    def circle(self, x, y, r, fill=None, stroke=None, lw=3, a=1.0):
        self.c.new_path()
        self.c.arc(x, y, max(r, 0.01), 0, 2 * math.pi)
        self._fs(fill, stroke, lw, a)

    def arc(self, x, y, r, a0, a1, col=FG, lw=3, a=1.0):
        self.c.new_path()
        self.c.arc(x, y, r, a0, a1)
        self._fs(None, col, lw, a)

    def rect(self, x, y, w, h, fill=None, stroke=None, lw=3, a=1.0, r=0):
        c = self.c
        c.new_path()
        if r:
            r = min(r, w / 2, h / 2)
            c.arc(x + w - r, y + r, r, -math.pi / 2, 0)
            c.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
            c.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
            c.arc(x + r, y + r, r, math.pi, 1.5 * math.pi)
            c.close_path()
        else:
            c.rectangle(x, y, w, h)
        self._fs(fill, stroke, lw, a)

    def line(self, x1, y1, x2, y2, col=FG, lw=3, a=1.0, p=1.0, dash=None):
        """p: 0~1 선이 그려진 비율."""
        if p <= 0:
            return
        c = self.c
        c.new_path()
        if dash:
            c.set_dash(dash)
        c.move_to(x1, y1)
        c.line_to(lerp(x1, x2, p), lerp(y1, y2, p))
        self._fs(None, col, lw, a)
        c.set_dash([])

    def arrow(self, x1, y1, x2, y2, col=FG, lw=4, a=1.0, p=1.0, head=18):
        if p <= 0:
            return
        ex, ey = lerp(x1, x2, p), lerp(y1, y2, p)
        self.line(x1, y1, ex, ey, col, lw, a)
        ang = math.atan2(ey - y1, ex - x1)
        c = self.c
        c.new_path()
        c.move_to(ex, ey)
        c.line_to(ex - head * math.cos(ang - 0.45), ey - head * math.sin(ang - 0.45))
        c.line_to(ex - head * math.cos(ang + 0.45), ey - head * math.sin(ang + 0.45))
        c.close_path()
        self._fs(col, None, 0, a)

    def poly(self, pts, col=FG, lw=3, a=1.0, p=1.0, fill=None, close=False):
        """점 목록을 잇는 선. p로 앞에서부터 일부만 그림(그려지는 애니메이션)."""
        if len(pts) < 2 or p <= 0:
            return
        c = self.c
        c.new_path()
        n = (len(pts) - 1) * clamp(p)
        k = int(n)
        c.move_to(*pts[0])
        for i in range(1, k + 1):
            c.line_to(*pts[i])
        if k < len(pts) - 1:
            f = n - k
            (x1, y1), (x2, y2) = pts[k], pts[k + 1]
            c.line_to(lerp(x1, x2, f), lerp(y1, y2, f))
        if close and p >= 1:
            c.close_path()
        self._fs(fill, col, lw, a)

    def glow(self, x, y, r, col=ACC, a=0.6):
        g = cairo.RadialGradient(x, y, 0, x, y, r)
        g.add_color_stop_rgba(0, *col[:3], a)
        g.add_color_stop_rgba(1, *col[:3], 0)
        self.c.set_source(g)
        self.c.new_path()
        self.c.arc(x, y, r, 0, 2 * math.pi)
        self.c.fill()

    def _fs(self, fill, stroke, lw, a):
        c = self.c
        if fill is not None:
            self.color(fill, a)
            if stroke is not None:
                c.fill_preserve()
            else:
                c.fill()
        if stroke is not None:
            self.color(stroke, a)
            c.set_line_width(lw)
            c.set_line_cap(cairo.LINE_CAP_ROUND)
            c.set_line_join(cairo.LINE_JOIN_ROUND)
            c.stroke()
        c.new_path()

    # ---- 변환
    def push(self, x=0, y=0, s=1.0, rot=0.0, a=None):
        """좌표계 저장 후 (x,y)로 이동·확대·회전. pop()으로 되돌림."""
        self.c.save()
        self.c.translate(x, y)
        if rot:
            self.c.rotate(rot)
        if s != 1:
            self.c.scale(s, s)

    def pop(self):
        self.c.restore()

    # ---- 자주 쓰는 그림
    def card(self, title, sub=None, p=1.0, y=H / 2):
        """제목 카드: 가운데 큰 글자 + 밑줄이 그어짐."""
        a = clamp(p * 2)
        self.text(title, W / 2, y - 20, size=84, bold=True, a=a)
        w = self.text_width(title, 84, True)
        self.line(W / 2 - w / 2, y + 40, W / 2 + w / 2, y + 40, ACC, 5, a, p=ease(p, 0.3, 1))
        if sub:
            self.text(sub, W / 2, y + 100, size=40, col=DIM, a=ease(p, 0.5, 1))

    def label(self, s, x, y, size=34, col=FG, a=1.0, pad=14, fill=(0, 0, 0, 0.55), bold=False, align="center"):
        w = self.text_width(s, size, bold)
        x0 = {"center": x - w / 2, "left": x, "right": x - w}[align]
        self.rect(x0 - pad, y - size * 0.75 - pad / 2, w + 2 * pad, size * 1.5 + pad, fill=fill, a=a, r=10)
        self.text(s, x0, y, size=size, col=col, a=a, bold=bold, align="left")

    def checkbox(self, x, y, s, p, size=44, col=FG):
        a = clamp(p * 3)
        self.rect(x, y - size / 2, size, size, stroke=col, lw=4, a=a, r=6)
        q = ease(p, 0.3, 0.8)
        self.poly([(x + 8, y), (x + size * 0.42, y + size * 0.32), (x + size - 6, y - size * 0.38)], GOOD, 6, a, p=q)
        self.text(s, x + size + 24, y, size=size, col=col, a=a, align="left")

    def cross(self, x, y, r, p=1.0, col=BAD, lw=10):
        self.line(x - r, y - r, x + r, y + r, col, lw, p=ease(p, 0, 0.5))
        self.line(x + r, y - r, x - r, y + r, col, lw, p=ease(p, 0.5, 1))

    def globe(self, x, y, r, rot=0.0, a=1.0, grid=True, land=True):
        """지구: 바다 원 + 단순 대륙 덩어리 + 경위선. rot(라디안)으로 자전."""
        g = cairo.RadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r)
        g.add_color_stop_rgba(0, 0.3, 0.6, 0.95, a)
        g.add_color_stop_rgba(1, 0.06, 0.2, 0.45, a)
        c = self.c
        c.new_path()
        c.arc(x, y, r, 0, 2 * math.pi)
        c.set_source(g)
        c.fill()
        c.save()
        c.arc(x, y, r, 0, 2 * math.pi)
        c.clip()
        if land:
            rr = random.Random(3)
            blobs = [(rr.uniform(0, 2 * math.pi), rr.uniform(-1.1, 1.1), rr.uniform(0.15, 0.4)) for _ in range(14)]
            for lon, lat, s in blobs:
                L = lon + rot
                if math.cos(L) <= 0:
                    continue
                px = x + r * math.cos(lat) * math.sin(L)
                py = y - r * math.sin(lat)
                self.circle(px, py, r * s * (0.35 + 0.65 * math.cos(L)), fill=LAND, a=a * 0.85)
        if grid:
            for k in range(-2, 3):
                ly = y - r * math.sin(k * 0.5)
                lw = r * math.cos(k * 0.5)
                c.save()
                c.translate(x, ly)
                c.scale(1, 0.12)
                self.arc(0, 0, lw, 0, 2 * math.pi, FG, 1.2 / 0.12 * 0.15, a * 0.25)
                c.restore()
            for m in range(6):
                L = rot + m * math.pi / 6
                sx = math.sin(L)
                if abs(sx) < 0.02:
                    self.line(x, y - r, x, y + r, FG, 1.2, a * 0.25)
                    continue
                c.save()
                c.translate(x, y)
                c.scale(abs(sx), 1)
                self.arc(0, 0, r, 0, 2 * math.pi, FG, 1.2 / abs(sx) if abs(sx) > 0.2 else 1.2, a * 0.2)
                c.restore()
        c.restore()
        self.circle(x, y, r, stroke=(0.6, 0.8, 1.0), lw=2, a=a * 0.6)

    def orbit(self, cx, cy, rx, ry, tilt=0.0, col=DIM, lw=2, a=0.6):
        c = self.c
        c.save()
        c.translate(cx, cy)
        c.rotate(tilt)
        c.scale(1, ry / rx)
        self.arc(0, 0, rx, 0, 2 * math.pi, col, lw * rx / max(ry, 1) * 0.5 + lw * 0.5, a)
        c.restore()

    def orbit_point(self, cx, cy, rx, ry, tilt, ang):
        x, y = rx * math.cos(ang), ry * math.sin(ang)
        ct, st = math.cos(tilt), math.sin(tilt)
        return cx + x * ct - y * st, cy + x * st + y * ct

    def satellite(self, x, y, s=1.0, rot=0.0, a=1.0, col=FG):
        self.push(x, y, s, rot)
        self.rect(-14, -14, 28, 28, fill=(0.75, 0.78, 0.85), a=a, r=4)
        for sx in (-1, 1):
            self.rect(sx * 18 - (36 if sx < 0 else 0), -10, 36, 20, fill=(0.2, 0.35, 0.7), stroke=col, lw=1.5, a=a)
        self.line(0, 14, 0, 26, col, 2, a)
        self.circle(0, 28, 4, fill=WARM, a=a)
        self.pop()

    def phone(self, x, y, s=1.0, a=1.0, screen=(0.12, 0.16, 0.24)):
        """휴대폰 외곽(폭 300, 높이 600 기준, 중심 x,y). 화면 영역 좌표 반환."""
        w, h = 300 * s, 600 * s
        self.rect(x - w / 2, y - h / 2, w, h, fill=(0.08, 0.09, 0.12), stroke=(0.6, 0.63, 0.7), lw=4, a=a, r=40 * s)
        sx, sy, sw, sh = x - w / 2 + 14 * s, y - h / 2 + 40 * s, w - 28 * s, h - 80 * s
        self.rect(sx, sy, sw, sh, fill=screen, a=a, r=12 * s)
        return sx, sy, sw, sh

    def map_grid(self, x, y, w, h, a=1.0, seed=2, off=(0, 0)):
        """간단한 도시 지도(도로 격자 + 공원 + 강)."""
        c = self.c
        c.save()
        c.rectangle(x, y, w, h)
        c.clip()
        self.rect(x, y, w, h, fill=(0.88, 0.9, 0.86), a=a)
        r = random.Random(seed)
        for _ in range(6):
            self.rect(x + r.random() * w, y + r.random() * h, 60 + r.random() * 120, 50 + r.random() * 90,
                      fill=(0.7, 0.85, 0.65), a=a, r=10)
        step = 70
        ox, oy = off[0] % step, off[1] % step
        for gx in range(-1, int(w / step) + 2):
            self.line(x + gx * step + ox, y, x + gx * step + ox, y + h, (1, 1, 1), 9, a)
        for gy in range(-1, int(h / step) + 2):
            self.line(x, y + gy * step + oy, x + w, y + gy * step + oy, (1, 1, 1), 9, a)
        self.poly([(x, y + h * 0.7), (x + w * 0.4, y + h * 0.6), (x + w, y + h * 0.8)], (0.55, 0.75, 0.95), 26, a)
        c.restore()

    def blue_dot(self, x, y, t, acc_r=0.0, a=1.0):
        if acc_r > 0:
            self.circle(x, y, acc_r, fill=(0.25, 0.55, 1.0), a=a * 0.18)
            self.circle(x, y, acc_r, stroke=(0.25, 0.55, 1.0), lw=2, a=a * 0.5)
        pr = (t * 0.8) % 1
        self.circle(x, y, 14 + 26 * pr, fill=(0.25, 0.55, 1.0), a=a * 0.35 * (1 - pr))
        self.circle(x, y, 14, fill=(1, 1, 1), a=a)
        self.circle(x, y, 10, fill=(0.2, 0.5, 1.0), a=a)

    def clock(self, x, y, r, secs, col=FG, a=1.0, face=(0.1, 0.13, 0.2)):
        self.circle(x, y, r, fill=face, stroke=col, lw=4, a=a)
        for i in range(12):
            ang = i * math.pi / 6
            self.line(x + r * 0.82 * math.cos(ang), y + r * 0.82 * math.sin(ang),
                      x + r * 0.95 * math.cos(ang), y + r * 0.95 * math.sin(ang), col, 3, a)
        ang = secs / 60 * 2 * math.pi - math.pi / 2
        self.line(x, y, x + r * 0.8 * math.cos(ang), y + r * 0.8 * math.sin(ang), WARM, 4, a)
        ang = secs / 3600 * 2 * math.pi - math.pi / 2
        self.line(x, y, x + r * 0.55 * math.cos(ang), y + r * 0.55 * math.sin(ang), col, 6, a)
        self.circle(x, y, 6, fill=col, a=a)

    def pulse_rings(self, x, y, t, speed=1.0, maxr=300, n=3, col=ACC, a=1.0, lw=3):
        for i in range(n):
            ph = (t * speed + i / n) % 1
            self.circle(x, y, maxr * ph, stroke=col, lw=lw, a=a * (1 - ph))

    def bar_chart(self, x, y, w, h, vals, labels, p=1.0, cols=None, vmax=None, fmt="{:g}", size=30):
        vmax = vmax or max(vals)
        n = len(vals)
        bw = w / n * 0.6
        for i, (v, lab) in enumerate(zip(vals, labels)):
            q = ease(p, i / n * 0.6, i / n * 0.6 + 0.4)
            bx = x + (i + 0.2) * w / n
            bh = h * v / vmax * q
            col = (cols[i] if cols else ACC)
            self.rect(bx, y + h - bh, bw, bh, fill=col, a=1, r=6)
            self.text(lab, bx + bw / 2, y + h + 34, size=size, col=DIM)
            if q > 0.9:
                self.text(fmt.format(v), bx + bw / 2, y + h - bh - 26, size=size, bold=True, a=ease(q, 0.9, 1))

    def end_screen(self, t, d, title="Thanks for watching"):
        """마지막 화면: 추천 영상 칸 2개 + 구독 버튼 자리(유튜브 최종 화면 요소가 얹힐 곳)."""
        self.bg(BG, (0.02, 0.03, 0.07))
        self.stars(160, t=t, a=0.6)
        self.text(title, W / 2, 170, size=64, bold=True, a=ease(t, 0, 1))
        for i, x in enumerate((260, 1020)):
            p = ease(t, 0.3 + i * 0.3, 1.2 + i * 0.3)
            self.rect(x, 300, 640, 360, stroke=FG, lw=3, a=0.6 * p, r=18)
            self.text("Next video" if i == 0 else "Recommended", x + 320, 480, size=36, col=DIM, a=p)
        p = ease(t, 1.0, 2.0)
        self.circle(W / 2, 830, 90, stroke=WARM, lw=5, a=p)
        self.text("Subscribe", W / 2, 830, size=32, bold=True, col=WARM, a=p)


# ---------------------------------------------------------------- 렌더
def render(timeline, scenes, out, fps=30, scale=1.0, t_from=0.0, t_to=None, chapter_tag=True):
    """timeline(dict) + scenes({id: fn}) → mp4. scale<1이면 저해상도 미리보기."""
    w, h = int(W * scale) // 2 * 2, int(H * scale) // 2 * 2
    dur = timeline["duration"] if t_to is None else min(t_to, timeline["duration"])
    vis = timeline["visuals"]
    chapters = timeline.get("chapters", [])
    surf = cairo.ImageSurface(cairo.FORMAT_RGB24, w, h)
    prev = cairo.ImageSurface(cairo.FORMAT_RGB24, w, h)
    ctx, pctx = cairo.Context(surf), cairo.Context(prev)
    for cx in (ctx, pctx):
        cx.scale(scale, scale)
    k, pk = Kit(ctx), Kit(pctx)
    crf = "23" if scale >= 1 else "30"
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgra", "-s", f"{w}x{h}",
           "-r", str(fps), "-i", "-", "-ss", str(t_from), "-t", str(dur - t_from), "-i", timeline["audio"],
           "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", crf,
           "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", out]
    ff = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    XF = 0.3
    n0, n1 = int(t_from * fps), int(dur * fps)
    j = 0
    for f in range(n0, n1):
        T = f / fps
        while j + 1 < len(vis) and T >= vis[j + 1]["start"]:
            j += 1
        v = vis[j]
        draw_scene(k, scenes, v, T)
        if j > 0 and T - v["start"] < XF:  # 크로스페이드: 이전 장면 끝을 위에 덮어 서서히 지움
            pv = vis[j - 1]
            draw_scene(pk, scenes, pv, T)
            ctx.save()
            ctx.identity_matrix()
            ctx.set_source_surface(prev, 0, 0)
            ctx.paint_with_alpha(1 - (T - v["start"]) / XF)
            ctx.restore()
        if chapter_tag:
            for ch in chapters[1:]:
                if 0 <= T - ch["t"] < 4:
                    q = min(ease(T - ch["t"], 0, 0.5), 1 - ease(T - ch["t"], 3.4, 4))
                    k.label(ch["title"], 60, 70, size=30, col=FG, a=q, align="left")
        surf.flush()
        ff.stdin.write(bytes(surf.get_data()))
    ff.stdin.close()
    ff.wait()
    if ff.returncode:
        raise SystemExit("ffmpeg 실패")


def draw_scene(k, scenes, v, T):
    t, d = T - v["start"], v["end"] - v["start"]
    fn = scenes.get(v["id"])
    c = k.c
    c.save()
    # 모든 장면에 아주 느린 카메라 줌(1.0→1.03)을 깔아 정지 화면을 피한다
    z = 1 + 0.03 * clamp(t / max(d, 1))
    c.translate(W / 2, H / 2)
    c.scale(z, z)
    c.translate(-W / 2, -H / 2)
    if fn is None:
        k.bg()
        k.text(f"[scene {v['id']} missing]", W / 2, H / 2, col=BAD)
    else:
        fn(k, t, d)
    c.restore()


def stills(timeline, scenes, out_png, at=0.6, scale=0.25, cols=6):
    """장면마다 at(0~1) 시점 한 장씩 모아 확인용 밑그림 시트(PNG) 한 장."""
    vis = timeline["visuals"]
    tw, th = int(W * scale), int(H * scale)
    rows = (len(vis) + cols - 1) // cols
    sheet = cairo.ImageSurface(cairo.FORMAT_RGB24, tw * cols, th * rows)
    sc = cairo.Context(sheet)
    for i, v in enumerate(vis):
        s = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H)
        k = Kit(cairo.Context(s))
        draw_scene(k, scenes, v, v["start"] + at * (v["end"] - v["start"]))
        k.text(str(v["id"]), 70, 60, size=60, bold=True, col=WARM)
        sc.save()
        sc.translate((i % cols) * tw, (i // cols) * th)
        sc.scale(scale, scale)
        sc.set_source_surface(s, 0, 0)
        sc.paint()
        sc.restore()
    sheet.write_to_png(out_png)
