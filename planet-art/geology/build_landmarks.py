"""Rebuild the five authored landmark pairs with Blender's background Python."""
import math
import random
from pathlib import Path

import bpy
import bmesh


OUT = Path(__file__).resolve().parent
TAU = math.tau
cos, sin = math.cos, math.sin


def linear(hex_color):
    values = [int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values)


def surface(name, glow=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = 0.83 if not glow else 0.44
    color = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    color.layer_name = "Pigment"
    mat.node_tree.links.new(color.outputs["Color"], shader.inputs["Base Color"])
    if glow:
        shader.inputs["Emission Color"].default_value = (*linear("ff491c"), 1)
        shader.inputs["Emission Strength"].default_value = 0.9
    return mat


class Sculpture:
    def __init__(self, name, rng, collection):
        self.name, self.rng, self.collection = name, rng, collection
        self.vertices, self.faces, self.pigments = [], [], []

    def v(self, x, y, z):
        self.vertices.append((x, y, z))
        return len(self.vertices) - 1

    def face(self, seq, color, variance=0.08):
        self.faces.append(seq)
        brightness = 1 + self.rng.uniform(-variance, variance)
        self.pigments.append((*[min(1, c * brightness) for c in linear(color)], 1))

    def belt(self, bottom, top, palette):
        for i in range(len(bottom)):
            j = (i + 1) % len(bottom)
            color = palette[i % len(palette)]
            self.face((bottom[i], bottom[j], top[j]), color)
            self.face((bottom[i], top[j], top[i]), color)

    def solid(self, x, y, levels, n, palette, phase=0, lean=(0, 0), toe=0):
        # Unequal persistent radial ribs carry the same profile through every bed.
        prev = None
        for k, (z, rx, ry) in enumerate(levels):
            q = k / (len(levels) - 1)
            ring = []
            for i in range(n):
                a = TAU * i / n + phase
                s = 1 + .1 * sin(3 * a + phase) + .052 * cos(2 * a - .8)
                ring.append(self.v(x + lean[0] * q + rx * s * cos(a),
                                   y + lean[1] * q + ry * s * sin(a),
                                   z + toe * sin(2 * a + phase) * sin(q * math.pi)))
            if prev is None:
                self.face(tuple(reversed(ring)), palette[0])
            else:
                self.belt(prev, ring, [palette[(k - 1) % len(palette)]])
            prev = ring
        self.face(tuple(prev), palette[-1])

    def bake(self, mat):
        data = bpy.data.meshes.new(self.name)
        data.from_pydata(self.vertices, [], self.faces)
        data.update()
        color = data.color_attributes.new(name="Pigment", type="FLOAT_COLOR", domain="CORNER")
        for poly, tint in zip(data.polygons, self.pigments):
            for index in poly.loop_indices:
                color.data[index].color = tint
        # Set normals on closed shells, including the vaulted openings.
        bm = bmesh.new()
        bm.from_mesh(data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(data)
        bm.free()
        obj = bpy.data.objects.new(self.name, data)
        self.collection.objects.link(obj)
        data.materials.append(mat)
        return obj


def breccia(mesh, x, y, r, h, seed, palette):
    mesh.solid(x, y, [(-.09, r*.78, r*.64), (h*.23, r, r*.86),
                      (h*.81, r*.70, r*.54), (h, r*.31, r*.33)],
               7, palette, seed, (.09*r, -.17*r), .07*h)


def volcano(near, rock, hot):
    n = 88 if near else 28
    profile = [(-.15, 8.7), (.34, 8.3), (.92, 7.05), (1.55, 5.8),
               (2.5, 4.7), (3.55, 3.85), (4.50, 3.24), (5.06, 2.84),
               (4.82, 2.55), (3.77, 2.07), (3.48, 1.58)]
    beds = ["32323e", "4b414b", "4e434b", "524349", "684b49",
            "694a43", "775045", "b76f4e", "693a37", "45272e"]

    def shape(k, a):
        z, r = profile[k]
        rib = .065*cos(3*a+.45) + .055*sin(5*a-.4) + .024*sin(11*a)
        flank = .036*cos(9*a + .26*k) * sin(math.pi*k/10)
        fracture = .32 * sin(3*a-.9) + .13 * cos(7*a+.3) + .105*sin(11*a)
        return ((1 + rib + flank)*r*cos(a) - .045*k,
                (1 + rib + flank)*r*sin(a)*.87 + .02*k,
                z + fracture * min(k/6, 1))

    rings = []
    for k in range(len(profile)):
        ring = [rock.v(*shape(k, i*TAU/n)) for i in range(n)]
        if rings:
            rock.belt(rings[-1], ring, [beds[k-1]])
        else:
            rock.face(tuple(reversed(ring)), beds[0])
        rings.append(ring)
    rock.face(tuple(rings[-1]), "8d3d31")
    # Molten lake and its chilled rafts sit inside a physically recessed caldera.
    pool = [hot.v(-.45 + 1.45*cos(i*TAU/n), .19 + 1.20*sin(i*TAU/n), 3.85)
            for i in range(n)]
    hot.face(tuple(pool), "ff9239", 0)
    for x, y, radius in [(-.45,.1,.48), (.21,.38,.23), (-.95,-.23,.19)]:
        rock.solid(x, y, [(3.80, radius, radius*.67), (3.89, radius*.83,radius*.47)],
                   6, ["5a3432"], .72)
    # An asymmetric spill cut and its smaller fork identify this summit at range.
    for azimuth, bottom, width in [(-1.05,1,.13), (-1.45,3,.065)]:
        prev = None
        for k in range(9, bottom-1, -1):
            a = azimuth + .095*sin(k*1.21) + .02*k
            da = width * (.76 + .24*cos(2*k)) / profile[k][1]
            edge = []
            for t in (a-da, a+da):
                x,y,z = shape(k,t)
                edge.append(hot.v(x*1.012, y*1.012, z+.055))
            if prev:
                hot.face((prev[0],prev[1],edge[1],edge[0]), "ff7630", 0)
            prev = edge
    if near:
        rng = rock.rng
        for j in range(30):
            a = rng.uniform(0,TAU)
            r = rng.uniform(8.1,8.9)
            breccia(rock, r*cos(a), r*.84*sin(a), rng.uniform(.18,.57),
                    rng.uniform(.21,.55), j, beds[:4])


def gate(near, rock, hot):
    n = 48 if near else 16
    # Cross sections migrate with the crown rather than following a perfect semicircle.
    prev = None
    colors = ["957657", "d4b080", "edc99b", "cc9a77", "956b5b",
              "684e4f", "966f61", "c99b79", "dbb287", "b99370"]
    for j in range(n+1):
        a = math.pi*j/n
        x = -5.05*cos(a) + .32*sin(2*a)
        z = -.28 + 4.62*sin(a)**.81 + .37*sin(2*a)
        w = 1.05 + .44*(cos(a)**2) + .12*sin(3*a+.45) + .17*sin(6*a-.8)
        d = 1.18 + .35*(cos(a)**2) + .11*cos(5*a)
        ax, az = -cos(a), sin(a)
        ring = []
        for i in range(10):
            b = i*TAU/10
            rr = 1+.105*sin(7*a+2*b)*sin(a)+.059*cos(11*a-b)
            ring.append(rock.v(x + ax*w*cos(b)*rr,
                               .19*sin(2*a) + d*sin(b)*rr,
                               z + az*w*cos(b)*rr))
        if prev:
            rock.belt(prev, ring, colors)
        else:
            rock.face(tuple(reversed(ring)),colors[0])
        prev=ring
    rock.face(tuple(prev),colors[0])
    # Buttresses and a sheltered sea stack share the tide line with the arch feet.
    for x,y,r,h in [(-5.35,-.67,1.46,3.24), (5.42,-.55,1.47,2.56), (-6.78,.43,.75,2.54)]:
        rock.solid(x,y,[(-.19,r*1.14,r*.93),(.43,r*1.15,r),
                        (.64,r*.91,r*.80),(.79,r*.82,r*.77),(h*.86,r*.62,r*.65),(h,r*.36,r*.41)],
                   11 if near else 7,["555459","756e68","d4bda1","b99371","d3ab80"],
                   x+.3,(.17,-.04),.09)
    # Jagged, seaward ledges survive where softer bands have washed back.
    for x,y,z,r in [(-4.88,-1.15,1.26,1.05),(-4.55,-1.06,2.04,.88),
                    (5.20,-1.18,.90,1.20),(5.12,-1.03,1.49,.86)]:
        rock.solid(x,y,[(z-.25,r*.70,r*.59),(z-.13,r,r*.75),(z,r*.95,r*.68)],
                   9 if near else 6,["846f63","bfa282"],x*.8)
    if near:
        for j in range(19):
            side = -1 if j%3 else 1
            x=side*rock.rng.uniform(4.45,6.85)
            breccia(rock,x,rock.rng.uniform(-1.40,1.40),rock.rng.uniform(.12,.38),
                    rock.rng.uniform(.1,.32),j,["5f6261","908c80","b9aa93"])


def needles(near, rock, hot):
    host = ["343851","50485b","785e6b"]
    colors = ["65708c","679baf","a1ccd3","8bbdce","707caa","877caa","b99abb"]
    for x,y,r,h in [(-1.7,.13,1.68,1.13),(.64,.22,2.24,1.47),(2.38,.63,1.35,1.04)]:
        breccia(rock,x,y,r,h,x,host)
    # Basal habit -> translucent-looking faces -> smaller slanted termination.
    def crystal(x,y,r,h,lx,ly,n,phi,rose):
        hues = ["ab7e79","d59d84","f1c495","e7b5a4","c592a2","ad839b","a68ba8"] if rose else colors
        rings=[]
        for t,rad in [(0,.78),(.10,1.03),(.76,.91),(.82,.88),(1,.055)]:
            ring=[]
            for i in range(n):
                a = i*TAU/n + phi
                tip = .055*h*cos(a-.7) if t in (.76,.82) else 0
                ring.append(rock.v(x+r*rad*cos(a)+lx*t, y+r*.77*rad*sin(a)+ly*t, .32+h*t+tip))
            if rings:
                palette = hues
                if t==.82:
                    palette=[hues[2],hues[1],hues[2],hues[3],hues[4],hues[2],hues[1]]
                rock.belt(rings[-1],ring,palette)
            else:
                rock.face(tuple(reversed(ring)),hues[0])
            rings.append(ring)
        rock.face(tuple(rings[-1]),hues[2])
    specimens=[(.16,.36,1.02,8.7,-.62,.16,7,.1,False),(-1.25,.2,.75,5.75,-1.38,.15,6,.4,False),
               (1.15,.58,.87,6.72,1.46,.35,7,.5,False),(1.72,-.48,.47,3.37,.88,-.46,6,.3,True),
               (-2,-.56,.45,3.02,-.98,-.37,6,-.1,True),(-.40,-.69,.59,4.2,.21,-.6,6,.7,False),
               (2.76,.17,.47,2.62,.74,-.1,6,.65,False)]
    for spec in specimens:
        crystal(*spec)
    if near:
        for j in range(19):
            a=rock.rng.uniform(0,TAU)
            crystal(2.82*cos(a),1.27*sin(a),rock.rng.uniform(.12,.25),rock.rng.uniform(.37,1.34),
                    .43*cos(a), .29*sin(a), 5,.19*j,j%4==0)


def mesa(near, rock, hot):
    # Tilted sedimentary beds terminate against a wind-cut face. The same
    # little stair on the east end and cap profile survive at orbital detail.
    palette=["74494c","9b5750","c5795b","dca273","a86056","7c4a51",
             "ae6958","cb8762","e8b782","b08068","855e58","c59170"]
    def butte(x,y,rx,ry,h,phase):
        n = 40 if near else 16
        outline=[(-.09,1.00),(.09,1.06),(.22,.99),(.27,.91),(.38,.90),(.42,.94),
                 (.51,.82),(.66,.78),(.69,.82),(.76,.71),(.90,.68),(.94,.75),(1,.71)]
        prev=None
        for k,(t,s) in enumerate(outline):
            ring=[]
            for i in range(n):
                a=TAU*i/n
                # Superellipse keeps planar faces broad and the setbacks legible.
                cx,sy=cos(a),sin(a)
                X=math.copysign(abs(cx)**.63,cx)
                Y=math.copysign(abs(sy)**.74,sy)
                scallop=1+.067*cos(3*a+phase)+.034*sin(7*a+phase)
                ring.append(rock.v(x+rx*s*X*scallop-.18*t,y+ry*s*Y*scallop+.11*t,
                                   h*t + (.14*X+.12*cos(3*a+phase))*max(t,0)))
            if prev:
                rock.belt(prev,ring,[palette[k-1]])
            else: rock.face(tuple(reversed(ring)),palette[0])
            prev=ring
        rock.face(tuple(prev),"e8b98b")
    butte(-1.62,.67,4.15,2.85,5.16,.32)
    butte(2.63,-.28,2.83,2.00,2.99,1.36)
    butte(5.43,-.45,1.34,1.26,1.43,.80)
    if near:
        for j in range(22):
            a=rock.rng.uniform(0,TAU)
            breccia(rock,-.2+6.39*cos(a),.28+2.58*sin(a),
                    rock.rng.uniform(.14,.59),rock.rng.uniform(.14,.52),j,palette[:5])


def karst(near, rock, hot):
    n=30 if near else 12
    # A continuous asymmetric horseshoe vault opens at both ends. Mouth at -Y
    # in Blender points toward +Z in glTF. Bare floor remains traversable.
    beds=["5c6268","87908c","9b9e8b","a8af94","bdbea0","9b9f8f"]
    cross=[]
    for j in range(n+1):
        a=math.pi*j/n
        cx,sz=cos(a),sin(a)
        # Cross section is a genuine wall thickness, not a painted black hole.
        cross.append((cx,sz,a))
    sections = [(-3.08,1.0,.99),(-2.66,1.06,1.02),(-1.37,1.13,1.10),
                (.12,1.04,.99),(1.58,.94,.93),(2.95,.79,.84)]
    outer,inner=[],[]
    for k,(y,width,height) in enumerate(sections):
        out,ins=[],[]
        for cx,sz,a in cross:
            wave = (sin(5*a+.58*k)*.12+sin(9*a+.27*k)*.06)*sz
            ox=5.50*cx*width + .35*sz + .16*k
            oz=max(-.17,(-.17+4.13*sz**.66)*height+wave
                   + .22*sin(4*a+.8*k)*sz)
            ix=2.48*cx*width + .24*sz + .16*k + .17*sin(3*a+k)*sz
            iz=max(-.16,(-.16+2.74*sz**.74)*height+.68*wave + .18*sin(4*a+.5))
            out.append(rock.v(ox,y + .31*sin(3*a)*sz,oz))
            ins.append(rock.v(ix,y + .24*sz+.11*sin(5*a),iz))
        outer.append(out); inner.append(ins)
        for i in range(n):
            if k in (0,len(sections)-1):
                height_band=int(5*(1-abs(cos(math.pi*(i+.5)/n))))
                rock.face((out[i],out[i+1],ins[i+1],ins[i]),beds[height_band])
            if k:
                for band, colors in [(outer,beds), (inner,["525c63","667274","73817d"])]:
                    low,high=band[k-1],band[k]
                    slot = int(5*abs(sin(math.pi*(i+.5)/n))+.3*k)%len(colors)
                    rock.face((low[i],low[i+1],high[i+1],high[i]),colors[slot])
        if k:
            for i in (0,n):
                rock.face((outer[k-1][i],out[i],ins[i],inner[k-1][i]),beds[0])
    # Deposits live on the shoulders, clear of the central walk-through.
    for x,y,r,h in [(-3.32,-3.28,.44,1.58),(-3.66,-3.25,.27,2.13),
                     (3.25,-3.28,.60,1.49),(3.89,-3.32,.35,2.02),(2.85,-1.4,.26,.87)]:
        rock.solid(x,y,[(-.12,r,r*.86),(.16*h,.90*r,.83*r),(.35*h,.61*r,.57*r),
                        (.74*h,.36*r,.32*r),(h,.07*r,.08*r)],
                   9 if near else 6,["8c8e80","bbac90","c7b99f","e1ceab"],x,(-.08,.08))
    # Closely spaced pale drapery at the drip edge exposes the void behind it.
    for x,ceiling,drop,r in [(-1.84,2.60,.76,.25),(-1.51,2.82,.57,.15),
                             (-1.20,2.97,.45,.14),(.58,3.05,.55,.22),
                             (1.02,2.78,.44,.12),(1.57,2.66,.86,.28),
                             (1.89,2.42,.53,.17)]:
        rock.solid(x,-2.90,[(ceiling-drop,.025,.025),(ceiling-drop*.65,r*.31,r*.51),
                          (ceiling-.19,r*.76,r*1.05),(ceiling+.12,r,r*1.40)],
                   8 if near else 5,["ead5ab","c6b799","9f9d86"],x*.85,(.06,0))
    for x,y,r,h in [(-4.85,-2.7,1.43,1.55),(-4.28,-2.86,1.07,.89),
                     (4.62,-2.65,1.51,1.18),(4.91,-2.50,1.03,1.87)]:
        rock.solid(x,y,[(-.15,r,r*.76),(.22*h,r*1.06,r*.88),(.40*h,r*.91,r*.82),
                        (.68*h,r*.81,r*.71),(.79*h,r*.87,r*.67),(h,r*.60,r*.47)],
                   10 if near else 6,["686e6d","889184","a6ab91","919a8b","bbc0a4"],x)
    if near:
        for i in range(13):
            x=rock.rng.choice([-1,1])*rock.rng.uniform(3.3,5.7)
            breccia(rock,x,rock.rng.uniform(-3.07,1.54),rock.rng.uniform(.22,.50),
                    rock.rng.uniform(.17,.45),i,beds)


LANDMARKS = [
    ("ember-caldera", volcano), ("surf-gate", gate), ("opal-needles", needles),
    ("switchback-mesa", mesa), ("karst-mouth", karst),
]


def build():
    (OUT/"models").mkdir(exist_ok=True)
    (OUT/"source").mkdir(exist_ok=True)
    for index,(asset,sculpt) in enumerate(LANDMARKS):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.preferences.filepaths.save_version = 0
        scene = bpy.context.scene
        scene.unit_settings.system = "METRIC"
        scene["landmark_id"] = asset
        rock_mat = surface("Pigment in stone")
        hot_mat = surface("Molten seam", True)
        for near in (True, False):
            lod = "near" if near else "orbit"
            group = bpy.data.collections.new(lod)
            scene.collection.children.link(group)
            rng = random.Random(77019+index)
            rock = Sculpture(asset+"."+lod+".bedrock", rng, group)
            hot = Sculpture(asset+"."+lod+".melt", rng, group)
            sculpt(near, rock, hot)
            bpy.ops.object.select_all(action="DESELECT")
            for model,mat in [(rock,rock_mat),(hot,hot_mat)]:
                if model.faces:
                    obj=model.bake(mat)
                    obj["landmark_id"]=asset
                    obj["detail"]=lod
                    obj.select_set(True)
            bpy.ops.export_scene.gltf(filepath=str(OUT/"models"/f"{asset}-{lod}.glb"),
                                      export_format="GLB", use_selection=True, export_yup=True,
                                      export_extras=True, export_animations=False)
        bpy.data.collections["orbit"].hide_render=True
        bpy.data.collections["orbit"].hide_viewport=True
        bpy.ops.object.select_all(action="DESELECT")
        for a in bpy.context.screen.areas:
            if a.type=="VIEW_3D":
                a.spaces.active.region_3d.view_distance=19
                a.spaces.active.region_3d.view_location=(0,0,2)
                a.spaces.active.shading.color_type="VERTEX"
        bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"source"/f"{asset}.blend"),compress=True)


if __name__ == "__main__":
    build()
