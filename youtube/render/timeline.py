#!/usr/bin/env python3
"""대본(.md)의 Narration script와 srt 자막을 맞춰 장면 시간표를 만든다.

  python3 timeline.py 01-gps      # youtube/render/build/01-gps.timeline.json 출력

- 장(chapter): "### ..." 제목. 시작 시각 = 그 장 첫 문단이 srt에서 시작하는 시각.
- 장면(visual): "[VISUAL: ...]" 한 줄. 바로 앞 문단(들)이 읽히는 동안 화면에 나온다.
  시작 = 앞 문단 첫 문장의 srt 시작, 끝 = 다음 장면의 시작(마지막은 오디오 끝).
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # youtube/
VIDEOS = {
    "01-gps": ("01-gps.md", "videos/01-gps.srt", "audio/01-gps.mp3"),
    "02-container": ("02-shipping-container.md", "videos/02-container.srt", "audio/02-container.mp3"),
    "03-night-sky": ("03-dark-night-sky.md", "videos/03-night-sky.srt", "audio/03-night-sky.mp3"),
}


def norm(s):
    return re.sub(r"[^a-z0-9]+", "", s.lower())


def parse_srt(path):
    out = []
    for block in open(path, encoding="utf-8").read().strip().split("\n\n"):
        lines = block.strip().splitlines()
        if len(lines) < 3:
            continue
        a, b = lines[1].split(" --> ")
        out.append((ts(a), ts(b), " ".join(lines[2:])))
    return out


def ts(s):
    h, m, rest = s.strip().split(":")
    sec, ms = rest.split(",")
    return int(h) * 3600 + int(m) * 60 + int(sec) + int(ms) / 1000


def parse_script(path):
    text = open(path, encoding="utf-8").read()
    body = text.split("## 3. Narration script", 1)[1].split("\n## 4.", 1)[0]
    items = []  # ("chapter", title) | ("para", text) | ("visual", cue)
    for raw in body.split("\n\n"):
        p = raw.strip()
        if not p or p == "---" or re.match(r"(narration|word count)\b", p.lower()):
            continue
        if p.startswith("###"):
            title = re.sub(r"^###\s*(\[[^\]]*\]|[\d:]+\s*[—-])\s*", "", p).strip()
            items.append(("chapter", title))
        elif p.startswith("[VISUAL"):
            items.append(("visual", re.sub(r"^\[VISUAL:\s*|\]$", "", p).strip()))
        else:
            items.append(("para", re.sub(r"\s+", " ", p)))
    return items


def build(slug):
    md, srt, mp3 = (os.path.join(ROOT, x) for x in VIDEOS[slug])
    cues = parse_srt(srt)
    dur = float(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3]).decode())
    # srt 문자열을 이어 붙이고, 각 문자 위치 → 큐 시작 시각
    flat, owner = "", []
    for i, (a, _, t) in enumerate(cues):
        n = norm(t)
        flat += n
        owner += [i] * len(n)
    pos = 0

    def locate(para):
        nonlocal pos
        key = norm(para)[:40]
        k = flat.find(key, pos)
        if k < 0:  # 대본과 자막 문구가 조금 다를 때: 앞 20자로 재시도
            k = flat.find(key[:20], pos)
        if k < 0:
            raise SystemExit(f"[{slug}] 자막에서 못 찾음: {para[:60]}")
        pos = k + len(key)
        return cues[owner[k]][0]

    chapters, visuals, pending_chapter, para_start = [], [], None, None
    for kind, val in parse_script(md):
        if kind == "chapter":
            pending_chapter = val
        elif kind == "para":
            t = locate(val)
            if pending_chapter:
                chapters.append({"t": t, "title": pending_chapter})
                pending_chapter = None
            if para_start is None:
                para_start = t
        elif kind == "visual":
            visuals.append({"start": para_start if para_start is not None else 0.0, "cue": val})
            para_start = None
    if chapters:
        chapters[0]["t"] = 0.0
    visuals[0]["start"] = 0.0
    for i, v in enumerate(visuals):
        v["id"] = i + 1
        v["end"] = visuals[i + 1]["start"] if i + 1 < len(visuals) else dur
    return {"slug": slug, "duration": dur, "audio": mp3, "chapters": chapters, "visuals": visuals}


def fmt(t):
    t = int(t)
    return f"{t // 60:02d}:{t % 60:02d}"


if __name__ == "__main__":
    slug = sys.argv[1]
    tl = build(slug)
    os.makedirs(os.path.join(ROOT, "render", "build"), exist_ok=True)
    out = os.path.join(ROOT, "render", "build", f"{slug}.timeline.json")
    json.dump(tl, open(out, "w"), indent=1, ensure_ascii=False)
    for v in tl["visuals"]:
        print(f'{v["id"]:2d} {fmt(v["start"])}-{fmt(v["end"])} {v["cue"][:70]}')
    print("chapters:", " | ".join(f'{fmt(c["t"])} {c["title"]}' for c in tl["chapters"]))
