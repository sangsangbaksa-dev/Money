#!/usr/bin/env python3
"""01-sky-color 시각자료 생성기.

모든 그림은 이 파일 안의 식으로 직접 계산해 그린다(외부 이미지·사진 없음).
  python3 make_visuals.py            # visuals/*.png, thumbnail_a/b.png
  python3 make_visuals.py --preview  # 위 + 무음 애니매틱 preview.mp4 (ffmpeg 필요)

색 계산 방법
  - 태양 스펙트럼: 5778K 흑체 근사
  - 레일리 광학두께: tau(λ) = 0.0088 * λ[µm]^-4.05  (550nm에서 약 0.1)
  - 공기질량: Kasten & Young(1989) 근사식
  - 스펙트럼 → 색: CIE 1931 등색함수의 다중 가우시안 근사(Wyman 외 2013) → sRGB
"""
import os
import shutil
import subprocess
import sys

import numpy as np
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.patches import Circle, FancyArrowPatch, Rectangle, Wedge, FancyBboxPatch

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "visuals")
BUILD = os.path.join(HERE, "_build")  # 프리뷰용 임시 프레임, 끝나면 지움

FONT_R = "/usr/share/fonts/truetype/nanum/NanumSquareRoundR.ttf"
FONT_B = "/usr/share/fonts/truetype/nanum/NanumSquareRoundB.ttf"
for f in (FONT_R, FONT_B):
    if os.path.exists(f):
        font_manager.fontManager.addfont(f)
plt.rcParams["font.family"] = "NanumSquareRound"
plt.rcParams["axes.unicode_minus"] = False

BG = "#0b1020"
FG = "#e8ecf5"
DIM = "#8a93a8"
ACC = "#5cc8ff"
WARM = "#ff9a3c"

W, H, DPI = 19.2, 10.8, 100

# ---------------------------------------------------------------- 물리/색 계산
LAM = np.arange(380.0, 781.0, 1.0)  # nm


def _g(x, mu, s1, s2):
    s = np.where(x < mu, s1, s2)
    return np.exp(-0.5 * ((x - mu) / s) ** 2)


def cmf(lam):
    x = 1.056 * _g(lam, 599.8, 37.9, 31.0) + 0.362 * _g(lam, 442.0, 16.0, 26.7) - 0.065 * _g(lam, 501.1, 20.4, 26.2)
    y = 0.821 * _g(lam, 568.8, 46.9, 40.5) + 0.286 * _g(lam, 530.9, 16.3, 31.1)
    z = 1.217 * _g(lam, 437.0, 11.8, 36.0) + 0.681 * _g(lam, 459.0, 26.0, 13.8)
    return x, y, z


XB, YB, ZB = cmf(LAM)
M_XYZ2RGB = np.array([[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]])


def planck(lam_nm, T=5778.0):
    lam = lam_nm * 1e-9
    h, c, k = 6.626e-34, 2.998e8, 1.381e-23
    return 1.0 / (lam ** 5 * (np.exp(h * c / (lam * k * T)) - 1.0))


SUN = planck(LAM)
SUN = SUN / SUN.max()
TAU = 0.0088 * (LAM / 1000.0) ** -4.05


def airmass(h_deg):
    h = np.maximum(h_deg, 0.0)
    return 1.0 / (np.sin(np.radians(h)) + 0.50572 * (h + 6.07995) ** -1.6364)


def spec_to_rgb(spec, norm="max"):
    X, Y, Z = (np.trapezoid(spec * c, LAM) for c in (XB, YB, ZB))
    rgb = M_XYZ2RGB @ np.array([X, Y, Z])
    rgb = np.clip(rgb, 0, None)
    if norm == "max" and rgb.max() > 0:
        rgb = rgb / rgb.max()
    rgb = np.where(rgb <= 0.0031308, 12.92 * rgb, 1.055 * np.power(rgb, 1 / 2.4) - 0.055)
    return np.clip(rgb, 0, 1)


def sun_color(h):
    return spec_to_rgb(SUN * np.exp(-TAU * airmass(h)))


def sky_color(h):
    # 단일 산란 근사: 해에서 산란 지점까지 감쇠된 빛 × 산란 효율
    spec = SUN * np.exp(-TAU * airmass(h)) * TAU
    return spec_to_rgb(spec)


def wl_color(nm):
    """단색광 표시용 색(파장 → 대략적인 RGB, Bruton 방식 근사)."""
    if nm < 440:
        r, g, b = -(nm - 440) / 60, 0.0, 1.0
    elif nm < 490:
        r, g, b = 0.0, (nm - 440) / 50, 1.0
    elif nm < 510:
        r, g, b = 0.0, 1.0, -(nm - 510) / 20
    elif nm < 580:
        r, g, b = (nm - 510) / 70, 1.0, 0.0
    elif nm < 645:
        r, g, b = 1.0, -(nm - 645) / 65, 0.0
    else:
        r, g, b = 1.0, 0.0, 0.0
    f = 1.0
    if nm < 420:
        f = 0.3 + 0.7 * (nm - 380) / 40
    elif nm > 700:
        f = 0.3 + 0.7 * (780 - nm) / 80
    return np.clip(np.array([r, g, b]) * f, 0, 1) ** 0.8


# ---------------------------------------------------------------- 공통
def new_fig(bg=BG):
    fig = plt.figure(figsize=(W, H), dpi=DPI, facecolor=bg)
    return fig


def save(fig, name, folder=OUT):
    path = os.path.join(folder, name)
    fig.savefig(path, dpi=DPI, facecolor=fig.get_facecolor())
    plt.close(fig)
    return path


def style_ax(ax):
    ax.set_facecolor(BG)
    for s in ax.spines.values():
        s.set_color(DIM)
    ax.tick_params(colors=DIM, labelsize=16)
    ax.xaxis.label.set_color(FG)
    ax.yaxis.label.set_color(FG)


def gradient(ax, top, bottom, extent):
    n = 256
    t = np.linspace(0, 1, n)[:, None, None]
    img = (1 - t) * np.array(top)[None, None, :] + t * np.array(bottom)[None, None, :]
    img = np.repeat(img, 2, axis=1)
    xl, yl, asp = ax.get_xlim(), ax.get_ylim(), ax.get_aspect()
    ax.imshow(img, extent=extent, aspect="auto", zorder=0, origin="upper")
    ax.set_xlim(*sorted(xl)); ax.set_ylim(*sorted(yl)); ax.set_aspect(asp)


# ---------------------------------------------------------------- 그림들
def s01_question():
    fig = new_fig()
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, 1920); ax.set_ylim(0, 1080); ax.axis("off")
    day_top, day_bot = sky_color(60) * 0.75, np.clip(sky_color(60) * 0.6 + 0.4, 0, 1)
    eve_top, eve_bot = np.array([0.16, 0.13, 0.32]), sun_color(1.0)
    gradient(ax, day_top, day_bot, (0, 960, 0, 1080))
    gradient(ax, eve_top, eve_bot, (960, 1920, 0, 1080))
    ax.add_patch(Circle((700, 820), 70, color=sun_color(60), zorder=2))
    ax.add_patch(Wedge((1500, 150), 120, 0, 180, color=sun_color(1.0), zorder=2))
    ax.add_patch(Rectangle((960, 0), 960, 150, color="#1a0f1a", zorder=3))
    ax.add_patch(Rectangle((0, 0), 960, 150, color="#1c2a1c", zorder=3))
    ax.text(480, 260, "낮 12시", fontsize=44, color="white", ha="center", weight="bold", zorder=4)
    ax.text(1440, 260, "오후 6시", fontsize=44, color="white", ha="center", weight="bold", zorder=4)
    ax.text(960, 560, "?", fontsize=260, color="white", ha="center", va="center", weight="bold", zorder=5,
            alpha=0.92)
    ax.text(960, 960, "같은 해, 같은 공기, 다른 색", fontsize=40, color="white", ha="center", zorder=5,
            bbox=dict(boxstyle="round,pad=0.5", fc=(0, 0, 0, 0.35), ec="none"))
    return save(fig, "s01_question.png")


def s02_experiment():
    fig = new_fig()
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, 1920); ax.set_ylim(0, 1080); ax.axis("off")
    ax.text(80, 980, "집에서 하는 실험: 우유 몇 방울 + 손전등", fontsize=46, color=FG, weight="bold")
    # 수조(컵을 옆으로 눕힌 모습)
    tank = FancyBboxPatch((520, 380), 900, 300, boxstyle="round,pad=6,rounding_size=30",
                          fc="#9fd6ff", ec="white", lw=3, alpha=0.18)
    ax.add_patch(tank)
    # 빛줄기: 들어갈수록 파랑이 빠지는 색
    xs = np.linspace(530, 1410, 220)
    for i, x in enumerate(xs[:-1]):
        frac = i / len(xs)
        col = spec_to_rgb(SUN * np.exp(-TAU * 40 * frac))
        ax.add_patch(Rectangle((x, 500), xs[1] - xs[0] + 1, 60, color=col, alpha=0.9, lw=0))
    # 옆으로 새는 푸른 산란광
    for x in np.linspace(600, 1250, 8):
        a = FancyArrowPatch((x, 565), (x - 40, 760), arrowstyle="-|>", mutation_scale=22,
                            color=ACC, lw=2.5, alpha=0.85)
        ax.add_patch(a)
    # 손전등
    ax.add_patch(FancyBboxPatch((250, 495), 240, 70, boxstyle="round,pad=4", fc="#555b6e", ec="white", lw=2))
    ax.add_patch(Rectangle((480, 485), 30, 90, color="#c9ccd6"))
    ax.text(370, 440, "손전등", fontsize=30, color=FG, ha="center")
    # 눈 두 개
    def eye(x, y, label, col):
        ax.add_patch(Circle((x, y), 34, fc="white", ec=col, lw=4))
        ax.add_patch(Circle((x, y), 14, fc="#222"))
        ax.text(x, y - 85, label, fontsize=30, color=col, ha="center", weight="bold")
    eye(800, 860, "", ACC)
    ax.text(990, 860, "옆에서 보면 → 푸르스름", fontsize=34, color=ACC, va="center", weight="bold")
    eye(1580, 530, "", WARM)
    ax.text(1580, 420, "끝에서 보면\n→ 주황빛", fontsize=34, color=WARM, ha="center", va="top", weight="bold")
    ax.add_patch(FancyArrowPatch((1420, 530), (1535, 530), arrowstyle="-|>", mutation_scale=30, color=WARM, lw=4))
    # 단계
    steps = ["① 투명한 컵(페트병)에 물 가득", "② 우유 몇 방울만, 살짝 흐릴 정도", "③ 불 끄고 한쪽 끝에서 비추기"]
    for i, s in enumerate(steps):
        ax.text(90, 300 - i * 70, s, fontsize=30, color=FG)
    ax.text(1830, 120, "옆 = 낮 하늘   /   끝 = 노을 속 해", fontsize=30, color=DIM, ha="right")
    return save(fig, "s02_experiment.png")


def s03_rayleigh_curve():
    fig = new_fig()
    ax = fig.add_axes([0.08, 0.14, 0.86, 0.68])
    style_ax(ax)
    lam = np.arange(400, 701, 10)
    rel = (550.0 / lam) ** 4
    for l, r in zip(lam, rel):
        ax.bar(l, r, width=8.5, color=wl_color(l), edgecolor="none")
    lc = np.linspace(400, 700, 300)
    ax.plot(lc, (550 / lc) ** 4, color="white", lw=3)
    for l, lab in ((450, "파랑 450nm"), (700, "빨강 700nm")):
        r = (550 / l) ** 4
        ax.plot(l, r, "o", ms=22, mfc="none", mec="white", mew=3)
        ax.annotate(lab, (l, r), xytext=(l + 25, r + 0.45) if l == 450 else (l - 60, r + 0.9), color=FG, fontsize=26,
                    arrowprops=dict(arrowstyle="-", color=DIM))
    ratio = (700 / 450) ** 4
    ax.text(560, 2.55, f"(700 ÷ 450)⁴ = 약 {ratio:.1f}배", fontsize=44, color=ACC, weight="bold")
    ax.set_xlabel("빛의 파장 (nm)", fontsize=24)
    ax.set_ylabel("흩어지는 정도 (550nm = 1)", fontsize=24)
    ax.set_xlim(390, 710); ax.set_ylim(0, 3.6)
    fig.text(0.08, 0.89, "레일리 산란: 산란 세기 ∝ 1 / 파장⁴", fontsize=46, color=FG, weight="bold")
    return save(fig, "s03_rayleigh_curve.png")


def s04_path_length():
    fig = new_fig()
    ax = fig.add_axes([0.0, 0.0, 0.55, 1.0])
    ax.set_xlim(-1.25, 1.25); ax.set_ylim(-0.95, 1.45); ax.set_aspect("equal"); ax.axis("off")
    ax.set_facecolor(BG)
    R, A = 0.8, 0.14  # 대기 두께는 보기 좋게 과장
    ax.add_patch(Circle((0, 0), R + A, color="#2b5a9a", alpha=0.45))
    ax.add_patch(Circle((0, 0), R, color="#1b2b1f"))
    obs = np.array([0, R])
    ax.add_patch(Circle(obs, 0.025, color="white", zorder=5))
    ax.text(0.03, R - 0.09, "관찰자", color=FG, fontsize=22)
    # 한낮: 위에서
    ax.add_patch(FancyArrowPatch((0, R + A + 0.35), obs + [0, 0.03], arrowstyle="-|>", mutation_scale=28,
                                 color=sun_color(90), lw=4))
    ax.text(0.05, R + A + 0.28, "한낮: 짧은 길", color=sun_color(90), fontsize=26, weight="bold")
    # 저녁: 수평
    L = np.sqrt((R + A) ** 2 - R ** 2)
    ax.add_patch(FancyArrowPatch((-L - 0.35, R), obs - [0.03, 0], arrowstyle="-|>", mutation_scale=28,
                                 color=sun_color(1), lw=4))
    ax.text(-1.2, R + 0.06, "해 질 녘: 긴 길", color=sun_color(1), fontsize=26, weight="bold")
    ax.text(0, -0.2, "※ 대기 두께는\n보기 쉽게 과장", color=DIM, fontsize=20, ha="center")
    # 오른쪽: 공기질량 그래프
    ax2 = fig.add_axes([0.62, 0.16, 0.34, 0.62])
    style_ax(ax2)
    h = np.linspace(0, 90, 400)
    m = airmass(h)
    ax2.plot(h, m, color=WARM, lw=4)
    ax2.set_xlabel("태양 고도 (도)", fontsize=22)
    ax2.set_ylabel("통과하는 공기 양 (머리 위 = 1)", fontsize=22, labelpad=14)
    ax2.set_xlim(90, 0)
    ax2.set_ylim(0, 42)
    for hh in (90, 30, 10, 0):
        ax2.plot(hh, airmass(hh), "o", color="white", ms=10)
        ax2.annotate(f"{airmass(hh):.0f}배" if hh < 30 else f"{airmass(hh):.1f}배", (hh, airmass(hh)),
                     xytext=(hh + (14 if hh < 5 else (8 if hh < 20 else -2)), airmass(hh) - (2 if hh < 5 else -3)), color=FG, fontsize=22)
    fig.text(0.6, 0.86, "노을 = 빛이 지나온 거리의 문제", fontsize=40, color=FG, weight="bold")
    return save(fig, "s04_path_length.png")


def s05_why_not_violet():
    fig = new_fig()
    surface_sun = SUN * np.exp(-TAU * 1.5)
    scat = TAU / TAU.max()
    eye = YB / YB.max()
    prod = surface_sun * scat
    panels = [
        (surface_sun / surface_sun.max(), "① 지표에 닿는 햇빛 (근사)", "보라 쪽은 원래 적다"),
        (scat, "② 공기 분자의 산란 효율", "보라가 가장 잘 흩어진다"),
        (eye, "③ 사람 눈의 밝기 감도", "보라에는 둔하다"),
    ]
    for i, (y, title, note) in enumerate(panels):
        ax = fig.add_axes([0.07, 0.69 - i * 0.24, 0.58, 0.17])
        style_ax(ax)
        for l in range(380, 781, 6):
            ax.axvspan(l, l + 6, ymax=0.06, color=wl_color(l + 3), lw=0)
        ax.fill_between(LAM, 0, y, color=ACC, alpha=0.35)
        ax.plot(LAM, y, color=FG, lw=2.5)
        ax.set_xlim(380, 780); ax.set_ylim(0, 1.1); ax.set_yticks([])
        if i < 2:
            ax.set_xticklabels([])
        ax.set_title(title, loc="left", color=FG, fontsize=24, weight="bold", pad=8)
        ax.set_title(note, loc="right", color=DIM, fontsize=20, pad=8)
    fig.axes[-1].set_xlabel("파장 (nm)", fontsize=20)
    # 결과
    axr = fig.add_axes([0.71, 0.2, 0.25, 0.58])
    axr.axis("off")
    axr.set_xlim(0, 1); axr.set_ylim(0, 1)
    axr.text(0.5, 0.95, "①×② 를 눈이 읽으면", color=FG, fontsize=28, ha="center", weight="bold")
    axr.add_patch(FancyBboxPatch((0.1, 0.3), 0.8, 0.5, boxstyle="round,pad=0.02",
                                 fc=spec_to_rgb(prod), ec="white", lw=3))
    axr.text(0.5, 0.18, "보라가 아니라 '하늘색'", color=ACC, fontsize=30, ha="center", weight="bold")
    axr.text(0.5, 0.06, "(이 그림의 색도 직접 계산한 값)", color=DIM, fontsize=18, ha="center")
    fig.text(0.07, 0.92, "그런데 왜 보라색 하늘이 아닐까?", fontsize=44, color=FG, weight="bold")
    return save(fig, "s05_why_not_violet.png")


def s06_particle_size():
    fig = new_fig()
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, 1920); ax.set_ylim(0, 1080); ax.axis("off")
    ax.text(960, 980, "알갱이 크기가 색을 정한다", fontsize=48, color=FG, ha="center", weight="bold")
    rng = np.random.default_rng(3)
    # 왼쪽: 작은 분자
    cx, cy = 480, 560
    ax.add_patch(Circle((cx, cy), 18, color=FG))
    ax.add_patch(FancyArrowPatch((cx - 380, cy), (cx - 30, cy), arrowstyle="-|>", mutation_scale=30, color="white", lw=5))
    for ang in np.linspace(0, 2 * np.pi, 9)[:-1]:
        ax.add_patch(FancyArrowPatch((cx, cy), (cx + 200 * np.cos(ang), cy + 200 * np.sin(ang)),
                                     arrowstyle="-|>", mutation_scale=22, color=ACC, lw=3))
    ax.add_patch(FancyArrowPatch((cx + 30, cy), (cx + 380, cy), arrowstyle="-|>", mutation_scale=30, color=WARM, lw=4))
    ax.text(cx, 260, "공기 분자 (파장보다 훨씬 작음)", fontsize=30, color=FG, ha="center")
    ax.text(cx, 200, "→ 파랑을 골라서 사방으로", fontsize=30, color=ACC, ha="center", weight="bold")
    # 오른쪽: 큰 물방울
    cx = 1440
    ax.add_patch(Circle((cx, cy), 110, color="#cfe8ff", alpha=0.85))
    ax.add_patch(FancyArrowPatch((cx - 420, cy), (cx - 120, cy), arrowstyle="-|>", mutation_scale=30, color="white", lw=5))
    for ang in np.linspace(-0.7, 0.7, 7):
        ax.add_patch(FancyArrowPatch((cx + 110 * np.cos(ang), cy + 110 * np.sin(ang)),
                                     (cx + 330 * np.cos(ang), cy + 330 * np.sin(ang)),
                                     arrowstyle="-|>", mutation_scale=22, color="white", lw=3))
    ax.text(cx, 260, "구름 물방울·미세먼지 (파장과 비슷하거나 큼)", fontsize=30, color=FG, ha="center")
    ax.text(cx, 200, "→ 모든 색을 비슷하게 = 흰색", fontsize=30, color="white", ha="center", weight="bold")
    ax.plot([960, 960], [150, 880], color=DIM, lw=2, ls="--")
    return save(fig, "s06_particle_size.png")


def anim_frame(h, path):
    fig = new_fig()
    ax = fig.add_axes([0.03, 0.08, 0.52, 0.84])
    ax.set_xlim(-1.15, 1.15); ax.set_ylim(-0.15, 1.2); ax.set_aspect("equal"); ax.axis("off")
    sky = sky_color(h)
    bright = 0.25 + 0.75 * np.clip(np.sin(np.radians(max(h, 0))) * 2.2, 0, 1)
    gradient(ax, sky * bright * 0.8, np.clip(0.55 * sky * bright + 0.45 * sun_color(h) * bright, 0, 1),
             (-1.15, 1.15, 0, 1.2))
    ax.add_patch(Rectangle((-1.15, -0.15), 2.3, 0.15, color="#141a14"))
    ax.add_patch(Wedge((0, 0), 1.0, 0, 180, fill=False, ec=(1, 1, 1, 0.35), lw=2, ls="--"))
    sx, sy = -np.cos(np.radians(h)), np.sin(np.radians(h))
    ax.add_patch(Circle((sx, sy), 0.07, color=sun_color(h), zorder=3))
    ax.text(0, -0.1, f"태양 고도 {h:4.1f}°", color="white", fontsize=30, ha="center", va="center", weight="bold")
    # 오른쪽 견본
    axr = fig.add_axes([0.6, 0.1, 0.36, 0.8])
    axr.set_xlim(0, 1); axr.set_ylim(0, 1); axr.axis("off")
    axr.text(0.0, 0.95, "레일리 산란 식으로 계산한 색", color=FG, fontsize=30, weight="bold")
    axr.add_patch(FancyBboxPatch((0.02, 0.5), 0.42, 0.34, boxstyle="round,pad=0.01", fc=sun_color(h), ec="white"))
    axr.add_patch(FancyBboxPatch((0.54, 0.5), 0.42, 0.34, boxstyle="round,pad=0.01", fc=sky_color(h), ec="white"))
    axr.text(0.23, 0.43, "해의 색", color=FG, fontsize=26, ha="center")
    axr.text(0.75, 0.43, "해 주변 하늘의 색", color=FG, fontsize=26, ha="center")
    axr.text(0.0, 0.25, f"공기 통과량: 머리 위의 {airmass(h):.1f}배", color=WARM, fontsize=28)
    axr.text(0.0, 0.12, "※ 먼지·수증기·오존은 넣지 않은 단순 모델", color=DIM, fontsize=20)
    fig.savefig(path, dpi=DPI, facecolor=BG)
    plt.close(fig)


# ---------------------------------------------------------------- 썸네일 (1280x720)
def thumbs():
    # A안: 반으로 갈린 하늘 + 큰 글씨
    fig = plt.figure(figsize=(12.8, 7.2), dpi=100)
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, 1280); ax.set_ylim(0, 720); ax.axis("off")
    gradient(ax, sky_color(60) * 0.7, np.clip(sky_color(60) * 0.5 + 0.5, 0, 1), (0, 640, 0, 720))
    gradient(ax, np.array([0.18, 0.1, 0.3]), sun_color(0.5), (640, 1280, 0, 720))
    ax.add_patch(Wedge((960, 0), 130, 0, 180, color=sun_color(0.5)))
    ax.text(640, 470, "파랑 → 빨강", fontsize=96, color="white", ha="center", va="center", weight="bold",
            path_effects=[matplotlib.patheffects.withStroke(linewidth=10, foreground="black")])
    ax.text(640, 290, "같은 하늘인데 왜?", fontsize=64, color="#ffe14d", ha="center", va="center", weight="bold",
            path_effects=[matplotlib.patheffects.withStroke(linewidth=8, foreground="black")])
    fig.savefig(os.path.join(HERE, "thumbnail_a.png"), dpi=100); plt.close(fig)
    # B안: 컵 실험 클로즈업 느낌
    fig = plt.figure(figsize=(12.8, 7.2), dpi=100, facecolor="#05070d")
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, 1280); ax.set_ylim(0, 720); ax.axis("off")
    ax.set_facecolor("#05070d")
    xs = np.linspace(80, 1200, 300)
    for i, x in enumerate(xs[:-1]):
        col = spec_to_rgb(SUN * np.exp(-TAU * 45 * i / len(xs)))
        ax.add_patch(Rectangle((x, 300), xs[1] - xs[0] + 1, 110, color=col, lw=0))
        ax.add_patch(Rectangle((x, 410), xs[1] - xs[0] + 1, 90, color=ACC, alpha=0.25 * (1 - i / len(xs)), lw=0))
    ax.text(640, 610, "우유 한 방울로 만든 노을", fontsize=70, color="white", ha="center", weight="bold",
            path_effects=[matplotlib.patheffects.withStroke(linewidth=8, foreground="black")])
    ax.text(640, 150, "옆은 파랗고, 끝은 주황", fontsize=54, color="#ffe14d", ha="center", weight="bold")
    fig.savefig(os.path.join(HERE, "thumbnail_b.png"), dpi=100); plt.close(fig)


import matplotlib.patheffects  # noqa: E402


# ---------------------------------------------------------------- 프리뷰
def text_card(path, lines, sub=None, strike=False):
    fig = new_fig()
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, 1920); ax.set_ylim(0, 1080); ax.axis("off")
    for i, ln in enumerate(lines):
        y = 600 - i * 120 + (len(lines) - 1) * 60
        t = ax.text(960, y, ln, fontsize=60, color=FG, ha="center", va="center", weight="bold")
    if strike:
        ax.plot([560, 1360], [420, 700], color="#ff4d4d", lw=14)
        ax.plot([560, 1360], [700, 420], color="#ff4d4d", lw=14)
    if sub:
        ax.text(960, 180, sub, fontsize=34, color=DIM, ha="center")
    fig.savefig(path, dpi=DPI, facecolor=BG); plt.close(fig)


# edit-plan.md 의 장면 길이(초)와 반드시 일치시킬 것
SCENES = [
    ("s01_question.png", 30),
    ("card_myth", 40),
    ("s02_experiment.png", 100),
    ("s03_rayleigh_curve.png", 90),
    ("s05_why_not_violet.png", 70),
    ("s04_path_length.png", 80),
    ("anim_sunset", 50),
    ("s06_particle_size.png", 35),
    ("card_summary", 25),
]


def build_preview():
    if not shutil.which("ffmpeg"):
        print("ffmpeg 없음: preview.mp4 생략")
        return
    os.makedirs(BUILD, exist_ok=True)
    text_card(os.path.join(BUILD, "card_myth.png"), ["“바다가 비쳐서 파랗다?”"], sub="→ 아닙니다. 사막 위 하늘도 파랗습니다", strike=True)
    text_card(os.path.join(BUILD, "card_summary.png"),
              ["작은 분자는 파랑을 더 잘 흩는다 → 파란 하늘",
               "빛이 길게 지나오면 파랑을 잃는다 → 붉은 노을",
               "다음 편: 비행기는 왜 휘어서 날까"])
    lines = []
    for name, sec in SCENES:
        if name == "anim_sunset":
            hs = np.concatenate([np.linspace(60, 10, 40), np.linspace(10, 0, 40)])
            per = sec / len(hs)
            for i, h in enumerate(hs):
                p = os.path.join(BUILD, f"anim_{i:03d}.png")
                anim_frame(float(h), p)
                lines += [f"file '{p}'", f"duration {per:.4f}"]
        else:
            p = os.path.join(OUT, name) if name.endswith(".png") else os.path.join(BUILD, name + ".png")
            lines += [f"file '{p}'", f"duration {sec}"]
    lines.append(lines[-2])  # concat demuxer: 마지막 파일 한 번 더
    lst = os.path.join(BUILD, "list.txt")
    with open(lst, "w") as f:
        f.write("\n".join(lines) + "\n")
    out = os.path.join(HERE, "preview.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst,
                    "-vf", "scale=1920:1080,fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast",
                    "-tune", "stillimage", "-crf", "30", "-an", "-movflags", "+faststart", out], check=True)
    shutil.rmtree(BUILD)
    print("preview:", out, os.path.getsize(out) // 1024, "KB")


def main():
    os.makedirs(OUT, exist_ok=True)
    for fn in (s01_question, s02_experiment, s03_rayleigh_curve, s04_path_length, s05_why_not_violet,
               s06_particle_size):
        print(fn())
    thumbs()
    if "--preview" in sys.argv:
        build_preview()


if __name__ == "__main__":
    main()
