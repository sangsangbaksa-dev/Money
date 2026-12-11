#!/usr/bin/env python3
"""02-great-circle 시각자료 생성기.

지도는 전부 이 파일에서 경위선과 경로 좌표만으로 직접 그린다.
해안선 데이터·지도 타일·외부 이미지는 쓰지 않는다.
  python3 make_visuals.py            # visuals/*.png, thumbnail_a/b.png
  python3 make_visuals.py --preview  # + 무음 애니매틱 preview.mp4 (ffmpeg 필요)
"""
import os
import shutil
import subprocess
import sys

import numpy as np
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patheffects as pe
from matplotlib import font_manager
from matplotlib.patches import Circle, Rectangle, FancyBboxPatch

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "visuals")
BUILD = os.path.join(HERE, "_build")

for f in ("NanumMyeongjo.ttf", "NanumMyeongjoBold.ttf", "NanumBarunGothic.ttf", "NanumBarunGothicBold.ttf"):
    p = "/usr/share/fonts/truetype/nanum/" + f
    if os.path.exists(p):
        font_manager.fontManager.addfont(p)
plt.rcParams["font.family"] = "NanumBarunGothic"
plt.rcParams["axes.unicode_minus"] = False
SERIF = "NanumMyeongjo"

PAPER = "#f4efe3"
INK = "#2b2a26"
GRID = "#b9ae95"
GC_COL = "#1f4e79"   # 대권
RH_COL = "#c0392b"   # 항정선(메르카토르 직선)
SEA = "#e6ecef"

W, H, DPI = 19.2, 10.8, 100
R_EARTH = 6371.0

CITIES = {
    "인천": (37.46, 126.44),
    "뉴욕": (40.64, -73.78),
    "런던": (51.47, -0.45),
    "LA": (33.94, -118.41),
    "마드리드": (40.47, -3.56),
}
ROUTES = [("인천", "뉴욕"), ("인천", "런던"), ("인천", "LA"), ("마드리드", "뉴욕")]


# ---------------------------------------------------------------- 구면 계산
def to_xyz(lat, lon):
    la, lo = np.radians(lat), np.radians(lon)
    return np.array([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)])


def gc_points(a, b, n=400):
    p1, p2 = to_xyz(*a), to_xyz(*b)
    w = np.arccos(np.clip(p1 @ p2, -1, 1))
    t = np.linspace(0, 1, n)
    P = (np.sin((1 - t) * w)[:, None] * p1 + np.sin(t * w)[:, None] * p2) / np.sin(w)
    lat = np.degrees(np.arcsin(P[:, 2]))
    lon = np.degrees(np.arctan2(P[:, 1], P[:, 0]))
    return lat, lon


def gc_dist(a, b):
    return R_EARTH * np.arccos(np.clip(to_xyz(*a) @ to_xyz(*b), -1, 1))


def merc_y(lat):
    return np.log(np.tan(np.pi / 4 + np.radians(lat) / 2))


def inv_merc_y(y):
    return np.degrees(2 * np.arctan(np.exp(y)) - np.pi / 2)


def dlon_short(lo1, lo2):
    d = lo2 - lo1
    return (d + 180) % 360 - 180


def rhumb_points(a, b, n=400):
    """메르카토르 지도 위 직선 = 항정선."""
    (la1, lo1), (la2, lo2) = a, b
    d = dlon_short(lo1, lo2)
    t = np.linspace(0, 1, n)
    y = merc_y(la1) + t * (merc_y(la2) - merc_y(la1))
    return inv_merc_y(y), lo1 + t * d


def rhumb_dist(a, b):
    la1, lo1, la2, lo2 = np.radians(a[0]), np.radians(a[1]), np.radians(b[0]), np.radians(b[1])
    dphi = la2 - la1
    dl = np.radians(dlon_short(np.degrees(lo1), np.degrees(lo2)))
    dpsi = merc_y(np.degrees(la2)) - merc_y(np.degrees(la1))
    q = dphi / dpsi if abs(dpsi) > 1e-12 else np.cos(la1)
    return R_EARTH * np.sqrt(dphi ** 2 + q * q * dl * dl)


def wrap360(lon):
    return np.mod(lon, 360)


# ---------------------------------------------------------------- 공통
def fig_paper():
    return plt.figure(figsize=(W, H), dpi=DPI, facecolor=PAPER)


def title(fig, text, sub=None, x=0.05, y=0.92):
    fig.text(x, y, text, fontsize=44, color=INK, family=SERIF, weight="bold")
    if sub:
        fig.text(x, y - 0.055, sub, fontsize=24, color="#6d675a")


def save(fig, name):
    p = os.path.join(OUT, name)
    fig.savefig(p, dpi=DPI, facecolor=fig.get_facecolor())
    plt.close(fig)
    return p


def city_dot(ax, x, y, name, dx=0, dy=0, size=26):
    ax.plot(x, y, "o", ms=14, mfc=INK, mec=PAPER, mew=3, zorder=6)
    ax.text(x + dx, y + dy, name, fontsize=size, color=INK, weight="bold", zorder=7,
            path_effects=[pe.withStroke(linewidth=6, foreground=PAPER)])


# ---------------------------------------------------------------- 그림들
def m01_mercator_routes(ax=None, fig=None, compact=False):
    own = ax is None
    if own:
        fig = fig_paper()
        ax = fig.add_axes([0.05, 0.08, 0.9, 0.72])
    ax.set_facecolor(SEA)
    lat_lim = 82
    ax.set_xlim(90, 310)
    ax.set_ylim(merc_y(0), merc_y(lat_lim))
    for la in range(0, 81, 10):
        ax.axhline(merc_y(la), color=GRID, lw=1.2, zorder=1)
        if not compact:
            ax.text(91, merc_y(la), f"{la}°N", fontsize=15, color="#7b725e", va="bottom")
    for lo in range(90, 311, 15):
        ax.axvline(lo, color=GRID, lw=1.2, zorder=1)
    ax.set_xticks([]); ax.set_yticks([])
    for s in ax.spines.values():
        s.set_color(INK); s.set_linewidth(2)
    a, b = CITIES["인천"], CITIES["뉴욕"]
    la, lo = rhumb_points(a, b)
    ax.plot(wrap360(lo), merc_y(la), color=RH_COL, lw=5, ls=(0, (6, 4)), zorder=3)
    la, lo = gc_points(a, b)
    ax.plot(wrap360(lo), merc_y(la), color=GC_COL, lw=6, zorder=4)
    city_dot(ax, wrap360(a[1]), merc_y(a[0]), "인천", dx=-14, dy=-0.12)
    city_dot(ax, wrap360(b[1]), merc_y(b[0]), "뉴욕", dx=-8, dy=-0.2)
    if not compact:
        ax.text(205, merc_y(33), "지도 위 직선 (항정선) 약 13,800km", fontsize=26, color=RH_COL, ha="center",
                weight="bold", path_effects=[pe.withStroke(linewidth=6, foreground=SEA)])
        ax.text(205, merc_y(66), "휘어 보이는 선 (대권) 약 11,100km", fontsize=26, color=GC_COL, ha="center",
                weight="bold", path_effects=[pe.withStroke(linewidth=6, foreground=SEA)])
    if own:
        title(fig, "인천 → 뉴욕, 어느 쪽이 짧을까?", "메르카토르 도법 · 경위선 10°/15° 간격 · 해안선 생략")
        return save(fig, "m01_mercator_routes.png")


def ortho(lat, lon, lat0, lon0):
    la, lo, la0, lo0 = map(np.radians, (lat, lon, lat0, lon0))
    cosc = np.sin(la0) * np.sin(la) + np.cos(la0) * np.cos(la) * np.cos(lo - lo0)
    x = np.cos(la) * np.sin(lo - lo0)
    y = np.cos(la0) * np.sin(la) - np.sin(la0) * np.cos(la) * np.cos(lo - lo0)
    x = np.where(cosc >= 0, x, np.nan)
    y = np.where(cosc >= 0, y, np.nan)
    return x, y


def m02_globe():
    fig = fig_paper()
    ax = fig.add_axes([0.03, 0.04, 0.55, 0.92])
    ax.set_aspect("equal"); ax.axis("off")
    lat0, lon0 = 50, -170
    ax.add_patch(Circle((0, 0), 1, fc=SEA, ec=INK, lw=2.5))
    t = np.linspace(-180, 180, 721)
    for la in range(-80, 90, 10):
        x, y = ortho(np.full_like(t, la), t, lat0, lon0)
        ax.plot(x, y, color=GRID, lw=1)
    tl = np.linspace(-90, 90, 361)
    for lo in range(-180, 180, 15):
        x, y = ortho(tl, np.full_like(tl, lo), lat0, lon0)
        ax.plot(x, y, color=GRID, lw=1)
    a, b = CITIES["인천"], CITIES["뉴욕"]
    # 설명용: 바람·공역에 따라 생길 수 있는 경로 후보(실제 항로 데이터 아님)
    rng = np.random.default_rng(7)
    la, lo = gc_points(a, b)
    s = np.sin(np.linspace(0, np.pi, len(la)))
    for k in range(6):
        off = rng.uniform(-9, 9)
        x, y = ortho(la + off * s, lo + rng.uniform(-4, 4) * s, lat0, lon0)
        ax.plot(x, y, color=GC_COL, lw=2, alpha=0.22)
    x, y = ortho(la, lo, lat0, lon0)
    ax.plot(x, y, color=GC_COL, lw=6)
    la, lo = rhumb_points(a, b)
    x, y = ortho(la, lo, lat0, lon0)
    ax.plot(x, y, color=RH_COL, lw=4, ls=(0, (6, 4)))
    for name in ("인천", "뉴욕"):
        x, y = ortho(*CITIES[name], lat0, lon0)
        city_dot(ax, x, y, name, dx=0.03, dy=-0.07)
    x, y = ortho(90, 0, lat0, lon0)
    ax.plot(x, y, "+", ms=26, mew=3, color=INK)
    ax.text(x + 0.03, y + 0.02, "북극", fontsize=22, color=INK)
    ax.set_xlim(-1.05, 1.05); ax.set_ylim(-1.05, 1.05)
    fig.text(0.6, 0.78, "지구본 위에서 보면", fontsize=44, color=INK, family=SERIF, weight="bold")
    lines = [("━", GC_COL, "대권(최단 경로)"), ("- -", RH_COL, "메르카토르 직선"),
             ("─", "#9fb3c8", "그날그날 바뀌는 실제 경로 후보\n(바람·공역 고려, 설명용 도식)")]
    for i, (sym, c, txt) in enumerate(lines):
        fig.text(0.6, 0.62 - i * 0.1, sym, fontsize=40, color=c, va="center", weight="bold")
        fig.text(0.65, 0.62 - i * 0.1, txt, fontsize=26, color=INK, va="center")
    fig.text(0.6, 0.22, "인천–뉴욕 대권의 최고 위도: 약 78°N", fontsize=28, color=GC_COL, weight="bold")
    return save(fig, "m02_globe.png")


def gnomonic(lat, lon, lat0, lon0):
    la, lo, la0, lo0 = map(np.radians, (lat, lon, lat0, lon0))
    cosc = np.sin(la0) * np.sin(la) + np.cos(la0) * np.cos(la) * np.cos(lo - lo0)
    x = np.cos(la) * np.sin(lo - lo0) / cosc
    y = (np.cos(la0) * np.sin(la) - np.sin(la0) * np.cos(la) * np.cos(lo - lo0)) / cosc
    bad = cosc < 0.15
    return np.where(bad, np.nan, x), np.where(bad, np.nan, y)


def m03_gnomonic(ax=None, fig=None, compact=False):
    own = ax is None
    if own:
        fig = fig_paper()
        ax = fig.add_axes([0.05, 0.06, 0.9, 0.76])
    ax.set_facecolor(SEA)
    lat0, lon0 = 72, -150
    t = np.linspace(-180, 180, 1441)
    for la in range(0, 90, 10):
        x, y = gnomonic(np.full_like(t, la), t, lat0, lon0)
        ax.plot(x, y, color=GRID, lw=1.2)
    tl = np.linspace(0, 90, 400)
    for lo in range(-180, 180, 15):
        x, y = gnomonic(tl, np.full_like(tl, lo), lat0, lon0)
        ax.plot(x, y, color=GRID, lw=1.2)
    a, b = CITIES["인천"], CITIES["뉴욕"]
    la, lo = rhumb_points(a, b)
    x, y = gnomonic(la, lo, lat0, lon0)
    ax.plot(x, y, color=RH_COL, lw=5, ls=(0, (6, 4)))
    la, lo = gc_points(a, b)
    x, y = gnomonic(la, lo, lat0, lon0)
    ax.plot(x, y, color=GC_COL, lw=6)
    xa, ya = gnomonic(*a, lat0, lon0)
    xb, yb = gnomonic(*b, lat0, lon0)
    city_dot(ax, xa, ya, "인천", dx=-0.1, dy=-0.17)
    city_dot(ax, xb, yb, "뉴욕", dx=-0.1, dy=-0.17)
    xp, yp = gnomonic(90, 0, lat0, lon0)
    ax.plot(xp, yp, "+", ms=24, mew=3, color=INK)
    ax.text(xp + 0.04, yp + 0.04, "북극", fontsize=20, color=INK)
    cx = (xa + xb) / 2
    ax.set_xlim(cx - 1.75, cx + 1.75)
    ax.set_ylim(min(ya, yb) - 0.45, min(ya, yb) + 1.5)
    ax.set_aspect("equal", adjustable="datalim")
    ax.set_xticks([]); ax.set_yticks([])
    for s in ax.spines.values():
        s.set_color(INK); s.set_linewidth(2)
    if not compact:
        ax.text(cx, (ya + yb) / 2 + 0.12, "이제 대권이 곧은 직선", fontsize=28, color=GC_COL, ha="center", weight="bold",
                path_effects=[pe.withStroke(linewidth=6, foreground=SEA)])
        ax.text(cx, min(ya, yb) - 0.32, "메르카토르 직선은 휘어 보인다", fontsize=28, color=RH_COL, ha="center",
                weight="bold", path_effects=[pe.withStroke(linewidth=6, foreground=SEA)])
    if own:
        title(fig, "같은 두 경로, 심사도법으로 그리면", "지구 중심에서 비춘 지도 · 모든 대권이 직선이 된다")
        return save(fig, "m03_gnomonic.png")


def m04_distance_bars():
    fig = fig_paper()
    ax = fig.add_axes([0.2, 0.12, 0.72, 0.64])
    ax.set_facecolor(PAPER)
    names, gcs, rhs = [], [], []
    for a, b in ROUTES:
        names.append(f"{a} → {b}")
        gcs.append(gc_dist(CITIES[a], CITIES[b]))
        rhs.append(rhumb_dist(CITIES[a], CITIES[b]))
    y = np.arange(len(names))[::-1]
    ax.barh(y + 0.2, rhs, height=0.36, color=RH_COL, alpha=0.85, label="지도 위 직선(항정선)")
    ax.barh(y - 0.2, gcs, height=0.36, color=GC_COL, label="대권(최단)")
    for yi, g, r in zip(y, gcs, rhs):
        ax.text(r + 150, yi + 0.2, f"{r:,.0f} km", va="center", fontsize=20, color=RH_COL)
        ax.text(g + 150, yi - 0.2, f"{g:,.0f} km", va="center", fontsize=20, color=GC_COL)
        ax.text(16900, yi, f"차이 {r - g:,.0f} km", va="center", ha="right", fontsize=24, color=INK, weight="bold")
    ax.set_yticks(y)
    ax.set_yticklabels(names, fontsize=24, color=INK)
    ax.set_xlim(0, 17000)
    ax.tick_params(axis="x", colors="#6d675a", labelsize=16)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    ax.legend(loc="lower right", bbox_to_anchor=(0.86, 0.0), fontsize=20, frameon=False)
    title(fig, "거리로 비교하면", "구면(반지름 6,371km) 기준 계산값 · 실제 비행거리와는 다를 수 있음")
    return save(fig, "m04_distance_bars.png")


def m05_mercator_area():
    fig = fig_paper()
    ax = fig.add_axes([0.07, 0.14, 0.4, 0.62])
    ax.set_facecolor(PAPER)
    lat = np.linspace(0, 80, 400)
    k2 = 1 / np.cos(np.radians(lat)) ** 2
    ax.plot(lat, k2, color=RH_COL, lw=4)
    for la in (0, 40, 60, 70):
        v = 1 / np.cos(np.radians(la)) ** 2
        ax.plot(la, v, "o", color=INK, ms=10)
        ax.text(la + 2 if la == 0 else la - 1, v + 2, f"{la}° → {v:.1f}배", fontsize=20, color=INK,
                ha="left" if la == 0 else "right")
    ax.set_xlabel("위도 (°)", fontsize=22)
    ax.set_ylabel("면적이 부풀려지는 배수", fontsize=22)
    ax.set_ylim(0, 35); ax.set_xlim(0, 82)
    ax.tick_params(labelsize=16)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    # 오른쪽: 실제 면적 비교(정사각형 넓이로)
    ax2 = fig.add_axes([0.55, 0.1, 0.4, 0.7])
    ax2.set_xlim(0, 10); ax2.set_ylim(0, 10); ax2.set_aspect("equal"); ax2.axis("off")
    africa, greenland = 30.37, 2.166  # 백만 km²
    sa = 8.6
    sg = sa * np.sqrt(greenland / africa)
    ax2.add_patch(Rectangle((0.5, 0.6), sa, sa, fc="#d9c7a3", ec=INK, lw=2))
    ax2.add_patch(Rectangle((0.5, 0.6), sg, sg, fc="#7fa7c9", ec=INK, lw=2))
    ax2.text(0.5 + sa / 2, 0.6 + sa / 2, "아프리카\n약 3,037만 km²", fontsize=26, ha="center", va="center", color=INK)
    ax2.text(0.5 + sg + 0.2, 0.6 + sg / 2, "그린란드\n약 217만 km²", fontsize=20, va="center", color=INK)
    ax2.text(5, 9.6, "실제 넓이(정사각형 면적으로 환산)", fontsize=22, ha="center", color="#6d675a")
    title(fig, "메르카토르 지도의 대가: 고위도 확대", "북위 60°에서 면적 4배 · 실제로 아프리카는 그린란드의 약 14배")
    return save(fig, "m05_mercator_area.png")


def m06_great_circle_plane():
    """정사영으로 본 지구: 대권 원판(중심 통과)과 북위 40° 위선(중심 안 지남)."""
    fig = fig_paper()
    ax = fig.add_axes([0.02, 0.04, 0.56, 0.92])
    ax.set_aspect("equal"); ax.axis("off")
    lat0, lon0 = 28, -175
    c = to_xyz(lat0, lon0)
    l0, p0 = np.radians(lon0), np.radians(lat0)
    e_e = np.array([-np.sin(l0), np.cos(l0), 0.0])
    e_n = np.array([-np.sin(p0) * np.cos(l0), -np.sin(p0) * np.sin(l0), np.cos(p0)])

    def proj(P):
        P = np.atleast_2d(P)
        return P @ e_e, P @ e_n, P @ c

    def draw3d(P, color, lw, ls_front="-", alpha=1.0, z=3):
        x, y, d = proj(P)
        front = np.where(d >= 0, 1.0, np.nan)
        back = np.where(d < 0, 1.0, np.nan)
        ax.plot(x * front, y * front, color=color, lw=lw, ls=ls_front, alpha=alpha, zorder=z)
        ax.plot(x * back, y * back, color=color, lw=max(lw * 0.5, 1), ls=":", alpha=alpha * 0.7, zorder=z - 1)

    ax.add_patch(Circle((0, 0), 1, fc=SEA, ec=INK, lw=2.5, zorder=0))
    t = np.linspace(0, 2 * np.pi, 721)
    for la in range(-60, 90, 30):
        P = np.stack([np.cos(np.radians(la)) * np.cos(t), np.cos(np.radians(la)) * np.sin(t),
                      np.full_like(t, np.sin(np.radians(la)))], 1)
        x, y, d = proj(P)
        m = np.where(d >= 0, 1.0, np.nan)
        ax.plot(x * m, y * m, color=GRID, lw=1, zorder=1)
    for lo in range(0, 360, 30):
        tl = np.linspace(-np.pi / 2, np.pi / 2, 361)
        P = np.stack([np.cos(tl) * np.cos(np.radians(lo)), np.cos(tl) * np.sin(np.radians(lo)), np.sin(tl)], 1)
        x, y, d = proj(P)
        m = np.where(d >= 0, 1.0, np.nan)
        ax.plot(x * m, y * m, color=GRID, lw=1, zorder=1)
    a, b = to_xyz(*CITIES["인천"]), to_xyz(*CITIES["뉴욕"])
    n = np.cross(a, b); n /= np.linalg.norm(n)
    e1 = a; e2 = np.cross(n, e1)
    circ = np.outer(np.cos(t), e1) + np.outer(np.sin(t), e2)
    # 대권 평면(원판) — 정사영하면 원점 중심 타원
    x, y, _ = proj(circ)
    ax.fill(x, y, color=GC_COL, alpha=0.13, zorder=2)
    draw3d(circ, GC_COL, 2.5, alpha=0.8)
    la, lo = gc_points(CITIES["인천"], CITIES["뉴욕"])
    P = np.array([to_xyz(u, v) for u, v in zip(la, lo)])
    draw3d(P, GC_COL, 7, z=5)
    # 북위 40° 위선(작은 원)과 그 원판
    r, zz = np.cos(np.radians(40)), np.sin(np.radians(40))
    par = np.stack([r * np.cos(t), r * np.sin(t), np.full_like(t, zz)], 1)
    x, y, _ = proj(par)
    ax.fill(x, y, color=RH_COL, alpha=0.08, zorder=2)
    draw3d(par, RH_COL, 3, ls_front="--")
    # 원판 중심들
    ax.plot(0, 0, "o", color=INK, ms=12, zorder=6)
    ax.text(0.03, -0.07, "지구 중심", fontsize=22, color=INK, zorder=6,
            path_effects=[pe.withStroke(linewidth=5, foreground=SEA)])
    xc, yc, _ = proj(np.array([0, 0, zz]))
    ax.plot(xc, yc, "o", color=RH_COL, ms=9, zorder=6)
    ax.text(xc[0] + 0.03, yc[0] + 0.02, "위선 원의 중심", fontsize=18, color=RH_COL, zorder=6,
            path_effects=[pe.withStroke(linewidth=5, foreground=SEA)])
    for name, p in (("인천", a), ("뉴욕", b)):
        x, y, _ = proj(p)
        city_dot(ax, x[0], y[0], name, dx=0.03, dy=0.04)
    ax.set_xlim(-1.05, 1.05); ax.set_ylim(-1.05, 1.05)
    fig.text(0.6, 0.8, "대권 = 지구 중심을\n지나는 평면이 만든 원", fontsize=40, color=INK, family=SERIF,
             weight="bold", linespacing=1.4)
    fig.text(0.6, 0.57, "파란 원판: 두 도시 + 지구 중심을 지남\n→ 이 원의 짧은 호가 최단 경로", fontsize=24,
             color=GC_COL, linespacing=1.5)
    fig.text(0.6, 0.41, "붉은 점선: 북위 40° 위선\n중심을 안 지나는 작은 원 → 최단 아님", fontsize=24, color=RH_COL,
             linespacing=1.5)
    fig.text(0.6, 0.24, "지구본에 실을 팽팽하게 당기면\n실이 저절로 대권 위에 놓인다", fontsize=24, color="#6d675a",
             linespacing=1.5)
    fig.text(0.6, 0.12, "점선(옅은 선) = 지구 뒤편", fontsize=18, color="#8a836f")
    return save(fig, "m06_great_circle_plane.png")


def compare_card(path):
    fig = fig_paper()
    ax1 = fig.add_axes([0.03, 0.12, 0.45, 0.62])
    ax2 = fig.add_axes([0.52, 0.12, 0.45, 0.62])
    m01_mercator_routes(ax1, fig, compact=True)
    m03_gnomonic(ax2, fig, compact=True)
    fig.text(0.255, 0.77, "메르카토르: 대권이 곡선", ha="center", fontsize=28, color=INK, weight="bold")
    fig.text(0.745, 0.77, "심사도법: 대권이 직선", ha="center", fontsize=28, color=INK, weight="bold")
    fig.text(0.5, 0.88, "직선이냐 곡선이냐는 지도가 정한다", ha="center", fontsize=44, color=INK, family=SERIF,
             weight="bold")
    fig.savefig(path, dpi=DPI, facecolor=PAPER)
    plt.close(fig)


def guesses_card(path):
    fig = fig_paper()
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, 1920); ax.set_ylim(0, 1080); ax.axis("off")
    ax.text(110, 930, "흔한 추측", fontsize=48, color=INK, family=SERIF, weight="bold")
    items = [("① 바람 때문", "영향 있음 (뒤에서)"), ("② 다른 나라 하늘을 피해서", "영향 있음 (뒤에서)"),
             ("③ 지구가 자전해서 휘어 간다", "아님")]
    for i, (q, a) in enumerate(items):
        y = 740 - i * 190
        ax.add_patch(FancyBboxPatch((110, y - 70), 1700, 140, boxstyle="round,pad=6,rounding_size=20",
                                    fc="white", ec=GRID, lw=2))
        ax.text(160, y, q, fontsize=40, color=INK, va="center")
        ax.text(1760, y, a, fontsize=34, va="center", ha="right", weight="bold",
                color=RH_COL if a == "아님" else "#6d675a")
    ax.text(110, 110, "→ 그리고 셋 다 핵심이 아니다", fontsize=36, color=GC_COL, weight="bold")
    fig.savefig(path, dpi=DPI, facecolor=PAPER)
    plt.close(fig)


# ---------------------------------------------------------------- 썸네일
def thumbs():
    # A안: 메르카토르 위 곡선 + "이게 더 짧다"
    fig = plt.figure(figsize=(12.8, 7.2), dpi=100, facecolor=PAPER)
    ax = fig.add_axes([0, 0, 1, 1])
    m01_mercator_routes(ax, fig, compact=True)
    ax.text(205, merc_y(78.5), "이게 더 짧다", fontsize=70, color=GC_COL, ha="center", weight="bold",
            path_effects=[pe.withStroke(linewidth=10, foreground="white")])
    ax.text(205, merc_y(20), "직선이 돌아가는 길?", fontsize=54, color=RH_COL, ha="center", weight="bold",
            path_effects=[pe.withStroke(linewidth=9, foreground="white")])
    fig.savefig(os.path.join(HERE, "thumbnail_a.png"), dpi=100, facecolor=PAPER); plt.close(fig)
    # B안: 두 지도 나란히, 큰 물음표
    fig = plt.figure(figsize=(12.8, 7.2), dpi=100, facecolor=PAPER)
    ax1 = fig.add_axes([0.02, 0.05, 0.47, 0.6]); ax2 = fig.add_axes([0.51, 0.05, 0.47, 0.6])
    m01_mercator_routes(ax1, fig, compact=True)
    m03_gnomonic(ax2, fig, compact=True)
    fig.text(0.5, 0.8, "지도가 거짓말을 한다", ha="center", fontsize=64, color=INK, weight="bold", family=SERIF)
    fig.savefig(os.path.join(HERE, "thumbnail_b.png"), dpi=100, facecolor=PAPER); plt.close(fig)


# ---------------------------------------------------------------- 프리뷰
SCENES = [  # edit-plan.md 와 일치
    ("m01_mercator_routes.png", 35),
    ("card_guesses", 60),
    ("m04_distance_bars.png", 90),
    ("m06_great_circle_plane.png", 90),
    ("m05_mercator_area.png", 80),
    ("m03_gnomonic.png", 70),
    ("m02_globe.png", 70),
    ("card_compare", 35),
]


def build_preview():
    if not shutil.which("ffmpeg"):
        print("ffmpeg 없음: preview.mp4 생략")
        return
    os.makedirs(BUILD, exist_ok=True)
    guesses_card(os.path.join(BUILD, "card_guesses.png"))
    compare_card(os.path.join(BUILD, "card_compare.png"))
    lines = []
    for name, sec in SCENES:
        p = os.path.join(OUT, name) if name.endswith(".png") else os.path.join(BUILD, name + ".png")
        lines += [f"file '{p}'", f"duration {sec}"]
    lines.append(lines[-2])
    lst = os.path.join(BUILD, "list.txt")
    with open(lst, "w") as f:
        f.write("\n".join(lines) + "\n")
    out = os.path.join(HERE, "preview.mp4")
    # 이 영상은 장면마다 천천히 확대(켄 번스) 대신 정지 + 짧은 페이드만
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst,
                    "-vf", "scale=1920:1080,fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast",
                    "-tune", "stillimage", "-crf", "30", "-an", "-movflags", "+faststart", out], check=True)
    shutil.rmtree(BUILD)
    print("preview:", out, os.path.getsize(out) // 1024, "KB")


def main():
    os.makedirs(OUT, exist_ok=True)
    for a, b in ROUTES:
        print(f"{a}-{b}: 대권 {gc_dist(CITIES[a], CITIES[b]):,.0f}km / 항정선 {rhumb_dist(CITIES[a], CITIES[b]):,.0f}km"
              f" / 대권 최고위도 {gc_points(CITIES[a], CITIES[b])[0].max():.1f}°")
    for fn in (m01_mercator_routes, m02_globe, m03_gnomonic, m04_distance_bars, m05_mercator_area,
               m06_great_circle_plane):
        print(fn())
    thumbs()
    if "--preview" in sys.argv:
        build_preview()


if __name__ == "__main__":
    main()
