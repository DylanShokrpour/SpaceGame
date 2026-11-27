"""Regenerate the woody plant modules, catalog, and Blender specimen board.
Run Blender in background mode with this file as its --python script. Node is needed
to generate the specimen arrangements with the exact same planner as the game.
"""
import json
import math
import random
import re
import shutil
import subprocess
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

HERE = Path(__file__).resolve().parent
PARTS = HERE / "parts"
SPECIMENS = HERE / "specimens"
PARTS.mkdir(exist_ok=True)
SPECIMENS.mkdir(exist_ok=True)
TAU = 2 * math.pi
rng = random.Random()
V = Vector

# Display-referred sRGB colors. The exporter stores linear base color factors.
PALETTES = {
    "walnut": ("bark", ["60384A", "985342", "BB7351", "E6A765"]),
    "rind": ("bark", ["704943", "AC7752", "D3A269", "EAC887"]),
    "juniper": ("bark", ["4A414A", "786057", "A27854", "CAB07A"]),
    "honey": ("foliage", ["1B625B", "398753", "74AD52", "ACCB62"]),
    "mesa": ("foliage", ["24655B", "408D70", "68AD82", "ACCA88"]),
    "pine": ("foliage", ["174A58", "216C64", "408D70", "74AB82"]),
    "feather": ("foliage", ["176255", "2F8C5A", "68AD55", "A8CA68"]),
    "fan": ("foliage", ["246370", "3B8D88", "72B7A0", "BAD697"]),
    "paddle": ("foliage", ["385C59", "648551", "9FA957", "D2C36F"]),
    "myrtle": ("foliage", ["195956", "257B64", "52A373", "84C287"]),
    "heather": ("foliage", ["335E5F", "397C70", "66A186", "97B58A"]),
    "aloe": ("foliage", ["285E74", "39878C", "75AB96", "C1C486"]),
    "amber": ("fruit", ["994333", "D96B40", "F7A34F", "F6D16A"]),
    "coral": ("flower", ["904858", "BC5667", "E78174", "FAC3A0"]),
}
TONES = ["shadow", "base", "light", "accent"]


def make_material(palette, tone):
    role, colors = PALETTES[palette]
    name = f"{role.capitalize()} {palette.capitalize()} {TONES[tone]}"
    existing = bpy.data.materials.get(name)
    if existing:
        return existing
    raw = bytes.fromhex(colors[tone])
    rgb = [c / 255.0 for c in raw]
    rgb = [c / 12.92 if c < 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = 0.88
    mat["paletteRole"] = role
    mat["tone"] = TONES[tone]
    return mat


class Geometry:
    def __init__(self):
        self.verts = []
        self.faces = []
        self.colors = []

    def add(self, xyz):
        index = len(self.verts)
        self.verts.append(tuple(xyz))
        return index

    def face(self, indices, color):
        self.faces.append(indices)
        self.colors.append(color)

    def ring_shell(self, rings, palette, tones, triangulate=False):
        ids = [[self.add(p) for p in ring] for ring in rings]
        n = len(ids[0])
        self.face(tuple(reversed(ids[0])), (palette, 0))
        for h in range(len(ids) - 1):
            lower, upper = ids[h:h + 2]
            for j in range(n):
                k = (j + 1) % n
                tone = tones(h, j)
                if triangulate:
                    self.face((lower[j], lower[k], upper[k]), (palette, tone))
                    self.face((lower[j], upper[k], upper[j]), (palette, tone))
                else:
                    self.face((lower[j], lower[k], upper[k], upper[j]), (palette, tone))
        self.face(tuple(ids[-1]), (palette, tones(len(ids) - 2, 0)))

    def object(self, name, collection):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        keys = list(dict.fromkeys(self.colors))
        for palette, tone in keys:
            mesh.materials.append(make_material(palette, tone))
        for face, key in zip(mesh.polygons, self.colors):
            face.material_index = keys.index(key)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        collection.objects.link(obj)
        return obj


def tube(g, points, radii, palette, sides=7, phase=0, tones=None):
    points = list(map(V, points))
    rings = []
    for i, (p, r) in enumerate(zip(points, radii)):
        direction = (points[min(i + 1, len(points) - 1)] - points[max(0, i - 1)]).normalized()
        axis = V((0, 1, 0)) if abs(direction.y) < 0.94 else V((1, 0, 0))
        u = axis.cross(direction).normalized()
        w = direction.cross(u)
        rings.append([p + (u * math.cos(phase + j * TAU / sides) +
                           w * math.sin(phase + j * TAU / sides)) * r for j in range(sides)])
    g.ring_shell(rings, palette, tones or (lambda i, j: 2 if j in (0, 1) else (0 if j == 4 else 1)))


def radial(angle, radius, height):
    return V((radius * math.cos(angle), radius * math.sin(angle), height))


def knot(g, center, size, palette, sides=7, phase=0):
    x, y, z = size
    rings = []
    for h, width in [(-0.96, 0.30), (-0.30, 0.95), (0.43, 0.87), (0.93, 0.31)]:
        ring = []
        for j in range(sides):
            a = phase + j * TAU / sides + 0.15 * h
            ring.append(V(center) + V((x * width * math.cos(a), y * width * math.sin(a), z * h)))
        rings.append(ring)
    g.ring_shell(rings, palette, lambda i, j: min(3, max(0, i + (1 if j % 4 == 1 else 0))))


def blade(g, base, tip, halfwidth, lift, palette, tones=(1, 2)):
    # Folded, double-sided lance; the three ribs give individual leaves a silhouette.
    p, q = V(base), V(tip)
    along = q - p
    side = V((-along.y, along.x, 0))
    if side.length < 1e-4:
        side = V((1, 0, 0))
    side.normalize()
    mid = p + along * 0.46
    start = g.add(p)
    left = g.add(mid + side * halfwidth)
    rib = g.add(mid + V((0, 0, lift)))
    right = g.add(mid - side * halfwidth)
    end = g.add(q)
    for face, t in [((start, rib, left), tones[0]), ((left, rib, end), tones[0]),
                    ((start, right, rib), tones[1]), ((rib, right, end), tones[1])]:
        g.face(face, (palette, t))


def socket(name, position, angle=0, size=1):
    x, y, z = position
    return dict(name=name, position=[round(x, 5), round(z, 5), round(-y, 5)],
                yaw=round(angle, 5), size=round(size, 5))


def buttresses(g, height, spread, palette, count=5):
    for i in range(count):
        a = i * TAU / count + 0.17
        rings = []
        for r, w, h in [(0.98 * spread, 0.045, 0.016), (0.51 * spread, 0.11, height * 0.36),
                        (0.19 * spread, 0.12, height)]:
            s = radial(a + math.pi / 2, w, 0)
            c = radial(a, r, 0.025)
            rings.append([c + s, c + V((0, 0, h)), c - s, c - V((0, 0, 0.024))])
        g.ring_shell(rings, palette, lambda i, j: [2, 1, 0, 0][j])


def broadleaf_stem(g, variant, mesa):
    pal = "juniper" if mesa else "walnut"
    h = (2.60 if mesa else 3.05) * (1.05 if variant else 1)
    side = -1 if variant else 1
    buttresses(g, 0.81, 0.79, pal)
    p = [V((0, 0, 0.012)), V((-0.06 * side, 0.04, 0.41)),
         V((0.14 * side, 0.02, h * 0.51)), V((0.056 * side, 0.055, h * 0.76)),
         V((0.21 * side, 0.04, h))]
    tube(g, p, [0.34, 0.285, 0.215, 0.145, 0.085], pal, 9)
    result = [socket("leader", p[-1], 0.32, 0.94 if mesa else 1)]
    branch_count = (4 if mesa else 3) + variant
    for i in range(branch_count):
        a = i * TAU / branch_count + (0.38 if variant else 0.77)
        reach = (1.37 if mesa else 0.88) * (0.86 + (i % 3) * 0.13)
        start = p[2] + V((0, 0, (i % 2) * 0.16))
        elbow = start + radial(a + 0.1, 0.34 * reach, 0.28)
        joint = radial(a, 0.82 * reach, h * (0.73 + 0.04 * (i % 2)))
        end = radial(a + (i % 2 - 0.5) * 0.13, reach, h * (0.84 + (i % 3) * 0.043))
        tube(g, [start, elbow, joint, end], [0.15, 0.115, 0.084, 0.055], pal)
        twig = end + radial(a - 0.59, 0.22, 0.15)
        tube(g, [joint, twig], [0.067, 0.023], pal, 5)
        result.append(socket("bough_" + str(i + 1), end, a, 0.76 + (i % 3) * 0.09))
    return result


def branch_extension(g, variant):
    pal = "walnut" if variant else "juniper"
    mid = V((0.19, 0.02, 0.12))
    outer = V((0.47, -0.08, 0.26))
    end = V((0.63, -0.12, 0.43 if variant else 0.33))
    tube(g, [(0, 0, -0.035), mid, outer, end], [0.085, 0.071, 0.043, 0.022], pal)
    sockets = [socket("extension_leader", end, 0.06, 0.86)]
    if variant:
        side = V((0.35, 0.41, 0.24))
        tube(g, [mid, (0.25, 0.20, 0.16), side], [0.050, 0.036, 0.016], pal, 6)
        sockets.append(socket("extension_lateral", side, 1.12, 0.57))
    return sockets


def canopy(g, variant, mesa):
    palette = "mesa" if mesa else "honey"
    width = 1.30 if mesa else 0.92
    height = 0.65 if mesa else 1
    centers = [(0, 0, 0.31, 1.0)]
    for j in range(3 if variant else 4):
        a = j * TAU / (3 if variant else 4) + 0.35
        centers.append((0.57 * math.cos(a), 0.53 * math.sin(a),
                        0.11 + 0.12 * (j % 2), 0.68 + 0.06 * (j % 2)))
    for cx, cy, cz, s in centers:
        n = 9 if mesa else 8
        phase = rng.random() * TAU
        wobble = [rng.uniform(0.87, 1.12) for _ in range(n)]
        rings = []
        for layer, (z, radius) in enumerate([(-0.32, 0.42), (-0.15, 0.88), (0.18, 1.0),
                                              (0.51, 0.68), (0.65, 0.27)]):
            ring = []
            for j in range(n):
                ang = j * TAU / n + phase + layer * 0.12
                r = s * radius * wobble[j]
                ring.append((width * (cx + r * math.cos(ang)), width * (cy + 0.9 * r * math.sin(ang)),
                             height * (cz + s * z + 0.055 * math.sin(3 * ang))))
            rings.append(ring)
        g.ring_shell(rings, palette, lambda l, j: ([0, 1, 2, 2][l] if j % 4 else [0, 2, 1, 3][l]), True)
    for i in range(8):
        a = i * TAU / 8 + 0.15
        p = radial(a, width * 0.88, 0.13 * height)
        q = p + radial(a - 0.22, width * 0.34, -0.15 * height)
        blade(g, p, q, width * 0.085, 0.055, palette, (1, 2))
    return []


def pine_stem(g, variant):
    h = 4.05 if variant else 3.48
    buttresses(g, 0.58, 0.63, "juniper", 5)
    points = [(0, 0, 0.01), (0.015, 0.045, 0.42), (-0.025, 0.01, h * 0.57), (0, 0, h)]
    tube(g, points, [0.25, 0.21, 0.12, 0.055], "juniper", 8)
    # The factory interpolates between these guide sockets to vary tier count.
    return [socket("tier_" + str(i + 1), (0, 0, 1.10 + (h - 1.10) * i / 5)) for i in range(6)]


def pine_tier(g, variant):
    n = 7 if variant else 8
    for j in range(n):
        a = TAU * j / n
        p = radial(a, 0.02, 0.10)
        q = radial(a + 0.09, 1.22 if variant else 1.36, -0.17 - 0.15 * (j % 2))
        bend = radial(a, 0.66, 0.04)
        tube(g, [p, bend, q], [0.10, 0.065, 0.018], "juniper", 5)
        for side in [-1, 1]:
            for k in range(3):
                r = 0.30 + 0.24 * k
                origin = radial(a, r, 0.24 - 0.13 * k)
                tip = radial(a + side * (0.41 - 0.07 * k), r + 0.48, -0.23 - 0.08 * k)
                blade(g, origin, tip, 0.18 - 0.027 * k, 0.09, "pine", (1 + (j % 3 == 0), 0 if k == 0 else 1))
        blade(g, p + V((0, 0, 0.45)), q, 0.29, 0.16, "pine", (2, 1))
    knot(g, (0, 0, 0.35), (0.32, 0.31, 0.48), "pine")
    return []


def palm_stem(g, variant):
    h = 3.65 if variant else 3.08
    def point(t):
        if variant:
            return V((0.90 * t * t - 0.14 * math.sin(math.pi * t), -0.14 * t, 0.006 + h * t))
        return V((0.22 * t + 0.30 * math.sin(t * math.pi), 0.14 * t, 0.006 + h * t))
    buttresses(g, 0.32, 0.52, "rind", 6)
    n = 12 if variant else 10
    rings = []
    for i in range(n):
        r = 0.22 - 0.07 * i / n + (0.06 if i == 0 else 0)
        for off, width in [(0, r), (0.10, r * 1.09), (0.92, r * 0.87)]:
            t = (i + off) / n
            ring = [point(t) + radial(j * TAU / 9 + 0.02 * i, width, 0.018 * math.cos(j * TAU / 9)) for j in range(9)]
            rings.append(ring)
    g.ring_shell(rings, "rind", lambda i, j: (0 if i % 3 == 2 else (3 if i % 3 == 0 else (1 if j % 6 >= 3 else 2))))
    p = point(1)
    knot(g, p - V((0, 0, 0.10)), (0.25, 0.24, 0.31), "feather", 8)
    for i in range(3):
        a = 0.35 + i * 2.35
        knot(g, p + radial(a, 0.175, -0.18), (0.15, 0.14, 0.18), "rind", 7)
    return [socket("apical_bud", p)]


def feather(g, variant):
    palette = "feather"
    length = 1.94 if variant else 2.13
    def center(t):
        return V((length * t, 0.14 * math.sin(2.25 * t) * (1 if variant else -1),
                  0.47 * math.sin(math.pi * t) - 0.46 * t * t))
    tube(g, [center(i / 8) for i in range(9)], [0.058 * (1 - i / 10) for i in range(9)], palette, 5,
         tones=lambda i, j: 3 if j < 2 else 2)
    for i in range(10):
        t = 0.11 + i * 0.079
        reach = 0.11 + (0.48 if variant else 0.41) * math.sin(math.pi * (t ** 0.85))
        for sign in [-1, 1]:
            p = center(t + (0.016 if sign < 0 else 0))
            q = p + V((0.14 + 0.21 * t, reach * sign, -0.15 - reach * 0.35))
            blade(g, p, q, (0.112 if variant else 0.087) * (1 - 0.32 * t), 0.05, palette,
                  (1 if sign < 0 else 2, 2 if i % 3 else 3))
    blade(g, center(0.84), center(1.07), 0.095, 0.04, palette)
    return []


def fan(g, variant):
    palette = "fan"
    base = V((0.53, 0, 0.36))
    tube(g, [(0, 0, 0), (0.26, 0.015, 0.23), base], [0.060, 0.043, 0.036], palette, 6,
         tones=lambda i, j: 2 + (j < 2))
    count = 8 if variant else 10
    anchor = g.add(base)
    rim = []
    for i in range(2 * count + 1):
        t = i / (2 * count)
        a = (t - 0.5) * (2.18 if variant else 2.50)
        ridge = i % 2 == 1
        length = (1.20 if ridge else 0.96) * (1 - 0.14 * abs(2 * t - 1))
        q = base + V((length * math.cos(a), length * math.sin(a),
                      0.09 + 0.36 * math.cos(a) - (0.07 if ridge else 0.13)))
        rim.append(g.add(q))
    for i in range(2 * count):
        g.face((anchor, rim[i], rim[i + 1]), (palette, (2 if i % 2 else (0 if i % 6 == 0 else 1))))
    return []


def paddle(g, variant):
    pal = "paddle"
    n = 7 if variant else 6
    def mid(t):
        return V((1.98 * t, 0.12 * math.sin(math.pi * t), 0.52 * math.sin(math.pi * t) - 0.34 * t ** 2))
    tube(g, [mid(i / n) for i in range(n + 1)], [0.053 * (1 - i / (n + 2)) for i in range(n + 1)],
         pal, 5, tones=lambda i, j: 3 if j < 3 else 2)
    for sign in [-1, 1]:
        for i in range(n - 1):
            a = 0.13 + 0.80 * i / (n - 1)
            b = 0.13 + 0.80 * (i + 1) / (n - 1)
            def edge(t, tip):
                width = 0.41 * math.sin(math.pi * ((t - 0.07) / 0.98)) ** 0.65
                return mid(t) + V((0.29 * width, sign * width * (0.86 if tip else 1),
                                    -width * (0.46 if tip else 0.31)))
            verts = [g.add(p) for p in [mid(a), edge(a + 0.012, True), edge(b, False), mid(b)]]
            g.face(tuple(verts if sign < 0 else reversed(verts)), (pal, 1 + ((sign < 0) or i % 3 == 0)))
    blade(g, mid(0.83), mid(1.07), 0.085, 0.04, pal)
    return []

def shrub_stem(g, variant, aloe):
    pal = "aloe" if aloe else "walnut"
    h = 0.17 if aloe else 0.52
    stem = (0.025, -0.01, h)
    tube(g, [(0, 0, 0.005), (0.027, 0, h * 0.56), stem], [0.095, 0.073, 0.038], pal, 6)
    result = [socket("central_shoot", stem, 0.1)]
    n = 3 + variant if aloe else 4 + variant
    for j in range(n):
        a = 0.43 + j * TAU / n
        spread = (0.51 if aloe else 0.46) * (0.86 + 0.1 * (j % 3))
        start = V((0, 0, h * 0.18))
        joint = radial(a + 0.11, spread * 0.6, h * (0.13 if aloe else 0.34))
        end = radial(a, spread, h * (0.38 + 0.15 * (j % 3)))
        tube(g, [start, joint, end], [0.051, 0.041, 0.024], pal, 6)
        result.append(socket("shoot_" + str(j + 1), end, a, 0.65 + j % 3 * 0.115))
    return result


def myrtle(g, variant):
    pal = "myrtle"
    n = 7 if variant else 6
    for i in range(n):
        a = i * TAU / n + 0.14
        length = 0.40 + 0.04 * (i % 3)
        end = radial(a, length, 0.31 + 0.07 * (i % 2))
        joint = radial(a, length * 0.48, 0.18)
        tube(g, [(0, 0, -0.025), joint, end], [0.033, 0.024, 0.012], "walnut", 5)
        for k in range(3):
            p = joint.lerp(end, k / 3)
            for sign in [-1, 1]:
                q = p + radial(a + sign * (0.84 - 0.14 * k), 0.23 - 0.028 * k, 0.12 - 0.018 * k)
                blade(g, p, q, 0.082 - 0.014 * k, 0.045, pal, (1 if i % 3 else 2, 2 if k < 2 else 3))
        if i % 2 == variant:
            for j in range(3 if variant else 2):
                fruit = end + radial(a + j * 2.19, 0.04, -0.036 - 0.018 * (j % 2))
                knot(g, fruit, (0.055, 0.055, 0.072), "amber", 6)
    return []


def heather(g, variant):
    count = 5 if variant else 4
    for i in range(count + 1):
        a = i * TAU / count + 0.21
        radius = 0 if i == count else (0.24 if variant else 0.29)
        tall = 0.76 if i == count else 0.50 + 0.07 * (i % 3)
        stem = radial(a, radius, tall)
        mid = radial(a, radius * 0.71, tall * 0.51)
        foot = V((0, 0, -0.035))
        tube(g, [foot, mid, stem], [0.028, 0.023, 0.012], "heather", 5)
        for j in range(6):
            t = 0.22 + 0.075 * j
            p = foot.lerp(mid, min(1, 2 * t))
            for sign in [-1, 1]:
                q = p + radial(a + sign * (0.47 + j % 2 * 0.31), 0.20 - 0.016 * j, 0.11)
                blade(g, p, q, 0.034, 0.026, "heather", (1, 2))
        for j in range(4):
            t = 0.27 + j * 0.19
            p = mid.lerp(stem, t)
            r = 0.096 - 0.015 * j
            # A whorl of five fused bells. A shared central throat keeps these
            # small repeated flowers legible without a separate sphere per bud.
            rings = []
            for dz, factor in [(-0.70, 0.34), (-0.15, 0.84), (0.48, 0.91)]:
                rings.append([p + radial(k * TAU / 5 + j * 0.69, r * factor,
                                        r * (dz + 0.24 * (k % 2))) for k in range(5)])
            g.ring_shell(rings, "coral", lambda band, side: min(3, band + 1 + (side % 3 == 0)))
        blade(g, stem - V((0, 0, 0.06)), stem + radial(a, 0.035, 0.035),
              0.029, 0.013, "coral", (2, 3))
    return []


def aloe(g, variant):
    for tier, (n, radius, height, width) in enumerate([(8, 0.51, 0.29, 0.106),
                                                      (6, 0.33, 0.43, 0.080),
                                                      (3, 0.12, 0.52, 0.061)]):
        for i in range(n):
            a = i * TAU / n + tier * 0.57 + 0.29 * variant
            d = radial(a, 1, 0)
            side = radial(a + math.pi / 2, 1, 0)
            p = d * 0.014 + V((0, 0, -0.032))
            mid = d * radius * 0.36 + V((0, 0, height * 0.72))
            tip = d * radius + V((0, 0, height * (0.91 + 0.12 * (i % 2))))
            neck = mid.lerp(tip, 0.73)
            lo, lt, lr, rt, nr, rl, end = [g.add(v) for v in
                [p, mid + side * width, mid + V((0, 0, width * 0.53)),
                 mid - side * width, neck + side * width * 0.30,
                 neck - side * width * 0.30, tip]]
            for face, tone in [((lo, lr, lt), 1), ((lo, rt, lr), 2), ((lt, lr, nr), 1),
                               ((lr, rl, nr), 2), ((lr, rt, rl), 2)]:
                g.face(face, ("aloe", tone))
            g.face((nr, rl, end), ("coral" if variant else "aloe", 2 if variant else 3))
    return []


FAMILIES = [
    ("honeycrown", "tree", "Honeycrown", "branches", "fork", "honey", (0.83, 1.18), (0.85, 1.21), (0.88, 1.14), (-0.06, 0.07)),
    ("mesa-umbrella", "tree", "Mesa Umbrella", "branches", "mesa", "table", (0.91, 1.27), (0.80, 1.10), (0.91, 1.14), (-0.04, 0.09)),
    ("candlepine", "tree", "Candlepine", "spire", "pine", "whorl", (0.79, 1.23), (0.87, 1.22), (0.87, 1.14), (0, 0)),
    ("tidal-feather", "palm", "Tidal Feather Palm", "whorl", "palm", "feather", (0.88, 1.17), (0.85, 1.20), (0.87, 1.16), (-0.13, 0.22)),
    ("pleated-fan", "palm", "Pleated Fan Palm", "whorl", "palm", "fan", (0.86, 1.18), (0.80, 1.15), (0.88, 1.15), (-0.16, 0.21)),
    ("ribbon-palm", "palm", "Ribbon Palm", "whorl", "palm", "paddle", (0.90, 1.16), (0.81, 1.18), (0.86, 1.15), (-0.22, 0.13)),
    ("lantern-myrtle", "bush", "Lantern Myrtle", "branches", "brush", "myrtle", (0.85, 1.20), (0.84, 1.13), (0.87, 1.19), (-0.14, 0.17)),
    ("coral-heather", "bush", "Coral Heather", "branches", "brush", "heather", (0.85, 1.15), (0.84, 1.22), (0.85, 1.18), (-0.22, 0.19)),
    ("ember-aloe", "bush", "Ember Aloe", "branches", "runner", "aloe", (0.90, 1.27), (0.83, 1.18), (0.87, 1.19), (-0.11, 0.15)),
]
GENERATORS = {
    "fork": lambda g,v: broadleaf_stem(g,v,False), "mesa": lambda g,v: broadleaf_stem(g,v,True),
    "honey": lambda g,v: canopy(g,v,False), "table": lambda g,v: canopy(g,v,True),
    "pine": pine_stem, "whorl": pine_tier, "palm": palm_stem, "feather": feather, "fan": fan,
    "paddle": paddle, "brush": lambda g,v: shrub_stem(g,v,False), "runner": lambda g,v: shrub_stem(g,v,True),
    "myrtle": myrtle, "heather": heather, "aloe": aloe, "extension": branch_extension,
}


def export(path):
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                              export_animations=False, export_extras=True, export_cameras=False,
                              export_lights=False, export_texcoords=False)


def select_tree(root):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in [root, *root.children_recursive]:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = root


def empty(name, collection, parent=None):
    ob = bpy.data.objects.new(name, None)
    collection.objects.link(ob)
    ob.parent = parent
    ob.empty_display_size = 0.1
    return ob


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.context.preferences.filepaths.save_version = 0
    scene.unit_settings.system = "METRIC"
    modules = bpy.data.collections.new("02 | Individual modules")
    showroom = bpy.data.collections.new("01 | Assembled specimens")
    scene.collection.children.link(showroom)
    scene.collection.children.link(modules)
    data = {"version": 1, "units": "meters", "axes": "glTF +Y up, -Z forward",
            "pathBase": "planet-art", "blenderSource": "trees/tree-studio.blend",
            "generator": "trees/build_trees.py", "runtime": "trees/tree-factory.js",
            "specimenSheet": "trees/specimen-sheet.jpg",
            "socketConvention": "position is in module-local glTF meters, yaw is around +Y in radians, size is the designed relative crown scale",
            "parts": {}, "families": []}
    originals = {}
    for i, (base, generate) in enumerate(GENERATORS.items()):
        for variant in range(2):
            part = base + ("-a" if variant == 0 else "-b")
            g = Geometry()
            rng.seed(1981 + 101 * i + variant)
            sockets = generate(g, variant)
            root = empty(part, modules)
            mesh = g.object(part + "_mesh", modules)
            mesh.parent = root
            originals[part] = mesh
            for item in sockets:
                s = empty(part + "__" + item["name"], modules, root)
                x, y, z = item["position"]
                s.location = (x, -z, y)
                s.rotation_euler.z = item["yaw"]
                s["socket"] = item["name"]
            select_tree(root)
            export(PARTS / (part + ".glb"))
            data["parts"][part] = {"path": f"trees/parts/{part}.glb", "sockets": sockets}
            root.location = ((i % 5) * 4, 17 + (i // 5) * 6 + variant * 2.4, 0)
    for id_, kind, label, layout, stem, tip, width, height, size, elevation in FAMILIES:
        fam = dict(id=id_, kind=kind, label=label, layout=layout, stems=[stem + "-a", stem + "-b"],
                   tips=[tip + "-a", tip + "-b"], width=width, height=height, tipSize=size,
                   elevation=elevation)
        if kind == "tree" and layout == "branches":
            fam["extensions"] = ["extension-a", "extension-b"]
            fam["extensionChance"] = 0.36
        if layout == "whorl":
            fam["count"] = [8, 12] if tip == "feather" else [7, 10]
        elif layout == "spire":
            fam["count"] = [4, 6]
        fam["example"] = {"path": f"trees/specimens/{id_}.glb", "seed": 14}
        data["families"].append(fam)
    (HERE / "tree-recipes.json").write_text(json.dumps(data, indent=2) + "\n", encoding="utf8")
    factory = HERE / "tree-factory.js"
    source = factory.read_text(encoding="utf-8-sig")
    baked = "/* catalog-begin */" + json.dumps(data, separators=(",", ":")) + "/* catalog-end */"
    source = re.sub(r"/\* catalog-begin \*/.*?/\* catalog-end \*/", lambda _: baked, source, flags=re.S)
    factory.write_text(source, encoding="utf8")

    # Authoring board uses the runtime's transform hierarchy, including nonuniform parent scale.
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node.js is required to assemble the specimen board")
    snippet = "require(process.argv[1]);console.log(JSON.stringify(PlanetTreeFactory.familyIds.map(id=>PlanetTreeFactory.plan(id,14))));"
    plans = json.loads(subprocess.check_output([node, "-e", snippet, str(factory)], text=True))
    board = []
    for index, plan in enumerate(plans):
        id_ = plan["family"]
        root = empty("Specimen_" + id_, showroom)
        root["family"] = id_
        root["seed"] = plan["seed"]
        pivots = {}
        for item in plan["nodes"]:
            pivot = empty(id_ + "_" + item["id"], showroom, pivots.get(item["parent"], root))
            x,y,z = item["translation"]
            pivot.location = (x,-z,y)
            x,y,z,w = item["rotation"]
            pivot.rotation_mode = "QUATERNION"
            pivot.rotation_quaternion = Quaternion((w,x,-z,y))
            x,y,z = item["scale"]
            pivot.scale = (x,z,y)
            mesh = originals[item["part"]].copy()
            showroom.objects.link(mesh)
            mesh.parent = pivot
            pivots[item["id"]] = pivot
        select_tree(root)
        export(SPECIMENS / (id_ + ".glb"))
        root.location = ((index % 3 - 1) * 6.25, (index // 3 - 1) * 5, 0)
        board.append(root)
    bpy.ops.object.select_all(action="DESELECT")
    scene.view_settings.view_transform = "Standard"
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.shading.color_type = "MATERIAL"
            space.shading.light = "STUDIO"
            space.overlay.show_overlays = False
            space.region_3d.view_location = (0, 0, 1.1)
            space.region_3d.view_distance = 23.0
            space.region_3d.view_rotation = Quaternion((0.87, 0.48, -0.04, -0.09)).normalized()
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE / "tree-studio.blend"), compress=True)
    print(f"TREE KIT: {len(originals)} editable modules and {len(board)} specimens.")


if __name__ == "__main__":
    main()
