"""수능실전 3D 모션 홍보 영상 (6초, 24fps, 1080x1080).

실행: python make_promo.py            # 장면 생성 + 렌더 + MP4 인코딩
      python make_promo.py --still 144  # 한 프레임만 (확인용)
필요: bpy(또는 Blender), ffmpeg
"""
import math
import os
import shutil
import subprocess
import sys
import tempfile

import bpy
import bmesh  # bpy 뒤에 import 해야 함
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, "fonts", "Pretendard-Bold.otf")
N = 144
BG = "eef3ff"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
font = bpy.data.fonts.load(FONT)


def lin(hexcolor):
    def c(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(c(int(hexcolor[i:i + 2], 16)) for i in (0, 2, 4)) + (1.0,)


def material(name, hexcolor, rough=0.6, spec=0.06):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = lin(hexcolor)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Specular IOR Level"].default_value = spec
    return m


WHITE = material("card", "fbfcff", 0.7)
GRID = material("grid", "b9ccfa")
TINT = material("tint", "e3ebff")
BLUE = material("blue", "2852ee", 0.45)
NAVY = material("navy", "121f43", 0.5, 0.03)
ORANGE = material("orange", "ff9024", 0.4)


def link(obj, parent=None):
    scene.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def empty(name):
    return link(bpy.data.objects.new(name, None))


def mesh_obj(name, verts, faces, mat, parent=None, bevel=0.0):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me), parent)
    if bevel:
        mod = ob.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 4
        mod.limit_method = "ANGLE"
    return ob


def prism(name, outline, depth, mat, parent=None, loc=(0, 0, 0), bevel=0.0):
    """XZ 평면 외곽선을 Y 방향으로 밀어낸 입체 (앞면이 -Y)."""
    n = len(outline)
    verts = [(x, -depth / 2, z) for x, z in outline] + [(x, depth / 2, z) for x, z in outline]
    faces = [list(range(n)), list(range(2 * n - 1, n - 1, -1))]
    faces += [[i, i + n, (i + 1) % n + n, (i + 1) % n] for i in range(n)]
    ob = mesh_obj(name, verts, faces, mat, parent, bevel)
    ob.location = loc
    return ob


def rounded_rect(w, h, r, steps=10):
    pts = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90),
                       (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90 * i / steps)
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return pts


def oval(w, h, seg=48):
    return [(w / 2 * math.cos(2 * math.pi * i / seg), h / 2 * math.sin(2 * math.pi * i / seg))
            for i in range(seg)]


def ring(name, w, h, thick, mat, parent, loc):
    seg = 48
    verts = [(x, 0, z) for x, z in oval(w, h, seg)] + [(x, 0, z) for x, z in oval(w - 2 * thick, h - 2 * thick, seg)]
    faces = [[i, (i + 1) % seg, (i + 1) % seg + seg, i + seg] for i in range(seg)]
    ob = mesh_obj(name, verts, faces, mat, parent)
    ob.location = loc
    return ob


def text(name, body, size, mat, parent, loc):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    cu.font = font
    cu.size = size
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.materials.append(mat)
    ob = link(bpy.data.objects.new(name, cu), parent)
    ob.location = loc
    ob.rotation_euler.x = math.radians(90)
    return ob


# ── OMR 답안지 ──────────────────────────────────────────
card = empty("card_rig")
CW, CH, CD = 6.3, 8.2, 0.18
prism("card", rounded_rect(CW, CH, 0.32), CD, WHITE, card, bevel=0.04)
front = -CD / 2
prism("header", rounded_rect(5.7, 0.78, 0.18), 0.03, BLUE, card, (0, front - 0.012, 3.5))
text("title", "OMR 답안지", 0.42, WHITE, card, (0, front - 0.035, 3.5))

ROWS, COLS = 10, 5
XS = [-1.35 + 0.93 * c for c in range(COLS)]
ZS = [2.3 - 0.645 * r for r in range(ROWS)]


def line(x, z, w, h):
    prism("line", [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)],
          0.008, GRID, card, (x, front - 0.004, z))


for r in range(0, ROWS, 2):  # 줄무늬
    prism("stripe", rounded_rect(5.7, 0.6, 0.06), 0.004, TINT, card, (0, front - 0.001, ZS[r]))
for i in range(ROWS + 1):
    line(0, 2.3 + 0.3225 - 0.645 * i, 5.7, 0.018)
top, bottom = 3.02, 2.3 + 0.3225 - 0.645 * ROWS
for x in (-2.85, -1.92, 2.85):
    line(x, (top + bottom) / 2, 0.022, top - bottom)
for c in range(COLS):
    text("col", str(c + 1), 0.26, BLUE, card, (XS[c], front - 0.02, 2.83))

answers = [2, 4, 1, 3, 0, 2, 4, 1, 3, 2]
fills = []
for r in range(ROWS):
    text("row", str(r + 1), 0.3, NAVY, card, (-2.38, front - 0.02, ZS[r]))
    for c in range(COLS):
        ring("bubble", 0.36, 0.48, 0.035, BLUE, card, (XS[c], front - 0.012, ZS[r]))
    fills.append(prism("fill", oval(0.39, 0.51), 0.08, NAVY, card,
                       (XS[answers[r]], front - 0.05, ZS[r]), bevel=0.025))

# ── 워드마크 "수능실전" ─────────────────────────────────
word = empty("word_rig")
cu = bpy.data.curves.new("word", "FONT")
cu.body = "수능실전"
cu.font = font
cu.size = 3.0
cu.align_x = "CENTER"
cu.align_y = "CENTER"
cu.extrude = 0.32
cu.bevel_depth = 0.022
cu.bevel_resolution = 3
tmp = link(bpy.data.objects.new("word_curve", cu))
dg = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
bpy.data.objects.remove(tmp)
me.materials.clear()
me.materials.append(BLUE)
me.materials.append(NAVY)
for p in me.polygons:  # 앞면=브랜드 블루, 옆면=네이비
    p.material_index = 0 if p.normal.z > 0.6 else 1
wm = link(bpy.data.objects.new("wordmark", me), word)
wm.rotation_euler.x = math.radians(90)

# ── 주황 체크 ───────────────────────────────────────────
check = empty("check_rig")
pts = [(-0.75, 0, 0.12), (-0.18, 0, -0.45), (0.95, 0, 0.72)]
strokes = []  # 짧은 획, 긴 획 순서로 그려짐
for i in range(2):
    cc = bpy.data.curves.new("stroke", "CURVE")
    cc.dimensions = "3D"
    cc.bevel_depth = 0.19
    cc.bevel_resolution = 8
    sp = cc.splines.new("POLY")
    sp.points.add(1)
    for p, co in zip(sp.points, pts[i:i + 2]):
        p.co = (*co, 1)
    cc.materials.append(ORANGE)
    strokes.append(link(bpy.data.objects.new("stroke", cc), check))
caps = []
for i, co in enumerate((pts[0], pts[1], pts[2])):
    me = bpy.data.meshes.new("cap")
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=0.19)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(ORANGE)
    for p in me.polygons:
        p.use_smooth = True
    s = link(bpy.data.objects.new("cap", me), check)
    s.location = co
    caps.append(s)

# ── 카메라·조명·그림자 ─────────────────────────────────
cam = link(bpy.data.objects.new("cam", bpy.data.cameras.new("cam")))
cam.data.lens = 70
scene.camera = cam
wall = prism("shadow_wall", [(-30, -30), (30, -30), (30, 30), (-30, 30)], 0.02, WHITE, loc=(0, 1.6, 0))
wall.is_shadow_catcher = True

sun = link(bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")))
sun.data.energy = 1.25
sun.data.angle = math.radians(60)
sun.rotation_euler = (math.radians(48), math.radians(-28), 0)
area = link(bpy.data.objects.new("fill_light", bpy.data.lights.new("fill_light", "AREA")))
area.data.energy = 40
area.data.size = 6
area.location = (6, -7, 1)
area.rotation_euler = Vector((-6, 7, -1)).to_track_quat("-Z", "Y").to_euler()

world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
bgn = world.node_tree.nodes["Background"]
bgn.inputs["Color"].default_value = lin("e8eeff")
bgn.inputs["Strength"].default_value = 0.76


# ── 애니메이션 ──────────────────────────────────────────
def clamp(t):
    return max(0.0, min(1.0, t))


def prog(f, a, b):
    return clamp((f - a) / (b - a))


def ease_out(t):
    return 1 - (1 - t) ** 3


def ease_in(t):
    return t ** 3


def back(t, s=1.5):
    t -= 1
    return 1 + t * t * ((s + 1) * t + s)


def smooth(t):
    return t * t * (3 - 2 * t)


def key(ob, f, loc=None, rot=None, scale=None, visible=None):
    if loc is not None:
        ob.location = loc
        ob.keyframe_insert("location", frame=f)
    if rot is not None:
        ob.rotation_euler = [math.radians(a) for a in rot]
        ob.keyframe_insert("rotation_euler", frame=f)
    if scale is not None:
        ob.scale = (scale,) * 3
        ob.keyframe_insert("scale", frame=f)
    if visible is not None:
        ob.hide_render = not visible
        ob.hide_viewport = not visible
        ob.keyframe_insert("hide_render", frame=f)
        ob.keyframe_insert("hide_viewport", frame=f)


card_parts = list(card.children)
word_parts = list(word.children) + list(check.children)

# 0~13: 워드마크 퇴장 / 10~30: 답안지 등장 / 26~76: 마킹 / 84~102: 답안지 퇴장 / 92~: 워드마크
for f in range(1, N + 1):
    t = f - 1
    phase = 2 * math.pi * t / N

    # 카메라: 한 바퀴 도는 느린 달리 (루프가 이어짐)
    dist = 20.6 - 0.9 * (1 - math.cos(phase)) / 2
    cpos = Vector((0.9 * math.sin(phase), -dist, 1.0))
    key(cam, f, loc=cpos, rot=None)
    cam.rotation_euler = (Vector((0, 0, 0)) - cpos).to_track_quat("-Z", "Y").to_euler()
    cam.keyframe_insert("rotation_euler", frame=f)

    # 답안지
    a = back(prog(t, 10, 30), 1.1)
    o = ease_in(prog(t, 82, 102))
    bob = 0.06 * math.sin(phase * 3)
    z = -11 * (1 - a) - 11.5 * o + bob
    rx = -6 - 30 * (1 - a) - 62 * o
    rz = -13 + 7 * smooth(prog(t, 8, 82)) - 16 * o
    # 많이 기울 때는 앞으로 당겨서 그림자 벽(y=1.6)을 뚫지 않게
    depth = CH / 2 * abs(math.sin(math.radians(rx))) + CW / 2 * abs(math.sin(math.radians(rz)))
    key(card, f, loc=(0, min(0.9 * o, 1.35 - depth), z - 0.05),
        rot=(rx, 6 - 14 * (1 - a) + 8 * o, rz))
    card_on = 10 < t < 102
    for p in card_parts:
        if p not in fills:
            key(p, f, visible=card_on)
    for r, fill in enumerate(fills):  # 톡톡 튀는 마킹
        start = 26 + int(4.7 * r)
        u = prog(t, start, start + 8)
        s = back(u, 3.2) if u > 0 else 0.001
        key(fill, f, scale=max(s, 0.001), visible=card_on and u > 0)

    # 워드마크: 뒤 구간에서 솟아오르고, 루프 처음에 위로 빠져나감
    if t < 60:
        out = ease_in(prog(t, 1, 13))
        wz, wr, won = -0.7 + 10 * out, (6 * out * 8, 0, 9), t < 13
        cz, cs, con, draw = 1.75 + 10 * out, 1.2, t < 13, 1.0
    else:
        r_ = back(prog(t, 92, 114), 1.4)
        wz = -0.7 - 9.5 * (1 - r_)
        wr = (-55 * (1 - ease_out(prog(t, 92, 116))), 0, 9)
        won = t >= 92
        d = prog(t, 108, 122)
        draw = smooth(d)
        cz = 1.75 + 2.2 * (1 - back(d, 2.0))
        cs = 1.2 * (0.6 + 0.4 * back(d, 2.0))
        con = t >= 109
    key(word, f, loc=(0, -0.3, wz), rot=wr)
    key(check, f, loc=(0.1, -0.5, cz), rot=(0, -40 * (1 - draw), 9), scale=cs)
    for p in word.children:
        key(p, f, visible=won)
    for i, st in enumerate(strokes):
        u = clamp(draw / 0.36) if i == 0 else clamp((draw - 0.36) / 0.64)
        st.data.bevel_factor_end = u
        st.data.keyframe_insert("bevel_factor_end", frame=f)
        key(st, f, visible=con and u > 0)
    for i, p in enumerate(caps):
        key(p, f, visible=con and draw >= (0, 0.36, 0.99)[i])


# ── 렌더 설정 ───────────────────────────────────────────
scene.frame_start, scene.frame_end = 1, N
r = scene.render
r.fps = 24
r.resolution_x = r.resolution_y = 1080
r.engine = "CYCLES"
r.film_transparent = True  # 배경색은 ffmpeg에서 정확히 #eef3ff로 깔기
r.use_persistent_data = True
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGBA"
scene.cycles.device = "CPU"
scene.cycles.samples = 6
scene.cycles.denoising_prefilter = "NONE"  # 빠른 디노이즈 (CPU 렌더 시간 절약)
scene.cycles.denoising_quality = "FAST"
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.1
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 3
scene.view_settings.view_transform = "Standard"

FLATTEN = f"color=c=0x{BG}:s=1080x1080:r=24[bg];[bg][0:v]overlay=shortest=1:format=rgb"


def flatten(src, dst):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-filter_complex", FLATTEN,
                    "-frames:v", "1", "-update", "1", dst], check=True)


argv = sys.argv
frames = tempfile.mkdtemp(prefix="promo_frames_")
if "--still" in argv:
    for f in argv[argv.index("--still") + 1].split(","):
        scene.frame_set(int(f))
        r.filepath = os.path.join(frames, f"raw_{f}.png")
        bpy.ops.render.render(write_still=True)
        flatten(r.filepath, os.path.join(tempfile.gettempdir(), f"still_{f}.png"))
else:
    scene.frame_set(N)
    bpy.ops.file.pack_all()  # 글꼴을 .blend 안에 포함
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "promo.blend"), compress=True)
    r.filepath = os.path.join(frames, "f_")
    bpy.ops.render.render(animation=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "24", "-i",
                    os.path.join(frames, "f_%04d.png"), "-filter_complex",
                    FLATTEN + ":alpha=straight,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
                    "-c:v", "libx264", "-crf", "18", "-preset", "slow",
                    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                    "-movflags", "+faststart", os.path.join(HERE, "suneungsiljeon-promo.mp4")], check=True)
    scene.cycles.samples = 64  # 미리보기 한 장은 더 깨끗하게
    scene.cycles.adaptive_threshold = 0.01
    scene.frame_set(N)
    r.filepath = os.path.join(frames, "preview_raw.png")
    bpy.ops.render.render(write_still=True)
    flatten(r.filepath, os.path.join(HERE, "preview.png"))
shutil.rmtree(frames)
