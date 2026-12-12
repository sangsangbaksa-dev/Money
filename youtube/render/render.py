#!/usr/bin/env python3
"""영상 1편 렌더.

  python3 render.py 01-gps --stills          # build/01-gps.stills.png (장면별 한 장씩, 확인용)
  python3 render.py 01-gps --preview         # build/01-gps.preview.mp4 (480p 15fps, 빠름)
  python3 render.py 01-gps --from 60 --to 90 --preview   # 일부 구간만
  python3 render.py 01-gps                   # final/01-gps.mp4 (1080p 30fps) + final/01-gps.chapters.txt

장면 코드는 scenes_<번호_이름>.py (예: scenes_01_gps.py)의 SCENES = {장면번호: 함수}.
"""
import argparse
import importlib
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import engine  # noqa: E402
import timeline as tlmod  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("slug")
    ap.add_argument("--stills", action="store_true")
    ap.add_argument("--at", type=float, default=0.6)
    ap.add_argument("--preview", action="store_true")
    ap.add_argument("--from", dest="t_from", type=float, default=0.0)
    ap.add_argument("--to", dest="t_to", type=float, default=None)
    a = ap.parse_args()

    tl = tlmod.build(a.slug)
    scenes = importlib.import_module("scenes_" + a.slug.replace("-", "_")).SCENES
    missing = [v["id"] for v in tl["visuals"] if v["id"] not in scenes]
    if missing:
        print("장면 없음:", missing)
    build = os.path.join(HERE, "build")
    os.makedirs(build, exist_ok=True)
    t0 = time.time()
    if a.stills:
        out = os.path.join(build, f"{a.slug}.stills.png")
        engine.stills(tl, scenes, out, at=a.at)
    elif a.preview:
        out = os.path.join(build, f"{a.slug}.preview.mp4")
        engine.render(tl, scenes, out, fps=15, scale=0.25, t_from=a.t_from, t_to=a.t_to)
    else:
        final = os.path.join(os.path.dirname(HERE), "final")
        os.makedirs(final, exist_ok=True)
        out = os.path.join(final, f"{a.slug}.mp4")
        engine.render(tl, scenes, out, t_from=a.t_from, t_to=a.t_to)
        with open(os.path.join(final, f"{a.slug}.chapters.txt"), "w") as f:
            f.write("Chapters (actual timestamps from the narration):\n")
            for ch in tl["chapters"]:
                f.write(f'{tlmod.fmt(ch["t"])} {ch["title"]}\n')
    print(f"{out}  ({time.time() - t0:.0f}s)")


if __name__ == "__main__":
    main()
