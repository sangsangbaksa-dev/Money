#!/usr/bin/env python3
"""03-qwerty 시각자료 생성기.

연표·배열 도식·판정 카드를 모두 이 파일에서 직접 그린다(사진·초상·외부 이미지 없음).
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
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch, Circle, Rectangle

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "visuals")
BUILD = os.path.join(HERE, "_build")

for f in ("NanumGothicCoding.ttf", "NanumGothicCodingBold.ttf", "NanumMyeongjo.ttf", "NanumMyeongjoBold.ttf",
          "NanumGothic.ttf", "NanumGothicBold.ttf"):
    p = "/usr/share/fonts/truetype/nanum/" + f
    if os.path.exists(p):
        font_manager.fontManager.addfont(p)
plt.rcParams["font.family"] = "NanumGothicCoding"   # 타자기 느낌의 고정폭
plt.rcParams["axes.unicode_minus"] = False
SERIF = "NanumMyeongjo"

BG = "#fbfbf8"
INK = "#151515"
MID = "#6b6b6b"
LINE = "#c9c9c2"
ACC = "#d99a00"      # 겨자색 하나만 강조색으로
RED = "#b3261e"
GREEN = "#2e7d32"

W, H, DPI = 19.2, 10.8, 100

# 영어 문자 빈도(%) — 널리 쓰이는 근사표
FREQ = {'e': 12.70, 't': 9.06, 'a': 8.17, 'o': 7.51, 'i': 6.97, 'n': 6.75, 's': 6.33, 'h': 6.09, 'r': 5.99,
        'd': 4.25, 'l': 4.03, 'c': 2.78, 'u': 2.76, 'm': 2.41, 'w': 2.36, 'f': 2.23, 'g': 2.02, 'y': 1.97,
        'p': 1.93, 'b': 1.29, 'v': 0.98, 'k': 0.77, 'j': 0.15, 'x': 0.15, 'q': 0.10, 'z': 0.07}


def canvas(bg=BG):
    fig = plt.figure(figsize=(W, H), dpi=DPI, facecolor=bg)
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, 1920); ax.set_ylim(0, 1080); ax.axis("off")
    return fig, ax


def save(fig, name, folder=OUT):
    p = os.path.join(folder, name)
    fig.savefig(p, dpi=DPI, facecolor=fig.get_facecolor())
    plt.close(fig)
    return p


def heading(ax, text, sub=None):
    ax.text(90, 985, text, fontsize=46, color=INK, family=SERIF, weight="bold", va="center")
    ax.plot([90, 1830], [935, 935], color=INK, lw=2)
    if sub:
        ax.text(90, 900, sub, fontsize=22, color=MID, va="center")


def key(ax, x, y, ch, s=78, fc="white", ec=INK, tc=INK, fs=34, lw=2.2):
    ax.add_patch(FancyBboxPatch((x, y), s, s, boxstyle="round,pad=2,rounding_size=10", fc=fc, ec=ec, lw=lw))
    ax.text(x + s / 2, y + s / 2, ch, ha="center", va="center", fontsize=fs, color=tc, weight="bold")


# ---------------------------------------------------------------- 그림들
EVENTS = [
    (1868, "숄스 등 타자기 특허\n(피아노식 2열, 알파벳순에 가까움)", "up"),
    (1873, "레밍턴과 생산 계약", "down"),
    (1874, "첫 판매 모델\n(QWE.TY…, R은 맨 아랫줄)", "up"),
    (1878, "오늘과 거의 같은 배열\n+ 대소문자 시프트 모델", "down"),
    (1893, "대형 제조사 연합\n(유니언 타자기 회사)\nQWERTY 표준화", "up"),
    (1936, "드보락 배열 특허", "down"),
    (1944, "미 해군 연구\n(드보락 관여 논란)", "up"),
    (1956, "미 정부 연구:\n재훈련 이득 없음", "down"),
    (1985, "폴 데이비드\n'경로 의존성' 논문", "up"),
    (1990, "리보위츠·마골리스\n'열쇠의 우화' 반론", "down"),
    (2011, "야스오카 연구팀\n전신 기사 가설", "up"),
]


def _track(ax, events, y0, x0=360, x1=1680, highlight=None):
    xs = np.linspace(x0, x1, len(events))
    ax.plot([x0 - 80, x1 + 80], [y0, y0], color=INK, lw=4)
    for k, ((yr, label, _), x) in enumerate(zip(events, xs)):
        hi = highlight is not None and yr == highlight
        col = ACC if hi else INK
        sgn = 1 if k % 2 == 0 else -1
        ax.plot([x, x], [y0, y0 + sgn * 45], color=col, lw=2)
        ax.add_patch(Circle((x, y0), 11, fc=ACC if hi else BG, ec=col, lw=3, zorder=3))
        ax.text(x, y0 + sgn * 55, str(yr), ha="center", va="bottom" if sgn > 0 else "top", fontsize=28,
                color=col, weight="bold")
        ax.text(x, y0 + sgn * 100, label, ha="center", va="bottom" if sgn > 0 else "top", fontsize=18,
                color=col, linespacing=1.35)


def t01_timeline(highlight=None):
    fig, ax = canvas()
    heading(ax, "QWERTY 연표", "간격은 연도에 비례하지 않음 · 위: 배열이 만들어진 시기 / 아래: 바꾸려는 시도와 논쟁")
    ax.text(90, 640, "탄생기", fontsize=30, color=MID, family=SERIF, weight="bold", va="center")
    _track(ax, EVENTS[:5], 640, highlight=highlight)
    ax.text(90, 290, "논쟁기", fontsize=30, color=MID, family=SERIF, weight="bold", va="center")
    _track(ax, EVENTS[5:], 290, highlight=highlight)
    ax.text(90, 50, "※ 연도는 특허·출시·발표 기준. 인물 사진 대신 이름만 표기", fontsize=18, color=MID)
    return fig


LAYOUT_1868 = ["NOPQRSTUVWXYZ", "ABCDEFGHIJKLM"]          # 숫자·기호 생략한 개략
LAYOUT_1874 = ["23456789-,", "QWE.TYIUOP", "ZSDFGHJKLM", "AX&CVBN?;R"]
LAYOUT_NOW = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"]


def t02_layout_evolution():
    fig, ax = canvas()
    heading(ax, "배열은 이렇게 바뀌었다", "개략도: 1868·1874년형은 Yasuoka & Yasuoka(2011) 등 문헌 기반 재구성, 세부 기호는 단순화")
    # 1868 — 피아노식 두 줄
    ax.text(90, 820, "1868 특허", fontsize=30, weight="bold", color=INK)
    ax.text(90, 780, "피아노 건반식 2열", fontsize=18, color=MID)
    for r, row in enumerate(LAYOUT_1868):
        for i, ch in enumerate(row):
            x = 420 + i * 62 + (31 if r == 0 else 0)
            y = 800 - r * 64
            ax.add_patch(Rectangle((x, y), 56, 56, fc="white" if r else "#efefea", ec=INK, lw=1.6))
            ax.text(x + 28, y + 28, ch, ha="center", va="center", fontsize=24, weight="bold")
    ax.text(1280, 770, "← 알파벳 순서에 가깝다", fontsize=26, color=ACC, weight="bold")
    # 1874
    ax.text(90, 610, "1874 첫 판매형", fontsize=30, weight="bold", color=INK)
    ax.text(90, 570, "대문자만, 4줄", fontsize=18, color=MID)
    for r, row in enumerate(LAYOUT_1874):
        for i, ch in enumerate(row):
            x = 420 + i * 66 + r * 22
            y = 600 - r * 62
            hl = (ch == "R" and r == 3) or ch == "."
            key(ax, x, y - 20, ch, s=56, fs=22, fc="#fff3cf" if hl else "white", ec=ACC if hl else INK)
    ax.text(1180, 440, "R이 맨 아랫줄,\n윗줄엔 R 대신 '.'", fontsize=24, color=ACC, weight="bold", linespacing=1.4)
    # 현재
    ax.text(90, 300, "오늘", fontsize=30, weight="bold", color=INK)
    ax.text(90, 260, "1878년 무렵 거의 이 모양", fontsize=18, color=MID)
    for r, row in enumerate(LAYOUT_NOW):
        for i, ch in enumerate(row):
            x = 420 + i * 70 + r * 24
            y = 270 - r * 68
            hl = r == 0 and i < 6
            key(ax, x, y, ch, s=60, fs=24, fc="#fff3cf" if hl else "white", ec=ACC if hl else INK)
    return fig


MYTHS = [
    ("① 엉킴 방지", "자주 붙는 글자를 떨어뜨려\n활자대 엉킴을 줄였다", "부분적으로 맞음\n(논쟁 중)", ACC),
    ("② 일부러 느리게", "빨리 못 치게 하려고\n불편하게 만들었다", "근거 없음", RED),
    ("③ TYPEWRITER 자랑", "판매원이 윗줄만으로\n이 단어를 치려고", "의도는\n확인 안 됨", MID),
    ("④ 전신 기사 영향", "모스 부호 받아쓰기에\n맞춰 조정되었다", "유력한 가설\n(확정 아님)", GREEN),
]


def t03_myth_check(stamps=True):
    fig, ax = canvas()
    heading(ax, "통설 4개, 판정", "판정 기준: 당시 기록·연구로 뒷받침되는가")
    for i, (t, d, v, c) in enumerate(MYTHS):
        x = 90 + i * 445
        ax.add_patch(FancyBboxPatch((x, 150), 400, 680, boxstyle="round,pad=4,rounding_size=18", fc="white",
                                    ec=INK, lw=2.5))
        ax.text(x + 200, 770, t, ha="center", fontsize=30, weight="bold", color=INK)
        ax.plot([x + 30, x + 370], [735, 735], color=LINE, lw=2)
        ax.text(x + 200, 640, d, ha="center", va="center", fontsize=22, color=INK, linespacing=1.5)
        if stamps:
            ax.add_patch(FancyBboxPatch((x + 45, 250), 310, 190, boxstyle="round,pad=4,rounding_size=12",
                                        fc="none", ec=c, lw=6))
            ax.text(x + 200, 345, v, ha="center", va="center", fontsize=25, color=c, weight="bold",
                    rotation=-4, linespacing=1.3)
        else:
            ax.text(x + 200, 345, "판정 대기", ha="center", va="center", fontsize=26, color=LINE)
    return fig


def t04_typebar_basket():
    fig, ax = canvas()
    heading(ax, "활자대 바구니: 엉킴은 어디서 생기나", "초기 타자기 개략도(실측 아님)")
    cx, cy = 700, 300   # 때리는 점
    ax.add_patch(Circle((cx, cy), 14, fc=ACC, ec=INK, zorder=5))
    ax.text(cx, cy - 55, "모든 활자대가 때리는 한 점", ha="center", fontsize=22, color=INK)
    n = 21
    angs = np.linspace(np.radians(200), np.radians(340), n)
    R = 470
    for k, a in enumerate(angs):
        x0, y0 = cx + R * np.cos(a) * 1.0, cy + R * np.sin(a) * -1.0 + 0
        # 반원은 위쪽으로 펼쳐 보이게(정면도 개념)
        x0, y0 = cx + R * np.cos(a), cy - R * np.sin(a) * 0.9
        hl = k in (10, 11)
        ax.plot([x0, cx + (x0 - cx) * 0.1], [y0, cy + (y0 - cy) * 0.1], color=RED if hl else INK,
                lw=6 if hl else 3, solid_capstyle="round", alpha=1 if hl else 0.75)
        ax.add_patch(Rectangle((x0 - 12, y0 - 12), 24, 24, fc=RED if hl else "white", ec=INK, lw=1.5, zorder=4))
    ax.annotate("이웃한 활자대 두 개를\n빠르게 연달아 치면\n중간에서 걸린다", xy=(cx + 10, cy + 200), xytext=(1150, 620),
                fontsize=26, color=RED, weight="bold", linespacing=1.4,
                arrowprops=dict(arrowstyle="-|>", color=RED, lw=3))
    ax.text(1150, 420, "주의: 기계 안에서 이웃한 것 ≠\n키보드 위에서 이웃한 것", fontsize=24, color=INK,
            linespacing=1.5)
    ax.text(1150, 300, "초기 숄스 타자기는 종이 아랫면을 때리는\n방식이라 쓴 글자를 바로 보기 어려웠다", fontsize=20,
            color=MID, linespacing=1.5)
    return fig


def row_share(rows):
    tot = sum(FREQ.values())
    return [sum(FREQ[c] for c in r) / tot * 100 for r in rows]


def t05_home_row():
    q = row_share(["qwertyuiop", "asdfghjkl", "zxcvbnm"])
    d = row_share(["pyfgcrl", "aoeuidhtns", "qjkxbmwvz"])
    fig = plt.figure(figsize=(W, H), dpi=DPI, facecolor=BG)
    axh = fig.add_axes([0, 0, 1, 1]); axh.set_xlim(0, 1920); axh.set_ylim(0, 1080); axh.axis("off")
    heading(axh, "가운데 줄에서 치는 글자 비율", "영어 문자 빈도표(근사)로 직접 계산 · 실제 타자 속도와는 별개")
    ax = fig.add_axes([0.1, 0.12, 0.62, 0.66])
    ax.set_facecolor(BG)
    labels = ["윗줄", "가운데 줄", "아랫줄"]
    x = np.arange(3)
    b1 = ax.bar(x - 0.2, q, 0.38, color="white", edgecolor=INK, lw=2.5, label="QWERTY", hatch="//")
    b2 = ax.bar(x + 0.2, d, 0.38, color=ACC, edgecolor=INK, lw=2.5, label="드보락")
    for bars in (b1, b2):
        for b in bars:
            ax.text(b.get_x() + b.get_width() / 2, b.get_height() + 1.5, f"{b.get_height():.0f}%", ha="center",
                    fontsize=24, weight="bold")
    ax.set_xticks(x); ax.set_xticklabels(labels, fontsize=24)
    ax.set_ylim(0, 85); ax.set_yticks([])
    for s in ("top", "right", "left"):
        ax.spines[s].set_visible(False)
    ax.legend(fontsize=22, frameon=False, loc="upper right")
    axh.text(1440, 640, f"QWERTY 가운데 줄\n약 {q[1]:.0f}%  (약 1/3)", fontsize=28, color=INK, linespacing=1.5)
    axh.text(1440, 470, f"드보락 가운데 줄\n약 {d[1]:.0f}%", fontsize=28, color=ACC, weight="bold", linespacing=1.5)
    axh.text(1440, 300, "손 움직임은 줄지만\n'얼마나 빨라지나'는\n지금도 논쟁", fontsize=24, color=MID, linespacing=1.5)
    return fig


def t06_lockin():
    fig, ax = canvas()
    heading(ax, "왜 못 바꾸나: 고착의 고리", "먼저 퍼진 표준이 스스로를 강화하는 구조")
    cx, cy, R = 680, 470, 300
    nodes = ["타자 학원은\nQWERTY를 가르친다", "타자수는\nQWERTY만 칠 줄 안다", "회사는\nQWERTY 기계를 산다",
             "제조사는\nQWERTY로 만든다"]
    pts = []
    for i, t in enumerate(nodes):
        a = np.pi / 2 - i * np.pi / 2
        x, y = cx + R * np.cos(a) * 1.35, cy + R * np.sin(a)
        pts.append((x, y))
        ax.add_patch(FancyBboxPatch((x - 190, y - 62), 380, 124, boxstyle="round,pad=4,rounding_size=20",
                                    fc="white", ec=INK, lw=2.5, zorder=3))
        ax.text(x, y, t, ha="center", va="center", fontsize=24, zorder=4, linespacing=1.4)
    for i in range(4):
        (x1, y1), (x2, y2) = pts[i], pts[(i + 1) % 4]
        ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), connectionstyle="arc3,rad=-0.28", arrowstyle="-|>",
                                     mutation_scale=34, color=ACC, lw=4, shrinkA=80, shrinkB=80, zorder=2))
    ax.text(cx, cy, "QWERTY", ha="center", va="center", fontsize=40, weight="bold", color=INK)
    ax.text(1300, 600, "경로 의존성 (데이비드, 1985)\n: 더 나은 대안이 있어도\n  먼저 퍼진 게 남는다", fontsize=23,
            color=INK, linespacing=1.5)
    ax.text(1300, 360, "반론 (리보위츠/마골리스, 1990)\n: 대안이 정말 더 나은지\n  증거가 약하다", fontsize=23,
            color=MID, linespacing=1.5)
    return fig


def keycap_intro():
    fig, ax = canvas(bg=INK)
    for i, ch in enumerate("QWERTY"):
        key(ax, 420 + i * 190, 470, ch, s=160, fs=80, fc="#2a2a2a", ec="white", tc="white", lw=3)
    ax.text(960, 300, "왜 이 순서일까?", ha="center", fontsize=52, color=ACC, weight="bold")
    return fig


def summary_card():
    fig, ax = canvas()
    heading(ax, "정리")
    lines = ["느리게 치라고 만든 배열이 아니다",
             "엉킴 · 전신 기사 · 기계 개량이 겹쳐 다듬어졌다",
             "그 뒤로는 '모두가 이미 쓰니까' 남았다"]
    for i, l in enumerate(lines):
        ax.text(160, 740 - i * 160, f"{i + 1}.  {l}", fontsize=40, color=INK, va="center")
    return fig


# ---------------------------------------------------------------- 썸네일
def thumbs():
    fig = plt.figure(figsize=(12.8, 7.2), dpi=100, facecolor=INK)
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, 1280); ax.set_ylim(0, 720); ax.axis("off")
    for i, ch in enumerate("QWERTY"):
        key(ax, 85 + i * 190, 330, ch, s=165, fs=84, fc="#2a2a2a", ec="white", tc="white", lw=3)
    ax.text(640, 600, "느리게 치라고 만들었다?", ha="center", fontsize=62, color="white", weight="bold")
    ax.add_patch(FancyBboxPatch((760, 90), 440, 170, boxstyle="round,pad=4,rounding_size=12", fc="none",
                                ec=RED, lw=8))
    ax.text(980, 175, "근거 없음", ha="center", va="center", fontsize=68, color=RED, weight="bold", rotation=-6)
    fig.savefig(os.path.join(HERE, "thumbnail_a.png"), dpi=100, facecolor=INK); plt.close(fig)

    fig = plt.figure(figsize=(12.8, 7.2), dpi=100, facecolor=BG)
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, 1280); ax.set_ylim(0, 720); ax.axis("off")
    ax.text(640, 630, "원래는 알파벳 순이었다", ha="center", fontsize=60, color=INK, weight="bold", family=SERIF)
    for i, ch in enumerate("ABCDEFG"):
        key(ax, 90 + i * 100, 380, ch, s=86, fs=40)
    ax.text(640, 330, "↓  1868 → 1878  ↓", ha="center", fontsize=40, color=ACC, weight="bold")
    for i, ch in enumerate("QWERTY"):
        key(ax, 240 + i * 135, 110, ch, s=118, fs=56, fc="#fff3cf", ec=ACC)
    fig.savefig(os.path.join(HERE, "thumbnail_b.png"), dpi=100, facecolor=BG); plt.close(fig)


# ---------------------------------------------------------------- 프리뷰
SCENES = [  # edit-plan.md 와 일치(초)
    ("card_keycaps", 30),
    ("card_myths_blank", 50),
    ("t02_layout_evolution.png", 80),
    ("t04_typebar_basket.png", 80),
    ("t02_layout_evolution.png", 80),
    ("t03_myth_check.png", 90),
    ("t05_home_row.png", 50),
    ("t06_lockin.png", 50),
    ("card_summary", 40),
]


def build_preview():
    if not shutil.which("ffmpeg"):
        print("ffmpeg 없음: preview.mp4 생략")
        return
    os.makedirs(BUILD, exist_ok=True)
    save(keycap_intro(), "card_keycaps.png", BUILD)
    save(t03_myth_check(stamps=False), "card_myths_blank.png", BUILD)
    save(summary_card(), "card_summary.png", BUILD)
    lines = []
    for name, sec in SCENES:
        p = os.path.join(OUT, name) if name.endswith(".png") else os.path.join(BUILD, name + ".png")
        lines += [f"file '{p}'", f"duration {sec}"]
    lines.append(lines[-2])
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
    print("QWERTY 줄별 비율(%):", [round(v, 1) for v in row_share(["qwertyuiop", "asdfghjkl", "zxcvbnm"])])
    print("드보락 줄별 비율(%):", [round(v, 1) for v in row_share(["pyfgcrl", "aoeuidhtns", "qjkxbmwvz"])])
    print(save(t01_timeline(), "t01_timeline.png"))
    print(save(t02_layout_evolution(), "t02_layout_evolution.png"))
    print(save(t03_myth_check(), "t03_myth_check.png"))
    print(save(t04_typebar_basket(), "t04_typebar_basket.png"))
    print(save(t05_home_row(), "t05_home_row.png"))
    print(save(t06_lockin(), "t06_lockin.png"))
    thumbs()
    if "--preview" in sys.argv:
        build_preview()


if __name__ == "__main__":
    main()
